// 한 작업 공간에서는 취소된 요청만 인계한다. 대기 중 다른 요청이 잡은 칸은 건드리지 않는다.
async function acquireRequest(requests, scope, { release, log, now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  const previous = requests.get(scope);
  if (previous?.cancelled) {
    log({ event: "takeover", scope, turnId: previous.turnId || null });
    const deadline = now() + 8000;
    while (requests.get(scope) === previous && now() < deadline) await wait(100);
    if (requests.get(scope) === previous) {
      previous.done = true;
      if (previous.turnId) release(previous.turnId);
      if (requests.get(scope) === previous) requests.delete(scope);
    }
  }
  if (requests.has(scope)) throw new Error("이전 AI 작업을 종료하고 있습니다. 잠시 후 다시 시도해 주세요.");
  const owner = { scope, threadId: null, turnId: null, done: false, cancelled: false };
  requests.set(scope, owner);
  return owner;
}
module.exports = { acquireRequest };
