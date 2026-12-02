// PATHFIX(11-20): codex 실행 파일 찾기(desktop/codex-binary.cjs) — Finder 실행처럼 PATH가 최소일 때도 찾는지.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createCodexResolver, classifyCodexSpawnError, CODEX_ERROR_CODES, compareVersionsDesc } = require("./codex-binary.cjs");

const MIN_PATH = "/usr/bin:/bin:/usr/sbin:/sbin";
function sandbox(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "5e-codex-bin-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const exe = (rel) => { const file = path.join(root, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, "#!/bin/sh\n"); fs.chmodSync(file, 0o755); return file; };
  return { root, exe };
}
const noShell = (calls = []) => (file, args, options, callback) => { calls.push({ file, args, options }); callback(Object.assign(new Error("no shell"), { code: 1 }), "", ""); };

test("최소 PATH에서도 알려진 폴더(~/.local/bin 등)에서 찾는다", { skip: process.platform === "win32" }, async t => {
  const { root, exe } = sandbox(t);
  const file = exe(".local/bin/codex");
  const resolver = createCodexResolver({ systemDirs: [], caskRoots: [], platform: "darwin", env: { PATH: MIN_PATH }, homedir: root, execFileImpl: noShell() });
  const found = await resolver.resolve();
  assert.equal(found.path, file);
  assert.equal(found.via, "known-dir");
  const launch = await resolver.invocation(["app-server", "--stdio"]);
  assert.equal(launch.file, file);
  assert.deepEqual(launch.args, ["app-server", "--stdio"]);
  assert.ok(launch.options.env.PATH.split(":")[0] === path.dirname(file), "codex 폴더를 PATH 맨 앞에 붙인다");
  assert.ok(launch.options.env.PATH.endsWith(MIN_PATH));
});

test("지금 PATH에 있으면 그것을 먼저, 설정 override가 있으면 그것을 가장 먼저", { skip: process.platform === "win32" }, async t => {
  const { root, exe } = sandbox(t);
  const onPath = exe("bin-a/codex"); exe(".local/bin/codex");
  const resolver = createCodexResolver({ systemDirs: [], caskRoots: [], platform: "darwin", env: { PATH: `${path.dirname(onPath)}:${MIN_PATH}` }, homedir: root, execFileImpl: noShell() });
  assert.equal((await resolver.resolve()).via, "path");
  const override = exe("custom/codex");
  const settingsFile = path.join(root, "settings", "codex-path.json");
  fs.mkdirSync(path.dirname(settingsFile)); fs.writeFileSync(settingsFile, JSON.stringify({ override }));
  const withSettings = createCodexResolver({ systemDirs: [], caskRoots: [], platform: "darwin", env: { PATH: `${path.dirname(onPath)}:${MIN_PATH}` }, homedir: root, settingsFile, execFileImpl: noShell() });
  const found = await withSettings.resolve();
  assert.equal(found.path, override); assert.equal(found.via, "settings-override");
  assert.equal(JSON.parse(fs.readFileSync(settingsFile, "utf8")).lastFound, override, "찾은 경로를 남긴다");
});

test("로그인 셸: 마지막 줄의 절대 경로만 받고, 3초 제한·잡음·별칭은 버린다", { skip: process.platform === "win32" }, async t => {
  const { root, exe } = sandbox(t);
  const file = exe("odd/place/codex");
  const calls = [];
  const shell = (out) => (f, args, options, callback) => { calls.push({ f, args, options }); callback(null, out, ""); };
  const ok = createCodexResolver({ systemDirs: [], caskRoots: [], platform: "darwin", env: { PATH: MIN_PATH, SHELL: "/bin/zsh" }, homedir: root, execFileImpl: shell(`welcome!\n${file}\n`) });
  const found = await ok.resolve();
  assert.equal(found.path, file); assert.equal(found.via, "login-shell");
  assert.deepEqual(calls[0].args, ["-ilc", "command -v codex"]);
  assert.equal(calls[0].options.timeout, 3000);
  const alias = createCodexResolver({ systemDirs: [], caskRoots: [], platform: "darwin", env: { PATH: MIN_PATH, SHELL: "/bin/zsh" }, homedir: root, execFileImpl: shell("codex: aliased to npx codex\n") });
  assert.equal(await alias.resolve(), null);
});

