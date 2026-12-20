import { escapeHtml } from "./html-escape.js?v=1.7.0-four-session-integration";
/* ===== PAGES (다중 아트보드 — 하단 탭 + 스왑 방식 전환) =====
 *
 * 설계 핵심(FEATURE_PROPOSALS "다중 아트보드"): 기존 수십 모듈이 참조하는
 * s.objects / s.guides / s.layers / s.artboard 구조는 절대 바꾸지 않는다.
 * 활성 페이지만 그 4필드를 top-level에 두고, 전체 페이지 기록은 s.pages[]에
 * 보관한다. 페이지 전환 = "현재 4필드를 활성 page에 써넣고(writeBack) 대상
 * page의 4필드를 top-level로 꺼내오는" 스왑. 그래서 render/pick/transform/snap
 * 등은 무수정으로 동작한다.
 *
 * page 기록: { id, name, objects, guides, layers, artboard }.
 * (meta 필드는 하위호환을 위해 로드/저장 시 보존만 하고 UI에는 노출하지 않는다.)
 */

import { showPrompt, showConfirm } from "./ui-dialogs.js?v=1.7.0-four-session-integration";
import { rebuildGroups } from "./transform.js?v=1.7.0-four-session-integration";
import { savePageRuntime, restorePageRuntime } from "./page-history.js?v=1.7.0-four-session-integration";
import { registerEscapeLayer } from "./escape-layers.js?v=1.7.0-four-session-integration";

let _seq = 0;
function newPageId() {
  return `page_${Date.now().toString(36)}_${++_seq}`;
}

// 새 페이지의 기본 레이어(state.js 초기값과 동일 구조). 페이지마다 독립 레이어를 갖는다.
function defaultLayers() {
  return [
    { id: 1, name: "레이어 1", visible: true },
    { id: 2, name: "레이어 2", visible: true },
    { id: 3, name: "레이어 3", visible: true },
  ];
}

function findPage(s, id) {
  return (s.pages || []).find((p) => p.id === id) || null;
}

// 현재 top-level 4필드를 활성 page 기록에 반영한다(전환·저장·일괄내보내기 전에 호출).
// 다른 모듈이 s.objects 등을 재할당(filter/undo)하므로 참조가 갈라진다 → 명시적 write-back.
function writeBackActive(s) {
  const p = findPage(s, s.activePageId);
  if (!p) return;
  p.objects = s.objects;
  p.guides = s.guides;
  p.layers = s.layers;
  p.artboard = s.artboard;
}

// 외부(project-io serialize, export-dialog 일괄내보내기)에서 활성 페이지 동기화가
// 필요할 때 쓰는 공개 헬퍼. state.update로 감싸 구독자에게 알린다.
export function commitActivePage(state) {
  state.update((s) => writeBackActive(s));
}

/* ----- initPages: 최초 1개 페이지로 감싸고 탭 바를 마운트 ----- */
export function initPages(state) {
  state.update((s) => {
    if (!Array.isArray(s.pages) || s.pages.length === 0) {
      const id = newPageId();
      s.pages = [{
        id,
        name: "페이지 1",
        meta: { number: "", points: "" },
        objects: s.objects,
        guides: s.guides,
        layers: s.layers,
        artboard: s.artboard,
      }];
      s.activePageId = id;
    } else if (!findPage(s, s.activePageId)) {
      s.activePageId = s.pages[0].id;
    }
  });

  buildBar(state);
  buildHeaderMenu(state);

  // 페이지 목록/이름/메타/활성이 바뀌었을 때만 탭을 다시 그린다(캔버스 편집 때마다
  // DOM을 재생성하지 않도록 시그니처 비교).
  let lastSig = "";
  state.subscribe((s) => {
    const sig = pagesSignature(s);
    if (sig !== lastSig) { lastSig = sig; renderTabs(state); renderHeaderMenu(state); }
  });
  renderTabs(state);
  renderHeaderMenu(state);
}

function pagesSignature(s) {
  return JSON.stringify((s.pages || []).map((p) => [p.id, p.name, p.meta?.examLink?.tabId || null, p.meta?.examLink?.assetId || null, p.meta?.examRevisionId || null]))
    + "|" + s.activePageId;
}

