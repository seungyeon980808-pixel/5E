// 출제 하네스 통합 회귀: 단계 라우팅 → 독립 검산·근거 → .5e 저장·재열기 → 수정 뒤 무효화.
// 실제 모듈(assets/harness/model)의 공개 API만 쓴다. 제품 코드·화면·프롬프트는 건드리지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {stageFor,modelOrder,needsArbiter} from '../assets/harness/model/stage-routing.js';
import {inspectProof,proofVerdict,attachProof} from '../assets/harness/model/solve-proof.js';
import {contentKey,currentCheck,currentEvidence,scopeKey,reviewStatus} from '../assets/harness/model/quality.js';
import {newManualState,setAnswer,valueOf,stepList} from '../assets/harness/model/manual-steps.js';
import {newExamset,recordCheck,commitVersion,questionById} from '../assets/harness/model/examset.js';
import {buildExamsetFile,parseExamsetFile} from '../assets/harness/model/file.js';
import {zipStore,unzipStore} from '../js/backup-zip.js';

const LIMIT={maxEntryBytes:1e9,maxTotalBytes:1e9};
const TRUTHS=[true,false,true];// ㄱ·ㄷ만 옳다 → ④(ㄱ, ㄷ)
const stmts=(truths=TRUTHS)=>truths.map(truth=>({truth,why:'조건 검산'}));
const combo=()=>({id:'q1',type:'합답형',answer:3,ask:'<보기>에서 옳은 것만 고르면?',points:3,
  blocks:[{kind:'bogi',lines:['ㄱ','ㄴ','ㄷ'].map(label=>({id:label,label,text:label+'의 내용'}))}],
  choices:['ㄱ','ㄴ','ㄱ, ㄴ','ㄱ, ㄷ','ㄱ, ㄴ, ㄷ'].map((text,i)=>({text,id:String(i)})),
  authoring:{evidence:[]}});
function workWith(q){
  const w=newExamset({title:'통합 회귀'});
  w.questions.push(q);w.items.push(q.id);return w;
}
// 서로의 결론을 보지 않은 두 모델의 독립 풀이를 실제 검산 API로 만든다.
function solve(q,specs){
  return specs.map(({model,answer,truths=TRUTHS,...extra})=>({model,answer,...inspectProof(q,{answer,proof:stmts(truths)}),...extra}));
}
function check(w,q,runs,arbitration=false){
  const verdict=proofVerdict(q.answer+1,runs,arbitration);
  const id=recordCheck(w,{qid:q.id,contentHash:contentKey(q),scope:scopeKey(w,q),runs,verdict});
  return w.checks.find(c=>c.id===id);
}
const rewrite=(bytes,keep)=>zipStore([...unzipStore(bytes,LIMIT)].filter(([name])=>keep(name)).map(([name,data])=>({name,data})))
  .arrayBuffer().then(b=>new Uint8Array(b));

test('단계 라우팅 → 독립 검산·근거 → .5e 저장·재열기까지 근거가 그대로 이어진다',async()=>{
  const order=['sonnet','opus','default'];
  assert.equal(stageFor('고난도 문항을 출제하려고 해. 한번 설계해 보자고'),'design');
  assert.equal(stageFor('문항을 만들어 줘'),'draft');
  assert.deepEqual(modelOrder(order,'opus',()=>true),['opus','sonnet']);

  const q=combo(),w=workWith(q);
  const runs=solve(q,[{model:'sonnet',answer:4},{model:'opus',answer:4}]);
  assert.equal(needsArbiter(runs),false);
  const c=check(w,q,runs);
  assert.equal(c.verdict,'pass');
  attachProof(q,c,q.authoring);
  assert.equal(currentEvidence(q).length,9,'보기 3 + 정답 1 + 선지 5');
  assert.ok(currentEvidence(q).every(e=>e.source.kind==='calculation'&&e.solveCheck===c.id));
  assert.equal(currentCheck(w,q)?.id,c.id);
  commitVersion(w,{summary:'검산 뒤 첫 판'});

  const bytes=await buildExamsetFile(w);
  const back=await parseExamsetFile(bytes);
  assert.deepEqual(back.questions,JSON.parse(JSON.stringify(w.questions)));
  const bq=questionById(back,'q1');
  assert.equal(contentKey(bq),contentKey(q),'저장 왕복으로 문항 내용 키가 바뀌지 않는다');
  assert.equal(currentEvidence(bq).length,9,'다시 열어도 근거가 현재 문항에 연결된다');
  assert.equal(currentCheck(back,bq)?.id,c.id);
  assert.deepEqual(currentCheck(back,bq).runs.map(r=>r.proof.map(p=>p.truth)),[TRUTHS,TRUTHS],'검산 풀이 전문도 돌아온다');
});

