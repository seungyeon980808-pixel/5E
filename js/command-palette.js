import { registerEscapeLayer } from "./escape-layers.js?v=1.7.0-four-session-integration";

import { modKey, shortcutKey, isEditingTarget, isComposingKey, keyLabel, IS_MAC, hasBlockingModal } from "./platform.js?v=1.7.0-four-session-integration";
/* ===== COMMAND PALETTE (Ctrl+K unified runner: 명령 + 오브젝트 검색) =====
 *
 * Ctrl+F는 오브젝트만 찾는다. 이 팔레트는 같은 창에서 "명령"(실행취소·그룹묶기·
 * 내보내기·격자토글 등 이미 있는 기능)까지 타이핑으로 검색·실행한다. 모달 구조와
 * 키보드 내비게이션(↑↓ Enter Esc)은 search.js의 오브젝트 검색을 그대로 복제했고,
 * 스타일도 object-search-* 클래스를 재사용한다(신규 CSS 없음).
 *
 * 설계 원칙(요청 준수): 명령의 run은 "신규 로직을 만들지 않고" 이미 있는 버튼 클릭/
 * 키보드 단축키/공개 함수만 호출한다.
 *   - 대부분의 기능은 상단바/드롭다운 버튼에 이미 핸들러가 있으므로 element.click().
 *   - 그룹묶기(⌘G)/그룹해제(⇧⌘G)/잠금토글(K)은 버튼이 없고 transform.js의 전역
 *     keydown 단축키로만 동작한다 → 동일 키 이벤트를 window에 dispatch해 그대로 탄다.
 *   - 오브젝트는 search.js와 동일한 데이터(TEMPLATES/퍼스널)를 재사용해 생성한다.
 */

import { TEMPLATES, activateTemplate, buildSymbolIcon, sizeIconViewBoxes } from "./templates.js?v=1.7.0-four-session-integration";
import { listPersonalItems, insertPersonalItem } from "./personal-objects.js?v=1.7.0-four-session-integration";
import { state } from "./state.js?v=1.7.0-four-session-integration";
import { trimSelectedBoxMargins } from "./erase-tool.js?v=1.7.0-four-session-integration";
import { bestRank } from "./korean-search.js?v=1.7.0-four-session-integration";
import { collectDomCommands, fixedCommands, keyTextOf, recentUsed, recentQueries, rememberUse } from "./command-index.js?v=1.7.0-four-session-integration";
import { formatKey } from "./shortcut-catalog.js?v=1.7.0-four-session-integration";

const CATEGORY_ORDER = ["공통", "광학", "회로", "역학"];

/* 이미 있는 상단바/드롭다운 버튼을 그대로 누른다(핸들러는 요소에 붙어 있어 숨김 상태여도 동작). */
function clickById(id) {
  document.getElementById(id)?.click();
}

/* transform.js의 전역 keydown 단축키를 그대로 태운다(신규 로직 없이 기존 경로 재사용). */
function pressKey(key, { shift = false } = {}) {
  window.dispatchEvent(new KeyboardEvent("keydown", {
    key, shiftKey: shift, bubbles: true, cancelable: true,
  }));
}

// 그룹/잠금 사전조건 미충족 시 잠깐 보여줄 경고 텍스트. pick()이 명령 실행 전
// 팔레트 모달을 먼저 닫으므로(포커스를 캔버스로 돌리기 위해), 모달 안이 아니라
// document.body에 붙는 독립 토스트로 띄운다 — 그래야 모달이 닫혀도 보인다.
let _hintEl = null;
let _hintTimer = null;
function showHint(msg) {
  if (!_hintEl) {
    _hintEl = document.createElement("div");
    _hintEl.className = "object-search-empty";
    _hintEl.style.cssText =
      "position:fixed;left:50%;top:16%;transform:translateX(-50%);z-index:9999;" +
      "background:#fff;border:1px solid #d0d7de;border-radius:6px;padding:8px 14px;" +
      "color:#b54708;box-shadow:0 2px 8px rgba(0,0,0,.15);";
    _hintEl.hidden = true;
    document.body.appendChild(_hintEl);
  }
  _hintEl.textContent = msg;
  _hintEl.hidden = false;
  clearTimeout(_hintTimer);
  _hintTimer = setTimeout(() => { _hintEl.hidden = true; }, 1800);
}

