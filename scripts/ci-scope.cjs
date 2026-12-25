// 12-25: 소개 페이지(page/)와 그 전용 서버만 바뀌었는지 가린다. 그때만 test.yml이 5E 전체 브라우저 검사 대신 소개 페이지 검사를 돈다.
// 아래 목록에 없는 파일이 하나라도 바뀌면 전체 검사다. 프로그램이 쓰는 파일은 목록에 넣지 않는다.
const { execFileSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');

const PAGE_FILES = [
  /^page\//, /^page-src\//, /^cloudflare\/(reviews|stats)\//,
  /^scripts\/(review-server\.mjs|ci-scope\.cjs)$/,
  /^tests\/(test-page-(reach-browser|reviews-browser|usage-browser)\.cjs|test-page-reviews\.mjs|test-stats-api\.mjs|test-web-publication-browser\.cjs|suite-manifest\.json)$/,
  /^\.github\/workflows\/test\.yml$/, /^desktop\/browser-shard\.test\.cjs$/,
];

// 개발용 패키지를 새로 더하기만 했는지: 있던 패키지의 버전이나 다른 설정이 바뀌면 프로그램 변경으로 본다.
function onlyAddsDevPackages(before, after) {
  const { devDependencies: oldDev = {}, ...oldRest } = before;
  const { devDependencies: newDev = {}, ...newRest } = after;
  return isDeepStrictEqual(oldRest, newRest) && Object.keys(oldDev).every(name => oldDev[name] === newDev[name]);
}
function onlyAddsLockedPackages(before, after) {
  const { packages: { '': oldRoot, ...oldPackages }, ...oldRest } = before;
  const { packages: { '': newRoot, ...newPackages }, ...newRest } = after;
  return isDeepStrictEqual(oldRest, newRest) && onlyAddsDevPackages(oldRoot, newRoot) &&
    Object.keys(oldPackages).every(name => isDeepStrictEqual(oldPackages[name], newPackages[name])) &&
    Object.keys(newPackages).every(name => name in oldPackages || newPackages[name].dev === true);
}

// readPair(파일) → [바뀌기 전 JSON, 바뀐 뒤 JSON]
function isPageOnly(files, readPair) {
  return files.length > 0 && files.every(file => {
    if (file === 'package.json') return onlyAddsDevPackages(...readPair(file));
    if (file === 'package-lock.json') return onlyAddsLockedPackages(...readPair(file));
    return PAGE_FILES.some(pattern => pattern.test(file));
  });
}

if (require.main === module) {
  const base = process.argv[2];
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const files = git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD').split('\0').filter(Boolean);
  const pageOnly = isPageOnly(files, file => [base, 'HEAD'].map(ref => JSON.parse(git('show', `${ref}:${file}`))));
  console.error(`바뀐 파일 ${files.length}개 → ${pageOnly ? '소개 페이지 검사' : '전체 검사'}`);
  console.log(`page_only=${pageOnly}`);
}

module.exports = { isPageOnly };
