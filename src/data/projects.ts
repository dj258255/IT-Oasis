import fs from 'node:fs';
import path from 'node:path';

export interface LinkItem {
  label: string;
  url: string;
}

export type LinkField = string | LinkItem[];
export type ProjectType = 'team' | 'side' | 'toy';
/** 프로젝트가 속한 저장소 묶음. 없으면 개인·팀·토이로 나눈다. */
export type ProjectOrg = 'ai-workkit' | 'be-commerce';

export interface Project {
  title: string;
  description: string;
  image: string;
  tags: string[];
  category: string;
  /** 프로젝트 목록에서 사용할 노출 분류. 블로그 카테고리와는 별도로 관리한다. */
  projectType: ProjectType;
  org?: ProjectOrg;
  date: string;
  github: LinkField;
  website: LinkField;
  story: string;
  /** 프로젝트 카드를 눌렀을 때 story 대신 여는 허브 페이지. story는 개요 글로 남는다. */
  hub?: string;
  order?: number;
  /** true면 프로젝트 카드를 목록에서 숨긴다 (포스트의 draft와 같은 개념). */
  draft?: boolean;
}

const projDir = path.join(process.cwd(), 'src/data/projects');
const files = fs.existsSync(projDir)
  ? fs.readdirSync(projDir).filter(f => f.endsWith('.json'))
  : [];

export const projects: Project[] = files
  .map(file => {
    const data = JSON.parse(fs.readFileSync(path.join(projDir, file), 'utf-8'));
    return {
      ...data,
      // 프로젝트 데이터에 노출 분류가 없으면 기존 team/personal/study 카테고리를
      // 포트폴리오 노출 기준에 맞춰 team/side로 정리한다.
      projectType: data.projectType
        || (data.category === 'team' ? 'team' : 'side'),
    };
  })
  .filter(data => !(data.draft ?? false))
  // 최신순(날짜 내림차순)으로 정렬한다. 날짜가 같으면 order를 보조 키로 쓴다.
  .sort((a, b) => {
    const diff = new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime();
    return diff !== 0 ? diff : (a.order ?? 999) - (b.order ?? 999);
  })
  .map(data => ({
    title: data.title || '',
    description: data.description || '',
    image: data.image || '',
    tags: data.tags || [],
    category: data.category || '',
    projectType: data.projectType as ProjectType,
    org: data.org as ProjectOrg | undefined,
    date: data.date ? new Date(data.date).toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' }) : '',
    github: Array.isArray(data.github) ? data.github : (data.github || ''),
    website: Array.isArray(data.website) ? data.website : (data.website || ''),
    story: data.story || '',
    hub: data.hub || undefined,
    order: data.order ?? 999,
    draft: data.draft ?? false,
  }));

const projectTypeLabels: Record<ProjectType, string> = {
  team: '팀 프로젝트',
  side: '개인 프로젝트',
  toy: '토이 프로젝트',
};
const orgLabels: Record<ProjectOrg, string> = { 'ai-workkit': 'ai-workkit', 'be-commerce': 'BE-commerce' };

/** 첫 화면에서 프로젝트 옆에 보이는 묶음 이름 */
export const projectGroupLabel = (project: Project) =>
  project.org ? orgLabels[project.org] : projectTypeLabels[project.projectType];

/** 카드 없이 이름과 한 줄 설명만 보이는 저장소 */
interface RepoRow {
  name: string;
  summary: string;
}

export interface ProjectGroup {
  id: string;
  title: string;
  summary: string;
  link?: LinkItem;
  projects: Project[];
  repoSets?: { title: string; repos: RepoRow[] }[];
}

export const AI_WORKKIT_URL = 'https://github.com/ai-workkit';

const inOrg = (org: ProjectOrg) =>
  projects.filter((p) => p.org === org).sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
const ofType = (type: ProjectType) => projects.filter((p) => !p.org && p.projectType === type);

/** 프로젝트 화면의 묶음. 위에서부터 이 순서로 보인다. */
export const projectGroups: ProjectGroup[] = [
  {
    id: 'ai-workkit',
    title: 'ai-workkit',
    summary: 'AI에게 실제 업무를 맡길 때 필요한 도구를 모은 깃허브 조직입니다. AI가 한 일은 테스트와 서버 기록으로 확인하고, 되돌리기 어려운 일은 사람이 승인한 뒤 실행합니다.',
    link: { label: '조직 깃허브', url: AI_WORKKIT_URL },
    projects: inOrg('ai-workkit'),
    repoSets: [
      {
        title: '일감과 지식',
        repos: [
          { name: 'software-factory', summary: '일감을 코딩 에이전트에게 맡기고 검증을 통과한 결과만 PR로 올립니다' },
          { name: 'llm-wiki', summary: '에이전트가 배운 것을 쌓고 사람이 고른 규칙만 다음 작업에 넣습니다' },
          { name: 'ontology', summary: '일감, 실행, PR, 배포, 사람을 이어 놓고 조회합니다' },
        ],
      },
      {
        title: '업무 봇',
        repos: [
          { name: 'review-bot', summary: '여러 저장소가 함께 쓰는 PR 리뷰 봇입니다' },
          { name: 'deploy-check', summary: '배포 직후 기존 기능이 새 버전에서도 되는지 확인합니다' },
          { name: 'ui-qa', summary: '고객 화면을 브라우저로 직접 조작해 확인합니다' },
          { name: 'ops-board', summary: '늘 느린 API와 쓸모없는 알림을 찾아 고칠 후보로 올립니다' },
          { name: 'work-bot', summary: '메신저의 업무 질문에 근거를 붙여 답합니다' },
        ],
      },
      {
        title: '봇이 함께 쓰는 기반',
        repos: [
          { name: 'bot-runtime', summary: '봇을 정의 파일 하나로 올려 함께 돌립니다' },
          { name: 'bot-approval', summary: '봇이 제안한 일을 사람이 승인했는지 확인하고 서명합니다' },
          { name: 'bot-guard', summary: '승인된 일만 실행합니다' },
          { name: 'bot-record', summary: '모든 봇의 실행을 같은 형식으로 남기고 다시 채점합니다' },
          { name: 'bot-deploy', summary: '쿠버네티스, 일반 서버, 개인 맥에 같은 구성으로 올립니다' },
        ],
      },
    ],
  },
  {
    id: 'be-commerce',
    title: 'BE-commerce',
    summary: '주문과 결제부터 정산, 개인화 추천, 데이터 적재까지 이커머스 하나를 두고 만든 저장소입니다.',
    projects: inOrg('be-commerce'),
  },
  { id: 'side', title: '개인 프로젝트', summary: '혼자 기획하고 만든 서비스와 도구입니다.', projects: ofType('side') },
  { id: 'team', title: '팀 프로젝트', summary: '여러 사람과 함께 만든 서비스입니다.', projects: ofType('team') },
  { id: 'toy', title: '토이 프로젝트', summary: '동작 원리를 배우거나 생활의 불편을 덜려고 작게 만들었습니다.', projects: ofType('toy') },
];
