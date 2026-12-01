/* File saves and browser recovery copies have deliberately separate receipts. */
const controllers = new WeakMap();

// 문서 지문: JSON으로 적되 그림 src는 글자를 옮겨 적지 않고 참조로만 든다(수 MB를 매번 복사하지 않게).
// 두 지문이 같으면(sameFingerprint) JSON.stringify 결과도 같다 — 자동 저장도 이것으로 「바뀐 게 없음」을 가린다.
export function snapshotFingerprint(value) {
  const sources = [];
  const json = JSON.stringify(value, (key, item) => {
    if (key !== 'src') return item;
    if (typeof item !== 'string') return [typeof item, item];
    sources.push(item);
    return ['string', sources.length - 1];
  });
  return { json, sources };
}

export function sameFingerprint(a, b) {
  return !!a && !!b && a.json === b.json
    && a.sources.length === b.sources.length
    && a.sources.every((source, index) => source === b.sources[index]);
}

export function initProjectStatus(state, serialize) {
  if (controllers.has(state)) return controllers.get(state);
  const fingerprint = () => snapshotFingerprint(serialize(state.get()).pages);
  const matches = sameFingerprint;
  const initial = fingerprint();
  let file = null;
  let recovery = null;
  let download = null;
  const footer = document.querySelector('.app-footer');
  const label = footer ? document.createElement('span') : null;
  if (label) {
    label.id = 'project-save-status';
    label.className = 'app-footer-credit';
    label.setAttribute('role', 'status');
    label.setAttribute('aria-live', 'polite');
    Object.assign(label.style, { flex: '0 0 auto', maxWidth: '40%', minWidth: '0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' });
    (footer.querySelector?.('.footer-actions') || footer).appendChild(label);
  }
  const text = () => {
    const current = fingerprint();
    if (matches(file, current)) return '파일 저장 완료';
    if (matches(download, current)) return '파일 다운로드 요청됨 · 저장 위치 확인';
    if (matches(recovery, current)) return '자동 복구용 저장됨 · 파일 저장 필요';
    if (file === null && recovery === null && download === null && matches(current, initial)) {
      return '새 프로젝트 · 파일 저장 전';
    }
    return '미저장 변경';
  };
  const render = () => {
    if (!label) return;
    const message = text();
    const compact = {
      '새 프로젝트 · 파일 저장 전': '파일 저장 전',
      '파일 다운로드 요청됨 · 저장 위치 확인': '다운로드 요청됨',
      '자동 복구용 저장됨 · 파일 저장 필요': '복구됨 · 파일 미저장',
    };
    label.textContent = compact[message] || message;
    label.title = message;
    label.setAttribute('aria-label', message);
  };
  const controller = {
    text,
    capture: () => ({ pages: state.get().pages, fingerprint: fingerprint() }),
    isFileDirty: () => !matches(file, fingerprint()),
    hasUnsavedWork: () => !matches(fingerprint(), file ?? initial),
    mark(token, kind) {
      if (!token || token.pages !== state.get().pages) return;
      if (kind === 'file') file = token.fingerprint;
      if (kind === 'recovery') recovery = token.fingerprint;
      if (kind === 'download') download = token.fingerprint;
      render();
    },
  };
  controllers.set(state, controller);
  // 표시를 고칠 때마다 문서 지문(전체 직렬화)을 계산하므로 변경마다 하지 않는다.
  //  - 한 번 고쳤을 때: 200ms 뒤 한 번(예전과 같은 빠르기).
  //  - 끌기처럼 변경이 이어질 때: 그 뒤로는 변경이 QUIET_MS 동안 멈췄을 때 한 번만.
  //    (예전에는 변경이 이어지는 내내 200ms마다 지문을 다시 계산했다.)
  // 저장 여부를 묻는 곳(text·isFileDirty·hasUnsavedWork)은 부를 때 바로 계산하므로 늘 정확하다.
  const LEAD_MS = 200;
  const QUIET_MS = 1000;
  let phase = 'idle';
  let timer = null;
  let changedSinceRender = false;
  const settle = () => {
    timer = null;
    phase = 'idle';
    if (!changedSinceRender) return;
    changedSinceRender = false;
    render();
  };
  state.subscribe(() => {
    if (!label || phase === 'lead') return;
    if (phase === 'idle') {
      phase = 'lead';
      timer = setTimeout(() => {
        phase = 'quiet';
        changedSinceRender = false;
        timer = setTimeout(settle, QUIET_MS);
        render();
      }, LEAD_MS);
      return;
    }
    changedSinceRender = true;
    clearTimeout(timer);
    timer = setTimeout(settle, QUIET_MS);
  });
  render();
  return controller;
}

export function captureProjectStatus(state) {
  return controllers.get(state)?.capture();
}

export function markProjectStatus(state, token, kind) {
  controllers.get(state)?.mark(token, kind);
}
