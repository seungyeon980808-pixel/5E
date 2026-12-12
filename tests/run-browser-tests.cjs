const { selectSuites, runSuite, summary } = require("./helpers/browser-results.cjs");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { once } = require("node:events");
const { entryConfiguration, assertCompleteInventory, inspectEntry } = require("./helpers/four-session-entry.cjs");

const root = path.resolve(__dirname, "..");
function startServer() {
  const child = spawn(process.execPath, ["scripts/preview-local-server.cjs"], {
    cwd: root,
    env: { ...process.env, PORT: "0", FIVE_E_NO_REVISION_BADGE: "1" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const ready = new Promise((resolve, reject) => {
    let output = "";
    const finish = (error, origin) => {
      clearTimeout(timer);
      child.off("error", fail);
      child.off("exit", exited);
      child.stdout.off("data", receive);
      if (error) reject(error); else resolve(origin);
    };
    const fail = error => finish(error);
    const exited = code => finish(new Error(`Preview server exited with ${code}`));
    const receive = chunk => {
      output += String(chunk);
      const match = output.match(/Local preview: (http:\/\/127\.0\.0\.1:\d+)\/preview\//);
      if (!match) return;
      finish(null, match[1]);
    };
    const timer = setTimeout(() => finish(new Error("Preview server did not start")), 10_000);
    child.once("error", fail);
    child.once("exit", exited);
    child.stdout.on("data", receive);
  });
  return { child, ready };
}

async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const closed = once(child, "close");
  const timer = setTimeout(() => child.kill("SIGKILL"), 5_000);
  child.kill("SIGTERM");
  try { await closed; } finally { clearTimeout(timer); }
}

function optionValue(name) {
  const index = process.argv.indexOf(name);
  if (index < 0) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`${name} requires a path`);
  return value;
}

// 알려진 실패 목록: 여기 적힌 검사의 실패는 CI를 막지 않고, 목록에 없는 새 실패만 막는다.
function loadKnownFailures(file, manifest, today = new Date().toISOString().slice(0, 10)) {
  const known = new Map();
  if (!file) return known;
  const list = typeof file === "string" ? JSON.parse(fs.readFileSync(path.resolve(root, file), "utf8")) : file;
  if (list.schemaVersion !== 1 || !Array.isArray(list.suites)) throw new Error("Unknown known-failures schema");
  const browserPaths = new Set(manifest.browser.map(entry => entry.path));
  for (const entry of list.suites) {
    if (!entry || !browserPaths.has(entry.path)) throw new Error(`Known failure is not a browser suite: ${entry?.path}`);
    if (typeof entry.reason !== "string" || !entry.reason.trim()) throw new Error(`Missing known-failure reason: ${entry.path}`);
    // 11-29: 명단에 올린 채 잊히지 않게 고칠 기한(until)을 꼭 적고, 지나면 멈춘다.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.until || "")) throw new Error(`Missing known-failure until (YYYY-MM-DD): ${entry.path}`);
    if (entry.until < today) throw new Error(`Known failure past its deadline ${entry.until} — 고치거나 지우세요: ${entry.path}`);
    if (known.has(entry.path)) throw new Error(`Duplicate known failure: ${entry.path}`);
    known.set(entry.path, entry.reason);
  }
  return known;
}

// 11-29 나눠 돌리기: --shard 2/5면 묶음을 걸린 시간(tests/browser-suite-timings.json) 기준으로 다섯 몫에 고르게 나눠 둘째 몫만 돈다.
// 긴 것부터 지금 가장 가벼운 몫에 넣는다(결정적 — 같은 목록·같은 시간표면 늘 같은 몫). 시간표에 없는 묶음은 기본 40초로 본다.
// extraSeconds는 1번 몫이 따로 도는 필수 묶음 시간만큼 덜 받게 할 때 쓴다.
const DEFAULT_SUITE_SECONDS = 40;
function parseShard(value) {
  if (value === null || value === undefined) return null;
  const match = String(value).match(/^(\d+)\/(\d+)$/);
  const index = match && Number(match[1]), total = match && Number(match[2]);
  if (!match || total < 1 || total > 20 || index < 1 || index > total) throw new Error("--shard must look like 2/5");
  return { index, total };
}
function shardSuites(entries, { index, total }, seconds = {}, extraSeconds = 0) {
  const load = Array.from({ length: total }, (_, i) => (i === 0 ? extraSeconds : 0));
  const owner = new Map();
  const cost = entry => Number(seconds[entry.path]) || DEFAULT_SUITE_SECONDS;
  const ordered = entries.map((entry, order) => ({ entry, order })).sort((a, b) => cost(b.entry) - cost(a.entry) || a.order - b.order);
  for (const { entry } of ordered) {
    let lightest = 0;
    for (let i = 1; i < total; i++) if (load[i] < load[lightest]) lightest = i;
    load[lightest] += cost(entry); owner.set(entry, lightest);
  }
  return { suites: entries.filter(entry => owner.get(entry) === index - 1), seconds: load[index - 1], load };
}
function loadSuiteTimings() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, "browser-suite-timings.json"), "utf8")).seconds || {}; }
  catch { return {}; }
}

