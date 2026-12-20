const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, webkit } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const h = require("./helpers/rhwp-exam.cjs");

async function scenario(engine, origin) {
  const browser = await engine.launch(
    engine === chromium ? { channel: process.env.CHROMIUM_CHANNEL } : {},
  );
  try {
    const p = await browser.newPage({ viewport: { width: 1360, height: 815 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(7000);
    await h.navigate(
      p,
      origin + "/?start=0&mode=pro&mobile=0&exam=0&harness=0",
    );
    const { stateUrl, moduleQuery } = h.runtime(p);
    const panel = p.locator("#panel-right"),
      side = p.locator("#flight-inspector");
    const handle = (k) =>
      p.locator('[data-lab-handle="' + k + '"][tabindex]').first();
    const center = async (k) => {
      const r = await handle(k).boundingBox();
      return [r.x + r.width / 2, r.y + r.height / 2];
    };
    const click = async (k) => p.mouse.click(...(await center(k)));
    const read = () =>
      p.evaluate(
        async (url) => (await import(url)).state.get().objects[0],
        stateUrl,
      );
    const set = async (k, v) => {
      const input = side.locator('[data-key="' + k + '"]');
      await input.fill(String(v));
      await input.press("Enter");
    };
    const act = async (k) => side.locator('[data-action="' + k + '"]').click();
    const bottom = async (k) =>
      panel.locator('[data-flight-action="' + k + '"]').click();
    const shot = async (name) => {
      if (process.env.FLIGHT_SHOT_DIR)
        await panel.screenshot({
          path: path.join(
            process.env.FLIGHT_SHOT_DIR,
            engine.name() + "-" + name + ".png",
          ),
        });
    };
    await p
      .getByRole("button", { name: "오브젝트", exact: true })
      .first()
      .click();
    await p.getByPlaceholder("이름 · 분류 · 태그").fill("포물선");
    await p
      .getByRole("button", { name: "포물선 운동 · 궤도", exact: true })
      .click();
    const width = (await panel.boundingBox()).width;
    await p.mouse.move(300, 540);
    await p.mouse.down();
    await p.mouse.move(800, 540, { steps: 8 });
    await p.mouse.up();
    await side.waitFor();
    assert.equal((await panel.boundingBox()).width, width);
    assert(await panel.locator(".pf-head .insp-mode-toggle").isVisible());
    assert.equal(await panel.locator("#inspector-content").isVisible(), false);
    await act("add-dot");
    await p.mouse.click(590, 418);
    await set("t", 58.16);
    assert.equal((await read()).flightMarks[1].t, 58.16 / 100);
    await shot("dot");
    await act("pos1");
    assert.equal((await read()).flightMarks[1].t, 0.5);
    await bottom("copy");
    assert.equal((await read()).flightMarks.length, 3);
    await bottom("delete");
    assert.equal((await read()).flightMarks.length, 2);
    await p.keyboard.press(
      process.platform === "darwin" ? "Meta+z" : "Control+z",
    );
    assert.equal((await read()).flightMarks.length, 3);
    await click("body");
    await act("velocity");
    await click("length:0");
    await set("length", 16);
    assert.equal((await read()).flightMarks[0].length, 16);
    const beforeDrag = (await read()).flightMarks;
    const [x,y]=await center("shaft:0");
    await p.mouse.move(x,y);
    await p.mouse.down();
    await p.mouse.move(x+110,y-84,{steps:8});
    await p.mouse.up();
    const moved=(await read()).flightMarks;
    assert.ok(moved[0].t>.1);
    assert.equal(moved[0].length,16);
    assert.equal(moved[0].gap,1);
    assert.deepEqual(moved.slice(1),beforeDrag.slice(1));
    assert.equal(await side.locator('[data-key="gap"]').count(),0);
    await click("body:2");
    await side.getByLabel("모양").selectOption("clear");
    assert.equal((await read()).flightMarks[2].fill, "none");
    await side.locator("summary").click();
    await set("w", 155);
    assert.equal(
      await p.evaluate(
        async (url) => (await import(url)).state.get().artboard.w,
        stateUrl,
      ),
      155,
    );
    const before = await read();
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
        state.update((s) => {
          s.selectedIds = [s.objects[0].id];
        });
      },
      { stateUrl, moduleQuery },
    );
    assert.deepEqual((await read()).flightMarks, before.flightMarks);
    await click("body:1");
    await set("radius", 1.25);
    assert.equal((await read()).flightMarks[1].radius, 1.25);
    const pos = await center("body:1");
    await p.mouse.click(380, 300);
    assert.equal(await side.isVisible(), false);
    await p.mouse.click(...pos);
    assert.equal(
      await side.locator('[data-key="radius"]').inputValue(),
      "1.25",
    );
    await click("height");
    await set("rise", 20);
    assert.equal((await read()).h, 20);
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      "정렬형 속성, 복제·삭제, 실행 취소, 재열기 및 재편집 통과",
    );
  } finally {
    await browser.close();
  }
}
h.withServer(async (origin) => {
  for (const engine of [chromium, webkit])
    if (
      !process.env.BROWSER_ENGINE ||
      engine.name() === process.env.BROWSER_ENGINE
    )
      await scenario(engine, origin);
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
