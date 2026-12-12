const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { PassThrough } = require("node:stream");
const { EventEmitter } = require("node:events");
const test = require("node:test");
const helper = require("./helpers/four-session-entry.cjs");
const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "suite-manifest.json"), "utf8"));
const origin = "http://127.0.0.1:60000";

test("entry and independent module settings accept only local unambiguous values", () => {
  assert.deepEqual(helper.entryConfiguration({}), { entry: "/", moduleBase: undefined, moduleQuery: undefined });
  for (const entry of ["/"]) {
    assert.deepEqual(helper.entryConfiguration({ APP_ENTRY: entry, APP_MODULE_BASE: "/js/", APP_MODULE_QUERY: "?v=integrated" }),
      { entry, moduleBase: "/js/", moduleQuery: "?v=integrated" });
  }
  // 1.7.1: 옛 /preview/ 진입점은 지웠으므로 거절한다.
  for (const APP_ENTRY of ["", "/bad", "/preview", "/preview/", "//example.org/", "/?x=1", "/;exit 0"]) {
    assert.throws(() => helper.entryConfiguration({ APP_ENTRY }));
  }
  for (const APP_MODULE_BASE of ["js/", "//example.org/", "/js/../", "/js/?x=1", "/js\\"]) {
    assert.throws(() => helper.entryConfiguration({ APP_MODULE_BASE }));
  }
  for (const APP_MODULE_QUERY of ["v=1", "?v=1#other", "?v=1\n", "?v=1';exit 0"]) {
    assert.throws(() => helper.entryConfiguration({ APP_MODULE_QUERY }));
  }
});

test("the root entry can target canonical modules without deriving base from navigation", () => {
  for (const entry of ["/"]) {
    const config = helper.entryConfiguration({ APP_ENTRY: entry, APP_MODULE_BASE: "/js/", APP_MODULE_QUERY: "?v=state" });
    const mainUrl = helper.mainModuleUrl('<script type="module" src="/js/main.js?v=main"></script>', origin + entry);
    const runtime = helper.runtimeConfiguration(config, origin + entry, mainUrl, 'import { state } from "./state.js?v=state";');
    assert.equal(runtime.mainUrl, origin + "/js/main.js?v=main");
    assert.equal(runtime.stateUrl, origin + "/js/state.js?v=state");
    helper.assertLoadedRuntime(runtime, [runtime.mainUrl, runtime.stateUrl]);
  }
});

test("default root entry uses its observed runtime and refuses missing or mismatched identities", () => {
  const config = helper.entryConfiguration({});
  const main = origin + "/js/main.js?v=old";
  const source = 'import { state } from "./state.js?v=old";';
  const runtime = helper.runtimeConfiguration(config, origin + "/", main, source);
  assert.equal(runtime.moduleBase, "/js/");
  assert.equal(runtime.moduleQuery, "?v=old");
  for (const override of [{ moduleBase: "/other/" }, { moduleBase: "/nonexistent/" }, { moduleQuery: "?v=other" }]) {
    assert.throws(() => helper.runtimeConfiguration({ ...config, ...override }, origin + "/", main, source));
  }
  assert.throws(() => helper.runtimeConfiguration(config, origin + "/", main, ""));
  assert.throws(() => helper.mainModuleUrl("<html></html>", origin));
  assert.throws(() => helper.mainModuleUrl('<script src="https://example.org/main.js"></script>', origin));
  for (const resources of [
    [runtime.mainUrl], // A missing state is not proof.
    [runtime.mainUrl, origin + "/js/state.js?v=other"],
    [runtime.mainUrl, runtime.stateUrl, runtime.stateUrl + "-stale"],
    [runtime.mainUrl, runtime.stateUrl, origin + "/js/state.js?v=other"],
  ]) assert.throws(() => helper.assertLoadedRuntime(runtime, resources));
  helper.assertLoadedRuntime(runtime, [runtime.mainUrl, runtime.stateUrl, runtime.stateUrl]);
});

