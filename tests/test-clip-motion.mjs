// 12-14 클립보드 캡처 모션 검증:
// - 긴 스캔선(.cbs-scan) 제거 → 짧은 얇은선 찰칵(.cbs-flash)
// - 찰칵 효과 · 이동 효과 독립 설정 및 4조합 동작 검증
// - 별도 모듈(js/clip-motion-prefs.js)의 #clip-motion-settings 두 토글 자동/수동 삽입 검증
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import {
  CLIP_FLASH_KEY,
  CLIP_FLY_KEY,
  CLIP_MOTION_EVENT,
  CLIP_MOTION_TOGGLES,
  clipFlashOn,
  setClipFlashOn,
  clipFlyOn,
  setClipFlyOn,
  getClipMotionPrefs,
  mountClipMotionSettings,
  installClipMotionSettings,
} from '../js/clip-motion-prefs.js';

import { runClipCopyMotion } from '../js/clipboard-view.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const css = await readFile(resolve(root, 'css/clipboard-strip.css'), 'utf8');
const viewJs = await readFile(resolve(root, 'js/clipboard-view.js'), 'utf8');

function withMockEnv(fn) {
  const prevStorage = globalThis.localStorage;
  const prevWin = globalThis.window;
  const prevObserver = globalThis.MutationObserver;
  const mem = new Map();
  const listeners = new Map();
  const dispatched = [];
  globalThis.localStorage = {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
  };
  globalThis.window = {
    addEventListener: (type, cb) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(cb);
    },
    removeEventListener: (type, cb) => listeners.get(type)?.delete(cb),
    dispatchEvent: ev => {
      dispatched.push(ev);
      for (const cb of listeners.get(ev.type) || []) cb(ev);
      return true;
    },
  };
  const restore = () => {
    if (prevStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevStorage;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevObserver === undefined) delete globalThis.MutationObserver; else globalThis.MutationObserver = prevObserver;
  };
  try {
    const out = fn({ mem, dispatched, listeners });
    if (out && typeof out.then === 'function') return out.finally(restore);
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

function makeSettingsContainer(id = 'clip-motion-settings') {
  let html = '';
  let buttons = [];
  const clickHandlers = [];
  const container = {
    id,
    nodeType: 1,
    dataset: {},
    get innerHTML() { return html; },
    set innerHTML(v) {
      html = String(v);
      buttons = [];
      const re = /aria-checked="(true|false)"[^>]*data-clip-motion="([^"]+)"/g;
      let m;
      while ((m = re.exec(html))) {
        const attrs = new Map([
          ['aria-checked', m[1]],
          ['data-clip-motion', m[2]],
          ['role', 'switch'],
        ]);
        const btn = {
          getAttribute: k => attrs.get(k) ?? null,
          setAttribute: (k, val) => attrs.set(k, String(val)),
          closest: sel => (sel === '[data-clip-motion]' ? btn : null),
        };
        buttons.push(btn);
      }
    },
    querySelectorAll: sel => (sel === '[data-clip-motion]' ? buttons : []),
    contains: el => buttons.includes(el),
    addEventListener: (type, cb) => { if (type === 'click') clickHandlers.push(cb); },
    clickButton(motionId) {
      const btn = buttons.find(b => b.getAttribute('data-clip-motion') === motionId);
      assert.ok(btn, `${motionId} 토글 단추 없음`);
      for (const cb of clickHandlers) cb({ target: btn });
      return btn;
    },
    getButton(motionId) {
      return buttons.find(b => b.getAttribute('data-clip-motion') === motionId) || null;
    },
  };
  return container;
}

// ── 1. CSS·JS 정적 검증: 스캔 제거 + 짧은 얇은선 찰칵 + 이동 효과 독립 ──
test('CSS: 옛 스캔선(.cbs-scan)이 제거되고 .cbs-flash가 1px 얇은선이다', () => {
  assert.ok(!css.includes('.cbs-scan'), '.cbs-scan 스타일이 남아 있음');
  const flashRule = css.slice(css.indexOf('.cbs-flash'), css.indexOf('}', css.indexOf('.cbs-flash')) + 1);
  assert.ok(flashRule.includes('border: 1px solid'), `.cbs-flash에 1px 얇은선 없음: ${flashRule}`);
  assert.ok(flashRule.includes('pointer-events: none'), '.cbs-flash에 pointer-events: none 없음');
});

test('JS: clipboard-view.js에서 스캔선(.cbs-scan)이 제거되고 짧은 찰칵(<=300ms)과 독립 분기를 쓴다', () => {
  assert.ok(!viewJs.includes('cbs-scan'), 'clipboard-view.js에 cbs-scan이 남아 있음');
  assert.ok(viewJs.includes('clipFlashOn()'), 'clipFlashOn() 호출 없음');
  assert.ok(viewJs.includes('clipFlyOn()'), 'clipFlyOn() 호출 없음');
  assert.ok(viewJs.includes('installClipMotionSettings(doc)'), 'installClipMotionSettings(doc) 호출 없음');
  const motionFn = viewJs.slice(viewJs.indexOf('export function runClipCopyMotion'), viewJs.indexOf('if (!doFly)'));
  const durMatch = motionFn.match(/duration:\s*(\d+)/);
  assert.ok(durMatch, '찰칵 애니메이션 duration 없음');
  const dur = Number(durMatch[1]);
  assert.ok(dur > 0 && dur <= 300, `찰칵 시간이 짧아야 함(<=300ms), 실제 ${dur}ms`);
});

