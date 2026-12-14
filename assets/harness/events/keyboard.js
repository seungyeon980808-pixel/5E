import { flowOf, nextFlow } from '../model/turn-policy.js';

export function installComposerKeys({ state, $, $$, send, renderComposer, pickPermission, sendKey }) {
  // ── 입력 ──
  function composerKeydown(e, submit) {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.shiftKey || e.altKey) return;
    const modified = e.metaKey || e.ctrlKey;
    if (modified === (sendKey() === 'mod')) {
      e.preventDefault();
      if (!e.repeat) submit();
    } else if (modified) {
      e.preventDefault();
      const field = e.currentTarget;
      field.setRangeText('\n', field.selectionStart, field.selectionEnd, 'end');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  $('#bSend').onclick = () => {
    if (state.session?.agentRun || state.session?.stopActions.size) {
      state.session?.agentRun?.stop();
      for (const stop of [...state.session?.stopActions]) stop();
      renderComposer();
      return;
    }
    void send();
  };
  $('#input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') composerKeydown(e, send);
    else if (e.key === 'Tab' && e.shiftKey && state.session?.agentOn() && state.work) {
      e.preventDefault();
      pickPermission(nextFlow(flowOf(state.work.ui)));
    }
  }); // 시안 ③: ⇧Tab
  $('#bPerm').onclick = (e) => {
    e.stopPropagation();
    $('#permBox').classList.toggle('open');
  };
  for (const b of $$('#permBox .hx-pm[data-perm]'))
    b.onclick = (e) => {
      e.stopPropagation();
      pickPermission(b.dataset.perm);
    };
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('#permBox')) $('#permBox')?.classList.remove('open');
  });
  return { composerKeydown };
}
