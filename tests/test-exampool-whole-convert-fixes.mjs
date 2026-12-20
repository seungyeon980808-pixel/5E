import test from 'node:test';
import assert from 'node:assert/strict';
import {ruledTextFractions} from '../assets/exampool/convert/es/ruled-text-fractions.mjs';
import {attachTextCharges} from '../assets/exampool/convert/es/live-convert.mjs';
import {paragraphs} from '../assets/exampool/convert/rules.js';
import {buildQuestionHtml} from '../assets/exampool/sheet/handoff.js';
import {newQuestion} from '../assets/exampool/sheet/model.js';
import {csatHeadValues} from '../assets/exampool/sheet/csat-form-head.js';

// 기출 통째 변환(12-07) 중 고친 변환·조판 규칙. 좌표는 원본 PDF(pt, 위가 0)에서 읽은 값 그대로.
const H = 1190;
const item = (value, x, width, baseline, height = 11.2) => ({ value, raw: value, x, width, y: H - baseline, height, math: false });
const rule = (x0, x1, top) => ({ type: 'line', orient: 'h', dash: false, width: 0.36, box: [x0, top, x1, top] });

test('numbers stacked over a short drawn rule become a fraction instead of vanishing', () => {
  // 2023 9월 생명과학Ⅰ 16번 〈보기〉 ㄷ: 「확률은 1/4이다」 — 선 14.5pt, 숫자만.
  const items = [item('발현될 확률은 ', 474.4, 71.4, 1030.1), item('1', 552, 5.4, 1023.5), item('4', 552, 5.4, 1036.7), item('이다', 563.3, 21.2, 1030.1)];
  const out = ruledTextFractions(items, [rule(547.26, 561.78, 1026.06)], H);
  assert.deepEqual(out.filter(x => x.math).map(x => x.value), ['\\frac{1}{4}']);
  assert.equal(out.filter(x => !x.math).map(x => x.value).join(''), '발현될 확률은 이다');
});

test('a numerator glued to its neighbour or a padded denominator still forms a fraction', () => {
  // 2023 수능 생명과학Ⅱ 11번: 분자 「G」가 「, G」 한 조각, 분모는 띄어쓰기가 붙은 「A 」.
  const items = [item('이며', 621.1, 21.2, 589.6), item(', G', 641.7, 18.8, 583.0), item('A ', 652.2, 13.0, 596.2), item('＝ ', 665.2, 16.2, 589.6)];
  const out = ruledTextFractions(items, [rule(649.1, 663.7, 585.6)], H);
  assert.deepEqual(out.filter(x => x.math).map(x => x.value), ['\\frac{\\text{G}}{\\text{A}}']);
  assert.ok(out.some(x => !x.math && x.value === ', '), 'the glued prefix stays as text');
  assert.equal(items[1].value, ', G', 'the caller array is not modified');
});

test('a prose word over a word without a rule stays prose', () => {
  const items = [item('1', 552, 5.4, 1023.5), item('4', 552, 5.4, 1036.7)];
  assert.equal(ruledTextFractions(items, [], H).some(x => x.math), false);
});

test('a raised asterisk after an allele letter joins its line', () => {
  // 2027 수능 생명과학Ⅱ 16번: A* — 별표가 따로 한 줄로 떨어졌다.
  const out = attachTextCharges([{ value: 'A', x: 640.2, y: 100, width: 40.9, height: 11.2, raw: 'A' }, { value: '*', x: 680.2, y: 105, width: 3.7, height: 7.2, raw: '*' }]);
  assert.deepEqual(out.map(x => [x.value, x.y]), [['A', 100], ['*', 100]]);
});

test('a line starting with "(가)의" continues the bullet above instead of opening a new item', () => {
  // 2024 수능 생명과학Ⅰ 17번: 「◦… 열성 형질이다. / (가)의 유전자는 …」
  const line = (text, left) => ({ text, left, geo: true, role: 'stem' });
  const out = paragraphs([line('◦(가)와 (나)는 모두 우성 형질이고, (다)는 열성 형질이다.', 106.3), line('(가)의 유전자는 상염색체에 있다.', 119.2), line('◦표는 이 가족 구성원의 성별을 나타낸 것이다.', 106.3)]);
  assert.equal(out.length, 2);
  assert.match(out[0].text, /열성 형질이다\. \(가\)의 유전자는/);
  // 목록 머리 (가) 뒤 띄어쓰기는 여전히 새 항목
  const steps = paragraphs([line('(가) 비커에 물을 넣는다.', 106.3), line('(나) 온도를 잰다.', 106.3)]);
  assert.equal(steps.length, 2);
});

test('compatibility unit letters are sent to the engine as standard letters', async () => {
  // 2027 수능 물리학Ⅱ 17번: 선지 칸의 옴 Ω(U+2126) 때문에 한글 엔진이 칸을 하나 건너 하나씩 빠뜨렸다.
  const q = newQuestion('1'); q.ask = '옳은 것은?';
  q.blocks[0].text = '저항값이 $1$Ω인 저항';
  q.choices.forEach((c, i) => { c.text = `$\\frac{${i + 1}}{3}$Ω`; });
  const plan = await buildQuestionHtml(q, async f => ({ ...f, width: 100, height: 100 }), 317, { native: true });
  assert.equal(plan.html.includes('Ω'), false);
  assert.ok(plan.html.includes('Ω'));
  assert.equal(plan.equations.filter(e => plan.html.includes(e.marker)).length, plan.equations.length);
});

