// 제안 받기·반영·판 올리기·되돌리기 공통 길(edit-run.js): 범위 격리와 이력 정합성.
import test from 'node:test';
import assert from 'node:assert/strict';
import {newQuestion} from '../assets/exampool/sheet/model.js';
import {writeField} from '../assets/exampool/sheet/vertical.js';
import * as M from '../assets/harness/model/examset.js';
import {runApply,commitRun,finalRun,restoreRun,mergeApplied,decideProposal} from '../assets/harness/model/edit-run.js';

const ASK='다음 중 옳은 것은?';
function single(no){
  const q=newQuestion(String(no),'객관식','글·수식');
  writeField(q,'passage','연주 시차는 별까지의 거리를 재는 방법이다.');writeField(q,'ask',ASK);
  writeField(q,'choices','가\n나\n다\n라\n마');writeField(q,'answer','1');q.points=2;return q;
}
function setup(n=2){const w=M.newExamset({title:'t'});const qs=[];for(let i=1;i<=n;i++){const q=single(i);M.addQuestion(w,q);qs.push(q.id);}return {w,qs};}
const Q=(w,id)=>M.questionById(w,id),P=(w,id)=>w.proposals.find(p=>p.id===id),C=(w,id)=>w.comments.find(c=>c.id===id);

test('같은 코멘트의 제안 둘 중 하나만 받으면 다른 제안·다른 결정됨 코멘트는 적용하지 않는다', ()=>{
  const {w,qs:[a,b]}=setup();
  const c=M.addComment(w,{qid:a,text:'발문·배점'});
  const p1=M.addProposal(w,{qid:a,changes:[{path:'ask',value:'고친 발문?'}],summary:'발문',comments:[c]});
  const p2=M.addProposal(w,{qid:a,changes:[{path:'points',value:4}],summary:'배점',comments:[c]});
  const d=M.addComment(w,{qid:b,text:'2번 발문'});
  const p3=M.addProposal(w,{qid:b,changes:[{path:'ask',value:'2번 고침?'}],comments:[d]});
  M.updateComment(w,d,{status:'decided'});M.setProposalState(w,p3,'agreed');
  const r=runApply(w,{why:'시험지에서 받기',accept:[p1]});
  assert.equal(r.ok,true);assert.deepEqual(r.changed,[a]);
  assert.equal(Q(w,a).ask,'고친 발문?');assert.equal(Q(w,a).points,2,'같은 코멘트의 다른 제안(배점)은 적용 안 함');
  assert.equal(P(w,p2).state,'current');assert.equal(Q(w,b).ask,ASK,'다른 결정됨 코멘트의 제안도 적용 안 함');
  assert.equal(P(w,p3).state,'agreed');assert.equal(C(w,d).status,'decided','다른 코멘트 상태는 그대로');
  assert.deepEqual(r.resolved.map(x=>x.pid),[p1]);assert.deepEqual(r.failed,[]);
  assert.deepEqual(w.pendingApplied.proposals,[p1]);assert.equal(w.pendingEdits.length,1);
  assert.equal(w.pendingEdits[0].qid,a);assert.equal(w.pendingEdits[0].label,'반영(시험지에서 받기)');
});

test('부분 실패: 잠긴 칸 제안은 resolved·이력에 넣지 않고 성공한 것만 넣는다', ()=>{
  const {w,qs:[a,b]}=setup();
  const pA=M.addProposal(w,{qid:a,changes:[{path:'ask',value:'잠긴 칸 고침'}],summary:'A'});
  const pB=M.addProposal(w,{qid:b,changes:[{path:'ask',value:'2번 고침?'}],summary:'B'});
  M.lockCell(w.questions[0],'ask');
  const r=runApply(w,{why:'교사 지시: 모두 반영',accept:[pA,pB]});
  assert.deepEqual(r.changed,[b]);assert.equal(r.skipped.length,1);
  assert.deepEqual(r.resolved.map(x=>x.pid),[pB]);assert.deepEqual(r.failed,[pA]);
  assert.deepEqual(w.pendingApplied.proposals,[pB]);assert.deepEqual(w.pendingEdits.map(e=>e.qid),[b]);
  assert.equal(w.pendingEdits[0].label,'반영(모두 반영)');
  assert.equal(Q(w,a).ask,ASK);assert.equal(P(w,pA).state,'agreed','실패한 제안은 결정된 채 남김(다시 정하도록)');
});

