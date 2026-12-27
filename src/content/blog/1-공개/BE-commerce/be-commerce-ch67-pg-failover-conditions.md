---
title: 'PG failover의 허용 조건'
slug: project/be-commerce/be-commerce-ch67-pg-failover-conditions
description: '타임아웃이 난 승인을 다른 PG로 넘기면 원 PG에서 이미 처리됐을 수 있어 이중 결제가 된다. failover는 요청이 원 PG에 닿지 못한 것이 확실한 경우로만 제한하고, 취소와 조회는 승인한 원 PG로 보내며, PG를 고르는 시점을 결제창 전으로 옮긴 기준을 정리한다.'
date: 2026-03-02
category: study/be-commerce
topics:
  - payments
draft: false
series: "BE-commerce"
seriesOrder: 2.1
tags:
  - Payment
  - PG
  - failover
  - 결제 시스템
---

PG failover는 승인 요청을 다른 PG로 넘기는 일입니다. 국내 상위 PG사도 한 시간씩 장애가 나므로 PG를 여럿 두고 하나가 죽으면 넘기고 싶어지는데 승인 요청은 함부로 넘길 수 없습니다. 타임아웃이 난 요청은 원 PG에서 이미 승인됐을 수 있고 그 상태로 다른 PG에 다시 승인하면 이중 결제가 되기 때문입니다. 넘겨도 되는지는 요청이 원 PG에 닿을 수 있었는지 하나로 갈립니다.

BE-commerce는 [결제 타임아웃을 `UNKNOWN`으로 보존하는 설계](/blog/project/be-commerce/be-commerce-ch2-failure-design) 위에 그 조건으로 failover를 걸었습니다. 이 글은 넘겨도 되는 응답과 안 되는 응답을 가른 기준, 취소와 조회를 어느 PG로 보내는지, PG를 고르는 시점을 왜 결제창 전으로 옮겼는지를 정리합니다.

## 결론부터

- 다른 PG로 넘기는 failover는 요청이 기존 PG에 도달하지 않았다는 사실이 확인된 경우로만 제한합니다.
- 타임아웃과 그 밖의 예외는 원 PG에서 처리됐을 수 있어 절대 넘기지 않고 `UNKNOWN`으로 둡니다.
- 취소와 조회는 승인한 원 PG로 보냅니다. 다른 PG에 물으면 살아 있는 결제가 없다고 나옵니다.
- 결제창 방식에서는 승인 단계 failover가 성립하지 않아 PG를 고르는 시점을 결제창을 띄우기 전으로 옮겼습니다.

## 1. 어떤 응답이면 넘겨도 될까?

요청이 그 PG에 닿지도 못한 것이 확실할 때만 넘깁니다.

![PG 응답을 셋으로 나눈 판정. 승인됐거나 카드가 거절됐으면 안 넘기고 응답이 없거나 예외가 났으면 승인됐을 수 있어 절대 안 넘기며 연결 실패나 차단기 열림처럼 요청이 닿지 않은 경우에만 다음 PG로 넘긴다](/uploads/project/be-commerce/diagrams/flow-pg-routing.svg)

| PG 응답 | failover | 왜 |
|---|---|---|
| SUCCESS / FAILED(카드 거절) | 안 넘김 | 됐거나, 다른 PG로 가도 똑같이 거절(잔액 부족은 어디든 부족) |
| TIMEOUT(미확정) / 그 밖의 예외 | 절대 안 넘김 | 원 PG에서 이미 처리됐을 수 있다. 넘기면 이중결제다 |
| 요청 미도달(연결 실패·서킷 오픈) | 다음 PG로 넘김 | PG가 요청을 아예 못 받았다 |

표의 두 번째 줄이 가장 비싼 줄입니다. 닿았을 수 있으면 넘기지 않습니다. 경로는 가중치로 우선순위를 줍니다(`PgRoute.of("TOSS", tossAdapter, 10)`, `PgRoute.of("NICE", niceAdapter, 5)`). 모든 PG가 안 되면 `UNKNOWN`으로 돌려 복구 배치에 맡깁니다.

라우터는 `ResilientPgClient`가 감싸는 대상(`pgDelegate`) 자리에 끼웠고 `@Primary`는 하나로 뒀습니다. 둘이면 스프링이 못 정하고 라우터를 차단기 밖에 두면 차단기를 잃기 때문입니다.

## 2. 취소와 조회는 어느 PG로 보낼까?

승인한 원 PG로 보냅니다. 취소와 조회가 "가용한 첫 PG"로 나가면 Toss로 승인된 결제를 다른 PG에 조회했을 때 없다고 나오고 복구 배치가 살아 있는 결제를 실패로 확정합니다. `UNKNOWN` 복구와 보상을 통째로 깨는 자리입니다.

그래서 `Payment.pgProvider`로 원 PG를 찾아 보냅니다. provider가 있는데 경로에 없으면 보내지 않고 예외를 던집니다. provider를 모르는 옛 결제는 순회하되 조회는 `IN_PROGRESS`를 반환합니다.

## 3. PG는 언제 고를까?

결제창을 띄우기 전입니다. 승인 단계에서 고르는 것을 막는 조건이 둘 있었습니다. `/confirm`이 `paymentKey`를 받는 시점은 고를 시점이 이미 지난 뒤라 서버에 고를 자리가 없습니다. 결제창(PSP 토큰) 방식에서는 승인 키가 그 PG의 결제창에서 인증을 마쳐야 발급되는 토큰이라 다른 PG에는 모르는 거래이고 넘겨도 성공률이 0입니다.

고르는 시점을 앞으로 옮기는 것이 표준이었습니다. 포트원 스마트 라우팅은 채널 대신 `channelGroupId`를 받아 요청 시점에 비율로 PG를 고릅니다. 한 거래를 여러 PG에 차례로 재시도하는 캐스케이딩은 기술적으로 가능하지만 소비자 체크아웃에서는 거의 쓰이지 않고 책임과 네트워크 컴플라이언스 리스크가 승인률 이득보다 큽니다.

프론트가 결제창을 띄우기 전에 `POST /api/v1/payments/init`을 부르고 서버는 차단기가 열린 PG를 빼고 남은 것 중 가중치 비례로 하나를 골라 돌려줍니다. 전부 아파도 하나는 골라 줍니다.

## 한계와 후속 작업

멀티 PG 라우팅은 기본값이 꺼져 있고 경로는 가짜 PG 둘입니다. 두 실 PG 사이의 failover 성공률과 수수료, 승인율 비교는 실 계약이 있어야 할 수 있습니다. PG를 여럿 두는 것이 장애를 줄이는지 복잡성을 옮기는지는 [다중 PG 연동의 트레이드오프](/blog/project/be-commerce/be-commerce-ch28-payment-orchestration-tradeoff)에 따로 적었습니다.

## 정리

failover의 기준은 요청이 그 PG에 닿을 수 있었는지 하나입니다. 닿았을 수 있으면 넘기지 않고 `UNKNOWN`으로 두어 조회가 확정하게 합니다. 취소와 조회는 승인한 원 PG로 갑니다. 결제창 방식에서는 결제창을 띄우기 전이 PG를 고를 수 있는 유일한 시점입니다.

## 참고

- 전체 코드는 [Spring Modulith 기반 결제 시스템](https://github.com/dj258255/BE-commerce)에 있습니다.
- 포트원 스마트 라우팅의 채널 그룹과 PSP 토큰 방식 결제창의 제약은 포트원 개발자 문서를 참고했습니다.
