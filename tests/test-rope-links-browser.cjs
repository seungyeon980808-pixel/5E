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
    const hand = async (k) => {
      const el = p.locator('[data-lab-handle="' + k + '"][tabindex]').first();
      await el.waitFor();
      const r = await el.boundingBox();
      return [r.x + r.width / 2, r.y + r.height / 2];
    };
    const read = () =>
      p.evaluate(async (stateUrl) => {
        const { state } = await import(stateUrl),
          s = state.get(),
          [wheel, box, line] = s.objects;
        const { geometry } = await import("/js/mechanics/wheelset.js");
        const g =
          wheel.kind === "pulley"
            ? (await import("/js/rope-pulley.js")).ropeLayout(wheel)
            : geometry(wheel);
        return {
          wheel,
          box,
          line,
          center: g.center || { x: g.cx, y: g.cy },
          end: g.right.end,
        };
      }, stateUrl);
    const near = (a, b) =>
      assert.ok(
        Math.hypot(a.x - b.x, a.y - b.y) < 0.01,
        JSON.stringify([a, b]),
      );
    for (const type of ["fixed", "movable", "ropeCeiling", "ropeEdge"]) {
      const legacy = type.startsWith("rope");
      await p.evaluate(
        async ({ stateUrl, type, legacy }) => {
          const { state } = await import(stateUrl);
          const { defaults } = await import("/js/mechanics/wheelset.js");
          const common = {
            layerId: 1,
            rotation: 0,
            strokeWidth: 0.25,
            strokeLevel: 0,
            locked: false,
            fillNone: false,
            fillLevel: 220,
          };
          const wheel = {
            ...common,
            id: "wheel",
            type: "apparatus",
            ...(legacy
              ? { kind: "pulley", variant: type, x: -37, y: -10, w: 14, h: 14 }
              : {
                  ...defaults,
                  kind: "mechanics_wheelset",
                  x: -62,
                  y: -24,
                  w: 72,
                  h: 48,
                  movable: type === "movable",
                }),
          };
          const box = {
            ...common,
            id: "box",
            type: "rect",
            x: 24,
            y: type === "movable" ? -17 : 15,
            w: 16,
            h: 12,
          };
          state.update((s) => {
            s.activeTool = "V";
            s.objects = [wheel, box];
            s.selectedIds = ["wheel"];
            s.undoStack = [];
            s.redoStack = [];
          });
        },
        { stateUrl, type, legacy },
      );
      await p.waitForTimeout(420);
      const initial = await read(),
        key = legacy ? "rope-right" : "right",
        y = initial.box.y;
      const edge = type === "movable" ? y + 12 : y;
      await drag(await hand(key), await xy(32, edge));
      const linked = await read();
      assert.equal(
        linked.wheel.ropeLinks?.right?.id,
        "box",
        JSON.stringify(linked.wheel),
      );
      assert.equal(linked.wheel.ropeLinks.right.mode, "fixed");
      assert.equal(await p.locator("#anchor-links select").count(), 0);
      assert.equal(await p.locator("#anchor-links .anchor-fixed-status").innerText(),"지점 고정");
      near(linked.center, initial.center);
      near(linked.end, { x: 32, y: edge });
      if (process.env.ROPE_SHOT_DIR)
        await p.screenshot({
          path: require("path").join(
            process.env.ROPE_SHOT_DIR,
            engine.name() + "-" + type + ".png",
          ),
        });
      const boxCenter = await xy(32, y + 6);
      await p.mouse.click(...boxCenter);
      assert.equal(await p.locator("#anchor-links select").count(),0);
      assert.equal(await p.locator("#anchor-links .anchor-fixed-status").innerText(),"지점 고정");
      await drag(boxCenter, await xy(44, y + 3));
      const moved = await read();
      assert.ok(moved.box.x > 33, JSON.stringify(moved.box));
      near(moved.end, { x: moved.box.x + 8, y: moved.box.y + (edge - y) });
      near(moved.center, initial.center);
      await p.evaluate(
        async ({ stateUrl, moduleQuery }) => {
          const { state } = await import(stateUrl),
            io = await import(
              new URL("project-io.js" + moduleQuery, stateUrl).href
            );
          const doc = JSON.parse(JSON.stringify(io.serialize(state.get())));
          doc.pages[0].objects[0].ropeLinks.right.mode = "auto";
          io.applyLoaded(state, doc);
          state.update((s) => {
            s.selectedIds = [s.objects[0].id];
            s.objects[1].y += 3;
          });
        },
        { stateUrl, moduleQuery },
      );
      near((await read()).end, { x: moved.end.x, y: moved.end.y + 3 });
      await drag(await hand(key), await xy(0, 0));
      assert.equal((await read()).wheel.ropeLinks?.right?.id, "box");
      await p.locator('#anchor-links [aria-label="오른쪽 실 연결 해제"]').click();
      assert.ok(!(await read()).wheel.ropeLinks?.right);
      await p.keyboard.press(
        process.platform === "darwin" ? "Meta+z" : "Control+z",
      );
      assert.equal((await read()).wheel.ropeLinks?.right?.id, "box");
      console.log(
        engine.name(),
        type,
        "실 끌기·연결·상자 이동·재열기·해제·실행 취소 통과",
      );
    }
    const { box } = await read();
    await p.mouse.click(...(await xy(60, -33)));
    await p.keyboard.press("l");
    await p.mouse.click(...(await xy(4, box.y + 6)));
    await p.mouse.click(...(await xy(box.x, box.y + 6)));
    const line = (await read()).line;
    assert.equal(line?.ropeLinks?.p2?.id, "box", JSON.stringify(line));
    await p.evaluate(async (stateUrl) => {
      const { state } = await import(stateUrl);
      state.update((s) => (s.objects[1].x += 5));
    }, stateUrl);
    near((await read()).line.p2, { x: box.x + 5, y: box.y + 6 });
    console.log(engine.name(), "일반 직선 연결 통과");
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
    await p.keyboard.press("l");
    await p.mouse.click(...(await xy(-25, 0)));
    await p.mouse.click(...(await xy(12, 0)));
    const panel = p.locator("#anchor-links");
    await panel.waitFor({ state: "visible" });
    assert.equal(await panel.locator("select").count(), 2);
    await p.mouse.click(...(await xy(-35, 0)));
    assert.equal(await p.locator("[data-anchor=p1]").count(), 1);
    const rotation = p
      .locator(".insp-row")
      .filter({ hasText: /^회전/ })
      .locator("input:visible")
      .first();
    await rotation.fill("90");
    await rotation.press("Enter");
    await rotation.blur();
    near((await current())[2].p1, { x: -35, y: 10 });
    await panel.locator("select").first().selectOption("auto");
    near((await current())[2].p1, { x: -28, y: 0 });
    await p.mouse.click(...(await xy(-6, 0)));
    await panel.locator("select").last().selectOption("auto");
    if (process.env.ROPE_SHOT_DIR)
      await p.screenshot({
        path: require("path").join(
          process.env.ROPE_SHOT_DIR,
          engine.name() + "-auto.png",
        ),
      });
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
          s.objects[1].y += 21;
          s.objects[0].rotation = 37;
          s.selectedIds = [s.objects[2].id];
        });
      },
      { stateUrl, moduleQuery },
    );
    const after = (await current())[2];
    for (const k of ["p1", "p2"]) {
      assert.equal(after.ropeLinks[k].mode, "auto");
      assert.ok(Math.abs((after[k].x + 35) * 21 - after[k].y * 57) < 1e-6);
    }
    await panel.locator("select").first().selectOption("fixed");
    await panel.locator("button").last().click();
    assert.ok(!(await current())[2].ropeLinks.p2);
    await p.keyboard.press(
      process.platform === "darwin" ? "Meta+z" : "Control+z",
    );
    assert.equal((await current())[2].ropeLinks.p2.mode, "auto");
    console.log(
      engine.name(),
      "사각형 회전·원 연결·자동 전환·재열기·해제 통과",
    );
    assert.deepEqual(errors, []);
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
