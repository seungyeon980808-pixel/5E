// 실행 중 출력은 그대로 전달한다. 결과 파일에는 원문 대신 분류와 검사 위치만 남긴다.
const { createInterface } = require('node:readline');
const { stripVTControlCharacters } = require('node:util');

function selectSuites(entries, mode) {
  if (mode === 'performance') return entries.filter(entry => entry.performance === true);
  if (mode === 'functional' || mode === 'all') return entries;
  throw new Error('--mode 값은 all, functional, performance 중 하나여야 합니다.');
}

function observeOutput() {
  const signals = new Set(), skipReasons = new Set();
  let location, skipCount = 0, listedSkips = 0, manualSkips = 0, timingWarnings = 0;
  let tests = 0, passed = 0, failures = 0, hasSummary = false, missingImages = false;
  function line(raw) {
    const text = stripVTControlCharacters(raw).trim();
    const testSkip = /^(?:﹣ |ok \d+ .*# SKIP)/i.test(text);
    if (testSkip || /^(?:건너뜀:|SKIP )|확인은 건너뜀$/.test(text)) {
      if (testSkip) listedSkips++;
      else manualSkips++;
      // 외부 입력이나 개인 경로가 든 임의의 생략 메시지는 복사하지 않는다.
      const reason = text.includes('루나 응답') ? '보존된 루나 응답 없음'
        : text.includes('기출 그림 없음') ? '기출 그림 없음'
        : text.includes('크롬만') ? '크롬 전용 검사'
        : /blocked-review|invalid-contract/.test(text) ? '검증을 통과하지 않은 입력'
        : '검사 자체 제외 조건';
      skipReasons.add(reason);
    }
    // 노드 검사기의 집계만 읽는다. 예외를 재현한 로그 한 줄은 실패 근거가 아니다.
    const metric = text.match(/^(?:ℹ|#) (tests|pass|fail|cancelled) (\d+)$/);
    if (metric) {
      const n = Number(metric[2]);
      if (metric[1] === 'tests') { hasSummary = true; tests += n; }
      else if (metric[1] === 'pass') passed += n;
      else failures += n;
    }
    if (text.startsWith('건너뜀: 기출 그림 없음')) missingImages = true;
    const count = text.match(/^(?:ℹ|#) skipped (\d+)/);
    if (count) skipCount += Number(count[1]);
    if (text.includes('[5E_TIMING]')) timingWarnings++;
    if (/자동 저장에 .+ 쓰이지 않았습니다/.test(text)) signals.add('자동 저장 확인 실패');
    if (text.includes('[5E_TIME_LIMIT]') || /at timingCheck \(/.test(text)) signals.add('성능 기준 초과');
    if (text.includes('Canonical performance inputs must be committed and clean')) signals.add('성능 측정 기준 파일 변경');
    if (/ERR_INTERNET_DISCONNECTED|connection appears to be offline|ENETUNREACH/.test(text)) signals.add('네트워크 연결 끊김');
    if (/TimeoutError|Timeout \d+ms exceeded|test timed out after/i.test(text)) signals.add('대기 시간 초과');
    if (/AssertionError|ERR_ASSERTION/.test(text)) signals.add('기댓값 불일치');
    if (/\b(?:TypeError|ReferenceError|SyntaxError):/.test(text)) signals.add('코드 실행 오류');
    if (/browser has been closed|Target page, context or browser has been closed/.test(text)) signals.add('브라우저 종료');
    if (!location && /^at /.test(text)) location = text.replaceAll('\\', '/').match(/tests\/(?:helpers\/)?[\w.-]+\.[cm]?js:\d+:\d+/)?.[0];
  }
  function finish({ status, signal, timedOut, error }) {
    const failed = status !== 0 || !!signal || timedOut || !!error;
    const causes = [];
    if (timedOut) causes.push('파일 실행 시간 초과');
    else if (error) causes.push('검사 시작 실패');
    else if (signal) causes.push('프로세스 중단');
    if (!failed && failures) causes.push('검사 결과 실패');
    else if (!failed && (missingImages || (hasSummary && (!tests || !passed)))) causes.push('실행한 검사 없음');
    if (failed) {
      causes.push(...signals);
      if (!causes.length) causes.push('검사 실패');
    }
    return {
      ...(causes.length ? { causes, ...(location ? { location } : {}) } : {}),
      skipped: Math.max(skipCount, listedSkips) + manualSkips,
      skipReasons: [...skipReasons, ...(skipCount > listedSkips && !skipReasons.has('검사 자체 제외 조건') ? ['검사 자체 제외 조건'] : [])],
      timingWarnings,
    };
  }
  return { line, finish };
}

// 두 출력 흐름을 실시간으로 읽어 긴 검사도 출력 용량 제한에 걸리지 않게 한다.
function runSuite(spawn, command, file, cwd, env, timeoutMs) {
  return new Promise(resolve => {
    const start = Date.now();
    const child = spawn(command, [file], { cwd, env, stdio: ['inherit', 'pipe', 'pipe'] });
    const observer = observeOutput();
    for (const [stream, destination] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
      stream.pipe(destination, { end: false });
      createInterface({ input: stream, crlfDelay: Infinity }).on('line', observer.line);
    }
    let error, timedOut = false;
    const timer = timeoutMs && setTimeout(() => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    child.once('error', err => { error = err; });
    child.once('close', (status, signal) => {
      if (timer) clearTimeout(timer);
      const result = { status, signal, timedOut, error };
      resolve({ status, signal, timedOut, elapsedMs: Date.now() - start, ...observer.finish(result) });
    });
  });
}

function summary(suites) {
  return {
    files: suites.length,
    failed: suites.filter(s => s.status !== 0 || s.signal || s.timedOut || s.causes?.length).length,
    passedAfterRetry: suites.filter(s => s.attempts > 1 && s.status === 0 && !s.signal && !s.timedOut && !s.causes?.length).length,
    withSkips: suites.filter(s => s.skipped > 0).length,
    skippedCases: suites.reduce((sum,s) => sum + (s.skipped || 0), 0),
    timingWarnings: suites.reduce((sum,s) => sum + (s.timingWarnings || 0), 0),
  };
}
module.exports = { selectSuites, observeOutput, runSuite, summary };
