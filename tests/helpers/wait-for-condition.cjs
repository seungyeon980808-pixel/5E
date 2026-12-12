const { setTimeout: delay } = require('node:timers/promises');

// 비동기 조건을 waitForFunction에 직접 넘기면 거짓으로 끝나는 Promise도 통과할 수 있다.
// 한 번에 한 번씩 실제 결과를 받아 판정하고, 응답이 오지 않을 때도 전체 제한 시간을 지킨다.
async function waitForCondition(page, predicate, arg, {timeout = 30_000} = {}) {
  const failure = new Error('브라우저 상태 대기 시간 초과 (' + timeout + 'ms)');
  failure.name = 'TimeoutError';
  const end = performance.now() + timeout;
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(failure), timeout);
  });
  try {
    while (performance.now() < end) {
      const value = await Promise.race([page.evaluate(predicate, arg), deadline]);
      if (value) return value;
      await Promise.race([delay(50), deadline]);
    }
    throw failure;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { waitForCondition };
