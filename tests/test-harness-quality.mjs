import test from 'node:test';
import assert from 'node:assert/strict';
import {verdict,parseSolve,wantsFinal,buildSolvePrompt} from '../assets/harness/ai.js';
import * as X from '../assets/harness/model/examset.js';
import {stopFigureRetry,contentKey,scopeKey,currentCheck,figureReviewKey,reviewStatus,parseFigureReview} from '../assets/harness/model/quality.js';
const question=()=>({id:'q',ask:'어느 것인가?',blocks:[{id:'b',kind:'figure',figure:{data:'png'}}],choices:[],answer:2,explanation:'정답은 ③'});
test('복수정답 경고가 번호 일치보다 우선한다',()=>{
  const pair=[{answer:3,multiple:[2,3]},{answer:3}];
  assert.equal(verdict(3,pair),'doubt');assert.equal(X.verdictOf(3,pair),'doubt');
  assert.equal(parseSolve('{"answer":3,"multiple":[0,6]}').ok,false);
  assert.equal(verdict(3,[{model:'a',answer:3},{model:'a',answer:3}]),'single');
});
test('근거와 풀이를 현재 내용·과목에 한정하고 최근 검사 실패 시 과거 통과를 표시하지 않는다',()=>{
  const q=question(),w=X.newExamset();
  q.authoring={contentHash:'a',evidence:[{target:'ask',judgement:'direct',reviewVersion:'b'}]};
  assert.equal(X.cellEvidence(q,'ask'),'missing');
  q.authoring.evidence.push({target:'ask',judgement:'direct',questionKey:contentKey(q)});
  const c={qid:q.id,contentHash:contentKey(q),scope:scopeKey(w,q),verdict:'pass'};w.checks.push(c);
  assert.equal(currentCheck(w,q),c);assert.equal(X.cellEvidence(q,'ask'),'ok');
  q.blocks[0].figure.data='pNg';assert.equal(currentCheck(w,q),null);assert.equal(X.cellEvidence(q,'ask'),'missing');
  q.blocks[0].figure.data='png';q.explanation='수정';assert.equal(currentCheck(w,q),null);
  q.explanation='정답은 ③';w.meta.grade.value='중3';assert.equal(currentCheck(w,q),null);
  w.meta.grade.value=null;w.checks.push({...c,verdict:'skipped',runs:[]});assert.equal(currentCheck(w,q).verdict,'skipped');
});
test('그림 검수 실패·상충·빈 응답을 통과시키지 않는다',()=>{
  for(const text of ['','검토 중','{}','{"ok":true,"problems":["오류"]}','{"ok":false,"problems":[]}'])assert.throws(()=>parseFigureReview(text));
  assert.equal(parseFigureReview('{"ok":true,"problems":[]}'),null);
  assert.deepEqual(parseFigureReview('{"ok":false,"problems":["방향"]}').problems,['방향']);
});
test('수준·범위·근거 미확인은 종합 통과 불가',()=>{
  const q=question();q.blocks=[];const run={answer:3,level:'안',curriculum:'맞음',judge:'그대로'};
  const c={runs:[run,{...run}],verdict:'pass',curriculumRefs:[{title:'근거'}]};
  assert.equal(reviewStatus(q,c),'그대로');assert.equal(reviewStatus(q,c,{missing:true}),'확인 필요');
  c.runs[1].curriculum='모름';assert.equal(reviewStatus(q,c),'확인 필요');
  c.runs[1].curriculum='어긋남';assert.equal(reviewStatus(q,c),'고치면');
});
test('서술형 독립 풀이에는 채점 기준을 요구하고 모범 답안은 가린다',()=>{
 const prompt=buildSolvePrompt({...question(),type:'서술형',modelAnswer:'비공개'});
 assert.match(prompt,/채점/);assert.doesNotMatch(prompt,/비공개|정답은 ③/);
});
test('확정 철회·질문·버전 언급은 최종 선언이 아니다',()=>{
 for(const s of ['확정하지 마','확정해도 돼?','v1.0은 언제야','최종본으로 하지 말고 상의하자'])assert.equal(wantsFinal(s),false);
 assert.equal(wantsFinal('최종본으로 확정해 줘'),true);
});
import {rememberStandards,linkStandard} from '../assets/harness/model/quality.js';
import {ensureAuthoring} from '../assets/exampool/authoring/session.js';
import {buildExamsetFile,parseExamsetFile} from '../assets/harness/model/file.js';
test('다른 차례의 검색·가짜 기준은 거부하고 선택한 판본과 평가 제한만 저장한다',async()=>{
  const w=X.newExamset(),turn={};X.addQuestion(w);const q=w.questions[0];ensureAuthoring(q);
  const row={code:'[9과06-02]',ref:'kr-2022:[9과06-02]',text:'기준 본문',limits:['범위 제한']};
  rememberStandards(turn,'2022 개정',[row]);
  assert.equal(linkStandard(q,turn,'가짜'),false);assert.equal(linkStandard(q,{},row.ref),false);
  assert.equal(linkStandard(q,turn,row.ref),true);assert.equal(X.cellEvidence(q,'answer'),'missing');
  const saved=(await parseExamsetFile(await buildExamsetFile(w))).questions[0];
  assert.equal(saved.authoring.evidence[0].source.quote,'기준 본문\n범위 제한');
  assert.equal(saved.standardCode,row.code);assert.equal(X.cellEvidence(saved,'meta'),'ok');
});
test('빈 그림 칸이 채워진 뒤에도 선택한 목표만 유지하고 풀이와 근거는 새로 검토한다',async()=>{
  const w=X.newExamset(),turn={},q=question();q.blocks[0].figure=null;
  ensureAuthoring(q);rememberStandards(turn,'2022',[{ref:'r',code:'[12물리01-02]',text:'등가속도 운동'}]);
  assert.ok(linkStandard(q,turn,'r'));
  q.authoring.evidence.push({target:'answer',judgement:'direct',questionKey:contentKey(q)});
  w.checks.push({qid:q.id,scope:scopeKey(w,q),contentHash:contentKey(q),verdict:'pass'});
  q.blocks[0].figure={data:'속도-시간 그래프'};
  assert.equal(X.cellEvidence(q,'meta'),'ok');
  assert.equal(X.cellEvidence(q,'answer'),'missing');assert.equal(currentCheck(w,q),null);
  q.standardCode='[12물리01-03]';assert.equal(X.cellEvidence(q,'meta'),'missing');
});
test('검수한 그림·글과 다른 내용은 그대로 통과하지 않는다',()=>{
  const q=question(),run={answer:3,level:'안',curriculum:'맞음',judge:'그대로'};
  const c={runs:[run,{...run}],verdict:'pass',curriculumRefs:[{title:'근거'}]};
  assert.equal(reviewStatus(q,c),'확인 필요');
  q.figureSpecs=[{blockId:'b',done:true,checked:{ok:true,key:figureReviewKey(q,'png')}}];
  assert.equal(reviewStatus(q,c),'그대로');
  q.blocks[0].figure.data='pNg';assert.equal(reviewStatus(q,c),'확인 필요');
  q.blocks[0].figure.data='png';q.explanation='바뀐 설명';assert.equal(reviewStatus(q,c),'확인 필요');
});

