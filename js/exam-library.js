import {referenceSections} from "./library/exam-filters.js?v=1.7.0-four-session-integration";
import { insertImageFromSrc } from "./image-paste.js?v=1.7.0-four-session-integration";
import { openGraphModal } from './graph/graph-modal.js?v=1.7.0-four-session-integration';

import { createPdfLibraryUi } from "./pdf-library/pdf-library-ui.js?v=1.7.0-four-session-integration";
import { createPdfRuntimeLoader } from "./pdf-library/runtime-loader.js?v=1.7.0-four-session-integration";
import { defaultRecentThreePack } from "./pdf-library/default-pack-config.js?v=1.7.0-four-session-integration";
import { loadBundledDesktopPack } from "./pdf-library/desktop-pack.js?v=1.7.0-four-session-integration";
import { registerPdfReferencePicker } from "./pdf-library/reference-picker.js?v=1.7.0-four-session-integration";
import { mergePreferredCatalogs } from "./pdf-library/catalog-merge.js?v=1.7.0-four-session-integration";
import { createUnifiedLibraryProviderAsync, setLibraryExamTags } from "./library/provider.js?v=1.7.0-four-session-integration";
import { createUnifiedLibraryUi, unifiedLibrarySourceMetadata, unifiedLibraryTransfer } from "./unified-library-ui.js?v=1.7.0-four-session-integration";
import { insertPartsAsset, loadPartsManifest, materializePartsAsset } from "./parts-library.js?v=1.7.0-four-session-integration";
import { setConnectionNames } from "./library/connection-names.js?v=1.7.0-four-session-integration";
const MAX_RENDER = 60; // 그리드에 한 번에 그리는 카드 수 (초과분은 안내문으로 표시)

export function unifiedImageInsertionOptions(result, asset) {
  return {
    preserveBytes: true,
    centerArtboard: true,
    sourceMetadata: unifiedLibrarySourceMetadata(result, asset),
  };
}

export function createUnifiedLibraryConsumerRegistry(beginSelection) {
  let consumer = null;
  return Object.freeze({
    register(nextConsumer) {
      if (!nextConsumer || typeof nextConsumer.onAdd !== "function") throw new TypeError("A unified library onAdd consumer is required.");
      if (consumer) throw new Error("A unified library consumer is already registered.");
      consumer = nextConsumer;
      return () => { if (consumer === nextConsumer) consumer = null; };
    },
    begin(trigger) {
      if (!consumer) throw new Error("No unified library consumer is registered.");
      return beginSelection(consumer, trigger);
    },
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("파일을 읽지 못했습니다."));
    reader.onload = () => resolve(String(reader.result || ""));
    reader.readAsDataURL(blob);
  });
}

async function urlToDataUrl(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return blobToDataUrl(await response.blob());
}


