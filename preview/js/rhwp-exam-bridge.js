import {documentVersion,assertDocumentVersion,requireStructureEdit} from './rhwp-document.js?v=1.7.0-four-session-integration';
import { createEditor } from '../vendor/rhwp-editor/index.js?v=1.7.0-four-session-integration';
import { readEditablePng } from './editable-png.js?v=1.7.0-four-session-integration';
import { DEFAULT_PICTURE_LAYOUT, validatePictureLayout, regionGeometry } from './rhwp-exam-region.js?v=1.7.0-four-session-integration';
import { installPictureResize } from './rhwp-exam-picture-resize.js?v=1.7.0-four-session-integration';
import { installTableShortcuts } from './rhwp-exam-table-controls.js?v=1.7.0-four-session-integration';
import { installDocumentShortcuts } from './rhwp-exam-shortcuts.js?v=1.7.0-four-session-integration';
import { setTableLayoutLocked } from './rhwp-exam-layout-lock.js?v=1.7.0-four-session-integration';
import { installPictureCopyReport, wrapPerformCopy } from './rhwp-exam-picture-copy.js?v=1.7.0-four-session-integration';
import {exportCompatibleHwp,exportVerifiedHwpx} from '../assets/exampool/sheet/native-transfer.js?v=1014-compact-panel';
import { installDocumentHistory, nativePictureBytes, withHeaderFooterPicture, nativePicturePaint } from './hwp-palette/subdocuments.js?v=1.7.0-four-session-integration';

export const FIGURE_PREFIX = '5e-exam:';
const HWP_UNITS_PER_MM = 7200 / 25.4;
const decoded = value => typeof value === 'string' ? JSON.parse(value) : value;
const pathKey = path => JSON.stringify((path || []).map(step => [
  step.controlIndex ?? step.controlIdx, step.cellIndex ?? step.cellIdx, step.cellParaIndex ?? step.cellParaIdx,
]));
const pictureRef = (control, pageIndex) => ({
  sec:control.secIdx, ppi:control.paraIdx, ci:control.controlIdx, type:control.type, pageIndex,
  ...(control.cellPath?.length ? {cellPath:control.cellPath} : {}),
  ...(control.headerFooter ? {headerFooter:control.headerFooter} : {}),
});
const matchesPicture = (control, ref) => control.type === 'image' && control.secIdx === ref.sec &&
  control.paraIdx === ref.ppi && control.controlIdx === ref.ci && pathKey(control.cellPath) === pathKey(ref.cellPath) &&
  JSON.stringify(control.headerFooter || null) === JSON.stringify(ref.headerFooter || null);
const contains = (box, x, y) => box.width > 0 && box.height > 0 && x >= box.x && y >= box.y && x <= box.x + box.width && y <= box.y + box.height;
const intersect = (a, b) => {
  if (!a) return b;
  const x = Math.max(a.x,b.x), y = Math.max(a.y,b.y);
  return {x,y,width:Math.max(0,Math.min(a.x+a.width,b.x+b.width)-x),height:Math.max(0,Math.min(a.y+a.height,b.y+b.height)-y)};
};

// This experiment pins the Studio build. Its local plugin context is the only
// boundary that touches Studio internals; document mutations use its history.
// 그림만 바꾸는 한글 변경 — 화면을 글 커서로 옮기지 않고 보던 자리를 지킨다.
const KEEP_VIEW_LABELS = new Set(['resize-picture','picture-layout','replace-figure','replace-labels','inspector-picture-fit','inspector-picture-orig','inspector-picture-size','fit-cell-picture','register-picture','center-cell-pictures']);

export class RhwpExamBridge {
  canReturnOnEscape(event) {
    const input = this.input, cursor = input?.cursor;
    // Studio consumes Escape even at a plain body caret. Intercept only that
    // case; selections, nested editing and drawing retain Studio's cancellation.
    if (!cursor || event.target !== input.textarea) return false;
    // 편집기 자체의 오른쪽 클릭 메뉴가 열려 있으면 Esc는 그 메뉴만 닫는다 — 5E_hwp 전체가 닫혔다(코드 점검 10-21 하).
    if (input.textarea.ownerDocument?.querySelector('.context-menu')) return false;
    if (input.imagePlacementMode || input.textboxPlacementMode || input.connectorDrawingMode || input.polygonDrawingMode || input.formOverlay) return false;
    return !['isInHeaderFooter','isInFootnote','isInPictureObjectSelection','isInTableObjectSelection',
      'isInBlockSelectionMode','isInCellSelectionMode','isInCell','isInTextBox','hasSelection']
      .some(method => cursor[method]?.());
  }

  enableEditingBorders() {
    if(!this.wasm.doc || typeof this.wasm.setShowTransparentBorders!=='function' || this.borderGuideGeneration===this.generation)return;
    this.wasm.setShowTransparentBorders(this.showEditingBorders);this.borderGuideGeneration=this.generation;
    this.editor.element.contentDocument.querySelectorAll('[data-cmd="view:border-transparent"]').forEach(button=>button.classList.toggle('active',this.showEditingBorders));
    this.deps.eventBus.emit('document-view-changed');
  }

  constructor(editor, onChange, onEdit, onReplace, onBeforeReplace, validateSource, showEditingBorders=true, tableLayoutLocked=false) {
    this.editor = editor;
    this.onChange = onChange;
    this.onEdit = onEdit;
    this.validateSource = validateSource;
    this.showEditingBorders = showEditingBorders;
    this.tableLayoutLocked = tableLayoutLocked;
    this.deps = editor.element.contentWindow.rhwpStudio?.plugins?.deps;
    if (!this.deps?.wasm || typeof this.deps.getInputHandler !== 'function') {
      editor.destroy();
      throw new Error('이 RHWP 버전은 그림 연결을 지원하지 않습니다.');
    }
    installDocumentShortcuts(this);
    installTableShortcuts(this);
    // 11-29: 그림을 이미지로 복사하지 못하면 상태 줄로 알린다(rhwp는 조용히 「[그림]」 글자만 남김).
    installPictureCopyReport(this);
    this.revision = 0;
    this.documentHistory = typeof this.deps.wasm.borrowDocumentHandle === 'function' ? installDocumentHistory(this.deps.wasm) : null;
    this.onDocumentChanged = () => { this.revision++; this.onChange?.(); };
    this.onDocumentMutated = () => { this.revision++; this.onChange?.({ mutatedOnly: true }); };
    this.deps.eventBus.on('document-changed', this.onDocumentChanged);
    // Page-local text edits do not always emit document-changed.
    this.deps.eventBus.on('document-mutated', this.onDocumentMutated);
    this.deps.eventBus.on('document-swapped',()=>setTimeout(()=>{this.enableEditingBorders();if(!this.loading) onReplace?.();this.onDocumentChanged();},0));
    this.deps.eventBus.on('create-new-document',()=>{const previous=this.generation;setTimeout(()=>{if(this.generation!==previous){this.enableEditingBorders();onReplace?.();this.onDocumentChanged();}},500);});
    const emit=this.deps.eventBus.emit.bind(this.deps.eventBus);
    this.deps.eventBus.emit=(name,...args)=>{
      const payload=args[0];
      if (!this.loading && onBeforeReplace && ['open-document-bytes','create-new-document'].includes(name)) {
        void (async()=>{
          try {await onBeforeReplace();emit(name,...args);}
          catch(error){if(payload?.requestId)emit('open-document-bytes:done',{requestId:payload.requestId,ok:false,error:error.message});this.onChange?.(error);}
        })();return;
      }
      return emit(name,...args);
    };
    this.doubleClick = event => {
      const ref = this.pictureAtEvent(event);
      // 1.7.3(시안 3의 10장): 그림이 아닌 한글 개체(그리기 개체·묶음)는 여기서 고칠 수 없다고 알린다(예전엔 아무 반응 없음).
      if (!ref) { if (this.onNotPicture && this.nonPictureObjectAt(event)) this.onNotPicture(); return; }
      if (!this.onEdit) return;
      const id = this.figureId(ref);
      event.preventDefault(); event.stopImmediatePropagation();
      this.onEdit?.(id, ref);
    };
    this.editor.element.contentDocument.addEventListener('dblclick', this.doubleClick, true);
    this.enableEditingBorders();
  }

  static async create(host, options = {}) {
    const studioUrl = new URL('../vendor/rhwp-studio/index.html', import.meta.url);
    studioUrl.searchParams.set('chrome', 'embed');
    const editor = await createEditor(host, { studioUrl:studioUrl.href, renderer:'canvas2d' });
    return new RhwpExamBridge(editor, options.onChange, options.onEdit, options.onReplace, options.onBeforeReplace, options.validateSource, options.showEditingBorders!==false, options.tableLayoutLocked===true);
  }