test("못 찾으면 [CODEX_NOT_FOUND]로 spawn 전에 멈추고, 다시 찾기(force)로 새로 설치한 것을 찾는다", { skip: process.platform === "win32" }, async t => {
  const { root, exe } = sandbox(t);
  const logs = [];
  const resolver = createCodexResolver({ systemDirs: [], caskRoots: [], platform: "darwin", env: { PATH: MIN_PATH }, homedir: root, execFileImpl: noShell(), log: entry => logs.push(entry) });
  await assert.rejects(resolver.invocation(["login"]), error => error.code === CODEX_ERROR_CODES.NOT_FOUND && /^\[CODEX_NOT_FOUND\] /.test(error.message));
  assert.ok(logs.some(entry => entry.event === "codex-resolve" && entry.ok === false), "못 찾은 것도 기록한다");
  const file = exe(".local/bin/codex");
  resolver.invalidate();
  assert.equal((await resolver.resolve({ force: true })).path, file);
});

test("검사 스위치 FIVE_E_CODEX_PATH는 그것만 본다(없는 경로면 이 맥의 codex가 있어도 못 찾음)", { skip: process.platform === "win32" }, async t => {
  const { root, exe } = sandbox(t);
  exe(".local/bin/codex");
  const resolver = createCodexResolver({ systemDirs: [], caskRoots: [], platform: "darwin", env: { PATH: MIN_PATH, FIVE_E_CODEX_PATH: path.join(root, "missing", "codex") }, homedir: root, execFileImpl: noShell() });
  assert.equal(await resolver.resolve(), null);
});

test("nvm 판은 최신 버전부터 본다", () => {
  assert.deepEqual(["v18.2.0", "v22.1.0", "v20.11.1"].sort(compareVersionsDesc), ["v22.1.0", "v20.11.1", "v18.2.0"]);
});

test("윈도우: .cmd는 cmd /d /s /c 로 감싸고, .exe는 바로 띄운다", () => {
  const resolver = createCodexResolver({ platform: "win32", env: { PATH: "", ComSpec: "C:\\Windows\\System32\\cmd.exe" }, homedir: "C:\\Users\\박 선생", execFileImpl: noShell() });
  const cmd = resolver.invocationFor({ path: "C:\\Users\\박 선생\\AppData\\Roaming\\npm\\codex.cmd", kind: "cmd" }, ["app-server", "--stdio"]);
  assert.equal(cmd.file, "C:\\Windows\\System32\\cmd.exe");
  assert.deepEqual(cmd.args, ["/d", "/s", "/c", "\"\"C:\\Users\\박 선생\\AppData\\Roaming\\npm\\codex.cmd\" app-server --stdio\""]);
  assert.equal(cmd.options.windowsVerbatimArguments, true);
  const exe = resolver.invocationFor({ path: "C:\\Tools\\codex.exe", kind: "exe" }, ["login"]);
  assert.equal(exe.file, "C:\\Tools\\codex.exe");
  assert.deepEqual(exe.args, ["login"]);
  assert.ok(String(exe.options.env.Path || exe.options.env.PATH).toLowerCase().startsWith("c:\\tools"));
});

