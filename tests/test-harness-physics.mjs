import test from 'node:test';
import assert from 'node:assert/strict';
import {directionShortcut,impactPool,passiveImpact,selectPhysics,physicsSubject,collisionSeed} from '../assets/harness/model/physics.js';
import {collisionDraft} from '../assets/harness/model/collision.js';
import {newTurnState,createTools} from '../assets/harness/tools.js';
import {buildSolvePrompt,parseSolve,verdict,wantsDiscussOnly} from '../assets/harness/ai.js';
import {reviewStatus} from '../assets/harness/model/quality.js';
import * as X from '../assets/harness/model/examset.js';

test('기출 제안·교사 발상 구체화는 카드와 설계표를 바꾸지 않는다',async()=>{
  const w=X.newExamset(),tools=createTools({X,work:()=>w});
  for(const text of ['어떤 방향이 좋을까?', '두 수레 충돌을 어떻게 출제하면 좋을까?','아이디어만 제안해 줘','2번 안을 구체화해 줘','센서 아이디어를 발전시키자']){
    const turn=newTurnState(text);
    assert.equal(turn.intent.discuss,true,text);
    assert.ok(wantsDiscussOnly(text));
    assert.ok((await tools.set_plan.run({rows:[]},{turn})).refused);
    assert.ok((await tools.set_info.run({values:{subject:'물리학'}},{turn})).refused);
    assert.ok((await tools.put_question.run({},{turn})).refused);
  }
  assert.equal(newTurnState('2번 아이디어로 바로 출제해 줘').intent.discuss,false);
  assert.equal(w.plan.length+w.questions.length,0);
});
test('충돌 기출은 다른 개념과 중복을 제외하고 사고 과정·난도 근거를 보존한다',()=>{
  const card=(id,idea)=>({id,concepts:['운동량 보존'],skeleton:idea,template:idea,diffWhy:'단계 연결'});
  const results=selectPhysics([card('p1_1','위치표'),card('p1_2','위치표'),card('p1_3','방향 판별'),{...card('p1_4','전압'),concepts:['저항']},null],{unit:'운동량 보존',twist:'방향 추론'},{ideas:true,limit:4});
  assert.deepEqual(results.map(r=>r.ref),['p1_3','p1_1']);
  assert.equal(results[0].reason,'단계 연결');
  assert.equal(physicsSubject('물리학Ⅰ'),true);
  assert.equal(physicsSubject('화학'),false);
});
test('정답 일치와 물리 검토를 구별하고 정답·의도를 독립 풀이에 누출하지 않는다',()=>{
  const q={number:'1',blocks:[],choices:[],answer:1,explanation:'비공개',intent:'숨겨야 함',authoring:{physicsDesign:{goal:'정답 힌트'}}};
  const prompt=buildSolvePrompt(q,{subject:'물리학'});
  assert.doesNotMatch(prompt,/비공개|숨겨야 함|정답 힌트/);
  assert.match(prompt,/운동 에너지/);
  assert.match(prompt,/모든 실험의 전후 기록에 동일하게 적용/);
  assert.doesNotMatch(buildSolvePrompt(q,{subject:'화학'}),/물리 독립 검토/);
  assert.equal(parseSolve('{"answer":2,"physics":"틀린 값"}').ok,false);
  const runs=['a','b'].map(model=>({model,answer:2,judge:'그대로',level:'안',curriculum:'맞음',physics:'적합'}));
  runs[1].physics='오류';
  assert.equal(verdict(2,runs),'pass');
  assert.equal(reviewStatus(q,{verdict:'pass',runs,curriculumRefs:[{}]}),'고치면');
  runs[1].physics='미확인';
  assert.equal(reviewStatus(q,{verdict:'pass',runs,curriculumRefs:[{}]}),'확인 필요');
});
test('운동량만 보존하고 에너지가 증가하는 수치 및 분리되지 않는 수치 배제',()=>{
  assert.equal(passiveImpact({a:2,b:1,u:3,v:-2,x:-1,y:6}),false);
  assert.equal(passiveImpact({a:1,b:1,u:3,v:1,x:3,y:1}),false);
  assert.ok(impactPool.length>50);
  for(const {a,b,u,v,x,y} of impactPool){
    assert.equal(a*u+b*v,a*x+b*y);
    assert.ok(u>v&&x<y&&a*u*u+b*v*v>=a*x*x+b*y*y);
  }
});
const plan=(kind,twist,form='single')=>X.planRow({no:1,form,physicsPattern:kind,twist:'두 수레 충돌 '+twist});
const cells=d=>d.passage.split('\n').slice(2).map(r=>r.split(' | ').map(x=>Number(x.replace(/−/g,'-'))));
test('계산형 미지정, 고정 수치, 다른 소재는 수치형으로 대체하지 않는다',()=>{
  for(const twist of ['위치로 질량비','두 수레 충돌 위치 질량비 3 kg','두 수레 충돌 위치 질량비 같은 질량']){
    assert.equal(collisionSeed(twist),'');
    assert.equal(collisionDraft({...plan('position',''),twist}),null);
  }
  assert.equal(collisionDraft(plan(undefined,'위치 질량비')),null);
});
test('실제 출력 표를 역산해 모든 수치 후보의 질량비와 센서 정답 검산',()=>{
  for(const i of impactPool.keys()){
    const rand=()=>(i+0.5)/impactPool.length;
    const d=collisionDraft({...plan('position','위치 질량비'),answerTarget:i%5+1},rand);
    assert.equal(d.answer,i%5+1);
    assert.equal(d.choices.length,5);
    const [[,l,m,n,o],[,r,s,t,u]]=cells(d);
    const correct=d.choices.filter(c=>{
      const [a,b]=c.split(' : ').map(Number);
      return a*(m-l)+b*(s-r)===a*(o-n)+b*(u-t);
    });
    assert.deepEqual(correct,[d.choices[d.answer-1]]);
    const sensor=collisionDraft({...plan('sensor','센서 고장'),answerTarget:i%5+1},rand);
    const [[,ua,ub,va,vb],[,,,x,y]]=cells(sensor);
    const [,a,b]=sensor.passage.match(/각각 (\d+) kg, (\d+) kg/).map(Number);
    const faults=[0,1].filter(f=>a*(ua-va)/(f?1:2)===b*(vb-ub)/(f?2:1));
    assert.equal(faults.length,1);
    const f=faults[0],p=a*x/(f?1:2)+b*y/(f?2:1);
    assert.equal(new Set(sensor.choices).size,5);
    assert.equal(sensor.choices[sensor.answer-1],(f?'B':'A')+' · '+p);
  }
});
test('속력으로 가능한 네 방향 조합을 풀고 ㄱㄴㄷ 조합과 정답을 대조한다',()=>{
  for(let i=0;i<100;i++){
    const q=collisionDraft({...plan('direction','속력으로 방향 판단','combo'),answerTarget:i%5+1},()=>i/100);
    const [a,b,u,v,x,y]=q.passage.match(/\d+/g).map(Number),p=a*u-b*v;
    const pairs=[x,-x].flatMap(X=>[y,-y].map(Y=>[X,Y])).filter(([X,Y])=>a*X+b*Y===p);
    assert.equal(pairs.length,1);
    const [[X,Y]]=pairs;
    const truth=[q.bogi[0].includes(X<0?'왼쪽':'오른쪽'),Number(q.bogi[1].match(/\d+/)[0])===b*(Y+v),q.bogi[2].includes(p<0?'왼쪽':'오른쪽')];
    assert.equal(q.choices[q.answer-1],['ㄱ','ㄴ','ㄷ'].filter((_,k)=>truth[k]).join(', '));
  }
});
test('방향을 판단하지 않고도 정답을 고르는 조합만 경고한다',()=>{
  const lines=['반대 방향이다','운동량의 크기가 2배이다','속력비가 같다'].map((text,i)=>({text,label:'ㄱㄴㄷ'[i]}));
  const q={blocks:[{kind:'bogi',lines}],choices:['ㄱ','ㄷ','ㄱ, ㄴ','ㄴ, ㄷ','ㄱ, ㄴ, ㄷ'].map(text=>({text})),answer:2};
  assert.match(directionShortcut(q,'충돌 후 방향 판별'),/ㄴ·ㄷ/);
  assert.equal(directionShortcut(q,'질량비 비교'),'');
  q.choices[0].text='ㄴ';
  assert.equal(directionShortcut(q,'충돌 후 방향 판별'),'');
  q.choices[0].text='ㄱ';
  lines[1].text='B가 받은 충격량의 크기는 24 N·s이다.';
  assert.equal(directionShortcut(q,'충돌 후 방향 판별'),'');
});
test('실제 기출 검색 도구가 분석 카드로 되짚을 수 있는 서로 다른 발상을 돌려준다',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {findKice,setLoader,cardById}=await import('../assets/harness/evidence.js');
  setLoader(async p=>JSON.parse(await readFile(new URL('../assets/harness/data/'+p,import.meta.url),'utf8')));
  const r=await createTools({findKice}).find_kice.run({subject:'물리학',query:'운동량 보존 충돌',limit:12});
  assert.ok(new Set(r.physicsIdeas.map(c=>c.focus)).size>=3);
  for(const idea of r.physicsIdeas){
    assert.equal((await cardById(idea.ref)).title,idea.title);
    assert.ok(idea.flow&&idea.reason);
  }
});
test('2022 물리학을 지정하면 실험·고급 과목과 2015 기준을 연결하지 않는다',async()=>{
  const {loadCurriculum,findStandards}=await import('../assets/harness/curriculum.js');
  const {readFile}=await import('node:fs/promises');
  const data=await loadCurriculum(async()=>JSON.parse(await readFile(new URL('../assets/harness/data/curriculum-2022.json',import.meta.url),'utf8')));
  const query='전자기 유도 유도 기전력 자기 선속';
  const exact=findStandards(data,{query,subject:'물리학',school:'high'});
  assert.ok(exact.length>0&&exact.every(x=>x.subject==='물리학'));
  assert.equal(exact[0].code,'[12물리02-06]');
  assert.ok(findStandards(data,{query,subject:'물리학 실험'}).some(x=>x.code==='[12물실03-07]'));
  const w=X.newExamset();X.setMeta(w,'subject','물리학');
  const tools=createTools({X,work:()=>w});
  const turn=newTurnState('2022 개정 물리학에서 한 문항을 출제해 줘');
  const mismatch=await tools.find_standard.run({subject:'물리학Ⅰ',edition:'2022',query},{turn});
  assert.deepEqual(mismatch.results,[]);
  for(const standardRef of ['kr-2022:[12물실03-07]','kr-2015:[12물리Ⅰ03-04]','[12고물02-03]']){
    assert.match((await tools.put_question.run({standardRef},{turn})).error,/과목/);
  }
  assert.equal(w.questions.length,0);
});
test('검색 ref가 코드 자리에 들어간 물리 설계표도 개정판과 해설을 복원한다',async()=>{
  const {draftStandards,planStandardRefs}=await import('../assets/harness/model/draft.js');
  const {rememberStandards}=await import('../assets/harness/model/quality.js');
  const code='[12물리02-06]',ref='kr-2022:'+code;
  const result={code,ref,text:'전자기 유도 현상'},turn={};
  rememberStandards(turn,'2022',[result]);
  assert.deepEqual(planStandardRefs([ref],turn),[ref]);
  const restored=await draftStandards({standards:[ref]},{
    findStandards:async a=>a.code===code?[result]:[],notes2022:async()=>({commentary:['에너지와 신호 전달 기술']}),
    standardLabel:x=>x.code,find2015:async()=>{throw Error('다른 판본 조회');}
  });
  assert.match(restored.standards.get(ref).source.quote,/에너지와 신호/);
});
test('카드 칸이 깨진 문자열이면 예외 없이 필요한 보기 형식을 알려 준다',async()=>{
  const w=X.newExamset(),tools=createTools({X,work:()=>w});
  const turn=newTurnState('물리학 합답형 한 문항을 바로 출제해 줘');
  const r=await tools.put_question.run({form:'combo',blocks:'[{"kind":'},{turn});
  assert.match(r.error,/bogi.+lines/);
  assert.equal(w.questions.length,0);
});

