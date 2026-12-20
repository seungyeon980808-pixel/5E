const assert = require("node:assert/strict");
const { chromium, webkit } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const h = require("./helpers/rhwp-exam.cjs");
async function run(engine, origin) {
  const browser = await engine.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1360, height: 815 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(6000);
    await h.navigate(
      p,
      origin + "/?start=0&mode=pro&mobile=0&exam=0&harness=0",
    );
    const { stateUrl, moduleQuery } = h.runtime(p);
    await p.locator("#flight-inspector").waitFor({ state: "attached" });
    await p.waitForFunction(
      () => document.documentElement.dataset.autosaveRecovery === "done",
    );
    const xy = (x, y) =>
      p.evaluate(
        ([x, y]) => {
          const q = new DOMPoint(x, y).matrixTransform(
            document.querySelector("#canvas").getScreenCTM(),
          );
          return [q.x, q.y];
        },
        [x, y],
      );
    const drag = async (a, b) => {
      await p.mouse.move(...a);
      await p.mouse.down();
      await p.mouse.move(...b, { steps: 10 });
      await p.mouse.up();
    };
    const click = async (x, y) => p.mouse.click(...(await xy(x, y)));
    const tool = p.locator("#anchor-tool");
    const read = () =>
      p.evaluate(
        async (url) => (await import(url)).state.get().objects,
        stateUrl,
      );
    const near = (a, b) =>
      assert.ok(Math.abs(a - b) < 0.01, JSON.stringify([a, b]));
    await p.evaluate(async (url) => {
      const { state } = await import(url);
      const { defaults } = await import("/js/mechanics/slope.js");
      state.update((s) => {
        let c = {
          layerId: 1,
          rotation: 0,
          strokeLevel: 0,
          strokeWidth: 0.25,
          fillLevel: 234,
          fillNone: false,
          type: "rect",
        };
        s.objects = [
          {
            ...c,
            ...defaults,
            type: "apparatus",
            kind: "mechanics_slope",
            id: "s",
            x: -40,
            y: -32,
            w: 96,
            h: 64,
            angle: 30,
            position: 0,
            force: false,
          },
          { ...c, id: "b", x: -52, y: -12, w: 16, h: 10 },
          { ...c, id: "base", x: -62, y: 18, w: 38, h: 10 },
          { ...c, id: "top", x: -48, y: 2, w: 12, h: 8 },
          { ...c, id: "ball", type: "ellipse", x: 36, y: -18, w: 16, h: 16 },
        ];
        s.activeTool = "V";
        s.selectedIds = [];
      });
    }, stateUrl);
    await p.waitForTimeout(450);
    await tool.click();
    await click(-40, -2);
    await click(-16 + 39 * Math.cos(Math.PI / 6), 5.5);
    await click(-45, 10);
    await click(-42, 18);
    const a = Math.PI / 8;
    await click(44 + 8 * Math.cos(a), -10 + 8 * Math.sin(a));
    await click(-16 + 26 * Math.cos(Math.PI / 6), 12);
    await p.keyboard.press("Escape");
    const check = async () => {
      const [s, b, base, top, ball] = await read();
      for (let v of [b, top, ball])
        assert.ok(v.anchorMount?.contact, JSON.stringify(v));
      near(top.y + top.h, base.y);
      const rad = (s.angle * Math.PI) / 180;
      const height = (x, y) =>
        -(x + 16) * Math.sin(rad) - (y - 25) * Math.cos(rad);
      near(height(ball.x + 8, ball.y + 8), 8);
      near(height(b.x + 8, b.y + 5), 5);
      near(b.rotation, -s.angle);
    };
    await check();
    let b = (await read())[1];
    await drag(await xy(b.x + 8, b.y + 5), await xy(35, -13));
    await check();
    const mount = (await read())[1].anchorMount;
    near(mount.host.t, 1 - (16 * mount.own.t) / 52);
    await drag(await xy(-39, 14), await xy(-67, 7));
    await check();
    near((await read())[3].x, -62);
    await p.evaluate(
      async ({ stateUrl, moduleQuery }) => {
        const { state } = await import(stateUrl),
          io = await import(
            new URL("project-io.js" + moduleQuery, stateUrl).href
          );
        io.applyLoaded(
          state,
          JSON.parse(JSON.stringify(io.serialize(state.get()))),
        );
        state.update((s) => (s.objects[0].angle = 50));
      },
      { stateUrl, moduleQuery },
    );
    await check();
    await tool.click();
    await click(-57, 18);
    await p.keyboard.press("Delete");
    assert.ok(!(await read())[3].anchorMount);
    await p.keyboard.press(
      process.platform === "darwin" ? "Meta+z" : "Control+z",
    );
    await check();
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      "면 결합, 양끝 제한, 접선, 재열기, 분리, 취소 통과",
    );
  } finally {
    await browser.close();
  }
}
h.withServer(async (origin) => {
  for (const e of [chromium, webkit]) await run(e, origin);
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
