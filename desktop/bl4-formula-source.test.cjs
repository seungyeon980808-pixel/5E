// B10(1.7.1): 5E_image 글 상자 수식에서 한글(HWP) 수식 말이 일부만 바뀌던 것.
// 11-29(1.7.3): normalizeFormulaSource는 라벨 수식 문법(js/eq/label-grammar.js)을 쓴다 — 한글 수식·LaTeX 섞어 쓰기.
// 기호 둘레 띄어쓰기는 수식 규칙(formula.js tidySpacing)이 맡으므로 결과에서 빠진다. <=>는 가역 반응 ⇌(시안 7-3).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('text-editor의 normalizeFormulaSource는 라벨 수식 문법을 쓴다', () => {
  const source = fs.readFileSync(path.join(__dirname, '../js/text-editor.js'), 'utf8');
  assert.match(source, /function normalizeFormulaSource\(src\) \{\n  return toFormulaSource\(src\)\.source;/);
});

test('한글 수식 말 → 수식 기호', async () => {
  const { toFormulaSource } = await import('../js/eq/label-grammar.js');
  const n = (s) => toFormulaSource(s).source;
  const cases = [
    ['a LEQ b', 'a≤b'], ['a GEQ b', 'a≥b'], ['a NEQ b', 'a≠b'], ['x leq 1', 'x≤1'],
    ['a <= b', 'a≤b'], ['a >= b', 'a≥b'], ['a != b', 'a≠b'],
    ['A <=> B', 'A⇌B'], ['A => B', 'A⇒B'], ['A <-> B', 'A↔B'],
    ['g approx 9.8', 'g≈9.8'], ['t -> inf', 't→∞'],
    ['root 2 of x', '\\sqrt{x}'], ['root {2} of {gh}', '\\sqrt{gh}'],
    ['v = sqrt 2gh', 'v=\\sqrt{2gh}'], ['v = sqrt {2gh}', 'v=\\sqrt{2gh}'], ['SQRT{x}', '\\sqrt{x}'],
    ['3 TIMES 4', '3×4'], ['30 DEG', '30°'],
    ['sin theta', '\\sinθ'], ['a over b', '\\frac{a}{b}'], ['{a} over {b}', '\\frac{a}{b}'],
    ['x +- 1', 'x±1'], ['A -> B', 'A→B'], ['a - b', 'a−b'], ['x^2', 'x^{2}'],
    ['T = 2pi sqrt{frac{l}{g}}', 'T=2π\\sqrt{\\frac{l}{g}}'], ['roman2', 'Ⅱ'],
    ['\\sqrt{x}', '\\sqrt{x}'], ['information', 'information'], ['mgh', 'mgh'],
  ];
  const wrong = cases.map(([src, want]) => [src, want, n(src)]).filter(([, want, got]) => want !== got);
  assert.deepEqual(wrong, []);
});