import {normalizeGeneratedText,normalizeCardSpec,briefIssues,physicsBrief,briefRules} from '../assets/harness/model/physics-brief.js';
test('AI 해설의 한글·개행·이중 수식만 복원하고 정상 수식과 경로를 유지한다',()=>{
  const raw=String.raw;
  const latex=raw`$\nu + \neq \nabla \times \theta \frac{a}{b} \underline{x}$`;
  assert.equal(normalizeGeneratedText(latex),latex);
  assert.equal(normalizeGeneratedText('C:\\Workspace\\name\\test'),'C:\\Workspace\\name\\test');
  const text='1. \\uc774\\uc6c3\\ud55c $\\\\Delta x$\\n2. \\u3131 \\u2463';
  const n=normalizeGeneratedText(text);
  assert.equal(n,'1. 이웃한 $\\Delta x$\n2. ㄱ ④');
  assert.equal(normalizeGeneratedText(n),n);
  const a=normalizeCardSpec({blocks:[{kind:'table',rows:[['\\uc2dc\\uac04','0']]},{kind:'bogi',lines:[{text:'\\ud30c\\uc7a5'}]}],explanation:text});
  assert.equal(a.blocks[0].rows[0][0],'시간');
  assert.equal(a.blocks[1].lines[0].text,'파장');
  assert.equal(a.explanation,n);
});
test('앞서 선택한 표를 유지하되 취소·새 요청·다른 과목과 인용은 분리한다',()=>{
  const w=X.newExamset();w.chat=[{role:'me',text:'두 수레를 그림 없이 표로 제시해 줘'},{role:'ai',text:'표 대신 그림을 제안합니다.'}];
  const from=text=>physicsBrief(w,newTurnState(text),'물리학');
  assert.deepEqual(briefRules(from('그 안으로 바로 출제해 줘')),{table:true,noPicture:true});
  assert.equal(briefRules(from('그 안에서 표 없이 글로만 출제해 줘')).table,false);
  assert.deepEqual(briefRules(from('새 문항은 표준편차와 물체 표면을 다루자')),{});
  assert.deepEqual(briefRules('“그림 대신 표만 사용”은 예시야'),{});
  assert.equal(physicsBrief(w,newTurnState('그대로 출제해 줘'),'화학'),'');
  assert.equal(from('위 조건으로 3문항을 출제해 줘'),'');
});
test('자기 선속 자료와 시간축, 그림 금지 요청을 완성된 카드에서 다시 검사한다',()=>{
  const brief='코일의 시간별 자기 선속을 표로 제시해 줘. 그림 없이.';
  const q={blocks:[{kind:'text',text:'코일을 지나는 자기 선속을 측정하였다.'}]};
  assert.match(briefIssues(q,brief).join(),/표/);
  const cells=[['종류','A'],['자기 선속','1']].map(r=>r.map(value=>({value})));
  q.blocks.push({kind:'table',table:{cells}});
  assert.match(briefIssues(q,brief).join(),/시각/);
  cells[0][0].value='시간(s)';
  assert.deepEqual(briefIssues(q,brief),[]);
  q.blocks.push({kind:'figure'});
  assert.match(briefIssues(q,brief).join(),/그림/);
  q.blocks.pop();
  q.explanation='유도 전자기력';
  assert.match(briefIssues(q,brief).join(),/기전력/);
});
test('바로 출제에서도 자료가 빠졌으면 새 카드로 등록하지 않는다',async()=>{
  const w=X.newExamset();X.setMeta(w,'subject','물리학');
  const turn=newTurnState('코일의 시간별 자기 선속을 표로 제시하는 문항을 만들어 줘');
  const tools=createTools({X,work:()=>w,cardFromSpec:()=>({q:{blocks:[]},errors:[]})});
  assert.match((await tools.put_question.run({blocks:[]},{turn})).error,/표/);
  assert.equal(w.questions.length,0);
});
import {fringeIssue,fringeDiscussion} from '../assets/harness/model/fringes.js';
test('이중 슬릿 명암을 가로·세로로 제시해도 모순을 판정하고 중간 밝기를 허용한다',()=>{
  const text='이중 슬릿 중앙에서 거리, 밝은 무늬(○)와 어두운 무늬(●)';
  const rows=[['위치','x₀','2x₀','3x₀'],['A','●','○','●'],['B','●','●','○']];
  assert.match(fringeIssue(text,rows),/B의 명암/);
  const corrected=fringeDiscussion(text+'\n|위치|x₀|2x₀|3x₀|\n|---|---|---|---|\n|A|●|○|●|\n|B|●|●|○|');
  assert.match(corrected,/중간/);
  assert.equal(fringeDiscussion(corrected),'');
  assert.match(fringeDiscussion(text+'\n|위치|B의 무늬|\n|---|---|\n|$x = 0$ (O)|밝은 무늬|\n|$x = x_1$|밝은 무늬|\n|$x = 3x_1$|어두운 무늬|'),/B의 명암/);
  rows[2]=['B','중간','중간','○'];
  assert.equal(fringeIssue(text,rows),'');
  assert.equal(fringeIssue('파동 변위',rows),'');
});
test('이중 슬릿의 유효한 관측 간격을 위상별로 대조한다',()=>{
  const text='이중 슬릿 중앙의 밝은 무늬와 어두운 무늬';
  for(let a=1;a<=12;a++)for(let b=1;b<=12;b++){
    const axis=Array.from({length:12},(_,i)=>i+1);
    const state=n=>2*a*n%b?'중간':a*n%b?'어두움':'밝음';
    assert.equal(fringeIssue(text,[['거리',...axis.map(n=>n+'x₀')],['A',...axis.map(state)]]),'');
  }
});
test('문항 카드의 범례 순서가 바뀌어도 불가능한 무늬 표는 저장하지 않는다',()=>{
  const cells=[['거리','$x_0$','$2x_0$','$3x_0$'],['B','●','●','○']].map(row=>row.map(value=>({value})));
  const q={blocks:[{kind:'text',text:'이중 슬릿 중앙을 기준으로 ○는 밝은 무늬, ●는 어두운 무늬이다.'},{kind:'table',table:{cells}}]};
  assert.match(briefIssues(q,'표로 제시').join(),/B의 명암/);
  cells[1][1].value='중간';cells[1][2].value='중간';
  assert.deepEqual(briefIssues(q,'표로 제시'),[]);
});

