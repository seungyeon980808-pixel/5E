// 1.8.0 하네스: 화면(assets/harness/app.js)이 고른 「명시 모델」 하나로 글 한 차례를 돌린다.
// - 명시 모델을 기본 모델·같은 계열 모델로 몰래 바꾸지 않는다. 쓸 수 없으면 실패하고(PROFILE_UNAVAILABLE),
//   다음 순위로 넘길지는 화면이 정한다.
// - Codex 모델: 이 기기 Codex 목록에 정확히 같은 이름이 있어야 하고, 고른 추론 노력을 그 모델이 받아야 한다.
//   전역 대화 설정이 Gemini여도 Gemini 래퍼를 거치지 않고 Codex로 보낸다.
// - Gemini(gemini·gemini-*): Gemini 키로 그 모델에 고정한다(전역 설정을 덮어쓰지 않고 이 요청에만).
// - Claude(opus·sonnet·haiku): 설치판에서 Claude Code 방식이면 내 맥 Claude Code, 아니면 본인 Anthropic API 키.
//   다른 모델이 답했다는 신호(Claude Code 경고·API 응답 model)가 오면 결과를 쓰지 않고 실패한다(MODEL_MISMATCH).
// - Antigravity(agy:<모델 ID>): 설치판 agy. 그림을 보낼 수 없어 첨부 그림이 있으면 실패한다.
import {createTaskBridge} from './ai-task-workspaces.js?v=1.7.0-four-session-integration';
import {readAIModelCatalog} from './ai-model-capabilities.js?v=1.7.0-four-session-integration';
import {wrapDesktopWithGemini,hasGeminiKey,getGeminiTextModel,AI_PROVIDER_STORAGE,AI_TEXT_PROVIDER_STORAGE,GEMINI_TEXT_MODEL_STORAGE} from './gemini-provider.js?v=1.7.0-four-session-integration';
import {aiErrorText} from './ai-error-copy.js?v=1.7.0-four-session-integration';
import {callClaude,claudeApiModelId,getClaudeApiKey,hasClaudeApiKey,getClaudeMode,CLAUDE_MODEL_CHOICES} from './claude-harness-agent.js?v=1.8.0-harness';

