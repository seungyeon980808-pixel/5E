import * as X from '../model/examset.js';
import { CIRCLED } from '../model/draft-request.js';

export function createEditor({ state, $, $$, E, toast, nowIso, note, save, ptMark, render }) {
  // 「문항 검토」 종이의 칸을 두 번 누르면 그 칸이 편집 상자가 된다. 글은 그대로 치고, 수식은 exam 문항 카드와 같은 수식 입력기(누르면 그 수식만 원문 띠 + 작은 도우미).
  // 고친 칸은 「직접 고침」으로 잠겨 AI 안이 덮어쓰지 않고(결정 12), 판에는 다음 「판 올리기」 때 들어간다(결정 13).
  const EQV = '?v=1.7.0-four-session-integration'; // exam이 쓰는 것과 같은 모듈 주소(같은 인스턴스)
  let editing = null,
    eqF = null,
    eqI = null;
  const eqMods = async () => {
    eqF ||= import('../../../js/eq/eq-fields.js' + EQV);
    eqI ||= import('../../../js/eq/eq-input.js' + EQV);
    return [await eqF, await eqI];
  };
  function cellField(q, key, r, c) {
    if (key === 'ask')
      return {
        get: () => q.ask || '',
        set: (v) => {
          q.ask = v;
        },
        prefix: '',
        suffix: ptMark(q),
        lock: 'ask',
        label: '발문'
      };
    if (key.startsWith('block:')) {
      const b = q.blocks.find((x) => x.id === key.slice(6));
      if (!b) return null;
      if (b.kind === 'table') {
        if (r == null) return null;
        const cell = b.table?.cells?.[+r]?.[+c];
        if (!cell) return null;
        return {
          get: () => String(cell.value ?? ''),
          set: (v) => {
            cell.value = v;
          },
          prefix: '',
          suffix: '',
          lock: key + '|' + r + '|' + c,
          label: '표 칸'
        };
      }
      if (b.kind !== 'text') return null;
      return {
        get: () => b.text || '',
        set: (v) => {
          b.text = v;
        },
        prefix: '',
        suffix: '',
        lock: key,
        label: b.label || '자료 글'
      };
    }
    if (key.startsWith('line:')) {
      const id = key.slice(5);
      for (const b of q.blocks) {
        const l = (b.lines || []).find((x) => x.id === id);
        if (l)
          return {
            get: () => l.text || '',
            set: (v) => {
              l.text = v;
            },
            prefix: E(l.label) + (b.kind === 'bogi' ? '. ' : ' '),
            suffix: '',
            lock: key,
            label: '보기 ' + l.label
          };
      }
      return null;
    }
    if (key.startsWith('choice:')) {
      const i = q.choices.findIndex((x) => x.id === key.slice(7));
      if (i < 0) return null;
      return {
        get: () => q.choices[i].text || '',
        set: (v) => {
          q.choices[i].text = v;
        },
        prefix: CIRCLED[i] + ' ',
        suffix: '',
        lock: key,
        label: '선지 ' + CIRCLED[i]
      };
    }
    return null;
  }
  async function startEdit(el, { init = null, fromProposal = null } = {}) {
    const pane = el.closest('#t-review, #t-sheet');
    const attr = el.dataset.tcell ? 'data-tcell' : 'data-cell';
    const target = el.getAttribute(attr);
    if (editing) await finishEdit();
    // 직전 칸을 저장하면서 행 전체를 다시 그릴 수 있다.
    if (!el.isConnected && pane && target)
      el = pane.querySelector(`${el.localName}:not(.q)[${attr}="${CSS.escape(target)}"]`);
    if (!el?.isConnected || editing) return;
    const [qid, key, r, c] = (el.dataset.tcell || el.dataset.cell || '').split('|');
    const q = state.work.questions.find((x) => x.id === qid);
    if (!q || !key) return;
    const F = cellField(q, key, r, c);
    if (!F) return;
    $('#evpop').hidden = true;
    $$('.kq .pick').forEach((x) => x.classList.remove('pick'));
    const cs = getComputedStyle(el);
    const ta = document.createElement('textarea');
    ta.className = 'hx-ta';
    ta.value = init ?? F.get();
    Object.assign(ta.style, {
      fontFamily: cs.fontFamily,
      fontSize: cs.fontSize,
      lineHeight: cs.lineHeight,
      letterSpacing: cs.letterSpacing,
      color: cs.color,
      textAlign: el.tagName === 'TD' ? 'center' : 'justify'
    });
    const wrap = document.createElement('span');
    wrap.className = 'hx-edit';
    el.innerHTML = F.prefix ? `<span class="hx-pre">${F.prefix}</span>` : '';
    el.append(wrap);
    wrap.append(ta);
    if (F.suffix) el.insertAdjacentHTML('beforeend', F.suffix);
    el.classList.add('hx-editing');
    const entry = (editing = {
      owner: state.work,
      session: state.session,
      qid,
      key,
      r,
      c,
      el,
      ta,
      F,
      orig: F.get(),
      wrap,
      fromProposal
    });
    // 수식 입력기가 나타난 직후에도 저장 키와 초점 이동을 놓치지 않는다.
    wrap.addEventListener('keydown', (e) => {
      if (e.isComposing || !e.target.closest('.eq-ce, .hx-ta') || editing !== entry) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        finishEdit();
      } else if (e.key === 'Escape' && !wrap.querySelector('.eq-band')) {
        e.preventDefault();
        finishEdit();
      }
    });
    // 편집 상자 밖으로 초점이 나가면 끝(수식 도우미·큰 편집기를 쓰는 동안은 아님)
    wrap.addEventListener('focusout', () =>
      setTimeout(() => {
        if (editing?.wrap !== wrap) return;
        if (wrap.contains(document.activeElement) || document.querySelector('.eq-back')) return;
        finishEdit();
      }, 150)
    );
    const [m] = await eqMods();
    if (editing !== entry) return;
    m.attachMathFields(wrap, { selector: 'textarea.hx-ta' });
    let ce = null;
    for (let i = 0; i < 40 && !(ce = wrap.querySelector('.eq-ce')); i++)
      await new Promise((r) => setTimeout(r, 50));
    if (editing !== entry) return;
    if (!ce) {
      note('edit-fail', { key });
      editing = null;
      render();
      return;
    }
    ce.focus();
    const rg = document.createRange();
    rg.selectNodeContents(ce);
    rg.collapse(false);
    const sl = getSelection();
    sl.removeAllRanges();
    sl.addRange(rg);
    note('edit-start', { no: q.number, key: F.lock });
  }
  async function finishEdit() {
    const e = editing;
    if (!e) return;
    editing = null;
    const { owner, session: editor } = e;
    const [, mi] = await eqMods();
    const ce = e.wrap.querySelector('.eq-ce');
    let v = e.ta.value;
    if (ce) {
      // exam 입력기는 수식 띠를 닫을 때 뒤에 빈칸 하나를 넣는다(새 수식을 이어 칠 때 쓰려고). 원래 글에서 그 수식 바로 뒤에 빈칸이 없었으면 뺀다.
      // 수식은 차례로 맞춘다(고친 수식은 글이 달라져도 같은 자리): 원래 n번째 수식 뒤에 빈칸이 없었으면 n번째 칩 뒤 빈칸을 뺀다.
      const tight = [...e.orig.matchAll(/\$[^$\n]+\$(\s?)/g)].map((x) => !x[1]),
        chips = [...ce.querySelectorAll('.eq-chip')];
      if (chips.length === tight.length)
        chips.forEach((chip, i) => {
          const n = chip.nextSibling;
          if (tight[i] && n?.nodeType === 3 && n.data.startsWith(' ')) n.data = n.data.slice(1);
        });
      v = mi.htmlToMath(ce);
    }
    v = v.replace(/ /g, ' ');
    const q = owner.questions.find((x) => x.id === e.qid);
    // AI가 문항 객체를 교체했더라도 현재 칸에 교사의 수정을 반영한다.
    const field = q && cellField(q, e.key, e.r, e.c);
    if (!field) {
      if (state.work === owner) {
        toast('편집하던 칸을 찾지 못했어요.');
        render();
      }
      return;
    }
    if (v !== e.orig && e.fromProposal) {
      const p = owner.proposals.find((x) => x.id === e.fromProposal);
      if (p) {
        p.state = 'rejected';
        for (const cid of p.comments || [])
          if (owner.comments.some((c) => c.id === cid)) X.updateComment(owner, cid, { status: 'applied' });
        editor.resolved.set(p.id, { kind: 'edit', qid: q.id, summary: p.summary });
      }
    }
    if (v !== e.orig) {
      const prior = field.get();
      field.set(v);
      X.lockCell(q, e.F.lock);
      owner.pendingEdits = [
        ...(owner.pendingEdits || []),
        { qid: q.id, key: e.F.lock, label: e.F.label, prior, after: v, at: nowIso() }
      ];
      owner.dirty = true;
      save(owner);
      note('cell-edit', { no: q.number, key: e.F.lock });
      if (state.work === owner)
        toast(`${q.number}번 ${e.F.label}을 고쳤어요 · 직접 고친 칸은 AI가 덮어쓰지 않아요`);
    }
    if (state.work === owner) render();
  }
  return {
    cellField,
    startEdit,
    finishEdit,
    get editing() {
      return editing;
    }
  };
}
