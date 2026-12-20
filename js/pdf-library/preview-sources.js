// 검증을 마친 제공 자료만 보관한다. 키는 목록이 갱신될 때마다 새로 만드는 문서별 다운로드 함수다.
export function createPreviewSources({maxBytes = 24 * 1024 * 1024, maxCount = 6} = {}) {
  const cache = new Map();
  const pending = new Map();
  let bytes = 0;
  function get(load, speculative = false) {
    if (cache.has(load)) {
      const value = cache.get(load);
      cache.delete(load);
      cache.set(load, value);
      return Promise.resolve(value);
    }
    if (pending.has(load)) return pending.get(load);
    // 스크롤 중에 지나친 카드의 원본을 줄줄이 내려받지 않는다.
    if (speculative && pending.size) return null;
    const task = Promise.resolve().then(load).then(resource => {
      const size = resource.bytes.byteLength;
      if (pending.get(load) === task && size <= maxBytes && maxCount > 0) {
        while (bytes + size > maxBytes || cache.size >= maxCount) {
          const oldest = cache.keys().next().value;
          bytes -= cache.get(oldest).bytes.byteLength;
          cache.delete(oldest);
        }
        bytes += size;
        cache.set(load,resource);
      }
      return resource;
    }).finally(() => {
      if (pending.get(load) === task) pending.delete(load);
    });
    pending.set(load,task);
    return task;
  }
  return {
    get,
    clear() { cache.clear(); pending.clear(); bytes = 0; }
  };
}
