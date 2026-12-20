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
    const activate = async (id) =>
      p.evaluate(
        async ({ stateUrl, moduleQuery, id }) => {
          const templates = await import(
            new URL("templates.js" + moduleQuery, stateUrl).href
          );
          templates.activateTemplate(id);
        },
        { stateUrl, moduleQuery, id },
      );
    const read = () =>
      p.evaluate(
        async (url) => (await import(url)).state.get().objects,
        stateUrl,
      );
    await p.waitForTimeout(550);
    await activate("rope_line");
    await drag(await xy(-40, 15), await xy(40, 15));
    const panel = p.locator("#rope-route");
    await p.waitForTimeout(300);
    let [rope] = await read();
    assert.equal(rope?.springStyle, "line");
    await p.keyboard.press("Escape");
    await p.mouse.click(...(await xy(-10, rope.p1.y)));
    await panel.waitFor();
    const add = () => panel.getByText("추가", { exact: true }).click();
    await add();
    await drag(await xy(rope.p1.x, rope.p1.y), await xy(-50, 21));
    assert.ok((await read())[0].p1.x < -45);
    await panel
      .getByLabel("도르래", { exact: true })
      .selectOption("guideMoving");
    await add();
    assert.equal((await read())[0].ropeRoute.length, 2);
    await panel.getByLabel("삽입 위치").selectOption("1");
    await panel.getByLabel("도르래", { exact: true }).selectOption("guideEdge");
    await add();
    let objects = await read();
    assert.equal(objects[0].ropeRoute[1].id, objects[3].id);
    await panel.getByLabel("끊어짐").selectOption("1");
    await panel.getByText("제외", { exact: true }).nth(1).click();
    assert.equal((await read()).length, 4);
    await panel.getByLabel("삽입 위치").selectOption("1");
    await add();
    const saved = await read();
    await p.evaluate(
      async ({ stateUrl, moduleQuery }) => {
        const { state } = await import(stateUrl);
        const io = await import(
          new URL("project-io.js" + moduleQuery, stateUrl).href
        );
        io.applyLoaded(
          state,
          JSON.parse(JSON.stringify(io.serialize(state.get()))),
        );
      },
      { stateUrl, moduleQuery },
    );
    const after = await read();
    assert.deepEqual(after[0].ropeRoute, saved[0].ropeRoute);
    assert.equal(after[0].ropeBreak.segment, 1);
    await p.waitForTimeout(500);
    const w = after[0].ropeRoute[0];
    await p.mouse.click(...(await xy(w.x, w.y)));
    await p.waitForTimeout(200);
    await drag(await xy(w.x, w.y), await xy(w.x - 10, w.y - 6));
    assert.ok((await read())[0].ropeRoute[0].x < w.x - 5);
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      "실 그리기·경유 추가·제외·재연결·끊어짐·재열기·이동 통과",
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
