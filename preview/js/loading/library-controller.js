import { BlurReveal } from './blur-reveal.js?v=1.7.0-four-session-integration';
import { LibraryLoading } from './library-loading.js?v=1.7.0-four-session-integration';
import { trackLoadingMotion } from './activity-visibility.js?v=1.7.0-four-session-integration';

// BlurReveal과 같은 출발점(가장 흐린 단계: 흐림·어둡게)에서 같은 시간·곡선으로 선명해진다.
const REVEAL_EASE = 'cubic-bezier(.22,.61,.36,1)';
const CANVAS_REVEALS_PER_WINDOW = 4;
const CANVAS_REVEAL_WINDOW = 120;
let canvasRevealWindow = 0;
let canvasRevealCount = 0;
function claimCanvasReveal() {
  const now = performance.now();
  if (now - canvasRevealWindow > CANVAS_REVEAL_WINDOW) { canvasRevealWindow = now; canvasRevealCount = 0; }
  return ++canvasRevealCount <= CANVAS_REVEALS_PER_WINDOW;
}
function lightReveal(image) {
  if (!image?.isConnected || typeof image.animate !== 'function') return;
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const blur = Math.max(1, (image.clientWidth || 100) * (reduced ? 0.12 * 0.35 : 0.12));
  const from = reduced ? `blur(${blur.toFixed(1)}px) brightness(.84) contrast(1.08)` : `blur(${blur.toFixed(1)}px) brightness(.68) contrast(1.12)`;
  image.animate([{ filter: from }, { filter: 'blur(0px) brightness(1) contrast(1)' }], { duration: reduced ? 200 : 320, easing: REVEAL_EASE });
}

export function createLibraryLoading({ header, grid }) {
  const indicator = LibraryLoading.attach({ header, grid });
  const releaseMotion = trackLoadingMotion(grid);
  const entries = new Map();
  let generation = 0;
  const disposeEntries = () => {
    for (const entry of entries.values()) { entry.release?.(); entry.reveal?.destroy(); }
    entries.clear();
  };
  const sync = () => {
    const values = [...entries.values()];
    indicator.setTotal(values.length).progress(values.filter(e => e.state === 'ready').length, values.filter(e => e.state === 'failed').length);
  };
  const request = media => {
    if (entries.has(media)) return;
    entries.set(media, { state: 'pending', started: performance.now(), generation }); sync();
  };
  const ready = async (media, image) => {
    request(media);
    const entry = entries.get(media);
    if (entry.state !== 'pending') return;
    entry.state = 'ready'; sync();
    // The real source is available now. Never invent a blurred placeholder.
    // The card is usable immediately while its final visual crossfade settles.
    if (performance.now() - entry.started < 150 || !media.isConnected) return;
    // 11-29: 카드 여러 장이 한꺼번에 오면 장마다 흐린 캔버스 3장을 만드느라 화면이 멈췄다 —
    // 한 번에 몇 장만 캔버스로 하고, 나머지는 같은 흐림→선명 전환을 그림 자체의 filter 애니메이션으로 한다.
    if (!claimCanvasReveal()) { lightReveal(image); return; }
    entry.reveal = BlurReveal.attach(media, { variant: 'fade', fit: 'contain' });
    entry.release = trackLoadingMotion(media);
    try {
      await entry.reveal.start(image);
      if (entry.generation !== generation) return;
      entry.reveal.t0 = entry.started;
      await entry.reveal.complete(image);
    } catch { /* The decoded original underneath is already usable. */ }
    finally {
      entry.release?.(); entry.release = null; entry.reveal?.destroy(); entry.reveal = null;
    }
  };
  return {
    begin() { generation++; disposeEntries(); indicator.begin(); },
    reset() { generation++; disposeEntries(); indicator.reset(); },
    request, ready,
    // 11-29: 목록을 통째로 갈지 않으므로, 빠진 카드의 기록만 지운다(진행 중인 전환은 그대로).
    prune() {
      let removed = false;
      for (const [media, entry] of entries) {
        if (media.isConnected) continue;
        entry.release?.(); entry.reveal?.destroy(); entries.delete(media); removed = true;
      }
      if (removed) sync();
    },
    failed(media) { request(media); const entry = entries.get(media); entry.state = 'failed'; sync(); },
    empty() { if (!entries.size) indicator.setTotal(0).progress(0); },
    fail() { indicator.fail(); },
    destroy() { generation++; disposeEntries(); releaseMotion(); indicator.destroy(); },
  };
}
