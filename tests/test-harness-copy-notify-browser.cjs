const pw = require("playwright"),
  assert = require("node:assert/strict");
require("./helpers/rhwp-exam.cjs")
  .withServer(async (origin) => {
    for (const engine of ["chromium", "webkit"]) {
      const b = await pw[engine].launch();
      try {
        const p = await b.newPage();
        const errors = [];
        p.on("pageerror", (e) => errors.push(e.message));
        await p.goto(origin + "/?harness=1", { waitUntil: "networkidle" });
        const f = p.frameLocator("#harness-workspace iframe");
        await f.locator("#bClip").waitFor({ timeout: 6000 });
        const result = await p.evaluate(async () => {
          const q = "?v=1.7.0-four-session-integration",
            c = await import("/js/clip-copy.js" + q),
            d = await import("/js/drawer.js" + q),
            l = await import("/js/loading/workbench-loading.js" + q);
          const canvas = document.createElement("canvas");
          canvas.getContext("2d").fillRect(0, 0, 300, 150);
          window.fiveEDesktop = {
            writeClipboardImage: async () => ({ ok: true }),
            antigravityAgent: {
              call: async () => ({ installed: true, loggedIn: true }),
            },
          };
          const res = await c.copyToClipboard({
            canvas,
            sourceRect: { left: 500, top: 250, width: 300, height: 150 },
          });
          l.showDoneNotice({
            title: "그림 완성",
            onOpen: () => (window.seen = true),
          });
          return [
            res.ok,
            (await d.clipList()).length,
            !!document.querySelector(".cbs-ghost"),
            !!document.querySelector(".ai-done-notice"),
          ];
        });

        {
          assert.deepEqual(result, [true, 1, true, false]);
          const partial = await p.evaluate(async () => {
            const c = await import(
              "/js/clip-copy.js?v=1.7.0-four-session-integration"
            );
            window.fiveEDesktop.writeClipboardImage = async () => ({
              ok: false,
            });
            const res = await c.copyToClipboard({
              canvas: document.createElement("canvas"),
            });
            return [res.ok, !!res.item, res.osCopied];
          });
          assert.deepEqual(partial, [false, true, false]);
          await f
            .locator(".side [data-tool=image][data-image-ready]")
            .click({ timeout: 3500 });
          await p.waitForFunction(() => window.seen, null, { timeout: 3000 });
          await f.locator('.side [data-tool=lib]').click();
          await p.locator('.unified-library-overlay').waitFor({timeout:6000});
          await f.locator('#bClip').click();
          await p.waitForFunction(()=>{
            const el=document.querySelector('section.cbs.show');
            const r=el?.getBoundingClientRect();
            return r && el.contains(document.elementFromPoint(r.x+45,r.y+40));
          },null,{timeout:4000});
          await f.locator('#bClip').click();
          await p.evaluate(()=>{
            window.fiveEAccount={open(){throw Error('구형 연결 카드가 열렸습니다')}};
            window.fiveECommon.run('connect');
          });
          await p
            .locator(".ai-brand-tab[data-brand=gemini]")
            .click({ timeout: 4000 });
          await p
            .locator(".ai-brand[data-brand=gemini] [data-method=account]")
            .click({ timeout: 4000 });
          await p
            .locator("#pref-agy-status")
            .filter({ hasText: "로그인됨" })
            .waitFor({ timeout: 3000 });
          assert.deepEqual(errors, []);
          console.log(engine, "클립보드·완료 알림·로그인 확인");
        }
      } finally {
        await b.close();
      }
    }
  })
  .catch((e) => {
    console.error(e.message.slice(0, 380));
    process.exitCode = 1;
  });