// 12-03(밤샘 미확인 → 확인): codex.cmd(npm 설치)는 안에서 그냥 「node」를 부른다. cmd.exe는 이름만 주면 작업 폴더부터 찾으므로
// .5e를 두 번 눌러 연 그 파일 폴더(작업 폴더)에 놓인 가짜 node.exe·node.cmd가 실행될 수 있었다. codex는 믿는 폴더(홈)에서 띄우고,
// 작업 폴더를 찾지 않게(NoDefaultCurrentDirectoryInExePath) 하며, PATH의 상대 항목(.)과 믿지 않는 폴더는 뺀다.
test("윈도우: codex는 두 번 눌러 연 파일 폴더가 아니라 홈에서 뜨고, 작업 폴더의 가짜 node를 찾지 않는다", () => {
  const planted = "C:\\Users\\teacher\\Downloads\\받은자료";
  const env = { PATH: `C:\\Windows;.;${planted};C:\\Program Files\\nodejs`, ComSpec: "C:\\Windows\\System32\\cmd.exe", SystemRoot: "C:\\Windows" };
  const resolver = createCodexResolver({ platform: "win32", env, homedir: "C:\\Users\\teacher", execFileImpl: noShell(), untrustedDirs: () => [planted] });
  for (const resolved of [{ path: "C:\\Users\\teacher\\AppData\\Roaming\\npm\\codex.cmd", kind: "cmd" }, { path: "C:\\Tools\\codex.exe", kind: "exe" }]) {
    const launch = resolver.invocationFor(resolved, ["app-server", "--stdio"]);
    assert.equal(launch.options.cwd, "C:\\Users\\teacher", "믿는 폴더(홈)에서 띄운다");
    assert.equal(launch.options.env.NoDefaultCurrentDirectoryInExePath, "1", "cmd.exe가 작업 폴더에서 node를 찾지 않게");
    const parts = String(launch.options.env.Path || launch.options.env.PATH).split(";");
    assert.ok(!parts.includes("."), `PATH의 상대 항목은 뺀다: ${parts}`);
    assert.ok(!parts.some(dir => dir.toLowerCase() === planted.toLowerCase()), "열어 본 파일 폴더는 PATH에서 뺀다");
    assert.ok(parts.includes("C:\\Program Files\\nodejs"), "진짜 node 폴더는 남긴다");
  }
});

test("실행 실패 분류: ENOENT·윈도우 「인식되지 않음」은 CODEX_NOT_FOUND, 그 밖은 CODEX_SPAWN_FAILED", () => {
  assert.equal(classifyCodexSpawnError(Object.assign(new Error("spawn codex ENOENT"), { code: "ENOENT" })).code, CODEX_ERROR_CODES.NOT_FOUND);
  assert.equal(classifyCodexSpawnError(new Error("x"), "'codex' is not recognized as an internal or external command").code, CODEX_ERROR_CODES.NOT_FOUND);
  assert.equal(classifyCodexSpawnError(Object.assign(new Error("EACCES"), { code: "EACCES" })).code, CODEX_ERROR_CODES.SPAWN_FAILED);
});

// 11-22: 윈도우 공식 설치(install.ps1) 위치와, 켜 둔 5E가 설치 뒤 바뀐 사용자 PATH를 다시 읽는지.
const winFs = files => ({
  statSync: file => { if (files.some(f => f.toLowerCase() === String(file).toLowerCase())) return { isFile: () => true }; throw Object.assign(new Error("ENOENT"), { code: "ENOENT" }); },
  accessSync: () => {}, readdirSync: () => [], existsSync: () => true, readFileSync: () => { throw new Error("none"); }, writeFileSync: () => {}, mkdirSync: () => {},
});
test("윈도우: 공식 설치 위치 …\\OpenAI\\Codex\\bin\\codex.exe를 알려진 폴더로 찾는다", async () => {
  const exe = "C:\\Users\\t\\AppData\\Local\\Programs\\OpenAI\\Codex\\bin\\codex.exe";
  const resolver = createCodexResolver({ platform: "win32", env: { PATH: "", LOCALAPPDATA: "C:\\Users\\t\\AppData\\Local", PATHEXT: ".EXE;.CMD" }, homedir: "C:\\Users\\t", fsImpl: winFs([exe]), execFileImpl: noShell() });
  const found = await resolver.resolve();
  assert.equal(found?.path, exe);
  assert.equal(found?.via, "known-dir");
});
test("윈도우: 켤 때 PATH에 없던 폴더도 레지스트리의 지금 사용자 PATH(%변수% 풀기)에서 찾는다 — 다시 켜지 않아도 됨", async () => {
  const exe = "D:\\Tools\\codex-new\\codex.exe";
  const calls = [];
  const execFileImpl = (file, args, options, callback) => {
    calls.push({ file, args });
    if (/reg/i.test(file) && args[1] === "HKCU\\Environment") return callback(null, "\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    %TOOLS%\\codex-new;C:\\Other\r\n\r\n", "");
    callback(Object.assign(new Error("none"), { code: 1 }), "", "");
  };
  const resolver = createCodexResolver({ platform: "win32", env: { PATH: "C:\\Windows", TOOLS: "D:\\Tools", SystemRoot: "C:\\Windows", PATHEXT: ".EXE" }, homedir: "C:\\Users\\t", fsImpl: winFs([exe]), execFileImpl });
  const found = await resolver.resolve();
  assert.equal(found?.path, exe);
  assert.equal(found?.via, "registry-path");
  assert.ok(calls.some(c => /reg\.exe$/i.test(c.file)));
});

