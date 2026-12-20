import * as X from '../model/examset.js';

export function installClipboard({
  state,
  $,
  $$,
  toast,
  nowIso,
  note,
  post,
  save,
  imageFile,
  attachImages,
  receiveClips,
  fileImages,
  render,
  workspaceTabs,
  openProposals,
  isFigChange,
  closeAll
}) {
  // ── 그림: 두 번 누르면 클립보드에 넣고 image로(결정 V4) · 클립보드 서랍(결정 V3) ──
  const drawerMod = () => import('../../../js/drawer.js?v=1.7.0-four-session-integration');
  const CLIP_MIME = 'application/x-5e-drawer';
  function openBodyClip(open) {
    closeAll();
    post({ action: 'clipboard', ...(typeof open === 'boolean' ? { open } : {}) });
    note('clip-body');
  }
  // 단추·메뉴에 적는 여는 키: 본체 클립보드 설정 값(⌥V·⌃V·⌥⌘V, 윈도우 Alt+V…). 꺼 두었으면 키 글을 감춘다(옆줄 단추로 엶).
  function clipKeyLabel() {
    try {
      return window.parent.fiveEClipboard?.openKey?.() || '';
    } catch {
      return '';
    }
  }
  function paintClipKeys() {
    const k = clipKeyLabel();
    const el = $('#bClip kbd');
    if (el) {
      el.textContent = k;
      el.hidden = !k;
    }
  }
  // 12-11 A04: 옛 서랍(toggleClip·renderClip·.clipi)은 뺐다. 「끌어서 대화·그림 칸에 넣기」는 본체 5E 클립보드(띠·크게)의 카드가 한다 —
  // 카드를 이 문서의 대화 입력칸·시험지 그림 칸에 끌어 놓으면 받는다. 끄는 동안 놓을 칸 점선은 본체가 알려 준다({action:'clip-drag'}).
  const dropTarget = (t) =>
    t.closest?.('#t-review img.fig,#t-sheet img.fig,[data-figslot]') ||
    $(state.view === 'home' ? '.hcomp' : '.composer');
  document.addEventListener('dragover', (e) => {
    const types = Array.from(e.dataTransfer?.types || []);
    if (!types.includes(CLIP_MIME) && !types.includes('Files')) return;
    const d = dropTarget(e.target);
    $$('.hx-drop').forEach((x) => {
      if (x !== d) x.classList.remove('hx-drop');
    });
    e.preventDefault();
    d?.classList.add('hx-drop');
  });
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) $$('.hx-drop').forEach((x) => x.classList.remove('hx-drop'));
  });
  document.addEventListener('drop', async (e) => {
    const id = e.dataTransfer?.getData(CLIP_MIME),
      d = dropTarget(e.target);
    $$('.hx-drop').forEach((x) => x.classList.remove('hx-drop'));
    document.body.classList.remove('hx-dragging');
    if (!id) {
      if (e.dataTransfer?.files?.length) {
        e.preventDefault();
        void attachImages(fileImages(e.dataTransfer), imageFile);
      }
      return;
    }
    e.preventDefault();
    if (d.matches('.composer,.hcomp')) {
      let ids;
      try {
        ids = JSON.parse(e.dataTransfer.getData('application/x-5e-drawer-ids'));
      } catch {}
      void receiveClips(Array.isArray(ids) && ids.length ? ids : [id]);
      return;
    }
    const owner = state.work;
    const [mod, { clipImageEdit }] = await Promise.all([
      drawerMod(),
      import('../../../js/editable-label-clip.js')
    ]);
    const it = await mod.clipGet(id);
    if (!it?.src || owner !== state.work || !d.isConnected) return;
    const imageEdit = clipImageEdit(it);
    const [qid, bid] = (d.dataset.figslot || d.dataset.cell || '').split('|');
    const q = state.work.questions.find((x) => x.id === qid);
    if (!q) return;
    const key = d.dataset.figslot ? 'block:' + bid : bid;
    const b = q.blocks.find((x) => 'block:' + x.id === key);
    if (!b) return;
    // 직접 교체한 그림에서 예전 그래프 편집기가 열려 덮어쓰지 않게 한다.
    if (q.authoring?.figures) q.authoring.figures = q.authoring.figures.filter((f) => f.blockId !== b.id);
    if (q.figureSpecs) q.figureSpecs = q.figureSpecs.filter((s) => s.blockId !== b.id);
    b.figure = { name: it.name + '.png', data: it.src, ...(it.w ? { width: it.w, height: it.h } : {}) };
    if (imageEdit) {
      const spec = { kind: 'image', blockId: b.id, description: it.name || '', done: true };
      (q.figureSpecs ??= []).push(spec);
      state.session.linkFigure(q, b, spec, { imageEdit, engine: 'image-editor' });
    }
    X.lockCell(q, key);
    for (const p of openProposals().filter(
      (p) =>
        p.qid === q.id &&
        p.changes.length &&
        p.changes.every((c) => isFigChange(q, c) && (c.id === b.id || c.id === b.label))
    )) {
      p.state = 'applied';
      for (const cid of p.comments || [])
        if (state.work.comments.some((c) => c.id === cid)) X.updateComment(state.work, cid, { status: 'applied' });
      state.session.resolved.set(p.id, { kind: 'edit', qid: q.id, summary: p.summary });
    }
    state.work.pendingEdits = [
      ...(state.work.pendingEdits || []),
      { qid: q.id, key, label: '그림 바꿈(클립보드)', at: nowIso() }
    ];
    state.work.dirty = true;
    save();
    render();
    // 여러 객체가 합쳐진 그림은 미리보기만 들어가므로 잘라낸 편집 원본을 남긴다.
    if (imageEdit || !mod.clipItemEditable(it)) void mod.clipConsume(id);
    toast(
      `${q.number}번 그림을 바꿨어요 · 직접 넣은 그림이라 잠겨 있고, 다음 「판 올리기」 때 판에 들어가요`,
      3200
    );
    note('clip-to-figure', { no: q.number });
  });
  // 개편21-②: 보낸 이미지 클릭 확대
  document.addEventListener('click', (e) => {
    const ut = e.target.closest?.('.u-thumb');
    if (ut) {
      const d = document.createElement('dialog');
      d.className = 'hx-image-view';
      const img = new Image();
      img.src = ut.src;
      img.alt = ut.alt;
      d.append(img);
      document.body.append(d);
      d.onclick = () => d.close();
      d.onclose = () => d.remove();
      d.showModal();
      return;
    }
  });
  document.addEventListener('dblclick', (e) => {
    const hi = e.target.closest?.('.himg');
    if (hi)
      workspaceTabs.openChat(
        (state.sub ? state.session?.subThread(state.sub) : state.work.chat)[+hi.dataset.himg]
      );
  });
  return { drawerMod, openBodyClip, paintClipKeys };
}
