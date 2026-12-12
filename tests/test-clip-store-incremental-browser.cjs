// 5E 클립보드가 바뀌면 바뀐 항목만 읽는다 — 원본 그림까지 든 목록 전체(getAll)를 다시 읽지 않는다(F050).
// 같은 창에서 넣기·빼기·고정, 다른 창(BroadcastChannel 알림)에서 넣기·빼기 모두 개수 알림·목록이 맞다.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const V = '?v=1.7.0-four-session-integration';

h.withServer(async origin => {
  for (const [name, engine] of Object.entries({ chromium, webkit }).filter(([k]) => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => {
        window.__getAll = 0;
        const original = IDBObjectStore.prototype.getAll;
        IDBObjectStore.prototype.getAll = function (...args) { if (this.name === 'items' && this.transaction.db.name === 'fivee-drawer') window.__getAll++; return original.apply(this, args); };
      });
      await h.navigate(page, origin + '/?mode=pro&mobile=0&exam=0'); await h.ready(page);
      // 머리줄 숫자가 없어진 뒤에도 띠를 열지 않고 개수 변경을 알리는지 확인한다.
      await page.waitForFunction(() => typeof window.fiveEClipboard?.onCount === 'function');
      await page.evaluate(() => window.fiveEClipboard.onCount(n => { window.__clipCount = n; }));
      const waitCount = async (want, label) => {
        await page.waitForFunction(n => window.__clipCount === n, want, { timeout: 10000 });
        assert.equal(await page.evaluate(() => window.__clipCount), want, `${name}: ${label}`);
      };
      // 두 창에서 같은 색을 뽑으면 앱이 같은 그림으로 합친다. 창을 넘어 이어지는 번호를 쓴다.
      let nextImage = 0;
      const add = (p, n) => {
        const start = nextImage;
        nextImage += n;
        return p.evaluate(async ({ V, n, start }) => {
          const d = await import('/js/drawer.js' + V); const ids = [];
          for (let i = start; i < start + n; i++) {
            const c = document.createElement('canvas'); c.width = 600; c.height = 400;
            const g = c.getContext('2d');
            g.fillStyle = `hsl(${(i * 47) % 360},60%,50%)`; g.fillRect(0, 0, 600, 400);
            g.fillStyle = '#000'; g.fillText(String(i), 10, 20);
            ids.push((await d.clipAdd({ src: c.toDataURL('image/png'), w: 600, h: 400, name: 'big' + i })).id);
          }
          return ids;
        }, { V, n, start });
      };
      const first = await add(page, 3);
      await waitCount(3, '처음 셋');
      await page.waitForTimeout(400);
      // 띠가 닫힌 채 하나 더 넣기 → 개수는 4, 목록 전체 다시 읽기는 없다.
      await page.evaluate(() => { window.__getAll = 0; });
      const [fourth] = await add(page, 1);
      await waitCount(4, '하나 더 넣으면 4');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => window.__getAll), 0, `${name}: 하나 넣을 때 목록 전체를 다시 읽지 않는다`);
      // 고정·빼기도 바뀐 항목만
      await page.evaluate(async ({ V, id }) => { const d = await import('/js/drawer.js' + V); await d.clipPin(id, true); }, { V, id: first[0] });
      await page.evaluate(async ({ V, id }) => { const d = await import('/js/drawer.js' + V); await d.clipRemove(id); }, { V, id: first[1] });
      await waitCount(3, '하나 빼면 3');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => window.__getAll), 0, `${name}: 고정·빼기에도 목록 전체를 다시 읽지 않는다`);
      // 다른 창에서 넣고 빼기(BroadcastChannel) → 이 창의 개수가 따라온다.
      const other = await context.newPage();
      await h.navigate(other, origin + '/?mode=pro&mobile=0&exam=0'); await h.ready(other);
      await page.evaluate(() => { window.__getAll = 0; });
      const [remote] = await add(other, 1);
      await waitCount(4, '다른 창에서 넣으면 4');
      await other.evaluate(async ({ V, id }) => { const d = await import('/js/drawer.js' + V); await d.clipRemove(id); }, { V, id: fourth });
      await waitCount(3, '다른 창에서 빼면 3');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => window.__getAll), 0, `${name}: 다른 창의 알림에도 목록 전체를 다시 읽지 않는다`);
      // 열어 보면 목록이 저장소와 같다.
      const shown = await page.evaluate(async V => { window.fiveEClipboard.open(); await new Promise(r => setTimeout(r, 400)); const d = await import('/js/drawer.js' + V); return { cards: [...document.querySelectorAll('.cbs-card')].map(c => c.dataset.clpId), list: (await d.clipList()).map(i => ({ id: i.id, pinned: i.pinned })) }; }, V);
      assert.deepEqual(shown.cards, shown.list.map(i => i.id), `${name}: 띠 카드 = 저장소 목록`);
      assert.deepEqual(shown.list.map(i => i.id).sort(), [first[0], first[2], remote].sort());
      assert.equal(shown.list.find(i => i.id === first[0]).pinned, true);
      assert.deepEqual(errors, [], `${name}: 페이지 오류 없음`);
      console.log(`${name}: clip store incremental ok`);
    } finally { await browser.close(); }
  }
}).catch(error => { console.error(error); process.exitCode = 1; });
