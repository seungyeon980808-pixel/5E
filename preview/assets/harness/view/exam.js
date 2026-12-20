// 출제 하네스 결과물 칸 화면(설계표·판 메뉴·두 판 비교·검토·시험지·점검) — app.js에서 떼어 낸 그리기 함수 묶음.
// createExamView(deps): work·session·tab·compare·editing처럼 바뀌는 값은 그릴 때마다 deps 함수로 읽는다(만들 때는 읽지 않음).
// app.js에 남은 도움 함수(paperHtml·insMap·suggHtml 등)도 부를 때마다 deps에서 찾는다.
import * as X from '../model/examset.js';
import { CIRCLED } from '../model/draft-request.js';
import {
  solveWarning,
  currentCheck,
  currentEvidence,
  reviewStatus,
  evidenceSourceKind
} from '../model/quality.js';
import { explanationAnswerIssue } from '../tools.js';
import { explanationParts } from '../../exampool/sheet/explanation.js';
import { checkAnswerStructure } from '../../exampool/authoring/contract.js';
import { escapeHtml as E } from '../markdown.js';

const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];

import { STATUS_LABEL, STATUS_CLASS } from './comment-status.js';
export { STATUS_LABEL, STATUS_CLASS };
// 근거 없는 칸(시안7 6번, 섞은 안): 3개 이하면 칸마다 점, 많으면 문항 머리에 숫자 하나 — 누르면 그 칸들에 점이 켜짐(그림 시험지에서 점 93개가 읽기 어려웠음).
export const EV_DOTS_MAX = 3;
// 풀이 검사 결론 글(검토 칸 결론·시험지 경고 핀)
export const VERDICT_LABEL = {
  essay: '확인 필요',
  pass: '두 모델 일치 · 정답과 같음',
  doubt: '두 모델 답이 갈림',
  fail: '두 모델 모두 정답과 다름',
  single: '한 모델만 풂',
  skipped: '풀지 못함'
};
const BLOCKING_LABEL = { subject: '과목', range: '범위', itemCount: '문항 수', pointsTotal: '총점' };
const FORM_LABEL = { combo: '합답형', single: '객관식', pair: '객관식', talk: '대화형', essay: '서술형' };
const FIGURE_LABEL = { reuse: '재활용', convert: '기출 변형', new: '새로', code: '코드 그래프', none: '없음' };
const PLAN_STATUS_CLASS = { set: 's-ok', choosing: 's-pick', empty: 's-empty', redesign: 's-talk' };
const PLAN_STATUS_LABEL = { set: '잡힘', choosing: '고르는 중', empty: '빈자리', redesign: '다시 설계 중' };
const CHECK_KIND = {
  calculation: '계산',
  textbook: '교과서',
  past: '기출',
  document: '자료',
  curriculum: '교육과정'
};

const missingDots = (html) => (html.match(/class="edot missing"/g) || []).length;
const checkConclusion = (ck) => solveWarning(ck) || VERDICT_LABEL[ck.verdict] || ck.verdict;
const answerMark = (q, none) => (q.answer != null ? CIRCLED[q.answer] : none);

