// 기출 원본은 저장소에 넣지 않는다. 로컬 원본이 없는 검사는 5E 그림 서버에서 해당 파일만 받는다.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const local = path.resolve(__dirname, '../../assets/exam-library/images');
const hashes = {
  'b1_2007_11_05': '5e923f38c72d533a3b365d715ea93ee6b5d3a9074f24dc227459567cf89f1e45',
  'e1_2010_11_02': 'feabe2f2915cfb868bb1ecaeb5a2c3f1de1ec5c479f96b613bc3ea00ce284154',
  'p1_2019_11_09': 'd73f038031a6a14fdf42f5025bd72066b4d10fee4179078a62b581c4b6436dc7',
  'p1_2020_11_13': 'f5fbffa2986a0f7686235081b38cac3e6532ff82be73bf0bc5886c9b096b1966',
  'p1_2021_11_12': '2e2c63d5629de66b26ebf3955b4de4ba69994e176cc8040e0052b3fc25ffe608',
  'p1_2021_11_13': 'c0db329f3570779948a278dd97c2c4eb7c67516eecd8c897440db0b412063c7a',
  'p1_2022_11_19': '7d9de34ed76521029a00a8f5dc0e69f833405b994c887e117e6733e9cd84cc32',
  'p1_2027_06_13': '5a238ceb9074e21e251432ef3db22865eab6f9490ee954faec656f75452fc03f',
  'p2_2021_09_03': 'a77d85dd9817c5795db3f7fbe2cffc77849fc7d6e177951d94cd23fdbc15fae2',
};
const required = {
  'test-exampool-card-typing-browser.cjs': ['b1_2007_11_05'],
  'test-exampool-office-browser.cjs': ['b1_2007_11_05'],
  'test-exampool-card-typing-perf-browser.cjs': ['e1_2010_11_02'],
  'test-graph-physics-relations-browser.cjs': ['p1_2019_11_09','p1_2020_11_13','p1_2021_11_12','p1_2021_11_13','p1_2022_11_19'],
  'test-physics-graph-result-audit-browser.cjs': ['p1_2027_06_13'],
  'test-four-session-integration-browser.cjs': ['p2_2021_09_03'],
};

function verify(id, bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== hashes[id]) {
    throw new Error('검사 기준과 다른 기출 그림 ' + id + '.png');
  }
}

// 외부 폴더를 명시하면 그 폴더만 읽는다. 원본이 없거나 달라졌으면 해당 검사에서 알린다.
async function prepareExamImages(suite, output, env) {
  const ids = required[path.basename(suite)];
  if (!ids) return;
  const external = env.FIVE_E_EXAM_IMAGE_DIR;
  const directory = external || path.join(output, 'exam-images');
  for (const id of ids) {
    const name = id + '.png';
    const file = path.join(directory, name);
    const original = path.join(local, name);
    if (external || fs.existsSync(file)) {
      verify(id, fs.readFileSync(file));
      continue;
    }
    let bytes;
    if (fs.existsSync(original)) bytes = fs.readFileSync(original);
    else {
      const { examFigureUrl } = await import('../../js/library/image-hosts.js');
      const response = await fetch(examFigureUrl(id), { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(name + ' 다운로드 실패 (' + response.status + ')');
      bytes = Buffer.from(await response.arrayBuffer());
    }
    verify(id, bytes);
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(file, bytes, { flag: 'wx' });
  }
  env.FIVE_E_EXAM_IMAGE_DIR = directory;
}
const imageDir = process.env.FIVE_E_EXAM_IMAGE_DIR || local;
const SKIP_MESSAGE = '건너뜀: 기출 그림 없음';
function examImagePath(name) { return path.join(imageDir, name); }
function hasExamImages(names) { return [].concat(names).every(name => fs.existsSync(examImagePath(name))); }
// 검사 파일 맨 위에서 부른다: 그림이 하나라도 없으면 한 줄 남기고 성공(0)으로 끝낸다.
function skipSuiteWithoutExamImages(names) {
  if (hasExamImages(names)) return false;
  console.log(`${SKIP_MESSAGE} (${[].concat(names).join(', ')})`);
  process.exit(0);
}
module.exports = { prepareExamImages, SKIP_MESSAGE, examImagePath, hasExamImages, skipSuiteWithoutExamImages };
