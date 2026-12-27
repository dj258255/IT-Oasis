---
coverImage: /uploads/covers/ai-generated/project/be-commerce/be-commerce-ch23-receiver-decides-guards.jpg
title: 'AI 출력의 안전 기준은 수신자에 따라 달라져야 하는가'
slug: project/be-commerce/be-commerce-ch23-receiver-decides-guards
description: '앞 편의 사실 묶음·검증기·포트를 운영자용 서술에 그대로 재사용했다. 받는 사람이 상담원이 아니라 운영자라 가드가 오히려 줄었고, 숫자로 28% 짧아진 것을 개선으로 읽은 것이 나중에 틀린 것으로 드러났다.'
date: 2026-09-20
category: study/be-commerce
topics:
  - ai
draft: false
unlisted: true
series: "BE-commerce"
seriesOrder: 23
tags:
  - Payment
  - LLM
  - 운영 자동화
  - 평가
  - 결제 시스템
---

[앞 편](/blog/project/be-commerce/be-commerce-ch10-ruler-first)에서 잣대를 먼저 만들어 둔 값은 두 번째 기능이 그대로 재사용할 때 나왔습니다. 대사 화면에서 "이 주문에 무슨 일이 있었나"를 한 문단으로 돌려주는 **운영자용 서술**에 사실 묶음·검증기·포트를 그대로 썼고, 새로 만든 것은 어댑터와 창구뿐입니다.

그런데 받는 사람이 상담원이 아니라 **운영자**라 가드가 오히려 줄었습니다.

![같은 사실 묶음을 고객용 초안과 운영자용 서술로 갈라 쓸 때 가드가 다르게 걸리는 자리. 내부 용어는 고객용에서 막고 운영자용에서는 화면과 대조해야 하니 그대로 내보내며, 말투는 고객용만 다듬고, 없는 숫자는 둘 다 버린다](/uploads/project/be-commerce/diagrams/flow-guard-receiver.svg)

| | 고객용 초안 | 운영자용 서술 |
|---|---|---|
| 내부 용어 | 막아야 한다 | **그대로 나와야 한다** — 화면과 대조해야 하니까 |
| 말투 | 다듬어야 한다 | 상관없다 |
| 없는 숫자 | 버린다 | **버린다** (유일하게 남는 위험) |

**무엇을 막고 무엇을 안 막을지는 받는 사람이 정합니다.** 가드를 필요 없는 곳에 늘리면 무엇이 왜 있는지 흐려지고, 그래서 남는 위험 하나만 막았습니다. 대가는 가드를 줄인 자리의 결함을 제가 다시 못 본다는 것입니다.

## 숫자로는 28% 짧았는데 그게 개선이 아니었다

기준선 위에서 같은 사실 10건을 나란히 태웠습니다.

| | 출처 없는 숫자 | 기권 | 평균 길이 |
|---|---|---|---|
| 템플릿(기준선) | 0건 | 0건 | 324자 |
| qwen3:8b | 0건 | 0건 | **232자** |

숫자로는 28% 짧습니다. **이걸 개선으로 읽은 게 나중에 틀린 것으로 드러납니다.** 평가자는 긴 답을 선호하도록 알려져 있는데, 그걸 모르고 짧아진 것을 좋아졌다고 읽었습니다.

길이를 지표에서 뺐습니다. 대신 프롬프트나 모델을 견줄 때는 둘을 나란히 놓고 고르는 **쌍 비교**를 씁니다. 순서를 무작위로 하되 저장하고, 고르기 전에는 어느 쪽이 모델인지 안 보이게 합니다.

**그래도 기본값은 바꾸지 않았습니다.** "읽기 좋은가"는 사람이 읽고 판단한 표본이 있어야 하는데 아직 0건입니다.

## 남은 구멍

- **쌍 비교 표본은 아직 0건입니다.** 기본값을 켜는 기준은 절대 품질이 아니라 기존 방식 대비 개선이고, 그건 사람이 확인해야 합니다.
- 심판 모델로 그 표본을 대신하려던 시도는 [심판 편향 편](/blog/project/be-commerce/be-commerce-ch24-judge-order-flip)에서 실패했습니다.

## 참고

- 쌍 비교와 절대 점수의 차이: [SuperAnnotate](https://www.superannotate.com/blog/llm-as-a-judge-vs-human-evaluation), [Eugene Yan](https://eugeneyan.com/writing/llm-evaluators/)
- 평가자의 길이 편향: [arXiv 2410.20266](https://arxiv.org/pdf/2410.20266)
- 앞 편(사실 묶음과 검증기): [모델 초안의 숫자 출처 검증](/blog/project/be-commerce/be-commerce-ch10-ruler-first)
