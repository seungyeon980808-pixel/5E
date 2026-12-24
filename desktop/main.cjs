const { app, BrowserWindow, ipcMain, shell, Menu, desktopCapturer, dialog, nativeImage, protocol, net } = require("electron");
const { installAppMenu: installDesktopAppMenu } = require("./app-menu.cjs");
const { desktopSmokePasses } = require("./smoke-contract.cjs");
const { spawn, execFile } = require("node:child_process");
const { createInterface } = require("node:readline");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL, fileURLToPath } = require("node:url");
const {
  LOCAL_IMAGE_EXTENSIONS,
  createLocalImageAccess,
  isTrustedIpcSender,
} = require("./local-image-policy.cjs");
const {
  resolveTurnPlan,
  shouldAutoFinalizeImageTurn,
  readTurnTerminalStatus,
  TurnPerformanceRegistry,
} = require("./codex-turn-runtime.cjs");
const { buildEphemeralThreadStartParams, buildChatThreadStartParams } = require("./ai-thread-profile.cjs");
// 11-10: 그림·글 읽기를 Codex 로그인으로 직접 부른다(에이전트 경로는 실패 시에만 쓴다).
const { createDirectImageClient, redact: redactSecrets } = require("./ai-direct-image.cjs");
const { snapshotAttachments } = require("./codex-attachment-audit.cjs");
const { createProcessFailureFinalization } = require("./codex-process-failure.cjs");
// PATHFIX(11-20): Finder·Dock 실행(최소 PATH)에서도 codex 절대 경로를 찾는다 — desktop/codex-binary.cjs
const { createCodexResolver, codexError, classifyCodexSpawnError, CODEX_ERROR_CODES } = require("./codex-binary.cjs");
const { startExamServer } = require('./exam-server.cjs');
// 문항 라이브러리 「내 컴퓨터 폴더 연결」(11-04 백업 갈래에서 되살림)
const { createPdfLibraryService } = require("./pdf-library-service.cjs");
const { registerPdfLibraryIpc } = require("./pdf-library-ipc.cjs");
const { RECENT_THREE_PACK_IDENTITY, createBundledPdfPackReader } = require("./bundled-pdf-pack.cjs");

const DESKTOP_RESOURCE_DIRECTORIES = new Set(['js', 'css', 'vendor', 'assets', 'fonts']);
const DESKTOP_RESOURCE_FILES = new Set([
  'manifest.json',
  'docs/EXAM_SCIENTIFIC_DIAGRAM_STYLE.md',
  'docs/GPT_KNOWLEDGE_EVALUATION_SCIENCE_LINEART.md',
  'docs/IMAGE_COMPLEXITY_MODE_SPEC.md',
]);
function resolveSmokeStateModuleUrl(root = path.join(__dirname, '..')) {
  const entry = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const mainSource = fs.readFileSync(path.join(root, 'js', 'main.js'), 'utf8');
  const mainEntry = entry.match(/<script\b[^>]*\bsrc=["']((?:\.\/|\/)?js\/main\.js(?:\?[^"']*)?)["']/)?.[1];
  const stateImport = mainSource.match(/import\s*\{\s*state\s*\}\s*from\s*["']([^"']+)["']/)?.[1];
  if (!mainEntry || !stateImport) throw new Error('Cannot resolve the live renderer state module for desktop smoke');
  // Include the exact dependency query and the entry's URL base: another URL
  // creates another singleton even when Electron serves the same source bytes.
  return new URL(stateImport, new URL(mainEntry, pathToFileURL(path.join(root, 'index.html')))).href;
}
function relativeInside(root, target) {
  const relative = path.relative(root, target);
  return relative && !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep) ? relative : null;
}
function isDesktopResource(relative, allowEntry) {
  const parts = relative.split(path.sep);
  if (parts.some(part => !part || part.startsWith('.') || part.includes(':'))) return false;
  const portable = parts.join('/');
  return DESKTOP_RESOURCE_DIRECTORIES.has(parts[0]) || DESKTOP_RESOURCE_FILES.has(portable)
    || (allowEntry && (portable === 'index.html' || portable === 'desktop/splash.html'));
}
// 1.7.3 성능 점검(윈도우): 앱 파일 요청마다(시작 때 js만 300여 개) realpathSync 2번 + statSync를 메인에서 했다 —
// 같은 요청 경로의 결과를 기억한다(앱 파일은 실행 중 바뀌지 않음, 안 되는 경로는 기억하지 않음).
const desktopEntryCache = new Map();
function resolveDesktopEntryResource(requestUrl, root = path.join(__dirname, '..')) {
  const cacheKey = `${root}\u0000${/^file:\/\/[^/]*([^?#]*)/.exec(String(requestUrl))?.[1] || ''}`;
  const cached = desktopEntryCache.get(cacheKey);
  if (cached) return cached;
  const file = resolveDesktopEntryResourceUncached(requestUrl, root);
  if (file) { if (desktopEntryCache.size > 4000) desktopEntryCache.clear(); desktopEntryCache.set(cacheKey, file); }
  return file;
}
function resolveDesktopEntryResourceUncached(requestUrl, root) {
  try {
    // Inspect the path before URL normalization. Encoded separators and dot
    // segments must not turn a private path into an approved public alias.
    const rawPath = /^file:\/\/[^/]*([^?#]*)/.exec(requestUrl)?.[1];
    if (!rawPath || /\\|%2f|%5c|%00/i.test(rawPath)) return null;
    const decoded = decodeURIComponent(rawPath);
    if (decoded.split('/').some(part => part === '.' || part === '..') || decoded.includes('\0')) return null;
    const url = new URL(requestUrl);
    if (url.protocol !== 'file:' || url.hostname || url.username || url.password || url.port) return null;
    const requested = fileURLToPath(url), appRoot = path.resolve(root);
    let relative = relativeInside(appRoot, requested), allowEntry = relative !== null;
    if (!allowEntry) relative = relativeInside(path.parse(appRoot).root, requested);
    if (!relative || !isDesktopResource(relative, allowEntry)) return null;
    const realRoot = fs.realpathSync(appRoot), file = fs.realpathSync(path.join(appRoot, relative));
    const realRelative = relativeInside(realRoot, file);
    if (!realRelative || !isDesktopResource(realRelative, allowEntry) || !fs.statSync(file).isFile()) return null;
    return file;
  } catch {
    return null;
  }
}
function createDesktopEntryProtocolHandler(root = path.join(__dirname, '..'), fetchFile = (url, options) => net.fetch(url, options)) {
  return async request => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, {status:405, headers:{Allow:'GET, HEAD'}});
    const file = resolveDesktopEntryResource(request.url, root);
    if (!file) return new Response(null, {status:404});
    try {
      // Keep Chromium's requested /js URL (and query) as the module identity.
      // Delegate only the validated file to Electron's built-in file loader,
      // retaining MIME/ASAR support without recursing through this handler.
      return await fetchFile(pathToFileURL(file).href, {
        method:request.method, headers:request.headers, signal:request.signal, bypassCustomProtocolHandlers:true,
      });
    } catch {
      return new Response(null, {status:404});
    }
  };
}
let examServerPromise, examWindow, examWindowReady, examOrigin, examEdit;
let examTabNames = [];

