---
coverImage: /uploads/covers/ai-generated/project/be-commerce/be-commerce-ch30-where-automation-stops.jpg
title: '자동화를 어디서 멈출 것인가: 규칙·권한·자금이 갈리는 자리'
slug: project/be-commerce/be-commerce-ch30-where-automation-stops
description: '대사 확정, 분쟁 판정, 이상거래 심사는 규칙으로 끝낼 수 있는 것과 끝내면 안 되는 것이 섞여 있다. 남긴 셋의 이유가 각각 다르고, 남긴 자리는 2인 승인으로 잠갔다.'
date: 2026-09-23
category: study/be-commerce
topics:
  - ai
  - payments
draft: false
unlisted: true
series: "BE-commerce"
seriesOrder: 30
tags:
  - Payment
  - 운영 자동화
  - 의사결정
  - 결제 시스템
---

자동화 경계는 "규칙만으로 결정이 끝나면 배치, 판단이 필요하면 사람"으로 그었습니다. 그런데 남긴 셋은 이유가 각각 다릅니다. 하나는 자금이 움직여서, 하나는 권한이 밖에 있어서, 하나는 등급 분할 자체가 결과여서 사람이 봅니다.

- **대사 불일치 확정** — 규칙이 원인 후보를 여덟 가지로 좁히고 그중 4종은 산수·조회로 결정됩니다(차액 270원 = 수수료율 2.7%). 그래도 버튼은 사람이 누릅니다. 결정되는 4종 중 부분취소 미반영·PG 파일 지연은 **확정하는 순간 자금이 움직여** 자동화에서 일부러 뺐습니다
- **분쟁·차지백** — 판정 권한이 카드사에 있습니다. 닫는 메서드가 `resolve(id, win)`으로 승패를 밖에서 받습니다. 규칙 문제가 아니라 권한 문제라 자동화되지 않습니다
- **이상거래 심사** — 통과·추가 인증·검토·차단 네 등급 중 검토로 보내는 것이 자동화의 실패가 아니라 의도한 3분할입니다

남긴 자리는 **2인 승인**으로 잠갔습니다. 강제취소는 요청자와 승인자가 달라야 실행됩니다(`MAKER_CHECKER_VIOLATION`).
