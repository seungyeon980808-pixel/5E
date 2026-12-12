// 작업대의 큰 그림은 같은 tasks 저장소에 따로 둔다. 파일 내보내기와 공유는 복원된 원본을 쓴다.
const PREFIX = 'workspace-image:';
const REVISION = 'workspaceRevisionV1';
const revisionOf = record => record ? record[REVISION] ?? 'legacy' : null;
const INDEX = 'workspaceImageRefsV1';
const isImageKey = key => typeof key === 'string' && /^workspace-image:[0-9a-f]{64}$/.test(key);

async function imageKey(url) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
  return PREFIX + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

// 배열과 일반 객체만 순회한다. 순환·공유 참조를 유지하며 원래 편집 중인 객체는 바꾸지 않는다.
function transform(value, visit, seen = new Map()) {
  const next = visit(value);
  if (next !== value || !value || typeof value !== 'object') return next;
  if (seen.has(value)) return seen.get(value);
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return value;
  const result = Array.isArray(value) ? new Array(value.length) : {};
  seen.set(value, result);
  for (const key of Object.keys(value)) {
    const item = transform(value[key], visit, seen);
    if (key === '__proto__') Object.defineProperty(result, key, { value: item, writable: true, configurable: true, enumerable: true });
    else result[key] = item;
  }
  return result;
}

// 외부에서 들어온 경로를 따라 쓰지 않는다. IndexedDB가 보존하는 객체의 동일성으로만 참조를 풀어낸다.
export class TaskImageStore {
  constructor(open) {
    this.open = open;
    this.keys = new Map();
    this.readError = null;
  }

  async read(all = false, retry = true) {
    try {
      const db = await this.open();
      const images = new Map();
      const records = await new Promise((resolve, reject) => {
        const tx = db.transaction('tasks', 'readonly');
        const store = tx.objectStore('tasks');
        const request = all ? store.getAll() : store.get('workspace');
        let rows;
        request.onsuccess = () => {
          rows = all ? request.result : [request.result];
          const refs = rows.find(r => r?.key === 'workspace')?.[INDEX];
          if (refs === undefined) return;
          if (!Array.isArray(refs) || !refs.every(r => isImageKey(r?.key))) {
            reject(Error('작업 그림 목록 손상'));
            tx.abort();
            return;
          }
          if (all) {
            for (const row of rows) if (isImageKey(row.key)) images.set(row.key, row.data);
          } else for (const ref of refs) {
            const lookup = store.get(ref.key);
            lookup.onsuccess = () => images.set(ref.key, lookup.result?.data);
          }
        };
        tx.onabort = () => reject(tx.error || Error('작업 읽기 중단'));
        tx.oncomplete = () => resolve(rows);
      });
      const keys = new Map();
      const revision = revisionOf(records.find(row => row?.key === 'workspace'));
      const result = [];
      for (const row of records) {
        if (isImageKey(row?.key)) continue;
        if (row?.key === 'workspace') delete row[REVISION];
        if (row?.key !== 'workspace' || !row[INDEX]) { result.push(row); continue; }
        const urls = new Map();
        for (const ref of row[INDEX]) {
          const url = images.get(ref.key);
          if (typeof url !== 'string' || await imageKey(url) !== ref.key) throw Error('작업 그림 누락 또는 손상');
          urls.set(ref, url);
          keys.set(url, ref.key);
        }
        delete row[INDEX];
        const used = new Set();
        result.push(transform(row, value => {
          if (!urls.has(value)) return value;
          used.add(value);
          return urls.get(value);
        }));
        if (used.size !== urls.size) throw Error('작업 그림 연결 손상');
      }
      this.revision = revision;
      this.keys = keys;
      this.readError = null;
      return all ? result : result[0];
    } catch (error) {
      if (retry && ['AbortError', 'InvalidStateError', 'UnknownError'].includes(error.name)) {
        return this.read(all, false);
      }
      // 복원 실패 뒤 빈 작업대가 원래 기록을 덮지 않게 한다.
      this.readError = error;
      throw error;
    }
  }

  async write(value) {
    if (this.readError) throw this.readError;
    if (value && Object.hasOwn(value, INDEX)) throw Error('복원되지 않은 작업 그림 목록');
    const refs = new Map();
    const row = transform(value, data => {
      // 작은 아이콘은 레코드와 해시를 따로 만드는 비용이 더 크다.
      if (typeof data !== 'string' || data.length < 4096 || !/^data:image\/[-+.\w]+;base64,/i.test(data) || !globalThis.crypto?.subtle) return data;
      if (!refs.has(data)) refs.set(data, {key: this.keys.get(data)});
      return refs.get(data);
    });
    const keys = new Map(), payloads = new Map();
    for (const [data, ref] of refs) {
      ref.key ??= await imageKey(data);
      keys.set(data, ref.key);
      payloads.set(ref.key, data);
    }
    if (row) row[REVISION] = crypto.randomUUID();
    if (refs.size) row[INDEX] = [...refs.values()];
    const db = await this.open();
    if (this.readError) throw this.readError;
    await new Promise((resolve, reject) => {
      const tx = db.transaction('tasks', 'readwrite');
      const store = tx.objectStore('tasks');
      // 읽은 뒤 다른 창이 먼저 썼다면 그 창의 기록과 그림을 한꺼번에 지우지 않는다.
      const previous = store.get('workspace');
      const request = store.getAllKeys(IDBKeyRange.bound(PREFIX, PREFIX + '\uffff'));
      request.onsuccess = () => {
        try {
          if (this.revision !== undefined && revisionOf(previous.result) !== this.revision) {
            throw Error('다른 창에서 작업이 변경되었습니다.');
          }
          const existing = new Set(request.result.filter(isImageKey));
          for (const [key, data] of payloads) {
            // 비공개 웹킷 환경에서도 쓸 수 있게 원본 문자열을 그대로 보관한다.
            if (!existing.has(key)) store.put({ key, data });
          }
          if (row) store.put(row);
          else store.delete('workspace');
          for (const key of existing) if (!payloads.has(key)) store.delete(key);
        } catch (error) {
          try { tx.abort(); } catch (abortError) {
            if (abortError.name !== 'InvalidStateError') { reject(abortError); return; }
          }
          reject(error);
        }
      };
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error('작업 저장 중단'));
    });
    this.keys = keys;
    this.revision = revisionOf(row);
    return row?.key;
  }
}
