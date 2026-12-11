import { initFigureStudio } from './figure-studio.js?v=1.7.0-four-session-integration';
import { clipConsumeRef, clipKindFor, clipAiReference, clipList, clipThumbSrc, clipCanvasMm } from "./drawer.js?v=1.7.0-four-session-integration";
import { mountClipboard, mountClipHeaderButton, makeOSFollower, clipKey, clipOpenKey } from "./clipboard-view.js?v=1.7.0-four-session-integration";
import { copyToClipboard, clipRasterSize } from "./clip-copy.js?v=1.7.0-four-session-integration";
import { setClipboardHook, insertClipObjects } from "./editor-clipboard.js?v=1.7.0-four-session-integration";
import './ai-label-background.js?v=1.7.0-four-session-integration';
import { initVisitorStats } from './visitor-stats.js?v=1.7.0-four-session-integration';
import { initBugReporter } from './bug-report.js?v=1.7.0-four-session-integration';
import { initLiteShell } from "./lite-shell.js?v=1.7.0-four-session-integration";
import { CONTRAST_KEY, attachAppearanceMenu, defaultContrast, getColorMode, nextColorMode, setColorMode, syncThemeButton } from './color-mode.js?v=1.7.0-four-session-integration';
import { initButtonDesign } from './button-design.js?v=1.7.0-four-session-integration';
import { initGraphEntryMenu } from './graph-entry-menu.js?v=1.7.0-four-session-integration';
import { initAppSwitch } from './app-switch.js?v=1.7.0-four-session-integration';
import { createStartScreen } from "./start-screen.js?v=1.7.0-four-session-integration";
import { DESKTOP_RELEASE_URL } from "./ai-install-guide.js?v=1.7.0-four-session-integration";
import { installAppLock } from './app-lock.js?v=1.7.0-four-session-integration';
import { previewStorage as localStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
import { initWebLoginUi, initDesktopAccountBadge } from './web-login-ui.js?v=1.7.0-four-session-integration';
import { createAiLoginHandoff, LOGIN_INTENT_SESSION_KEY } from './ai-login-handoff.js?v=1.7.0-four-session-integration';
import { idbGet, idbSet, idbDel } from './idb-store.js?v=1.7.0-four-session-integration';
import { chooseWorkbenchAssignment } from './library/workbench-assignment.js?v=1.7.0-four-session-integration';
import { initQuickCapture } from './quick-capture.js?v=1.7.0-four-session-integration';
import { initMobileImage } from './mobile-image.js?v=1.7.0-four-session-integration';
import { showAlert, showRecoveryCheckpointDialog } from "./ui-dialogs.js?v=1.7.0-four-session-integration";
import "./close-guard.js?v=1.7.0-four-session-integration";
/* ===== MAIN (wire modules; data-as-truth + viewBox zoom/pan) ===== */
//
// Responsibilities:
//   1. write state.viewBox onto the SVG (the only coordinate authority);
//   2. subscribe render to the store so data changes auto-repaint;
//   3. init viewport (wheel zoom / drag pan) ??it mutates viewBox via update;
//   4. init tools (tool selection + the rectangle draw pipeline).

// ?v= matches index.html so a version bump reloads every module, not just main.
import { state } from "./state.js?v=1.7.0-four-session-integration";
import { render, setSmartGuides } from "./render.js?v=1.7.0-four-session-integration";
import { initViewport, primeCanvasBox, getZoom, screenToWorld, centerView, setCanvasLockMode, zoomPercent, zoomByStep, fitArtboard, fitDefault, setZoomPercent, fitBounds } from "./viewport.js?v=1.7.0-four-session-integration";
import { initZoomReadoutLifecycle } from "./zoom-readout-lifecycle.js?v=1.7.0-four-session-integration";
import { initTools } from "./tools.js?v=1.7.0-four-session-integration";
import { initCanvasEscape } from "./canvas-escape.js?v=1.7.0-four-session-integration";
import { initLabApparatusEditing } from "./tools/lab-apparatus.js?v=1.7.0-four-session-integration";
import { initOpticalBenchEditing } from "./tools/optical-bench.js?v=1.7.0-four-session-integration";
import { initCutTool } from "./cut-tool.js?v=1.7.0-four-session-integration";
import { initEraseTool } from "./erase-tool.js?v=1.7.0-four-session-integration";
import { initCropTool } from "./crop-tool.js?v=1.7.0-four-session-integration";
import { initTransform, undo, redo, rebuildGroups, objectsBBox, translateObject } from "./transform.js?v=1.7.0-four-session-integration";
import { initArtboardResize } from "./artboard-resize.js?v=1.7.0-four-session-integration";
import { initInspector } from "./inspector.js?v=1.7.0-four-session-integration";
import { initHeaderOverflow } from "./header-overflow.js?v=1.7.0-four-session-integration";
import { initProjectIO, initProjectFileOpening, configurePortableProjectIO, saveProject, serialize, applyLoaded, prepareLoadedProject } from "./project-io.js?v=1.7.0-four-session-integration";
import { ensureEmbeddedFonts, getContentBounds, rasterizeExportCanvas, insertPngPhys } from "./svg-export.js?v=1.7.0-four-session-integration";
import { initExportDialog, runAreaCapture } from "./export-dialog.js?v=1.7.0-four-session-integration";
import { initRuler, setRulerVisible } from "./ruler.js?v=1.7.0-four-session-integration";
import { initSettings } from "./settings.js?v=1.7.0-four-session-integration";
import { initImageObjectify } from "./image-objectify.js?v=1.7.0-four-session-integration";
import { initImagePaste, insertImageFromSrc, prepareImageCandidateRevision } from "./image-paste.js?v=1.7.0-four-session-integration";
import { createCandidateMaterializer } from "./ai-candidate-materializer.js?v=1.7.0-four-session-integration";
import { validateWorkbenchGraph, insertWorkbenchGraph } from "./graph/workbench-result.js?v=1.7.0-four-session-integration";
import { initImageCutout } from "./image-cutout.js?v=1.7.0-four-session-integration";
import { renderCanvasImageForAi } from "./image-cutout.js?v=1.7.0-four-session-integration";
import { handSelectedCanvasImageToAi } from "./ai-canvas-handoff.js?v=1.7.0-four-session-integration";
import { initExamLibrary } from "./exam-library.js?v=1.7.0-four-session-integration";
import { initTemplates } from "./templates.js?v=1.7.0-four-session-integration";
import { initObjectSearch } from "./search.js?v=1.7.0-four-session-integration";
import { initCommandPalette } from "./command-palette.js?v=1.7.0-four-session-integration";
import { initSubjectObjects } from "./subject-objects.js?v=1.7.0-four-session-integration";
import { initToolHint } from "./tool-hint.js?v=1.7.0-four-session-integration";
import { initTooltips } from "./tooltip.js?v=1.7.0-four-session-integration";
import { initViewMode, loadMode } from "./view-mode.js?v=1.7.0-four-session-integration";
import { initPersonalObjects } from "./personal-objects.js?v=1.7.0-four-session-integration";
import { initAssetLibrary } from "./asset-library.js?v=1.7.0-four-session-integration";
import { initObjectWindow } from "./object-window.js?v=1.7.0-four-session-integration";
import { initDataPlot } from "./data-plot.js?v=1.7.0-four-session-integration";
import { initGaugeSection } from "./inspector/section-gauge.js?v=1.7.0-four-session-integration";
import { initSolid3dSection } from "./inspector/section-solid3d.js?v=1.7.0-four-session-integration";
import { initParabolaSection } from "./inspector/section-parabola.js?v=1.7.0-four-session-integration";
import { initGroundArcSection } from "./inspector/section-groundarc.js?v=1.7.0-four-session-integration";
// 생명과학 부품 6종 (2026-07-31) — 규격은 docs/BIO_PARTS_SPEC.md
import { initBraceSection } from "./inspector/section-brace.js?v=1.7.0-four-session-integration";
import { initChromosomeSection } from "./inspector/section-chromosome.js?v=1.7.0-four-session-integration";
import { initBilayerSection } from "./inspector/section-bilayer.js?v=1.7.0-four-session-integration";
import { initNeuronSection } from "./inspector/section-neuron.js?v=1.7.0-four-session-integration";
import { initLegendSection } from "./inspector/section-legend.js?v=1.7.0-four-session-integration";
import { initPedigreeSection } from "./inspector/section-pedigree.js?v=1.7.0-four-session-integration";
// 화학 부품 10종 (2026-07-31) — 규격은 docs/CHEM_PARTS_SPEC.md
import { initVesselSection } from "./inspector/section-vessel.js?v=1.7.0-four-session-integration";
import { initChemModelSection } from "./inspector/section-chemmodel.js?v=1.7.0-four-session-integration";
import { initParticleBoxSection } from "./inspector/section-particlebox.js?v=1.7.0-four-session-integration";
import { initOrbitalSection } from "./inspector/section-orbital.js?v=1.7.0-four-session-integration";
import { initBondGroupSection } from "./inspector/section-bondgroup.js?v=1.7.0-four-session-integration";
import { initChemChartSection } from "./inspector/section-chemchart.js?v=1.7.0-four-session-integration";
import { initAxisBreakSection } from "./inspector/section-axisbreak.js?v=1.7.0-four-session-integration";
import { initBubbleSection } from "./inspector/section-bubble.js?v=1.7.0-four-session-integration";
import { initChemGraphSection } from "./inspector/section-chemgraph.js?v=1.7.0-four-session-integration";
import { initElectrodeSection } from "./inspector/section-electrode.js?v=1.7.0-four-session-integration";
import { initPeriodicSection } from "./inspector/section-periodic.js?v=1.7.0-four-session-integration";
import { initAutosave } from "./autosave.js?v=1.7.0-four-session-integration";
import { initPages, switchPage, resetPageHistory } from "./pages.js?v=1.7.0-four-session-integration";
import { localizeShortcutLabels, blocksCanvasShortcut, IS_MAC as IS_MAC_ZOOM } from "./platform.js?v=1.7.0-four-session-integration";
import { initGlobalShortcuts, globalShortcutSpec } from "./global-shortcuts.js?v=1.7.0-four-session-integration";
import { formatKey } from "./shortcut-catalog.js?v=1.7.0-four-session-integration";
import { initModalDrag } from "./modal-drag.js?v=1.7.0-four-session-integration";
import { initSteppers } from "./stepper.js?v=1.7.0-four-session-integration";
import { initRangeFill } from "./range-fill.js?v=1.7.0-four-session-integration";
import { initReferenceWindows } from "./reference-window.js?v=1.7.0-four-session-integration";
import { initShortcutTips } from "./shortcut-table.js?v=1.7.0-four-session-integration";
import { initExtraShortcuts } from "./extra-shortcuts.js?v=1.7.0-four-session-integration";
import { initAiInstallGuide } from "./ai-install-guide.js?v=1.7.0-four-session-integration";
import { initAiPanel } from "./ai-panel.js?v=1.7.0-four-session-integration";
import { initRhwpExamWorkspace } from "./rhwp-exam-workspace.js?v=1.7.0-four-session-integration";
import { initQuestionSheet } from "./exampool-sheet-workspace.js?v=1.7.0-four-session-integration";
import { initSettingsExtra } from "./settings-extra.js?v=1.7.0-four-session-integration";
import { commitActiveText } from "./text-editor.js?v=1.7.0-four-session-integration";

const svg = document.getElementById("canvas");
initButtonDesign();
// 시작 창(첫 장면 → 새로 만들기·이어서 하기)을 가장 먼저 띄운다 — 준비가 끝나면 자동 저장 기록을 받아 고르게 한다.
const startScreen = createStartScreen({ desktopReleaseUrl: window.fiveEDesktop ? DESKTOP_RELEASE_URL : "", lite: loadMode() === "lite" });
// 시작 창이 걷히기 직전(창이 다 커진 뒤) 도화지 크기를 한 번만 맞춘다 — 걷힌 뒤 도화지가 튀지 않게.
// 11-09 사용자: 「처음 로딩에서 미리 불러 두고 들어가서는 부드럽게」 — 시작 화면이 떠 있는 동안 라이브러리 기본 범위(물리Ⅰ·Ⅱ)
// 학평 자료·낱말 위치를 읽어 둔다. 고르기 화면은 이 읽기가 끝난 뒤에 나온다(js/start-screen.js waitFor).
if (startScreen) startScreen.waitFor("라이브러리 자료(학평·평가원) 읽는 중…", () => import("./pdf-library/hakpyeong-pack.js?v=1.7.0-four-session-integration").then(m => m.loadHakpyeongPack(m.DEFAULT_HAKPYEONG_SUBJECTS)), 1.3);
if (startScreen) startScreen.onReveal = () => { fitDefault(state); window.dispatchEvent(new CustomEvent("5e:start-screen-done")); };
// 1.8.0 출제 하네스(실험 설정 5e.harness=1 또는 ?harness=1일 때만): 첫 화면이 하네스다(넷째 덧창). 시작 창은 하네스 뒤에서 그림 새로 만들기로 걷는다.
// 꺼져 있으면 모듈도 읽지 않는다(기존 화면 그대로).
try { if (globalThis.localStorage.getItem("5e.harness") === "1" /* 이 파일의 localStorage는 「5e.preview:」 앞붙이 저장소라 하네스 설정을 못 읽었다(설치판에서 안 켜짐) */ || new URLSearchParams(location.search).get("harness") === "1") import("./harness-workspace.js?v=1.8.0-harness").then(m => { if (m.initHarness()) startScreen?.skip({ kind: "new", app: "image" }); }).catch(error => console.warn("출제 하네스를 열지 못했습니다:", error)); } catch {}
initAppSwitch();
installAppLock();
initVisitorStats();
initBugReporter(state);
// Canvas interaction transfers keyboard ownership away from the last toolbar button.
svg.setAttribute("tabindex", "0");
svg.addEventListener("pointerdown", (event) => {
  if (event.button === 0 && !event.target.closest("input, textarea, [contenteditable]")) {
    svg.classList.add("pointer-focused");
    svg.focus({ preventScroll: true });
  }
});
svg.addEventListener("blur", () => svg.classList.remove("pointer-focused"));
// 11-11 사용자: AI 창·편집 창을 닫고 돌아올 때 코드가 캔버스에 초점을 주면 파란 테두리가 생겼다.
// 키보드 Tab으로 들어온 경우에만 테두리를 보이고, 그 밖의 초점(코드가 돌려준 것)은 마우스와 같이 조용히.
let canvasTabFocus = false;
document.addEventListener("keydown", (event) => { canvasTabFocus = event.key === "Tab"; }, true);
document.addEventListener("pointerdown", () => { canvasTabFocus = false; }, true);
svg.addEventListener("focus", () => { if (!canvasTabFocus) svg.classList.add("pointer-focused"); });
const zoomReadout = document.getElementById("zoom-readout");
// 캔버스 오른쪽 아래 확대 단추: − / 배율(누르면 100%) / + / 맞춤 — 100% = 도화지 전체가 보이는 크기
{
  // 확대 묶음(11-04): − 82%▾ + ⤢ — 숫자를 누르면 배율 목록(맞춤·고른 것·82% 기본·50~200%)
  const zoomBox = document.querySelector(".canvas-zoom"), zoomMenu = zoomBox?.querySelector(".canvas-zoom-menu");
  const setMenu = open => { if (!zoomMenu) return; zoomMenu.hidden = !open; zoomReadout?.setAttribute("aria-expanded", String(open)); };
  const fitSelected = () => {
    const s = state.get(), ids = new Set(s.selectedIds || []);
    if (!ids.size) return fitArtboard(state);
    const b = getContentBounds({ ...s, objects: s.objects.filter(o => ids.has(o.id)) });
    return b ? fitBounds(state, b) : fitArtboard(state);
  };
  const applyZoom = key => {
    if (key === "fit") fitArtboard(state); else if (key === "sel") fitSelected(); else setZoomPercent(state, Number(key));
  };
  zoomBox?.addEventListener("click", (event) => {
    const set = event.target.closest?.("[data-zoom-set]")?.dataset.zoomSet;
    // 확대·축소는 메뉴를 열어 둔 채 여러 번 누를 수 있게(배율 B안), 나머지는 고르면 닫는다.
    if (set === "in" || set === "out") { zoomByStep(state, set === "in" ? 1 : -1); return; }
    if (set) { applyZoom(set); setMenu(false); return; }
    const action = event.target.closest?.("[data-canvas-zoom]")?.dataset.canvasZoom;
    if (action === "in" || action === "out") zoomByStep(state, action === "in" ? 1 : -1);
    else if (action === "menu") setMenu(zoomMenu?.hidden);
    else if (action === "fit") fitArtboard(state);
    else if (action === "default") fitDefault(state);
  });
  document.addEventListener("pointerdown", event => { if (zoomMenu && !zoomMenu.hidden && !zoomBox.contains(event.target)) setMenu(false); }, true);
  document.addEventListener("keydown", event => { if (event.key === "Escape" && zoomMenu && !zoomMenu.hidden) { setMenu(false); event.stopPropagation(); } }, true);
  // ⇧1 도화지 맞춤 · ⇧2 고른 것에 맞춤(Figma·Photoshop과 같은 키)
  window.addEventListener("keydown", event => {
    if (!event.shiftKey || event.metaKey || event.ctrlKey || event.altKey || blocksCanvasShortcut(event)) return;
    if (event.code === "Digit1") { event.preventDefault(); fitArtboard(state); }
    else if (event.code === "Digit2") { event.preventDefault(); fitSelected(); }
  });
  for (const kbd of zoomMenu?.querySelectorAll("kbd[data-sc]") || []) kbd.textContent = IS_MAC_ZOOM ? kbd.dataset.sc.replace("Shift+", "⇧").replace("Mod+", "⌘").replace("=", "+").replace(/-$/, "−") : kbd.dataset.sc.replace("Mod+", "Ctrl+").replace("+=", "++").replace(/-$/, "−");
}

/* ===== APP FULLSCREEN (native browser or desktop window; artboard state remains unchanged) ===== */
// 12-11 A03·A08: 전체 화면 키는 하나(맥 ⌃⌘F · 윈도우 F11, global-shortcuts.js). 옛 ⌥↩는 뺐다.
// 머리줄 ⛶ 단추가 없어도(이름 칸 메뉴·키로만 열 때) 같은 동작을 window.fiveEToggleFullscreen으로 쓴다.
(function initFullscreen() {
  const btn = document.getElementById("fullscreen-toggle");

  const nativeFullscreen = window.fiveEDesktop?.fullscreen;
  const browserFullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;

  const syncButton = (active) => {
    if (nativeFullscreen) document.documentElement.classList.toggle("is-native-fullscreen", Boolean(active));
    if (!btn) return;
    btn.setAttribute("aria-pressed", String(active));
    const label = active ? "전체 화면 해제" : "전체 화면";
    btn.setAttribute("aria-label", label);
    btn.setAttribute("data-shortcut-label-fixed", "");
    btn.title = `${label} (${formatKey(globalShortcutSpec("fullscreen"))})`;
  };
  const syncBrowserFullscreen = () => syncButton(Boolean(browserFullscreenElement()));
  const showBrowserFullscreenError = (operation) => {
    syncBrowserFullscreen();
    const message = operation === "exit" ? "전체 화면을 해제하지 못했습니다. 다시 시도해 주세요." : "전체 화면을 시작하지 못했습니다. 다시 시도해 주세요.";
    btn?.setAttribute("aria-label", message);
    if (btn) btn.title = message;
    void showAlert(message, { title: "전체 화면" });
  };
  const toggleFullscreen = async () => {
    if (document.documentElement.dataset.mode === "lite") return;
    let browserOperation = "enter";
    try {
      if (nativeFullscreen) {
        await nativeFullscreen.toggle();
        return;
      }
      if (browserFullscreenElement()) {
        browserOperation = "exit";
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (!exit) throw new Error("Fullscreen exit is unavailable");
        await exit.call(document);
        return;
      }
      const request = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
      if (!request) throw new Error("Fullscreen is unavailable");
      await request.call(document.documentElement);
    } catch (error) {
      console.error("Unable to toggle fullscreen", error);
      if (!nativeFullscreen) showBrowserFullscreenError(browserOperation);
    }
  };

  btn?.addEventListener("click", toggleFullscreen);
  window.fiveEToggleFullscreen = toggleFullscreen;
  window.addEventListener("5e:shortcut-platform-change", () => syncButton(btn?.getAttribute("aria-pressed") === "true"));
  if (nativeFullscreen) {
    nativeFullscreen.onChange(syncButton);
    nativeFullscreen.get().then(syncButton).catch((error) => {
      console.error("Unable to read fullscreen state", error);
    });
  } else {
    document.addEventListener("fullscreenchange", syncBrowserFullscreen);
    document.addEventListener("webkitfullscreenchange", syncBrowserFullscreen);
    syncBrowserFullscreen();
  }
})();

let graphEntryMenu = null;
(function initGraphLauncherState() {
  const btn = document.getElementById("graph-tool-open");
  if (!btn) return;

  const syncButton = () => {
    const active = Boolean(document.querySelector("#graph-modal-overlay:not([hidden])"));
    btn.classList.toggle("is-open", active);
    // aria-expanded는 「그래프」 세 갈래 메뉴가 쓴다(11-07). 편집기가 열리면 메뉴는 접는다.
    if (active) graphEntryMenu?.close();
  };

  const observeOverlay = () => {
    const overlay = document.getElementById("graph-modal-overlay");
    if (!overlay) return false;
    new MutationObserver(syncButton).observe(overlay, { attributes: true, attributeFilter: ["hidden"] });
    syncButton();
    return true;
  };
  if (!observeOverlay()) {
    const bodyObserver = new MutationObserver((records) => {
      if (!records.some((record) => Array.from(record.addedNodes).some((node) => node.id === "graph-modal-overlay"))) return;
      bodyObserver.disconnect();
      observeOverlay();
    });
    bodyObserver.observe(document.body, { childList: true });
  }
  btn.addEventListener("click", () => requestAnimationFrame(syncButton));
  syncButton();
})();

/* ===== THEME TOGGLE (dark/light; persisted in localStorage 'theme') ===== */
(function initTheme() {
  const root = document.documentElement;
  let saved;
  try { saved = localStorage.getItem("theme"); } catch { /* Use the default when storage is blocked. */ }
  root.setAttribute("data-theme", saved === "light" || saved === "dark" ? saved : "dark");

  const btn = document.getElementById("theme-toggle");
  syncThemeButton(root);
  // 12-05: 누르면 드롭다운 — 모드(화이트·다크네이비·그라파이트)와 선명도(보통·선명하게). 선명도 처음 값: 맥 보통 · 윈도우 선명하게.
  if (!root.hasAttribute("data-contrast")) { let c = null; try { c = localStorage.getItem(CONTRAST_KEY); } catch {} root.setAttribute("data-contrast", c === "strong" || c === "normal" ? c : defaultContrast()); }
  attachAppearanceMenu(btn, root);
})();

/* ----- projection of viewBox onto the SVG element ----- */
function applyViewBox(s, change) {
  if (change === 'native-text-input' && s.draftText?.nativeEditor) return;
  const { x, y, w, h } = s.viewBox;
  svg.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
  // 12-02: 배율 글자는 다음 프레임에 한 번만, 값이 바뀌었을 때만 쓴다. 장면을 갈아 끼운 직후 바로 재면
  // getBoundingClientRect·getScreenCTM이 갱신마다 레이아웃을 강제했다(끌기 한 걸음 비용의 약 1/3).
  if (zoomReadout && !zoomReadoutFrame) zoomReadoutFrame = requestAnimationFrame(syncZoomReadout);
}
let zoomReadoutFrame = 0;
function syncZoomReadout() {
  zoomReadoutFrame = 0;
  const text = `${zoomPercent(state)}%`;
  if (zoomReadout.textContent !== text) zoomReadout.textContent = text;
}

/* ----- subscribe: every state.update() repaints + re-projects viewBox ----- */
// render runs automatically on data change (data-as-truth, DESIGN 1-1).
// 12-02: 장면을 바꾸기 전에 캔버스 상자를 한 번 재 둔다 — 바로 뒤 viewport 구독자가 장면을 갈아 끼운 뒤
// 다시 재며 레이아웃을 강제하지 않게(캔버스 상자 크기는 장면 내용·viewBox와 관계없다).
state.subscribe((s, change) => {
  if (!(change === 'native-text-input' && s.draftText?.nativeEditor)) primeCanvasBox(svg);
  render(s, change);
});
state.subscribe(applyViewBox);

/* ----- viewport: zoom/pan mutate viewBox through the store ----- */
// onChange is intentionally a no-op: initViewport mutates viewBox via
// state.update(), which already fires the applyViewBox + render subscribers.
initViewport(svg, state, () => {});

initZoomReadoutLifecycle({ target: svg, refresh: () => applyViewBox(state.get()) });

/* ----- tools: V/R selection + rectangle drawing (mouse ??store.update) ----- */
initTools(svg, state);
initOpticalBenchEditing(svg, state);
initLabApparatusEditing(svg, state);

/* ----- cut tool: 생성 후 캔버스에서 객체 자르기(가위/칼/올가미) ----- */
initCutTool(svg, state);

/* ----- crop tool: 자르기(E) — 고른 그림에서 영역 안만 남기기(공통 자르기 부품, 시안 23) ----- */
initCropTool(svg, state);

/* ----- erase tool: 올가미로 이미지·SVG자산에 진짜 투명 구멍 뚫기(지우개) ----- */
initEraseTool(state, svg);

/* ----- Esc 한 겹씩(그리던 것 취소 → 선택 해제 → 선택 도구로): 캔버스 일반 도구 ----- */
initCanvasEscape(state);

/* ----- transform: body-drag move + Undo/Redo (must come after initTools) ----- */
initTransform(svg, state);

/* ----- artboard 영역 지정: 드래그한 사각형을 새 페이지 영역으로 적용 ----- */
initArtboardResize(svg, state);

/* ----- inspector: right-panel controls wired to selected object ----- */
initInspector(state);
initHeaderOverflow();// 시안 29 · 위 막대가 좁으면 오른쪽 단추부터 「⋯」로 접기

/* ----- 자·각도기(gauge) 전용 인스펙터 섹션(자체 구독형; initInspector 뒤에 마운트) ----- */
initGaugeSection(state);

/* ----- 입체(solid3d) 전용 인스펙터 섹션(자체 구독형; initInspector 뒤에 마운트) ----- */
initSolid3dSection(state);

/* ----- 포물선 궤적 전용 인스펙터 섹션(자체 구독형) ----- */
initParabolaSection(state);

/* ----- 수평면 위 원호 전용 인스펙터 섹션(자체 구독형) ----- */
initGroundArcSection(state);

/* ----- 생명과학 부품 전용 인스펙터 섹션(전부 자체 구독형) ----- */
initBraceSection(state);
initChromosomeSection(state);
initBilayerSection(state);
initNeuronSection(state);
initLegendSection(state);
initPedigreeSection(state);
initVesselSection(state);
initChemModelSection(state);
initParticleBoxSection(state);
initOrbitalSection(state);
initBondGroupSection(state);
initChemChartSection(state);
initAxisBreakSection(state);
initBubbleSection(state);
initChemGraphSection(state);
initElectrodeSection(state);
initPeriodicSection(state);

/* ===== UNDO / REDO TOP-BAR BUTTONS (icon-only; left of 파일) ===== */
(function initUndoRedoButtons() {
  const undoBtn = document.getElementById("undo-btn");
  const redoBtn = document.getElementById("redo-btn");
  if (!undoBtn || !redoBtn) return;
  // mousedown 시 기본 포커스 이동(blur)을 막는다 → 텍스트/수식 편집 중 버튼을 눌러도
  // 편집 중이던 입력이 blur로 커밋된 직후 그 스냅샷을 undo가 되돌려 입력이 증발하는
  // 문제를 방지(편집기가 포커스를 유지한 채 실행취소가 동작).
  undoBtn.addEventListener("mousedown", (e) => e.preventDefault());
  redoBtn.addEventListener("mousedown", (e) => e.preventDefault());
  undoBtn.addEventListener("click", () => undo(state));
  redoBtn.addEventListener("click", () => redo(state));
  // Reflect availability on every state change (history changes via update()).
  function syncUndoRedo(s) {
    undoBtn.disabled = (s.undoStack || []).length === 0;
    redoBtn.disabled = (s.redoStack || []).length === 0;
  }
  state.subscribe(syncUndoRedo);
  syncUndoRedo(state.get());
})();

/* ----- project I/O: top-bar 저장/불러오기 buttons (editable JSON source) ----- */
initProjectIO(state, svg);

/* ----- 다중 페이지: 하단 탭 바(추가/복제/이름변경/순서/삭제) + 스왑 전환 ----- */
initPages(state);
const materializeCandidate = createCandidateMaterializer(state,{insertImageFromSrc,prepareImageCandidateRevision,validateWorkbenchGraph,insertWorkbenchGraph,rebuildGroups,objectsBBox,translateObject});
initSettingsExtra(document);
const examWorkspace = initRhwpExamWorkspace(state, { configurePortableProjectIO,
  serialize, applyLoaded, prepareLoadedProject, ensureEmbeddedFonts, rasterizeExportCanvas, insertPngPhys, commitActiveText,
  runAreaCapture, switchPage, resetPageHistory, insertImageFromSrc, materializeCandidate, centerView:() => centerView(state),
  reportError:message => showAlert(message,{title:'시험지 보내기'}),
  whenReady:() => autosaveReady,
});

// 11-14 라이브러리: 시작 고르기 대기 앞에서 만들어 로딩 동안 자료팩·학평·검색 색인을 준비한다 — 예전엔 대기 뒤라 들어간 뒤에 돌며 프레임을 끊었다.
// AI 창 연결(openAiWithReference 등)은 아래에서 정의되므로 누를 때 찾아 쓰게 감싼다(눌리는 건 들어간 뒤라 그때는 정의되어 있다).
const examLibrary = initExamLibrary(state, { openAi: (...args) => openAiWithReference(...args), openIndependentReferences: (...args) => openIndependentAiReferences(...args) });
// 11-14: 출제 화면은 시작 고르기를 기다리는 대기(await autosaveReady) 앞에서 만든다 — 그래야 시작 로딩 동안 미리 열어 둘 수 있다.
initQuestionSheet(state, {serialize, prepareLoadedProject, ensureEmbeddedFonts, rasterizeExportCanvas, insertPngPhys,
  commitActiveText, switchPage, centerView:() => centerView(state)}, examWorkspace);
// 11-14 사용자: 「로딩을 조금 더 느리게 해서 미리 준비할 수 있는 건 다 준비」 — 들어간 뒤 처음 쓰는 순간의 기다림·버벅임을 시작 로딩으로 옮긴다.
// 할 일이 없더라도 여기서 번 시간이 나중에 앱이 무거워졌을 때 처음 열리는 버벅임의 완충지대가 된다(마지막 「마무리」 단계).
if (startScreen) {
  const prep = [];
  const step = (label, run, weight = 1) => { const work = startScreen.waitFor(label, run, weight); prep.push(work); return work; };
  step("기출 문항·검색 색인 준비 중…", () => startScreen ? examLibrary.warmLibrary() : null, 1.7);
  step("출제 화면 미리 여는 중…", () => window.fiveEPrewarmExam?.(), 1.4);
  step("한글 조판 엔진 띄우는 중…", () => examWorkspace?.prewarm?.(), 1.2);
  step("수식·본문 글꼴 불러오는 중…", () => Promise.all([ensureEmbeddedFonts(), ...['16px "Latin Modern Math"', 'italic 16px "Latin Modern Roman"', '16px "Latin Modern Roman"', '16px "Pretendard Variable"', '16px Pretendard']
    .map(font => document.fonts?.load?.(font).catch(() => {}))]), 0.6);
  // 12-01: 원본(장당 수 MB·수백만 화소)이 아니라 띠가 실제로 그리는 작은 그림(thumb, 긴 변 480)을 미리 푼다 — 원본 24장을 풀면 수백 MB를 잡았다 버렸다.
  step("클립보드 그림 준비 중…", async () => { const items = await clipList();
    await Promise.all(items.slice(0, 24).map(item => { if (typeof item.thumb !== "string") return null;/* 옛 항목(작은 그림 없음)은 띠를 열 때 만든다 */ const src = clipThumbSrc(item); if (!src) return null; const img = new Image(); img.src = src; return img.decode().catch(() => {}); })); }, 0.5);
  // 마무리: 위 준비가 끝난 뒤 화면 그리기가 0.6초 동안 끊기지 않을 때까지(최대 4초) 기다린다 — 들어가자마자 남은 일이 몰려 버벅이지 않게.
  // 11-20: 단계는 이제 한 프레임씩 늦게 시작한다(start-screen.js waitFor) — 앞 단계 목록은 지금 잡아 둔다(늦게 읽으면 자기 자신을 기다림).
  const before = [...prep];
  step("화면 안정화하는 중…", async () => { await Promise.all(before);
    await new Promise(resolve => { const t0 = performance.now(); let last = t0, calm = t0;
      const tick = now => { if (now - last > 50) calm = now; last = now; if (now - calm >= 600 || now - t0 > 4000) resolve(); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick); }); }, 0.8);
}

/* ----- autosave: 2.5초 디바운스로 IndexedDB에 자동 저장 + 부팅 시 크래시 복구 -----
 * pages[] 채운 뒤에 초기화해야 첫 저장부터 유효한 다중 페이지 스냅샷이 된다. */
const autosaveReady = initAutosave(state, { selectRecoveryCheckpoint: showRecoveryCheckpointDialog, chooseStart: startScreen?.choose });
// 11-17 B3: 꺼진 앱을 .5e 두 번 눌러 켜면 파일이 시작 창 뒤에서 기다리기만 했다 — 파일이 오면 시작 창을 걷고 바로 연다.
initProjectFileOpening(state, autosaveReady, { onReceive: () => startScreen?.skip({ kind: "file" }) });
const recoveryChoice = await autosaveReady;
// 시작 창 없이 열린 경우에도 처음 크기는 82%(기본)
if (!startScreen) requestAnimationFrame(() => { fitDefault(state); window.dispatchEvent(new CustomEvent("5e:start-screen-done")); });
// 시작 창에서 고른 것: exam·hwp로 가기, 파일 열기(끌어다 놓은 파일이면 그 파일로)
{
  const picked = startScreen?.choice;
  if (picked?.kind === "new" && picked.app !== "image") setTimeout(() => document.querySelector(`button[data-app-switch="${picked.app}"]`)?.click(), 0);
  else if (picked?.kind === "open") setTimeout(() => {
    const input = document.getElementById("project-source-file");
    if (picked.file && input) { const dt = new DataTransfer(); dt.items.add(picked.file); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true })); }
    else document.getElementById("project-open")?.click();
  }, 0);
}
const aiPanel = initAiPanel(state, { freshStart: recoveryChoice === "fresh", materializeCandidate });
examWorkspace.setAiPanel(aiPanel);
initFigureStudio(state, { aiPanel, onInserted: () => centerView(state) });
window.addEventListener('5e:lite-ai-open', async () => {
  await aiPanel?.open({ acknowledge:true });
  window.dispatchEvent(new Event('5e:lite-ai-opened'));
});
initMobileImage(aiPanel);
const aiEntryButton = document.getElementById("ai-image-install-open");
// 11-07 G2: 「AI 이미지」 단추는 이미지 작업으로 연다(그래프 작업은 아래 「그래프」에서).
const openSelectedAi = () => {
  if (document.documentElement.classList.contains("mobile-image-mode")) {
    void aiPanel?.open({ acknowledge:true, surface:'image' });
    return;
  }
  void handSelectedCanvasImageToAi(state, {
    renderImage: renderCanvasImageForAi,
    renderComposition: async snapshot => {
      await ensureEmbeddedFonts();
      const bounds = getContentBounds(snapshot, {}, 1);
      if (!bounds) throw new Error('AI로 보낼 그림의 영역을 확인할 수 없습니다.');
      const dpi = Math.min(300, 4096 * 25.4 / Math.max(bounds.w,bounds.h));
      const { canvas } = await rasterizeExportCanvas(snapshot, {bounds, dpi});
      return canvas.toDataURL('image/png');
    },
    openPanel: options => aiPanel?.open({ ...options, acknowledge:true, surface:'image' }),
  reportError: error => window.alert(`AI 이미지를 열 수 없습니다.\n${error.message}`),
    });
};
const webLogin = initWebLoginUi({ openAi: openSelectedAi });
if (!webLogin) initDesktopAccountBadge({ openAi: openSelectedAi });// 설치형도 맨 위 줄에 「● ChatGPT」
const aiLoginHandoff = webLogin ? createAiLoginHandoff({
  read:idbGet,write:idbSet,remove:idbDel,session:window.sessionStorage,
  prepare:options=>aiPanel.openIndependentReferences(options),
  reveal:(receipt,options)=>aiPanel.revealImportedReferences(receipt,options),
  requireAi:action=>webLogin.requireAi(action),
}) : null;
if (aiLoginHandoff) {
  if (recoveryChoice === 'fresh') window.sessionStorage.removeItem(LOGIN_INTENT_SESSION_KEY);
  else void aiLoginHandoff.recover().catch(error=>{
    if(error?.name!=='AbortError')void showAlert(`로그인 전 이미지 작업을 복원하지 못했습니다.\n${error.message}`);
  });
}
if (aiEntryButton) {
  aiEntryButton.title = "AI 이미지 · 선택한 객체 조합, 선택이 없으면 전체 그림";
  aiEntryButton.setAttribute("aria-label", "AI 이미지");
  const label = aiEntryButton.querySelector(".search-trigger-label");
  if (label) label.textContent = "AI 이미지";
  aiEntryButton.addEventListener("click", openSelectedAi);
}
// 11-07 G0·G3: 「그래프」 세 갈래 메뉴와 그래프 편집기의 AI 단추 — AI 창을 그래프 탭(사진에서 복원·AI와 대화로 만들기)으로 연다.
const openGraphAi = kind => void Promise.resolve(aiPanel?.openWorkflow(kind)).catch(error => window.alert(`그래프 AI를 열 수 없습니다.\n${error.message}`));
graphEntryMenu = initGraphEntryMenu({ openAiWorkflow: openGraphAi });
window.addEventListener('5e:graph-ai-open', event => openGraphAi(event.detail?.kind === 'graph-create' ? 'graph-create' : 'graph'));
const desktopHandoff = initAiInstallGuide({
  saveProject: () => saveProject(state),
  openDesktopPanel: () => aiPanel?.open(),
  openProjectChooser: () => document.getElementById("project-open")?.click(),
});
// 12-07 머리줄 정리: AI 머리줄의 「웹 프로젝트 열기」는 뺐다 — AI 작업과 상관없는 파일 일이고 「파일 › 열기」에 같은 기능이 있다.
// 11-29 사용자: 웹은 처음에 쉽게 쓰게 — AI가 성공할 때마다 설치형을 권하던 창은 띄우지 않는다.
// 웹 AI 서버가 붐벼 차례를 기다릴 때만 권한다(한 번 닫으면 「나중에」 규칙대로 쉰다).
window.addEventListener("5e:web-ai-queued", () => {
  if (!document.documentElement.classList.contains("mobile-image-mode")) desktopHandoff.reportQueued();
});
window.addEventListener("5e:local-folder-intent", () => desktopHandoff.reportLocalFolderIntent());

