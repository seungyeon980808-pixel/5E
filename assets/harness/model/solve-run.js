import {inspectProof,proofVerdict} from './solve-proof.js';
import {needsArbiter,solverProvider} from './stage-routing.js';

// 독립 풀이: 두 모델을 함께 시작하고, 세 번째는 실패 대체 또는 불일치 재계산에만 쓴다.
// 세션·취소·내용 변경 판단과 실제 호출은 부르는 쪽이 넘긴다.
export async function runSolvers(q,solvers,{ask,parse,current=()=>true,stopped=()=>false,allowThird=()=>true,used=()=>{},physics=false,warning=()=>'',onFail=()=>{}}){
  const runs=[],failed=[];
  const solveOne=async(model,arbitration=false)=>{
    if(!current()||stopped())return;
    const provider=solverProvider(model);
    try{
      if(!arbitration&&model===solvers[2]&&!allowThird(failed.at(-1)?.model,model))return;
      const r=await ask(model,arbitration);
      if(stopped())return;
      if(r.model!==model)throw Error('요청한 모델과 응답 모델이 다릅니다.');
      used(model);
      const p=parse(r.text);
      if(!p.ok)throw Error('풀이 형식 오류');
      const warn=physics&&warning();
      if(warn){
        if(p.value.physics!=='오류')p.value.physics='미확인';
        p.value.note=[p.value.note,warn].filter(Boolean).join(' ');
      }
      const proof=inspectProof(q,p.value);
      runs.push({provider,model,isolated:true,...proof,...(physics?{physics:p.value.physics||'미확인'}:{}),answer:p.value.answer,multiple:p.value.multiple||[],note:[proof.proofIssue,p.value.note].filter(Boolean).join(' · '),level:p.value.level||null,
        levelNote:p.value.levelNote||'',curriculum:p.value.curriculum||null,curriculumNote:p.value.curriculumNote||'',judge:p.value.judge||null,ms:r.ms});
    }catch(e){
      if(stopped()||e.cancelled)return;
      failed.push({provider,model,isolated:true,failed:true,answer:null,note:'풀지 못함: '+e.message,ms:0});
      onFail(model,e);
    }
  };
  await Promise.all(solvers.slice(0,2).map(model=>solveOne(model)));
  runs.sort((a,b)=>solvers.indexOf(a.model)-solvers.indexOf(b.model));
  const arbitration=q.type!=='서술형'&&needsArbiter(runs);
  if(solvers[2]&&(runs.length<2||arbitration))await solveOne(solvers[2],arbitration);
  return {runs,failed,arbitration};
}

// 판정: 성공 풀이가 둘보다 적으면 실패 기록으로 채우고, 문항 자체 문제(issue)가 있으면 확인 대상으로 둔다.
export function judgeSolve(q,solvers,{runs,failed,arbitration},issue){
  const all=[...runs,...failed.slice(0,Math.max(0,2-runs.length))];
  const ans=Number.isInteger(q.answer)?q.answer+1:null;
  const essay=q.type==='서술형'&&all.some(r=>r.note&&!r.failed);
  const verdict=essay?'essay':issue?'doubt':proofVerdict(ans,all,arbitration);
  const extra={};
  if(failed.length)extra.failedModels=failed.map(r=>r.model);
  if(arbitration)extra.arbitration={requested:!!solvers[2],resolved:verdict==='pass'||verdict==='fail'};
  return {runs:all,verdict,skipped:!essay&&all.every(r=>r.failed)?'풀이 실패':null,extra};
}
