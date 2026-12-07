#!/usr/bin/env bash
# 같은 총 코어 4개를 A(1대 × 4코어)와 B(4대 × 1코어)로 나눠 비교한다.
# 사용: ./run.sh base | e1 | e2 | e3 | e4 | down
# 실험 전용 콜리마 VM(colima-scale, 10 vCPU)에서 돈다. 코어 배치는 cpuset 으로 고정한다.
#   0-1: mysql   2-5: 앱   6: nginx   7-9: k6
set -euo pipefail
CTX=${CTX:-colima-scale}
D="docker --context $CTX"
HERE=$(cd "$(dirname "$0")" && pwd)
RES=$HERE/results
NET=lab
APP_CORES=(2 3 4 5)
mkdir -p "$RES"

log(){ echo "[$(date +%H:%M:%S)] $*" | tee -a "$RES/run.log"; }

base(){
  $D network create $NET >/dev/null 2>&1 || true
  if ! $D ps --format '{{.Names}}' | grep -qx mysql; then
    # 데이터는 tmpfs 에 둔다(디스크를 쓰지 않고, 지울 때 흔적이 남지 않는다)
    $D run -d --name mysql --network $NET --cpuset-cpus 0-1 --memory 2g \
      --tmpfs /var/lib/mysql:rw,size=1g \
      -e MYSQL_ROOT_PASSWORD=lab -e MYSQL_DATABASE=lab \
      mysql:8.4 --max-connections=1000 >/dev/null
  fi
  for _ in $(seq 60); do
    $D exec mysql mysql -uroot -plab -e 'SELECT 1' >/dev/null 2>&1 && { log "mysql 준비"; return; }
    sleep 2
  done
  log "mysql 기동 실패"; exit 1
}

mysql_q(){ $D exec mysql mysql -uroot -plab -N -e "$1" 2>/dev/null; }

apps_down(){
  $D rm -fv lb app1 app2 app3 app4 >/dev/null 2>&1 || true
}

# apps_up A|B [docker -e 인자들...]
apps_up(){
  local mode=$1; shift
  apps_down
  local names=()
  if [[ $mode == A ]]; then
    $D run -d --name app1 --network $NET --cpuset-cpus 2-5 --memory 2g \
      --ulimit nofile=65535:65535 -e JAVA_OPTS="-XX:MaxRAMPercentage=50" "$@" lab-app:1 >/dev/null
    names=(app1)
  else
    for i in 1 2 3 4; do
      $D run -d --name app$i --network $NET --cpuset-cpus ${APP_CORES[$((i-1))]} --memory 512m \
        --ulimit nofile=65535:65535 -e JAVA_OPTS="-XX:MaxRAMPercentage=50" "$@" lab-app:1 >/dev/null
      names+=(app$i)
    done
  fi
  local ups=""
  for n in "${names[@]}"; do ups+="server $n:8080; "; done
  sed "s|__UPSTREAMS__|$ups|" "$HERE/nginx/nginx.conf.tmpl" > "$RES/.nginx.conf"
  # 앱이 뜬 뒤에 nginx 를 띄운다(upstream 이름은 nginx 시작 때 한 번 풀린다)
  local t0=$(date +%s)
  for n in "${names[@]}"; do wait_ready "$n"; done
  log "$mode 앱 ${#names[@]}대 준비 $(( $(date +%s) - t0 ))초"
  $D run -d --name lb --network $NET --cpuset-cpus 6 --ulimit nofile=65535:65535 \
    -v "$RES/.nginx.conf:/etc/nginx/nginx.conf:ro" nginx:1.27-alpine >/dev/null
  sleep 1
  # 조건이 실제로 섰는지 남긴다: 코어 수, 힙, GC, 풀 크기, 가상 스레드
  for n in "${names[@]}"; do
    $D exec lb wget -qO- "http://$n:8080/info" | tee -a "$RES/info.log"; echo | tee -a "$RES/info.log"
  done
  sleep 2; log "mysql Threads_connected=$(mysql_q "SHOW STATUS LIKE 'Threads_connected'" | awk '{print $2}')"
}

wait_ready(){
  for _ in $(seq 120); do
    if $D run --rm --network $NET curlimages/curl:8.11.1 -sf "http://$1:8080/info" >/dev/null 2>&1; then return; fi
    sleep 1
  done
  log "$1 기동 실패"; $D logs --tail 30 "$1"; exit 1
}

# k6c 이름 경로 VU 시간 : 닫힌 부하, 요약 JSON 저장
k6c(){
  $D run --rm --network $NET --cpuset-cpus 7-9 --ulimit nofile=65535:65535 \
    -v "$HERE/k6:/k6:ro" -v "$RES:/res" \
    -e PATH_Q="$2" -e VUS="$3" -e DURATION="$4" \
    grafana/k6:0.57.0 run --quiet --no-color --summary-export "/res/$1.json" /k6/closed.js >/dev/null 2>"$RES/$1.err" || true
  python3 "$HERE/summ.py" "$RES/$1.json" "$1" | tee -a "$RES/summary.tsv"
}

