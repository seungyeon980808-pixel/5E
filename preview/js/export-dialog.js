/* ===== EXPORT DIALOG (파일 dropdown + image-export modal) ===== */
//
// Owns two pieces of top-bar UI, both kept out of index.html so markup stays
// minimal (mirrors project-io.js's dynamically-created file input):
//
//   1. "파일 ▾" dropdown — opens on click, closes on outside-click / Escape.
//      Its items are: 프로젝트 저장 / 프로젝트 불러오기 (both wired in
//      project-io.js by id), a divider, and 이미지로 내보내기 (opens the modal).
//
//   2. Export modal — filename + format (PNG/SVG) + resolution (DPI, PNG only),
//      with 취소 / 내보내기. On 내보내기 it delegates to svg-export.js's
//      exportPng() or exportSvg(); the extension is appended from the format.

import { exportPng, exportSvg, copyPngToClipboard, formatExportTimestamp, getContentBounds, rasterizeExportCanvas, ensureEmbeddedFonts } from "./svg-export.js?v=1.7.0-four-session-integration";
import { openBatchExport } from "./export-batch.js?v=1.7.0-four-session-integration";
import {
  FS_DIR_SUPPORTED, loadSavedDir, currentDirName, pickDir, clearDir,
} from "./export-dir.js?v=1.7.0-four-session-integration";
import { showAlert } from "./ui-dialogs.js?v=1.7.0-four-session-integration";
import { consumeConfirmationPress } from './ui-confirm-key.js?v=1.7.0-four-session-integration';
import { registerTopMenu } from "./top-menu.js?v=1.7.0-four-session-integration";
import { createCropRegion } from "./crop-region.js?v=1.7.0-four-session-integration";
import { screenToWorld, worldToScreen } from "./viewport.js?v=1.7.0-four-session-integration";
import { openExamPreview } from "./exam-preview.js?v=1.7.0-four-session-integration";
import { installShortcutHints } from "./shortcut-hints.js?v=1.7.0-four-session-integration";
import { blocksCanvasShortcut, shortcutKey } from "./platform.js?v=1.7.0-four-session-integration";
import { markSpaceAction } from "./library/space-action.js?v=1.7.0-four-session-integration";

import { DEFAULT_EXPORT_DPI, loadExportDpi, saveExportDpi } from "./export-dpi.js?v=1.7.0-four-session-integration";

// Default export filename base = local date/time to the minute (YYYYMMDD_HHmm),
// recomputed each time the modal opens so it reflects the actual export time.
const defaultNameBase = () => formatExportTimestamp();

