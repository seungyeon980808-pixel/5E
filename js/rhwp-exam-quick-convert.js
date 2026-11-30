// 1.7.3 시안 21(11-30 사용자): 5E_hwp 「문서의 그림」 빠른 변환 창 — 그림 하나(카드의 「변환」·⌥I) / 일괄(⌥⇧I).
// 그림마다 종류 [이미지 | 그래프] · 그래프면 방식 [다시 그리기 | 라벨만] · 요청 한 줄. 정하지 않은 칸은 노란 테두리.
// 「이대로 변환」은 모두 정해야 켜지고, 「모두 추천대로」는 정하지 않은 칸을 추천으로 채운다(지금 추천 = 이미지 변환 + 라벨 복원 —
// 그래프도 모양을 그대로 두고 라벨만 살리므로 어떤 그림에도 안전하다. AI가 그래프를 알아보는 추천은 나중에).
// 돌려주는 값: [{ id, conversionKind: 'image'|'graph', request }] — 그래프 「라벨만」은 이미지 변환(라벨 복원)으로 보낸다.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STYLE_ID = 'exam-quick-convert-style';
const CSS = `
.eqc-overlay{position:fixed;inset:0;z-index:10060;background:rgba(1,4,9,.55);display:grid;place-items:center;font:13px "IBM Plex Sans KR",-apple-system,sans-serif;color:var(--ds-ink,#e6edf3)}
.eqc-box{background:var(--ds-panel-2,#161b22);border:1px solid var(--ds-line-strong,#30363d);border-radius:12px;box-shadow:0 24px 60px #000c;display:flex;flex-direction:column;max-height:92vh;max-width:96vw}
.eqc-hd{padding:16px 18px 12px;font-size:16px;font-weight:700}
.eqc-cards{display:grid;gap:12px;padding:0 18px;overflow:auto}
.eqc-card{border:1px solid var(--ds-line-strong,#2b313b);border-radius:10px;background:#11161d;overflow:hidden}
.eqc-card.need{box-shadow:0 0 0 1px #8a6d2f}.eqc-card.off{opacity:.45}
.eqc-im{position:relative;background:#fff}.eqc-im img{width:100%;height:100%;object-fit:contain;display:block}
.eqc-im input{position:absolute;left:8px;top:8px;width:16px;height:16px;accent-color:#3d6ab0}
.eqc-nm{position:absolute;right:8px;top:8px;background:#0d1117cc;color:#fff;font-size:12px;font-weight:600;padding:2px 8px;border-radius:9px}
.eqc-ctl{padding:9px 10px 10px;display:flex;flex-direction:column;gap:8px}
.eqc-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.eqc-bx{display:inline-flex;padding:3px;gap:2px;border:1px solid var(--ds-line-strong,#30363d);border-radius:8px;background:#0d1117;height:30px;box-sizing:border-box}
.eqc-bx.need{border-color:#8a6d2f}
.eqc-bx button{height:100%;min-height:0;padding:0 14px;border:0;border-radius:6px;background:transparent;color:var(--ds-ink-3,#8b949e);font:inherit;font-size:13px;cursor:pointer}
.eqc-bx button[aria-pressed="true"]{background:var(--ds-hover,#21262d);color:var(--ds-ink,#e6edf3);font-weight:600}
.eqc-req{height:30px;border:1px solid var(--ds-line-strong,#30363d);border-radius:6px;background:#0d1117;color:var(--ds-ink,#e6edf3);padding:0 9px;font:inherit;font-size:12.5px;width:100%;box-sizing:border-box}
.eqc-note{margin:10px 18px 0;font-size:12px;color:#c9a55a;min-height:16px}
.eqc-ft{display:flex;gap:8px;align-items:center;padding:14px 18px;border-top:1px solid var(--ds-line-strong,#262c36);margin-top:12px;background:#11161d;border-radius:0 0 12px 12px}
.eqc-bt{height:34px;padding:0 14px;border-radius:7px;border:1px solid var(--ds-line-strong,#30363d);background:#0f1319;color:var(--ds-ink-2,#d6dde6);font:inherit;font-size:13px;cursor:pointer}
.eqc-bt:disabled{opacity:.45;cursor:default}
.eqc-bt.pri{background:linear-gradient(#26395a,#1f2f4a);border-color:#3d5578;color:#fff;font-weight:600}
`;
function ensureStyle(doc) { if (doc.getElementById(STYLE_ID)) return; const s = doc.createElement('style'); s.id = STYLE_ID; s.textContent = CSS; doc.head.append(s); }

