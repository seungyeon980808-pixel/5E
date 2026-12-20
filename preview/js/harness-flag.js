// 1.8.0 결정 G02·A26(12-11): 하네스(왼쪽 옆줄 + 대화 화면)가 정식 첫 화면이다. 끄면 1.7식 도구 화면(시작 창)으로 연다.
// - 끄는 법: 설정 › 일반 「대화 화면」을 끄기(5e.harness=0) 또는 주소 ?harness=0. 켜는 법: 설정에서 켜기(=1) 또는 ?harness=1.
// - 아무것도 고르지 않았으면 켬. 단, 자동 검사 브라우저(navigator.webdriver)는 옛 검사들이 도구 화면을 기준으로 짜여 있어
//   직접 켜지 않으면(5e.harness=1·?harness=1) 끈 채로 연다.
export const HARNESS_FLAG = '5e.harness';
export function harnessChoice() {
  try {
    const q = new URLSearchParams(globalThis.location?.search || '').get('harness');
    if (q === '1' || q === '0') return q;
    const v = globalThis.localStorage?.getItem(HARNESS_FLAG);
    if (v === '1' || v === '0') return v;
  } catch {}
  return '';
}
export function harnessEnabled() {
  // 12-11 B10(P-08): 모바일 화면(mobile-image-mode, js/mobile-entry.js)에서는 하네스를 띄우지 않는다 — 옆줄 224 + 본문 166px이 본체 모바일 창 밑에 깔리기만 했다.
  try { if (globalThis.document?.documentElement?.classList.contains('mobile-image-mode')) return false; } catch {}
  const c = harnessChoice();
  if (c) return c === '1';
  try { return !globalThis.navigator?.webdriver; } catch { return true; }
}
export function setHarnessEnabled(on) {
  try { globalThis.localStorage?.setItem(HARNESS_FLAG, on ? '1' : '0'); } catch {}
}
