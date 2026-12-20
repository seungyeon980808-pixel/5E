// 모드별 모델 표 — 하네스 모델 고르개(profiles.js)와 설정 › 기능별 설정이 같은 표를 쓴다.
// 저장 값은 이 표의 순서 번호다. 순서를 바꾸거나 중간에 끼우면 저장된 순위가 다른 모델을 가리키므로
// 새 모델은 끝에만 붙인다. 이름(label)만 실제 버전으로 고칠 수 있다.
export const PROFILE_STORAGE_KEY = '5e.harness.profiles.v1';
export const MODE_NAMES = ['일상 대화', '수업 구상', '문항 출제', '문항 설계·검토'];
export const DEPTH_LABELS = ['낮음', '보통', '높음', '최대'];
export const EFFORT_PAIRS_DEFAULT = [[0, 1], [1, 2], [1, 2], [1, 3]];
export const DEFAULT_DEPTH = [0, 2, 1, 1];

// [id, 이름, 연결 경로]. 0번은 「연결 기본값」(설정 › AI 연결에서 고른 기본 AI).
export const TEXT_MODELS = Object.freeze([
  ['default', '연결 기본값', null],
  ['gemini-3.8-flash', 'Gemini 3.8 Flash', 'gemini'],
  ['sonnet', 'Claude Sonnet 5.5', 'claude'],
  ['opus', 'Claude Opus 5.5', 'claude'],
  ['haiku', 'Claude Haiku 5.5', 'claude'],
  ['gpt-6-luna', 'GPT-6 Luna', 'codex'],
  ['gpt-6-astra', 'GPT-6 Astra', 'codex'],
  ['gpt-6.1-sol', 'GPT-6.1 Sol', 'codex'],
  ['deepseek', 'DeepSeek (연결에서 고른 모델)', 'deepseek'],
  ['gemini', 'Gemini (연결에서 고른 모델)', 'gemini'],
]);
export const IMAGE_MODELS = Object.freeze([
  ['default', '연결 기본값', null],
  ['gemini-nano-banana-3', 'Nano Banana 3', 'gemini'],
  ['gemini-3.1-flash-image', 'Gemini 3.1 Flash Image', 'gemini'],
  ['gemini-3-pro-image', 'Gemini 3 Pro Image', 'gemini'],
  ['codex', 'GPT Image', 'codex'],
  ['gemini-2.5-flash-image', 'Gemini 2.5 Flash Image', 'gemini'],
]);

// 연결 경로 → 사용자에게 보이는 회사 이름. Antigravity는 Google 계정 연결이라 Gemini 아래에 둔다.
export const BRANDS = Object.freeze([
  { id: 'chatgpt', label: 'ChatGPT', routes: { account: 'codex' } },
  { id: 'claude', label: 'Claude', routes: { account: 'claude', api: 'claude' } },
  { id: 'gemini', label: 'Gemini', routes: { account: 'antigravity', api: 'gemini' } },
  { id: 'deepseek', label: 'DeepSeek', routes: { api: 'deepseek' } },
  { id: 'grok', label: 'Grok', routes: {} },
]);
const ROUTE_BRAND = { codex: 'chatgpt', claude: 'claude', antigravity: 'gemini', gemini: 'gemini', deepseek: 'deepseek', grok: 'grok' };
export const brandOfRoute = (route) => ROUTE_BRAND[route] || null;
export const brandLabel = (route) => BRANDS.find((b) => b.id === brandOfRoute(route))?.label || '';
// 연결 창을 열 때 어느 회사의 어느 방식을 펼칠지(진입점마다 같은 규칙).
export function connectTarget(service) {
  const brand = brandOfRoute(service);
  if (!brand) return null;
  const method = service === 'codex' || service === 'antigravity' ? 'account'
    : service === 'gemini' || service === 'deepseek' ? 'api' : null;
  return { brand, method };
}

// 하네스 카탈로그에서 덧붙은 모델(GPT 새 판·Antigravity 모델)의 이름.
export function extraModelLabel(id) {
  if (id.startsWith('agy:')) return id.slice(4);
  return id.replace(/^gpt-([.0-9]+)-?/, (_, v) => 'GPT-' + v + ' ').replace(/ (astra|sol|luna|terra)$/i, (_, v) => ' ' + v[0].toUpperCase() + v.slice(1)).trim();
}

