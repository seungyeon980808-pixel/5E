/* ===== INSPECTOR SECTION — 정렬 (맞춤 6 + 간격 같게 2) =====
 * 1.7.3: 없앤 「전체 통일/수정」 창의 정렬·간격을 오른쪽 속성 칸 맨 위로 옮겼다.
 *   · 여러 개 골랐을 때: 「n개 고름 · 선 1 · 도형 2 …」 줄 + 맞춤 6 단추.
 *     기준은 고른 것 전체를 감싸는 테두리(어느 것이 기준인지 헷갈리지 않게).
 *   · 간격 같게(가로·세로)는 3개 이상일 때만 보인다 — 양 끝은 그대로, 사이 빈 거리만 고르게.
 *   · 하나만 골랐을 때: 「종이에 맞춤」 — 가로·세로 가운데로 두 단추(승인 시안 속성칸두모드). 개수 줄·간격 단추는 숨김.
 *   · 묶음(groupId)은 한 덩어리로 움직인다. 잠금·위치 고정된 것은 움직이지 않는다.
 *   · 한 번 누름 = 되돌리기 한 번.
 * 12-08 단축키(시안-선도구.html 정렬 묶음, AI 편집기 W·H와 같게):
 *   W 좌우 정렬(첫째로 고른 것과 같은 높이) · H 상하 정렬(첫째로 고른 것과 같은 가로 위치)
 *   ⇧W·⇧H 좌우·상하 등간격(3개 이상, 양 끝 고정)
 *   ⌃⌥W·⌃⌥H(윈도우 Ctrl+Alt) 좌우·상하 간격 줄이기 — 누를 때마다 1mm, 0에서 멈춤, 첫째로 고른 것은 그대로. */

import { jsonClone } from "../json-clone.js?v=1.7.0-four-session-integration";
import { getObjectBBox } from "../pick.js?v=1.7.0-four-session-integration";
import { translateObject } from "../transform.js?v=1.7.0-four-session-integration";
import { blocksCanvasShortcut } from "../platform.js?v=1.7.0-four-session-integration";
import { SHAPE_TYPES, LINE_TYPES, makeSection } from "./widgets.js?v=1.7.0-four-session-integration";