// ── 2. 독립 설정 저장 및 4조합 상태 검증 ──
test('기본값은 찰칵·이동 모두 켬이고 4조합이 독립적으로 저장된다', () => {
  withMockEnv(({ mem, dispatched }) => {
    assert.deepEqual(getClipMotionPrefs(), { flash: true, fly: true });
    assert.equal(CLIP_MOTION_TOGGLES.length, 2);
    assert.deepEqual(CLIP_MOTION_TOGGLES.map(t => t.label), ['찰칵 효과', '이동 효과']);

    const combos = [
      [true, true],
      [true, false],
      [false, true],
      [false, false],
    ];
    for (const [flash, fly] of combos) {
      setClipFlashOn(flash);
      setClipFlyOn(fly);
      assert.equal(clipFlashOn(), flash);
      assert.equal(clipFlyOn(), fly);
      assert.deepEqual(getClipMotionPrefs(), { flash, fly });
      assert.equal(mem.get(CLIP_FLASH_KEY), flash ? '1' : '0');
      assert.equal(mem.get(CLIP_FLY_KEY), fly ? '1' : '0');
    }
    assert.ok(dispatched.some(ev => ev.type === CLIP_MOTION_EVENT));
  });
});

// ── 3. #clip-motion-settings 두 토글 삽입 및 클릭 토글 검증 ──
test('mountClipMotionSettings가 #clip-motion-settings에 두 토글을 삽입하고 4조합을 전환한다', () => {
  withMockEnv(() => {
    const container = makeSettingsContainer();
    assert.equal(mountClipMotionSettings(container), true);
    assert.ok(container.innerHTML.includes('찰칵 효과'));
    assert.ok(container.innerHTML.includes('이동 효과'));
    assert.equal(container.getButton('flash').getAttribute('aria-checked'), 'true');
    assert.equal(container.getButton('fly').getAttribute('aria-checked'), 'true');

    // (true, true) → (true, false)
    container.clickButton('fly');
    assert.deepEqual(getClipMotionPrefs(), { flash: true, fly: false });
    assert.equal(container.getButton('flash').getAttribute('aria-checked'), 'true');
    assert.equal(container.getButton('fly').getAttribute('aria-checked'), 'false');

    // (true, false) → (false, false)
    container.clickButton('flash');
    assert.deepEqual(getClipMotionPrefs(), { flash: false, fly: false });
    assert.equal(container.getButton('flash').getAttribute('aria-checked'), 'false');
    assert.equal(container.getButton('fly').getAttribute('aria-checked'), 'false');

    // (false, false) → (false, true)
    container.clickButton('fly');
    assert.deepEqual(getClipMotionPrefs(), { flash: false, fly: true });
    assert.equal(container.getButton('flash').getAttribute('aria-checked'), 'false');
    assert.equal(container.getButton('fly').getAttribute('aria-checked'), 'true');

    // 중복 호출해도 멱등하게 상태만 동기화
    assert.equal(mountClipMotionSettings(container), true);
    assert.equal(container.getButton('flash').getAttribute('aria-checked'), 'false');
    assert.equal(container.getButton('fly').getAttribute('aria-checked'), 'true');
  });
});

// ── 4. settings.js가 나중에 #clip-motion-settings를 삽입할 때 자동 마운트 검증 ──
test('installClipMotionSettings가 동적으로 삽입된 #clip-motion-settings를 감지해 토글을 넣는다', () => {
  withMockEnv(() => {
    let observerCb = null;
    let disconnected = false;
    globalThis.MutationObserver = class MockObserver {
      constructor(cb) { observerCb = cb; }
      observe() {}
      disconnect() { disconnected = true; }
    };
    let currentContainer = null;
    const mockDoc = {
      defaultView: globalThis.window,
      body: {},
      getElementById: id => (id === 'clip-motion-settings' ? currentContainer : null),
      querySelectorAll: sel => (currentContainer ? currentContainer.querySelectorAll(sel) : []),
    };

    const cleanup = installClipMotionSettings(mockDoc);
    assert.ok(typeof observerCb === 'function', 'MutationObserver가 등록되어야 함');

    // 설정 모달이 열리며 #clip-motion-settings를 감싼 래퍼가 삽입된 상황 시뮬레이션
    currentContainer = makeSettingsContainer();
    const modalWrapper = {
      id: 'settings-preferences-overlay',
      nodeType: 1,
      querySelector: sel => (sel === '#clip-motion-settings' ? currentContainer : null),
    };
    observerCb([{ addedNodes: [modalWrapper] }]);

    assert.equal(currentContainer.dataset.clipMotionMounted, '1');
    assert.equal(currentContainer.getButton('flash').getAttribute('aria-checked'), 'true');
    assert.equal(currentContainer.getButton('fly').getAttribute('aria-checked'), 'true');

    // 외부에서 설정을 바꾸면 이벤트로 스위치 UI도 동기화된다
    setClipFlashOn(false);
    assert.equal(currentContainer.getButton('flash').getAttribute('aria-checked'), 'false');
    assert.equal(currentContainer.getButton('fly').getAttribute('aria-checked'), 'true');

    cleanup();
    assert.equal(disconnected, true);
  });
});