test('문항을 고치면 저장 전후 모두 이전 판정·근거가 무효가 되고 예전 검산을 다시 붙이지 못한다',async()=>{
  const q=combo(),w=workWith(q);
  const c=check(w,q,solve(q,[{model:'sonnet',answer:4},{model:'opus',answer:4}]));
  attachProof(q,c,q.authoring);
  assert.equal(currentEvidence(q).length,9);

  q.blocks[0].lines[1].text='바뀐 조건';
  assert.equal(currentCheck(w,q),null,'내용이 바뀌면 이전 검사는 현재 판정이 아니다');
  assert.equal(currentEvidence(q).length,0);
  assert.notEqual(reviewStatus(q,currentCheck(w,q)),'그대로','판정 없는 문항은 통과로 보이지 않는다');
  attachProof(q,c,q.authoring);
  assert.equal(currentEvidence(q).length,0,'예전 내용 해시의 검산은 새 내용에 붙지 않는다');

  const back=await parseExamsetFile(await buildExamsetFile(w));
  const bq=questionById(back,'q1');
  assert.equal(currentCheck(back,bq),null,'저장하고 열어도 무효 상태 그대로');
  assert.equal(currentEvidence(bq).length,0);

  // 같은 문항을 정답까지 바꾸면 새 해시로 다시 검산해야만 근거가 생긴다.
  const fresh=check(back,bq,solve(bq,[{model:'sonnet',answer:4},{model:'opus',answer:4}]));
  attachProof(bq,fresh,bq.authoring);
  assert.equal(currentEvidence(bq).length,9);
  assert.equal(currentCheck(back,bq)?.id,fresh.id,'가장 최근 검사가 현재 판정');
});

test('수동 모드에서 단계를 직접 지정해도 조건 충돌과 연결 불가 모델은 조용히 넘어가지 않는다',()=>{
  const order=['sonnet','opus','default'];
  assert.throws(()=>modelOrder(order,'agy:model',m=>m!=='agy:model'),{code:'PROFILE_UNAVAILABLE'});
  assert.deepEqual(order,['sonnet','opus','default'],'실패해도 기본 순서를 건드리지 않는다');
  assert.deepEqual(modelOrder(order,'sonnet',()=>true),['sonnet','opus'],'지정 모델은 중복 없이 맨 앞, default는 빠진다');

  const state=newManualState({subject:'물리학Ⅱ'});
  assert.equal(setAnswer(state,'standard','[12물리Ⅰ01-01]',{row:{course:'물리학Ⅰ'}}),false,'다른 수준의 성취기준은 저장하지 않는다');
  assert.equal(state.answers.standard,undefined);
  assert.equal(setAnswer(state,'standard','[12물리Ⅱ01-01]',{row:{course:'물리학Ⅱ'}}),true);
  setAnswer(state,'kice','p2_2025_11_05',{row:{ref:'p2_2025_11_05'}});
  assert.equal(setAnswer(state,'subject','물리학Ⅰ'),true);
  assert.equal(state.answers.standard,undefined,'과목을 바꾸면 뒤 칸이 비워진다');
  assert.equal(state.answers.kiceRow,undefined);
  assert.equal(valueOf(state,'subject'),'물리학Ⅰ');
  assert.ok(stepList(state).includes('standard'));
});