/* ----- export dialog: 파일 dropdown → 내보내기/미리보기 (PNG/SVG) ----- */
initExportDialog(state, svg);
initQuickCapture(state, svg);

/* ----- rulers: top + left ruler canvases synced to viewport ----- */
initRuler(svg, state);

/* ----- settings: 설정 dropdown + 기본값 설정 modal (persists to localStorage) ----- */
initSettings(state);

/* ----- advanced: local image-to-line rough draft extraction ----- */
initImageObjectify(state);

/* ----- clipboard image paste: Ctrl+V → normal image object ----- */
initImagePaste(state, svg);

/* ----- exam library: 기출 문항 검색 → 이미지 삽입/객체 변환 (지연 로딩) ----- */
const prepareLibraryAiDestination = async (options = {}) => {
  const references=[options.reference,...(options.references || [])].filter(Boolean);
  if(options.conversionKind || !references.length)return options;
  const assignment=await chooseWorkbenchAssignment({references:references.map(reference=>({...reference,dataUrl:reference.dataUrl || reference.data || reference.src}))});
  return assignment ? {...options,reference:undefined,references,conversionKind:assignment.conversionKind,placement:assignment.placement,groups:assignment.groups,groupKinds:assignment.groupKinds} : null;
};
const openAiWithReference = async options => {
  const prepared=await prepareLibraryAiDestination(options);if(!prepared)return;
  // 11-12: 한글 그림·문항 카드 그림에서 연 요청(hwpTarget)은 웹에서도 로그인만 확인하고 설치판과 같은 길로 연다.
  // 로그인 대기 경로는 연결 정보를 버리고 그림마다 새 작업대를 만들어 「한글 파일에 넣기」·진행 표시·같은 그림 다시 열기가 빠졌다.
  // 1.7.3(시안 3의 10장): 한글 그림 「고치기」(직접 편집)는 AI를 돌리지 않으므로 로그인을 묻지 않고 바로 연다.
  if (prepared.directEdit) return aiPanel?.open(prepared);
  if (prepared.hwpTarget && webLogin) return webLogin.requireAi(()=>aiPanel?.open(prepared));
  return aiLoginHandoff ? aiLoginHandoff.open(prepared) : (prepared.groupKinds ? aiPanel?.openIndependentReferences(prepared) : aiPanel?.open(prepared));
};
const openIndependentAiReferences = async options => {
  const prepared=await prepareLibraryAiDestination(options);if(!prepared)return;
  return aiLoginHandoff ? aiLoginHandoff.open(prepared) : aiPanel?.openIndependentReferences(prepared);
};
// examLibrary는 시작 고르기 대기 앞에서 만든다(위 「11-14 라이브러리」) — 로딩 동안 자료·검색 색인을 미리 준비하게.
// 11-06 결정 11-05e: 한글 그림 편집 창 「AI 변환」「복원」 — 그 그림을 원본으로 AI 작업대(이미지 변환 / 그래프 복원)를 한글 위에 연다. 결과는 「이 자리에 넣기」로 그 자리에(rhwp-exam-workspace.js inlineAi).
// 1.7.3 시안 21: 5E_hwp 빠른 변환 — 창을 띄우지 않고(reveal:false) 그 그림으로 AI 작업을 만들어 바로 그린다. 로그인이 없으면 AI 창이 늘 하던 대로 로그인을 안내한다.
window.addEventListener('5e:ai-quick-convert', (event) => { const d = event.detail || {}; if (!d.reference || !d.hwpTarget) return;
  void Promise.resolve(aiPanel?.open({ reference: d.reference, conversionKind: d.conversionKind === 'graph' ? 'graph' : 'image', hwpTarget: d.hwpTarget, reveal: false, startGeneration: true, prompt: d.prompt || '' }))
    .catch(error => window.dispatchEvent(new CustomEvent('5e:ai-quick-convert-failed', { detail: { figureId: d.hwpTarget.figureId, message: String(error?.message || error) } }))); });