test("inventory keeps every real classified path and rejects duplicate missing or unclassified files", () => {
  helper.assertCompleteInventory(manifest, root);
  const mutation = mutate => {
    const copy = structuredClone(manifest);
    mutate(copy);
    assert.throws(() => helper.assertCompleteInventory(copy, root));
  };
  mutation(copy => copy.browser.push(copy.browser[0]));
  mutation(copy => copy.unit.push(copy.browser[0]));
  mutation(copy => copy.unit.push({ path: "tests/nonexistent-four-session.cjs" }));
  mutation(copy => copy.browser.shift());
  mutation(copy => { delete copy.unit; });
  mutation(copy => { delete copy.browser[0].findingIds; });
  mutation(copy => { delete copy.deferred[0].reason; });
  mutation(copy => { copy.unit[0].path = "../tests/escape.cjs"; });
  for (const count of [0, 1, manifest.browser.length - 1]) {
    mutation(copy => { copy.browser = copy.browser.slice(0, count); });
  }
  const reordered = structuredClone(manifest);
  for (const classification of ["unit", "browser", "deferred"]) reordered[classification].reverse();
  helper.assertCompleteInventory(reordered, root);
});

function runner({ env = {}, args = ["--only", "test-project-file-size-browser.cjs"], validationError, status = 0, startupError, hang, statuses } = {}) {
  const calls = [];
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.exitCode = null;
  child.signalCode = null;
  child.pid = 123456789; // Synthetic child; no OS signals.
  child.kill = signal => {
    calls.push({ kind: "kill", signal });
    child.signalCode = signal;
    queueMicrotask(() => child.emit("close", null, signal));
    return true;
  };
  const engine = name => ({ name: () => name, launch: async () => {
    calls.push({ kind: "browser", name });
    return { newPage: async () => ({ screenshot: async () => {} }), close: async () => { calls.push({ kind: "closedBrowser", name }); } };
  } });
  const fakeProcess = { env: { ...env, PLAYWRIGHT_MODULE: "owned-test-playwright" },
    argv: [process.execPath, "tests/run-browser-tests.cjs", ...args], execPath: process.execPath };
  const module = { exports: {} };
  const mockRequire = name => {
    if (name === "node:child_process") return {
      spawn: (command, args, options) => {
        if (args[0].startsWith("tests/")) {
          calls.push({ kind: "suite", command, args, env: options.env });
          const suite = Object.assign(new EventEmitter(), {
            stdout: new PassThrough(), stderr: new PassThrough(), exitCode: null, signalCode: null,
          });
          const finish = (code, signal) => {
            suite.stdout.end();
            suite.stderr.end();
            setImmediate(() => suite.emit("close", code, signal));
          };
          suite.kill = signal => finish(null, signal);
          if (!hang) {
            const code = statuses ? statuses.shift() : status;
            finish(code, code === null ? "SIGTERM" : null);
          }
          return suite;
        }
        calls.push({ kind: "server" });
        queueMicrotask(() => {
          if (startupError) child.emit("error", startupError);
          else {
            child.stdout.emit("data", "Local pre");
            child.stdout.emit("data", "view: " + origin + "/preview/\n");
          }
        });
        return child;
      },
    };
    if (name === "owned-test-playwright") return { chromium: engine("chromium"), webkit: engine("webkit") };
    if (name === "./helpers/four-session-entry.cjs") return { ...helper, inspectEntry: async (page, origin, config) => {
      if (validationError) throw validationError;
      return { ...config, entryUrl: origin + config.entry, moduleBase: config.moduleBase || "/js/",
        moduleQuery: config.moduleQuery || "?v=old", mainUrl: origin + "/js/main.js?v=old",
        stateUrl: origin + "/js/state.js?v=old" };
    } };
    return require(name);
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "run-browser-tests.cjs"), "utf8"), {
    require: mockRequire, module, __dirname, process: fakeProcess, console: { log() {}, error() {} }, setTimeout, clearTimeout,
  });
  return { run: module.exports.run, calls, process: fakeProcess };
}

