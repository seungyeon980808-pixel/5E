// 12-14 개편안(5E-개편비교 「exam」): exam 첫 화면 = 출제 하네스 대화(프로젝트) 세션 목록.
// 위 줄 [출제 세션 · 모든 문항 · 시험지 · 가져오기 ▾] — 「모든 문항」·「시험지」·가져오기(엑셀·.5e)는 기존 화면·기능을 그대로 부른다.
// 세션은 하네스가 IndexedDB('5e-harness' · files · 'list')에 저장한 줄을 읽기만 한다. 「이어하기」는 본창(5E)을 거쳐 하네스가 그 대화를 연다.

const E = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 하네스 app.js STAGE와 같은 이름(대화 단계).
export const SESSION_STAGE = { design: '설계 중', draft: '쓰는 중', review: '검토 중', typeset: '조판 중', final: '확정' };
const SIDE_KEY = '5e.harness.side';

const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
// 「오늘 수정」 · 「어제 수정」 · 「12월 3일 수정」(해가 다르면 「2025. 12. 3. 수정」).
export function editedLabel(iso, now = new Date()) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const gap = Math.round((dayStart(now) - dayStart(d)) / 86400000);
  if (gap <= 0) return '오늘 수정';
  if (gap === 1) return '어제 수정';
  if (d.getFullYear() !== now.getFullYear()) return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. 수정`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일 수정`;
}

// 하네스 목록 줄 → 세션 줄. 빈 새 대화와 보관한 대화는 빼고, 고정한 대화를 먼저, 그다음 최근 고친 순.
export function sessionRows(list, meta = {}) {
  return (Array.isArray(list) ? list : [])
    .filter(r => r && typeof r.id === 'string' && !r.empty && !meta[r.id]?.archived)
    .map(r => ({ id: r.id, title: String(r.title || '새 시험지'), at: r.at || '', n: Number(r.n) || 0,
      stage: SESSION_STAGE[r.stage] || '', head: r.head || '', pinned: !!meta[r.id]?.pinned }))
    .sort((a, b) => (b.pinned - a.pinned) || String(b.at).localeCompare(String(a.at)));
}

export function matchSession(row, query) {
  const q = String(query || '').trim().toLowerCase();
  return !q || [row.title, row.stage, row.head].join(' ').toLowerCase().includes(q);
}

function sideMeta() {
  try { return JSON.parse(localStorage.getItem(SIDE_KEY) || '{}') || {}; } catch { return {}; }
}

// 읽기 전용. 하네스와 같은 판(1)·같은 칸(files)으로 열어, 아직 DB가 없을 때 빈 DB를 만들어 하네스 첫 실행을 막지 않게 한다.
export function readHarnessList(idb = globalThis.indexedDB) {
  return new Promise(resolve => {
    if (!idb) { resolve([]); return; }
    let request;
    try { request = idb.open('5e-harness', 1); } catch { resolve([]); return; }
    request.onupgradeneeded = () => { try { request.result.createObjectStore('files'); } catch {} };
    request.onerror = () => resolve([]);
    request.onblocked = () => resolve([]);
    request.onsuccess = () => {
      const db = request.result;
      const done = v => { try { db.close(); } catch {} resolve(v); };
      try {
        const get = db.transaction('files').objectStore('files').get('list');
        get.onsuccess = () => done(Array.isArray(get.result) ? get.result : []);
        get.onerror = () => done([]);
      } catch { done([]); }
    };
  });
}

export async function loadSessions() {
  return sessionRows(await readHarnessList(), sideMeta());
}

// 5E 안에서만: 본창의 하네스가 그 대화를 열고 exam 칸을 닫는다.
export function openHarnessSession(id, win = window) {
  try {
    if (win.parent !== win && typeof win.parent.fiveEHarnessOpenSession === 'function') return !!win.parent.fiveEHarnessOpenSession(id);
  } catch {}
  return false;
}

const SEARCH_ICO = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/></svg>';
const CHEV = '<svg class="ico sv-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const TAB_VIEWS = ['sessions', 'library', 'exams'];

export function tabsHtml(viewName) {
  const tab = (name, label) => `<button type="button" class="sv-tab" data-sv-tab="${name}" aria-pressed="${viewName === name}">${label}</button>`;
  return `${tab('sessions', '출제 세션')}${tab('library', '모든 문항')}${tab('exams', '시험지')}
    <span class="sv-import"><button type="button" class="sv-tab" data-sv-import aria-haspopup="menu" aria-expanded="false">가져오기${CHEV}</button>
      <span class="top-menu sv-menu" role="menu" hidden>
        <button type="button" role="menuitem" data-sv-imp="file" title="5E 문항 시트(.xlsx)·5E 프로젝트(.5e)·옛 .exampool 파일을 확인한 뒤 들여옵니다">파일 불러오기<small>엑셀 · .5e</small></button>
        <button type="button" role="menuitem" data-sv-imp="template" title="예시 문항 1개가 든 빈 5E 문항 시트를 받습니다">엑셀 양식 받기</button>
      </span></span>`;
}

