// 1.7.3(11-29 사용자): 수식 띄어쓰기·좌측 첨자·모자/점.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFormula } from '../js/formula.js';
import { needsGrammar, toFormulaSource } from '../js/eq/label-grammar.js';

const items = src => parseFormula(src).items.map(n => n.type === 'space' ? `␣${n.em}` : n.type === 'text' ? n.value : n.type);

test('sin·cos 뒤는 붙여 쓴다(백슬래시가 있든 없든)', () => {
  assert.deepEqual(items('\\sin theta'), ['func', 'θ']);
  assert.deepEqual(items('sin theta'), ['func', 'θ']);
});
test('그리스·기호 명령 앞뒤 띄어쓰기는 낱말 구분일 뿐', () => {
  assert.deepEqual(items('Delta t'), ['Δ', 't']);
  assert.deepEqual(items('\\cos 2 theta'), ['func', '2', 'θ']);
});
test('숫자와 단위 사이 띄어쓰기는 그대로', () => {
  assert.ok(items('0.5 m').some(v => String(v).startsWith('␣') || v === ' '));
});
test('묶음 끝 + − 는 이온 전하라 띄우지 않는다', () => {
  const sup = parseFormula('SO_4^{2-}').items[0].sup;
  assert.equal(sup.items.some(n => n.type === 'space'), false);
});
test('빈 밑글자 첨자 = 좌측 첨자(질량수·원자 번호)', () => {
  const first = parseFormula('{}^{235}_{92}U').items[0];
  assert.equal(first.type, 'script');
  assert.equal(first.base.type, 'row');
  assert.equal(first.base.items.length, 0);
});
test('모자·점·두 점', () => {
  for (const k of ['hat', 'dot', 'ddot']) assert.equal(parseFormula(`\\${k}{x}`).items[0].kind, k);
  assert.equal(needsGrammar('hat x'), true);
  assert.equal(toFormulaSource('dot v').source, '\\dot{v}');
});
