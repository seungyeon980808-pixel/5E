import { tryParseJson } from './retrieve.js';
import { normalizeGeneratedLabels } from './generated-labels.js?v=1.7.0-four-session-integration';

// 직접 편집한 값·위치가 생성 당시 명세보다 우선한다. 같은 글자도 번호로 구별한다.
export async function planLabelEdit({ ai, models, signal, image, instruction, current, specs = [], embedded }) {
  const existing = current.labels.map((label, i) => ({
    i, text:label.text, position:label.position, target:specs.find(s => s.id === label.id)?.target || specs[i]?.target
  }));
  const text = `편집 라벨 변경 계획을 JSON 하나로 작성한다. 첨부는 바탕 그림, 기존 편집 글자는 다음 목록에만 있다.
목록: ${JSON.stringify(existing)}
교사 요청: ${instruction}
- background는 그림 모델에 보낼 바탕 수정 지시만 적는다. 치수선·화살표 등 선은 바탕에 필요하다. 예를 들어 최고 높이 표시를 요청했고 치수선이 없다면 지면에서 최고점까지 수직 치수선을 추가한다. 이미 있는 선을 중복 추가하지 않는다. 글자만 고치면 빈 문자열.
- ${embedded ? '그림에 이미 인쇄된 글자 중 편집 대상으로 요청한 것은 바탕에서 지우도록 지시하고 add로 옮긴다.' : '기존 편집 라벨은 바탕에 그려져 있지 않다.'}
- remove는 삭제할 기존 번호, rename은 기존 자리에서 바꿀 {i,text} 목록. 위치나 대상이 바뀌면 remove 후 add한다. 유지할 라벨은 생략한다.
- add는 새 라벨마다 {text,target,kind,role}. target은 고친 그림에서의 위치 설명. kind는 in, beside, leader, dim(치수선 중심), angle 중 하나. 선 옆은 beside. role은 name,quantity,text,chemical,unit,coef 중 하나.
- required에는 이번에 표시를 요청한 모든 최종 글자를 중복 개수까지 적는다. 삭제할 글자는 제외한다. 대화에서 마지막으로 확정한 내용만 따른다.
{"background":"","remove":[],"rename":[],"add":[],"required":[]}`;
  const reply = await ai.readText({ model:models.text, text, attachments:[image], signal });
  signal.throwIfAborted();
  const p = tryParseJson(typeof reply === 'string' ? reply : reply?.text);
  const invalid = () => { throw new Error('요청한 라벨 변경 내용을 확인하지 못했습니다.'); };
  if (typeof p?.background !== 'string' || ![p.remove,p.rename,p.add,p.required].every(Array.isArray)) invalid();
  const add = normalizeGeneratedLabels(p.add);
  if (!add || add.length !== p.add.length) invalid();
  const changed = new Set();
  const labels = structuredClone(current.labels);
  for (const i of [...p.remove,...p.rename.map(r=>r?.i)]) {
    if (!Number.isInteger(i) || !labels[i] || changed.has(i)) invalid();
    changed.add(i);
  }
  for (const {i,text} of p.rename) {
    if (typeof text !== 'string' || !text.trim() || text.length > 80) invalid();
    Object.assign(labels[i], {text:text.trim(), evidence:text.trim(), contentMode:/[_^{}]/.test(text)?'formula':'plain'});
  }
  const keep = labels.filter((_,i)=>!p.remove.includes(i));
  const expected = [...keep,...add].map(l=>l.text);
  if (expected.length > 128 || (!p.background.trim() && !changed.size && !add.length)) invalid();
  const remaining = expected.slice();
  for (const name of p.required) {
    const i = remaining.indexOf(name);
    if (i < 0) invalid();
    remaining.splice(i,1);
  }
  // 명시한 단일 기호가 계획과 필수 목록 양쪽에서 빠지는 경우도 차단한다.
  for (const [,symbol] of instruction.matchAll(/(?:높이|거리|길이|깊이|반지름|라벨|기호)(?:를|을|는|은)?\s*[$「'"]?([A-Za-z])[$」'"]?\s*(?:으로|로)\s*(?:표[시현]|나타|적|써|바꿔|변경)/g)) {
    if (!expected.some(t=>t.replace(/\$/g,'')===symbol)) invalid();
  }
  return {background:p.background.trim(), current, keep, add, expected, specs};
}

export async function applyLabelEdit(scene, plan, attach, options) {
  const {keep,add,current,specs,expected} = plan;
  let placed = [];
  for (let attempt=0; add.length && attempt<2; attempt++) {
    options.signal.throwIfAborted();
    const [result] = await attach([scene], {sceneLabels:[add]}, options);
    options.signal.throwIfAborted();
    placed = result.labelPlan?.labels || [];
    if (result.meta.figureLabelStatus === 'ready' && placed.length === add.length &&
        placed.every((l,i)=>l.text===add[i].text)) break;
    if (attempt===1) throw new Error('라벨 위치를 확인하지 못했습니다. 앞 그림을 유지합니다.');
  }
  const ids = new Set(keep.map(l=>l.id));
  const labels = [...keep, ...placed.map(l=>({...l,id:crypto.randomUUID()}))];
  if (labels.some((l,i)=>l.text!==expected[i] || !Number.isFinite(l.position?.x) || !Number.isFinite(l.position?.y)))
    throw new Error('편집 라벨이 누락되었습니다.');
  const figureLabelSpecs = labels.map((l,i)=>{
    const old = specs.find(s=>s.id===l.id) || specs[current.labels.findIndex(c=>c.id===l.id)];
    return {...(i<keep.length ? old : add[i-keep.length]), id:l.id, text:l.text};
  });
  const labelPlan = labels.length ? {origin:'figure-generation', ...current, frozen:true, labels,
    relationGroups:(current.relationGroups||[]).filter(g=>!g.labelIds || g.labelIds.every(id=>ids.has(id)))} : null;
  return {...scene,labelPlan,meta:{...scene.meta,figureLabelMode:'editable',figureLabelSpecs,figureLabelStatus:'ready'}};
}
