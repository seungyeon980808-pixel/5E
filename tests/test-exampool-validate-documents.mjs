// 자료(PDF 등) 형식 검사(model.js validate): 자료마다 한 번만 정규식으로 훑고, 한 문항만 볼 때(only)는 건너뛴다(12-01 점검 6).
import test from 'node:test';
import assert from 'node:assert/strict';
import {validate,newQuestion,FORMAT} from '../assets/exampool/sheet/model.js';

const doc=(id,data)=>({id,name:id+'.pdf',kind:'references',mime:'application/pdf',data,pages:['쪽']});
const GOOD='data:application/pdf;base64,AAAA';
const bundle=docs=>({format:FORMAT,questions:[newQuestion('1')],documents:docs});

test('형식이 틀린 자료는 전체 검사에서 걸린다',()=>{
  assert.doesNotThrow(()=>validate(bundle([doc('d1',GOOD)])));
  assert.throws(()=>validate(bundle([doc('d1','data:application/pdf;base64,AA<script>')])),/참고자료 파일/);
  assert.throws(()=>validate(bundle([doc('d1','data:image/png;base64,AAAA')])),/참고자료 파일/,'mime과 data 머리가 다르면 거절');
});

test('통과한 자료도 내용·종류가 바뀌면 다시 검사한다',()=>{
  const d=doc('d1',GOOD),data=bundle([d]);
  validate(data);validate(data);
  d.data='data:application/pdf;base64,AA AA';
  assert.throws(()=>validate(data),/참고자료 파일/);
  d.data=GOOD;validate(data);
  d.mime='text/plain';
  assert.throws(()=>validate(data),/참고자료 파일/);
});

test('한 문항만 볼 때는 자료 내용을 훑지 않지만 구조는 본다',()=>{
  const d=doc('d1',GOOD),data=bundle([d]),q=data.questions[0];
  validate(data);
  // 카드 입력 길: 자료는 바뀌지 않으므로 5MB짜리도 훑지 않는다.
  const big=bundle([doc('d1','data:application/pdf;base64,'+'A'.repeat(5*1024*1024)),doc('d2','data:application/pdf;base64,'+'B'.repeat(5*1024*1024))]);
  validate(big);
  const t=performance.now();for(let i=0;i<50;i++)validate(big,{only:big.questions[0]});const each=(performance.now()-t)/50;
  assert.ok(each<5,`한 문항 검사 ${each.toFixed(2)}ms`);
  // 구조(종류·쪽·ID 중복)는 only여도 그대로 본다.
  d.kind='nope';assert.throws(()=>validate(data,{only:q}),/참고자료 파일/);
});
