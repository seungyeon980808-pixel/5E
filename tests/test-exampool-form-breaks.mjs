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