// 1.7.3 밤샘 점검: 윈도우 콘솔 출력·PATH 항목
test("윈도우: reg.exe 출력이 CP949여도 한글 사용자 폴더의 codex를 찾는다", async () => {
  const exe = "C:\\Users\\홍길동\\tools\\codex.exe";
  const cp949 = Buffer.concat([Buffer.from("\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_SZ    C:\\Users\\"), Buffer.from([0xC8, 0xAB, 0xB1, 0xE6, 0xB5, 0xBF]), Buffer.from("\\tools\r\n\r\n")]);
  const seen = [];
  const execFileImpl = (file, args, options, callback) => {
    seen.push(options?.encoding);
    if (/reg/i.test(file) && args[1] === "HKCU\\Environment") return callback(null, cp949, Buffer.alloc(0));
    callback(Object.assign(new Error("none"), { code: 1 }), Buffer.alloc(0), Buffer.alloc(0));
  };
  const resolver = createCodexResolver({ platform: "win32", env: { PATH: "C:\\Windows", SystemRoot: "C:\\Windows", PATHEXT: ".EXE" }, homedir: "C:\\Users\\t", fsImpl: winFs([exe]), execFileImpl });
  const found = await resolver.resolve();
  assert.equal(found?.path, exe);
  assert.ok(seen.every(encoding => encoding === "buffer"), "윈도우 콘솔 출력은 바이트로 받는다");
});
test("윈도우: 따옴표·공백으로 감싼 PATH 항목도 본다", async () => {
  const exe = "C:\\Program Files\\nodejs\\codex.cmd";
  const resolver = createCodexResolver({ platform: "win32", env: { PATH: ' "C:\\Program Files\\nodejs" ;C:\\Windows', PATHEXT: ".EXE;.CMD" }, homedir: "C:\\Users\\t", fsImpl: winFs([exe]), execFileImpl: noShell() });
  const found = await resolver.resolve();
  assert.equal(found?.path, exe);
  assert.equal(found?.via, "path");
});
test("cmd 종료 코드 9009(명령 없음)는 글자가 깨져도 CODEX_NOT_FOUND", () => {
  assert.equal(classifyCodexSpawnError(Object.assign(new Error("Command failed"), { code: 9009 }), "\ufffd\ufffd").code, CODEX_ERROR_CODES.NOT_FOUND);
});

