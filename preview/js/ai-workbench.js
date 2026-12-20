import { buildSourceLabelCorrectionDraft } from './ai-source-label-plan.js?v=1.7.0-four-session-integration';
import { LABEL_REVIEW_POLICY } from './ai-image-review.js?v=1.7.0-four-session-integration';
import { composeReferenceImages } from './ai-reference-composite.js?v=1.7.0-four-session-integration';
import { comparisonGeometry } from './ai-comparison.js?v=1.7.0-four-session-integration';
import { registerEscapeLayer } from './escape-layers.js?v=1.7.0-four-session-integration';
import { GENERATION_STOPPED, generationFailedText } from './ai-generation-copy.js?v=1.7.0-four-session-integration';
import { isCreationWorkflow } from './ai-workflow-kinds.js?v=1.7.0-four-session-integration';
import { attachCompositionInPane } from './ai-composition-inpane.js?v=1.7.0-four-session-integration';
import { IS_MAC } from './platform.js?v=1.7.0-four-session-integration';
const REVIEW_STATES = new Set([
  "idle", "generating", "reviewing", "correcting", "passed",
  "first-generated", "scoped-applied", "needs-attention", "failed", "cancelled",
]);

const STATE_COPY = Object.freeze({
  idle: ["검수 대기", "생성 결과가 나오면 항목별 검수 내용이 표시됩니다."],
  generating: ["이미지 생성 중", "생성 완료 후 검수를 시작합니다."],
  reviewing: ["결과 검수 중", "검수 항목을 확인하고 있습니다."],
  correcting: ["수정 결과 생성 중", "확인된 문제를 반영하고 있습니다."],
  passed: ["검수 통과", "검수 보고서에서 통과한 결과입니다."],
  "first-generated": ["첫 PNG 생성 완료", "자동 검수·교정 없이 생성한 원본입니다. 품질을 직접 확인해 주세요."],
  "scoped-applied": ["부분 수정 적용 완료", "영역 밖 픽셀 보존 확인. 시각 품질은 자동 검수하지 않았습니다."],
  "needs-attention": ["확인 필요", "검수 보고서에 확인할 문제가 있습니다."],
  failed: ["작업 실패", "생성 또는 검수를 완료하지 못했습니다."],
  cancelled: ["작업 취소됨", "이 작업은 취소되었습니다."],
});

const CHECK_COPY = Object.freeze({
  passed: "통과",
  pass: "통과",
  ok: "통과",
  failed: "문제 있음",
  fail: "문제 있음",
  warning: "확인 필요",
  warn: "확인 필요",
  uncertain: "확인 필요",
  pending: "확인 중",
  checking: "확인 중",
  skipped: "검수 안 함",
  unknown: "상태 미확인",
});

const VERDICT_COPY = Object.freeze({
  pass: "통과", passed: "통과", success: "통과", ok: "통과",
  fail: "검수 실패", failed: "검수 실패",
  uncertain: "확인 필요", warning: "확인 필요", "needs-attention": "확인 필요",
});
const SEVERITY_COPY = Object.freeze({
  critical: "치명적 문제", major: "주요 문제", minor: "경미한 문제",
  warning: "주의", info: "참고",
});
const EFFORT_COPY = Object.freeze({ low: "낮음", medium: "보통", high: "높음", xhigh: "매우 높음" });
const INSPECTION_LABELS = Object.freeze({
  opaque: "전체 불투명",
  strictlyAchromatic: "완전 무채색",
  channelDifferenceOver3Share: "RGB 채널 차이 > 3 비율",
  exactWhiteBorderShare: "테두리 순백 비율",
});

function cleanText(value, fallback = "") {
  const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  return text || fallback;
}

export function normalizeReviewState(value) {
  const state = cleanText(value, "idle");
  return REVIEW_STATES.has(state) ? state : "idle";
}

function localizedToken(value, dictionary, fallback = "") {
  const raw = cleanText(value, fallback);
  return dictionary[raw.toLowerCase()] || raw;
}

export function normalizePixelInspection(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value).flatMap(([key, item]) => {
    if (typeof item === "boolean") return [[key, item]];
    if (typeof item === "number" && Number.isFinite(item)) return [[key, item]];
    if (typeof item === "string" && item.trim()) return [[key, item.trim()]];
    return [];
  });
  return entries.length ? Object.fromEntries(entries) : null;
}

export function normalizeReviewDetail(detail = {}) {
  const state = normalizeReviewState(detail.state);
  const report = detail.report && typeof detail.report === "object" ? detail.report : {};
  const labelReview = report.labelReview?.policy === LABEL_REVIEW_POLICY
    && ['pass', 'fail', 'uncertain'].includes(report.labelReview.verdict) ? report.labelReview : null;
  return {
    state,
    candidateId: cleanText(detail.candidateId),
    report: {
      verdict: cleanText(report.verdict),
      ...(labelReview ? { labelReview: { policy: labelReview.policy, verdict: labelReview.verdict, editability: 'not-verified' } } : {}),
      checks: Array.isArray(report.checks) ? report.checks.map((check, index) => ({
        id: cleanText(check?.id, `check-${index + 1}`),
        label: cleanText(check?.label, `검수 항목 ${index + 1}`),
        status: cleanText(check?.status, "unknown").toLowerCase(),
        detail: cleanText(check?.detail),
      })) : [],
      issues: Array.isArray(report.issues) ? report.issues.map((issue) => ({
        message: cleanText(issue?.message, "확인이 필요한 문제가 있습니다."),
        ...(issue?.checkId ? { checkId: cleanText(issue.checkId) } : {}),
        bbox: issue?.bbox ?? null,
        severity: cleanText(issue?.severity),
      })) : [],
    },
    generationCount: Number.isFinite(Number(detail.generationCount)) ? Number(detail.generationCount) : null,
    reviewCount: Number.isFinite(Number(detail.reviewCount)) ? Number(detail.reviewCount) : null,
    model: cleanText(detail.model),
    effort: cleanText(detail.effort),
    elapsedMs: Number.isFinite(Number(detail.elapsedMs)) ? Math.max(0, Number(detail.elapsedMs)) : null,
    pixelInspection: normalizePixelInspection(detail.pixelInspection),
  };
}

export function normalizeReviewBBox(value) {
  const raw = Array.isArray(value)
    ? { x: value[0], y: value[1], width: value[2], height: value[3] }
    : value && typeof value === "object"
      ? { x: value.x, y: value.y, width: value.width ?? value.w, height: value.height ?? value.h }
      : null;
  if (!raw) return null;
  const bbox = Object.fromEntries(Object.entries(raw).map(([key, item]) => [key, Number(item)]));
  if (!Object.values(bbox).every(Number.isFinite)) return null;
  // Review bbox contract: x/y/width/height are normalized to the rendered image, 0..1.
  if (bbox.x < 0 || bbox.y < 0 || bbox.width <= 0 || bbox.height <= 0) return null;
  if (bbox.x > 1 || bbox.y > 1 || bbox.width > 1 || bbox.height > 1) return null;
  if (bbox.x + bbox.width > 1.001 || bbox.y + bbox.height > 1.001) return null;
  return bbox;
}