/** figures: [{ id, name, src }] · 고른 결과를 돌려주고, 취소하면 null */
export function openQuickConvert(figures, { doc = document } = {}) {
  ensureStyle(doc);
  const one = figures.length === 1;
  const state = figures.map(f => ({ id: f.id, on: true, kind: '', method: '', request: '' }));
  const overlay = doc.createElement('div'); overlay.className = 'eqc-overlay'; overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', one ? `${figures[0].name} 빠른 변환` : `그림 ${figures.length}개 빠른 변환`);
  const cols = one ? 1 : Math.min(3, figures.length), imH = one ? 260 : 170;
  overlay.innerHTML = `<div class="eqc-box" style="width:${one ? 640 : Math.min(1180, 120 + cols * 340)}px">
    <div class="eqc-hd">${one ? `${esc(figures[0].name)} 빠른 변환` : `그림 ${figures.length}개 빠른 변환`}</div>
    <div class="eqc-cards" style="grid-template-columns:repeat(${cols},1fr)">${figures.map((f, i) => `<div class="eqc-card" data-i="${i}">
      <div class="eqc-im" style="height:${imH}px"><img src="${esc(f.src)}" alt="">${one ? '' : `<input type="checkbox" checked data-on aria-label="${esc(f.name)} 변환">`}<span class="eqc-nm">${esc(f.name)}</span></div>
      <div class="eqc-ctl"><div class="eqc-row"><span class="eqc-bx" data-kind><button type="button" data-v="image" aria-pressed="false">이미지</button><button type="button" data-v="graph" aria-pressed="false">그래프</button></span>
        <span class="eqc-bx" data-method hidden><button type="button" data-v="redraw" aria-pressed="false" title="편집 가능한 그래프로 다시 그림">다시 그리기</button><button type="button" data-v="label" aria-pressed="false" title="모양은 그대로, 라벨만 다시 살림">라벨만</button></span></div>
        <input class="eqc-req" data-req placeholder="요청 (선택) — 이 그림에만" maxlength="300"></div></div>`).join('')}</div>
    <div class="eqc-note" data-note></div>
    <div class="eqc-ft"><button type="button" class="eqc-bt" data-cancel>취소 Esc</button><span style="flex:1"></span>
      ${one ? '' : '<button type="button" class="eqc-bt" data-go>이대로 변환</button>'}<button type="button" class="eqc-bt pri" data-auto>${one ? '빠른 변환 ↩' : '모두 추천대로 ↩'}</button></div></div>`;
  doc.body.append(overlay);
  const cards = [...overlay.querySelectorAll('.eqc-card')];
  const paint = () => {
    let missing = 0;
    cards.forEach((card, i) => {
      const s = state[i];
      card.querySelectorAll('[data-kind] button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === s.kind)));
      const method = card.querySelector('[data-method]'); method.hidden = s.kind !== 'graph';
      method.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === s.method)));
      const need = s.on && (!s.kind || (s.kind === 'graph' && !s.method));
      card.classList.toggle('need', need); card.classList.toggle('off', !s.on);
      card.querySelector('[data-kind]').classList.toggle('need', s.on && !s.kind); method.classList.toggle('need', s.on && s.kind === 'graph' && !s.method);
      if (need) missing++;
    });
    const go = overlay.querySelector('[data-go]'); if (go) go.disabled = missing > 0 || !state.some(s => s.on);
    overlay.querySelector('[data-note]').textContent = !one && missing ? `정하지 않은 그림 ${missing}개 — 「모두 추천대로」는 비운 칸을 추천(이미지 변환 · 라벨 복원)으로 채웁니다` : '';
  };
  const result = list => list.filter(s => s.on).map(s => ({ id: s.id, conversionKind: s.kind === 'graph' && s.method === 'redraw' ? 'graph' : 'image', request: s.request.trim(), labelOnly: s.kind === 'graph' && s.method === 'label' }));
  const recommend = () => state.map(s => ({ ...s, kind: s.kind || 'image', method: s.kind === 'graph' ? (s.method || 'label') : s.method }));
  return new Promise(resolve => {
    const done = value => { overlay.remove(); doc.removeEventListener('keydown', onKey, true); resolve(value); };
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); done(null); }
      else if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); done(result(recommend())); }
    };
    doc.addEventListener('keydown', onKey, true);
    overlay.addEventListener('click', e => {
      if (e.target === overlay || e.target.closest('[data-cancel]')) return done(null);
      if (e.target.closest('[data-auto]')) return done(result(recommend()));
      if (e.target.closest('[data-go]')) return done(result(state));
      const card = e.target.closest('.eqc-card'); if (!card) return;
      const s = state[Number(card.dataset.i)], b = e.target.closest('button[data-v]');
      if (b?.closest('[data-kind]')) { s.kind = b.dataset.v; if (s.kind !== 'graph') s.method = ''; }
      else if (b?.closest('[data-method]')) s.method = b.dataset.v;
      paint();
    });
    overlay.addEventListener('input', e => { const card = e.target.closest('.eqc-card'); if (!card) return; const s = state[Number(card.dataset.i)];
      if (e.target.matches('[data-req]')) s.request = e.target.value; if (e.target.matches('[data-on]')) { s.on = e.target.checked; paint(); } });
    paint();
    requestAnimationFrame(() => overlay.querySelector('[data-kind] button')?.focus({ preventScroll: true }));
  });
}
