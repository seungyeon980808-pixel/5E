import test from 'node:test';
import assert from 'node:assert/strict';
import {needsFigure,pairedFigures,figureSlot,draftError,draftLevel,draftPrompt,lengthLine,isBlankDraft,polishAsks,needsCorrection,correctionPrompt,unresolvedAnswer,finalProblems} from '../assets/harness/model/draft-request.js';
import {draftGuidance,requiresTable,draftReview,draftSolveIssues,needsMeaningReview} from '../assets/harness/model/draft.js';
import {physicsGuidance,physicsChecks,directionShortcut} from '../assets/harness/model/physics.js';
import {briefPrompt,briefIssues} from '../assets/harness/model/physics-brief.js';
import {subjectCode,lengthCheck,SUNEUNG_LEN,EXPLANATION_MEMO,explanationAnswers,explanationAnswerIssue,missingMaterial,draftProblems} from '../assets/harness/tools.js';

// ── 분리 전 app.js draftRow 본문을 그대로 옮긴 기준(바이트 비교용). 고치지 말 것. ──
const FORM_TYPE={combo:'합답형',single:'객관식',pair:'객관식',talk:'객관식',essay:'서술형'};
function legacyPrompt(row,m,rules,standards,feedback,level){
  const retry=feedback?'\n이전 초안의 오류를 해소해 처음부터 다시 작성한다. '+feedback:'';
  const needFigure=row.figure&&row.figure!=='none';
  const text=`새 문항 초안을 써 줘. 시험: ${[m.subject?.value,m.grade?.value,m.examName?.value].filter(Boolean).join(' ')} · 범위: ${[].concat(m.range?.value||[]).join(', ')}.
설계표 ${row.no}번: 소단원 ${row.unit||''} · 난이도 ${row.difficulty||''} · 배점 ${row.points||''}점 · 유형 ${row.form||''} · 자료 구조 ${row.structure||''} · 평가할 사고 ${row.twist||''} · 그림 ${row.figure||''}.
${rules?`출제 규칙:\n${rules}\n`:''}${draftGuidance(row,standards)}${retry}${level}\n${needFigure?`, 이 문항은 그림이 있는 문항이니 빈 「${row.figure==='code'?'그래프':'그림'}」 칸의 제작 명세를 figures에 꼭 1개 이상 써 줘(slot은 그 칸 이름, ${row.figure==='convert'?'기출 그림을 바탕으로 바꿔 그리는 명세':row.figure==='code'?'kind=graph, 축·단위·값을 정확히':'kind=image'}). 장치·상황 모식도와 그래프가 함께 필요하면 명세를 둘로 나눠(kind=image 모식도 하나, kind=graph 그래프 하나) 한 명세에 섞지 마`:''}. ${row.answerTarget?`정답은 ${'①②③④⑤'[row.answerTarget-1]}이 되게 써 줘(시험지 전체 정답 분포를 고르게 맞춘 것). 합답형이면 옳은 보기 조합이 ${'①②③④⑤'[row.answerTarget-1]} 자리 선지가 되게.`:''}`;
  return text;
}
function legacyLenLine(m,needFigure){
  const code=subjectCode(m.subject?.value),LEN=SUNEUNG_LEN[code];
  return LEN?`\n글 길이(수능 ${m.subject.value} 기준): 지문·조건·〈보기〉·발문을 합쳐 공백·수식 기호 빼고 ${LEN[0]}자 안팎, ${LEN[1]}자를 넘지 않게. ${needFigure?'상황·배치·운동·장치·그래프는 글로 길게 풀지 말고 그림 칸 명세(figures)로 준다.':''}`:'';
}
async function legacyLevel(row,m,findKice){
  let level='';
  try{const pts=Number(row.points)||0;const k=await findKice({query:`${row.unit||''} ${row.twist||''}`,subject:m.subject?.value||'',limit:10});const same=(k.results||[]).filter(c=>!pts||Number(c.points)===pts).slice(0,3);
    level=`\n난도 기준(평가원): ${pts>=3?'3점 = 자료 해석과 계산·추론을 2단계 이상 이어야 풀리고, 〈보기〉 가운데 적어도 하나는 중간 결론(값·대소)을 먼저 구해야 판단된다. 개념 확인만으로 풀리면 안 된다.':'2점 = 개념 확인이나 자료 한 단계 읽기로 풀린다.'}${row.difficulty?` 설계표 난이도 「${row.difficulty}」를 지킨다.`:''}${same.length?`\n같은 배점 평가원 기출의 출제 틀(이 수준으로, 소재·자료는 새로): ${same.map(c=>`${c.title} 「${c.template}」${c.trap?` 함정: ${c.trap}`:''}`).join(' / ')}`:''}`;}catch{}
  return level;
}
function legacyAsks(q,row,m,resp,draftSolve,physics,brief){
  const code=subjectCode(m.subject?.value);
  const lc=lengthCheck({...q,blocks:q.blocks},code,0),long=lc.error&&/너무 길어요/.test(lc.error),mis=explanationAnswerIssue(q),memo=EXPLANATION_MEMO.test(String(q.explanation||'')),miss=missingMaterial({...q,figureSpecs:resp.figures||[]});
  const asks=[long?`글(지문·조건·〈보기〉·발문)이 ${lc.len}자로 수능 ${m.subject.value} 문항보다 길어. ${lc.cap}자 이하로 줄여(같은 말 되풀이·쓰이지 않는 조건·그림에 이미 있는 정보를 글에서 뺌).`:'',mis?mis+' 정답 칸과 해설이 같은 답을 가리키게 맞춰(어느 쪽이 맞는지 다시 풀어서).':'',memo?'해설에 원문 비교·단계 수 같은 작업 메모가 있어. 해설은 학생이 읽는 풀이만 남겨.':'',(!explanationAnswers(q).length&&q.type!=='서술형')?'해설 끝에 「따라서 정답은 ○이다.」 문장을 넣어.':'',miss.length?miss.join(' / ')+'. 글이 말하는 자료를 칸으로 넣어(표는 표 칸에 행·열 값을 모두).':''].filter(Boolean);
  asks.push(...draftSolveIssues(q,draftSolve),...(physics?briefIssues(q,brief):[]));
  const shortcut=physics&&directionShortcut(q,row.unit+' '+row.twist);
  if(shortcut)asks.push(shortcut);
  if(resp.review?.axes?.answer?.status==='issue')asks.push('초안 검토에서 제기된 정답 문제를 먼저 해결한다. '+(resp.review.axes.answer.note||''));
  return asks;
}
function legacyCorrection(row,specs,physics,brief,asks){
  return [draftReview(row,specs),...(physics?[
    briefPrompt(brief),physicsChecks(row.unit+' '+row.twist),
    '교사의 발상과 평가 목표를 원래대로 지킨다. 학생이 표 없이도 답을 고를 수 있는지 확인하고, 해설의 계산을 믿지 말고 에너지와 운동 방향도 다시 대조한다. 불가능한 수치나 복수 해가 있으면 조건·표·정답·해설까지 함께 고친다. 교정 불가 시 review.axes.answer.status=issue.'
  ]:[]),...asks].join('\n');
}
function legacyProblems(q,row,draftSolve,physics,brief){
  const needFigure=row.figure&&row.figure!=='none';
  const problems=draftProblems(q);
  if(!problems.length)problems.push(...draftSolveIssues(q,draftSolve));
  problems.push(...(physics?briefIssues(q,brief):[]));
  if(requiresTable(row)&&!q.blocks.some(b=>b.kind==='table'))problems.push('설계한 자료표가 없음');
  if(row.form&&FORM_TYPE[row.form]!==q.type)problems.push('설계표 문항 유형과 다름');
  const requiredKind=row.figure==='code'?'graph':'image';
  if(needFigure&&(!q.blocks.some(b=>b.kind==='figure')||!q.figureSpecs.some(f=>f.description?.trim()&&f.kind===requiredKind)))
    problems.push('설계한 그림이나 그래프의 제작 명세가 없음');
  if(row.figure==='none'&&q.figureSpecs.length)problems.push('그림 없는 문항으로 설계했는데 그림을 요구함');
  return problems;
}