export function initExamLibrary(state, { openAi, openIndependentReferences } = {}) {
  const openButton = document.getElementById("exam-library-open");
  if (!openButton) return;

  const pdfPanel = document.createElement("section");
  let pdfSearchWorker = null;
  let pdfSearchRequestId = 0;
  let pdfSearchWorkerKey = "";
  const pdfPrebuiltSent = new Set();
  const pdfPrebuiltIds = new WeakMap();
  let pdfPrebuiltSerial = 0;
  const pdfSearchRequests = new Map();
  let pdfSearchKey = "";
  const workerSearch = (message) => new Promise((resolve, reject) => {
    const requestId = ++pdfSearchRequestId;
    pdfSearchRequests.set(requestId, { resolve, reject });
    pdfSearchWorker.postMessage({ id: requestId, ...message });
  });
  const ensurePdfSearchWorker = () => {
    if (pdfSearchWorker) return pdfSearchWorker;
    // 설치형(file://)은 모듈 일꾼을 띄울 수 없어(주소가 없는 문서) 「PDF 검색 작업이 중단되었습니다」가 났다(11-04) —
    // 같은 검색 코드를 화면 쪽에서 직접 돌리는 대역을 쓴다(일꾼과 같은 메시지 약속).
    if (location.protocol === "file:") {
      const listeners = [];
      const controllerReady = import("./pdf-library/search-worker.js?v=1.7.0-four-session-integration").then(m => m.createSearchWorkerController());
      pdfSearchWorker = {
        addEventListener: (type, fn) => { if (type === "message") listeners.push(fn); },
        postMessage: (data) => { void controllerReady.then(controller => {
          let reply;
          try { reply = { id: data.id, ok: true, result: controller.handle(data) }; }
          catch (error) { reply = { id: data.id, ok: false, error: { code: "PDF_SEARCH_ERROR", message: error instanceof Error ? error.message : String(error) } }; }
          setTimeout(() => listeners.forEach(fn => fn({ data: reply })), 0);
        }); },
      };
      // 11-08: 대역도 답을 받는 쪽(아래 message 처리)을 붙여야 한다 — 빠져 있어서 설치판에서는 검색어를 넣으면 결과가 영영 안 왔다.
    } else {
      pdfSearchWorker = new Worker(new URL("./pdf-library/search-worker.js?v=1.7.0-four-session-integration", import.meta.url), { type: "module" });
    }
    pdfSearchWorker.addEventListener("message", (event) => {
      const request = pdfSearchRequests.get(event.data?.id);
      if (!request) return;
      pdfSearchRequests.delete(event.data.id);
      if (event.data.ok) request.resolve(event.data.result);
      else request.reject(new Error(event.data.error?.message || "PDF 검색 작업이 실패했습니다."));
    });
    pdfSearchWorker.addEventListener("error", (event) => {
      for (const request of pdfSearchRequests.values()) request.reject(event.error || new Error("PDF 검색 작업이 중단되었습니다."));
      pdfSearchRequests.clear();
    });
    return pdfSearchWorker;
  };
  let unifiedUi = null;
  const pdfUi = createPdfLibraryUi({
    state,
    host: pdfPanel,
    // 12-07(1.7.3): 설치판(내 자료·드라이브 연결)은 쪽 그리기를 PDFium으로 — 카드·쪽 그림이 pdf.js로 쪽마다 1~2초 걸렸다.
    loadRuntime: createPdfRuntimeLoader({ runtimeOptions: () => ({ pdfiumRender: typeof Worker === "function" && typeof OffscreenCanvas === "function" }) }),
    searchDocuments: async (documents, query, { filters = {}, prebuiltIndexes = [], limit = MAX_RENDER } = {}) => {
      const prebuiltDocumentIds = new Set(prebuiltIndexes.flatMap((source) => source.documents.map((document) => document.id)));
      // 12-07: 드라이브에서 아직 내려받는 중인 PDF는 쪽 수가 없다(null). 그대로 보내면 검색 일꾼이 묶음 전체를 거절해
      // 「라이브러리 폴더를 불러오지 못했습니다 · document.pageCount is invalid」로 라이브러리가 통째로 막혔다.
      // 쪽 수가 생기기 전 문서는 이번 검색에서만 빼고, 색인이 끝나 쪽 수가 생기면 열쇠가 바뀌어 다음 검색에 들어간다.
      const dynamicDocuments = documents.filter((document) => !prebuiltDocumentIds.has(document.id) && Number.isInteger(document.pageCount) && document.pageCount >= 1);
      const key = [
        ...dynamicDocuments.map((document) => `${document.id}:${document.status}:${document.pageCount}`),
        ...prebuiltIndexes.map((source) => `prebuilt:${source.documents.map((document) => `${document.id}:${document.pageCount}`).join(",")}:${source.index.entries.length}`),
      ].join("|");
      if (key !== pdfSearchKey) {
        pdfSearchKey = key;
        const worker = ensurePdfSearchWorker();
        if (pdfSearchWorkerKey !== key) {
          // 11-08: 미리 만든 색인(33MB)은 일꾼에 한 번만 보내고, 그 뒤 교체 때는 열쇠만 보낸다(매번 통째 복사하느라 화면이 멈췄다).
          // 열쇠는 색인 객체마다 하나(내용이 바뀌면 새 객체이므로 새 열쇠) — 글자 수·쪽 수만으로는 내용이 바뀐 것을 놓친다.
          const keyed = prebuiltIndexes.map((source) => {
            if (!pdfPrebuiltIds.has(source.index)) pdfPrebuiltIds.set(source.index, `prebuilt:${++pdfPrebuiltSerial}`);
            return { source, key: `${pdfPrebuiltIds.get(source.index)}:${source.documents.map((document) => `${document.id}:${document.pageCount}`).join(",")}` };
          });
          const message = (full) => ({ type: "replace", documents: dynamicDocuments,
            prebuilt: keyed.map(({ source, key: sourceKey }) => (!full && pdfPrebuiltSent.has(sourceKey) ? { key: sourceKey } : { key: sourceKey, documents: source.documents, index: source.index })) });
          try { await workerSearch(message(false)); }
          catch (error) {
            if (!/PREBUILT_MISSING/.test(error?.message || "")) throw error;
            pdfPrebuiltSent.clear();
            await workerSearch(message(true));
          }
          // 11-12: 보낸 열쇠를 지우지 않는다 — 일꾼이 최근 색인 몇 개를 들고 있으므로, 번갈아 검색할 때 열쇠만 보낸다.
          keyed.forEach(({ key: sourceKey }) => pdfPrebuiltSent.add(sourceKey));
          pdfSearchWorkerKey = key;
        }
      }
      return workerSearch({ type: "search", options: { query, filters, limit } });
    },
    invalidateSearch: () => {
      pdfSearchKey = "";
      pdfSearchWorkerKey = "";
    },
    insertImage: insertImageFromSrc,
    openIndependentReferences,
    loadDesktopAdapter: async (runtime) => {
      const { createDesktopPdfLibraryAdapter, hasDesktopPdfLibrary } = await import("./pdf-library/desktop-adapter.js?v=1.7.0-four-session-integration");
      return hasDesktopPdfLibrary() ? createDesktopPdfLibraryAdapter({ runtime }) : null;
    },
    onCatalogChange: () => void unifiedUi?.refresh(),
  });
  // 11-04: 설치형도 웹과 같은 자료(구글 드라이브 「5E 공유 자료」 + 미리 변환한 기출)를 기본으로 쓴다. 9월 설치형 전용 묶음(제공 자료·옛 이미지)은 쓰지 않고,
  // 설치형 기능(fiveEDesktop.pdfLibrary)은 「내 컴퓨터 폴더 연결」에만 쓴다.
  const isDesktopLibrary = false;
  let packManagement = null;
  let packManagementLoading = null;
  let installedPackDocuments = [];
  let installedPackSearchIndex = { schemaVersion: "pdf-search-index-v1", entries: [] };
  let defaultPack = null;
  let drivePack = null;
  let hakpyeongPack = null, hakpyeongRevision = 0, hakpyeongAll = false;
  let hakpyeongTask = Promise.resolve(), syncProvidedCatalog;
  const hakpyeongSubjects = new Set();
  const references = new Map();
  const referenceNames = { older:"기사 과년도", extra:"과학 자격", civil:"공무원·물리대회", cert:"기사", academic:"국영수 임용·5급", advanced:"전문 시험", kice:"국영수·사회", imyong:"임용", answers:"정답·대본", science:"과학 정답·해설" };
  let referenceTask, referenceTaskKeys = new Set();
  function additionalPack() {
    const packs = [...references.values(), hakpyeongPack].filter(Boolean);
    if (!packs.length) return null;
    const owners = new Map(packs.flatMap(pack => pack.documents.map(doc => [doc.id, pack])));
    return {
      documents: packs.flatMap(pack => pack.documents),
      searchIndex: { schemaVersion: "pdf-search-index-v1", entries: packs.flatMap(pack => pack.searchIndex.entries) },
      openDocument: (runtime, doc) => owners.get(doc.id).openDocument(runtime, doc),
      downloadDocument: doc => owners.get(doc.id).downloadDocument(doc),
    };
  }
  async function prepareReferences(filters = {}) {
    const requested = referenceSections(filters.exams);
    const wanted = Object.keys(referenceNames).filter(key=> !requested || requested.has(key));
    if (wanted.every(key=>references.has(key))) return false;
    if (referenceTask) {
      const changed = await referenceTask;
      if (wanted.every(key=>references.has(key) || referenceTaskKeys.has(key))) return changed;
      return (await prepareReferences(filters)) || changed;
    }
    referenceTaskKeys = new Set(wanted);
    referenceTask = (async () => {
      const [{loadReferencePack}] = await Promise.all([import("./pdf-library/reference-pack.js?v=1.7.0-four-session-integration"), mountPackManagement()]);
      const missing = wanted.filter(key => !references.has(key));
      const results = await Promise.allSettled(missing.map(loadReferencePack));
      const failures = [];
      results.forEach((result, i) => {
        if (result.status === "fulfilled") references.set(missing[i], result.value);
        else { failures.push(referenceNames[missing[i]]); console.warn(result.reason); }
      });
      if (failures.length) pdfUi.setSourceStatus(failures.join("·") + " 색인 연결 실패. 다시 검색하면 재시도합니다.", true);
      if (failures.length === missing.length) return false;
      await unifiedUi.applyCatalogUpdate(syncProvidedCatalog);
      return true;
    })().finally(() => { referenceTask = null; });
    return referenceTask;
  }
  let drivePackDocumentIds = new Set();
  const mountPackManagement = () => {
    if (packManagementLoading) return packManagementLoading;
    packManagementLoading = buildPackManagement().catch(error => { packManagementLoading = null; throw error; });
    return packManagementLoading;
  };
  const buildPackManagement = async () => {
    const [
      { createIndexedDbPackAdapter, createPackStore },
      { mountPackManagement: mount },
      { loadRemotePack },
      { loadCatalogFirst },
      { PROVIDED_CATALOG_BOOTSTRAP },
      { configuredGoogleDriveGatewayUrl, createGoogleDriveConnection, PROVIDED_DRIVE_FOLDER_URL, driveFolderPack, parseGoogleDriveFolderUrl, googleDrivePackBaseUrl },
      { createStaticMirrorFetcher },
    ] = await Promise.all([
      import("./pdf-library/pack-store.js?v=1.7.0-four-session-integration"),
      import("./pdf-library/pack-management.js?v=1.7.0-four-session-integration"),
      import("./pdf-library/remote-pack.js?v=1.7.0-four-session-integration"),
      import("./pdf-library/catalog-startup.js?v=1.7.0-four-session-integration"),
      import("./pdf-library/catalog-bootstrap.js?v=1.7.0-four-session-integration"),
      import("./pdf-library/google-drive.js?v=1.7.0-four-session-integration"),
      import("./pdf-library/static-mirror.js?v=1.7.0-four-session-integration"),
    ]);
    const store = createPackStore({ adapter: createIndexedDbPackAdapter() });
    const configured = defaultRecentThreePack();
    const gatewayBaseUrl = await configuredGoogleDriveGatewayUrl();
    // 11-05: 「5E 제공」 공유 폴더(웹 기본 제공·설치본에서 직접 연결 모두)는 빠른 주소에서 먼저 받는다(static-mirror.js).
    let providedRoot = "";
    try { providedRoot = gatewayBaseUrl ? googleDrivePackBaseUrl(gatewayBaseUrl, PROVIDED_DRIVE_FOLDER_URL) : ""; } catch {}
    const fetcher = createStaticMirrorFetcher(providedRoot);
    const driveConnection = createGoogleDriveConnection({ gatewayBaseUrl, fetcher });
    let startup = null;
    const providedConnection = createGoogleDriveConnection({ gatewayBaseUrl, storage: null, fetcher,
      loadPack: isDesktopLibrary ? loadRemotePack : async options => {
        startup = await loadCatalogFirst({ ...options, bootstrap: PROVIDED_CATALOG_BOOTSTRAP });
        return startup.pack;
      },
    });
    const isProvidedFolder = (url) => Boolean(url) && parseGoogleDriveFolderUrl(url).folderId === parseGoogleDriveFolderUrl(PROVIDED_DRIVE_FOLDER_URL).folderId;
    const syncPackCatalog = (notify = true) => {
      const currentDefault = defaultPack, currentDrive = drivePack, currentHakpyeong = additionalPack();
      const hakpyeongIds = new Set(currentHakpyeong?.documents.map(document => document.id) || []);
      const currentDriveIds = new Set(drivePackDocumentIds);
      const preferredRemote = mergePreferredCatalogs(defaultPack, drivePack);
      const baseMerged = mergePreferredCatalogs(
        preferredRemote,
        isDesktopLibrary ? { documents: installedPackDocuments, searchIndex: installedPackSearchIndex } : null,
      );
      const merged = currentHakpyeong ? mergePreferredCatalogs(baseMerged, currentHakpyeong) : baseMerged;
      return pdfUi.syncPackCatalog({
        previewFromDownload: true,
        notify,
        documents: merged.documents,
        searchIndex: merged.searchIndex,
        openDocument: (runtime, document) => hakpyeongIds.has(document.id)
          ? currentHakpyeong.openDocument(runtime, document)
          : baseMerged.installedDocumentIds.has(document.id)
          ? store.openDocument(runtime, document)
          : currentDriveIds.has(document.id)
            ? currentDrive.openDocument(runtime, document)
            : currentDefault.openDocument(runtime, document),
        downloadDocument: (document) => hakpyeongIds.has(document.id)
          ? currentHakpyeong.downloadDocument(document)
          : currentDriveIds.has(document.id)
          ? currentDrive.downloadDocument(document)
          : currentDefault?.downloadDocument?.(document),
        canDownloadDocument: (document) => hakpyeongIds.has(document.id) || (!baseMerged.installedDocumentIds.has(document.id)
          && (currentDriveIds.has(document.id) || typeof currentDefault?.downloadDocument === "function")),
      });
    };
    syncProvidedCatalog = () => syncPackCatalog(false);
    packManagement = mount({
      host: pdfUi.getPackHost(),
      driveHost: pdfUi.getDriveHost(),
      onProvidedStatus: (message, error) => unifiedUi?.setProvidedStatus(message, error),
      store,
      googleDrive: {
        provided: !isDesktopLibrary,
        gatewayConfigured: driveConnection.gatewayConfigured,
        savedFolderUrl: () => {
          const saved = driveConnection.savedFolderUrl();
          return !isDesktopLibrary && isProvidedFolder(saved) ? "" : saved;
        },
        async connect(folderUrl) {
          if (!isDesktopLibrary && isProvidedFolder(folderUrl)) throw new Error("이 폴더는 기본 제공 자료로 이미 연결되어 있습니다.");
          const connection = await driveConnection.connect(folderUrl);
          drivePack = driveFolderPack(connection.pack, folderUrl);
          drivePackDocumentIds = new Set(drivePack.documents.map((document) => document.id));
          await syncPackCatalog();
          pdfUi.setSourceStatus(`${drivePack.title}에서 ${drivePack.documentCount}개 PDF와 사전 색인을 읽었습니다.`);
          return connection;
        },
        async disconnect() {
          driveConnection.disconnect();
          drivePack = null;
          drivePackDocumentIds = new Set();
          await syncPackCatalog();
          pdfUi.setSourceStatus("Google Drive 폴더 연결을 해제했습니다.");
        },
      },
      onUpdateCandidate: isDesktopLibrary && configured.baseUrl ? async () => {
        const latest = await loadRemotePack({ baseUrl: defaultRecentThreePack().baseUrl });
        defaultPack = latest;
        packManagement.setCandidate(latest);
        await syncPackCatalog();
      } : null,
      onChange: (snapshot) => {
        if (snapshot.status !== "ready") return;
        void store.enabledCatalog().then((catalog) => {
          installedPackDocuments = [...catalog.documents];
          installedPackSearchIndex = catalog.searchIndex;
          return syncPackCatalog();
        });
      },
    });
    let providedLoading = null;
    let providedEpoch = 0;
    const connectProvided = () => {
      if (providedLoading) return providedLoading;
      const epoch = ++providedEpoch;
      unifiedUi?.setSearchReadiness("loading");
      packManagement.setProvidedStatus("제공 자료 목록을 준비하는 중…");
      providedLoading = (async () => {
        try {
          const connection = await providedConnection.connect(PROVIDED_DRIVE_FOLDER_URL);
          if (epoch !== providedEpoch) return;
          defaultPack = driveFolderPack(connection.pack, PROVIDED_DRIVE_FOLDER_URL);
          unifiedUi?.setSearchReadiness("loading");
          await syncPackCatalog();
          packManagement.setProvidedStatus(`${defaultPack.documentCount}개 PDF · 본문 검색 준비 중…`);
          pdfUi.setSourceStatus(`제공 자료 ${defaultPack.documentCount}개 PDF 연결됨`);
          const installIndex = async pack => {
            const {loadReconciledIndex} = await import("./pdf-library/reference-pack.js?v=1.7.0-four-session-integration");
            const index = await loadReconciledIndex(pack);
            if (epoch !== providedEpoch) return;
            defaultPack = Object.freeze({ ...defaultPack, searchIndex: index });
            pdfUi.syncPackSearchIndex(mergePreferredCatalogs(mergePreferredCatalogs(defaultPack, drivePack), additionalPack()).searchIndex, { notify: false });
            unifiedUi?.setSearchReadiness("ready");
            packManagement.setProvidedStatus(`${defaultPack.documentCount}개 PDF · 본문 검색 가능`);
          };
          if (isDesktopLibrary) { unifiedUi?.setSearchReadiness("ready"); return; }
          // Refresh metadata before choosing an index; stale cached catalogs remain usable if offline.
          let latest;
          try { latest = await startup.refresh(); }
          catch { packManagement.setProvidedStatus(`${defaultPack.documentCount}개 PDF · 저장된 목록 사용 중`); }
          if (epoch !== providedEpoch) return;
          if (latest && (latest.catalogChecksum !== connection.pack.catalogChecksum || latest.version !== connection.pack.version || latest.title !== connection.pack.title || JSON.stringify(latest.documents.map(d => [d.id, d.source.sha256])) !== JSON.stringify(connection.pack.documents.map(d => [d.id, d.source.sha256])))) {
            await unifiedUi.applyCatalogUpdate(async () => {
              if (epoch !== providedEpoch) return;
              defaultPack = driveFolderPack(latest, PROVIDED_DRIVE_FOLDER_URL);
              await syncPackCatalog();
            });
          }
          await installIndex(latest || connection.pack);
        } catch (error) {
          const message = `제공 자료 연결 실패: ${error instanceof Error ? error.message : error}`;
          unifiedUi?.setSearchReadiness("error");
          packManagement.setProvidedStatus(message, true);
          pdfUi.setSourceStatus(message, true);
        }
      })().finally(() => { providedLoading = null; });
      return providedLoading;
    };
    packManagement.setProvidedRetry(connectProvided);
    unifiedUi?.setProvidedRetry(connectProvided);
    if (isDesktopLibrary) {
      const bundled = await loadBundledDesktopPack();
      if (bundled) {
        defaultPack = bundled;
        packManagement.setCandidate(bundled);
        await syncPackCatalog();
      }
      if (!bundled && configured.baseUrl) {
        void loadRemotePack({ baseUrl: configured.baseUrl }).then((pack) => {
          defaultPack = pack;
          packManagement.setCandidate(pack);
          return syncPackCatalog();
        }).catch((error) => {
          pdfUi.setSourceStatus(`기본 PDF 자료팩을 불러오지 못했습니다. 자료팩 폴더를 설치하거나 PDF를 직접 가져오세요. (${error instanceof Error ? error.message : error})`, true);
        });
      } else if (!bundled) {
        pdfUi.setSourceStatus(configured.message, true);
      }
    } else {
      void connectProvided();
    }
    return packManagement;
  };

  let partsManifest = null;
  let importedImages = [];
  let unifiedProviderCache = null;
  let unifiedProviderCacheKey = "";
  // 11-05: 문항 단원·태그·모양 색인(exam 기출 검색과 같은 수준). 한 번만 읽고, 못 읽어도 검색은 본문으로 그대로 된다.
  let examTagsLoading = null;
  const loadExamTags = () => examTagsLoading ||= fetch(new URL("../assets/exampool/convert/data/library-tags.json", import.meta.url))
    .then((response) => response.ok ? response.json() : null).then(setLibraryExamTags).catch(() => {});
  async function ensureUnifiedManifests() {
    await Promise.all([isDesktopLibrary && !partsManifest ? loadPartsManifest().then((manifest) => { partsManifest = manifest; }) : null, loadExamTags()]);
  }

  async function materializeImportedImage({ result, item }) {
    if (item?.bytes instanceof Uint8Array) {
      const type = item.mimeType || "image/png";
      return { bytes: item.bytes.slice(), dataUrl: await blobToDataUrl(new Blob([item.bytes], { type })), result };
    }
    if (item?.imageId && globalThis.fiveEDesktop?.pdfLibrary?.readImage) {
      const opened = await globalThis.fiveEDesktop.pdfLibrary.readImage(item.imageId);
      const bytes = opened.data instanceof Uint8Array ? opened.data : Uint8Array.from(opened.data || []);
      return { bytes, dataUrl: await blobToDataUrl(new Blob([bytes], { type: opened.mimeType || item.mimeType || "image/png" })), result };
    }
    return { dataUrl: await urlToDataUrl(result.preview.url), result };
  }

  // 전체 과목 탐색과 시작 화면 예열을 구분한다. 예열 때문에 8과목을 모두 내려받지 않는다.
  async function preloadHakpyeong(filters) {
    const { DEFAULT_HAKPYEONG_SUBJECTS } = await import("./pdf-library/hakpyeong-pack.js?v=1.7.0-four-session-integration");
    const subjects = filters.subjects?.length ? filters.subjects : DEFAULT_HAKPYEONG_SUBJECTS;
    return prepareHakpyeong({query: "", filters: {...filters, subjects, exam: "hak"}, questionSearch: true});
  }

  async function prepareHakpyeong({query, filters, questionSearch, providedEnabled = true}) {
    // 11-05: 「5E 제공」 묶음을 껐거나 시험을 「수능·모평」으로 거르면 학평 자료는 불러오지 않는다.
    if (!providedEnabled || (filters.exams?.length && !filters.exams.includes("hak")) || filters.exam === "kice" || filters.exam === "imyong") return false;
    if (["06", "09", "11"].includes(filters.administration)) return false;
    if (!filters.subject && Array.isArray(filters.subjects) && filters.subjects.length === 1) filters = { ...filters, subject: filters.subjects[0] };
    const explicit = /학평|학력평가|(?:^|\D)(?:3|4|5|7|10)월|[pbce][12]_?\d{2,4}_?(?:03|04|05|07|10)/i.test(query)
      || ["03", "04", "05", "07", "10"].includes(filters.administration) || filters.exam === "hak" || filters.exams?.includes("hak");
    if (!explicit && (!questionSearch || /6평|9평|수능/.test(query))) return false;

    const before = hakpyeongRevision;
    await mountPackManagement();
    const work = hakpyeongTask.then(async () => {
      // 11-09: 고른 과목이 여럿이어도(기본 물리Ⅰ·Ⅱ) 그 과목만 읽는다 — 전에는 둘 이상이면 8과목을 다 읽었다.
      const selected = filters.subject ? [filters.subject] : filters.subjects ?? [];
      const wanted = selected.filter(code => /^[pbce][12]$/.test(code));
      if (selected.length && !wanted.length) return;
      if (hakpyeongAll || (wanted.length && wanted.every(subject => hakpyeongSubjects.has(subject)))) return;
      const subjects = wanted.length ? [...new Set([...hakpyeongSubjects, ...wanted])].sort() : [];
      const {loadHakpyeongPack} = await import("./pdf-library/hakpyeong-pack.js?v=1.7.0-four-session-integration");
      hakpyeongPack = await loadHakpyeongPack(subjects);
      if (!subjects.length) hakpyeongAll = true;
      subjects.forEach(subject => hakpyeongSubjects.add(subject));
      hakpyeongRevision++;
      await unifiedUi.applyCatalogUpdate(syncProvidedCatalog);
    });
    // 호출자는 오류를 받고, 다음 검색은 이전 실패에 막히지 않는다.
    hakpyeongTask = work.catch(() => {});
    await work;
    return hakpyeongRevision !== before;
  }

  async function getUnifiedProvider() {
    await ensureUnifiedManifests();
    const catalog = pdfUi.getCatalog();
    const resolvedPdfResults = pdfUi.getResolvedResults();
    const cacheKey = JSON.stringify([
      catalog.revision,
      importedImages.map((item) => [item.id, item.version ?? item.bytes?.byteLength ?? null]),
      resolvedPdfResults.map((item) => item.id),
    ]);
    if (unifiedProviderCache && unifiedProviderCacheKey === cacheKey) return unifiedProviderCache;
    unifiedProviderCacheKey = cacheKey;
    const pending = createUnifiedLibraryProviderAsync({
      partsManifest: isDesktopLibrary ? partsManifest : null,
      pdfDocuments: catalog.documents,
      pdfSearchIndex: catalog.searchIndex,
      revision: catalog.revision,
      resolvedPdfResults,
      importedImages,
      searchPdf: (options) => pdfUi.searchPdf(options),
      cropForResult: (result) => pdfUi.cropForResult(result),
      materializers: {
        pdf: (input) => pdfUi.materializePdf(input),
        part: ({ item, options }) => materializePartsAsset(item, options),
        importedImage: materializeImportedImage,
      },
    });
    unifiedProviderCache = pending;
    try {
      const provider = await pending;
      return pending === unifiedProviderCache ? provider : getUnifiedProvider();
    } catch (error) {
      if (pending === unifiedProviderCache) {unifiedProviderCache=null;unifiedProviderCacheKey='';}
      throw error;
    }
  }

  async function insertUnifiedResult(result, asset, options, context = {}) {
    if (result.provenance.provider === "parts") {
      insertPartsAsset(state, {
        item: { id: result.provenance.itemId, defaultLevel: result.metadata?.defaultLevel },
        asset,
        widthMm: options.targetMm,
        lineLevel: options.mode === "original" ? "RAW" : options.level,
        lineFill: options.fill,
      });
      return;
    }
    const dataUrl = asset.dataUrl || asset.dataUri || asset.url;
    if (!dataUrl) throw new Error("삽입할 이미지 데이터를 만들지 못했습니다.");
    await insertImageFromSrc(state, dataUrl, { ...unifiedImageInsertionOptions(result, asset), isCurrent: context.isCurrent });
  }

  unifiedUi = createUnifiedLibraryUi({
    getProvider: getUnifiedProvider,
    prepareSearch: async options => {
      const updates = await Promise.all([prepareHakpyeong(options), options.providedEnabled !== false && prepareReferences(options.filters)]);
      return updates.some(Boolean);
    },
    initialSearchReadiness: isDesktopLibrary ? "ready" : "loading",
    insertMaterialized: insertUnifiedResult,
    // 「보내기」: 한글 시험지로 = 작업대에 넣은 뒤 기존 「한글로 보내기」(영역 확인 → 한글에서 놓을 자리 고르기),
    // ExamPool로 = 문항 창을 열고 왼쪽 라이브러리 칸 「가져온 자료」에 넣는다(「5E 라이브러리에서 고르기」가 돌려받는 길과 같음).
    sendTo: async (target, result, asset, options, context = {}) => {
      if (target === "hwp") {
        await insertUnifiedResult(result, asset, options, context);
        return () => window.dispatchEvent(new CustomEvent("5e:exam-send-canvas"));
      }
      const transfer = unifiedLibraryTransfer(result, asset);
      if (!/^data:image\/(png|jpeg|webp);base64,/.test(transfer.dataUrl || "")) throw new Error("보낼 그림 데이터를 만들지 못했습니다.");
      const item = { data: transfer.dataUrl, name: String(result.title || "라이브러리 자료").slice(0, 200), source: transfer.source ? { documentTitle: transfer.source.documentTitle || "", title: transfer.source.title || "", pageNumber: Number.isInteger(transfer.source.pageNumber) ? transfer.source.pageNumber : null } : null };
      // 받는 쪽(exampool-sheet-workspace.js)이 accepted를 켜고, 라이브러리 창이 닫힌 뒤 문항 창을 연다. 없으면 이 창에 오류로 남긴다.
      const request = { items: [item], accepted: false };
      window.dispatchEvent(new CustomEvent("5e:exampool-receive", { detail: request }));
      if (!request.accepted) throw new Error("5E_exam을 열 수 없습니다.");
    },
    openAi,
    openIndependentReferences,
    openGraph:reference=>openGraphModal(null,'coord',{traceReference:reference}),
    pdfUi,
    onImportedImages: async (files) => {
      const records = [];
      for (const file of files) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        records.push({ id: `browser-image:${crypto.randomUUID()}`, fileName: file.name, name: file.name, mimeType: file.type, bytes, sourceId: "browser-imports", sourceLabel: "가져온 이미지" });
      }
      importedImages = [...importedImages, ...records];
    },
    onDesktopSnapshot: (snapshot) => {
      setConnectionNames(snapshot?.connections || []);
      const browserImports = importedImages.filter((item) => !item.imageId);
      const desktopImages = (snapshot?.images || []).map((item) => ({
        ...item,
        id: item.imageId,
        fileName: item.name,
        sourceId: item.connectionId || "desktop",
        sourceLabel: "그림",
      }));
      importedImages = [...browserImports, ...desktopImages];
    },
  });
  const unifiedConsumerRegistry = createUnifiedLibraryConsumerRegistry((consumer, trigger) =>
    unifiedUi.beginReferenceSelection({ ...consumer, onComplete: consumer.onComplete ?? unifiedUi.close }, trigger || openButton));

  /* ----- open/close ----- */
  const openLibrary = async (trigger) => {
    const opening = unifiedUi.open(trigger || openButton);
    void mountPackManagement().catch((error) => pdfUi.setSourceStatus(`자료팩 관리 열기 실패: ${error instanceof Error ? error.message : error}`, true));
    await opening;
    // 11-08: 학평 자료는 첫 검색 때 불러오느라 검색이 4~7초 걸렸다 — 라이브러리를 연 뒤 한가할 때 미리 불러 둔다.
    // 다 불러오면 목록을 한 번 새로 고쳐(지금 보던 자리 유지) 검색 준비(문항 색인·PDF 본문 색인)를 미리 끝낸다.
    // 1.7.1: 과목 없이 부르면 학평 8과목을 모두 읽었다(11-09 「기본 범위 과목만」과 어긋남) — 시작 화면 미리 읽기(warmLibrary)와 같은 기본 범위로.
    const preload = () => { void preloadHakpyeong(unifiedUi.defaultConditionFilters?.() ?? {}).then((changed) => { if (changed) return unifiedUi.refresh(); }).catch(() => {}); };
    // 설치판(file://)은 일꾼이 없어 미리 불러오기·색인 교체가 모두 화면 쪽에서 돌아 오히려 검색을 붙잡았다(연 뒤 3초 검색 3.8→9.1초) — 웹에서만.
    if (location.protocol !== "file:") typeof requestIdleCallback === "function" ? requestIdleCallback(preload, { timeout: 2500 }) : setTimeout(preload, 800);
  };
  openButton.addEventListener("click", () => void openLibrary(openButton));
  // 11-09 사용자: 「처음 로딩에서 미리 다 불러 두고, 들어가서는 부드럽게」 — 시작 화면이 떠 있는 동안 라이브러리 자료
  // (기본 자료팩·학평 기본 범위 과목·검색 색인)를 미리 준비한다. 들어간 뒤 첫 검색에서 학평을 읽고 색인을 만드느라 멈칫하지 않게.
  let warming = null;
  const warmLibrary = () => warming ||= (async () => {
    await mountPackManagement();
    const filters = { ...(unifiedUi.defaultConditionFilters?.() ?? {}) };
    await preloadHakpyeong(filters);
    const provider = await getUnifiedProvider();
    await provider.searchAsync?.({ query: "물체", kinds: ["crop"], filters, limit: 8 });
  })().catch((error) => { warming = null; console.warn("라이브러리 미리 준비 실패", error); });
  // 1.7.3 시안 4장: 5E_exam 문항 그림 칸에서 연 라이브러리는 「이 문항에 넣기 ↩」를 가선택으로 둔다.
  // 부르는 쪽이 opener를 알려 주면 그대로, 아니면 5E_exam의 「5E_exam으로 돌아가기」 단추(.exampool-library-back)로 알아본다.
  registerPdfReferencePicker(async ({ kind, opener, onAdd, onAddMany, onStatus, onClose, bindClose, trigger } = {}) => {
    void mountPackManagement().catch((error) => onStatus?.(error instanceof Error ? error.message : String(error), "error"));
    bindClose?.(() => unifiedUi.close());
    const from = opener || (!kind && trigger?.classList?.contains?.("exampool-library-back") ? "exam" : undefined);
    await unifiedUi.beginReferenceSelection({ kind, ...(from ? { opener: from } : {}), onAdd, onAddMany, onStatus, onClose, onComplete: unifiedUi.close }, trigger || openButton);
  });
  return Object.freeze({
    openLibrary,
    warmLibrary,
    registerUnifiedLibraryConsumer: (consumer) => unifiedConsumerRegistry.register(consumer),
    beginUnifiedLibrarySelection: (trigger) => unifiedConsumerRegistry.begin(trigger),
  });
}
