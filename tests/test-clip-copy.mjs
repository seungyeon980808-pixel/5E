// 1.7.3 5E 복사 하나로(clip-copy.js): 600 dpi 크기·24MP 상한, 실제 크기(pHYs), 5E 전용 형식 왕복, ⌥V 열기(⇧⌘V 없음), 설치판 쓰기 형식.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const clip = await import('../js/clip-copy.js');
const view = await import('../js/clipboard-view.js');
const require = createRequire(import.meta.url);
const desktop = require('../desktop/clipboard-write.cjs');

// 1×1 흰 PNG
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64'));

test('벡터는 600 dpi로 그린다: 50×30mm → 1181×709', () => {
  const s = clip.clipRasterSize({ widthMm: 50, heightMm: 30 });
  assert.equal(s.width, 1181); assert.equal(s.height, 709);
  assert.ok(Math.abs(s.dpi - 600) < 1);
  assert.equal(s.widthMm, 50);
});

test('약 24MP를 넘으면 줄이되 물리 크기는 그대로다(dpi가 낮아짐)', () => {
  const s = clip.clipRasterSize({ widthMm: 400, heightMm: 300 });// 600dpi면 9449×7087 ≈ 67MP
  assert.ok(s.width * s.height <= 24e6 + s.width + s.height, `${s.width}×${s.height}`);
  assert.ok(s.width * s.height > 23.5e6);
  assert.ok(s.dpi < 600 && s.dpi > 350);
  assert.ok(Math.abs(s.width / s.dpi * 25.4 - 400) < 0.2, '가로 400mm 유지');
  assert.equal(s.widthMm, 400);
});

test('래스터는 원래 화소보다 키우지 않고, 크기를 모르면 300 dpi로 본다', () => {
  const s = clip.clipRasterSize({ widthMm: 100, heightMm: 50, nativeW: 1000, nativeH: 500 });
  assert.equal(s.width, 1000); assert.equal(s.height, 500);
  assert.ok(Math.abs(s.dpi - 254) < 1);
  const u = clip.clipRasterSize({ nativeW: 600, nativeH: 300 });
  assert.equal(u.width, 600); assert.ok(Math.abs(u.widthMm - 50.8) < 0.01);
  assert.equal(clip.clipRasterSize({}), null);
});

test('PNG에 실제 크기(pHYs)를 적고 읽는다 — 두 번 적어도 하나만 남는다', () => {
  assert.equal(clip.readPngDpi(PNG), null);
  const a = clip.writePngDpi(PNG, 600);
  assert.equal(a.length, PNG.length + 21);
  assert.ok(Math.abs(clip.readPngDpi(a).x - 600) < 0.05);
  const b = clip.writePngDpi(a, 300);
  assert.equal(b.length, PNG.length + 21);
  assert.ok(Math.abs(clip.readPngDpi(b).y - 300) < 0.05);
  // PNG가 아니면 그대로
  const junk = Uint8Array.from([1, 2, 3]);
  assert.equal(clip.writePngDpi(junk, 600), junk);
});

test('5E 전용 형식: 객체 원본·크기가 왕복하고, 다른 글은 받지 않는다', () => {
  const objects = [{ id: 'a', type: 'ellipse', x: 1, y: 2, w: 3, h: 4 }];
  const text = clip.encodeClipData({ objects, widthMm: 24.3, heightMm: 23.1, name: '원', from: '5E_image' });
  const back = clip.decodeClipData(text);
  assert.deepEqual(back.objects, objects);
  assert.equal(back.widthMm, 24.3); assert.equal(back.name, '원'); assert.equal(back.from, '5E_image');
  assert.equal(clip.decodeClipData('{"format":"other","version":1}'), null);
  assert.equal(clip.decodeClipData('not json'), null);
  assert.equal(clip.decodeClipData(clip.encodeClipData({ objects: [] })).objects, null);
});

test('5E가 방금 쓴 그림을 붙이면 객체로 — 창을 떠나면(무효) 그림으로', () => {
  const data = { items: [{ kind: 'file', type: 'image/png' }], types: ['Files'] };
  clip.rememberOwnCopy({ objects: [{ id: 'o', type: 'rect' }], ref: 'c1' });
  assert.deepEqual(clip.ownObjectsForPaste(data), { objects: [{ id: 'o', type: 'rect' }], clipRef: 'c1' });
  assert.equal(clip.ownObjectsForPaste({ items: [{ kind: 'string', type: 'text/plain' }], types: ['text/plain'] }), null, '그림이 없으면 아님');
  clip.forgetOwnCopy();
  assert.equal(clip.ownObjectsForPaste(data), null);
  clip.rememberOwnCopy({ objects: null });
  assert.equal(clip.ownObjectsForPaste(data), null, '객체 없는 복사(그림만)는 그림으로');
});

