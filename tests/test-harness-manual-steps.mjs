// 12-14 수동 출제 단계·기출 엄격 거르기·근거 보존 검사(화면 없이, 실제 앱 자료로).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as ev from '../assets/harness/evidence.js';
import * as M from '../assets/harness/model/manual-steps.js';
import {carriedEvidence,keptEvidenceUsed} from '../assets/harness/model/evidence-keep.js';
import {linkStandard} from '../assets/harness/model/quality.js';
import {ensureAuthoring} from '../assets/exampool/authoring/session.js';
import {createTools} from '../assets/harness/tools.js';

const DATA=new URL('../assets/harness/data/',import.meta.url);
ev.setLoader(p=>JSON.parse(fs.readFileSync(new URL(p,DATA),'utf8')));
const C22=JSON.parse(fs.readFileSync(new URL('curriculum-2022.json',DATA),'utf8'));
const opts={std:true,past:true};

test('선생님 말의 과목 표기: 15개정 물리학2·물리2·물Ⅱ·물리학 Ⅱ는 모두 2015 물리학Ⅱ, 「물리 2문항」은 문항 수',()=>{
  for(const t of ['15개정 물리학2 문항','물리2 문항 하나','물Ⅱ 보통 난이도','물리학 Ⅱ 역학','물리II 문항','물리학Ⅱ'])
    assert.deepEqual([M.readConditions(t).subject,M.readConditions(t).edition],['물리학Ⅱ','2015'],t);
  const count=M.readConditions('물리 2문항 만들어 줘');
  assert.equal(count.subject,null);assert.deepEqual(count.subjectOptions,['물리학Ⅰ','물리학Ⅱ','물리학']);
  assert.equal(M.readConditions('물리2 2점 문항').points,'2점');
  assert.deepEqual(M.readConditions('15개정 물리 문항').subjectOptions,['물리학Ⅰ','물리학Ⅱ']);
  assert.deepEqual([M.readConditions('22개정 물리학 충격량').subject,M.readConditions('22개정 물리학 충격량').edition],['물리학','2022']);
  assert.equal(M.readConditions('화2 최근 3년').subject,'화학Ⅱ');
  assert.equal(M.readConditions('생1 유전').subject,'생명과학Ⅰ');
  // 낱말 가운데의 글자는 과목이 아님(동물·변화·선지)
  for(const t of ['동물 세포 2개','변화 2가지','선지2 고쳐'])assert.equal(M.readConditions(t).subject,null,t);
  assert.match(M.readConditions('22개정 물리학Ⅱ').subjectNote,/2015 개정/);
});

test('난이도·배점·형식·연도는 말한 것만 읽고, 검색 낱말에서는 뺀다',()=>{
  const c=M.readConditions('15개정 물리학2 전자기 유도 문항 난이도 상 3점 합답형으로 만들어 줘');
  assert.deepEqual([c.difficulty,c.points,c.form,c.query],['심화','3점','〈보기〉 조합형','전자기 유도']);
  assert.equal(M.readConditions('난이도 하 2점 5지선다').difficulty,'기본');
  assert.equal(M.readConditions('보통 난이도').difficulty,'보통');
  assert.equal(M.readConditions('운동량 보존 문항').difficulty,null);
  assert.equal(M.readConditions('100점 만점').points,null);
  const y=M.readConditions('생명과학Ⅰ 2023학년도 이후 기출 참고해서 유전 문항');
  assert.deepEqual([y.since,y.until,y.query],[2023,null,'유전']);
  assert.deepEqual([M.readConditions('2025학년도 수능 물리학Ⅰ').since,M.readConditions('2025학년도 수능 물리학Ⅰ').until],[2025,2025]);
  assert.equal(M.readConditions('최근 3년 화학Ⅰ').since,M.KICE_LATEST-2);
});