window.addEventListener('5e:ai-open-reference', (event) => { const detail = event.detail || {}; if (detail.reference) void Promise.resolve(openAiWithReference({ reference: detail.reference, conversionKind: detail.conversionKind || 'image', ...(detail.hwpTarget ? { hwpTarget: detail.hwpTarget } : {}), ...(detail.directEdit && detail.hwpTarget ? { directEdit: true } : {}) })).catch(error => { if (!/로그인이 취소/.test(String(error?.message || error))) console.warn(error); }); });

/* ----- image cutout editing: edit-mode image 오려내기 (사각형/자유 영역 지우기) ----- */
initImageCutout(state, svg);

/* ----- template library: 기호 패널 클릭 → 캔버스에 심볼 instantiate ----- */
initTemplates(svg);

/* ----- object search: Ctrl+F registry search + existing creation paths ----- */
initObjectSearch();

/* ----- command palette: Ctrl+K 통합 실행기(명령 + 오브젝트 검색) ----- */
initCommandPalette();

/* ----- 과목별 오브젝트: 과목 선택 + 파트 아코디언 + 과목별 강조색 테마 ----- */
initSubjectObjects();

/* ----- 도구별 하단 안내(자르기 패턴 일반화 공용 슬롯) ----- */
initToolHint(state);

