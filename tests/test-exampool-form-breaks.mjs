// 단 나누기 계획(exam-build.js planFormBreaks): 단 높이가 없는 양식에서도 끝난다(12-01 점검 C).
import test from 'node:test';
import assert from 'node:assert/strict';
import {planFormBreaks} from '../assets/exampool/sheet/exam-build.js';

// 쪽 정의는 75분의 1 px 단위. 본문 높이 = height - 위·아래 여백.
const docOf=(height,top,bottom)=>({getPageDef:()=>JSON.stringify({height:height*75,marginTop:top*75,marginBottom:bottom*75,marginHeader:0,marginFooter:0})});
const items=hs=>hs.map((h,i)=>({id:'q'+(i+1),height:h*25.4/96}));

test('보통 양식: 한 단보다 긴 문항은 다음 단으로 흘러가고 tall로 알린다',()=>{
  const r=planFormBreaks(docOf(1000,100,100),items([300,2000,200]),new Map(),{columns:2});
  assert.deepEqual([...r.tall],['q2']);
  assert.ok(r.breaks.has('q2'));
});

test('단 높이가 0 이하여도 멈춘다',{timeout:5000},()=>{
  // 여백이 용지보다 크다 → 본문 높이가 음수.
  const r=planFormBreaks(docOf(1000,600,600),items([300,400]),new Map(),{columns:2});
  assert.ok(r.tall.has('q1'));
  // 「다음 면에 계속」 자리가 본문 위 끝에 붙었다 → 오른쪽 단 높이가 0.
  const s=planFormBreaks(docOf(1000,100,100),items([5000]),new Map(),{columns:2,stripTop:100});
  assert.ok(s.tall.has('q1'));
});

// 12-07: 「다음 단에서 시작」(asked, 통째 변환은 원본 쪽·단 배치)을 지키되, 넘침이 이미 새 단을 열었으면 한 번 건너뛰어 뒤 단 나눔이 밀리지 않는다.
test('원본 단 나눔을 따르고, 넘친 뒤에는 한 번 건너뛰어 다시 맞춘다',()=>{
  const doc=docOf(1000,100,100);// 단 높이 800px
  const ok=planFormBreaks(doc,items([200,200,200,200]),new Map(),{columns:2,asked:new Set(['q3'])});
  assert.deepEqual([...ok.breaks],['q3']);
  // q2가 단에 안 들어가 넘침으로 다음 단을 열었다 → q3의 원본 나눔은 건너뛰고 q3·q4는 그 단에, q5(원본 나눔)는 다음 쪽 첫 단.
  const r=planFormBreaks(doc,items([500,400,200,100,200]),new Map(),{columns:2,asked:new Set(['q3','q5'])});
  assert.deepEqual([...r.breaks],['q2','q5']);
});

// 12-07(사용자 「빈 공간을 하나도 안 만들어 놨냐」): 단에 남는 높이를 그 단 문항마다 고르게 나눈다. slack이면 단 마지막 문항 몫은 남긴다.
test('단 아래 채우기: 남는 높이를 문항마다 고르게, slack이면 마지막 몫은 남김',async()=>{
  const {fillColumns}=await import('../assets/exampool/sheet/exam-build.js');
  const mk=()=>{const set=[];return {set,getPageDef:()=>JSON.stringify({height:1000*75,marginBottom:100*75,marginFooter:0}),getParaPropertiesAt:()=>JSON.stringify({spacingAfter:0}),
    applyParaFormat:(s,p,j)=>set.push([p,JSON.parse(j).spacingAfter]),reflowLinesegs(){}};};
  const its=[{id:'a'},{id:'b'},{id:'c'}],ranges=new Map([['a',[0,3]],['b',[3,6]],['c',[6,9]]]);
  // a·b는 0번 단(바닥 600px), c는 1번 단(바닥 300px). 본문 바닥 900px, pad 16 → 0번 단 284px를 둘에, 1번 단 584px를 하나에.
  const boxes=new Map([['a',new Map([[0,{top:100,bottom:300}]])],['b',new Map([[0,{top:320,bottom:600}]])],['c',new Map([[1,{top:100,bottom:300}]])]]);
  const d=mk();assert.deepEqual(fillColumns(d,its,ranges,boxes,{columns:2}).sort(),[0,1]);
  assert.deepEqual(d.set,[[2,142*150],[5,142*150],[8,584*150]]);
  const e=mk();assert.deepEqual(fillColumns(e,its,ranges,boxes,{columns:2,slack:true}),[0]);
  assert.deepEqual(e.set,[[2,142*150]]);
});

test('건너뛴 원본 나눔은 한 번만: 다음 원본 나눔은 다시 지킨다',()=>{
  // q2가 넘쳐 1번 단을 열고 → q3(원본 나눔) 건너뜀 → q4(원본 나눔)는 들어가도 새 단(다시 맞춤).
  const r=planFormBreaks(docOf(1000,100,100),items([500,400,100,100]),new Map(),{columns:2,asked:new Set(['q3','q4'])});
  assert.deepEqual([...r.breaks],['q2','q4']);
});