// F213: \uc708\ub3c4\uc6b0\uc5d0\uc11c .5e\ub97c \ub450 \ubc88 \ub20c\ub7ec \uc5f4\uba74 \uc571\uc758 \uc791\uc5c5 \ud3f4\ub354\uac00 \uadf8 \ud30c\uc77c\uc758 \ud3f4\ub354\uac00 \ub41c\ub2e4. \uadf8\ub0e5 `where codex`\ub294 \uc791\uc5c5 \ud3f4\ub354\ubd80\ud130 \ucc3e\uc73c\ubbc0\ub85c
// \ubc1b\uc740 \uc790\ub8cc \ud3f4\ub354\uc5d0 \ub07c\uc6cc \ub123\uc740 codex.cmd\ub97c \uc9d1\uc5b4 \uc2e4\ud589\ud560 \uc218 \uc788\uc5c8\ub2e4.
const PLANTED_DIR = "C:\\Users\\teacher\\Downloads\\\ubc1b\uc740\uc790\ub8cc";
const PLANTED = `${PLANTED_DIR}\\codex.cmd`;
// where.exe \ud749\ub0b4(\uc708\ub3c4\uc6b0 \ubb38\uc11c \uae30\uc900): \uc774\ub984\ub9cc \uc8fc\uba74 \u300c\uc791\uc5c5 \ud3f4\ub354 \u2192 PATH\u300d, `$PATH:\uc774\ub984`\uc774\uba74 PATH\ub9cc \ucc3e\ub294\ub2e4. cwd\ub97c \uc548 \uc8fc\uba74 \uc571\uc758 \uc791\uc5c5 \ud3f4\ub354\uc5d0\uc11c \ub3c8\ub2e4.
const fakeWhere = ({ appCwd, files, env, calls = [] }) => (file, args, options, callback) => {
  const none = () => callback(Object.assign(new Error("none"), { code: 1 }), Buffer.alloc(0), Buffer.alloc(0));
  if (!/where(\.exe)?$/i.test(file)) return none();
  calls.push({ args, cwd: options?.cwd });
  const cwd = options?.cwd || appCwd;
  const pathOnly = /^\$PATH:/i.test(args[0]);
  const name = args[0].replace(/^\$PATH:/i, "");
  const dirs = [...(pathOnly ? [] : [cwd]), ...String(env.PATH || "").split(";").filter(Boolean).map(dir => path.win32.resolve(cwd, dir))];
  const hits = dirs.flatMap(dir => [".exe", ".cmd"].map(ext => path.win32.join(dir, name + ext))).filter(hit => files.some(f => f.toLowerCase() === hit.toLowerCase()));
  return hits.length ? callback(null, Buffer.from(`${hits.join("\r\n")}\r\n`), Buffer.alloc(0)) : none();
};
const winFsWithSettings = (files, settings, writes = []) => ({
  ...winFs(files),
  readFileSync: () => JSON.stringify(settings),
  writeFileSync: (file, text) => { writes.push(JSON.parse(text)); },
});
test("\uc708\ub3c4\uc6b0: \uc791\uc5c5 \ud3f4\ub354(\ub450 \ubc88 \ub20c\ub7ec \uc5f0 .5e\uc758 \ud3f4\ub354)\uc5d0 \ub193\uc778 codex\ub294 where\ub85c \uc9d1\uc9c0 \uc54a\ub294\ub2e4 \u2014 PATH\ub9cc \ucc3e\ub294\ub2e4 (F213)", async () => {
  const env = { PATH: "C:\\Windows;.", SystemRoot: "C:\\Windows", PATHEXT: ".EXE;.CMD" };
  const calls = [], writes = [];
  const resolver = createCodexResolver({ platform: "win32", env, homedir: "C:\\Users\\teacher", settingsFile: "C:\\Users\\teacher\\AppData\\Roaming\\5e\\codex-path.json",
    fsImpl: winFsWithSettings([PLANTED], {}, writes), execFileImpl: fakeWhere({ appCwd: PLANTED_DIR, files: [PLANTED], env, calls }), untrustedDirs: () => [] });
  assert.equal(await resolver.resolve(), null, "\ubc1b\uc740 \uc790\ub8cc \ud3f4\ub354\uc758 codex.cmd\ub97c \ucc3e\uc740 \uac83\uc73c\ub85c \uce58\uc9c0 \uc54a\ub294\ub2e4");
  assert.deepEqual(calls, [{ args: ["$PATH:codex"], cwd: "C:\\Windows\\System32" }], "PATH\ub9cc \ucc3e\uace0, PATH\uc758 \uc0c1\ub300 \ud56d\ubaa9(.)\uc774 \uc791\uc5c5 \ud3f4\ub354\ub85c \ud480\ub9ac\uc9c0 \uc54a\uac8c \uc2dc\uc2a4\ud15c \ud3f4\ub354\uc5d0\uc11c \ub3c8\ub2e4");
  assert.deepEqual(writes, [], "\uc9c0\ub09c\ubc88\uc5d0 \ucc3e\uc740 \uacbd\ub85c\ub85c \ub0a8\uae30\uc9c0\ub3c4 \uc54a\ub294\ub2e4");
});
test("\uc708\ub3c4\uc6b0: where\uac00 \ub3cc\ub824\uc918\ub3c4, \uc9c0\ub09c\ubc88 \uae30\ub85d(lastFound)\uc5d0 \ub0a8\uc544 \uc788\uc5b4\ub3c4 \uc791\uc5c5 \ud3f4\ub354\u00b7\uc5f0 \ud30c\uc77c \ud3f4\ub354\uc758 codex\ub294 \ubc1b\uc9c0 \uc54a\ub294\ub2e4 (F213)", async () => {
  const env = { PATH: "C:\\Windows", SystemRoot: "C:\\Windows", PATHEXT: ".EXE;.CMD" };
  const whereSaysPlanted = (file, args, options, callback) => /where/i.test(file)
    ? callback(null, Buffer.from(`${PLANTED}\r\n`), Buffer.alloc(0)) : callback(Object.assign(new Error("none"), { code: 1 }), Buffer.alloc(0), Buffer.alloc(0));
  const make = (settings, untrustedDirs) => createCodexResolver({ platform: "win32", env, homedir: "C:\\Users\\teacher", settingsFile: "C:\\settings\\codex-path.json",
    fsImpl: winFsWithSettings([PLANTED], settings), execFileImpl: whereSaysPlanted, untrustedDirs });
  // \ub300\uc18c\ubb38\uc790\u00b7\ub05d\uc758 \uc5ed\uc2ac\ub798\uc2dc\uac00 \ub2ec\ub77c\ub3c4 \uac19\uc740 \ud3f4\ub354\ub85c \ubcf8\ub2e4.
  assert.equal(await make({}, () => ["c:\\users\\TEACHER\\downloads\\\ubc1b\uc740\uc790\ub8cc\\"]).resolve(), null);
  assert.equal(await make({ lastFound: PLANTED }, () => [PLANTED_DIR]).resolve(), null, "\uc608\uc804\uc5d0 \uc9d1\uc5b4 \ub454 \uae30\ub85d\ub3c4 \uc4f0\uc9c0 \uc54a\ub294\ub2e4");
  // \uadf8 \ud3f4\ub354\uac00 \uc791\uc5c5 \ud3f4\ub354\u00b7\uc5f0 \ud30c\uc77c \ud3f4\ub354\uac00 \uc544\ub2d0 \ub54c\uc758 \uc9c0\ub09c\ubc88 \uae30\ub85d\uc740 \uc608\uc804\ucc98\ub7fc \uc4f4\ub2e4.
  const kept = await make({ lastFound: PLANTED }, () => ["C:\\Elsewhere"]).resolve();
  assert.equal(kept?.via, "last-found");
});
test("\uc708\ub3c4\uc6b0: PATH \uc548\uc5d0\uc11c where\uac00 \ucc3e\uc740 codex\ub294 \uacc4\uc18d \ubc1b\ub294\ub2e4", async () => {
  const exe = "D:\\Tools\\codex.exe";
  const env = { PATH: "C:\\Windows", SystemRoot: "C:\\Windows", PATHEXT: ".EXE;.CMD" };
  const whereSays = (file, args, options, callback) => /where/i.test(file)
    ? callback(null, Buffer.from(`${exe}\r\n`), Buffer.alloc(0)) : callback(Object.assign(new Error("none"), { code: 1 }), Buffer.alloc(0), Buffer.alloc(0));
  const resolver = createCodexResolver({ platform: "win32", env, homedir: "C:\\Users\\t", fsImpl: winFs([exe]), execFileImpl: whereSays, untrustedDirs: () => [PLANTED_DIR] });
  const found = await resolver.resolve();
  assert.equal(found?.path, exe);
  assert.equal(found?.via, "where");
});
test("앱은 작업 폴더와 두 번 눌러 연 .5e의 폴더를 믿지 않는 폴더로 넘긴다 (F213)", () => {
  const main = fs.readFileSync(path.join(__dirname, "main.cjs"), "utf8");
  const call = main.slice(main.indexOf("createCodexResolver({"), main.indexOf("function codexInvocation"));
  assert.match(call, /untrustedDirs: \(\) => \[process\.cwd\(\), \.\.\.[^\n]*projectPathsFromArgv\(process\.argv\)[^\n]*path\.dirname/);
});
