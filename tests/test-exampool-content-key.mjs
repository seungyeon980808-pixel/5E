// 지면 내용 열쇠(contentKey)는 그림을 짧은 해시로, 저장하는 지문(fingerprint)은 예전 값 그대로(12-01 점검 7·12).
import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {newQuestion} from '../assets/exampool/sheet/model.js';
import {contentKey,shortJson,renderedContent,questionFingerprint,typesetMatches} from '../assets/exampool/sheet/typeset-model.js';

const sha=async text=>[...new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(v=>v.toString(16).padStart(2,'0')).join('');
const png=(n,fill='A')=>'data:image/png;base64,'+fill.repeat(n);
function question(size=300000){
  const q=newQuestion('7');q.ask='그림에 대한 설명으로 옳은 것은?';
  let fig=q.blocks.find(b=>b.kind==='figure');
  if(!fig){fig={...structuredClone(q.blocks[0]),id:'fig-1',kind:'figure',label:'그림',text:''};q.blocks.push(fig);}
  fig.figure={name:'f.png',data:png(size)};
  q.choices[0].figure={name:'c.png',data:png(size,'B')};
  return q;
}
const figureOf=q=>q.blocks.find(b=>b.kind==='figure').figure;

test('열쇠에는 그림 글이 들어가지 않고, 그림·글이 바뀌면 달라진다',()=>{
  const q=question(),key=contentKey(q);
  assert.ok(key.length<20000,`열쇠 길이 ${key.length}`);
  assert.ok(JSON.stringify(renderedContent(q)).length>600000);
  assert.equal(contentKey(q),key);
  assert.equal(contentKey(structuredClone(q)),key,'복사한 문항도 같은 열쇠');
  // 길이는 같고 한 글자만 다른 그림.
  const d=figureOf(q).data;figureOf(q).data=d.slice(0,-5)+'Z'+d.slice(-4);
  const changed=contentKey(q);assert.notEqual(changed,key);
  figureOf(q).data=d;assert.equal(contentKey(q),key);
  // 그림 객체를 통째로 바꿔도, 선지 그림만 바꿔도.
  q.blocks.find(b=>b.kind==='figure').figure={name:'f.png',data:png(300000,'C')};assert.notEqual(contentKey(q),key);
  const q2=question();q2.id=q.id;const k2=contentKey(q2);q2.choices[0].figure.data=png(300000,'D');assert.notEqual(contentKey(q2),k2);
  const q3=question(),k3=contentKey(q3);q3.ask+='!';assert.notEqual(contentKey(q3),k3);
  // 조판과 상관없는 칸은 열쇠에 없다(예전과 같음).
  const q4=question(),k4=contentKey(q4);q4.explanation='해설';q4.answer=2;assert.equal(contentKey(q4),k4);
});

test('짧은 글·data URL 아닌 긴 글은 그대로 둔다',()=>{
  const v={a:'data:image/png;base64,AAAA',b:'가'.repeat(5000),c:[1,null,{d:'x'}]};
  assert.equal(shortJson(v),JSON.stringify(v));
});

test('지문은 예전 계산(지면 내용 전체 JSON의 SHA-256)과 같다',async()=>{
  const q=question(),expect=await sha(JSON.stringify(renderedContent(q)));
  assert.equal(await questionFingerprint(q),expect);
  assert.equal(await questionFingerprint(q),expect);
  assert.equal(await questionFingerprint(structuredClone(q)),expect);
  // 내용이 바뀌면 기억한 값을 쓰지 않는다.
  q.ask+=' (단, 마찰은 무시한다.)';
  const next=await sha(JSON.stringify(renderedContent(q)));assert.notEqual(next,expect);
  assert.equal(await questionFingerprint(q),next);
  figureOf(q).data=png(300000,'E');
  assert.equal(await questionFingerprint(q),await sha(JSON.stringify(renderedContent(q))));
});

test('저장해 둔 조판 지문(지금 방식·이전 판 방식)을 그대로 알아본다',async()=>{
  const q=question();
  assert.equal(await typesetMatches({fingerprint:await sha(JSON.stringify(renderedContent(q)))},q),true);
  const {typeset,references,workflow,...rest}=q;
  assert.equal(await typesetMatches({fingerprint:await sha(JSON.stringify(rest))},q),true,'이전 판 지문');
  assert.equal(await typesetMatches({fingerprint:'0'.repeat(64)},q),false);
  assert.equal(await typesetMatches(null,q),false);
  q.ask+='?';
  assert.equal(await typesetMatches({fingerprint:await sha(JSON.stringify(rest))},q),false);
});

test('그림 든 문항을 거듭 견줘도 빠르다',async()=>{
  const q=question(3*1024*1024);contentKey(q);await questionFingerprint(q);
  let t=performance.now();for(let i=0;i<50;i++)contentKey(q);const key=(performance.now()-t)/50;
  t=performance.now();for(let i=0;i<50;i++)await questionFingerprint(q);const print=(performance.now()-t)/50;
  t=performance.now();for(let i=0;i<5;i++)JSON.stringify(renderedContent(q));const old=(performance.now()-t)/5;
  console.log(`  6MB 그림 문항: 열쇠 ${key.toFixed(3)}ms · 지문 ${print.toFixed(3)}ms (예전 열쇠 ${old.toFixed(2)}ms)`);
  assert.ok(key<2&&print<2,`열쇠 ${key}ms 지문 ${print}ms`);
});
