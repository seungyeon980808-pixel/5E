#!/usr/bin/env node
// 12-03 F214: 맥 새 판 파일(zip·dmg)에 5E 서명 파일(<파일>.sig)을 만든다. 앱(desktop/app-updater.cjs)은 이 서명을
// 앱 안 공개 열쇠(desktop/update-signing-key.pub.pem)로 확인한 뒤에만 「준비됨」으로 둔다.
//
//   열쇠 한 쌍 만들기(처음 한 번, 사람이 직접):
//     node scripts/sign-update-assets.cjs --generate <저장소 밖 폴더>
//     → <폴더>/5e-update-signing.key(개인 열쇠, 저장소·드라이브에 넣지 않음) + desktop/update-signing-key.pub.pem(공개 열쇠, 커밋)
//     개인 열쇠 글은 GitHub 저장소 비밀값 FIVE_E_UPDATE_SIGNING_KEY로 넣는다(릴리스 작업 흐름이 읽음).
//   서명하기(릴리스 때):
//     FIVE_E_UPDATE_SIGNING_KEY="<PEM 글>" node scripts/sign-update-assets.cjs <파일 폴더> [--require]
//     (또는 FIVE_E_UPDATE_SIGNING_KEY_FILE=<개인 열쇠 파일>). 열쇠가 없으면 알리고 넘어간다(--require면 실패).
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { updateSignatureMessage } = require("../desktop/app-updater.cjs");

const PUBLIC_KEY_FILE = path.join(__dirname, "..", "desktop", "update-signing-key.pub.pem");

function sha512File(file) {
  const hash = crypto.createHash("sha512");
  const fd = fs.openSync(file, "r");
  try {
    const buffer = Buffer.alloc(8 * 1024 * 1024);
    let read;
    while ((read = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, read));
  } finally { fs.closeSync(fd); }
  return hash.digest("hex");
}

function signFile(file, privateKey) {
  const name = path.basename(file);
  const signature = crypto.sign(null, Buffer.from(updateSignatureMessage(name, sha512File(file))), privateKey).toString("base64");
  fs.writeFileSync(`${file}.sig`, `${signature}\n`);
  return `${file}.sig`;
}

function generate(outDir) {
  const repoRoot = path.resolve(__dirname, "..");
  const target = path.resolve(outDir);
  if (target === repoRoot || target.startsWith(repoRoot + path.sep)) throw new Error("개인 열쇠는 저장소 밖 폴더에 둡니다.");
  fs.mkdirSync(target, { recursive: true });
  const keyFile = path.join(target, "5e-update-signing.key");
  if (fs.existsSync(keyFile)) throw new Error(`이미 열쇠가 있습니다: ${keyFile}`);
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  fs.writeFileSync(keyFile, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  fs.writeFileSync(PUBLIC_KEY_FILE, publicKey.export({ type: "spki", format: "pem" }));
  console.log(`개인 열쇠: ${keyFile}`);
  console.log(`공개 열쇠: ${path.relative(repoRoot, PUBLIC_KEY_FILE)} (커밋)`);
}

function main(argv) {
  if (argv[0] === "--generate") { generate(argv[1] || ""); return 0; }
  const folder = argv.find((arg) => !arg.startsWith("--"));
  const required = argv.includes("--require");
  if (!folder) { console.error("사용: node scripts/sign-update-assets.cjs <파일 폴더> [--require] | --generate <폴더>"); return 2; }
  let pem = process.env.FIVE_E_UPDATE_SIGNING_KEY || "";
  if (!pem && process.env.FIVE_E_UPDATE_SIGNING_KEY_FILE) pem = fs.readFileSync(process.env.FIVE_E_UPDATE_SIGNING_KEY_FILE, "utf8");
  if (!pem.trim()) {
    console.warn("::warning::업데이트 서명 열쇠가 없어 .sig를 만들지 않았습니다 — 이 판으로의 맥 앱 안 업데이트는 검사에서 막힙니다(릴리스 페이지에서 직접 받기).");
    return required ? 1 : 0;
  }
  const privateKey = crypto.createPrivateKey(pem);
  // 앱에 든 공개 열쇠와 짝이 맞는지 먼저 본다 — 틀린 열쇠로 서명하면 모든 사용자의 업데이트가 막힌다.
  const bundled = fs.existsSync(PUBLIC_KEY_FILE) ? fs.readFileSync(PUBLIC_KEY_FILE, "utf8") : "";
  const derived = crypto.createPublicKey(privateKey).export({ type: "spki", format: "pem" });
  if (!bundled || bundled.trim() !== String(derived).trim()) { console.error("개인 열쇠가 desktop/update-signing-key.pub.pem과 짝이 아닙니다."); return 1; }
  const files = fs.readdirSync(folder).filter((name) => /\.(zip|dmg)$/i.test(name)).map((name) => path.join(folder, name));
  if (!files.length) { console.warn("서명할 zip·dmg가 없습니다."); return required ? 1 : 0; }
  for (const file of files) console.log(`서명: ${path.basename(signFile(file, privateKey))}`);
  return 0;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(error.message || error); process.exitCode = 1; }
}
module.exports = { signFile, sha512File };
