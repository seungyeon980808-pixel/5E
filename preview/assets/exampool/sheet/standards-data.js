// 성취기준 자료 단일 기준(assets/harness/data/curriculum-2022.json + curriculum-notes-2022.json).
// 1.8.0 하네스의 2022 개정 교육과정 원본을 그대로 읽고, 기존 출제 칸(app·카드·보관함)이 쓰는
// { subject, source, subjects, units, standards } 형태로 한 번만 변환해 나눠 쓴다.
let pending = null;

export function buildStandardsFromCurriculum(curriculum, notesDoc = null) {
  const subjectsList = Array.isArray(curriculum?.subjects) ? curriculum.subjects : [];
  const areasList = Array.isArray(curriculum?.areas) ? curriculum.areas : [];
  const itemsList = Array.isArray(curriculum?.items) ? curriculum.items : [];
  const notesMap = notesDoc?.notes && typeof notesDoc.notes === 'object' ? notesDoc.notes : {};

  const scienceIdx = new Set();
  const subjects = [];
  subjectsList.forEach((sub, idx) => {
    if (sub?.grp !== '과학') return;
    scienceIdx.add(idx);
    subjects.push({
      name: sub.n,
      track: sub.cat || '',
      grade_band: sub.g || '',
    });
  });

  const unitKeyToNo = new Map();
  const units = [];
  const standards = [];

  for (const item of itemsList) {
    if (!scienceIdx.has(item.s)) continue;
    const sub = subjectsList[item.s];
    const subjectName = sub?.n || '과학';
    const areaName = areasList[item.a] || '';
    const unitKey = `${item.s}:${item.a}`;
    let unitNo = unitKeyToNo.get(unitKey);
    if (!unitNo) {
      unitNo = units.length + 1;
      unitKeyToNo.set(unitKey, unitNo);
      units.push({ unit_no: unitNo, subject: subjectName, name: areaName });
    }
    const note = notesMap[item.c];
    const explainParts = [];
    if (Array.isArray(note?.commentary) && note.commentary.length) explainParts.push(note.commentary.join(' '));
    if (Array.isArray(note?.limits) && note.limits.length) explainParts.push(note.limits.join(' '));
    standards.push({
      code: item.c,
      subject: subjectName,
      grade_band: sub?.g || '',
      unit_no: unitNo,
      text: item.t || '',
      explain: explainParts.join('\n'),
    });
  }

  return {
    subject: '과학',
    source: curriculum?.meta?.source || '2022 개정 교육과정 (교육부 고시 제2022-33호)',
    subjects,
    units,
    standards,
  };
}

export function loadStandards() {
  if (!pending) {
    const currUrl = new URL('../../harness/data/curriculum-2022.json', import.meta.url);
    const notesUrl = new URL('../../harness/data/curriculum-notes-2022.json', import.meta.url);
    pending = Promise.all([
      fetch(currUrl).then((r) => {
        if (!r.ok) throw new Error('교육과정 자료를 받지 못했습니다.');
        return r.json();
      }),
      fetch(notesUrl).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([curr, notes]) => buildStandardsFromCurriculum(curr, notes));
  }
  return pending;
}
