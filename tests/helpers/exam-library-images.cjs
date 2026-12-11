// 기출 그림 파일(assets/exam-library/images/*.png)은 저장소에 없고 드라이브에서 받아 둔 맥에만 있다.
// 없으면 그림이 필요한 검사 구간을 실패가 아니라 「건너뜀」으로 남긴다.
const fs = require('node:fs');
const path = require('node:path');
const imageDir = path.resolve(__dirname, '../../assets/exam-library/images');
const SKIP_MESSAGE = '건너뜀: 기출 그림 없음';
function examImagePath(name) { return path.join(imageDir, name); }
function hasExamImages(names) { return [].concat(names).every(name => fs.existsSync(examImagePath(name))); }
// 검사 파일 맨 위에서 부른다: 그림이 하나라도 없으면 한 줄 남기고 성공(0)으로 끝낸다.
function skipSuiteWithoutExamImages(names) {
  if (hasExamImages(names)) return false;
  console.log(`${SKIP_MESSAGE} (${[].concat(names).join(', ')})`);
  process.exit(0);
}
module.exports = { SKIP_MESSAGE, examImagePath, hasExamImages, skipSuiteWithoutExamImages };
