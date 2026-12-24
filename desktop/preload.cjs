const { contextBridge, ipcRenderer, webUtils } = require("electron");
window.addEventListener("DOMContentLoaded", () => {
  document.documentElement.classList.add("desktop-shell", `platform-${process.platform}`);
  // 시작 창이 뜨지 않는 경우(검사·화면 오류)에도 창이 작은 채로 남지 않게: 6초 안에 시작 창이 없으면 바로 키운다.
  setTimeout(() => { if (!document.getElementById("start-screen")) ipcRenderer.invoke("window:start-expand").catch(() => {}); }, 6000);
  if (process.platform !== "darwin") return;
  // 12-12(사용자): 신호등은 평소 숨기고, 커서가 창 맨 위 가장자리에 닿으면 위에서 얇은 띠(32px)가 스르륵 내려오고 그 안에 신호등이 켜진다.
  // 띠는 화면을 밀어내리지 않고 위에 겹쳐 뜨며, 창 끌기 자리다. 커서가 띠 밖으로 나가면 0.16초 뒤 다시 올라가며 신호등을 끈다.
  // (11-14 로고 칸 모서리 감지·로고 밀기 방식은 하네스 옆줄 로고 위에 신호등이 겹쳐 그려져서 걷어 냈다.) 전체 화면은 맥 기본 동작 그대로.
  const root = document.documentElement;
  const BAR_H = 32, EDGE = 8, CLOSE_MS = 160;
  const bar = document.createElement("div"); bar.id = "fivee-lights-bar"; bar.setAttribute("aria-hidden", "true");
  const sensor = document.createElement("div"); sensor.id = "fivee-lights-edge"; sensor.setAttribute("aria-hidden", "true");
  const barCss = document.createElement("style"); barCss.id = "fivee-lights-bar-style";
  barCss.textContent = `#fivee-lights-bar{position:fixed;left:0;right:0;top:0;height:${BAR_H}px;z-index:2147483646;-webkit-app-region:no-drag;pointer-events:none;visibility:hidden;`
    + "background:color-mix(in srgb,var(--ds-bar,var(--ds-app,#0e1512)) 86%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);"
    + "box-shadow:0 1px 0 var(--ds-line,rgba(255,255,255,.08));transform:translateY(-100%);transition:transform .16s cubic-bezier(.32,.72,0,1),visibility 0s linear .16s}"
    + "html.desktop-lights-bar #fivee-lights-bar{transform:none;pointer-events:auto;visibility:visible;-webkit-app-region:drag;transition-delay:0s}"
    + `#fivee-lights-edge{position:fixed;left:0;right:0;top:0;height:${EDGE}px;z-index:2147483645;-webkit-app-region:no-drag}`
    + "html.is-native-fullscreen :is(#fivee-lights-bar,#fivee-lights-edge){display:none}"
    + "@media (prefers-reduced-motion:reduce){#fivee-lights-bar{transition:none}}";
  let lights = false, lightTimer = 0, closeTimer = 0;
  const blocked = () => root.classList.contains("is-native-fullscreen") || Boolean(document.getElementById("start-screen"));
  const lightsOn = (next) => {
    clearTimeout(closeTimer); closeTimer = 0;
    if (next && blocked()) next = false;
    if (lights === next) return;
    lights = next; clearTimeout(lightTimer);
    root.classList.toggle("desktop-lights-bar", next);
    // 띠가 다 내려온 뒤 신호등을 켠다(먼저 켜면 빈 바탕 위에 단추만 떠 보인다). 끌 때는 단추부터 끄고 띠가 올라간다.
    if (next) lightTimer = setTimeout(() => ipcRenderer.invoke("window:traffic-lights", true).catch(() => {}), 120);
    else ipcRenderer.invoke("window:traffic-lights", false).catch(() => {});
  };
  const closeSoon = () => { if (!lights || closeTimer) return; closeTimer = setTimeout(() => { closeTimer = 0; lightsOn(false); }, CLOSE_MS); };
  // 띠는 끌기 자리라 그 위에서는 마우스 움직임이 오지 않는다 — 띠 아래 화면에서 움직임이 오면 띠를 벗어난 것.
  const track = (x, y) => { if (y <= EDGE) { if (!blocked()) lightsOn(true); } else if (y > BAR_H) closeSoon(); else if (lights) { clearTimeout(closeTimer); closeTimer = 0; } };
  sensor.addEventListener("mouseenter", () => { if (!blocked()) lightsOn(true); });
  sensor.addEventListener("mousemove", () => { if (!blocked()) lightsOn(true); }, { passive: true });
  (document.head || root).append(barCss); document.body?.append(sensor, bar);
  document.addEventListener("mousemove", (event) => track(event.clientX, event.clientY), { passive: true });
  document.addEventListener("mouseleave", closeSoon);
  // macOS 창 끌기 영역에서는 브라우저의 움직임 알림이 빠질 수 있다.
  ipcRenderer.on("window:lights-outside", () => { if (lights) lightsOn(false); });
  window.addEventListener("blur", closeSoon);
  new MutationObserver(() => { if (lights && blocked()) lightsOn(false); }).observe(root, { attributes: true, attributeFilter: ["class"] });
  // 출제 칸·하네스 같은 안쪽 문서(iframe)는 마우스 움직임이 바깥으로 오지 않는다 — 같은 출처 문서면 안에서도 듣는다(12-12: 로고는 움직이지 않는다).
  // 지적 16: 머리줄 빈 자리는 창 끌기 자리(단추·입력칸은 뺌). 끌기 자리에서는 마우스 움직임이 앱에 오지 않는다.
  const SLIDE_CSS = ""
    + '.top{-webkit-app-region:drag}.top *{-webkit-app-region:no-drag}.top :is(.crumbs,.top-actions){-webkit-app-region:drag}';
  const hooked = new WeakSet();
  const hook = (frame) => { try {
    const doc = frame.contentDocument; if (!doc || hooked.has(doc)) return; hooked.add(doc);
    const st = doc.createElement("style"); st.textContent = SLIDE_CSS; (doc.head || doc.documentElement).append(st);
    doc.addEventListener("mousemove", (e) => { const r = frame.getBoundingClientRect(); track(e.clientX + r.left, e.clientY + r.top); }, { passive: true });
  } catch {} };
  // 안쪽 문서(5E_exam 출제 칸)의 -webkit-app-region은 창 끌기에 안 잡힐 수 있다 — 바깥 문서에 머리줄 빈 자리만 덮는 투명 끌기 띠를 둔다.
  // 띠 자리마다 바깥·안쪽 문서 모두 맨 위가 그 머리줄일 때만 둔다(AI 작업대·라이브러리·창 안 대화상자가 덮으면 띠 없음).
  const strips = document.createElement("div"); strips.id = "fivee-drag-strips";
  strips.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2147483000";
  let stripRaf = 0;
  const INTERACTIVE = "button,a,input,select,textarea,label,summary,#crumb,#verChat,[role=button],[role=tab],[tabindex],#brand-home,.crumb-step,.workflow-pick";
  const layoutStrips = () => { stripRaf = 0; try {
    if (!strips.isConnected) document.body?.append(strips);
    strips.style.display = "none"; const boxes = [];
    for (const frame of document.querySelectorAll("iframe")) {
      const doc = frame.contentDocument, top = doc?.querySelector("header.top, #vHome:not([hidden]) .home-titlebar, #work:not([hidden]) .chat > .head"); if (!top) continue;
      const fr = frame.getBoundingClientRect(), r = top.getBoundingClientRect(); if (!fr.width || !r.width || !r.height || root.classList.contains("is-native-fullscreen")) continue;
      const busy = [...top.querySelectorAll(INTERACTIVE)].map((n) => n.getBoundingClientRect()).filter((b) => b.width && b.height).map((b) => [b.left - 4, b.right + 4]).sort((a, b) => a[0] - b[0]);
      let x = top.matches("header.top") ? Math.max(r.left, 230) : r.left; const gaps = []; // 로고·신호등 칸(왼쪽 230px)은 끌기 띠를 두지 않는다
      for (const [a, b] of busy) { if (a - x >= 12) gaps.push([x, a]); x = Math.max(x, b); }
      if (r.right - x >= 12) gaps.push([x, r.right]);
      for (const [a, b] of gaps) {
        const cx = (a + b) / 2, cy = r.top + r.height / 2;
        if (document.elementFromPoint(fr.left + cx, fr.top + cy) !== frame) continue;
        const inner = doc.elementFromPoint(cx, cy); if (!inner || !top.contains(inner)) continue;
        boxes.push({ x: fr.left + a, y: fr.top + r.top, w: b - a, h: r.height });
      }
    }
    sensor.style.right = boxes.length ? "auto" : "0";
    sensor.style.width = boxes.length ? "220px" : "auto";
    strips.replaceChildren(...boxes.map((b) => { const d = document.createElement("div"); d.style.cssText = `position:fixed;left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;-webkit-app-region:drag`; return d; }));
    strips.style.display = "";
  } catch {} };
  const queueStrips = () => { if (!stripRaf) stripRaf = requestAnimationFrame(layoutStrips); };
  window.addEventListener("resize", queueStrips);
  new MutationObserver((list) => { if (list.some((m) => !strips.contains(m.target))) queueStrips(); }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class", "style"] });
  const watched = new WeakSet();
  const watchFrame = (frame) => { try { const doc = frame.contentDocument; if (!doc || watched.has(doc)) return; watched.add(doc);
    new MutationObserver(queueStrips).observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class", "open"] });
    doc.defaultView?.addEventListener("resize", queueStrips); queueStrips(); } catch {} };
  const boundFrames = new WeakSet();
  const scan = () => document.querySelectorAll("iframe").forEach((f) => { hook(f); watchFrame(f); if(boundFrames.has(f))return; boundFrames.add(f); f.addEventListener("load", () => { hook(f); watchFrame(f); }); });
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true }); scan();
});
contextBridge.exposeInMainWorld("fiveEDesktop", {
  referenceBrowser: payload => ipcRenderer.invoke('harness:reference',payload),
  // 경로를 받지 않는다. { name, mimeType, bytes: Uint8Array } 또는 null.
  loadLocalMarkFont: () => ipcRenderer.invoke("mark-font:load-local"),
  // 5E 클립보드(11-14): 맥·윈도우 클립보드 그림 읽기 — {dataUrl,width,height,sig} 또는 null. readClipboardImage는 AI 붙여넣기용(data:URL).
  // knownSig: 이미 본 그림의 서명 — 같으면 그림을 다시 보내지 않고 {sig, same: true}만 돌려받는다(12-04).
  readClipboardImageInfo: ({ knownSig } = {}) => ipcRenderer.invoke("clipboard:read-image", typeof knownSig === "string" ? { knownSig } : undefined),
  readClipboardImage: () => ipcRenderer.invoke("clipboard:read-image").then(r => r?.dataUrl || null),
  // 1.7.3 5E 복사: {png(Uint8Array, pHYs 포함), data(5E 전용 형식 글)} → {ok, sig}. 붙였을 때 물리 크기가 그대로다.
  writeClipboardImage: ({ png, data } = {}) => ipcRenderer.invoke("clipboard:write-image", { png, data: typeof data === "string" ? data : null }),
  exam: {
    annotationsReply:payload=>ipcRenderer.invoke('exam:annotations-reply',payload),
    onAnnotationsRequest:callback=>{const listener=(_event,payload)=>callback(payload);ipcRenderer.on('exam:annotations-request',listener);return()=>ipcRenderer.removeListener('exam:annotations-request',listener);},
    openProject:bytes=>ipcRenderer.invoke('exam:open-project',bytes),
    projectSnapshot:()=>ipcRenderer.invoke('exam:project-snapshot'),
    workspaceReply:payload=>ipcRenderer.invoke('exam:workspace-reply',payload),
    workspaceChanged:()=>ipcRenderer.invoke('exam:workspace-changed'),
    saveWorkspace:()=>ipcRenderer.invoke('exam:save-workspace'),
    onWorkspaceRequest:callback=>{const listener=(_event,payload)=>callback(payload);ipcRenderer.on('exam:workspace-request',listener);return()=>ipcRenderer.removeListener('exam:workspace-request',listener);},
    publishNames: names => ipcRenderer.invoke('exam:publish-names',names),
    open: payload => ipcRenderer.invoke('exam:open', payload),
    finish: payload => ipcRenderer.invoke('exam:finish',payload),
    onEdit: callback => {const listener = (_event,payload) => callback(payload);ipcRenderer.on('exam:edit',listener);return () => ipcRenderer.removeListener('exam:edit',listener);},
    onCancel: callback => {const listener = () => callback();ipcRenderer.on('exam:cancel',listener);return () => ipcRenderer.removeListener('exam:cancel',listener);},
  },
  // 11-11: 출제 자료 파일 저장(~/Documents/5E/출제). 경로는 넘기지 않고 이름·종류만.
  // 1.7.1: .5e 두 번 눌러 열기 — 받을 곳을 걸면 바로 「준비됨」을 알려 main이 줄에 둔 파일을 보내게 한다(desktop/project-open-file.cjs).
  project: {
    onOpen: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on("project:open", listener);
      void ipcRenderer.invoke("project:renderer-ready").catch(() => {});
      return () => ipcRenderer.removeListener("project:open", listener);
    },
  },
  authoring: {
    folder: (id,action) => ipcRenderer.invoke('author:folder',id,action),
    reference: (id,file) => ipcRenderer.invoke('author:folder',id,'reference',webUtils.getPathForFile(file),file.webkitRelativePath),
    save: (id,name,bytes) => ipcRenderer.invoke('author:save',id,name,bytes),
    microphone: () => ipcRenderer.invoke('author:mic'),
    dictate: wav => ipcRenderer.invoke('author:dictate',wav)
  },
  examFiles: {
    autosave: text => ipcRenderer.invoke("exam-files:autosave", text),
    readLatest: () => ipcRenderer.invoke("exam-files:read-latest"),
    save: payload => ipcRenderer.invoke("exam-files:save", payload),
    open: file => ipcRenderer.invoke("exam-files:open", file),
    reveal: file => ipcRenderer.invoke("exam-files:reveal", file),
    folder: () => ipcRenderer.invoke("exam-files:folder"),
    openFolder: () => ipcRenderer.invoke("exam-files:open-folder"),
  },
  examEvidence: (request) => ipcRenderer.invoke("exampool:evidence", request),
  status: () => ipcRenderer.invoke("codex:status"),
  start: () => ipcRenderer.invoke("codex:start"),
  stop: (payload) => ipcRenderer.invoke("codex:stop", payload),
  models: () => ipcRenderer.invoke("codex:models"),
  account: () => ipcRenderer.invoke("codex:account"),
  login: () => ipcRenderer.invoke("codex:login"),
  cancelLogin: () => ipcRenderer.invoke("codex:login-cancel"),
  logout: () => ipcRenderer.invoke("codex:logout"),
  // PATHFIX(11-20): codex를 다시 찾기(설치한 뒤 「다시 찾기」) · AI 오류 기록 남기기/열기
  locateCodex: () => ipcRenderer.invoke("codex:locate"),
  // 11-22: Codex가 없으면 바로 설치(공식 설치 명령, 창 없이) · 취소 · 단계 알림(download → install → done)
  installCodex: () => ipcRenderer.invoke("codex:install"),
  // 11-22: 앱 안 업데이트(확인 · 받기 · 다시 시작해 바꾸기 · 취소 · 상태 알림)
  appUpdate: {
    check: () => ipcRenderer.invoke("app-update:check"),
    start: () => ipcRenderer.invoke("app-update:start"),
    installNow: () => ipcRenderer.invoke("app-update:install-now"),
    cancel: () => ipcRenderer.invoke("app-update:cancel"),
    onState: (callback) => {
      const listener = (_, value) => callback(value);
      ipcRenderer.on("app-update:state", listener);
      return () => ipcRenderer.removeListener("app-update:state", listener);
    },
  },
  cancelInstallCodex: () => ipcRenderer.invoke("codex:install-cancel"),
  onInstallStep: (callback) => {
    const listener = (_, value) => callback(value);
    ipcRenderer.on("codex:install-step", listener);
    return () => ipcRenderer.removeListener("codex:install-step", listener);
  },
  diagnostics: {
    logError: (entry) => ipcRenderer.invoke("diagnostics:log-error", entry),
    openLog: () => ipcRenderer.invoke("diagnostics:open-log"),
  },
  usage: {
    enabled: () => ipcRenderer.invoke("usage:enabled"),
    setEnabled: (on) => ipcRenderer.invoke("usage:set-enabled", on === true),
    sendFeatures: (body) => ipcRenderer.invoke("usage:send-features", body),
  },
  send: (payload) => ipcRenderer.invoke("codex:send", payload),
  // 11-10: 원본 그림을 읽는 글자 호출(라벨 복원). 에이전트를 거치지 않는다.
  readImageText: (payload) => ipcRenderer.invoke("codex:read-image-text", payload),
  interrupt: (payload) => ipcRenderer.invoke("codex:interrupt", payload),
  captureSources: () => ipcRenderer.invoke("capture:sources"),
  // 문항 라이브러리 「내 컴퓨터 폴더 연결」(11-04 되살림)
  pdfLibrary: {
    pickFolder: () => ipcRenderer.invoke("pdf-library:pick-folder"),
    ensureDefaultFolder: () => ipcRenderer.invoke("pdf-library:ensure-default-folder"),
    connections: () => ipcRenderer.invoke("pdf-library:connections"),
    folderTree: (value) => ipcRenderer.invoke("pdf-library:folder-tree", typeof value === "string" ? { connectionId: value } : value),
    setFolderSelection: (value, selected) => ipcRenderer.invoke("pdf-library:set-folder-selection", typeof value === "string" ? { folderId: value, selected } : value),
    disconnect: (payload) => ipcRenderer.invoke("pdf-library:disconnect", payload),
    sync: (value, operationId) => ipcRenderer.invoke("pdf-library:sync", typeof value === "string" ? { connectionId: value, operationId } : value),
    cancel: (payload) => ipcRenderer.invoke("pdf-library:cancel", payload),
    list: (value) => ipcRenderer.invoke("pdf-library:list", typeof value === "string" ? { connectionId: value } : value),
    read: (payload) => ipcRenderer.invoke("pdf-library:read", payload),
    readImage: (value) => ipcRenderer.invoke("pdf-library:read-image", typeof value === "string" ? { imageId: value } : value),
    openFolder: (value) => ipcRenderer.invoke("pdf-library:open-folder", typeof value === "string" ? { folderId: value } : value),
    revealItem: (payload) => ipcRenderer.invoke("pdf-library:reveal-item", payload),
    saveIndex: (payload) => ipcRenderer.invoke("pdf-library:save-index", payload),
    loadIndex: (payload) => ipcRenderer.invoke("pdf-library:load-index", payload),
    indexState: (payload) => ipcRenderer.invoke("pdf-library:index-state", payload),
    saveIndexState: (payload) => ipcRenderer.invoke("pdf-library:save-index-state", payload),
    listCorrections: (payload) => ipcRenderer.invoke("pdf-library:list-corrections", payload),
    saveCorrection: (payload) => ipcRenderer.invoke("pdf-library:save-correction", payload),
    deleteCorrection: (payload) => ipcRenderer.invoke("pdf-library:delete-correction", payload),
    capabilities: () => ipcRenderer.invoke("pdf-library:capabilities"),
    bundledPack: () => ipcRenderer.invoke("pdf-library:bundled-pack"),
    readBundledPack: (path) => ipcRenderer.invoke("pdf-library:read-bundled-pack", { path }),
    onProgress: (callback) => {
      const listener = (_event, value) => callback(value);
      ipcRenderer.on("pdf-library:progress", listener);
      return () => ipcRenderer.removeListener("pdf-library:progress", listener);
    },
  },
  // 시작 창에서 고르면 창을 작업 화면 크기로 키운다(11-04)
  fullscreen: {
    toggle: () => ipcRenderer.invoke("window:toggle-fullscreen"),
    get: () => ipcRenderer.invoke("window:get-fullscreen"),
    onChange: (callback) => {
      const listener = (_event, active) => callback(active);
      ipcRenderer.on("window:fullscreen-changed", listener);
      return () => ipcRenderer.removeListener("window:fullscreen-changed", listener);
    },
  },
  startWindow: { expand: () => ipcRenderer.invoke("window:start-expand"), shrink: () => ipcRenderer.invoke("window:start-shrink") },
  pickLocalImageFolder: () => ipcRenderer.invoke("local-images:pick-folder"),
  listLocalImages: (folder) => ipcRenderer.invoke("local-images:list", folder),
  localImageThumbnail: (filePath) => ipcRenderer.invoke("local-images:thumbnail", filePath),
  readLocalImage: (filePath) => ipcRenderer.invoke("local-images:read", filePath),
  onEvent: (callback) => {
    const listener = (_, value) => callback(value);
    ipcRenderer.on("codex:event", listener);
    return () => ipcRenderer.removeListener("codex:event", listener);
  },
  // 1.8.0 출제 하네스(실험): AI가 5E 도구를 부르는 엔진의 통로(desktop/harness-agent.cjs).
  harnessAgent: {
    call: (payload) => ipcRenderer.invoke("harness-agent:call", payload),
    onEvent: (callback) => {
      const listener = (_, value) => callback(value);
      ipcRenderer.on("harness-agent:event", listener);
      return () => ipcRenderer.removeListener("harness-agent:event", listener);
    },
  },
  // 12-11: 하네스 대화를 Antigravity(agy acp)에게 맡기는 통로(desktop/antigravity-agent.cjs).
  antigravityAgent: {
    call: (payload) => ipcRenderer.invoke("antigravity-agent:call", payload),
    onEvent: (callback) => {
      const listener = (_, value) => callback(value);
      ipcRenderer.on("antigravity-agent:event", listener);
      return () => ipcRenderer.removeListener("antigravity-agent:event", listener);
    },
  },
  // 12-11: 하네스 대화를 이 맥의 Claude Code(claude -p)에게 맡기는 통로(desktop/claude-agent.cjs).
  claudeAgent: {
    call: (payload) => ipcRenderer.invoke("claude-agent:call", payload),
    onEvent: (callback) => {
      const listener = (_, value) => callback(value);
      ipcRenderer.on("claude-agent:event", listener);
      return () => ipcRenderer.removeListener("claude-agent:event", listener);
    },
  },
  onLog: (callback) => {
    const listener = (_, value) => callback(value);
    ipcRenderer.on("codex:log", listener);
    return () => ipcRenderer.removeListener("codex:log", listener);
  },
  onState: (callback) => {
    const listener = (_, value) => callback(value);
    ipcRenderer.on("codex:state", listener);
    return () => ipcRenderer.removeListener("codex:state", listener);
  }
});