const SLOW_SUITES = new Set(["tests/test-four-session-integration-browser.cjs"]);
function suiteTimeout(value) {
  if (value === undefined || value === "") return 0;
  const ms = Number(value);
  if (!Number.isInteger(ms) || ms < 0) throw new Error("BROWSER_SUITE_TIMEOUT_MS must be a non-negative integer");
  return ms;
}

function suiteRetries(value) {
  if (value === undefined || value === "") return 0;
  const count = Number(value);
  if (!Number.isInteger(count) || count < 0 || count > 3) throw new Error("BROWSER_SUITE_RETRIES must be an integer from 0 to 3");
  return count;
}

function annotate(level, message) {
  if (process.env.GITHUB_ACTIONS === "true") console.log(`::${level}::${message}`);
  else console.log(`${level === "error" ? "NEW FAILURE" : "NOTICE"}: ${message}`);
}

// 이전 그림 검사도 실행기에 지정한 브라우저와 같은 엔진을 써야 한다.
function engineOptions({ BROWSER_ENGINE, TASK2_ENGINE }) {
  for (const engine of [BROWSER_ENGINE, TASK2_ENGINE]) {
    if (engine && !['chromium','webkit'].includes(engine)) throw new Error('브라우저는 chromium 또는 webkit이어야 합니다.');
  }
  if (BROWSER_ENGINE && TASK2_ENGINE && BROWSER_ENGINE !== TASK2_ENGINE) {
    throw new Error('BROWSER_ENGINE과 TASK2_ENGINE이 서로 다릅니다.');
  }
  return BROWSER_ENGINE ? { TASK2_ENGINE:BROWSER_ENGINE } : {};
}