async function openExamWindow(payload = {}) {
  if (!examServerPromise) examServerPromise = startExamServer({root:path.join(__dirname,'..'), port:require('./exam-server.cjs').examServerPort(process.env)}).catch(error => { examServerPromise = null; throw error; });
  const host = await examServerPromise, seed = host.seed(payload); examOrigin = host.origin;
  if (examWindow && !examWindow.isDestroyed()) {
    await examWindowReady;
    await examWindow.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('5e:exam-source-url',{detail:${JSON.stringify('/exam-seed/' + seed)}}))`);
    examWindow.show(); examWindow.focus(); return {ok:true};
  }
  const target = new URL('/?mode=pro&mobile=0&exam=1', host.origin); target.searchParams.set('examSeed',seed);
  const window = new BrowserWindow({width:1440,height:950,minWidth:900,minHeight:650,show:false,title:'5E 시험지',
    webPreferences:{preload:path.join(__dirname,'exam-preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,partition:'persist:5e-exam-workspace'}});
  examWindow = window; window.setMenu(null); window.once('ready-to-show',()=>window.show());
  usage.attach(window);
  window.on('closed',()=>{ if (examWindow === window) {examWindow = null;cancelExamEdit('시험지 창을 닫았습니다.');cancelExamAnnotations('시험지 창을 닫았습니다.');} });
  window.webContents.on('did-start-navigation',(_event,_url,inPlace,isMainFrame)=>{if(isMainFrame) {cancelExamEdit('시험지를 다시 열었습니다.');if(!inPlace)cancelExamAnnotations('시험지를 다시 열었습니다.');}});
  window.webContents.on('render-process-gone',()=>cancelExamAnnotations('시험지 창의 연결이 끊겼습니다.'));
  window.webContents.on('will-navigate',(event,url)=>{ if (new URL(url).origin !== host.origin || new URL(url).pathname !== '/') event.preventDefault(); });
  window.webContents.setWindowOpenHandler(({url})=>{ if (/^https:\/\//i.test(url)) void shell.openExternal(url); return {action:'deny'}; });
  const examLeave = {type:'question',buttons:['계속 편집','닫기'],defaultId:0,cancelId:0,
    title:'시험지 편집 중',message:'저장하지 않은 그림 편집이나 시험지 변경이 있습니다. 창을 닫을까요?'};
  const examClose = guardWindowClose(window, examLeave);
  window.webContents.on('will-prevent-unload', event => {
    // 앱 안 확인 창에서 이미 「닫기」를 골랐으면 다시 묻지 않는다. 다시 불러오기 등 다른 길은 맥 기본 창으로 묻는다.
    if (examClose.approved || confirmLeave(window, examLeave) === 1) event.preventDefault();
  });
  examWindowReady = (async () => {
    await window.loadURL(target.href);
    await window.webContents.executeJavaScript(`new Promise((resolve,reject) => {
      let attempts = 0;
      const check = () => document.getElementById('exam-workspace-open') ? resolve() :
        ++attempts > 300 ? reject(new Error('시험지 화면을 준비하지 못했습니다.')) : setTimeout(check,100);
      check();
    })`);
  })();
  // 1.7.3 안정성 점검: 처음 열기가 실패하면(불러오기 실패·30초 초과) 숨은 창과 실패한 약속이 남아 이후 열기가 계속 같은 오류였다 — 치우고 다음에 새로.
  examWindowReady.catch(() => { if (examWindow === window) { examWindow = null; examWindowReady = null; if (!window.isDestroyed()) window.destroy(); } });
  await examWindowReady; return {ok:true};
}

function assertExamSender(event) {
  if (!isTrustedIpcSender(event,examWindow,examOrigin + '/')) throw new Error('Untrusted exam IPC sender.');
}
function boundedExamPayload(payload) {
  if (!payload || typeof payload !== 'object' || Buffer.byteLength(JSON.stringify(payload)) > 128 * 1024 * 1024) throw new Error('그림 연결 요청이 올바르지 않거나 너무 큽니다.');
  return payload;
}
function cancelExamEdit(message) {
  if (!examEdit) return;
  const pendingEdit = examEdit; examEdit = null;
  pendingEdit.reject?.(new Error(message));
  if (win && !win.isDestroyed()) win.webContents.send('exam:cancel');
}
async function revealExamSource() {
  if (!win || win.isDestroyed()) createWindow();
  await win.webContents.executeJavaScript(`new Promise((resolve,reject) => {
    let attempts=0;const ready=()=>document.getElementById('exam-send') ? resolve() : ++attempts>300 ? reject(new Error('5E 작업 탭을 준비하지 못했습니다.')) : setTimeout(ready,100);ready();
  })`);
  win.show();win.focus();return {ok:true};
}
ipcMain.handle('exam:request-edit',async (event,payload) => {
  assertExamSender(event); boundedExamPayload(payload);
  if (!/^[a-f0-9-]{36}$/.test(payload.requestId || '') || !payload.figure?.source || !payload.figure?.link) throw new Error('그림 편집 연결이 올바르지 않습니다.');
  if (examEdit) throw new Error('현재 그림 편집을 마친 뒤 다시 여세요.');
  await revealExamSource(); examEdit = {requestId:payload.requestId,link:payload.figure.link};
  win.webContents.send('exam:edit',payload);return {ok:true};
});
ipcMain.handle('exam:get-names',event => {assertExamSender(event);return examTabNames;});
ipcMain.handle('exam:return-source',async event => {assertExamSender(event);return revealExamSource();});
ipcMain.handle('exam:ack',(event,payload) => {
  assertExamSender(event);boundedExamPayload(payload);
  if (!examEdit || payload.requestId !== examEdit.requestId) return {ok:false};
  const pendingEdit = examEdit;
  if (payload.error) {pendingEdit.reject?.(new Error(payload.error));delete pendingEdit.resolve;delete pendingEdit.reject;return {ok:false};}
  examEdit = null; pendingEdit.resolve?.({ok:true,...(payload.figure ? {figure:payload.figure} : {})});
  if (examWindow && !examWindow.isDestroyed()) {examWindow.show();examWindow.focus();}
  return {ok:true};
});

// Annotation RPC carries data only. It never reveals/activates the primary
// editor; its renderer merges labelers and crop metadata into the linked page.
const examAnnotationRequests = new Map();
const EXAM_ANNOTATION_MAX_BYTES = 64 * 1024 * 1024;
const EXAM_ANNOTATION_LABEL_MAX_BYTES = 2 * 1024 * 1024;
const EXAM_ANNOTATION_MAX_PENDING = 8;
let examAnnotationSchema;
let examAnnotationGeneration = 0;
let examAnnotationValidating = 0;
function annotationRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function annotationFields(value, allowed) {
  if (!annotationRecord(value) || Object.keys(value).some(key => !allowed.includes(key))) throw new Error('라벨 연결 필드가 올바르지 않습니다.');
}
function boundedAnnotationData(value, maxBytes = EXAM_ANNOTATION_MAX_BYTES) {
  const visit = (item, depth) => {
    if (depth > 100 || (typeof item === 'number' && !Number.isFinite(item))) throw new Error('라벨 연결 데이터가 올바르지 않습니다.');
    if (item === null || ['string','boolean','number','undefined'].includes(typeof item)) return;
    if (!Array.isArray(item) && !annotationRecord(item)) throw new Error('라벨 연결 데이터가 올바르지 않습니다.');
    for (const child of Object.values(item)) visit(child, depth + 1);
  };
  visit(value, 0);
  if (Buffer.byteLength(JSON.stringify(value) || '') > maxBytes) throw new Error('라벨 연결 데이터가 너무 큽니다.');
}
function validateAnnotationLabels(labels, schema) {
  if (!Array.isArray(labels) || labels.length > 10000) throw new Error('라벨 목록이 올바르지 않습니다.');
  boundedAnnotationData(labels, EXAM_ANNOTATION_LABEL_MAX_BYTES);
  const ids = new Set();
  for (const label of labels) {
    if (!annotationRecord(label) || label.type !== 'labeler' || typeof label.id !== 'string' || !label.id || label.id.length > 200 || ids.has(label.id) ||
        ![label.p1?.x,label.p1?.y,label.p2?.x,label.p2?.y].every(Number.isFinite) || (label.text !== undefined && typeof label.text !== 'string')) throw new Error('라벨 객체가 올바르지 않습니다.');
    ids.add(label.id);
  }
  schema.validateAnnotationPatch(labels, labels);
}
function validateAnnotationRender(render, schema) {
  annotationFields(render, ['bounds','options','layout','layoutDraft']);
  if (render.bounds !== null) annotationFields(render.bounds, ['x','y','w','h']);
  annotationFields(render.options, ['includeReferenceImages','excludeAllImages']);
  if (render.layout !== undefined) annotationFields(render.layout, ['treatAsChar','alignment','textWrap','top','bottom','left','right']);
  schema.validateFigureRender(render);
}
function validateAnnotationFigure(figure, schema) {
  if (!annotationRecord(figure) || !/^[a-zA-Z0-9_-]{1,80}$/.test(figure.id || '') ||
      typeof figure.name !== 'string' || figure.name.length > 200 || !Number.isSafeInteger(figure.version) || figure.version < 1 ||
      !annotationRecord(figure.source) || typeof figure.source.activePageId !== 'string' ||
      !Array.isArray(figure.source.pages) || figure.source.pages.length !== 1 || !annotationRecord(figure.link)) throw new Error('라벨 그림 원본이 올바르지 않습니다.');
  annotationFields(figure.link, ['tabId','assetId']);
  schema.validateExamLink(figure.link); schema.validateExamContext(figure.context);
  boundedAnnotationData(figure.source, 32 * 1024 * 1024);
  if (figure.context !== undefined) boundedAnnotationData(figure.context, 32 * 1024 * 1024);
  if (figure.render !== undefined) validateAnnotationRender(figure.render, schema);
  if (figure.nativeCropIncluded !== undefined && typeof figure.nativeCropIncluded !== 'boolean') throw new Error('그림 영역 정보가 올바르지 않습니다.');
  if (figure.editScope !== undefined && figure.editScope !== 'annotations') throw new Error('라벨 편집 범위가 올바르지 않습니다.');
  const page = figure.source.pages[0];
  if (!annotationRecord(page) || page.id !== figure.source.activePageId || !page.id || page.id.length > 200 ||
      !Array.isArray(page.objects) || page.objects.length > 100000 || !Array.isArray(page.layers) || page.layers.length > 10000 ||
      ![page.artboard?.w,page.artboard?.h].every(value => Number.isFinite(value) && value > 0)) throw new Error('라벨 그림 페이지가 올바르지 않습니다.');
  const layerId = value => (typeof value === 'string' && !!value && value.length <= 200) || (typeof value === 'number' && Number.isFinite(value));
  const layers = new Set();
  for (const layer of page.layers) {
    if (!annotationRecord(layer) || !layerId(layer.id) || layers.has(layer.id)) throw new Error('그림 레이어가 올바르지 않습니다.');
    layers.add(layer.id);
  }
  const ids = new Set();
  const point = value => annotationRecord(value) && Number.isFinite(value.x) && Number.isFinite(value.y);
  for (const object of page.objects) {
    if (!annotationRecord(object) || typeof object.id !== 'string' || !object.id || object.id.length > 200 || ids.has(object.id) ||
        !schema.OBJECT_TYPE_IDS.includes(object.type) || (object.layerId != null && !layerId(object.layerId)) ||
        (object.groupId != null && (typeof object.groupId !== 'string' || !object.groupId || object.groupId.length > 200)) ||
        (schema.SIZE_TYPES.has(object.type) && ![object.x,object.y,object.w,object.h].every(Number.isFinite)) ||
        (schema.ENDPOINT_HANDLE_TYPES.has(object.type) && (!point(object.p1) || !point(object.p2))) ||
        (schema.POINT_ARRAY_TYPES.has(object.type) && (!Array.isArray(object.points) || !object.points.every(point))) ||
        ((schema.TEXT_MEASURED_TYPES.has(object.type) || ['anglearc','rightangle'].includes(object.type)) && ![object.x,object.y].every(Number.isFinite))) throw new Error('그림 객체가 올바르지 않습니다.');
    ids.add(object.id);
  }
  validateAnnotationLabels(page.objects.filter(object => object.type === 'labeler'), schema);
}
async function annotationSchema() {
  examAnnotationSchema ||= Promise.all([
    import(pathToFileURL(path.join(__dirname,'..','js','editable-png.js')).href),
    import(pathToFileURL(path.join(__dirname,'..','js','rhwp-exam-links.js')).href),
    import(pathToFileURL(path.join(__dirname,'..','js','rhwp-exam-annotations.js')).href),
    import(pathToFileURL(path.join(__dirname,'..','js','object-types.js')).href),
  ]).then(([render,links,annotations,types]) => ({...render,...links,...annotations,...types}));
  return examAnnotationSchema;
}
async function validateAnnotationRequest(request) {
  const fields = {read:['kind','figure'],patch:['kind','figure','baseline','edited','render'],revision:['kind','figure']};
  if (!annotationRecord(request) || !Object.hasOwn(fields, request.kind)) throw new Error('지원하지 않는 라벨 연결 요청입니다.');
  annotationFields(request, fields[request.kind]); boundedAnnotationData(request);
  const schema = await annotationSchema();
  validateAnnotationFigure(request.figure, schema);
  if (request.kind === 'patch') {
    validateAnnotationLabels(request.baseline, schema); validateAnnotationLabels(request.edited, schema);
    if (request.render !== undefined) validateAnnotationRender(request.render, schema);
  }
  return schema;
}
function settleExamAnnotations(requestId, error, value) {
  const pending = examAnnotationRequests.get(requestId);
  if (!pending) return false;
  clearTimeout(pending.timeout); examAnnotationRequests.delete(requestId);
  if (error) pending.reject(error); else pending.resolve(value);
  return true;
}
function cancelExamAnnotations(message) {
  examAnnotationGeneration++;
  for (const requestId of examAnnotationRequests.keys()) settleExamAnnotations(requestId, new Error(message));
}
ipcMain.handle('exam:annotations', async (event, request) => {
  assertExamSender(event);
  if (examAnnotationRequests.size + examAnnotationValidating >= EXAM_ANNOTATION_MAX_PENDING) throw new Error('라벨 연결 요청이 너무 많습니다. 잠시 후 다시 시도해주세요.');
  const generation = examAnnotationGeneration;
  let schema;
  examAnnotationValidating++;
  try { schema = await validateAnnotationRequest(request); }
  finally { examAnnotationValidating--; }
  assertExamSender(event); // Validation may yield while a window reloads/closes.
  if (generation !== examAnnotationGeneration) throw new Error('라벨 연결 요청이 만료되었습니다. 그림을 다시 열어주세요.');
  if (!win || win.isDestroyed()) throw new Error('5E 작업 창을 먼저 열어주세요.');
  assertTrustedSender({sender:win.webContents,senderFrame:win.webContents.mainFrame});
  const requestId = require('node:crypto').randomUUID();
  return new Promise((resolve,reject) => {
    const timeout = setTimeout(() => settleExamAnnotations(requestId, new Error('5E 라벨 응답 시간이 초과했습니다.')), 30000);
    examAnnotationRequests.set(requestId, {resolve,reject,timeout,kind:request.kind,schema});
    try { win.webContents.send('exam:annotations-request', {requestId,...request}); }
    catch (error) { settleExamAnnotations(requestId, error); }
  });
});
handleTrustedIpc('exam:annotations-reply', (_event, payload) => {
  annotationFields(payload, ['requestId','value','error']);
  if (typeof payload.requestId !== 'string') throw new Error('라벨 응답 연결이 올바르지 않습니다.');
  const pending = examAnnotationRequests.get(payload.requestId);
  if (!pending) return {ok:false};
  try {
    boundedAnnotationData(payload, 2 * EXAM_ANNOTATION_LABEL_MAX_BYTES + 8192);
    if (payload.error !== undefined && payload.error !== null) {
      if (typeof payload.error !== 'string' || !payload.error || payload.error.length > 4096) throw new Error('라벨 응답 오류가 올바르지 않습니다.');
      settleExamAnnotations(payload.requestId, new Error(payload.error));
    } else {
      if (pending.kind === 'read') {
        annotationFields(payload.value, ['baseline','draft','render']);
        validateAnnotationLabels(payload.value.baseline, pending.schema); validateAnnotationLabels(payload.value.draft, pending.schema);
        if (payload.value.render !== undefined) validateAnnotationRender(payload.value.render, pending.schema);
      } else {
        annotationFields(payload.value, ['labels']); validateAnnotationLabels(payload.value.labels, pending.schema);
      }
      settleExamAnnotations(payload.requestId, null, payload.value);
    }
    return {ok:true};
  } catch (error) { settleExamAnnotations(payload.requestId, error); return {ok:false}; }
});

// The isolated RHWP window obtains a reviewed data snapshot from the primary
// renderer. Replies are correlated and restricted to the primary window.
function validateExamOwnerProof(value) {
  const exact = (object,fields) => annotationRecord(object) && Object.keys(object).length === fields.length && fields.every(field=>Object.hasOwn(object,field));
  const text = (value,max) => typeof value === 'string' && value.length > 0 && value.length <= max;
  const id = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
  if (!exact(value,['pageId','activePageId','link','ai']) || !text(value.activePageId,200) || !(value.pageId === null || text(value.pageId,200)) || (value.pageId === null) !== (value.link === null) ||
      !(value.link === null || exact(value.link,['tabId','assetId']) && id(value.link.tabId) && id(value.link.assetId)) ||
      !(value.ai === null || exact(value.ai,['scope','taskId']) && typeof value.ai.scope === 'string' && value.ai.scope.length <= 256 && (value.ai.taskId === null || text(value.ai.taskId,256)))) throw new Error('그림 소유 확인 응답이 올바르지 않습니다.');
  return value;
}
const examWorkspaceRequests=new Map();
function requestPrimaryWorkspace(restore, ownerRequest) {
  if(!win || win.isDestroyed()) throw new Error('5E 작업 창을 먼저 열어주세요.');
  const requestId=require('node:crypto').randomUUID();
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{examWorkspaceRequests.delete(requestId);reject(new Error('5E 작업 원본 응답 시간이 초과했습니다.'));},30000);
    examWorkspaceRequests.set(requestId,{resolve,reject,timeout,ownerRequest});
    win.webContents.send('exam:workspace-request',{requestId,...(restore?{restore}:{}),...(ownerRequest?{ownerRequest}:{})});
  });
}
ipcMain.handle('exam:workspace-snapshot',async (event,payload)=>{
  assertExamSender(event);
  if (payload === undefined) return requestPrimaryWorkspace();
  boundedExamPayload(payload);
  if (!annotationRecord(payload) || Object.keys(payload).length !== 1 || !Object.hasOwn(payload,'editRequestId') || typeof payload.editRequestId !== 'string' || !/^[a-f0-9-]{36}$/.test(payload.editRequestId)) throw new Error('그림 소유 확인 요청이 올바르지 않습니다.');
  const session = examEdit;
  if (!session?.resolve || payload.editRequestId !== session.requestId) throw new Error('시험지 편집 연결이 만료되었습니다.');
  const value = await requestPrimaryWorkspace(undefined,{editRequestId:session.requestId,link:session.link});
  assertExamSender(event);
  if (examEdit !== session || !session.resolve) throw new Error('시험지 편집 연결이 만료되었습니다.');
  return value;
});
ipcMain.handle('exam:workspace-restore',(event,payload)=>{assertExamSender(event);boundedExamPayload(payload);return requestPrimaryWorkspace(payload);});
const examProjectRequests=new Map();
ipcMain.handle('exam:project-snapshot-reply',(event,payload)=>{
  assertExamSender(event);
  const pending=examProjectRequests.get(payload?.requestId);if(!pending)return {ok:false};
  clearTimeout(pending.timeout);examProjectRequests.delete(payload.requestId);
  if(payload.error)pending.reject(new Error(payload.error));
  else if(pending.kind==='open')pending.resolve({ok:true});
  else if(!(payload.bytes instanceof ArrayBuffer) || payload.bytes.byteLength>128*1024*1024)pending.reject(new Error('프로젝트 파일이 올바르지 않습니다.'));
  else pending.resolve(payload.bytes);
  return {ok:true};
});
const APP_ID = app.getName() === "5e-desktop-preview" ? "com.5e.editor.preview" : "com.5e.editor";
const APP_ICON_PATH = path.join(
  __dirname,
  "..",
  "assets",
  process.platform === "darwin" ? "icon-512.png" : "icon.ico",
);
if (process.platform === "win32") app.setAppUserModelId(APP_ID);

// 사용자 데이터 폴더 이름은 「5e-desktop」으로 고정한다(1.7.1 결정): 맥 ~/Library/Application Support/5e-desktop,
// 윈도우 %APPDATA%\5e-desktop. 이름은 package.json 「name」에서 온다(맨 위 productName이 없어서). 맨 위에 productName을
// 넣거나 name을 바꾸면 폴더가 바뀌어 그림 작업·출제 보관함·설정(IndexedDB·localStorage)이 사라진 것처럼 보인다.
// 바꿔야 하면 옛 폴더에서 옮기는 처리를 함께 넣는다. 지키는 검사: desktop/user-data-name.test.cjs.
const userDataOverride = process.env.FIVE_E_SMOKE_USER_DATA || process.env.FIVE_E_DEV_USER_DATA;
if (userDataOverride) app.setPath("userData", path.resolve(userDataOverride));
// GENSPEED(11-20): 검사용 프로필로 띄우면 AI 호출 기록(ai-turns.log)도 그 폴더 안 logs에 쓴다(사용자 앱 기록에 줄이 더해지지 않게).
if (userDataOverride) { try { app.setAppLogsPath(path.join(path.resolve(userDataOverride), "logs")); } catch {} }
// 11-12: 검사용 프로필로 띄울 때 출제 자동 저장·라이브러리 「내 자료」가 사용자의 실제 문서 폴더에 쓰지 않게 따로 돌린다.
if (userDataOverride && process.env.FIVE_E_DEV_DOCUMENTS) app.setPath("documents", path.resolve(process.env.FIVE_E_DEV_DOCUMENTS));
if (process.env.FIVE_E_DISABLE_GPU === "1") app.disableHardwareAcceleration();
// 1.7.1: 한 번만 실행 — 두 번째 실행(윈도우에서 .5e 두 번 누르기 등)은 떠 있는 창으로 넘기고 끝난다.
// 잠금은 사용자 데이터 폴더마다 따로라, 검사용 폴더(FIVE_E_DEV_USER_DATA)로 띄운 것은 설치된 앱과 부딪치지 않는다.
const singleInstance = typeof app.requestSingleInstanceLock !== "function" || app.requestSingleInstanceLock();
if (!singleInstance) app.quit();
const usage = require('./daily-usage.cjs').dailyUsage({ app });
handleTrustedIpc('usage:enabled', () => usage.enabled());
handleTrustedIpc('usage:set-enabled', (_event, on) => usage.setEnabled(on === true));
handleTrustedIpc('usage:send-features', (_event, body) => usage.sendFeatures(body));

let win;
// 1.7.1: .5e 두 번 눌러 열기(맥 open-file, 윈도우 argv·second-instance) — desktop/project-open-file.cjs
const projectOpenFile = require("./project-open-file.cjs").installProjectOpenFile({ app, getWindow: () => win, createWindow: () => createWindow(), handle: handleTrustedIpc });
let splash;
// 자료 목록 서비스는 처음 쓸 때 만든다(파일을 읽는 순간 app.getPath를 부르면 검사용 가짜 app에서 깨진다).
let pdfLibraryServiceInstance = null;
const pdfLibraryService = new Proxy({}, {
  get(_target, key) {
    pdfLibraryServiceInstance ||= createPdfLibraryService({
      storagePath: path.join(app.getPath("userData"), "pdf-library", "catalog.json"),
      documentsPath: app.getPath("documents"),
      onProgress: (progress) => { if (win && !win.isDestroyed()) win.webContents.send("pdf-library:progress", progress); },
    });
    const value = pdfLibraryServiceInstance[key];
    return typeof value === "function" ? value.bind(pdfLibraryServiceInstance) : value;
  },
});
const bundledPdfPackPath = app.isPackaged ? path.join(process.resourcesPath, "pdf-library", "recent-three-pack") : process.env.FIVE_E_BUNDLED_PDF_PACK_SOURCE;
// 11-15(1.7.0 출시 점검): 설치판에 기본 기출 묶음(recent-three-pack)을 넣는 설정은 1.7.0 갈래에 없다(기출 PDF는 Cloudflare 정적 주소에서 받음).
// 묶음 폴더가 없는데 읽기기를 만들면 ENOENT로 시작하자마자 오류 창이 떠 설치판이 켜지지 않았다 → 폴더가 있을 때만.
const bundledPdfPack = bundledPdfPackPath && fs.existsSync(bundledPdfPackPath) ? createBundledPdfPackReader({ root: bundledPdfPackPath, expectedIdentity: RECENT_THREE_PACK_IDENTITY }) : null;
let server;
let rpcId = 0;
let recoveryTerminatingTurnId = null;
let initialized = false;
let initializingPromise = null;
let codexSendInvocationCount = 0;
let smokeFixtureSendCount = 0;
let realSendCount = 0;
const pending = new Map();
const workspaceRequests = new Map();
const { acquireRequest } = require("./workspace-request.cjs");
const workspaceConversations = new Map();
const turnOwners = new Map();
let earlyTurnEvents = [];
function workspaceScope(payload = {}) {
  if (payload.clientScope == null) return "";
  if (typeof payload.clientScope !== "string" || payload.clientScope.length > 256) throw new Error("Invalid workspace scope");
  return payload.clientScope;
}
function eventTurnIdOf(msg) { return msg?.params?.turnId || msg?.params?.turn?.id || null; }
function eventOwner(msg) {
  const id = eventTurnIdOf(msg);
  const owner = id && turnOwners.get(id);
  if (owner) return owner;
  const thread = msg?.params?.threadId;
  return thread && [...workspaceRequests.values()].find(request => request.threadId === thread);
}
async function interruptWorkspace(payload = {}) {
  const owner = workspaceRequests.get(workspaceScope(payload));
  if (!owner) return null;
  owner.cancelled = true;
  // 11-10: 직접 그림 요청 중이면 그 연결부터 끊는다(취소는 끊긴 결과로 turn/completed interrupted를 보낸다).
  if (owner.directAbort) { owner.directAbort.abort(); return { ok: true, direct: true }; }
  if (!owner.turnId) return { pending: true };
  const { threadId: activeTurnThreadId, turnId } = owner;
  if (!owner.interruptPromise) {
    owner.interruptPromise = rpc("turn/interrupt", { threadId: activeTurnThreadId, turnId });
    owner.interruptPromise.then(() => {
      if (owner.done || autoFinalizingImageTurns.has(turnId)) return;
      autoFinalizingImageTurns.add(turnId);
      void autoFinalizeImageTurn(activeTurnThreadId, turnId, owner.interruptPromise);
    }, () => {});
  }
  return owner.interruptPromise;
}
const turnAttachmentPaths = new Map();
const turnPerformance = new TurnPerformanceRegistry();
const autoFinalizingImageTurns = new Set();
const IMAGE_FINALIZE_TIMEOUT_MS = 10_000;
const IMAGE_FINALIZE_POLL_MS = 500;
const RPC_CHECK_TIMEOUT_MS = 1_500;
const localImages = createLocalImageAccess();
// 11-10: 직접 호출 전송 방식. FIVE_E_IMAGE_TRANSPORT=agent 이면 예전 에이전트 경로만 쓴다.
// 11-10: 직접 호출 한 번은 100초 안에 끝내고(렌더러 생성 시도 240초 안에 체인이 끝나도록), 재시도는 1번만 한다.
// 1.7.3(11-30): 그 컴퓨터의 Codex 모델 목록에 없는 모델은 같은 계열의 있는 모델로 바꿔 보낸다(desktop/model-fallback.cjs).
const { catalogIds, modelForCatalog } = require("./model-fallback.cjs");
let codexModelIds = [];
function modelForThisCodex(model, scope) {
  // The drawing bridge and label reader can still send legacy engine defaults.
  if ((/^harness/.test(scope)||scope==="read-image-text") && ["gpt-6-luna","gpt-6-astra","gpt-6.1-sol"].includes(model)) {
    const family=model.endsWith("astra")?"astra":"sol";
    const current=codexModelIds.filter(id=>{
      const m=/^gpt-(\d+)\.(\d+)-(sol|astra)$/.exec(id);
      return m&&m[3]===family&&(+m[1]>6||+m[1]===6&&+m[2]>=2);
    }).sort((a,b)=>b.localeCompare(a,"en",{numeric:true}))[0];
    if(!current)throw Error("최신 출제 모델 목록을 확인해 주세요.");
    return current;
  }
  const r = modelForCatalog(model, codexModelIds);
  if (r.from) appendAiTurnLog({ event: "model-fallback", scope: scope || null, from: r.from, to: r.model });
  return r.model;
}
const directImageClient = createDirectImageClient({ log: entry => appendAiTurnLog(entry), timeoutMs: 100_000, retries: 1, refreshAuth: refreshCodexAuth });
// PATHFIX(11-20): 직접 호출은 auth.json 토큰을 읽기만 한다. codex가 한 번도 안 뜨면(Finder 실행 PATH 문제) 토큰이 만료돼
// 그림 생성까지 401로 조용히 막혔다 → 401이면 Codex를 띄워 토큰을 새로 받게 하고 한 번 더 보낸다.
async function refreshCodexAuth() {
  try {
    await requireServer();
    await withTimeout(rpc("account/read", { refreshToken: true }), 20_000, "account/read");
    appendAiTurnLog({ event: "codex-auth-refresh", ok: true });
    return true;
  } catch (error) {
    appendAiTurnLog({ event: "codex-auth-refresh", ok: false, code: error?.code || null, message: String(error?.message || error).slice(0, 300) });
    return false;
  }
}
const DIRECT_IMAGE_DEFAULT_MODEL = "gpt-6-luna";
function directImageEnabled() { return process.env.FIVE_E_IMAGE_TRANSPORT !== "agent"; }
// 11-10: 그림 요청의 참고 이미지 검사(파일을 쓰지 않는다). 형식·크기는 safeAttachment와 같다.
function inlineImageBytes(data) {
  if (typeof data !== "string" || !data.startsWith("data:image/")) throw new Error("이미지 첨부 형식이 올바르지 않습니다.");
  if (data.length > 11_000_000) throw new Error("이미지는 8MB 이하만 첨부할 수 있습니다.");
  const match = data.match(/^data:(image\/[\w.+-]+);base64,(.+)$/); if (!match) throw new Error("이미지 데이터를 읽을 수 없습니다.");
  return Math.floor(match[2].length * 3 / 4);
}
// 11-10: 직접 그림 요청. 보내기 응답은 바로 돌려주고(합성 turnId), 생성은 뒤에서 진행해 끝나면 이벤트로 알린다.
// 입력·로그인 확인(동기)이 실패하면 null을 돌려줘 에이전트 경로가 이어 받는다. 생성 중 실패는 실패 종료 이벤트로 알린다.
function startDirectImageTurn(payload, owner, startedAt) {
  if (!directImageEnabled()) return null;
  const attachments = (Array.isArray(payload.attachments) ? payload.attachments : []).map(attachment => attachment?.data);
  const model = modelForThisCodex(typeof payload.model === "string" && payload.model ? payload.model : DIRECT_IMAGE_DEFAULT_MODEL, owner.scope);
  try {
    directImageClient.precheck({ model, text: payload.text, attachments, image: true });
  } catch (error) {
    appendAiTurnLog({ event: "direct-fallback", scope: owner.scope, code: error?.code || "DIRECT_UNKNOWN", status: error?.status ?? null });
    return null;
  }
  const turnId = `direct-${require("node:crypto").randomUUID()}`;
  const conversationId = typeof payload.conversationId === "string" && payload.conversationId.trim() ? payload.conversationId.trim() : null;
  const controller = new AbortController();
  owner.turnId = turnId;
  owner.threadId = turnId;
  owner.directAbort = controller;
  owner.startedAt = startedAt;
  owner.purpose = "image";
  owner.model = model;
  turnPerformance.register({ turnId, threadId: turnId, purpose: "image", startedAt, prepareEndedAt: startedAt, attachmentCount: attachments.length, attachmentBytes: 0 });
  directImageClient.generate({ model, text: payload.text, attachments, signal: controller.signal }).then(
    result => finishDirectImageTurn(owner, { turnId, imageDataUrl: result.imageDataUrl, error: null, attachmentCount: attachments.length }),
    error => finishDirectImageTurn(owner, { turnId, imageDataUrl: null, error, attachmentCount: attachments.length }),
  ).catch(() => {});
  return {
    threadId: null,
    conversationId,
    renderThreadId: turnId,
    ephemeralRender: true,
    purpose: "image",
    turnId,
    result: { turn: { id: turnId } },
    performance: null,
  };
}
// 11-10: 직접 그림 결과를 에이전트 경로와 같은 이벤트 모양으로 보낸다(성공·취소·실패 모두 turn/completed로 끝낸다).
function finishDirectImageTurn(owner, { turnId, imageDataUrl, error, attachmentCount }) {
  if (owner.done) return;
  owner.directAbort = null;
  owner.done = true;
  if (workspaceRequests.get(owner.scope) === owner) workspaceRequests.delete(owner.scope);
  const cancelled = !imageDataUrl && (owner.cancelled || error?.code === "DIRECT_ABORTED");
  const turn = { id: turnId, status: imageDataUrl ? "completed" : cancelled ? "interrupted" : "failed" };
  if (turn.status === "failed") {
    // PATHFIX: 로그인 만료(401·403, 갱신도 실패)는 다른 모델로 다시 해도 소용없다 — 로그인 표식을 붙여 화면이 로그인 안내로 가게.
    turn.error = { message: error?.code === "DIRECT_AUTH"
      ? `[${CODEX_ERROR_CODES.NOT_LOGGED_IN}] Codex 로그인이 만료되었거나 권한이 없습니다. 다시 로그인해 주세요.`
      : "그림 생성에 실패했습니다. 다른 모델로 다시 시도합니다." };
    appendAiTurnLog({ event: "direct-failed", scope: owner.scope, turnId, code: error?.code || "DIRECT_UNKNOWN", status: error?.status ?? null, message: String(error?.message || error || "").slice(0, 300) });
  }
  const messages = [];
  if (imageDataUrl) messages.push({ method: "item/completed", params: { turnId, item: { type: "imageGeneration", status: "completed", imageDataUrl } } });
  messages.push({ method: "turn/completed", params: { turn } });
  appendAiTurnLog({ event: "turn-completed", scope: owner.scope, turnId, status: turn.status, ms: owner.startedAt ? Date.now() - owner.startedAt : null, purpose: "image", model: owner.model || null, attachments: attachmentCount });
  for (const message of messages) {
    send("codex:event", message, owner.scope);
    const observation = turnPerformance.observe(message);
    if (observation?.completed) {
      send("codex:event", { method: "5e/performance", params: observation.performance }, owner.scope);
      turnPerformance.delete(turnId);
    }
  }
  if (imageDataUrl) send("codex:event", { method: "5e/image-finalization", params: { turnId, state: "confirmed", status: "completed" } }, owner.scope);
}
// 11-10: 그림 읽기(라벨 읽기 등) 전용 호출. 에이전트를 거치지 않는다.
handleTrustedIpc("codex:read-image-text", (_event, payload = {}) => {
  const { model, text, attachments = [] } = payload && typeof payload === "object" ? payload : {};
  if (typeof text !== "string" || text.length > 1_000_000) throw new Error("잘못된 읽기 요청입니다.");
  if (!Array.isArray(attachments) || attachments.length > 16) throw new Error("참고 이미지 수가 너무 많습니다.");
  for (const attachment of attachments) inlineImageBytes(attachment);
  return directImageClient.readText({
    model: modelForThisCodex(typeof model === "string" && model ? model : DIRECT_IMAGE_DEFAULT_MODEL, "read-image-text"),
    text,
    attachments,
  }).then(result => ({ text: result.text }));
});
const SMOKE_FIXTURE_IMAGE_PATH = path.join(__dirname, "..", "tests", "fixtures", "rights-clear-smoke.png");

function imageDataUrl({ extension: ext, bytes }) {
  const mime = ext === ".svg" ? "image/svg+xml"
    : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg"
      : ext === ".webp" ? "image/webp"
        : ext === ".gif" ? "image/gif"
          : ext === ".bmp" ? "image/bmp" : "image/png";
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

function readSmokeFixtureImageDataUrl() {
  return `data:image/png;base64,${fs.readFileSync(SMOKE_FIXTURE_IMAGE_PATH).toString("base64")}`;
}

function isValidSmokeFixtureRequest(event, payload, expectedWindow = win) {
  const expectedUrl = pathToFileURL(path.join(__dirname, "..", "index.html")).href;
  return isTrustedIpcSender(event, expectedWindow, expectedUrl) &&
    typeof payload?.clientScope === "string" && payload.clientScope.length <= 256;
}

function createSmokeFixtureTurn(payload, index, imageDataUrl) {
  const turnId = `smoke-fixture-${index}`;
  return {
    response: { turnId, renderThreadId: `smoke-render-${index}` },
    events: [
      { clientScope: payload.clientScope, method: "item/completed", params: { turnId, item: { type: "imageGeneration", imageDataUrl } } },
      { clientScope: payload.clientScope, method: "turn/completed", params: { turn: { id: turnId, status: "completed" } } },
    ],
  };
}

function shortcutModifiersForPlatform(platform) {
  return /mac/i.test(String(platform || "")) ? { metaKey: true } : { ctrlKey: true };
}

// PATHFIX(11-20): AI 쪽 IPC(codex:*, exampool:*)가 거절되면 그 사실을 ai-turns.log에 남긴다 — 예전에는 화면에만 영어 원문이
// 잠깐 보이고 기록에는 없는 실패가 많았다(모델 목록·계정·로그인·글 읽기).
function isLoggedIpcChannel(channel) { return ["codex:", "exampool:"].some(prefix => String(channel).startsWith(prefix)); }
function handleTrustedIpc(channel, handler) {
  const logged = isLoggedIpcChannel(channel);
  ipcMain.handle(channel, (event, ...args) => {
    assertTrustedSender(event);
    if (!logged) return handler(event, ...args);
    const startedAt = Date.now();
    const fail = error => {
      appendAiTurnLog({ event: "ipc-failed", channel, code: error?.code || null, message: String(error?.message || error).slice(0, 300), ms: Date.now() - startedAt });
      throw error;
    };
    try {
      const value = handler(event, ...args);
      return value && typeof value.then === "function" ? value.then(result => result, fail) : value;
    } catch (error) { return fail(error); }
  });
}

function assertTrustedSender(event) {
  const expectedUrl = pathToFileURL(path.join(__dirname, "..", "index.html")).href;
  if (!isTrustedIpcSender(event, win, expectedUrl)) {
    throw new Error("Untrusted IPC sender.");
  }
}

// 1.7.3 성능 점검(윈도우): 폴더 훑기를 메인에서 동기(readdirSync·statSync, 최대 5000개)로 해 OneDrive·네트워크 폴더면
// 몇 초 동안 모든 창이 멈췄다 — 비동기로.
async function collectLocalImages(root, limit = 5000) {
  const output = [];
  const pending = [path.resolve(root)];
  while (pending.length && output.length < limit) {
    const folder = pending.pop();
    let entries = [];
    try { entries = await fs.promises.readdir(folder, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const fullPath = path.join(folder, entry.name);
      if (entry.isDirectory()) pending.push(fullPath);
      else if (entry.isFile() && LOCAL_IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        let stat;
        try { stat = await fs.promises.stat(fullPath); } catch { continue; }
        output.push({
          path: fullPath,
          name: entry.name,
          relativePath: path.relative(root, fullPath),
          size: stat.size,
          modifiedAt: stat.mtimeMs,
        });
        if (output.length >= limit) break;
      }
    }
  }
  return output.sort((a, b) => a.relativePath.localeCompare(b.relativePath, "ko"));
}

function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timeout`)), ms); }),
  ]).finally(() => clearTimeout(timer));
}
function sendImageFinalization(turnId, state, extra = {}) {
  send("codex:event", { method: "5e/image-finalization", params: { turnId, state, ...extra } });
}
function releaseActiveTurn(completedTurnId) {
  const owner = turnOwners.get(completedTurnId);
  if (owner) {
    owner.done = true;
    if (workspaceRequests.get(owner.scope) === owner) workspaceRequests.delete(owner.scope);
  }
  cleanupAttachments(completedTurnId);
  autoFinalizingImageTurns.delete(completedTurnId);
}
function sendSyntheticPerformance(completedTurnId) {
  const performance = turnPerformance.snapshot(completedTurnId, Date.now());
  if (!performance) return;
  send("codex:event", { method: "5e/performance", params: performance });
  turnPerformance.delete(completedTurnId);
}
function terminateProcessTreeAndWait(child, timeoutMs = 4_000) {
  if (!child || child.exitCode != null) return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    let treeTerminationConfirmed = false;
    let childExited = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.removeListener("exit", onExit);
      resolve(value);
    };
    const maybeFinish = () => {
      if (treeTerminationConfirmed && childExited) finish(true);
    };
    const onExit = () => {
      childExited = true;
      maybeFinish();
    };
    const timer = setTimeout(() => finish(treeTerminationConfirmed && (childExited || child.exitCode != null)), timeoutMs);
    child.once("exit", onExit);
    if (process.platform === "win32") {
      const taskkill = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe");
      execFile(taskkill, ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true }, (error) => {
        treeTerminationConfirmed = !error || child.exitCode != null;
        childExited = childExited || child.exitCode != null;
        if (!treeTerminationConfirmed) finish(false); else maybeFinish();
      });
      return;
    }
    try {
      treeTerminationConfirmed = child.kill();
      if (!treeTerminationConfirmed && child.exitCode == null) finish(false);
      childExited = child.exitCode != null;
      maybeFinish();
    } catch {
      finish(false);
    }
  });
}
async function autoFinalizeImageTurn(renderThreadId, completedTurnId, acceptedInterrupt = null) {
  sendImageFinalization(completedTurnId, "interrupting");
  try {
    await withTimeout(
      acceptedInterrupt || rpc("turn/interrupt", { threadId: renderThreadId, turnId: completedTurnId }),
      RPC_CHECK_TIMEOUT_MS,
      "turn/interrupt",
    );
    if (!autoFinalizingImageTurns.has(completedTurnId)) return;
    sendImageFinalization(completedTurnId, "interruptAccepted");
  } catch (error) {
    if (!autoFinalizingImageTurns.has(completedTurnId)) return;
    sendImageFinalization(completedTurnId, "interruptFailed", { message: error.message });
  }

  const deadline = Date.now() + IMAGE_FINALIZE_TIMEOUT_MS;
  while (autoFinalizingImageTurns.has(completedTurnId) && turnOwners.get(completedTurnId)?.done === false && Date.now() < deadline) {
    try {
      const response = await withTimeout(
        rpc("thread/read", { threadId: renderThreadId, includeTurns: true }),
        RPC_CHECK_TIMEOUT_MS,
        "thread/read",
      );
      const status = readTurnTerminalStatus(response, completedTurnId);
      if (status) {
        releaseActiveTurn(completedTurnId);
        sendSyntheticPerformance(completedTurnId);
        sendImageFinalization(completedTurnId, "confirmed", { status });
        return;
      }
    } catch {}
    if (!autoFinalizingImageTurns.has(completedTurnId)) return;
    await delay(IMAGE_FINALIZE_POLL_MS);
  }
  if (!autoFinalizingImageTurns.has(completedTurnId) || turnOwners.get(completedTurnId)?.done !== false) return;

  // A missing turn/completed notification or a stuck interrupt must not leave the
  // editor locked forever. Terminate the local App Server and wait for its process
  // to exit before allowing another render, so remote image turns never overlap.
  sendImageFinalization(completedTurnId, "recovering");
  const child = server;
  let stopped = false;
  recoveryTerminatingTurnId = completedTurnId;
  try {
    stopped = await terminateProcessTreeAndWait(child);
  } finally {
    if (recoveryTerminatingTurnId === completedTurnId) recoveryTerminatingTurnId = null;
  }
  if (!stopped) {
    sendImageFinalization(completedTurnId, "recoveryFailed", { message: "App Server did not exit" });
    return;
  }
  releaseActiveTurn(completedTurnId);
  sendSyntheticPerformance(completedTurnId);
  sendImageFinalization(completedTurnId, "recovered", { status: "interrupted" });
}