test('모델 장애: 한 모델이 실패하거나 모두 실패해도 통과·근거를 만들지 않는다',async()=>{
  const q=combo(),w=workWith(q);
  const ok=solve(q,[{model:'sonnet',answer:4}])[0];
  const down={model:'opus',answer:null,failed:true};

  const one=check(w,q,[ok,down]);
  assert.equal(one.verdict,'single');
  attachProof(q,one,q.authoring);
  assert.equal(currentEvidence(q).length,0,'한 모델만 답했다면 독립 검산 근거가 아니다');

  const none=check(w,q,[{...down,model:'sonnet'},down]);
  assert.equal(none.verdict,'skipped');
  attachProof(q,none,q.authoring);
  assert.equal(currentEvidence(q).length,0);

  const lone=recordCheck(w,{qid:q.id,contentHash:contentKey(q),scope:scopeKey(w,q),runs:[ok],verdict:'single'});
  assert.equal(w.checks.find(c=>c.id===lone).skipped,'두 번째 모델 없음');

  const back=await parseExamsetFile(await buildExamsetFile(w));
  assert.deepEqual(back.checks.map(c=>c.verdict),['single','skipped','single']);
  assert.notEqual(reviewStatus(questionById(back,'q1'),currentCheck(back,questionById(back,'q1'))),'그대로');
});

test('모델 답이 갈리거나 참거짓이 다르면 다수결로 통과시키지 않고 근거를 남기지 않는다',async()=>{
  const q=combo(),w=workWith(q);
  const split=solve(q,[{model:'sonnet',answer:4},{model:'opus',answer:3,truths:[true,true,false]}]);
  assert.equal(needsArbiter(split),true);
  const third=solve(q,[{model:'gemini-3.8-flash',answer:4}])[0];
  // 제3 풀이가 한쪽 답을 따라가도 세 풀이의 참거짓 진술이 모두 같지 않으면 의견 충돌로 둔다.
  assert.equal(proofVerdict(4,[...split,third],true),'doubt');
  const c=check(w,q,[...split,third],true);
  assert.equal(c.verdict,'doubt');
  attachProof(q,c,q.authoring);
  assert.equal(currentEvidence(q).length,0);

  // 진술은 모두 같고 번호 전사만 틀린 경우는 구분한다.
  const typo=solve(q,[{model:'a',answer:3},{model:'b',answer:4},{model:'c',answer:4}]);
  assert.equal(proofVerdict(4,typo,true),'pass');

  const back=await parseExamsetFile(await buildExamsetFile(w));
  assert.equal(back.checks[0].verdict,'doubt','저장·열기로 의견 충돌 판정이 통과로 바뀌지 않는다');
  assert.equal(currentEvidence(questionById(back,'q1')).length,0);
});

test('검산 전문 파일이 없는 .5e도 열리고, 이미 연결된 근거는 지워지지 않는다',async()=>{
  const q=combo(),w=workWith(q);
  const c=check(w,q,solve(q,[{model:'sonnet',answer:4},{model:'opus',answer:4}]));
  attachProof(q,c,q.authoring);
  const bytes=await buildExamsetFile(w);
  const files=unzipStore(bytes,LIMIT);
  assert.ok(files.has(`checks/${c.id}.json`));
  assert.equal(JSON.parse(new TextDecoder().decode(files.get('work.json'))).checks[0].runs[0].proof,undefined,'work.json에는 풀이 요약만');

  const cut=await rewrite(bytes,name=>!name.startsWith('checks/'));
  const back=await parseExamsetFile(cut);
  const bq=questionById(back,'q1');
  assert.equal(back.checks[0].runs[0].proof,undefined,'전문이 없으면 요약만 남는다');
  assert.equal(back.checks[0].verdict,'pass');
  assert.equal(currentEvidence(bq).length,9,'문항에 저장된 근거는 그대로');
  assert.equal(back.missingBlobs,undefined);
});