async function run() {
  const config = entryConfiguration(process.env);
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "suite-manifest.json"), "utf8"));
  assertCompleteInventory(manifest, root);
  const mode = optionValue("--mode") || "all";
  const entries = selectSuites(manifest.browser, mode);
  if (process.argv.includes("--list")) {
    console.log(JSON.stringify({ ...manifest, browser: entries }, null, 2));
    return;
  }
  require("./helpers/test-runtime.cjs").assertTestRuntime();
  const engines = engineOptions(process.env);
  const onlyIndex = process.argv.indexOf("--only");
  const only = process.argv[onlyIndex + 1];
  if (onlyIndex >= 0 && (!only || only.startsWith("--"))) throw new Error("--only requires a suite path");
  const shard = parseShard(optionValue("--shard"));
  let selected = onlyIndex >= 0 ? entries.filter(entry => entry.path.endsWith(only)) : entries;
  if (shard) {
    const extra = Number(process.env.BROWSER_SHARD1_EXTRA_SECONDS) || 0;
    const part = shardSuites(selected, shard, loadSuiteTimings(), extra);
    console.log(`Browser shard ${shard.index}/${shard.total}: ${part.suites.length} of ${selected.length} suites, about ${Math.round(part.seconds / 60)} min (loads: ${part.load.map(s => Math.round(s / 60)).join("/")} min)`);
    selected = part.suites;
  }
  if (!selected.length) throw new Error(shard ? "This shard has no browser suites" : "No browser suite matched --only");
  const known = loadKnownFailures(optionValue("--known-failures"), manifest);
  const reportPath = optionValue("--report");
  const timeoutMs = suiteTimeout(process.env.BROWSER_SUITE_TIMEOUT_MS);
  const retries = suiteRetries(process.env.BROWSER_SUITE_RETRIES);
  const evidenceBase = process.env.EVIDENCE_DIR || fs.mkdtempSync(path.join(require("node:os").tmpdir(), "5e-evidence-"));
  const server = startServer();
  const failures = [], knownFailures = [], knownPassing = [], flaky = [];
  const report = { mode, entry: config.entry, requested: config, serverPid: server.child.pid, runtime: [], suites: [], cleanup: false };
  let transferServer, transferOrigin;
  try {
    const origin = await server.ready;
    report.origin = origin;
    if (selected.some(entry => entry.path === 'tests/test-four-session-integration-browser.cjs')) {
      transferServer = startServer();
      transferOrigin = await transferServer.ready;
      if (transferOrigin === origin) throw new Error('File-transfer verification requires a distinct real origin');
      report.transferServerPid = transferServer.child.pid;
      report.transferOrigin = transferOrigin;
    }
    const playwrightModule = process.env.PLAYWRIGHT_MODULE || require.resolve("playwright");
    const { chromium, webkit } = require(playwrightModule);
    for (const engine of [chromium,webkit].filter(e=>!process.env.BROWSER_ENGINE||e.name()===process.env.BROWSER_ENGINE)) {
      const browser = await engine.launch({ headless: true });
      try {
        const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
        const runtime = await inspectEntry(page, origin, config);
        report.runtime.push({ engine: engine.name(), ...runtime });
        if (evidenceBase) {
          fs.mkdirSync(evidenceBase, { recursive: true });
          await page.screenshot({ path: path.join(evidenceBase, `entry-${engine.name()}.png`) });
        }
      } finally { await browser.close(); }
    }
    const runtime = report.runtime[0];
    console.log(`Browser entry: ${runtime.entryUrl}; main: ${runtime.mainUrl}; state: ${runtime.stateUrl}`);
    for (const entry of selected) {
      console.log(`Browser suite: ${entry.path} [${entry.findingIds.join(", ")}] entry=${config.entry}`);
      const environment = {
        ...process.env,
        ...engines,
        FIVE_E_TEST_MODE: mode,
        PLAYWRIGHT_MODULE: playwrightModule,
        APP_ENTRY: config.entry,
        APP_MODULE_BASE: runtime.moduleBase,
        APP_MODULE_QUERY: runtime.moduleQuery,
        PREVIEW_URL: runtime.entryUrl,
        RELEASE_URL: `${origin}/`,
        EXAM_URL: `${origin}/`,
        ...(transferOrigin ? { CROSS_TRANSFER_URL: `${transferOrigin}/` } : {}),
      };
      const suiteDir = path.join(evidenceBase, path.basename(entry.path, ".cjs"));
      fs.mkdirSync(suiteDir, { recursive: true });
      try {
        await require('./helpers/exam-library-images.cjs').prepareExamImages(entry.path, suiteDir, environment);
      } catch (error) {
        const message = '기출 원본 준비 실패 · ' + error.message;
        console.error(message);
        const failure = { path: entry.path, findingIds: entry.findingIds, status: 1, causes: ["기출 원본 준비 실패"] };
        report.suites.push({ ...failure, entry: config.entry, attempts: 0, history: [] });
        failures.push(failure);
        continue;
      }
      const history = [];
      const startedAt = Date.now();
      const knownReason = known.get(entry.path);
      const attempt = async () => {
        // 이전 실행의 증거를 덮어쓰지 않는다. 같은 폴더로 실행기를 다시 불러도 안전해야 한다.
        const attemptDir = fs.mkdtempSync(path.join(suiteDir, `attempt-${history.length + 1}-`));
        const env = { ...environment, EVIDENCE_DIR: attemptDir };
        for (const key of ["TASK2_EVIDENCE", "TASK8_EVIDENCE"]) {
          if (env[key]) env[key] = path.join(env[key], path.basename(suiteDir), path.basename(attemptDir));
        }
        // 네 세션 통합 묶음은 시나리오 3개를 두 엔진으로 돌려 느린 GitHub 컴퓨터에서 11~12분 걸린다 — 이 묶음만 제한을 3배로 준다.
        const suiteTimeoutMs = timeoutMs * (SLOW_SUITES.has(entry.path) ? 3 : 1);
        const result = await runSuite(spawn, process.execPath, entry.path, root, env, suiteTimeoutMs);
        history.push({ ...result, timeoutMs: suiteTimeoutMs, evidenceDir: path.relative(evidenceBase, attemptDir) });
        return { result, passed: !result.causes };
      };
      let { result, passed } = await attempt();
      // 느린 CI 컴퓨터의 타이밍 흔들림: 목록에 없는 검사가 실패하면 정해진 횟수만큼 다시 돌려 본다.
      while (!passed && !knownReason && history.length <= retries) {
        console.log(`Retrying browser suite: ${entry.path} (${history.length}/${retries})`);
        ({ result, passed } = await attempt());
      }
      const attempts = history.length;
      if (passed && attempts > 1) flaky.push({ path: entry.path, attempts });
      report.suites.push({ path: entry.path, findingIds: entry.findingIds, entry: config.entry, ...result,
        attempts, history, elapsedMs: Date.now() - startedAt, ...(knownReason ? { knownFailure: knownReason } : {}) });
      const outcome = { path: entry.path, findingIds: entry.findingIds, status: result.status, ...(result.timedOut ? { timedOut: true } : {}), causes: result.causes, location: result.location };
      if (passed) { if (knownReason) knownPassing.push(outcome); }
      else if (knownReason) knownFailures.push(outcome);
      else failures.push(outcome);
    }
  } catch (error) {
    report.error = { message: error.message, resources: error.resourceReceipt };
    throw error;
  } finally {
    try { if (transferServer) await stopServer(transferServer.child); }
    finally { await stopServer(server.child); }
    report.cleanup = true;
    report.summary = summary(report.suites);
    const totals = report.summary;
    console.log('검사 ' + totals.files + '개 · 실패 ' + totals.failed + '개 · 재검사 통과 ' + totals.passedAfterRetry
      + '개 · 세부 사례 생략 ' + totals.skippedCases + '개 · 시간 경고 ' + totals.timingWarnings + '건');
    for (const suite of report.suites) {
      if (suite.skipped) annotate("warning", suite.path + " 생략 " + suite.skipped + "건 · " + suite.skipReasons.join(", "));
    }
    if (evidenceBase) {
      fs.mkdirSync(evidenceBase, { recursive: true });
      fs.writeFileSync(path.join(evidenceBase, "entry-runtime.json"), JSON.stringify(report, null, 2) + "\n");
    }
    if (reportPath) {
      fs.mkdirSync(path.dirname(path.resolve(root, reportPath)), { recursive: true });
      fs.writeFileSync(path.resolve(root, reportPath), JSON.stringify(report, null, 2) + "\n");
    }
  }
  if (known.size) {
    console.log(`Browser suites: ${selected.length} run, ${failures.length} new failures, ${knownFailures.length} known failures, ${knownPassing.length} known now passing, ${flaky.length} passed on retry`);
    for (const outcome of knownPassing) annotate("warning", `${outcome.path} 통과 — 알려진 실패 목록에서 빼세요`);
  }
  for (const outcome of flaky) annotate("warning", `${outcome.path} 다시 돌려서 통과(${outcome.attempts}번째) — 흔들리는 검사`);
  for (const outcome of failures) annotate("error", (outcome.location || outcome.path) + " 새 실패 · " + outcome.causes.join(", "));
  if (failures.length) {
    console.error(`Mapped browser failures: ${JSON.stringify(failures)}`);
    process.exitCode = 1;
  }
}

if (require.main === module) run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

module.exports = { engineOptions, startServer, stopServer, run, parseShard, shardSuites, loadKnownFailures };