import {draftStandards,planStandardRefs,requiresTable,draftGuidance} from '../assets/harness/model/draft.js';
import {draftProblems,explanationAnswerIssue} from '../assets/harness/tools.js';
test('성취기준 판본이 겹칠 때는 설계표에서 고른 판본과 과목만 복원한다',async()=>{
  const code='[9과06-02]',recent={code,ref:'kr-2022:'+code+'@과학',text:'개정 본문'},old={code,text:'이전 본문'};
  const api={findStandards:async()=>[recent],find2015:async()=>[old],standardLabel:x=>x.code,
    notes2022:async()=>({commentary:['해설'],limits:['제한']})};
  const plan={standards:[code]},turn={};
  rememberStandards(turn,'2022',[recent]);
  plan.standardRefs=planStandardRefs(plan.standards,turn);
  assert.deepEqual(plan.standardRefs,[recent.ref]);
  const cur=await draftStandards(X.planRow({...plan,no:1}),api);
  assert.match(draftGuidance(plan,cur),/개정 본문\n해설\n제한/);
  assert.equal((await draftStandards({...plan,standardRefs:['kr-2015:'+code]},api)).standards.get('kr-2015:'+code).source.quote,old.text);
  rememberStandards(turn,'2015',[old]);
  assert.deepEqual(planStandardRefs([code],turn),[]);
  for(const row of [{standards:[code]},{standards:['[없는01-01]']},{...plan,standardRefs:['kr-2022:'+code+'@다른과목']}])
    assert.equal((await draftStandards(row,api)).standards.size,0);
});
test('합답형에서 중복 조합과 없는 기호, 정답 불일치를 구분한다',()=>{
  const q={type:'합답형',ask:'옳은 것은?',blocks:[{kind:'bogi',lines:[...'ㄱㄴㄷ'].map(label=>({label,text:'내용 '+label}))}],
    choices:['ㄱ','ㄴ','ㄱ, ㄴ','ㄴ, ㄷ','ㄱ, ㄴ, ㄷ'].map(text=>({text})),answer:2,explanation:'정답(③)'};
  assert.deepEqual(draftProblems(q),[]);
  q.choices[3].text='ㄴㄱ';
  assert.match(draftProblems(q).join(),/같은 선지/);
  q.choices[3].text='ㄹ';
  assert.match(draftProblems(q).join(),/기호/);
  for(const explanation of ['정답(⑤)','정답 1번','정답은 ④이다','정답: ②'])
    assert.ok(explanationAnswerIssue({...q,explanation}));
  assert.equal(requiresTable({twist:'표로 주어진 자료'}),true);
  assert.equal(requiresTable({twist:'좌표를 결정한다'}),false);
  assert.match(draftProblems({...q,type:'서술형',answer:null}).join(),/모범 답안/);
});

