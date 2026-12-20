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
    await p.evaluate(async (url) => {
      const { state } = await import(url);
      state.update((s) => {
        const common = {
          layerId: 1,
          rotation: 0,
          strokeLevel: 0,
          strokeWidth: 0.3,
          fillLevel: 230,
          fillNone: false,
          locked: false,
        };
        s.objects = [
          { ...common, id: "a", type: "rect", x: -45, y: -7, w: 20, h: 14 },
          { ...common, id: "b", type: "ellipse", x: 12, y: -10, w: 20, h: 20 },
          ...["line", "arrow", "spring", "rope"].map((k, i) => ({
            ...common,
            id: k,
            type: i < 2 ? "line" : "spring",
            lineMode: i === 1 ? "arrow" : "solid",
            springStyle: i === 3 ? "line" : "helix",
            p1: { x: -15, y: 5 * i },
            p2: { x: 2, y: 5 * i },
          })),
        ];
        s.activeTool = "V";
        s.selectedIds = [];
        s.undoStack = [];
        s.redoStack = [];
      });
    }, stateUrl);
    const current = () =>
      p.evaluate(
        async (url) => (await import(url)).state.get().objects,
        stateUrl,
      );
    await p.waitForTimeout(480);
    const click = async (x, y) => p.mouse.click(...(await xy(x, y)));
    const panel = p.locator("#anchor-editor");

    const tool = p.locator("#anchor-tool");
    const snap = async (k) => {
      if (process.env.ANCHOR_SHOTS)
        await p.screenshot({
          path: process.env.ANCHOR_SHOTS + "/" + k + ".png",
        });
    };
    p.on("pageerror", (e) => console.log(e.message));
    await tool.click();
    await snap("start");
    await panel.waitFor();
    assert.equal(await panel.locator("[data-choice]").count(), 0);
    await click(-15, 0);
    await click(-25, 0);
    assert.deepEqual((await current())[2].p2, { x: 2, y: 0 });
    await click(2, 0);
    await p.mouse.move(...(await xy(12, 0)));
    await p.waitForTimeout(100);
    await snap("preview");
    await click(12, 0);
    let objects = await current();
    assert.equal(objects[2]?.ropeLinks?.p1.id, "a", JSON.stringify(objects));
    assert.equal(objects[2].ropeLinks.p2.id, "b");
    await click(-25, 0);
    await snap("edit");
    await panel.locator("input").fill("25");
    await p.keyboard.press("Enter");
    assert.equal((await current())[2].ropeLinks.p1.t, 0.25);
    await p.keyboard.press("Delete");
    assert.equal((await current()).length, 6);
    assert.ok(!(await current())[2].ropeLinks.p1);
    await p.keyboard.press(
      process.platform === "darwin" ? "Meta+z" : "Control+z",
    );
    assert.equal((await current())[2].ropeLinks.p1.t, 0.25);
    for (let i = 1; i <= 3; i++) {
      await drag(await xy(2, i * 5), await xy(22, -10));
      const list = await current();
      assert.equal(list.length, 6);
      assert.equal(list[2 + i].ropeLinks?.p2.id, "b");
      assert.deepEqual(list[2 + i].p1, { x: -15, y: 5 * i });
    }
    await click(-35, -7);
    await click(-15, 15);
    assert.equal((await current())[5].ropeLinks.p1.id, "a");
    assert.equal((await current())[0].x, -25);
    await p.keyboard.press(
      process.platform === "darwin" ? "Meta+z" : "Control+z",
    );
    await click(-35, 0);
    await click(22, 0);
    assert.equal((await current()).length, 6);
    assert.equal((await current())[0].anchorMount?.host.id, "b");
    await p.keyboard.press("Escape");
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
        state.update((s) => {
          s.objects[1].rotation = 45;
          s.objects[1].x += 3;
        });
      },
      { stateUrl, moduleQuery },
    );
    objects = await current();
    assert.equal(objects[0].rotation, 45);
    assert.equal(objects[0].x, 15);
    assert.ok(Math.abs(objects[2].p1.x - (25 + 13.5 / Math.sqrt(2))) < 0.001);
    await tool.click();
    await click(25, 0);
    await panel.getByText("연결 해제", { exact: true }).click();
    assert.ok(!(await current())[0].anchorMount);
    await p.evaluate(async (url) => {
      const { state } = await import(url);
      const { defaults } = await import("/js/mechanics/wheelset.js");
      state.update((s) => {
        const common = {
          type: "apparatus",
          layerId: 1,
          strokeWidth: 0.25,
          strokeLevel: 0,
          rotation: 0,
        };
        s.objects = [
          {
            ...common,
            ...defaults,
            id: "wheel",
            kind: "mechanics_wheelset",
            x: -62,
            y: -24,
            w: 72,
            h: 48,
          },
          { ...common, type: "rect", id: "load", x: 24, y: 15, w: 16, h: 12 },
          {
            ...common,
            kind: "mechanics_slope",
            id: "slope",
            x: -5,
            y: -32,
            w: 62,
            h: 41,
            angle: 30,
          },
          { ...common, type: "rect", id: "other", x: -60, y: 20, w: 16, h: 12 },
        ];
      });
    }, stateUrl);
    const sites = () =>
      p.evaluate(async (url) => {
        const { state } = await import(url);
        const { targetPoint } = await import(
          "/js/mechanics/anchor-geometry.js"
        );
        const [wheel, box, slope] = state.get().objects;
        return {
          left: targetPoint(wheel, { site: "left" }),
          other: targetPoint(state.get().objects[3], { edge: 0, t: 0.5 }),
          right: targetPoint(wheel, { site: "right" }),
          pin: targetPoint(wheel, { site: "pin" }),
          top: targetPoint(slope, { site: "path", t: 1 }),
          load: targetPoint(box, { edge: 0, t: 0.5 }),
        };
      }, stateUrl);
    const pos = (v) => xy(v.x, v.y);

    let g = await sites();
    await p.mouse.click(...(await pos(g.left)));
    await p.mouse.click(...(await pos(g.other)));
    assert.equal((await current())[0].ropeLinks?.left?.id, "other");
    await drag(await pos(g.right), await pos(g.load));
    assert.equal((await current())[0].ropeLinks?.right?.id, "load");
    await drag(await pos(g.pin), await pos(g.top));
    assert.equal((await current())[0].anchorMount?.host.id, "slope");
    await p.evaluate(
      async (url) =>
        (await import(url)).state.update((s) => {
          s.objects[3].x += 5;
          s.objects[3].rotation = -23;
          s.objects[2].angle = 50;
          s.objects[1].rotation = 30;
        }),
      stateUrl,
    );
    g = await sites();
    const near = (a, b) =>
      assert.ok(
        Math.hypot(a.x - b.x, a.y - b.y) < 0.001,
        JSON.stringify([a, b]),
      );
    near(g.left, g.other);
    assert.equal((await current()).length, 4);
    near(g.pin, g.top);
    near(g.right, g.load);
    assert.ok(Math.abs((await current())[0].rotation + 20) < 0.001);
    const checked = await p.evaluate(
      async ({ stateUrl, moduleQuery }) => {
        const { state } = await import(stateUrl);
        const { cloneClipboardObjects } = await import(
          new URL("editor-clipboard.js" + moduleQuery, stateUrl).href
        );
        const { wouldCycle } = await import("/js/mechanics/endpoint-links.js");
        const s = state.get(),
          [wheel, box, slope] = s.objects;
        const [w, b, m] = cloneClipboardObjects(s.objects);
        const [single] = cloneClipboardObjects([wheel]);
        return [
          wouldCycle(s, slope, wheel),
          wouldCycle(s, box, wheel),
          w.anchorMount.host.id === m.id,
          w.anchorMount.own.id === w.id,
          w.ropeLinks.right.id === b.id,
          !single.anchorMount && !single.ropeLinks,
        ];
      },
      { stateUrl, moduleQuery },
    );
    assert.ok(checked.every(Boolean), JSON.stringify(checked));
    await snap("wheel");
    await drag(await pos(g.load), await xy(42, 10));
    assert.equal((await current())[0].ropeLinks.right.id, "load");
    await p.mouse.click(...(await pos(g.load)));
    await p.keyboard.press("Delete");
    assert.ok(!(await current())[0].ropeLinks?.right);
    assert.equal((await current())[0].anchorMount.host.id, "slope");
    assert.equal((await current())[0].ropeLinks.left.id, "other");
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      "앵커 생성·위치 편집·해제·취소·부착·재열기·회전 통과",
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
