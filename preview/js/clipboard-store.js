export const SIG_KEY = 'fivee-clip-os-sig';
export const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { } } };
// 5E가 맥 클립보드에 그림을 쓴 직후 부른다 — 우리가 쓴 그림을 「밖에서」로 다시 넣지 않게 서명만 기억한다.
export function markOSClipboardOwn(sig) { if (sig) store.set(SIG_KEY, sig); }
