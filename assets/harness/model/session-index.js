// 하네스 프로젝트 저장소와 exam 세션 목록이 함께 쓰는 IndexedDB·옆 정보 읽기. 다른 모듈에 기대지 않는다.
export const DB_NAME = '5e-harness';
export const DB_VERSION = 1;
export const STORE = 'files';
export const LIST_KEY = 'list';
export const SIDE_KEY = '5e.harness.side';

export function sideMeta(storage) {
  try { return JSON.parse((storage ?? globalThis.localStorage).getItem(SIDE_KEY) || '{}') || {}; }
  catch { return {}; }
}

// quiet: 읽기 전용 열기. 판 올림 중 오류는 삼키고, 다른 창이 막으면 실패로 돌려 읽기를 포기한다.
export function openHarnessDb(idb, { quiet = false } = {}) {
  return new Promise((resolve, reject) => {
    let abandoned = false;
    const request = (idb ?? globalThis.indexedDB).open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!quiet) { request.result.createObjectStore(STORE); return; }
      try { request.result.createObjectStore(STORE); } catch {}
    };
    request.onsuccess = () => {
      // 다른 창이 닫혀 뒤늦게 열린 연결을 남기지 않는다.
      if (abandoned) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    if (quiet) request.onblocked = () => { abandoned = true; reject(Error('blocked')); };
  });
}

// 읽기 전용. 실패하면 빈 목록. 아직 DB가 없을 때도 같은 판·같은 칸으로 열어 하네스 첫 실행을 막지 않는다.
export async function readHarnessList(idb) {
  if (idb === null) return [];
  let db;
  try { db = await openHarnessDb(idb, { quiet: true }); } catch { return []; }
  try {
    return await new Promise(resolve => {
      try {
        const get = db.transaction(STORE).objectStore(STORE).get(LIST_KEY);
        get.onsuccess = () => resolve(Array.isArray(get.result) ? get.result : []);
        get.onerror = () => resolve([]);
      } catch { resolve([]); }
    });
  } finally {
    try { db.close(); } catch {}
  }
}
