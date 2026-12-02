// 1.7.3 F038: AI 결과 직접 편집 창의 Esc를 「한 겹씩 벗기기」(js/escape-layers.js escapeLadder)로.
//   ① 그리던 것 취소(만들던 지시선·길이 표시) → ② 선택 해제(라벨·조각) → ③ 선택 도구로(텍스트·지시선·길이 표시) → ④ 창 닫기.
//   ④에서 저장하지 않은 편집이 있으면 한 번에 닫지 않는다 — 알림을 보이고, 이어서 한 번 더 누르면 닫는다(편집은 다시 열면 남아 있다).
// 자르기·지우개가 켜져 있으면 그 도구가 자기 Esc 층으로 먼저 받는다(자르기: 그리던 것→영역→고른 선→선택 도구, 지우개: 문지르던 획→도구 끔).
import { escapeLadder, registerEscapeLayer } from './escape-layers.js?v=1.7.0-four-session-integration';

const CONFIRM_MS = 3000;

export function installAiEditEscape({ panel, host, labelEditor, crop, chooseSelect, hasUnsaved, close, status, signal }) {
  if (!host) return { sync() {} };
  const win = panel.ownerDocument.defaultView;
  let armedAt = 0;
  const labelTool = () => panel.dataset.aiLabelEditing === 'true' ? labelEditor?.tool?.() : 'select';
  const ladder = escapeLadder([
    { when: () => Boolean(labelEditor?.drawing?.()), run: () => labelEditor.cancelDrawing() },
    { when: () => Boolean(labelEditor?.hasSelection?.()) || Boolean(crop?.pieces?.selected?.()),
      run: () => { labelEditor?.clearSelection?.(); crop?.pieces?.clearSelection?.(); } },
    { when: () => labelTool() && labelTool() !== 'select', run: () => { chooseSelect(); status('선택 도구로 돌아왔습니다.', 'ok'); } },
    { when: () => hasUnsaved() && Date.now() - armedAt > CONFIRM_MS,
      run: () => { armedAt = Date.now(); status('저장하지 않은 편집이 있습니다 · Esc를 한 번 더 누르면 창을 닫습니다(편집은 다시 열면 남아 있습니다).', 'warn'); } },
    { when: () => true, run: () => { armedAt = 0; close(); } },
  ]);
  const unregister = registerEscapeLayer(host, () => ladder());
  // 직접 편집 중이고 자르기·지우개가 꺼져 있을 때만 이 층이 Esc를 받는다(아니면 창 전체의 Esc 층 그대로).
  function sync() {
    const on = !panel.hidden && panel.dataset.aiResultMode === 'manual' && !crop?.active?.() && panel.dataset.aiLocalEraseActive !== 'true';
    if (host.hasAttribute('data-escape-layer') !== on) host.toggleAttribute('data-escape-layer', on);
    if (!on) armedAt = 0;
  }
  for (const name of ['5e:ai-crop-tool-change', '5e:ai-local-erase-tool-change', '5e:ai-label-tool-change']) panel.addEventListener(name, sync, { signal });
  const observer = new win.MutationObserver(sync);
  observer.observe(panel, { attributes: true, attributeFilter: ['hidden', 'data-ai-result-mode', 'data-ai-local-erase-active', 'data-ai-crop-active'] });
  signal?.addEventListener('abort', () => { observer.disconnect(); unregister(); host.removeAttribute('data-escape-layer'); }, { once: true });
  sync();
  return { sync };
}
