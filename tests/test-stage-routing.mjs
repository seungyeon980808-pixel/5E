import test from 'node:test';
import assert from 'node:assert/strict';
import {stageFor, modelOrder, needsArbiter, solverProvider} from '../assets/harness/model/stage-routing.js';
import {solveVerdict} from '../assets/harness/model/quality.js';
import {cellValue} from '../assets/harness/model/evidence-keep.js';
import {createUpdateRow} from '../js/app-update-ui.js';

test('모드 기본값과 단계 지정, 중복 방지, 미연결 오류',()=>{
  const order=['sonnet','opus','default'];
  assert.equal(stageFor('고난도 문항을 출제하려고 해. 한번 설계해 보자고'),'design');
  assert.equal(stageFor('기출 분석해 줘'),'analysis');
  assert.equal(stageFor('문항을 만들어 줘'),'draft');
  assert.equal(stageFor('문항을 수정해 줘'),'correction');
  assert.deepEqual(modelOrder(order,null),order);
  assert.deepEqual(modelOrder(order,'opus',()=>true),['opus','sonnet']);
  assert.throws(()=>modelOrder(order,'opus',()=>false),{code:'PROFILE_UNAVAILABLE'});
  assert.deepEqual(['opus','sonnet','agy:model','gemini-3.8-flash','gpt-6-astra'].map(solverProvider),['claude','claude','antigravity','gemini','codex']);
});
test('절벽과 선반의 수평거리 비, 정답 ④와 ③ 충돌은 다수결로 통과시키지 않는다',()=>{
  const time=h=>Math.sqrt(2*h/10);
  const ratio=time(3)/time(4);
  assert.ok(Math.abs(ratio-Math.sqrt(3)/2)<1e-10);
  assert.notEqual(ratio,3/4);
  const answers=[4,3,3].map((answer,i)=>({model:'model'+i,answer}));
  assert.equal(needsArbiter(answers.slice(0,2)),true);
  assert.notEqual(solveVerdict(3,answers),'pass');
  const agreed=answers.slice(0,2).map(r=>({...r,answer:4}));
  assert.equal(needsArbiter(agreed),false);
  assert.equal(solveVerdict(3,agreed),'fail');
  assert.equal(solveVerdict(4,agreed),'pass');
});
test('같은 크기의 다른 그림에 예전 근거를 붙이지 않는다',()=>{
  for(const key of ['block:b','choice:b']){
    const val=data=>cellValue({blocks:[{id:'b',figure:{data}}],choices:[{id:'b',figure:{data}}]},key);
    assert.notEqual(val('abc'),val('xyz'));
  }
});
test('중복 확인해도 새 버전은 한 번만 자동으로 받고 승인이 없으면 설치하지 않는다',async()=>{
  let start=0,install=0;
  const row=createUpdateRow({desktop:{appUpdate:{check:async()=>({available:true,mode:'auto',latest:'2.0.0'}),start:async()=>{start++;return {state:'ready'}},installNow:()=>install++}}});
  row.refresh();row.refresh();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(start,1);assert.equal(install,0);
});

test('출제 상담 표현은 주제에서 제외하고 물리학Ⅱ에 물리학Ⅰ 기출을 연결하지 않는다',async()=>{
  const {readConditions,linkTeacherKice}=await import('../assets/harness/model/manual-steps.js');
  const parsed=readConditions('15개정 물리학2 수준의 고난이도 문항을 출제하려고 해. 나한테 다양한 걸 물어서 한번 설계해 보자고');
  assert.equal(parsed.query,'');
  const wrong=await linkTeacherKice({authoring:{evidence:[]}},{subject:parsed.subject,kice:[{ref:'p1_2025_11_05'}]},{cardById:id=>({id,ask:'물리학Ⅰ'})});
  assert.equal(wrong.length,0);
});

import {inspectProof,proofVerdict,attachProof} from '../assets/harness/model/solve-proof.js';
import {contentKey,currentEvidence} from '../assets/harness/model/quality.js';
import {tableIssue,briefIssues} from '../assets/harness/model/physics-brief.js';
import {verifiedMaterial} from '../assets/harness/tools.js';
const combo=()=>({type:'합답형',answer:3,ask:'<보기>에서 옳은 것만 고르면?',
  blocks:[{kind:'bogi',lines:['ㄱ','ㄴ','ㄷ'].map(label=>({id:label,label,text:label+'의 내용'}))}],
  choices:['ㄱ','ㄴ','ㄱ, ㄴ','ㄱ, ㄷ','ㄱ, ㄴ, ㄷ'].map((text,i)=>({text,id:String(i)})),authoring:{evidence:[]}});
