"use strict";
// 7차: 통합 라이브러리 미리보기 생명주기 회귀 검사 — 동시 실행·늦은 응답·닫기/다시 열기·리스너 누적.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.join(__dirname, "..");
const load = () => import(pathToFileURL(path.join(root, "js/unified-library-preview.js")).href);
const fakeTimers = () => {
  let nextId = 1; const pending = new Map();
  return {
    setTimer: (fn) => { const id = nextId++; pending.set(id, fn); return id; },
    clearTimer: (id) => { pending.delete(id); },
    fire: () => { for (const [id, fn] of [...pending]) { pending.delete(id); fn(); } },
    get count() { return pending.size; },
  };
};

test("동시에 시작해도 마지막 요청만 현재다", async () => {
  const { createPreviewLifecycle } = await load();
  const life = createPreviewLifecycle();
  const a = life.begin(), b = life.begin(), c = life.begin();
  assert.equal(a.isCurrent(), false);
  assert.equal(b.isCurrent(), false);
  assert.equal(c.isCurrent(), true);
  assert.equal(life.pending, 3);
  a.done(); a.done(); b.done(); c.done();
  assert.equal(life.pending, 0, "done은 여러 번 불려도 한 번만 센다");
});

test("늦은 응답은 폐기된다: 느린 앞 요청이 빠른 뒤 요청 화면을 덮지 못한다", async () => {
  const { createPreviewLifecycle } = await load();
  const life = createPreviewLifecycle();
  const painted = [];
  const run = async (name, ms) => {
    const t = life.begin();
    await new Promise((r) => setTimeout(r, ms));
    if (t.isCurrent()) painted.push(name);
    t.done();
  };
  await Promise.all([run("느린", 25), run("빠른", 2)]);
  assert.deepEqual(painted, ["빠른"]);
});

test("로딩 표시는 늦을 때만 뜨고, 낡은 요청의 타이머는 아무것도 하지 않는다", async () => {
  const { createPreviewLifecycle } = await load();
  const timers = fakeTimers();
  const life = createPreviewLifecycle({ setTimer: timers.setTimer, clearTimer: timers.clearTimer });
  let mounted = 0;
  const first = life.begin();
  life.scheduleLoading(first, () => { mounted += 1; });
  const second = life.begin(); // 앞 타이머는 begin에서 지워진다
  assert.equal(timers.count, 0);
  life.scheduleLoading(second, () => { mounted += 10; });
  timers.fire();
  assert.equal(mounted, 10);
  // 타이머가 이미 발사 대기 중일 때 invalidate되면 mount하지 않는다
  const third = life.begin();
  life.scheduleLoading(third, () => { mounted += 100; });
  life.invalidate();
  timers.fire();
  assert.equal(mounted, 10);
});

test("로딩 표시는 하나만 살아 있고 교체·정리 때 dispose된다", async () => {
  const { createPreviewLifecycle } = await load();
  const life = createPreviewLifecycle();
  const disposed = [];
  const make = (name) => ({ name, dispose: () => disposed.push(name), complete: () => disposed.push(`${name}:complete`) });
  life.setLoading(make("a"));
  life.setLoading(make("b"));
  assert.deepEqual(disposed, ["a"]);
  life.begin(); // 새 요청은 앞 로딩을 정리
  assert.deepEqual(disposed, ["a", "b"]);
  life.setLoading(make("c"));
  life.takeLoading().complete();
  life.clearLoading();
  assert.deepEqual(disposed, ["a", "b", "c:complete"], "complete된 로딩은 다시 dispose되지 않는다");
});

test("닫을 때 진행 중이던 요청은 끊김으로 기록되어 다시 열 때 한 번만 알려 준다", async () => {
  const { createPreviewLifecycle } = await load();
  const life = createPreviewLifecycle();
  const t = life.begin();
  life.invalidate({ markInterrupted: true }); // 닫기
  assert.equal(t.isCurrent(), false);
  t.done();
  assert.equal(life.consumeInterrupted(), true);
  assert.equal(life.consumeInterrupted(), false);
  // 진행 중인 요청이 없었다면 끊김이 아니다
  life.invalidate({ markInterrupted: true });
  assert.equal(life.consumeInterrupted(), false);
  // 다시 그리면 끊김 표시는 사라진다
  const u = life.begin();
  life.invalidate({ markInterrupted: true });
  const v = life.begin();
  assert.equal(life.consumeInterrupted(), false);
  u.done(); v.done();
});