/* transform.js의 group(g)/ungroup(shift+g)/lockToggle(k) 사전조건을 그대로 복제한다
 * (transform.js는 수정 대상 아님, 조건만 읽어 여기서 미리 검사). 조건 미충족이면
 * keydown을 아예 dispatch하지 않고 팔레트에 경고를 띄운다 — 기존엔 조용히 무시됐다. */
function runIfSelectionOk(check, failMsg, key, opts) {
  const s = state.get();
  if (!check(s)) { showHint(failMsg); return; }
  pressKey(key, opts);
}

/* ===== COMMAND REGISTRY =====
 * run은 기존 기능을 "연결만" 한다. 키(keys, shortcut-catalog 꼴)와 묶음(category)은 항목 옆에 「⌘D · 편집」처럼 보인다.
 * 1.7.3(시안 17): 이 표 + command-index.js(고정 표·지금 화면의 모든 단추·메뉴·설정 칸)를 함께 찾는다. */
const COMMANDS = [
  { id: "group",       label: "묶기",              category: "편집", keywords: ["group", "그룹 묶기", "그룹화"],   keys: "Mod+G",               run: () => runIfSelectionOk(
    (s) => s.activeTool === "V" && (s.selectedIds || []).length >= 2,
    "선택 도구(V)에서 오브젝트 2개 이상을 선택해야 묶을 수 있어요.", "g") },
  { id: "ungroup",     label: "묶음 풀기",         category: "편집", keywords: ["ungroup", "그룹 해제", "그룹풀기"], keys: "Mod+Shift+G", run: () => runIfSelectionOk(
    (s) => s.activeTool === "V" && (s.selectedIds || []).length >= 1,
    "선택 도구(V)에서 묶음을 선택해야 풀 수 있어요.", "g", { shift: true }) },
  { id: "lockToggle",  label: "잠금 켜기·끄기",    category: "편집", keywords: ["lock", "잠금 토글", "고정", "unlock"], keys: "K", run: () => runIfSelectionOk(
    (s) => s.activeTool === "V" && (s.selectedIds || []).length >= 1,
    "선택 도구(V)에서 오브젝트를 선택해야 잠금을 바꿀 수 있어요.", "k") },
  { id: "projectSave", label: "프로젝트 저장",     category: "파일", keywords: ["save", "저장", "project"],          keys: "Mod+S",       run: () => clickById("project-save") },
  { id: "projectOpen", label: "프로젝트 불러오기", category: "파일", keywords: ["open", "load", "불러오기", "열기"], keys: "Mod+O",       run: () => clickById("project-open") },
  { id: "imageImport", label: "이미지 가져오기",   category: "파일", keywords: ["image", "import", "가져오기", "삽입", "이미지 불러오기"], keys: "", run: () => clickById("image-import") },
  { id: "imageExport", label: "이미지로 내보내기", category: "파일", keywords: ["export", "내보내기", "png", "svg"], keys: "Alt+P",       run: () => clickById("image-export") },
  { id: "objectSearch", label: "오브젝트 찾기", category: "창 열기", keywords: ["object", "오브젝트", "검색", "찾기", "그림 찾기"], keys: "Mod+F", run: () => window.dispatchEvent(new CustomEvent("5e:open-object-window", { detail: { tab: "tool", find: true } })) },
  { id: "examSearch",  label: "라이브러리 열기", category: "창 열기", keywords: ["exam", "기출", "문항", "검색", "라이브러리"], keys: "Alt+L", run: () => clickById("exam-library-open") },
  { id: "inspectorMode", label: "속성 칸 자세히/아이콘만 바꾸기", category: "보기", keywords: ["inspector", "속성", "아이콘", "자세히", "모드"], keys: "", run: () => window.dispatchEvent(new CustomEvent("5e:inspector-mode-toggle")) },
  // 10-22: 아래 막대 「도식 만들기」 대신 — AI 없는 흐름도·측정값 그래프는 명령 팔레트에서만 연다.
  { id: "flowchart",   label: "흐름도 만들기",     category: "기능", keywords: ["flow", "흐름도", "순서도", "과정", "도식"], keys: "",         run: () => window.dispatchEvent(new CustomEvent("5e:figure-studio-open", { detail: { mode: "flow" } })) },
  { id: "dataPlot",    label: "데이터 그래프 만들기", category: "기능", keywords: ["plot", "데이터", "측정", "그래프", "표", "csv", "엑셀"], keys: "", run: () => window.dispatchEvent(new CustomEvent("5e:figure-studio-open", { detail: { mode: "plot" } })) },
  { id: "imageObjectify", label: "이미지 객체화",  category: "창 열기", keywords: ["objectify", "객체화", "벡터", "이미지"], keys: "Alt+B",   run: () => clickById("image-objectify-open") },
  // 11-07: 「AI 이미지/그래프」를 둘로 — 이미지는 AI 이미지 창, 그래프는 아래 탭 「그래프」(js/graph-entry-menu.js)와 같은 길.
  { id: "aiImage", label: "AI 이미지", category: "창 열기", keywords: ["ai", "인공지능", "이미지 변환", "이미지 생성", "변환"], keys: "Alt+I", run: () => clickById("ai-image-install-open") },
  { id: "graphDirect", label: "그래프 · 직접 만들기", category: "기능", keywords: ["graph", "그래프", "좌표", "함수", "직접", "만들기"], keys: "F", run: () => window.dispatchEvent(new CustomEvent("5e:graph-entry", { detail: { kind: "direct" } })) },
  { id: "graphRestore", label: "그래프 · 사진에서 복원", category: "기능", keywords: ["graph", "그래프", "복원", "사진", "기출", "ai"], keys: "", run: () => window.dispatchEvent(new CustomEvent("5e:graph-entry", { detail: { kind: "graph" } })) },
  { id: "graphCreate", label: "그래프 · AI와 대화로 만들기", category: "기능", keywords: ["graph", "그래프", "생성", "대화", "ai", "인공지능"], keys: "", run: () => window.dispatchEvent(new CustomEvent("5e:graph-entry", { detail: { kind: "graph-create" } })) },
  // 자르기·지우기는 이미 자동으로 좁히지만, 옛 파일·여러 번 손댄 객체를 위한 손 경로.
  { id: "trimMargins", label: "이미지 여백 정리",  category: "편집", keywords: ["trim", "여백", "정리", "상자", "맞춤", "crop"], keys: "",  run: () => {
    const n = trimSelectedBoxMargins();
    showHint(n > 0 ? `${n}개 객체의 상자를 그림에 맞췄어요.` : "좁힐 여백이 없어요(가위·지우개로 자른 이미지에만 적용됩니다).");
  } },
];

