// 12-14 「직접 편집」 전후 라벨 충실도: 직접 편집에 들어가 아무 라벨이나 한 번 고치면(옮기기 등)
// preserveLabelPresentation이 모든 라벨의 그려진 모습을 manualStyle로 고정한다. 그 고정이
// (a) 글꼴·기울임·정체 여부, 글자 크기·위치를 바꾸거나, (b) 다른 그림 크기(한글 자리)에 넣을 때 크기를 다르게 계산하거나,
// (d) PNG 저장 판이 할로·길이 표시 끝선·지시선 끝 원을 빼고 잡아 가장자리에서 잘리면 안 된다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { labelEditFrame, labelEditObjects, preserveLabelPresentation, labelPaperBounds, labelEditBounds, exportPaperRaster } from '../js/ai-label-edit-model.js';
import { createEditableImageLabelObjects } from '../js/ai-editable-image-labels.js';
import { measureLabelTypography } from '../js/ai-label-typography.js';

const artboard = { w: 180, h: 250 };
const W = 1536, H = 1024;
const frame = labelEditFrame(W, H, artboard);
const base = { scope: 'general', sourceKind: 'reference', sourceRef: 1 };
const labels = () => [
  // 물리량 라벨 안 한글 조각: 기울임 수식 글꼴이 한글 조각까지 번지면 안 된다.
  { ...base, id: 'q', text: 'v 속력', mode: 'text', contentMode: 'plain', position: { x: .3, y: .3 }, anchor: { x: .3, y: .3 },
    typography: { role: 'quantity', runs: [{ text: 'v', role: 'quantity', contentMode: 'plain' }, { text: ' 속력', role: 'text', contentMode: 'plain' }] } },
  // AI가 화학식이라 한 소문자 기호(t₁)는 물리량(기울임)으로 그린다 — 고정 뒤 정체(formulaUpright)로 바뀌면 안 된다.
  { ...base, id: 'c', text: 't_1', mode: 'text', contentMode: 'formula', position: { x: .6, y: .4 }, anchor: { x: .6, y: .4 }, typography: { role: 'chemical' } },
  // 한 글자 물체 이름(명조) — 고정 뒤 수식 글꼴로 바뀌면 안 된다.
  { ...base, id: 'n', text: 'A', mode: 'leader', contentMode: 'plain', position: { x: .5, y: .7 }, anchor: { x: .45, y: .6 }, typography: { role: 'name' } },
  // 한글 이름(돋움).
  { ...base, id: 't', text: '전류 센서', mode: 'text', contentMode: 'plain', position: { x: .2, y: .8 }, anchor: { x: .2, y: .8 }, typography: { role: 'name' } },
  // 원본 상자 높이로 크기를 정한 라벨(직접 편집 라벨 읽기) — 2.6~8mm로 자르는 크기.
  { ...base, id: 'm', text: 'B', mode: 'text', contentMode: 'plain', position: { x: .8, y: .2 }, anchor: { x: .8, y: .2 }, typography: { role: 'name' }, measuredSize: .02, sizeFromBox: true },
];
const plan = () => ({ version: 4, frozen: true, labels: labels(), relationGroups: [] });
const byId = objects => new Map(objects.filter(o => !o.aiDimensionLine).map(o => [o.aiSourceLabelId, o]));
// 실제로 그리는 글자 조각마다의 글꼴(글꼴·기울임·정체·굵기)과 크기 — 화면·PNG가 쓰는 값.
const painted = object => {
  const m = measureLabelTypography(object);
  return { size: object.fontSize || object.labelSize, w: +m.w.toFixed(6), h: +m.h.toFixed(6),
    runs: m.lines.flatMap(line => line.runs.map(run => ({ text: run.text, contentMode: run.contentMode, fontFamily: run.font.fontFamily,
      italic: run.font.italic === true, upright: run.font.formulaUpright === true, weight: run.font.fontWeight || 'normal' }))) };
};
const where = object => object.type === 'labeler' ? { p1: object.p1, p2: object.p2 } : { x: +object.x.toFixed(6), y: +object.y.toFixed(6) };