// PATHFIX(11-20): 예전에는 PATH의 「codex」 이름만 불러 Finder 실행에서 ENOENT였다. 이제 절대 경로를 찾아 쓰고(못 찾으면
// spawn 전에 [CODEX_NOT_FOUND]), 자식에게 넓힌 PATH를 넘긴다. 찾은 결과는 사용자 데이터의 codex-path.json에도 남는다.
const codexBinary = createCodexResolver({
  settingsFile: () => path.join(app.getPath("userData"), "codex-path.json"),
  log: entry => appendAiTurnLog(entry),
  // F213: 작업 폴더와 두 번 눌러 연 .5e의 폴더에 놓인 codex는 받지 않는다(받은 자료에 끼워 넣은 codex.cmd — codex-binary.cjs).
  untrustedDirs: () => [process.cwd(), ...require("./project-open-file.cjs").projectPathsFromArgv(process.argv).map(file => path.dirname(file))],
});
function codexInvocation(args) { return codexBinary.invocation(args); }
// 11-22: Codex가 없으면 묻지 않고 공식 설치 명령으로 설치한다(로그인·AI 기능을 누를 때). 끝나면 다시 찾아 결과를 돌려준다.
const codexInstaller = require("./codex-install.cjs").createCodexInstaller({ log: entry => appendAiTurnLog(entry) });
// 실행 파일을 못 찾았거나(ENOENT) 실행이 안 되면 기억을 비우고 한 번 다시 찾는다(앱을 켠 채 설치한 경우).
async function runCodexOnce(args, options = {}) {
  for (let attempt = 0; ; attempt += 1) {
    const launch = await codexInvocation(args);
    // 1.7.3 밤샘 점검(윈도우): codex.cmd(npm 설치)는 cmd.exe → node → codex로 뜬다. execFile의 timeout·취소는 cmd.exe만 끝내
    // 로그인 대기 codex(localhost:1455)가 고아로 남았다 — 다시 로그인하면 포트가 막혀 헛돌았다. 윈도우에서는 시간 초과·취소를
    // 여기서 받아 taskkill /T로 프로세스 나무째 끝낸다(App Server 끝내기와 같은 방법).
    const ownKill = process.platform === "win32" && (options.timeout > 0 || options.signal);
    const { timeout: killAfterMs, signal: killSignalSource, ...execOptions } = options;
    const result = await new Promise(resolve => {
      let child = null, killedByUs = false, timer = null;
      const killTree = () => { if (killedByUs || !child) return; killedByUs = true; void terminateProcessTreeAndWait(child).catch(() => {}); };
      try {
        if (ownKill && killSignalSource?.aborted) { resolve({ error: Object.assign(new Error("The operation was aborted"), { name: "AbortError", code: "ABORT_ERR" }), stdout: "", stderr: "", launch }); return; }
        child = execFile(launch.file, launch.args, { windowsHide: true, ...launch.options, ...(ownKill ? execOptions : options) }, (error, stdout, stderr) => {
          clearTimeout(timer); killSignalSource?.removeEventListener?.("abort", killTree);
          if (error && killedByUs) error.killed = true;
          resolve({ error, stdout: String(stdout || ""), stderr: String(stderr || ""), launch });
        });
        if (ownKill) {
          if (killAfterMs > 0) timer = setTimeout(killTree, killAfterMs);
          killSignalSource?.addEventListener?.("abort", killTree, { once: true });
        }
      } catch (error) { clearTimeout(timer); resolve({ error, stdout: "", stderr: "", launch }); }
    });
    const missing = Boolean(result.error) && typeof result.error.code !== "number" && !result.error.killed
      && classifyCodexSpawnError(result.error, result.stderr).code === CODEX_ERROR_CODES.NOT_FOUND;
    if (missing && attempt === 0) { codexBinary.invalidate(); await codexBinary.resolve({ force: true }); continue; }
    return result;
  }
}
function send(event, payload, trustedScope, targetScopes) {
  if (!win || win.isDestroyed()) return;
  const expectedUrl = pathToFileURL(path.join(__dirname, "..", "index.html")).href;
  if (!isTrustedIpcSender({ sender: win.webContents, senderFrame: win.webContents.mainFrame }, win, expectedUrl)) return;
  if (event === "codex:event") {
    const owner = eventOwner(payload);
    const { clientScope: untrustedScope, ...message } = payload;
    const scope = trustedScope ?? owner?.scope;
    win.webContents.send(event, scope ? { ...message, clientScope: scope } : message);
    return;
  }
  win.webContents.send(event, payload);
  for (const scope of targetScopes || new Set([...workspaceRequests.keys(), ...workspaceConversations.keys()])) {
    if (scope) win.webContents.send(event, { ...payload, clientScope: scope });
  }
}
function rejectPending(error) { for (const p of pending.values()) p.reject(error); pending.clear(); }
function reportAttachmentSnapshot(owner, stage, paths) {
  if (!owner?.attachmentDiagnostics) return;
  send("codex:event", { method: "5e/attachment-diagnostics", params: {
    turnId: owner.turnId, stage, observedAt: Date.now(), attachments: snapshotAttachments(paths),
  } }, owner.scope);
}
function cleanupAttachments(id) {
  const paths = turnAttachmentPaths.get(id) || [];
  const owner = turnOwners.get(id);
  reportAttachmentSnapshot(owner, "before-cleanup", paths);
  void Promise.all(paths.map(file => fs.promises.unlink(file).catch(() => {})))
    .then(() => reportAttachmentSnapshot(owner, "after-cleanup", paths));
  turnAttachmentPaths.delete(id);
}
function cleanupAllAttachments() {
  for (const id of turnAttachmentPaths.keys()) cleanupAttachments(id);
}
function attachGeneratedImageData(msg) {
  const item = msg?.params?.item;
  if (item?.type !== "imageGeneration" || !item.savedPath) return;
  try {
    const ext = path.extname(item.savedPath).toLowerCase();
    const mime = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" }[ext];
    const stat = fs.statSync(item.savedPath);
    if (!mime || stat.size > 20_000_000) return;
    item.imageDataUrl = `data:${mime};base64,${fs.readFileSync(item.savedPath).toString("base64")}`;
  } catch {}
}

function handleServerProcessTermination(child, {
  state,
  error = null,
  code = null,
  signal = null,
} = {}) {
  if (server !== child) return;
  appendAiTurnLog({ event: "codex-stopped", state, code, signal, message: error ? String(error.message || error).slice(0, 300) : null });
  const affectedScopes = new Set([...workspaceRequests.keys(), ...workspaceConversations.keys()]);
  let failure;
  for (const owner of [...workspaceRequests.values()]) {
    failure = createProcessFailureFinalization({ activeTurnId: owner.turnId, recoveryTerminatingTurnId, error, code, signal });
    if (failure) {
      sendImageFinalization(failure.turnId, failure.state, { status: failure.status, message: failure.message });
      sendSyntheticPerformance(failure.turnId);
    }
    if (owner.turnId) releaseActiveTurn(owner.turnId);
    owner.done = true;
  }
  workspaceRequests.clear();
  workspaceConversations.clear();
  earlyTurnEvents = [];
  server = null;
  initialized = false;
  initializingPromise = null;
  turnPerformance.clear();
  autoFinalizingImageTurns.clear();
  cleanupAllAttachments();
  // PATHFIX: 실행 실패(ENOENT 등)·비정상 종료는 코드 붙은 오류로(화면이 한국어 안내로 바꾼다). 멈춤 요청·시간 초과 오류는 그대로.
  const stderrTail = serverStderrTail.get(child) || "";
  serverStderrTail.delete(child);
  let terminalError;
  if (error instanceof Error) terminalError = state === "missing" || error.code === "ENOENT" ? classifyCodexSpawnError(error, stderrTail) : error;
  else if (code !== 0 && code != null) {
    const notFound = classifyCodexSpawnError(new Error(""), stderrTail);
    terminalError = notFound.code === CODEX_ERROR_CODES.NOT_FOUND ? notFound
      : codexError(CODEX_ERROR_CODES.EXITED, `AI 연결 프로그램(Codex App Server)이 멈췄습니다(종료 코드 ${code}).${stderrTail ? ` ${stderrTail.slice(-200)}` : ""}`);
  } else terminalError = new Error(failure?.message || `Codex App Server exited (${code ?? signal ?? "unknown"})`);
  if (terminalError.code === CODEX_ERROR_CODES.NOT_FOUND) codexBinary.invalidate();
  appendAiTurnLog({ event: "codex-stopped-detail", code: terminalError.code || null, exitCode: code, signal, message: String(terminalError.message).slice(0, 300), stderr: stderrTail ? stderrTail.slice(-300) : null });
  rejectPending(terminalError);
  send("codex:state", state === "missing" || terminalError.code === CODEX_ERROR_CODES.NOT_FOUND
    ? { state: "missing", code: terminalError.code || null, message: terminalError.message }
    : { state: "stopped", code, signal, errorCode: terminalError.code || null }, undefined, affectedScopes);
}

function processTurnEvent(msg) {
  if (msg.params?.turnId != null && msg.params?.turn?.id != null && msg.params.turnId !== msg.params.turn.id) return;
  if (msg.method === "account/rateLimits/updated") {
    send("codex:event", msg);
    for (const scope of new Set([...workspaceRequests.keys(), ...workspaceConversations.keys()])) {
      if (scope) send("codex:event", msg, scope);
    }
    return;
  }
  const owner = eventOwner(msg);
  const eventTurnId = eventTurnIdOf(msg);
  if (!owner || owner.done || !eventTurnId || owner.turnId !== eventTurnId) return;
  if (msg.params?.threadId && owner.threadId !== msg.params.threadId) return;
  const performanceObservation = turnPerformance.observe(msg);
  attachGeneratedImageData(msg);
  send("codex:event", msg);
  if (shouldAutoFinalizeImageTurn({ message: msg, observation: performanceObservation,
    activeTurnId: owner.turnId, alreadyFinalizing: autoFinalizingImageTurns.has(eventTurnId) })) {
    autoFinalizingImageTurns.add(eventTurnId);
    void autoFinalizeImageTurn(owner.threadId, eventTurnId);
  }
  if (performanceObservation?.completed) {
    send("codex:event", { method: "5e/performance", params: performanceObservation.performance });
    turnPerformance.delete(performanceObservation.performance.turnId);
  }
  if (msg.method === "error") appendAiTurnLog({ event: "turn-error", scope: owner.scope, turnId: owner.turnId, message: String(msg.params?.error?.message || "").slice(0, 300) });
  if (msg.method === "turn/completed" && msg.params?.turn?.id) {
    const turn = msg.params.turn;
    appendAiTurnLog({ event: "turn-completed", scope: owner.scope, turnId: owner.turnId, status: turn.status || null,
      error: turn.error ? String(turn.error.message || turn.error).slice(0, 300) : null, ms: owner.startedAt ? Date.now() - owner.startedAt : null });
    releaseActiveTurn(owner.turnId);
  }
}