test('말한 조건은 묻지 않고, 과목을 알면 그 과목 단원을 묻는다',async()=>{
  const s=M.newManualState(M.readConditions('15개정 물리학2 전자기 유도 문항 난이도 상 3점 합답형으로 만들어 줘'));
  s.units=await ev.units2015('물리학Ⅱ');
  assert.deepEqual(s.units,['역학적 상호 작용','전자기장','파동과 물질의 성질']);
  assert.deepEqual(M.stepList(s,opts),['unit','standard','kice','material','misconception','confirm']);
  // 과목을 모르면 성취기준부터(고른 성취기준의 과목을 쓴다), 성취기준 확인을 끄면 과목을 묻는다
  const t=M.newManualState(M.readConditions('운동량 보존 문항 하나 만들어 줘'));
  assert.deepEqual(M.stepList(t,opts),['standard','kice','material','form','misconception','difficulty','points','confirm']);
  assert.equal(M.stepList(t,{std:false,past:true})[0],'subject');
  // 고급 물리학처럼 평가원 기출 자료가 없는 과목의 성취기준을 고르면 기출 단계를 빼서 다른 과목 기출을 추천하지 않는다
  M.setAnswer(t,'standard','[12고물01-02] …',{row:{code:'[12고물01-02]',subject:'고급 물리학',text:'…'}});
  assert.ok(!M.stepList(t,opts).includes('kice'));
  // 2022 단원도 자료에서
  assert.deepEqual(M.units2022(C22,'물리학'),['힘과 에너지','전기와 자기','빛과 물질']);
  assert.equal(M.matchUnit(s.units,'15개정 물리학2 전자기장'),'전자기장');
});

test('「수동 반자동 15개정 물리학2 고난도 문항 출제」: 단원부터 묻고, 과목을 유지하고, 다른 과목 성취기준·기출이 섞이지 않는다',async()=>{
  const c=M.readConditions('수동 반자동 15개정 물리학2 고난도 문항 출제');
  assert.deepEqual([c.subject,c.edition,c.difficulty,c.query],['물리학Ⅱ','2015','심화','']);// 출제 방식 말은 검색어가 아님
  const s=M.newManualState(c);s.units=await ev.units2015('물리학Ⅱ');
  assert.deepEqual(M.stepList(s,opts),['unit','standard','kice','material','form','misconception','points','confirm']);
  assert.equal(M.stepList(s,opts)[M.nextPage(s,opts)],'unit');
  // 과목 유지: 화학·물리학Ⅰ 성취기준은 고를 수 없고(그 칸에 머문다), 같은 과목이면 저장된다
  assert.equal(M.setAnswer(s,'standard','x',{row:{code:'[12화학Ⅱ01-01]',course:'화학Ⅱ',text:'x'}}),false);
  assert.equal(M.setAnswer(s,'standard','x',{row:{code:'[12물리Ⅰ01-01]',course:'물리학Ⅰ',text:'x'}}),false);
  assert.equal(M.valueOf(s,'standard'),null);
  assert.equal(M.standardFitsSubject({course:'물리학'},'물리학Ⅱ'),true);
  assert.equal(M.setAnswer(s,'standard','y',{row:{code:'[12물리Ⅱ02-02]',course:'물리학Ⅱ',text:'y'}}),true);
  assert.equal(M.subjectOf(s),'물리학Ⅱ');
  assert.equal(M.pickRecord(s).subject,'물리학Ⅱ');
  // 기출 추천은 같은 과목 코드만
  assert.deepEqual(M.strictKice([{ref:'p1_2025_11_03'},{ref:'c2_2025_11_03'},{ref:'p2_2025_11_03'}],{codes:['p2']}).map(x=>x.ref),['p2_2025_11_03']);
});

test('말한 「단원 상관없이」는 단원을 다시 묻지 않고, 단원 이름이 있으면 그대로 힌트로 쓴다',()=>{
  for(const t of ['15개정 물리학2 단원 상관없이 고난도 문항','15개정 물리학2 단원은 상관없이 문항','15개정 물리학2 단원 없이 문항','15개정 물리학2 모든 단원 문항']){
    const c=M.readConditions(t),s=M.newManualState(c);s.units=['역학적 상호 작용','전자기장','파동과 물질의 성질'];
    assert.equal(c.noUnit,true,t);assert.equal(c.unitHint,null,t);
    assert.equal(M.valueOf(s,'unit'),'상관없음',t);
    assert.ok(!M.stepList(s,opts).includes('unit'),t+' — 단원을 다시 묻지 않는다');
    assert.deepEqual(M.stepList(s,opts).slice(0,2),['standard','kice'],t);
    // 확인 화면에서 단원을 다시 고르는 길은 그대로 열려 있다
    M.reopen(s,'unit');assert.ok(M.stepList(s,opts).includes('unit'),t);
  }
  const named=M.readConditions('15개정 물리학2 전자기장 단원 문항');
  assert.equal(named.noUnit,false);assert.match(named.unitHint,/전자기장$/);
  const plain=M.newManualState(M.readConditions('15개정 물리학2 문항'));plain.units=['전자기장'];
  assert.ok(M.stepList(plain,opts).includes('unit'),'단원을 말하지 않았으면 묻는다');
  assert.equal(M.valueOf(plain,'unit'),null);
});