/* ----- 커스텀 툴팁: 네이티브 title 을 앱 톤 툴팁으로 대체 ----- */
initTooltips();

/* ----- Pro/Lite 모드: 5E 옆 전환 버튼 + Lite 간소화(도구 확대·기능 숨김) ----- */
initViewMode(state, { prepareNewAiWork: () => aiPanel.prepareNewWork() });

/* ----- Mac 표기 정리: 화면에 박힌 "Ctrl"을 ⌘로 바꾼다(Windows에선 무동작) -----
   UI가 다 만들어진 뒤 한 번만 훑는다. 이후 동적으로 생기는 문구는 각자 keyLabel()을 쓴다. */
localizeShortcutLabels();

/* ----- 모든 모달에 좌상단 드래그 손잡이 부착(이후 생기는 모달도 자동) ----- */
initModalDrag();

/* ----- .gm-step ▲▼ 스테퍼 (어느 화면에 놓이든 동작) ----- */
initSteppers();

/* ----- 슬라이더 채운 부분 표시 (모양만, 값은 그대로) ----- */
initRangeFill();

/* ----- 참고 문항 창(별도 브라우저 창) — 최소화 칩 막대 준비 ----- */
initReferenceWindows(state);

initShortcutTips();initExtraShortcuts();initGlobalShortcuts();// 단추 설명에 「이름 (단축키)」 — 표는 shortcut-table.js 하나

