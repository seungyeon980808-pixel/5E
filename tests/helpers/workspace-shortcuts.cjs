// 1.8.0 Pro에서는 그림 화면의 라이브러리 단추와 머리줄 클립보드 단추가 사라졌다.
// 실제 단축키로 열고, 이어지는 조작은 각 검사에서 원래 화면 그대로 검증한다.
async function openLibrary(page) {
  // WebKit의 load 이벤트가 공통 단축키 등록보다 먼저 올 수 있다.
  await page.waitForFunction(() => typeof window.fiveEGlobalShortcut === 'function');
  await page.keyboard.press('ControlOrMeta+Alt+KeyL');
  await page.locator('[data-unilib-close]').waitFor({ state: 'visible' });
}

async function openClipboard(page) {
  await page.keyboard.press('Alt+KeyV');
  await page.locator('.cbs.show').waitFor({ state: 'visible' });
}

module.exports = { openLibrary, openClipboard };
