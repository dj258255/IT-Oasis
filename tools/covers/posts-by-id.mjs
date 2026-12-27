import { readdirSync, readFileSync } from 'fs';

const BLOG = '../../src/content/blog';

/** 글 주소(slug) → 파일 경로. 폴더는 공개 상태에 따라 바뀌므로 경로로 찾지 않는다. */
const bySlug = new Map();
for (const f of readdirSync(BLOG, { recursive: true })) {
  if (!f.endsWith('.md')) continue;
  const slug = readFileSync(`${BLOG}/${f}`, 'utf8').split('\n---')[0].match(/^slug:\s*(.+)$/m)?.[1].trim();
  if (slug) bySlug.set(slug, `${BLOG}/${f}`);
}

/** 표지 명세의 id는 옛 폴더 표기(대문자, 공백)를 쓰므로 주소 표기로 맞춰 찾는다. */
export const postPath = (id) => bySlug.get(id.toLowerCase().replace(/ /g, '-'));
