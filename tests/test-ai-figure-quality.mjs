import test from 'node:test';
import assert from 'node:assert/strict';
import { pixelsOf, textMask, measureWords, measureAngle, qualitySummary } from '../js/ai-figure/quality.js';
import { printWidthMm } from '../js/ai-figure/prompt.js';

test('흰 바탕 합성 후 밝기 160 미만만 사용', () => {
  assert.deepEqual([...pixelsOf([0,0,0,0, 159,159,159,255, 160,160,160,255])],[0,1,0]);
});

test('OCR 위치는 탐색용이고 글자 높이는 실제 잉크로 측정한다', () => {
  const w=1000,h=150, ink=new Uint8Array(w*h);
  for(let y=20;y<52;y++) ink.fill(1,y*w+15,y*w+42);
  for(let y=62;y<67;y++) ink.fill(1,y*w,y*w+800);
  const mask=textMask(ink,w,h);
  const words=[{bbox:{x0:10,x1:45,y0:10,y1:78},text:'점',confidence:95}];
  const read=width=>measureWords(mask,w,h,words,width,'점 A');
  assert.equal(read(80)[0].px,32);
  assert.equal(read(80)[0].status,'ok');
  assert.equal(read(printWidthMm('출력 폭 60mm'))[0].status,'small');
  assert.equal(read(100)[0].status,'large');
  assert.deepEqual(measureWords(mask,w,h,words,80,'회로'),[]);
});

test('빗면 각도는 요청과 독립적으로 검출하고 비어 있으면 판정하지 않는다',()=>{
  const w=600,h=400, ink=new Uint8Array(w*h);
  assert.equal(measureAngle(ink,w,h,'경사면 40°').status,'unavailable');
  for(let x=60;x<540;x++) ink[w*Math.round(350-(x-60)*Math.tan(Math.PI/6))+x]=1;
  assert.equal(measureAngle(ink,w,h,'경사면 40°').status,'warn');
  assert.equal(measureAngle(ink,w,h,'빗면 30°').status,'ok');
  assert.equal(measureAngle(ink,w,h,'빗면 30°와 45°').status,'unavailable');
  assert.equal(measureAngle(ink,w,h,'온도 40°C'),null);
});

test('떨어진 원을 결합으로 보지 않고 연결된 두 중심선만 측정',()=>{
  const w=600,h=320, ink=new Uint8Array(w*h);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const r=Math.hypot(Math.abs(x-300)-120,y-200);
    if((r>=20&&r<=23)||Math.hypot(x-300,y-80)<40) ink[y*w+x]=1;
  }
  const read=()=>measureAngle(ink,w,h,'H₂O 결합각 104.5°');
  assert.equal(read().status,'unavailable');
  for(let i=0;i<=105;i++) for(const s of [-1,1]) ink[(80+i)*w+300+i*s]=1;
  assert.equal(read().status,'warn');
  assert.ok(Math.abs(read().value-90)<1);
  assert.match(qualitySummary({words:[],width:80,angle:read()}),/글자 높이 측정 불가.*오차 주의/);
});
