import { previewStorage as localStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
import { showConfirm } from "./ui-dialogs.js?v=1.7.0-four-session-integration";

export const DESKTOP_RELEASE_URL = "https://github.com/seungyeon980808-pixel/5E/releases/latest";
const STORAGE_KEY = "5e.desktopHandoff.v1";
const REMIND_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

function validReleaseUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch (_) {
    return null;
  }
}

function loadState(storage) {
  try {
    const value = JSON.parse(storage?.getItem(STORAGE_KEY) || "null");
    if (!value || typeof value !== "object" || Array.isArray(value)) return { dismissed: false, remindUntil: 0, installStarted: false };
    return {
      dismissed: value.dismissed === true,
      remindUntil: Number.isFinite(value.remindUntil) ? value.remindUntil : 0,
      installStarted: value.installStarted === true,
    };
  } catch (_) {
    return { dismissed: false, remindUntil: 0, installStarted: false };
  }
}

function saveState(storage, state) {
  try { storage?.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
}

export function createDesktopHandoff({
  storage = localStorage,
  now = () => Date.now(),
  isDesktop = () => Boolean(globalThis.fiveEDesktop),
  onPrompt,
  saveProject,
  confirmDownload,
  openExternal,
  openDesktopPanel,
  openProjectChooser,
  releaseUrl = DESKTOP_RELEASE_URL,
  remindAfterMs = REMIND_AFTER_MS,
} = {}) {
  const state = loadState(storage);
  let promptVisible = false;
  let promptToken = 0;

  const active = (token) => token === promptToken && promptVisible;
  const close = (token) => {
    if (!active(token)) return false;
    promptVisible = false;
    return true;
  };
  const openDesktop = () => {
    try { openDesktopPanel?.(); } catch (_) {}
    return { kind: "desktop-opened" };
  };
  const openChooser = () => {
    try { openProjectChooser?.(); } catch (_) {}
    return { kind: "project-chooser-opened" };
  };
  const dismiss = (token = promptToken) => {
    if (!close(token)) return false;
    state.dismissed = true;
    saveState(storage, state);
    return true;
  };
  const remindLater = (token = promptToken) => {
    if (!close(token)) return false;
    state.remindUntil = Number(now()) + Math.max(0, Number(remindAfterMs) || 0);
    saveState(storage, state);
    return true;
  };
  const install = async (token = promptToken) => {
    if (!active(token)) return { kind: "stale" };
    if (isDesktop()) {
      close(token);
      openDesktop();
      openChooser();
      return { kind: "desktop-opened" };
    }
    const safeUrl = validReleaseUrl(releaseUrl);
    if (!safeUrl) return { kind: "blocked" };
    if (typeof saveProject !== "function") return { kind: "save-unavailable" };
    let saveOutcome;
    try { saveOutcome = await saveProject(); } catch (_) { return { kind: "save-failed" }; }
    if (!active(token)) return { kind: "stale" };
    switch (saveOutcome?.kind) {
      case "cancelled": return { kind: "save-cancelled" };
      case "download-requested": {
        if (typeof confirmDownload !== "function") return { kind: "download-unconfirmed" };
        let confirmed;
        try { confirmed = await confirmDownload(); } catch (_) { return { kind: "download-unconfirmed" }; }
        if (!active(token)) return { kind: "stale" };
        if (confirmed !== true) return { kind: "download-unconfirmed" };
        break;
      }
      case "saved": break;
      default: return { kind: "save-failed" };
    }
    let opened = true;
    try { if (typeof openExternal === "function") opened = await openExternal(safeUrl); } catch (_) { opened = false; }
    if (opened === false) return { kind: "blocked" };
    close(token);
    state.installStarted = true;
    saveState(storage, state);
    return { kind: "release-opened", url: safeUrl };
  };
  const present = (reason, force = false) => {
    if (isDesktop()) return openDesktop();
    const current = Number(now());
    if (promptVisible || (!force && (state.dismissed || state.installStarted || state.remindUntil > current))) {
      return { kind: "suppressed" };
    }
    promptVisible = true;
    const token = ++promptToken;
    const queued = reason === "queued";
    const prompt = Object.freeze({
      reason,
      title: queued ? "AI 서버가 붐빕니다" : "설치형 5E 안내",
      message: queued ? "지금 웹 AI 서버에 요청이 많아 차례를 기다리고 있습니다. 작업은 그대로 이어서 진행됩니다. 자주 기다리게 되면 설치형 5E를 써 보세요 — 이 컴퓨터에서 바로 AI를 불러 기다리지 않습니다. 현재 프로젝트는 먼저 파일로 저장한 뒤 설치형에서 열 수 있습니다." : "웹 편집은 계속 사용할 수 있습니다. 설치형에서는 로컬 폴더와 로컬 저장소를 편리하게 연결할 수 있습니다. 현재 프로젝트는 먼저 파일로 저장한 뒤 설치형에서 열 수 있으며, 자료팩은 설치형에서 다시 연결합니다.",
      dismiss: () => dismiss(token),
      remindLater: () => remindLater(token),
      install: () => install(token),
      openProjectChooser: () => active(token) ? openChooser() : { kind: "stale" },
    });
    try { onPrompt?.(prompt); } catch (_) { close(token); return { kind: "suppressed" }; }
    return { kind: "prompt", prompt };
  };

  return Object.freeze({
    reportAiSuccess: () => present("ai-success"),
    // 11-29: 웹 AI 서버가 붐벼 줄을 설 때만 설치형을 권한다(AI 성공 직후에는 권하지 않는다).
    reportQueued: () => present("queued"),
    reportLocalFolderIntent: () => present("local-folder"),
    requestManual: () => present("manual", true),
    dismiss,
    remindLater,
    install,
    openProjectChooser: openChooser,
    status: () => ({ ...state, promptVisible }),
  });
}

export function initAiInstallGuide(options = {}) {
  const guide = createDesktopHandoff({
    ...options,
    isDesktop: options.isDesktop || (() => Boolean(window.fiveEDesktop)),
    confirmDownload: options.confirmDownload || (() => showConfirm(
      "다운로드한 5E 프로젝트 파일이 기기에 있는지 확인해 주세요. 파일이 보이지 않으면 편집기로 돌아가 다운로드 상태를 확인해 주세요.",
      { title: "프로젝트 파일이 저장됐나요?", okText: "파일 확인 후 설치 계속", cancelText: "편집기로 돌아가기", icon: "download" },
    )),
    openExternal: options.openExternal || ((url) => Boolean(window.open(url, "_blank", "noopener,noreferrer"))),
    onPrompt: options.onPrompt || ((prompt) => {
      void showConfirm(prompt.message, { title: prompt.title, okText: "프로젝트 저장 후 설치", cancelText: "나중에", icon: "download" })
        .then((accepted) => accepted ? prompt.install() : prompt.remindLater());
    }),
  });
  return guide;
}
