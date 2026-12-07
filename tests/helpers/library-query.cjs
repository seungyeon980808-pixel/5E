// 12-07 라이브러리 배지 검색: 보이는 칸에 치고 Enter를 누르면 낱말이 배지로 쌓인다(예전 칸은 통째로 바뀌었다).
// 검사에서 「검색어를 이것으로 바꾸기」는 남은 배지를 모두 빼고 새 낱말을 넣는 것과 같다.
async function setLibraryQuery(ui, text) {
  const chips = ui.locator('[data-unilib-chip]');
  for (let guard = 0; guard < 50 && await chips.count(); guard += 1) await chips.first().click();
  const draft = ui.locator('[data-unilib-query-draft]');
  await draft.fill(text);
  await draft.press('Enter');
}

module.exports = { setLibraryQuery };
