export function installAttachments({ state, $, toast, drawAtt, renderChrome, drawerMod }) {
  // 첨부는 전송 전까지 현재 입력칸에만 귀속한다. 다른 대화로 자동 전송하지 않는다.
  const attachmentDrafts = new Map();
  const draftId = () => (state.view === 'home' ? 'home' : state.work.projectId + ':' + (state.sub || ''));
  function attachmentsFor(key = draftId()) {
    if (!attachmentDrafts.has(key)) attachmentDrafts.set(key, { files: [], loading: 0 });
    return attachmentDrafts.get(key);
  }
  async function imageFile(file) {
    if (file.size > 24000000) throw Error('그림 한 장은 24MB 이내로 골라 주세요.');
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const g = canvas.getContext('2d');
      g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      let data = canvas.toDataURL('image/png');
      if (data.length > 5600000) {
        g.globalCompositeOperation = 'destination-over';
        g.fillStyle = 'white';
        g.fillRect(0, 0, canvas.width, canvas.height);
        data = canvas.toDataURL('image/jpeg', 0.86);
      }
      if (data.length > 6000000 || !data.startsWith('data:image/')) throw Error('그림 용량을 줄여 주세요.');
      return { name: file.name || '그림.png', data };
    } finally {
      bitmap.close();
    }
  }
  async function attachImages(items, convert) {
    if (!items.length) return;
    const key = draftId(),
      draft = attachmentsFor(key);
    if (draft.files.length + draft.loading + items.length > 6) {
      toast('그림은 한 번에 6장까지 첨부할 수 있어요.');
      return;
    }
    draft.loading += items.length;
    try {
      const batch = [];
      for (const item of items) batch.push(await convert(item));
      draft.files.push(...batch);
      if (key === draftId()) {
        renderChrome();
        drawAtt();
        $(state.view === 'home' ? '#homeIn' : '#input').focus();
        toast('그림 ' + draft.files.length + '장을 첨부했어요.');
      }
    } catch (e) {
      toast('그림을 첨부하지 못했어요. ' + e.message);
    } finally {
      draft.loading -= items.length;
    }
  }
  function receiveClips(ids) {
    return attachImages([...new Set(ids)], async (id) => {
      const it = await (await drawerMod()).clipGet(id);
      if (!it?.src?.startsWith('data:image/')) throw Error('그림 자료를 골라 주세요.');
      const file = await (await fetch(it.src)).blob();
      return { ...(await imageFile(file)), name: it.name || '그림.png' };
    });
  }
  const fileImages = (dt) => Array.from(dt?.files || []).filter((f) => f.type.startsWith('image/'));
  for (const field of [$('#homeIn'), $('#input')])
    field.addEventListener('paste', (e) => {
      const files = fileImages(e.clipboardData);
      if (!files.length) return;
      e.preventDefault();
      void attachImages(files, imageFile);
    });
  return { attachmentDrafts, draftId, attachmentsFor, imageFile, attachImages, receiveClips, fileImages };
}
