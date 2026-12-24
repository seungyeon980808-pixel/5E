import {createDocumentTransfer} from './rhwp-document-transfer.js?v=1.7.0-four-session-integration';
import { clipImageEdit } from './editable-label-clip.js?v=1.7.0-four-session-integration';
import {documentVersion,assertDocumentVersion,requireStructureEdit} from './rhwp-document.js?v=1.7.0-four-session-integration';
import { logo5eSvg } from './loading/logo5e.js';
import { withoutCanvasRecords } from './canvas-mutations.js?v=1.7.0-four-session-integration';
import { applyPictureFit, detectFitMode, nextFitMode, FIT_LABELS } from './rhwp-exam-picture-fit.js?v=1.7.0-four-session-integration';
import { initPaletteWorkspace } from './hwp-palette/ui.js?v=1.7.0-four-session-integration';
import { installExamModes } from './rhwp-exam-modes.js?v=1.7.0-four-session-integration';
import { parseFiveEProject } from './fivee-project.js?v=1.7.0-four-session-integration';
import { registerUnsavedCheck } from './unsaved-work.js?v=1.7.0-four-session-integration';
import { appSwitchHtml } from './app-switch.js?v=1.7.0-four-session-integration';
import { attachAppMenu, appSwitchKey } from './app-switch-menu.js?v=1.7.0-four-session-integration';
import {buildQuestionHtml,verifyNativeQuestion} from '../assets/exampool/sheet/handoff.js?v=1014-hwp-sheet';
import {openApprovedQuestion,insertApprovedQuestion,sameColumnGeometry} from '../assets/exampool/sheet/native-transfer.js?v=1014-compact-panel';
import {forHancom} from '../assets/exampool/sheet/hancom-file.js';

import { PictureSettings, ExamRegionSurface } from './rhwp-exam-picture-controls.js?v=1.7.0-four-session-integration';
import { validRegion, DEFAULT_PICTURE_LAYOUT } from './rhwp-exam-region.js?v=1.7.0-four-session-integration';
import { RhwpExamBridge } from './rhwp-exam-bridge.js?v=1.7.0-four-session-integration';
import { buildExamProject, parseExamProject, readExamDraft, writeExamDraft, listExamDrafts, EXAM_PROJECT_MAX_BYTES } from './rhwp-exam-project.js?v=1.7.0-four-session-integration';
import { embedEditablePng, readEditablePng, validateFigureRender, EDITABLE_PNG_MAX_BYTES } from './editable-png.js?v=1.7.0-four-session-integration';
import { normalizeExamFigure, forkExamFigure, validateExamLink, validateExamContext, renameExamFigure } from './rhwp-exam-links.js?v=1.7.0-four-session-integration';
import { createExamSourceTabs, createExamDraftChecker } from './rhwp-exam-source-tabs.js?v=1.7.0-four-session-integration';
import { fitViewToBounds } from './viewport.js?v=1.7.0-four-session-integration';
import { annotationsFor, getAnnotationPage, mergeAnnotationPatch, validateAnnotationPatch, convertTextLabelsToLabelers } from './rhwp-exam-annotations.js?v=1.7.0-four-session-integration';
import { nativeLabelCenter } from './ai-label-typography.js?v=1.7.0-four-session-integration';
import { ExamInlineEditor, chooseInlineCrop } from './rhwp-exam-inline-editor.js?v=1.7.0-four-session-integration';
// 11-04: 설치형도 한글 편집기를 앱 안에서 연다. 예전처럼 별도 「5E 시험지」 창으로 보내는 것은 window.__fiveEHwpSeparateWindow를 켤 때만.
const hwpInSeparateWindow = () => location.protocol === 'file:' && !!window.__fiveEHwpSeparateWindow;
import { getContentBounds } from './svg-export.js?v=1.7.0-four-session-integration';
import { registerTopMenu } from './top-menu.js?v=1.7.0-four-session-integration';
import { showConfirm, showExamDocumentChoice, showPrompt } from './ui-dialogs.js?v=1.7.0-four-session-integration';
import { consumeConfirmationPress } from './ui-confirm-key.js?v=1.7.0-four-session-integration';
import { syncAppLock } from './app-lock.js?v=1.7.0-four-session-integration';
import { installGapCaret } from './rhwp-exam-gap-caret.js?v=1.7.0-four-session-integration';
import { clipPhysicalSize } from './clip-physical-size.js?v=1.7.0-four-session-integration';
import { openQuickConvert } from './rhwp-exam-quick-convert.js?v=1.7.0-four-session-integration';
import { jsonClone } from './json-clone.js?v=1.7.0-four-session-integration';
import { recordFeature } from './feature-stats.js?v=1.8.1-feature-stats';
import { installExamChrome } from './rhwp-exam-chrome.js?v=1214-hwp-chrome';

const clone = value => JSON.parse(JSON.stringify(value));
// 자동 저장 단계 사이에 주 스레드를 한 번 돌려준다(입력·그리기가 저장 한 덩어리 뒤에 줄 서지 않게).
const yieldToMain = () => new Promise(resolve => setTimeout(resolve, 0));
// 자동 저장 내용 지문: 긴 글자열(그림 data URL 등)은 옮겨 적지 않고 참조로만 든다. 지문이 같으면 JSON 결과도 같다.
const contentFingerprint = value => {
  const sources = [];
  const json = JSON.stringify(value, (key, item) => typeof item === 'string' && item.length > 4096 ? (sources.push(item), ['$long', sources.length - 1]) : item);
  return {json, sources};
};
const sameContent = (a, b) => !!a && !!b && a.json === b.json && a.sources.length === b.sources.length && a.sources.every((source, index) => source === b.sources[index]);
// base64 → 바이트. Uint8Array.from(문자열, 함수)는 8MB에 0.5초쯤 걸려 for 루프로 푼다(약 18배 빠름).
const base64Bytes=value=>{const s=atob(value),out=new Uint8Array(s.length);for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i);return out;};
const UNTITLED = '제목 없음';
const safeName = name => (name.trim() || UNTITLED).replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
// 그림 바이트 지문: 길이 + 고르게 뽑은 4096개 바이트의 FNV 합(썸네일을 다시 만들지 정할 때만 씀).
const thumbPrint=bytes=>{const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes||[]),n=b.length,step=Math.max(1,Math.floor(n/4096));let h=2166136261;for(let i=0;i<n;i+=step)h=Math.imul(h^b[i],16777619);return `${n}:${h>>>0}`;};
const pictureKey=ref=>ref ? JSON.stringify([ref.sec,ref.ppi,ref.ci,(ref.cellPath || []).map(step=>[
  step.controlIndex ?? step.controlIdx,step.cellIndex ?? step.cellIdx,step.cellParaIndex ?? step.cellParaIdx,
]),ref.headerFooter || null]) : null;

