/* ===== 오른쪽 속성 칸 「자세히 ↔ 아이콘만」 두 모드 (1.7.3, 승인 시안 속성칸두모드.html) =====
 *   · 머리줄 오른쪽 [☰ 자세히 | ▦ 아이콘] 두 칸 단추. 처음은 자세히, 고른 모드는 기억한다.
 *   · 자세히: 지금처럼 칸 제목·이름표가 다 보이고, 키가 있는 단추는 오른쪽에 키 글자(늘).
 *   · 아이콘만: 칸 제목과 이름표 대신 작은 아이콘. 마우스를 올리면 말풍선 「이름 · 키」.
 *     칸은 늘 펼친 상태(접기는 자세히에만). 값 칸·색 칸·슬라이더는 두 모드 모두 그대로.
 *   · 모드는 칸 전체(정렬·선·면·글자·보호·레이어…)에 같이 적용 — CSS가 #panel-right[data-insp-mode]로 바꾼다.
 *   · 머리줄 제목: 아무것도 안 골랐으면 「속성」, 여러 개면 「n개 선택」, 하나면 그 종류 이름.
 *   · ⌘K 「속성 칸 자세히/아이콘만 바꾸기」는 5e:inspector-mode-toggle 이벤트로 바꾼다. */

import { previewStorage } from "../preview-storage.js?v=1.7.0-four-session-integration";

import { IS_MAC } from "../platform.js?v=1.7.0-four-session-integration";
export const MODE_KEY = "5e.inspector.mode";
export const MODES = ["detail", "icons"];

/* 이름표 → 아이콘(아이콘만 모드). 표에 없으면 한 글자(「라·파·진」처럼 뜻이 안 보이는 것) 대신
 * 작은 점만 두고 이름은 말풍선으로만 보인다(1.7.3 대조 검수 12-03). */
const LABEL_ICONS = {
  "선 색": "▭", "면 색": "▣", "진하기": "◐", "선 굵기": "≡", "채우기 없음": "⊘", "채우기 종류": "▦",
  "글꼴": "Aa", "크기": "pt", "굵게": "B", "기울임": "I", "흰 테두리": "◌", "세로쓰기": "⇣", "자간": "↔", "장평": "⇔",
  "위치 고정": "⌖", "오브젝트 잠금": "🔒︎", "화살표 종류": "→", "화살표": "→", "각도": "∠", "선 종류": "┄",
  "라벨": "ⓐ", "라벨 크기": "ⓐ", "파장(mm)": "∿", "진폭(mm)": "↕", "직선부(파장 대비)": "⟶", "회전": "↻", "투명도": "◑",
};
export const LABEL_ICON_FALLBACK = "•";
export function labelIcon(text) { return LABEL_ICONS[text] || LABEL_ICON_FALLBACK; }

const TYPE_NAMES = {
  line: "직선", polyline: "꺾은선", curve: "곡선", rect: "사각형", ellipse: "타원", triangle: "삼각형",
  text: "텍스트", formula: "수식", image: "이미지", svgAsset: "그림", labeler: "지시선 라벨", node: "점",
  gauge: "자·각도기", anglearc: "각도", coordplane: "좌표평면", funcgraph: "함수 그래프", spring: "용수철",
  pendulum: "진자", apparatus: "기구", optics: "광학", solid3d: "입체",
};

export function headTitle(selectedObjects, { grouped = false } = {}) {
  if (!selectedObjects.length) return "속성";
  if (grouped) return "묶음";
  if (selectedObjects.length > 1) return `${selectedObjects.length}개 선택`;
  if(selectedObjects[0].type==="spring" && selectedObjects[0].springStyle==="line")return "실";
  return TYPE_NAMES[selectedObjects[0].type] || "오브젝트";
}

export const isMac = () => IS_MAC; // 12-11 A22: platform.js 판별
/** 키 글자 표기: 맥 ⇧G / 윈도우 Shift+G */
export function keyLabel(key, { shift = false } = {}) {
  return shift ? (isMac() ? "⇧" + key : "Shift+" + key) : key;
}

/** 단추에 「아이콘 · 이름 · 키」 구조를 넣는다(자세히 = 이름+키, 아이콘만 = 아이콘). */
export function decorateKeyButton(btn, { icon = "", iconSvg = "", text, key = "" }) {
  btn.classList.add("insp-key-btn");
  btn.textContent = "";
  const ico = document.createElement("span");
  ico.className = "insp-btn-ico";
  ico.setAttribute("aria-hidden", "true");
  if (iconSvg) ico.innerHTML = iconSvg; else ico.textContent = icon;
  const label = document.createElement("span");
  label.className = "insp-btn-text";
  label.textContent = text;
  btn.append(ico, label);
  if (key) {
    const kbd = document.createElement("kbd");
    kbd.className = "insp-key";
    kbd.textContent = key;
    btn.appendChild(kbd);
  }
  btn.title = key ? `${text} · ${key}` : text;
  btn.setAttribute("aria-label", text);
}

