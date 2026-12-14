// 설정 › 일반 › 이름 — 바깥 문서(settings.js)는 미리보기 저장소(앞붙이 "5e.preview:")에 쓴다.
// 이름 칸 단추와 메뉴 머리에 그 이름을 보이고, 바뀌면 바로 따라간다.
const KEY = '5e.preview:5e.userName', DEFAULT = '선생님';
function read() {
  try { return (localStorage.getItem(KEY) || '').trim().slice(0, 20) || DEFAULT; } catch { return DEFAULT; }
}
export function paintUserName(name = read()) {
  const who = document.querySelector('#bMe .who');
  if (who) {
    const text = [...who.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
    if (text) text.textContent = name; else who.prepend(name);
  }
  const av = document.querySelector('#bMe .av');
  if (av) av.textContent = Array.from(name)[0] || '선';
  const head = document.querySelector('.uh b');
  if (head) head.textContent = name;
}
paintUserName();
addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) paintUserName(); });
