import { keyLabel, SNAP_LABEL } from "./platform.js?v=1.7.0-four-session-integration";

/* ===== TOOL HINT: 캔버스 하단 바의 도구별 조작 안내 =====
 *
 * 캔버스를 가리는 플로팅 안내는 사용하지 않습니다. 현재 도구의 핵심 동작과
 * 완료/취소/모드 전환 키를 하단 바 오른쪽 한 줄에 표시합니다.
 */

const HINTS = {
  V: {
    title: "선택",
    action: "오브젝트를 클릭해 선택하고, 선택한 오브젝트를 드래그해 이동하세요.",
    keys: "드래그 중 Shift: 스냅 · 빈 곳 클릭: 선택 해제", activeKeys: ["Shift"],
  },
  rotate: {
    title: "회전",
    action: "선택한 오브젝트의 모서리 회전 손잡이를 드래그하세요.",
    keys: "마우스를 놓으면 회전 완료",
  },
  CROP: {
    title: "✂ 자르기",
    action: "상자는 끌어서 영역을 정한 뒤 Enter로 잘라내고, 직선·꺾은선·자유곡선은 그으면 바로 잘립니다.",
    keys: "Tab: 상자 → 직선 → 꺾은선 → 자유곡선 · Esc: 취소", activeKeys: ["Tab"],
  },
  DELAYED_CUT: {
    title: "✂◷ 지연 자르기",
    action: "자를 곳을 상자·직선·꺾은선·곡선으로 여러 개 그려 두고, 오른쪽 「자르기 확정」으로 한꺼번에 자릅니다.",
    keys: "Tab: 모양 · Esc: 취소", activeKeys: ["Tab"], confirm: "Ctrl+Enter",
  },
  ERASE: {
    title: "지우개",
    action: "이미지·SVG를 지웁니다 · 방식·굵기·끝 모양은 오른쪽 패널에서",
    full: "이미지나 SVG를 지웁니다. 오른쪽 패널에서 방식(문질러·사각·자유 영역)·굵기·끝 모양·지운 자리를 고릅니다.",
    keys: "Shift+E: 지우개 도구 · Esc: 취소", activeKeys: ["Shift+E"],
  },
  O: {
    title: "타원",
    action: "타원이 들어갈 영역의 한쪽 끝에서 반대쪽 끝까지 드래그하세요.",
    keys: "마우스를 놓으면 생성 완료",
  },
  Y: {
    title: "직각삼각형",
    action: "삼각형이 들어갈 영역의 한쪽 끝에서 반대쪽 끝까지 드래그하세요.",
    keys: "마우스를 놓으면 생성 완료",
  },
  RECT: {
    title: "사각형",
    action: "사각형이 들어갈 영역의 한쪽 모서리에서 반대쪽 모서리까지 드래그하세요.",
    keys: "마우스를 놓으면 생성 완료",
  },
  L: {
    title: "직선",
    action: "시작점과 끝점을 차례로 클릭하면 직선이 완성됩니다.",
    keys: "Ctrl: 15° 각도 스냅 · Shift: 오브젝트 끝점 스냅 · Esc: 취소", activeKeys: ["Ctrl", "Shift"],
  },
  P: {
    title: "꺾은선",
    action: "꺾일 지점을 순서대로 클릭해 꼭짓점을 추가하세요.",
    keys: "Enter/더블클릭: 완성 · Ctrl: 15° 각도 스냅 · Esc: 취소", activeKeys: ["Enter/더블클릭", "Ctrl"],
  },
  C: {
    title: "곡선",
    action: "곡선이 지나갈 지점을 순서대로 클릭해 모양을 만드세요.",
    keys: "Enter/더블클릭: 완성 · Esc: 취소", activeKeys: ["Enter/더블클릭"],
  },
  F: {
    title: "자유 그리기",
    action: "마우스를 누른 채 원하는 경로를 따라 드래그하고 놓으세요.",
    keys: "마우스를 놓으면 생성 완료 · Esc: 취소",
  },
  T: {
    title: "텍스트",
    action: "글자를 넣을 위치를 클릭한 뒤 내용을 입력하세요.",
    keys: "Enter: 입력 완료 · Esc: 취소", activeKeys: ["Enter"],
  },
  LABELER: {
    title: "라벨러",
    action: "시작점 → 꺾임점 → 라벨 위치를 클릭하세요.",
    keys: "직선: Enter/Space · Esc: 취소", activeKeys: ["Enter", "Space"],
  },
};

let _panel, _title, _action, _confirm, _keys;
let _modeHint = null;

