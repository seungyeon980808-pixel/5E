import test from 'node:test';
import assert from 'node:assert/strict';
import {cloneClipboardObjects} from '../js/editor-clipboard.js';
import {editableClipObjects,clipImageEdit} from '../js/editable-label-clip.js';

for (const locked of [false,true]) test(`구형 라벨 PNG 배경 잠금 ${locked}: 독립 그룹 복원`,()=>{
  const source=editableClipObjects({data:'data:image/png;base64,AA==',labelPlan:{frozen:true,labels:[{id:'L',text:'A',position:{x:.4,y:.3},anchor:{x:.5,y:.7},mode:'leader',measuredSize:.04}]}},400,300);
  for(const o of source)delete o.groupId;
  source[0].imageSelectionLocked=locked;
  const before=structuredClone(source),a=cloneClipboardObjects(source),b=cloneClipboardObjects(source);
  assert.ok(a[0].groupId,'잠금 여부와 관계없이 그룹 생성');
  assert.ok(a.every(o=>o.groupId===a[0].groupId),'그림·라벨·지시선이 한 그룹');
  assert.notEqual(a[0].groupId,b[0].groupId,'두 번 붙인 그림은 독립 그룹');
  assert.equal(a[0].imageSelectionLocked,false);
  assert.equal(a[1].aiParentImageId,a[0].id);
  assert.equal(clipImageEdit({objects:a}).labelPlan.labels[0].text,'A');
  assert.deepEqual(source,before,'원본 보존');
});

test('일반 그림 잠금과 관계없는 개체는 변경하지 않는다',()=>{
  const copies=cloneClipboardObjects([{id:'plain',type:'image',imageSelectionLocked:true},{id:'text',type:'text',text:'독립',aiParentImageId:'plain'}]);
  assert.equal(copies[0].imageSelectionLocked,true);
  assert.ok(copies.every(o=>!o.groupId));
});
