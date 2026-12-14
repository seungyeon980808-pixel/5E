// 결정 E01(12-08 시안-선도구): 캔버스 도구 칸 = 「두 편집기 공통」 8칸 + 「캔버스 전용」 8칸(4열).
// 개편한 도구 줄은 펼침 단추로 목록, 누르면 마지막에 고른 것으로 바로 시작. 화살표 ⇧L · 길이 표시 M · 정렬 묶음.
const test=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const h=require('./helpers/rhwp-exam.cjs');
const V='?v=1.7.0-four-session-integration';
test('캔버스 도구 칸 통일(E01)',{timeout:300000},async t=>{
  await h.withServer(async origin=>{
    const browser=await chromium.launch();t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1512,height:900}}),errors=[];page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
    await h.navigate(page,origin+'/?mode=pro&mobile=0');await h.ready(page);
    const cells=await page.evaluate(()=>[...document.querySelectorAll('#tool-list .tool-section:first-child .tool-section-body > :is(.tool-btn,.tool-group-label)')]
      .filter(n=>getComputedStyle(n).display!=='none').map(n=>n.classList.contains('tool-group-label')?'#'+n.textContent:(n.id||n.dataset.tool||n.dataset.symbol)));
    assert.deepEqual(cells,['#두 편집기 공통','V','rotate','ERASE','tool-crop','tool-text-merged','tool-line-merged','lengthline','tool-align-merged',
      '#캔버스 전용 — 도형·그리기','P','C','F','O','Y','RECT','node','tool-angle-merged']);
    const tool=()=>page.evaluate(async v=>{const s=await import('/js/state.js'+v),t=await import('/js/tools.js'+v);return `${s.state.get().activeTool}/${t.getActiveSymbolId()}`;},V);
    const box=await page.locator('#canvas').boundingBox();
    const draw=async(dy)=>{await page.mouse.click(box.x+box.width*.35,box.y+box.height*dy);await page.mouse.click(box.x+box.width*.6,box.y+box.height*dy);};
    const last=()=>page.evaluate(async v=>{const s=await import('/js/state.js'+v);const o=s.state.get().objects.at(-1);return o&&{type:o.type,lineMode:o.lineMode,arrowHead:o.arrowHead,dim:o.dimensionVariant,label:o.dimensionLabel};},V);
    // 화살표 ⇧L
    await page.locator('#canvas').click({position:{x:5,y:5}});await page.keyboard.press('Shift+KeyL');
    assert.equal(await tool(),'L/arrowline');
    await draw(.4);assert.deepEqual(await last(),{type:'line',lineMode:'arrow',arrowHead:'end',dim:'basic',label:undefined});
    // 단추 그림 = 마지막에 고른 화살표, 누르면 바로 화살표
    await page.keyboard.press('KeyV');
    assert.match(await page.locator('#image-dock .dock-face[data-dock-group="line"]').innerHTML(),/M16 4/);
    await page.locator('#image-dock .dock-face[data-dock-group="line"]').click();assert.equal(await tool(),'L/arrowline');
    // L은 맨 직선으로
    await page.keyboard.press('KeyL');assert.equal(await tool(),'L/null');
    // 길이 표시 M
    await page.keyboard.press('KeyM');assert.equal(await tool(),'L/lengthline');
    await draw(.55);const dim=await last();assert.equal(dim.lineMode,'lengthArrow');assert.equal(dim.dim,'bothBars');
    // 도구 줄의 펼침 단추로 목록 열기
    await page.keyboard.press('KeyV');await page.mouse.move(box.x+box.width/2,box.y+box.height-10);
    await page.locator('#image-dock [data-dock-group="text"] .dock-caret').click();
    await page.locator('.dock-menu .dock-mi').filter({hasText:'지시선 라벨'}).click();assert.equal(await tool(),'LABELER/labeler');
    await page.keyboard.press('Escape');await page.keyboard.press('KeyV');
    await page.locator('#image-dock .dock-face[data-dock-group="text"]').click();assert.equal(await tool(),'LABELER/labeler','누르면 마지막에 고른 지시선 라벨');
    await page.keyboard.press('Escape');await page.keyboard.press('KeyV');
    // 정렬 묶음: 두 선을 고르고 「상하 정렬」 → 같은 가로 위치(첫째 기준)
    await page.evaluate(async v=>{const s=await import('/js/state.js'+v);s.state.update(st=>{st.selectedIds=st.objects.slice(-2).map(o=>o.id);});},V);
    await page.locator('#image-dock-arrange').click();await page.locator('.dock-menu .dock-mi').filter({hasText:'상하 정렬'}).click();
    assert.match(await page.locator('#tool-align-merged kbd').innerHTML(),/x1="3" y1="10"/,'정렬 칸 그림 = 마지막 상하 정렬');
    const xs=await page.evaluate(async v=>{const s=await import('/js/state.js'+v);return s.state.get().objects.slice(-2).map(o=>(o.p1.x+o.p2.x)/2);},V);
    assert.ok(Math.abs(xs[0]-xs[1])<1e-6,`상하 정렬 뒤 가운데 x 같음 ${xs}`);
    // 자르기 칸이 지연 자르기도 맡는다
    await page.keyboard.press('ControlOrMeta+KeyE');
    assert.equal(await page.locator('#tool-crop').evaluate(b=>b.classList.contains('is-active')),true);
    const checkCrop = async (active, label) => {
      assert.equal((await tool()).split('/')[0], active);
      const crop = page.locator('#tool-crop');
      assert.equal(await crop.getAttribute('title'),label);
      assert.equal(await crop.getAttribute('aria-label'),label);
    };
    const delayed = process.platform === 'darwin' ? '지연 자르기 (⌘E)' : '지연 자르기 (Ctrl+E)';
    await checkCrop('DELAYED_CUT',delayed);
    // 단축키 표의 지연 재적용과 설정 변경을 같은 순서로 직접 일으킨다.
    await page.evaluate(async v => (await import('/js/shortcut-table.js'+v)).applyShortcutTips(), V);
    await checkCrop('DELAYED_CUT',delayed);
    const setPlatform = mode => page.evaluate(async ({v,mode}) => (await import('/js/platform.js'+v)).setShortcutPlatform(mode),{v:V,mode});
    await setPlatform('windows');
    await checkCrop('DELAYED_CUT','지연 자르기 (Ctrl+E)');
    await setPlatform('mac');
    await checkCrop('DELAYED_CUT','지연 자르기 (⌘E)');
    await setPlatform('auto');
    await page.keyboard.press('KeyE');
    await checkCrop('CROP','자르기 (E)');
    assert.deepEqual(errors,[]);
  });
});