import {bindReviewEvidence,evidenceSourceKind} from '../assets/harness/model/quality.js';
import {draftSolveIssues} from '../assets/harness/model/draft.js';
test('교육과정과 기출 PDF 페이지를 교과서로 집계하지 않고 반박 근거를 보존한다',()=>{
  const source={kind:'textbook',title:'ncic-science-2022-33.pdf 116쪽',quote:'원문'};
  const e={source,target:'answer',judgement:'direct'};
  bindReviewEvidence(e,'key');
  assert.equal(e.questionKey,'key');assert.equal(e.source.kind,'curriculum');assert.equal(e.judgement,'missing');
  assert.equal(source.kind,'textbook');
  for(const judgement of ['conflict','refuted']){
    const x={source,judgement,target:'answer'};bindReviewEvidence(x,'key');assert.equal(x.judgement,judgement);
  }
  assert.equal(evidenceSourceKind({...source,title:'p1_2023_11.pdf 4쪽'}),'past');
  assert.equal(evidenceSourceKind({...source,title:'고등학교 과학.pdf 4쪽'}),'textbook');
  assert.equal(evidenceSourceKind({...source,kind:'document'}),'document');
});
test('객관식 선지별 정오표는 부정 발문과 복수 정답을 구분한다',()=>{
  const q={type:'객관식',ask:'옳은 것은?',blocks:[],choices:[...'abcde'].map(id=>({id,text:id})),answer:1};
  const statements=[...'①②③④⑤'].map((target,i)=>({target,truth:i===1}));
  assert.deepEqual(draftSolveIssues(q,{answer:2,statements}),[]);
  assert.ok(draftSolveIssues(q,{answer:4,statements}).length);
  assert.ok(draftSolveIssues(q,{statements:[...statements,{target:'선지 ②',truth:false}]}).length);
  assert.deepEqual(draftSolveIssues({...q,ask:'옳지 않은 것은?'},{statements:statements.map(s=>({...s,truth:!s.truth}))}),[]);
  statements[3].truth=true;assert.ok(draftSolveIssues(q,{statements}).length);
  assert.deepEqual(draftSolveIssues(q,{statements:statements.slice(0,2)}),[]);
});
test('합답형은 실제 보기의 참거짓을 조합한 번호와 대조한다',()=>{
  const q={type:'합답형',ask:'〈보기〉에서 옳은 것은?',blocks:[{kind:'bogi',lines:[...'ㄱㄴㄷ'].map(label=>({label,id:label}))}],
    choices:['ㄱ','ㄴ','ㄱ, ㄴ','ㄴ, ㄷ','ㄱ, ㄴ, ㄷ'].map(text=>({id:text,text})),answer:2};
  const statements=[...'ㄱㄴㄷ'].map((target,i)=>({target,truth:i<2}));
  assert.deepEqual(draftSolveIssues(q,{statements}),[]);
  statements[2].truth=true;assert.ok(draftSolveIssues(q,{statements}).length);
});

test('문장과 표 셀을 마감해도 옆 문장과 옆 셀은 수정할 수 있다',()=>{
  const q=question();
  q.blocks=[{id:'a',kind:'text',text:'첫 문장이다. 다음 문장이다.'},
    {id:'t',kind:'table',table:{cells:[[{value:'시간'},{value:'2'}]]}}];
  X.lockCell(q,'block:a|s|0');
  X.lockCell(q,'block:t|0|1');
  const locked=c=>X.touchedLocks(q,c).length;
  assert.equal(locked({path:'passage',value:'첫 문장이다. 바꾼 문장이다.'}),0);
  assert.equal(locked({path:'block',id:'a',value:'바꾼 문장이다. 다음 문장이다.'}),1);
  assert.equal(locked({path:'table',id:'t',cells:[['초','2']]}),0);
  assert.equal(locked({path:'table',id:'t',cells:[['시간','3']]}),1);
  assert.equal(locked({path:'table',id:'t',cells:[['시간']]}),1);
});
test('제안을 받은 뒤에 문항을 마감해도 반영할 때 다시 보호한다',()=>{
  const w=X.newExamset(),q=question();w.questions.push(q);
  w.comments.push({id:'c',status:'decided',proposals:[]});
  X.addProposal(w,{qid:q.id,comments:['c'],changes:[{path:'ask',value:'바뀐 발문'}]});
  X.lockCell(q,'question');
  assert.equal(X.applyDecided(w).skipped.length,1);
  assert.equal(w.questions[0].ask,'어느 것인가?');
});


