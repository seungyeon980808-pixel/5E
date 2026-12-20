// 통합 라이브러리 미리보기 생명주기(7차).
// unified-library-ui.js의 renderPreview가 쓰는 "몇 번째 요청인가·로딩 타이머·닫을 때 끊긴 요청·재료 캐시"를 한곳에 모았다.
// 화면 모양·글자·조판은 건드리지 않는다. DOM을 만지지 않는 순수 부품이라 node에서 그대로 검사한다.

export const PREVIEW_LOADING_DELAY = 400;
export const PREVIEW_CACHE_LIMIT = 24;

// 요청 표(ticket): begin()마다 새 번호. 더 새 요청이 생기거나 invalidate()되면 낡은 응답은 isCurrent가 false가 된다.
export function createPreviewLifecycle({ setTimer = setTimeout, clearTimer = clearTimeout, delay = PREVIEW_LOADING_DELAY } = {}) {
  let epoch = 0;
  let timer = 0;
  let loading = null;
  let interrupted = false;
  let inflight = 0;

  const clearLoadingTimer = () => { if (timer) clearTimer(timer); timer = 0; };
  const disposeLoading = () => { const value = loading; loading = null; try { value?.dispose?.(); } catch { /* 이미 떼어진 로딩 */ } };

  return {
    get epoch() { return epoch; },
    get loading() { return loading; },
    get pending() { return inflight; },
    // 새 요청을 시작한다. 앞 요청의 로딩 타이머·로딩 표시는 여기서 정리한다(두 요청이 같은 칸을 두고 다투지 않게).
    begin() {
      const own = ++epoch;
      inflight += 1;
      interrupted = false;
      clearLoadingTimer();
      disposeLoading();
      let finished = false;
      return {
        id: own,
        isCurrent: () => own === epoch,
        done() { if (!finished) { finished = true; inflight = Math.max(0, inflight - 1); } },
      };
    },
    isCurrent: (ticket) => Boolean(ticket) && ticket.id === epoch,
    // 닫기·검색 갈아타기: 진행 중인 요청이 있었다면 "끊김"으로 기록해 다시 열 때 한 번 더 그리게 한다.
    invalidate({ markInterrupted = false } = {}) {
      if (markInterrupted && inflight > 0) interrupted = true;
      epoch += 1;
      clearLoadingTimer();
    },
    consumeInterrupted() { const was = interrupted; interrupted = false; return was; },
    setLoading(value) { disposeLoading(); loading = value; },
    takeLoading() { const value = loading; loading = null; return value; },
    clearLoading() { clearLoadingTimer(); disposeLoading(); },
    // 늦을 때만 로딩을 보인다. 낡은 요청이면 아무것도 하지 않는다.
    scheduleLoading(ticket, mount) {
      clearLoadingTimer();
      timer = setTimer(() => { timer = 0; if (ticket.isCurrent()) mount(); }, delay);
    },
    clearLoadingTimer,
  };
}

// 재료 캐시: 같은 열쇠는 한 번만 만들고, 실패한 약속은 캐시에서 뺀다. 24개를 넘으면 가장 오래된 것부터 버린다.
export function createPreviewCache(limit = PREVIEW_CACHE_LIMIT) {
  const map = new Map();
  return {
    get size() { return map.size; },
    clear() { map.clear(); },
    has: (key) => map.has(key),
    get(key, create) {
      let pending = map.get(key);
      if (pending) return pending;
      pending = Promise.resolve().then(create);
      map.set(key, pending);
      pending.catch(() => { if (map.get(key) === pending) map.delete(key); });
      while (map.size > limit) map.delete(map.keys().next().value);
      return pending;
    },
  };
}

export function isRetryablePreviewError(error) {
  return /superseded|catalog changed while opening/iu.test(String(error?.message || error));
}

// 오류는 한국어로만 보인다(원문은 title에).
export function previewErrorText(error, online = globalThis.navigator?.onLine) {
  const raw = String(error instanceof Error ? error.message : error || "");
  if (online === false || /failed to fetch|networkerror|load failed|network|err_internet|err_name|timed? ?out/i.test(raw)) return "원본을 받아 오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.";
  if (/[가-힣]/.test(raw)) return raw;
  return "미리보기를 열지 못했습니다. 다시 시도하세요.";
}

export function aspectNumber(value) {
  const match = /^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/u.exec(String(value || ""));
  return match && Number(match[2]) > 0 ? Number(match[1]) / Number(match[2]) : null;
}
