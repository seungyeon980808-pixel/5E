// 시험지 원본과 대화 목록은 같은 트랜잭션에서 바꾼다. 화면 갱신은 저장이 끝난 뒤에만 알린다.
const nowIso = () => new Date().toISOString();
const SIDE_KEY = '5e.harness.side';

export function sideMeta() {
  try { return JSON.parse(localStorage.getItem(SIDE_KEY) || '{}') || {}; }
  catch { return {}; }
}

export function setSideMeta(id, patch) {
  const all = sideMeta();
  const entry = { ...all[id], ...patch };
  for (const key of Object.keys(entry)) if (!entry[key]) delete entry[key];
  if (Object.keys(entry).length) all[id] = entry;
  else delete all[id];
  try { localStorage.setItem(SIDE_KEY, JSON.stringify(all)); } catch {}
}

export function pristine(w) {
  return !!w && !w.questions.length && !w.plan.length && !w.chat.some(m => m.role === 'me');
}

function rowFor(w) {
  const subs = [];
  for (const s of w.sessions || []) {
    if (!s.scope?.startsWith('q:') || !s.thread?.length) continue;
    const qid = s.scope.slice(2);
    const q = w.questions.find(item => item.id === qid);
    if (q) subs.push({ qid, no: q.number });
  }
  return { id: w.projectId, title: w.meta.title || '새 시험지', head: w.head, stage: w.meta.stage,
    at: nowIso(), empty: pristine(w), n: w.questions.length, subs };
}

export function trimList(list, meta = sideMeta()) {
  let recent = 0;
  return list.filter(row => meta[row.id]?.pinned || meta[row.id]?.archived || recent++ < 30).slice(0, 200);
}

export function copyWork(source) {
  const copy = structuredClone(source);
  copy.projectId = crypto.randomUUID();
  copy.meta.title = (source.meta.title || '시험지') + ' 사본';
  copy.meta.titleAuto = false;
  copy.ui = { ...copy.ui, manual: false };
  for (const key of Object.keys(copy.ui)) {
    if (key === 'agentThread' || key.startsWith('agentThread:')) delete copy.ui[key];
  }
  return copy;
}

function createDatabase() {
  let ready;
  function open() {
    return ready ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('5e-harness', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); ready = null; };
        db.onclose = () => { ready = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => { ready = null; throw error; });
  }
  async function get(key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const request = db.transaction('files').objectStore('files').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  // 필요한 키를 모두 읽은 직후 동기적으로 수정한다. 중간에 실패하면 일부만 기록하지 않는다.
  async function update(keys, change) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      const store = tx.objectStore('files');
      const values = {};
      let pending = keys.length, result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || Error('저장 중단'));
      function apply() {
        try { result = change(values, (key, value) => store.put(value, key)); }
        catch (error) { tx.abort(); reject(error); }
      }
      if (!pending) apply();
      for (const key of keys) {
        const request = store.get(key);
        request.onsuccess = () => {
          values[key] = request.result;
          if (!--pending) apply();
        };
      }
    });
  }
  const set = (key, value) => update([], (_, put) => put(key, value));
  return { get, set, update };
}

