"use strict";
// 1.7.3(사용자 11-30 「트레이서로 캡처한 게 안 들어간다」): 캡처 프로그램마다 그림을 두는 꼴이 다르다 —
// 표준 image/png 말고도 맥 원래 이름(public.png·Apple PNG·TIFF·JPEG)이나 파일 링크(file://…png)로만 두는 프로그램이 있다(Tracer: 파일 링크 + Apple PNG + TIFF).
// Electron 44의 clipboard.read()는 이런 것을 「electron application/osclipboard;format="…"」로 준다 — 그것까지 차례로 본다.
const RAW_IMAGE_FORMATS = ["public.png", "Apple PNG pasteboard type", "public.tiff", "NeXT TIFF v4.0 pasteboard type", "public.jpeg", "public.heic", "com.compuserve.gif", "com.microsoft.bmp"];
const IMAGE_FILE = /\.(png|jpe?g|tiff?|gif|bmp|webp|heic)$/i;
async function readAnyClipboardImage(clipboard, nativeImage) {
  const items = await clipboard.read().catch(() => []);
  const toPng = buf => { if (!buf?.length) return null; if (buf[0] === 0x89 && buf[1] === 0x50) return buf; const img = nativeImage.createFromBuffer(buf); return img.isEmpty() ? null : img.toPNG(); };
  const bytesOf = async (item, type) => { const blob = await item.getType(type).catch(() => null); return blob && typeof blob.arrayBuffer === "function" ? Buffer.from(await blob.arrayBuffer()) : null; };
  for (const item of items || []) {
    const types = item.types || [];
    // ① 표준 이름
    const std = types.includes("image/png") ? "image/png" : types.find(t => /^image\//.test(t));
    if (std) { const png = toPng(await bytesOf(item, std)); if (png) return png; }
    // ② 맥 원래 이름(electron application/osclipboard;format="…")
    for (const name of RAW_IMAGE_FORMATS) {
      const type = types.find(t => t.endsWith(`format="${name}"`)); if (!type) continue;
      const png = toPng(await bytesOf(item, type)); if (png) return png;
    }
    // ③ 그림 파일 링크(Finder에서 파일 ⌘C, 파일로 저장하는 캡처 프로그램)
    if (types.includes("text/uri-list")) {
      const text = String(await bytesOf(item, "text/uri-list") || "");
      for (const line of text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("#"))) {
        try { const file = require("node:url").fileURLToPath(line); if (!IMAGE_FILE.test(file)) continue;
          const stat = require("node:fs").statSync(file); if (!stat.isFile() || stat.size > 40 * 1024 * 1024) continue;
          const png = toPng(require("node:fs").readFileSync(file)); if (png) return png; } catch { }
      }
    }
  }
  return null;
}

module.exports = { readAnyClipboardImage, RAW_IMAGE_FORMATS, IMAGE_FILE };
