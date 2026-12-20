// 출제 하네스 — 제안 받기·반영·판 올리기·되돌리기의 공통 길(화면 없는 순수 모듈).
// 지키는 것:
//  1) 범위 격리: 제안 하나를 받으면 그 제안만 적용한다. 같은 코멘트에 딸린 다른 제안·다른 「결정됨」 코멘트는 건드리지 않는다.
//  2) 이력 정합성: 실제로 적용된 것만 pendingApplied·pendingEdits에 쌓는다. 도중에 예외가 나면 문항·제안·코멘트·쌓인 이력을 통째로 되돌린다.
//  3) 성공한 제안만 resolved로 돌려준다(부분 실패·잠긴 칸은 resolved 아님).
//  4) 되돌리기(옛 판 내용으로)는 판에 안 들어간 반영을 다시 열어 둔다(제안 current, 코멘트 talk) — 승인 없이 다시 적용되지 않게.
import * as X from './examset.js';

const uniq=list=>[...new Set(list||[])];
// 판에 안 들어간 반영 기록 합치기(같은 id 두 번 안 넣음).
export function mergeApplied(a,b){
  return {proposals:uniq([...(a?.proposals||[]),...(b?.proposals||[])]),comments:uniq([...(a?.comments||[]),...(b?.comments||[])]),direct:uniq([...(a?.direct||[]),...(b?.direct||[])])};
}

// 제안을 받기로 정함: 제안은 agreed, 딸린 코멘트(없으면 새로 만듦)는 decided. 코멘트 id 목록을 돌려준다.
export function decideProposal(work,p,why){
  p.state='agreed';let cids=(p.comments||[]).filter(id=>work.comments.some(c=>c.id===id));
  if(!cids.length){const cid=X.addComment(work,{qid:p.qid,text:`(${why}) ${p.summary||'AI 제안'}`,onVersion:work.head});X.updateComment(work,cid,{proposals:[p.id]});p.comments=[...(p.comments||[]),cid];cids=[cid];}
  for(const id of cids)X.updateComment(work,id,{status:'decided',decision:why});return cids;
}

// 되돌릴 수 있게 지금 상태를 잡아 둔다. 문항은 applyChanges가 사본을 만들므로 배열만 복사해도 된다.
function capture(work){
  return {points:work.plan.map(r=>[r,r.points]),questions:[...work.questions],proposalList:[...work.proposals],commentList:[...work.comments],
    proposals:work.proposals.map(p=>[p,p.state,[...(p.comments||[])]]),
    comments:work.comments.map(c=>[c,c.status,c.decision,[...(c.proposals||[])]]),
    pendingEdits:work.pendingEdits,pendingApplied:work.pendingApplied,dirty:work.dirty};
}
function rollback(work,s){
  for(const [row,points] of s.points)row.points=points;
  work.questions=s.questions;work.proposals=s.proposalList;work.comments=s.commentList;
  for(const [p,state,cs] of s.proposals){p.state=state;p.comments=cs;}
  for(const [c,status,decision,ps] of s.comments){c.status=status;c.decision=decision;c.proposals=ps;}
  work.pendingEdits=s.pendingEdits;work.pendingApplied=s.pendingApplied;work.dirty=s.dirty;
}
const editLabel=why=>'반영('+String(why||'').replace(/^(교사|선생님) 지시: /,'').slice(0,24)+')';

/**
 * 반영 한 번.
 * @param work 시험지 작업 상태
 * @param opt.why      교사 말·사유(이력 이름에 씀)
 * @param opt.accept   먼저 「받기로 정할」 제안 id 목록. 주면 적용 범위도 이 제안들로 한정된다.
 * @param opt.proposals 적용할 제안 id 목록(제안 단위 격리)
 * @param opt.comments  적용할 코멘트 id 목록(코멘트 단위 격리)
 *   셋 다 없으면 「결정됨」 전부(예전 「결정된 것만 반영」).
 * @returns {ok,changed,skipped,errors,noProposal,applied,resolved:[{pid,qid,summary}],failed:[pid],error}
 */
