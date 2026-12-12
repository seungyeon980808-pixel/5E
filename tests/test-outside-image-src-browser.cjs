// F198·F205: 남이 준 프로젝트 파일·붙여 넣은 객체에 바깥 주소 그림이 들어 있어도 그 서버로 요청이 나가지 않아야 한다.
// 다른 출처(localhost)의 수신 서버를 띄워 두고, 앱(127.0.0.1)이 거기로 보낸 요청을 센다.
const { waitForCondition } = require('./helpers/wait-for-condition.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const origin = new URL('/', process.env.RELEASE_URL || process.env.PREVIEW_URL).href;
const main = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
const stateImport = main.match(/from ["']\.\/state\.js(\?[^"']*)?["']/);
assert.ok(stateImport, 'main.js must import state.js');
const mod = name => `/js/${name}.js${stateImport[1] || ''}`;
const modules = { state: mod('state'), personal: mod('personal-objects'), render: mod('render') };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const DATA_SRC = `data:image/png;base64,${PNG.toString('base64')}`;
const SAME_ORIGIN_SRC = 'tests/fixtures/rights-clear-smoke.png';

async function ready(page) {
  await page.goto(`${origin}?mode=pro&mobile=0`, { waitUntil: 'load' });
  await page.locator('#canvas').waitFor({ state: 'visible' });
  await waitForCondition(page, async m => (await import(m.state)).state.get().pages?.length > 0, modules);
}
const objects = page => page.evaluate(async m => (await import(m.state)).state.get().objects
  .map(o => ({ id: o.id, type: o.type, src: o.src })), modules);
const settle = page => page.waitForTimeout(1200);

(async () => {
  const hits = [];
  const beacon = http.createServer((req, res) => {
    hits.push(req.url);
    res.writeHead(200, { 'Content-Type': 'image/png', 'Access-Control-Allow-Origin': '*' });
    res.end(PNG);
  });
  await new Promise(resolve => beacon.listen(0, '127.0.0.1', resolve));
  const outside = `http://localhost:${beacon.address().port}`; // 앱은 127.0.0.1:<다른 포트> — 다른 출처
  assert.notEqual(new URL(outside).origin, new URL(origin).origin);
  const results = [];
  try {
    for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE)) {
      const browser = await engine.launch({ headless: true });
      const errors = [];
      hits.length = 0;
      const requested = [];
      const noOutsideRequest = label => {
        assert.deepEqual(hits, [], `${engine.name()} ${label}: 바깥 서버에 요청이 도착함`);
        assert.deepEqual(requested, [], `${engine.name()} ${label}: 바깥 주소로 요청을 보냄`);
      };
      try {
        const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
        await ctx.addInitScript(() => {
          for (const prefix of ['', '5e.preview:']) localStorage.setItem(`${prefix}5e.tutorial.bannerSeen`, 'true');
        });
        const page = await ctx.newPage();
        page.on('pageerror', e => errors.push(e.message));
        page.on('request', request => { if (request.url().startsWith(outside)) requested.push(request.url()); });
        await ready(page);

        // ① 프로젝트 파일 열기 — 보이는 쪽, 배경 그림, svgAsset, 안 보이는 쪽, 주소 꾸밈 꼴
        const project = { version: '0.17', activePageId: 'p1', pages: [
          { id: 'p1', name: '1', objects: [
            { id: 'img_ext', type: 'image', x: -30, y: -30, w: 20, h: 20, src: `${outside}/open-image.png?who=opened` },
            { id: 'img_bg', type: 'image', mode: 'background', x: 0, y: -30, w: 20, h: 20, src: `${outside}/open-background.png` },
            { id: 'asset_ext', type: 'svgAsset', assetId: 'pulley', x: 30, y: -30, w: 20, h: 20, src: `${outside}/open-svgasset.png` },
            { id: 'img_rel', type: 'image', x: -30, y: 0, w: 20, h: 20, src: `//localhost:${beacon.address().port}/open-protocol-relative.png` },
            { id: 'img_ws', type: 'image', x: 0, y: 0, w: 20, h: 20, src: ` \t${outside}/open-whitespace.png` },
            { id: 'img_arr', type: 'image', x: 30, y: 0, w: 20, h: 20, src: [`${outside}/open-array.png`] },
            { id: 'img_ok', type: 'image', x: -30, y: 30, w: 20, h: 20, src: DATA_SRC },
            { id: 'img_same', type: 'image', x: 0, y: 30, w: 20, h: 20, src: SAME_ORIGIN_SRC },
          ] },
          { id: 'p2', name: '2', objects: [
            { id: 'img_p2', type: 'image', x: 0, y: 0, w: 20, h: 20, src: `${outside}/open-second-page.png` },
          ] },
        ] };
        await page.locator('#project-source-file').setInputFiles({ name: 'outside-image.json', mimeType: 'application/json',
          buffer: Buffer.from(JSON.stringify(project)) });
        const confirm = page.getByRole('button', { name: '열기', exact: true });
        await Promise.race([
          confirm.waitFor({ state: 'visible', timeout: 15000 }).then(() => confirm.click()),
          waitForCondition(page, async m => (await import(m.state)).state.get().objects.some(o => o.id === 'img_ok'), modules, { timeout: 15000 }),
        ]);
        await waitForCondition(page, async m => (await import(m.state)).state.get().objects.some(o => o.id === 'img_ok'), modules);
        await settle(page);
        noOutsideRequest('프로젝트 열기');
        const opened = await objects(page);
        assert.deepEqual(opened.map(o => o.id), project.pages[0].objects.map(o => o.id), '객체는 하나도 빠지지 않는다');
        const src = id => opened.find(o => o.id === id).src;
        for (const id of ['img_ext', 'img_bg', 'asset_ext', 'img_rel', 'img_ws', 'img_arr']) assert.equal(src(id), '', `${id}: 바깥 주소는 빈 그림`);
        assert.equal(src('img_ok'), DATA_SRC, 'data: 그림은 그대로');
        assert.equal(src('img_same'), SAME_ORIGIN_SRC, '같은 출처 안 경로는 그대로');
        assert.ok(await page.evaluate(() => [...document.querySelectorAll('#canvas image')].some(n => (n.getAttribute('href') || '').length > 0)),
          '허용된 그림은 화면에 그려진다');
        // 두 번째 쪽으로 넘어가도 요청이 없어야 한다
        await page.evaluate(async m => { const { state } = await import(m.state); const { switchPage } = await import(m.pages); switchPage(state, 'p2'); },
          { ...modules, pages: mod('pages') });
        await waitForCondition(page, async m => (await import(m.state)).state.get().objects.some(o => o.id === 'img_p2'), modules);
        await settle(page);
        noOutsideRequest('두 번째 쪽');
        assert.equal((await objects(page)).find(o => o.id === 'img_p2').src, '');

        // ② 글자(text/plain)로 붙여 넣은 5E 객체
        const before = (await objects(page)).length;
        await page.locator('#canvas').click({ position: { x: 400, y: 300 } });
        await page.evaluate(text => {
          const data = new DataTransfer();
          data.setData('text/plain', text);
          document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
        }, JSON.stringify({ format: '5e-clipboard', version: 1, objects: [
          { id: 'x1', type: 'image', x: 0, y: 0, w: 20, h: 20, src: `${outside}/pasted-image.png` },
          { id: 'x2', type: 'svgAsset', assetId: 'pulley', x: 30, y: 0, w: 20, h: 20, src: `${outside}/pasted-svgasset.png` },
          { id: 'x3', type: 'image', x: 60, y: 0, w: 20, h: 20, src: DATA_SRC },
        ] }));
        await waitForCondition(page, async ({ m, n }) => (await import(m.state)).state.get().objects.length === n + 3, { m: modules, n: before });
        await settle(page);
        noOutsideRequest('객체 붙여넣기');
        assert.deepEqual((await objects(page)).slice(before).map(o => o.src), ['', '', DATA_SRC], '붙여 넣은 객체는 남고 바깥 주소만 빈다');

        // ③ 설정 백업으로 들어오는 「내 오브젝트」 — 가져오기, 썸네일, 캔버스에 넣기
        const inserted = await page.evaluate(async ({ m, outside }) => {
          const personal = await import(m.personal), { state } = await import(m.state), { renderObject } = await import(m.render);
          const item = { id: 'po_outside', name: '바깥 그림', category: '기본', objects: [
            { id: 'p1', type: 'image', x: 0, y: 0, w: 20, h: 20, src: `${outside}/personal-image.png` } ] };
          const saved = await personal.importLibraryString(JSON.stringify([item]));
          // 저장소 창의 썸네일과 같은 길(renderObject)로 직접 그려 본다.
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.append(renderObject(item.objects[0]), renderObject({ id: 'p2', type: 'svgAsset', assetId: 'pulley', x: 0, y: 0, w: 20, h: 20, src: `${outside}/personal-svgasset.png` }));
          document.body.append(svg);
          const count = state.get().objects.length;
          personal.insertPersonalItem('po_outside');
          const after = state.get().objects;
          return { saved, added: after.length - count, src: after[after.length - 1].src };
        }, { m: modules, outside });
        assert.deepEqual(inserted, { saved: true, added: 1, src: '' }, '내 오브젝트는 넣어지고 바깥 주소만 빈다');
        await settle(page);
        noOutsideRequest('내 오브젝트');

        // ④ 다른 길로 문서에 들어온 객체도 화면에 그릴 때 불러오지 않는다(그리는 곳의 두 번째 막이)
        await page.evaluate(async ({ m, outside }) => {
          const { state } = await import(m.state);
          state.update(s => { s.objects.push({ id: 'direct_ext', type: 'image', x: 0, y: 40, w: 20, h: 20, rotation: 0, opacity: 1,
            mode: 'edit', cutouts: [], layerId: s.activeLayerId, src: `${outside}/direct-state.png` }); });
        }, { m: modules, outside });
        await page.waitForFunction(() => !!document.querySelector('#canvas [data-id="direct_ext"]'));
        await settle(page);
        noOutsideRequest('문서에 직접 들어온 객체');

        // 대조: 수신 서버는 이 화면에서 닿는 곳이다(위의 「요청 없음」이 헛통과가 아님)
        await page.evaluate(url => fetch(url, { mode: 'no-cors' }).catch(() => {}), `${outside}/control`);
        await page.waitForTimeout(300);
        assert.deepEqual(hits, ['/control'], `${engine.name()} 대조 요청만 도착해야 한다`);
        assert.deepEqual(errors, [], `${engine.name()} 화면 오류`);
        results.push(engine.name());
      } finally { await browser.close(); }
    }
  } finally { beacon.close(); }
  console.log(`test-outside-image-src-browser: PASS (${results.join(', ')})`);
})().catch(error => { console.error(error); process.exit(1); });
