/* ===== 프로젝트 열기·저장 단계 (읽기 → 검증 → 교체 → 저장 상태) =====
 * 열기는 원본(지금 그림)을 마지막 교체 단계에서만 건드린다. 읽기·검증·확인 중 오류나
 * 취소가 나면 원본과 「저장됨」 표시는 그대로다. 교체가 실패하면 저장 상태를 바꾸지 않는다.
 * 열기·저장 경합 잠금은 project-io.js의 savingProject(false | "open" | "save")가 맡는다. */

export function readFileBytes(file, ReaderCtor = globalThis.FileReader) {
  return new Promise((resolve, reject) => {
    const reader = new ReaderCtor();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("파일을 읽는 중 오류가 발생했습니다."));
    reader.onabort = () => reject(new Error("파일 읽기가 중단되었습니다."));
    reader.readAsArrayBuffer(file);
  });
}

/* verify가 거짓을 돌려주면 이미 다른 길(시험지 넘기기 등)로 처리된 것이다. */
export async function transactOpen({ read, verify, confirm, replace, commit }) {
  const bytes = await read();
  const plan = await verify(bytes);
  if (!plan) return { kind: "handled" };
  if (confirm && !(await confirm(plan))) return { kind: "cancelled" };
  await replace(plan);
  commit?.(plan);
  return { kind: "opened", plan };
}