test('과목이 둘 이상 나와도 섞지 않는다: 수준까지 말한 과목이 우선, 서로 다른 과목을 분명히 말하면 그 과목들 중에서 묻는다',()=>{
  // 소재 말(화학 반응·통합과학)이 과목을 가로채지 않음
  for(const t of ['화학 반응 소재로 물리학Ⅱ 문항','물리학Ⅱ 문항에 통합과학 소재','통합과학 배운 뒤 15개정 물리학2 문항']){
    const c=M.readConditions(t);assert.deepEqual([c.subject,c.edition],['물리학Ⅱ','2015'],t);
  }
  assert.equal(M.readConditions('통합과학1 문항 하나').subject,'통합과학1');
  assert.equal(M.readConditions('통합과학 2문항 만들어 줘').subject,null,'「통합과학 2문항」은 문항 수');
  assert.equal(M.readConditions('통합과학2 문항').subject,'통합과학2');
  // 서로 다른 과목을 분명히 말함 → 하나를 짐작하지 않고 그 둘 중에서 묻는다(메타 과목으로 덮지도 않는다)
  const c=M.readConditions('물리학Ⅱ와 화학Ⅰ 융합 문항',{metaSubject:'생명과학Ⅰ'});
  assert.equal(c.subject,null);assert.deepEqual(c.subjectOptions,['물리학Ⅱ','화학Ⅰ']);assert.equal(c.subjectFromMeta,false);
  const s=M.newManualState(c);assert.equal(M.stepList(s,opts)[0],'subject');
  // 같은 과목을 되풀이해 말하면 그대로
  assert.equal(M.readConditions('물리학Ⅱ 문항, 15개정 물리2 전자기').subject,'물리학Ⅱ');
});

test('이전 수정: 앞 칸을 바꾸면 걸린 칸만 비우고, 확인 화면에서 고친 뒤 확인 화면으로 돌아온다',()=>{
  const s=M.newManualState(M.readConditions('물리학Ⅱ 문항 난이도 상 3점 합답형'));
  s.units=['역학적 상호 작용','전자기장'];s.cache=new Map([['standard',[]],['kice',[]]]);
  for(const [k,v,row] of [['unit','전자기장'],['standard','[12물리Ⅱ02-02] 글',{code:'[12물리Ⅱ02-02]',text:'글',course:'물리학Ⅱ',ref:'kr-2015:[12물리Ⅱ02-02]',edition:'2015 개정'}],['kice','p2_2025_11_17',{ref:'p2_2025_11_17',standard:'[12물리Ⅱ02-02]'}],['material','실생활 사례'],['misconception','원인과 결과의 혼동']]){
    assert.equal(M.stepList(s,opts)[M.nextPage(s,opts)],k);M.setAnswer(s,k,v,{row});}
  assert.equal(M.stepList(s,opts)[M.nextPage(s,opts)],'confirm');
  // 같은 단원을 다시 고르면 성취기준·기출이 그대로
  M.reopen(s,'unit');M.setAnswer(s,'unit','전자기장');
  assert.equal(M.valueOf(s,'kice'),'p2_2025_11_17');assert.equal(M.stepList(s,opts)[M.nextPage(s,opts)],'confirm');
  // 다른 단원이면 성취기준·기출을 비우고 그 칸으로 간다
  M.reopen(s,'unit');M.setAnswer(s,'unit','역학적 상호 작용');
  assert.equal(M.valueOf(s,'standard'),null);assert.equal(M.valueOf(s,'kice'),null);assert.equal(s.cache.has('standard'),false);
  assert.equal(M.stepList(s,opts)[M.nextPage(s,opts)],'standard');
  // 말한 조건(난이도)도 확인 화면에서 다시 고를 수 있고, 고친 값이 우선
  M.reopen(s,'difficulty');assert.ok(M.stepList(s,opts).includes('difficulty'));
  M.setAnswer(s,'difficulty','보통');assert.equal(M.valueOf(s,'difficulty'),'보통');
  assert.ok(M.stepList(s,opts).includes('difficulty'),'고친 칸이 목록에서 빠지면 다음 칸 번호가 밀린다');
  const rows=M.confirmRows(s,opts);assert.equal(rows[0].value,'__go');
  assert.ok(rows.some(r=>r.value==='__edit:points'&&/말씀하신 조건/.test(r.label)));
  assert.ok(rows.some(r=>r.value==='__edit:difficulty'&&/보통/.test(r.label)&&!/말씀하신/.test(r.label)));
});