/* Canvas and crop views own their zoom; surrounding UI keeps browser zoom. */
const ownsZoom = target => target instanceof Element && target.closest("#ruler-container, [data-unilib-crop-stage]");
window.addEventListener("wheel", (e) => {
  if ((e.ctrlKey || e.metaKey) && ownsZoom(e.target)) e.preventDefault();
}, { passive: false });
window.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || !["+", "-", "=", "0"].includes(e.key)) return;
  // ⌘=·⌘−·⌘0(윈도우 Ctrl): 브라우저 화면 배율 대신 캔버스 배율(11-04 확대 단추와 같은 동작). 입력 중·창이 덮였을 땐 그대로.
  const blocked = blocksCanvasShortcut(e) || document.documentElement.dataset.mode === "lite";
  if (ownsZoom(e.target)) e.preventDefault();
  if (blocked) return;
  e.preventDefault();
  if (e.key === "0") fitDefault(state);
  else zoomByStep(state, e.key === "-" ? -1 : 1);
});

/* ----- 퍼스널 오브젝트: 선택 저장 → 좌측 라이브러리/검색에서 재사용 ----- */
initPersonalObjects(state);
/* ----- 에셋 라이브러리: 과목별 투명 PNG 에셋 검색·삽입 ----- */
initAssetLibrary(state);
initObjectWindow(state);  // 10-24 시안 20: 아래 「오브젝트」 탭 → 도구 · 그림 · 내 오브젝트 창

