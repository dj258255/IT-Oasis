/**
 * BE-commerce 프로젝트 허브(/projects/be-commerce)의 영역 정의.
 *
 * 영역은 저장소의 실제 모듈 경계를 따르고, 배치는 요청이 흐르는 순서를 따른다.
 * 글은 영역 하나에만 속한다. 공개된 be-commerce 글이 어느 영역에도 없으면 허브 페이지가
 * 빌드 단계에서 실패한다(src/pages/projects/be-commerce.astro).
 */

const REPO = 'https://github.com/beomsu-commerce/backend/blob/main';

export interface HubDomain {
  id: string;
  name: string;
  /** 타일에 쓰는 짧은 설명 */
  tagline: string;
  /** 목록 머리에 쓰는 설명 */
  summary: string;
  /** 저장소의 실제 패키지·영역 이름 */
  modules: string[];
  doc: { label: string; url: string };
  /** 공개 글 id (글의 slug). 순서는 seriesOrder로 다시 정렬한다. */
  posts: string[];
  /** 지도 격자 위치 (데스크톱 4열 × 2행) */
  col: number;
  row: number;
  core?: boolean;
}

const post = (slug: string) => `project/be-commerce/be-commerce-${slug}`;

export const OVERVIEW_ID = post('0-overview');

/** 이 시리즈의 글 상단 목록은 번호순 목록 대신 영역 지도로 그린다(src/components/HubSeriesNav.astro). */
export const HUB_SERIES = 'BE-commerce';
/** 프로젝트 첫 화면. 영역 지도와 영역별 글을 품은 개요 글이다(옛 /projects/be-commerce 는 여기로 넘긴다). */
export const HUB_PATH = `/blog/${OVERVIEW_ID}`;

