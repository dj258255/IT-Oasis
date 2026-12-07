# 같은 코어 4개, 1대로 쓸까 4대로 나눌까

Spring Boot 앱 서버를 "한 대를 키운다(A: 1대 × 4코어)"와 "여러 대로 나눈다(B: 4대 × 1코어)"로 같은 총 자원에서 비교한 실험입니다. 글: [앱 서버 스케일 아웃의 이득과 비용](https://dj258255.github.io/IT-Oasis/blog/theory/app-server-scale-out/)

- 설계와 측정 전 예측: [PLAN.md](PLAN.md)
- 실행: `./run.sh e1|e2|e3|e4`, 정리 `./run.sh down` (도커 컨텍스트 `colima-scale` 기준, `CTX` 로 바꿀 수 있음)
- 결과: `results/summary.tsv`(이름 · 초당 처리 · p50 · p95 · p99 · 실패율 · 요청 수), `results/*.persec.tsv`(E4 초 단위), `results/info.log`(조건 증명: 코어 수 · GC · 힙 · 풀 · 가상 스레드), `results/run.log`(호스트 부하 · MySQL 연결 수), `results/mem.log`

## 실험

| | 요청 | 비교 |
|---|---|---|
| E1 | `/cpu?n=6000` CPU만 씀(약 3ms) | A, B × 동시 4 · 16 · 64 |
| E2 | `/db?ms=20` 커넥션을 20ms 붙잡음 | A 풀 10, B 풀 10, A 풀 40 |
| E3 | `/wait?ms=200` 스레드를 200ms 붙잡음 | A 플랫폼, B 플랫폼, A 가상 스레드 |
| E4 | `/cpu` 초당 570건 고정, 30초에 app1 kill, 45초에 start | A, B, 각 3회 |