// PATHFIX(11-20): 예전 startServer는 spawn 오류가 비동기라 늘 {ok:true}(「준비됨」)를 돌려줬다. 이제 codex 경로를 찾고,
// 실제로 떴는지(spawn) 실패했는지(error)를 기다려 정직하게 돌려준다. 못 찾음·ENOENT는 한 번 다시 찾는다.
const serverStderrTail = new WeakMap();
let serverStarting = null;
function spawnServer(launch) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(launch.file, launch.args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, ...launch.options });
    } catch (error) {
      resolve({ ok: false, state: "missing", error });
      return;
    }
    server = child;
    const rl = createInterface({ input: child.stdout });
    rl.on("line", (line) => {
      if (server !== child) return;
      let msg; try { msg = JSON.parse(line); } catch { return; }
      if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
      if (msg.id != null && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message || "Codex request failed")); else p.resolve(msg.result);
        return;
      }
      if (typeof msg.method !== "string") return;
      const owner = eventOwner(msg);
      if (owner && !owner.turnId) {
        if (earlyTurnEvents.length < 1024) earlyTurnEvents.push(msg);
        return;
      }
      if (!owner && eventTurnIdOf(msg) && [...workspaceRequests.values()].some(request => !request.turnId)) {
        if (earlyTurnEvents.length < 1024) earlyTurnEvents.push(msg);
        return;
      }
      processTurnEvent(msg);
    });
    child.stdin.on("error", error => { handleServerProcessTermination(child, { state: "stopped", error }); void terminateProcessTreeAndWait(child).catch(() => {}); });
    child.stderr.on("data", (b) => {
      // 1.7.3 보안 점검: Codex stderr를 가리지 않고 화면·기록으로 보냈다 — 토큰·긴 값·base64를 가린 뒤 보낸다.
      const text = redactSecrets(String(b), [], 4000) || "";
      serverStderrTail.set(child, ((serverStderrTail.get(child) || "") + text).slice(-2000));
      send("codex:log", { level: "error", message: text.trim() });
    });
    let settled = false;
    child.once("spawn", () => {
      if (settled) return; settled = true;
      appendAiTurnLog({ event: "codex-started", pid: child.pid, path: launch.resolved?.path || null, via: launch.resolved?.via || null });
      send("codex:state", { state: "running" });
      resolve({ ok: true, state: "running" });
    });
    child.on("error", (error) => {
      handleServerProcessTermination(child, { state: "missing", error });
      if (settled) return; settled = true;
      resolve({ ok: false, state: "missing", error });
    });
    child.on("exit", (code, signal) => handleServerProcessTermination(child, { state: "stopped", code, signal }));
  });
}
function startServer() {
  if (server) return Promise.resolve({ ok: true, state: "running" });
  if (serverStarting) return serverStarting;
  serverStarting = (async () => {
    for (let attempt = 0; ; attempt += 1) {
      let launch;
      try { const offs = await require("./harness-agent.cjs").mcpOffArgs(codexInvocation).catch(() => []); launch = await codexInvocation([...offs, "app-server", "--stdio"]); } // 12-01: 사용자 MCP는 끈다(대화마다 node_repl이 남아 프로세스 한도·느린 시작)
      catch (error) {
        appendAiTurnLog({ event: "codex-start-failed", code: error.code || null, message: String(error.message || error).slice(0, 300) });
        send("codex:state", { state: "missing", code: error.code || null, message: error.message });
        return { ok: false, state: "missing", code: error.code || CODEX_ERROR_CODES.NOT_FOUND, message: error.message };
      }
      const result = await spawnServer(launch);
      if (result.ok) return result;
      const coded = classifyCodexSpawnError(result.error);
      appendAiTurnLog({ event: "codex-start-failed", code: coded.code, attempt: attempt + 1, path: launch.resolved?.path || null, message: String(result.error?.message || result.error).slice(0, 300) });
      if (coded.code === CODEX_ERROR_CODES.NOT_FOUND && attempt === 0) { codexBinary.invalidate(); await codexBinary.resolve({ force: true }); continue; }
      return { ok: false, state: "missing", code: coded.code, message: coded.message };
    }
  })().finally(() => { serverStarting = null; });
  return serverStarting;
}
// 시작에 실패하면 코드 붙은 오류로 던진다(models·account·send가 쓰는 곳).
async function requireServer() {
  const result = await startServer();
  if (!result.ok) throw codexError(result.code || CODEX_ERROR_CODES.NOT_FOUND, String(result.message || "").replace(/^\[[A-Z_]+\]\s*/, "") || "Codex 프로그램을 실행하지 못했습니다.");
  await ensureInitialized();
}
function stopServer() {
  const child = server;
  if (child) {
    handleServerProcessTermination(child, { state: "stopped", error: new Error("Codex App Server stopped") });
    // PATHFIX: 윈도우에서 cmd를 거쳐 띄운 codex는 child.kill()로 cmd만 죽고 codex가 남았다 — 트리째 끝낸다.
    void terminateProcessTreeAndWait(child).catch(() => false);
  }
  return { ok: true, state: "stopped" };
}
function rpc(method, params) {
  if (!server) throw new Error("Codex App Server가 실행되지 않았습니다.");
  const child = server;
  const id = ++rpcId;
  return new Promise((resolve, reject) => {
    const timeoutMs = method === "turn/start" ? 120_000 : method === "turn/interrupt" ? 10_000 : 30_000;
    const timer = setTimeout(() => {
      const error = new Error(`${method} timeout`);
      error.code = "RPC_TIMEOUT";
      appendAiTurnLog({ event: "rpc-timeout", method });
      // Optional metadata does not own any turn. Recovery reads and mutations
      // retain the fatal deadline because their remote state may be uncertain.
      if (["model/list", "account/read", "account/rateLimits/read", "account/usage/read"].includes(method)) {
        const request = pending.get(id);
        pending.delete(id);
        request?.reject(error);
        return;
      }
      handleServerProcessTermination(child, { state: "stopped", error });
      // 윈도우에서 codex.cmd로 뜬 서버는 child.kill()이 cmd.exe만 끝내 app-server가 고아로 남았다 — 나무째 끝낸다(1.7.3 점검).
      void terminateProcessTreeAndWait(child).catch(() => {});
    }, timeoutMs);
    pending.set(id, {
      resolve: value => { clearTimeout(timer); resolve(value); },
      reject: error => { clearTimeout(timer); reject(error); },
    });
    try { child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); }
    catch (error) { pending.get(id)?.reject(error); pending.delete(id); }
  });
}
function notify(method, params = {}) {
  if (!server) throw new Error("Codex App Server가 실행되지 않았습니다.");
  server.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
}
async function ensureInitialized() {
  if (initialized) return;
  if (!initializingPromise) {
    const child = server;
    const initialization = (async () => {
      await rpc("initialize", { clientInfo: { name: "5e-desktop", title: "5E", version: app.getVersion() }, capabilities: { experimentalApi: true } });
      if (server !== child) throw new Error("Codex App Server stopped during initialization");
      notify("initialized");
      initialized = true;
    })();
    initializingPromise = initialization;
    initialization.finally(() => { if (initializingPromise === initialization) initializingPromise = null; }).catch(() => {});
  }
  await initializingPromise;
}
// PATHFIX(11-20): 예전에는 ENOENT도 「로그인 안 됨」(loggedIn:false)이 되어 로그인된 사용자를 로그인 화면으로 보냈다.
// 이제 설치 안 됨(installed:false, loggedIn:null, code)과 로그인 안 됨(installed:true, loggedIn:false)을 나눈다.
async function loginStatus() {
  let result;
  try { result = await runCodexOnce(["login", "status"], { timeout: 15_000 }); }
  catch (error) {
    appendAiTurnLog({ event: "codex-status", installed: false, code: error.code || CODEX_ERROR_CODES.NOT_FOUND, message: String(error.message || error).slice(0, 200) });
    return { installed: false, loggedIn: null, code: error.code || CODEX_ERROR_CODES.NOT_FOUND, message: error.message, output: "" };
  }
  const output = String(result.stdout || result.stderr).trim();
  if (result.error && typeof result.error.code !== "number") {
    const coded = classifyCodexSpawnError(result.error, result.stderr);
    appendAiTurnLog({ event: "codex-status", installed: coded.code !== CODEX_ERROR_CODES.NOT_FOUND, code: coded.code, path: result.launch?.resolved?.path || null, message: String(result.error.message || result.error).slice(0, 200) });
    if (coded.code === CODEX_ERROR_CODES.NOT_FOUND) return { installed: false, loggedIn: null, code: coded.code, message: coded.message, output };
    return { installed: true, loggedIn: null, code: coded.code, message: coded.message, output };
  }
  const loggedIn = !result.error;
  if (!loggedIn) appendAiTurnLog({ event: "codex-status", installed: true, loggedIn: false, exitCode: result.error.code, output: output.slice(0, 200) });
  return { installed: true, loggedIn, ...(loggedIn ? {} : { code: CODEX_ERROR_CODES.NOT_LOGGED_IN }), path: result.launch?.resolved?.path || null, output };
}
// PATHFIX(11-20): 「ChatGPT 로그인」 단추 — 예전에는 결과를 보지 않고 늘 {ok:true}였다(실행이 안 돼도 120초 헛기다림).
// 이제 `codex login`이 끝날 때까지 기다려 실제 결과를 돌려준다. 이미 진행 중이면 같은 결과를 기다린다.
let loginRun = null, loginAbort = null;
const LOGIN_TIMEOUT_MS = 10 * 60_000;
function runLogin() {
  if (loginRun) return loginRun;
  loginAbort = new AbortController();
  const abort = loginAbort;
  loginRun = (async () => {
    appendAiTurnLog({ event: "codex-login-start" });
    let result;
    try { result = await runCodexOnce(["login"], { timeout: LOGIN_TIMEOUT_MS, killSignal: "SIGTERM", signal: abort.signal }); }
    catch (error) {
      appendAiTurnLog({ event: "codex-login-failed", code: error.code || CODEX_ERROR_CODES.NOT_FOUND, message: String(error.message || error).slice(0, 300) });
      return { ok: false, code: error.code || CODEX_ERROR_CODES.NOT_FOUND, message: error.message };
    }
    if (!result.error) {
      appendAiTurnLog({ event: "codex-login-done", ok: true });
      return { ok: true };
    }
    // 11-21: 연결 카드의 「취소」·「브라우저 창 다시 열기」는 기다리던 codex login을 끝낸다.
    if (abort.signal.aborted) { appendAiTurnLog({ event: "codex-login-cancelled" }); return { ok: false, cancelled: true, code: "CODEX_LOGIN_CANCELLED", message: "로그인을 취소했습니다." }; }
    let coded;
    if (result.error.killed) coded = codexError(CODEX_ERROR_CODES.LOGIN_TIMEOUT, "로그인을 10분 안에 마치지 못했습니다.");
    else if (typeof result.error.code !== "number") coded = classifyCodexSpawnError(result.error, result.stderr);
    else coded = codexError(CODEX_ERROR_CODES.LOGIN_FAILED, `로그인을 마치지 못했습니다(종료 코드 ${result.error.code}).`);
    const detail = String(result.stderr || result.stdout || "").trim().slice(-300);
    appendAiTurnLog({ event: "codex-login-failed", code: coded.code, exitCode: typeof result.error.code === "number" ? result.error.code : null, message: String(result.error.message || "").slice(0, 200), detail });
    return { ok: false, code: coded.code, message: coded.message, detail };
  })().finally(() => { loginRun = null; if (loginAbort === abort) loginAbort = null; });
  return loginRun;
}
async function cancelLogin() {
  const running = loginRun;
  if (!running || !loginAbort) return { ok: true, running: false };
  loginAbort.abort();
  await running.catch(() => null);
  return { ok: true, running: true };
}
// 11-21: 연결 카드의 「로그아웃」 — 이 컴퓨터의 Codex 로그인을 푼다(다른 Codex 프로그램도 같이 풀린다, 화면에서 한 번 확인).
// 떠 있던 App Server는 옛 계정 상태를 들고 있으므로 끝내고, 다음 요청 때 새로 띄운다.
async function runLogout() {
  await cancelLogin();
  let result;
  try { result = await runCodexOnce(["logout"], { timeout: 30_000 }); }
  catch (error) { return { ok: false, code: error.code || CODEX_ERROR_CODES.NOT_FOUND, message: error.message }; }
  appendAiTurnLog({ event: "codex-logout", ok: !result.error, exitCode: typeof result.error?.code === "number" ? result.error.code : null });
  if (result.error && typeof result.error.code !== "number") { const coded = classifyCodexSpawnError(result.error, result.stderr); return { ok: false, code: coded.code, message: coded.message }; }
  stopServer();
  const after = await loginStatus();
  return { ok: after.loggedIn === false, login: after };
}
async function listModels() {
  await requireServer();
  const result = await rpc("model/list", { limit: 100, includeHidden: false });
  codexModelIds = catalogIds(result);
  return result;
}
async function accountOverview() {
  await requireServer();
  const [accountResult, limitsResult, usageResult] = await Promise.allSettled([
    rpc("account/read", { refreshToken: false }),
    rpc("account/rateLimits/read"),
    rpc("account/usage/read"),
  ]);
  for (const result of [accountResult, limitsResult, usageResult]) {
    if (result.status === "rejected" && result.reason.code === "RPC_TIMEOUT") throw result.reason;
  }
  return {
    account: accountResult.status === "fulfilled" ? accountResult.value : null,
    limits: limitsResult.status === "fulfilled" ? limitsResult.value : null,
    usage: usageResult.status === "fulfilled" ? usageResult.value : null,
  };
}
async function safeAttachment(data, name) {
  if (typeof data !== "string" || !data.startsWith("data:image/")) throw new Error("이미지 첨부 형식이 올바르지 않습니다.");
  if (data.length > 11_000_000) throw new Error("이미지는 8MB 이하만 첨부할 수 있습니다.");
  const match = data.match(/^data:(image\/[\w.+-]+);base64,(.+)$/); if (!match) throw new Error("이미지 데이터를 읽을 수 없습니다.");
  const dir = path.join(app.getPath("temp"), "5e-codex"); await fs.promises.mkdir(dir, { recursive: true });
  const ext = match[1].split("/")[1].replace(/[^a-z0-9]/gi, "") || "png";
  const file = path.join(dir, `${Date.now()}-${Math.random().toString(16).slice(2)}.${ext}`);
  const buffer = Buffer.from(match[2], "base64");
  await fs.promises.writeFile(file, buffer);
  return { file, bytes: buffer.length, name: name || path.basename(file) };
}
// 11-09: AI 요청 기록(실패 원인 확인용). 설치판 기록 폴더의 ai-turns.log, 5MB가 넘으면 .1로 넘긴다.
// 1.7.3 성능 점검: 줄마다 mkdirSync·statSync·appendFileSync를 메인에서 동기로 했다(AI 요청 하나에 여러 번) — 윈도우 백신이
// 파일을 검사하는 동안 모든 창이 멈췄다. 줄을 모아 비동기로 차례대로 쓴다(앱이 끝날 때 남은 줄은 동기로).
let aiLogQueue = [], aiLogWriting = null, aiLogDirReady = false;
function aiLogFile() { return path.join(app.getPath("logs"), "ai-turns.log"); }
async function flushAiTurnLog() {
  while (aiLogQueue.length) {
    const lines = aiLogQueue.join(""); aiLogQueue = [];
    try {
      const file = aiLogFile();
      if (!aiLogDirReady) { await fs.promises.mkdir(path.dirname(file), { recursive: true }); aiLogDirReady = true; }
      try { if ((await fs.promises.stat(file)).size > 5e6) await fs.promises.rename(file, file + ".1"); } catch {}
      await fs.promises.appendFile(file, lines);
    } catch {}
  }
}
function appendAiTurnLog(entry) {
  try {
    aiLogQueue.push(JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
    if (!aiLogWriting) aiLogWriting = flushAiTurnLog().finally(() => { aiLogWriting = null; if (aiLogQueue.length) appendAiTurnLog.flushLater?.(); });
  } catch {}
}
appendAiTurnLog.flushLater = () => { if (!aiLogWriting) aiLogWriting = flushAiTurnLog().finally(() => { aiLogWriting = null; }); };
process.on("exit", () => { if (!aiLogQueue.length) return; try { const file = aiLogFile(); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.appendFileSync(file, aiLogQueue.join("")); } catch {} });
// 11-09 시험 스위치(밤샘 지시 「일부러 끊기」 실패 시험용): FIVEE_AI_FAULT=error-odd로 켠 경우에만 홀수 번째 AI 요청을 일부러 실패시킨다.
// 평소(환경 변수 없음)에는 아무 일도 하지 않는다.
let injectedFaultCount = 0;
function injectedSendFault() {
  if (process.env.FIVEE_AI_FAULT !== "error-odd") return null;
  injectedFaultCount += 1;
  return injectedFaultCount % 2 === 1 ? new Error("시험용: 일부러 끊은 AI 요청") : null;
}
// 1.7.3 밤샘 점검(보안): codex:send만 받는 값의 크기·모양을 보지 않았다(read-image-text는 상한이 있음).
// 넉넉한 상한(글 4M자·첨부 64개)과 모델·추론·속도 이름의 모양만 본다 — 렌더러 버그·장악 때 메모리·임시 파일 폭주를 막는다.
const SEND_TEXT_MAX = 4_000_000, SEND_ATTACHMENTS_MAX = 64, SEND_NAME_RE = /^[A-Za-z0-9._:\/-]{1,120}$/;
function validateSendPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new TypeError("AI 요청 형식이 올바르지 않습니다.");
  if (payload.text != null && (typeof payload.text !== "string" || payload.text.length > SEND_TEXT_MAX)) throw new TypeError("AI에 보낼 글이 너무 깁니다.");
  if (payload.attachments != null && (!Array.isArray(payload.attachments) || payload.attachments.length > SEND_ATTACHMENTS_MAX)) throw new TypeError(`AI에 보낼 그림은 ${SEND_ATTACHMENTS_MAX}장까지입니다.`);
  for (const key of ["model", "effort", "serviceTier"]) {
    const value = payload[key];
    if (value != null && value !== "" && (typeof value !== "string" || !SEND_NAME_RE.test(value))) throw new TypeError(`AI 요청의 ${key} 값이 올바르지 않습니다.`);
  }
  return payload;
}
async function sendTurn(payload = {}) {
  validateSendPayload(payload);
  const scope = workspaceScope(payload);
  const fault = injectedSendFault();
  if (fault) { appendAiTurnLog({ event: "injected-fault", scope }); throw fault; }
  const owner = await acquireRequest(workspaceRequests, scope, { release: releaseActiveTurn, log: appendAiTurnLog });
  try {
    if (owner.done || owner.cancelled) throw new Error("AI 작업이 취소되었습니다.");
    const result = await sendWorkspaceTurn(payload, owner);
    appendAiTurnLog({ event: "send", scope, turnId: owner.turnId || null, purpose: payload.purpose || null, model: owner.model || payload.model || null, effort: payload.effort || null,
      attachments: Array.isArray(payload.attachments) ? payload.attachments.length : 0 });
    return result;
  } catch (error) {
    appendAiTurnLog({ event: "send-failed", scope, message: String(error?.message || error).slice(0, 300) });
    if (workspaceRequests.get(scope) === owner) workspaceRequests.delete(scope);
    owner.done = true;
    throw error;
  }
}
// JSON schema is current-turn-only and never a capability/profile override.
function validatedSceneOutputSchema(value, purpose) {
  if (value === undefined) return undefined;
  if (purpose !== "scene" || !value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) throw new TypeError("outputSchema는 scene JSON 객체만 허용합니다.");
  let encoded, nodes = 0;
  const ancestors = new Set();
  const visit = (item, depth = 0) => {
    if (++nodes > 20000 || depth > 64 || item === undefined || typeof item === "function" || typeof item === "symbol" || typeof item === "bigint" || typeof item === "number" && !Number.isFinite(item)) throw new TypeError("JSON schema 값이 잘못되었습니다.");
    if (item && typeof item === "object") {
      if ((!Array.isArray(item) && Object.getPrototypeOf(item) !== Object.prototype) || ancestors.has(item)) throw new TypeError("JSON schema 객체가 잘못되었습니다.");
      ancestors.add(item);
      for (const child of Object.values(item)) visit(child, depth + 1);
      ancestors.delete(item);
    }
  };
  try { visit(value); encoded = JSON.stringify(value); }
  catch { throw new TypeError("outputSchema는 직렬화 가능한 JSON 객체여야 합니다."); }
  if (Buffer.byteLength(encoded, "utf8") > 200000) throw new TypeError("outputSchema 크기가 200KB를 초과합니다.");
  return JSON.parse(encoded);
}
// 5E가 만든 이어 쓰는 대화 ID(도구 없이 시작한 것) — 앱을 다시 켜도 이어 쓰도록 사용자 데이터 폴더에 적어 둔다(최근 500개).
let ownedChatThreadIds = null;
function ownedChatThreadsFile() { return path.join(app.getPath("userData"), "5e-chat-threads.json"); }
function ownedChatThreads() {
  if (ownedChatThreadIds) return ownedChatThreadIds;
  try { const list = JSON.parse(fs.readFileSync(ownedChatThreadsFile(), "utf8")); ownedChatThreadIds = new Set(Array.isArray(list) ? list.filter(id => typeof id === "string" && id.length < 200).slice(-500) : []); }
  catch { ownedChatThreadIds = new Set(); }
  return ownedChatThreadIds;
}
function rememberChatThread(id) {
  const owned = ownedChatThreads(); owned.delete(id); owned.add(id);
  const list = [...owned].slice(-500); ownedChatThreadIds = new Set(list);
  void fs.promises.writeFile(ownedChatThreadsFile(), JSON.stringify(list)).catch(() => {});
}
async function sendWorkspaceTurn(payload, owner) {
  let threadId = workspaceConversations.get(owner.scope) || null;
  const turnId = owner.turnId;
  const {
    text,
    attachments = [],
    conversationId,
    resetConversation = false,
    model: requestedModel = null,
    effort = null,
    serviceTier = null,
  } = payload;
  if (turnId) throw new Error("이전 AI 작업을 종료하고 있습니다. 잠시 후 다시 시도해 주세요.");
  const model = modelForThisCodex(requestedModel, owner.scope);
  owner.model = model;
  if (model !== requestedModel) payload = { ...payload, model };
  const startedAt = Date.now();
  owner.startedAt = startedAt;
  const plan = resolveTurnPlan({ ...payload, conversationId, resetConversation });
  owner.attachmentDiagnostics = plan.purpose === "image" && payload.attachmentDiagnostics === true;
  // 11-10: 그림 요청은 먼저 직접 호출로 보낸다. 입력·로그인 확인이 실패하면(동기) 아래 에이전트 경로가 이어 받는다.
  if (plan.purpose === "image" && plan.ephemeralRender && !owner.cancelled) {
    const direct = startDirectImageTurn(payload, owner, startedAt);
    if (direct) return direct;
  }
  const outputSchema = validatedSceneOutputSchema(payload.outputSchema, plan.purpose);
  await requireServer();
  if (plan.resetChatThread) threadId = null;

  let requestThreadId = null;
  // 독립 풀이와 도판 검수는 매번 입력 전체를 받는다. 이전 답을 이어 쓰거나 사용자 대화 목록에 저장하지 않는다.
  const oneShot = plan.purpose === 'chat' && /^harness:(solve|figure-check):/.test(owner.scope);
  if (oneShot) {
    const started = await rpc("thread/start", buildChatThreadStartParams({model, serviceTier, cwd:app.getPath("userData"), ephemeral:true}));
    requestThreadId = started?.thread?.id || null;
  } else if (plan.ephemeralRender) {
    const started = await rpc("thread/start", buildEphemeralThreadStartParams({
      purpose: plan.purpose,
      model,
      serviceTier,
      cwd: app.getPath("userData"),
    }));
    requestThreadId = started?.thread?.id || null;
  } else {
    // 1.7.3 보안 점검: 렌더러가 준 아무 대화 ID나 이어 썼다(같은 컴퓨터의 다른 Codex 작업 대화도). 5E가 도구 없이 만든 대화만 잇는다.
    // 이 목록 밖(이 수정 전에 만든 대화 포함)은 새 대화로 시작한다.
    if (plan.resumeConversationId && plan.resumeConversationId !== threadId && !ownedChatThreads().has(plan.resumeConversationId)) {
      threadId = null; // 알 수 없는 대화 요청을 기존 대화에 이어 보내지 않는다.
      appendAiTurnLog({ event: "resume-skipped", reason: "not-owned" });
    } else if (plan.resumeConversationId && plan.resumeConversationId !== threadId) {
      try {
        const resumed = await rpc("thread/resume", { threadId: plan.resumeConversationId, approvalPolicy: "never", sandbox: "read-only" });
        threadId = resumed?.thread?.id || plan.resumeConversationId;
      } catch { threadId = null; }
    }
    if (!threadId) {
      const started = await rpc("thread/start", buildChatThreadStartParams({ model, serviceTier, cwd: app.getPath("userData") }));
      threadId = started?.thread?.id || null;
      if (threadId) rememberChatThread(threadId);
    }
    requestThreadId = threadId;
  }
  if (!requestThreadId) throw new Error("Codex 대화를 시작하지 못했습니다.");
  if (owner.done || owner.cancelled) throw new Error("AI 작업이 취소되었습니다.");
  if ([...workspaceConversations].some(([scope, id]) => scope !== owner.scope && id === requestThreadId) || [...workspaceRequests.values()].some(other => other !== owner && other.threadId === requestThreadId)) throw new Error("Conversation is active in another workspace");
  owner.threadId = requestThreadId;
  if (!oneShot && !plan.ephemeralRender) workspaceConversations.set(owner.scope, requestThreadId);

  const safeAttachments = Array.isArray(attachments) ? attachments : [];
  let preparedAttachments = [];
  let paths = [];
  let input;
  if (plan.purpose === "image") {
    // 11-10: 그림 요청의 참고 이미지는 파일 경로 대신 데이터 주소로 보낸다(에이전트가 잘못 쓸 경로가 없게 한다).
    preparedAttachments = safeAttachments.map((attachment) => ({ file: null, bytes: inlineImageBytes(attachment.data), name: attachment.name || null }));
    input = [{ type: "text", text }].concat(safeAttachments.map((attachment) => ({ type: "image", url: attachment.data })));
  } else {
    const preparedResults = await Promise.allSettled(safeAttachments.map((attachment) => safeAttachment(attachment.data, attachment.name)));
    const failedAttachment = preparedResults.find((result) => result.status === "rejected");
    if (failedAttachment) {
      await Promise.all(preparedResults
        .filter((result) => result.status === "fulfilled")
        .map((result) => fs.promises.unlink(result.value.file).catch(() => {})));
      throw failedAttachment.reason;
    }
    preparedAttachments = preparedResults.map((result) => result.value);
    paths = preparedAttachments.map((attachment) => attachment.file);
    input = [{ type: "text", text }].concat(paths.map((file) => ({ type: "localImage", path: file })));
  }
  const attachmentBytes = preparedAttachments.reduce((sum, attachment) => sum + attachment.bytes, 0);
  reportAttachmentSnapshot(owner, "before-turn-start", paths);
  let result;
  try {
    if (owner.done || owner.cancelled) throw new Error("AI 작업이 취소되었습니다.");
    // Exactly one backend turn is started. Any image retry must be an explicit agent/tool decision.
    result = await rpc("turn/start", { threadId: requestThreadId, input, model: model || null, effort: effort || null, serviceTier: serviceTier || null, ...(outputSchema !== undefined ? { outputSchema } : {}) });
  } catch (error) {
    await Promise.all(paths.map((file) => fs.promises.unlink(file).catch(() => {})));
    throw error;
  }
  const requestTurnId = result?.turn?.id || null;
  if (!requestTurnId) {
    await Promise.all(paths.map((file) => fs.promises.unlink(file).catch(() => {})));
    throw new Error("Codex 작업을 시작하지 못했습니다.");
  }
  if (owner.done) {
    await Promise.all(paths.map(file => fs.promises.unlink(file).catch(() => {})));
    throw new Error("AI 작업이 종료되었습니다.");
  }
  owner.turnId = requestTurnId;
  turnOwners.set(requestTurnId, owner);
  for (const [id, previous] of turnOwners) {
    if (turnOwners.size > 1024 && previous.done) turnOwners.delete(id);
  }
  if (requestTurnId && paths.length) turnAttachmentPaths.set(requestTurnId, paths);
  const performance = turnPerformance.register({
    turnId: requestTurnId,
    threadId: requestThreadId,
    purpose: plan.purpose,
    startedAt,
    prepareEndedAt: Date.now(),
    attachmentCount: preparedAttachments.length,
    attachmentBytes,
  });
  const buffered = earlyTurnEvents;
  earlyTurnEvents = [];
  for (const event of buffered) {
    if (eventOwner(event)?.turnId) processTurnEvent(event);
    else if ([...workspaceRequests.values()].some(request => !request.turnId)) earlyTurnEvents.push(event);
  }
  if (owner.cancelled && !owner.done) await interruptWorkspace({ clientScope: owner.scope });
  const preservedConversationId = plan.ephemeralRender
    ? (threadId || plan.preservedConversationId || null)
    : requestThreadId;
  return {
    threadId: oneShot || plan.ephemeralRender ? null : requestThreadId,
    conversationId: oneShot ? null : preservedConversationId,
    renderThreadId: plan.ephemeralRender ? requestThreadId : null,
    ephemeralRender: plan.ephemeralRender,
    purpose: plan.purpose,
    turnId: requestTurnId,
    result,
    performance,
  };
}

