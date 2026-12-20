import { previewStorage as localStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
import { coveringApp } from './app-lock.js?v=1.7.0-four-session-integration';
/* ===== PLATFORM =====
 * Mac과 Windows는 수식키 규칙이 다르다. 이 파일이 그 차이를 한곳에 모은다.
 *
 *  - 단축키(저장·되돌리기 등):  Windows = Ctrl,  Mac = Command(⌘)
 *  - 마우스 보조동작(각도 스냅): Windows = Ctrl,  Mac = Option(⌥)
 *    → Mac에서 Ctrl+클릭은 OS가 '우클릭'으로 가로채므로 Ctrl을 쓰면 안 된다.
 *
 * 규칙을 각 파일에 흩어 두면 새 기능마다 한쪽 플랫폼이 조용히 깨지므로,
 * 판별은 반드시 아래 헬퍼를 거친다.
 */

// userAgentData가 있으면 그쪽이 정확하고(platform이 deprecated), 없으면 구형 경로로 떨어진다.
const _nativePlatform =
  (typeof navigator !== "undefined" && (navigator.userAgentData?.platform || navigator.platform)) ||
  "";
const SHORTCUT_PLATFORM_KEY = "5e.shortcutPlatform";
const SHORTCUT_PLATFORMS = new Set(["auto", "mac", "windows"]);
let shortcutPlatform = "auto";
try { shortcutPlatform = localStorage.getItem(SHORTCUT_PLATFORM_KEY) || "auto"; } catch (_) { /* ignore */ }
if (!SHORTCUT_PLATFORMS.has(shortcutPlatform)) shortcutPlatform = "auto";
let IS_MAC = shortcutPlatform === "mac" || (shortcutPlatform === "auto" && /mac/i.test(_nativePlatform));

/** 단축키용 수식키: Mac이면 ⌘, 그 외엔 Ctrl. */
function modKey(e) {
  return IS_MAC ? e.metaKey : e.ctrlKey;
}

/** 마우스 보조동작(각도 스냅·직선 고정 등)용 수식키.
 *  양쪽을 다 받아들인다 — Windows 사용자는 익숙한 Ctrl을, Mac 사용자는 Ctrl이
 *  우클릭으로 먹히므로 Option(⌥)을 쓴다. 둘 다 허용하면 플랫폼 분기 없이 통한다. */
function snapKey(e) {
  return !!(e.altKey || e.ctrlKey);
}

/** 화면에 보여줄 수식키 이름. 안내 문구·툴팁에 쓴다. */
let MOD_LABEL = IS_MAC ? "⌘" : "Ctrl";
let ALT_LABEL = IS_MAC ? "⌥" : "Alt";
let SNAP_LABEL = IS_MAC ? "⌥" : "Ctrl";

function getShortcutPlatform() { return shortcutPlatform; }

function setShortcutPlatform(value) {
  shortcutPlatform = SHORTCUT_PLATFORMS.has(value) ? value : "auto";
  IS_MAC = shortcutPlatform === "mac" || (shortcutPlatform === "auto" && /mac/i.test(_nativePlatform));
  MOD_LABEL = IS_MAC ? "⌘" : "Ctrl";
  ALT_LABEL = IS_MAC ? "⌥" : "Alt";
  SNAP_LABEL = IS_MAC ? "⌥" : "Ctrl";
  try { localStorage.setItem(SHORTCUT_PLATFORM_KEY, shortcutPlatform); } catch (_) {}
  document.documentElement?.setAttribute("data-shortcut-platform", IS_MAC ? "mac" : "windows");
  if (typeof window !== "undefined" && typeof CustomEvent !== "undefined") {
    window.dispatchEvent(new CustomEvent("5e:shortcut-platform-change", { detail: { mode: shortcutPlatform, isMac: IS_MAC } }));
  }
  return shortcutPlatform;
}

function shortcutKey(e) {
  return /^Key[A-Z]$/.test(e.code || "") ? e.code.slice(3).toLowerCase() : String(e.key || "").toLowerCase();
}

// 글을 쓰는 칸인가. 체크칸·라디오·슬라이더·단추·색 고르기는 누른 뒤 초점이 남아도 글 칸이 아니다 —
// 크롬 계열은 이런 칸을 누르면 초점이 거기 남아, 그 뒤 ⌘Z·도구 키가 먹지 않았다(F031). AI 편집 단축키가 쓴다.
const NON_TEXT_INPUT = /^(checkbox|radio|range|button|submit|reset|color|file|image)$/i;
function isTextEntryTarget(target) {
  const field = target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
  if (!field) return false;
  return !(field.tagName === 'INPUT' && NON_TEXT_INPUT.test(field.type || ''));
}

function isEditingTarget(target) {
  return !!target && (/^(INPUT|TEXTAREA|SELECT|OPTION)$/.test(target.tagName) || target.isContentEditable === true);
}

// 한글 입력기 상태의 키(isComposing · keyCode 229)를 「글자 조합 중」으로 볼지(10-24 사용자 요구: 단축키는 한글 상태와 상관없이 무조건 작동).
// - ⌘·Ctrl·⌥를 함께 누른 키는 글자 조합이 아니다 → 단축키로 처리.
// - 글 입력 칸(입력란·글상자 편집)이 아닌 곳의 키는 한글 입력기 상태라도 조합할 글이 없다 → 단축키로 처리(Safari는 이때도 229를 보낸다).
// - 글 입력 칸 안에서 조합 중인 키만 글자 입력에 맡긴다.
function isComposingKey(e) {
  if (!e || !(e.isComposing || e.keyCode === 229)) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  return isEditingTarget(e.target);
}

// 출제 칸·조판 창이 그림 화면을 덮고 있을 때도 「막힌 상태」다. 그림 화면 잠금(inert)은 키 입력을 막지 못해서,
// 칸이 열려 있어도 ⌘Z·Delete·방향키·⌘V가 뒤에 숨은 그림을 바꾸던 것(H3).
function hasBlockingModal() {
  if (coveringApp()) return true;
  if (document.getElementById('start-screen')) return true; // 시작 창이 떠 있는 동안 그림 단축키 막기
  // 오브젝트 창(.ow-back)은 modal-overlay 모양을 쓰지 않지만 화면을 덮는 창이다 — 떠 있으면 뒤 그림 단축키(E·Delete·⌘Z…)를 막는다(F072).
  if ([...document.querySelectorAll('.ow-back:not([hidden])')].some((back) => back.getClientRects().length > 0)) return true;
  const persistentLiteEditor = document.documentElement?.dataset.mode === 'lite'
    && document.documentElement?.dataset.liteResultMode === 'edit';
  return [...document.querySelectorAll('.modal-overlay:not([hidden]):not([inert])')]
    .some((overlay) => !(persistentLiteEditor && overlay.id === 'ai-image-panel'));
}

function blocksCanvasShortcut(e) {
  return !!e.defaultPrevented || isComposingKey(e) || isEditingTarget(e.target) ||
    hasBlockingModal();
}

/** "Ctrl+S"·"Alt+P" 같은 구조화된 단축키 문자열을 현재 플랫폼 표기로 바꾼다.
 *  Mac 관례대로 ⌘·⌥ 뒤의 '+'는 떼고 붙여 쓴다(⌘S, ⌥P). */
// 12-03 F095: 키 조합을 한 덩어리로 읽어 한 가지 표기로 — 맥 ⌃⌥⇧⌘ 기호(애플 순서), 윈도우 Ctrl+Alt+Shift+.
// 예전에는 기호를 하나씩 바꿔 「⌥⌘4」가 맥에서 「Alt+⌘4」, 「⇧⌘Z」가 윈도우에서 「⇧Ctrl+Z」로 섞여 나왔다.
const KEY_MOD_SYMBOL = { "⌘": "cmd", "⌥": "alt", "⇧": "shift", "⌃": "ctrl" };
const KEY_MOD_WORD = { ctrl: "cmd", control: "cmd", cmd: "cmd", command: "cmd", alt: "alt", option: "alt", opt: "alt", shift: "shift" };
const KEY_COMBO_RE = /((?:(?:⌘|⌥|⇧|⌃)\s*\+?\s*|(?:Ctrl|Control|Cmd|Command|Alt|Option|Opt|Shift)\s*\+\s*)+)(F\d{1,2}(?![\p{L}\p{N}])|Space|Enter|Return|Tab|Esc|Escape|PageUp|PageDown|Delete|Backspace|Home|End|[A-Za-z0-9](?![\p{L}\p{N}])|[↩⌫⌦↑↓←→\[\]\\\/,.;'=\-−+`])/gu;
function formatKeyCombo(mods, key) {
  if (IS_MAC) {
    const order = [["ctrl", "⌃"], ["alt", "⌥"], ["shift", "⇧"], ["cmd", "⌘"]];
    const k = key === "Enter" || key === "Return" ? "↩" : key;
    return order.filter(([m]) => mods.has(m)).map(([, c]) => c).join("") + k;
  }
  const order = [["cmd", "Ctrl"], ["ctrl", "Ctrl"], ["alt", "Alt"], ["shift", "Shift"]];
  const seen = new Set(), parts = [];
  for (const [m, w] of order) if (mods.has(m) && !seen.has(w)) { seen.add(w); parts.push(w); }
  const k = key === "↩" || key === "Return" ? "Enter" : key;
  return [...parts, k].join("+");
}
function keyLabel(text) {
  if (!text) return text;
  const source = String(text);
  const trimmed = source.trim();
  if (trimmed === "⌘" || trimmed === "Ctrl") return source.replace(trimmed, IS_MAC ? "⌘" : "Ctrl");
  if (trimmed === "⌥" || trimmed === "Alt") return source.replace(trimmed, IS_MAC ? "⌥" : "Alt");
  let out = source.replace(KEY_COMBO_RE, (all, modRun, key) => {
    const mods = new Set();
    for (const m of modRun.matchAll(/⌘|⌥|⇧|⌃|Ctrl|Control|Cmd|Command|Alt|Option|Opt|Shift/gu)) {
      const t = m[0];
      const v = KEY_MOD_SYMBOL[t] || KEY_MOD_WORD[t.toLowerCase()];
      // 맥 ⌃는 진짜 Control 키 — 윈도우에서도 Ctrl.
      if (v) mods.add(t === "⌃" ? "ctrl" : v);
    }
    return mods.size ? formatKeyCombo(mods, key) : all;
  });
  // 「⌘:」「Ctrl:」처럼 뒤에 키가 없는 설명 글
  out = out.replace(/(⌘|\bCtrl)(?=\s*:)/g, IS_MAC ? "⌘" : "Ctrl").replace(/(⌥|\bAlt)(?=\s*:)/g, IS_MAC ? "⌥" : "Alt");
  return out;
}

/** 문서 전체를 훑어 눈에 보이는 Ctrl/Alt/⌘/⌥ 단축키 표기를 현재 플랫폼으로 바꾼다.
 *  텍스트 노드와 툴팁용 속성만 건드리고, 코드는 손대지 않는다. */
function localizeShortcutLabels(root = document.body) {
  if (!root) return;
  const ATTRS = ["title", "aria-label", "placeholder", "data-tip"];
  root.querySelectorAll("*").forEach((el) => {
    if (el.closest?.("[data-shortcut-label-fixed]")) return;
    ATTRS.forEach((a) => {
      const v = el.getAttribute && el.getAttribute(a);
      const localized = v && /(Ctrl|⌘|Alt|⌥|⇧)/.test(v) ? keyLabel(v) : v;
      if (localized && localized !== v) el.setAttribute(a, localized);
    });
  });
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeValue && /(Ctrl|⌘|Alt|⌥|⇧)/.test(n.nodeValue) && !n.parentElement?.closest?.("[data-shortcut-label-fixed]")) hits.push(n);
  }
  hits.forEach((n) => {
    const localized = keyLabel(n.nodeValue);
    if (localized !== n.nodeValue) n.nodeValue = localized;
  });
}

export { IS_MAC, modKey, snapKey, keyLabel, localizeShortcutLabels, MOD_LABEL, ALT_LABEL, SNAP_LABEL, shortcutKey, isEditingTarget, isTextEntryTarget, isComposingKey, hasBlockingModal, blocksCanvasShortcut, getShortcutPlatform, setShortcutPlatform, SHORTCUT_PLATFORM_KEY };
