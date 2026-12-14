// 1.7.3(정한 것 4): 창 닫기 확인은 앱 안 확인 창으로, 화면이 멈췄을 때만 맥 기본 창으로 묻는다.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.join(__dirname, "..");
const main = fs.readFileSync(path.join(__dirname, "main.cjs"), "utf8");

test("저장 안 한 편집 알림판은 등록한 검사 중 하나라도 참이면 참이고, 풀면 빠진다", async () => {
  const { registerUnsavedCheck, hasUnsavedWork } = await import(pathToFileURL(path.join(root, "js", "unsaved-work.js")).href);
  assert.equal(hasUnsavedWork(), false);
  let dirty = false;
  const off = registerUnsavedCheck(() => dirty);
  registerUnsavedCheck(() => { throw new Error("검사 실패는 무시"); });
  assert.equal(hasUnsavedWork(), false);
  dirty = true;
  assert.equal(hasUnsavedWork(), true);
  off();
  assert.equal(hasUnsavedWork(), false);
});

test("주 창과 시험지 창은 닫을 때 앱 안 확인 창을 먼저 묻는다", () => {
  assert.match(main, /function guardWindowClose\(target, nativeOptions\)/);
  assert.match(main, /window\.fiveEHasUnsaved/);
  assert.match(main, /window\.fiveEAskClose\(\)/);
  assert.match(main, /guardWindowClose\(win, mainLeave\)/);
  assert.match(main, /guardWindowClose\(window, examLeave\)/);
  // 앱 안 창에서 닫기를 골랐으면 맥 기본 창을 다시 띄우지 않는다.
  assert.match(main, /mainClose\.approved \|\| confirmLeave\(win, mainLeave\)/);
  assert.match(main, /examClose\.approved \|\| confirmLeave\(window, examLeave\)/);
});

// 12-02 F167(정한 것): 그림 미저장은 닫을 때 묻지 않는다(자동 저장·이어서 하기를 믿음). 대신 닫기 직전에 자동 저장을 바로 쓴다.
test("창을 닫기 전에 화면의 자동 저장을 먼저 비우고, 끊긴 그림 닫기 확인 연결은 남아 있지 않다", () => {
  assert.match(main, /window\.fiveEFlushAutosave/);
  assert.ok(main.indexOf("window.fiveEFlushAutosave") < main.indexOf("window.fiveEHasUnsaved()"), "자동 저장을 비운 뒤 미저장 편집을 묻는다");
  const projectIo = fs.readFileSync(path.join(root, "js", "project-io.js"), "utf8");
  const appMain = fs.readFileSync(path.join(root, "js", "main.js"), "utf8");
  assert.doesNotMatch(projectIo, /initDesktopProjectCloseGuard|projectClose|showProjectCloseDialog/);
  assert.doesNotMatch(appMain, /initDesktopProjectCloseGuard/);
  assert.equal(fs.existsSync(path.join(root, "js", "project-close-dialog.js")), false);
  assert.match(fs.readFileSync(path.join(root, "js", "autosave.js"), "utf8"), /window\.fiveEFlushAutosave = /);
});

test("종료를 취소할 수 있으므로 서버는 before-quit이 아니라 will-quit에서 멈춘다", () => {
  assert.doesNotMatch(main, /app\.on\("before-quit", stopServer\)/);
  assert.match(main, /app\.on\("will-quit", stopServer\)/);
});

test("화면은 닫기 확인을 벽돌색·「계속 편집」 가선택으로 띄운다", () => {
  const guard = fs.readFileSync(path.join(root, "js", "close-guard.js"), "utf8");
  assert.match(guard, /tone: 'danger'/);
  assert.match(guard, /preselect: 'stay'/);
  assert.match(fs.readFileSync(path.join(root, "js", "main.js"), "utf8"), /import "\.\/close-guard\.js/);
});

test("종료 저장 실패·응답 지연·예외는 미저장 작업이 없다는 판정을 막는다", async () => {
  const vm = require("node:vm");
  const probe = main.match(/const probe = contents\.executeJavaScript\(`([\s\S]*?)`, true\)/)[1];
  const run = flush => vm.runInNewContext(probe, {
    window: {fiveEFlushAutosave: flush, fiveEHasUnsaved: () => false},
    setTimeout: callback => setImmediate(callback),
  });
  assert.equal(await run(async () => true), false);
  assert.equal(await run(async () => false), null);
  assert.equal(await run(() => new Promise(() => {})), null);
  await assert.rejects(run(async () => { throw Error('storage'); }), /storage/);
});