function readMode() {
  try { const v = previewStorage.getItem(MODE_KEY); return MODES.includes(v) ? v : "detail"; }
  catch (_) { return "detail"; }
}
function saveMode(mode) {
  try { previewStorage.setItem(MODE_KEY, mode); } catch (_) { /* 기억 못 해도 화면은 바뀐다 */ }
}

export function initInspectorMode() {
  const panel = document.getElementById("panel-right");
  if (!panel) return { setTitle() {} };
  let mode = readMode();
  let title = "속성";

  const toggle = document.createElement("span");
  toggle.className = "insp-mode-toggle";
  toggle.setAttribute("role", "group");
  toggle.setAttribute("aria-label", "속성 칸 보기");
  const btns = {};
  for (const [value, glyph, text] of [["detail", "☰", "자세히"], ["icons", "▦", "아이콘"]]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "insp-mode-btn";
    b.dataset.inspModeBtn = value;
    b.title = value === "detail" ? "자세히 — 글자와 단축키" : "아이콘만 — 말풍선에 이름·키";
    b.innerHTML = `<span aria-hidden="true">${glyph}</span><span class="insp-mode-text">${text}</span>`;
    b.setAttribute("aria-label", value === "detail" ? "자세히" : "아이콘만");
    b.addEventListener("click", () => apply(value));
    btns[value] = b;
    toggle.appendChild(b);
  }
  // 머리줄이 없는 화면(좁은 서랍·Lite)에서는 속성 칸 맨 위에 둔다.
  const fallbackBar = document.createElement("div");
  fallbackBar.className = "insp-mode-bar";
  const titleFallback = document.createElement("span");
  titleFallback.className = "insp-mode-title";
  fallbackBar.appendChild(titleFallback);

  function place() {
    const head = panel.querySelector(":scope > .pf-head");
    const headShown = head && getComputedStyle(head).display !== "none";
    if (headShown) {
      const collapse = head.querySelector(".panel-visibility-toggle");
      if (toggle.parentElement !== head || toggle.nextElementSibling !== collapse) head.insertBefore(toggle, collapse || null);
      fallbackBar.remove();
    } else {
      const inspector = document.getElementById("inspector");
      if (inspector && fallbackBar.parentElement !== inspector) inspector.prepend(fallbackBar);
      if (toggle.parentElement !== fallbackBar) fallbackBar.appendChild(toggle);
    }
    paintTitle();
  }
  function paintTitle() {
    const head = panel.querySelector(":scope > .pf-head .pf-title");
    if (head && head.textContent !== title) head.textContent = title;
    titleFallback.textContent = title;
  }

  /* 아이콘만: 접힌 칸도 늘 펼친다(돌아오면 원래대로). 이름표에 아이콘·말풍선을 단다. */
  function syncSections() {
    for (const d of panel.querySelectorAll("details.insp-section")) {
      if (mode === "icons") {
        if (!("prevOpen" in d.dataset)) d.dataset.prevOpen = d.open ? "1" : "0";
        if (!d.open) d.open = true;
      } else if ("prevOpen" in d.dataset) {
        d.open = d.dataset.prevOpen === "1";
        delete d.dataset.prevOpen;
      }
    }
  }
  function decorateLabels() {
    for (const lbl of panel.querySelectorAll(".insp-field-label")) {
      const text = (lbl.textContent || "").trim();
      if (!text) continue;
      if (lbl.dataset.iconFor !== text) {
        lbl.dataset.icon = labelIcon(text);
        lbl.dataset.iconFor = text;
      }
      const row = lbl.closest(".insp-row, .cp-palette, .cp-bar-row") || lbl;
      if (!row.title || row.dataset.autoTitle === "1") { row.title = text; row.dataset.autoTitle = "1"; }
    }
  }
  let queued = false;
  function refresh() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; decorateLabels(); if (mode === "icons") syncSections(); });
  }

  function apply(next, { persist = true } = {}) {
    mode = MODES.includes(next) ? next : "detail";
    panel.dataset.inspMode = mode;
    for (const [value, b] of Object.entries(btns)) {
      const on = value === mode;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", String(on));
    }
    if (persist) saveMode(mode);
    decorateLabels();
    syncSections();
  }

  // 아이콘만일 때는 칸 제목을 눌러도 접히지 않는다.
  panel.addEventListener("click", (e) => {
    if (mode === "icons" && e.target instanceof Element && e.target.matches("summary.insp-summary")) e.preventDefault();
  }, true);
  window.addEventListener("5e:inspector-mode-toggle", () => apply(mode === "detail" ? "icons" : "detail"));
  new MutationObserver(refresh).observe(panel, { childList: true, subtree: true });
  const app = panel.closest(".app");
  if (app) new MutationObserver(() => requestAnimationFrame(place)).observe(app, { attributes: true, attributeFilter: ["class", "data-right-collapsed"] });
  window.addEventListener("5e:view-mode-change", () => requestAnimationFrame(place));
  window.addEventListener("resize", () => requestAnimationFrame(place));

  apply(mode, { persist: false });
  place();
  requestAnimationFrame(place);

  return {
    setTitle(next) { title = next || "속성"; paintTitle(); },
    getMode: () => mode,
  };
}
