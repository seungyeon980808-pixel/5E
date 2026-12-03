// 1.7.3(시안 3의 10장 ②): 한글(5E_hwp) 그림 「고치기」·두 번 누르기 = 생성·변환과 같은 「직접 편집」 화면.
// 한글에서 꺼낸 그림을 그대로 결과로 두고 직접 편집을 연다. 아래 줄에 그림 종류에 맞는 「그림 편집」「그래프 편집」「그래프로 다시 그리기」와 「⋯」(AI로 바꾸기),
// 오른쪽에 「취소 Esc」「한글에 넣기 ↩」. 한글에 넣기 = 같은 자리·같은 크기로 바꿔 넣고 닫기(고친 것은 먼저 저장).
// ai-panel.js가 install을 부르고, 그 작업이 한글 직접 편집인지(getTarget().direct)·고른 결과·닫기·수정 저장을 넘겨준다.

const AI_ICON = '✦', GRAPH_ICON = '⌇';

export function installHwpDirectEdit({ panel, getTarget, selectedItem, close, saveDraft, signal }) {
  const doc = panel.ownerDocument;
  let row = null, cancel = null;

  const ensureDom = () => {
    const footer = panel.querySelector('.ai-create-result-footer');
    if (!footer) return false;
    if (!row) {
      row = doc.createElement('div');
      row.className = 'ai-hwp-direct-row';
      row.hidden = true;
      // 12-03 시안 38: 그림 종류에 맞는 단추만 크게 — 보통 그림 「그림 편집」「그래프로 다시 그리기」, 5E 그림 「그림 편집」, 그래프 「그래프 편집」.
      // 나머지 길(AI 이미지로·AI 그래프로 바꾸기)은 「⋯」 안에. 종류는 한글 쪽이 알려 준다(window.fiveEHwpFigureKind, 없으면 target.figureKind).
      row.innerHTML = `<button type="button" class="ai-hwp-direct-main" data-ai-hwp-original title="5E_image에서 라벨·선·도형을 객체 그대로 고칩니다(「한글에 넣기」로 이 자리에 돌아옵니다).">그림 편집</button>`
        + `<button type="button" class="ai-hwp-direct-main" data-ai-hwp-graph-edit title="한글 위에서 그래프(좌표·곡선)를 고칩니다." hidden>그래프 편집</button>`
        + `<button type="button" data-ai-hwp-to="graph" data-ai-hwp-redraw title="그림 속 그래프를 AI 그래프 작업으로 다시 그립니다. 결과는 같은 한글 그림 자리에 넣을 수 있습니다.">그래프로 다시 그리기</button>`
        + `<span class="ai-hwp-direct-more"><button type="button" class="ai-hwp-direct-more-toggle" data-ai-hwp-more aria-haspopup="menu" aria-expanded="false" aria-label="다른 방법" title="다른 방법">⋯</button><div class="ai-hwp-direct-menu" role="menu" hidden>`
        + `<button type="button" role="menuitem" data-ai-hwp-menu-original title="5E_image에서 그래프에 단 라벨·선을 객체 그대로 고칩니다.">그림 편집</button>`
        + `<button type="button" role="menuitem" data-ai-hwp-to="image" title="고치던 그림(직접 고친 것 포함)을 AI 이미지 작업으로 넘깁니다.">${AI_ICON} AI 이미지로 바꾸기</button>`
        + `<button type="button" role="menuitem" data-ai-hwp-to="graph" data-ai-hwp-menu-graph title="고치던 그림을 AI 그래프 작업으로 넘깁니다.">${GRAPH_ICON} AI 그래프로 바꾸기</button>`
        + `</div></span>`;
      footer.prepend(row);
      const menu = row.querySelector('.ai-hwp-direct-menu'), more = row.querySelector('[data-ai-hwp-more]');
      const setMenu = open => { menu.hidden = !open; more.setAttribute('aria-expanded', String(open)); };
      row.addEventListener('click', event => {
        if (event.target.closest('[data-ai-hwp-more]')) { setMenu(menu.hidden); return; }
        const to = event.target.closest('[data-ai-hwp-to]')?.dataset.aiHwpTo;
        if (to || event.target.closest('[data-ai-hwp-original],[data-ai-hwp-menu-original],[data-ai-hwp-graph-edit]')) setMenu(false);
        if (to) { void handOff(to); return; }
        if (event.target.closest('[data-ai-hwp-original],[data-ai-hwp-menu-original]')) void openOriginal();
        if (event.target.closest('[data-ai-hwp-graph-edit]')) void openGraph();
      }, { signal });
      // 「⋯」 밖을 누르거나 Esc면 닫는다(Esc는 메뉴만 닫고 화면은 그대로).
      doc.addEventListener('pointerdown', event => { if (!menu.hidden && !row.querySelector('.ai-hwp-direct-more').contains(event.target)) setMenu(false); }, { capture: true, signal });
      doc.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden) { setMenu(false); more.focus(); event.preventDefault(); event.stopImmediatePropagation(); } }, { capture: true, signal });
    }
    if (!cancel) {
      const send = panel.querySelector('[data-ai-exam-send]');
      if (!send) return false;
      cancel = doc.createElement('button');
      cancel.type = 'button';
      cancel.dataset.aiHwpCancel = '';
      cancel.hidden = true;
      cancel.innerHTML = '취소 <kbd class="ui-kbd-hint">Esc</kbd>';
      cancel.title = '한글 그림을 바꾸지 않고 닫습니다 (Esc)';
      send.before(cancel);
      cancel.addEventListener('click', () => close(), { signal });
    }
    return true;
  };

  // 지금 고른 결과(고친 것이 있으면 먼저 저장한 것)를 한 장의 그림으로.
  const currentImage = async () => {
    if (!(await saveDraft())) return null;
    const item = selectedItem();
    return item && String(item.data || '').startsWith('data:image/') ? item : null;
  };

  async function handOff(kind) {
    const target = getTarget();
    if (!target?.direct) return;
    const item = await currentImage();
    if (!item) return;
    const { kind: _kind, direct: _direct, ...hwpTarget } = target;
    close();
    window.dispatchEvent(new CustomEvent('5e:ai-open-reference', { detail: {
      reference: { dataUrl: item.data, name: hwpTarget.label || '한글 그림', sourceKind: 'exam-figure' },
      conversionKind: kind === 'graph' ? 'graph' : 'image', hwpTarget: structuredClone(hwpTarget) } }));
  }

  async function openGraph() {
    const target = getTarget();
    if (!target?.direct) return;
    close();
    window.dispatchEvent(new CustomEvent('5e:hwp-open-graph', { detail: { figureId: target.figureId } }));
  }

  async function openOriginal() {
    const target = getTarget();
    if (!target?.direct) return;
    close();
    window.dispatchEvent(new CustomEvent('5e:hwp-open-original', { detail: { figureId: target.figureId } }));
  }

  const sync = () => {
    if (!ensureDom()) return;
    const target = getTarget(), on = Boolean(target?.direct) && !panel.hidden;
    panel.dataset.aiHwpDirect = String(on);
    if (row.hidden === on) row.hidden = !on;
    // 문항 카드(5E_exam)에서 연 직접 편집에는 「그림 편집」이 돌아갈 한글 그림이 없다 — 감춘다.
    const card = Boolean(target?.examCard);
    let figureKind = target?.figureKind || 'plain';
    try { figureKind = (target?.figureId && window.fiveEHwpFigureKind?.(target.figureId)) || figureKind; } catch { }
    const show = (selector, visible) => { const el = row.querySelector(selector); if (el && el.hidden === visible) el.hidden = !visible; };
    show('[data-ai-hwp-original]', !card && figureKind !== 'graph');
    show('[data-ai-hwp-menu-original]', !card && figureKind === 'graph');// 그래프에 단 라벨·선은 「⋯」 안 「그림 편집」으로
    show('[data-ai-hwp-graph-edit]', !card && figureKind === 'graph');
    show('[data-ai-hwp-redraw]', figureKind === 'plain');
    show('[data-ai-hwp-menu-graph]', figureKind !== 'plain');
    if (row.dataset.figureKind !== figureKind) row.dataset.figureKind = figureKind;
    if (cancel.hidden === on) cancel.hidden = !on;
  };

  // 「한글 직접 편집」으로 연 작업은 열리자마자 직접 편집으로 — 결과 칸이 그려진 뒤 「직접 편집」을 누른다.
  const enterManual = async () => {
    for (let i = 0; i < 40; i += 1) {
      const button = panel.querySelector('.ai-result-modes:not([hidden]) [data-result-mode="manual"]');
      if (button) {
        if (panel.dataset.aiResultMode !== 'manual') button.click();
        // 처음에는 원본과 결과가 같은 그림이라 좌우 비교 대신 수정본 한 칸으로(시안: 그림 한 장 + 도구).
        const single = panel.querySelector('[data-ai-layout-mode="result"]');
        if (single && single.getAttribute('aria-pressed') !== 'true') single.click();
        // 1.7.3(사용자 11-29 「Esc를 눌러도 안 나온다」): 한글 그림을 두 번 눌러 열면 키보드 초점이 한글 편집기 틀 안에 남아
        // Esc가 이 화면에 닿지 않았다 — 초점을 이 화면으로 옮긴다.
        const active = doc.activeElement;
        if (active?.tagName === 'IFRAME' || !panel.contains(active)) { try { active?.blur?.(); } catch { } try { doc.defaultView.focus(); } catch { }
          if (!panel.hasAttribute('tabindex')) panel.tabIndex = -1; panel.focus({ preventScroll: true }); }
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return false;
  };

  // 한글의 AI 그림 「고치기」: 그 AI 작업이 열린 뒤 직접 편집으로(rhwp-exam-workspace.js가 보낸다).
  window.addEventListener('5e:ai-enter-manual', () => { void (async () => {
    for (let i = 0; i < 60 && panel.hidden; i += 1) await new Promise(resolve => setTimeout(resolve, 50));
    if (!panel.hidden) await enterManual();
  })(); }, { signal });

  // 직접 편집 중 Enter = 한글에 넣기(입력칸·단추에 초점이 있으면 그쪽이 먼저).
  doc.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.defaultPrevented || event.repeat || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (panel.hidden || panel.dataset.aiHwpDirect !== 'true') return;
    // 이 화면(AI 창)은 그 자체가 role="dialog"·.modal-overlay다 — 자기 자신은 「다른 창」으로 세지 않는다(F030).
    if (event.target.closest?.('input,textarea,select,button,[contenteditable]:not([contenteditable="false"])')) return;
    const innerDialog = event.target.closest?.('[role="dialog"],[role="alertdialog"]');
    if (innerDialog && !(panel.contains(innerDialog) && innerDialog.matches('.modal-ai'))) return;
    if (doc.querySelector('.cd-overlay, .modal-overlay:not([hidden]):not(#ai-image-panel)')) return;
    // 자르기(↩ = 잘라내기)·지시선/길이 표시를 만드는 중(↩ = 완성)에는 Enter가 그쪽 일이다 — 한글에 넣지 않는다.
    if (panel.dataset.aiCropActive === 'true' || ['leader', 'dimension'].includes(panel.dataset.aiLabelTool)) return;
    const send = panel.querySelector('[data-ai-exam-send]');
    if (!send || send.disabled || send.getAttribute('aria-disabled') === 'true') return;
    event.preventDefault();
    send.click();
  }, { signal });

  return { sync, enterManual };
}