test('도중 예외: 문항·제안·코멘트·쌓인 이력을 통째로 되돌린다', ()=>{
  const {w,qs:[a,b]}=setup();
  const pOk=M.addProposal(w,{qid:a,changes:[{path:'ask',value:'먼저 적용됨?'}]});
  const pBad=M.addProposal(w,{qid:b,changes:[{path:'ask',value:'x'}]});
  P(w,pBad).changes=[{get path(){throw Error('boom');}}];
  const before={q:w.questions[0],qs:[...w.questions],n:w.comments.length,edits:w.pendingEdits,ap:w.pendingApplied,dirty:w.dirty};
  const r=runApply(w,{why:'모두 반영',accept:[pOk,pBad]});
  assert.equal(r.ok,false);assert.equal(r.error.message,'boom');assert.deepEqual(r.resolved,[]);assert.deepEqual(r.failed,[pOk,pBad]);
  assert.equal(w.questions[0],before.q);assert.equal(Q(w,a).ask,ASK);assert.deepEqual(w.questions,before.qs);
  assert.equal(P(w,pOk).state,'current');assert.equal(P(w,pBad).state,'current');
  assert.equal(w.comments.length,before.n,'받기로 정하며 만든 코멘트도 되돌림');assert.deepEqual(P(w,pOk).comments,[]);
  assert.equal(w.pendingEdits,before.edits);assert.equal(w.pendingApplied,before.ap);assert.equal(w.dirty,before.dirty);
});

test('없는 제안 받기는 예외 없이 실패로 돌려주고 아무것도 바꾸지 않는다', ()=>{
  const {w,qs:[a]}=setup(1);
  const p=M.addProposal(w,{qid:a,changes:[{path:'ask',value:'바뀜?'}]});
  const r=runApply(w,{why:'x',accept:[p,'p-없음']});
  assert.equal(r.ok,false);assert.equal(Q(w,a).ask,ASK);assert.equal(P(w,p).state,'current');assert.equal(w.comments.length,0);
});

test('코멘트 단위 범위와 범위 없음(결정된 것 모두)은 예전처럼', ()=>{
  const {w,qs:[a,b]}=setup();
  const c1=M.addComment(w,{qid:a,text:'1'}),c2=M.addComment(w,{qid:b,text:'2'});
  M.addProposal(w,{qid:a,changes:[{path:'ask',value:'1번?'}],comments:[c1]});
  M.addProposal(w,{qid:b,changes:[{path:'ask',value:'2번?'}],comments:[c2]});
  M.updateComment(w,c1,{status:'decided'});M.updateComment(w,c2,{status:'decided'});
  const r1=runApply(w,{why:'x',comments:[c1]});
  assert.deepEqual(r1.changed,[a]);assert.equal(Q(w,b).ask,ASK);assert.equal(C(w,c2).status,'decided');
  const r2=runApply(w,{why:'결정된 것만 반영'});
  assert.deepEqual(r2.changed,[b]);assert.equal(C(w,c1).status,'applied');assert.equal(C(w,c2).status,'applied');
  assert.equal(w.pendingEdits.length,2);assert.equal(w.pendingApplied.comments.length,2);
});

test('되돌리기: 판에 안 들어간 반영을 다시 열고 쌓인 이력을 비운다, 없는 판이면 아무것도 안 바꾼다', ()=>{
  const {w,qs:[a]}=setup(1);commitRun(w,{summary:'첫 판'});
  const p=M.addProposal(w,{qid:a,changes:[{path:'ask',value:'바뀜?'}]});
  runApply(w,{why:'받기',accept:[p]});
  assert.equal(Q(w,a).ask,'바뀜?');const cid=P(w,p).comments[0];assert.equal(C(w,cid).status,'applied');
  assert.throws(()=>restoreRun(w,'v9.9'));assert.equal(Q(w,a).ask,'바뀜?');assert.equal(w.pendingEdits.length,1);
  const r=restoreRun(w,'v0.1');
  assert.deepEqual(r,{reopened:[p],comments:[cid]});
  assert.equal(Q(w,a).ask,ASK);assert.equal(P(w,p).state,'current');assert.equal(C(w,cid).status,'talk');
  assert.deepEqual(w.pendingEdits,[]);assert.equal(w.pendingApplied,null);assert.equal(w.dirty,true);
  const again=runApply(w,{why:'결정된 것만 반영'});assert.equal(again.ok,false,'되돌린 반영은 승인 없이 다시 적용되지 않음');
});

test('판 올리기·최종본: 쌓인 반영을 중복 없이 판에 넣고, 최종본 선언도 반영 기록을 잃지 않는다', ()=>{
  const {w,qs:[a,b]}=setup();commitRun(w,{summary:'첫 판'});
  const p1=M.addProposal(w,{qid:a,changes:[{path:'ask',value:'1번?'}]});
  const r=runApply(w,{why:'받기',accept:[p1]});
  const v=commitRun(w,{summary:'반영',changed:r.changed,applied:r.applied});
  assert.deepEqual(v.applied.proposals,[p1],'같은 제안 두 번 안 들어감');assert.deepEqual(v.changed,[a]);
  assert.deepEqual(w.pendingEdits,[]);assert.equal(w.pendingApplied,null);assert.equal(C(w,P(w,p1).comments[0]).appliedIn,'v0.2');
  const p2=M.addProposal(w,{qid:b,changes:[{path:'ask',value:'2번?'}]});
  runApply(w,{why:'받기',accept:[p2]});
  const f=finalRun(w);
  assert.equal(f.label,'v1.0');assert.deepEqual(f.applied.proposals,[p2]);assert.equal(C(w,P(w,p2).comments[0]).appliedIn,'v1.0');
  assert.deepEqual(w.pendingEdits,[]);assert.equal(w.pendingApplied,null);
});

