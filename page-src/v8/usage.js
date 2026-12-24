(() => {
  'use strict';
  const official = ['https://5e.ai.kr','https://www.5e.ai.kr'].includes(location.origin);
  const standalone = location.origin === 'https://5e-reviews.5e-desktop.workers.dev';
  if (!official && !standalone) return;
  const web = official ? 'https://5e-visitor-stats.5e-desktop.workers.dev/api/visitor-stats' : '/api/reviews/usage';
  const desktop = document.querySelector('meta[name="5e-desktop-usage"]')?.content;
  const day = () => new Date(Date.now() + 32400000).toISOString().slice(0,10);
  const total = document.querySelector('#voices [data-total]');
  const today = document.querySelector('#voices [data-today]');
  const note = document.querySelector('#voices .vnote');
  if (!total || !today || !note) return;
  function identity() {
    if (!official || navigator.webdriver || /bot|crawler|spider|headless/i.test(navigator.userAgent)) return null;
    try {
      const key = '5e.visitor.v1';
      const previous = localStorage.getItem(key);
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(previous)) return previous;
      const id = crypto.randomUUID();
      localStorage.setItem(key,id);
      return localStorage.getItem(key);
    } catch (error) {
      if (error instanceof Error) return null;
      throw error;
    }
  }
  async function counts(url, visitorId) {
    try {
      const response = await fetch(url, {
        credentials:'omit', redirect:'error', cache:'no-store', signal:AbortSignal.timeout(4500),
        ...(visitorId ? { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({visitorId}) } : {}),
      });
      if (!response.ok) return null;
      const result = await response.json();
      if (result?.timezone !== 'Asia/Seoul' || result.date !== day() ||
          !Number.isSafeInteger(result.total) || !Number.isSafeInteger(result.today) ||
          result.today < 0 || result.total < result.today) return null;
      return result;
    } catch (error) {
      if (error instanceof Error) return null;
      throw error;
    }
  }
  let running = false, recorded = '', displayed = '', next = 0;
  async function refresh() {
    const date = day();
    if (displayed && displayed !== date) {
      today.textContent = '—';
      displayed = '';
      next = 0;
    }
    if (running || document.hidden || Date.now() < next) return;
    running = true;
    try {
      const id = recorded === date ? null : identity();
      const [browser, app] = await Promise.all([counts(web,id), desktop ? counts(desktop,null) : null]);
      if (!browser || date !== day()) {
        next = Date.now() + 30000;
        return;
      }
      if (id) recorded = date;
      displayed = date;
      total.textContent = (browser.total + (app?.total ?? 0)).toLocaleString('ko-KR');
      today.textContent = (browser.today + (app?.today ?? 0)).toLocaleString('ko-KR');
      note.textContent = app
        ? '웹과 설치판을 합친 수입니다. 두 곳을 모두 쓰면 각각 한 번씩 셉니다. 내려받기는 최신 정식판 기준입니다.'
        : '이용 수는 웹 기준이며, 내려받기는 최신 정식판 기준입니다.';
      next = Date.now() + 300000;
    } finally {
      running = false;
    }
  }
  document.addEventListener('visibilitychange',refresh);
  addEventListener('online',()=>{next=0;void refresh();});
  setInterval(refresh,30000);
  void refresh();
})();