// ── 고정 자료 ──
const metas=[
  {subject:{value:'화학Ⅰ'},grade:{value:'고2'},examName:{value:'1학기 기말'},range:{value:['산과 염기','중화 반응']}},
  {subject:{value:'물리학Ⅰ'},range:{value:'운동량'}},
  {subject:{value:'통합과학'},grade:{value:'고1'}},
  {}
];
const rows=[
  {no:1,unit:'중화 반응',difficulty:'상',points:3,form:'combo',structure:'표',twist:'실험 결과 표 해석',figure:'none',answerTarget:4},
  {no:2,unit:'운동량 보존',difficulty:'중',points:2,form:'single',twist:'충돌 전후 비교',figure:'image'},
  {no:3,unit:'등가속도',points:'',form:'pair',figure:'code',answerTarget:1},
  {no:4,figure:'convert',form:'essay'},
  {no:5},
  {no:6,unit:'산화 환원',form:'talk',figure:'none',answerTarget:5},
  {no:7,unit:'역학적 에너지',form:'essay',figure:'code',structure:'그래프'},
  {no:8,unit:'세포',form:'single',figure:'convert',answerTarget:2}
];
const turns=[
  {standards:new Map()},
  {standards:new Map([['kr-2022:[12화학01-02]',{code:'[12화학01-02]',source:{title:'[12화학01-02] 성취기준',quote:'중화 반응을 설명한다.'}}]])}
];
const choices=texts=>texts.map((t,i)=>({id:'c'+i,text:t}));
const goodQ=()=>({type:'객관식',ask:'이에 대한 설명으로 옳은 것은?',blocks:[{kind:'text',text:'수레 A와 B가 마주 보고 움직인다.'}],
  choices:choices(['속력이 같다','질량이 같다','운동량이 같다','에너지가 같다','방향이 같다']),answer:2,explanation:'풀이를 한다. 따라서 정답은 ③이다.',figureSpecs:[]});

