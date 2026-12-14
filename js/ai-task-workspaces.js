import { normalizeAIWorkflowKind, isGraphWorkflow } from './ai-workflow-kinds.js?v=1.7.0-four-session-integration';
import { referenceDestinations } from './library/reference-destinations.js?v=1.7.0-four-session-integration';
import { channelStorage as localStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
import { validateWorkspaceCandidates } from './ai-candidate-snapshot.js?v=1.7.0-four-session-integration';
import { createWorkspaceBatch, createWorkspaceSelection } from './ai-workspace-batch.js?v=1.7.0-four-session-integration';
import { createBatchStore } from './ai-batch-store.js?v=1.7.0-four-session-integration';
import {
  chooseTaskExportDestination,
  normalizeTaskExportMode,
  writeTaskExports,
} from './ai-task-export.js?v=1.7.0-four-session-integration';
import { restoreGenerationTiming } from './ai-generation-timing.js?v=1.7.0-four-session-integration';
import { idbGet, idbSet } from './idb-store.js?v=1.7.0-four-session-integration';
import { createTaskContextMenu, copyTaskImage } from './ai-task-context-menu.js?v=1.7.0-four-session-integration';

const CANCELLABLE_TASK_STATES = new Set(['busy', 'running']);

// 12-14: 작업을 다른 작업창으로 보내기·복제할 때 출처를 잃지 않게 — sourceKind는 'workbench'로 바뀌어도
// 원래 문서 출처(source)와 그 작업의 출처(사용자가 고른 값 > 가져온 곳, taskVisibleImage().sourceImageKind)를 실어 보낸다.
export function workbenchReferenceSource(image) {
  const base = image?.source && typeof image.source === 'object' && !Array.isArray(image.source) ? { ...image.source } : null;
  const kind = image?.sourceImageKind === 'exam' || image?.sourceImageKind === 'general' ? image.sourceImageKind : '';
  if (!kind) return base ?? image?.source;
  return { ...(base || {}), imageKind: kind };
}

export async function clearTaskWorkspaces({ tasks, confirm, cancel, remove }) {
  const targets = Array.isArray(tasks) ? [...tasks] : [];
  if (!targets.length || !await confirm(targets.length)) {
    return { confirmed: false, removedIds: [], retainedIds: targets.map(task => task.id) };
  }
  const removedIds = [];
  const retainedIds = [];
  for (const task of targets) {
    if (CANCELLABLE_TASK_STATES.has(task.workState)) {
      try {
        const outcome = await cancel(task);
        if (outcome?.acknowledged !== true) {
          retainedIds.push(task.id);
          continue;
        }
      } catch {
        retainedIds.push(task.id);
        continue;
      }
    }
    await remove(task);
    removedIds.push(task.id);
  }
  return { confirmed: true, removedIds, retainedIds };
}

/** A review notice requires image evidence from the current attempt, never old history alone. */
export function taskHasReviewNotice(tab) {
  if (!tab || ['busy', 'interrupted'].includes(tab.workState)) return false;
  if (tab.generationNotice === 'review') return true;
  const previous = tab.retryRequest?.snapshot?.runInput?.generated;
  const latest = tab.generated?.at(-1);
  return tab.workState === 'failed' && Array.isArray(previous)
    && Boolean(latest?.data && latest.imageLabelWorkflow && latest.reviewState === 'needs-attention')
    && !previous.some(item => item.id === latest.id);
}

// dropInvalid: 시작할 때 저장소에서 되살리는 경우만. 후보 하나가 검사에 걸리면 예전에는 전체 복원이 실패하고
// 빈 작업대가 저장돼 모든 작업이 덮어써졌다(M43). 걸린 후보만 빼고 droppedCandidates에 원본째 담아 돌려준다.
// 파일에서 여는 경우(기본값)는 지금처럼 하나라도 틀리면 거부한다.
export function recoverTaskWorkspaceSnapshot(value, { dropInvalid = false } = {}) {
  if (!value || !Array.isArray(value.tabs)) return null;
  const droppedCandidates = [];
  if (dropInvalid) {
    value = { ...value, tabs: value.tabs.map(tab => {
      if (!tab || typeof tab.id !== 'string') return tab;
      const next = { ...tab };
      for (const key of ['attachments', 'generated']) if (Array.isArray(tab[key])) next[key] = tab[key].filter(item => {
        try { validateWorkspaceCandidates({ tabs: [{ id: tab.id, [key]: [item] }] }); return true; }
        catch (error) { droppedCandidates.push({ tabId: tab.id, key, item, reason: String(error?.message || error) }); return false; }
      });
      return next;
    }) };
  }
  validateWorkspaceCandidates(value);
  const recovered = structuredClone(value);
  if (droppedCandidates.length) Object.defineProperty(recovered, 'droppedCandidates', { value: droppedCandidates, enumerable: false });
  recovered.tabs = recovered.tabs.filter(tab => tab && typeof tab.id === 'string').map(tab => {
    const generated = Array.isArray(tab.generated) ? tab.generated : [];
    const selected = generated.some(item => item?.id === tab.selectedCandidateId)
      ? tab.selectedCandidateId : generated.at(-1)?.id || null;
    const wasRunning = tab.workState === 'busy';
    return {
      ...tab,
      conversionKind: normalizeAIWorkflowKind(tab.conversionKind || (generated.some(item=>item.graphResult) ? 'graph' : 'image'), tab.examBriefProfile === 'exam-brief-v1'),
      attachments: Array.isArray(tab.attachments) ? tab.attachments : [],
      generated,
      selectedCandidateId: selected,
      workState: wasRunning ? 'interrupted' : (tab.workState || 'idle'),
      retryRequest: (tab.inFlightRequest?.snapshot?.runInput?.workspaceBatchJobId || tab.retryRequest?.snapshot?.runInput?.workspaceBatchJobId) ? null : wasRunning ? (tab.inFlightRequest || tab.retryRequest || null) : (tab.retryRequest || null),
      inFlightRequest: wasRunning ? null : (tab.inFlightRequest || null),
      generationTiming: restoreGenerationTiming(tab.generationTiming, { interruptRunning: wasRunning }),
    };
  });
  if (!recovered.tabs.some(tab => tab.id === recovered.activeTaskTabId)) {
    recovered.activeTaskTabId = recovered.tabs[0]?.id || null;
  }
  return recovered;
}

// 06시 고침(11-23): 작업 공간마다 설치판 codex:event·codex:state에 듣는 함수를 따로 걸어
// 공간이 5개를 넘으면 ipcRenderer가 MaxListenersExceededWarning(11개)을 냈다. 공간이 지워질 때 잘 풀리므로
// 새는 것은 아니지만, 같은 base에는 한 번만 걸고 그 안에서 공간별로 나눠 준다(마지막 구독이 풀리면 base에서도 뗌).
const sharedBridgeHubs = new WeakMap();
export function sharedBridgeSubscribe(base, method, callback) {
  let hub = sharedBridgeHubs.get(base);
  if (!hub) { hub = new Map(); sharedBridgeHubs.set(base, hub); }
  let entry = hub.get(method);
  if (!entry) {
    const callbacks = new Set();
    entry = { callbacks, off: null };
    hub.set(method, entry);
    entry.off = base[method](event => {
      // 연결 상태가 바뀌었다는 알림이면 저장해 둔 연결 확인 값도 버린다.
      if (method === 'onState') invalidateSharedBridgeReads();
      for (const fn of [...callbacks]) {
        if (!callbacks.has(fn)) continue;
        try { fn(event); } catch (error) { if (typeof globalThis.reportError === 'function') globalThis.reportError(error); else console.error(error); }
      }
    });
  }
  const record = event => callback(event);
  entry.callbacks.add(record);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    entry.callbacks.delete(record);
    if (!entry.callbacks.size && hub.get(method) === entry) {
      hub.delete(method);
      if (typeof entry.off === 'function') entry.off();
    }
  };
}

// 12-01: 작업 공간마다 연결 확인(status)·모델 목록(models)·계정(account)을 따로 물어, 앱을 켤 때 작업 공간 수만큼
// codex 프로세스가 떴다(8개면 status 9·models 8·account 8번). 이 셋은 작업 공간과 상관없는 값이라 진행 중인 요청 하나를
// 같이 쓴다. 화면에 보이기만 하는 읽기({ recent: true }: 창을 열 때의 연결 정보)는 끝난 값도 몇 초 다시 쓴다.
// 보내기 직전의 로그인 확인처럼 판단에 쓰는 읽기는 늘 새로 묻는다(진행 중인 요청만 같이 씀).
// 로그인·시작·멈춤·설치처럼 값이 바뀔 수 있는 일이 있으면 저장한 값을 바로 버린다.
const SHARED_BRIDGE_READS = new Set(['status', 'models', 'account']);
const SHARED_BRIDGE_CHANGERS = ['start', 'stop', 'login', 'logout', 'locateCodex', 'installCodex', 'cancelInstallCodex'];
export const SHARED_BRIDGE_READ_TTL_MS = 3000;
const sharedBridgeReads = new WeakMap();
let sharedBridgeReadEpoch = 0;
let sharedBridgeReadEvents = false;
export function invalidateSharedBridgeReads() { sharedBridgeReadEpoch += 1; }
// 로그인이 안 된 상태·설치 안 된 상태는 곧 바뀔 값이라 다시 쓰지 않는다(진행 중 요청만 같이 쓴다).
const sharedBridgeReadKeeps = (method, value) => method !== 'status'
  || (value?.login?.loggedIn === true && value.installed !== false && value.login.installed !== false && Boolean(value.server));
function sharedBridgeRead(base, method, clientScope, recent, now = Date.now) {
  const fn = base[method];
  let reads = sharedBridgeReads.get(base);
  if (!reads) { reads = new Map(); sharedBridgeReads.set(base, reads); }
  const known = reads.get(method);
  if (known && known.fn === fn && known.epoch === sharedBridgeReadEpoch) {
    if (known.pending) return known.pending;
    if (recent && known.at && now() - known.at < SHARED_BRIDGE_READ_TTL_MS) return Promise.resolve(known.value);
  }
  const entry = { fn, epoch: sharedBridgeReadEpoch, pending: null, at: 0, value: undefined };
  const forget = () => { if (reads.get(method) === entry) reads.delete(method); };
  entry.pending = Promise.resolve(base[method]({ clientScope })).then(value => {
    entry.pending = null;
    if (entry.epoch === sharedBridgeReadEpoch && sharedBridgeReadKeeps(method, value)) { entry.value = value; entry.at = now(); }
    else forget();
    return value;
  }, error => { entry.pending = null; forget(); throw error; });
  reads.set(method, entry);
  return entry.pending;
}

