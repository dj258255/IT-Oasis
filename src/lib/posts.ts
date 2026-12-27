import { getCollection } from 'astro:content';
import type { CollectionEntry } from 'astro:content';
import { projects } from '../data/projects';

type BlogPost = CollectionEntry<'blog'>;

function projectStoryId(story: string): string {
  return story.replace(/^\/blog\//, '').replace(/\/$/, '');
}

function getProjectCategories(posts: BlogPost[]): Set<string> {
  const storyIds = new Set(
    projects
      .map((project) => project.story)
      .filter(Boolean)
      .map(projectStoryId),
  );

  return new Set(
    posts
      .filter((post) => storyIds.has(post.id))
      .map((post) => post.data.category),
  );
}

export interface PostProject {
  title: string;
  /** 프로젝트 첫 화면. 허브가 있으면 허브, 없으면 소개 글 */
  href: string;
  /** 소개 글의 id */
  storyId: string;
}

/**
 * 글이 어느 프로젝트에서 나왔는지 찾는 표. 프로젝트 소개 글과 카테고리가 같은 글을 그 프로젝트의 글로 본다.
 * 주제로 분류한 뒤에도 글 페이지에서 출처 프로젝트로 돌아갈 길을 남기려고 쓴다.
 */
export function buildProjectLookup(posts: BlogPost[]): Map<string, PostProject> {
  const byId = new Map(posts.map((post) => [post.id, post]));
  const lookup = new Map<string, PostProject>();
  for (const project of projects) {
    if (!project.story) continue;
    const storyId = projectStoryId(project.story);
    const story = byId.get(storyId);
    if (!story) continue;
    lookup.set(story.data.category, {
      // 카드 제목의 부제("이름 — 설명")는 떼고 이름만 쓴다
      title: project.title.split(' — ')[0],
      href: project.hub || project.story,
      storyId,
    });
  }
  return lookup;
}

/**
 * 학습 프로젝트는 카테고리 최상위 이름으로 알아본다. 프로젝트 카드가 있는 학습 프로젝트는
 * 카드의 story 카테고리로도 걸러지지만, 카드가 없는 것(토이 Kafka, 분산 시스템)은 그렇지 않아
 * 스토리 피드와 카테고리 목록에 "학습 프로젝트"가 남았다. 카드 유무와 무관하게 묶는다.
 */
const STUDY_NAMESPACE = 'study';

function isStudyPost(post: BlogPost): boolean {
  return (post.data.category || '').split('/')[0] === STUDY_NAMESPACE;
}

/**
 * 자격증 공부 시리즈 글은 시험 범위를 따라 한꺼번에 여러 편이 올라온다. 최신 스토리에 넣으면 다른 글을
 * 밀어내니 최신 줄에서만 빼고, 주제(자격증 공부)·검색·태그·RSS에는 그대로 둔다.
 * 시리즈에 묶지 않은 자격증 글(합격 후기 등)은 최신 스토리에 그대로 나온다.
 */
const CERT_NAMESPACE = 'cert';

export function isCertPost(post: BlogPost): boolean {
  return (post.data.category || '').split('/')[0] === CERT_NAMESPACE && Boolean(post.data.series);
}

function isProjectPost(post: BlogPost, projectCategories: Set<string>): boolean {
  return post.id.startsWith('project/') || isStudyPost(post) || projectCategories.has(post.data.category);
}

/**
 * All buildable posts (everything except drafts), sorted by date descending.
 * Use this for `getStaticPaths` so unlisted posts still get a page to link to.
 */
export async function getBuildablePosts() {
  return (await getCollection('blog'))
    .filter((p) => !p.data.draft)
    // 날짜가 같으면 읽힌 순서(파일 위치)에 맡기지 않고 시리즈 뒤 편, 그다음 id 역순으로 고정한다.
    .sort(
      (a, b) =>
        b.data.date.valueOf() - a.data.date.valueOf() ||
        (b.data.seriesOrder ?? 0) - (a.data.seriesOrder ?? 0) ||
        (a.id < b.id ? 1 : -1),
    );
}

/**
 * Publicly listed posts (non-draft AND non-unlisted), sorted by date descending.
 * Use this for every listing, search index, RSS feed, and related-post computation.
 */
export async function getPublishedPosts() {
  const posts = (await getBuildablePosts()).filter((p) => !p.data.unlisted);
  // 목록에 나오는 글은 주제가 있어야 스토리의 주제 줄과 주제 목록에 걸린다. 빠진 글이 있으면 빌드를 세운다.
  const missing = posts.filter((p) => p.data.topics.length === 0).map((p) => p.id);
  if (missing.length > 0) {
    throw new Error(`주제(topics)가 없는 공개 글: ${missing.join(', ')}. src/data/topics.ts 의 id 를 frontmatter 에 넣는다.`);
  }
  return posts;
}

/**
 * Project write-ups and study projects stay reachable from the Projects page, but do not
 * appear in the general Story feed, site search, category/tag listings, or RSS.
 */
export async function getStoryPosts() {
  const posts = await getPublishedPosts();
  const projectCategories = getProjectCategories(posts);
  return posts.filter((post) => !isProjectPost(post, projectCategories));
}

/** Project write-ups that can be surfaced after entering through a project. */
export async function getProjectPosts() {
  const posts = await getPublishedPosts();
  const projectCategories = getProjectCategories(posts);
  return posts.filter((post) => isProjectPost(post, projectCategories));
}

/**
 * 홈 "최신 스토리" 피드 — 사이트의 최신 글을 모으되, 프로젝트 카드로 이미 노출되는
 * 소개/회고 글(story)은 뺀다. 그것까지 넣으면 피드가 프로젝트 행과 같은 카드로 채워진다.
 * 개발기·사례·일반 글이 여기로 흐른다. 검색·태그·RSS 규칙은 그대로 둔다.
 */
export async function getFeedPosts() {
  const posts = await getPublishedPosts();
  const storyIds = new Set(
    projects.map((project) => project.story).filter(Boolean).map((s) => projectStoryId(s as string)),
  );
  return posts.filter((post) => !storyIds.has(post.id) && !isCertPost(post));
}
