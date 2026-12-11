// 1.7.3(12-01 사용자): 묶음 도구를 단축키로 고르면 왼쪽 묶음 단추에 지금 고른 하위 도구의 아이콘이 보인다.
const test=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const h=require('./helpers/rhwp-exam.cjs');
test('묶음 단추 아이콘이 지금 고른 하위 도구를 따른다',{timeout:300000},async t=>{
  await h.withServer(async origin=>{
    const browser=await chromium.launch();t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));
    await h.navigate(page,origin+'/?mode=pro&mobile=0');await h.ready(page);
    const icon=sel=>page.evaluate(s=>document.querySelector(s)?.innerHTML.replace(/\s+/g,' ')||'',sel);
    const opt=(chooser,attr)=>page.evaluate(([c,a])=>{const s=document.querySelector(`#${c} [${a}] .chooser-ico svg`);return s?s.innerHTML.replace(/\s+/g,' '):'';},[chooser,attr]);
    const groups=[
      // 결정 E01: 자르기·지우개는 따로 칸, 직선·화살표가 묶음
      ['#tool-line-merged kbd svg','chooser-line',[['KeyL','data-line-tool="L"'],['Shift+KeyL','data-symbol="arrowline"']]],
      ['#tool-text-merged kbd svg','chooser-text',[['KeyT','data-tool="T"'],['Shift+KeyT','data-symbol="labeler"']]],
      ['#tool-angle-merged kbd svg','chooser-angle',[['KeyA','data-symbol="anglearc"'],['Shift+KeyA','data-symbol="rightangle"']]],
    ];
    for(const [sel,chooser,steps] of groups){
      const seen=new Set();
      for(const [key,attr] of steps){
        await page.keyboard.press('Escape');await page.keyboard.press('KeyV');await page.keyboard.press(key);
        const want=await opt(chooser,attr);assert.ok(want,`${chooser} ${attr} 아이콘`);
        await page.waitForFunction(([s,w])=>(document.querySelector(s)?.innerHTML.replace(/\s+/g,' ')||'')===w,[sel,want],{timeout:4000})
          .catch(async()=>{throw new Error(`${chooser} ${key}: 단추 아이콘이 안 바뀜 · 지금 도구=${await page.evaluate(async()=>{const s=await import('/js/state.js?v=1.7.0-four-session-integration'),t=await import('/js/tools.js?v=1.7.0-four-session-integration');return `${s.state.get().activeTool}/${t.getActiveSymbolId()}`;})}`);});
        seen.add(await icon(sel));
      }
      assert.equal(seen.size,steps.length,`${chooser}: 고른 도구마다 단추 아이콘이 다르다`);
    }
    assert.deepEqual(errors,[]);
  });
});