function injectStyles() {
  if (document.getElementById("tool-hint-styles")) return;
  const st = document.createElement("style");
  st.id = "tool-hint-styles";
  st.textContent = `
    #tool-hint {
      display:flex; align-items:center; gap:9px; margin-left:auto; min-width:0;
      max-width:min(820px, 68vw); height:28px; padding:2px 9px 2px 11px;
      border-left:2px solid var(--accent); border-radius:5px;
      background:color-mix(in srgb, var(--accent) 7%, transparent);
      font-family:"IBM Plex Sans KR",system-ui,sans-serif; line-height:1.35;
    }
    #tool-hint[hidden] { display:none; }
    #tool-hint .tool-hint-title {
      flex:0 0 auto; color:var(--accent); font-size:12.5px; font-weight:750; white-space:nowrap;
    }
    #tool-hint .tool-hint-action {
      flex:1 1 auto; min-width:0; color:var(--text-primary); font-size:12px; font-weight:600;
      white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
    }
    /* F109·F111: 꼭 알아야 할 확정 키는 말줄임·창 폭과 상관없이 늘 보인다(속성 칸을 접어도 확정할 길이 보임). */
    #tool-hint .tool-hint-confirm {
      flex:none; display:inline-flex; align-items:center; min-height:19px; padding:0 6px; border-radius:4px;
      border:1px solid color-mix(in srgb, var(--accent) 72%, var(--c-border));
      background:color-mix(in srgb, var(--accent) 16%, var(--bg-panel)); color:var(--accent);
      font-size:11px; font-weight:750; white-space:nowrap;
    }
    #tool-hint .tool-hint-confirm[hidden] { display:none; }
    #tool-hint .tool-hint-keys {
      flex:0 1 auto; display:flex; align-items:center; gap:4px; min-width:0; max-width:46%;
      color:var(--text-secondary); font-size:11px; font-weight:600; white-space:nowrap;
      overflow:hidden; text-overflow:ellipsis;
    }
    #tool-hint .tool-hint-key { color:var(--text-secondary); font-weight:600; }
    #tool-hint .tool-hint-key.is-active {
      display:inline-flex; align-items:center; flex:none; min-height:19px; padding:0 5px;
      border:1px solid color-mix(in srgb, var(--accent) 72%, var(--c-border));
      border-radius:4px; background:color-mix(in srgb, var(--accent) 16%, var(--bg-panel));
      color:var(--accent); font-weight:750;
    }
    @media (max-width: 1120px) {
      #tool-hint { max-width:58vw; }
      #tool-hint { max-width:58vw; gap:6px; }
      #tool-hint .tool-hint-title { font-size:11.5px; }
      #tool-hint .tool-hint-action { font-size:11px; }
      #tool-hint .tool-hint-keys { flex:0 0 auto; max-width:none; overflow:visible; font-size:10px; }
      #tool-hint .tool-hint-keys > span:not(.is-active) { display:none; }
    }
  `;
  document.head.appendChild(st);
}

function renderHint(hint) {
  if (!hint) { _panel.hidden = true; return; }
  _title.textContent = hint.title || "도구 안내";
  _action.textContent = hint.action || "";
  // 말줄임으로 잘려도 전문은 말풍선(title)으로 본다.
  _action.title = hint.full || hint.action || "";
  _confirm.hidden = !hint.confirm;
  _confirm.textContent = hint.confirm ? `${keyLabel(hint.confirm)} 자르기 확정` : "";
  _keys.replaceChildren();
  const activeKeys = new Set(hint.activeKeys || []);
  const parts = String(hint.keys || "").split(/(Shift\+드래그|Shift\+E|Ctrl\+Enter|Ctrl\+E|Enter\/더블클릭|Shift|Ctrl|Enter|Esc|E)/g);
  for (const part of parts) {
    if (!part) continue;
    const span = document.createElement("span");
    span.textContent = part === "Ctrl" ? SNAP_LABEL : keyLabel(part);
    if (activeKeys.has(part)) span.className = "tool-hint-key is-active";
    else if (/^(Shift|Ctrl|Esc|Enter|E)/.test(part)) span.className = "tool-hint-key";
    _keys.appendChild(span);
  }
  _panel.hidden = false;
}

// 도구 줄(js/image-dock.js) 단추 설명에 붙일 한 줄 안내 — 옛 아래 안내 줄의 「무엇을 하나」 글.
export function toolHintText(tool) { return HINTS[tool]?.action || ""; }

export function initToolHint(state) {
  injectStyles();
  _panel = document.createElement("div");
  _panel.id = "tool-hint";
  _panel.hidden = true;
  _title = document.createElement("span");
  _title.className = "tool-hint-title";
  _action = document.createElement("span");
  _action.className = "tool-hint-action";
  _confirm = document.createElement("span");
  _confirm.className = "tool-hint-confirm";
  _confirm.hidden = true;
  _keys = document.createElement("span");
  _keys.className = "tool-hint-keys";
  _panel.append(_title, _action, _confirm, _keys);
  // 1.8.0 개편(태그 10): 캔버스 아래 안내 줄은 뺐다 — Pro는 도구 줄 단추 설명(toolHintText)으로, Lite는 머리줄 안내 칸으로 옮겨 쓴다(lite-shell.js).
  (document.getElementById("panel-left") || document.body).appendChild(_panel);

  const sync = (s) => {
    const isCut = s.activeTool === "CROP" || s.activeTool === "CUT" || s.activeTool === "DELAYED_CUT";
    renderHint(isCut && _modeHint ? _modeHint : HINTS[s.activeTool]);
  };

  window.addEventListener("5e:tool-mode-hint", (e) => {
    if (!e.detail) return;
    _modeHint = {
      title: e.detail.title || "도구 안내",
      action: e.detail.action || e.detail.text || "",
      full: e.detail.full || "",
      confirm: e.detail.confirm || "",
      keys: e.detail.keys || "",
      activeKeys: e.detail.activeKeys || [],
    };
    sync(state.get());
  });
  window.addEventListener("5e:shortcut-platform-change", () => sync(state.get()));
  state.subscribe((s) => {
    if (s.activeTool !== "CROP" && s.activeTool !== "CUT" && s.activeTool !== "DELAYED_CUT") _modeHint = null;
    sync(s);
  });
  sync(state.get());
}
