// 12-08(시안-클립보드 3): 원본 칸 한 곳에 여러 장을 넣을 때 「한 줄에 몇 장」을 묻는다.
// 값은 'ask'(매번 묻기) 또는 '1'~'4'. 「다시 묻지 않기」로 고른 값이 저장되고, 설정 › AI 이미지에서 다시 바꾼다.
export const MULTI_PLACE_KEY = '5e.ai.multiPlace';
export const MULTI_PLACE_CHOICES = ['ask', '1', '2', '3', '4'];
export function getMultiPlace() {
  try { const v = localStorage.getItem(MULTI_PLACE_KEY); return MULTI_PLACE_CHOICES.includes(v) ? v : 'ask'; } catch { return 'ask'; }
}
export function setMultiPlace(value) {
  const v = MULTI_PLACE_CHOICES.includes(String(value)) ? String(value) : 'ask';
  try { if (v === 'ask') localStorage.removeItem(MULTI_PLACE_KEY); else localStorage.setItem(MULTI_PLACE_KEY, v); } catch { }
  return v;
}
const NOTES = { 1: '위아래로', 2: '가로 그림에 알맞음', 3: '', 4: '' };
// 미리보기 막대: 실제 장 수만큼(3장이면 「한 줄에 4장」도 한 줄 3개).
const preview = (count, per) => {
  const rows = []; for (let i = 0; i < count; i += per) rows.push(Math.min(per, count - i));
  const w = Math.max(10, Math.min(34, Math.floor(76 / per) - 4));
  return rows.slice(0, 5).map(n => `<span class="ai-mp-pr">${`<i style="width:${w}px"></i>`.repeat(n)}</span>`).join('');
};
/** 돌려줌: 'row1'~'row4' 배치 값, 취소하면 null. 설정이 '1'~'4'면 묻지 않고 바로. */
export function askMultiPlace(count, { host = document.body, signal } = {}) {
  const saved = getMultiPlace();
  if (saved !== 'ask') return Promise.resolve(`row${saved}`);
  return new Promise(resolve => {
    const doc = host.ownerDocument || document, view = doc.defaultView || window;
    const wrap = doc.createElement('div'); wrap.className = 'ai-mp'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', `${count}장 배치`);
    let pick = 2;
    wrap.innerHTML = `<div class="ai-mp-box" tabindex="-1">
      <h3>${count}장을 어떻게 놓을까요?</h3>
      <p>한 줄에 놓을 장 수를 고르세요. 넣은 뒤에도 원본 칸 「배치」에서 바꿀 수 있습니다.</p>
      <div class="ai-mp-opts" role="radiogroup" aria-label="한 줄에 놓을 장 수">${[1, 2, 3, 4].map(n => `<button type="button" class="ai-mp-opt" role="radio" data-per="${n}">
        <span class="ai-mp-pv">${preview(count, n)}</span><b>한 줄에 ${n}장</b><small>${NOTES[n] || '&nbsp;'}</small><kbd>${n}</kbd></button>`).join('')}</div>
      <div class="ai-mp-foot"><label class="ai-mp-chk"><input type="checkbox" data-mp-remember> 다시 묻지 않기</label>
        <span class="ai-mp-sp"></span><button type="button" class="ai-mp-btn ghost" data-mp-cancel>취소 <kbd>Esc</kbd></button><button type="button" class="ai-mp-btn" data-mp-ok>넣기 <kbd>↩</kbd></button></div></div>`;
    const sync = () => wrap.querySelectorAll('[data-per]').forEach(b => { const on = Number(b.dataset.per) === pick; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    const done = value => {
      view.removeEventListener('keydown', onKey, true); wrap.remove();
      if (value && wrap.querySelector('[data-mp-remember]').checked) setMultiPlace(String(pick));
      resolve(value);
    };
    const onKey = e => {
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); done(null); return; }
      if (e.key === 'Enter' && !e.target?.matches?.('input[type=checkbox]')) { e.preventDefault(); e.stopImmediatePropagation(); done(`row${pick}`); return; }
      if (/^[1-4]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); pick = Number(e.key); sync(); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); pick = Math.max(1, Math.min(4, pick + (e.key === 'ArrowRight' ? 1 : -1))); sync(); }
    };
    wrap.addEventListener('click', e => {
      const opt = e.target.closest('[data-per]');
      if (opt) { pick = Number(opt.dataset.per); sync(); if (e.detail > 1) done(`row${pick}`); return; }
      if (e.target.closest('[data-mp-cancel]')) done(null);
      else if (e.target.closest('[data-mp-ok]')) done(`row${pick}`);
    });
    signal?.addEventListener('abort', () => done(null), { once: true });
    view.addEventListener('keydown', onKey, true); // 창(window)에서 먼저 받는다 — 열린 클립보드의 ↩·숫자 키보다 앞
    sync(); host.append(wrap); wrap.querySelector('.ai-mp-box').focus({ preventScroll: true });
  });
}
