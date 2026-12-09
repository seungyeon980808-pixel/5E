import { openShortcutDialog } from "./shortcut-dialog.js?v=1.7.0-four-session-integration";
import { escapeHtml } from "./html-escape.js?v=1.7.0-four-session-integration";
import { initSettingsShortcuts } from './settings-shortcuts.js?v=1.7.0-four-session-integration';
import { COLOR_MODES, COLOR_MODE_LABELS, getColorMode, setColorMode, syncThemeButton } from './color-mode.js?v=1.7.0-four-session-integration';
import { previewStorage as localStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
import {
  GEMINI_IMAGE_MODEL_CHOICES,
  getAiProvider,
  setAiProvider,
  getGeminiApiKey,
  setGeminiApiKey,
  getGeminiImageModel,
  setGeminiImageModel,
  createGeminiEngineAi,
} from './gemini-provider.js?v=1.7.0-four-session-integration';
/* ===== SETTINGS (설정 dropdown + 기본값 설정 modal) ===== */
//
// 도구 기본값은 새 객체 생성용, 격자는 환경 설정용이다. 입력 중에는 미리보기만
// 갱신하며 저장에 성공한 값만 적용한다. mm 기반 저장과 기존 백업 형식은 유지한다.

import {
  TEXT_FONTS,
  TEXT_STYLES,
  DEFAULT_TEXT_FONT,
  DEFAULT_TEXT_SIZE_MM,
  mmToPt,
  ptToMm,
  MIN_TEXT_PT,
} from "./state.js?v=1.7.0-four-session-integration";
import { registerTopMenu } from "./top-menu.js?v=1.7.0-four-session-integration";
import { showAlert, showConfirm } from "./ui-dialogs.js?v=1.7.0-four-session-integration";
import {
  PREVIEW_BG_KEY,
  loadPreviewBackgrounds,
  addPreviewBackground,
  removePreviewBackground,
} from "./preview-backgrounds.js?v=1.7.0-four-session-integration";
// 전체 백업(요구 3): 개인 설정·라이브러리와 함께 '현재 프로젝트(그림·페이지)'도 한 파일에
// 담기 위해 프로젝트 직렬화/복원 함수를 재사용한다(project-io는 settings를 import하지 않아
// 순환 없음).
import { serialize as serializeProject, applyLoaded, migrate as migrateProject } from "./project-io.js?v=1.7.0-four-session-integration";
// 퍼스널 라이브러리는 이제 IndexedDB에 산다(localStorage 아님). 백업은 이 함수들로 왕복하고,
// hasLibraryItems는 "덮어쓰기 전 확인"(감사 finding 1)의 판단 근거로 쓴다 —
// localStorage를 봐서는 IDB에 든 실제 항목 유무를 알 수 없기 때문이다.
// importLibraryString은 내부에서 renderLibrary까지 처리하므로 별도 재렌더 호출이 필요 없다(finding 2).
import { exportLibraryString, importLibraryString, hasLibraryItems } from "./personal-objects.js?v=1.7.0-four-session-integration";
// 전체 백업은 ZIP으로(이미지를 base64→바이너리 분리). 복원은 옛 단일 JSON도 자동 감지.
import { buildBackupZip, parseBackupZip, isZip } from "./backup-zip.js?v=1.7.0-four-session-integration";
import { getShortcutPlatform, setShortcutPlatform, localizeShortcutLabels, SHORTCUT_PLATFORM_KEY } from "./platform.js?v=1.7.0-four-session-integration";

// initSettings(state)에서 주입 — 전체 백업 저장/복원이 현재 프로젝트를 직렬화·적용할 때 쓴다.
let _state = null;

/* ----- defaults schema + localStorage load/save ----- */
import { DEFAULTS_KEY, loadDefaults, finiteDefault } from './tool-defaults.js?v=1.7.0-four-session-integration';
import { MULTI_PLACE_KEY, MULTI_PLACE_CHOICES, getMultiPlace, setMultiPlace } from "./ai-multi-place.js?v=1.7.0-four-session-integration";
export { loadDefaults, getToolTextDefaults, applyToolDefaultsToNewObject } from './tool-defaults.js?v=1.7.0-four-session-integration';

function ensureSettingsStyles() {
  if (document.getElementById("settings-styles")) return;
  const link = document.createElement("link");
  link.id = "settings-styles";
  link.rel = "stylesheet";
  const url = new URL("../css/settings.css", import.meta.url);
  url.search = new URL(import.meta.url).search;
  link.href = url.href;
  document.head.append(link);
}

function containSettingsFocus(overlay) {
  overlay.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const fields = [...overlay.querySelectorAll('button, input, select, summary, [tabindex="0"]')]
      .filter(element => !element.disabled && element.getClientRects().length);
    if (!fields.length) return;
    const first = fields[0], last = fields.at(-1);
    if (event.shiftKey && (document.activeElement === first || !overlay.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !overlay.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
  });
}

function applyGridDefaults(d) {
  const grid = {
    visible: !!d.gridVisible,
    opacity: finiteDefault(d.gridOpacity, 3, 1, 10),
    interval: finiteDefault(d.gridInterval, 10, 1),
  };
  _state?.update(s => { Object.assign(s.grid, grid); });
  const button = document.getElementById("grid-btn");
  button?.classList.toggle("is-active", grid.visible);
  button?.setAttribute("aria-pressed", String(grid.visible));
  const detail = document.getElementById("grid-detail");
  if (detail) detail.hidden = !grid.visible;
  const opacity = document.getElementById("grid-opacity");
  if (opacity) opacity.value = grid.opacity;
  const interval = document.getElementById("grid-interval");
  if (interval) interval.value = grid.interval;
}
// 저장공간 부족(QuotaExceededError) 등으로 setItem이 실패할 수 있다 — 예외가
// 그대로 전파되면 호출자(저장 버튼 클릭 핸들러)의 나머지 코드(hideModal 등)까지
// 멈춰 버튼이 무반응·무안내로 죽는다. boolean을 반환해 호출자가 안내할 수 있게 한다.
function saveDefaults(d) {
  try {
    localStorage.setItem(DEFAULTS_KEY, JSON.stringify(d));
    return true;
  } catch (_) {
    return false;
  }
}

/* ----- settings file I/O (백업/복원) ----- */
//
// 비설치형 웹앱이라 브라우저 캐시(localStorage)를 지우면 개인 설정이 사라진다.
// 여기서 개인 설정 키들을 JSON 파일로 내보내고(다운로드) 다시 불러온다(복원).
// 다운로드/파일입력 관습은 project-io.js와 동일(Blob + <a download>, <input type=file>).
//
// PERSONAL_KEYS: settings.js와 앱이 관리하는 "개인 설정" localStorage 키 목록.
//   - DEFAULTS_KEY("phyDraw.defaults") : 기본값 설정 모달이 관리
//   - "theme"                          : 흑백/라이트 모드(main.js가 관리)
// 존재하는 키만 내보낸다(값이 없는 키는 파일에 포함하지 않는다).
const THEME_KEY = "theme";
const PERSONAL_OBJECTS_KEY = "5e.personalObjects"; // 퍼스널 오브젝트 라이브러리
const SUBJECT_KEY = "5e.subject";                   // 선택 과목(테마)
const SCREEN_KEY = "5e.screenSize";                 // 환경 설정: 화면 크기 프리셋
const REF_MEMO_KEY = "5e.refmemo";                  // 참고 창의 문항별 메모
// 오브젝트 창(10-24 시안 20)의 별표·분류 — 이 컴퓨터에 저장하고 백업 파일에 포함한다(10-24 결정 11).
const OBJECT_FAVORITES_KEY = "5e.objectFavorites.v1";   // 도구 별표(subject-objects.js)
const ASSET_FAVORITES_KEY = "5e.assetFavorites.v1";     // 그림 별표(object-window.js)
const PERSONAL_CATEGORIES_KEY = "5e.personalCategories.v1"; // 내 오브젝트 분류 목록(object-window.js)
const OBJECT_LIST_KEYS = new Set([OBJECT_FAVORITES_KEY, ASSET_FAVORITES_KEY, PERSONAL_CATEGORIES_KEY]);
const PERSONAL_KEYS = [MULTI_PLACE_KEY, DEFAULTS_KEY, THEME_KEY, PERSONAL_OBJECTS_KEY, SUBJECT_KEY, PREVIEW_BG_KEY, SCREEN_KEY, REF_MEMO_KEY, SHORTCUT_PLATFORM_KEY, OBJECT_FAVORITES_KEY, ASSET_FAVORITES_KEY, PERSONAL_CATEGORIES_KEY];

/* ----- 환경 설정: 화면 크기 프리셋(글씨·패널 스케일) -----
 * :root[data-screen] 를 바꾸면 style.css의 --ui-zoom(=body zoom)이 전환된다. */
const SCREEN_PRESETS = [
  { id: "small", label: "80%" },
  { id: "medium", label: "90%" },
  { id: "large", label: "100%" },
  { id: "wide", label: "110%" },
];
const SCREEN_SIZES = new Set(SCREEN_PRESETS.map((preset) => preset.id));
const DEFAULT_SCREEN = "large";
export function loadScreenSize() {
  let v = DEFAULT_SCREEN;
  try { v = localStorage.getItem(SCREEN_KEY) || DEFAULT_SCREEN; } catch (_) { /* ignore */ }
  return SCREEN_SIZES.has(v) ? v : DEFAULT_SCREEN;
}
export function applyScreenSize(value) {
  const v = SCREEN_SIZES.has(value) ? value : DEFAULT_SCREEN;
  document.documentElement.setAttribute("data-screen", v);
  try { localStorage.setItem(SCREEN_KEY, v); } catch (_) { /* ignore */ }
  return v;
}

// 파일 안의 마커/버전 — 불러오기 시 프로젝트 파일 등 다른 JSON과 구분하고
// 스키마 검증에 쓴다. 앱 UI 버전과는 별개다.
const SETTINGS_FILE_KIND = "5E-settings";
const SETTINGS_FILE_VERSION = "1";

// 파일명: 5E-settings-YYYYMMDD.json
function settingsFilename() {
  const now = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`;
  return `5E-settings-${stamp}.json`;
}
// 프로젝트까지 포함한 '전체 백업' 파일명: 5E-backup-YYYYMMDD.json
function backupFilename() {
  const now = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`;
  return `5E-backup-${stamp}.zip`;
}

// 현재 개인 설정을 모아 파일 페이로드로 만든다(존재하는 키만 포함).
// keys를 넘기면 그 키만 포함(설정 저장 위젯의 항목 선택).
function collectSettings(keys = PERSONAL_KEYS) {
  const data = {};
  for (const key of keys) {
    // 퍼스널 라이브러리는 IDB에 있으므로 localStorage 대신 전용 게터로 읽는다.
    const raw = key === PERSONAL_OBJECTS_KEY ? exportLibraryString() : localStorage.getItem(key);
    if (raw === null || raw === undefined) continue;
    data[key] = raw;   // 원본 문자열 그대로 보존(정확한 왕복 보장)
  }
  return {
    app: "5E",
    kind: SETTINGS_FILE_KIND,
    version: SETTINGS_FILE_VERSION,
    savedAt: new Date().toISOString(),
    data,
  };
}

/* 저장 위치 지정: 브라우저가 지원하면(크롬/엣지) 폴더·파일명을 고르는 저장
 * 대화상자를 띄우고, 아니면 기존처럼 다운로드 폴더로 내려받는다. */
// Blob을 저장 위치 지정(또는 다운로드 폴백)으로 내려받는다. ZIP 백업/JSON 설정 공용.
async function saveBlobWithPicker(blob, filename, { desc = "5E 파일", mime = "application/octet-stream", ext = ".bin" } = {}) {
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: desc, accept: { [mime]: [ext] } }],
      });
      const w = await handle.createWritable();
      await w.write(blob);
      await w.close();
      return true;
    } catch (err) {
      if (err && err.name === "AbortError") return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

async function saveJsonWithPicker(json, filename) {
  const blob = new Blob([json], { type: "application/json" });
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: "5E 설정 파일", accept: { "application/json": [".json"] } }],
      });
      const w = await handle.createWritable();
      await w.write(blob);
      await w.close();
      return true;
    } catch (err) {
      if (err && err.name === "AbortError") return false; // 사용자가 취소
      // 실패 시 다운로드 폴백
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/* 설정 저장 위젯: 무엇을 저장할지 고르고 → 저장 위치 지정 */
const EXPORT_CHOICES = [
  { key: DEFAULTS_KEY,          label: "도구 기본값·격자 설정" },
  { key: THEME_KEY,             label: "화면 테마 (다크/화이트)" },
  { key: SUBJECT_KEY,           label: "과목 선택" },
  { key: SCREEN_KEY,            label: "환경 설정 (화면 크기)" },
  { key: SHORTCUT_PLATFORM_KEY, label: "환경 설정 (단축키 운영체제)" },
  { key: PERSONAL_OBJECTS_KEY,  label: "퍼스널 오브젝트 라이브러리" },
  { key: PREVIEW_BG_KEY,        label: "인쇄 비교 배경 이미지" },
  { key: REF_MEMO_KEY,          label: "참고 창 문항별 메모" },
  { key: OBJECT_FAVORITES_KEY,  label: "오브젝트 별표 (도구)" },
  { key: ASSET_FAVORITES_KEY,   label: "오브젝트 별표 (그림)" },
  { key: PERSONAL_CATEGORIES_KEY, label: "내 오브젝트 분류" },
];

/* ===== 환경 설정 대화상자 (탭) =====
 * 설정이 늘어나 한 판에 담기 어려워져 탭으로 나눴다. 각 탭은 "이미 있는 기능"을
 * 제자리에 모으는 것이 원칙 — 여기서 새 설정을 발명하지 않는다. 아직 채울 것이
 * 없는 탭은 비워 두지 말고 무엇이 들어올지 적어 둔다(빈 탭이 제일 나쁘다).
 *
 * 기존 대화상자(오브젝트 설정·백업·복원)는 복제하지 않고 드롭다운의 원래 버튼을
 * 눌러 재사용한다 — 배선이 한 곳에만 있어야 어긋나지 않는다. */
const PREF_TABS = [
  { id: "screen",  label: "화면" },
  { id: "tools",   label: "편집 도구" },
  { id: "storage", label: "저장" },
  { id: "library", label: "라이브러리" },
  { id: "ai", label: "AI 이미지" },
];

function prefStyles() {
  return `
    .pref-modal { width:min(var(--settings-dialog-max-width), calc(100vw - var(--shell-control-size))); }
    .pref-tabs { display:flex; gap:2px; margin:2px 0 var(--settings-content-gap); border-bottom:1px solid var(--c-border); }
    .pref-tab { appearance:none; background:transparent; border:0; border-bottom:2px solid transparent;
                padding:7px 11px; margin-bottom:-1px; cursor:pointer; border-radius:6px 6px 0 0;
                font: var(--shell-control-font-weight) 12.5px/1 var(--shell-control-font-family); color:var(--text-secondary); }
    .pref-tab:hover { color:var(--text-primary); background:var(--btn-tool-hover); }
    .pref-tab.is-on { color:var(--accent); border-bottom-color:var(--accent); }
    .pref-panel { display:none; min-height:180px; }
    .pref-panel.is-on { display:block; }
    .pref-row { display:flex; align-items:center; gap:10px; margin-bottom:var(--settings-content-gap); }
    .pref-row .modal-label { margin:0; flex:0 0 auto; }
    .pref-zoom-val { flex:0 0 52px; text-align:right; font: 600 12px/1 "IBM Plex Mono",monospace;
                     color:var(--text-primary); }
    .pref-scale-group { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:var(--shell-control-gap); margin:0 0 16px; }
    .pref-scale-btn { min-height:42px; border:1px solid var(--c-border); border-radius:var(--shell-control-radius);
                      background:var(--bg-input); color:var(--text-secondary); cursor:pointer;
                      font:var(--shell-control-font-weight) var(--settings-preset-font-size)/1 "IBM Plex Mono",monospace; }
    .pref-scale-btn:hover { color:var(--text-primary); background:var(--btn-tool-hover); }
    .pref-scale-btn[aria-pressed="true"] { color:var(--control-selected-text); border-color:var(--control-selected-border); background:var(--control-selected-bg); }
    .pref-scale-btn:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
    .pref-note { margin:0 0 var(--settings-content-gap); font-size:var(--shell-control-font-size); line-height:1.6; color:var(--text-secondary); word-break:keep-all; }
    .pref-actions { display:flex; flex-wrap:wrap; gap:var(--shell-control-gap); margin-bottom:var(--settings-content-gap); }
    .pref-soon { margin:0; padding:10px 12px; border:1px dashed var(--c-border); border-radius:8px;
                 font-size:var(--shell-control-font-size); line-height:1.6; color:var(--text-secondary); word-break:keep-all; }
  `;
}

function openPreferencesDialog({ focusShortcut = false } = {}) {
  ensureSettingsStyles();
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay settings-preferences-overlay";
  const currentScreen = loadScreenSize();
  overlay.innerHTML = `
    <div class="modal pref-modal" role="dialog" aria-modal="true" aria-labelledby="pref-title">
      <style>${prefStyles()}</style>
      <h2 class="modal-title"><span id="pref-title">환경 설정</span></h2>
      <div class="pref-tabs" role="tablist">
        ${PREF_TABS.map((t, i) => `<button type="button" class="pref-tab${i === 0 ? " is-on" : ""}"
           role="tab" data-tab="${t.id}" aria-selected="${i === 0}">${t.label}</button>`).join("")}
      </div>

      <section class="pref-panel is-on" data-panel="screen" role="tabpanel">
        <p class="pref-note">화면 크기를 선택하면 글씨와 도구 패널이 함께 바뀝니다.</p>
        <div class="pref-scale-group" role="group" aria-label="화면 크기">
          ${SCREEN_PRESETS.map((preset) => `<button type="button" class="pref-scale-btn"
            data-screen-size="${preset.id}" aria-pressed="${preset.id === currentScreen}">${preset.label}</button>`).join("")}
        </div>
        <p class="pref-note">화면 색 — 위쪽 막대의 테마 버튼을 누를 때마다 이 순서로 바뀝니다.</p>
        <div class="pref-scale-group" role="group" aria-label="화면 색">
          ${COLOR_MODES.map((mode) => `<button type="button" class="pref-scale-btn" data-color-mode-choice="${mode}" aria-pressed="false">${COLOR_MODE_LABELS[mode]}</button>`).join("")}
        </div>
        <div class="pref-row">
          <label class="modal-label" for="pref-shortcut-platform">단축키 기준</label>
          <select id="pref-shortcut-platform" class="modal-select" data-shortcut-label-fixed>
            <option value="auto">자동 감지</option>
            <option value="mac">Mac (⌘)</option>
            <option value="windows">Windows (Ctrl)</option>
          </select>
        </div>
        <p class="pref-note">실제 단축키 판정과 화면의 키 안내가 함께 바뀝니다.</p>
        <p class="pref-note">브라우저 자체 확대(Ctrl + 휠)와는 별개이며, 100%가 기본 크기입니다.</p>
        <section class="settings-grid" aria-labelledby="pref-grid-title">
          <h3 id="pref-grid-title">캔버스 격자</h3>
          <label class="settings-check"><input type="checkbox" id="pref-grid-visible"> 시작 시 표시</label>
          <label class="settings-row" for="pref-grid-opacity"><span>진하기</span><input type="range" id="pref-grid-opacity" min="1" max="10" step="1"><output id="pref-grid-opacity-value"></output></label>
          <label class="settings-row" for="pref-grid-interval"><span>간격</span><span class="settings-number-unit"><input class="modal-input" type="number" id="pref-grid-interval" min="1" step="any"><span>mm</span></span></label>
          <div class="pref-actions"><button type="button" class="modal-btn" id="pref-grid-save">격자 저장</button><button type="button" class="modal-btn" id="pref-grid-reset">변경 취소</button></div>
          <p class="pref-note" id="pref-grid-status" role="status">저장하면 현재 화면과 다음 시작에 적용됩니다. 그림에는 포함되지 않습니다.</p>
        </section>
      </section>

      <section class="pref-panel" data-panel="tools" role="tabpanel">
        <p class="pref-note">새로 그리는 도형과 글자의 선·채움·글꼴을 정합니다.</p>
        <div class="pref-actions">
          <button type="button" class="modal-btn modal-btn-primary" id="pref-open-defaults">도구 기본값 열기</button>
        </div>
        <p class="pref-note">여기서 정한 값은 이미 만들어 둔 오브젝트에는 영향을 주지 않습니다.</p>
      </section>

      <section class="pref-panel" data-panel="storage" role="tabpanel">
        <p class="pref-note">개인 설정·퍼스널 라이브러리·현재 작업을 한 파일로 묶어 백업하고,
          다른 PC에서 그 파일로 복원합니다.</p>
        <div class="pref-actions">
          <button type="button" class="modal-btn modal-btn-primary" id="pref-export">전체 저장 (백업)</button>
          <button type="button" class="modal-btn" id="pref-import">불러오기 (복원)</button>
          <button type="button" class="modal-btn" id="pref-print-comparison">인쇄 비교 이미지 관리</button>
        </div>
      </section>

      <section class="pref-panel" data-panel="library" role="tabpanel">
        <p class="pref-note">기출 문항 참고 창에 적어 둔 <b>문항별 메모</b>는 이 브라우저에 보관됩니다.
          같은 문항을 다시 열면 메모가 그대로 나옵니다.</p>
        <div class="pref-row">
          <span class="modal-label">저장된 메모</span>
          <span id="pref-memo-count" class="pref-zoom-val" style="flex:0 0 auto;">0개</span>
        </div>
        <div class="pref-actions">
          <button type="button" class="modal-btn" id="pref-memo-clear">문항별 메모 전체 지우기</button>
        </div>
        <p class="pref-note">메모는 백업 파일에도 함께 저장됩니다.</p>
      </section>

      <section class="pref-panel" data-panel="ai" role="tabpanel">
        <div class="pref-row" style="justify-content:space-between;margin-bottom:6px;">
          <span class="modal-label"><b>AI 공급자</b></span>
          <span id="pref-gemini-status" class="pref-zoom-val" style="flex:0 0 auto;font-size:11.5px;"></span>
        </div>
        <div class="pref-scale-group" role="group" aria-label="AI 공급자" style="grid-template-columns:repeat(3, minmax(0, 1fr))">
          <button type="button" class="pref-scale-btn" data-ai-provider="auto" aria-pressed="false">자동 (키 있으면 Gemini)</button>
          <button type="button" class="pref-scale-btn" data-ai-provider="codex" aria-pressed="false">ChatGPT / Codex</button>
          <button type="button" class="pref-scale-btn" data-ai-provider="gemini" aria-pressed="false">Gemini API</button>
        </div>
        <div class="pref-row" style="gap:6px;margin-top:8px;">
          <input id="pref-gemini-key" type="password" autocomplete="off" spellcheck="false" placeholder="Gemini API 키 (AIzaSy…)" style="flex:1;min-width:0;" />
          <button type="button" class="modal-btn" id="pref-gemini-test">연결 확인</button>
          <button type="button" class="modal-btn" id="pref-gemini-clear">지우기</button>
        </div>
        <div class="pref-row" style="gap:6px;margin-top:6px;">
          <label class="modal-label" for="pref-gemini-model" style="flex:0 0 auto;">이미지 모델</label>
          <select id="pref-gemini-model" style="flex:1;min-width:0;">
            ${GEMINI_IMAGE_MODEL_CHOICES.map((m) => `<option value="${m}">${m === "gemini-nano-banana-3" ? `${m} (나노바나나 3 · 기본)` : m}</option>`).join("")}
          </select>
        </div>
        <p class="pref-note" style="margin-bottom:14px;">API 키는 이 브라우저에만 저장되며 Google 공식 API 외의 서버로 나가지 않습니다. 한도 초과(429) 시 자동으로 재시도합니다.</p>
        <div class="pref-row" style="justify-content:space-between;margin-bottom:6px;">
          <span class="modal-label"><b>1.8.0 출제 하네스 (실험)</b></span>
          <button type="button" class="modal-btn" id="pref-harness-open">지금 열기</button>
        </div>
        <div class="pref-scale-group" role="group" aria-label="1.8.0 출제 하네스" style="grid-template-columns:repeat(2, minmax(0, 1fr));margin-bottom:14px;">
          <button type="button" class="pref-scale-btn" data-harness-toggle="1" aria-pressed="false">켜기 (첫 화면에 표시)</button>
          <button type="button" class="pref-scale-btn" data-harness-toggle="0" aria-pressed="false">끄기 (숨김)</button>
        </div>
        <p class="pref-note"><b>여러 장 넣을 때 배치</b> — 원본 칸 한 곳에 그림을 여러 장 넣을 때 한 줄에 몇 장씩 놓을지 정합니다.</p>
        <div class="pref-scale-group" role="group" aria-label="여러 장 넣을 때 배치" style="grid-template-columns:repeat(5, minmax(0, 1fr))">
          ${MULTI_PLACE_CHOICES.map((v) => `<button type="button" class="pref-scale-btn" data-multi-place="${v}" aria-pressed="false">${v === "ask" ? "매번 묻기" : `${v}장`}</button>`).join("")}
        </div>
        <p class="pref-note">넣을 때 묻는 창에서 「다시 묻지 않기」로 고른 값이 여기 표시됩니다.</p>
      </section>

      <div class="modal-actions">
        <button type="button" class="modal-btn modal-btn-primary" id="pref-close">닫기</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  containSettingsFocus(overlay);

  // 화면 색: 그라파이트 · 다크네이비 · 화이트(color-mode.js). 그림·저장 데이터와 무관.
  // 12-08(시안-클립보드 3): 설정 › AI 이미지 — 여러 장 넣을 때 배치(매번 묻기 · 한 줄에 1~4장).
  const multiPlaceButtons = [...overlay.querySelectorAll("[data-multi-place]")];
  const syncMultiPlace = () => { const v = getMultiPlace(); multiPlaceButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.multiPlace === v))); };
  multiPlaceButtons.forEach((b) => b.addEventListener("click", () => { setMultiPlace(b.dataset.multiPlace); syncMultiPlace(); }));
  syncMultiPlace();

  // 12-09(시안-Gemini설정): 설정 › AI 이미지 — AI 공급자 · Gemini(나노바나나3) API 키 · 모델 선택.
  const aiProvButtons = [...overlay.querySelectorAll("[data-ai-provider]")];
  const geminiKeyInput = overlay.querySelector("#pref-gemini-key");
  const geminiModelSelect = overlay.querySelector("#pref-gemini-model");
  const geminiStatus = overlay.querySelector("#pref-gemini-status");
  const syncGeminiUi = (customStatus) => {
    const prov = getAiProvider();
    const hasKey = getGeminiApiKey().length > 10;
    aiProvButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.aiProvider === prov)));
    if (geminiKeyInput && document.activeElement !== geminiKeyInput) geminiKeyInput.value = getGeminiApiKey();
    if (geminiModelSelect) geminiModelSelect.value = getGeminiImageModel();
    if (geminiStatus) {
      geminiStatus.textContent = customStatus ?? (prov === "codex" ? "ChatGPT / Codex 사용" : hasKey ? "Gemini 연결 준비됨" : "키 없음 (Codex 사용)");
    }
  };
  aiProvButtons.forEach((b) => b.addEventListener("click", () => { setAiProvider(b.dataset.aiProvider); syncGeminiUi(); }));
  geminiKeyInput?.addEventListener("change", () => { setGeminiApiKey(geminiKeyInput.value); syncGeminiUi(); });
  geminiModelSelect?.addEventListener("change", () => { setGeminiImageModel(geminiModelSelect.value); syncGeminiUi(); });
  overlay.querySelector("#pref-gemini-clear")?.addEventListener("click", () => {
    setGeminiApiKey("");
    if (geminiKeyInput) geminiKeyInput.value = "";
    syncGeminiUi("키 비워짐 (Codex로 전환)");
  });
  overlay.querySelector("#pref-gemini-test")?.addEventListener("click", async () => {
    const key = (geminiKeyInput?.value || getGeminiApiKey()).trim();
    if (!key) { syncGeminiUi("먼저 API 키를 입력해 주세요"); return; }
    setGeminiApiKey(key);
    syncGeminiUi("연결 확인 중…");
    try {
      const ai = createGeminiEngineAi({ apiKey: key, imageModel: geminiModelSelect?.value || getGeminiImageModel() });
      const reply = await ai.readText({ text: "OK" });
      syncGeminiUi(reply ? `연결 성공 · ${getGeminiImageModel()}` : "연결 성공");
    } catch (err) {
      syncGeminiUi(`연결 실패: ${String(err?.message || err).slice(0, 48)}`);
    }
  });
  syncGeminiUi();

  // 12-09: 설정 › AI 이미지 — 1.8.0 출제 하네스 켜기/끄기 및 바로 열기(설치판에서 콘솔 없이 바로 사용).
  const harnessBtns = [...overlay.querySelectorAll("[data-harness-toggle]")];
  const getHarnessOn = () => { try { return globalThis.localStorage.getItem("5e.harness") === "1"; } catch { return false; } };
  const syncHarnessUi = () => {
    const on = getHarnessOn();
    harnessBtns.forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.harnessToggle === "1") === on)));
  };
  harnessBtns.forEach((b) => b.addEventListener("click", () => {
    try { globalThis.localStorage.setItem("5e.harness", b.dataset.harnessToggle); } catch {}
    syncHarnessUi();
  }));
  overlay.querySelector("#pref-harness-open")?.addEventListener("click", async () => {
    try { globalThis.localStorage.setItem("5e.harness", "1"); } catch {}
    syncHarnessUi();
    overlay.remove();
    try {
      const m = await import("./harness-workspace.js?v=1.8.0-harness");
      m.initHarness?.();
    } catch (err) {
      showAlert(`출제 하네스를 열지 못했습니다: ${err?.message || err}`, { title: "1.8.0 출제 하네스" });
    }
  });
  syncHarnessUi();

  const colorButtons = [...overlay.querySelectorAll("[data-color-mode-choice]")];
  const syncColorButtons = () => {
    const current = getColorMode();
    colorButtons.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.colorModeChoice === current)));
  };
  colorButtons.forEach((btn) => btn.addEventListener("click", () => setColorMode(btn.dataset.colorModeChoice)));
  window.addEventListener("5e:color-mode-change", syncColorButtons);
  // 창이 닫히면 듣기와 관찰을 함께 끝낸다. 예전에는 관찰자가 남아 설정 창을 열 때마다 쌓였다(점검 하).
  const colorWatch = new MutationObserver(() => { if (!overlay.isConnected) { window.removeEventListener("5e:color-mode-change", syncColorButtons); colorWatch.disconnect(); } });
  colorWatch.observe(document.body, { childList: true });
  syncColorButtons();

  const gridVisible = overlay.querySelector("#pref-grid-visible");
  const gridOpacity = overlay.querySelector("#pref-grid-opacity");
  const gridInterval = overlay.querySelector("#pref-grid-interval");
  const gridStatus = overlay.querySelector("#pref-grid-status");
  const showGridOpacity = () => { overlay.querySelector("#pref-grid-opacity-value").textContent = `${gridOpacity.value}/10`; };
  const resetGrid = () => {
    const d = loadDefaults();
    gridVisible.checked = !!d.gridVisible;
    gridOpacity.value = finiteDefault(d.gridOpacity, 3, 1, 10);
    gridInterval.value = finiteDefault(d.gridInterval, 10, 1);
    showGridOpacity();
    gridStatus.textContent = "저장하면 현재 화면과 다음 시작에 적용됩니다. 그림에는 포함되지 않습니다.";
  };
  resetGrid();
  gridOpacity.addEventListener("input", showGridOpacity);
  overlay.querySelector("#pref-grid-reset").addEventListener("click", resetGrid);
  overlay.querySelector("#pref-grid-save").addEventListener("click", () => {
    if (!gridInterval.reportValidity()) return;
    const d = { ...loadDefaults(), gridVisible: gridVisible.checked, gridOpacity: Number(gridOpacity.value), gridInterval: Number(gridInterval.value) };
    if (!saveDefaults(d)) { gridStatus.textContent = "저장 공간이 부족해 격자를 저장하지 못했습니다. 변경값은 유지됩니다."; return; }
    applyGridDefaults(d);
    gridStatus.textContent = "격자 설정을 저장했습니다.";
  });

  const platformSelect = overlay.querySelector("#pref-shortcut-platform");
  platformSelect.value = getShortcutPlatform();
  platformSelect.addEventListener("change", () => {
    setShortcutPlatform(platformSelect.value);
    localizeShortcutLabels();
  });
  if (focusShortcut) platformSelect.focus();

  const close = () => overlay.remove();
  overlay.querySelector("#pref-close").addEventListener("click", close);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close(); });
  overlay.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });

  // --- 탭 전환 ---
  const tabs = [...overlay.querySelectorAll(".pref-tab")];
  const panels = [...overlay.querySelectorAll(".pref-panel")];
  tabs.forEach((tab) => tab.addEventListener("click", () => {
    tabs.forEach((t) => { const on = t === tab; t.classList.toggle("is-on", on); t.setAttribute("aria-selected", String(on)); });
    panels.forEach((p) => p.classList.toggle("is-on", p.dataset.panel === tab.dataset.tab));
  }));

  // --- 화면: 고정 배율 프리셋 ---
  const scaleButtons = [...overlay.querySelectorAll("[data-screen-size]")];
  scaleButtons.forEach((button) => button.addEventListener("click", () => {
    applyScreenSize(button.dataset.screenSize);
    scaleButtons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
  }));

  // --- 다른 대화상자는 드롭다운의 원래 버튼을 눌러 재사용한다(배선 중복 방지) ---
  const relay = (btnId, targetId) => {
    const btn = overlay.querySelector(btnId);
    if (!btn) return;
    btn.addEventListener("click", () => {
      const target = document.getElementById(targetId);
      close();
      if (target) target.click();
    });
  };
  relay("#pref-open-defaults", "open-defaults");
  relay("#pref-export", "settings-export");
  relay("#pref-import", "settings-import");
  overlay.querySelector("#pref-print-comparison").addEventListener("click", () => { close(); openPrintComparisonSettings(); });

  // --- 라이브러리: 문항별 메모 개수 + 전체 삭제 ---
  const countEl = overlay.querySelector("#pref-memo-count");
  const readMemoCount = () => {
    try { return Object.keys(JSON.parse(localStorage.getItem(REF_MEMO_KEY)) || {}).length; }
    catch (_) { return 0; }
  };
  countEl.textContent = `${readMemoCount()}개`;
  overlay.querySelector("#pref-memo-clear").addEventListener("click", async () => {
    if (readMemoCount() === 0) return;
    const ok = await showConfirm(`메모 ${readMemoCount()}개가 모두 지워지고 되살릴 수 없습니다.`,
      { title: "문항별 메모를 모두 지울까요?", okText: "모두 지우기", cancelText: "취소", tone: "danger", icon: "trash" });
    if (!ok) return;
    try { localStorage.removeItem(REF_MEMO_KEY); } catch (_) { /* ignore */ }
    countEl.textContent = "0개";
  });
}

// 단축키 목록 창은 js/shortcut-dialog.js(1.7.3 시안 28 표 하나에서 만든다).
function openExportDialog() {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal modal-sticky-actions" role="dialog" aria-modal="true" style="width:min(340px, calc(100vw - 32px))">
      <h2 class="modal-title">전체 저장 (백업)</h2>
      <p class="objectify-description" style="margin:0 0 8px;">
        저장할 항목을 고르고 [저장]을 누르면 위치를 지정해 <b>한 파일</b>로 내려받습니다.
        '설정 불러오기'로 언제든 복원할 수 있습니다.</p>
      ${EXPORT_CHOICES.map((c, i) => {
        // 퍼스널 라이브러리는 IDB에 있으므로 localStorage가 아니라 실제 보유 여부로 판단.
        const has = c.key === PERSONAL_OBJECTS_KEY ? hasLibraryItems() : localStorage.getItem(c.key) !== null;
        return `
        <label class="modal-field modal-field-row" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" data-i="${i}" ${has ? "checked" : "disabled title=\"저장할 내용이 없습니다\""} />
          <span class="modal-label" style="margin:0;">${c.label}</span>
        </label>`;
      }).join("")}
      <label class="modal-field modal-field-row" style="display:flex;align-items:center;gap:8px;border-top:1px solid var(--border);margin-top:6px;padding-top:8px;">
        <input type="checkbox" id="sx-project" checked />
        <span class="modal-label" style="margin:0;">현재 프로젝트 (그림·모든 페이지)</span>
      </label>
      <div class="modal-actions">
        <button type="button" class="modal-btn" id="sx-cancel">취소</button>
        <button type="button" class="modal-btn modal-btn-primary" id="sx-ok">저장</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector("#sx-cancel").addEventListener("click", close);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close(); });
  overlay.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
  overlay.querySelector("#sx-ok").addEventListener("click", async () => {
    // 설정 항목은 data-i가 붙은 체크박스만(프로젝트 체크박스는 data-i가 없어 제외됨).
    const keys = [...overlay.querySelectorAll("input[data-i]")]
      .filter((cb) => cb.checked)
      .map((cb) => EXPORT_CHOICES[Number(cb.dataset.i)].key);
    const includeProject = !!overlay.querySelector("#sx-project")?.checked;
    if (!keys.length && !includeProject) { showAlert("저장할 항목을 하나 이상 선택하세요.", { title: "전체 저장 (백업)" }); return; }
    const payload = collectSettings(keys);
    if (includeProject && _state) {
      // 현재 프로젝트(그림·모든 페이지)를 같은 파일에 첨부. 직렬화 실패 시 나머지만 저장.
      try { payload.project = serializeProject(_state.get()); } catch (_) { /* 프로젝트만 누락 */ }
    }
    close();
    // 전체 백업 = ZIP(이미지를 바이너리로 분리해 가볍게). 복원은 옛 JSON도 자동 감지.
    const blob = buildBackupZip(payload);
    await saveBlobWithPicker(blob, backupFilename(), { desc: "5E 백업(zip)", mime: "application/zip", ext: ".zip" });
  });
}

// 불러온 페이로드가 우리 설정 파일 스키마인지 검증한다(깨진/다른 파일 방어).
// 통과하면 { data } 를, 아니면 null 을 돌려준다.
function validateSettingsPayload(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (raw.kind !== SETTINGS_FILE_KIND) return null;
  if (!raw.data || typeof raw.data !== "object") return null;
  // data 안의 값은 localStorage에 넣을 문자열이어야 한다.
  for (const key of Object.keys(raw.data)) {
    if (typeof raw.data[key] !== "string") return null;
  }
  return { data: raw.data };
}

// 대체 전 확인이 필요한 키: 통째로 덮어써 기존 데이터가 영구 소실될 수 있는 항목
// (감사 finding 1). 라벨은 확인 대화상자 문구에 쓰인다.
const CONFIRM_REPLACE_KEYS = {
  [PERSONAL_OBJECTS_KEY]: "퍼스널 오브젝트 라이브러리",
  [PREVIEW_BG_KEY]: "인쇄 비교 배경 이미지",
};
// 값이 "실질적으로 비어있음"인지 — 비어있으면 대체해도 잃을 게 없어 확인을 생략한다.
function isEmptyListValue(raw) {
  if (raw === null || raw === undefined) return true;
  const t = raw.trim();
  return t === "" || t === "[]" || t === "{}";
}

// 파일에서 읽어들인 설정을 localStorage에 반영하고, 가능한 것은 즉시 적용한다.
// 우리가 아는 개인 설정 키(PERSONAL_KEYS)만 반영한다(임의 키 주입 방지).
// 라이브러리·배경(PERSONAL_OBJECTS_KEY/PREVIEW_BG_KEY)은 기존에 실제 데이터가 있으면
// showConfirm으로 먼저 확인받는다(감사 finding 1: 확인 없이 통째로 덮어써 데이터 소실).
// async로 바뀌었으므로 호출부(importSettingsFile)도 await해야 한다.
// 반환: { applied, failed, skipped } — skipped는 사용자가 교체를 취소한 키.
async function applyImportedSettings(data) {
  const applied = [];
  const failed = [];
  const skipped = [];
  for (const key of PERSONAL_KEYS) {
    if (!(key in data)) continue;
    const value = data[key];

    if (key === DEFAULTS_KEY) {
      // 값이 유효한 JSON 객체일 때만 반영(깨진 값이 defaults를 오염시키지 않게).
      try {
        const parsed = JSON.parse(value);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      } catch {
        continue;
      }
    }
    if (key === THEME_KEY && value !== "light" && value !== "dark") continue;
    // 별표·분류 목록은 글자 배열일 때만 반영한다(깨진 값이 목록을 오염시키지 않게).
    if (OBJECT_LIST_KEYS.has(key)) {
      try { const parsed = JSON.parse(value); if (!Array.isArray(parsed) || !parsed.every((v) => typeof v === "string")) continue; } catch { continue; }
    }

    // ① 통째로 덮어써 기존 데이터가 사라질 수 있는 키는 먼저 확인받는다(감사 finding 1).
    //    라이브러리는 이제 IDB에 살기 때문에 "기존 항목이 있는지"를 localStorage로 판단하면
    //    안 된다 — 마이그레이션 뒤 localStorage에 남은 잔재를 보고 오판하거나, 반대로 IDB에
    //    든 항목을 못 보고 확인 없이 덮어쓸 수 있다. hasLibraryItems()가 캐시(=IDB)를 본다.
    if (CONFIRM_REPLACE_KEYS[key]) {
      const hasExisting = key === PERSONAL_OBJECTS_KEY
        ? hasLibraryItems()
        : !isEmptyListValue(localStorage.getItem(key));
      if (hasExisting) {
        const ok = await showConfirm(
          `기존 항목은 사라지고 되살릴 수 없습니다. 「건너뛰기」를 고르면 기존 항목을 그대로 둡니다.`,
          { title: `기존 ${CONFIRM_REPLACE_KEYS[key]}을(를) 이 파일 것으로 바꿀까요?`, okText: "교체", cancelText: "건너뛰기", tone: "danger", icon: "settings" }
        );
        if (!ok) { skipped.push(key); continue; }
      }
    }

    // ② 확인을 통과한 라이브러리는 localStorage가 아니라 IDB로 복원한다.
    //    importLibraryString이 저장과 재렌더(finding 2)를 함께 처리하므로 여기서 끝낸다.
    //    await 해야 실패 시 applied에 잘못 기록하지 않는다.
    if (key === PERSONAL_OBJECTS_KEY) {
      const ok = await importLibraryString(value);
      if (ok) applied.push(key); else failed.push(key);
      continue;
    }

    // 키별 try/catch — 한 항목이 용량 초과 등으로 실패해도 나머지 항목은 계속 반영하고,
    // 실패한 키는 모아 호출부가 사용자에게 안내할 수 있게 한다(예전엔 예외가 던져져 이후
    // 항목이 침묵 중단됐음).
    try {
      localStorage.setItem(key, value);
      applied.push(key);
      // (라이브러리 재렌더는 위 ②에서 importLibraryString이 처리한다 — 여기까지 오지 않는다.
      //  SUBJECT_KEY/SCREEN_KEY의 실시간 반영은 범위를 넘어 후속 과제로 남김.)
    } catch (_) {
      failed.push(key);
    }
  }

  // theme는 즉시 적용 가능 — main.js initTheme과 동일하게 <html> 속성 + 토글 버튼 반영.
  if (applied.includes(THEME_KEY)) applyThemeLive(data[THEME_KEY]);
  if (applied.includes(DEFAULTS_KEY)) applyGridDefaults(loadDefaults());

  return { applied, failed, skipped };
}

// theme를 리로드 없이 즉시 반영(main.js initTheme의 동작을 그대로 재현).
function applyThemeLive(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  syncThemeButton();
}

// 설정 불러오기: 파일 파싱 → 검증 → 반영. 실패 시 한국어로 알리고 아무것도 바꾸지 않는다.
function importSettingsFile(file) {
  const reader = new FileReader();
  reader.onload = async () => {
    let raw;
    try {
      const u8 = new Uint8Array(reader.result);
      // ZIP 백업이면 압축 해제 + 이미지 재수화, 아니면 옛 단일 JSON.
      raw = isZip(u8) ? parseBackupZip(u8) : JSON.parse(new TextDecoder().decode(u8));
    } catch {
      alert("설정 파일을 읽을 수 없습니다. 올바른 5E 설정/백업 파일인지 확인해 주세요.");
      return;
    }
    const valid = validateSettingsPayload(raw);
    if (!valid) {
      alert("올바른 5E 설정 파일이 아닙니다. 설정은 변경되지 않았습니다.");
      return;
    }
    const { applied, failed, skipped } = await applyImportedSettings(valid.data);

    // 전체 백업 파일이면 현재 프로젝트(그림)도 함께 복원(요구 3). 되돌리기 어려운 '대체'라
    // 먼저 확인받는다. '설정만'을 고르면 그림은 건드리지 않는다.
    let projectLoaded = false;
    const proj = raw.project;
    const looksProject = proj && typeof proj === "object" &&
      (Array.isArray(proj.pages) || Array.isArray(proj.objects));
    if (looksProject && _state) {
      const ok = await showConfirm(
        "이 파일에는 프로젝트(그림)도 들어 있습니다. 복원하면 지금 작업이 이 프로젝트로 바뀌고, 저장하지 않은 지금 작업은 사라집니다.\n「설정만」을 고르면 설정만 복원합니다.",
        { title: "프로젝트(그림)도 복원할까요?", okText: "프로젝트도 복원", cancelText: "설정만", tone: "danger", icon: "restore" }
      );
      if (ok) {
        try {
          const data = migrateProject(proj);
          if (data && Array.isArray(data.pages) && data.pages.length &&
              data.pages.every((p) => p && Array.isArray(p.objects))) {
            applyLoaded(_state, data);
            projectLoaded = true;
          } else {
            alert("파일의 프로젝트 형식이 올바르지 않아 그림은 복원하지 못했습니다.");
          }
        } catch (_) {
          alert("프로젝트를 복원하는 중 오류가 발생했습니다.");
        }
      }
    }

    if (applied.length === 0 && !projectLoaded) {
      alert(
        failed.length
          ? "저장 공간이 부족해 설정을 반영하지 못했습니다. 설정은 변경되지 않았습니다."
          : (skipped.length ? "교체를 건너뛰었습니다. 설정은 변경되지 않았습니다."
             : (looksProject ? "복원을 취소했습니다. 아무것도 변경되지 않았습니다."
                              : "불러올 수 있는 항목이 없습니다. 설정은 변경되지 않았습니다."))
      );
      return;
    }
    // 기본값 설정(phyDraw.defaults)은 새 도형 생성 시 참조되므로 즉시 반영되지만,
    // 이미 그려 둔 도형이나 열려 있는 모달에는 재열기 전까지 보이지 않을 수 있다.
    const needsReopenNote = applied.includes(DEFAULTS_KEY);
    alert(
      (projectLoaded ? "전체 백업을 불러왔습니다 (설정 + 프로젝트)." : "설정을 불러왔습니다.") +
      (needsReopenNote ? "\n도구 기본값은 다음에 '도구 기본값'을 열 때 반영된 값으로 표시됩니다." : "") +
      (failed.length ? `\n일부 항목(${failed.length}개)은 저장 공간 부족으로 반영되지 못했습니다.` : "") +
      (skipped.length ? `\n일부 항목(${skipped.length}개)은 교체를 건너뛰어 기존 값이 유지되었습니다.` : "")
    );
  };
  reader.onerror = () => alert("파일을 읽는 중 오류가 발생했습니다.");
  reader.readAsArrayBuffer(file);   // ZIP(바이너리)·JSF 공용 — onload에서 형식 감지
}

/* ----- dropdown: registered with the shared top-menu (exclusive with 파일) -----
 * 하단 설명 영역(#settings-menu-desc): 파일 메뉴와 동일 패턴 — hover/focus한
 * 항목의 data-desc를 보여주고, 벗어나면 기본 안내로 되돌린다. */
const DEFAULT_SETTINGS_DESC = "설정 작업을 선택하세요.";
function initSettingsMenu() {
  const btn = document.getElementById("settings-menu-btn");
  const list = document.getElementById("settings-menu-list");
  const desc = document.getElementById("settings-menu-desc");
  const reset = () => { if (desc) desc.textContent = DEFAULT_SETTINGS_DESC; };
  if (desc && list) {
    list.querySelectorAll(".file-menu-item").forEach((item) => {
      const text = item.getAttribute("data-desc");
      const show = () => { if (text) desc.textContent = text; };
      item.addEventListener("mouseenter", show);
      item.addEventListener("focus", show);
      item.addEventListener("mouseleave", reset);
      item.addEventListener("blur", reset);
    });
  }
  registerTopMenu("settings", btn, list, { onOpen: reset });
}


/* ----- 도구 기본값: 새 도형·글자에 필요한 항목만 표시 ----- */
function buildModal() {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.id = "defaults-overlay";
  overlay.hidden = true;
  const fontOptions = TEXT_FONTS.map(f => '<option value="' + escapeHtml(f.css) + '">' + escapeHtml(f.label) + '</option>').join("");
  const styleOptions = TEXT_STYLES.map((s, i) => '<option value="' + i + '">' + escapeHtml(s.label) + '</option>').join("");
  const grayControl = (name, label) => '<div class="settings-row"><label for="defaults-' + name + '-level">' + label + '</label><div class="settings-gray"><span class="settings-swatch" data-swatch="' + name + '" aria-hidden="true"></span><input type="range" id="defaults-' + name + '-level" min="0" max="255" step="any" aria-label="' + label + ' 밝기"><div class="settings-gray-presets" role="group" aria-label="' + label + ' 견본">' + [[0, "검정"], [128, "회색"], [255, "흰색"]].map(([value, title]) => '<button type="button" data-gray="' + name + '" data-level="' + value + '" title="' + title + '" aria-label="' + label + ' ' + title + '" aria-pressed="false"><span style="background:rgb(' + value + ',' + value + ',' + value + ')"></span></button>').join("") + '</div></div></div>';
  overlay.innerHTML = '<form class="modal modal-defaults" role="dialog" aria-modal="true" aria-labelledby="defaults-title">' +
    '<h2 class="modal-title"><span id="defaults-title">도구 기본값</span></h2>' +
    '<p class="settings-note">저장한 값은 이후 새로 그리는 도형과 글자에 적용됩니다. 기존 그림은 바뀌지 않습니다.</p>' +
    '<div class="defaults-body"><div class="defaults-fields">' +
    '<section class="settings-section" aria-labelledby="defaults-shapes-title"><h3 id="defaults-shapes-title">선 · 채움</h3>' +
    '<label class="settings-row" for="defaults-stroke-width"><span>선 굵기</span><span class="settings-number-unit"><input class="modal-input" type="number" id="defaults-stroke-width" min="0.01" step="any" required aria-label="기본 선 굵기 (mm)"><span>mm</span></span></label>' +
    grayControl("stroke", "선 색") + grayControl("fill", "채움 색") + '</section>' +
    '<section class="settings-section" aria-labelledby="defaults-text-title"><h3 id="defaults-text-title">글자</h3>' +
    '<label class="settings-row" for="defaults-text-font"><span>글꼴</span><select id="defaults-text-font" class="modal-input">' + fontOptions + '</select></label>' +
    '<label class="settings-row" for="defaults-text-size"><span>글자 크기</span><span class="settings-number-unit"><input class="modal-input" type="number" id="defaults-text-size" min="' + MIN_TEXT_PT + '" step="any" required aria-label="기본 글자 크기 (pt)"><span>pt</span></span></label>' +
    '<label class="settings-row" for="defaults-text-style"><span>글자 모양</span><select id="defaults-text-style" class="modal-input">' + styleOptions + '</select></label></section>' +
    '</div>' +
    '<figure class="defaults-preview"><figcaption class="modal-label">미리보기</figcaption><svg id="defaults-preview-svg" class="defaults-preview-svg" viewBox="0 0 240 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="선, 채움, 글자 기본값 미리보기"></svg></figure></div>' +
    '<p id="defaults-status" class="settings-status" role="status" hidden></p>' +
    '<div class="modal-actions"><button type="button" class="modal-btn" id="defaults-cancel">취소</button><button type="submit" class="modal-btn modal-btn-primary" id="defaults-save">저장</button></div></form>';
  document.body.append(overlay);
  containSettingsFocus(overlay);
  return overlay;
}

/* 인쇄 비교 이미지는 별도 창. 내보내기 소유자는 아래 함수 또는 이벤트를 연결한다.
 * window.dispatchEvent(new Event("5e:open-print-comparison-settings"))
 * 환경 설정 > 저장에서도 열 수 있어 연계 전에도 기존 기능을 잃지 않는다. */
export function openPrintComparisonSettings() {
  ensureSettingsStyles();
  const existing = document.getElementById("print-comparison-overlay");
  if (existing) { existing.querySelector("[data-print-close]").focus(); return; }
  const previousFocus = document.activeElement;
  const overlay = document.createElement("div");
  overlay.id = "print-comparison-overlay";
  overlay.className = "modal-overlay settings-print-overlay";
  overlay.innerHTML = '<div class="modal settings-print-dialog" role="dialog" aria-modal="true" aria-labelledby="print-comparison-title"><h2 class="modal-title"><span id="print-comparison-title">인쇄 비교 이미지</span></h2><p class="settings-note">인쇄한 시험지 이미지를 등록하면 내보내기 미리보기에서 배경으로 골라 크기를 비교할 수 있습니다.</p><div id="defaults-pbg-list" class="defaults-pbg-list"></div><form class="settings-print-form"><label class="modal-field"><span class="modal-label">이미지 파일</span><input type="file" id="defaults-pbg-file" accept="image/png,image/jpeg,image/webp" required></label><label class="modal-field"><span class="modal-label">이름</span><input type="text" id="defaults-pbg-name" class="modal-input" maxlength="40" autocomplete="off" placeholder="파일 이름 사용"></label><div class="settings-print-size"><label class="modal-field"><span class="modal-label">가로 (mm)</span><input type="number" id="defaults-pbg-w" class="modal-input" min="1" step="any" placeholder="210"></label><label class="modal-field"><span class="modal-label">세로 (mm)</span><input type="number" id="defaults-pbg-h" class="modal-input" min="1" step="any" placeholder="297"></label><button type="submit" id="defaults-pbg-add" class="modal-btn">등록</button></div></form><p class="settings-status" data-print-status role="status" hidden></p><div class="modal-actions"><button type="button" class="modal-btn modal-btn-primary" data-print-close>닫기</button></div></div>';
  document.body.append(overlay);
  containSettingsFocus(overlay);
  const list = overlay.querySelector("#defaults-pbg-list");
  const status = overlay.querySelector("[data-print-status]");
  let saving = false;
  const notify = text => { status.hidden = !text; status.textContent = text; };
  const close = () => { if (saving) return; overlay.remove(); if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true }); };
  const renderList = () => {
    list.replaceChildren();
    const images = loadPreviewBackgrounds();
    if (!images.length) {
      const empty = document.createElement("p");
      empty.className = "settings-note";
      empty.textContent = "등록된 이미지가 없습니다.";
      list.append(empty);
    }
    for (const image of images) {
      const row = document.createElement("div"); row.className = "settings-print-item";
      const thumb = document.createElement("img"); thumb.src = image.dataUrl; thumb.alt = "";
      const meta = document.createElement("span"); meta.textContent = image.name + " · " + image.widthMm + "×" + image.heightMm + " mm";
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "modal-btn"; remove.textContent = "삭제"; remove.setAttribute("aria-label", image.name + " 삭제");
      remove.addEventListener("click", async () => {
        if (!await showConfirm("삭제한 기본 이미지는 되살릴 수 없습니다.", { title: "'" + image.name + "' 이미지를 삭제할까요?", okText: "삭제", cancelText: "취소", tone: "danger", icon: "trash" })) return;
        removePreviewBackground(image.id);
        if (loadPreviewBackgrounds().some(item => item.id === image.id)) { notify("저장 공간에 접근하지 못해 삭제하지 못했습니다."); return; }
        renderList();
      });
      row.append(thumb, meta, remove); list.append(row);
    }
  };
  renderList();
  const form = overlay.querySelector("form");
  const add = overlay.querySelector("#defaults-pbg-add");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (saving || !form.reportValidity()) return;
    saving = true; add.disabled = true; add.textContent = "등록 중…"; notify("");
    try {
      await addPreviewBackground({
        file: overlay.querySelector("#defaults-pbg-file").files[0],
        name: overlay.querySelector("#defaults-pbg-name").value,
        widthMm: overlay.querySelector("#defaults-pbg-w").value,
        heightMm: overlay.querySelector("#defaults-pbg-h").value,
      });
      form.reset(); renderList(); notify("비교 이미지를 등록했습니다.");
    } catch (error) { notify(error?.message || "이미지를 등록하지 못했습니다."); }
    finally { saving = false; add.disabled = false; add.textContent = "등록"; }
  });
  overlay.querySelector("[data-print-close]").addEventListener("click", close);
  overlay.addEventListener("mousedown", event => { if (event.target === overlay) close(); });
  overlay.addEventListener("keydown", event => { if (event.key === "Escape") { event.stopPropagation(); close(); } });
  overlay.querySelector("#defaults-pbg-file").focus({ preventScroll: true });
}

export function initSettings(state) {
  ensureSettingsStyles();
  initSettingsShortcuts();
  _state = state;
  initSettingsMenu();
  applyGridDefaults(loadDefaults());
  window.addEventListener("5e:open-print-comparison-settings", openPrintComparisonSettings);

  document.documentElement.style.removeProperty("--ui-zoom");
  try { localStorage.removeItem("5e.uiZoom"); } catch (_) { /* ignore */ }
  applyScreenSize(loadScreenSize());
  document.getElementById("open-screen")?.addEventListener("click", () => openPreferencesDialog());
  document.getElementById("open-shortcuts")?.addEventListener("click", openShortcutDialog);
  const overlay = buildModal();
  const form = overlay.querySelector("form");
  const fields = {
    strokeWidth: overlay.querySelector("#defaults-stroke-width"),
    strokeLevel: overlay.querySelector("#defaults-stroke-level"),
    fillLevel: overlay.querySelector("#defaults-fill-level"),
    textSizePt: overlay.querySelector("#defaults-text-size"),
    textFont: overlay.querySelector("#defaults-text-font"),
    textStyle: overlay.querySelector("#defaults-text-style"),
  };
  const preview = overlay.querySelector("#defaults-preview-svg");
  const status = overlay.querySelector("#defaults-status");
  let original = null, originalPtDisplay = "", originalStyleDisplay = "", previousFocus = null;
  const gray = value => "rgb(" + value + "," + value + "," + value + ")";
  const notify = text => { status.hidden = !text; status.textContent = text; };

  function renderPreview() {
    const stroke = gray(Number(fields.strokeLevel.value));
    const fill = gray(Number(fields.fillLevel.value));
    for (const name of ["stroke", "fill"]) {
      const value = Number(fields[name + "Level"].value);
      const swatch = overlay.querySelector('[data-swatch="' + name + '"]');
      swatch.style.backgroundColor = gray(value);
      swatch.title = "RGB " + value;
      fields[name + "Level"].setAttribute("aria-valuetext", value === 0 ? "검정" : value === 255 ? "흰색" : "회색, 밝기 " + Math.round(value / 255 * 100) + "%");
      overlay.querySelectorAll('[data-gray="' + name + '"]').forEach(button => button.setAttribute("aria-pressed", String(Number(button.dataset.level) === value)));
    }
    const ns = "http://www.w3.org/2000/svg";
    preview.replaceChildren();
    const element = (tag, attrs) => {
      const node = document.createElementNS(ns, tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
      preview.append(node); return node;
    };
    const width = Math.max(0.2, Number(fields.strokeWidth.value) * 3);
    element("rect", { x: 0, y: 0, width: 240, height: 120, fill: "#fff" });
    element("line", { x1: 16, y1: 28, x2: 96, y2: 28, stroke, "stroke-width": width });
    element("rect", { x: 20, y: 50, width: 72, height: 48, rx: 2, fill, stroke, "stroke-width": width });
    const style = original && fields.textStyle.value === originalStyleDisplay
      ? { fontWeight: original.textWeight, fontStyle: original.textStyle }
      : TEXT_STYLES[Number(fields.textStyle.value)] || TEXT_STYLES[0];
    const font = Math.min(38, Math.max(6, ptToMm(Number(fields.textSizePt.value)) * 3));
    element("text", { x: 112, y: 70, fill: stroke, "font-family": fields.textFont.value, "font-size": font, "font-weight": style.fontWeight, "font-style": style.fontStyle }).textContent = "ABC 가나다";
  }

  function showModal() {
    original = loadDefaults();
    fields.strokeWidth.value = finiteDefault(original.strokeWidth, 0.2, 0.01);
    fields.strokeLevel.value = finiteDefault(original.strokeLevel, 0, 0, 255);
    fields.fillLevel.value = finiteDefault(original.fillLevel, 255, 0, 255);
    const size = finiteDefault(original.textSizeMm, DEFAULT_TEXT_SIZE_MM, ptToMm(MIN_TEXT_PT));
    fields.textSizePt.value = String(Math.round(mmToPt(size) * 10) / 10);
    originalPtDisplay = fields.textSizePt.value;
    if (![...fields.textFont.options].some(option => option.value === original.textFont) && typeof original.textFont === "string") {
      const option = document.createElement("option"); option.value = original.textFont; option.textContent = "저장된 사용자 글꼴"; fields.textFont.append(option);
    }
    fields.textFont.value = original.textFont;
    const index = TEXT_STYLES.findIndex(style => style.fontWeight === original.textWeight && style.fontStyle === original.textStyle);
    fields.textStyle.value = String(index < 0 ? 0 : index);
    originalStyleDisplay = fields.textStyle.value;
    notify(""); renderPreview();
    previousFocus = document.activeElement;
    overlay.hidden = false;
    fields.strokeWidth.focus({ preventScroll: true }); fields.strokeWidth.select();
  }
  function hideModal() {
    overlay.hidden = true;
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  }
  for (const field of Object.values(fields)) field.addEventListener("input", renderPreview);
  overlay.querySelectorAll("[data-gray]").forEach(button => button.addEventListener("click", () => {
    fields[button.dataset.gray + "Level"].value = button.dataset.level; renderPreview();
  }));
  document.getElementById("open-defaults")?.addEventListener("click", showModal);
  overlay.querySelector("#defaults-cancel").addEventListener("click", hideModal);
  overlay.addEventListener("mousedown", event => { if (event.target === overlay) hideModal(); });
  overlay.addEventListener("keydown", event => { if (event.key === "Escape") { event.stopPropagation(); hideModal(); } });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!original || !form.reportValidity()) return;
    const style = TEXT_STYLES[Number(fields.textStyle.value)] || TEXT_STYLES[0];
    const unchangedSize = fields.textSizePt.value === originalPtDisplay;
    const unchangedStyle = fields.textStyle.value === originalStyleDisplay;
    const next = {
      ...loadDefaults(),
      strokeWidth: Number(fields.strokeWidth.value),
      strokeLevel: Number(fields.strokeLevel.value),
      fillLevel: Number(fields.fillLevel.value),
      textSizeMm: unchangedSize ? finiteDefault(original.textSizeMm, DEFAULT_TEXT_SIZE_MM, ptToMm(MIN_TEXT_PT)) : ptToMm(Number(fields.textSizePt.value)),
      textFont: fields.textFont.value,
      textWeight: unchangedStyle ? original.textWeight : style.fontWeight,
      textStyle: unchangedStyle ? original.textStyle : style.fontStyle,
    };
    if (!saveDefaults(next)) { notify("저장 공간이 부족해 저장하지 못했습니다. 입력값을 유지했으니 다시 시도해 주세요."); return; }
    window.dispatchEvent(new CustomEvent("5e:tool-defaults-saved", { detail: next }));
    hideModal();
  });

  /* ----- 설정 파일 저장/불러오기 dropdown 항목 wiring ----- */
  // 숨김 파일 입력은 여기서 만들어 index.html은 마크업만 유지(project-io.js 관습).
  const settingsFileInput = document.createElement("input");
  settingsFileInput.type = "file";
  settingsFileInput.accept = ".zip,application/zip,.json,application/json";
  settingsFileInput.style.display = "none";
  document.body.appendChild(settingsFileInput);

  const exportBtn = document.getElementById("settings-export");
  if (exportBtn) exportBtn.addEventListener("click", openExportDialog);

  const importBtn = document.getElementById("settings-import");
  if (importBtn) importBtn.addEventListener("click", () => settingsFileInput.click());

  settingsFileInput.addEventListener("change", () => {
    const file = settingsFileInput.files && settingsFileInput.files[0];
    if (file) importSettingsFile(file);
    // 같은 파일을 다시 선택해도 change가 발생하도록 초기화.
    settingsFileInput.value = "";
  });
}
