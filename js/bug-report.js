const providers = new Map();
export function registerBugReportContext(key, provider) {
  providers.set(key, provider);
  return () => { if (providers.get(key) === provider) providers.delete(key); };
}

// The support board is maintained and deployed separately from the editor.
// Opening it never uploads images, logs, or the user's current document.
// 1.8.0(A06): 「버그 신고」는 앱 공통 메뉴(하네스 이름 칸 메뉴 · 하네스 끔이면 머리줄 「⋯」) 한 자리에만 둔다.
// image·AI 창·라이브러리·그래프 창·exam·hwp 머리줄과 설정 창에 따로 달던 단추는 뺐다.
// AI 창 오류 글을 누르면 보내는 5e:bug-report-open도 같은 동작으로 연다.
export function initBugReporter() {
  // 공통 메뉴는 문서가 있는 화면에서만 실림(window.fiveECommon) — 여기서 바로 가져오면 문서 없는 검사에서 머리줄 메뉴 코드까지 끌려온다.
  window.addEventListener('5e:bug-report-open', () => window.fiveECommon?.run('bug'));
}