test('초안 요청 글은 분리 전과 바이트가 같다',()=>{
  let n=0;
  for(const m of metas)for(const row of rows)for(const standards of turns)
    for(const rules of ['','- 계산 문항은 단위를 쓴다\n- 보기는 세 개'])
      for(const feedback of ['','발문이 비어 있음'])for(const level of ['','\n난도 기준(평가원): 2점']){
        assert.equal(draftPrompt(row,{meta:m,rules,standards,feedback,level}),legacyPrompt(row,m,rules,standards,feedback,level));n++;
      }
  assert.equal(n,512);
  // 기본값: rules·feedback·level을 빼도 빈 글과 같다.
  assert.equal(draftPrompt(rows[0],{meta:metas[0],standards:turns[0]}),legacyPrompt(rows[0],metas[0],'',turns[0],'',''));
});

test('그림 칸·길이 줄',()=>{
  assert.deepEqual(rows.map(needsFigure),[false,true,true,true,false,false,true,true]);
  assert.deepEqual(rows.map(figureSlot),['그림','그림','그래프','그림','그림','그림','그래프','그림']);
  for(const m of metas)for(const f of [true,false])assert.equal(lengthLine(m,f),legacyLenLine(m,f));
  assert.equal(lengthLine(metas[2],true),'');
  assert.match(lengthLine(metas[0],false),/^\n글 길이\(수능 화학Ⅰ 기준\): .*161자 안팎, 273자를 넘지 않게\. $/);
});