test('기출 후보는 같은 과목·고른 성취기준·연도 안에서만(실제 기출 자료)',async()=>{
  const k=await M.kiceCandidates({findKice:ev.findKice,subjectCodes:ev.subjectCodes,subject:'물리학Ⅱ',standardCodes:['[12물리Ⅱ01-03]'],query:'운동량'});
  assert.ok(k.length>=3);assert.ok(k.every(x=>x.ref.startsWith('p2_')&&x.standard==='[12물리Ⅱ01-03]'));
  const y=await M.kiceCandidates({findKice:ev.findKice,subjectCodes:ev.subjectCodes,subject:'물리학Ⅱ',query:'전자기 유도',since:2023,until:2025});
  assert.ok(y.length>0);assert.ok(y.every(x=>x.ref.startsWith('p2_')&&+x.ref.split('_')[1]>=2023&&+x.ref.split('_')[1]<=2025));
  // 과목을 모르고 성취기준도 없으면 아무 과목 기출이나 내지 않는다
  assert.deepEqual(await M.kiceCandidates({findKice:ev.findKice,subjectCodes:ev.subjectCodes,subject:null,query:'운동량'}),[]);
  // 다른 과목·다른 성취기준·범위 밖 연도는 거른다
  const mixed=[{ref:'p1_2025_11_03',standard:'[12물리Ⅰ01-03]'},{ref:'p2_2025_11_03',standard:'[12물리Ⅱ01-03]'},{ref:'p2_2019_06_03',standard:'[12물리Ⅱ01-03]'},{ref:'p2_2024_09_03',standard:'[12물리Ⅱ02-01]'}];
  assert.deepEqual(M.strictKice(mixed,{codes:['p2'],standards:['[12물리Ⅱ01-03]'],since:2020}).map(x=>x.ref),['p2_2025_11_03']);
  // 2022 성취기준은 대응표의 2015 코드로만 잇는다
  assert.deepEqual(M.kiceStandardCodes({code:'[12물리Ⅱ01-03]'},null),['[12물리Ⅱ01-03]']);
  assert.deepEqual(M.kiceStandardCodes({code:'[12물리01-03]'},{from2015:[{code:'[12물리Ⅰ01-02]'},{code:'[10통과01-01]'}]}),['[12물리Ⅰ01-02]']);
  // 성취기준 단원 거르기
  const u=await ev.find2015({query:'전자기 유도',subject:'물리학Ⅱ',unit:'전자기장',limit:6});
  assert.ok(u.length&&u.every(x=>x.course==='물리학Ⅱ'&&x.unit==='전자기장'));
});

test('AI 기출 찾기도 선생님이 정한 과목(물리학Ⅱ) 안에서만',async()=>{
  assert.deepEqual(M.narrowKiceSubject({query:'운동량'},'물리학Ⅱ'),{args:{query:'운동량',subject:'물리학Ⅱ'},narrowed:true});
  assert.equal(M.narrowKiceSubject({query:'운동량',subject:'물리'},'물리학Ⅱ').args.subject,'물리학Ⅱ');
  assert.equal(M.narrowKiceSubject({query:'운동량',subject:'화학Ⅰ'},'물리학Ⅱ').args.subject,'화학Ⅰ');// 다른 과목을 분명히 주면 그대로
  assert.equal(M.narrowKiceSubject({code:'[12물리Ⅰ01-01]'},'물리학Ⅱ').narrowed,false);
  let seen=null;
  const tools=createTools({work:()=>({meta:{subject:{value:'물리학Ⅱ'}}}),findKice:async a=>{seen=a;return {results:[]};}});
  const r=await tools.find_kice.run({query:'전자기 유도'},{turn:{}});
  assert.equal(seen.subject,'물리학Ⅱ');assert.match(r.subjectFilter,/물리학Ⅱ/);
});

