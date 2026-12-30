---
coverImage: /uploads/covers/ai-generated/project/be-commerce/be-commerce-ch26-payment-retries-retry-storm.jpg
title: '결제 재시도의 경계'
slug: project/be-commerce/be-commerce-ch26-payment-retries-retry-storm
description: '승인 재시도는 이중 결제를 만들 수 있고 조회 재시도는 retry storm을 만들 수 있다. BE-commerce에서 결과 확정 여부를 기준으로 재시도 경계를 나누고 장애 중 호출량과 정상 API 영향을 함께 측정하는 이유를 정리했다.'
date: 2026-09-22
category: study/be-commerce
topics:
  - payments
  - performance
draft: false
series: "BE-commerce"
seriesOrder: 26
tags:
  - Payment
  - Retry
  - Reliability
  - 결제 시스템
---

결제 재시도의 경계는 어떤 호출을 다시 보내도 되는지 가르는 선입니다. 그 선은 읽기와 쓰기의 구분과 다른 자리에 있습니다. 같은 작업을 다시 해도 결과가 바뀌지 않는지, 이미 처리됐을 가능성을 어떻게 확인할 수 있는지가 기준입니다. 승인 요청은 네트워크가 끊긴 순간에도 PG에서 이미 처리됐을 수 있고 상태 조회는 읽기라 다시 보낼 수 있지만 장애 중에는 호출량을 증폭시킵니다.

BE-commerce는 이 두 성질을 기준으로 승인과 조회의 재시도 정책을 따로 정했습니다.

![승인 요청은 PG에 닿았을 가능성이 있으면 재시도하지 않고 UNKNOWN으로 보존한 뒤 상태 조회로 확정한다. 상태 조회만 최대 3회 backoff와 jitter로 재시도하고 소진되면 미확정 결제의 나이로 관찰한다](/uploads/project/be-commerce/diagrams/flow-retry-boundary.svg)

## 결론부터

- 승인 요청은 PG에 도달했을 가능성이 있으면 자동 재시도하지 않고 `UNKNOWN`으로 남깁니다.
- 상태 조회만 제한된 횟수와 backoff/jitter로 재시도하고 재시도 소진과 미확정 결제의 나이를 함께 관찰합니다.
- 재시도 효과는 성공률 하나로 판단하지 않습니다. 장애 중 PG 호출량, 정상 API p95, 커넥션 대기, UNKNOWN 적체를 함께 봅니다.

## 1. 재시도 여부는 무엇으로 가를까?

결과가 확정됐는지입니다. 현재 BE-commerce의 기준은 다음과 같습니다.

| 호출 | 결정 | 얻는 것 | 포기한 것 |
|---|---|---|---|
| 승인 | 자동 재시도하지 않음 | 이중 결제 방지 | 일시 장애에서 즉시 성공할 기회 |
| 상태 조회 | 최대 3회 + backoff/jitter | 일시 장애 흡수 | 장애 중 추가 호출량 |
| 승인 동시성 초과 | PG에 닿기 전 확정 실패 | 유령 UNKNOWN 방지 | 순간 처리량 |
| 승인 예외·서킷 오픈 | UNKNOWN 보존 | 나중에 조회로 수렴 | 즉시 확정 |

PG에 닿았을 가능성이 있으면 실패라고 단정하지 않고 닿지 않았음이 보장될 때만 실패로 확정합니다.

## 2. 재시도 효과는 어떤 지표로 볼까?

재시도 횟수와 함께 재시도 소진, 미확정 결제의 나이, 정상 API의 지연을 봅니다. 조회에 재시도를 넣은 뒤 다음 지표를 추가했습니다.

- `payment.pg.query.retry`: 실제 추가 시도 횟수
- `payment.pg.query.retry.exhausted`: 재시도 예산을 모두 쓴 횟수
- `payment.unknown.oldest.age`: 아직 확정되지 않은 결제의 나이

재시도 횟수가 많고 성공률이 높아 보여도 정상 API의 p95가 악화되고 PG 호출량이 폭증했다면 좋은 복구가 못 됩니다. 그래서 이번 retry storm 실험에서는 오류율, 도착률, 동시성, PG 지연을 고정하고 정상 API p95, connection wait, UNKNOWN age를 함께 비교했습니다.

Uber는 장애의 원인 서비스와 전달만 한 서비스를 구분하는 error ownership으로 재시도를 가릅니다. 모든 호출자가 같은 방식으로 재시도하면 호출 깊이만큼 요청이 증폭되기 때문입니다. BE-commerce는 호출 경계가 짧아 이 구조를 들이지 않고 횟수 제한, jitter, 서킷, 동시성 상한으로 충분했습니다.

## 3. 로컬 브라운아웃에서 무엇을 확인했을까?

동시 상한이 PG에 닿은 요청과 닿지 않은 요청을 갈라 일반 읽기를 보호한다는 것입니다. fake PG에 지연과 timeout을 주입하고 임시 MySQL 스키마에서 도착률 2 req/s, 읽기 2 req/s, 10초의 open-loop 부하를 돌렸습니다.

| 조건 | confirm 결과 | confirm p95 | 읽기 p95 |
|---|---:|---:|---:|
| PG 300ms · 동시 상한 1 | 성공 20건 | 382.81ms | 12.94ms |
| PG 3,000ms · 상한 1 · timeout 500ms | PENDING 13건, 사전 거절 8건 | 542.04ms | 16.20ms |
| PG 3,000ms · 상한 없음 · timeout 500ms | 성공 9건, HTTP 실패 24/52 | 8.33s | 3.00s |

상한을 끄자 마지막 대조군에서 Hikari connection timeout 133건과 active connection 최대 17개가 관측됐습니다. 상한 1에서는 PG에 닿은 요청만 PENDING으로 남고 닿기 전 요청은 실패로 끊겨 일반 읽기를 보호했습니다. 이 결과가 보여 주는 것은 미확정 결제와 일반 API 지연 사이의 비용을 어디에 둘지 정한 결정이고 timeout의 길이 자체가 성능을 좌우한다는 뜻은 담겨 있지 않습니다.

항상 실패하는 조회 더블에 200개 요청과 32개 worker를 동시에 넣은 retry storm 실험에서는 delegate 호출 32회, retry event 32회, exhausted 0회, 45ms가 측정됐습니다. 공유 서킷이 먼저 열려 200×3회의 호출로 증폭되지 않았습니다. 단일 조회의 retry 예산은 별도 테스트에서 최대 3회로 제한됩니다.

## 한계와 후속 작업

실제 PG 장애에서의 retry budget 최적값, 다단 호출 체인의 error ownership, provider별 p99는 로컬 fake PG만으로 확정할 수 없습니다. 이 프로젝트에서는 이를 구현 완료라고 쓰지 않고 실험 카드로 남겼습니다.

## 참고

- [Uber - How Uber Protects Against Retry Storms](https://www.uber.com/us/en/blog/protecting-against-retry-storms/)
- [Stripe - Idempotency](https://stripe.com/blog/idempotency)
- [retry storm 실험 설계](https://github.com/beomsu-commerce/backend/blob/main/docs/34-%EA%B2%B0%EC%A0%9C-%EC%9E%AC%EC%8B%9C%EB%8F%84%EC%99%80-retry-storm-%EC%8B%A4%ED%97%98.md)
