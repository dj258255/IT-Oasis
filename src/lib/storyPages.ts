import { base } from './config';

/** 스토리 목록 한 쪽에 보이는 글 수 */
export const STORY_PAGE_SIZE = 20;

/** 첫 쪽은 /blog 하나로만 연다 */
export function storyPageHref(page: number): string {
  return page === 1 ? `${base}/blog` : `${base}/blog/page/${page}`;
}
