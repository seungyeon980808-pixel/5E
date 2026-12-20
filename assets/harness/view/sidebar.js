import { sideMeta, setSideMeta } from '../project-store.js';

export function installSidebar({
  state,
  $,
  E,
  toast,
  toastAct,
  note,
  projects,
  STAGE,
  render,
  newWork,
  showView,
  closeAll,
  openMenu
}) {
  let archOpen = false,
    sideRen = null,
    smId = null;
  function renderSide(list) {
    state.sideList = list || [];
    const box = $('#examList');
    if (!box || sideRen) return;
    const rows = state.sideList.filter(
      (x) => !x.empty || (state.work && x.id === state.work.projectId && state.view === 'work')
    );
    const meta = sideMeta(),
      cur = state.work && state.view === 'work' ? state.work.projectId : null;
    const row = (x) => {
      const on = x.id === cur;
      const subs =
        on && x.subs?.length
          ? `<div class="xsubs">${x.subs.map((r) => `<button class="xsub${state.sub === r.qid ? ' on' : ''}" data-opensub="${E(r.qid)}">${E(r.no)}번 문항 대화</button>`).join('')}</div>`
          : '';
      return `<div class="xrow" data-xid="${E(x.id)}"><button class="exam${on ? ' on' : ''}" data-open="${E(x.id)}">${E(x.title)}<small>${E(x.head || 'v0.0')} · ${E(STAGE[x.stage] || '')}</small></button><button class="xmore" data-sidemore="${E(x.id)}" aria-label="대화 메뉴" title="대화 메뉴 — 고정·이름 변경·복제·보관·삭제"><svg class="i s"><use href="#i-more"/></svg></button></div>${subs}`;
    };
    const pin = rows.filter((x) => meta[x.id]?.pinned && !meta[x.id]?.archived),
      arc = rows.filter((x) => meta[x.id]?.archived),
      rest = rows.filter((x) => !meta[x.id]?.pinned && !meta[x.id]?.archived);
    // 12-12 사용자: 「이번 학기·지난 학기」 묶음은 뺌 — 옆줄 「대화」 머리 아래 최근 것부터 한 목록. 고정한 것은 맨 위 「고정」 머리 아래, 보관한 것은 맨 아래 접힘.
    box.innerHTML =
      (pin.length ? `<div class="grp">고정</div>${pin.map(row).join('')}<div class="xsep"></div>` : '') +
      (rest.slice(0, 30).map(row).join('') || (pin.length ? '' : '<div class="side-empty">아직 없어요</div>')) +
      (arc.length
        ? `<button class="xarch${archOpen ? ' open' : ''}" data-sidearch aria-expanded="${archOpen}"><svg class="i s"><use href="#i-chev"/></svg>보관함 (${arc.length})</button>${archOpen ? arc.map(row).join('') : ''}`
        : '');
  }
  const canWindow = () => !window.parent.fiveEDesktop; // 설치판은 새 창을 막아 둔다(desktop/main.cjs 창 열기 규칙) — 웹에서만.
  function openSideMenu(id, anchor) {
    smId = id;
    const m = sideMeta()[id] || {},
      M = $('#sideMenu');
    M.querySelector('[data-sm="pin"] [data-smt]').textContent = m.pinned ? '고정 풀기' : '고정';
    M.querySelector('[data-sm="arch"] [data-smt]').textContent = m.archived ? '보관 풀기' : '보관';
    const d = M.querySelector('[data-sm="del"]');
    delete d.dataset.confirm;
    d.querySelector('[data-smt]').textContent = '삭제';
    M.querySelector('[data-sm="window"]').hidden = !canWindow();
    openMenu('#sideMenu', anchor);
    $(`#examList .xrow[data-xid="${CSS.escape(id)}"]`)?.classList.add('menu-on');
    M.focus();
    note('side-menu');
  }
  function renameRow(id) {
    let r = $(`#examList .xrow[data-xid="${CSS.escape(id)}"]`);
    if (!r && sideMeta()[id]?.archived) {
      archOpen = true;
      renderSide(state.sideList);
      r = $(`#examList .xrow[data-xid="${CSS.escape(id)}"]`);
    }
    if (!r) return;
    const x = state.sideList.find((y) => y.id === id),
      b = r.querySelector('.exam'),
      inp = document.createElement('input');
    inp.className = 'xren';
    inp.value = x?.title || '';
    inp.setAttribute('aria-label', '대화 이름');
    b.hidden = true;
    r.classList.add('ren');
    r.prepend(inp);
    sideRen = id;
    inp.focus();
    inp.select();
    let fin = false;
    const done = (ok) => {
      if (fin) return;
      fin = true;
      const v = inp.value.trim();
      sideRen = null;
      inp.remove();
      b.hidden = false;
      r.classList.remove('ren');
      if (ok && v && v !== x?.title) void projects.serialize(() => renameExam(id, v));
      else renderSide(state.sideList);
    };
    inp.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        done(true);
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        done(false);
      }
    });
    inp.addEventListener('blur', () => done(true));
  }
  // 이름 바꾸기: 지금 연 시험지면 위 이름 칸 바꾸기와 같은 길(work.meta.title → save), 아니면 저장된 시험지를 고쳐 다시 넣는다.
  async function renameExam(id, v) {
    if (state.work && state.work.projectId === id) {
      const r = state.sideList.find((x) => x.id === id);
      if (r) r.title = v;
      state.work.meta.title = v;
      state.work.meta.titleAuto = false;
      projects.save(state.work, { titleOnly: true });
      render();
      renderSide(state.sideList);
      note('rename', { side: true });
      return;
    }
    const list = await projects.rename(id, v);
    if (!list) return;
    renderSide(list);
    note('rename', { side: true });
  }
  async function dupExam(id) {
    const result = await projects.duplicate(id);
    if (!result) return;
    renderSide(result.list);
    toast(`복제했어요 · 「${result.title}」 · 원래 대화는 그대로예요`);
    note('duplicate', { side: true });
  }
  async function delExam(id) {
    const removed = await projects.remove(id);
    if (!removed) return;
    if (state.work && state.work.projectId === id) {
      newWork();
      showView('home');
    } else renderSide(removed.list);
    note('side-delete');
    toastAct(`「${removed.row.title}」을 삭제했어요`, '되돌리기', () =>
      projects.serialize(async () => {
        renderSide(await projects.restore(removed));
        toast('되돌렸어요');
        note('side-undelete');
      })
    );
  }
  function openInWindow(id) {
    try {
      const u = new URL(window.parent.location.href);
      u.searchParams.set('harness', '1');
      u.searchParams.set('hxopen', id);
      window.parent.open(u.href, '_blank', 'noopener');
      note('side-window');
    } catch (e) {
      toast('새 창을 열지 못했어요: ' + e.message);
    }
  }
  async function runSide(act) {
    const id = smId,
      M = $('#sideMenu');
    if (!id || !act) return;
    if (act === 'del') {
      const d = M.querySelector('[data-sm="del"]');
      if (!d.dataset.confirm) {
        d.dataset.confirm = '1';
        d.querySelector('[data-smt]').textContent = '한 번 더 누르면 삭제';
        d.focus();
        return;
      }
    }
    closeAll();
    if (act === 'pin' || act === 'arch') {
      await projects.serialize(async () => {
        const pin = act === 'pin',
          key = pin ? 'pinned' : 'archived',
          on = !sideMeta()[id]?.[key];
        if (on) setSideMeta(id, { pinned: pin ? Date.now() : 0, archived: pin ? 0 : Date.now() });
        const list = on ? state.sideList : await projects.reveal(id);
        if (!list) return;
        renderSide(list);
        if (!pin) toast(on ? '보관했어요 · 목록 맨 아래 「보관함」에서 꺼낼 수 있어요' : '보관함에서 꺼냈어요');
        note(pin ? 'side-pin' : 'side-archive', { on });
      });
      return;
    }
    if (act === 'rename') {
      renameRow(id);
      return;
    }
    if (act === 'dup') {
      await projects.serialize(() => dupExam(id));
      return;
    }
    if (act === 'window') {
      openInWindow(id);
      return;
    }
    if (act === 'del') {
      await projects.flushId(id);
      await projects.serialize(() => delExam(id));
    }
  }
  // 메뉴가 열린 동안: ↑↓로 옮기고 Enter로 실행, Esc로 닫기, 오른쪽 글자(P·R·F·A — 한글 자판이어도 같은 자리)로 바로 실행.
  document.addEventListener(
    'keydown',
    (e) => {
      const M = $('#sideMenu');
      if (!M || M.hidden || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      const items = [...M.querySelectorAll('.mi')].filter((b) => !b.hidden),
        i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        items[e.key === 'ArrowDown' ? (i + 1) % items.length : i <= 0 ? items.length - 1 : i - 1].focus();
        return;
      }
      if (e.key === 'Enter') {
        if (i >= 0) {
          e.preventDefault();
          e.stopPropagation();
          void runSide(items[i].dataset.sm);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeAll();
        return;
      }
      const hit = !e.shiftKey && items.find((b) => b.dataset.smk === e.code);
      if (hit) {
        e.preventDefault();
        e.stopPropagation();
        void runSide(hit.dataset.sm);
      }
    },
    true
  );
  document.addEventListener('contextmenu', (e) => {
    const r = e.target.closest?.('#examList .xrow');
    if (!r || r.classList.contains('ren')) return;
    e.preventDefault();
    const x = e.clientX,
      y = e.clientY;
    openSideMenu(r.dataset.xid, { getBoundingClientRect: () => ({ left: x, right: x, top: y, bottom: y }) });
  });
  return {
    renderSide,
    openSideMenu,
    renameRow,
    runSide,
    get smId() {
      return smId;
    },
    toggleArchive() {
      archOpen = !archOpen;
      renderSide(state.sideList);
    }
  };
}
