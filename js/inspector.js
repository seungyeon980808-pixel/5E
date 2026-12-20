/* ===== INSPECTOR (right panel — shows/edits selected object properties) =====
 * js/inspector.js was split into per-section modules under js/inspector/
 * (v0.42.0). This file is the orchestrator: it creates the shared context,
 * calls each section builder, destructures every handle back into a local
 * const with its ORIGINAL identifier name, mounts the sections in the
 * original DOM order, and keeps setStyleControlsDisabled() + populate() as
 * verbatim original code. */

import { groupGeometry } from "./transform.js?v=1.7.0-four-session-integration";
import { DEFAULT_TEXT_FONT, DEFAULT_TEXT_SIZE_MM, mmToPt } from "./state.js?v=1.7.0-four-session-integration";
import { resolveObjectStyle } from "./style-mode.js?v=1.7.0-four-session-integration";
import {
  SHAPE_TYPES, LINE_TYPES, CIRCUIT_HEIGHT_ELEMENTS, supportsDash, isColorDragging,
} from "./inspector/widgets.js?v=1.7.0-four-session-integration";
import { nodeDiameterFromBox } from "./tools/node-placement.js?v=1.7.0-four-session-integration";
import { setLeftWidthCap } from "./shell-left-width.js?v=1.7.0-four-session-integration";
import { createInspectorContext } from "./inspector/context.js?v=1.7.0-four-session-integration";
import { buildDimensionInspector, isDimensionV2 } from "./dimension-inspector.js?v=1.7.0-four-session-integration";
import { buildPhysicsMarksInspector, isPhysicsVector } from "./inspector/physics-marks.js?v=1.7.0-four-session-integration";
import { buildLineSection } from "./inspector/section-line.js?v=1.7.0-four-session-integration";
import { buildGroupSection } from "./inspector/section-group.js?v=1.7.0-four-session-integration";
import { buildTextSection } from "./inspector/section-text.js?v=1.7.0-four-session-integration";
import { buildFillSection } from "./inspector/section-fill.js?v=1.7.0-four-session-integration";
import { buildGeometrySection } from "./inspector/section-geometry.js?v=1.7.0-four-session-integration";
import { buildProtectSection } from "./inspector/section-protect.js?v=1.7.0-four-session-integration";
import { buildImageSection } from "./inspector/section-image.js?v=1.7.0-four-session-integration";
import { buildPendulumSection } from "./inspector/section-pendulum.js?v=1.7.0-four-session-integration";
import { buildSpringSection } from "./inspector/section-spring.js?v=1.7.0-four-session-integration";
import { buildApparatusSection } from "./inspector/section-apparatus.js?v=1.7.0-four-session-integration";
import { buildFlightInspector } from "./inspector/flight-marks.js?v=1.7.0-four-session-integration";
import { buildLabApparatusSection } from "./inspector/section-lab-apparatus.js?v=1.7.0-four-session-integration";
import { isLabApparatus } from "./lab-apparatus.js?v=1.7.0-four-session-integration";
import { buildOpticalBenchSection } from "./inspector/section-optical-bench.js?v=1.7.0-four-session-integration";
import { buildChargeFieldSection, buildFieldLinesSection, buildStandingWaveSection } from "./inspector/section-field.js?v=1.7.0-four-session-integration";
import { buildCoordplaneSection } from "./inspector/section-coordplane.js?v=1.7.0-four-session-integration";
import { buildFuncgraphSection } from "./inspector/section-funcgraph.js?v=1.7.0-four-session-integration";
import { buildArtboardSection } from "./inspector/section-artboard.js?v=1.7.0-four-session-integration";
import { buildLayersSection } from "./inspector/section-layers.js?v=1.7.0-four-session-integration";
import { buildGlobalImageSection } from "./inspector/section-global-image.js?v=1.7.0-four-session-integration";
import { buildArrangeSection } from "./inspector/section-arrange.js?v=1.7.0-four-session-integration";
import { initInspectorMode, headTitle } from "./inspector/inspector-mode.js?v=1.7.0-four-session-integration";
import { buildMultiFontSection, multiApplies, sameValue, MIXED, MIXED_MARK } from "./inspector/section-multi.js?v=1.7.0-four-session-integration";

// 속성 패널(오른쪽 칸) 폭 한계(시안 29): 가장 좁게 212(머리줄 오른쪽 조작 묶음의 실제 폭), 가장 넓게 480.
// 위 막대 가운데 칸은 단추를 다 접어도 380px은 있어야 겹치지 않는다(1024 창 + 왼쪽 320 → 오른쪽은 324까지).
const RIGHT_PANEL_MIN = 212, RIGHT_PANEL_MAX = 480, CENTER_MIN_WIDTH = 380;