const START_WINDOW = { width: 960, height: 560 };
let startExpanded = true;
// 시작 창 → 작업 화면: 화면 가운데에서 1520×960(화면보다 크면 화면에 맞춤)으로 부드럽게 커진다.
function expandMainWindow(animate = true) {
  if (startExpanded || !win || win.isDestroyed()) return false;
  startExpanded = true;
  const { screen } = require("electron");
  const area = screen?.getDisplayMatching ? screen.getDisplayMatching(win.getBounds()).workArea : null;
  const width = area ? Math.min(1520, area.width) : 1520, height = area ? Math.min(960, area.height) : 960;
  const x = area ? Math.round(area.x + (area.width - width) / 2) : undefined, y = area ? Math.round(area.y + (area.height - height) / 2) : undefined;
  if (typeof win.setResizable === "function") win.setResizable(true);
  if (typeof win.setBounds === "function") win.setBounds(area ? { x, y, width, height } : { width, height }, animate && process.platform === "darwin");
  if (typeof win.setMinimumSize === "function") win.setMinimumSize(1100, 700);
  return true;
}

// 11-06: 시작 창이 다시 뜨면(새로 고침·처음 화면으로) 창을 시작 창 크기(960×560)로 되돌린다 — 작업 화면 크기 그대로 두면 시작 창이 과하게 크게 보였다.
function shrinkMainWindow(animate = true) {
  if (!startExpanded || !win || win.isDestroyed()) return false;
  if (typeof win.isFullScreen === "function" && win.isFullScreen()) return false;
  startExpanded = false;
  if (typeof win.isMaximized === "function" && win.isMaximized() && typeof win.unmaximize === "function") win.unmaximize();
  const { screen } = require("electron");
  const area = screen?.getDisplayMatching ? screen.getDisplayMatching(win.getBounds()).workArea : null;
  const { width, height } = START_WINDOW;
  const x = area ? Math.round(area.x + (area.width - width) / 2) : undefined, y = area ? Math.round(area.y + (area.height - height) / 2) : undefined;
  if (typeof win.setMinimumSize === "function") win.setMinimumSize(width, height);
  if (typeof win.setBounds === "function") win.setBounds(area ? { x, y, width, height } : { width, height }, animate && process.platform === "darwin");
  if (typeof win.setResizable === "function") win.setResizable(false);
  return true;
}

