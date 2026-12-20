import {FORMAT,WORKFLOWS,TYPES,PRESETS,STYLES,KINDS,targetDisplay,uid,clone,copyTree,block,newQuestion,applyPreset,parentOptions,tableCovered,cellValue,mergeCells,migrate,fromLegacy,validate,jsonSize,STORE_LIMIT_MB,duplicateQuestion,isBlankQuestion,formOf,formLosses} from './model.js';
import {workflowOf,questionTitle,questionSubtitle,TITLES,previewHtml,columnPreview} from './views.js';
import {renderNav,renderExams,renderExam,setFrameNames,isBlank} from './pool-views.js';
import {applyFrame,goalOf,frameOf,frameKey,openRegister,openNewExam,openFramePicker} from './exam-flow.js';
import {placeState,checkMarkup} from './exam-place.js';
import {examPlan} from './exam-layout.js';
import {pickState,renderStep2,fillStep2,refreshCart,poolEntries,editMeta,normTag,tagPopMarkup,menuMarkup} from './exam-pick.js';
import {renderLibraryView,installLibraryView,closeViewer,libState,past as pastData,loadPast} from './library-view.js';
import {installSessionView} from './session-view.js?v=1214-sessions';
import {loadPastQuestions} from './past-data.js';
import {createCardEditor,clearPastBusy} from './card-editor.js';
import {busyHtml,pastBusyHtml,store as cardStore} from './card-shared.js';
import {saveOut,savedText,desktopFiles} from './save-out.js';
import {readSheetFile,buildSheetProject,examBundle,projectFileName,SHEET_FILE_ACCEPT} from './sheet-file.js';
import {newExam,examById,examOf,libraryQuestions,addToExam,removeFromExam,moveInExam,dropBeforeIndex,renumberExam,POOLS,poolOf,poolQuestions,EXAM_STATUS,TRASH_DAYS} from './exams.js';
import {sheetQuestions,trashGroup,restoreExam,workbenchCopy,trashQuestions,dropQuestion,restoreQuestion,QUESTION_LIMIT} from './question-ops.js';
import {applyTextEdit} from './text-sync.js';
import {loadImage} from './image-load.js';
import {exportExcel,importExcel,keepAppOnly} from './excel.js';
import {handoffSnapshot,skeletonKey} from './handoff.js';
import {forHancom} from './hancom-file.js';
import {createSheetGrid} from './grid.js';
import {applyGridValues,columnName} from './grid-model.js';
import {ROWS,fieldValue,writeField,applyVerticalValues} from './vertical.js';
import {ensureAuthoring,syncRevision,restoreRevision,makeRequest,classifyResponse,storeProposal,applyProposal,rejectProposal,proposalChanges,recordReview,recordConversation,previewStructure,labelOf} from '../authoring/session.js';
import {AXIS_LABEL} from '../authoring/schema.js';
import {reviewVersion} from '../authoring/review-version.js';
import {questionFromShape,reshapeQuestion,relabelMaterials,adoptBoxMaterial,FORMS,STRUCTS} from './templates.js';
import {createNewQuestionDialog,DEFAULT_SHAPE,lastFrame} from './new-question.js';
import {validateStandard,standardFor,copyStandard,KICE_STANDARD,KICE_ID,exportStandard as exportStandardText,importStandard} from './typeset-standard.js';
import {createTypesetter} from './typeset.js?v=1018-card';
import {ask,openStaticConfirm} from './ask-dialog.js';
import {createIdeaBoard,renderIdeasList,newBoard,nextBoardTitle,boardMeta,ideaIcon} from './idea-board.js';
import {qIcon,questionState,progressOf} from './status-icons.js';
import {renderParts,applyPartChange,movePart} from './parts-view.js';
import {loadStandards} from './standards-data.js';
import {findById,migrateForms,migrateStandards} from './builtin-ids.js';
import {fillCsatFormHead,csatHeading} from './csat-form-head.js';
let grid=null,future=[];
let handoffRequest=null;
import {createPdfRuntimeLoader} from '../../../js/pdf-library/runtime-loader.js?v=1.7.0-four-session-integration';
import {recordPaneListeners,initPaneDetach} from './pane-detach.js?v=1105';
import {mountClipboard,clipOpenKey} from '../../../js/clipboard-view.js?v=1.7.0-four-session-integration';
import {IS_MAC,keyLabel,localizeShortcutLabels} from '../../../js/platform.js?v=1.7.0-four-session-integration';
import {mountElapsedClock} from '../../../js/loading/elapsed-clock.js?v=1.7.0-four-session-integration';
import {sheetLoader,rememberSheet} from './sheet-loading.js';
import {initAiJobsTop} from './ai-jobs-top.js';
// 설치형(file://)은 출처가 열리지 않아 location.origin으로 보낸 신호가 버려진다 — 그때는 '*'로 보내고, 받을 때는 부모 창에서 왔는지로 가린다.
const FILE_MODE=location.protocol==='file:',OWN=FILE_MODE?'*':location.origin,fromOwn=e=>FILE_MODE?e.source===window.parent:e.origin===location.origin;
const $=s=>document.querySelector(s),E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),labels=['①','②','③','④','⑤'];
const options=(values,value)=>values.map(v=>`<option ${v===value?'selected':''}>${E(v)}</option>`).join('');
const demo=new URLSearchParams(location.search).has('example'),embedded=window.parent!==window;
// 5E 안에서 열리면 5E 아래 막대를 덮으므로, 이 상태 줄 오른쪽에 5E 버전을 둔다(버그 신고는 맨 위 줄 ? 옆, 11-05).
// 12-10 E-11: 1.8.0 판에서는 「5E v1.7.3」이 아니라 「Preview 1.8.0」(본체 하네스 아래 줄과 같은 글). 출시 판 번호가 정해지면 본체 data-release-version과 함께 고친다.
const PREVIEW_LABEL='Preview 1.8.0';
if(embedded){const n=document.getElementById('host-version');if(n){n.textContent='5E '+PREVIEW_LABEL;n.hidden=false;}
  // 하네스가 켜져 있으면(본체 html.harness-on) 아래 줄은 본체 하네스 아래 줄과 같은 한 벌 — 왼쪽 상태 · 가운데 저작권 · 오른쪽 Preview 1.8.0.
  // 저작권 글은 본체 아래 줄에서 그대로 읽어 온다(따로 적지 않음).
  try{const host=window.parent.document.documentElement;const sync=()=>{const on=host.classList.contains('harness-on');document.documentElement.classList.toggle('hx-host',on);document.documentElement.classList.toggle('hx-tool',host.classList.contains('harness-tool'));if(n)n.textContent=on?PREVIEW_LABEL:'5E '+PREVIEW_LABEL;
      const copy=document.querySelector('footer .footer-copy'),src=window.parent.document.querySelector('body>.app-footer .app-footer-copyright');if(copy){copy.textContent=src?.textContent.trim()||'';copy.hidden=!on||!copy.textContent;}};
    sync();new MutationObserver(sync).observe(host,{attributes:true,attributeFilter:['class']});}catch{}}
if(demo){$('.brand-page').hidden=false;$('.brand-page').textContent='구조 예제';$('.brand-page').title='실제 문항과 별도 공간에 저장하는 편집 연습 예제입니다.';}
if(embedded)$('[data-change-summary]').hidden=true;
// 공개 프리뷰(/preview/…)는 정식 사이트와 같은 원점이라 저장소 이름에 '5e.preview:'를 붙여 분리한다(js/preview-storage.js channelStore와 같은 규칙).
// 루트(로컬 실행)는 지금까지 쓰던 이름 그대로 — 사용자가 로컬에 만든 문항이 그대로 보인다.
const CHANNEL=/^\/preview(?:\/|$)/.test(location.pathname)?'5e.preview:':'';
let database=null,revision=0,saveQueue=Promise.resolve(),saveStamp=0,saveBlocked=false,history=[],editKey='',cellNode=null,pending=null,imageTarget=null,selection=null,activeTab='composition',sourceTab='standards',sourceTarget='question',doc=null,page=1,sourceSeq=0,selectedStandard=null;
let data={format:FORMAT,questions:[],documents:[],exams:[],ideas:[],trash:{questions:[],exams:[]}},current=null,standards=null;
// 아래 상태 막대. 빨간 글(오류)은 6초 뒤 지운다 — 그 사이 다른 문장이 오면 그 문장을 둔다.
let statusTimer=0;
// 오래 걸리는 일의 진행 표시: '…'로 끝나는 진행 문장(자동 저장 「저장 중…」 제외)이 오면 방금 누른 단추를
// 폭 그대로 고리로 바꾸고 상태 막대 앞에도 고리를 단다. 끝·실패 문장이 오면(또는 1분 뒤) 원래대로 돌린다.
let pressed=null,pressedAt=0,busyButton=null,busyTimer=0;
for(const type of ['pointerdown','keydown'])document.addEventListener(type,e=>{if(type==='keydown'&&e.key!=='Enter'&&e.key!==' ')return;const b=e.target.closest?.('button,label[for]');if(b){pressed=b;pressedAt=performance.now();}},true);
function releaseBusy(){clearTimeout(busyTimer);if(!busyButton)return;const b=busyButton;busyButton=null;if(b.dataset.busyLabel!==undefined){b.innerHTML=b.dataset.busyLabel;delete b.dataset.busyLabel;}b.removeAttribute('aria-busy');b.style.minWidth='';}
function markBusy(message){
  const busy=/…$/.test(message)&&message!=='저장 중…';$('#status').dataset.busy=String(busy);
  if(!busy){releaseBusy();return;}
  const b=pressed&&performance.now()-pressedAt<1500&&pressed.isConnected?pressed:null;
  if(!b||b===busyButton||b.hasAttribute('aria-busy'))return;
  releaseBusy();busyButton=b;b.style.minWidth=b.offsetWidth+'px';b.dataset.busyLabel=b.innerHTML;b.setAttribute('aria-busy','true');b.innerHTML=busyHtml(message.replace(/…$/,''));
  busyTimer=setTimeout(releaseBusy,60000);}
// 끝·실패 알림 카드(오른쪽 아래, 5E 「AI 완료」 알림과 같은 자리·모양): 진행 표시가 끝났을 때와 오류일 때 띄운다.
// 끝은 4초, 실패는 7초 뒤 사라진다. 카드는 누르기를 막지 않는다(밑의 단추를 그대로 누를 수 있게). 아래 상태 줄 문장은 그대로 남긴다.
let noticeTimer=0;
function notice(message,error=false){
  let n=document.getElementById('ep-notice');
  if(!n){n=document.createElement('div');n.id='ep-notice';n.setAttribute('role','status');n.setAttribute('aria-live','polite');n.innerHTML='<i aria-hidden="true"></i><p></p>';document.body.append(n);}
  clearTimeout(noticeTimer);n.dataset.error=String(error);n.querySelector('i').textContent=error?'!':'✓';n.querySelector('p').textContent=message;n.hidden=false;n.classList.remove('in');void n.offsetWidth;n.classList.add('in');
  noticeTimer=setTimeout(()=>{n.hidden=true;},error?7000:4000);}
let lastProgress=false;
// 11-20(MISC172): 아래 상태 줄은 사용자 동작 안내(예: 「그림을 비웠습니다」)와 자동 저장 안내(「저장 중…」「저장됨 · 시각」)가 한 자리를 같이 쓴다.
// 동작 안내는 mutate→remember가 「저장 중…」을 띄운 바로 뒤에 나오지만, 0.3초 뒤 저장이 끝나며 「저장됨」(그리고 다시 그리기가 부른 저장의 「저장 중…」)이
// 같은 자리를 덮어 읽기 전에 사라졌다. 이제 동작 안내는 2.5초 동안 붙들고, 그 사이 온 자동 저장 안내는 맨 마지막 것만 붙들기가 끝난 뒤 보인다.
// 다른 동작 안내·오류는 붙들기와 상관없이 바로 바꾼다. 저절로 나오는 안내(background)는 자동 저장 안내처럼 기다린다.
const STATUS_HOLD_MS=2500,isSaveStatus=m=>m==='저장 중…'||/^저장됨 · /.test(m);
// background: 사용자가 누른 일이 아닌 저절로 나오는 안내(예: 조판 창을 다시 그림). 붙들기 중이면 자동 저장 안내처럼 기다렸다가 보인다
// (자동 저장 안내보다 먼저 — 붙들기가 끝나면 그 안내가 이어서 2.5초 붙들린다).
let statusHeld='',statusHeldUntil=0,statusHoldTimer=0,statusDeferred=null;
function status(message,error=false,opts={}){
  const save=isSaveStatus(message);
  if(!error&&(save||opts.background)&&statusHeld&&performance.now()<statusHeldUntil&&$('#status').textContent===statusHeld&&$('#status').dataset.error!=='true'){
    if(!(save&&statusDeferred&&!isSaveStatus(statusDeferred.message)))statusDeferred={message,opts};
    clearTimeout(statusHoldTimer);
    statusHoldTimer=setTimeout(()=>{const d=statusDeferred,held=statusHeld;statusDeferred=null;statusHeld='';if(d&&$('#status').textContent===held&&$('#status').dataset.error!=='true')status(d.message,false,d.opts);},Math.max(0,statusHeldUntil-performance.now())+20);
    return;}
  if(!save){clearTimeout(statusHoldTimer);statusDeferred=null;statusHeld=message&&!error?message:'';statusHeldUntil=statusHeld?performance.now()+STATUS_HOLD_MS:0;}
  showStatus(message,error,opts);}
function showStatus(message,error=false,{keep=false}={}){clearTimeout(statusTimer);const progress=/…$/.test(message)&&message!=='저장 중…',finishing=lastProgress&&!progress&&!/^저장됨/.test(message);lastProgress=progress;$('#status').textContent=message;$('#status').dataset.error=String(error);markBusy(error?'':message);
  if(error||finishing)notice(message,error);
  if(error&&!keep)statusTimer=setTimeout(()=>{if($('#status').textContent!==message)return;$('#status').textContent='';$('#status').dataset.error='false';},6000);}
// 자료 열람 상태 문장: 라이브러리 칸에 붙어 있을 때는 칸 안 줄 대신 아래 상태 막대로 보낸다(오류는 빨간 글).
function sourceSay(message,error=false){$('#source-status').textContent=message;if($('#sources').classList.contains('docked'))status(message,error);}
function checkpoint(key=''){future=[];if(key&&editKey===key)return;history.push(copyTree(data));if(history.length>10)history.shift();editKey=key;$('#undo').disabled=false;$('#redo').disabled=true;}
// validated: 방금 validate(data)를 통과한 경우(mutate·불러오기) 다시 검사하지 않는다(문항이 많으면 입력마다 수십 ms).
function remember({validated=false}={}){
  if(!validated)try{validate(data);}catch(e){status(e.message,true);return;}
  // 저장은 입력이 멈춘 뒤 0.3초에 한 번(클릭·입력하는 순간 문항 전체를 저장소에 쓰느라 화면이 멈추지 않게). 창을 닫으면 바로 저장.
  if($('#status').dataset.error!=='true')status('저장 중…');clearTimeout(saveTimer);saveTimer=setTimeout(flushSave,300);}// 빨간 오류 안내는 저장 안내가 덮지 않는다
// 창을 닫거나 새로고침하면 보통 저장(IndexedDB)은 끝나지 못해 닫기 직전 0.3초의 입력이 사라졌다(M14, 크롬·사파리 모두 재현.
// 닫는 순간 연 IndexedDB 쓰기도 커밋되지 않는다). 닫을 때는 바로 써지는 localStorage에 아직 저장 안 된 문항만 남기고,
// 다음에 열 때 그 사이 다른 창이 저장하지 않았으면(판 번호가 그대로면) 이어 받는다. 4 MB를 넘으면(그림이 큰 문항) 남기지 않는다.
const UNLOAD_KEY=CHANNEL+'5e-exampool-unload';let dirtyIds=new Set(),dirtyAll=false;
function markDirty(only){if(only)dirtyIds.add(only.id);else dirtyAll=true;}
// 11-11: 설치판은 저장소(IndexedDB)에 더해 ~/Documents/5E/출제/자동 저장/최근.json 에도 쓴다(2초 모아서, 10분마다 백업 한 벌).
// 앱 저장소가 지워지거나 깨져도 다음에 열 때 이 파일에서 되살린다.
// 11-11 사용자: 아무것도 적지 않은 문항 카드는 저장하지 않는다. 시험지에 담긴 것과 지금 쓰고 있는 카드는 남긴다(쓰다 만 카드가 사라지지 않게).
function persistable(value){const used=new Set(value.exams.flatMap(e=>e.items));const keep=value.questions.filter(q=>!isBlank(q)||used.has(q.id)||q.id===current?.id);
  return keep.length===value.questions.length?value:{...value,questions:keep};}
let fileTimer=0;
function writeFileSave(){fileTimer=0;const files=desktopFiles();if(!files||demo||!data)return;
  try{const text=JSON.stringify({...persistable(data),_revision:revision,_savedAt:new Date().toISOString()});void files.autosave(text).catch(e=>console.warn('[5E_exam] 파일 자동 저장 실패',e));}catch(e){console.warn('[5E_exam] 파일 자동 저장 실패',e);}}
function queueFileSave(){if(!desktopFiles()||demo)return;clearTimeout(fileTimer);fileTimer=setTimeout(writeFileSave,2000);}
window.addEventListener('pagehide',()=>{if(fileTimer){clearTimeout(fileTimer);writeFileSave();}});
let saveTimer=0;window.addEventListener('pagehide',()=>{if(!saveTimer)return;clearTimeout(saveTimer);
  if(!saveBlocked&&!demo)try{const json=JSON.stringify({base:revision,at:Date.now(),...(dirtyAll?{all:data}:{questions:data.questions.filter(q=>dirtyIds.has(q.id))})});
    if(json.length<4e6)localStorage.setItem(UNLOAD_KEY,json);}catch{}
  flushSave({now:true});});
function flushSave({now=false}={}){saveTimer=0;
  const stamp=++saveStamp,run=()=>new Promise((resolve,reject)=>{
    if(stamp!==saveStamp){resolve();return;}
    if(!database||saveBlocked){reject(Error('자동 저장을 사용할 수 없습니다. 엑셀로 내려받아 보관하세요.'));return;}
    // 다른 창 저장 확인은 작은 판 번호('rev')만 읽는다(예전엔 저장마다 문항 전체(그림 포함 수십 MB)를 읽어 풀었다). 'rev'가 없는 예전 저장은 문항에서 읽는다.
    // 넣을 때 복제하지 않고 지금 데이터를 바로 넣는다(put이 그 자리에서 복사한다).
    const tx=database.transaction('state','readwrite'),store=tx.objectStore('state'),r=store.get('rev');let failure;
    const write=stored=>{const saved=persistable(data);if((stored||0)!==revision){failure=Error('다른 창에서 수정했습니다. 이 창의 입력은 엑셀로 내려받아 보관하고 다시 열어주세요.');saveBlocked=true;tx.abort();return;}store.put({...saved,_revision:revision+1},'draft');store.put(revision+1,'rev');};
    r.onsuccess=()=>{if(r.result!==undefined){write(r.result);return;}const d=store.get('draft');d.onsuccess=()=>write(d.result?._revision);};
    tx.oncomplete=()=>{revision++;if(stamp===saveStamp&&!saveTimer){dirtyIds.clear();dirtyAll=false;}resolve();};tx.onerror=tx.onabort=()=>reject(failure||tx.error||Error('저장 공간이 부족합니다. 엑셀로 내려받아 보관하세요.'));
  });
  if(now){const direct=run();saveQueue=saveQueue.then(()=>direct,()=>direct);}else saveQueue=saveQueue.catch(()=>{}).then(run);
  void saveQueue.then(()=>{queueFileSave();if(stamp===saveStamp&&$('#status').dataset.error!=='true')status('저장됨 · '+new Date().toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'}));}).catch(e=>status(e.message,true));
}
// 11-15(사용자 승인 4): 시험 종료한 시험지 화면에서는 고치기(순서·빼기·틀·여백 등)를 막는다 — 상태 바꾸기·복제·내보내기만(allowLocked로 감싼 것).
let allowLocked=false;const withLocked=fn=>{allowLocked=true;try{return fn();}finally{allowLocked=false;}};
function mutate(fn,{render=true,key='',record=true}={}){
  {const le=view.name==='exam'&&view.examId?examById(data,view.examId):null;if(le&&le.status==='ended'&&!allowLocked&&render!==false){/* 조판 자동 저장 같은 안 보이는 저장(render:false)은 막지 않는다 */status(`「${le.title}」은(는) 시험이 끝난 시험지라 고칠 수 없습니다 — 위 띠에서 「출제 중으로 되돌리기」나 「시험지 복제」를 누르세요.`,true);return false;}}
  const only=key.startsWith('card:')?current:null;// 카드 입력은 그 문항만 바뀐다 → 그 문항만 검사
  const selectedId=current?.id,historyBefore=history.slice(),added=record!==false&&(!key||editKey!==key),before=added?null:only&&data.questions.includes(only)?{i:data.questions.indexOf(only),q:clone(only)}:copyTree(data),redoBefore=future;try{if(record!==false)checkpoint(key);/* record:false = 되돌리기 기록을 남기지 않는 저장(조판 자동 저장, 사용자 12-01) */const completed=completeKeys(only&&data.questions.includes(only)?only:null);fn();{const touched=only&&data.questions.includes(only)?only:current&&data.questions.includes(current)?current:null;if(touched)touched.updatedAt=new Date().toISOString();}/* 11-11: 고친 날짜(정렬용) */markDirty(only&&data.questions.includes(only)?only:null);demoteEdited(completed);validate(data,{only:only&&data.questions.includes(only)?only:null});if(render)renderAll();else queueSync();remember({validated:true});queueAuthoringSync();return true;}catch(e){const rollback=added?history.pop():before;if(rollback?.q){data.questions[rollback.i]=rollback.q;current=data.questions.find(q=>q.id===selectedId)||data.questions[0]||null;}else if(rollback){data=rollback;current=data.questions.find(q=>q.id===selectedId)||data.questions[0]||null;}future=redoBefore;history=historyBefore;$('#undo').disabled=!history.length;$('#redo').disabled=!future.length;editKey='';if(render)renderAll();status(e.message,true);return false;}}
let typesetStandards=[],typesetForms=[];
// 시험지 양식(학교 양식 파일 그대로): {id,name,fileName,encrypted,bytes,structure,standardId,createdAt}. 같은 state 저장소 'typesetForms' 칸.
async function saveTypesetForms(list){typesetForms=list;await new Promise((resolve,reject)=>{const t=database.transaction('state','readwrite');t.objectStore('state').put(typesetForms,'typesetForms');t.oncomplete=resolve;t.onerror=()=>reject(t.error);});return typesetForms;}
// 조판 기준 저장(성취기준 standards와 다른 것): 수능 틀은 내장이라 저장하지 않는다.
async function saveTypesetStandards(list){typesetStandards=list.filter(s=>s.id!=='kice').map(s=>{validateStandard(s);return s;});
  await new Promise((resolve,reject)=>{const t=database.transaction('state','readwrite');t.objectStore('state').put(typesetStandards,'typesetStandards');t.oncomplete=resolve;t.onerror=()=>reject(t.error);});return typesetStandards;}
async function boot(){try{
  database=await new Promise((resolve,reject)=>{const r=indexedDB.open(CHANNEL+(demo?'5e-exampool-structure-demo':'5e-exampool-structure'),2);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('state'))r.result.createObjectStore('state');if(!r.result.objectStoreNames.contains('backups'))r.result.createObjectStore('backups');};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('다른 문항 창을 닫고 다시 열어주세요.'));});
  // 조판 기준 목록(10-22): 새 저장소를 만들면 DB 판을 올려야 하고 열린 다른 창이 막히므로, 같은 state 저장소의 'typesetStandards' 칸에 둔다.
  try{typesetStandards=(await new Promise((resolve,reject)=>{const r=database.transaction('state').objectStore('state').get('typesetStandards');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);})||[]).filter(s=>{try{return validateStandard(s);}catch{return false;}});typesetStandards=migrateStandards(typesetStandards);}catch{typesetStandards=[];}
  // 저장소 계속 보관 요청(10-22): 브라우저가 오래 안 쓴 사이트 자료(문항·양식)를 지우지 않게. 거절돼도 그대로 쓴다.
  try{navigator.storage?.persist?.().catch(()=>{});}catch{}
  try{typesetForms=(await new Promise((resolve,reject)=>{const r=database.transaction('state').objectStore('state').get('typesetForms');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);})||[]).filter(f=>f&&f.id&&f.bytes);typesetForms=migrateForms(typesetForms);}catch{typesetForms=[];}
  let raw=await new Promise((resolve,reject)=>{const r=database.transaction('state').objectStore('state').get('draft');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);}),copied=false;
  if(!raw&&!demo){
    const available=await indexedDB.databases?.()||[];
    if(available.some(d=>d.name===CHANNEL+'5e-exampool-sheet-concept')){const oldDB=await new Promise((resolve,reject)=>{const r=indexedDB.open(CHANNEL+'5e-exampool-sheet-concept');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});try{raw=await new Promise((resolve,reject)=>{const r=oldDB.transaction('state').objectStore('state').get('draft');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});copied=!!raw;}finally{oldDB.close();}}
    if(!raw&&available.some(d=>d.name===CHANNEL+'5e-exampool')){const {listQuestions,listResources}=await import('../../../js/exampool-store.js?v=1.7.0-four-session-integration'),qs=await listQuestions(),docs=await listResources();if(qs.length){raw={format:FORMAT,questions:qs.map(fromLegacy),documents:docs.map(d=>({id:d.id,name:d.title,kind:d.kind==='교과서'?'textbooks':'references',mime:d.mime,data:`data:${d.mime};base64,${d.base64}`,pages:d.pages}))};copied=true;}}
  }
  // 11-11: 설치판 파일 자동 저장에서 되살리기 — 앱 저장소가 비었거나 파일이 더 새것(판 번호가 큼)이면 파일을 쓴다.
  let fromFile=false,storedRev=0;
  if(!demo&&desktopFiles()){try{storedRev=await new Promise((resolve,reject)=>{const r=database.transaction('state').objectStore('state').get('rev');r.onsuccess=()=>resolve(r.result||0);r.onerror=()=>reject(r.error);});
    const {text}=await desktopFiles().readLatest();if(text){const saved=JSON.parse(text);if(saved?.format&&Array.isArray(saved.questions)&&(!raw||(saved._revision||0)>(raw._revision||0))){raw=saved;copied=false;fromFile=true;}}}catch(e){console.warn('[5E_exam] 파일 자동 저장을 읽지 못했습니다',e);}}
  // 닫기 직전에 남긴 내용(M14). 그 뒤로 저장된 적이 없을 때만(판 번호가 같을 때만) 이어 받는다.
  let resumed=false;if(!demo){let unload=null;try{unload=JSON.parse(localStorage.getItem(UNLOAD_KEY)||'null');localStorage.removeItem(UNLOAD_KEY);}catch{}
    if(unload&&!copied&&unload.base===(raw?._revision||0)){
      if(unload.all?.format)raw={...unload.all,_revision:raw?._revision||0};
      else if(raw&&Array.isArray(unload.questions)&&unload.questions.length){const byId=new Map(unload.questions.map(q=>[q.id,q]));raw={...raw,questions:raw.questions.map(q=>byId.get(q.id)||q)};}
      resumed=raw!==null&&raw!==undefined;}}
  if(raw){revision=copied?0:raw._revision||0;if(fromFile){revision=storedRev;}data=migrate(raw);if(fromFile)remember();if(resumed)remember();if(copied||raw.format!==FORMAT){await new Promise((resolve,reject)=>{const tx=database.transaction('backups','readwrite');tx.objectStore('backups').put(raw,'before-structure-v2');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});status('기존 입력을 보존하고 문항 구성으로 옮겼습니다.');remember();}}
  else if(demo){data=validate(await(await fetch(new URL('./examples.json',import.meta.url))).json());remember();}
  current=data.questions[0]||null;{const first=data.exams.find(e=>e.status==='drafting'),param=new URLSearchParams(location.search).get('view');if(param==='desk'){view.name='desk';view.examId=examOf(data,current?.id)?.id||null;}else{void first;view.name='library';Object.assign(libState(view),{pool:'drafting'});}}/* 11-11 사용자: 들어가면 「출제 중인 문항」부터 — 마지막 시험지 배치·점검을 열어 그때서야 조판하지 않게 */renderAll();if(raw)status('저장한 문항을 열었습니다.');if(fromFile)notice('앱 저장소보다 새로운 자동 저장 파일(문서/5E/출제)에서 되살렸습니다.');if(!raw&&!demo)status('새 문항 또는 엑셀 올리기로 시작하세요.');
}catch(e){// 열지 못한 이유는 사라지지 않게 둔다 — 6초 뒤 지워지면 빈 보관함만 남아 저장이 없어진 것처럼 보인다.
  saveBlocked=true;view.loadError='저장된 입력을 열지 못했습니다. 기존 저장은 보존했습니다. '+e.message;renderAll();status(view.loadError,true,{keep:true});}
  try{standards=await loadStandards();}catch{status('성취기준 자료를 불러오지 못했습니다. 자료 열람에서 다시 시도하세요.',true);}
}
// 전체 표(엑셀형): 시험지 안에서 열면 그 시험지 문항만 시험지 순서대로, 아니면 보관함 문항.
const sheetScope=()=>sheetQuestions(data,view.examId);
function renderRows(){const query=$('#filter').value.toLowerCase(),visible=sheetScope().filter(q=>(q.number+' '+q.ask+' '+q.standardCode+' '+q.source+' '+(q.managementId||'')+' '+(q.concepts||[]).join(' ')).toLowerCase().includes(query));
  const table=$('#registry');table.querySelector('colgroup').innerHTML='<col class="row-col"><col class="field-col">'+visible.map(()=>'<col class="question-col">').join('');
  sizeColumns(visible.length);
  table.tHead.innerHTML='<tr class="letters"><th></th><th>A</th>'+visible.map((q,c)=>`<th>${columnName(c+1)}</th>`).join('')+'</tr><tr><th></th><th>항목</th>'+visible.map(q=>`<th data-id="${q.id}" data-current="${q.id===current?.id}"><button data-preview="${q.id}" title="클릭: 문항 조판 열기 · 우클릭: 복제·삭제">${E(q.managementId||q.number+'번 문항')} <span>조판 보기</span></button></th>`).join('')+'</tr>';
  table.tHead.rows[1].cells[1].textContent='항목';
  $('#rows').innerHTML=ROWS.map((row,r)=>`<tr class="${[row.tall?'tall-row':'',row.more?'more-row':''].join(' ').trim()}"><th class="row-num" scope="row">${r+1}</th><th class="field-label" scope="row" title="${E(row.hint||'')}">${row.label}</th>${visible.map(q=>{const value=fieldValue(q,row.key),open=row.key==='choices'&&['대응표','그림·그래프'].includes(q.style)?q.style==='대응표'?'tables':'composition':row.open,attr=`data-field="${row.key}" aria-label="${E(q.number)}번 ${row.label}"`;return `<td data-id="${q.id}" data-hwp="${row.text&&(!row.optional||q.blocks.some(b=>b.kind===row.key))?'text':'off'}" ${open?`data-open="${open}" title="더블클릭 또는 F2로 편집"`:''}>${row.options?`<select ${attr}>${options(row.options,value)}</select>`:`<textarea ${attr} rows="1" maxlength="32767"${row.ph&&(!row.optional||q.blocks.some(b=>b.kind===row.key))?` placeholder="${E(row.ph)}"`:''}>${E(value)}</textarea>`}</td>`;}).join('')}</tr>`).join('');
  $('#count').textContent=visible.length===data.questions.length?`${data.questions.length}문항`:`${visible.length} / ${data.questions.length}문항`;$('#empty').hidden=!!data.questions.length;for(const id of ['duplicate','preview','edit-detail'])$('#'+id).disabled=!current;$('#detail').hidden=!current;
  fitRows();
}
// 자료 자리: 그림은 5E 그림 화면에서 영역을 잘라 넣고(문항 창에 끼워진 경우), 표는 칸 수만 정해 만든다.
const slotBlocks=q=>{const out=[];const walk=(parent,depth)=>{for(const b of q.blocks.filter(x=>x.parent===parent)){if(b.kind==='figure'||b.kind==='table')out.push(b);walk(b.id,depth+1);}};walk(null,0);return out;};
function pickFigure(q,id){
  const b=q.blocks.find(x=>x.id===id);if(!b)return;
  if(!embedded){imageTarget={qid:q.id,key:'block:'+id};$('#figure-file').click();return;}
  if($('#slot-dialog').open)$('#slot-dialog').close();
  status('5E 그림 화면에서 보낼 영역을 손잡이로 정하고 「이 자리에 넣기」를 누르세요. Esc로 취소합니다.');
  window.parent.postMessage({channel:'5e-question-sheet',action:'pick-figure',qid:q.id,key:'block:'+id,label:b.label||'그림'},OWN);
}
function slotAction(action,q,id){
  const b=q.blocks.find(x=>x.id===id);if(!b)return;
  if(action==='table-window')return openTableEditor(q,id);
  if(action==='pick')return pickFigure(q,id);
  if(action==='file'){imageTarget={qid:q.id,key:'block:'+id};$('#figure-file').click();return;}
  // 11-14: 편집 = 카드 위에 떠오르는 「그림 편집 중」 창(그래프 객체면 그래프 창). 칸 자리에서 떠오르도록 칸 위치를 같이 보낸다.
  if(action==='edit'){if(!b.figure?.data){status('먼저 그림을 넣은 뒤 편집하세요.',true);return;}if(!embedded){status('그림 편집은 5E 안에서 연 문항 창에서 쓸 수 있습니다.',true);return;}
    const r=document.querySelector(`[data-cvtile="${id}"] .pic`)?.getBoundingClientRect();
    window.parent.postMessage({channel:'5e-question-sheet',action:'edit-figure',qid:q.id,key:'block:'+id,label:b.label||'그림',figure:b.figure,rect:r?{x:r.left,y:r.top,w:r.width,h:r.height}:null},OWN);return;}
  if(action==='table')return openSlots(q,id);
  // 11-14: 조판 미리보기에서 그림·표를 두 번 누르면 문항 카드의 그 칸으로 가서 깜빡인다(고치는 곳은 카드).
  if(action==='jump'){cardEditor.flashTile?.(id);return;}
  // 11-11: 카드 그림 → AI 이미지 변환(5E 창). 결과는 figure-ready로 이 자리에 돌아온다.
  if(action==='ai-image'){if(!b.figure?.data){status('먼저 그림을 넣은 뒤 변환하세요.',true);return;}if(!embedded){status('AI 이미지 변환은 5E 안에서 연 문항 창에서 쓸 수 있습니다.',true);return;}window.parent.postMessage({channel:'5e-question-sheet',action:'ai-figure',kind:'image',qid:q.id,key:'block:'+id,label:b.label||'그림',figure:b.figure},OWN);status('AI 이미지 창에서 다시 그린 뒤 「문항 카드에 넣기」를 누르면 이 그림 자리에 바뀝니다.');return;}
}
function resizeTable(t,rows,cols,headerRows){
  const cells=Array.from({length:rows},(_,r)=>Array.from({length:cols},(_,c)=>t.cells[r]?.[c]||{value:''}));
  return {...t,rows,cols,headerRows:Math.min(headerRows,rows),cells,merges:t.merges.filter(m=>m.r+m.rs<=rows&&m.c+m.cs<=cols)};
}
// 11-15 표 편집 창: 그 표 하나만 담은 작은 한글 창(엔진이 표 안의 표는 줄·칸 넣기·합치기를 못 해 따로 연다).
// 완료하면 카드 표 자료로 바꾸고(⌘Z 한 번으로 되돌림) 미리보기는 그 문항만 다시 조판한다(멈춘 그림으로 덮어 깜빡임 없이).
async function openTableEditor(q,id){const b=q.blocks.find(x=>x.id===id&&x.kind==='table');if(!b){status('표를 찾지 못했습니다.',true);return false;}
  typesetter||=makeTypesetter();const {openTableWindow}=await import('./table-window.js');const name=b.label||'표';
  openTableWindow({title:`${q.number}번 문항 · ${name}`,base:clone(b.table),status,load:()=>typesetter.tableDoc(clone(q),id),
    apply:t=>{const ok=mutate(()=>{const cur=q.blocks.find(x=>x.id===id);if(!cur||cur.kind!=='table')throw Error('표 칸이 사라졌습니다.');cur.table=t;});if(ok)status(`${name} 표를 고쳤습니다 · ⌘Z로 되돌립니다`);return ok;}});
  return true;}
function openSlots(q,focusId){
  if(!q)return;const list=slotBlocks(q),pane=$('#slot-list');
  if(!list.length){pane.innerHTML='<p class="muted">이 문항에는 그림·표 자리가 없습니다. \'구성\' 시트의 「+ 구성 추가」로 자리를 만드세요.</p>';}
  else pane.innerHTML=list.map(b=>{
    const name=E(b.label||KINDS[b.kind]),kind=`<select data-slot-kind="${b.id}" aria-label="${name} 종류"><option${b.kind==='figure'?' selected':''}>그림</option><option${b.kind==='table'?' selected':''}>표</option></select>`;
    const body=b.kind==='figure'
      ?`<div class="slot-thumb">${b.figure?`<img src="${E(b.figure.data)}" alt="">`:'<span>빈 자리</span>'}</div><div class="slot-actions">${embedded?`<button type="button" class="slot-main" data-slot-pick="${b.id}">5E에서 잘라 넣기</button>`:''}<button type="button" data-slot-file="${b.id}">파일에서 넣기</button>${b.figure?`<button type="button" data-slot-clear="${b.id}">비우기</button>`:''}</div>`
      :`<div class="slot-table"><label>행<input type="number" min="1" max="20" value="${b.table.rows}" data-slot-rows="${b.id}"></label><label>열<input type="number" min="1" max="12" value="${b.table.cols}" data-slot-cols="${b.id}"></label><label>머리 행<input type="number" min="0" max="3" value="${b.table.headerRows}" data-slot-head="${b.id}"></label></div><div class="slot-actions"><button type="button" class="slot-main" data-slot-table="${b.id}">표 만들기</button><button type="button" data-slot-sheet="${b.id}">표 시트에서 채우기</button></div>`;
    return `<section class="slot-row" data-slot="${b.id}"${b.id===focusId?' data-focus="true"':''}><div class="slot-name"><strong>${name}</strong>${kind}</div>${body}</section>`;
  }).join('');
  if(!$('#slot-dialog').open)$('#slot-dialog').showModal();
  (pane.querySelector('[data-focus] .slot-main')||pane.querySelector('.slot-main'))?.focus();
}
$('#slot-dialog').addEventListener('change',e=>{const n=e.target.closest('[data-slot-kind]');if(!n||!current)return;if(mutate(()=>applyPartChange(current,n.dataset.slotKind,'kind',n.value==='표'?KINDS.table:KINDS.figure)))openSlots(current,n.dataset.slotKind);else openSlots(current,n.dataset.slotKind);});
$('#slot-dialog').addEventListener('click',e=>{
  const n=e.target.closest('button');if(!n||!current)return;const q=current,d=n.dataset;
  if(d.slotPick)return pickFigure(q,d.slotPick);
  if(d.slotFile){imageTarget={qid:q.id,key:'block:'+d.slotFile};$('#figure-file').click();return;}
  if(d.slotClear){mutate(()=>{q.blocks.find(b=>b.id===d.slotClear).figure=null;});openSlots(q,d.slotClear);return;}
  if(d.slotTable){const id=d.slotTable,v=k=>Number($('#slot-list').querySelector(`[data-slot-${k}="${id}"]`).value);
    const rows=v('rows'),cols=v('cols'),head=v('head');
    if(mutate(()=>{if(![rows,cols,head].every(Number.isInteger)||rows<1||rows>20||cols<1||cols>12||head<0||head>3)throw Error('행은 1~20, 열은 1~12, 머리 행은 0~3으로 정하세요.');const b=q.blocks.find(x=>x.id===id);b.table=resizeTable(b.table,rows,cols,head);})){status(`표를 ${rows}행 × ${cols}열로 만들었습니다 · 글은 '표' 시트에서 채우세요.`);openSlots(q,id);}return;}
  if(d.slotSheet){$('#slot-dialog').close();sheetView='tables';renderSheetView();grid?.refresh({questionId:q.id});return;}
});
// 문항 열 폭: 문항이 적으면 열을 넓혀 화면을 채우고(A열은 그대로), 많으면 262px로 나란히 둔다.
function sizeColumns(n=$('#registry colgroup')?.querySelectorAll('.question-col').length||0){
  const table=$('#registry'),avail=table.closest('.registry')?.clientWidth||0,w=Math.round(Math.min(720,Math.max(262,(avail-137)/Math.max(1,n))));
  table.querySelectorAll('col.question-col').forEach(c=>c.style.width=w+'px');table.style.width=(136+n*w)+'px';
}
// 칸 높이: 줄 수에 맞춰 늘고 줄어든다(긴 선지·보기가 잘리지 않게). 글 칸은 두 줄, 나머지는 한 줄이 최소.
function fitRow(tr){
  const ts=[...tr?.querySelectorAll('textarea')||[]];if(!ts.length)return;
  const min=tr.classList.contains('tall-row')&&ts.some(t=>t.closest('td')?.dataset.hwp==='text')?52:33;
  ts.forEach(t=>t.style.height='auto');const h=Math.min(260,Math.max(min,...ts.map(t=>t.scrollHeight+1)));ts.forEach(t=>t.style.height=h+'px');
}
function fitRows(){document.querySelectorAll('#rows tr').forEach(fitRow);}
function refreshColumn(q){
  document.querySelectorAll(`#rows td[data-id="${q.id}"] textarea[data-field]`).forEach(t=>{if(t.closest('.grid-editing'))return;const v=fieldValue(q,t.dataset.field);if(t.value!==v)t.value=v;});
  if(current?.id===q.id&&sheetView==='parts')renderParts($('#sheet-parts'),current);
}
function choose(q){if(!q||q.id===current?.id)return;current=q;selection=null;sourceTarget='question';editKey='';document.querySelectorAll('#registry thead th[data-id]').forEach(n=>n.dataset.current=String(n.dataset.id===q.id));if($('#detail-dialog').open)renderDetail();renderSheetView();if(!$('#sources').hidden)renderSources();if(!$('#preview-dialog').hidden)void openTypeset();renderView();}
function openDetail(tab='composition'){if(!current)return;renderDetail();switchTab(tab);if(!$('#detail-dialog').open)$('#detail-dialog').showModal();}
function figureMarkup(f,key){return `<div class="figure-slot">${f?`<img src="${E(f.data)}" alt="${E(f.name)}"><span class="figure-name">${E(f.name)}</span>`:'<span class="muted">그림을 추가하세요.</span>'}<div class="figure-actions"><button data-action="image" data-image="${E(key)}">${f?'그림 바꾸기':'파일 열기'}</button>${embedded?`<button data-action="capture" data-image="${E(key)}">현재 5E 그림</button>`:''}${embedded&&f?.editable?.source?`<button data-action="edit-figure" data-image="${E(key)}">5E 원본 편집</button>`:''}${f?`<button data-action="clear-image" data-image="${E(key)}">그림 제거</button>`:''}</div></div>`;}
function renderBlocks(){let html='';const walk=(parent,depth)=>{for(const b of current.blocks.filter(x=>x.parent===parent)){html+=`<section class="block ${depth?'child':''}" data-block="${b.id}"><div class="block-header"><span class="kind">${KINDS[b.kind]}</span><input class="block-name" data-bfield="label" aria-label="${E(b.label)} 이름" value="${E(b.label)}" maxlength="240"><details class="block-options"><summary>배치·순서</summary><div><select data-bfield="parent" aria-label="${E(b.label)} 묶음"><option value="">문항에 배치</option>${parentOptions(current,b).map(x=>`<option value="${x.id}" ${b.parent===x.id?'selected':''}>${E(x.label)} 안에</option>`).join('')}</select>${b.kind==='group'?`<select data-bfield="layout" aria-label="${E(b.label)} 배치">${options(['세로','나란히'],b.layout)}</select><label><input type="checkbox" data-bboxed aria-label="${E(b.label)} 테두리 상자" ${b.boxed?'checked':''}>테두리 상자</label>`:''}<div class="block-tools"><button data-action="up" aria-label="${E(b.label)} 위로">↑</button><button data-action="down" aria-label="${E(b.label)} 아래로">↓</button><button data-action="reference" aria-label="${E(b.label)} 근거">근거</button><button data-action="remove-block" aria-label="${E(b.label)} 제거">×</button></div></div></details></div><div class="block-body">`;
    if(b.kind==='text')html+=`<textarea data-bfield="text" aria-label="${E(b.label)} 내용" rows="2" maxlength="32767" placeholder="설명이나 수식을 입력하세요"></textarea>`;
    if(b.kind==='figure')html+=figureMarkup(b.figure,'block:'+b.id)+`<input data-bfield="text" class="caption" aria-label="${E(b.label)} 설명" value="${E(b.text)}" placeholder="그림 설명 (선택)" maxlength="32767">`;
    if(b.kind==='table')html+=renderTable(b.table,b.id,false);
    if(b.kind==='group')html+=`<p class="muted">${current.blocks.filter(x=>x.parent===b.id).length}개 자료 · ${b.layout==='나란히'?'인쇄할 때 나란히 배치':'한 묶음 안에 순서대로 배치'}</p><button data-action="add-child">＋ 이 묶음에 추가</button>`;
    if(b.lines)html+=b.lines.map((l,i)=>`<div class="line-row" data-line="${l.id}"><input data-lfield="label" aria-label="${E(b.label)} ${i+1}항목 이름" value="${E(l.label)}" maxlength="120"><textarea data-lfield="text" aria-label="${E(b.label)} ${i+1}항목 내용" rows="1" maxlength="32767">${E(l.text)}</textarea><button data-action="line-reference" aria-label="${E(b.label)} ${i+1}항목 근거">근거</button><button data-action="remove-line" aria-label="${E(b.label)} ${i+1}항목 제거">×</button></div>`).join('')+`<button data-action="add-line" class="add-line">＋ 항목 추가</button>`;
    html+='</div></section>';walk(b.id,depth+1);}};walk(null,0);$('#blocks').innerHTML=html;
  for(const b of current.blocks.filter(b=>b.kind==='text'))$(`[data-block="${b.id}"] [data-bfield="text"]`).value=b.text;
}
function renderChoices(){const q=current;let html=`<div class="choices-head"><strong>${q.type==='서술형'?'모범답안':'선지'}</strong><span>${q.type==='서술형'?'정답·해설에만 표시':'왼쪽 원을 선택하면 정답으로 저장됩니다.'}</span>${q.style==='조합'&&q.type!=='서술형'?'<button data-action="combinations">보기 조합 채우기</button>':''}</div>`;
  if(q.type==='서술형')html+=`<textarea data-qfield="modelAnswer" aria-label="모범답안" rows="3" style="width:100%">${E(q.modelAnswer)}</textarea>`;
  else if(q.style==='대응표')html+=renderTable(q.choiceTable,'choices',false)+`<div class="choice-row">${labels.map((v,i)=>`<label><input type="radio" name="answer" data-answer="${i}" ${q.answer===i?'checked':''}> ${v}</label>`).join('')}</div>`;
  else html+=q.choices.map((c,i)=>`<div class="choice-row" data-choice="${c.id}"><input type="radio" name="answer" aria-label="${i+1}번을 정답으로" data-answer="${i}" ${q.answer===i?'checked':''}><label>${labels[i]}</label>${q.style==='그림·그래프'?`<div style="flex:1">${figureMarkup(c.figure,'choice:'+c.id)}<textarea data-choice-text aria-label="${i+1}번 선지 내용" rows="1" placeholder="그림 설명 (선택)">${E(c.text)}</textarea></div>`:`<textarea data-choice-text aria-label="${i+1}번 선지 내용" rows="1" maxlength="32767">${E(c.text)}</textarea>`}<button data-action="choice-reference" aria-label="${i+1}번 선지 근거">근거</button></div>`).join('');$('#choices').innerHTML=html;
}
function tableBy(id){return id==='choices'?current.choiceTable:current.blocks.find(b=>b.id===id)?.table;}
function renderTable(t,id,full){let html=`<div class="table-card" data-table="${id}"><div class="table-title"><strong>${id==='choices'?'선지 대응표':full?E(current.blocks.find(b=>b.id===id)?.label):'셀에 바로 입력'}</strong><span>${t.rows}행 × ${t.cols}열</span><label>머리글 <select data-tfield="headerRows" aria-label="${E(id==='choices'?'선지표':current.blocks.find(b=>b.id===id)?.label)} 머리글 행" ${id==='choices'?'disabled':''}>${Array.from({length:Math.min(t.rows,5)+1},(_,i)=>`<option value="${i}" ${i===t.headerRows?'selected':''}>${i}행</option>`).join('')}</select></label></div><div class="table-tools"><button data-action="row-add" ${id==='choices'?'disabled':''}>＋ 행</button><button data-action="col-add">＋ 열</button><details class="table-options"><summary>표 도구</summary><div><button data-action="row-remove" ${id==='choices'?'disabled':''}>− 마지막 행</button><button data-action="col-remove">− 마지막 열</button><button data-action="merge">셀 병합</button><button data-action="unmerge">병합 풀기</button><button data-action="cell-image">셀 그림</button><button data-action="cell-image-remove">셀 그림 제거</button><button data-action="diagonal">대각선 머리글</button></div></details><span class="selection-label">드래그·Shift+방향키로 범위 선택</span></div><div class="table-scroll"><table class="data-table" aria-label="${E(id==='choices'?'선지 대응표':current.blocks.find(b=>b.id===id)?.label)}"><colgroup><col style="width:30px">${'<col>'.repeat(t.cols)}</colgroup><thead><tr><th></th>${Array.from({length:t.cols},(_,i)=>`<th>${String.fromCharCode(65+i)}</th>`).join('')}</tr></thead><tbody>`;
  for(let r=0;r<t.rows;r++){html+=`<tr><th scope="row">${r+1}</th>`;for(let c=0;c<t.cols;c++){if(tableCovered(t,r,c))continue;const cell=t.cells[r][c],m=t.merges.find(m=>m.r===r&&m.c===c),sel=selection?.id===id&&r>=selection.range[0]&&r<=selection.range[2]&&c>=selection.range[1]&&c<=selection.range[3];html+=`<td data-r="${r}" data-c="${c}" data-header="${r<t.headerRows}" class="${sel?'selected ':''}${t.diagonal&&r===0&&c===0?'diagonal':''}" ${m?`rowspan="${m.rs}" colspan="${m.cs}"`:''}>${t.diagonal&&r===0&&c===0?`<div class="axes"><input data-axis="row" aria-label="행 축" value="${E(t.diagonal.row)}"><input data-axis="col" aria-label="열 축" value="${E(t.diagonal.col)}"></div>`:''}${cell.figure?`<img src="${E(cell.figure.data)}" alt="${E(cell.figure.name)}">`:''}<textarea rows="1" data-tcell aria-label="${E(id==='choices'?'선지표':current.blocks.find(b=>b.id===id)?.label)} ${String.fromCharCode(65+c)}${r+1}" maxlength="32767">${E(cell.value)}</textarea></td>`;}html+='</tr>';}
  return html+`</tbody></table></div><label class="table-note">단위·각주<input data-tfield="note" aria-label="표 단위·각주" value="${E(t.note)}" maxlength="32767" placeholder="예: 질량 kg · ㉠은 미지값"></label></div>`;
}
function renderDetail(){if(!current)return;$('#question-title').textContent=`${current.number||'번호 미입력'}번 문항`;$('#structure-count').textContent=current.blocks.length+'개 구성';$('#ask').value=current.ask;renderBlocks();renderChoices();$('#tables').innerHTML=current.blocks.filter(b=>b.kind==='table').map(b=>renderTable(b.table,b.id,true)).join('')+(current.style==='대응표'?renderTable(current.choiceTable,'choices',true):'')||'<p class="muted">구성 추가에서 표를 추가하세요. 그림을 표 안의 셀에도 넣을 수 있습니다.</p>';renderEvidence();switchTab(activeTab);grid?.refresh();}
// 완성한 문항의 내용이 바뀌면 점검으로 돌린다(상태는 내용이 아니다).
// 태그·난이도(보관함 분류)는 내용이 아니므로 바꿔도 완성 상태를 유지한다.
const contentOf=q=>{const {typeset,references,workflow,reviews,authoring,tags,difficulty,name,...c}=q;return JSON.stringify(c);};
function completeKeys(only=null){const m=new Map();for(const q of only?[only]:data.questions)if(q.workflow==='complete')m.set(q.id,contentOf(q));return m;}
function demoteEdited(keys){let n=0;for(const [id,k] of keys){const q=data.questions.find(x=>x.id===id);if(q?.workflow==='complete'&&contentOf(q)!==k){q.workflow='review';n++;}}if(n)setTimeout(()=>status(`완성한 문항 ${n}개의 내용이 바뀌어 점검할 문항으로 옮겼습니다.`),0);}
// 화면: cards(분류별 카드) · desk(5E_cell·5E_hwp 작업대) · exam(시험지 구성). 처음에는 문항이 있으면 카드로 연다.
let view={name:'library',status:'drafting',query:'',type:'',stage:'all',examId:null};
const appView=()=>view;// 쪽 그리기 안에서 지역 이름 view(그린 쪽)와 겹치지 않게
// 11-15(시안 문항목록-시험지 C): 시험지 문항 카드 — 위쪽 경로 옆 ‹ 3/32 › 로 시험지 순서대로 넘기고, 「시험지로 돌아가기」.
function paintExamStep(){const el=$('#crumb-examstep');if(!el)return;const exam=view.name==='card'&&view.examId?examById(data,view.examId):null,at=exam&&current?exam.items.indexOf(current.id):-1;
  el.hidden=at<0;if(at<0)return;el.querySelector('b').textContent=`${at+1} / ${exam.items.length}`;el.querySelector('[data-step="-1"]').disabled=at<=0;el.querySelector('[data-step="1"]').disabled=at>=exam.items.length-1;}
$('#crumb-examstep')?.addEventListener('click',e=>{const b=e.target.closest('[data-step]');const exam=view.examId&&examById(data,view.examId);if(!b||!exam||!current)return;
  if(b.dataset.step==='back'){show('exam');return;}const at=exam.items.indexOf(current.id),to=exam.items[at+Number(b.dataset.step)];if(to)openCard(to);});
// 카드에서 「저장하고 시험지로」: 시험지(배치·점검)로 돌아가 그 문항을 골라 두고 쪽·왼쪽 순서 모두 그 문항으로 데려간다. 고친 문항만 다시 조판된다(조판 결과 저장).
function backToExamQuestion(id){const exam=view.examId&&examById(data,view.examId);if(!exam)return;examPick=id;show('exam');status('저장했습니다 — 시험지로 돌아왔습니다.');
  const t0=Date.now(),go=()=>{const q=document.querySelector(`#exam-sheet .pv-pg-q[data-exam-pick="${CSS.escape(id)}"]`);
    if(!q){if(Date.now()-t0<20000)setTimeout(go,150);return;}
    q.scrollIntoView({block:'center',behavior:'smooth'});document.querySelectorAll('#exam-order [data-order]').forEach(r=>{const on=r.dataset.order===id;r.classList.toggle('on',on);if(on)r.scrollIntoView({block:'center',behavior:'smooth'});});
    if(!q.classList.contains('is-picked'))repaintExamPick(exam);};
  setTimeout(go,60);}
// 11-15(시안 flow-1115 A): 어느 화면에서든 위쪽 줄에 AI 그림 작업 진행·끝 알림. 「결과 보기」 = 그 문항 카드 + AI 창의 그 결과.
initAiJobsTop({host:$('#ai-jobs-top'),numberOf:qid=>data.questions.find(q=>q.id===qid)?.number||'',
  open:j=>{if(data.questions.some(q=>q.id===j.qid))openCard(j.qid);window.parent!==window&&window.parent.postMessage({channel:'5e-question-sheet',action:'ai-job-open',qid:j.qid,key:j.key,taskId:j.taskId},location.protocol==='file:'?'*':location.origin);}});
function renderView(){queueMicrotask(paintLockBar);queueMicrotask(paintExamStep);queueMicrotask(paintRetype);
  const panes={sessions:'#sessions-view',library:'#library-view',exams:'#exams-view',exam:'#examd-view',card:'#card-view',ideas:'#ideas-view',trash:'#trash-view'};
  view.libOn=!!cardEditor.libOn?.();view.benchBusy=!!cardEditor.benchBusy?.();
  for(const [name,sel] of Object.entries(panes))$(sel).hidden=view.name!==name;
  // 한글 조판 창은 한 번 미리보기에 붙으면 그 자리에 둔다(옮기면 편집기 프레임을 처음부터 다시 읽고 간결 화면이 풀린다). 카드를 떠나면 닫기만 한다.
  if(view.name!=='card'&&$('#preview-dialog').classList.contains('docked')&&!$('#preview-dialog').hidden)void requestTypeset(null);
  $('#cards-view').hidden=true;$('#exam-view').hidden=true;$('.workspace').hidden=view.name!=='desk';
  view.cardPool=view.name==='card'&&current?poolOf(data,current):'';
  document.dispatchEvent(new Event('ex-rerender'));
  renderNav($('.pool-nav'),data,view);sessionView?.render(view);
  if(view.name==='library')renderLibraryView($('#library-view'),data,view,libApi);else closeViewer(libApi);
  if(view.name==='exams'){view.formNames=Object.fromEntries(typesetForms.map(f=>[f.id,f.name]));renderExams($('#exams-view'),data,view);void ensureBuiltinForms();}
  if(view.name==='ideas')renderIdeasView();
  if(view.name==='trash')renderTrash();
  if(view.name==='exam'){const ex=examById(data,view.examId);
    // 시험지를 처음 열 때 단계: 문항이 없으면 ① 틀 · 속성, 있으면 ③ 배치 · 점검(10-24 세 단계).
    // 시험지를 열면: 문항이 있으면 배치·점검, 없으면 문항 고르기(10-24 시안 17 — ① 틀·속성은 「새 시험지」 창과 머리의 「틀」 표로).
    if(ex&&view.examStepFor!==ex.id){view.examStepFor=ex.id;view.examStep=ex.items.length?3:2;}
    const keep=$('#examd-view .ep-grid')?.scrollTop||0,oldSheet=$('#exam-sheet'),oldPages=oldSheet?.dataset.exam===String(ex?.id)&&oldSheet.querySelector('.pv-pg')?[...oldSheet.childNodes]:null,deskScroll=$('#examd-view .ex-desk')?.scrollTop||0;
    renderExam($('#examd-view'),data,view.examId,{forms:typesetForms,step:view.examStep||3,step2:e=>renderStep2(e,data,typesetForms,pickState(view),{busy:pastBusy}),place:placeState(view)});// 다시 그려도 이미 그린 쪽은 그대로 두고, 새 조판이 끝나면 한 번에 바꾼다 — 「그리는 중…」으로 비었다가 다시 나타나 깜빡였다(10-27 지적).
    if((view.examStep||3)===3){const n=$('#exam-sheet');if(n&&oldPages){n.replaceChildren(...oldPages);const d=$('#examd-view .ex-desk');if(d)d.scrollTop=deskScroll;}void fillExamSheet(ex);}fillEngineCards($('#examd-view'));if(view.examStep===2){fillStep2($('#examd-view'),data);if(!pastData.items)loadPast().then(()=>{if(view.name==='exam'&&view.examStep===2)renderView();}).catch(e=>status(e.message,true));const g=$('#examd-view .ep-grid');if(g)g.scrollTop=keep;}}
  // 11-13 밤: 카드·판은 고른 자리에서 커지며 열린다. (12-11 B01: 옆줄 접기·펴기는 옆줄과 함께 뺐다.)
  if(view.name==='card'){const entering=lastViewName!=='card';cardEditor.render();if(entering)cardEditor.enterFrom(takeZoomSource());}
  lastViewName=view.name;
  // 위쪽 막대: 카드 화면에서는 단계 칩이 카드에 있으므로 상태 선택을 숨기고, 시험지 문항이면 5E_hwp로 보내기를 보인다.
  // 시험지 화면에는 머리 줄에 같은 단추가 있으므로 위쪽 막대에는 두지 않는다(같은 단추 두 개).
  document.querySelector('.workflow-pick').hidden=view.name==='card';
  {const ex=view.name==='card'&&current?examOf(data,current.id):null;$('#send-hwp').hidden=!embedded||!ex;$('#send-hwp').dataset.exam=ex?.id||'';}
  const exam=view.examId&&examById(data,view.examId),list=sheetScope(),at=current?list.indexOf(current):-1;
  // 경로는 지금 고른 칸을 그대로 말한다(10-28 출제 지적 1): 「문항 · 출제 중」.
  $('#crumb-view').textContent=view.name==='sessions'?'출제 세션':view.name==='trash'?(view.kind==='e'?'시험지 · 휴지통':'문항 · 휴지통'):view.name==='ideas'?'아이디어 판':view.name==='library'?`문항 · ${POOLS[libState(view).pool]}`:view.name==='card'&&!exam?`문항 · ${POOLS[view.cardPool||'drafting']}`:view.name==='exams'?'시험지':exam?`${exam.status==='done'?'출제 완료':'출제 중'} · ${exam.title}`:'문항 시트';
  {const cardOn=view.name!=='card'||cardEditor.cardOn?.(),q=['desk','card'].includes(view.name)&&cardOn&&current,ib=null,ic=view.name==='card'&&cardEditor.ideaState?.(),icb=ic&&data.ideas.find(b=>b.id===ic.id);$('#crumb-question').textContent=[icb?`아이디어 「${icb.title}」`:'',q?questionTitle(current):''].filter(Boolean).join(' + ');$('#crumb-question').title=q?`${questionTitle(current)} · ${questionSubtitle(current)}`:'';document.querySelector('.crumb-sep').hidden=!(q||icb);}
  // 이동 줄 앞 단계는 그 화면으로 가는 단추: 시험지 문항이면 그 시험지, 아니면 문항 보관함(보관함·시험지 목록 화면에서는 지금 화면이라 누를 일 없음).
  $('#crumb-view').disabled=!['card','desk'].includes(view.name)&&!(view.name==='ideas'&&view.board);$('#crumb-view').title=$('#crumb-view').disabled?'':exam?'이 시험지 열기':'문항 보관함 열기';
  $('#question-position').textContent=list.length?`${at+1} / ${list.length}`:'0 / 0';
  $('#question-prev').disabled=at<=0;$('#question-next').disabled=at<0||at>=list.length-1;
  document.querySelector('.crumb-step').hidden=view.name!=='desk';
  $('#workflow').disabled=!current||view.name!=='desk';$('#workflow').value=current?workflowOf(current):'draft';
  document.querySelector('.workflow-pick').hidden=view.name!=='desk';
}
// 11-15(시안 문항목록-시험지 D): 시험 종료한 시험지의 문항은 읽기 전용 — 문항마다 마감은 두지 않고 시험지 상태 하나로만 잠근다.
// 카드를 열면 위에 띠: 「복제해서 작업대로 꺼내기」(복제본을 열어 고침) · 「출제 중으로 되돌리기」.
const lockedExam=q=>{const e=q&&examOf(data,q.id);return e&&e.status==='ended'?e:null;};
function lockedNotice(q){const e=lockedExam(q);if(!e)return false;status(`「${e.title}」은(는) 시험이 끝난 시험지라 문항은 읽기 전용입니다 — 위 띠에서 「복제해서 작업대로 꺼내기」나 「출제 중으로 되돌리기」를 누르세요.`,true);return true;}
function paintLockBar(){let bar=document.getElementById('lock-bar');const ev=view.name==='exam'&&view.examId?examById(data,view.examId):null,e=view.name==='card'?lockedExam(current):ev?.status==='ended'?ev:null;
  if(!e){bar?.remove();document.body.classList.remove('card-locked');return;}
  if(!bar){bar=document.createElement('div');bar.id='lock-bar';bar.setAttribute('role','status');document.body.append(bar);
    bar.addEventListener('click',ev=>{const b=ev.target.closest('[data-lock]');if(!b)return;const ex=view.name==='exam'&&view.examId?examById(data,view.examId):lockedExam(current);if(!ex||ex.status!=='ended')return;if(b.dataset.lock==='dup'&&!current)return;
      if(b.dataset.lock==='copyexam'){withLocked(()=>duplicateExam(ex.id));return;}
      if(b.dataset.lock==='reopen'){if(withLocked(()=>mutate(()=>{ex.status='drafting';ex.updatedAt=new Date().toISOString();})))status(`「${ex.title}」을(를) 출제 중으로 되돌렸습니다 · 이제 고칠 수 있습니다`);}
      else{const c=workbenchCopy(current,{workflow:'draft'});if(mutate(()=>{data.questions.push(c);})){status(`복제본을 작업대(출제 중)에 만들었습니다 · 원래 문항은 「${ex.title}」에 그대로 있습니다`);view.examId=null;openCard(c.id);}}});}
  bar.innerHTML=view.name==='exam'?`<span>🔒 「${E(e.title)}」은(는) 시험이 끝난 시험지라 읽기 전용입니다(내보내기·인쇄는 됩니다).</span><button type="button" data-lock="copyexam">시험지 복제해서 고치기</button><button type="button" data-lock="reopen">출제 중으로 되돌리기</button>`
    :`<span>🔒 「${E(e.title)}」은(는) 시험이 끝난 시험지라 문항은 읽기 전용입니다.</span><button type="button" data-lock="dup">복제해서 작업대로 꺼내기</button><button type="button" data-lock="reopen">출제 중으로 되돌리기</button>`;document.body.classList.add('card-locked');}
function show(name,extra={}){if(name!=='desk'&&grid?.finish()===false)return;view={...view,...extra,name};if(name==='desk'&&deskStale)renderDesk();renderView();if(name==='desk'){grid?.refresh({questionId:current?.id});}}
// 엑셀식 시트(줄·세부·표 시트·격자)는 그 화면이 보일 때만 그린다. 다른 화면에서는 미뤄 두었다가 show('desk')에서 그린다
// (문항 150개면 카드에서 단추 하나 누를 때마다 숨은 시트를 다시 그리느라 50ms·느린 컴퓨터 300ms가 들었다).
let deskStale=false;
function renderDesk(){cellNode=null;renderRows();if(current)renderDetail();renderSheetView();deskStale=false;}
function renderAll(){if(view.name==='desk'){cellNode=null;renderRows();}else deskStale=true;if($('#slot-dialog')?.open&&current)openSlots(current);if(view.name==='desk'){if(current)renderDetail();renderSheetView();}renderView();$('#undo').disabled=!history.length;$('#redo').disabled=!future.length;if(view.name==='desk')grid?.refresh({questionId:current?.id});syncTypeset(current);}
// 데이터는 하나: 시트·구성 값을 고치면 한글 창에 바로 반영한다. 글만 바뀌었으면 그 문단만 바꾸고(서식 유지),
// 구성·배치·선지 표현처럼 모양이 바뀌었으면 잠시 뒤 다시 그린다. value는 확정 전(입력 중) 값일 수도 있다.
let redrawTimer=0,syncSeq=0;
function syncTypeset(value){
  if(!typesetter||!value||$('#preview-dialog').hidden)return;
  const stale=!typesetter.matches(value);$('#typeset-refresh').hidden=!stale;if(!stale){clearTimeout(redrawTimer);return;}
  const seq=++syncSeq;
  void typesetter.update(value).catch(()=>false).then(done=>{if(seq!==syncSeq)return;if(done){clearTimeout(redrawTimer);$('#typeset-refresh').hidden=!!current&&typesetter.matches(current);}else if(value===current)scheduleRedraw();});
}
function scheduleRedraw(){clearTimeout(redrawTimer);redrawTimer=setTimeout(()=>{if(current&&typesetter&&!$('#preview-dialog').hidden&&!typesetter.matches(current))void requestTypeset(current);},450);}
// 구성 편집 창처럼 화면을 다시 그리지 않는 입력도 잠시 뒤 한글 창에 넣는다.
function queueSync(){clearTimeout(draftTimer);draftTimer=setTimeout(()=>syncTypeset(current),100);}// 카드 입력이 멈춘 뒤 0.1초에 조판(거의 실시간)
// 시트 칸에 입력하는 동안: 확정 전 값으로 만든 문항을 한글 창에 바로 넣는다(다시 그려야 하는 변경은 확정 때).
let draftTimer=0;
function previewDraft(d,value){
  clearTimeout(draftTimer);
  draftTimer=setTimeout(()=>{
    if(!current||!typesetter||$('#preview-dialog').hidden)return;
    if(!d?.table){syncTypeset(current);return;}
    try{
      const copy=clone(data),writes=[{r:d.r,c:d.c,value}];
      if(d.id==='registry')applyVerticalValues(copy,[...d.table.tHead.rows[1].cells].filter(n=>n.dataset.id).map(n=>n.dataset.id),writes,{});
      else applyGridValues(copy,{kind:'table',questionId:current.id,tableId:d.id},writes,{});
      const q=copy.questions.find(x=>x.id===typesetter.questionId);if(!q||typesetter.matches(q))return;
      const seq=++syncSeq;
      // 빈 칸에 처음 쓰는 글(회색 틀 → 글)은 입력하는 동안에도 다시 그려 보여 준다. 시트 칸의 입력 위치는 그대로 둔다.
      void typesetter.update(q).catch(()=>false).then(async ok=>{if(ok!==false||seq!==syncSeq||!typesetter.skeletonOnly(q))return;await grid.keepEditing(()=>typesetter.open(q));});
    }catch{/* 아직 맞지 않는 값(목록 밖 값 등)은 확정할 때 알린다 */}
  },60);
}
// 5E_cell 아래 시트 탭: 문항(가로 문항 시트) · 구성(선택 문항의 배치) · 표(선택 문항의 표).
let sheetView='registry';
function renderSheetView(){
  for(const name of ['registry','parts','tables'])$('#sheet-'+name).hidden=name!==sheetView;
  document.querySelectorAll('[data-sheet]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.sheet===sheetView)));
  if(sheetView==='parts')renderParts($('#sheet-parts'),current);
  if(sheetView==='tables'){const pane=$('#sheet-tables');if(!current){pane.innerHTML='<p class="parts-empty">문항을 선택하면 표가 보입니다.</p>';return;}
    if($('#detail-dialog').open){pane.innerHTML='<p class="parts-empty">구성 편집 창에서 표를 고치는 중입니다.</p>';return;}
    $('#tables').innerHTML='';pane.innerHTML=current.blocks.filter(b=>b.kind==='table').map(b=>renderTable(b.table,b.id,true)).join('')+(current.style==='대응표'?renderTable(current.choiceTable,'choices',true):'')||'<p class="parts-empty">이 문항에는 표가 없습니다. 구성 편집에서 표를 추가하세요.</p>';}
}
document.querySelectorAll('[data-sheet]').forEach(b=>b.addEventListener('click',()=>{if(grid?.finish()===false)return;sheetView=b.dataset.sheet;renderSheetView();grid?.refresh({questionId:current?.id});}));
$('#sheet-parts').addEventListener('change',e=>{const n=e.target.closest('[data-part]'),row=e.target.closest('[data-part-id]');if(!n||!row||!current)return;mutate(()=>applyPartChange(current,row.dataset.partId,n.dataset.part,n.value));});
$('#sheet-parts').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input[data-part]')){e.preventDefault();e.target.blur();}});
$('#sheet-parts').addEventListener('click',e=>{if(e.target.closest('#parts-add')){if(current){addParent=null;$('#add-dialog').showModal();}return;}
  const rm=e.target.closest('[data-part-remove]'),rmRow=rm&&e.target.closest('[data-part-id]');
  if(rm&&rmRow&&current){const id=rmRow.dataset.partId;mutate(()=>{const ids=new Set([id]);let changed=true;while(changed){changed=false;for(const x of current.blocks)if(ids.has(x.parent)&&!ids.has(x.id)){ids.add(x.id);changed=true;}}for(const x of current.blocks)if(ids.has(x.id))x.lines?.forEach(l=>ids.add(l.id));current.blocks=current.blocks.filter(x=>!ids.has(x.id));current.references=current.references.filter(r=>!ids.has(r.target));});status('구성을 지웠습니다 · 되돌리기(⌘Z)로 복원할 수 있습니다.');return;}
const n=e.target.closest('[data-part-move]'),row=e.target.closest('[data-part-id]');if(!n||!row||!current)return;mutate(()=>{if(!movePart(current,row.dataset.partId,n.dataset.partMove))throw Error(n.dataset.partMove==='up'?'이미 묶음의 첫 구성입니다.':'이미 묶음의 마지막 구성입니다.');});});
function switchTab(tab){activeTab=tab;for(const name of ['composition','tables','evidence'])$('#'+name).hidden=name!==tab;document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===tab)));selection=null;grid?.refresh();}
function renderEvidence(){const q=current;$('#evidence').innerHTML=`<label class="evidence-row"><span>출처</span><input data-qfield="source" aria-label="출처" value="${E(q.source)}" placeholder="시험·교과서·쪽수 등"></label><label class="evidence-row"><span>출제 의도</span><textarea data-qfield="intent" aria-label="출제 의도" rows="2">${E(q.intent)}</textarea></label><label class="evidence-row"><span>해설</span><textarea data-qfield="explanation" aria-label="해설" rows="3">${E(q.explanation)}</textarea></label><div class="evidence-row"><span>성취기준</span><div><strong>${E(q.standardCode||'미연결')}</strong> <button data-action="open-standard">성취기준 찾기</button></div></div><div class="evidence-row"><span>연결 근거</span><div>${q.references.map((r,i)=>`<div class="ref-row"><button data-ref="${i}">${E(targetLabel(r.target))} · ${E(r.label)}<br><small>${E(r.quote)}</small></button><button data-remove-ref="${i}">해제</button></div>`).join('')||'<p class="muted">교과서나 참고자료를 열어 문항·그림·표·선지에 근거를 연결하세요.</p>'}<button data-action="open-docs">자료 연결</button></div></div>`;}
function targetLabel(target){return current?targetDisplay(current,target):'문항';}
function changeField(q,key,value){if(key==='points'){if(value===''||!Number.isFinite(Number(value))||Number(value)<0||Number(value)>10000)throw Error('배점은 0~10,000 사이 숫자로 입력하세요.');q.points=Number(value);}else if(key==='answer')q.answer=value===''?null:Number(value);else if(key==='preset'){if(value!==q.preset)applyPreset(q,value);}else {q[key]=value;if(key==='type'&&value==='합답형'&&!q.blocks.some(b=>b.kind==='bogi'))q.blocks.push(block('bogi'));}}
document.addEventListener('focusout',()=>{editKey='';});
document.addEventListener('input',e=>{const n=e.target;if(grid?.manages(n)||n.tagName==='SELECT'||n.type==='radio'||!current)return;const key=n.dataset.field;
  if(key){mutate(()=>changeField(current,key,n.value),{render:false,key:current.id+':'+key});if(key==='ask')$('#ask').value=current.ask;if(key==='number')$('#question-title').textContent=current.number+'번 문항';$('#formula-value').value=n.value;return;}
  if(n.id==='ask'||n.dataset.qfield){const k=n.id==='ask'?'ask':n.dataset.qfield;mutate(()=>current[k]=n.value,{render:false,key:current.id+':'+k});if(k==='ask'){const cell=$(`#rows tr[data-id="${current.id}"] [data-field="ask"]`);if(cell)cell.value=n.value;}return;}
  const b=current.blocks.find(b=>b.id===n.closest('[data-block]')?.dataset.block);
  if(n.dataset.bfield&&b){mutate(()=>b[n.dataset.bfield]=n.value,{render:false,key:b.id+':'+n.dataset.bfield});return;}
  if(n.dataset.lfield&&b){const line=b.lines.find(l=>l.id===n.closest('[data-line]').dataset.line);mutate(()=>line[n.dataset.lfield]=n.value,{render:false,key:line.id+':'+n.dataset.lfield});return;}
  if(n.hasAttribute('data-choice-text')){const c=current.choices.find(c=>c.id===n.closest('[data-choice]').dataset.choice);mutate(()=>c.text=n.value,{render:false,key:c.id});return;}
  const card=n.closest('[data-table]');if(card){const t=tableBy(card.dataset.table);if(n.hasAttribute('data-tcell')){const td=n.closest('td'),r=Number(td.dataset.r),c=Number(td.dataset.c);mutate(()=>{t.cells[r][c].value=cellValue(n.value);delete t.cells[r][c].raw;},{render:false,key:card.dataset.table+':'+r+':'+c});$('#formula-value').value=n.value;}else if(n.dataset.tfield)mutate(()=>t[n.dataset.tfield]=n.value,{render:false,key:card.dataset.table+':'+n.dataset.tfield});else if(n.dataset.axis)mutate(()=>t.diagonal[n.dataset.axis]=n.value,{render:false,key:card.dataset.table+':axis:'+n.dataset.axis});}
});
document.addEventListener('change',e=>{const n=e.target;if(grid?.manages(n))return;if(n.tagName==='SELECT'&&n.dataset.field)mutate(()=>changeField(current,n.dataset.field,n.value));if(n.tagName==='SELECT'&&n.dataset.bfield){const b=current.blocks.find(b=>b.id===n.closest('[data-block]').dataset.block);mutate(()=>b[n.dataset.bfield]=n.dataset.bfield==='parent'?n.value||null:n.value);}if(n.tagName==='SELECT'&&n.dataset.tfield)mutate(()=>tableBy(n.closest('[data-table]').dataset.table)[n.dataset.tfield]=Number(n.value));if(n.hasAttribute('data-bboxed')){const b=current.blocks.find(b=>b.id===n.closest('[data-block]').dataset.block);mutate(()=>b.boxed=n.checked);}if(n.dataset.answer!==undefined)mutate(()=>current.answer=Number(n.dataset.answer));});
let addParent=null;
// (가)·(나)·(다) 자료 묶음에 칸을 더하면 다음 이름((라)…)을 붙인다. 그 밖에는 기본 이름.
// 자료 칸 이름: (아) 다음도 (자)…(하)로 이어 간다(8개뿐이라 아홉째부터 모두 「그림」으로 겹쳤다).
const CAPTIONS=['(가)','(나)','(다)','(라)','(마)','(바)','(사)','(아)','(자)','(차)','(카)','(타)','(파)','(하)'];
function nextMaterialLabel(q,parent,kind){const used=q.blocks.filter(b=>b.parent===parent).map(b=>b.label);return ['figure','table','group'].includes(kind)&&used.some(l=>CAPTIONS.includes(l))?CAPTIONS.find(c=>!used.includes(c))||KINDS[kind]:KINDS[kind];}
document.addEventListener('click',e=>{const n=e.target.closest('button'),row=e.target.closest('#rows tr[data-id]');if(row&&!grid?.manages(e.target))choose(data.questions.find(q=>q.id===row.dataset.id));
  if(!n)return;if(n.dataset.delete){askDelete(n.dataset.delete);return;}if(n.dataset.preview){choose(data.questions.find(q=>q.id===n.dataset.preview));void openTypeset();return;}if(n.dataset.close){$('#'+n.dataset.close).close();return;}if(n.dataset.tab){if(current)renderDetail();switchTab(n.dataset.tab);return;}if(n.dataset.source){sourceTab=n.dataset.source;selectedStandard=null;$('#source-search').value='';renderSources();return;}
  if(n.dataset.kind){mutate(()=>current.blocks.push(block(n.dataset.kind,addParent,nextMaterialLabel(current,addParent,n.dataset.kind))));$('#add-dialog').close();return;}
  if(n.dataset.ref!==undefined){openRef(current.references[Number(n.dataset.ref)]);return;}if(n.dataset.removeRef!==undefined){mutate(()=>current.references.splice(Number(n.dataset.removeRef),1));return;}
  const action=n.dataset.action;if(!action)return;const b=current?.blocks.find(b=>b.id===n.closest('[data-block]')?.dataset.block),card=n.closest('[data-table]'),id=card?.dataset.table,t=id?tableBy(id):null;
  try{
    if(action==='image'){imageTarget={qid:current.id,key:n.dataset.image};$('#figure-file').click();return;}
    if(action==='capture'||action==='edit-figure'){const key=n.dataset.image,holder=imageHolder(current,key);window.parent.postMessage({channel:'5e-question-sheet',action,qid:current.id,key,figure:holder?.figure||null},OWN);return;}
    if(action==='clear-image'){mutate(()=>imageHolder(current,n.dataset.image).figure=null);return;}
    if(action==='line-reference'){sourceTarget=n.closest('[data-line]').dataset.line;showSources();return;}if(action==='reference'||action==='choice-reference'){sourceTarget=b?.id||n.closest('[data-choice]').dataset.choice;showSources();return;}
    if(action==='open-standard'){sourceTarget='question';sourceTab='standards';showSources();return;}
    if(action==='open-docs'){sourceTarget='question';sourceTab='references';showSources();return;}
    if(action==='add-child'){addParent=b.id;$('#add-dialog').showModal();return;}
    if(action==='remove-block'){mutate(()=>{const ids=new Set([b.id]);let changed=true;while(changed){changed=false;for(const x of current.blocks)if(ids.has(x.parent)&&!ids.has(x.id)){ids.add(x.id);changed=true;}}for(const x of current.blocks)if(ids.has(x.id))x.lines?.forEach(l=>ids.add(l.id));current.blocks=current.blocks.filter(x=>!ids.has(x.id));current.references=current.references.filter(r=>!ids.has(r.target));});status('구성을 제거했습니다. 되돌리기로 복원할 수 있습니다.');return;}
    if(action==='up'||action==='down'){mutate(()=>{const siblings=current.blocks.filter(x=>x.parent===b.parent),at=siblings.indexOf(b),other=siblings[at+(action==='up'?-1:1)];if(other){const i=current.blocks.indexOf(b),j=current.blocks.indexOf(other);[current.blocks[i],current.blocks[j]]=[current.blocks[j],current.blocks[i]];}});return;}
    if(action==='add-line'){mutate(()=>{if(b.lines.length>=30)throw Error('항목은 30개까지 입력할 수 있습니다.');const i=b.lines.length;b.lines.push({id:uid(),label:b.kind==='dialogue'?String.fromCharCode(65+i):b.kind==='bogi'?['ㄱ','ㄴ','ㄷ','ㄹ','ㅁ'][i]||String(i+1):`(${['가','나','다','라','마'][i]||i+1})`,text:''});});return;}
    if(action==='remove-line'){mutate(()=>{const id=n.closest('[data-line]').dataset.line;b.lines=b.lines.filter(l=>l.id!==id);current.references=current.references.filter(r=>r.target!==id);});return;}
    if(action==='combinations'){mutate(()=>{const bogi=current.blocks.find(b=>b.kind==='bogi');if(!bogi||bogi.lines.length<3)throw Error('세 개 이상의 보기를 먼저 추가하세요.');const [a,b,c]=bogi.lines.map(l=>l.label),values=[a,b,`${a}, ${b}`,`${b}, ${c}`,`${a}, ${b}, ${c}`];current.choices.forEach((c,i)=>{if(!c.text)c.text=values[i];});});return;}
    if(t){
      if(['merge','unmerge','cell-image','cell-image-remove'].includes(action)&&selection?.id!==id)throw Error('표에서 셀 또는 범위를 먼저 선택하세요.');
      if(action==='cell-image'){imageTarget={qid:current.id,key:`cell:${id}:${selection.range[0]}:${selection.range[1]}`};$('#figure-file').click();return;}
      mutate(()=>{if(action==='row-add'){if(t.rows>=30)throw Error('표는 30행까지 만들 수 있습니다.');t.cells.push(Array.from({length:t.cols},()=>({value:''})));t.rows++;}if(action==='col-add'){if(t.cols>=12)throw Error('표는 12열까지 만들 수 있습니다.');t.cells.forEach(row=>row.push({value:''}));t.cols++;}
        if(action==='row-remove'||action==='col-remove'){const isRow=action==='row-remove';if((isRow?t.rows:t.cols)<=1)throw Error('마지막 셀은 제거할 수 없습니다.');const removed=isRow?t.cells.at(-1):t.cells.map(row=>row.at(-1));if(removed.some(c=>c.value!==''||c.figure))throw Error('마지막 행·열에 입력한 내용이 있습니다. 먼저 비워주세요.');if(t.merges.some(m=>isRow?m.r+m.rs>=t.rows:m.c+m.cs>=t.cols))throw Error('마지막 행·열의 병합을 먼저 풀어주세요.');if(isRow){t.cells.pop();t.rows--;t.headerRows=Math.min(t.headerRows,t.rows);}else{t.cells.forEach(row=>row.pop());t.cols--;}}
        if(action==='merge')mergeCells(t,selection.range);if(action==='unmerge'){const [r,c,er,ec]=selection.range;t.merges=t.merges.filter(m=>!(r<m.r+m.rs&&er>=m.r&&c<m.c+m.cs&&ec>=m.c));}
        if(action==='cell-image-remove')t.cells[selection.range[0]][selection.range[1]].figure=null;
        if(action==='diagonal')t.diagonal=t.diagonal?null:{row:'행 항목',col:'열 항목'};
      });return;
    }
  }catch(err){status(err.message,true);}
});
function imageHolder(q,key){const [kind,id,r,c]=key.split(':');return kind==='block'?q.blocks.find(b=>b.id===id):kind==='choice'?q.choices.find(c=>c.id===id):kind==='cell'?(id==='choices'?q.choiceTable:q.blocks.find(b=>b.id===id)?.table)?.cells[Number(r)]?.[Number(c)]:null;}
// 새 문항: 유형 → 자료 구조 2번 클릭. 배치는 자동이고, 자료 종류는 만든 뒤 엑셀에서 칸마다 고른다.
// 기출 「변형」: 기출 PDF를 편집 가능한 한글 문항으로 바꿔(AI 없음, 변환 엔진 assets/exampool/convert) 새 문항 카드로 연다.
// 원본 PDF는 5E 공개 게이트웨이(공유 폴더 「기출문제」)에서 받는다. 원본 출처는 근거로 붙고, 기준 용지는 원본 비율(B4).
// 새 문항 번호: 「문항 개수 + 1」은 중간 문항을 지운 뒤 이미 있는 번호와 겹쳤다(11-03 탭 2·2). 가장 큰 번호 다음으로.
const nextNumber=()=>String(data.questions.reduce((m,q)=>Math.max(m,parseInt(q.number,10)||0),0)+1);
let convertingPast=null;
// 「변형」 진행 표시: 누른 단추 자리에 고리와 단계 글(준비 → 원본 받는 중 → 바꾸는 중 → 카드 여는 중)을 보인다.
// 목록이 다시 그려져도 card-editor가 pastBusy()를 보고 같은 표시를 그린다.
let pastBusy=null;
// 「변형」 작업 상자(10-23 지적 4): 오른쪽 아래에 단계(스캔 → 문항 카드 → 한글 조판)를 보여 주고, 처리하는 동안 다른 작업을 그대로 한다.
// 11-03: 여러 개를 줄 세워 바꾸므로 상자는 한 줄에 하나씩(끝 → n번 · 하는 중 단계 · 기다림 빼기 · 실패 다시). 하나만 바꿨고 그 카드로 옮겨 갔으면 저절로 닫는다.
const JOB_STEPS=['문항 스캔','문항 카드 작성','한글 조판 작성'],jobStep=stage=>/카드 여는|조판/.test(stage||'')?2:/한글 문항/.test(stage||'')?1:0;
function jobBox(){let n=document.querySelector('#job-box');if(!n){n=document.createElement('section');n.id='job-box';n.setAttribute('role','status');n.setAttribute('aria-live','polite');document.body.append(n);
  n.addEventListener('click',e=>{const open=e.target.closest('[data-job-open]');if(open){const q=data.questions.find(x=>x.id===open.dataset.jobOpen);if(q){current=q;openCard(q.id);cardEditor.showHwp?.();}if(pastBatch?.ended){n.hidden=true;pastBatch=null;}return;}
    const drop=e.target.closest('[data-job-drop]');if(drop){unqueuePast(drop.dataset.jobDrop);return;}
    if(e.target.closest('[data-job-retry-all]')){retryWhole(pastBatch?.rows.filter(r=>r.whole&&r.state==='image'&&r.item)||[]);return;}
    const again=e.target.closest('[data-job-retry]');if(again){const row=pastBatch?.rows.find(r=>r.id===again.dataset.jobRetry&&(r.state==='fail'||r.state==='image'));if(row?.whole){retryWhole([row]);return;}if(row){pastBatch.rows=pastBatch.rows.filter(r=>r!==row);queuePast(row.item,{go:false});}return;}
    if(e.target.closest('[data-job-close]')){n.hidden=true;if(pastBatch?.ended)pastBatch=null;}});}return n;}
function showBatch(){const B=pastBatch;if(!B)return;const n=jobBox(),one=!B.whole&&B.rows.length===1&&B.rows[0];
  // 11-20 시험지 통째로 변환(시안 태그 5): 그림으로 넣은 줄·실패한 줄을 맨 위로.
  const rows=B.whole?[...B.rows.filter(r=>r.state==='image'||r.state==='fail'),...B.rows.filter(r=>r.state!=='image'&&r.state!=='fail')]:B.rows;
  const done=rows.filter(r=>r.state==='done'||r.state==='image').length,fail=rows.filter(r=>r.state==='fail').length,now=rows.find(r=>r.state==='now'),at=now?jobStep(now.stage):3;
  n.hidden=false;n.dataset.state=B.ended?(fail?'error':'done'):'busy';
  const head=one?(one.state==='fail'?'변형 실패':one.state==='done'?'변형 완료':one.state==='image'?'그림으로 넣음':'변형 중'):B.whole&&B.ended?`변환 ${rows.length}문항`:`변형 ${rows.length}개`,sub=one?one.title:B.ended?(fail?`${done}개 끝 · ${fail}개 실패`:'모두 끝'):`${done}개 끝${now?' · 1개 하는 중':''}`;
  let body,sum='';
  if(B.whole&&B.ended){const wr=rows.filter(r=>r.whole),han=wr.filter(r=>r.state==='done').length,img=wr.filter(r=>r.state==='image'),again=img.some(r=>r.item);
    sum=`<div class="job-sum"><span>${[han?`${han}문항 한글로`:'',img.length?`${img.length}문항 그림으로 넣음`:''].filter(Boolean).join(' · ')||'넣은 문항 없음'}</span>${again?'<button type="button" class="mini" data-job-retry-all title="그림으로 넣은 문항을 한글 문항으로 다시 바꿔 봅니다">다시 시도</button>':''}</div>`;}
  if(one&&one.state==='image')body=`<p class="job-err">${E(one.error||'')}</p><button type="button" class="job-open" data-job-open="${E(one.qid)}">${E(one.number)}번 카드 보기</button>${one.item?`<button type="button" class="job-open" data-job-retry="${E(one.id)}" title="한글 문항으로 다시 바꿔 봅니다">다시 시도</button>`:''}`; // 11-22 한 문항 그림 대체
  else if(one)body=one.state==='fail'?`<p class="job-err">${E(one.error)}</p><button type="button" class="job-open" data-job-retry="${E(one.id)}">다시</button>`:`<ol class="lp-steps">${JOB_STEPS.map((x,i)=>`<li data-at="${i<at?'done':i===at?'now':''}">${i+1}. ${x}</li>`).join('')}</ol>${one.state==='done'&&!B.moved?`<button type="button" class="job-open" data-job-open="${E(one.qid)}">${E(one.number)}번 카드 보기</button>`:''}`;
  else body=`<ol class="job-list">${rows.map(r=>`<li data-state="${r.state}">${r.state==='now'?'<i class="busy-ring" aria-hidden="true"></i>':`<b aria-hidden="true">${r.state==='done'?'✓':r.state==='fail'?'!':r.state==='image'?'▣':''}</b>`}<em title="${E(r.state==='fail'||r.state==='image'?r.error||r.title:r.title)}">${E(r.title)}${r.state==='done'?` → ${E(r.number)}번`:r.state==='image'?` → ${E(r.number)}번 · 그림으로 넣음`:''}</em>${
    r.state==='done'?`<button type="button" class="mini" data-job-open="${E(r.qid)}">열기</button>`:r.state==='image'?(r.item?`<button type="button" class="mini" data-job-retry="${E(r.id)}" title="한글 문항으로 다시 바꿔 봅니다">다시 시도</button>`:`<button type="button" class="mini" data-job-open="${E(r.qid)}">열기</button>`):r.state==='fail'?`<button type="button" class="mini" data-job-retry="${E(r.id)}">다시</button>`:r.state==='wait'?(r.whole?'<small>기다림</small>':`<small>기다림</small><button type="button" class="mini" data-job-drop="${E(r.id)}">빼기</button>`):`<small>${E(JOB_STEPS[jobStep(r.stage)])}</small>`}</li>`).join('')}</ol>`;
  n.innerHTML=`<div class="job-head"><b>${E(head)}</b><span>${E(sub)}</span><button type="button" data-job-close aria-label="닫기">×</button></div>${sum}${body}`;
  showWholeProgress();
  for(const ol of document.querySelectorAll(`.lp-steps[data-steps]`))ol.querySelectorAll('li').forEach((li,i)=>li.dataset.at=i<at?'done':i===at?'now':'');}
function pastStage(stage){if(!pastBusy)return;pastBusy.stage=stage;const row=pastBatch?.rows.find(r=>r.id===pastBusy.id&&r.state==='now');if(row)row.stage=stage;showBatch();libView?.refreshJob();pickCart();
  for(const b of document.querySelectorAll(`[data-cvconvert="${CSS.escape(pastBusy.id)}"]`)){
    if(!b.hasAttribute('aria-busy')){b.style.minWidth=b.offsetWidth+'px';b.setAttribute('aria-busy','true');}b.innerHTML=busyHtml(stage);
    const f=b.closest('figure.past');if(f){f.toggleAttribute('data-busy',true);const o=f.querySelector('.past-busy');if(o)o.querySelector('span').textContent=stage;else f.querySelector('.past-pic')?.insertAdjacentHTML('afterend',pastBusyHtml(stage));}}
  status(`${pastBusy.title} · ${stage}… (AI 없음)`);}
// 실패하면 그 그림 위에 짧은 이유를 4초 남긴다(맨 아래 상태 줄만으로는 놓치기 쉬움).
function pastIdle(failure=''){const id=pastBusy?.id;pastBusy=null;if(id&&!failure)queueMicrotask(()=>clearPastBusy(document));queueMicrotask(()=>{libView?.refreshJob();pickCart();});if(id)for(const b of document.querySelectorAll(`[data-cvconvert="${CSS.escape(id)}"]`)){b.removeAttribute('aria-busy');b.style.minWidth='';b.textContent='변형';const f=b.closest('figure.past');f?.removeAttribute('data-busy');const o=f?.querySelector('.past-busy');
    if(o&&failure){o.dataset.error='true';o.querySelector('.busy-ring')?.remove();o.querySelector('span').textContent=failure;setTimeout(()=>o.remove(),4000);}else o?.remove();}}
// 변형 줄(11-03): 「변형」은 언제 눌러도 줄에 들어가 차례대로 바꾼다(예전: 하나 바꾸는 동안 다른 것은 「끝나면 다시 눌러 주세요」).
// 줄에 있는 것을 다시 누르면 뺀다. 처음 끝난 카드로 바로 옮겨 가고(문항 카드·보관함에서 누른 것만), 나머지는 위 번호 탭에만 생긴다(안 가).
const pastQueue=[];let pastBatch=null,pastRunning=false;
const pastQueued=id=>{const k=pastQueue.findIndex(x=>x.item.id===id);return k<0?0:k+1+(pastRunning?1:0);};
function queuePast(items,{go=true}={}){
  const list=[].concat(items).filter(i=>i&&i.id!==pastBusy?.id&&!pastQueued(i.id));if(!list.length)return;
  const room=500-data.questions.length-pastQueue.length-(pastBusy?1:0);if(room<=0){status('문항은 500개까지 만들 수 있습니다.',true);return;}
  if(!pastBatch||pastBatch.ended)pastBatch={rows:[],moved:false,ended:false};
  for(const item of list.slice(0,room)){pastQueue.push({item,from:go?view.name:''});pastBatch.rows.push({id:item.id,item,title:item.title,state:'wait',stage:''});}
  if(list.length>room)status(`문항은 500개까지라 ${room}개만 줄에 넣었습니다.`,true);
  if(!pastRunning)void runPastQueue();markQueued();showBatch();
}
function unqueuePast(id){const k=pastQueue.findIndex(x=>x.item.id===id);if(k<0)return false;pastQueue.splice(k,1);
  if(pastBatch){pastBatch.rows=pastBatch.rows.filter(r=>!(r.id===id&&r.state==='wait'));if(!pastBatch.rows.length){pastBatch=null;jobBox().hidden=true;}else showBatch();}markQueued();return true;}
function postWholeProgress(detail){if(!embedded)return;try{window.parent.postMessage({channel:'5e-question-sheet',action:'whole-progress',...detail},OWN);}catch{}}
async function runPastQueue(){pastRunning=true;try{while(pastQueue.length){const {item,from,row,whole}=pastQueue.shift();markQueued();await convertPast(item,{go:from,row,whole});}}finally{pastRunning=false;}
  if(pastBatch){pastBatch.ended=true;const B=pastBatch;showBatch();
    if(B.whole?.directHwp){const exam=examById(data,B.whole.examId);B.whole.directHwp=false;if(exam&&exam.items.length)void sendExam(exam);else postWholeProgress({stage:'error',error:'변환된 문항이 없어 시험지를 열지 못했습니다.'});return;}
    if(B.rows.length===1&&B.rows[0].state==='done'&&B.moved){jobBox().hidden=true;pastBatch=null;}}}
// 줄에서 기다리는 기출: 그림 위에 「차례 기다림 · n번째」, 단추는 「빼기」. 다시 그린 목록에도 맞춘다(card-editor가 부른다).
function markQueued(root=document){
  for(const b of root.querySelectorAll('[data-cvconvert]')){const id=b.dataset.cvconvert,k=pastQueued(id),f=b.closest('figure.past');
    if(k){b.dataset.queued='true';b.textContent='빼기';b.title='줄에서 빼기';if(f){f.dataset.wait='true';const o=f.querySelector('.past-wait');const t=`차례 기다림 · ${k}번째`;if(o)o.querySelector('span').textContent=t;else f.querySelector('.past-pic')?.insertAdjacentHTML('afterend',`<div class="past-busy past-wait" role="status"><span>${t}</span></div>`);}}
    else if(b.dataset.queued){delete b.dataset.queued;if(!b.hasAttribute('aria-busy'))b.textContent='변형';b.title='편집 가능한 한글 문항으로 바꿔 새 문항 카드로 엽니다(AI 없음)';if(f){delete f.dataset.wait;f.querySelector('.past-wait')?.remove();}}}}
// 11-22: 기출 정답(science-answers.json, 라이브러리 정답 형광과 같은 자료)을 카드 정답 칸 번호(0~4)로. 정답표 번호는 1~5, 여러 개면 첫째, []·null·범위 밖이면 null.
export function answerIndexOf(acc){const n=Array.isArray(acc)?Number(acc[0]):NaN;return Number.isInteger(n)&&n>=1&&n<=5?n-1:null;}
async function pastAnswerIndex(item){try{const {loadAnswerBook,acceptedAnswers}=await import('../answers/answers.js?v=1107');return answerIndexOf(acceptedAnswers(await loadAnswerBook(),item.pdfFile,item.no));}catch{return null;}}
const pdfDownloadCache=new Map();
function cachedDrivePdf(drive,path){
  if(!pdfDownloadCache.has(path)){
    if(pdfDownloadCache.size>=3)pdfDownloadCache.delete(pdfDownloadCache.keys().next().value);
    const p=Promise.resolve(drive.downloadDriveFile(path)).catch(e=>{pdfDownloadCache.delete(path);throw e;});
    pdfDownloadCache.set(path,p);
  }
  return pdfDownloadCache.get(path);
}
async function loadPastForIds(ids){
  const list=ids.filter(id=>typeof id==='string'&&/^[a-z]\d_\d{4}_\d{2}_\d{2}$/i.test(id));
  if(!list.length)return [];
  const kiceNeed=list.some(id=>/_(06|09|11)_\d{2}$/i.test(id));
  const hakSubjects=[...new Set(list.filter(id=>!/_(06|09|11)_\d{2}$/i.test(id)).map(id=>id.slice(0,2).toLowerCase()))];
  const tasks=[];
  if(kiceNeed)tasks.push(loadPast());
  if(hakSubjects.length)tasks.push(loadPastQuestions(hakSubjects,'hakpyeong').then(r=>r.items||[]));
  const parts=await Promise.all(tasks);
  return parts.flat();
}
async function convertPast(item,{go=false,row:given=null,whole=null}={}){
  const row=given||pastBatch?.rows.find(r=>r.id===item.id&&r.state==='wait');
  if(data.questions.length>=500){if(row){row.state='fail';row.error='문항은 500개까지 만들 수 있습니다.';}status('문항은 500개까지 만들 수 있습니다.',true);return;}
  if(row)row.state='now';convertingPast=item.title;pastBusy={id:item.id,title:item.title,stage:''};pastStage('준비 중');
  try{
    // 11-03: 밤새 미리 바꿔 둔 문항이 있으면 그걸 받는다(PDF 받기·변환 없음). 없거나 엔진이 바뀌었으면 아래처럼 그 자리에서.
    const pre=await (await import('./preconverted.js')).preconverted(item);
    let converted=pre;
    if(!pre){
    const engine=await import('../convert/kice-engine.js?v=1019-convert'),drive=await import('../convert/es/drive-source.mjs');
    engine.setPdfSource(name=>{const path=name===item.pdfFile?item.publicPath:null;if(!path)throw Error('원본 PDF 경로를 찾지 못했습니다.');pastStage('원본 받는 중');return cachedDrivePdf(drive,path).then(r=>{pastStage('한글 문항으로 바꾸는 중');return r;});});
    pastStage('원본 받는 중');
    const r=item.record||[];
    const source={id:item.id,subject:item.subject,title:item.title,page:item.page,box:item.box,pdfFile:item.pdfFile,publicPath:item.publicPath,no:String(item.no),
      ...(item.nativeImageBoxes?.length?{nativeImageBoxes:item.nativeImageBoxes}:{}),
      ...(r.length?{form:r[0],struct:r[1],layout:r[2],choiceShape:r[3],choiceArrange:r[4]}:{})};
    converted=await engine.convertKice(source,{number:'0'});
    }else pastStage('한글 문항으로 바꾸는 중');
    const {question:q,diag}=converted;
    q.references=[{target:'question',label:`원본 기출 · ${item.title}`.slice(0,300),quote:'',page:item.page}];if(!q.source||q.source===item.title)q.source=`기출 변형 · ${item.title}`.slice(0,300);
    q.workflow='draft';
    if(!Number.isInteger(q.answer)&&q.type!=='서술형'){const a=await pastAnswerIndex(item);if(a!=null)q.answer=a;}// 11-22: 라이브러리가 형광으로 보여 주는 정답을 카드에도
    pastStage('카드 여는 중');
    const ok=mutate(()=>{q.number=nextNumber();data.questions.push(q);if(whole){placeWhole(whole,q,row);return;}const exam=['exam','card','desk'].includes(view.name)&&view.examId&&examById(data,view.examId);if(exam){addToExam(data,exam.id,q.id);renumberExam(data,exam.id);}});
    if(!ok){if(whole&&row)await wholeImage(row,'시험지에 넣지 못했습니다');return;}
    if(row){row.state='done';row.qid=q.id;row.number=whole?String(whole.no):q.number;row.imageQid=null;}
    // 처음 끝난 것만 그 카드로 간다(누른 화면 그대로일 때). 왼쪽 기출 칸은 보던 자리 그대로.
    const move=go&&go===view.name&&pastBatch&&!pastBatch.moved;if(move){pastBatch.moved=true;openCard(q.id);}
    showBatch();
    const warn=(diag?.notes||[]).filter(n=>/못|확인|제외|원본 참고/.test(n));
    const done=`${item.title} → ${q.number}번 문항으로 가져왔습니다 · 원본은 근거로 연결${warn.length?' · 확인: '+warn[0]:''}`;
    status(done);notice(move?`${item.title}을 ${q.number}번 문항으로 만들었습니다 · 되돌리기 ⌘Z`:done);setTimeout(()=>status(done),1500);// 자동 저장 표시가 덮지 않게 한 번 더
  }catch(e){
    // 11-20 시험지 통째로 변환: 한글로 못 바꾼 문항은 비우지 않고 원본 그림 문항으로 넣는다(그 줄은 맨 위로, 줄마다 다시 시도).
    if(whole&&row){pastIdle();await wholeImage(row,`한글로 바꾸지 못했습니다 · ${e.message}`);}
    // 11-22: 한 문항 「변형」도 실패로 끝내지 않는다(선지가 그림인 문항 등 원본 분리 실패) — 원본 문항 그림 한 장짜리 문항으로 넣고 그 카드로 간다.
    else if(!(await singleImage(item,row,go,e))){pastIdle(`가져오지 못했습니다 · ${e.message}`);if(row){row.state='fail';row.error=e.message;}showBatch();status(`${item.title} 변환 실패: ${e.message}`,true);}}
  finally{convertingPast=null;pastIdle();}
}
// ── 11-20 시안 「시험지 통째로 변환」(시험지통째변환/index.html 태그 3·4·5·6) ──
// 5E 라이브러리 PDF 보기에서 보낸 시험지 하나(번호순 문항 + 문항 그림)를 새 시험지(시험 이름)에 원래 번호 순서로 담는다.
// 평가원 문항은 위 「변형」 줄로 한글 문항이 되고, 못 바꾼 문항·학평 문항은 원본 그림 한 장짜리 문항으로 들어간다(실패로 끝나지 않음).
// 들어오는 차례와 상관없이 자리는 원래 번호로 정한다 — 예전 「시험지에 넣기」는 끝난 차례대로 맨 뒤에 붙였다.
function wholeAt(run,exam,no){const k=exam.items.findIndex(id=>(run.nos.get(id)??Infinity)>no);return k<0?exam.items.length:k;}
// mutate 안에서 부른다: q는 이미 data.questions에 있다. 그 번호의 그림 문항이 있으면 그 자리를 바꿔 낀다(다시 시도).
function placeWhole(whole,q,row){const run=whole.run,exam=examById(data,run.examId),old=row?.imageQid&&data.questions.find(x=>x.id===row.imageQid);
  if(exam){let at=old&&exam.items.includes(old.id)?exam.items.indexOf(old.id):wholeAt(run,exam,whole.no);
    if(old){removeFromExam(data,old.id);data.questions=data.questions.filter(x=>x!==old);run.nos.delete(old.id);}
    addToExam(data,exam.id,q.id,at);run.nos.set(q.id,whole.no);renumberExam(data,exam.id);wholeBreaks(run,exam,whole.no,row?.item);}
  else if(old)data.questions=data.questions.filter(x=>x!==old);}
// 12-07(사용자 「실제 수능 문제지처럼」): 원본 시험지에서 문항이 놓인 쪽·단(기출 목록의 page·box)을 기억해, 원본에서 새 단·쪽을 시작한 문항에
// 「다음 단에서 시작」(exam.breaks)을 단다 — 묶을 때 원본과 같은 쪽·단 배치를 따른다(안 들어가면 묶기가 알아서 더 넘긴다).
// 단: 상자 가운데가 쪽 왼쪽 300pt 안이면 왼쪽 단(기출 PDF는 A3·B4·A4 — 왼쪽 단 가운데는 어느 용지든 300pt 안, 오른쪽 단은 밖).
function wholeBreaks(run,exam,no,item){
  const box=Array.isArray(item?.box)?item.box:null;if(box&&Number.isFinite(item.page))(run.where||=new Map()).set(no,`${item.page}:${(box[0]+box[2])/2>300?1:0}`);
  if(!run.where?.size)return;const breaks={...(exam.breaks||{})};let prev=null;
  for(const id of exam.items){const n=run.nos.get(id);if(n===undefined){prev=null;continue;}
    const here=run.where.get(n),before=prev===null?undefined:run.where.get(prev);
    if(here&&before&&here!==before)breaks[id]=true;else if(here&&before)delete breaks[id];prev=n;}
  if(Object.keys(breaks).length)exam.breaks=breaks;else delete exam.breaks;}
const WHOLE_IMAGE_RE=/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]*={0,2}$/;
// 문항 그림을 시험지 보관 규칙(png·jpeg·webp, 8MB 미만)에 맞춘다. 못 맞추면 ''.
async function wholeFigureData(url){if(!url)return '';if(WHOLE_IMAGE_RE.test(url)&&url.length<6*1024*1024)return url;
  try{const img=await loadImage(url),k=Math.min(1,2400/Math.max(img.naturalWidth||img.width,img.naturalHeight||img.height,1)),c=document.createElement('canvas');c.width=Math.max(1,Math.round((img.naturalWidth||img.width)*k));c.height=Math.max(1,Math.round((img.naturalHeight||img.height)*k));
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);const out=c.toDataURL('image/jpeg',.9);return WHOLE_IMAGE_RE.test(out)&&out.length<8*1024*1024?out:'';}catch{return '';}}
// 라이브러리가 그림을 보내지 못했으면 5E_exam 기출 원본에서 그 문항을 잘라 온다.
// 11-22: 그림 한 장이 곧 문항이므로 그림 속 원본 번호(「20.」)는 지우고, 아래 「확인 사항」 상자 조각은 뺀다(past-pdf.js bare).
async function pastQuestionData(item){if(!item)return '';try{const {croppedQuestion}=await import('./past-pdf.js');const r=await croppedQuestion(item,[],{bare:true});if(!r?.url)return '';
  const blob=await (await fetch(r.url)).blob();return await new Promise(res=>{const f=new FileReader();f.onload=()=>res(String(f.result||''));f.onerror=()=>res('');f.readAsDataURL(blob);});}catch{return '';}}
function wholeImageQuestion(run,row,figure){const q=newQuestion('0','객관식','그림');q.blocks=q.blocks.filter(x=>x.kind==='figure');/* 빈 「자료 설명」 칸은 뺀다 — 원본 그림 한 장짜리 */const b=q.blocks[0],title=row.title||`${run.title} ${row.whole.no}번`;
  if(b&&figure)b.figure={name:`${title}.png`.slice(0,240),data:figure};
  q.source=`기출 그림 · ${title}`.slice(0,300);q.figureOnly=true;/* 빈 발문·①~⑤를 그리지 않음(handoff.js) · 배점은 기본 3점 그대로 */q.references=[{target:'question',label:`원본 기출 · ${title}`.slice(0,300),quote:''}];q.workflow='draft';
  if(!figure)q.ask=`${title} — 원본 그림을 넣지 못했습니다. 5E 라이브러리에서 이 문항을 잘라 그림 칸에 넣으세요.`;
  return q;}
// 11-22: 한 문항 변형이 한글로 못 바꾼 경우 — 원본 문항 그림 한 장으로 넣는다. 그림도 못 받으면 false(예전처럼 실패 표시).
async function singleImage(item,row,go,error){
  const figure=await wholeFigureData(await pastQuestionData(item));if(!figure)return false;
  const q=wholeImageQuestion({title:item.title},{title:item.title,whole:{no:item.no}},figure);
  q.name=String(item.title||'').slice(0,240);// 11-22: 카드 제목을 「발문을 입력하세요」 대신 원본 출처(예: 2008학년도 6월 물리Ⅱ 20번)로 — 시험지에는 찍히지 않음
  {const a=await pastAnswerIndex(item);if(a!=null)q.answer=a;}// 11-22: 그림으로 넣어도 라이브러리가 아는 정답은 카드에
  const ok=mutate(()=>{q.number=nextNumber();data.questions.push(q);const exam=['exam','card','desk'].includes(view.name)&&view.examId&&examById(data,view.examId);if(exam){addToExam(data,exam.id,q.id);renumberExam(data,exam.id);}});
  if(!ok)return false;
  pastIdle();if(row){row.state='image';row.error=`한글로 바꾸지 못했습니다 · ${error.message}`;row.qid=q.id;row.imageQid=q.id;row.number=q.number;}
  const move=go&&go===view.name&&pastBatch&&!pastBatch.moved;if(move){pastBatch.moved=true;openCard(q.id);}
  showBatch();const msg=`${item.title}은 한글로 바꾸지 못해 원본 그림 한 장으로 ${q.number}번 문항에 넣었습니다 · 「다시」로 한글 변형을 다시 시도할 수 있습니다`;status(msg);notice(msg);return true;}
// 그림 문항으로 넣는다(이미 그 번호의 그림 문항이 있으면 그대로 두고 상태만).
async function wholeImage(row,reason){const run=row.whole.run;
  if(row.imageQid&&data.questions.some(x=>x.id===row.imageQid)){row.state='image';row.error=reason;row.number=String(row.whole.no);showBatch();return;}
  const figure=await wholeFigureData(row.whole.data)||await wholeFigureData(await pastQuestionData(row.item));const q=wholeImageQuestion(run,row,figure);
  const ok=mutate(()=>{q.number=nextNumber();data.questions.push(q);placeWhole(row.whole,q,null);});
  row.state=ok?'image':'fail';row.error=ok?reason:'시험지에 넣지 못했습니다';if(ok){row.qid=q.id;row.imageQid=q.id;row.number=String(row.whole.no);}showBatch();}
// 12-07(사용자 「한 문항 오류가 한 부 전체를 막지 않게」): 통째 변환 시험지(exam.whole)에서 한글 조판이 안 되는 기출 변환 문항은
// 그 자리에 원본 문항 그림(wholeImageQuestion)을 넣고 계속 묶는다. 바꾼 문항은 보관함에 남겨 나중에 고칠 수 있다. 바꿨으면 설명 글, 못 바꾸면 null.
async function wholeFallback(exam,q,reason){
  if(!exam?.whole||!q?.kice?.id||q.figureOnly)return null;
  let item=null;try{item=(await loadPastForIds([q.kice.id])).find(x=>x.id===q.kice.id)||null;}catch{}
  const no=item?.no??Number(String(q.kice.id).split('_').pop()),title=item?.title||`${exam.title} ${no}번`;
  const figure=await wholeFigureData(await pastQuestionData(item));if(!figure)return null;
  const img=wholeImageQuestion({title:exam.title},{title,whole:{no}},figure);
  const ok=mutate(()=>{const at=exam.items.indexOf(q.id);if(at<0)return;img.number=q.number;data.questions.push(img);exam.items.splice(at,1,img.id);
    for(const k of ['breaks','after'])if(exam[k]&&Object.hasOwn(exam[k],q.id)){exam[k][img.id]=exam[k][q.id];delete exam[k][q.id];}
    renumberExam(data,exam.id);},{render:false});
  return ok?{text:`${img.number}번(${String(reason||'').replace(/\s+/g,' ').slice(0,80)})`,q:img}:null;}
function retryWhole(list){if(!list.length||!pastBatch)return;for(const row of list){row.state='wait';row.stage='';pastQueue.push({item:row.item,from:'',row,whole:row.whole});}
  pastBatch.ended=false;const run=list[0].whole.run;run.panel=true;run.total=pastBatch.rows.filter(r=>r.whole?.run===run).length;
  if(!pastRunning)void runPastQueue();markQueued();showBatch();}
async function receiveWhole(whole){
  const seen=new Set(),rows=(Array.isArray(whole.rows)?whole.rows:[]).map(r=>({no:Number(r?.no),id:typeof r?.id==='string'&&/^[a-z]\d_\d{4}_\d{2}_\d{2}$/i.test(r.id)?r.id:null,name:String(r?.name||'').slice(0,200),data:typeof r?.data==='string'?r.data:''}))
    .filter(r=>Number.isInteger(r.no)&&r.no>0&&r.no<1000&&!seen.has(r.no)&&seen.add(r.no)).sort((a,b)=>a.no-b.no).slice(0,100);
  if(!rows.length){status('변환할 문항이 없습니다.',true);return;}
  if(data.questions.length+rows.length>500){status(`문항은 500개까지 만들 수 있어 ${rows.length}문항을 담지 못했습니다 · 휴지통·안 쓰는 문항을 정리해 주세요.`,true);return;}
  let all=[];if(rows.some(r=>r.id))try{all=await loadPastForIds(rows.map(r=>r.id));}catch(error){status(`기출 목록을 불러오지 못해 그림 문항으로 넣습니다 · ${error.message}`,true);}
  const exam=createExam(String(whole.title||'').trim().slice(0,200)||undefined);if(!exam)return;
  // 12-07: 통째 변환 시험지 표시 — 보낼 때 조판하지 못한 문항을 원본 그림 문항으로 대신 넣고 시험지는 만든다(wholeFallback).
  // 12-08: 수능 과탐 첫면 양식(유의 사항 제거)을 기본으로 적용하고 학년도·시험명·과목명 머리를 채운다.
  const wholeCode=String(whole.code||'').trim();
  mutate(()=>{exam.whole=true;if(wholeCode)exam.wholeCode=wholeCode;},{render:false});
  if(whole.directHwp)postWholeProgress({stage:'read',title:exam.title,done:0,total:rows.length});
  if(wholeCode){try{await ensureBuiltinForms();if(typesetForms.some(f=>f.id==='form_builtin_csat_science'))mutate(()=>{applyFrame(exam,'form:form_builtin_csat_science',typesetForms);},{render:false});}catch(e){console.warn('[5E_exam] 수능 양식 적용 실패',e);}}
  const run={examId:exam.id,title:exam.title,total:rows.length,nos:new Map(),panel:!whole.directHwp,directHwp:!!whole.directHwp,code:wholeCode};
  if(!pastBatch||pastBatch.ended)pastBatch={rows:[],moved:false,ended:false};
  pastBatch.whole=run;
  const queued=[],images=[];
  for(const r of rows){const item=r.id&&all.find(x=>x.id===r.id)||null,title=item?item.title:`${run.title} ${r.no}번`;
    const row={id:item?item.id:`whole-${exam.id}-${r.no}`,item,title,state:'wait',stage:'',whole:{run,no:r.no,data:r.data}};pastBatch.rows.push(row);
    if(item)queued.push({item,from:'',row,whole:row.whole});else images.push(row);}
  show('exam',{examId:exam.id,examStep:2});
  status(queued.length?`「${exam.title}」 ${rows.length}문항을 한글 문항으로 바꿔 담는 중…`:`「${exam.title}」 ${rows.length}문항을 그림 문항으로 담는 중…`);
  showBatch();
  // 기출 목록에 없는 문항(학평 등)은 그림 문항으로 한 번에 넣는다(되돌리기 한 번).
  if(images.length){const figures=await Promise.all(images.map(row=>wholeFigureData(row.whole.data))),made=images.map((row,k)=>wholeImageQuestion(run,row,figures[k]));
    const ok=mutate(()=>{made.forEach((q,k)=>{q.number=nextNumber();data.questions.push(q);placeWhole(images[k].whole,q,null);});});
    images.forEach((row,k)=>{row.state=ok?'image':'fail';row.error=ok?'5E_exam 기출 목록에 없어 그림으로 넣었습니다':'시험지에 넣지 못했습니다';if(ok){row.qid=made[k].id;row.imageQid=made[k].id;row.number=String(row.whole.no);}});}
  for(const e of queued)pastQueue.push(e);
  if(queued.length){if(!pastRunning)void runPastQueue();markQueued();}
  else if(!pastRunning){pastBatch.ended=true;if(run.directHwp){run.directHwp=false;void sendExam(exam);}}
  showBatch();
  if(!queued.length)status(`「${exam.title}」에 ${rows.length}문항을 그림 문항으로 넣었습니다 · 원래 번호 순서`);
}
// 가운데 진행(태그 3): 「<시험 이름> 변환 중 · n / N」과 막대. 바깥을 누르면 닫히고 오른쪽 아래 「변형」 상자로 계속 보인다.
function showWholeProgress(){const B=pastBatch,run=B?.whole;let n=document.querySelector('#whole-progress');
  if(run?.directHwp){const rows=B.rows.filter(r=>r.whole?.run===run),done=rows.filter(r=>r.state==='done'||r.state==='image').length,total=rows.length||run.total;
    postWholeProgress({stage:'read',title:run.title,done,total});n?.remove();return;}
  if(!run||!run.panel||B.ended){n?.remove();return;}
  const rows=B.rows.filter(r=>r.whole?.run===run),done=rows.filter(r=>r.state==='done'||r.state==='image').length,total=rows.length||run.total;
  if(!n){n=document.createElement('div');n.id='whole-progress';n.setAttribute('role','status');n.setAttribute('aria-live','polite');document.body.append(n);}
  n.innerHTML=`<div class="wp-head"><b>${E(run.title)} 변환 중</b><span>${done} / ${total}</span></div><div class="wp-bar"><i style="width:${Math.round(done/Math.max(1,total)*100)}%"></i></div>`;}
document.addEventListener('pointerdown',e=>{const n=document.querySelector('#whole-progress');if(n&&!n.contains(e.target)){if(pastBatch?.whole)pastBatch.whole.panel=false;n.remove();}},true);
// 학교 양식 틀(10-29): 등록한 학교 양식(학습지 제외)과 그 조판 기준.
setFrameNames(id=>{const s=typesetStandards.find(x=>x.id===id);return s?.source?.kind==='hwp'?s.name:'';});
const schoolFrames=()=>typesetForms.filter(f=>f.kind!=='sheet'&&f.standardId&&typesetStandards.some(s=>s.id===f.standardId)).map(f=>({id:f.standardId,name:f.name}));
// 11-13 밤: 새 문항은 문항 카드로 바로 연다(작업 칸에 카드가 없으면 열리지 않던 결함). 앞 카드가 빈 카드면 저장하지 않는다.
function createQuestion(shape){const prevId=cardEditor.cardOn?.()?current?.id:null;return mutate(()=>{if(data.questions.length>=500)throw Error('문항은 500개까지 만들 수 있습니다.');current=questionFromShape(shape,nextNumber());
  if(shape.frame&&shape.frame!==KICE_ID){const s=typesetStandards.find(x=>x.id===shape.frame);if(s){current.standardId=s.id;if(s.paper?.size)current.paper=s.paper.size;}}data.questions.push(current);activeTab='composition';const exam=['exam','card','desk'].includes(view.name)&&view.examId&&examById(data,view.examId);if(exam){addToExam(data,exam.id,current.id);renumberExam(data,exam.id);}})&&(cardEditor.setCard(true),prevId&&prevId!==current.id&&dropIfBlank(prevId),show('card'),true);}
// 12-11 개편-E(사용자): 새 문항 카드는 유형 고르기 창을 거치지 않고 기본 틀(합답형 + 자료 2개 (가)·(나))로 바로 연다. 학교 틀은 마지막에 쓴 것.
function createDefaultQuestion(){const f=lastFrame();return createQuestion({...DEFAULT_SHAPE,subject:'all',frame:f===KICE_ID||schoolFrames().some(x=>x.id===f)?f:KICE_ID});}
// 유형·자료 구조·학교 틀 바꾸기: 카드 머리 틀 단추 → 틀 바꾸기 창(같은 창, 같은 기출 통계). 쓴 글·자료는 새 칸으로 옮긴다(templates.js reshapeQuestion).
function reshapeCurrent(shape){const q=current;if(!q||lockedNotice(q))return false;
  const run=()=>{if(mutate(()=>{reshapeQuestion(q,shape);if(shape.frame&&shape.frame!==KICE_ID){const s=typesetStandards.find(x=>x.id===shape.frame);if(s){q.standardId=s.id;if(s.paper?.size)q.paper=s.paper.size;}}else if(shape.frame===KICE_ID&&q.standardId&&typesetStandards.some(x=>x.id===q.standardId&&x.source?.kind==='hwp'))delete q.standardId;}))status(`틀을 ${FORMS[shape.form].name} · ${STRUCTS[shape.struct].name}(으)로 바꿨습니다. ⌘Z로 되돌릴 수 있습니다.`);};
  const lost=formLosses(q,shape.form);if(lost.length){const n=lost.reduce((a,b)=>a+b.lines.filter(l=>l.text.trim()).length,0);setTimeout(()=>void ask(`${FORMS[shape.form].name}(으)로 바꾸면 ${lost[0].kind==='bogi'?'보기':'대화'} ${n}줄을 지웁니다. ⌘Z로 되돌릴 수 있습니다.`,{title:'틀을 바꿀까요?',ok:'바꾸기',icon:'warn'}).then(yes=>{if(yes)run();}));return true;}
  run();return true;}
const newDialog=createNewQuestionDialog($('#new-dialog'),{frames:schoolFrames,onCreate:shape=>shape.change?reshapeCurrent(shape):createQuestion(shape)});
$('#new').onclick=()=>createDefaultQuestion();
function openReshape(){const q=current;if(!q)return;newDialog.open({change:true,form:formOf(q),struct:STRUCTS[q.structure]?q.structure:null,frame:q.standardId&&schoolFrames().some(f=>f.id===q.standardId)?q.standardId:KICE_ID});}
$('#edit-detail').onclick=()=>openDetail();
$('#detail-dialog').addEventListener('close',()=>{grid?.finish();renderRows();renderSheetView();grid?.refresh({questionId:current?.id});});
$('#add').onclick=()=>{addParent=null;$('#add-dialog').showModal();};$('#duplicate').onclick=()=>{if(!current||grid?.finish()===false)return;mutate(()=>{if(data.questions.length>=QUESTION_LIMIT)throw Error(`문항은 ${QUESTION_LIMIT}개까지 만들 수 있습니다.`);const c=workbenchCopy(current);c.number=nextNumber();data.questions.push(c);current=c;});};
function replay(which){grid?.finish(true);const source=which==='redo'?future:history,destination=which==='redo'?history:future,old=source.pop();if(!old)return;destination.push(copyTree(data));const id=current?.id,ideas=data.ideas;data=old;if(ideas)data.ideas=ideas;current=data.questions.find(q=>q.id===id)||data.questions[0]||null;editKey='';renderAll();remember();}
$('#undo').onclick=()=>replay('undo');$('#redo').onclick=()=>replay('redo');
// 열 머리 우클릭: 조판 보기 · 복제 · 삭제. (휴지통을 열 머리에 두면 '조판 보기'를 누르다 삭제가 눌린다.)
const ctx=document.createElement('div');ctx.id='ctx-menu';ctx.setAttribute('role','menu');ctx.hidden=true;document.body.append(ctx);
const closeCtx=()=>{ctx.hidden=true;};
document.addEventListener('pointerdown',e=>{if(!ctx.hidden&&!ctx.contains(e.target))closeCtx();},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!ctx.hidden){e.preventDefault();closeCtx();}},true);
$('#registry').addEventListener('contextmenu',e=>{const th=e.target.closest('thead th[data-id]');if(!th)return;e.preventDefault();const q=data.questions.find(x=>x.id===th.dataset.id);if(!q)return;choose(q);
  ctx.innerHTML=`<button type="button" role="menuitem" data-ctx="preview">조판 보기</button><button type="button" role="menuitem" data-ctx="duplicate">복제</button><button type="button" role="menuitem" data-ctx="delete" class="danger">삭제…</button>`;
  ctx.hidden=false;const w=ctx.offsetWidth,h=ctx.offsetHeight;Object.assign(ctx.style,{left:Math.min(e.clientX,innerWidth-w-8)+'px',top:Math.min(e.clientY,innerHeight-h-8)+'px'});ctx.querySelector('button').focus();});
ctx.addEventListener('click',e=>{const b=e.target.closest('[data-ctx]');if(!b||!current)return;closeCtx();if(b.dataset.ctx==='preview')void openTypeset();else if(b.dataset.ctx==='duplicate')$('#duplicate').click();else askDelete(current.id);});
// 문항 삭제: 카드·시트 열 머리의 휴지통, 구성 편집의 '문항 삭제' 모두 같은 확인 창을 쓴다. 되돌리기로 살릴 수 있다.
let pendingDelete=null;
function askDelete(arg){const ids=[].concat(arg).filter(id=>data.questions.some(q=>q.id===id));if(!ids.length||grid?.finish()===false)return;
  // 여러 문항(11-02 시안 select-delete-1102 ④): 지울 문항 이름, 시험지에 담긴 문항은 시험지에서도 빠진다는 것, ⌘Z 한 번에 되살림.
  const qs=ids.map(id=>data.questions.find(q=>q.id===id)),name=q=>q.managementId||q.number+'번 문항',held=qs.filter(q=>examOf(data,q.id)).length,msg=$('#delete-message');
  // 1.7.3: 제목은 물음, 설명은 남는 것·잃는 것(공용 확인 창 모양).
  $('#delete-title').textContent=`${ids.length===1?name(qs[0]):`문항 ${ids.length}개`}를 휴지통으로 옮길까요?`;
  if(ids.length===1&&!held)msg.textContent=`${TRASH_DAYS}일 동안 휴지통에서 되살릴 수 있고, ⌘Z로 바로 되돌릴 수 있습니다.`;
  else msg.innerHTML=`${ids.length>1?`${qs.slice(0,6).map(q=>E(name(q))).join(' · ')}${ids.length>6?` 외 ${ids.length-6}개`:''}<br>`:''}${held?`시험지에 담긴 문항 ${held}개는 시험지에서도 빠집니다.<br>`:''}${TRASH_DAYS}일 동안 휴지통에서 되살릴 수 있고, 그 뒤 자동으로 지워집니다.`;
  pendingDelete=()=>{const gone=new Set(ids),at=data.questions.findIndex(q=>gone.has(q.id));
    if(!mutate(()=>{trashQuestions(data,ids);if(current&&gone.has(current.id))current=data.questions[Math.min(at,data.questions.length-1)]||null;}))return;
    if(current&&gone.has(current.id))cardEditor.closeCardQuiet?.();status(`${ids.length>1?`문항 ${ids.length}개를`:'문항을'} 휴지통으로 옮겼습니다 · 왼쪽 「휴지통」에서 ${TRASH_DAYS}일 동안 되살릴 수 있습니다.`);};
  openDeleteDialog();}
// 11-15(시안 문항목록-시험지 9): 묶음 통째로 휴지통 — 시험지와 거기 든 문항(또는 한 파일에서 불러온 문항)을 함께. ⌘Z·휴지통에서 되살림.
function askDeleteGroup(examId,ids){const exam=examId?examById(data,examId):null;ids=ids.filter(id=>data.questions.some(q=>q.id===id));if(!exam&&!ids.length)return;
  $('#delete-title').textContent=`${exam?`시험지 「${exam.title}」와 문항 ${ids.length}개`:`문항 ${ids.length}개`}를 휴지통으로 옮길까요?`;
  $('#delete-message').textContent=`${TRASH_DAYS}일 동안 휴지통에서 되살릴 수 있고, ⌘Z로 바로 되돌릴 수 있습니다.`;
  pendingDelete=()=>{if(!mutate(()=>{
      const gone=trashGroup(data,exam,ids);
      if(current&&gone.has(current.id))current=data.questions[0]||null;
    }))return;
    if(exam&&view.examId===exam.id)view.examId=null;status(`${exam?`시험지 「${exam.title}」와 `:''}문항 ${ids.length}개를 휴지통으로 옮겼습니다 · ⌘Z로 되돌립니다`);};
  openDeleteDialog();}
// 시험지 삭제(11-02 시안 ⑥): 담긴 문항은 지우지 않고 보관함(출제 중·출제 완료)으로 돌려보낸다. ⌘Z로 되살림.
function askDeleteExam(id){const exam=examById(data,id);if(!exam)return;
  $('#delete-title').textContent=`「${exam.title}」 시험지를 휴지통으로 옮길까요?`;
  $('#delete-message').innerHTML=`${exam.items.length?`담긴 문항 ${exam.items.length}개는 지우지 않고 「출제 중인 문항」(완성한 문항은 「출제 완료」)으로 돌아갑니다.<br>`:''}${TRASH_DAYS}일 동안 휴지통에서 되살릴 수 있습니다.`;
  pendingDelete=()=>{if(!mutate(()=>{data.trash.exams.unshift({e:exam,at:new Date().toISOString()});data.exams=data.exams.filter(e=>e.id!==id);}))return;if(view.examId===id){view.examId=null;show('exams',{status:exam.status});}status(`「${exam.title}」 시험지를 휴지통으로 옮겼습니다 · 담긴 문항은 보관함으로 돌아갔습니다.`);};
  openDeleteDialog();}
// 시험지 복제(11-02 시안 ⑤): 문항은 한 시험지에만 담기므로 담긴 문항도 함께 복제한다(번호·여백·단 나누기 그대로).
function duplicateExam(id){const exam=examById(data,id);if(!exam)return;let copy=null;
  if(!mutate(()=>{if(data.questions.length+exam.items.length>500)throw Error('문항은 500개까지 만들 수 있어 시험지를 복제하지 못했습니다.');if(data.exams.length>=200)throw Error('시험지는 200개까지 만들 수 있습니다.');
    const map=new Map(),now=new Date().toISOString();for(const qid of exam.items){const q=data.questions.find(x=>x.id===qid);if(!q)continue;const d=duplicateQuestion(q);map.set(qid,d.id);data.questions.push(d);}
    copy={...clone(exam),id:crypto.randomUUID(),title:`${exam.title} 사본`.slice(0,200),status:'drafting',items:exam.items.map(q=>map.get(q)).filter(Boolean),createdAt:now,updatedAt:now};delete copy.sentAt;
    for(const k of ['after','breaks'])if(exam[k])copy[k]=Object.fromEntries(Object.entries(exam[k]).filter(([q])=>map.has(q)).map(([q,v])=>[map.get(q),v]));
    data.exams.push(copy);}))return;
  status(`「${copy.title}」을 만들었습니다 · 담긴 문항 ${copy.items.length}개도 함께 복제했습니다.`);}
// 시험지 이름 바꾸기(목록 ⋯ 메뉴): 그 자리에서 이름 칸으로.
function renameExamInline(id,row){const exam=examById(data,id),b=row?.querySelector('b');if(!exam||!b)return;const input=document.createElement('input');input.className='pv-rename';input.value=exam.title;input.maxLength=200;input.setAttribute('aria-label','시험지 이름');b.replaceWith(input);input.focus();input.select();
  let done=false;const finish=save=>{if(done)return;done=true;const v=input.value.trim();if(save&&v&&v!==exam.title)mutate(()=>{exam.title=v;exam.updatedAt=new Date().toISOString();});else show(view.name);};
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();finish(true);}else if(e.key==='Escape'){e.preventDefault();finish(false);}};input.onblur=()=>finish(true);}
$('#delete-question').onclick=()=>{if(current)askDelete(current.id);};
// 1.7.3: 공용 확인 창 키(Enter 실행·Esc 취소·⌫ 다시 눌러도 실행 안 함).
function openDeleteDialog(){const d=$('#delete-dialog');openStaticConfirm(d,{confirm:$('#delete-confirm'),cancel:()=>{pendingDelete=null;d.close();}});}
$('#delete-confirm').onclick=()=>{const run=pendingDelete;pendingDelete=null;$('#delete-dialog').close();run?.();};
$('#filter').oninput=()=>{renderRows();grid?.refresh();};
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();if(grid?.finish()!==false)$('#save-project').click();return;}if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&e.key.toLowerCase()==='o'){e.preventDefault();$('#import').click();return;}if((e.metaKey||e.ctrlKey)&&['z','y'].includes(e.key.toLowerCase())&&!e.target.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]),textarea,select,[contenteditable]')){e.preventDefault();replay(e.shiftKey||e.key.toLowerCase()==='y'?'redo':'undo');return;}if(e.key==='Escape'&&!document.querySelector('dialog[open]'))closeSources();});
// 11-11: 설치판은 ~/Documents/5E/출제 에 날짜_시간 이름으로 저장(save-out.js), 웹은 내려받기.
function download(bytes,name,mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',options={}){return saveOut(bytes,name,mime,options);}
// 11-13: 「엑셀 양식 받기」 — 예시 문항 1개가 든 빈 5E 문항 시트. 내 문항은 넣지 않는다(내 문항 전부 내보내기는 메뉴의 엑셀 내보내기).
async function excelTemplate(){try{status('엑셀 양식 만드는 중…');const ex=newQuestion('1','합답형');
    writeField(ex,'passage','(예시) 지문이 있으면 여기에 적습니다. 없으면 비워 둡니다.');writeField(ex,'ask','(예시) 이에 대한 설명으로 옳은 것만을 <보기>에서 있는 대로 고른 것은?');
    writeField(ex,'bogi','(예시) 첫 번째 보기\n(예시) 두 번째 보기\n(예시) 세 번째 보기');
    const sample={...clone(data),questions:[ex],exams:[],ideas:[],trash:{questions:[],exams:[]}};
    const bytes=await exportExcel(window.XLSX,window.JSZip,sample);const saved=await download(bytes,'5E_exam-문항-양식.xlsx');
    status(savedText(saved,'엑셀 양식')+' · 열마다 문항 하나 — 예시 열을 고쳐 쓰고 오른쪽 열에 이어서 적은 뒤 「엑셀 올리기」로 올립니다.');}catch(e){status(e.message,true);}}
$('#export').onclick=async()=>{try{status('엑셀 만드는 중…');const bytes=await exportExcel(window.XLSX,window.JSZip,data);const saved=await download(bytes,'5E_exam-문항.xlsx');status(savedText(saved,'엑셀')+' · 구성·표·그림·자료와 5E 원본을 함께 보관합니다.');}catch(e){status(e.message,true);}};
$('#top-more').onclick=e=>{e.stopPropagation();const m=$('#top-menu');m.hidden=!m.hidden;
  // 카드 화면에서는 왼쪽 메뉴가 숨어 새 시험지를 못 찾았다(10-28) — 여기서 만들고, 보고 있는 문항을 바로 담는다.
  $('#top-new-exam').textContent=view.name==='card'&&current&&!examOf(data,current.id)?'이 문항으로 새 시험지 만들기':'새 시험지 만들기';$('#top-more').setAttribute('aria-expanded',String(!m.hidden));};
document.addEventListener('click',e=>{if(!e.target.closest('.top-more')){$('#top-menu').hidden=true;$('#top-more').setAttribute('aria-expanded','false');}});
$('#top-menu').addEventListener('click',()=>{$('#top-menu').hidden=true;});
$('#top-new-exam').addEventListener('click',()=>newExamDialog({seed:view.name==='card'?current?.id:null}));
$('#send-hwp').onclick=()=>{const exam=examById(data,$('#send-hwp').dataset.exam);if(exam)void sendExam(exam);};
$('#import').onclick=()=>$('#excel-file').click();$('#excel-file').accept=SHEET_FILE_ACCEPT;$('#excel-file').onchange=async()=>{const file=$('#excel-file').files[0];$('#excel-file').value='';if(!file)return;
  // 크기는 읽기 전에 본다(12-01 점검 E) — 예전에는 파일을 통째로 메모리에 올린 뒤에야 한도를 넘는지 보았다. 문구는 sheet-file.js와 같다.
  if(file.size>STORE_LIMIT_MB*1024*1024){status(`${STORE_LIMIT_MB} MB 이하의 문항 파일을 선택하세요.`,true);return;}
  await openSheetFile(file.name,new Uint8Array(await file.arrayBuffer()));};
// 1.7.1: 파일은 확장자가 아니라 안쪽 바이트로 가른다(sheet-file.js) — .5e(문항·시험지), 1.7.0 .exampool, 엑셀.
// 그림·한글 시험지 .5e를 여기서 열면 5E가 맞는 프로그램으로 넘겨 연다(막다른 경고 대신).
async function openSheetFile(name,bytes){try{
  status('파일 확인 중…');const read=await readSheetFile(name,bytes,{importExcel:buffer=>importExcel(window.XLSX,window.JSZip,buffer)});
  if(read.kind==='project'){if(!embedded)throw Error('이 파일은 5E에서 여는 프로젝트입니다.');pending=null;window.parent.dispatchEvent(new window.parent.CustomEvent('5e:project-open',{detail:{name,bytes}}));status('');return;}
  pending=read.pending;
  $('#import-exam-opt').hidden=!pending.exams?.length;$('#import-no-exam').checked=false;
  const matches=pending.questions.filter(q=>data.questions.some(x=>x.id===q.id)).length;$('#import-count').textContent=`${pending.questions.length}문항 · ${pending.documents.length}자료${pending.exams?.length?` · 시험지 ${pending.exams.length}개(시험지로 등록 — 문항은 그 시험지 안에)`:''}${pending.forms?.length?` · 학교 양식 ${pending.forms.length}개`:''} · 기존 문항과 일치 ${matches}개${pending.warnings?.length?' · '+pending.warnings.join(' '):''}`;$('#import-preview').innerHTML='<table><thead><tr><th>번호</th><th>답안형</th><th>구성</th><th>발문</th></tr></thead><tbody>'+pending.questions.slice(0,20).map(q=>`<tr><td>${E(q.number)}</td><td>${E(q.type)}</td><td>${q.blocks.length}개</td><td>${E(q.ask)}</td></tr>`).join('')+'</tbody></table>';openStaticConfirm($('#import-dialog'),{confirm:$('#apply-import')});status('불러올 내용을 확인하세요. 적용 전에는 기존 입력이 바뀌지 않습니다.');
}catch(e){pending=null;status(e.message,true);}}
// 1.7.1: 5E가 넘겨 준 .5e(문항·시험지) — 그림 화면에서 열었거나 설치판에서 파일을 두 번 눌렀을 때. 같은 「불러올 내용 확인」 창으로.
window.addEventListener('message',e=>{if(!fromOwn(e)||e.source!==window.parent||e.data?.channel!=='5e-question-sheet'||e.data.action!=='open-project-file')return;const m=e.data;if(m.bytes instanceof Uint8Array||m.bytes instanceof ArrayBuffer)void openSheetFile(String(m.name||'프로젝트.5e'),new Uint8Array(m.bytes));});
$('#apply-import').onclick=()=>{if(!pending)return;const applied=mutate(()=>{const update=$('input[name="import-mode"]:checked').value==='update',docMap=new Map();for(const incoming of pending.documents){const existing=data.documents.find(d=>d.id===incoming.id);if(existing&&JSON.stringify(existing)!==JSON.stringify(incoming)){const d=clone(incoming);d.id=uid();data.documents.push(d);docMap.set(incoming.id,d.id);}else if(!existing)data.documents.push(clone(incoming));}
  const qidMap=new Map(),batch=uid(),at0=new Date().toISOString(),noExam=$('#import-no-exam').checked;for(const incoming of pending.questions){const q=update?clone(incoming):duplicateQuestion(incoming);qidMap.set(incoming.id,q.id);if(!data.questions.some(v=>v.id===q.id)){q.origin={kind:'import',file:String(pending.fileName||'불러온 파일').slice(0,120),at:at0,batch};/* 11-15(승인 5): 파일에 만든 시각이 없으면 불러온 시각 */if(!q.createdAt)q.createdAt=at0;}q.references.forEach(r=>{if(docMap.has(r.documentId))r.documentId=docMap.get(r.documentId);});const at=data.questions.findIndex(v=>v.id===q.id);if(update&&at>=0)data.questions[at]=keepAppOnly(q,data.questions[at]);else data.questions.push(q);current=data.questions[update&&at>=0?at:data.questions.length-1];}
  // 시험지도 함께 들여온다(H5): 문항 ID가 새로 매겨졌으면(복사본) 새 ID로 옮기고, 한 문항은 한 시험지에만 있게 다른 시험지에서는 뺀다.
  for(const incoming of noExam?[]:pending.exams||[]){const items=incoming.items.map(id=>qidMap.get(id)).filter(Boolean);if(!items.length)continue;
    // 11-15: 양식·틀·목표·문항 아래 여백·단 나누기도 같이(문항 ID는 새 ID로).
    const remap=o=>o&&typeof o==='object'?Object.fromEntries(Object.entries(o).map(([k,v])=>[qidMap.get(k),v]).filter(([k])=>k)):undefined,extra={...(incoming.formId?{formId:incoming.formId}:{}),...(incoming.frame?{frame:incoming.frame}:{}),...(incoming.goal?{goal:incoming.goal}:{}),...(incoming.after?{after:remap(incoming.after)}:{}),...(incoming.breaks?{breaks:remap(incoming.breaks)}:{})};
    for(const e of data.exams)e.items=e.items.filter(id=>!items.includes(id));
    const same=update?data.exams.find(e=>e.id===incoming.id):null;
    if(same)Object.assign(same,{title:incoming.title,status:incoming.status,items,...extra,updatedAt:new Date().toISOString()});
    else data.exams.push({...newExam(incoming.title),status:incoming.status||'drafting',items,...extra,...(incoming.sentAt?{sentAt:incoming.sentAt}:{})});}if(data.questions.length>500||data.documents.length>40)throw Error('문항 500개 또는 자료 40개를 초과합니다.');});if(applied){const forms=pending.forms||[],stds=pending.standards||[];$('#import-dialog').close();pending=null;void importFormsAndStandards(forms,stds);}else $('#import-count').textContent=$('#status').textContent;};
// 11-15(시안 문항목록-시험지 E): 시험지 파일에 든 학교 양식·조판 기준을 이 기기에 등록한다(같은 ID가 있으면 그대로 둠) — 불러온 시험지가 양식째 바로 쓰인다.
async function importFormsAndStandards(forms,stds){try{
  const newStd=stds.filter(x=>x.id!=='kice'&&!typesetStandards.some(t=>t.id===x.id));if(newStd.length)await saveTypesetStandards([...typesetStandards,...newStd]);
  const newForms=forms.filter(f=>!typesetForms.some(t=>t.id===f.id)&&f.bytes instanceof Uint8Array).map(f=>({...f}));
  if(newForms.length){await saveTypesetForms([...typesetForms,...newForms]);status(`학교 양식 ${newForms.length}개를 함께 등록했습니다 · 시험지에 바로 쓰입니다`);}
}catch(e){status('학교 양식을 등록하지 못했습니다: '+e.message,true);}}
// 11-15: 시험지 파일로 저장 — 문항·순서·그림·자료·학교 양식·조판 기준을 한 파일에. 다른 기기에서 「시험지로 등록」으로 통째로 들어온다.
// 1.7.1: 형식을 .exampool(JSON) → .5e(kind 'sheet')로. 그림·양식이 base64 글자 대신 상자 안 파일로 들어가 작아진다.
// 저장 창(이름·자리를 고름)을 띄울 수 있으면 띄우고(설치판·크롬), 아니면 지금처럼 출제 폴더 자동 저장(설치판)·내려받기(웹).
function savePicker(){try{const host=window.parent?.showSaveFilePicker?window.parent:window.showSaveFilePicker?window:null;return host?host.showSaveFilePicker.bind(host):null;}catch{return null;}}
async function saveProjectFile(name,build){
  const picker=savePicker();
  // 저장 창은 누른 순간에 열어야 한다(사용자 동작이 살아 있을 때) — 파일은 그 뒤에 만든다.
  const handle=picker?picker({suggestedName:name,startIn:'documents',types:[{description:'5E 프로젝트 파일',accept:{'application/zip':['.5e']}}]}):null;if(handle)void handle.catch(()=>{});
  const blob=build();
  if(handle){const h=await handle,w=await h.createWritable();await w.write(blob);await w.close();return {desktop:false,picked:true,name:h.name};}
  return download(new Uint8Array(await blob.arrayBuffer()),name,'application/zip');}
// 1.7.1(시안 파일형식-메뉴-1116 ①): ⌘S·「저장 (.5e)」 — 시험지 안이면 그 시험지, 아니면 보관함 전체(문항·자료·시험지·쓰는 학교 양식)를 .5e 한 파일로.
async function saveLibraryFile(){try{
  const ex=view.name==='exam'&&view.examId?examById(data,view.examId):null;
  if(ex){await saveExamFile(ex);return;}
  const formIds=new Set(data.exams.map(e=>e.formId).filter(Boolean)),forms=typesetForms.filter(f=>formIds.has(f.id)),stdIds=new Set(forms.map(f=>f.standardId).filter(Boolean));
  const bundle={format:FORMAT,scope:'library',questions:data.questions,documents:data.documents,exams:data.exams,...(forms.length?{forms}:{}),...(stdIds.size?{standards:typesetStandards.filter(s=>stdIds.has(s.id))}:{})};
  const name=projectFileName('5E_exam 보관함');
  const saved=await saveProjectFile(name,()=>buildSheetProject(bundle,{name:'5E_exam 보관함'}));
  status((saved.picked?`저장 · ${saved.name}`:savedText(saved,'보관함 파일'))+` · 문항 ${bundle.questions.length}개 · 시험지 ${bundle.exams.length}개`);
}catch(e){if(e?.name==='AbortError'){status('');return;}status('저장하지 못했습니다: '+e.message,true);}}
$('#save-project').onclick=()=>void saveLibraryFile();
async function saveExamFile(exam){try{
  const bundle=examBundle(data,exam,{forms:typesetForms,standards:typesetStandards}),name=projectFileName(exam.title);
  const saved=await saveProjectFile(name,()=>buildSheetProject(bundle,{name:exam.title}));
  status((saved.picked?`시험지 파일 저장 · ${saved.name}`:savedText(saved,'시험지 파일'))+` · 문항 ${bundle.questions.length}개${bundle.forms?' · 학교 양식 포함':''}`);
}catch(e){if(e?.name==='AbortError'){status('');return;}status('시험지 파일을 저장하지 못했습니다: '+e.message,true);}}
function fileData(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('파일을 읽지 못했습니다.'));r.readAsDataURL(file);});}
$('#figure-file').onchange=async()=>{const file=$('#figure-file').files[0],owner=imageTarget;if(!file||!owner)return;try{if(file.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('5 MB 이하의 PNG·JPEG·WebP 그림을 선택하세요.');const value=await fileData(file),image=await loadImage(value);if(image.naturalWidth*image.naturalHeight>40000000)throw Error('그림 크기를 줄여주세요.');const figure={name:file.name,data:value,width:image.naturalWidth,height:image.naturalHeight};if(file.type==='image/png'&&embedded){window.parent.postMessage({channel:'5e-question-sheet',action:'read-figure',qid:owner.qid,key:owner.key,figure},OWN);return;}mutate(()=>{const q=data.questions.find(q=>q.id===owner.qid),holder=imageHolder(q,owner.key);if(!holder)throw Error('그림을 넣을 구성을 찾지 못했습니다.');holder.figure=figure;});}catch(e){status(e.message,true);}finally{$('#figure-file').value='';imageTarget=null;}};
window.addEventListener('message',e=>{if(!fromOwn(e)||e.source!==window.parent||e.data?.channel!=='5e-question-sheet')return;const m=e.data;if(m.error&&!/^author-/.test(m.action||'')){if(m.requestId===handoffRequest){handoffRequest=null;$('#handoff').disabled=false;}status(m.error,true);return;}if(m.action==='handoff-ready'&&m.requestId===handoffRequest){handoffRequest=null;$('#handoff').disabled=false;status('한글로 보내기 완료'+(m.warnings?.length?' · '+m.warnings.join(' '):''));return;}if(m.action==='pick-cancelled'){status('그림 가져오기를 취소했습니다.');return;}if(m.action==='figure-ready'){/* 11-14 3차 37: 열린 조판 문서에 같은 그림 자리가 있으면 그 그림만 바꿔 끼워 문서 전체 다시 조판(버벅임)을 피한다 */const swap=String(m.key||'').startsWith('block:')&&typesetter?.questionId===m.qid?typesetter.swapFigure?.(m.key.slice(6),m.figure):null;Promise.resolve(swap).catch(()=>false).then(()=>mutate(()=>{const q=data.questions.find(q=>q.id===m.qid),holder=q&&imageHolder(q,m.key);if(!holder)throw Error('그림을 넣을 구성을 찾지 못했습니다.');holder.figure=m.figure;}));}});
if(embedded){
  $('#handoff').hidden=false;
  $('#handoff').onclick=async()=>{
    if(!current||handoffRequest)return;
    const requestId=uid();
    handoffRequest=requestId;
    $('#handoff').disabled=true;
    try{
      const packet=handoffSnapshot(current);
      const {typesetMatches,LAYOUT_VERSION}=await import('./typeset-model.js?v=1014-compact-panel');
      if(!packet.typeset||packet.typeset.layoutVersion!==LAYOUT_VERSION||!await typesetMatches(packet.typeset,packet.question))
        throw Error('문항 조판을 열어 확인하고 조판 저장을 누른 뒤 보내세요.');
      await saveQueue;
      status('선택 문항을 한글로 보내는 중…');
      window.parent.postMessage({channel:'5e-question-sheet',action:'handoff',requestId,packet},OWN);
    }catch(e){
      handoffRequest=null;
      $('#handoff').disabled=false;
      status(e.message,true);
    }
  };
  $('#return').onclick=async()=>{await saveQueue.catch(()=>{});window.parent.postMessage({channel:'5e-question-sheet',action:'close'},OWN);};}
$('#example').onclick=async()=>{try{const v=validate(await(await fetch(new URL('./examples.json',import.meta.url))).json());mutate(()=>{const qs=v.questions.map(duplicateQuestion);data.questions.push(...qs);current=qs[0];activeTab='composition';});}catch(e){status(e.message,true);}};
// Reference pane is deliberately closed until requested.
const loadRuntime=createPdfRuntimeLoader();let runtimeQueue=Promise.resolve();const runtimeTask=fn=>{const p=runtimeQueue.catch(()=>{}).then(async()=>fn(await loadRuntime()));runtimeQueue=p;return p;};
const bytes=data=>Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0));
function showSources(){if($('#detail-dialog').open)$('#detail-dialog').close();$('#sources').hidden=false;$('#sources-toggle').setAttribute('aria-expanded','true');renderSources();}// 라이브러리 칸에 붙은 자료 열람(기준·자료 탭)은 칸이 주인이다 — 조판 열기·Esc가 칸 안 내용을 숨기지 않게 한다.
function closeSources(){if($('#sources').classList.contains('docked'))return;$('#sources').hidden=true;$('#sources-toggle').setAttribute('aria-expanded','false');sourceSeq++;}
$('#sources-toggle').onclick=()=>{sourceTarget='question';$('#sources').hidden?showSources():closeSources();};$('#sources-close').onclick=closeSources;$('#source-search').oninput=()=>{selectedStandard=null;renderSources();};
function refLinker(){return current?`<p class="muted">연결 대상: ${E(targetLabel(sourceTarget))}</p><textarea id="quote" class="source-quote" rows="2" placeholder="근거 문장 입력 (선택)" aria-label="근거 인용"></textarea><button id="attach-ref" class="primary" style="margin-top:8px">이 자료를 근거로 연결</button>`:'';}
const STD_KINDS=[['전체',[]],['중학교',['과학']],['공통',['통합과학1','통합과학2','과학탐구실험1','과학탐구실험2']],['일반 선택',['물리학','화학','생명과학','지구과학']],['진로 선택',['역학과 에너지','전자기와 양자','물질과 에너지','화학 반응의 세계','세포와 물질대사','생물의 유전','지구시스템과학','행성우주과학']],['융합 선택',['과학의 역사와 문화','기후변화와 환경생태','융합과학 탐구']]];
let stdPick=(()=>{try{return JSON.parse(localStorage.getItem('5e.exampool.stdPick'))||{kind:'전체',subject:''};}catch{return {kind:'전체',subject:''};}})();
function renderSources(){const query=$('#source-search').value.toLowerCase(),seq=++sourceSeq;$('#sources').dataset.tab=sourceTab;document.querySelectorAll('[data-source]').forEach(n=>n.setAttribute('aria-selected',String(n.dataset.source===sourceTab)));
  if(sourceTab==='standards'){
    if(!standards){$('#source-content').innerHTML='<p class="muted">성취기준 자료를 불러오는 중입니다.</p>';return;}const all=standards.standards||standards.items||[];
    if(selectedStandard){const s=selectedStandard;$('#source-content').innerHTML=`<button id="standard-back">목록으로</button><article class="standard-detail"><h3>${E(s.code)}</h3><p>${E(s.text)}</p>${s.explain?`<details open><summary>성취기준 해설</summary><p>${E(s.explain)}</p></details>`:''}<button id="use-standard" class="primary" ${!current?'disabled':''}>문항 성취기준으로 선택</button><p class="muted">${E(standards.source)}</p></article>`;$('#standard-back').onclick=()=>{selectedStandard=null;renderSources();};$('#use-standard').onclick=()=>{mutate(()=>{current.standardCode=s.code;{const u=standards.units?.find(u=>u.unit_no===s.unit_no);if(u&&!current.unitLarge)current.unitLarge=`${s.subject} › ${u.name}`;}current.references.push({target:sourceTarget,label:s.code,quote:s.text,standardCode:s.code});});renderSources();};return;}
    // 과목 고르기 두 단계(10-20 시안 16): ① 과목 성격 → ② 그 안의 과목. 마지막에 고른 것은 기억한다.
    const kinds=STD_KINDS.map(([k,subs])=>[k,k==='전체'?[]:subs.filter(n=>all.some(s=>s.subject===n))]),kind=kinds.find(([k])=>k===stdPick.kind)||kinds[0],subs=kind[1],sub=subs.includes(stdPick.subject)?stdPick.subject:'';
    const inKind=s=>kind[0]==='전체'||(sub?s.subject===sub:subs.includes(s.subject)),matches=all.filter(s=>inKind(s)&&[s.code,s.text,s.subject,s.explain].join(' ').toLowerCase().includes(query));
    $('#source-content').innerHTML=`<div class="std-kinds" role="group" aria-label="과목 성격">${kinds.map(([k])=>`<button type="button" data-stdkind="${E(k)}" aria-pressed="${k===kind[0]}">${E(k)}</button>`).join('')}</div>${subs.length?`<div class="std-subs" role="group" aria-label="과목"><button type="button" data-stdsub="" aria-pressed="${!sub}">모두</button>${subs.map(n=>`<button type="button" data-stdsub="${E(n)}" aria-pressed="${n===sub}">${E(n)}</button>`).join('')}</div>`:''}<p class="muted std-crumb">${E(kind[0]==='전체'?'전체 과목':kind[0]+' › '+(sub||'모두'))} · ${matches.length}개 성취기준</p>${matches.slice(0,150).map(s=>`<button class="standard-item" data-standard="${E(s.code)}"><strong>${E(s.code)} · ${E(s.subject)}</strong><span>${E(s.text)}</span></button>`).join('')}`;
    const keep=()=>{try{localStorage.setItem('5e.exampool.stdPick',JSON.stringify(stdPick));}catch{}renderSources();};
    $('#source-content').querySelectorAll('[data-stdkind]').forEach(n=>n.onclick=()=>{stdPick={kind:n.dataset.stdkind,subject:''};keep();});
    $('#source-content').querySelectorAll('[data-stdsub]').forEach(n=>n.onclick=()=>{stdPick={kind:kind[0],subject:n.dataset.stdsub};keep();});$('#source-content').querySelectorAll('[data-standard]').forEach(n=>n.onclick=()=>{selectedStandard=all.find(s=>s.code===n.dataset.standard);renderSources();});return;
  }
  const docs=data.documents.filter(d=>(sourceTab==='textbooks'?d.kind==='textbooks':d.kind!=='textbooks')&&[d.name,...d.pages].join(' ').toLowerCase().includes(query));if(!docs.some(d=>d.id===doc?.id)){doc=docs[0]||null;page=1;}
  if($('#sources').classList.contains('docked')){// 라이브러리 칸 안에서는 자료 고르기·쪽 넘김·근거 연결을 두 줄로 줄이고, 쪽은 칸 높이에 통째로 맞춘다.
    $('#source-content').innerHTML=`<div class="doc-bar">${docs.length?`<select id="doc-pick" aria-label="자료 고르기">${docs.map(d=>`<option value="${d.id}"${d.id===doc?.id?' selected':''}>${E(d.name)} · ${d.pages.length}쪽</option>`).join('')}</select>`:'<span class="muted">PDF·이미지·텍스트를 열어 원문을 확인하고 근거를 연결하세요.</span>'}<button id="add-doc" title="${sourceTab==='textbooks'?'교과서':'자료'} 파일 열기">파일 열기</button>${doc?'<button id="download-doc" title="원본 내려받기">원본</button>':''}</div>${doc?`<div class="doc-page" id="doc-view">원문 여는 중…</div><div class="doc-nav"><button id="prev-page" ${page<=1?'disabled':''} aria-label="이전 쪽">‹</button><input id="doc-page" type="number" aria-label="자료 쪽수" value="${page}" min="1" max="${doc.pages.length}"><span>/ ${doc.pages.length}</span><button id="next-page" ${page>=doc.pages.length?'disabled':''} aria-label="다음 쪽">›</button>${current?'<input id="quote" class="source-quote" placeholder="근거 문장 (선택)" aria-label="근거 인용"><button id="attach-ref" class="primary" title="'+E(targetLabel(sourceTarget))+'에 이 쪽을 근거로 연결">근거로 연결</button>':''}</div>`:''}`;
    if($('#doc-pick'))$('#doc-pick').onchange=e=>{doc=data.documents.find(d=>d.id===e.target.value);page=1;renderSources();};
  }else $('#source-content').innerHTML=`<div class="source-buttons"><button id="add-doc">${sourceTab==='textbooks'?'교과서 파일 열기':'자료 파일 열기'}</button>${$('#sources').classList.contains('docked')?'':'<button id="past-library">물리 기출 찾기</button>'}</div>${docs.map(d=>`<button class="doc-list" data-doc="${d.id}">${E(d.name)} · ${d.pages.length}쪽</button>`).join('')}${doc?`<div class="doc-nav"><button id="prev-page" ${page<=1?'disabled':''}>이전</button><input id="doc-page" type="number" aria-label="자료 쪽수" value="${page}" min="1" max="${doc.pages.length}"><span>/ ${doc.pages.length}쪽</span><button id="next-page" ${page>=doc.pages.length?'disabled':''}>다음</button><button id="download-doc">원본</button></div><div class="doc-page" id="doc-view">원문 여는 중…</div>${refLinker()}`:'<p class="muted">PDF·이미지·텍스트를 열어 원문을 확인하고 근거를 연결하세요.</p>'}`;
  $('#add-doc').onclick=()=>$('#source-file').click();if($('#past-library'))$('#past-library').onclick=loadPastLibrary;document.querySelectorAll('[data-doc]').forEach(n=>n.onclick=()=>{doc=data.documents.find(d=>d.id===n.dataset.doc);page=1;renderSources();});if(!doc)return;
  $('#prev-page').onclick=()=>{page--;renderSources();};$('#next-page').onclick=()=>{page++;renderSources();};$('#doc-page').oninput=e=>{if(e.target.value==='')return;page=Math.max(1,Math.min(doc.pages.length,Number(e.target.value)||1));$('#prev-page').disabled=page<=1;$('#next-page').disabled=page>=doc.pages.length;$('#doc-view').textContent='원문 여는 중…';const seq=++sourceSeq;void showDocument(doc,page,seq).catch(error=>{if(seq===sourceSeq)sourceSay(error.message,true);});};$('#doc-page').onchange=e=>{page=Math.max(1,Math.min(doc.pages.length,Number(e.target.value)||1));renderSources();};if($('#download-doc'))$('#download-doc').onclick=()=>download(bytes(doc.data),doc.name,doc.mime);$('#attach-ref').onclick=()=>{const quote=$('#quote').value;mutate(()=>current.references.push({target:sourceTarget,label:doc.name+' '+page+'쪽',documentId:doc.id,page,quote}));status(targetLabel(sourceTarget)+'에 자료의 쪽수와 근거를 연결했습니다.');};void showDocument(doc,page,seq).catch(e=>{if(seq===sourceSeq)sourceSay(e.message,true);});
}
async function showDocument(d,p,seq){if(d.mime==='application/pdf'){const result=await runtimeTask(async runtime=>{if(seq!==sourceSeq)return null;if(!runtime.getDocument(d.id))await runtime.openDocumentResource({id:d.id,title:d.name,source:{kind:'file',locator:d.id,displayName:d.name},data:bytes(d.data)},{id:d.id,title:d.name,pageCount:d.pages.length,pages:[],status:'indexed'});return seq===sourceSeq?runtime.renderPage({documentId:d.id,pageNumber:p,dpi:110}):null;});if(!result||seq!==sourceSeq)return;const url=await fileData(new Blob([result.bytes],{type:'image/png'}));if(seq===sourceSeq)$('#doc-view').innerHTML=`<img src="${url}" alt="${E(d.name)} ${p}쪽">`;}else if(seq===sourceSeq)$('#doc-view').innerHTML=d.mime.startsWith('image/')?`<img src="${E(d.data)}" alt="${E(d.name)}">`:`<pre>${E(d.pages[p-1])}</pre>`;}
async function addDocument(file,kind){if(file.size>5*1024*1024)throw Error('자료는 5 MB 이하로 열어주세요.');const mime=file.type||(/\.txt$/i.test(file.name)?'text/plain':'');if(!['application/pdf','image/png','image/jpeg','image/webp','text/plain'].includes(mime))throw Error('PDF·그림·텍스트 파일을 선택하세요.');const d={id:uid(),name:file.name,kind,mime,data:await fileData(file),pages:['']};if(mime==='application/pdf'){const record=await runtimeTask(r=>r.openDocument({id:d.id,title:d.name,source:{kind:'file',locator:d.id,displayName:d.name},data:bytes(d.data)}));d.pages=record.pages.map(p=>p.text);}if(mime==='text/plain')d.pages=[await file.text()];mutate(()=>{data.documents.push(d);doc=d;page=1;});renderSources();}
$('#source-file').onchange=async()=>{const file=$('#source-file').files[0];if(!file)return;try{if($('#sources').classList.contains('docked')){$('#source-search').value='';cardEditor.clearSourceSearch?.();}// 새로 연 파일이 지난 검색어에 걸러져 안 보이지 않게
sourceSay('자료 여는 중…');await addDocument(file,sourceTab==='textbooks'?'textbooks':'references');sourceSay('자료 원문을 열었습니다.');}catch(e){sourceSay(e.message,true);}finally{$('#source-file').value='';}};
function pastLabel(d){const m=(d.title||d.name||'').match(/^p([12])_(\d{4})_(06|09|11)\.pdf$/);return m?`${m[2]}학년도 · 물리학${m[1]==='1'?'Ⅰ':'Ⅱ'} · ${{'06':'6월 모의평가','09':'9월 모의평가','11':'수능'}[m[3]]}`:d.title||d.name;}
async function loadPastLibrary(){try{$('#source-content').innerHTML='<p class="muted">물리 기출 목록 여는 중…</p>';const payload=await(await fetch(new URL('../../pdf-library/catalog-bootstrap.json',import.meta.url))).json();const catalog=payload.payload?.catalog||payload;const docs=(catalog.documents||catalog.items||[]).filter(d=>/물리/.test(d.source?.locator||d.title||d.name||''));$('#source-content').innerHTML='<button id="back-docs">내 자료로</button><p class="muted">파일을 선택하면 원문을 열고 이 작업에 보관합니다.</p>'+docs.map((d,i)=>`<button class="doc-list" data-past="${i}">${E(pastLabel(d))}</button>`).join('');$('#back-docs').onclick=renderSources;document.querySelectorAll('[data-past]').forEach(n=>n.onclick=async()=>{try{const d=docs[Number(n.dataset.past)],locator=d.source?.locator||d.locator;const relative=locator.replace(/^5e\.shared\.drive\//,'');const url='https://5e-google-drive-gateway.5e-desktop.workers.dev/v1/google-drive/folders/1N46Woe4wIXs-PoUpVf0Uu4hPkSIUBqgX/public/'+relative.split('/').map(encodeURIComponent).join('/');sourceSay('기출 원문 여는 중…');const response=await fetch(url);if(!response.ok)throw Error('기출 원문을 열지 못했습니다.');const blob=await response.blob();await addDocument(new File([blob],(d.title||d.name).replace(/\.pdf$/i,'')+'.pdf',{type:'application/pdf'}),'past');sourceSay('기출 원문을 보관했습니다.');}catch(e){sourceSay(e.message,true);}});}catch(e){sourceSay(e.message,true);}}
function openRef(ref){sourceTarget=ref.target;if(ref.documentId){doc=data.documents.find(d=>d.id===ref.documentId);page=ref.page;sourceTab=doc?.kind==='textbooks'?'textbooks':'references';}else{sourceTab='standards';selectedStandard=(standards?.standards||[]).find(s=>s.code===ref.standardCode)||null;}showSources();}
let typesetter=null,typesetRequest,typesetTransition=null;
// 조판 기준(10-22): 문항 → 시험지 → 수능 틀. 간격 보기의 값 바꾸기와 기준 메뉴가 여기로 온다.
// 12-05 신고: 「⚙ 조판 설정」을 모든 문항에 적용하면 「수능 틀 (내 설정)」이 수능 틀을 대신한다. 틀이 정해지지 않은 문항(적용 뒤 새로 만들거나 불러온 문항)도
// 그 틀을 쓴다 — 전엔 매번 기본값으로 돌아갔다. 틀 고르기에서 「수능 틀」을 다시 고르면 그 뒤로는 수능 틀(이 브라우저에 기억).
const DEFAULT_STD='5e.typeset.defaultStandard';
const rememberDefaultStd=id=>{try{localStorage.setItem(DEFAULT_STD,id);}catch{}};
const ownKiceId=()=>{let k='';try{k=localStorage.getItem(DEFAULT_STD)||'';}catch{}if(k===KICE_ID)return '';
  const own=typesetStandards.find(x=>x.id===k&&x.source?.kind!=='hwp'&&x.source?.kind!=='exception')||typesetStandards.find(x=>x.name==='수능 틀 (내 설정)');return own?.id||'';};
const typesetStandardOf=q=>{if(!q)return KICE_STANDARD;const exam=examOf(data,q.id),own=!q.standardId&&!exam?.standardId&&ownKiceId();return standardFor(own?{...q,standardId:own}:q,{exam,standards:typesetStandards});};
function refreshTypeset(){if(current&&typesetter){$('#typeset-refresh').hidden=false;void requestTypeset(current);}}
async function onTypesetGap(target,value,scope,stdKey,shown){const q=current;if(!q)return;
  try{
    if(scope==='std'&&value!==undefined){
      const now=typesetStandardOf(q);let s=now.id===KICE_ID?(typesetStandards.find(x=>x.name==='수능 틀 (내 설정)')||copyStandard(KICE_STANDARD,{name:'수능 틀 (내 설정)'})):structuredClone(now);
      s.gaps={...s.gaps,[stdKey]:value};s.version=(s.version||1)+1;
      await saveTypesetStandards([...typesetStandards.filter(x=>x.id!==s.id),s]);
      if(q.standardId!==s.id)mutate(()=>{q.standardId=s.id;},{render:false});else refreshTypeset();
      status(`조판 기준 「${s.name}」의 간격을 ${shown??value}mm로 바꿨습니다.`);return;
    }
    mutate(()=>{
      if(target.kind==='ask'||target.kind==='choices'){const k=target.kind+'Gap';if(value===undefined)delete q[k];else q[k]=value;}
      else{const b=q.blocks.find(x=>x.id===target.id);if(!b)return;if(value===undefined)delete b.gap;else b.gap=value;}
    },{render:false});
  }catch(e){status(e.message,true);}
}
// 「⚙ 조판 설정」(10-23): 값 하나를 틀에 넣는다. 수능 틀이면 「수능 틀 (내 설정)」으로 복제하고, 수능 틀을 쓰던 모든 문항이 그 틀을 쓴다.
// 「이 문항만 예외」는 지금 틀을 복제해 이 문항에만 걸고(source.kind='exception'), 끄면 원래 틀로 돌아간다.
const setPath=(o,path,v)=>{const ks=path.split('.'),last=ks.pop();let t=o;for(const k of ks){t[k]=Array.isArray(t[k])?[...t[k]]:{...t[k]};t=t[k];}t[last]=v;};
async function onTypesetSetting(a){const q=current;if(!q)return;
  try{
    const now=typesetStandardOf(q),own=now.source?.kind==='exception'&&now.source.qid===q.id;
    // 팝업의 「모든 문항에 적용」/「이 문항에 적용」: 초안 틀 전체를 한 번에 저장한다(값만 — 이름·출처는 저장할 틀 것을 지킨다).
    if(a.apply){
      const values=t=>{const s={...structuredClone(a.apply),id:t.id,name:t.name,base:t.base,source:t.source,version:(t.version||1)+1};validateStandard(s);return s;};
      if(a.exception){
        if(own){const s=values(now);await saveTypesetStandards([...typesetStandards.filter(x=>x.id!==s.id),s]);refreshTypeset();}
        else{const s=values(copyStandard(now,{name:`${now.name} · ${q.number}번만`,source:{kind:'exception',qid:q.id,from:now.id}}));
          await saveTypesetStandards([...typesetStandards,s]);mutate(()=>{q.standardId=s.id;},{render:false});}
        status(`${q.number}번에만 적용했습니다(예외).`);return true;}
      // 예외를 끄고 적용하면 이 문항은 원래 틀로 돌아가고, 초안 값은 그 틀(모든 문항)에 건다.
      let shared=now,drop=[];
      if(own){const from=now.source.from;shared=from&&from!==KICE_ID?typesetStandards.find(x=>x.id===from)||KICE_STANDARD:KICE_STANDARD;drop=[now.id];
        mutate(()=>{if(shared.id===KICE_ID)delete q.standardId;else q.standardId=shared.id;},{render:false});}
      const fromKice=shared.id===KICE_ID,target=fromKice?(typesetStandards.find(x=>x.name==='수능 틀 (내 설정)')||copyStandard(KICE_STANDARD,{name:'수능 틀 (내 설정)'})):shared,s=values(target);
      await saveTypesetStandards([...typesetStandards.filter(x=>x.id!==s.id&&!drop.includes(x.id)),s]);
      if(fromKice){rememberDefaultStd(s.id);mutate(()=>{for(const x of data.questions)if(!x.standardId&&typesetStandardOf(x).id===KICE_ID)x.standardId=s.id;},{render:false});}else refreshTypeset();
      status(`틀 「${s.name}」에 적용했습니다 · 이 틀을 쓰는 모든 문항에 걸립니다.`);return true;
    }
    if(a.exception!==undefined){
      if(a.exception&&!own){const s=copyStandard(now,{name:`${now.name} · ${q.number}번만`,source:{kind:'exception',qid:q.id,from:now.id}});
        await saveTypesetStandards([...typesetStandards,s]);mutate(()=>{q.standardId=s.id;},{render:false});status(`${q.number}번만 예외로 — 이제 바꾸는 값은 이 문항에만 걸립니다.`);}
      else if(!a.exception&&own){const from=now.source.from;mutate(()=>{if(!from||from===KICE_ID)delete q.standardId;else q.standardId=from;},{render:false});
        await saveTypesetStandards(typesetStandards.filter(x=>x.id!==now.id));status(`${q.number}번 예외를 끄고 틀 값으로 돌아갔습니다.`);}
      return;}
    if(a.reset){if(now.id===KICE_ID)return;const s={...structuredClone(KICE_STANDARD),id:now.id,name:now.name,base:KICE_ID,source:now.source,version:(now.version||1)+1};
      await saveTypesetStandards([...typesetStandards.filter(x=>x.id!==s.id),s]);refreshTypeset();status(`「${s.name}」 값을 수능 틀 값으로 되돌렸습니다.`);return;}
    if(a.path){
      const fromKice=now.id===KICE_ID;let s=fromKice?(typesetStandards.find(x=>x.name==='수능 틀 (내 설정)')||copyStandard(KICE_STANDARD,{name:'수능 틀 (내 설정)'})):structuredClone(now);
      s=structuredClone(s);setPath(s,a.path,a.value);s.version=(s.version||1)+1;validateStandard(s);
      await saveTypesetStandards([...typesetStandards.filter(x=>x.id!==s.id),s]);
      if(fromKice){rememberDefaultStd(s.id);mutate(()=>{for(const x of data.questions)if(!x.standardId&&typesetStandardOf(x).id===KICE_ID)x.standardId=s.id;},{render:false});}else refreshTypeset();
      status(own?`${q.number}번만 바꿨습니다.`:`틀 「${s.name}」을 바꿨습니다 · 이 틀을 쓰는 모든 문항에 적용`);
    }
  }catch(e){status(e.message,true);return false;}
}
// 기준 파일(.5e-typeset.json)에 이 기준으로 등록한 학교 양식 파일도 담는다(base64) — 다른 선생님이 가져오면 양식도 함께 등록.
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);};
function standardFileText(standard){const form=typesetForms.find(f=>f.standardId===standard.id);const base=JSON.parse(exportStandardText(standard));
  if(form)base.form={name:form.name,fileName:form.fileName,encrypted:!!form.encrypted,structure:form.structure,base64:b64(new Uint8Array(form.bytes))};return JSON.stringify(base,null,2);}
// 이 문항의 틀 바꾸기(10-29 학교 양식 시안 ②-나): 지금 틀에서 다듬은 조판·용지는 그 틀 이름으로 남기고(frameTypesets),
// 바꿀 틀에 남겨 둔 것이 있으면 되살린다. 없으면 그 틀로 새로 조판한다. 수능 틀은 KICE_ID로 남긴다.
function switchFrame(q,id){
  const from=q.standardId||KICE_ID;if(from===id)return false;
  const box=q.frameTypesets||{};box[from]={...(q.typeset?{typeset:q.typeset}:{}),...(q.paper?{paper:q.paper}:{})};
  const back=box[id];delete box[id];
  if(back?.typeset)q.typeset=back.typeset;else delete q.typeset;
  if(back?.paper)q.paper=back.paper;else if(id===KICE_ID)delete q.paper;else{const s=typesetStandards.find(x=>x.id===id);if(s?.paper?.size)q.paper=s.paper.size;}
  if(id===KICE_ID)delete q.standardId;else q.standardId=id;
  if(Object.keys(box).length)q.frameTypesets=box;else delete q.frameTypesets;
  return true;
}
async function onTypesetStandard(action){const q=current;
  try{
    if(action.error)throw Error(action.error);
    if(action.frame&&q){const s=action.frame===KICE_ID?null:typesetStandards.find(x=>x.id===action.frame);if(action.frame!==KICE_ID&&!s)throw Error('고른 틀을 찾지 못했습니다.');
      // 지금 틀에서 고치던 조판을 먼저 저장해 그 틀 몫으로 남긴다.
      try{await typesetter?.commit?.();}catch{}
      const kept=!!q.frameTypesets?.[action.frame]?.typeset;mutate(()=>{switchFrame(q,action.frame);},{render:false});refreshTypeset();
      status(`${q.number}번을 「${s?s.name:'수능 틀'}」로 바꿨습니다${kept?' — 그 틀에서 다듬은 조판을 되살렸습니다.':' — 그 틀 모양으로 다시 조판합니다.'}`);return;}
    if(action.registerFrame&&q){registerForm(id=>{const f=typesetForms.find(x=>x.id===id);if(f?.standardId){mutate(()=>{switchFrame(q,f.standardId);},{render:false});refreshTypeset();}status('학교 양식을 등록하고 이 문항에 썼습니다 — 이 브라우저에 저장했습니다.');},'school');return;}
    if(action.download){const s=typesetStandardOf(q),blob=new Blob([standardFileText(s)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`${s.name.replace(/[\\/:*?"<>|]/g,'_')}.5e-typeset.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);return;}
    if(action.importFile){const raw=await action.importFile.text();return onTypesetStandard({imported:importStandard(raw),raw});}
    // 학교 양식에서 읽어 오기(11-02): 옛 「조판 기준 만들기」 창 대신 새 등록 창(조판 확정 · 견본 1·2쪽)을 거친다 — 등록하면 이 문항 틀로 쓴다.
    if(action.school){registerForm(id=>{const f=typesetForms.find(x=>x.id===id);if(q&&f?.standardId){mutate(()=>{switchFrame(q,f.standardId);},{render:false});refreshTypeset();}status('학교 양식을 등록했습니다 — 이 브라우저에 저장했습니다.');},'school');return;}
    if(action.imported){const s=action.imported;delete s.form;await saveTypesetStandards([...typesetStandards.filter(x=>x.id!==s.id),s]);
      let raw=null;try{raw=JSON.parse(action.raw||'null');}catch{}const f=raw?.form;
      if(f?.base64){const bytes=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0));await saveTypesetForms([...typesetForms,{id:'form_'+uid(),name:f.name||s.name,fileName:f.fileName||'양식.hwpx',encrypted:!!f.encrypted,bytes,structure:f.structure||{},standardId:s.id,createdAt:new Date().toISOString()}]);renderAll();}
      status(`조판 기준 「${s.name}」을 가져왔습니다${f?.base64?' · 시험지 양식도 등록했습니다':''}. 메뉴에서 고르면 이 문항에 씁니다.`);return;}
    if(action.saveAs){const s=copyStandard(typesetStandardOf(q),{name:action.saveAs});await saveTypesetStandards([...typesetStandards,s]);if(q)mutate(()=>{q.standardId=s.id;},{render:false});status(`조판 기준 「${s.name}」으로 저장했습니다.`);return;}
    // 학교 기준을 고르면 문항 기준 용지도 그 기준 용지로(단 폭이 기준을 따르게). 수능 틀로 돌아가면 용지는 그대로 둔다.
    // 틀 고르기(10-23): 틀은 모든 문항에 건다 — 「이 문항만 예외」로 둔 문항만 빼고.
    if(action.pick&&q){const s=typesetStandards.find(x=>x.id===action.pick);if(action.pick===KICE_ID||(s&&s.source?.kind!=='hwp'&&s.source?.kind!=='exception'))rememberDefaultStd(action.pick);mutate(()=>{for(const x of data.questions){if(typesetStandardOf(x).source?.kind==='exception')continue;if(action.pick===KICE_ID)delete x.standardId;else{x.standardId=action.pick;if(s?.paper?.size)x.paper=s.paper.size;}}},{render:false});status(`틀 「${s?.name||'수능 틀'}」을 모든 문항에 걸었습니다.`);}
  }catch(e){status(e.message,true);}
}
// 학교 양식에서 기준 만들기: 파일 → 엔진으로 읽기 → 찾은 값 표 → 이름 붙여 저장하고 이 문항에 쓴다.
let schoolDraft=null,schoolFor=null;// schoolFor: 시험지 화면에서 등록하면 {exam} — 그 시험지 양식으로 고르고 문항 기준은 건드리지 않는다.
// 암호 입력 창: 선생님이 직접 넣는 암호만 받는다. 돌려준 뒤 입력칸을 비운다(저장·기록하지 않음).
function askPassword(message){const dialog=$('#password-dialog'),input=$('#password-input');$('#password-message').textContent=`${message} 암호는 이 파일을 여는 데만 쓰고 저장하지 않습니다.`;input.value='';
  return new Promise(resolve=>{dialog.addEventListener('close',()=>{const value=dialog.returnValue==='ok'&&input.value?input.value:null;input.value='';resolve(value);},{once:true});dialog.showModal();input.focus();});}
$('#school-file-input').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;
  try{tooBigForm(file);status('학교 양식을 읽는 중…');typesetter||=makeTypesetter();const buffer=await file.arrayBuffer();let read=null,password='',message='';
    for(;;){try{read=await typesetter.readSchoolForm(buffer,file.name,password);break;}catch(error){if(!error.needsPassword)throw error;password=await askPassword(error.message);if(password===null){status('학교 양식 열기를 그만두었습니다.');return;}}}
    schoolDraft={standard:read.standard,structure:read.structure,bytes:new Uint8Array(buffer),fileName:file.name,encrypted:!!password};password='';
    {const st=read.structure;$('#school-structure').textContent=st.firstQuestion>=0?`양식 구조: ${st.pages}쪽 · ${st.columns}단 · 머리 표 ${st.headTables}개${st.header?' · 머리말':''}${st.footer?' · 꼬리말':''} · 문항 자리 ${st.firstQuestion+1}번째 문단부터(예시 문항 ${st.questions}개는 시험지를 묶을 때 비움)`:'양식 구조: 「1.」처럼 번호로 시작하는 문단을 못 찾아, 시험지를 묶으면 양식 끝에 문항을 붙입니다.';}
    $('#school-file').textContent=`${file.name} · 한글 엔진으로 읽은 값`;
    $('#school-rows').innerHTML=read.rows.map(r=>`<tr data-found="${r.found}"><td>${E(r.label)}</td><td>${E(r.value)}${r.note?`<small>${E(r.note)}</small>`:''}</td><td>${r.found?'읽음':'수능 틀'}</td></tr>`).join('');
    $('#school-name').value=read.standard.name;$('#school-keep-form').checked=true;$('#school-keep-form').disabled=!!schoolFor;$('#school-save').textContent=schoolFor?'양식으로 등록하고 이 시험지에 쓰기':'기준으로 저장하고 이 문항에 쓰기';$('#school-dialog').showModal();status('학교 양식을 읽었습니다. 값을 확인하고 저장하세요.');
  }catch(error){status(`학교 양식을 읽지 못했습니다: ${error.message}`,true);}
});
$('#school-save').addEventListener('click',async()=>{if(!schoolDraft)return;const name=$('#school-name').value.trim();if(!name){$('#school-name').focus();return;}
  try{const s={...schoolDraft.standard,name};validateStandard(s);await saveTypesetStandards([...typesetStandards,s]);
    let formId='';if($('#school-keep-form').checked||schoolFor){const d=schoolDraft;formId='form_'+uid();await saveTypesetForms([...typesetForms,{id:formId,name,fileName:d.fileName,encrypted:d.encrypted,bytes:d.bytes,structure:d.structure,standardId:s.id,createdAt:new Date().toISOString()}]);}
    $('#school-dialog').close();schoolDraft=null;
    if(schoolFor){const exam=examById(data,schoolFor.exam);schoolFor=null;if(exam)mutate(()=>{exam.formId=formId;exam.updatedAt=new Date().toISOString();});status(`학교 양식 「${name}」을 등록하고 이 시험지에 썼습니다.`);return;}
    renderAll();
    const q=current;if(q)mutate(()=>{q.standardId=s.id;if(s.paper?.size)q.paper=s.paper.size;},{render:false});status(`조판 기준 「${s.name}」을 만들어 이 문항에 썼습니다.`);}catch(error){status(error.message,true);}
});
function makeTypesetter(){return createTypesetter({standardOf:typesetStandardOf,standardsOf:()=>typesetStandards,onGap:onTypesetGap,onStandard:action=>action.exportText?standardFileText(action.exportText):onTypesetStandard(action),onSetting:onTypesetSetting,onSlot:(action,b,qid)=>{const q=data.questions.find(x=>x.id===qid);if(!q)return;if(current?.id!==q.id)choose(q);slotAction(action,q,b.id);},host:$('#native-editor'),status:$('#typeset-status'),paper:$('#paper-size'),columns:$('#paper-columns'),save:$('#typeset-save'),download:$('#typeset-download'),onSave:async(snapshot,questionId)=>{
          if(layoutWarn.delete(questionId))queueMicrotask(()=>cardEditor.refreshTabs?.());
          const target=data.questions.find(q=>q.id===questionId);if(!target)throw Error('문항이 삭제되어 조판을 저장할 수 없습니다.');
          const {questionFingerprint}=await import('./typeset-model.js?v=1014-compact-panel');
          if(snapshot.fingerprint!==await questionFingerprint(target))throw Error('시트 내용과 저장 전 조판 수정이 함께 바뀌었습니다. 시트 수정을 되돌린 뒤 조판을 저장하세요. 기존 조판 수정은 유지됩니다.');
          // 1.7.3(사용자 12-01): 조판 저장은 되돌리기 기록을 쓰지 않는다 — 자동 저장이 몇 번 일어나면 ⌘Z가 「조판 저장」만 되돌려 실제 입력을 못 무르던 것.
          if(!mutate(()=>target.typeset=snapshot,{record:false}))throw Error('조판을 저장하지 못했습니다.');await saveQueue;
        },onDiverge:diverged=>{$('#typeset-discard').hidden=!diverged;},onTextEdit:(changes,questionId)=>{
          if(lockedNotice(data.questions.find(q=>q.id===questionId)))return false;
          // 한글 창에서 고친 글: 같은 문항의 해당 칸만 바꾼다. 한글 창은 이미 그 글을 보여 주므로 다시 그리지 않는다.
          const target=data.questions.find(q=>q.id===questionId);if(!target)return false;
          // 시트 전체를 다시 그리면 입력 위치가 시트 칸으로 넘어가 한글 창 입력이 끊긴다. 그 문항 열의 칸 값만 바꾼다.
          // 연달아 치는 글은 되돌리기 한 번으로 묶는다.
          const ok=mutate(()=>{for(const c of changes)applyTextEdit(target,c.owner,c.value);},{render:false,key:'hwp-text:'+questionId});
          if(ok){refreshColumn(target);if(view.name==='card')cardEditor.syncFields?.(target);}return ok;
        },onPlacement:(fn,text,questionId,opt)=>{
          // 한글 창에서 끌어 놓은 결과는 데이터(순서·묶음·폭 비율·크기)로만 저장한다. 화면은 자동으로 다시 그려진다.
          const target=data.questions.find(q=>q.id===questionId);if(!target)return;
          let changed=false;if(mutate(()=>{changed=fn(target)!==false;})){status(changed?text+' · 구성 시트에 반영':'배치가 그대로입니다.');if(changed&&!opt?.native){clearTimeout(redrawTimer);void requestTypeset(target);}}
        }});}
// 시험지 HWPX: 문항 조판 문서를 모은다. 한글 엔진은 조판 창과 같은 것을 쓴다.
// fill 거짓: 5E_hwp·한글에서 고칠 파일 — 단 아래 채우기 간격을 넣지 않는다(고치면 뒤 단이 무너지던 문제, 11-15). 인쇄는 채움.
// 수능 틀의 B4 사본만 공유한다. 등록한 학교 양식과 기출 원본은 그대로 둔다.
let currentCsat;
function csatForm(exam){
  if(exam.frame!=='kice'||exam.formId||exam.whole)return null;
  const {subject,area,head}=csatHeading(exam.title,exam.goal?.subject);
  const key=JSON.stringify([head,subject]);
  if(currentCsat?.key===key)return currentCsat.promise;
  const promise=(async()=>{
    const res=await fetch(new URL('../../hwp-palette/fragments/csat_science_first_page.hwp',import.meta.url));
    if(!res.ok)throw Error('수능 과학탐구 양식 파일을 열 수 없습니다.');
    const template=await typesetter.dropFormNotice(await res.arrayBuffer(),{b4:true});
    const bytes=await fillCsatFormHead(template,'',window.JSZip,{b4:true,subject,area,head,title:area+(subject?' ('+subject+')':'')});
    const {standard,structure}=await typesetter.readSchoolForm(bytes,'수능형.hwpx','');
    return {id:'csat-b4-'+key,bytes,standard,structure,name:'수능형 B4'};
  })();
  currentCsat={key,promise};
  promise.catch(()=>{if(currentCsat?.promise===promise)currentCsat=null;});
  return promise;
}
// 한글 파일 메뉴에서도 시험지에서 보내기와 같은 양식·조판 검사를 쓴다.
window.fiveEBuildExamForHwp=async id=>{
  const exam=data.exams.find(e=>e.id===id);
  if(!exam)throw Error('시험지 목록이 바뀌었습니다. 시험지를 다시 선택하세요.');
  return buildExamBytes(exam);
};
async function buildExamBytes(exam,{order=null,fill=false,transient}={}){typesetter ||= makeTypesetter();
  const source=transient?.size?{...data,questions:data.questions.map(q=>transient.has(q)?{...q,typeset:transient.get(q)}:q)}:data;
  const form=exam.formId?findById(typesetForms,exam.formId):await csatForm(exam);if(exam.formId&&!form)throw Error('이 시험지에 고른 양식을 찾지 못했습니다. 시험지 화면에서 양식을 다시 고르세요.');
  if(!form)return typesetter.buildExam(source,exam,{order,fill});
  let password='';for(;;){try{return await typesetter.buildExam(source,exam,{form,password,order,fill});}catch(error){if(!error.needsPassword)throw error;password=await askPassword(error.message);if(password===null)throw Error('양식 암호를 넣지 않아 시험지를 만들지 않았습니다.');}finally{password='';}}}
// Serialize loads and saves. Fast column clicks keep the last request without
// allowing an older load or a save to bind to the newly selected question.
// 같은 문항·같은 내용으로 조판이 한 번 실패하면 다시 시도하지 않는다(10-27 D1): 실패 → 카드 다시 그리기 → 한글 칸이 다시 조판 요청 → 또 실패가
// 끝없이 되풀이돼 시험지 보내기·내려받기와 화면 전체가 멈췄다. 내용이 바뀌면 다시 시도한다.
let typesetFailed=null;
// 자동 저장을 검사(겹침 등) 때문에 건너뛴 문항: 문항 탭에 「!」와 이유를 보인다. 그 문항을 다시 저장하면 지운다.
const layoutWarn=new Map();let commitFailedFor=null;
const typesetFailKey=q=>JSON.stringify({n:q.number,t:q.type,s:q.style,a:q.ask,b:q.blocks,c:q.choices,ct:q.choiceTable,sd:q.standardId,g:[q.askGap,q.choicesGap]});
async function requestTypeset(value){
  typesetRequest=value;
  if(typesetTransition)return typesetTransition;
  typesetTransition=(async()=>{
    const panel=$('#preview-dialog');let lostFormat=false;
    while(typesetRequest!==undefined){
      let next=typesetRequest;typesetRequest=undefined;
      panel.setAttribute('aria-busy','true');
      try{
        // 한글 창이 보여 주는 문항이 시트와 같을 때만 서식을 저장한다. 시트에서 구성이 바뀌었다면 그 서식은 새 내용에 맞지 않으므로 버리고 다시 그린다.
        const shown=data.questions.find(q=>q.id===typesetter?.questionId);
        // 저장이 실패해 그 문항으로 되돌아온 것이면 다시 저장하지 않는다 — 실패 → 되돌려 다시 그림 → 또 저장의 되풀이를 끊는다(11-03 멈춤).
        if(shown&&typesetter.matches(shown)){if(!(next?.id===shown.id&&commitFailedFor===shown.id)){try{await typesetter.commit();}catch(e){commitFailedFor=shown.id;throw e;}commitFailedFor=null;const sk=typesetter.takeSkipped?.();if(sk){layoutWarn.set(sk.id,sk.message);cardEditor.refreshTabs?.();}}}
        else if(typesetter?.dirty){typesetter.discard();lostFormat=true;}
        if(typesetRequest!==undefined)continue;
        if(next===null){// 닫을 때 초점은 창 안에 있었을 때만 「미리보기」 단추로 돌린다. 저장을 기다린 뒤 늦게 닫히므로, 그새 다른 칸에 치기 시작했으면 그대로 둔다(앞부분이 지워지던 원인).
          const focusWasInside=panel.contains(document.activeElement)||document.activeElement===document.body||!document.activeElement;
          panel.hidden=true;panel.dataset.expanded='false';$('#typeset-expand').setAttribute('aria-pressed','false');$('#typeset-expand').textContent='크게 보기';$('#preview').setAttribute('aria-expanded','false');if(focusWasInside)$('#preview').focus();continue;}
        next=data.questions.find(q=>q.id===next.id);if(!next)throw Error('문항이 삭제되었습니다. 다른 문항을 선택하세요.');
        if(typesetFailed&&typesetFailed.id===next.id&&typesetFailed.key===typesetFailKey(next)){panel.hidden=false;$('#typeset-status').textContent=typesetFailed.message;$('#typeset-status').dataset.error='true';continue;}
        closeSources();panel.hidden=false;$('#preview').setAttribute('aria-expanded','true');
        typesetter ||= makeTypesetter();
        $('#typeset-title').textContent=`${next.number}번 문항 조판`;
        if(!typesetter.matches(next)){await typesetter.open(next);if(lostFormat)status('구성이 바뀌어 한글 창을 다시 그렸습니다 · 저장하지 않은 서식 조정은 다시 해 주세요.',false,{background:true});}else typesetter.refreshView();lostFormat=false;
        $('#typeset-refresh').hidden=true;
      }catch(e){
        const failedQ=next&&data.questions.find(q=>q.id===next.id);if(failedQ)typesetFailed={id:failedQ.id,key:typesetFailKey(failedQ),message:`${failedQ.number}번 문항을 조판하지 못했습니다: ${e.message}`};
        typesetRequest=undefined;$('#typeset-status').textContent=e.message;$('#typeset-status').dataset.error='true';
        if(/내용이 시트와 달라|조판 설정을 적용/.test(e.message))$('#typeset-discard').hidden=!/내용이 시트와 달라/.test(e.message);
        const previous=data.questions.find(q=>q.id===typesetter?.questionId);if(previous){current=previous;renderRows();grid?.refresh({questionId:current.id});/* 카드도 그 문항으로 다시 그린다 — 화면은 새 문항 카드인데 입력이 옛 문항에 들어가 덮어쓰던 것(H6) */if(view.name==='card')renderView();$('#typeset-title').textContent=`${previous.number}번 문항 조판`;}
      }finally{panel.setAttribute('aria-busy','false');}
    }
  })();
  try{await typesetTransition;}finally{typesetTransition=null;}
}
async function openTypeset(){if(!current||grid?.finish()===false)return;if(view.name!=='card'){openCard(current.id);cardEditor.showHwp?.();return;}await requestTypeset(current);}
// 한글 조판은 문항 카드 오른쪽 미리보기에서만 연다(엑셀식 시트 옆 조판은 폐기).
$('#preview').onclick=()=>void openTypeset();
$('#typeset-close').onclick=()=>{if($('#preview-dialog').classList.contains('docked')){cardEditor.setView?.('card');return;}void requestTypeset(null);};
$('#typeset-refresh').onclick=()=>void openTypeset();
// 막힌 상태 빠져나가기: 확인 창(1.7.3, 되돌릴 수 없음)에서 고른 뒤 한글 창 수정을 버리고 시트 내용으로 다시 그린다.
$('#typeset-discard').onclick=async()=>{
  const b=$('#typeset-discard');
  if(!await ask('한글 창에서 고친 내용은 사라지고 되살릴 수 없습니다. 시트에 적힌 내용으로 조판을 다시 그립니다.',{title:'한글 창 수정을 버릴까요?',ok:'버리기',tone:'danger',icon:'trash'}))return;
  b.hidden=true;
  typesetter?.discard();status('한글 창 수정을 버리고 시트 내용으로 다시 그립니다.');void requestTypeset(current);
};
grid=createSheetGrid({formula:$('#formula-value'),nameBox:$('#cell-address'),onStatus:status,onHistory:replay,onDraft:previewDraft,
  onOpen:(d,tab)=>{choose(data.questions.find(q=>q.id===d.table.tBodies[0].rows[d.r].querySelectorAll('td')[d.c].dataset.id));if(tab==='tables'){sheetView='tables';renderSheetView();grid?.refresh({questionId:current?.id});return;}openSlots(current);},
  onSelect:d=>{if(!d?.table)return;if(d.id==='registry'){selection=null;const cell=d.table.tBodies[0]?.rows[d.r]?.querySelectorAll('td')[d.c];if(cell&&d.user)choose(data.questions.find(q=>q.id===cell.dataset.id));}else selection={id:d.id,anchor:[d.r,d.c],range:[...d.range]};},
  onWrite:(d,writes,options)=>{const scope=d.id==='registry'?{kind:'registry',ids:[...d.table.tHead.rows[1].cells].filter(n=>n.dataset.id).map(n=>n.dataset.id),allowAppend:!$('#filter').value}:{kind:'table',questionId:current.id,tableId:d.id};return mutate(()=>scope.kind==='registry'?applyVerticalValues(data,scope.ids,writes,options):applyGridValues(data,scope,writes,options));}
});
// 12-10 K2-03: 이 화면 글은 맥 기호(⌘⌥⇧)로 적혀 있다 — 윈도우(또는 설정 「Windows」)에서는 본체와 같은 규칙(js/platform.js)으로 Ctrl·Alt·Shift 표기로 바꾼다.
// 다시 그려지는 단추·설명·상태 글도 따라가게 새로 붙은 것만 한 프레임에 한 번 훑는다. 글을 쓰는 칸(입력·contenteditable)과 문항 미리보기 그림(svg)은 건드리지 않는다.
if(!IS_MAC){const skip=n=>!n.isConnected||n.closest?.('input,textarea,[contenteditable]:not([contenteditable="false"]),svg');
  // platform.js 규칙은 「⌘Z로」처럼 키 바로 뒤에 한글이 붙은 표기를 건너뛴다 — 그 조각만 따로 바꾼다.
  const GLUED=/[⌘⌥⇧⌃]+[A-Z0-9](?=[\p{L}])/gu,glued=t=>t.replace(GLUED,m=>keyLabel(m));
  const localize=r=>{localizeShortcutLabels(r);const w=document.createTreeWalker(r,NodeFilter.SHOW_TEXT);for(let n=w.nextNode();n;n=w.nextNode()){if(!GLUED.test(n.nodeValue))continue;GLUED.lastIndex=0;if(!skip(n.parentElement))n.nodeValue=glued(n.nodeValue);}
    r.querySelectorAll?.('[title]').forEach(e=>{const v=e.getAttribute('title');GLUED.lastIndex=0;if(GLUED.test(v)){GLUED.lastIndex=0;e.setAttribute('title',glued(v));}});};
  let pend=new Set(),queued=false;const flush=()=>{queued=false;const roots=[...pend];pend=new Set();for(const r of roots)if(!skip(r))localize(r);};
  localize(document.body);
  new MutationObserver(recs=>{for(const r of recs){if(r.type==='attributes'){if(r.target.nodeType===1)pend.add(r.target.parentElement||r.target);continue;}const t=r.target.nodeType===1?r.target:r.target.parentElement;if(t)pend.add(t);}
    if(!queued&&pend.size){queued=true;requestAnimationFrame(flush);}}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['title','aria-label','placeholder','data-tip']});}
// 12-10 E-14: 도움말 — 클립보드 여는 키는 설정값(끔이면 「끔」).
const openShortcuts=()=>{const d=$('#shortcuts-dialog');if(d.open)return;const k=d.querySelector('[data-clip-key]');if(k)k.textContent=clipOpenKey()||'끔';d.showModal();};
$('#shortcuts').onclick=openShortcuts;
$('#side-shortcuts').onclick=openShortcuts;
document.addEventListener('keydown',e=>{if(e.key==='F1'){e.preventDefault();openShortcuts();}});
$('#question-prev').onclick=()=>{const list=sheetScope(),at=list.indexOf(current);if(at>0&&grid?.finish()!==false)choose(list[at-1]);};
$('#question-next').onclick=()=>{const list=sheetScope(),at=list.indexOf(current);if(at>=0&&at<list.length-1&&grid?.finish()!==false)choose(list[at+1]);};
$('#workflow').onchange=e=>{if(!current)return;const v=e.target.value;if(mutate(()=>{if(v==='draft')delete current.workflow;else current.workflow=v;}))status(`${questionTitle(current)} → ${TITLES[v]}`);};
// ── 문항 보관함 · 시험지 · 문항 카드 ──────────────────────────────────────────
function dropIfBlank(id){const q=data.questions.find(x=>x.id===id);if(!q||!isBlankQuestion(q))return false;
  mutate(()=>{dropQuestion(data,id);},{render:false});
  if(current?.id===id)current=null;status('빈 문항 카드는 저장하지 않았습니다.');return true;}
function openCard(id){const q=data.questions.find(x=>x.id===id);if(!q)return;if(grid?.finish()===false)return;
  // 11-12: 문항 카드를 작업 칸에 올린다(아이디어 판이 열려 있으면 판 옆에). 쓰던 다른 카드에 고친 것이 있으면 먼저 묻는다.
  void cardEditor.confirmSwitch(id).then(ok=>{if(!ok)return;const prev=cardEditor.cardOn?.()?current:null;current=q;
    // 11-15(시안 material-1115 Q4): 자료 아래 따로 있던 상자 → 자료 상자 칸(⌘Z로 되돌림).
    {const probe=clone(q);if(adoptBoxMaterial(probe)&&mutate(()=>adoptBoxMaterial(q),{render:false}))status('자료 아래 따로 있던 상자를 자료 상자 칸으로 옮겼습니다 · ⌘Z로 되돌립니다');}if(prev&&prev.id!==id)dropIfBlank(prev.id);cardEditor.setCard(true);const exam=examOf(data,id);view.examId=exam?.id||null;show('card');});}
function createExam(title){let exam;if(mutate(()=>{exam=newExam(title||`새 시험지 ${data.exams.length+1}`);data.exams.push(exam);}))return exam;return null;}
// 5E 클립보드(11-14, 옛 서랍): 왼쪽 메뉴 맨 아래 「클립보드」·⌥V(설정에서 바꿈)로 여는 오른쪽 서랍. 넣는 자리 = 열린 문항 카드의 자료 칸, 아니면 열린 아이디어 판.
const clipboard=mountClipboard(document,{top:52,onToggle:v=>{if(!v)cardEditor?.clearTileSel?.();},hosts:[
  {active:()=>view.name==='card'&&!!cardEditor?.clipCardOn?.(),label:()=>cardEditor.clipLabel?.()||'자료 칸에 넣기',accepts:it=>!!it.src,insert:it=>cardEditor.insertClipFigure(it)},
  {active:()=>(view.name==='card'&&!!cardEditor?.clipBoardOn?.())||(view.name==='ideas'&&!!ideaBoard?.boardId?.()&&ideaBoard.el.isConnected),label:'판에 넣기',insert:it=>{ideaBoard.addClip(it);}},
]});
window.fiveEClipboard=clipboard;// 12-11 개편: 목록 줄의 클립보드 단추는 뺐다 — 옆줄 「clipboard」·⌥V(설정 키)로 연다.
// 목록 줄(12-11 B01, 다시 그려지므로 위임으로 받는다).
// 12-11 개편 안 B: 「⋯」 메뉴(휴지통 둘 · 새 시험지) — 목록 줄은 가로로 흐를 수 있어 메뉴는 화면 기준(fixed)으로 단추 아래 오른쪽 끝에 맞춘다.
const poolMenu=open=>{const btn=$('.pool-nav .pn-more-btn'),m=$('.pool-nav .pn-menu');if(!btn||!m)return;
  if(open){const r=btn.getBoundingClientRect();m.style.top=Math.round(r.bottom+4)+'px';m.style.right=Math.max(8,Math.round(document.documentElement.clientWidth-r.right))+'px';}
  m.hidden=!open;btn.setAttribute('aria-expanded',String(open));if(open)m.querySelector('[role=menuitem]')?.focus({preventScroll:true});};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.pn-more'))poolMenu(false);},true);
document.addEventListener('keydown',e=>{if(e.key!=='Escape'||$('.pool-nav .pn-menu')?.hidden!==false)return;e.preventDefault();e.stopPropagation();poolMenu(false);$('.pool-nav .pn-more-btn')?.focus();},true);
$('.pool-nav').addEventListener('keydown',e=>{const m=e.target.closest('.pn-menu');if(!m||!['ArrowDown','ArrowUp'].includes(e.key))return;e.preventDefault();const l=[...m.querySelectorAll('[role=menuitem]')],i=l.indexOf(document.activeElement);l[(i+(e.key==='ArrowDown'?1:-1)+l.length)%l.length]?.focus();});
$('.pool-nav').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  const nav=b.dataset.nav;if(!nav)return;
  if(nav==='more'){poolMenu($('.pool-nav .pn-menu')?.hidden!==false);return;}
  if(b.closest('.pn-menu'))poolMenu(false);
  if(nav==='lib'){cardEditor.toggleLib();renderNav($('.pool-nav'),data,view);return;}
  if(nav==='bench'){show('card');return;}
  if(nav==='new-question'){$('#new').click();return;}
  if(nav==='trash'){show('trash',{kind:b.dataset.trash||'q'});return;}
  if(nav==='library'){view.examId=null;Object.assign(libState(view),{pool:b.dataset.pool||'drafting',limit:40,open:-1});show('library');}
  else if(nav==='exams')show('exams',{status:b.dataset.status||'drafting'});
  else if(nav==='ideas')show('ideas',{board:null});
  else if(nav==='exam'){view.examId=b.dataset.exam;show('exam');}
  else if(nav==='new-exam')newExamDialog();
});
// 문항 보관함.
// 문항 보관함(10-23 다시 하기, 시안 exampool-viewer-1023): 기출 + 내 문항 한 목록, 문항 보기 창. 동작은 library-view.js.
const libApi={data:()=>data,view:()=>view,engine:(node,q)=>engineCard(node,q),rerender:()=>{if(view.name==='library')renderLibraryView($('#library-view'),data,view,libApi);},status:(m,err)=>status(m,err),
  // 11-15(시안 문항목록-시험지 B): 시험지 열기 · 고른 문항 작업대로 복제 · 묶음(시험지 + 거기 든 문항, 또는 한 파일에서 불러온 문항) 통째로 휴지통.
  openExam:id=>{if(!examById(data,id))return;view.examId=id;show('exam');},
  duplicateMany:ids=>{const src=ids.map(id=>data.questions.find(q=>q.id===id)).filter(Boolean);if(!src.length)return;let made=0;if(mutate(()=>{if(data.questions.length+src.length>QUESTION_LIMIT)throw Error(`문항은 ${QUESTION_LIMIT}개까지 만들 수 있습니다.`);for(const q of src){data.questions.push(workbenchCopy(q));made++;}}))status(`문항 ${made}개를 복제해 작업대에 두었습니다 · ⌘Z로 되돌립니다`);},
  trashGroup:(examId,ids)=>askDeleteGroup(examId,ids),
  newCard:()=>$('#new').click(),importExcel:()=>$('#excel-file').click(),excelTemplate:()=>void excelTemplate(),openCard:id=>openCard(id),askDelete:ids=>askDelete(ids),convertPast:item=>pastQueued(item.id)?unqueuePast(item.id):queuePast(item),pastBusy:()=>pastBusy,navChanged:()=>renderNav($('.pool-nav'),data,view),
  // 위쪽 경로: 문항 보기 창이 열려 있으면 「문항 보관함 › 제목」, 앞 단계를 누르면 창을 닫는다.
  crumb:title=>{if(view.name!=='library')return;$('#crumb-question').textContent=title;$('#crumb-question').title=title;document.querySelector('.crumb-sep').hidden=!title;$('#crumb-view').disabled=!title;$('#crumb-view').title=title?'문항 보관함으로 돌아가기':'';},
  toExamMenu:(qid,button)=>{const exams=data.exams.filter(e=>e.status==='drafting'),sel=document.createElement('select');sel.className='lv-btn';sel.setAttribute('aria-label','시험지에 넣기');
    sel.innerHTML=`<option value="">시험지 고르기…</option>${exams.map(e=>`<option value="${e.id}">${E(e.title)}</option>`).join('')}<option value="__new">+ 새 시험지</option>`;button.replaceWith(sel);sel.focus();
    sel.onchange=()=>{if(!sel.value)return;const ids=[].concat(qid),exam=sel.value==='__new'?createExam():examById(data,sel.value);// 11-15(사용자 승인 3): 다른 시험지에 이미 든 문항은 옮기지 않고 복제본을 담는다(다시 쓸 때 기본 복제 — 원래 시험지는 그대로).
      let copied=0;if(exam&&mutate(()=>{for(const id of ids){const home=examOf(data,id);if(home&&home.id!==exam.id){const src=data.questions.find(q=>q.id===id);if(!src)continue;const c=duplicateQuestion(src);c.createdAt=c.updatedAt=new Date().toISOString();delete c.origin;delete c.typeset;data.questions.push(c);addToExam(data,exam.id,c.id);copied++;}else if(!home)addToExam(data,exam.id,id);}renumberExam(data,exam.id);}))status(`「${exam.title}」에 ${ids.length>1?`문항 ${ids.length}개를 `:''}담았습니다${copied?` · 다른 시험지에 든 ${copied}개는 복제본을 담고 원래 시험지는 그대로 두었습니다`:''} · 시험지 순서대로 번호를 다시 매겼습니다.`);};}};
const libView=installLibraryView($('#library-view'),libApi);
// 12-14 개편안 「exam」: 출제 세션 목록 + 위 줄 [출제 세션 · 모든 문항 · 시험지 · 가져오기 ▾]. 동작은 session-view.js.
var sessionView=(()=>{const pane=document.createElement('section');pane.id='sessions-view';pane.className='view-pane pv';pane.hidden=true;pane.setAttribute('aria-label','출제 세션');$('#library-view').before(pane);
  return installSessionView({nav:$('.pool-nav'),pane,api:{show:name=>{if(name==='exams')show('exams',{status:'drafting'});else{if(name!=='sessions')view.examId=null;show(name);}},
    libraryAll:()=>{view.examId=null;Object.assign(libState(view),{scope:'all',mode:'list',open:-1});show('library');},
    importFile:()=>$('#excel-file').click(),excelTemplate:()=>void excelTemplate(),status:(m,err)=>status(m,err)}});})();
$('#exams-view').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.nav==='exam'){view.examId=b.dataset.exam;show('exam');}else if(b.dataset.nav==='new-exam')newExamDialog();else if(b.dataset.nav==='open-exam-file')$('#excel-file').click();
  // 목록 줄 ⋯ 메뉴(11-02 시안 ⑤): 이름 바꾸기 · 복제 · 시험지 삭제…
  else if(b.dataset.examRowmore){const menu=b.nextElementSibling,open=menu.hidden;document.querySelectorAll('#exams-view .top-menu').forEach(m=>{m.hidden=true;m.previousElementSibling?.setAttribute('aria-expanded','false');});menu.hidden=!open;b.setAttribute('aria-expanded',String(open));if(open)menu.querySelector('button')?.focus();}
  else if(b.dataset.examRowAct){const row=b.closest('[data-exam-row]'),id=row?.dataset.examRow;b.closest('.top-menu').hidden=true;if(!id)return;const act=b.dataset.examRowAct;if(act==='rename')renameExamInline(id,row);else if(act==='duplicate')duplicateExam(id);else if(act==='save-file'){const ex=examById(data,id);if(ex)void saveExamFile(ex);}else if(act==='delete')askDeleteExam(id);}});
document.addEventListener('click',e=>{if(e.target.closest('#exams-view .pv-more'))return;document.querySelectorAll('#exams-view .top-menu:not([hidden])').forEach(m=>{m.hidden=true;m.previousElementSibling?.setAttribute('aria-expanded','false');});});
// 시험지 안.
const examNow=()=>view.examId&&examById(data,view.examId);
// 11-15(시안 문항목록-시험지 C): 시험지 「배치·점검」의 문항 줄·쪽 미리보기 문항을 두 번 누르면 그 자리에서 문항 카드 — 카드 위 번호 줄로 시험지 순서대로 넘어간다.
$('#examd-view').addEventListener('dblclick',e=>{const exam=examNow();if(!exam)return;const t=e.target;if(t.closest('button,input,select,textarea'))return;const row=t.closest('[data-order]')||t.closest('[data-exam-pick]');const id=row?.dataset.order||row?.dataset.examPick;if(!id||!exam.items.includes(id))return;e.preventDefault();view.examId=exam.id;openCard(id);});
$('#examd-view').addEventListener('change',e=>{const exam=examNow();if(!exam)return;
  if(e.target.id==='exam-title'){const title=e.target.value.trim()||exam.title;mutate(()=>{exam.title=title;exam.updatedAt=new Date().toISOString();});return;}
  if(e.target.id==='exam-from-library'&&e.target.value){const qid=e.target.value;mutate(()=>{addToExam(data,exam.id,qid);renumberExam(data,exam.id);});}
});
$('#examd-view').addEventListener('click',e=>{const exam=examNow(),b=e.target.closest('button');if(!exam||!b)return;const row=b.closest('[data-order]');
  if(b.matches('[data-exam-more]')){const menu=b.nextElementSibling,open=menu.hidden;menu.hidden=!open;b.setAttribute('aria-expanded',String(open));if(open)menu.querySelector('button')?.focus();return;}
  if(b.closest('.pv-more .top-menu')){const m=b.closest('.top-menu');m.hidden=true;m.previousElementSibling.setAttribute('aria-expanded','false');}
  if(b.dataset.openCard){openCard(b.dataset.openCard);return;}
  if(b.dataset.move&&row){const at=exam.items.indexOf(row.dataset.order);mutate(()=>{if(!moveInExam(data,exam.id,row.dataset.order,at+(b.dataset.move==='up'?-1:1)))throw Error('더 옮길 수 없습니다.');renumberExam(data,exam.id);});return;}
  if(b.dataset.out){mutate(()=>{removeFromExam(data,b.dataset.out);renumberExam(data,exam.id);});status('문항을 보관함으로 옮겼습니다.');return;}
  const act=b.dataset.examAct;if(!act)return;
  if(act==='cards'){if(exam.items[0])openCard(current&&exam.items.includes(current.id)?current.id:exam.items[0]);else $('#new').click();}
  else if(act==='sheet'){if(exam.items[0]&&!exam.items.includes(current?.id))current=data.questions.find(q=>q.id===exam.items[0]);show('desk');}
  else if(act.startsWith('status:')){const to=act.slice(7);if(withLocked(()=>mutate(()=>{exam.status=to;exam.updatedAt=new Date().toISOString();})))status(`「${exam.title}」을(를) 「${EXAM_STATUS[to]}」로 옮겼습니다.`);}
  else if(act==='duplicate')withLocked(()=>duplicateExam(exam.id));
  else if(act==='delete-exam')askDeleteExam(exam.id);
  else if(act==='new')$('#new').click();
  else if(act==='send')void sendExam(exam);
  else if(act==='download')void sendExam(exam,{download:true});
  else if(act==='save-file')void saveExamFile(exam);
  else if(act==='blueprint')void downloadBlueprint(exam);
  else if(act==='variant')void sendExam(exam,{download:true,variant:true});
  else if(act==='print')void sendExam(exam,{print:true});
  else if(act==='print-a4')void sendExam(exam,{print:'A4'});
});
// 시험지 만들기 세 단계(10-24, exam-flow.js): 단계 막대 · ① 틀 · 속성.
const goalEdit=(exam,fn)=>mutate(()=>{const g=goalOf(exam,typesetForms);fn(g);exam.goal={...g,edited:true};exam.updatedAt=new Date().toISOString();});
$('#examd-view').addEventListener('click',e=>{const exam=examNow(),t=e.target;if(!exam)return;
  if(t.closest('[data-ef-framepick]')){framePicker(exam);return;}
  const st=t.closest('[data-ef-step]');if(st){view.examStep=Number(st.dataset.efStep);renderView();$('#examd-view').scrollTop=0;return;}
  const fr=t.closest('[data-ef-frame]');if(fr){const key=fr.dataset.efFrame;mutate(()=>{applyFrame(exam,key,typesetForms);exam.updatedAt=new Date().toISOString();});status(`틀 「${frameOf(exam,typesetForms).name}」 기본값으로 시험지 속성을 채웠습니다.`);return;}
  if(t.closest('[data-ef-redef]')){mutate(()=>{applyFrame(exam,frameOf(exam,typesetForms).key,typesetForms);});return;}
  const on=t.closest('[data-ef-on]');if(on){const k=on.dataset.efOn;goalEdit(exam,g=>{g[k]=k==='total'?100:50;});return;}
  const off=t.closest('[data-ef-off]');if(off){e.preventDefault();const k=off.dataset.efOff;goalEdit(exam,g=>{g[k]=null;});return;}
  const adv=t.closest('[data-ef-adv]');if(adv){const k=adv.dataset.efAdv;goalEdit(exam,g=>{g[k]=!g[k];});return;}
  const rg=t.closest('[data-ef-range]');if(rg){const r=rg.dataset.efRange;goalEdit(exam,g=>{g.range=g.range.includes(r)?g.range.filter(x=>x!==r):[...g.range,r];});return;}
  if(t.closest('[data-ef-register]')){registerForm(id=>{mutate(()=>{applyFrame(exam,'form:'+id,typesetForms);exam.updatedAt=new Date().toISOString();});status('내 틀을 등록하고 이 시험지에 썼습니다 — 이 브라우저에 저장했습니다.');});return;}
  // 「목표 고치기」 창(10-24 시안 17): 열 때 목표를 적어 두고, 「닫기」는 되돌리고 「적용」은 그대로 둔다. 칸은 ① 시험지 속성과 같은 칸이라 고칠 때마다 점검에 바로 보인다.
  if(t.closest('[data-ex-goal-open]')){const st=placeState(view);st.goalPop=!st.goalPop;st.goalSnap=st.goalPop?JSON.parse(JSON.stringify(exam.goal||null)):null;renderView();return;}
  if(t.closest('[data-ex-goal-close]')){const st=placeState(view),snap=st.goalSnap;st.goalPop=false;st.goalSnap=null;if(snap&&JSON.stringify(snap)!==JSON.stringify(exam.goal))mutate(()=>{exam.goal=snap;});else renderView();return;}
  if(t.closest('[data-ex-goal-apply]')){const st=placeState(view);st.goalPop=false;st.goalSnap=null;renderView();status('시험지 목표를 바꿨습니다.');return;}
});
// 내 틀 등록 창(학교 시험지 양식 · 학습지) — 「새 시험지」 창과 ① 틀 칸이 같이 쓴다. onSaved(양식 id).
// 「조판 확정」 견본(11-01): 5E 견본 문항 6개를 초안 틀로 그 양식 위에 실제 내보내기와 같게 묶어 쪽 그림을 돌려준다.
async function previewFormSample({draft,standard,keep}){typesetter||=makeTypesetter();const {sampleQuestions}=await import('./sample-questions.js');
  const qs=sampleQuestions(),exam={...newExam('견본'),items:qs.map(q=>q.id)},sample={questions:qs,exams:[exam],documents:[]};
  const bytes=await typesetter.buildExam(sample,exam,{form:{bytes:draft.bytes,structure:draft.read.structure,keep,standard},password:draft.password||''});
  return typesetter.examPagesSvg(bytes);}
// 11-15(사용자): 기본 학교 원안지 양식 3개 — 처음 쓸 때 한 번 앱 안 파일(assets/exampool/forms)을 읽어 이 기기 양식 목록에 등록한다(같은 ID면 그대로).
const BUILTIN_VER=2;// 11-15: 양식 읽는 규칙이 바뀌면 올린다 — 이미 등록한 기본 양식을 다시 읽는다(고등학교 원안지 2: 개요 번호 문항).
// 1.7.1: 공개 저장소라 양식 속 학교 이름은 ○로 바꿨다(글자 수·모양 그대로).
// 1.7.3: id에서도 학교 이름을 뺐다 — 옛 id는 builtin-ids.js가 읽을 때 새 id로 바꾼다.
const BUILTIN_FORMS=[{id:'form_builtin_middle_a4',std:'std_builtin_middle_a4',name:'중학교 원안지(A4)',file:'middle-a4.hwpx'},{id:'form_builtin_high_b4',std:'std_builtin_high_b4',name:'고등학교 원안지(B4)',file:'high-b4.hwpx'},{id:'form_builtin_high_b4_2',std:'std_builtin_high_b4_2',name:'고등학교 원안지 2(B4)',file:'high-b4-2.hwp'},{id:'form_builtin_csat_science',std:'std_builtin_csat_science',name:'수능 과학탐구(A3)',file:'../../hwp-palette/fragments/csat_science_first_page.hwp',dropNotice:true}];
let builtinForms=null;
function ensureBuiltinForms(){return builtinForms||=(async()=>{let added=0;
  for(const b of BUILTIN_FORMS){if(typesetForms.some(f=>f.id===b.id&&f.builtinVer===BUILTIN_VER))continue;
    try{const res=await fetch(new URL('../forms/'+b.file,import.meta.url));if(!res.ok)throw Error('양식 파일을 찾지 못했습니다');let buf=await res.arrayBuffer();typesetter||=makeTypesetter();
      let fileName=b.file.split('/').pop();
      if(b.dropNotice){buf=await typesetter.dropFormNotice(buf);fileName=fileName.replace(/\.hwp$/i,'.hwpx');}
      const read=await typesetter.readSchoolForm(buf,fileName,'');const s={...read.standard,id:b.std,name:b.name};validateStandard(s);
      await saveTypesetStandards([...typesetStandards.filter(x=>x.id!==s.id),s]);
      await saveTypesetForms([...typesetForms.filter(f=>f.id!==b.id),{builtinVer:BUILTIN_VER,id:b.id,name:b.name,kind:'school',builtin:true,fileName,encrypted:false,bytes:new Uint8Array(buf),structure:read.structure,standardId:s.id,createdAt:new Date().toISOString()}]);added++;}
    catch(e){console.warn('[5E_exam] 기본 학교 양식 등록 실패',b.name,e);}}
  if(added&&['exams','exam'].includes(view.name))renderView();
  // 11-15: 이미 등록한 무거운 양식(문항 그림이 남은 실제 시험지)도 한 번 가볍게 — 구조가 같을 때만 바꾸고, 아니면 그대로.
  try{let slimmed=0,saved=0;const next=[];for(const f of typesetForms){if(f.slimmed||f.encrypted||!f.bytes||(f.bytes.byteLength??f.bytes.length)<300*1024){next.push(f);continue;}
      let s=null;try{s=await typesetter.slimForm(f.bytes,f.fileName||'양식.hwpx','');}catch{}
      if(s){next.push({...f,bytes:s.bytes,fileName:s.fileName,structure:{...f.structure,...s.structure},slimmed:{removed:s.removed,before:s.before,after:s.after,at:new Date().toISOString()}});slimmed++;saved+=s.before-s.after;}
      else next.push({...f,slimmed:{removed:0,at:new Date().toISOString()}});}
    if(next.some((f,i)=>f!==typesetForms[i])){await saveTypesetForms(next);if(slimmed)status(`등록한 학교 양식 ${slimmed}개를 가볍게 했습니다(문항 자리 그림 빼기 · ${(saved/1048576).toFixed(1)}MB 줄임) — 시험지 묶기가 빨라집니다.`);}}
  catch(e){console.warn('[5E_exam] 등록한 양식 가볍게 만들기 실패',e);}
  return added;})();}
function registerForm(onSaved,kind){openRegister({kind,status:(m,err)=>status(m,err),readForm:readFormFile,previewForm:previewFormSample,saveForm:async({name,kind,draft,keep,standard})=>{
  const s={...(standard||draft.read.standard),name};validateStandard(s);await saveTypesetStandards([...typesetStandards,s]);const id='form_'+uid();
  await saveTypesetForms([...typesetForms,{id,name,kind,fileName:draft.fileName,encrypted:draft.encrypted,bytes:draft.bytes,structure:draft.read.structure,standardId:s.id,...(kind==='school'&&keep?{keep}:{}),createdAt:new Date().toISOString()}]);
  onSaved(id);}});}
// 「틀 바꾸기」(10-24 결정 2): 틀만 바꾸고 핵심 목표(문항 수 · 총점 · 시간 · 과목 · 범위 · 규칙)는 그대로 둔다.
function changeFrame(exam,key){const g=goalOf(exam,typesetForms);applyFrame(exam,key,typesetForms);exam.goal={...exam.goal,subject:g.subject,range:g.range,nObj:g.nObj,nEssay:g.nEssay,total:g.total,time:g.time,points:g.points,diff:g.diff,rule:g.rule,edited:g.edited};exam.updatedAt=new Date().toISOString();}
async function framePicker(exam){if(BUILTIN_FORMS.some(b=>!typesetForms.some(f=>f.id===b.id&&f.builtinVer===BUILTIN_VER))){status('기본 학교 양식을 준비하는 중…');await ensureBuiltinForms();status('기본 학교 양식(중학교 A4 · 고등학교 B4 2개)을 쓸 수 있습니다.');}openFramePicker({forms:()=>typesetForms,current:frameKey(exam),
  pick:key=>{mutate(()=>changeFrame(exam,key));status(`틀을 「${frameOf(exam,typesetForms).name}」(으)로 바꿨습니다 — 핵심 목표는 그대로입니다.`);},
  register:()=>registerForm(id=>{mutate(()=>changeFrame(exam,'form:'+id));status('내 틀을 등록하고 이 시험지에 썼습니다 — 이 브라우저에 저장했습니다.');})});}
// 「새 시험지」 창(10-24 시안 17 안 A): 이름 · 틀 · 핵심 목표 → 「만들기」 → 바로 문항 고르기.
function newExamDialog({seed=null}={}){openNewExam({forms:()=>typesetForms,name:`새 시험지 ${data.exams.length+1}`,status:(m,err)=>status(m,err),
  register:onSaved=>registerForm(id=>{status('내 틀을 등록했습니다 — 이 브라우저에 저장했습니다.');onSaved('form:'+id);}),
  create:({name,frame,goal})=>{let exam;const ok=mutate(()=>{exam=newExam(name);applyFrame(exam,frame,typesetForms);const def={...exam.goal};Object.assign(exam.goal,goal);exam.goal.edited=['nObj','nEssay','total','time'].some(k=>def[k]!==goal[k]);if(seed&&data.questions.some(q=>q.id===seed)&&!examOf(data,seed))exam.items.push(seed);data.exams.push(exam);});
    if(!ok)return false;view.examId=exam.id;view.examStepFor=exam.id;view.examStep=2;show('exam');return true;}});}
$('#examd-view').addEventListener('change',e=>{const exam=examNow(),t=e.target;if(!exam)return;
  if(t.matches('[data-ef-subject]')){goalEdit(exam,g=>{g.subject=t.value;});return;}
  const k=t.dataset.efGoal;if(k){const v=Math.round(Number(t.value));if(!(Number.isFinite(v)&&v>=0&&v<=(k==='total'?1000:k==='time'?600:200))){status('0 이상의 정수로 적어 주세요.',true);renderView();return;}goalEdit(exam,g=>{g[k]=v;});}
});
// 시험지 화면 문항 카드 · 미리보기 = 한글 엔진이 그린 문항(10-24 지적 10, 가운데 조판 쪽과 같은 모양). 한 번에 하나씩 줄 세워 그린다.
let engineQueue=Promise.resolve();
function engineCard(node,q){node.classList.add('is-engine','is-loading');engineQueue=engineQueue.then(async()=>{if(!node.isConnected)return;try{typesetter||=makeTypesetter();const r=await typesetter.questionSvg(q);if(node.isConnected)node.innerHTML=r.svg;}catch(e){console.error('[5E_exam] 문항 미리보기 실패',q?.id,e);if(node.isConnected){node.innerHTML=`<p class="ep-fail" role="button" tabindex="0" title="눌러서 다시 그리기">미리보기를 그리지 못했습니다: ${E(failReason(e))} · 눌러서 다시 그리기</p>`;const p=node.querySelector('.ep-fail'),again=ev=>{if(ev.type==='keydown'&&ev.key!=='Enter'&&ev.key!==' ')return;ev.preventDefault();ev.stopPropagation();engineCard(node,q);};p.addEventListener('click',again);p.addEventListener('keydown',again);}}finally{node.classList.remove('is-loading');}});return engineQueue;}
// 11-12: 한글 엔진(wasm)은 오류를 Error가 아니라 글 한 줄로 던지기도 해서 e.message가 비어 「…못했습니다:」 뒤가 빈칸이었다.
function failReason(e){const m=e?.message||(typeof e==='string'?e:'')||e?.name||String(e??'');return m&&m!=='[object Object]'?m:'알 수 없는 오류';}
function fillEngineCards(root){for(const n of root.querySelectorAll('.ep-doc[data-preview]')){const q=data.questions.find(x=>x.id===n.dataset.preview);if(q)engineCard(n,q);}}
// ② 문항 고르기(exam-pick.js): 보관함 거르기 · 담기 · 분류·태그 창 · 여러 개 고르기.
function pickCart(){const exam=view.name==='exam'&&view.examStep===2&&examNow();if(exam)refreshCart($('#examd-view'),exam,data,typesetForms,pastBusy);}
const pickList=()=>{const exam=examNow();return exam?poolEntries(data,exam,{...pickState(view),limit:1e9}):[];};
const pickByKey=keys=>{const all=pickList(),want=new Set(keys);return all.filter(x=>want.has(x.key));};
let pickPop=null,pickMenu=null;
function closePick(){pickPop?.remove();pickPop=null;pickMenu?.remove();pickMenu=null;}
function floatAt(node,anchor,width){const b=anchor.getBoundingClientRect();node.style.left=Math.max(12,Math.min(innerWidth-width-12,b.left))+'px';const h=node.offsetHeight;node.style.top=(b.bottom+6+h>innerHeight-8?Math.max(8,b.top-h-6):b.bottom+6)+'px';}
function openTagPop(keys,anchor){closePick();const xs=pickByKey(keys);if(!xs.length)return;pickPop=document.createElement('div');pickPop.className='ep-pop';pickPop.dataset.keys=JSON.stringify(keys);document.body.append(pickPop);pickPop.innerHTML=tagPopMarkup(xs,data);floatAt(pickPop,anchor,340);pickPop.querySelector('[data-ep-taginput]')?.focus();}
function redrawPop(){if(!pickPop)return;const keys=JSON.parse(pickPop.dataset.keys),xs=pickByKey(keys);pickPop.innerHTML=tagPopMarkup(xs,data);pickPop.querySelector('[data-ep-taginput]')?.focus();}
function popEdit(fn){const xs=pickByKey(JSON.parse(pickPop.dataset.keys));editMeta({mutate:(f,o)=>mutate(f,o)},xs,fn);redrawPop();const g=$('#examd-view .ep-grid'),top=g?.scrollTop||0;renderView();const g2=$('#examd-view .ep-grid');if(g2)g2.scrollTop=top;}
function addPopTag(raw){const t=normTag(raw);if(!t)return;popEdit(m=>{if(!m.tags.includes(t))m.tags.push(t);return m;});}
document.addEventListener('pointerdown',e=>{if(pickPop&&!e.target.closest('.ep-pop,[data-ep-tag],[data-ep-bulktag]'))closePick();else if(pickMenu&&!e.target.closest('.ep-menu,[data-ep-menu]')){pickMenu.remove();pickMenu=null;}},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&(pickPop||pickMenu)){e.preventDefault();closePick();}
  if(e.target.matches?.('[data-ep-taginput]')&&(e.key==='Enter'||e.key===' ')&&!e.isComposing){e.preventDefault();addPopTag(e.target.value);}},true);
document.addEventListener('click',e=>{const t=e.target;if(!pickPop&&!pickMenu)return;
  if(pickMenu){const set=t.closest('[data-ep-set]');if(set){const s=pickState(view),k=set.dataset.epSet,f={subj:'subject',unit:'part',std:'std',lv:'lv',ty:'ty',sort:'sort'}[k];s[f]=set.dataset.v||(k==='sort'?'recent':'');s.limit=40;closePick();renderView();return;}}
  if(!pickPop||!t.closest('.ep-pop'))return;
  if(t.closest('[data-ep-popx]')){closePick();return;}
  const rm=t.closest('[data-ep-tagrm]');if(rm){const x=rm.dataset.epTagrm;popEdit(m=>{m.tags=m.tags.filter(y=>y!==x);return m;});return;}
  const ad=t.closest('[data-ep-tagadd]');if(ad){addPopTag(ad.dataset.epTagadd);return;}
  const lv=t.closest('[data-ep-lvset]');if(lv){const v=lv.dataset.epLvset;popEdit(m=>{m.lv=m.lv===v&&JSON.parse(pickPop.dataset.keys).length===1?'':v;return m;});}
});
document.addEventListener('change',e=>{const k=e.target.dataset?.epCls;if(!k||!pickPop)return;const v=e.target.value;if(v==='__keep')return;popEdit(m=>{m[k]=v;return m;});});
$('#examd-view').addEventListener('click',e=>{const exam=examNow(),t=e.target;if(!exam||view.examStep!==2)return;const s=pickState(view);
  // 기출문제 열기(11-01): 문항 카드 화면의 왼쪽 「기출문제」 칸을 연다 — 이 시험지 첫 문항(없으면 가장 최근 문항) 카드를 열고, 문항이 하나도 없으면 새 카드.
  if(t.closest('[data-ep-gopast]')){cardStore.set('lib',true);cardStore.set('tab','past');const id=exam.items[0]||data.questions.at(-1)?.id;if(id)openCard(id);else $('#new').click();cardEditor.showPicks?.();return;}
  const mn=t.closest('[data-ep-menu]');if(mn){const k=mn.dataset.epMenu;if(pickMenu?.dataset.k===k){closePick();return;}closePick();pickMenu=document.createElement('div');pickMenu.className='ep-menu';pickMenu.setAttribute('role','menu');pickMenu.dataset.k=k;document.body.append(pickMenu);pickMenu.innerHTML=menuMarkup(data,exam,s,k);floatAt(pickMenu,mn,200);return;}
  if(t.closest('[data-ep-star]')){s.star=!s.star;s.limit=40;renderView();return;}
  const tf=t.closest('[data-ep-tagf]');if(tf){const x=tf.dataset.epTagf;s.tags=s.tags.includes(x)?s.tags.filter(y=>y!==x):[...s.tags,x];s.limit=40;renderView();return;}
  if(t.closest('[data-ep-tagclear]')){s.tags=[];renderView();return;}
  if(t.closest('[data-ep-more]')){s.limit+=40;renderView();return;}
  if(t.closest('[data-ep-multi]')){s.multi=!s.multi;s.picked=[];closePick();renderView();return;}
  const bt=t.closest('[data-ep-bulktag]');if(bt){openTagPop([...s.picked],bt);return;}
  if(t.closest('[data-ep-bulktake]')){const xs=pickByKey(s.picked),mine=xs.filter(x=>x.kind==='mine'&&!exam.items.includes(x.id)),pasts=xs.filter(x=>x.kind==='past');
    if(mine.length)mutate(()=>{for(const x of mine)addToExam(data,exam.id,x.id);renumberExam(data,exam.id);});
    // 11-03: 기출도 줄에 넣어 차례대로 변형해 담는다(예전: 「하나씩 담기로」).
    if(pasts.length){queuePast(pasts.map(x=>x.i),{go:false});setTimeout(pickCart,0);status(`내 문항 ${mine.length}개를 담았고, 기출 ${pasts.length}개는 차례대로 변형해 담습니다.`);}else status(`${mine.length}개를 담았습니다.`);
    s.multi=false;s.picked=[];renderView();return;}
  const tg=t.closest('[data-ep-tag]');if(tg){openTagPop([tg.dataset.epTag],tg);return;}
  const tk=t.closest('[data-ep-take]');if(tk){const key=tk.dataset.epTake,x=pickByKey([key])[0];if(!x)return;
    if(x.kind==='mine'){const inside=exam.items.includes(x.id);mutate(()=>{if(inside)removeFromExam(data,x.id);else addToExam(data,exam.id,x.id);renumberExam(data,exam.id);});status(inside?'문항을 시험지에서 뺐습니다.':'문항을 담았습니다 · 시험지 순서대로 번호를 다시 매겼습니다.');}
    else{status('기출은 편집할 수 있는 문항으로 바꿔 담습니다(오른쪽 담은 문항 칸).');queuePast(x.i,{go:false});setTimeout(pickCart,0);}
    return;}
  const out=t.closest('[data-ep-out]');if(out){mutate(()=>{removeFromExam(data,out.dataset.epOut);renumberExam(data,exam.id);});return;}
  if(s.multi){const card=t.closest('.ep-card');if(card){if(card.classList.contains('in'))return;const k=card.dataset.epKey;s.picked=s.picked.includes(k)?s.picked.filter(y=>y!==k):[...s.picked,k];card.classList.toggle('pk',s.picked.includes(k));card.querySelector('.ep-pick').textContent=s.picked.includes(k)?'✓':'';const b=$('#examd-view .ep-bulk');if(b){b.querySelector('b').textContent=`${s.picked.length}개 골랐음`;b.querySelectorAll('[data-ep-bulktag],[data-ep-bulktake]').forEach(n=>n.disabled=!s.picked.length);}return;}}
});
let pickQueryTimer=0;
$('#examd-view').addEventListener('input',e=>{if(!e.target.matches('[data-ep-query]'))return;const s=pickState(view);s.query=e.target.value;s.limit=40;clearTimeout(pickQueryTimer);pickQueryTimer=setTimeout(()=>{const at=e.target.selectionStart;renderView();const n=$('#examd-view [data-ep-query]');if(n){n.focus();n.setSelectionRange(at,at);}},220);});
// ③ 배치 · 점검(exam-place.js): 목록/카드 · 쪽 맞춤/폭 맞춤 · 목표 없이 보기 · 줄을 누르면 그 문항 쪽으로 · 마우스를 올리면 문항 전체.
$('#examd-view').addEventListener('click',e=>{const exam=examNow(),t=e.target;if(!exam||(view.examStep||3)!==3)return;const st=placeState(view);
  const lv=t.closest('[data-ex-lv]');if(lv){st.lv=lv.dataset.exLv;renderView();return;}
  // 11-05: 점검 칸 접기·펴기 — 접힌 줄(「확인할 것 N」)을 누르면 펼치고, 머리줄 ×로 접는다. 다시 그리지 않고 칸 폭만 바꾼다.
  const fold=t.closest('[data-ex-check-toggle]'),rail=!fold&&t.closest('.ex-checkpane[data-open="false"]');
  if(fold||rail){st.checkOpen=!fold;const pane=document.querySelector('#examd-view .ex-checkpane');pane?.setAttribute('data-open',String(st.checkOpen));pane?.closest('.ex-s3')?.toggleAttribute('data-check-open',st.checkOpen);return;}
  // 쪽 배율 −·+(11-04): 쪽 맞춤/폭 맞춤 크기에 곱한다(50~250%, 10%씩). 가운데 숫자를 누르면 100%.
  const sc=t.closest('[data-ex-scale]');if(sc){const d=Number(sc.dataset.exScale);st.scale=d?Math.min(2.5,Math.max(.5,Math.round(((st.scale||1)+d*.1)*10)/10)):1;$('#exam-sheet')?.style.setProperty('--ex-scale',st.scale);const p=document.querySelector('.ex-zoomctl .pct');if(p)p.textContent=`${Math.round(st.scale*100)}%`;return;}
  const gp=t.closest('[data-ex-gaps]');if(gp){st.gaps=st.gaps===false;$('#exam-sheet')?.classList.toggle('ex-nogaps',!st.gaps);gp.setAttribute('aria-pressed',String(st.gaps));try{localStorage.setItem('5e-exam-show-gaps',st.gaps?'1':'0');}catch{}return;}
  const zm=t.closest('[data-ex-zoom]');if(zm){st.zoom=zm.dataset.exZoom;const n=$('#exam-sheet');n?.classList.toggle('ex-zoom-page',st.zoom==='page');n?.classList.toggle('ex-zoom-width',st.zoom==='width');document.querySelectorAll('[data-ex-zoom]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.exZoom===st.zoom)));return;}
  if(t.closest('[data-ex-ai]')){status('AI 내용 검토는 아직 연결 전입니다 — 지금은 문항 카드의 AI 검토를 문항마다 써 주세요.');return;}
  const oc=t.closest('div[data-open-card]');if(oc){openCard(oc.dataset.openCard);return;}
  const row=t.closest('.ex-lr[data-order],.ex-cc[data-order]');if(row&&!t.closest('.ex-tools')){examPick=row.dataset.order;document.querySelectorAll('#exam-order [data-order]').forEach(r=>r.classList.toggle('on',r===row));const go=()=>document.querySelector(`.pv-pg-q[data-exam-pick="${CSS.escape(examPick||'')}"]`)?.scrollIntoView({block:'center',behavior:'smooth'});if(!examSheetTimer&&repaintExamPick(exam))go();else{clearTimeout(examSheetTimer);examSheetTimer=0;void fillExamSheet(exam).then(go);}}
});
$('#examd-view').addEventListener('change',e=>{if(!e.target.matches('[data-ex-nogoal]'))return;placeState(view).noGoal=e.target.checked;const exam=examNow();const c=$('#exam-check');if(exam&&c)c.innerHTML=checkMarkup(exam,data,typesetForms,examPlan(data,exam).items,placeState(view),null);void fillExamSheet(exam);});
{let tip=null;
  // 문항 미리보기 풍선(마우스를 올린 줄의 문항 전체). 시험지가 다시 그려지면 올려 둔 줄이 바뀌어 mouseout이 오지 않아
  // 풍선이 화면 위에 남았다(10-28 출제 지적 4) — 다시 그릴 때·누를 때·스크롤할 때·줄이 사라졌을 때 닫는다.
  const closeTip=()=>{tip?.remove();tip=null;};
  $('#examd-view').addEventListener('mouseover',async e=>{const r=e.target.closest('[data-ex-tip]');if(!r||(tip?.isConnected&&tip.dataset.id===r.dataset.exTip))return;const q=data.questions.find(x=>x.id===r.dataset.exTip);if(!q)return;
    tip?.remove();tip=document.createElement('div');tip.className='ex-tip';tip.dataset.id=q.id;tip.innerHTML='<div class="ep-doc"></div>';document.body.append(tip);
    const doc=tip.firstElementChild;await engineCard(doc,q);if(!tip?.isConnected||tip.dataset.id!==q.id)return;
    if(!r.isConnected||!r.matches(':hover')||$('#examd-view').hidden){closeTip();return;}
    // 문항 전체(한글 엔진 그림): 폭 440px, 화면보다 길면 줄여서 전체가 보이게.
    const b=r.getBoundingClientRect(),avail=innerHeight-24;tip.style.width='440px';let h=tip.offsetHeight;if(h>avail){tip.style.width=Math.max(220,440*avail/h)+'px';h=tip.offsetHeight;}
    tip.style.left=Math.min(innerWidth-tip.offsetWidth-12,b.right+12)+'px';tip.style.top=Math.max(12,Math.min(innerHeight-h-12,b.top-20))+'px';tip.classList.add('on');});
  $('#examd-view').addEventListener('mouseout',e=>{const r=e.target.closest('[data-ex-tip]');if(r&&!r.contains(e.relatedTarget))closeTip();});
  for(const k of ['dragstart','pointerdown','wheel'])document.addEventListener(k,closeTip,{capture:true,passive:true});
  document.addEventListener('ex-rerender',closeTip);}
// 내 틀 등록 창이 한글 파일을 읽을 때: 암호는 선생님이 넣고, 여기서만 쓰고 남기지 않는다.
// 양식 한글 파일은 크기 검사가 없었다(12-01 점검 E). 보관함 한도(STORE_LIMIT_MB)보다 큰 파일은 읽기 전에 거절한다.
function tooBigForm(file){if(file.size>STORE_LIMIT_MB*1024*1024)throw Error(`${STORE_LIMIT_MB} MB 이하의 양식 파일을 선택하세요.`);}
async function readFormFile(file){tooBigForm(file);typesetter||=makeTypesetter();const buffer=await file.arrayBuffer();let read=null,password='';
  for(;;){try{read=await typesetter.readSchoolForm(buffer,file.name,password);break;}catch(error){if(!error.needsPassword)throw error;password=await askPassword(error.message);if(password===null){status('한글 파일 열기를 그만두었습니다.');return null;}}}
  // 암호는 등록 창이 열려 있는 동안 견본을 묶을 때만 쓴다(저장하지 않음 — saveForm은 이 값을 담지 않는다).
  const encrypted=!!password,d={read,bytes:new Uint8Array(buffer),fileName:file.name,encrypted,password};
  // 11-15(사용자): 등록할 때 양식을 가볍게 — 문항 자리 그림·개체를 뺀 복사본을 기본으로 쓴다(등록 창에서 「원본 그대로」를 고를 수 있음). 원본 파일은 건드리지 않는다.
  if(!encrypted)try{const s=await typesetter.slimForm(buffer,file.name,'');if(s){d.slim={...s,original:{bytes:d.bytes,fileName:d.fileName,structure:read.structure}};d.useSlim=true;d.bytes=s.bytes;d.fileName=s.fileName;d.read={...read,structure:s.structure};}}catch(e){console.warn('[5E_exam] 양식 가볍게 만들기 실패',e);}
  return d;}
// 시험지 양식 고르기: 5E 기본 / 등록한 학교 양식 / 새로 등록.
$('#examd-view').addEventListener('change',e=>{if(e.target.id!=='exam-form')return;const exam=examNow();if(!exam)return;const v=e.target.value;
  // 새로 등록(11-02): 옛 창 대신 새 등록 창(조판 확정)으로. 등록하면 이 시험지 틀로 쓴다.
  if(v==='__new'){e.target.value=exam.formId||'';registerForm(id=>{mutate(()=>changeFrame(exam,'form:'+id));status('학교 양식을 등록하고 이 시험지에 썼습니다 — 이 브라우저에 저장했습니다.');},'school');return;}
  mutate(()=>{if(v)exam.formId=v;else delete exam.formId;exam.updatedAt=new Date().toISOString();});status(v?`이 시험지는 「${typesetForms.find(f=>f.id===v)?.name}」 양식 위에 묶습니다.`:'이 시험지는 5E 기본 양식으로 묶습니다.');});
// 시험지 ⋯ 메뉴: 바깥을 누르거나 Esc면 닫는다.
const closeExamMenu=(focus=false)=>{for(const m of document.querySelectorAll('.pv-more .top-menu:not([hidden])')){m.hidden=true;const b=m.previousElementSibling;b.setAttribute('aria-expanded','false');if(focus)b.focus();}};
document.addEventListener('pointerdown',e=>{if(!e.target.closest?.('.pv-more'))closeExamMenu();},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.querySelector('.pv-more .top-menu:not([hidden])')){e.preventDefault();closeExamMenu(true);}},true);
// 끌어서 순서 바꾸기.
let dragId=null;
$('#examd-view').addEventListener('dragstart',e=>{const row=e.target.closest('[data-order]');if(!row)return;dragId=row.dataset.order;e.dataTransfer.effectAllowed='move';row.classList.add('dragging');});
$('#examd-view').addEventListener('dragover',e=>{if(!dragId)return;const row=e.target.closest('[data-order]');if(row){e.preventDefault();document.querySelectorAll('.pv-orow.drop-before').forEach(n=>n.classList.remove('drop-before'));row.classList.add('drop-before');}});
$('#examd-view').addEventListener('drop',e=>{const exam=examNow(),row=e.target.closest('[data-order]');if(!exam||!dragId||!row)return;e.preventDefault();const id=dragId,to=dropBeforeIndex(exam.items,id,row.dataset.order);dragId=null;if(to<0||to===exam.items.indexOf(id))return;mutate(()=>{moveInExam(data,exam.id,id,to);renumberExam(data,exam.id);});});
$('#examd-view').addEventListener('dragend',()=>{dragId=null;document.querySelectorAll('.pv-orow.dragging,.pv-orow.drop-before').forEach(n=>n.classList.remove('dragging','drop-before'));});
// 시험지 쪽 배치(10-23 지적 8·9): 실제 한글 조판으로 합친 쪽을 그리고, 문항을 누르면 바로 아래에 얇은 여백 막대.
// 조판 중 표시(11-02 시안 exam-loading-1102): 처음 그릴 때는 도는 표시·지금 하는 일·진행 막대·빈 종이 모양,
// 다시 그릴 때는 옛 쪽을 흐리게 둔 채 위에 작은 「다시 조판 중」(기억한 결과면 0.4초라 잠깐 기다렸다 띄워 깜빡이지 않게).
const SHEET_STAGE={items:['문항 조판','문항을 하나씩 한글 조판으로 만듭니다'],form:['학교 양식에 맞추는 중','양식 틀로 조판하지 않은 문항만 다시 조판합니다'],place:['쪽에 배치하는 중','단·쪽을 나눕니다'],check:['걸친 문항 확인','걸친 문항을 다음 단으로 옮깁니다'],fill:['단 아래 채우기','단 끝을 맞춥니다'],draw:['쪽을 그리는 중','화면 그림을 만듭니다']};
const STAGE_SPAN={items:[0,.45],form:[.45,.7],place:[.7,.92],draw:[.92,1]};
function sheetBusy(n,{fromPage=0,kind='plain',examId=''}={}){
  // 11-15(시안 flow-1115 D): 처음 그릴 때는 흐린 쪽 그림이 걷히는 로딩 창(sheet-loading.js). 0.2초 안에 끝나면(저장한 결과) 띄우지 않는다.
  if(!n.querySelector('.pv-pg')){let L=null,last=null,end=false;const t=setTimeout(()=>{if(end)return;L=sheetLoader(n,{kind,examId});if(last)L.update(last);},200);
    return {update(p){last=p;L?.update(p);},done(ok=true){end=true;clearTimeout(t);L?.done(ok);}};}
  const again=!!n.querySelector('.pv-pg'),label=fromPage>0?`${fromPage+1}쪽부터 다시 배치 중`:'다시 조판 중';let box=null,last=null,timer=0;
  const paint=()=>{if(!box||!last)return;const [what,why]=SHEET_STAGE[last.stage]||SHEET_STAGE.items,[a,b]=STAGE_SPAN[last.stage]||[0,1],f=a+(b-a)*(last.n?(last.i-1)/last.n:0);
    if(again){box.querySelector('small').textContent=last.n?`${last.i} / ${last.n}`:what;return;}
    box.querySelector('b').textContent=last.n?`${what} ${last.i} / ${last.n}`:what;box.querySelector('small').textContent=why;box.querySelector('.pv-bar i').style.width=(f*100).toFixed(1)+'%';};
  const show=()=>{
    if(again){/* 11-15: 옛 쪽을 흐리게 하지 않는다(흐려졌다 돌아오는 것이 깜빡임) — 구석 작은 표시만 */box=document.createElement('div');box.className='pv-rechip';box.setAttribute('role','status');box.innerHTML=`<i class="pv-spin" aria-hidden="true"></i><span>${label}</span><small></small>`;n.prepend(box);}
    else{n.innerHTML='<div class="pv-load" role="status"><i class="pv-spin" aria-hidden="true"></i><b>조판 준비 중</b><span class="pv-bar"><i></i></span><small>한글 조판으로 쪽을 그립니다</small></div><div class="pv-ghost" aria-hidden="true"></div>';box=n.querySelector('.pv-load');}
    paint();};
  if(again)timer=setTimeout(show,250);else show();
  return {update(p){last=p;paint();},done(){clearTimeout(timer);if(again){box?.remove();if(!n.querySelector('.pv-rechip'))n.classList.remove('pv-busy');n.querySelectorAll('.pv-stale').forEach(f=>f.classList.remove('pv-stale'));}}};
}
let examPick=null,examSheetSeq=0;
// 11-09: 5E가 출제 칸을 숨긴 채 미리 불러 둘 때(prewarm)는 쪽을 조판하지 않는다 — 시작 뒤 20초 동안 숨은 조판이
// 같은 화면 줄을 8~9초 막아 라이브러리 검색·카드가 멈칫했다. 출제 칸이 화면에 보이면 그때 그린다(사용자 11-09 결정 「(나) 들어갈 때」).
export function sheetFrameHidden(){try{const f=window.frameElement;return !!f&&!f.getClientRects().length;}catch{return false;}}
let hiddenSheetWait=0;
export function whenSheetShown(run){if(whenSheetShown.releasing||!sheetFrameHidden())return false;whenSheetShown.queue.push(run);
  if(!hiddenSheetWait)hiddenSheetWait=setInterval(()=>{if(sheetFrameHidden())return;clearInterval(hiddenSheetWait);hiddenSheetWait=0;whenSheetShown.releasing=true;try{whenSheetShown.queue.splice(0).forEach(f=>f());}finally{whenSheetShown.releasing=false;}},250);return true;}
whenSheetShown.queue=[];
// 11-13 밤(시안 exam-fixes-1113 H): 지면에 안 나오는 값(단계·이름·정답·해설·출제의도·단원·근거·메모)만 바뀌었으면 다시 묶지 않는다.
// 나오는 값이 바뀌면 그 문항이 있던 쪽부터 옅게 두고 「N쪽부터 다시 배치 중」 — 앞쪽은 그대로 보고 고칠 수 있다.
const NOT_PRINTED=new Set(['workflow','name','answer','modelAnswer','explanation','intent','standardCode','unitLarge','unitMiddle','unitSmall','references','reviews','updatedAt','createdAt','memo','managementId']);
// 11-14: 「문항 + 해설」로 인쇄하는 틀이 있으면 해설·한 줄 요약·정답도 찍히는 내용이다.
const EXP_KEYS=new Set(['explanation','explanationSummary','explanationParts','answer','modelAnswer']);
const printKey=q=>{if(!q)return '';const exp=typesetStandards.some(s=>['with','only'].includes(s?.print?.explanation));return JSON.stringify(q,(k,v)=>NOT_PRINTED.has(k)&&!(exp&&EXP_KEYS.has(k))||(k==='explanationSummary'||k==='explanationParts')&&!exp?undefined:v);};
const examKey=exam=>JSON.stringify({e:JSON.stringify(exam,(k,v)=>['status','updatedAt','createdAt'].includes(k)?undefined:v),f:typesetForms.map(f=>f.id).join(','),s:typesetStandards.map(s=>JSON.stringify(s)).join('|').length});
async function fillExamSheet(exam){const n=document.querySelector('#exam-sheet');if(!n||!exam?.items.length)return;if(whenSheetShown(()=>{const now=examById(data,exam.id);if(now)void fillExamSheet(now);}))return;
  if(examPending?.examId===exam.id){examPending=null;if(!retypeBusy)paintRetype();}
  const ek=examKey(exam),qk=Object.fromEntries(exam.items.map(id=>[id,printKey(data.questions.find(q=>q.id===id))]));
  if(lastSheet&&lastSheet.examId===exam.id&&lastSheet.ek===ek&&exam.items.every(id=>lastSheet.qk[id]===qk[id])&&n.querySelector('.pv-pg')){
    lastSheet.n=n;{const c=document.querySelector('#exam-check');if(c)c.innerHTML=checkMarkup(exam,data,typesetForms,examPlan(data,exam).items,placeState(appView()),lastSheet.view);}
    repaintExamPick(exam);return;}// 쪽 그림이 바뀌지 않는 수정 — 바로 끝
  let fromPage=0;if(lastSheet&&lastSheet.examId===exam.id&&lastSheet.ek===ek){const changed=new Set(exam.items.filter(id=>lastSheet.qk[id]!==qk[id]));const at=lastSheet.view.pages.findIndex(p=>(p.boxes||[]).some(b=>changed.has(b.id)));if(at>0)fromPage=at;}
  const seq=++examSheetSeq;
  typesetter||=makeTypesetter();let view;
  // 학교 양식을 고른 시험지(10-29): 쪽을 그 양식 위에 묶은 모양 그대로 그린다(암호 걸린 양식은 보낼 때만 열 수 있어 5E 기본 쪽으로).
  const form=exam.formId?findById(typesetForms.filter(f=>!f.encrypted),exam.formId):null;
  const busy=sheetBusy(n,{fromPage,kind:form?'form':'plain',examId:exam.id});
  try{const selected=form||await csatForm(exam);if(seq!==examSheetSeq){busy.done(false);return;}view=await typesetter.pageSheets(data,exam,examPick||exam.items[0],{form:selected,alive:()=>seq===examSheetSeq&&n.isConnected,progress:p=>{if(seq===examSheetSeq)busy.update(p);}});}catch(e){busy.done(false);if(e.cancelled)return;if(seq===examSheetSeq&&n.isConnected)n.innerHTML=`<p class="pv-empty">쪽을 그리지 못했습니다: ${E(e?.message||String(e))}</p>`;return;}
  busy.done();if(seq!==examSheetSeq||!n.isConnected)return;rememberSheet(exam.id,view.pages);
  // 배치 점검은 실제로 그린 쪽(한글 조판 높이) 기준으로 다시 쓴다(시험지 화면 처음 그릴 때는 어림 높이).
  {const c=document.querySelector('#exam-check');if(c)c.innerHTML=checkMarkup(exam,data,typesetForms,examPlan(data,exam).items,placeState(appView()),view);const info=document.querySelector('#exam-sheet-info');if(info)info.textContent=`${view.pages.length}쪽 · 한글 조판 그대로 · ${view.paper} ${view.columns}단${exam.formId?(view.form?' · 학교 양식 그대로':' · 학교 양식 위 모양은 보낼 때 확인'):''}`;}
  // 쪽 그림은 칸(.pv-pgart)에 넣어, 화면 밖 쪽은 브라우저가 그리지 않게 한다(content-visibility · 11-03: 12쪽이면 SVG 4MB·요소 1만 2천 개).
  // 11-15(사용자: 여백 늘릴 때 깜빡이지 않게): 다시 그릴 때는 그림이 바뀐 쪽만 갈아 끼운다 — 쪽 전체를 한꺼번에 바꾸면 그림을 새로 그리느라 깜빡였다.
  {const html=view.pages.map((p,i)=>`<figure class="pv-pg" data-pg-sig="${p.svg.length}:${hashStr(p.svg)}" style="aspect-ratio:${p.width}/${p.height}"><div class="pv-pgart" style="aspect-ratio:${p.width}/${p.height}">${p.svg.replace('<svg ','<svg style="display:block;width:100%;height:auto" ')}</div>${examBoxesHtml(exam,view,p)}<figcaption>${i+1} / ${view.pages.length}</figcaption></figure>`);
    const old=[...n.querySelectorAll(':scope > figure.pv-pg')];
    if(!old.length){n.innerHTML=html.join('');}
    else{n.querySelectorAll(':scope > :not(figure.pv-pg)').forEach(x=>{if(!x.classList.contains('pv-rechip'))x.remove();});
      const tpl=document.createElement('template');
      html.forEach((h,i)=>{tpl.innerHTML=h;const fresh=tpl.content.firstElementChild,was=old[i];
        if(!was){n.append(fresh);return;}
        if(was.dataset.pgSig===fresh.dataset.pgSig){const b=fresh.querySelectorAll(':scope > :not(.pv-pgart)');was.querySelectorAll(':scope > :not(.pv-pgart)').forEach(x=>x.remove());b.forEach(x=>was.append(x));return;}
        was.replaceWith(fresh);});
      old.slice(html.length).forEach(f=>f.remove());}}
  lastSheet={examId:exam.id,view,n,ek,qk};}
// 쪽 위 문항 자리(누르는 단추)·여백 빗금·고른 문항의 여백 막대. 문항을 고를 때는 이것만 다시 그린다(11-03: 예전에는 시험지 전체를 다시
// 조판하고 쪽 그림 12장을 다시 넣어 1~2초 멈추고 맨 위로 튀었다).
let lastSheet=null;
const hashStr=s=>{let h=2166136261;for(let i=0;i<s.length;i+=7)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(36);};
function examBoxesHtml(exam,view,p){const pct=v=>(v*100).toFixed(3)+'%',moved=new Set(view.moved||[]);
  return (p.boxes||[]).map(b=>{const no=exam.items.indexOf(b.id)+1,picked=b.id===examPick,after=Number(exam.after?.[b.id])||0;
    // 여백(10-24 지적 12): 문항 아래 늘린 여백 자리를 빗금으로 — 아래에 밀려날 문항이 없어도 보인다. 쪽 높이(px)는 96dpi, 1mm = 96/25.4px.
    const gapH=b.last!==false&&after>0?after*96/25.4/p.height:0,pend=pendingOf(exam,b.id),gap=gapH?`<div class="pv-gapz${pend?' pend':''}" data-for="${E(b.id)}" style="left:${pct(b.x)};top:${pct(b.y+b.h)};width:${pct(b.w)};height:${pct(gapH)}" aria-hidden="true"><span>여백 ${after}mm${pend?' · 조판 전':''}</span></div>`:'';
    // 통째로 넘김(10-24 지적 13): 쪽 위 이름표 대신, 문항을 누르면 나오는 아래 막대에 까닭과 함께.
    const why=moved.has(b.id)?'<span class="pv-gapwhy" title="앞 단에 자리가 모자라 문항을 나누지 않고 통째로 다음 단·쪽으로 옮겼습니다">↪</span>':'';
    return `<button type="button" class="pv-pg-q${picked?' is-picked':''}" data-exam-pick="${E(b.id)}" aria-label="${no}번 문항 고르기${moved.has(b.id)&&b.first!==false?' · 자리가 모자라 다음 단으로 옮김':''}" style="left:${pct(b.x)};top:${pct(b.y)};width:${pct(b.w)};height:${pct(b.h)}"></button>${gap}${picked&&b.last!==false?`<div class="pv-gapbar v" style="right:calc(${pct(1-b.x-b.w)} + 2px);top:calc(${pct(b.y+b.h)} - 2px)" role="group" aria-label="${no}번 문항 아래 여백"><button type="button" data-exam-gap="4" aria-label="여백 4mm 늘리기" title="아래 여백 4mm 늘리기">+</button><span title="아래 여백 ${after}mm">${after}</span><button type="button" data-exam-gap="-4" aria-label="여백 4mm 줄이기" title="아래 여백 4mm 줄이기" ${after<=0?'disabled':''}>−</button><label title="다음 단에서 시작"><input type="checkbox" data-exam-break aria-label="다음 단에서 시작" ${exam.breaks?.[b.id]?'checked':''}><b aria-hidden="true">⤓</b></label>${why}</div>`:''}`;}).join('');}
function repaintExamPick(exam){const L=lastSheet;if(!L||L.examId!==exam.id||!L.n.isConnected)return false;
  const figs=L.n.querySelectorAll(':scope > figure.pv-pg');if(figs.length!==L.view.pages.length)return false;
  L.view.pages.forEach((p,i)=>{const f=figs[i];f.querySelectorAll(':scope > .pv-pg-q, :scope > .pv-gapz, :scope > .pv-gapbar').forEach(x=>x.remove());f.querySelector(':scope > figcaption').insertAdjacentHTML('beforebegin',examBoxesHtml(exam,L.view,p));});
  return true;}
// 11-15 사용자: 쪽에서 문항을 (두 번) 누르면 왼쪽 문항 순서 카드도 그 문항까지 부드럽게 따라 올라온다. 두 번 누르기의 둘째 누름은 고르기를 풀지 않는다.
document.addEventListener('click',e=>{const pick=e.target.closest('[data-exam-pick]');if(!pick)return;const id=pick.dataset.examPick;examPick=id===examPick&&e.detail<2?null:id;
  const exam=view.examId&&examById(data,view.examId);if(exam&&!flushExamSheet(exam)&&!repaintExamPick(exam))fillExamSheet(exam);
  let row=null;document.querySelectorAll('#exam-order [data-order]').forEach(r=>{const on=!!examPick&&r.dataset.order===examPick;r.classList.toggle('on',on);if(on)row=r;});
  row?.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});});
document.addEventListener('click',e=>{const g=e.target.closest('[data-exam-gap]');if(!g||!examPick)return;const exam=view.examId&&examById(data,view.examId);if(!exam)return;
  if(!mutate(()=>{exam.after={...(exam.after||{})};const v=Math.max(0,(Number(exam.after[examPick])||0)+Number(g.dataset.examGap));if(v)exam.after[examPick]=v;else delete exam.after[examPick];exam.updatedAt=new Date().toISOString();},{render:false}))return;
  markExamPending(exam,examPick);growGap(examPick,Number(exam.after?.[examPick])||0);});
// 여백 ±(10-27 지적: 누를 때마다 쪽이 깜빡였다): 화면 전체를 다시 그리지 않고 빗금 여백만 바로 늘이고 줄인다(부드럽게).
// 한글 조판은 마지막으로 누른 뒤 1.5초에 한 번(11-04: 0.35초라 천천히 여러 번 누르면 누를 때마다 다시 조판했다) — 다른 문항을 고르면 기다리지 않고 바로.
// 조판 중에 또 누르면 하던 조판은 멈추고(examSheetSeq) 마지막 값으로 한 번 더.
let examSheetTimer=0;
// 11-15(사용자 「추천대로」, 시안 regap-1115 A): 여백 ±·「다음 단에서 시작」은 바로 조판하지 않는다 — 빗금만 바로 바꾸고(조판 전은 주황),
// 쪽 머리 줄 「바뀐 곳 N · 새로 조판 ⌘Enter」를 누를 때 한 번만 조판한다. 다른 이유로 쪽을 다시 그리면(화면 다시 열기 등) 그때 함께 반영된다.
// 내보내기(5E_hwp·인쇄·파일)는 시험지 자료로 새로 묶으므로 늘 반영된다.
let examPending=null,retypeBusy=false;
const pendingOf=(exam,id)=>!!(examPending&&exam&&examPending.examId===exam.id&&examPending.ids.has(id));
function markExamPending(exam,id){if(!examPending||examPending.examId!==exam.id)examPending={examId:exam.id,ids:new Set()};examPending.ids.add(id);paintRetype();}
function paintRetype(){const el=document.querySelector('#exam-retype');if(!el)return;const exam=view.examId&&examById(data,view.examId),n=examPending&&exam&&examPending.examId===exam.id?examPending.ids.size:0;
  const show=retypeBusy||n>0;el.hidden=!show;const b=el.querySelector('button');b.disabled=retypeBusy;b.querySelector('span').textContent=retypeBusy?'조판 중…':'새로 조판';el.querySelector('[data-n]').textContent=n?`바뀐 곳 ${n}`:'';}
async function runRetype(){const exam=view.examId&&examById(data,view.examId);if(!exam||retypeBusy||!(examPending&&examPending.examId===exam.id))return;
  retypeBusy=true;paintRetype();try{await fillExamSheet(exam);}finally{retypeBusy=false;paintRetype();}}
document.addEventListener('click',e=>{if(e.target.closest('[data-ex-retype]'))void runRetype();});
document.addEventListener('keydown',e=>{if(e.defaultPrevented||e.isComposing||e.key!=='Enter'||!(e.metaKey||e.ctrlKey)||e.shiftKey||e.altKey)return;
  if(view.name==='exam'&&examPending){e.preventDefault();void runRetype();return;}
  if(view.name==='card'&&e.target?.id!=='cv-ai-input'){const b=document.querySelector('#card-view [data-cv="save-back"]');if(b&&!document.querySelector('dialog[open],.tw-ov')){e.preventDefault();b.click();}}});
function flushExamSheet(exam){if(!examSheetTimer)return false;clearTimeout(examSheetTimer);examSheetTimer=0;void fillExamSheet(exam);return true;}
function growGap(id,after){
  const bar=document.querySelector('#exam-sheet .pv-gapbar'),fig=bar?.closest('.pv-pg');if(!fig)return;
  const [,H]=String(fig.style.aspectRatio).split('/').map(Number),q=[...fig.querySelectorAll(`[data-exam-pick="${CSS.escape(id)}"]`)].at(-1);if(!H||!q)return;
  const pctOf=v=>parseFloat(v)||0,bottom=pctOf(q.style.top)+pctOf(q.style.height),gapH=after*96/25.4/H*100;
  let z=fig.querySelector(`.pv-gapz[data-for="${CSS.escape(id)}"]`);
  if(!z&&after>0){z=document.createElement('div');z.className='pv-gapz';z.dataset.for=id;z.setAttribute('aria-hidden','true');z.style.cssText=`left:${q.style.left};top:${bottom}%;width:${q.style.width};height:0%`;z.innerHTML='<span></span>';q.after(z);z.getBoundingClientRect();}
  if(z){z.style.height=`${gapH.toFixed(3)}%`;z.classList.add('pend');z.querySelector('span').textContent=after?`여백 ${after}mm · 조판 전`:'';}
  {const v=bar.querySelector('span');v.textContent=String(after);v.title=`아래 여백 ${after}mm`;}bar.querySelector('[data-exam-gap="-4"]').disabled=after<=0;}
document.addEventListener('change',e=>{const c=e.target.closest('[data-exam-break]');if(!c||!examPick)return;const exam=view.examId&&examById(data,view.examId);if(!exam)return;
  if(mutate(()=>{exam.breaks={...(exam.breaks||{})};if(c.checked)exam.breaks[examPick]=true;else delete exam.breaks[examPick];exam.updatedAt=new Date().toISOString();},{render:false}))markExamPending(exam,examPick);});
// 5E_hwp로 보내기: 시험지 한 부(HWPX)를 5E 시험지 편집기에서 연다. 완성이 아닌 문항도 보낸다. 조판 저장이 없는 문항은 먼저 저장해야 한다.
let examRequest=null,examRequestTimer=0;
// 11-06 사용자: 「5E_hwp로 보내기」는 단추 안에서만 돌지 말고 화면 전체로 「5E_hwp로 옮기는 중」을 알린다.
// 단계(문항 조판 확인 → 시험지 만들기 → 5E_hwp에서 열기)·진행 막대·경과 시간. 실패하면 안내를 닫고 그 문항 카드로 데려간다(막다른 경고 금지).
// 11-11 사용자: 진행 막대가 단계마다 뚝뚝 끊기지 말고, 느리더라도 천천히 쭉 나가게. 막대는 지금 단계 끝(조금 못 미친 자리)을 향해
// 계속 조금씩 다가가고(기다리는 동안에도 움직임), 다음 단계가 오면 그 자리부터 이어서 간다. 절대 뒤로 가지 않는다.
const sendProgress=(()=>{let el=null,clock=null,started=0,barAnim=null;
  const ensure=()=>{if(el)return el;el=document.createElement('div');el.className='send-progress';el.hidden=true;el.setAttribute('role','status');el.setAttribute('aria-live','polite');
    el.innerHTML='<div class="sp-card"><div class="sp-head"><span class="sp-spin" aria-hidden="true"></span><b>5E_hwp로 옮기는 중</b><time class="sp-time">00:00</time></div><p class="sp-title"></p><ol class="sp-steps"><li data-step="typeset">문항 조판 확인</li><li data-step="build">시험지 만들기</li><li data-step="open">5E_hwp에서 열기</li></ol><div class="sp-bar"><i></i></div><p class="sp-detail"></p></div>';
    document.body.append(el);return el;};
  // 1.7.1 B13: 경과 시간도 막대처럼 그래픽 처리 장치 움직임으로 — 조판이 주 스레드를 붙잡아도 멈추지 않는다(elapsed-clock.js).
  const order=['typeset','build','open'],span={typeset:[0,.55],build:[.55,.85],open:[.85,1]};
  // 11-13 밤(시안 exam-fixes-1113 D): 막대는 그래픽 처리 장치가 그리는 움직임(transform)으로 — 조판이 화면 일꾼을 붙잡아도 멈추지 않는다.
  // 받은 진행값까지는 0.3초에 빨리, 그 뒤로는 단계 끝(조금 못 미친 자리)을 향해 25초 동안 점점 느리게. 절대 뒤로 가지 않는다.
  const barNow=()=>{const i=el?.querySelector('.sp-bar i');if(!i)return 0;const m=getComputedStyle(i).transform;try{return m&&m!=='none'?new DOMMatrixReadOnly(m).a:0;}catch{return 0;}};
  function glide(floor,ceil){const i=el.querySelector('.sp-bar i'),from=barNow(),f=Math.max(from,floor),c=Math.max(f,ceil),FAST=300,SLOW=25000;
    barAnim?.cancel();i.style.transform=`scaleX(${c})`;
    barAnim=i.animate([{transform:`scaleX(${from})`,easing:'cubic-bezier(.3,.7,.3,1)'},{transform:`scaleX(${f})`,offset:FAST/(FAST+SLOW),easing:'cubic-bezier(.15,.55,.25,1)'},{transform:`scaleX(${c})`}],{duration:FAST+SLOW,fill:'both'});}
  return {
    start(title){ensure();started=performance.now();el.querySelector('.sp-title').textContent=title||'';el.hidden=false;document.body.classList.add('sending-exam');this.step('typeset','확인하는 중…',0);clock?.stop();clock=mountElapsedClock(el.querySelector('.sp-time'),started);},
    step(name,detail='',fraction=0){if(!el||el.hidden)return;const at=order.indexOf(name);
      el.querySelectorAll('[data-step]').forEach((li,i)=>{li.dataset.state=i<at?'done':i===at?'active':'';});
      const [a,b]=span[name];glide(a+(b-a)*Math.max(0,Math.min(1,fraction)),a+(b-a)*.96);
      el.querySelector('.sp-bar').dataset.waiting=String(name==='open');el.querySelector('.sp-detail').textContent=detail;},
    hide(){clock?.stop();clock=null;barAnim?.cancel();barAnim=null;const i=el?.querySelector('.sp-bar i');if(i)i.style.transform='scaleX(0)';if(el)el.hidden=true;document.body.classList.remove('sending-exam');},
  };})();
async function sendExam(exam,options={}){
  const toHwp=!options.download&&!options.variant&&!options.print&&embedded&&exam.items.length>0;
  if(toHwp)sendProgress.start(exam.title);
  try{await sendExamNow(exam,options);}
  finally{if(toHwp){if(examRequest){clearTimeout(examRequestTimer);examRequestTimer=setTimeout(()=>{if(examRequest){sendProgress.hide();status('5E_hwp가 아직 열리지 않았습니다. 5E_hwp 창을 확인하거나 다시 보내세요.',true);}},120000);}else sendProgress.hide();}}
}
async function sendExamNow(exam,{download:asFile=false,variant=false,print=false}={}){
  if(!exam.items.length){status('시험지에 문항을 넣은 뒤 보내세요.',true);return;}
  // 조판 자동 저장(10-23 A2): 조판이 없거나 낡은 문항은 여기서 새로 조판해 저장한다(교사가 「조판 저장」을 누를 일 없음).
  // 편집 가능한 삽화가 많으면 자동 조판 캐시만으로 보관함이 넘친다.
  // 저장 한도에 걸리는 캐시는 이 내보내기에서만 사용한다.
  const transient=new Map();
  const cacheTypeset=(q,t)=>{
    if(jsonSize(data)-jsonSize(q.typeset)+jsonSize(t)+1024>STORE_LIMIT_MB*1024*1024){
      transient.set(q,t);
      return;
    }
    if(!mutate(()=>{q.typeset=t;},{render:false,record:false}))throw Error('조판 결과를 저장하지 못했습니다.');
  };
  const swapped=[];// 통째 변환 시험지에서 원본 그림으로 바꿔 넣은 문항(12-07)
  {const {typesetMatches}=await import('./typeset-model.js?v=1014-compact-panel'),need=[];typesetter||=makeTypesetter();const form=exam.formId?findById(typesetForms,exam.formId):await csatForm(exam);
    // 1.7.3: 빈 칸 문항은 학교 양식이어도 여기서 막는다(autoTypeset이 기본 틀과 같은 말로 알리고 카드를 연다).
    for(const id of exam.items){const q=data.questions.find(x=>x.id===id);if(q&&(skeletonKey(q)||!(form&&typesetter.retypesForForm(q,form))&&!(q.typeset?.verified&&await typesetMatches(q.typeset,q))))need.push(q);}
    if(need.length){typesetter||=makeTypesetter();
      for(const [i,q] of need.entries()){status(`조판 만드는 중 ${i+1}/${need.length} · ${q.number}번`);sendProgress.step('typeset',`${q.number}번 조판 만드는 중 · ${i+1}/${need.length}`,i/need.length);
        await new Promise(r=>setTimeout(r,0));// 문항 사이 숨 쉴 틈 — 시간 숫자·안내가 문항마다 바뀐다
        try{const t=await typesetter.autoTypeset(q);cacheTypeset(q,t);}catch(e){const swap=await wholeFallback(exam,q,e.message);if(swap){swapped.push(swap.text);try{const t2=await typesetter.autoTypeset(swap.q);cacheTypeset(swap.q,t2);}catch{}continue;}const why=`${q.number}번 문항을 조판하지 못해 시험지를 만들지 않았습니다: ${e.message} — 카드에서 고친 뒤 다시 보내세요.`;typesetFailed={id:q.id,key:typesetFailKey(q),message:why};status(why,true);current=q;openCard(q.id);cardEditor.showHwp?.();return;}}
      await saveQueue;}}
  // 순서를 바꾸면 문항 번호가 바뀌어 저장한 조판과 맞지 않게 된다. 예전에는 만드는 도중 번호 없는 오류로 실패했다(M9). 먼저 모두 확인해 알린다.

  status('시험지를 만드는 중…');sendProgress.step('build',`${exam.items.length}문항을 한 시험지로 묶는 중…`,.3);
  if(exam.whole)postWholeProgress({stage:'build',title:exam.title,done:exam.items.length,total:exam.items.length});
  try{
    // 나형: 문항 순서를 섞어(시험지마다 늘 같은 순서) 묶고 번호를 다시 매긴다. 가·나형 정답 대응표(엑셀)도 함께 내려받는다.
    if(variant){const {shuffledOrder,answerRows}=await import('./exam-review.js');const qs=exam.items.map(id=>data.questions.find(q=>q.id===id));
      const order=shuffledOrder(exam.items,variantSeed(exam));
      // 한 번에 파일 하나만(사파리는 연달아 내려받기를 막거나 허락을 묻는다) — 가·나형 대응은 이원목적분류표·정답표 엑셀의 세 번째 시트.
      const bytes=await forHancom(await buildExamBytes(exam,{order,transient}));const saved=await download(bytes,`${exam.title} (나형).hwpx`,'application/vnd.hancom.hwpx',{open:true});
      status(savedText(saved,'나형 시험지(HWPX)')+' · 가·나형 정답 대응은 「이원목적분류표·정답표(엑셀)」의 세 번째 시트에 있습니다.');return;}
    let bytes;for(let round=0;;round++){try{bytes=await buildExamBytes(exam,{fill:!!print,transient});break;}catch(e){
      const qid=e.questionId||e.examQuestionId,bad=round<exam.items.length&&qid&&data.questions.find(x=>x.id===qid),swap=bad&&await wholeFallback(exam,bad,e.message);if(!swap)throw e;swapped.push(swap.text);
      status(`${swap.text} — 원본 그림으로 바꿔 다시 묶는 중…`);}}
    if(exam.wholeCode&&exam.formId==='form_builtin_csat_science')bytes=await fillCsatFormHead(bytes,exam.wholeCode,window.JSZip);
    const tell=()=>{if(swapped.length)status(`한글로 조판하지 못한 ${swapped.length}문항은 원본 그림으로 넣었습니다: ${swapped.join(', ')} · 원래 변환 문항은 보관함에 있습니다.`,true);};
    if(print){await printExam(bytes,exam.title,print==='A4'?'A4':null);tell();return;}
    if(asFile||!embedded){const saved=await download(await forHancom(bytes),`${exam.title}.hwpx`,'application/vnd.hancom.hwpx',{open:true});status(saved.desktop?savedText(saved,'시험지 HWPX'):asFile?'시험지 HWPX를 내려받았습니다.':'5E 밖에서는 HWPX로 내려받았습니다.');tell();return;}
    sendProgress.step('open','5E_hwp에서 시험지를 여는 중…',.4);
    if(exam.whole)postWholeProgress({stage:'open',title:exam.title,done:exam.items.length,total:exam.items.length});
    examRequest=uid();window.parent.postMessage({channel:'5e-question-sheet',action:'exam-handoff',requestId:examRequest,bytes,title:exam.title,qid:exam.id,wholeCode:exam.wholeCode||''},OWN);tell();
  }catch(e){
    if(exam.whole)postWholeProgress({stage:'error',error:e.message||'시험지를 만들지 못했습니다.'});
    // 학교 양식 단에서 넘친 문항(10-30): 경고로 끝내지 않고 그 문항을 학교 틀로 열어 고치게 한다(저장하면 다음 보내기부터 그 조판을 쓴다).
    const q=e.questionId&&data.questions.find(x=>x.id===e.questionId);
    if(q){mutate(()=>{switchFrame(q,e.frameId);},{render:false});const why=`${e.message} — 학교 틀로 열었습니다. 고친 뒤 다시 보내세요.`;typesetFailed={id:q.id,key:typesetFailKey(q),message:why};status(why,true);current=q;openCard(q.id);cardEditor.showHwp?.();return;}
    status(e.message,true);}
}
// 이원목적분류표·정답표: 엑셀 한 파일 두 시트(10-22).
// 나형 순서는 시험지마다 늘 같게(시험지 id로 씨앗).
const variantSeed=exam=>[...exam.id].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7);
async function downloadBlueprint(exam){try{const {blueprintRows,answerRows,shuffledOrder}=await import('./exam-review.js');const qs=exam.items.map(id=>data.questions.find(q=>q.id===id)).filter(Boolean);
  if(!qs.length){status('시험지에 문항을 넣은 뒤 내려받으세요.',true);return;}
  const X=window.XLSX,book=X.utils.book_new();X.utils.book_append_sheet(book,X.utils.aoa_to_sheet(blueprintRows(qs)),'이원목적분류표');X.utils.book_append_sheet(book,X.utils.aoa_to_sheet(answerRows(qs)),'정답표');
  {const order=shuffledOrder(exam.items,variantSeed(exam)),mark=['①','②','③','④','⑤'];X.utils.book_append_sheet(book,X.utils.aoa_to_sheet([['나형 번호','가형 번호','정답','배점'],...order.map((id,i)=>{const q=qs.find(x=>x.id===id);return [i+1,exam.items.indexOf(id)+1,q.type==='서술형'?'서술형':Number.isInteger(q.answer)?mark[q.answer]:'',Number(q.points)||0];})]),'가나형 대응');}
  const saved=await download(X.write(book,{type:'array',bookType:'xlsx'}),`${exam.title} 이원목적분류표·정답표.xlsx`);status(savedText(saved,'이원목적분류표·정답표(엑셀)'));}catch(e){status(e.message,true);}}
// 인쇄·PDF: 엔진이 그린 쪽(SVG)을 실제 용지 크기로 인쇄 창에 — PDF는 인쇄 창의 「PDF로 저장」.
// fit='A4': B4·A3 시험지를 통째로 A4에 줄여 찍는다(10-24 용지 원칙). 용지 비율이 같아 줄바꿈·그림 위치는 그대로, 크기만 약 82%(B4).
async function printExam(bytes,title,fit=null){typesetter||=makeTypesetter();const drawn=await typesetter.examPagesSvg(bytes),{pages}=drawn;
  const shrink=fit==='A4'&&drawn.widthMm>211,widthMm=shrink?210:drawn.widthMm,heightMm=shrink?297:drawn.heightMm;
  const frame=document.createElement('iframe');frame.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0';frame.setAttribute('aria-hidden','true');document.body.append(frame);
  const doc=frame.contentDocument;doc.open();doc.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${E(title)}</title><style>@page{size:${widthMm.toFixed(1)}mm ${heightMm.toFixed(1)}mm;margin:0}html,body{margin:0}.p{width:${widthMm.toFixed(1)}mm;height:${heightMm.toFixed(1)}mm;page-break-after:always;overflow:hidden}.p svg{display:block;width:100%;height:100%}</style></head><body>${pages.map(svg=>`<div class="p">${svg}</div>`).join('')}</body></html>`);doc.close();
  await new Promise(r=>setTimeout(r,300));frame.contentWindow.focus();frame.contentWindow.print();status(`${pages.length}쪽 인쇄 창을 열었습니다${shrink?` · A4로 ${Math.round(210/drawn.widthMm*100)}% 줄임`:fit==='A4'?' · 이미 A4라 그대로':''} · PDF는 인쇄 창에서 「PDF로 저장」을 고르세요.`);setTimeout(()=>frame.remove(),60000);}
// 문항 카드 편집기.
const docked={home:null,next:null};
const hwpDock={home:null,next:null};
recordPaneListeners($('#card-view'));// 11-05 칸 분리: 카드 편집기가 듣기를 걸기 전에 기록
// 아이디어 판(11-12, idea-board.js): 판 화면 하나를 판 모음·문항 카드 사이에 옮겨 붙인다. 판 고침은 문항 되돌리기와 따로(판 안 ⌘Z).
const ideaBoard=createIdeaBoard({data:()=>data,save:()=>{markDirty(null);remember({validated:true});},status:(m,err)=>status(m,err),aim:f=>cardEditor?.aimField?.(f)});
const cardEditor=createCardEditor($('#card-view'),{
  question:()=>current,
  // 11-15(시안 regap-1115 B): 시험지에서 연 카드는 「저장하고 시험지로」, 그 밖은 「저장하고 닫기」.
  saveBackLabel:x=>{const exam=view.examId&&examById(data,view.examId);return exam&&exam.items.includes(x.id)?'저장하고 시험지로':'저장하고 닫기';},
  saveBack:id=>backToExamQuestion(id),
  data:()=>data,ideaBoard,boardMeta:b=>boardMeta(b),
  ideaSend:(field,payload,board)=>ideaSend(field,payload,board),ideaCreate:qid=>ideaCreate(qid),showIdeas:(id=null)=>show('ideas',{board:id}),
  // 11-13 밤: 아무것도 안 쓴 문항 카드는 닫거나 넘어갈 때 저장하지 않는다(목록에 빈 카드가 쌓이지 않게).
  dropIfBlank:id=>dropIfBlank(id),
  benchEmpty:kind=>{if(view.name!=='card')return;if(kind==='board')show('ideas',{board:null});else{view.examId=null;show('library');}},
  restoreQuestion:snap=>{const i=data.questions.findIndex(x=>x.id===snap.id);if(i<0)return;mutate(()=>{data.questions[i]=snap;if(current?.id===snap.id)current=snap;},{render:false});},
  restoreBoard:(id,snap)=>{const b=data.ideas.find(x=>x.id===id);if(!b)return;Object.assign(b,snap);markDirty(null);remember({validated:true});},
  ideaChanged:st=>{const open=!!st;if(view.ideaOpen!==open){view.ideaOpen=open;renderNav($('.pool-nav'),data,view);}if(view.name==='card'){const ic=st&&data.ideas.find(b=>b.id===st.id),cq=cardEditor.cardOn?.()&&current;$('#crumb-question').textContent=[ic?`아이디어 「${ic.title}」`:'',cq?questionTitle(current):''].filter(Boolean).join(' + ');document.querySelector('.crumb-sep').hidden=!(ic||cq);}},
  context:()=>{const exam=view.examId&&examById(data,view.examId);return exam?{label:exam.title,numbered:true,questions:exam.items.map(id=>data.questions.find(q=>q.id===id)).filter(Boolean)}:{label:'문항 보관함',numbered:false,questions:libraryQuestions(data)};},
  open:id=>openCard(id),
  newQuestion:()=>$('#new').click(),
  reshape:()=>openReshape(),
  status,
  edit:(fn,{key,light}={})=>{if(lockedNotice(current))return false;const ok=mutate(fn,light?{render:false,key}:{});if(ok&&light)renderNav($('.pool-nav'),data,view);return ok;},
  slot:(act,q,id,opt={})=>{
    if(lockedNotice(q))return false;
    if(act==='pick')return pickFigure(q,id);
    // 11-14 시안 review-1114b 1번: 칸 아래 작은 판에서 행·열·머리 행을 정해 바로 표 칸으로(옛 「자료 넣기」 창 없이).
    if(act==='make-table'){const rows=opt.rows|0,cols=opt.cols|0,head=opt.head?1:0;
      return mutate(()=>{if(rows<1||rows>20||cols<1||cols>12)throw Error('행은 1~20, 열은 1~12로 정하세요.');let b=q.blocks.find(x=>x.id===id);if(b&&b.kind!=='table'){applyPartChange(q,id,'kind',KINDS.table);b=q.blocks.find(x=>x.id===id);}if(!b||b.kind!=='table')throw Error('표 칸으로 바꾸지 못했습니다.');b.table=resizeTable(b.table,rows,cols,head);})&&(status(`${q.blocks.find(x=>x.id===id)?.label||'자료'}를 ${rows}행 × ${cols}열 표로 만들었습니다 · 연필(표 편집)로 내용을 채우세요 · ⌘Z로 되돌림`),true);}
    if(act==='table')return openSlots(q,id);
    // 11-15(사용자: 작은 한글 창으로 표 편집기): 카드 표 칸의 연필·누르기·표 만들기 → 표 편집 창.
    if(act==='table-window')return openTableEditor(q,id);
    // 11-15(시안 material-1115): 빈 자료 칸 → 자료 상자(글 상자) / 그래프(빈 좌표 평면으로 그래프 편집 창, 결과는 figure-ready로 이 칸에).
    if(act==='to-box'){const name=q.blocks.find(x=>x.id===id)?.label||'자료';const ok=mutate(()=>{const b=q.blocks.find(x=>x.id===id);if(!b)throw Error('자료 칸을 찾지 못했습니다.');b.kind='text';b.box=true;b.text='';delete b.figure;delete b.table;delete b.size;b.layout='세로';});
      if(ok){status(`${name} 자료 상자를 만들었습니다 · 칸 안에 바로 쓰세요`);requestAnimationFrame(()=>document.querySelector(`textarea[data-cvblock="${id}"]`)?.focus());}return ok;}
    if(act==='new-graph'){if(!embedded){status('그래프 만들기는 5E 안에서 연 문항 창에서 쓸 수 있습니다.',true);return false;}const b=q.blocks.find(x=>x.id===id);
      window.parent.postMessage({channel:'5e-question-sheet',action:'new-graph',qid:q.id,key:'block:'+id,label:b?.label||'그래프'},OWN);status('빈 좌표 평면으로 그래프 창을 엽니다 · 「적용」하면 이 칸에 들어갑니다');return true;}
    if(act==='to-table'){if(mutate(()=>applyPartChange(q,id,'kind',KINDS.table)))openSlots(q,id);return;}
    // 1.7.1(사용자 결정): 고른 자료 칸에서 Delete·⌫ = 그 칸의 그림만 비움. 칸·이름·크기는 남고 ⌘Z 한 번으로 되돌린다. 칸째 지우기는 휴지통 단추(remove).
    if(act==='clear-figure'){const b=q.blocks.find(x=>x.id===id),name=b?.label||'자료';if(!b?.figure?.data){status(`${name} 칸은 이미 비어 있습니다 · 칸째 지우려면 휴지통 단추를 누르세요`);return false;}
      const ok=mutate(()=>{const cur=q.blocks.find(x=>x.id===id);if(!cur)throw Error('자료 칸을 찾지 못했습니다.');cur.figure=null;});if(ok)status(`${name} 칸의 그림을 비웠습니다 · ⌘Z로 되돌리기 · 칸째 지우려면 휴지통 단추`);return ok;}
    // 11-14(지적 1): 칸을 지우면 남은 칸 이름을 (가)(나)(다) 차례로 다시 매긴다(⌘Z 한 번으로 되돌림). 글 속 이름은 그대로.
    if(act==='remove'){let r={changes:[],texts:0};if(mutate(()=>{q.blocks=q.blocks.filter(b=>b.id!==id);q.references=q.references.filter(r=>r.target!==id);r=relabelMaterials(q);})&&r.changes.length)setTimeout(()=>status(`자료 이름을 ${r.changes.map(c=>`${c.from}→${c.to}`).join(' · ')}로 다시 매겼습니다 · ⌘Z로 되돌리기`),900);return;}
    if(act==='add-figure'||act==='add-table'){const kind=act==='add-figure'?'figure':'table',side=q.blocks.find(b=>b.kind==='group'&&b.layout==='나란히'&&q.blocks.some(c=>c.parent===b.id&&(c.kind==='figure'||c.kind==='table'))),parent=side?.id||null;let made=null;
      if(mutate(()=>{made=block(kind,parent,nextMaterialLabel(q,parent,kind));q.blocks.push(made);})&&kind==='table')openSlots(q,made.id);return;}
    return slotAction(act,q,id);// 편집·파일·AI 변환(11-14)
  },
  sheet:()=>show('desk'),
  choiceTable:()=>{sheetView='tables';show('desk');renderSheetView();},
  typeset:()=>{cardEditor.showHwp?.();},
  libraryPicks:()=>libraryPicks,
  convertPast:item=>pastQueued(item.id)?unqueuePast(item.id):queuePast(item),convertMany:items=>queuePast(items),prefetchPast:item=>void import('./preconverted.js').then(m=>m.prefetchPreconverted(item)),markQueued:root=>markQueued(root),pastBusy:()=>pastBusy,layoutWarn:id=>layoutWarn.get(id)||'',
  pickLibrary:kind=>{if(!embedded){status('5E 안에서 열어야 5E 라이브러리를 쓸 수 있습니다.',true);return;}window.parent.postMessage({channel:'5e-question-sheet',action:'library-pick',requestId:uid(),qid:current?.id,kind},OWN);status('5E 라이브러리에서 고르세요 · 다 고르면 자동으로 돌아옵니다.');},
  libraryAction:(act,i)=>{const p=libraryPicks[i],q=current;if(!p||!q)return;const where=[p.source?.documentTitle||p.name,p.source?.pageNumber?p.source.pageNumber+'쪽':''].filter(Boolean).join(' ');
    if(act==='link'){mutate(()=>{q.references.push({target:'question',label:('5E 라이브러리 · '+where).slice(0,300),quote:(p.source?.title&&p.source.title!==p.source.documentTitle?p.source.title:'').slice(0,2000)});},{render:false});cardEditor.render();status(`${where}을(를) 이 문항의 근거로 연결했습니다.`);return;}
    let slot=q.blocks.find(b=>b.kind==='figure'&&!b.figure);mutate(()=>{if(!slot){slot=block('figure',null,'그림');q.blocks.push(slot);}slot.figure={name:(where||'라이브러리 그림').slice(0,200)+'.png',data:p.data};});status(`${slot?.label||'그림 칸'}에 넣었습니다 · 출처: ${where}`);},
  hwpDock:container=>dockHwp(container),hwpOpen:()=>void openTypeset(),hwpCurrent:()=>!!(typesetter&&current&&typesetter.matches(current)),hwpClose:()=>{if(!$('#preview-dialog').hidden)void requestTypeset(null);},
  dock:(tab,container)=>{const node=$('#sources');if(!docked.home){docked.home=node.parentElement;docked.next=node.nextSibling;}
    if(tab&&container){container.append(node);node.hidden=false;node.classList.add('docked');sourceTarget='question';sourceTab=tab;renderSources();}
    else if(node.classList.contains('docked')){node.classList.remove('docked');node.hidden=true;docked.home.insertBefore(node,docked.next);}},
  ai:(q,req)=>void askAi(q,req),
  columnPreview:q=>columnPreview(q),find:id=>data.questions.find(x=>x.id===id)||null,
  pageSheets:async(q,options)=>{await new Promise(r=>{if(!whenSheetShown(r))r();});if(options?.alive&&!options.alive())throw Object.assign(new Error('cancelled'),{cancelled:true});typesetter||=makeTypesetter();const exam=examOf(data,q.id);return {title:exam?exam.title:'문항 보관함 · 이 문항만',...await typesetter.pageSheets(data,exam,q.id,options)};},
  pagePlan:async q=>{const exam=examOf(data,q.id);if(!exam)return {title:'문항 보관함 · 이 문항만',pages:[{columns:[[q.id],[]]}]};const {examPlan}=await import('./exam-layout.js');const {pages}=examPlan(data,exam);return {title:exam.title,pages:pages.length?pages:[{columns:[[q.id],[]]}]};},
  cancelAi:q=>cancelAi(q),aiPending:q=>aiPending(q),login:q=>window.parent.postMessage({channel:'5e-question-sheet',action:'login',...(q?{qid:q.id,resume:true}:{})},OWN),figure:(q,spec)=>createFigure(q,spec),remakeFigure:(q,id,req)=>remakeFigure(q,id,req),editGraph:(q,id)=>editGraphFigure(q,id),figurePending:q=>figurePending(q),proposal:(q,id,action)=>decideProposal(q,id,action),revert:(q,rev)=>revertAuthoring(q,rev),
  applySuggestion:(q,sg)=>{const map={발문:'ask',지문:'passage',보기:'bogi',선지:'choices',해설:'explanation'};const key=map[sg.field]||sg.key;if(!key){status('이 제안은 직접 칸에 옮겨 주세요.',true);return;}mutate(()=>{if(sg.line!==undefined&&key==='bogi'){const b=q.blocks.find(x=>x.kind==='bogi');if(b?.lines[sg.line])b.lines[sg.line].text=sg.text;else writeField(q,'bogi',[fieldValue(q,'bogi'),sg.text].filter(Boolean).join('\n'));}else writeField(q,key,sg.text);});status(`AI 제안을 ${sg.field}에 넣었습니다.`);},
});
// ── 아이디어 판 ──
const IDEA_FIELD={passage:'지문',ask:'발문',bogi:'보기',figure:'자료',table:'자료(표)',ref:'근거'};
function linkBoard(boardId,qid){const b=data.ideas.find(x=>x.id===boardId);if(b&&qid&&!b.questionIds.includes(qid))b.questionIds.push(qid);}
// 판에서 고른 글·그림을 지금 문항 카드로: 지문·발문은 끝에 한 줄 덧붙이고, 보기는 빈 줄을 채우거나 한 줄 더, 그림은 빈 자료 칸(없으면 새 칸), 근거는 「근거」 표에.
function ideaSend(field,payload,board){const q=current;if(!q)return false;const text=String(payload.text||'').trim();
  const ok=mutate(()=>{
    if(field==='passage'||field==='ask'){const old=fieldValue(q,field);writeField(q,field,[old,text].filter(v=>String(v||'').trim()).join('\n'));}
    else if(field==='bogi'){const b=q.blocks.find(x=>x.kind==='bogi');if(!b)writeField(q,'bogi',text);else{const empty=b.lines.find(l=>!l.text.trim());if(empty)empty.text=text;else{if(b.lines.length>=30)throw Error('보기는 30줄까지 넣을 수 있습니다.');const L=['ㄱ','ㄴ','ㄷ','ㄹ','ㅁ','ㅂ','ㅅ','ㅇ','ㅈ','ㅊ'];b.lines.push({id:crypto.randomUUID(),label:L[b.lines.length]||String(b.lines.length+1),text});}}}
    else if(field==='figure'){if(!payload.figure?.data)throw Error('보낼 그림이 없습니다.');let slot=q.blocks.find(b=>b.kind==='figure'&&!b.figure);if(!slot){slot=block('figure',null,nextMaterialLabel(q,null,'figure'));q.blocks.push(slot);}slot.figure={name:payload.figure.name.slice(0,200),data:payload.figure.data};}
    else if(field==='table'){const cells=payload.table||[];if(!cells.length)throw Error('보낼 표가 없습니다.');const rows=Math.min(30,cells.length),cols=Math.min(12,Math.max(...cells.map(r=>r.length)));
      const b=block('table',null,nextMaterialLabel(q,null,'table'));b.table=resizeTable(b.table,rows,cols,Math.min(1,rows));for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)b.table.cells[r][c]={value:String(cells[r]?.[c]??'')};q.blocks.push(b);}
    else if(field==='ref'){q.references.push({target:'question',label:('아이디어 · '+board.title).slice(0,300),quote:text.slice(0,2000)});}
    else throw Error('보낼 자리를 모릅니다.');
  });
  if(ok)status(`문항 카드 「${IDEA_FIELD[field]}」에 넣었습니다 · ⌘Z로 되돌리기`);return ok;}
function ideaCreate(qid){let id=null;const q=qid&&data.questions.find(x=>x.id===qid);
  mutate(()=>{const b=newBoard(q?`${questionTitle(q)} 아이디어`:nextBoardTitle(data));if(qid)b.questionIds.push(qid);data.ideas.push(b);id=b.id;},{render:false});return id;}
// ── 휴지통(11-12): 문항·시험지 각각. 14일 뒤 자동으로 비워짐(exams.js normalizeExams). ──
const daysLeft=at=>Math.max(0,Math.ceil((Date.parse(at)+TRASH_DAYS*864e5-Date.now())/864e5));
function renderTrash(){const root=$('#trash-view'),k=view.kind==='e'?'e':'q',list=k==='q'?data.trash.questions:data.trash.exams;
  const when=at=>{const d=new Date(at);return `${d.getMonth()+1}-${String(d.getDate()).padStart(2,'0')}`;};
  root.innerHTML=`<div class="tv-box"><div class="lv-head"><h1>${k==='q'?'문항':'시험지'} 휴지통</h1><p>${list.length}개 · 지운 날부터 ${TRASH_DAYS}일 뒤 자동으로 지워집니다</p>${list.length?'<button type="button" class="tv-empty-btn" data-tv="empty">휴지통 비우기</button>':''}</div>
    ${list.length?`<div class="tv-rows"><div class="tv-r tv-hd"><span>이름</span><span>지운 날</span><span>남은 날</span><span></span></div>${list.map((t,i)=>{const nm=k==='q'?questionTitle(t.q):t.e.title,sub=k==='q'?questionSubtitle(t.q):`${t.e.items.length}문항`;
      return `<div class="tv-r"><span class="tv-n"><b>${E(nm)}</b><small>${E(sub)}</small></span><span>${when(t.at)}</span><span>${daysLeft(t.at)}일</span><span class="tv-acts"><button type="button" data-tv="restore" data-i="${i}">되살리기</button><button type="button" class="danger" data-tv="purge" data-i="${i}">영구 삭제</button></span></div>`;}).join('')}</div>`
      :`<p class="lv-emptyline">휴지통이 비어 있습니다.</p>`}</div>`;}
$('#trash-view').addEventListener('click',async e=>{const b=e.target.closest('[data-tv]');if(!b)return;const k=view.kind==='e'?'exams':'questions',i=Number(b.dataset.i),t=data.trash[k][i];
  if(b.dataset.tv==='restore'&&t){if(k==='questions'){if(data.questions.length>=QUESTION_LIMIT){status(`문항은 ${QUESTION_LIMIT}개까지 둘 수 있습니다.`,true);return;}
      let back=null;if(mutate(()=>{back=restoreQuestion(data,i);}))status(`「${questionTitle(back.q)}」을(를) 되살렸습니다.`);}
    else if(mutate(()=>restoreExam(data,i)))status(`「${t.e.title}」 시험지를 되살렸습니다.`);return;}
  if(b.dataset.tv==='purge'&&t){if(!await ask('영구 삭제라 되살릴 수 없습니다.',{title:`「${k==='questions'?questionTitle(t.q):t.e.title}」을(를) 영구 삭제할까요?`,ok:'영구 삭제',tone:'danger',icon:'trash'}))return;mutate(()=>{data.trash[k].splice(i,1);});status('영구 삭제했습니다.');return;}
  if(b.dataset.tv==='empty'){if(!await ask('영구 삭제라 되살릴 수 없습니다.',{title:`휴지통의 ${data.trash[k].length}개를 모두 지울까요?`,ok:'모두 지우기',tone:'danger',icon:'trash'}))return;mutate(()=>{data.trash[k]=[];});status('휴지통을 비웠습니다.');}});
// 판 열기(11-12): 작업 칸에 판을 올린다. 문항 카드가 열려 있으면 그 옆에(판 2 : 카드 1), 아니면 판만.
function openBoardOnBench(id){void cardEditor.confirmBoardSwitch(id).then(ok=>{if(!ok)return;cardEditor.openBoard(id);show('card');});}
var ideaQuery='',ideaPop=null,ideaListMode=cardStore.get('ideaList','grid');
const CARD_ICO='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>';
function renderIdeasView(){const root=$('#ideas-view');if(ideaBoard.el.closest('#ideas-view'))ideaBoard.el.remove();
  if(!root.querySelector('.iv-box'))root.innerHTML='<div class="iv-box"></div>';
  renderIdeasList(root.querySelector('.iv-box'),data,{query:ideaQuery,mode:ideaListMode,benchCard:cardEditor.benchBusy?.()&&current?questionTitle(current):''});}
function closeIdeaPop(){ideaPop?.remove();ideaPop=null;}
function popAt(anchor,html){closeIdeaPop();const m=document.createElement('div');m.className='cv-idea-menu';m.setAttribute('role','menu');m.innerHTML=html;document.body.append(m);ideaPop=m;
  const r=anchor.getBoundingClientRect();m.style.left=Math.max(8,Math.min(r.left,innerWidth-298))+'px';m.style.top=Math.max(8,Math.min(r.bottom+6,innerHeight-m.offsetHeight-8))+'px';return m;}
document.addEventListener('pointerdown',e=>{if(ideaPop&&!e.target.closest?.('.cv-idea-menu'))closeIdeaPop();},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&ideaPop){e.preventDefault();closeIdeaPop();}});
$('#ideas-view').addEventListener('input',e=>{if(!e.target.matches('[data-iv-search]'))return;ideaQuery=e.target.value;const pos=e.target.selectionStart;renderIdeasView();const n=$('#ideas-view [data-iv-search]');n.focus();try{n.setSelectionRange(pos,pos);}catch{}});
$('#ideas-view').addEventListener('click',e=>{
  if(e.target.closest('[data-iv-new]')){const id=ideaCreate(null);if(id)openBoardOnBench(id);return;}
  const m=e.target.closest('[data-iv-mode]');if(m){ideaListMode=m.dataset.ivMode;cardStore.set('ideaList',ideaListMode);renderIdeasView();return;}
  const c=e.target.closest('[data-iv-open]');if(c){$('#ideas-view').querySelectorAll('.hit').forEach(n=>n.classList.remove('hit'));c.classList.add('hit');}});
$('#ideas-view').addEventListener('dblclick',e=>{const c=e.target.closest('[data-iv-open]');if(c)openBoardOnBench(c.dataset.ivOpen);});
$('#ideas-view').addEventListener('keydown',e=>{const c=e.target.closest?.('[data-iv-open]');if(c&&e.key==='Enter')openBoardOnBench(c.dataset.ivOpen);});
$('#ideas-view').addEventListener('contextmenu',e=>{const c=e.target.closest('[data-iv-open]');if(!c)return;e.preventDefault();const b=data.ideas.find(x=>x.id===c.dataset.ivOpen);if(!b)return;
  const m=popAt({getBoundingClientRect:()=>({left:e.clientX,right:e.clientX,top:e.clientY,bottom:e.clientY-6})},`<div class="sec"><button type="button" class="row" data-a="open">열기<small>두 번 누르기</small></button><button type="button" class="row" data-a="rename">이름 바꾸기</button></div><div class="sec"><button type="button" class="row" data-a="del" style="color:#f08a80">판 지우기</button></div>`);
  m.addEventListener('click',async ev=>{const a=ev.target.closest('[data-a]')?.dataset.a;if(!a)return;closeIdeaPop();
    if(a==='open')openBoardOnBench(b.id);
    if(a==='rename'){const n=c.querySelector('[data-iv-name]');n.contentEditable='true';n.focus();const r=document.createRange();r.selectNodeContents(n);getSelection().removeAllRanges();getSelection().addRange(r);
      const done=ok=>{n.onblur=null;n.removeAttribute('contenteditable');const t=n.textContent.trim().slice(0,80);if(ok&&t&&t!==b.title)mutate(()=>{b.title=t;b.updatedAt=new Date().toISOString();});else renderIdeasView();};
      n.onkeydown=k=>{if(k.key==='Enter'){k.preventDefault();done(true);}if(k.key==='Escape'){k.preventDefault();done(false);}};n.onblur=()=>done(true);}
    if(a==='del'&&await ask('판 안의 메모·그림도 함께 지워집니다. 문항 카드는 그대로 남고, ⌘Z로 되돌릴 수 있습니다.',{title:`「${b.title}」 판을 지울까요?`,ok:'지우기',icon:'trash'})){mutate(()=>{data.ideas=data.ideas.filter(x=>x.id!==b.id);});status(`「${b.title}」 판을 지웠습니다 · ⌘Z로 되돌리기`);}});});
// 11-05 칸 분리: 참고 자료·문항 카드·조건 창을 별도 창으로 떼어 쓴다(pane-detach.js).
window.fiveEPaneDetach=initPaneDetach($('#card-view'),{render:()=>cardEditor.render(),refreshLibrary:()=>cardEditor.refreshLibrary()});
// ── 출제 대화(대화형 출제·검토) ──
// 문항이 곧 화면의 문항이다. 요청에는 문항 ID·기준 버전·내용 해시·요청 ID를 묶고, 응답은 바로 쓰지 않는다:
// 변경안은 교사가 「적용」할 때까지 보관하고, 기다리는 동안 문항이 바뀌었으면 '지난 변경안'으로 남긴다.
// 한글 조판 창(5E_hwp)을 문항 카드 가운데 칸에 붙인다. 엑셀식 화면(5E_cell)을 거치지 않는다.
function dockHwp(container){const node=$('#preview-dialog');if(!hwpDock.home){hwpDock.home=node.parentElement;hwpDock.next=node.nextSibling;}
  if(container){if(node.parentElement!==container)container.append(node);node.classList.add('docked');}
  else if(node.classList.contains('docked')){node.classList.remove('docked');hwpDock.home.insertBefore(node,hwpDock.next);}}
let libraryPicks=[];// 5E 라이브러리에서 가져온 자료(이번 창에서만)
const authorRequests=new Map(),seenAuthor=new Set(),cancelledAuthor=new Set();
let authoringTimer=0,authoringChain=Promise.resolve();
const nowIso=()=>new Date().toISOString();
function queueAuthoringSync(){clearTimeout(authoringTimer);authoringTimer=setTimeout(()=>{for(const q of data.questions)if(q.authoring)void syncAuthoring(q.id,{by:'teacher'});},600);}
// 버전 기록은 비동기(해시)라 사본에서 계산한 뒤 출제 기록 칸만 옮긴다. 되돌리기 단계는 만들지 않는다.
function syncAuthoring(qid,opts={}){
  authoringChain=authoringChain.then(async()=>{
    const live=data.questions.find(x=>x.id===qid);if(!live)return null;
    const copy=clone(live);ensureAuthoring(copy);const r=await syncRevision(copy,opts);
    const now=data.questions.find(x=>x.id===qid);if(!now)return r;
    const a=ensureAuthoring(now),c=copy.authoring;
    if(a.contentHash===c.contentHash&&a.revision===c.revision)return r;
    Object.assign(a,{revision:c.revision,contentHash:c.contentHash,hashes:c.hashes,stale:c.stale,history:c.history,bank:c.bank,sessionId:c.sessionId});a.review.axes=c.review.axes;
    for(const p of a.proposals)if(p.state==='current'&&p.baseRevision!==a.revision)p.state='stale';
    try{validate(data);remember({validated:true});}catch(e){status(e.message,true);}
    if(view.name==='card'&&current?.id===qid)cardEditor.refreshAi?.();
    return r;
  }).catch(e=>{status('출제 기록: '+e.message,true);});
  return authoringChain;
}
// 지난 AI 답 이후 교사가 직접 고친 칸(다음 대화의 기준).
function teacherEditsSince(q){const h=q.authoring?.history||[],lastAi=[...h].reverse().find(x=>x.by==='ai');return h.filter(x=>x.by==='teacher'&&(!lastAi||x.revision>lastAi.revision)).map(x=>`버전 ${x.revision}: ${x.summary}`).slice(-8);}
function authoringSummary(q){const a=q.authoring;return {revision:a.revision,target:a.target,requirements:a.requirements,issues:a.issues.filter(i=>i.status==='open').map(i=>i.text).slice(-12),
  stale:a.stale.map(s=>`${labelOf(q,s.target)}: ${s.reason}`),axes:Object.fromEntries(Object.entries(a.review.axes).map(([k,v])=>[AXIS_LABEL[k],v.status])),
  recentHistory:a.history.slice(-5).map(h=>`버전 ${h.revision} (${({ai:'AI 변경안',teacher:'직접 수정',revert:'되돌리기',import:'시작'})[h.by]}): ${h.summary}`)};}
async function askAi(q,{kind,text,resume=false}){
  const qid=q.id;if(view.name==='card')cardEditor.showAi?.();
  // resume: 연결 뒤 같은 요청을 다시 보낼 때는 내 말풍선을 또 쌓지 않는다.
  mutate(()=>{ensureAuthoring(q);if(!resume)(q.reviews ||= []).push({role:'me',text,at:nowIso(),kind});if(q.reviews.length>200)q.reviews.splice(0,q.reviews.length-200);},{render:false});
  if(view.name==='card')cardEditor.refreshAi?.();
  if(!embedded){mutate(()=>{q.reviews.push({role:'ai',text:'5E 안에서 열어야 AI 출제 대화를 쓸 수 있습니다.',at:nowIso(),error:true});},{render:false});cardEditor.refreshAi?.();return;}
  await syncAuthoring(qid,{by:'teacher'});
  const live=data.questions.find(x=>x.id===qid);if(!live)return;
  const req=makeRequest(live,kind),{typeset,reviews,authoring,...question}=clone(live);req.contentHash=(await reviewVersion(live)).version;authorRequests.set(req.requestId,req);
  const packet={format:'exampool-authoring-request-v1',kind,text,question,previewHtml:await previewHtml(live).catch(()=>''),authoring:authoringSummary(live),teacherEdits:teacherEditsSince(live),
    conversation:(live.reviews||[]).slice(-13,-1).map(({role,text})=>({role,text})),contentHash:req.contentHash,
    figureCount:live.blocks.filter(b=>b.kind==='figure'&&b.figure?.data).length+live.choices.filter(c=>c.figure?.data).length,figures:[...live.blocks.filter(b=>b.kind==='figure'&&b.figure?.data&&b.figure.data.length<6e6).map(b=>({blockId:b.id,label:b.label||'그림',data:b.figure.data})),...live.choices.map((c,i)=>c.figure?.data&&c.figure.data.length<6e6?{choiceId:c.id,label:'선지 '+'①②③④⑤'[i],data:c.figure.data}:null).filter(Boolean)]};// 그림 선지도 첨부한다(M23)
  if(view.name==='card')cardEditor.refreshAi?.();
  window.parent.postMessage({channel:'5e-question-sheet',action:'author',requestId:req.requestId,qid,packet},OWN);
}
function cancelAi(q){for(const [id,req] of authorRequests)if(req.qid===q.id){cancelledAuthor.add(id);window.parent.postMessage({channel:'5e-question-sheet',action:'author-cancel',cancelId:id},OWN);}cardEditor.refreshAi?.();}
const aiPending=q=>{const r=[...authorRequests.values()].find(r=>r.qid===q.id&&!cancelledAuthor.has(r.requestId));if(!r)return null;const p=r.progress||{};return {since:r.at,text:p.stage==='reconnect'?`AI에 다시 연결하는 중${p.attempt&&p.total?` ${p.attempt}/${p.total}`:''}…`:p.stage==='evidence'?`근거 DB에서 ${p.count}건 찾는 중…`:p.stage==='rewrite'?'찾은 근거로 답을 다시 쓰는 중…':p.round>1?'형식을 고쳐 다시 받는 중…':'AI가 답을 쓰는 중…'};};
async function receiveAuthor(m){
  const req=authorRequests.get(m.requestId);if(!req)return;authorRequests.delete(m.requestId);
  const found=data.questions.find(x=>x.id===req.qid),currentHash=found&&req.contentHash?(await reviewVersion(found)).version:null;
  const q=data.questions.find(x=>x.id===req.qid),verdict=classifyResponse(q,req,{seen:seenAuthor,cancelled:cancelledAuthor,currentHash});seenAuthor.add(req.requestId);
  if(verdict==='duplicate')return;
  if(verdict==='gone'){status('AI 답이 왔지만 그 문항이 없어 반영하지 않았습니다.',true);return;}
  if(verdict==='cancelled'){mutate(()=>{q.reviews.push({role:'ai',text:'요청을 취소했습니다. 늦게 온 답은 반영하지 않았습니다.',at:nowIso(),requestId:req.requestId,error:true});},{render:false});cardEditor.refreshAi?.();return;}
  // 11-22(결함 10·11): 설치·로그인이 없어 못 한 요청은 짧은 안내 + 「연결 화면 열기」(need). 연결 화면은 본창이 이미 띄웠고, 연결되면 같은 요청을 다시 보낸다.
  // 오류는 이 말풍선에만 둔다(아래 상태 줄·오른쪽 아래 알림에 같은 글을 또 띄우면 AI 입력 칸을 덮었다).
  if(m.error){const need=['install','login'].includes(m.need)?m.need:'',what=req.kind==='review'?'검토':'요청';
    const text=need==='install'?`이 컴퓨터에 Codex 프로그램이 없어 ${what}를 시작하지 못했습니다. 연결 화면에서 설치한 뒤 「다시 찾기」를 누르면 이어서 ${what}합니다.`:need==='login'?`GPT 로그인이 필요합니다. 연결 화면에서 로그인하면 이어서 ${what}합니다.`:m.error;
    mutate(()=>{q.reviews.push({role:'ai',text,at:nowIso(),requestId:req.requestId,error:true,...(need?{need}:{})});},{render:false});cardEditor.refreshAi?.();return;}
  const {response,evidence=[],searches=[],meta={}}=m.result||{};
  if(!response){mutate(()=>{q.reviews.push({role:'ai',text:'AI 답을 읽지 못했습니다.',at:nowIso(),error:true});},{render:false});cardEditor.refreshAi?.();return;}
  const evidenceMap=new Map(evidence.map(e=>[e.ref,{kind:{curriculum:'curriculum',past:'past',claim:'paper',textbook:'textbook'}[e.kind]||'other',title:String(e.title||'').slice(0,600),ref:e.ref,quote:String(e.quote||'').slice(0,6000),page:Number.isInteger(e.page)&&e.page>0?e.page:null,sha256:/^[a-f0-9]{64}$/.test(e.sha256||'')?e.sha256:null,bbox:Array.isArray(e.bbox)&&e.bbox.length===4&&e.bbox.every(Number.isFinite)?e.bbox:null}]));
  const reflected=mutate(()=>{
    const stale=verdict==='stale',msg={role:'ai',text:String(response.reply||'').slice(0,20000),at:nowIso(),requestId:req.requestId,kind:req.kind,
      questions:(response.questions||[]).map(String).slice(0,3),figures:(response.figures||[]).slice(0,6).map(f=>({kind:f.kind,slot:String(f.slot||'new').slice(0,80),description:String(f.description).slice(0,3000),mustNot:(f.mustNot||[]).map(String).slice(0,6)})),
      items:(response.review?.items||[]).slice(0,30).map(it=>({field:String(it.target||''),text:[it.problem,it.fix&&`→ ${it.fix}`].filter(Boolean).join(' ').slice(0,2000),severity:it.severity})),
      searches:searches.slice(0,6),meta:{model:meta.model,ms:meta.ms,attempts:meta.attempts?.length||0,live:!!meta.live,guidelines:meta.guidelines},stale};
    // 요구사항·출제 대상·쟁점은 대화 기록이라 바로 남긴다. 검토 축·다시 푼 결과·근거는 '그 내용'에 묶는다:
    // 변경안이 있으면 변경안에 붙여 두었다가 적용할 때 새 버전에 기록하고, 없으면 지금 버전에 기록한다.
    const changes=proposalChanges(q,response.proposal),reviewPack={review:response.review||null,solve:response.solve||null,evidenceUsed:response.evidenceUsed||[],evidence:[...evidenceMap.entries()]};
    recordConversation(q,response);
    const structure=previewStructure(q,response);msg.notes=[...structure.problems,...structure.notes].map(p=>(changes.length?'변경안 기준: ':'')+p.text).slice(0,8);
    if(stale)msg.notes.unshift('기다리는 동안 문항 내용이 바뀌어(직접 수정 등), 이 답은 요청할 때의 내용 기준입니다. 검토 상태에는 반영하지 않았고 변경안은 확인 후 적용할 수 있습니다.');
    else if(!changes.length){const before=ensureAuthoring(q).evidence.length;recordReview(q,response,{evidence:evidenceMap,figuresSeen:meta.figuresSeen===true&&verdict==='current'});msg.evidence=q.authoring.evidence.slice(before).slice(-12).map(b=>({target:labelOf(q,b.target),judgement:b.judgement,title:b.source?.title||'',claim:b.claim}));}
    else msg.evidence=(response.evidenceUsed||[]).slice(0,12).map(e=>({target:String(e.target||''),judgement:evidenceMap.has(String(e.ref))?e.judgement:'missing',title:evidenceMap.get(String(e.ref))?.title||'',claim:String(e.claim||'')}));
    // 11-25 밤샘(시나리오 E1): AI 검토(review.axes)는 「지금 판」 기준이다(prompt.js RESPONSE_SPEC). 예전엔 변경안이 있으면 이 검토를 변경안에 붙였다가
    // 적용할 때 「다음 판」의 검토로 기록해, 고친 문항이 「정답·조건 · 문제 있음」으로 남았다. 지금 판의 축은 지금 판에 기록하고,
    // 변경안에는 변경안 기준 풀이(solve)·근거만 붙인다(적용 뒤 축은 「다시 검토」로 남아 교사가 다시 검토를 부른다).
    if(changes.length&&!stale&&response.review?.axes)recordReview(q,{review:{axes:response.review.axes}},{evidence:new Map(),figuresSeen:meta.figuresSeen===true&&verdict==='current'});
    if(changes.length){const p=storeProposal(q,req,{summary:response.proposal.summary||'AI 변경안',changes,review:reviewPack},stale?'stale':'current');msg.proposalId=p.id;}
    (q.reviews ||= []).push(msg);if(q.reviews.length>200)q.reviews.splice(0,q.reviews.length-200);
    if(req.kind==='review'&&(q.workflow||'draft')==='draft')q.workflow='review';
  },{render:false});
  // 반영 중 예외가 나면 mutate가 통째로 되돌려 답이 흔적 없이 사라졌다(M24). 답 글만이라도 대화에 남기고 이유를 알린다.
  // 되돌리기로 문항 객체가 바뀌었을 수 있어 다시 찾는다.
  if(!reflected)mutate(()=>{const live=data.questions.find(x=>x.id===req.qid);if(!live)return;(live.reviews ||= []).push({role:'ai',text:String(response.reply||'').slice(0,20000)||'AI 답을 반영하지 못했습니다.',at:nowIso(),requestId:req.requestId,kind:req.kind,error:true,
    notes:['답의 일부 형식이 맞지 않아 변경안·검토 결과는 반영하지 못했습니다. 같은 요청을 한 번 더 보내 주세요.']});},{render:false});
  cardEditor.refreshAi?.();
}
// ── 그림·그래프: AI가 쓴 제작 명세로 기존 엔진을 불러 문항의 그림 칸에 넣는다 ──
// 그래프는 편집 가능한 그래프 객체(수식·데이터·축)를 출제 기록에 함께 둔다. 그림은 비트맵이다(벡터라고 하지 않는다).
const figureRequests=new Map();
function figureSlot(q,spec){
  const figs=q.blocks.filter(b=>b.kind==='figure');
  // 이름만 같은 칸은 비어 있을 때만 쓴다. 예전에는 이름이 같은 첫 칸(교사 그림이 든 칸)을 덮어썼다(M27).
  return figs.find(b=>b.id===spec.slot)||figs.find(b=>b.label===spec.slot&&!b.figure?.data)||figs.find(b=>!b.figure?.data)||null;
}
function createFigure(q,spec,{prior=null,blockId=null}={}){
  if(!embedded){status('5E 안에서 열어야 그림·그래프를 만들 수 있습니다.',true);return;}
  if([...figureRequests.values()].some(r=>r.qid===q.id)){status('이 문항의 그림·그래프를 만드는 중입니다.',true);return;}
  let slot=blockId?q.blocks.find(b=>b.id===blockId):figureSlot(q,spec);
  if(!slot){mutate(()=>{slot=block('figure',null,spec.kind==='graph'?'그래프':'그림');q.blocks.push(slot);});if(!slot)return;}
  const requestId=uid();figureRequests.set(requestId,{qid:q.id,blockId:slot.id,kind:spec.kind,description:spec.description,mustNot:spec.mustNot||[],at:nowIso(),before:slot.figure?.data||null});
  status(`${spec.kind==='graph'?'그래프를':'그림을'} 만드는 중입니다(${slot.label||'그림 칸'})…`);cardEditor.refreshAi?.();
  window.parent.postMessage({channel:'5e-question-sheet',action:'figure-create',requestId,qid:q.id,kind:spec.kind,description:spec.description,mustNot:spec.mustNot||[],prior},OWN);
}
function figureLink(q,blockId){return q.authoring?.figures.find(f=>f.blockId===blockId)||null;}
function remakeFigure(q,blockId,request){const link=figureLink(q,blockId);if(!link)return;const b=q.blocks.find(x=>x.id===blockId);
  createFigure(q,{kind:link.kind,description:request?`${link.description}\n수정 요청: ${request}`:link.description,mustNot:link.mustNot||[]},{blockId,prior:link.kind==='graph'?{graph:link.graph}:{data:b?.figure?.data||null}});}
function editGraphFigure(q,blockId){const link=figureLink(q,blockId);if(!link?.graph){status('이 그림에는 편집 가능한 그래프 원본이 없습니다.',true);return;}
  const requestId=uid();figureRequests.set(requestId,{qid:q.id,blockId,kind:'graph',description:link.description,mustNot:link.mustNot||[],edit:true,at:nowIso()});
  window.parent.postMessage({channel:'5e-question-sheet',action:'figure-edit-graph',requestId,qid:q.id,graph:link.graph},OWN);}
async function receiveFigure(m){
  const req=figureRequests.get(m.requestId);if(!req)return;figureRequests.delete(m.requestId);
  const q=data.questions.find(x=>x.id===req.qid);if(!q){status('그림이 왔지만 그 문항이 없어 넣지 않았습니다.',true);return;}
  if(m.cancelled){cardEditor.refreshAi?.();return;}
  if(m.error||!m.result?.data){status((req.kind==='graph'?'그래프':'그림')+' 만들기 실패: '+(m.error||'결과 없음'),true);mutate(()=>{(q.reviews ||= []).push({role:'ai',text:`${req.kind==='graph'?'그래프':'그림'} 만들기에 실패했습니다: ${m.error||'결과 없음'} · 문항의 그림 칸은 그대로입니다.`,at:nowIso(),error:true});},{render:false});cardEditor.refreshAi?.();return;}
  const r=m.result,hash=await sha256Text(r.data),asked=q.blocks.find(x=>x.id===req.blockId);
  if(!asked){status('그림 칸이 사라져 넣지 않았습니다.',true);return;}
  // 만드는 동안 그 칸을 표 등으로 바꿨거나 교사가 다른 그림을 넣었으면, 그 칸을 덮지 않고 새 그림 칸에 넣는다(M27).
  // 예전에는 표로 바뀐 칸에 그림을 넣어 보이지 않는 채 저장했다.
  const reuse=asked.kind==='figure'&&(asked.figure?.data||null)===req.before;let b=asked;
  const ok=mutate(()=>{
    if(!reuse){b=block('figure',null,req.kind==='graph'?'그래프':'그림');q.blocks.push(b);}
    b.figure={name:`${req.kind==='graph'?'그래프':'그림'} · ${(b.label||'').slice(0,40)}.png`,data:r.data,...(r.width?{width:r.width,height:r.height}:{})};
    const a=ensureAuthoring(q),link={blockId:b.id,kind:req.kind,description:req.description.slice(0,4000),mustNot:req.mustNot,resultHash:hash,editable:req.kind==='graph',engine:r.engine||null,model:r.model||null,ms:r.ms||null,revision:a.revision,at:nowIso(),...(r.graph?{graph:r.graph}:{}),...(r.issues?.length?{issues:r.issues}:{})};
    a.figures=a.figures.filter(f=>f.blockId!==b.id);a.figures.push(link);
    (q.reviews ||= []).push({role:'ai',text:`${r.edited?'그래프를 직접 편집한 결과를':req.kind==='graph'?'그래프를 만들어':'그림을 만들어'} ${b.label||'그림 칸'}에 넣었습니다${r.ms?` (${Math.round(r.ms/1000)}초)`:''}.${req.kind==='image'?' 비트맵 그림이라 선·글자를 고치려면 5E에서 편집하세요.':' 수식·데이터·축은 「그래프 편집」에서 고칠 수 있습니다.'} 실제 그림이 들어갔으니 「검토해 줘」로 그림과 문항을 함께 확인하세요.`,at:nowIso(),...(r.issues?.length?{notes:r.issues.map(x=>'그래프 확인: '+x)}:{})});
  });
  if(ok){status(`${b.label||'그림 칸'}에 ${req.kind==='graph'?'그래프를':'그림을'} 넣었습니다.`);void syncAuthoring(q.id,{by:r.edited?'teacher':'ai',summary:`${b.label||'그림'} ${r.edited?'그래프 직접 편집':req.kind==='graph'?'그래프 생성':'그림 생성'}`});}
}
async function sha256Text(text){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(v=>v.toString(16).padStart(2,'0')).join('');}
const figurePending=q=>[...figureRequests.values()].find(r=>r.qid===q.id)||null;
async function decideProposal(q,id,action,{force=false}={}){
  if(action==='reject'){mutate(()=>{rejectProposal(q,id);},{render:false});cardEditor.refreshAi?.();return;}
  let p=q.authoring?.proposals.find(x=>x.id===id);if(!p)return;
  // 버전 표시(state)는 입력이 멈춘 뒤 0.6초에 갱신된다. 그 틈에 교사가 고친 내용을 확인 없이 덮어쓰고, 옛 버전 검토를 새 버전 검토로
  // 기록했다(M26). 적용 직전에 지금 내용의 버전을 직접 계산해 비교한다.
  let stale=p.state!=='current';
  if(!stale){const {version}=await reviewVersion(q);stale=version!==q.authoring?.contentHash;}
  if(stale&&!force&&!await ask('이 변경안은 지난 버전을 기준으로 만들어졌습니다. 적용해도 지금 내용은 이력에 남습니다.',{title:'지금 내용 위에 AI 변경안을 적용할까요?',ok:'적용',icon:'warn'}))return;
  q=data.questions.find(x=>x.id===q.id);p=q?.authoring?.proposals.find(x=>x.id===id);if(!p)return;
  let applied=null;const ok=mutate(()=>{applied=applyProposal(q,id,{force:true});});
  if(ok){status(`AI 변경안을 적용했습니다${applied.errors.length?` · 적용 못 한 변경 ${applied.errors.length}개: ${applied.errors[0].message}`:''} · 되돌리기(⌘Z)로 취소할 수 있습니다.`);
    void syncAuthoring(q.id,{by:'ai',summary:'AI 변경안: '+p.summary.slice(0,200)}).then(()=>{
      // 변경안을 만든 검토는 '변경안 그대로' 적용했을 때만 새 버전의 검토로 남긴다(일부만 적용됐거나 지난 변경안이면 남기지 않음).
      const live=data.questions.find(x=>x.id===q.id);if(!live||!p.review||applied.errors.length||stale)return;
      mutate(()=>{recordReview(live,{solve:p.review.solve,evidenceUsed:p.review.evidenceUsed},{evidence:new Map(p.review.evidence||[])});},{render:false});cardEditor.refreshAi?.();});}
}
async function revertAuthoring(q,revision){
  if(!await ask('지금 내용은 이력에 남습니다.',{title:`버전 ${revision}의 내용으로 되돌릴까요?`,ok:'되돌리기',icon:'restore'}))return;
  if(mutate(()=>{restoreRevision(q,revision);}))void syncAuthoring(q.id,{by:'revert',summary:`버전 ${revision}으로 되돌림`});
}
// 출제 답은 같은 원점 + 이 창이 만든 요청 ID일 때만 받는다(WebKit은 비동기 응답의 e.source가 부모 창이 아닐 수 있다).
// 11-22: 연결 화면에서 설치·로그인을 마치면 본창이 알린다 — 그 문항의 마지막 요청을 같은 내용으로 다시 보낸다(이미 기다리는 요청이 있으면 그대로 둔다).
window.addEventListener('message',e=>{if(!fromOwn(e)||e.source!==window.parent||e.data?.channel!=='5e-question-sheet'||e.data.action!=='author-resume')return;
  const q=data.questions.find(x=>x.id===e.data.qid);if(!q||aiPending(q))return;const last=[...(q.reviews||[])].reverse().find(m=>m.role==='me');if(last)void askAi(q,{kind:last.kind||'chat',text:last.text,resume:true});});
window.addEventListener('message',e=>{if(!fromOwn(e)||e.data?.channel!=='5e-question-sheet'||!authorRequests.has(e.data.requestId))return;
  if(e.data.action==='author-progress'){authorRequests.get(e.data.requestId).progress=e.data.progress;cardEditor.refreshAi?.();return;}
  if(e.data.action==='author-ready')receiveAuthor(e.data);});
window.addEventListener('message',e=>{if(!fromOwn(e)||e.source!==window.parent||e.data?.channel!=='5e-question-sheet'||e.data.action!=='library-picked')return;const items=(e.data.items||[]).filter(x=>/^data:image\/(png|jpeg|webp);base64,/.test(x?.data||'')&&x.data.length<8*1024*1024);if(items.length){libraryPicks=[...items,...libraryPicks].slice(0,24);status(`5E 라이브러리에서 ${items.length}개를 가져왔습니다 · 근거로 연결하거나 그림 칸에 넣으세요.`);}if(e.data.reveal&&items.length)cardEditor.showPicks?.();else cardEditor.refreshLibrary?.();});
// 11-05 시안 v13: 5E 라이브러리 「문항 카드로 / 시험지에 넣기」 — 기출 id를 받아 「변형」 줄에 넣는다(편집 가능한 한글 문항 카드가 됨).
// 시험지에 넣기면 지금 보던 시험지에(없으면 새 시험지를 만들어) 담는다 — convertPast는 시험지 화면일 때 그 시험지에 담는다.
window.addEventListener('message',async e=>{if(!fromOwn(e)||e.source!==window.parent||e.data?.channel!=='5e-question-sheet'||e.data.action!=='library-past')return;
  if(e.data.whole&&typeof e.data.whole==='object'){void receiveWhole(e.data.whole);return;}
  const ids=[...new Set((e.data.ids||[]).map(String))].slice(0,100);if(!ids.length)return;
  let all;try{all=await loadPast();}catch(error){status(`기출 목록을 불러오지 못했습니다 · ${error.message}`,true);return;}
  const items=ids.map(id=>all.find(x=>x.id===id)).filter(Boolean);if(!items.length){status('보낸 문항이 5E_exam 기출 목록에 없습니다.',true);return;}
  if(e.data.toExam){let exam=['exam','card','desk'].includes(view.name)&&view.examId&&examById(data,view.examId);if(!exam)exam=createExam();if(!exam)return;
    show('exam',{examId:exam.id,examStep:2});status(`「${exam.title}」에 기출 ${items.length}문항을 한글 문항으로 바꿔 담는 중…`);}
  else status(`기출 ${items.length}문항을 한글 문항 카드로 바꾸는 중…`);
  queuePast(items,{go:!e.data.toExam});});
window.addEventListener('message',e=>{if(!fromOwn(e)||e.data?.channel!=='5e-question-sheet'||e.data.action!=='figure-made'||!figureRequests.has(e.data.requestId))return;void receiveFigure(e.data);});
window.addEventListener('message',e=>{if(!fromOwn(e)||e.source!==window.parent||e.data?.channel!=='5e-question-sheet')return;const m=e.data;
  if(m.requestId&&m.requestId===examRequest){examRequest=null;clearTimeout(examRequestTimer);sendProgress.hide();if(m.error){status(m.error,true);return;}const exam=examById(data,m.qid);if(exam)mutate(()=>{exam.sentAt=new Date().toISOString();});status('시험지를 5E_hwp에서 열었습니다 · 최종 검수 후 「출제 완료로 옮기기」를 누르세요.');}
});
// 위쪽 막대: 로고는 문항 보관함(홈), 이동 줄 앞 단계는 보관함 또는 지금 문항이 든 시험지.
$('#brand-home').onclick=()=>{view.examId=null;show('library');};
// 맨 위 줄(5E 세 프로그램 공통): 다른 프로그램 이름을 누르면 5E에 전환을 부탁하고(app-switch.js), ↶ ↷는 시트의 되돌리기·다시 실행을 그대로 누른다(기록 하나).
// 로고에 올리면 프로그램 목록·⌥⌘1~3(11-04, js/app-switch-menu.js) — 출제 칸은 iframe이라 전환은 부모에 부탁한다.
// 바깥 5E 화면에 프로그램 전환을 부탁한다 — 설치형(file://)은 주소 비교가 안 되므로 함수를 바로 부르고, 안 되면 신호로(11-04).
function askAppSwitch(app){if(window.parent===window)return;try{if(typeof window.parent.fiveEAppSwitch==='function'){window.parent.fiveEAppSwitch(app);return;}}catch{}window.parent.postMessage({channel:'5e-app-switch',app},OWN);}
import('../../../js/app-switch-menu.js?v=1.7.0-four-session-integration').then(({attachAppMenu,appSwitchKey})=>{attachAppMenu(document.querySelector('#brand-home'),'exam',{toggleOnClick:false});
  document.addEventListener('keydown',e=>{const app=appSwitchKey(e);if(!app)return;e.preventDefault();askAppSwitch(app);});}).catch(()=>{});
document.addEventListener('click',e=>{const b=e.target.closest?.('button[data-app-switch]');if(!b)return;e.preventDefault();if(e.detail>1)return;/* 두 번 누름(M8) */askAppSwitch(b.dataset.appSwitch);});
for(const [top,src] of [['#top-undo','#undo'],['#top-redo','#redo']]){const t=$(top),o=$(src);if(!t||!o)continue;t.onclick=()=>o.click();const sync=()=>{t.disabled=o.disabled;};sync();new MutationObserver(sync).observe(o,{attributes:true,attributeFilter:['disabled']});}
$('#crumb-view').onclick=()=>{if(view.name==='library'){libView.close();renderView();return;}if(view.examId&&examById(data,view.examId)&&view.name!=='exam')show('exam');else{view.examId=null;if(current)libState(view).pool=poolOf(data,current);show('library');}};
// 11-13 밤: 카드·판을 연 자리(라이브러리 문항·문항 보기·판 목록 그림) — 작업 칸이 그 자리에서 커지며 열린다.
var lastViewName='',zoomSource=null;
function takeZoomSource(){const z=zoomSource;zoomSource=null;return z&&performance.now()-z.t<4000?z.rect:null;}
for(const ev of ['pointerdown','keydown'])document.addEventListener(ev,e=>{const n=e.target?.closest?.('[data-iv-open],.lv-card,.lv-list li,.lv-viewer [data-lv-act="card"]');if(!n)return;
  const src=n.matches('[data-lv-act]')?(n.closest('.lv-viewer')?.querySelector('.lv-vbody,.lv-pic,img,canvas')||n.closest('.lv-viewer')):n;const r=src?.getBoundingClientRect();if(r&&r.width>4)zoomSource={rect:r,t:performance.now()};},true);

let svMoved=false;for(const ev of ['pointerdown','keydown'])document.addEventListener(ev,()=>{svMoved=true;},{capture:true,once:true});
await boot();
// 12-14: 이어할 출제 대화가 있으면 exam은 세션 목록부터(없으면 예전처럼 문항 보관함). 그 사이 사용자가 움직였으면 그대로 둔다.
void sessionView.refresh().then(rows=>{if(rows.length&&!svMoved&&view.name==='library'&&!document.querySelector('dialog[open]'))show('sessions');});
// 대화 창이 열리고 닫힐 때 바깥 5E에 알린다(상태 줄·튜토리얼 말풍선을 같이 흐리게).
if(embedded){let modal=false;const tell=()=>{const open=[...document.querySelectorAll('dialog')].some(d=>d.open&&d.matches(':modal'));if(open!==modal){modal=open;window.parent.postMessage({channel:'5e-question-sheet',action:'modal',open},OWN);}};new MutationObserver(tell).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});}
// 칸 높이·열 폭은 입력하는 동안과 창 크기가 바뀔 때(한글 창 열고 닫기 포함) 다시 맞춘다.
$('#rows').addEventListener('input',e=>fitRow(e.target.closest('tr')));
new ResizeObserver(()=>{sizeColumns();fitRows();}).observe(document.querySelector('.registry'));
