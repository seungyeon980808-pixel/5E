import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {importParagraphs} from '../js/rhwp-document.js';
import {insertApprovedQuestion} from '../assets/exampool/sheet/native-transfer.js';
import {validate} from '../assets/exampool/sheet/model.js';
import {questionFingerprint} from '../assets/exampool/sheet/typeset-model.js';
import {paginateQuestions,examPlan,paperMix,paperMixMessage} from '../assets/exampool/sheet/exam-layout.js';
import {newExam,addToExam,removeFromExam,moveInExam,dropBeforeIndex,libraryQuestions,examOf,normalizeExams} from '../assets/exampool/sheet/exams.js';
import {filteredQuestions,workflowOf} from '../assets/exampool/sheet/views.js';
const examples=JSON.parse(await fs.readFile(new URL('../assets/exampool/sheet/examples.json',import.meta.url),'utf8'));
const data=()=>structuredClone(examples);

test('workflow is draft by default, validated, and not part of the typesetting fingerprint',async()=>{
  const d=data(),q=d.questions[0];assert.equal(workflowOf(q),'draft');
  const before=await questionFingerprint(q);q.workflow='complete';validate(d);
  assert.equal(await questionFingerprint(q),before);
  q.workflow='published';assert.throws(()=>validate(d),/초안·검토 중·완성/);
});

test('cards filter by status, type and text',()=>{
  const d=data();d.questions[1].workflow='review';
  assert.deepEqual(filteredQuestions(d,{status:'review'}).map(q=>q.id),[d.questions[1].id]);
  assert.equal(filteredQuestions(d,{status:'draft'}).length,d.questions.length-1);
  assert.equal(filteredQuestions(d,{status:'draft',query:'없는 말'}).length,0);
});

test('exams keep order, a question belongs to one exam, the rest stay in the library, and pages pack whole questions',()=>{
  const d=data(),[a,b,c]=d.questions.map(q=>q.id),e1=newExam('중간고사'),e2=newExam('수행평가');d.exams=[e1,e2];
  addToExam(d,e1.id,a);addToExam(d,e1.id,b);addToExam(d,e1.id,c);validate(d);
  assert.deepEqual(e1.items,[a,b,c]);
  assert.ok(moveInExam(d,e1.id,c,1));assert.deepEqual(e1.items,[a,c,b]);assert.equal(moveInExam(d,e1.id,a,0),false);
  addToExam(d,e2.id,c);assert.deepEqual(e1.items,[a,b],'moving to another exam removes it from the first');assert.equal(examOf(d,c).id,e2.id);
  removeFromExam(d,c);assert.ok(libraryQuestions(d).some(q=>q.id===c),'removed questions return to the library');
  e1.items.push('missing');assert.throws(()=>validate(d),/시험지 구성/);e1.items.pop();
  e2.items.push(a);assert.throws(()=>validate(d),/시험지 구성/,'one question cannot sit in two exams');e2.items.pop();
  assert.deepEqual(paginateQuestions([{id:'x',height:200},{id:'y',height:100},{id:'z',height:300}],{height:267,columns:2,gap:6}).map(p=>p.columns),[[['x'],['y']],[['z'],[]]]);
});

test('the old single exam set becomes the first drafting exam',()=>{
  const d=data(),[a,b]=d.questions.map(q=>q.id);delete d.exams;d.examSet={items:[a,b]};normalizeExams(d);
  assert.equal(d.exams.length,1);assert.equal(d.exams[0].status,'drafting');assert.deepEqual(d.exams[0].items,[a,b]);assert.equal(d.examSet,undefined);
});

test('exam plan uses saved typesetting heights and lists questions that still need typesetting',()=>{
  const d=data(),[a,b]=d.questions,e=newExam('시험');d.exams=[e];addToExam(d,e.id,a.id);addToExam(d,e.id,b.id);
  a.typeset={verified:true,metrics:{usedHeightMm:180}};
  const plan=examPlan(d,e);
  assert.equal(plan.items[0].height,180);assert.equal(plan.items[0].ready,true);
  assert.deepEqual(plan.missing.map(x=>x.id),[b.id]);
});

// 10-28 결정: 단 폭이 섞이면(또는 비었으면) 수능 형태 B4 2단 — 다른 단 폭 문항은 만들 때 그 단 폭으로 다시 조판한다.
test('exam paper follows the questions: one paper keeps it, mixed papers use the KICE B4 two-column page',async()=>{
  const {examPage,EXAM_PAGE}=await import('../assets/exampool/sheet/exam-layout.js');
  const item=paper=>({q:{typeset:{profile:{paper,columns:2}}}}),kice={...EXAM_PAGE,paper:'B4',heightMm:334};
  assert.deepEqual(examPage([item('B4'),item('B4')]),kice);assert.equal(examPage([item('A4'),item('A4')]),EXAM_PAGE);
  assert.deepEqual(examPage([item('B4'),item('A4')]),kice);assert.deepEqual(examPage([]),kice);
  assert.equal(examPage([{q:{paper:'B4'}}]).paper,'B4');
});