test('직접 편집 고정(preserveLabelPresentation) 전후로 라벨 글꼴·크기·위치가 그대로다', () => {
  const before = labelEditObjects(plan(), frame);
  const pinned = plan();
  preserveLabelPresentation(pinned, before, frame);
  assert.ok(pinned.labels.every(label => label.manualStyle?.defaultFontPinned), '모든 라벨이 고정된다');
  const after = labelEditObjects(pinned, frame);
  const a = byId(before), b = byId(after);
  for (const id of a.keys()) {
    assert.deepEqual(painted(b.get(id)), painted(a.get(id)), `${id}: 그려지는 글꼴·크기`);
    assert.deepEqual(where(b.get(id)), where(a.get(id)), `${id}: 위치`);
  }
});

test('고정한 라벨을 다른 그림 크기(한글 그림 자리)에 넣어도 고치기 전과 같은 크기로 계산한다', () => {
  const editor = labelEditObjects(plan(), frame);
  const pinned = plan();
  preserveLabelPresentation(pinned, editor, frame);
  // 한글 자리: 폭 60mm 그림, 한글 쪽이 원본에서 잰 라벨 크기 3.2mm를 넘긴다.
  const slot = { id: 'hwp-image', x: 10, y: 20, w: 60, h: 40, rotation: 0 };
  let n = 0; const ids = () => `o${++n}`;
  const untouched = byId(createEditableImageLabelObjects({ labels: plan().labels, image: slot, idFactory: ids, labelSizeMm: 3.2 }));
  const edited = byId(createEditableImageLabelObjects({ labels: pinned.labels, image: slot, idFactory: ids, labelSizeMm: 3.2 }));
  for (const id of untouched.keys()) {
    assert.equal(edited.get(id).fontSize ?? edited.get(id).labelSize, untouched.get(id).fontSize ?? untouched.get(id).labelSize, `${id}: 한글에 넣은 크기`);
    assert.deepEqual(painted(edited.get(id)).runs, painted(untouched.get(id)).runs, `${id}: 한글에 넣은 글꼴`);
  }
});

test('사람이 크기를 바꾼 라벨은 그림 높이에 대한 비율을 그대로 쓴다', () => {
  const editor = labelEditObjects(plan(), frame);
  const pinned = plan();
  preserveLabelPresentation(pinned, editor, frame);
  const label = pinned.labels.find(item => item.id === 't');
  // 편집기의 크기 칸·[ ]·⌘↑와 같은 경로: 크기를 정하면 자동 크기 표시를 지운다.
  label.manualStyle.size = .05; delete label.manualStyle.autoSize;
  const slot = { id: 'hwp-image', x: 0, y: 0, w: 60, h: 40, rotation: 0 };
  const objects = byId(createEditableImageLabelObjects({ labels: pinned.labels, image: slot, idFactory: () => crypto.randomUUID(), labelSizeMm: 3.2 }));
  assert.equal(objects.get('t').fontSize, 40 * .05);
});

test('고정한 뒤 다시 고정해도(이어서 편집) 크기가 지금 판 크기에 맞춰 새로 잡힌다', () => {
  const editor = labelEditObjects(plan(), frame);
  const pinned = plan();
  preserveLabelPresentation(pinned, editor, frame);
  const other = labelEditFrame(W, H, { w: 100, h: 100 });
  const objects = labelEditObjects(pinned, other);
  preserveLabelPresentation(pinned, objects, other);
  for (const object of objects.filter(o => !o.aiDimensionLine)) {
    const label = pinned.labels.find(item => item.id === object.aiSourceLabelId);
    assert.ok(Math.abs(label.manualStyle.size * other.h - (object.fontSize || object.labelSize)) < 1e-9, `${label.id}: 크기 칸 값`);
  }
});

const single = (label, extra = {}) => ({ version: 4, frozen: true, labels: [{ ...base, contentMode: 'plain', typography: { role: 'text' }, ...label }], relationGroups: [], ...extra });