test('수준 기준: 평가원 기출 조회 글과 실패 처리',async()=>{
  const results=[{title:'2025 수능 3번',template:'표 해석',trap:'단위',points:3},{title:'2024 6월 5번',template:'그래프',points:2},{title:'2024 9월 7번',template:'비교',points:3}];
  for(const m of [metas[0],metas[2]])for(const row of rows){
    const calls=[],fake=async a=>{calls.push(a);return {results};};
    const got=await draftLevel(row,{subject:m.subject?.value||'',physics:false,numeric:null,brief:''},{findKice:fake,cardById:()=>assert.fail(),note:()=>assert.fail()});
    assert.equal(got.level,await legacyLevel(row,m,async()=>({results})));
    assert.deepEqual(got.references,[]);
    assert.equal(calls.length,1);
  }
  // 일반 과목의 조회 실패는 기록 없이 빈 수준 글.
  const fail=async()=>{throw Error('끊김');};
  assert.deepEqual(await draftLevel(rows[0],{subject:'화학Ⅰ',physics:false},{findKice:fail,note:()=>assert.fail()}),{level:'',references:[]});
  // 물리: 실패는 기록하고, 수치형이면 수준 글을 붙이지 않는다.
  const notes=[];
  const numeric=await draftLevel(rows[1],{subject:'물리학Ⅰ',physics:true,numeric:{},brief:''},{findKice:fail,cardById:()=>null,note:(k,d)=>notes.push([k,d])});
  assert.deepEqual(numeric,{level:'',references:[]});
  assert.deepEqual(notes,[['physics-reference-unavailable',{no:2,error:'끊김'}]]);
  // 물리 수치형 아님: 조회 질의는 소단원+평가 목표(없으면 brief), 수준 글은 물리 지침 뒤에 충돌 씨앗.
  const asked=[];
  const ai=await draftLevel({...rows[1],twist:''},{subject:'물리학Ⅰ',physics:true,numeric:null,brief:'두 수레 충돌'},{findKice:async a=>{asked.push(a);return {results:[]};},cardById:()=>null,note:()=>{}});
  assert.deepEqual(asked,[{subject:'물리학Ⅰ',query:'운동량 보존 두 수레 충돌',limit:10}]);
  assert.ok(ai.level.startsWith('\n'+physicsGuidance({...rows[1],twist:''},[])+'\n'));
});

test('빈 초안·재작성 오류',()=>{
  assert.equal(isBlankDraft(goodQ()),false);
  assert.equal(isBlankDraft({ask:' ',blocks:[{kind:'bogi',lines:[{text:''}]},{kind:'text',text:'  '}],choices:choices(['','',' '])}),true);
  assert.equal(isBlankDraft({ask:'',blocks:[{kind:'bogi',lines:[{text:'ㄱ. 참'}]}],choices:[]}),false);
  assert.equal(isBlankDraft({ask:'',blocks:[],choices:choices(['','①'])}),false);
  const e=draftError(['발문이 비어 있음','해설이 비어 있음']);
  assert.equal(e.message,'발문이 비어 있음 / 해설이 비어 있음');
  assert.equal(e.draftIssue,e.message);
  assert.equal(draftError(['가'.repeat(700)]).draftIssue.length,600);
});