test('⌥V(윈도우 Alt+V)로 연다 — ⇧⌘V·⌘V·⌥C는 아니다', () => {
  assert.equal(view.isOpenClipKey({ altKey: true, code: 'KeyV', key: '√' }), true);
  assert.equal(view.isOpenClipKey({ altKey: true, code: 'KeyV', key: 'v' }), true);
  assert.equal(view.isOpenClipKey({ metaKey: true, shiftKey: true, code: 'KeyV', key: 'V' }), false);
  assert.equal(view.isOpenClipKey({ ctrlKey: true, shiftKey: true, code: 'KeyV', key: 'V' }), false);
  assert.equal(view.isOpenClipKey({ metaKey: true, code: 'KeyV', key: 'v' }), false);
  assert.equal(view.isOpenClipKey({ altKey: true, code: 'KeyC', key: 'ç' }), false);
  assert.equal(view.isOpenClipKey({ altKey: true, shiftKey: true, code: 'KeyV', key: 'V' }), false);
});

test('1.7.3: 여는 단축키를 ⚙에서 바꿀 수 있다(⌃V · ⌥⌘V · 끔) — 바꾸면 ⌥V는 열지 않는다', () => {
  const saved = globalThis.localStorage, mem = new Map();
  globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)) };
  try {
    const ids = view.CLIP_OPEN_KEYS.map(([k]) => k);
    assert.ok(ids.includes('alt') && ids.includes('off'));
    if (ids.includes('ctrl')) {
      mem.set('fivee-clip-key', 'ctrl');
      assert.equal(view.isOpenClipKey({ ctrlKey: true, code: 'KeyV', key: 'v' }), true);
      assert.equal(view.isOpenClipKey({ altKey: true, code: 'KeyV', key: '√' }), false);
      assert.equal(view.clipOpenKey(), '⌃V');
      mem.set('fivee-clip-key', 'altcmd');
      assert.equal(view.isOpenClipKey({ altKey: true, metaKey: true, code: 'KeyV', key: '√' }), true);
      assert.equal(view.isOpenClipKey({ metaKey: true, code: 'KeyV', key: 'v' }), false);
    }
    mem.set('fivee-clip-key', 'off');
    assert.equal(view.clipOpenKey(), '');
    assert.equal(view.isOpenClipKey({ altKey: true, code: 'KeyV', key: '√' }), false);
    mem.set('fivee-clip-key', '이상한 값');
    assert.equal(view.clipOpenKeyId(), 'alt');
  } finally { if (saved === undefined) delete globalThis.localStorage; else globalThis.localStorage = saved; }
});

test('⇧⌘V는 클립보드 코드에서 없앴다(하네스 포함, 12-11 A04: 여는 키는 ⌥V 하나)', () => {
  for (const f of ['../js/clipboard-view.js', '../js/main.js', '../js/clip-copy.js', '../js/editor-clipboard.js', '../js/harness-workspace.js', '../assets/harness/app.js']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.ok(!/clipKey\(["']⇧⌘V["']\)|harnessKey|e\.shiftKey&&!e\.altKey&&\(?e\.code==='KeyV'|[^!]e\.shiftKey && !e\.altKey && \(e\.code === 'KeyV'/.test(src), `${f}에 ⇧⌘V가 남음`);
  }
  const html = readFileSync(new URL('../assets/harness/index.html', import.meta.url), 'utf8');
  assert.ok(!html.includes('⇧⌘V'), '하네스 화면에 ⇧⌘V 안내가 남음');
});

test('설치판 쓰기: 맥은 PNG 바이트를 그대로(public.png) + 5E 형식, 윈도우는 PNG + 웹 형식', () => {
  const png = clip.writePngDpi(PNG, 600);
  const mac = desktop.clipboardEntries({ png, data: '{"format":"5e-clip"}' }, 'darwin');
  const macKeys = Object.keys(mac.entries);
  assert.deepEqual(macKeys, ['electron application/osclipboard;format="public.png"', `electron application/osclipboard;format="${desktop.MAC_DATA_TYPE}"`]);
  assert.ok(Buffer.compare(mac.entries[macKeys[0]], Buffer.from(png)) === 0, 'pHYs가 든 바이트 그대로');
  assert.match(mac.sig, /^[0-9a-f]{40}$/);
  const win = desktop.clipboardEntries({ png, data: '{"format":"5e-clip"}' }, 'win32');
  assert.ok(win.entries['image/png'] && win.entries[desktop.WEB_DATA_TYPE]);
  assert.equal(win.sig, mac.sig);
  assert.throws(() => desktop.clipboardEntries({ png: Uint8Array.from([1, 2, 3]) }, 'darwin'), /PNG/);
});

test('설치판 쓰기는 ClipboardItem 하나로 한 번에 쓴다', async () => {
  const written = [];
  class Item { constructor(o) { this.o = o; } }
  const r = await desktop.writeClipboardImage({ clipboard: { write: async list => written.push(...list) }, ClipboardItem: Item }, { png: clip.writePngDpi(PNG, 600), data: 'x' }, 'darwin');
  assert.equal(r.ok, true);
  assert.equal(written.length, 1);
  assert.equal(Object.keys(written[0].o).length, 2);
});
