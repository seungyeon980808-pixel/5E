import {clipPictureKey, srcToDataUrl} from './drawer.js?v=1.7.0-four-session-integration';
// 썸네일·화면 캡처가 아닌 실제 원본(수정했으면 렌더 결과)을 저장한다.
export async function saveClipboardImage(item, doc = document) {
  const src = await srcToDataUrl(clipPictureKey(item));
  const mime = /^data:(image\/[^;,]+)/.exec(src)?.[1];
  const ext = {'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','image/svg+xml':'svg','image/avif':'avif'}[mime] || 'img';
  const name = String(item?.name || '이미지').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\.(png|jpe?g|webp|gif|svg|avif)$/i, '');
  const anchor = doc.createElement('a'); anchor.href = src; anchor.download = `${name || '이미지'}.${ext}`;
  doc.body.append(anchor); anchor.click(); anchor.remove();
  return {name:anchor.download, mime};
}
