// 5E 복사(1.7.3): 600 dpi 흰 바탕 PNG를 맥·윈도우 클립보드에 쓴다 — 붙였을 때 물리 크기가 그대로이고, 5E 전용 형식(객체 원본)도 함께.
// Electron 44의 clipboard는 W3C 꼴(write([ClipboardItem]))이라 nativeImage(scaleFactor)를 받지 않는다.
// 'image/png' Blob으로 쓰면 Chromium이 그림을 다시 만들어 PNG의 pHYs(실제 크기)가 사라진다 —
// 맥은 원래 바이트를 그대로 public.png로 쓴다(electron application/osclipboard). 윈도우는 PNG 형식 + 보통 그림(CF_DIB).
const crypto = require("node:crypto");

const MAX_BYTES = 80 * 1024 * 1024;
const MAC_DATA_TYPE = "com.fivee.clip";// 5E 전용 형식(맥 UTI 꼴)
const WEB_DATA_TYPE = "web application/x-5e-clip";// 브라우저·렌더러에서 읽는 이름(clip-copy.js WEB_CLIP_MIME)
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const raw = format => `electron application/osclipboard;format="${format}"`;

function toBuffer(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  return null;
}
// 쓰기 전에 무엇을 쓸지 정한다(검사용으로 나눔).
function clipboardEntries({ png, data }, platform = process.platform) {
  const bytes = toBuffer(png);
  if (!bytes || bytes.length < 33 || bytes.length > MAX_BYTES || !PNG_SIG.every((v, i) => bytes[i] === v)) throw new Error("PNG 그림이 아닙니다.");
  const text = typeof data === "string" && data.length < 40 * 1024 * 1024 ? data : null;
  const entries = {};
  if (platform === "darwin") {
    entries[raw("public.png")] = bytes;
    if (text) entries[raw(MAC_DATA_TYPE)] = Buffer.from(text, "utf8");
  } else {
    entries["image/png"] = bytes;
    entries[raw("PNG")] = bytes;
    if (text) entries[WEB_DATA_TYPE] = Buffer.from(text, "utf8");
  }
  return { entries, sig: crypto.createHash("sha1").update(bytes).digest("hex") };
}

async function writeClipboardImage({ clipboard, ClipboardItem }, request, platform = process.platform) {
  const { entries, sig } = clipboardEntries(request || {}, platform);
  const item = {};
  for (const [type, buf] of Object.entries(entries)) item[type] = new Blob([buf], { type: type === "image/png" ? "image/png" : "application/octet-stream" });
  await clipboard.write([new ClipboardItem(item)]);
  return { ok: true, sig };
}

// 맥 클립보드에 5E 전용 형식이 있으면 그 글(객체 원본)을 돌려준다.
async function readClipData(clipboard) {
  try {
    const items = await clipboard.read();
    for (const entry of items || []) {
      const type = (entry.types || []).find(t => t === WEB_DATA_TYPE || t === raw(MAC_DATA_TYPE));
      if (!type) continue;
      const blob = await entry.getType(type).catch(() => null);
      if (blob && typeof blob.text === "function") return await blob.text();
    }
  } catch { }
  return null;
}

module.exports = { clipboardEntries, writeClipboardImage, readClipData, MAC_DATA_TYPE, WEB_DATA_TYPE };
