import * as X from '../model/examset.js';
import { CIRCLED } from '../model/draft-request.js';

export function createPaperView({ state, E }) {
  const tex = (s) =>
    String(s ?? '')
      .split(/(\$[^$]+\$)/g)
      .map((part) => {
        if (/^\$[^$]+\$$/.test(part)) {
          try {
            return window.katex
              ? katex.renderToString(part.slice(1, -1), { throwOnError: false })
              : E(part.slice(1, -1));
          } catch {
            return E(part);
          }
        }
        return E(part).replace(/\n/g, '<br>');
      })
      .join('');
  function dot(q, key) {
    const s = X.cellEvidence(q, key);
    if (s === 'ok') return '';
    return `<span class="edot ${s}" data-ev="${E(q.id)}|${E(key)}" title="${s === 'waived' ? '근거 없음 — 예외로 진행' : s === 'problem' ? '근거와 맞지 않는 곳이 있어요' : '근거가 아직 없어요 · 누르면 보기'}"></span>`;
  }
  // 11-29: 배점 꼬리는 exam 조판과 같게 — 평가원처럼 2점은 쓰지 않고 3점 등만 [N점].
  const ptMark = (q) => {
    const n = Number(q.points);
    return n > 0 && n !== 2 ? ` <span class="pt">[${E(q.points)}점]</span>` : '';
  };
  function figureHtml(q, b, paired = false) {
    const key = E(q.id) + '|' + E(b.id);
    const pending =
      state.session?.drawingQ.has(q.id) && (q.figureSpecs || []).some((f) => f.pending && f.blockId === b.id);
    // 교체 중인 짝그림은 로더가 원본 한 칸만 차지한다. 원본 데이터는 실패 시 다시 표시한다.
    const loader = pending
      ? `<div class="drawing ir-loading" role="status" aria-live="polite" data-figslot="${key}"><span class="sr-only">그림 교체 중…</span></div>`
      : '';
    if (paired && pending) return loader;
    if (b.figure?.data)
      return `${loader}<img class="fig" src="${E(b.figure.data)}" alt="${E(b.label)}" data-cell="${E(q.id)}|block:${E(b.id)}">`;
    const name = paired ? '' : E(b.label || '그림') + ' · ';
    return state.session?.drawingQ.has(q.id)
      ? `<div class="drawing ir-loading" role="status" aria-live="polite" data-figslot="${key}"><span class="sr-only">${name}그리는 중…</span></div>`
      : `<span class="figslot" data-figslot="${key}">${name}아직 그림 없음</span>`;
  }
  function pairHtml(q, pair) {
    const captions = X.pairCaptions(q,pair);
    return (
      '<div class="fig-pair">' +
      pair.map((b) => figureHtml(q, b, true)).join('') +
      captions.map((c) => `<span class="fig-caption">${E(c)}</span>`).join('') +
      '</div>'
    );
  }
  function solutionText(text) {
    return String(text || '')
      .split(/(\$[^$]+\$)/g)
      .map((piece) => {
        if (piece.startsWith('$') && piece.includes('=') && piece.length > 14)
          return '<span class="solution-equation">' + tex(piece) + '</span>';
        return tex(piece);
      })
      .join('');
  }
  function paperHtml(q, opt = {}) {
    const LK = (key) =>
      opt.locks && (q.locks || []).some((l) => l.key === key)
        ? '<span class="lockx" title="직접 고친 칸 — AI가 덮어쓰지 않아요"><svg class="i s"><use href="#i-lock"/></svg>직접 고침</span>'
        : '';
    const T = (key, txt) => {
      const x = opt.ins?.get(key);
      return (x ? `<span class="del">${tex(txt)}</span> <span class="ins">${tex(x)}</span>` : tex(txt)) + LK(key);
    };
    let h = `<p class="q" data-cell="${E(q.id)}|ask"><b>${E(q.number)}.</b> `;
    const blocks = q.blocks.filter((b) => !b.parent);
    const first = blocks.find((b) => b.kind === 'text' && b.text);
    const side = first && blocks.filter(b=>b.kind==='figure').length===1 &&
      blocks.find(b=>b.kind==='figure'&&b.layout==='어울림'&&b.figure?.data&&b.size<=50&&b.size>0);
    if(side)h='<div class="paper-wrap" style="--side-width:'+Number(side.size)+'%"><div class="paper-side'+(side.align==='왼쪽'?' left':'')+'">'+figureHtml(q,side)+'</div>'+h;
    const splitAsk =
      !first && blocks.some((b) => b.kind === 'table' || b.kind === 'figure')
        ? state.session.splitIntroAndAsk(q.ask)
        : null;
    const askBody = splitAsk?.intro ? splitAsk.ask : q.ask;
    if (first)
      h += `<span data-cell="${E(q.id)}|block:${E(first.id)}">${T('block:' + first.id, first.text)}${dot(q, 'block:' + first.id)}</span></p>`;
    else if (splitAsk?.intro) h += `<span data-cell="${E(q.id)}|ask">${tex(splitAsk.intro)}</span></p>`;
    else h += '</p>';
    const pair = state.session?.figurePair(q);
    for (const b of q.blocks) {
      if (b === side || b === first || b.kind === 'bogi' || b === pair?.[1]) continue;
      if (b.kind === 'text' && b.text)
        h += `<p data-cell="${E(q.id)}|block:${E(b.id)}">${T('block:' + b.id, b.text)}${dot(q, 'block:' + b.id)}</p>`;
      else if (b.kind === 'figure') h += b === pair?.[0] ? pairHtml(q, pair) : figureHtml(q, b);
      else if (b.kind === 'table')
        h += `<table class="dt" data-cell="${E(q.id)}|block:${E(b.id)}">${b.table.cells.map((r, ri) => `<tr>${r.map((c, ci) => `<td data-tcell="${E(q.id)}|block:${E(b.id)}|${ri}|${ci}">${tex(c.value)}</td>`).join('')}</tr>`).join('')}</table>`;
      else if (b.lines)
        h += `<div class="box">${b.lines.map((l) => `<p data-cell="${E(q.id)}|line:${E(l.id)}">${E(l.label)} ${T('line:' + l.id, l.text)}${dot(q, 'line:' + l.id)}</p>`).join('')}</div>`;
    }
    h += `<p data-cell="${E(q.id)}|ask">${T('ask', askBody)}${ptMark(q)}${dot(q, 'ask')}</p>`;
    if(side)h+='</div>';
    const bogi = q.blocks.find((b) => b.kind === 'bogi' && b.lines?.some((l) => String(l.text || '').trim()));
    if (bogi)
      h += `<div class="bogi">${bogi.lines.map((l) => `<p data-cell="${E(q.id)}|line:${E(l.id)}">${E(l.label)}. ${T('line:' + l.id, l.text)}${dot(q, 'line:' + l.id)}</p>`).join('')}</div>`;
    if (q.type !== '서술형')
      h += `<div class="choices fit-choices">${q.choices.map((c, i) => `<p data-cell="${E(q.id)}|choice:${E(c.id)}">${CIRCLED[i]} ${T('choice:' + c.id, c.text)}</p>`).join('')}</div>`;
    return h;
  }
  function statsLine(s) {
    if (!s) return '';
    const c = s.countByNumber || {};
    return `정답 ${s.answers.map((a) => (a ? CIRCLED[a - 1] : '·')).join(' ')} · ${[1, 2, 3, 4, 5].map((n) => `${CIRCLED[n - 1]}${c[n] || 0}`).join(' ')} · 최대 연속 ${s.longestRun} · 합계 ${s.pointsTotal}점`;
  }
  return { tex, ptMark, solutionText, paperHtml, statsLine };
}
