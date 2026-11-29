// 11-29 라벨 수식 입력기 문법: 한글 수식·LaTeX 섞어 쓰기 → formula.js 묶음 문법, 못 읽은 낱말·짝 없는 괄호 알림.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toFormulaSource, isFormulaInput, needsGrammar, suggestWord } from '../js/eq/label-grammar.js';

const CASES = [
  // 분수 · 루트
  ['a over b', '\\frac{a}{b}'], ['\\frac{a}{b}', '\\frac{a}{b}'], ['frac{a}{b}', '\\frac{a}{b}'],
  ['{m v} over 2', '\\frac{mv}{2}'], ['\\frac{mv}{2}', '\\frac{mv}{2}'],
  ['sqrt 2', '\\sqrt{2}'], ['root 2', '\\sqrt{2}'], ['\\sqrt{2}', '\\sqrt{2}'],
  ['root 3 of {x}', '\\sqrt[3]{x}'], ['\\sqrt[3]{x}', '\\sqrt[3]{x}'], ['sqrt[3]{x}', '\\sqrt[3]{x}'],
  ['root 3 v over 2', '\\frac{\\sqrt{3}v}{2}'], ['frac{root{3}v}{2}', '\\frac{\\sqrt{3}v}{2}'], ['\\frac{\\sqrt{3}v}{2}', '\\frac{\\sqrt{3}v}{2}'],
  ['E_k = 1 over 2 mv^2', 'E_k=\\frac{1}{2}mv^{2}'],
  // 첨자
  ['x^2', 'x^{2}'], ['x sup 2', 'x^{2}'], ['v_0', 'v_{0}'], ['v sub 0', 'v_{0}'], ['E_{k}', 'E_{k}'], ['E_{\\rm k}', 'E_{\\rm{k}}'],
  ['x_1^2', 'x_{1}^{2}'], ['m_C', 'm_C'], ['x^-1', 'x^{−1}'],
  // 벡터 · 평균 · 글자 모양
  ['vec F', '\\vec{F}'], ['\\vec{F}', '\\vec{F}'], ['bar v', '\\bar{v}'], ['\\bar{v}', '\\bar{v}'], ['\\overline{v}', '\\bar{v}'],
  ['rm m/s', '\\rm{m/s}'], ['\\rm{m/s}', '\\rm{m/s}'], ['\\mathrm{m/s}', '\\rm{m/s}'],
  // 그리스 문자
  ['theta', 'θ'], ['lambda', 'λ'], ['DELTA', 'Δ'], ['Delta', 'Δ'], ['delta', 'δ'], ['\\theta', 'θ'], ['\\lambda', 'λ'], ['\\Delta', 'Δ'], ['OMEGA', 'Ω'], ['omega', 'ω'],
  // 기호
  ['30 deg', '30°'], ['30 DEG', '30°'], ['30^\\circ', '30°'], ['30^{\\circ}', '30°'],
  ['+-', '±'], ['\\pm', '±'], ['times', '×'], ['\\times', '×'], ['cdot', '·'], ['\\cdot', '·'],
  ['a <= b', 'a≤b'], ['a >= b', 'a≥b'], ['a != b', 'a≠b'], ['\\le \\ge \\ne', '≤≥≠'],
  ['A -> B', 'A→B'], ['A <- B', 'A←B'], ['\\to', '→'], ['\\leftarrow', '←'],
  ['A <=> B', 'A⇌B'], ['\\rightleftharpoons', '⇌'],
  // 함수 · 단위 띄어쓰기 · 한글
  ['sin x', '\\sin x'], ['0.5 m', '0.5 m'], ['물체 A', '물체 A'],
];

test('한글 수식·LaTeX 예시가 모두 같은 묶음 문법이 된다', () => {
  const bad = CASES.filter(([raw, want]) => toFormulaSource(raw).source !== want).map(([raw, want]) => `${raw} → ${toFormulaSource(raw).source} (기대 ${want})`);
  assert.deepEqual(bad, []);
});

test('바꾼 결과를 다시 바꿔도 그대로다(저장된 source를 formula.js가 다시 읽어도 같다)', () => {
  const bad = CASES.map(([raw]) => toFormulaSource(raw).source).filter(src => toFormulaSource(src).source !== src);
  assert.deepEqual(bad, []);
});

test('못 읽은 낱말은 비슷한 수식 낱말을 권하고, 짝 없는 괄호를 알린다', () => {
  const r = toFormulaSource('xyz + 2 sqr 3 + {c');
  assert.deepEqual(r.issues.map(i => [i.kind, i.word, i.suggest ?? null, i.start, i.end]), [['word', 'sqr', 'sqrt', 8, 11], ['open', '{', null, 16, 17]]);
  assert.equal(suggestWord('fac'), 'frac');
  assert.equal(suggestWord('alpah'), 'alpha');
  assert.equal(suggestWord('lamda'), 'lambda');
  assert.equal(suggestWord('xyz'), null);
  assert.equal(suggestWord('mv'), null);
  assert.deepEqual(toFormulaSource('a } b').issues.map(i => i.kind), ['close']);
  // 미리보기 형광펜: 빼지 않고 \mark로 감싼다
  assert.equal(toFormulaSource('2 sqr 3', { marks: true }).source, '2 \\mark{0}{sqr} 3');
  // 그대로 두기
  const ignore = new Set(['word:sqr']);
  assert.equal(toFormulaSource('2 sqr 3', { ignore }).issues.length, 0);
});

test('수식으로 읽을 글 알아보기', () => {
  for (const s of ['a over b', 'x^2', 'v_0', '\\frac{1}{2}', 'theta', 'A -> B', '30 deg', '+-', 'root 3 v over 2']) assert.equal(isFormulaInput(s), true, s);
  for (const s of ['물체 A', '전류 센서 수정', '0.5 m', 'mgh', '실험_1\n온도', '']) assert.equal(isFormulaInput(s), false, s);
  assert.equal(needsGrammar('\\frac{a}{b}'), false);
  assert.equal(needsGrammar('a over b'), true);
  assert.equal(needsGrammar('root 3 of x'), true);
});

test('formula.js가 n제곱근·평균 막대·바로 선 글씨·형광펜·빈칸을 구조로 읽는다', async () => {
  const { parseFormula } = await import('../js/formula.js');
  const kinds = (src) => parseFormula(src).items.map(n => n.type);
  const root = parseFormula('\\sqrt[3]{x}').items[0];
  assert.equal(root.type, 'sqrt'); assert.equal(root.index.items[0].value, '3'); assert.equal(root.body.items[0].value, 'x');
  assert.deepEqual(kinds('\\bar{v}'), ['bar']);
  assert.deepEqual(kinds('\\rm{m/s}'), ['rm']);
  assert.equal(parseFormula('\\mark{1}{sqr}').items[0].k, 1);
  assert.deepEqual(kinds('\\frac{\\sqrt{3}v}{2}'), ['frac']);
  assert.equal(parseFormula('▢').items[0].value, '▢');
});