/* ----- 전환 ----- */
export function switchPage(state, targetId) {
  state.update((s) => {
    if (s.activePageId === targetId) return;
    const t = findPage(s, targetId);
    if (!t) return;
    writeBackActive(s);
    savePageRuntime(s, findPage(s, s.activePageId));
    s.objects = t.objects;
    s.guides = t.guides;
    s.layers = t.layers;
    s.artboard = t.artboard;
    s.activePageId = targetId;
    // s.groups는 전역 필드라 페이지별로 스왑되지 않는데, rebuildGroups(undo/redo·불러오기가
    // 쓰는 것과 같은 헬퍼)를 안 부르면 이전 페이지 기준 그룹이 그대로 남아 새 페이지의
    // 그룹 객체를 클릭해도 낱개로만 선택된다 — 전환마다 새 페이지 objects 기준으로 재구축.
    rebuildGroups(s);
    restorePageRuntime(s, t);
    s.targetedId = null;
    s.draft = null;
    s.draftText = null;
    if (!s.layers.some((l) => l.id === s.activeLayerId)) {
      s.activeLayerId = s.layers[0] ? s.layers[0].id : 1;
    }
  });
}

/* ----- 추가(빈 페이지) ----- */
export function resetPageHistory(state, page) {
  savePageRuntime({undoStack:[],redoStack:[],selectedIds:[],selectedGuideId:null,activeLayerId:page.layers[0]?.id},page);
  if (state.get().activePageId === page.id) state.update(s => {
    s.undoStack = []; s.redoStack = []; s.selectedIds = []; s.selectedGuideId = null;
    rebuildGroups(s);
  });
}

export function addPage(state) {
  const id = newPageId();
  state.update((s) => {
    writeBackActive(s);
    const n = (s.pages || []).length + 1;
    s.pages.push({
      id,
      name: `페이지 ${n}`,
      meta: { number: "", points: "" },
      objects: [],
      guides: [],
      layers: defaultLayers(),
      artboard: { ...s.artboard },
    });
  });
  switchPage(state, id);
}

/* ----- 복제(활성 페이지 깊은 복사) ----- */
function duplicatePage(state) {
  const id = newPageId();
  state.update((s) => {
    writeBackActive(s);
    const cur = findPage(s, s.activePageId);
    if (!cur) return;
    const clone = JSON.parse(JSON.stringify({
      objects: cur.objects, guides: cur.guides, layers: cur.layers,
      artboard: cur.artboard, meta: cur.meta,
    }));
    delete clone.meta?.examLink;
    delete clone.meta?.examPendingLink;
    delete clone.meta?.examRevisionId;
    const idx = s.pages.indexOf(cur);
    s.pages.splice(idx + 1, 0, {
      id,
      name: `${cur.name} 복사`,
      meta: clone.meta || { number: "", points: "" },
      objects: clone.objects || [],
      guides: clone.guides || [],
      layers: clone.layers || defaultLayers(),
      artboard: clone.artboard || { ...s.artboard },
    });
  });
  switchPage(state, id);
}

/* ----- 삭제(최소 1개 유지) ----- */
export async function deletePage(state, id) {
  const s0 = state.get();
  if ((s0.pages || []).length <= 1) return;
  const p0 = findPage(s0, id);
  if (!p0) return;
  const ok = await showConfirm("⌘Z로 되살릴 수 있습니다.", {
    title: `'${p0.name}' 페이지를 삭제할까요?`, okText: "삭제", cancelText: "취소", icon: "page",
  });
  if (!ok) return;

  // await 동안 상태가 바뀌었을 수 있으므로 다시 읽는다.
  const s = state.get();
  if ((s.pages || []).length <= 1) return;
  const p = findPage(s, id);
  if (!p) return;
  const wasActive = s.activePageId === id;
  const activePageIdBefore = s.activePageId;
  const idx = s.pages.indexOf(p);
  const neighbor = s.pages[idx + 1] || s.pages[idx - 1];

  if (wasActive && neighbor) {
    // 이웃 페이지를 top-level로 끌어온 뒤 대상 제거.
    switchPage(state, neighbor.id);
  }
  state.update((st) => {
    st.undoStack.push({
      kind: "page-presence", page: p, index: idx, present: true, activePageIdBefore,
    });
    if (st.undoStack.length > 50) st.undoStack.splice(0, st.undoStack.length - 50);
    st.redoStack = [];
    st.pages = st.pages.filter((pg) => pg.id !== id);
    if (!findPage(st, st.activePageId)) st.activePageId = st.pages[0] ? st.pages[0].id : null;
  });
}

