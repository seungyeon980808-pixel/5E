// 1.7.3 대조 검수(12-03) 1번: 캔버스 일반 도구(선택·도형·선·꺾은선·곡선·텍스트·지시선·점·각도·그래프 등)의 Esc 「한 겹씩 벗기기」.
// ① 그리던 것 취소 → ② 선택 해제 → ③ 선택 도구로 — js/escape-layers.js escapeLadder 그대로, 한 번에 한 겹만.
// 순서: 창·메뉴(escape-layers.js가 잡는 층, 붙잡기 단계)가 먼저, 점 찍는 중인 선(click-placement.js)·지시선 가지(labeler-branches.js)도
// 자기 붙잡기 단계에서 먼저 취소한다. 여기는 아무도 받지 않은 Esc만(defaultPrevented 아님) 받는다.
// 입력 칸에서 글을 쓰는 중이거나 덮는 창이 떠 있으면 받지 않는다(blocksCanvasShortcut).
// 자르기(CROP)·지연 자르기(DELAYED_CUT)·지우개(ERASE)는 자기 사다리가 있어 건드리지 않는다.
import { escapeLadder } from "./escape-layers.js?v=1.7.0-four-session-integration";
import { blocksCanvasShortcut } from "./platform.js?v=1.7.0-four-session-integration";
import { setActiveTool, isCanvasGestureActive } from "./tools.js?v=1.7.0-four-session-integration";
import { isFreeDrawActive } from "./tools/free-draw.js?v=1.7.0-four-session-integration";

const OWN_LADDER = new Set(["CROP", "DELAYED_CUT", "ERASE"]);

export function initCanvasEscape(state) {
  const ladder = escapeLadder([
    { when: () => isCanvasGestureActive() || isFreeDrawActive() || !!state.get().draft,
      run: () => {
        window.dispatchEvent(new Event("5e:canvas-interaction-cancel"));
        if (state.get().draft) state.update((s) => { s.draft = null; });
      } },
    { when: () => (state.get().selectedIds || []).length > 0 || !!state.get().targetedId,
      run: () => state.update((s) => { s.selectedIds = []; s.targetedId = null; }) },
    { when: () => state.get().activeTool !== "V", run: () => setActiveTool("V") },
  ]);
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.repeat) return;
    if (blocksCanvasShortcut(e)) return;
    if (OWN_LADDER.has(state.get().activeTool)) return;
    if (state.get().draftText) return; // 글상자 편집 중 Esc는 글 편집기 몫
    if (ladder()) e.preventDefault();
  });
}
