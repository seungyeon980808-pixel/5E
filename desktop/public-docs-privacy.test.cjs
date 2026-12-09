// 공개 저장소에 개인 정보가 들어가지 않게 막는 검사(1.7.1, 12-02 F206·F216에서 저장소 추적 파일 전체로 넓힘).
// git이 추적하는 글자 파일 전체(바이너리·node_modules·vendor·남의 부품 그림 제외)에서
// 개인 컴퓨터 절대 경로, 클라우드 드라이브 경로, 이메일 주소를 찾으면 실패한다.
// 예시는 `/Users/<사용자>/…`, `~/…`, `$HOME/…`처럼 일반 표기로 쓴다. 규칙: docs/dev/README.md 「문서 쓰는 규칙」, AGENTS.md 「공개 저장소 주의」.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const SELF = path.relative(root, __filename).split(path.sep).join("/");

// 남이 만든 것이라 우리가 고칠 수 없는 곳: 내려받은 꾸러미, 들여온 라이브러리, 부품 그림 메타데이터(저작자 연락처),
// 꾸러미 잠금 파일(저작자 이메일), 공개 소프트웨어 저작권 표시(credits.html). 이 검사 파일은 검사 예시를 담고 있어 뺀다.
const SKIP = [
  /(^|\/)node_modules\//,
  /(^|\/)vendor\//,
  /^assets\/parts-library\//,
  /(^|\/)package-lock\.json$/,
];
const EMAIL_SKIP_FILES = new Set(["credits.html"]);
// 검사·예시용으로 지어낸 계정 이름(실제 사람이 아님).
const FAKE_USERS = new Set(["someone", "t", "teacher", "user", "사용자", "홍길동", "박", "사용자이름이긴선생님"]);

const RULES = [
  { name: "맥 개인 경로", pattern: /\/Users\/(?!<|…|\.\.\.|\*|\$)([^/\s`'"),\]]+)\//g, user: 1 },
  { name: "윈도우 개인 경로", pattern: /[A-Za-z]:\\+Users\\+(?!<|…|%)([^\\\s`'"),;\]]+)/g, user: 1 },
  { name: "리눅스 개인 경로", pattern: /\/home\/(?!<|…|\$)([a-z][^/\s`'")\]]*)\//g, user: 1 },
  { name: "클라우드 드라이브 경로", pattern: /GoogleDrive-[^/\s]+|CloudStorage\/(?!<)/g },
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// 이메일처럼 보이지만 괜찮은 것: 자동 서명·예시 주소(예약된 예시 도메인)
const EMAIL_OK = [/^noreply@/i, /@users\.noreply\.github\.com$/i, /@example\.(com|org|net)$/i, /\.(example|invalid|test)$/i];

function trackedFiles() {
  try {
    return execFileSync("git", ["ls-files", "-z"], { cwd: root, maxBuffer: 1 << 28 }).toString("utf8").split("\0").filter(Boolean);
  } catch {
    // git이 없는 곳(압축본 등): 저장소 폴더를 직접 훑는다.
    const out = [];
    const walk = dir => {
      for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const rel = dir ? `${dir}/${entry.name}` : entry.name;
        if (entry.isDirectory()) { if (entry.name !== ".git" && entry.name !== "node_modules" && entry.name !== ".omo") walk(rel); }
        else if (entry.name !== ".git") out.push(rel);
      }
    };
    walk("");
    return out;
  }
}

function textFiles() {
  return trackedFiles().filter(rel => rel !== SELF && !SKIP.some(re => re.test(rel))).flatMap(rel => {
    let bytes;
    try { bytes = fs.readFileSync(path.join(root, rel)); } catch { return []; }
    if (bytes.subarray(0, 8000).includes(0)) return []; // 바이너리
    return [{ rel, text: bytes.toString("utf8") }];
  });
}

function scan(files) {
  const found = [];
  for (const { rel, text } of files) {
    const lines = text.split("\n");
    lines.forEach((line, i) => {
      for (const rule of RULES) {
        for (const m of line.matchAll(rule.pattern)) {
          if (rule.user && FAKE_USERS.has(m[rule.user])) continue;
          found.push(`${rel}:${i + 1} ${rule.name}: ${m[0]}`);
        }
      }
      if (EMAIL_SKIP_FILES.has(path.basename(rel))) return;
      for (const m of line.matchAll(EMAIL)) {
        if (line.slice(Math.max(0, m.index - 3), m.index) === "://") continue; // 주소 안 사용자 칸(https://a@b) 검사 예시
        if (!EMAIL_OK.some(ok => ok.test(m[0]))) found.push(`${rel}:${i + 1} 이메일: ${m[0]}`);
      }
    });
  }
  return found;
}

test("저장소 추적 파일 전체에 개인 경로·드라이브 경로·이메일이 없다", () => {
  const files = textFiles();
  assert.ok(files.length > 200, "검사할 파일을 찾지 못함");
  assert.ok(files.some(f => f.rel === "README.md") && files.some(f => f.rel.startsWith("tests/")) && files.some(f => f.rel.startsWith("tools/")),
    "문서뿐 아니라 tests/·tools/ 등 저장소 전체를 본다");
  const found = scan(files);
  assert.deepEqual(found, [], `공개 저장소 파일에 개인 정보가 있습니다(AGENTS.md 「공개 저장소 주의」):\n${found.join("\n")}`);
});

test("검사 규칙이 실제로 잡아낸다", () => {
  const sample = {
    rel: "sample.cjs",
    text: [
      "경로 /Users/realname/Desktop/x",
      "경로 C:\\Users\\realname\\x",
      "드라이브 GoogleDrive-a@b.com/내 드라이브",
      "드라이브 $HOME/Library/CloudStorage/GoogleDrive-x/y",
      "메일 someone@school.kr",
      "괜찮음 `/Users/…` 예시, noreply@anthropic.com, `/Users/<계정>/`, /Users/someone/, C:\\Users\\홍길동, https://secret@demo.workers.dev, qa@example.invalid",
      "괜찮음 $HOME/Library/CloudStorage/<내 드라이브>/…",
    ].join("\n"),
  };
  const found = scan([sample]).map(s => s.replace(/^[^ ]+ /, ""));
  assert.equal(found.filter(s => s.startsWith("맥 개인 경로")).length, 1);
  assert.equal(found.filter(s => s.startsWith("윈도우 개인 경로")).length, 1);
  assert.equal(found.filter(s => s.startsWith("클라우드 드라이브 경로")).length, 3);
  assert.ok(found.some(s => s === "이메일: someone@school.kr"));
  assert.ok(!found.some(s => s.includes("noreply") || s.includes("example.invalid") || s.includes("demo.workers.dev")));
  assert.equal(found.length, 7, found.join("\n"));
});
