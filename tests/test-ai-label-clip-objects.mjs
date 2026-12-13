// 12-13: AI 이미지 복사 → 클립보드에 편집 가능 라벨 객체가 함께 들어가는지 검증한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { editableClipObjects, clipImageEdit } from '../js/editable-label-clip.js';
import { clipKindFor, clipItemEditable } from '../js/drawer.js';

// 간이 라벨 계획(실제 AI 결과가 만드는 것과 같은 꼴)
function makeLabelPlan({ frozen = true, leaderMode = false } = {}) {
  const labels = [
    { id: 'L1', text: 'A', position: { x: 0.2, y: 0.15 }, anchor: { x: 0.25, y: 0.4 },
      mode: leaderMode ? 'leader' : 'text', typography: { role: 'name' }, measuredSize: 0.04 },
    { id: 'L2', text: 'B', position: { x: 0.7, y: 0.15 }, anchor: { x: 0.65, y: 0.6 },
      mode: leaderMode ? 'leader' : 'text', typography: { role: 'name' }, measuredSize: 0.04 },
  ];
  return { labels, frozen, relationGroups: [], targetPlacement: null };
}

function buildEditableLabelClipObjects(labelPlan, data, artboard) {
  return editableClipObjects({labelPlan,data},500,400,artboard);
}

const FAKE_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwADhQGAWjR9awAAAABJRU5ErkJggg==';

test('텍스트 라벨: 이미지+라벨 객체가 만들어진다', () => {
  const plan = makeLabelPlan({ frozen: true, leaderMode: false });
  const objects = buildEditableLabelClipObjects(plan, FAKE_DATA_URL, { w: 80, h: 60 });
  assert.ok(Array.isArray(objects), '배열이어야 한다');
  assert.ok(objects.length >= 3, '이미지 1개 + 라벨 2개 이상');

  const img = objects[0];
  assert.equal(img.type, 'image');
  assert.ok(img.aiEditableLabelPlan, 'aiEditableLabelPlan이 있어야 한다');
  assert.ok(img.aiLabelEditingBackground, 'frozen이면 aiLabelEditingBackground가 true');
  assert.equal(img.imageSelectionLocked,false);
  assert.ok(img.groupId && objects.every(o=>o.groupId===img.groupId));
  assert.equal(img.w, 67.5);
  assert.equal(img.h, 54);

  const labels = objects.slice(1);
  for (const lbl of labels) {
    assert.ok(['text', 'formula'].includes(lbl.type), `라벨 타입: ${lbl.type}`);
    assert.ok(lbl.aiAutoLabel, 'aiAutoLabel이 true여야');
    assert.equal(lbl.aiParentImageId, img.id, 'aiParentImageId가 이미지 id와 일치');
  }
});

test('지시선 라벨: leader 모드 라벨이 labeler 타입으로 만들어진다', () => {
  const plan = makeLabelPlan({ frozen: true, leaderMode: true });
  const objects = buildEditableLabelClipObjects(plan, FAKE_DATA_URL, { w: 80, h: 60 });
  assert.ok(objects.length >= 3);

  const labelers = objects.filter(o => o.type === 'labeler');
  assert.ok(labelers.length >= 2, '지시선 라벨 2개 이상');
  for (const lbl of labelers) {
    assert.ok(lbl.p1, 'p1(앵커)이 있어야');
    assert.ok(lbl.p2, 'p2(위치)이 있어야');
    assert.ok(lbl.strokeWidth > 0, '선 굵기가 있어야');
  }
});

test('clipItemEditable이 편집 가능으로 판단한다', () => {
  const plan = makeLabelPlan({ frozen: true });
  const objects = buildEditableLabelClipObjects(plan, FAKE_DATA_URL, { w: 80, h: 60 });
  const item = { objects, src: FAKE_DATA_URL };
  assert.ok(clipItemEditable(item), 'clipItemEditable이 true여야');
});

