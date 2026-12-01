const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function deferred() { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return { promise, resolve, reject }; }
// 1.7.3: copyPngToClipboard는 5E 복사 하나(clip-copy.js copyToClipboard)로 간다 — 그 자리에서 바로 부르고(Safari), 그림은 Promise로 넘긴다.
function clipboardFixture({ unsupported = false, encodeFails = false } = {}) {
  const source = fs.readFileSync(require.resolve('../js/svg-export.js'), 'utf8');
  const code = source.slice(source.indexOf('export async function copyPngToClipboard('), source.indexOf('\nexport async function exportPng(')).replace('export async function', 'async function');
  const font = deferred(), calls = [], original = { objects: [{ text: '원래 라벨' }] }, copies = [];
  let rasterSnapshot;
  const ctx = vm.createContext({ structuredClone, window: {}, navigator: { clipboard: unsupported ? null : { write() {} } }, ClipboardItem: class {},
    CLIP_DPI: 600, clipRasterSize: ({ dpi }) => ({ dpi }), exportRegion: () => ({ x: 0, y: 0, w: 50, h: 30 }),
    ensureEmbeddedFonts: () => font.promise,
    rasterizeExportCanvas: async (snapshot, o) => { calls.push('raster'); rasterSnapshot = snapshot; if (encodeFails) throw new Error('PNG encoding failed'); return { canvas: { o } }; },
    copyToClipboard: opts => { calls.push('write'); copies.push(opts); return opts.canvas.then(() => ({ ok: true }), error => ({ ok: false, error })); },
  });
  vm.runInContext(code, ctx);
  return { copy: () => ctx.copyPngToClipboard({ get: () => original }), font, calls, copies, original, snapshot: () => rasterSnapshot };
}
test('PNG write begins in the gesture before fonts finish; copied labels use the release snapshot', {timeout:5000}, async () => {
  const f = clipboardFixture(), result = f.copy();
  assert.deepEqual(f.calls, ['write']);
  assert.equal(f.copies[0].widthMm, 50); assert.equal(f.copies[0].heightMm, 30);
  f.original.objects[0].text = '복사 후 편집';
  f.font.resolve();
  assert.equal(await result, true);
  assert.equal(f.snapshot().objects[0].text, '원래 라벨');
});
test('unsupported clipboard returns false without rendering', {timeout:5000}, async () => {
  const f = clipboardFixture({ unsupported: true });
  assert.equal(await f.copy(), false); assert.deepEqual(f.calls, []);
});
test('failed PNG encoding reports failure rather than a copied image', {timeout:5000}, async () => {
  const f = clipboardFixture({ encodeFails: true }), result = f.copy();
  f.font.resolve(); assert.equal(await result, false);
});

// 1.7.3(사용자 12-01): 빠른 캡처는 자르기 도구의 상자 「복사」로 합쳤다.
//   · 머리줄 빠른 캡처 단추는 숨긴다. ⌥C는 「자르기 · 상자」를 켜 달라는 5e:crop-box-request를 보낸다(cut-tool.js가 받는다).
//   · copyVisibleRegion = 상자 막대 「복사」 — 보이는 그대로 600dpi로, 동작 안에서 바로 클립보드 쓰기를 시작한다.
class Element {
  constructor() { this.events = new Map(); this.style = {}; this.attrs = {}; this.hidden = false; }
  addEventListener(name, fn) { const list=this.events.get(name)||[]; list.push(fn); this.events.set(name,list); }
  setAttribute(key,value) { this.attrs[key]=value; }
  emit(name, values = {}) { const event={ defaultPrevented:false, preventDefault(){ this.defaultPrevented=true; }, ...values }; for(const fn of [...(this.events.get(name)||[])])fn(event); return event; }
}
function captureFixture({ withButton = true } = {}) {
  const code=fs.readFileSync(require.resolve('../js/quick-capture.js'),'utf8').replace(/^import .*;\n/gm,'').replace(/export function/g,'function');
  const button=withButton?new Element():null,win=new Element(),copied=[],rendered=[],requests=[];
  win.dispatchEvent=event=>{requests.push(event.type);};
  const ctx=vm.createContext({document:{getElementById:id=>id==='quick-capture-btn'?button:null},window:win,structuredClone,
    CustomEvent:class { constructor(type){ this.type=type; } },
    blocksCanvasShortcut:event=>!!event.blocked,shortcutKey:event=>(event.code||'').replace('Key','').toLowerCase(),
    clipRasterSize:({widthMm,heightMm})=>({dpi:600,widthMm,heightMm}),ensureEmbeddedFonts:async()=>{},
    rasterizeExportCanvas:async(snap,o)=>{rendered.push({snap,o});return {canvas:{}};},
    copyToClipboard:opts=>{copied.push(opts);return opts.canvas.then(()=>({ok:true}));},
  });
  vm.runInContext(code,ctx);
  return {ctx,button,win,copied,rendered,requests};
}
test('initQuickCapture hides the old header button (folded into the crop box copy)', () => {
  const f=captureFixture();f.ctx.initQuickCapture();
  assert.equal(f.button.hidden,true);assert.equal(f.button.style.display,'none');assert.equal(f.button.attrs['aria-hidden'],'true');
  assert.doesNotThrow(()=>captureFixture({withButton:false}).ctx.initQuickCapture());
});
test('Option+C uses the physical key even when its character is ç, asks for the crop box and respects blocks', () => {
  const f=captureFixture();f.ctx.initQuickCapture();const shortcut={altKey:true,code:'KeyC',key:'ç'};
  f.win.emit('keydown',{...shortcut,blocked:true});assert.deepEqual(f.requests,[]);
  for (const extra of [{shiftKey:true},{metaKey:true},{ctrlKey:true},{repeat:true}]) f.win.emit('keydown',{...shortcut,...extra});
  f.win.emit('keydown',{altKey:true,code:'KeyX',key:'≈'});
  assert.deepEqual(f.requests,[]);
  const event=f.win.emit('keydown',shortcut);
  assert.deepEqual(f.requests,['5e:crop-box-request']);assert.equal(event.defaultPrevented,true);
});
test('copyVisibleRegion starts the clipboard write in the gesture and rasterizes the visible region at 600dpi', {timeout:5000}, async () => {
  const f=captureFixture();
  const doc={objects:[{text:'원래 라벨'}],undoStack:[1],redoStack:[2]};
  const sourceRect={left:100,top:100,width:300,height:200};
  const result=f.ctx.copyVisibleRegion({get:()=>doc},{x:0,y:4,w:30,h:20},sourceRect);
  assert.equal(f.copied.length,1);
  assert.equal(f.copied[0].widthMm,30);assert.equal(f.copied[0].heightMm,20);assert.equal(f.copied[0].sourceRect,sourceRect);
  assert.equal(f.copied[0].from,'5E_image');
  doc.objects[0].text='복사 후 편집';
  assert.deepEqual(JSON.parse(JSON.stringify(await result)),{ok:true});
  assert.equal(f.rendered.length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(f.rendered[0].o)),{dpi:600,bounds:{x:0,y:4,w:30,h:20},options:{includeReferenceImages:true}});
  assert.equal(f.rendered[0].snap.objects[0].text,'원래 라벨');
  assert.equal('undoStack' in f.rendered[0].snap,false);assert.equal('redoStack' in f.rendered[0].snap,false);
});