test("runner overrides inherited exam origin with its owned combined server", async () => {
  const instance = runner({ env: { EXAM_URL: "http://127.0.0.1:65177/" } });
  await instance.run();
  const suite = instance.calls.find(call => call.kind === "suite");
  assert.equal(suite.env.EXAM_URL, origin + "/");
  assert.equal(suite.env.EXAM_URL, suite.env.RELEASE_URL);
});

test("runner rejects invalid entries and selectors before server or browser launch", async () => {
  for (const options of [{ args: ["--mode", "typo"] }, { args: ["--mode", "performance", "--only", "test-project-file-size-browser.cjs"] }, { env: { BROWSER_ENGINE: "unknown" } }, { env: { APP_ENTRY: "/bad" } }, { args: ["--only"] }, { args: ["--only", "nonexistent.cjs"] }]) {
    const instance = runner(options);
    await assert.rejects(instance.run());
    assert.equal(instance.calls.length, 0);
  }
  const listing = runner({ args: ["--list"] });
  await listing.run();
  assert.equal(listing.calls.length, 0);
});

test("runner forwards independent routing and completes owned cleanup before returning", async () => {
  for (const env of [{}, { APP_ENTRY: "/", APP_MODULE_BASE: "/js/", APP_MODULE_QUERY: "?v=state" }]) {
    const instance = runner({ env });
    await instance.run();
    const suites = instance.calls.filter(call => call.kind === "suite");
    assert.equal(suites.length, 1);
    assert.equal(suites[0].env.PREVIEW_URL, origin + (env.APP_ENTRY || "/"));
    assert.equal(suites[0].env.RELEASE_URL, origin + "/");
    assert.equal(suites[0].env.APP_MODULE_BASE, env.APP_MODULE_BASE || "/js/");
    assert.equal(suites[0].env.APP_MODULE_QUERY, env.APP_MODULE_QUERY || "?v=old");
    assert.equal(instance.calls.filter(call => call.kind === "closedBrowser").length, 2);
    assert.equal(instance.calls.at(-1).kind, "kill");
  }
});

test("runtime failure and startup failure clean the owned server without suite success", async () => {
  for (const options of [{ validationError: new Error("mismatch") }, { startupError: new Error("startup rejected") }]) {
    const instance = runner(options);
    await assert.rejects(instance.run());
    assert.equal(instance.calls.filter(call => call.kind === "suite").length, 0);
    assert.equal(instance.calls.filter(call => call.kind === "kill").length, 1);
    if (options.validationError) assert.equal(instance.calls.filter(call => call.kind === "closedBrowser").length, 1);
  }
});

test("nonzero and signaled suites cannot become success even when they print success", async () => {
  for (const status of [1, null]) {
    const instance = runner({ status });
    await instance.run();
    assert.equal(instance.process.exitCode, 1);
    assert.equal(instance.calls.at(-1).kind, "kill");
  }
});

function knownList(suites) {
  const file = path.join(fs.mkdtempSync(path.join(require("node:os").tmpdir(), "5e-known-")), "known.json");
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, suites }));
  return file;
}
const sampleSuite = "tests/test-project-file-size-browser.cjs";

test("listed known failures do not fail the run, unlisted failures still do", async () => {
  const listed = runner({ status: 1, args: ["--only", "test-project-file-size-browser.cjs", "--known-failures", knownList([{ path: sampleSuite, reason: "기준 실패", until: "2999-12-31" }])] });
  await listed.run();
  assert.notEqual(listed.process.exitCode, 1);
  const unlisted = runner({ status: 1, args: ["--only", "test-project-file-size-browser.cjs", "--known-failures", knownList([])] });
  await unlisted.run();
  assert.equal(unlisted.process.exitCode, 1);
});

test("a timed-out suite counts as a failure instead of crashing the runner", async () => {
  const base = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "5e-timeout-"));
  const instance = runner({ hang: true, env: { EVIDENCE_DIR: base, BROWSER_SUITE_TIMEOUT_MS: "10" } });
  await instance.run();
  const report = JSON.parse(fs.readFileSync(path.join(base, "entry-runtime.json")));
  assert.equal(report.summary.failed, 1);
  assert.equal(report.suites[0].timedOut, true);
  assert.deepEqual(report.suites[0].causes, ["파일 실행 시간 초과"]);
  assert.equal(instance.process.exitCode, 1);
  assert.equal(instance.calls.at(-1).kind, "kill");
});

