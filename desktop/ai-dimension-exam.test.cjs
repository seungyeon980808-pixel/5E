// 1.7.3(시안 7): AI 길이 표시 = 기출 화살촉 · 기본 0.15mm · 크게 · 끝 세로선 있음, 지시선 기본 0.20mm.
const test = require('node:test');
const assert = require('node:assert/strict');

const base = { sourceKind: 'reference', sourceRef: 1, scope: 'general', mode: 'text', contentMode: 'formula',
  anchor: { x: 0.5, y: 0.2 }, position: { x: 0.5, y: 0.2 }, typography: { role: 'symbol', bounds: { x: 0.45, y: 0.18, w: 0.05, h: 0.04 } } };
const image = { id: 'image', x: 0, y: 0, w: 100, h: 60 };
let n = 0; const idFactory = () => `o${++n}`;

test('길이 표시 기본값: 기출 촉·크게·0.15mm·양 끝 세로선', async () => {
  const { createEditableImageLabelObjects, DIMENSION_HEAD_MULTIPLIERS } = await import('../js/ai-editable-image-labels.js');
  const objs = createEditableImageLabelObjects({ labels: [{ ...base, id: 'd', text: 'L', dimension: { a: { x: .1, y: .2 }, b: { x: .9, y: .2 } } }], image, idFactory });
  const line = objs.find(o => o.aiDimensionLine);
  assert.equal(line.arrowShape, 'exam');
  assert.equal(line.strokeWidth, .15);
  assert.equal(line.arrowLenMul, DIMENSION_HEAD_MULTIPLIERS.large);
  assert.equal(line.dimensionVariant, 'bothBars');
  assert.ok(line.capHalf > 0);
});

test('화살촉 4단계와 끝 세로선 없음', async () => {
  const { createEditableImageLabelObjects, DIMENSION_HEAD_MULTIPLIERS } = await import('../js/ai-editable-image-labels.js');
  assert.deepEqual(Object.keys(DIMENSION_HEAD_MULTIPLIERS), ['small', 'medium', 'large', 'xlarge']);
  assert.ok(DIMENSION_HEAD_MULTIPLIERS.small < DIMENSION_HEAD_MULTIPLIERS.medium && DIMENSION_HEAD_MULTIPLIERS.large < DIMENSION_HEAD_MULTIPLIERS.xlarge);
  const objs = createEditableImageLabelObjects({ labels: [{ ...base, id: 'd2', text: 'L', dimension: { a: { x: .1, y: .2 }, b: { x: .9, y: .2 }, head: 'xlarge', bars: 'none', stroke: .3 } }], image, idFactory });
  const line = objs.find(o => o.aiDimensionLine);
  assert.equal(line.arrowLenMul, DIMENSION_HEAD_MULTIPLIERS.xlarge);
  assert.equal(line.dimensionVariant, 'basic');
  assert.equal(line.strokeWidth, .3);
});

test('지시선 굵기: 기본 0.20mm, 라벨마다 leaderStroke', async () => {
  const { createEditableImageLabelObjects } = await import('../js/ai-editable-image-labels.js');
  const leader = { ...base, mode: 'leader', contentMode: 'plain', text: '비커', anchor: { x: .3, y: .5 }, position: { x: .6, y: .3 } };
  const [plain] = createEditableImageLabelObjects({ labels: [{ ...leader, id: 'l1' }], image, idFactory });
  const [thick] = createEditableImageLabelObjects({ labels: [{ ...leader, id: 'l2', leaderStroke: .4 }], image, idFactory });
  assert.equal(plain.strokeWidth, .2);
  assert.equal(thick.strokeWidth, .4);
});