test('다듬기 요청과 교정 여부는 분리 전과 같다',()=>{
  const longQ={...goodQ(),blocks:[{kind:'text',text:'가'.repeat(400)+' 표는 실험 결과이다.'}],explanation:'원문과 비교했다. 정답은 ②이다.'};
  const noAnswer={...goodQ(),explanation:'풀이만 있다.'};
  const essay={type:'서술형',ask:'서술하시오.',blocks:[],choices:[],explanation:'',modelAnswer:'답'};
  const resps=[{},{figures:[{kind:'image',description:'수레'}]},{review:{axes:{answer:{status:'issue',note:'정답 둘'}}}},{review:{axes:{answer:{status:'issue'}}}}];
  const solves=[undefined,{statements:[{target:'①',truth:true},{target:'①',truth:false}]}];
  for(const q of [goodQ(),longQ,noAnswer,essay])for(const row of rows)for(const m of metas.slice(0,3))for(const resp of resps)for(const solve of solves)
    for(const [physics,brief] of [[false,''],[true,''],[true,'충돌 후 방향을 묻는다']]){
      const out=polishAsks(q,{row,meta:m,resp,solve,physics,brief});
      const asks=legacyAsks(q,row,m,resp,solve,physics,brief);
      assert.deepEqual(out.asks,asks);
      assert.equal(out.code,subjectCode(m.subject?.value));
      for(const numeric of [null,{}])
        assert.equal(needsCorrection(q,{row,numeric,asks}),!!(!numeric&&(asks.length||needsMeaningReview(q)||Number(row.points)>=3||row.form==='combo')));
    }
  // 기록용 값: 화학Ⅰ 상한 273자를 넘는 글, 작업 메모, 해설 정답 불일치, 표 없음.
  const out=polishAsks(longQ,{row:rows[0],meta:metas[0],resp:{},physics:false,brief:''});
  assert.equal(out.long,true);assert.equal(out.memo,true);assert.ok(out.mis);assert.equal(out.miss.length,1);
  assert.ok(out.lc.len>273);
  assert.equal(out.asks[0],`글(지문·조건·〈보기〉·발문)이 ${out.lc.len}자로 수능 화학Ⅰ 문항보다 길어. 273자 이하로 줄여(같은 말 되풀이·쓰이지 않는 조건·그림에 이미 있는 정보를 글에서 뺌).`);
  // 수치형 초안은 고칠 것이 있어도 교정하지 않는다.
  assert.equal(needsCorrection(goodQ(),{row:rows[0],numeric:{},asks:['x']}),false);
  assert.equal(needsCorrection({...goodQ(),choices:choices(['1','2','3','4','5'])},{row:rows[1],numeric:null,asks:[]}),false);
});

test('교정 요청 글은 분리 전과 같다',()=>{
  const specsList=[[],[{kind:'image',description:'두 수레'}]];
  for(const row of rows)for(const specs of specsList)for(const [physics,brief] of [[false,''],[true,''],[true,'충돌 후 방향']])
    for(const asks of [[],['해설 끝에 「따라서 정답은 ○이다.」 문장을 넣어.','선지별 판단과 정답이 일치하지 않음']])
      assert.equal(correctionPrompt(row,specs,{physics,brief,asks}),legacyCorrection(row,specs,physics,brief,asks));
});

test('교정 뒤 정답 문제가 남았는지',()=>{
  const st=s=>s===undefined?{}:{review:{axes:{answer:{status:s,note:'메모 '+s}}}};
  const statuses=[undefined,'pass','issue','warn'];
  for(const a of statuses)for(const b of statuses)for(const changed of [true,false])for(const correction of [st(b),null]){
    const resp=st(a);
    const legacy=!changed&&(correction?.review?.axes?.answer?.status==='issue'||resp.review?.axes?.answer?.status==='issue'&&correction?.review?.axes?.answer?.status!=='pass');
    const got=unresolvedAnswer(resp,correction,changed);
    assert.equal(!!got,legacy);
    if(got)assert.deepEqual(got,['정답 검토에서 문제가 남음',correction?.review?.axes?.answer?.note||resp.review?.axes?.answer?.note||'']);
  }
  assert.deepEqual(unresolvedAnswer({review:{axes:{answer:{status:'issue'}}}},{},false),['정답 검토에서 문제가 남음','']);
});