export function runApply(work,{why='',accept=null,proposals=null,comments=null,at=new Date().toISOString()}={}){
  const snap=capture(work);
  const scopeP=accept?uniq([...(accept||[]),...(proposals||[])]):proposals;
  try{
    if(accept)for(const pid of accept){const p=work.proposals.find(x=>x.id===pid);if(!p)throw Error('제안이 없어요: '+pid);decideProposal(work,p,why);}
    const r=X.applyDecided(work,{proposals:scopeP,comments});
    const changed=r.changedQids||[],applied=r.applied||{proposals:[],comments:[]};
    if(changed.length||applied.proposals.length||applied.comments.length){
      work.pendingApplied=mergeApplied(work.pendingApplied,applied);
      work.pendingEdits=[...(work.pendingEdits||[]),...changed.map(qid=>({qid,key:'apply',label:editLabel(why),at}))];
      work.dirty=true;
    }
    const done=new Set(applied.proposals);
    const resolved=applied.proposals.map(pid=>work.proposals.find(p=>p.id===pid)).filter(Boolean).map(p=>({pid:p.id,qid:p.qid,summary:p.summary}));
    const failed=(scopeP||[]).filter(pid=>!done.has(pid));
    return {ok:changed.length>0||resolved.length>0,changed,skipped:r.skipped||[],errors:r.errors||[],noProposal:r.noProposal||[],applied,resolved,failed,error:null};
  }catch(error){
    rollback(work,snap);
    return {ok:false,changed:[],skipped:[],errors:[{message:error.message}],noProposal:[],applied:{proposals:[],comments:[]},resolved:[],failed:[...(scopeP||[])],error};
  }
}

// 판 올리기: 쌓아 둔 반영 + 이번 반영을 한 판에 넣고 쌓인 이력을 비운다. 판 만들기가 실패하면 이력은 그대로 둔다.
export function commitRun(work,{summary='',changed=null,applied=null}={}){
  const ap=mergeApplied(work.pendingApplied,applied);
  // 그림이 완성될 때 같은 판에 저장되는 교사 수정도 재풀이 목록에 포함한다.
  const pending=(work.pendingEdits||[]).map(e=>e.qid).filter(id=>work.items.includes(id));
  const ids=changed?.length?[...new Set([...changed,...pending])]:null;
  const v=X.commitVersion(work,{summary,changed:ids,applied:ap});
  work.pendingEdits=[];work.pendingApplied=null;return v;
}
// 최종본 선언: 쌓아 둔 반영 기록을 버리지 않고 판에 넣는다.
export function finalRun(work,{summary}={}){
  const v=X.declareFinal(work,{...(summary?{summary}:{}),applied:mergeApplied(work.pendingApplied,null)});
  work.pendingEdits=[];work.pendingApplied=null;return v;
}
// 옛 판 내용으로 되돌리기: 판에 안 들어간 반영은 다시 열고(제안 current·코멘트 talk) 쌓인 이력을 비운다.
// 돌려줌: {reopened:[pid], comments:[cid]} — 화면은 reopened를 resolved 표시에서 지운다.
export function restoreRun(work,label){
  X.restoreVersion(work,label);// 판이 없거나 열 수 없으면 여기서 예외 → 아무것도 안 바뀜
  const pend=work.pendingApplied||{},reopened=[],reCmt=[];
  for(const pid of pend.proposals||[]){const p=work.proposals.find(x=>x.id===pid);if(p&&p.state==='applied'){p.state='current';reopened.push(pid);}}
  for(const cid of pend.comments||[]){const c=work.comments.find(x=>x.id===cid);if(c&&c.status==='applied'){c.status='talk';reCmt.push(cid);}}
  work.pendingEdits=[];work.pendingApplied=null;work.dirty=true;
  return {reopened,comments:reCmt};
}