export const hubDomains: HubDomain[] = [
  {
    id: 'entry',
    name: '유입·인증',
    tagline: '로그인과 요청 제한',
    summary: '로그인, 요청 제한, 한정 판매 대기열처럼 요청이 서비스 안으로 들어오기 전에 거치는 자리입니다.',
    modules: ['auth', 'member', 'ratelimit', 'queue'],
    doc: { label: 'ADR-009 비밀번호 해시와 이관 경로', url: `${REPO}/docs/adr/ADR-009-password-hashing-and-migration-path.md` },
    posts: [post('ch6-auth-cost'), post('ch69-password-hash-migration'), post('ch34-inflow-control-remeasured'), post('ch62-soldout-queue-never-closed')],
    col: 1,
    row: 1,
  },
  {
    id: 'storefront',
    name: '스토어프론트',
    tagline: '탐색, 장바구니, 주문',
    summary: '홈부터 주문까지 고객이 보는 화면이 결제와 같은 API 위에 있습니다.',
    modules: ['home', 'order', 'wishlist'],
    doc: { label: '스토어프론트 설계', url: `${REPO}/docs/28-스토어프론트-설계.md` },
    posts: [
      post('ch36-search-engine-two-axes'),
      post('ch38-stock-lock-real-db'),
      post('ch2-concurrency-and-load'),
      post('ch66-scan-range'),
      post('ch42-search-quality-engines'),
      post('ch45-search-filters-scale'),
      post('ch46-search-freshness-cdc'),
      post('ch52-search-tie-order'),
      post('ch53-korean-query-dictionary'),
      post('ch58-page2-count-queries'),
    ],
    col: 2,
    row: 1,
  },
  {
    id: 'payment',
    name: '결제',
    tagline: '승인, 취소, 원장',
    summary: '승인과 취소, 원장, 지갑을 다루는 이 저장소의 중심이고 PG 응답이 없는 결제는 UNKNOWN으로 두었다가 조회로 확정합니다.',
    modules: ['payment', 'ledger', 'wallet', 'point', 'escrow', 'subscription'],
    doc: { label: '결제 도메인 핵심 개념', url: `${REPO}/docs/02-결제도메인-핵심개념.md` },
    posts: [
      post('ch2-failure-design'),
      post('ch67-pg-failover-conditions'),
      post('ch4-my-docs-were-wrong'),
      post('ch15-webhook-arrived-first'),
      post('ch29-ledger-hot-entity'),
      post('ch31-pg-brownout-cap-cost'),
      post('ch32-unknown-drain-time'),
      post('ch47-unknown-recovery-backoff'),
      post('ch48-shed-browse-for-webhook'),
      post('ch26-payment-retries-retry-storm'),
      post('ch28-payment-orchestration-tradeoff'),
      post('ch19-virtual-account-reversal'),
      post('ch60-resend-budget'),
      post('ch61-deadline-propagation'),
      post('ch63-pg-read-timeout'),
    ],
    col: 3,
    row: 1,
    core: true,
  },
  {
    id: 'settlement',
    name: '정산·대사',
    tagline: '정산 집계와 대사',
    summary: '판매자에게 줄 돈을 계산하고 PG 정산 파일과 내부 기록이 맞는지 확인합니다.',
    modules: ['settlement', 'reconciliation'],
    doc: { label: '지급 대사 엔진과 지급 확정', url: `${REPO}/docs/38-지급-대사-엔진과-지급-확정.md` },
    posts: [
      post('ch8-reconciliation-judgement'),
      post('ch9-batch-ownership'),
      post('ch18-settlement-fairness'),
      post('ch21-cancel-row-overwrite'),
      post('ch22-parser-drops-refund'),
      post('ch25-payment-integrity-operations'),
      post('ch27-pending-posted-reconciliation'),
      post('ch37-split-hypothesis-rejected'),
    ],
    col: 4,
    row: 1,
  },
  {
    id: 'personalization',
    name: '개인화',
    tagline: '행동 로그로 홈 추천',
    summary: '행동 로그로 홈 추천 줄을 짜고 추론이 늦으면 인기 상품으로 물러섭니다.',
    modules: ['personalization', 'recommendation', 'pipeline (Python)'],
    doc: { label: '개인화 아키텍처', url: 'https://github.com/beomsu-commerce/personalization/blob/main/personalization/docs/01-architecture.md' },
    posts: [
      post('ch33-reco-measured-not-adopted'),
      post('ch35-cdc-default-was-slow'),
      post('ch39-cache-compression-threshold'),
      post('ch40-overload-policy-coverage'),
      post('ch41-late-events-merge'),
      post('ch43-home-pagination-session'),
      post('ch44-genpage-mini'),
      post('ch49-cdc-running-not-flowing'),
      post('ch50-genpage-empty-body'),
      post('ch51-ab-synthetic-users'),
      post('ch54-admission-observed-throughput'),
      post('ch55-compression-under-concurrency'),
      post('ch56-next-page-purchase-history'),
      post('ch57-overload-real-genpage'),
      post('ch64-genpage-lost-then-combined'),
      post('ch65-capacity-model-demand-first'),
    ],
    col: 2,
    row: 2,
  },
  {
    id: 'verification',
    name: '검증·CI',
    tagline: '실 DB 테스트와 CI',
    summary: 'PR마다 실제 MySQL과 Redis로 통합 테스트를 돌리고 건너뛴 테스트는 통과로 치지 않습니다.',
    modules: ['ci', 'testsupport'],
    doc: { label: 'CI 워크플로', url: `${REPO}/.github/workflows/ci.yml` },
    posts: [post('ch17-db-rejected-it'), post('ch59-ci-integration-time')],
    col: 1,
    row: 2,
  },
  {
    id: 'risk',
    name: '리스크',
    tagline: '이상거래, 분쟁, 제재 대조',
    summary: '이상거래 점수, 분쟁 기한, 제재 명단 대조로 돈이 나가기 전에 한 번 더 봅니다.',
    modules: ['fraud', 'dispute', 'seller'],
    doc: { label: 'FDS 규칙별 오탐', url: `${REPO}/docs/26-FDS-규칙별-오탐.md` },
    posts: [post('ch16-no-hangul-on-the-list'), post('ch20-fds-block-ignored')],
    col: 3,
    row: 2,
  },
  {
    id: 'ai',
    name: 'AI 운영',
    tagline: '운영 판단을 돕는 모델',
    summary: '장애 분석과 대사 원인 후보에 모델을 붙이되 검증기가 허락하지 않는 곳에서는 껐습니다.',
    modules: ['assist', 'timeline', 'audit'],
    doc: { label: 'AI 운영 자동화 검토', url: `${REPO}/docs/11-AI-운영자동화-검토.md` },
    posts: [
      post('ch10-ruler-first'),
      post('ch11-ruler-fooled-me'),
      post('ch13-residual-cause'),
      post('ch14-when-the-ruler-says-yes'),
      post('ch68-summary-fallback-guard'),
      post('ch23-receiver-decides-guards'),
    ],
    col: 4,
    row: 2,
  },
];

/** 지도 위의 선. 라벨은 두 영역 사이로 실제로 무엇이 건너가는지 적는다. */
export const hubEdges: { from: string; to: string; label: string }[] = [
  { from: 'entry', to: 'storefront', label: '인증된 요청' },
  { from: 'storefront', to: 'payment', label: '체크아웃 사가' },
  { from: 'payment', to: 'settlement', label: 'Outbox 이벤트' },
  { from: 'storefront', to: 'personalization', label: '행동 로그' },
  { from: 'payment', to: 'risk', label: '승인 전 점수' },
  { from: 'payment', to: 'ai', label: '운영 타임라인' },
];