// ── 5. runClipCopyMotion 실제 4조합 + reduced/noRect 실행 검증 ──
test('runClipCopyMotion이 찰칵·이동 4조합과 움직임 줄이기·rect 없음을 정확히 실행한다', async () => {
  await withMockEnv(async () => {
    function makeMockDoc() {
      const bodyChildren = [];
      const animations = [];
      const makeEl = tag => {
        const classes = new Set();
        const children = [];
        const el = {
          tagName: tag.toUpperCase(),
          style: {},
          src: '',
          children,
          get className() { return [...classes].join(' '); },
          set className(v) { classes.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) classes.add(c); },
          classList: {
            add: c => classes.add(c),
            contains: c => classes.has(c),
          },
          appendChild: child => { children.push(child); return child; },
          remove: () => {
            const idx = bodyChildren.indexOf(el);
            if (idx >= 0) bodyChildren.splice(idx, 1);
          },
          animate: (keyframes, options) => {
            const anim = { el, keyframes, options, onfinish: null };
            animations.push(anim);
            return anim;
          },
        };
        return el;
      };
      return {
        bodyChildren,
        animations,
        doc: {
          createElement: makeEl,
          body: { appendChild: el => { bodyChildren.push(el); return el; } },
        },
      };
    }

    const rect = { left: 100, top: 200, width: 240, height: 160 };
    const target = { getBoundingClientRect: () => ({ left: 900, top: 20, width: 32, height: 32 }) };

    const cases = [
      { flash: true, fly: true, expectFlash: true, expectFly: true, expectDelay: 140 },
      { flash: true, fly: false, expectFlash: true, expectFly: false, expectDelay: null },
      { flash: false, fly: true, expectFlash: false, expectFly: true, expectDelay: 0 },
      { flash: false, fly: false, expectFlash: false, expectFly: false, expectDelay: null },
    ];

    for (const c of cases) {
      setClipFlashOn(c.flash);
      setClipFlyOn(c.fly);
      const { doc, bodyChildren, animations } = makeMockDoc();
      let popCount = 0;
      const res = runClipCopyMotion({ doc, rect, target, pngPromise: Promise.resolve(null), pop: () => { popCount += 1; } });
      if (res.done) await res.done;

      assert.equal(res.flashed, c.expectFlash);
      assert.equal(res.flew, c.expectFly);

      const flashEl = bodyChildren.find(el => el.classList.contains('cbs-flash'));
      const ghostEl = bodyChildren.find(el => el.classList.contains('cbs-ghost'));
      assert.equal(!!flashEl, c.expectFlash, `flash=${c.flash}, fly=${c.fly}`);
      assert.equal(!!ghostEl, c.expectFly, `flash=${c.flash}, fly=${c.fly}`);

      if (c.expectFlash) {
        assert.equal(flashEl.children.length, 0, '스캔선 자식 요소가 없어야 함');
        const flashAnim = animations.find(a => a.el === flashEl);
        assert.equal(flashAnim.options.duration, 220);
        flashAnim.onfinish();
        assert.ok(!bodyChildren.includes(flashEl), '찰칵 종료 후 DOM에서 제거되어야 함');
      }
      if (c.expectFly) {
        assert.equal(ghostEl.classList.contains('curve-fly'), true);
        const flyAnim = animations.find(a => a.el === ghostEl);
        assert.equal(flyAnim.options.duration, 1400);
        assert.equal(flyAnim.options.delay, c.expectDelay);
        assert.equal(popCount, 0, '날아가기 완료 전에는 pop이 호출되지 않음');
        flyAnim.onfinish();
        assert.ok(!bodyChildren.includes(ghostEl), '날아가기 종료 후 DOM에서 제거되어야 함');
        assert.equal(popCount, 1);
      } else {
        assert.equal(popCount, 1, '날아가기 끔이면 즉시 pop이 호출됨');
      }
    }

    // reduced-motion 및 rect 없음: 둘 다 켬이어도 모션 없이 pop만 실행
    setClipFlashOn(true);
    setClipFlyOn(true);
    for (const edge of [{ reduced: true, rect }, { reduced: false, rect: null }]) {
      const { doc, bodyChildren } = makeMockDoc();
      let popCount = 0;
      const res = runClipCopyMotion({ doc, rect: edge.rect, target, reduced: edge.reduced, pop: () => { popCount += 1; } });
      assert.deepEqual(res, { flashed: false, flew: false });
      assert.equal(bodyChildren.length, 0);
      assert.equal(popCount, 1);
    }
  });
});
