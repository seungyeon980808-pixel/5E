// 12-02: 확대경 안의 <use href="#scene">(장면 전체 거울) 목록.
// WebKit은 #scene이 바뀔 때마다, 그리고 그리기 도중 레이아웃을 읽을 때마다 거울 그림자 트리를 통째로 다시 만든다.
// 장면을 새로 그리는 동안에는 거울의 href를 잠깐 떼었다가 다 그린 뒤 한 번만 다시 붙인다(보이는 결과는 같다).
const mirrors = new Set();

export function registerSceneMirror(use) { mirrors.add(use); }
export function unregisterSceneMirror(use) { mirrors.delete(use); }

export function suspendSceneMirrors() {
  if (!mirrors.size) return () => {};
  const suspended = [];
  for (const use of mirrors) {
    const href = use.getAttribute("href");
    if (!href) continue;
    use.removeAttribute("href");
    suspended.push([use, href]);
  }
  return () => {
    for (const [use, href] of suspended) if (!use.hasAttribute("href")) use.setAttribute("href", href);
  };
}
