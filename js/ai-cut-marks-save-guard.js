// 1.7.3 F035(우선순위 13번 「묻기」): 지연 자르기 선을 남긴 채 「수정 저장」(⌘S 포함)을 누르면 말없이 버리지 않고 묻는다.
//   「자를 곳 n개가 남아 있어요」 · 버리고 저장 / 자르고 저장(기본) · 취소(Esc) — 앱 확인 창(js/ui-dialogs.js showConfirm) 모양 그대로.
import { showConfirm } from './ui-dialogs.js?v=1.7.0-four-session-integration';

export function installCutMarksSaveGuard({ panel, crop, signal, confirm = showConfirm }) {
  let passing = false, asking = false;
  panel.addEventListener('click', event => {
    const save = event.target.closest?.('[data-ai-edit-save]');
    if (!save || passing) return;
    const count = crop?.pendingMarks?.() || 0;
    if (!count) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (asking) return;
    asking = true;
    void (async () => {
      try {
        const choice = await confirm('확정하지 않은 지연 자르기 선이 있습니다. 선대로 잘라서 저장할까요?', {
          title: `자를 곳 ${count}개가 남아 있어요`, icon: 'warn', cancelText: '취소', cancelValue: 'cancel',
          extra: [{ label: '버리고 저장', value: 'discard', role: 'discard' }], okText: '자르고 저장', okValue: 'cut' });
        if (choice === 'cancel' || !save.isConnected) return;
        if (choice === 'cut') await crop.cutPendingMarks(); else crop.dropPendingMarks();
        if (save.hidden || save.disabled) return;
        passing = true;
        try { save.click(); } finally { passing = false; }
      } finally { asking = false; }
    })();
  }, { capture: true, signal });
}
