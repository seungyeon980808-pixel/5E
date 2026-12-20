// 파일을 읽고 기존 시험지를 변환한다. 화면 전환은 읽기를 요청한 쪽에서 결정한다.
import * as X from './model/examset.js';
import {parseExamsetFile} from './model/file.js';
import {clone} from '../exampool/sheet/model.js';
import {ensureAuthoring} from '../exampool/authoring/session.js';
import {readSheetFile} from '../exampool/sheet/sheet-file.js';

const nowIso = () => new Date().toISOString();
const FORM_OF = {합답형:'combo', 서술형:'essay'};

export function tidyWork(w) {
  if (!w?.questions) return w;
  let changes = X.sortItems(w) ? 1 : 0;
  for (const q of w.questions) {
    changes += X.pipeTablesToBlocks(q);
    if (X.syncPlanPoints(w, q)) changes++;
  }
  if (changes) w.dirty = true;
  return w;
}

export async function readProject(name, bytes, imported) {
  return imported ? importSheet(name, bytes) : tidyWork(await parseExamsetFile(bytes));
}

// 이전에 저장한 지문과 비교할 수 있도록 필드 순서와 해시 계산 방식을 유지한다.
function qHash(q) {
  const blocks = (q.blocks || []).map(b => [
    b.kind, b.text || '', (b.lines || []).map(line => line.text),
    b.table?.cells?.map(row => row.map(cell => cell.value)), b.figure?.data?.length || 0,
  ]);
  const text = JSON.stringify([q.ask, q.answer, q.points, blocks, (q.choices || []).map(c => c.text)]);
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36) + '.' + text.length;
}

function evidenceTarget(q, target) {
  if (target === 'question' || /^(block|line|choice):/.test(target)) return target;
  if (q.blocks.some(b => b.id === target)) return 'block:' + target;
  if (q.blocks.some(b => b.lines?.some(line => line.id === target))) return 'line:' + target;
  if (q.choices.some(c => c.id === target)) return 'choice:' + target;
  return 'question';
}

function importEvidence(q) {
  if (!q.references?.length) return;
  const record = ensureAuthoring(q);
  for (const r of q.references) {
    record.evidence.push({
      id: crypto.randomUUID(), target: evidenceTarget(q, r.target),
      claim: String(r.quote || r.label || '').slice(0, 4000) || '(옛 근거)',
      judgement: 'direct', by: 'teacher', note: '옛 파일 근거에서 옮김', reviewVersion: null, at: nowIso(),
      source: {kind:'document', title:String(r.label || '').slice(0, 600),
        quote:String(r.quote || '').slice(0, 6000), page:Number.isInteger(r.page) ? r.page : null},
    });
  }
}

// 기존 시험지의 문항 순서를 따라 새 시험지에 복사하고 설계표를 채운다.
export async function importSheet(name, bytes) {
  const read = await readSheetFile(name, bytes, {});
  if (read.kind !== 'sheet') throw Error('그림·한글 시험지 파일은 image·hwp에서 여세요.');
  const p = read.pending, exam = p.exams?.[0];
  const ids = exam?.items?.length ? exam.items : p.questions.map(q => q.id);
  const w = X.newExamset({title:exam?.title || name.replace(/\.[^.]+$/, '')});
  const questions = new Map(p.questions.map(q => [q.id, q]));
  for (const id of ids) {
    if (!questions.has(id)) continue;
    const q = clone(questions.get(id));
    importEvidence(q);
    const source = {file:name, no:q.number, id, hash:qHash(q), at:nowIso()};
    X.addQuestion(w, q, {by:'import'});
    q.origin = {...q.origin, by:'import', source};
    w.plan.push({
      no:w.plan.length + 1, qid:q.id, unit:q.unitSmall || q.unitMiddle || '',
      standards:q.standardCode ? [q.standardCode] : [], difficulty:q.difficulty || '', points:q.points,
      form:q.form || FORM_OF[q.type] || 'single', structure:q.structure || '', twist:q.intent || '',
      figure:q.blocks.some(b => b.kind === 'figure' && b.figure?.data) ? 'reuse' : 'none',
      basis:[], status:'set', by:'teacher', seen:true,
    });
  }
  X.setMeta(w, 'itemCount', w.items.length, 'teacher');
  X.setMeta(w, 'pointsTotal', X.computeStats(X.orderedQuestions(w)).pointsTotal, 'teacher');
  w.meta.stage = 'review';
  X.commitVersion(w,{summary:`가져옴: ${name}`});
  w.chat.push({role:'ai',text:`「${name}」에서 문항 ${w.items.length}개를 새 시험지로 복사해 왔어요(원래 파일은 그대로). 과목과 범위를 알려 주시면 근거 검토를 이어서 할게요.`,at:nowIso()});
  return w;
}

// 원본을 다시 열면 복사해 간 문항의 변경 사실만 알리고, 현재 문항은 보존한다.
export async function noteOriginChanges(name, w, projects, note) {
  try {
    const list = await projects.get('list') || [];
    const fresh = new Map(w.questions.map(q => [q.origin?.source?.id, q.origin?.source?.hash]));
    for (const row of list) {
      if (row.id === w.projectId) continue;
      await projects.serialize(async () => {
        const old = await projects.read(row.id);
        if (!old) return;
        const changed = old.questions.filter(q => {
          const source = q.origin?.source;
          return source?.file === name && fresh.has(source.id) && fresh.get(source.id) !== source.hash;
        });
        if (!changed.length) return;
        const notice = {file:name, at:nowIso(), nos:changed.map(q => q.number), shown:false};
        old.originNotices = [...(old.originNotices || []), notice];
        await projects.set('work:' + row.id, old);
        note('origin-changed', {exam:row.title, n:changed.length});
      });
    }
  } catch (error) {
    note('origin-check-fail', {error:error.message});
  }
}
