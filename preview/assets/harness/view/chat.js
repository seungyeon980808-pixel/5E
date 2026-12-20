// 대화 화면 그리기 — app.js에서 떼어 낸 view (동작 보존 분리)
// 바뀔 수 있는 값(work·sub·session·workspaceTabs·reviewUI)은 deps의 getter로 매번 읽는다.
// 함수형 도우미(E·$·decHtml 등)는 호이스팅되는 함수라 그대로 넘긴다.

import { STATUS_LABEL as ST, STATUS_CLASS as SC } from './comment-status.js';
export { ST, SC };
const RE_QREF = /(?:@|^|\s)(\d{1,2})번/g;

/**
 * deps:
 *  getter  — work(), sub(), session(), workspaceTabs(), reviewUI()
 *  함수    — E, $, eulReul, statsLine, decHtml, artHtml, askHtml, pickHtml, renderPromptBox
 *  선택(시험용) — queryAll(sel), matchMedia(q), raf(fn), cancelRaf(id), now()
 */
export function createChatView(deps) {
  const { E, $, eulReul, statsLine, decHtml, artHtml, askHtml, pickHtml, renderPromptBox } = deps;
  const work = () => deps.work(),
    sub = () => deps.sub(),
    session = () => deps.session();
  const queryAll = deps.queryAll || ((s) => document.querySelectorAll(s));
  const mm = deps.matchMedia || ((q) => matchMedia(q));
  const raf = deps.raf || ((f) => requestAnimationFrame(f));
  const cancelRaf = deps.cancelRaf || ((id) => cancelAnimationFrame(id));
  const now = deps.now || (() => performance.now());
  const createEl = deps.createEl || ((t) => document.createElement(t));

  function basisHtml(m) {
    if (!m.basis && !m.checkedSources?.length) return '';
    const evidence = m.checkedSources?.length
      ? '<div>조회한 자료 · ' + E(m.checkedSources.join(' · ')) + '</div>'
      : '';
    return (
      '<details class="hx-rationale"><summary>선택 근거와 참고 자료</summary>' +
      evidence +
      (m.basis ? session()?.mdHtml(m.basis) : '') +
      '</details>'
    );
  }
  // ── 대화 왼쪽 눈금: 메시지에서 문항 번호(@N번, N번)를 감지해 왼쪽 마커로 보여 준다 ──
  function msgQuestionRefs(m) {
    const w = work();
    if (!m.text || !w?.questions.length) return [];
    const nums = new Set();
    for (const mt of String(m.text).matchAll(RE_QREF)) {
      const n = Number(mt[1]);
      if (w.questions.some((q) => q.number === n)) nums.add(n);
    }
    return [...nums];
  }
  function rulerHtml(m) {
    const refs = msgQuestionRefs(m);
    if (!refs.length) return '';
    return `<span class="hx-ruler">${refs.map((n) => `<span class="hx-ruler-mark" data-ruler-q="${n}" title="${n}번 문항으로 이동">${n}</span>`).join('')}</span>`;
  }
  function ledgerHtml() {
    const w = work();
    const list = w.comments.filter((c) => c.status !== 'dropped').slice(-20);
    if (!list.length) return '';
    return `<div class="ledger"><div class="lh">코멘트 대장 · ${E(w.head || 'v0.0')}</div>${list.map((c) => `<div class="lr"><span class="ln">${E(w.questions.find((q) => q.id === c.qid)?.number || '전체')}번</span><span>${E(c.gist || c.text).slice(0, 80)}</span><span class="cst ${SC[c.status]}">${ST[c.status]}</span></div>`).join('')}</div>`;
  }

  // 카드가 나타나는 움직임은 처음 한 번만(대화는 자주 다시 그려져서, 매번 움직이면 깜빡여 보인다)
  const shownCards = new WeakSet();
  // 되돌리기 단추는 이 묶음의 장부(메모리)가 있고 그 뒤 바뀐 것이 없을 때만. 앱을 다시 열면 장부가 없어 단추를 그리지 않는다.
  const undoable = (u) => !u.stale && !!session().agentTurns.get(u.id)?.undo;
  // 판 기록 안내는 참일 때만: 이 차례 전에 있던 판이 사본째 남아 있으면 그 판으로 돌아갈 수 있다(그 뒤 고친 것도 함께 돌아감).
  const undoHint = (u) => {
    const v = u.head && work().versions.find((x) => x.label === u.head);
    return v && v.snapshot && !v.missing
      ? `<small class="hx-bh">판 기록에서 ${E(u.head)} 판으로 돌아갈 수 있어요(그 뒤 고친 것도 함께)</small>`
      : '';
  };
  function undoHtml(m, i) {
    let h = '';
    const u = m.undo;
    const nu = shownCards.has(m) ? '' : ' hx-in';
    if (u || m.proposed) shownCards.add(m);
    if (u) {
      const where = (u.cells || []).join(' · ');
      h += u.undone
        ? `<div class="hx-batch undone${nu}"><span class="bi"><svg class="i s"><use href="#i-undo"/></svg></span><span class="bt"><b>되돌렸어요</b><span>· ${E(where)}${where ? eulReul(where) + ' 처음대로' : ''}</span></span></div>`
        : `<div class="hx-batch${nu}${undoable(u) ? '' : ' gone'}"><span class="bi"><svg class="i s"><use href="#i-bolt"/></svg></span><span class="bt"><b>이번에 고친 것 ${(u.cells || []).length}칸</b><span>· ${E(where)}</span>${undoable(u) ? '' : undoHint(u)}</span>${undoable(u) ? `<button class="btn hx-undob" data-undo="${E(u.id)}"><svg class="i s"><use href="#i-undo"/></svg>되돌리기</button>` : ''}</div>`;
    }
    const pr = m.proposed;
    if (pr?.n)
      h += `<button class="hx-pnote${nu}" data-arttab="sheet"><svg class="i s"><use href="#i-${pr.locked ? 'lock' : 'hand'}"/></svg><span>${u ? '' : '고친 것 없음 · '}${pr.locked ? `잠긴 칸 제안 ${pr.n}개가` : `제안 ${pr.n}개가`} 시험지에 있어요</span></button>`;
    return h;
  }
  function logsHtml(m, i) {
    const s = session();
    return (m.logs || [])
      .map((l, j) =>
        l.kind === 'steps'
          ? `<div class="hx-steps hx-folded"><button class="alog hx-stsum" data-log="${i}-${j}"><svg class="i xs chev"><use href="#i-right"/></svg>${E(l.title)}</button><div class="actlog hx-stfold" data-logp="${i}-${j}" hidden>${(l.steps || []).map((st) => s.stlHtml(st)).join('')}</div></div>${(l.late || []).map(s.lateHtml).join('')}`
          : `<button class="alog" data-log="${i}-${j}"><span class="dot"></span>${E(l.title)}${l.steps?.length ? '<svg class="i s"><use href="#i-right"/></svg>' : ''}</button>${l.steps?.length ? `<div class="actlog" data-logp="${i}-${j}" hidden>${l.steps.map((x) => `<div>${E(x)}</div>`).join('')}</div>` : ''}`
      )
      .join('');
  }

  // 11-27: AI 답을 한 번에 붙이지 않고 주르륵(받은 글을 화면에서 흘려 보임 · 긴 답도 2.2초 안에). 다시 그려도 이어서 흐른다.
  // 흐름 시각(streamAt)과 애니메이션 번호는 세션마다 따로 — 호출 때 현재 세션의 것을 쓴다(streamAt을 넘기면 그 세션 것).
  const rafs = new WeakMap();
  function runStream(list, streamAt = session()?.streamAt) {
    if (!streamAt) return;
    cancelRaf(rafs.get(streamAt) || 0);
    const els = [...queryAll('#thread .msg.a[data-st]')];
    if (!els.length) return;
    const reduce = mm('(prefers-reduced-motion: reduce)').matches;
    const tick = () => {
      if (els[0].isConnected === false) return;
      let live = false;
      const sc = $('#scroll'),
        atBottom = !sc.dataset.reading && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80;
      for (const el of els) {
        const m = list[+el.dataset.st],
          t0 = m && streamAt.get(m);
        const paras = [...el.querySelectorAll(':scope>p.tx')];
        const texts = String(m?.text || '').split(/\n+/),
          full = texts.join('').length,
          dur = Math.max(300, Math.min(2200, full * 14));
        const k = t0 == null || reduce ? full : Math.floor(((now() - t0) / dur) * full);
        if (k >= full) {
          if (m) streamAt.delete(m);
          el.classList.remove('streaming');
          el.removeAttribute('data-st');
          paras.forEach((p, j) => {
            p.textContent = texts[j] ?? '';
            p.hidden = false;
          });
          continue;
        }
        live = true;
        let left = k,
          last = null;
        paras.forEach((p, j) => {
          const t = texts[j] ?? '',
            n = Math.max(0, Math.min(t.length, left));
          left -= t.length;
          p.textContent = t.slice(0, n);
          p.hidden = n === 0 && j > 0;
          if (n > 0 || j === 0) last = p;
        });
        if (last) {
          const c = createEl('span');
          c.className = 'scar';
          last.append(c);
        }
      }
      if (atBottom) sc.scrollTop = 1e7;
      if (live) rafs.set(streamAt, raf(tick));
    };
    tick();
  }

  // 같은 대화의 표시 내용이 그대로면 메시지 DOM과 선택 영역을 유지한다.
  let renderedThread = null,
    renderedHtml = null;
  const userHtml = (m, i) =>
    `<div class="msg u">${rulerHtml(m)}${m.attachments?.length ? `<div class="u-imgs">${m.attachments.map((a, j) => `<img class="u-thumb" src="${E(a.data)}" alt="${E(a.name)}" data-uimg="${i}:${j}">`).join('')}</div>` : ''}${m.text ? `<p>${E(m.text)}</p>` : ''}</div>`;
  const ruleCardsHtml = (m, i) =>
    (m.ruleCards || [])
      .filter((r) => !r.done)
      .map(
        (r) =>
          `<div class="rulec" data-rule="${E(r.id)}" data-msg="${i}"><svg class="i s"><use href="#i-book"/></svg> 이걸 규칙으로 저장할까요? <b>「${E(r.text)}」</b><span class="sp"></span><button class="btn sm" data-layer="global">전체</button><button class="btn sm" data-layer="subject">과목</button><button class="btn sm" data-layer="exam">이 시험지</button><button class="btn sm gh" data-layer="no">아니요</button></div>`
      )
      .join('');
  const aiHtml = (m, i) => {
    const s = session();
    return `<div class="msg a${m.error ? ' err' : ''}${s?.streamAt.has(m) ? ' streaming' : ''}"${s?.streamAt.has(m) ? ` data-st="${i}"` : ''}>${rulerHtml(m)}${logsHtml(m, i)}${m.agent ? s?.mdHtml(m.text) : s?.plainHtml(m.text)}${basisHtml(m)}${deps.workspaceTabs().proposalHtml(m)}${undoHtml(m, i)}${m.img ? `<img class="himg" src="${E(m.img)}" data-himg="${i}" alt="그린 그림" title="두 번 눌러 오른쪽에서 편집">` : ''}${decHtml(m)}${artHtml(m)}${askHtml(m, i)}${m.stats ? `<p class="note2">${E(statsLine(m.stats))}</p>` : ''}${m.ledger ? ledgerHtml() : ''}${m.pick ? pickHtml(m) : ''}${ruleCardsHtml(m, i)}${m.model && !m.agent ? `<p class="note2">${E(m.model)}${m.ms ? ` · ${Math.round(m.ms / 1000)}초` : ''}</p>` : ''}</div>`;
  };
  function renderThread() {
    const w = work(),
      b = sub(),
      s = session();
    const list = b ? s?.subThread(b) : w.chat;
    const sc = $('#scroll'),
      threadId = w.projectId + ':' + (b || '');
    if (sc.dataset.threadId !== threadId) {
      sc.dataset.threadId = threadId;
      delete sc.dataset.reading;
    }
    const top = sc.dataset.reading ? sc.scrollTop : 1e7;
    const html = list.map((m, i) => (m.role === 'me' ? userHtml(m, i) : aiHtml(m, i))).join('');
    const thread = $('#thread');
    if (renderedThread !== list || renderedHtml !== html) {
      thread.innerHTML = html;
      renderedThread = list;
      renderedHtml = html;
    }
    for (const el of s?.acts || []) {
      if ((el.threadTarget ?? null) !== (b ?? null)) {
        if (el.parentNode === thread) el.remove();
        continue;
      }
      if (el.parentNode !== thread) thread.append(el);
    }
    deps.reviewUI().update();
    sc.scrollTop = top;
    s?.runStream(list);
    renderPromptBox();
  }

  return {
    renderThread,
    runStream,
    basisHtml,
    msgQuestionRefs,
    rulerHtml,
    ledgerHtml,
    undoHtml,
    logsHtml,
    ST,
    SC
  };
}
