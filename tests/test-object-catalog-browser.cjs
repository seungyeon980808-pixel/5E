const assert = require("node:assert/strict");
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const h = require("./helpers/rhwp-exam.cjs");
const expectedTools = require("./fixtures/science-object-tools.json");

h.withServer(async origin => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const p = await browser.newPage({ viewport: { width: 1360, height: 830 } });
      p.setDefaultTimeout(5000);
      const errors=[];
      p.on("pageerror", e=>errors.push(e.message));
      await h.navigate(p, origin + "/?start=0&mode=pro&mobile=0&exam=0&harness=0");
      await p.waitForFunction(()=>document.documentElement.dataset.autosaveRecovery==="done");
      const open=()=>p.click("#object-window-open");
      const category=code=>p.click('[data-ow-cat="'+code+'"]');
      const ids=()=>p.locator("[data-ow-tool]").evaluateAll(items=>items.map(e=>e.dataset.owTool));
      await open();
      const main=await ids();
      assert.equal(main.length,117);
      assert.deepEqual(main,expectedTools);
      assert.equal(new Set(main).size,main.length);
      assert(!main.includes("brace")&&!main.includes("axisbreak"));
      const union=[];
      for(const code of ["p","c","b","e","lab","draw","plot"]){
        await category(code);
        const current=await ids();
        assert.equal(current.length,Number(await p.locator('[data-ow-cat="'+code+'"] small').innerText()));
        assert.equal(current.includes("brace"),code==="draw");
        assert.equal(current.includes("axisbreak"),code==="plot");
        if(code==="lab")assert(current.includes("vessel_beaker"));
        if(!["draw","plot"].includes(code))union.push(...current);
      }
      assert.deepEqual(main,union);
      await category("draw");
      await p.click('[data-ow-star-tool="brace"]');
      await category("all");
      await p.click("[data-ow-staronly]");
      assert.deepEqual(await ids(),["brace"]);
      await p.click('[data-ow-view="gal"]');
      await p.waitForSelector('[data-ow-tool-pick="brace"]');
      await p.click('[data-ow-view="grid"]');
      await p.click("[data-ow-staronly]");
      await p.fill(".ow-q","축 생략");
      await p.waitForSelector('[data-ow-tool="axisbreak"]');
      assert.deepEqual(await ids(),["axisbreak"]);
      await p.fill(".ow-q","포물선");
      await p.waitForSelector('[data-ow-tool="projectile_motion"]');
      await p.reload();
      await p.waitForFunction(()=>document.documentElement.dataset.autosaveRecovery==="done");
      await open();
      await p.click("[data-ow-staronly]");
      assert.deepEqual(await ids(),["brace"]);
      assert.deepEqual(errors,[]);
      console.log(engine.name(),main.length,"분류·중복·검색·훑어보기·별표 유지 통과");
    } finally {await browser.close()}
  }
}).catch(e=>{ console.error(e); process.exitCode=1 });
