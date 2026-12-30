---
title: 'savepoint로 되돌렸는데 주문이 두 번 쌓이는 이유'
slug: project/ai-workkit/savepoint-rewind
description: 'Flink 작업은 과거로 돌아가도 Iceberg 테이블은 그대로 남습니다. 재시작하기 전에 두 쪽의 체크포인트 번호를 대조하는 순서와 번호만으로 틀리는 네 경우를 실제 Flink로 잰 행 수, data-check의 출력과 함께 정리했습니다.'
date: 2026-12-30
category: data/Streaming
topics:
  - pipeline
  - projects
tags:
  - Data Engineering
  - Flink
  - Iceberg
  - Kafka
  - Savepoint
  - ai-workkit
draft: false
---

새 버전을 배포한 뒤 할인 계산이 틀렸다는 연락이 옵니다. 주문 이벤트를 Kafka에서 읽어 Flink로 금액을 계산하고 Iceberg 테이블 `lake.shop.orders`에 쌓는 작업입니다. 다행히 배포 직전에 만든 savepoint가 있습니다. savepoint는 스트림 작업이 어디까지 읽고 무엇을 계산했는지를 통째로 저장한 파일입니다. 옛 코드를 거기서 다시 시작하면 될 것 같습니다.

예로 든 장면이지만 결과는 재 봤습니다. 테이블을 그대로 두고 옛 savepoint에서 다시 시작하자 220행이어야 할 테이블이 320행이 됐습니다. 작업은 정상으로 다시 시작됐습니다.