test("invalid known-failure lists are rejected before server or browser launch", async () => {
  for (const suites of [[{ path: "tests/nope-browser.cjs", reason: "x", until: "2999-12-31" }], [{ path: sampleSuite, reason: "", until: "2999-12-31" }],
    [{ path: sampleSuite, reason: "a", until: "2999-12-31" }, { path: sampleSuite, reason: "b", until: "2999-12-31" }]]) {
    const instance = runner({ args: ["--only", "test-project-file-size-browser.cjs", "--known-failures", knownList(suites)] });
    await assert.rejects(instance.run());
    assert.equal(instance.calls.length, 0);
  }
});

test("a failing suite that passes on retry is not a new failure, but repeated failure still is", async () => {
  const flaky = runner({ statuses: [1, 0], env: { BROWSER_SUITE_RETRIES: "1" } });
  await flaky.run();
  assert.notEqual(flaky.process.exitCode, 1);
  assert.equal(flaky.calls.filter(call => call.kind === "suite").length, 2);
  const broken = runner({ statuses: [1, 1], env: { BROWSER_SUITE_RETRIES: "1" } });
  await broken.run();
  assert.equal(broken.process.exitCode, 1);
  const noRetry = runner({ statuses: [1, 0] });
  await noRetry.run();
  assert.equal(noRetry.process.exitCode, 1);
  assert.equal(noRetry.calls.filter(call => call.kind === "suite").length, 1);
});

test("재검사는 이전 결과 파일을 보존하고 매번 독립된 경로와 종료 상태를 남긴다", async () => {
  const base = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "5e-retry-"));
  const instance = runner({ statuses: [1, 1, 0], env: {
    EVIDENCE_DIR: base, TASK2_EVIDENCE: path.join(base, "task2"), TASK8_EVIDENCE: path.join(base, "task8"),
    BROWSER_SUITE_RETRIES: "2",
  } });
  await instance.run();
  const calls = instance.calls.filter(call => call.kind === "suite");
  assert.equal(calls.length, 3);
  for (const key of ["EVIDENCE_DIR", "TASK2_EVIDENCE", "TASK8_EVIDENCE"]) {
    for (const [i, call] of calls.entries()) {
      const dir = call.env[key];
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "contract-report.json"), String(i), { flag: "wx" });
    }
  }
  const report = JSON.parse(fs.readFileSync(path.join(base, "entry-runtime.json")));
  assert.equal(report.summary.passedAfterRetry, 1);
  assert.equal(report.summary.failed, 0);
  const [suite] = report.suites;
  assert.deepEqual(suite.history[0].causes, ["검사 실패"]);
  assert.equal(suite.causes, undefined);
  assert.equal(suite.attempts, 3);
  assert.deepEqual(suite.history.map(row => row.status), [1, 1, 0]);
  for (const [i, row] of suite.history.entries()) {
    const dir = path.join(base, row.evidenceDir);
    assert.equal(dir, calls[i].env.EVIDENCE_DIR);
    assert.equal(fs.readFileSync(path.join(dir, "contract-report.json"), "utf8"), String(i));
  }
  assert.notEqual(instance.process.exitCode, 1);
});

test("검사 모드는 명시적으로 선택하고 기본 실행으로 시간 기준을 복구한다", async () => {
  for (const mode of ["all", "functional", "performance"]) {
    const args = ["--only", "test-ai-workbench-polish-browser.cjs"];
    if (mode !== "all") args.push("--mode", mode);
    const instance = runner({ args, env: { FIVE_E_TEST_MODE: "functional" } });
    await instance.run();
    assert.equal(instance.calls.find(call => call.kind === "suite").env.FIVE_E_TEST_MODE, mode);
  }
});
