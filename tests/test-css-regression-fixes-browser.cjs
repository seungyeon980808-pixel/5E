const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');

function parseRgb(str) {
  const m = String(str || '').match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  if (!m) return null;
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
}

function assertNeutralColor(colorStr, label) {
  const rgb = parseRgb(colorStr);
  if (!rgb) return;
  const blueBias = rgb.b - Math.max(rgb.r, rgb.g);
  assert.ok(blueBias <= 6, `${label} should be neutral in graphite theme, got ${colorStr}`);
}

async function withServer(fn) {
  const external = (process.env.EXAM_URL || process.env.PREVIEW_URL || '').replace(/\/+$/, '');
  if (external) return await fn(external);
  const srv = spawn(process.execPath, ['scripts/preview-local-server.cjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: '0', FIVE_E_NO_REVISION_BADGE: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    const url = await new Promise((resolve, reject) => {
      let out = '';
      const timer = setTimeout(() => reject(new Error('Preview server timed out')), 10_000);
      srv.stdout.on('data', (chunk) => {
        out += String(chunk);
        const m = out.match(/Local preview: (http:\/\/127\.0\.0\.1:\d+)\/preview\//);
        if (m) { clearTimeout(timer); resolve(m[1]); }
      });
      srv.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Server exited ${code}`)); });
    });
    return await fn(url);
  } finally {
    srv.kill('SIGTERM');
  }
}

(async () => {
  await withServer(async (baseUrl) => {
    const browser = await chromium.launch();
    try {
      // 1. 이미지 열 때 좌측하단 기존 선 도구(#tool-hint) 숨김 및 하네스 상태바 온전 노출
      {
        const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
        await page.addInitScript(() => {
          localStorage.setItem('5e.palette', 'graphite');
          localStorage.setItem('5e.theme', 'dark');
        });
        await page.goto(`${baseUrl}/index.html?harness=1`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => typeof window.fiveEHarnessOpenTool === 'function', { timeout: 15000 });
        await page.evaluate(() => window.fiveEHarnessOpenTool('image'));
        await page.waitForTimeout(300);

        const hintHidden = await page.evaluate(() => {
          const hint = document.getElementById('tool-hint');
          const panelLeft = document.getElementById('panel-left');
          return {
            hintDisplay: hint ? getComputedStyle(hint).display : 'missing',
            panelLeftDisplay: panelLeft ? getComputedStyle(panelLeft).display : 'missing',
          };
        });
        assert.equal(hintHidden.panelLeftDisplay, 'none', 'Pro image mode hides legacy left tool panel');
        assert.equal(hintHidden.hintDisplay, 'none', 'Pro image mode hides legacy tool-hint bar');

        await page.click('#ai-image-install-open');
        await page.waitForSelector('#ai-image-panel:not([hidden])', { timeout: 10000 });
        await page.waitForTimeout(300);

        const barGeometry = await page.evaluate(() => {
          const panel = document.getElementById('ai-image-panel');
          const wb = panel.querySelector('.modal-ai.ai-workbench');
          const footer = document.querySelector('.app-footer');
          return {
            panelBottom: Math.round(panel.getBoundingClientRect().bottom),
            wbBottom: Math.round(wb.getBoundingClientRect().bottom),
            footerTop: Math.round(footer.getBoundingClientRect().top),
            footerWidth: Math.round(footer.getBoundingClientRect().width),
          };
        });
        assert.ok(
          barGeometry.panelBottom <= barGeometry.footerTop + 1,
          `AI image panel should sit above harness footer (${JSON.stringify(barGeometry)})`
        );
        assert.ok(
          barGeometry.wbBottom <= barGeometry.footerTop + 1,
          `AI workbench inner box should not cover footer (${JSON.stringify(barGeometry)})`
        );
        await page.close();
      }

      // 2. 이미지 좌우비교 생성 중 로딩 화면 수직 정렬 (large 1.0 및 wide 1.1)
      {
        const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
        await page.addInitScript(() => {
          localStorage.setItem('5e.palette', 'graphite');
          localStorage.setItem('5e.theme', 'dark');
        });
        await page.goto(`${baseUrl}/index.html?start=0`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(300);
        await page.click('#ai-image-install-open');
        await page.waitForSelector('#ai-image-panel:not([hidden])', { timeout: 10000 });
        await page.waitForTimeout(300);

        await page.evaluate(async () => {
          const panel = document.getElementById('ai-image-panel');
          const fileInput = panel.querySelector('input[type="file"]');
          const canvas = document.createElement('canvas');
          canvas.width = 600; canvas.height = 400;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 600, 400);
          ctx.strokeStyle = '#111'; ctx.lineWidth = 4; ctx.strokeRect(20, 20, 560, 360);
          const pngBlob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
          const dt = new DataTransfer();
          dt.items.add(new File([pngBlob], 'orig.png', { type: 'image/png' }));
          fileInput.files = dt.files;
          fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await page.waitForTimeout(600);

        for (const screen of ['large', 'wide']) {
          const align = await page.evaluate(async (scr) => {
            document.documentElement.dataset.screen = scr;
            const { createWorkbenchLoading } = await import('/js/loading/workbench-loading.js?v=1.7.0-four-session-integration');
            const panel = document.getElementById('ai-image-panel');
            const previews = panel.querySelector('.ai-previews');
            const legacy = panel.querySelector('[data-ai-generating]');
            previews.querySelectorAll('.ai-loading-frame').forEach((n) => n.remove());
            const loading = createWorkbenchLoading({ host: previews, legacy, panel });
            const srcImg = panel.querySelector('.is-ai-active-source .ai-preview-stage > img');
            loading.begin({ token: `t-${scr}`, source: srcImg.src, kind: 'image', model: 'm1', expectedMs: 30000 });
            await new Promise((r) => setTimeout(r, 300));
            const sb = srcImg.getBoundingClientRect();
            const pb = loading.frame.querySelector('.ai-loading-picture').getBoundingClientRect();
            const hb = previews.getBoundingClientRect();
            return {
              scr,
              deltaCenterY: Math.abs((pb.top + pb.height / 2) - (sb.top + sb.height / 2)),
              deltaCenterX: Math.abs((pb.left + pb.width / 2) - (hb.left + hb.width / 2)),
            };
          }, screen);
          assert.ok(align.deltaCenterY <= 2, `loading vertical center matches source (${JSON.stringify(align)})`);
          assert.ok(align.deltaCenterX <= 2, `loading horizontal center matches pane (${JSON.stringify(align)})`);
        }
        await page.close();
      }

      // 3. 그라파이트 테마 수식 편집기 배경·글자 크기 버튼·수정 저장 파란색 제거
      {
        const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
        await page.addInitScript(() => {
          localStorage.setItem('5e.palette', 'graphite');
          localStorage.setItem('5e.theme', 'dark');
        });
        await page.goto(`${baseUrl}/index.html?start=0`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(300);
        await page.click('#ai-image-install-open');
        await page.waitForSelector('#ai-image-panel:not([hidden])', { timeout: 10000 });
        await page.waitForTimeout(300);

        const styles = await page.evaluate(async () => {
          if (!document.querySelector('link[href*="label-formula-input.css"]')) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = '/css/label-formula-input.css?v=1.7.3-1129';
            document.head.appendChild(link);
            await new Promise((r) => { link.onload = r; link.onerror = r; });
          }
          const panel = document.getElementById('ai-image-panel');
          panel.dataset.aiResultMode = 'manual';
          panel.dataset.aiEditDraft = 'true';
          const actions = panel.querySelector('.ai-manual-actions');
          let saveBtn = panel.querySelector('.ai-manual-actions > [data-ai-edit-save]');
          if (!saveBtn) {
            saveBtn = panel.querySelector('[data-ai-edit-save]');
            if (saveBtn && actions) actions.appendChild(saveBtn);
          }
          if (actions) actions.hidden = false;
          if (saveBtn) { saveBtn.hidden = false; saveBtn.disabled = false; }

          const big = document.createElement('div');
          big.className = 'ai-label-big';
          big.innerHTML = `<div class="ai-label-big-dlg">
            <div data-slot="text"><label><textarea>F = ma</textarea></label></div>
            <div class="ai-label-big-row">
              <div class="ai-label-big-kind">
                <button type="button" data-kind="formula" aria-pressed="true">수식</button>
              </div>
              <div data-slot="size">
                <div class="ai-label-edit-stepped"><span>크기(pt)</span><div class="ai-label-edit-step"><input type="number" data-label-size value="10.5"><button type="button">−</button><button type="button">＋</button></div></div>
              </div>
            </div>
            <div class="ai-label-big-font"><button type="button">설정에서 바꾸기</button></div>
            <div class="lfi-palette">
              <button type="button" class="lfi-btn lfi-tpl"><b>a/b</b></button>
              <div class="lfi-tabs"><button type="button" class="lfi-tab on">기본</button></div>
            </div>
            <footer><button type="button" class="primary">적용</button></footer>
          </div>`;
          document.body.appendChild(big);

          const cs = (el) => {
            const s = getComputedStyle(el);
            return {
              display: s.display,
              height: s.height,
              bg: s.backgroundColor,
              border: s.borderColor,
              borderBottom: s.borderBottomColor,
              color: s.color,
              shadow: s.boxShadow,
            };
          };
          return {
            saveBtn: cs(saveBtn),
            dlg: cs(big.querySelector('.ai-label-big-dlg')),
            textarea: cs(big.querySelector('textarea')),
            kindOn: cs(big.querySelector('.ai-label-big-kind button[aria-pressed="true"]')),
            sizeStep: cs(big.querySelector('.ai-label-edit-step')),
            sizeBtn: cs(big.querySelector('.ai-label-edit-step button')),
            fontBtn: cs(big.querySelector('.ai-label-big-font button')),
            tpl: cs(big.querySelector('.lfi-btn.lfi-tpl')),
            tabOn: cs(big.querySelector('.lfi-tab.on')),
            primary: cs(big.querySelector('footer button.primary')),
          };
        });

        assertNeutralColor(styles.saveBtn.bg, 'edit-save bg');
        assertNeutralColor(styles.saveBtn.border, 'edit-save border');
        assertNeutralColor(styles.dlg.bg, 'formula dialog bg');
        assertNeutralColor(styles.textarea.border, 'formula textarea border');
        assertNeutralColor(styles.kindOn.bg, 'formula kind active bg');
        assertNeutralColor(styles.fontBtn.color, 'formula font link color');
        assertNeutralColor(styles.tpl.bg, 'formula template button bg');
        assertNeutralColor(styles.tpl.border, 'formula template button border');
        assertNeutralColor(styles.tabOn.borderBottom, 'formula active tab underline');
        assertNeutralColor(styles.primary.bg, 'formula primary apply button bg');
        assertNeutralColor(styles.primary.border, 'formula primary apply button border');
        assert.equal(styles.sizeStep.display, 'flex', 'borrowed size control keeps flex layout');
        assert.equal(styles.sizeStep.height, '32px', 'borrowed size control height is restored');
        assert.equal(styles.sizeBtn.bg, 'rgba(0, 0, 0, 0)', 'borrowed size stepper buttons are styled, not native gray');

        await page.close();
      }
    } finally {
      await browser.close();
    }
  });
  console.log('test-css-regression-fixes-browser: PASS');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
