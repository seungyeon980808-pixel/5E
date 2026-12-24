/* 소개 페이지에서 멈춰 본 구역과 직접 누른 단추를 방문마다 한 번씩만 센다. 번호나 위치는 보내지 않는다. */
(() => {
  'use strict';
  if (!['https://5e.ai.kr','https://www.5e.ai.kr'].includes(location.origin) || navigator.webdriver ||
      /bot|crawler|spider|headless/i.test(navigator.userAgent)) return;
  const names = ['image','exam','exam-maker','hwp','clipboard','architecture','history','reviews','download','faq'];
  const buttons = {
    web:'a[href="https://www.5e.ai.kr"],a[href="https://www.5e.ai.kr/"]', install:'a[href*="/5E/releases/download/"]',
    github:'a[href="https://github.com/seungyeon980808-pixel/5E"]', maker:'button.lk.more', review:'button.vask',
  };
  const sent = new Set();
  function send(kind, name) {
    if (sent.has(kind + name)) return;
    sent.add(kind + name);
    fetch('https://5e-stats.5e-desktop.workers.dev/api/stats', {
      method:'POST', keepalive:true, credentials:'omit', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ source:'page', [kind]:[name] }),
    }).catch(() => {});
  }
  let timer;
  function settle() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (document.hidden) return;
      send('reach','top');
      const name = document.querySelector('.nav__links a.now')?.textContent.trim();
      if (names.includes(name)) send('reach',name);
    }, 800);
  }
  addEventListener('scroll',settle,{passive:true});
  document.addEventListener('visibilitychange',settle);
  document.addEventListener('click',event => {
    if (!event.isTrusted) return;
    for (const [name, selector] of Object.entries(buttons)) if (event.target.closest(selector)) send('clicks',name);
  },true);
  settle();
})();
