// 12-06 시안 51·54(사용자 승인): AI 작업대의 「고른 것」은 테마마다 한 모양(칠 + 1px 테두리)이어야 하고,
// 다크네이비·그라파이트에는 원색 파랑(#2f81f7)이 보이면 안 된다. 오른쪽 맨 아래 「라벨 + 실행 단추」 줄과 왼쪽 내보내기 줄은 위·아래 선이 같다.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {fixture}=require('./fixtures/ai-image-label-workflow.cjs');
const output=process.env.EVIDENCE_DIR || path.resolve(__dirname,'../.omo/evidence/selected-style-20261206');

test('selected controls share one look per theme; bottom rows line up',{timeout:90000},async t=>{
  fs.mkdirSync(output,{recursive:true});
  process.env.TASK2_ENGINE='chromium';
  const {page,errors}=await fixture(t,1,output);
  await page.setViewportSize({width:1600,height:960});
  const receipts={};
  for(const mode of ['navy','graphite','white']){
    await page.evaluate(async mode=>{
      const url=[...document.scripts].map(s=>s.src).find(s=>/main\.js/.test(s)).replace(/main\.js.*$/,'color-mode.js');
      (await import(url)).setColorMode(mode);
      await new Promise(r=>setTimeout(r,700)); // 색 바뀜 애니메이션이 끝날 때까지
    },mode);
    const found=await page.evaluate(()=>{
      const P=document.querySelector('#ai-image-panel');
      const picks=[...P.querySelectorAll(':is(.ai-workflow-switch > button, .ai-run-seg > button, .ai-task-tab, [data-result-mode], .ai-compare-controls > button):is([aria-pressed="true"], [aria-selected="true"], .is-on)')]
        .filter(e=>e.getClientRects().length);
      const looks=[...new Set(picks.map(e=>{const c=getComputedStyle(e);return c.boxShadow+' | '+c.backgroundColor;}))];window.__who=picks.map(e=>(e.className||e.tagName)+":"+getComputedStyle(e).backgroundColor);
      const blue=[...P.querySelectorAll('*')].filter(e=>e.getClientRects().length).map(e=>getComputedStyle(e))
        .filter(c=>[c.outlineColor,c.borderTopColor,c.boxShadow].some(v=>/47, 129, 247/.test(v))&&(c.outlineStyle!=='none'||parseFloat(c.borderTopWidth)>0||c.boxShadow!=='none')).length;
      const box=s=>{const e=[...P.querySelectorAll(s)].find(x=>x.getClientRects().length);if(!e)return null;const b=e.getBoundingClientRect();return [Math.round(b.top),Math.round(b.bottom)];};
      return {who:window.__who,count:picks.length,looks,blue,footer:box('.ai-create-result-footer'),row:box('.ai-run-row')};
    });
    receipts[mode]=found;
    await page.screenshot({path:path.join(output,`selected-${mode}.png`)});
    assert.ok(found.count>=2,`${mode}: at least two selected controls are visible`);
    assert.equal(found.looks.length,1,`${mode}: one selected look, got ${JSON.stringify(found.looks)} ${JSON.stringify(found.who)}`);
    if(mode!=='white') assert.equal(found.blue,0,`${mode}: no primary blue (#2f81f7) borders or rings`);
    if(found.footer&&found.row) assert.deepEqual(found.row,found.footer,`${mode}: run row and export row share top and bottom`);
  }
  fs.writeFileSync(path.join(output,'result.json'),JSON.stringify({receipts,errors},null,2));
  assert.deepEqual(errors,[]);
});