// 12-12: 맥 신호등 자리 — 커서가 창 맨 위에 닿으면 내려오는 32px 띠(desktop/preload.cjs #fivee-lights-bar)의 세로 가운데.
// x·y는 단추 왼쪽 위 모서리(맥 26 단추 지름 14pt) → 가운데 16 = 9 + 7.
const MAC_TRAFFIC_LIGHTS = { x: 12, y: 9 };
function createWindow() {
  if (win && !win.isDestroyed()) {
    win.show();
    return;
  }
  // 11-04: 따로 뜨던 작은 로딩 창(splash.html)은 쓰지 않는다 — 앱 창 안의 시작 창(js/start-screen.js)이 첫 장면을 맡는다.
  const platformWindowOptions = process.platform === "darwin"
    ? { titleBarStyle: "hiddenInset", trafficLightPosition: MAC_TRAFFIC_LIGHTS }
    : {
        titleBarStyle: "hidden",
        titleBarOverlay: { color: "#0e1512", symbolColor: "#9fb8b0", height: 30 },
      };
  // 11-04: 처음엔 시작 창 카드 크기(960×560)로만 열고, 시작 창에서 고르면 원래 크기로 부드럽게 커진다(window:start-expand).
  win = new BrowserWindow({
    width: START_WINDOW.width,
    height: START_WINDOW.height,
    resizable: false,
    center: true,
    show: false,
    backgroundColor: "#0e1512",
    icon: APP_ICON_PATH,
    ...platformWindowOptions,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true,
      // 검사 창이 다른 앱 뒤에 있어도 모달 닫기와 조판에 필요한 애니메이션 프레임을 계속 받는다.
      backgroundThrottling: process.env.FIVE_E_SMOKE_TEST !== "1",
    },
  });
  const currentWindow = win;
  for (const event of ["enter-full-screen", "leave-full-screen"]) {
    currentWindow.on(event, () => {
      if (!currentWindow.isDestroyed()) currentWindow.webContents.send("window:fullscreen-changed", currentWindow.isFullScreen());
    });
  }
  projectOpenFile.attachWindow(win);
  win.setMenu(null);
  win.setMenuBarVisibility(false);
  // 맥: 빨강·노랑·초록 단추는 평소 숨기고, 마우스가 맨 위 가장자리에 가면 얇은 줄과 함께 내려온다(11-04 사용자).
  if (process.platform === "darwin" && typeof win.setWindowButtonVisibility === "function") win.setWindowButtonVisibility(false);
  const revealMainWindow = () => {
    if (splash && !splash.isDestroyed()) splash.destroy();
    splash = null;
    if (win && !win.isDestroyed()) win.show();
  };
  win.once("ready-to-show", revealMainWindow);
  startExpanded = false;
  win.webContents.once("did-fail-load", revealMainWindow);
  win.on("closed", () => {
    win = null;
    if (examEdit && examWindow && !examWindow.isDestroyed()) examWindow.webContents.send('exam:result',{requestId:examEdit.requestId,error:'5E 작업 창을 닫았습니다. 그림을 다시 더블클릭해서 여세요.'});
    cancelExamEdit('5E 작업 창을 닫았습니다.');
    cancelExamAnnotations('5E 작업 창을 닫았습니다.');
  });
  // 1.7.3 안정성 점검: 주 창을 다시 읽거나 죽어도 그림 편집 연결(examEdit)이 남아 이후 그림 편집이 막혔다 — 같이 끊는다.
  win.webContents.on('did-start-navigation',(_event,_url,inPlace,isMainFrame)=>{if(isMainFrame && !inPlace){cancelExamAnnotations('5E 작업 창을 다시 열었습니다.');cancelExamEdit('5E 작업 창을 다시 열었습니다.');}});
  win.webContents.on('render-process-gone',()=>{cancelExamAnnotations('5E 작업 창의 연결이 끊겼습니다.');cancelExamEdit('5E 작업 창의 연결이 끊겼습니다.');});
  // 화면이 닫기를 막으면(저장 안 한 지우개·라벨 초안, 출제·조판 변경) Electron은 알림 없이 닫기를 취소한다.
  // 주 창에는 묻는 창이 없어, 작업을 지운 뒤에는 강제 종료밖에 없었다(M40). 시험지 창과 같이 묻는다.
  const mainLeave = {type:'question',buttons:['계속 편집','닫기'],defaultId:0,cancelId:0,
    title:'저장하지 않은 편집',message:'저장하지 않은 편집이 있습니다. 창을 닫을까요?'};
  const mainClose = guardWindowClose(win, mainLeave);
  win.webContents.on('will-prevent-unload', event => {
    if (mainClose.approved || confirmLeave(win, mainLeave) === 1) event.preventDefault();
  });
  const entryUrl = pathToFileURL(path.join(__dirname, "..", "index.html")).href;
  win.webContents.on("will-navigate", (event, url) => {
    if (String(url).split(/[?#]/, 1)[0] !== entryUrl) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    // 칸 분리(11-05, assets/exampool/sheet/pane-detach.js): 빈 창(about:blank)에 출제 칸을 옮겨 담는 창만 허용한다.
    if (String(url) === "about:blank" && /^five-e-pane-(left|center|adv|library)$/.test(String(frameName || ""))) {
      return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: "#0d1117", minWidth: 200, minHeight: 300, title: "5E" } };
    }
    if (/^https:\/\//i.test(String(url))) void shell.openExternal(url);
    return { action: "deny" };
  });
  // 칸 분리 자식 창(about:blank)은 내용만 옮겨 담는다 — 다른 주소로 이동하거나 새 창을 여는 길을 막는다(1.7.3 보안 점검).
  win.webContents.on("did-create-window", child => {
    child.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    child.webContents.on("will-navigate", event => event.preventDefault());
  });
  usage.attach(currentWindow);
  win.loadFile(path.join(__dirname, "..", "index.html"));
  if (process.env.FIVE_E_SMOKE_TEST === "1") {
    win.webContents.once("did-finish-load", async () => {
      try {
        const codexSendsBeforeSmoke = codexSendInvocationCount;
        const smokeFixtureImageDataUrl = readSmokeFixtureImageDataUrl();
        const smokeStateModuleUrl = resolveSmokeStateModuleUrl();
        const result = await win.webContents.executeJavaScript(`new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(async () => {
            const shortcutModifiersForPlatform = ${shortcutModifiersForPlatform.toString()};
            const waitFor = async (test, timeout = 4000) => {
              const started = Date.now();
              while (Date.now() - started < timeout) {
                if (test()) return true;
                await new Promise((done) => setTimeout(done, 50));
              }
              return false;
            };
            const settleLayout = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            const isActuallyVisible = (element) => {
              if (!element || element.hidden) return false;
              const style = getComputedStyle(element);
              const rect = element.getBoundingClientRect();
              return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) !== 0 &&
                rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 &&
                rect.left < innerWidth && rect.top < innerHeight;
            };
            const isCenteredWithin = (elementRect, containerRect, tolerance = 4) => !!elementRect && !!containerRect &&
              Math.abs(elementRect.left + elementRect.width / 2 - (containerRect.left + containerRect.width / 2)) < tolerance &&
              Math.abs(elementRect.top + elementRect.height / 2 - (containerRect.top + containerRect.height / 2)) < tolerance;
            const publicRasterIsVisible = async (activePanel) => {
              const conversionOptions = activePanel?.querySelector('.ai-conversion-options');
              if (conversionOptions?.hidden) {
                // 현재 변환 화면은 엔진 고르개 없이 그림형으로 실행한다. 아래에서 출력 그림도 확인한다.
                const runButton = activePanel.querySelector('[data-ai-send]');
                return isActuallyVisible(runButton) && !runButton.disabled && activePanel.querySelector('[data-ai-output-engine="raster"]')?.getAttribute("aria-pressed") === "true";
              }
              if (conversionOptions) conversionOptions.open = true;
              const rasterButton = activePanel?.querySelector('[data-ai-output-engine="raster"]');
              rasterButton?.scrollIntoView({ block: 'nearest' });
              await settleLayout();
              return isActuallyVisible(rasterButton);
            };
            const attachFixtureAndInspectRaster = async (activePanel, attachFixture) => {
              attachFixture();
              const referenceReady = await waitFor(() => activePanel.querySelectorAll('[data-ai-reference-id]').length === 1, 4000);
              return {
                referenceReady,
                rasterVisible: referenceReady && await publicRasterIsVisible(activePanel),
              };
            };
            const createAreaComment = async (activePanel, image) => {
              const stage = image?.closest('.ai-preview-stage');
              activePanel?.querySelector('[data-ai-comment-tool="area"]')?.click();
              await settleLayout();
              const rect = image?.getBoundingClientRect();
              if (!stage || !rect?.width || !rect.height) return { stage, ready: false };
              const down = { bubbles: true, pointerId: 91, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1,
                clientX: rect.left + rect.width * .25, clientY: rect.top + rect.height * .25 };
              image.dispatchEvent(new PointerEvent('pointerdown', down));
              stage.dispatchEvent(new PointerEvent('pointermove', { ...down, clientX: rect.left + rect.width * .65, clientY: rect.top + rect.height * .60 }));
              stage.dispatchEvent(new PointerEvent('pointerup', { ...down, buttons: 0,
                clientX: rect.left + rect.width * .65, clientY: rect.top + rect.height * .60 }));
              return { stage, ready: await waitFor(() => !!activePanel.querySelector('[data-ai-comment-row]'), 2000) };
            };
            const contractProbe = globalThis.__FIVE_E_SMOKE_CONTRACT_PROBE__;
            if (contractProbe) {
              const fixture = await attachFixtureAndInspectRaster(contractProbe.panel, contractProbe.attachFixture);
              const area = await createAreaComment(contractProbe.panel, contractProbe.image);
              resolve({
                aiUsesCentralModal: isCenteredWithin(
                  contractProbe.panel.querySelector('.modal-ai')?.getBoundingClientRect(),
                  contractProbe.panel.getBoundingClientRect(),
                ),
                aiPublicRasterVisible: fixture.rasterVisible,
                aiAreaCommentReady: area.ready,
                pointerTargets: contractProbe.pointerTargets,
              });
              return;
            }
            const startupDialogTitles = new Set(["작업 복구", "찾아 주셔서 고맙습니다"]);
            const dismissStartupDialogs = () => {
              for (const title of document.querySelectorAll(".modal-overlay .modal-title")) {
                if (!startupDialogTitles.has(title.textContent?.trim())) continue;
                title.closest(".modal-overlay")?.querySelector(".modal-btn")?.click();
              }
            };
            await waitFor(() => typeof window.fiveEHarnessOpenTool === "function", 8000);
            window.fiveEHarnessOpenTool?.("image");
            await settleLayout();
            dismissStartupDialogs();
            const button = document.getElementById("ai-image-install-open");
            const panel = document.getElementById("ai-image-panel");
            button?.click();
            let codexStatusReadable = false;
            let codexStatusError = "";
            let codexServerLifecycle = false;
            let modelCatalogReadable = false;
            let captureSourcesReadable = false;
            let captureSourcesError = "";
            try {
              const status = await window.fiveEDesktop.status();
              codexStatusReadable = typeof status?.login?.loggedIn === "boolean";
              const started = await window.fiveEDesktop.start();
              await new Promise((done) => setTimeout(done, 750));
              const running = await window.fiveEDesktop.status();
              const stopped = await window.fiveEDesktop.stop();
              codexServerLifecycle = started?.ok === true && running?.server === true && stopped?.ok === true;
              const catalog = await window.fiveEDesktop.models();
              modelCatalogReadable = Array.isArray(catalog?.data) && catalog.data.length > 0;
              try {
                const captureSources = await window.fiveEDesktop.captureSources();
                captureSourcesReadable = Array.isArray(captureSources) && captureSources.length > 0 &&
                  /^data:image\\//.test(captureSources[0]?.data || "");
              } catch (error) { captureSourcesError = error?.message || String(error); }
              await window.fiveEDesktop.stop();
            } catch (error) { codexStatusError = error?.message || String(error); }
            const panelWasOpened = panel?.hidden === false;
            const aiUsesCentralModal = await waitFor(() => {
              const aiModalRect = panel?.querySelector(".modal-ai")?.getBoundingClientRect();
              const overlayRect = panel?.getBoundingClientRect();
              return panel?.classList.contains("modal-overlay") && isCenteredWithin(aiModalRect, overlayRect);
            }, 2000);
            const aiAutoConnectControlsSimplified = !panel?.querySelector("[data-ai-start]") &&
              !panel?.querySelector("[data-ai-stop]") && !!panel?.querySelector("[data-ai-login]");
            const aiProgressUiReady = !!panel?.querySelector("[data-ai-generating] .ai-e-loader") &&
              !!panel?.querySelector("[data-ai-e-count]") && !!panel?.querySelector("[data-ai-progress-title]") &&
              !!panel?.querySelector("[data-ai-progress-stage]");
            const resultRect = panel?.querySelector(".ai-results")?.getBoundingClientRect();
            const conversationRect = panel?.querySelector(".ai-conversation")?.getBoundingClientRect();
            const aiResultsPlacedLeft = !!resultRect && !!conversationRect && resultRect.left < conversationRect.left;
            const aiSourceEntrypointsReady = !!panel?.querySelector("[data-ai-source-file]") &&
              !!panel?.querySelector('[data-ai-source-action="library"]') &&
              !!panel?.querySelector('[data-ai-source-action="clipboard"]');
            panel?.querySelector('[data-ai-source-action="library"]')?.click();
            const aiLoadMenuReady = await waitFor(() => {
              const library = document.querySelector(".unified-library-overlay:not([hidden])");
              return !!library?.querySelector("[data-unilib-close]") &&
                !!document.querySelector("[data-unilib-query]");
            }, 4000);
            document.querySelector("[data-unilib-close]")?.click();
            const aiReturnsAfterLibraryClose = await waitFor(() =>
              panel?.hidden === false && !document.querySelector(".unified-library-overlay:not([hidden])"));
            let aiClipboardSourceReady = false;
            const cancelButton = panel?.querySelector("[data-ai-interrupt]");
            const aiCancelIsContextual = cancelButton?.textContent?.trim() === "작업 취소" && cancelButton.hidden;
            panel.hidden = true;
            dismissStartupDialogs();
            await waitFor(() => !Array.from(document.querySelectorAll(".modal-overlay .modal-title"))
                .some((title) => startupDialogTitles.has(title.textContent?.trim())), 2000);
            const stateModule = await import(${JSON.stringify(smokeStateModuleUrl)});
            // Pro의 묶음은 하나의 메뉴를 공유한다. 선택하면 닫히고 선택한 도구가 대표 단추에 남는다.
            const dock = id => document.querySelector('.dock-group[data-dock-group="' + id + '"]');
            const face = id => dock(id)?.querySelector('.dock-face');
            const menu = document.querySelector('.dock-menu');
            const openGroup = async id => {
              dock(id)?.querySelector('.dock-caret')?.click();
              await settleLayout();
              return face(id)?.getAttribute('aria-expanded') === 'true' && isActuallyVisible(menu);
            };
            const choose = async (id, index, tool) => {
              const opened = await openGroup(id);
              const item = menu?.querySelectorAll('.dock-mi')[index];
              const name = item?.querySelector('.dock-mi-t')?.textContent;
              const visible = opened && isActuallyVisible(item);
              if (visible) item.click();
              await settleLayout();
              const activated = stateModule.state.get().activeTool === tool;
              const persisted = !!name && face(id)?.title.startsWith(name) && face(id)?.getAttribute('aria-pressed') === 'true';
              return { opened, visible, activated, persisted, closed: menu?.hidden === true };
            };
            const passed = choice => Object.values(choice).every(value => value === true);
            const textChoice = await choose("text", 0, "T");
            const labelerChoice = await choose("text", 1, "LABELER");
            const textChooserBehavior = passed(textChoice) && passed(labelerChoice);
            const angleChoice = await choose("angle", 0, "ARC");
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", code: "Tab", bubbles: true, cancelable: true }));
            await settleLayout();
            const angleTabToggleWorks = stateModule.state.get().activeTool === "RIGHTANGLE" &&
              face("angle")?.getAttribute("aria-pressed") === "true" &&
              document.querySelector('#chooser-angle [data-symbol="rightangle"]')?.classList.contains("is-active");
            const angleChooserBehavior = passed(angleChoice) && angleTabToggleWorks;
            const chooserPanelSwitchingWorks = await openGroup("text") && await openGroup("angle") &&
              face("text").getAttribute("aria-expanded") === "false" && await openGroup("erase") &&
              face("angle").getAttribute("aria-expanded") === "false";
            if (!menu?.hidden) dock("erase")?.querySelector(".dock-caret")?.click();
            const eraseChoice = await choose("erase", 0, "ERASE");
            const cutChoice = await choose("erase", 1, "CROP");
            const cutModes = [];
            for (const mode of ["box", "line", "freehand"]) {
              document.querySelector('#cut-mode-tabs [data-cut-mode="' + mode + '"]')?.click();
              cutModes.push(await waitFor(() =>
                document.querySelector('#cut-mode-tabs [data-cut-mode="' + mode + '"]')?.getAttribute("aria-selected") === "true"));
            }
            window.dispatchEvent(new KeyboardEvent("keydown", {
              key: "e", code: "KeyE", ...shortcutModifiersForPlatform(navigator.userAgentData?.platform || navigator.platform || ""), bubbles: true,
            }));
            await settleLayout();
            const delayedActivated = stateModule.state.get().activeTool === "DELAYED_CUT";
            const delayedModes = [];
            for (const mode of ["box", "line", "freehand"]) {
              document.querySelector('#cut-mode-tabs [data-cut-mode="' + mode + '"]')?.click();
              delayedModes.push(await waitFor(() =>
                document.querySelector('#cut-mode-tabs [data-cut-mode="' + mode + '"]')?.getAttribute("aria-selected") === "true"));
            }
            const cutChooserVisible = eraseChoice.visible && cutChoice.visible;
            const cutChooserInToolPanel = !!dock("erase")?.closest("[data-dock-groups]") && isActuallyVisible(face("erase"));
            const cutChooserPersistsAfterChoice = passed(eraseChoice) && passed(cutChoice);
            const eraseToolReachable = eraseChoice.activated;
            const cutToolReachable = cutChoice.activated && cutModes.every(Boolean);
            const delayedCutUiReachable = delayedActivated && delayedModes.every(Boolean) &&
              face("erase")?.getAttribute("aria-pressed") === "true" &&
              isActuallyVisible(document.getElementById("cut-mode-tabs")) &&
              isActuallyVisible(document.getElementById("delayed-cut-action"));
            const visibleModalOverlaysBeforeCutShortcuts = Array.from(document.querySelectorAll(".modal-overlay:not([hidden])"))
              .map((node) => ({ id: node.id, className: node.className, title: node.querySelector(".modal-title")?.textContent?.trim() || "" }));
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "e", code: "KeyE", shiftKey: true, bubbles: true }));
            const eraseShortcutWorks = stateModule.state.get().activeTool === "ERASE";
            const shortcutPlatform = navigator.userAgentData?.platform || navigator.platform || "";
            window.dispatchEvent(new KeyboardEvent("keydown", {
              key: "e", code: "KeyE", ...shortcutModifiersForPlatform(shortcutPlatform), bubbles: true,
            }));
            // 1.7.3(12-01): ⌘E = 지연 자르기(DELAYED_CUT). E = 자르기(CROP).
            const delayedShortcutWorks = stateModule.state.get().activeTool === "DELAYED_CUT";
            await openGroup("erase");
            face("select")?.click();
            const chooserClosesOnOtherTool = await waitFor(() => menu?.hidden && face("select")?.getAttribute("aria-pressed") === "true" &&
              stateModule.state.get().activeTool === "V" &&
              isActuallyVisible(face("select")));
            stateModule.state.update((s) => {
              s.objects.push({
                id: "smoke-artboard-object", type: "rect",
                x: 0, y: 0, w: 5, h: 5, rotation: 0,
                stroke: "#000000", strokeWidth: 0.4, fill: "none",
              });
              s.guides.push(
                { id: "smoke-artboard-guide-x", axis: "x", position: 0 },
                { id: "smoke-artboard-guide-y", axis: "y", position: 0 },
              );
            });
            const artboardDragButton = document.querySelector(".insp-ab-drag-btn");
            const artboardRectBefore = document.querySelector("#scene > rect");
            const beforeWidth = Number(artboardRectBefore?.getAttribute("width"));
            const beforeHeight = Number(artboardRectBefore?.getAttribute("height"));
            artboardDragButton?.click();
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            const areaOverlay = document.querySelector(".capture-overlay");
            const canvasBox = document.getElementById("canvas")?.getBoundingClientRect();
            const artboardAreaOverlayOpened = !!areaOverlay && !!canvasBox;
            const confirmArea = Array.from(areaOverlay?.querySelectorAll("button") || [])
              .find(button => button.textContent.includes("이 영역으로 정하기"));
            let artboardConfirmButtonPresent = false;
            if (areaOverlay && canvasBox) {
              const x1 = canvasBox.left + canvasBox.width * 0.25;
              const y1 = canvasBox.top + canvasBox.height * 0.25;
              const x2 = canvasBox.left + canvasBox.width * 0.65;
              const y2 = canvasBox.top + canvasBox.height * 0.60;
              for (const [type, clientX, clientY] of [["pointerdown", x1, y1], ["pointermove", x2, y2], ["pointerup", x2, y2]]) {
                areaOverlay.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1,
                  button: 0, buttons: type === "pointerup" ? 0 : 1, clientX, clientY }));
              }
              await settleLayout();
              artboardConfirmButtonPresent = isActuallyVisible(confirmArea) && !confirmArea.disabled;
              confirmArea?.click();
              await settleLayout();
            }
            const artboardRectAfter = document.querySelector("#scene > rect");
            const afterWidth = Number(artboardRectAfter?.getAttribute("width"));
            const afterHeight = Number(artboardRectAfter?.getAttribute("height"));
            const artboardAreaCaptureWorks = artboardAreaOverlayOpened && !document.querySelector(".capture-overlay") &&
              Number.isFinite(afterWidth) && Number.isFinite(afterHeight) &&
              (afterWidth !== beforeWidth || afterHeight !== beforeHeight);
            const afterState = stateModule.state.get();
            const movedObject = afterState.objects.find((obj) => obj.id === "smoke-artboard-object");
            const movedGuideX = afterState.guides.find((guide) => guide.id === "smoke-artboard-guide-x");
            const movedGuideY = afterState.guides.find((guide) => guide.id === "smoke-artboard-guide-y");
            const artboardSelectionRecentersObjects = !!movedObject &&
              Math.abs(movedObject.x) > 0.01 && Math.abs(movedObject.y) > 0.01;
            const artboardSelectionRecentersGuides = !!movedGuideX && !!movedGuideY &&
              Math.abs(movedGuideX.position - movedObject.x) < 0.01 &&
              Math.abs(movedGuideY.position - movedObject.y) < 0.01;
            const artboardCornerHandleRemoved = !document.querySelector("[data-artboard-handle]");
            const cutGeometry = await import("./js/cut-geometry.js?v=smoke-cut-separate");
            const cutUi = await import("./js/cut-tool.js?v=smoke-cut-separate");
            const renderer = await import("./js/render.js?v=smoke-cut-separate");
            const sourceImage = { id: "smoke-image", type: "image", src: "data:image/png;base64,iVBORw0KGgo=", x: 0, y: 0, w: 100, h: 80, rotation: 0, cutouts: [] };
            const separated = cutGeometry.cutBoxObject(sourceImage, [
              { x: 25, y: 20 }, { x: 75, y: 20 }, { x: 75, y: 60 }, { x: 25, y: 60 },
            ]);
            if (separated?.length === 2) { separated[0].id = "remainder"; separated[1].id = "extracted"; }
            const cutSelection = cutUi.preferredCutSelectionIds(separated || []);
            const remainderNode = separated?.[0] ? renderer.renderObject(separated[0]) : null;
            const extractedNode = separated?.[1] ? renderer.renderObject(separated[1]) : null;
            const internalCutSeparates = separated?.length === 2 &&
              separated[0].cutouts?.some((cut) => cut.type === "poly") &&
              separated[1].cutouts?.some((cut) => cut.type === "outside-poly");
            const internalCutSelectsExtracted = cutSelection.length === 1 && cutSelection[0] === "extracted";
            const internalCutRendersBoth = !!remainderNode?.querySelector('mask polygon[fill="#000000"]') &&
              !!extractedNode?.querySelector('mask rect[fill="#000000"]') &&
              !!extractedNode?.querySelector('mask polygon[fill="#ffffff"]');
            let currentSourceReferenceWorks = false;
            let aiCurrentComparisonReady = false;
            let aiAreaCommentReady = false;
            let aiAreaCommentTracksZoom = false;
            let aiReferencesOpenImmediately = false;
            let aiPublicRasterVisible = false;
            let aiPublicAssetHidden = false;
            let aiQualityControlsReady = false;
            let aiOutputControlsReady = false;
            let aiTaskIsolationWorks = false;
            let aiTaskIsolationDetails = null;
            let aiWorkspaceControlsReady = false;
            button?.click();
            if (await waitFor(() => panel?.hidden === false, 2000)) {
              const sourceFile = panel.querySelector('[data-ai-source-file]');
              const taskList = panel.querySelector('[data-ai-tab-list]');
              aiWorkspaceControlsReady = !!taskList && !!sourceFile && !!panel.querySelector('[data-ai-task-add]') && !!panel.querySelector('[data-ai-close]');
              aiQualityControlsReady = panel.querySelectorAll('[data-ai-quality]').length === 3;
              aiOutputControlsReady = panel.querySelectorAll('[data-ai-output-engine]').length === 2;
              aiPublicAssetHidden = panel.querySelector('[data-ai-output-engine="asset"]')?.hidden === true;
              if (sourceFile) {
                const fixtureBlob = await fetch(${JSON.stringify(smokeFixtureImageDataUrl)}).then((response) => response.blob());
                const attachFixture = () => {
                  const transfer = new DataTransfer();
                  transfer.items.add(new File([fixtureBlob], 'smoke-reference.png', { type: 'image/png' }));
                  sourceFile.files = transfer.files;
                  sourceFile.dispatchEvent(new Event('change', { bubbles: true }));
                };
                const fixture = await attachFixtureAndInspectRaster(panel, attachFixture);
                currentSourceReferenceWorks = fixture.referenceReady;
                aiReferencesOpenImmediately = !!panel.querySelector('.ai-reference-section[open]');
                if (currentSourceReferenceWorks) {
                  const conversionOptions = panel.querySelector('.ai-conversion-options');
                  if (conversionOptions) conversionOptions.open = false;
                  const originalTaskId = taskList?.querySelector('.ai-task-tab.is-on')?.dataset.tabId || '';
                  panel.querySelector('[data-ai-send]')?.click();
                  // 첫 실행에서는 카드보다 그림 디코딩과 로딩 덮개 해제가 늦을 수 있다.
                  const generated = await waitFor(() => {
                    const images = panel.querySelectorAll('.ai-result-pane .ai-generated-card .ai-preview-stage img');
                    return panel.querySelectorAll('.ai-generated-card').length === 1 &&
                      images[0]?.complete && images[0].naturalWidth > 0 &&
                      panel.dataset.aiBusy !== 'true' && panel.dataset.blurLoading !== 'true';
                  }, 20000);
                  panel.querySelector('[data-ai-layout-mode="side-by-side"]')?.click();
                  const paneVisible = (selector) => {
                    const bounds = panel.querySelector(selector)?.getBoundingClientRect();
                    return !!bounds && bounds.width > 0 && bounds.height > 0;
                  };
                  aiCurrentComparisonReady = generated && await waitFor(() => panel.dataset.aiLayout === 'side-by-side' &&
                    paneVisible('.ai-original-pane .ai-reference-card') && paneVisible('.ai-result-pane .ai-generated-card'), 2000);
                  const image = panel.querySelector('.ai-result-pane .ai-generated-card .ai-preview-stage img');
                  await image?.decode?.();
                  await settleLayout();
                  aiPublicRasterVisible = fixture.rasterVisible && await waitFor(() =>
                    isActuallyVisible(image) && image.naturalWidth > 0 && image.naturalHeight > 0);
                  const areaComment = await createAreaComment(panel, image);
                  const stage = areaComment.stage;
                  aiAreaCommentReady = areaComment.ready;
                  if (stage) {
                    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
                    const renderedCommentReady = await waitFor(() => Array.from(panel.querySelectorAll('.ai-result-pane .ai-comment-region'))
                      .some((region) => { const bounds = region.getBoundingClientRect(); return bounds.width > 0 && bounds.height > 0; }), 2000);
                    const normalizedRegion = () => {
                      const region = Array.from(panel.querySelectorAll('.ai-result-pane .ai-comment-region'))
                        .find((candidate) => { const bounds = candidate.getBoundingClientRect(); return bounds.width > 0 && bounds.height > 0; });
                      const regionBounds = region?.getBoundingClientRect();
                      const imageBounds = image?.getBoundingClientRect();
                      if (!regionBounds || !imageBounds?.width || !imageBounds.height) return null;
                      return {
                        x: (regionBounds.left - imageBounds.left) / imageBounds.width,
                        y: (regionBounds.top - imageBounds.top) / imageBounds.height,
                        w: regionBounds.width / imageBounds.width,
                        h: regionBounds.height / imageBounds.height,
                        imageWidth: imageBounds.width,
                        imageHeight: imageBounds.height,
                      };
                    };
                    const before = renderedCommentReady ? normalizedRegion() : null;
                    const zoomBefore = panel.querySelector('[data-ai-zoom-value]')?.textContent?.trim() || '';
                    panel.querySelector('[data-ai-zoom-action="in"]')?.click();
                    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
                    const after = normalizedRegion();
                    const zoomAfter = panel.querySelector('[data-ai-zoom-value]')?.textContent?.trim() || '';
                    aiAreaCommentTracksZoom = !!before && !!after && zoomBefore !== zoomAfter &&
                      (before.imageWidth !== after.imageWidth || before.imageHeight !== after.imageHeight) &&
                      ['x', 'y', 'w', 'h'].every((key) => Math.abs(before[key] - after[key]) < .002);
                  }
                  await waitFor(() => panel.dataset.aiBusy === 'false', 4000);
                  const originalReferenceCount = panel.querySelectorAll('[data-ai-reference-id]').length;
                  const originalResultCount = panel.querySelectorAll('.ai-generated-card').length;
                  attachFixture();
                  const isolatedTaskReady = await waitFor(() => {
                    const activeId = taskList?.querySelector('.ai-task-tab.is-on')?.dataset.tabId || '';
                    return !!originalTaskId && activeId !== originalTaskId &&
                      panel.querySelectorAll('[data-ai-reference-id]').length === 1 &&
                      panel.querySelectorAll('.ai-generated-card').length === 0;
                  }, 4000);
                  taskList?.querySelector('[data-tab-id="' + originalTaskId + '"] .ai-task-tab-select')?.click();
                  const originalTaskRestored = await waitFor(() => {
                    const restoredPanel = document.getElementById('ai-image-panel');
                    return restoredPanel?.querySelector('[data-ai-tab-list] .ai-task-tab.is-on')?.dataset.tabId === originalTaskId &&
                      restoredPanel.querySelectorAll('[data-ai-reference-id]').length === originalReferenceCount &&
                      restoredPanel.querySelectorAll('.ai-generated-card').length === originalResultCount;
                  }, 4000);
                  aiTaskIsolationWorks = isolatedTaskReady && originalTaskRestored;
                  aiTaskIsolationDetails = { isolatedTaskReady, originalTaskRestored, originalTaskId };
                  // 기존 원본을 덮어쓰지 않도록 새 작업의 빈 원본 칸에서만 붙여넣는다.
                  document.querySelector('#ai-image-panel [data-ai-task-add]')?.click();
                  await waitFor(() => isActuallyVisible(document.querySelector('#ai-image-panel .ai-original-pane [data-ai-reference-empty]')));
                  const emptyPane = document.querySelector('#ai-image-panel .ai-original-pane');
                  const rect = emptyPane.getBoundingClientRect();
                  emptyPane.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }));
                  const pasteTransfer = new DataTransfer();
                  pasteTransfer.items.add(new File([fixtureBlob], 'clipboard-smoke.png', { type: 'image/png' }));
                  document.getElementById('ai-image-panel')?.dispatchEvent(new ClipboardEvent('paste', {
                    bubbles: true, cancelable: true, clipboardData: pasteTransfer,
                  }));
                  aiClipboardSourceReady = await waitFor(() => {
                    const currentPanel = document.getElementById('ai-image-panel');
                    const activeId = currentPanel?.querySelector('[data-ai-tab-list] .ai-task-tab.is-on')?.dataset.tabId;
                    return currentPanel?.hidden === false && !!activeId && activeId !== originalTaskId &&
                      currentPanel.querySelectorAll('[data-ai-reference-id]').length === 1 &&
                      currentPanel.querySelector('.ai-reference-card img')?.src === ${JSON.stringify(smokeFixtureImageDataUrl)} &&
                      currentPanel.querySelectorAll('.ai-generated-card').length === 0;
                  }, 4000);
                }
              }
              document.getElementById('ai-image-panel')?.querySelector('[data-ai-close]')?.click();
            }
            if (${process.env.FIVE_E_SMOKE_CUT_SCREENSHOT === "1" ? "true" : "false"}) {
              dismissStartupDialogs();
              panel.hidden = true;
              panel.style.display = "none";
              await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
              await openGroup("erase");
            }
            resolve({
              codexStatusReadable,
              codexStatusError,
              codexServerLifecycle,
              modelCatalogReadable,
              captureSourcesReadable,
              captureSourcesError,
              aiUsesCentralModal,
              aiAutoConnectControlsSimplified,
              aiProgressUiReady,
              aiResultsPlacedLeft,
              aiSourceEntrypointsReady,
              aiLoadMenuReady,
              aiClipboardSourceReady,
              aiCancelIsContextual,
              aiReturnsAfterLibraryClose,
              cutChooserVisible,
              cutChooserInToolPanel,
              textChooserBehavior,
              textChoice,
              labelerChoice,
              angleChooserBehavior,
              angleChoice,
              activeToolAfterAngleTab: angleTabToggleWorks ? "RIGHTANGLE" : stateModule.state.get().activeTool,
              angleTabToggleWorks,
              chooserPanelSwitchingWorks,
              cutChooserPersistsAfterChoice,
              chooserClosesOnOtherTool,
              eraseToolReachable,
              cutToolReachable,
              delayedCutUiReachable,
              eraseShortcutWorks,
              delayedShortcutWorks,
              visibleModalOverlaysBeforeCutShortcuts,
              artboardAreaOverlayOpened,
              artboardConfirmButtonPresent,
              artboardAreaCaptureWorks,
              artboardSelectionRecentersObjects,
              artboardSelectionRecentersGuides,
              artboardCornerHandleRemoved,
              internalCutSeparates,
              internalCutSelectsExtracted,
              internalCutRendersBoth,
              currentSourceReferenceWorks,
              aiCurrentComparisonReady,
              aiAreaCommentReady,
              aiAreaCommentTracksZoom,
              aiReferencesOpenImmediately,
              aiPublicRasterVisible,
              aiPublicAssetHidden,
              aiQualityControlsReady,
              aiOutputControlsReady,
              aiTaskIsolationWorks,
              aiTaskIsolationDetails,
              aiWorkspaceControlsReady,
              aiComposerDockedRight: !!panel.querySelector(".ai-conversation [data-ai-input]") &&
                panel.querySelector("[data-ai-chat-send]")?.textContent?.trim() === "",
              buttonText: button?.textContent?.trim() || "",
              panelOpened: panelWasOpened,
              installDialogOpened: Array.from(document.querySelectorAll(".modal-overlay .modal-title"))
                .some((node) => node.textContent?.trim() === "AI 이미지 생성/변환"),
            });
          }));
        })`);
        result.codexSendInvocationsDuringLocalSmoke = codexSendInvocationCount - codexSendsBeforeSmoke;
        result.fixtureSendCount = smokeFixtureSendCount;
        result.realSendCount = realSendCount;
        result.menuBarVisible = win.isMenuBarVisible();
        result.menuBarStateValid = process.platform === "darwin" ? result.menuBarVisible : !result.menuBarVisible;
        result.appIconReadable = !nativeImage.createFromPath(APP_ICON_PATH).isEmpty();
        const ok = desktopSmokePasses(result);
        if (process.env.FIVE_E_IMAGE_E2E === "1") {
          result.imageE2e = await win.webContents.executeJavaScript(`new Promise(async (resolve) => {
            let settled = false;
            let imageItemSeen = false;
            const imagesBefore = document.querySelectorAll("#scene image[data-id]").length;
            const finish = (value) => { if (settled) return; settled = true; clearTimeout(timer); resolve(value); };
            const timer = setTimeout(() => finish({ generated: false, error: "timeout" }), 210000);
            window.fiveEDesktop.onEvent(async (msg) => {
              const item = msg?.params?.item;
              if (msg?.method === "item/completed" && item?.type === "imageGeneration") {
                imageItemSeen = true;
                const previewReady = /^data:image\\//.test(item.imageDataUrl || "");
                await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
                const insertButton = document.querySelector(".ai-preview-card button");
                insertButton?.click();
                const deadline = Date.now() + 5000;
                while (Date.now() < deadline && document.querySelectorAll("#scene image[data-id]").length <= imagesBefore) {
                  await new Promise((done) => setTimeout(done, 100));
                }
                finish({
                  generated: true,
                  previewReady,
                  inserted: document.querySelectorAll("#scene image[data-id]").length > imagesBefore,
                  status: item.status || "",
                });
              } else if (msg?.method === "turn/completed" && !imageItemSeen) {
                setTimeout(() => finish({ generated: false, error: "turn completed without image" }), 250);
              }
            });
            try {
              await window.fiveEDesktop.send({
                text: "5E 통합 종단 테스트입니다. 이미지 생성 도구를 사용해 흰 배경에 검은 선으로만 된 단순한 빈 비커 1개를 생성하세요. 문자, 숫자, 기호, 라벨, 지시선, 화살표는 생성하지 마세요.",
                attachments: [],
                conversationId: null,
                purpose: "image",
                ephemeralRender: true,
              });
            } catch (error) { finish({ generated: false, error: error?.message || String(error) }); }
          })`);
        }
        const finalOk = ok && result.codexStatusReadable && result.codexServerLifecycle &&
          (process.env.FIVE_E_IMAGE_E2E !== "1" ||
            (result.imageE2e?.generated && result.imageE2e?.previewReady && result.imageE2e?.inserted));
        if (process.env.FIVE_E_SMOKE_SCREENSHOT) {
          if (process.env.FIVE_E_SMOKE_CUT_SCREENSHOT !== "1") {
            await win.webContents.executeJavaScript(`document.getElementById("ai-image-install-open")?.click()`);
          }
          await new Promise((resolve) => setTimeout(resolve, 900));
          const capture = await win.webContents.capturePage();
          fs.writeFileSync(process.env.FIVE_E_SMOKE_SCREENSHOT, capture.toPNG());
        }
        if (process.env.FIVE_E_SMOKE_RESULT) fs.writeFileSync(process.env.FIVE_E_SMOKE_RESULT, JSON.stringify({ ok: finalOk, result }), "utf8");
        console.log(`[5E desktop smoke] ${JSON.stringify(result)}`);
        app.exit(finalOk ? 0 : 1);
      } catch (error) {
        if (process.env.FIVE_E_SMOKE_RESULT) fs.writeFileSync(process.env.FIVE_E_SMOKE_RESULT, JSON.stringify({ ok: false, error: error.message }), "utf8");
        console.error("[5E desktop smoke]", error);
        app.exit(1);
      }
    });
  }
}
// 11-11: 설치판 출제 자료를 ~/Documents/5E/출제 에 파일로 쌓는다(자동 저장·백업·내보내기).
require("./local-mark-font.cjs").registerLocalMarkFontIpc({ handle: handleTrustedIpc });
require("./exam-files.cjs").registerExamFilesIpc({ handle: handleTrustedIpc, shell, documentsPath: () => app.getPath("documents") });
// ExamPool 출제 대화의 근거 검색(읽기 전용). 입력은 종류·검색어·한도로 제한하고 경로·SQL·명령은 받지 않는다.
// 5E 클립보드(11-14): 5E로 돌아올 때 맥·윈도우 클립보드의 그림을 「밖에서 · 캡처」로 넣는다. 서명(sig)으로 같은 그림은 한 번만.
// Electron 44부터 clipboard는 W3C 꼴(비동기 read() → ClipboardItem.getType)이다. 옛 readImage()가 있으면 그것을 쓴다.
handleTrustedIpc("clipboard:read-image", async (_event, request) => {
  const { clipboard } = require("electron");
  let png = null;
  if (typeof clipboard.readImage === "function") { const image = clipboard.readImage(); if (image && !image.isEmpty()) png = image.toPNG(); }
  else if (typeof clipboard.read === "function") png = await require("./clipboard-read.cjs").readAnyClipboardImage(clipboard, nativeImage);
  if (!png || !png.length || png.length > 40 * 1024 * 1024) return null;
  const size = nativeImage.createFromBuffer(png).getSize();
  const sig = require("node:crypto").createHash("sha1").update(png).digest("hex");
  // 12-04(사용자 「복사가 버벅인다」): 5E로 돌아올 때마다 같은 그림(큰 사진은 수십 MB)을 통째로 글자로 바꿔 보냈다 — 이미 본 그림이면 서명만.
  const knownSig = request && typeof request.knownSig === "string" ? request.knownSig : "";
  if (knownSig && knownSig === sig) return { sig, same: true };
  // 1.7.3: 5E가 쓴 그림이면(5E 전용 형식이 함께 있음) own — 「밖에서」로 다시 넣지 않는다.
  const data = typeof clipboard.read === "function" ? await require("./clipboard-write.cjs").readClipData(clipboard) : null;
  return { dataUrl: `data:image/png;base64,${png.toString("base64")}`, width: size.width, height: size.height, sig, own: !!data, data };
});
// 1.7.3 5E 복사: 600 dpi 흰 바탕 PNG(pHYs로 실제 크기) + 5E 전용 형식(객체 원본)을 한 번에 쓴다 → {ok, sig}.
handleTrustedIpc("clipboard:write-image", async (_event, request) => {
  const { clipboard, ClipboardItem } = require("electron");
  try { return await require("./clipboard-write.cjs").writeClipboardImage({ clipboard, ClipboardItem }, request); }
  catch (error) { return { ok: false, message: error?.message || "클립보드에 쓰지 못했습니다." }; }
});
handleTrustedIpc("exampool:evidence", async (_event, request) => require("./exampool-evidence.cjs").search(request && typeof request === "object" ? request : {}));
handleTrustedIpc("codex:status", async () => { const login = await loginStatus(); return { server: !!server, installed: login.installed !== false, login }; });
// PATHFIX: 「다시 찾기」 — 기억을 비우고 codex를 다시 찾는다(설치한 뒤 앱을 끄지 않고 이어 가기).
handleTrustedIpc("codex:locate", async () => {
  codexBinary.invalidate();
  const found = await codexBinary.resolve({ force: true });
  return found ? { found: true, path: found.path, via: found.via } : { found: false, code: CODEX_ERROR_CODES.NOT_FOUND };
});
// 11-22: Codex 자동 설치 — 이미 있으면 설치하지 않고 바로 알린다. 단계는 codex:install-step으로 보낸다.
handleTrustedIpc("codex:install", async () => {
  codexBinary.invalidate();
  const before = await codexBinary.resolve({ force: true });
  if (before) return { ok: true, already: true, path: before.path };
  // 검사 스위치(FIVE_E_CODEX_PATH)로 「없는 codex」를 흉내 낼 때는 이 컴퓨터에 진짜로 설치하지 않는다.
  if (process.env.FIVE_E_CODEX_PATH) return { ok: false, code: "CODEX_INSTALL_UNSUPPORTED", message: "검사 중에는 Codex를 설치하지 않아요." };
  const result = await codexInstaller.install({ onStep: info => send("codex:install-step", info) });
  if (!result.ok) return result;
  codexBinary.invalidate();
  const found = await codexBinary.resolve({ force: true });
  if (!found) return { ok: false, code: "CODEX_INSTALL_NOT_FOUND", message: "설치는 끝났는데 Codex를 찾지 못했어요. 5E를 다시 켜 주세요.", elapsedMs: result.elapsedMs };
  send("codex:state", { state: "stopped" });
  return { ok: true, path: found.path, elapsedMs: result.elapsedMs };
});
handleTrustedIpc("codex:install-cancel", () => codexInstaller.cancel());
// 11-22 시안(설치-업데이트): 앱 안 업데이트 — 윈도우는 electron-updater, 맥은 받은 새 5E.app으로 바꿔 넣기(옛 앱은 휴지통).
// 확인은 창마다 한 번만(GitHub 공개 API 한도 시간당 60회). 상태는 app-update:state로 알린다.
let appUpdaterInstance = null;
let appUpdateChecked = null;
function appUpdater() {
  if (!appUpdaterInstance) {
    const { createAppUpdater } = require("./app-updater.cjs");
    appUpdaterInstance = createAppUpdater({
      app, shell,
      log: entry => appendAiTurnLog(typeof entry === "object" && entry ? { event: "app-update", ...entry } : { event: "app-update", message: String(entry).slice(0, 300) }),
      send: (channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); },
    });
  }
  return appUpdaterInstance;
}
handleTrustedIpc("app-update:check", async () => {
  const updater = appUpdater();
  // F196: 실패한 확인은 기억하지 않는다(app-updater.cjs memoizeUpdateCheck).
  if (!appUpdateChecked) appUpdateChecked = require("./app-updater.cjs").memoizeUpdateCheck(() => updater.check());
  const result = await appUpdateChecked();
  return { ...result, ...(["downloading", "verifying", "ready", "opened"].includes(updater.state()?.state) ? { state: updater.state().state } : {}) };
});
handleTrustedIpc("app-update:start", () => appUpdater().start());
handleTrustedIpc("app-update:install-now", () => appUpdater().installNow());
handleTrustedIpc("app-update:cancel", () => appUpdater().cancel());
handleTrustedIpc("codex:start", () => startServer());
handleTrustedIpc('exam:open-project',(_event,bytes)=>{
  if(!(bytes instanceof ArrayBuffer) || bytes.byteLength>128*1024*1024)throw new Error('프로젝트 파일이 올바르지 않습니다.');
  if(!examWindow || examWindow.isDestroyed())throw new Error('시험지 창을 먼저 열어주세요.');
  cancelExamEdit('다른 프로젝트를 열었습니다.');
  const requestId=require('node:crypto').randomUUID();
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{examProjectRequests.delete(requestId);reject(new Error('시험지 프로젝트 열기 응답 시간이 초과했습니다.'));},30000);
    examProjectRequests.set(requestId,{kind:'open',resolve,reject,timeout});examWindow.webContents.send('exam:project-open',{requestId,bytes});
  });
});
handleTrustedIpc('exam:project-snapshot',()=>{
  if(!examWindow || examWindow.isDestroyed())return null;
  const requestId=require('node:crypto').randomUUID();
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{examProjectRequests.delete(requestId);reject(new Error('시험지 프로젝트 응답 시간이 초과했습니다.'));},30000);
    examProjectRequests.set(requestId,{resolve,reject,timeout});examWindow.webContents.send('exam:project-snapshot',{requestId});
  });
});
handleTrustedIpc('exam:workspace-reply',(_event,payload)=>{
  boundedExamPayload(payload);
  const pending=examWorkspaceRequests.get(payload.requestId);if(!pending) return {ok:false};
  clearTimeout(pending.timeout);examWorkspaceRequests.delete(payload.requestId);
  if (pending.ownerRequest) {
    try {
      const errorReply = Object.hasOwn(payload,'error');
      const fields = errorReply ? ['requestId','error'] : ['requestId','value'];
      if (!annotationRecord(payload) || Object.keys(payload).length !== 2 || !fields.every(field=>Object.hasOwn(payload,field)) || Buffer.byteLength(JSON.stringify(payload)) > 4096 || errorReply && (typeof payload.error !== 'string' || !payload.error || payload.error.length > 1024)) throw new Error('그림 소유 확인 응답이 올바르지 않습니다.');
      if (errorReply) pending.reject(new Error(payload.error));else pending.resolve(validateExamOwnerProof(payload.value));
    } catch (error) {pending.reject(error);return {ok:false};}
  } else if(payload.error) pending.reject(new Error(payload.error));else pending.resolve(payload.value);
  return {ok:true};
});
handleTrustedIpc('exam:workspace-changed',()=>{if(examWindow && !examWindow.isDestroyed()) examWindow.webContents.send('exam:workspace-changed');return {ok:true};});
handleTrustedIpc('exam:save-workspace',()=>{if(!examWindow || examWindow.isDestroyed()) throw new Error('시험지 창을 먼저 열어주세요.');examWindow.webContents.send('exam:save-workspace');return {ok:true};});
handleTrustedIpc('exam:publish-names', (_event,names) => {
  if (!Array.isArray(names) || names.length > 1000 || names.some(value => !value ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(value.link?.tabId || '') || !/^[a-zA-Z0-9_-]{1,80}$/.test(value.link?.assetId || '') ||
      typeof value.name !== 'string' || !value.name.trim() || value.name.length > 200)) throw new Error('작업 탭 이름 정보가 올바르지 않습니다.');
  examTabNames = names.map(({link,name}) => ({link:{tabId:link.tabId,assetId:link.assetId},name}));
  if (examWindow && !examWindow.isDestroyed()) examWindow.webContents.send('exam:names',examTabNames);
  return {ok:true};
});
// 1.7.1 B1: Lite 창은 시험지 창(mode=pro)을 열지 않는다 — 화면 쪽 막음이 빠져도 여기서 한 번 더 막는다.
handleTrustedIpc('exam:open', async (event,payload) => {
  const mode = await Promise.resolve().then(() => event.sender.executeJavaScript('document.documentElement.dataset.mode || ""')).catch(() => '');
  if (mode === 'lite') throw new Error('Lite에서는 한글 시험지 창을 열 수 없습니다. 정식판(Pro)으로 바꾼 뒤 다시 보내세요.');
  return openExamWindow(payload);
});
handleTrustedIpc('exam:finish', (_event,payload) => {
  boundedExamPayload(payload);
  if (!examEdit || payload.requestId !== examEdit.requestId || !examWindow || examWindow.isDestroyed()) throw new Error('시험지 편집 연결이 만료되었습니다.');
  if (payload.apply && (payload.captured?.link?.tabId !== examEdit.link.tabId || payload.captured?.link?.assetId !== examEdit.link.assetId)) throw new Error('다른 작업 탭의 그림은 반영할 수 없습니다.');
  if (examEdit.resolve) throw new Error('그림을 반영하고 있습니다.');
  // 1.7.3 안정성 점검: 시험지 창이 답(ack)을 안 하면 영원히 기다려, 그동안 「현재 그림 편집을 마친 뒤」로 새 편집이 계속 막혔다 — 2분 제한(큰 시험지 반영도 넉넉히).
  const pendingEdit = examEdit;
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => { if (examEdit === pendingEdit) cancelExamEdit('시험지 창이 응답하지 않아 그림 반영을 멈췄습니다. 다시 눌러 주세요.'); }, 120_000);
    examEdit.resolve = value => { clearTimeout(timer); resolve(value); }; examEdit.reject = error => { clearTimeout(timer); reject(error); };
    examWindow.webContents.send('exam:result',payload);
  });
});
handleTrustedIpc("codex:stop", (_event, payload = {}) => workspaceScope(payload) ? interruptWorkspace(payload) : stopServer());
handleTrustedIpc("codex:models", () => listModels());
handleTrustedIpc("codex:account", () => accountOverview());
handleTrustedIpc("codex:send", (event, payload) => {
  if (process.env.FIVE_E_SMOKE_TEST === "1") {
    if (!isValidSmokeFixtureRequest(event, payload)) {
      throw new Error("Invalid smoke fixture request.");
    }
    const imageDataUrl = readSmokeFixtureImageDataUrl();
    const index = ++smokeFixtureSendCount;
    const fixture = createSmokeFixtureTurn(payload, index, imageDataUrl);
    setTimeout(() => {
      for (const event of fixture.events) send("codex:event", event, event.clientScope);
    }, 0);
    return fixture.response;
  }
  codexSendInvocationCount += 1;
  realSendCount += 1;
  return sendTurn(payload);
});
handleTrustedIpc("codex:interrupt", (_event, payload = {}) => interruptWorkspace(payload));
handleTrustedIpc("codex:login", () => runLogin());
handleTrustedIpc("codex:login-cancel", () => cancelLogin());
handleTrustedIpc("codex:logout", () => runLogout());
// 1.8.0 출제 하네스(실험): AI가 5E 도구를 직접 부르는 엔진의 다리. 하네스 전용 Codex 서버를 따로 띄우며(같은 로그인),
// 위의 기존 Codex 연결(그림·그래프·문항 엔진)과 서버·코드를 나누어 쓴다 — 화면이 이 통로를 부르지 않으면 아무 일도 하지 않는다.
const harnessAgent = require("./harness-agent.cjs").createHarnessAgent({
  invocation: args => codexInvocation(args),
  log: entry => appendAiTurnLog(entry),
  cwd: () => path.join(app.getPath("userData"), "harness-agent"),
  emit: event => {
    if (!win || win.isDestroyed()) return;
    const expectedUrl = pathToFileURL(path.join(__dirname, "..", "index.html")).href;
    if (!isTrustedIpcSender({ sender: win.webContents, senderFrame: win.webContents.mainFrame }, win, expectedUrl)) return;
    win.webContents.send("harness-agent:event", event);
  },
});
handleTrustedIpc("harness-agent:call", (_event, payload = {}) => harnessAgent.call(payload));
// 12-11: 하네스 대화를 Google Antigravity에게 맡기는 다리(desktop/antigravity-agent.cjs). 공식 `agy acp`만 쓰고, 5E 도구는 로컬 MCP로 넘긴다.
// 화면이 설정 › 연결에서 Antigravity를 고르지 않으면 아무 일도 하지 않는다(agy도 띄우지 않음).
const antigravityAgent = require("./antigravity-agent.cjs").createAntigravityAgent({
  log: entry => appendAiTurnLog(entry),
  cwd: () => path.join(app.getPath("userData"), "antigravity-harness"),
  emit: event => {
    if (!win || win.isDestroyed()) return;
    const expectedUrl = pathToFileURL(path.join(__dirname, "..", "index.html")).href;
    if (!isTrustedIpcSender({ sender: win.webContents, senderFrame: win.webContents.mainFrame }, win, expectedUrl)) return;
    win.webContents.send("antigravity-agent:event", event);
  },
});
handleTrustedIpc("antigravity-agent:call", (_event, payload = {}) => antigravityAgent.call(payload));
// 12-11: 하네스 대화를 이 맥의 Claude Code(본인 구독)에게 맡기는 다리(desktop/claude-agent.cjs). 고치지 않은 공식 `claude -p`만 실행하고,
// 토큰·키는 읽지 않는다(인증은 CLI가). 5E 도구는 로컬 MCP로 넘긴다. 설정 › 연결에서 Claude(내 맥의 Claude Code)를 고르지 않으면 아무 일도 하지 않는다.
const claudeAgent = require("./claude-agent.cjs").createClaudeAgent({
  log: entry => appendAiTurnLog(entry),
  cwd: () => path.join(app.getPath("userData"), "claude-harness"),
  emit: event => {
    if (!win || win.isDestroyed()) return;
    const expectedUrl = pathToFileURL(path.join(__dirname, "..", "index.html")).href;
    if (!isTrustedIpcSender({ sender: win.webContents, senderFrame: win.webContents.mainFrame }, win, expectedUrl)) return;
    win.webContents.send("claude-agent:event", event);
  },
});
handleTrustedIpc("claude-agent:call", (_event, payload = {}) => claudeAgent.call(payload));
handleTrustedIpc("capture:sources", async () => {
  const sources = await desktopCapturer.getSources({
    types: ["screen", "window"],
    thumbnailSize: { width: 1920, height: 1080 },
    fetchWindowIcons: true,
  });
  return sources.map((source) => ({ id: source.id, name: source.name, data: source.thumbnail.toDataURL() }));
});
require('./harness-browser.cjs').registerHarnessBrowser({
  handle:handleTrustedIpc, getWindow:()=>win, WebContentsView:require('electron').WebContentsView, session:require('electron').session,
});
registerPdfLibraryIpc({ ipcMain, dialog, shell, getWindow: () => win, service: pdfLibraryService, bundledPack: bundledPdfPack, handle: handleTrustedIpc });
handleTrustedIpc("window:get-fullscreen", () => !!win?.isFullScreen?.());
handleTrustedIpc("window:toggle-fullscreen", () => {
  if (win && !win.isDestroyed()) win.setFullScreen?.(!win.isFullScreen?.());
  return true;
});
handleTrustedIpc("window:start-expand", () => { expandMainWindow(true); return true; });
handleTrustedIpc("window:start-shrink", () => { shrinkMainWindow(true); return true; });
let trafficWatch;
handleTrustedIpc("window:traffic-lights", (_event, visible) => {
  clearInterval(trafficWatch);
  if (visible && process.platform === "darwin" && win?.getContentBounds && !win.isDestroyed()) {
    const target=win, { screen }=require("electron");
    let leftAt=0;
    trafficWatch=setInterval(()=>{
      if (target.isDestroyed() || target !== win || target.webContents.isDestroyed()) return clearInterval(trafficWatch);
      const pt=screen.getCursorScreenPoint(), r=target.getContentBounds();
      const inside=pt.x>=r.x && pt.x<r.x+r.width && pt.y>=r.y && pt.y<=r.y+32*target.webContents.getZoomFactor();
      if (inside) leftAt=0;
      else if (!leftAt) leftAt=Date.now();
      else if (Date.now()-leftAt>=160) {
        clearInterval(trafficWatch);
        target.webContents.send("window:lights-outside");
      }
    },60);
    trafficWatch.unref?.();
  }
  if (process.platform === "darwin" && win && !win.isDestroyed() && typeof win.setWindowButtonVisibility === "function") {
    win.setWindowButtonVisibility(Boolean(visible));
    // 12-12: 숨겼다 켜면 맥이 신호등을 기본 자리로 되돌린다(창 만들 때 준 trafficLightPosition이 풀림) — 켤 때마다 다시 놓는다.
    if (visible && typeof win.setWindowButtonPosition === "function") win.setWindowButtonPosition(MAC_TRAFFIC_LIGHTS);
  }
  return true;
});