/* ----- 이름변경 (앱 양식 입력 다이얼로그) ----- */
async function renamePage(state, id) {
  const p = findPage(state.get(), id);
  if (!p) return;
  const name = await showPrompt("", {
    title: "페이지 이름 변경", value: p.name, placeholder: "페이지 이름", maxLength: 40,
  });
  if (name == null) return;
  const trimmed = name.trim();
  state.update((s) => {
    const pg = findPage(s, id);
    if (pg) pg.name = trimmed || pg.name;
  });
}

/* ----- 순서변경(페이지를 좌/우로) ----- */
function movePage(state, id, dir) {
  state.update((s) => {
    const idx = s.pages.findIndex((p) => p.id === id);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= s.pages.length) return;
    const [p] = s.pages.splice(idx, 1);
    s.pages.splice(to, 0, p);
  });
}

/* ===== 탭 바 DOM (엑셀 시트 탭 방식) ===== */
let _bar = null;      // 컨테이너(#page-tab-bar)
let _tabsEl = null;   // 탭 목록(가로 스크롤)

function buildBar(state) {
  _bar = document.getElementById("page-tab-bar");
  if (!_bar) return;
  _bar.innerHTML = `
    <div class="page-tabs" id="page-tabs" role="tablist"></div>
    <button type="button" class="page-add-btn" id="page-add" title="새 페이지 추가" aria-label="새 페이지 추가">＋</button>`;

  _tabsEl = _bar.querySelector("#page-tabs");
  _bar.querySelector("#page-add").addEventListener("click", () => addPage(state));

  // 탭 클릭=전환, 더블클릭=이름 변경, 우클릭=컨텍스트 메뉴(엑셀식).
  _tabsEl.addEventListener("click", (e) => {
    const tab = e.target.closest(".page-tab");
    if (!tab) return;
    switchPage(state, tab.dataset.id);
  });
  _tabsEl.addEventListener("dblclick", (e) => {
    const tab = e.target.closest(".page-tab");
    if (tab) {
      const rect = tab.getBoundingClientRect();
      openContextMenu(state, tab.dataset.id, tab, rect.left);
    }
  });
  _tabsEl.addEventListener("keydown", (e) => {
    const tab = e.target.closest('.page-tab');
    if (!tab) return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'F2') {
      e.preventDefault();
      const rect = tab.getBoundingClientRect();
      openContextMenu(state, tab.dataset.id, tab, rect.left);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const pages = state.get().pages;
      const index = pages.findIndex(p => p.id === tab.dataset.id);
      const next = pages[(index + (e.key === 'ArrowLeft' ? -1 : 1) + pages.length) % pages.length];
      switchPage(state, next.id);
      [..._tabsEl.children].find(el => el.dataset.id === next.id)?.focus();
    }
  });
  _tabsEl.addEventListener("contextmenu", (e) => {
    const tab = e.target.closest(".page-tab");
    if (!tab) return;
    e.preventDefault();
    switchPage(state, tab.dataset.id);       // 우클릭한 탭을 활성화한 뒤 메뉴를 연다.
    openContextMenu(state, tab.dataset.id, tab, e.clientX);
  });
}

function renderTabs(state) {
  if (!_tabsEl) return;
  const s = state.get();
  const active = s.activePageId;
  const tabs = (s.pages || []).map((p) => {
    const isActive = p.id === active;
    const isLinked = !!(p.meta?.examLink && p.meta?.examRevisionId);
    const tab = document.createElement("div");
    tab.className = `page-tab${isActive ? " is-active" : ""}${isLinked ? " is-exam-linked" : ""}`;
    tab.dataset.id = p.id;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", String(isActive));
    tab.title = `${p.name} · 더블클릭 또는 Enter로 이름 변경·삭제`;
    if (isLinked) tab.title = `${p.name} · 문서 그림 연결됨 · 연결 해제 전까지 유지`;
    const name = document.createElement("span");
    name.className = "page-tab-name";
    name.textContent = p.name;
    tab.tabIndex = isActive ? 0 : -1;
    tab.append(name);
    return tab;
  });
  _tabsEl.replaceChildren(...tabs);
  // F104: 탭이 많아 줄을 넘치면 지금 페이지 탭이 보이는 자리로 스크롤한다(지금 페이지가 바뀐 때만 — 사용자가 밀어 둔 자리를 흔들지 않게).
  if (_lastScrolledActive !== active) {
    _lastScrolledActive = active;
    const current = tabs.find(t => t.classList.contains('is-active'));
    if (current) requestAnimationFrame(() => current.isConnected && current.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }));
  }
}
let _lastScrolledActive = null;

