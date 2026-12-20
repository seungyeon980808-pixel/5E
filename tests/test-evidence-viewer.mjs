// 12-14 근거 뷰어: 성취기준 형광펜 범위, 기출 원문 아래 자르기(확인 사항·쪽 번호·빈 공간)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { standardRanges } from '../assets/harness/curriculum-source.js';
import { footerCut, inkBottom } from '../assets/harness/citation-image.js';

test('standardRanges: [코드]부터 「다.」까지 여러 조각에 걸쳐 칠한다', () => {
  const strings = ['(1) 힘과 운동', '[12물리Ⅱ01-09] 등가속도 운동에서 ', '일-운동 에너지 관계를 설명할 수 있다.', ' [12물리Ⅱ01-10] 다음 기준'];
  const r = standardRanges(strings, '12물리Ⅱ01-09');
  assert.deepEqual(r.map(x => x.index), [1, 2]);
  assert.equal(r[0].from, 0);
  assert.equal(r[1].to, strings[2].length);
});

test('standardRanges: 조각 중간에서 끝나면 그 글자까지만', () => {
  const strings = ['앞말 [12물리01-01] 뉴턴 법칙을 설명할 수 있다. (가) 학습 요소'];
  const [r] = standardRanges(strings, '[12물리01-01]');
  assert.equal(strings[0].slice(r.from, r.to), '[12물리01-01] 뉴턴 법칙을 설명할 수 있다.');
});

test('standardRanges: 「다.」가 없으면 다음 코드 앞에서 멈춘다', () => {
  const strings = ['[12화학01-01] 화학의 유용성', '[12화학01-02] 다음'];
  const r = standardRanges(strings, '12화학01-01');
  assert.deepEqual(r, [{ index: 0, from: 0, to: strings[0].length }]);
  assert.deepEqual(standardRanges(strings, '12화학09-09'), []);
});

test('footerCut: 확인 사항 상자와 쪽 번호 위에서 자른다', () => {
  const box = [40, 500, 300, 820];
  const pageHeight = 842;
  assert.equal(footerCut([], box, pageHeight), 320);
  const check = footerCut([{ str: '※ 확인 사항', x: 60, top: 700, bottom: 710 }], box, pageHeight);
  assert.ok(check < 200 && check > 180, String(check));
  const pageNo = footerCut([{ str: '4', x: 170, top: 790, bottom: 800 }], box, pageHeight);
  assert.equal(pageNo, 286);
  // 쪽 가운데의 숫자(선지 ① 1 등)는 자르지 않는다
  assert.equal(footerCut([{ str: '3', x: 100, top: 600, bottom: 610 }], [40, 500, 300, 700], pageHeight), 200);
  // 상자 밖 글자는 보지 않는다
  assert.equal(footerCut([{ str: '확인 사항', x: 400, top: 700, bottom: 710 }], box, pageHeight), 320);
});

test('inkBottom: 맨 아래 잉크 줄 + 여백까지만 남긴다', () => {
  const w = 4, h = 50, data = new Uint8ClampedArray(w * h * 4).fill(255);
  const ink = 20 * w * 4 + 4;
  data[ink] = data[ink + 1] = data[ink + 2] = 0;
  assert.equal(inkBottom(data, w, h, 5), 26);
  assert.equal(inkBottom(new Uint8ClampedArray(w * h * 4).fill(255), w, h, 5), h);
});

test('뷰어 화면 요소: 쪽 번호·배율·형광펜·파일 관리 접기, 기출 팝업 코드·접기·확대', () => {
  const src = readFileSync(new URL('../assets/harness/curriculum-source.js', import.meta.url), 'utf8');
  for (const s of ["'쪽 번호'", "'폭 맞춤'", "'형광펜'", "'파일 관리'", 'ArrowLeft', 'devicePixelRatio']) assert.ok(src.includes(s), s);
  const host=readFileSync(new URL('../assets/harness/app.js', import.meta.url),'utf8');
  assert.ok(host.includes('showOriginal(view'));
  const app = readFileSync(new URL('../assets/harness/events/citations.js', import.meta.url), 'utf8');
  for (const s of ['cp-codes', 'cite-orig-wrap has-orig', '분석 요지(AI 분석 · 참고용)</summary>', 'data-zoom="+"']) assert.ok(app.includes(s), s);
  const html = readFileSync(new URL('../assets/harness/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('evidence-viewer.css'));
});