export function createProjectStore({ createSession, onSaved, onFailure, note, db = createDatabase() }) {
  const sessions = new Map(), timers = new Map(), saving = new Map();
  let active, writes = Promise.resolve(), navigation = 0;
  const owns = w => !!w && sessions.get(w.projectId)?.work === w;
  const read = id => sessions.get(id)?.work || db.get('work:' + id);

  function serialize(fn) {
    const task = writes.then(fn);
    writes = task.catch(error => note('store-fail', { error: error.message }));
    return task;
  }
  function prune() {
    for (const [id, session] of sessions) {
      if (sessions.size <= 3) break;
      if (session !== active && !session.failed && !session.running &&
          !timers.has(session.work) && !saving.has(session.work)) sessions.delete(id);
    }
  }
  const titles = new WeakSet();
  const pending = w => timers.has(w) || saving.has(w) || sessions.get(w.projectId)?.failed;
  // 이름만 바꿀 때는 다른 창이 저장한 최신 본문을 그대로 쓴다.
  // 이 창에서 본문도 고쳤다면 기존의 전체 저장을 유지한다.
  function save(w, { titleOnly = false } = {}) {
    if (!owns(w)) return;
    if (!titleOnly) titles.delete(w);
    else if (!pending(w)) titles.add(w);
    clearTimeout(timers.get(w));
    timers.set(w, setTimeout(() => flush(w), 400));
  }
  function currentBody(w, stored) {
    if (!stored || !titles.has(w)) return w;
    stored.meta.title = w.meta.title;
    stored.meta.titleAuto = false;
    return stored;
  }
  function flush(w) {
    if (!owns(w) || (!timers.has(w) && !sessions.get(w.projectId).failed)) return writes;
    clearTimeout(timers.get(w));
    timers.delete(w);
    // 같은 시험지의 두 저장이 겹쳐도 마지막 작업이 끝날 때까지 보관한다.
    const task = serialize(async () => {
      try {
        if (!owns(w)) return;
        const key = 'work:' + w.projectId;
        const keys = titles.has(w) ? ['list', 'trash', key] : ['list', 'trash'];
        const list = await db.update(keys, ({ list = [], trash = [], [key]: stored }, put) => {
          if (!owns(w)) return;
          if (trash.some(item => item.row?.id === w.projectId)) throw Error('삭제된 대화');
          const body = currentBody(w, stored), row = rowFor(body);
          put(key, body);
          if (active.work === w) put('last', row.id);
          const i = list.findIndex(item => item.id === row.id);
          if (i >= 0) list.splice(i, 1);
          list.splice(active.work === w || i < 0 ? 0 : i, 0, row);
          const kept = trimList(list);
          put('list', kept);
          return kept;
        });
        if (!list || !owns(w)) return;
        const session = sessions.get(w.projectId);
        session.failed = false;
        if (titles.has(w)) session.refresh = true;
        if (saving.get(w) === task && !timers.has(w)) titles.delete(w);
        onSaved(w, list);
      } catch (error) {
        if (owns(w)) sessions.get(w.projectId).failed = true;
        onFailure(w, error);
      } finally {
        if (saving.get(w) === task) saving.delete(w);
        prune();
      }
    });
    saving.set(w, task);
    return task;
  }
  function activate(w) {
    navigation++;
    if (active && active.work !== w) void flush(active.work);
    const id = w.projectId;
    active = owns(w) ? sessions.get(id) : createSession(w);
    sessions.delete(id);
    sessions.set(id, active);
    prune();
    return active;
  }
  // 늦게 끝난 파일 읽기가 더 최근에 고른 대화를 덮지 않도록 한다.
  function beginOpen() {
    const ticket = ++navigation;
    return () => ticket === navigation;
  }
  async function load(id, current, tidy) {
    await flush(active?.work);
    if (!current()) return;
    const cached = sessions.get(id);
    // 이름만 고친 창에는 옛 본문이 남을 수 있다. 재개할 때 입력 초안과 실행 중인 작업은 지킨다.
    const refresh = () => cached?.refresh && !cached.running && !pending(cached.work);
    if (cached && !refresh()) return cached.work;
    const w = tidy(await db.get('work:' + id));
    if (!current()) return;
    if (!cached) return w;
    if (w && refresh()) {
      Object.assign(cached.work, w);
      cached.refresh = false;
    }
    return cached.work;
  }
  async function rename(id, title) {
    const key = 'work:' + id;
    const result = await db.update(['list', key], ({ list = [], [key]: w }, put) => {
      const row = list.find(item => item.id === id);
      if (!row || !w) return;
      w.meta.title = row.title = title;
      w.meta.titleAuto = false;
      put(key, w);
      put('list', list);
      return list;
    });
    const cached = sessions.get(id)?.work;
    if (result && cached) {
      cached.meta.title = title;
      cached.meta.titleAuto = false;
      sessions.get(id).refresh = true;
    }
    return result;
  }
  function duplicate(id) {
    return db.update(['list', 'work:' + id], (data, put) => {
      const list = data.list || [], stored = data['work:' + id];
      const i = list.findIndex(item => item.id === id);
      if (i < 0 || !stored) return;
      const cached = sessions.get(id)?.work;
      const w = copyWork(cached && pending(cached) ? currentBody(cached, stored) : stored);
      const row = { ...list[i], ...rowFor(w), empty: false };
      list.splice(i + 1, 0, row);
      let kept = trimList(list);
      // 최근 30개 경계에서는 원본과 사본을 함께 앞으로 옮긴다.
      if (!kept.includes(row)) {
        const pair = list.splice(i, 2);
        kept = trimList([...pair, ...list]);
      }
      put('work:' + w.projectId, w);
      put('list', kept);
      return { list: kept, title: w.meta.title };
    });
  }
  // 고정·보관을 풀거나 삭제를 되돌릴 때 원래 위치가 30개 밖이면 앞으로 옮긴다.
  function retain(list, id, meta) {
    const index = list.findIndex(item => item.id === id);
    if (index >= 0 && !trimList(list, meta).includes(list[index])) {
      list.unshift(...list.splice(index, 1));
    }
    return trimList(list, meta);
  }
  async function reveal(id) {
    const result = await db.update(['list'], ({list = []}, put) => {
      if (!list.some(item => item.id === id)) return;
      const kept = retain(list, id, {...sideMeta(), [id]:{}});
      put('list', kept);
      return kept;
    });
    if (result) setSideMeta(id, {pinned:0, archived:0});
    return result;
  }
  async function remove(id) {
    const key = 'work:' + id;
    const keys = ['list', 'trash', 'last'];
    if (titles.has(sessions.get(id)?.work)) keys.push(key);
    const result = await db.update(keys, ({ list = [], trash = [], last, [key]: stored }, put) => {
      const index = list.findIndex(item => item.id === id);
      if (index < 0) return;
      let [row] = list.splice(index, 1);
      const session = sessions.get(id);
      // 직전 저장이 실패했어도 복구할 본문과 목록을 같은 트랜잭션에서 보존한다.
      if (session && pending(session.work)) {
        const body = currentBody(session.work, stored);
        put(key, body);
        row = rowFor(body);
      }
      if (last === id) put('last', null);
      const meta = sideMeta()[id] || {};
      trash.unshift({ row, meta, at: nowIso() });
      put('list', list);
      put('trash', trash.slice(0, 30));
      return { list, row, index, meta };
    });
    if (result) {
      const work = sessions.get(id)?.work;
      clearTimeout(timers.get(work));
      timers.delete(work);
      sessions.delete(id);
      setSideMeta(id, { pinned: 0, archived: 0 });
    }
    return result;
  }
  async function restore({ row, index, meta }) {
    const list = await db.update(['list', 'trash'], ({ list = [], trash = [] }, put) => {
      if (!list.some(item => item.id === row.id)) list.splice(Math.min(index, list.length), 0, row);
      const kept = retain(list, row.id, { ...sideMeta(), [row.id]: meta });
      put('list', kept);
      put('trash', trash.filter(item => item.row?.id !== row.id));
      return kept;
    });
    setSideMeta(row.id, meta);
    return list;
  }
  return { activate, owns, read, beginOpen, load, save, flush, serialize,
    get: db.get, set: db.set, rename, duplicate, remove, restore, reveal,
    flushId: id => flush(sessions.get(id)?.work) };
}
