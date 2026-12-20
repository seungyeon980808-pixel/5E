import {checkAnswerStructure} from '../../exampool/authoring/contract.js';
import {solveVerdict,contentKey} from './quality.js';

// 한 모델이 다른 모델의 결론을 보지 않고 작성한 순서대로 검사한다.
export function proofTargets(q){
  if(q.type==='서술형'||q.style==='대응표')return [];
  if(q.type==='합답형')return q.blocks.find(b=>b.kind==='bogi')?.lines||[];
  return q.choices||[];
}
export function inspectProof(q,v){
  const targets=proofTargets(q);
  if(q.type==='서술형'||q.style==='대응표')return {};
  if(!targets.length||!q.choices?.length||[...targets,...q.choices].some(t=>!t.text?.trim()&&!t.figure?.data))
    return {proofIssue:'비어 있는 보기 또는 선지'};
  const rows=v.proof;
  if(!Array.isArray(rows)||rows.length!==targets.length||!rows.every(r=>typeof r?.truth==='boolean'&&
    typeof r.why==='string'&&r.why.trim()&&r.why.length<=600))return {proofIssue:'보기별 판단 누락'};
  const proof=rows.map(({truth,why})=>({truth,why:why.trim()}));
  const statements=proof.map(({truth},i)=>({target:targets[i].label,truth}));
  const combo=q.type==='합답형';
  const negative=checkAnswerStructure(q).notes.some(n=>n.code==='negative-ask');
  const matches=q.choices.flatMap((_,i)=>{
    if(!combo)return proof[i].truth!==negative?[i+1]:[];
    const result=checkAnswerStructure({...q,answer:i},{statements});
    return result.ok&&result.notes.some(n=>n.code==='combo-ok')?[i+1]:[];
  });
  const inferred=matches.length===1?matches[0]:null;
  return {proof,inferred,...(!inferred||inferred!==v.answer?{proofIssue:'보기별 판단과 정답 번호 불일치'}:{})};
}
export function proofVerdict(answer,runs,arbitration){
  if(runs.some(r=>r.physics==='오류'||r.judge==='고치면'||r.multiple?.length))return 'doubt';
  if(arbitration){
    // 세 풀이의 모든 진술이 일치할 때만 번호 전사 실수를 분리한다. 원 응답은 runs에 남긴다.
    const first=runs[0];
    if(runs.length!==3||new Set(runs.map(r=>r.model)).size!==3||!first?.proof?.length||
      !runs.every(r=>r.inferred&&r.inferred===first.inferred&&r.proof?.length===first.proof.length&&
        r.proof.every((row,i)=>row.truth===first.proof[i].truth)))return 'doubt';
    const consistent=runs.filter(r=>!r.proofIssue&&r.answer===r.inferred);
    if(consistent.length<2||!consistent.includes(runs[2]))return 'doubt';
    return solveVerdict(answer,consistent);
  }
  if(runs.some(r=>r.proofIssue))return 'doubt';
  return solveVerdict(answer,runs);
}

// 독립 계산은 교과서 인용이 아니다. 확인된 계산만 현재 문항에 연결한다.
export function attachProof(q,check,authoring){
  const key=contentKey(q);
  if(key!==check.contentHash)return;
  authoring.evidence=authoring.evidence.filter(e=>!e.solveCheck||e.questionKey!==key);
  const runs=check.runs.filter(r=>!r.failed);
  if(check.verdict!=='pass'||runs.length<2||!runs.every(r=>r.proof?.length&&r.inferred===q.answer+1))return;
  const targets=proofTargets(q),combo=q.type==='합답형';
  const add=(target,claim,quote)=>authoring.evidence.push({
    id:crypto.randomUUID(),target,claim,judgement:'derived',by:'ai',questionKey:key,
    solveCheck:check.id,reviewVersion:null,at:check.at,
    source:{kind:'calculation',title:'독립 풀이 · '+runs.map(r=>r.model).join(' · '),quote}
  });
  const results=[];
  for(const [i,t] of targets.entries()){
    const row=runs[0].proof[i];
    if(!runs.every(r=>r.proof[i]?.truth===row.truth))return;
    results.push((t.label||'①②③④⑤'[i])+' '+(row.truth?'참':'거짓'));
  }
  targets.forEach((t,i)=>add((combo?'line:':'choice:')+t.id,results[i]+' · '+runs.map(r=>r.proof[i].why).join(' / '),t.text));
  const conclusion=results.join(', ')+' → '+'①②③④⑤'[q.answer];
  add('answer',conclusion,q.ask);
  if(combo)q.choices.forEach((c,i)=>add('choice:'+c.id,conclusion+(i===q.answer?' (일치)':' (불일치)'),c.text));
}
