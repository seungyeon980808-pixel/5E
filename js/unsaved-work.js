/* 저장하지 않은 편집 알림판 (1.7.3) — 다른 모듈을 불러오지 않는 작은 목록.
 * 저장 안 한 편집을 아는 곳이 registerUnsavedCheck(검사 함수)로 알리고, 창 닫기 확인(close-guard.js)이 hasUnsavedWork()로 묻는다. */
const checks = new Set();

export function registerUnsavedCheck(check) {
  checks.add(check);
  return () => checks.delete(check);
}

export function hasUnsavedWork() {
  for (const check of checks) {
    try { if (check()) return true; } catch {}
  }
  return false;
}