// 11-01: 학교 양식 용지(B5·레터·8절 등)를 문항 기준 용지로 쓸 수 있게 넓혔다 — 모르는 용지는 여전히 막는다.
test('question paper is optional and limited to the known papers',async()=>{
  const {validate,newQuestion,FORMAT}=await import('../assets/exampool/sheet/model.js');
  const q=newQuestion('1');q.paper='B4';validate({format:FORMAT,questions:[q],documents:[]});
  q.paper='B5';validate({format:FORMAT,questions:[q],documents:[]});
  q.paper='Tabloid';assert.throws(()=>validate({format:FORMAT,questions:[q],documents:[]}),/기준 용지/);
});

test('an exam whose questions were typeset on different papers is reported as mixed',()=>{
  const d=data(),exam=newExam('섞인 시험지');d.exams=[exam];for(const q of d.questions)addToExam(d,exam.id,q.id);
  d.questions[0].typeset={profile:{paper:'B4',columns:2},verified:true,metrics:{usedHeightMm:100}};d.questions[1].paper='A4';
  const {mixed}=examPlan(d,exam);
  // 용지를 정하지 않은 새 문항(3번)은 수능 형태 B4가 기본(10-28).
  assert.deepEqual(mixed,[{paper:'B4',numbers:[d.questions[0].number,d.questions[2].number]},{paper:'A4',numbers:[d.questions[1].number]}]);
  assert.match(paperMixMessage(mixed),/용지가 섞여 있습니다\(B4 1번·3번 \/ A4 2번\)/);
  for(const q of d.questions)q.typeset={profile:{paper:'B4',columns:2},verified:true};
  assert.equal(paperMix(examPlan(d,exam).items),null,'one paper is not mixed');
});

test('끌어 놓기: 파란 선(그 문항 앞)에 정확히 놓인다(M17)',()=>{
  const drop=(items,id,before)=>{const next=[...items],to=dropBeforeIndex(next,id,before);next.splice(next.indexOf(id),1);next.splice(to,0,id);return next.join('');};
  assert.equal(drop([...'ABCD'],'A','C'),'BACD');assert.equal(drop([...'ABCD'],'D','B'),'ADBC');assert.equal(drop([...'ABCD'],'B','C'),'ABCD');assert.equal(dropBeforeIndex([...'AB'],'A','Z'),-1);
});

function paragraphTarget(run){
  let count=3;
  const calls=[];
  return {calls,getParagraphCount:()=>count,importParagraphBlock(_source,json){
    const options=JSON.parse(json),{dryRun,request}=options;
    calls.push(options);
    const size=request.sourceEnd-request.sourceStart,start=request.insertBefore;
    const result={targetSection:request.targetSection,inserted:{start,end:start+size}};
    if(!dryRun)count+=size;
    return run({dryRun,operationResult:{result}},()=>count++);
  }};
}
const approved={getParagraphCount:()=>4};

test('승인 문항은 용지 문단을 제외하고 사전 검사와 실제 삽입에서 같은 구역과 범위를 쓴다',()=>{
  const target=paragraphTarget(reply=>JSON.stringify(reply));
  assert.deepEqual(insertApprovedQuestion(target,approved,2,1,{preflight:true}),{start:1,end:4});
  assert.deepEqual(target.calls.map(x=>x.dryRun),[true,false]);
  for(const {request} of target.calls)assert.deepEqual(request,{
    sourceSection:0,sourceStart:1,sourceEnd:4,targetSection:2,insertBefore:1,count:1,
  });
  assert.equal(target.getParagraphCount(),6);
});

test('사전 검사가 실패하거나 문서를 바꾸면 실제 삽입을 중단한다',()=>{
  for(const run of [()=>({ok:false}),()=>({ok:true}),(r,add)=>{add();return r;}]){
    const target=paragraphTarget(run);
    assert.throws(()=>insertApprovedQuestion(target,approved,0,1,{preflight:true}));
    assert.equal(target.calls.length,1);
  }
});

test('문단 범위·구역·삽입 개수가 다르거나 오류가 함께 오면 성공으로 처리하지 않는다',()=>{
  for(const run of [
    r=>{r.operationResult.result.inserted.end--;return r;},
    r=>{r.operationResult.result.targetSection++;return r;},
    r=>({...r,ok:false}),r=>({...r,dryRun:true}),
    (r,add)=>{add();return r;},()=>undefined,
  ])assert.throws(()=>insertApprovedQuestion(paragraphTarget(run),approved,0,1));
  const target=paragraphTarget(r=>r);
  assert.throws(()=>insertApprovedQuestion(target,{getParagraphCount:()=>1},0,1));
  assert.equal(target.calls.length,0);
});

test('문단을 이미 추가한 뒤의 오류는 팔레트의 대체 삽입을 다시 부르지 않는다',()=>{
  const target=paragraphTarget(()=>{throw Error('paragraph block implicit source outline');});
  assert.throws(()=>importParagraphs(target,approved,0,1,{dryRun:true}),/implicit source outline/);
  assert.throws(()=>importParagraphs(target,approved,0,1),/^Error: 한글 문서 작업을 완료하지 못했습니다/);
});
