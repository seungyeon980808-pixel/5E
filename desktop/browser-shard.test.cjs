// 브라우저 검사 나눠 돌리기(11-29): 모든 묶음이 정확히 한 몫에 들어가고, 몫끼리 시간이 고르게 나뉜다.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { parseShard, shardSuites } = require('../tests/run-browser-tests.cjs');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'suite-manifest.json'), 'utf8'));
const seconds = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'browser-suite-timings.json'), 'utf8')).seconds;

test('--shard 값은 2/5 꼴만 받는다', () => {
  assert.deepEqual(parseShard('2/5'), { index: 2, total: 5 });
  assert.equal(parseShard(null), null);
  for (const bad of ['0/5', '6/5', '5', 'a/b', '1/0', '1/21']) assert.throws(() => parseShard(bad), /--shard/);
});

test('다섯 몫이 모든 브라우저 묶음을 빠짐없이, 겹치지 않게 나눈다', () => {
  const seen = new Map();
  for (let index = 1; index <= 5; index++) {
    for (const entry of shardSuites(manifest.browser, { index, total: 5 }, seconds, 780).suites) {
      assert.equal(seen.has(entry.path), false, `${entry.path} 두 몫에 들어감`);
      seen.set(entry.path, index);
    }
  }
  assert.equal(seen.size, manifest.browser.length);
});

test('몫끼리 걸리는 시간이 고르다(가장 긴 몫이 평균의 1.25배 이하) — 같은 입력이면 같은 몫', () => {
  const { load } = shardSuites(manifest.browser, { index: 1, total: 5 }, seconds, 780);
  const average = load.reduce((a, b) => a + b, 0) / load.length;
  assert.ok(Math.max(...load) <= average * 1.25, `몫 시간(분): ${load.map(s => Math.round(s / 60)).join('/')}`);
  assert.deepEqual(shardSuites(manifest.browser, { index: 3, total: 5 }, seconds).suites, shardSuites(manifest.browser, { index: 3, total: 5 }, seconds).suites);
});

test('시간표에 없는 묶음도 어느 한 몫에는 들어간다', () => {
  const extra = [{ path: 'tests/new-browser.cjs' }];
  const owners = [1, 2, 3].filter(index => shardSuites(extra, { index, total: 3 }, {}).suites.length);
  assert.equal(owners.length, 1);
});

test('test.yml: 다섯 몫을 동시에 돌리고, 필수 검사 이름 「Test」는 모으기 단계가 지킨다', () => {
  const YAML = require('js-yaml');
  const workflow = YAML.load(fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8'));
  assert.deepEqual(workflow.jobs.browser.strategy.matrix.shard, [1, 2, 3, 4, 5]);
  assert.equal(workflow.jobs.browser.strategy['fail-fast'], false, '한 몫이 실패해도 나머지 결과를 끝까지 본다');
  assert.ok(workflow.jobs.browser.steps.some(step => /--shard \$\{\{ matrix\.shard \}\}\/5/.test(step.run || '')));
  assert.equal(workflow.jobs.test.name, 'Test');
  assert.equal(workflow.jobs.test.needs, 'browser');
  assert.equal(workflow.jobs.test.if, 'always()', '몫이 실패·취소돼도 Test가 실패로 끝나야 한다(건너뜀이면 보호 규칙이 막지 못함)');
  assert.match(workflow.jobs.test.steps[0].run, /needs\.browser\.result \}\}" = "success"/);
  assert.equal(Object.values(workflow.jobs).filter(job => job.name === 'Test').length, 1);
});

test('봐주기 명단: 이유와 고칠 기한(until)이 있어야 하고, 기한이 지나면 멈춘다 — 지금 명단은 세 개 이하', () => {
  const { loadKnownFailures } = require('../tests/run-browser-tests.cjs');
  const suite = manifest.browser[0].path;
  const list = suites => ({ schemaVersion: 1, suites });
  // 12-09: 1.7.3 출시 때 통째 변환 검사 하나만 기한(12-16)을 걸고 올렸다 — 명단은 늘 이유·기한이 있는 것만.
  assert.ok(loadKnownFailures('tests/known-failures.json', manifest).size <= 3);
  assert.throws(() => loadKnownFailures(list([{ path: suite, reason: 'x' }]), manifest, '2026-11-29'), /until/);
  assert.throws(() => loadKnownFailures(list([{ path: suite, reason: 'x', until: '2026-11-28' }]), manifest, '2026-11-29'), /deadline/);
  assert.equal(loadKnownFailures(list([{ path: suite, reason: 'x', until: '2026-12-05' }]), manifest, '2026-11-29').size, 1);
});