handleTrustedIpc("local-images:pick-folder", async (event) => {
  const result = await dialog.showOpenDialog(win, {
    title: "검색할 로컬 이미지 폴더 선택",
    properties: ["openDirectory"],
  });
  const folder = result.canceled ? "" : localImages.addRoot(result.filePaths[0] || "");
  return { folder };
});
handleTrustedIpc("local-images:list", async (event, folder) => {
  const resolved = localImages.requireRoot(folder);
  return { folder: resolved, items: await collectLocalImages(resolved) };
});
handleTrustedIpc("local-images:thumbnail", async (event, filePath) => {
  const image = localImages.read(filePath);
  if (image.extension === ".svg") return imageDataUrl(image);
  const source = nativeImage.createFromBuffer(image.bytes);
  if (source.isEmpty()) return imageDataUrl(image);
  const size = source.getSize();
  const scale = Math.min(1, 260 / Math.max(size.width, size.height, 1));
  return source.resize({
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
    quality: "good",
  }).toDataURL();
});
handleTrustedIpc("local-images:read", async (event, filePath) => {
  return imageDataUrl(localImages.read(filePath));
});
// The primary must remain file: for the native RHWP routes and exact IPC trust
// URL. Install on the default session before any loadFile; the auxiliary exam
// partition retains its separate loopback server and protocol policy.
app.on('ready', () => protocol.handle('file', createDesktopEntryProtocolHandler()));
// 맥 메뉴 막대(앱 메뉴 + 편집 메뉴)는 desktop/app-menu.cjs.
function installAppMenu() { installDesktopAppMenu({ Menu, app, onOpenErrorLog: () => { void openAiErrorLog(); } }); }
// PATHFIX(11-20): AI 오류 기록(ai-turns.log)을 연다. 아직 없으면 빈 기록을 만들어 연다.
function aiTurnLogPath() { return path.join(app.getPath("logs"), "ai-turns.log"); }
async function openAiErrorLog() {
  const file = aiTurnLogPath();
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); if (!fs.existsSync(file)) fs.writeFileSync(file, ""); } catch {}
  const problem = await shell.openPath(file).catch(error => String(error?.message || error));
  if (problem) shell.showItemInFolder(file);
  return { ok: true, path: file };
}
// 화면(렌더러)에서 난 AI 실패도 같은 기록에 남긴다. 글은 짧게 자르고 정해진 칸만 받는다.
handleTrustedIpc("diagnostics:log-error", (_event, entry = {}) => {
  const text = value => typeof value === "string" ? value.slice(0, 600) : value == null ? null : String(value).slice(0, 600);
  if (!entry || typeof entry !== "object") return { ok: false };
  appendAiTurnLog({ event: "ui-error", where: text(entry.where), code: text(entry.code), message: text(entry.message), detail: text(entry.detail), context: text(entry.context) });
  return { ok: true };
});
handleTrustedIpc("diagnostics:open-log", () => openAiErrorLog());
// 저장 확인 창은 창에 붙어 뜬다 — 창이 가려졌거나 내려가 있으면 확인 창도 안 보여 앱이 멈춘 것처럼 보였다(11-14). 먼저 창을 앞으로.
function confirmLeave(target, options) {
  try { if (target.isMinimized()) target.restore(); target.show(); target.focus(); if (process.platform === 'darwin') app.focus({ steal: true }); } catch {}
  return dialog.showMessageBoxSync(target, options);
}
// 1.7.3(정한 것 4): 저장 안 한 편집이 있을 때의 창 닫기 확인은 앱 안 확인 창(js/close-guard.js)으로 묻는다.
// 먼저 화면에 저장 안 한 편집이 있는지 짧게 묻고(답이 없으면 화면이 멈춘 것), 있으면 앱 안 창을 띄워 사용자의 답을 기다린다.
// 화면이 멈췄을 때만 맥 기본 창(confirmLeave)으로 묻는다. 닫기로 정하면 화면의 beforeunload 막음은 will-prevent-unload에서 넘긴다.
let appQuitting = false;
app.on('before-quit', () => { appQuitting = true; });
// 12-02 F190·F191: 「계속 편집」으로 종료가 취소되면 「다시 시작해 업데이트」도 취소한다(설치기·도우미는 will-quit에서만 뜬다).
function quitCancelled() { appQuitting = false; try { appUpdaterInstance?.quitCancelled?.(); } catch {} }
function guardWindowClose(target, nativeOptions) {
  const state = { approved: false, asking: false };
  const finish = quitting => {
    state.approved = true;
    if (target.isDestroyed()) return;
    target.close();
    if (quitting) setImmediate(() => app.quit());
  };
  target.on('close', event => {
    if (state.approved) return;
    const contents = target.webContents;
    if (!contents || contents.isDestroyed() || contents.isCrashed()) return;
    event.preventDefault();
    if (state.asking) return;
    state.asking = true;
    const quitting = appQuitting;
    const timeout = ms => new Promise(resolve => setTimeout(() => resolve('timeout'), ms));
    // 12-02 F167: 그림 미저장은 묻지 않는다(자동 저장·「이어서 하기」를 믿음) — 대신 묻기 전에 기다리던 자동 저장을 바로 쓴다(최대 1.2초).
    const probe = contents.executeJavaScript(`(async () => {
      const saved = await Promise.race([window.fiveEFlushAutosave?.(), new Promise(resolve => setTimeout(() => resolve(false), 1200))]);
      if (saved === false) return null;
      return typeof window.fiveEHasUnsaved === "function" ? Boolean(window.fiveEHasUnsaved()) : null;
    })()`, true).catch(() => 'timeout');
    void Promise.race([probe, timeout(2000)]).then(async unsaved => {
      if (unsaved === false) return 'close';
      if (unsaved === true) return contents.executeJavaScript('window.fiveEAskClose()', true).catch(() => 'native');
      return 'native';
    }).then(answer => {
      state.asking = false;
      if (target.isDestroyed()) return;
      if (answer === 'close') return finish(quitting);
      if (answer === 'native') {
        // 저장 완료를 확인하지 못했거나 앱 확인 창을 띄울 수 없을 때 맥 기본 창으로 묻는다.
        if (confirmLeave(target, nativeOptions) !== 1) { quitCancelled(); return; }
        state.approved = true;
        if (!target.isDestroyed()) target.destroy();
        if (quitting) setImmediate(() => app.quit());
        return;
      }
      quitCancelled();
    });
  });
  return state;
}