test('마감한 선지와 정답이 한 제안이면 정답만 따로 바뀌지 않는다',()=>{
  const w=X.newExamset(),q=question();w.questions.push(q);
  q.choices=[1,2,3,4,5].map(i=>({id:'c'+i,text:String(i)}));
  const cid=X.addComment(w,{qid:q.id,text:'선지와 정답 수정'});
  X.addProposal(w,{qid:q.id,comments:[cid],changes:[{path:'choice',index:1,value:'6'},{path:'answer',value:2}]});
  X.lockCell(q,'choice:c2');X.updateComment(w,cid,{status:'decided'});
  assert.deepEqual(X.applyDecided(w).changedQids,[]);
  assert.equal(w.questions[0].answer,2);
  assert.equal(w.proposals[0].state,'current');
});
test('같은 표에서 먼저 반영한 셀을 다음 제안이 되돌리지 않는다',()=>{
  const w=X.newExamset(),q=question();w.questions.push(q);
  q.blocks=[{kind:'table',id:'t',table:{cells:[[{value:'가'},{value:'나'}],[{value:'1'},{value:'2'}]]}}];
  for(const row of [['A','나'],['가','B']]){
    const cid=X.addComment(w,{qid:q.id,text:'열 제목'});
    X.addProposal(w,{qid:q.id,comments:[cid],changes:[{path:'table',id:'t',cells:[row,['1','2']]}]});
    X.updateComment(w,cid,{status:'decided'});
  }
  X.applyDecided(w);
  assert.deepEqual(X.currentValue(w.questions[0],{path:'table',id:'t'})[0],['A','B']);
});


test('정답이 없다는 판정은 모델 호출 실패와 다르게 처리한다',()=>{
  const none={answer:null,judge:'고치면',note:'모든 선지가 거짓이다.'};
  assert.equal(verdict(2,[none,{answer:2}]),'doubt');
  assert.equal(verdict(2,[{answer:null,failed:true},{answer:2}]),'single');
  assert.equal(verdict(2,[none,{answer:2},{answer:2}]),'doubt');
});
test('같은 표 셀을 다르게 고친 제안은 앞서 채택한 값을 덮지 않는다',()=>{
  const w=X.newExamset(),q=question();w.questions.push(q);
  q.blocks=[{kind:'table',id:'t',table:{cells:[[{value:'가'}]],headerRows:0}}];
  for(const value of ['A','B']){
    const cid=X.addComment(w,{qid:q.id,text:'제목'});
    X.addProposal(w,{qid:q.id,comments:[cid],changes:[{path:'table',id:'t',cells:[[value]]}]});
    X.updateComment(w,cid,{status:'decided'});
  }
  assert.equal(X.applyDecided(w).errors.length,1);
  assert.deepEqual(X.currentValue(w.questions[0],{path:'table',id:'t'}),[['A']]);
});


import {needsMeaningReview,draftReview} from '../assets/harness/model/draft.js';
test('배점이 낮아도 문장형 선지는 동시 발생과 인과관계의 혼동을 재검토한다',()=>{
  const item={type:'객관식',points:2,choices:[{text:'근육 수축 중 ATP가 합성된다.'}]};
  assert.equal(needsMeaningReview(item),true);
  assert.equal(needsMeaningReview({...item,choices:[{text:'2 m/s²'}]}),false);
  assert.match(draftReview({},[]),/직접 원인과 동시 발생/);
});


import {draftCorrection} from '../assets/harness/model/draft.js';
test('객관식의 원문자 선지만 교정하고 실제 보기와 모호한 번호는 추측하지 않는다',()=>{
 const q={type:'객관식',blocks:[],choices:[{},{},{}]};
 const ch={path:'bogi',line:'③',value:'변경'};
 assert.deepEqual(draftCorrection(q,ch),{path:'choice',index:2,value:'변경'});
 for(const line of ['3','ㄷ','③번'])assert.equal(draftCorrection(q,{...ch,line}).path,'bogi');
 assert.equal(draftCorrection({...q,blocks:[{kind:'bogi'}]},ch),ch);
});

test('그림 검수는 로그인·한도·취소에 같은 요청을 중복 전송하지 않는다',()=>{
  for(const e of [{need:'login'},{cancelled:true},{code:'CODEX_NOT_LOGGED_IN'},Error('429'),Error('인증 한도')])assert.equal(stopFigureRetry(e),true);
  for(const e of [Error('검사 결과 형식 오류'),Error('timeout')])assert.equal(stopFigureRetry(e),false);
});
