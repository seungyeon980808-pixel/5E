const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { readFileBounded } = require("./pdf-library-scanner.cjs");

// 파일명에 경로·제목을 쓰지 않는다. 같은 글자라도 문서나 원본 판이 다르면 서로 다른 파일이다.
function digest(id, version, bytes) {
  return crypto.createHash("sha256").update(JSON.stringify([id, version])).update(bytes).digest("hex");
}
const validHash = hash => typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash);

function createIndexStore(storagePath, writeAtomic) {
  const file = hash => path.join(storagePath + ".indexes", hash + ".json");
  const damaged = new WeakSet();

  async function read(id, saved) {
    if (saved.index) return structuredClone(saved.index); // 기존 목록은 첫 저장 전에도 읽힌다.
    if (!validHash(saved.hash)) { damaged.add(saved); return null; }
    try {
      // 저장 상한은 2천만 UTF-16 코드 단위다. UTF-8로는 단위당 최대 3바이트를 쓴다.
      const bytes = await readFileBounded(file(saved.hash), { maxBytes: 60_000_000 });
      if (digest(id, saved.version, bytes) === saved.hash) {
        const index = JSON.parse(bytes.toString("utf8"));
        if (index && typeof index === "object") {
          damaged.delete(saved);
          return index;
        }
      }
    } catch (error) {
      if (!["ENOENT", "PDF_LIBRARY_TOO_LARGE"].includes(error.code) && !(error instanceof SyntaxError)) throw error;
    }
    damaged.add(saved);
    return null;
  }

  async function commit(previous, next, writeCatalog, signal) {
    const indexes = { ...next.indexes };
    const prior = new Set(Object.values(previous.indexes).map(item => item?.hash).filter(validHash));
    const created = new Set();
    // 이전과 교체 중에는 먼저 새 파일을 만든다. 목록이 가리키기 전까지 원래 파일은 그대로 둔다.
    try {
      for (const [id, saved] of Object.entries(indexes)) {
        // 새 색인은 크기 검사 때 만든 문자열을 사용하고, 옛 목록의 본문은 이전 때 한 번만 직렬화한다.
        if (!saved?.index && !saved?.serialized) continue;
        const text = saved.serialized ?? JSON.stringify(saved.index);
        const hash = digest(id, saved.version, text);
        await writeAtomic(file(hash), text, signal);
        if (!prior.has(hash)) created.add(hash);
        indexes[id] = { version: saved.version, hash };
      }
      await writeCatalog(storagePath, { ...next, indexes }, signal);
    } catch (error) {
      await discard(created);
      throw error;
    }
    for (const saved of Object.values(indexes)) prior.delete(saved?.hash);
    return { catalog: { ...next, indexes }, obsolete: prior };
  }

  // 이 저장에서 참조가 끝난 앱 생성 캐시만 정리한다. 원본 폴더는 접근하지 않는다.
  async function discard(hashes) {
    for (const hash of hashes) await fs.promises.unlink(file(hash)).catch(() => {});
  }

  return { read, commit, discard, damaged: saved => damaged.has(saved) };
}

module.exports = { createIndexStore };
