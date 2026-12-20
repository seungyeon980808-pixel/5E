import {examModels} from './model/exam-models.js';
import {modelOrder} from './model/stage-routing.js';
import {bindModelPicker,displayModel,pickerStyle} from './model-picker.js';
import {TEXT_MODELS,IMAGE_MODELS,DEPTH_LABELS,EFFORT_PAIRS_DEFAULT,DEFAULT_DEPTH,PROFILE_STORAGE_KEY,extraModelLabel} from './model-catalog.js';
import {hoverMenu,installBounce,setupFlow,refreshFlow} from './review-ui.js';
// 프로필별로 연결한 모델 순위와 추론 노력 두 단계를 저장한다.
// 히트맵과 화살표 끝의 색을 같은 반지름과 색상 정지점으로 계산한다.
const palette=[[237,85,94],[250,143,75],[247,211,99],[86,195,162],[93,151,234]];
const rx=290/264,ry=262/198,start=.08,step=.25;
const gradient=palette.map((c,k)=>'rgb('+c.join(' ')+') '+Math.round((start+k*step)*100)+'%').join(',');
const pos=[[[48,151],[96,112]],[[35,69],[49,21]],[[164,152],[242,133.93]],[[155,70],[232,10.39]]];
function endpoint(mode,level){
  const [x,v]=pos[mode][level],y=v*198/190;
  const radius=Math.hypot((1-x/264)/rx,y/198/ry);
  const t=Math.max(0,Math.min(palette.length-1,(radius-start)/step));
  const k=Math.min(palette.length-2,Math.floor(t));
  const rgb=palette[k].map((c,j)=>Math.round(c+(palette[k+1][j]-c)*(t-k)));
  return {x,y,tone:'rgb('+rgb.join(' ')+')'};
}
const style=`
.plane{touch-action:none;user-select:none}
.plane button{cursor:grab}.plane button:active{cursor:grabbing}
.usageLine{display:grid;grid-template-columns:2fr repeat(3,1fr);align-items:center;padding:7px 0;border-bottom:1px solid var(--ds-line);font-variant-numeric:tabular-nums}
.usageLine>:not(:first-child){text-align:right}
.quota,.route{padding:10px 0;border-bottom:1px solid var(--ds-line);line-height:1.75}
.explain,.quota div{color:var(--ds-ink-2);font-size:12px;line-height:1.7}
.options button{color:var(--ds-soft-ink)}
.paper .options{height:34px}.paper .modes{margin:7px 0}
.modes{align-items:center;flex-wrap:wrap}.modes select{min-width:0;max-width:26%;font-size:12px}
:host{--a:var(--ds-check);--on:var(--ds-soft-ink);--wash:var(--ds-selected);--weak:var(--ds-hover);color:var(--ds-ink)}
*{box-sizing:border-box}button,select{cursor:pointer;color:inherit;background:none;border:0;padding:0;font:inherit}
.flex{display:flex;gap:10px;align-items:center}.sp{flex:1}.stats{position:relative}
.paper{position:absolute;left:23px;top:24px;width:644px;height:306px;border-radius:14px;background:var(--ds-raise);border:1px solid var(--ds-line);box-shadow:0 6px 20px #10152210;letter-spacing:-.28px;font:13px/1.55 "IBM Plex Sans KR",-apple-system,"Apple SD Gothic Neo",sans-serif;padding:0 20px}
.scene{width:690px;height:352px;transform-origin:0 0;position:absolute;left:0;top:0}
.tabs{height:48px;display:flex;align-items:center;gap:22px;border-bottom:1px solid var(--ds-line);color:var(--ds-ink-3)}
.tabs button{height:48px;position:relative}.tabs button.current{border-bottom:2px solid var(--a);font-weight:600;color:var(--ds-ink)}.tabs .config{color:var(--on);font-weight:500}.tabs button:hover{text-decoration:underline;text-underline-offset:5px}
.both{display:grid;grid-template-columns:325px 1fr;gap:22px;padding-top:12px}.plot{position:relative;width:325px;height:214px}.plane{position:absolute;left:47px;top:12px;width:264px;height:176px;display:grid;grid-template-columns:1fr 1fr;overflow:hidden;border-radius:8px;box-shadow:inset 0 0 0 1px var(--ds-line);background:radial-gradient(ellipse 95px 70px at var(--x) var(--y),color-mix(in srgb,var(--a) 22%,transparent),transparent),var(--weak)}
.plane:before,.plane:after{position:absolute;content:"";background:var(--ds-line);pointer-events:none}.plane:before{left:50%;top:0;width:1px;height:100%}.plane:after{top:50%;height:1px;width:100%;left:0}
.plane button{font-size:0;color:transparent;position:relative;z-index:2}.plane button:hover{background:var(--ds-hover)}.plane button.active{background:none}
.plane svg{position:absolute;inset:0;width:100%;height:100%;z-index:3;pointer-events:none}
.y,.x{position:absolute;color:var(--ds-ink-3);font-size:12px;text-align:center}.y{left:0;top:100px;transform:translateY(-50%);width:39px}.x{bottom:0;left:47px;width:264px}
.about{margin:12px 0 0 16px;min-height:202px;display:flex;flex-direction:column;gap:4px}.about h3{font-size:18px;letter-spacing:-.6px;margin:0;line-height:26px}.about p{margin:0;color:var(--ds-ink-2);font-size:13.5px;line-height:1.65;word-break:keep-all}.k{font-size:12px;color:var(--on)}
.stats{background:var(--weak);border-radius:8px;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--a) 14%,transparent);padding:6px 12px;margin-top:1px}.metric{display:flex;align-items:center;justify-content:space-between;height:26px;color:var(--ds-ink-3);font-size:12px}.metric b{color:var(--ds-ink);font:550 14px/1.2 -apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif;letter-spacing:-.23px}.metric:last-child b{font-size:13px}.metric i{display:inline-block;width:10px;height:4px;border-radius:1px;vertical-align:3px;margin-right:3px}
.modes{display:flex;gap:6px;margin:10px 0}.modes button{padding:4px 10px;border-radius:6px;color:var(--ds-ink-2)}.modes button.current{background:var(--wash);color:var(--on);font-weight:600}
.effort{margin-top:auto;gap:6px}.effort button{padding:3px 10px;border-radius:6px;font-size:12px;color:var(--ds-ink-3)}.effort button.current{background:var(--wash);color:var(--on);font-weight:600}
.rank{display:grid;grid-template-columns:84px 1fr 1fr 92px;gap:15px;align-items:center;height:38px;border-bottom:1px solid var(--ds-line);font-size:13px}.rank.first{height:26px;font-size:12px;color:var(--ds-ink-3)}.rank select,.end select{width:100%;appearance:auto;background:transparent;color:var(--ds-ink);padding:3px 0}.end{margin-top:10px;font-size:12px;color:var(--ds-ink-3)}.end select{width:auto;font-size:13px}

.heat .both{--a:var(--h);--on:var(--ds-profile-ink)}
.heat .plane{background:var(--ds-raise);isolation:isolate}
.heat .plane:before{inset:0;width:auto;height:auto;background:radial-gradient(ellipse ${rx*100}% ${ry*100}% at 100% 0% in srgb,${gradient});opacity:var(--strength)}
.heat .plane:after{inset:0;height:auto;background:linear-gradient(90deg,transparent calc(50% - .5px),#68758955 0 calc(50% + .5px),transparent 0),linear-gradient(transparent calc(50% - .5px),#68758955 0 calc(50% + .5px),transparent 0),radial-gradient(ellipse 100px 78px at var(--x) var(--y),color-mix(in srgb,var(--h) 32%,transparent),transparent)}
.heat .both{grid-template-columns:307px 1fr;gap:28px;padding:0 0 12px}
.plot{width:100%;height:288px;display:grid;grid-template-columns:43px repeat(2,1fr);grid-template-rows:40px 198px 30px 20px}
.heat .plane{position:relative;inset:auto;width:100%;height:198px;grid-area:2/2/3/4;border-radius:14px}
.plot .x,.plot .y{position:static;transform:none;align-self:center;width:auto}
.plot .x{grid-area:4/2/5/4}.plot .y{grid-area:2/1;padding-right:12px}
.modeLabel{font-size:12px;color:var(--ds-ink-2);white-space:nowrap;position:relative}
.modeLabel.current{color:var(--on);font-weight:650;text-decoration:underline;text-underline-offset:5px}
.heat .about{margin:40px 0 0;min-height:198px;height:198px;padding:13px 16px;gap:4px;border-radius:14px;background:linear-gradient(125deg,color-mix(in srgb,var(--h) 9%,var(--ds-raise)),color-mix(in srgb,var(--h) var(--tint),var(--ds-raise)));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--h) 33%,transparent)}
.about h3{font-size:17px;line-height:24px}.about p{font-size:13px;line-height:20px;min-height:40px}
.heat .stats{background:none;box-shadow:none;padding:0;margin-top:auto}
.heat .metric{color:var(--ds-ink-2)}.heat .metric:last-child b{font-size:14px}
.about .effort{margin-top:2px;border:1px solid color-mix(in srgb,var(--h) 34%,transparent);border-radius:8px;padding:3px;gap:3px}
.effort button{flex:1;height:26px;padding:0;font-size:12px;color:var(--ds-ink-2)}
.effort button.current,.power button.current{background:color-mix(in srgb,var(--h) 24%,transparent);color:var(--on)}
.effort button.current:before{content:'✓ ';font-weight:600}
.plane button i{opacity:0;position:absolute;font:500 12px var(--ds-font);color:var(--ds-ink)}
.plane button i:first-child{left:18px;bottom:14px}.plane button i:last-child{right:18px;top:14px}
.plane button:hover i,.plane button:focus-visible i{opacity:1}
.plane button[data-deep="1"] i:last-child,.plane button[data-deep="0"] i:first-child{text-decoration:underline;text-underline-offset:4px;font-weight:700}
.plane button:hover{background:linear-gradient(36.87deg,#ffffff26 49.5%,#34436050 50%,transparent 50.5%)}
.plane:has(button:hover) svg{opacity:.25}
.plane svg{stroke:var(--on);fill:var(--on);transition:opacity .12s}
.power{display:grid;grid-template-columns:84px 1fr 1fr;gap:15px;align-items:center;margin:12px 0;font-size:12px}
.power>div{display:flex;align-items:center;justify-content:space-between;background:var(--ds-hover);border-radius:8px;padding:4px}
.power button{padding:4px 8px;border-radius:6px}.power button.current{color:var(--ds-soft-ink);background:var(--ds-selected)}
.power small{display:block;font-size:11px}.power select{background:none}
summary{cursor:pointer;padding:8px 0;color:var(--ds-soft-ink)}
.paper{padding-bottom:10px}
.rank select{min-width:0}.rank select.depth{appearance:auto;border:1px solid var(--ds-line);border-radius:8px;padding:5px 6px;font-size:12.5px}.once{grid-template-columns:84px 1fr}
@container (max-width:590px){.heat .both{display:block}.heat .plot{width:min(307px,100%)}.heat .about{margin:10px auto;max-width:360px}.power{grid-template-columns:1fr 1fr;gap:4px}.power>span{grid-column:1/-1}.power button{padding:3px}.power small{font-size:10px}}
.paper{container-type:inline-size;position:relative;top:auto;left:auto;width:100%;height:auto;min-height:306px}
.options{display:flex;align-items:center;gap:12px;color:var(--ds-ink-2);height:42px;font-size:12px}
.options label{display:flex;align-items:center;gap:5px}
select{background:var(--ds-raise);color:var(--ds-ink)}
@container (max-width:590px){.both{display:block}.plot{margin:auto;max-width:100%}.about{margin:0 0 12px;height:auto;gap:8px}.modes{flex-wrap:wrap}.tabs{gap:10px}.paper{padding:0 10px}.rank{grid-template-columns:52px 1fr 1fr 72px;gap:6px}summary{cursor:pointer;padding:8px 0;color:var(--ds-soft-ink)}
.paper{padding-bottom:10px}
.rank select{min-width:0}.end,.options{flex-wrap:wrap;height:auto;padding:8px 0}.plane,.x{width:calc(100% - 47px)}.modeLabel{font-size:10px}.effortRow{flex-wrap:wrap}}
`;
const $=id=>document.getElementById(id),names=['일상 대화','수업 구상','문항 출제','문항 설계·검토'],keys=['빠른 응답','근거 대조','반복 수정','정밀 검토'],colors=['은은하게','보통','선명하게'],
models=[TEXT_MODELS.map(m=>m[1]),IMAGE_MODELS.map(m=>m[1])],depth=[...DEPTH_LABELS],effortPairsDefault=EFFORT_PAIRS_DEFAULT,effortLabels=['보통','심층'];
// 모델 표는 설정 › 기능별 설정과 함께 쓰는 model-catalog.js 하나에서 온다(이름은 실제 버전).
const ids=[TEXT_MODELS.map(m=>m[0]),IMAGE_MODELS.map(m=>m[0])];
// 1.8.0: 연결 확인된 공급자의 모델만 추천·순위·실행에 허용. 모델 → 공급자 대응표.
let connected={};
const providerOf=[TEXT_MODELS.map(m=>m[2]),IMAGE_MODELS.map(m=>m[2])];
function isAvailable(j,n){
  if(!valid(j,n))return false;
  const p=n===0?connected.defaults?.[j]:providerOf[j][n];
  if(p==='antigravity'&&n)return !!connected.antigravity&&!!connected.agyCatalog?.includes(ids[j][n].slice(4));
  if(j===0&&n&&p==='codex'&&!ids[j][n].startsWith('gpt-')&&!examModels(connected.catalog||[]).includes(ids[j][n]))return false;
  if(!p||!connected[p]||(j===0&&n>=fixedCount&&!connected.catalog))return false;
  if(p==='codex'&&j===1)return !!connected.image;
  return !(n&&p==='codex'&&connected.catalog&&!connected.catalog.includes(ids[j][n]));
}
function availableOrder(a,j){
  return a[j].filter(n=>isAvailable(j,n));
}
const desc=[
 ['자료를 빠르게 찾아 핵심만 정리합니다.','여러 자료를 대조하고 근거가 다른 부분까지 짚습니다.'],
 ['단원과 차시에 맞춰 수업 흐름과 활동을 제안합니다.','교과서와 성취기준을 대조하고 활동별 근거까지 확인합니다.'],
 ['문항 초안을 만들고 피드백을 반영합니다.','조건과 선지를 하나씩 검토하고 오답이 나오는 이유까지 확인합니다.'],
 ['성취기준에 맞춰 문항을 설계하고 정답을 확인합니다.','별도 풀이로 정답을 검증하고 조건 누락과 복수 정답까지 점검합니다.']
];
const storageKey=PROFILE_STORAGE_KEY;
const valid=(j,n)=>Number.isInteger(n)&&!!ids[j][n];
const defaults=DEFAULT_DEPTH.map(d=>[[0],[0],d]);
let effortPairs=effortPairsDefault.map(p=>[...p]);
// 추천을 적용할 때만 기기 연결 기본값을 다른 공급자로 바꾼다.
const recommended=[
  [[1,5,4],[2,1,4],0],
  [[2,6,1],[1,3,4],2],
  [[2,6,5],[1,4,3],1],
  [[7,3,6],[3,4,1],3]
];
const solverPool=[7,6,5,1,2,3];
let roles={};
const fixedCount=ids[0].length;
// 기존 순위는 숫자로 저장된다. 새 모델도 재시작이나 서버 정렬 변경으로 순서가 바뀌지 않게 한다.
function addCatalog(list){
  if(!Array.isArray(list))return;
  for(const id of list){
    if(typeof id!=='string'||!/^[-a-zA-Z0-9_./:]+$/.test(id)||ids[0].includes(id))continue;
    const label=extraModelLabel(id);
    if(id.startsWith('agy:')){
      solverPool.push(ids[0].length);ids[0].push(id);models[0].push(displayModel(id));providerOf[0].push('antigravity');continue;
    }
    solverPool.push(ids[0].length);
    ids[0].push(id);models[0].push(label);providerOf[0].push('codex');
  }
}
const latest=()=>examModels(connected.catalog||[]).map(id=>ids[0].indexOf(id)).filter(n=>n>0&&isAvailable(0,n));
const canSolve=n=>latest().includes(n)&&isAvailable(0,n)&&!connected.textOnly?.includes(ids[0][n]);
let solverIds=[],confirmSwitch=false;
const usageKey='5e.harness.profileUsage.v1';
function counts(){
  try{return JSON.parse(localStorage.getItem(usageKey))||{}}catch{return {}}
}
export function recordUse(mode,kind,model){
  const usage=counts(),key=[mode,kind,model].join('|');
  usage[key]=(Number(usage[key])||0)+1;
  try{localStorage.setItem(usageKey,JSON.stringify(usage))}catch{}
}
export function stageOrder(order,stage){
  // 본창 저장 직후 iframe의 storage 이벤트보다 전송이 먼저 올 수 있다.
  // 이 요청에만 최신 역할을 읽어 사용 중인 순위 편집 상태는 건드리지 않는다.
  let current=roles;
  try{current=JSON.parse(localStorage.getItem(storageKey))?.roles||{};}catch{}
  const allowed=latest().map(n=>ids[0][n]);
  if(!order.length||!allowed.includes(current[stage]))return order;
  return modelOrder(order,current[stage],id=>isAvailable(0,ids[0].indexOf(id)));
}
export function reviewModels(){
  const chosen=solverIds.filter(canSolve);
  if(chosen.length<2)for(const n of latest()){
    if(canSolve(n)&&!chosen.includes(n))chosen.push(n);
    if(chosen.length>=2)break;
  }
  return chosen.map(n=>ids[0][n]);
}
export const modelLabel=(model,j=0)=>models[j][ids[j].indexOf(model)]||'연결 기본값';
export function depthNote(effort){
  return ({
    low:'핵심 사실을 우선 확인하고 간단히 답한다.',
    medium:'근거와 조건을 확인하고 핵심 결론과 이유를 요약한다.',
    high:'원문 근거와 조건을 교차 확인하고 예외와 오류를 점검한 뒤 결론을 요약한다.',
    xhigh:'성취기준, 자료, 조건을 대조하고 독립적인 풀이와 반례로 결론을 재검증한다. 검증 결과와 근거를 요약한다.'
  })[effort]||'';
}
export function allowSwitch(prev,next,column){
  return !confirmSwitch||window.confirm(modelLabel(prev,column)+' 사용 불가 · '+modelLabel(next,column)+' 모델로 전환할까요?');
}
export async function ranked(order,column,attempt,notify){
  if(!order.length)throw Object.assign(Error('설정 › 연결에서 사용할 AI를 연결해 주세요.'),{code:'PROFILE_UNAVAILABLE'});
  for(let n=0;n<order.length;n++){
    const model=order[n];
    if(n){
      const message=modelLabel(order[n-1],column)+' 사용 불가 · '+modelLabel(model,column);
      if(!allowSwitch(order[n-1],model,column))throw Object.assign(Error('모델 전환 취소'),{cancelled:true});
      notify(message+' 모델로 전환합니다.');
    }
    try{return await attempt(model,n)}
    catch(e){
      const reason=[e.code,e.message].join(' ');
      if(n===order.length-1||e.cancelled||e.noRetry||/abort|cancel|interrupted|refusal|safety|거절|중단|취소|안전|생성 금지/i.test(reason)||
         !/PROFILE_UNAVAILABLE|429|5\d\d\b|quota|rate.?limit|overload|capacity|unavailable|auth|login|연결|로그인|한도|과부하|사용량|서비스 오류|모델.*없|model.not.found|resource.exhausted/i.test(reason))throw e;
    }
  }
}
let customized=new Set();
let prefs=structuredClone(defaults), intensity=1;
// 설정 › 기능별 설정이 같은 열쇠를 고치므로 다시 읽을 수 있게 함수로 둔다.
function loadSaved(){try{
  const saved=JSON.parse(localStorage.getItem(storageKey));
  addCatalog(saved?.extraModels);
  roles=saved?.roles||{};
  if(saved?.prefs?.length===4&&saved.prefs.every(a=>depth[a[2]]&&[0,1].every(j=>Array.isArray(a[j])&&valid(j,a[j][0])&&a[j].length<=3&&a[j].every(n=>n==null||valid(j,n))))){
    if(Array.isArray(saved.solvers)&&saved.solvers.length===3&&new Set(saved.solvers).size===3&&saved.solvers.every(n=>solverPool.includes(n)))solverIds=saved.solvers;
    confirmSwitch=saved.confirmSwitch===true;
    prefs=saved.prefs;
    // 예전 저장 형식은 기본 연결 이외의 순위를 지정한 열만 보호한다.
    if(Array.isArray(saved.customized))customized=new Set(saved.customized);
    else prefs.forEach((a,n)=>[0,1].forEach(j=>{if(a[j][0]||a[j].length>1)customized.add(n+'-'+j)}));
    intensity=colors[saved.intensity]?saved.intensity:1;
    if(Array.isArray(saved.effortPairs)&&saved.effortPairs.length===4&&saved.effortPairs.every(p=>Array.isArray(p)&&p.length===2&&p[1]>p[0]&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=3)))effortPairs=saved.effortPairs;
  }
}catch{}}
loadSaved();
function validOverride(a){
  return Array.isArray(a)&&a.length===3&&a.every(Number.isInteger)&&a[0]>=0&&a[1]<=3&&a[0]<a[1]&&(a[2]===0||a[2]===1);
}
function effortLevel(n){return prefs[n][2]>=effortPairs[n][1]?1:0}
export const modes=['chat','lesson','q','exam'];
export function route(mode,direct,effortOverride){
  const idx=Math.max(0,modes.indexOf(mode)),a=prefs[idx];
  const pick=j=>availableOrder(a,j).map(n=>ids[j][n]);
  const eo=validOverride(effortOverride)?effortOverride:null;
  const ei=eo?effortPairs[idx][eo[2]]:a[2];
  const permitted=latest();
  const exam=[...new Set([...a[0].filter(n=>permitted.includes(n)),...permitted])].map(n=>ids[0][n]);
  return {chat:idx>=2?exam:pick(0),images:pick(1),effort:['low','medium','high','xhigh'][ei]??'medium'};
}

