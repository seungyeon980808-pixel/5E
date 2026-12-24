// 11-29: 「단축키 늘 보이기」(⌘를 누르는 동안·늘) · 기본 글꼴.
// 1.8.0(A12): 켜고 끄는 곳은 설정 › 일반 「단추에 단축키 늘 보이기」 하나 — 머리줄 단추·설정 메뉴 줄·⋯ 줄은 뺐다.
// 1.8.0(A14): 기본 글꼴 창은 설정 › image 「기본 글꼴」에서 연다(설정 단추 메뉴는 뺐다).
import { installFeatureStats } from './feature-stats.js?v=1.8.1-feature-stats';
import { installShortcutHints } from './shortcut-hints.js?v=1.7.0-four-session-integration';

export function initSettingsExtra(doc = document) {
  installShortcutHints(doc);
  void installFeatureStats();
}

export async function openFontDefaultsDialog() {
  try {
    const mod = await import('./font-defaults.js?v=1.7.0-four-session-integration');
    mod.openFontDefaults?.();
  } catch (error) { console.warn('[5E] 기본 글꼴 창을 열지 못했습니다', error); }
}
