// 1.7.3(사용자 11-30 「트레이서로 캡처한 게 안 들어간다」): 맥 클립보드 그림을 어떤 꼴로 두든 읽는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), url = require('node:url');
const { readAnyClipboardImage } = require('./clipboard-read.cjs');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const TIFF = Buffer.from('49492a00', 'hex');
// nativeImage 흉내: TIFF·JPEG 바이트를 PNG로 바꿔 준다
const nativeImage = { createFromBuffer: buf => ({ isEmpty: () => !buf?.length, toPNG: () => Buffer.concat([PNG, Buffer.from('conv')]) }) };
const item = map => ({ types: Object.keys(map), getType: async t => ({ arrayBuffer: async () => { const v = map[t]; return Buffer.isBuffer(v) ? v : Buffer.from(String(v)); } }) });
const board = (...items) => ({ read: async () => items });
const raw = name => `electron application/osclipboard;format="${name}"`;

test('표준 image/png', async () => {
  assert.deepEqual(await readAnyClipboardImage(board(item({ 'image/png': PNG })), nativeImage), PNG);
});
test('맥 원래 이름만 있는 캡처 프로그램(Tracer: Apple PNG·TIFF·파일 링크)', async () => {
  const got = await readAnyClipboardImage(board(item({ 'text/uri-list': 'file:///없는/파일.png', [raw('Apple PNG pasteboard type')]: PNG, [raw('NeXT TIFF v4.0 pasteboard type')]: TIFF })), nativeImage);
  assert.deepEqual(got, PNG);
});
test('TIFF만 있으면 PNG로 바꿔 읽는다', async () => {
  const got = await readAnyClipboardImage(board(item({ [raw('public.tiff')]: TIFF })), nativeImage);
  assert.equal(got.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
});
test('그림 파일 링크만 있으면 그 파일을 읽는다(Finder에서 파일 ⌘C)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '5e-clip-')), file = path.join(dir, '캡처.png');
  fs.writeFileSync(file, PNG);
  try { assert.deepEqual(await readAnyClipboardImage(board(item({ 'text/uri-list': url.pathToFileURL(file).href })), nativeImage), PNG); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('그림이 아닌 것(글·그림 아닌 파일)은 null', async () => {
  assert.equal(await readAnyClipboardImage(board(item({ 'text/plain': '글' })), nativeImage), null);
  assert.equal(await readAnyClipboardImage(board(item({ 'text/uri-list': 'file:///tmp/문서.pdf' })), nativeImage), null);
});