export function createTaskBridge(base, clientScope) {
  if (!base) return undefined;
  if (!sharedBridgeReadEvents && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    sharedBridgeReadEvents = true;
    // 12-09: Gemini/Codex 공급자를 바꾸면 Gemini 래퍼의 status·models 결과가 달라지므로 같이 버린다.
    // 패널들이 이 알림을 듣고 새로 읽기 전에 먼저 버려야 하므로 패널보다 먼저(다리를 처음 만들 때) 건다.
    for (const type of ['5e:desktop-auth-changed', '5e:web-ai-status', '5e:ai-provider-changed', 'online']) window.addEventListener(type, invalidateSharedBridgeReads);
  }
  const bridge = { ...base };
  // 11-29: 웹 연결의 기능 목록은 서버 상태를 받을 때마다 바뀐다 — 복사본이 아니라 원래 다리의 값을 읽는다.
  if ('capabilities' in base) Object.defineProperty(bridge, 'capabilities', { get: () => base.capabilities, enumerable: true });
  for (const method of ['status', 'start', 'stop', 'models', 'account', 'login', 'send', 'interrupt', 'readImageText']) {
    if (typeof base[method] !== 'function') continue;
    if (SHARED_BRIDGE_READS.has(method)) {
      bridge[method] = (payload = {}) => {
        const { recent, ...rest } = payload || {};
        return Object.keys(rest).length ? base[method]({ ...rest, clientScope }) : sharedBridgeRead(base, method, clientScope, recent === true);
      };
    } else bridge[method] = (payload = {}) => base[method]({ ...payload, clientScope });
  }
  for (const method of SHARED_BRIDGE_CHANGERS) {
    if (typeof base[method] !== 'function') continue;
    const call = bridge[method];
    bridge[method] = (...args) => {
      invalidateSharedBridgeReads();
      let result;
      try { result = call.apply(bridge, args); } catch (error) { invalidateSharedBridgeReads(); throw error; }
      if (typeof result?.then === 'function') result.then(invalidateSharedBridgeReads, invalidateSharedBridgeReads);
      return result;
    };
  }
  for (const method of ['onEvent', 'onState', 'onLog']) {
    if (typeof base[method] === 'function') bridge[method] = callback => {
      let active = callback;
      const unsubscribe = sharedBridgeSubscribe(base, method, event => {
        if ((event?.clientScope || '') === clientScope) active?.(event);
      });
      return () => {
        active = null;
        unsubscribe();
      };
    };
  }
  if (typeof base.onAiCloseTaskShortcut === 'function') bridge.onAiCloseTaskShortcut = callback => {
    let active = callback;
    const unsubscribe = base.onAiCloseTaskShortcut(() => active?.());
    return () => {
      active = null;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  };
  return bridge;
}

// 12-01: 저장할 때마다 작업 묶음을 structuredClone으로 통째 베꼈다 — 그림(data URL)마다 수 MB 문자열을 다시 만든다.
// 문자열은 바뀌지 않는 값이라 객체·배열만 새로 만들고 문자열은 그대로 가리키면 같은 「그때의 모습」이 된다.
// (IndexedDB put도 넣을 때 복제하지만, 저장소가 열리기를 기다린 뒤라서 그 사이에 바뀐 값이 섞일 수 있어 여기서 떠 둔다.)
// 평범한 객체·배열이 아닌 값(Date·Map·함수 등)은 structuredClone에 그대로 맡겨 결과와 오류를 같게 둔다.
export function cloneTaskSnapshot(value, seen = new Map()) {
  if (value === null || typeof value !== 'object') {
    return typeof value === 'function' || typeof value === 'symbol' ? structuredClone(value) : value;
  }
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const copy = new Array(value.length);
    seen.set(value, copy);
    for (let index = 0; index < value.length; index += 1) if (index in value) copy[index] = cloneTaskSnapshot(value[index], seen);
    return copy;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return structuredClone(value);
  const copy = {};
  seen.set(value, copy);
  for (const key of Object.keys(value)) copy[key] = cloneTaskSnapshot(value[key], seen);
  return copy;
}

export function createTaskPersistence({
  store,
  capture,
  snapshot,
  warn,
  delayMs = 350,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  let timer = null;
  let dirty = false;
  let outage = false;
  let queue = Promise.resolve();
  let pendingReplacements = 0;
  let timerEpoch = 0;
  let writeEpoch = 0;
  let waitingAuto = null;
  const cancelTimer = () => {
    timerEpoch += 1;
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  const readSnapshot = () => {
    capture();
    return cloneTaskSnapshot(snapshot());
  };
  const queueWrite = (read, { required = false, apply, automatic = false } = {}) => {
    // 이미 쓰기 시작한 값과 명시적인 저장·교체 순서는 유지한다.
    // 아직 시작하지 않은 연속 자동 저장만 마지막 사본으로 바꾼다.
    if (automatic && waitingAuto) {
      waitingAuto.read = read;
      return queue;
    }
    const job = { read };
    const epoch = ++writeEpoch;
    waitingAuto = automatic ? job : null;
    const write = async () => {
      if (waitingAuto === job) waitingAuto = null;
      let value;
      try {
        value = job.read();
        if (!store) throw new Error('IndexedDB unavailable');
        await store.put(value);
        apply?.();
        outage = false;
        return { ok: true, error: null };
      } catch (error) {
        // 새 저장이 없을 때만 다음 flush에서 재시도한다. 타이머를 다시 걸지는 않는다.
        if (!required && epoch === writeEpoch) dirty = true;
        if (!outage) warn(error, value?.activeTaskTabId);
        outage = true;
        return { ok: false, error };
      }
    };
    const result = queue.then(write, write);
    queue = result.then(() => undefined);
    if (!required) return queue;
    return result.then(outcome => {
      if (!outcome.ok) throw outcome.error;
      return true;
    });
  };
  const captureAndQueue = ({ force = false, required = false, automatic = false } = {}) => {
    if (!automatic) waitingAuto = null;
    if (!dirty && !force) return queue;
    dirty = false;
    // A replacement owns both the persisted snapshot and its controller install.
    // Captures requested during that transaction must read the installed owner.
    if (pendingReplacements) return queueWrite(readSnapshot, { required, automatic });
    try {
      const value = readSnapshot();
      return queueWrite(() => value, { required, automatic });
    } catch (error) {
      // 복제에 실패한 값으로 대기 중인 정상 사본을 지우지 않는다.
      return queueWrite(() => { throw error; }, { required });
    }
  };
  const flush = () => {
    cancelTimer();
    return captureAndQueue();
  };
  return {
    schedule() {
      dirty = true;
      cancelTimer();
      const epoch = timerEpoch;
      timer = setTimer(() => {
        if (epoch !== timerEpoch) return;
        timer = null;
        void captureAndQueue({ automatic: true });
      }, delayMs);
    },
    flush,
    checkpoint() {
      cancelTimer();
      return captureAndQueue({ force: true, required: true });
    },
    replace(value, apply) {
      const replacement = structuredClone(value);
      cancelTimer();
      dirty = false;
      pendingReplacements += 1;
      return queueWrite(() => replacement, { required: true, apply })
        .finally(() => { pendingReplacements -= 1; });
    },
    dispose() {
      cancelTimer();
      writeEpoch += 1;
      waitingAuto = null;
      dirty = false;
    },
    settled: () => queue,
  };
}

export function createTaskWorkspaces(state, initialize, setupWorkbench, { freshStart = false, serviceCap = 10, materializeCandidate } = {}) {
  const original = document.getElementById('ai-image-panel');
  if (!original) return;
  const template = original.cloneNode(true);
  delete template.dataset.aiWorkbenchReady;
  const entries = [];
  const registryKey = '5e.aiParallelWorkspaces.v1';
  const transfersKey = '5e.aiTaskTransfers.v1';
  const readTransfers = () => {
    try { const value = JSON.parse(localStorage.getItem(transfersKey) || '[]'); return Array.isArray(value) ? value : []; }
    catch { return []; }
  };
  const writeTransfers = records => localStorage.setItem(transfersKey, JSON.stringify(records));
  let active;
  let restored = false;
  let collectiveExportInProgress = false;
  let clearing = false;
  let selectionSequence = 0;
  const pendingSelections = new Map();
  const selectionKey = '5e.aiActiveTask.v1';
  const workflowSelections = new Map();
  const workflowKind = () => normalizeAIWorkflowKind(active?.panel.dataset.aiWorkflow);
  const selectionFor = (kind = workflowKind()) => {
    if (!workflowSelections.has(kind)) workflowSelections.set(kind,createWorkspaceSelection());
    return workflowSelections.get(kind);
  };
  const selectedTasks = {values:()=>selectionFor().values(),select:(...args)=>selectionFor().select(...args),clear:()=>selectionFor().clear()};
  // 1.7.3(11-29 시안 3장) 작업 목록 고르기: 누르기 = 하나, ⌘(Ctrl)-누르기 = 더하기·빼기, ⇧-누르기 = 마지막으로 고른 것부터 여기까지.
  let selectionAnchor = null;
  // 목록을 마지막으로 누른 뒤에는(초점이 다시 그려진 카드에서 빠져도) ⌘A·Delete·⌫가 작업 목록에 간다.
  let taskListArmed = false;
  document.addEventListener('pointerdown', event => { taskListArmed = Boolean(event.target.closest?.('[data-ai-tab-list]')); }, true);
  document.addEventListener('keydown', event => {
    const panel = active?.panel;
    if (!taskListArmed || !panel || panel.hidden || panel.inert || event.isComposing || event.defaultPrevented) return;
    const t = event.target;
    if (t?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),dialog')) return;
    // 12-07 사용자: 작업대를 누른 뒤 ↑↓로 작업대를 오간다. 작업대를 열면 그 작업 창이 바뀌며 초점이 목록에서 빠지므로
    // (초점 자리와 상관없이) 마지막으로 누른 곳이 작업 목록이면 받는다. 다른 곳을 누르면 그쪽 방향키(라벨 옮기기 등)로 돌아간다.
    if (['ArrowUp','ArrowDown'].includes(event.key) && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && !panel.querySelector('dialog[open]')) {
      const list = panel.querySelector('[data-ai-tab-list]');
      const selects = [...(list?.querySelectorAll(':scope > .ai-task-tab .ai-task-tab-select:not(:disabled)') || [])];
      if (selects.length < 2) return;
      const at = selects.findIndex(select => select.closest('.ai-task-tab')?.classList.contains('is-on'));
      const next = selects[at < 0 ? 0 : Math.max(0, Math.min(selects.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))];
      event.preventDefault(); event.stopImmediatePropagation();
      if (event.repeat && next === selects[at]) return;
      // scrollIntoView는 바깥 틀까지 굴려 한 프레임 화면 전체가 비었다(12-07 「깜빡거림」) — 목록 칸만 굴린다.
        if (next && next !== selects[at]) {
          next.click();
          const row = next.closest('.ai-task-tab'), box = list.getBoundingClientRect(), r = row?.getBoundingClientRect();
          if (r) { if (r.top < box.top) list.scrollTop -= box.top - r.top; else if (r.bottom > box.bottom) list.scrollTop += r.bottom - box.bottom; }
        }
      return;
    }
    if (!(t === document.body || t === document.documentElement || t?.closest?.('[data-ai-tab-list]'))) return;
    if (panel.querySelector('dialog[open]')) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && !event.altKey && !event.shiftKey && event.key?.toLowerCase() === 'a') { event.preventDefault(); event.stopPropagation(); void selectCollection(); return; }
    if (['Delete','Backspace'].includes(event.key) && !mod && !event.altKey) {
      event.preventDefault(); event.stopPropagation();
      if (event.repeat || clearing) return;
      if (!selectedTasks.values().length) return;
      renderBatchControls();
      const clear = panel.querySelector('[data-ai-tab-clear]');
      if (clear && !clear.disabled) clear.click();
    }
  }, true);
  const setAttributeIfChanged = (node, name, value) => {
    if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  };
  const taskKind = (entry,id) => entry.controller?.taskWorkflow?.(id) || entry.panel.dataset.aiWorkflow || 'image';
  const workflowRows = (kind = workflowKind()) => entries.flatMap(entry=>(entry.tabs || []).filter(row=>taskKind(entry,row.dataset.tabId)===kind).map(row=>({entry,row})));
  let workspaceBatch, batchReady = false, batchTimer = null, batchDisposed = false, batchLaunching = false;
  let batchDisposal;
  let batchJobs = [], batchIssue = '', preparedLaunch = null;
  const ownerKey = owner => JSON.stringify([owner?.scope?.sessionId, owner?.scope?.workspaceId, owner?.taskId]);
  const ownerFor = (entry, id) => entry.controller?.batchOwner(id) || {scope:{sessionId:'5e',workspaceId:entry.scope||'main'},taskId:id};
  const resolveOwner = owner => entries.find(entry => entry.controller?.ownsBatchOwner(owner));
  const batchError = error => { batchIssue = error?.message || String(error); renderNavigation(); };
  function renderBatchControls() {
    if (!active) return;
    let controls = active.panel.querySelector('[data-ai-workspace-batch]');
    if (!controls) {
      controls = document.createElement('div'); controls.dataset.aiWorkspaceBatch = '';
      active.panel.querySelector('[data-ai-tabs]').append(controls);
    }
    let count=active.panel.querySelector('[data-ai-selection-count]');
    // 11-11: 「N개 선택」은 전체 선택·삭제 줄의 왼쪽에 둔다.
    if(!count){count=document.createElement('output');count.dataset.aiSelectionCount='';(active.panel.querySelector('.ai-rail-selection-row')||active.panel.querySelector('[data-ai-tabs]')).prepend(count);}
    count.textContent = `${selectedTasks.values().length}개 선택`;
    active.controller?.refreshTaskSelection?.();
    const deleteSelected = active.panel.querySelector('[data-ai-tab-clear]');
    if (deleteSelected) deleteSelected.disabled = !restored || clearing || !selectedTasks.values().length || active.panel.dataset.aiSharingMode === 'view';
    const total = workflowRows().length;
    // 12-06 시안 50①: 작업이 하나면 「1개 선택 · 전체 선택 · 삭제」 줄을 뺀다(지우기는 Delete 키·오른쪽 클릭).
    if (active.panel.hasAttribute('data-ai-single-task') !== (total <= 1)) active.panel.toggleAttribute('data-ai-single-task', total <= 1);
    const selectAll = active.panel.querySelector('[data-ai-tab-select-all]');
    if (selectAll) {
      const allSelected = total > 0 && selectedTasks.values().length === total;
      selectAll.disabled = !restored || clearing || !total || active.panel.dataset.aiSharingMode === 'view';
      selectAll.setAttribute('aria-pressed', String(allSelected));
      selectAll.classList.toggle('is-on', allSelected);
    }
    controls.hidden = !batchIssue;
    const renderKey=JSON.stringify([batchIssue]);
    if(controls.dataset.renderKey===renderKey)return;
    controls.dataset.renderKey=renderKey;controls.replaceChildren();
    if (batchIssue) { const error = document.createElement('p'); error.setAttribute('role','alert'); error.textContent = batchIssue; controls.append(error); }
  }
  async function refreshBatch() {
    if (!workspaceBatch || batchDisposed) return;
    batchJobs = await workspaceBatch.list(); renderNavigation();
    clearTimeout(batchTimer);
    if (batchJobs.some(job=>['running','queued'].includes(job.state))) batchTimer=setTimeout(()=>{void refreshBatch().catch(batchError);},250);
  }
  function launchSelected(modelsChecked = false) {
    if (selectedTasks.values().length < 2) {
      const owner=ownerFor(active,active.controller.activeTask());
      if(batchJobs.some(job=>['running','queued'].includes(job.state)&&ownerKey(job.sourceSnapshot.owner)===ownerKey(owner))){batchError(new Error('이 작업은 대기열에서 실행 중입니다. 취소 후 새 요청을 시작하세요.'));return true;}
      return false;
    }
    if (!batchReady) { batchError(new Error('작업 대기열을 복원하고 있습니다. 잠시 후 다시 실행하세요.')); return true; }
    if (batchLaunching || preparedLaunch) return true;
    batchIssue='';
    const chosen=selectedTasks.values();
    // 12-08 사용자 「다섯 개를 동시에 돌리니 제대로 안 돈다」: 한 번도 열지 않은 작업 공간은 모델 목록을 아직 안 읽어(숨은 공간은 보일 때 읽음)
    // 일괄 검사에서 「사용 가능한 모델 목록을 받지 못했습니다」로 막혔다. 고른 작업의 공간이 목록을 먼저 읽게 한 뒤 다시 시작한다(읽기는 한 번만 나감).
    if (!modelsChecked) {
      const unready=[...new Set(chosen.map(owner=>resolveOwner(owner)).filter(entry=>entry?.controller.modelsReady && !entry.controller.modelsReady()))];
      if (unready.length) {
        batchLaunching=true;
        void Promise.allSettled(unready.map(entry=>entry.controller.ensureModels())).finally(()=>{batchLaunching=false;launchSelected(true);});
        return true;
      }
    }
    const captures=chosen.map(owner=>{
      const entry=resolveOwner(owner);
      try{return entry.controller.captureBatchTask(owner.taskId);}catch(error){return {...owner,snapshot:{captureError:error.message}};}
    });
    const report=workspaceBatch.prepare(captures);
    if (!report.eligible) { batchIssue=report.issues.map(issue=>`${captures[issue.index]?.snapshot?.title || chosen[issue.index].taskId}: ${captures[issue.index]?.snapshot?.captureError || issue.reason}`).join('\n');renderNavigation();return true; }
    preparedLaunch=report;batchLaunching=true;
    void workspaceBatch.launch(report).then(refreshBatch).catch(batchError).finally(()=>{batchLaunching=false;});
    return true;
  }

  async function exportCollection(mode) {
    if (collectiveExportInProgress) {
      throw new Error('다른 작업 결과를 저장 중입니다. 완료 후 다시 시도해 주세요.');
    }
    collectiveExportInProgress = true;
    try {
      const normalizedMode = normalizeTaskExportMode(mode);
      const kind = workflowKind();
      const count = entries.reduce((total, entry) => total + (entry.controller?.exportCount?.(normalizedMode,kind) || 0), 0);
      if (!count) throw new Error('저장할 생성 결과가 없습니다.');
      const destination = await chooseTaskExportDestination({
        desktopBatchOutput: window.fiveEDesktop?.batchOutput,
        confirmDownloads: message => import('./ui-dialogs.js?v=1.7.0-four-session-integration').then(m => m.showConfirm(message, { title: 'ZIP으로 받기', okText: '받기', cancelText: '취소', tone: 'primary', icon: 'download' })),
      });
      if (!destination) return { status: 'cancelled', count: 0, files: [] };
      const groups = await Promise.all(entries.map(entry => entry.controller.exportResults(normalizedMode,kind)));
      return await writeTaskExports(destination, groups.flat());
    } finally {
      collectiveExportInProgress = false;
    }
  }
  async function selectCollection() {
    if (clearing || active?.panel.dataset.aiSharingMode === 'view') return;
    await Promise.all(entries.map(entry => entry.controller.ready));
    if (clearing || active?.panel.dataset.aiSharingMode === 'view') return;
    selectedTasks.clear();
    for (const {entry,row} of workflowRows()) {
      selectedTasks.select(ownerFor(entry, row.dataset.tabId), { toggle: true });
    }
    preparedLaunch = null;
    renderNavigation();
  }
  async function clearCollection(confirm) {
    if (clearing) return;
    clearing = true;
    try {
      await Promise.all(entries.map(entry => entry.controller.ready));
      const kind=workflowKind();
      const chosenOwners = selectionFor(kind).values();
      const chosen = new Set(chosenOwners.map(ownerKey));
      const rows = workflowRows(kind).filter(({entry,row}) => chosen.has(ownerKey(ownerFor(entry,row.dataset.tabId))));
      const targets = [...new Set(rows.map(({entry})=>entry))];
      const count = rows.length;
      if (!count || !await confirm(count)) return { confirmed: false, removedIds: [], retainedIds: [] };
      const result = { confirmed: true, removedIds: [], retainedIds: [] };
      const removedOwners = new Set();
      for (const entry of targets) {
        const owners = rows.filter(row=>row.entry===entry).map(({row})=>ownerFor(entry,row.dataset.tabId));
        const cleared = await entry.controller.clearTasks(async () => true,rows.filter(row=>row.entry===entry).map(({row})=>row.dataset.tabId));
        result.removedIds.push(...cleared.removedIds);
        result.retainedIds.push(...cleared.retainedIds);
        for (const owner of owners) if (cleared.removedIds.includes(owner.taskId)) removedOwners.add(ownerKey(owner));
      }
      for (const owner of selectionFor(kind).values()) {
        if (removedOwners.has(ownerKey(owner))) selectionFor(kind).select(owner, { toggle: true });
      }
      await navigateWorkflow(kind);
      saveRegistry();
      return result;
    } finally {
      clearing = false;
      renderBatchControls();
    }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { window.alert('작업 목록 저장에 실패했습니다. 현재 작업을 저장하기 전에는 새로고침하지 마세요.'); }
  }
  const saveRegistry = () => store(registryKey, entries.filter(e => e.panel !== original).map(e => e.scope).filter(Boolean));
  function saveSelection() {
    if (restored && active?.controller) store(selectionKey, {scope: active.scope, taskId: active.controller.activeTask()});
  }
  function activate(entry, { reveal = true } = {}) {
    if (!entry || entry.disposed || !entries.includes(entry)) return;
    const switchingVisible = reveal && active !== entry && active
      && !active.panel.hidden && !active.panel.inert;
    for (const item of entries) {
      const panelId = item === entry ? 'ai-image-panel' : `ai-workspace-${item.scope || 'legacy'}`;
      if (item.panel.id !== panelId) item.panel.id = panelId;
      const visible = reveal && item === entry;
      // 12-07 사용자 「방향키로 작업대를 바꿀 때 깜빡거린다」: 새 작업대 패널이 #ai-image-panel이 되면서 창 열기 효과
      // (modal-overlay-fade, 투명→보임)가 다시 돌아 한 프레임 화면이 비었다. 창이 열린 채 작업대만 바꿀 때는 효과를 끈다.
      // 같은 작업대를 한 번 더 여는 호출(작업 고르기가 이어 부름)에서 표시를 떼면 효과가 다시 돌므로, 창이 닫혀 있다 열릴 때만 뗀다.
      if (visible && switchingVisible) item.panel.setAttribute('data-ai-workspace-switch', '');
      else if (visible && (active !== entry || item.panel.hidden)) item.panel.removeAttribute('data-ai-workspace-switch');
      if (item.controller.setWorkbenchVisible) item.controller.setWorkbenchVisible(reveal && item === entry, { animate: !switchingVisible });
      else item.panel.hidden = !reveal || item !== entry;
    }
    active = entry;
    window.dispatchEvent(new CustomEvent('5e:ai-workspace-activate', { detail: { panel: entry.panel, scope: entry.scope } }));
    renderNavigation();
    saveSelection();
  }
  let workflowNavigation = Promise.resolve();
  const workflowTargets = new Map();
  // 11-25 밤샘 검수: 작업 목록에서 고른 작업이 그 탭(생성/변환)으로 돌아올 때 다시 열릴 작업이다 — 예전에는 마지막에 만든 작업이 열렸다.
  const rememberWorkflowTarget = entry => { const kind = entry?.panel?.dataset.aiWorkflow; if (kind) workflowTargets.set(kind, entry); };
  // 11-07 G2·G4: 「AI 이미지」로 열면 이미지 작업, 「그래프」에서 열면 그래프 작업 — 각 쪽에서 마지막으로 쓴 탭을 기억한다.
  const surfaceKinds = { image: 'image', graph: 'graph' };
  function navigateWorkflow(kind) {
    surfaceKinds[isGraphWorkflow(kind) ? 'graph' : 'image'] = kind;
    const next = workflowNavigation.catch(()=>{}).then(async () => {
      await ready;
      const preferred = workflowTargets.get(kind);
      let entry = preferred && entries.includes(preferred) && !preferred.disposed
        && (preferred.controller.workflowTask?.(kind) || (!preferred.tabs.length && preferred.panel.dataset.aiWorkflow === kind && !entries.some(item=>item.controller.workflowTask?.(kind)))) ? preferred
        : [...entries].reverse().find(item => item.controller.workflowTask?.(kind))
          || entries.find(item => !item.tabs.length && item.panel.dataset.aiWorkflow === kind);
      if (!entry) {
        if (entries.length === 1 && active.controller.setEmptyWorkflow(kind)) entry = active;
        else {
          entry = add(crypto.randomUUID(),false);
          await entry.controller.ready;
          entry.controller.setEmptyWorkflow(kind,{discardEmptyTask:true});
          saveRegistry();
        }
      }
      const id = entry.controller.workflowTask?.(kind);
      if (id) entry = await selectWorkspaceTask(entry,id) || entry;
      else activate(entry);
      workflowTargets.set(kind,entry);
      await entry.controller.open({reveal:true});
      if (id && !selectionFor(kind).values().length) {
        selectionFor(kind).select(ownerFor(entry,id));
        renderNavigation();
      }
    });
    workflowNavigation = next;
    return next;
  }
  const taskMenu = createTaskContextMenu({
    copy: ({entry,taskId}) => {
      // 11-29: 「클립보드 복사」도 「이미지 복사」 단추처럼 상태 줄에 알린다(실패는 작업대 알림에도 그대로).
      const report = (text,kind) => { if (!entry.disposed) entry.controller.reportStatus?.(text,kind); };
      const failed = error => { report(`이미지 복사 실패: ${error?.message || error}`,'warn'); throw error; };
      let copying;
      try {
        copying = copyTaskImage(async () => {
          const item = await entry.controller.taskVisibleImage(taskId);
          if (!item?.data) throw new Error('복사할 이미지가 없습니다.');
          return item.data;
        });
      } catch (error) { failed(error); }
      return copying.then(() => report('현재 보이는 이미지와 라벨을 클립보드에 복사했습니다.','ok'),failed);
    },
    send: async ({entry,taskId},kind) => {
      if (entry.disposed || !entry.controller.ownsTask(taskId) || entry.panel.dataset.aiSharingMode === 'view') return;
      const image = await entry.controller.taskVisibleImage(taskId);
      if (!image?.data) throw new Error('보낼 이미지가 없습니다.');
      if (entry.disposed || !entry.controller.ownsTask(taskId) || entry.panel.dataset.aiSharingMode === 'view') return;
      // 11-11: 한글 그림에서 연 작업이면 보낸 곳에도 그 한글 그림 연결을 넘긴다(「한글 파일에 넣기」·끝 알림이 이어지게).
      const hwpTarget = entry.controller.hwpTargetOf?.(taskId) || null;
      const target = add(crypto.randomUUID(),false);
      await target.controller.ready;
      await target.controller.open({references:[{dataUrl:image.data,name:image.name,sourceKind:'workbench',source:workbenchReferenceSource(image)}],conversionKind:kind,reveal:false,...(hwpTarget?{hwpTarget}:{})});
      await target.controller.checkpointForClose();saveRegistry();revealCreatedTask(target,kind);
    },
    duplicate: async ({entry,taskId}) => {
      if(entry.disposed || !entry.controller.ownsTask(taskId) || entry.panel.dataset.aiSharingMode==='view') return;
      const kind=taskKind(entry,taskId),image=await entry.controller.taskVisibleImage(taskId),hwpTarget=entry.controller.hwpTargetOf?.(taskId)||null;
      if(!image?.data) throw new Error('추가할 이미지가 없습니다.');
      if(entry.disposed || !entry.controller.ownsTask(taskId) || entry.panel.dataset.aiSharingMode==='view')return;
      const target=add(crypto.randomUUID(),false);
      try {
        await target.controller.ready;
        await target.controller.open({references:[{dataUrl:image.data,name:image.name,sourceKind:'workbench',source:workbenchReferenceSource(image)}],conversionKind:kind,reveal:false,...(hwpTarget?{hwpTarget}:{})});
        await target.controller.checkpointForClose();saveRegistry();revealCreatedTask(target,kind);
      } catch(error) {target.tabs=[];disposeEntry(target);throw error;}
    },
    remove: ({entry,taskId}) => removeTask(entry,taskId),
    onError: batchError,
  });
  function revealCreatedTask(entry,kind) {
    const taskId=entry.controller.activeTask();
    if(taskId)selectionFor(kind).select(ownerFor(entry,taskId));
    activate(entry);workflowTargets.set(kind,entry);
    entry.panel.querySelector('[data-ai-tab-list] .ai-task-tab.is-on')?.scrollIntoView({block:'nearest'});
  }
  async function removeTask(entry,taskId) {
    if(entry.disposed || !entry.controller.ownsTask(taskId))return;
    const kind=taskKind(entry,taskId),selection=selectionFor(kind),owner=ownerFor(entry,taskId);
    if(batchJobs.some(job=>['running','queued'].includes(job.state)&&ownerKey(job.sourceSnapshot.owner)===ownerKey(owner)))return;
    const wasSelected=selection.values().some(selected=>ownerKey(selected)===ownerKey(owner));
    activate(entry);await entry.controller.deleteTask(taskId);
    if(entry.controller.ownsTask(taskId))return;
    renderNavigation();
    const nextId=active?.controller.activeTask();
    if(wasSelected && !selection.values().length && nextId && taskKind(active,nextId)===kind) {
      selection.select(ownerFor(active,nextId));renderNavigation();
    }
    saveSelection();
  }
  function disposeEntry(entry) {
    if (!entry || entries.length <= 1 || entry.tabs.length || entry.panel.dataset.aiBusy === 'true') return false;
    // Retain the visible empty workspace so deleting its last task cannot
    // navigate to the other conversion workflow.
    if (active === entry && restored) return false;
    const reveal = entries.some(item=>!item.panel.hidden && !item.panel.inert);
    const index = entries.indexOf(entry);
    if (index < 0) return false;
    entry.disposed = true;
    entries.splice(index, 1);
    entry.panel.removeEventListener('input',entry.batchInputChanged);entry.panel.removeEventListener('change',entry.batchInputChanged);
    entry.controller?.dispose?.();
    entry.panel.aiWorkbench?.dispose?.();
    if (entry.panel !== original) entry.panel.remove();
    else entry.panel.id = `ai-workspace-${entry.scope || 'legacy'}`;
    if (active === entry) active = entries.find(item => item.tabs.length) || entries[0];
    activate(active,{reveal});
    saveRegistry();
    return true;
  }
  let spreading = Promise.resolve();
  async function selectWorkspaceTask(entry, taskId, reveal = true) {
    const sourceExists = () => !entry.disposed && entries.includes(entry) && entry.controller.ownsTask(taskId);
    if (!sourceExists()) return;
    const sequence = reveal ? ++selectionSequence : selectionSequence;
    if (entry.controller.activeTask() === taskId || !entry.controller.snapshotTask) {
      if (reveal) { activate(entry); entry.controller.selectTask(taskId); saveSelection(); rememberWorkflowTarget(entry); }
      return entry;
    }
    // 단순 선택은 저장소와 창을 복제하지 않는다. 전송·일괄 실행은 독립 작업대를 확보한다.
    if (reveal && entry === active && entry.ready && !entry.panel.hidden && !entry.panel.inert
        && !pendingSelections.size && !batchLaunching && !clearing
        && !batchJobs.some(job => ['queued','running'].includes(job.state))
        && entry.controller.canSwitchInPlace?.(taskId)) {
      entry.controller.selectTask(taskId);
      saveSelection();
      rememberWorkflowTarget(entry);
      return entry;
    }
    const key = `${entry.scope}:${taskId}`;
    let pending = pendingSelections.get(key);
    if (!pending) {
      pending = (async () => {
        const snapshot = await entry.controller.snapshotTask(taskId);
        if (!sourceExists()) throw new DOMException('삭제된 작업입니다.', 'AbortError');
        if(!reveal && batchDisposed)throw new Error('작업 대기열이 종료되었습니다.');
        const target = add(crypto.randomUUID(), false);
        try {
          await target.controller.importTaskSnapshot(snapshot, entry.panel.dataset.aiSharingMode);
          if (!sourceExists()) throw new DOMException('삭제된 작업입니다.', 'AbortError');
          if(!reveal && batchDisposed)throw new Error('작업 대기열이 종료되었습니다.');
          const transfer = { taskId, from: entry.scope, to: target.scope };
          writeTransfers([...readTransfers(), transfer]);
          // Register the durable destination before removing the source. A restart can finish this receipt.
          localStorage.setItem(registryKey, JSON.stringify(entries.filter(item => item.panel !== original).map(item => item.scope).filter(Boolean)));
          await entry.controller.removeTransferredTask(taskId);
        } catch (error) {
          target.tabs = [];
          disposeEntry(target);
          writeTransfers(readTransfers().filter(record => record.to !== target.scope));
          throw error;
        }
        // The destination and source removal are already durable. Receipt cleanup
        // cannot roll back ownership; retain the receipt for recovery if it fails.
        try { writeTransfers(readTransfers().filter(record => record.to !== target.scope)); }
        catch { /* The registered destination remains accessible after reload. */ }
        return target;
      })();
      pendingSelections.set(key, pending);
    }
    try {
      const target = await pending;
      if (target.disposed || !target.controller.ownsTask(taskId)) return;
      if (reveal && sequence === selectionSequence) { activate(target); saveSelection(); rememberWorkflowTarget(target); }
      return target;
    } catch (error) {
      if (!reveal) throw error;
      if (!sourceExists()) return;
      window.alert(`작업을 열지 못했습니다. 원래 작업은 유지됩니다: ${error.message}`);
    } finally {
      pendingSelections.delete(key);
    }
  }
  // 화면에는 한 목록만 보인다. 창마다 복제본을 모아 두지 않고 같은 행을 새 목록으로 옮긴다.
  let navigationList;
  const renderedRows = new WeakMap();
  let previews = Promise.resolve();
  const pendingPreviews = new WeakSet();
  function showThumbnail(row) {
    const data = row.aiThumbnailKey;
    if (!data) return;
    const img = row.querySelector('.ai-task-tab-thumb');
    if (!img || img.hasAttribute('src') || pendingPreviews.has(img)) return;
    if (!/^data:image\/(png|jpeg|webp);base64,/i.test(data)) {
      img.src = data;
      return;
    }
    // 동시에 큰 원본 여러 장을 풀지 않는다. 도중에 행이 바뀌면 새 그림을 건드리지 않는다.
    pendingPreviews.add(img);
    const current = () => row.aiThumbnailKey === data && row.contains(img) && row.isConnected;
    previews = previews.then(async () => {
      if (!current()) return;
      const source = document.createElement('img');
      try {
        source.src = data;
        await source.decode();
        if (!current()) return;
        const scale = 96 / Math.max(source.naturalWidth, source.naturalHeight);
        if (scale >= 1) { img.src = data; return; }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
        canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
        img.src = canvas.toDataURL('image/png');
      } catch {
        if (current()) img.src = data;
      } finally {
        source.removeAttribute('src');
      }
    }).finally(() => pendingPreviews.delete(img));
  }
  function renderNavigation() {
    if(restored) for(const [kind,selection] of workflowSelections)for(const selected of selection.values()) {
      const entry=resolveOwner(selected);
      if(!entry || taskKind(entry,selected.taskId)!==kind)selection.select(selected,{toggle:true});
    }
    const owner = active;
    if (!owner || owner.disposed) return;
    const list = owner.panel.querySelector('[data-ai-tab-list]');
    if (!list) return;
    if (navigationList !== list) {
      if (navigationList) {
        const rows = navigationList.querySelectorAll(':scope > .ai-task-tab[data-ai-workspace-link]');
        list.prepend(...rows);
      }
      navigationList = list;
    }
    const retainedAddTask = list.querySelector(':scope > .ai-task-add');
    const existing = new Map([...list.querySelectorAll(':scope > .ai-task-tab[data-ai-workspace-link]')]
      .map(row => [`${row.dataset.aiWorkspaceLink}:${row.dataset.tabId}`, row]));
    const retained = new Set();
    const kind = workflowKind();
    const selection = new Set(selectedTasks.values().map(ownerKey));
    let position = 0;
    for (const entry of entries) {
      for (const source of entry.tabs || []) {
        const taskId = source.dataset.tabId;
        if (taskKind(entry, taskId) !== kind) continue;
        const key = `${entry.scope || 'legacy'}:${taskId}`;
        const batchOwner=ownerFor(entry,taskId);
        const batchKey = ownerKey(batchOwner);
        const batchSelected = selection.has(batchKey);
        let row = existing.get(key);
        if (!row) {
          row = source.cloneNode(true);
          row.dataset.aiWorkspaceLink = entry.scope || 'legacy';
          row.aiThumbnailKey = source.aiThumbnailKey;
        }
        retained.add(row);
        if (list.children[position] !== row) list.insertBefore(row, list.children[position] || null);
        position += 1;
        const selected = entry === active && entry.controller?.activeTask() === taskId;
        const job = batchJobs.find(candidate => ownerKey(candidate.sourceSnapshot?.owner) === batchKey
          && ['queued', 'running', 'failed'].includes(candidate.state));
        // 모양·제목·그림이 달라지면 작업 창이 새 원본 행을 보낸다. 시간 표시는 별도로 갱신된다.
        const last = renderedRows.get(row);
        if (!job && last?.source === source && last.entry === entry && last.ready === entry.ready
            && last.batchKey === batchKey && last.batchSelected === batchSelected && last.selected === selected
            && source.aiThumbnailKey !== undefined && row.aiThumbnailKey === source.aiThumbnailKey) {
          continue;
        }
        const select = row.querySelector('.ai-task-tab-select');
        const sourceSelect = source.querySelector('.ai-task-tab-select');
        // Retained navigation rows must follow attachments added after their
        // first render, including replacements and restored workspaces.
        const thumbnail = row.querySelector('.ai-task-tab-thumb-frame');
        const sourceThumbnail = source.querySelector('.ai-task-tab-thumb-frame');
        // 12-01: 줄마다 outerHTML(썸네일 그림 주소 수 MB)을 두 번 만들어 견줬다. 작업 창이 줄에 적어 둔 썸네일 열쇠
        // (원본 그림 문자열 — 같은 문자열이면 바로 같다고 나온다)로 견주고, 열쇠가 없는 줄만 예전처럼 견준다.
        const sameThumbnail = row.aiThumbnailKey !== undefined && source.aiThumbnailKey !== undefined
          ? row.aiThumbnailKey === source.aiThumbnailKey && Boolean(thumbnail) === Boolean(sourceThumbnail)
          : thumbnail?.outerHTML === sourceThumbnail?.outerHTML;
        if (!sameThumbnail) {
          if (thumbnail && sourceThumbnail) thumbnail.replaceWith(sourceThumbnail.cloneNode(true));
          else if (sourceThumbnail) select?.prepend(sourceThumbnail.cloneNode(true));
          else thumbnail?.remove();
          row.aiThumbnailKey = source.aiThumbnailKey;
        }
        row.classList.toggle('is-on', selected);
        row.classList.toggle('is-exam-linked', source.classList.contains('is-exam-linked'));
        row.classList.toggle('is-batch-selected', batchSelected);
        setAttributeIfChanged(row, 'data-ai-batch-selected', String(batchSelected));
        setAttributeIfChanged(row, 'data-work-state', source.dataset.workState || 'idle');
        setAttributeIfChanged(row, 'title', source.title || source.textContent.replace('×', '').trim());
        setAttributeIfChanged(row, 'data-ai-generation-active', String(job?.state === 'running' || row.dataset.workState === 'busy'));
        if (job) setAttributeIfChanged(row, 'data-ai-workspace-job', job.id);
        else if (row.hasAttribute('data-ai-workspace-job')) row.removeAttribute('data-ai-workspace-job');
        for (const selector of ['.ai-task-tab-title', '.ai-task-tab-time']) {
          const next = selector === '.ai-task-tab-time' && job?.state === 'queued'
            ? '실행 대기' : source.querySelector(selector)?.textContent || '';
          const node = row.querySelector(selector);
          if (node && node.textContent !== next) node.textContent = next;
        }
        const oldIcon = row.querySelector('.ai-task-tab-status');
        const newIcon = source.querySelector('.ai-task-tab-status');
        if (oldIcon?.outerHTML !== newIcon?.outerHTML) {
          oldIcon?.remove();
          if (newIcon) row.prepend(newIcon.cloneNode(true));
        }
        if (select) {
          if (select.disabled !== !entry.ready) select.disabled = !entry.ready;
          setAttributeIfChanged(select, 'data-result-attention', sourceSelect?.dataset.resultAttention || 'false');
          const oldNotice = select.querySelector('.ai-result-notice');
          const newNotice = sourceSelect?.querySelector('.ai-result-notice');
          if (newNotice && !oldNotice) select.querySelector('.ai-task-tab-copy')?.append(newNotice.cloneNode(true));
          else if (!newNotice) oldNotice?.remove();
          setAttributeIfChanged(select, 'aria-pressed', String(selected));
          setAttributeIfChanged(select, 'aria-label', sourceSelect?.getAttribute('aria-label') || row.title);
          const chooseTask = event => {
            if (select.disabled) return;
            const toggle=event.metaKey || event.ctrlKey;
            if (event.shiftKey && selectionAnchor) {
              const rows = workflowRows(), keys = rows.map(({entry:e,row:r}) => ownerKey(ownerFor(e,r.dataset.tabId)));
              const from = keys.indexOf(selectionAnchor), to = keys.indexOf(ownerKey(batchOwner));
              if (from >= 0 && to >= 0) {
                selectedTasks.clear();
                for (const {entry:e,row:r} of rows.slice(Math.min(from,to), Math.max(from,to) + 1)) selectedTasks.select(ownerFor(e,r.dataset.tabId),{toggle:true});
                preparedLaunch=null; renderNavigation(); renderBatchControls(); return;
              }
            }
            selectionAnchor = ownerKey(batchOwner);
            selectedTasks.select(batchOwner,{toggle}); preparedLaunch=null;
            if (toggle) renderNavigation();
            else void selectWorkspaceTask(entry,taskId).then(target => {
              if (event.isTrusted && target === active) target?.controller.acknowledgeViewedResult?.();
            });
          };
          select.onclick = chooseTask;
          // The whole card is a target, including padding and the status icon.
          // Explicit controls retain their own actions and never select twice.
          row.onclick = event => {
            if (event.target.closest('button, a, input, select, textarea')) return;
            select.focus({ preventScroll: true });
            chooseTask(event);
          };
          select.oncontextmenu = null;
          select.onkeydown = event => {
            if (event.key===' ' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); selectedTasks.select(batchOwner,{toggle:true});preparedLaunch=null;renderNavigation();return; }
            // ⌘A(Ctrl+A): 목록에 초점이 있으면 작업을 모두 고른다.
            if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key?.toLowerCase() === 'a') { event.preventDefault(); event.stopPropagation(); void selectCollection(); return; }
            if (!['Home', 'End', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
            const controls = [...row.parentElement.querySelectorAll(':scope > .ai-task-tab .ai-task-tab-select:not(:disabled)')];
            const index = controls.indexOf(select);
            const next = event.key === 'Home' ? controls[0] : event.key === 'End' ? controls.at(-1)
              : controls[(index + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : controls.length - 1)) % controls.length];
            // 12-07 사용자: 작업대를 누르고 위·아래 방향키로 작업대를 오가며 바로 열어 본다(초점만 옮기지 않고 그 작업대를 연다).
            if (next) { event.preventDefault(); next.focus(); if (next !== select && !event.shiftKey && !['ArrowUp','ArrowDown'].includes(event.key)) { next.click(); next.focus({ preventScroll: false }); } }
          };
        }
        const openTaskMenu = event => taskMenu.open(event,{entry,taskId},{
          canCopy:!!entry.controller.taskImage(taskId)?.data,
          readOnly:entry.panel.dataset.aiSharingMode==='view',
          running:row.dataset.aiGenerationActive==='true' || job?.state==='queued',
        });
        row.oncontextmenu = openTaskMenu;
        row.onkeydown = event => {
          if (event.key==='ContextMenu' || (event.shiftKey&&event.key==='F10')) openTaskMenu(event);
          // 1.7.3: Delete·⌫ = 고른 작업 삭제 확인 창(Enter로 삭제, Esc로 취소). 창이 열린 뒤 ⌫를 한 번 더 눌러도 지우지 않는다.
          if (['Delete','Backspace'].includes(event.key) && event.target===select && !event.metaKey && !event.ctrlKey && !event.altKey) {
            event.preventDefault(); event.stopPropagation();
            if (event.repeat || clearing) return;
            if (!selectedTasks.values().some(owner => ownerKey(owner) === ownerKey(batchOwner))) { selectedTasks.select(batchOwner); selectionAnchor = ownerKey(batchOwner); renderNavigation(); }
            renderBatchControls();
            const clear = active?.panel.querySelector('[data-ai-tab-clear]');
            if (clear && !clear.disabled) clear.click(); else void taskMenuDelete();
          }
        };
        const taskMenuDelete=async()=>{if(!job || !['running','queued'].includes(job.state))await removeTask(entry,taskId);};
        let jobAction = row.querySelector('.ai-task-job-action');
        if (job) {
          if (!jobAction) {
            jobAction = document.createElement('button');
            jobAction.type = 'button';
            jobAction.className = 'ai-task-job-action';
            row.append(jobAction);
          }
          const action = job.state === 'failed' ? 'retry' : 'cancel';
          jobAction.dataset.aiWorkspaceJobAction = action;
          jobAction.textContent = action === 'retry' ? '↻' : '■';
          jobAction.setAttribute('aria-label', `${source.querySelector('.ai-task-tab-title')?.textContent || taskId} ${action === 'retry' ? '다시 시도' : '변환 취소'}`);
          jobAction.title = action === 'retry' ? '변환 다시 시도' : '변환 취소';
          jobAction.onclick = async event => {
            event.stopPropagation();
            jobAction.disabled = true;
            try { await workspaceBatch[action](job.id); }
            catch (error) { batchError(error); }
            finally { await refreshBatch(); }
          };
        } else jobAction?.remove();
        showThumbnail(row);
        if (job || source.dataset.workState === 'busy') renderedRows.delete(row);
        else renderedRows.set(row, { source, entry, ready: entry.ready, batchKey, batchSelected, selected });
      }
    }
    for (const child of [...list.children]) if (!retained.has(child) && child !== retainedAddTask) child.remove();
    if (retainedAddTask && list.lastElementChild !== retainedAddTask) list.append(retainedAddTask);
    renderBatchControls();
  }

  function add(scope, show = true) {
    const panel = entries.length ? template.cloneNode(true) : original;
    if (panel !== original) {
      panel.id = `ai-workspace-${scope}`;
      for (const element of panel.querySelectorAll('[id]')) {
        const oldId = element.id; element.id = `${oldId}-${scope}`;
        for (const label of panel.querySelectorAll(`[for="${oldId}"]`)) label.htmlFor = element.id;
        for (const labelled of panel.querySelectorAll(`[aria-labelledby="${oldId}"]`)) labelled.setAttribute('aria-labelledby', element.id);
      }
      panel.hidden = true;
    }
    const entry = { scope, panel, controller: null, tabs: [], ready: false, disposed: false };
    entries.push(entry);
    entry.controller = initialize(state, {
      materializeCandidate,
      panel, clientScope: scope, desktop: createTaskBridge(window.fiveEDesktop || window.fiveEWebAI, scope),
      resumeAfterLogin: async ({ signal } = {}) => {
        if (signal?.aborted || entry.disposed) throw new DOMException('로그인이 취소되었습니다.', 'AbortError');
        activate(entry);
        await entry.controller.open({ reveal: true });
      },
      // 완료 알림 「결과 보기」: 이 작업대를 앞으로 바꾼 뒤 연다(뒤 작업대 창이 배치 없이 뜨던 것).
      revealWorkspace: async () => {
        if (entry.disposed || !entries.includes(entry)) return;
        activate(entry); rememberWorkflowTarget(entry); saveSelection();
        await entry.controller.open({ reveal: true });
      },
      exportCollection, clearCollection, selectCollection, launchSelected, selectedTaskCount: () => selectedTasks.values().length, selectedTaskBlocked: () => selectedTasks.values().filter(owner => { const entry=resolveOwner(owner); return entry?.controller?.taskHasSource && !entry.controller.taskHasSource(owner.taskId); }).length, cancelWorkspaceJob: context=>workspaceBatch.cancel(context.jobId).then(refreshBatch).catch(batchError),
      newWorkspace: () => {
        const kind=workflowKind(),next=add(crypto.randomUUID(),false);
        void next.controller.ready.then(()=>{
          if (next.disposed || !entries.includes(next)) return;
          next.controller.setEmptyWorkflow(kind);saveRegistry();activate(next);workflowTargets.set(kind,next);
        }).catch(error=>{
          if (!next.disposed && entries.includes(next)) batchError(error);
        });
        return next.scope;
      },
      switchWorkflow: navigateWorkflow,
      // 12-08: 한 작업대에 여러 작업이 생기면(장마다 넣기) 첫 작업만 두고 나머지를 순서대로 새 작업대로 나눈다 —
      // 누를 때마다 옮기며 버벅이던 것. 보이는 작업대는 그대로 두고 뒤에서(reveal 없이) 옮긴다.
      // 12-08 사용자 「새로 넣은 그림이 순서대로가 아니라 섞여 들어간다」: 첫 장은 지금 작업대(목록 가운데일 수 있음)에 남고
      // 나머지는 목록 끝 새 작업대로 가서 순서가 갈렸다. 목록은 작업대 순서대로 그리므로, 뒤에 작업이 있는 작업대면
      // ① 이 작업대에 다른 작업이 있으면 그 작업으로 돌려 두고 첫 장까지 모두 끝으로 옮기고, ② 새로 넣은 것뿐이면 작업대째 끝으로 보낸다.
      spreadTasks: ids => {
        const requestedAt = selectionSequence;
        const kind = workflowKind();
        spreading = spreading.catch(() => {}).then(async () => {
          if (entry.disposed || !entries.includes(entry)) return;
          const hasKindTask = item => (item.tabs || []).some(tab => taskKind(item, tab.dataset.tabId) === kind);
          const index = entries.indexOf(entry);
          let move = ids, revealFirst = false;
          if (entries.slice(index + 1).some(hasKindTask)) {
            const others = (entry.tabs || []).map(tab => tab.dataset.tabId).filter(id => !ids.includes(id) && taskKind(entry, id) === kind);
            if (others.length) {
              // 이동하는 작업이 열려 있을 때만 원래 작업대로 돌아간다.
              if (ids.includes(entry.controller.activeTask())) {
                revealFirst = active === entry && requestedAt === selectionSequence;
                entry.controller.selectTask?.(others[others.length - 1]);
              }
            }
            else { entries.splice(index, 1); entries.push(entry); saveRegistry(); }
          }
          let firstTarget = null;
          for (const id of move) {
            if (entry.disposed || !entries.includes(entry) || !entry.controller.ownsTask(id) || entry.controller.activeTask() === id) continue;
            try { const target = await selectWorkspaceTask(entry, id, false); if (id === ids[0]) firstTarget = target; } catch (error) { batchError(error); break; }
          }
          if (revealFirst && active === entry && requestedAt === selectionSequence &&
              kind === workflowKind() && firstTarget && !firstTarget.disposed) {
            activate(firstTarget); rememberWorkflowTarget(firstTarget);
          }
          renderNavigation(); saveSelection();
        });
        return spreading;
      },
      workspaceEmpty: () => {
        if (disposeEntry(entry)) return;
        const kind=entry.panel.dataset.aiWorkflow;
        const next = entries.find(item => item !== entry && item.controller.workflowTask?.(kind));
        workflowTargets.set(kind,next || entry);
        if (!clearing) activate(next || entry);
        saveRegistry();
      },
      navigationChanged: tabs => {
        if (entry.disposed || !entries.includes(entry)) return;
        if (tabs) entry.tabs = tabs;
        renderNavigation();
        saveSelection();
      },
    });
    entry.batchInputChanged=()=>{preparedLaunch=null;};
    panel.addEventListener('input',entry.batchInputChanged);
    panel.addEventListener('change',entry.batchInputChanged);
    setupWorkbench(panel);
    // Set up the hidden clone before mounting it. WebKit otherwise revisits
    // the growing document for each initial visibility change in its controls.
    if (panel !== original) original.parentElement.append(panel);
    entry.controller.ready.then(() => {
      if (entry.disposed || !entries.includes(entry)) return;
      entry.ready = true;
      if (show) activate(entry); else renderNavigation();
    }, () => {
      if (!entry.disposed && entries.includes(entry)) renderNavigation();
    });
    return entry;
  }
  const primaryKey = '5e.aiPrimaryWorkspace.v1';
  let primaryScope = '';
  if (freshStart) {
    primaryScope = crypto.randomUUID();
    store(primaryKey, primaryScope);
    store(selectionKey, null);
  } else {
    try {
      const savedPrimary = JSON.parse(localStorage.getItem(primaryKey) || 'null');
      if (typeof savedPrimary === 'string' && /^[a-f0-9-]{36}$/.test(savedPrimary)) primaryScope = savedPrimary;
    } catch { /* Existing installations use the legacy workspace. */ }
  }
  active = add(primaryScope, false);
  const initialEntry = active;
  let initialReferenceTargetAvailable = true;
  try {
    const saved = freshStart ? [] : JSON.parse(localStorage.getItem(registryKey) || '[]');
    for (const scope of saved) if (typeof scope === 'string' && /^[a-f0-9-]{36}$/.test(scope) && scope !== primaryScope) add(scope, false);
  } catch { /* The original workspace remains available if the registry is unreadable. */ }
  const ready = Promise.all(entries.map(e => e.controller.ready)).then(async () => {
    for (const transfer of readTransfers()) {
      const source = entries.find(entry => entry.scope === transfer.from);
      const destination = entries.find(entry => entry.scope === transfer.to);
      if (!destination?.controller.ownsTask(transfer.taskId)) continue;
      if (source?.controller.ownsTask(transfer.taskId)) await source.controller.removeTransferredTask(transfer.taskId);
      writeTransfers(readTransfers().filter(record => record.to !== transfer.to));
    }
    for (const entry of [...entries]) {
      if (entry.panel !== original && !entry.tabs.length) disposeEntry(entry);
    }
    let saved;
    try { saved = JSON.parse(localStorage.getItem(selectionKey) || 'null'); } catch {}
    const target = entries.find(e => e.scope === saved?.scope && e.controller.ownsTask(saved?.taskId));
    if (target) {
      active = target;
      target.controller.selectTask(saved.taskId);
    }
    if (!active.tabs.length) active = entries.find(e => e.tabs.length) || active;
    restored = true;
    if(active.controller.activeTask())selectedTasks.select(ownerFor(active,active.controller.activeTask()));
    const store=createBatchStore({read:key=>idbGet(`ai-workspace-batch:${key}`),write:(key,value)=>idbSet(`ai-workspace-batch:${key}`,value)});
    workspaceBatch=createWorkspaceBatch({store,serviceCap,scope:{sessionId:'5e',workspaceId:`workspace-selection:${primaryScope||'main'}`},
      preflight: entry=>resolveOwner(entry)?.controller.preflightBatch(entry) || (!resolveOwner(entry)?'원래 작업을 찾을 수 없습니다.':null),
      runner:{start:async(context,emit)=>{
        const source=resolveOwner(context.owner);
        if (!source) throw new Error('원래 작업을 찾을 수 없습니다.');
        const target=await selectWorkspaceTask(source,context.owner.taskId,false);
        if (context.signal.aborted) throw new Error('작업이 취소되었습니다.');
        return target.controller.runBatch(context,async event=>{const result=await emit(event);void refreshBatch().catch(batchError);return result;});
      },interrupt:context=>resolveOwner(context.owner)?.controller.interruptBatch(context)},
      commit:(context,result)=>{
        const target=resolveOwner(context.owner);if(!target)throw new Error('원래 작업을 찾을 수 없습니다.');
        return target.controller.commitBatch(context,result);
      },onError:batchError});
    try { await workspaceBatch.recover();batchReady=true;await refreshBatch(); } catch(error){batchError(error);}
    saveRegistry();
    renderNavigation();
  });
  renderNavigation();
  const independentReferences = references => {
    if (!Array.isArray(references) || references.length < 1) {
      throw new Error('독립 AI 작업에 참고 이미지가 필요합니다.');
    }
    return references.map((reference, index) => {
      if (!reference || typeof reference !== 'object' || typeof reference.dataUrl !== 'string'
        || !/^data:image\/[a-z0-9.+-]+;base64,/i.test(reference.dataUrl)) {
        throw new Error(`${index + 1}번째 참고 이미지의 스냅샷이 올바르지 않습니다.`);
      }
      return {
        dataUrl: reference.dataUrl,
        src: reference.dataUrl,
        name: String(reference.name || `PDF 선택 영역 ${index + 1}`),
        sourceKind: String(reference.sourceKind || 'auto'),
        source: reference.source === undefined ? null : structuredClone(reference.source),
        referenceRole: reference.referenceRole,
        ...(reference.sourceTextCandidates ? {sourceTextCandidates:structuredClone(reference.sourceTextCandidates)} : {}),
      };
    });
  };
  return {
    examTaskNames: () => entries.flatMap(entry => entry.controller?.examTaskNames?.() || []),
    refreshExamLinks: () => {for (const entry of entries) entry.controller?.refreshExamLinks?.();},
    unlinkExamTask: link => {for (const entry of entries) entry.controller?.unlinkExamTask?.(link);},
    renameExamTask: (link,name) => {for (const entry of entries) entry.controller?.renameExamTask?.(link,name);},
    activeExamTask: () => ({scope:active.scope || '',taskId:active.controller.activeTask()}),
    captureExamTask: async (taskId = null, scope = null) => {
      await ready;
      const entry = taskId ? entries.find(entry => (scope === null || (entry.scope || '') === scope) && entry.controller.ownsTask(taskId)) : active;
      if (!entry) return null;
      const id = taskId || entry.controller.activeTask();
      if (!id) return null;
      const snapshot = await entry.controller.examTaskSnapshot(id);
      return {scope:entry.scope || '',taskId:id,snapshot};
    },
    restoreExamTask: async (context, {candidateId = null} = {}) => {
      await ready;
      validateWorkspaceCandidates(context?.snapshot);
      if (context.snapshot.tabs.length !== 1 || context.snapshot.tabs[0].id !== context.taskId) throw new TypeError("Invalid exam task context");
      const link = context.snapshot.tabs[0].examLink;
      let entry = [...entries].reverse().find(entry => {
        if (!entry.controller.ownsTask(context.taskId)) return false;
        const current = entry.controller.examTaskLink(context.taskId);
        return link ? current?.tabId === link.tabId && current.assetId === link.assetId : (entry.scope || '') === context.scope;
      });
      if (!entry) {
        entry = add(crypto.randomUUID(), false);
        await entry.controller.importSharingSnapshot(structuredClone(context.snapshot), null);
        saveRegistry();
      }
      activate(entry);
      await entry.controller.open({taskId:context.taskId,candidateId});
      return {scope:entry.scope || '',taskId:context.taskId,snapshot:await entry.controller.examTaskSnapshot(context.taskId)};
    },
    workspaceBatchState: () => structuredClone(batchJobs),
    dispose: () => batchDisposal ||= (async()=>{ batchDisposed=true;taskMenu.dispose();clearTimeout(batchTimer);await workspaceBatch?.dispose();for(const entry of entries){entry.panel.removeEventListener('input',entry.batchInputChanged);entry.panel.removeEventListener('change',entry.batchInputChanged);entry.controller.dispose();} })(),
    sharingHasViewOnly: () => entries.some(entry => entry.panel.dataset.aiSharingMode === 'view'),
    sharingSnapshot: async () => {
      await ready;
      return { workspaces: await Promise.all(entries.map(entry => entry.controller.sharingSnapshot())), activeWorkspace: entries.indexOf(active) };
    },
    restoreProjectSnapshot: async document => {
      await ready;
      if (!Array.isArray(document?.workspaces) || document.workspaces.some(snapshot=>!recoverTaskWorkspaceSnapshot(snapshot))) throw new Error('AI 작업 원본이 올바르지 않습니다.');
      const restored=[];
      for (const snapshot of document.workspaces) {
        if (!snapshot.tabs.length) continue;
        // Import in independent scopes so another open task never loses work.
        const linked=snapshot.tabs.find(t=>t.examLink);
        let entry=linked?[...entries].reverse().find(e=>{const l=e.controller.examTaskLink(linked.id);return l?.tabId===linked.examLink.tabId && l.assetId===linked.examLink.assetId;}):null;
        let merged=structuredClone(snapshot);
        if(entry) {
          const live=await entry.controller.sharingSnapshot(), ids=new Set(merged.tabs.map(t=>t.id));
          merged.tabs.push(...live.tabs.filter(t=>!ids.has(t.id)));
        } else entry=add(crypto.randomUUID(),false);
        await entry.controller.importSharingSnapshot(merged,null);
        restored.push(entry);
      }
      if(restored.length) activate(restored[Math.min(restored.length-1,Math.max(0,document.activeWorkspace||0))]);
      saveRegistry();
    },
    openSharingDocument: async (id, document) => {
      await ready;
      const imports = await idbGet('sharing:imports') || {};
      const existing = imports[id]?.scopes?.map(scope => entries.find(entry => entry.scope === scope) || (/^[a-f0-9-]{36}$/.test(scope) ? add(scope,false) : null));
      if (existing?.length && existing.every(Boolean)) {
        await Promise.all(existing.map(entry=>entry.controller.ready));
        saveRegistry();
        activate(existing.includes(active)?active:existing[Math.min(existing.length - 1, document.activeWorkspace)]);
      } else {
        const created = [];
        for (const snapshot of document.workspaces) {
          const entry = add(crypto.randomUUID(), false);
          await entry.controller.importSharingSnapshot(snapshot, document.mode);
          created.push(entry);
        }
        await idbSet('sharing:imports', {...imports, [id]: {scopes:created.map(entry => entry.scope)}});
        saveRegistry();
        activate(created[document.activeWorkspace]);
      }
      return active.controller.open({reveal:true});
    },
    // 11-11: 한글 쪽은 작업대 묶음을 받는다 — 어느 작업대에 있든 그 한글 그림 작업을 찾고 연다.
    // (예전엔 이 두 함수가 창 하나에만 있어 그림 위 「끝 · 눌러서 보기」가 늘 「이미 닫혔습니다」로 거부됐다.)
    hasHwpTask: taskId => entries.some(entry => !entry.disposed && entry.controller.hasHwpTask?.(taskId)),
    hwpTaskForFigure: (figureId, kind = null) => { for (const entry of [...entries].reverse()) { const id = !entry.disposed && entry.controller.hwpTaskForFigure?.(figureId, kind); if (id) return id; } return null; },
    sendHwpTask: async taskId => {
      await ready;
      const owner = entries.find(entry => !entry.disposed && entry.controller.ownsTask?.(taskId));
      if (!owner) return false;
      activate(owner);
      return owner.controller.sendHwpTask?.(taskId) ?? false;
    },
    openHwpTask: async (taskId, options = {}) => {
      await ready;
      // 복원한 작업대에 같은 탭 ID가 있을 수 있다. 문서 그림에 실제로 연결된 탭을 우선한다.
      const candidates = entries.filter(entry => !entry.disposed && entry.controller.ownsTask?.(taskId));
      const owner = [...candidates].reverse().find(entry => {
        const target = entry.controller.hwpTargetOf?.(taskId);
        return options.figureId ? target?.direct && target.figureId === options.figureId : !!target;
      }) || candidates[0];
      if (!owner) return null;
      activate(owner);
      return owner.controller.openHwpTask(taskId, options);
    },
    open: async options => {
      await ready;
      // Creation drafts must never inherit the selected image's task, references,
      // conversation, or prompt. Keep existing workspaces intact in their scope.
      if (options?.newWorkspace === true) {
        const target = add(crypto.randomUUID(), false);
        await target.controller.ready;
        target.controller.setEmptyWorkflow(normalizeAIWorkflowKind(options.conversionKind, options.examBriefProfile === 'exam-brief-v1'));
        saveRegistry();
        activate(target);
        return target.controller.open(options);
      }
      const selected = state.get().objects.find(o => state.get().selectedIds?.includes(o.id) && o.aiTaskId);
      const hasReference = options?.reference || options?.references?.length;
      const owner = !hasReference && entries.find(e => e.controller.ownsTask(selected?.aiTaskId));
      // 11-07 G2: 「AI 이미지」 단추(surface:'image')로 열 때 지금 창이 그래프 작업이면 이미지 작업으로 옮긴다(그 반대도 같음).
      // 고른 캔버스 결과가 가진 작업(owner)·특정 작업 열기(taskId)는 그 작업 그대로 연다.
      const surface = options?.surface === 'graph' || options?.surface === 'image' ? options.surface : null;
      if (surface && !owner && !options.taskId) {
        const activeKind = active.panel.dataset.aiWorkflow;
        if (activeKind) surfaceKinds[isGraphWorkflow(activeKind) ? 'graph' : 'image'] = activeKind;
        if ((surface === 'graph') !== isGraphWorkflow(activeKind)) {
          if (!hasReference) return navigateWorkflow(surfaceKinds[surface]);
          if (!options.conversionKind) options = { ...options, conversionKind: surfaceKinds[surface] };
        }
      }
      // 11-11: 한글 그림에서 연 요청인데 지금 작업대가 다른 그림을 돌리는 중이면 새 작업대에서 연다 — 두 그림이 동시에 돌고 서로 엇갈리지 않게.
      const busyForHwp = hasReference && options?.hwpTarget && active.controller.isBusy?.();
      const target = owner || (hasReference && (active.panel.dataset.aiSharingMode === 'view' || busyForHwp) ? add(crypto.randomUUID()) : active);
      if (hasReference) saveRegistry();
      // 1.7.3 시안 21: 창을 띄우지 않는 요청(5E_hwp 빠른 변환 reveal:false)은 보이지 않게 연다(AI 창은 한글 화면을 덮으므로 그때 AI 창은 닫혀 있다).
      activate(target, { reveal: options?.reveal !== false });
      return active.controller.open(options);
    },
    // 11-07 G0·G3: 「그래프」 세 갈래·편집기의 AI 단추 — 그 작업 탭(graph=사진에서 복원, graph-create=AI와 대화로 만들기)으로 바로 연다.
    openWorkflow: async kind => {
      await ready;
      return navigateWorkflow(normalizeAIWorkflowKind(kind));
    },
    close: () => active.controller.close(),
    attachReference: (...args) => active.controller.attachReference(...args),
    openIndependentReferences: async ({ references, prompt = '', startGeneration = false, placement = 'separate', groups = null, groupKinds = null, reveal = true, importId = null, conversionKind = 'image' } = {}) => {
      await ready;
      const snapshots = independentReferences(references);
      const destinations = referenceDestinations(snapshots.length, { placement, groups, groupKinds, conversionKind });
      const groupedSnapshots = destinations.map(destination => destination.indices.map(index => snapshots[index]));
      const journalKey = importId ? `ai-reference-import:${importId}` : null;
      let journal = journalKey ? await idbGet(journalKey) : null;
      if (journal && (journal.version !== 1 || journal.scopes?.length !== groupedSnapshots.length || journal.destinations && JSON.stringify(journal.destinations) !== JSON.stringify(destinations))) {
        throw new Error('저장된 이미지 전달 정보가 현재 작업과 다릅니다.');
      }
      let reusable = null;
      if (!journal && initialReferenceTargetAvailable) {
        initialReferenceTargetAvailable = false;
        if (!initialEntry.disposed && initialEntry.panel.dataset.aiSharingMode !== 'view') {
          const snapshot = await initialEntry.controller.sharingSnapshot();
          const checkpoint = await initialEntry.controller.checkpointForClose();
          if (checkpoint.recovered && !checkpoint.hasWork && snapshot.tabs.length <= 1 && snapshot.taskTabSerial <= 1) reusable = initialEntry;
        }
      }
      if (journalKey && !journal) {
        // Reserve stable destinations before the first pixel import. A reload
        // between a task checkpoint and its receipt can then find that task.
        journal = { version: 1, destinations, scopes: groupedSnapshots.map((_, index) => index === 0 && reusable ? reusable.scope : crypto.randomUUID()) };
        await idbSet(journalKey, journal);
      }
      const imported = [];
      const transferredReferenceIndices = [];
      for (const [index, group] of groupedSnapshots.entries()) {
        const entry = journal
          ? entries.find(item => item.scope === journal.scopes[index]) || add(journal.scopes[index], false)
          : index === 0 && reusable ? reusable : add(crypto.randomUUID(), false);
        const created = entry !== reusable;
        saveRegistry();
        try {
          await entry.controller.ready;
          const previous = journal ? await entry.controller.sharingSnapshot() : null;
          const previousAttachments = previous?.tabs.flatMap(tab => tab.attachments || []) || [];
          const alreadyImported = journal && group.every(reference => previousAttachments.some(item => item.data === reference.dataUrl));
          if (!alreadyImported) {
            if (journal && previousAttachments.length) throw new Error('일부 이미지가 이미 저장되어 있습니다. 기존 작업대를 확인해 주세요.');
            await entry.controller.open({ references: group, placement: group.length > 1 ? 'together' : 'separate', reveal: false, prompt, conversionKind: destinations[index].kind, startGeneration: startGeneration === true });
          }
          const snapshot = await entry.controller.sharingSnapshot();
          const attachments = snapshot.tabs.flatMap(tab => tab.attachments || []);
          const accepted = group.filter(reference => attachments.some(item => item.data === reference.dataUrl));
          const checkpoint = await entry.controller.checkpointForClose();
          if (!checkpoint.recovered) throw new Error('참고 이미지가 저장되지 않았습니다. 다시 시도해 주세요.');
          const referenceIndices = accepted.map(reference => snapshots.indexOf(reference));
          transferredReferenceIndices.push(...referenceIndices);
          if (accepted.length !== group.length) throw new Error('일부 참고 이미지를 AI 작업실에 불러오지 못했습니다.');
          imported.push({ scope: entry.scope, name: group[0].name, referenceIndices });
          workflowTargets.set(destinations[index].kind, entry);
        } catch (cause) {
          let checkpoint;
          try { checkpoint = await entry.controller.checkpointForClose(); } catch { /* Keep the original storage failure. */ }
          if (checkpoint?.recovered && !checkpoint.hasWork) {
            if (created) {
              await entry.controller.importSharingSnapshot({ key: 'workspace', tabs: [], activeTaskTabId: null, taskTabSerial: 0, imageSerial: 0 });
              disposeEntry(entry);
            } else initialReferenceTargetAvailable = true;
          }
          saveRegistry();
          renderNavigation();
          const error = new Error(cause?.message || String(cause), { cause });
          error.transferredReferenceIndices = [...new Set(transferredReferenceIndices)];
          throw error;
        }
        saveRegistry();
        if (reveal) activate(entry);
      }
      return imported;
    },
    revealImportedReferences: async (receipt, { signal } = {}) => {
      await ready;
      if (signal?.aborted) throw new DOMException('로그인이 취소되었습니다.', 'AbortError');
      if (!Array.isArray(receipt) || !receipt.length) throw new Error('이어갈 이미지 작업대를 찾지 못했습니다.');
      const targets = receipt.map(item => {
        if (typeof item.scope !== 'string' || item.scope !== '' && !/^[a-f0-9-]{36}$/i.test(item.scope)) throw new Error('저장된 작업대 주소가 올바르지 않습니다.');
        return entries.find(entry => entry.scope === item.scope) || add(item.scope, false);
      });
      await Promise.all(targets.map(entry => entry.controller.ready));
      if (signal?.aborted) throw new DOMException('로그인이 취소되었습니다.', 'AbortError');
      if (targets.some(entry => !entry.tabs.length)) throw new Error('저장된 작업대에 이미지가 없습니다.');
      saveRegistry();
      activate(targets.at(-1));
      await active.controller.open({ reveal: true });
      return receipt;
    },
    prepareNewWork: async () => {
      await ready;
      await Promise.all(entries.map(entry => entry.controller.checkpointForClose()));
      const next = add(crypto.randomUUID(), false);
      await next.controller.ready;
      saveRegistry();
      return () => activate(next, { reveal: false });
    },
    checkpointForClose: async () => {
      const snapshots = await Promise.all(entries.map((entry) => entry.controller.checkpointForClose()));
      return {
        recovered: snapshots.every((snapshot) => snapshot.recovered),
        hasWork: snapshots.some((snapshot) => snapshot.hasWork),
      };
    },
  };
}
