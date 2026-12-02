// 1.7.3 시안 30 2절: 파일을 열거나 붙여 넣는 순간 바깥 그림을 뺐으면 한 번 알린다(5E 클립보드 알림 띠 그대로).
// js/image-src-policy.js가 비울 때마다 「5e:outside-images-blocked」({count})를 보내고, 같은 열기·붙여 넣기 안의 것을 모아 한 번만 띄운다.
// 뺀 수가 0이면(자동 저장 복원처럼 이미 비어 있으면) 알림이 없다.
const EVENT = "5e:outside-images-blocked";
// 한 번 열 때 같은 객체를 여러 번 거르므로(미리 읽기·적용 등) 객체 id로 모아 센다. id가 없으면 그대로 더한다.
let pending = 0, timer = 0;
const pendingIds = new Set();

export function outsideImageNoticeHtml(count) {
  return `<b>바깥 그림 ${count}개를 불러오지 않았습니다</b><span class="sub">보안을 위해 · 빗금 칸에 다른 그림을 넣어 바꾸세요</span>`;
}

function flush() {
  timer = 0;
  const count = pending + pendingIds.size; pending = 0; pendingIds.clear();
  if (count <= 0) return;
  // 클립보드 띠의 알림(main.js가 window.fiveEClipboard로 둠, css .cbs-toast).
  const toastAt = globalThis.fiveEClipboard?.toastAt || globalThis.fiveEClipUi?.toastAt;
  if (typeof toastAt === "function") toastAt({ html: outsideImageNoticeHtml(count), ms: 4000 });
}

if (typeof window !== "undefined" && !window.__fiveEOutsideImageNotice) {
  window.__fiveEOutsideImageNotice = true;
  window.addEventListener(EVENT, event => {
    const count = Number(event?.detail?.count) || 0;
    if (count <= 0) return;
    const ids = Array.isArray(event.detail.ids) ? event.detail.ids : [];
    for (const id of ids) pendingIds.add(id);
    pending += Math.max(0, count - ids.length);
    if (!timer) timer = setTimeout(flush, 120);
  });
}
