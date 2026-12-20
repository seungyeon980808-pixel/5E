// 창 전체를 실제 전체화면으로 전환한다. 패널 배치·접힘과 편집 DOM은 건드리지 않는다.
const installed = new WeakMap();
export function installToolAreaFullscreen(doc = document) {
  if (installed.has(doc)) return installed.get(doc);
  const win = doc.defaultView, root = doc.documentElement;
  const link = doc.createElement('link');
  link.rel = 'stylesheet'; link.href = new URL('./tool-area-fullscreen.css', import.meta.url).href;
  doc.head.append(link);
  // 같은 출처의 하네스 iframe도 최상위 창의 preload/API를 사용한다.
  let host = win;
  try { if (win.top.document) host = win.top; } catch {}
  const hostDoc = host.document, native = host.fiveEDesktop?.fullscreen;
  const entries = new Map(), hooked = new WeakSet();
  const browserActive = () => Boolean(hostDoc.fullscreenElement || hostDoc.webkitFullscreenElement);
  let active = native ? hostDoc.documentElement.dataset.fullscreen === 'on' : browserActive();
  let pending = false, exitRequested = false, timer;
  function paint() {
    for (const {button} of entries.values()) {
      button.setAttribute('aria-pressed', String(active));
      button.title = active ? '전체화면 나가기 (Esc)' : '전체화면';
      button.disabled = pending;
    }
  }
  function sync(value) {
    active = Boolean(value); pending = false; win.clearTimeout(timer); paint();
    const shouldExit = exitRequested; exitRequested = false;
    if (shouldExit && active) void toggle();
  }
  async function toggle() {
    if (pending) return;
    pending = true; paint();
    // macOS의 전환 완료는 IPC 응답이 아니라 enter/leave-full-screen 이벤트다.
    timer = win.setTimeout(() => { pending = false; paint(); }, 5000);
    try {
      if (native) await native.toggle();
      else if (browserActive()) {
        const exitFullscreen = hostDoc.exitFullscreen || hostDoc.webkitExitFullscreen;
        await exitFullscreen.call(hostDoc);
      } else {
        const request = hostDoc.documentElement.requestFullscreen || hostDoc.documentElement.webkitRequestFullscreen;
        if (!request) throw new Error('Fullscreen is unavailable');
        await request.call(hostDoc.documentElement);
      }
    } catch (error) {
      pending = false; exitRequested = false; win.clearTimeout(timer); paint();
      win.console.error('Unable to toggle fullscreen', error);
    }
  }
  function exit() {
    if (pending) { if (!active) exitRequested = true; return; }
    if (active) return toggle();
  }
  if (native) {
    let changed = false;
    const unsubscribe = native.onChange(value => { changed = true; sync(value); });
    native.get().then(value => { if (!changed && !pending) sync(value); }).catch(error => win.console.error(error));
    win.addEventListener('pagehide', () => { unsubscribe?.(); win.clearTimeout(timer); }, {once:true});
  } else {
    const onChange = () => sync(browserActive());
    hostDoc.addEventListener('fullscreenchange', onChange);
    hostDoc.addEventListener('webkitfullscreenchange', onChange);
    win.addEventListener('pagehide', () => {
      hostDoc.removeEventListener('fullscreenchange', onChange);
      hostDoc.removeEventListener('webkitfullscreenchange', onChange);
      win.clearTimeout(timer);
    }, {once:true});
  }
  function bind(target, close, floating = false) {
    if (!target || entries.has(target) || !close) return;
    const button = doc.createElement('button');
    button.type = 'button'; button.className = 'tool-area-toggle' + (floating ? ' tool-area-floating' : '');
    button.title = '전체화면'; button.setAttribute('aria-label', '전체화면 토글');
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
    close.before(button);
    const entry = {target, button}; entries.set(target, entry);
    button.onclick = toggle;
    paint();
    close.addEventListener('click', exit);
  }
  function key(e) {
    if (e.key !== 'Escape' || !active) return;
    e.preventDefault(); e.stopImmediatePropagation(); exit();
  }
  function watch(d) {
    if (!d || hooked.has(d)) return;
    hooked.add(d); d.defaultView.addEventListener('keydown', key, true);
    const scanFrames = () => {
      for (const f of d.querySelectorAll('iframe')) {
        if (f.hasAttribute("sandbox") && !f.sandbox.contains("allow-same-origin")) continue;
        try { watch(f.contentDocument); } catch {}
        if (!hooked.has(f)) { hooked.add(f); f.addEventListener('load', () => {try {watch(f.contentDocument);} catch {}}); }
      }
    };
    scanFrames(); new win.MutationObserver(scanFrames).observe(d, {childList:true, subtree:true});
  }
  function scan() {
    bind(doc.querySelector('#rp'), doc.querySelector('.wt-strip [data-hide]'));
    bind(doc.querySelector('.unified-library-overlay'), doc.querySelector('[data-unilib-close]'));
    bind(doc.querySelector('#ai-image-panel'), doc.querySelector('#ai-image-panel [data-ai-close]'));
    bind(doc.querySelector('#rhwp-exam-workspace'), doc.querySelector('#rhwp-exam-workspace [data-exam-action="close"]'));
    if (root.classList.contains('harness-tool') && !entries.has(doc.body)) {
      const close = doc.createElement('button'); close.type = 'button';
      close.className = 'tool-area-home'; close.title = '도구 닫기'; close.setAttribute('aria-label','도구 닫기'); close.textContent = '×';
      close.onclick = () => {exit(); win.fiveEHarness?.open();}; doc.body.append(close);
      bind(doc.body, close, true);
    }
  }
  const api = {exit}; installed.set(doc, api);
  watch(doc); scan();
  new win.MutationObserver(scan).observe(doc, {childList:true, subtree:true, attributes:true, attributeFilter:['hidden','class']});
  return api;
}