import {requiresTable as needsTable} from '../assets/harness/model/draft.js';
test('한 개의 정답 번호는 요청으로 보존하고 선지 묶음은 제외한다',()=>{
  const resolve=text=>physicsBrief({chat:[]},{text},'물리학');
  assert.equal(briefRules(resolve('간섭 문항을 표로 출제해 줘. 정답은 ③으로 해 줘')).table,true);
  assert.equal(resolve('① 표를 ② 그림을 ③ 선택한다'),'');
});
test('표만 수정, 그림과 표 취소, 이전 설계표와 다른 요청을 구분한다',()=>{
  assert.equal(briefRules('그림은 그대로 두고 표만 고쳐 줘').noPicture,false);
  assert.equal(briefRules('표만 써 줘').noPicture,true);
  assert.deepEqual(briefRules('표나 그림 없이 서술로만 제시해'),{table:false,noPicture:true});
  assert.deepEqual(briefRules('표·그래프 없이 출제해 줘'),{table:false,noPicture:true});
  assert.equal(needsTable({twist:'표를 사용하지 않는다'}),false);
  assert.equal(needsTable({twist:'표를 해석',physicsBrief:'그 안에서 표 없이 글로만 출제'}),false);
});
test('무선 충전 실험에서 전류의 시간 변화와 특정 시각의 표본을 구분한다',()=>{
  const brief='무선 충전 코일의 자기 선속이 시간에 따라 변할 때 에너지가 전달되는지 표로 출제';
  const item=(text,values)=>({blocks:[{kind:'text',text:'무선 충전 패드의 코일을 지나는 자기 선속. '+text},
    {kind:'table',table:{cells:values.map(row=>row.map(value=>({value})))}}],
    explanation:'자기 선속은 $t_1$부터 $t_3$까지 변하지 않는다.'});
  const data=[['시각','전류'],['$t_1$','2'],['$t_3$','2']];
  assert.deepEqual(briefIssues(item('',[['실험','전류'],['A','세기와 방향이 일정함'],['B','주기적으로 바뀜']]),brief),[]);
  assert.match(briefIssues(item('',data),brief).join(' '),/그 사이/);
  assert.deepEqual(briefIssues(item('전류의 세기와 방향은 일정하다.',data),brief),[]);
  const falseChoice=item('',data);
  falseChoice.explanation='자기 선속이 $t_1$부터 $t_3$까지 일정하다고 단정할 수 없다.';
  assert.deepEqual(briefIssues(falseChoice,brief),[]);
});