export function installProfiles({read,write,notify,loadLimits}){
  const host=document.createElement('div');
  host.id='profileMenu';host.hidden=true;document.body.append(host);
  const root=host.attachShadow({mode:'open'});
  let anchor,i=0,tab=0,home=false;
  let defaultsShown=['Codex','GPT Image'];
  function syncExamModels(){
    const available=latest();
    if(!available.length)return;
    for(const n of [2,3])recommended[n][0]=available.slice(0,3);
    const prioritize=order=>[...new Set([...order.filter(n=>available.includes(n)),...available])].slice(0,3);
    solverIds=prioritize(solverIds).filter(canSolve);
    for(const n of available)if(solverIds.length<3&&canSolve(n)&&!solverIds.includes(n))solverIds.push(n);
    for(const n of [2,3])prefs[n][0]=prioritize(prefs[n][0]);
  }
  function labels(values,conn){
    // 1.8.0: 연결 상태를 받아 모델 필터링에 쓴다
    if(conn&&typeof conn==='object'){connected=conn;addCatalog(conn.catalog?.filter(id=>typeof id==="string"&&(id.startsWith("gpt-")||examModels(conn.catalog).includes(id))));addCatalog(conn.agyCatalog?.map(id=>"agy:"+id))}
    if(!Array.isArray(values)||values.length!==2){syncExamModels();return;}
    defaultsShown=values.map(s=>String(s).replace(/[^a-zA-Z0-9 ._-]/g,'').slice(0,36)
      .replace('gemini-nano-banana-3','Nano Banana 3').replace('gemini-3.8-flash','Gemini Flash'));
    // 처음에는 현재 연결한 공급자 안에서만 추천한다. 직접 지정한 열은 연결 변경에도 보존한다.
    const text=defaultsShown[0].toLowerCase(),image=defaultsShown[1].toLowerCase();
    const gemImage=/gemini|banana/.test(image);
    prefs.forEach((a,n)=>{
      if(!customized.has(n+'-0')){
        if(text==='codex')a[0]=[[5,6,0],[6,7,0],[6,5,0],[7,6,0]][n];
        else if(text.startsWith('claude'))a[0]=[[4,2],[2,3],[2,3],[3,2]][n];
        else if(text.startsWith('gemini')&&text!=='gemini flash')a[0]=n===0?[1,0]:[0,1];
        else a[0]=[0];
      }
      if(!customized.has(n+'-1'))a[1]=gemImage?[[2,1],[1,3],[1,2],[3,1]][n]:[0];
    });
    syncExamModels();
    if(!host.hidden)draw();else refresh();
  }
  function persist(){
    try{localStorage.setItem(storageKey,JSON.stringify({extraModels:ids[0].slice(fixedCount),prefs,roles,intensity,solvers:solverIds,confirmSwitch,customized:[...customized],effortPairs}))}
    catch{notify('모델 설정을 이 기기에 저장하지 못했어요.')}
  }
  function current(){return Math.max(0,modes.indexOf(read(home).mode))}
  function btn(s,action,on,cl=''){return '<button type="button" class="'+cl+(on?' current':'')+'" aria-pressed="'+on+'" data-action="'+action+'">'+s+'</button>'}
  function select(j,r,v){
    const list=j===2?depth:models[j];
    const label=j===2?(r?'심층':'보통')+' 생각 깊이':(r+1)+'순위 '+['대화 모델','이미지 모델'][j];
    const options=list.map((name,n)=>j!==2&&(!isAvailable(j,n)||j===0&&i>=2&&!latest().includes(n))?'':'<option value="'+n+'" '+(j===2&&(r?n===0:n===3)?'disabled ':'')+(n===v?'selected':'')+'>'+name+'</option>').join('');
    const empty=j===2?'':r?'<option value="-1">사용 안 함</option>':options&&v==null?'<option value="-1" disabled selected>연결된 모델 선택</option>':'';
    return '<select aria-label="'+label+'" data-col="'+j+'" data-row="'+r+'" '+(!options?'disabled':'')+'>'+empty+(options||(!empty?'<option>연결 필요</option>':''))+'</select>';
  }
  const override=()=>validOverride(read(home).effortOverride)?read(home).effortOverride:null;
  const levels=n=>[...effortPairs[n],n===current()&&override()?override()[2]:effortLevel(n)];
  function power(n){
    const [lo,hi,sel]=[...effortPairs[n],effortLevel(n)];
    return '<div class="power"><span>추론 노력</span>'+effortLabels.map((name,k)=>{
      const label=(sel===k?'시작 수준':'시작 수준으로 지정');
      return '<div>'+btn(name+'<small>'+label+'</small>','start'+k,k===sel)+select(2,k,k?hi:lo)+'</div>';
    }).join('')+'</div>';
  }
  function profile(){
    const pair=levels(i),sel=drag?.moved?drag.level:pair[2];
    const {x,y,tone}=endpoint(i,sel);
    host.style.setProperty('--h',tone);
    host.style.setProperty('--ds-profile-tone',tone);
    const metrics=['대화 모델','이미지 모델'].map((label,j)=>{
      const id=availableOrder(prefs[i],j)[0];
      return `<div class="metric">${label}<b>${id==null?'연결 필요':id?models[j][id]:defaultsShown[j]}</b></div>`;
    }).join('');
    const labels=[1,3,0,2].map(n=>`<button class="modeLabel ${n===i?'current':''}" data-action="label${n}" style="grid-area:${n%2?1:3}/${n>=2?3:2}">${names[n]}</button>`).join('');
    return `<div class="both">
      <div class="plot"><div class="y">사고<br>깊이</div>${labels}
        <div class="plane" style="grid-template-rows:1fr 1fr;--x:${100*x/264}%;--y:${100*y/198}%">
          ${[1,3,0,2].map(n=>`<button aria-label="${names[n]}" aria-pressed="${n===i}" data-action="mode${n}"><i>보통</i><i>심층</i></button>`).join('')}
          <svg aria-hidden="true" viewBox="0 0 264 198" preserveAspectRatio="none">
            <g transform="translate(1 197) rotate(${Math.atan2(y-197,x-1)*180/Math.PI})">
              <path stroke-width="1.7" d="M0 0H${Math.hypot(x-1,y-197)-9}"/>
              <path stroke="none" transform="translate(${Math.hypot(x-1,y-197)} 0)" d="M0 0L-14 -4L-10 0L-14 4Z"/>
            </g>
          </svg>
        </div><div class="x">작업 전문성</div>
      </div>
      <div class="about">
        <div class="flex"><h3>${names[i]}</h3><span class="sp"></span><span class="k">${keys[i]}</span></div>
        <p>${desc[i][sel]}</p>
        <div class="stats">${metrics}</div>
        <div class="flex effort" role="group" aria-label="추론 노력">${effortLabels.map((s,k)=>btn(s+' · '+depth[pair[k]],'effort'+k,sel===k)).join('')}</div>
      </div></div>`;
  }
  let ranksOpen=false;
  function settings(){
    // 12-14 시안: 1순위 줄 오른쪽에 생각 깊이 하나만 두고, 대체 모델과 보통·심층 짝은 접어 둔다.
    const depthSelect='<select class="depth" data-effort aria-label="생각 깊이">'+depth.map((name,n)=>'<option value="'+n+'"'+(n===prefs[i][2]?' selected':'')+'>'+name+'</option>').join('')+'</select>';
    const rows=[0,1,2].map(r=>`<div class="rank">
      <span>${r+1}순위</span>
      ${[0,1].map(j=>select(j,r,availableOrder(prefs[i],j)[r])).join('')}${r?'':depthSelect}
    </div>`);
    return `<div class="modes">${names.map((s,n)=>btn(s,'mode'+n,i===n)).join('')}</div>
      <div class="rank first"><span>우선순위</span><span>대화 모델</span><span>이미지 모델</span><span>생각 깊이</span></div>
      ${rows[0]}
      <details ${ranksOpen?'open':''}><summary>대체 모델 2·3순위</summary>${rows.slice(1).join('')}
      ${power(i)}<div class="explain">1순위를 쓸 수 없을 때 차례로 씁니다. 보통과 심층은 같은 모델을 사용합니다. 연결한 AI만 표시됩니다.</div></details>`;

  }
  let limits=null;
  function usageView(){
    const usage=counts();
    const total=(mode,kind)=>Object.entries(usage).reduce((sum,[k,v])=>sum+(k.startsWith(mode+'|'+kind+'|')?Number(v)||0:0),0);
    const cells=names.map((s,n)=>`<div class="usageLine"><span>${s}</span>${['chat','image','solve'].map(k=>'<b>'+total(modes[n],k)+'</b>').join('')}</div>`).join('');
    const next=[0,1].map(j=>{

      const order=availableOrder(prefs[current()],j);
      return (j?'이미지':'대화')+' · '+order.map(n=>n?models[j][n]:defaultsShown[j]).join(' → ')+(order.length===1?' · 다음 순위 없음':'');
    });
    const warning=limits?.some(n=>n!==null&&n<=10);
    const remaining=['5시간','주간'].map((s,k)=>s+' '+(limits?.[k]==null?'확인 불가':limits[k]+'% 남음')).join(' · ');
    return `<div class="quota"><strong>Codex${warning?' · 한도 임박':''}</strong>　${remaining}
      <div>Gemini · Claude · DeepSeek　잔여 한도 확인 불가</div></div>
      <div class="route">${names[current()]}<br>${next.join('<br>')}</div>
      <div class="usageLine"><span>이 기기 누적</span><span>대화</span><span>이미지</span><span>풀이</span></div>${cells}
      <p class="explain">완료된 응답과 생성 결과를 건수로 표시합니다. 토큰이나 결제 금액은 포함하지 않습니다.</p>`;
  }
  function reviewOptions(){
    return '<div class="modes"><b>독립 풀이</b>'+solverIds.map((v,k)=>
      '<select aria-label="풀이 '+(k+1)+'순위" data-solver="'+k+'">'+(!canSolve(v)?'<option value="-1" disabled selected>지정 안 됨</option>':'')+''+solverPool.filter(canSolve).map(n=>'<option value="'+n+'" '+(v===n?'selected':'')+'>'+models[0][n]+'</option>').join('')+'</select>').join('')+'</div><div class="explain">그림을 읽을 수 있는 두 모델로 따로 풀고 실패하면 3순위를 사용합니다.</div>';
  }
  function policy(){
    return `<div class="options"><button data-action="recommend">이 모드 추천 순위 적용</button><span class="sp"></span>
      <label><input type="checkbox" id="confirmSwitch" ${confirmSwitch?'checked':''}>다음 모델로 전환하기 전 확인</label></div>
      <div class="explain">추천 대화 · ${availableOrder(recommended[i],0).map(n=>models[0][n]).join(' → ')}<br>
      추천 이미지 · ${availableOrder(recommended[i],1).map(n=>models[1][n]).join(' → ')}<br>
      생각 깊이 · Codex는 추론 설정, 다른 모델은 검토 지침으로 적용됩니다.</div>
      ${i===3?reviewOptions():''}`;
  }
  // 드래그 도중에는 미리보기만 바꾸고 놓을 때 한 번만 저장한다.
  function choose(n,level){
    const pair=levels(n);
    write(home,{mode:modes[n],effortOverride:[pair[0],pair[1],level]});
    i=current();
  }
  let drag=null;
  root.addEventListener('pointermove',e=>{
    const tile=e.target.closest('.plane button');if(!tile)return;
    const r=tile.getBoundingClientRect();
    tile.dataset.deep=Number((e.clientX-r.x)/r.width>(e.clientY-r.y)/r.height);
  });
  root.addEventListener('pointerdown',e=>{
    const plane=e.target.closest('.plane');
    if(!plane||e.button!==0||!e.isPrimary)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,rect:plane.getBoundingClientRect(),moved:false};
  });
  host.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4)return;
    if(!drag.moved)host.setPointerCapture(e.pointerId);
    drag.moved=true;
    const r=drag.rect,n=(e.clientX>=r.left+r.width/2?2:0)+(e.clientY<r.top+r.height/2?1:0);
    const level=Number((e.clientX-r.left)*2/r.width-(n>=2?1:0)>(e.clientY-r.top)*2/r.height-(n%2?0:1));
    if(n!==i||level!==drag.level){drag.level=level;i=n;draw()}
  });
  window.addEventListener('pointerup',e=>{
    if(drag?.id!==e.pointerId)return;
    const {moved,level}=drag;drag=null;
    if(moved){choose(i,level);draw()}
  });
  window.addEventListener('pointercancel',()=>{if(drag){drag=null;i=current();draw()}});
  function position(){
    if(host.hidden)return;
    const ar=anchor.getBoundingClientRect();

    const ref=home?document.querySelector('.hcomp'):document.querySelector('.composer .box');
    const rr=ref&&ref.offsetWidth?ref.getBoundingClientRect():ar;
    const center=rr.left+rr.width/2;
    const centeredWidth=2*Math.min(center-8,innerWidth-center-8);
    host.style.width=Math.min(644,innerWidth-16,Math.max(330,centeredWidth))+'px';
    const chatEl=home?null:anchor.closest('.chat');
    const bottom=Math.min(innerHeight,document.querySelector('.foot')?.getBoundingClientRect().top||innerHeight);
    const above=ar.top-16,below=bottom-ar.bottom-16;
    host.style.maxHeight=Math.max(100,above,below)+'px';
    const h=host.getBoundingClientRect().height,w=host.offsetWidth;
    let left=rr.left+(rr.width-w)/2;
    if(chatEl){const cr=chatEl.getBoundingClientRect();if(cr.width>=w+16)left=Math.max(cr.left+8,Math.min(cr.right-w-8,left))}
    host.style.left=Math.max(8,Math.min(innerWidth-w-8,left))+'px';
    host.style.top=Math.max(8,above>=h||above>=below?ar.top-h-8:ar.bottom+8)+'px';
  }
  function draw(){
    const previous=root.querySelector('.catalog')?.dataset;
    const existing=root.querySelector('details');
    if(existing)ranksOpen=existing.open;
    const dark=document.documentElement.dataset.theme!=='light';
    const h=dark?'#6f8cb5':'#4d6c96';
    host.style.setProperty('--h',h);
    host.style.setProperty('--strength',dark?[.19,.31,.43][intensity]:[.32,.51,.67][intensity]);
    host.style.setProperty('--tint',['12%','21%','28%'][intensity]);
    const options='<div class="options"><label>색 농도<select id="tone">'+colors.map((s,n)=>'<option '+(n===intensity?'selected':'')+'>'+s+'</option>').join('')+'</select></label></div>';
    root.innerHTML='<style>'+style+pickerStyle+'</style><div class="heat"><div class="paper"><div class="tabs">'+btn('프로필','tab0',tab===0)+btn('사용량','tab3',tab===3)+'<span class="sp"></span>'+btn('모드별 기본값','tab2',tab===2,'config')+'</div>'+(tab===0?profile():tab===3?usageView():settings()+policy()+options)+'</div></div>';
    bindModelPicker(root,{ids,providerOf,connected,position,previous,connect:service=>{
      close();window.parent.postMessage({channel:'5e-harness',action:'model-connections',service},location.protocol==='file:'?'*':location.origin);
    }});
    const more=root.querySelector('details');
    if(more)more.ontoggle=()=>{if(more.isConnected){ranksOpen=more.open;position()}};
    position();refresh();
  }
  root.addEventListener('click',e=>{
    const action=e.target.closest('button')?.dataset.action;if(!action)return;
    const n=+action.at(-1);
    if(action==='recommend'){
      prefs[i]=structuredClone(recommended[i]);for(const j of [0,1]){const order=availableOrder(prefs[i],j);prefs[i][j]=order.length?order:[0]}effortPairs[i]=[...effortPairsDefault[i]];customized.add(i+'-0');customized.add(i+'-1');persist();notify(names[i]+' 추천 순위를 적용했습니다.');
    }else if(action.startsWith('tab')){
      tab=n;i=current();
      if(tab===3){
        limits=null;
        void loadLimits().then(v=>{limits=v;if(!host.hidden&&tab===3)draw()}).catch(()=>{});
      }
    }
    else if(action.startsWith('start')){prefs[i][2]=effortPairs[i][n];persist()}
    else if(action.startsWith('effort'))choose(current(),n);
    else if(tab===0){
      const tile=e.target.closest('.plane button');
      const r=tile?.getBoundingClientRect();
      choose(n,r&&e.detail?Number((e.clientX-r.x)/r.width>(e.clientY-r.y)/r.height):levels(n)[2]);
    }else i=n;
    draw();root.querySelector('[data-action="'+action+'"]')?.focus({preventScroll:true});
  });
  root.addEventListener('change',e=>{
    const el=e.target,j=+el.dataset.col,r=+el.dataset.row,v=+el.value;
    if(el.dataset.effort!==undefined){
      // 시작 수준 하나를 고르면 보통·심층 짝이 그 값을 품도록 맞춘다(model-catalog.js setModeDepth와 같은 규칙).
      const pair=effortPairs[i];
      if(v>=pair[1]){pair[1]=v;if(pair[0]>=v)pair[0]=v-1}else if(v!==pair[1])pair[0]=v;
      if(pair[0]<0){pair[0]=0;pair[1]=Math.max(pair[1],1)}
      prefs[i][2]=v;persist();draw();root.querySelector('[data-effort]')?.focus({preventScroll:true});return;
    }
    if(el.dataset.solver!==undefined){
      const k=+el.dataset.solver,prev=solverIds.indexOf(v);
      if(prev>=0)solverIds[prev]=solverIds[k];
      solverIds[k]=v;
    }else if(el.id==='confirmSwitch')confirmSwitch=el.checked;
    else if(el.id==='tone')intensity=el.selectedIndex;
    else if(j===2){
      if((r===0&&v===3)||(r===1&&v===0))return draw();
      const pair=[...effortPairs[i],effortLevel(i)];
      pair[r]=v;
      if(pair[0]>=pair[1])pair[1-r]=v+(r?-1:1);
      {effortPairs[i]=pair.slice(0,2);prefs[i][2]=pair[pair[2]]}
    }
    else{
      customized.add(i+'-'+j);
      if(v!==-1&&(!isAvailable(j,v)||j===0&&i>=2&&!latest().includes(v)))return draw();
      const row=prefs[i][j]=availableOrder(prefs[i],j),old=row.indexOf(v);
      if(old===0&&row[r]==null){notify('먼저 1순위를 다른 모델로 바꿔 주세요.')}
      else{if(old>=0)row[old]=row[r]??null;row[r]=v<0?null:v}
    }
    persist();draw();
    root.querySelector(el.id?'#'+el.id:'[data-col="'+j+'"][data-row="'+r+'"]')?.focus({preventScroll:true});
  });
  function close(){root.querySelector('.catalog')?.remove();drag=null;host.hidden=true;anchor?.setAttribute('aria-expanded','false')}
  function refresh(){
    for(const isHome of [true,false]){
      const {mode}=read(isHome),n=Math.max(0,modes.indexOf(mode));
      const b=$(isHome?'homeModel':'workModel');
      const eo=read(isHome).effortOverride;
      const level=validOverride(eo)?eo[2]:effortLevel(n);
      const preview=drag?.moved&&home===isHome;
      b.style.setProperty('--ds-profile-tone',preview?endpoint(i,drag.level).tone:endpoint(n,level).tone);
      const label=document.createElement('span'),pair=document.createElement('span');
      label.textContent=names[n];pair.className='hx-pair';
      pair.textContent=[0,1].map(j=>{
        const id=availableOrder(prefs[n],j)[0];
        return (id==null?'연결 필요':id?models[j][id]:defaultsShown[j]).replace(/^Claude /,'');
      }).join(' · ');
      b.replaceChildren(label,pair);
      b.title='모드별 모델 설정 · '+[0,1].map(j=>{const id=availableOrder(prefs[n],j)[0];return id==null?'연결 필요':id?models[j][id]:defaultsShown[j]}).join(' / ');
      refreshFlow($(isHome?'homeAsk':'workAsk'),read(isHome).flow);
    }
  }
  for(const isHome of [true,false]){
    const b=$(isHome?'homeModel':'workModel');
    hoverMenu(b,host,()=>!host.hidden&&anchor===b,focus=>{
      $(isHome?'homeAskMenu':'workAskMenu')?.hidePopover();
      close();anchor=b;home=isHome;i=current();tab=0;
      host.hidden=false;b.setAttribute('aria-expanded','true');draw();
      if(focus)root.querySelector('.tabs .current').focus({preventScroll:true});
    },close);
    setupFlow($(isHome?'homeAsk':'workAsk'),flow=>{close();write(isHome,{flow});refresh()});
  }
  // 설정 › 기능별 설정은 바깥 문서에서 같은 열쇠를 고친다. 바뀌면 다시 읽어 단추와 열린 창을 맞춘다.
  window.addEventListener('storage',e=>{
    if(e.key!==storageKey)return;
    customized=new Set();effortPairs=effortPairsDefault.map(p=>[...p]);prefs=structuredClone(defaults);loadSaved();syncExamModels();
    if(!host.hidden)draw();else refresh();
  });
  document.addEventListener('pointerdown',e=>{if(!host.hidden&&e.target!==host&&!anchor?.contains(e.target))close()},true);
  document.addEventListener('keydown',e=>{if(!host.hidden&&e.key==='Escape'){e.stopPropagation();const back=root.querySelector('.catalog .back');if(back)back.click();else{close();anchor.focus()}}},true);
  window.addEventListener('resize',position);
  const sc=$('scroll');
  installBounce(sc);

  return {refresh,close,labels};
}