  get input() {
    const input=this.deps.getInputHandler();this.resizeInputs ||= new WeakSet();
    if(input && !this.resizeInputs.has(input)){this.resizeInputs.add(input);installPictureResize(input,this);wrapPerformCopy(input,this);input.examStructureNotice=message=>this.onChange?.(new Error(message));input.examLayoutRules=!!this.layoutRules;input.examPictureResizeAllowed=!!this.pictureResizeAllowed;setTableLayoutLocked(input,this.tableLayoutLocked);}
    return input;
  }
  // layoutRules: ExamPool 문항 조판만 켠다 — 잠금 중 줄 간격·글꼴·크기·장평·쪽 설정·단도 막는다(10-22 조판 기준). 5E_hwp는 예전 규칙 그대로.
  setLayoutRules(on) { this.layoutRules=!!on; if(this.input) this.input.examLayoutRules=this.layoutRules; }
  // 그림 크기만 잠금 예외(10-23: ExamPool 조판은 늘 잠그고, 그림 세부 크기만 미리보기에서 손으로 조절).
  setPictureResizeAllowed(on) { this.pictureResizeAllowed=!!on; if(this.input) this.input.examPictureResizeAllowed=this.pictureResizeAllowed; }
  setTableLayoutLocked(locked) {
    this.tableLayoutLocked=!!locked;
    setTableLayoutLocked(this.input,this.tableLayoutLocked);
  }
  get wasm() { return this.deps.wasm; }
  get generation() { return this.wasm.documentGeneration; }
  async enableApprovedQuestionExport() {
    const version=documentVersion(this);
    if(!window.XLSX?.CFB)await new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src=new URL('../assets/exampool/sheet/vendor/xlsx.full.min.js',import.meta.url).href;script.onload=resolve;script.onerror=()=>reject(Error('한글 저장 도구를 불러오지 못했습니다.'));document.head.append(script);
    });
    assertDocumentVersion(this,version);
    this.approvedQuestionGeneration=this.generation;
    if(this.approvedExportInstalled)return;
    this.approvedExportInstalled=true;const original=this.wasm.exportHwp.bind(this.wasm),originalHwpx=this.wasm.exportHwpx.bind(this.wasm);
    this.wasm.exportHwp=(...args)=>this.approvedQuestionGeneration===this.generation?exportCompatibleHwp(this.wasm.borrowDocumentHandle(),window.XLSX.CFB):original(...args);
    this.originalHwpx=originalHwpx;
    this.wasm.exportHwpx=(...args)=>this.approvedQuestionGeneration===this.generation
      ?exportVerifiedHwpx(this.wasm.borrowDocumentHandle(),window.XLSX.CFB):originalHwpx(...args);
  }
  // 초안만 보관용 내보내기를 허용한다. 동시에 들어오는 파일 저장은 항상 엄격 검사를 거친다.
  async exportDraftHwpx(){
    if(!this.originalHwpx||this.approvedQuestionGeneration!==this.generation)return this.exportHwpx();
    const version=documentVersion(this);
    try{return await this.exportHwpx();}
    catch(error){
      assertDocumentVersion(this,version);
      this.lastDraftExportError=error;
      const bytes=await this.originalHwpx();
      assertDocumentVersion(this,version);
      return bytes;
    }
  }

  watchView(callback) {
    let frame=0;const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;callback();});};
    const events=['viewport-scroll','viewport-resize','zoom-changed','zoom-raster-ready','document-changed','document-mutated','document-layout-refreshed','picture-object-selection-changed'];
    const offs=events.map(name=>this.deps.eventBus.on(name,schedule));
    const doc=this.editor.element.contentDocument;
    doc.addEventListener('scroll',schedule,true);window.addEventListener('resize',schedule);
    schedule();
    return ()=>{cancelAnimationFrame(frame);events.forEach((name,i)=>{if(typeof offs[i]==='function')offs[i]();else this.deps.eventBus.off?.(name,schedule);});doc.removeEventListener('scroll',schedule,true);window.removeEventListener('resize',schedule);};
  }
  selectPicture(ref, {reveal = false} = {}) {
    // The control path is stable; its page number is not after pagination.
    const live = this.picturePaintData(ref);
    if (live) ref = {...ref, pageIndex:live.page};
    const c=this.input.cursor,p=ref.cellPath?.at(-1);
    c.enterPictureObjectSelectionDirect(ref.sec,ref.ppi,ref.ci,'image',p?.cellIndex,p?.cellParaIndex,ref.headerFooter,ref.cellPath?.[0]?.controlIndex,ref.cellPath,null,false,ref.pageIndex);
    this.input.renderPictureObjectSelection();this.deps.eventBus.emit('picture-object-selection-changed',true);
    if (reveal) {
      const geometry=this.cameraFigureGeometry(ref),viewport=this.figureViewport(),manager=this.input.viewportManager;
      if (geometry && viewport && (geometry.x<viewport.x || geometry.y<viewport.y || geometry.x+geometry.w>viewport.x+viewport.w || geometry.y+geometry.h>viewport.y+viewport.h)) {
        const point=this.parentPoint(0,0);
        manager.setScrollLeft(manager.getScrollX()+(geometry.x+geometry.w/2-viewport.x-viewport.w/2)/point.scaleX);
        manager.setScrollTop(manager.getScrollY()+(geometry.y+geometry.h/2-viewport.y-viewport.h/2)/point.scaleY);
      }
    }
  }
  paragraphTarget(ref) {
    if(ref.headerFooter || (ref.cellPath?.length||0)>1)return null;
    const p=ref.cellPath?.[0];
    return p?{kind:'cell',sec:ref.sec,parentPara:ref.ppi,controlIdx:p.controlIndex,cellIdx:p.cellIndex,cellParaIdx:p.cellParaIndex}:{kind:'body',sec:ref.sec,para:ref.ppi};
  }
  pictureLayout(ref) {
    const p=this.properties(ref),target=this.paragraphTarget(ref);
    let para;
    try {para=target?.kind==='body'?this.wasm.getParaPropertiesAt(target.sec,target.para):target?this.wasm.getCellParaPropertiesAt(target.sec,target.parentPara,target.controlIdx,target.cellIdx,target.cellParaIdx):null;}catch{}
    const rawAlignment=p.treatAsChar?para?.alignment:p.horzAlign;
    const alignment=typeof rawAlignment==='string'?rawAlignment[0].toUpperCase()+rawAlignment.slice(1).toLowerCase():null;
    return {...DEFAULT_PICTURE_LAYOUT,treatAsChar:!!p.treatAsChar,alignment:['Left','Center','Right'].includes(alignment)?alignment:'Left',
      textWrap:['TopAndBottom','Square','Tight','BehindText','InFrontOfText'].includes(p.textWrap)?p.textWrap:'TopAndBottom',
      ...Object.fromEntries(['top','bottom','left','right'].map(k=>[k,(p['outerMargin'+k[0].toUpperCase()+k.slice(1)]||0)/100]))};
  }
  writePictureLayout(ref,layout) {
    validatePictureLayout(layout);
    const target=this.paragraphTarget(ref),before=this.pictureLayout(ref);
    if(layout.treatAsChar && layout.alignment!==before.alignment && !target)throw new Error('이 위치의 문단 정렬은 RHWP 개체 속성에서 변경해주세요.');
    const props={treatAsChar:layout.treatAsChar,textWrap:layout.textWrap,
      outerMarginTop:Math.round(layout.top*100),outerMarginBottom:Math.round(layout.bottom*100),
      outerMarginLeft:Math.round((layout.alignment==='Center'?0:layout.left)*100),outerMarginRight:Math.round((layout.alignment==='Center'?0:layout.right)*100)};
    if(!layout.treatAsChar)Object.assign(props,{horzRelTo:'Para',horzAlign:layout.alignment});
    this.setProperties(ref,props);
    if(layout.treatAsChar && target){
      const json=JSON.stringify({alignment:layout.alignment.toLowerCase()});
      if(target.kind==='body')this.wasm.applyParaFormat(target.sec,target.para,json);
      else this.wasm.applyParaFormatInCell(target.sec,target.parentPara,target.controlIdx,target.cellIdx,target.cellParaIdx,json);
    }
  }
  applyPictureLayout(ref,layout) {return this.transaction('picture-layout',()=>{this.writePictureLayout(ref,layout);return true;});}

  async settleFigureView(ref, zoom) {
    // Zoom reflows virtual pages asynchronously. Wait for the displayed page,
    // rather than placing the label projection over the previous raster.
    const view = this.editor.element.contentWindow;
    for (let attempt = 0; attempt < 40; attempt++) {
      await new Promise(resolve => view.requestAnimationFrame(resolve));
      const found = this.picturePlacement(ref);
      if (found && Math.abs(found.placement.scale - zoom) < .002 && !this.input?.viewportManager?.isZoomAnimating?.() && !this.input?.viewportManager?.isZoomRasterPending?.()) return;
    }
  }

  async animateFigureCamera(ref,zoom,{fit='none',centre,scroll}={}) {
    const input=this.input,manager=input.viewportManager,generation=this.generation,from=this.cameraFigureGeometry(ref);
    const startZoom=manager.getZoom(),startX=manager.getScrollX(),startY=manager.getScrollY();
    const duration=window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:280;
    manager.cancelPendingZoomRaster();manager.cancelZoomAnimation();manager.updateZoomFitMode(fit);
    // The pinned Studio keeps its existing surfaces while zoomAnimating=true.
    // One camera drives both zoom and pan; only the final view gets new rasters.
    manager.zoomAnimating=true;manager.zoomTarget=zoom;manager.zoomAnchor={x:.5,y:.5};
    let cancelled=false,expected=startZoom;
    const cancel=()=>{cancelled=true;};const doc=this.editor.element.contentDocument;
    doc.addEventListener('wheel',cancel,true);doc.addEventListener('pointerdown',cancel,true);
    try {
      await new Promise(resolve=>{let started;const frame=now=>{
        if(started===undefined)started=now;
        if(cancelled || this.input!==input || this.generation!==generation || Math.abs(manager.getZoom()-expected)>.002){cancelled=true;resolve();return;}
        const t=duration?Math.min(1,(now-started)/duration):1,ease=1-Math.pow(1-t,3);
        expected=startZoom+(zoom-startZoom)*ease;manager.zoom=expected;
        this.deps.eventBus.emit('zoom-changed',expected,manager.zoomAnchor);
        if(scroll){manager.setScrollLeft(startX+(scroll.x-startX)*ease);manager.setScrollTop(startY+(scroll.y-startY)*ease);}
        else if(from && centre){const current=this.cameraFigureGeometry(ref),point=this.parentPoint(0,0);if(current){
          const x=from.x+from.w/2+(centre.x-from.x-from.w/2)*ease,y=from.y+from.h/2+(centre.y-from.y-from.h/2)*ease;
          manager.setScrollLeft(manager.getScrollX()+(current.x+current.w/2-x)/point.scaleX);
          manager.setScrollTop(manager.getScrollY()+(current.y+current.h/2-y)/point.scaleY);
        }}
        if(t<1)requestAnimationFrame(frame);else resolve();
      };requestAnimationFrame(frame);});
    } finally {
      doc.removeEventListener('wheel',cancel,true);doc.removeEventListener('pointerdown',cancel,true);
      if(this.input===input&&this.generation===generation){
        // An interrupt may have started Studio's own wheel/manual zoom. Never
        // cancel that newer gesture or replace its anchor/fit preference.
        if(Math.abs(manager.getZoom()-expected)<.002&&manager.zoomTarget===zoom)manager.setZoom(manager.getZoom(),manager.zoomAnchor,fit);
        await this.settleFigureView(ref,manager.getZoom());
      }
      else manager.cancelZoomAnimation();
    }
    return !cancelled;
  }
  async focusFigure(ref, {toolbarHeight = 124, contextHeight = 96} = {}) {
    const input = this.input, manager = input?.viewportManager;
    const geometry = this.cameraFigureGeometry(ref), viewport = this.figureViewport();
    if (!manager || !geometry || !viewport) return null;
    const before = {input, generation:this.generation, zoom:manager.getZoom(),
      fit:manager.getZoomFitMode(), x:manager.getScrollX(), y:manager.getScrollY()};
    const angle = (geometry.rotation || 0)*Math.PI/180;
    const w = Math.abs(Math.cos(angle))*geometry.w + Math.abs(Math.sin(angle))*geometry.h;
    const h = Math.abs(Math.sin(angle))*geometry.w + Math.abs(Math.cos(angle))*geometry.h;
    const factor = Math.min((viewport.w-80)/w, (viewport.h-toolbarHeight-contextHeight-64)/h);
    const zoom = Math.max(before.zoom, Math.min(4, before.zoom*factor));
    const completed=await this.animateFigureCamera(ref,zoom,{centre:{x:viewport.x+viewport.w/2,y:viewport.y+44+h*zoom/before.zoom/2}});
    if (this.input !== input || this.generation !== before.generation) return null;
    return {...before,zoomApplied:zoom,interrupted:!completed,ref};
  }

  async restoreFigureView(saved) {
    if (!saved || saved.interrupted || this.input !== saved.input || this.generation !== saved.generation) return;
    const manager = this.input.viewportManager;
    // A manual zoom during editing becomes the user's new view preference.
    if (Math.abs(manager.getZoom()-saved.zoomApplied) > .001) return;
    await this.animateFigureCamera(saved.ref,saved.zoom,{fit:saved.fit,scroll:{x:saved.x,y:saved.y}});
  }

  async revealFigure(id, {generation = this.generation} = {}) {
    if (this.generation !== generation) return false;
    // Restoring the host panel changes the native viewport before its pages paint.
    const view = this.editor.element.contentWindow;
    await new Promise(resolve => view.requestAnimationFrame(() => view.requestAnimationFrame(resolve)));
    if (this.generation !== generation) return false;
    const ref = this.findFigure(id), manager = this.input?.viewportManager;
    if (!ref || !manager) return false;
    this.selectPicture(ref);
    const viewport = this.figureViewport();
    if (!viewport || !this.cameraFigureGeometry(ref)) return false;
    await this.animateFigureCamera(ref, manager.getZoom(), {
      fit:manager.getZoomFitMode(),
      centre:{x:viewport.x + viewport.w / 2, y:viewport.y + viewport.h / 2},
    });
    return this.generation === generation;
  }

  async newDocument() {
    this.loading=true;
    try {await this.deps.createBlankDocument();} finally {this.loading=false;}
    if (!this.input) throw new Error('새 시험지를 만들지 못했습니다.');
    this.enableEditingBorders();
    this.input.cursor?.moveTo?.({sectionIndex:0,paragraphIndex:0,charOffset:0});
    this.revision++;
  }

  async load(bytes, name, {portableLayout=false}={}) {
    // Validate with the exact pinned native parser before Studio hides or
    // replaces the live document. Detached documents own no live undo entries.
    const Document = this.wasm.borrowDocumentHandle().constructor;
    const staged = new Document(bytes);
    try {
      staged.convertToEditable();
      const figures = new Map();
      for (let page = 0; page < staged.pageCount(); page++) {
        const layout = JSON.parse(staged.getPageControlLayout(page));
        for (const control of layout.controls || []) {
          if (control.type !== 'image') continue;
          const image = nativePictureBytes(staged,pictureRef(control,page));
          const figure = readEditablePng(image,this.validateSource);
          if (!figure) continue;
          const previous = figures.get(figure.id);
          if (previous && JSON.stringify(previous) !== JSON.stringify(figure)) throw new Error('같은 그림 ID의 원본이 서로 다릅니다.');
          figures.set(figure.id,figure);
          if (figures.size > 500) throw new Error('그림 원본은 500개까지 열 수 있습니다.');
        }
      }
    } finally {staged.free();}
    // exam이 계산한 단·쪽 나눔을 유지한다. 화면용 보조 글자 폭은 다른 문서에서 다시 사용한다.
    const wasm=this.wasm;
    if(portableLayout&&!this.metricPolicy&&typeof wasm.prepareCanvasMetrics==='function'){
      const prepare=wasm.prepareCanvasMetrics.bind(wasm);
      const policy=this.metricPolicy={pending:false,document:null};
      wasm.prepareCanvasMetrics=(backend,...args)=>{
        const portable=policy.pending||(policy.document&&policy.document===wasm.borrowDocumentHandle());
        return prepare(portable?'portable':backend,...args);
      };
    }
    if(this.metricPolicy)this.metricPolicy.pending=portableLayout;
    this.loading=true;
    try {await this.editor.loadFile(bytes,name,{skipUnsavedGuard:true,suppressDialogs:true});this.enableEditingBorders();this.revision++;
      if(this.metricPolicy)this.metricPolicy.document=portableLayout?wasm.borrowDocumentHandle():null;
    }finally {if(this.metricPolicy)this.metricPolicy.pending=false;this.loading=false;}
  }

  transaction(label, mutate) {
    const input = this.input;
    if (!input) throw Object.assign(new Error('먼저 시험지를 여세요.'), { code: 'no-document' }); // 1.7.1 B6: 화면 쪽이 파일 메뉴를 펼친다
    // A structured question is one native undo step, including its picture.
    if (this.batchMutation) return mutate(input);
    let result;
    // 11-06: 그림만 바꾸는 일(크기·배치·바꿔 끼우기)은 보던 자리를 지킨다 — 엔진이 글 커서(그림을 고르면 문서 앞쪽에 남아 있음)로
    // 화면을 옮겨, 그림 크기를 바꾸면 깜빡하며 다른 쪽으로 튀었다(2쪽 y 1361 → 1쪽 y 119 실측).
    const manager = KEEP_VIEW_LABELS.has(label) ? input.viewportManager : null;
    const view = manager ? { x: manager.getScrollX(), y: manager.getScrollY() } : null;
    const keepView = () => { if (!view || this.input !== input) return; if (Math.abs(manager.getScrollY() - view.y) > .5) manager.setScrollTop(view.y); if (Math.abs(manager.getScrollX() - view.x) > .5) manager.setScrollLeft(view.x); };
    input.executeOperation({ kind:'snapshot', operationType:`5e-exam:${label}`,
      operation:() => {
        const before = input.getCursorPosition(), snapshot = this.wasm.saveSnapshot();
        this.pictureMutationDepth = (this.pictureMutationDepth || 0) + 1;
        this.picturesCache = null; this.findCache = null;
        try { this.batchMutation = true; result = mutate(input); return input.getCursorPosition(); }
        catch (error) { this.wasm.restoreSnapshot(snapshot); input.cursor.moveTo(before); throw error; }
        finally {
          this.batchMutation = false;
          this.pictureMutationDepth--;
          this.picturesCache = null; this.findCache = null;
          this.wasm.discardSnapshot(snapshot);
        }
      } });
    if (view) { keepView(); const w = this.editor?.element?.contentWindow || window; w.requestAnimationFrame(() => { keepView(); w.requestAnimationFrame(keepView); }); }
    if (result === undefined) throw new Error('이 위치에서 그림을 수정할 수 없습니다.');
    this.deps.eventBus.emit('document-changed');
    return result;
  }

  insertText(text) {
    return this.transaction('text', input => {
      const pos = input.getCursorPosition();
      const result = decoded(this.wasm.insertText(pos.sectionIndex, pos.paragraphIndex, pos.charOffset, text));
      if (!result?.ok) throw new Error('문서에 글을 넣지 못했습니다.');
      input.cursor.moveTo({ ...pos, charOffset:result.charOffset });
      return result;
    });
  }

  insertParagraph() {
    return this.transaction('paragraph', input => {
      const pos = input.getCursorPosition();
      const result = decoded(this.wasm.splitParagraph(pos.sectionIndex, pos.paragraphIndex, pos.charOffset, null));
      if (!result?.ok) throw new Error('새 문단을 만들지 못했습니다.');
      input.cursor.moveTo({ sectionIndex:pos.sectionIndex, paragraphIndex:result.paraIdx, charOffset:0 });
      return result;
    });
  }

  insertFigure({ id, bytes, widthMm, heightMm, pixelWidth, pixelHeight, cursorAfter = false }) {
    requireStructureEdit(this);
    return this.transaction('insert-figure', input => {
      let pos = input.getCursorPosition();
      let cellPath = structuredClone(pos.cellPath || []);
      if (input.cursor.isInHeaderFooter?.() || input.cursor.isInFootnote?.()) throw new Error('본문이나 표 셀에 커서를 놓고 그림을 넣어주세요.');
      if (cellPath.length) {
        const last = cellPath.at(-1);
        const cell = cellPath.length === 1
          ? this.wasm.getCellProperties(pos.sectionIndex, pos.parentParaIndex, last.controlIndex, last.cellIndex)
          : this.wasm.getCellPropertiesByPath(pos.sectionIndex, pos.parentParaIndex, JSON.stringify(cellPath), last.cellIndex);
        const available = (cell.width - (cell.paddingLeft || 0) - (cell.paddingRight || 0)) / HWP_UNITS_PER_MM;
        if (available > 0 && widthMm > available) { heightMm *= available / widthMm; widthMm = available; }
      }
      // A new inline picture owns its paragraph, so centring never changes the
      // alignment of the question text on either side of the insertion point.
      if(!cellPath.length && this.wasm.getParagraphLength(pos.sectionIndex,pos.paragraphIndex)>0){
        const length=this.wasm.getParagraphLength(pos.sectionIndex,pos.paragraphIndex),originalOffset=pos.charOffset;
        const split=decoded(this.wasm.splitParagraph(pos.sectionIndex,pos.paragraphIndex,pos.charOffset,null));
        if(!split?.ok)throw new Error('그림을 넣을 문단을 만들지 못했습니다.');
        pos={...pos,paragraphIndex:split.paraIdx,charOffset:0};
        if(length>originalOffset){const tail=decoded(this.wasm.splitParagraph(pos.sectionIndex,pos.paragraphIndex,0,null));if(!tail?.ok)throw new Error('본문을 분리하지 못했습니다.');}
      }
      if(cellPath.length && this.wasm.getCellParagraphLengthByPath(pos.sectionIndex,pos.parentParaIndex,JSON.stringify(cellPath))>0){
        const length=this.wasm.getCellParagraphLengthByPath(pos.sectionIndex,pos.parentParaIndex,JSON.stringify(cellPath)),offset=pos.charOffset;
        const split=decoded(this.wasm.splitParagraphInCellByPath(pos.sectionIndex,pos.parentParaIndex,JSON.stringify(cellPath),offset,null));
        if(!split?.ok)throw new Error('표 셀의 그림 문단을 만들지 못했습니다.');
        cellPath.at(-1).cellParaIndex=split.cellParaIndex;pos={...pos,cellPath,charOffset:0};
        if(length>offset){const tail=decoded(this.wasm.splitParagraphInCellByPath(pos.sectionIndex,pos.parentParaIndex,JSON.stringify(cellPath),0,null));if(!tail?.ok)throw new Error('표 셀의 본문을 분리하지 못했습니다.');}
      }
      // RHWP's picture insertion into a cell creates a paper-anchored sibling.
      // Move the native inline control into the cell in the same undo operation
      // instead, so the row grows and the picture follows the table.
      const result = decoded(this.wasm.insertPicture(pos.sectionIndex, pos.parentParaIndex ?? pos.paragraphIndex, cellPath.length ? 0 : pos.charOffset, '', bytes,
        Math.round(widthMm * HWP_UNITS_PER_MM), Math.round(heightMm * HWP_UNITS_PER_MM),
        pixelWidth, pixelHeight, 'png', FIGURE_PREFIX + id, null, null));
      if (!result?.ok) throw new Error('시험지에 그림을 넣지 못했습니다.');
      const ref = { sec:pos.sectionIndex, ppi:result.paraIdx, ci:result.controlIdx, type:'image' };
      this.wasm.setPictureProperties(ref.sec, ref.ppi, ref.ci, { treatAsChar:true,outerMarginTop:500,outerMarginBottom:500,outerMarginLeft:0,outerMarginRight:0 });
      if (!cellPath.length) {
        this.writePictureLayout(ref,{...DEFAULT_PICTURE_LAYOUT});
        // 1.7.3(11-30): 클립보드에서 이어 넣을 때 커서가 그림 앞(0번째 자리)에 남아 다음 그림이 앞에 끼어들었다(순서 뒤집힘).
        // 그림 뒤에 새 문단을 만들고 커서를 그리로 — 문항 넣기(rhwp-exam-workspace.js)와 같은 방법, 같은 되돌리기 한 번 안에서.
        if (cursorAfter) {
          const listed = this.wasm.getControlTextPositions(ref.sec, ref.ppi), offsets = typeof listed === 'string' ? JSON.parse(listed || '[]') : (listed || []);
          const after = Math.max(this.wasm.getParagraphLength(ref.sec, ref.ppi), ...offsets.map(offset => offset + 1));
          const split = decoded(this.wasm.splitParagraph(ref.sec, ref.ppi, after, null));
          if (split?.ok) input.cursor.moveTo({ sectionIndex: ref.sec, paragraphIndex: split.paraIdx, charOffset: 0 });
        }
        return ref;
      }
      const copied = decoded(this.wasm.copyControl(ref.sec, ref.ppi, ref.ci, '[]'));
      if (!copied?.ok) throw new Error('표에 넣을 그림을 준비하지 못했습니다.');
      const pasted = decoded(this.wasm.pasteInternalInCellByPath(pos.sectionIndex, pos.parentParaIndex, JSON.stringify(cellPath), pos.charOffset));
      if (!pasted?.ok) throw new Error('표 셀에 그림을 넣지 못했습니다.');
      this.wasm.deletePictureControl(ref.sec, ref.ppi, ref.ci);
      const target = this.findFigure(id);
      if (!target?.cellPath?.length) throw new Error('표 셀의 그림 연결을 확인하지 못했습니다.');
      if(this.paragraphTarget(target))this.writePictureLayout(target,{...DEFAULT_PICTURE_LAYOUT});
      return target;
    });
  }

  properties(ref) {
    if (ref.headerFooter && ref.cellPath?.length) return withHeaderFooterPicture(this.wasm.borrowDocumentHandle(),ref,(stage,p)=>decoded(stage.document.getCellPicturePropertiesByPath(p.sectionIndex,p.parentParaIndex,JSON.stringify(p.cellPath),p.pictureControlIndex ?? ref.ci)));
    if (ref.headerFooter) return this.wasm.getHeaderFooterPictureProperties(ref.sec, ref.headerFooter.outerParaIdx, ref.headerFooter.outerControlIdx, ref.ppi, ref.ci);
    if (ref.cellPath?.length) return this.wasm.getCellPicturePropertiesByPath(ref.sec, ref.ppi, ref.cellPath, ref.ci);
    return this.wasm.getPictureProperties(ref.sec, ref.ppi, ref.ci);
  }

  figureId(ref) {
    try {
      const properties = this.properties(ref);
      const description = properties.description || properties.shapeComment || properties.comment || '';
      return description.startsWith(FIGURE_PREFIX) ? description.slice(FIGURE_PREFIX.length) : null;
    } catch { return null; }
  }

  selectedFigureId() {
    const ref = this.input?.cursor?.getSelectedPictureRef();
    return ref ? this.figureId(ref) : null;
  }

  documentPictures() {
    const key = `${this.generation}:${this.revision}`;
    // Native mutations precede document-changed, so their revision is still
    // the old one. Reads inside an operation must see its current controls.
    if (!this.pictureMutationDepth && this.picturesCache?.key === key) return this.picturesCache.pictures;
    const seen = new Set(), pictures = [];
    for (let page = 0; page < this.wasm.pageCount; page++) {
      for (const control of this.wasm.getPageControlLayout(page).controls || []) {
        if (control.type !== 'image') continue;
        const ref = pictureRef(control,page);
        const {pageIndex:_,...identity} = ref;
        const key = JSON.stringify(identity);
        if (!seen.has(key)) {seen.add(key);pictures.push({ref,id:this.figureId(ref)});}
      }
    }
    if (!this.pictureMutationDepth) this.picturesCache = {key,pictures};
    return pictures;
  }

  insertionTarget() {
    if (!this.input || this.input.cursor.isInHeaderFooter?.() || this.input.cursor.isInFootnote?.()) return null;
    const position = this.input.getCursorPosition();
    return {position:structuredClone(position),generation:this.generation,revision:this.revision};
  }

  insertAt(target, figure) {
    if (!target || target.generation !== this.generation || target.revision !== this.revision) throw new Error('문서가 변경되었습니다. 삽입할 위치를 다시 선택해주세요.');
    const input = this.input;
    // Placement installs a confirmed caret target. Retire the previous table
    // gesture so its screen-space handles cannot consume the next picture click.
    if (input.cursor.isInTableObjectSelection()) {
      input.cursor.exitTableObjectSelection();
      input.tableObjectRenderer?.clear();
      this.deps.eventBus.emit('table-object-selection-changed', false);
    }
    input.cursor.moveTo(target.position);
    return this.insertFigure(figure);
  }

  findFigure(id) {
    // 본문 그림은 목록에서 바로 찾고, 머리말·꼬리말 등 목록에 없는 그림은 팔레트 이식의 깊은 찾기로 찾는다.
    // 1.7.3 2차 점검: 찾은 결과(없음 포함)를 문서 판(generation:revision)마다 기억한다 — 지워진 그림을 가리키는 연결이 남아 있으면
    // 화면을 굴리는 프레임마다 모든 쪽을 깊이 훑었다. 그림을 바꾸는 중(pictureMutationDepth)에는 판 번호가 아직 옛 것이라 쓰지 않는다.
    const key = `${this.generation}:${this.revision}`, cacheable = !this.pictureMutationDepth;
    if (cacheable) {
      if (this.findCache?.key !== key) this.findCache = {key,refs:new Map()};
      if (this.findCache.refs.has(id)) return this.findCache.refs.get(id);
    }
    const found = this.findFigureNow(id);
    // 훑는 사이 문서 판이 바뀌었으면(엔진 이벤트) 적지 않는다.
    if (cacheable && !this.pictureMutationDepth && this.findCache?.key === `${this.generation}:${this.revision}`) this.findCache.refs.set(id,found);
    return found;
  }

  findFigureNow(id) {
    const listed = this.documentPictures().find(picture => picture.id === id)?.ref;
    if (listed) return listed;
    for (let page = 0; page < this.wasm.pageCount; page++) {
      const layout = this.wasm.getPageControlLayout(page);
      const visit = value => {
        if (!value || typeof value !== 'object') return null;
        const sec = value.sectionIndex ?? value.secIdx ?? value.section_idx ?? value.sec;
        const ppi = value.paragraphIndex ?? value.paraIdx ?? value.parentParaIdx ?? value.paraIndex ?? value.ppi;
        const ci = value.controlIndex ?? value.controlIdx ?? value.ci;
        if ([sec, ppi, ci].every(Number.isSafeInteger)) {
          const ref = { sec, ppi, ci, type:'image', pageIndex:page, ...(value.cellPath ? {cellPath:value.cellPath} : {}), ...(value.headerFooter ? {headerFooter:value.headerFooter} : {}) };
          if (this.figureId(ref) === id) return ref;
        }
        for (const child of Object.values(value)) {
          const found = Array.isArray(child) ? child.map(visit).find(Boolean) : visit(child);
          if (found) return found;
        }
        return null;
      };
      const found = visit(layout);
      if (found) return found;
    }
    return null;
  }

  replaceFigure(id, image, nextId = id, selectedRef = null, region = null, size = null) {
    const ref = selectedRef && this.figureId(selectedRef)===id ? selectedRef : this.findFigure(id);
    if (!ref) throw new Error('연결된 그림을 찾지 못했습니다. 그림이 삭제되었거나 연결이 바뀌었습니다.');
    if (this.figureId(ref) !== id) throw new Error('그림 연결이 바뀌었습니다. 다시 선택해주세요.');
    return this.transaction('replace-figure', () => {
      const props=this.properties(ref), width=props.width;
      const result=this.writeFigure(ref,image,nextId);
      // The PNG already contains the chosen crop. Preserve the native anchor and
      // width; only its aspect ratio changes. Crop UI amounts use shape units,
      // not the source-image coordinates used by the renderer.
      // 11-11 사용자 「조판에 여유가 있는데 왜 밀리냐」: 예전엔 폭은 그대로·높이는 새 비율대로라, 새 그림(예: 세로축 제목을 세로로 쌓은 AI 그래프)이
      // 세로로 더 길면 문항이 길어져 선지 줄이 다음 단으로, 다음 문항은 다음 쪽으로 밀렸다. 이제 원래 그림 칸(폭·높이) 안에 비율을 지켜 맞춘다 —
      // 새 그림이 더 길면 높이는 원래대로 두고 폭을 줄인다(문항 높이가 늘지 않음). 더 납작하면 예전처럼 폭 그대로.
      // 11-12 밤샘: 「원래 칸」은 바로 전 그림이 아니라 처음 그림 칸이다 — 전엔 넓적한 그림을 넣은 뒤 길쭉한 그림을 넣으면
      // 바로 전(납작해진) 칸에 맞춰 13×20mm처럼 점점 쪼그라들었다(다른 버전 다시 넣기). 처음 칸을 그림 연결을 따라 기억한다.
      this._originBox ||= new Map();
      const origin=this._originBox.get(id) || {width:Number(width),height:Number(props.height)};
      if(nextId!==id)this._originBox.delete(id);
      this._originBox.set(nextId,origin);
      const fitted=()=>{const ratio=image.pixelHeight/image.pixelWidth,w0=origin.width>0?origin.width:width,h0=origin.height,height=Math.max(1,Math.round(w0*ratio));
        if(!(h0>0)||height<=h0*1.02)return {width:Math.round(w0),height};return {width:Math.max(1,Math.round(h0/ratio)),height:Math.round(h0)};};
      // size: 「그림으로 되돌리기」처럼 처음 문서 속 크기로 정확히 돌려놓을 때.
      const geometry=region ? regionGeometry(region.before,region.after,props) : size?.width>0&&size?.height>0 ? {width:Math.round(size.width),height:Math.round(size.height)} : fitted();
      this.setProperties(ref,geometry);if(region?.layout)this.writePictureLayout(ref,region.layout);return result;
    });
  }

  setProperties(ref,props) {
    if(ref.headerFooter && ref.cellPath?.length)return withHeaderFooterPicture(this.wasm.borrowDocumentHandle(),ref,(stage,p)=>{
      const result=decoded(stage.document.setCellPicturePropertiesByPath(p.sectionIndex,p.parentParaIndex,JSON.stringify(p.cellPath),p.pictureControlIndex ?? ref.ci,JSON.stringify(props)));
      if(result?.ok===false)throw new Error('그림 서식을 적용하지 못했습니다.');
      this.documentHistory.adopt(stage.finish().document);return result;
    });
    if(ref.headerFooter)return this.wasm.setHeaderFooterPictureProperties(ref.sec,ref.headerFooter.outerParaIdx,ref.headerFooter.outerControlIdx,ref.ppi,ref.ci,props);
    if(!ref.cellPath?.length)return this.wasm.setPictureProperties(ref.sec,ref.ppi,ref.ci,props);
    const result=this.wasm.setCellPicturePropertiesByPath(ref.sec,ref.ppi,ref.cellPath,ref.ci,props);
    if('width' in props || 'height' in props)this.relayoutPictureCell(ref);
    return result;
  }
  // 11-06: 표 칸 안 그림 크기를 바꾸면 칸 높이는 늘지만 그 아래 글((가)·(나) 이름 등)의 줄 자리는 옛 자리에 남아 그림과 겹쳤다.
  // 그 칸의 문단을 한 번씩 건드려(보이지 않는 글자를 넣었다 바로 지움) 엔진이 줄 자리를 다시 잡게 한다 — 그림과 글자는 절대 겹치지 않게.
  relayoutPictureCell(ref) {
    try {
      const doc=this.wasm.borrowDocumentHandle(),base=ref.cellPath.slice(0,-1),last=ref.cellPath.at(-1),J=JSON.stringify;
      const cell={controlIndex:last.controlIndex ?? last.controlIdx,cellIndex:last.cellIndex ?? last.cellIdx};
      const count=doc.getCellParagraphCountByPath(ref.sec,ref.ppi,J([...base,{...cell,cellParaIndex:0}]));
      for(let i=0;i<count;i++){const path=J([...base,{...cell,cellParaIndex:i}]);doc.insertTextInCellByPath(ref.sec,ref.ppi,path,0,'\u200b');doc.deleteTextInCellByPath(ref.sec,ref.ppi,path,0,1);}
    } catch (error) { console.warn('칸 줄 자리 다시 잡기 실패', error); }
  }
  pictureRasterSize(ref, op) {
    // Linked display images are PNGs. Read the header without decoding a
    // hidden/virtualized page; a rendered foreign image can supply its size.
    const bytes=new Uint8Array(this.pictureBytes(ref));
    const signature=[137,80,78,71,13,10,26,10];
    if (bytes.length>=24 && signature.every((value,index)=>bytes[index]===value) &&
        [73,72,68,82].every((value,index)=>bytes[index+12]===value)) {
      const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      const width=view.getUint32(16),height=view.getUint32(20);
      if(width>0 && height>0)return {width,height};
    }
    const image=this.editor?.element?.contentDocument?.querySelector(`[data-rhwp-flow-image-page="${ref.pageIndex}"]`)?.querySelectorAll('img')[op.flowIndex];
    if(image?.naturalWidth>0 && image.naturalHeight>0)return {width:image.naturalWidth,height:image.naturalHeight};
    throw new Error('그림의 원본 해상도를 확인하지 못했습니다. 그림을 다시 선택해주세요.');
  }
  pictureSourceRegion(ref, rasterSize = null) {
    // Read native paint data without page visibility requirements: original
    // editing hides the iframe, and a linked picture can be on a virtual page.
    for (let page=0;page<this.wasm.pageCount;page++) {
      const control=this.wasm.getPageControlLayout(page).controls?.find(control=>matchesPicture(control,ref));
      if (!control) continue;
      const op=this.picturePaint(page,control,this.properties(ref));
      if (!op) break;
      const nativeSize=op.originalSizeHu!=null;
      // Some imported files use an all-zero crop as the full-image sentinel.
      const nativeCrop=op.crop && !['left','top','right','bottom'].every(key=>op.crop[key]===0) ? op.crop : null;
      let [w,h]=op.originalSizeHu || [];
      if(nativeSize && !(Number.isFinite(w) && w>0 && Number.isFinite(h) && h>0))break;
      // Pinned Studio's Wo/Ko infer a full-image extent from zero-origin crop
      // endpoints when originalSizeHu is absent (common after HWPX import).
      // A nonzero origin instead needs raster dimensions and the inferred
      // axis scale, or the native 75 HU/px default. Match that render contract.
      if(!nativeSize) {
        const crop=nativeCrop;
        if(!crop){w=1;h=1;}
        else if(crop.left===0 && crop.top===0 && crop.right>0 && crop.bottom>0){w=crop.right;h=crop.bottom;}
        else {
          const size=rasterSize || this.pictureRasterSize({...ref,pageIndex:page},op);
          if(!(Number.isFinite(size.width) && size.width>0 && Number.isFinite(size.height) && size.height>0))break;
          const sx=crop.left===0 && crop.right>0 ? crop.right/size.width : null;
          const sy=crop.top===0 && crop.bottom>0 ? crop.bottom/size.height : null;
          const shared=sx ?? sy ?? 75;
          w=size.width*(sx ?? shared);h=size.height*(sy ?? shared);
        }
      }
      const crop=nativeCrop || {left:0,top:0,right:w,bottom:h};
      const l=Math.max(0,Math.min(w,crop.left)),t=Math.max(0,Math.min(h,crop.top));
      const r=Math.max(l,Math.min(w,crop.right)),b=Math.max(t,Math.min(h,crop.bottom));
      if (![w,h,l,t,r,b].every(Number.isFinite) || r<=l || b<=t) break;
      return {w,h,l,t,r,b,nativeSize};
    }
    throw new Error('그림의 원본 좌표를 확인하지 못했습니다. 그림을 다시 선택해주세요.');
  }
  cropBounds(ref,bounds,rasterSize=null) {
    const {w,h,l,t,r,b}=this.pictureSourceRegion(ref,rasterSize);
    return {x:bounds.x+bounds.w*l/w,y:bounds.y+bounds.h*t/h,w:bounds.w*(r-l)/w,h:bounds.h*(b-t)/h};
  }
  writeFigure(ref, image, id, rasterSize = null) {
    this.picturesCache = null; this.findCache = null;
    const source=this.pictureSourceRegion(ref,rasterSize);
    // assignPictureImage uses natural pixels ONLY to form crop endpoints
    // (px * 75), retaining originalSizeHu. Preserve that native extent when
    // present; without it Studio derives the extent from the new PNG/crop.
    // Ceiling covers non-/75 extents. Actual PNG resolution comes from bytes.
    const width=source.nativeSize ? Math.ceil(source.w/75) : image.pixelWidth;
    const height=source.nativeSize ? Math.ceil(source.h/75) : image.pixelHeight;
    if (ref.headerFooter) return withHeaderFooterPicture(this.wasm.borrowDocumentHandle(),ref,(stage,p)=>{
      const doc=stage.document, para=p.parentParaIndex ?? p.paragraphIndex;
      const result=decoded(doc.assignPictureImage(p.sectionIndex,para,JSON.stringify(p.cellPath || []),p.pictureControlIndex ?? ref.ci,image.bytes,width,height,'png'));
      if (!result?.ok) throw new Error('시험지 그림을 교체하지 못했습니다.');
      const props=JSON.stringify({description:FIGURE_PREFIX+id});
      if(p.cellPath?.length)doc.setCellPicturePropertiesByPath(p.sectionIndex,para,JSON.stringify(p.cellPath),p.pictureControlIndex ?? ref.ci,props);
      else doc.setPictureProperties(p.sectionIndex,para,ref.ci,props);
      this.documentHistory.adopt(stage.finish().document);
      return result;
    });
    const result = decoded(this.wasm.assignPictureImage(ref.sec,ref.ppi,JSON.stringify(ref.cellPath || []),ref.ci,image.bytes,width,height,'png'));
    if (!result?.ok) throw new Error('시험지 그림을 교체하지 못했습니다.');
    this.setProperties(ref,{description:FIGURE_PREFIX + id});
    return result;
  }

  recoverFigures(validateSource) {
    const figures = new Map(), seen = new Set(), reconnect = [];
    for (let page = 0; page < this.wasm.pageCount; page++) {
      for (const control of this.wasm.getPageControlLayout(page).controls || []) {
        if (control.type !== 'image') continue;
        const ref = pictureRef(control,page);
        const key = JSON.stringify({...ref,pageIndex:undefined});
        if (seen.has(key)) continue; seen.add(key);
        const bytes = this.pictureBytes(ref);
        const figure = readEditablePng(bytes, validateSource);
        if (figure) {
          const existing = figures.get(figure.id);
          if (existing && JSON.stringify(existing) !== JSON.stringify(figure)) throw new Error('같은 그림 ID의 원본이 서로 다릅니다.');
          figures.set(figure.id, figure);
          if (figures.size > 500) throw new Error('그림 원본은 500개까지 열 수 있습니다.');
          if (this.figureId(ref) !== figure.id) reconnect.push({ref,id:figure.id});
        }
      }
    }
    if (reconnect.length) this.transaction('recover-figure-links', () => {
      for (const {ref,id} of reconnect) {
        const props = {description:FIGURE_PREFIX + id};
        this.setProperties(ref,props);
      }
      return true;
    });
    return figures;
  }
  pictureBytes(ref) {
    return ref.headerFooter ? nativePictureBytes(this.wasm.borrowDocumentHandle(),ref) :
      this.wasm.getControlImageData(ref.sec,ref.ppi,ref.ci,JSON.stringify(ref.cellPath || []));
  }
  pictureMime(ref) {
    if(ref.headerFooter)return nativePicturePaint(this.wasm.borrowDocumentHandle(),ref).mime;
    return this.wasm.getControlImageMime(ref.sec,ref.ppi,ref.ci,JSON.stringify(ref.cellPath || []));
  }

  // The pinned Studio rounds control layout to 0.1px. Paint ops preserve the
  // actual frame, including table placement and ancestor clipping. Never use
  // picture property offsets: they are anchor-relative HWP units.
  picturePaint(page, control, props) {
    const matches = op => op.bbox && [op.bbox.x-control.x,op.bbox.y-control.y,
      op.bbox.width-control.w,op.bbox.height-control.h].every(delta => Math.abs(delta) <= 0.051) &&
      (op.transform?.rotation || 0) === (props.rotationAngle || 0) &&
      !!op.transform?.horzFlip === !!props.horzFlip && !!op.transform?.vertFlip === !!props.vertFlip;
    const flow = decoded(this.wasm.getPageFlowImageOps(page));
    if (flow?.cacheable) {
      const op = flow.images?.find(matches);
      if (op) return {...op,flow:true,flowIndex:flow.images.filter(image => {
        const clip = image.clip && intersect(image.bbox,image.clip);
        return !clip || (clip.width > 0 && clip.height > 0);
      }).indexOf(op)};
    }
    const visit = (node, clip = null) => {
      if (!node) return null;
      if (node.kind === 'clipRect') clip = intersect(clip,node.clip);
      const op = node.ops?.find(op => op.type === 'image' && matches(op));
      if (op) return {...op,clip};
      for (const child of [...(node.children || []), ...(node.child ? [node.child] : [])]) {
        const found = visit(child,clip); if (found) return found;
      }
      return null;
    };
    return visit(this.wasm.getPageLayerTreeObject(page).root);
  }

  pictureFrame(op) {
    const rotation = op.transform?.rotation || 0, box = op.bbox;
    // createOrReuseFlowImageLayer swaps quarter-turn dimensions back before
    // applying CSS rotate(deg) scale(horzFlip, vertFlip), about the centre.
    const quarterTurn = (rotation % 180 + 180) % 180 === 90;
    const w = quarterTurn ? box.height : box.width, h = quarterTurn ? box.width : box.height;
    return {x:box.x+(box.width-w)/2,y:box.y+(box.height-h)/2,w,h,rotation,
      flipH:!!op.transform?.horzFlip,flipV:!!op.transform?.vertFlip};
  }

  pagePlacement(page) {
    const input = this.input, content = input?.container.querySelector('#scroll-content');
    if (!content || !content.getClientRects().length) return null;
    const zoom = input.viewportManager.getZoom();
    if (!(zoom > 0)) return null;
    const top = input.virtualScroll.getPageOffset(page);
    // Canvas pooling and layered rendering make DOM enumeration unrelated to
    // page indices. Prefer the page's tagged paint plane, then its positioned
    // main canvas. Bounding boxes also track in-flight zoom previews.
    const canvas = [...content.querySelectorAll('.document-page-canvas')].find(canvas => Math.abs(parseFloat(canvas.style.top)-top) < 0.01);
    const plane = content.querySelector(`[data-rhwp-overlay-page="${page}"]`) || canvas;
    if (plane) {
      const rect = plane.getBoundingClientRect(), width = parseFloat(plane.style.width);
      const renderedZoom = Number(canvas?.dataset.rhwpRenderedZoom);
      if (!(rect.width > 0 && rect.height > 0 && width > 0)) return null;
      return {x:rect.left,y:rect.top,w:rect.width,h:rect.height,scale:(renderedZoom > 0 ? renderedZoom : zoom)*rect.width/width};
    }
    return null; // No rendered surface (virtualized, hidden or still loading).
  }

  parentPoint(x, y) {
    const frame = this.editor.element, root = frame.getBoundingClientRect();
    const scaleX = root.width/frame.offsetWidth, scaleY = root.height/frame.offsetHeight;
    return {x:root.left+(frame.clientLeft+x)*scaleX,y:root.top+(frame.clientTop+y)*scaleY,scaleX,scaleY};
  }

  picturePaintData(ref) {
    if (!ref || (ref.type && ref.type !== 'image')) return null;
    try {
      const key=JSON.stringify([this.generation,this.revision,ref.sec,ref.ppi,ref.ci,ref.cellPath,ref.headerFooter]);
      if(this.paintCacheRevision!==`${this.generation}:${this.revision}`){this.paintCache=new Map();this.paintCacheRevision=`${this.generation}:${this.revision}`;}
      const cached=this.paintCache.get(key);
      const pages = cached ? [cached.page] : Array.from({length:this.wasm.pageCount},(_,page) => page);
      if (Number.isInteger(ref.pageIndex) && pages.includes(ref.pageIndex)) pages.unshift(...pages.splice(ref.pageIndex,1));
      for (const page of pages) {
        const control = cached?.control || this.wasm.getPageControlLayout(page).controls?.find(control => matchesPicture(control,ref));
        if (!control || control.missing) continue;
        const op = cached?.op || this.picturePaint(page,control,this.properties(ref)); if (!op) continue;
        if(!cached)this.paintCache.set(key,{page,control,op});
        return {page,control,op};
      }
    } catch { /* Layout can disappear during a native document swap. */ }
    return null;
  }

  // Camera movement must survive virtual page recycling and zoom reflow.
  // Use current document layout, not a raster that can disappear mid-frame.
  cameraFigureGeometry(ref) {
    const found=this.picturePaintData(ref),input=this.input;
    if (!found || !input?.container.getClientRects().length) return null;
    const {page,op}=found,geometry=this.pictureFrame(op),manager=input.viewportManager,virtual=input.virtualScroll;
    const zoom=manager.getZoom(),rect=input.container.getBoundingClientRect();
    const width=Math.max(manager.getViewportSize().width,virtual.getTotalWidth());
    const point=this.parentPoint(rect.left+input.container.clientLeft+virtual.getPageLeftResolved(page,width)+geometry.x*zoom-manager.getScrollX(),
      rect.top+input.container.clientTop+virtual.getPageOffset(page)+geometry.y*zoom-manager.getScrollY());
    return {...geometry,x:point.x,y:point.y,w:geometry.w*zoom*point.scaleX,h:geometry.h*zoom*point.scaleY};
  }

  picturePlacement(ref) {
    const found=this.picturePaintData(ref);if (!found) return null;
    const {page,op}=found,placement=this.pagePlacement(page);if (!placement) return null;
    const plane=this.editor.element.contentDocument.querySelector?.(`[data-rhwp-flow-image-page="${page}"]`);
    const element=op.flow ? plane?.querySelectorAll('img')[op.flowIndex]?.parentElement : null;
    if (element && element.style.transform!==`rotate(${op.transform?.rotation || 0}deg) scale(${op.transform?.horzFlip ? -1 : 1}, ${op.transform?.vertFlip ? -1 : 1})`) return null;
    return {op,placement,plane,element};
  }

  // Parent viewport CSS pixels, BEFORE rotation/flips, not the rotated AABB.
  // Apply transform-origin:center; transform:rotate(rotation deg) scale(...).
  // Native crop belongs to the workspace. Use figureViewport(ref) for clipping.
  // A missing/unrendered/unsupported ref is null.
  figureGeometry(ref) {
    const found = this.picturePlacement(ref); if (!found) return null;
    const {op,placement} = found, geometry = this.pictureFrame(op);
    if (found.element) {
      // Read the displayed DOM frame as well as the paint contract. WebKit can
      // snap transformed descendants independently of the page plane. Its AABB
      // centre plus pre-transform CSS size preserves that actual placement.
      const view = this.editor.element.contentWindow, rect = found.element.getBoundingClientRect();
      const size = view.getComputedStyle(found.element), planeSize = view.getComputedStyle(found.plane);
      const scale = found.plane.getBoundingClientRect().width/parseFloat(planeSize.width);
      const centre = this.parentPoint(rect.left+rect.width/2,rect.top+rect.height/2);
      const w = parseFloat(size.width)*scale*centre.scaleX, h = parseFloat(size.height)*scale*centre.scaleY;
      return {...geometry,x:centre.x-w/2,y:centre.y-h/2,w,h};
    }
    const point = this.parentPoint(placement.x+geometry.x*placement.scale,placement.y+geometry.y*placement.scale);
    return {...geometry,x:point.x,y:point.y,w:geometry.w*placement.scale*point.scaleX,h:geometry.h*placement.scale*point.scaleY};
  }

  paintClip(op) {
    // Studio's flow-image DOM wrapper clips to bbox ∩ ancestor clip even when
    // rotated; a bare ancestor clip would admit invisible rotated corners.
    return op.clip && op.flow ? intersect(op.clip,op.bbox) : op.clip;
  }

  // Parent viewport CSS pixels for an OUTER, untransformed overflow:hidden
  // overlay. Without a ref: native scroll viewport (excludes toolbar/scrollbars).
  // With a ref: also intersect its rendered page and native table/body clips.
  figureViewport(ref = null) {
    try {
      const container = this.input?.container;
      if (!container?.getClientRects().length) return null;
      const rect = container.getBoundingClientRect(), point = this.parentPoint(rect.left+container.clientLeft,rect.top+container.clientTop);
      let bounds = {x:point.x,y:point.y,width:container.clientWidth*point.scaleX,height:container.clientHeight*point.scaleY};
      const frame = this.editor.element, origin = this.parentPoint(0,0);
      bounds = intersect(bounds,{x:origin.x,y:origin.y,width:frame.clientWidth*origin.scaleX,height:frame.clientHeight*origin.scaleY});
      if (ref) {
        const found = this.picturePlacement(ref); if (!found) return null;
        const {op,placement} = found, page = this.parentPoint(placement.x,placement.y);
        bounds = intersect(bounds,{x:page.x,y:page.y,width:placement.w*page.scaleX,height:placement.h*page.scaleY});
        const clip = this.paintClip(op);
        if (clip) {
          const wrapper = found.element?.parentElement;
          if (wrapper && wrapper !== found.plane) {
            const rect = wrapper.getBoundingClientRect(), start = this.parentPoint(rect.left,rect.top);
            bounds = intersect(bounds,{x:start.x,y:start.y,width:rect.width*start.scaleX,height:rect.height*start.scaleY});
          } else {
            const start = this.parentPoint(placement.x+clip.x*placement.scale,placement.y+clip.y*placement.scale);
            bounds = intersect(bounds,{x:start.x,y:start.y,width:clip.width*placement.scale*start.scaleX,height:clip.height*placement.scale*start.scaleY});
          }
        }
      }
      return {x:bounds.x,y:bounds.y,w:bounds.width,h:bounds.height};
    } catch { return null; }
  }

  figureRect(ref) {
    const geometry = this.figureGeometry(ref); if (!geometry) return null;
    const {x,y,w,h,rotation} = geometry;
    // Retain the legacy layout-box contract. Only quarter-turn layout boxes
    // have already exchanged axes; figureGeometry is the CSS frame contract.
    const quarterTurn = (rotation % 180 + 180) % 180 === 90;
    const width = quarterTurn ? h : w, height = quarterTurn ? w : h;
    return {x:x+(w-width)/2,y:y+(h-height)/2,w:width,h:height};
  }

  // 두 번 누른 자리에 그림이 아닌 한글 개체(그리기 개체·글상자·묶음)가 있으면 그 종류, 없으면 null.
  nonPictureObjectAt(event) {
    try {
      const input = this.input, content = input?.container.querySelector('#scroll-content');
      if (event.button !== 0 || !content?.contains(event.target)) return null;
      const point = input.pagePointFromClientPoint(event.clientX,event.clientY);
      if (!point) return null;
      const native = input.findPictureAtClick(point.pageIdx,point.pageX,point.pageY);
      return native && native.type !== 'image' ? String(native.type || 'shape') : null;
    } catch { return null; }
  }

  pictureAtEvent(event) {
    const input = this.input, content = input?.container.querySelector('#scroll-content'), target = event.target;
    if (event.button !== 0 || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY) ||
      !content?.contains(target) || target.closest('button,input,textarea,select,a,[contenteditable="true"],[role="button"],[role="menu"],[role="dialog"],.table-object-layer')) return null;
    try {
      const point = input.pagePointFromClientPoint(event.clientX,event.clientY);
      if (!point) return null;
      const {pageIdx:page,pageX:x,pageY:y} = point, placement = this.pagePlacement(page);
      const info = this.wasm.getPageInfo(page);
      if (!placement || !contains({x:0,y:0,width:info.width,height:info.height},x,y)) return null;
      const containerRect = input.container.getBoundingClientRect();
      if (!contains({x:containerRect.left+input.container.clientLeft,y:containerRect.top+input.container.clientTop,
        width:input.container.clientWidth,height:input.container.clientHeight},event.clientX,event.clientY)) return null;
      const scrollRect = content.getBoundingClientRect(), sx = event.clientX-scrollRect.left, sy = event.clientY-scrollRect.top;
      if (input.pictureObjectRenderer?.getHandleAtPoint(sx,sy) || input.tableObjectRenderer?.getHandleAtPoint(sx,sy)) return null;
      const native = input.findPictureAtClick(page,x,y);
      if (native && native.type !== 'image') return null;
      const parent = this.parentPoint(event.clientX,event.clientY);
      const hits = [];
      for (const control of this.wasm.getPageControlLayout(page).controls || []) {
        if (control.type !== 'image' || control.missing || (control.plane === 1 && !control.headerFooter)) continue;
        const ref = pictureRef(control,page), props = this.properties(ref), op = this.picturePaint(page,control,props);
        if (!op) continue;
        const viewport = this.figureViewport(ref), geometry = this.figureGeometry(ref);
        if (!viewport || !geometry || !contains({x:viewport.x,y:viewport.y,width:viewport.w,height:viewport.h},parent.x,parent.y)) continue;
        const dx = parent.x-geometry.x-geometry.w/2, dy = parent.y-geometry.y-geometry.h/2;
        const angle = geometry.rotation*Math.PI/180, localX = dx*Math.cos(angle)+dy*Math.sin(angle), localY = -dx*Math.sin(angle)+dy*Math.cos(angle);
        if (Math.abs(localX) > geometry.w/2 || Math.abs(localY) > geometry.h/2) continue;
        if (control.wrap === 'behindText' && !native) continue;
        hits.push({control,ref});
      }
      // Use Studio's paint order, not a previous cursor selection or ID.
      hits.sort((a,b) => {
        const plane = (b.control.plane ?? 2)-(a.control.plane ?? 2), z = (b.control.zOrder || 0)-(a.control.zOrder || 0);
        if (plane || z) return plane || z;
        const left = a.control.stableIndex || [], right = b.control.stableIndex || [];
        for (let index=0;index<Math.min(left.length,right.length);index++) if (left[index] !== right[index]) return right[index]-left[index];
        return right.length-left.length;
      });
      return hits[0]?.ref || null;
    } catch { return null; }
  }

  async exportFile(format) {
    const version=documentVersion(this);
    const bytes=await (format==='hwp'?this.editor.exportHwp():this.editor.exportHwpx());
    assertDocumentVersion(this,version);
    return bytes;
  }
  exportHwpx() { return this.exportFile('hwpx'); }
  exportHwp() { return this.exportFile('hwp'); }
}
