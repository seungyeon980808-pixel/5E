import { saveClipboardImage } from './clipboard-image-save.js?v=1.7.0-four-session-integration';
import { clipFlashOn, clipFlyOn, setClipFlashOn, setClipFlyOn, getClipMotionPrefs, mountClipMotionSettings, installClipMotionSettings } from './clip-motion-prefs.js';
// 5E 클립보드 띠(1.7.3 사용성 2묶음, 시안 1.7.3-시안4 1~2장 — 실제 화면 c1-*.png·c2-*.png, proto-clip.js가 명세).
// 옛 오른쪽 서랍(11-14)을 머리줄 단추 + 머리줄 바로 아래로 내려오는 띠로 바꿨다. 저장소는 그대로 drawer.js(IndexedDB 하나).
// 열기: 머리줄 클립보드 단추 · ⌥V(윈도우 Alt+V). 옛 ⇧⌘V는 없앴다. 닫기: Esc · ⌥V · 띠 바깥 누르기.
// 개편 22 나안: 선택 명령은 이미지 아래 가운데에 모은다.
// 크게 보기 오른쪽 줄 = AI 이미지 · AI 그래프 칸: 카드를 끌어 놓거나 고른 뒤 「넣기」로 모았다가 함께/따로 시작.
// 여는 단축키는 ⚙에서 고른다(⌥V · ⌃V · ⌥⌘V · 끔) — 다른 프로그램이 ⌥V를 가져갈 때.
// 키: ←→ 고르기, ↩ 넣기, ⌘C 맥 클립보드로, ⌫ 빼기, Space 크게 한 장, ⌘A 모두.
// 손잡이를 끌어 내리거나 「크게」 → 크게 보기(누르면 하나, ⌘누르면 더하기, ⇧누르면 이어서, ⌘A 모두) + 아래 단추 줄.
// 넣는 자리는 지금 화면이 정한다(hosts).
import { registerEscapeLayer } from './escape-layers.js?v=1.7.0-four-session-integration';
import { withoutCanvasRecords } from './canvas-mutations.js?v=1.7.0-four-session-integration';
import { clipList, clipAdd, clipRemove, clipRemoveMany, clipPin, clipConsume, onClipChange, clipThumbSrc, clipEnsureThumbs, clipOsId, CLIP_MIME, CLIP_IDS_MIME } from './drawer.js?v=1.7.0-four-session-integration';