test('a boxed group that starts with a table gets a 1pt lead paragraph', async () => {
  // 2027 9월 지구과학Ⅰ 4번 [실험 결과] 상자: 칸이 표로 바로 시작하면 한글 엔진이 안쪽 표를 바깥 상자 자리로 알렸다.
  const q = newQuestion('1'); q.ask = '옳은 것은?';
  const g = { id: crypto.randomUUID(), parent: null, kind: 'group', label: '', text: '', layout: '세로', boxed: true };
  const t = { id: crypto.randomUUID(), parent: g.id, kind: 'table', label: '자료', text: '', layout: '세로',
    table: { rows: 2, cols: 2, headerRows: 1, role: '자료표', merges: [], note: '', diagonal: null, cells: [[{ value: '수조' }, { value: '결과' }], [{ value: 'Ⅰ' }, { value: '아래' }]] } };
  q.blocks.push(g, t);
  const plan = await buildQuestionHtml(q, async f => ({ ...f, width: 100, height: 100 }), 317, { native: true });
  assert.match(plan.html, /padding:[^"]*"><p style="margin:0;line-height:100%"><span style="font-size:1pt">⁠<\/span><\/p><table/);
});

test('a combining underline after an equation keeps the equation marker intact', async () => {
  // 2024 6월 생명과학Ⅰ 20번 등 9문항: $...$\u0332가 EXAMPOOL_EQ_N_EN<span>D</span>로 쪼개져 수식 위치를 찾지 못했다.
  const q = newQuestion('1'); q.ask = '옳은 것은?';
  q.blocks[0].text = '㉠$x$\u0332개\u0332수\u0332와 선\u0332 $y$\u0332 이다.';
  const plan = await buildQuestionHtml(q, async f => ({ ...f, width: 100, height: 100 }), 317, { native: true });
  assert.equal(plan.equations.length, 2);
  for (const eq of plan.equations) assert.ok(plan.html.includes(eq.marker), `missing ${eq.marker}`);
  assert.doesNotMatch(plan.html, /EXAMPOOL_EQ_\d+_EN<span/);
});

test('underlined prose over the next line is not turned into a fraction', () => {
  // 2025 수능 생명과학Ⅰ 1번·2024 9월 20번 등: 밑줄 선을 분수 막대로 오인해 두 줄 본문이 거대한 분수가 되었다.
  const u1 = [item('장\u0332거\u0332리\u0332', 100, 50, 200), item('갯벌에서', 100, 50, 214.5)];
  assert.equal(ruledTextFractions(u1, [rule(100, 150, 201.5)], H).some(x => x.math), false);
  const u2 = [item('낮춘다.', 100, 40, 200), item('습지의 토양', 90, 60, 214)];
  assert.equal(ruledTextFractions(u2, [rule(100, 140, 201.5)], H).some(x => x.math), false);
});

test('full-width digits in a ruled fraction and left-side isotope mass numbers are preserved', () => {
  // 2024 9월 생명과학Ⅰ 13번: 분모가 전각 숫자 ８(U+FF18)인 1/8.
  const frac = ruledTextFractions([item('1', 361.7, 5.5, 968.1), item('８', 359.0, 10.9, 981.3)], [rule(357, 371, 971)], H);
  assert.deepEqual(frac.filter(x => x.math).map(x => x.value), ['\\frac{1}{8}']);
  // 2025 6월 생명과학Ⅱ 13번: ¹⁵N의 왼쪽 위첨자 질량수 15가 원소 N 줄에 붙는다.
  const iso = attachTextCharges([{ value: '15', x: 100, y: 104.5, width: 8, height: 6.5, raw: '15' }, { value: 'N로', x: 108.5, y: 100, width: 18, height: 11.2, raw: 'N로' }]);
  assert.deepEqual(iso.map(x => [x.value, x.y]), [['¹⁵', 100], ['N로', 100]]);
});

test('csatHeadValues formats exam title and subject for CSAT, mock, and hakpyeong codes', () => {
  assert.deepEqual(csatHeadValues('p1_2027_11'), {
    subject: '물리학Ⅰ', area: '과학탐구 영역',
    head: '2027학년도 대학수학능력시험 문제지', title: '과학탐구 영역(물리학Ⅰ)',
  });
  assert.deepEqual(csatHeadValues('b2_2025_06'), {
    subject: '생명과학Ⅱ', area: '과학탐구 영역',
    head: '2025학년도 대학수학능력시험 6월 모의평가 문제지', title: '과학탐구 영역(생명과학Ⅱ)',
  });
  assert.equal(csatHeadValues('invalid'), null);
});

test('수능형 시험지 머리글에서 교육과정과 과목 부제 중복을 줄인다',async()=>{
  const {csatHeading}=await import('../assets/exampool/sheet/csat-form-head.js');
  assert.deepEqual(csatHeading('심화 종합평가(45분) · 통합과학(2022 개정)','통합과학(2022 개정)'),{
    head:'심화 종합평가(45분) 문제지',area:'과학탐구 영역',subject:'통합과학'
  });
  assert.equal(csatHeading('중학교 과학 문제지','중학교 과학').subject,'과학');
  assert.equal(csatHeading('물리학Ⅰ 문제지','물리학Ⅰ').head,'물리학Ⅰ 문제지');
});