import {layoutCsat} from './csat.js';
export function createExamView(deps) {
  let disposePages;
  const evidenceByWork = new WeakMap();
  function evidenceSet(work = deps.work()) {
    if (!evidenceByWork.has(work)) evidenceByWork.set(work, new Set());
    return evidenceByWork.get(work);
  }

  function renderPlan() {
    const work = deps.work(),
      m = work.meta,
      chip = (k, label, fmt = (v) => v, missLabel = label) => {
        const x = m[k];
        if (!x || x.value == null || x.value === '')
          return `<span class="c miss" title="${missLabel} · 아직 정하지 않음">${missLabel}</span>`;
        const ai = x.by === 'ai';
        return `<span class="c${ai ? ' ai' : ''}"${ai ? ' title="AI가 정한 값 · 아직 확인 안 함"' : ''}><b>${label}</b>${E(fmt(x.value))}${ai ? '<i>AI</i>' : ''}</span>`;
      }; // 12-12 시안 설계칩 A: 빈 칸은 항목 이름만, AI 값은 값 뒤 작은 「AI」
    const list = (v) =>
      Array.isArray(v)
        ? v.join(' · ')
        : typeof v === 'object'
          ? Object.entries(v)
              .map(([k, n]) => k + n)
              .join(' · ')
          : v;
    const missing = work.plan.length ? [] : X.missingBlocking(work);
    $('#t-plan').innerHTML =
      `<div class="cond">${chip('subject', '과목')}${chip('range', '범위', list)}${chip('itemCount', '문항', (v) => v + '문항', '문항 수')}${chip('pointsTotal', '총점', (v) => v + '점')}${chip('pointKinds', '배점', (v) => list(v))}${chip('difficulty', '난이도', list)}${chip('emphasis', '강조', list)}${chip('form', '양식')}</div>` +
      (work.plan.length
        ? `<table class="ptable"><tr><th class="num">번호</th><th>성취기준</th><th>소단원</th><th>난이도</th><th>배점</th><th>유형</th><th>근거</th><th>그림</th><th>상태</th></tr>${work.plan
            .map((r) => {
              const A = r.by === 'ai' ? ' class="auto" data-pfix' : '';
              return `<tr data-row="${r.no}" class="${r.seen ? '' : 'seen-no'}"><td>${r.no}</td><td${A}>${E((r.standards || []).join(', '))}</td><td${A}>${E(r.unit)}</td><td${A}><span class="lv${/상|어려/.test(r.difficulty || '') ? ' h' : /하|쉬/.test(r.difficulty || '') ? ' e' : ''}">${E(r.difficulty)}</span></td><td${A}>${E(r.points)}점</td><td${A}>${E(FORM_LABEL[r.form] || r.form || '')}</td><td class="${r.by === 'ai' ? 'auto bas' : 'bas'}"${r.by === 'ai' ? ' data-pfix' : ''}>${E(
                (r.basis || [])
                  .map((b) => (typeof b === 'string' ? b : b?.title || b?.ref || ''))
                  .filter(Boolean)
                  .slice(0, 2)
                  .join(', ')
              )}</td><td${A}>${E(FIGURE_LABEL[r.figure] || '')}</td><td class="${PLAN_STATUS_CLASS[r.status] || ''}">${r.qid ? '문항 있음' : PLAN_STATUS_LABEL[r.status] || ''}</td></tr>`;
            })
            .join(
              ''
            )}${work.plan.some((r) => r.by === 'ai') ? '<tr><td colspan="9" class="auto">점선 칸은 AI가 정한 것 — 눌러서 바꿀 수 있어요</td></tr>' : ''}</table>${deps.planNote()}`
        : `<div class="empty-note">대화할수록 위에서부터 채워져요. 과목·범위·문항 수·총점이 정해지면 설계표를 잡아요.${missing.length ? `<br>아직 정할 것: ${missing.map((k) => BLOCKING_LABEL[k]).join(' · ')}` : ''}</div>`);
    // 설계표를 화면에 보였으면 「교사가 봄」(경계 규칙의 seen)
    if (deps.tab() === 'plan' && !$('#rp').closest('.panel-off')) {
      let changed = false;
      for (const r of work.plan)
        if (!r.seen) {
          r.seen = true;
          changed = true;
        }
      const ks = Object.keys(m).filter(
        (k) => m[k] && typeof m[k] === 'object' && 'seen' in m[k] && !m[k].seen && m[k].value != null
      );
      if (ks.length) {
        X.markSeen(work, ks);
        changed = true;
      }
      if (changed) deps.save();
    }
  }

  // ── 판 메뉴·두 판 나란히 보기(시안7 3·7번) ──
  function drawHist() {
    const work = deps.work(),
      session = deps.session(),
      m = $('#histMenu'),
      pn = session.pendingCount(),
      list = work.pendingEdits || [];
    m.innerHTML =
      (pn
        ? `<div class="hvtop"><div class="hvrow"><b>고침 ${pn}</b><span>${E(
            list
              .slice(0, 4)
              .map((x) => `${work.questions.find((q) => q.id === x.qid)?.number || ''}번 ${x.label}`)
              .join(' · ')
          )}${list.length > 4 ? ` 외 ${list.length - 4}` : ''}</span><button class="btn sm pri" id="bBump">판 올리기 ${E(X.nextLabel ? X.nextLabel(work.head) : '')}</button></div><div class="hvnote">「판 올려」라고 말해도 돼요. 풀이 검사·한글 내보내기·v1.0 선언 때는 자동으로 올라가요.</div></div>`
        : '') +
      (work.versions
        .slice()
        .reverse()
        .map(
          (v) =>
            `<div class="hv"><input type="checkbox" data-cmp="${E(v.label)}" title="두 판 비교에 고르기"><b>${E(v.label)}</b><span>${E(v.summary)} · ${new Date(v.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span><button class="btn sm" data-restore="${E(v.label)}">이 판으로</button></div>`
        )
        .join('') || '<div class="hv"><span>아직 판이 없어요</span></div>') +
      (work.versions.length >= 2
        ? `<div class="hvfoot"><span>판 두 개를 고르면</span><button class="btn sm pri" id="bCmp" disabled>두 판 비교</button></div>`
        : '');
  }

  function renderCompare() {
    const work = deps.work(),
      session = deps.session(),
      compare = deps.compare();
    const va = work.versions.find((v) => v.label === compare.a),
      vb = work.versions.find((v) => v.label === compare.b);
    if (!va?.snapshot || !vb?.snapshot) {
      deps.setCompare(null);
      return false;
    }
    const A = new Map(va.snapshot.questions.map((q) => [q.id, q])),
      B = new Map(vb.snapshot.questions.map((q) => [q.id, q])),
      order = [...vb.snapshot.items, ...va.snapshot.items.filter((id) => !vb.snapshot.items.includes(id))];
    const ch = order.filter(
      (id) =>
        JSON.stringify(session.stripMeta(A.get(id) || {})) !== JSON.stringify(session.stripMeta(B.get(id) || {}))
    );
    const L = work.versions.map((v) => v.label);
    const sel = (k) =>
      `<select data-cmpsel="${k}">${L.map((l) => `<option${l === compare[k] ? ' selected' : ''}>${E(l)}</option>`).join('')}</select>`;
    const numOf = (id) => (B.get(id) || A.get(id))?.number || '?';
    $('#t-review').innerHTML =
      `<div class="cmpbar"><b>두 판 비교</b>${sel('a')}<span>↔</span>${sel('b')}<span class="sp"></span><span>바뀐 문항 ${ch.length}개${ch.length ? ' · ' : ''}${ch.map((id) => `<u data-cmpgo="${E(id)}">${E(numOf(id))}번</u>`).join(' ')}</span><button class="btn sm" id="cmpClose">닫기</button></div>` +
      (ch.length
        ? ch
            .map(
              (id) =>
                `<section class="cmprow" data-q="${E(id)}"><div class="cmpcol"><div class="cmplab">${E(compare.a)}</div><div class="kq cmppaper" data-side="a">${A.get(id) ? deps.paperHtml(A.get(id)) : '<p class="empty-note">이 판에는 없는 문항</p>'}</div></div><div class="cmpcol"><div class="cmplab">${E(compare.b)}</div><div class="kq cmppaper" data-side="b">${B.get(id) ? deps.paperHtml(B.get(id)) : '<p class="empty-note">이 판에서 빠진 문항</p>'}</div></div></section>`
            )
            .join('')
        : '<div class="empty-note">두 판의 문항 내용이 같아요.</div>') +
      '<div style="height:70px"></div>';
    // 바뀐 칸 색: 화면 글이 아니라 두 판의 데이터로 칸마다 비교한다(옛 판 빨강+취소선, 새 판 초록).
    const val = (q, cell, tcell) => {
      if (!q) return null;
      if (tcell) {
        const [, k, r, c] = tcell.split('|');
        const b = q.blocks.find((x) => x.id === k.slice(6));
        return b?.table?.cells?.[+r]?.[+c]?.value ?? null;
      }
      const k = cell.split('|')[1];
      if (k.startsWith('block:')) {
        const b = q.blocks.find((x) => x.id === k.slice(6));
        if (b?.kind === 'figure')
          return b.figure?.data ? String(b.figure.data.length) + b.figure.data.slice(-64) : '';
        if (b?.kind === 'table') return null;
      }
      const F = deps.cellField(q, k);
      return F ? F.get() : null;
    };
    for (const row of $$('#t-review .cmprow')) {
      const id = row.dataset.q,
        qa = A.get(id),
        qb = B.get(id);
      for (const side of ['a', 'b'])
        for (const el of row.querySelectorAll(
          `[data-side="${side}"] [data-cell],[data-side="${side}"] td[data-tcell]`
        )) {
          if (el.classList.contains('q') || el.tagName === 'TABLE') continue;
          const x = val(qa, el.dataset.cell, el.dataset.tcell),
            y = val(qb, el.dataset.cell, el.dataset.tcell);
          if (x === y) continue;
          el.classList.add(side === 'a' ? 'hx-del' : 'hx-add');
        }
    }
    return true;
  }

  function renderReview() {
    if (deps.compare() && renderCompare()) return;
    const work = deps.work(),
      session = deps.session(),
      verifying = deps.verifying,
      evShow = evidenceSet(work),
      ST = STATUS_LABEL,
      SC = STATUS_CLASS;
    const qs = X.orderedQuestions(work);
    if (!qs.length) {
      $('#t-review').innerHTML = session.drafting
        ? `<section class="qrow hx-writing"><span class="dot"></span>${session.drafting.rows.length}문항 쓰는 중 · 첫 문항이 나오면 여기에 바로 보여요</section>`
        : '<div class="empty-note">아직 문항이 없어요. 설계표가 잡히면 「초안 써 줘」라고 말해 주세요.</div>';
      return;
    }
    const html =
      qs
        .map((q) => {
          const cs = work.comments.filter((c) => c.qid === q.id && c.status !== 'dropped'),
            props = (work.proposals || []).filter(
              (p) => p.qid === q.id && !['applied', 'rejected'].includes(p.state)
            ),
            ph = deps.paperHtml(q, { ins: deps.insMap(q, props) }),
            missN = missingDots(ph),
            miss = X.cellKeys(q).some((k) => X.cellEvidence(q, k.key) === 'missing'),
            many = missN > EV_DOTS_MAX && !evShow.has(q.id);
          const ck = currentCheck(work, q),
            ex = explanationParts(q),
            row = work.plan.find((r) => r.qid === q.id);
          return `<section class="qrow" data-q="${E(q.id)}"><div class="qleft kq${many ? ' dots-off' : ''}"><button type="button" class="question-chat" data-sub="${E(q.id)}" aria-label="${q.number}번 문항 대화 열기"><svg class="i s"><use href="#i-msg"/></svg>문항 대화</button>${ph}</div><div class="qright">
<div class="qmeta"><span class="qmt">${E(q.number)}번 · ${E(row?.unit || '')} · ${E(row?.difficulty || '')} · ${E(q.points)}점 · <span data-ans="${E(q.id)}">${verifying.has(q) ? '검증 중 · 초안' : '정답'} ${answerMark(q, '—')}</span></span><span class="qtags">${(q.locks || []).length ? `<span class="lockn" title="직접 고친 칸은 AI가 덮어쓰지 않아요">직접 고친 칸 ${q.locks.length}</span>` : ''}${missN > EV_DOTS_MAX ? `<span class="evn${evShow.has(q.id) ? ' on' : ''}" data-evn="${E(q.id)}" title="누르면 그 칸들에 점이 켜져요">근거 없는 칸 ${missN}</span>` : miss ? '<span class="exdot" title="근거 없는 칸이 있어요"></span>' : ''}${q.origin?.source ? `<span class="srcn" title="보관함(옛 파일)에서 복사해 온 문항 · 원본은 그대로">출처 ${E(String(q.origin.source.file).replace(/\.[^.]+$/, ''))} ${E(q.origin.source.no)}번</span>` : ''}</span><span class="sp"></span><button class="btn sm" data-sub="${E(q.id)}"><svg class="i s"><use href="#i-msg"/></svg>이 문항 대화</button></div>
<div class="qtabs"><button data-pane="ev">근거</button><button data-pane="sol">해설</button><button data-pane="chk">검토</button>${(q.figureSpecs || []).some((f) => session?.needsDrawing(q, f) || (f.kind === 'graph' && f.blockId)) ? '<button data-pane="fig">그림</button>' : ''}</div>
<div class="qpane" data-p="ev" hidden>${X.cellKeys(q)
            .map((k) => {
              const st = X.cellEvidence(q, k.key),
                list = currentEvidence(q).filter((e) => e.target === k.key);
              return `<div class="ev${st !== 'ok' ? ' ev-x' : ''}"><b>${E(k.label)}</b><span>${list.length ? list.map((e) => E((e.source?.title || '') + (e.source?.page ? ` ${e.source.page}쪽` : '') + ' · ' + e.claim)).join('<br>') : st === 'waived' ? '근거 없음 — 예외로 진행' : q.authoring?.physicsDesign ? '창작 · 근거 부족' : '근거 없음'}</span></div>`;
            })
            .join('')}</div>
<div class="qpane" data-p="sol" hidden>${ex.parts.map((p) => `<p><b>${E(p.key)}</b> ${deps.solutionText(p.text)}${p.ox ? ` → ${p.ox === 'o' ? '옳다' : '옳지 않다'}` : ''}</p>`).join('') || '(해설 없음)'}</div>
<div class="qpane" data-p="chk" hidden>${ck ? `${ck.runs.map((r) => `<div class="chk-row"><b>${E(r.model)}</b><span>${r.answer ? CIRCLED[r.answer - 1] : '—'} · ${E(r.note)}</span></div>`).join('')}<p><b>결론</b> ${E(checkConclusion(ck))} (${E(ck.version)} · 독립 풀이)</p>` : '아직 풀이 검사 전이에요.'}</div>
${(q.figureSpecs || []).length ? `<div class="qpane" data-p="fig" hidden>${q.figureSpecs.map((f, i) => (!f.done && !session?.needsDrawing(q, f) ? '' : `<p>${f.done ? '✓ ' : ''}${E(f.kind === 'graph' ? '그래프' : '그림')}${f.done && f.kind === 'graph' && f.blockId && !(f.editable ?? f.mode === 'object') ? ' (그림으로 넣음 · 편집기로 못 고침)' : ''} · ${E(f.description).slice(0, 220)} ${!f.done ? `<button class="btn sm" data-draw="${E(q.id)}|${i}">그리기</button>` : f.kind === 'graph' && f.blockId ? `${(f.editable ?? f.mode === 'object') ? `<button class="btn sm" data-gedit="${E(q.id)}|${i}">그래프 편집</button> ` : ''}<button class="btn sm" data-regraph="${E(q.id)}|${i}|picture">다시 그리기</button>` : ''}</p>`)).join('')}</div>` : ''}
<div class="cbox2"><div class="ch">문항 전체${cs.length ? ` · 코멘트 ${cs.length}` : ''}<span class="sp"></span></div>
<div class="clist">${cs.map((c) => `<div class="ci"><div class="ctext">${E(c.text)} <span class="cst ${SC[c.status]}">${ST[c.status]}</span></div>${c.answer ? `<div class="cans">${E(c.answer).slice(0, 600)}</div>` : ''}</div>`).join('')}</div>
${props
  .map(
    (p) =>
      `<div class="prop"><b>지금 → 바꿀 안</b> · ${E(p.summary)}${p.changes
        .slice(0, 6)
        .map(
          (c, i) =>
            `<div><span class="pb">${E(String(p.before?.[i] ?? '').slice(0, 120))}</span> → <span class="pa">${E(String(c.path === 'table' ? c.cells : (c.value ?? '')).slice(0, 160))}</span></div>`
        )
        .join('')}</div>`
  )
  .join('')}
<textarea data-comment="${E(q.id)}" placeholder="편하게 코멘트를 적어 주세요 · ⌘↵로 쌓기"></textarea></div></div></section>`;
        })
        .join('') +
      (session.drafting
        ? `<section class="qrow hx-writing"><span class="dot"></span>${session.drafting.writing.size ? [...session.drafting.writing].sort((x, y) => x - y).join('·') + '번 쓰는 중' : ''}${(() => {
            const w = session.drafting.rows
              .filter((r) => !r.qid && !session.drafting.writing.has(r.no))
              .map((r) => r.no);
            return w.length
              ? `${session.drafting.writing.size ? ' · ' : ''}${w.length > 2 ? `${w[0]}~${w.at(-1)}` : w.join('·')}번 기다리는 중`
              : '';
          })()}</section>`
        : '') +
      '<div style="height:70px"></div>';
    // 칸 그 자리 편집 중이면 그 문항 칸은 다시 그리지 않는다(문항이 새로 들어오거나 코멘트가 붙어도 편집이 끊기지 않게). 노드를 옮기면 초점이 빠지므로 둘레만 바꾼다.
    const editing = deps.editing(),
      box = $('#t-review'),
      activeRow = editing?.wrap?.isConnected && box.contains(editing.wrap) &&
        editing.el.contains(editing.wrap) && editing.wrap.closest(`.qrow[data-q="${editing.qid}"]`),
      keep = activeRow || box.querySelector('.ir-selected')?.closest('.qrow');
    if (keep) {
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      const nodes = [...tmp.children],
        i = nodes.findIndex((n) => n.dataset?.q === keep.dataset.q);
      if (i >= 0) {
        for (const c of [...box.children]) if (c !== keep) box.removeChild(c);
        keep.before(...nodes.slice(0, i));
        keep.after(...nodes.slice(i + 1));
      } else box.innerHTML = html;
    } else box.innerHTML = html;
    $$('#t-review .qrow').forEach((row) => {
      const qid = row.dataset.q;
      const q = work.questions.find((x) => x.id === qid);
      if (q && !q.seen) {
        q.seen = true;
      }
    });
  }

  function renderSheet() {
    const editing = deps.editing();
    if (editing && editing.el?.closest?.('#t-sheet') && document.contains(editing.el)) return;
    const work = deps.work(),
      qs = X.orderedQuestions(work),
      m = work.meta;
    const s = X.computeStats(qs);
    const open = deps.openProposals();
    let pinNo = 0;
    disposePages?.();
    $('#t-sheet').innerHTML =
      `<div class="sheetwrap"><div class="sheetnote"><svg class="i s"><use href="#i-hwp"/></svg>미리보기 기준 — 시험지 모양은 조판 단계(exam·hwp)에서 확정해요. 내용은 바꾸지 않아요.</div>
<div class="sheetbar"><button class="btn sm pri" id="bToExam">exam으로 보내 조판</button><button class="btn sm" id="bHwpx">한글에서 고친 판 가져오기</button><button class="btn sm" id="bFinal">${work.head && /^v[1-9]/.test(work.head) ? '다음 확정판 선언' : 'v1.0 선언'}</button><button class="btn sm" id="bSaveFile">프로젝트 저장(.5e)</button></div>
<div class="csat-pages"><div class="paper2"><div class="ph1"><span class="l">${E([m.term?.value, m.examName?.value].filter(Boolean).join(' '))}</span><span class="m">${E(m.subject?.value || '')}</span><span class="r">${E(m.grade?.value || '')}</span></div><div class="ph2"></div>
<div class="cols2">${
        qs
          .map((q) => {
            const props = open.filter((p) => p.qid === q.id),
              cs = work.comments.filter((c) => c.qid === q.id && ['new', 'talk', 'decided'].includes(c.status)),
              ck = currentCheck(work, q),
              warn = ck && (solveWarning(ck) || ['doubt', 'fail'].includes(ck.verdict));
            return `<div class="kq qblock" data-q="${E(q.id)}">${deps.paperHtml(q, { ins: deps.insMap(q, props), locks: true })}${props.map((p) => deps.suggHtml(q, p, open.indexOf(p) + 1, open.length)).join('')}${deps.resolvedHtml(q)}<span class="pins">${cs.length ? `<span class="pin" data-pin="${E(q.id)}" title="코멘트 ${cs.length}개 · 누르면 보기">${++pinNo}</span>` : ''}${warn ? `<span class="pin w" data-pin="${E(q.id)}" title="풀이 검사: ${E(checkConclusion(ck))}">!</span>` : ''}</span></div>`;
          })
          .join('') || '<p class="empty-note">문항이 없어요.</p>'
      }</div></div></div>
<div class="anskey"><b>정답표 · ${E(work.head || 'v0.0')}</b><table><tr>${qs.map((q) => `<th>${E(q.number)}</th>`).join('')}</tr><tr>${qs.map((q) => `<td data-ans="${E(q.id)}">${answerMark(q, '서술')}</td>`).join('')}</tr><tr>${qs.map((q) => `<td>${E(q.points)}</td>`).join('')}</tr></table><p class="note2">${E(deps.statsLine(s))}</p></div></div>`;
    disposePages = layoutCsat($('#t-sheet .csat-pages'), m);
    deps.placeSuggs();
  }

  // ── 점검 탭(결정 6 · 시안7 4번): 교과서 대조 · 수준 · 교육과정 · 두 모델 판정 · 종합 · 고친 점. PDF·한글 내보내기는 동결 뒤. ──
  function renderCheck() {
    const work = deps.work(),
      qs = X.orderedQuestions(work);
    if (!qs.length) {
      $('#t-check').innerHTML = '<div class="empty-note">아직 문항이 없어요.</div>';
      return;
    }
    const cnt = { 그대로: 0, 고치면: 0, '확인 필요': 0, none: 0, missing: 0 };
    const rows = qs
      .map((q) => {
        const ck = currentCheck(work, q),
          plan = work.plan.find((r) => r.qid === q.id);
        const ev = currentEvidence(q).filter(
          (e) => e.source && ['direct', 'conditional', 'derived'].includes(e.judgement)
        );
        const miss = missingDots(deps.paperHtml(q));
        if (miss) cnt.missing++;
        const tb = [
          ...new Set(
            ev.map((e) =>
              `${CHECK_KIND[evidenceSourceKind(e.source)] || e.source.kind || ''} ${e.source.title || ''}${e.source.page ? ` ${e.source.page}쪽` : ''}`.trim()
            )
          )
        ]
          .slice(0, 3)
          .join(', ');
        const A = ck?.runs?.[0],
          B = ck?.runs?.[1];
        const j = (r) =>
          r?.judge ||
          (r && Number.isInteger(r.answer)
            ? r.answer === (q.answer != null ? q.answer + 1 : null)
              ? '그대로'
              : '고치면'
            : '—');
        const lv = [A, B].map((r) => r?.level).filter(Boolean),
          cu = [A, B].map((r) => r?.curriculum).filter(Boolean),
          cuNote = [A, B].map((r) => r?.curriculumNote).find(Boolean) || '';
        const status = reviewStatus(q, ck, {
          missing:
            !!miss ||
            !ev.some(
              (e) => ['textbook', 'document'].includes(evidenceSourceKind(e.source)) && e.source.quote?.trim()
            ),
          conflict: currentEvidence(q).some((e) => ['conflict', 'refuted'].includes(e.judgement)),
          issue: !!explanationAnswerIssue(q) || !checkAnswerStructure(q).ok
        });
        const total = !ck && status === '확인 필요' ? '—' : status;
        if (total === '—') cnt.none++;
        else cnt[total]++;
        const fixed = work.versions.filter((v) => v.changed?.includes(q.id) && v.from).map((v) => v.label);
        const pend = (work.pendingEdits || []).filter((x) => x.qid === q.id).length;
        const cls = (t) => (t === '고치면' ? 'ck-fix' : 'ck-ok');
        return `<tr data-ckgo="${E(q.id)}"><td class="num">${E(q.number)}</td><td>${E(plan?.unit || q.unitSmall || '')}</td><td>${tb ? E(tb) : ''}${miss ? `<span class="ck-miss">${tb ? ' · ' : ''}근거 없는 칸 ${miss}</span>` : ''}</td><td>${lv.length ? E([...new Set(lv)].join('/') === '안' ? `${work.meta.grade?.value || '학년'} 안` : [...new Set(lv)].join(' / ')) : '—'}</td><td>${cu.length ? E(cuNote ? cuNote.slice(0, 90) : [...new Set(cu)].join(' / ')) : '—'}</td><td class="${cls(j(A))}">${E(j(A))}</td><td class="${cls(j(B))}">${E(j(B))}</td><td class="${cls(total)}">${E(total)}</td><td>${E(fixed.join(', '))}${pend ? `${fixed.length ? ' · ' : ''}판에 안 들어간 고침 ${pend}` : ''}</td></tr>`;
      })
      .join('');
    const lastV = work.checks.at(-1)?.version || work.head || 'v0.0';
    $('#t-check').innerHTML =
      `<div class="ckwrap"><div class="ckhead">기준: ① 교과서·학습지만으로 풀 수 있는가 ② ${E(work.meta.grade?.value || '학년')} 수준을 넘지 않는가 ③ 교육과정(성취기준 해설·적용 시 고려 사항)에 어긋나지 않는가 · 두 모델이 서로 안 보고 따로 판정 · 판 ${E(lastV)}</div>
<table class="ptable ckt"><tr><th class="num">번호</th><th>소단원</th><th>교과서 대조</th><th>수준</th><th>교육과정</th><th>모델 A</th><th>모델 B</th><th>종합</th><th>고친 점</th></tr>${rows}</table>
<div class="cksum">요약: ${qs.length}문항 중 그대로 ${cnt.그대로} · 고치면 ${cnt.고치면} · 확인 필요 ${cnt["확인 필요"]}${cnt.none ? ` · 아직 검사 전 ${cnt.none}` : ''} · 근거 없는 칸이 있는 문항 ${cnt.missing} · 줄을 누르면 그 문항 검토로</div></div>`;
  }

  // 「근거 없는 칸 N」 숫자를 누르면 그 문항의 점을 켜고 끈다(다음 render 때 반영).
  function toggleEvidence(id) {
    const evShow = evidenceSet();
    evShow.has(id) ? evShow.delete(id) : evShow.add(id);
  }

  return {
    renderPlan,
    drawHist,
    renderCompare,
    renderReview,
    renderSheet,
    renderCheck,
    toggleEvidence,
    evidenceShown: (id) => evidenceSet().has(id)
  };
}
