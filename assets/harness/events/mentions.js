import { findKice, kiceTitle, cardById } from '../evidence.js';

export function installMentions({ state, selectThread, $, E, toast, post, tex, render }) {
  const mentions = document.createElement('div');
  mentions.id = 'questionMentions';
  mentions.hidden = true;
  document.body.append(mentions);
  let mentionIndex = 0,
    mentionField = null;
  let searchVersion = 0;
  function hideMentions() {
    searchVersion++;
    mentions.hidden = true;
    mentionField?.removeAttribute('aria-activedescendant');
    mentionField = null;
  }
  function shortRef(id) {
    return String(id).replace(/^([pcbe][12])_20(\d\d)_(\d\d)_(\d\d)$/, '$1_$2$3$4');
  }
  const refPattern = /^([pcbe][12])_(\d\d)(\d\d)(\d\d)$/i;
  function longRef(code) {
    return code.toLowerCase().replace(refPattern, '$1_20$2_$3_$4');
  }
  async function suggestPast(ta, token, term) {
    hideMentions();
    const version = searchVersion,
      start = ta.selectionStart - token.length;
    const rows = refPattern.test(term)
      ? [await cardById(longRef(term))].filter(Boolean)
      : (await findKice({ query: term, limit: 5 })).results;
    if (version !== searchVersion || !rows?.length || document.activeElement !== ta) return;
    mentionField = ta;
    mentionIndex = 0;
    mentions.innerHTML = rows
      .map((r, i) => {
        const id = r.ref || r.id;
        return (
          '<div><button id="past-ref-' +
          i +
          '"><strong>' +
          E(shortRef(id)) +
          '</strong><span>' +
          E(kiceTitle(id)) +
          '<small>' +
          E(String(r.keyIdea || r.ask || r.template || '').slice(0, 110)) +
          '</small></span></button></div>'
        );
      })
      .join('');
    mentions.onclick = (e) => {
      const i = [...mentions.querySelectorAll('button')].indexOf(e.target.closest('button'));
      if (i < 0) return;
      ta.setRangeText(shortRef(rows[i].ref || rows[i].id) + ' ', start, ta.selectionStart, 'end');
      hideMentions();
      ta.focus();
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    };
    placeMentions(ta);
  }
  function updateMentions(ta) {
    searchVersion++;
    const token = ta.value.slice(0, ta.selectionStart).split(/\s/).pop();
    if (ta.selectionStart === ta.selectionEnd && (/^#.+/.test(token) || refPattern.test(token))) {
      void suggestPast(ta, token, token.replace(/^#/, '')).catch(() => hideMentions());
      return;
    }
    const match = ta.value.slice(0, ta.selectionStart).match(/(?:^|\s)@([^\s@]*)$/);
    if (!match || ta.selectionStart !== ta.selectionEnd) return hideMentions();
    const term = match[1].replace(/번$/, '').toLowerCase(),
      start = ta.selectionStart - match[1].length - 1;
    const excerpt = (q) =>
      (q.blocks || [])
        .map((b) => b.text || b.figure?.name || '')
        .filter(Boolean)
        .join(' ');
    const rows =
      state.view === 'work'
        ? state.work.questions.filter(
            (q) => String(q.number).startsWith(term) || [q.ask, excerpt(q)].join(' ').toLowerCase().includes(term)
          )
        : [];
    mentionIndex = 0;
    mentionField = ta;
    mentions.innerHTML =
      rows
        .map((q) => {
          const image = q.blocks?.find((b) => b.figure?.data)?.figure.data;
          const body = excerpt(q),
            title = q.ask || body || '문항';
          return `<div><button id="mention-${E(q.number)}"><strong>${E(q.number)}번</strong>${image ? `<img src="${E(image)}" alt="">` : ''}<span>${tex(String(title).slice(0, 150))}<small>${E([q.points ? q.points + '점' : '', q.ask ? body.slice(0, 120) : ''].filter(Boolean).join(' · '))}</small></span></button><button aria-label="${E(q.number)}번 문항 대화 열기">문항 대화</button></div>`;
        })
        .join('') ||
      `<p>${state.view === 'work' && state.work.questions.length ? '일치하는 문항이 없습니다.' : '이 대화에 아직 문항이 없습니다.'}<button>라이브러리에서 찾기</button></p>`;
    mentions.onclick = (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const q = rows[[...mentions.children].indexOf(btn.parentElement)],
        chat = btn.previousElementSibling;
      if (chat && state.session?.busy) {
        toast('진행 중인 답변이 끝나면 열 수 있어요.');
        return;
      }
      ta.setRangeText(q && !chat ? '@' + q.number + '번 ' : '', start, ta.selectionStart, 'end');
      hideMentions();
      if (!q) {
        post({ action: 'library' });
        return;
      }
      if (chat) {
        selectThread(q.id);
        render();
      }
      ta.focus();
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    };
    placeMentions(ta);
  }
  function placeMentions(ta) {
    const r = ta.getBoundingClientRect();
    mentions.style.width = Math.min(490, r.width) + 'px';
    mentions.style.left = r.left + 'px';
    mentions.style.bottom = innerHeight - r.top + 10 + 'px';
    mentions.style.maxHeight = Math.max(80, r.top - 24) + 'px';
    mentions.hidden = false;
    markMention();
  }
  function markMention() {
    const rows = mentions.querySelectorAll('div');
    rows.forEach((row, i) => row.classList.toggle('on', i === mentionIndex));
    const row = rows[mentionIndex];
    if (!row) return;
    mentionField.setAttribute('aria-activedescendant', row.firstChild.id);
    row.scrollIntoView({ block: 'nearest' });
  }
  mentions.onmousedown = (e) => e.preventDefault();
  document.addEventListener('pointerdown', (e) => {
    if (!mentions.contains(e.target) && e.target !== mentionField) hideMentions();
  });
  for (const ta of [$('#input'), $('#homeIn')]) {
    ta.setAttribute('aria-controls', mentions.id);
    for (const event of ['input', 'click', 'compositionend'])
      ta.addEventListener(event, (e) => {
        if (!e.isComposing) updateMentions(ta);
      });
    ta.addEventListener(
      'keydown',
      (e) => {
        if (mentionField !== ta || e.isComposing) return;
        const n = mentions.querySelectorAll('div').length;
        if (['Escape', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.key)) {
          hideMentions();
          if (e.key !== 'Escape') return;
        } else if (n && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
          mentionIndex = (mentionIndex + n + (e.key === 'ArrowUp' ? -1 : 1)) % n;
          markMention();
        } else if (n && e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey)
          mentions.querySelector('.on button').click();
        else {
          if (e.key === 'Enter') hideMentions();
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true
    );
  }
  $('#bAt').onclick = () => {
    const input = $('#input');
    input.setRangeText(
      input.selectionStart && !/\s/.test(input.value[input.selectionStart - 1]) ? ' @' : '@',
      input.selectionStart,
      input.selectionEnd,
      'end'
    );
    input.focus();
    updateMentions(input);
  };
  return { shortRef, refPattern, longRef };
}