export function setupAiWorkbench(panel = document.getElementById("ai-image-panel")) {
  if (!panel || panel.dataset.aiWorkbenchReady === "true") return;
  panel.dataset.aiWorkbenchReady = "true";
  const lifecycle = new AbortController();

  const results = panel.querySelector(".ai-results");
  const workspace = panel.querySelector('.ai-workspace');
  if (workspace) workspace.append(results, panel.querySelector('.ai-task-rail'), panel.querySelector('.ai-conversation'));
  const previews = panel.querySelector("[data-ai-previews]");
  const references = panel.querySelector("[data-ai-attachment-list]");
  const versionButton = panel.querySelector("[data-ai-version-button]");
  const versionList = panel.querySelector("[data-ai-version-list]");
  const sourceSelect = panel.querySelector("[data-ai-source-select]");
  const resultState = panel.querySelector("[data-ai-result-state]");
  const reviewSummary = panel.querySelector("[data-ai-review-summary]");
  const reviewContent = panel.querySelector('[data-ai-review-content]');
  const reviewOpen = panel.querySelector('[data-ai-review-open]');
  const reviewCount = panel.querySelector('[data-ai-review-count]');
  reviewContent?.append(panel.querySelector('.ai-review-overview'));
  const connection = panel.querySelector('.ai-advanced-settings');
  if (connection) { connection.open = true; panel.querySelector('[data-ai-connection-content]')?.append(connection); }
  panel.querySelector('[data-ai-connection-dialog]')?.setAttribute('hidden', '');
  for (const kind of ['review']) {
    const button = panel.querySelector(`[data-ai-${kind}-open]`);
    const dialog = panel.querySelector(`[data-ai-${kind}-dialog]`);
    if (dialog) panel.append(dialog); // Native modal siblings avoid nested aria-modal dialogs.
    button?.addEventListener('click', () => { if (dialog && !dialog.open) dialog.showModal(); });
    dialog?.querySelector('[data-ai-info-close]')?.addEventListener('click', () => dialog.close());
    dialog?.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); dialog.close(); }
    });
    dialog?.addEventListener('close', () => button?.focus());
  }

  const compositePreview = panel.querySelector("[data-ai-composite-preview]");
  const orientationButtons = Array.from(panel.querySelectorAll("[data-ai-composition-orientation]"));
  const layoutButtons = Array.from(panel.querySelectorAll("[data-ai-layout-mode]"));
  const paneZoomControls = Array.from(panel.querySelectorAll("[data-ai-pane-zoom]"));
  const zoomPane = () => panel.dataset.aiLayout === 'result' ? 'result' : 'source';
  const paneHeadControls = Array.from(panel.querySelectorAll('.ai-pane-head-controls'));
  let paneHeadSyncFrame = 0;
  let paneHeadHeight = '';
  const syncPaneHeadHeight = () => {
    const height = Math.max(0, ...paneHeadControls.map(control => {
      const style = getComputedStyle(control.parentElement);
      return control.offsetHeight + ['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth']
        .reduce((total, key) => total + (parseFloat(style[key]) || 0), 0);
    }));
    const nextHeight = `${Math.ceil(height)}px`;
    if (nextHeight === paneHeadHeight) return;
    paneHeadHeight = nextHeight;
    panel.style.setProperty('--ai-pane-head-height', nextHeight);
  };
  const schedulePaneHeadSync = () => {
    if (paneHeadSyncFrame) return;
    paneHeadSyncFrame = window.requestAnimationFrame(() => {
      paneHeadSyncFrame = 0;
      syncPaneHeadHeight();
    });
  };
  const headResizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(schedulePaneHeadSync) : null;
  paneHeadControls.forEach(control => headResizeObserver?.observe(control));
  const generatedKeys = new WeakMap();
  const sourceKeys = new WeakMap();

  const reports = new Map();
  const fittedCards = new WeakSet();
  let generatedSerial = 0;
  let sourceSerial = 0;
  let activeCandidateKey = "";
  let versionDescriber = null, versionAction = null; // V5: (candidateId, card) => { sub, thumb } | null — 그림 생성 탭 결과 목록의 둘째 줄
  let activeSourceKey = "";
  const paneZoom = { source: 1, result: 1 };
  let userChoseLayout = false;
  // 11-19(시안 그림생성화면 태그 1·24): 레퍼런스를 넣지 않은 생성 작업은 「결과」만 크게, 좌우 비교의 왼쪽은 「비교 대상」(기본 = 직전 결과).
  let resultOnly = false;
  let userPickedSource = false;
  let panelLayoutChanging = false;

  const cardTitle = (card, fallback) => cleanText(card.querySelector(".ai-image-card-head strong")?.textContent, fallback);
  const generatedCards = () => Array.from(previews?.querySelectorAll(".ai-generated-card") || []);
  const sourceCards = () => Array.from(references?.querySelectorAll(".ai-reference-card") || []);
  const candidateKey = (card) => {
    if (card.dataset.aiCandidateId) return card.dataset.aiCandidateId;
    if (!generatedKeys.has(card)) generatedKeys.set(card, `ui-candidate-${++generatedSerial}`);
    return generatedKeys.get(card);
  };
  const sourceKey = (card) => {
    if (card.dataset.aiReferenceId) return card.dataset.aiReferenceId;
    if (!sourceKeys.has(card)) sourceKeys.set(card, `ui-source-${++sourceSerial}`);
    return sourceKeys.get(card);
  };
  let combinedCard = null;
  let combinedEditor = null;
  let combinedSignature = '';
  let composition = { orientation: 'horizontal' };
  // 생성 탭(이미지 생성·그래프 생성)에서는 왼쪽 「레퍼런스」 칸에 앞 판 결과를 띄워 오른쪽 최신 판과 나란히 비교한다(10-22 A-3).
  let compareCard = null;
  const isCreation = () => panel.dataset.aiCreation === 'true';
  const resultKey = card => `__result__:${candidateKey(card)}`;
  const activeSource = () => activeSourceKey === '__combined__' ? combinedCard
    : activeSourceKey.startsWith('__result__:') ? compareCard
    : sourceCards().find(item => sourceKey(item) === activeSourceKey);
  function prepareCompare() {
    const result = isCreation() && activeSourceKey.startsWith('__result__:') ? generatedCards().find(card => resultKey(card) === activeSourceKey) : null;
    const src = result?.querySelector('.ai-preview-stage > img')?.src;
    if (!src) { compareCard?.remove(); compareCard = null; return false; }
    if (!compareCard || !compareCard.isConnected) {
      compareCard = document.createElement('article');
      compareCard.className = 'ai-image-card ai-compare-result-card';
      const head = document.createElement('header'); head.className = 'ai-image-card-head';
      const title = document.createElement('strong'); head.append(title);
      const stage = document.createElement('div'); stage.className = 'ai-preview-stage';
      const image = document.createElement('img'); image.onload = () => { fitCardStage(compareCard); applyPaneZoom('source'); }; stage.append(image);
      compareCard.append(head, stage); references.append(compareCard);
    }
    const name = cardTitle(result, '결과');
    if (compareCard.querySelector('strong').textContent !== name) compareCard.querySelector('strong').textContent = name;
    const image = compareCard.querySelector('img');
    if (image.getAttribute('src') !== src) { image.alt = name; image.src = src; }
    return true;
  }
  const activeCandidate = () => generatedCards().find((card) => candidateKey(card) === activeCandidateKey) || null;

  function cardFit(card) {
    const stage = card?.querySelector('.ai-preview-stage');
    const image = stage?.querySelector(':scope > img');
    if (!stage || !image?.naturalWidth || !image?.naturalHeight || !card.clientWidth || !card.clientHeight) return null;
    const style = getComputedStyle(card);
    const pane = card.closest('.ai-image-pane');
    const headHeight = pane.querySelector('.ai-pane-head').offsetHeight;
    const availableWidth = Math.max(40, card.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    const availableHeight = Math.max(40, pane.clientHeight - headHeight - 100);
    return { stage, availableWidth, availableHeight, width: image.naturalWidth, height: image.naturalHeight };
  }

  function applyStageSize(stage) {
    if (!stage) return;
    const baseWidth = Number(stage.dataset.aiFitWidth);
    const baseHeight = Number(stage.dataset.aiFitHeight);
    const zoom = Number(stage.dataset.aiZoom) || 1;
    if (!baseWidth || !baseHeight) return;
    stage.style.width = `${baseWidth * zoom}px`;
    stage.style.height = `${baseHeight * zoom}px`;
    const image = stage.querySelector(':scope > img');
    if (image?.naturalWidth && image?.naturalHeight) {
      const scale = Math.min(baseWidth / image.naturalWidth, baseHeight / image.naturalHeight) * zoom;
      image.style.width = `${image.naturalWidth * scale}px`;
      image.style.setProperty('height', `${image.naturalHeight * scale}px`, 'important');
      image.style.maxHeight = 'none';
      image.style.maxWidth = 'none';
      // Compared images share a frame but can have different aspect ratios.
      // Keep the edit action attached to the image, including its letterbox.
      stage.style.setProperty('--ai-graph-edge-right', `${Math.max(0, (baseWidth * zoom - image.naturalWidth * scale) / 2)}px`);
      stage.style.setProperty('--ai-graph-edge-top', `${Math.max(0, (baseHeight * zoom - image.naturalHeight * scale) / 2)}px`);
    }
  }

  function fitCardStage(card) {
    const fit = cardFit(card);
    if (!fit) return;
    const fits = (results?.classList.contains('mode-side-by-side') || results?.classList.contains('mode-stacked'))
      ? [cardFit(activeCandidate()), cardFit(activeSource())].filter(Boolean)
      : [fit];
    const geometry = comparisonGeometry(fits[0], fits[1] || fits[0], {
      width: Math.min(...fits.map(item => item.availableWidth)),
      height: Math.min(...fits.map(item => item.availableHeight)),
    });
    for (const item of fits) {
      item.stage.dataset.aiFitWidth = String(geometry.bounds.width * geometry.scale);
      item.stage.dataset.aiFitHeight = String(geometry.bounds.height * geometry.scale);
      applyStageSize(item.stage);
    }
  }

  const stageResizeObserver = typeof ResizeObserver === "function"
    ? new ResizeObserver((entries) => {
      if (panelLayoutChanging) return;
      entries.forEach(({ target }) => fitCardStage(target));
    })
    : null;
  function watchCardFit(card) {
    if (!card || fittedCards.has(card)) return;
    fittedCards.add(card);
    stageResizeObserver?.observe(card);
    const image = card.querySelector(".ai-preview-stage > img");
    image?.addEventListener("load", () => fitCardStage(card), { signal: lifecycle.signal });
    window.requestAnimationFrame(() => fitCardStage(card));
  }

  function setLayout(mode, fromUser = false) {
    if (!results || !["side-by-side", "stacked", "source", "result"].includes(mode)) return;
    const previous = results.classList.contains("mode-source") ? "source" : results.classList.contains("mode-result") ? "result" : null;
    const position = previous ? readPosition(previous) : null;
    if (previous && ['source','result'].includes(mode)) paneZoom[mode] = paneZoom[previous];
    results.classList.remove("mode-side-by-side", "mode-stacked", "mode-source", "mode-result");
    results.classList.add(`mode-${mode}`);
    for (const button of layoutButtons) {
      const selected = button.dataset.aiLayoutMode === mode;
      button.classList.toggle("is-on", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
    if (fromUser) userChoseLayout = true;
    panel.dataset.aiLayout = mode;
    if (mode === 'side-by-side' || mode === 'stacked') paneZoom.result = paneZoom.source;
    schedulePaneHeadSync();
    window.requestAnimationFrame(() => {
      fitCardStage(activeCandidate());
      fitCardStage(activeSource());
      applyPaneZoom("source");
      applyPaneZoom("result");
      if (position && ['source','result'].includes(mode)) writePosition(mode, position);
    });
  }

  function updateResponsiveLayout() {
    if (userChoseLayout) return;
    setLayout(resultOnly ? 'result' : 'side-by-side');
  }

  const paneCard = (pane) => pane === "source"
    ? activeSource()
    : activeCandidate();

  const syncedScroll = new WeakMap();
  function readPosition(pane) {
    const card = paneCard(pane);
    const stage = card?.querySelector('.ai-preview-stage');
    if (!stage?.offsetWidth || !stage.offsetHeight || !card.clientWidth) return null;
    return {
      x: (card.scrollLeft + card.clientWidth / 2 - stage.offsetLeft) / stage.offsetWidth,
      y: (card.scrollTop + (card.closest(".ai-image-pane").getBoundingClientRect().bottom - card.getBoundingClientRect().top) / 2 - stage.offsetTop) / stage.offsetHeight,
    };
  }
  function writePosition(pane, position) {
    const card = paneCard(pane);
    const stage = card?.querySelector('.ai-preview-stage');
    if (!card || !stage || !position) return;
    card.scrollLeft = stage.offsetLeft + position.x * stage.offsetWidth - card.clientWidth / 2;
    card.scrollTop = stage.offsetTop + position.y * stage.offsetHeight - (card.closest(".ai-image-pane").getBoundingClientRect().bottom - card.getBoundingClientRect().top) / 2;
    syncedScroll.set(card, { left: card.scrollLeft, top: card.scrollTop });
  }
  function copyPosition(from, to) { writePosition(to, readPosition(from)); }
  panel.addEventListener('scroll', event => {
    if (!results.classList.contains('mode-side-by-side') && !results.classList.contains('mode-stacked')) return;
    const card = event.target;
    const expected = syncedScroll.get(card);
    if (expected && Math.abs(card.scrollLeft - expected.left) < 1 && Math.abs(card.scrollTop - expected.top) < 1) return;
    syncedScroll.delete(card);
    if (card === paneCard('source')) copyPosition('source', 'result');
    else if (card === paneCard('result')) copyPosition('result', 'source');
  }, { capture: true, signal: lifecycle.signal });
  // 12-07 사용자: 스페이스 = 수정본 라벨 켜고 끄기. 원본·수정본·비교 오가기는 Tab(ai-view-keys.js)이 맡으므로 스페이스는 라벨로 옮겼다.
  // 글자를 쓰는 칸·단추·메뉴·창이 떠 있을 때, 라벨 편집·자르기·지우개 중에는 받지 않는다.
  document.addEventListener('keydown', event => {
    if (panel.hidden || event.key !== ' ') return;
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),button:not([data-ai-layout-mode]):not(.ai-task-tab-select),[role="button"],[role="menuitem"],summary')) return;
    if (document.querySelector('dialog[open], .modal-overlay:not([hidden]):not(#ai-image-panel)')) return;
    if (panel.dataset.aiLabelEditing === 'true' || panel.dataset.aiCropActive === 'true' || panel.dataset.aiLocalEraseActive === 'true') return;
    const toggle = panel.querySelector('[data-ai-label-toggle]');
    if (!activeCandidate() || !toggle || toggle.disabled || toggle.closest('[hidden]') || !toggle.getClientRects().length) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) toggle.click();
  }, { capture: true, signal: lifecycle.signal });
  // 12-07 시안(남은시안 3번): ⌘N = 「＋ 이미지 추가」(새 작업대), ⌘Enter = 변환 탭의 「변환하기」(실행 중이면 멈추기).
  // 생성 탭의 ⌘Enter는 입력칸이 따로 맡는다(이미지 생성·이 그림 고치기). 창(확인 창 등)이 떠 있거나 글자를 조합 중이면 받지 않는다.
  document.addEventListener('keydown', event => {
    if (panel.hidden || panel.inert || event.isComposing || event.repeat) return;
    const mod = event.metaKey || event.ctrlKey;
    if (!mod || event.altKey || event.shiftKey) return;
    if (document.querySelector('dialog[open], .modal-overlay:not([hidden]):not(#ai-image-panel)')) return;
    if (event.code === 'KeyN' || event.key?.toLowerCase() === 'n') {
      const add = panel.querySelector('[data-ai-task-add]');
      if (!add || add.disabled) return;
      event.preventDefault(); event.stopImmediatePropagation();
      add.click();
      return;
    }
    // 12-07 밤(사용자): AI 창에서 ⌘A가 화면 글자(대화 안내·입력칸 안내·원본 이름)를 통째로 파랗게 선택했다.
    // 입력 칸이 아니면 글자 선택은 막고, 여러 장 원본이 보이면 원본 칸 그림을 모두 고른다.
    // (직접 편집의 조각 ⌘A·라벨 편집기 ⌘A는 먼저 받는다 — 여기 오기 전에 멈춤.)
    if (event.code === 'KeyA' || event.key?.toLowerCase() === 'a') {
      if (event.defaultPrevented || panel.dataset.aiLabelEditing === 'true') return;
      if (event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      event.preventDefault();
      if (activeSourceKey === '__combined__' && combinedEditor?.selectAll()) event.stopImmediatePropagation();
      return;
    }
    if (event.key === 'Enter') {
      if (panel.dataset.aiCreateUi === 'true' || panel.dataset.aiLabelEditing === 'true' || panel.dataset.aiCropActive === 'true') return;
      const send = panel.querySelector('[data-ai-send]');
      if (!send || send.disabled || send.closest('[hidden]')) return;
      event.preventDefault(); event.stopImmediatePropagation();
      send.click();
    }
  }, { capture: true, signal: lifecycle.signal });
  function applyPaneZoom(pane) {
    paneZoom[pane] = Math.min(4, Math.max(.25, Math.round(paneZoom[pane] * 10000) / 10000));
    const card = paneCard(pane);
    const stage = card?.querySelector(".ai-preview-stage");
    if (stage) {
      stage.dataset.aiZoom = String(paneZoom[pane]);
      applyStageSize(stage);
    }
    const controls = paneZoomControls.find((item) => item.dataset.aiPaneZoom === pane
      || item.dataset.aiPaneZoom === 'shared' && zoomPane() === pane);
    const value = controls?.querySelector("[data-ai-zoom-value]");
    if (value) value.textContent = `${Math.round(paneZoom[pane] * 100)}%`;
    for (const button of controls?.querySelectorAll("[data-ai-zoom-action]") || []) {
      if (button.dataset.aiZoomAction === "out") button.disabled = paneZoom[pane] <= .25;
      if (button.dataset.aiZoomAction === "in") button.disabled = paneZoom[pane] >= 4;
    }
  }

  function changePaneZoom(pane, action) {
    const position = readPosition(pane);
    const next = action === "in" ? paneZoom[pane] + .2 : action === "out" ? paneZoom[pane] - .2 : 1;
    const targets = ['side-by-side','stacked'].includes(panel.dataset.aiLayout) ? ["source", "result"] : [pane];
    for (const target of targets) {
      paneZoom[target] = next;
      applyPaneZoom(target);
      writePosition(target, action === "fit" ? { x: .5, y: .5 } : position);
    }
    panel.dispatchEvent(new CustomEvent("5e:ai-workbench-geometry-change"));
  }

  // Chromium exposes trackpad pinch as a Ctrl-modified wheel event.
  panel.addEventListener("wheel", event => {
    if (panel.hidden || !event.ctrlKey || event.altKey || event.metaKey) return;
    const card = event.target.closest?.(".ai-image-card");
    const pane = card === paneCard("source") ? "source" : card === paneCard("result") ? "result" : null;
    const stage = card?.querySelector(".ai-preview-stage");
    if (!pane || !stage?.offsetWidth) return;
    event.preventDefault();
    event.stopPropagation();
    const before = stage.getBoundingClientRect();
    const anchor = { x: (event.clientX - before.left) / before.width, y: (event.clientY - before.top) / before.height };
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? card.clientHeight : 1;
    paneZoom[pane] *= Math.exp(-Math.max(-120, Math.min(120, event.deltaY * unit)) * .003);
    applyPaneZoom(pane);
    const after = stage.getBoundingClientRect();
    const scale = after.width / stage.offsetWidth;
    card.scrollLeft += (after.left + anchor.x * after.width - event.clientX) / scale;
    card.scrollTop += (after.top + anchor.y * after.height - event.clientY) / scale;
    if (['side-by-side','stacked'].includes(panel.dataset.aiLayout)) {
      const other = pane === "source" ? "result" : "source";
      paneZoom[other] = paneZoom[pane];
      applyPaneZoom(other);
      copyPosition(pane, other);
    }
    panel.dispatchEvent(new CustomEvent("5e:ai-workbench-geometry-change"));
  }, { passive: false });

  function clearIssueHighlight() {
    panel.querySelectorAll(".ai-review-bbox").forEach((node) => node.remove());
  }

  function highlightIssue(card, bboxValue) {
    const bbox = normalizeReviewBBox(bboxValue);
    const stage = card?.querySelector(".ai-preview-stage");
    const image = stage?.querySelector(":scope > img");
    if (!bbox || !stage || !image || !image.naturalWidth || !image.naturalHeight) return;
    clearIssueHighlight();
    const stageRect = stage.getBoundingClientRect();
    const imageRect = image.getBoundingClientRect();
    const contentWidth = imageRect.width;
    const contentHeight = imageRect.height;
    const offsetX = imageRect.left - stageRect.left;
    const offsetY = imageRect.top - stageRect.top;
    const marker = document.createElement("span");
    marker.className = "ai-review-bbox";
    marker.setAttribute("aria-hidden", "true");
    marker.style.left = `${offsetX + bbox.x * contentWidth}px`;
    marker.style.top = `${offsetY + bbox.y * contentHeight}px`;
    marker.style.width = `${bbox.width * contentWidth}px`;
    marker.style.height = `${bbox.height * contentHeight}px`;
    stage.appendChild(marker);
    window.setTimeout(() => marker.remove(), 5000);
  }

  function renderUserStatus(record) {
    if (!reviewSummary) return;
    const state = normalizeReviewState(record?.state);
    const creating = isCreationWorkflow(panel.dataset.aiWorkflow); // 생성은 원본이 없다 — 「앞 결과는 그대로」
    const labels = {
      idle: activeCandidate() ? "완료됨" : "준비됨",
      generating: "변환 중",
      reviewing: "결과 확인 중",
      correcting: "변환 중",
      passed: "완료됨",
      "first-generated": "완료됨",
      "scoped-applied": "완료됨",
      "needs-attention": "확인이 필요합니다",
      failed: creating ? generationFailedText() : "변환에 실패했습니다. 입력과 코멘트는 보존되었습니다.",
      cancelled: creating ? GENERATION_STOPPED : "중단됨",
    };
    reviewSummary.dataset.state = state;
    reviewSummary.textContent = labels[state] || labels.idle;
    let issuesView = panel.querySelector('[data-ai-label-quality-issues]');
    if (!issuesView) {
      issuesView = document.createElement('section');
      issuesView.dataset.aiLabelQualityIssues = '';
      issuesView.className = 'ai-label-quality-issues';
      issuesView.setAttribute('aria-label', '라벨 생성 결과 확인 사항');
      reviewContent?.append(issuesView);
    }
    const issues = record?.report?.issues || [];
    const labelReview = record?.report?.labelReview;
    if (reviewCount) { reviewCount.hidden = !issues.length; reviewCount.textContent = String(issues.length); }
    if (reviewOpen) {
      reviewOpen.dataset.state = state;
      reviewOpen.setAttribute('aria-label', issues.length ? `결과 확인 사항 ${issues.length}개` : `결과 확인 사항 · ${labels[state] || labels.idle}`);
      reviewOpen.title = issues.length ? `결과 확인 사항 ${issues.length}개` : labels[state] || labels.idle;
    }
    issuesView.replaceChildren();
    issuesView.hidden = !issues.length && !labelReview;
    if (!issuesView.hidden) {
      if (labelReview) {
        const summary = document.createElement('p'); summary.dataset.aiLabelReviewSummary = '';
        const verdicts = { pass: '통과', fail: '미통과', uncertain: '확인 필요' };
        summary.textContent = `라벨 내용·연결·가독성: ${verdicts[labelReview.verdict] || '확인 필요'} · 전체 결과: ${verdicts[record.report.verdict] || '확인 필요'}`;
        issuesView.append(summary);
      }
      if (!issues.length) return;
      const heading = document.createElement('strong'); heading.textContent = `결과 확인 사항 ${issues.length}개`;
      const list = document.createElement('ul');
      const issueDescriptions = {
        'source-plan-uncertainty': '원본에서 읽은 라벨의 내용이나 연결 대상을 확실하게 확인하지 못했습니다.',
        'raw-ink-occlusion': '라벨이 그림의 선과 겹칩니다. 라벨 위치를 확인해 주세요.',
        'unconfirmed-source-fallback': '연결 대상을 확정하지 못해 라벨을 원본 위치에 임시 배치했습니다.',
        'final-glyph-overlap': '최종 배치에서 라벨끼리 겹칩니다.',
        'clipped-final-glyph': '라벨의 일부가 그림 가장자리 밖으로 나갑니다.',
        'clipped-label': '라벨의 일부가 그림 가장자리 밖으로 나갑니다.',
        'unmeasured-final-glyph': '최종 라벨의 글자 영역을 측정하지 못했습니다.',
        'raw-ink-not-checked': '라벨과 그림의 선이 겹치는지 확인하지 못했습니다.',
        'label-overlap': '라벨끼리 겹칩니다.',
      };
      for (const issue of issues) {
        const row = document.createElement('li');
        const body = document.createElement(normalizeReviewBBox(issue.bbox) ? 'button' : 'span');
        body.textContent = issueDescriptions[issue.code]
          || issueDescriptions[issue.message] || issue.message || '결과를 확인해 주세요.';
        if (body.tagName === 'BUTTON') { body.type = 'button'; body.title = '그림에서 위치 확인'; body.onclick = () => highlightIssue(activeCandidate(), issue.bbox); }
        row.appendChild(body); list.appendChild(row);
      }
      issuesView.append(heading, list);
      const correction = buildSourceLabelCorrectionDraft({ report: record?.report });
      if (correction) {
        const button = document.createElement('button'); button.type = 'button'; button.dataset.aiLabelCorrectionDraft = '';
        button.textContent = `${correction.label} 교정 요청 준비`;
        button.onclick = () => panel.dispatchEvent(new CustomEvent('5e:ai-label-correction-draft'));
        issuesView.append(button);
      }

    }
  }

  function stateForCard(card) {
    if (!card) return "idle";
    return normalizeReviewState(card.dataset.aiReviewState || "idle");
  }

  function updateResultState(record = null) {
    if (!resultState) return;
    const card = activeCandidate();
    const generating = panel.querySelector("[data-ai-generating]:not([hidden])");
    let state = record?.state || stateForCard(card);
    if (generating) state = "generating";
    const labels = {
      idle: card ? "생성됨 · 검수 대기" : "생성 전",
      generating: "이미지 생성 중",
      reviewing: "생성됨 · 검수 중",
      correcting: "수정 결과 생성 중",
      passed: "생성됨 · 검수 통과",
      "first-generated": "첫 PNG 생성 완료",
      "scoped-applied": "부분 수정 적용 완료",
      "needs-attention": "생성됨 · 확인 필요",
      failed: isCreationWorkflow(panel.dataset.aiWorkflow) ? generationFailedText() : "작업 실패",
      cancelled: isCreationWorkflow(panel.dataset.aiWorkflow) ? GENERATION_STOPPED : "작업 취소됨",
    };
    resultState.dataset.state = state;
    resultState.textContent = labels[state] || labels.idle;
  }

  function syncWorkbenchStage() {
    const processing = Boolean(panel.querySelector("[data-ai-generating]:not([hidden])"));
    const empty = panel.querySelector('[data-ai-empty]');
    if (empty) {
      const title = empty.querySelector('strong');
      const detail = empty.querySelector('span');
      const add = empty.querySelector('[data-ai-add-file]');
      const titleText = '생성 결과 없음';
      // 11-22: 생성 탭에서도 「변환하면」이라 나오던 것 — 지금 작업 종류(생성/변환)에 맞춘다.
      // 12-05 시안 45: 그래프 대화로 만들기는 「그리면」, 그래프 복원은 「복원하면」.
      const flow = panel.dataset.aiWorkflow || '';
      const detailText = flow === 'graph' ? '복원하면 결과가 여기에 표시됩니다.'
        : flow === 'graph-create' || /create/.test(panel.dataset.aiConversionKind || panel.dataset.conversionKind || '') || panel.dataset.aiCreateUi === 'true' ? '그리면 결과가 여기에 표시됩니다.' : '변환하면 결과가 여기에 표시됩니다.';
      if (title && title.textContent !== titleText) title.textContent = titleText;
      if (detail && detail.textContent !== detailText) detail.textContent = detailText;
      if (add && !add.hidden) add.hidden = true;
    }
    panel.dataset.aiStage = processing
      ? "processing"
      : generatedCards().length
        ? "result"
        : sourceCards().length ? "preparation" : "empty";
  }

  function renderVersionList(cards = generatedCards()) {
    if (!versionButton || !versionList) return;
    versionList.replaceChildren();
    versionButton.disabled = cards.length === 0;
    versionButton.textContent = cards.length
      ? cardTitle(activeCandidate(), `생성 결과 ${cards.length}`)
      : "생성 결과 없음";
    versionButton.title = versionButton.textContent;
    let rich = false;
    // 11-26 시안(판 목록 8): 손으로 고친 판은 그 AI 결과 바로 아래에 묶어 들여 보인다.
    const details = new Map(cards.map(card => [candidateKey(card), versionDescriber?.(candidateKey(card), card) || null]));
    const keys = new Set(cards.map(candidateKey));
    const isChild = card => { const d = details.get(candidateKey(card)); return Boolean(d?.local && d.parentId && keys.has(d.parentId)); };
    const ordered = [];
    for (const card of cards) {
      if (isChild(card)) continue;
      ordered.push(card);
      for (const child of cards) if (isChild(child) && details.get(candidateKey(child)).parentId === candidateKey(card)) ordered.push(child);
    }
    cards = ordered;
    cards.forEach((card, index) => {
      const option = document.createElement("button");
      const selected = candidateKey(card) === activeCandidateKey;
      option.type = "button";
      option.role = "option";
      option.dataset.aiCandidateOption = candidateKey(card);
      option.setAttribute("aria-selected", String(selected));
      option.tabIndex = selected ? 0 : -1;
      const title = cardTitle(card, `생성 결과 ${cards.length - index}`);
      // V5(시안 대화창v5 안 A · 태그 10): 그림 생성 탭은 작은 그림 · 이름 · 한 일 · 시각 · ✓(설명은 ai-panel이 준다).
      const detail = details.get(candidateKey(card));
      if (detail) {
        option.className = "ai-version-row" + (isChild(card) ? " is-child" : "");
        const thumb = document.createElement("img"); thumb.alt = ""; thumb.draggable = false;
        thumb.src = detail.thumb || card.querySelector(".ai-preview-stage > img")?.src || "";
        const text = document.createElement("span");
        const name = document.createElement("b"); name.textContent = title;
        text.append(name);
        if (detail.sub) { const sub = document.createElement("small"); sub.textContent = detail.sub; text.append(sub); }
        option.append(thumb, text);
        if (selected) { const mark = document.createElement("i"); mark.setAttribute("aria-hidden", "true"); mark.textContent = "✓"; option.append(mark); }
        if (versionAction) {
          const more = document.createElement("span"); more.className = "ai-version-more"; more.dataset.aiVersionMore = candidateKey(card);
          more.setAttribute("role", "button"); more.setAttribute("aria-label", `${title} 메뉴`); more.textContent = "⋯"; option.append(more);
        }
        option.setAttribute("aria-label", [title, detail.sub].filter(Boolean).join(" · "));
        rich = true;
      } else option.textContent = title;
      versionList.appendChild(option);
    });
    if (rich) {
      const foot = document.createElement("div"); foot.className = "ai-version-foot"; foot.setAttribute("aria-hidden", "true");
      foot.textContent = "↑↓ 고르기 · Enter 보기 · 대화의 결과 카드와 같은 목록";
      versionList.appendChild(foot);
    }
  }

  function syncCandidates({ preferNewest = false } = {}) {
    const cards = generatedCards();
    const keys = cards.map(candidateKey);
    const requestedKey = panel.dataset.aiSelectedCandidateId || "";
    if (keys.includes(requestedKey)) activeCandidateKey = requestedKey;
    else if (!keys.includes(activeCandidateKey)) activeCandidateKey = keys[0] || "";
    else if (preferNewest && keys[0]) activeCandidateKey = keys[0];

    renderVersionList(cards);

    for (const card of cards) {
      card.classList.toggle("is-ai-active-candidate", candidateKey(card) === activeCandidateKey);
      watchCardFit(card);
    }
    applyPaneZoom("result");
    window.requestAnimationFrame(() => fitCardStage(activeCandidate()));
    const report = reports.get(activeCandidateKey) || normalizeReviewDetail({ state: stateForCard(activeCandidate()) });
    renderUserStatus(report);
    updateResultState(report);
    syncWorkbenchStage();
  }

  function prepareCombined(cards) {
    if (combinedCard && !combinedCard.isConnected) { combinedCard = null; combinedEditor = null; combinedSignature = ''; }
    const inputs = cards.filter(card => card.dataset.aiReferenceRole !== 'STYLE_REFERENCE');
    if (inputs.length < 2) {
      combinedSignature = '';
      combinedCard?.remove(); combinedCard = null; combinedEditor = null;
      return;
    }
    const sources = inputs.map(card => ({ id: sourceKey(card), dataUrl: card.querySelector('.ai-preview-stage > img')?.src }));
    const signature = JSON.stringify({ sources, composition });
    if (signature === combinedSignature) return;
    combinedSignature = signature;
    if (!combinedCard) {
      combinedCard = document.createElement('article');
      combinedCard.className = 'ai-image-card ai-combined-card';
      const head = document.createElement('header'); head.className = 'ai-image-card-head';
      const title = document.createElement('strong'); title.textContent = '연결된 전체 원본'; title.title = '위치별 코멘트는 위 목록에서 개별 원본을 선택해 작성하세요.'; head.append(title);
      const stage = document.createElement('div'); stage.className = 'ai-preview-stage';
      const image = document.createElement('img'); image.alt = '연결된 전체 원본'; stage.append(image);
      combinedCard.append(head, stage);
      references.append(combinedCard);
      // 12-07 시안(남은시안 8번): 원본 칸 위에서 바로 옮기고 크기를 바꾸는 층.
      combinedEditor = attachCompositionInPane({ card: combinedCard, panel, signal: lifecycle.signal, isBusy: () => panel.dataset.aiBusy === 'true', isMac: IS_MAC });
      let pan = null;
      stage.addEventListener('pointerdown', event => {
        if (event.button !== 0 || panel.querySelector('[data-ai-comment-tool="pan"]')?.getAttribute('aria-pressed') !== 'true') return;
        pan = { x: event.clientX, y: event.clientY, left: combinedCard.scrollLeft, top: combinedCard.scrollTop };
        stage.setPointerCapture(event.pointerId); event.preventDefault();
      });
      stage.addEventListener('pointermove', event => {
        if (!pan) return;
        combinedCard.scrollLeft = pan.left - event.clientX + pan.x;
        combinedCard.scrollTop = pan.top - event.clientY + pan.y;
      });
      stage.addEventListener('pointerup', () => { pan = null; });
      stage.addEventListener('pointercancel', () => { pan = null; });
    }
    const target = combinedCard;
    target.setAttribute('aria-busy', 'true');
    composeReferenceImages({ sources, orientation: composition.orientation, layout: composition.layout, maxLongEdge: 1536 }).then(result => {
      if (signature !== combinedSignature || target !== combinedCard) return;
      const image = target.querySelector('img');
      image.onload = () => { fitCardStage(target); applyPaneZoom('source'); combinedEditor?.update({ result, sources, orientation: composition.orientation }); };
      image.src = result.dataUrl;
      target.setAttribute('aria-busy', 'false');
      watchCardFit(target);
    }).catch(() => {
      if (signature !== combinedSignature) return;
      target.setAttribute('aria-busy', 'false');
      target.querySelector('strong').textContent = '연결 미리보기를 불러오지 못했습니다. 개별 원본을 선택해 주세요.';
    });
  }

  function syncSources() {
    const cards = sourceCards();
    const wasCombined = Boolean(combinedCard);
    prepareCombined(cards);
    // 12-07: 왼쪽 비교 대상에서 지금 오른쪽에 보는 결과는 뺀다 — 레퍼런스 없이 결과가 하나면 같은 그림이 양쪽에
    // (높이가 조금 어긋난 채) 떠서 「레퍼런스를 안 골랐는데 좌우 비교」·「그림이 비틀림」으로 보였다.
    const allResults = isCreation() ? generatedCards().filter(card => card.querySelector('.ai-preview-stage > img')?.src) : [];
    const results = allResults.filter(card => candidateKey(card) !== activeCandidateKey);
    const keys = [...(combinedCard ? ['__combined__'] : []), ...cards.map(sourceKey), ...results.map(resultKey)];
    if (!keys.includes(activeSourceKey) || (!wasCombined && combinedCard)) activeSourceKey = keys[0] || '';
    // 레퍼런스가 없으면 비교 대상은 보는 결과 바로 앞 결과(사용자가 고르기 전까지).
    if (!cards.length && !combinedCard && results.length && (!userPickedSource || !keys.includes(activeSourceKey))) {
      const at = allResults.findIndex(card => candidateKey(card) === activeCandidateKey);
      const pick = allResults[at + 1] || allResults[at - 1] || results[0];
      if (pick) activeSourceKey = resultKey(pick);
    }
    const comparing = prepareCompare();
    combinedCard?.classList.toggle('is-ai-active-source', activeSourceKey === '__combined__');
    compareCard?.classList.toggle('is-ai-active-source', comparing);
    if (sourceSelect) {
      const picker = sourceSelect.closest("[data-ai-source-picker]");
      if (picker) picker.hidden = !cards.length && !results.length;
      sourceSelect.replaceChildren();
      if (combinedCard) {
        const option = document.createElement('option');
        option.value = '__combined__'; option.textContent = '연결된 전체 원본'; sourceSelect.append(option);
      }
      if (!cards.length && !results.length) {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = isCreation() ? "레퍼런스 없음" : "원본 없음";
        sourceSelect.appendChild(option);
        sourceSelect.disabled = true;
      } else {
        cards.forEach((card, index) => {
          const option = document.createElement("option");
          option.value = sourceKey(card);
          option.textContent = isCreation() ? `레퍼런스 · ${cardTitle(card, `참고 이미지 ${index + 1}`)}` : `${card.dataset.aiReferenceRole === 'STYLE_REFERENCE' ? '표현 참고' : '원본'} · ${cardTitle(card, `참고 이미지 ${index + 1}`)}`;
          sourceSelect.appendChild(option);
        });
        results.forEach((card, index) => {
          const option = document.createElement("option");
          option.value = resultKey(card); option.textContent = `결과 · ${cardTitle(card, `${index + 1}판`)}`;
          sourceSelect.appendChild(option);
        });
        sourceSelect.disabled = false;
        if (activeSourceKey !== '__combined__' && !activeSourceKey.startsWith('__result__:') && cards.length) {
          const replace = document.createElement('option');
          replace.value = '__replace__'; replace.textContent = '원본 교체…'; sourceSelect.append(replace);
        }
        sourceSelect.value = activeSourceKey;
        sourceSelect.title = sourceSelect.selectedOptions[0]?.textContent || "원본 선택";
      }
    }
    for (const card of cards) {
      card.classList.toggle("is-ai-active-source", sourceKey(card) === activeSourceKey);
      if (card.dataset.aiReferenceRole !== "STYLE_REFERENCE" && !card.querySelector("[data-ai-reference-order-controls]")) {
        const controls = document.createElement("div");
        controls.dataset.aiReferenceOrderControls = "";
        controls.className = "ai-reference-order-controls";
        for (const [direction, label] of [["earlier", "앞으로"], ["later", "뒤로"]]) {
          const button = document.createElement("button");
          button.type = "button";
          button.setAttribute("data-ai-reference-move", direction);
          button.textContent = label;
          button.addEventListener("click", () => panel.dispatchEvent(new CustomEvent("5e:ai-reference-order-change", {
            bubbles: true,
            detail: { referenceId: sourceKey(card), direction },
          })));
          controls.appendChild(button);
        }
        card.appendChild(controls);
      }
      const orderControls = card.querySelector('[data-ai-reference-order-controls]');
      const hideOrderControls = cards.filter(item => item.dataset.aiReferenceRole !== 'STYLE_REFERENCE').length < 2;
      if (orderControls && orderControls.hidden !== hideOrderControls) orderControls.hidden = hideOrderControls;
      watchCardFit(card);
    }
    if (compositePreview) compositePreview.hidden = true;
    applyPaneZoom("source");
    window.requestAnimationFrame(() => fitCardStage(activeSource()));
  }

  layoutButtons.forEach((button) => button.addEventListener("click", () => setLayout(button.dataset.aiLayoutMode, true)));
  const compareMenu = panel.querySelector('.ai-compare-menu');
  const compareMenuLabel = panel.querySelector('[data-ai-compare-menu-label]');
  const syncCompareMenu = () => {
    const slider = panel.querySelector('.ai-results')?.classList.contains('is-wipe-comparing');
    if (compareMenuLabel) compareMenuLabel.textContent = slider ? '슬라이더 비교 ▾' : panel.dataset.aiLayout === 'side-by-side' ? '좌우 비교 ▾' : panel.dataset.aiLayout === 'stacked' ? '상하 비교 ▾' : '비교 ▾';
    for (const button of layoutButtons) {
      const active = !slider && button.dataset.aiLayoutMode === panel.dataset.aiLayout;
      button.classList.toggle('is-on', active); button.setAttribute('aria-pressed', String(active));
    }
  };
  panel.addEventListener('click', event => {
    if (event.target.closest('[data-ai-layout-mode], [data-ai-compare]')) {
      if (compareMenu) compareMenu.open = false;
      queueMicrotask(syncCompareMenu);
    } else if (compareMenu?.open && !compareMenu.contains(event.target)) compareMenu.open = false;
  });
  const compareObserver = new MutationObserver(syncCompareMenu);
  compareObserver.observe(results, {attributes:true, attributeFilter:['class']});
  const compareItems = compareMenu?.querySelector('.ai-compare-menu-items');
  compareItems?.setAttribute('role', 'menu');
  compareItems?.querySelectorAll('button').forEach(button => button.setAttribute('role', 'menuitem'));
  const unregisterCompareEscape = compareItems ? registerEscapeLayer(compareItems, () => {
    compareMenu.open = false; compareMenu.querySelector('summary')?.focus();
  }) : () => {};

  paneZoomControls.forEach((controls) => controls.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ai-zoom-action]");
    if (!button) return;
    changePaneZoom(controls.dataset.aiPaneZoom === "shared" ? zoomPane() : controls.dataset.aiPaneZoom, button.dataset.aiZoomAction);
  }));
  function selectCandidate(candidateKeyValue) {
    activeCandidateKey = candidateKeyValue;
    panel.dataset.aiSelectedCandidateId = activeCandidateKey;
    clearIssueHighlight();
    syncCandidates();
    const candidateId = activeCandidate()?.dataset.aiCandidateId;
    if (candidateId) panel.dispatchEvent(new CustomEvent("5e:ai-candidate-select", {
      detail: { candidateId },
    }));
  }

  function closeVersionList({ returnFocus = false } = {}) {
    if (!versionButton || !versionList) return;
    versionList.hidden = true;
    versionButton.setAttribute("aria-expanded", "false");
    if (returnFocus) versionButton.focus();
  }

  function moveVersionFocus(target) {
    const options = Array.from(versionList?.querySelectorAll("[data-ai-candidate-option]") || []);
    if (!options.length) return;
    const activeIndex = Math.max(0, options.indexOf(document.activeElement));
    const nextIndex = target === "first" ? 0 : target === "last" ? options.length - 1 : (activeIndex + target + options.length) % options.length;
    options.forEach((option, index) => { option.tabIndex = index === nextIndex ? 0 : -1; });
    options[nextIndex].focus();
  }

  versionButton?.addEventListener("click", () => {
    const opening = versionList.hidden;
    if (opening && versionDescriber) renderVersionList(); // 결과 이름·한 일이 바뀌었을 수 있다(라벨 살리기 등)
    versionList.hidden = !opening;
    versionButton.setAttribute("aria-expanded", String(opening));
    if (opening) moveVersionFocus("first");
  });
  versionButton?.addEventListener("keydown", (event) => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key) || !versionList.hidden) return;
    versionList.hidden = false;
    versionButton.setAttribute("aria-expanded", "true");
    moveVersionFocus(event.key === 'ArrowUp' ? 'last' : 'first');
    event.preventDefault();
  });
  versionList?.addEventListener("click", (event) => {
    // 11-26 시안(판 목록 8): ⋯ — 이름 바꾸기 · 복제해서 새 판으로 · 지우기
    const pick = event.target.closest("[data-ai-version-menu-action]");
    if (pick) {
      event.stopPropagation();
      const id = pick.closest("[data-ai-version-menu]").dataset.aiVersionMenu, action = pick.dataset.aiVersionMenuAction;
      closeVersionList({ returnFocus: true }); versionAction?.(id, action); return;
    }
    const more = event.target.closest("[data-ai-version-more]");
    if (more) {
      event.stopPropagation();
      versionList.querySelector("[data-ai-version-menu]")?.remove();
      const menu = document.createElement("div"); menu.className = "ai-version-menu"; menu.dataset.aiVersionMenu = more.dataset.aiVersionMore; menu.setAttribute("role", "menu");
      for (const [action, text] of [["rename", "이름 바꾸기"], ["duplicate", "복제해서 새 판으로"], ["delete", "지우기"]]) {
        const b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "menuitem"); b.dataset.aiVersionMenuAction = action; b.textContent = text; menu.append(b);
      }
      more.closest("[data-ai-candidate-option]").after(menu);
      menu.querySelector("button")?.focus();
      return;
    }
    const option = event.target.closest("[data-ai-candidate-option]");
    if (!option) return;
    selectCandidate(option.dataset.aiCandidateOption);
    closeVersionList({ returnFocus: true });
  });
  versionList?.addEventListener("keydown", (event) => {
    switch (event.key) {
      case "ArrowDown": moveVersionFocus(1); break;
      case "ArrowUp": moveVersionFocus(-1); break;
      case "Home": moveVersionFocus("first"); break;
      case "End": moveVersionFocus("last"); break;
      case "Enter": document.activeElement?.click(); break;
      case "Escape":
        closeVersionList({ returnFocus: true });
        event.stopPropagation();
        break;
      default: return;
    }
    event.preventDefault();
  });
  document.addEventListener('pointerdown', (event) => {
    if (versionList?.hidden || versionButton?.contains(event.target) || versionList?.contains(event.target)) return;
    closeVersionList();
  }, { signal: lifecycle.signal });
  orientationButtons.forEach((button) => button.addEventListener("click", () => {
    if (panel.dataset.aiBusy === "true") return;
    const orientation = button.dataset.aiCompositionOrientation;
    panel.dataset.aiCompositionOrientation = orientation;
    if (compositePreview) compositePreview.dataset.orientation = orientation;
    orientationButtons.forEach((item) => {
      const selected = item === button;
      item.classList.toggle("is-on", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    panel.dispatchEvent(new CustomEvent("5e:ai-composition-orientation-change", { bubbles: true, detail: { orientation } }));
  }));
  panel.addEventListener('5e:ai-composition-change', event => {
    composition = event.detail || { orientation: 'horizontal' };
    orientationButtons.forEach(button => {
      const selected = button.dataset.aiCompositionOrientation === composition.orientation;
      button.classList.toggle('is-on', selected); button.setAttribute('aria-pressed', String(selected));
    });
    syncSources();
  });
  sourceSelect?.addEventListener("change", () => {
    if (sourceSelect.value === '__replace__') {
      sourceSelect.value = activeSourceKey;
      panel.querySelector('[data-ai-replace-source]')?.click();
      return;
    }
    activeSourceKey = sourceSelect.value;
    userPickedSource = true;
    syncSources();
  });
  panel.addEventListener("click", (event) => {
    if (!event.target.closest('[aria-label="수정 요청 영역 지정"]')) return;
    changePaneZoom("result", "fit");
  }, true);

  panel.addEventListener("5e:ai-review", (event) => {
    const record = normalizeReviewDetail(event.detail);
    if (record.candidateId) reports.set(record.candidateId, record);
    const matchesActive = !record.candidateId || record.candidateId === activeCandidateKey
      || activeCandidate()?.dataset.aiCandidateId === record.candidateId;
    if (matchesActive) {
      renderUserStatus(record);
      updateResultState(record);
    }
    syncWorkbenchStage();
  });

  let knownGeneratedCount = 0;
  const cardObserver = new MutationObserver(records => {
    // Box overlays are view annotations, not candidate changes. Rebuilding the
    // version menu for each marker repaint makes its options impossible to click.
    const overlay = node => node.nodeType === 1 && node.matches('[data-ai-comment-marker], [data-ai-comment-drag-preview]');
    // 11-22: 로딩 띠의 글자 바뀜(reveal-status)도 결과 변화가 아니다 — 이것 때문에 판 목록을 다시 그려 키보드 초점이 날아갔다.
    // 12-02(F063): 라벨 끌기 중 판 크기 표의 글자 바뀜도 결과 변화가 아니다(프레임마다 판 목록을 다시 그렸다).
    if (records.every(record => record.target.closest?.('.ai-label-edit-overlay, .ai-label-paper-chip, [data-ai-loading-frame]') || record.type === 'childList'
      && [...record.addedNodes, ...record.removedNodes].length > 0
      && [...record.addedNodes, ...record.removedNodes].every(overlay))) return;
    const nextCount = generatedCards().length;
    syncCandidates({ preferNewest: nextCount > knownGeneratedCount });
    knownGeneratedCount = nextCount;
    syncSources();
    updateResponsiveLayout();
    syncWorkbenchStage();
  });
  const cardObserverOptions = {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-ai-candidate-id", "data-ai-review-state", "hidden"],
  };
  // 11-25 밤샘 검수: 새 작업 공간은 생성 화면 표시(data-ai-create-ui)가 붙기 전에 빈 결과 안내를 그려 생성 탭에서도 「변환하면…」이 남았다.
  const modeObserver = new MutationObserver(() => syncWorkbenchStage());
  modeObserver.observe(panel, { attributes: true, attributeFilter: ['data-ai-create-ui', 'data-ai-conversion-kind'] });
  lifecycle.signal.addEventListener('abort', () => modeObserver.disconnect(), { once: true });
  if (previews) cardObserver.observe(previews, cardObserverOptions);
  if (references) cardObserver.observe(references, cardObserverOptions);

  window.addEventListener("5e:image-panel-layout-will-change", (event) => {
    if (event.detail?.root === panel) panelLayoutChanging = true;
  }, { signal: lifecycle.signal });
  window.addEventListener("5e:image-panel-layout-did-change", (event) => {
    if (event.detail?.root !== panel) return;
    window.requestAnimationFrame(() => {
      panelLayoutChanging = false;
      fitCardStage(activeCandidate());
      fitCardStage(activeSource());
    });
  }, { signal: lifecycle.signal });

  const narrowQuery = window.matchMedia("(max-width: 1000px)");
  narrowQuery.addEventListener?.("change", updateResponsiveLayout, { signal: lifecycle.signal });
  updateResponsiveLayout();
  syncCandidates();
  knownGeneratedCount = generatedCards().length;
  syncSources();
  syncWorkbenchStage();
  applyPaneZoom("source");
  applyPaneZoom("result");
  panel.aiWorkbench = {
    dispose() {
      compareObserver.disconnect();
      unregisterCompareEscape();
      lifecycle.abort();
      if (paneHeadSyncFrame) window.cancelAnimationFrame(paneHeadSyncFrame);
      headResizeObserver?.disconnect();
      stageResizeObserver?.disconnect();
      cardObserver.disconnect();
      delete panel.dataset.aiWorkbenchReady;
      delete panel.aiWorkbench;
    },
    /** V5: 그림 생성 탭 결과 목록의 둘째 줄(한 일 · 시각)과 작은 그림을 주는 함수. null이면 예전 글자 목록. */
    setVersionDescriber(fn) { versionDescriber = typeof fn === "function" ? fn : null; renderVersionList(); },
    setVersionAction(fn) { versionAction = typeof fn === "function" ? fn : null; },
    refreshVersions() { renderVersionList(); },
    /** 생성 결과 하나를 보는 결과로 고른다(대화의 결과 카드·되돌리기). */
    select(candidateId) { if (generatedCards().some(card => candidateKey(card) === candidateId)) { selectCandidate(candidateId); syncSources(); } },
    /** 좌우 비교 왼쪽(비교 대상)에 결과 하나를 놓는다. */
    setCompareSource(candidateId) {
      const card = generatedCards().find(item => candidateKey(item) === candidateId);
      if (!card) return;
      activeSourceKey = resultKey(card); userPickedSource = true; syncSources();
    },
    compareSourceId() { return activeSourceKey.startsWith('__result__:') ? activeSourceKey.slice('__result__:'.length) : null; },
    setLayout(mode) { setLayout(mode, true); },
    /** 12-07(시안 AI머리줄-시안/real2.html): 라벨을 그림 밖으로 끄는 동안 늘어난 판이 결과 칸에 다 보이게 배율을 줄인다.
     *  over = 그림 크기에 대한 넘친 비율 { left, right, top, bottom }(0~). 키우지는 않고 줄이기만 하며, 놓은 뒤에도 그 배율에 머문다(「좌우맞춤」으로 되돌림). */
    fitResultPaper(over = {}) {
      const fit = cardFit(paneCard('result'));
      if (!fit) return;
      const base = Math.min(fit.availableWidth / fit.width, fit.availableHeight / fit.height);
      const sx = 1 + 2 * Math.max(over.left || 0, over.right || 0), sy = 1 + 2 * Math.max(over.top || 0, over.bottom || 0);
      const need = Math.min(fit.availableWidth / (fit.width * sx), fit.availableHeight / (fit.height * sy)) / base;
      const next = Math.max(.25, Math.min(paneZoom.result, Math.floor(need * 100) / 100));
      if (paneZoom.result - next < .01) return;
      const targets = ['side-by-side', 'stacked'].includes(panel.dataset.aiLayout) ? ['source', 'result'] : ['result'];
      for (const target of targets) { paneZoom[target] = next; applyPaneZoom(target); writePosition(target, { x: .5, y: .5 }); }
      panel.dispatchEvent(new CustomEvent('5e:ai-workbench-geometry-change'));
    },
    /** 결과만 보기(레퍼런스 0개인 생성 작업). 사용자가 보기를 고르기 전까지 「결과」로 둔다. */
    setResultOnly(on) {
      const next = Boolean(on);
      // 12-04 시안 39: 생성도 언제나 두 칸 — 예전 「결과만」으로 저장돼 돌아온 보기(사용자가 고른 것이 아님)는 좌우 두 칸으로 되돌린다.
      if (next === resultOnly) { if (!next && !userChoseLayout && panel.dataset.aiLayout === 'result') updateResponsiveLayout(); return; }
      resultOnly = next;
      userChoseLayout = false; userPickedSource = false;
      updateResponsiveLayout();
    },
    getViewState() {
      const sourceCard = activeSource();
      const resultCard = activeCandidate();
      return {
        selectedCandidateId: activeCandidateKey,
        selectedSourceId: activeSourceKey,
        zoom: { ...paneZoom },
        layout: panel.dataset.aiLayout,
        layoutRev: 2,
        // 11-21: 사용자가 직접 고른 보기인지 함께 저장 — 고르지 않은 보기(비교 등)가 다시 들어올 때 살아나지 않게.
        userChoseLayout,
        userPickedSource,
        tracking: true,
        scroll: {
          source: { left: sourceCard?.scrollLeft || 0, top: sourceCard?.scrollTop || 0 },
          result: { left: resultCard?.scrollLeft || 0, top: resultCard?.scrollTop || 0 },
        },
      };
    },
    restoreViewState(state = {}) {
      state = state && typeof state === "object" ? state : {};
      // Tracking is always enabled, including old workspaces saved with it off.
      // 11-21 사용자: 결과를 보고 나갔다 들어오면 고르지도 않은 좌우 비교(왼쪽에 같은 결과)로 바뀌어 있었다.
      // 「내가 조작하지 않은 것은 변하면 안 된다」 → 사용자가 직접 고른 보기·비교 대상만 되살리고, 나머지는 기본 보기로.
      // 12-04 시안 39: 예전 생성 화면은 들어올 때 「결과」 한 창을 단추로 눌러 골라 두어(사용자가 고른 것처럼 저장됨) 생성이 늘 한 칸으로 남았다 —
      // 그때(layoutRev 없음) 저장된 「결과」 한 창은 되살리지 않고 기본(좌우 두 칸)으로. 이제부터 사용자가 고른 보기는 layoutRev 2로 저장된다.
      const legacyForcedResult = state.layout === 'result' && state.layoutRev !== 2;
      if (state.layout && state.userChoseLayout === true && !legacyForcedResult) setLayout(state.layout, true);
      else updateResponsiveLayout();
      if (state.selectedCandidateId) panel.dataset.aiSelectedCandidateId = state.selectedCandidateId;
      const savedSource = typeof state.selectedSourceId === 'string' ? state.selectedSourceId : '';
      if (savedSource && (!savedSource.startsWith('__result__:') || state.userPickedSource === true)) {activeSourceKey = savedSource;userPickedSource = state.userPickedSource === true;syncSources();}
      if (Number.isFinite(state.zoom?.source)) paneZoom.source = state.zoom.source;
      paneZoom.result = paneZoom.source;
      syncCandidates();
      applyPaneZoom("source");
      applyPaneZoom("result");
      window.requestAnimationFrame(() => {
        const sourceCard = activeSource();
        const resultCard = activeCandidate();
        if (sourceCard) {
          sourceCard.scrollLeft = Number(state.scroll?.source?.left) || 0;
          sourceCard.scrollTop = Number(state.scroll?.source?.top ?? state.scroll?.source) || 0;
        }
        if (resultCard) {
          resultCard.scrollLeft = Number(state.scroll?.result?.left) || 0;
          resultCard.scrollTop = Number(state.scroll?.result?.top ?? state.scroll?.result) || 0;
        }
        if (['side-by-side','stacked'].includes(panel.dataset.aiLayout)) copyPosition("source", "result");
      });
    },
  };
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setupAiWorkbench(), { once: true });
  else setupAiWorkbench();
}
