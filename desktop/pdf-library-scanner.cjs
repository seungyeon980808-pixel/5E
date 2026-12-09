const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const MAX_PDF_BYTES = 256 * 1024 * 1024;
const MAX_IMAGE_BYTES = 64 * 1024 * 1024;
const READ_CHUNK_BYTES = 1024 * 1024;
const PDF_SIGNATURE = Buffer.from("%PDF-", "ascii");

const IMAGE_MIME_TYPES = Object.freeze({
  ".bmp": "image/bmp",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
});

class PdfLibraryScanError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "PdfLibraryScanError";
    this.code = code;
  }
}

function assertActive(signal) {
  if (signal?.aborted) {
    throw new PdfLibraryScanError("PDF_LIBRARY_CANCELLED", "PDF folder scan was cancelled.");
  }
}

function tooLargeError(size, maxBytes) {
  const error = new PdfLibraryScanError("PDF_LIBRARY_TOO_LARGE", `Library file exceeds the ${maxBytes}-byte limit.`);
  error.size = size;
  error.maxBytes = maxBytes;
  return error;
}

function isPathInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function hasPdfSignature(bytes) {
  return bytes.byteLength >= PDF_SIGNATURE.byteLength
    && Buffer.from(bytes.buffer, bytes.byteOffset, PDF_SIGNATURE.byteLength).equals(PDF_SIGNATURE);
}

async function readFileBounded(filePath, options) {
  assertActive(options.signal);
  const initial = await fs.promises.stat(filePath);
  if (initial.size > options.maxBytes) throw tooLargeError(initial.size, options.maxBytes);
  const handle = await fs.promises.open(filePath, "r");
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      assertActive(options.signal);
      const remainingWithSentinel = options.maxBytes - total + 1;
      const buffer = Buffer.allocUnsafe(Math.min(READ_CHUNK_BYTES, remainingWithSentinel));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > options.maxBytes) throw tooLargeError(total, options.maxBytes);
      chunks.push(buffer.subarray(0, bytesRead));
      await options.onChunk?.({ bytesRead, total });
    }
    return Buffer.concat(chunks, total);
  } finally {
    await handle.close();
  }
}

