// ⌘K 기능 찾기(1.7.3 시안 17): 이름 일부·초성(ㅂㅈ → 복제)으로 찾기. 순수 함수만(검사: tests/test-korean-search-173.mjs).
const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const isInitial = ch => INITIALS.includes(ch);

// 한 글자의 초성(한글 음절이 아니면 그 글자 그대로).
export function initialOf(ch) {
  const code = ch.charCodeAt(0) - 0xAC00;
  return code >= 0 && code < 11172 ? INITIALS[Math.floor(code / 588)] : ch;
}

const norm = text => String(text || '').toLocaleLowerCase().replace(/\s+/g, '');

// 검색어가 이름에 들어 있는가. 검색어의 자음 하나(ㅂ)는 그 초성으로 시작하는 음절(복·백…)과 맞는다.
// 0 = 이름이 검색어로 시작, 1 = 이름 안에 그대로, 2 = 초성 섞어 맞음, -1 = 안 맞음.
export function matchRank(name, query) {
  const n = norm(name), q = norm(query);
  if (!q) return 1;
  if (n.startsWith(q)) return 0;
  if (n.includes(q)) return 1;
  if (![...q].some(isInitial)) return -1;
  const nc = [...n], qc = [...q];
  for (let i = 0; i + qc.length <= nc.length; i++) {
    if (qc.every((ch, j) => ch === nc[i + j] || (isInitial(ch) && initialOf(nc[i + j]) === ch))) return 2;
  }
  return -1;
}

// 이름과 덧붙인 찾기 말(keywords) 가운데 가장 잘 맞는 등급. 찾기 말로만 맞으면 한 등급 낮춘다.
export function bestRank(label, keywords = [], query = '') {
  const own = matchRank(label, query);
  const extra = keywords.map(word => matchRank(word, query)).filter(rank => rank >= 0);
  const viaWord = extra.length ? Math.min(...extra) + 3 : -1;
  if (own >= 0) return own;
  return viaWord;
}
