# IT Oasis

백엔드와 시스템 내부 동작, 데이터 엔지니어링을 측정과 실패 사례로 확인해 적는 개인 기술 블로그입니다.

A personal tech blog on backend, systems internals and data engineering, written in Korean.

- 주소: https://dj258255.github.io/IT-Oasis/
- 스택: Astro 5, Tailwind CSS 4, Expressive Code, GitHub Pages

## 실행

Node 버전은 `.nvmrc`를 따르고 패키지 관리자는 pnpm입니다.

```bash
pnpm install --frozen-lockfile
pnpm dev        # http://localhost:4321
pnpm build      # dist/ 로 정적 빌드
CI=true pnpm build && node scripts/check-links.mjs dist   # 배포와 같은 조건(base /IT-Oasis)으로 확인
```

운영 빌드는 `astro.config.mjs`에서 `base`를 `/IT-Oasis`로 붙입니다. 저장소 이름을 바꾸면 블로그 주소가 함께 바뀌고 옛 주소는 리다이렉트되지 않습니다.

## 폴더

| 경로 | 역할 |
|---|---|
| `src/content/blog/1-공개/` | 목록에 나오는 글(Markdown) |
| `src/content/blog/2-내림/` | 목록에서 내린 글. `unlisted: true`이고 링크로만 열립니다 |
| `src/content/blog/3-초안/` | 사이트에 만들지 않는 글. `draft: true` |
| `src/data/topics.ts` | 주제 열 개. 공개 글에 `topics`가 없으면 빌드가 멈춥니다 |
| `src/data/categories/`, `src/data/projects/`, `src/data/site/` | 카테고리, 프로젝트 소개, 사이트 설정(JSON) |
| `src/pages/`, `src/layouts/`, `src/components/`, `src/styles/` | 화면 |
| `public/uploads/` | 글에 쓰는 그림. 글의 `slug`와 비슷한 경로 아래 둡니다. 표지는 `covers/ai-generated/`의 JPEG이고 링크 미리보기에만 쓰입니다 |
| `scripts/` | `check-content.mjs`(dev·build 전 글의 폴더와 공개 상태, 파일 이름, `slug`를 대조), `content-gate.mjs`(빌드 결과에 빠진 글이 없는지 셈), `check-links.mjs`(내부 링크 검사) |
| `tools/covers/`, `tools/diagrams/` | 표지와 도식 SVG 생성기. 사용법은 각 폴더의 README |
| `labs/de-study/`, `labs/app-scale/` | "DE 공부" 시리즈와 앱 서버 스케일 아웃 글의 실습 코드. 글이 이 경로를 링크하므로 옮기지 않습니다 |
| `.github/workflows/deploy.yml` | main 푸시 시 빌드, 누락 글 재시도, 링크 검사 후 Pages 배포 |

## 배포

main에 머지되면 GitHub Actions가 배포합니다. Astro 콘텐츠 동기화가 가끔 글을 빠뜨려서, 배포 단계는 `content-gate.mjs`로 누락 편 수를 세고 0이 될 때까지 다시 빌드합니다. 끝내 0이 안 되면 배포를 멈춥니다.

## 글 규칙

- 글 주소는 `slug`가 정합니다(`/blog/<slug>`). 폴더는 찾기 쉽게 나눈 것이라 옮겨도 주소가 바뀌지 않습니다. 이미 낸 글의 `slug`는 바꾸지 않습니다.
- 파일 이름은 순번이나 날짜로 시작합니다. 한 시리즈를 순서대로 읽는 영역(BE-commerce, 데이터 엔지니어링, 자격증, 직접 만들기의 DB와 커널과 JVM)은 `05-cluster-architecture.md`처럼 `seriesOrder`를, 나머지는 `2026-02-28-lucene-decision.md`처럼 `date`를 씁니다. 뒤는 짧은 영어 이름입니다.
- 공개 상태를 바꾸면 파일도 맞는 폴더로 옮깁니다. 어긋나면 빌드가 멈춥니다.
- 글 `date`는 처음 쓴 날로 고정하고 고쳐도 바꾸지 않습니다.
- 목록에서 내린 글은 지우지 않고 `unlisted: true`로 둡니다. 주소는 유지됩니다.
- 이력서, 자소서 같은 개인 자료는 저장소에 올리지 않습니다. `.gitignore`가 `_workspace`와 루트의 문서 파일을 막습니다.