import { IS_MAC } from './platform.js?v=1.7.0-four-session-integration';
export const CLIP_ICON = '<svg class="clip-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.6 4.6H6.6a2.1 2.1 0 0 0-2.1 2.1v12.2a2.1 2.1 0 0 0 2.1 2.1h10.8a2.1 2.1 0 0 0 2.1-2.1V6.7a2.1 2.1 0 0 0-2.1-2.1h-2"/><rect x="8.6" y="2.8" width="6.8" height="3.6" rx="1.2"/></svg>';
export const clipKey = mac => IS_MAC ? mac : mac.replace('⇧⌘', 'Ctrl+Shift+').replace('⌥', 'Alt+').replace('⌘', 'Ctrl+');
const OS_NAME = IS_MAC ? '맥' : '윈도우';
const FOLLOW_KEY = 'fivee-clip-follow', SIG_KEY = 'fivee-clip-os-sig', BUTTON_KEY = 'fivee-clip-hbtn', OPEN_KEY = 'fivee-clip-key';
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { } } };
export const clipFollowOn = () => store.get(FOLLOW_KEY, '1') !== '0';
// 설정 「머리줄 단추 보이기」(기본 켬). 끄면 단추만 감추고 ⌥V는 그대로 된다.
export const clipHeaderButtonOn = () => store.get(BUTTON_KEY, '1') !== '0';
const E = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ago = t => { const m = Math.round((Date.now() - t) / 60000); if (m < 1) return '방금'; if (m < 60) return `${m}분 전`; const h = Math.round(m / 60); if (h < 24 && sameDay(t, Date.now())) return `${h}시간 전`; if (dayDiff(t) === 1) return '어제'; const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
const dayDiff = t => { const a = new Date(t); a.setHours(0, 0, 0, 0); const b = new Date(); b.setHours(0, 0, 0, 0); return Math.round((b - a) / 86400000); };
const dayLabel = t => { const d = dayDiff(t); return d <= 0 ? '오늘' : d === 1 ? '어제' : d < 7 ? '이번 주' : '이전'; };
const FROM = { '5E_image': '5E 그림', '밖에서': '밖에서 · 캡처' };
const fromLabel = it => it.source === '5E_image' && it.kind === 'graph' ? '5E 그래프' : FROM[it.source] || it.source;
// 여는 단축키(1.7.3): ⚙에서 고른다. 맥 ⌥V(기본)·⌃V·⌥⌘V·끔 / 윈도우 Alt+V·Ctrl+Shift+V·끔.
// 맥에서 ⌥V는 「√」 글자를 내므로 key 대신 code로 본다.
export const CLIP_OPEN_KEYS = IS_MAC ? [['alt', '⌥V'], ['ctrl', '⌃V'], ['altcmd', '⌥⌘V'], ['off', '끔']] : [['alt', 'Alt+V'], ['ctrlshift', 'Ctrl+Shift+V'], ['off', '끔']];
export const clipOpenKeyId = () => { const v = store.get(OPEN_KEY, 'alt'); return CLIP_OPEN_KEYS.some(([k]) => k === v) ? v : 'alt'; };
// 지금 여는 단축키 글자(끔이면 '').
export const clipOpenKey = () => { const id = clipOpenKeyId(); return id === 'off' ? '' : CLIP_OPEN_KEYS.find(([k]) => k === id)[1]; };
const isV = e => e.code === 'KeyV' || e.key === 'v' || e.key === 'V' || e.key === '√' || e.key === '◊';
export const isOpenClipKey = e => {
  if (!e || !isV(e)) return false;
  const id = clipOpenKeyId(), a = !!e.altKey, c = !!e.ctrlKey, m = !!e.metaKey, sh = !!e.shiftKey;
  if (id === 'alt') return a && !m && !c && !sh;
  if (id === 'ctrl') return c && !a && !m && !sh;
  if (id === 'altcmd') return a && m && !c && !sh;
  if (id === 'ctrlshift') return c && sh && !a && !m;
  return false;
};
// 12-11 A03·A04: 여는 키는 ⚙에서 고른 것 하나(기본 ⌥V). 하네스의 옛 ⇧⌘V는 뺐다.
const openKeyNote = () => clipOpenKey() ? ` (${clipOpenKey()})` : '';
// 속성(1.7.3 A안): 출처 대신 무엇인지. 아이콘은 16칸 선 그림.
const KIND_ICON = {
  img: '<rect x="2.5" y="3.5" width="11" height="9" rx="1"/><circle cx="6" cy="7" r="1.2"/><path d="m3 12 3.5-3 2 2 2-2 3 3"/>',
  obj: '<rect x="2.5" y="3.5" width="11" height="9" rx="1"/><path d="M9 6.5l3-2M12 4.5h-2"/>',
  graph: '<path d="M3 13V3M3 13h10M5 10c2-1 3-5 5-5s2 3 3 3"/>',
  eq: '<path d="M3 5h4M5 3v4M9.5 4.5l3 3M12.5 4.5l-3 3M3 11h4M9 10h4M9 12h4"/>',
  text: '<path d="M3.5 4h9M8 4v9"/>',
};
const KIND_NAME = { img: '이미지', obj: '객체', graph: '그래프' };
const kindOf = it => ['eq','text'].includes(it.kind) ? 'obj' : KIND_NAME[it.kind] ? it.kind : 'img';// 속성은 drawer.js clipKindFor가 객체로 정한다
const kindHtml = it => `<svg class="cbs-k" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${KIND_ICON[kindOf(it)]}</svg>${KIND_NAME[kindOf(it)]}`;
const kindSvg = k => `<svg class="cbs-k" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${KIND_ICON[k] || ''}</svg>`;
const readAsDataUrl = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
const sizeOf = src => new Promise(res => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.onerror = () => res([0, 0]); i.src = src; });
export async function clipAddFiles(files, source = '밖에서') {
  let n = 0;
  for (const f of [...files || []]) { if (!/^image\//.test(f.type)) continue; const src = await readAsDataUrl(f); const [w, h] = await sizeOf(src); await clipAdd({ src, name: (f.name || '그림').replace(/\.[a-z0-9]+$/i, ''), w, h, source }); n++; }
  return n;
}
// 띠 CSS는 같은 폴더의 css/clipboard-strip.css(5E_exam iframe에서도 같은 파일).
function ensureCss(doc) {
  if (doc.getElementById('cbs-css')) return;
  const l = doc.createElement('link'); l.id = 'cbs-css'; l.rel = 'stylesheet';
  try { l.href = new URL('../css/clipboard-strip.css?v=1.7.3-1201', import.meta.url).href; } catch { l.href = '/css/clipboard-strip.css?v=1.7.3-1201'; }
  doc.head.appendChild(l);
}

// 화면별 「넣기」 말(시안 1-2): 고른 화면에 넣을 자리가 있으면 그 자리의 말.
export const PUT_LABEL = { image: '캔버스에 넣기', exam: '이 문항에 넣기', hwp: '한글에 넣기', ai: 'AI 작업에 넣기', library: `복사 ${clipKey('⌘C')}` };

// 머리줄 단추. host 안 before 앞(없으면 맨 앞)에 붙인다. 이웃 단추와 같은 class를 받는다.
export function mountClipHeaderButton(host, { before = null, className = 'topbar-btn icon-btn', sep = false } = {}) {
  if (!host) return null;
  const doc = host.ownerDocument; ensureCss(doc);
  const b = doc.createElement('button'); b.type = 'button'; b.className = `${className} clip-hbtn`; b.dataset.clipHbtn = '';
  b.setAttribute('aria-label', '클립보드'); b.setAttribute('aria-pressed', 'false'); b.title = `클립보드${openKeyNote()}`;
  b.innerHTML = `${CLIP_ICON}<b class="clip-hbtn-n"></b>`;
  b.hidden = !clipHeaderButtonOn();
  host.insertBefore(b, before && before.parentNode === host ? before : host.firstChild);
  if (sep) { const s = doc.createElement('span'); s.className = 'clip-hsep'; s.setAttribute('aria-hidden', 'true'); b.after(s); }
  return b;
}

// 지금 화면이 받는 자리. hosts는 [{active(), label, accepts?(item), insert(item), context?}] — 앞의 것부터 active()인 것 하나를 쓴다.
// context(): 띠를 연 화면('image'·'library'·'ai'·'exam'·'hwp'). onAi(items, kind, placement): 「✦ AI로」. copyItem(item): ⧉ 맥 클립보드로.
export function mountClipboard(doc = document, { hosts = [], top, onToggle, followOS = null, title = '클립보드', context = () => 'image', onAi = null, copyItem = null } = {}) {
  // 5E_exam(iframe) 안에서는 띠를 따로 만들지 않고 위 문서의 띠를 쓴다 — 넣을 자리(문항 카드)만 위 띠에 알린다.
  const win = doc.defaultView;
  try {
    const parentClip = win.parent !== win ? win.parent.fiveEClipboard : null;
    if (parentClip?.addHosts) { parentClip.addHosts(hosts, 'exam'); return proxyClipboard(parentClip); }
  } catch { }
  ensureCss(doc);
  const el = doc.createElement('section'); el.className = 'cbs'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', title); el.tabIndex = -1;
  const paths={save:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',search:'M17 10A7 7 0 1 1 3 10a7 7 0 1 1 14 0M15 15l6 6',copy:'M9 9H21V21H9ZM15 6V3H3V15H6',zoom:'M17 10A7 7 0 1 1 3 10a7 7 0 1 1 14 0M15 15l6 6M6 10h8M10 6v8',del:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',star:'M12 2l3 6.5 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',add:'M4 13v4h13M13 13l4 4-4 4M20 4v8',sort:'M3 6h13M3 12h9M3 18h5M19 10v10m-3-3 3 3 3-3',grid:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',clear:'M6 6l12 12M6 18L18 6'};
  const icon = key => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
  const action = (key, label) => `<button type="button" data-cbs="${key}" aria-label="${label}">${icon(key)}<span>${label}</span></button>`;
  el.innerHTML = `<div class="cbs-head"><span class="cbs-t">${title==='클립보드'?'<span class="cbs-brand">clipboard</span>':E(title)}</span>
      <label class="cbs-search">${icon('search')}<input type="search" placeholder="기록 검색" aria-label="클립보드 검색" spellcheck="false"></label>
      <span class="cbs-filters" role="group" aria-label="종류 필터"><button type="button" class="cbs-fb" data-cbs-filter="img" data-kind="img" aria-pressed="false">${kindSvg('img')}이미지</button><button type="button" class="cbs-fb" data-cbs-filter="obj" data-kind="obj" aria-pressed="false">${kindSvg('obj')}객체</button><button type="button" class="cbs-fb" data-cbs-filter="graph" data-kind="graph" aria-pressed="false">${kindSvg('graph')}그래프</button></span><span class="cbs-sp"></span>
      <button type="button" class="cbs-ib" data-cbs="sort" aria-label="정렬 순서 변경" title="정렬 순서 변경">${icon('sort')}<span>최신순</span></button>
      <button type="button" class="cbs-ib" data-cbs="big" aria-label="크게 보기">${icon('grid')}</button>
      <button type="button" class="cbs-ib" data-cbs="strip" aria-label="띠 보기">띠 보기</button>
      <span class="cbs-cols" role="group" aria-label="열 수"><button type="button" class="cbs-cb" data-cbs-col="0" aria-pressed="true" title="자동">A</button><button type="button" class="cbs-cb" data-cbs-col="2" aria-pressed="false">2</button><button type="button" class="cbs-cb" data-cbs-col="3" aria-pressed="false">3</button><button type="button" class="cbs-cb" data-cbs-col="4" aria-pressed="false">4</button></span>
      <button type="button" class="cbs-ib" data-cbs="favorites" aria-label="즐겨찾기만 보기" title="즐겨찾기만 보기">${icon('star')}</button>
      <button type="button" class="cbs-ib" data-cbs="gear" aria-haspopup="menu" aria-expanded="false" aria-label="클립보드 설정" title="클립보드 설정">⚙</button>
      <button type="button" class="cbs-ib" data-cbs="close" aria-label="닫기" title="닫기 (Esc)">✕</button></div>
    <div class="cbs-body" role="listbox" aria-multiselectable="true" aria-label="클립보드 항목" tabindex="0"></div>
    <div class="cbs-grip" data-cbs="grip" title="끌어 내리면 크게 보기" aria-hidden="true"><i></i></div>
    <aside class="cbs-lanes" aria-label="AI로 보내기" hidden></aside>
    <div class="cbs-reveal" inert><div class="cbs-bar" role="group" aria-label="선택 도구">
      <b class="cbs-cnt"></b>${action('zoom','미리보기')}${action('copy','복사')}${action('save','이미지 저장')}${action('del','삭제')}
      <button type="button" data-cbs="put"></button>
      <button type="button" data-cbs="clear" aria-label="선택 해제" title="선택 해제">${icon('clear')}</button>
    </div></div>
    <div class="cbs-one" aria-hidden="true"><img alt=""><p></p></div>`;
  doc.body.appendChild(el);
  el.style.transition = 'none';// 처음 열 때까지 효과 없이 숨겨 둔다(WebKit에서 시작할 때 잠깐 보이는 계산이 Esc 층을 가로챘다).
  const gear = doc.createElement('div'); gear.className = 'cbs-menu'; gear.hidden = true; gear.setAttribute('role', 'menu'); doc.body.appendChild(gear);
  // 12-08(시안-클립보드 1·2): AI 창에서 크게 열면 가운데에 띄우고 바깥은 어둡게·흐리게. 바깥을 눌러도 닫지 않고, 끌면 상자로 고른다.
  const veil = doc.createElement('div'); veil.className = 'cbs-veil'; veil.setAttribute('aria-hidden', 'true'); doc.body.insertBefore(veil, el);
  const centered = () => open && big && ctx === 'ai';
  const syncVeil = () => { const on = centered(); if (on) veil.style.top = el.style.getPropertyValue('--cbs-top') || '57px'; veil.classList.toggle('show', on); el.classList.toggle('is-center', on); };
  const toast = doc.createElement('div'); toast.className = 'cbs-toast'; toast.setAttribute('role', 'status'); doc.body.appendChild(toast);
  // 12-13: 미리보기 tooltip
  const hoverTip = doc.createElement('div'); hoverTip.className = 'cbs-hover-tip'; hoverTip.innerHTML = '<img alt="">'; doc.body.appendChild(hoverTip);
  let hoverTimer = 0;
  const body = el.querySelector('.cbs-body'), search = el.querySelector('.cbs-search input'), one = el.querySelector('.cbs-one'), lanesEl = el.querySelector('.cbs-lanes');
  const allHosts = hosts.map(h => ({ ...h }));
  let open = false, big = false, ctx = 'image', items = [], sel = new Set(), focusId = null, anchorId = null, q = '', picking = null, pickOnce = null, oneIdx = -1, kindFilter = null, cols = 0;
  // 크게 보기 오른쪽 AI 칸: 모은 항목 id와 함께/따로.
  const lanes = { image: [], graph: [] }, lanePlace = { image: 'together', graph: 'together' };
  let hotLane = null;
  const counters = new Set();
  // iframe(5E_exam)이 알려 준 자리는 그 화면에서 열었을 때만 쓴다.
  const host = () => allHosts.find(h => { if (h.context && h.context !== ctx) return false; try { return h.active(); } catch { return false; } }) || null;
  const labelOf = h => typeof h.label === 'function' ? h.label() : h.label;
  let favorites = false, oldest = false;
  const visible = () => (oldest ? items.slice().reverse() : items).filter(i => (!favorites || i.pinned) && (!kindFilter || kindOf(i) === kindFilter) && (!q || `${i.name} ${fromLabel(i)} ${KIND_NAME[kindOf(i)]} ${i.text || ''}`.toLowerCase().includes(q.toLowerCase())) && (!picking?.kinds || picking.kinds.includes(i.kind)));
  // 넣기 말은 연 화면이 정한다(1.7.3 A안). 5E_exam 판 화면은 「판에 넣기」, 5E_image에서 객체화 창처럼 자리가 따로 있으면 그 자리 말.
  const chatTarget = () => !picking && !pickOnce && ctx !== 'library' && ctx !== 'ai' && harnessFront();
  const putLabel = () => chatTarget() ? '대화에 첨부' : pickOnce ? `${pickOnce.label}에 넣기` : picking ? (picking.label || '고르기') : ctx === 'library' ? PUT_LABEL.library
    : ctx === 'exam' ? (host() && labelOf(host()) === '판에 넣기' ? '판에 넣기' : PUT_LABEL.exam)
    : ctx === 'image' && host() ? labelOf(host()) : PUT_LABEL[ctx] || '넣기';

  // ── 머리줄 단추들(5E_image·라이브러리 비춤·AI 창) ──
  const buttons = () => [...doc.querySelectorAll('[data-clip-hbtn], .unilib-global-mirror')].filter(b => b.querySelector('.clip-hbtn-n'));
  const shownButton = () => buttons().filter(b => !b.hidden && b.getClientRects().length && b.closest('[hidden],[inert]') == null)
    .sort((a, b) => zOf(b) - zOf(a))[0] || null;
  const zOf = b => { for (let n = b; n && n !== doc.body; n = n.parentElement) { const z = parseInt(getComputedStyle(n).zIndex, 10); if (z > 0) return z; } return 0; };
  function harnessClipButton() {
    try {
      const frame = doc.querySelector('#harness-workspace iframe');
      return frame?.contentDocument?.querySelector('#bClip') || null;
    } catch { return null; }
  }
  function syncButtons() {
    // 12-07 머리줄 정리: 숫자가 커지면 할 일 개수처럼 보여 9를 넘으면 「9+」(전체 개수는 단추 말풍선에).
    const on = clipHeaderButtonOn(), n = items.length ? (items.length > 9 ? '9+' : String(items.length)) : '';
    // 12-02: 값이 다를 때만 쓴다 — 같은 값도 변경 기록을 남겨 hidden 관찰자(위)와 단축키 붙이기 관찰자를 다시 깨웠다.
    const title = `클립보드${items.length > 9 ? ` · ${items.length}개` : ''}${openKeyNote()}`, pressed = String(open);
    const side = harnessClipButton();
    if (side) {
      let badge = side.querySelector('.clip-hbtn-n');
      if (!badge) {
        badge = side.ownerDocument.createElement('span'); badge.className = 'clip-hbtn-n';
        side.appendChild(badge);
      }
      if (badge.textContent !== n) badge.textContent = n;
      badge.hidden = !items.length;
      side.setAttribute('aria-label', `클립보드 · ${items.length}개`);
    }
    for (const b of buttons()) { const badge = b.querySelector('.clip-hbtn-n'); if (badge.textContent !== n) badge.textContent = n; if (b.hidden !== !on) b.hidden = !on; if (b.matches('[data-clip-hbtn]') && b.getAttribute('aria-pressed') !== pressed) b.setAttribute('aria-pressed', pressed); if (b.title !== title) b.title = title; }
  }
  // 라이브러리는 5E_image 머리줄 단추를 비춰 그린다 — 다시 그린 뒤 배지·감춤을 맞춘다.
  // 12-01: 한 프레임에 한 번만 — hidden이 바뀔 때마다 rAF를 하나씩 걸지 않는다.
  let syncQueued = false;
  new MutationObserver(() => { if (syncQueued) return; syncQueued = true; requestAnimationFrame(() => { syncQueued = false; syncButtons(); }); }).observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  // 시작 화면·끌기 중에는 단추를 감춘다.
  const root = doc.documentElement;
  const syncHide = () => { const hide = !!doc.getElementById('start-screen') || dragging; if (root.hasAttribute('data-clip-hide') !== hide) root.toggleAttribute('data-clip-hide', hide); };
  let dragging = false, downAt = null;
  doc.addEventListener('pointerdown', e => { if (e.button === 0 && e.target.closest?.('#canvas, .canvas-wrap, svg#canvas')) downAt = [e.clientX, e.clientY]; }, true);
  doc.addEventListener('pointermove', e => { if (downAt && !dragging && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4) { dragging = true; syncHide(); } }, true);
  const up = () => { downAt = null; if (dragging) { dragging = false; syncHide(); } };
  doc.addEventListener('pointerup', up, true); doc.addEventListener('pointercancel', up, true);
  new MutationObserver(syncHide).observe(doc.body, { childList: true });
  syncHide();

  // ── 그리기 ──
  // 편집 가능 그림·그래프는 속성 글자가 은은하게 빛난다(1.7.3, 11-30 사용자).
  // 12-10 밤샘(N-07): 카드 아래 글이 종류뿐이라 「그림 · 방금」이 줄지어 서로 구별되지 않았다 → 카드마다 이름 한 줄.
  // 이름은 넣을 때 받은 것(없으면 출처·종류). 같은 이름이 여럿이면 넣은 순서대로 번호를 붙인다(가장 먼저 넣은 것이 1).
  let nameNo = new Map();
  const baseName = it => String(it.name || '').trim() || fromLabel(it) || KIND_NAME[kindOf(it)];
  function numberNames() {
    const count = new Map(), seen = new Map(); nameNo = new Map();
    for (const it of items) count.set(baseName(it), (count.get(baseName(it)) || 0) + 1);
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i], b = baseName(it); if (count.get(b) < 2) continue; const n = (seen.get(b) || 0) + 1; seen.set(b, n); nameNo.set(it.id, n); }
  }
  const cardName = it => nameNo.has(it.id) ? `${baseName(it)} ${nameNo.get(it.id)}` : baseName(it);
  const cardTitle = it => { const parts = [cardName(it)], from = fromLabel(it); if (from && !baseName(it).includes(from)) parts.push(from); if (it.w && it.h) parts.push(`${it.w}×${it.h}`); return parts.join(' · '); };
  const meta = it => `<span class="cbs-kind${kindOf(it) === 'obj' || kindOf(it) === 'graph' ? ' is-editable' : ''}">${kindHtml(it)}</span>${it.moving ? '<span class="cbs-mv">옮기는 중</span>' : ''}<small>${E(ago(it.at))}</small>`;
  function details(it) {
    const size = it.w && it.h ? `${it.w} × ${it.h}` : '';
    const src = it.src || '';
    const kb = src.startsWith('data:') && src.slice(0, 100).includes(';base64,')
      ? Math.max(1, Math.round((src.length - src.indexOf(',') - 1) * .75 / 1024)) : 0;
    return [size, kb && `${kb} KB`].filter(Boolean).join(' · ') || cardName(it);
  }
  const card = it => `<div class="cbs-card${focusId === it.id ? ' focus' : ''}" role="option" draggable="true" tabindex="-1" data-clp-id="${E(it.id)}" data-kind="${kindOf(it)}" aria-selected="${sel.has(it.id)}" aria-label="${E(cardName(it))}" aria-description="${E(cardTitle(it))}">
      <div class="cbs-im"><img src="${E(clipThumbSrc(it))}" alt="" loading="lazy"><span class="cbs-kind cbs-thumb-kind">${kindHtml(it)}</span></div>
      <div class="cbs-info"><b>${KIND_NAME[kindOf(it)]} · ${E(ago(it.at))}</b><small>${E(details(it))}</small>
        <button type="button" data-pin aria-label="즐겨찾기" aria-pressed="${!!it.pinned}">${icon('star')}</button></div>
      <div class="cbs-name">${E(cardName(it))}</div><div class="cbs-meta">${meta(it)}</div></div>`;
  const grip = el.querySelector('.cbs-grip i');
  function updateEdges() {
    const max = body.scrollWidth - body.clientWidth;
    body.classList.toggle('fade-start', body.scrollLeft > 1);
    body.classList.toggle('fade-end', max - body.scrollLeft > 1);
    const width = Math.min(body.clientWidth, Math.max(24, body.clientWidth ** 2 / (body.scrollWidth || 1)));
    grip.style.width = max > 0 ? `${width}px` : '40px';
    grip.style.transform = `translateX(${max > 0 ? body.scrollLeft / max * (body.clientWidth - width) : (body.clientWidth - 40) / 2}px)`;
  }
  let scrollTimer;
  body.addEventListener('scroll', () => {
    updateEdges();
    grip.classList.add('scrolling');
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => grip.classList.remove('scrolling'), 480);
  });
  new win.ResizeObserver(updateEdges).observe(body);
  body.addEventListener('wheel', e => {
    if (big || e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY) || body.scrollWidth <= body.clientWidth) return;
    e.preventDefault();
    body.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? body.clientWidth : 1);
  }, { passive: false });
  function draw() {
    numberNames();
    const list = visible();
    const ids = new Set(list.map(it => it.id));
    for (const id of sel) if (!ids.has(id)) sel.delete(id);
    if (!ids.has(focusId)) focusId = null;
    el.querySelector('[data-cbs="favorites"]').setAttribute('aria-pressed', String(favorites));
    el.querySelector('[data-cbs="sort"] span').textContent = oldest ? '오래된순' : '최신순';
    win.requestAnimationFrame(updateEdges);
    el.querySelector('[data-cbs="strip"]').setAttribute('aria-pressed', String(!big));
    el.querySelector('[data-cbs="big"]').setAttribute('aria-pressed', String(big));
    el.querySelector('[data-cbs="big"]').title = '크게 보기 (손잡이를 끌어 내려도 됨)';
    // 12-13: 종류 필터 동기화
    el.querySelectorAll('[data-cbs-filter]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cbsFilter === kindFilter)));
    // 12-13: 열 수 동기화
    el.querySelectorAll('[data-cbs-col]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.cbsCol) === cols)));
    for (const c of [2, 3, 4]) el.classList.toggle(`cols-${c}`, cols === c);
    drawLanes();
    if (!list.length) { body.innerHTML = `<div class="cbs-empty">${items.length ? '찾는 것이 없습니다' : `비어 있음 — 객체를 고르고 ${clipKey('⌘C')}로 복사하거나, 라이브러리에서 「클립보드에 복사」, 그림 파일을 여기로 끌어 오세요.`}</div>`; syncBar(); return; }
    const groups = []; for (const it of list) { const d = dayLabel(it.at); if (groups.at(-1)?.d !== d) groups.push({ d, list: [] }); groups.at(-1).list.push(it); }
    body.innerHTML = groups.map(g => `<div class="cbs-g"><div class="cbs-day"><div class="cbs-date">${E(g.d)} <span>${g.list.length}</span><span class="cbs-day-count"></span></div></div><div class="cbs-cards">${g.list.map(card).join('')}</div></div>`).join('');
    syncBar();
  }
  function syncSel() {
    body.querySelectorAll('.cbs-card').forEach(n => { n.setAttribute('aria-selected', String(sel.has(n.dataset.clpId))); n.classList.toggle('focus', n.dataset.clpId === focusId); });
    syncBar();
  }
  const chosen = () => sel.size ? visible().filter(i => sel.has(i.id)) : [];
  function syncBar() {
    syncLanes();
    const selected = chosen(), n = selected.length, put = el.querySelector('[data-cbs="put"]'), h = host();
    el.classList.toggle('multi', n > 1);
    for (const group of body.querySelectorAll('.cbs-g')) {
      const count = group.querySelectorAll('[aria-selected="true"]').length;
      group.querySelector('.cbs-day-count').textContent = count ? `${count}개 선택` : '';
    }
    el.classList.toggle('has-selection', n > 0);
    el.querySelector('.cbs-reveal').inert = !n;
    put.innerHTML = icon('add') + E(putLabel()) + '<kbd>↩</kbd>';
    // 접히는 동안 도구 모음의 폭과 표시 문구를 유지한다.
    if (n) {
      el.querySelector('.cbs-cnt').textContent = `${n}개 선택`;
      el.querySelector('[data-cbs="zoom"]').hidden = n !== 1;
    }
    el.querySelector('[data-cbs="copy"]').hidden = ctx === 'library' && !picking && !pickOnce;
    put.disabled = !n || (pickOnce ? n !== 1 || (pickOnce.accepts && !pickOnce.accepts(selected[0]))
      : !picking && !chatTarget() && ctx !== 'library' && (!h || (h.accepts && selected.some(i => !h.accepts(i)))));
    el.querySelector('[data-cbs="del"]').disabled = !n || !!picking;
    lanesEl.querySelectorAll('[data-lane-add]').forEach(b => { b.disabled = !n; b.textContent = n ? `고른 ${n}개 넣기` : '카드를 고르면 넣기'; });
  }
  // ── 크게 보기 오른쪽 줄: AI 이미지 · AI 그래프 칸 ──
  const LANE = { image: ['✦ AI 이미지', '그림을 AI로 다시 그리기'], graph: ['⌇ 그래프', '그래프 그림을 편집 가능한 그래프로'] };
  // 12-08(시안-클립보드 1): AI 이미지·그래프 창에서 열면 「AI로 보내기」 칸이 겹치는 놓기 자리라 뺀다.
  const lanesOn = () => big && ctx !== 'ai' && !picking && !pickOnce && typeof onAi === 'function';
  // 12-10 밤샘(N-08): 빈 점선 칸 두 개가 판을 열 때마다 폭의 1/4을 차지했다 — 보낼 카드가 있을 때만 편다
  // (카드를 골랐거나, 카드를 끄는 중이거나, 칸에 이미 모아 둔 것이 있을 때).
  let laneDrag = false, lanesShown = false;
  const lanesWanted = () => lanesOn() && (sel.size > 0 || laneDrag || lanes.image.length > 0 || lanes.graph.length > 0);
  const syncLanes = () => { if (lanesWanted() !== lanesShown) drawLanes(); };
  function drawLanes() {
    const on = lanesShown = lanesWanted(); lanesEl.hidden = !on; el.classList.toggle('has-lanes', on);
    if (!on) return;
    for (const k of Object.keys(lanes)) lanes[k] = lanes[k].filter(id => items.some(i => i.id === id));
    lanesEl.innerHTML = `<h4>AI로 보내기 <small>카드를 끌어 놓거나, 고른 뒤 넣기</small></h4>` + Object.keys(LANE).map(k => {
      const list = lanes[k].map(id => items.find(i => i.id === id)).filter(Boolean), [name, hint] = LANE[k];
      return `<div class="cbs-lane${list.length ? ' has' : ''}${hotLane === k ? ' hot' : ''}" data-lane="${k}">
        <div class="lt">${name}<small>${list.length ? `${list.length}장` : ''}</small></div>
        ${list.length ? `<div class="th">${list.map(it => `<span title="${E(it.name)} — 누르면 칸에서 빼기"><img src="${E(clipThumbSrc(it))}" alt=""><button type="button" data-lane-rm="${E(it.id)}" aria-label="${E(it.name)} 빼기">×</button></span>`).join('')}</div>` : `<div class="hint">${hint}</div>`}
        <button type="button" class="cbs-lane-add" data-lane-add></button>
        ${list.length > 1 ? `<div class="cbs-lseg" role="group" aria-label="보내는 방법"><button type="button" data-lane-place="together" aria-pressed="${lanePlace[k] === 'together'}">한 작업에 함께</button><button type="button" data-lane-place="separate" aria-pressed="${lanePlace[k] === 'separate'}">장마다 따로</button></div>` : ''}
        ${list.length ? `<button type="button" class="cbs-lane-go" data-lane-go>${name.slice(2)}로 시작 · ${list.length}장</button>` : ''}
      </div>`; }).join('');
  }
  function laneAdd(k, ids) { for (const id of ids) if (items.some(i => i.id === id) && !lanes[k].includes(id)) lanes[k].push(id); drawLanes(); syncBar(); }
  async function laneGo(k) {
    const list = lanes[k].map(id => items.find(i => i.id === id)).filter(Boolean); if (!list.length || typeof onAi !== 'function') return;
    const placement = list.length > 1 ? lanePlace[k] : 'separate';
    lanes[k] = []; setOpen(false);
    try { await onAi(list, k, placement); } catch (e) { say(e?.message || 'AI 작업으로 보내지 못했습니다', 4000, { err: true }); }
  }
  lanesEl.addEventListener('click', e => {
    const lane = e.target.closest('[data-lane]'); if (!lane) return; const k = lane.dataset.lane;
    const rm = e.target.closest('[data-lane-rm]'); if (rm) { lanes[k] = lanes[k].filter(id => id !== rm.dataset.laneRm); drawLanes(); syncBar(); return; }
    if (e.target.closest('[data-lane-add]')) { laneAdd(k, chosen().map(i => i.id)); return; }
    const place = e.target.closest('[data-lane-place]'); if (place) { lanePlace[k] = place.dataset.lanePlace; drawLanes(); syncBar(); return; }
    if (e.target.closest('[data-lane-go]')) void laneGo(k);
  });
  const dragHasClip = e => [...(e.dataTransfer?.types || [])].includes(CLIP_MIME);
  lanesEl.addEventListener('dragover', e => { const lane = e.target.closest('[data-lane]'); if (!lane || !dragHasClip(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    if (hotLane !== lane.dataset.lane) { hotLane = lane.dataset.lane; lanesEl.querySelectorAll('[data-lane]').forEach(n => n.classList.toggle('hot', n.dataset.lane === hotLane)); } });
  lanesEl.addEventListener('dragleave', e => { if (!lanesEl.contains(e.relatedTarget)) { hotLane = null; lanesEl.querySelectorAll('.hot').forEach(n => n.classList.remove('hot')); } });
  lanesEl.addEventListener('drop', e => { const lane = e.target.closest('[data-lane]'); if (!lane || !dragHasClip(e)) return; e.preventDefault(); droppedInLane = true; hotLane = null;
    const id = e.dataTransfer.getData(CLIP_MIME); laneAdd(lane.dataset.lane, sel.has(id) ? chosen().map(i => i.id) : [id]); });
  let droppedInLane = false;
  async function load() {
    try { items = await clipList(); } catch { items = []; }
    for (const id of [...sel]) if (!items.some(i => i.id === id)) sel.delete(id);
    if (focusId && !items.some(i => i.id === focusId)) focusId = null;
    if (!thumbing && items.some(i => typeof i.thumb !== 'string')) { thumbing = true; void clipEnsureThumbs(items).catch(() => {}).finally(() => { thumbing = false; }); }
  }
  let thumbing = false;
  async function refreshNow() { await load(); if (open) draw(); syncButtons(); counters.forEach(fn => { try { fn(items.length); } catch { } }); }
  // 12-01: 다시 읽기는 한 프레임에 한 번, 한 번에 하나씩 — 알림이 몰리면(여러 장 넣기·다른 창의 알림) 그때마다 원본까지 든 목록을
  // 통째로 읽고 다시 그렸다. 기다리는 동안 온 요청은 하나로 합치고, 읽는 중에 온 요청은 끝난 뒤 한 번 더 읽는다(낡은 목록이 나중에 덮지 않게).
  // 숨은 탭은 rAF가 멈추므로 60ms 뒤에는 그냥 한다.
  const nextFrame = () => new Promise(resolve => { let done = false; const go = () => { if (done) return; done = true; resolve(); }; requestAnimationFrame(go); setTimeout(go, 60); });
  let refreshQueued = null, refreshRunning = Promise.resolve();
  function refresh() {
    return refreshQueued ||= nextFrame().then(() => refreshRunning.catch(() => {})).then(() => { refreshQueued = null; return (refreshRunning = refreshNow()); });
  }
  onClipChange(() => void refresh());

  // ── 열고 닫기 ──
  function place() {
    // 띠는 누른 단추가 있는 머리줄 바로 아래로 — 5E_image·라이브러리·AI 창의 머리줄 높이가 다르다.
    const b = shownButton(), head = b?.closest('header, .app-shell-header, .unilib-header, .ai-head');
    let t = top != null && !head ? top : Math.round(head?.getBoundingClientRect().bottom ?? (typeof top === 'number' ? top : 57));
    // 12-10 밤샘(N-05): 하네스 첫 화면·대화 화면(도구 없음)에서는 본체 머리줄이 하네스 밑에 있다 — 하네스 본문 머리 줄 바로 아래로.
    if (root.classList.contains('harness-on') && !root.classList.contains('harness-tool')) {
      let hb = 0; try { const hd = doc.querySelector('#harness-workspace iframe')?.contentDocument;
        const h = [...(hd?.querySelectorAll('.main > .head') || [])].find(n => n.getClientRects().length && n.getBoundingClientRect().height > 0); hb = h ? Math.round(h.getBoundingClientRect().bottom) : 0; } catch { }
      t = hb > 0 && hb < 120 ? hb : 40;
    }
    el.style.setProperty('--cbs-top', `${t}px`);
  }
  let ctxWatch = 0;
  function setOpen(v, { context: c, asBig = false } = {}) {
    if (!v && pickOnce) { const p = pickOnce; pickOnce = null; p.cancel?.(); }
    if (!v && picking) { const p = picking; picking = null; p.resolve([]); }
    if (!v) { favorites = false; kindFilter = null; lastMulti = null; lanes.image = []; lanes.graph = []; hotLane = null; }
    const wasOpen = open;
    if (v) { ctx = c || (typeof context === 'function' ? context() : context) || 'image'; big = !!asBig; place(); el.style.transition = ''; }
    else { closeMenus(); one.classList.remove('show'); q = ''; search.value = ''; }
    open = v; el.classList.toggle('show', v); el.classList.toggle('big', v && big); syncVeil();
    // 넣어도 띠를 열어 두므로(11-30), 열린 채 화면이 바뀌면(그림↔출제↔조판, AI 창·라이브러리 열고 닫기) 닫는다 — 앞 화면에 넣지 않게.
    clearInterval(ctxWatch); ctxWatch = 0;
    if (v && typeof context === 'function') { const at = context(); ctxWatch = setInterval(() => { if (open && !picking && !pickOnce && context() !== at) setOpen(false); }, 400); }
    // 새로 열면 고른 것 없이 시작한다(시안 c1-open). 고르기 모드(pick)는 openBig이 따로 정한다.
    if (v) { if (!wasOpen && !picking) { sel = new Set(); focusId = null; anchorId = null; } draw(); void refresh(); requestAnimationFrame(() => body.focus({ preventScroll: true })); void followOS?.(); }
    syncButtons(); onToggle?.(v);
  }
  function cycleOpen() { if (!open) setOpen(true); else if (!big) setBig(true); else setOpen(false); }
  function setBig(v) { big = !!v; el.classList.toggle('big', big); syncVeil(); if (!big) closeMenus(); draw(); body.focus({ preventScroll: true }); }
  const say = (msg, ms = 2400, { err = false } = {}) => toastAt({ html: E(msg), err, ms });
  function toastAt({ html, err = false, ok = false, ms = 2000, anchor = null, bubble = false }) {
    toast.innerHTML = html; toast.classList.toggle('err', err); toast.classList.toggle('ok', ok || (!err && html.includes('✓'))); toast.classList.toggle('bubble', bubble);
    const b = anchor || shownButton(); const r = b?.getBoundingClientRect();
    const vw = doc.documentElement.clientWidth || 1200;
    toast.classList.add('show'); const w = toast.offsetWidth || 300;
    const cx = r ? r.left + r.width / 2 : vw - 220, x = Math.max(w / 2 + 8, Math.min(vw - w / 2 - 8, cx));
    // 알림은 머리줄 바로 아래(시안 c1-flyend: 머리줄 아래 10px), 말풍선은 누른 단추 위.
    const headBottom = b?.closest('header, .app-shell-header, .unilib-header, .ai-head')?.getBoundingClientRect().bottom;
    const y = anchor ? (bubble ? r.top - toast.offsetHeight - 8 : r.bottom + 8) : (headBottom ?? (r ? r.bottom : 57)) + 10;
    toast.style.setProperty('--cbs-tx', `${Math.round(x)}px`); toast.style.setProperty('--cbs-tt', `${Math.round(y)}px`);
    clearTimeout(toastAt.t); toastAt.t = setTimeout(() => toast.classList.remove('show'), ms);
  }
  const copiedHtml = label => `<b>✓ ${E(label || '복사됨')}</b><span class="sub">한글·PPT에서</span><kbd>${E(clipKey('⌘V'))}</kbd>${clipOpenKey() ? `<span class="sub">· 클립보드</span><kbd>${E(clipOpenKey())}</kbd>` : ''}`;
  // clip-copy.js가 쓰는 날아가기·알림(window.fiveEClipUi).
  const reduced = () => !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const ui = {
    toast: ({ ok, label, message }) => ok ? toastAt({ html: copiedHtml(label), ms: 2000 }) : toastAt({ html: `<b>복사하지 못했습니다</b><span>${E(message || '')}</span>`, err: true, ms: 5000 }),
    // 12-14: 짧은 얇은선 찰칵(flash)과 날아가기(fly)는 각각 독립 토글로 켤 수 있다.
    async fly(rect, pngPromise) {
      await refresh();
      const frame = doc.documentElement.classList.contains('harness-on') && doc.querySelector('#harness-workspace iframe');
      const side = frame ? harnessClipButton() : null;
      const b = side?.getClientRects().length && frame.getClientRects().length ? side : shownButton();
      runClipCopyMotion({ doc, rect, target: b, side, frame, pngPromise, reduced: reduced(), pop });
    },
  };
  // 단추가 톡 튀고 개수가 튄다.
  function pop(b) {
    if (!b || reduced()) return;
    if (b.id === 'bClip') {
      b.animate([{backgroundColor:'transparent'},{backgroundColor:'rgba(88,151,236,.30)',offset:.35},{backgroundColor:'transparent'}],{duration:500});
      b.querySelector('.clip-hbtn-n')?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.45)', offset: .4 }, { transform: 'scale(1)' }], { duration: 380 });
      return;
    }
    b.classList.remove('clip-bump'); void b.offsetWidth; b.classList.add('clip-bump'); setTimeout(() => b.classList.remove('clip-bump'), 500);
    b.querySelector('.clip-hbtn-n')?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.45)', offset: .4 }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
  }
  // 1.7.3(11-30 사용자): 클립보드에서 넣을 때의 날아가기(그림이 자리로 날아가며 커짐·자리 빛남)는 뺐다 — 그림이 먼저 생긴 뒤 날아와 겹쳐 보였다. 복사(들어가는) 모션만 남긴다.
  win.fiveEClipUi = ui;
  win.fiveEClipMotion = {
    flashOn: clipFlashOn, setFlashOn: setClipFlashOn,
    flyOn: clipFlyOn, setFlyOn: setClipFlyOn,
    get: getClipMotionPrefs, mount: mountClipMotionSettings,
  };
  installClipMotionSettings(doc);

  // ── 5E 안 ⌘V: 맨 앞 카드 우선 ──
  // 맨 앞 카드가 맥 클립보드에 있는 것과 같으면 원래 붙이기 길(5E 객체·⌘X 빼기 포함)에 맡긴다.
  // 다르면(라이브러리 자르기처럼 5E 클립보드에만 넣은 것) 붙이기를 가져와: 맥 클립보드에 더 새 그림이 있으면 먼저 카드로 받고(따라 넣기),
  // 가장 앞 카드를 지금 화면의 「넣기」로 넣는다(⌘X 것은 넣으면 빠짐). 설치판에서만 — 웹은 맥 클립보드가 더 새 것인지 알 수 없다.
  function takePaste(event, { editor = false } = {}) {
    if (!followOS || open || event.defaultPrevented) return false;
    const t = event.target;
    if (!editor && t?.closest?.('input,textarea,select,[contenteditable="true"],[contenteditable=""],.text-editor-overlay')) return false;
    // 맥 클립보드에 글이 있으면(방금 글을 복사함) 글 붙이기가 가장 새것 — 가져오지 않는다.
    const types = [...(event.clipboardData?.types || [])];
    let plain = ''; try { plain = event.clipboardData?.getData?.('text/plain') || ''; } catch { }
    const own5E = plain.startsWith('{"format":"5e-clipboard"');// 5E ⌘C가 함께 적는 객체 자료는 글로 보지 않는다
    if (!own5E && types.some(t => t === 'text/plain' || t === 'text/html' || t === 'text/rtf')) return false;
    const front = items[0]; if (!front || front.id === clipOsId()) return false;
    const c = typeof context === 'function' ? context() : context;
    if (c === 'library') return false;
    // AI 창: ⌘V는 원본이 빈 칸 위에서만(ai-panel.js가 판단·안내) — 거기가 아니면 맨 앞 카드를 넣지 않는다.
    if (c === 'ai' && typeof win.fiveEAiPasteTarget === 'function' && !win.fiveEAiPasteTarget()) return false;
    ctx = c; const h = host(); if (!h) return false;
    event.preventDefault(); event.stopImmediatePropagation();
    void (async () => {
      try { await followOS(); } catch { }
      await load();
      const it = items[0]; if (!it) return;
      ctx = c; const target = host(); if (!target || (target.accepts && !target.accepts(it))) { say('지금 화면에는 이 카드를 넣을 수 없습니다', 2600, { err: true }); return; }
      try { await target.insert(it); await clipConsume(it.id); say(`${String(labelOf(target)).replace(/에 넣기$|로 쓰기$/, '')}에 넣었습니다 · 클립보드 맨 앞 카드`); }
      catch (e) { say(e?.message || '넣지 못했습니다', 4000, { err: true }); }
    })();
    return true;
  }
  win.addEventListener('paste', event => { takePaste(event); }, true);

  // ── 넣기·복사·빼기 ──
  async function insert(list) {
    if (!list.length) return;
    if (picking) { const p = picking; picking = null; setOpen(false); p.resolve(list); return; }
    if (pickOnce) { const p = pickOnce, it = list[0]; if (p.accepts && !p.accepts(it)) return; pickOnce = null; setOpen(false);
      try { await p.fn(it); say(`${p.label}에 넣었습니다 · ${clipKey('⌘Z')}로 실행 취소`); await clipConsume(it.id); } catch (e) { say(e?.message || '넣지 못했습니다', 4000, { err: true }); } return; }
    if (chatTarget()) {
      setOpen(false);
      doc.dispatchEvent(new CustomEvent('5e:clip-to-chat', { detail: { ids: list.map(it => it.id) } }));
      return;
    }
    if (ctx === 'library') { await copySelection(list); return; }
    const h = host(); if (!h) { say('지금 화면에는 넣을 자리가 없습니다 — 원하는 칸으로 끌어 놓으세요', 3200, { err: true }); return; }
    let done = 0;
    // 1.7.3(11-30 사용자 「사진을 여러 개 넣을 수도 있는데 하나 넣었다고 닫히는 건 아닌 것 같다」): 띠는 넣어도 열어 둔다 — 이어서 다른 카드를 넣는다.
    // 크게 보기는 화면을 덮어 넣은 자리가 안 보이므로 전처럼 닫는다.
    // 12-08 사용자: AI 작업대에 여러 장을 한 번에 넣으면 클립보드를 닫는다(한 장은 이어서 넣도록 열어 둠).
    const keepOpen = !big && !(ctx === 'ai' && list.length > 1);
    if (!keepOpen) setOpen(false);
    // 여러 장을 한꺼번에 받는 자리(AI 레퍼런스·변환: 작업대 하나에 + 배치 묻기)는 한 번에 넘긴다. 0이면 취소.
    const many = list.filter(it => !h.accepts || h.accepts(it));
    if (many.length > 1 && typeof h.insertMany === 'function') {
      try { done = await h.insertMany(many); if (!done) return; for (const it of many) await clipConsume(it.id); }
      catch (e) { say(e?.message || '넣지 못했습니다', 4000, { err: true }); return; }
    } else for (const it of list) { if (h.accepts && !h.accepts(it)) continue;
      try { await h.insert(it); done++; await clipConsume(it.id); }
      catch (e) { say(e?.message || '넣지 못했습니다', 4000, { err: true }); return; } }
    if (done) { if (keepOpen && open) requestAnimationFrame(() => body.focus({ preventScroll: true })); say(`${String(labelOf(h)).replace(/에 넣기$|로 쓰기$/, '')}에 넣었습니다 · ${clipKey('⌘Z')}로 실행 취소`); }
  }
  async function copyOut(it) {
    if (!it) return;
    if (typeof copyItem === 'function') return copyItem(it);
    const { copyToClipboard } = await import('./clip-copy.js?v=1.7.0-four-session-integration');
    return copyToClipboard({ dataUrl: it.src, widthMm: it.mm?.w, heightMm: it.mm?.h, objects: it.objects || null, from: it.source, name: it.name, kind: it.kind, addToClip: false, canvasSize: !!it.canvasMm });
  }
  // ⧉: 동작 안에서 바로 쓴다(Safari). 이미 맥 클립보드에 있는 것도 다시 쓴다.
  async function copySelection(list) {
    if (!list.length) return;
    try {
      if (list.length === 1) {
        const result = await copyOut(list[0]);
        if (result === false || result?.osCopied === false) throw result?.error || new Error();
        const button = el.querySelector('[data-cbs="copy"]');
        toastAt({html:copiedHtml(),anchor:button?.getClientRects().length ? button : null,bubble:true});
        const drawer = await import('./drawer.js?v=1.7.0-four-session-integration');
        drawer.setClipOsId(list[0].id);
      } else {
        // 여러 장은 한 클립보드 항목에 각각의 그림을 담는다.
        if (!list.every(it => /^data:image\//.test(it.src))) throw new Error();
        const html = list.map(it => `<img src="${E(it.src)}" alt="${E(cardName(it))}">`).join('<br>');
        await win.navigator.clipboard.write([new win.ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }) })]);
        say(`${list.length}개를 서식 있는 문서용으로 복사했습니다`);
      }
    } catch { say('복사하지 못했습니다', 2400, { err: true }); }
  }
  async function removeChosen() { const ids = chosen().map(i => i.id); const list = visible(), at = list.findIndex(i => i.id === (focusId || ids[0]));
    if (!ids.length) return; await clipRemoveMany(ids); sel.clear(); const next = list.filter(i => !ids.includes(i.id))[Math.max(0, Math.min(at, list.length - ids.length - 1))]; focusId = next?.id || null; if (next) sel.add(next.id); draw(); }
  // ── 메뉴 ──
  function closeMenus() { gear.hidden = true; el.querySelector('[data-cbs="gear"]').setAttribute('aria-expanded', 'false'); }
  const sw = on => `<span class="cbs-sw" data-on="${on}" aria-hidden="true"></span>`;
  function openGear(btn) {
    const r = btn.getBoundingClientRect();
    gear.innerHTML = `<div class="c">클립보드 설정</div>
      <div class="c">여는 단축키 <small>다른 프로그램이 같은 키를 쓰면 바꾸세요</small></div>
      <div class="cbs-keys" role="radiogroup" aria-label="클립보드 여는 단축키">${CLIP_OPEN_KEYS.map(([k, t]) => `<button type="button" role="radio" aria-checked="${clipOpenKeyId() === k}" data-cbs-key="${k}">${E(t)}</button>`).join('')}</div>
      <button type="button" role="menuitemcheckbox" aria-checked="${clipHeaderButtonOn()}" data-cbs-set="button" class="on"><span>머리줄 단추 보이기<small>${clipOpenKey() ? `끄면 ${E(clipOpenKey())}로만 엽니다` : '단축키가 꺼져 있어 단추는 늘 보입니다'}</small></span>${sw(clipHeaderButtonOn())}</button>
      ${followOS ? `<button type="button" role="menuitemcheckbox" aria-checked="${clipFollowOn()}" data-cbs-set="follow"><span>${OS_NAME} 클립보드 그림도 받기</span>${sw(clipFollowOn())}</button>` : ''}
      <button type="button" role="menuitem" data-cbs-set="clear" class="danger"><span>모두 지우기…</span></button>`;
    gear.hidden = false; btn.setAttribute('aria-expanded', 'true');
    gear.style.top = `${Math.round(r.bottom + 6)}px`; const stripRight = el.getBoundingClientRect().right; gear.style.left = `${Math.round(Math.min(r.right + 64, stripRight - 28, (doc.documentElement.clientWidth || 1200) - 8) - gear.offsetWidth)}px`;
    gear.querySelector('button')?.focus({ preventScroll: true });
  }
  gear.addEventListener('click', async e => {
    const key = e.target.closest('[data-cbs-key]');
    if (key) { store.set(OPEN_KEY, key.dataset.cbsKey); if (!clipOpenKey()) store.set(BUTTON_KEY, '1'); syncButtons(); openGear(el.querySelector('[data-cbs="gear"]')); gear.querySelector(`[data-cbs-key="${key.dataset.cbsKey}"]`)?.focus({ preventScroll: true });
      say(clipOpenKey() ? `클립보드를 ${clipOpenKey()}로 엽니다` : '단축키를 껐습니다 · 머리줄 클립보드 단추로 엽니다'); return; }
    const b = e.target.closest('[data-cbs-set]'); if (!b) return; const k = b.dataset.cbsSet;
    if (k === 'button') { if (!clipOpenKey() && clipHeaderButtonOn()) { say('단축키가 꺼져 있어 단추를 감출 수 없습니다', 2400, { err: true }); return; }
      const on = !clipHeaderButtonOn(); store.set(BUTTON_KEY, on ? '1' : '0'); b.setAttribute('aria-checked', String(on)); b.querySelector('.cbs-sw').dataset.on = String(on); syncButtons(); say(on ? '머리줄에 클립보드 단추를 보입니다' : `머리줄 단추를 감춥니다 · ${clipOpenKey()}로 엽니다`); }
    else if (k === 'follow') { const on = !clipFollowOn(); store.set(FOLLOW_KEY, on ? '1' : '0'); b.setAttribute('aria-checked', String(on)); b.querySelector('.cbs-sw').dataset.on = String(on); if (on) void followOS?.(); }
    else if (k === 'clear') { closeMenus(); const { showConfirm } = await import('./ui-dialogs.js?v=1.7.0-four-session-integration');
      const n = items.length; if (!n) return;
      if (await showConfirm(`클립보드의 ${n}개를 모두 지웁니다. 되돌릴 수 없습니다.`, { title: '클립보드를 모두 지울까요?', okText: '모두 지우기', tone: 'danger', icon: 'trash' })) { await clipRemoveMany(items.map(i => i.id)); sel.clear(); focusId = null; } } });
  for (const m of [gear]) m.addEventListener('keydown', e => { const list = [...m.querySelectorAll('button')], i = list.indexOf(doc.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenus(); body.focus({ preventScroll: true }); } });

  // ── 고르기 ──
  // 고른 묶음 안의 카드를 두 번 누르면(더블클릭) 첫 클릭이 묶음을 풀어 버린다 — 풀기 전 묶음을 잠깐 기억해 더블클릭이 묶음째 넣게 한다.
  let lastMulti = null;
  // 카드가 고른 묶음(2장 이상) 안에 있으면 그 묶음 전체, 아니면 그 한 장.
  const groupFor = id => sel.size > 1 && sel.has(id) ? chosen() : null;
  function pickCard(id, e) {
    const list = visible().map(i => i.id);
    if (picking && !picking.multiple) { sel = new Set([id]); }
    else if (e?.shiftKey && anchorId && list.includes(anchorId)) { const a = list.indexOf(anchorId), b = list.indexOf(id); sel = new Set(list.slice(Math.min(a, b), Math.max(a, b) + 1)); }
    else if (e && (IS_MAC ? e.metaKey : e.ctrlKey)) { sel.has(id) ? sel.delete(id) : sel.add(id); anchorId = id; }
    else { if (sel.size > 1 && sel.has(id)) lastMulti = { ids: [...sel], at: Date.now() }; sel = new Set([id]); anchorId = id; }
    focusId = id; syncSel();
  }
  function moveFocus(d) {
    const list = visible(); if (!list.length) return;
    let i = list.findIndex(x => x.id === focusId);
    if (big && (d === 'up' || d === 'down')) { const c = body.querySelector('.cbs-card'); const per = c ? Math.max(1, Math.floor((body.clientWidth - 28 + 14) / (c.offsetWidth + 14))) : 1; i = i < 0 ? 0 : i + (d === 'down' ? per : -per); }
    else i = i < 0 ? 0 : i + (d === 'right' ? 1 : d === 'left' ? -1 : 0);
    const n = list[Math.max(0, Math.min(list.length - 1, i))]; focusId = n.id; sel = new Set([n.id]); anchorId = n.id; syncSel();
    body.querySelector(`[data-clp-id="${CSS.escape(n.id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function showOne(i) { const list = visible(); if (!list.length) return; oneIdx = (i + list.length) % list.length; const it = list[oneIdx];
    one.querySelector('img').src = it.src; one.querySelector('p').textContent = `${it.name} · ${fromLabel(it)} · ${ago(it.at)} — ← → 넘기기 · Space·Esc 돌아가기`; one.classList.add('show'); }

  // 12-07 밤(사용자 「끌어서 여러 그림을 고르고 싶다」): 빈 곳(카드 사이·옆 여백)에서 끌면 상자로 고른다(Finder와 같음).
  // 카드 위에서 끄는 것은 지금처럼 꺼내기(끌어 놓기). ⌘(윈도우 Ctrl)·⇧를 누른 채 끌면 지금 고른 것에 더한다.
  // 빈 곳을 그냥 누르면(끌지 않음) 고른 것을 푼다. 크게 보기에서 위·아래 끝으로 끌면 저절로 넘겨 본다.
  body.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('.cbs-card, button, input, a') || (picking && !picking.multiple)) return;
    const r0 = body.getBoundingClientRect();
    if (e.clientX > r0.left + body.clientWidth || e.clientY > r0.top + body.clientHeight) return; // 스크롤 막대
    marquee(e);
  });
  // 흐린 바깥에서 눌러 끌어도 클립보드 안 빈 곳과 같다(시안-클립보드 2). 그냥 누르면 고른 것만 풀고 「닫으려면 Esc 또는 ✕」를 처음 몇 번 보인다.
  const HINT_KEY = 'fiveE.clip.outsideHint';
  veil.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !centered()) return;
    closeMenus();
    let n = 0; try { n = Number(win.localStorage?.getItem(HINT_KEY)) || 0; } catch { }
    if (n < 3) { try { win.localStorage?.setItem(HINT_KEY, String(n + 1)); } catch { } toastAt({ html: '닫으려면 <kbd>Esc</kbd> 또는 <kbd>✕</kbd>', ms: 1800, anchor: el.querySelector('.cbs-bar'), bubble: true }); }
    if (picking && !picking.multiple) { e.preventDefault(); return; }
    marquee(e);
  });
  function marquee(e) {
    e.preventDefault();
    const add = e.shiftKey || (IS_MAC ? e.metaKey : e.ctrlKey);
    const base = add ? new Set(sel) : new Set();
    const start = { x: e.clientX, y: e.clientY + body.scrollTop, sx: body.scrollLeft };
    let last = { x: e.clientX, y: e.clientY }, moved = false, frame = 0;
    const box = doc.createElement('div'); box.className = 'cbs-marquee';
    const update = () => {
      const y0 = start.y - body.scrollTop, x0 = start.x - (body.scrollLeft - start.sx);
      const L = Math.min(x0, last.x), T = Math.min(y0, last.y), R = Math.max(x0, last.x), B = Math.max(y0, last.y);
      Object.assign(box.style, { left: `${L}px`, top: `${T}px`, width: `${R - L}px`, height: `${B - T}px` });
      const next = new Set(base);
      body.querySelectorAll('.cbs-card').forEach(n => { const c = n.getBoundingClientRect(); if (c.right > L && c.left < R && c.bottom > T && c.top < B) next.add(n.dataset.clpId); });
      sel = next; syncSel();
    };
    const tick = () => {
      frame = 0; if (!moved) return;
      const r = body.getBoundingClientRect(), edge = 36;
      const dy = last.y < r.top + edge ? -14 : last.y > r.bottom - edge ? 14 : 0;
      if (big && dy) { body.scrollTop += dy; update(); frame = requestAnimationFrame(tick); }
    };
    const move = ev => {
      last = { x: ev.clientX, y: ev.clientY };
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      if (!moved) { moved = true; doc.body.append(box); }
      update(); if (!frame) frame = requestAnimationFrame(tick);
    };
    const up = () => {
      body.removeEventListener('pointermove', move); body.removeEventListener('pointerup', up); body.removeEventListener('pointercancel', up);
      cancelAnimationFrame(frame); box.remove();
      if (!moved) { if (!add && sel.size) { sel = new Set(); syncSel(); } return; }
      const list = visible().map(i => i.id).filter(id => sel.has(id));
      if (list.length) { focusId = list[0]; anchorId = list[0]; syncSel(); }
      body.focus({ preventScroll: true });
    };
    try { body.setPointerCapture?.(e.pointerId); } catch { }
    body.addEventListener('pointermove', move); body.addEventListener('pointerup', up); body.addEventListener('pointercancel', up);
  }

  body.addEventListener('click', e => {
    const c = e.target.closest('.cbs-card'); if (!c) return; const id = c.dataset.clpId, it = items.find(i => i.id === id); if (!it) return;
    if (e.detail > 1) return; // 더블클릭 두 번째 눌림으로 선택을 다시 바꾸지 않는다.
    if (e.target.closest('[data-pin]')) { void clipPin(id); return; }
    if (!big && !picking && !pickOnce && e.detail === 1 && sel.size === 1 && sel.has(id) && !e.shiftKey) { clearSelection(); return; }
    if (pickOnce) { void insert([it]); return; }
    lastMulti = null;
    pickCard(id, e);
  });
  body.addEventListener('dblclick', e => { const c = e.target.closest('.cbs-card'); if (!c || e.target.closest('button')) return; const it = items.find(i => i.id === c.dataset.clpId); if (!it) return;
    if (!pickOnce && lastMulti && lastMulti.ids.includes(it.id) && Date.now() - lastMulti.at < 800) { sel = new Set(lastMulti.ids); lastMulti = null; syncSel(); void insert(chosen()); return; }
    void insert([it]); });
  let dragOut = false, dragMany = false;
  // 끌 때 접힌 띠에 보일 「어디에 놓는지」(12-11 A04: 하네스 대화 입력칸·image 캔버스로도 끌어 놓는다).
  const harnessOn = () => root.classList.contains('harness-on');
  const harnessFront = () => harnessOn() && !root.classList.contains('harness-tool');
  const dragHint = () => ctx === 'ai' ? '끌어서 작업 목록(장마다) 또는 원본 칸(한 작업대에 모두)에 놓으세요 · Esc 취소'
    : harnessFront() ? '끌어서 대화 입력칸(다음 말에 붙이기)이나 시험지 그림 칸에 놓으세요 · Esc 취소'
    : ctx === 'image' ? (harnessOn() ? '끌어서 캔버스나 왼쪽 대화 입력칸에 놓으세요 · Esc 취소' : '끌어서 캔버스에 놓으세요 · Esc 취소')
    : '끌어서 넣을 자리에 놓으세요 · Esc 취소';
  const watchDragOut = ev => { if (dragOut) return; const r = el.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) { dragOut = true; el.classList.add('is-dragging-out'); } };
  body.addEventListener('dragstart', e => { const c = e.target.closest?.('.cbs-card'); if (!c) return; droppedInLane = false;
    // 1.7.3(사용자 11-30 「클립보드에서 끌기가 안 된다」): 크게 보기는 화면을 덮어 놓을 곳이 없었다 — 끄는 동안 창을 흐리게 하고 끌기를 아래(캔버스·카드·문서)로 통과시킨다(AI 칸은 그대로 받음).
    // 12-01(사용자 「AI 칸으로 끌려는데 바로 밖으로 나가는 동작이 된다」): 끄는 동안은 창을 그대로 두고(카드·AI 칸이 보임),
    // 포인터가 창 밖으로 나갈 때(예: 위 머리줄로 끌어 올림)만 투명하게 해 캔버스·문서에 놓게 한다.
    if (big) { dragOut = false; doc.addEventListener('dragover', watchDragOut, true); }
    if (big && lanesOn()) { laneDrag = true; setTimeout(() => { if (laneDrag) syncLanes(); }, 0); } // N-08: 끄는 동안 AI 칸을 놓을 자리로 편다(끌기가 시작된 뒤에)
    // 12-07 시안(남은시안 4번): 띠는 끄는 동안 한 줄로 접어 아래 작업 목록·원본 칸이 보이게 한다(끌기가 시작된 뒤에 접어야 끌기가 끊기지 않는다).
    // 놓을 수 있는 칸의 점선은 문서 표시(five-clip-dragging)로 그린다(css/ai-layout-fit.css).
    doc.documentElement.classList.add('five-clip-dragging');
    // 12-08 사용자 「끌어서 내보내면 클립보드는 안 보여야」: AI 창에서는 띠도 접지 않고 통째로 숨긴다(아래 줄 is-drag-hidden).
    if (!big && ctx !== 'ai') setTimeout(() => { if (doc.documentElement.classList.contains('five-clip-dragging')) el.classList.add('is-drag-collapsed'); }, 0); // 바로 끝난 끌기면 접지 않는다
    // 12-07 밤(사용자 「끌어서 넣을 때 클립보드가 안 보여야 하는데 흐리게 보인다」): AI 창 위 크게 보기는 놓을 곳(작업 목록·원본 칸)이
    // 창 밑에 있으므로, 끌기가 시작되면 창을 통째로 숨겨 끌기를 아래로 통과시킨다. 다른 화면은 창 밖으로 나갈 때 숨긴다(is-dragging-out).
    // 12-11 A04: 하네스 첫 화면(대화) 위 크게 보기도 놓을 곳(대화 입력칸·그림 칸)이 창 밑에 있다 — AI 창처럼 통째로 숨긴다.
    if (ctx === 'ai' || (big && harnessFront())) setTimeout(() => { if (doc.documentElement.classList.contains('five-clip-dragging')) el.classList.add('is-drag-hidden'); }, 0);
    el.querySelector(".cbs-head").dataset.dragHint = dragHint();
    e.dataTransfer.setData(CLIP_MIME, c.dataset.clpId); dragMany = !!groupFor(c.dataset.clpId); doc.dispatchEvent(new CustomEvent('5e:clip-drag', { detail: { count: groupFor(c.dataset.clpId)?.length || 1 } }));
    // 고른 묶음 안의 카드를 끌면 고른 것 모두를 싣는다(받는 곳: 캔버스·AI 창). CLIP_MIME에는 끈 카드 하나 — 한 장만 받는 곳은 그대로.
    { const g = groupFor(c.dataset.clpId); if (g) e.dataTransfer.setData(CLIP_IDS_MIME, JSON.stringify([c.dataset.clpId, ...g.map(i => i.id).filter(x => x !== c.dataset.clpId)])); }
    e.dataTransfer.effectAllowed = 'copy'; const img = c.querySelector('img'); if (img) e.dataTransfer.setDragImage(img, 20, 20); });
  // 띠 밖(캔버스·문서)에 놓으면 닫고, 오른쪽 AI 칸에 놓았으면 그대로 둔다.
  body.addEventListener('dragend', e => { hotLane = null; if (laneDrag) { laneDrag = false; setTimeout(syncLanes, 0); } doc.dispatchEvent(new CustomEvent('5e:clip-drag', { detail: { count: 0 } })); doc.documentElement.classList.remove('five-clip-dragging'); el.classList.remove('is-drag-collapsed', 'is-drag-hidden'); doc.removeEventListener('dragover', watchDragOut, true); dragOut = false; el.classList.remove('is-dragging-out'); if (droppedInLane) { droppedInLane = false; return; } const dropped = e.dataTransfer?.dropEffect !== 'none'; if (dropped && (big || (ctx === 'ai' && dragMany))) setOpen(false); dragMany = false; });// 12-08: AI 창에 여러 장을 끌어 넣으면 닫음// 띠는 끌어 놓아도 열어 둔다(여러 장 넣기)
  body.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  body.addEventListener('drop', async e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); const n = await clipAddFiles(e.dataTransfer.files); say(n ? `그림 ${n}개를 클립보드에 넣었습니다` : '그림 파일만 넣을 수 있습니다', 2400, { err: !n }); });
  function clearSelection() {
    sel.clear(); focusId = anchorId = lastMulti = null;
    syncSel(); body.focus({ preventScroll: true });
  }
  // 12-13: 카드 미리보기 (마우스 올리면 커진 그림)
  body.addEventListener('pointerenter', e => {
    const c = e.target.closest?.('.cbs-card'); if (!c || big) return;
    const it = items.find(i => i.id === c.dataset.clpId); if (!it) return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      hoverTip.querySelector('img').src = it.src || clipThumbSrc(it);
      const r = c.getBoundingClientRect();
      const tipW = 290, tipH = 220;
      const x = Math.min(r.right + 8, (doc.documentElement.clientWidth || 1200) - tipW - 8);
      const y = Math.max(8, Math.min(r.top, (doc.documentElement.clientHeight || 800) - tipH - 8));
      Object.assign(hoverTip.style, { left: `${Math.round(x)}px`, top: `${Math.round(y)}px` });
      hoverTip.classList.add('show');
    }, 320);
  }, true);
  body.addEventListener('pointerleave', e => {
    if (e.target.closest?.('.cbs-card') || e.target === body) { clearTimeout(hoverTimer); hoverTip.classList.remove('show'); }
  }, true);
  search.addEventListener('input', () => { q = search.value.trim(); draw(); });
  el.addEventListener('click', e => { const b = e.target.closest('[data-cbs]'); if (!b) return; const k = b.dataset.cbs;
    if (k === 'close') setOpen(false);
    else if (k === 'big') { if (!big) setBig(true); }
    else if (k === 'strip') { if (big) setBig(false); }
    else if (k === 'clear') clearSelection();
    else if (k === 'zoom') showOne(visible().findIndex(it => sel.has(it.id)));
    else if (k === 'copy') void copySelection(chosen());
    else if (k === 'save') void (async () => { try { for (const item of chosen()) await saveClipboardImage(item, doc); } catch (error) { say(error.message, 2400, {err:true}); } })();
    else if (k === 'sort') { oldest = !oldest; draw(); body.scrollLeft = 0; }
    else if (k === 'favorites') { favorites = !favorites; draw(); body.scrollLeft = 0; }
    else if (k === 'grip') setBig(!big);
    else if (k === 'gear') { if (gear.hidden) { closeMenus(); openGear(b); } else closeMenus(); }
    else if (k === 'put') void insert(chosen());
    else if (k === 'del') void removeChosen(); });
  // 12-13: 종류 필터 단추
  el.addEventListener('click', e => { const fb = e.target.closest('[data-cbs-filter]'); if (!fb) return;
    const k = fb.dataset.cbsFilter; kindFilter = kindFilter === k ? null : k; draw(); body.scrollLeft = 0; });
  // 12-13: 열 수 단추
  el.addEventListener('click', e => { const cb = e.target.closest('[data-cbs-col]'); if (!cb) return;
    cols = Number(cb.dataset.cbsCol) || 0; draw(); });
  // 손잡이를 끌어 내리면 크게 보기
  el.querySelector('.cbs-grip').addEventListener('pointerdown', e => { if (e.button !== 0) return; e.preventDefault(); const y0 = e.clientY; let done = false;
    const mv = ev => { if (!done && ev.clientY - y0 > 36) { done = true; setBig(true); } };
    const end = () => { doc.removeEventListener('pointermove', mv, true); doc.removeEventListener('pointerup', end, true); };
    doc.addEventListener('pointermove', mv, true); doc.addEventListener('pointerup', end, true); });
  // 띠 바깥을 누르면 닫는다(머리줄 단추·메뉴·확인 창은 빼고).
  doc.addEventListener('pointerdown', e => {
    if (!open) return; const t = e.target;
    if (el.contains(t) || gear.contains(t) || t.closest?.('[data-clip-hbtn], .unilib-global-mirror, .cd-overlay, .modal-overlay.cd-overlay, dialog[open]')) { if (!gear.contains(t) && !t.closest?.('[data-cbs="gear"]')) closeMenus(); return; }
    if (centered()) return; // 바깥 흐림이 받는다 — 닫지 않음(Esc·✕·단추·⌥V로만)
    setOpen(false);
  }, true);

  // ── 키 ──
  const typing = t => !!t?.closest?.('input:not([type=checkbox]):not([type=radio]):not([type=button]),textarea,select,[contenteditable="true"],[contenteditable=""]');
  function onKey(e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (isOpenClipKey(e)) {
      // 캔버스 글 상자에서 글을 쓰는 중이면 ⌥V는 글자(√)로 둔다.
      if (e.target?.closest?.('.text-editor-overlay') && e.altKey && !e.metaKey) return;
      // 1.7.3(사용자 12-01 「크게 보기 단축키」): 한 번 = 띠, 띠가 열린 채 한 번 더 = 크게 보기, 크게 보기에서 한 번 더 = 닫기(Esc도 닫기).
      e.preventDefault(); e.stopImmediatePropagation(); cycleOpen(); return;
    }
    if (!open || doc.querySelector('.cd-overlay:not([hidden]), .ai-mp')) return; // .ai-mp: 여러 장 배치 묻는 창(js/ai-multi-place.js)
    if (!gear.hidden) { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeMenus(); body.focus({ preventScroll: true }); } return; }
    const mod = IS_MAC ? e.metaKey : e.ctrlKey;
    if (one.classList.contains('show')) { e.preventDefault(); e.stopImmediatePropagation();
      if (e.key === 'Escape' || e.key === ' ') one.classList.remove('show'); else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') showOne(oneIdx + (e.key === 'ArrowRight' ? 1 : -1)); return; }
    if (e.target === search) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (search.value) { search.value = ''; q = ''; draw(); } else body.focus({ preventScroll: true }); }
      else if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); body.focus({ preventScroll: true }); if (!focusId) moveFocus('right'); }
      return; }
    // 띠 밖 입력칸(예: AI 창 글칸)에 있을 때는 Esc만 받는다.
    const inside = el.contains(e.target) || e.target === doc.body || e.target === doc.documentElement;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setOpen(false); return; }
    if (!inside && typing(e.target)) return;
    if (!inside && !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' ', 'Backspace', 'Delete'].includes(e.key) && !(mod && /^[ac]$/i.test(e.key))) return;
    const k = e.key;
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if ((k === 'Enter' || k === ' ') && e.target.closest?.('button')) return;
    if (k === 'ArrowRight' || k === 'ArrowLeft' || k === 'ArrowUp' || k === 'ArrowDown') { stop(); moveFocus({ ArrowRight: 'right', ArrowLeft: 'left', ArrowUp: 'up', ArrowDown: 'down' }[k]); return; }
    if (k === 'Enter') { stop(); const list = chosen().length ? chosen() : items.filter(i => i.id === focusId); void insert(list); return; }
    if (k === ' ') { stop(); const list = visible(); showOne(Math.max(0, list.findIndex(i => i.id === focusId))); return; }
    if (k === 'Backspace' || k === 'Delete') { stop(); if (!picking) void removeChosen(); return; }
    if (mod && /^a$/i.test(k)) { stop(); sel = new Set(visible().map(i => i.id)); syncSel(); return; }
    if (mod && /^c$/i.test(k)) { stop(); void copySelection(chosen().length ? chosen() : visible().filter(i => i.id === focusId)); return; }
    // 글자를 치면 검색칸으로. 그 키가 뒤 그림 단축키(F 그래프·T 글상자·E 자르기…)로도 실행되지 않게 여기서 멈춘다 —
    // 기본 동작은 막지 않으므로 글자는 검색칸에 그대로 들어간다(F075).
    if (/^[^\s]$/.test(k) && !mod && !e.altKey && inside) { search.focus(); e.stopImmediatePropagation(); }
  }
  win.addEventListener('keydown', onKey, true);
  // 편집기 iframe(5E_hwp·5E_exam)의 ⌥V도 받는다 — iframe의 키는 위 문서로 올라오지 않는다.
  const watchFrame = f => { try { const d = f.contentDocument; if (!d || d.__fiveEClipKeys) return; d.__fiveEClipKeys = true; d.addEventListener('keydown', e => { if (isOpenClipKey(e) && !e.isComposing) { e.preventDefault(); e.stopImmediatePropagation(); cycleOpen(); } else if (open && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setOpen(false); } }, true); } catch { } };
  const watchFrames = () => doc.querySelectorAll('iframe').forEach(f => { watchFrame(f); if (!f.__fiveEClipLoad) { f.__fiveEClipLoad = true; f.addEventListener('load', () => { watchFrame(f); f.contentDocument?.querySelectorAll('iframe').forEach(g => { watchFrame(g); g.addEventListener('load', () => watchFrame(g)); }); }); } f.contentDocument?.querySelectorAll?.('iframe').forEach(watchFrame); });
  // 12-01: 화면이 바뀔 때마다 문서 전체에서 iframe을 훑지 않는다 — iframe(또는 iframe을 품은 것)이 새로 붙었을 때만, 한 프레임에 한 번.
  const bringsFrame = node => node.nodeType === 1 && (node.tagName === 'IFRAME' || (node.firstElementChild && node.querySelector('iframe')));
  let framesQueued = false;
  new MutationObserver(records => {
    // 12-02: 캔버스 장면을 다시 그린 기록(노드 수백 개)에는 iframe이 없다 — 훑지 않는다.
    if (framesQueued || !withoutCanvasRecords(records).some(r => [...r.addedNodes].some(bringsFrame))) return;
    framesQueued = true; requestAnimationFrame(() => { framesQueued = false; watchFrames(); });
  }).observe(doc.body, { childList: true, subtree: true });
  watchFrames();
  // 공통 Esc 처리기가 닫기 단추를 대신 누르지 않게 직접 등록.
  registerEscapeLayer(el, () => { if (one.classList.contains('show')) { one.classList.remove('show'); return; } setOpen(false); });
  // 12-10 밤샘(N-04): 클립보드는 어느 화면에서든 이 띠 하나 — 하네스(assets/harness)의 클립보드 단추·키는 이 문서 window에
  // '5e:clipboard-toggle'을 쏜다. detail.open(true/false)이 있으면 그대로, 없으면 열고/닫기.
  win.addEventListener('5e:clipboard-toggle', e => { const want = typeof e.detail?.open === 'boolean' ? e.detail.open : !open; if (want !== open) setOpen(want); });
  void refresh();

  const api = {
    open: (o = {}) => setOpen(true, o), close: () => setOpen(false), toggle: (o = {}) => setOpen(!open, o), isOpen: () => open,
    openBig: ({ pick = null, context: c, select = null } = {}) => { picking = pick; if (pick) { sel.clear(); q = ''; search.value = ''; } setOpen(true, { context: c, asBig: true });
      // 라이브러리 「AI 이미지/그래프」: 넣은 그림을 골라 둔 채 크게 열어 오른쪽 AI 칸에서 갈 곳을 고르게 한다.
      if (select?.length) { sel = new Set(select); focusId = select[0]; anchorId = select[0]; void refresh().then(() => { sel = new Set(select.filter(id => items.some(i => i.id === id))); draw(); }); } },
    el, say, hosts: allHosts, activeHost: host,
    addHosts: (list, context) => { for (const h of list || []) allHosts.unshift({ ...h, context }); },
    // 가져오기 자리의 「클립보드에서」: 크게 보기를 고르기 모드로 열어 고른 항목을 돌려준다.
    pick: ({ kinds = ['img', 'graph', 'obj'], multiple = false, label = '고르기' } = {}) => new Promise(resolve => { api.openBig({ pick: { kinds, multiple, label, resolve } }); }),
    onCount: fn => { counters.add(fn); fn(items.length); }, refresh,
    sync: () => { if (open) syncBar(); },
    // 한 번 누르면 바로 넣는 고르기: label = 「자료 칸 (나)」, fn(item) 넣기, cancel() 닫히면.
    pickInto: (label, fn, { cancel = null, accepts = null } = {}) => { if (pickOnce) { const p = pickOnce; pickOnce = null; p.cancel?.(); } pickOnce = { label, fn, cancel, accepts }; if (open) draw(); else setOpen(true); },
    syncButtons, toastAt, copiedHtml, openKey: clipOpenKey, isOpenKey: isOpenClipKey,
    // 다른 문서(5E_hwp 편집기 틀)의 붙이기도 같은 규칙으로: 가져왔으면 true.
    takePaste: (event, opts) => takePaste(event, opts),
  };
  return api;
}

// 12-14: 짧은 얇은선 찰칵(flash)과 날아가기(fly)를 각각 독립적으로 실행한다.
export function runClipCopyMotion({ doc, rect, target: b, side = null, frame = null, pngPromise = null, reduced = false, pop = () => {} }) {
  if (!rect || !(rect.width > 0) || reduced) { pop(b); return { flashed: false, flew: false }; }
  const doFlash = clipFlashOn();
  const doFly = clipFlyOn();
  if (doFlash) {
    const f = doc.createElement('div'); f.className = 'cbs-flash';
    Object.assign(f.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    doc.body.appendChild(f);
    f.animate([
      { opacity: 0, transform: 'scale(1.015)' },
      { opacity: 1, transform: 'scale(1)', offset: .25 },
      { opacity: 0, transform: 'scale(.995)' }
    ], { duration: 220, easing: 'ease-out', fill: 'forwards' }).onfinish = () => f.remove();
  }
  if (!doFly) { pop(b); return { flashed: doFlash, flew: false }; }
  if (!b) return { flashed: doFlash, flew: false };
  const w = Math.min(rect.width, 420), h = Math.min(rect.height, 320);
  const g = doc.createElement('div'); g.className = 'cbs-ghost'; const img = doc.createElement('img'); g.appendChild(img);
  Object.assign(g.style, { left: `${rect.left + (rect.width - w) / 2}px`, top: `${rect.top + (rect.height - h) / 2}px`, width: `${w}px`, height: `${h}px`, opacity: '0' });
  doc.body.appendChild(g);
  const ready = Promise.resolve(pngPromise).then(r => { if (r?.bytes) img.src = URL.createObjectURL(new Blob([r.bytes], { type: 'image/png' })); }).catch(() => {});
  const done = Promise.race([ready, new Promise(res => setTimeout(res, 350))]).then(() => {
    const br = b.getBoundingClientRect(), offset = b === side ? frame.getBoundingClientRect() : { left: 0, top: 0 };
    const sx = b === side ? offset.width / frame.offsetWidth : 1, sy = b === side ? offset.height / frame.offsetHeight : 1;
    const cx = offset.left + (br.left + br.width / 2 + (b === side ? frame.clientLeft : 0)) * sx - (rect.left + rect.width / 2), cy = offset.top + (br.top + br.height / 2 + (b === side ? frame.clientTop : 0)) * sy - (rect.top + rect.height / 2), k = Math.max(.06, 28 / Math.max(w, h));
    // 12-13: 시안 곡선 — 4키프레임으로 부드러운 포물선
    g.classList.add('curve-fly');
    const anim = g.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${cx * .22}px,${cy * .15 - 72}px) scale(.78)`, opacity: 1, offset: .28 },
      { transform: `translate(${cx * .58}px,${cy * .48 - 46}px) scale(.38)`, opacity: .75, offset: .58 },
      { transform: `translate(${cx}px,${cy}px) scale(${k})`, opacity: .12 }
    ], { duration: 1400, delay: doFlash ? 140 : 0, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'both' });
    anim.onfinish = () => { g.remove(); if (img.src?.startsWith('blob:')) URL.revokeObjectURL(img.src); pop(b); };
  });
  return { flashed: doFlash, flew: true, done };
}