// 파일시스템에서 쓸 수 없는 문자(경로 구분자 등)를 걸러낸다. 이런 문자가 섞인 이름으로
// showSaveFilePicker를 부르면 브라우저가 조용히 실패해(취소와 구분 안 됨) 안내 없이
// 기본 다운로드 폴더로 대체 저장되므로, 저장 직전에 여기서 미리 치환해 둔다.
const INVALID_FILENAME_CHARS = /[\\/:*?"<>|]/g;
function sanitizeFilename(name) {
  return String(name || "").replace(INVALID_FILENAME_CHARS, "_").trim();
}

/* ----- dropdown: exclusive with 설정 (shared top-menu) + hover descriptions ----- */
const DEFAULT_FILE_DESC = "파일 작업을 선택하세요.";
function initFileMenu() {
  const btn = document.getElementById("file-menu-btn");
  const list = document.getElementById("file-menu-list");
  const desc = document.getElementById("file-menu-desc");
  if (!btn || !list) return;

  // Bottom description area: reflect the hovered / keyboard-focused item; fall
  // back to the default prompt when nothing is hovered or focused.
  const reset = () => { if (desc) desc.textContent = DEFAULT_FILE_DESC; };
  if (desc) {
    list.querySelectorAll(".file-menu-item").forEach((item) => {
      const text = item.getAttribute("data-desc");
      const show = () => { if (text) desc.textContent = text; };
      item.addEventListener("mouseenter", show);
      item.addEventListener("focus", show);
      item.addEventListener("mouseleave", reset);
      item.addEventListener("blur", reset);
    });
  }

  // Reset the description each time the menu opens (nothing hovered yet).
  registerTopMenu("file", btn, list, { onOpen: reset });
}

/* ----- modal markup, built once and appended to <body> ----- */
function buildModal() {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.id = "export-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="export-title" style="width:min(400px, calc(100vw - 32px))">
      <h2 class="modal-title" id="export-title">이미지로 내보내기
        <button type="button" class="export-help-btn" aria-label="이미지로 내보내기 도움말"
                title="아트보드를 이미지 파일로 저장합니다.&#10;· PNG — 한글(HWP)·PPT 등에 바로 붙여 넣는 그림 파일&#10;· SVG — 확대해도 깨지지 않는 벡터 파일(일러스트 편집용)&#10;여백·배율은 아래 옵션으로 조정합니다.">?</button>
      </h2>

      <label class="modal-field" for="export-filename">
        <span class="modal-label">파일 이름</span>
        <input type="text" id="export-filename" class="modal-input"
               value="${defaultNameBase()}" autocomplete="off" spellcheck="false" />
      </label>

      <div class="modal-field">
        <span class="modal-label">형식</span>
        <div class="seg" id="export-format">
          <button type="button" class="seg-btn is-active" data-format="png">PNG</button>
          <button type="button" class="seg-btn" data-format="svg">SVG</button>
        </div>
      </div>

      <div class="modal-field" id="export-dpi-field">
        <span class="modal-label">해상도</span>
        <div class="seg" id="export-dpi">
          <button type="button" class="seg-btn" data-dpi="300">300 dpi</button>
          <button type="button" class="seg-btn is-active" data-dpi="600">600 dpi</button>
        </div>
      </div>

      <label class="modal-field modal-field-row" for="export-include-reference-images">
        <input type="checkbox" id="export-include-reference-images" checked />
        <span class="modal-label">배경/참고 이미지 포함</span>
      </label>

      <label class="modal-field modal-field-row" for="export-fit-content"
             title="아트보드 전체가 아니라 그려진 것에 딱 맞춰 내보냅니다.&#10;[영역 지정]으로 손수 잡지 않아도 여백이 사라집니다.">
        <input type="checkbox" id="export-fit-content" />
        <span class="modal-label">내용에 맞춤 (여백 없이)</span>
        <input type="number" id="export-fit-padding" class="modal-input" value="0" min="0" max="50" step="0.5"
               style="width:64px;margin-left:auto;text-align:right" disabled />
        <span class="modal-label" style="flex:none">mm</span>
      </label>

      <!-- 저장 폴더: 한 번 연결해 두면 내보낼 때마다 위치를 묻지 않는다.
           지원하지 않는 브라우저(Firefox/Safari)에서는 이 줄이 통째로 감춰지고
           기존 다운로드 동작이 그대로 남는다. -->
      <div class="modal-field" id="export-dir-field">
        <span class="modal-label">저장 폴더</span>
        <div class="batch-dir">
          <span class="batch-dir-path is-empty" id="export-dir-path">지정하지 않음 — 내보낼 때마다 묻습니다</span>
          <button type="button" class="modal-btn" id="export-dir-pick">폴더 연결</button>
          <button type="button" class="modal-btn" id="export-dir-clear" hidden>해제</button>
        </div>
      </div>

      <!-- 11-29 시안 4: 드물게 쓰는 일은 작은 글자 줄로, 아래 단추는 취소·클립보드에 복사·내보내기 셋만 -->
      <div class="export-links">
        <button type="button" class="export-link" id="export-preview">미리보기</button>
        <button type="button" class="export-link" id="export-area">영역 지정</button>
        <button type="button" class="export-link" id="export-all-pages"
                title="저장 폴더를 지정하고 내보낼 페이지를 골라 PNG로 저장합니다.">페이지 선택…</button>
        <button type="button" class="export-link" id="export-comparison-settings">인쇄 비교 이미지 관리…</button>
      </div>
      <div class="modal-actions export-actions">
        <button type="button" class="modal-btn" id="export-cancel">취소<kbd class="ui-kbd-hint">Esc</kbd></button>
        <button type="button" class="modal-btn" id="export-copy"
                title="PNG를 클립보드에 복사 — 한글(HWP)·PPT에 바로 붙여넣기(⌘V)"><span class="export-btn-text">클립보드에 복사</span></button>
        <button type="button" class="modal-btn modal-btn-primary" id="export-confirm">내보내기<kbd class="ui-kbd-hint">↩</kbd></button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  return overlay;
}

/* ----- segmented control: single active button, returns chosen value ----- */
function wireSegment(group, attr, onChange) {
  group.addEventListener("click", (e) => {
    const target = e.target.closest(".seg-btn");
    if (!target) return;
    group.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("is-active"));
    target.classList.add("is-active");
    if (onChange) onChange(target.getAttribute(attr));
  });
}
function segValue(group, attr) {
  const active = group.querySelector(".seg-btn.is-active");
  return active ? active.getAttribute(attr) : null;
}