/* ===== PUBLIC ===== */
export function initInspector(state) {
  const ctx = createInspectorContext(state);
  if (!ctx) return;
  const { emptyEl, contentEl, root, setButtonDisabled } = ctx;

  // Click-to-select-all: focusing any number input selects its value so a typed
  // digit replaces the old value instead of inserting into it.
  contentEl.addEventListener("focusin", (e) => {
    const t = e.target;
    if (t && t.tagName === "INPUT" && t.type === "number") t.select();
  });

  // Wire left-edge resize handle
  const resizeHandle = document.getElementById("inspector-resize");
  const panelRight = document.querySelector(".panel-right");
  const panelLeft = document.querySelector(".panel-left");
  const appRoot = panelRight?.closest(".app");
  const centerRoom = () => (appRoot?.clientWidth || window.innerWidth) - (panelLeft?.offsetWidth || 0) - CENTER_MIN_WIDTH;
  const rightWidthMax = () => Math.max(RIGHT_PANEL_MIN, Math.min(RIGHT_PANEL_MAX, centerRoom()));
  if (panelRight) {
    // 왼쪽 칸을 넓힐 때도 오른쪽 칸을 빼고 가운데 칸이 380px 밑으로 줄지 않게(shell-left-width가 이 값으로 상한을 둔다).
    setLeftWidthCap(() => (appRoot?.clientWidth || window.innerWidth) - panelRight.offsetWidth - CENTER_MIN_WIDTH);
    // 창을 줄였을 때 이미 넓혀 둔 오른쪽 칸이 가운데 칸을 짓누르면 줄인다.
    window.addEventListener("resize", () => { const max = rightWidthMax(); if (panelRight.offsetWidth > max + 1 && appRoot?.style.getPropertyValue("--panel-right-w")) appRoot.style.setProperty("--panel-right-w", max + "px"); });
  }
  if (resizeHandle && panelRight) {
    resizeHandle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startW = panelRight.offsetWidth;
      const displayScale = panelRight.getBoundingClientRect().width / startW;
      function onMove(e2) {
        // F101·F102(시안 29): 가장 좁게 212, 가장 넓게 480 — 다만 위 막대 가운데 칸이 380px 밑으로 줄지 않게 창·왼쪽 칸에 맞춰 묶는다.
        const newW = Math.min(rightWidthMax(), Math.max(RIGHT_PANEL_MIN, startW + (startX - e2.clientX) / displayScale));
        panelRight.closest(".app").style.setProperty("--panel-right-w", newW + "px");
      }
      function onUp() {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      }
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  /* ---- Section builders (js/inspector/section-*.js). Every handle is
   * destructured into a local const with its ORIGINAL identifier name so
   * setStyleControlsDisabled() and populate() below stay verbatim. ---- */
  const {
    sec1, strokeCP, widthRange, widthNum,
    arrowRow, arrowBtn, ARROW_ICONS, MIDDLE_LEFT_ICON, lengthIcon, ARROW_CYCLE, ARROW_LABELS,
    lineModeRow, lineModeBtnEls,
    dimensionLabelRow, dimensionLabelInp, dimensionLabelTypeRow, dimensionLabelSizeRow,
    waveLengthRow, waveAmpRow, waveTailRow,
    lineLabelRow, lineLabelInp, leaderLabelRow, leaderLabelBtn, lineLabelTypeRow, lineLabelShowRow, lineLabelShowCb,
    syncLabelerTargetControls,
    lineLabelFlipRow, lineLabelSizeRow,
    dashRow, _dashBtnEls, partialDashBtn, dashSliders, dashLenSlider, dashGapSlider,
    partialControls, ratioRange, ratioNum, flipBtn,
    closeRow, closeCb, roundRow, roundCb, radiusRow, radiusInp,
    frontRow, frontSel, frontGapRow, frontGapInp, inlineRow, inlineInp, inlinePosRow, inlinePosRange,
    scatterRow, scatterCb,
    angleRow, angleInp, syncDashControls,
  } = buildLineSection(ctx);
  const dimensionInspector = buildDimensionInspector(state);
  const { groupDiv, groupBtnDiv } = buildGroupSection(ctx);
  const { secText, fontFamSel, fontSizeNum, textEditRow, textEditBtn, boldCb, italicCb, haloCb, vertCb, lsRange, lsNum, wsRange, wsNum } = buildTextSection(ctx);
  const { sec2, fnCb, fillCP, syncFillStyle, _fillStyleBtnEls } = buildFillSection(ctx);
  const {
    sec3, xF, yF, wF, hF, rotF, xyPair, whPair, lockAspectRow, lockAspectCb, trimRow,
    radF, saF, swF, arcPair,
    labelRow, labelInp, objectLabelTypeRow, arcLabelEditRow, arcLabelEditBtn,
    showLabelRow, showLabelCb, labelPosRow, labelPosSel, nodeSizeRow, nodeSizeInp,
    labelerLenRow, labelerLenInp, labelerAngleRow, labelerAngleInp,
    labelBgRow, labelHaloRow, syncLabelHalo,
    labelerLine2Row, syncLabelerLine2,
    boxLabel, boxLabelSizeRow,
    gapRow, gapInp, circuitHeightF, bodyScaleRow, bodyScaleInp,
    axisVarRow, axisVarBtns, axisLabelXRow, axisLabelYRow, axisLabelTypeRow, tickRow, tickInp,
    centerLineRow, centerLineSel, term1, term2, terminalLabelTypeRow,
    raSizeF, raAngleF, raDirRow, raDirSel,
    appLengthF, appAngleF, appThicknessF, appNeedleF,
    pulleyVariantRow, pulleyVariantSel, clampFlipRow, clampFlipCb, scaleTextRow, scaleTextInp,
  } = buildGeometrySection(ctx);
  const physicsMarks = buildPhysicsMarksInspector(state, {startAngle:saF.inp, sweepAngle:swF.inp});
  const { sec4, sec4Body, lockCb, lockRow, positionLockCb, lockAllRow } = buildProtectSection(ctx);
  const {
    imageSection, imgOpacityRow, imgOpacityRange, imgOpacityOut,
    imgAspectRow, imgAspectCb, imgLockRow, imgLockCb, imgExportNote,
    imgCutoutBlock, imgClearCutBtn, imgRemoveBtn,
  } = buildImageSection(ctx);
  const { secPend, pendCenterCb, pendSymCb, pendLenCb, pendLabelRow, pendLabelInp,
          pendBobRow, pendBobInp } = buildPendulumSection(ctx);
  const { secSpring, syncSpring } = buildSpringSection(ctx);
  const { secApparatus, syncApparatus } = buildApparatusSection(ctx);
  const { secLabApparatus, syncLabApparatus } = buildLabApparatusSection(ctx);
  const { secOpticalBench, syncOpticalBench } = buildOpticalBenchSection(ctx);
  const { secChargeField, syncChargeField } = buildChargeFieldSection(ctx);
  const { secFieldLines, syncFieldLines } = buildFieldLinesSection(ctx);
  const { secStandingWave, syncStandingWave } = buildStandingWaveSection(ctx);
  const { secCoord, syncCoordplane } = buildCoordplaneSection(ctx);
  const { secFunc, syncFuncgraph } = buildFuncgraphSection(ctx);
  const { abSection, refreshArtboard, applyArtboard } = buildArtboardSection(ctx);
  const syncFlightInspector = buildFlightInspector({state, root, panelRight, applyArtboard});
  const { layerDetails, renderLayerPanel } = buildLayersSection(ctx);
  const { bgSection, renderBgSection } = buildGlobalImageSection(ctx);
  const { secArrange, syncArrange } = buildArrangeSection(ctx);
  const { secMultiFont, syncMultiFont } = buildMultiFontSection(ctx);

  /* ---- Mount (replicates the original inline mounting: appendChild order
   * groupDiv → groupBtnDiv → sec1 → secText → sec2 → sec3 → sec4, then
   * imageSection inserted before sec3, then secPend; abSection + layerDetails
   * appended to the inspector root and bgSection pinned at its top). ---- */
  contentEl.appendChild(groupDiv);
  contentEl.appendChild(groupBtnDiv);
  contentEl.appendChild(sec1);
  contentEl.appendChild(dimensionInspector.el);
  contentEl.appendChild(physicsMarks.el);
  contentEl.appendChild(secText);
  contentEl.appendChild(sec2);
  contentEl.appendChild(secMultiFont); // 여러 개 골랐을 때 글꼴(글꼴·크기)
  contentEl.appendChild(sec3);
  contentEl.appendChild(sec4);
  contentEl.insertBefore(imageSection, sec3);
  contentEl.appendChild(secPend);
  contentEl.insertBefore(secSpring,sec1);
  contentEl.appendChild(secApparatus);
  contentEl.appendChild(secOpticalBench);
  contentEl.appendChild(secLabApparatus);
  contentEl.appendChild(secChargeField);
  contentEl.appendChild(secFieldLines);
  contentEl.appendChild(secStandingWave);
  contentEl.appendChild(secCoord);
  contentEl.appendChild(secFunc);
  const labelReviewNotice = document.createElement('p');
  labelReviewNotice.dataset.aiLabelReviewDraftNotice = '';
  labelReviewNotice.textContent = '검토용 결과 · 자동 검수 미통과. 라벨을 클릭해 수정하고 위치와 연결 대상을 확인하세요.';
  labelReviewNotice.style.cssText = 'font-size:12px;line-height:1.5;color:var(--text-secondary);padding:8px;border:1px solid var(--border);border-radius:6px;';
  labelReviewNotice.hidden = true;
  contentEl.prepend(labelReviewNotice);
  if (root) root.appendChild(abSection);
  if (root) root.appendChild(layerDetails);
  if (root) root.insertBefore(bgSection, root.firstChild);
  // 정렬(맞춤·간격)은 머리줄 바로 아래 — 「이미지 관리」보다 위(1.7.3 대조 검수, 승인 시안 속성칸두모드).
  if (root) root.insertBefore(secArrange, root.firstChild);
  else contentEl.prepend(secArrange);
  // 묶기 단추는 여러 개 골랐을 때만 보이므로 「오브젝트 보호」 칸 안(잠그기·풀기 아래)에 둔다(시안 속성칸두모드).
  sec4Body.appendChild(groupBtnDiv);
  const inspectorMode = initInspectorMode();

  function setStyleControlsDisabled(disabled, fillNone = false, locked = false) {
    strokeCP.setDisabled(disabled);
    widthRange.disabled = disabled;
    widthNum.disabled = disabled;
    [
      arrowBtn,
      partialDashBtn,
      flipBtn,
      ...Object.values(lineModeBtnEls),
      ..._dashBtnEls,
      ...Object.values(_fillStyleBtnEls),
    ].forEach((btn) => setButtonDisabled(btn, disabled));
    dashLenSlider.range.disabled = disabled;
    dashLenSlider.num.disabled = disabled;
    dashGapSlider.range.disabled = disabled;
    dashGapSlider.num.disabled = disabled;
    ratioRange.disabled = disabled;
    ratioNum.disabled = disabled;
    fillCP.setDisabled(disabled || fillNone);
    fnCb.disabled = disabled;
    fontFamSel.disabled = disabled;
    fontSizeNum.disabled = disabled;
    boldCb.disabled = disabled;
    italicCb.disabled = disabled;
    haloCb.disabled = disabled;
    vertCb.disabled = disabled;
    lsRange.disabled = disabled;
    lsNum.disabled = disabled;
    wsRange.disabled = disabled;
    wsNum.disabled = disabled;
    centerLineSel.disabled = disabled || locked;
  }

  /* 1.7.3 대조 검수(12-03): 여러 개·묶음을 골랐을 때 선 칸은 선 색·진하기·굵기만.
   * 하나를 골랐을 때만 정하는 줄(화살표 종류·라벨·파장·진폭·직선부·전선 기호…)이 앞 상태 그대로 따라 나오던 것.
   * 여기서 숨긴 줄은 다음 populate 첫머리에 되돌려, 하나 고른 갈래가 늘 하던 대로 정하게 둔다. */
  const sec1Body = sec1.querySelector(".insp-body");
  const sec1Keep = new Set([strokeCP.el, widthRange.closest(".insp-row")]);
  function restoreSec1Extras() {
    for (const el of sec1Body?.querySelectorAll(":scope > [data-multi-hidden]") || []) {
      el.style.display = el.dataset.multiHidden === "-" ? "" : el.dataset.multiHidden;
      delete el.dataset.multiHidden;
    }
  }
  function hideSec1Extras() {
    for (const el of sec1Body?.children || []) {
      if (sec1Keep.has(el) || "multiHidden" in el.dataset) continue;
      el.dataset.multiHidden = el.style.display || "-";
      el.style.display = "none";
    }
  }

  /* ---- Subscribe: populate controls on every state change ---- */
  function populate(s, change) {
    if (change === "native-text-input" && s.draftText?.nativeEditor) return;
    restoreSec1Extras();
    renderBgSection(s);
    renderLayerPanel(s);
    const ids = s.selectedIds || [];
    physicsMarks.sync(ids.length === 1 ? s.objects.find(o => o.id === ids[0]) : null);
    dimensionInspector.sync(ids.length === 1 ? s.objects.find(o => o.id === ids[0]) : null);
    syncLabelerTargetControls(ids.length === 1 ? s.objects.find(o => o.id === ids[0]) : null);
    const selectedObjects = ids.map((id) => s.objects.find((o) => o.id === id)).filter(Boolean);
    sec3.classList.toggle("insp-is-group", selectedObjects.length > 1 && !!selectedObjects[0].groupId
      && selectedObjects.every(o => o.groupId === selectedObjects[0].groupId));
    labelReviewNotice.hidden = !selectedObjects.some(object => object.aiReviewDraft === true
      || s.objects.some(parent => parent.id === object.aiParentImageId && parent.aiReviewDraft === true));
    const liteObject = selectedObjects.length === 1 ? selectedObjects[0] : null;
    document.documentElement.dataset.liteInspector = liteObject
      ? (["line", "polyline", "labeler"].includes(liteObject.type) ? "line"
        : liteObject.type === "text" ? "text"
        : liteObject.type === "apparatus" && liteObject.kind === "optical_bench" ? "optical-bench" : isLabApparatus(liteObject) ? "lab-apparatus" : "none")
      : "empty";
    syncFlightInspector(s.imageEditSession || s.targetedId ? null : liteObject);
    syncArrange(s.imageEditSession || s.targetedId ? [] : selectedObjects);
    syncMultiFont([]); // 묶지 않은 여러 개 선택에서만 아래에서 다시 보인다
    inspectorMode.setTitle(s.imageEditSession ? "이미지 편집" : headTitle(selectedObjects, {
      grouped: selectedObjects.length > 1 && !!selectedObjects[0].groupId
        && selectedObjects.every((o) => o.groupId === selectedObjects[0].groupId),
    }));
    lockRow.style.display = "";
    lockAllRow.style.display = "none";
    lockCb.indeterminate = false;
    positionLockCb.indeterminate = false;
    fnCb.indeterminate = false;

    if (s.imageEditSession) {
      emptyEl.style.display = "none";
      contentEl.style.display = "";
      abSection.style.display = "none";
      groupDiv.style.display = "none";
      sec1.style.display = "none";
      sec2.style.display = "none";
      sec3.style.display = "none";
      sec4.style.display = "none";
      secText.style.display = "none";
      imageSection.style.display = "none";
      imageSection.open = true;
      imgOpacityRow.style.display = "none";
      imgAspectRow.style.display = "";
      imgAspectCb.checked = s.imageEditSession.aspectLocked !== false;
      imgLockRow.style.display = "none";
      imgExportNote.style.display = "none";
      imgCutoutBlock.style.display = "";
      imgClearCutBtn.style.display = (s.imageEditSession.cutouts || []).length ? "" : "none";
      queueMicrotask(() => { imgRemoveBtn.textContent = "이미지 삭제"; });
      imgRemoveBtn.textContent = "이미지 편집 취소";
      return;
    }

    if (ids.length === 0) {
      emptyEl.style.display = "";
      contentEl.style.display = "none";
      abSection.style.display = "";   // 아트보드 section lives in the empty state
      refreshArtboard(s);
      return;
    }

    emptyEl.style.display = "none";
    contentEl.style.display = "";
    abSection.style.display = "none"; // hidden whenever something is selected
    groupBtnDiv.style.display = "none"; // shown only for an ungrouped multi-selection
    secText.style.display = "none"; // shown only for a single text object (set below)
    textEditRow.style.display = "none";
    leaderLabelRow.style.display = "none";
    imageSection.style.display = "none";
    secPend.style.display = "none"; // shown only for a single pendulum (set below)
    secSpring.style.display = "none"; // 용수철 하나를 골랐을 때만
    secApparatus.style.display = "none"; // 기구 하나를 골랐을 때만(갈래에 옵션이 있는 것만)
    secOpticalBench.style.display = "none";
    secLabApparatus.style.display = "none";
    secChargeField.style.display = "none";   // 전기력선 하나를 골랐을 때만
    secFieldLines.style.display = "none";    // 자기력선 하나를 골랐을 때만
    secStandingWave.style.display = "none";  // 정상파 하나를 골랐을 때만
    secCoord.style.display = "none"; // shown only for a single coordplane (set below)
    secFunc.style.display = "none"; // shown only for a single funcgraph (set below)
    // Group-3 upright-label rows: shown only for a single rect/ellipse (box) or
    // line (set in the single-selection branch); hidden in every other case.
    boxLabel.setVisible(false);
    boxLabelSizeRow.row.style.display = "none";
    lineLabelRow.style.display = "none";
    lineLabelTypeRow.row.style.display = "none";
    lineLabelShowRow.style.display = "none";
    lineLabelFlipRow.style.display = "none";
    lineLabelSizeRow.row.style.display = "none";
    dimensionLabelTypeRow.row.style.display = "none";
    dimensionLabelSizeRow.row.style.display = "none";
    objectLabelTypeRow.row.style.display = "none";
    axisLabelTypeRow.row.style.display = "none";
    terminalLabelTypeRow.row.style.display = "none";
    lockAspectRow.style.display = "none";
    trimRow.style.display = "none";

    // Targeted state: only show ungroup button, hide everything else
    if (s.targetedId) {
      groupDiv.style.display = "";
      sec1.style.display = "none";
      sec2.style.display = "none";
      sec3.style.display = "none";
      sec4.style.display = "none";
      arrowRow.style.display = "none";
      dashRow.style.display = "none";
      dashSliders.style.display = "none";
      partialControls.style.display = "none";
      closeRow.style.display = "none";
      roundRow.style.display = "none";
      radiusRow.style.display = "none";
      angleRow.style.display = "none";
      return;
    }

    // Whether every selected object is a line-family type (line/polyline/curve).
    const allLineFamily = ids.length > 0 && ids.every((id) => {
      const o = s.objects.find((o) => o.id === id);
      return o && LINE_TYPES.includes(o.type);
    });

    // Determine if all selected objects share the same groupId
    const firstObj = s.objects.find((o) => o.id === ids[0]);
    const allInGroup = !!(firstObj?.groupId) && ids.every(id => {
      const o = s.objects.find((o) => o.id === id);
      return o && o.groupId === firstObj.groupId;
    });

    // Group selected: show stroke/fill + ungroup button, hide 크기·위치 and 보호
    if (allInGroup) {
      groupDiv.style.display = "";
      sec1.style.display = "";
      sec2.style.display = allLineFamily ? "none" : ""; // no fill for line family
      sec3.style.display = ""; // group: show combined bbox center + shared rotation
      sec4.style.display = "none";
      arrowRow.style.display = "none";
      dashRow.style.display = "none";
      dashSliders.style.display = "none";
      partialControls.style.display = "none";
      closeRow.style.display = "none";
      roundRow.style.display = "none";
      radiusRow.style.display = "none";
      angleRow.style.display = "none";
      hideSec1Extras();
      // A group always uses the box rows (W/H + rotation); never the arc rows,
      // even if the prior single selection was an anglearc.
      whPair.style.display  = "grid";
      rotF.el.style.display = "";
      radF.el.style.display = "none";
      arcPair.style.display = "none";
      // Per-object symbol rows never apply to a group; keep them hidden.
      labelRow.style.display = "none";
      showLabelRow.style.display = "none";
      gapRow.style.display = "none";
      term1.el.style.display = "none";
      term2.el.style.display = "none";
      axisVarRow.style.display = "none";
      axisLabelXRow.row.style.display = "none";
      axisLabelYRow.row.style.display = "none";
      tickRow.style.display = "none";
      raSizeF.el.style.display = "none";
      raAngleF.el.style.display = "none";
      raDirRow.style.display = "none";
      appLengthF.el.style.display = "none";
      appAngleF.el.style.display = "none";
      appThicknessF.el.style.display = "none";
      appNeedleF.el.style.display = "none";
      pulleyVariantRow.style.display = "none";
      clampFlipRow.style.display = "none";
      scaleTextRow.style.display = "none";

      const groupHasLocked = ids.some((id) => s.objects.find((o) => o.id === id)?.locked);
      const groupHasPositionLocked = ids.some((id) => s.objects.find((o) => o.id === id)?.positionLocked);
      const groupStyleDisabled = false; // style mode removed — never disabled by mode
      xF.inp.disabled = groupHasLocked || groupHasPositionLocked;
      yF.inp.disabled = groupHasLocked || groupHasPositionLocked;
      wF.inp.disabled = groupHasLocked;
      hF.inp.disabled = groupHasLocked;
      rotF.inp.disabled = groupHasLocked;

      if (isColorDragging()) return;

      const firstStyleObj = resolveObjectStyle(firstObj);
      strokeCP.setValue(firstStyleObj.strokeLevel ?? 0);
      const _sw = firstStyleObj.strokeWidth ?? 0.2;
      widthRange.value = _sw;
      widthNum.value =_sw.toFixed(1);

      const _fn = !!(firstStyleObj.fillNone);
      fnCb.checked = _fn;
      fillCP.setValue(firstStyleObj.fillLevel ?? 255);
      syncFillStyle(firstStyleObj);
      setStyleControlsDisabled(groupStyleDisabled, _fn, groupHasLocked);

      // Section 3 — combined bbox center (X/Y), combined size (W/H), shared rotation.
      const geometry = groupGeometry(selectedObjects, document.getElementById('canvas'));
      if (geometry) {
        xF.inp.value = (geometry.x + geometry.w / 2).toFixed(2);
        yF.inp.value = (-(geometry.y + geometry.h / 2)).toFixed(2);
        wF.inp.value = geometry.w.toFixed(2);
        hF.inp.value = geometry.h.toFixed(2);
        rotF.inp.value = geometry.rotation.toFixed(1);
      }
      return;
    }

    groupDiv.style.display = "none";

    if (ids.length > 1) {
      // Multi-selection (no shared group): stroke/fill sections + 묶기 button
      groupBtnDiv.style.display = ""; // ids>1 && !allInGroup (allInGroup returned above)
      sec1.style.display = "";
      sec2.style.display = allLineFamily ? "none" : ""; // no fill for line family
      sec3.style.display = "none";
      sec4.style.display = ""; // 여러 개도 한꺼번에 잠그기·풀기
      arrowRow.style.display = "none";
      dashRow.style.display = "none";
      dashSliders.style.display = "none";
      partialControls.style.display = "none";
      closeRow.style.display = "none";
      roundRow.style.display = "none";
      radiusRow.style.display = "none";
      angleRow.style.display = "none";
      hideSec1Extras();
      syncMultiFont(selectedObjects);

      // 보호: 여러 개면 「모두 잠그기 · 풀기」 단추(시안 속성칸두모드). 위치 고정은 섞이면 반쯤 표시.
      const lockAll = sameValue(selectedObjects, (o) => !!o.locked);
      lockRow.style.display = "none";
      lockAllRow.style.display = "";
      const posAll = sameValue(selectedObjects, (o) => !!o.positionLocked);
      positionLockCb.checked = posAll === true;
      positionLockCb.indeterminate = posAll === MIXED;
      positionLockCb.disabled = lockAll === true;

      if (isColorDragging()) return;

      if (!firstObj) return;

      // 값이 서로 다르면 「–」(첫 번째 것의 값을 보여 모두 같다고 오해하지 않게).
      // 비교 대상은 그 값을 실제로 받는 종류만 — 선은 선이 있는 것, 면은 면이 있는 것.
      const multiStyleDisabled = false; // style mode removed — never disabled by mode
      const styled = selectedObjects.map((o) => resolveObjectStyle(o));
      const strokeObjs = styled.filter((o) => multiApplies({ ...o, locked: false }, "stroke", ids));
      const fillObjs = styled.filter((o) => multiApplies({ ...o, locked: false }, "fill", ids));
      const firstStyleObj = fillObjs[0] || strokeObjs[0] || resolveObjectStyle(firstObj);
      const strokeLv = sameValue(strokeObjs, (o) => o.strokeLevel ?? 0);
      if (strokeLv === MIXED) strokeCP.setMixed(); else strokeCP.setValue(strokeLv);
      const sw = sameValue(strokeObjs, (o) => o.strokeWidth ?? 0.2);
      widthNum.placeholder = MIXED_MARK;
      if (sw === MIXED) {
        widthRange.value = strokeObjs[0]?.strokeWidth ?? 0.2;
        if (document.activeElement !== widthNum) widthNum.value = "";
      } else {
        widthRange.value = sw;
        widthNum.value = sw.toFixed(1);
      }

      const fnAll = sameValue(fillObjs, (o) => !!o.fillNone);
      const fn = fnAll === true;
      fnCb.checked = fn;
      fnCb.indeterminate = fnAll === MIXED;
      const fillLv = sameValue(fillObjs, (o) => o.fillLevel ?? 255);
      if (fillLv === MIXED) fillCP.setMixed(); else fillCP.setValue(fillLv);
      syncFillStyle(firstStyleObj);
      setStyleControlsDisabled(multiStyleDisabled, fn, false);
      return;
    }

    // Single selection: full controls
    const obj = s.objects.find((o) => o.id === ids[0]);
    if (!obj) {
      emptyEl.style.display = "";
      contentEl.style.display = "none";
      return;
    }

    if (isColorDragging()) return; // skip during color picker drag to avoid handle jump

    const styleObj = resolveObjectStyle(obj);
    const styleDisabled = false; // style mode removed — never disabled by mode
    // Formula shares the text font controls (family + size apply to its glyphs).
    const isText = obj.type === "text" || obj.type === "formula";
    // Images have neither stroke/fill nor a 글꼴 section; they get their own 이미지
    // section (opacity/비율 고정/잠금/제거) instead.
    const isImage = obj.type === "image";
    // Text/image have no stroke/fill controls; text gets 글꼴.
    sec1.style.display = (isText || isImage || isDimensionV2(obj)) ? "none" : "";
    secText.style.display = isText ? "" : "none";
    // 이미지 조작은 상단 '이미지 관리'(global) 패널로 일원화(요구) — 일반 선택에서는 이 별도
    // '이미지' 섹션을 숨긴다. 오려내기 등 편집 세션 UI는 위쪽 imageEditSession 분기에서만
    // 이 섹션을 쓰므로 그대로 둔다(여긴 일반 선택 분기라 영향 없음).
    imageSection.style.display = "none";
    if (isText) {
      textEditRow.style.display = "";
      fontFamSel.value = styleObj.fontFamily || DEFAULT_TEXT_FONT;
      boldCb.checked = (styleObj.fontWeight || "normal") === "bold";
      italicCb.checked = styleObj.italic === true;
      haloCb.checked = styleObj.halo !== false;   // 부재 = 켜짐
      // 세로쓰기는 text 전용(수식은 세로로 쌓을 물건이 아니다) — 부재 = 가로쓰기.
      // 잠금에 따른 disabled 는 setStyleControlsDisabled()가 따로 걸어 준다.
      vertCb.checked = styleObj.textOrient === "vertical";
      vertCb.disabled = styleObj.type !== "text";
      if (document.activeElement !== fontSizeNum) {
        // Stored fontSize is world-unit mm; the field shows points.
        fontSizeNum.value = Math.round(mmToPt(styleObj.fontSize ?? 0) * 10) / 10;
      }
      // 자간(em). 편집 중인 칸은 건드리지 않는다 — 타이핑 도중 값이 튀지 않게.
      const lsVal = Number.isFinite(Number(styleObj.letterSpacing)) ? Number(styleObj.letterSpacing) : 0;
      if (document.activeElement !== lsRange) lsRange.value = String(lsVal);
      if (document.activeElement !== lsNum) lsNum.value = String(lsVal);
      // 장평: 저장은 배율, 표시는 %
      const wsPct = Math.round((Number.isFinite(Number(obj.widthScale)) && Number(obj.widthScale) > 0
        ? Number(obj.widthScale) : 1) * 100);
      if (document.activeElement !== wsRange) wsRange.value = String(wsPct);
      if (document.activeElement !== wsNum) wsNum.value = String(wsPct);
    }
    const isLineFamily = LINE_TYPES.includes(obj.type);

    // 채우기 섹션 표시 규칙: rect/ellipse/triangle + 닫힌 polyline + 닫힌 curve만 노출.
    const isClosedPoly  = obj.type === "polyline" && obj.closed === true;
    const isClosedCurve = obj.type === "curve"    && obj.closed === true;
    const showFill = SHAPE_TYPES.includes(obj.type) || isClosedPoly || isClosedCurve;
    sec2.style.display = showFill ? "" : "none";

    // 닫기 토글: polyline 또는 curve 선택 시 노출(열림/닫힘 모두).
    const isPolyline = obj.type === "polyline";
    const isCurve    = obj.type === "curve";
    const showClose  = isPolyline || isCurve;
    closeRow.style.display = showClose ? "" : "none";
    if (showClose) closeCb.checked = obj.closed === true;

    /* 곡선 전용 옵션(전선 기호·등치선 값 라벨) — 곡선일 때만 보인다.
     * 두 기능 모두 렌더가 곡선 경로를 따라 계산하므로, 꼭짓점을 끌어 모양을
     * 바꾸면 기호와 값 라벨이 그대로 따라온다. */
    frontRow.style.display = isCurve ? "" : "none";
    frontGapRow.style.display = isCurve && obj.frontKind ? "" : "none";
    inlineRow.style.display = isCurve ? "" : "none";
    inlinePosRow.style.display = isCurve && obj.inlineLabel ? "" : "none";
    if (isCurve) {
      frontSel.value = obj.frontKind || "";
      if (document.activeElement !== frontGapInp) frontGapInp.value = obj.frontGap ?? 7;
      if (document.activeElement !== inlineInp) inlineInp.value = obj.inlineLabel ?? "";
      inlinePosRange.value = Number.isFinite(obj.inlineLabelT) ? obj.inlineLabelT : 0.5;
    }

    // 산점(점만 표시): 폴리라인일 때만.
    scatterRow.style.display = isPolyline ? "" : "none";
    if (isPolyline) scatterCb.checked = obj.markerOnly === true;

    // 경사면처리 + 곡률 반경: single polyline only (open or closed).
    roundRow.style.display = isPolyline ? "" : "none";
    radiusRow.style.display = isPolyline ? "" : "none";
    if (isPolyline) {
      const isRounded = obj.rounded === true;
      roundCb.checked = isRounded;
      radiusInp.disabled = !isRounded;
      radiusRow.style.opacity = isRounded ? "" : "0.5";
      if (document.activeElement !== radiusInp) radiusInp.value = obj.cornerRadius ?? 10;
    }

    // 각도: straight line only. Skip while the field is focused so typing isn't clobbered.
    const isStraightLine = obj.type === "line";
    angleRow.style.display = isStraightLine ? "" : "none";
    if (isStraightLine && document.activeElement !== angleInp) {
      const ang = Math.atan2(obj.p2.y - obj.p1.y, obj.p2.x - obj.p1.x) * 180 / Math.PI;
      angleInp.value = ang.toFixed(1);
    }

    lineModeRow.style.display = isStraightLine ? "" : "none";
    let lineMode = obj.lineMode ?? obj.lineStyle
      ?? (obj.arrowHead === "center" ? "middleArrow" : (obj.arrowHead ?? "none") === "none" ? "solid" : "arrow");
    if (lineMode === "dimensionArrow") lineMode = "lengthArrow";
    if (!lineModeBtnEls[lineMode]) lineMode = "solid";
    Object.entries(lineModeBtnEls).forEach(([value, btn]) => {
      const active = value === lineMode;
      btn.style.background = active ? "#4a9eff" : "#1e1f22";
      btn.style.borderColor = active ? "#4a9eff" : "#3a3c41";
    });
    const arrowIcon = ({ right: ARROW_ICONS.end, left: ARROW_ICONS.start, both: ARROW_ICONS.both })[obj.arrowVariant]
      || ({ end: ARROW_ICONS.end, start: ARROW_ICONS.start, both: ARROW_ICONS.both })[obj.arrowHead]
      || ARROW_ICONS.end;
    lineModeBtnEls.arrow.innerHTML = `<svg width="40" height="24" viewBox="0 0 40 24">${arrowIcon}</svg>`;
    lineModeBtnEls.middleArrow.innerHTML = `<svg width="40" height="24" viewBox="0 0 40 24">${obj.arrowVariant === "left" ? MIDDLE_LEFT_ICON : ARROW_ICONS.center}</svg>`;
    lineModeBtnEls.lengthArrow.innerHTML = `<svg width="40" height="24" viewBox="0 0 40 24">${lengthIcon(obj.dimensionVariant || "basic")}</svg>`;
    // 물결 화살표 전용 칸(파장·진폭)
    const showWavy = isStraightLine && lineMode === "wavyArrow";
    waveLengthRow.row.style.display = showWavy ? "" : "none";
    waveAmpRow.row.style.display = showWavy ? "" : "none";
    waveTailRow.row.style.display = showWavy ? "" : "none";
    if (showWavy) {
      if (document.activeElement !== waveLengthRow.inp) waveLengthRow.inp.value = obj.waveLength ?? waveLengthRow.fallback;
      if (document.activeElement !== waveAmpRow.inp) waveAmpRow.inp.value = obj.waveAmp ?? waveAmpRow.fallback;
      if (document.activeElement !== waveTailRow.inp) waveTailRow.inp.value = obj.tailRatio ?? waveTailRow.fallback;
    }

    // 축척 막대도 같은 dimensionLabel 필드를 쓴다(라벨 내용·글꼴·크기 행을 공유).
    const showDimLabel = isStraightLine && (lineMode === "lengthArrow" || lineMode === "scaleBar");
    dimensionLabelRow.style.display = showDimLabel ? "" : "none";
    dimensionLabelTypeRow.row.style.display = showDimLabel ? "" : "none";
    dimensionLabelSizeRow.row.style.display = showDimLabel ? "" : "none";
    if (document.activeElement !== dimensionLabelInp) dimensionLabelInp.value = obj.dimensionLabel ?? "d";
    if (showDimLabel) {
      dimensionLabelTypeRow.sync(obj);
      if (document.activeElement !== dimensionLabelSizeRow.num) {
        // 미설정 시 render/shapes.js와 동일한 선-두께 기반 자동 크기를 표시.
        const autoMm = Math.max(2.5, (obj.strokeWidth ?? 0.2) * 8);
        dimensionLabelSizeRow.num.value = Math.round(mmToPt(obj.dimensionLabelSize || autoMm));
      }
    }

    // Group-3 straight-line upright label: text + on/off toggle + 반전 + 크기.
    // Hidden entirely in length-display (lengthArrow) mode — the dimension label
    // along the line is shown instead, so the external label is redundant (task 3).
    const showLineLabel = isStraightLine && lineMode !== "lengthArrow";
    lineLabelRow.style.display = showLineLabel ? "" : "none";
    lineLabelTypeRow.row.style.display = showLineLabel ? "" : "none";
    lineLabelShowRow.style.display = showLineLabel ? "" : "none";
    lineLabelFlipRow.style.display = showLineLabel ? "" : "none";
    lineLabelSizeRow.row.style.display = showLineLabel ? "" : "none";
    if (showLineLabel) {
      if (document.activeElement !== lineLabelInp) lineLabelInp.value = obj.label ?? "";
      lineLabelTypeRow.sync(obj);
      lineLabelShowCb.checked = obj.labelShow === true;
      if (document.activeElement !== lineLabelSizeRow.num) {
        lineLabelSizeRow.num.value = Math.round(mmToPt(obj.labelSize || DEFAULT_TEXT_SIZE_MM));
      }
    }

    // Arrow head: open line + open polyline (closed polyline = filled shape, no arrow).
    const showArrow = (obj.type === "polyline" && !isClosedPoly)
      || (document.documentElement.dataset.mode === "lite" && obj.type === "line");
    arrowRow.style.display = showArrow ? "" : "none";
    if (showArrow) {
      const ah = obj.arrowHead ?? "none";
      const displayArrow = ARROW_CYCLE.includes(ah) ? ah : "none";
      arrowBtn.title = ARROW_LABELS[displayArrow];
      arrowBtn.setAttribute("aria-label", `화살표 방향: ${ARROW_LABELS[displayArrow]}`);
      arrowBtn.innerHTML = `<svg width="40" height="24" viewBox="0 0 40 24">${ARROW_ICONS[displayArrow]}</svg>`;
    }
    leaderLabelRow.style.display = obj.type === "labeler" ? "" : "none";

    // Dash presets + sliders: lines and size-based shape outlines.
    const canDash = supportsDash(obj) || obj.type === "labeler";
    dashRow.style.display = canDash ? "" : "none";
    if (canDash) {
      syncDashControls(styleObj);
    } else {
      dashSliders.style.display = "none";
      partialControls.style.display = "none";
    }

    // Section 1
    strokeCP.setValue(styleObj.strokeLevel ?? 0);
    const sw = styleObj.strokeWidth ?? 0.2;
    widthRange.value = sw;
    // 입력 중인 필드를 populate()가 덮어쓰면 타이핑 값이 꼬인다 → 다른 숫자 입력과
    // 동일하게 활성 요소일 때는 값 재작성을 건너뛴다.
    if (document.activeElement !== widthNum) widthNum.value = sw.toFixed(1);

    // Section 2
    const fn = !!(styleObj.fillNone);
    fnCb.checked = fn;
    fillCP.setValue(styleObj.fillLevel ?? 255);
    syncFillStyle(styleObj);

    // Section 3 — shape types + axes (size-based: X/Y/W/H/rotation), plus the
    // anglearc (X/Y + radius/startAngle/sweepAngle in math convention, CCW +).
    // Optics is a branch-A box (X/Y/W/H/rotation), like rect + axes.
    const isOptics = obj.type === "optics";
    const isApparatus = obj.type === "apparatus";
    const appKind = isApparatus ? (obj.kind || "wire") : null;
    const isSvgAsset = obj.type === "svgAsset";
    const isGauge = obj.type === "gauge"; // 자·각도기: X/Y/W/H/회전(크기박스) 사용
    const isSolid3d = obj.type === "solid3d"; // 입체: X/Y/W/H/회전(크기박스) 사용
    const isShape = SHAPE_TYPES.includes(obj.type) || obj.type === "axes" || isOptics || isApparatus || isSvgAsset || isGauge || isSolid3d;
    const isArc = obj.type === "anglearc";
    const isRightAngle = obj.type === "rightangle";
    const isCircuit = obj.type === "circuit";
    const isLabeler = obj.type === "labeler";
    // Circuit element variants: capacitor adds 간격; diode swaps the single 라벨 for
    // two terminal labels. Everything else uses the single 라벨 row.
    const circElem = isCircuit ? obj.element : null;
    const isCap = circElem === "capacitor";
    const isDiode = circElem === "diode";
    const hasCircuitHeight = isCircuit && CIRCUIT_HEIGHT_ELEMENTS.has(circElem);
    const isAxes = obj.type === "axes";
    const axisVariant = isAxes ? (obj.axisVariant || "cross") : null;
    sec3.style.display = (isShape || isImage || isArc || isRightAngle || isCircuit || isLabeler) ? "" : "none";
    // Toggle which rows belong to this selection: arc swaps W/H + rotation for
    // radius + start/sweep angle; circuit (two terminals) hides the box rows.
    xyPair.style.display  = (isCircuit || isLabeler) ? "none" : "grid";
    whPair.style.display  = (isArc || isRightAngle || isCircuit || isLabeler) ? "none" : "grid";
    lockAspectRow.style.display = isSvgAsset ? "flex" : "none";
    // 여백 정리는 상자 + 그림을 함께 갖는 타입(이미지·SVG 자산)에만 뜻이 있다.
    trimRow.style.display = (isSvgAsset || isImage) ? "flex" : "none";
    rotF.el.style.display = (isArc || isRightAngle || isCircuit || isLabeler) ? "none" : "";
    radF.el.style.display = isArc ? "" : "none";
    arcPair.style.display = isArc ? "grid" : "none";
    raSizeF.el.style.display = isRightAngle ? "" : "none";
    raAngleF.el.style.display = isRightAngle ? "" : "none";
    raDirRow.style.display = isRightAngle ? "" : "none";
    appLengthF.el.style.display = isApparatus && appKind === "wire" ? "" : "none";
    appAngleF.el.style.display = isApparatus && appKind === "wire" ? "" : "none";
    appThicknessF.el.style.display = isApparatus && appKind === "wire" ? "" : "none";
    appNeedleF.el.style.display = isApparatus && appKind === "compass" ? "" : "none";
    pulleyVariantRow.style.display = isApparatus && appKind === "pulley" ? "" : "none";
    clampFlipRow.style.display = isApparatus && appKind === "clamp" ? "" : "none";
    scaleTextRow.style.display = isApparatus && appKind === "scale" ? "" : "none";
    // Single 라벨 row: arc, optics, and all circuits EXCEPT diode (which uses 단자1/2).
    const isNode = isOptics && obj.kind === "node";
    const showObjectLabel = isArc || isOptics || (isCircuit && !isDiode);
    labelRow.style.display = showObjectLabel ? "" : "none";
    objectLabelTypeRow.row.style.display = showObjectLabel ? "" : "none";
    // node uses a label-position dropdown instead of the show/hide toggle.
    showLabelRow.style.display = (isOptics && !isNode) ? "" : "none";
    labelPosRow.style.display = isNode ? "" : "none";
    // 표시점 지름 — 점일 때만. 입력 중에는 값을 덮어쓰지 않는다(커서가 튄다).
    nodeSizeRow.style.display = isNode ? "" : "none";
    if (isNode && document.activeElement !== nodeSizeInp) {
      const box = Math.min(obj.w ?? 0, obj.h ?? 0);
      nodeSizeInp.value = (Math.round(nodeDiameterFromBox(box) * 100) / 100).toString();
    }
    // 라벨 가림 옵션: 라벨을 가질 수 있는 타입에서만 보인다.
    const LABELLED = ["rect", "ellipse", "triangle", "line", "labeler", "pendulum", "spring",
      "optics", "circuit", "polyline", "curve"];
    const hasLabel = LABELLED.includes(obj.type);
    labelBgRow.style.display = hasLabel ? "" : "none";
    labelHaloRow.style.display = hasLabel ? "" : "none";
    if (hasLabel) syncLabelHalo(obj);

    labelerLenRow.style.display = isLabeler ? "" : "none";
    labelerLine2Row.style.display = isLabeler ? "" : "none";
    if (isLabeler) syncLabelerLine2();
    labelerAngleRow.style.display = isLabeler ? "" : "none";
    if (isLabeler) {
      if (document.activeElement !== labelerLenInp) {
        const len = Math.hypot(obj.p2.x - obj.p1.x, obj.p2.y - obj.p1.y);
        labelerLenInp.value = len.toFixed(2);
      }
      if (document.activeElement !== labelerAngleInp) {
        const ang = Math.atan2(obj.p2.y - obj.p1.y, obj.p2.x - obj.p1.x) * 180 / Math.PI;
        labelerAngleInp.value = ang.toFixed(1);
      }
    }
    arcLabelEditRow.style.display = isArc ? "" : "none";

    // 진자 section: pendulum-only display toggles + length label. The label input is
    // shown/enabled only while 길이표시 is on (mirrors the dimension-label pattern).
    const isSpring = obj.type === "spring";
    secSpring.style.display = isSpring ? "" : "none";
    // 기구 갈래별 옵션(슬릿 틈 개수·장치 상자 단자 …). 옵션이 없는 갈래는 sync가 숨긴다.
    if (obj.type === "apparatus") syncApparatus(obj);
    else secApparatus.style.display = "none";
    syncOpticalBench(obj);
    syncLabApparatus(obj);
    if (isSpring) syncSpring(obj);

    // 장(場)·정상파 section: 각 타입 하나를 골랐을 때만.
    const isChargeField = obj.type === "chargefield";
    secChargeField.style.display = isChargeField ? "" : "none";
    if (isChargeField) syncChargeField(obj);

    const isFieldLines = obj.type === "fieldlines";
    secFieldLines.style.display = isFieldLines ? "" : "none";
    if (isFieldLines) syncFieldLines(obj);

    const isStandingWave = obj.type === "standingwave";
    secStandingWave.style.display = isStandingWave ? "" : "none";
    if (isStandingWave) syncStandingWave(obj);

    const isPendulum = obj.type === "pendulum";
    secPend.style.display = isPendulum ? "" : "none";
    if (isPendulum) {
      pendCenterCb.cb.checked = obj.showCenterGhost !== false;
      pendSymCb.cb.checked = obj.showSymmetricGhost !== false;
      pendLenCb.cb.checked = obj.showLengthLabel !== false;
      const lenOn = obj.showLengthLabel !== false;
      pendLabelRow.style.display = lenOn ? "" : "none";
      if (document.activeElement !== pendLabelInp) pendLabelInp.value = obj.lengthLabel ?? "";
      // 추 반지름: 저장값이 있을 때만 채운다(빈 칸 = 자동 크기).
      if (document.activeElement !== pendBobInp) {
        pendBobInp.value = Number.isFinite(obj.bobRadius) ? String(obj.bobRadius) : "";
      }
      pendCenterCb.cb.disabled = !!obj.locked;
      pendSymCb.cb.disabled = !!obj.locked;
      pendLenCb.cb.disabled = !!obj.locked;
      pendLabelInp.disabled = !!obj.locked;
      pendBobInp.disabled = !!obj.locked;
    }

    // 좌표평면 section: range/grid/tick/number-label/axis-name/export options.
    const isCoordplane = obj.type === "coordplane";
    secCoord.style.display = isCoordplane ? "" : "none";
    if (isCoordplane) syncCoordplane(obj);

    // 함수 그래프 section: formula / domain / 곡선으로 변환.
    const isFuncgraph = obj.type === "funcgraph";
    secFunc.style.display = isFuncgraph ? "" : "none";
    if (isFuncgraph) syncFuncgraph(obj);

    // 상자 라벨: rect/ellipse만. 안쪽(가운데)·바깥(위/아래/왼/오른) 두 슬롯을 동시에 쓴다
    // (docs/BOX_LABEL_DUAL_SPEC.md).
    const isBoxLabelType = obj.type === "rect" || obj.type === "ellipse";
    boxLabel.setVisible(isBoxLabelType);
    boxLabelSizeRow.row.style.display = isBoxLabelType ? "" : "none";
    if (isBoxLabelType) {
      boxLabel.sync(obj);
      if (document.activeElement !== boxLabelSizeRow.num) {
        boxLabelSizeRow.num.value = Math.round(mmToPt(obj.labelSize || DEFAULT_TEXT_SIZE_MM));
      }
    }
    gapRow.style.display = isCap ? "" : "none";
    circuitHeightF.el.style.display = hasCircuitHeight ? "" : "none";
    bodyScaleRow.style.display = isCircuit ? "" : "none";
    if (isCircuit && document.activeElement !== bodyScaleInp) {
      bodyScaleInp.value = String(obj.bodyScale ?? 1);
    }
    term1.el.style.display = isDiode ? "" : "none";
    term2.el.style.display = isDiode ? "" : "none";
    terminalLabelTypeRow.row.style.display = isDiode ? "" : "none";
    // axes-only rows. single variant ignores labelY → hide that one row.
    axisVarRow.style.display = isAxes ? "" : "none";
    axisLabelXRow.row.style.display = isAxes ? "" : "none";
    axisLabelYRow.row.style.display = (isAxes && axisVariant !== "single") ? "" : "none";
    axisLabelTypeRow.row.style.display = isAxes ? "" : "none";
    tickRow.style.display = isAxes ? "" : "none";
    // lens-only center dashed-line row.
    const isLens = isOptics && (obj.kind === "convex_lens" || obj.kind === "concave_lens");
    centerLineRow.style.display = isLens ? "" : "none";
    if (isShape || isImage) {
      xF.inp.value   = (obj.x        ?? 0).toFixed(2);
      yF.inp.value   = (-(obj.y      ?? 0)).toFixed(2); // SVG Y down → math Y up
      wF.inp.value   = (obj.w        ?? 0).toFixed(2);
      hF.inp.value   = (obj.h        ?? 0).toFixed(2);
      rotF.inp.value = (obj.rotation ?? 0).toFixed(1);
    }
    if (isSvgAsset) lockAspectCb.checked = obj.lockAspect !== false;
    if (isArc) {
      xF.inp.value    = (obj.x          ?? 0).toFixed(2);
      yF.inp.value    = (-(obj.y        ?? 0)).toFixed(2); // SVG Y down → math Y up
      radF.inp.value  = (obj.radius     ?? 0).toFixed(2);
      saF.inp.value   = (obj.startAngle ?? 0).toFixed(1);
      swF.inp.value   = (obj.sweepAngle ?? 0).toFixed(1);
      labelInp.value  = obj.label ?? "";
    }
    if (isRightAngle) {
      xF.inp.value = (obj.x ?? 0).toFixed(2);
      yF.inp.value = (-(obj.y ?? 0)).toFixed(2);
      raSizeF.inp.value = (obj.size ?? 0).toFixed(2);
      raAngleF.inp.value = (obj.angle ?? 0).toFixed(1);
      raDirSel.value = String((obj.orientation ?? 1) >= 0 ? 1 : -1);
    }
    if (isApparatus) {
      if (appKind === "wire") {
        if (document.activeElement !== appLengthF.inp) appLengthF.inp.value = (obj.length ?? obj.w ?? 0).toFixed(2);
        if (document.activeElement !== appAngleF.inp) appAngleF.inp.value = (obj.angle ?? 0).toFixed(1);
        if (document.activeElement !== appThicknessF.inp) appThicknessF.inp.value = (obj.thickness ?? obj.gap ?? 1.8).toFixed(2);
      }
      if (appKind === "compass" && document.activeElement !== appNeedleF.inp) appNeedleF.inp.value = (obj.needleAngle ?? -90).toFixed(1);
      if (appKind === "pulley") pulleyVariantSel.value = obj.variant || "basic";
      if (appKind === "clamp") clampFlipCb.checked = !!obj.flipped;
      if (appKind === "scale" && document.activeElement !== scaleTextInp) scaleTextInp.value = obj.displayText ?? "0.99 N";
    }
    if ((isCircuit && !isDiode || isOptics) && document.activeElement !== labelInp) {
      labelInp.value  = obj.label ?? "";
    }
    if (showObjectLabel) objectLabelTypeRow.sync(obj);
    if (isOptics) showLabelCb.checked = !!obj.showLabel;
    if (isNode) labelPosSel.value = (obj.labelPos === "below") ? "below" : "above";
    if (isLens) centerLineSel.value = styleObj.centerLine || "none";
    if (isCap && document.activeElement !== gapInp) {
      gapInp.value = (obj.gap ?? 2).toFixed(1);
    }
    if (hasCircuitHeight && document.activeElement !== circuitHeightF.inp) {
      const defaultHeight = (circElem === "voltmeter" || circElem === "ammeter") ? 5.12 : 3.2;
      circuitHeightF.inp.value = String(obj.height ?? defaultHeight);
    }
    if (isDiode) {
      const tl = Array.isArray(obj.terminalLabels) ? obj.terminalLabels : ["", ""];
      if (document.activeElement !== term1.inp) term1.inp.value = tl[0] ?? "";
      if (document.activeElement !== term2.inp) term2.inp.value = tl[1] ?? "";
      terminalLabelTypeRow.sync(obj);
    }
    if (isAxes) {
      Object.entries(axisVarBtns).forEach(([id, btn]) => {
        const active = id === axisVariant;
        btn.style.background = active ? "#4a9eff" : "#1e1f22";
        btn.style.borderColor = active ? "#4a9eff" : "#3a3c41";
      });
      if (document.activeElement !== axisLabelXRow.inp) axisLabelXRow.inp.value = obj.labelX ?? "";
      if (document.activeElement !== axisLabelYRow.inp) axisLabelYRow.inp.value = obj.labelY ?? "";
      axisLabelTypeRow.sync(obj);
      if (document.activeElement !== tickInp) tickInp.value = (obj.tickSpacing ?? 5).toString();
    }

    // Section 4
    sec4.style.display = "";
    lockCb.checked = !!(obj.locked);
    positionLockCb.checked = !!(obj.positionLocked);
    positionLockCb.disabled = !!(obj.locked);
    xF.inp.disabled = !!(obj.locked || obj.positionLocked);
    yF.inp.disabled = !!(obj.locked || obj.positionLocked);
    wF.inp.disabled = !!obj.locked;
    hF.inp.disabled = !!obj.locked;
    lockAspectCb.disabled = !!obj.locked;
    rotF.inp.disabled = !!obj.locked;
    radF.inp.disabled = !!obj.locked;
    saF.inp.disabled = !!obj.locked;
    swF.inp.disabled = !!obj.locked;
    labelInp.disabled = !!obj.locked;
    arcLabelEditBtn.disabled = !!obj.locked;
    labelerLenInp.disabled = !!obj.locked;
    labelerAngleInp.disabled = !!obj.locked;
    showLabelCb.disabled = !!obj.locked;
    labelPosSel.disabled = !!obj.locked;
    // 상자 라벨 두 슬롯의 잠금은 boxLabel.sync가 함께 처리한다(꺼진 슬롯 비활성과 겹치므로).
    lineLabelInp.disabled = !!obj.locked;
    textEditBtn.disabled = !!obj.locked;
    leaderLabelBtn.disabled = !!obj.locked;
    lineLabelTypeRow.sel.disabled = !!obj.locked;
    lineLabelShowCb.disabled = !!obj.locked;
    dimensionLabelInp.disabled = !!obj.locked;
    dimensionLabelTypeRow.sel.disabled = !!obj.locked;
    objectLabelTypeRow.sel.disabled = !!obj.locked;
    terminalLabelTypeRow.sel.disabled = !!obj.locked;
    axisLabelTypeRow.sel.disabled = !!obj.locked;
    gapInp.disabled = !!obj.locked;
    circuitHeightF.inp.disabled = !!obj.locked;
    bodyScaleInp.disabled = !!obj.locked;
    term1.inp.disabled = !!obj.locked;
    term2.inp.disabled = !!obj.locked;
    axisLabelXRow.inp.disabled = !!obj.locked;
    axisLabelYRow.inp.disabled = !!obj.locked;
    tickInp.disabled = !!obj.locked;
    centerLineSel.disabled = !!obj.locked;
    raSizeF.inp.disabled = !!obj.locked;
    raAngleF.inp.disabled = !!obj.locked;
    raDirSel.disabled = !!obj.locked;
    appLengthF.inp.disabled = !!obj.locked;
    appAngleF.inp.disabled = !!obj.locked;
    appThicknessF.inp.disabled = !!obj.locked;
    appNeedleF.inp.disabled = !!obj.locked;
    pulleyVariantSel.disabled = !!obj.locked;
    clampFlipCb.disabled = !!obj.locked;
    scaleTextInp.disabled = !!obj.locked;
    Object.values(axisVarBtns).forEach((btn) => { btn.disabled = !!obj.locked; });
    if (isPhysicsVector(obj)) {
      for (const row of [arrowRow, angleRow, lineLabelRow, lineLabelTypeRow.row, lineLabelShowRow, lineLabelFlipRow, lineLabelSizeRow.row]) row.style.display = "none";
    }
    if (isArc) {
      for (const row of [labelRow, objectLabelTypeRow.row, arcLabelEditRow]) row.style.display = "none";
      saF.inp.disabled = swF.inp.disabled = !!(obj.locked || obj.positionLocked);
    }
    setStyleControlsDisabled(styleDisabled, fn, !!obj.locked);
  }

  state.subscribe(populate);
  window.addEventListener("5e:view-mode-change", () => populate(state.get()));
  populate(state.get());
}