export function initRhwpExamWorkspace(state, services) {
  const { serialize, applyLoaded, prepareLoadedProject, ensureEmbeddedFonts, rasterizeExportCanvas, insertPngPhys } = services;
  let bridge, opening, editing, pendingSource, placement, repairPromise, repairing = false, incomingRequest = 0, busy = false, initializing = true, stamp = 0, timer, restoredDraft, connectedAi;
  let resolveAi;
  const aiReady = new Promise(resolve => {resolveAi = resolve;});
  const tabs = createExamSourceTabs(state,{...services,getAiPanel:() => connectedAi});
  const drawingHasDraft = createExamDraftChecker(prepareLoadedProject);
  let latestWorkspace;
  let pendingDocumentInsertion = null;
  let inlineSession, inlineQueue = Promise.resolve(), inlineFailure;
  const inlineRecoveries=new Map();
  let projectId = crypto.randomUUID(), documentGeneration, restoringWorkspace=false, workspaceStamp=0;
  let figures = new Map(), savedToken = '', saveQueue = Promise.resolve();
  let composing = false, figureFrame = 0, maintenanceTimer, maintenancePending = false, structuralPending = false;
  // F023·F055: 5E_hwp를 한 번도 열거나 고치지 않았으면 그림 화면의 변경은 시험지 초안을 부르지 않는다.
  // lastExport는 한글 문서 판이 그대로일 때 HWPX를 다시 내보내지 않게, lastSavedContent는 내용이 그대로일 때 초안을 다시 쓰지 않게 한다.
  let hwpUsed = false, lastExport = null, lastSavedContent = null;
  const compositionActive = () => composing || !!bridge?.input?.isComposing;
  const panel = document.createElement('section');
  panel.id = 'rhwp-exam-workspace';
  panel.hidden = true;
  panel.setAttribute('aria-label', '시험지 작업 공간');
  panel.setAttribute('role', 'dialog');
  panel.innerHTML = `
    <div class="exam-topbar"><div class="exam-top-cell"><span class="exam-brand app-brand" title="5E_hwp · 조판"><b class="app-brand-mark">${logo5eSvg('')}</b><span class="app-brand-name">_hwp</span></span></div><div class="exam-heading"><nav class="app-switch" aria-label="5E 프로그램">${appSwitchHtml('hwp')}</nav>
      <span class="exam-top-sep" aria-hidden="true"></span><button type="button" class="exam-history" data-exam-action="undo" title="실행 취소 (⌘Z)" aria-label="실행 취소"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg></button><button type="button" class="exam-history" data-exam-action="redo" title="다시 실행 (⇧⌘Z)" aria-label="다시 실행"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/></svg></button><span class="exam-top-sep" aria-hidden="true"></span>
      <nav class="exam-actions" aria-label="시험지 작업">
        <div class="exam-menu">
          <button type="button" data-exam-menu="file" aria-haspopup="menu" aria-expanded="false" aria-controls="exam-file-menu">파일 <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"><path d="m6 8 4 4 4-4"/></svg></button>
          <div id="exam-file-menu" class="exam-menu-popup" role="menu" hidden>
            <button type="button" role="menuitem" data-exam-action="new">새 시험지</button>
            <button type="button" role="menuitem" data-exam-action="open-hwp">한글 파일 열기…</button>
            <button type="button" role="menuitem" data-exam-action="open-project">프로젝트 열기… (.5e)</button>
            <button type="button" role="menuitem" data-exam-action="open-exampool">ExamPool 시험지 열기…</button>
            <button type="button" role="menuitem" data-exam-action="open-png">그림 원본 열기</button>
            <div class="exam-menu-divider" role="separator"></div>
            <button type="button" role="menuitem" data-exam-action="save">프로젝트 저장 (.5e)</button>
            <button type="button" role="menuitem" data-exam-action="export-hwpx">한글 저장 (.hwpx)</button>
            <button type="button" role="menuitem" data-exam-action="export-hwp">한글 저장 (.hwp)</button>
            <button type="button" role="menuitem" data-exam-action="export-png">선택 그림 PNG 저장</button>
            <div class="exam-menu-divider" role="separator"></div>
            <button type="button" role="menuitem" data-exam-action="demo">연동 예시 열기</button>
            <button type="button" role="menuitem" data-exam-action="restore" hidden>자동 저장 이어서</button>
          </div>
        </div>

        <button type="button" class="structure-lock" data-exam-action="structure-lock" aria-pressed="false" title="구조 잠금 · 켜면 글만 고치고, 끄면 표·그림의 크기와 틀도 고칩니다"><svg class="lock-on" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg><svg class="lock-off" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.8-1"/></svg>구조 잠금</button>
        <!-- aria-label을 「닫기」 그대로 두면 escape-layers가 Esc마다 이 단추를 눌러 편집기 자체 취소(그림 크기 바꾸기 등)를 가로챈다 -->
        <button type="button" class="exam-close" data-exam-action="close" title="닫기 · 그림 편집기로 돌아가기 (Esc)" aria-label="5E_hwp 닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </nav></div></div>
    <div class="exam-body"><div id="exam-studio"><div class="exam-loading">시험지 편집기를 준비합니다…</div></div>
    <aside class="exam-figs-pane" aria-label="문서의 그림"><header class="exam-header">
      <div class="exam-placement" hidden><img alt="보낼 영역 미리보기"><div><strong>삽입할 위치를 선택하세요</strong><span data-placement-hint>본문이나 표 셀에서 위치를 클릭한 뒤 확인하세요.</span></div><button type="button" data-exam-action="cancel-placement">취소</button><button type="button" data-exam-action="confirm-placement" class="exam-primary" disabled>확인</button></div>
    </header>
    <h2 class="exam-figs-head">문서의 그림 <em data-figs-count></em></h2>
      <p class="exam-hint" hidden>더블클릭: 라벨 · 원본 편집: 전체 그림</p>
      <div id="exam-figures"></div>
      <p class="exam-figs-empty" hidden>그림을 끌어다 놓거나<br>한글 파일을 열면 여기에 모여요</p>
    <div class="exam-figs-actions"><button type="button" data-fb="picked" title="고른 그림 카드만 지정한 종류(그림/그래프)로 바로 변환 (⌥I)">고른 것만</button><button type="button" class="exam-figs-pri" data-fb="all" title="아직 바꾸지 않은 그림을 모두 지정한 종류로 바로 변환 (⌥B는 종류를 고르는 창)">✦ 모두 변환</button></div>
    <footer class="exam-footer"><span id="exam-status" role="status" aria-live="polite">준비 중</span></footer></aside></div>
    <input id="exam-hwp-file" type="file" accept=".hwp,.hwpx" hidden>
    <input id="exam-project-file" type="file" accept=".5e" hidden>
    <input id="exam-png-file" type="file" accept=".png" hidden>`;
  document.body.append(panel);
  // 12-10 E-08: 좁은 창 규칙은 칸 자체 폭으로 단계를 표시한다(하네스 옆줄이 칸을 밀어 칸만 좁아질 때도) — 12-11 개편: 900 이하는 띠 큰 단추를 아이콘만.
  if (typeof ResizeObserver === 'function') {
    const narrowSteps = [[900, 'exam-w900'], [760, 'exam-w760'], [700, 'exam-w700']];
    new ResizeObserver(() => { const w = panel.getBoundingClientRect().width; if (!w) return; for (const [px, cls] of narrowSteps) panel.classList.toggle(cls, w <= px); }).observe(panel);
  }
  attachAppMenu(panel.querySelector('.exam-topbar .app-brand'), 'hwp');// 로고에 올리면 프로그램 목록(11-04)
  if (window.fiveEExam) {
    panel.querySelector('[data-exam-action="open-png"]').hidden = true;
  }
  const palette = initPaletteWorkspace(panel, {
    getBridge:() => bridge,run,notify:(...args)=>message(...args),download,
    withBusy:async task => { if (busy) throw new Error('진행 중인 작업이 끝난 뒤 다시 실행해주세요.');setBusy(true);try{return await task();}finally{setBusy(false);} },
    replaceDocument:async function replaceDocument(bytes,name,anchor){if(palette.contentEditing)throw contentEditingError(()=>replaceDocument(bytes,name,anchor));/* 1.7.1 B6: 막지 않고 묻고 이어서 */await stableSave();await loadDocument(bytes,`${safeName(name)}.hwpx`);if(anchor&&!anchor.hf)bridge.input.cursor.moveTo(anchor);},
    beginContentEdit:async(bytes,name)=>{if(palette.contentEditing)throw contentEditingError(null);/* 1.7.1 B6: 앞 조각을 저장/버리기 고른 뒤 다시 누르게 */const previous=new Uint8Array(await (await stableSave()).arrayBuffer());await loadDocument(bytes,`${safeName(name)}.hwpx`);return async()=>{await stableSave();await loadProject(previous);};},
  });
  // A small public capability surface also makes standalone port regressions
  // exercise the same instances the user operates.
  window.fiveEHwpPalette = palette; // 화면 색(graphite-shell)의 window.fiveEPalette와 이름이 겹쳐 덮어쓰이던 것을 피함
  // 도구 모드 3개(기본·집중·없음)와 집중 도구 줄. 동작(actions)·그림 설정은 아래에서 정의되므로 누를 때 찾는다.
  const toolModes = installExamModes(panel, { getBridge:() => bridge, palette, message:(...args) => message(...args), run:task => run(task),
    actions:{ edit:() => actions.edit(), insertFromImage:() => actions['insert-from-image']() }, offerDocument:() => offerDocument(), download:(blob,name) => download(blob,name), documentName:() => docName.value.trim(), loadExam:async(bytes,title) => { if (bridge?.input) await stableSave(); await loadDocument(new Uint8Array(bytes),`${String(title||'시험지').replace(/[\\/:*?"<>|]/g,' ').slice(0,180)}.hwpx`); }, openPictureSettings:anchor => openPictureSettings(anchor) });
  // 12-14 시안(5E-개편비교 「한글과 캔버스」): 머리줄 도구 모음·쪽·배율·파일 메뉴 묶음, 오른쪽 칸 폭 조절, 아래 [이미지|객체화|그래프].
  const examChrome = installExamChrome(panel, { getBridge:() => bridge, message:(...args) => message(...args), run:task => run(task), closeMenus:() => closeMenus(), palette,
    figureScope:() => ({picked:pickFigures('picked').length, open:pickFigures('all').length, blocked:busy || !!editing}), convertAs:mode => convertFiguresAs(mode) });
  const nativeRegion = new ExamRegionSurface(document.body, {
    onSettings:anchor => openPictureSettings(anchor),onFit:() => void run(cyclePictureFit),onUndo:redo=>run(()=>{if(redo)bridge.input.performRedo();else bridge.input.performUndo();renderFigures();}), onError:error=>message(error.message,true),
  });
  const sourceRegion = new ExamRegionSurface(document.body, {
    source:true,onChange:bounds=>updateSourceRegion(bounds),onUndo:undoSourceRegion,onError:error=>message(error.message,true),
  });
  const bar=sourceRegion.heading;bar.id='exam-edit-bar';bar.hidden=true;
  bar.querySelector('.exam-edit-badge').id='exam-edit-name';
  const applySource=document.createElement('button');applySource.type='button';
  applySource.dataset.sourceApply='';applySource.className='exam-primary';applySource.textContent='한글에 넣기';// 12-03 시안 38: 수정 화면과 같은 이름
  applySource.addEventListener('click',()=>void run(applyEdit));
  const returnSource=document.createElement('button');returnSource.type='button';returnSource.textContent='돌아가기';
  returnSource.addEventListener('click',()=>void run(returnFromEdit));
  // 11-06 사용자: 떠 있는 편집 창에서는 바탕을 「흰 바탕 | 투명 격자」로 고를 수 있다(화면 표시만 — 그림·반영에는 안 들어감).
  const checkerToggle=document.createElement('span');checkerToggle.className='exam-edit-bg-toggle';checkerToggle.setAttribute('role','group');checkerToggle.setAttribute('aria-label','편집 바탕');
  checkerToggle.innerHTML='<button type="button" data-edit-bg="white" title="흰 바탕에서 고칩니다">흰 바탕</button><button type="button" data-edit-bg="checker" title="투명한 곳이 보이도록 격자 바탕에서 고칩니다">투명 격자</button>';
  checkerToggle.addEventListener('click',event=>{const value=event.target.closest('[data-edit-bg]')?.dataset.editBg;if(!value)return;try{localStorage.setItem('5e.exam.editBackground',value);}catch{}syncCheckerToggle();});
  function syncCheckerToggle(){let value='white';try{value=localStorage.getItem('5e.exam.editBackground')||'white';}catch{}
    document.body.classList.toggle('exam-edit-checker',value==='checker');
    checkerToggle.querySelectorAll('[data-edit-bg]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.editBg===value)));
    const canvas=document.querySelector('#canvas');if(canvas&&!canvas.querySelector('#exam-edit-checker')){const ns='http://www.w3.org/2000/svg',defs=document.createElementNS(ns,'defs');
      defs.innerHTML='<pattern id="exam-edit-checker" width="2" height="2" patternUnits="userSpaceOnUse"><rect width="2" height="2" fill="#ffffff"/><rect width="1" height="1" fill="#e3e6ea"/><rect x="1" y="1" width="1" height="1" fill="#e3e6ea"/></pattern>';canvas.prepend(defs);}}
  bar.querySelector('.exam-region-actions').append(applySource,returnSource);bar.querySelector('.exam-region-actions').before(checkerToggle);
  const pictureSettings = new PictureSettings(document.body, {
    onApply:async(layout,context)=>{if(busy)return false;setBusy(true);try{await applyLayout(layout,context);return true;}finally{setBusy(false);}},
    onError:error=>message(error.message,true),
  });
  const regionInspector=document.createElement('section');regionInspector.id='exam-region-inspector';regionInspector.hidden=true;
  regionInspector.innerHTML=`<h3>시험지에 보낼 영역</h3><div class="exam-region-fields">${['x','y','w','h'].map((k,i)=>`<label><span>${['X','Y','너비','높이'][i]}</span><input type="number" step="0.5" data-source-region="${k}" aria-label="보내는 영역 ${['X','Y','너비','높이'][i]}">mm</label>`).join('')}</div><div class="exam-region-fields">${['top','bottom','left','right'].map((k,i)=>`<label><span>${['위','아래','왼쪽','오른쪽'][i]} 여백</span><input type="number" step="0.5" data-source-padding="${k}" aria-label="그림 ${['위','아래','왼쪽','오른쪽'][i]} 여백">mm</label>`).join('')}</div><div class="exam-region-history"><button type="button" data-region-undo>영역 실행 취소</button><button type="button" data-region-redo>다시 실행</button></div><button type="button" data-source-recrop>영역 다시 드래그</button><button type="button" data-source-settings>문서 배치·간격</button><p>영역을 넓히면 원본 또는 빈 공간이 보입니다. 객체의 크기는 유지됩니다.</p><p data-region-status role="status" hidden></p>`;
  document.querySelector('#panel-right')?.prepend(regionInspector);
  let selectedRegionKey='',sourcePositionFrame=0;
  // 12-11 개편(시안 1-3): 이름 칸은 뺐다 — 한글 파일을 열면 그 파일 이름, 새로 만들면 「제목 없음」. 이름은 저장할 때 정한다(askName).
  let documentTitle = UNTITLED;
  const docName = { get value() { return documentTitle; }, set value(next) { documentTitle = String(next ?? '').slice(0, 200) || UNTITLED; panel.dataset.documentName = documentTitle; } };
  docName.value = UNTITLED;
  async function askName() {
    if (documentTitle !== UNTITLED) return documentTitle;
    const next = await showPrompt('저장할 파일 이름을 정하세요.', { title: '이름 정하기', value: '', placeholder: '예: 2학기 기말 물리학', okText: '저장', maxLength: 200 });
    if (next == null) throw Object.assign(new Error('저장을 취소했습니다.'), { cancelled: true });
    if (String(next).trim()) { docName.value = String(next).trim(); changed(); }
    return documentTitle;
  }
  const status = panel.querySelector('#exam-status');
  const token = () => `${projectId}:${bridge?.generation}:${bridge?.revision}:${stamp}:${workspaceStamp}`;
  const message = (text, error = false) => { status.textContent = text; status.dataset.error = String(error); bar.title=text;if(editing){const note=regionInspector.querySelector('[data-region-status]');note.hidden=!error;note.textContent=error?text:'';} };
  const inlineEditor = new ExamInlineEditor(document.body, {
    onChange:queueInlineChange,
    onAction:name => run(() => inlineAction(name)),
    onError:error => message(error.message,true),
  });
  function syncBackground() {
    const modal = !panel.hidden && !editing;
    // 그림 화면·아래 막대 잠금은 app-lock.js가 출제 칸까지 함께 보고 정한다(여기서 직접 켜고 끄면 출제 칸 잠금을 풀어 버렸다).
    panel.dataset.modal = String(modal);
    syncAppLock();
    panel.setAttribute('aria-modal', String(modal));
    if (bridge?.editor.element) bridge.editor.element.inert = !!editing?.remote;
  }

  function setBusy(value) {
    busy = value;
    panel.setAttribute('aria-busy', String(value));
    // 11-18 CI2: 프로그램 이름(exam·image)은 바쁠 때도 눌리게 둔다 — 첫 열기에서 한글 엔진을 읽는 동안(느린 컴퓨터는 몇 초)
    // 누른 exam이 꺼진 단추에 막혀 아무 일도 없었다. 전환(app-switch.js)이 바쁜 일이 끝날 때까지 기다렸다가 이 칸을 닫는다.
    panel.querySelectorAll('button').forEach(button => { button.disabled = (button.matches('[data-app-switch]') ? false : value) || !!editing; });
    panel.querySelectorAll('select').forEach(select => { select.disabled = value || !!editing; });
    [nativeRegion.root,sourceRegion.root,regionInspector,pictureSettings.root].forEach(root=>root.querySelectorAll('button,input,select').forEach(button=>{button.disabled=value;}));
    if(!value){if(editing)syncSourceControls();if(!pictureSettings.root.hidden)pictureSettings.refresh();}
    updatePlacement(); renderFigures(); paintFigureActions(pictureKey(bridge?.input?.cursor?.getSelectedPictureRef?.()));
  }
  // 닫을 때 휙 사라지지 않게 0.16초 흐려지며 사라진다(app-switch.css의 .app-leaving). 움직임 줄이기 설정이면 바로 닫는다.
  async function fadeOut(element) {
    if (element.hidden || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    element.classList.add('app-leaving');
    await new Promise(resolve => setTimeout(resolve, 160));
    element.classList.remove('app-leaving');
  }
  async function run(task) {
    if (busy) return;
    setBusy(true);
    let next=null;
    try { await task(); }
    catch (error) {
      // 1.7.1 B6 막다른 경고 없애기: 문서가 없으면 파일 메뉴로, 조각 편집 중이면 저장/버리기를 물은 뒤 이어서.
      if(error?.code==='no-document')next=offerDocument;
      else if(error?.code==='content-editing')next=()=>continueAfterContentEdit(error.retry);
      else if(error?.cancelled)message(error.message);
      else {const text=error.message || '작업을 완료하지 못했습니다.';message(text,true);if(panel.hidden)void services.reportError?.(text);}
    }
    finally { setBusy(false); }
    next?.();
  }
  // 열린 시험지가 없을 때: 경고만 띄우지 않고 파일 메뉴(새 시험지·한글 파일 열기·프로젝트 열기·ExamPool 시험지)를 펼친다.
  function offerDocument() {
    if(busy){setTimeout(offerDocument,50);return;}
    message('열린 시험지가 없습니다. 파일 메뉴에서 새 시험지를 만들거나 시험지를 여세요.');
    const file=panel.querySelector('[data-exam-menu="file"]');
    if(file && !file.disabled && !panel.hidden)openMenu(file,true);
  }
  // 조각 편집 중에 다른 문서로 바꾸려 할 때: 막지 않고 묻는다(기존 「자동 저장한 프로젝트」 창 모양).
  const contentEditingError=retry=>Object.assign(new Error('조각 편집을 마친 뒤 이어서 합니다.'),{code:'content-editing',retry});
  function askContentEdit() {
    // 1.7.3: 공용 확인 창(취소 Esc · 저장 안 함 · 저장 ↩). 저장 쪽이 가선택이다.
    return showConfirm('이어서 하려면 지금 편집한 조각을 어떻게 할지 고르세요. 저장하지 않으면 이번에 고친 내용이 사라집니다.', {
      title:'편집한 조각을 저장할까요?', icon:'pen', className:'exam-content-edit-dialog',
      cancelText:'취소', cancelValue:null, okText:'수정 저장하고 계속', okValue:'save',
      extra:[{label:'저장하지 않고 계속', value:'discard', role:'discard'}],
    });
  }
  // 다른 창(5E·메인)이 보낸 요청은 하던 일이 끝나기를 기다렸다 처리한다. 예전엔 끝없이 기다려, 하던 일이 안 끝나면 상대 창이 답을 영영 못 받았다.
  // 60초 안에 안 끝나면 false — 부른 쪽이 상대 창에 오류로 답한다.
  const BUSY_TIMEOUT='시험지가 하던 작업을 1분 안에 끝내지 못했습니다. 잠시 뒤 다시 시도하세요.';
  const idleWithin=()=>until(()=>!busy,60000);
  const until=async(test,ms=60000)=>{const end=Date.now()+ms;while(!test()&&Date.now()<end)await new Promise(r=>setTimeout(r,30));return test();};
  // 조각 편집을 팔레트의 「수정 저장하고 돌아가기 / 돌아가기」로 마치고, 그 뒤 열리는 팔레트 창은 닫는다. 이어서 해도 되면 true.
  async function finishContentEdit() {
    if(!palette.contentEditing)return true;
    closeMenus();
    const choice=await askContentEdit();
    if(!choice){message('조각 편집을 이어서 합니다.');return false;}
    await until(()=>!busy);
    const button=panel.querySelector(`.palette-content-edit [data-palette-action="${choice==='save'?'content-save':'content-cancel'}"]`);
    if(!button){message('조각 편집 막대를 찾지 못했습니다. 막대의 「돌아가기」를 누른 뒤 다시 해 주세요.',true);return false;}
    message(choice==='save'?'조각을 저장하고 돌아가는 중…':'조각 편집을 닫는 중…');
    button.click();
    // 팔레트는 조각을 마치는 순간(restoreContent=null) 팔레트 창을 다시 연다 — 그때까지 기다린다. 실패하면(오류 표시) 거기서 멈춘다.
    // 바쁨(busy)만 보면 안 된다: 문서를 되돌려 여는 중에 바쁨이 잠깐 풀려 창이 열리기 전에 지나갔다.
    await until(()=>!palette.contentEditing || (!busy && status.dataset.error==='true'));
    await until(()=>!busy);
    if(palette.contentEditing){message('조각을 저장하지 못했습니다. 조각 편집 막대에서 다시 해 주세요.',true);return false;}
    panel.querySelector('#palette-manager [data-palette-action="manager-close"]')?.click();
    return true;
  }
  async function continueAfterContentEdit(retry) {
    if(!await finishContentEdit())return;
    if(retry){await until(()=>!busy);await run(retry);}
    else message('앞 조각 편집을 마쳤습니다. 하려던 일을 다시 눌러 주세요.');
  }
  const thumbnails = new Map(), remoteNames = new Map();
  // 1.7.3 시안 21: 그림별 AI 작업(aiJobs)과 빠른 변환 줄 — 그림 목록(renderFigures)이 처음 그려질 때부터 쓰므로 위에 둔다.
  const aiJobs=new Map(),quickQueue=[],quickWaiters=new Map(),confirmedFigures=new Set();let figureRows=[],quickRunning=false;
  const linkKey = link => `${link.tabId}:${link.assetId}`;
  let renderedFigures = '', syncingNames = false, namesSignature = '';
  const aiNames = new Map();
  function syncTabNames(origin = 'canvas') {
    if (syncingNames || window.fiveEExam) return;
    syncingNames = true;
    try {
      const aiTitles = connectedAi?.examTaskNames?.() || [];
      for (const {link,name} of aiTitles) {
        const key = linkKey(link), page = tabs.pageForLink(link);
        if (origin === 'ai' && aiNames.has(key) && aiNames.get(key) !== name && page && page.name !== name) {
          state.update(() => {page.name = name;});
        }
        aiNames.set(key,name);
      }
      const names = state.get().pages.filter(page => page.meta?.examLink).map(page => ({link:page.meta.examLink,name:page.name}));
      for (const {link,name} of names) {
        connectedAi?.renameExamTask?.(link,name);
        aiNames.set(linkKey(link),name);
      }
      const signature = JSON.stringify(names);
      if (signature === namesSignature) return;
      namesSignature = signature;
      connectedAi?.refreshExamLinks?.();
      for (const figure of figures.values()) {
        const name = tabs.pageForLink(figure.link)?.name;
        if (name && renameExamFigure(figure,name)) stamp++;
      }
      if (editing) bar.querySelector('#exam-edit-name').textContent = `${tabs.pageForLink(editing.figure.link)?.name || editing.figure.name} 편집 중`;
      renderFigures(); scheduleSave();
      void window.fiveEDesktop?.exam?.publishNames(names).catch(error => message(error.message,true));
    } finally {syncingNames = false;}
  }
  function refreshFigureNames() {
    for (const figure of figures.values()) {
      const name = window.fiveEExam ? remoteNames.get(linkKey(figure.link)) : tabs.pageForLink(figure.link)?.name;
      if (name && renameExamFigure(figure,name)) stamp++;
    }
  }
  const figureKinds = new Map();
  let thumbBatchToken = 0;
  // 변환할 카드 고르기: picked = 고른 카드 하나, all = 아직 바꾸지 않은 모두, graph·image = 그 종류만.
  function pickFigures(which, selectedKey = pictureKey(bridge?.input?.cursor?.getSelectedPictureRef?.())) {
    const open = figureRows.filter(r => !confirmedFigures.has(r.id));
    if (which === 'picked') return figureRows.filter(r => selectedKey && pictureKey(r.ref) === selectedKey).map(r => r.id);
    if (which === 'graph') return open.filter(r => figureKinds.get(r.id) === 'graph').map(r => r.id);
    if (which === 'image') return open.filter(r => figureKinds.get(r.id) !== 'graph').map(r => r.id);
    return open.map(r => r.id);
  }
  function paintFigureActions(selectedKey) {
    for (const button of panel.querySelectorAll('button[data-fb]')) {
      const n = pickFigures(button.dataset.fb, selectedKey).length;
      button.disabled = busy || !!editing || !n;
      if (button.dataset.fb === 'graph' || button.dataset.fb === 'image') button.textContent = `✦ ${button.dataset.fb === 'graph' ? '그래프만' : '그림만'}${n ? ` (${n})` : ''}`;
    }
  }
  panel.addEventListener('click', event => {
    const button = event.target.closest('button[data-fb]'); if (!button || button.disabled) return;
    const ids = pickFigures(button.dataset.fb);
    if (!ids.length) { message(button.dataset.fb === 'picked' ? '변환할 그림 카드를 먼저 고르세요.' : '변환할 그림이 없습니다.'); return; }
    void quickConvertDirect(ids).catch(error => message(error.message, true));
  });
  function renderFigures() {
    if (compositionActive()) return;
    refreshFigureNames();
    const pictures = bridge?.documentPictures() || [], seen = new Set(), rows = [];
    for (const [index,picture] of pictures.entries()) {
      const figure = figures.get(picture.id);
      if (figure && seen.has(linkKey(figure.link))) continue;
      if (figure) seen.add(linkKey(figure.link));
      rows.push({figure,ref:picture.ref,id:figure?.id || `unlinked:${bridge.generation}:${pictureKey(picture.ref)}`,
        name:figure?.name || `그림 ${index+1}`,draft:figure ? hasDraft(figure) : false});
    }
    const selected = bridge?.selectedFigureId();
    const selectedRef=bridge?.input?.cursor?.getSelectedPictureRef(), selectedKey=pictureKey(selectedRef);
    syncPictureControls();
    const signature = JSON.stringify([rows.map(({id,name,figure,draft}) => [id,name,figure?.version,draft,figureKinds.get(id)||'image',aiJobs.get(id)?.state||'',quickQueue.some(q=>q.id===id),confirmedFigures.has(id)]),selectedKey,!!editing]);
    // 1.7.3 밤샘 점검: busy는 지문에서 뺐다 — 단추 하나마다 run()이 busy를 켰다 꺼 목록을 두 번 통째로 다시 만들었다.
    // 바쁠 때 카드 단추 잠금은 setBusy가 칸 안 모든 단추에 직접 건다.
    if (signature === renderedFigures) return;
    renderedFigures = signature;
    // 10-24 결정 9: 묶음 제목 옆에 개수(「n개 · 5E에서 보낸 것」). 제목은 rhwp-exam-modes.js가 왼쪽 칸으로 옮겨 만든다.
    // 12-11 개편(시안 4절 태그 20): 오른쪽 칸 머리 「문서의 그림 · n개 · 그림 a · 그래프 b」, 비면 안내 글, 아래 단추 줄.
    { const gCnt = rows.filter(r => figureKinds.get(r.id) === 'graph').length;
      panel.querySelector('[data-figs-count]').textContent = rows.length ? `${rows.length}개 · 그림 ${rows.length - gCnt} · 그래프 ${gCnt}` : '';
      panel.querySelector('.exam-figs-empty').hidden = !!rows.length; }
    const live = new Set(rows.map(({id}) => id));
    for (const [id,entry] of thumbnails) if (!live.has(id)) {URL.revokeObjectURL(entry.url);thumbnails.delete(id);}
    const list = panel.querySelector('#exam-figures'); list.replaceChildren();
    figureRows = rows;
    // 아래 단추 줄(고른 것만 · ✦ 모두 변환)과 띠 「그림」 탭의 그래프만·그림만은 같은 목록을 쓴다(pickFigures).
    const updateBatchBar = () => paintFigureActions(selectedKey);
    updateBatchBar();
    let pictureSeats;
    const revisionKey = `${bridge?.generation ?? 0}:${bridge?.revision ?? 0}`;
    const myBatch = ++thumbBatchToken, lazyQueue = [];
    const loadThumb = (id, ref, figure, imgEl) => {
      if (!bridge) return;
      const cached = thumbnails.get(id);
      if (cached && figure && cached.version === figure.version && cached.generation === bridge.generation) { if (imgEl) imgEl.src = cached.url; return; }
      if (!cached || cached.revision !== revisionKey) {
        const mark = figure ? null : noSourceMark(ref), unlinkedKey = mark && `${mark}|${pictureSeats ??= pictures.map(p => pictureKey(p.ref)).join('|')}`;
        if (cached && unlinkedKey && cached.mark === unlinkedKey) cached.revision = revisionKey;
        else {
          const bytes = bridge.pictureBytes(ref), print = thumbPrint(bytes);
          if (!cached || cached.print !== print) {
            if (cached) URL.revokeObjectURL(cached.url);
            thumbnails.set(id,{print,mark:unlinkedKey,revision:revisionKey,version:figure?.version,generation:bridge.generation,url:URL.createObjectURL(new Blob([bytes],{type:'image/png'}))});
          } else Object.assign(cached,{mark:unlinkedKey,revision:revisionKey,version:figure?.version,generation:bridge.generation});
        }
      }
      if (imgEl && thumbnails.get(id)) imgEl.src = thumbnails.get(id).url;
    };
    for (const [idx, {figure,ref,id,name,draft}] of rows.entries()) {
      // 1.7.3 시안 21: 빠른 변환 상태 — 대기·변환 중 / ✦ 확인(끝났지만 문서는 그대로, 반짝임) / ✓ 편집 가능(한글에 넣음)
      const job = aiJobs.get(id), queued = quickQueue.some(q => q.id === id), quick = job?.state === 'busy' || queued ? 'run' : job?.state === 'completed' ? 'check' : confirmedFigures.has(id) ? 'ok' : '';
      const kind = figureKinds.get(id) || 'image';
      const button = document.createElement('button'); button.type = 'button';
      button.className = 'exam-figure'; button.dataset.figureId = id;
      button.dataset.connection=figure ? 'linked' : 'unlinked';
      button.setAttribute('aria-label',`${name}${figure?' · 편집 탭에 연결됨':''}${draft?' · 미반영 수정':''}`);
      button.setAttribute('aria-current',String(figure ? figure.id===selected : selectedKey===pictureKey(ref)));
      button.title = `${name} · 선택 / 더블클릭하여 라벨 편집`;
      const image = document.createElement('img'); image.alt = ''; image.className = 'exam-figure-thumbnail';
      image.loading = 'lazy'; image.decoding = 'async';
      // 12-08 2단계: 28장 동시 동기 추출 버벅거림 방지 — 처음 8장 또는 이미 캐시된 썸네일만 즉시, 나머지는 비동기 배치 생성
      if (idx < 8 || thumbnails.has(id)) loadThumb(id, ref, figure, image);
      else lazyQueue.push([id, ref, figure, image]);
      const text = document.createElement('div'); text.className = 'exam-figure-text';
      const title = document.createElement('strong'); title.textContent = name;
      // 2열 카드(10-24 시안 5): 미반영 수정은 이름 줄 오른쪽에 회색 점 + 「수정」(「미반영」은 읽기 프로그램에만).
      const detail = document.createElement('span');detail.className='exam-figure-draft';if(draft){const dot=document.createElement('i');const sr=document.createElement('em');sr.className='exam-sr';sr.textContent='미반영 ';detail.append(dot,sr,'수정');}detail.hidden=!draft;
      text.append(title,detail); button.append(image,text); button.disabled = busy || !!editing;
      button.addEventListener('click',()=>{
        if(busy)return;
        bridge.selectPicture(ref,{reveal:true});
        for(const b of list.querySelectorAll('.exam-figure[aria-current="true"]'))b.setAttribute('aria-current','false');
        button.setAttribute('aria-current','true');
      });
      // 「✦ 확인」 카드는 두 번 누르면 AI 창 작은 창에서 원본과 비교해 고른다. 나머지는 지금처럼 라벨 편집.
      button.addEventListener('dblclick',()=>{if(quick==='check')openAiJob(id,{compact:true});else void run(()=>editPicture(figure?.id,ref));});
      const cell=document.createElement('div');cell.className='exam-figure-cell';cell.dataset.quick=quick;
      if(quick){const badge=document.createElement('span');badge.className='exam-figure-badge';badge.dataset.state=quick;badge.textContent=quick==='run'?(job?.state==='busy'?'… 변환 중':'대기'):quick==='check'?'✦ 확인':'✓ 편집 가능';cell.append(badge);}
      const convert=document.createElement('button');convert.type='button';convert.className='exam-figure-convert';convert.dataset.quickFor=id;
      convert.textContent=quick==='check'?'고르기':quick==='ok'?'✦ 다시':'✦';convert.hidden=quick==='run';convert.disabled=busy||!!editing;
      convert.title=quick==='check'?'원본과 비교해 고르기 (AI 창 작은 창)':'지정한 종류(그림/그래프)로 바로 변환';
      convert.addEventListener('click',event=>{event.stopPropagation();if(quick==='check')openAiJob(id,{compact:true});else void quickConvertDirect([id]).catch(error=>message(error.message,true));});
      // 12-08 시안 3절: 카드 하단 [그림 | 그래프] 즉시 지정 칩 (DOM 통째 재생성 없이 해당 카드와 상단 카운트만 갱신)
      const krow=document.createElement('div');krow.className='exam-fig-krow';
      const kseg=document.createElement('span');kseg.className='exam-fig-kseg';
      for(const [kv,kl] of [['image','그림'],['graph','그래프']]){
        const kb=document.createElement('button');kb.type='button';kb.textContent=kl;kb.setAttribute('aria-pressed',String(kind===kv));
        kb.addEventListener('click',ev=>{
          ev.stopPropagation();
          figureKinds.set(id,kv);
          for(const sb of kseg.querySelectorAll('button'))sb.setAttribute('aria-pressed',String(sb===kb));
          updateBatchBar();
        });
        kseg.append(kb);}
      krow.append(kseg,convert);
      cell.append(button,krow);list.append(cell);
    }
    if (lazyQueue.length) {
      const pump = () => {
        if (myBatch !== thumbBatchToken || !bridge) return;
        for (let k = 0; k < 6 && lazyQueue.length; k++) { const [id, ref, fig, img] = lazyQueue.shift(); try { loadThumb(id, ref, fig, img); } catch {} }
        if (lazyQueue.length) requestAnimationFrame(pump);
      };
      requestAnimationFrame(pump);
    }
  }
  // Update only the portable title metadata, retaining the exact bitmap and
  // native placement. A rename is not a new image revision or drawing undo step.
  // 1.7.3 밤샘 점검: 자동 저장마다 연결된 그림 전부의 바이트를 읽어 PNG 속 이름을 확인했다(그림 1MB × n장 복사·풀기).
  // 이미 맞춰 둔 그림(같은 id·이름·판)은 건너뛴다. 이름을 바꾸면 다시 확인한다.
  const flushedNames = new Map();
  function flushFigureNames() {
    refreshFigureNames();
    const live = new Set();
    for (const {id,ref} of bridge.documentPictures()) {
      const figure = figures.get(id); if (!figure) continue;
      const mark = `${bridge.generation}\u0000${figure.name}\u0000${figure.version}`; live.add(id);
      if (flushedNames.get(id) === mark) continue;
      const bytes = bridge.pictureBytes(ref);
      const embedded = readEditablePng(bytes,prepareLoadedProject);
      if (embedded && !(embedded.name === figure.name && embedded.source.pages[0]?.name === figure.name && (!embedded.context?.ai || embedded.context.ai.snapshot.tabs[0].title === figure.name))) {
        const data = new Uint8Array(bytes), view = new DataView(data.buffer,data.byteOffset,data.byteLength);
        bridge.writeFigure(ref,{bytes:embedEditablePng(data,figure,prepareLoadedProject),pixelWidth:view.getUint32(16),pixelHeight:view.getUint32(20)},id);
      }
      flushedNames.set(id,mark);
    }
    for (const id of flushedNames.keys()) if (!live.has(id)) flushedNames.delete(id);
  }
  function hasDraft(figure) {
    if (inlineRecoveries.has(figure.id)) return true;
    const page=window.fiveEExam ? latestWorkspace?.drawing.pages.find(p=>p.meta?.examLink?.tabId===figure.link.tabId && p.meta.examLink.assetId===figure.link.assetId) : tabs.pageForLink(figure.link); if (!page) return false;
    const value=state.get();
    const current=window.fiveEExam || page.id!==value.activePageId ? page : {objects:value.objects,artboard:value.artboard};
    const ai=figure.context?.ai;
    const draft=ai?latestWorkspace?.ai?.workspaces.flatMap(w=>w.tabs).find(t=>t.id===ai.taskId && t.examLink?.tabId===figure.link.tabId):null;
    const fields=t=>t?{input:t.input,generated:t.generated,attachments:t.attachments,selectedCandidateId:t.selectedCandidateId,conversationMessages:t.conversationMessages}:null;
    return drawingHasDraft(current,page.meta,figure) || !!(draft && JSON.stringify(fields(draft))!==JSON.stringify(fields(ai.snapshot.tabs[0])));
  }
  async function captureWorkspace() {
    if (window.fiveEExam?.snapshot) {const workspace=await window.fiveEExam.snapshot();return {...workspace,...(inlineRecoveries.size?{annotationDrafts:clone([...inlineRecoveries.values()])}:{})};}
    await services.whenReady?.();await aiReady;
    // 그림 data URL은 옮겨 적지 않고 함께 쓴다(저장 한 번에 수십 MB를 JSON으로 왕복하던 것, F023).
    const drawing=jsonClone(serialize(state.get()));
    const viewBox=jsonClone(state.get().viewBox),selectedIds=[...state.get().selectedIds];
    const ai=await connectedAi?.sharingSnapshot?.();
    return {drawing,viewBox,selectedIds,...(ai?{ai}:{}),...(inlineRecoveries.size?{annotationDrafts:clone([...inlineRecoveries.values()])}:{})};
  }
  function validateWorkspace(workspace) {
    const recoveries=new Map();
    if (!workspace) return recoveries;
    if(workspace.annotationDrafts!==undefined) {
      if(!Array.isArray(workspace.annotationDrafts) || workspace.annotationDrafts.length>500)throw new Error('보관한 라벨 초안이 올바르지 않습니다.');
      for(const draft of workspace.annotationDrafts){if(!/^[a-zA-Z0-9_-]{1,80}$/.test(draft?.id || '') || recoveries.has(draft.id))throw new Error('보관한 라벨 초안이 올바르지 않습니다.');validateAnnotationPatch(draft.baseline,draft.edited);validateFigureRender(draft.render);recoveries.set(draft.id,clone(draft));}
    }
    prepareLoadedProject(workspace.drawing);
    if (workspace.ai && (!Array.isArray(workspace.ai.workspaces) || workspace.ai.workspaces.some(s=>!s || !Array.isArray(s.tabs)))) throw new Error('AI 작업 원본이 올바르지 않습니다.');
    return recoveries;
  }
  async function restoreWorkspace(workspace) {
    if (!workspace) return;
    const recoveries=validateWorkspace(workspace);
    if (window.fiveEExam?.restoreWorkspace) {const {annotationDrafts,...primaryWorkspace}=workspace;await window.fiveEExam.restoreWorkspace(primaryWorkspace);inlineRecoveries.clear();for(const[id,draft]of recoveries)inlineRecoveries.set(id,draft);return;}
    await services.whenReady?.();await aiReady;
    restoringWorkspace=true;
    try {
      applyLoaded(state,clone(workspace.drawing));
      if (workspace.viewBox && ['x','y','w','h'].every(k=>Number.isFinite(workspace.viewBox[k])) && workspace.viewBox.w>0 && workspace.viewBox.h>0) state.update(value=>{value.viewBox=clone(workspace.viewBox);value.selectedIds=(workspace.selectedIds||[]).filter(id=>value.objects.some(o=>o.id===id));});
      if (workspace.ai) await connectedAi?.restoreProjectSnapshot?.(workspace.ai);
      tabs.closeAi();
      inlineRecoveries.clear();for(const[id,draft]of recoveries)inlineRecoveries.set(id,draft);
    } finally {restoringWorkspace=false;}
  }
  function scheduleSave() {
    if (!bridge?.input || initializing || restoringWorkspace) return;
    if (!panel.hidden) hwpUsed = true;
    // 시작 창이 조판 엔진만 미리 띄웠고 5E_hwp를 열지도 그림을 넣지도 않았으면 남길 것이 없다(F023).
    if (!hwpUsed) { savedToken = token(); return; }
    // 12-03 F056: 5E_hwp를 빈 문서로 열어 보기만 했으면(그림 없음·문서 그대로) 닫아 둔 동안 5E_image 변경마다 그림 전체를 복제·zip으로
    // 시험지 초안에 다시 쓰지 않는다 — 그림은 autosave.js가 이미 저장한다. 문서를 고치거나 그림을 넣으면 그때부터 저장한다.
    if (panel.hidden && blankDocument()) { savedToken = token(); return; }
    clearTimeout(timer);
    if (compositionActive()) return;
    timer = setTimeout(() => {
      if (busy) { scheduleSave(); return; }
      const runSave = () => void saveNow({auto:true}).catch(error => message(`자동 저장 실패: ${error.message}`, true));
      // 12-08 성능 개선: 그림이 많은 통째 변환 시험지(10장 이상)는 타이핑이 완전히 멈춘 뒤(10초 유휴) 저장해 프리징을 막는다.
      if (figureRows.length >= 10 && typeof requestIdleCallback === 'function') requestIdleCallback(runSave, { timeout: 4000 });
      else runSave();
    // 조판 창을 닫아 둔 동안에도 그림 화면의 변경이 시험지 자동 저장(HWPX 내보내기·zip·IndexedDB)을 0.9초마다 돌려
    // 그림을 끌다 멈출 때 버벅였다(M5). 닫혀 있을 때는 한참 쉰 뒤에만 저장한다(닫기 직전 변경도 결국 저장된다).
    }, panel.hidden ? 8000 : figureRows.length >= 10 ? 10000 : 1800);
  }
  let blankKey = null;
  const docKey = () => `${bridge?.generation}:${bridge?.revision}`;
  const markBlank = () => { blankKey = docKey(); };
  const blankDocument = () => blankKey !== null && blankKey === docKey() && figures.size === 0 && !inlineRecoveries.size;
  // 12-14 「파일 닫기」 저장 보호: 열거나 저장(.5e·.hwpx·.hwp)한 뒤 문서 판이 바뀌었으면 닫기 전에 묻는다(자동 저장과 별개).
  let cleanKey = null;
  const markClean = () => { cleanKey = docKey(); };
  const documentDirty = () => !!bridge?.input && !blankDocument() && cleanKey !== docKey();
  function changed() { stamp++; hwpUsed = true; renderFigures(); scheduleSave(); }
  async function saveNow({auto=false}={}) {
    // 대기열에 넣은 프로젝트가 바뀌면 새 문서로 이전 저장 요청을 수행하지 않는다.
    const owner=projectId,generation=bridge?.generation;
    const current=()=>projectId===owner&&bridge?.generation===generation;
    const capture = async () => {
      if (!current()||!bridge?.input) return null;
      if (compositionActive()) {scheduleSave();return null;}
      await flushInline(true);
      if(!current())return null;
      await maintainDocument();
      if(!current())return null;
      if (compositionActive()) {scheduleSave();return null;}
      flushFigureNames();
      const start = token();
      // 1.7.3 2차 점검: 여기서 목록을 강제로 통째 다시 만들지 않는다 — 「수정」 점(draft)은 목록 지문에 이미 들어 있어 바뀔 때만 다시 그린다.
      const workspace = await captureWorkspace();
      if(start!==token()){scheduleSave();return null;}
      latestWorkspace=workspace;renderFigures();
      const title = docName.value.trim() || UNTITLED;
      // 한글 문서 판(generation·revision)과 그림 목록 판(stamp)이 같으면 문서 바이트도 같다.
      const documentKey = `${projectId}:${bridge.generation}:${bridge.revision}:${stamp}`;
      // 화면 위치(viewBox)·고른 것은 내용이 아니다 — 그것만 바뀌었으면 자동 저장은 쓰지 않는다(다음 저장에 함께 들어간다).
      const {viewBox:_viewBox,selectedIds:_selectedIds,...content} = workspace;
      const contentPrint = contentFingerprint({documentKey,title,content,figures:[...figures.values()]});
      if (auto && lastSavedContent && sameContent(contentPrint,lastSavedContent)) {
        if (start === token()) savedToken = start; else scheduleSave();
        return null;
      }
      await yieldToMain();
      if (start !== token()) { scheduleSave(); return null; }
      const documentBytes = lastExport?.key === documentKey ? lastExport.bytes : new Uint8Array(await bridge.exportDraftHwpx());
      if (start !== token()) { scheduleSave(); return null; }
      lastExport = {key:documentKey,bytes:documentBytes};
      await yieldToMain();
      if (start !== token()) { scheduleSave(); return null; }
      // 그림 원본은 복제하지 않고 그대로 넘긴다(저장마다 원본 전체를 JSON으로 한 번 더 돌렸다).
      // 내보내기를 기다린 뒤 같은 판인 것을 확인하고 바로 묶으며, buildExamProject는 받은 값을 바꾸지 않는다.
      const blob = buildExamProject({ projectId, name:title, documentBytes, figures:[...figures.values()], workspace });
      await writeExamDraft(blob,projectId,title);
      if(!current())return null;
      lastSavedContent = contentPrint;
      panel.querySelector('[data-exam-action="restore"]').hidden=false;
      // 저장소 쓰기와 편집기 알림 사이에도 입력이 들어올 수 있다. 이전 파일로 전환을 승인하지 않는다.
      if(start!==token()){scheduleSave();return null;}
      await bridge.editor.notifySaved();
      if(start!==token()){scheduleSave();return null;}
      savedToken=start;
      if(status.dataset.error!=='true')message('자동 저장 완료 · 편집 중인 수정도 보관했습니다.');
      return blob;
    };
    const next = saveQueue.then(capture, capture); saveQueue = next.catch(() => {}); return next;
  }
  async function stableSave() {
    const owner=projectId,generation=bridge?.generation;
    for(let attempt=0;attempt<3;attempt++){
      const blob=await saveNow();
      if(projectId!==owner||bridge?.generation!==generation)break;
      if(blob&&savedToken===token())return blob;
    }
    throw new Error('문서 편집을 잠시 멈춘 뒤 다시 저장해주세요.');
  }
  function download(blob, filename) {
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function activeSource() {
    const source = clone(serialize(state.get()));
    source.pages = source.pages.filter(page => page.id === source.activePageId);
    prepareLoadedProject(source); return source;
  }
  async function imageFor(source, figure) {
    const { active } = prepareLoadedProject(clone(source));
    if (!active.objects.length) throw new Error('5E에서 그림을 먼저 만들어주세요.');
    const bounds = figure?.render?.bounds || null, options = figure?.render?.options || {};
    const size = bounds || active.artboard, pixelW = Math.round(size.w / 25.4 * 300), pixelH = Math.round(size.h / 25.4 * 300);
    if (pixelW < 1 || pixelH < 1 || pixelW > 32767 || pixelH > 32767 || pixelW * pixelH > 40000000) throw new Error('그림 영역이 너무 큽니다. 5E에서 아트보드나 내보내기 영역을 줄여주세요.');
    await ensureEmbeddedFonts();
    const { canvas, widthMm, heightMm } = await rasterizeExportCanvas({ ...state.get(), ...active }, { dpi:300, bounds, options });
    const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('그림을 내보내지 못했습니다.')), 'image/png'));
    const raw = new Uint8Array(insertPngPhys(await blob.arrayBuffer(), 300));
    return { bytes:figure ? embedEditablePng(raw, {...figure, source}, prepareLoadedProject) : raw,
      pixelWidth:canvas.width, pixelHeight:canvas.height, widthMm, heightMm };
  }
  async function insertSource(source, name) {
    if (figures.size >= 500) throw new Error('이 실험에서는 그림과 수정 이력을 500개까지 보관합니다.');
    const a=source.pages[0].artboard,id=crypto.randomUUID(),figure=normalizeExamFigure({id,name:name.slice(0,200),version:1,source,render:{bounds:{x:-a.w/2,y:-a.h/2,w:a.w,h:a.h},options:{includeReferenceImages:true,excludeAllImages:false}}}),image=await imageFor(source,figure);
    // New figures fit a single exam column; later edits preserve this placement.
    const scale = Math.min(1, 80 / image.widthMm);
    bridge.insertFigure({ id, ...image, widthMm:image.widthMm * scale, heightMm:image.heightMm * scale });
    figures.set(id, figure); changed();
    message('그림을 넣었습니다. 더블클릭해서 수정해보세요.');
  }
  // 5E 클립보드(11-14): 「넣기」 = 지금 커서 자리에 그림으로. 화면 그림(약 200dpi로 보고 한 단 폭 80mm까지)으로 넣는다.
  // 1.7.3(사용자 11-29 「한글에 붙이면 크기가 어마어마」): 클립보드 그림을 실제 크기로 넣는다.
  // 크기는 항목의 실제 크기(mm) → PNG에 적힌 dpi(pHYs) → 둘 다 없으면 fallbackDpi(화면 그림) 순서. 한 단 폭 80mm까지.
  const insertClipPicture = (png, w, h, own, fallbackDpi) => {
    const wMm0 = own?.widthMm ?? w / fallbackDpi * 25.4, hMm0 = own?.heightMm ?? h / fallbackDpi * 25.4;
    const dpi = Math.max(72, Math.min(1200, w / (wMm0 / 25.4))), raw = new Uint8Array(insertPngPhys(png.buffer, dpi)), scale = Math.min(1, 80 / wMm0);
    const id = crypto.randomUUID();
    bridge.insertFigure({ id, bytes: raw, pixelWidth: w, pixelHeight: h, widthMm: wMm0 * scale, heightMm: hMm0 * scale, cursorAfter: true });
    changed();
    return figureScreenRect(id);
  };
  // 넣은 그림의 화면 자리(위 문서 좌표) — 클립보드가 카드에서 이 자리로 날아가는 모습을 그린다(1.7.3 시안 10).
  const figureScreenRect = id => { try { const ref = bridge.findFigure(id), g = ref && bridge.figureGeometry(ref); return g && g.w > 0 ? { left: g.x, top: g.y, width: g.w, height: g.h } : null; } catch { return null; } };
  const imageSize = async src => { const img = new Image(); img.src = src; await img.decode(); return [img.naturalWidth, img.naturalHeight]; };
  window.fiveEClipHostHwp = {
    ready: () => !!bridge && !busy && !placement && !editing,
    insert: async item => {
      if (!bridge || busy || placement || editing) throw new Error('한글 편집기가 준비된 뒤 다시 넣으세요.');
      // 1.7.3(사용자 11-29): 5E 객체(라벨·길이 표시·AI 라벨 계획을 품은 그림)가 든 항목은 원본째 넣는다 — 「고치기」로 객체를 그대로 고친다.
      const { clipItemEditable } = await import('./drawer.js?v=1.7.0-four-session-integration');
      if (clipItemEditable(item)) return insertClipObjects(item);
      const png = new Uint8Array(await (await fetch(item.src)).arrayBuffer());
      let w = item.w, h = item.h; if (!(w > 0 && h > 0)) [w, h] = await imageSize(item.src);
      const rect = insertClipPicture(png, w, h, clipPhysicalSize(item, png, w, h), 200);
      message('클립보드 그림을 한글 커서 자리에 넣었습니다.');
      return rect;
    },
  };
  async function insertClipObjects(item) {
    if (figures.size >= 500) throw new Error('이 실험에서는 그림과 수정 이력을 500개까지 보관합니다.');
    const source = activeSource(), page = source.pages[0], layerId = page.layers?.find(l => l.visible !== false)?.id || page.layers?.[0]?.id || 1;
    page.objects = clone(item.objects).map(o => ({ ...o, layerId })); page.groups = []; page.guides = [];
    const options = { includeReferenceImages: true, excludeAllImages: false };
    const bounds = getContentBounds({ ...state.get(), ...page, objects: page.objects }, options, 1);
    if (!bounds) throw new Error('그림 영역을 잡지 못했습니다.');
    const id = crypto.randomUUID(), name = String(item.name || '5E 그림').slice(0, 200);
    page.name = name; page.artboard = { w: bounds.w, h: bounds.h };
    const figure = normalizeExamFigure({ id, name, version: 1, source, render: { bounds, options } }), image = await imageFor(source, figure);
    const scale = Math.min(1, 80 / image.widthMm);
    bridge.insertFigure({ id, ...image, widthMm: image.widthMm * scale, heightMm: image.heightMm * scale });
    figures.set(id, figure); changed();
    message('고칠 수 있는 5E 그림으로 넣었습니다 · 「고치기」로 라벨·객체를 그대로 고칩니다.');
    return figureScreenRect(id);
  }
  // 편집기 안 ⌘V로 그림을 붙일 때: rhwp는 모든 그림을 96 dpi로 보아 5E의 600 dpi 그림이 6배로 들어갔다.
  // 붙는 그림이 PNG이고 실제 크기를 알 수 있으면(pHYs, 또는 5E 클립보드 맨 앞 항목과 화소 수가 같음) 여기서 실제 크기로 넣는다.
  // 크기를 모르는 그림(화면 캡처 등)은 rhwp에 그대로 맡긴다.
  async function pasteRealSize(file) {
    const png = new Uint8Array(await file.arrayBuffer()), url = URL.createObjectURL(file);
    let w = 0, h = 0; try { [w, h] = await imageSize(url); } finally { URL.revokeObjectURL(url); }
    let own = clipPhysicalSize(null, png, w, h);
    if (!own) {
      try { const { clipList, clipOsId } = await import('./drawer.js?v=1.7.0-four-session-integration'); const top = (await clipList()).find(it => it.id === clipOsId());
        if (top && top.w === w && top.h === h) own = clipPhysicalSize(top, new Uint8Array(), w, h); } catch { }
    }
    if (!own) return false;
    insertClipPicture(png, w, h, own, 96);
    message('그림을 실제 크기로 붙였습니다.');
    return true;
  }
  function watchPicturePaste(doc) {
    if (!doc || doc.__fiveEPastePicture) return; doc.__fiveEPastePicture = true;
    const handedBack = new WeakSet();// 크기를 몰라 rhwp에 다시 넘긴 붙여넣기 — 다시 잡지 않는다
    doc.addEventListener('paste', event => {
      if (handedBack.has(event) || !window.fiveEClipHostHwp.ready()) return;
      // 1.7.3(사용자 11-30): 5E 클립보드 맨 앞 카드가 맥 클립보드보다 새것이면 그 카드를 넣는다(clipboard-view.js takePaste).
      if (window.fiveEClipboard?.takePaste?.(event, { editor: true })) return;
      const types = [...(event.clipboardData?.types || [])];
      if (types.some(t => /hwp|x-5e-clip/i.test(t))) return;// 한글 조각·5E 객체는 원래 길로
      const entry = [...(event.clipboardData?.items || [])].find(i => i.kind === 'file' && i.type === 'image/png');
      const file = entry?.getAsFile(); if (!file) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const target = event.target;
      void pasteRealSize(file).then(done => { if (!done) { const dt = new DataTransfer(); dt.items.add(file);
        const again = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); handedBack.add(again); target?.dispatchEvent(again); } })
        .catch(error => message(error?.message || '그림을 붙이지 못했습니다.', true));
    }, true);
  }
  function cancelPlacement() {
    if (placement?.url) URL.revokeObjectURL(placement.url);
    placement = null; panel.querySelector('.exam-placement').hidden = true; delete panel.dataset.placing;
  }
  function updatePlacement() {
    if (placement?.target && placement.target.generation === bridge?.generation && placement.target.revision !== bridge?.revision) {
      placement.target = bridge.insertionTarget();
    }
    panel.querySelector('[data-exam-action="confirm-placement"]').disabled = busy || !placement || (!placement.existing && (!placement.target || placement.target.generation !== bridge?.generation || placement.target.revision !== bridge?.revision));
  }
  async function preparePlacement(captured) {
    if (editing) {pendingSource = captured;message('새 그림을 받았습니다. 현재 편집을 마친 뒤 보낼 수 있습니다.');return;}
    validateExamLink(captured.link); validateExamContext(captured.context); prepareLoadedProject(captured.source);
    await open(); await repairLinks(); cancelPlacement();
    const current = bridge.documentPictures().map(picture => figures.get(picture.id)).find(figure => figure?.link.assetId === captured.link.assetId || figure?.link.tabId === captured.link.tabId);
    const figure = {...captured,id:crypto.randomUUID(),version:current ? current.version + 1 : 1};
    figure.source.pages[0].meta = {...figure.source.pages[0].meta,examRevisionId:figure.id,examRender:clone(figure.render || null)};
    const image = await imageFor(figure.source,figure), url = URL.createObjectURL(new Blob([image.bytes],{type:'image/png'}));
    placement = {figure,image,url,existing:current || null,target:null};
    const row = panel.querySelector('.exam-placement'); panel.dataset.placing = 'true'; closeMenus(); row.hidden = false; row.querySelector('img').src = url;
    row.querySelector('strong').textContent = current ? '이 탭에 연결된 그림을 갱신합니다' : '삽입할 위치를 선택하세요';
    row.querySelector('[data-placement-hint]').textContent = current ? '기존 위치와 객체 크기를 유지하며 보내는 영역을 바꿉니다. 확인하면 선택한 영역으로 바뀝니다.' : '본문이나 표 셀에서 위치를 클릭한 뒤 확인하세요.';
    message(current ? '같은 탭에서 보낸 그림은 기존 그림 한 개를 갱신합니다.' : '시험지에서 그림을 넣을 위치를 클릭하세요.'); updatePlacement();
  }
  // 빈 그림 화면 → 시험지 창을 잠시 숨기고 캔버스 위에 「시험지에 넣기 · 돌아가기」 막대를 띄운다.
  function drawThenSend() {
    document.querySelector('.exam-draw-bar')?.remove();
    panel.hidden = true; syncBackground();
    const bar = document.createElement('div'); bar.className = 'exam-draw-bar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '그림 그려서 시험지에 넣기');
    bar.innerHTML = '<span>그림을 그리거나 붙여 넣은 뒤 「시험지에 넣기」를 누르세요.</span><button type="button" data-draw="back">돌아가기</button><button type="button" class="exam-primary" data-draw="send">시험지에 넣기</button>';
    // 12-10: 막대가 뜬 채 ⌥⌘3(조판)·⌥⌘2(출제) 등 다른 길로 넘어가면 막대가 조판 위에 남거나, 나중에 「돌아가기」가 조판을 출제와 함께 띄웠다.
    // 조판이나 출제 칸이 보이게 되면 막대를 거둔다(조판을 다시 띄우지 않음).
    const examShown = () => document.getElementById('exampool-sheet-workspace')?.hidden === false;
    const cleanup = () => { bar.remove(); document.removeEventListener('keydown', esc, true); watch.disconnect(); };
    const back = () => { cleanup(); panel.hidden = false; syncBackground(); };
    const watch = new MutationObserver(() => { if (bar.isConnected && (!panel.hidden || examShown())) cleanup(); });
    watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    const esc = e => { if (e.key === 'Escape' && bar.isConnected && !document.querySelector('.area-capture, .capture-overlay')) { e.preventDefault(); back(); } };
    bar.addEventListener('click', e => { const b = e.target.closest('[data-draw]'); if (!b) return;
      if (b.dataset.draw === 'back') return back();
      if (!state.get().objects.length) { bar.querySelector('span').textContent = '캔버스가 아직 비어 있습니다. 그림을 그리거나 붙여 넣은 뒤 다시 누르세요.'; return; }
      back(); void run(() => startSend()); });
    document.addEventListener('keydown', esc, true); document.body.append(bar);
  }
  async function startSend(aiRequest = null, graph = null) {
    pendingDocumentInsertion = null;
    if (window.fiveEExam) {await window.fiveEExam.returnToSource();return;}
    services.commitActiveText?.();
    if(!aiRequest && !graph && !state.get().objects.length){await open();return;}
    if (graph && (graph.pageId !== state.get().activePageId || !state.get().objects.some(object=>object.id===graph.planeId && object.type==='coordplane'))) throw new Error('그래프 작업 탭이 바뀌었습니다. 현재 탭에서 한글에 넣기를 다시 눌러주세요.');
    const captured = aiRequest ? await tabs.prepareAi(aiRequest.taskId,aiRequest.scope,{commit:false}) : await tabs.capture(null,{commit:false});
    const pageId = state.get().activePageId, wasOpen = !panel.hidden;
    panel.hidden = true; syncBackground(); tabs.closeAi();
    let graphBounds;
    if (graph) {
      await document.fonts.ready;
      graphBounds = graphSendBounds(graph.planeId);
    }
    const bounds = await new Promise(resolve => services.runAreaCapture(document.querySelector('#canvas'),state,resolve,graph ? '한글에 넣을 그래프 영역을 확인하거나 다시 드래그하세요' : '시험지에 보낼 영역을 드래그하세요',{confirmText:'넣기',purpose:'hwp',initialBounds:[...figures.values()].reverse().find(f=>f.link?.tabId===captured.link.tabId)?.render?.bounds || tabs.pageForLink(captured.link)?.meta?.examRender?.bounds || graphBounds}));
    if (!bounds) {
      if (wasOpen) {panel.hidden = false;syncBackground();}
      else if (captured.context.ai) await connectedAi?.restoreExamTask(captured.context.ai);
      return;
    }
    if (state.get().activePageId !== pageId) throw new Error('작업 탭이 바뀌었습니다. 보내기를 다시 눌러주세요.');
    const latest = await tabs.capture(captured.context.ai,{commit:false,link:captured.link});
    latest.render = {bounds,options:{includeReferenceImages:true,excludeAllImages:false}};
    if (hwpInSeparateWindow() && window.fiveEDesktop?.exam?.open) {await window.fiveEDesktop.exam.open({source:latest.source,captured:latest});return;}
    // New insertion never dispatches the linked picture's apply action.
    // Its owner tab may differ from the source-edit session kept in the background.
    if (editing) endEdit();
    if (!bridge?.input) {
      const choice = await showExamDocumentChoice();
      if (choice === 'cancel') return;
      await open();
      if (choice === 'open') {
        pendingDocumentInsertion = latest;
        panel.querySelector('#exam-hwp-file').click();
        message('문서를 열면 선택한 영역을 넣을 위치를 지정할 수 있습니다.');
        return;
      }
    }
    await preparePlacement(latest);
  }
  function graphSendBounds(planeId) {
    // 11-20 GRAPHFIX(안 1): 그래프는 어느 출력이든 한 틀 = 그래프 + 모든 라벨 + 2mm(getContentBounds가 그린 글자까지 잰다).
    // 예전에는 화면 글자 상자(선택 표시·잡기 상자 포함)를 더 합쳐 다른 출력보다 0.2mm쯤 컸다.
    const objects=state.get().objects.filter(object=>object.id===planeId || object.planeId===planeId);
    return getContentBounds({...state.get(),objects},{},2);
  }
  async function confirmPlacement() {
    if (!placement) return;
    if (figures.size >= 500) throw new Error('그림과 수정 이력은 500개까지 보관할 수 있습니다.');
    const {figure,image,existing,target} = placement;
    if (existing) bridge.replaceFigure(existing.id,image,figure.id,null,{before:figureBounds(existing,bridge.findFigure(existing.id)),after:figure.render.bounds});
    else {const scale = Math.min(1,80 / image.widthMm);bridge.insertAt(target,{id:figure.id,...image,widthMm:image.widthMm * scale,heightMm:image.heightMm * scale});}
    figures.set(figure.id,figure); tabs.markRevision(figure); cancelPlacement(); changed();
    await stableSave(); message(existing ? '연결된 그림을 갱신했습니다. 더블클릭하면 라벨을 수정합니다.' : '선택한 위치에 그림을 넣었습니다. 더블클릭하면 라벨을 수정합니다.');
  }
  // 5E 원본이 없다고 확인한 그림: 자리 → 표시(문서 판 묶음 · 원래 크기 · 자르기 · 설명). 머리말·꼬리말 그림은 속성 읽기가 비싸 문서 묶음만.
  const noSourcePictures = new Map();
  function noSourceMark(ref) {
    try {
      if (ref.headerFooter) return `${bridge.generation}:hf`;
      const p = bridge.properties(ref), q = typeof p === 'string' ? JSON.parse(p) : p;
      return [bridge.generation,q.originalWidth,q.originalHeight,q.cropLeft,q.cropTop,q.cropRight,q.cropBottom,q.description || ''].join(':');
    } catch { return null; }
  }
  async function repairLinks() {
    if (!bridge?.input || repairing) return;
    repairing = true;
    try {
      const seenTabs = new Set(), seenAssets = new Set(); let copied = 0;
      const docPics = bridge.documentPictures();
      for (let pi = 0; pi < docPics.length; pi++) {
        if (pi > 0 && pi % 6 === 0) await yieldToMain();
        const picture = docPics[pi];
        let figure = figures.get(picture.id);
        if (!figure) {
          // 1.7.3 밤샘 점검: 5E 원본이 없는 그림(한글 파일의 사진 등)은 글을 고칠 때마다(0.16초 뒤) 바이트를 통째로 복사해
          // 다시 풀어 봤다(그림 30장이면 멈출 때마다 30장). 「원본 없음」을 그 자리·그림 크기로 기억해 다시 읽지 않는다.
          const ref = picture.ref, key = pictureKey(ref), mark = noSourceMark(ref);
          if (mark && noSourcePictures.get(key) === mark) continue;
          const bytes = bridge.pictureBytes(ref);
          const recovered = readEditablePng(bytes,prepareLoadedProject);
          if (!recovered) { if (mark) noSourcePictures.set(key,mark); continue; }
          noSourcePictures.delete(key);
          figure = normalizeExamFigure(recovered); figures.set(figure.id,figure);
          if (picture.id !== figure.id) {const image = await imageFor(figure.source,figure);bridge.writeFigure(ref,image,figure.id);}
        }
        figure = normalizeExamFigure(figure); figures.set(figure.id,figure);
        if (seenTabs.has(figure.link.tabId) || seenAssets.has(figure.link.assetId)) {
          if (figures.size >= 500) throw new Error('그림 복제를 분리할 공간이 없습니다. 복제를 되돌린 뒤 작업을 새 파일로 나눠주세요.');
          const independent = forkExamFigure(figure), image = await imageFor(independent.source,independent);
          bridge.writeFigure(picture.ref,image,independent.id); figures.set(independent.id,independent); copied++;
        } else {seenTabs.add(figure.link.tabId);seenAssets.add(figure.link.assetId);}
      }
      { const live = new Set(docPics.map(picture => pictureKey(picture.ref))); for (const key of noSourcePictures.keys()) if (!live.has(key)) noSourcePictures.delete(key); }
      if (copied) {stamp++;bridge.deps.eventBus.emit('document-changed');message('복제한 그림을 독립된 5E 작업 탭으로 분리했습니다.');}
      renderFigures();
    } finally {repairing = false;}
  }
  function documentChanged(info = {}) {
    updatePlacement(); scheduleSave();
    maintenancePending = true;
    // 12-08 성능 개선: 일반 글자 입력(document-mutated)마다 그림 28장 전체 WASM 스캔을 돌리지 않는다.
    // 구조/그림 변경(document-changed) 때만 450ms 디바운스로 실행하고, 글자 입력은 저장 시점에 한 번 정리한다.
    // 12-09: 글자 입력이 앞서 잡힌 구조 변경 정리(450ms)를 지우지 않게 하고, 조합 중 미룬 구조 변경은 조합이 끝나면 다시 잡는다.
    if (info?.mutatedOnly) return;
    structuralPending = true;
    clearTimeout(maintenanceTimer);
    if (!compositionActive()) maintenanceTimer = setTimeout(() => void maintainDocument(), 450);
  }
  async function maintainDocument() {
    clearTimeout(maintenanceTimer);
    if (compositionActive() || initializing) return;
    await repairPromise;
    if (!maintenancePending || compositionActive()) return;
    maintenancePending = false; structuralPending = false;
    repairPromise = repairLinks().catch(error => message(error.message,true)).finally(() => {repairPromise = null;});
    await repairPromise;
    // An asynchronous image repair can overlap another native edit.
    if (maintenancePending && !compositionActive()) documentChanged();
  }
  function scheduleFigures() {
    if (figureFrame || compositionActive() || maintenancePending) return;
    figureFrame = requestAnimationFrame(() => {
      figureFrame = 0;
      if (!compositionActive() && !maintenancePending) renderFigures();
    });
  }
  function currentSourceRender(){
    const page=editing&&tabs.pageForLink(editing.figure.link);
    return clone(page?.meta?.examDraftRender || editing?.figure.render);
  }
  function sourceAiPreview(){const panel=document.querySelector('#ai-image-panel:not([hidden])');return panel&&[...panel.querySelectorAll('[data-ai-previews] .ai-preview-stage > img')].find(img=>img.getClientRects().length);}
  function sourceViewport(){const image=sourceAiPreview(),r=(image?.closest('.ai-image-pane') || document.querySelector('#canvas'))?.getBoundingClientRect();return r&&{x:r.x,y:r.y,w:r.width,h:r.height};}
  function sourceGeometry(){
    const image=sourceAiPreview();if(image){
      const r=image.getBoundingClientRect(),badge=image.closest('.ai-preview-stage')?.querySelector('[data-ai-graph-edit]');
      const headingBottom=badge?.getClientRects().length?Math.min(r.y,badge.getBoundingClientRect().top):r.y;
      return{x:r.x,y:r.y,w:r.width,h:r.height,headingBottom};
    }
    const c=document.querySelector('#canvas'),m=c?.getScreenCTM(),b=currentSourceRender()?.bounds;if(!m||!b)return null;
    const p=new DOMPoint(b.x,b.y).matrixTransform(m);return{x:p.x,y:p.y,w:b.w*m.a,h:b.h*m.d};
  }
  // Full floating text widgets occlude the source handles just like dialogs.
  // Keep direct inline label inputs available on the source canvas.
  const sourceBlockers='dialog,.modal-overlay,[role="dialog"],.unified-text-editor';
  function syncSourceControls(){
    const ownerPage=editing&&tabs.pageForLink(editing.figure.link);
    const aiTask=connectedAi?.activeExamTask?.();
    const aiVisible=!!document.querySelector('#ai-image-panel:not([hidden])');
    const wrongAi=aiVisible && (!editing?.aiContext || !aiTask || aiTask.scope!==editing.aiContext.scope || aiTask.taskId!==editing.aiContext.taskId);
    const blocking=[...document.querySelectorAll(sourceBlockers)].some(element=>
      element!==panel && !element.closest('[data-ai-workflow],#rhwp-exam-workspace')
      && !element.closest('[hidden],[inert]') && element.getClientRects().length && getComputedStyle(element).visibility!=='hidden');
    if(!editing || editing.remote || aiVisible || !panel.hidden || ownerPage?.id!==state.get().activePageId || wrongAi || blocking){sourceRegion.hide();regionInspector.hidden=true;return;}
    const render=currentSourceRender();if(!render?.bounds)return;
    const toolbarBottom=document.querySelector('.canvas-toolbar')?.getBoundingClientRect().bottom || 0;
    document.body.style.setProperty('--exam-source-toolbar-bottom',`${toolbarBottom}px`);
    const aiPreview=sourceAiPreview();sourceRegion.root.classList.toggle('exam-source-ai',!!aiPreview);
    sourceRegion.show({inside:!!aiPreview,bounds:aiPreview?null:render.bounds,name:tabs.pageForLink(editing.figure.link)?.name || editing.figure.name,geometry:sourceGeometry,viewport:sourceViewport});
    regionInspector.hidden=!!aiPreview;
    regionInspector.querySelector('[data-region-undo]').disabled=busy||!editing.regionUndo?.length;regionInspector.querySelector('[data-region-redo]').disabled=busy||!editing.regionRedo?.length;
    const b=render.bounds,base=editing.baseBounds || b;
    const padding={left:base.x-b.x,right:b.x+b.w-base.x-base.w,top:base.y-b.y,bottom:b.y+b.h-base.y-base.h};
    for(const input of regionInspector.querySelectorAll('input'))if(document.activeElement!==input)input.value=Number((input.dataset.sourceRegion?b[input.dataset.sourceRegion]:padding[input.dataset.sourcePadding]).toFixed(3));
  }
  function scheduleSourcePosition(){if(editing&&!sourcePositionFrame)sourcePositionFrame=requestAnimationFrame(()=>{sourcePositionFrame=0;syncSourceControls();});}
  window.addEventListener('resize',scheduleSourcePosition);
  // Modal creation and dismissal must immediately suspend the source handles.
  // 12-02: 캔버스 장면을 다시 그린 기록(노드 수백 개)은 모달과 관계없다 — 노드마다 matches·querySelector를 돌지 않는다.
  new MutationObserver(all=>{
    const records=withoutCanvasRecords(all);
    if(records.some(record=>record.type==='childList'
      ? [...record.addedNodes,...record.removedNodes].some(node=>node.nodeType===1 && (node.matches(sourceBlockers) || node.querySelector(sourceBlockers)))
      : record.target.matches(sourceBlockers)))scheduleSourcePosition();
  }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','style','class']});
  new ResizeObserver(scheduleSourcePosition).observe(document.querySelector('#canvas'));
  document.addEventListener('scroll',scheduleSourcePosition,true);
  let aiSourceObserver,aiSourceResizeObserver,aiSourcePanel;
  function observeSourceAi(){
    const panel=document.querySelector('#ai-image-panel');
    if(panel&&panel!==aiSourcePanel){
      aiSourceObserver?.disconnect();aiSourceResizeObserver?.disconnect();
      aiSourcePanel?.removeEventListener('transitionend',scheduleSourcePosition);
      aiSourcePanel?.removeEventListener('animationend',scheduleSourcePosition);
      aiSourcePanel=panel;
      const observed=new WeakSet();aiSourceResizeObserver=new ResizeObserver(scheduleSourcePosition);
      const observePreviews=()=>{
        for(const element of panel.querySelectorAll('.ai-image-pane,.ai-preview-stage > img')){
          if(!observed.has(element)){observed.add(element);aiSourceResizeObserver.observe(element);}
        }
      };
      aiSourceObserver=new MutationObserver(()=>{observePreviews();scheduleSourcePosition();});
      aiSourceObserver.observe(panel,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','data-ai-selected-candidate-id','data-ai-layout']});
      panel.addEventListener('transitionend',scheduleSourcePosition);
      panel.addEventListener('animationend',scheduleSourcePosition);
      observePreviews();
    }
  }
  observeSourceAi();
  window.addEventListener('5e:ai-workspace-activate',()=>{observeSourceAi();scheduleSourcePosition();});
  function updateSourceRegion(bounds,layout,record=true){
    if(!editing || editing.remote)throw new Error('편집 중인 그림이 없습니다.');validRegion(bounds);
    const page=tabs.pageForLink(editing.figure.link);if(!page || page.id!==state.get().activePageId)throw new Error('연결된 작업 탭을 선택해주세요.');
    if(record){(editing.regionUndo ||= []).push(currentSourceRender());editing.regionRedo=[];}
    const render={...currentSourceRender(),bounds:clone(bounds),...(layout?{layout:clone(layout),layoutDraft:true}:{})};validateFigureRender(render);
    state.update(()=>{page.meta={...page.meta,examDraftRender:render};});syncSourceControls();
  }
  function undoSourceRegion(redo=false){if(!editing || busy)return;const from=redo?editing.regionRedo:editing.regionUndo;if(!from?.length)return;const next=from.pop();(redo?(editing.regionUndo ||= []):(editing.regionRedo ||= [])).push(currentSourceRender());const page=tabs.pageForLink(editing.figure.link);validateFigureRender(next);state.update(()=>{page.meta={...page.meta,examDraftRender:clone(next)};});syncSourceControls();}
  regionInspector.querySelector('[data-region-undo]').onclick=()=>undoSourceRegion();regionInspector.querySelector('[data-region-redo]').onclick=()=>undoSourceRegion(true);
  regionInspector.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.stopPropagation();undoSourceRegion(e.shiftKey);}});
  regionInspector.addEventListener('change',e=>{
    const input=e.target;if(!input.matches('input') || busy)return;
    try{const b=currentSourceRender().bounds,k=input.dataset.sourceRegion,value=Number(input.value);if(!Number.isFinite(value)||input.value==='')throw new Error('영역 값을 확인해주세요.');
      if(k)b[k]=value;else{const base=editing.baseBounds||b,p={left:base.x-b.x,right:b.x+b.w-base.x-base.w,top:base.y-b.y,bottom:b.y+b.h-base.y-base.h};p[input.dataset.sourcePadding]=value;Object.assign(b,{x:base.x-p.left,y:base.y-p.top,w:base.w+p.left+p.right,h:base.h+p.top+p.bottom});}updateSourceRegion(b);
    }catch(error){message(error.message,true);syncSourceControls();}
  });
  regionInspector.querySelector('[data-source-recrop]').onclick=()=>void run(async()=>{
    const owner=editing,render=currentSourceRender();if(!owner)return;
    const bounds=await new Promise(resolve=>services.runAreaCapture(document.querySelector('#canvas'),state,resolve,'기존 영역을 옮기거나 다시 드래그하세요',{confirmText:'넣기',purpose:'hwp',initialBounds:render.bounds}));
    if(bounds && editing===owner)updateSourceRegion(bounds);
  });
  regionInspector.querySelector('[data-source-settings]').onclick=e=>openPictureSettings(e.currentTarget,true);
  function syncPictureControls(){
    if(!bridge || panel.hidden || editing || inlineSession || placement){nativeRegion.hide();selectedRegionKey='';return;}
    const ref=bridge.input?.cursor?.getSelectedPictureRef();if(ref?.type!=='image'){nativeRegion.hide();selectedRegionKey='';return;}
    const id=bridge.figureId(ref),figure=figures.get(id),key=`${bridge.generation}:${bridge.revision}:${pictureKey(ref)}:${id}`;
    if(key===selectedRegionKey && nativeRegion.session){nativeRegion.position();return;}
    selectedRegionKey=key;
    nativeRegion.show({ref,id,generation:bridge.generation,bounds:null,geometry:()=>bridge.figureGeometry(ref),viewport:()=>bridge.figureViewport(ref)});
    nativeRegion.setFitMode(pictureFitMode(id,ref));
  }
  function openPictureSettings(anchor,source=false){
    const session=source?editing:nativeRegion.session;if(!session)return;
    const ref=session.ref,layout=source?(currentSourceRender().layout || (ref?bridge.pictureLayout(ref):DEFAULT_PICTURE_LAYOUT)):bridge.pictureLayout(ref);
    pictureSettings.open(layout,anchor,{source,owner:session,ref,id:source?editing.id:session.id,generation:bridge?.generation,revision:bridge?.revision,inlineAlignment:!ref || !!bridge.paragraphTarget(ref)});
  }
  async function applyLayout(layout,context){
    if(context.source){if(editing!==context.owner)throw new Error('편집 연결이 바뀌었습니다.');updateSourceRegion(currentSourceRender().bounds,layout);return;}
    if(context.generation!==bridge.generation || context.revision!==bridge.revision || bridge.figureId(context.ref)!==context.id)throw new Error('그림이 바뀌었습니다. 설정을 다시 열어주세요.');
    bridge.applyPictureLayout(context.ref,layout);changed();bridge.selectPicture(context.ref);message('그림 배치 설정을 적용했습니다.');
  }
  // 문서 그림 하나 → PNG(시험지에 놓인 폭으로 pHYs를 적어 한글에 다시 넣어도 같은 크기). JPEG·BMP 등도 PNG로 바꾼다.
  async function foreignPicturePng(ref) {
    const raw = new Uint8Array(bridge.pictureBytes(ref));
    const image = await decodePicture(new Blob([raw], { type: bridge.pictureMime(ref) || 'image/png' }))
      .catch(() => { throw new Error('이 그림 형식은 PNG로 바꿀 수 없습니다.'); });
    const width = image.width || image.naturalWidth, height = image.height || image.naturalHeight;
    try {
      if (!(width > 0 && height > 0) || width > 32767 || height > 32767 || width * height > 40000000) throw new Error('그림이 너무 커서 PNG로 저장하지 못했습니다.');
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      canvas.getContext('2d').drawImage(image, 0, 0);
      const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('그림이 너무 커서 PNG로 저장하지 못했습니다.')), 'image/png'));
      canvas.width = 0; canvas.height = 0;
      let props = {}; try { const p = bridge.properties(ref); props = typeof p === 'string' ? JSON.parse(p) : p || {}; } catch { }
      const widthInch = Number(props.width) / 7200;// HWPUNIT: 1인치 = 7200
      const dpi = widthInch > 0 ? Math.max(72, Math.min(2400, width / widthInch)) : 300;
      return new Blob([insertPngPhys(await blob.arrayBuffer(), dpi)], { type: 'image/png' });
    } finally { image.close?.(); }
  }
  async function decodePicture(blob) {
    try {return await createImageBitmap(blob);} catch {
      const image=new Image(),url=URL.createObjectURL(blob);
      try {await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('그림 형식을 읽지 못했습니다.'));image.src=url;});return image;}
      finally {URL.revokeObjectURL(url);}
    }
  }
  function syncSourceCrop() {
    const canvas=document.querySelector('#canvas');if(!canvas)return;
    let group=canvas.querySelector('#exam-source-crop');
    if(!group){group=document.createElementNS('http://www.w3.org/2000/svg','g');group.id='exam-source-crop';group.setAttribute('pointer-events','none');canvas.append(group);}
    const page=state.get().pages.find(page=>page.id===state.get().activePageId),bounds=(page?.meta?.examDraftRender || page?.meta?.examRender)?.bounds;
    canvas.querySelector('#exam-source-crop-fill')?.remove();group.replaceChildren();
    // Saved output bounds are metadata, not a permanent canvas selection.
    // Show the frame only in the live linked-picture editing session.
    if(!editing || !panel.hidden || !state.get().objects.length || !page?.meta?.examLink || !bounds)return;
    const fill=document.createElementNS('http://www.w3.org/2000/svg','rect');fill.id='exam-source-crop-fill';for(const[k,v]of Object.entries({x:bounds.x,y:bounds.y,width:bounds.w,height:bounds.h,fill:'#fff','pointer-events':'none'}))fill.setAttribute(k,v);canvas.insertBefore(fill,canvas.querySelector('#scene'));
    const rect=document.createElementNS('http://www.w3.org/2000/svg','rect');
    for(const [key,value]of Object.entries({x:bounds.x,y:bounds.y,width:bounds.w,height:bounds.h,fill:'none',stroke:'#6ba4f8','stroke-width':1.5,'stroke-dasharray':'6 4','vector-effect':'non-scaling-stroke'}))rect.setAttribute(key,value);
    group.append(rect);
  }
  // 그림 편집을 열면 그림 전체가 편집 막대 아래 캔버스의 약 80%에 들어오게 가운데로(10-24 지적 19).
  // 예전에는 보낼 때 저장한 보기 상자(그림 테두리 그대로)를 되살려 그림이 화면 끝까지 차고 편집 막대에 가렸다.
  function fitEditView(b) {
    // 편집 막대(「… 편집 중 · 문서에 반영 · 돌아가기」)는 그림 테두리 위에 붙어 다닌다 → 막대 높이만큼 위에 자리를 두고 함께 가운데.
    const barBox = bar && !bar.hidden ? bar.getBoundingClientRect() : null, top = barBox?.height ? barBox.height + 8 : 0;
    fitViewToBounds(state, b, { fill: 0.8, top });
  }
  function figureBounds(figure,ref) {
    const a=getAnnotationPage(figure.source).artboard;
    const original=(!figure.nativeCropIncluded && figure.render?.bounds) || {x:-a.w/2,y:-a.h/2,w:a.w,h:a.h};
    const region=bridge.pictureSourceRegion(ref),props=bridge.properties(ref);
    // Older replacements reset crop endpoints to the shape's size, even
    // though the display PNG already contained figure.render.bounds. When
    // native crop UI reports no crop and exactly that old reset is present,
    // recover the saved export bounds instead of cropping the source twice.
    const legacyReset=!figure.nativeCropIncluded && figure.render?.bounds && region.nativeSize &&
      region.l===0 && region.t===0 && (region.r<region.w || region.b<region.h) &&
      region.r===props.originalWidth && region.b===props.originalHeight &&
      ['cropLeft','cropTop','cropRight','cropBottom'].every(key=>!props[key]);
    return legacyReset ? clone(original) : bridge.cropBounds(ref,original);
  }
  async function inlinePreview(source,bounds,options={},excludeLabels=true) {
    const {active}=prepareLoadedProject(clone(source));
    if(excludeLabels)active.objects=active.objects.filter(object=>object.type!=='labeler');
    if(bounds.w/25.4*150*bounds.h/25.4*150>40000000 || bounds.w<=0 || bounds.h<=0)throw new Error('그림 영역이 너무 큽니다. 영역을 줄여주세요.');
    await ensureEmbeddedFonts();
    const {canvas}=await rasterizeExportCanvas({...state.get(),...active},{dpi:150,bounds,options});
    return canvas.toDataURL('image/png');
  }
  async function annotationRequest(kind,figure,extra={}) {
    if(window.fiveEExam)return window.fiveEExam.annotations({kind,figure,...extra});
    if(kind==='read')return tabs.readAnnotations(figure);
    if(kind==='patch')return tabs.patchAnnotations(figure,extra.baseline,extra.edited,{render:extra.render});
    await tabs.markAnnotationRevision(figure);return {labels:annotationsFor(figure.source)};
  }
  async function beginInline(id,ref=null) {
    if(editing)return;
    await flushInline(true);await closeInline();refreshFigureNames();
    const figure=figures.get(id);
    // 11-11: 예전에 넣은 그림의 선 없는 AI 라벨(글자 객체)도 열 때 지시선 라벨로 바꿔 이 창에서 고칠 수 있게 한다.
    if(figure){try{let changed=0;try{changed+=convertTextLabelsToLabelers(figure.source,nativeLabelCenter);}catch{}
      const tabPage=tabs.pageForLink?.(figure.link);if(tabPage?.objects){try{changed+=convertTextLabelsToLabelers(tabPage,nativeLabelCenter);}catch{}}
      if(changed)scheduleSave?.();}catch{}}
    if(!figure){if(ref)return registerPicture(ref,'inline');throw new Error('시험지에서 그림을 선택해주세요.');}
    const target=ref || bridge.findFigure(id);if(!target)throw new Error('시험지에서 그림을 찾지 못했습니다.');
    cancelPlacement();await services.whenReady?.();await aiReady;
    const prepared=normalizeExamFigure(figure);
    prepared.render={...figure.render,bounds:figureBounds(figure,target),options:figure.render?.options || {includeReferenceImages:true,excludeAllImages:false}};
    const reading=await annotationRequest('read',prepared),render=reading.render || prepared.render;
    const recovery=inlineRecoveries.get(id),shownRender=recovery?.render || render;
    if(bridge.figureId(target)!==id)throw new Error('문서의 그림이 바뀌었습니다. 다시 선택해주세요.');
    inlineFailure=null;inlineQueue=Promise.resolve();
    inlineSession={id,figure:prepared,ref:target,generation:bridge.generation,baseline:clone(reading.draft),render:clone(shownRender)};
    const opening=inlineSession;
    nativeRegion.hide();pictureSettings.close();
    // Raster preparation overlaps the camera, but a failed/stale preparation
    // must also restore the view instead of leaving a half-open edit session.
    // 11-06: 그림이 떠올라 따로 창에서 고치므로 문서를 확대하지 않는다(어두운 막 뒤에서 확대하던 시간을 없앰).
    const [preview,camera]=await Promise.allSettled([inlinePreview(prepared.source,shownRender.bounds,shownRender.options),Promise.resolve(null)]);
    opening.view=camera.status==='fulfilled'?camera.value:null;
    if(preview.status==='rejected'||camera.status==='rejected'||inlineSession!==opening||opening.generation!==bridge.generation||bridge.figureId(target)!==id){
      if(inlineSession===opening)await closeInline();
      throw preview.reason || camera.reason || new Error('문서의 그림이 바뀌었습니다. 다시 선택해주세요.');
    }
    const baseUrl=preview.value;
    // 11-06 결정 11-05e: 두 번 누르면 다섯 도구 편집기가 그 자리에 뜬다. 그림 안에 그래프 객체가 있으면 바로 그래프 창을 연다.
    const page0=getAnnotationPage(prepared.source),graphFigure=page0.objects.some(object=>object.type==='coordplane');
    opening.graph=graphFigure;
    inlineEditor.open({simple:false,graph:graphFigure,restored:!!page0.meta?.examRestoredFrom,bridge,ref:target,labels:recovery?.edited || reading.draft,bounds:shownRender.bounds,baseUrl,recovery:!!recovery,layers:page0.layers,layerId:page0.layers.find(layer=>layer.visible!==false)?.id || 1});
    inlineEditor.position();
    message(recovery ? '보관한 라벨 초안입니다. 적용하면 원본 라벨을 이 초안으로 교체합니다.' : graphFigure ? '그래프 그림입니다 · 고치려면 왼쪽 빛나는 「그래프 편집」을 누르세요(적용하면 같은 자리에 바뀝니다).' : '그림을 그 자리에서 고칩니다 — AI 변환 · 복원 · 텍스트 · 라벨러 · 자르기. 적용하면 같은 자리·같은 크기로 바뀝니다.');
    // 11-11 사용자: 그래프 그림을 열자마자 그래프 편집기를 저절로 띄우지 않는다 — 보고 확인한 뒤 「그래프 편집」을 직접 누른다(단추를 눈에 띄게).
    void recovery;
  }
  function queueInlineChange(labels,bounds) {
    const session=inlineSession;if(!session)return;
    const render={...session.render,bounds:clone(bounds),options:clone(session.render.options)},edited=clone(labels);
    workspaceStamp++;scheduleSave();
    inlineQueue=inlineQueue.then(async()=>{
      if(inlineFailure)throw inlineFailure;
      if(session.generation!==bridge.generation || bridge.figureId(session.ref)!==session.id)throw new Error('시험지의 그림이 바뀌었습니다. 라벨 편집을 다시 열어주세요.');
      const result=await annotationRequest('patch',session.figure,{baseline:session.baseline,edited,render});
      session.baseline=clone(result.labels);session.render=render;
      inlineRecoveries.delete(session.id);
    }).catch(error=>{inlineFailure=error;inlineRecoveries.set(session.id,{id:session.id,baseline:clone(session.baseline),edited,render});message(`${error.message} 라벨 초안은 별도로 보관합니다.`,true);});
  }
  async function flushInline(allowFailure=false) {
    inlineEditor.flush?.();await inlineQueue;if(inlineFailure && !allowFailure)throw inlineFailure;
  }
  async function closeInline() {const view=inlineSession?.view;inlineEditor.close();inlineSession=null;inlineFailure=null;inlineQueue=Promise.resolve();await bridge?.restoreFigureView(view);}
  async function refreshInline() {
    const session=inlineSession;if(!session || busy || inlineFailure || inlineEditor.drag || document.activeElement?.matches('#exam-inline-editor input,#exam-inline-editor textarea'))return;
    await inlineQueue;if(inlineSession!==session)return;
    const reading=await annotationRequest('read',session.figure);
    if(inlineSession!==session || JSON.stringify(session.baseline)===JSON.stringify(reading.draft))return;
    session.baseline=clone(reading.draft);inlineEditor.setLabels(reading.draft);
    message('원본 편집기의 라벨 수정을 이 화면에도 반영했습니다.');
  }
  async function inlineAction(name) {
    if(!inlineSession)return;
    await flushInline(name==='close' || name==='original');const session=inlineSession;
    if(name==='close'){const failed=!!inlineFailure;await closeInline();scheduleSave();message(failed ? '원본 변경으로 반영하지 못한 라벨은 프로젝트의 초안으로 보관했습니다. 다시 열어 확인하세요.' : '라벨 수정은 작업 탭에 남아 있습니다.');return;}
    if(name==='original'){const {id,ref}=session;await closeInline();await beginEdit(id,ref,{float:true});return;}/* 11-11: 자세히 = 한글 위에 뜨는 5E_image 창(5E_image로 넘어가지 않음) */
    // 11-06: 복원 = AI 그래프 복원 작업대(이 그림을 원본으로). 이미 그래프 객체인 그림은 그래프 편집 창.
    if(name==='restore')return session.graph ? inlineGraph(session) : inlineAi(session,'graph');
    if(name==='revert')return inlineRevert(session);
    if(name==='ai')return inlineAi(session,'image');
    if(name==='crop') {
      const page=getAnnotationPage(session.figure.source),a=page.artboard,current=session.render.bounds,content=getContentBounds(page,session.render.options,3);
      const boxes=[{x:-a.w/2,y:-a.h/2,w:a.w,h:a.h},current,...(content?[content]:[])],x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
      const full={x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x,h:Math.max(...boxes.map(b=>b.y+b.h))-y};
      const source=mergeAnnotationPatch(session.figure.source,annotationsFor(session.figure.source),session.baseline);
      const sourceUrl=await inlinePreview(source,full,session.render.options,false);
      const bounds=await chooseInlineCrop({sourceUrl,fullBounds:full,initialBounds:session.render.bounds});
      if(!bounds)return;
      const url=await inlinePreview(session.figure.source,bounds,session.render.options);
      inlineEditor.setBounds(bounds,url);queueInlineChange(inlineEditor.snapshot(),bounds);await flushInline();return;
    }
    if(name!=='apply')return;
    if(JSON.stringify(inlineEditor.snapshot())!==JSON.stringify(session.baseline)){queueInlineChange(inlineEditor.snapshot(),inlineEditor.bounds);await flushInline();}
    const appliedLabels=clone(session.baseline),appliedRender=clone(session.render),appliedLayout=appliedRender.layoutDraft?clone(appliedRender.layout):undefined;delete appliedRender.layoutDraft;
    if(session.generation!==bridge.generation || bridge.figureId(session.ref)!==session.id)throw new Error('시험지의 그림이 바뀌었습니다. 다시 선택해주세요.');
    if(figures.size>=500)throw new Error('그림 수정 이력을 500개까지 보관할 수 있습니다.');
    const source=mergeAnnotationPatch(session.figure.source,annotationsFor(session.figure.source),appliedLabels),nextId=crypto.randomUUID();
    const figure={...session.figure,id:nextId,version:session.figure.version+1,source,render:appliedRender,nativeCropIncluded:false,editScope:'annotations'};
    const page=getAnnotationPage(source);page.meta={...page.meta,examRevisionId:nextId,examRender:clone(figure.render)};delete page.meta.examDraftRender;
    const image=await imageFor(source,figure);
    // Check the primary label snapshot once more before touching the HWP image.
    await annotationRequest('patch',session.figure,{baseline:appliedLabels,edited:appliedLabels,render:session.render});
    if(session.generation!==bridge.generation || bridge.figureId(session.ref)!==session.id)throw new Error('시험지의 그림이 바뀌었습니다. 다시 선택해주세요.');
    const props=bridge.properties(session.ref),fixed=JSON.stringify(appliedRender.bounds)===JSON.stringify(session.figure.render.bounds) && !['cropLeft','cropTop','cropRight','cropBottom'].some(key=>props[key]);
    if(fixed)bridge.transaction('replace-labels',()=>{const result=bridge.writeFigure(session.ref,image,nextId);if(appliedLayout)bridge.writePictureLayout(session.ref,appliedLayout);return result;});
    else bridge.replaceFigure(session.id,image,nextId,session.ref,{before:session.figure.render.bounds,after:appliedRender.bounds,layout:appliedLayout});
    figures.set(nextId,figure);
    await closeInline();await annotationRequest('revision',figure);changed();await stableSave();
    message('같은 그림에 라벨 수정을 반영했습니다.');
  }
  // ── 11-06 결정 11-05e: 그 자리 편집 — 그림 원본(figure.source)을 바꿔 같은 자리·같은 폭으로 바꿔 끼운다(한글 되돌리기 한 번).
  function figurePageSource(session){
    const source=mergeAnnotationPatch(clone(session.figure.source),annotationsFor(session.figure.source),inlineEditor.snapshot?.() || session.baseline);
    return {source,page:getAnnotationPage(source)};
  }
  function editingDraft(page,bounds){
    // 그래프 창은 이 초안만 고친다(취소하면 아무것도 안 바뀜). 새 그래프는 보던 영역 가운데에 놓인다.
    const layerId=page.layers?.find(layer=>layer.visible!==false)?.id || page.layers?.[0]?.id || 1;
    const draft={objects:clone(page.objects),groups:clone(page.groups || []),layers:clone(page.layers || []),artboard:clone(page.artboard),viewBox:{x:bounds.x,y:bounds.y,w:bounds.w,h:bounds.h},
      activeLayerId:layerId,activePageId:page.id,undoStack:[],redoStack:[],selectedIds:[],targetedId:null,activeTool:'V'};
    return {draft,state:{get:()=>draft,update:fn=>fn(draft)}};
  }
  // 11-11: 바꿔 넣기 전 그림의 문서 속 크기(되돌릴 때 정확히 그 크기로).
  function nativeSizeOf(ref){try{const p=bridge.properties(ref);return p?.width>0&&p?.height>0?{width:p.width,height:p.height}:null;}catch{return null;}}
  async function applyInPlaceSource(session,source,bounds,scope,note,nativeSize=null){
    if(session.generation!==bridge.generation || bridge.figureId(session.ref)!==session.id)throw new Error('시험지의 그림이 바뀌었습니다. 다시 선택해주세요.');
    if(figures.size>=500)throw new Error('그림 수정 이력을 500개까지 보관할 수 있습니다.');
    if(!(bounds?.w>0 && bounds?.h>0))throw new Error('그림 영역을 찾지 못했습니다.');
    const nextId=crypto.randomUUID(),render={...clone(session.render),bounds:clone(bounds)};delete render.layoutDraft;
    const figure={...session.figure,id:nextId,version:session.figure.version+1,source,render,nativeCropIncluded:false,editScope:scope};
    const page=getAnnotationPage(source);page.meta={...page.meta,examRevisionId:nextId,examRender:clone(render)};delete page.meta.examDraftRender;
    const image=await imageFor(source,figure);
    if((!session.detached && inlineSession!==session) || session.generation!==bridge.generation || bridge.figureId(session.ref)!==session.id)throw new Error('시험지의 그림이 바뀌었습니다. 다시 선택해주세요.');
    // 폭과 자리는 그대로, 높이만 새 그림 비율로(같은 자리·같은 크기).
    bridge.replaceFigure(session.id,image,nextId,session.ref,null,nativeSize);
    figures.set(nextId,figure);
    if(!session.detached || inlineSession)await closeInline();changed();
    try{await stableSave();message(note);}catch(error){message(`그림을 바꿨지만 자동 저장에 실패했습니다. 작업 저장을 다시 눌러주세요. ${error.message}`,true);}
    return figure;
  }
  async function figureRaster(session,source){
    const {active}=prepareLoadedProject(clone(source));
    await ensureEmbeddedFonts();
    const {canvas}=await rasterizeExportCanvas({...state.get(),...active},{dpi:200,bounds:session.render.bounds,options:session.render.options || {}});
    return {data:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height,name:`${session.figure.name || '시험지 그림'} 원본`};
  }
  async function inlineGraph(session){
    await flushInline();const {source,page}=figurePageSource(session);
    const plane=page.objects.find(object=>object.type==='coordplane');
    const {draft,state:draftState}=editingDraft(page,session.render.bounds);
    const before=new Set(page.objects.map(object=>object.id));
    const reference=plane ? null : await figureRaster(session,source);
    const {openGraphModal}=await import('./graph/graph-modal.js?v=1.7.0-four-session-integration');
    message(plane ? '그래프 창에서 고친 뒤 「적용」을 누르면 같은 자리에 바뀝니다.' : '원본 그림을 깔고 축·곡선을 맞춘 뒤 「적용」을 누르면 이 그림이 그래프 객체로 바뀝니다.');
    const applied=await new Promise(resolve=>{let done=false;
      openGraphModal(plane?.id || null,'coord',{state:draftState,title:plane?'그래프 편집':'그래프로 복원',confirmLabel:'적용',...(reference?{traceReference:reference}:{}),onApply:()=>{done=true;resolve(true);},onClose:()=>{if(!done)resolve(false);}});});
    if(!applied || inlineSession!==session){if(inlineSession===session)message('그래프 편집을 그만두었습니다.');return;}
    let objects=draft.objects;
    const next=clone(source),nextPage=getAnnotationPage(next);
    if(!plane){
      // 복원: 새로 만든 그래프 객체만 남기고, 원래 그림은 「그림으로 되돌리기」용으로 붙여 둔다.
      const made=objects.filter(object=>!before.has(object.id));
      if(!made.some(object=>object.type==='coordplane'))throw new Error('그래프를 만들지 못했습니다. 그래프 창에서 다시 시도하세요.');
      nextPage.meta={...nextPage.meta,examRestoredFrom:{objects:clone(page.objects),groups:clone(page.groups || []),bounds:clone(session.render.bounds),nativeSize:nativeSizeOf(session.ref)}};
      objects=made;nextPage.groups=clone((draft.groups || []).filter(group=>group.memberIds?.every(id=>made.some(object=>object.id===id))));
    } else nextPage.groups=clone(draft.groups || []);
    nextPage.objects=clone(objects);
    const bounds=getContentBounds({...state.get(),...nextPage,objects:nextPage.objects},session.render.options || {},2);
    return applyInPlaceSource(session,next,bounds,plane?'inline-graph':'inline-restore',plane?'그래프를 고쳐 같은 자리에 반영했습니다 · 실행 취소 ⌘Z':'그림을 그래프 객체로 복원했습니다 · 「그림으로 되돌리기」로 돌아갈 수 있습니다 · 실행 취소 ⌘Z');
  }
  async function inlineRevert(session){
    await flushInline();const {source,page}=figurePageSource(session),saved=page.meta?.examRestoredFrom;
    if(!saved)throw new Error('되돌릴 원래 그림이 없습니다.');
    const next=clone(source),nextPage=getAnnotationPage(next);
    nextPage.objects=clone(saved.objects);nextPage.groups=clone(saved.groups || []);
    const meta={...nextPage.meta};delete meta.examRestoredFrom;nextPage.meta=meta;
    return applyInPlaceSource(session,next,saved.bounds,'inline-revert','복원하기 전 그림으로 되돌렸습니다 · 실행 취소 ⌘Z',saved.nativeSize);
  }
  async function inlineAi(session,kind='image'){
    // 11-06: 5E_image로 넘어가지 않는다 — 한글 위에 AI 작업대(이미지 변환 / 그래프 복원)를 이 그림을 원본으로 열고,
    // 결과를 「이 자리에 넣기」하면 같은 자리·같은 폭으로 바뀐다(applyAiInPlace). 원래 그림은 「그림으로 되돌리기」용으로 붙여 둔다.
    await flushInline();const {id}=session,{source}=figurePageSource(session);
    // 11-11: 이 그림에 이어진 같은 종류의 AI 작업이 있으면 그것을 연다(같은 그림 작업이 겹치지 않게).
    const existing=connectedAi?.hwpTaskForFigure?.(id,kind==='graph'?'graph':'image');if(existing){await closeInline();await connectedAi.openHwpTask(existing);return;}
    const reference=await figureRaster(session,source);
    await closeInline();
    window.dispatchEvent(new CustomEvent('5e:ai-open-reference',{detail:{reference:{dataUrl:reference.data,name:reference.name,sourceKind:'exam-figure'},conversionKind:kind,hwpTarget:{figureId:id,generation:bridge.generation,label:session.figure?.name || '그림'}}}));
    message(kind==='graph' ? '그래프 창에서 복원한 뒤 「한글 파일에 넣기」를 누르면 이 그림이 그래프 객체로 바뀝니다.' : 'AI 이미지 창에서 다시 그린 뒤 「한글 파일에 넣기」를 누르면 이 그림 자리에 같은 폭으로 바뀝니다.');
  }
  async function applyAiInPlace(detail){
    const id=detail?.target?.figureId,figure=id&&figures.get(id),ref=id&&bridge?.findFigure(id);
    if(!figure||!ref)throw new Error('바꿀 그림을 시험지에서 찾지 못했습니다. 그림을 다시 두 번 눌러 AI 작업을 여세요.');
    if(editing||inlineSession)await closeInline();
    const prepared=normalizeExamFigure(figure);
    const render={...figure.render,bounds:figureBounds(figure,ref),options:figure.render?.options || {includeReferenceImages:true,excludeAllImages:false}};
    const session={id,figure:prepared,ref,generation:bridge.generation,render,detached:true};
    const source=clone(prepared.source),page=getAnnotationPage(source),layerId=page.layers?.find(layer=>layer.visible!==false)?.id || page.layers?.[0]?.id || 1;
    // 원래 그림(처음 것)은 되돌리기용으로 하나만 붙여 둔다 — AI를 여러 번 거쳐도 처음 그림으로 돌아간다.
    const restoredFrom=page.meta?.examRestoredFrom || {objects:clone(page.objects),groups:clone(page.groups || []),bounds:clone(render.bounds),nativeSize:nativeSizeOf(ref)};
    let bounds;
    if(detail.graph){
      const objects=clone(detail.graph.objects || []).map(object=>({...object,layerId}));
      if(!objects.some(object=>object.type==='coordplane'))throw new Error('그래프 결과가 비어 있습니다.');
      page.objects=objects;page.groups=clone(detail.graph.groups || []);
      bounds=getContentBounds({...state.get(),...page,objects:page.objects},render.options,2);
    }else{
      const {data,width,height}=detail.image || {},b=render.bounds;
      // 비율은 넘어온 숫자보다 실제 그림에서 읽는다(판 비율 맞춤 뒤 크기와 어긋날 수 있음 — 11-07).
      let ratio=Number(height)/Number(width);
      try{const probe=new Image();probe.src=data;await probe.decode();if(probe.naturalWidth>0)ratio=probe.naturalHeight/probe.naturalWidth;}catch{}
      if(!String(data || '').startsWith('data:image/')||!(ratio>0))throw new Error('넣을 결과 그림을 읽지 못했습니다.');
      // 11-07: 그림 칸(render.bounds)은 원래 그림 둘레 여백까지 포함한다. 새 그림은 원래 그림이 있던 자리·폭 그대로 넣는다
      // (여백까지 꽉 채우면 그림·라벨이 원본보다 커졌다). 원래 그림이 여럿이거나 없으면 예전처럼 칸 전체.
      const originals=(restoredFrom.objects||[]).filter(o=>o.type==='image'&&o.w>0&&o.h>0);
      const slot=originals.length===1&&!originals[0].rotation?{x:originals[0].x,y:originals[0].y,w:originals[0].w}:{x:b.x,y:b.y,w:b.w};
      const w=slot.w,h=w*ratio;
      const imageObject={id:crypto.randomUUID(),type:'image',src:data,x:slot.x,y:slot.y,w,h,rotation:0,mode:'edit',opacity:1,exportable:true,aspectLocked:true,cutouts:[],layerId,order:0};
      // 11-07: 라벨 복원 결과면 「캔버스에 삽입」과 같은 함수로 그림 + 5E 라벨(편집 가능)을 만든다. 라벨 크기는 3.7mm 그대로.
      if(detail.labelPlan?.labels?.length){
        const {prepareImageCandidateRevision}=await import('./image-paste.js?v=1.7.0-four-session-integration');
        // 라벨 크기: 원본 그림에서 잰 라벨 글자 높이(0~1) × 이 자리 그림 높이(mm). 한 그림 안은 한 크기(중앙값).
        // 한글 글자 상자는 글자 크기의 약 0.88, 영어 대문자·숫자는 약 0.72 높이다.
        // 글자 높이는 원본 그림 픽셀에서 직접 잰다(AI가 준 상자 높이는 작게 잡힘). 원본 그림이 없으면 AI 상자 높이.
        const originalSrc=(restoredFrom.objects||[]).find(o=>o.type==='image'&&String(o.src||'').startsWith('data:image/'))?.src;
        let measured=[];
        if(originalSrc){try{const {measureSourceLabelHeights}=await import('./ai-label-reframe.js?v=1.7.0-four-session-integration');measured=await measureSourceLabelHeights({sourceDataUrl:originalSrc,labels:detail.labelPlan.labels});}catch{measured=[];}}
        const glyph=new Map(measured.map(m=>[m.id,m.h]));
        const heights=detail.labelPlan.labels.filter(l=>glyph.get(l.id)>0||!String(l.text).includes('\n')&&l.typography?.bounds?.h>0).map(l=>{ // 11-09: 여러 줄 라벨도 잰 한 줄 높이로
          const hangul=/[가-힣]/.test(l.text),hn=glyph.get(l.id)||l.typography.bounds.h;
          return hn*h/(hangul?.88:/^[A-Z0-9]+$/.test(String(l.text).trim())?.72:.8);}).sort((a,b)=>a-b);
        const labelSizeMm=heights.length?Math.min(5,Math.max(1.8,heights[Math.floor(heights.length/2)])):undefined;
        const made=await prepareImageCandidateRevision(imageObject,data,{editableLabelPlan:detail.labelPlan,aiTaskId:detail.aiTaskId,aiCandidateId:detail.aiCandidateId,labelSizeMm});
        page.objects=[{...made.image,layerId},...made.labels.map(label=>({...label,layerId}))];page.groups=[];
        // 11-11: 선 없는 AI 라벨도 그림 편집 창에서 고칠 수 있게 「선 없는 지시선 라벨」로(모양은 같음).
        convertTextLabelsToLabelers(source,nativeLabelCenter);
        // 원래 칸(여백 포함)보다 줄이지 않는다 — 줄이면 한글이 같은 폭으로 늘려 그림·라벨이 커진다. 라벨이 칸 밖으로 나가면 그만큼만 넓힌다.
        const c=getContentBounds({...state.get(),...page,objects:page.objects},render.options,1),x0=Math.min(b.x,c.x),y0=Math.min(b.y,c.y);
        bounds={x:x0,y:y0,w:Math.max(b.x+b.w,c.x+c.w)-x0,h:Math.max(b.y+b.h,c.y+c.h)-y0};
      }else{
        page.objects=[imageObject];page.groups=[];
        bounds=slot.w===b.w?{x:b.x,y:b.y,w,h}:{x:b.x,y:b.y,w:b.w,h:Math.max(b.h,slot.y+h-b.y)};
      }
    }
    page.meta={...page.meta,examRestoredFrom:restoredFrom};
    return applyInPlaceSource(session,source,bounds,detail.graph?'ai-restore':'ai-image',detail.graph?'AI로 복원한 그래프를 이 자리에 넣었습니다 · 「그림으로 되돌리기」로 돌아갈 수 있습니다 · 실행 취소 ⌘Z':'AI 결과를 이 자리에 같은 폭으로 넣었습니다 · 「그림으로 되돌리기」로 돌아갈 수 있습니다 · 실행 취소 ⌘Z');
  }
  window.addEventListener('5e:hwp-inplace-ai',event=>{if(event.detail?.target?.examCard)return;/* 11-11: 문항 카드 그림은 5E_exam 쪽이 받는다 */const id=event.detail?.target?.figureId;void run(async()=>{const result=await applyAiInPlace(event.detail);if(id){aiJobs.delete(id);hideAiToast(id);paintAiJobs();confirmedFigures.add(result?.id||id);renderFigures();}
    // 11-12: 넣으면 그림 id가 새로 바뀐다 — AI 작업 쪽 연결도 새 id로 옮겨야 같은 그림 ✦가 그 작업을 열고, 다른 버전을 다시 넣을 수 있다.
    if(id&&result?.id&&result.id!==id)window.dispatchEvent(new CustomEvent('5e:hwp-figure-replaced',{detail:{from:id,to:result.id,generation:bridge.generation}}));
    return result;});});
  // 11-06 D3~D5: 한글 그림에서 연 AI 작업은 AI 창을 닫아도(Esc·×) 뒤에서 계속 돈다.
  // 도는 동안 문서 속 그 그림에 파란 테두리가 숨 쉬고 「● 그래프 복원 중 · 00:14」, 끝나면 초록 테두리 「복원 끝 · 눌러서 보기」와 아래 알림 [결과 보기].
  const aiLayer=document.createElement('div');aiLayer.className='exam-ai-jobs';document.body.append(aiLayer);
  const aiToast=document.createElement('div');aiToast.className='exam-ai-toast';aiToast.hidden=true;aiToast.setAttribute('role','status');
  aiToast.innerHTML='<span data-ai-toast-text></span><button type="button" data-ai-toast-open>결과 보기</button><button type="button" data-ai-toast-close aria-label="알림 닫기" title="닫기">×</button>';document.body.append(aiToast);
  const aiWord=(kind,state)=>kind==='graph'?(state==='busy'?'그래프 복원 중':state==='failed'?'복원 실패':'복원 끝'):(state==='busy'?'이미지 변환 중':state==='failed'?'변환 실패':'변환 끝');
  const clock=ms=>{const t=Math.max(0,Math.floor(ms/1000));return `${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;};
  function openAiJob(id,{compact=false}={}){const job=aiJobs.get(id);if(!job)return;hideAiToast(id);
    // 11-11: 작업 id로 못 찾으면 이 그림에 이어진 다른 작업(보내기·전환으로 옮겨 간 것)을 찾고, 그것도 없으면 거부하지 않고 이 그림으로 AI 창을 새로 연다.
    const taskId=connectedAi?.hasHwpTask?.(job.taskId)?job.taskId:connectedAi?.hwpTaskForFigure?.(id);
    if(!taskId){aiJobs.delete(id);paintAiJobs();void pictureAiFor(id,job.kind==='graph'?'graph':'image').catch(error=>message(error.message || 'AI 창을 열지 못했습니다.',true));return;}
    void Promise.resolve(connectedAi.openHwpTask(taskId,{compact})).catch(error=>message(error.message || 'AI 창을 열지 못했습니다.',true));}
  function hideAiToast(id=null){if(id===null||aiToast.dataset.figureId===id){aiToast.hidden=true;delete aiToast.dataset.figureId;}}
  aiToast.addEventListener('click',event=>{const id=aiToast.dataset.figureId;if(event.target.closest('[data-ai-toast-close]'))hideAiToast();else if(event.target.closest('[data-ai-toast-open]')&&id)openAiJob(id);});
  aiLayer.addEventListener('click',event=>{const id=event.target.closest('[data-ai-job]')?.dataset.aiJob;if(id&&aiJobs.get(id)?.state!=='busy')openAiJob(id);});
  let aiFrame=0;
  function paintAiJobs(){
    clearTimeout(aiFrame);aiFrame=0;
    const visible=!!bridge && !panel.hidden && aiJobs.size>0;
    for(const node of [...aiLayer.children])if(!visible||!aiJobs.has(node.dataset.aiJob))node.remove();
    if(!visible)return;
    for(const [id,job] of aiJobs){
      let node=[...aiLayer.children].find(child=>child.dataset.aiJob===id);
      if(!node){node=document.createElement('div');node.className='exam-ai-job';node.dataset.aiJob=id;node.innerHTML='<button type="button" class="exam-ai-job-label"></button>';aiLayer.append(node);}
      node.dataset.state=job.state;
      if(job.flash&&Date.now()-job.flash<2600)node.dataset.flash='true';else delete node.dataset.flash;
      let g=null,v=null;try{const ref=bridge.findFigure(id);g=ref&&bridge.figureGeometry(ref);v=ref&&bridge.figureViewport(ref);}catch{}
      const shown=!!g&&!!v&&g.x+g.w>v.x&&g.y+g.h>v.y&&g.x<v.x+v.w&&g.y<v.y+v.h;
      node.hidden=!shown;if(!shown)continue;
      Object.assign(node.style,{left:`${g.x-3}px`,top:`${g.y-3}px`,width:`${g.w+6}px`,height:`${g.h+6}px`});
      const label=node.firstElementChild,text=job.state==='busy'?`● ${aiWord(job.kind,'busy')} · ${clock(Date.now()-job.startedAt)}`:`${aiWord(job.kind,job.state)} · 눌러서 보기`;
      if(label.textContent!==text)label.textContent=text;label.tabIndex=job.state==='busy'?-1:0;
      label.title=job.state==='busy'?'AI 창을 닫아도 작업은 계속됩니다':'AI 창을 열어 결과를 보고 「한글 파일에 넣기」를 누르세요';
    }
    // 1.7.3 밤샘 점검: 예전에는 작업이 끝나도(사용자가 열어 보기 전까지) 매 프레임 다시 그려, 5E_hwp를 열어 두기만 해도
    // CPU를 계속 썼다(윈도우 노트북 버벅임). 자리는 watchView가 화면이 움직일 때 다시 잡고, 여기서는 시계(1초)와 반짝임만 돌린다.
    const now=Date.now(),jobs=[...aiJobs.values()],flashing=jobs.some(job=>job.flash&&now-job.flash<2600),ticking=jobs.some(job=>job.state==='busy');
    if(flashing||ticking)aiFrame=setTimeout(paintAiJobs,flashing?200:1000);
  }
  window.addEventListener('5e:hwp-ai-task',event=>{
    const {taskId,workState,target}=event.detail || {},id=target?.figureId;if(!id||!taskId)return;
    const previous=aiJobs.get(id);
    // 1.7.3(사용자 11-29): 직접 편집(고치기)으로 연 작업은 열자마자 「끝」으로 알려 와 변환하지 않았는데도 「변환 끝」이 떴다 —
    // 그 작업에서 실제로 AI를 돌린 때(busy를 거친 때)만 표시한다.
    if(target?.direct&&workState!=='busy'&&!(previous?.taskId===taskId&&previous.state==='busy'))return;
    if(workState==='busy')aiJobs.set(id,{taskId,kind:target.kind,label:target.label,state:'busy',startedAt:previous?.taskId===taskId&&previous.state==='busy'?previous.startedAt:Date.now()});
    else if(workState==='completed'||workState==='failed'){
      if(previous?.taskId!==taskId && workState==='failed')return;
      // 11-11: 끝나면 문서 속 그 그림이 반짝여(3번) 어디가 끝났는지 바로 보이게 한다.
      const flash=workState==='completed'&&previous?.state!=='completed'?Date.now():previous?.flash||0;
      aiJobs.set(id,{taskId,kind:target.kind,label:target.label,state:workState,startedAt:previous?.startedAt||Date.now(),flash});
      quickWaiters.get(id)?.(workState);
      // 11-11: AI 창이 열려 있어도 알린다(다른 그림 작업이 끝났을 수 있다).
      {aiToast.dataset.figureId=id;aiToast.dataset.state=workState;
        aiToast.querySelector('[data-ai-toast-text]').textContent=`${target.label || '그림'} — ${target.kind==='graph'?'그래프 복원':'AI 이미지 변환'}${workState==='failed'?'에 실패했습니다':'이 끝났습니다'}`;aiToast.hidden=false;}
    }else return;
    paintAiJobs();renderFigures();
  });
  // 그림 단추 줄 「이미지 변환」「그래프 복원」: 등록 안 된 그림이면 먼저 등록(편집기 없이)하고, 그 그림을 원본으로 AI 창을 연다.
  async function pictureAi(kind){
    const ref=bridge.input.cursor.getSelectedPictureRef();if(ref?.type!=='image')throw new Error('시험지에서 그림을 선택해주세요.');
    let id=bridge.selectedFigureId();if(!id||!figures.get(id))id=(await registerPicture(ref,'register')).id;
    // 11-11: 이 그림에 이미 이어진 AI 작업이 있으면 새로 만들지 않고 그 작업을 연다(같은 그림을 두 번 눌러 작업이 겹치지 않게).
    const existing=connectedAi?.hwpTaskForFigure?.(id,kind==='graph'?'graph':'image');
    if(existing){nativeRegion.hide();await connectedAi.openHwpTask(existing);return;}
    return pictureAiFor(id,kind,ref);
  }
  // ── 1.7.3 시안 21: 빠른 변환 — 창을 띄우지 않고 기존 「그림 → AI 작업」 길로 차례로(AI 창은 한 번에 한 작업을 돌린다). ──
  // 끝나면 문서는 그대로 두고 카드가 「✦ 확인」으로 반짝 → 「고르기」·두 번 누르기 = AI 창 작은 창에서 원본과 비교 → 「한글에 넣기」면 ✓ 편집 가능.
  // 12-08 시안 3절: 카드에서 이미 지정한 종류(그림/그래프)로 모달 없이 즉시 변환 시작
  async function quickConvertDirect(ids,{labelOnly=false,request=''}={}){
    if(!bridge)throw new Error('한글 편집기를 준비하는 중입니다.');
    const rows=ids.map(id=>figureRows.find(r=>r.id===id)).filter(Boolean);if(!rows.length)return;
    for(const row of rows){
      if(quickQueue.some(q=>q.id===row.id))continue;
      const kind=figureKinds.get(row.id)==='graph'?'graph':'image';
      quickQueue.push({id:row.id,conversionKind:kind,request,labelOnly,ref:row.ref,label:row.name});
    }
    renderFigures();message(`빠른 변환 ${quickQueue.length}개를 바로 시작합니다 · 끝나면 카드가 「✦ 확인」으로 바뀝니다`);
    if(!quickRunning)void drainQuick();
  }
  // 12-14 시안: 아래 [이미지 | 객체화 | 그래프] — 고른 카드(없으면 아직 바꾸지 않은 모두)를 그 길로. 예전 「고른 것만 · 모두 변환」을 하나로 합쳤다.
  // 객체화 = 모양은 그대로 두고 라벨·글자만 편집 가능한 객체로(이미지 변환의 라벨 복원 길, 빠른 변환 창의 「라벨만」과 같음).
  function convertFiguresAs(mode){
    if(busy||editing)throw new Error('지금 하던 작업을 마친 뒤 다시 누르세요.');
    const picked=pickFigures('picked'),ids=picked.length?picked:pickFigures('all');
    if(!ids.length){message('변환할 그림이 없습니다.');return;}
    for(const id of ids)figureKinds.set(id,mode==='graph'?'graph':'image');
    renderedFigures='';
    return quickConvertDirect(ids,mode==='objectify'?{labelOnly:true,request:'그림 모양은 그대로 두고 글자·라벨만 편집 가능한 객체로 살려 주세요.'}:{});
  }
  async function quickConvert(ids){
    if(!bridge)throw new Error('한글 편집기를 준비하는 중입니다.');
    const rows=ids.map(id=>figureRows.find(r=>r.id===id)).filter(Boolean);if(!rows.length)return;
    const picked=await openQuickConvert(rows.map(r=>({id:r.id,name:r.name,src:(thumbnails.get(r.id)||{}).url||''})));
    if(!picked?.length)return;
    for(const p of picked){const row=rows.find(r=>r.id===p.id);if(row&&!quickQueue.some(q=>q.id===row.id))quickQueue.push({...p,ref:row.ref,label:row.name});}
    renderFigures();message(`빠른 변환 ${quickQueue.length}개를 차례로 시작합니다 · 끝나면 카드가 「✦ 확인」으로 바뀝니다`);
    if(!quickRunning)void drainQuick();
  }
  async function drainQuick(){
    quickRunning=true;document.documentElement.dataset.hwpQuickConvert='running';
    try{
      while(quickQueue.length){
        const job=quickQueue[0];
        try{await runQuickJob(job);}catch(error){message(`${job.label}: ${error.message || '빠른 변환을 시작하지 못했습니다.'}`,true);}
        quickQueue.shift();renderFigures();
      }
    }finally{quickRunning=false;renderFigures();
      // 성공 알림(5e:ai-output-success)은 작업 상태 알림보다 조금 늦게 온다 — 그동안 AI 창이 앞으로 열리지 않게 표시를 잠깐 더 둔다.
      setTimeout(()=>{if(!quickRunning)delete document.documentElement.dataset.hwpQuickConvert;},5000);}
  }
  async function runQuickJob(job){
    if(busy||editing)throw new Error('지금 하던 작업을 마친 뒤 다시 누르세요.');
    let id=job.id;
    if(!figures.get(id)){const ref=bridge.findFigure?.(id)||job.ref;if(!ref)throw new Error('그림을 문서에서 찾지 못했습니다.');id=(await registerPicture(ref,'register')).id;}
    const figure=figures.get(id),target=bridge.findFigure(id)||job.ref,prepared=normalizeExamFigure(figure);
    const session={id,figure:prepared,ref:target,generation:bridge.generation,render:{...figure.render,bounds:figureBounds(figure,target),options:figure.render?.options || {includeReferenceImages:true,excludeAllImages:false}}};
    const reference=await figureRaster(session,clone(prepared.source));
    const finished=new Promise(resolve=>{const timer=setTimeout(()=>{quickWaiters.delete(id);resolve('timeout');},12*60*1000);
      quickWaiters.set(id,state=>{if(state==='completed'||state==='failed'){clearTimeout(timer);quickWaiters.delete(id);resolve(state);}});});
    const failed=event=>{if(event.detail?.figureId===id)quickWaiters.get(id)?.('failed');};
    window.addEventListener('5e:ai-quick-convert-failed',failed);
    try{
      window.dispatchEvent(new CustomEvent('5e:ai-quick-convert',{detail:{reference:{dataUrl:reference.data,name:reference.name,sourceKind:'exam-figure'},conversionKind:job.conversionKind,
        prompt:job.request||(job.labelOnly?'그래프 모양은 그대로 두고 라벨(글자)만 살려 주세요.':''),hwpTarget:{figureId:id,generation:bridge.generation,label:tabs.pageForLink(figure.link)?.name || figure.name || job.label || '그림'}}}));
      const state=await finished;
      if(state==='failed')message(`${job.label}: 빠른 변환에 실패했습니다 · 카드의 「변환」으로 다시 하거나 그림을 두 번 눌러 AI 창에서 고치세요.`,true);
      if(state==='timeout')message(`${job.label}: 빠른 변환이 너무 오래 걸려 다음 그림으로 넘어갑니다(작업은 AI 창에서 계속).`,true);
    }finally{window.removeEventListener('5e:ai-quick-convert-failed',failed);}
  }
  // 작은 창의 「원본 유지」: 이 그림은 바꾸지 않는다 — 반짝임만 끈다(AI 작업은 AI 창에 남는다).
  window.addEventListener('5e:hwp-quick-keep',event=>{const id=event.detail?.target?.figureId;if(!id)return;aiJobs.delete(id);hideAiToast(id);paintAiJobs();renderFigures();message('원본 그대로 두었습니다 · 결과는 AI 창 작업 목록에 남아 있습니다.');});
  // ⌥I = 고른 그림(없으면 목록의 첫 그림) 빠른 변환 · ⌥B = 일괄(문서 안에서 누른 것은 rhwp-exam-shortcuts가 같은 알림을 보낸다)
  const quickOne=()=>{const sel=bridge?.input?.cursor?.getSelectedPictureRef?.(),key=pictureKey(sel),row=figureRows.find(r=>pictureKey(r.ref)===key)||figureRows[0];if(!row){message('문서에 그림이 없습니다.',true);return;}void quickConvert([row.id]).catch(error=>message(error.message,true));};
  const quickAll=()=>{if(!figureRows.length){message('문서에 그림이 없습니다.',true);return;}void quickConvert(figureRows.map(r=>r.id)).catch(error=>message(error.message,true));};
  window.addEventListener('5e:hwp-quick-one',quickOne);window.addEventListener('5e:hwp-quick-all',quickAll);
  document.addEventListener('keydown',event=>{if(panel.hidden||!event.altKey||event.metaKey||event.ctrlKey||event.shiftKey||!['KeyI','KeyB'].includes(event.code))return;if(event.target?.closest?.('input,textarea,select,[contenteditable="true"]'))return;
    event.preventDefault();event.stopImmediatePropagation();if(event.code==='KeyI')quickOne();else quickAll();},true);
  async function pictureAiFor(id,kind,ref=null){
    if(!figures.get(id))throw new Error('이 그림을 문서에서 찾지 못했습니다. 그림을 다시 선택해주세요.');
    const figure=figures.get(id),target=bridge.findFigure(id)||ref,prepared=normalizeExamFigure(figure);
    const session={id,figure:prepared,ref:target,generation:bridge.generation,render:{...figure.render,bounds:figureBounds(figure,target),options:figure.render?.options || {includeReferenceImages:true,excludeAllImages:false}}};
    const reference=await figureRaster(session,clone(prepared.source));
    nativeRegion.hide();
    window.dispatchEvent(new CustomEvent('5e:ai-open-reference',{detail:{reference:{dataUrl:reference.data,name:reference.name,sourceKind:'exam-figure'},conversionKind:kind,hwpTarget:{figureId:id,generation:bridge.generation,label:tabs.pageForLink(figure.link)?.name || figure.name || '그림'}}}));
    message(kind==='graph' ? '그래프 창에서 복원한 뒤 「한글 파일에 넣기」를 누르면 이 그림 자리에 바뀝니다.' : 'AI 이미지 창에서 다시 그린 뒤 「한글 파일에 넣기」를 누르면 이 그림 자리에 바뀝니다.');
  }
  // 그림 맞춤 단추(좌우 → 상하 → 자유). 모드는 그림(5E에서 보낸 그림이면 그 그림 정보)에 기억하고, 기본값은 좌우 맞춤.
  const fitModes=new Map();
  // 아이콘은 지금 크기가 실제로 맞는 모드를 보인다(5E가 보낸 그림은 이미 좌우·상하로 맞춰 들어온다). 못 재면 기억한 모드.
  function pictureFitMode(id,ref){const remembered=(id&&figures.get(id)?.fitMode)||fitModes.get(id||pictureKey(ref))||null;try{return detectFitMode(bridge,ref,remembered);}catch{return remembered||'width';}}
  async function cyclePictureFit(){
    const ref=bridge.input.cursor.getSelectedPictureRef();if(ref?.type!=='image')throw new Error('시험지에서 그림을 선택해주세요.');
    const id=bridge.selectedFigureId();let mode=nextFitMode(pictureFitMode(id,ref));
    let result=applyPictureFit(bridge,ref,mode);
    let skipped=false;if(result==='skip'){skipped=true;mode=nextFitMode(mode);result=applyPictureFit(bridge,ref,mode);}
    if(id&&figures.get(id))figures.set(id,{...figures.get(id),fitMode:mode});else fitModes.set(id||pictureKey(ref),mode);
    if(result&&result!=='skip')changed();
    nativeRegion.setFitMode(mode);bridge.selectPicture(bridge.input.cursor.getSelectedPictureRef() || ref);
    message(`맞춤: ${FIT_LABELS[mode]}${skipped?(ref.cellPath?.length?' — 같은 줄에 높이를 맞출 다른 그림이 없어 상하 맞춤을 건너뛰었습니다':' — 본문 그림은 높이 기준이 없어 상하 맞춤을 건너뛰었습니다'):result?'':mode==='free'?' — 크기를 직접 바꿀 수 있습니다':' — 이미 맞습니다'}`);
  }
  async function registerPicture(ref, mode = 'original') {
    if (figures.size>=500) throw new Error('그림과 수정 이력은 500개까지 보관합니다. 새 프로젝트로 나눠주세요.');
    const generation=bridge.generation,props=clone(bridge.properties(ref));
    const raw=new Uint8Array(bridge.pictureBytes(ref));
    const mime=bridge.pictureMime(ref) || 'image/png';
    let blob=new Blob([raw],{type:mime}), image;
    try {image=await decodePicture(blob);}
    catch {
      // RHWP supplies converted raster sources for vector picture formats.
      if(!image) throw new Error('이 그림 형식은 편집기에 불러올 수 없습니다. RHWP에서 PNG 그림으로 바꾼 뒤 등록해주세요.');
    }
    const width=image.width,height=image.height;image.close?.();
    if(width*height>40000000) throw new Error('그림이 너무 큽니다. 4천만 화소 이하의 그림을 등록해주세요.');
    const src=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob);});
    if(generation!==bridge.generation || JSON.stringify(props)!==JSON.stringify(bridge.properties(ref))) throw new Error('문서의 그림이 바뀌었습니다. 다시 선택해주세요.');
    const source=activeSource(),page=source.pages[0], id=crypto.randomUUID(),link={tabId:crypto.randomUUID(),assetId:crypto.randomUUID()};
    const w=100,h=100*height/width;
    page.id=`exam_${id}`;page.name=`문서 그림 ${Math.max(0,bridge.documentPictures().findIndex(p=>pictureKey(p.ref)===pictureKey(ref)))+1}`;
    page.artboard={w,h};page.guides=[];page.objects=[{id:`image_${id}`,type:'image',src,x:-w/2,y:-h/2,w,h,rotation:0,layerId:page.layers[0].id,order:0,locked:false}];
    page.meta={number:'',points:'',examLink:link,examRevisionId:id};source.activePageId=page.id;
    const bounds=bridge.cropBounds(ref,{x:-w/2,y:-h/2,w,h},{width,height});
    const figure=normalizeExamFigure({id,name:page.name,version:1,link,source,nativeCropIncluded:false,render:{bounds,options:{includeReferenceImages:true,excludeAllImages:false}}});
    // Bake the document's native crop into the display PNG once, keeping the
    // complete original raster in figure.source. Registration preserves the
    // exact document frame/anchor/rotation; later edits use the same bounds.
    const display=await imageFor(source,figure);
    if(generation!==bridge.generation || JSON.stringify(props)!==JSON.stringify(bridge.properties(ref))) throw new Error('문서의 그림이 바뀌었습니다. 다시 선택해주세요.');
    bridge.transaction('register-picture',()=>{
      const result=bridge.writeFigure(ref,display,id,{width,height}),target=bridge.paragraphTarget(ref);
      // Give a newly registered standalone inline image the default alignment.
      // A paragraph shared with question text retains its intentional format.
      const empty=target?.kind==='body'?bridge.wasm.getParagraphLength(target.sec,target.para)===0:
        target?.kind==='cell'?bridge.wasm.getCellParagraphLength(target.sec,target.parentPara,target.controlIdx,target.cellIdx,target.cellParaIdx)===0:false;
      if(props.treatAsChar&&empty)bridge.writePictureLayout(ref,{...bridge.pictureLayout(ref),alignment:'Center'});
      return result;
    });
    figures.set(id,figure);changed();
    if(mode === 'inline') await beginInline(id,ref);else if(mode!=='register') await beginEdit(id,ref,{float:mode==='float'});return figure;
  }
  // 11-06 사용자: 한글에서 그림을 고칠 때 5E_image로 넘어가지 않는다. 두 번 누르기·연필 단추는 image와 똑같은 편집 화면을
  // 한글 위에 뜨는 창으로 연다(한글은 뒤에 어둡게). 그래프로 복원된 그림은 그래프 창이 바로 열린다(beginInline).
  // 11-11 사용자 「예전에 만들어 놓은 편집기가 어디 갔냐」: 연필·두 번 누르기는 11-06에 만든 「그림 편집 중」 창
  // (다섯 도구: AI 변환·복원·텍스트·라벨러·자르기, 적용/닫기)을 연다. 5E_image 전체 화면은 그 창의 「5E_image에서 자세히」로만.
  // 1.7.3(시안 3의 10장 ②): 「고치기」·두 번 누르기 = 생성·변환과 같은 「직접 편집」 화면(AI 창). 지금의 「그림 편집 중」 창을 대신한다.
  // 그래프로 복원된 그림(좌표평면)은 직접 편집이 그래프를 고치지 못하므로 예전처럼 그래프 편집 창(beginInline)을 연다.
  // 1.7.3(사용자 11-29 「5E 편집 가능한 그림인데 고치기로 들어가면 수정이 안 된다 · 왜 이미지 변환으로 가냐」):
  // 5E 객체(라벨·길이 표시·도형 등)가 든 그림은 AI 직접 편집(한 장 그림으로 굳음)이 아니라 한글 위 5E 편집기로 연다.
  // AI 직접 편집은 5E 객체가 없는 보통 그림(붙여 넣은 그림·스캔)에만.
  const editableFigure = figure => { try { return getAnnotationPage(normalizeExamFigure(figure).source).objects.some(o => (o.type !== 'image' || o.aiEditableLabelPlan?.labels?.length || o.aiLabelEditingBackground)); } catch { return false; } };
  async function editPicture(id, ref = null) {
    let figure=id&&figures.get(id);
    const target=ref || (id&&bridge.findFigure(id)) || bridge.input.cursor.getSelectedPictureRef();
    // 아직 등록되지 않았어도 그림 PNG에 5E 원본이 들어 있으면(5E에서 복사해 붙인 그림) 그 원본으로 되살린다.
    if(!figure && target?.type==='image'){try{const recovered=readEditablePng(bridge.pictureBytes(target),prepareLoadedProject);
      if(recovered){figure=normalizeExamFigure(recovered);figures.set(figure.id,figure);if(id!==figure.id){const image=await imageFor(figure.source,figure);bridge.writeFigure(target,image,figure.id);}id=figure.id;changed();}}catch{}}
    // 12-03 시안 38(사용자 「수정으로 들어간 다음 그래프나 그림으로 보내 고치고, 편집 가능한 객체가 되면 수정으로만 열려야」):
    // 두 번 누르기는 그림 종류와 상관없이 언제나 「수정」(직접 편집) 화면 하나로 연다. 그래프에만 별도 편집 단추를 둔다.
    // 예전에는 그래프는 곧장 한글 위 그래프 편집, 5E 객체 그림은 곧장 5E_image 창이 떠서 「프로그램이 하나 더 열린」 것처럼 보였다.
    return pictureDirectEdit(id,target);
  }
  const figureKindOf=figure=>{try{const objects=getAnnotationPage(normalizeExamFigure(figure).source).objects;if(objects.some(object=>object.type==='coordplane'))return 'graph';}catch{}return editableFigure(figure)?'editable':'plain';};
  window.fiveEHwpFigureKind=id=>{const figure=id&&figures.get(id);return figure?figureKindOf(figure):null;};// 수정 화면 단추를 지금 그림 종류에 맞춘다(ai-hwp-direct-edit.js)
  async function pictureDirectEdit(id,ref=null){
    if(editing)return;
    const target=ref || (id&&bridge.findFigure(id)) || bridge.input.cursor.getSelectedPictureRef();
    if(target?.type!=='image')throw new Error('시험지에서 그림을 선택해주세요.');
    if(!id||!figures.get(id))id=(await registerPicture(target,'register')).id;
    await flushInline(true);await closeInline();pictureSettings.close();
    // 이 그림을 고치던 직접 편집 작업이 남아 있으면 새로 만들지 않고 그 작업을 연다(같은 그림을 두 번 눌러 작업이 겹치지 않게).
    const existing=connectedAi?.hwpTaskForFigure?.(id,'direct');
    if(existing){nativeRegion.hide();await connectedAi.openHwpTask(existing,{figureId:id});return;}
    const figure=figures.get(id),prepared=normalizeExamFigure(figure);
    // AI로 만든 그림은 그 그림을 만든 AI 작업(원래 요청·대화·버전)을 연 채로 직접 편집에 들어간다 — 기록이 끊기지 않게.
    if(figure.context?.ai){await beginEdit(id,target,{float:true});window.dispatchEvent(new CustomEvent('5e:ai-enter-manual'));return;}
    const session={id,figure:prepared,ref:target,generation:bridge.generation,render:{...figure.render,bounds:figureBounds(figure,target),options:figure.render?.options || {includeReferenceImages:true,excludeAllImages:false}}};
    const reference=clipImageEdit(getAnnotationPage(prepared.source)) || await figureRaster(session,clone(prepared.source));
    nativeRegion.hide();
    window.dispatchEvent(new CustomEvent('5e:ai-open-reference',{detail:{reference:{dataUrl:reference.data,labelPlan:reference.labelPlan,name:reference.name || figure.name,sourceKind:'exam-figure'},conversionKind:'image',directEdit:true,hwpTarget:{figureId:id,figureKind:figureKindOf(figure),generation:bridge.generation,label:tabs.pageForLink(figure.link)?.name || figure.name || '그림'}}}));
    message('그림을 직접 편집으로 열었습니다 · 고친 뒤 「한글에 넣기」(↩)를 누르면 같은 자리·같은 크기로 바뀝니다.');
  }
  // 수정 화면의 「그래프 편집」: 한글 위에서 그 자리 그래프 편집(예전 두 번 누르기와 같은 화면).
  window.addEventListener('5e:hwp-open-graph',event=>{const id=event.detail?.figureId;if(!id||busy)return;void run(async()=>{const target=bridge.findFigure(id);if(!target||!figures.get(id))throw new Error('이 그림을 문서에서 찾지 못했습니다. 그림을 다시 선택해주세요.');await beginInline(id,target);});});
  async function beginEdit(id, ref = null, {float = false} = {}) {
    if (editing) return;
    await flushInline(true);await closeInline();
    refreshFigureNames();
    const figure = figures.get(id);
    if (!figure) {if(ref) return registerPicture(ref, float ? 'float' : 'original');throw new Error('시험지에서 편집할 그림을 선택해주세요.');}
    if (!bridge.findFigure(id)) throw new Error('시험지에서 이 그림을 찾지 못했습니다.');
    cancelPlacement();
    const target = ref || bridge.findFigure(id);
    editing = {id,figure:normalizeExamFigure(figure),ref:target,generation:bridge.generation};
    {
      editing.figure.render={...figure.render,layout:bridge.pictureLayout(target),layoutDraft:false,bounds:figureBounds(figure,target),options:figure.render?.options || {includeReferenceImages:true,excludeAllImages:false}};
    }
    if (window.fiveEExam) {
      const reading=await annotationRequest('read',editing.figure);
      if(reading.render)editing.figure.render=clone(reading.render);
      editing.remote = true; editing.requestId = crypto.randomUUID(); syncBackground();
      try { await window.fiveEExam.requestEdit({requestId:editing.requestId,figure:editing.figure}); }
      catch (error) {editing = null;syncBackground();throw error;}
      message('원래 5E 작업 탭에서 수정한 뒤 시험지에 반영하세요.'); return;
    }
    await services.whenReady?.(); await aiReady;
    try { Object.assign(editing,await tabs.activate(editing.figure)); }
    catch (error) {editing = null;throw error;}
    const draftRender=tabs.pageForLink(editing.figure.link)?.meta?.examDraftRender;
    if(draftRender)editing.figure.render=clone(draftRender);
    nativeRegion.hide();pictureSettings.close();
    editing.baseBounds=clone(editing.figure.render.bounds);
    editing.float = float && !hwpInSeparateWindow();
    // 떠 있는 창: 논리상으로는 늘 하던 대로 한글 칸을 숨긴 편집 상태(panel.hidden)이고, 화면에만 한글을 뒤에 어둡게 남긴다(CSS).
    panel.hidden = true;
    if (editing.float) { panel.inert = true; document.body.classList.add('exam-float-edit'); syncCheckerToggle(); }
    else document.body.classList.remove('exam-float-edit');
    bar.querySelector('#exam-edit-name').textContent = `${figure.name} 편집 중`;
    bar.hidden = false;syncSourceControls();
    document.body.classList.add('exam-editing');
    syncBackground();
    window.dispatchEvent(new Event('resize'));
    requestAnimationFrame(() => { if (editing) fitEditView(editing.baseBounds); });
    // 떠 있는 창: 창 크기가 자리 잡은 뒤(두 프레임 뒤) 한 번 더 맞춘다 — 영역 상자·「문서에 반영」 줄이 창 안 그림에 붙는다.
    if (editing.float) { const session = editing; requestAnimationFrame(() => requestAnimationFrame(() => { if (editing === session) { window.dispatchEvent(new Event('resize')); fitEditView(editing.baseBounds); syncSourceControls(); } })); }
    if (!editing.aiContext) document.querySelector('#canvas').focus({preventScroll:true});
    message('원래 작업 탭입니다. 수정한 뒤 시험지에 반영하세요.');
  }
  function endEdit() {
    if (!editing) return;
    editing = null;
    tabs.closeAi();
    panel.inert = false; document.body.classList.remove('exam-float-edit');
    document.body.classList.remove('exam-editing'); sourceRegion.hide();bar.hidden=true;regionInspector.hidden=true;pictureSettings.close();syncSourceCrop();
    if (!hwpInSeparateWindow()) panel.hidden = false;
    syncBackground();
    window.dispatchEvent(new Event('resize')); renderFigures();
  }
  async function applyEdit() {
    if (!editing) return;
    if (editing.remote) return;
    services.commitActiveText?.();
    const session=editing;
    const captured = await tabs.captureEdit(session);
    if(editing!==session)throw new Error('편집 화면이 바뀌었습니다. 그림을 다시 선택해주세요.');
    tabs.closeAi();
    captured.render=clone(currentSourceRender());validateFigureRender(captured.render);
    if (editing.external) {
      const receipt = await window.fiveEDesktop.exam.finish({requestId:editing.requestId,apply:true,captured});
      if (receipt?.figure) tabs.markRevision(receipt.figure);
      endEdit(); message('수정한 그림을 시험지로 보냈습니다.'); return;
    }
    await commitEdit(captured);
  }
  async function commitEdit(captured) {
    const session=editing;
    validateExamLink(captured.link); validateExamContext(captured.context); prepareLoadedProject(captured.source);
    if (captured.link.tabId !== editing.figure.link.tabId || captured.link.assetId !== editing.figure.link.assetId) throw new Error('다른 작업 탭의 그림은 이 위치에 반영할 수 없습니다.');
    if (editing.generation !== bridge.generation) throw new Error('시험지가 바뀌었습니다. 그림 편집을 마치고 다시 열어주세요.');
    if (figures.size >= 500) throw new Error('그림 수정 이력을 500개까지 보관할 수 있습니다.');
    const source = captured.source, nextId = crypto.randomUUID();
    if (editing.generation !== bridge.generation) throw new Error('시험지가 바뀌었습니다. 다시 그림을 선택해주세요.');
    const figure = { ...editing.figure, ...captured, id:nextId, version:editing.figure.version + 1, source, nativeCropIncluded:false };
    delete figure.editScope;
    source.pages[0].meta = {...source.pages[0].meta,examRevisionId:nextId,examRender:clone(figure.render || null)};
    delete source.pages[0].meta.examDraftRender;
    const appliedLayout=figure.render?.layoutDraft?clone(figure.render.layout):undefined;if(figure.render)delete figure.render.layoutDraft;
    source.pages[0].meta.examRender=clone(figure.render || null);
    const image = await imageFor(source, figure);
    if (editing!==session || session.generation !== bridge.generation) throw new Error('시험지가 바뀌었습니다. 다시 그림을 선택해주세요.');
    let owner;
    if (session.remote) {
      owner = await window.fiveEExam.snapshot({editRequestId:session.requestId});
      if (editing!==session || session.generation !== bridge.generation) throw new Error('시험지가 바뀌었습니다. 다시 그림을 선택해주세요.');
    } else {
      const linkedPage = tabs.pageForLink(captured.link);
      owner = {pageId:linkedPage?.id,activePageId:state.get().activePageId,link:linkedPage?.meta?.examLink,ai:connectedAi?.activeExamTask?.() || null};
    }
    if (!owner || owner.pageId !== captured.context.pageId || owner.activePageId !== owner.pageId || owner.link?.tabId !== captured.link.tabId || owner.link?.assetId !== captured.link.assetId) {
      throw new Error('연결된 원래 작업 탭을 선택해주세요.');
    }
    if (captured.context.ai && (owner.ai?.taskId !== captured.context.ai.taskId || owner.ai?.scope !== captured.context.ai.scope)) {
      throw new Error('연결된 원래 AI 작업 탭을 선택해주세요.');
    }
    bridge.replaceFigure(session.id,image,nextId,session.ref,{before:figureBounds(figures.get(session.id),session.ref),after:figure.render.bounds,layout:appliedLayout});
    // Keep earlier sources: native HWP undo restores their marker and bitmap.
    figures.set(nextId, figure); tabs.markRevision(figure); endEdit(); changed();
    await bridge.revealFigure(nextId,{generation:session.generation});
    try {await stableSave(); message('수정한 그림을 시험지에 반영하고 자동 저장했습니다.');}
    catch (error) {message(`그림을 반영했지만 자동 저장에 실패했습니다. 작업 저장을 다시 눌러주세요. ${error.message}`,true);}
    return figure;
  }
  async function loadProject(bytes) {
    await flushInline(true);await closeInline();
    const modern=parseFiveEProject(bytes,prepareLoadedProject);
    if (modern?.kind==='drawing') {await restoreWorkspace(modern.workspace || {drawing:modern.drawing});await actions.close();return;}
    // 1.7.1: 문항·시험지(.5e kind 'sheet')는 5E_exam에서 연다 — 5E_hwp가 앞을 가리지 않게 먼저 닫고 넘긴다.
    if (modern?.kind==='sheet') {
      panel.hidden = true; syncBackground();
      window.dispatchEvent(new CustomEvent('5e:project-open',{detail:{name:`${modern.name||'프로젝트'}.5e`,bytes:new Uint8Array(bytes)}}));
      return;
    }
    const project = parseExamProject(bytes, prepareLoadedProject);
    validateWorkspace(project.workspace);
    const wasBlank = blankDocument();
    const previous = {bytes:wasBlank ? null : new Uint8Array(await bridge.exportDraftHwpx()),generation:bridge.generation,figures,projectId,name:docName.value,workspace:wasBlank ? null : await captureWorkspace()};
    initializing = true;
    try {
      await bridge.load(project.documentBytes,'document.hwpx');
      figures=new Map(project.figures.map(figure=>[figure.id,normalizeExamFigure(figure)]));
      projectId=project.projectId || crypto.randomUUID();
      inlineRecoveries.clear();
      await restoreWorkspace(project.workspace);await repairLinks();docName.value=project.name;
    } catch(error) {
      if (previous.bytes && bridge.generation !== previous.generation) await bridge.load(previous.bytes,'previous.hwpx');
      figures=previous.figures;projectId=previous.projectId;docName.value=previous.name;
      if (previous.workspace) try {await restoreWorkspace(previous.workspace);} catch {}
      throw error;
    } finally {documentGeneration=bridge.generation;initializing=false;}
    changed();markClean();message('시험지와 편집 원본을 열었습니다. 미반영 수정은 작업 탭에 남아 있습니다.');
  }

  async function loadDocument(bytes, filename, options) {
    if (!/\.(hwp|hwpx)$/i.test(filename)) throw new Error('한글 파일(.hwp 또는 .hwpx)을 선택해주세요.');
    if (!bytes.length) throw new Error('빈 한글 파일입니다. 다른 파일을 선택해주세요.');
    await flushInline(true);await closeInline();
    const previous={bytes:new Uint8Array(await bridge.exportDraftHwpx()),generation:bridge.generation,figures,projectId,name:docName.value,recoveries:new Map(inlineRecoveries)};
    initializing=true;
    try {
      await bridge.load(bytes,filename,options);
      figures=new Map();projectId=crypto.randomUUID();inlineRecoveries.clear();
      await repairLinks();
      docName.value=filename.replace(/\.(hwp|hwpx)$/i,'').slice(0,200) || '불러온 시험지';
      cancelPlacement();
    } catch(error) {
      if (bridge.generation !== previous.generation) await bridge.load(previous.bytes,'previous.hwpx');
      figures=previous.figures;projectId=previous.projectId;docName.value=previous.name;
      inlineRecoveries.clear();for(const [id,draft]of previous.recoveries)inlineRecoveries.set(id,draft);
      throw new Error(`한글 파일을 열지 못했습니다. 파일이 손상되지 않았는지 확인하거나 HWPX로 저장해 다시 열어주세요. ${error.message || ''}`);
    } finally {documentGeneration=bridge.generation;initializing=false;renderedFigures='';renderFigures();updatePlacement();}
    changed();markClean();message(`${filename}을 열었습니다. (베타) 밖에서 만든 한글 파일은 조판 엔진의 한계로 글·그림이 겹쳐 보일 수 있습니다 — 한글에서 한 번 더 확인하세요.`); // 12-08 1.7.3 베타 안내(시안: 시안-베타안내.html)
  }

  async function importFile(file) {
    if(palette.contentEditing)throw contentEditingError(()=>importFile(file));
    if (file.size>EXAM_PROJECT_MAX_BYTES) throw new Error('최대 128 MiB 파일을 열 수 있습니다.');
    message(`${file.name} 여는 중…`);
    const bytes=new Uint8Array(await file.arrayBuffer());
    if (!blankDocument() && bridge?.input) await stableSave();
    if (/\.(5e|5exam|json)$/i.test(file.name)) await loadProject(bytes);
    else await loadDocument(bytes,file.name);
  }

  async function ensureBridge() {
    if (bridge) return;
    panel.querySelector('#exam-studio').replaceChildren();
    bridge = await RhwpExamBridge.create(panel.querySelector('#exam-studio'), {
      showEditingBorders: false,
      validateSource:prepareLoadedProject,
      onChange:arg=>{if(arg instanceof Error||arg?.message){if(arg?.code==='no-document')offerDocument();else message(arg.message,true);}else documentChanged(arg);},
      onBeforeReplace:stableSave,
      onReplace:()=>{
        if(initializing) return;
        cancelPlacement();void closeInline().catch(error=>message(error.message,true));endEdit();figures=new Map();projectId=crypto.randomUUID();documentGeneration=bridge.generation;docName.value='불러온 시험지';stamp++;
      },
      onEdit:(id, ref) => { if (!busy) void run(() => editPicture(id, ref)); },
    });
    bridge.editor.element.contentDocument.addEventListener('focusin',preserveMenuFocus,true);
    bridge.onNotPicture=()=>message('그림이 아닌 한글 개체라 여기서 고칠 수 없습니다 · 그림(사진·그림 파일)을 두 번 누르면 직접 편집으로 엽니다.');
    bridge.editor.element.contentDocument.addEventListener('keydown', saveShortcut, true);
    watchPicturePaste(bridge.editor.element.contentDocument);
    // 1.7.3: AI 화면(직접 편집 등)이 떠 있는데 초점이 한글 편집기 틀 안에 남아 있으면 Esc를 AI 화면으로 넘긴다.
    bridge.editor.element.contentDocument.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.isComposing) return;
      const ai = document.getElementById('ai-image-panel'); if (!ai || ai.hidden || ai.inert) return;
      event.preventDefault(); event.stopImmediatePropagation();
      try { bridge.editor.element.blur(); window.focus(); } catch { }
      if (!ai.hasAttribute('tabindex')) ai.tabIndex = -1; ai.focus({ preventScroll: true });
      ai.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    }, true);
    // 11-15: 문항 사이 빈칸을 누르면 그 자리에 커서, 엔터면 빈 줄(rhwp-exam-gap-caret.js).
    installGapCaret(bridge);
    // 5E 클립보드(11-29): 한글 편집기 안에서도 ⌥V(윈도우 Alt+V)로 클립보드 띠를 연다(편집기 iframe의 열쇠는 위 문서로 올라오지 않음). 옛 ⇧⌘V는 쓰지 않는다.
    bridge.editor.element.contentDocument.addEventListener('keydown', event => { const isKey = window.fiveEClipboard?.isOpenKey; if (event.isComposing || (isKey ? !isKey(event) : (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.code !== 'KeyV'))) return; event.preventDefault(); event.stopPropagation(); window.fiveEClipboard?.toggle(); }, true);
    bridge.editor.element.contentDocument.addEventListener('keydown', closeOpenMenu, true);
    bridge.editor.element.contentDocument.addEventListener('keydown', confirmPlacementWithKey, true);
    // 편집기 안에 글쇠가 있어도 프로그램 전환 ⌥⌘1~3(윈도우 Ctrl+Alt+1~3)이 되게 — 전환은 app-switch.js가 받는다.
    bridge.editor.element.contentDocument.addEventListener('keydown', event => { const app = appSwitchKey(event); if (!app) return; event.preventDefault(); event.stopPropagation(); if (typeof window.fiveEAppSwitch === 'function') window.fiveEAppSwitch(app); else window.postMessage({ channel: '5e-app-switch', app }, '*'); }, true);
    bridge.editor.element.contentDocument.addEventListener('keydown', event => {
      if (event.key === 'Escape' && bridge.canReturnOnEscape(event)) closeWorkspaceWithEscape(event);
    }, true);
    // Embed chrome omits file open/save commands; the host's File menu owns
    // both HWP and .5e operations. Keep the remaining native page settings clear.
    const nativeFileTitle=bridge.editor.element.contentDocument.querySelector('[data-menu="file"] .menu-title');
    if (nativeFileTitle) {nativeFileTitle.removeAttribute('data-i18n');nativeFileTitle.textContent='문서 설정';}
    bridge.editor.element.contentDocument.addEventListener('pointerdown',closeMenus,true);
    // 11-14 5E 클립보드: 클립보드 항목을 한글 문서로 끌어 놓으면 커서 자리에 그림으로 넣는다(편집기 iframe 안).
    // 12-08: 파일(.5e/.hwp/.hwpx) 드래그 시에도 dragover를 막아야 Electron이 iframe을 파일 URL로 이동시키지 않는다.
    { const doc=bridge.editor.element.contentDocument,isClip=event=>[...(event.dataTransfer?.types||[])].includes('application/x-5e-drawer'),isFile=event=>[...(event.dataTransfer?.types||[])].includes('Files');
      const clearDropHighlight=()=>{doc.getElementById('scroll-container')?.classList.remove('drag-over');};
      doc.addEventListener('dragover',event=>{if(isClip(event)||isFile(event)){event.preventDefault();event.dataTransfer.dropEffect='copy';}},true);
      doc.addEventListener('drop',event=>{clearDropHighlight();if(!isClip(event)||event.dataTransfer.files?.length)return;event.preventDefault();event.stopImmediatePropagation();const id=event.dataTransfer.getData('application/x-5e-drawer');
        void import('./drawer.js?v=1.7.0-four-session-integration').then(async m=>{const item=await m.clipGet(id);await window.fiveEClipHostHwp.insert(item);if(item?.moving)await m.clipConsume(item.id);}).catch(error=>message(error?.message||'클립보드 그림을 넣지 못했습니다.',true));},true);
      for(const target of [window,doc.defaultView]){
        target.addEventListener('drop',clearDropHighlight,true);
        target.addEventListener('dragend',clearDropHighlight,true);
        target.addEventListener('blur',clearDropHighlight);
        target.addEventListener('keydown',event=>{if(event.key==='Escape')clearDropHighlight();},true);
      }
      doc.addEventListener('dragleave',event=>{
        const area=doc.getElementById('scroll-container');
        if(event.relatedTarget && area?.contains(event.relatedTarget)){
          if(area.classList.contains('drag-over'))event.stopImmediatePropagation();
        }else clearDropHighlight();
      },true);
    }
    bridge.editor.element.contentDocument.addEventListener('drop',event=>{
      const file=event.dataTransfer?.files?.[0];if(!file || !/\.(5e|5exam|json|hwp|hwpx)$/i.test(file.name)) return;
      event.preventDefault();event.stopImmediatePropagation();
      // 12-08: RHWP 안의 놓기 처리를 가로챘으므로 파란 점선(drag-over)을 직접 지운다.
      bridge.editor.element.contentDocument.getElementById('scroll-container')?.classList.remove('drag-over');
      void run(()=>importFile(file));
    },true);
    bridge.editor.element.contentDocument.addEventListener('compositionstart', () => {
      composing = true;
      clearTimeout(timer);clearTimeout(maintenanceTimer);
      cancelAnimationFrame(figureFrame);figureFrame = 0;
    },true);
    bridge.editor.element.contentDocument.addEventListener('compositionend', () => {
      composing = false;
      // The native end handler runs after this capture listener. It can finish
      // or cancel a composition without emitting another document change.
      queueMicrotask(() => documentChanged(structuralPending ? {} : { mutatedOnly: true }));
    },true);
    // 12-08 성능 개선: 매 키 입력(keyup)과 클릭(pointerup)마다 전체 그림 목록(documentPictures)을 스캔하지 않는다.
    // 그림 선택 변경은 아래 picture-object-selection-changed 이벤트로만 갱신한다.
    bridge.editor.element.contentDocument.addEventListener('pointerup', event => {
      if (!placement || placement.existing || !event.target.closest?.('#scroll-content')) return;
      requestAnimationFrame(() => {
        if (!placement || placement.existing) return;
        placement.target = bridge.insertionTarget();
        panel.querySelector('[data-placement-hint]').textContent = placement.target ? (placement.target.position.cellPath?.length ? '표 셀을 선택했습니다. 확인하면 이 위치에 들어갑니다.' : '본문 위치를 선택했습니다. 확인하면 이 위치에 들어갑니다.') : '본문이나 표 셀을 선택해주세요.';
        updatePlacement();
      });
    });
    bridge.watchView(()=>{if(!inlineSession&&!editing)syncPictureControls();})
    // AI 작업 표시는 화면이 움직일 때(스크롤·확대·문서 변경)만 자리를 다시 잡는다(예전에는 매 프레임).
    bridge.watchView(()=>{if(aiJobs.size)paintAiJobs();});
    bridge.deps.eventBus.on('picture-object-selection-changed',scheduleFigures);
    await bridge.newDocument();documentGeneration=bridge.generation;markBlank();
    await palette.attach();
    toolModes.attach();
    restoredDraft = await readExamDraft().catch(() => null);
    initializing = false;
    savedToken = token();
    panel.querySelector('[data-exam-action="restore"]').hidden = !restoredDraft;
    message('시험지를 작성하거나, 현재 5E 그림을 넣어보세요.'); renderFigures();
  }
  async function open() {
    // Startup creates this workspace before autosaveReady is assigned. Yield
    // once, then let recovery own the modal surface until its choice is made.
    await Promise.resolve();
    await services.whenReady?.();
    // 11-04: 설치형(file://)도 한글 편집기를 앱 안에서 연다(예전에는 별도 「5E 시험지」 창). 편집기 연결이 안 되면 그때만 별도 창으로.
    const separateWindow = hwpInSeparateWindow();
    if(editing && !editing.remote){await returnFromEdit();if(separateWindow)return;}
    if (separateWindow) {
      if (window.fiveEDesktop?.exam?.open) {
        try { await window.fiveEDesktop.exam.open({source:clone(serialize(state.get()))}); }
        catch { panel.hidden = false; syncBackground(); message('시험지 창을 열지 못했습니다. 다른 5E 시험지 창을 닫고 다시 열어주세요.', true); }
      } else { message('시험지 연동은 로컬 웹 미리보기에서 실행해주세요.', true); panel.hidden = false; }
      return;
    }
    panel.hidden = false;
    syncBackground();
    if (bridge) return;
    if (!opening) {
      const ownsBusy = !busy; if (ownsBusy) setBusy(true);
      opening = ensureBridge().finally(() => {opening = null;if (ownsBusy) setBusy(false);});
    }
    await opening;
  }
  nativeRegion.root.addEventListener('click',e=>{const b=e.target.closest('[data-exam-action]');if(b&&!b.disabled){nativeRegion.closeMenu();void run(()=>actions[b.dataset.examAction]?.());}});
  const actions = {
    close:async () => {await flushInline(true);await closeInline();if (window.fiveEExam) return window.fiveEExam.returnToSource(); await fadeOut(panel); panel.hidden = true; syncBackground(); await resumeLinkedPage();document.querySelector('.app-switch-image [data-app-switch="hwp"]')?.focus(); },
    new:async () => { cancelPlacement();await stableSave();await closeInline(); initializing=true;await bridge.newDocument();initializing=false;documentGeneration=bridge.generation;markBlank();markClean();projectId=crypto.randomUUID();figures = new Map(); docName.value = UNTITLED; changed(); },
    insert:() => startSend(),
    // 집중 도구 줄 「그림 화면에서 넣기」: 그림 화면이 비었으면 막지 않고 그림 화면으로 데려가, 다 그린 뒤 그 자리에서 넣게 한다(10-27).
    'insert-from-image':() => { if (!state.get().objects.length) return drawThenSend(); return startSend(); },
    'cancel-placement':() => {cancelPlacement();message('그림 보내기를 취소했습니다.');},
    'confirm-placement':confirmPlacement,
    edit:() => { const ref=bridge.input.cursor.getSelectedPictureRef();if(ref?.type!=='image') throw new Error('시험지에서 그림을 선택해주세요.');return beginEdit(bridge.selectedFigureId(),ref); },
    // 11-06 시안 A3·A4: 그림 단추 줄에서 한 번에 AI 창(이미지 변환 / 그래프 복원) — 한글 위에서, 결과는 같은 자리로.
    'picture-ai-image':() => pictureAi('image'),
    'picture-ai-graph':() => pictureAi('graph'),
    labels:() => { const ref=bridge.input.cursor.getSelectedPictureRef();if(ref?.type!=='image') throw new Error('시험지에서 그림을 선택해주세요.');return editPicture(bridge.selectedFigureId(),ref); },
    // 12-14: 파일 닫기 — 저장하지 않은 변경이 있으면 「저장하고 닫기 / 저장하지 않고 닫기 / 취소」. 닫으면 빈 시험지(자동 저장본은 목록에 남음).
    'close-document':async () => {
      if (!bridge?.input || blankDocument()) { message('닫을 시험지가 없습니다 · 지금은 빈 시험지입니다.'); return; }
      if (documentDirty()) {
        const choice = await showConfirm('저장하지 않은 변경이 있습니다. 닫기 전에 프로젝트 파일(.5e)로 저장할까요? 저장하지 않아도 자동 저장본은 「자동 저장 이어서」에 남습니다.', {
          title:`「${docName.value || UNTITLED}」을 닫을까요?`, icon:'page', className:'exam-close-document-dialog',
          cancelText:'취소', cancelValue:null, okText:'저장하고 닫기', okValue:'save',
          extra:[{label:'저장하지 않고 닫기', value:'discard', role:'discard'}],
        });
        if (!choice) { message('파일을 닫지 않았습니다.'); return; }
        if (choice === 'save') await actions.save();
      }
      await actions.new();
      message('파일을 닫았습니다 · 빈 시험지입니다.');
    },
    save:async () => { await askName(); const blob = await stableSave(); markClean(); download(blob, `${safeName(docName.value)}.5e`); message('작업 파일 다운로드를 시작했습니다. 그림 원본도 함께 들어 있습니다.'); },
    // 맨 위 줄 공통 되돌리기·다시 실행(세 프로그램 같은 자리): 한글 편집 기록을 되돌린다.
    undo:() => { bridge.input?.performUndo?.(); renderFigures(); },
    redo:() => { bridge.input?.performRedo?.(); renderFigures(); },
    'structure-lock':() => { const locked=!bridge.tableLayoutLocked;bridge.setTableLayoutLocked(locked);panel.querySelector('[data-exam-action="structure-lock"]').setAttribute('aria-pressed',String(locked));message(locked?'구조 잠금 · 글만 고칠 수 있습니다. 표·그림의 크기나 틀은 잠금을 풀고 바꾸세요.':'구조 잠금 풀림 · 표·그림의 크기와 틀을 고칠 수 있습니다.'); },
    'open-hwp':() => panel.querySelector('#exam-hwp-file').click(),
    'open-project':() => panel.querySelector('#exam-project-file').click(),
    // ExamPool에 만들어 둔 시험지를 골라 바로 연다(ExamPool 「한글로 보내기」와 같은 조판).
    'open-exampool':() => toolModes.openExamPool(panel.querySelector('[data-exam-menu="file"]')),
    'export-hwpx':() => exportDocument('hwpx'),
    'export-hwp':() => exportDocument('hwp'),
    'export-png':async () => {
      const figure = figures.get(bridge.selectedFigureId());
      if (!figure) {
        // 5E에서 만들지 않은 그림(한글 파일·붙여 넣은 그림)도 고른 그림을 PNG로 저장한다(F093). 예전에는 「먼저 선택」이라 하고 끝났다.
        const ref = bridge.input?.cursor?.getSelectedPictureRef?.();
        if (ref?.type !== 'image') throw new Error('시험지에서 저장할 그림을 먼저 선택해주세요.');
        download(await foreignPicturePng(ref), `${safeName(docName.value)}_그림.png`);
        message('PNG 다운로드를 시작했습니다.');
        return;
      }
      flushFigureNames();
      const ref = bridge.findFigure(figure.id), bytes = bridge.pictureBytes(ref);
      download(new Blob([bytes], {type:'image/png'}), `${safeName(figure.name)}.png`);
      message('편집 원본을 포함한 PNG 다운로드를 시작했습니다.');
    },
    'open-png':() => panel.querySelector('#exam-png-file').click(),
    restore:showDrafts,
    demo:async () => {
      const source = activeSource(), page = source.pages[0]; page.name = '속력 그래프'; page.artboard = { w:80, h:50 };
      const line = (id, x1, y1, x2, y2, order) => ({ id, type:'line', p1:{x:x1-40,y:y1-25}, p2:{x:x2-40,y:y2-25}, layerId:page.layers[0].id, order, rotation:0, strokeLevel:0, strokeWidth:0.3, lineMode:'solid', arrowHead:'none', locked:false });
      page.objects = [line('demo-x',10,40,72,40,0), line('demo-y',10,40,10,7,1), line('demo-a',10,40,35,15,2), line('demo-b',35,15,65,15,3)];
      page.guides = [];
      bridge.insertText('1. 그림은 물체의 운동을 나타낸 것이다. 그래프를 보고 물음에 답하시오.');
      bridge.insertParagraph();
      await insertSource(source, '속력 그래프');
    },
  };
  async function resumeLinkedPage() {
    if (!bridge || !panel.hidden) return;
    const page=state.get().pages.find(p=>p.id===state.get().activePageId),link=page?.meta?.examLink;
    if (!link) return;
    if (editing?.figure.link.tabId===link.tabId && editing?.figure.link.assetId===link.assetId) return;
    if(editing) {const wasHidden=panel.hidden;endEdit();panel.hidden=wasHidden;syncBackground();}
    const figure=[...figures.values()].reverse().find(f=>f.link.tabId===link.tabId && f.link.assetId===link.assetId && bridge.findFigure(f.id));
    if (figure) await beginEdit(figure.id,bridge.findFigure(figure.id));
  }
  window.addEventListener('5e:exam-edit-linked-page',()=>void run(resumeLinkedPage));
  window.addEventListener('5e:exam-unlink-page',event=>{
    connectedAi?.unlinkExamTask?.(event.detail?.link);
    if (editing && !tabs.pageForLink(editing.figure.link)) {
      const wasHidden=panel.hidden;endEdit();panel.hidden=wasHidden;syncBackground();
    }
    syncSourceCrop();
  });
  async function saveEditingProject() {
    if (editing?.external) {await window.fiveEDesktop.exam.saveWorkspace();return;}
    await actions.save();
  }
  async function showDrafts() {
    const rows=await listExamDrafts();
    if (!rows.length) {if(restoredDraft) await loadProject(restoredDraft);return;}
    const box=document.createElement('dialog');box.className='exam-draft-dialog';
    const heading=document.createElement('h3');heading.textContent='자동 저장한 프로젝트';box.append(heading);
    for(const row of rows){const button=document.createElement('button');button.type='button';button.textContent=`${row.name} · ${new Date(row.updatedAt).toLocaleString('ko-KR')}`;button.onclick=()=>{box.close();box.remove();void run(async()=>{await stableSave();await loadProject(await readExamDraft(row.projectId));});};box.append(button);}
    const close=document.createElement('button');close.textContent='닫기';close.onclick=()=>{box.close();box.remove();};box.append(close);document.body.append(box);box.showModal();
  }
  async function exportDocument(format) {
    await askName();
    const startedAt=performance.now();
    try {await writeDocument(format);} catch(error) {recordFeature('hwp','fail',{ms:performance.now()-startedAt,reason:'convert'});throw error;}
    recordFeature('hwp','ok',{ms:performance.now()-startedAt});
  }
  async function writeDocument(format) {
    await stableSave();
    // .hwp는 아직 그대로(1.7.1 B4 보류): 상자(CFB)를 다시 쓰면 내용이 같아도 rhwp가 다시 열 때 줄이 밀린다(BL2 보고서).
    const version=documentVersion(bridge);
    const bytes = format === 'hwp' ? await bridge.exportHwp() : await forHancom(await bridge.exportHwpx());
    assertDocumentVersion(bridge,version);markClean();
    download(new Blob([bytes]), `${safeName(docName.value)}.${format}`);
    message('한글 파일 다운로드를 시작했습니다. 연결된 PNG에 그림 원본이 들어 있습니다.');
  }
  let fileMenuFocus, menuFocusLifetime=0;
  panel.addEventListener('focusin',e=>{if(e.target.closest('.exam-menu'))fileMenuFocus=e.target;});
  function preserveMenuFocus(){
    const open=panel.querySelector('[data-exam-menu][aria-expanded="true"]');if(!open || document.activeElement?.closest('.exam-menu'))return;
    const lifetime=menuFocusLifetime;
    queueMicrotask(()=>{
      if(lifetime!==menuFocusLifetime || !panel.isConnected || panel.hidden || !panel.getClientRects().length ||
        open.getAttribute('aria-expanded')!=='true' || document.activeElement?.closest('.exam-menu'))return;
      const target=fileMenuFocus?.isConnected&&fileMenuFocus.getClientRects().length?fileMenuFocus:open;
      if(!target.disabled)target.focus({preventScroll:true});
    });
  }
  document.addEventListener('focusin',preserveMenuFocus,true);
  function closeMenus() {
    menuFocusLifetime++;
    nativeRegion.closeMenu();
    panel.querySelectorAll('[data-exam-menu]').forEach(button => {
      button.setAttribute('aria-expanded','false');
      panel.querySelector(`#${button.getAttribute('aria-controls')}`).hidden = true;
    });
  }
  function openMenu(button,focus = false) {
    closeMenus(); button.setAttribute('aria-expanded','true');
    const menu = panel.querySelector(`#${button.getAttribute('aria-controls')}`); menu.hidden = false;
    const rect=button.getBoundingClientRect();
    menu.style.left=`${Math.max(8,Math.min(rect.left,innerWidth-menu.offsetWidth-8))}px`;
    menu.style.top=`${rect.bottom+6}px`;
    menu.style.maxHeight=`${Math.max(80,innerHeight-rect.bottom-14)}px`;
    button.focus({preventScroll:true});
    if (focus) [...menu.querySelectorAll('button')].find(item => !item.hidden && item.getClientRects().length && !item.disabled)?.focus();
  }
  panel.addEventListener('dragover',event=>event.preventDefault());
  panel.addEventListener('drop',event=>{
    const file=event.dataTransfer?.files?.[0];if(!file) return;event.preventDefault();
    bridge?.editor?.element?.contentDocument?.getElementById('scroll-container')?.classList.remove('drag-over');
    if(/\.(5e|5exam|json|hwp|hwpx)$/i.test(file.name)) void run(()=>importFile(file));
  });
  // 12-11 개편: 왼쪽 칸은 없앴다. 접는 칸은 오른쪽 「문서의 그림」(띠 탭 줄 오른쪽 끝 단추 · ⌘\\), 상태는 기억한다.
  // 「기본」 모드(한글 리본 그대로)는 들어갈 때마다 접고, 그때 편 것은 그때만(기억하는 값은 집중 모드 것).
  const figsKey='5e.hwp.figsCollapsed';let figsPref=false,basicOpen=false;try{figsPref=localStorage.getItem(figsKey)==='1';}catch{}
  const isBasic=()=>panel.dataset.toolMode==='basic';
  const paintFigsPane=()=>{const collapsed=isBasic()?!basicOpen:figsPref;panel.classList.toggle('exam-figs-collapsed',collapsed);const label=collapsed?'문서의 그림 칸 펴기':'문서의 그림 칸 접기';for(const t of panel.querySelectorAll('[data-exam-figs-toggle]')){t.setAttribute('aria-pressed',String(!collapsed));t.setAttribute('title',`${label} (⌘\\)`);t.setAttribute('aria-label',label);}};
  paintFigsPane();
  new MutationObserver(()=>{if(!isBasic())basicOpen=false;paintFigsPane();}).observe(panel,{attributes:true,attributeFilter:['data-tool-mode']});
  const toggleFigsPane=()=>{if(isBasic())basicOpen=!basicOpen;else{figsPref=!figsPref;try{localStorage.setItem(figsKey,figsPref?'1':'0');}catch{}}paintFigsPane();};
  // 「기본」 모드는 띠가 없어(한글 리본) 같은 단추를 머리줄 오른쪽에 둔다 — 띠 쪽 단추를 본떠 만든다.
  {const src=panel.querySelector('.er-tabs [data-exam-figs-toggle]'),fileMenu=panel.querySelector('[data-exam-menu="file"]');if(src&&fileMenu){const top=src.cloneNode(true);top.classList.add('exam-figs-toggle-top');(fileMenu.closest('.exam-menu')||fileMenu).before(top);}}
  panel.addEventListener('click',event=>{if(event.target.closest('[data-exam-figs-toggle]'))toggleFigsPane();});
  paintFigsPane();
  window.fiveEHwpToggleFigures=()=>{if(panel.hidden)return false;toggleFigsPane();return true;};// ⌘\\(global-shortcuts.js 「초점 있는 칸 접기」)
  panel.addEventListener('click', event => {
    const menu = event.target.closest('[data-exam-menu]');
    if (menu && !menu.disabled) {if (menu.getAttribute('aria-expanded') === 'true') closeMenus(); else openMenu(menu);return;}
    const button = event.target.closest('[data-exam-action]');
    // 12-09: 이미 닫힌 뒤 늦게 눌린 닫기 단추(흐려지는 동안 ⌥⌘1 등으로 한 번 더)는 버린다 — 연결된 페이지 되살리기가 두 번 돌았다.
    if (button?.dataset.examAction === 'close' && panel.hidden && !window.fiveEExam) return;
    if (button && !button.disabled) {
      const action=button.dataset.examAction;
      // 1.7.1 B6: 조각 편집 중이면 막지 않고 「수정 저장하고 계속 / 저장하지 않고 계속 / 취소」를 물은 뒤 이어서 한다.
      if(palette.contentEditing&&['close','close-document','new','open-hwp','open-project','open-exampool','demo','restore'].includes(action)){
        closeMenus();
        void finishContentEdit().then(async ok=>{
          if(!ok)return;
          await until(()=>!busy);
          // 파일 고르는 창은 누른 순간에만 열린다(Safari) — 기다린 뒤에는 파일 메뉴를 다시 펼쳐 그 항목에 커서를 둔다.
          if(['open-hwp','open-project'].includes(action)){
            const file=panel.querySelector('[data-exam-menu="file"]');openMenu(file);
            panel.querySelector(`#exam-file-menu [data-exam-action="${action}"]`)?.focus();
            message(`조각 편집을 마쳤습니다. 「${button.textContent.trim()}」를 다시 누르면 파일을 고릅니다.`);
            return;
          }
          void run(() => actions[action]?.());
        }).catch(error=>message(error.message,true));
        return;
      }
      closeMenus();
      void run(() => actions[action]?.()).then(()=>{
        // The opener becomes focusable after run releases its busy state.
        if(action==='close' && panel.hidden && !window.fiveEExam)document.querySelector('.app-switch-image [data-app-switch="hwp"]')?.focus();
      });
    }
  });
  document.addEventListener('pointerdown', event => {if (!event.target.closest('.exam-menu,.exam-region-surface')) closeMenus();});
  function closeOpenMenu(event) {
    if (event.key!=='Escape' || event.isComposing) return;
    const open=panel.querySelector('[data-exam-menu][aria-expanded="true"]');
    if (!open) return;
    event.preventDefault();event.stopImmediatePropagation();closeMenus();open.focus({preventScroll:true});
  }
  document.addEventListener('keydown',closeOpenMenu,true);
  // 1.7.1(검사 81): 클립보드 창(.clp·크게 보기 .clpb, 지금은 띠 .cbs)은 role="dialog"이지만 닫혀 있어도 화면 상자를 가져 「안쪽 대화상자」로 세어졌다
  // → 그림 배치 중 Esc(취소)·Enter(확정)가 먹지 않았다. 클립보드는 실제로 열려 있을 때만 센다(열려 있으면 Esc는 클립보드가 먼저 닫음).
  function innerDialogOpen(owner) {
    const clip = owner.defaultView?.fiveEClipboard || window.fiveEClipboard, clipOpen = !!clip?.isOpen?.();
    return [...owner.querySelectorAll('dialog[open],.modal-overlay,[role="dialog"],[role="alertdialog"]')]
      .some(node => node !== panel && !node.hidden && node.getClientRects().length && (clipOpen || !node.matches('.clp,.clpb,.cbs')));
  }
  function confirmPlacementWithKey(event) {
    if (!placement || panel.hidden || event.isComposing || event.keyCode === 229 || compositionActive() || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !['Enter',' '].includes(event.key)) return;
    const nativeInput = event.target === bridge?.input?.textarea;
    if (!nativeInput && event.target.closest?.('input,textarea,select,button,[contenteditable="true"]')) return;
    const owner = event.target?.ownerDocument || document;
    if (innerDialogOpen(owner)) return;
    consumeConfirmationPress(event);
    const button = panel.querySelector('[data-exam-action="confirm-placement"]');
    if (!event.repeat && !button.disabled) void run(confirmPlacement);
  }
  document.addEventListener('keydown',confirmPlacementWithKey,true);
  function closeWorkspaceWithEscape(event) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat || compositionActive() || panel.hidden || busy) return;
    // Inner dialogs, label editing and RHWP's own cancellation get first use.
    if (inlineEditor.active || !pictureSettings.root.hidden) return;
    const owner = event.target?.ownerDocument || document;
    if (innerDialogOpen(owner)) return;
    if (placement) { event.preventDefault(); event.stopImmediatePropagation(); cancelPlacement(); message('그림 보내기를 취소했습니다.'); return; }
    // 11-12 사용자: 5E_image·5E_exam·5E_hwp는 서로 호환되는 각각 다른 프로그램 — Esc로 한글 화면을 닫고 5E_image로 넘어가지 않는다.
    // (예전엔 그림 선택이 풀린 상태에서 Esc 한 번에 한글 화면이 닫히고 5E_image 편집으로 넘어갔다.) 프로그램 전환은 ⌥⌘1~3·로고 메뉴로만.
  }
  document.addEventListener('keydown',closeWorkspaceWithEscape);
  panel.addEventListener('keydown', event => {
    const trigger = event.target.closest('[data-exam-menu]');
    const menu = event.target.closest('.exam-menu-popup');
    if (trigger && event.key === 'ArrowDown') {event.preventDefault();openMenu(trigger,true);}
    else if (menu && ['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
      event.preventDefault();
      const items = [...menu.querySelectorAll('button')].filter(item => !item.hidden && item.getClientRects().length && !item.disabled);
      const index = items.indexOf(document.activeElement), next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
      items[next]?.focus();
    } else if (event.key === 'Tab') closeMenus();
  });
  state.subscribe(() => {syncSourceCrop();scheduleSourcePosition();syncTabNames();if(!window.fiveEExam && !restoringWorkspace) {workspaceChanged();}});
  let publishTimer;
  function workspaceChanged() {
    scheduleSourcePosition();workspaceStamp++;scheduleSave();
    if(window.fiveEDesktop?.exam?.workspaceChanged) {clearTimeout(publishTimer);publishTimer=setTimeout(()=>void window.fiveEDesktop.exam.workspaceChanged().catch(()=>{}),250);}
  }
  window.addEventListener('5e:exam-workspace-changed',workspaceChanged);
  window.fiveEExam?.onWorkspaceChanged(()=>{workspaceStamp++;scheduleSave();void refreshInline().catch(error=>message(error.message,true));});
  window.addEventListener('5e:exam-ai-names-changed',() => syncTabNames('ai'));
  const receiveNames = names => {
    remoteNames.clear();for (const {link,name} of names) {validateExamLink(link);remoteNames.set(linkKey(link),name);}
    renderedFigures = ''; renderFigures(); scheduleSave();
  };
  window.fiveEExam?.onNames(receiveNames);
  if (window.fiveEExam) void window.fiveEExam.getNames().then(receiveNames).catch(error => message(error.message,true));
  function saveShortcut(event) {
    if ((panel.hidden && bar.hidden) || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return;
    event.preventDefault(); event.stopImmediatePropagation();
    void run(saveEditingProject);
  }
  document.addEventListener('keydown', saveShortcut, true);
  // 맨 위 줄 단추·왼쪽 칸을 누른 뒤처럼 초점이 편집기 밖에 있어도 ⌘Z·⇧⌘Z(윈도우 Ctrl+Z·Ctrl+Y)는 맨 위 줄 되돌리기와 같게(F092).
  // 편집기 안의 키는 편집기가 받는다(iframe이라 여기로 오지 않음). 글 칸·안쪽 창·그림 고치기 중에는 받지 않는다.
  function historyShortcut(event) {
    if (panel.hidden || panel.dataset.modal === 'false' || event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey || !(event.metaKey || event.ctrlKey)) return;
    const key = /^Key[A-Z]$/.test(event.code || '') ? event.code.slice(3).toLowerCase() : String(event.key || '').toLowerCase();
    const redo = (key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey && event.ctrlKey && !event.metaKey);
    if (!(key === 'z' && !event.shiftKey) && !redo) return;
    if (event.target?.closest?.('input:not([type=checkbox]):not([type=radio]):not([type=button]),textarea,select,[contenteditable="true"],[contenteditable=""]')) return;
    if (!bridge || busy || editing || inlineEditor.active || !pictureSettings.root.hidden || palette.contentEditing || innerDialogOpen(document)) return;
    const button = panel.querySelector(`[data-exam-action="${redo ? 'redo' : 'undo'}"]`);
    if (!button || button.disabled) return;
    event.preventDefault();
    void run(() => actions[redo ? 'redo' : 'undo']());
  }
  document.addEventListener('keydown', historyShortcut);
  async function returnFromEdit(){
    services.commitActiveText?.();
    const session=editing;
    if(editing?.external)await window.fiveEDesktop.exam.finish({requestId:editing.requestId,apply:false});
    endEdit();
    if (session && !session.external) await bridge?.revealFigure(session.id,{generation:session.generation});
    message('한글 문서의 원래 그림으로 돌아왔습니다. 수정 내용은 작업 탭에 남아 있습니다.');scheduleSave();
  }
  async function readFile(input, load, maxBytes = EXAM_PROJECT_MAX_BYTES) {
    const file = input.files[0]; if (!file) return;
    try {
      await run(async () => {
        if (file.size > maxBytes) throw new Error(`최대 ${maxBytes / (1024 * 1024)} MiB 파일을 열 수 있습니다.`);
        // Safari can revoke a selected disk file when the picker is cleared.
        // Retain the selection until all bytes have been copied into memory.
        let bytes;
        try { bytes = new Uint8Array(await file.arrayBuffer()); }
        catch (cause) {
          // FileReader uses Safari's picker-granted file access directly. Keep
          // the selected File alive throughout the provider download/read.
          try {bytes=new Uint8Array(await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.onabort=()=>reject(new Error('파일 읽기가 취소되었습니다.'));reader.readAsArrayBuffer(file);}));}
          catch(error){throw new Error(`“${file.name}”을 읽지 못했습니다. 저장 위치의 파일 읽기가 완료되지 않았습니다. 파일을 다시 선택해 주세요.`,{cause:error});}
        }
        await stableSave(); await load(bytes, file.name);
        if (input.id === 'exam-hwp-file' && pendingDocumentInsertion) {
          const captured = pendingDocumentInsertion;
          pendingDocumentInsertion = null;
          await preparePlacement(captured);
        }
      });
    } finally {
      if (input.files?.[0] === file) input.value = '';
    }
  }
  panel.querySelector('#exam-project-file').addEventListener('change', event => readFile(event.target, loadProject));
  panel.querySelector('#exam-hwp-file').addEventListener('change', event => readFile(event.target, loadDocument));
  panel.querySelector('#exam-png-file').addEventListener('change', event => readFile(event.target, async bytes => {
    const figure = readEditablePng(bytes, prepareLoadedProject);
    if (!figure) throw new Error('이 PNG에는 5E 원본이 없습니다. 원본 포함 PNG나 .5e 파일을 열어주세요.');
    await aiReady; await tabs.activate(figure); actions.close();
  },EDITABLE_PNG_MAX_BYTES));
  registerUnsavedCheck(() => Boolean(editing || (bridge?.input && savedToken !== token())));
  window.addEventListener('beforeunload', event => {
    if (editing || (bridge?.input && savedToken !== token())) { event.preventDefault(); event.returnValue = ''; }
  });
  // 그림 화면 아래 막대의 「한글에 넣기」 단추는 10-21 사용자 결정으로 없앴다(입구는 맨 위 줄 「hwp」 하나).
  // 지금 그림에서 영역을 골라 넣는 동작은 5E_hwp 집중 도구 줄 「그림 → 그림 화면에서 넣기」와 다른 창의 보내기 요청(5e:exam-send-canvas)으로 한다.
  // 초기화가 여기까지 끝났다는 표시(예전에는 이 자리에서 붙던 아래 막대 단추가 그 신호였다 — 검사 도우미 ready가 기다린다).
  panel.dataset.examReady = 'true';
  // 맨 위 줄 「hwp」(app-switch.js)가 한글 문서를 연다.
  // 맨 위 전환 줄의 「hwp」. 다른 작업으로 바쁘면 받지 않고, 받았는지는 detail.accepted로 알려 전환 쪽이 잠시 뒤 다시 부탁하게 한다.
  // 1.7.1 B1: Lite는 조판을 열지 않는다 — 말없이 끝내지 않고 「정식판에서 됩니다」 안내(view-mode.js requirePro), Pro로 바꾸면 이어서 연다.
  const liteBlocked = (what, resume) => { if (document.documentElement.dataset.mode !== 'lite') return false;
    void Promise.resolve(window.fiveERequirePro?.(what) ?? false).then(ok => { if (ok && document.documentElement.dataset.mode !== 'lite') resume(); }); return true; };
  window.addEventListener('5e:hwp-open',event=>{if(busy)return;if(event.detail)event.detail.accepted=true;if(liteBlocked('한글 시험지(5E_hwp)',()=>void run(open)))return;void run(open);});
  panel.querySelector('#exam-hwp-file').addEventListener('cancel',()=>{pendingDocumentInsertion=null;message('문서 열기를 취소했습니다.');});
  // 다른 창에서 보내 온 요청은 조판 창이 바쁘면 예전에는 알림 없이 버려졌다(점검 하). 버리는 대신 이유를 알린다.
  const sendFromElsewhere = task => {
    if (liteBlocked('한글 시험지로 보내기', () => sendFromElsewhere(task))) return;
    if (busy) {const text='한글 시험지 창이 다른 작업 중이라 보내지 못했습니다. 작업이 끝난 뒤 다시 보내세요.';message(text,true);if(panel.hidden)void services.reportError?.(text);return;}
    void run(task);
  };
  window.addEventListener('5e:exam-send-ai', event => sendFromElsewhere(() => startSend(event.detail)));
  window.addEventListener('5e:exam-send-graph', event => sendFromElsewhere(() => startSend(null,event.detail)));
  // 5E 라이브러리 창 「보내기 → 한글 시험지로」: 그림을 작업대에 넣은 뒤 「현재 영역 삽입…」과 같은 길로 보낸다.
  window.addEventListener('5e:exam-send-canvas', () => sendFromElsewhere(() => startSend()));
  async function receiveSource(path) {
    const request = ++incomingRequest;
    const response = await fetch(path, {cache:'no-store'}); if (!response.ok) throw new Error('그림 열기 요청이 만료되었습니다.');
    const payload = await response.json(), source = payload.source || payload; prepareLoadedProject(source);
    await services.whenReady?.();
    if (request !== incomingRequest) return;
    if (payload.captured) { await preparePlacement({...payload.captured,source});return; }
    if (editing) { pendingSource = source; message('새 그림을 받았습니다. 현재 그림 편집을 마치면 불러옵니다.'); }
    else { applyLoaded(state, source); message('5E에서 보낸 그림을 받았습니다. 현재 그림 넣기로 시험지에 넣으세요.'); }
  }
  window.addEventListener('5e:exam-source-url', event => {
    if (!/^\/exam-seed\/[a-f0-9]{48}$/.test(event.detail)) return;
    void receiveSource(event.detail).catch(error => message(error.message, true));
  });
  if (new URLSearchParams(location.search).get('exam') === '1') void (async () => {
    const seed = new URLSearchParams(location.search).get('examSeed');
    let sourceError;
    if (seed && /^[a-f0-9]{48}$/.test(seed)) {
      try { await receiveSource(`/exam-seed/${seed}`); } catch (error) { sourceError = error; }
    }
    await open();
    if (sourceError) message('그림 전달이 만료되었습니다. 5E에서 시험지를 다시 열거나 자동 저장을 이어서 여세요.', true);
  })().catch(error => message(error.message, true));
  services.configurePortableProjectIO({saveExam:async()=>{
    if(window.fiveEDesktop?.exam?.projectSnapshot){const bytes=await window.fiveEDesktop.exam.projectSnapshot();return bytes?new Blob([bytes],{type:'application/zip'}):null;}
    return bridge?.input ? stableSave() : null;
  },snapshot:captureWorkspace,restore:restoreWorkspace,openExam:async bytes=>{await open();if(hwpInSeparateWindow() && window.fiveEDesktop?.exam?.openProject) await window.fiveEDesktop.exam.openProject(bytes.buffer);else {if(!blankDocument() && bridge?.input) await stableSave();await loadProject(bytes);}/* 다른 열기 경로처럼 지금 작업을 먼저 저장(H4) */}});
  window.fiveEDesktop?.exam?.onWorkspaceRequest(async request=>{
    try {
      let value;
      if (request.ownerRequest) {
        const {editRequestId,link} = request.ownerRequest;
        if (!editing?.external || editing.requestId !== editRequestId || editing.figure.link.tabId !== link.tabId || editing.figure.link.assetId !== link.assetId) throw new Error('시험지 편집 연결이 만료되었습니다.');
        const page = tabs.pageForLink(link);
        value = {pageId:page?.id || null,activePageId:state.get().activePageId,link:page ? clone(page.meta.examLink) : null,ai:connectedAi?.activeExamTask?.() || null};
      } else value=request.restore?await restoreWorkspace(request.restore):await captureWorkspace();
      await window.fiveEDesktop.exam.workspaceReply({requestId:request.requestId,value});
    }
    catch(error){await window.fiveEDesktop.exam.workspaceReply({requestId:request.requestId,error:error.message});}
  });
  window.fiveEDesktop?.exam?.onAnnotationsRequest(async request=>{
    try {
      await services.whenReady?.();await aiReady;
      const figure=normalizeExamFigure(request.figure);prepareLoadedProject(figure.source);
      let value;
      if(request.kind === 'read') value=await tabs.readAnnotations(figure);
      else if(request.kind === 'patch') value=await tabs.patchAnnotations(figure,request.baseline,request.edited,{render:request.render});
      else if(request.kind === 'revision') {await tabs.markAnnotationRevision(figure);value={labels:annotationsFor(figure.source)};}
      else throw new Error('지원하지 않는 라벨 편집 요청입니다.');
      await window.fiveEDesktop.exam.annotationsReply({requestId:request.requestId,value});
    } catch(error) {await window.fiveEDesktop.exam.annotationsReply({requestId:request.requestId,error:error.message});}
  });
  window.fiveEDesktop?.exam?.onEdit(async request => {
    await services.whenReady?.(); await aiReady;
    if (!await idleWithin()) {message(BUSY_TIMEOUT,true);await window.fiveEDesktop.exam.finish({requestId:request.requestId,error:BUSY_TIMEOUT}).catch(()=>{});return;}
    await run(async () => {
      try {
        if (editing) throw new Error('현재 그림 편집을 마친 뒤 다른 그림을 여세요.');
        const figure = normalizeExamFigure(request.figure); prepareLoadedProject(figure.source);
        const activated = await tabs.activate(figure);
        editing = {...activated,id:figure.id,external:true,requestId:request.requestId};
        bar.querySelector('#exam-edit-name').textContent = `${figure.name} 편집 중`;
        editing.baseBounds=clone(figure.render?.bounds);bar.hidden=false;syncSourceControls();document.body.classList.add('exam-editing');syncBackground();
        requestAnimationFrame(() => { if (editing) fitEditView(editing.baseBounds); });
    // 떠 있는 창: 창 크기가 자리 잡은 뒤(두 프레임 뒤) 한 번 더 맞춘다 — 영역 상자·「문서에 반영」 줄이 창 안 그림에 붙는다.
    if (editing.float) { const session = editing; requestAnimationFrame(() => requestAnimationFrame(() => { if (editing === session) { window.dispatchEvent(new Event('resize')); fitEditView(editing.baseBounds); syncSourceControls(); } })); }
        message('원래 작업 탭입니다. 수정한 뒤 시험지에 반영하세요.');
      } catch (error) {await window.fiveEDesktop.exam.finish({requestId:request.requestId,error:error.message});throw error;}
    });
  });
  window.fiveEExam?.onProjectOpen(async request=>{
    if(!await idleWithin()){message(BUSY_TIMEOUT,true);await window.fiveEExam.projectSnapshotReply({requestId:request.requestId,error:BUSY_TIMEOUT}).catch(()=>{});return;}
    await run(async()=>{
      try{endEdit();await stableSave();await loadProject(new Uint8Array(request.bytes));await window.fiveEExam.projectSnapshotReply({requestId:request.requestId});}
      catch(error){await window.fiveEExam.projectSnapshotReply({requestId:request.requestId,error:error.message});throw error;}
    });
  });
  window.fiveEExam?.onProjectSnapshot(async request=>{
    try{const blob=await stableSave();await window.fiveEExam.projectSnapshotReply({requestId:request.requestId,bytes:await blob.arrayBuffer()});}
    catch(error){await window.fiveEExam.projectSnapshotReply({requestId:request.requestId,error:error.message});}
  });
  window.fiveEExam?.onSaveWorkspace(()=>void run(actions.save));
  window.fiveEExam?.onResult(async result => {
    if (!await idleWithin()) {message(BUSY_TIMEOUT,true);await window.fiveEExam.ack({requestId:result.requestId,error:BUSY_TIMEOUT}).catch(()=>{});return;}
    await run(async () => {
      if (!editing?.remote || editing.requestId !== result.requestId) {await window.fiveEExam.ack({requestId:result.requestId,error:'시험지의 편집 연결이 만료되었습니다.'});return;}
      try {
        let figure;
        if (result.error) {endEdit();message(result.error,true);}
        else if (result.apply) {figure = await commitEdit(result.captured);}
        else {endEdit();message('시험지로 돌아왔습니다. 5E의 수정 내용은 작업 탭에 남아 있습니다.');scheduleSave();}
        await window.fiveEExam.ack({requestId:result.requestId,...(figure ? {figure} : {})});
        if (pendingSource?.source && pendingSource?.render) {const next = pendingSource;pendingSource = null;await preparePlacement(next);}
      } catch (error) {await window.fiveEExam.ack({requestId:result.requestId,error:error.message});throw error;}
    });
  });
  window.fiveEDesktop?.exam?.onCancel(() => {if (editing?.external) {endEdit();message('시험지 창을 닫았습니다. 수정 내용은 5E 작업 탭에 남아 있습니다.');}});
  // ExamPool v1 boundary: content fields use the existing ExamPool names and
  // the image is an immutable confirmed snapshot. No live canvas is sampled.
  async function receiveQuestion(packet) {
    if (busy || placement || editing) throw new Error('현재 한글 그림 작업을 마친 뒤 문항을 보내세요.');
    if (hwpInSeparateWindow()) throw new Error('문항 전달은 로컬 웹 미리보기에서 한글 편집기를 열어 사용하세요.');
    const q = packet?.question, snapshot = packet?.figure;
    if (packet?.format !== '5e-exampool' || packet.version !== 1 || !q || typeof q.id !== 'string' ||
        !['number','passage','ask'].every(key => typeof q[key] === 'string') || !Array.isArray(q.bogi_items) || !Array.isArray(q.choices) || q.choices.length !== 5) throw new Error('문항 전달 데이터가 올바르지 않습니다.');
    let image, figure;
    if (snapshot) {
      if (!snapshot.confirmedAt || !/^data:image\/png;base64,/.test(snapshot.png)) throw new Error('확정한 그림이 아닙니다.');
      const raw = base64Bytes(snapshot.png.split(',')[1]);
      const id = crypto.randomUUID();
      if (snapshot.source) {
        prepareLoadedProject(clone(snapshot.source));
        figure = normalizeExamFigure({id,name:snapshot.name,version:1,source:clone(snapshot.source),render:clone(snapshot.render),
          link:{tabId:crypto.randomUUID(),assetId:crypto.randomUUID()},
          exampool:{questionId:q.id,assetId:snapshot.assetId,confirmedRevisionId:snapshot.id,confirmedAt:snapshot.confirmedAt}});
      }
      image = {id,bytes:figure ? embedEditablePng(raw,figure,prepareLoadedProject) : raw,
        widthMm:Math.min(80,snapshot.widthMm),heightMm:snapshot.heightMm*Math.min(1,80/snapshot.widthMm),pixelWidth:snapshot.pixelWidth,pixelHeight:snapshot.pixelHeight};
    }
    await open();
    if (busy || placement || editing) throw new Error('한글 편집기가 준비된 뒤 다시 보내세요.');
    setBusy(true);
    try {
      await flushInline(true);await closeInline();await repairLinks();
      const input = bridge.input, cursor = input.getCursorPosition();
      if (cursor.cellPath?.length || input.cursor.isInHeaderFooter?.() || input.cursor.isInFootnote?.()) throw new Error('한글 본문에 커서를 놓고 문항을 다시 보내세요.');
      const textAlignment = bridge.wasm.getParaPropertiesAt(cursor.sectionIndex,cursor.paragraphIndex)?.alignment || 'justify';
      const lines = text => String(text).split(/\r?\n/);
      if(image)requireStructureEdit(bridge);
      bridge.transaction('exampool-question', () => {
        if (bridge.wasm.getParagraphLength(cursor.sectionIndex,cursor.paragraphIndex)>0) bridge.insertParagraph();
        const append = text => {for (const line of lines(text)) {bridge.insertText(line);bridge.insertParagraph();}};
        append((q.number ? q.number + '. ' : '') + q.passage);
        if (image) {
          const ref = bridge.insertFigure(image);
          // RHWP's text length excludes picture controls. Splitting at zero
          // moves the picture to the next paragraph, then every following line.
          const offsets = bridge.wasm.getControlTextPositions(ref.sec,ref.ppi);
          const after = Math.max(bridge.wasm.getParagraphLength(ref.sec,ref.ppi),...offsets.map(offset => offset+1));
          const split = JSON.parse(bridge.wasm.splitParagraph(ref.sec,ref.ppi,after,null));
          if (!split.ok) throw new Error('그림 뒤의 문단을 만들지 못했습니다.');
          input.cursor.moveTo({sectionIndex:ref.sec,paragraphIndex:split.paraIdx,charOffset:0});
          bridge.wasm.applyParaFormat(ref.sec,split.paraIdx,JSON.stringify({alignment:textAlignment}));
        }
        append(q.ask);
        if (q.bogi_items.some(row => row.text.trim())) {append('〈보기〉');q.bogi_items.forEach((row,index) => append((row.label || ['ㄱ','ㄴ','ㄷ'][index] || String(index+1)) + '. ' + row.text));}
        q.choices.forEach((row,index) => append(['①','②','③','④','⑤'][index] + ' ' + row.text));
        return true;
      });
      if (figure) figures.set(figure.id,figure);
      changed();message('문항과 확정 그림을 넣었습니다. 한글에서 최종 조판하고 .hwp 또는 .hwpx로 저장하세요.');
    } finally {setBusy(false);}
  }
  // ExamPool 시험지 구성에서 만든 시험지 한 부(HWPX)를 5E 시험지 편집기에서 연다(최종 검수).
  const transferDocument = createDocumentTransfer({
    open, blocked: () => busy || placement || editing, setBusy,
    save: () => bridge?.input ? stableSave() : undefined, load: (bytes,name) => loadDocument(bytes,name,{portableLayout:true}),
  });
  async function receiveExamDocument(bytes,name,options={}){
    await transferDocument(bytes, name);
    // 12-08 4단계: 최근 기출 사전 변환 메타데이터(그림/그래프 종류 · 사전 편집 가능 표시) 반영
    const preFigs=options?.preconverted?.figures;
    if(Array.isArray(preFigs)&&preFigs.length){
      const pics=bridge?.documentPictures()||[];
      for(const meta of preFigs){
        const pic=pics[meta.index];if(!pic)continue;
        const fid=figures.get(pic.id)?.id||`unlinked:${bridge.generation}:${pictureKey(pic.ref)}`;
        if(meta.kind==='graph'||meta.kind==='image')figureKinds.set(fid,meta.kind);
        if(meta.confirmed)confirmedFigures.add(fid);
      }
      renderedFigures='';renderFigures();
    }
    // 시험지 맨 앞은 1pt 빈 문단(쪽 위 자리)이라, 커서가 거기 있으면 오른쪽 글자 크기가 「1.0 pt」로 보였다(10-28) — 첫 문항으로 옮긴다.
    try{const w=bridge.wasm;if(w?.getParagraphLength?.(0,0)===1&&w.getParagraphLength(0,1)>=0)bridge.input?.cursor?.moveTo?.({sectionIndex:0,paragraphIndex:1,charOffset:0});}catch{}
    message(options?.preconverted?'미리 변환된 수능 양식 시험지를 열었습니다. 그림을 눌러 바로 편집하세요.':'수능 양식 시험지를 열었습니다. 최종 검수 후 한글로 저장하세요.');
  }
  async function receiveStructuredQuestion(packet){
    if(busy||placement||editing)throw Error('현재 한글 그림 작업을 마친 뒤 문항을 보내세요.');
    if(hwpInSeparateWindow())throw Error('로컬 웹 미리보기에서 문항 시트를 열어 한글로 보내세요.');
    if(packet?.format!=='5e-question-sheet-v2'||![1,2].includes(packet.version))throw Error('문항 전달 형식이 올바르지 않습니다.');
    await open();if(busy||placement||editing)throw Error('한글 편집기가 준비된 뒤 다시 보내세요.');setBusy(true);
    try{
      if(packet.version===2){
        await flushInline(true);await closeInline();await repairLinks();
        const input=bridge.input,cursor=input.getCursorPosition();
        if(cursor.cellPath?.length||input.cursor.isInHeaderFooter?.()||input.cursor.isInFootnote?.())throw Error('한글 본문에 커서를 놓고 문항을 다시 보내세요.');
        requireStructureEdit(bridge);
        const version=documentVersion(bridge);
        const target=bridge.wasm.borrowDocumentHandle(),Document=target.constructor,source=await openApprovedQuestion(Document,packet.question,packet.typeset);
        try{
          assertDocumentVersion(bridge,version);
          const empty=target.getSectionCount()===1&&target.getParagraphCount(0)===1&&target.getParagraphLength(0,0)===0;
          if(!empty&&!sameColumnGeometry(source,target,cursor.sectionIndex))throw Error(packet.typeset.pageMode==='question-column'?'문항 전용 용지와 현재 문서의 규격이 다릅니다. 문항 HWPX를 열어 작업하세요. 전체 시험지 조립은 추후 지원합니다.':`조판과 시험지의 용지·여백·단 너비가 다릅니다. 시험지를 ${packet.typeset.profile.paper}·${packet.typeset.profile.columns}단과 저장한 조판의 여백·단 간격으로 맞추거나 문항 HWPX를 열어 작업하세요.`);
          // 넣기가 실패하면 문서는 되돌아가므로 엄격 내보내기도 넣기 전 상태로 되돌린다(M2).
          const approvedBefore=bridge.approvedQuestionGeneration;
          await bridge.enableApprovedQuestionExport();
          let recovered;
          try{bridge.transaction('approved-question',()=>{
            assertDocumentVersion(bridge,version);
            requireStructureEdit(bridge);
            if(empty){target.setPageDef(0,source.getPageDef(0));const col=JSON.parse(source.getColumnDef(0));target.setColumnDef(0,col.columnCount,col.columnType,col.sameWidth,col.spacing);}
            // Insert at a paragraph boundary; never split a native table or
            // replace the approved document with another HTML conversion.
            if(target.getParagraphLength(cursor.sectionIndex,cursor.paragraphIndex)>0)bridge.insertParagraph();
            const pos=input.getCursorPosition(),before=Math.max(1,pos.paragraphIndex);
            const inserted=insertApprovedQuestion(target,source,pos.sectionIndex,before,{
              preflight:true,message:'저장한 문항 조판을 넣지 못했습니다.',
            });
            input.cursor.moveTo({sectionIndex:pos.sectionIndex,paragraphIndex:inserted.end-1,charOffset:0});
            recovered=bridge.recoverFigures(prepareLoadedProject);
            if(new Set([...figures.keys(),...recovered.keys()]).size>500)throw Error('시험지의 5E 그림은 500개까지 보관할 수 있습니다.');
            return true;
          });}catch(error){bridge.approvedQuestionGeneration=approvedBefore;throw error;}
          for(const [id,figure] of recovered)figures.set(id,figure);
          changed();renderFigures();message('저장한 조판을 넣었습니다. 글·표·수식·그림을 각각 편집할 수 있습니다.');
          return {warnings:[]};
        }finally{source.free();}
      }
      const position=bridge.input.getCursorPosition(),pageDef=bridge.wasm.getPageDef(position.sectionIndex),columnDef=bridge.wasm.getColumnDef(position.sectionIndex);
      if(columnDef.columnCount>1&&!columnDef.sameWidth)throw Error('문항을 넣을 단을 같은 너비로 맞춘 뒤 다시 보내세요.');
      const available=(pageDef.width-pageDef.marginLeft-pageDef.marginRight-(pageDef.marginGutter||0)-(columnDef.spacing||0)*(columnDef.columnCount-1))/Math.max(1,columnDef.columnCount)/75-32;
      if(available<120)throw Error('문항을 넣을 단이 너무 좁습니다. 단 수를 줄이거나 용지 너비를 넓혀주세요.');
      const width=Math.min(540,available);
      const plan=await buildQuestionHtml(packet.question,async f=>{
        const image=new Image();image.src=f.data;await image.decode();
        if(image.naturalWidth*image.naturalHeight>40000000)throw Error('한글로 보낼 그림 크기를 줄여주세요.');
        let bytes=base64Bytes(f.data.split(',')[1]);
        if(!f.data.startsWith('data:image/png;')){
          const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.getContext('2d').drawImage(image,0,0);
          bytes=new Uint8Array(await(await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('그림을 PNG로 바꾸지 못했습니다.')),'image/png'))).arrayBuffer());
        }
        const original=readEditablePng(bytes,prepareLoadedProject)||(f.editable?.source?{id:f.editable.id||crypto.randomUUID(),name:f.name.slice(0,200),version:1,source:clone(f.editable.source),render:clone(f.editable.render)}:null);
        if(original){const independent=forkExamFigure(normalizeExamFigure(original));bytes=embedEditablePng(bytes,independent,prepareLoadedProject);}
        let raw='';for(let i=0;i<bytes.length;i+=32768)raw+=String.fromCharCode(...bytes.subarray(i,i+32768));
        return {...f,data:'data:image/png;base64,'+btoa(raw),width:image.naturalWidth,height:image.naturalHeight};
      },width);
      await flushInline(true);await closeInline();await repairLinks();
      const Document=bridge.wasm.borrowDocumentHandle().constructor,staged=Document.createEmpty();
      try{staged.createBlankDocument();const result=JSON.parse(staged.pasteHtml(0,0,0,plan.html));if(!result.ok)throw Error('문항 구성을 한글로 읽지 못했습니다.');verifyNativeQuestion(staged,plan);}finally{staged.free();}
      const input=bridge.input,cursor=input.getCursorPosition();
      if(cursor.cellPath?.length||input.cursor.isInHeaderFooter?.()||input.cursor.isInFootnote?.())throw Error('한글 본문에 커서를 놓고 문항을 다시 보내세요.');
      let recovered;
      requireStructureEdit(bridge);
      bridge.transaction('question-sheet',()=>{
        if(bridge.wasm.getParagraphLength(cursor.sectionIndex,cursor.paragraphIndex)>0)bridge.insertParagraph();
        const pos=input.getCursorPosition(),result=JSON.parse(bridge.wasm.pasteHtml(pos.sectionIndex,pos.paragraphIndex,pos.charOffset,plan.html));
        if(!result.ok)throw Error('문항을 넣지 못했습니다. 기존 시험지는 보존했습니다.');
        input.cursor.moveTo({sectionIndex:pos.sectionIndex,paragraphIndex:result.paraIdx??pos.paragraphIndex,charOffset:result.charOffset??0});
        recovered=bridge.recoverFigures(prepareLoadedProject);
        if(new Set([...figures.keys(),...recovered.keys()]).size>500)throw Error('시험지의 5E 그림은 500개까지 보관할 수 있습니다.');
        return true;
      });
      for(const [id,figure] of recovered)figures.set(id,figure);
      changed();renderFigures();message('문항을 넣었습니다. 글·표는 한글에서 편집하고 그림은 5E에서 수정할 수 있습니다.'+(plan.warnings.length?' '+plan.warnings.join(' '):''));
      return {warnings:plan.warnings};
    }finally{setBusy(false);}
  }
  // 11-14: 시작 로딩에서 한글 조판 엔진(편집기·wasm)을 미리 띄워 둔다 — 처음 5E_hwp로 넘어갈 때 기다리지 않게. 칸은 숨긴 채.
  return { open, prewarm: () => (bridge ? Promise.resolve() : (opening ||= ensureBridge().finally(() => { opening = null; }))), receiveQuestion,receiveStructuredQuestion,receiveExamDocument, getAutosaveSnapshot:() => state.get(),getAiPanel:() => connectedAi,setAiPanel:panel => {connectedAi = panel;resolveAi();observeSourceAi();syncTabNames();} };
}
