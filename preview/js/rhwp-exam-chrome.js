// 12-14 5E_hwp 머리줄·오른쪽 칸 개편(시안 5E-개편비교.html 「한글과 캔버스」 승인).
// 머리줄: [도구 모음 ▾] [4 / 8쪽 ▾] [122% ▾] [파일 ▾] — 예전 「기본·집중·없음」 고르개와 아래 쪽·배율 줄(.exam-meta)을 여기로 모았다.
// 오른쪽 「문서의 그림」 칸: 왼쪽 가장자리를 끌어 폭 조절(기억), 썸네일은 폭에 맞춰 커지고 칸 수가 늘어난다. 아래 단추는 [이미지 | 객체화 | 그래프].
// 메뉴 열기·닫기·키보드는 rhwp-exam-workspace.js의 공용 [data-exam-menu] 처리를 그대로 쓴다(aria-controls 팝업이 패널 안에 있어야 함).
import { runDocumentAction } from './rhwp-exam-shortcuts.js?v=1.7.0-four-session-integration';
import { printNativePages } from './rhwp-exam-modes.js?v=1.7.0-four-session-integration';

export const FIGS_WIDTH_KEY = '5e.hwp.figsWidth';
export const FIGS_WIDTH_DEFAULT = 280;
export const FIGS_WIDTH_MIN = 240;
const FIGS_WIDTH_MAX = 720;
export const ZOOM_STEPS = [50, 75, 100, 125, 150, 200];
const chevron = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" aria-hidden="true"><path d="m6 8 4 4 4-4"/></svg>';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 파일 메뉴 묶음과 설명 툴팁. 열쇠는 data-exam-action. 순서대로 다시 놓는다(없는 항목은 건너뜀).
export const FILE_GROUPS = [
  ['새로 만들기 · 열기', [
    ['new', '빈 시험지를 새로 엽니다. 지금 문서는 자동 저장 목록에 남습니다.'],
    ['open-hwp', '내 컴퓨터의 한글 파일(.hwp·.hwpx)을 엽니다.'],
    ['open-project', '5E 프로젝트(.5e)를 엽니다. 그림 편집 원본까지 함께 열립니다.'],
    ['open-exampool', 'exam에서 만든 시험지를 골라 한글 문서로 엽니다.'],
    ['open-png', '5E 그림 원본(PNG)을 엽니다.'],
    ['restore', '자동 저장해 둔 프로젝트를 이어서 엽니다.'],
  ]],
  ['저장', [
    ['save', '시험지와 그림 편집 원본을 프로젝트 파일(.5e) 하나로 내려받습니다.'],
    ['export-hwpx', '한글에서 바로 여는 .hwpx로 내려받습니다(권장).'],
    ['export-hwp', '예전 한글 형식 .hwp로 내려받습니다.'],
    ['export-png', '시험지에서 고른 그림 하나를 PNG로 내려받습니다.'],
  ]],
  ['인쇄', [
    ['print', '쪽마다 실제 용지 크기로 인쇄 창을 엽니다.'],
    ['print-pdf', '인쇄 창을 열어 「PDF로 저장」을 고르게 합니다.'],
  ]],
  ['예시 · 닫기', [
    ['demo', '그림과 문항이 연결된 예시 문서를 엽니다.'],
    ['close-document', '지금 시험지를 닫고 빈 시험지로 돌아갑니다. 저장하지 않은 변경이 있으면 먼저 묻습니다.'],
  ]],
];

// 도구 모음: 화면 모드(기존 단추를 옮겨 씀) + 한글 원본 도구(집중 모드에서 감춰진 한글 창들을 바로).
const MODE_NOTES = { basic: '한글 원본 메뉴·리본 전체', focus: '시험지·학습지 도구 띠 + 팔레트', none: '도구 없이 종이만' };
export const ORIGINAL_TOOLS = [
  ['edit:find-replace', '찾아 바꾸기', '글자를 찾아 한꺼번에 바꿉니다 (Ctrl+H)'],
  ['edit:goto', '찾아가기', '쪽 번호·책갈피로 찾아갑니다 (⌥G)'],
  ['insert:symbols', '문자표', '한글 문자표 창에서 기호를 넣습니다 (Alt+F10)'],
  ['format:char-shape', '글자 모양', '글꼴·크기·색·테두리 등 글자 모양 전체 설정 (Alt+L)'],
  ['format:para-shape', '문단 모양', '정렬·여백·줄 간격 등 문단 모양 전체 설정 (Alt+T)'],
  ['page:setup', '쪽 설정', '용지 크기·방향·여백 (F7)'],
  ['page:col-settings', '단 설정', '단 수와 단 사이 간격'],
  ['table:create', '표 만들기', '줄·칸 수를 정해 표를 넣습니다 (Ctrl+N, T)'],
  ['insert:equation', '수식', '수식 편집기로 수식을 넣습니다 (Ctrl+N, M)'],
  ['view:ctrl-mark', '조판 부호 보기', '조판 부호를 켜고 끕니다'],
];

