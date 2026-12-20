/* ===== STORE (DESIGN 1-3: thin subscribe/notify, no framework) ===== */
//
// The store is deliberately tiny. It knows nothing about the DOM, SVG, or
// what "state" contains — it only holds a value and a list of subscribers.
// Mutating state must go through update(), which guarantees every subscriber
// (e.g. render) is notified. This is the structural safeguard that makes
// data-as-truth (DESIGN 1-1) impossible to forget.

export function createStore(initialState) {
  let state = initialState;
  let pageContextRevision = 0;
  const subscribers = new Set();

  /* ----- subscribe: register fn, get an unsubscribe handle ----- */
  function subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  }

  /* ----- update: mutate via updaterFn, then notify everyone ----- */
  function update(updaterFn, change) {
    const activePageId = state?.activePageId ?? null;
    const pages = state?.pages;
    const activePage = Array.isArray(pages)
      ? pages.find(page => page?.id === activePageId) : null;
    updaterFn(state); // mutate in place — state object identity is stable
    const nextPageId = state?.activePageId ?? null;
    const nextPages = state?.pages;
    const nextActivePage = Array.isArray(nextPages)
      ? nextPages.find(page => page?.id === nextPageId) : null;
    if (nextPageId !== activePageId || nextPages !== pages || nextActivePage !== activePage) {
      pageContextRevision += 1;
    }
    // 구독자 하나가 던져도(깨진 객체 하나를 그리다 실패 등) 나머지 구독자 — 자동 저장 포함 — 는 끝까지 돈다.
    // 오류는 삼키지 않는다: 모두 console.error로 남기고, 다 돈 뒤 첫 오류를 다시 던진다
    // (불러오기는 이 오류를 받아 이전 문서로 되돌린다 — project-io.js applyLoaded).
    let failed = false;
    let firstError;
    subscribers.forEach((fn) => {
      try {
        fn(state, change);
      } catch (error) {
        console.error("[store] 구독자 오류:", error);
        if (!failed) { failed = true; firstError = error; }
      }
    });
    if (failed) throw firstError;
  }

  /* ----- get: read-only access to current state ----- */
  function get() {
    return state;
  }

  function capturePageContext() {
    return { pageId: state?.activePageId ?? null, revision: pageContextRevision };
  }

  function isPageContextCurrent(context) {
    return !!context && context.pageId === (state?.activePageId ?? null)
      && context.revision === pageContextRevision;
  }

  return { subscribe, update, get, capturePageContext, isPageContextCurrent };
}