test('저장 직전 검사는 분리 전과 같다',()=>{
  const qs=[
    goodQ(),
    {...goodQ(),figureSpecs:[{kind:'image',description:'수레 두 대'}],blocks:[...goodQ().blocks,{kind:'figure'}]},
    {...goodQ(),figureSpecs:[{kind:'graph',description:'v-t 그래프'}],blocks:[...goodQ().blocks,{kind:'figure'}]},
    {...goodQ(),figureSpecs:[{kind:'image',description:' '}],blocks:[...goodQ().blocks,{kind:'figure'}]},
    {...goodQ(),blocks:[{kind:'text',text:'표는 실험 결과이다.'},{kind:'table',cells:[['a']]}]},
    {...goodQ(),ask:'',explanation:''},
    {type:'서술형',ask:'서술하시오.',blocks:[],choices:[],explanation:'풀이',modelAnswer:'',figureSpecs:[]}
  ];
  const solves=[undefined,{statements:choices(['a','b','c','d','e']).map((c,i)=>({target:'①②③④⑤'[i],truth:i===0}))}];
  for(const q of qs)for(const row of rows)for(const solve of solves)for(const [physics,brief] of [[false,''],[true,'충돌 후 방향을 표로']])
    assert.deepEqual(finalProblems(q,{row,solve,physics,brief}),legacyProblems(q,row,solve,physics,brief));
  // 대표 사례
  assert.deepEqual(finalProblems(goodQ(),{row:{no:1,form:'single',figure:'none'},physics:false,brief:''}),[]);
  assert.deepEqual(finalProblems(goodQ(),{row:{no:1,form:'combo',figure:'code'},physics:false,brief:''}),['설계표 문항 유형과 다름','설계한 그림이나 그래프의 제작 명세가 없음']);
  assert.deepEqual(finalProblems({...goodQ(),figureSpecs:[{kind:'image',description:'x'}]},{row:{no:1,figure:'none'},physics:false,brief:''}),['그림 없는 문항으로 설계했는데 그림을 요구함']);
  // 형식 오류가 있으면 정오표 검사는 덧붙이지 않는다.
  const broken={...goodQ(),ask:''};
  assert.deepEqual(finalProblems(broken,{row:{no:1},solve:solves[1],physics:false,brief:''}),draftProblems(broken));
});

test('모식도와 그래프를 함께 요청하면 어느 한 명세라도 빠진 초안을 거절한다',()=>{
  const row={no:1,figure:'new',twist:'장치 모식도(kind=image)+그래프(kind=graph)'};
  const q=goodQ();
  q.blocks.push({kind:'figure',label:'그림'},{kind:'figure',label:'그래프'});
  for(const kind of ['image','graph']){
    q.figureSpecs=[{kind,description:'장치 측정'}];
    assert.ok(finalProblems(q,{row}).some(x=>x.includes('두 종류')));
  }
  q.figureSpecs.push({kind:'image',description:'용수철과 추'});
  assert.deepEqual(finalProblems(q,{row}),[]);
  q.figureSpecs.pop();
  assert.deepEqual(finalProblems(q,{row:{figure:'code',twist:'그래프만'}}),[]);
});

test('그림과 그래프 요청과 한 종류 제외 지시를 구분한다',()=>{
  for(const twist of ['그림 + 그래프','그래프와 모식도를 함께 읽기','삽화와 그래프를 각각 한 장'])assert.ok(pairedFigures({figure:'new',twist}));
  for(const twist of ['그림과 그래프 중 그래프는 제외','그래프 없이 삽화','그림 + 그래프 금지','그림만'])assert.ok(!pairedFigures({figure:'new',twist}));
});

test('좌우 자료 제목과 내부 식별 기호를 구분한다',()=>{
  const text=draftPrompt({no:1,figure:'new',twist:'그림 + 그래프'},{meta:{},standards:turns[0]});
  assert.match(text,/왼쪽 그림 아래에 \(가\).*오른쪽 그래프 아래에 \(나\)/);
  assert.match(text,/실험군·기구·계열은 A, B, C/);
});

test('한 장에 들어가는 실험군에도 별도 식별 기호를 요청한다',()=>{
  const text=draftGuidance({figure:'new'},turns[0]);
  assert.match(text,/한 장 안에서 비교하는 대상은 A, B, C/);
  assert.doesNotMatch(draftGuidance({figure:'none'},turns[0]),/한 장 안에서 비교하는 대상/);
});