// 폴더 경로는 기기 안에만 보관하고 시험지에는 내보내지 않는다.
const authorConfig=()=>path.join(app.getPath('userData'),'authoring-local.json');
function authorPrefs(){
  try{return JSON.parse(fs.readFileSync(authorConfig(),'utf8'))}
  catch(e){if(e.code==='ENOENT')return {};throw e}
}
function saveAuthorPrefs(prefs){fs.writeFileSync(authorConfig(),JSON.stringify(prefs),{mode:0o600})}
function folderKey(id){
  if(typeof id!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(id))throw Error('시험지 번호를 확인해 주세요.');
  return 'project:'+id;
}
function checkedDirectory(dir){
  const real=fs.realpathSync(dir);
  if(real!==dir||!fs.statSync(real).isDirectory())throw Error('폴더를 다시 연결해 주세요.');
  return real;
}
function checkFolders(prefs){
  const all=Object.keys(prefs).filter(k=>k.startsWith('project:')).map(k=>prefs[k]);
  const clean=d=>path.resolve(d).normalize('NFC').toLowerCase()+path.sep;
  for(const a of all)if(a.ref)for(const b of all)if(b.work){
    if(clean(a.ref).startsWith(clean(b.work))||clean(b.work).startsWith(clean(a.ref)))
      throw Error('레퍼런스와 작업 폴더는 서로 포함되지 않는 별도 폴더로 지정해 주세요.');
  }
}
async function authorFolder(id,action,file,rel){
  const key=folderKey(id);
  let selected;
  if(action==='work'){
    const r=await dialog.showOpenDialog(win,{title:'시험지 작업 폴더 선택',properties:['openDirectory','createDirectory']});
    if(r.canceled)return null;
    selected=fs.realpathSync(r.filePaths[0]);
  }
  const prefs=authorPrefs(),item=prefs[key]??={};
  if(action==='reference'){
    if(!file||!rel||!path.isAbsolute(file))throw Error('레퍼런스 폴더를 다시 선택해 주세요.');
    const parts=rel.split('/');
    if(parts.length<2||parts.some(p=>!p||p==='.'||p==='..'))throw Error('폴더 위치를 확인해 주세요.');
    let dir=file;
    for(let n=1;n<parts.length;n++)dir=path.dirname(dir);
    if(path.basename(dir).normalize()!==parts[0].normalize())throw Error('폴더 이름을 확인해 주세요.');
    item.ref=fs.realpathSync(dir);
  }else if(selected)item.work=selected;
  else if(action==='unlink')delete item.work;
  else if(action==='forget')delete item.ref;
  else if(action!=='status')throw Error('지원하지 않는 폴더 작업입니다.');
  if(action!=='status'){checkFolders(prefs);saveAuthorPrefs(prefs)}
  return {work:item.work?path.basename(item.work):'',ref:item.ref?path.basename(item.ref):''};
}
handleTrustedIpc('author:folder',(_e,...args)=>authorFolder(...args));
handleTrustedIpc('author:save',async(_e,id,name,bytes)=>{
  const key=folderKey(id);
  if(typeof name!=='string'||!/^([^./\\:\x00-\x1f])[^/\\:\x00-\x1f]*\.(5e|html|png|webp|jpg|hwpx?)$/i.test(name)||!(bytes instanceof Uint8Array))throw Error('저장할 파일을 확인해 주세요.');
  if(!authorPrefs()[key]?.work&&!await authorFolder(id,'work'))return null;
  const prefs=authorPrefs();checkFolders(prefs);
  const dir=checkedDirectory(prefs[key].work);
  const {name:stem,ext}=path.parse(name);
  for(let n=0;n<1000;n++){
    const label=stem+(n?' ('+n+')':'')+ext;
    try{fs.writeFileSync(path.join(dir,label),bytes,{flag:'wx',mode:0o600});return {name:label,folder:path.basename(dir)}}
    catch(e){if(e.code!=='EEXIST')throw Error('작업 폴더에 저장할 수 없어요. 쓰기 권한을 확인해 주세요.')}
  }
  throw Error('다른 파일 이름을 사용해 주세요.');
});

// 녹음은 메모리에서만 처리한다. 사용자 요청 직후 본창의 오디오 입력만 허용한다.
let micUntil=0,voiceEngine=null,transcribing=false;
handleTrustedIpc('author:mic',async()=>{
  const cli=['/opt/homebrew/bin/whisper-cli','/usr/local/bin/whisper-cli','/usr/bin/whisper-cli'].find(f=>fs.existsSync(f));
  if(!cli){
    await dialog.showMessageBox(win,{type:'info',message:'음성 입력 준비',detail:'이 Mac에 whisper.cpp를 설치한 뒤 다시 눌러 주세요. Homebrew를 사용한다면 터미널에서 brew install whisper-cpp 를 실행하세요.'});
    return false;
  }
  const prefs=authorPrefs();
  const home=app.getPath('home');
  let model=require('./voice-model.cjs').findVoiceModel(prefs.model,[
    path.join(app.getPath('userData'),'models'),path.join(home,'.cache','whisper'),
    path.join(home,'.cache','whisper.cpp'),'/opt/homebrew/share/whisper-cpp','/usr/local/share/whisper-cpp',
    app.getPath('downloads')
  ]);
  if(!model){
    const {response}=await dialog.showMessageBox(win,{type:'info',message:'한국어 받아쓰기 모델이 필요합니다',
      detail:'Whisper 다국어 모델 ggml-base.bin(약 148 MB)을 다운로드 폴더에 저장한 뒤 마이크를 다시 누르세요. 이미 받은 모델은 직접 선택할 수 있습니다.',
      buttons:['모델 다운로드 페이지','파일 직접 선택','취소'],cancelId:2,defaultId:0});
    if(response===0)await shell.openExternal('https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-base.bin');
    if(response!==1)return false;
    const r=await dialog.showOpenDialog(win,{title:'받아쓰기용 Whisper 모델 선택',properties:['openFile'],filters:[{name:'Whisper 모델',extensions:['bin']}]});
    if(r.canceled)return false;
    model=r.filePaths[0];
  }
  if(process.platform==='darwin'&&!await require('electron').systemPreferences.askForMediaAccess('microphone'))throw Error('시스템 설정에서 5E 마이크 권한을 허용해 주세요.');
  if(model!==prefs.model)saveAuthorPrefs({...authorPrefs(),model});
  voiceEngine={cli,model};micUntil=Date.now()+12000;
  return true;
});
function dictateLocal({cli,model},wav){
  return new Promise((resolve,reject)=>{
    const child=execFile(cli,['-m',model,'-l','ko','-nt','-np','-otxt','-of','-','-f','-'],{timeout:90000,maxBuffer:256000},(err,out)=>{
      if(err)return reject(Error('받아쓰기에 실패했습니다. 모델 파일을 확인해 주세요.'));
      resolve(out.trim().replace(/\s+/g,' '));
    });
    child.stdin.on('error',()=>{});child.stdin.end(wav);
  });
}
handleTrustedIpc('author:dictate',async(_e,wav)=>{
  if(!voiceEngine||transcribing||!(wav instanceof Uint8Array)||wav.length<44||wav.length>4200000)throw Error('녹음 길이를 확인해 주세요.');
  transcribing=true;
  try{return await dictateLocal(voiceEngine,wav)}finally{transcribing=false}
});
function allowMic(contents,details,check){
  if(Date.now()>micUntil||!win||contents!==win.webContents||details?.isMainFrame===false)return false;
  const audio=check?details?.mediaType==='audio':details?.mediaTypes?.length===1&&details.mediaTypes[0]==='audio';
  const expected=pathToFileURL(path.join(__dirname,'..','index.html')).href;
  if(!audio||!isTrustedIpcSender({sender:contents,senderFrame:contents.mainFrame},win,expected))return false;
  return true;
}
// 1.7.3 보안 점검: 권한 처리기가 없어 기본값(모두 허용)이었다 — 화면에 끼어든 내용이 카메라·마이크·위치·바깥 프로그램 열기
// (openExternal) 등을 묻지 않고 받을 수 있었다. 5E가 쓰지 않는 위험 권한만 막는다(클립보드·전체 화면·글꼴·파일 저장·알림은 그대로).
const DENIED_PERMISSIONS = new Set(["media", "geolocation", "openExternal", "midi", "midiSysex", "hid", "serial", "usb", "display-capture",
  "idle-detection", "mediaKeySystem", "pointerLock", "keyboardLock", "speaker-selection", "window-management", "top-level-storage-access", "storage-access"]);
function lockDownSessionPermissions(target) {
  if (!target?.setPermissionRequestHandler) return;
  target.setPermissionRequestHandler((contents, permission, callback, details) => callback(!DENIED_PERMISSIONS.has(permission)||(permission==="media"&&allowMic(contents,details,false))));
  target.setPermissionCheckHandler?.((contents, permission, origin, details) => !DENIED_PERMISSIONS.has(permission)||(permission==="media"&&allowMic(contents,details,true)));
  target.setDevicePermissionHandler?.(() => false);
}
app.on("web-contents-created", (_event, contents) => {
  // 칸 분리 창 등 모든 창: webview 끼우기를 막는다. 칸 분리 자식 창은 아래 did-create-window에서 이동·새 창도 막는다.
  contents.on("will-attach-webview", event => event.preventDefault());
});
app.whenReady().then(() => {
  if (!singleInstance) return;
  try { const { session } = require("electron"); if (session) { lockDownSessionPermissions(session.defaultSession); lockDownSessionPermissions(session.fromPartition("persist:5e-exam-workspace")); } } catch (error) { console.error("permission lockdown failed", error); }
  installAppMenu();
  if (process.platform === "darwin" && app.dock) app.dock.setIcon(APP_ICON_PATH);
  createWindow();
  // PATHFIX: codex 위치를 미리 찾아 둔다(결과는 ai-turns.log에 codex-resolve로 남는다). 첫 AI 요청이 셸 검색 3초를 기다리지 않게.
  setTimeout(() => { void codexBinary.resolve().catch(() => {}); }, 1500).unref?.();
});
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
// 서버는 창이 모두 닫힌 뒤(will-quit)에 멈춘다 — 닫기 확인에서 「계속 편집」을 고르면 종료가 취소되므로 before-quit에서 멈추면 안 된다.
app.on("will-quit", stopServer);
app.on("will-quit", () => harnessAgent.stop());
app.on("will-quit", () => antigravityAgent.stop());
app.on("will-quit", () => claudeAgent.stop());
app.on('will-quit',()=>{ if (examServerPromise) void examServerPromise.then(host=>host.close()).catch(()=>{}); });

module.exports = { createSmokeFixtureTurn, isValidSmokeFixtureRequest, shortcutModifiersForPlatform, resolveDesktopEntryResource, createDesktopEntryProtocolHandler, resolveSmokeStateModuleUrl };