test('독립 풀이의 참거짓에서 실제 번호를 산출하고 잘못된 ③을 거부한다',()=>{
  const q=combo(),proof=[true,false,true].map(truth=>({truth,why:'조건 검산'}));
  const bad=inspectProof(q,{answer:3,proof});
  assert.equal(bad.inferred,4);assert.ok(bad.proofIssue);
  assert.ok(inspectProof(q,{answer:4,proof:proof.slice(1)}).proofIssue);
  assert.equal(proofVerdict(3,[bad,bad],false),'doubt');
  const runs=['a','b'].map(model=>({model,answer:4,...inspectProof(q,{answer:4,proof})}));
  const check={id:'id',verdict:proofVerdict(4,runs,false),contentHash:contentKey(q),runs};
  for(let n=0;n<2;n++)attachProof(q,check,q.authoring);
  assert.equal(currentEvidence(q).length,9);
  assert.ok(currentEvidence(q).every(e=>e.source.kind==='calculation'));
  q.blocks[0].lines[1].text='바뀐 조건';assert.equal(currentEvidence(q).length,0);
  q.ask='<보기>에서 옳지 않은 것만 고르면?';
  assert.equal(inspectProof(q,{answer:2,proof}).inferred,2);
});
test('확인한 자료의 실제 문장과 존재하는 칸만 연결한다',()=>{
  const q=combo(),quote='직선 위에서 속도가 일정하다.',ref='book',hit={ref,kind:'textbook',quote,page:8};
  const row={target:'ㄱ',ref,quote,claim:'속도 조건',page:88};
  const {used,sources}=verifiedMaterial(q,[row,{...row,ref:'fake'},{...row,quote:'원문에 없는 가짜 문장'},{...row,target:'없는 칸'}],new Map([[ref,hit]]));
  assert.equal(used.length,1);assert.equal(sources.get(used[0].ref).page,8);
});
test('선반과 절벽의 단순 수치 표를 기본값에서 제외하고 명시 요청과 비교표는 보존한다',()=>{
  const rows=a=>a.map(r=>r.map(value=>({value})));
  const q={blocks:[{kind:'text',text:'절벽에서 던진 공이 선반에 닿는다.'},{kind:'table',table:{cells:rows([['h','속력','중력 가속도'],['20 m','7.5 m/s','10 m/s²']])}}]};
  assert.match(tableIssue(q,''),/상황 그림/);
  assert.match(tableIssue(q,'그림 없이 글로 줘'),/지문/);
  assert.equal(tableIssue(q,'그림 없이 표로 제시해 줘'),'');
  assert.ok(briefIssues(q,'포물선 문항').length);
  q.blocks[0].text='실험 결과를 분석한다.';
  q.blocks[1].table.cells=rows([['시각','0','1','2'],['속력','1','3','5']]);
  assert.equal(tableIssue(q,''),'');
});
test('문항 대화의 명시적인 요청과 수정 기본값을 구분한다',()=>{
  for(const [text,stage] of [['기출 분석해 줘','analysis'],['새 문항 만들어 줘','draft'],['아이디어 구상','design'],['여기만 다시','correction']])
    assert.equal(stageFor(text,{editing:true}),stage);
});

test('제3 풀이까지 진술이 모두 같은 번호 전사 오류와 실제 의견 충돌을 구분한다',()=>{
  const q=combo();
  const runs=[3,4,4].map((answer,i)=>({model:String(i),answer,...inspectProof(q,{answer,proof:[true,false,true].map(truth=>({truth,why:'계산'}))})}));
  assert.equal(proofVerdict(4,runs,true),'pass');
  assert.equal(proofVerdict(3,runs,true),'fail');
  runs[0].proof[1].truth=true;
  assert.equal(proofVerdict(4,runs,true),'doubt');
});
test('선반이 가한 충격량에 필요한 조건은 학생용 자료에 있어야 한다',()=>{
  const q=combo();
  q.blocks.unshift({kind:'text',text:'공이 수평한 선반에 충돌하였다.'});
  q.blocks[1].lines[2].text='선반이 공에 가한 충격량은 7 N·s이다.';
  q.explanation='중력의 충격량은 무시한다.';
  assert.match(briefIssues(q,'').join(),/접촉력/);
  q.blocks[0].text+=' 충돌 중 중력의 충격량은 무시한다.';
  assert.deepEqual(briefIssues(q,''),[]);
});

test('비어 있는 선지는 두 모델이 번호만 맞혀도 통과하지 않는다',()=>{
  const q=combo();
  q.choices[1].text='';
  const result=inspectProof(q,{answer:4});
  assert.ok(result.proofIssue);
  assert.equal(proofVerdict(4,['a','b'].map(model=>({model,answer:4,...result})),false),'doubt');
});

test('정답이 같아도 교육과정 연결이 불확실하면 확인 대상으로 남긴다',async()=>{
  const {solveWarning}=await import('../assets/harness/model/quality.js');
  const check={verdict:'pass',runs:['sonnet','opus'].map(model=>({model,answer:2,curriculum:'맞음',level:'안'})),curriculumRefs:[{ref:'kr-2015:[12물리Ⅰ02-01]'}]};
  assert.equal(solveWarning(check),'');
  assert.match(solveWarning({...check,curriculumRefs:[]}),/교육과정/);
  check.runs[1].curriculum='모름';
  assert.match(solveWarning(check),/교육과정 확인/);
  assert.equal(check.verdict,'pass');
  assert.equal(solveWarning({...check,verdict:'fail'}),'');
});

test('같은 답과 수정 의견은 불일치가 아니며 추가 검산으로 통과시키지 않는다',async()=>{
  const {solveWarning,solveVerdict}=await import('../assets/harness/model/quality.js');
  const {proofVerdict}=await import('../assets/harness/model/solve-proof.js');
  const runs=['opus','sonnet'].map(model=>({model,answer:2,judge:'고치면',curriculum:'어긋남'}));
  assert.equal(solveVerdict(2,runs),'pass');
  assert.equal(needsArbiter(runs),false);
  assert.equal(proofVerdict(2,runs,false),'doubt');
  assert.equal(solveWarning({runs,verdict:'doubt'}),'교육과정 불일치');
  runs[0].answer=3;
  assert.equal(needsArbiter(runs),true);
  assert.match(solveWarning({runs,verdict:'doubt'}),/갈림/);
});
