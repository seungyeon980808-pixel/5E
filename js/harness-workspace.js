// 1.8.0 하네스(정식 첫 화면) — 5E 본창 쪽. 넷째 덧창에 하네스 화면(assets/harness/)을 띄우고, AI·도구 요청을 잇는다.
// - 켬/끔: harness-flag.js(기본 켬, 설정 › 일반 「대화 화면」·?harness=0으로 끔). 꺼져 있으면 아무것도 하지 않는다(1.7식 도구 화면).
// - AI: 문항 단위 출제·대화는 기존 출제 대화 엔진(exampool-authoring-harness)을 그대로 쓰고(JSON 계약·근거 검색·재시도),
//   시험지 대화·풀이 검사는 같은 연결로 한 차례(runTurn)씩 부른다. 결과를 문항에 쓰지 않는다 — 반영은 하네스 화면이 정한다.
// - 도구: image·exam·hwp는 기존 전환(fiveEAppSwitch)으로 열고, 하네스 사이드바는 왼쪽에 남긴다(시안 v8).
import {createAgentStartGate} from './harness-agent-start.js?v=1.8.0-harness';
import {stopFigureRetry} from '../assets/harness/model/quality.js';
import {createTaskBridge} from './ai-task-workspaces.js?v=1.7.0-four-session-integration';
import {defaultAIModelSelection} from './ai-model-capabilities.js?v=1.7.0-four-session-integration';
import {runTurn,authoringError,explicitError,fetchEvidence} from './exampool-authoring-harness.js?v=1.7.0-four-session-integration';
import {createModelTurn,explicitModel} from './harness-model-turn.js?v=1.7.0-four-session-integration';
import {aiErrorText,aiErrorCode} from './ai-error-copy.js?v=1.7.0-four-session-integration';
import {getColorMode,setColorMode,nextColorMode} from './color-mode.js?v=1.7.0-four-session-integration';
import {verifiedProvider,getGeminiApiKey,AI_TEXT_PROVIDER_STORAGE,GEMINI_TEXT_MODEL_STORAGE,wrapDesktopWithGemini,AI_PROVIDER_STORAGE,AI_IMAGE_PROVIDER_STORAGE,GEMINI_IMAGE_MODEL_STORAGE,GEMINI_IMAGE_MODEL_CHOICES,hasGeminiKey,getAiProvider,geminiWrappedDesktop,geminiCompatModelCatalog,useGeminiEngine,useGeminiText,useGeminiImage,getGeminiImageModel,getGeminiTextModel} from './gemini-provider.js?v=1.7.0-four-session-integration';
import {createGeminiHarnessAgent} from './gemini-harness-agent.js?v=1.7.0-four-session-integration';
import {createDeepSeekHarnessAgent,getDeepSeekApiKey,hasDeepSeekKey,getDeepSeekModel} from './deepseek-harness-agent.js?v=1.8.0-harness';
import {createClaudeHarnessAgent,getClaudeApiKey,hasClaudeApiKey,getClaudeModel,getClaudeMode} from './claude-harness-agent.js?v=1.8.0-harness';
import {recordFeature} from './feature-stats.js?v=1.8.1-feature-stats';
import {failureReason} from './ai-generation-copy.js?v=1.7.0-four-session-integration';
import {IS_MAC,localizeShortcutLabels} from './platform.js?v=1.7.0-four-session-integration';

import {harnessEnabled} from './harness-flag.js?v=1.8.0-harness';
import {runCommon} from './app-common-menu.js?v=1.8.0-harness';
export {harnessEnabled};
const FILE_MODE=location.protocol==='file:',OWN=FILE_MODE?'*':location.origin;
const SIDE_W=224;

