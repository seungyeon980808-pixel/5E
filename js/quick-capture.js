// 1.7.3(사용자 12-01): 「빠른 캡처」는 자르기 도구의 상자 「복사」로 합쳤다.
//   · 머리줄 빠른 캡처 단추는 숨긴다. ⌥C는 「자르기 · 상자」를 바로 켠다(cut-tool.js가 5e:crop-box-request를 받는다).
//   · 상자 막대의 「복사」 = 보이는 그대로(텍스트·라벨 포함) 600dpi 흰 바탕으로 복사 — 예전 빠른 캡처와 같은 길(아래 copyVisibleRegion).
import { ensureEmbeddedFonts, rasterizeExportCanvas } from './svg-export.js?v=1.7.0-four-session-integration';
import { copyToClipboard, clipRasterSize } from './clip-copy.js?v=1.7.0-four-session-integration';
import { blocksCanvasShortcut, shortcutKey } from './platform.js?v=1.7.0-four-session-integration';

// region: 세계 좌표(mm) {x,y,w,h}. sourceRect: 화면 좌표 {left,top,width,height}(복사 모션이 날아갈 출발점).
// pointerup·keydown 안에서 바로 부른다(Safari는 동작 밖 클립보드 쓰기를 막는다).
export function copyVisibleRegion(state, region, sourceRect = null) {
  const { undoStack, redoStack, ...drawable } = state.get();
  const snapshot = structuredClone(drawable);
  const size = clipRasterSize({ widthMm: region.w, heightMm: region.h });
  const canvas = (async () => { await ensureEmbeddedFonts(); return (await rasterizeExportCanvas(snapshot, { dpi: size.dpi, bounds: region, options: { includeReferenceImages: true } })).canvas; })();
  return copyToClipboard({ canvas, widthMm: region.w, heightMm: region.h, sourceRect, from: '5E_image', name: '영역 복사', label: '복사됨', canvasSize: true });
}

export function initQuickCapture() {
  const button = document.getElementById('quick-capture-btn');
  if (button) { button.hidden = true; button.style.display = 'none'; button.setAttribute('aria-hidden', 'true'); }
  window.addEventListener('keydown', event => {
    if (event.repeat || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || shortcutKey(event) !== 'c' || blocksCanvasShortcut(event)) return;
    event.preventDefault();
    window.dispatchEvent(new CustomEvent('5e:crop-box-request'));
  });
}