재시작하기 전에 볼 것을 이 장면으로 따라갑니다. 그 순서를 규칙으로 옮긴 도구가 [data-check](https://github.com/ai-workkit/data-check)이고 도구 없이 쓸 순서는 글 끝에 있습니다.

## savepoint로 돌아가면 다 돌아갈까?

Flink만 돌아갑니다. 작업은 배포 직전의 상태와 Kafka 위치로 돌아가 그 뒤의 주문을 다시 읽습니다. 틀린 금액으로 이미 커밋한 행, 곧 테이블에 확정돼 조회되는 행은 그대로 있습니다. Flink는 이런 상태 저장을 주기적으로도 하는데 이것이 체크포인트이고 저장할 때마다 번호가 1씩 늘어납니다. 그림의 번호가 이것입니다. 자세한 동작은 [Flink 체크포인트와 백프레셔](/blog/data/streaming/de-17-flink-checkpoint-backpressure)에 적었습니다.

![savepoint가 Flink의 상태를 번호 5로 되돌리고 Flink는 Kafka의 뒤 100건을 다시 읽는다. Iceberg 테이블은 번호 29와 200행을 그대로 갖고 있어 100건이 한 번 더 쌓인다](/uploads/blog/ai/ai-workkit/p6-restore.png)

이 장면에서는 `SELECT DISTINCT`로 정리하기도 어렵습니다. 같은 주문의 틀린 금액과 맞는 금액이 서로 다른 행으로 남기 때문입니다.

## 그대로 다시 시작하면 몇 행이 될까?

100행이 중복됩니다. data-check의 E2E 테스트는 PR마다 실제 Kafka, Flink, Iceberg를 띄워 이 상황을 만듭니다. 100행을 쓰고 savepoint를 만든 다음 100행을 더 씁니다. 작업을 멈추고 savepoint에서 다시 시작한 뒤 20행을 더 넣습니다. 맞는 결과는 220행입니다. 싱크는 Flink에서 테이블에 쓰는 부분이고 "도중"은 작업의 번호가 테이블에 적힌 옛 번호를 넘기 전입니다.

| 싱크 | 테이블 | 도중 | 마지막 |
|---|---|---|---|
| `FlinkSink` | 그대로 | 200행 | 320행 |
| `IcebergSink` | 그대로 | 320행 | 320행 |
| 둘 다 | 롤백 | 220행 | 220행 |

Flink 2.1.3, Iceberg 1.12.0, Kafka 4.3.2, 병렬도 1, 체크포인트 간격 2초로 잰 값입니다. 숫자는 2026-12-30 main의 [CI 실행](https://github.com/ai-workkit/data-check/actions/runs/52697464209) 기록에서 옮겼습니다. PK가 없는 추가 전용 테이블이고 재시작 전후의 코드는 같습니다. 앞 장면의 "틀린 금액"까지 재현한 실험은 아닙니다.

## 왜 처음에는 괜찮아 보일까?

기본 싱크인 `FlinkSink`가 한동안 커밋을 미루기 때문입니다. 위 표에서도 200행에 멈춰 있다가 320행이 됐습니다.

Iceberg의 Flink 싱크는 커밋할 때 스냅샷 요약에 체크포인트 번호를 적습니다. 이미 커밋한 것을 다시 커밋하지 않으려는 기록이고 이름은 `flink.max-committed-checkpoint-id`입니다. 실험에서 savepoint는 5번이었고 테이블에는 29번까지 적혀 있었습니다. savepoint에서 시작한 작업은 6번부터 다시 셉니다.

`FlinkSink`는 [savepoint에 든 옛 작업의 id로 테이블의 마지막 번호를 찾습니다](https://github.com/apache/iceberg/blob/apache-iceberg-1.12.0/flink/v2.1/flink/src/main/java/org/apache/iceberg/flink/sink/IcebergFilesCommitter.java). 29번을 찾았으니 6번부터 29번까지는 커밋을 건너뛰고 30번에서 그동안 쌓인 파일을 한꺼번에 커밋합니다. `IcebergSink`는 [커밋할 데이터에 적힌 작업 id로 찾습니다](https://github.com/apache/iceberg/blob/apache-iceberg-1.12.0/flink/v2.1/flink/src/main/java/org/apache/iceberg/flink/sink/IcebergCommitter.java). 새 작업의 id로 남은 기록이 없으니 바로 커밋합니다.

체크포인트 간격이 1분이라면 이 침묵은 25분쯤 갑니다. 25번을 1분씩 센 계산값입니다. 재시작하고 10분 동안 행 수를 지켜본 사람은 "중복 없음"으로 결론 내릴 수 있습니다.

## 손으로 확인하면 무엇을 어떤 순서로 볼까?

savepoint 번호를 읽고 테이블의 커밋 기록에서 그 번호를 찾습니다. 번호는 savepoint 폴더의 `_metadata` 파일 앞부분에 있습니다. 9번째 바이트부터 8바이트입니다.

```bash
printf '%d\n' 0x$(xxd -s 8 -l 8 -p _metadata)
```

테이블 쪽은 Spark SQL로 봅니다. 현재 테이블로 이어지는 스냅샷만 고르고 요약에서 작업 id와 번호를 꺼냅니다.

```sql
SELECT DISTINCT s.committed_at, s.snapshot_id, s.operation,
       s.summary['flink.job-id']                      AS job_id,
       s.summary['flink.max-committed-checkpoint-id'] AS checkpoint_id,
       s.summary['added-records']                     AS added
FROM lake.shop.orders.history h
JOIN lake.shop.orders.snapshots s ON h.snapshot_id = s.snapshot_id
WHERE h.is_current_ancestor
ORDER BY s.committed_at;
```

savepoint 번호보다 큰 커밋이 없으면 겹쳐 쓸 것도 없습니다. 있으면 그 커밋들이 생기기 직전의 스냅샷이 롤백할 곳입니다. 파일 합치기처럼 Flink가 아닌 쪽이 남긴 커밋은 번호 칸이 비어 있습니다.

여기까지는 숫자 둘을 비교하는 일입니다. SQL은 Spark 4.0.1과 Iceberg 1.10.1에서 같은 요약 값을 넣은 테이블로 실행해 봤습니다.

## 번호만 비교하면 어디서 틀릴까?

번호가 같아도 같은 데이터라는 보장이 없습니다. data-check가 번호 비교에 더해 따로 확인하는 경우는 넷입니다.

하나는 다른 작업이 같은 번호를 쓴 경우입니다. 상태 없이 새로 시작한 작업은 번호를 1부터 셉니다. 옛 작업이 9번까지 커밋하고 새 작업이 10번을 커밋한 테이블에 옛 작업의 10번 savepoint를 대면 새 작업의 커밋이 기준점으로 뽑힙니다. 처음 버전은 이 기준점으로 [롤백하라고 안내했습니다](https://github.com/ai-workkit/data-check/issues/10). 지금은 그 커밋의 작업 id까지 맞아야 합니다.

커밋이 늦게 들어가는 경우도 있습니다. 5번 체크포인트가 끝난 시각과 5번이 테이블에 커밋된 시각은 다릅니다. 그 사이에 savepoint가 시작되면 앞 번호의 커밋이 savepoint보다 늦게 보입니다. E2E를 10번 실행하는 동안 2번이 이 순서에 걸려 [판정 불가로 끝났습니다](https://github.com/ai-workkit/data-check/issues/8).

savepoint가 아직 커밋하지 않은 파일을 품고 있을 수도 있습니다. Flink 문서는 작업을 멈추지 않고 만든 savepoint가 [외부에 커밋을 일으키지 않는다](https://nightlies.apache.org/flink/flink-docs-stable/docs/ops/state/savepoints/)고 설명합니다. `FlinkSink`는 다음 체크포인트에서 그 데이터를 커밋하고 임시 파일을 지웁니다. 이 상태에서 테이블까지 롤백하면 다시 시작한 작업이 지워진 파일을 찾다가 시작하지 못합니다. E2E에서 확인한 결과입니다.

마지막은 Kafka입니다. 토픽의 보관 기간은 [기본 7일](https://kafka.apache.org/42/configuration/topic-configs/)입니다. savepoint의 위치가 이미 지워졌고 시작 방식이 `earliest-offset`이면 Flink는 [남아 있는 가장 앞 위치부터 이어 읽습니다](https://nightlies.apache.org/flink/flink-docs-stable/docs/connectors/table/kafka/). 테이블은 롤백했는데 그 사이의 주문은 다시 읽을 수 없습니다.

## 규칙으로 바꾸면 무엇이 달라질까?

위의 확인을 매번 같은 순서로 하고 모르는 것은 모른다고 끝냅니다. `rewind` 명령은 테이블의 커밋 기록, savepoint 파일, Kafka의 남은 위치를 읽어 대조합니다. 모델은 부르지 않습니다.

![Iceberg 스냅샷 기록과 savepoint 파일과 Kafka의 남은 위치를 규칙 코드가 읽어 판정한다. 사람은 안내받은 순서대로 테이블을 롤백하고 작업을 다시 시작한다](/uploads/blog/ai/ai-workkit/p6-rewind.png)

| 확인한 것 | 판정 | 종료 코드 |
|---|---|---|
| savepoint 뒤에 쓴 커밋이 없음 | 그대로 되돌려도 됨 | 0 |
| 뒤에 쓴 커밋이 있고 롤백할 스냅샷이 남아 있음 | 표부터 되돌려야 함 | 1 |
| 롤백할 스냅샷, 대기 파일, Kafka 데이터 중 하나가 없음 | 되돌리면 안 됨 | 1 |
| 롤백하면 다른 작업의 커밋도 사라짐 | 되돌리면 안 됨 | 1 |
| 번호와 시각이 어긋나거나 커밋한 작업을 모름 | 판정 불가 | 2 |

판정 이름의 "표"는 테이블입니다. 여러 줄에 걸리면 "되돌리면 안 됨"이 먼저이고 그다음이 "판정 불가"입니다.

## 실제로 돌리면 무엇이 나올까?

앞 실험과 같은 번호로 테이블을 만들어 직접 돌렸습니다. Flink 없이 pyiceberg로 5번에 100행, 8번부터 29번까지 열 번에 나눠 100행을 커밋했습니다. savepoint 파일이 없어 번호와 작업 id를 손으로 주고 Kafka 확인은 건너뛰었습니다.

```bash
data-check rewind --table lake.shop.orders \
  --checkpoint-id 5 --job-id 0123456789abcdef0123456789abcdef \
  --savepoint-time 2026-12-30T13:14:18+00:00 --skip-kafka
```

```text
## data-check: 표부터 되돌려야 함

- 표: `lake.shop.orders` (`main`)
- savepoint 번호 5, 표에 적힌 마지막 번호 29
- savepoint 뒤의 커밋 10개, 더해진 행 100개

### 확인하지 않은 것

- 이 표를 이어 읽는 뒤 단계(증분 조회, 스트리밍 읽기)가 있는지
- savepoint의 Kafka 위치가 아직 보존돼 있는지
```

이어서 할 일이 여섯 단계로 나옵니다. 그 가운데 3번과 4번에 적힌 SQL입니다. 읽기 좋게 줄만 나눴습니다.

```sql
-- 3. 지금 상태에 이름표를 붙임
ALTER TABLE lake.shop.orders
  CREATE TAG `before_rewind_330317430724684143`
  AS OF VERSION 330317430724684143;

-- 4. 표를 되돌림
CALL lake.system.rollback_to_snapshot(
  'shop.orders', 5047313135383923311);
```

두 명령은 Iceberg SQL 확장을 켠 Spark에서 실행합니다. 태그를 먼저 붙이면 롤백한 뒤에도 틀린 금액이 든 상태를 읽을 수 있습니다. 같은 스냅샷으로 롤백하고 다시 진단하니 "그대로 되돌려도 됨"과 종료 코드 0이 나왔습니다.

번호를 6으로 바꾸면 답이 달라집니다. 테이블에 6번 커밋이 없기 때문입니다. 출력에서 이유만 줄을 나눠 옮겼습니다.

```text
## data-check: 판정 불가

- savepoint 번호 6로 쓴 커밋이 없는데 savepoint 파일을 받지 않아,
  커밋을 기다리던 데이터가 있었는지 알 수 없음. --savepoint로 줌
```

"그 뒤의 커밋이 10개"라는 계산은 두 경우가 같습니다. 6번에서는 savepoint가 커밋 대기 파일을 품었는지를 모릅니다.

## 이미 다시 시작했다면 어떻게 알아챌까?

두 싱크는 새 데이터가 없어도 체크포인트 10개마다 빈 커밋을 남깁니다. 그보다 오래 커밋이 없으면 "입력이 없어서 조용하다"는 설명은 맞지 않습니다.

`stall` 명령이 이 간격을 봅니다. E2E에서 13번 savepoint로 다시 시작한 `FlinkSink` 작업은 체크포인트가 1개 끝났을 때 판정 불가였고 15개가 끝났을 때 이렇게 나왔습니다. 앞의 CI 기록에서 줄만 나눠 옮겼습니다. 테이블의 번호 73이 작업의 번호 28보다 크다는 것만 보면 됩니다. 작업이 73을 넘길 때까지 커밋이 없습니다.

```text
- checkpoint 번호가 15만큼 늘도록 커밋이 없음.
  정상이면 새 데이터가 없어도 10개마다 남음
- 표의 flink.operator-id ba40499bacce995f15693b1735928377에
  적힌 번호 73가 작업의 번호 28보다 앞서
  커미터가 이미 커밋한 것으로 봄
```

기다리면 커밋은 다시 시작됩니다. 그 첫 커밋이 중복을 넣는 커밋이라 `stall`은 작업을 멈추고 `rewind`로 진단하라고 안내합니다.

## 무엇을 고르고 무엇을 버렸을까?

자동 롤백은 넣지 않았습니다. 저장소 규칙에는 "표, Kafka, Flink에 쓰지 않는다"까지만 있고 이유는 제 풀이입니다. 같은 테이블에 다른 작업이 쓰거나 증분으로 읽는 뒤 단계가 있으면 한 작업의 사정만으로 롤백할 수 없습니다. Iceberg 이슈에도 [같은 이유로 사람이 하는 편이 낫다는 의견](https://github.com/apache/iceberg/issues/10892#issuecomment-2277051765)이 있습니다.

늦게 들어간 커밋에도 시간 여유를 두지 않았습니다. savepoint가 품은 대기 파일의 작업 id, 연산자 id, 번호가 그 커밋과 모두 같을 때만 [원래 있던 데이터로 봅니다](https://github.com/ai-workkit/data-check/pull/9). 몇 초를 봐주면 그 사이에 새로 시작한 작업의 커밋도 통과할 수 있다는 것이 제 풀이이고 재현해 보지는 않았습니다.

판정 불가는 종료 코드 2로 따로 둡니다. 확인하지 못한 것을 통과로 보고하지 않는다는 것이 저장소 규칙입니다. 1과도 나눈 까닭은 다음 행동이 달라서라고 풀이합니다. 1이면 테이블이나 savepoint를 손보고 2면 근거를 더 가져옵니다.

## 아직 안 되는 것은 무엇일까?

확인한 범위가 좁습니다. E2E는 220행짜리 테이블과 로컬 저장소에서만 돌고 Flink와 Iceberg도 한 버전씩입니다. 실제 S3와 AWS Glue 카탈로그, 큰 테이블은 [남은 일](https://github.com/ai-workkit/data-check/issues/3)입니다.

- upsert 테이블에서 되감았을 때의 결과는 재지 않았습니다. 이 글의 320행은 추가 전용 테이블의 값입니다.
- 상태를 압축했거나 상태가 커서 `_metadata` 밖에 저장되면 커밋 대기 파일을 [찾지 못합니다](https://github.com/ai-workkit/data-check/issues/4). 결과에는 주의로만 나옵니다.
- 배포할 때마다 같은 작업 id를 쓰면 작업 id로 커밋을 가를 수 없습니다.
- savepoint의 Kafka 위치는 [State Processor API](https://nightlies.apache.org/flink/flink-docs-stable/docs/libs/state_processor_api/)로 따로 뽑아 JSON으로 줘야 합니다.

## 도구 없이 내일 확인한다면?

배포 전에 네 가지를 적어 두면 되돌릴 때 추측할 일이 줄어듭니다. savepoint 경로, savepoint를 시작한 시각, 작업 id, 그때 테이블의 스냅샷 id입니다. 작업을 멈추며 만드는 `flink stop`을 쓰면 savepoint에 커밋 대기 파일이 남을 여지도 줄어듭니다.

되돌려야 할 때는 이 순서로 봅니다.

1. 작업을 멈추고 이 테이블에 쓰는 다른 작업이 있는지 확인합니다.
2. savepoint 번호를 `_metadata`에서 읽습니다.
3. 위의 SQL로 그 번호보다 큰 커밋을 찾습니다. 번호가 중간에 줄어들거나 작업 id가 savepoint의 것과 다르면 여기서 멈추고 커밋한 작업부터 확인합니다.
4. 롤백할 스냅샷과 현재 스냅샷 사이에 다른 작업의 커밋이 있는지 봅니다. 있으면 롤백할 때 함께 사라집니다.
5. `kafka-get-offsets.sh --bootstrap-server <주소> --topic orders --time earliest`로 Kafka에 남은 가장 앞 위치를 봅니다. savepoint의 위치가 그보다 앞이면 빈 구간이 생깁니다.
6. 현재 스냅샷에 태그를 붙이고 롤백한 뒤 savepoint에서 시작합니다. 첫 데이터 커밋이 들어오면 주문 번호별 행 수를 셉니다.

내일 바로 해 볼 것은 3번의 SQL입니다. 운영 테이블에서 번호가 한 줄로 늘어나는지, 중간에 1부터 다시 세는 곳이 있는지 볼 수 있습니다. savepoint가 되돌리는 것은 Flink의 상태와 읽던 위치이고 테이블에는 그 뒤의 커밋이 남아 있습니다.
