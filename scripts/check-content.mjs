// 글 파일이 제자리에 있는지 빌드 전에 본다.
//
// 폴더는 관리용이고 주소는 프런트매터의 slug가 정한다. 둘이 어긋나는 실수를 여기서 막는다.
//   1-공개/  draft, unlisted 둘 다 false
//   2-내림/  unlisted: true (링크로만 열린다)
//   3-초안/  draft: true (사이트에 만들지 않는다)
//
// 파일 이름은 정렬되는 접두사로 시작한다.
//   한 시리즈를 순서대로 읽는 영역(NUMBERED)  05-cluster-architecture.md      seriesOrder와 같은 번호
//   나머지 영역                              2026-02-28-lucene-decision.md  date와 같은 날짜
import fs from 'node:fs';
import path from 'node:path';

const BLOG = 'src/content/blog';
const FOLDERS = ['1-공개', '2-내림', '3-초안'];
const NUMBERED = ['BE-commerce', '데이터-엔지니어링', '자격증', '직접-만들기/DB', '직접-만들기/커널', '직접-만들기/JVM'];

const problems = [];
const bySlug = new Map();
const count = Object.fromEntries(FOLDERS.map((f) => [f, 0]));

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : entry.name.endsWith('.md') ? [full] : [];
  });

for (const file of walk(BLOG)) {
  const rel = path.relative(BLOG, file).normalize('NFC');
  const head = fs.readFileSync(file, 'utf8').split('\n---')[0];

  const want = /^draft:\s*true/m.test(head) ? '3-초안' : /^unlisted:\s*true/m.test(head) ? '2-내림' : '1-공개';
  const folder = rel.split(path.sep)[0];
  if (folder !== want) problems.push(`${rel}: 글 상태로는 ${want}/ 에 있어야 합니다`);
  else count[folder] += 1;

  const area = rel.split(path.sep).slice(1).join('/');
  const field = (name) => head.match(new RegExp(`^${name}:\\s*['"]?([^'"\\n]*)`, 'm'))?.[1].trim() ?? '';
  let prefix;
  if (NUMBERED.some((n) => area.startsWith(`${n}/`))) {
    const [whole, fraction] = field('seriesOrder').split('.');
    prefix = whole && whole.padStart(2, '0') + (fraction ? `.${fraction}` : '');
    if (!prefix) problems.push(`${rel}: 순서대로 읽는 영역이라 seriesOrder가 필요합니다`);
  } else {
    prefix = field('date').slice(0, 10);
  }
  if (prefix && !path.basename(rel).startsWith(`${prefix}-`)) problems.push(`${rel}: 파일 이름이 ${prefix}- 로 시작해야 합니다`);

  const slug = head.match(/^slug:\s*['"]?([^'"\n]+?)['"]?\s*$/m)?.[1];
  if (!slug) problems.push(`${rel}: slug가 없습니다. 글 주소(/blog/ 뒤)를 적어 주세요`);
  else if (bySlug.has(slug)) problems.push(`${rel}: slug가 ${bySlug.get(slug)} 와 같습니다`);
  else bySlug.set(slug, rel);
}

if (problems.length > 0) {
  console.error(`글 위치 검사 실패 ${problems.length}건`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`글 위치 검사 통과: ${FOLDERS.map((f) => `${f} ${count[f]}편`).join(', ')}`);
