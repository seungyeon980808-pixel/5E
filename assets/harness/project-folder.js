// 시험지에는 파일 정보만, 본문 색인은 이 기기의 시험지별 저장소에 둔다.
import {readFolder, searchFolder, ocrImages} from './folder.js';

const kinds = {textbook:'textbook', past:'past', worksheet:'document', document:'document'};
export const hitEvidence = hits => hits.map(h => [h.ref, {
  kind: kinds[h.kind] || 'document',
  title: (h.kind === 'worksheet' ? '학습지 · ' : '') + h.title,
  quote: h.quote, page: h.page, ref: h.ref,
}]);

function fileInfo(file) {
  const rel = file.webkitRelativePath;
  const kind = /교과서/.test(rel) ? 'textbook' : /학습지/.test(rel) ? 'worksheet' : /기출/.test(rel) ? 'past' : 'document';
  return {id:crypto.randomUUID(), rel, kind, bytes:file.size, readAt:null};
}

export function createProjectFolder(work, projects, note) {
  const key = 'folder:' + work.projectId;
  let index, revision = 0;
  async function getIndex() {
    if (index !== undefined) return index;
    const initial = revision;
    const stored = await projects.get(key).catch(() => null);
    if (initial === revision) index = stored;
    return index;
  }

  // 교사 말로 먼저 찾고, 자리가 남으면 문항 글로 보탠다.
  async function folderHits(query, k = 3, extra = '') {
    const source = await getIndex();
    if (!source) return [];
    let hits = searchFolder(source, query, {k});
    if (extra && hits.length < k) {
      const more = searchFolder(source, extra, {k})
        .filter(h => !hits.some(x => x.rel === h.rel && x.title === h.title));
      hits = [...hits, ...more].slice(0, k).map((h, i) => ({
        ...h, ref:'fd-' + (i + 1) + '-' + h.ref.split('-').pop(),
      }));
    }
    if (hits.length) note('folder-hits', {n:hits.length, top:hits[0].title});
    return hits;
  }

  function register(files) {
    const root = files[0].webkitRelativePath.split('/')[0];
    const ticket = ++revision;
    const current = () => ticket === revision && projects.owns(work);
    index = null;
    const entries = files.filter(f => /\.(pdf|hwpx?|pptx?|docx?|png|jpe?g|txt)$/i.test(f.name)).slice(0, 300).map(fileInfo);
    work.sources = {...work.sources, folder:{path:root, label:root}, files:entries};

    // 읽거나 쓰는 중에도 폴더를 바꿀 수 있어 저장 전후에 등록 순서를 확인한다.
    async function publish(next) {
      if (!current()) return false;
      await projects.set(key, next);
      if (!current()) return false;
      index = next;
      return true;
    }
    async function read(onProgress) {
      const next = await readFolder(files, {onProgress});
      if (!await publish(next) || !current()) return;
      for (const file of entries) {
        const hit = next.find(item => item.rel === file.rel);
        if (!hit) continue;
        file.readAt = new Date().toISOString();
        file.pages = hit.pages.length;
      }
      return {
        pages: next.reduce((n, f) => n + f.pages.filter(Boolean).length, 0),
        bad: next.filter(f => f.error).length,
        imgs: files.filter(f => /\.(png|jpe?g|webp|gif|heic)$/i.test(f.name)).length,
      };
    }
    const pics = files.filter(f => /\.(png|jpe?g|webp)$/i.test(f.name));
    async function readImages(onProgress) {
      const got = await ocrImages(pics, {onProgress});
      if (!current()) return;
      const next = [...(index || []).filter(f => !f.ocr), ...got];
      if (!await publish(next) || !current()) return;
      return got.filter(g => g.pages[0]?.length > 40).length;
    }
    return {root, current, read, pics, readImages};
  }
  return {register, folderHits, clear(){revision++;index=null;}};
}