import {parseSolve as readPhysicsSolution} from '../assets/harness/ai.js';
import {joinLayout,joinPlans} from '../js/harness-figure-scenes.js';
import {bareFigureNote,separateMagnetPoles} from '../js/ai-figure/generated-labels.js';

test('검수 모델이 괄호 수식을 단일 역슬래시로 반환해도 검산 결과를 보존한다',()=>{
  const note=String.raw`운동량 보존 \(4mv=-2mv+3mv_B\)와 \[\frac{3}{4}\]`;
  const value={format:'harness-solve-v1',answer:4,note,physics:'적합'};
  const json=JSON.stringify(value);
  assert.deepEqual(readPhysicsSolution(json).value,value);
  assert.deepEqual(readPhysicsSolution(json.replaceAll('\\\\','\\')).value,value);
  assert.equal(readPhysicsSolution('{"answer":9,"note":"'+note+'"}').ok,false);
  assert.equal(readPhysicsSolution('{"answer":4,"note":"\\z"}').ok,false);
});
test('일반 단어와 배점이 겹쳐도 핵심 개념이 다른 기출은 제외한다',()=>{
  const cards=['케플러 궤도 거리 비교','볼록 렌즈의 상 거리','전기장과 전위차 위치 에너지','역학적 에너지와 마찰 손실'].map((c,i)=>({id:'p1_'+i,concepts:[c]}));
  assert.deepEqual(selectPhysics(cards,{twist:'볼록렌즈 상 거리 비교'}).map(c=>c.ref),['p1_1']);
  assert.deepEqual(selectPhysics(cards,{unit:'역학적 에너지',twist:'마찰 손실'}).map(c=>c.ref),['p1_3']);
  assert.deepEqual(selectPhysics(cards,{unit:'광전 효과'}),[]);
});
test('두 장면에 같은 라벨 ID가 있어도 지시선과 치수 및 관계는 각 장면에 남는다',()=>{
  const point={x:.5,y:.5},plan={labels:[{id:'a',anchor:point,position:point,measuredSize:.1,manualStyle:{size:.11},dimension:{a:{x:0,y:0},b:{x:1,y:0}}},{id:'b',anchor:point,position:{x:.4,y:.7},mode:'leader'}],relationGroups:[{id:'g',labelIds:['a','b']}]};
  const scenes=[{plan,width:200,height:100,paper:{x:-20,y:0,w:220,h:100}},{plan,width:100,height:60,paper:{x:0,y:0,w:100,h:60}}];
  const layout=joinLayout(scenes),result=joinPlans(scenes,layout);
  assert.equal(layout.width,328);
  assert.equal(result.labels.length,4);
  assert.equal(new Set(result.labels.map(l=>l.id)).size,4);
  assert.deepEqual(result.relationGroups[1].labelIds,['scene-2-a','scene-2-b']);
  const [,leader,dim]=result.labels;
  assert.equal(leader.anchor.x,120/328);
  assert.equal(dim.dimension.a.x,228/328);
  assert.equal(dim.dimension.b.y,20/layout.height);
  assert.ok(Math.abs(dim.measuredSize*layout.height-6)<1e-6);
  assert.equal(plan.labels[0].id,'a');
  assert.equal(joinPlans([{plan:null}],layout),null);
});
test('자석의 극은 분리 편집 요청을 구별하고 같은 문자를 배경에 중복하지 않는다',()=>{
  assert.equal(separateMagnetPoles('자석 S와 N을 따로 편집하게'),true);
  assert.equal(separateMagnetPoles('자석 양쪽 N과 S 표기'),false);
  assert.equal(separateMagnetPoles('자석 N과 S를 따로 편집하지 말 것'),false);
  assert.match(bareFigureNote('나침반 자침', [{text:'N'}]),/N 표기는 별도/);
  assert.match(bareFigureNote('막대자석'),/자석 N·S/);
});