test('PNG 저장 판: 그림 안쪽 끝에 붙은 라벨의 할로가 경계 밖으로 나가면 판이 그만큼 늘어난다', () => {
  // 글자 상자 오른쪽 끝을 그림 오른쪽 경계 0.05mm 안에 둔다 — 할로(글자 크기×0.13의 절반)는 밖으로 나간다.
  const probe = single({ id: 'edge', text: '전압계', mode: 'text', position: { x: .5, y: .5 }, anchor: { x: .5, y: .5 } });
  const object = labelEditObjects(probe, frame)[0];
  const box = labelEditBounds(object), size = object.fontSize;
  const x = (frame.w - .05 - box.w / 2) / frame.w;
  const edge = single({ id: 'edge', text: '전압계', mode: 'text', position: { x, y: .5 }, anchor: { x, y: .5 } });
  const paper = labelPaperBounds(edge, frame);
  assert.equal(paper.grown, true, '할로가 잘리지 않게 판을 늘린다');
  assert.ok(paper.x + paper.w >= frame.w - .05 + size * .13 / 2, '할로 바깥까지 담는다');
});

test('PNG 저장 판: 그림 아래 경계에 붙인 길이 표시의 끝 세로선이 잘리지 않는다', () => {
  const dim = single({ id: 'dim', text: 'L', contentMode: 'formula', typography: { role: 'quantity' }, mode: 'text', position: { x: .5, y: .97 }, anchor: { x: .5, y: .97 },
    dimension: { a: { x: .2, y: 1 }, b: { x: .8, y: 1 } } });
  const objects = labelEditObjects(dim, frame);
  const line = objects.find(o => o.aiDimensionLine);
  assert.ok(line.capHalf > 0);
  const paper = labelPaperBounds(dim, frame, objects);
  assert.equal(paper.grown, true);
  assert.ok(paper.y + paper.h >= frame.h + line.capHalf, `끝 세로선(${line.capHalf.toFixed(2)}mm)까지 담는다`);
});

test('PNG 저장 판: 그림 끝에 닿은 지시선 끝 원·선 굵기도 판 안에 든다', () => {
  const leader = single({ id: 'lead', text: 'P', typography: { role: 'name' }, mode: 'leader', position: { x: .5, y: .5 }, anchor: { x: 1, y: .3 },
    leaderRoutes: [{ kind: 'straight', attachment: 'label', start: { x: .52, y: .49 }, target: { x: 1, y: .3 }, controls: [], end: 'circle' }] });
  const objects = labelEditObjects(leader, frame);
  const paper = labelPaperBounds(leader, frame, objects);
  assert.equal(paper.grown, true, '끝 원이 그림 밖으로 반쯤 나간다');
  assert.ok(paper.x + paper.w > frame.w + objects[0].strokeWidth, '끝 원·선 굵기까지 담는다');
});

test('PNG 저장 판 크기를 정수 픽셀로 맞춰도 그림이 1픽셀도 잘리지 않고 라벨 좌표와 어긋나지 않는다', () => {
  const sx = W / frame.w, sy = H / frame.h;
  for (const paper of [{ x: -3.3333, y: -1.77, w: frame.w + 3.3333 + 2.71, h: frame.h + 1.77 + .49, grown: true },
    { x: -0.004, y: 0, w: frame.w + .004, h: frame.h, grown: true }, { x: 0, y: 0, w: frame.w, h: frame.h, grown: false }]) {
    const r = exportPaperRaster(paper, frame, W, H);
    assert.ok(Number.isInteger(r.width) && Number.isInteger(r.height) && Number.isInteger(r.offsetX) && Number.isInteger(r.offsetY));
    assert.ok(r.offsetX >= 0 && r.offsetY >= 0 && r.offsetX + W <= r.width && r.offsetY + H <= r.height, '그림 전체가 판 안');
    // viewBox는 정수 픽셀 판과 정확히 같은 배율 — 그림 1px = 라벨 좌표 1/sx mm.
    assert.ok(Math.abs(r.viewBox.w * sx - r.width) < 1e-6 && Math.abs(r.viewBox.h * sy - r.height) < 1e-6);
    assert.ok(Math.abs(-r.viewBox.x * sx - r.offsetX) < 1e-6 && Math.abs(-r.viewBox.y * sy - r.offsetY) < 1e-6);
    assert.ok(r.viewBox.x <= paper.x + 1e-9 && r.viewBox.y <= paper.y + 1e-9 && r.viewBox.x + r.viewBox.w >= paper.x + paper.w - 1e-9 && r.viewBox.y + r.viewBox.h >= paper.y + paper.h - 1e-9, '판 전체를 담는다');
    if (!paper.grown) assert.deepEqual([r.width, r.height, r.offsetX, r.offsetY], [W, H, 0, 0]);
  }
});