export const EXPLICIT_TURN_TIMEOUT=300000;
const IMAGE=/^data:image\/(png|jpeg|webp);base64,/;
// 하네스 노력 단계(low·medium·high·xhigh) → Claude Code --effort(low·medium·high·max). xhigh는 Claude의 가장 높은 단계 max.
const CLAUDE_EFFORTS=Object.freeze({low:'low',medium:'medium',high:'high',xhigh:'max',max:'max'});
const GEMINI_EFFORTS=Object.freeze(['low','medium','high','xhigh']);
const MISMATCH=/^요청한 모델\(/;

export function unavailable(message,extra={}){return Object.assign(Error(message),{code:'PROFILE_UNAVAILABLE',...extra});}
/** 'default'·빈 값은 명시 모델이 아니다(기존 기본 연결 길). */
export function explicitModel(model){const m=typeof model==='string'?model.trim():'';return m&&m!=='default'?m:null;}
export function modelProvider(model){
  const m=explicitModel(model);if(!m)return null;
  if(/^agy:\S+$/.test(m))return 'antigravity';
  if(CLAUDE_MODEL_CHOICES.includes(m))return 'claude';
  if(m==='gemini'||/^gemini-[\w.-]+$/.test(m))return 'gemini';
  if(m==='deepseek'||m.startsWith('deepseek-'))return 'deepseek';
  return 'codex';
}
/** Claude 노력: 모르는 값은 기본값(medium)으로 바꾸지 않고 실패한다. 없으면 undefined(연결의 기본값). */
export function claudeEffort(effort){
  if(effort==null||effort==='')return undefined;
  const e=CLAUDE_EFFORTS[String(effort)];if(!e)throw unavailable(`Claude는 추론 노력 ${effort}을(를) 지원하지 않습니다.`);return e;
}
/** Codex 목록에서 정확히 같은 모델만 고른다(계열 대체 없음). 노력을 주면 그 모델이 받아야 한다. */
export function catalogSelection(catalog,model,effort,{withImages=false}={}){
  let entries;try{entries=readAIModelCatalog(catalog);}catch(error){throw unavailable(`${model} 모델 목록을 받지 못했습니다: ${error.message}`,{cause:error});}
  const entry=entries.find(x=>x.model===model);
  if(!entry)throw unavailable(`이 기기의 Codex 모델 목록에 ${model}이(가) 없습니다.`);
  const row=(Array.isArray(catalog)?catalog:catalog?.data||[]).find(x=>(x?.model||x?.id)===model);
  const inputs=Array.isArray(row?.inputModalities)&&row.inputModalities.length?row.inputModalities:null;
  if(inputs&&!inputs.includes('text'))throw unavailable(`${model}은(는) 글 입력을 받지 않습니다.`);
  if(withImages&&inputs&&!inputs.includes('image'))throw unavailable(`${model}에는 그림을 보낼 수 없습니다.`);
  const want=effort==null||effort===''?null:String(effort);
  if(want&&!entry.efforts.includes(want))throw unavailable(`${model}은(는) 추론 노력 ${want}을(를) 지원하지 않습니다.`);
  const chosen=want||(entry.efforts.includes(entry.defaultEffort)?entry.defaultEffort:entry.efforts[0])||null;
  return {model,effort:chosen,serviceTier:entry.defaultServiceTier??null};
}

let seq=0;
const conversationName=()=>`xm-${Date.now().toString(36)}-${(++seq).toString(36)}-${Math.random().toString(36).slice(2,6)}`;
const cancelled=()=>Object.assign(Error('요청을 취소했습니다.'),{cancelled:true});
/** 하네스 에이전트 계약({call, onEvent})으로 도구 없는 한 차례를 돌려 답 글을 받는다. 차례마다 새 대화를 쓰고 끝나면 잊는다. */
export function agentTurn(agent,payload,{signal,timeout=EXPLICIT_TURN_TIMEOUT}={}){
  const conversation=payload.conversation||conversationName();
  return new Promise((resolve,reject)=>{
    let turnId=null,text='',done=false;const early=[];
    const later=fn=>{Promise.resolve().then(fn).catch(()=>{});};
    const stop=()=>later(()=>agent.call({action:'interrupt',conversation}));
    const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);try{off?.();}catch{}signal?.removeEventListener('abort',abort);
      // 끝난 차례만 잊는다(일하는 중인 대화는 잊기를 거절한다). keepRunning은 이 판단에만 쓰는 표시.
      if(!error?.keepRunning)later(()=>agent.call({action:'forget',conversation}));if(error)delete error.keepRunning;error?reject(error):resolve(value);};
    const handle=e=>{
      if(e.turnId&&turnId&&e.turnId!==turnId)return;
      if(e.kind==='item'&&e.phase==='started'&&e.itemType==='agentMessage')text='';
      else if(e.kind==='delta'&&typeof e.text==='string')text+=e.text;
      else if(e.kind==='tool'&&e.callId)later(()=>agent.call({action:'tool-reply',conversation,callId:e.callId,ok:true,result:{text:payload.text}}));
      else if(e.kind==='warning'&&MISMATCH.test(String(e.message||''))){stop();finish(Object.assign(Error(String(e.message)+' 요청한 모델이 아니어서 결과를 쓰지 않았습니다.'),{code:'MODEL_MISMATCH',keepRunning:true}));}
      else if(e.kind==='done'){
        if(e.status==='completed')finish(null,text);
        else if(e.status==='interrupted')finish(cancelled());
        else finish(Object.assign(Error(e.error||`AI 요청이 끝나지 못했습니다(${e.status}).`),{code:e.code||''}));
      }};
    const off=agent.onEvent?.(e=>{if(done||String(e?.conversation||'')!==conversation)return;if(!turnId){early.push(e);return;}handle(e);});
    const abort=()=>{stop();finish(Object.assign(cancelled(),{keepRunning:true}));};
    const timer=setTimeout(()=>{stop();finish(Object.assign(Error('AI 응답이 너무 오래 걸려 중단했습니다.'),{code:'HARNESS_TURN_TIMEOUT',keepRunning:true}));},timeout);
    if(signal?.aborted){finish(cancelled());return;}signal?.addEventListener('abort',abort,{once:true});
    Promise.resolve().then(()=>agent.call({action:'start',...payload,conversation,
      instructions:'요청에 주어진 자료만 사용하고 요청한 응답 형식을 그대로 지킨다. 원문은 이미 전달되었으므로 필요할 때만 다시 읽는다.',
      tools:[{name:'read_request',description:'전달받은 요청 원문을 다시 읽는다.',inputSchema:{type:'object',properties:{}}}]})).then(r=>{
      if(done){if(r?.turnId)stop();return;}
      turnId=r?.turnId||null;if(!turnId){finish(Error('AI 차례를 시작하지 못했습니다.'));return;}
      for(const e of early.splice(0))if(!done)handle(e);
    },error=>finish(Object.assign(error instanceof Error?error:Error(String(error)),{keepRunning:true})));
  });
}
/** Anthropic API 한 번 부르기(도구 없음). 응답 model이 요청과 다르면 실패한다. 노력은 이 길에서 보낼 자리가 없다(effort:null). */
async function claudeApiTurn({model,text,images,signal,timeout,fetchImpl}){
  if(!hasClaudeApiKey())throw unavailable('Anthropic API 키가 없어요. 설정 › 연결에서 키를 넣어 주세요.',{code:'CLAUDE_API_AUTH'});
  const id=claudeApiModelId(model),controller=new AbortController(),abort=()=>controller.abort();
  if(signal?.aborted)throw cancelled();signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,timeout);
  try{
    const content=[{type:'text',text},...images.map(url=>{const m=/^data:(image\/[a-z]+);base64,(.*)$/.exec(url);return {type:'image',source:{type:'base64',media_type:m[1],data:m[2]}};})];
    const json=await callClaude({apiKey:getClaudeApiKey(),model:id,messages:[{role:'user',content}],signal:controller.signal,...(fetchImpl?{fetchImpl}:{})});
    const actual=String(json?.model||'');
    if(actual&&actual!==id&&!actual.startsWith(id+'-'))throw Object.assign(Error(`요청한 모델(${id}) 대신 ${actual}이(가) 답해 결과를 쓰지 않았습니다.`),{code:'MODEL_MISMATCH'});
    if(json?.stop_reason==='refusal')throw Object.assign(Error('Claude가 이 요청을 거절했어요. 표현을 바꿔 다시 보내 주세요.'),{code:'CLAUDE_REFUSAL'});
    return {text:(Array.isArray(json?.content)?json.content:[]).filter(b=>b?.type==='text').map(b=>b.text).join(''),actualModel:actual||id};
  }catch(error){if(signal?.aborted)throw cancelled();if(controller.signal.aborted)throw Object.assign(Error('AI 응답이 너무 오래 걸려 중단했습니다.'),{code:'HARNESS_TURN_TIMEOUT'});throw error;}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}