let arrangeKeysBound = false;
const ICON = (body) => `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
export const ALIGN_BUTTONS = [
  { key: "left", label: "왼쪽 맞춤", icon: ICON('<line x1="3.5" y1="3" x2="3.5" y2="17"/><rect x="6" y="5" width="10" height="3.5" rx=".6"/><rect x="6" y="11.5" width="6" height="3.5" rx=".6"/>') },
  { key: "hcenter", label: "가로 가운데 맞춤", icon: ICON('<line x1="10" y1="2.5" x2="10" y2="17.5"/><rect x="4" y="5" width="12" height="3.5" rx=".6"/><rect x="6.5" y="11.5" width="7" height="3.5" rx=".6"/>') },
  { key: "right", label: "오른쪽 맞춤", icon: ICON('<line x1="16.5" y1="3" x2="16.5" y2="17"/><rect x="4" y="5" width="10" height="3.5" rx=".6"/><rect x="8" y="11.5" width="6" height="3.5" rx=".6"/>') },
  { key: "top", label: "위 맞춤", icon: ICON('<line x1="3" y1="3.5" x2="17" y2="3.5"/><rect x="5" y="6" width="3.5" height="10" rx=".6"/><rect x="11.5" y="6" width="3.5" height="6" rx=".6"/>') },
  { key: "vcenter", label: "세로 가운데 맞춤", icon: ICON('<line x1="2.5" y1="10" x2="17.5" y2="10"/><rect x="5" y="4" width="3.5" height="12" rx=".6"/><rect x="11.5" y="6.5" width="3.5" height="7" rx=".6"/>') },
  { key: "bottom", label: "아래 맞춤", icon: ICON('<line x1="3" y1="16.5" x2="17" y2="16.5"/><rect x="5" y="4" width="3.5" height="10" rx=".6"/><rect x="11.5" y="8" width="3.5" height="6" rx=".6"/>') },
];
export const DISTRIBUTE_BUTTONS = [
  { key: "h", label: "가로 간격 같게", icon: ICON('<line x1="2.5" y1="3" x2="2.5" y2="17"/><line x1="17.5" y1="3" x2="17.5" y2="17"/><rect x="8" y="6" width="4" height="8" rx=".6"/>') },
  { key: "v", label: "세로 간격 같게", icon: ICON('<line x1="3" y1="2.5" x2="17" y2="2.5"/><line x1="3" y1="17.5" x2="17" y2="17.5"/><rect x="6" y="8" width="8" height="4" rx=".6"/>') },
];

/* ----- 덩어리(unit) 만들기: 묶음은 하나, 나머지는 하나씩 ----- */
function unitsOf(objs) {
  const map = new Map();
  for (const o of objs) {
    const key = o.groupId ? "g:" + o.groupId : "o:" + o.id;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(o);
  }
  return [...map.values()];
}

function unitBox(members) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const o of members) {
    const b = getObjectBBox(o);
    if (!b) continue;
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

function movableItems(objs) {
  return unitsOf(objs)
    .filter((members) => members.every((o) => !o.locked && !o.positionLocked))
    .map((members) => ({ members, b: unitBox(members) }))
    .filter((it) => it.b);
}

function moveUnit(members, dx, dy) {
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return false;
  for (const o of members) translateObject(o, dx, dy);
  return true;
}

/** 고른 덩어리 수(묶음 = 1). 간격 단추를 보일지 정할 때 쓴다. */
export function selectionUnitCount(objs) { return unitsOf(objs).length; }

/** 맞춤. 덩어리가 둘 이상이면 고른 것 전체 테두리, 하나면 종이(아트보드) 기준. */
export function alignObjects(objs, kind, artboard) {
  const items = movableItems(objs);
  if (!items.length) return 0;
  let ref;
  if (unitsOf(objs).length === 1) {
    const w = artboard?.w ?? 90, h = artboard?.h ?? 60;
    ref = { x: -w / 2, y: -h / 2, w, h };
  } else {
    if (items.length < 2) return 0;
    const x0 = Math.min(...items.map((it) => it.b.x)), y0 = Math.min(...items.map((it) => it.b.y));
    const x1 = Math.max(...items.map((it) => it.b.x + it.b.w)), y1 = Math.max(...items.map((it) => it.b.y + it.b.h));
    ref = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  let moved = 0;
  for (const { members, b } of items) {
    let dx = 0, dy = 0;
    if (kind === "left") dx = ref.x - b.x;
    else if (kind === "hcenter") dx = (ref.x + ref.w / 2) - (b.x + b.w / 2);
    else if (kind === "right") dx = (ref.x + ref.w) - (b.x + b.w);
    else if (kind === "top") dy = ref.y - b.y;
    else if (kind === "vcenter") dy = (ref.y + ref.h / 2) - (b.y + b.h / 2);
    else if (kind === "bottom") dy = (ref.y + ref.h) - (b.y + b.h);
    if (moveUnit(members, dx, dy)) moved += 1;
  }
  return moved;
}

/** 간격 같게. 양 끝 덩어리는 그대로, 사이 빈 거리(테두리 끝↔끝)만 고르게. 3개 이상. */
export function distributeObjects(objs, axis) {
  const items = movableItems(objs);
  if (items.length < 3) return 0;
  const start = (b) => (axis === "h" ? b.x : b.y);
  const size = (b) => (axis === "h" ? b.w : b.h);
  items.sort((p, q) => (start(p.b) + size(p.b) / 2) - (start(q.b) + size(q.b) / 2));
  const lo = start(items[0].b);
  const hi = start(items[items.length - 1].b) + size(items[items.length - 1].b);
  const total = items.reduce((sum, it) => sum + size(it.b), 0);
  const gap = (hi - lo - total) / (items.length - 1);
  let cursor = lo, moved = 0;
  items.forEach(({ members, b }, i) => {
    const want = i === items.length - 1 ? hi - size(b) : cursor;
    const d = want - start(b);
    if (moveUnit(members, axis === "h" ? d : 0, axis === "h" ? 0 : d)) moved += 1;
    cursor = want + size(b) + gap;
  });
  return moved;
}

/** 첫째로 고른 덩어리에 맞춰 가운데 줄 맞춤. axis "y" = 같은 높이(좌우 정렬), "x" = 같은 가로 위치(상하 정렬). */
export function alignToFirst(objs, firstId, axis) {
  const items = movableItems(objs);
  if (items.length < 2) return 0;
  const all = unitsOf(objs).map((members) => ({ members, b: unitBox(members) })).filter((it) => it.b);
  const base = all.find((it) => it.members.some((o) => o.id === firstId)) || all[0];
  const c = (b) => (axis === "y" ? b.y + b.h / 2 : b.x + b.w / 2);
  let moved = 0;
  for (const { members, b } of items) {
    if (members === base.members) continue;
    const d = c(base.b) - c(b);
    if (moveUnit(members, axis === "x" ? d : 0, axis === "y" ? d : 0)) moved += 1;
  }
  return moved;
}

/** 간격 줄이기. 첫째로 고른 덩어리는 그대로, 이웃끼리 테두리 사이 빈 거리를 step(mm)씩 줄인다(0에서 멈춤, 겹친 것은 그대로).
 *  axis "h" = 좌우, "v" = 상하. */
export function tightenObjects(objs, firstId, axis, step = 1) {
  const all = unitsOf(objs).map((members) => ({ members, b: unitBox(members), fixed: !members.every((o) => !o.locked && !o.positionLocked) })).filter((it) => it.b);
  if (all.length < 2) return 0;
  const start = (b) => (axis === "h" ? b.x : b.y);
  const size = (b) => (axis === "h" ? b.w : b.h);
  all.sort((p, q) => (start(p.b) + size(p.b) / 2) - (start(q.b) + size(q.b) / 2));
  let k = all.findIndex((it) => it.members.some((o) => o.id === firstId));
  if (k < 0) k = 0;
  const pos = all.map((it) => start(it.b));
  const shrink = (gap) => (gap > 0 ? Math.max(0, gap - step) : gap);
  for (let i = k + 1; i < all.length; i++) {
    const gap = start(all[i].b) - (start(all[i - 1].b) + size(all[i - 1].b));
    pos[i] = all[i].fixed ? start(all[i].b) : pos[i - 1] + size(all[i - 1].b) + shrink(gap);
  }
  for (let i = k - 1; i >= 0; i--) {
    const gap = start(all[i + 1].b) - (start(all[i].b) + size(all[i].b));
    pos[i] = all[i].fixed ? start(all[i].b) : pos[i + 1] - shrink(gap) - size(all[i].b);
  }
  let moved = 0;
  all.forEach((it, i) => {
    const d = pos[i] - start(it.b);
    if (!it.fixed && moveUnit(it.members, axis === "h" ? d : 0, axis === "h" ? 0 : d)) moved += 1;
  });
  return moved;
}

/* ----- 「5개 고름 · 선 1 · 도형 2 · 글자 2」 ----- */
const KIND_ORDER = ["선", "도형", "글자", "이미지", "기타"];
function kindOf(o) {
  if (LINE_TYPES.includes(o.type) || o.type === "labeler") return "선";
  if (SHAPE_TYPES.includes(o.type)) return "도형";
  if (o.type === "text" || o.type === "formula") return "글자";
  if (o.type === "image" || o.type === "svgAsset") return "이미지";
  return "기타";
}
export function selectionSummary(objs) {
  const counts = new Map();
  for (const o of objs) counts.set(kindOf(o), (counts.get(kindOf(o)) || 0) + 1);
  const parts = KIND_ORDER.filter((k) => counts.get(k)).map((k) => `${k} ${counts.get(k)}`);
  return { total: objs.length, text: [`${objs.length}개 고름`, ...parts].join(" · ") };
}

/* 자세히 모드 칸 이름(짧게) — 말풍선에는 ALIGN_BUTTONS의 전체 이름. 2열 격자 순서는
 * 왼쪽 열 = 가로 방향(왼·가운데·오른), 오른쪽 열 = 세로 방향(위·가운데·아래). */
const SHORT = { left: "왼쪽 맞춤", hcenter: "가로 가운데", right: "오른쪽 맞춤", top: "위 맞춤", vcenter: "세로 가운데", bottom: "아래 맞춤" };
const DETAIL_ORDER = { left: 1, top: 2, hcenter: 3, vcenter: 4, right: 5, bottom: 6 };
// 하나만 골랐을 때(종이에 맞춤)는 시안대로 가운데 두 가지만.
const SINGLE_KEYS = new Set(["hcenter", "vcenter"]);
// 기본 폭(224px)에서 잘리지 않게 짧게, 전문(「종이 가로 가운데로」)은 말풍선(1.7.3 대조 검수 12-03).
const SINGLE_TEXT = { hcenter: "가로 가운데", vcenter: "세로 가운데" };
const SINGLE_FULL = { hcenter: "가로 가운데로", vcenter: "세로 가운데로" };

export function buildArrangeSection(ctx) {
  const { state } = ctx;
  const body = document.createElement("div");
  body.className = "insp-body insp-arrange";

  const count = document.createElement("p");
  count.className = "insp-arrange-count";
  count.dataset.arrangeCount = "";
  body.appendChild(count);

  const bar = document.createElement("div");
  bar.className = "insp-arrange-bar";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "정렬");
  const alignBtns = {};
  const mkBtn = (def, attr, text) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "insp-arrange-btn";
    btn.dataset[attr] = def.key;
    btn.innerHTML = def.icon;
    const label = document.createElement("span");
    label.className = "insp-arrange-text";
    label.textContent = text;
    // 키 글자 자리 — 정렬 키는 아직 정하지 않아 비워 둔다(설계 받으면 채움).
    const kbd = document.createElement("kbd");
    kbd.className = "insp-key";
    kbd.hidden = true;
    btn.append(label, kbd);
    btn.title = def.label;
    btn.setAttribute("aria-label", def.label);
    return btn;
  };
  ALIGN_BUTTONS.forEach((def) => {
    const btn = mkBtn(def, "align", SHORT[def.key]);
    btn.style.setProperty("--detail-order", DETAIL_ORDER[def.key]);
    btn.addEventListener("click", () => run((objs, s2) => alignObjects(objs, def.key, s2.artboard)));
    alignBtns[def.key] = btn;
    bar.appendChild(btn);
  });
  const spacing = [];
  DISTRIBUTE_BUTTONS.forEach((def) => {
    const btn = mkBtn(def, "distribute", def.label);
    btn.dataset.arrangeSpacing = "";
    btn.style.setProperty("--detail-order", 7);
    btn.addEventListener("click", () => run((objs) => distributeObjects(objs, def.key)));
    spacing.push(btn);
    bar.appendChild(btn);
  });
  body.appendChild(bar);

  const section = makeSection("정렬", body);
  section.classList.add("insp-section-arrange");
  section.dataset.inspArrange = "";
  const summary = section.querySelector("summary");

  function run(fn) {
    const s = state.get();
    const ids = s.selectedIds || [];
    if (!ids.length) return;
    const snap = jsonClone(s.objects);
    state.update((s2) => {
      const set = new Set(s2.selectedIds || []);
      const objs = s2.objects.filter((o) => set.has(o.id));
      if (!fn(objs, s2)) return;
      s2.undoStack.push(snap);
      s2.redoStack = [];
    });
  }

  // 캔버스 단축키(한 번만 붙인다). 글 칸·덮는 창·한글 조합 중이면 blocksCanvasShortcut이 막는다.
  if (!arrangeKeysBound) {
    arrangeKeysBound = true;
    window.addEventListener("keydown", (e) => {
      if (blocksCanvasShortcut(e) || e.metaKey || e.repeat) return;
      const axisKey = e.code === "KeyW" ? "w" : e.code === "KeyH" ? "h" : "";
      if (!axisKey) return;
      const plain = !e.ctrlKey && !e.altKey;
      const tighten = e.ctrlKey && e.altKey && !e.shiftKey;
      if (!plain && !tighten) return;
      if ((state.get().selectedIds || []).length < 2) return;
      e.preventDefault();
      const axis = axisKey === "w" ? "x" : "y";
      runCommand(tighten ? `tight-${axis}` : e.shiftKey ? `even-${axis}` : `align-${axisKey === "w" ? "y" : "x"}`);
    });
    // 결정 E01: 왼쪽 도구 칸 「정렬」 묶음(js/tools.js)이 보내는 같은 일. 이름은 AI 이미지 창 정렬과 같다
    // (align-y 좌우 정렬 · align-x 상하 정렬 · even-x/y 등간격 · tight-x/y 간격 줄이기).
    window.addEventListener("5e:arrange-command", (e) => runCommand(e.detail?.cmd));
  }
  function runCommand(cmd) {
    const ids = state.get().selectedIds || [];
    const firstId = ids[0];
    if (cmd === "align-y" || cmd === "align-x") run((objs) => alignToFirst(objs, firstId, cmd === "align-y" ? "y" : "x"));
    else if (cmd === "even-x" || cmd === "even-y") run((objs) => distributeObjects(objs, cmd === "even-x" ? "h" : "v"));
    else if (cmd === "tight-x" || cmd === "tight-y") run((objs) => tightenObjects(objs, firstId, cmd === "tight-x" ? "h" : "v"));
    else return;
    window.dispatchEvent(new CustomEvent("5e:arrange-ran", { detail: { cmd } }));
  }

  /** populate()가 부른다. 고른 것이 없으면 숨김. */
  function syncArrange(selectedObjects) {
    if (!selectedObjects.length) { section.style.display = "none"; return; }
    section.style.display = "";
    const units = selectionUnitCount(selectedObjects);
    const single = units === 1;
    summary.textContent = single ? "종이에 맞춤" : "정렬";
    count.style.display = selectedObjects.length > 1 ? "" : "none";
    if (selectedObjects.length > 1) {
      const { total, text } = selectionSummary(selectedObjects);
      count.innerHTML = "";
      const b = document.createElement("b");
      b.textContent = `${total}개`;
      count.append(b, document.createTextNode(text.slice(String(total).length + 1)));
    }
    spacing.forEach((btn) => { btn.style.display = units >= 3 ? "" : "none"; });
    ALIGN_BUTTONS.forEach((def) => {
      const btn = alignBtns[def.key];
      btn.style.display = !single || SINGLE_KEYS.has(def.key) ? "" : "none";
      const text = single ? SINGLE_TEXT[def.key] || SHORT[def.key] : SHORT[def.key];
      btn.querySelector(".insp-arrange-text").textContent = text;
      const label = single ? `종이 ${SINGLE_FULL[def.key] || text}` : def.label;
      btn.title = label;
      btn.setAttribute("aria-label", label);
    });
  }

  return { secArrange: section, syncArrange };
}
