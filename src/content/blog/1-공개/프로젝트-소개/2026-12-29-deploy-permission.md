---
title: '봇의 배포 승격 권한'
slug: project/ai-workkit/deploy-permission
description: '봇에게 쓰기 토큰을 주지 않고 배포를 승격시키는 설계를 승격 한 건을 따라가며 설명합니다. 제안, 조건 검사, 두 사람의 승인과 서명, 한 번만 하는 실행, 되읽기, 기록까지의 여섯 단계와 지금 코드로 이어지지 않은 곳을 함께 적습니다. 운영 전입니다.'
date: 2026-12-29
category: ai
topics:
  - ai
  - projects
tags:
  - AI
  - 에이전트
  - 배포
  - 권한
  - 승인
  - ai-workkit
draft: false
---

봇에게 주는 배포 권한은 제안까지입니다. 제안을 사람 둘이 승인하면 서명한 문서가 나옵니다. 그 문서에 적힌 일은 모델을 부르지 않는 실행기 하나가 한 번 실행합니다.

[ai-workkit](https://github.com/ai-workkit)에서 이 길을 맡는 저장소를 배포 승격 한 건으로 따라가 보겠습니다. 대상은 예시 서비스 `checkout`의 운영 승격입니다. 운영 전이고 처음부터 끝까지 이어서 돌린 적은 없습니다. 단계마다 코드가 어디까지 있는지 함께 적습니다.

## 승격 한 건은 어디를 지나갈까?

저장소 다섯을 지납니다. 앞에서 확인하고 묻는 쪽과 뒤에서 바꾸는 쪽이 서로 다른 프로세스이고 변경 토큰은 뒤쪽에만 있습니다.

![deploy-check가 제안하고 ontology가 조건을 검사하며 bot-approval이 두 사람의 승인을 받아 서명하면 bot-guard가 설정 저장소에 한 번 커밋하고 bot-record에 결과를 남긴다](/uploads/blog/ai/ai-workkit/p2-path.png)

여러 봇이 저마다 쓰기 토큰을 가지면 그중 하나가 외부 글에 숨은 지시를 따랐을 때 토큰으로 할 수 있는 일이 모두 열립니다. 그래서 [bot-guard](https://github.com/ai-workkit/bot-guard)의 실행기만 변경 토큰을 읽고 그 프로세스는 모델을 부르지 않습니다.

## 승격은 실제로 무엇을 바꿀까?

설정 저장소 파일의 이미지 digest 한 줄입니다. digest는 이미지 내용으로 정해지는 해시라 확인한 이미지와 올리는 이미지가 같은지 글자로 비교할 수 있습니다. 어느 파일의 어느 줄인지는 실행기 설정에 미리 적습니다.

```toml
# bot-guard guard.toml.example에서 옮김
[[exec.allow]]
action = "promote_deploy"
version = "8656ea2b88206f7f"   # 액션 정의 파일의 해시 앞 16자
targets = ["service:checkout"]
approvals = 2

[[exec.promote.files]]
service = "service:checkout"
env = "prod"
path = "apps/checkout/prod/kustomization.yaml"
line_prefix = "    digest: sha256:"
```

허용 목록에 없는 동작, 대상, 정의 버전은 승인 문서가 있어도 실행하지 않습니다.

## 봇은 제안에 무엇을 담을까?

바꿀 값과 그 근거를 담습니다. [deploy-check](https://github.com/ai-workkit/deploy-check)가 낼 제안의 형식은 설계 문서에 이렇게 정해 두었습니다.

```json
{
  "action_type": "promote_deploy",
  "params": {
    "service": "<서비스 ID>", "from_env": "dev", "to_env": "prod",
    "image_digest": "<64자>", "check_run": "<확인 실행 ID>", "notes": "notes.md"
  },
  "reason": "기대값 4개 파일 통과, 3자 비교 차이 0건",
  "bound_sha": "<설정 저장소 커밋>"
}
```

`reason`의 숫자는 형식을 보여 주는 예입니다. 배포 노트는 두 버전 사이에 머지된 PR을 규칙으로 나눠 만들고 이유 문장은 규칙 코드가 개수로 씁니다.

이 파일을 만드는 코드는 아직 없습니다. 먼저 풀 것도 둘 있습니다. 액션 정의는 제안할 수 있는 봇을 `deploy-check`로 적었는데 런타임에 등록한 봇 ID는 `deploy-verify`라 지금 정의로는 거부됩니다. 확인 실행을 담는 객체에는 이미지 digest 속성이 없어 "같은 이미지가 통과했는지"를 어떻게 채울지도 정해야 합니다.

## 제안을 받기 전에 무엇을 확인할까?

네 가지 조건을 봅니다. [ontology](https://github.com/ai-workkit/ontology)는 봇이 할 수 있는 동작을 이름, 인자, 조건, 승인 방식까지 파일 하나로 정의합니다.

```yaml
# ontology actions/promote_deploy.yaml에서 줄임
id: promote_deploy
risk: high
validation:
  - id: check_passed        # 같은 digest가 24시간 안에 확인을 통과
    stages: [propose, sign]
  - id: running_in_source   # 출발 환경에 그 digest가 떠 있음
    stages: [propose, sign]
  - id: no_open_incident    # 대상 서비스에 열린 sev1, sev2 장애 없음
    stages: [propose, sign]
  - id: outside_freeze      # 배포 금지 시간대가 아님
    stages: [propose, sign, execute]
submission:
  {approvals: 2, self_approval: forbid,
   bind_sha: config_head, expires_in: 7200}
revert: {kind: action, action: rollback_deploy}
```

`stages`는 같은 조건을 언제 다시 볼지를 뜻합니다. 제안할 때 장애가 없었어도 두 번째 승인이 눌릴 때 장애가 열려 있으면 서명하지 않으려는 설계입니다.

지금은 정의와 검사기까지 있습니다. 네 조건을 판정하는 함수와 제안을 받는 API는 아직 없습니다. 실행 단계의 배포 금지 시간 검사는 bot-guard에 구현돼 있습니다.

## 승인 버튼을 누르면 무엇을 다시 볼까?

누른 시점의 자격과 내용을 다시 봅니다. [bot-approval](https://github.com/ai-workkit/bot-approval)은 버튼이 눌릴 때마다 만료, 커밋, 카드 해시를 확인하고 누른 사람이 요청자 본인인지, 승인 허용 목록에 있는지도 봅니다. 서로 다른 두 사람의 승인이 모이면 ed25519로 서명한 승인 문서를 냅니다.

![ontology의 제안 원본으로 승인 카드를 만들어 해시를 저장한다. 승인자가 버튼을 누를 때 만료와 커밋과 카드와 본인 여부를 검사하고 두 명이 차면 서명한 문서를 만든다](/uploads/blog/ai/ai-workkit/p2-approval.png)

누가 승인할 수 있는지는 지금 bot-approval의 규칙 파일이 정합니다. 위험도가 high인 동작은 승인 수를 2보다 작게 적으면 서버가 시작하지 않습니다.

```json
{
  "promote_deploy": {
    "min_approvals": 2,
    "approvers": ["person:alice", "person:bob"]
  }
}
```

액션 정의의 승인 역할을 ontology에서 읽어 오는 연결과 카드를 메신저로 보내는 일은 남아 있습니다.

## 승인하는 사이에 커밋이 늘면 어떻게 될까?

승인을 커밋 하나와 화면 하나에 고정해 둡니다. 제안의 `bound_sha`는 설정 저장소 브랜치의 그때 head이고 그 사이 다른 커밋이 올라가면 그 승인은 쓸 수 없습니다. 승인자가 본 카드도 해시로 저장해 서명에 넣습니다. 카드 윗부분은 서명되는 값으로 만들고 봇이 쓴 이유는 "신뢰 안 됨" 표시 아래에 따로 둡니다.

```text
승인 요청: promote_deploy          (예시 화면을 줄인 것)
위험도: high
되돌리기: 가능(액션 rollback_deploy)
대상: service:checkout
커밋: 3f9c…
image_digest: 8a41…
── 신뢰 안 됨: 봇이 쓴 이유. 실행 내용은 위쪽만 봄
│ 기대값 4개 파일 통과, 3자 비교 차이 0건
```

지금은 여기서 길이 끊깁니다. 라이브러리는 넘겨받은 현재 커밋과 `bound_sha`를 비교하지만 승인 서버에는 버튼을 누를 때 커밋을 다시 읽는 코드가 없습니다. 그래서 서버는 `bound_sha`가 있는 제안을 `422 bound_sha_unsupported`로 거절합니다. `promote_deploy`는 `bound_sha`가 필수라 이 승격은 아직 승인 단계에 들어가지 못합니다. 확인할 수 없는 조건이 붙은 제안은 받지 않기로 했습니다.

## 실행기는 서명한 문서만 받으면 바로 실행할까?

한 번 더 검사한 뒤 실행합니다. bot-guard는 서명, 만료, 승인자 수를 확인하고 서명된 값으로 카드를 다시 만들어 승인자가 본 해시와 맞춥니다. 이어서 허용 목록, 대상, 인자, 배포 금지 시간을 봅니다. 모두 통과하면 승인 하나를 저장소에 선점하고 그때 처음 바깥을 부릅니다.

![승인 문서를 검증하고 선점한 뒤 설정 저장소의 digest 한 줄을 커밋한다. 커밋의 부모와 줄 수와 값을 되읽어 성공, 실패, 모름으로 나눈다](/uploads/blog/ai/ai-workkit/p2-guard.png)

같은 승인 문서는 두 번 실행하지 않고 실패해도 자동으로 다시 시도하지 않습니다. 새 커밋의 부모를 `bound_sha`로 만들고 강제 갱신을 끄기 때문에 확인한 직후에 다른 커밋이 올라가면 저장소가 갱신을 거부합니다.

## 실행됐다는 것은 어떻게 알까?

실행한 결과를 다시 읽어서 압니다. 실행기는 커밋 메시지에 적은 제안 ID로 커밋을 찾아 부모, 바뀐 파일, 바뀐 줄 수, digest 값을 승인 내용과 비교합니다.

| 상태 | 뜻 | 다음 |
|---|---|---|
| `succeeded` | 적용을 읽어서 확인함 | 끝 |
| `failed` | 적용되지 않았거나 승인 내용과 다름 | 새 제안 |
| `unknown` | 적용됐는지 모름 | 확정할 때까지 같은 대상의 실행을 막음 |

타임아웃 뒤에 실패로 적으면 이미 올라간 커밋 위에 다시 승격할 수 있어 모르는 상태를 따로 뒀습니다. 성공은 설정 커밋까지를 말합니다. 새 버전이 실제로 떴는지는 이 실행기가 보지 않습니다. 확인은 127.0.0.1의 가짜 GitHub와 실제 git 저장소로 했고 실제 GitHub에는 아직 쓰지 않았습니다.

## 누가 무엇을 승인했는지는 어디에 남을까?

봇이 공통으로 쓰는 실행 기록에 남습니다. 실행기는 결과를 [bot-record](https://github.com/ai-workkit/bot-record) 형식의 JSON 한 줄로 냅니다.

```json
{"bot.id": "bot-guard", "bot.proposal_id": "prop-0001",
 "bot.approval_status": "approved", "bot.approved_by": "alice",
 "bot.execution_status": "success", "bot.category": "readback_ok"}
```

README의 `create_issue` 예를 줄인 것입니다. bot-record에는 봇을 부른 횟수와 남은 기록 수를 하루 단위로 대조하는 명령이 있어 빠진 기록을 정상으로 보지 않습니다. 실행기의 줄을 수집기로 보내는 연결은 아직 없습니다.

## 잘못 올렸으면 어떻게 되돌릴까?

전에 배포한 digest로 가는 `rollback_deploy`를 같은 길로 냅니다. 장애 중에 쓰는 동작이라 승인은 한 사람이고 배포 금지 시간과 열린 장애는 보지 않습니다. 받는 digest는 그 환경에 배포한 적이 있는 것으로 한정합니다.

이 동작은 지금 정의만 있습니다. bot-guard의 핸들러 목록은 `create_issue`, `open_pr`, `mute_alert`, `promote_deploy`, `block_ip`이고 롤백 핸들러는 없습니다. 운영에 붙이기 전에 있어야 하는 코드입니다.

## 지금 이 길은 어디까지 이어질까?

각 단계의 부품은 있고 단계 사이가 비어 있습니다.

| 단계 | 있는 것 | 비어 있는 것 |
|---|---|---|
| 확인과 제안 | 기대값 실행, 응답 비교, 배포 노트 | 제안 파일 생성, 봇 ID와 digest 정리 |
| 조건 검사 | 액션 정의와 정의 검사 | 조건 판정 함수, 제안 API |
| 승인 | 승인 게이트, 카드 생성, 서명 | 커밋 다시 읽기, 카드 전송 |
| 실행 | 검증, 1회 실행, 승격 커밋, 되읽기 | 승인 문서를 넘기는 연결, 실제 GitHub 확인 |
| 기록 | 공통 형식, 일일 대조 | 실행기 기록의 전송 |
| 롤백 | 액션 정의 | 실행 핸들러 |

처음 정한 선은 이 빈칸과 상관없이 지금 코드에 있습니다. 봇이 내는 것은 제안이고 운영 설정을 바꾸는 토큰은 모델을 부르지 않는 실행기만 읽습니다. 봇들이 어떤 근거로 판정하는지는 [업무 봇의 판정 기준](/blog/project/ai-workkit/bot-judgment)에 적었습니다.
