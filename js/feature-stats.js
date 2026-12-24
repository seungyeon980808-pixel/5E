// 기능 사용 통계. 동의한 사람의 기능 이름·성공 여부·걸린 시간 구간·누른 단추 횟수만 모아 보낸다.
// 시험지·입력한 글·파일 이름·오류 원문은 이 파일로 들어오지 않게 정해 둔 이름만 받는다(서버 cloudflare/stats/api.mjs와 같은 목록).
import { showConfirm } from './ui-dialogs.js?v=1.7.0-four-session-integration';

const KEY = '5e.featureStats';
const ENDPOINT = 'https://5e-stats.5e-desktop.workers.dev/api/stats';
const SECONDS = [1, 2, 3, 5, 8, 12, 20, 30, 45, 60, 90, 120, 180, 300];
const SPOTS = {
  undo: '#undo-btn', redo: '#redo-btn', file: '#file-menu-btn', share: '#sharing-btn', page: '#page-menu-btn', zoom: '#zoom-readout', more: '#app-more-btn',
  select: '[data-dock-group="select"]', erase: '[data-dock-group="erase"]', text: '[data-dock-group="text"]', line: '[data-dock-group="line"]',
  shape: '[data-dock-group="shape"]', angle: '[data-dock-group="angle"]', anchor: '#anchor-tool', objects: '#object-window-open', graph: '#graph-tool-open',
  'ai-image': '#ai-image-install-open', photo: '#image-dock-photo', arrange: '#image-dock-arrange', writing: '#image-dock-writing',
  halign: '#image-dock-halign', valign: '#image-dock-valign', objectify: '#image-objectify-open', clipboard: '#image-clip-put',
};
const REASONS = { offline: 'connection', login: 'connection', timeout: 'timeout', convert: 'convert', folder: 'folder' };
const MAX_RESULTS = 50, MAX_PRESSES = 2000, FLUSH_MS = 5 * 60 * 1000;

let spots = {}, results = [], active = false, activeHour = '', sending = false, version = '';
const failedBefore = new Set();

const readChoice = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const featureStatsOn = () => readChoice() === 'yes';
export function setFeatureStats(on) {
  localStorage.setItem(KEY, on ? 'yes' : 'no');
  if (!on) { spots = {}; results = []; active = false; activeHour = ''; failedBefore.clear(); }
}

const official = () => ['https://www.5e.ai.kr', 'https://5e.ai.kr'].includes(location.origin) && !navigator.webdriver;
export async function featureStatsAvailable() {
  const usage = globalThis.fiveEDesktop?.usage;
  return usage ? await usage.enabled() !== null : official();
}

const timeIndex = ms => { const i = SECONDS.findIndex(s => ms <= s * 1000); return i < 0 ? SECONDS.length : i; };

export function recordFeature(feature, outcome, { ms, reason } = {}) {
  if (!featureStatsOn()) return;
  const again = outcome === 'ok' && failedBefore.delete(feature);
  if (outcome === 'fail') failedBefore.add(feature);
  results.push({ feature, outcome: again ? 'again' : outcome,
    ...(ms === undefined ? {} : { time: timeIndex(ms) }), ...(outcome === 'fail' ? { reason: REASONS[reason] || 'other' } : {}) });
  results = results.slice(-MAX_RESULTS);
}

function press(event) {
  if (!event.isTrusted || !featureStatsOn()) return;
  const hour = new Date().toISOString().slice(0, 13);
  if (hour !== activeHour) { activeHour = hour; active = true; }
  if (event.type !== 'click') return;
  for (const [name, selector] of Object.entries(SPOTS)) {
    if (event.target.closest?.(selector)) spots[name] = Math.min(MAX_PRESSES, (spots[name] || 0) + 1);
  }
}

// 대화·시험지·한글 화면은 같은 주소의 iframe이라 그 안에서 쓴 것도 여기서 센다.
function listen(target) {
  for (const type of ['click', 'keydown']) target.addEventListener(type, press, true);
}
function listenFrame(frame) {
  try { if (frame.contentDocument) listen(frame.contentDocument); } catch { /* 다른 주소의 틀은 읽을 수 없고 세지도 않는다 */ }
}

async function deliver(body) {
  if (globalThis.fiveEDesktop?.usage) return globalThis.fiveEDesktop.usage.sendFeatures(body);
  const response = await fetch(ENDPOINT, { method: 'POST', keepalive: true, credentials: 'omit', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: 'web', os: 'web', version, ...body }) });
  return response.ok;
}

export async function flushFeatureStats() {
  if (sending || !featureStatsOn() || (!active && !results.length && !Object.keys(spots).length)) return;
  const batch = { active, spots, results };
  sending = true; spots = {}; results = []; active = false;
  let done = false;
  try { done = await deliver(batch); } catch { /* 연결이 끊긴 동안의 기록은 아래에서 되돌려 다음에 보낸다 */ } finally { sending = false; }
  if (done || !featureStatsOn()) return;
  for (const [name, n] of Object.entries(batch.spots)) spots[name] = Math.min(MAX_PRESSES, (spots[name] || 0) + n);
  results = [...batch.results, ...results].slice(-MAX_RESULTS);
  active ||= batch.active;
}

const startScreenGone = () => new Promise(resolve => {
  const gone = () => !document.getElementById('start-screen') && !document.querySelector('.modal-overlay:not([hidden])');
  if (gone()) { resolve(); return; }
  const watch = new MutationObserver(() => { if (gone()) { watch.disconnect(); resolve(); } });
  watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
});

export async function askFeatureStats() {
  const yes = await showConfirm('어떤 기능을 썼고 잘 됐는지만 보냅니다. 자주 실패하는 곳부터 고치는 데 씁니다.\n\n시험지, 문제, 그림, 입력한 글, 파일 이름은 보내지 않습니다. 설정에서 언제든 바꿀 수 있습니다.', {
    title: '기능 사용 통계를 보내 주시겠어요?', okText: '동의하고 보내기', cancelText: '보내지 않기', okRole: 'secondary', preselect: false, icon: 'info',
  });
  setFeatureStats(yes);
}

export async function installFeatureStats() {
  if (!await featureStatsAvailable()) return;
  version = document.querySelector('[data-release-version]')?.textContent.match(/\d+\.\d+\.\d+/)?.[0] || '';
  listen(document);
  document.querySelectorAll('iframe').forEach(listenFrame);
  document.addEventListener('load', event => { if (event.target.tagName === 'IFRAME') listenFrame(event.target); }, true);
  setInterval(flushFeatureStats, FLUSH_MS);
  document.addEventListener('visibilitychange', () => { if (document.hidden) void flushFeatureStats(); });
  if (readChoice() === null) { await startScreenGone(); await askFeatureStats(); }
}
