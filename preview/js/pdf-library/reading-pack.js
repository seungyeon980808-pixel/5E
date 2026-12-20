import {sha256Hex} from "./pack-store.js?v=1.7.0-four-session-integration";
export const ADVANCED_BASE = "https://5e-library-advanced.5e-desktop.workers.dev/";
export const ACADEMIC_BASE = "https://5e-library-academic.5e-desktop.workers.dev/";
export const expansionHosts = Object.freeze({
  civil:"https://5e-library-civil-v2-1216.5e-desktop.workers.dev/",
  extra:"https://5e-library-extra-1216.5e-desktop.workers.dev/",
  older:"https://5e-library-older-1216.5e-desktop.workers.dev/",
  cert:"https://5e-library-cert-1216.5e-desktop.workers.dev/",
});
export const packHost = name => expansionHosts[name] || (name === "academic" ? ACADEMIC_BASE : ADVANCED_BASE);
const base = "https://5e-library-regions.5e-desktop.workers.dev/";
const cache = new Map();
async function request(name, hash, origin) {
  const response = await fetch(origin+name+".json.gz"+(hash ? "?v="+hash.slice(0,12) : ""),{signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw new Error("자료 영역 요청 실패 "+response.status);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (hash && await sha256Hex(bytes) !== hash) throw new Error("영역 색인이 원본과 다릅니다.");
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
}
function load(name,hash,origin=base) {
  const key = origin + name + ":" + (hash || "");
  if (!cache.has(key)) {
    if (cache.size >= 14) cache.delete(cache.keys().next().value);
    cache.set(key,request(name,hash,origin).catch(error => {
      cache.delete(key);
      console.warn("영역 색인을 열지 못했습니다.",error);
      return {};
    }));
  }
  return cache.get(key);
}
export function loadReading() {
  return Promise.all([load("reading","ab6bdd3ea572725551a050ce3e91b375c72515c5b4630d0f6580432bb871ca12"),load("figures","25c40c8d05c2ecd3eac0dd14502a439bdc72f591bbf1075e9f6a5f461f7e7c17"),load("continuation","b23cdebff97fe18a1c5e21119382d009f13d67624d88f9dc87cf69a71676bc68"),load("patch","e35edd1efe63c5edbeabd1595449d0bb307fe6c7367bce6374bb4d42609320f1")]);
}
export function pageWords(sha,advanced=false) {
  return /^[a-f0-9]{64}$/.test(sha) ? load(sha,null,advanced ? packHost(advanced) : base) : [];
}
