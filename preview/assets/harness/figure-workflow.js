// 문항별 그림 요청의 실행 순서와 검수 재시도. 생성·편집 엔진은 호출한 쪽에서 제공한다.
export function createFigureWorkflow({
  work,needsDrawing,visible,act,cancelGroup,graphMode,call,figureRequest,drawFigure,
  nowIso,save,render,say,note,stopFigureRetry,figureReviewKey,figureIssues
}){
async function drawCardFigures(qid){const q=work.questions.find(x=>x.id===qid);const jobs=(q?.figureSpecs||[]).map((f,i)=>needsDrawing(q,f)?i:-1).filter(i=>i>=0);if(!jobs.length)return;
  let cancelled=false;
  if(work.ui?.askSteps&&(!visible()||!window.confirm(`${q.number}번 문항의 그림 ${jobs.length}장을 생성할까요?`)))return;
  const a=act(`${q.number}번 그림 ${jobs.length}장 그리는 중 (그동안 대화해도 돼요)`,{onStop:()=>{cancelled=true;cancelGroup('figure')}});let ok=0;
  // 12-14 속도: 장마다 「그리기 → 검사 → 다시 그리기」가 통째로 줄을 서서 그림 3장이면 첫 그리기 세 번을 차례로 기다렸다.
  // 뒤 장들의 첫 그리기(가장 오래 걸림)는 지금 함께 시작해 두고, checkedFigure가 같은 요청일 때만 그 결과를 이어 받는다.
  // 검사·다시 그리기는 그대로 차례로 한다(검사 대화가 문항마다 한 갈래라 섞이면 안 됨) — 정확도 검사는 줄지 않는다. 호출 수도 늘지 않는다.
  for(const i of jobs.slice(1,4)){const s=q.figureSpecs[i];if(s.prefetch)continue;const mode=graphMode(),promise=call('figure',{qid:q.id,kind:s.kind,...figureRequest(q,s.kind,s.description,s.mustNot),graphMode:mode},{group:'figure'});promise.catch(()=>{});
    // 저장(JSON)·복제에 실리지 않도록 셀 수 없는 속성으로 둔다.
    Object.defineProperty(s,'prefetch',{value:{desc:s.description,kind:s.kind,mode,promise},configurable:true,writable:true});}
  try{for(const i of jobs){if(cancelled||!work.questions.includes(q))break;if(await drawFigure(qid,i,{bg:true}))ok++;}}finally{a.done();for(const i of jobs){const s=q.figureSpecs?.[i];if(s?.prefetch)delete s.prefetch;}}
  if(!work.questions.includes(q))return;
  if(ok){work.pendingEdits=[...(work.pendingEdits||[]),{qid,key:'figure',label:`그림 ${ok}장 넣음`,at:nowIso()}];save();render();}
  say('ai',ok===jobs.length?`${q.number}번 그림 ${ok}장을 그려 넣었어요.`:`${q.number}번 그림 ${jobs.length}장 중 ${ok}장만 그렸어요. 「문항 검토」 → ${q.number}번 「그림」에서 다시 「그리기」를 누르거나 image에서 직접 넣을 수 있어요.`,ok===jobs.length?{}:{error:true});}

async function checkedFigure(q,spec){const draw=desc=>call('figure',{qid:q.id,kind:spec.kind,...figureRequest(q,spec.kind,desc,spec.mustNot),graphMode:graphMode()},{group:'figure'});
  // 그래프 엔진이 가끔 시간 초과로 실패한다(12-03 T1) → 한 번 더 그려 본다.
  // drawCardFigures가 미리 시작해 둔 첫 그리기가 같은 요청(설명·종류·그래프 방식)이면 그 결과를 쓴다(같은 그림을 두 번 요청하지 않음).
  const pre=spec.prefetch;if(pre)delete spec.prefetch;
  const first=pre&&pre.desc===spec.description&&pre.kind===spec.kind&&pre.mode===graphMode()?pre.promise:null;
  const asImage=spec.kind==='graph'&&/모식도|장치|도선|고리|실린더|용기|단면|(그림|칸)\s*\(가\)/.test(spec.description||'');
  const timedOut=e=>/time.?out|시간\s*초과|timed/i.test([e?.code,e?.name,e?.message].join(' '));
  const viaImage=async e=>{note('figure-as-image',{no:q.number,error:e.message});return call('figure',{qid:q.id,kind:'image',...figureRequest(q,'image',spec.description,spec.mustNot),graphMode:graphMode()},{group:'figure'});};
  let r;try{r=await (first||draw(spec.description));}catch(e){if(stopFigureRetry(e)||spec.kind!=='graph')throw e;
    // 그래프 엔진은 모식도·여러 칸 그림을 못 그린다(12-03 R1-4: 「모식도 (가) + 그래프 (나)」를 거절) → 그런 요청이면 그림 엔진으로 그린다.
    // 12-14 속도: 시간 초과가 아닌 거절을 같은 요청으로 한 번 더 보내면 같은 거절을 기다리기만 했다 → 모식도 요청은 바로 그림 엔진으로.
    if(asImage&&!timedOut(e))r=await viaImage(e);
    else{note('figure-retry',{no:q.number,error:e.message});
      try{r=await draw(spec.description);}catch(e2){if(stopFigureRetry(e2)||!asImage)throw e2; // 12-04 R14-4: 순수 정량 그래프를 그림 엔진으로 넘기니 값이 틀린 그림이 됨 → 모식도가 섞인 요청만 넘김
        r=await viaImage(e2);}}}
  if(!String(r?.data||'').startsWith('data:image'))return r;
  // 검사 → 고쳐 다시 그리기를 두 번까지(다시 그린 그림도 다시 검사, 검사는 많아야 세 번). 문제가 남으면 마지막 그림을 쓰고 남은 문제를 spec.checked에 적는다.
  const originalDescription=spec.description;let best=r,desc=originalDescription;for(let round=1;round<=3;round++){
    // 검사 자체가 실패(시간 초과·JSON 깨짐)하면 한 번 더 검사한다 — 12-03 5바퀴 R5-7: 검사가 시간 초과로 빠져 눈금이 모두 「B₀」인 그래프가 그대로 들어감.
    const key=figureReviewKey(q,best.data);let issue=null,checked=false;for(let k=0;k<2&&!checked;k++){const start=Date.now();try{issue=await figureIssues(q,{...spec,originalDescription,description:desc},best.data);checked=true;}catch(e){if(e?.cancelled)throw e;note('figure-check-fail',{no:q.number,round,try:k+1,error:e.message});if(stopFigureRetry(e))break;}finally{note('figure-check-time',{no:q.number,round,try:k+1,ms:Date.now()-start});}}
    if(!checked){spec.checked={unchecked:true,rounds:round};break;}
    if(!issue){note('figure-check',{no:q.number,round,ok:true});spec.checked={key,ok:true,rounds:round};break;}
    note('figure-check',{no:q.number,round,ok:false,problems:issue.problems});spec.checked={key,problems:issue.problems,rounds:round};if(round===3)break;
    if(best.imageEdit&&spec.kind!=='graph'){
      try{
        const {repairSceneCaption}=await import('../../js/harness-figure-scenes.js?v=1214-caption');
        const fixed=await repairSceneCaption(best,desc,issue.problems);
        if(fixed){best=fixed;note('figure-caption',{no:q.number,round});continue;}
      }catch(error){note('figure-caption-fail',{no:q.number,round,error:error.message});}
    }
    // 고친 요청이 엔진에 맞지 않으면(12-03 T1: 두 칸 그래프로 바꿔 거절됨) 처음 요청에 빠진 것만 덧붙여 다시 그린다.
    const plain=`${originalDescription}\n반드시 고칠 것: ${issue.problems.join(' / ')}`;let r2=null,used=issue.redraw||plain;
    try{r2=await draw(used);}catch(e){if(e?.cancelled)throw e;note('figure-redraw-fail',{no:q.number,round,error:e.message});if(used===plain||stopFigureRetry(e))break;try{r2=await draw(plain);used=plain;}catch(e2){if(e2?.cancelled)throw e2;note('figure-redraw-fail',{no:q.number,round,plain:true,error:e2.message});break;}}
    if(!String(r2?.data||'').startsWith('data:image')||r2.data===best.data)break;best=r2;desc=used;note('figure-redraw',{no:q.number,round,plain:used===plain});}
  return best;}
  return {drawCardFigures,checkedFigure};
}
