// 단축키 목록 창(설정 → 키보드 단축키, ⌘/) — 1.7.3 시안 28 「나」 표의 「바뀔 키」를 묶음(도구 · 편집 · 보기 · 파일 · 창 열기 · AI 편집)별로.
// 손으로 적은 줄을 없애고 shortcut-catalog.js 표 하나에서 만든다: 옛 이름(가르기)·안 되는 키·섞인 표기·빠진 키가 남지 않게(F009·F077·F095).
// 표기는 한 가지 — 맥 ⇧⌘Z / 윈도우 Ctrl+Shift+Z. 키를 뺀 기능은 맨 아래 한 줄 「키 없이 ⌘K로 찾기」.
import { SHORTCUT_GROUPS, KEYLESS_NAMES, formatKey, formatKeys } from './shortcut-catalog.js?v=1.7.0-four-session-integration';
import { escapeHtml } from './html-escape.js?v=1.7.0-four-session-integration';
import { getShortcutPlatform, setShortcutPlatform, localizeShortcutLabels } from './platform.js?v=1.7.0-four-session-integration';

const STYLE = `.shortcut-modal{width:min(680px,calc(100vw - 32px));max-height:min(760px,calc(100vh - 32px));overflow:auto}.shortcut-head{display:flex;align-items:center;justify-content:space-between;gap:12px}.shortcut-platform{min-width:150px}.shortcut-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:16px 0}.shortcut-group{padding:12px;border:1px solid var(--border);border-radius:8px}.shortcut-group h3{margin:0 0 8px;font-size:13px}.shortcut-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:5px 0;color:var(--text-secondary);font-size:12px}.shortcut-row kbd{flex:none;padding:2px 6px;border:1px solid var(--border);border-bottom-width:2px;border-radius:5px;background:var(--bg-input);color:var(--text-primary);font:11px/1.5 "IBM Plex Mono",monospace}.shortcut-keyless{margin:0 0 12px;color:var(--text-secondary);font-size:12px}@media(max-width:560px){.shortcut-list{grid-template-columns:1fr}}`;

const isMac = () => getShortcutPlatform() === 'mac' || (getShortcutPlatform() === 'auto' && /mac/i.test(navigator.platform));

export function shortcutDialogGroups(mac = isMac()) {
  return SHORTCUT_GROUPS.map(([title, rows]) => [title, rows.map(([label, keys]) => [label, formatKeys(keys, mac)])]);
}

export function openShortcutDialog() {
  const mac = isMac();
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.dataset.shortcutLabelFixed = '';// 표기는 이 창이 정한 그대로(문서 전체 표기 바꾸기가 다시 쓰지 않게)
  const find = formatKey('Mod+K', mac);
  const groups = shortcutDialogGroups(mac).map(([title, rows]) => `<section class="shortcut-group"><h3>${escapeHtml(title)}</h3>${rows.map(([label, key]) => `<div class="shortcut-row"><span>${escapeHtml(label)}</span><kbd>${escapeHtml(key)}</kbd></div>`).join('')}</section>`).join('');
  overlay.innerHTML = `<div class="modal shortcut-modal" role="dialog" aria-modal="true" aria-labelledby="shortcut-title"><style>${STYLE}</style><div class="shortcut-head"><h2 class="modal-title" id="shortcut-title">키보드 단축키</h2><select class="modal-select shortcut-platform" data-shortcut-platform aria-label="단축키 기준"><option value="auto">자동 감지</option><option value="mac">Mac (⌘)</option><option value="windows">Windows (Ctrl)</option></select></div><p class="pref-note">${escapeHtml(find)}로 찾기를 열면 대화·문항과 모든 단추·메뉴·설정을 이름(초성도 됨)으로 찾을 수 있습니다.</p><div class="shortcut-list">${groups}</div><p class="shortcut-keyless" data-shortcut-keyless>키 없이 ${escapeHtml(find)}로 찾기: ${KEYLESS_NAMES.map(escapeHtml).join(' · ')}</p><div class="modal-actions"><button type="button" class="modal-btn modal-btn-primary" data-close>닫기</button></div></div>`;
  document.body.append(overlay);
  const select = overlay.querySelector('[data-shortcut-platform]');
  select.value = getShortcutPlatform();
  select.addEventListener('change', () => {
    setShortcutPlatform(select.value);
    localizeShortcutLabels();
    overlay.remove();
    openShortcutDialog();
  });
  const close = () => overlay.remove();
  overlay.querySelector('[data-close]').addEventListener('click', close);
  overlay.addEventListener('mousedown', event => { if (event.target === overlay) close(); });
  overlay.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } });
  select.focus({ preventScroll: true });
}
