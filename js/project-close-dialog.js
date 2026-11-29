import { showConfirm } from "./ui-dialogs.js?v=1.7.0-four-session-integration";

// 끝낼 때 묻는 창(1.7.3 공용 확인 창). 돌려줌: 0 저장 후 끝내기 · 1 저장하지 않고 끝내기 · 2 취소.
// 가선택은 안전한 「저장 후 끝내기」다.
export function showProjectCloseDialog({ aiHasWork = false } = {}) {
  const message = "저장하지 않은 캔버스 작업이 있습니다. 저장하지 않고 끝내면 사라집니다.\n" + (aiHasWork
    ? "AI 작업은 이 기기의 별도 복구 저장소에 보관했습니다. 프로젝트 파일에는 포함되지 않습니다."
    : "프로젝트 파일을 저장하면 다음에 이어서 편집할 수 있습니다.");
  return showConfirm(message, {
    title: "5E를 끝낼까요?", icon: "power", iconTone: "neutral", className: "project-close-dialog",
    cancelText: "취소", cancelValue: 2,
    okText: "저장 후 끝내기", okValue: 0,
    extra: [{ label: "저장하지 않고 끝내기", value: 1, role: "discard" }],
  });
}