// 5E_exam(iframe)에서 받은 띠: 위 문서의 띠를 「exam」 화면으로 연다.
function proxyClipboard(parent) {
  return {
    open: () => parent.open({ context: 'exam' }), close: () => parent.close(), toggle: () => parent.toggle({ context: 'exam' }), isOpen: () => parent.isOpen(),
    openBig: (o = {}) => parent.openBig({ ...o, context: 'exam' }), el: parent.el, say: parent.say, pick: o => parent.pick(o),
    onCount: fn => parent.onCount(fn),
    refresh: () => parent.refresh(), sync: () => parent.sync(), pickInto: (...a) => parent.pickInto(...a), hosts: parent.hosts,
  };
}

// 설치판: 5E로 돌아올 때 맥·윈도우 클립보드의 그림을 「밖에서 · 캡처」로 넣는다(켜고 끄기). 같은 그림은 한 번만.
// 5E가 쓴 그림(5E 전용 형식이 함께 있거나 서명이 같음)은 다시 넣지 않는다.
export function makeOSFollower(readImage) {
  if (typeof readImage !== 'function') return null;
  let busy = false;
  return async ({ force = false } = {}) => {
    if (busy || (!force && !clipFollowOn())) return; busy = true;
    try { const seen = store.get(SIG_KEY, ''); const r = await readImage(seen ? { knownSig: seen } : {}); if (r?.same || !r?.dataUrl || !r.sig) return; if (r.sig === seen) return; store.set(SIG_KEY, r.sig);
      if (r.own) return; await clipAdd({ src: r.dataUrl, name: '밖에서 · 캡처', w: r.width || 0, h: r.height || 0, source: '밖에서', onOS: true }); }
    catch { } finally { busy = false; }
  };
}
// 5E가 맥 클립보드에 그림을 쓴 직후 부른다 — 우리가 쓴 그림을 「밖에서」로 다시 넣지 않게 서명만 기억한다.
export function markOSClipboardOwn(sig) { if (sig) store.set(SIG_KEY, sig); }