// 쪽 표시(한글 상태 줄 「4 / 8 쪽」)를 [현재, 전체]로. 못 읽으면 null.
export function parsePageStatus(text) {
  const m = String(text || '').match(/(\d+)\s*\/\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}
export function clampFigsWidth(value, viewport = (typeof innerWidth === 'number' ? innerWidth : 1440)) {
  const max = Math.max(FIGS_WIDTH_MIN, Math.min(FIGS_WIDTH_MAX, Math.round(viewport * 0.55)));
  const n = Number(value);
  return Math.round(Math.max(FIGS_WIDTH_MIN, Math.min(max, Number.isFinite(n) ? n : FIGS_WIDTH_DEFAULT)));
}
// 아래 단추 대상: 고른 카드가 있으면 그 카드만, 없으면 아직 바꾸지 않은 모든 카드(예전 「고른 것만 · 모두 변환」을 하나로).
export function figureScopeLabel(picked, open) {
  return picked ? '고른 그림 1개' : open ? `바꾸지 않은 그림 ${open}개 모두` : '변환할 그림 없음';
}

export function installExamChrome(panel, services) {
  const { getBridge, message, run, closeMenus } = services;
  const topbarActions = panel.querySelector('.exam-actions');
  const fileMenu = panel.querySelector('#exam-file-menu');
  const studio = () => getBridge()?.editor?.element?.contentDocument || null;
  const bridgeOrThrow = () => { const b = getBridge(); if (!b?.input) throw Object.assign(new Error('먼저 시험지를 여세요.'), { code: 'no-document' }); return b; };
  const command = action => { const b = bridgeOrThrow(); let failure = null; runDocumentAction(b, action, { notify: (text, code) => { failure = Object.assign(new Error(text), code ? { code } : {}); } }); if (failure) throw failure; try { b.input.focus?.(); } catch {} };
  const menuBox = (key, label, title, popupClass, html, icon = '') => {
    const box = document.createElement('div');
    box.className = `exam-menu exam-chrome-menu exam-chrome-${key}`;
    box.innerHTML = `<button type="button" data-exam-menu="${key}" aria-haspopup="menu" aria-expanded="false" aria-controls="exam-${key}-menu"${icon ? ` aria-label="${esc(label)}"` : ''} title="${esc(title)}">${icon}<span data-chrome-label>${label}</span> ${chevron}</button>
      <div id="exam-${key}-menu" class="exam-menu-popup ${popupClass}" role="menu" hidden>${html}</div>`;
    return box;
  };

  // ── 1) 도구 모음 ▾ : 기존 모드 단추(.exam-modes)를 팝업 안으로 옮긴다(누르는 동작·단축키 ⌥⌘4~6은 그대로) ──
  const tools = menuBox('tools', '도구 모음', '도구 모음 · 화면 모드(기본·집중·없음)와 한글 원본 도구', 'exam-tools-popup',
    `<div class="exam-menu-head">화면</div><div data-chrome-modes></div><div class="exam-menu-divider" role="separator"></div>
     <div class="exam-menu-head">한글 원본 도구 <small>집중 모드에서도 바로</small></div>
     ${ORIGINAL_TOOLS.map(([cmd, label, tip]) => `<button type="button" role="menuitem" data-chrome-cmd="${cmd}" title="${esc(tip)}">${esc(label)}</button>`).join('')}
     <div class="exam-menu-divider" role="separator"></div>
     <div class="exam-menu-head">보기</div>
     <button type="button" role="menuitem" data-chrome-zoom="fitWidth" title="종이 폭을 창 폭에 맞춥니다">폭 맞춤</button>
     <button type="button" role="menuitem" data-chrome-zoom="fitPage" title="한 쪽 전체가 창 안에 보이게 맞춥니다">한쪽 맞춤</button>
     <div class="exam-menu-divider" role="separator"></div>
     <button type="button" role="menuitem" data-chrome-palette title="예전 hwpPalette(템플릿·사진·특수기호·마크다운 변환)를 엽니다">팔레트 열기</button>`,
    '<svg class="exam-chrome-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4 6h12M4 10h12M4 14h12"/><circle cx="8" cy="6" r="1.6" fill="currentColor"/><circle cx="13" cy="10" r="1.6" fill="currentColor"/><circle cx="7" cy="14" r="1.6" fill="currentColor"/></svg>');
  const modes = panel.querySelector('.exam-modes:not(.exam-work-seg)');
  if (modes) {
    const host = tools.querySelector('[data-chrome-modes]');
    for (const b of modes.querySelectorAll('[data-exam-mode]')) {
      b.setAttribute('role', 'menuitemradio');
      if (!b.querySelector('small')) b.insertAdjacentHTML('beforeend', `<small>${esc(MODE_NOTES[b.dataset.examMode] || '')}</small>`);
    }
    modes.before(tools); host.append(modes);
  } else topbarActions.prepend(tools);
  const paintToolsLabel = () => { const on = tools.querySelector('[data-exam-mode][aria-pressed="true"]'); tools.querySelector('[data-exam-menu]').dataset.mode = on?.dataset.examMode || ''; };
  new MutationObserver(paintToolsLabel).observe(tools, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  paintToolsLabel();
  tools.addEventListener('click', event => {
    if (event.target.closest('[data-exam-mode]')) { closeMenus(); return; }
    const cmd = event.target.closest('[data-chrome-cmd]');
    if (cmd) { closeMenus(); void run(async () => command(cmd.dataset.chromeCmd)); return; }
    const fit = event.target.closest('[data-chrome-zoom]');
    if (fit) { closeMenus(); void run(async () => setZoom(fit.dataset.chromeZoom)); return; }
    if (event.target.closest('[data-chrome-palette]')) { closeMenus(); void run(async () => { bridgeOrThrow(); services.palette?.tool?.('manager'); }); }
  });

  // ── 2) 쪽 ▾ · 배율 ▾ : 한글 상태 줄 값을 비춰 보이고, 찾아가기·폭 맞춤·한쪽 맞춤을 바로 ──
  const page = menuBox('page', '1 / 1쪽', '쪽 찾아가기 · 지금 쪽 / 전체 쪽', 'exam-page-popup',
    `<div class="exam-menu-head">쪽 찾아가기</div>
     <form class="exam-page-jump" data-chrome-jump><input type="number" min="1" step="1" inputmode="numeric" data-chrome-page-input aria-label="찾아갈 쪽 번호"><span data-chrome-page-total>/ 1</span><button type="submit" title="입력한 쪽으로 갑니다 (Enter)">이동</button></form>
     <div class="exam-page-steps"><button type="button" role="menuitem" data-chrome-page="first" title="첫 쪽으로">처음</button><button type="button" role="menuitem" data-chrome-page="prev" title="앞 쪽으로">‹ 이전</button><button type="button" role="menuitem" data-chrome-page="next" title="다음 쪽으로">다음 ›</button><button type="button" role="menuitem" data-chrome-page="last" title="마지막 쪽으로">끝</button></div>`);
  const zoom = menuBox('zoom', '100%', '화면 배율 · 폭 맞춤 · 한쪽 맞춤', 'exam-zoom-popup',
    `<button type="button" role="menuitemradio" data-chrome-zoom="fitWidth" title="종이 폭을 창 폭에 맞춥니다">폭 맞춤</button>
     <button type="button" role="menuitemradio" data-chrome-zoom="fitPage" title="한 쪽 전체가 창 안에 보이게 맞춥니다">한쪽 맞춤</button>
     <div class="exam-menu-divider" role="separator"></div>
     <div class="exam-zoom-grid">${ZOOM_STEPS.map(z => `<button type="button" role="menuitemradio" data-chrome-zoom="${z}" title="${z}%로 봅니다">${z}%</button>`).join('')}</div>
     <div class="exam-menu-divider" role="separator"></div>
     <div class="exam-zoom-steps"><button type="button" role="menuitem" data-chrome-zoom="out" title="축소 (⌘−)" aria-label="축소">−</button><button type="button" role="menuitem" data-chrome-zoom="in" title="확대 (⌘+)" aria-label="확대">+</button></div>`);
  const fileBox = fileMenu?.closest('.exam-menu');
  (fileBox || topbarActions.firstChild)?.before(page, zoom);
  const viewport = () => getBridge()?.input?.viewportManager || null;
  function readStatus() {
    const doc = studio(), b = getBridge();
    let current = null, total = null;
    const parsed = parsePageStatus(doc?.getElementById('sb-page')?.textContent);
    if (parsed) [current, total] = parsed;
    try { const n = b?.wasm?.pageCount ?? b?.deps?.wasm?.pageCount; if (Number.isInteger(n) && n > 0) total = n; } catch {}
    const vm = viewport();
    let z = null; try { z = vm?.getZoom?.(); } catch {}
    const zText = Number.isFinite(z) && z > 0 ? `${Math.round(z * 100)}%` : doc?.getElementById('sb-zoom-val')?.textContent?.trim() || '';
    let fit = 'none'; try { fit = vm?.getZoomFitMode?.() || 'none'; } catch {}
    return { current, total, zoom: z, zText, fit };
  }
  let lastPaint = '';
  function paint() {
    const ready = !!getBridge()?.input && !panel.hidden;
    page.hidden = zoom.hidden = !ready;
    if (!ready) { lastPaint = ''; return; }
    const s = readStatus(), key = JSON.stringify(s);
    if (key === lastPaint) return; lastPaint = key;
    const total = s.total || 1, current = Math.min(total, s.current || 1);
    page.querySelector('[data-chrome-label]').textContent = `${current} / ${total}쪽`;
    page.querySelector('[data-chrome-page-total]').textContent = `/ ${total}`;
    const input = page.querySelector('[data-chrome-page-input]'); input.max = String(total);
    if (document.activeElement !== input) input.placeholder = String(current);
    zoom.querySelector('[data-chrome-label]').textContent = s.zText || '100%';
    for (const b of zoom.querySelectorAll('[data-chrome-zoom]')) {
      const v = b.dataset.chromeZoom, on = v === s.fit || (s.fit === 'none' && Number(v) && s.zoom && Math.abs(Number(v) / 100 - s.zoom) < .005);
      if (b.getAttribute('role') === 'menuitemradio') b.setAttribute('aria-checked', String(!!on));
    }
  }
  setInterval(paint, 400); paint();
  new MutationObserver(() => { lastPaint = ''; paint(); }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });

  function gotoPage(n) {
    const b = bridgeOrThrow(), deps = b.deps, { total } = readStatus(), count = total || 1;
    const target = Math.max(1, Math.min(count, Math.round(Number(n))));
    if (!Number.isFinite(target)) throw new Error('쪽 번호를 숫자로 넣으세요.');
    // 커서도 그 쪽 첫 자리로 — 한글 「찾아가기」와 같은 순서(위치 얻기 → 화면 옮기기 → 커서).
    let pos = null; try { pos = (deps?.wasm || b.wasm).getPositionOfPage?.(target - 1); } catch {}
    if (pos?.ok) { try { b.input.cursor.moveTo({ sectionIndex: pos.sec, paragraphIndex: pos.para, charOffset: pos.charOffset ?? 0 }); b.input.updateCaret?.(); } catch {} }
    if (deps?.gotoPage && !deps.gotoPage(target - 1)) throw new Error(`${target}쪽으로 화면을 옮기지 못했습니다.`);
    lastPaint = ''; setTimeout(paint, 60);
    message(`${target}쪽으로 갔습니다.`);
  }
  page.addEventListener('submit', event => {
    event.preventDefault();
    const input = page.querySelector('[data-chrome-page-input]'), value = input.value.trim();
    if (!value) { input.focus(); return; }
    closeMenus(); input.value = '';
    void run(async () => gotoPage(value));
  });
  page.addEventListener('keydown', event => { if (event.target.matches('[data-chrome-page-input]') && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) event.stopPropagation(); });
  page.addEventListener('click', event => {
    const step = event.target.closest('[data-chrome-page]'); if (!step) return;
    closeMenus();
    void run(async () => { const { current, total } = readStatus(), c = current || 1, t = total || 1; gotoPage({ first: 1, prev: c - 1, next: c + 1, last: t }[step.dataset.chromePage]); });
  });
  // 메뉴를 열면 쪽 입력 칸에 바로 커서.
  page.querySelector('[data-exam-menu]').addEventListener('click', () => setTimeout(() => { if (page.querySelector('[data-exam-menu]').getAttribute('aria-expanded') === 'true') page.querySelector('[data-chrome-page-input]').focus(); }, 0));

  function setZoom(value) {
    const vm = viewport(); if (!vm) throw Object.assign(new Error('먼저 시험지를 여세요.'), { code: 'no-document' });
    if (value === 'fitWidth' || value === 'fitPage') { command(value === 'fitWidth' ? 'view:zoom-fit-width' : 'view:zoom-fit-page'); }
    else if (value === 'in' || value === 'out') {
      const z = vm.getZoom(), pct = Math.round(z * 100), next = value === 'in' ? ZOOM_STEPS.find(s => s > pct + 1) ?? Math.min(400, pct + 25) : [...ZOOM_STEPS].reverse().find(s => s < pct - 1) ?? Math.max(25, pct - 25);
      vm.setZoom(next / 100, undefined, 'none');
    } else vm.setZoom(Number(value) / 100, undefined, 'none');
    lastPaint = ''; setTimeout(paint, 60);
  }
  zoom.addEventListener('click', event => {
    const b = event.target.closest('[data-chrome-zoom]'); if (!b) return;
    const keep = b.dataset.chromeZoom === 'in' || b.dataset.chromeZoom === 'out';
    if (!keep) closeMenus();
    void run(async () => setZoom(b.dataset.chromeZoom));
  });

  // ── 3) 파일 메뉴: 묶음 제목 + 설명 툴팁 + 인쇄 · 파일 닫기 ──
  if (fileMenu) {
    const byAction = new Map([...fileMenu.querySelectorAll('[data-exam-action]')].map(b => [b.dataset.examAction, b]));
    const extra = { print: '인쇄…', 'print-pdf': 'PDF로 저장…', 'close-document': '파일 닫기' };
    for (const [action, label] of Object.entries(extra)) {
      if (byAction.has(action)) continue;
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem');
      if (action.startsWith('print')) b.dataset.chromePrint = action; else b.dataset.examAction = action;
      b.textContent = label; byAction.set(action, b);
    }
    const frag = document.createDocumentFragment();
    FILE_GROUPS.forEach(([title, items], i) => {
      if (i) { const d = document.createElement('div'); d.className = 'exam-menu-divider'; d.setAttribute('role', 'separator'); frag.append(d); }
      const h = document.createElement('div'); h.className = 'exam-menu-head'; h.textContent = title; frag.append(h);
      for (const [action, tip] of items) { const b = byAction.get(action); if (!b) continue; b.title = tip; frag.append(b); byAction.delete(action); }
    });
    for (const b of byAction.values()) frag.append(b); // 묶음에 없는 항목도 버리지 않는다
    fileMenu.replaceChildren(frag);
    fileMenu.classList.add('exam-file-popup');
    fileMenu.addEventListener('click', event => {
      const p = event.target.closest('[data-chrome-print]'); if (!p) return;
      closeMenus();
      void run(async () => printNativePages(bridgeOrThrow(), { message }, p.dataset.chromePrint === 'print-pdf'));
    });
  }
  const fileTrigger = panel.querySelector('[data-exam-menu="file"]');
  fileTrigger?.setAttribute('title', '파일 · 새로 만들기 · 열기 · 저장 · 인쇄 · 닫기');

  // ── 4) 오른쪽 「문서의 그림」 칸 폭: 왼쪽 가장자리를 끌어 조절, 값은 기억. 두 번 누르면 기본 폭 ──
  const pane = panel.querySelector('.exam-figs-pane');
  let width = (() => { try { return clampFigsWidth(localStorage.getItem(FIGS_WIDTH_KEY) || FIGS_WIDTH_DEFAULT); } catch { return FIGS_WIDTH_DEFAULT; } })();
  const handle = document.createElement('div');
  handle.className = 'exam-figs-resizer'; handle.tabIndex = 0;
  handle.setAttribute('role', 'separator'); handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-label', '문서의 그림 칸 폭'); handle.title = '끌어서 칸 폭 조절 · 두 번 누르면 기본 폭 · ←/→ 키로도 조절';
  handle.setAttribute('aria-valuemin', String(FIGS_WIDTH_MIN)); handle.setAttribute('aria-valuemax', String(FIGS_WIDTH_MAX));
  const applyWidth = (next, save = false) => {
    width = clampFigsWidth(next);
    panel.style.setProperty('--exam-figs-w', `${width}px`);
    panel.dataset.figsWide = width >= 420 ? 'true' : 'false';
    handle.setAttribute('aria-valuenow', String(width));
    if (save) { try { localStorage.setItem(FIGS_WIDTH_KEY, String(width)); } catch {} }
  };
  if (pane) { pane.prepend(handle); applyWidth(width); }
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX, startW = width;
    handle.setPointerCapture?.(event.pointerId); panel.classList.add('exam-figs-resizing');
    // 편집기 iframe 위를 지날 때 포인터를 잃지 않게 덮개를 잠깐 깐다.
    const move = e => applyWidth(startW + (startX - e.clientX));
    const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); panel.classList.remove('exam-figs-resizing'); applyWidth(width, true); getBridge()?.editor?.element?.contentWindow?.dispatchEvent(new Event('resize')); };
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
  });
  handle.addEventListener('dblclick', () => { applyWidth(FIGS_WIDTH_DEFAULT, true); message(`문서의 그림 칸을 기본 폭(${FIGS_WIDTH_DEFAULT}px)으로 돌렸습니다.`); });
  handle.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) return;
    event.preventDefault();
    applyWidth(event.key === 'Home' ? FIGS_WIDTH_DEFAULT : width + (event.key === 'ArrowLeft' ? 1 : -1) * (event.shiftKey ? 80 : 20), true);
  });
  window.addEventListener('resize', () => applyWidth(width));

  // ── 5) 아래 단추 [이미지 | 객체화 | 그래프] : 고른 그림(없으면 아직 바꾸지 않은 모두)을 그 길로 빠른 변환 ──
  const actionsRow = panel.querySelector('.exam-figs-actions');
  const AS = [
    ['image', '이미지', 'AI가 그림을 깨끗한 이미지로 다시 그립니다(라벨은 편집 가능한 글자로)'],
    ['objectify', '객체화', '그림 모양은 그대로 두고 글자·라벨만 편집 가능한 객체로 살립니다'],
    ['graph', '그래프', '그래프를 축·곡선을 고칠 수 있는 그래프 객체로 다시 그립니다'],
  ];
  if (actionsRow) {
    for (const old of actionsRow.querySelectorAll('[data-fb]')) old.hidden = true; // 예전 단추는 남겨 두되(⌥I·⌥B 길은 그대로) 화면에서는 뺀다
    actionsRow.classList.add('exam-figs-as');
    actionsRow.insertAdjacentHTML('beforeend', AS.map(([v, label]) => `<button type="button" data-fb-as="${v}">${label}</button>`).join(''));
  }
  const scopeNow = () => services.figureScope?.() || { picked: 0, open: 0, blocked: false };
  function paintAs() {
    if (!actionsRow) return;
    const { picked, open, blocked } = scopeNow(), scope = figureScopeLabel(picked, open);
    for (const [v, label, tip] of AS) {
      const b = actionsRow.querySelector(`[data-fb-as="${v}"]`); if (!b) continue;
      b.title = `${tip} · 대상: ${scope}`;
      b.setAttribute('aria-label', `${label} — ${scope}`);
      b.disabled = !!blocked || panel.getAttribute('aria-busy') === 'true' || !(picked || open);
    }
  }
  if (actionsRow) {
    const list = panel.querySelector('#exam-figures');
    if (list) new MutationObserver(paintAs).observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current', 'data-quick'] });
    new MutationObserver(paintAs).observe(panel, { attributes: true, attributeFilter: ['aria-busy'] });
    actionsRow.addEventListener('click', event => {
      const b = event.target.closest('[data-fb-as]'); if (!b || b.disabled) return;
      void Promise.resolve(services.convertAs?.(b.dataset.fbAs)).catch(error => message(error.message, true));
    });
    setTimeout(paintAs, 0); // 설치 시점에는 작업 공간의 그림 목록 변수가 아직 없다
  }

  return { paint, gotoPage: n => run(async () => gotoPage(n)), setZoom: v => run(async () => setZoom(v)), applyWidth, get width() { return width; }, paintAs };
}
