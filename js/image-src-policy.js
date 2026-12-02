/* ===== 그림 주소 정책 =====
 * image·svgAsset 객체의 src는 프로젝트 파일, 붙여 넣은 객체, 가져온 「내 오브젝트」로 남이 적어 넣을 수 있다.
 * 앱이 스스로 만드는 그림 주소는 모두 data: 이다. 바깥 주소(http·https·file 등)를 그대로 <image href>나
 * Image.src에 넣으면 파일을 열기만 해도 그 서버로 요청이 나가 연 사람의 주소·시각이 알려지고, 내부망 주소로
 * 요청을 보내게 할 수도 있다. 그래서 data:, blob:, 앱과 같은 출처 안 경로만 불러온다. */

const documentBase = () => globalThis.document?.baseURI || globalThis.location?.href || "";

export function isLoadableImageSrc(src, base = documentBase()) {
  if (typeof src !== "string") return false;
  // 보통 경우(수 MB짜리 data URL)는 앞머리만 보고 끝낸다 — 그릴 때마다 불린다.
  if (src === "" || /^(?:data|blob):/i.test(src)) return true;
  let url, app;
  try { app = new URL(base); url = new URL(src, app); } catch { return false; }
  // 브라우저가 실제로 읽는 방식(앞뒤 공백·줄바꿈 무시, // 로 시작하는 주소, 역슬래시)대로 풀어 본 결과로 판단한다.
  if (url.protocol === "data:" || url.protocol === "blob:") return true;
  if (app.protocol === "http:" || app.protocol === "https:") return url.origin === app.origin;
  // 설치판(file:)은 출처가 따로 없으므로 앱 폴더 안 경로만.
  if (app.protocol === "file:") return url.protocol === "file:" && url.host === app.host
    && url.pathname.startsWith(new URL(".", app).pathname);
  return false;
}

// 불러와도 되는 주소면 그대로, 아니면 빈 주소(빈 그림).
export function loadableImageSrc(src, base) {
  return isLoadableImageSrc(src, base) ? src : "";
}

// 밖에서 들어온 객체 목록에서 바깥 그림 주소를 비운다. 객체는 남긴다(빈 그림). 비운 개수를 돌려준다.
export function blankOutsideImageSources(objects, base) {
  if (!Array.isArray(objects)) return 0;
  let blanked = 0;
  for (const obj of objects) {
    if (!obj || (obj.type !== "image" && obj.type !== "svgAsset") || obj.src == null) continue;
    if (isLoadableImageSrc(obj.src, base)) continue;
    obj.src = "";
    blanked += 1;
  }
  return blanked;
}