/* ===== 우클릭 컨텍스트 메뉴 (복제·순서·삭제) ===== */
let _menuEl = null;
let _menuTabId = null;
function closeContextMenu() {
  if (_menuEl) { _menuEl.remove(); _menuEl = null; }
  document.removeEventListener("mousedown", _onDocDown, true);
  document.removeEventListener("keydown", _onDocKey, true);
  window.removeEventListener("blur", closeContextMenu);
  if (_menuTabId && !_headerMenu?.contains(document.activeElement)) [...(_tabsEl?.children || [])].find(tab => tab.dataset.id === _menuTabId)?.focus();
  _menuTabId = null;
}
function _onDocDown(e) { if (_menuEl && !_menuEl.contains(e.target)) closeContextMenu(); }
function _onDocKey(e) { if (e.key === "Escape") closeContextMenu(); }

function openContextMenu(state, id, tab, x) {
  closeContextMenu();
  // Switching to an inactive page rebuilds the tabs before this handler runs.
  // Measure the live replacement; the former tab reports an empty rectangle.
  const anchorRow = tab?.closest?.("#page-menu-list") ? tab : null;
  tab = anchorRow || [...(_tabsEl?.children || [])].find(candidate => candidate.dataset.id === id);
  if (!tab) return;
  const s = state.get();
  const idx = (s.pages || []).findIndex((p) => p.id === id);
  const count = (s.pages || []).length;
  const items = [
    ...(s.pages[idx]?.meta?.examLink && s.pages[idx]?.meta?.examRevisionId ? [
      { label: '연결된 문서 그림 편집', act: () => {switchPage(state,id);window.dispatchEvent(new Event('5e:exam-edit-linked-page'));} },
      { label: '문서 그림 연결 해제', act: () => {
        const link=structuredClone(s.pages[idx].meta.examLink);
        state.update(value=>{const page=findPage(value,id);if(!page)return;for(const key of ['examLink','examRevisionId','examRender','examDraftRender','examAnnotationBaseline','examEditScope'])delete page.meta[key];});
        window.dispatchEvent(new CustomEvent('5e:exam-unlink-page',{detail:{link}}));
      } },
      {sep:true},
    ] : []),
    { label: "이름 변경", act: () => renamePage(state, id) },
    { label: "복제", act: () => duplicatePage(state) },
    { sep: true },
    { label: "왼쪽으로 이동", disabled: idx <= 0, act: () => movePage(state, id, -1) },
    { label: "오른쪽으로 이동", disabled: idx >= count - 1, act: () => movePage(state, id, +1) },
    { sep: true },
    { label: "삭제", disabled: count <= 1, danger: true, act: () => deletePage(state, id) },
  ];

  const menu = document.createElement("div");
  menu.className = "text-ctx-menu page-ctx-menu";
  menu.innerHTML = items.map((it, i) =>
    it.sep ? `<div class="page-ctx-sep"></div>`
      : `<button type="button" class="text-ctx-item${it.danger ? " is-danger" : ""}" data-i="${i}"${it.disabled ? " disabled" : ""}>${escapeHtml(it.label)}</button>`
  ).join("");
  document.body.appendChild(menu);

  // 하단 탭 위로 열고, 작은 화면이나 큰 UI 배율에서도 화면 안에 가둔다.
  const tabRect = tab.getBoundingClientRect();
  const scale = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ui-zoom")) || 1;
  menu.style.maxHeight = `${Math.max(96, anchorRow ? window.innerHeight - tabRect.bottom - 16 : tabRect.top - 16) / scale}px`;
  const r = menu.getBoundingClientRect();
  const px = Math.min(Math.max(8, x), Math.max(8, window.innerWidth - r.width - 8));
  // 머리줄 「페이지 ▾」 목록에서 연 메뉴는 그 줄 아래로(위에 자리가 없다).
  const py = anchorRow ? Math.min(tabRect.bottom + 4, window.innerHeight - r.height - 8) : Math.max(8, tabRect.top - r.height - 8);
  menu.style.left = `${px / scale}px`;
  menu.style.top = `${py / scale}px`;

  menu.addEventListener("click", (e) => {
    const btn = e.target.closest(".text-ctx-item");
    if (!btn || btn.disabled) return;
    const it = items[Number(btn.dataset.i)];
    closeContextMenu();
    it.act();
  });
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', '페이지 관리');
  menu.querySelectorAll('button').forEach(button => button.setAttribute('role', 'menuitem'));
  menu.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const buttons = [...menu.querySelectorAll('button:not(:disabled)')];
    const index = buttons.indexOf(document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  });
  _menuTabId = id;
  _menuEl = menu;
  menu.querySelector('button:not(:disabled)')?.focus();
  document.addEventListener("mousedown", _onDocDown, true);
  document.addEventListener("keydown", _onDocKey, true);
  window.addEventListener("blur", closeContextMenu);
}