export function sessionsHtml(rows, { query = '', loading = false, now = new Date() } = {}) {
  const list = rows.filter(r => matchSession(r, query));
  const items = list.map(r => `<li class="sv-row" data-sv-session="${E(r.id)}">
      <div class="sv-main"><b class="sv-title" title="${E(r.title)}${r.head ? ' · ' + E(r.head) : ''}">${E(r.title)}</b>
        <span class="sv-meta">${[editedLabel(r.at, now), `문항 ${r.n}개`, r.stage].filter(Boolean).map(x => `<span>${E(x)}</span>`).join('')}${r.pinned ? '<span class="sv-pin">고정</span>' : ''}</span></div>
      <button type="button" class="sv-resume" data-sv-resume="${E(r.id)}" title="출제 대화에서 이 세션을 이어서 엽니다">이어하기</button></li>`).join('');
  const empty = loading ? '<p class="sv-empty">세션을 읽는 중…</p>'
    : rows.length ? '<p class="sv-empty">찾는 세션이 없습니다.</p>'
      : '<p class="sv-empty">아직 출제 대화가 없습니다. 출제 대화에서 시험지를 만들기 시작하면 여기에 쌓입니다.</p>';
  return `<div class="sv-head"><h1>출제 세션</h1><p>${rows.length.toLocaleString()}개${query && list.length !== rows.length ? ` · 찾은 것 ${list.length}` : ''}</p>
      <label class="sv-search">${SEARCH_ICO}<input id="sv-query" type="search" value="${E(query)}" placeholder="세션 찾기" aria-label="세션 찾기"></label></div>
    ${list.length ? `<ul class="sv-list">${items}</ul>` : empty}`;
}

// api: { show(name, extra), libraryAll(), importFile(), excelTemplate(), status(msg, err) }
export function installSessionView({ nav, pane, api }) {
  const state = { rows: [], query: '', loading: true, seq: 0 };
  const tabs = document.createElement('nav');
  tabs.id = 'ex-tabs'; tabs.className = 'sv-tabs'; tabs.setAttribute('aria-label', '출제 세션 · 문항 · 시험지');
  tabs.hidden = true;
  nav.after(tabs);
  const closeMenu = () => {
    const m = tabs.querySelector('.sv-menu'); if (!m || m.hidden) return;
    m.hidden = true; tabs.querySelector('[data-sv-import]')?.setAttribute('aria-expanded', 'false');
  };
  const paint = () => {
    const had = document.activeElement?.id === 'sv-query', at = had ? document.activeElement.selectionStart : null;
    pane.innerHTML = sessionsHtml(state.rows, state);
    if (had) { const i = pane.querySelector('#sv-query'); i.focus(); if (at != null) i.setSelectionRange(at, at); }
  };
  async function refresh() {
    const seq = ++state.seq;
    const rows = await loadSessions().catch(() => []);
    if (seq !== state.seq) return rows;
    state.rows = rows; state.loading = false;
    if (!pane.hidden) paint();
    return rows;
  }
  tabs.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.svTab) { closeMenu(); if (t.dataset.svTab === 'library') api.libraryAll(); else api.show(t.dataset.svTab); return; }
    if (t.hasAttribute('data-sv-import')) {
      const m = tabs.querySelector('.sv-menu'), open = m.hidden; m.hidden = !open; t.setAttribute('aria-expanded', String(open));
      if (open) m.querySelector('button')?.focus(); return;
    }
    if (t.dataset.svImp) { closeMenu(); if (t.dataset.svImp === 'file') api.importFile(); else api.excelTemplate(); }
  });
  document.addEventListener('click', e => { if (!e.target.closest?.('.sv-import')) closeMenu(); });
  tabs.addEventListener('keydown', e => { if (e.key === 'Escape') { closeMenu(); tabs.querySelector('[data-sv-import]')?.focus(); } });
  pane.addEventListener('input', e => { if (e.target.id !== 'sv-query') return; state.query = e.target.value; paint(); });
  pane.addEventListener('click', e => {
    const b = e.target.closest('[data-sv-resume]'); if (!b) return;
    const row = state.rows.find(r => r.id === b.dataset.svResume);
    if (openHarnessSession(b.dataset.svResume)) api.status(`출제 대화 「${row?.title || '세션'}」을(를) 이어서 엽니다.`);
    else api.status('출제 대화를 열지 못했습니다 · 5E 안에서 출제 하네스를 켠 상태에서 이어할 수 있습니다.', true);
  });
  pane.addEventListener('dblclick', e => { const r = e.target.closest('[data-sv-session]'); if (r && !e.target.closest('button,input')) r.querySelector('[data-sv-resume]')?.click(); });
  addEventListener('focus', () => { if (!pane.hidden) void refresh(); });
  return {
    refresh,
    rows: () => state.rows,
    // 매 renderView: 위 줄은 목록 화면(세션·문항·시험지)에서만 보인다.
    render(view) {
      const name = view.name, on = TAB_VIEWS.includes(name);
      tabs.hidden = !on;
      if (on) {
        const html = tabsHtml(name);
        if (tabs._html !== html) { tabs.innerHTML = html; tabs._html = html; }
      }
      if (name === 'sessions') { paint(); void refresh(); }
    },
  };
}
