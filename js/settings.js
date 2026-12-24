import { SHORTCUT_GROUPS, KEYLESS_NAMES, formatKey, formatKeys } from "./shortcut-catalog.js?v=1.7.0-four-session-integration";
import { featureStatsAvailable, featureStatsOn, setFeatureStats } from "./feature-stats.js?v=1.8.1-feature-stats";
import { harnessEnabled, setHarnessEnabled } from "./harness-flag.js?v=1.8.0-harness";
import { openFontDefaultsDialog } from "./settings-extra.js?v=1.7.0-four-session-integration";
import { shortcutsAlwaysShown, setShortcutsAlwaysShown } from "./shortcut-hints.js?v=1.7.0-four-session-integration";
import { escapeHtml } from "./html-escape.js?v=1.7.0-four-session-integration";
import { initSettingsShortcuts } from './settings-shortcuts.js?v=1.7.0-four-session-integration';
import { COLOR_MODES, COLOR_MODE_LABELS, CONTRAST_LABELS, getColorMode, setColorMode, getContrast, setContrast } from './color-mode.js?v=1.7.0-four-session-integration';
import { previewStorage as localStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
import { IMAGE_CHROME_ITEMS, imageChromeShown, setImageChromeShown } from './image-chrome-prefs.js?v=1.7.0-four-session-integration';
import { IMAGE_VIEW_TOGGLES } from './image-view-toggles.js?v=1.8.0-1211';
import {
  GEMINI_IMAGE_MODEL_CHOICES,
  getAiProvider,
  setAiProvider,
  verifiedProvider, markProvider, getGeminiApiKey,
  setGeminiApiKey,
  getGeminiImageModel,
  setGeminiImageModel,
  createGeminiEngineAi,
} from './gemini-provider.js?v=1.7.0-four-session-integration';
import { getDeepSeekApiKey, setDeepSeekApiKey, getDeepSeekModel, setDeepSeekModel, DEEPSEEK_MODEL_CHOICES, callDeepSeek } from './deepseek-harness-agent.js?v=1.8.0-harness';
import { getClaudeApiKey, setClaudeApiKey, getClaudeModel, setClaudeModel, getClaudeMode, setClaudeMode, CLAUDE_MODEL_CHOICES, claudeApiModelId, callClaude } from './claude-harness-agent.js?v=1.8.0-harness';
import { ensureSettingsAiStyles, USER_NAME_KEY, getUserName, userNameRow, wireUserName, aiConnectHtml, initialConnectTarget, wireAiConnect, featuresHtml, wireFeatures, paintFeatureAvailability } from './settings-ai.js?v=1.8.0-1214';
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

/* ----- D2: 출제 기본값 load/save ----- */
const HARNESS_DEFAULTS_SCHEMA = { count: 20, points: 2, format: "수능", choices: 5 };
export function loadHarnessDefaults() {
  try { return { ...HARNESS_DEFAULTS_SCHEMA, ...JSON.parse(localStorage.getItem(HARNESS_DEFAULTS_KEY)) }; }
  catch { return { ...HARNESS_DEFAULTS_SCHEMA }; }
}
function saveHarnessDefaults(d) {
  try { localStorage.setItem(HARNESS_DEFAULTS_KEY, JSON.stringify(d)); return true; } catch { return false; }
}

/* ----- D4: 대화 자동 압축 load/save ----- */
const HARNESS_CHAT_SCHEMA = { auto: true, threshold: 80, scrub: true };
export function loadHarnessChat() {
  try { return { ...HARNESS_CHAT_SCHEMA, ...JSON.parse(localStorage.getItem(HARNESS_CHAT_KEY)) }; }
  catch { return { ...HARNESS_CHAT_SCHEMA }; }
}
function saveHarnessChat(d) {
  try { localStorage.setItem(HARNESS_CHAT_KEY, JSON.stringify(d)); return true; } catch { return false; }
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
// D2: 출제 기본값 — 새 시험지를 만들 때 처음 쓰는 값(하네스가 읽는다)
const HARNESS_DEFAULTS_KEY = "5e.harness.defaults.v1";
// D4: 대화 자동 압축·훑어보기 — 대화가 길어질 때 설정(하네스가 읽는다)
const HARNESS_CHAT_KEY = "5e.harness.chat.v1";
const PERSONAL_KEYS = [USER_NAME_KEY, MULTI_PLACE_KEY, DEFAULTS_KEY, THEME_KEY, PERSONAL_OBJECTS_KEY, SUBJECT_KEY, PREVIEW_BG_KEY, SCREEN_KEY, REF_MEMO_KEY, SHORTCUT_PLATFORM_KEY, OBJECT_FAVORITES_KEY, ASSET_FAVORITES_KEY, PERSONAL_CATEGORIES_KEY, HARNESS_DEFAULTS_KEY, HARNESS_CHAT_KEY];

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
  { key: SCREEN_KEY,            label: "설정 (화면 크기)" },
  { key: SHORTCUT_PLATFORM_KEY, label: "설정 (단축키 운영체제)" },
  { key: PERSONAL_OBJECTS_KEY,  label: "퍼스널 오브젝트 라이브러리" },
  { key: PREVIEW_BG_KEY,        label: "인쇄 비교 배경 이미지" },
  { key: REF_MEMO_KEY,          label: "참고 창 문항별 메모" },
  { key: OBJECT_FAVORITES_KEY,  label: "오브젝트 별표 (도구)" },
  { key: ASSET_FAVORITES_KEY,   label: "오브젝트 별표 (그림)" },
  { key: PERSONAL_CATEGORIES_KEY, label: "내 오브젝트 분류" },
  { key: HARNESS_DEFAULTS_KEY,    label: "출제 기본값" },
  { key: HARNESS_CHAT_KEY,        label: "대화 설정 (압축·훑어보기)" },
  { key: USER_NAME_KEY,           label: "이름" },
];

/* ===== 환경 설정 (12-10 안티그래비티식 한 장) =====
 * 각 줄은 "이미 있는 기능"을 제자리에 모으는 것이 원칙 — 여기서 새 기능을 발명하지 않는다.
 * 기존 대화상자(오브젝트 설정·백업·복원)는 복제하지 않고 원래 버튼을 눌러 재사용한다. */
// 12-10 시안 2판 PART 2: 설정은 안티그래비티식 한 장 — 왼쪽 찾기·묶음 목록, 오른쪽 그 쪽의 묶음 카드.
// 칸 이름(id)과 연결은 예전 탭 창 그대로 두고 겉모습만 바꿨다(배선은 아래에서 한 번만).
const PREF_PAGES = [
  // 12-14 개편 시안: 일반 · AI 연결 · 기능별 설정 · 데이터 · 정보. 칸 id는 그대로 두고 묶음만 바꿨다.
  { id: "general", group: "설정", label: "일반", icon: "half", desc: "이름, 화면, 시작 화면, 화면 구성을 정해요." },
  { id: "connect", group: "설정", label: "AI 연결", icon: "link", desc: "ChatGPT · Claude · Gemini · DeepSeek · Grok을 계정이나 API 키로 연결하고 관리해요." },
  // D4: 대화 — 입력칸·AI가 고치는 방식·대화 길이(자동 압축·훑어보기)를 한 곳에.
  { id: "chat", group: "설정", label: "대화", icon: "chat", desc: "입력칸, AI가 고치는 방식, 폴더, 참고 자료, 대화가 길어질 때를 정해요." },
  // 12-11 원칙 ②(A11): 단축키 목록 보기와 바꾸기를 한 곳에 — ⌘/·이름 칸 메뉴 「도움말 · 단축키」가 이 쪽을 바로 연다(옛 목록 창은 뺐다).
  { id: "shortcuts", group: "설정", label: "단축키", icon: "kbd", desc: "모든 단축키를 묶음별로 보고, 키 표기 기준과 단추에 키 보이기를 바꿔요." },
  { id: "features", group: "기능별 설정", label: "AI 모델 · 효과", icon: "cards", desc: "기능마다 쓸 모델과 생각 깊이, 화면 효과를 정해요." },
  { id: "image", group: "기능별 설정", label: "image", brand: true, icon: "img", desc: "그림 편집기의 캔버스와 새로 그리는 도형·글자의 기본값이에요." },
  { id: "exam", group: "기능별 설정", label: "exam", brand: true, icon: "paper", desc: "새 시험지를 만들 때 처음 쓰는 값이에요. 지금 시험지는 그 화면에서 바꿔요." },
  { id: "hwp", group: "기능별 설정", label: "hwp", brand: true, icon: "hwp", desc: "한글 문서 조판과 글꼴, 인쇄 비교를 관리합니다." },
  { id: "library", group: "데이터", label: "라이브러리", icon: "book", desc: "기출 참고 창에 적어 둔 문항별 메모예요." },
  { id: "storage", group: "데이터", label: "백업 · 복원", icon: "disk", desc: "개인 설정·퍼스널 라이브러리·현재 작업을 한 파일로 묶어 다른 PC로 옮겨요." },
  { id: "about", group: "5E", label: "정보", icon: "info", desc: "판 정보와 라이선스예요." },
];
const PREF_ICONS = {
  half: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  img: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  cards: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  hwp: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 3v18M7 7h3M7 10h3M14 7h3M14 10h3"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  disk: '<path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7 3v5h8V3M7 21v-7h10v7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  kbd: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 9.5h.01M9.5 9.5h.01M13 9.5h.01M16.5 9.5h.01M9 12.5h6M8 15.5h8"/>',
  chat: '<path d="M5 5h14v10H9l-4 4z"/>',
  paper: '<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4M9.5 12h6M9.5 15.5h6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
};
const prefIcon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${PREF_ICONS[name] || ""}</svg>`;

function prefStyles() {
  return `
    .settings-preferences-overlay { z-index: 30020 !important; background: rgba(0,0,0,.42); }
    .settings-preferences-overlay > .modal.ag-sheet { display: flex !important; flex-direction: row !important; width: auto !important; max-width: none !important; height: auto !important; max-height: none !important; padding: 0 !important; gap: 0 !important; overflow: hidden !important; }
    .ag-sheet { position: fixed; inset: 36px max(36px, calc((100vw - 1120px) / 2)); display: flex; overflow: hidden; padding: 0;
      width: auto; max-width: none; max-height: none; background: var(--ds-app, var(--bg-panel)); color: var(--ds-ink, var(--text-primary));
      border: 1px solid var(--ds-line, var(--c-border)); border-radius: var(--ds-radius-lg); box-shadow: 0 24px 64px rgba(0,0,0,.35); font-family: var(--ds-font, inherit); }
    .ag-sheet svg { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
    .ag-nav { width: 232px; flex: none; display: flex; flex-direction: column; padding: 14px 10px 10px; background: var(--ds-panel, var(--bg-panel));
      border-right: 1px solid var(--ds-line, var(--c-border)); overflow: auto; }
    .ag-search { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 10px 0 12px; border-radius: var(--ds-radius); margin-bottom: 6px;
      background: var(--ds-field, var(--bg-input)); border: 1px solid var(--ds-line-strong, var(--c-border)); color: var(--ds-ink-3, var(--text-secondary)); }
    .ag-search:focus-within { border-color: var(--ds-accent, var(--accent)); box-shadow: 0 0 0 3px var(--ds-soft-bg, transparent); color: var(--ds-ink, var(--text-primary)); }
    .ag-sheet .ag-search input#pref-search, .ag-sheet .ag-search input#pref-search:focus, .ag-sheet .ag-search input#pref-search:focus-visible { background: transparent !important; border: 0 !important; box-shadow: none !important; outline: none !important; padding: 0 !important; height: auto !important; }
    .ag-search input { all: unset; flex: 1; min-width: 0; font-size: 13.5px; color: var(--ds-ink, var(--text-primary)); }
    .ag-search input::placeholder { color: var(--ds-ink-3, var(--text-secondary)); }
    .ag-search kbd { font: 500 11.5px/1 var(--ds-font, inherit); color: var(--ds-ink-3, var(--text-secondary)); border: 1px solid var(--ds-line, var(--c-border)); border-radius: var(--ds-radius-sm); padding: 3px 5px; }
    .ag-g { font-size: 11.5px; color: var(--ds-ink-3, var(--text-secondary)); margin: 12px 10px 3px; }
    .ag-item { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 9px; height: 32px; padding: 0 10px; border-radius: var(--ds-radius);
      color: var(--ds-ink-2, var(--text-secondary)); font-size: 13.5px; white-space: nowrap; }
    .ag-item:hover { background: var(--ds-hover, var(--btn-tool-hover)); color: var(--ds-ink, var(--text-primary)); }
    .ag-item:focus-visible { outline: 2px solid var(--ds-accent, var(--accent)); outline-offset: -2px; }
    .ag-item.is-on { background: var(--ds-selected, var(--btn-tool-hover)); color: var(--ds-ink, var(--text-primary)); font-weight: 500; }
    .ag-item .b { font: italic 700 14.5px var(--ds-font-brand, Georgia, serif); }
    .ag-item .cnt { margin-left: auto; font-size: 11.5px; color: var(--ds-ink-3, var(--text-secondary)); background: var(--ds-selected, var(--btn-tool-hover)); border-radius: var(--ds-radius); padding: 1px 6px; }
    .ag-item.is-faded { opacity: .38; }
    .ag-sp { flex: 1; min-height: 12px; }
    .ag-me { display: flex; align-items: center; gap: 10px; padding: 10px 8px 2px; margin-top: 6px; border-top: 1px solid var(--ds-line, var(--c-border)); }
    .ag-me .av { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; background: var(--ds-raise, var(--bg-input)); color: var(--ds-ink-2, var(--text-secondary)); }
    .ag-me b { display: block; font-weight: 500; font-size: 13px; }
    .ag-me small { display: block; font-size: 11.5px; color: var(--ds-ink-3, var(--text-secondary)); }
    .ag-body { flex: 1; min-width: 0; overflow: auto; padding: 34px 48px 48px; position: relative; }
    .ag-close { position: absolute; top: 14px; right: 14px; }
    .ag-close.modal-btn { width: 32px; height: 32px; min-height: 0; padding: 0; display: grid; place-items: center; border-radius: var(--ds-radius); }
    .ag-page { display: none; max-width: 720px; margin: 0 auto; }
    .ag-page.is-on { display: block; }
    .ag-h1 { margin: 0 0 4px; font-size: 22px; font-weight: 600; letter-spacing: -.3px; }
    .ag-d1 { margin: 0 0 22px; font-size: 13px; color: var(--ds-ink-3, var(--text-secondary)); word-break: keep-all; }
    .ag-h2 { margin: 22px 2px 8px; font-size: 13px; font-weight: 600; color: var(--ds-ink-2, var(--text-secondary)); }
    .ag-r.is-key { min-height: 36px; padding: 6px 16px; }
    .ag-r.is-key .n { font-size: 13px; color: var(--ds-ink-2, var(--text-secondary)); }
    .ag-kbd { flex: none; padding: 2px 7px; border: 1px solid var(--ds-line, var(--c-border)); border-bottom-width: 2px; border-radius: var(--ds-radius-sm, 6px); background: var(--ds-raise, transparent); color: var(--ds-ink, var(--text-primary)); font: 500 12px/1.5 var(--ds-font, inherit); white-space: nowrap; }
    .ag-keyless { margin: 14px 2px 4px; font-size: 12px; line-height: 1.6; color: var(--ds-ink-3, var(--text-secondary)); }
    .ag-sheet.is-searching .ag-keyless { display: none; }
    .ag-h2 .bb { font: italic 700 14px var(--ds-font-brand, Georgia, serif); }
    .ag-h2 .crumbs { display: none; color: var(--ds-ink-3, var(--text-secondary)); font-weight: 400; }
    .ag-c { border: 1px solid var(--ds-line, var(--c-border)); border-radius: var(--ds-radius-lg); background: var(--ds-panel, var(--bg-panel)); overflow: hidden; }
    .ag-r { display: flex; align-items: center; gap: 16px; min-height: 54px; padding: 10px 16px; border-top: 1px solid var(--ds-line, var(--c-border)); }
    .ag-r:first-child { border-top: 0; }
    .ag-r .n { flex: 1; min-width: 0; font-size: 13.5px; color: var(--ds-ink, var(--text-primary)); word-break: keep-all; }
    .ag-r .n small { display: block; margin-top: 3px; font-size: 12px; line-height: 1.45; color: var(--ds-ink-3, var(--text-secondary)); }
    .ag-r .ctl { flex: none; display: flex; align-items: center; gap: 6px; max-width: 60%; }
    .ag-r.is-wide { flex-wrap: wrap; } .ag-r.is-wide .ctl { max-width: none; width: 100%; }
    .ag-r mark { background: var(--ds-soft-bg, rgba(255,214,0,.35)); color: inherit; border-radius: 3px; padding: 0 1px; }
    .ag-seg { display: inline-flex; flex-wrap: wrap; max-width: 100%; padding: 2px; gap: 2px; border-radius: var(--ds-radius); background: var(--ds-field, var(--bg-input)); border: 1px solid var(--ds-line, var(--c-border)); }
    .ag-seg .pref-scale-btn { min-height: 0; height: 26px; padding: 0 10px; border: 0; border-radius: var(--ds-radius-sm); background: transparent; font: 400 13px/1 var(--ds-font, inherit); white-space: nowrap; }
    .ag-seg .pref-scale-btn[aria-pressed="true"] { background: var(--ds-raise, var(--control-selected-bg)); color: var(--ds-ink, var(--text-primary)); box-shadow: 0 1px 2px rgba(0,0,0,.18); }
    .ag-switch { all: unset; cursor: pointer; position: relative; width: 34px; height: 20px; border-radius: var(--ds-radius); flex: none; background: rgba(127,127,127,.45); transition: background .15s; }
    .ag-switch::after { content: ""; position: absolute; left: 2px; top: 2px; width: 16px; height: 16px; border-radius: var(--ds-radius-sm); background: #fff; transition: transform .15s; box-shadow: 0 1px 2px rgba(0,0,0,.3); }
    .ag-sheet .ag-switch { background: rgba(127,127,127,.45) !important; border: 0 !important; padding: 0 !important; min-height: 0 !important; }
    /* N-20: 공용 규칙(:root:not(...) :is(#graph-modal-overlay, .settings-preferences-overlay …) button … background:transparent !important)에 id가 있어 더 셌다. :not(#_)로 id 한 단계를 올려 꺼진 바탕을 칠한다(:not은 안 맞는 id라 실제 조건은 늘지 않는다). */
    /* 12-11 C05: 꺼진 바탕은 칸 바탕과 3:1 이상(--ds-switch-off), 흰 점도 바탕과 3:1 이상. 켜진 것은 공용 「고른 칸」 규칙(옅은 면)이 덮지 않게 같은 세기로 강조색을 칠한다. */
    .ag-sheet .ag-switch:not([aria-checked="true"]):not(:checked):not(#_):not(#_) { background: var(--ds-switch-off, rgba(127,127,127,.45)) !important; }
    .ag-sheet .ag-switch:is([aria-checked="true"], :checked):not(#_):not(#_) { background: var(--ds-accent, var(--accent)) !important; outline: 0 !important; }
    .ag-sheet .ag-switch:is([aria-checked="true"], :checked)::after { background: var(--ds-accent-ink, #fff); }
    .ag-switch[aria-checked="true"], input.ag-switch:checked { background: var(--ds-accent, var(--accent)); }
    .ag-switch[aria-checked="true"]::after, input.ag-switch:checked::after { transform: translateX(14px); }
    .ag-switch:focus-visible { outline: 2px solid var(--ds-accent, var(--accent)); outline-offset: 2px; }
    input.ag-switch { appearance: none; -webkit-appearance: none; margin: 0; }
    .ag-cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 12px; }
    .ag-card.pref-scale-btn { all: unset; box-sizing: border-box; cursor: pointer; display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: var(--ds-radius-lg);
      border: 1px solid var(--ds-line, var(--c-border)); background: var(--ds-panel, var(--bg-panel)); font-size: 13px; color: var(--ds-ink-2, var(--text-secondary)); }
    .ag-card.pref-scale-btn:hover { border-color: var(--ds-line-strong, var(--c-border)); color: var(--ds-ink, var(--text-primary)); }
    .ag-card.pref-scale-btn[aria-pressed="true"] { border-color: var(--ds-accent, var(--accent)); color: var(--ds-ink, var(--text-primary)); box-shadow: 0 0 0 1px var(--ds-accent, var(--accent)); }
    .ag-card.pref-scale-btn:focus-visible { outline: 2px solid var(--ds-accent, var(--accent)); outline-offset: 2px; }
    .ag-sw { height: 64px; border-radius: var(--ds-radius); display: flex; overflow: hidden; border: 1px solid rgba(127,127,127,.25); }
    .ag-sw i { display: block; } .ag-sw i:nth-child(1) { width: 28%; } .ag-sw i:nth-child(2) { flex: 1; } .ag-sw i:nth-child(3) { width: 20%; }
    .ag-sw[data-sw="navy"] i:nth-child(1) { background: #151b26; } .ag-sw[data-sw="navy"] i:nth-child(2) { background: #0f141c; } .ag-sw[data-sw="navy"] i:nth-child(3) { background: #1b2331; }
    .ag-sw[data-sw="graphite"] i:nth-child(1) { background: #222; } .ag-sw[data-sw="graphite"] i:nth-child(2) { background: #181818; } .ag-sw[data-sw="graphite"] i:nth-child(3) { background: #2a2a2a; }
    .ag-sw[data-sw="white"] i:nth-child(1) { background: #f3f4f6; } .ag-sw[data-sw="white"] i:nth-child(2) { background: #fff; } .ag-sw[data-sw="white"] i:nth-child(3) { background: #eceef1; }
    .ag-sheet .modal-select, .ag-sheet .modal-input, .ag-sheet #pref-gemini-key, .ag-sheet #pref-gemini-model, .ag-sheet #pref-deepseek-key, .ag-sheet #pref-deepseek-model, .ag-sheet #pref-claude-key, .ag-sheet #pref-claude-model { height: 30px; box-sizing: border-box; }
    .ag-sheet .ag-r .modal-btn { white-space: nowrap; height: 30px; min-height: 0; padding: 0 12px; border-radius: var(--ds-radius); border: 1px solid var(--ds-line-strong, rgba(127,127,127,.4)) !important; background: var(--ds-raise, transparent) !important; }
    .ag-sheet .ag-r .modal-btn:hover { background: var(--ds-hover, var(--btn-tool-hover)); }
    .ag-card .t { padding: 0 2px; }
    .ag-sheet .settings-number-unit { display: inline-flex; align-items: center; gap: 4px; }
    .ag-sheet #pref-grid-interval { width: 72px; }
    .ag-sheet .pref-note { margin: 8px 2px 0; font-size: 12px; color: var(--ds-ink-3, var(--text-secondary)); }
    .ag-sheet .pref-zoom-val { font: 500 12px/1 var(--ds-font, inherit); color: var(--ds-ink-2, var(--text-secondary)); }
    .ag-empty { display: none; padding: 40px 0; text-align: center; color: var(--ds-ink-3, var(--text-secondary)); font-size: 13px; }
    .ag-sheet.is-searching .ag-page { display: block; }
    .ag-provider>summary.ag-h2{cursor:pointer;display:flex;align-items:center;gap:10px;padding:13px 8px;margin:0;border-bottom:1px solid var(--ds-line,#8883)}
    .ag-provider>summary::-webkit-details-marker{display:none}
    .ag-provider>summary:after{content:"›";font-size:18px;transition:transform .18s}
    .ag-provider[open]>summary:after{transform:rotate(90deg)}
    .ag-provider .provider-status{margin-left:auto;font-size:12px;font-weight:500}
    .ag-provider .provider-status.ok{color:var(--ds-soft-ink,#43816e)}
    .ag-sheet.is-searching .ag-page.is-miss, .ag-sheet.is-searching .ag-r.is-miss, .ag-sheet.is-searching .ag-sec.is-miss,
    .ag-sheet.is-searching .ag-d1, .ag-sheet.is-searching .ag-page > .ag-h1, .ag-sheet.is-searching .ag-cards.is-miss { display: none; }
    .ag-sheet.is-searching .ag-h2 .crumbs { display: inline; }
    .ag-sheet.is-searching .ag-page { margin-bottom: 0; }
    .ag-sheet.is-searching .ag-empty.is-on { display: block; }
    .ag-results { display: none; margin: 0 auto 4px; max-width: 720px; font-size: 22px; font-weight: 600; }
    .ag-sheet.is-searching .ag-results { display: block; }
    @media (max-width: 760px) { .ag-sheet { inset: 0; border-radius: 0; }
      /* N-16: 좁은 화면에서는 왼쪽 목록 대신 위 한 줄(가로로 밀어 보는 고르개) */
      .settings-preferences-overlay > .modal.ag-sheet { flex-direction: column !important; }
      .ag-nav { width: auto; flex-direction: row; align-items: center; gap: 4px; padding: 8px 10px; overflow-x: auto; overflow-y: hidden; border-right: 0; border-bottom: 1px solid var(--ds-line, var(--c-border)); }
      .ag-nav .ag-search { flex: none; width: 150px; margin: 0 6px 0 0; } .ag-nav .ag-search kbd, .ag-nav .ag-g, .ag-nav .ag-sp, .ag-nav .ag-me { display: none; }
      .ag-nav .ag-item { flex: none; } .ag-body { flex: 1; min-height: 0; }
      .ag-r { flex-wrap: wrap; gap: 8px 16px; } .ag-r .ctl { max-width: none; width: 100%; flex-wrap: wrap; }
      .ag-body { padding: 28px 18px 40px; } .ag-cards { grid-template-columns: 1fr; } }
  `;
}

function prefRow(name, desc, control, { wide = false, keys = "", cls = "", attrs = "" } = {}) {
  return `<div class="ag-r${wide ? " is-wide" : ""}${cls ? ` ${cls}` : ""}" data-keys="${keys}"${attrs ? ` ${attrs}` : ""}><span class="n"><span class="t">${name}</span>${desc ? `<small>${desc}</small>` : ""}</span><span class="ctl">${control}</span></div>`;
}
const prefSwitch = (attrs) => `<button type="button" class="ag-switch" role="switch" aria-checked="false" ${attrs}></button>`;
const harnessOn = () => !!document.getElementById("harness-workspace") || harnessEnabled();

function prefPagesHtml(currentScreen) {
  const releaseVersion = document.querySelector("[data-release-version]")?.textContent.trim() || "";
  const sec = (title, rows) => `<section class="ag-sec"><h3 class="ag-h2"><span class="crumbs"></span>${title}</h3><div class="ag-c">${rows}</div></section>`;
  const open = (label, attrs) => `<button type="button" class="modal-btn" ${attrs}>${label}</button>`;
  const pages = {
    general: `
      ${sec("나", userNameRow(prefRow, localStorage))}
      <section class="ag-sec"><h3 class="ag-h2"><span class="crumbs"></span>화면 색</h3>
        <div class="ag-cards" role="group" aria-label="화면 색">
          ${COLOR_MODES.map((mode) => `<button type="button" class="ag-card pref-scale-btn" data-color-mode-choice="${mode}" aria-pressed="false"><span class="ag-sw" data-sw="${mode}"><i></i><i></i><i></i></span><span class="t">${COLOR_MODE_LABELS[mode]}</span></button>`).join("")}
        </div>
        <div class="ag-c">
          ${harnessOn() ? prefRow("시스템 색 따라가기", "맥이 밝으면 화이트, 어두우면 마지막으로 고른 어두운 색", prefSwitch('id="pref-color-auto"'), { keys: "테마 다크 라이트 자동" }) : ""}
          ${prefRow("선명도", "선명하게는 경계선·선이 더 진하고 층 간격이 넓어요", `<span class="ag-seg" role="group" aria-label="선명도">${Object.entries(CONTRAST_LABELS).map(([v, t]) => `<button type="button" class="pref-scale-btn" data-contrast-choice="${v}" aria-pressed="false">${t}</button>`).join("")}</span>`, { keys: "대비 진하게 경계선 contrast" })}
          ${prefRow("화면 크기", "글씨와 도구 칸이 함께 바뀌어요. 브라우저 확대와는 따로예요", `<span class="ag-seg" role="group" aria-label="화면 크기">${SCREEN_PRESETS.map((preset) => `<button type="button" class="pref-scale-btn" data-screen-size="${preset.id}" aria-pressed="${preset.id === currentScreen}">${preset.label}</button>`).join("")}</span>`, { keys: "글씨 크기 글자 크기 배율 패널" })}
        </div>
      </section>
      ${sec("시작", prefRow("대화 화면", "켜면 왼쪽 옆줄과 대화 화면으로 시작하고 image·exam·hwp가 그 오른쪽에 열려요. 끄면 1.7처럼 도구 화면으로 시작해요(다시 열 때 적용)", `<span class="ag-seg" role="group" aria-label="대화 화면"><button type="button" class="pref-scale-btn" data-harness-toggle="1" aria-pressed="false">켜기</button><button type="button" class="pref-scale-btn" data-harness-toggle="0" aria-pressed="false">끄기</button></span>`, { keys: "하네스 첫 화면 시작 화면 옆줄" })
        + prefRow("화면 구성", "Lite는 image의 자주 쓰는 도구만 크게 보여 줘요. 바꾸기 전에 지금 작업을 어떻게 할지 물어요", `<span class="ag-seg" role="group" aria-label="화면 구성"><button type="button" class="pref-scale-btn" data-view-mode-choice="pro" aria-pressed="false">Pro</button><button type="button" class="pref-scale-btn" data-view-mode-choice="lite" aria-pressed="false">Lite</button></span>`, { keys: "Pro Lite 프로 라이트 모드 간단" }))}
      ${sec("이용 통계", (globalThis.fiveEDesktop?.usage ? prefRow("하루 이용 수 세기", "5E를 고칠 곳을 찾는 데만 써요. 무작위 번호와 날짜만 보내요", prefSwitch('id="pref-usage" disabled'), { keys: "통계 집계 개인정보" }) : "")
        + prefRow("기능 사용 통계 보내기", "어떤 기능을 썼고 성공했는지만 보내요. 동의하기 전에는 보내지 않아요", prefSwitch('id="pref-feature-stats"'), { keys: "통계 집계 개인정보 동의" }))}
      `,
    // D4: 대화 — 입력칸(일반에서 옮김)·대화 길이(자동 압축·훑어보기)·AI가 고치는 방식(일반에서 옮김)
    chat: (() => {
      const hc = loadHarnessChat();
      return `
      ${harnessOn() ? sec("입력칸", `
        ${prefRow("시험지 양식", "학교 한글 양식을 등록하고 수능 기출을 넣어 봅니다", '<button type="button" class="ag-btn" data-school-form>양식 등록</button>')}
        ${prefRow("일하는 중에 쓴 말", "AI가 일하는 동안 보낸 말을 언제 전할지 정해요", `<span class="ag-seg" role="group" aria-label="일하는 중에 쓴 말"><button type="button" class="pref-scale-btn" data-hx-busy="queue" aria-pressed="false">줄 세우기</button><button type="button" class="pref-scale-btn" data-hx-busy="steer" aria-pressed="false">바로 보내기</button></span>`, { keys: "대화 입력 보내기 대기" })}
        ${prefRow("보내기 키", "다른 쪽 키는 줄바꿈이에요", `<span class="ag-seg" role="group" aria-label="보내기 키"><button type="button" class="pref-scale-btn" data-hx-send="enter" aria-pressed="false">Enter</button><button type="button" class="pref-scale-btn" data-hx-send="mod" aria-pressed="false">${/Mac/.test(navigator.platform)?'⌘Enter':'Ctrl+Enter'}</button></span>`, { keys: "엔터 전송 줄바꿈" })}`) : ""}
      ${sec("대화 길이", `
        ${prefRow("자동 압축", "앞 대화의 일부를 발췌해 새 대화 맥락으로 보내요. 원문은 그대로 남아요", prefSwitch(`id="pref-chat-auto" aria-checked="${hc.auto}"`), { keys: "자동 압축 요약 맥락" })}
        ${prefRow("압축 시점", "대화 32,000자를 기준으로 앞부분을 발췌해요", `<span class="ag-seg" role="group" aria-label="압축 시점"><button type="button" class="pref-scale-btn" data-chat-threshold="70" aria-pressed="${hc.threshold === 70}">70%</button><button type="button" class="pref-scale-btn" data-chat-threshold="80" aria-pressed="${hc.threshold === 80}">80%</button><button type="button" class="pref-scale-btn" data-chat-threshold="90" aria-pressed="${hc.threshold === 90}">90%</button></span>`, { keys: "압축 시점 맥락 퍼센트" })}
        ${prefRow("훑어보기 막대", "대화 칸 오른쪽에 세로 눈금이 나와요. 눈금에 커서를 올리면 그 말의 미리보기가 보여요", prefSwitch(`id="pref-chat-scrub" aria-checked="${hc.scrub}"`), { keys: "훑어보기 스크럽 눈금" })}
        ${prefRow("지금 대화", "", open("지금 압축", 'id="pref-chat-compress-now"'), { keys: "지금 압축 수동" })}`)}
      ${harnessOn() ? sec("AI가 고치는 방식", `
        ${prefRow("새 대화 진행 방식", "진행 중인 대화는 입력창에서 따로 바꿀 수 있어요.", `<select class="modal-select" id="pref-hx-perm" aria-label="새 대화 진행 방식"><option value="direct">자동 · 승인 없이 수정</option><option value="ask">반자동 · 문항별 승인</option><option value="manual">수동 · 단계별 확인</option></select>`, { keys: "자동 반자동 수동 권한" })}
        ${prefRow("음성 입력", "입력창에 마이크를 표시합니다. 녹음은 이 기기에서 처리합니다.", prefSwitch('data-hx-ref="5e.harness.voice"'))}
        ${prefRow("받아쓰기 자동 교정", "과목 이름과 단위 표기를 이 기기에서 다듬습니다.", prefSwitch('data-hx-ref="5e.harness.correct"'))}`) : ""}
      ${harnessOn() ? sec("폴더", `
        ${prefRow("작업 폴더", "파일은 여기에 저장돼요", open("폴더 관리", 'id="hx-folders"'), { keys: "작업 폴더 저장 경로" })}
        ${prefRow("레퍼런스 폴더", "읽기 전용이에요. 기출·교과서 등 참고 자료를 넣어 두세요", open("폴더 관리", 'id="hx-folders-ref"'), { keys: "레퍼런스 폴더 읽기 전용 참고" })}`) : ""}
      ${harnessOn() ? sec("참고 자료", `
        ${prefRow("기출 참고", "설계·초안 때 평가원·학평 기출을 근거로 찾아 봐요", prefSwitch('data-hx-ref="5e.harness.past"'), { keys: "근거 평가원 학평" })}
        ${prefRow("교육과정 참고", "2022 개정 성취기준 원문을 근거로 붙여요", prefSwitch('data-hx-ref="5e.harness.std"'), { keys: "근거 성취기준" })}`) : ""}`;
    })(),
    shortcuts: `
      ${sec("보기", `
        ${prefRow('<label for="pref-shortcut-platform">단축키 기준</label>', "단축키 판정과 화면의 키 안내가 함께 바뀌어요", `<select id="pref-shortcut-platform" class="modal-select" data-shortcut-label-fixed><option value="auto">자동 감지</option><option value="mac">Mac (⌘)</option><option value="windows">Windows (Ctrl)</option></select>`, { keys: "맥 윈도우 운영체제" })}
        ${prefRow("단추에 단축키 늘 보이기", "끄면 ⌘를 누를 때만 보여요", prefSwitch('id="pref-shortcut-hints"'), { keys: "힌트 표시" })}
        ${prefRow("찾기", "대화·문항과 모든 단추·메뉴·설정을 이름(초성도 됨)으로 찾아요", `<kbd class="ag-kbd" data-sc-spec="${escapeHtml(JSON.stringify("Mod+K"))}">${escapeHtml(formatKey("Mod+K"))}</kbd>`, { keys: "찾기 명령 ⌘K" })}`)}
      <div data-shortcut-label-fixed>${SHORTCUT_GROUPS.map(([title, rows]) => sec(escapeHtml(title), rows.map(([label, keys]) => prefRow(escapeHtml(label), "", `<kbd class="ag-kbd" data-sc-spec="${escapeHtml(JSON.stringify(keys))}">${escapeHtml(formatKeys(keys))}</kbd>`, { cls: "is-key", attrs: "data-sc-row", keys: `${escapeHtml(title)} 단축키 키 ${escapeHtml(formatKeys(keys))}` })).join(""))).join("")}
      <p class="ag-keyless" data-shortcut-keyless>키 없이 <span data-sc-find>${escapeHtml(formatKey("Mod+K"))}</span>로 찾기: ${KEYLESS_NAMES.map(escapeHtml).join(" · ")}</p></div>`,
    // 12-14 개편: 회사 고르개 + 계정 연결 / API 연결. 입력칸·단추 id는 그대로(아래 배선·검사가 이어짐).
    connect: aiConnectHtml({ prefRow, sec, rows: {
      provider: prefRow("대화에 쓸 AI", "연결을 확인한 AI만 기능별 설정에서 모델로 고를 수 있어요.", `<span class="ag-seg" role="group" aria-label="AI 공급자"><button type="button" class="pref-scale-btn" data-ai-provider="auto" aria-pressed="false">자동</button><button type="button" class="pref-scale-btn" data-ai-provider="codex" aria-pressed="false">ChatGPT</button><button type="button" class="pref-scale-btn" data-ai-provider="claude" aria-pressed="false">Claude</button><button type="button" class="pref-scale-btn" data-ai-provider="gemini" aria-pressed="false">Gemini · API 키</button><button type="button" class="pref-scale-btn" data-ai-provider="antigravity" aria-pressed="false">Gemini · Google 계정</button><button type="button" class="pref-scale-btn" data-ai-provider="deepseek" aria-pressed="false">DeepSeek</button></span>`, { keys: "공급자 기본 AI codex chatgpt gemini gpt 제미나이 antigravity 안티그래비티 deepseek 딥시크 claude 클로드", wide: true }),
      status: `<div class="ag-r" style="border-top:0;min-height:28px;padding:0 16px 4px"><span class="n"><span class="t" style="font-size:12px;color:var(--ds-ink-3,var(--text-secondary))"><span id="pref-gemini-status"></span></span></span></div>`,
      codex: prefRow("ChatGPT 계정", "Codex에 로그인한 ChatGPT 계정으로 연결돼요. 추가 설정이 필요 없어요", `<span class="pref-zoom-val"><span id="pref-codex-state">확인 중</span></span>`, { keys: "codex chatgpt 연결 계정 로그인" }),
      codexModels: prefRow("쓸 수 있는 모델", "GPT-6.1 Sol · GPT-6 Astra · GPT-6 Luna · GPT Image", "", { keys: "chatgpt gpt 모델 버전 sol astra luna" }),
      claudeCode: prefRow("Claude 계정 (Claude Code)", "이 맥에 Claude Code가 깔려 있고 본인 계정으로 로그인돼 있어야 해요. 설치판에서만 돼요", `<span id="pref-claude-code-status" class="pref-zoom-val">확인 중</span><a class="modal-btn" id="pref-claude-code-guide" href="https://code.claude.com/docs/en/setup" target="_blank" rel="noopener" hidden>설치 안내</a>`, { keys: "claude code 클로드 코드 구독 로그인 계정" }),
      claudeKey: prefRow("Anthropic API 키", "본인 키로 쓴 만큼 요금이 나가요. 이 기기에만 저장돼요", `<input id="pref-claude-key" class="modal-input" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-…" style="flex:1;min-width:0;"><button type="button" class="modal-btn" id="pref-claude-test">연결 확인</button><button type="button" class="modal-btn" id="pref-claude-clear">지우기</button>`, { wide: true, keys: "anthropic claude 클로드 키 api" }),
      claudeModel: prefRow('<label for="pref-claude-model">기본 모델</label>', "", `<select id="pref-claude-model" class="modal-select">${CLAUDE_MODEL_CHOICES.map((m) => `<option value="${m}">Claude ${m === "opus" ? "Opus 5.5 (기본)" : m === "sonnet" ? "Sonnet 5.5" : "Haiku 5.5"}</option>`).join("")}</select>`, { keys: "claude 클로드 모델 opus sonnet haiku 5.5" }),
      agy: prefRow("Google 계정 (Antigravity)", "Antigravity에서 Google 계정으로 로그인해요. 설치판에서만 돼요", `<span id="pref-agy-status" class="pref-zoom-val">확인 중</span><button type="button" class="modal-btn" id="pref-agy-login" hidden>로그인</button><a class="modal-btn" id="pref-agy-guide" href="https://antigravity.google/" target="_blank" rel="noopener" hidden>설치 안내</a>`, { keys: "antigravity 안티그래비티 agy 구글 계정 gemini" }),
      geminiKey: prefRow("Gemini API 키", "이 브라우저에만 저장돼요", `<input id="pref-gemini-key" class="modal-input" type="password" autocomplete="off" spellcheck="false" placeholder="AIzaSy…" style="flex:1;min-width:0;"><button type="button" class="modal-btn" id="pref-gemini-test">연결 확인</button><button type="button" class="modal-btn" id="pref-gemini-clear">지우기</button>`, { wide: true, keys: "gemini 제미나이 키 api" }),
      geminiModel: prefRow('<label for="pref-gemini-model">이미지 모델</label>', "", `<select id="pref-gemini-model" class="modal-select">${GEMINI_IMAGE_MODEL_CHOICES.map((m) => `<option value="${m}">${m === "gemini-nano-banana-3" ? "Nano Banana 3 (기본)" : m.replace(/^gemini-/, "Gemini ").replace(/-flash-image$/, " Flash Image").replace(/-pro-image$/, " Pro Image")}</option>`).join("")}</select>`, { keys: "그림 모델 나노바나나 gemini image" }),
      deepseekKey: prefRow("DeepSeek API 키", "입력한 내용이 중국에 있는 DeepSeek 서버로 가요", `<input id="pref-deepseek-key" class="modal-input" type="password" autocomplete="off" spellcheck="false" placeholder="sk-…" style="flex:1;min-width:0;"><button type="button" class="modal-btn" id="pref-deepseek-test">연결 확인</button><button type="button" class="modal-btn" id="pref-deepseek-clear">지우기</button>`, { wide: true, keys: "deepseek 딥시크 키 api" }),
      deepseekModel: prefRow('<label for="pref-deepseek-model">기본 모델</label>', "", `<select id="pref-deepseek-model" class="modal-select">${DEEPSEEK_MODEL_CHOICES.map((m) => `<option value="${m}">${m === "deepseek-flash" ? "DeepSeek Flash (기본)" : m === "deepseek-v4-pro" ? "DeepSeek V4 Pro" : m}</option>`).join("")}</select>`, { keys: "deepseek 딥시크 모델 v4" }),
    } }),
    features: featuresHtml({ prefRow, sec }),
    image: `
      ${sec("캔버스", IMAGE_VIEW_TOGGLES.map((item) => prefRow(item.label, item.desc, `${item.key ? `<kbd class="ag-kbd" data-sc-spec="${escapeHtml(JSON.stringify(item.key))}">${escapeHtml(formatKey(item.key))}</kbd>` : ""}${prefSwitch(`data-img-view="${item.id}" aria-label="${item.label}"`)}`, { keys: item.keys })).join(""))}
      <section class="ag-sec settings-grid" aria-labelledby="pref-grid-title"><h3 class="ag-h2" id="pref-grid-title"><span class="crumbs"></span>격자 모양</h3><div class="ag-c">
        ${prefRow('<label for="pref-grid-opacity">격자 진하기</label>', "", '<input type="range" id="pref-grid-opacity" min="1" max="10" step="1"><output id="pref-grid-opacity-value" class="pref-zoom-val"></output>', { keys: "격자 진하기 그리드" })}
        ${prefRow('<label for="pref-grid-interval">격자 간격</label>', "", '<span class="settings-number-unit"><input class="modal-input" type="number" id="pref-grid-interval" min="1" step="any"><span>mm</span></span>', { keys: "격자 간격 그리드" })}
        ${prefRow("격자 저장", '<span id="pref-grid-status" role="status">저장하면 현재 화면과 다음 시작에 적용돼요. 그림에는 들어가지 않아요.</span>', '<button type="button" class="modal-btn" id="pref-grid-reset">변경 취소</button><button type="button" class="modal-btn modal-btn-primary" id="pref-grid-save">격자 저장</button>', { keys: "격자" })}
      </div></section>
      ${sec("화면에 보일 것", IMAGE_CHROME_ITEMS.map((item) => prefRow(item.label, item.desc, prefSwitch(`data-img-chrome="${item.id}" aria-label="${item.label} 보이기"`), { keys: item.keys })).join(""))}
      ${sec("새로 그리는 것", `
        ${prefRow("도구 기본값", "새 도형과 글자의 선·채움·글꼴이에요. 이미 그린 것은 그대로예요", open("열기", 'id="pref-open-defaults"'), { keys: "선 채움 글꼴 도형" })}
        ${prefRow("기본 글꼴", "", open("열기", 'id="pref-open-fonts"'), { keys: "폰트 글꼴" })}`)}
      ${sec("AI 이미지", `
        ${prefRow("여러 장 넣을 때 배치", "원본 칸 한 곳에 여러 장을 넣을 때 한 줄에 몇 장씩 놓을지예요. 넣을 때 「다시 묻지 않기」로 고른 값도 여기 보여요", `<span class="ag-seg" role="group" aria-label="여러 장 넣을 때 배치">${MULTI_PLACE_CHOICES.map((v) => `<button type="button" class="pref-scale-btn" data-multi-place="${v}" aria-pressed="false">${v === "ask" ? "매번 묻기" : `${v}장`}</button>`).join("")}</span>`, { wide: true, keys: "여러 장 배치 원본" })}
        ${prefRow("image 화면 열기", "캔버스에서 그림을 직접 편집해요", open("image 열기", 'data-pref-open-tool="image"'), { keys: "image 이미지 편집 열기" })}`)}`,
    // exam과 hwp의 설정은 각각 해당 도구에서 찾을 수 있게 둔다.
    hwp: `${sec("인쇄", prefRow("인쇄 비교 이미지", "인쇄 결과와 견줄 배경 이미지를 넣고 빼요", open("관리", 'id="pref-print-comparison"'), { keys: "인쇄 비교 배경" }))}
      ${sec("한글 문서", `
        ${prefRow("한글 시험지 조판", "글꼴·여백·팔레트는 hwp 화면에서 정해요", open("hwp 열기", 'data-pref-open-tool="hwp"'), { keys: "한글 조판 팔레트" })}
        ${prefRow("글꼴", "기본 글꼴 관리", open("글꼴 관리", 'id="pref-hwp-fonts"'), { keys: "글꼴 폰트" })}`)}`,
    exam: (() => {
      const hd = loadHarnessDefaults();
      return `
      ${sec("조판", `
        ${prefRow("조판 틀", "수능은 세로 2단·수능 머리, 학교는 조판 화면에서 정해요", `<span class="ag-seg" role="group" aria-label="조판 틀"><button type="button" class="pref-scale-btn" data-exam-default="format" data-val="수능" aria-pressed="${hd.format === "수능"}">수능</button><button type="button" class="pref-scale-btn" data-exam-default="format" data-val="학교" aria-pressed="${hd.format !== "수능"}">학교</button></span>`, { keys: "조판 틀 수능 학교" })}
        ${prefRow("수능 틀 · 용지 · 단", "문항 조판 설정은 exam 화면의 조판 칸에서 정해요", open("exam 열기", 'data-pref-open-tool="exam"'), { keys: "조판 용지 수능 틀 단" })}
`)}
      ${sec("문항", `
        ${prefRow('<label for="pref-exam-count">문항 수</label>', "", `<span class="settings-number-unit"><input class="modal-input" type="number" id="pref-exam-count" min="1" max="100" step="1" value="${hd.count}" style="width:72px"><span>문항</span></span>`, { keys: "문항 수 개수" })}
        ${prefRow("배점", "", `<span class="ag-seg" role="group" aria-label="배점"><button type="button" class="pref-scale-btn" data-exam-default="points" data-val="2" aria-pressed="${hd.points === 2}">2점</button><button type="button" class="pref-scale-btn" data-exam-default="points" data-val="3" aria-pressed="${hd.points === 3}">3점</button></span>`, { keys: "배점 점수" })}
        ${prefRow("선지", "", `<span class="ag-seg" role="group" aria-label="선지"><button type="button" class="pref-scale-btn" data-exam-default="choices" data-val="5" aria-pressed="${hd.choices === 5}">5지선다</button><button type="button" class="pref-scale-btn" data-exam-default="choices" data-val="4" aria-pressed="${hd.choices === 4}">4지선다</button></span>`, { keys: "선지 보기 선다" })}`)}
`;
    })(),
    library: `${sec("기출 참고 창", `
        ${prefRow("문항별 메모", "같은 문항을 다시 열면 메모가 그대로 나와요. 백업 파일에도 함께 저장돼요", '<span id="pref-memo-count" class="pref-zoom-val">0개</span><button type="button" class="modal-btn" id="pref-memo-clear">모두 지우기</button>', { keys: "메모 기출 참고" })}`)}`,
    storage: `${sec("한 파일로", `
        ${prefRow("전체 저장 (백업)", "설정·퍼스널 라이브러리·현재 작업을 고르고 한 파일로 내려받아요", open("저장", 'id="pref-export"'), { keys: "백업 내보내기" })}
        ${prefRow("불러오기 (복원)", "백업 파일을 골라 되살려요", open("불러오기", 'id="pref-import"'), { keys: "복원 가져오기" })}`)}`,
    // D3: 정보 — 버전 단일화 · 업데이트 확인 · 문제가 생겼을 때 · 만든 사람 · 라이선스
    about: (() => {
      const unifiedVersion = harnessOn() ? "1.8.0 Preview" : (releaseVersion || "1.8.0");
      return `
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:20px"><span style="font:italic 700 40px/1 var(--ds-font-brand, Georgia, serif)">5E</span><span><b style="display:block;font-size:16px;font-weight:600">과학 평가문항 제작 플랫폼</b><span style="font-size:13px;color:var(--ds-ink-3, var(--text-secondary))">${escapeHtml(unifiedVersion)}</span></span></div>
      ${sec("판", `
        ${prefRow('<span id="pref-update-status">업데이트를 확인하지 않았어요</span>', "", open("업데이트 확인", 'id="pref-update-check"'), { keys: "업데이트 확인 최신" })}`)}
      ${sec("문제가 생겼을 때", `
        ${prefRow("버그 신고", "", `<button type="button" class="modal-btn" id="pref-bug">열기</button>`, { keys: "버그 신고 오류" })}
        ${prefRow("진단 정보 복사", "판·운영체제·화면·연결 상태(키는 빼고)", open("복사", 'id="pref-diag-copy"'), { keys: "진단 정보 복사 디버그" })}
        ${prefRow("AI 오류 기록", "", open("열기", 'id="pref-error-log"'), { keys: "오류 기록 로그" })}`)}
      ${sec("만든 사람", `
        ${prefRow("© 2026 서울특별시교육청 박승연", "", `<a class="modal-btn" href="https://github.com/seungyeon980808-pixel/5E" target="_blank" rel="noopener">GitHub ↗</a>`, { keys: "만든 사람 개발자" })}`)}
      ${sec("라이선스", `
        ${prefRow('<a href="https://github.com/seungyeon980808-pixel/5E/blob/main/LICENSE" target="_blank" rel="noopener">AGPL-3.0</a> · <a href="https://github.com/seungyeon980808-pixel/5E" target="_blank" rel="noopener">소스 코드</a>', "", "", { keys: "라이선스 소스 오픈소스" })}`)}`;
    })(),
  };
  return PREF_PAGES.map((p) => `<section class="ag-page" data-panel="${p.id}" role="tabpanel" aria-label="${p.label}">
      <h2 class="ag-h1">${p.label}</h2><p class="ag-d1">${p.desc}</p>${pages[p.id]}</section>`).join("");
}

function openPreferencesDialog({ focusShortcut = false, page = "general", service } = {}) {
  ensureSettingsStyles();
  document.querySelector(".settings-preferences-overlay")?.remove();
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay settings-preferences-overlay";
  const currentScreen = loadScreenSize();
  ensureSettingsAiStyles();
  const providerName = () => { const p = getAiProvider(); return p === "claude" ? "Claude" : p === "antigravity" ? "Gemini · Google 계정" : p === "deepseek" ? "DeepSeek" : p === "codex" ? "ChatGPT" : getGeminiApiKey().length > 10 ? "Gemini · API 키" : "ChatGPT"; };
  let lastGroup = "";
  const navHtml = PREF_PAGES.map((p) => {
    const head = p.group !== lastGroup ? `<div class="ag-g">${p.group}</div>` : "";
    lastGroup = p.group;
    return `${head}<button type="button" class="ag-item" role="tab" data-tab="${p.id}" aria-selected="false">${prefIcon(p.icon)}${p.brand ? `<span class="b">${p.label}</span>` : `<span>${p.label}</span>`}<span class="cnt" hidden></span></button>`;
  }).join("");
  overlay.innerHTML = `
    <div class="modal pref-modal ag-sheet" role="dialog" aria-modal="true" aria-labelledby="pref-title">
      <style>${prefStyles()}</style>
      <nav class="ag-nav" aria-label="설정 목록">
        <h2 class="ag-title" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)"><span id="pref-title">설정</span></h2>
        <label class="ag-search">${prefIcon("search")}<input id="pref-search" type="text" placeholder="설정 찾기" autocomplete="off" aria-label="설정 찾기"><kbd>⌘F</kbd></label>
        <div role="tablist" aria-orientation="vertical" style="display:contents">${navHtml}</div>
        <div class="ag-sp"></div>
        <div class="ag-me"><span class="av">${escapeHtml(Array.from(getUserName(localStorage))[0] || "선")}</span><span><b>${escapeHtml(getUserName(localStorage))}</b><small id="pref-me-ai">${providerName()}</small></span></div>
      </nav>
      <div class="ag-body">
        <button type="button" class="modal-btn ag-close" id="pref-close" title="닫기  Esc" aria-label="닫기">${prefIcon("x")}</button>
        <div class="ag-results" id="pref-results"></div>
        ${prefPagesHtml(currentScreen)}
        <div class="ag-empty" id="pref-empty">맞는 설정이 없어요.</div>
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
  const codexState=overlay.querySelector('#pref-codex-state');
  if(codexState)Promise.resolve().then(()=>(window.fiveEDesktop||window.fiveEWebAI)?.status?.())
    .then(st=>codexState.textContent=st?.login?.loggedIn?'로그인됨':'로그인 필요')
    .catch(()=>codexState.textContent='연결 확인 필요');
  // 12-14: 회사(ChatGPT·Claude·Gemini·DeepSeek·Grok) → 계정 연결 / API 연결. 진입점(이름 칸 메뉴·모델 고르개·
  // 연결 필요 안내)은 모두 service를 넘겨 같은 회사·방식을 편다.
  const targetFor = (svc) => initialConnectTarget(svc, { provider: getAiProvider(), claudeMode: getClaudeMode(), hasGeminiKey: getGeminiApiKey().length > 10 });
  const connectUi = wireAiConnect(overlay, { target: targetFor(service), onMethod: (brand, method) => {
    // Claude는 한 번에 한 방식으로 쓴다 — 고른 방식이 곧 연결 방식(설치판이 아니면 계정 방식은 안내만).
    if (brand !== "claude") return;
    const mode = method === "account" ? "code" : "api";
    if (mode === "code" && !window.fiveEDesktop?.claudeAgent?.call) return;
    setClaudeMode(mode); syncGeminiUi();
  } });
  if (service) requestAnimationFrame(() => overlay.querySelector(".ai-brand-tabs")?.scrollIntoView({ block: "nearest" }));
  let connEpoch = 0;
  const refreshConnections = async () => {
    const epoch = ++connEpoch, text = (sel) => overlay.querySelector(sel)?.textContent || "";
    const probe = async (kind, key) => { try { return !!key && !!(await verifiedProvider(kind, key)); } catch { return false; } };
    const [gemini, deepseek, claude] = await Promise.all([probe("gemini", getGeminiApiKey()), probe("deepseek", getDeepSeekApiKey()), probe("claude", getClaudeApiKey())]);
    if (epoch !== connEpoch || !overlay.isConnected) return;
    const ok = { codex: text("#pref-codex-state") === "로그인됨", antigravity: text("#pref-agy-status") === "로그인됨", "claude-code": text("#pref-claude-code-status").includes("로그인됨"), claude, gemini, deepseek };
    connectUi.paint(ok);
    paintFeatureAvailability(overlay, { codex: ok.codex, antigravity: ok.antigravity, gemini, deepseek, claude: getClaudeMode() === "code" ? ok["claude-code"] : claude });
  };
  overlay.querySelectorAll("#pref-codex-state, #pref-agy-status, #pref-claude-code-status").forEach((el) => new MutationObserver(() => void refreshConnections()).observe(el, { childList: true, characterData: true, subtree: true }));
  const syncGeminiUi = (customStatus) => {
    void refreshConnections();
    const prov = getAiProvider();
    const hasKey = getGeminiApiKey().length > 10;
    aiProvButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.aiProvider === prov)));
    if (geminiKeyInput && document.activeElement !== geminiKeyInput) geminiKeyInput.value = getGeminiApiKey();
    if (geminiModelSelect) geminiModelSelect.value = getGeminiImageModel();
    if (geminiStatus) {
      geminiStatus.textContent = customStatus ?? (prov === "claude" ? `대화 Claude · ${getClaudeMode() === "code" ? "내 맥의 Claude Code" : getClaudeApiKey().length > 10 ? "API 키" : "API 키 없음"} · ${getClaudeModel()}` : prov === "antigravity" ? "대화 Antigravity" : prov === "deepseek" ? (getDeepSeekApiKey().length > 10 ? `대화 DeepSeek · ${getDeepSeekModel()}` : "DeepSeek 키 없음") : prov === "codex" ? "ChatGPT / Codex 사용" : hasKey ? "Gemini 우선" : "자동 선택 · ChatGPT / Codex");
    }
  };
  aiProvButtons.forEach((b) => b.addEventListener("click", () => { if (b.disabled) return; setAiProvider(b.dataset.aiProvider); const t = targetFor(); connectUi.show(t.brand, t.method); syncGeminiUi(); const me = overlay.querySelector("#pref-me-ai"); if (me) me.textContent = providerName(); }));
  // 12-11: 대화 공급자 Antigravity·DeepSeek. Antigravity는 설치판에서만(agy acp) — 웹판에서는 흐리게, 설치 안 됐으면 설치 안내.
  const agyAgent = window.fiveEDesktop?.antigravityAgent;
  const agyBtn = overlay.querySelector('[data-ai-provider="antigravity"]');
  const agyStatus = overlay.querySelector("#pref-agy-status"), agyGuide = overlay.querySelector("#pref-agy-guide");
  if (!agyAgent?.call) {
    if (agyBtn) { agyBtn.disabled = true; agyBtn.title = "설치판에서만"; agyBtn.style.opacity = "0.45"; }
    if (agyStatus) agyStatus.textContent = "설치판에서만";
  } else {
    const login = overlay.querySelector('#pref-agy-login');
    async function refreshAgy(action) {
      login.disabled = true;
      agyStatus.textContent = action === 'login' ? '로그인 대기 중' : '확인 중';
      try {
        const st = await agyAgent.call({ action });
        agyStatus.textContent = !st?.installed ? '설치 안 됨' : st.loggedIn === true ? '로그인됨' : st.loggedIn === false ? '로그인 필요' : '확인 못 함';
        agyGuide.hidden = !!st?.installed;
        login.hidden = !st?.installed;
        login.dataset.action = st?.loggedIn === false ? 'login' : 'status';
        login.textContent = login.dataset.action === 'login' ? '로그인' : '다시 확인';
        window.dispatchEvent(new Event('5e:ai-provider-changed'));
      } catch {
        agyStatus.textContent = '확인 못 함';
        login.hidden = false; login.dataset.action = 'status'; login.textContent = '다시 확인';
      } finally { login.disabled = false; }
    }
    login.onclick = () => void refreshAgy(login.dataset.action);
    void refreshAgy('status');
  }
  // 12-11: Claude 두 방식 — 내 맥의 Claude Code(설치판에서만, 공식 CLI가 알아서 인증) · 본인 Anthropic API 키(이 기기에만).
  const claudeCode = window.fiveEDesktop?.claudeAgent;
  const claudeModeButtons = [...overlay.querySelectorAll("[data-claude-mode]")];
  const claudeCodeStatus = overlay.querySelector("#pref-claude-code-status"), claudeCodeGuide = overlay.querySelector("#pref-claude-code-guide");
  const syncClaudeMode = () => { const m = getClaudeMode(); claudeModeButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.claudeMode === m))); };
  claudeModeButtons.forEach((b) => b.addEventListener("click", () => { if (b.disabled) return; setClaudeMode(b.dataset.claudeMode); syncClaudeMode(); syncGeminiUi(); }));
  if (!claudeCode?.call) {
    const codeBtn = overlay.querySelector('[data-claude-mode="code"]');
    if (codeBtn) { codeBtn.disabled = true; codeBtn.title = "설치판에서만"; codeBtn.style.opacity = "0.45"; }
    if (claudeCodeStatus) claudeCodeStatus.textContent = "설치판에서만";
  } else {
    void claudeCode.call({ action: "status" }).then((st) => {
      if (claudeCodeStatus) claudeCodeStatus.textContent = !st?.installed ? "설치 안 됨" : st.loggedIn === false ? "로그인 필요 — 터미널에서 claude 실행 뒤 /login" : st.loggedIn ? "이 맥에 있음 · 로그인됨" : "이 맥에 있음";
      if (claudeCodeGuide) claudeCodeGuide.hidden = !!st?.installed;
    }, () => { if (claudeCodeStatus) claudeCodeStatus.textContent = "확인 못 함"; if (claudeCodeGuide) claudeCodeGuide.hidden = false; });
  }
  syncClaudeMode();
  const clKeyInput = overlay.querySelector("#pref-claude-key"), clModelSelect = overlay.querySelector("#pref-claude-model");
  if (clKeyInput) clKeyInput.value = getClaudeApiKey();
  if (clModelSelect) clModelSelect.value = getClaudeModel();
  clKeyInput?.addEventListener("change", () => { setClaudeApiKey(clKeyInput.value); syncGeminiUi(); });
  clModelSelect?.addEventListener("change", () => { setClaudeModel(clModelSelect.value); syncGeminiUi(); });
  overlay.querySelector("#pref-claude-clear")?.addEventListener("click", () => { setClaudeApiKey(""); if (clKeyInput) clKeyInput.value = ""; syncGeminiUi("Anthropic 키 비워짐"); });
  overlay.querySelector("#pref-claude-test")?.addEventListener("click", async () => {
    const key = (clKeyInput?.value || getClaudeApiKey()).trim();
    if (!key) { syncGeminiUi("먼저 Anthropic API 키를 입력해 주세요"); return; }
    setClaudeApiKey(key);
    const model = claudeApiModelId(getClaudeModel());
    syncGeminiUi("Claude 연결 확인 중…");
    try {
      await callClaude({ apiKey: key, model, messages: [{ role: "user", content: "OK" }], delays: [], maxTokens: 64 });
      if (key !== getClaudeApiKey()) return;
      await markProvider("claude", key, true);
      syncGeminiUi(`Claude 연결 성공 · ${model}`);
    } catch (err) {
      if (key !== getClaudeApiKey()) return;
      await markProvider("claude", key, false);
      syncGeminiUi(`Claude 연결 실패: ${String(err?.message || err).slice(0, 48)}`); }
  });
  const dsKeyInput = overlay.querySelector("#pref-deepseek-key"), dsModelSelect = overlay.querySelector("#pref-deepseek-model");
  if (dsKeyInput) dsKeyInput.value = getDeepSeekApiKey();
  if (dsModelSelect) dsModelSelect.value = getDeepSeekModel();
  dsKeyInput?.addEventListener("change", () => { setDeepSeekApiKey(dsKeyInput.value); syncGeminiUi(); });
  dsModelSelect?.addEventListener("change", () => { setDeepSeekModel(dsModelSelect.value); syncGeminiUi(); });
  overlay.querySelector("#pref-deepseek-clear")?.addEventListener("click", () => { setDeepSeekApiKey(""); if (dsKeyInput) dsKeyInput.value = ""; syncGeminiUi("DeepSeek 키 비워짐"); });
  overlay.querySelector("#pref-deepseek-test")?.addEventListener("click", async () => {
    const key = (dsKeyInput?.value || getDeepSeekApiKey()).trim();
    if (!key) { syncGeminiUi("먼저 DeepSeek 키를 입력해 주세요"); return; }
    setDeepSeekApiKey(key);
    syncGeminiUi("DeepSeek 연결 확인 중…");
    try {
      await callDeepSeek({ apiKey: key, model: getDeepSeekModel(), messages: [{ role: "user", content: "OK" }], delays: [] });
      if (key !== getDeepSeekApiKey()) return;
      await markProvider("deepseek", key, true);
      syncGeminiUi(`DeepSeek 연결 성공 · ${getDeepSeekModel()}`);
    } catch (err) {
      if (key !== getDeepSeekApiKey()) return;
      await markProvider("deepseek", key, false);
      syncGeminiUi(`DeepSeek 연결 실패: ${String(err?.message || err).slice(0, 48)}`); }
  });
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
      if (key !== getGeminiApiKey()) return;
      await markProvider("gemini", key, true);
      syncGeminiUi(reply ? `연결 성공 · ${getGeminiImageModel()}` : "연결 성공");
    } catch (err) {
      if (key !== getGeminiApiKey()) return;
      await markProvider("gemini", key, false);
      syncGeminiUi(`연결 실패: ${String(err?.message || err).slice(0, 48)}`);
    }
  });
  syncGeminiUi();

  overlay.querySelector('[data-school-form]')?.addEventListener('click',async()=>{
    const {openSchoolForm}=await import('../assets/harness/school-dialog.js');
    openSchoolForm();
  });

  // 1.8.0(G02): 설정 › 일반 「대화 화면」 켜기/끄기 — 다음에 열 때 적용(지금 화면은 그대로).
  const harnessBtns = [...overlay.querySelectorAll("[data-harness-toggle]")];
  const syncHarnessUi = () => {
    const on = harnessEnabled();
    harnessBtns.forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.harnessToggle === "1") === on)));
  };
  harnessBtns.forEach((b) => b.addEventListener("click", () => { setHarnessEnabled(b.dataset.harnessToggle === "1"); syncHarnessUi(); }));
  syncHarnessUi();
  // 1.8.0(A17): 설정 › 일반 「화면 구성」 Pro/Lite — 머리줄 고르개 대신. 이름 칸 메뉴·⌥M과 같은 전환(window.fiveEModeSwitch).
  const modeBtns = [...overlay.querySelectorAll("[data-view-mode-choice]")];
  const syncModeUi = () => { const cur = document.documentElement.dataset.mode === "lite" ? "lite" : "pro"; modeBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.viewModeChoice === cur))); };
  modeBtns.forEach((b) => b.addEventListener("click", () => {
    const cur = document.documentElement.dataset.mode === "lite" ? "lite" : "pro";
    if (b.dataset.viewModeChoice === cur || !window.fiveEModeSwitch) return;
    overlay.querySelector("#pref-close")?.click();
    void window.fiveEModeSwitch();
  }));
  window.addEventListener("5e:view-mode-change", syncModeUi);
  syncModeUi();

  const colorButtons = [...overlay.querySelectorAll("[data-color-mode-choice]")];
  const syncColorButtons = () => {
    const current = getColorMode();
    colorButtons.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.colorModeChoice === current)));
  };
  colorButtons.forEach((btn) => btn.addEventListener("click", () => setColorMode(btn.dataset.colorModeChoice)));
  // 선명도(1.8.0 A07: ◐ 드롭다운에만 있던 것을 여기로)
  const contrastButtons = [...overlay.querySelectorAll("[data-contrast-choice]")];
  const syncContrast = () => { const c = getContrast(); contrastButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.contrastChoice === c))); };
  contrastButtons.forEach((b) => b.addEventListener("click", () => { setContrast(b.dataset.contrastChoice); syncContrast(); }));
  syncContrast();
  window.addEventListener("5e:color-mode-change", syncColorButtons);
  // 창이 닫히면 듣기와 관찰을 함께 끝낸다. 예전에는 관찰자가 남아 설정 창을 열 때마다 쌓였다(점검 하).
  const colorWatch = new MutationObserver(() => { if (!overlay.isConnected) { window.removeEventListener("5e:color-mode-change", syncColorButtons); colorWatch.disconnect(); } });
  colorWatch.observe(document.body, { childList: true });
  syncColorButtons();

  const gridOpacity = overlay.querySelector("#pref-grid-opacity");
  const gridInterval = overlay.querySelector("#pref-grid-interval");
  const gridStatus = overlay.querySelector("#pref-grid-status");
  const showGridOpacity = () => { overlay.querySelector("#pref-grid-opacity-value").textContent = `${gridOpacity.value}/10`; };
  const resetGrid = () => {
    const d = loadDefaults();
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
    const d = { ...loadDefaults(), gridVisible: !!_state?.get().grid.visible, gridOpacity: Number(gridOpacity.value), gridInterval: Number(gridInterval.value) };
    if (!saveDefaults(d)) { gridStatus.textContent = "저장 공간이 부족해 격자를 저장하지 못했습니다. 변경값은 유지됩니다."; return; }
    applyGridDefaults(d);
    gridStatus.textContent = "격자 설정을 저장했습니다.";
  });

  const platformSelect = overlay.querySelector("#pref-shortcut-platform");
  platformSelect.value = getShortcutPlatform();
  // 단축키 목록(설정 › 단축키)의 키 글은 기준(맥/윈도우)에 맞춰 다시 쓴다 — 목록은 shortcut-catalog.js 표 하나에서 만든다.
  const paintShortcutKeys = () => {
    overlay.querySelectorAll("[data-sc-spec]").forEach((kbd) => { try { kbd.textContent = formatKeys(JSON.parse(kbd.dataset.scSpec)); } catch { /* 표기만 */ } });
    overlay.querySelectorAll("[data-sc-find]").forEach((n) => { n.textContent = formatKey("Mod+K"); });
  };
  platformSelect.addEventListener("change", () => {
    setShortcutPlatform(platformSelect.value);
    localizeShortcutLabels();
    paintShortcutKeys();
  });
  if (focusShortcut) platformSelect.focus();

  const sheet = overlay.querySelector(".ag-sheet");
  const close = () => { overlay.remove(); window.removeEventListener("5e:color-mode-change", syncAuto); };
  overlay.querySelector("#pref-close").addEventListener("click", close);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close(); });

  // --- 왼쪽 목록: 쪽 바꾸기 ---
  const tabs = [...overlay.querySelectorAll(".ag-item[data-tab]")];
  const panels = [...overlay.querySelectorAll(".ag-page")];
  const showPage = (id) => {
    if (!panels.some((p) => p.dataset.panel === id)) id = "general";
    sheet.dataset.page = id;
    tabs.forEach((t) => { const on = t.dataset.tab === id; t.classList.toggle("is-on", on); t.setAttribute("aria-selected", String(on)); });
    panels.forEach((p) => p.classList.toggle("is-on", p.dataset.panel === id));
    overlay.querySelector(".ag-body").scrollTop = 0;
  };
  tabs.forEach((tab) => tab.addEventListener("click", () => { if (search.value) { search.value = ""; runSearch(); } showPage(tab.dataset.tab); }));
  // 명령 찾기(⌘K)가 이름으로 칸을 찾을 때, 그 칸이 있는 쪽을 먼저 연다.
  sheet.showFor = (node) => { const page = node?.closest?.(".ag-page"); if (page) showPage(page.dataset.panel); connectUi.reveal(node); const fold = node?.closest?.("details.ai-fold"); if (fold) fold.open = true; };

  // --- 찾기: 이름·설명·찾는 말이 맞는 줄만, 쪽마다 묶어 보여 준다 ---
  const search = overlay.querySelector("#pref-search");
  const rows = [...overlay.querySelectorAll(".ag-r")];
  rows.forEach((row) => { const t = row.querySelector(".n .t"); row.dataset.label = t.textContent; row.dataset.html = t.innerHTML; });
  const pageLabel = Object.fromEntries(PREF_PAGES.map((p) => [p.id, p.brand ? `<span class="bb">${p.label}</span>` : p.label]));
  overlay.querySelectorAll(".ag-page").forEach((page) => page.querySelectorAll(".ag-h2 .crumbs").forEach((c) => { c.innerHTML = `${pageLabel[page.dataset.panel]} › `; }));
  function runSearch() {
    const q = search.value.trim().toLowerCase();
    sheet.classList.toggle("is-searching", !!q);
    const counts = {};
    for (const row of rows) {
      const t = row.querySelector(".n .t");
      const hay = `${row.dataset.label} ${row.querySelector(".n small")?.textContent || ""} ${row.dataset.keys || ""}`.toLowerCase();
      const hit = !q || hay.includes(q);
      row.classList.toggle("is-miss", !hit);
      // 이름 안의 맞은 글자에 형광. 이름 칸 안에 label이 있으면 label 글자만 바꾼다.
      const label = t.querySelector("label") || t;
      const plain = row.dataset.label;
      if (q && hit && plain.toLowerCase().includes(q)) {
        const i = plain.toLowerCase().indexOf(q);
        label.innerHTML = `${escapeHtml(plain.slice(0, i))}<mark>${escapeHtml(plain.slice(i, i + q.length))}</mark>${escapeHtml(plain.slice(i + q.length))}`;
      } else if (label.querySelector("mark")) label.textContent = plain;
      if (hit && q) { const id = row.closest(".ag-page").dataset.panel; counts[id] = (counts[id] || 0) + 1; }
    }
    overlay.querySelectorAll("details.ai-fold").forEach(panel=>{
      if(q && !("beforeFilter" in panel.dataset))panel.dataset.beforeFilter=String(panel.open);
      if(q)panel.open=!!panel.querySelector(".ag-r:not(.is-miss)");
      else if("beforeFilter" in panel.dataset){panel.open=panel.dataset.beforeFilter==="true";delete panel.dataset.beforeFilter}
    });
    overlay.querySelectorAll(".ag-sec").forEach((s) => s.classList.toggle("is-miss", !!q && !s.querySelector(".ag-r:not(.is-miss)") && !(s.querySelector(".ag-cards") && "화면 색 테마 다크 화이트 네이비 그라파이트".includes(q))));
    overlay.querySelectorAll(".ag-cards").forEach((c) => c.classList.toggle("is-miss", !!q && !"화면 색 테마 다크 화이트 네이비 그라파이트".includes(q)));
    if (q && "화면 색 테마 다크 화이트 네이비 그라파이트".includes(q)) counts.general = (counts.general || 0) + 1;
    panels.forEach((p) => p.classList.toggle("is-miss", !!q && !counts[p.dataset.panel]));
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    tabs.forEach((t) => {
      const c = counts[t.dataset.tab] || 0, cnt = t.querySelector(".cnt");
      cnt.hidden = !q || !c; cnt.textContent = c ? String(c) : "";
      t.classList.toggle("is-faded", !!q && !c);
      if (q) { t.classList.remove("is-on"); t.setAttribute("aria-selected", "false"); }
    });
    if (!q) showPage(sheet.dataset.page || "general");
    overlay.querySelector("#pref-results").textContent = q ? `「${search.value.trim()}」 ${total}개` : "";
    overlay.querySelector("#pref-empty").classList.toggle("is-on", !!q && !total);
  }
  search.addEventListener("input", runSearch);
  overlay.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f") { e.preventDefault(); search.focus(); search.select(); return; }
    if (e.key === "Escape") { e.stopPropagation(); if (search.value) { search.value = ""; runSearch(); search.blur(); return; } close(); }
  });
  showPage(page);
  search.focus({ preventScroll: true });

  // --- 12-14: 일반 › 이름, 기능별 설정 › AI 모델(하네스 모델 고르개와 같은 저장 열쇠) ---
  wireUserName(overlay, localStorage);
  const unwireFeatures = wireFeatures(overlay, { notify: (m) => showAlert(m, { title: "AI 모델" }) });
  const featureWatch = new MutationObserver(() => { if (!overlay.isConnected) { unwireFeatures(); featureWatch.disconnect(); } });
  featureWatch.observe(document.body, { childList: true });
  overlay.querySelectorAll("[data-open-connect]").forEach((b) => b.addEventListener("click", () => showPage("connect")));

  // --- 일반: 시스템 색 따라가기(하네스와 같은 값 — 고르는 일은 하네스가 한다) ---
  const autoSwitch = overlay.querySelector("#pref-color-auto");
  const autoOn = () => { try { return globalThis.localStorage.getItem("5e.harness.colorAuto") === "1"; } catch { return false; } };
  function syncAuto() { autoSwitch?.setAttribute("aria-checked", String(autoOn())); }
  autoSwitch?.addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("5e:color-pref", { detail: { mode: autoOn() ? getColorMode() : "auto" } }));
    syncAuto();
  });
  window.addEventListener("5e:color-mode-change", syncAuto);
  syncAuto();

  const usageSwitch = overlay.querySelector("#pref-usage");
  const usageFailed = () => showAlert("이용 통계 설정을 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.", { title: "이용 통계" });
  if (usageSwitch) {
    const showUsage = (on) => {
      usageSwitch.setAttribute("aria-checked", String(on === true));
      usageSwitch.disabled = false;
    };
    globalThis.fiveEDesktop.usage.enabled().then(showUsage, usageFailed);
    usageSwitch.addEventListener("click", () => {
      const on = usageSwitch.getAttribute("aria-checked") !== "true";
      usageSwitch.disabled = true;
      globalThis.fiveEDesktop.usage.setEnabled(on).then(showUsage, () => { showUsage(!on); usageFailed(); });
    });
  }

  const featureSwitch = overlay.querySelector("#pref-feature-stats");
  const syncFeatureStats = () => featureSwitch.setAttribute("aria-checked", String(featureStatsOn()));
  featureSwitch.closest(".ag-sec").hidden = true;
  featureStatsAvailable().then((available) => { featureSwitch.closest(".ag-sec").hidden = !available; syncFeatureStats(); }, usageFailed);
  featureSwitch.addEventListener("click", () => {
    try { setFeatureStats(!featureStatsOn()); } catch { usageFailed(); }
    syncFeatureStats();
  });

  // --- image › 캔버스(1.8.0 개편 태그 8·9): 스냅 · 격자 · 중앙 고정 · 이미지 객체화 — 바로 켜고 끔. 격자는 다음 시작에도 그대로. ---
  overlay.querySelectorAll("[data-img-view]").forEach((sw) => {
    const item = IMAGE_VIEW_TOGGLES.find((t) => t.id === sw.dataset.imgView);
    const sync = () => { if (sw.isConnected) sw.setAttribute("aria-checked", String(!!item.get())); };
    sw.addEventListener("click", () => {
      const on = !item.get();
      item.set(on);
      if (item.id === "grid") saveDefaults({ ...loadDefaults(), gridVisible: on });
      sync();
    });
    window.addEventListener("5e:image-view-toggle", sync);
    sync();
  });

  // --- image: 화면에 보일 것(1.8.0 D02·D03) — 끄면 바로 숨고, 다음에 열 때도 그대로 ---
  overlay.querySelectorAll("[data-img-chrome]").forEach((sw) => {
    const id = sw.dataset.imgChrome, sync = () => sw.setAttribute("aria-checked", String(imageChromeShown(id)));
    sw.addEventListener("click", () => { setImageChromeShown(id, !imageChromeShown(id)); sync(); });
    sync();
  });

  // --- 일반: 하네스 입력칸·고치는 방식(하네스가 같은 열쇠를 읽는다) ---
  const ls = { get: (k) => { try { return globalThis.localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { globalThis.localStorage.setItem(k, v); } catch { /* ignore */ } } };
  const pair = (attr, key, def) => {
    const btns = [...overlay.querySelectorAll(`[${attr}]`)];
    const prop = attr.replace(/^data-/, "").replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const sync = () => { const v = ls.get(key) || def; btns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[prop] === v))); };
    btns.forEach((b) => b.addEventListener("click", () => { ls.set(key, b.dataset[prop]); sync(); window.dispatchEvent(new CustomEvent("5e:harness-pref", { detail: { key } })); }));
    sync();
  };
  pair("data-hx-busy", "5e.harness.busyInput", "steer");
  pair("data-hx-send", "5e.harness.sendKey", "mod");
  overlay.querySelector("#hx-folders")?.addEventListener("click",()=>{
    close();
    window.dispatchEvent(new CustomEvent("5e:harness-pref",{detail:{key:"folders"}}));
  });
  overlay.querySelector("#hx-folders-ref")?.addEventListener("click",()=>{
    close();
    window.dispatchEvent(new CustomEvent("5e:harness-pref",{detail:{key:"folders-ref"}}));
  });
  const perm = overlay.querySelector("#pref-hx-perm");
  if (perm) { perm.value = ["direct","manual"].includes(ls.get("5e.harness.permission")) ? ls.get("5e.harness.permission") : "ask"; perm.addEventListener("change", () => { ls.set("5e.harness.permission", perm.value); window.dispatchEvent(new CustomEvent("5e:harness-pref", { detail: { key: "5e.harness.permission" } })); }); }
  overlay.querySelectorAll("[data-hx-ref]").forEach((sw) => {
    const key = sw.dataset.hxRef, sync = () => sw.setAttribute("aria-checked", String(ls.get(key) !== "0"));
    sw.addEventListener("click", () => { ls.set(key, ls.get(key) !== "0" ? "0" : "1"); sync(); window.dispatchEvent(new CustomEvent("5e:harness-pref", { detail: { key } })); });
    sync();
  });

  // --- D2: 출제 기본값(5e.harness.defaults.v1) — 세그먼트·수 입력을 바로 localStorage에 쓴다 ---
  overlay.querySelectorAll("[data-exam-default]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const d = loadHarnessDefaults();
      const field = btn.dataset.examDefault;
      const raw = btn.dataset.val;
      d[field] = field === "points" || field === "choices" ? Number(raw) : raw;
      saveHarnessDefaults(d);
      overlay.querySelectorAll(`[data-exam-default="${field}"]`).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.val === raw)));
      window.dispatchEvent(new CustomEvent("5e:harness-pref", { detail: { key: HARNESS_DEFAULTS_KEY } }));
    });
  });
  const examCountInput = overlay.querySelector("#pref-exam-count");
  if (examCountInput) examCountInput.addEventListener("change", () => {
    const d = loadHarnessDefaults();
    d.count = Math.max(1, Math.min(100, Math.round(Number(examCountInput.value)) || 20));
    examCountInput.value = d.count;
    saveHarnessDefaults(d);
    window.dispatchEvent(new CustomEvent("5e:harness-pref", { detail: { key: HARNESS_DEFAULTS_KEY } }));
  });

  // --- D4: 대화 자동 압축·훑어보기(5e.harness.chat.v1) ---
  const chatAutoSwitch = overlay.querySelector("#pref-chat-auto");
  const chatScrubSwitch = overlay.querySelector("#pref-chat-scrub");
  const chatThresholdBtns = [...overlay.querySelectorAll("[data-chat-threshold]")];
  const syncChatUi = () => {
    const c = loadHarnessChat();
    chatAutoSwitch?.setAttribute("aria-checked", String(!!c.auto));
    chatScrubSwitch?.setAttribute("aria-checked", String(!!c.scrub));
    chatThresholdBtns.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.chatThreshold) === c.threshold)));
  };
  const saveChatField = (field, value) => {
    const c = loadHarnessChat();
    c[field] = value;
    saveHarnessChat(c);
    syncChatUi();
    window.dispatchEvent(new CustomEvent("5e:harness-pref", { detail: { key: HARNESS_CHAT_KEY } }));
  };
  chatAutoSwitch?.addEventListener("click", () => saveChatField("auto", loadHarnessChat().auto !== true));
  chatScrubSwitch?.addEventListener("click", () => saveChatField("scrub", loadHarnessChat().scrub !== true));
  chatThresholdBtns.forEach((b) => b.addEventListener("click", () => saveChatField("threshold", Number(b.dataset.chatThreshold))));
  syncChatUi();
  // 「지금 압축」은 하네스에 이벤트를 보낸다 — 실제 압축은 app.js가 한다.
  overlay.querySelector("#pref-chat-compress-now")?.addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("5e:harness-compress-now"));
  });

  // --- D3: 정보 — 업데이트 확인·진단 정보·받을 판 ---
  overlay.querySelector("#pref-bug")?.addEventListener("click",async()=>{
    const {runCommon}=await import("./app-common-menu.js?v=1.8.0-harness");
    close();runCommon("bug");
  });
  overlay.querySelector("#pref-update-check")?.addEventListener("click", async e => {
    const btn=e.currentTarget, status=overlay.querySelector("#pref-update-status");
    btn.disabled=true; status.textContent="확인 중…";
    try {
      const result=await window.fiveEDesktop?.appUpdate?.check();
      status.textContent=!result||result.skipped?"배포용 설치판에서 확인할 수 있어요":result.code||!result.latest?"업데이트를 확인하지 못했어요":result.available?"새 판이 있어요 · "+result.latest:"최신 버전입니다";
    }catch{status.textContent="업데이트를 확인하지 못했어요"}finally{btn.disabled=false}
  });
  overlay.querySelector("#pref-diag-copy")?.addEventListener("click", async () => {
    const info = [
      `5E ${harnessOn() ? "1.8.0 Preview" : (document.querySelector("[data-release-version]")?.textContent.trim() || "unknown")}`,
      `${navigator.platform || "unknown"} · ${navigator.userAgent.match(/(?:Mac OS X|Windows NT|Linux)[^;)]*/)?.[0] || ""}`,
      `화면 ${screen.width}×${screen.height} · 배율 ${devicePixelRatio}`,
      `AI: ${getAiProvider()}`,
    ].join("\n");
    try { await navigator.clipboard.writeText(info); showAlert("진단 정보를 복사했어요.", { title: "진단 정보" }); }
    catch { showAlert("복사하지 못했어요. 다시 시도해 주세요.", { title: "진단 정보" }); }
  });
  overlay.querySelector("#pref-error-log")?.addEventListener("click", () => {
    const r=window.fiveEDesktop?.diagnostics?.openLog();
    if(!r)showAlert("설치판에서 오류 기록을 열 수 있어요.");
    else r.catch(()=>showAlert("오류 기록을 열지 못했습니다."));
  });

  // --- 단축키 늘 보이기(머리줄 단추와 같은 값) ---
  const hintSwitch = overlay.querySelector("#pref-shortcut-hints");
  const syncHints = () => hintSwitch?.setAttribute("aria-checked", String(shortcutsAlwaysShown()));
  hintSwitch?.addEventListener("click", () => { setShortcutsAlwaysShown(!shortcutsAlwaysShown()); syncHints(); });
  syncHints();
  overlay.querySelectorAll("#pref-open-fonts,#pref-hwp-fonts").forEach(b=>b.addEventListener("click", () => { close(); void openFontDefaultsDialog(); }));
  overlay.querySelectorAll("[data-pref-open-tool]").forEach((b) => b.addEventListener("click", () => {
    close();
    const name = b.dataset.prefOpenTool;
    (window.fiveEHarnessOpenTool || window.fiveEAppSwitch)?.(name);
  }));

  // --- 화면: 고정 배율 프리셋 ---
  const scaleButtons = [...overlay.querySelectorAll("[data-screen-size]")];
  scaleButtons.forEach((button) => button.addEventListener("click", () => {
    applyScreenSize(button.dataset.screenSize);
    scaleButtons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
  }));

  // --- 다른 대화상자(도구 기본값·백업·복원): 설정 단추 메뉴를 뺀 뒤(1.8.0 A14) 이 창이 유일한 입구 ---
  const relay = (btnId, action) => overlay.querySelector(btnId)?.addEventListener("click", () => { close(); _settingsActions[action]?.(); });
  relay("#pref-open-defaults", "defaults");
  relay("#pref-export", "backup");
  relay("#pref-import", "restore");
  overlay.querySelector("#pref-print-comparison")?.addEventListener("click", () => { close(); openPrintComparisonSettings(); });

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

// 1.8.0(A14): 설정 단추 메뉴(톱니)를 뺐다 — 그 안의 창들은 설정 창 줄·⌘K가 이 표로 연다.
const _settingsActions = { preferences: (page) => openPreferencesDialog({ page: page || "general" }), fonts: () => openFontDefaultsDialog() };
export function runSettingsAction(name, arg) { const run = _settingsActions[name]; if (!run) return false; run(arg); return true; }
if (typeof window !== "undefined") window.fiveESettingsAction = runSettingsAction;

export function initSettings(state) {
  ensureSettingsStyles();
  initSettingsShortcuts();
  _state = state;
  applyGridDefaults(loadDefaults());
  window.addEventListener("5e:open-print-comparison-settings", openPrintComparisonSettings);

  document.documentElement.style.removeProperty("--ui-zoom");
  try { localStorage.removeItem("5e.uiZoom"); } catch (_) { /* ignore */ }
  applyScreenSize(loadScreenSize());
  // 12-10: 하네스 이름 칸 메뉴 「AI 연결」처럼 쪽을 골라 연다.
  window.addEventListener("5e:open-settings", (e) => openPreferencesDialog({ page: e.detail?.page || "general", service:e.detail?.service }));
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
  _settingsActions.defaults = showModal;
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

  _settingsActions.backup = openExportDialog;
  _settingsActions.restore = () => settingsFileInput.click();

  settingsFileInput.addEventListener("change", () => {
    const file = settingsFileInput.files && settingsFileInput.files[0];
    if (file) importSettingsFile(file);
    // 같은 파일을 다시 선택해도 change가 발생하도록 초기화.
    settingsFileInput.value = "";
  });
}