/* ----- selected-area capture: 자르기 상자 한 부품(js/crop-region.js)으로 -----
 * 1.7.3 시안 30(영역 잡기 통일): 내보내기 「영역 지정」·「미리보기」, 인쇄 비교, 5E_hwp 그림 넣기 영역, 아트보드 영역이
 * 5E_image 자르기(E)와 같은 모양·같은 손동작이다 — 끌면 영역만 생기고, 손잡이 8개로 크기, 안쪽을 끌어 이동, 밖에서 끌면 새 영역,
 * ⇧ 비율 고정, 방향키 이동, Enter·Space = 막대 주 단추, Esc 한 번 = 영역만 버림 · 두 번 = 나가기.
 * 영역 위 크기 글(mm)을 누르면 숫자로 가로·세로를 입력한다. 막대는 주 단추 하나(글자)와 취소뿐.
 * 영역은 화면 px로 다루다가 확정할 때 world(1단위=1mm) 좌표로 바꿔 onDone(bounds)로 돌려준다. 취소는 onDone(null).
 * options: { confirmText(주 단추 글), purpose('hwp'면 표시만), initialBounds(처음부터 잡혀 있는 영역, world) } */
export function runAreaCapture(svg, state, onDone, hintText, options = {}) {
  window.dispatchEvent(new Event('5e:canvas-interaction-cancel'));
  const overlay = document.createElement("div");
  overlay.className = "capture-overlay";
  if (options.purpose === "hwp") overlay.dataset.capturePurpose = "hwp";
  // 부품 CSS는 비동기로 읽힌다 — 그동안 부품이 host를 position:relative로 바꿔 버리지 않게 자리 규칙은 직접 건다.
  overlay.style.cssText = "position:fixed;inset:0;z-index:100011;";
  /* ⚠ z-index 는 튜토리얼 흐림(100010)보다 위여야 한다(css/crop-region.css .capture-overlay = 100011).
   *   설명 창(100012)보다는 아래에 둬서 안내는 계속 읽히게 한다. */
  const hint = document.createElement("div");
  hint.className = "capture-hint";
  const HINT_DRAW = hintText || "저장할 영역을 드래그하십시오";
  hint.textContent = HINT_DRAW;
  overlay.appendChild(hint);
  /* ⚠ body 가 아니라 documentElement 에 붙인다.
   *   css/style.css 가 body{zoom:var(--ui-zoom)} 를 걸어 두어(화면 배율), body 밑에 붙이면 이 오버레이만 배율이 곱해진 좌표계에서
   *   그려진다. 아래 계산은 전부 clientX/clientY(뷰포트 실측 px)라서 배율이 1이 아닌 화면에서 끄는 자리와 그려지는 사각형이 어긋난다.
   *   js/tutorial.js 가 레이어를 documentElement 에 붙이는 것과 같은 이유다. */
  document.documentElement.appendChild(overlay);

  const vb = () => state.get().viewBox;
  const toWorld = rect => {
    const a = screenToWorld(svg, vb(), rect.x, rect.y), b = screenToWorld(svg, vb(), rect.x + rect.w, rect.y + rect.h);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
  };
  // 화면 px ↔ world(mm) 배율(현재 줌). 타이핑한 mm를 영역 화면 크기로 되돌릴 때 쓴다.
  const screenPerMm = () => {
    const a = screenToWorld(svg, vb(), 0, 0), b = screenToWorld(svg, vb(), 200, 200);
    const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
    return { x: dx > 1e-6 ? 200 / dx : 1, y: dy > 1e-6 ? 200 / dy : 1 };
  };

  const ac = new AbortController();
  let finished = false, crop = null;
  const finish = bounds => {
    if (finished) return;
    finished = true;
    ac.abort();
    window.removeEventListener("keydown", onKey, true);
    overlay.remove();
    window.dispatchEvent(new Event('5e:canvas-interaction-cancel'));
    onDone(bounds);
  };
  let initialRect = null, initialWorld = null;
  const confirmText = options.confirmText || "확인";
  crop = createCropRegion({
    host: overlay,
    size: () => ({ w: overlay.clientWidth || window.innerWidth, h: overlay.clientHeight || window.innerHeight }),
    formatSize: (w, h) => { const ws = toWorld({ x: 0, y: 0, w, h }); return `${ws.w.toFixed(1)} × ${ws.h.toFixed(1)} mm`; },
    shapes: ['rect'],
    barLabel: '영역 지정',
    actions: [{ id: 'confirm', label: confirmText, key: '↩', icon: '', primary: true, text: true }],
    sizeEditor: {
      unit: 'mm',
      toInput: rect => { const ws = toWorld({ x: 0, y: 0, w: rect.w, h: rect.h }); return { w: ws.w, h: ws.h }; },
      fromInput: (wmm, hmm) => { const s = screenPerMm(); return { w: wmm * s.x, h: hmm * s.y }; },
    },
    onAction: id => {
      if (id !== 'confirm') return false;
      const r = crop.region?.rect;
      if (!r || r.w < 4 || r.h < 4) return false; // 너무 작으면 무시
      // 처음 받은 영역을 손대지 않고 확인하면 그 값을 그대로 돌려준다 — 화면 좌표를 거쳐 다시 셈하면 소수 끝자리가 달라져
      // 「다시 보내기는 이전 자른 영역에서 시작」이 어긋났다(그래프 확대 검사, 10-26).
      if (initialWorld && initialRect && r.x === initialRect.x && r.y === initialRect.y && r.w === initialRect.w && r.h === initialRect.h) { finish({ ...initialWorld }); return false; }
      finish(toWorld(r));
      return false;
    },
    onExit: () => finish(null),
    onChange: region => { hint.textContent = region ? "손잡이로 크기 · 안쪽을 끌어 이동 · 크기 글을 눌러 숫자 입력 · Enter 확정 · Esc 취소" : HINT_DRAW; },
    signal: ac.signal,
  });
  overlay.querySelector('[data-crop-action="confirm"]')?.setAttribute('id', 'capture-confirm');
  overlay.addEventListener('contextmenu', e => e.preventDefault());

  if (options.initialBounds) {
    const b = options.initialBounds;
    if ([b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w > 0 && b.h > 0) {
      const a = worldToScreen(svg, vb(), b.x, b.y), z = worldToScreen(svg, vb(), b.x + b.w, b.y + b.h);
      initialRect = { x: Math.min(a.x, z.x), y: Math.min(a.y, z.y), w: Math.abs(z.x - a.x), h: Math.abs(z.y - a.y) };
      initialWorld = { x: b.x, y: b.y, w: b.w, h: b.h };
      crop.region = { shape: 'rect', rect: { ...initialRect } };
      initialRect = { ...crop.region.rect }; // 화면 밖으로 잘린 값까지 부품이 쥔 값으로
    }
  }

  // 키: 뒤의 다이얼로그·앱 단축키가 함께 발동하지 않게 창 캡처 단계에서 먼저 받는다.
  //   Esc = 영역 있으면 영역만 버림, 없으면 나가기. Enter·Space = 주 단추(글을 쓰는 중이면 입력 칸이 받는다).
  function onKey(e) {
    if (finished) return;
    if (e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const typing = !!e.target?.closest?.('input,textarea,select,[contenteditable="true"]');
    if (e.key === "Escape") {
      if (typing) return; // 크기 입력 칸의 Esc는 입력만 끝낸다
      e.preventDefault(); e.stopImmediatePropagation();
      if (crop.region) crop.clear(); else finish(null);
    } else if (e.key === 'Enter' || (e.key === ' ' && !typing)) {
      if (typing) return;
      consumeConfirmationPress(e);
      if (!e.repeat) overlay.querySelector('[data-crop-action="confirm"]')?.click();
    }
  }
  window.addEventListener("keydown", onKey, true);
}

/* ----- initExportDialog: wire dropdown + modal to the export functions ----- */
export function initExportDialog(state, svg) {
  initFileMenu();

  const overlay = buildModal();
  overlay.querySelector('#export-comparison-settings').addEventListener('click', () => {
    hideModal();
    window.dispatchEvent(new Event('5e:open-print-comparison-settings'));
  });
  const formatGroup = overlay.querySelector("#export-format");
  const dpiGroup = overlay.querySelector("#export-dpi");
  const dpiField = overlay.querySelector("#export-dpi-field");
  const filenameInput = overlay.querySelector("#export-filename");
  const includeReferenceImagesInput = overlay.querySelector("#export-include-reference-images");
  const fitContentInput = overlay.querySelector("#export-fit-content");
  const fitPaddingInput = overlay.querySelector("#export-fit-padding");
  fitContentInput.addEventListener("change", () => {
    fitPaddingInput.disabled = !fitContentInput.checked;
  });

  // "내용에 맞춤"이 켜져 있으면 보이는 객체 bbox 합집합(+여백)을 쓰고, 담을 게 없으면
  // null을 돌려 기존 아트보드 기준으로 되돌아간다.
  function fitBounds(options) {
    if (!fitContentInput.checked) return null;
    const pad = Math.max(0, parseFloat(fitPaddingInput.value) || 0);
    return getContentBounds(state.get(), options, pad);
  }

  // isReopen: 미리보기/영역지정에서 Esc로 취소하고 이 다이얼로그로 되돌아오는 경우
  // true로 넘긴다. 이때는 사용자가 이미 입력해 둔 파일명(input이 DOM에 그대로 남아
  // 있음)을 타임스탬프로 덮어쓰지 않는다 — 새로 여는 경우(openBtn)만 리셋한다.
  /* ----- 저장 폴더 줄 ----- */
  const dirField = overlay.querySelector("#export-dir-field");
  const dirPath = overlay.querySelector("#export-dir-path");
  const dirPick = overlay.querySelector("#export-dir-pick");
  const dirClear = overlay.querySelector("#export-dir-clear");
  async function syncDirRow() {
    if (!FS_DIR_SUPPORTED) {
      // 11-29: 숨기지 않고 알린다 — 이 브라우저는 폴더 연결을 못 해 내려받기 폴더에 저장한다.
      dirField.hidden = false;
      dirPath.textContent = "내려받기 폴더 — 이 브라우저는 저장 폴더를 고를 수 없습니다(크롬·엣지·설치형에서 가능)";
      dirPath.classList.add("is-empty");
      dirPick.hidden = true; if (dirClear) dirClear.hidden = true;
      return;
    }
    dirField.hidden = false;
    await loadSavedDir();
    const name = currentDirName();
    dirPath.textContent = name || "지정하지 않음 — 내보낼 때마다 묻습니다";
    dirPath.classList.toggle("is-empty", !name);
    dirPick.textContent = name ? "폴더 변경" : "폴더 연결";
    dirClear.hidden = !name;
  }
  dirPick.addEventListener("click", async () => { await pickDir(); syncDirRow(); });
  dirClear.addEventListener("click", async () => { await clearDir(); syncDirRow(); });

  function showModal(isReopen = false) {
    overlay.hidden = false;
    syncDirRow();
    if (!isReopen) syncDpi();
    loadClipCopy();
    markSpaceAction(overlay, overlay.querySelector("#export-confirm"));// 가선택은 내보내기 하나
    if (!isReopen) {
      // Refresh the default name to the current minute each time the dialog opens
      // fresh (unless the user has typed a custom name this session is fine to
      // overwrite — the field is always reset to the live timestamp on open).
      filenameInput.value = defaultNameBase();
    }
    filenameInput.focus();
    filenameInput.select();
  }
  function hideModal() {
    overlay.hidden = true;
  }

  // 해상도 row is meaningful for PNG only.
  wireSegment(formatGroup, "data-format", (fmt) => {
    dpiField.style.display = fmt === "svg" ? "none" : "";
  });
  wireSegment(dpiGroup, "data-dpi", saveExportDpi);
  const syncDpi = () => {
    const dpi = String(loadExportDpi());
    dpiGroup.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-dpi") === dpi));
  };
  syncDpi();

  // Open from the dropdown item.
  const openBtn = document.getElementById("image-export");
  // 누름 사건을 isReopen 자리로 넘기면 참이 되어 파일 이름·해상도를 새로 맞추지 않는다(F086) — 인자 없이 부른다.
  if (openBtn) openBtn.addEventListener("click", () => showModal());

  // Cancel / overlay-click / Escape close without exporting.
  overlay.querySelector("#export-cancel").addEventListener("click", hideModal);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) hideModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !overlay.hidden) hideModal();
  });
  // 가선택(DESIGN 13-3): Enter는 늘, Space는 글자 칸 밖에서만 가선택 단추를 누른다. 다른 단추에 초점이 있으면 그 단추가 받는다.
  overlay.addEventListener("keydown", (e) => {
    if (overlay.hidden || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target, typing = t && (t.tagName === "INPUT" && !["checkbox", "radio"].includes(t.type) || t.tagName === "TEXTAREA" || t.isContentEditable);
    if (t && t.tagName === "BUTTON") return;
    if (e.key === "Enter" || (e.key === " " && !typing)) {
      const next = overlay.querySelector("[data-space-next]");
      if (!next || next.disabled || next.hidden) return;
      e.preventDefault(); next.click();
    }
  });
  installShortcutHints(document);

  // Alt+P → open the image export dialog (P = print/picture; mirrors the text
  // tool's single-key feel). preventDefault only inside the app so it never
  // collides with a browser/system shortcut. Skip while typing in a field.
  // 맥에서 ⌥P는 key가 「π」로 오므로 자판 자리(code)로 본다(F087·F142). 다른 창(오브젝트·라이브러리·설정·5E_hwp 등)이
  // 떠 있거나 영역 지정 중·AI 창이 앞에 있으면 그 뒤에 내보내기 창을 열지 않는다 — 그림 단축키 공통 판정(F005·F088).
  window.addEventListener("keydown", (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
    if (shortcutKey(e) !== "p") return;
    if (blocksCanvasShortcut(e) || document.querySelector(".capture-overlay")) return;
    const ai = document.getElementById("ai-image-panel");
    if (ai && !ai.hidden && ai.getClientRects().length > 0) return;
    e.preventDefault();
    if (overlay.hidden) showModal();
  });

  // Export the current settings, optionally cropped to a world-coord rectangle.
  function doExport(bounds) {
    const name = sanitizeFilename(filenameInput.value) || defaultNameBase();
    const format = segValue(formatGroup, "data-format");
    const options = { includeReferenceImages: includeReferenceImagesInput?.checked !== false };
    // 영역을 손수 지정했으면 그것이 우선. 아니면 "내용에 맞춤" 설정을 따른다.
    const region = bounds || fitBounds(options);
    if (format === "svg") {
      exportSvg(state, `${name}.svg`, region, options);
    } else {
      const dpi = parseInt(segValue(dpiGroup, "data-dpi"), 10) || DEFAULT_EXPORT_DPI;
      exportPng(state, `${name}.png`, dpi, region, options);
    }
  }

  // Full-artboard export (unchanged behavior: bounds = null).
  overlay.querySelector("#export-confirm").addEventListener("click", () => {
    doExport(null);
    hideModal();
  });

  // [복사]: 현재 설정(dpi·참고이미지)으로 PNG를 클립보드에 — 한글/PPT에 바로 Ctrl+V.
  const copyBtn = overlay.querySelector("#export-copy");
  // 공용 복사 모듈은 창을 열 때 미리 받아 둔다(누른 순간 받아 오면 Safari가 복사를 막는다).
  let clipCopy = null;
  const loadClipCopy = () => { if (!clipCopy) import("./clip-copy.js?v=1.7.0-four-session-integration").then(m => { clipCopy = m; }, () => {}); };
  copyBtn.addEventListener("click", async () => {
    const options = { includeReferenceImages: includeReferenceImagesInput?.checked !== false };
    const dpi = parseInt(segValue(dpiGroup, "data-dpi"), 10) || DEFAULT_EXPORT_DPI;
    // 11-29: 공용 복사(js/clip-copy.js)가 있으면 그것으로 — 600dpi·흰 바탕·쏙 들어가는 장면은 그 모듈이 맡는다.
    // Safari는 누른 그 자리에서 불러야 해서 기다리지 않고 PNG는 Promise로 넘긴다. 모듈이 없으면 예전 길.
    if (typeof clipCopy?.copyToClipboard === "function") {
      const box = overlay.querySelector(".modal")?.getBoundingClientRect();
      const { undoStack, redoStack, ...drawable } = state.get();
      const scene = structuredClone(drawable), bounds = fitBounds(options);
      // 복사는 약 24MP까지(clip-copy.js clipRasterSize) — 600dpi 전체를 먼저 그리면 큰 그림에서 캔버스 한도를 넘어 실패했다(F141).
      const region = bounds && bounds.w > 0 && bounds.h > 0 ? bounds : scene.artboard;
      const size = clipCopy.clipRasterSize({ widthMm: region.w, heightMm: region.h });
      const canvas = (async () => {
        await ensureEmbeddedFonts();
        try { return (await rasterizeExportCanvas(scene, { dpi: size.dpi, bounds, options })).canvas; }
        catch (_) { throw new Error("그림을 PNG로 만들지 못했습니다."); }
      })();
      canvas.catch(() => {});
      hideModal();
      clipCopy.copyToClipboard({ canvas, widthMm: region.w, heightMm: region.h, sourceRect: box?.width ? box : null, label: "복사됨", from: "5E 그림", canvasSize: true });
      return;
    }
    copyBtn.disabled = true;
    try {
      const ok = await copyPngToClipboard(state, dpi, fitBounds(options), options);
      if (ok) {
        const label = copyBtn.querySelector(".export-btn-text") || copyBtn, orig = label.textContent;
        label.textContent = "복사됨!";
        setTimeout(() => { label.textContent = orig; copyBtn.disabled = false; }, 1200);
        return;
      }
      showAlert("이 브라우저 환경에서는 클립보드 복사를 지원하지 않습니다.\n(내보내기로 파일 저장을 이용하세요)", { title: "복사" });
    } catch (_) {
      showAlert("클립보드 복사에 실패했습니다. 다시 시도해 주세요.", { title: "복사" });
    }
    copyBtn.disabled = false;
  });

  // 미리보기: 먼저 영역을 지정하게 한 뒤(영역지정과 동일한 드래그), 그 영역을 실제
  // 시험지 위 실제 크기로 얹어 확인한다. 같은 dpi/참고이미지 설정을 넘겨 "미리 본
  // 그대로 내보내지도록" 한다. 취소 시 다이얼로그로 복귀.
  const previewBtn = overlay.querySelector("#export-preview");
  if (previewBtn && svg) {
    previewBtn.addEventListener("click", () => {
      hideModal();
      runAreaCapture(svg, state, (bounds) => {
        if (!bounds) { showModal(true); return; }
        const dpi = parseInt(segValue(dpiGroup, "data-dpi"), 10) || DEFAULT_EXPORT_DPI;
        const options = { includeReferenceImages: includeReferenceImagesInput?.checked !== false };
        openExamPreview({ state, dpi, options, bounds });
      }, "미리볼 영역을 드래그하십시오", { confirmText: "이 영역 미리보기" });
    });
  }

  // 전체 페이지 일괄 내보내기: 예전에는 이 버튼을 누르는 즉시 모든 페이지가 다운로드
  // 폴더로 쏟아졌다. 지금은 중간 단계(export-batch.js)를 연다 — 저장 폴더를 연결하고,
  // 탭에 열린 페이지 중 내보낼 것을 고르고, 페이지에 지정한 이름을 그대로 파일명으로
  // 쓴다. SVG는 페이지당 파일이 여러 개라 애매하므로 PNG만 지원하는 것은 그대로다.
  const allBtn = overlay.querySelector("#export-all-pages");
  if (allBtn) {
    allBtn.addEventListener("click", () => {
      const base = sanitizeFilename(filenameInput.value) || defaultNameBase();
      const dpi = parseInt(segValue(dpiGroup, "data-dpi"), 10) || DEFAULT_EXPORT_DPI;
      const options = { includeReferenceImages: includeReferenceImagesInput?.checked !== false };
      hideModal();
      openBatchExport({ state, dpi, options, baseName: base });
    });
  }

  // Selected-area export: hide the modal, drag a rectangle, export just that.
  const areaBtn = overlay.querySelector("#export-area");
  if (areaBtn && svg) {
    areaBtn.addEventListener("click", () => {
      hideModal();
      runAreaCapture(svg, state, (bounds) => {
        if (bounds) doExport(bounds);
        else showModal(true); // cancelled → reopen the dialog where we left off(입력값 유지)
      }, "내보낼 영역을 드래그하십시오", { confirmText: "이 영역 내보내기" });
    });
  }
}
