// 연결할 모델을 고르는 동안에는 아직 공급자에게 보낼 요청이 없다.
// 그 사이에 도착한 중단은 여기서 끝내고 늦은 선택 결과를 버린다.
export function createAgentStartGate(resolveProfile) {
  const waiting = new Map();
  const key = payload => String(payload.conversation || 'default');
  return {
    interrupt(payload) {
      const cancel = waiting.get(key(payload));
      if (!cancel) return false;
      cancel();
      return true;
    },
    async choose(payload) {
      const id = key(payload);
      if (waiting.has(id)) throw Object.assign(Error('아직 일하는 중이에요.'), { code: 'HARNESS_TURN_ACTIVE' });
      let cancel;
      const stopped = new Promise((_, reject) => {
        cancel = () => reject(Object.assign(Error('중단'), { code: 'HARNESS_INTERRUPTED' }));
      });
      waiting.set(id, cancel);
      try {
        return await Promise.race([stopped, resolveProfile(payload.models, false, !!payload.images?.length)]);
      } finally {
        waiting.delete(id);
      }
    },
  };
}
