// 12-03(사용자, 1.7.3 막는 버그): 캔버스에서 잘라 낸·복사한 그림을 클립보드에 넣었다가 캔버스에 다시 넣으면 더 크게 나왔다(예: W 81.00 × H 46.43 mm).
// 규칙: 캔버스에서 나온 그림은 캔버스로 돌아올 때 그때의 실제 크기(mm) 그대로. 밖에서 온 그림(캡처·파일)은 예전대로.
// 길: ⌥C 상자 복사 → 띠(카드 넣기·더블클릭·아래 줄 넣기·캔버스로 끌어 놓기) / ⌘V, 잘라 낸 조각 ⌘C → 띠 넣기.
const { openClipboard } = require('./helpers/workspace-shortcuts.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const noOSWrite = page => page.addInitScript(() => { const c = navigator.clipboard; if (c) c.write = async items => { for (const it of items) for (const t of it.types) await it.getType(t); }; });
const run = (page, fn, arg) => page.evaluate(([src, arg]) => (new Function('arg', `return (${src})(arg)`))(arg), [fn.toString(), arg]);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.05, `${msg}: ${a} ≠ ${b}`);
// 단색 PNG(ppm이 있으면 pHYs를 적는다) — 5E가 저장한 그림 파일을 흉내 낸다.
function pngFile(w, h, ppm) {
  const zlib = require('node:zlib');
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * (w * 3 + 1) + 1 + x * 3 + 1] = 160;
  const parts = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr)];
  if (ppm) { const p = Buffer.alloc(9); p.writeUInt32BE(ppm, 0); p.writeUInt32BE(ppm, 4); p[8] = 1; parts.push(chunk('pHYs', p)); }
  parts.push(chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

for (const engine of ['chromium', 'webkit']) {
  test(`캔버스에서 나온 그림은 클립보드를 거쳐 같은 mm로 돌아온다 (${engine})`, { timeout: 300000 }, async () => {
    await h.withServer(async origin => {
      const browser = await playwright[engine].launch();
      try {
        const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage(), errors = [];
        page.setDefaultTimeout(60000); page.on('pageerror', e => errors.push(e.message)); await noOSWrite(page);
        await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
        const rt = h.runtime(page), mod = name => new URL(`${rt.moduleBase}${name}${rt.moduleQuery}`, origin).href;
        await page.evaluate(() => localStorage.setItem('5e.cut.mode.crop', 'box')); await page.reload(); await h.ready(page);
        // 그림 하나(40 × 20 mm, 400 × 200 화소).
        await run(page, async m => {
          const { state } = await import(m);
          const c = document.createElement('canvas'); c.width = 400; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#2a6'; g.fillRect(0, 0, 400, 200); g.fillStyle = '#c33'; g.fillRect(100, 50, 200, 100);
          state.update(s => { const L = s.layers[0].id;
            s.objects = [{ id: 'img', type: 'image', src: c.toDataURL(), x: 0, y: 0, w: 40, h: 20, rotation: 0, opacity: 1, layerId: L, mode: 'edit', exportable: true }];
            s.selectedIds = []; s.groups = []; s.undoStack = []; s.redoStack = []; s.activeTool = 'V'; s.viewBox = { x: -10, y: -10, w: 110, h: 75 }; });
        }, mod('state.js'));
        const st = () => run(page, async m => (await import(m)).state.get().objects.map(o => ({ id: o.id, type: o.type, w: o.w, h: o.h })), mod('state.js'));
        const clips = () => run(page, async m => (await (await import(m)).clipList()).map(i => ({ id: i.id, name: i.name, source: i.source, mm: i.mm || null, canvasMm: !!i.canvasMm, objects: !!i.objects?.length })), mod('drawer.js'));
        const until = async (f, arg) => { for (let i = 0; i < 300; i++) { if (await run(page, f, arg)) return; await page.waitForTimeout(50); } throw new Error('기다리다 시간 초과'); };
        const w2s = pts => page.evaluate(ps => { const m = document.querySelector('#canvas').getScreenCTM(); return ps.map(p => { const q = new DOMPoint(p.x, p.y).matrixTransform(m); return { x: q.x, y: q.y }; }); }, pts);
        const drag = async (a, b) => { const [s, e] = await w2s([a, b]); await page.mouse.move(s.x, s.y); await page.mouse.down(); await page.mouse.move(e.x, e.y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(150); };
        const clipCount = () => run(page, async m => (await (await import(m)).clipList()).length, mod('drawer.js'));
        // ⌥C 상자 복사: 상자를 그리고 막대 「복사」.
        const boxCopy = async (a, b) => {
          const n = await clipCount();
          await page.locator('#canvas').focus(); await page.keyboard.press('Alt+KeyC'); await drag(a, b);
          await page.locator('[data-crop-action="copy"]').click();
          await until(async ([m, n]) => (await (await import(m)).clipList()).length > n, [mod('drawer.js'), n]);
          await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
        };
        await boxCopy({ x: 5, y: 3 }, { x: 25, y: 15 });// 20 × 12 mm
        await boxCopy({ x: 2, y: 2 }, { x: 32, y: 10 });// 30 × 8 mm
        const [c2, c1] = await clips();
        // 상자는 화면 끌기라 소수점 아래가 조금 다를 수 있다 — 항목에 적힌 mm를 기준으로 견준다.
        const rough = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.3, `${msg}: ${a} ≠ ${b}`);
        rough(c1.mm.w, 20, '첫 상자 mm 너비'); rough(c1.mm.h, 12, '첫 상자 mm 높이'); rough(c2.mm.w, 30, '둘째 상자 mm 너비'); rough(c2.mm.h, 8, '둘째 상자 mm 높이');

        const images = async () => (await st()).filter(o => o.type === 'image' && o.id !== 'img');
        const newImages = async (before, k) => { for (let i = 0; i < 200; i++) { const now = await images(); if (now.length >= before.length + k) { await page.waitForTimeout(200); return (await images()).filter(o => !before.some(b => b.id === o.id)); } await page.waitForTimeout(50); } throw new Error('그림이 들어오지 않았다'); };
        const expectMm = (got, mm, msg) => { near(got.w, mm.w, `${msg} W`); near(got.h, mm.h, `${msg} H`); };
        await openClipboard(page);
        const card = id => page.locator(`.cbs-card[data-clp-id="${id}"]`);
        const cardOf = async i => card(i.id);
        // 1) 카드 위 「캔버스에 넣기」
        let before = await images();
        { const c = await cardOf(c1); await c.click(); await page.locator('[data-cbs="put"]').click(); }
        expectMm((await newImages(before, 1))[0], c1.mm, '카드 넣기');
        // 2) 더블클릭
        before = await images();
        await card(c2.id).locator('.cbs-im').dblclick();
        expectMm((await newImages(before, 1))[0], c2.mm, '더블클릭');
        // 3) 둘 고르고 아래 줄 「캔버스에 넣기」
        before = await images();
        // 사용한 카드가 맨 앞으로 이동한다. 선택한 카드를 다시 누르면 해제되므로 ID로 고른다.
        if (await card(c1.id).getAttribute('aria-selected') !== 'true') await card(c1.id).click();
        if (await card(c2.id).getAttribute('aria-selected') !== 'true') await card(c2.id).click({ modifiers: [MOD] });
        assert.equal(await page.locator('.cbs-card[aria-selected="true"]').count(), 2);
        await page.locator('[data-cbs="put"]').click();
        { const got = (await newImages(before, 2)).sort((a, b) => a.w - b.w); expectMm(got[0], c1.mm, '아래 줄 넣기 1'); expectMm(got[1], c2.mm, '아래 줄 넣기 2'); }
        // 4) 캔버스로 끌어 놓기
        await card(c1.id).click();
        before = await images();
        await page.evaluate(id => { const card = document.querySelector(`.cbs-card[data-clp-id="${id}"]`); const dt = new DataTransfer();
          card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
          const el = document.querySelector('#canvas'), r = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, dataTransfer: dt };
          el.dispatchEvent(new DragEvent('dragover', o)); el.dispatchEvent(new DragEvent('drop', o)); card.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt })); }, c1.id);
        expectMm((await newImages(before, 1))[0], c1.mm, '끌어 놓기');
        await page.evaluate(() => window.fiveEClipboard.close());
        // 5) ⌘V: 방금 상자 복사한 그림이 맥 클립보드에서 그림 파일로 돌아온다(붙이기 처리).
        await boxCopy({ x: 4, y: 4 }, { x: 18, y: 14 });// 14 × 10 mm
        const c3 = (await clips())[0]; rough(c3.mm.w, 14, '셋째 상자 mm');
        before = await images();
        await run(page, async ([m, id]) => { const it = await (await import(m)).clipGet(id); const blob = await (await fetch(it.src)).blob(); const dt = new DataTransfer(); dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
          document.querySelector('#canvas').focus(); document.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt })); }, [mod('drawer.js'), c3.id]);
        expectMm((await newImages(before, 1))[0], c3.mm, '⌘V');
        // 6) 상자 잘라내기(↩)로 만든 조각을 ⌘C → 띠에서 넣기(5E 객체 원본 길).
        await page.locator('#canvas').focus(); await page.keyboard.press('Alt+KeyC'); await drag({ x: 6, y: 4 }, { x: 22, y: 13 });
        await page.locator('[data-crop-action="cutout"]').click(); await page.waitForTimeout(300);
        const piece = (await st()).find(o => o.id.includes('cutout'));
        assert.ok(piece, `조각이 생긴다 ${JSON.stringify(await st())}`);
        await run(page, async ([m, id]) => (await import(m)).state.update(s => { s.activeTool = 'V'; s.selectedIds = [id]; }), [mod('state.js'), piece.id]);
        const n = await clipCount(); await page.locator('#canvas').focus(); await page.keyboard.press(`${MOD}+KeyC`);
        await until(async ([m, n]) => (await (await import(m)).clipList()).length > n, [mod('drawer.js'), n]);
        await openClipboard(page);
        before = (await st()).filter(o => o.type === 'image');
        { const c = page.locator('.cbs-card').nth(0); await c.click(); await page.locator('[data-cbs="put"]').click(); }
        { let got = []; for (let i = 0; i < 200 && !got.length; i++) { got = (await st()).filter(o => o.type === 'image' && !before.some(b => b.id === o.id)); if (!got.length) await page.waitForTimeout(50); }
          assert.equal(got.length, 1); near(got[0].w, piece.w, '조각 ⌘C 넣기 W'); near(got[0].h, piece.h, '조각 ⌘C 넣기 H'); }
        await page.evaluate(() => window.fiveEClipboard.close());
        // 7) 밖에서 온 그림(크기 정보 없음)은 예전대로 — 화소 수로 맞춘다(120 × 80 화소 → 대지 안이면 120 × 80).
        const outside = await run(page, async m => { const c = document.createElement('canvas'); c.width = 120; c.height = 80; c.getContext('2d').fillRect(0, 0, 120, 80);
          return (await (await import(m)).clipAdd({ src: c.toDataURL('image/png'), name: '밖 그림', w: 120, h: 80, source: '밖에서', mm: { w: 10, h: 5 } })).id; }, mod('drawer.js'));
        const ab = await run(page, async m => (await import(m)).state.get().artboard, mod('state.js'));
        await openClipboard(page);
        before = await images();
        { const c = card(outside); await c.click(); await page.locator('[data-cbs="put"]').click(); }
        { const got = (await newImages(before, 1))[0], s = Math.min(1, ab.w * 0.9 / 120, ab.h * 0.9 / 80); near(got.w, 120 * s, '밖 그림 W(예전대로)'); near(got.h, 80 * s, '밖 그림 H(예전대로)'); }
        // 7-2) 고치기 전에 넣어 둔 캔버스 그림(canvasMm 표시 없음, 출처 5E_image)도 적힌 mm로.
        const oldItem = await run(page, async m => { const c = document.createElement('canvas'); c.width = 472; c.height = 236; c.getContext('2d').fillRect(0, 0, 472, 236);
          return (await (await import(m)).clipAdd({ src: c.toDataURL('image/png'), name: '옛 상자 복사', w: 472, h: 236, source: '5E_image', mm: { w: 20, h: 10 } })).id; }, mod('drawer.js'));
        await page.evaluate(() => window.fiveEClipboard.close()); await openClipboard(page);
        before = await images();
        { const c = card(oldItem); await c.click(); await page.locator('[data-cbs="put"]').click(); }
        expectMm((await newImages(before, 1))[0], { w: 20, h: 10 }, '옛 캔버스 항목');
        // 8) 5E가 저장한 PNG 파일(600 dpi, pHYs)을 「그림 불러오기」로 다시 넣으면 적힌 mm로. 144 dpi(맥 스크린샷)·정보 없음은 예전대로.
        await page.evaluate(() => window.fiveEClipboard?.close?.());
        const PPM600 = Math.round(600 / 0.0254), PPM144 = Math.round(144 / 0.0254);
        const fileInput = page.locator('input[type="file"][accept="image/png,image/jpeg"]');
        const putFile = async (name, buf) => { const b = await images(); await fileInput.setInputFiles({ name, mimeType: 'image/png', buffer: buf }); return (await newImages(b, 1))[0]; };
        { const got = await putFile('saved-600.png', pngFile(472, 236, PPM600)); near(got.w, 472 / PPM600 * 1000, '600 dpi 파일 W'); near(got.h, 236 / PPM600 * 1000, '600 dpi 파일 H'); }
        { const got = await putFile('shot-144.png', pngFile(300, 200, PPM144)), s = Math.min(1, ab.w * 0.9 / 300, ab.h * 0.9 / 200); near(got.w, 300 * s, '144 dpi 파일 W(예전대로)'); near(got.h, 200 * s, '144 dpi 파일 H(예전대로)'); }
        { const got = await putFile('plain.png', pngFile(120, 80, 0)), s = Math.min(1, ab.w * 0.9 / 120, ab.h * 0.9 / 80); near(got.w, 120 * s, '정보 없는 파일 W(예전대로)'); near(got.h, 80 * s, '정보 없는 파일 H(예전대로)'); }
        // Finder에서 캔버스로 끌어 놓기도 같다(따로 된 길 readImageFile).
        const dropFile = async (name, buf) => { const b = await images();
          await page.evaluate(([name, b64]) => { const bin = atob(b64), u = Uint8Array.from(bin, c => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([u], name, { type: 'image/png' }));
            const svg = document.querySelector('#canvas'), r = svg.getBoundingClientRect(), at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true, dataTransfer: dt };
            svg.dispatchEvent(new DragEvent('dragover', at)); svg.dispatchEvent(new DragEvent('drop', at)); }, [name, buf.toString('base64')]);
          return (await newImages(b, 1))[0]; };
        { const got = await dropFile('drop-600.png', pngFile(472, 236, PPM600)); near(got.w, 472 / PPM600 * 1000, '끌어 놓은 600 dpi 파일 W'); near(got.h, 236 / PPM600 * 1000, '끌어 놓은 600 dpi 파일 H'); }
        await page.keyboard.press('Escape');
        // 대지보다 큰 600 dpi 그림은 대지 90%로 줄인다.
        { const got = await putFile('big-600.png', pngFile(6000, 400, PPM600)), mmW = 6000 / PPM600 * 1000, mmH = 400 / PPM600 * 1000, k = Math.min(1, ab.w * 0.9 / mmW, ab.h * 0.9 / mmH); near(got.w, mmW * k, '큰 600 dpi 파일 W'); near(got.h, mmH * k, '큰 600 dpi 파일 H'); }
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });
}