/**
 * 명시 모델 차례 실행기.
 * runTurn: Codex·Gemini 연결의 한 차례(exampool-authoring-harness.js의 runTurn — 순환 가져오기를 피하려고 넘겨받는다).
 * desktop(): 감싸지 않은 설치판·웹 연결. bridgeFor(scope, base): 범위별 작업 다리(없으면 createTaskBridge).
 */
export function createModelTurn({runTurn,desktop=()=>globalThis.window?.fiveEDesktop||globalThis.window?.fiveEWebAI,bridgeFor=(scope,b)=>createTaskBridge(b,scope),storage=()=>globalThis.localStorage,fetchImpl=null,claudeMode=()=>getClaudeMode()}={}){
  if(typeof runTurn!=='function')throw Error('createModelTurn: runTurn이 필요합니다.');
  /**
   * @returns {{text,model,effort,provider,actualModel?}} model은 요청한 이름 그대로(화면이 요청·응답 모델을 비교한다).
   * 실패는 provider를 붙여 던진다. Codex가 아닌 연결의 실패를 Codex 로그인 안내로 바꾸지 않게 하려는 것.
   */
  async function run({model,effort,text,attachments=[],scope='harness:model',signal,timeout=EXPLICIT_TURN_TIMEOUT,onSent,onRetry}){
    const m=explicitModel(model);if(!m)throw unavailable('명시한 모델이 없습니다.');
    const provider=modelProvider(m),images=(attachments||[]).map(f=>typeof f==='string'?f:f?.data).filter(d=>IMAGE.test(d||'')).slice(0,6);
    const tag=error=>{try{if(error&&typeof error==='object'&&!error.provider)error.provider=provider;}catch{}return error;};
    try{
      if(provider==='codex'){
        const raw=desktop();if(!raw?.send||typeof raw.models!=='function')throw unavailable('Codex 연결을 확인해 주세요.');
        const bridge=bridgeFor(scope,raw);
        if(typeof bridge.status==='function'){const st=await bridge.status().catch(()=>null);
          if(st&&(st.installed===false||st.login?.installed===false))throw Object.assign(Error(aiErrorText({code:'CODEX_NOT_FOUND'})),{code:'CODEX_NOT_FOUND'});
          if(st?.login?.loggedIn===false)throw Object.assign(Error(aiErrorText({code:'CODEX_NOT_LOGGED_IN'})),{code:'CODEX_NOT_LOGGED_IN'});}
        const selection=catalogSelection(await bridge.models(),m,effort,{withImages:images.length>0});
        const files=images.map((data,i)=>({id:'att-'+i,name:`그림 ${i+1}.png`,data}));
        const out=await runTurn(bridge,{purpose:'chat',text,attachments:files,...selection,conversationId:null},{signal,timeout,onSent,onRetry});
        return {text:out,model:m,effort:selection.effort,provider};
      }
      if(provider==='gemini'){
        if(!hasGeminiKey(storage()))throw unavailable('Gemini 연결을 확인해 주세요.');
        if(effort!=null&&effort!==''&&!GEMINI_EFFORTS.includes(String(effort)))throw unavailable(`Gemini는 추론 노력 ${effort}을(를) 지원하지 않습니다.`);
        const store=storage(),overrides=new Map([[AI_PROVIDER_STORAGE,'gemini'],[AI_TEXT_PROVIDER_STORAGE,'gemini']]);
        if(m!=='gemini')overrides.set(GEMINI_TEXT_MODEL_STORAGE,m);
        const scoped={getItem:k=>overrides.has(k)?overrides.get(k):store?.getItem?.(k)??null};
        const actual=m==='gemini'?getGeminiTextModel(scoped):m;
        const bridge=bridgeFor(scope,wrapDesktopWithGemini(null,{storage:scoped,...(fetchImpl?{fetchImpl}:{})}));
        const files=images.map((data,i)=>({id:'att-'+i,name:`그림 ${i+1}.png`,data}));
        const out=await runTurn(bridge,{purpose:'chat',text,attachments:files,model:actual,effort:effort||'medium',serviceTier:null,conversationId:null},{signal,timeout,onSent,onRetry});
        return {text:out,model:m,actualModel:actual,effort:effort||null,provider};
      }
      if(provider==='claude'){
        const level=claudeEffort(effort),agent=globalThis.window?.fiveEDesktop?.claudeAgent;
        if(claudeMode()==='code'){
          if(!agent?.call||!agent.onEvent)throw unavailable('내 맥의 Claude Code는 설치판 5E에서만 쓸 수 있어요.',{code:'CLAUDE_DESKTOP_ONLY'});
          onSent?.({});
          const out=await agentTurn(agent,{action:'start',text,claudeModel:m,...(level?{claudeEffort:level}:{}),...(images.length?{images}:{})},{signal,timeout});
          return {text:out,model:m,effort:level||null,provider};
        }
        onSent?.({});
        const out=await claudeApiTurn({model:m,text,images,signal,timeout,fetchImpl});
        return {text:out.text,model:m,actualModel:out.actualModel,effort:null,provider};
      }
      if(provider==='deepseek'&&m==='deepseek'){
        if(images.length)throw unavailable('DeepSeek에는 그림을 보낼 수 없습니다.');
        const {callDeepSeek,getDeepSeekApiKey,getDeepSeekModel}=await import('./deepseek-harness-agent.js?v=1.8.0-harness');
        const apiKey=getDeepSeekApiKey(storage()),actualModel=getDeepSeekModel(storage());
        if(!apiKey)throw unavailable('DeepSeek 연결을 확인해 주세요.');
        onSent?.({});
        const response=await callDeepSeek({apiKey,model:actualModel,messages:[{role:'user',content:text}],signal,...(fetchImpl?{fetchImpl}:{})});
        const answer=response?.choices?.[0]?.message?.content;
        if(!answer)throw Error('DeepSeek 응답이 비어 있습니다.');
        return {text:answer,model:m,actualModel:response.model||actualModel,effort:null,provider};
      }
      if(provider==='antigravity'){
        if(images.length)throw unavailable('Antigravity 모델에는 그림을 보낼 수 없어요. 그림을 읽는 모델을 골라 주세요.');
        const agent=globalThis.window?.fiveEDesktop?.antigravityAgent;
        if(!agent?.call||!agent.onEvent)throw unavailable('Antigravity는 설치판 5E에서만 쓸 수 있어요.',{code:'ANTIGRAVITY_DESKTOP_ONLY'});
        onSent?.({});
        const out=await agentTurn(agent,{action:'start',text,antigravityModel:m.slice(4)},{signal,timeout});
        return {text:out,model:m,effort:null,provider};
      }
      throw unavailable(`${m} 모델은 이 요청에 쓸 수 없습니다.`);
    }catch(error){throw tag(error);}
  }
  return {run,providerOf:modelProvider};
}
