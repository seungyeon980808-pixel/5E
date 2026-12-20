import { copyToClipboard } from './clip-copy.js?v=1.7.0-four-session-integration';
// 5E_hwp 그림 복사 알림(11-29). rhwp는 고른 그림을 ⌘C·「복사」하면 그림(PNG)을 클립보드에 쓰고, 못 쓰면 조용히 글자(「[그림]」)만 남긴다.
// 글자만 남는 것은 rhwp 원래 동작이라 그대로 두고, 그림으로는 복사되지 않았음을 상태 줄로 알린다.
export const PICTURE_COPY_FAILED = '그림을 이미지로 복사하지 못해 글자(「[그림]」)만 복사했습니다 — 다시 복사해 보세요.';
const hasImage = items => [...(items || [])].some(item => [...(item?.types || [])].some(type => /^image\//.test(type)));
// 지금 고른 것이 rhwp가 그림으로 복사하는 것(그림 개체)인지 — rhwp performCopy·copy 처리와 같은 조건.
export function selectedImagePicture(input) {
  try {
    const cursor = input?.cursor;
    if (!cursor?.isInPictureObjectSelection?.()) return false;
    return cursor.getSelectedPictureRef?.()?.type === 'image';
  } catch { return false; }
}

// clipboard: 편집기 창의 navigator.clipboard. notify(message): 실패 알림. timeout: 그림을 쓰려 하지도 못하고 끝난 경우(그림 읽기 실패)를 잡는 시간.
// copy(items): 1.7.3 — 그림 복사를 5E 복사 하나(clip-copy.js)로 돌린다(600 dpi·실제 크기·5E 클립보드·날아가기). 없으면 rhwp 원래 쓰기.
export function createPictureCopyWatch({ clipboard, notify, copy = null, timeout = 5000, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let pending = null;
  const fail = () => { try { notify?.(PICTURE_COPY_FAILED); } catch { } };
  const settle = () => { if (!pending) return null; const p = pending; pending = null; clearTimer(p.timer); return p; };
  if (clipboard && typeof clipboard.write === 'function' && !clipboard.write.fiveEPictureWatch) {
    const original = clipboard.write.bind(clipboard);
    const write = items => {
      // 사용자 동작 안에서 바로 쓴다(Safari는 동작 밖 쓰기를 막음).
      if (pending && hasImage(items)) {
        settle();
        const result = typeof copy === 'function' ? new Promise(resolve => resolve(copy(items))).then(r => { if (r && r.ok === false) throw r.error || new Error('copy failed'); }) : original(items);
        Promise.resolve(result).catch(fail);
        return result;
      }
      return original(items);
    };
    write.fiveEPictureWatch = true;
    try { clipboard.write = write; } catch { }
  }
  return {
    // 그림 복사가 시작될 때 부른다. 정해진 시간 안에 그림 쓰기가 없으면 실패로 본다.
    start() { settle(); const p = { timer: null }; p.timer = setTimer(() => { if (pending === p) { pending = null; fail(); } }, timeout); pending = p; },
    get pending() { return !!pending; },
  };
}

// bridge(RhwpExamBridge)에 건다: 편집기 안 ⌘C(copy 이벤트)와 메뉴·단축키의 performCopy 둘 다.
export function installPictureCopyReport(bridge) {
  const win = bridge.editor?.element?.contentWindow, doc = bridge.editor?.element?.contentDocument;
  if (!win || !doc || bridge.pictureCopyWatch) return;
  const clipboard = win.navigator?.clipboard;
  // 편집기 창의 clipboard·ClipboardItem으로 쓴다(그 창의 사용자 동작 안). 그림 자료는 rhwp가 준 PNG 그대로.
  const copy = items => {
    const item = [...items].find(i => [...(i?.types || [])].some(t => /^image\//.test(t)));
    const type = [...item.types].find(t => t === 'image/png') || [...item.types].find(t => /^image\//.test(t));
    return copyToClipboard({ blob: item.getType(type), from: '5E_hwp', name: '한글 그림', nav: { clipboard, ClipboardItem: win.ClipboardItem } });
  };
  const watch = bridge.pictureCopyWatch = createPictureCopyWatch({ clipboard, copy, notify: message => bridge.onChange?.(new Error(message)) });
  doc.addEventListener('copy', event => {
    const input = bridge.deps?.getInputHandler?.();
    if (!input?.active || event.target !== input.textarea) return;
    if (input.cursor?.isInHeaderFooter?.() && input.getNonEmptyHeaderFooterSelection?.()) return;
    if (selectedImagePicture(input)) watch.start();
  }, true);
}
// 입력기가 바뀔 때마다(bridge.input) performCopy를 한 번 감싼다.
export function wrapPerformCopy(input, bridge) {
  if (!input || typeof input.performCopy !== 'function' || input.performCopy.fiveEPictureWatch) return;
  const original = input.performCopy;
  const wrapped = function (...args) { if (selectedImagePicture(this)) bridge.pictureCopyWatch?.start(); return original.apply(this, args); };
  wrapped.fiveEPictureWatch = true;
  input.performCopy = wrapped;
}