/* ----- 전체 수정: 선택(없으면 전체) 오브젝트 속성 일괄 통일/증감 ----- */

/* ----- 데이터 표 → 산점도: x·y 표 붙여넣기 → 좌표평면 위 점 + 연결선 ----- */
initDataPlot();

/* ===== TOOL PANEL: collapsible section toggle (event delegation) ===== */
(function initToolSections() {
  const panel = document.getElementById("tool-list");
  if (!panel) return;
  const key = "5e.toolSections.v1";
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key) || "{}"); } catch (_) {}
  for (const section of panel.querySelectorAll(".tool-section[id]")) {
    if (typeof saved[section.id] === "boolean") section.classList.toggle("is-collapsed", saved[section.id]);
  }
  panel.addEventListener("click", (e) => {
    const header = e.target.closest(".tool-section-header");
    if (!header) return;
    const section = header.closest(".tool-section");
    section.classList.toggle("is-collapsed");
    if (!section.id) return;
    saved[section.id] = section.classList.contains("is-collapsed");
    try { localStorage.setItem(key, JSON.stringify(saved)); } catch (_) {}
  });
})();

/* ===== CANVAS VIEW CONTROLS ===== */
(function initAutoSnapControl() {
  const button = document.getElementById('auto-snap-btn');
  if (!button) return;
  try { state.update(s => { s.autoSnap = localStorage.getItem('5e.autoSnap') === 'true'; }); } catch (_) {}
  let last;
  const sync = () => {
    const on = state.get().autoSnap !== false;
    if (on === last) return;
    last = on;
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', `자동 스냅 · ${on ? '켜짐' : '꺼짐'}`);
    button.title = `자동 정렬 ${on ? '켜짐' : '꺼짐'} · 클릭하여 전환 · Shift를 누르면 수동 스냅`;
  };
  button.addEventListener('click', () => {
    const on = state.get().autoSnap === false;
    if (!on) setSmartGuides([]);
    state.update(s => { s.autoSnap = on; });
    try { localStorage.setItem('5e.autoSnap', String(on)); } catch (_) {}
  });
  state.subscribe(sync);
  sync();
})();

(function initGridControls() {
  const gridBtn  = document.getElementById("grid-btn");
  const detail   = document.getElementById("grid-detail");
  const slider   = document.getElementById("grid-opacity");
  const interval = document.getElementById("grid-interval");
  const centerBtn = document.getElementById("center-view-btn");
  if (!gridBtn || !slider) return;
  // 격자 = 토글 버튼: 켰을 때만 진하기/간격 세부 컨트롤 표시
  const syncGridBtn = (on) => {
    gridBtn.classList.toggle("is-active", on);
    gridBtn.setAttribute("aria-pressed", String(on));
    if (detail) detail.hidden = !on;
  };
  gridBtn.addEventListener("click", () => {
    if (document.documentElement.dataset.mode === "lite") return;
    const on = !state.get().grid.visible;
    state.update((s) => { s.grid.visible = on; });
    syncGridBtn(on);
  });
  syncGridBtn(!!state.get().grid.visible);
  slider.addEventListener("input", () => {
    state.update((s) => { s.grid.opacity = Number(slider.value); });
  });
  if (interval) {
    interval.addEventListener("input", () => {
      // 음수/0/빈값이 렌더러로 들어가면 격자 루프가 무한 반복해 탭이 멈춘다 → 하한 1로 클램프.
      state.update((s) => { s.grid.interval = Math.max(1, Number(interval.value) || 10); });
    });
  }
  if (centerBtn) {
    const control = centerBtn.closest(".canvas-lock-control");
    const menu = document.getElementById("canvas-lock-menu");
    const xInput = document.getElementById("canvas-lock-x");
    const yInput = document.getElementById("canvas-lock-y");
    const options = [...menu.querySelectorAll("[data-canvas-lock-mode]")];
    const labels = {
      free: "자유 이동",
      current: "현재 위치 고정",
      coordinate: "기준 좌표 고정",
    };
    let mode = "free";
    const point = () => ({ x: Number(xInput.value) || 0, y: Number(yInput.value) || 0 });
    const closeMenu = () => {
      menu.hidden = true;
      centerBtn.setAttribute("aria-expanded", "false");
    };
    const applyCanvasLock = (next) => {
      mode = next;
      setCanvasLockMode(mode, state, point());
      centerBtn.dataset.mode = mode;
      centerBtn.classList.toggle("is-active", mode !== "free");
      centerBtn.setAttribute("aria-pressed", String(mode !== "free"));
      centerBtn.setAttribute("aria-label", labels[mode]);
      centerBtn.title = labels[mode];
      for (const option of options) {
        option.setAttribute("aria-checked", String(option.dataset.canvasLockMode === mode));
      }
      closeMenu();
    };
    centerBtn.addEventListener("click", () => {
      if (document.documentElement.dataset.mode === "lite") return;
      menu.hidden = !menu.hidden;
      centerBtn.setAttribute("aria-expanded", String(!menu.hidden));
    });
    for (const option of options) {
      option.addEventListener("click", () => applyCanvasLock(option.dataset.canvasLockMode));
    }
    for (const input of [xInput, yInput]) {
      input.addEventListener("change", () => {
        if (mode === "coordinate") applyCanvasLock(mode);
      });
    }
    document.addEventListener("pointerdown", (event) => {
      if (!menu.hidden && !control.contains(event.target)) closeMenu();
    });
    // 1.7.3 시안 28: ⌘Space(가운데 고정) 키는 뺐다 — 맥은 Spotlight가 먼저 가져간다. Space 짧게 누르기·단추·⌘K로.
    // 기본은 「기준 좌표 고정」(도화지가 화면 가운데에 고정) — 10-13에 「자유 이동」으로 바뀌었던 것을 11-04 사용자 요청으로 되돌림.
    applyCanvasLock("coordinate");
    // 설치형 시작 창이 끝나 창이 커지면 가운데 기준을 새 창 크기로 다시 잡는다.
    window.addEventListener("5e:start-screen-done", () => { if (mode !== "free") applyCanvasLock(mode); });
  }
  // 눈금자는 항상 켜짐(토글 UI 제거) — 명시적으로 한 번 켜 둔다.
  setRulerVisible(true);
})();

initLiteShell(state);

