// 편집기를 열거나 저장하는 동안 들어온 두 번째 전달이 첫 문서를 덮어쓰지 않도록 한다.
export function createDocumentTransfer({open, blocked, setBusy, save, load}) {
  let pending = false;
  return async function transfer(bytes, name) {
    if (pending || blocked()) throw Error('현재 한글 그림 작업을 마친 뒤 시험지를 보내세요.');
    pending = true;
    try {
      const copy = new Uint8Array(bytes);
      const filename = String(name || '5E_exam 시험지').replace(/[\\/:*?"<>|]/g, ' ').slice(0, 180) + '.hwpx';
      await open();
      if (blocked()) throw Error('한글 편집기가 준비된 뒤 다시 보내세요.');
      setBusy(true);
      try {
        await save();
        await load(copy, filename);
      } finally {
        setBusy(false);
      }
    } finally {
      pending = false;
    }
  };
}