export function initCommandPalette() {
  const iconCache = new Map();
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.dataset.commandPalette = "";
  overlay.hidden = true;
  overlay.innerHTML = `
    <section class="modal object-search-modal" role="dialog" aria-modal="true" aria-labelledby="command-palette-title">
      <h2 class="modal-title" id="command-palette-title">기능 찾기</h2>
      <input class="modal-input object-search-input" type="text" autocomplete="off"
             placeholder="기능·설정·오브젝트 이름 또는 초성 (Ctrl+K)" aria-label="기능·설정·오브젝트 찾기" aria-controls="command-palette-results">
      <div class="object-search-results" id="command-palette-results" role="listbox" aria-label="명령/검색 결과"></div>
    </section>`;
  document.body.appendChild(overlay);

  const input = overlay.querySelector(".object-search-input");
  input.placeholder = input.placeholder.replace("Ctrl+K", formatKey("Mod+K"));
  const results = overlay.querySelector(".object-search-results");
  let matches = [];
  let highlighted = 0;
  let returnFocus = null;
  let pool = [];// 열 때마다 새로 모은 명령(지금 화면의 단추·메뉴 포함)

  function close() {
    input.blur();
    overlay.hidden = true;
    input.value = "";
    input.removeAttribute("aria-activedescendant");
    (returnFocus?.isConnected && returnFocus !== document.body ? returnFocus : document.getElementById("canvas"))?.focus();
  }

  registerEscapeLayer(overlay.querySelector('[role="dialog"]'), close);

  function pick(index) {
    const match = matches[index];
    if (!match) return;
    if (match.kind === "query") { input.value = match.query; renderResults(); input.focus(); return; }
    rememberUse(match.kind === "command" ? match.cmd.id : `${match.kind}:${match.id}`, input.value);
    close();
    // 모달을 먼저 닫아 포커스를 캔버스로 돌린 뒤 실행한다(그룹/잠금 단축키가 입력창
    // 포커스 가드에 막히지 않도록). run은 항상 기존 기능만 호출한다.
    if (match.kind === "command") match.cmd.run();
    else if (match.kind === "personal") insertPersonalItem(match.id);
    else activateTemplate(match.id);
  }

  function syncHighlight(scroll = false) {
    const rows = results.querySelectorAll(".object-search-row");
    rows.forEach((row, index) => {
      const active = index === highlighted;
      row.classList.toggle("is-highlighted", active);
      row.setAttribute("aria-selected", String(active));
    });
    if (rows[highlighted]) input.setAttribute("aria-activedescendant", rows[highlighted].id);
    else input.removeAttribute("aria-activedescendant");
    if (scroll) rows[highlighted]?.scrollIntoView({ block: "nearest" });
  }

  function commandRow(match, index) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "object-search-row";
    row.id = `command-palette-option-${index}`;
    row.dataset.index = String(index);
    row.setAttribute("role", "option");
    const iconBox = document.createElement("span");
    iconBox.className = "object-search-icon";
    const glyph = document.createElement("span");
    glyph.textContent = match.kind === "query" ? "⌕" : (IS_MAC ? "⌘" : "Ctrl");
    glyph.style.cssText = "font-weight:700;font-size: 13px;opacity:.65;";
    iconBox.appendChild(glyph);
    const label = document.createElement("span");
    label.textContent = match.kind === "query" ? match.query : match.cmd.label;
    row.append(iconBox, label);
    if (match.kind === "command") {
      // 「복제 ⌘D · 편집」: 키는 배지(있을 때만), 묶음은 옆에 흐리게.
      const key = keyTextOf(match.cmd);
      if (key) {
        const badge = document.createElement("span");
        badge.className = "object-search-badge";
        badge.dataset.commandKey = key;
        badge.textContent = key;
        row.append(badge);
        row.style.gridTemplateColumns = "28px minmax(0, 1fr) auto auto";
      }
      const where = document.createElement("span");
      where.dataset.commandCategory = "";
      where.textContent = `· ${match.cmd.category}`;
      where.style.cssText = "white-space:nowrap;font-size:12px;opacity:.6;";
      row.append(where);
    }
    return row;
  }

  function heading(text) {
    const h = document.createElement("div");
    h.className = "object-search-category";
    h.setAttribute("role", "presentation");
    h.textContent = text;
    results.appendChild(h);
  }

  function renderResults() {
    const raw = input.value.trim();
    const query = raw.toLocaleLowerCase();
    const rank = (c) => { const i = CATEGORY_ORDER.indexOf(c); return i === -1 ? 99 : i; };
    const used = recentUsed();
    const recency = (cmd) => { const i = used.indexOf(cmd.id); return i === -1 ? Infinity : i; };

    matches = [];
    // (a) 명령: 이름·찾기 말·초성으로. 최근 쓴 것이 위로.
    const hits = pool.map((cmd) => ({ cmd, r: bestRank(cmd.label, [...(cmd.keywords || []), cmd.category], raw) }))
      .filter((hit) => hit.r >= 0);
    const recent = hits.filter((hit) => recency(hit.cmd) !== Infinity).sort((x, y) => recency(x.cmd) - recency(y.cmd)).slice(0, raw ? 5 : 8);
    const rest = hits.filter((hit) => !recent.includes(hit))
      .sort((x, y) => (raw ? x.r - y.r || x.cmd.label.length - y.cmd.label.length : 0));
    const queries = raw ? [] : recentQueries().map((q) => ({ kind: "query", query: q, id: `query:${q}` }));
    matches.push(...queries);
    matches.push(...recent.map((hit) => ({ kind: "command", id: hit.cmd.id, cmd: hit.cmd, section: "최근" })));
    matches.push(...rest.map((hit) => ({ kind: "command", id: hit.cmd.id, cmd: hit.cmd, section: "전체" })));
    // (b) 오브젝트: search.js와 동일 데이터 재사용(TEMPLATES → 퍼스널)
    const objMatches = Object.entries(TEMPLATES)
      // def.hidden=true는 좌측 팔레트에서 의도적으로 숨긴 항목(예: graph) — 검색에도 노출하지 않는다.
      .filter(([, def]) => !def.hidden && bestRank(def.label, def.keywords || [], raw) >= 0)
      .map(([id, def]) => ({ kind: "template", id, def }));
    // 이름이 검색어와 정확히 같은 오브젝트를 맨 위에(search.js와 같은 규칙)
    const exact = (def) => String(def.label).toLocaleLowerCase() === query;
    const exactCategories = new Set(objMatches.filter(({ def }) => exact(def)).map(({ def }) => def.category));
    const groupRank = (c) => exactCategories.has(c) ? -1 : rank(c);
    objMatches.sort((a, b) => groupRank(a.def.category) - groupRank(b.def.category) || exact(b.def) - exact(a.def));
    for (const it of listPersonalItems()) {
      if (bestRank(it.name, [it.category], raw) < 0) continue;
      objMatches.push({ kind: "personal", id: it.id,
        def: { label: it.name, category: `퍼스널 · ${it.category}`, kind: "atomic" } });
    }
    // 빈 검색어일 땐 오브젝트가 수십 개라 창을 덮으므로 명령만 먼저 보인다.
    if (query) matches.push(...objMatches);

    highlighted = matches.findIndex((m) => m.kind !== "query");
    if (highlighted < 0) highlighted = matches.length ? 0 : -1;
    results.replaceChildren();

    if (!matches.length) {
      const empty = document.createElement("p");
      empty.className = "object-search-empty";
      empty.textContent = "결과가 없습니다.";
      results.appendChild(empty);
      return;
    }

    // ----- 최근 검색어(빈 칸일 때) · 최근 쓴 것 · 전체 -----
    let section = null;
    for (const [index, match] of matches.entries()) {
      if (match.kind !== "query" && match.kind !== "command") continue;
      const name = match.kind === "query" ? "최근 검색어" : (raw || match.section === "최근" ? match.section : "전체");
      if (name !== section) { heading(name); section = name; }
      results.appendChild(commandRow(match, index));
    }

    // ----- 오브젝트 그룹 (search.js와 동일한 카테고리 정렬) -----
    const objRows = matches.filter((m) => m.kind === "template" || m.kind === "personal");
    const icons = [];
    // 한 번 만들고 크기를 맞춘 아이콘은 다시 쓴다 — 열 때·글자 칠 때마다 139개를 새로 만들고
    // getBBox로 재면 창이 뜨는 모션 중 한 프레임이 60ms 넘게 멈췄다.
    const categories = [...new Set([...exactCategories, ...CATEGORY_ORDER, ...objRows.map((m) => m.def.category)])];
    for (const category of categories) {
      const group = objRows.filter((m) => m.def.category === category);
      if (!group.length) continue;

      const heading = document.createElement("div");
      heading.className = "object-search-category";
      heading.setAttribute("role", "presentation");
      heading.textContent = category;
      results.appendChild(heading);

      for (const match of group) {
        const index = matches.indexOf(match);
        const row = document.createElement("button");
        row.type = "button";
        row.className = "object-search-row";
        row.id = `command-palette-option-${index}`;
        row.dataset.index = String(index);
        row.setAttribute("role", "option");

        const iconBox = document.createElement("span");
        iconBox.className = "object-search-icon";
        let icon = null;
        if (match.kind === "personal") {
          const letter = document.createElement("span");
          letter.textContent = (match.def.label || "?").slice(0, 1);
          letter.style.cssText = "font-weight:700;font-size: 13px;";
          iconBox.appendChild(letter);
        } else {
          const cached = iconCache.get(match.id);
          iconBox.appendChild(cached || (icon = buildSymbolIcon(match.id, match.def)));
        }

        const label = document.createElement("span");
        label.textContent = match.def.label;
        const badge = document.createElement("span");
        badge.className = "object-search-badge";
        badge.textContent = match.kind === "personal" ? "퍼스널" : (match.def.kind === "atomic" ? "즉시" : "드래그");
        row.append(iconBox, label, badge);
        results.appendChild(row);
        if (icon) { icon.dataset.iconFor = match.id; icons.push(icon); }
      }
    }
    sizeIconViewBoxes(icons);
    for (const svg of icons) if (svg.getAttribute("viewBox")) iconCache.set(svg.dataset.iconFor, svg);
    syncHighlight();
  }

  function open() {
    returnFocus = document.activeElement;
    // 명령 표 + 고정 표 + 지금 화면의 단추·메뉴(같은 이름은 앞의 것 하나만).
    const seen = new Set();
    pool = [...COMMANDS, ...fixedCommands(), ...collectDomCommands()].filter((cmd) => {
      const key = cmd.label.replace(/\s+/g, "");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    overlay.hidden = false;
    input.value = "";
    renderResults();
    input.focus();
  }

  input.addEventListener("input", renderResults);
  input.addEventListener("keydown", (event) => {
    if (isComposingKey(event)) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!matches.length) return;
      const delta = event.key === "ArrowDown" ? 1 : -1;
      highlighted = (highlighted + delta + matches.length) % matches.length;
      syncHighlight(true);
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(highlighted);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });
  results.addEventListener("mousemove", (event) => {
    const row = event.target.closest(".object-search-row");
    if (!row) return;
    highlighted = Number(row.dataset.index);
    syncHighlight();
  });
  results.addEventListener("click", (event) => {
    const row = event.target.closest(".object-search-row");
    if (row) pick(Number(row.dataset.index));
  });
  overlay.addEventListener("mousedown", (event) => {
    if (event.target === overlay) close();
  });
  // Ctrl+K 전역 토글(캡처 단계 — Ctrl+F 패턴과 동일). Ctrl+F는 오브젝트 창(object-window.js)이 받는다.
  document.addEventListener("keydown", (event) => {
    if (isComposingKey(event) || event.defaultPrevented || !modKey(event) || event.shiftKey || event.altKey) return;
    if (shortcutKey(event) !== "k") return;
    if (isEditingTarget(event.target) && event.target !== input) return;
    // 다른 창(오브젝트 창·5E_hwp 등 공통 판정 포함)이 떠 있으면 그 위에 그림 명령 팔레트를 띄우지 않는다(F072·F089).
    if (overlay.hidden && (document.querySelector(".modal-overlay:not([hidden])") || hasBlockingModal())) return;
    event.preventDefault();
    if (overlay.hidden) open();
    else input.focus();
  }, true);
}