/* ===== 1.8.0 개편(태그 7): 머리줄 「페이지 1 ▾」 — 페이지 목록 + 새 페이지 =====
 * 아래 페이지 탭 줄(Lite 화면 몫)과 같은 일: 누르면 그 페이지로, 줄 끝 「⋯」(또는 우클릭·F2)은 이름 변경·복제·순서·삭제. */
let _headerBtn = null, _headerMenu = null;
function closeHeaderMenu() {
  if (!_headerMenu || _headerMenu.hidden) return;
  _headerMenu.hidden = true;
  _headerBtn?.setAttribute("aria-expanded", "false");
}
function buildHeaderMenu(state) {
  _headerBtn = document.getElementById("page-menu-btn");
  _headerMenu = document.getElementById("page-menu-list");
  if (!_headerBtn || !_headerMenu) return;
  _headerBtn.addEventListener("click", () => {
    if (!_headerMenu.hidden) { closeHeaderMenu(); return; }
    _headerMenu.hidden = false;
    renderHeaderMenu(state);
    _headerBtn.setAttribute("aria-expanded", "true");
    _headerMenu.querySelector(".page-menu-item.is-active")?.focus({ preventScroll: true });
  });
  _headerMenu.addEventListener("click", (e) => {
    const more = e.target.closest("[data-page-more]");
    if (more) { e.stopPropagation(); const row = more.closest(".page-menu-row"); openContextMenu(state, row.dataset.id, row, row.getBoundingClientRect().left); return; }
    if (e.target.closest("[data-page-add]")) { closeHeaderMenu(); addPage(state); return; }
    const item = e.target.closest(".page-menu-item");
    if (item) { closeHeaderMenu(); switchPage(state, item.closest(".page-menu-row").dataset.id); }
  });
  _headerMenu.addEventListener("contextmenu", (e) => {
    const row = e.target.closest(".page-menu-row");
    if (!row) return;
    e.preventDefault();
    openContextMenu(state, row.dataset.id, row, e.clientX);
  });
  _headerMenu.addEventListener("keydown", (e) => {
    const row = e.target.closest(".page-menu-row");
    if (row && e.key === "F2") { e.preventDefault(); openContextMenu(state, row.dataset.id, row, row.getBoundingClientRect().left); return; }
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const items = [..._headerMenu.querySelectorAll(".page-menu-item, [data-page-add]")];
    const i = items.indexOf(document.activeElement);
    items[(i + (e.key === "ArrowUp" ? -1 : 1) + items.length) % items.length]?.focus();
  });
  document.addEventListener("pointerdown", (e) => {
    if (_headerMenu.hidden || _headerMenu.contains(e.target) || _headerBtn.contains(e.target) || e.target.closest?.(".page-ctx-menu")) return;
    closeHeaderMenu();
  }, true);
  registerEscapeLayer(_headerMenu, () => { closeHeaderMenu(); _headerBtn.focus(); return true; });
}
function renderHeaderMenu(state) {
  if (!_headerBtn || !_headerMenu) return;
  const s = state.get();
  const pages = s.pages || [];
  const active = pages.find((p) => p.id === s.activePageId) || pages[0];
  const name = _headerBtn.querySelector(".page-menu-name");
  if (name && active && name.textContent !== active.name) name.textContent = active.name;
  _headerBtn.title = `페이지 — ${active?.name || ""} · 목록 ${pages.length}개 · 새 페이지`;
  if (_headerMenu.hidden) return;
  _headerMenu.innerHTML = pages.map((p) => {
    const on = p.id === s.activePageId;
    return `<div class="page-menu-row${on ? " is-active" : ""}" data-id="${escapeHtml(p.id)}"><button type="button" class="page-menu-item${on ? " is-active" : ""}" role="menuitemradio" aria-checked="${on}">${escapeHtml(p.name)}</button><button type="button" class="page-menu-more" data-page-more aria-label="${escapeHtml(p.name)} 관리 — 이름 변경 · 복제 · 순서 · 삭제" title="이름 변경 · 복제 · 순서 · 삭제">⋯</button></div>`;
  }).join("") + `<div class="page-menu-sep" role="separator"></div><button type="button" class="page-menu-add" data-page-add role="menuitem">＋ 새 페이지</button>`;
}
