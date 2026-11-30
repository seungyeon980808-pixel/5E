// 한글 엔진 SVG를 화면에 넣기 전 소독(12-01 점검 A): 실행되는 것만 빼고 글·그림·도형은 한 글자도 바꾸지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {safeSvg} from '../assets/exampool/sheet/svg-safe.js';

const wrap=inner=>`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="50" viewBox="0 0 100 50">${inner}</svg>`;
// 엔진이 실제로 내는 모양: 자르기 틀·글·그림(data URL)·무늬·문서 안 가리킴.
const CLEAN=wrap('<defs><clipPath id="c1"><rect x="0" y="0" width="100" height="50"/></clipPath><pattern id="p1" patternUnits="userSpaceOnUse" width="4" height="4"><image width="4" height="4" preserveAspectRatio="none" href="data:image/png;base64,AAAA"/></pattern></defs>'
  +'<style>text{font-kerning:none}</style><g clip-path="url(#c1)"><text x="1" y="2" font-family="함초롬바탕" font-size="11" textLength="30" lengthAdjust="spacing">one = 1 &lt;script&gt;alert(1)&lt;/script&gt; onclick=&quot;x&quot;</text>'
  +'<image x="0" y="0" width="10" height="10" preserveAspectRatio="none" href="data:image/jpeg;base64,/9j/4AAQ"/><rect fill="url(#p1)" width="5" height="5"/><use xlink:href="#c1"/></g>');

test('엔진이 내는 보통 SVG는 한 글자도 바뀌지 않는다',()=>{
  assert.equal(safeSvg(CLEAN),CLEAN);
  assert.equal(safeSvg(''),'');
  assert.equal(safeSvg(undefined),undefined);
});

test('하이퍼링크는 http(s) 주소만 남기고, 안의 도형은 그대로 둔다',()=>{
  const rect='<rect x="1" y="2" width="3" height="4" fill="transparent" stroke="none"/>';
  const good=wrap(`<a href="https://example.com/x?a=1&amp;b=2">${rect}</a>`);
  assert.equal(safeSvg(good),good);
  for(const bad of ['javascript:alert(1)','JaVaScRiPt:alert(1)',' javascript:alert(1)','java&#x09;script:alert(1)','&#106;avascript:alert(1)','data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;','vbscript:x','file:///etc/passwd','#top']){
    assert.equal(safeSvg(wrap(`<a href="${bad}">${rect}</a>`)),wrap(`<a >${rect}</a>`),bad);}
  assert.equal(safeSvg(wrap(`<a xlink:href='javascript:alert(1)' target="_blank">${rect}</a>`)),wrap(`<a  target="_blank">${rect}</a>`));
  assert.equal(safeSvg(wrap(`<a href=javascript:alert(1)>${rect}</a>`)),wrap(`<a >${rect}</a>`));
});

test('on… 속성은 빼고 나머지 속성은 그대로 둔다',()=>{
  assert.equal(safeSvg(wrap('<rect x="1" onclick="alert(1)" y="2" ONLOAD=\'alert(2)\' width="3"/>')),wrap('<rect x="1"  y="2"  width="3"/>'));
  assert.equal(safeSvg(wrap('<image href="data:image/png;base64,AAAA" onerror="alert(1)"/>')),wrap('<image href="data:image/png;base64,AAAA" />'));
  assert.equal(safeSvg(wrap('<rect x="1"onmouseover="alert(1)"/>')),wrap('<rect x="1"/>'));
  assert.equal(safeSvg(wrap('<rect/onfocus=alert(1) x="1"/>')),wrap('<rect/ x="1"/>'));
  // 값 안의 on… 글자는 속성이 아니다.
  const quoted=wrap('<a href="https://e.example/?q=1 onclick=2"><text font-family="a onb=c">가</text></a>');
  assert.equal(safeSvg(quoted),quoted);
});

test('script·foreignObject·움직임 요소는 통째로 뺀다',()=>{
  assert.equal(safeSvg(wrap('<g><script>alert(1)</script><text>가</text></g>')),wrap('<g><text>가</text></g>'));
  assert.equal(safeSvg(wrap('<SCRIPT type="text/javascript" href="x.js"/><text>가</text>')),wrap('<text>가</text>'));
  assert.equal(safeSvg(wrap('<foreignObject width="10" height="10"><body xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/></body></foreignObject><text>가</text>')),wrap('<text>가</text>'));
  assert.equal(safeSvg(wrap('<a href="https://e.example/"><set attributeName="href" to="javascript:alert(1)"/><animate attributeName="href" values="javascript:alert(1)"></animate><rect/></a>')),wrap('<a href="https://e.example/"><rect/></a>'));
  // 빼고 나서 다시 꼬리표가 되는 겹쳐 쓰기.
  const nested=safeSvg(wrap('<scr<script></script>ipt>alert(1)</scr<script></script>ipt><text>가</text>'));
  assert.ok(!/<script/i.test(nested),nested);
  assert.ok(nested.includes('<text>가</text>'));
});

test('그림·무늬·가리킴의 href는 문서 안·그림 data URL·http(s)만',()=>{
  assert.equal(safeSvg(wrap('<image href="javascript:alert(1)" width="1"/>')),wrap('<image  width="1"/>'));
  assert.equal(safeSvg(wrap('<image href="data:text/html;base64,AAAA" width="1"/>')),wrap('<image  width="1"/>'));
  assert.equal(safeSvg(wrap('<use href="data:image/svg+xml;base64,AAAA#x"/>')),wrap('<use />'));
  const ok=wrap('<a href="http://e.example/"><image href="data:image/svg+xml;base64,AAAA"/><image href="https://e.example/a.png"/><use href="#c1"/></a>');
  assert.equal(safeSvg(ok),ok);
});

test('그림이 든 큰 쪽 SVG도 금방 끝난다',()=>{
  const big='A'.repeat(4*1024*1024),clean=wrap(`<image href="data:image/png;base64,${big}"/>`.repeat(3)+'<text>가</text>');
  let t=performance.now();assert.equal(safeSvg(clean),clean);const fast=performance.now()-t;
  const dirty=clean.replace('<text>','<a href="javascript:alert(1)"><rect onclick="x"/></a><text>');
  t=performance.now();const out=safeSvg(dirty);const slow=performance.now()-t;
  assert.equal(out,clean.replace('<text>','<a ><rect /></a><text>'));
  assert.ok(fast<1000&&slow<3000,`깨끗한 것 ${fast.toFixed(1)}ms, 손본 것 ${slow.toFixed(1)}ms`);
  console.log(`  12MB SVG: 깨끗한 것 ${fast.toFixed(1)}ms, 손본 것 ${slow.toFixed(1)}ms`);
});
