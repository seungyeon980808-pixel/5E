import test from 'node:test';
import assert from 'node:assert/strict';
import {runSolvers,judgeSolve} from '../assets/harness/model/solve-run.js';

// 합답형 ④(ㄱ, ㄷ)가 정답인 문항
const combo=()=>({type:'합답형',answer:3,ask:'<보기>에서 옳은 것만 고르면?',
  blocks:[{kind:'bogi',lines:['ㄱ','ㄴ','ㄷ'].map(label=>({id:label,label,text:label+'의 내용'}))}],
  choices:['ㄱ','ㄴ','ㄱ, ㄴ','ㄱ, ㄷ','ㄱ, ㄴ, ㄷ'].map((text,i)=>({text,id:String(i)})),authoring:{evidence:[]}});
const proof=(t=[true,false,true])=>t.map(truth=>({truth,why:'조건 검산'}));
const parse=text=>{try{return {ok:true,value:JSON.parse(text)};}catch{return {ok:false};}};
// 모델별 모의 응답: 값이 함수면 호출, Error면 던짐, 객체면 풀이로 응답
const mock=(plan,log=[])=>async(model,arbitration)=>{
  log.push({model,arbitration});
  let x=plan[model];if(typeof x==='function')x=await x(arbitration);
  if(x instanceof Error)throw x;
  return {model:x.model||model,text:typeof x==='string'?x:JSON.stringify(x),ms:1};
};
const solvers=['a','b','c'];

test('두 풀이는 함께 시작하고 늦게 온 응답도 모델 순서대로 정렬한다',async()=>{
  const q=combo();let started=0,seen=0;
  const ask=mock({a:async()=>{started++;await Promise.resolve();seen=started;return {answer:4,proof:proof()};},b:async()=>{started++;return {answer:4,proof:proof()};}});
  const log=[];const used=[];
  const res=await runSolvers(q,solvers,{ask:async(m,arb)=>{log.push(m);return ask(m,arb);},parse,used:m=>used.push(m)});
  assert.equal(seen,2);
  assert.deepEqual(res.runs.map(r=>r.model),['a','b']);
  assert.deepEqual(log,['a','b']);
  assert.deepEqual(used.sort(),['a','b']);
  assert.equal(res.arbitration,false);
  const j=judgeSolve(q,solvers,res,false);
  assert.equal(j.verdict,'pass');assert.equal(j.skipped,null);assert.deepEqual(j.extra,{});
  assert.equal(j.runs[0].provider,'codex');assert.equal(j.runs[0].inferred,4);
});

test('실패한 풀이는 세 번째 모델로 대체하고 실패 모델을 기록한다',async()=>{
  const q=combo(),log=[],fails=[];
  const res=await runSolvers(q,solvers,{ask:mock({a:Error('시간 초과'),b:{answer:4,proof:proof()},c:{answer:4,proof:proof()}},log),parse,onFail:m=>fails.push(m)});
  assert.deepEqual(log,[{model:'a',arbitration:false},{model:'b',arbitration:false},{model:'c',arbitration:false}]);
  assert.deepEqual(res.runs.map(r=>r.model),['b','c']);
  assert.deepEqual(fails,['a']);
  assert.match(res.failed[0].note,/풀지 못함: 시간 초과/);
  const j=judgeSolve(q,solvers,res,false);
  assert.equal(j.verdict,'pass');assert.deepEqual(j.extra,{failedModels:['a']});assert.equal(j.runs.length,2);
});

test('대체가 막히면 실패 기록으로 두 칸을 채우고, 모두 실패면 풀이 실패로 둔다',async()=>{
  const q=combo(),log=[];let asked=null;
  const res=await runSolvers(q,solvers,{ask:mock({a:{answer:4,proof:proof()},b:'형식 아님'},log),parse,allowThird:(from,to)=>{asked=[from,to];return false;}});
  assert.deepEqual(asked,['b','c']);assert.equal(log.length,2);
  const j=judgeSolve(q,solvers,res,false);
  assert.deepEqual(j.runs.map(r=>[r.model,!!r.failed]),[['a',false],['b',true]]);
  assert.match(j.runs[1].note,/풀이 형식 오류/);
  const none=await runSolvers(q,['a','b'],{ask:mock({a:{model:'x',answer:4},b:Error('끊김')}),parse});
  assert.ok(none.failed.some(r=>r.model==='a'&&/응답 모델이 다릅니다/.test(r.note)));
  assert.equal(judgeSolve(q,['a','b'],none,false).skipped,'풀이 실패');
});

