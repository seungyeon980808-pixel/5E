// 1.7.3: 기본 학교 양식 id에서 학교 이름을 뺐다(공개 저장소).
// 옛 id로 저장한 양식·조판 기준·시험지·문항도 그대로 열리게, 읽을 때 새 id로 바꾸고 찾을 때도 옛 id를 받아 준다.
export const LEGACY_IDS = Object.freeze({
  form_builtin_daewang: 'form_builtin_middle_a4', std_builtin_daewang: 'std_builtin_middle_a4',
  form_builtin_haesong: 'form_builtin_high_b4', std_builtin_haesong: 'std_builtin_high_b4',
  form_builtin_yukmingwan: 'form_builtin_high_b4_2', std_builtin_yukmingwan: 'std_builtin_high_b4_2',
});
export const currentId = id => typeof id === 'string' && Object.hasOwn(LEGACY_IDS, id) ? LEGACY_IDS[id] : id;
// 목록에서 id로 찾기(옛 id도).
export const findById = (list, id) => { const want = currentId(id); return (list || []).find(x => currentId(x?.id) === want); };

// 양식 목록: id·standardId를 새 id로. 같은 새 id가 이미 있으면 옛것은 뺀다.
export function migrateForms(list) {
  if (!Array.isArray(list)) return list;
  const has = new Set(list.map(f => f?.id));
  return list.filter(f => !(f && currentId(f.id) !== f.id && has.has(currentId(f.id))))
    .map(f => f && (currentId(f.id) !== f.id || currentId(f.standardId) !== f.standardId) ? { ...f, id: currentId(f.id), ...(f.standardId ? { standardId: currentId(f.standardId) } : {}) } : f);
}
// 조판 기준 목록: id를 새 id로(같은 새 id가 있으면 옛것은 뺀다).
export function migrateStandards(list) {
  if (!Array.isArray(list)) return list;
  const has = new Set(list.map(s => s?.id));
  return list.filter(s => !(s && currentId(s.id) !== s.id && has.has(currentId(s.id))))
    .map(s => s && currentId(s.id) !== s.id ? { ...s, id: currentId(s.id) } : s);
}
// 문항·시험지(휴지통 포함)가 가리키는 양식·기준 id를 새 id로 바꾼다(제자리).
export function migrateRefs(data) {
  if (!data || typeof data !== 'object') return data;
  const fix = (o, k) => { if (o && typeof o[k] === 'string' && currentId(o[k]) !== o[k]) o[k] = currentId(o[k]); };
  const exams = [...(Array.isArray(data.exams) ? data.exams : []), ...(Array.isArray(data.trash?.exams) ? data.trash.exams.map(t => t?.e) : [])];
  const questions = [...(Array.isArray(data.questions) ? data.questions : []), ...(Array.isArray(data.trash?.questions) ? data.trash.questions.map(t => t?.q) : [])];
  for (const e of exams) { fix(e, 'formId'); fix(e, 'standardId'); }
  for (const q of questions) fix(q, 'standardId');
  return data;
}
