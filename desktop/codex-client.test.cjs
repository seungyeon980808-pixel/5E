const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("desktop shell is configured with isolation and Codex app-server", () => {
  const main = fs.readFileSync(path.join(__dirname, "main.cjs"), "utf8");
  const threadProfile = fs.readFileSync(path.join(__dirname, "ai-thread-profile.cjs"), "utf8");
  const preload = fs.readFileSync(path.join(__dirname, "preload.cjs"), "utf8");
  assert.match(main, /app-server/);
  assert.match(main, /notify\("initialized"\)/);
  assert.match(main, /thread\/resume/);
  assert.match(main, /turn\/interrupt", \{ threadId: activeTurnThreadId, turnId \}/);
  assert.match(main, /model\/list/);
  assert.match(main, /account\/rateLimits\/read/);
  assert.match(main, /account\/usage\/read/);
  assert.match(main, /effort: effort \|\| null/);
  assert.match(main, /serviceTier: serviceTier \|\| null/);
  assert.match(main, /buildEphemeralThreadStartParams/);
  assert.match(threadProfile, /ephemeral: true/);
  assert.match(main, /method: "5e\/performance"/);
  // 그림 요청과 독립 풀이·도판 검수는 각각 임시 대화로 분리한다.
  assert.ok(main.includes("/^harness:(solve|figure-check):/.test(owner.scope)"));
  assert.match(main, /if \(oneShot\)\s*\{[^}]*buildChatThreadStartParams\(\{[^}]*ephemeral:\s*true/);
  assert.match(main, /threadId: oneShot \|\| plan\.ephemeralRender \? null : requestThreadId/);
  assert.match(main, /conversationId: oneShot \? null : preservedConversationId/);
  const {buildChatThreadStartParams}=require('./ai-thread-profile.cjs');
  assert.equal(buildChatThreadStartParams({ephemeral:true}).ephemeral,true);
  assert.equal(buildChatThreadStartParams().ephemeral,false);
  assert.match(main, /Promise\.allSettled\(safeAttachments\.map/);
  assert.match(main, /fs\.promises\.unlink\(result\.value\.file\)/);
  assert.equal((main.match(/rpc\("turn\/start"/g) || []).length, 1, "backend must not retry a turn implicitly");
  assert.match(main, /imageGeneration/);
  assert.match(main, /contextIsolation: true/);
  assert.match(main, /FIVE_E_DEV_USER_DATA/);
  assert.match(main, /FIVE_E_DISABLE_GPU/);
  assert.match(main, /nodeIntegration: false/);
  // 1.7.1: 메뉴 막대 정의는 app-menu.cjs(맥 아닌 곳은 메뉴 없음)
  assert.match(fs.readFileSync(path.join(__dirname, "app-menu.cjs"), "utf8"), /Menu\.setApplicationMenu\(null\)/);
  assert.match(main, /win\.setMenu\(null\)/);
  assert.match(main, /win\.setMenuBarVisibility\(false\)/);
  // 11-04: 작은 로딩 창 대신 앱 창 안 시작 창(js/start-screen.js)
  assert.doesNotMatch(main, /loadFile\(path\.join\(__dirname, "splash\.html"\)\)/);
  assert.match(main, /show: false/);
  assert.match(main, /ready-to-show/);
  assert.match(main, /titleBarStyle: "hidden"/);
  assert.match(main, /titleBarOverlay/);
  assert.ok(fs.existsSync(path.join(__dirname, "splash.html")));
  assert.match(preload, /contextBridge\.exposeInMainWorld/);
  assert.match(preload, /codex:models/);
  assert.match(preload, /codex:account/);
  assert.match(preload, /desktop-shell/);
  assert.match(preload, /capture:sources/);
  assert.match(preload, /local-images:pick-folder/);
  assert.match(preload, /local-images:list/);
  assert.match(main, /desktopCapturer\.getSources/);
  assert.match(main, /LOCAL_IMAGE_EXTENSIONS/);
});

test("image prompt includes the no-label drawing rule", () => {
  const prompt = fs.readFileSync(path.join(__dirname, "..", "js", "ai-prompt.js"), "utf8");
  assert.match(prompt, /문자, 숫자, 단위, 수식, 기호, 라벨, 로고, 워터마크, 지시선과 화살표/);
  assert.match(prompt, /buildDiscussionPrompt/);
  assert.match(prompt, /imagegen 이미지 생성 도구를 정확히 1회 호출한다/);
  assert.doesNotMatch(prompt, /docs\//);
});

test("AI panel auto-connects, shows progress, and filters image-generation events", () => {
  const panel = fs.readFileSync(path.join(__dirname, "..", "js", "ai-panel.js"), "utf8");
  const events = fs.readFileSync(path.join(__dirname, "..", "js", "ai-events.js"), "utf8");
  const markup = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const styles = fs.readFileSync(path.join(__dirname, "..", "css", "ai-panel.css"), "utf8");
  const examLibrary = fs.readFileSync(path.join(__dirname, "..", "js", "exam-library.js"), "utf8") + fs.readFileSync(path.join(__dirname, "..", "js", "unified-library-ui.js"), "utf8");
  const imageLibrary = fs.readFileSync(path.join(__dirname, "..", "js", "parts-library.js"), "utf8");
  assert.match(panel, /5e\.aiConversationId/);
  assert.match(panel, /desktop\.start\(\)/);
  assert.match(panel, /desktop\.models\(\)/);
  assert.match(panel, /model: modelSelect\.value/);
  assert.match(panel, /effort: effortSelect\.value/);
  assert.match(panel, /serviceTier: speedSelect\.value/);
  assert.match(panel, /loadAccountOverview/);
  assert.match(panel, /addTokenFooter/);
  assert.match(panel, /영역 코멘트/);
  assert.match(panel, /미리보기 축소/);
  assert.match(panel, /미리보기 확대/);
  assert.match(panel, /수정 요청 영역 지정/);
  assert.match(panel, /pointerdown/);
  assert.match(panel, /openComparison/);
  assert.match(panel, /attachments\.push/);
  assert.match(panel, /캔버스로 출력/);
  assert.match(panel, /이미지가 완성되었습니다/);
  assert.doesNotMatch(examLibrary, /prompt:\s*"이 기출문제 이미지를 참고하여/);
  assert.doesNotMatch(imageLibrary, /prompt:\s*"이 참고 이미지의 핵심 구조와 비율은 유지하고/);
  assert.match(examLibrary, /unifiedLibraryTransfer\(/);
  assert.match(examLibrary, /5e:library-closed/);
  assert.match(panel, /setGenerating\(true/);
  assert.match(panel, /parseAiEvent/);
  assert.match(events, /item\?\.type === "imageGeneration"/);
  assert.match(events, /item\?\.type === "agentMessage"/);
  assert.match(events, /item\.phase === "commentary"/);
  assert.match(events, /imageDataUrl/);
  assert.match(events, /thread\/tokenUsage\/updated/);
  assert.match(markup, /data-ai-reference-search/);
  assert.match(markup, /자료 라이브러리에서 찾기/);
  assert.match(panel, /openCaptureCrop/);
  assert.match(markup, /파일에서 추가/);
  assert.match(markup, /작업 취소/);
  assert.match(markup, /data-ai-chat-send/);
  assert.match(markup, /data-ai-mode="diagram"/);
  assert.match(markup, />그림형<\/button>/);
  assert.ok(markup.includes(`data-release-version>v${require("../package.json").version}`));
  assert.doesNotMatch(markup, /업데이트 2026\.08\.09/);
  assert.match(panel, /openCaptureCrop/);
  assert.match(panel, /references = \[\]/);
  assert.match(panel, /openPdfReferencePicker/);
  assert.match(panel, /클립보드 이미지/);
  assert.match(markup, /data-ai-speed/);
  assert.match(markup, /자료 라이브러리에서 찾기/);
  assert.match(markup, /data-ai-compare/);
  assert.match(panel, /captureButton\.onclick/);
  assert.match(markup, /파일에서 원본 이미지 추가/);
  assert.match(markup, /multiple/);
  assert.ok(
    markup.includes('class="ai-original-pane"') || (markup.includes('ai-original-pane') && markup.includes('ai-result-pane')),
    "original and generated results have separate comparison panes",
  );
  assert.match(styles, /grid-template-areas: "results conversation"/);
  assert.match(styles, /\.ai-status\[data-kind="ok"\].*var\(--accent/);
});