const validExtra = (id) => typeof id === 'string' && /^[-a-zA-Z0-9_./:]+$/.test(id);

// 저장된 값을 읽어 설정 화면이 쓰기 좋은 꼴로 편다. 없는 칸은 하네스 기본값과 같게 채운다.
export function readProfiles(storage = globalThis.localStorage) {
  let saved = null;
  try { saved = JSON.parse(storage.getItem(PROFILE_STORAGE_KEY)); } catch { saved = null; }
  const text = TEXT_MODELS.map(([id, label, route]) => ({ id, label, route }));
  for (const id of Array.isArray(saved?.extraModels) ? saved.extraModels : []) {
    if (!validExtra(id) || text.some((m) => m.id === id)) continue;
    text.push({ id, label: extraModelLabel(id), route: id.startsWith('agy:') ? 'antigravity' : 'codex' });
  }
  const image = IMAGE_MODELS.map(([id, label, route]) => ({ id, label, route }));
  const lists = [text, image];
  const valid = (j, n) => Number.isInteger(n) && !!lists[j][n];
  const okPrefs = Array.isArray(saved?.prefs) && saved.prefs.length === 4 && saved.prefs.every((a) =>
    Array.isArray(a) && DEPTH_LABELS[a[2]] && [0, 1].every((j) => Array.isArray(a[j]) && valid(j, a[j][0]) && a[j].length <= 3 && a[j].every((n) => n == null || valid(j, n))));
  const prefs = okPrefs ? structuredClone(saved.prefs) : DEFAULT_DEPTH.map((d) => [[0], [0], d]);
  const okPairs = Array.isArray(saved?.effortPairs) && saved.effortPairs.length === 4 && saved.effortPairs.every((p) =>
    Array.isArray(p) && p.length === 2 && p[1] > p[0] && p.every((n) => Number.isInteger(n) && n >= 0 && n <= 3));
  const effortPairs = okPairs ? structuredClone(saved.effortPairs) : EFFORT_PAIRS_DEFAULT.map((p) => [...p]);
  return { saved: okPrefs ? saved : (saved && typeof saved === 'object' ? saved : {}), lists, prefs, effortPairs };
}

// 한 칸만 바꾸고 나머지 저장 값(추가 모델·풀이 모델·색 농도 등)은 그대로 둔다.
function writeProfiles(state, storage) {
  const { saved, prefs, effortPairs } = state;
  const customized = new Set(Array.isArray(saved.customized) ? saved.customized : []);
  for (const key of state.touched || []) customized.add(key);
  const next = { ...saved, extraModels: state.lists[0].slice(TEXT_MODELS.length).map((m) => m.id), prefs, effortPairs, customized: [...customized] };
  storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
  return next;
}

// 순위 r에 n번 모델을 둔다. 이미 다른 순위에 있으면 자리를 바꾼다. 1순위는 비울 수 없다.
export function setModeModel(mode, column, rank, n, storage = globalThis.localStorage) {
  const state = readProfiles(storage);
  const row = state.prefs[mode][column].slice();
  if (n == null || n < 0) {
    if (rank === 0) return false;
    row[rank] = null;
  } else {
    if (!state.lists[column][n]) return false;
    const old = row.indexOf(n);
    if (old === 0 && row[rank] == null) return false;
    if (old >= 0) row[old] = row[rank] ?? null;
    row[rank] = n;
  }
  while (row.length > 1 && row.at(-1) == null) row.pop();
  for (let k = 0; k < row.length; k++) if (row[k] === undefined) row[k] = null;
  state.prefs[mode][column] = row;
  state.touched = [mode + '-' + column];
  writeProfiles(state, storage);
  return true;
}

// 생각 깊이 하나를 고른다. 하네스의 보통·심층 짝이 그 값을 품도록 짝도 함께 맞춘다.
export function setModeDepth(mode, level, storage = globalThis.localStorage) {
  if (!DEPTH_LABELS[level]) return false;
  const state = readProfiles(storage);
  const pair = state.effortPairs[mode];
  if (level >= pair[1]) { pair[1] = level; if (pair[0] >= level) pair[0] = level - 1; }
  else if (level !== pair[1]) { pair[0] = level; }
  if (pair[0] < 0) { pair[0] = 0; pair[1] = Math.max(pair[1], 1); }
  state.prefs[mode][2] = level;
  writeProfiles(state, storage);
  return true;
}
