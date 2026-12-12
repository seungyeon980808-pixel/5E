const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "tests", "suite-manifest.json"), "utf8"));
const desktop = fs.readdirSync(__dirname)
  .filter((name) => name.endsWith(".test.cjs"))
  .sort()
  .map((name) => path.join("desktop", name));
const unit = manifest.unit.map((entry) => entry.path);
const files = [...new Set([...desktop, ...unit])];

if (process.argv.includes("--list")) {
  console.log(JSON.stringify({ desktop, unit, files, deferred: manifest.deferred }, null, 2));
  process.exit(0);
}
try { require("../tests/helpers/test-runtime.cjs").assertTestRuntime(); }
catch (error) { console.error(error.message); process.exit(1); }
if (files.length === 0) throw new Error("No unit tests were discovered");
// 11-29: 작업 폴더에 꾸러미가 없으면 상위 폴더의 오래된 꾸러미를 집어 「Cannot find module」 실패가 여러 개 섞였다(이 맥에서만 실패 8개).
// 검사를 돌리기 전에 package.json의 꾸러미가 이 작업 폴더에서 찾아지는지 먼저 보고, 빠졌으면 한 줄로 알리고 멈춘다.
const nmRaw = path.join(root, "node_modules");
const nmDir = fs.existsSync(nmRaw) ? fs.realpathSync(nmRaw) : nmRaw;
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const missing = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((name) => {
  try {
    const resolved = require.resolve(`${name}/package.json`, { paths: [root] });
    return !resolved.startsWith(nmDir + path.sep) && !resolved.startsWith(nmRaw + path.sep);
  } catch { return true; }
});
if (missing.length) {
  console.error(`이 작업 폴더에 꾸러미가 없습니다(${missing.join(", ")}). 먼저 \`npm ci\`를 실행하세요.`);
  process.exit(1);
}

console.log(`Unit suites (${files.length}); deferred mapped suites (${manifest.deferred.length})`);
for (const file of files) console.log(`  ${file}`);
const environment = { ...process.env };
delete environment.NODE_TEST_CONTEXT;
const result = spawnSync(process.execPath, ["--test", ...files], {
  cwd: root,
  stdio: "inherit",
  env: environment,
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