test("재료 캐시: 같은 열쇠는 한 번만 만들고, 실패는 빼고, 24개를 넘으면 오래된 것부터 버린다", async () => {
  const { createPreviewCache } = await load();
  const cache = createPreviewCache(3);
  let made = 0;
  const [x, y] = [cache.get("k", () => { made += 1; return "v"; }), cache.get("k", () => { made += 1; return "w"; })];
  assert.equal(x, y);
  assert.equal(await x, "v");
  assert.equal(made, 1);
  await assert.rejects(cache.get("bad", () => Promise.reject(new Error("fail"))));
  await new Promise((r) => setImmediate(r));
  assert.equal(cache.has("bad"), false, "실패한 약속은 다시 시도할 수 있게 빠진다");
  cache.get("a", () => 1); cache.get("b", () => 2); cache.get("c", () => 3);
  assert.equal(cache.size, 3);
  assert.equal(cache.has("k"), false, "가장 오래된 것부터 밀려난다");
  cache.clear();
  assert.equal(cache.size, 0);
  assert.equal(createPreviewCache().get.length, 2);
});

test("오류 글은 한국어, 다시 시도할 오류만 재시도 대상", async () => {
  const { previewErrorText, isRetryablePreviewError, aspectNumber } = await load();
  assert.match(previewErrorText(new Error("Failed to fetch"), true), /인터넷/);
  assert.match(previewErrorText(new Error("boom"), false), /인터넷/);
  assert.equal(previewErrorText(new Error("원본이 없습니다"), true), "원본이 없습니다");
  assert.match(previewErrorText(new Error("boom"), true), /미리보기를 열지 못했습니다/);
  assert.equal(isRetryablePreviewError(new Error("catalog changed while opening")), true);
  assert.equal(isRetryablePreviewError("superseded"), true);
  assert.equal(isRetryablePreviewError(new Error("other")), false);
  assert.equal(aspectNumber("3 / 4"), 0.75);
  assert.equal(aspectNumber("0/0"), null);
});

test("renderPreview는 생명주기 모듈을 거치고 낡은 응답·리스너 누적 길이 새로 생기지 않았다", () => {
  const ui = fs.readFileSync(path.join(root, "js/unified-library-ui.js"), "utf8");
  assert.match(ui, /from "\.\/unified-library-preview\.js/);
  assert.doesNotMatch(ui, /previewEpoch|previewLoadingTimer/, "옛 번호·타이머 변수가 남지 않는다");
  assert.match(ui, /async function renderPreview\(retry = 0\) \{\s*const ticket = previewLife\.begin\(\);\s*try \{ await renderPreviewFor\(ticket, retry\); \} finally \{ ticket\.done\(\); \}/);
  // provider() 대기 뒤 낡은 요청이면 재료 만들기를 시작하지 않는다
  assert.match(ui, /await provider\(\);\s*if \(!ticket\.isCurrent\(\)\) return;/);
  // 닫기는 끊김을 기록하고, 다시 열기는 한 번 더 그린다
  assert.match(ui, /previewLife\.invalidate\(\{ markInterrupted: true \}\)/);
  assert.match(ui, /previewLife\.consumeInterrupted\(\)\) void renderPreview\(\)/);
  // renderPreview 본문은 전역 리스너를 달지 않는다(다시 그릴 때마다 쌓이는 길 방지). 단추·층 안쪽 리스너만 허용.
  const start = ui.indexOf("async function renderPreviewFor(");
  const end = ui.indexOf("async function refreshDesktopSources(");
  const body = ui.slice(start, end);
  assert.ok(start > 0 && end > start);
  assert.doesNotMatch(body, /(?:window|document|stage|overlay)\.addEventListener/);
  // 오류 화면의 다시 시도 단추는 매번 새 요소에 한 번만 단다
  const errorFn = ui.slice(ui.indexOf("function showPreviewError("), ui.indexOf("// 보여 줄 표시 범위"));
  assert.equal((errorFn.match(/addEventListener/g) || []).length, 1);
  assert.match(errorFn, /stage\.replaceChildren\(message\)/);
});
