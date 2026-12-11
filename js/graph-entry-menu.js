// 「그래프」 들어가는 길 하나(1.8.0 결정 E03, 12-11).
// 아래 탭 「그래프」(⌥G)를 누르면 AI 창이 그래프 「복원」으로 열린다 — 「대화로 만들기」·「직접」은 그 창 위 전환 줄에서.
// Lite·모바일은 AI 창 없이 빈 그래프 편집기를 바로 연다. F 키는 편집기를 바로 연다(tools.js).
// 11-07의 세 갈래 펼침 메뉴는 11-14부터 쓰지 않았고(ONE_ENTRY) 1.8.0에서 코드까지 뺐다.
import { openGraphModal } from './graph/graph-modal.js?v=1.7.0-four-session-integration';

export function initGraphEntryMenu({ button = document.getElementById('graph-tool-open'), openAiWorkflow } = {}) {
  if (!button || button.dataset.graphEntryMenu === 'true') return null;
  button.dataset.graphEntryMenu = 'true';
  const editorOnly = () => document.documentElement.dataset.mode === 'lite'
    || document.documentElement.classList.contains('mobile-image-mode');
  function choose(kind) {
    if (kind === 'direct') openGraphModal();
    else openAiWorkflow?.(kind);
  }
  // AI 창 그래프 전환 줄의 「직접」 → 빈 그래프 편집기(11-14).
  document.addEventListener('click', event => { if (event.target.closest?.('[data-ai-graph-direct]')) { event.preventDefault(); openGraphModal(); } });
  button.addEventListener('click', () => (editorOnly() ? openGraphModal() : openAiWorkflow?.('graph')));
  // ⌘K 명령 팔레트의 「그래프 · …」 세 줄도 같은 길로 간다.
  window.addEventListener('5e:graph-entry', event => choose(event.detail?.kind || 'direct'));
  // main.js가 편집기가 열릴 때 부르던 메뉴 접기 — 메뉴가 없어져 할 일이 없다.
  return { close() {} };
}
