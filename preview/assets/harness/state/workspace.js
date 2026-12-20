// 창마다 한 개. 화면 선택과 프로젝트를 함께 전환하고, 작성 중인 입력은 원래 세션에 남긴다.
export function createWorkspaceState() {
  return { work: null, session: null, tab: 'plan', sub: null, compare: null, view: 'work', sideList: [] };
}
export function activateWorkspace(state, work, projects, readInput) {
  const switching = !state.session || state.work !== work;
  if (switching && state.session) Object.assign(state.session, readInput());
  const session = projects.activate(work);
  Object.assign(state, { session, work, sub: null, compare: null });
  return switching;
}

// 입력은 저장 파일에 쓰지 않는다. 같은 시험지의 전체 대화와 각 문항도 별도 초안을 가진다.
const drafts = new WeakMap();
export function switchThread(state, target, current) {
  const session = state.session;
  if (!session || target === state.sub) return current;
  if (!drafts.has(session)) drafts.set(session, new Map());
  const list = drafts.get(session);
  if (current.input || current.attachment) list.set(state.sub, current);
  else list.delete(state.sub);
  state.sub = target;
  const restored = list.get(target);
  list.delete(target);
  return restored || { input: '', attachment: null };
}