test('clipKindFor가 obj를 반환한다', () => {
  const plan = makeLabelPlan({ frozen: true });
  const objects = buildEditableLabelClipObjects(plan, FAKE_DATA_URL, { w: 80, h: 60 });
  assert.equal(clipKindFor(objects, 'img'), 'obj', 'kind는 obj여야');
});

test('배경 비율을 보존하고 다른 개체가 섞인 그림은 분리하지 않는다', () => {
  const objects = buildEditableLabelClipObjects(makeLabelPlan(), FAKE_DATA_URL, {w:80,h:60});
  assert.equal(objects[0].w / objects[0].h, 1.25);
  assert.equal(clipImageEdit({objects}).labelPlan.labels.length, 2);
  assert.equal(clipImageEdit({objects:[...objects,{type:'line'}]}), null);
});

test('JSON round-trip에서 모든 속성이 보존된다', () => {
  const plan = makeLabelPlan({ frozen: true, leaderMode: true });
  const objects = buildEditableLabelClipObjects(plan, FAKE_DATA_URL, { w: 80, h: 60 });
  const roundTripped = JSON.parse(JSON.stringify(objects));

  assert.equal(roundTripped.length, objects.length);
  const img = roundTripped[0];
  assert.ok(img.aiEditableLabelPlan?.labels?.length, 'round-trip 후 labelPlan 보존');
  assert.ok(img.aiLabelEditingBackground, 'round-trip 후 aiLabelEditingBackground 보존');

  const labelers = roundTripped.filter(o => o.type === 'labeler');
  for (const lbl of labelers) {
    assert.ok(lbl.p1 && lbl.p2, 'round-trip 후 p1/p2 보존');
    assert.ok(typeof lbl.strokeWidth === 'number', 'round-trip 후 strokeWidth 보존');
  }
});

test('labelPlan이 없으면 null을 반환한다', () => {
  const result = buildEditableLabelClipObjects({ labels: [] }, FAKE_DATA_URL, { w: 80, h: 60 });
  assert.equal(result, null);
});

test('data가 없으면 null을 반환한다', () => {
  const plan = makeLabelPlan();
  const result = buildEditableLabelClipObjects(plan, '', { w: 80, h: 60 });
  assert.equal(result, null);
});

test('라벨로 출력 판이 넓어져도 편집 배경과 지시선은 원본 좌표를 유지한다', () => {
  const candidate={data:FAKE_DATA_URL,labelPlan:makeLabelPlan({leaderMode:true})};
  const original=editableClipObjects(candidate,600,300);
  const expanded=editableClipObjects({...candidate,backgroundSize:{width:600,height:300}},900,320);
  const geometry=objects=>objects.map(({x,y,w,h,p1,p2})=>({x,y,w,h,p1,p2}));
  assert.deepEqual(geometry(expanded),geometry(original));
});

test('새 카드와 구형 잠금 카드 모두 붙일 때마다 독립된 그림 그룹으로 연결된다', async () => {
  const {cloneClipboardObjects}=await import('../js/editor-clipboard.js');
  const objects=editableClipObjects({data:FAKE_DATA_URL,labelPlan:makeLabelPlan({leaderMode:true})},600,300);
  for (const legacy of [false,true]) {
    if(legacy){
      objects[0].imageSelectionLocked=true;
      for(const o of objects)delete o.groupId;
    }
    const a=cloneClipboardObjects(objects), b=cloneClipboardObjects(objects);
    assert.notEqual(a[0].groupId,b[0].groupId);
    assert.notEqual(a[0].id,b[0].id);
    for (const copy of [a,b]) {
      assert.equal(copy[0].imageSelectionLocked,false);
      assert.ok(copy.every(o=>o.groupId===copy[0].groupId));
      assert.ok(copy.slice(1).every(o=>o.aiParentImageId===copy[0].id));
      assert.equal(clipImageEdit({objects:copy}).labelPlan.labels.length,2);
    }
    assert.equal(objects[0].imageSelectionLocked,legacy);
  }
});
