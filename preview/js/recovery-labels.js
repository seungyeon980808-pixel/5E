// 1.7.3 「이어서 하기」 기록 이름·시각(시안 30 1절 표). 시작 창 목록과 복구 창이 같이 쓴다.
// 기록 종류는 js/autosave.js checkpoints 줄의 reason으로 정한다 — 새 저장 칸은 없다.

export const RECOVERY_KEEP_COUNT = 20;
export const RECOVERY_KEEP_DAYS = 30;
export const RECOVERY_KEEP_TEXT = `최근 ${RECOVERY_KEEP_COUNT}개를 ${RECOVERY_KEEP_DAYS}일 동안 보관`;

const KIND_NAMES = {
  latest: "자동 저장",
  deferred: "나중에로 미룬 작업",
  "other-tab": "다른 탭에서 하던 작업",
  "open-exam": "시험지를 열기 전 그림",
  "mode-switch": "다른 모드로 가기 전",
  "fresh-start": "새로 시작하기 전 작업",
  "other-restored": "다른 기록을 열기 전",
  "legacy-shared-autosave": "이전 판에서 남은 작업",
};

// item: { kind:'latest' } 또는 checkpoint({ source, reason })
export function recoveryKindName(item) {
  if (!item || item.kind === "latest") return KIND_NAMES.latest;
  if (item.source === "legacy") return KIND_NAMES["legacy-shared-autosave"];
  return KIND_NAMES[item.reason] || "보관해 둔 작업";
}

// 1시간 안 「3분 전」, 오늘 「오늘 17:59」, 어제 「어제 16:59」, 그 전 「11월 30일」.
export function recoveryWhen(ts, now = Date.now()) {
  if (!Number.isFinite(ts) || ts <= 0) return "";
  const d = new Date(ts), today = new Date(now);
  const age = now - ts;
  if (age >= 0 && age < 3600e3) {
    const minutes = Math.floor(age / 60e3);
    return minutes < 1 ? "방금 전" : `${minutes}분 전`;
  }
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (ts >= start) return `오늘 ${hm}`;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).getTime();
  if (ts >= yesterday) return `어제 ${hm}`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