test('선생님이 고른 성취기준·기출만 실제 원문으로 문항 근거에 잇는다',async()=>{
  const s=M.newManualState(M.readConditions('물리학Ⅱ 운동량'));
  const [row]=await ev.find2015({code:'[12물리Ⅱ01-03]'});
  M.setAnswer(s,'standard',row.code+' '+row.text,{row:{...row,ref:'kr-2015:'+row.code,edition:'2015 개정',label:'2015 개정 물리학Ⅱ '+row.code}});
  M.setAnswer(s,'kice','2020학년도 수능 물리학Ⅱ 19번 · p2_2020_11_19',{row:{ref:'p2_2020_11_19',title:'2020학년도 수능 물리학Ⅱ 19번',standard:'[12물리Ⅱ01-03]'}});
  const pick=M.pickRecord(s);
  assert.equal(pick.subject,'물리학Ⅱ');assert.equal(pick.standard.ref,'kr-2015:[12물리Ⅱ01-03]');
  const text=M.detailsText(s,opts);
  assert.match(text,/성취기준 · .*\[/);assert.match(text,/standardRef는 kr-2015:\[12물리Ⅱ01-03\]/);
  const turn=M.primeTurn({},pick);
  assert.ok(turn.standards.has('kr-2015:[12물리Ⅱ01-03]'));
  const q={type:'객관식',ask:'',blocks:[],choices:[]};ensureAuthoring(q);
  assert.ok(linkStandard(q,turn,'kr-2015:[12물리Ⅱ01-03]'));
  assert.equal(q.authoring.evidence[0].source.quote.split('\n')[0],row.text,'원문 그대로');
  const linked=await M.linkTeacherKice(q,pick,{cardById:ev.cardById,subject:'물리학Ⅱ'});
  assert.equal(linked.length,1);assert.equal(linked[0].source.ref,'p2_2020_11_19');assert.equal(linked[0].source.kind,'past');
  assert.match(linked[0].source.quote,/12물리Ⅱ01-03/);
  // 두 번 잇지 않음 · 없는 ref는 버림 · 과목이 다른 카드(화학 문항)에는 잇지 않음
  assert.equal((await M.linkTeacherKice(q,pick,{cardById:ev.cardById,subject:'물리학Ⅱ'})).length,0);
  const fake={...pick,kice:[{ref:'p2_2099_11_99'}]};
  assert.equal((await M.linkTeacherKice(q,fake,{cardById:ev.cardById})).length,0);
  const other={type:'객관식',ask:'',blocks:[],choices:[]};ensureAuthoring(other);
  assert.equal((await M.linkTeacherKice(other,pick,{cardById:ev.cardById,subject:'화학Ⅰ'})).length,0);
  assert.equal(M.pickMatches(pick,'물리학Ⅰ'),false);assert.equal(M.pickMatches(pick,'물리'),true);
});

test('카드 넣기: standardRef를 빠뜨려도 선생님이 고른 성취기준·기출이 실제 원문으로 근거에 붙고, 과목이 다르면 붙지 않는다',async()=>{
  const {newTurnState}=await import('../assets/harness/tools.js');
  let std,kice;
  for(const x of await ev.find2015({subject:'화학Ⅰ',limit:10})){const r=await ev.findKice({subject:'화학Ⅰ',code:x.code,limit:1});if(r.results?.length){std=x;kice=r.results[0];break;}}
  assert.ok(std&&kice,'화학Ⅰ 성취기준과 그 기출');
  const pick={subject:'화학Ⅰ',standard:{...std,ref:'kr-2015:'+std.code,edition:'2015 개정'},kice:[{ref:kice.ref,title:kice.title,standard:kice.standard}]};
  const run=async subject=>{
    const added=[];
    const api={work:()=>({meta:{subject:{value:subject}},plan:[],ui:{mode:'q'},questions:[]}),X:{},CIRCLED:'①②③④⑤',
      cardFromSpec:a=>({q:{type:'합답형',ask:a.ask,explanation:a.explanation,answer:1,points:2,blocks:[{kind:'figure',figure:{name:'실험.png',data:'data:image/png;base64,AA=='}},{kind:'bogi',lines:[...'ㄱㄴㄷ'].map(label=>({label,text:label+' 진술'}))},{id:'t',kind:'text',text:'표는 실험 결과이다.'},{id:'tb',kind:'table',rows:[['a','b']]}],choices:['ㄱ','ㄴ','ㄱ, ㄷ','ㄴ, ㄷ','ㄱ, ㄴ, ㄷ'].map((text,i)=>({id:'c'+i,text})),figureSpecs:[]},errors:[]}),
      answerProblems:()=>[],addCard:q=>{added.push(q);return {id:'q1',number:1};},markChanged(){},afterChange(){},solveCard(){},drawCardFigures(){}};
    const turn=M.primeTurn(newTurnState('문항 하나 만들어 줘'),pick);
    const r=await createTools(api).put_question.run({blocks:[{kind:'text',text:'표는 실험 결과이다.'}],ask:'옳은 것은?',explanation:'풀이. 따라서 정답은 ②이다.',subject},{turn});
    return {r,q:added[0]};
  };
  const ok=await run('화학Ⅰ');
  assert.equal(ok.r.added,true,JSON.stringify(ok.r));
  assert.equal(ok.q.standardCode,std.code);
  const evs=ok.q.authoring.evidence;
  assert.ok(evs.some(e=>e.source?.kind==='curriculum'&&e.source.quote.startsWith(std.t||std.text)));
  assert.ok(evs.some(e=>e.source?.kind==='past'&&e.source.ref===kice.ref));
  const other=await run('생명과학Ⅰ');
  assert.equal(other.r.added,true,JSON.stringify(other.r));
  assert.ok(!other.q.standardCode&&!(other.q.authoring?.evidence||[]).length,'다른 과목 카드에는 선택 기록을 잇지 않는다');
});

test('초안 교정 뒤에도 그대로인 칸의 실제 근거는 남기고, 바뀐 칸·없는 출처는 버린다',()=>{
  const before={type:'합답형',ask:'옳은 것은?',answer:2,explanation:'풀이',blocks:[{id:'t1',kind:'text',text:'지문'},{id:'b1',kind:'bogi',lines:[{id:'l1',label:'ㄱ',text:'참'},{id:'l2',label:'ㄴ',text:'거짓'}]}],choices:[{id:'c1',text:'ㄱ'},{id:'c2',text:'ㄴ'}]};
  const after=structuredClone(before);after.blocks[1].lines[1].text='고친 거짓';
  const evidence=new Map([['kice:1',{kind:'past',title:'기출'}],['tb:3',{kind:'textbook',title:'교과서'}]]);
  const used=[{ref:'kice:1',target:'ㄱ',claim:'ㄱ 근거',judgement:'direct'},{ref:'kice:1',target:'ㄴ',claim:'ㄴ 근거',judgement:'direct'},{ref:'made-up',target:'발문',claim:'지어낸 근거',judgement:'direct'},{ref:'tb:3',target:'question',claim:'전체',judgement:'direct'}];
  const kept=keptEvidenceUsed(before,after,used,{evidence});
  assert.deepEqual(kept.map(e=>[e.ref,e.target]),[['kice:1','l1']]);
  const all=carriedEvidence(before,after,used,[{ref:'tb:3',target:'ㄴ',claim:'고친 ㄴ 근거',judgement:'direct'},{ref:'made-up',target:'ㄴ',judgement:'direct'}],{evidence});
  assert.deepEqual(all.map(e=>[e.ref,e.target]),[['kice:1','l1'],['tb:3','l2']]);
});

test('역학적 에너지 보존을 요청하면 단원 안에서 해당 본문을 첫 후보로 둔다',async()=>{
  const query=M.readConditions('2015 개정 물리학Ⅰ. 역학과 에너지. 자유 낙하하는 물체의 역학적 에너지 보존을 이용한 속력 계산. 마찰과 공기 저항 무시. 그림 없이. 중상 난도 3점 일반 5지선다 한 문항만 지금 만들어 카드에 넣어 줘. 성취기준 원문을 확인하고 연결해 줘. 조건은 빠짐없이 간결하게. 기존 기출 복제 금지.').query;
  const rows=await ev.find2015({subject:'물리학Ⅰ',unit:'역학과 에너지',query});
  assert.equal(rows[0].code,'[12물리Ⅰ01-06]');
});