test('mergeApplied·decideProposal', ()=>{
  assert.deepEqual(mergeApplied(null,{proposals:['p'],comments:['c']}),{proposals:['p'],comments:['c'],direct:[]});
  assert.deepEqual(mergeApplied({proposals:['p'],direct:['d']},{proposals:['p','q']}),{proposals:['p','q'],comments:[],direct:['d']});
  const {w,qs:[a]}=setup(1);const pid=M.addProposal(w,{qid:a,changes:[{path:'ask',value:'?'}],summary:'요약'});
  const cids=decideProposal(w,P(w,pid),'정함');assert.equal(cids.length,1);
  assert.equal(C(w,cids[0]).status,'decided');assert.deepEqual(C(w,cids[0]).proposals,[pid]);assert.equal(P(w,pid).state,'agreed');
});

test('최종 판 번호 충돌 때 단계와 미반영 이력을 보존한다',()=>{
  const {w}=setup();
  w.versions.push({label:'v1.0'});
  w.pendingEdits=[{label:'이전 고침'}];
  const old=structuredClone(w);
  assert.throws(()=>finalRun(w),/이미 있는 판/);
  assert.deepEqual(w,old);
});

test('검토 중 범위 변경과 판 복원은 늦은 응답을 무효화한다',async()=>{
  const {questionGuard,currentCheck,scopeKey,contentKey,currentEvidence}=await import('../assets/harness/model/quality.js');
  const {w}=setup(),q=w.questions[0];
  q.authoring={evidence:[{questionKey:contentKey(q),target:'ask'}]};
  const current=questionGuard(w,q);
  const check=M.recordCheck(w,{qid:q.id,scope:scopeKey(w,q),contentHash:contentKey(q),runs:[],verdict:'skipped'});
  const v=commitRun(w,{summary:'첫 판'});
  assert.equal(current(),true);
  const range=w.meta.range.value;w.meta.range.value='추가 단원';
  assert.equal(current(),false);assert.equal(currentCheck(w,q),null);
  w.meta.range.value=range;q.answer=3;
  assert.equal(current(),false);assert.equal(currentEvidence(q).length,0);
  restoreRun(w,v.label);
  assert.equal(current(),false);
  assert.equal(currentCheck(w,w.questions[0]).id,check);
  assert.equal(currentEvidence(w.questions[0]).length,1);
});

test('배점 제안을 받으면 연결한 설계 행에만 반영하고 이전 판 복원 시 함께 돌아간다',()=>{
  const {w,qs:[a,b]}=setup();
  M.linkItem(w,1,a).points=2;
  M.linkItem(w,2,b).points=2;
  const old=M.commitVersion(w);
  const pid=M.addProposal(w,{qid:a,changes:[{path:'points',value:4}],summary:'배점'});
  assert.ok(runApply(w,{accept:[pid]}).ok);
  assert.deepEqual(w.plan.map(r=>r.points),[4,2]);
  assert.equal(Q(w,a).points,4);
  M.restoreVersion(w,old.label);
  assert.deepEqual(w.plan.map(r=>r.points),[2,2]);
  assert.equal(Q(w,a).points,2);
});

test('발문만 쓴 AI 문항의 기본 빈 자료는 조판 사본에서만 뺀다',()=>{
  const {w,qs:[a]}=setup(1),q=Q(w,a);
  q.origin.planNo=1;q.blocks=[{id:'blank',kind:'text',label:'자료 설명',text:'',layout:'세로',parent:null}];
  assert.equal(M.toSheetBundle(w).questions[0].blocks.length,0);
  assert.equal(q.blocks.length,1);
  q.blocks[0].text='측정 자료';
  assert.equal(M.toSheetBundle(w).questions[0].blocks[0].text,'측정 자료');
});

test('그림을 넣는 사이 다른 문항을 직접 수정하면 둘 다 한 번씩 재풀이한다',()=>{
  const {w,qs:[a,b]}=setup();
  commitRun(w,{summary:'초안'});
  writeField(Q(w,b),'ask','옳지 않은 것은?');
  w.pendingEdits=[{qid:b,key:'ask'},{qid:b,key:'ask'},{qid:'deleted'}];
  const v=commitRun(w,{summary:'그림',changed:[a]});
  assert.deepEqual(v.changed,[a,b]);
  assert.deepEqual(w.pendingEdits,[]);
});
