import { CIRCLED } from '../model/draft-request.js';
import { find2015, notes2022, kiceTitle, originalUrl, cardById, sampleById, sampleTitle } from '../evidence.js';
import { loadCurriculum, findStandards, standardLabel } from '../curriculum.js';

export function installCitations({ $, E, tex }) {
  // ── 근거 칩(11-29): [근거:코드] → 성취기준 원문·해설·범위 / [기출:id] → 원문 문항(5e-exam-pdf 정적 주소)·분석 요지 ──
  let citeAnchor = null,
    citeDelay,
    citeExit,
    citeSerial = 0;
  function hideCitation() {
    clearTimeout(citeDelay);
    clearTimeout(citeExit);
    citeSerial++;
    citeAnchor?.setAttribute('aria-expanded', 'false');
    citeAnchor = null;
    const pop = $('#citePop');
    if (pop) pop.hidden = true;
  }
  function requestCitation(c, delay = 0) {
    clearTimeout(citeExit);
    if (c === citeAnchor && $('#citePop')?.hidden === false) return;
    hideCitation();
    citeAnchor = c;
    const serial = citeSerial;
    citeDelay = setTimeout(
      () =>
        loadCitation(c).catch(() => {
          if (citeSerial === serial) citePop('<p>자료를 불러오지 못했습니다.</p>', c);
        }),
      delay
    );
  }
  function citePop(html, at) {
    if (citeAnchor !== at || !at.isConnected) return;
    let el = $('#citePop');
    if (!el) {
      el = document.createElement('aside');
      el.id = 'citePop';
      el.className = 'cite-pop';
      el.setAttribute('aria-label', '참고 자료');
      document.body.append(el);
    }
    at.setAttribute('aria-expanded', 'true');
    at.setAttribute('aria-controls', el.id);
    el.innerHTML = `<button class="btn sm gh cite-x" aria-label="닫기">×</button>${html}`;
    el.hidden = false;
    el.scrollTop = 0;
    positionCitation(el, at);
  }
  function positionCitation(el, at) {
    const r = at.getBoundingClientRect(),
      width = Math.min(480, innerWidth - 24);
    el.style.width = width + 'px';
    el.style.left = Math.max(12, Math.min(r.left, innerWidth - width - 12)) + 'px';
    const below = innerHeight - r.bottom - 18,
      above = r.top - 18,
      down = below >= Math.min(340, el.scrollHeight) || below > above;
    el.style.maxHeight = Math.min(500, Math.max(80, down ? below : above)) + 'px';
    el.style.top = (down ? r.bottom + 6 : Math.max(12, r.top - 6 - el.offsetHeight)) + 'px';
  }
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const c = e.target.closest?.('.cite');
    if (c) requestCitation(c, 120);
    if (e.target.closest?.('#citePop')) clearTimeout(citeExit);
  });
  document.addEventListener('pointerout', (e) => {
    if (!e.target.closest?.('.cite,#citePop') || e.relatedTarget?.closest?.('.cite,#citePop')) return;
    clearTimeout(citeDelay);
    clearTimeout(citeExit);
    citeExit = setTimeout(hideCitation, 155);
  });
  document.addEventListener('focusin', (e) => {
    if (e.target.matches?.('.cite:focus-visible')) requestCitation(e.target);
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (citeAnchor && e.key === 'Escape') {
        e.stopImmediatePropagation();
        hideCitation();
      }
    },
    true
  );
  $('#scroll').addEventListener(
    'scroll',
    () => {
      // 질문 펼침과 같은 프레임의 자동 스크롤이 방금 올린 근거 요청을 취소하지 않도록 한다.
      if (!citeAnchor || $('#citePop')?.matches(':hover')) return;
      if (citeAnchor.matches(':hover')) {
        const pop = $('#citePop');
        if (pop && !pop.hidden) positionCitation(pop, citeAnchor);
        return;
      }
      hideCitation();
    },
    { passive: true }
  );
  // 12-14 근거 뷰어: 기출은 문항 전체 원문 이미지를 바로 보인다(누르면 크게). 원문 이미지가 있으면 글 속 그림은 중복이라 숨긴다(cq-dup).
  async function showOriginal(holder, kice) {
    try {
      const { citationImage } = await import('../citation-image.js');
      const src = await citationImage(kice);
      if (!holder.isConnected) {
        URL.revokeObjectURL(src);
        return false;
      }
      const img = new Image();
      img.alt = '원문 문항 이미지';
      img.className = 'cite-orig-img';
      await new Promise((ok, no) => {
        img.onload = ok;
        img.onerror = no;
        img.src = src;
      });
      URL.revokeObjectURL(src);
      if (!holder.isConnected) return false;
      holder.replaceChildren(img);
      holder.classList.add('ready');
      return true;
    } catch {
      if (holder.isConnected) {
        holder.textContent = '원문 이미지를 불러오지 못했어요. 아래 글로 확인해 주세요.';
        holder.classList.add('failed');
        holder.removeAttribute('data-cite-original');
        holder.disabled = true;
        const wrap = holder.closest('.has-orig');
        wrap?.classList.remove('has-orig');
        const text = wrap?.querySelector('details');
        if (text) text.open = true;
      }
      return false;
    }
  }
  const kiceQuestionHtml = (q, { dup = false } = {}) => {
    const blocks = (q.blocks || [])
      .map((b) =>
        b.kind === 'figure' && b.figure?.data
          ? `<button type="button" class="cq-image-open${dup ? ' cq-dup' : ''}" aria-label="원문 그림 크게 보기"><img class="cq-fig" src="${E(b.figure.data)}" alt="원문 문항 그림"><span>원문 그림 크게 보기</span></button>`
          : b.kind === 'bogi'
            ? `<div class="cq-bogi"><b>〈보기〉</b>${(b.lines || []).map((l) => `<div>${E(l.label || '')}. ${tex(l.text || '')}</div>`).join('')}</div>`
            : b.kind === 'table'
              ? `<table class="cq-tb">${(b.table?.cells || b.cells || []).map((r) => `<tr>${r.map((c) => `<td>${tex(typeof c === 'object' ? c?.value : c)}</td>`).join('')}</tr>`).join('')}</table>`
              : b.text
                ? `<p>${tex(b.text)}</p>`
                : ''
      )
      .join('');
    const ch = (q.choices || []).map((c, i) => `<span>${CIRCLED[i]} ${tex(c.text || '')}</span>`).join('');
    return `${blocks}<p class="cq-ask">${tex(q.ask || '')}</p><div class="cq-ch">${ch}</div>`;
  };
  document.addEventListener('click', async (e) => {
    const t = e.target;
    if (!t.closest) return;
    if (t.closest('#toast .tact')) {
      const ts = $('#toast'),
        fn = ts._act;
      ts._act = null;
      ts.classList.remove('on', 'act');
      if (fn) await fn();
      return;
    }
    const curriculumButton = t.closest('[data-curriculum-pdf]');
    if (curriculumButton) {
      const { openCurriculumSource } = await import('../curriculum-source.js');
      openCurriculumSource({
        code: curriculumButton.dataset.curriculumPdf,
        edition: curriculumButton.dataset.edition
      });
      return;
    }
    const imageButton = t.closest('.cq-image-open,[data-cite-original]');
    if (imageButton) {
      let dialog = $('#citeImage');
      if (!dialog) {
        dialog = document.createElement('dialog');
        dialog.id = 'citeImage';
        dialog.className = 'cite-image cite-zoom';
        document.body.append(dialog);
        // 12-14 확대: 폭 맞춤(100%)에서 −/+ · 그림 누르기(폭 맞춤 ↔ 200%) · +/− 키
        const zoomTo = (z) => {
          const img = dialog.querySelector('img.cite-zoom-img');
          dialog._zoom = z = Math.min(4, Math.max(1, z));
          const no = dialog.querySelector('.cite-zoom-no');
          if (no) no.textContent = Math.round(z * 100) + '%';
          if (!img) return;
          const fit = dialog.clientWidth - 34;
          img.style.width = z === 1 ? '' : Math.round(fit * z) + 'px';
          img.style.maxWidth = z === 1 ? '' : 'none';
          img.classList.toggle('zoomed', z > 1);
        };
        dialog._zoomTo = zoomTo;
        dialog.addEventListener('click', (event) => {
          if (event.target === dialog || event.target.closest('[data-close-cite-image]')) {
            dialog.close();
            return;
          }
          const z = event.target.closest('[data-zoom]');
          if (z) {
            const s = [1, 1.5, 2, 3, 4],
              i = s.findIndex((v) => v >= (dialog._zoom || 1) - 1e-6);
            zoomTo(
              z.dataset.zoom === 'fit'
                ? 1
                : s[Math.min(s.length - 1, Math.max(0, i + (z.dataset.zoom === '+' ? 1 : -1)))]
            );
            return;
          }
          if (event.target.closest('img.cite-zoom-img')) zoomTo((dialog._zoom || 1) > 1 ? 1 : 2);
        });
        dialog.addEventListener('keydown', (event) => {
          if (event.metaKey || event.ctrlKey || event.altKey) return;
          if (event.key === '+' || event.key === '=') {
            event.preventDefault();
            dialog.querySelector('[data-zoom="+"]')?.click();
          } else if (event.key === '-') {
            event.preventDefault();
            dialog.querySelector('[data-zoom="-"]')?.click();
          } else if (event.key === '0') {
            event.preventDefault();
            zoomTo(1);
          }
        });
        dialog.addEventListener('close', () => {
          dialog._load?.abort();
          if (dialog._url) {
            URL.revokeObjectURL(dialog._url);
            dialog._url = null;
          }
        });
      }
      dialog.innerHTML =
        '<form method="dialog" class="cite-zoom-bar"><button type="button" class="btn cite-cur-icon" data-zoom="-" aria-label="축소">−</button><span class="cite-zoom-no">100%</span><button type="button" class="btn cite-cur-icon" data-zoom="+" aria-label="확대">+</button><button type="button" class="btn" data-zoom="fit">폭 맞춤</button><span class="cite-zoom-gap"></span><button class="btn" data-close-cite-image aria-label="원문 이미지 닫기">닫기</button></form><p role="status">원문 이미지 불러오는 중…</p>';
      dialog._zoom = 1;
      dialog.showModal();
      const controller = new AbortController();
      dialog._load = controller;
      try {
        let src = imageButton.querySelector('img')?.src;
        if (imageButton.dataset.citeOriginal) {
          const item = JSON.parse(imageButton.dataset.citeOriginal);
          const { citationImage } = await import('../citation-image.js');
          src = await citationImage(item, { signal: controller.signal });
          if (controller.signal.aborted) {
            URL.revokeObjectURL(src);
            return;
          }
          dialog._url = src;
        }
        controller.signal.throwIfAborted();
        const img = document.createElement('img');
        img.src = src;
        img.alt = '원문 문항 이미지';
        img.className = 'cite-zoom-img';
        img.title = '눌러서 확대·폭 맞춤';
        dialog.querySelector('[role="status"]').replaceWith(img);
      } catch (error) {
        if (!controller.signal.aborted)
          dialog.querySelector('[role="status"]').textContent =
            '원문 이미지를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.';
      }
      return;
    }
    const c = t.closest('.cite');
    if (c) {
      e.preventDefault();
      requestCitation(c);
    } else if (t.closest('.cite-x') || !t.closest('#citePop')) hideCitation();
  });
  async function loadCitation(c) {
    if (c.dataset.std) {
      const code = '[' + c.dataset.std.replace(/^\[|\]$/g, '') + ']';
      citePop(`<p class="note2">찾는 중…</p>`, c);
      let rows = [];
      try {
        rows = (await findStandards(await loadCurriculum(), { code, limit: 1 })).map((x) => ({
          ed: '2022 개정',
          label: standardLabel(x),
          text: x.text,
          code: x.code
        }));
      } catch {}
      if (!rows.length)
        rows = (await find2015({ code, limit: 1 })).map((x) => ({
          ed: '2015 개정',
          label: `2015 개정 · ${x.course}${x.unit ? ' · ' + x.unit : ''} · ${x.code}`,
          text: x.text,
          commentary: x.commentary,
          limits: x.limits,
          code: x.code
        }));
      else {
        const n = await notes2022(code);
        if (n) Object.assign(rows[0], n);
      }
      // 11-30: 같은 코드가 2015·2022 두 판에 다 있으면(191개) 둘 다 보여 준다(판을 잘못 고르지 않게)
      if (rows[0]?.ed === '2022 개정') {
        const o = (await find2015({ code, limit: 1 }))[0];
        if (o && o.text !== rows[0].text) rows[0].also2015 = o;
      }
      const x = rows[0];
      citePop(
        x
          ? `<p class="note2">${E(x.label)}</p><button type="button" class="btn" data-curriculum-pdf="${E(code)}" data-edition="${E(x.ed)}">${E(x.ed)} 원문 PDF 이미지 보기</button><p class="cp-std">${E(x.text)}</p>${(x.commentary || []).length ? `<p class="note2">성취기준 해설</p>${x.commentary.map((t) => `<p>${E(t)}</p>`).join('')}` : ''}${(x.limits || []).length ? `<p class="note2">범위·고려 사항</p>${x.limits.map((t) => `<p>${E(t)}</p>`).join('')}` : ''}${x.also2015 ? `<p class="note2">같은 코드의 2015 개정 성취기준 · ${E(x.also2015.course)}</p><button type="button" class="btn" data-curriculum-pdf="${E(code)}" data-edition="2015 개정">2015 개정 원문 PDF 이미지 보기</button><p class="cp-std">${E(x.also2015.text)}</p>` : ''}`
          : `<p>${E(code)} — 앱에 실린 교육과정에서 찾지 못했어요.</p>`,
        c
      );
      return;
    }
    if (c.dataset.sample) {
      const x = await sampleById(c.dataset.sample);
      citePop(
        x
          ? `<p class="note2"><b>${E(sampleTitle(x.id))}</b>${x.points ? ` · ${E(x.points)}점` : ''}${x.answer ? ` · 정답 ${E(x.answer)}` : ''} · 평가원 공개</p><div class="cq"><p>${E(x.stem)}</p>${x.figure ? `<p class="note2">${E(x.figure)}(그림은 책자에서)</p>` : ''}${(x.bogi || []).length ? `<div class="cq-bogi"><b>〈보기〉</b>${x.bogi.map((b) => `<div>${E(b)}</div>`).join('')}</div>` : ''}<div class="cq-ch">${(x.choices || []).map((c) => `<span>${E(c)}</span>`).join('')}</div></div><div class="cp-card"><p>${(x.standards || []).map((s) => E(s.code)).join(' ')} · ${E(x.behavior || '')}</p>${x.intent ? `<p>출제 의도: ${E(x.intent)}</p>` : ''}${x.teaching ? `<p>교수·학습: ${E(x.teaching)}</p>` : ''}</div>`
          : '<p>예시문항을 찾지 못했어요.</p>',
        c
      );
      return;
    }
    if (c.dataset.kice) {
      const id = c.dataset.kice;
      citePop(`<p class="note2">${E(kiceTitle(id))} · 원문 받는 중…</p>`, c);
      const [orig, card] = await Promise.all([
        fetch(originalUrl(id), { credentials: 'omit' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        cardById(id)
      ]);
      // 12-14 근거 뷰어: 코드 표시 · 문항 전체 원문 이미지 바로 · 글은 접고 중복 그림 숨김 · 분석 요지 접기
      const q = orig?.question;
      const sum = card
        ? `<details class="cp-card cp-fold"><summary>분석 요지(AI 분석 · 참고용)</summary>${card.std ? `<p>성취기준 ${E(card.std)}${card.diff ? ` · 난이도 ${E(card.diff)}` : ''}${card.template ? ` · 출제 틀 「${E(card.template)}」` : ''}</p>` : ''}${card.trap ? `<p>함정: ${E(card.trap)}</p>` : ''}${(card.statements || []).length ? `<p>${card.statements.map((s) => `${E(s.label)} ${s.truth ? '참' : '거짓'}${s.truth === false && s.technique ? `(${E(s.technique)})` : ''}`).join(' · ')}</p>` : ''}</details>`
        : '';
      const box = q?.kice?.pdfFile && q?.kice?.box;
      const codes = `<p class="cp-codes"><code>${E(id)}</code>${
        card?.std
          ? String(card.std)
              .split(/[\s,]+/)
              .filter(Boolean)
              .map((s) => `<code>${E(s)}</code>`)
              .join('')
          : ''
      }</p>`;
      citePop(
        `<p class="note2"><b>${E(kiceTitle(id))}</b>${card?.points ? ` · ${E(card.points)}점` : ''}${card?.answer ? ` · 정답 ${(card.answer || []).map((n) => CIRCLED[n - 1]).join(',')}` : ''}</p>${codes}${q ? (box ? `<div class="cite-orig-wrap has-orig"><button type="button" class="cite-orig" data-cite-original="${E(JSON.stringify(q.kice))}" aria-label="원문 문항 크게 보기"><span>원문 이미지 불러오는 중…</span></button><details class="cp-fold cp-text"><summary>문항 글자 보기</summary><div class="cq">${kiceQuestionHtml(q, { dup: true })}</div></details></div>` : `<div class="cq">${kiceQuestionHtml(q)}</div>`) : card ? '<p>원문을 받지 못했어요(인터넷 연결을 확인해 주세요).</p>' : '<p>이 번호의 평가원 문항을 앱 자료에서 찾지 못했어요. 없는 번호일 수 있으니 그대로 믿지 마세요.</p>'}${sum}`,
        c
      );
      const holder = citeAnchor === c && $('#citePop .cite-orig');
      if (holder && box) void showOriginal(holder, q.kice);
    }
  }
  return { showOriginal, kiceQuestionHtml };
}