/* ----- initial paint ----- */
applyViewBox(state.get());
render(state.get());

// 수식 글꼴(Latin Modern)은 웹폰트라, 로딩 전에는 폴백 메트릭으로 글자 폭이 측정된다.
// formula.js는 canvas measureText로 레이아웃을 잡으므로(export 픽셀 일치 보증), 정자·
// 이탤릭 두 페이스를 시작 시 "명시적으로" 미리 로드한 뒤 1회 다시 그려 측정값과 실제
// 렌더를 일치시킨다. lazy 로딩(빈 캔버스엔 수식이 없어 다운로드가 안 됨)에 기대면 첫
// 수식이 폴백 폭으로 측정되므로, ready가 아니라 load로 강제해야 한다.
if (document.fonts && document.fonts.load) {
  Promise.all([
    document.fonts.load('16px "Latin Modern Roman"'),
    document.fonts.load('italic 16px "Latin Modern Roman"'),
    document.fonts.load('16px "Latin Modern Math"'), // 11-10: 아래첨자 숫자 글꼴
  ]).then(() => render(state.get())).catch(() => {});
}

/* ===== DEV DEBUG GATE =====
 * Dev-only: flip to true LOCALLY to expose window.phyDraw, the coord-debug
 * overlay (key "d"), and the console usage banner below. Must be false for
 * shipped builds — same gating convention as _TEXT_STYLE_DEBUG in
 * text-editor.js. Previously these ran unconditionally (reachable by any end
 * user pressing "d"); Day 5 QA gated them behind this flag. */
const _APP_DEBUG_ENABLED = false;

if (_APP_DEBUG_ENABLED) {
  /* ----- DEBUG HANDLE (console verification) ----- */
  // Inspect the live data: `phyDraw.objects()` lists committed shapes.
  window.phyDraw = {
    state,
    objects: () => state.get().objects,
    selected: () => state.get().objects.find((o) => o.id === state.get().selectedId) || null,
    zoom: getZoom,
  };

  /* ----- COORD DEBUG OVERLAY (press Shift+D to toggle) -----
   * Proves pointer?뭮orld mapping live. Compares the app's screenToWorld with a
   * fresh getScreenCTM round-trip; "?screen" is how far the mapped point lands
   * from the real pointer pixel ??must read ~0 at any zoom/pan.
   * NOTE: moved from bare "d" to Shift+D so the new 자유 그리기(D) tool shortcut
   * (tools.js setupKeyboard) owns the bare "d" key without toggling this dev overlay. */
  (function initCoordDebug() {
    const box = document.createElement("div");
    box.id = "coord-debug";
    box.style.cssText =
      "position:fixed;left:8px;bottom:8px;z-index:9999;display:none;" +
      "font: 11px/1.45 'IBM Plex Mono',monospace;white-space:pre;" +
      "background:rgba(13,17,23,.88);color:#7ee787;padding:8px 10px;" +
      "border-radius:6px;pointer-events:none;max-width:46ch;";
    document.body.appendChild(box);

    window.addEventListener("keydown", (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key.toLowerCase() === "d" && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        box.style.display = box.style.display === "none" ? "block" : "none";
      }
    });

    window.addEventListener("mousemove", (e) => {
      if (box.style.display === "none") return;
      const vb = state.get().viewBox;
      const r = svg.getBoundingClientRect();
      const w = screenToWorld(svg, vb, e.clientX, e.clientY); // app's single helper
      // independent round-trip: world ??back to screen via the SAME CTM
      const m = svg.getScreenCTM();
      const back = { x: m.a * w.x + m.c * w.y + m.e, y: m.b * w.x + m.d * w.y + m.f };
      const f = (n) => n.toFixed(2);
      box.textContent =
        `client   ${f(e.clientX)}, ${f(e.clientY)}\n` +
        `svg rect ${f(r.left)},${f(r.top)}  ${f(r.width)}횞${f(r.height)}  ar=${f(r.width / r.height)}\n` +
        `viewBox  ${f(vb.x)},${f(vb.y)}  ${f(vb.w)}횞${f(vb.h)}  ar=${f(vb.w / vb.h)}\n` +
        `world    ${f(w.x)}, ${f(w.y)}\n` +
        `?screen  ${f(back.x - e.clientX)}, ${f(back.y - e.clientY)}  (should be ~0)`;
    });
  })();

  console.info(
    "[시범공개] [5E v1.5.3] Press S (or click the toolbar button) to arm the\n" +
      "rectangle tool, then drag on the canvas to draw. Press 'd' to toggle the\n" +
      "live coord-debug overlay (pointer?봶orld mapping). Verify with:\n" +
      "  phyDraw.objects()        // array of committed shape objects\n" +
      "  phyDraw.state.get().activeTool   // 'V' after each draw (auto-return)\n" +
      "Wheel = zoom, Space/middle-drag = pan ??shapes stay anchored in world space."
  );
}