# k6o 이름 경로 RATE 시간 : 열린 부하, 요청별 CSV 저장(초 단위 분석용)
k6o(){
  $D run --rm --network $NET --cpuset-cpus 7-9 --ulimit nofile=65535:65535 \
    -v "$HERE/k6:/k6:ro" -v "$RES:/res" \
    -e PATH_Q="$2" -e RATE="$3" -e DURATION="$4" \
    grafana/k6:0.57.0 run --quiet --no-color --summary-export "/res/$1.json" --out "csv=/res/$1.csv" /k6/open.js >/dev/null 2>"$RES/$1.err" || true
}

mem_snapshot(){
  # 떠 있는 앱 컨테이너만 넘긴다(없는 이름이 섞이면 docker stats 전체가 실패한다)
  local names; names=$($D ps --format '{{.Names}}' | grep -E '^app[0-9]$' | sort | tr '\n' ' ')
  [[ -n $names ]] || { log "mem_snapshot: 앱 컨테이너 없음"; return 1; }
  $D stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.CPUPerc}}' $names | tee -a "$RES/mem.log"
}

# 측정: 워밍업 한 번(버림) 뒤 같은 조건을 세 번
measure(){
  local name=$1 path=$2 vus=$3
  log "$name 시작 · 호스트 부하 $(uptime | sed "s/.*averages*: //")"
  k6c "${name}-warm" "$path" "$vus" ${WARM:-60s} >/dev/null
  for r in 1 2 3; do log "${name}-r$r 호스트 부하 $(uptime | sed "s/.*averages*: //")"; k6c "${name}-r$r" "$path" "$vus" 20s; done
  log "${name} 끝 · mysql Threads_connected=$(mysql_q "SHOW STATUS LIKE 'Threads_connected'" | awk '{print $2}')"
}

# E1 CPU 일만 하는 요청
e1(){
  base
  for mode in A B; do
    apps_up $mode
    log "e1 $mode 기동 직후 메모리"; mem_snapshot
    for vus in 4 16 64; do measure "e1-$mode-vu$vus" "/cpu?n=${CPU_N:-6000}" $vus; done
    log "e1 $mode 부하 직후 메모리"; mem_snapshot
  done
}

# E2 DB 커넥션을 붙잡는 요청(쿼리 20ms). 풀 크기 기본 10 그대로, 그다음 A 의 풀만 40 으로
e2(){
  base
  apps_up A;  measure e2-A-pool10 "/db?ms=20" 200
  apps_up B;  measure e2-B-pool10 "/db?ms=20" 200
  apps_up A -e SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE=40; measure e2-A-pool40 "/db?ms=20" 200
}

# E3 느린 바깥 호출(200ms)을 기다리는 요청. Tomcat 스레드 기본 200 그대로, 그다음 A 에 가상 스레드
e3(){
  base
  apps_up A;  measure e3-A-plat "/wait?ms=200" 1200
  apps_up B;  measure e3-B-plat "/wait?ms=200" 1200
  apps_up A -e SPRING_THREADS_VIRTUAL_ENABLED=true; measure e3-A-virt "/wait?ms=200" 1200
}

# E4 열린 부하 중 30초에 앱 하나를 죽이고 45초에 다시 띄운다. REP 로 반복 번호를 붙인다
# 앱별 CPU 를 초 단위로 남긴다(재기동한 app1 이 과부하인지, 나머지가 함께 무너지는지 보려고)
e4(){
  base
  local rate=${E4_RATE:?E1 결과의 절반 정도로 정할 것} rep=${REP:-1}
  for mode in ${E4_MODES:-A B}; do
    local tag="e4-$mode-$rep"
    apps_up $mode
    k6c "$tag-warm" "/cpu?n=${CPU_N:-6000}" 16 20s >/dev/null
    log "$tag 시작 · 호스트 부하 $(uptime | sed "s/.*averages*: //")"
    ( while :; do
        n=$($D ps --format '{{.Names}}' | grep -E '^app[0-9]$' | tr '\n' ' ')
        $D stats --no-stream --format '{{.Name}} {{.CPUPerc}}' $n 2>/dev/null | sed "s/^/$(date +%s) /"
      done ) > "$RES/$tag.stats" &
    local sampler=$!
    ( sleep 30; log "$tag app1 kill"; $D kill app1 >/dev/null
      sleep 15; log "$tag app1 start"; $D start app1 >/dev/null ) &
    local chaos=$!
    k6o "$tag" "/cpu?n=${CPU_N:-6000}" "$rate" 120s
    wait $chaos; kill $sampler 2>/dev/null || true
    $D logs lb 2>&1 | grep -E "\[error\]" > "$RES/$tag.nginx.log" || true
    python3 "$HERE/persec.py" "$RES/$tag.csv" > "$RES/$tag.persec.tsv"
  done
}

down(){
  apps_down
  $D rm -fv mysql >/dev/null 2>&1 || true
  $D network rm $NET >/dev/null 2>&1 || true
}

"$@"