async function fileDigest(filePath, signal, maxBytes, readFile, expectedPdf) {
  assertActive(signal);
  if (!readFile) return streamDigest(filePath, signal, maxBytes, expectedPdf);
  const bytes = await readFile(filePath, { signal });
  assertActive(signal);
  if (bytes.byteLength > maxBytes) throw tooLargeError(bytes.byteLength, maxBytes);
  if (expectedPdf && !hasPdfSignature(bytes)) {
    throw new PdfLibraryScanError("PDF_LIBRARY_INVALID_PDF", "Library PDF does not have a valid PDF signature.");
  }
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

// 12-10: 파일 전체를 메모리에 모은 뒤 해시하던 것을, 1MB씩 읽으며 바로 해시한다(동시에 여러 파일을 읽어도 메모리가 쌓이지 않게).
// 크기 한도·PDF 머리 검사·취소는 readFileBounded와 같다.
async function streamDigest(filePath, signal, maxBytes, expectedPdf) {
  const initial = await fs.promises.stat(filePath);
  if (initial.size > maxBytes) throw tooLargeError(initial.size, maxBytes);
  const handle = await fs.promises.open(filePath, "r");
  const hash = crypto.createHash("sha256");
  const head = [];
  let headBytes = 0;
  let total = 0;
  try {
    const buffer = Buffer.allocUnsafe(READ_CHUNK_BYTES);
    while (true) {
      assertActive(signal);
      const length = Math.min(READ_CHUNK_BYTES, maxBytes - total + 1);
      const { bytesRead } = await handle.read(buffer, 0, length, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) throw tooLargeError(total, maxBytes);
      const chunk = buffer.subarray(0, bytesRead);
      if (headBytes < PDF_SIGNATURE.byteLength) {
        const take = Buffer.from(chunk.subarray(0, PDF_SIGNATURE.byteLength - headBytes));
        head.push(take);
        headBytes += take.byteLength;
      }
      hash.update(chunk);
    }
  } finally {
    await handle.close();
  }
  assertActive(signal);
  if (expectedPdf && !hasPdfSignature(Buffer.concat(head, headBytes))) {
    throw new PdfLibraryScanError("PDF_LIBRARY_INVALID_PDF", "Library PDF does not have a valid PDF signature.");
  }
  return hash.digest("hex");
}

// 12-10: 한 폴더 안 파일의 해시를 몇 개씩 동시에 계산한다. 결과는 원래 순서대로 처리해 경고·진행 순서는 그대로다.
const DIGEST_CONCURRENCY = 4;
async function mapLimited(items, limit, run) {
  const results = new Array(items.length);
  let next = 0;
  let failure = null;
  const worker = async () => {
    while (failure === null && next < items.length) {
      const index = next++;
      try { results[index] = await run(items[index]); }
      catch (error) { failure ??= { error }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failure) throw failure.error;
  return results;
}

async function scanPdfFolder(options) {
  const root = await fs.promises.realpath(options.root);
  const rootStat = await fs.promises.stat(root);
  if (!rootStat.isDirectory()) {
    throw new PdfLibraryScanError("PDF_LIBRARY_FOLDER", "The connected PDF path is not a folder.");
  }
  const documents = [];
  const images = [];
  const folders = [];
  const warnings = [];
  const pending = [root];
  let scanned = 0;
  while (pending.length > 0) {
    assertActive(options.signal);
    const folder = pending.pop();
    const folderRelativePath = path.relative(root, folder).split(path.sep).join("/");
    const folderRecord = {
      relativePath: folderRelativePath,
      name: folderRelativePath ? path.basename(folder) : path.basename(root) || root,
      documentCount: 0,
      imageCount: 0,
      excludedDocumentCount: 0,
      excludedImageCount: 0,
    };
    folders.push(folderRecord);
    const entries = await fs.promises.readdir(folder, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
    const jobs = [];
    for (const entry of entries) {
      assertActive(options.signal);
      if (entry.isSymbolicLink()) continue;
      const candidate = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        const realFolder = await fs.promises.realpath(candidate);
        if (isPathInside(root, realFolder)) pending.push(realFolder);
        continue;
      }
      if (!entry.isFile()) continue;
      const extension = path.extname(entry.name).toLowerCase();
      if (extension !== ".pdf" && !IMAGE_MIME_TYPES[extension]) continue;
      const included = !options.shouldInclude || options.shouldInclude(folderRelativePath);
      if (extension === ".pdf") {
        folderRecord.documentCount += 1;
        if (!included) folderRecord.excludedDocumentCount += 1;
      } else {
        folderRecord.imageCount += 1;
        if (!included) folderRecord.excludedImageCount += 1;
      }
      if (!included) continue;
      jobs.push({ candidate, extension });
    }
    const outcomes = await mapLimited(jobs, DIGEST_CONCURRENCY, async ({ candidate, extension }) => {
      assertActive(options.signal);
      const realFile = await fs.promises.realpath(candidate);
      if (!isPathInside(root, realFile)) return null;
      const stat = await fs.promises.stat(realFile);
      const relativePath = path.relative(root, realFile).split(path.sep).join("/");
      const kind = IMAGE_MIME_TYPES[extension] ? "image" : "pdf";
      const maxBytes = kind === "image" ? MAX_IMAGE_BYTES : MAX_PDF_BYTES;
      if (stat.size > maxBytes) {
        return { warning: { code: "PDF_LIBRARY_TOO_LARGE", kind, relativePath, size: stat.size, maxBytes } };
      }
      try {
        const previous = options.previousRecords?.get(relativePath);
        const unchanged = previous && previous.size === stat.size && previous.modifiedAt === stat.mtimeMs
          && typeof previous.version === "string" && /^[a-f0-9]{64}$/u.test(previous.version);
        const version = unchanged ? previous.version
          : await fileDigest(realFile, options.signal, maxBytes, options.readFile, kind === "pdf");
        return { realFile, stat, relativePath, extension, version };
      } catch (error) {
        if (error?.code !== "PDF_LIBRARY_TOO_LARGE" && error?.code !== "PDF_LIBRARY_INVALID_PDF") throw error;
        return { warning: error.code === "PDF_LIBRARY_TOO_LARGE"
          ? { code: error.code, kind, relativePath, size: error.size, maxBytes }
          : { code: error.code, kind, relativePath } };
      }
    });
    for (const outcome of outcomes) {
      if (!outcome) continue;
      if (outcome.warning) {
        warnings.push(outcome.warning);
        options.onWarning?.(outcome.warning);
        continue;
      }
      const { realFile, stat, relativePath, extension, version } = outcome;
      if (IMAGE_MIME_TYPES[extension]) {
        images.push({ relativePath, name: path.basename(realFile), size: stat.size, modifiedAt: stat.mtimeMs, version, mimeType: IMAGE_MIME_TYPES[extension] });
        continue;
      }
      scanned += 1;
      documents.push({ relativePath, name: path.basename(realFile), size: stat.size, modifiedAt: stat.mtimeMs, version });
      options.onProgress?.({ scanned, relativePath });
      assertActive(options.signal);
    }
  }
  documents.sort((left, right) => left.relativePath.localeCompare(right.relativePath, "en"));
  images.sort((left, right) => left.relativePath.localeCompare(right.relativePath, "en"));
  folders.sort((left, right) => left.relativePath.localeCompare(right.relativePath, "en"));
  return { root, documents, images, folders, warnings };
}

module.exports = { MAX_IMAGE_BYTES, MAX_PDF_BYTES, PdfLibraryScanError, hasPdfSignature, isPathInside, readFileBounded, scanPdfFolder };