/* ----- 5E 클립보드(1.7.3, 시안 1.7.3-시안4 1~2장): 머리줄 클립보드 단추·⌥V로 여는 띠. 띠는 이 문서 하나 — 5E_exam(iframe)은 넣을 자리만 알린다. ----- */
{
  const hosts = [];
  // 5E_hwp를 먼저 본다 — 5E_exam에서 5E_hwp로 바꾸면 5E_exam 칸이 감춰지지 않고 뒤에 남아 「이 문항에 넣기」로 잘못 나왔다(1.7.3).
  const shownApp = id => { const node = document.getElementById(id); return !!node && node.hidden === false && node.getClientRects().length > 0; };
  const appNow = () => shownApp("rhwp-exam-workspace") ? "hwp" : shownApp("exampool-sheet-workspace") ? "exam" : "image";
  const viewCenter = () => { const v = state.get().viewBox; return { x: v.x + v.w / 2, y: v.y + v.h / 2 }; };
  const aiOpen = () => document.getElementById("ai-image-panel")?.hidden === false;
  // 닫히는 중(모션 상태 closing)인 라이브러리는 닫힌 것으로 본다 — 라이브러리 「AI 이미지·그래프」로 연 클립보드가
  // 「라이브러리 위에서 열림」으로 잡혀, 모션이 끝나 화면이 바뀐 줄 알고 0.4초 뒤 스스로 닫혔다(1.7.3 밤샘 점검).
  const libraryOpen = () => !!document.querySelector('.unified-library-overlay:not([hidden]):not([data-modal-motion-state="closing"])');
  // 띠를 연 화면 — 넣기 말과 「exam/hwp로 보내기」가 이것을 따른다.
  const clipContext = () => libraryOpen() ? "library" : aiOpen() ? "ai" : appNow();
  // AI 이미지·AI 그래프 창이 열려 있으면 그 창의 원본으로(캔버스는 그 뒤에 가려 있다).
  // 1.7.3(시안 10): 넣은 자리(화면 상자)를 돌려주면 클립보드가 카드에서 그 자리로 날아가는 모습을 그린다.
  const rectOfEl = el => { const r = el?.getBoundingClientRect?.(); return r && r.width > 0 && r.height > 0 ? r : null; };
  const selectionRect = () => { const ids = state.get().selectedIds || []; const rs = ids.map(id => rectOfEl(document.querySelector(`#canvas [data-id="${CSS.escape(String(id))}"]`))).filter(Boolean);
    if (!rs.length) return null; const l = Math.min(...rs.map(r => r.left)), t = Math.min(...rs.map(r => r.top)); return { left: l, top: t, width: Math.max(...rs.map(r => r.right)) - l, height: Math.max(...rs.map(r => r.bottom)) - t }; };
  hosts.push({ active: () => aiOpen() && typeof window.fiveEAiAddSource === "function", label: "AI 작업에 넣기", accepts: item => !!item.src,
    insert: async item => { await window.fiveEAiAddSource(item); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      return rectOfEl([...document.querySelectorAll("#ai-image-panel .ai-original-pane img")].find(i => i.getBoundingClientRect().width > 40)) || rectOfEl(document.querySelector("#ai-image-panel .ai-original-pane")); },
    insertMany: items => typeof window.fiveEAiAddSources === "function" ? window.fiveEAiAddSources(items) : Promise.reject(new Error("AI 창을 준비하지 못했습니다.")) });// 여러 장: 작업대 하나에 + 배치 묻기
  hosts.push({ active: () => appNow() === "image" && !!window.fiveEObjectifyClip?.open(), label: "객체화 창에 넣기", accepts: item => !!item.src, insert: async item => { await window.fiveEObjectifyClip.load(item); return rectOfEl(document.getElementById("objectify-stage")); } });
  // 캔버스: 다른 창(라이브러리·그래프·내보내기 등 .modal-overlay)이 캔버스를 덮고 있으면 넣지 않는다 — 넣으면 보이지 않는 뒤쪽에 들어갔다(11-14).
  const canvasCovered = () => [...document.querySelectorAll(".modal-overlay:not([hidden]):not([inert])")].length > 0 || !!document.getElementById("start-screen");
  hosts.push({ active: () => appNow() === "image" && !canvasCovered(), label: "캔버스에 넣기",
    insert: async item => { const sizeMm = clipCanvasMm(item);// 12-03: 캔버스에서 나온 그림은 그때의 mm 그대로
      // 12-05 윈도우 시험: 라이브러리에서 온 그림은 출처(origin.source)를 그림 객체에 남긴다 — 캔버스에서 다시 복사해도 기출 그림인 줄 안다.
      if (item.objects?.length) insertClipObjects(item.objects); else await insertImageFromSrc(state, item.src, { at: viewCenter(), ...(sizeMm ? { sizeMm } : {}), ...(item.origin?.source ? { sourceMetadata: { ...item.origin.source, ...(item.origin.sourceKind && !item.origin.source.sourceKind ? { sourceKind: item.origin.sourceKind } : {}) } } : {}) });
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return selectionRect(); } });
  hosts.push({ active: () => appNow() === "hwp" && !!window.fiveEClipHostHwp?.ready(), label: "한글에 넣기", accepts: item => !!item.src, insert: item => window.fiveEClipHostHwp.insert(item) });// 넣은 그림 자리를 돌려준다(rhwp-exam-workspace.js)
  const desktop = window.fiveEDesktop;
  const follow = makeOSFollower(desktop?.readClipboardImageInfo);
  // 크게 보기 오른쪽 AI 칸(1.7.3 A안): 모은 그림을 AI 이미지(변환)·AI 그래프(복원) 작업으로. 여러 장이면 한 작업에 함께 / 장마다 따로.
  // 라이브러리 위에서 연 클립보드의 AI 칸: 라이브러리를 닫고 AI 창을 연다 — 닫지 않으면 AI 창이 라이브러리 밑에 열려 가려졌다(1.7.3 밤샘 점검).
  const onAi = (items, kind, placement) => { if (libraryOpen()) window.dispatchEvent(new Event('5e:library-close-request')); return openClipAi(items, kind, placement); };
  const openClipAi = (items, kind, placement) => aiPanel?.open({ references: items.map(clipAiReference),
    placement, conversionKind: kind === "graph" ? "graph" : "image", acknowledge: true, surface: kind === "graph" ? "graph" : "image" });
  const clip = mountClipboard(document, { hosts, followOS: follow, top: 57, context: clipContext, onAi,
    onToggle: () => {} });
  window.fiveEClipboard = clip;
  // 머리줄 단추: 5E_image(5E_exam·5E_hwp도 같은 머리줄) — 배율 오른쪽, 계정 단추 왼쪽. 라이브러리는 이 단추를 비춰 그린다.
  const topHost = document.querySelector(".app-shell-header .canvas-global-controls");
  const topBtn = mountClipHeaderButton(topHost, { className: "topbar-btn icon-btn", sep: true });
  topBtn?.addEventListener("click", () => clip.toggle());
  // 계정 단추(web-login-ui)가 맨 앞에 끼어들면 클립보드 단추를 다시 맨 앞으로.
  if (topHost && topBtn) new MutationObserver(() => { if (topHost.firstElementChild !== topBtn) { const sep = topBtn.nextElementSibling?.classList.contains("clip-hsep") ? topBtn.nextElementSibling : null; topHost.prepend(topBtn); if (sep) topBtn.after(sep); } }).observe(topHost, { childList: true });
  // AI 창 머리줄: 「결과 확인 사항」 왼쪽.
  { const aiHead = document.querySelector("#ai-image-panel .ai-head-status");
    const aiBtn = mountClipHeaderButton(aiHead, { before: aiHead?.querySelector("[data-ai-review-open]"), className: "ai-header-tool" });
    aiBtn?.addEventListener("click", () => clip.toggle()); }
  clip.syncButtons();
  // 5E로 돌아올 때 맥·윈도우 클립보드의 그림을 「밖에서 · 캡처」로(설치판, 켜고 끄기).
  if (follow) { window.addEventListener("focus", () => void follow()); window.addEventListener("5e:clip-os-sync", () => void follow({ force: true })); }
  // ⌘C·⌘X: 고른 객체를 600 dpi 흰 바탕 그림 + 5E 객체 원본으로 맥 클립보드와 5E 클립보드에 넣는다(copyToClipboard 하나로).
  // ⌘X 것은 「옮기는 중」 — 한 번 넣으면 빠진다. copy 이벤트 안에서 바로 부른다(Safari는 동작 밖 쓰기를 막음).
  const TYPE_NAME = { rect: "사각형", ellipse: "원", line: "직선", polyline: "꺾은선", curve: "곡선", freehand: "자유선", text: "글", image: "그림", funcgraph: "그래프", coordplane: "좌표평면", axes: "좌표축",
    arrow: "화살표", spring: "용수철", circuit: "회로", optics: "광학 기구", solid3d: "입체", labeler: "라벨", brace: "묶음 괄호", anglearc: "각", rightangle: "직각 표시", parabola: "포물선",
    chargefield: "전기장", fieldlines: "자기력선", standingwave: "정상파", groundarc: "지면", triangle: "삼각형", formula: "수식", svgAsset: "그림", apparatus: "실험 기구", pendulum: "진자",
    gauge: "계기", chromosome: "염색체", bilayer: "막", neuron: "뉴런", legend: "범례", pedigree: "가계도", vessel: "용기", chemmodel: "분자 모형", particlebox: "입자 모형", orbital: "오비탈",
    bondgroup: "결합", chemchart: "도표", axisbreak: "축 생략", chemgraph: "화학 그래프", electrode: "전극", periodic: "주기율표", bubble: "말풍선" };
  // 항목 이름 = 객체 종류(11-14): 하나면 「사각형」, 같은 것 여럿이면 「사각형 3개」, 섞이면 「사각형 외 2개」. 글 객체는 그 글을 앞에 보인다.
  const itemNameOf = (objects, graph) => {
    const main = objects.filter(o => !(graph && o.type === "coordplane" && objects.some(x => x.type === "funcgraph")));
    const nameOf = o => (o.type === "text" || o.type === "formula") && typeof o.text === "string" && o.text.trim() ? `${o.type === "formula" ? "수식" : "글"} 「${o.text.trim().slice(0, 14)}」` : TYPE_NAME[o.type] || "5E 객체";
    const first = nameOf(main[0] || objects[0]), same = main.every(o => o.type === (main[0] || objects[0]).type);
    return graph && !main.some(o => o.type !== "funcgraph" && o.type !== "coordplane") ? "그래프" : main.length <= 1 ? first : same ? `${TYPE_NAME[main[0].type] || "5E 객체"} ${main.length}개` : `${first} 외 ${main.length - 1}개`;
  };
  // 고른 객체의 화면 자리(날아가는 그림의 출발점).
  const screenRectOf = bounds => { const m = svg?.getScreenCTM?.(); if (!m || !bounds) return null; return { left: m.a * bounds.x + m.e, top: m.d * bounds.y + m.f, width: m.a * bounds.w, height: m.d * bounds.h }; };
  setClipboardHook({
    copied: (objects, { cutting, clipRef, state: s }) => {
      const snap = { ...s, objects }, bounds = getContentBounds(snap, {}, 2);
      if (!bounds || !(bounds.w > 0) || !(bounds.h > 0)) { clip.say("고른 객체의 크기를 알 수 없어 그림으로는 복사하지 못했습니다", 3200, { err: true }); return; }
      const graph = objects.some(o => o.type === "funcgraph" || o.type === "coordplane");
      const size = clipRasterSize({ widthMm: bounds.w, heightMm: bounds.h });
      // 그림 그리기(rasterize)는 ⌘C 처리기를 먼저 돌려준 다음 일로 미룬다 — 글꼴이 이미 준비돼 있으면 같은 일 안(마이크로태스크)에서
      // 바로 그려 큰 그림에서 처리기가 수백 ms 멈췄다(F046).
      const canvas = (async () => { await ensureEmbeddedFonts().catch(() => {}); await new Promise(resolve => setTimeout(resolve, 0)); return (await rasterizeExportCanvas(snap, { dpi: size.dpi, bounds })).canvas; })();
      // 12-05 윈도우 시험: 라이브러리 그림 하나를 캔버스에서 복사하면 출처를 함께 넘긴다(AI 변환이 기출·교과서 길을 바로 고른다).
      const meta = objects.length === 1 && objects[0].type === "image" && objects[0].sourceMetadata && typeof objects[0].sourceMetadata === "object" ? objects[0].sourceMetadata : null;
      const origin = meta ? { sourceKind: typeof meta.sourceKind === "string" && meta.sourceKind ? meta.sourceKind : "unified-library", source: meta } : null;
      void copyToClipboard({ canvas, widthMm: bounds.w, heightMm: bounds.h, objects, sourceRect: screenRectOf(bounds), from: "5E_image", kind: clipKindFor(objects, graph ? "graph" : "obj"),
        name: itemNameOf(objects, graph), moving: cutting, ref: clipRef, label: cutting ? "잘라 냄" : "복사됨", canvasSize: true, ...(origin ? { origin } : {}) });
    },
    pasted: ref => void clipConsumeRef(ref),
  });
}