test('새 물리 카드 맨 끝에 발문 전체가 한 번 더 오면 제거하고 조건, 그림과 원래 입력은 유지한다',()=>{
  const ask='충돌 후 A의 운동 방향은?',body={kind:'text',text:'수레가 충돌한다.'},fig={kind:'figure',request:'수레'},tail={kind:'text',text:' '+ask};
  const a={ask,blocks:[body,fig,tail]},q=normalizeCardSpec(a);
  assert.equal(q.ask,ask);
  assert.deepEqual(q.blocks.map(b=>b.kind),['text','figure']);
  assert.equal(a.blocks.length,3);
  for(const blocks of [[tail],[tail,fig],[body,{...tail,label:'실험'}],[body,{...tail,text:ask+' (단, 마찰은 없다.)'}]])
    assert.equal(normalizeCardSpec({ask,blocks}).blocks.length,blocks.length);
});

import {physicsWarning} from '../assets/harness/model/quality.js';
test('물리 검수 모델 하나의 답과 결론이 다르면 답 번호가 서로 같아도 통과시키지 않는다',()=>{
  const a={model:'sol',answer:4,physics:'적합',note:'정답은 ④이다.'};
  const b={...a,model:'luna',note:'ㄷ은 거짓이며, 옳은 것은 ㄱ, ㄴ(③)이다.'};
  assert.equal(verdict(4,[a,b]),'doubt');
  assert.match(physicsWarning({runs:[a,b]}),/풀이 결론 불일치/);
  assert.equal(physicsWarning({runs:[a,{...b,answer:3}]}),'');
  for(const note of ['정답은 ③이 아니다.','①·②·③은 거짓이다.','따라서 ④이다.','정답은 ③이 아니라 ④이다.'])
    assert.equal(verdict(4,[a,{...b,note}]),'pass');
});
