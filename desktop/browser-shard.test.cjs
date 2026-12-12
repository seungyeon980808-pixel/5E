// 브라우저 검사 나눠 돌리기(11-29): 모든 묶음이 정확히 한 몫에 들어가고, 몫끼리 시간이 고르게 나뉜다.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { parseShard, shardSuites } = require('../tests/run-browser-tests.cjs');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'suite-manifest.json'), 'utf8'));
const seconds = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'browser-suite-timings.json'), 'utf8')).seconds;

test('웹킷을 지정했는데 이전 그림 검사가 크롬으로 통과하지 않도록 한다', () => {
  const {engineOptions} = require('../tests/run-browser-tests.cjs');
  assert.deepEqual(engineOptions({BROWSER_ENGINE:'webkit'}),{TASK2_ENGINE:'webkit'});
  assert.deepEqual(engineOptions({}),{});
  assert.throws(()=>engineOptions({BROWSER_ENGINE:'webkit',TASK2_ENGINE:'chromium'}), /서로 다릅니다/);
  assert.throws(()=>engineOptions({TASK2_ENGINE:'오타'}), /chromium/);
});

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
  assert.deepEqual([...seen.keys()].sort(), manifest.browser.map(entry=>entry.path).sort());
});

test('몫끼리 걸리는 시간이 고르다(가장 긴 몫이 평균의 1.25배 이하) — 같은 입력이면 같은 몫', () => {
  const { load } = shardSuites(manifest.browser, { index: 1, total: 5 }, seconds, 780);
  const average = load.reduce((a, b) => a + b, 0) / load.length;
  assert.ok(Math.max(...load) <= average * 1.25, `몫 시간(분): ${load.map(s => Math.round(s / 60)).join('/')}`);
  const cases = ['A','B','C','D'].map(path=>({path}));
  const timings = {A:4,B:4,C:2,D:2};
  const actual = shardSuites(cases, {index:1,total:2}, timings);
  assert.deepEqual(actual.suites.map(e=>e.path), ['A','C']);
  assert.deepEqual(actual.load, [6,6]);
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
  assert.ok(loadKnownFailures('tests/known-failures.json', manifest).size <= 3);
  assert.throws(() => loadKnownFailures(list([{ path: suite, reason: 'x' }]), manifest, '2026-11-29'), /until/);
  assert.throws(() => loadKnownFailures(list([{ path: suite, reason: 'x', until: '2026-11-28' }]), manifest, '2026-11-29'), /deadline/);
  assert.equal(loadKnownFailures(list([{ path: suite, reason: 'x', until: '2026-12-05' }]), manifest, '2026-11-29').size, 1);
});