test('번호가 갈리면 세 번째 모델에 재계산을 요청하고 진술 일치 여부로 판정한다',async()=>{
  const q=combo(),log=[];
  const res=await runSolvers(q,solvers,{ask:mock({a:{answer:3,proof:proof()},b:{answer:4,proof:proof()},c:{answer:4,proof:proof()}},log),parse});
  assert.equal(res.arbitration,true);assert.deepEqual(log.at(-1),{model:'c',arbitration:true});
  const j=judgeSolve(q,solvers,res,false);
  assert.equal(j.verdict,'pass');assert.deepEqual(j.extra,{arbitration:{requested:true,resolved:true}});
  const split=await runSolvers(q,solvers,{ask:mock({a:{answer:3,proof:proof()},b:{answer:4,proof:proof()},c:{answer:2,proof:proof([false,true,false])}}),parse});
  const d=judgeSolve(q,solvers,split,false);
  assert.equal(d.verdict,'doubt');assert.deepEqual(d.extra.arbitration,{requested:true,resolved:false});
  const two=await runSolvers(q,['a','b'],{ask:mock({a:{answer:3,proof:proof()},b:{answer:4,proof:proof()}}),parse});
  assert.deepEqual(judgeSolve(q,['a','b'],two,false).extra,{arbitration:{requested:false,resolved:false}});
});

test('취소되면 응답과 오류를 버리고 세 번째 모델을 부르지 않는다',async()=>{
  const q=combo(),log=[],fails=[];let stop=false;
  const res=await runSolvers(q,solvers,{stopped:()=>stop,parse,onFail:m=>fails.push(m),
    ask:mock({a:async()=>{await Promise.resolve();stop=true;return {answer:4,proof:proof()};},b:async()=>{await Promise.resolve();throw Object.assign(Error('취소'),{cancelled:true});}},log)});
  assert.deepEqual(res.runs,[]);assert.deepEqual(res.failed,[]);assert.deepEqual(fails,[]);
  assert.equal(log.length,2);
  let changed=false;
  const stale=await runSolvers(q,solvers,{current:()=>!changed,parse,ask:mock({a:async()=>{await Promise.resolve();changed=true;return {answer:4,proof:proof()};},b:Error('끊김')},log)});
  assert.equal(log.length,4,'내용이 바뀐 뒤에는 대체 모델을 시작하지 않는다');
  assert.equal(stale.runs.length,1);assert.equal(stale.failed.length,1);
});

test('물리 경고는 물리 과목에서만 붙이고 판정 issue는 확인 대상으로 돌린다',async()=>{
  const q=combo();
  const ask=mock({a:{answer:4,proof:proof(),physics:'맞음'},b:{answer:4,proof:proof(),physics:'오류'}});
  const res=await runSolvers(q,['a','b'],{ask,parse,physics:true,warning:()=>'방향 지름길'});
  assert.deepEqual(res.runs.map(r=>r.physics),['미확인','오류']);
  assert.ok(res.runs.every(r=>/방향 지름길/.test(r.note)));
  const plain=await runSolvers(q,['a','b'],{ask,parse,warning:()=>'방향 지름길'});
  assert.ok(plain.runs.every(r=>!('physics' in r)&&!/지름길/.test(r.note)));
  assert.equal(judgeSolve(q,['a','b'],plain,false).verdict,'pass');
  assert.equal(judgeSolve(q,['a','b'],plain,true).verdict,'doubt');
  const essay={type:'서술형',blocks:[],choices:[]};
  const e=await runSolvers(essay,['a','b'],{ask:mock({a:{answer:null,note:'채점 기준 확인'},b:{answer:null}}),parse});
  assert.equal(e.arbitration,false);
  assert.equal(judgeSolve(essay,['a','b'],e,true).verdict,'essay');
});