export function initHarness({doc=document}={}){
  if(!harnessEnabled()||doc.getElementById('harness-workspace'))return null;
  const win=doc.defaultView,root=doc.documentElement;
  // 로컬 검수 서버에서만 하네스의 미리보기 버전을 표시한다.
  if (doc.querySelector('[data-change-summary][data-preview-commit]')) {
    doc.title = '5E 1.8.0 미리보기 · 출제 하네스';
  }
  let tool=null;
  const host=doc.createElement('section');host.id='harness-workspace';host.setAttribute('aria-label','5E 출제 하네스');
  host.style.cssText='position:fixed;inset:0;z-index:30001;display:flex;background:var(--ds-app,#0f141c)';
  // 이름표(title)는 마우스를 올릴 때마다 화면 아래에 「5E 출제 하네스」 말풍선으로 떴다(사용자 캡처 11-26) → 읽기 프로그램용 이름만 둔다.
  const frame=doc.createElement('iframe');frame.setAttribute('aria-label','5E 출제 하네스');frame.src='assets/harness/index.html?v=1.8.0-harness';frame.style.cssText='flex:1;border:0;width:100%;height:100%';
  host.append(frame);doc.body.append(host);
  // 12-10 밤(K2-03): 하네스 화면의 단축키 표기(⌘K·⌥⌘1…)도 본체와 같은 platform.js 규칙으로 — 윈도우(또는 설정 「Windows」)면 Ctrl·Alt로.
  // 하네스는 화면을 자주 다시 그리므로 바뀐 부분만 다시 바꾼다. 맥 표기일 때는 아무것도 하지 않는다.
  frame.addEventListener('load',()=>{try{const fd=frame.contentDocument;if(!fd?.body)return;if(!IS_MAC)localizeShortcutLabels(fd.body);
    let busyL=false;new MutationObserver(recs=>{if(IS_MAC||busyL)return;busyL=true;try{for(const r of recs){const t=r.target.nodeType===1?r.target:r.target.parentElement;if(t)localizeShortcutLabels(t);}}finally{busyL=false;}}).observe(fd.body,{childList:true,subtree:true,characterData:true});}catch{}});
  // 도구를 열면 하네스는 사이드바 폭만 남기고, 도구 화면은 그 오른쪽으로 민다.
  const style=doc.createElement('style');style.id='harness-tool-style';
  style.textContent=`html.harness-tool #harness-workspace{right:auto!important;width:var(--hx-sw,${SIDE_W}px)}
html.harness-tool body>.app{margin-left:var(--hx-sw,${SIDE_W}px)!important;width:calc(100% - var(--hx-sw,${SIDE_W}px))!important}
html.harness-tool #exampool-sheet-workspace,html.harness-tool #rhwp-exam-workspace{left:var(--hx-sw,${SIDE_W}px)!important;margin-left:0!important;width:calc(100% - var(--hx-sw,${SIDE_W}px))!important;bottom:var(--hx-fh,27px)!important;height:auto!important}
html.harness-tool .unified-library-overlay,html.harness-tool #ai-image-panel{left:var(--hx-sw,${SIDE_W}px)!important;right:0!important;width:auto!important;max-width:none!important}
#hx-crumb{position:fixed;left:var(--hx-sw,${SIDE_W}px);top:0;width:192px;height:56px;z-index:30005;display:none;align-items:center;gap:6px;padding:0 12px 0 14px;box-sizing:border-box;font:13px/1 var(--ds-font,system-ui);color:var(--ds-ink-2,#aab);border-right:1px solid var(--ds-line,rgba(255,255,255,.08));border-bottom:1px solid var(--ds-line,rgba(255,255,255,.08))}
html.harness-tool #hx-crumb{display:flex}
html.harness-tool .ow-back{left:var(--hx-sw,${SIDE_W}px)!important}
html.harness-tool[data-mode=lite] .lite-brand-slot .app-brand{display:none!important}
html.harness-tool[data-mode=lite] .lite-brand-slot{justify-content:flex-end!important;padding-right:12px!important}
html.harness-tool[data-mode=lite] #hx-crumb{border-right:0}
#hx-crumb.lite{color:var(--ds-ink-2,#4b5563)}
#hx-crumb.lite b{display:none}
#hx-crumb.dim{filter:brightness(.5);pointer-events:none}
html.harness-tool #rhwp-exam-workspace .exam-heading>span.exam-top-sep:first-of-type{display:none}
html.harness-tool body>.app-footer{margin-left:0!important;z-index:30002}
html.harness-on body>.app-footer>.app-footer-main{display:none!important}
html.harness-on body>.app-footer>.footer-actions,html.harness-on body>.app-footer>#project-save-status{grid-column:1!important;grid-row:1;justify-self:start!important}
html.harness-on body>.app-footer>.app-footer-copyright{grid-row:1}
html.harness-on body>.app-footer>.hx-pv{display:inline-flex}
#hx-tstatus{display:none}
html.harness-tool.hx-exam body>.app-footer>#hx-tstatus{display:block;grid-column:1;grid-row:1;justify-self:start;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
html.harness-tool.hx-exam body>.app-footer>#hx-tstatus[data-error=true]{color:var(--ds-danger,#e5484d)}
html.harness-tool.hx-exam body>.app-footer>:is(.footer-actions,#project-save-status){display:none!important}
#hx-hstatus{display:none}
html.harness-tool.hx-hwp body>.app-footer>#hx-hstatus{display:block;grid-column:1;grid-row:1;justify-self:start;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
html.harness-tool.hx-hwp body>.app-footer>#hx-hstatus[data-error=true]{color:var(--ds-danger,#e5484d)}
html.harness-tool.hx-hwp body>.app-footer>:is(.footer-actions,#project-save-status){display:none!important}
html.harness-tool.hx-hwp #rhwp-exam-workspace .exam-footer{display:none!important}
.hx-pv{display:none;grid-column:3;grid-row:1;justify-self:end;align-items:center;height:18px;padding:0 7px;border-radius:5px;font-size:11.5px;color:var(--ds-ink-3,#889);background:var(--ds-hover,rgba(255,255,255,.06))}
#hx-crumb b{font:italic 700 17px/1 Georgia,serif;color:var(--ds-ink,#fff)}
#hx-railtip{position:fixed;z-index:30008;max-width:260px;padding:6px 10px;border-radius:8px;background:var(--ds-raise,#333);box-shadow:var(--ds-shadow-float,0 8px 24px rgba(0,0,0,.4));transform:translateY(-50%);font:13px/1.45 var(--ds-font,system-ui);color:var(--ds-ink-2,#ccc);word-break:keep-all;pointer-events:none;white-space:normal}
#hx-railtip[hidden]{display:none}
#hx-railtip .rt-h{display:flex;align-items:baseline;gap:8px;white-space:nowrap}
#hx-railtip b{font-weight:600;color:var(--ds-ink,#fff)}
#hx-railtip b.rt-brand{font:italic 700 14px/1.2 Georgia,serif}
#hx-railtip kbd{font:11.5px var(--ds-font,system-ui);color:var(--ds-ink-3,#999)}
#hx-railtip .rt-d{margin-top:2px}
.modal-overlay{z-index:30010!important}
/* 라이브러리는 작업 화면이다. 클립보드 띠(30006)와 확인 창 사이의 순서를 유지한다. */
html.harness-on #ai-image-panel.modal-overlay{z-index:30003!important}
html.harness-on .modal-overlay.unified-library-overlay{z-index:30004!important}
html.harness-tool:has(.unified-library-overlay:not([hidden])) #hx-crumb{z-index:30003}
html.harness-tool.hx-wide #harness-workspace{width:100%!important;background:transparent!important}
#harness-workspace iframe{color-scheme:dark}
html[data-theme=light] #harness-workspace iframe{color-scheme:light}`;
  doc.head.append(style);
  // 12-10 시안 2판 PART 1: 하네스가 바탕 틀일 때 아래 줄은 「왼쪽 저장 상태 · 가운데 저작권 · 오른쪽 Preview 1.8.0 · 2026.12.20」.
  root.classList.add('harness-on');
  const appFoot=doc.querySelector('body>.app-footer');
  if(appFoot&&!appFoot.querySelector('.hx-pv')){const pv=doc.createElement('span');pv.className='hx-pv';pv.textContent='Preview 1.8.0 · 2026.12.20';appFoot.append(pv);}
  // 12-11(g7): exam은 하네스 켬이면 제 아래 줄을 감추고(exam app.js hx-tool) 본체 아래 줄 한 벌만 남긴다 — 왼쪽 칸에 exam 상태 글을 옮겨 단다.
  // (g1 910f8674 본체 아래 줄 전체 폭 × g4 3e85e457 exam 아래 줄 한 벌이 겹쳐 아래 줄이 두 줄로 보였다.)
  const tStat=doc.createElement('span');tStat.id='hx-tstatus';tStat.setAttribute('role','status');tStat.setAttribute('aria-live','polite');appFoot?.append(tStat);
  // 1.8.0 B06: 아래 줄 왼쪽은 지금 도구의 저장 상태 — hwp에서는 그림(image) 저장 상태 대신 hwp 상태 글(#exam-status)을 옮겨 단다(hwp 칸 아래 같은 글은 감춤).
  const hStat=doc.createElement('span');hStat.id='hx-hstatus';hStat.setAttribute('role','status');hStat.setAttribute('aria-live','polite');appFoot?.append(hStat);
  let hwpStatusHooked=false;const hookHwpStatus=()=>{const st=doc.getElementById('exam-status');if(hwpStatusHooked||!st)return;hwpStatusHooked=true;const copy=()=>{hStat.textContent=st.textContent;if(st.dataset.error==='true')hStat.dataset.error='true';else delete hStat.dataset.error;};copy();new MutationObserver(copy).observe(st,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['data-error']});};
  const send=msg=>frame.contentWindow?.postMessage({channel:'5e-harness',...msg},OWN);
  const fromFrame=e=>e.source===frame.contentWindow&&(e.origin===win.location.origin||FILE_MODE)&&e.data?.channel==='5e-harness';
  // 시안 v7 「선생님」 메뉴: 화면 색 네 가지. 「시스템 따라가기」는 맥 설정이 어두우면 마지막으로 고른 어두운 색, 밝으면 화이트.
  const AUTO_KEY='5e.harness.colorAuto',DARK_KEY='5e.harness.colorDark';
  const store={get:k=>{try{return localStorage.getItem(k);}catch{return null;}},set:(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v);}catch{}}};
  const mq=win.matchMedia?.('(prefers-color-scheme: dark)');
  const colorPref=()=>store.get(AUTO_KEY)==='1'?'auto':getColorMode(root);
  // 도구 화면에서는 하네스 사이드바가 5E 본체와 한 몸처럼 보여야 한다(11-27 지적: 두께·색이 어긋남) → 본체의 색 토큰과 위 막대 높이를 함께 넘긴다.
  // 12-10 밤(N-19): 옆줄 바탕(--ds-panel)은 넘기지 않는다 — 도구 화면에서도 옆줄이 본문보다 한 단계 어둡게(고친 색) 나뉘고, 첫 화면과 같은 색으로 남게.
  const TOOL_VARS=['--ds-app','--ds-bar','--ds-raise','--ds-field','--ds-line','--ds-line-strong','--ds-ink','--ds-ink-2','--ds-ink-3','--ds-hover','--ds-selected','--ds-selected-ink','--ds-selected-strong','--ds-accent','--ds-accent-ink','--ds-soft-bg','--ds-soft-line'];
  // 12-10 밤(N-10·E-07): 도구마다 머리줄 높이와 왼쪽 이름 칸 끝을 실제로 잰다.
  // 12-11 A1: 아직 못 잰 동안(도구가 뜨는 중)의 기본값은 개편 비율 규칙의 머리줄 44 — 옛 56·57을 쓰면 옆줄이 12px 내려갔다 올라와 「들뜨듯」 보였다.
  // 옆줄 윗칸 아래선을 그 도구 머리줄 아래선에 맞추고, 경로 칸은 도구의 이름 칸만 덮는다(되돌리기 단추·「베타」를 덮지 않게).
  const toolHead=()=>{const sw=parseFloat(getComputedStyle(root).getPropertyValue('--hx-sw'))||SIDE_W;
    const box=el=>{const r=el?.getBoundingClientRect();return r&&r.width>0&&r.height>20?r:null;};
    if(tool==='exam'){const f=doc.querySelector('#exampool-sheet-workspace iframe');let hd=null,end=null;
      try{const d=f?.contentDocument,top=d?.querySelector('header.top,.top'),fr=f.getBoundingClientRect();hd=box(top);const c=d?.querySelector('header.top>.top-cell')?.getBoundingClientRect(),u=d?.querySelector('#top-undo');const ur=u?.getBoundingClientRect();if(c?.width)end=fr.left+c.right;else if(ur?.width)end=fr.left+ur.left-10;}catch{}/* 12-11 개편-E: 이름 칸 오른쪽 선을 exam 자체 칸(.top-cell) 선에 겹쳐 한 줄로 — 되돌리기 단추 앞 10px에 맞추면 선이 두 줄(약 10px 간격)로 보였다 */
      return {h:hd?Math.round(hd.height):44,right:end};}
    if(tool==='hwp'){const hd=box(doc.querySelector('#rhwp-exam-workspace .exam-topbar'));const cell=box(doc.querySelector('#rhwp-exam-workspace .exam-top-cell'));return {h:hd?Math.round(hd.height):44,right:cell?cell.right:null};}
    const hd=box(doc.querySelector('.app-shell-header'));
    // 12-10 밤(D-09): Lite는 머리줄 왼칸(로고·Pro/Lite)이 다르다 — 로고 자리는 경로 칸이 맡고, Pro/Lite 단추는 칸 오른쪽에 남겨 덮지 않는다.
    if(root.dataset.mode==='lite'){const t=doc.querySelector('.lite-brand-slot')?.getBoundingClientRect();return {h:hd?Math.round(hd.height):64,right:t?.width?t.right+8:sw+150};}
    const hist=box(doc.querySelector('.app-shell-header .toolbar-history'));
    return {h:hd?Math.round(hd.height):44,right:hist?hist.right:sw+192};};
  const toolLook=()=>{const cs=getComputedStyle(root);const vars={};for(const v of TOOL_VARS){const x=cs.getPropertyValue(v).trim();if(x)vars[v]=x;}return {vars,barH:toolHead().h};};
  const theme=()=>({mode:root.dataset.mode||'pro',theme:root.getAttribute('data-theme')||'dark',palette:root.getAttribute('data-palette')||'classic',pref:colorPref(),toolLook:toolLook()});
  const applyAuto=()=>{if(store.get(AUTO_KEY)!=='1')return;const dark=store.get(DARK_KEY)||'navy';const want=mq?.matches===false?'white':dark;if(getColorMode(root)!==want)setColorMode(want);else send({action:'theme',...theme()});};
  mq?.addEventListener?.('change',applyAuto);applyAuto();
  const pickColor=mode=>{if(mode==='auto'){store.set(AUTO_KEY,'1');applyAuto();send({action:'theme',...theme()});return;}
    store.set(AUTO_KEY,null);if(mode!=='white')store.set(DARK_KEY,mode);setColorMode(mode);send({action:'theme',...theme()});};
  win.addEventListener('5e:color-mode-change',()=>send({action:'theme',...theme()}));
  // 12-11 A03: 화면 색 키(⇧⌘L)는 어느 화면에서든 이 길 하나(js/global-shortcuts.js가 부름).
  win.fiveEColorNext=()=>pickColor(colorPref()==='auto'?'navy':nextColorMode(getColorMode(root)));
  // 설정 › 일반 「시스템 색 따라가기」도 같은 길로 고른다.
  win.addEventListener('5e:color-pref',e=>{const mode=e.detail?.mode;if(['auto','navy','graphite','white'].includes(mode))pickColor(mode);});
  win.addEventListener('5e:harness-compress-now',()=>send({action:'compress-now'}));
  win.addEventListener('5e:harness-pref',e=>send({action:'prefs',key:e.detail?.key||''}));

  // ── AI ──
  let authoringPromise,enginesPromise;
  // 11-25 밤샘: 출제 엔진을 처음 부를 때 인터넷이 끊겨 있으면 「Failed to fetch dynamically imported module …」 영어 원문이 문항 대화에 그대로 떴다.
