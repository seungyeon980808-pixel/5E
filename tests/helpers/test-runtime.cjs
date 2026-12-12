const fs = require("node:fs");
const path = require("node:path");
const { engines } = require("../../package.json");

// 검사 환경은 저장소의 Node 지원 범위를 따르고, 안내에는 자동 검사의 고정 버전을 쓴다.
function assertTestRuntime(version = process.versions.node) {
  const range = /^>=(\d+)\.(\d+)\.(\d+) <(\d+)$/.exec(engines.node);
  if (!range) throw new Error(`검사 실행기의 Node 지원 범위를 확인하세요 (${engines.node}).`);
  const [, major, minor, patch, limit] = range.map(Number);
  const [a, b, c] = version.split(".").map(Number);
  if (a < limit && (a > major || (a === major && (b > minor || (b === minor && c >= patch))))) return;
  const pinned = fs.readFileSync(path.resolve(__dirname, "../../.nvmrc"), "utf8").trim();
  throw new Error(`현재 Node ${version}은 검사 지원 범위(${engines.node}) 밖입니다. .nvmrc의 Node ${pinned}로 전환한 뒤 다시 실행하세요.`);
}

module.exports = { assertTestRuntime };