test('검사 실행기는 자동 검사에 지정된 Node를 허용하고 지원 범위를 벗어나면 시작 전에 알린다', () => {
  const { assertTestRuntime } = require('../tests/helpers/test-runtime.cjs');
  const pinned = fs.readFileSync(path.join(root, '.nvmrc'), 'utf8').trim();
  const workflow = require('js-yaml').load(fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8'));
  const setup = workflow.jobs.browser.steps.find(step => step.uses?.startsWith('actions/setup-node@'));
  assert.equal(setup.with['node-version'], pinned);
  assert.doesNotThrow(() => assertTestRuntime(pinned));
  assert.doesNotThrow(() => assertTestRuntime('24.21.1'));
  for (const version of ['23.22.0', '24.18.0', '24.20.99', '25.0.0']) {
    assert.throws(() => assertTestRuntime(version), error => error.message.includes(version) && error.message.includes(pinned));
  }
});

test('기출 그림을 지정하면 파일이 없거나 원본과 다를 때 검사를 통과시키지 않는다', async t => {
  const { prepareExamImages } = require('../tests/helpers/exam-library-images.cjs');
  const env = { FIVE_E_EXAM_IMAGE_DIR: path.join(root, 'tests', 'fixtures') };
  const suite = 'tests/test-exampool-office-browser.cjs';
  const read = t.mock.method(fs, 'readFileSync', () => { throw new Error('기출 그림 없음'); });
  await assert.rejects(prepareExamImages(suite, root, env), /기출 그림 없음/);
  read.mock.mockImplementation(() => Buffer.from('다른 파일'));
  await assert.rejects(prepareExamImages(suite, root, env), /검사 기준과 다른 기출 그림/);
  await prepareExamImages('tests/test-app-switch-browser.cjs', root, env);
  assert.equal(read.mock.callCount(), 2);
});

const { selectSuites, observeOutput, summary } = require('../tests/helpers/browser-results.cjs');

test('기능 검사는 전체를 유지하고 성능 검사는 시간 기준과 연산량 검사를 빠짐없이 모은다', () => {
  for (const mode of ['all', 'functional']) assert.deepEqual(selectSuites(manifest.browser, mode), manifest.browser);
  const expected = manifest.browser.filter(entry => entry.path.endsWith('-perf-browser.cjs')
    || /\btimingCheck\s*\(/.test(fs.readFileSync(path.join(root, entry.path), 'utf8')));
  assert.ok(expected.length > 0);
  assert.deepEqual(selectSuites(manifest.browser, 'performance'), expected);
  assert.throws(() => selectSuites(manifest.browser, 'wrong'), /--mode/);
});

test('검사 출력에서 실패 종류와 상대 위치만 뽑고 생략 집계와 개별 표시를 중복 계산하지 않는다', () => {
  const observer = observeOutput();
  observer.line('AssertionError [ERR_ASSERTION]: 비공개 자료');
  observer.line('   at check (/private/data/tests/test-example-browser.cjs:32:8)');
  observer.line('﹣ 사례 하나 (보존된 루나 응답 자료 없음)');
  observer.line('﹣ 사례 둘 (보존된 루나 응답 자료 없음)');
  observer.line('ℹ skipped 2');
  observer.line('::warning::[5E_TIMING] 시간 기준 초과');
  const failed = observer.finish({ status: 1 });
  assert.deepEqual(failed.causes, ['기댓값 불일치']);
  assert.equal(failed.location, 'tests/test-example-browser.cjs:32:8');
  assert.doesNotMatch(JSON.stringify(failed), /private|비공개/);
  assert.deepEqual(failed.skipReasons, ['보존된 루나 응답 없음']);
  assert.deepEqual(summary([{ ...failed, status: 1 }]), {
    files: 1, failed: 1, passedAfterRetry: 0, withSkips: 1, skippedCases: 2, timingWarnings: 1,
  });
});

test('종료 코드가 0이어도 실행한 사례가 없거나 실패를 보고한 검사 파일은 통과하지 않는다', () => {
  const run = (lines, status = 0, signal = null) => {
    const o = observeOutput();
    lines.forEach(o.line);
    return o.finish({status,signal});
  };
  for (const report of [
    ['ℹ tests 0','ℹ pass 0'], ['# tests 2','# pass 0','# skipped 2'],
    ['ℹ tests 1','ℹ pass 0','ℹ todo 1'], ['건너뜀: 기출 그림 없음 (가상.png)']
  ]) assert.deepEqual(run(report).causes, ['실행한 검사 없음']);
  assert.deepEqual(run(['# tests 2','# pass 1','# fail 1']).causes, ['검사 결과 실패']);
  assert.deepEqual(run(['ℹ tests 1','ℹ cancelled 1']).causes, ['검사 결과 실패']);
  const lines = ['TimeoutError: Timeout 1000ms exceeded','ok 1 - 선택 검사 # SKIP','# tests 2','# pass 1','# skipped 1'];
  assert.equal(run(lines).causes, undefined);
  assert.equal(run(lines).skipped, 1);
  assert.deepEqual(run(lines,1).causes, ['대기 시간 초과']);
  assert.deepEqual(run(lines,null,'SIGTERM').causes, ['프로세스 중단','대기 시간 초과']);
  assert.equal(run(['# tests 0','# pass 0','# tests 1','# pass 1']).causes, undefined);
  assert.equal(run([]).causes, undefined, '노드 검사기 없이 검증하는 독립 스크립트도 있다');
});

test('자동 저장과 시간 기준 실패를 분류하고 별도 생략과 검사기 요약을 합친다', () => {
  const o = observeOutput();
  o.line('Error: 자동 저장에 B2가 쓰이지 않았습니다.');
  o.line('SKIP alt glyph keys (크롬만 — CDP 키)');
  o.line('ℹ skipped 1');
  const row = o.finish({ status: 1 });
  assert.deepEqual(row.causes, ['자동 저장 확인 실패']);
  assert.equal(row.skipped, 2);
  assert.deepEqual(row.skipReasons, ['크롬 전용 검사', '검사 자체 제외 조건']);
  const timing = observeOutput();
  timing.line('[5E_TIME_LIMIT] 시간 기준 위반');
  assert.deepEqual(timing.finish({ status: 1 }).causes, ['성능 기준 초과']);
});

test('비동기 조건은 응답이 참일 때까지 기다리고 멈춘 응답과 예외는 통과시키지 않는다', async () => {
  const { waitForCondition } = require('../tests/helpers/wait-for-condition.cjs');
  const page = { evaluate: (fn, arg) => fn(arg) };
  let calls = 0;
  await waitForCondition(page, async n => ++calls === n, 2);
  assert.equal(calls, 2);
  await assert.rejects(waitForCondition(page, async () => false, null, {timeout:25}), {name:'TimeoutError'});
  await assert.rejects(waitForCondition(page, () => new Promise(() => {}), null, {timeout:25}), {name:'TimeoutError'});
  await assert.rejects(waitForCondition(page, async () => { throw Error('저장 실패'); }), /저장 실패/);
});