const MODULE_FAIL='AI 출제 기능을 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 요청하세요. 입력한 내용은 그대로입니다.';
  const authoring=()=>window.fiveEAuthoringHarness?Promise.resolve(window.fiveEAuthoringHarness):authoringPromise||=import('./exampool-authoring-harness.js?v=1.7.0-four-session-integration').then(async x=>{const k=await import('./harness-kice-evidence.js?v=1201');return x.createAuthoringHarness({evidence:k.createKiceEvidence({fallback:x.fetchEvidence})});}).catch(error=>{authoringPromise=null;throw Object.assign(Error(MODULE_FAIL),{cause:error});});
  // 11-28: 1.7.2 새 그림 엔진(기출 참고 → 구체화 → 그리기 → 검수)·그림 그래프 엔진으로 그린다. 5E_image와 같은 길·같은 깃발(figureRoute·graphRoute)을 따른다.
  // 설치판이 아니거나 깃발이 꺼져 있거나 새 엔진이 그림을 못 내면 null → 아래 옛 길(exampool-figure-engines)로 그린다.
  // 여러 장면(엔진이 칸마다 따로 그림)을 한 장으로: 왼쪽부터 같은 배율로 나란히 놓고 칸 아래에 이름을 붙인다(엔진 규칙 — 칸 이름은 5E가 그림 밖에). AI를 쓰지 않는다.
  async function figure172(m,b=base(),onPhase=()=>{}){if(!b)return null;
    try{const E=await import('./ai-engines.js?v=1.7.0-four-session-integration');const graph=m.kind==='graph';
      // 11-28 그래프 두 경로: graphMode 'object'(고칠 수 있는 그래프)는 옛 객체 그래프로, 그 밖('picture')은 새 그림 그래프 엔진으로(1.7.2 깃발과 무관, 하네스 안에서만).
      if(graph&&m.graphMode==='object')return null;
      const avail=E.engineAvailability(b),route=graph?(avail.available?{use:true}:{use:false,reason:avail.web?'web':'unavailable'}):E.figureRoute({desktop:b});if(!route.use){console.info('[harness] 새 그림 엔진 안 씀',m.kind,route.reason);return null;}
      const [{createTaskBridge},{createImageLabelRasterController},{parseAiEvent}]=await Promise.all([import('./ai-task-workspaces.js?v=1.7.0-four-session-integration'),import('./ai-image-label-run.js?v=1.7.0-four-session-integration'),import('./ai-events.js?v=1.7.0-four-session-integration')]);
      const desk=createTaskBridge(b,`harness-${graph?'graph':'figure'}:${String(m.qid||'').slice(0,80)}`),t0=Date.now();
      const raster=createImageLabelRasterController({transport:{send:p=>desk.send(p),interrupt:b=>desk.interrupt(b)}});
      const off=desk.onEvent?.(x=>{const ev=parseAiEvent(x);if(ev.kind!=='ignore')raster.handleEvent(ev);});
      const request=[m.description,(m.mustNot||[]).length?`그리지 말 것: ${m.mustNot.join(', ')}`:''].filter(Boolean).join('\n');
      const size=data=>new Promise(res=>{const i=new Image();i.onload=()=>res({width:i.naturalWidth,height:i.naturalHeight});i.onerror=()=>res({width:null,height:null});i.src=data;});
      try{
        if(graph){const text=E.ENGINE_TEXT_MODEL,ai=E.createDesktopEngineAi(desk,raster,{textModels:[text,...E.imageModelOrder(text)]});
          const r=await E.runGraphPicture({ai,request,models:{text}});if(!r?.png||r.fallback){console.warn('[harness] 새 그림 엔진 실패 — 그래프 설계를 못 받음',r?.fallback||'',(r?.warnings||[]).join(' / '));return null;}
          // 설계값(meta.graphPlan)을 함께 돌려준다 — AI 없이 다시 그릴 수 있게(redrawGraphPicture).
          // 11-29: 설계값을 5E 객체 그래프로 옮겨 「정확하면서 고칠 수 있는 그래프」로 넣는다(AI 없음). 못 옮기면(역방향·로그 가로축 등) 그림 그대로.
          const meta=r.meta?.graphPlan?r.meta:null,obj=meta?await E.graphPictureToNative(meta.graphPlan,{request,paired:!!m.paired}).catch(e=>{console.warn('[harness] 객체 그래프로 못 옮김 — 그림으로 넣음',e?.message||e);return null;}):null;
          if(obj)return {data:obj.data,width:obj.width,height:obj.height,engine:'ai-graph-native',ms:Date.now()-t0,graph:obj.graph,graphPlan:meta};
          return {data:r.png,...await size(r.png),engine:'ai-graph',ms:Date.now()-t0,graphPlan:meta};}
        let catalog=null;try{catalog=await desk.models();}catch{}
        const models=E.engineModels({selected:null,catalog}),ai=E.createDesktopEngineAi(desk,raster,{imageModels:E.imageModelOrder(models.image)});
        // 출제용 새 삽화는 인쇄용 설계로 글자까지 그린다. 기존 편집 원본은 라벨을 유지한다.
        const labelMode=m.prior?'editable':'embedded';
        const o=await E.runFigureEngine({ai,request,models,onPhase,labelMode,userImages:m.prior?[m.prior]:[]});const fresh=(o?.fresh||[]).filter(x=>x?.image);if(!fresh.length)return null;
        // 위치를 확인하지 못한 라벨을 빠뜨린 채 합성하지 않는다.
        if(fresh.some(x=>['partial','unavailable'].includes(x.meta?.figureLabelStatus)))return null;
        let img=fresh[0].image,imageEdit=null,warning=null;
        if(fresh.length>1){
          const {joinEditableScenes}=await import('./harness-figure-scenes.js?v=1213-physics');
          const names=[...new Set(String(m.description||'').match(/\((?:가|나|다|라|마)\)/g)||[])];
          ({data:img,imageEdit}=await joinEditableScenes(fresh,names.length===fresh.length?names:['(가)','(나)','(다)','(라)','(마)']));
        }else if(fresh[0].labelPlan){
          const {visibleImagePng}=await import('./ai-visible-image-output.js?v=1.7.0-four-session-integration');
          imageEdit={data:img,labelPlan:fresh[0].labelPlan};
          img=await visibleImagePng({data:img,plan:imageEdit.labelPlan,artboard:{w:100,h:100},
            onLabels:(_,width,height)=>{imageEdit.backgroundSize={width,height}}});
        }
        // 한 장면 안의 (가)(나)(다)는 붙이지 않는다 — 칸 이름은 한글 조판에서 쓴다(그림 엔진 규칙과 같음, 결함 아님).
        return {data:img,imageEdit,...await size(img),engine:E.FIGURE_ENGINE_ID,ms:Date.now()-t0,warning,scenes:fresh.length};
      }finally{off?.();}
    }catch(error){if(m.kind!=='graph'&&stopFigureRetry(error))throw error;console.warn('[harness] 새 그림 엔진 실패 — 옛 길로 그립니다',error);return null;}}
  const engines=()=>enginesPromise||=(window.fiveEFigureEngines?Promise.resolve(window.fiveEFigureEngines):import('./exampool-figure-engines.js?v=1.7.0-four-session-integration').then(x=>x.createFigureEngines()));
  // 12-09: 같은 연결에는 같은 래퍼(geminiWrappedDesktop). Codex 연결이 없어도 Gemini가 켜져 있으면 Gemini 래퍼를 준다.
  const base=()=>geminiWrappedDesktop(window.fiveEDesktop||window.fiveEWebAI)||null;
  const profileLabels=()=>{
    const provider=getAiProvider();
    const chat=provider==='claude'?'Claude '+getClaudeModel():provider==='deepseek'?'DeepSeek':
      provider==='antigravity'?'Antigravity':useGeminiText()?getGeminiTextModel():'Codex';
    return [chat,useGeminiImage()?getGeminiImageModel():'GPT Image'];
  };
  // 1.8.0: 공급자별 연결 여부 — profiles.js가 연결된 모델만 추천·순위·실행에 허용
  let pendingImage=null;
  win.addEventListener('5e:image-ready',event=>{
    if(typeof event.detail?.onOpen!=='function'||!frame.isConnected)return;
    event.preventDefault();
    pendingImage=event.detail.onOpen;
    send({action:'image-ready',title:event.detail.title});
  });
  let providerEpoch=0,agyCatalog=[],agyUpdated=0;
  async function updateConnections(){
    const epoch=++providerEpoch,raw=window.fiveEDesktop||window.fiveEWebAI,p=getAiProvider();
    const probe=async fn=>{try{return await fn()}catch{return null}};
    const [status,claude,agy,gemini,deepseek,anthropic]=await Promise.all([
      probe(()=>raw?.status?.()),
      getClaudeMode()==='code'&&probe(()=>raw?.claudeAgent?.call({action:'status'})),
      probe(()=>raw?.antigravityAgent?.call({action:'status'})),
      probe(()=>verifiedProvider('gemini',getGeminiApiKey())),
      probe(()=>verifiedProvider('deepseek',getDeepSeekApiKey())),
      probe(()=>verifiedProvider('claude',getClaudeApiKey()))
    ]);
    const codex=status?.login?.loggedIn===true;
    const models=codex?await probe(()=>raw.models?.()):null,rows=models?.data||models;
    const connected={codex,image:codex&&!!raw?.send,gemini,deepseek,
      claude:getClaudeMode()==='code'?!!claude?.loggedIn:anthropic,
      antigravity:!!agy?.installed&&agy.loggedIn===true,
      catalog:Array.isArray(rows)?rows.filter(x=>!x.hidden&&(!x.inputModalities?.length||x.inputModalities.includes('text'))).map(x=>x.model||x.id):null,
      textOnly:Array.isArray(rows)?rows.filter(x=>x.inputModalities?.length&&!x.inputModalities.includes('image')).map(x=>x.model||x.id):[],
      defaults:[['deepseek','claude','antigravity'].includes(p)?p:useGeminiText()?'gemini':'codex',useGeminiImage()?'gemini':'codex']};
    const publish=()=>{if(epoch===providerEpoch)send({action:'theme',...theme(),providerLabel:providerSummary(),profileLabels:profileLabels(),connected})};
    if(connected.antigravity)connected.agyCatalog=agyCatalog;
    publish();
    if(connected.antigravity&&(!agyCatalog.length||Date.now()-agyUpdated>300000)){
      const result=await probe(()=>raw.antigravityAgent.call({action:'models'}));
      if(epoch!==providerEpoch||!Array.isArray(result))return;
      agyCatalog=connected.agyCatalog=result;agyUpdated=Date.now();publish();
    }else if(!connected.antigravity&&epoch===providerEpoch)agyCatalog=[];
  }
  const providerSummary=()=>{
    const tGem=useGeminiText(),iGem=useGeminiImage(),chat=getAiProvider();
    // 12-11: 대화만 Antigravity·DeepSeek에 맡길 때. 그림은 「자동」과 같은 길.
    if(chat==='claude')return `대화 Claude · ${getClaudeMode()==='code'?'내 맥 Claude Code':'API'} · ${getClaudeModel()} · 그림 ${iGem?getGeminiImageModel():'Codex'}`;
    if(chat==='antigravity'||chat==='deepseek')return `대화 ${chat==='antigravity'?'Antigravity':'DeepSeek · '+getDeepSeekModel()} · 그림 ${iGem?getGeminiImageModel():'Codex'}`;
    if(tGem&&iGem)return `Gemini · ${getGeminiTextModel()} / ${getGeminiImageModel()}`;
    if(!tGem&&iGem)return `대화 Codex · 그림 ${getGeminiImageModel()}`;
    if(tGem&&!iGem)return `대화 ${getGeminiTextModel()} · 그림 Codex`;
    return 'Codex';
  };
  const bridges=new Map(),controllers=new Map();
  const bridgeFor=(scope,b=base())=>{if(!b?.send)throw Object.assign(Error('AI 연결을 확인해 주세요. 상단 AI 연결에서 로그인한 뒤 다시 요청하세요.'),{code:'CODEX_NOT_LOGGED_IN'});
    const key='harness:'+String(scope).slice(0,80);if(!bridges.has(key)||bridges.get(key).base!==b)bridges.set(key,{base:b,bridge:createTaskBridge(b,key)});return bridges.get(key).bridge;};
  const need=error=>{const code=aiErrorCode(error)||error?.code;return code==='CODEX_NOT_FOUND'?'install':code==='CODEX_NOT_LOGGED_IN'?'login':'';};
  // 예외 시나리오: 「5E 상단의 AI 연결에서 로그인」이라 안내했지만 하네스가 그 막대를 가린다(막다른 안내) → exam처럼 연결 화면을 바로 열고,
  // 하네스는 사이드바 폭으로 줄여 연결 창이 보이게 한다. 연결되면 하네스로 돌아와 같은 말을 이어서 보낸다.
  let resumeSeq=0;
  function openConnection(){if(!(window.fiveEDesktop&&!window.fiveEDesktop.web))return false;const seq=++resumeSeq;root.classList.add('harness-tool');
    win.dispatchEvent(new CustomEvent('5e:web-login-request',{detail:{resumeAi:()=>{if(seq!==resumeSeq)return;closeTool();send({action:'resume'});}}}));return true;}
  // 한 차례: 프롬프트 글 → 답 글. model을 주면 그 모델로만(풀이 검사의 두 모델 등).
  // 12-14: 명시 모델은 harness-model-turn.js가 맡는다 — Codex(목록에 정확히 있는 모델)·Gemini·Claude(opus·sonnet·haiku)·Antigravity(agy:…).
  // 쓸 수 없으면 기본 모델로 바꾸지 않고 실패한다(code PROFILE_UNAVAILABLE·MODEL_MISMATCH). 다음 순위로 넘길지는 하네스 화면이 정한다.
  const modelTurn=createModelTurn({runTurn,bridgeFor:(scope,b)=>bridgeFor(scope,b)});
  async function turn({scope,text,model,effort,requestId,attachments=[]}){
    const controller=new AbortController();if(requestId)controllers.set(requestId,controller);const t0=Date.now();
    const files=(attachments||[]).filter(f=>/^data:image\/(png|jpeg|webp);base64,/.test(f?.data||'')).slice(0,6).map((f,i)=>({id:'att-'+i,name:String(f.name||`그림 ${i+1}.png`).slice(0,80),data:f.data}));
    try{
      if(explicitModel(model)){
        const out=await modelTurn.run({model,effort,text,attachments:files,scope,signal:controller.signal});
        return {text:out.text,model:out.model,effort:out.effort??null,provider:out.provider,...(out.actualModel?{actualModel:out.actualModel}:{}),ms:Date.now()-t0};
      }
      const bridge=bridgeFor(scope);
      // 12-09: 대화를 Gemini가 맡으면 Codex 로그인 확인을 건너뛰고, 모델 목록을 못 받으면 Gemini 호환 목록으로 진행한다.
      const gem=useGeminiText();
      if(!gem&&typeof bridge.status==='function'){const st=await bridge.status().catch(()=>null);if(st?.login?.loggedIn===false)throw Object.assign(Error(aiErrorText({code:'CODEX_NOT_LOGGED_IN'})),{code:'CODEX_NOT_LOGGED_IN'});}
      const list=gem?await bridge.models().then(r=>(Array.isArray(r)?r:r?.data)?.length?r:geminiCompatModelCatalog(),()=>geminiCompatModelCatalog()):await bridge.models();const selection=defaultAIModelSelection(list);
      const raw=await runTurn(bridge,{purpose:'chat',text,attachments:files,...selection,conversationId:null},{signal:controller.signal});
      return {text:raw,model:selection.model,ms:Date.now()-t0};
    }catch(error){throw explicitError(error);}finally{if(requestId)controllers.delete(requestId);}
  }
  // ── 하네스 엔진(AI가 5E 도구를 직접 부름) ── 설치판은 fiveEDesktop.harnessAgent, 검사용 웹은 로컬 서버(/api/harness-agent).
  // 두 곳 모두 같은 모양 {call(payload), onEvent(cb)→끊기}으로 맞춘다. 대화 이름(conversation)은 하네스 화면이 정한 그대로 넘긴다.
  let webAgent=null;
  const agentUnavailable=()=>Object.assign(Error('하네스 AI 엔진을 쓸 수 없는 환경입니다.'),{code:'HARNESS_AGENT_UNAVAILABLE'});
  function webAgentClient(){
    const subs=new Set();let since='latest',polling=false,gone=false,readyDone=null;
    // 첫 번호 맞추기(since=latest)가 끝난 뒤에 요청을 보낸다 — 그 전에 보내면 그 차례의 첫 알림을 건너뛸 수 있다.
    const ready=new Promise(r=>{readyDone=r;});
    const dead=status=>status===404||status===405||status===501;
    const call=async payload=>{
      if(gone)throw agentUnavailable();
      if(subs.size)await Promise.race([ready,new Promise(r=>setTimeout(r,3000))]);
      const res=await fetch('/api/harness-agent',{method:'POST',headers:{'content-type':'application/json','x-5e-request':'1'},body:JSON.stringify(payload)});
      if(dead(res.status)){gone=true;throw agentUnavailable();}
      const data=await res.json().catch(()=>null);
      if(!res.ok)throw Object.assign(Error(data?.error||`하네스 엔진 요청 실패(${res.status})`),{code:data?.code||'HARNESS_HTTP_'+res.status});
      return data;
    };
    // 처음은 since=latest로 지금 번호만 받아 옛 알림을 건너뛴다.
    // 오래 기다리기 반복: 첫 구독 때 시작, 구독이 없으면 멈춤, 오류면 1초 쉬고 다시.
    const loop=async()=>{
      if(polling)return;polling=true;
      try{
        while(subs.size&&!gone){
          try{
            const res=await fetch('/api/harness-agent-events?since='+since,{headers:{'x-5e-request':'1'}});
            if(dead(res.status)){gone=true;break;}
            if(!res.ok)throw Error('events '+res.status);
            const data=await res.json();
            if(Number.isFinite(data?.next))since=data.next;readyDone?.();
            for(const ev of data?.events||[])for(const cb of [...subs]){try{cb(ev);}catch{}}
          }catch{await new Promise(r=>setTimeout(r,1000));}
        }
      }finally{polling=false;}
    };
    const onEvent=cb=>{subs.add(cb);void loop();return()=>{subs.delete(cb);};};
    return {call,onEvent};
  }
  const geminiAgent=createGeminiHarnessAgent();
  const codexAgentBase=()=>{const d=window.fiveEDesktop?.harnessAgent;if(d?.call)return d;return webAgent||=webAgentClient();};
  // 12-11: 대화 공급자 Antigravity(설치판에서 agy acp) · DeepSeek(공식 API, 키는 이 기기에만).
  // 쓸 수 없으면(웹판·agy 없음·키 없음) 막다른 경고 대신 설정 › 연결을 열어 거기서 이어 하게 한다.
  const deepseekAgent=createDeepSeekHarnessAgent();
  const needSetup=(message,code)=>({call:async payload=>{if(payload?.action==='start'){openConnectSettings();throw Object.assign(Error(message),{code});}return {ok:true};},onEvent:()=>()=>{}});
  const openConnectSettings=service=>{try{win.dispatchEvent(new CustomEvent('5e:open-settings',{detail:{page:'connect',service}}));}catch{}};
  const antigravityAgentBase=()=>{const d=window.fiveEDesktop?.antigravityAgent;return d?.call?d:needSetup('Antigravity는 설치판 5E에서만 쓸 수 있어요. 설정 › 연결을 열었어요 — 다른 대화 AI를 고르거나 설치판에서 다시 보내 주세요.','ANTIGRAVITY_DESKTOP_ONLY');};
  // 12-11: Claude — 내 맥의 Claude Code(설치판, 본인 구독으로 로그인한 공식 CLI) 또는 본인 Anthropic API 키. 5E는 토큰을 읽지 않는다.
  const claudeApiAgent=createClaudeHarnessAgent();
  const claudeCodeAgentBase=()=>{const d=window.fiveEDesktop?.claudeAgent;
    if(!d?.call)return needSetup('내 맥의 Claude Code로 쓰는 방식은 설치판 5E에서만 돼요. 설정 › 연결을 열었어요 — 「Anthropic API 키」 방식을 고르거나 설치판에서 다시 보내 주세요.','CLAUDE_DESKTOP_ONLY');
    return {call:payload=>d.call(payload?.action==='start'?{...payload,claudeModel:payload.claudeModel||getClaudeModel()}:payload),onEvent:d.onEvent};};
  const claudeAgentBase=()=>getClaudeMode()==='code'?claudeCodeAgentBase():hasClaudeApiKey()?claudeApiAgent:needSetup('Anthropic API 키가 없어요. 설정 › 연결을 열었어요 — 키를 넣은 뒤 같은 말을 다시 보내 주세요.','CLAUDE_API_AUTH');
  // 설정을 덮어쓰지 않고 요청마다 사용 가능한 첫 연결을 고른다.
  async function resolveProfile(order,image=false,withImages=false){
    if(!Array.isArray(order)||!order.length)return {};
    const raw=window.fiveEDesktop||window.fiveEWebAI;
    let status;
    for(const model of order){
      const auto=model==='default';
      let provider;
      if(auto){
        const p=getAiProvider();
        provider=image?(useGeminiImage()?'gemini':'codex'):
          ['deepseek','claude','antigravity'].includes(p)?p:useGeminiText()?'gemini':'codex';
      }else if(image){
        provider=GEMINI_IMAGE_MODEL_CHOICES.includes(model)?'gemini':model==='codex'?'codex':null;
      }else{
        provider=model.startsWith('agy:')?'antigravity':['sonnet','opus','haiku'].includes(model)?'claude':
          ['gemini','gemini-3.8-flash'].includes(model)?'gemini':
          ['gpt-6-luna','gpt-6-astra','gpt-6.1-sol'].includes(model)?'codex':
          model==='deepseek'?'deepseek':typeof raw?.models==='function'?'codex':null;
      }
      if(!provider)continue;
      if(provider==='gemini'&&!await verifiedProvider('gemini',getGeminiApiKey()))continue;
      if(provider==='deepseek'&&!await verifiedProvider('deepseek',getDeepSeekApiKey()))continue;
      if(provider==='claude'&&getClaudeMode()!=='code'&&!await verifiedProvider('claude',getClaudeApiKey()))continue;
      if(provider==='claude'&&!(getClaudeMode()==='code'?window.fiveEDesktop?.claudeAgent?.call:hasClaudeApiKey()))continue;
      if(provider==='antigravity'){
        if(withImages)continue;
        const agent=window.fiveEDesktop?.antigravityAgent;
        if(!agent?.call || !(await agent.call({action:'status'}).catch(()=>null))?.loggedIn)continue;
      }
      if(provider==='codex'){
        if(!raw)continue;
        status??=await Promise.resolve(raw?.status?.()).catch(()=>null);
        if(status?.login?.loggedIn!==true)continue;
        if(!image&&!auto&&typeof raw.models==='function'){
          const catalog=await Promise.resolve(raw.models()).catch(()=>null);
          const items=catalog?.data||catalog;
          const match=Array.isArray(items)&&items.find(x=>!x.hidden&&(x.model||x.id)===model);
          if(!match||match.inputModalities?.length&&!match.inputModalities.includes('text'))continue;
          if(match.inputModalities?.length&&!match.inputModalities.includes('image')&&withImages)continue;
        }
      }
      if(auto)return {};
      if(image){
        if(provider==='codex'&&!raw?.send)continue;
        const overrides=new Map([[AI_IMAGE_PROVIDER_STORAGE,provider],[GEMINI_IMAGE_MODEL_STORAGE,model]]);
        if(!raw)overrides.set(AI_PROVIDER_STORAGE,'gemini');
        const storage={getItem:key=>overrides.get(key)??localStorage.getItem(key)};
        return {bridge:wrapDesktopWithGemini(raw,{storage})};
      }
      return {provider,model:provider==='codex'?model:null,
        antigravityModel:provider==='antigravity'?model.slice(4):undefined,
        claudeModel:provider==='claude'?model:undefined,
        geminiModel:provider==='gemini'&&model!=='gemini'?model:undefined};
    }
    throw Object.assign(Error('사용할 모델이 없습니다. 설정 › 연결에서 AI를 확인해 주세요.'),{code:'PROFILE_UNAVAILABLE'});
  }
  const agentBase=(requested)=>{const p=requested||getAiProvider();
    if(requested==='codex')return codexAgentBase();
    if(requested==='gemini')return geminiAgent;
    if(p==='claude')return claudeAgentBase();
    if(p==='antigravity')return antigravityAgentBase();
    if(p==='deepseek')return hasDeepSeekKey()?deepseekAgent:needSetup('DeepSeek API 키가 없어요. 설정 › 연결을 열었어요 — 키를 넣은 뒤 같은 말을 다시 보내 주세요.','DEEPSEEK_AUTH');
    return useGeminiText()?geminiAgent:codexAgentBase();};
  // 12-09: 대화(conversation)마다 시작할 때의 에이전트를 기억해 tool-reply·interrupt를 같은 쪽으로 보낸다(도중에 공급자를 바꿔도 끊기지 않게).
  const startGate=createAgentStartGate(resolveProfile);
  const agentByConversation=new Map();
  const agentFor=payload=>{const conv=String(payload?.conversation||'default');
    if(payload?.action==='start'){const a=agentBase(payload.provider);agentByConversation.delete(conv);agentByConversation.set(conv,a);while(agentByConversation.size>64)agentByConversation.delete(agentByConversation.keys().next().value);return a;}
    return agentByConversation.get(conv)||agentBase();};
  let geminiUnsub=null,codexUnsub=null,deepseekUnsub=null,antigravityUnsub=null,claudeApiUnsub=null,claudeCodeUnsub=null;
  // Claude Code가 차례 중에 로그인 필요·없음으로 끝나면 설정 › 연결을 열어 이어 하게 한다.
  const claudeCodeEvent=event=>{if(event?.kind==='done'&&/^CLAUDE_(LOGIN|MISSING)$/.test(event.code||''))openConnectSettings();send({action:'agent-event',event});};
  const agentSubscribe=(requested)=>{
    if(!geminiUnsub){try{geminiUnsub=geminiAgent.onEvent(event=>send({action:'agent-event',event}))||(()=>{});}catch{geminiUnsub=null;}}
    if(!deepseekUnsub){try{deepseekUnsub=deepseekAgent.onEvent(event=>send({action:'agent-event',event}))||(()=>{});}catch{deepseekUnsub=null;}}
    if(!claudeApiUnsub){try{claudeApiUnsub=claudeApiAgent.onEvent(event=>send({action:'agent-event',event}))||(()=>{});}catch{claudeApiUnsub=null;}}
    if(!claudeCodeUnsub&&window.fiveEDesktop?.claudeAgent?.onEvent){try{claudeCodeUnsub=window.fiveEDesktop.claudeAgent.onEvent(claudeCodeEvent)||(()=>{});}catch{claudeCodeUnsub=null;}}
    if(!antigravityUnsub&&window.fiveEDesktop?.antigravityAgent?.onEvent){try{antigravityUnsub=window.fiveEDesktop.antigravityAgent.onEvent(event=>send({action:'agent-event',event}))||(()=>{});}catch{antigravityUnsub=null;}}
    if((requested==='codex'||(!requested&&!useGeminiText()&&!['antigravity','deepseek','claude'].includes(getAiProvider())))&&!codexUnsub){try{codexUnsub=codexAgentBase().onEvent(event=>send({action:'agent-event',event}))||(()=>{});}catch{codexUnsub=null;}}
  };
  win.addEventListener('5e:ai-provider-changed',updateConnections);
  win.addEventListener('focus',()=>{if(frame.isConnected&&win.fiveEDesktop)void updateConnections()});
  win.addEventListener('message',async e=>{
    if(!fromFrame(e))return;const m=e.data;
    if(m.action==='ready'){send({action:'theme',...theme(),desktop:!!window.fiveEDesktop,providerLabel:providerSummary(),profileLabels:profileLabels(),connected:{}});void updateConnections();return;}
    if(m.action==='reference-browser'){
      try{
        const bridge=win.fiveEDesktop?.referenceBrowser;
        const payload={op:m.op,url:m.url};
        if(m.op==='bounds'){
          const box=frame.getBoundingClientRect(),r=m.rect;
          const x=box.left+r.x,y=box.top+r.y;
          if(tool||doc.elementFromPoint(x+r.width/2,y+r.height/2)!==frame)payload.op='hide';
          else payload.rect={x,y,width:Math.min(r.width,box.right-x),height:Math.min(r.height,box.bottom-y)};
        }
        const result=bridge?await bridge(payload):{unsupported:true};
        send({action:'reference-result',requestId:m.requestId,result});
      }catch(error){send({action:'reference-result',requestId:m.requestId,error:error.message});}
      return;
    }
    if(m.action==='model-connections'){openConnectSettings(m.service);return;}
    if(m.action==='profile-limits'){
      let limits;
      try{limits=(await window.fiveEDesktop?.account?.())?.limits}catch{}
      const values=limits?.rateLimits||limits;
      const result=[values?.primary,values?.secondary].map(v=>Number.isFinite(v?.usedPercent)?Math.max(0,Math.min(100,Math.round(100-v.usedPercent))):null);
      send({action:'profile-limits-ready',requestId:m.requestId,result});return;
    }
    if(m.action==='turn'){try{send({action:'turn-ready',requestId:m.requestId,result:await turn(m)});}catch(error){const n=need(error);send({action:'turn-ready',requestId:m.requestId,error:error.message,code:error.code||aiErrorCode(error),cancelled:!!error.cancelled,need:n,opened:n&&!/^(solve|figure-check):/.test(m.scope)?openConnection():false});}return;}
    if(m.action==='agent'){try{
      if(m.payload.action==='interrupt'&&startGate.interrupt(m.payload)){
        send({action:'agent-ready',requestId:m.requestId,result:{ok:true}});return;
      }
      if(m.payload.action==='start'){
        const choice=await startGate.choose(m.payload);
        delete m.payload.antigravityModel;delete m.payload.provider;delete m.payload.claudeModel;delete m.payload.geminiModel;
        Object.assign(m.payload,choice);
        const images=m.payload.images??[];
        if(!Array.isArray(images)||images.length>6||images.some(data=>typeof data!=='string'||data.length>6000000||!/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(data))){
          throw Error('첨부 그림은 PNG, JPEG, WebP 형식으로 최대 6장까지 보낼 수 있어요.');
        }
        if(images.length&&['deepseek','antigravity'].includes(choice.provider||getAiProvider())){
          throw Object.assign(Error('이 모델에는 그림을 보낼 수 없어요. 이미지 입력을 지원하는 모델을 선택해 주세요.'),{code:'PROFILE_UNAVAILABLE'});
        }
      }
      agentSubscribe(m.payload.provider);send({action:'agent-ready',requestId:m.requestId,result:await agentFor(m.payload).call(m.payload)});}
      catch(error){if(!m.payload.models?.length&&/^(ANTIGRAVITY|CLAUDE)_(MISSING|LOGIN)$/.test(error?.code||''))openConnectSettings();send({action:'agent-ready',requestId:m.requestId,error:{message:String(error?.message||error),code:error?.code||null}});}return;}
    // 12-14: 화면이 최상위 model·effort를 주면 출제 하네스가 그 모델·노력으로만 돌린다(대체 없음). 실패 code를 같이 돌려 화면이 다음 순위를 고르게 한다.
    if(m.action==='author'){try{const h=await authoring();const result=await h.request(m.packet,{requestId:m.requestId,model:m.model,effort:m.effort,onProgress:p=>send({action:'author-progress',requestId:m.requestId,progress:p})});send({action:'author-ready',requestId:m.requestId,result});}
      catch(error){const n=need(error);send({action:'author-ready',requestId:m.requestId,error:error.message||String(error),code:error.code||aiErrorCode(error)||'',cancelled:!!error.cancelled,need:n,opened:n&&!String(m.scope).startsWith('solve:')?openConnection():false});}return;}
    if(m.action==='evidence'){try{send({action:'evidence-ready',requestId:m.requestId,result:await fetchEvidence(m.request)});}catch(error){send({action:'evidence-ready',requestId:m.requestId,result:{available:false,results:[],warning:error.message}});}return;}
    if(m.action==='cancel'){controllers.get(m.requestId)?.abort();try{(await authoring()).cancel(m.requestId);}catch{}return;}
    if(m.action==='figure-restore-labels'){
      const controller=new AbortController();controllers.set(m.requestId,controller);
      try{
        const bridge=base();
        const {restoreHarnessLabels}=await import('./harness-label-restore.js?v=1.7.0-four-session-integration');
        const result=await restoreHarnessLabels({data:m.data,readImageText:bridge?.readImageText?.bind(bridge),signal:controller.signal});
        send({action:'figure-ready',requestId:m.requestId,result});
      }catch(error){send({action:'figure-ready',requestId:m.requestId,error:error.message,cancelled:controller.signal.aborted});}
      finally{controllers.delete(m.requestId);}
      return;
    }
    if(m.action==='figure'){const start=Date.now(),feature=m.kind==='graph'?'graph':'image';try{
        const phases=[];
        const mark=({phase})=>{if(phases.length<64)phases.push({phase,ms:Date.now()-start});};
        const {bridge}=m.kind==='graph'?{}:await resolveProfile(m.images,true);
        mark({phase:'provider'});
        let r=await figure172(m,bridge,mark),fellBack=false;
        if(!r){
          mark({phase:'fallback'});
          const en=bridge?(await import('./exampool-figure-engines.js?v=1.7.0-four-session-integration')).createFigureEngines({base:()=>bridge}):await engines();
          if(m.kind==='graph'){r=await en.graph({qid:m.qid,description:m.description,mustNot:m.mustNot||[]});fellBack=m.graphMode!=='object';}
          else r=await en.image({qid:m.qid,prior:m.prior||null,description:m.description,mustNot:m.mustNot||[]});
        }
        mark({phase:'done'});recordFeature(feature,'ok',{ms:Date.now()-start});
        // graph: 옛 객체 그래프의 원본(exam 「그래프 편집」이 쓰는 것) · graphPlan: 새 그림 그래프의 설계값 · fellBack: 그림 그래프를 원했지만 새 엔진이 못 그려 객체 그래프로 그림.
        send({action:'figure-ready',requestId:m.requestId,result:{data:r.data,width:r.width,height:r.height,engine:r.engine||null,ms:Date.now()-start,phases,warning:r.warning||null,scenes:r.scenes||null,graph:r.graph||null,graphPlan:r.graphPlan||null,imageEdit:r.imageEdit||null,fellBack}});}
      catch(error){recordFeature(feature,error?.cancelled?'stop':'fail',{ms:Date.now()-start,reason:failureReason(error)});send({action:'figure-ready',requestId:m.requestId,error:aiErrorText(error),code:error?.code||aiErrorCode(error),cancelled:!!error?.cancelled});}return;}
    // 11-28: 하네스의 객체 그래프를 5E 그래프 편집기로 고친다(exam과 같은 editGraph). 편집기 창은 하네스 위에 뜬다(.modal-overlay). 닫으면 cancelled.
    if(m.action==='figure-edit-graph'){try{const en=await engines();const r=await en.editGraph(m.graph);
        send({action:'figure-ready',requestId:m.requestId,...(r?{result:{data:r.data,width:r.width,height:r.height,engine:r.engine||'native-graph',graph:r.graph||null,edited:true}}:{cancelled:true})});}
      catch(error){send({action:'figure-ready',requestId:m.requestId,error:aiErrorText(error),code:error?.code||aiErrorCode(error),cancelled:!!error?.cancelled});}return;}
    if(m.action==='color-mode'){if(m.mode==='next')win.fiveEColorNext();else pickColor(m.mode);return;}
    // 하네스 문서에서 누른 앱 공통 키(12-11 A21) — 본체 표대로 돌린다.
    if(m.action==='global-key'){win.fiveEGlobalShortcut?.(String(m.id||''));return;}
    if(m.action==='find-items'){findWait.get(m.requestId)?.(Array.isArray(m.items)?m.items:[]);findWait.delete(m.requestId);return;}
    // 1.8.0(A01): 이름 칸 메뉴 · 하네스 키(⌘, ⌘/ ⌃⌘F)는 앱 공통 메뉴 한 벌(app-common-menu.js)로 — 「⋯」와 같은 동작.
    // 웹 로그인 창은 이름 칸을 기준으로 연다.
    const meRect=()=>{try{return frame.contentDocument.getElementById('bMe').getBoundingClientRect();}catch{return null;}};
    if(m.action==='common'){runCommon(String(m.id||''),{anchor:meRect});return;}
    if(m.action==='settings'){if(m.which==='shortcuts')runCommon('help');else runCommon('settings',m.page?{page:String(m.page)}:{});return;}
    if(m.action==='connect'){runCommon('connect',{anchor:meRect});return;}
    if(m.action==='fullscreen'){runCommon('fullscreen');return;}
    if(m.action==='bug'){runCommon('bug');return;}
    // 12-10 밤(N-02~06): 하네스 옆줄 「클립보드」 → 본체 5E 클립보드(띠·크게)를 연다. 받는 쪽은 본체 클립보드(5e:clipboard-toggle). 키는 ⌥V 하나(12-11 A04).
    if(m.action==='clipboard'){win.dispatchEvent(new CustomEvent('5e:clipboard-toggle',typeof m.open==='boolean'?{detail:{open:m.open}}:undefined));return;}
    // 12-11 개편-E: 접힌 옆줄(레일) 단추 설명 — 레일 밖 오른쪽에 한두 줄(최대 260). 하네스 칸이 레일 폭일 때도 갇히지 않게 이 창에 그린다.
    if(m.action==='rail-tip'){let t=doc.getElementById('hx-railtip');if(!m.tip||!m.tip.name){if(t)t.hidden=true;return;}
      if(!t){t=doc.createElement('div');t.id='hx-railtip';t.setAttribute('role','tooltip');doc.body.append(t);}
      t.replaceChildren();const head=doc.createElement('div');head.className='rt-h';const b=doc.createElement('b');b.textContent=String(m.tip.name).slice(0,80);if(m.tip.brand)b.className='rt-brand';head.append(b);
      if(m.tip.kbd){const k=doc.createElement('kbd');k.textContent=String(m.tip.kbd).slice(0,16);head.append(k);}t.append(head);
      if(m.tip.desc){const d=doc.createElement('div');d.className='rt-d';d.textContent=String(m.tip.desc).slice(0,200);t.append(d);}
      const fr=frame.getBoundingClientRect();t.style.left=Math.round(fr.left+(Number(m.right)||0)+10)+'px';t.style.top=Math.round(fr.top+(Number(m.top)||0)+(Number(m.height)||0)/2)+'px';t.hidden=false;return;}
    if(m.action==='side-width'){const w=Math.max(40,Math.min(400,Number(m.width)||SIDE_W));root.style.setProperty('--hx-sw',w+'px');setTimeout(()=>{refreshLook();refit();},120);return;}
    // 12-10 밤(N-01·N-12): 하네스 메뉴·찾기가 열린 동안만 하네스 칸을 창 전체로(바탕 투명). 닫히면 옆줄 폭으로.
    if(m.action==='wide'){root.classList.toggle('hx-wide',!!m.on&&!!tool);return;}
    if(m.action==='tool'){
      openTool(m.tool);
      if(m.tool==='image' && pendingImage){
        const reveal=pendingImage; pendingImage=null;
        send({action:'image-seen'});
        reveal();
      }
      return;
    }
    if(m.action==='home'){closeTool();return;}
    if(m.action==='open-project'){win.dispatchEvent(new CustomEvent('5e:project-open',{detail:{name:String(m.name||'시험지.5e'),bytes:new Uint8Array(m.bytes)}}));openTool('exam',{already:true});return;}
    if(m.action==='library'){await openLibrary();return;}
  });
  // 라이브러리(옆줄 단추·⌥⌘L 같은 길, 12-11 A05·A20): 고른 자료를 하네스 대화로 보낸다.
  // 1.8.0(B03): 열려 있던 도구는 그대로 두고 그 위(옆줄 오른쪽 본문)에 연다. 닫으면 그 도구로 돌아간다 — 도구가 없었으면 대화로.
  async function openLibrary(){try{const {openPdfReferencePicker}=await import('./pdf-library/reference-picker.js?v=1.7.0-four-session-integration');
        const prev=tool;if(!prev)openTool('image',{silent:true});
        await openPdfReferencePicker({onAdd:r=>{send({action:'library-picked',items:[{data:r.dataUrl||r.src,name:String(r.name||'라이브러리 자료').slice(0,200)}]});closeTool();return ['harness'];},onAddMany:list=>{send({action:'library-picked',items:list.map(r=>({data:r.dataUrl||r.src,name:String(r.name||'').slice(0,200)}))});closeTool();return list.map(()=>'harness');},onStatus:()=>{},onClose:()=>{if(!prev)closeTool();else{if(tool!==prev)openTool(prev,{already:true});send({action:'tool-opened',tool:prev});}},bindClose:()=>{}});}
      catch(error){send({action:'library-picked',items:[],error:error.message});closeTool();}}
  win.fiveEHarnessLibrary=()=>{void openLibrary();};
  // 12-14 개편안 「exam」: exam 세션 목록의 「이어하기」 — 하네스가 그 대화를 열고(openById → home) 도구 칸을 닫는다.
  win.fiveEHarnessOpenSession=id=>{if(typeof id!=='string'||!id||!frame.contentWindow)return false;send({action:'open-session',id});return true;};
  // 12-11 개편 1절: library·clipboard는 겹 창으로 열리지만 옆줄 고른 표시는 다른 도구와 같게 — 열림을 지켜보고 하네스 옆줄에 알린다.
  let picked={lib:null,clip:null};
  const pickNow=()=>{const lo=doc.querySelector('.unified-library-overlay');const lib=!!lo&&!lo.hidden&&lo.dataset.modalMotionState!=='closing';const clip=!!doc.querySelector('section.cbs.show');
    if(lib!==picked.lib||clip!==picked.clip){picked={lib,clip};send({action:'side-pick',lib,clip});}};
  const pickWatched=new WeakSet();let pickRaf=0;const queuePick=()=>{if(!pickRaf)pickRaf=requestAnimationFrame(()=>{pickRaf=0;pickNow();});};
  const watchPick=()=>{for(const el of doc.querySelectorAll('.unified-library-overlay,section.cbs'))if(!pickWatched.has(el)){pickWatched.add(el);new MutationObserver(queuePick).observe(el,{attributes:true,attributeFilter:['hidden','class','data-modal-motion-state']});}queuePick();};
  new MutationObserver(watchPick).observe(doc.body,{childList:true});frame.addEventListener('load',()=>{picked={lib:null,clip:null};watchPick();});
  // 본체 5E 클립보드에서 카드를 끄는 동안 하네스에도 놓을 칸(대화 입력칸·그림 칸) 점선을 보인다(12-11 A04).
  doc.addEventListener('5e:quote-questions',e=>{
    if(!Array.isArray(e.detail?.items)||!e.detail.items.length)return;
    if(tool)closeTool();
    e.detail.accepted=true;
    send({action:'quote-questions',items:e.detail.items});
  });
  doc.addEventListener('5e:clip-to-chat',e=>send({action:'clip-to-chat',ids:e.detail.ids}));
  doc.addEventListener('5e:clip-drag',e=>send({action:'clip-drag',count:Number(e.detail?.count)||0}));
  // ⌘K 찾기(본체 하나, 12-11 A09)에 하네스의 대화(시험지)·문항·하네스 기능을 넣는다. 하네스가 0.8초 안에 답하지 않으면 빈 목록.
  const findWait=new Map();
  (win.fiveEFindSources ||= []).push({
    items:()=>new Promise(resolve=>{const requestId=crypto.randomUUID();findWait.set(requestId,resolve);send({action:'find-items',requestId});setTimeout(()=>{if(findWait.delete(requestId))resolve([]);},800);}),
    run:id=>{send({action:'find-run',id});},
  });
  // 하네스 옆줄 접기 ⌘B(12-11 A18): 본체·exam·hwp에 초점이 있어도(글 입력 중이 아니면) 옆줄을 접고 편다. 도구를 연 동안만(첫 화면은 하네스 문서가 받음).
  win.fiveEHarnessToggleSide=()=>{if(tool)send({action:'key',key:'side'});};
  // ── 도구 오가기 ──
  // 1.8.0(A16): 경로 칸은 표시만 — 도구를 바꾸거나 돌아가는 길은 옆줄·⌥⌘0~3. 누르는 단추를 두지 않는다.
  // 12-11 개편 1-3절: 도구는 어느 시험지의 것이 아니다 — 「새 시험지 / image」의 시험지 이름을 빼고 도구 이름만.
  const crumb=doc.createElement('div');crumb.id='hx-crumb';
  crumb.innerHTML='<b></b>';crumb.setAttribute('aria-label','지금 보는 곳');doc.body.append(crumb);
  const paintCrumb=()=>{root.classList.toggle('hx-exam',tool==='exam');root.classList.toggle('hx-hwp',tool==='hwp');if(tool==='hwp')hookHwpStatus();crumb.querySelector('b').textContent=tool||'';const hd=doc.querySelector('.app-shell-header');const lb=root.dataset.mode==='lite'&&doc.querySelector('.app-shell-header .canvas-toolbar');const lbg=lb&&getComputedStyle(lb).backgroundColor;crumb.style.background=(lbg&&lbg!=='rgba(0, 0, 0, 0)'?lbg:null)||(hd&&getComputedStyle(hd).backgroundColor)||'var(--ds-bar,#0d1117)';crumb.classList.toggle('lite',root.dataset.mode==='lite');
    if(!tool){crumb.classList.toggle('dim',false);return;}const sw=parseFloat(getComputedStyle(root).getPropertyValue('--hx-sw'))||SIDE_W,{h,right}=toolHead();
    crumb.style.width=right?Math.max(120,Math.round(right-sw))+'px':'';crumb.style.height=Math.max(40,h)+'px';queueDim();};
  // 도구 칸이 늦게 그려지거나(첫 exam) 창·옆줄 폭이 바뀌면 다시 잰다.
  // 12-10 밤(D-03): 도화지 배율은 옆줄 없는 창 폭으로 한 번 정해져, 하네스로 image를 열거나 창·옆줄 폭이 바뀌면 캔버스 칸보다 커서 잘렸다.
  // 그때마다 image의 「기본 보기」(배율 메뉴의 기본값과 같은 맞춤)를 다시 부른다. 손으로 배율·위치를 바꾼 뒤에는 건드리지 않는다.
  let userView=false;const markUser=()=>{userView=true;};
  doc.getElementById('canvas')?.addEventListener('wheel',markUser,{passive:true});
  doc.querySelector('.canvas-zoom')?.addEventListener('click',e=>{if(e.isTrusted)markUser();},true);
  win.addEventListener('keydown',e=>{const mod=e.metaKey||e.ctrlKey;if((mod&&['Equal','Minus','Digit0','NumpadAdd','NumpadSubtract'].includes(e.code))||(e.shiftKey&&!mod&&!e.altKey&&['Digit1','Digit2'].includes(e.code)))markUser();},true);
  const refit=()=>{if(userView||tool!=='image')return;doc.querySelector('[data-canvas-zoom="default"]')?.click();};
  const refreshLook=()=>{if(!tool)return;watchHead();const fh=doc.querySelector('body>.app-footer')?.getBoundingClientRect().height;if(fh>12)root.style.setProperty('--hx-fh',Math.round(fh)+'px');paintCrumb();send({action:'theme',...theme()});};
  let lookT=0;win.addEventListener('resize',()=>{clearTimeout(lookT);lookT=setTimeout(()=>{refreshLook();refit();},200);});
  // 12-11(g7): 왼쪽 칸 손잡이로 폭만 바꾸면 창 크기가 그대로라 경로 칸이 옛 폭에 남아 「image ⌄」가 삐져나오거나 Pro/Lite를 덮었다 → 이름 칸 크기를 지켜본다.
  let roT=0;const headRO=win.ResizeObserver?new win.ResizeObserver(()=>{if(!tool)return;clearTimeout(roT);roT=setTimeout(paintCrumb,60);}):null;
  const watchHead=()=>{if(headRO)for(const el of doc.querySelectorAll('.app-shell-header .toolbar-history,#rhwp-exam-workspace .exam-top-cell'))headRO.observe(el);};
  win.addEventListener('5e:color-mode-change',()=>setTimeout(paintCrumb,50));
  // 12-09: 하네스가 화면 전체를 덮는 동안 뒤에 남은 출제·조판 칸은 Tab·포커스가 닿지 않게 inert로 둔다(도구를 열면 다시 풂).
  const coverSurfaces=on=>{for(const id of ['exampool-sheet-workspace','rhwp-exam-workspace']){const el=doc.getElementById(id);if(el)el.inert=on;}};
  // 12-10: Lite에서는 출제·조판으로 가는 전환이 조용히 버려져, 「지금 도구」에는 exam·hwp가 뜨는데 화면은 그림에 남았다.
  // ⌥⌘2·⌥⌘3과 같이 「정식판에서 됩니다」 안내를 거치고, Pro로 바꿨을 때만 이어서 연다.
  const LITE_WHAT={exam:'5E_exam 문항 만들기',hwp:'한글 시험지(5E_hwp)'};
  const lite=()=>doc.documentElement.dataset.mode==='lite';
  // 설정 › exam·hwp 「열기」가 하네스 사이드바를 남긴 채 도구를 열게.
  win.fiveEHarnessOpenTool=name=>openTool(name);
  function openTool(name,opts={}){
    if(!['image','exam','hwp'].includes(name))return;
    if(name!=='image'&&!opts.already&&lite()){
      void Promise.resolve(win.fiveERequirePro?.(LITE_WHAT[name])??false).then(ok=>{if(ok&&!lite())openToolNow(name,opts);});
      return;
    }
    openToolNow(name,opts);
  }
  function openToolNow(name,{silent=false,already=false}={}){
    tool=name;switchUntil=performance.now()+4000;coverSurfaces(false);root.classList.add('harness-tool');paintCrumb();
    if(!already&&name!=='image')win.fiveEAppSwitch?.(name);
    if(name==='image')win.fiveEAppSwitch?.('image');
    send({action:'theme',...theme()});
    if(!silent)send({action:'tool-opened',tool:name});
    setTimeout(hookFrames,1500);setTimeout(hookFrames,6000);
    for(const ms of [400,1500,3500,6000])setTimeout(()=>{if(tool===name)refreshLook();},ms);
    if(name==='image')for(const ms of [120,700])setTimeout(refit,ms);
  }
  function closeTool(){tool=null;root.classList.remove('harness-tool','hx-wide','hx-exam','hx-hwp');coverSurfaces(true);send({action:'tool-closed'});}
  // 본체 쪽에서 도구를 바꾸면(본체 초점의 ⌥⌘1~3·머리줄 이름 단추) 하네스 옆줄 골라짐·경로 칸도 따라간다(N-09).
  // 하네스가 막 연 전환은 끝날 때까지(최대 4초) 기다렸다가 본다 — 첫 exam 열기는 칸이 늦게 나타난다.
  let switchUntil=0,followT=0;
  const liveApp=()=>{const on=el=>el?.hidden===false&&!el.classList.contains('app-leaving');if(on(doc.getElementById('exampool-sheet-workspace')))return 'exam';if(on(doc.getElementById('rhwp-exam-workspace')))return 'hwp';return 'image';};
  const follow=()=>{clearTimeout(followT);followT=setTimeout(()=>{if(!tool)return;if(performance.now()<switchUntil&&liveApp()!==tool){follow();return;}const now=liveApp();if(now===tool)return;
    tool=now;paintCrumb();send({action:'theme',...theme()});send({action:'tool-opened',tool:now});for(const ms of [400,1500,3500])setTimeout(()=>{if(tool===now)refreshLook();},ms);},250);};
  const watched=new WeakSet();
  const watchSurfaces=()=>{for(const id of ['exampool-sheet-workspace','rhwp-exam-workspace']){const el=doc.getElementById(id);if(el&&!watched.has(el)){watched.add(el);new MutationObserver(follow).observe(el,{attributes:true,attributeFilter:['hidden','class']});}}};
  let owSeen=null;
  // Pro↔Lite를 바꾸면 머리줄 왼칸이 달라진다 — 경로 칸·윗줄 높이를 다시 잰다(D-09).
  new MutationObserver(()=>{if(tool)setTimeout(refreshLook,80);else send({action:'theme',...theme()});}).observe(root,{attributes:true,attributeFilter:['data-mode']});
  watchSurfaces();new MutationObserver(()=>{watchSurfaces();const ow=doc.querySelector('.ow-back');if(ow&&ow!==owSeen){owSeen=ow;new MutationObserver(()=>{if(tool)queueDim();}).observe(ow,{attributes:true,attributeFilter:['hidden']});}if(tool)queueDim();}).observe(doc.body,{childList:true});
  // ⌥⌘0: 하네스 첫 화면으로
  const homeKey=e=>{if((e.metaKey||e.ctrlKey)&&e.altKey&&e.code==='Digit0'){e.preventDefault();closeTool();frame.contentWindow?.focus();}};
  doc.addEventListener('keydown',homeKey);
  // 12-10 밤(N-14): 본체(도구 화면)에 초점이 있어도 하네스 공통 단축키가 먹게 한다. 본체·AI 창·hwp가 먼저 쓴 키(defaultPrevented)는 건드리지 않는다.
  // ⌘K 찾기·⌘, 등 앱 공통 키는 js/global-shortcuts.js, ⌘S·⌘O·⌘\(본체 두 패널 접기)는 본체 것이라 넘기지 않는다.
  doc.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.isComposing||e.repeat)return;const mod=e.metaKey||e.ctrlKey;if(!mod)return;
    if(doc.querySelector('dialog[open]'))return;
    const editable=!!e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
    let what='';
    // 화면 색·라이브러리·찾기 등 앱 공통 키는 js/global-shortcuts.js가, 클립보드 ⌥V는 clipboard-view.js가 받는다(12-11 A03·A04). 여기는 하네스만의 ⌘N(새 대화).
    if(!e.shiftKey&&!e.altKey&&e.code==='KeyN')what='new';
    if(!what)return;e.preventDefault();
    send({action:'key',key:what});});
  // 11-25 완주 1: exam·hwp 칸(iframe) 안에 포커스가 있으면 ⌥⌘0이 본창까지 오지 않아 하네스로 못 돌아왔다 → 도구 칸 문서에도 단다(같은 출처만).
  // 12-10 밤(E-19): exam 안에서 뜬 창의 가림막이 exam 머리줄까지 덮으면, 본체 위에 따로 얹힌 경로 칸도 같이 흐리게 한다.
  let dimRaf=0;
  const checkDim=()=>{dimRaf=0;let on=false;if(tool==='exam'){try{const f=doc.querySelector('#exampool-sheet-workspace iframe'),d=f?.contentDocument,hd=d?.querySelector('header.top,.top');
      const cr=crumb.getBoundingClientRect(),fr=f.getBoundingClientRect();if(hd){const el=d.elementFromPoint(Math.max(1,cr.right-fr.left+24),Math.round(hd.getBoundingClientRect().height/2));on=!!el&&!hd.contains(el);}}catch{}}
    // 본체 위에 뜬 오브젝트 창(.ow-back) 가림막도 같은 층 문제(D-01) — 열려 있으면 흐리게.
    if(!on&&tool){const ow=doc.querySelector('.ow-back');on=!!ow&&!ow.hidden&&ow.getBoundingClientRect().width>0;}
    crumb.classList.toggle('dim',on);};
  const queueDim=()=>{if(!dimRaf)dimRaf=requestAnimationFrame(checkDim);};
  const hooked=new WeakSet();const hookFrames=()=>{for(const f of doc.querySelectorAll('#exampool-sheet-workspace iframe,#rhwp-exam-workspace iframe')){try{const d=f.contentDocument;if(d&&!hooked.has(d)){hooked.add(d);d.addEventListener('keydown',homeKey);
    if(f.closest('#exampool-sheet-workspace')&&d.body)new MutationObserver(queueDim).observe(d.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','class']});
    const st=f.closest('#exampool-sheet-workspace')&&d.getElementById('status');if(st){const copy=()=>{tStat.textContent=st.textContent;if(st.dataset.error)tStat.dataset.error=st.dataset.error;else delete tStat.dataset.error;};copy();new MutationObserver(copy).observe(st,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['data-error']});}}}catch{}}};
  win.fiveEHarness={open:()=>{closeTool();host.hidden=false;},frame};
  void import('./tool-area-fullscreen.js?v=1.7.0-four-session-integration').then(m=>m.installToolAreaFullscreen(doc));
  return {host,frame};
}
