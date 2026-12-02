// 큰 그림을 고른 채 ⌘C: 처리기(그 일과 뒤따르는 마이크로태스크)는 5E 형식 글을 한 번만 만들고, 그림 그리기·5E 클립보드 형식은 뒤로 미룬다(F046).
// 복사 결과(객체 글·웹 형식·5E 클립보드 항목)는 그대로다.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const V = '?v=1.7.0-four-session-integration';

h.withServer(async origin => {
  for (const [name, engine] of Object.entries({ chromium, webkit }).filter(([k]) => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await h.navigate(page, origin + '/?mode=pro&mobile=0&exam=0'); await h.ready(page);
      await page.evaluate(async V => {
        const { state } = await import('/js/state.js' + V);
        const imgs = [];
        for (let k = 0; k < 2; k++) {
          const c = document.createElement('canvas'); c.width = 1400; c.height = 1050; const g = c.getContext('2d'); const d = g.createImageData(1400, 1050);
          for (let o = 0; o < d.data.length; o += 65536) crypto.getRandomValues(d.data.subarray(o, Math.min(o + 65536, d.data.length)));
          for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255;
          g.putImageData(d, 0, 0); imgs.push(c.toDataURL('image/png'));
        }
        state.update(s => {
          imgs.forEach((src, k) => s.objects.push({ id: 'big' + k, type: 'image', x: -40 + k * 30, y: -10, w: 24, h: 18, src }));
          s.objects.push({ id: 'r1', type: 'rect', x: 0, y: 0, w: 5, h: 5, strokeWidth: 0.2 });
          s.selectedIds = ['big0', 'big1', 'r1'];
        });
        // 웹 클립보드 쓰기를 붙잡아 무엇을 썼는지 본다(권한 없이도).
        window.__written = [];
        try { Object.defineProperty(navigator.clipboard, 'write', { configurable: true, value: items => { window.__written.push(...items); return Promise.resolve(); } }); } catch { }
      }, V);
      await page.waitForTimeout(800);
      const clipCount = () => page.evaluate(async V => (await (await import('/js/drawer.js' + V)).clipList()).length, V);
      const n0 = await clipCount();
      const result = await page.evaluate(() => new Promise(resolve => {
        const original = JSON.stringify; let chars = 0;
        JSON.stringify = function (...args) { const out = original.apply(this, args); if (typeof out === 'string') chars += out.length; return out; };
        const dt = new DataTransfer();
        const ev = new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true });
        document.dispatchEvent(ev);
        // 처리기와 그 뒤 마이크로태스크까지(다음 일 전까지) 만든 JSON 글 수
        setTimeout(() => { JSON.stringify = original; resolve({ chars, payload: (dt.getData('text/plain') || '').length, prevented: ev.defaultPrevented }); }, 0);
      }));
      assert.equal(result.prevented, true, `${name}: 5E가 복사를 맡는다`);
      assert.ok(result.payload > 10_000_000, `${name}: 클립보드 글에 그림 원본이 든다 (${result.payload})`);
      assert.ok(result.chars < result.payload * 1.2, `${name}: ⌘C 처리 중 5E 형식 글은 한 번만 만든다 (JSON ${result.chars}자, 글 ${result.payload}자)`);
      for (const end = Date.now() + 30000; Date.now() < end && await clipCount() <= n0;) await page.waitForTimeout(250);
      assert.equal(await clipCount(), n0 + 1, `${name}: 5E 클립보드에 하나 들어간다`);
      const web = await page.evaluate(async () => {
        const item = window.__written[0]; if (!item) return { written: false };
        const types = [...item.types];
        const mime = 'web application/x-5e-clip';
        const text = types.includes(mime) ? await (await item.getType(mime)).text() : null;
        const png = types.includes('image/png') ? (await item.getType('image/png')).size : 0;
        const data = text ? JSON.parse(text) : null;
        return { written: true, types, png, format: data?.format, objects: data?.objects?.length, widthMm: data?.widthMm };
      });
      if (web.written) {
        assert.ok(web.png > 0, `${name}: PNG를 쓴다`);
        if (web.types.includes('web application/x-5e-clip')) {
          assert.equal(web.format, '5e-clip'); assert.equal(web.objects, 3); assert.ok(web.widthMm > 0);
        }
      }
      assert.deepEqual(errors, [], `${name}: 페이지 오류 없음`);
      console.log(`${name}: big image copy ok ${JSON.stringify({ ...result, web })}`);
    } finally { await browser.close(); }
  }
}).catch(error => { console.error(error); process.exitCode = 1; });
