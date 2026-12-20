import { createMarkOutliner } from './mark-outline.js?v=1.7.0-four-session-integration';
/* HYhwpEQ uses a private encoding, not Unicode Latin code points.
 * Mappings follow the approved marks/abc specimen. Never map document data. */
export const HWP_MARK_FONT = 'HYhwpEQ';
const support = new Map();
let canvas;
function hasGlyph(glyph) {
  if (typeof document === 'undefined') return false;
  if (support.has(glyph)) return support.get(glyph);
  canvas ||= document.createElement('canvas');
  canvas.width = 128; canvas.height = 96;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) return false;

  // FontFaceSet.check alone also succeeds for missing system fonts. Compare
  // actual ink with two fallback families to detect per-character fallback.
  const ink = family => {
    c.clearRect(0, 0, 128, 96);
    c.font = `48px ${family}`;
    c.fillText(glyph, 8, 64);
    return c.getImageData(0, 0, 128, 96).data;
  };
  const differs = fallback => {
    const a = ink(`"${HWP_MARK_FONT}", ${fallback}`), b = ink(fallback);
    return a.some((v, i) => v !== b[i]);
  };
  const ok = differs('monospace') && differs('serif');
  support.set(glyph, ok);
  return ok;
}
if (typeof document !== 'undefined') {
  document.fonts?.addEventListener('loadingdone', () => support.clear());
}
export function markGlyph(char, font) {
  if (font.markFont !== 'hwp') return null;
  const greek = 'αβγδεζηθικλμνξοπρστυφχψω'.indexOf(char);
  let cp;
  if (/^[A-Z]$/.test(char)) cp = 0xe000 + char.charCodeAt(0) - 65;
  else if (/^[a-z]$/.test(char)) cp = 0xe01a + char.charCodeAt(0) - 97;
  else if (/^[0-9]$/.test(char)) cp = char === '0' ? 0xe03d : 0xe034 + Number(char) - 1;
  else if (greek >= 0 && !font.forceUpright) cp = 0xe09d + greek;
  else return null;
  const italic = !font.forceUpright && font.style === 'italic' && /^[A-Za-z]$/.test(char);
  const nativeItalic = italic && /^[a-z]$/.test(char) && 0xe0e5 + char.charCodeAt(0) - 97;
  if (nativeItalic) cp = nativeItalic;
  const text = String.fromCodePoint(cp);
  return hasGlyph(text) ? { text, family: HWP_MARK_FONT,
    logicalStyle: italic || greek >= 0 ? 'italic' : 'normal',
    style: italic && !nativeItalic ? 'italic' : 'normal' } : null;
}

export const UNIT = /^(?:mm|cm|km|m|ms|s|kg|g|N|Pa|kPa|MPa|J|W|Hz|K|mol|A|V|Ω|rad|°C)(?:[²³])?$/;
// Only an unambiguous quantity followed by a separated unit is automatic.
// Preserve source text, explicit markup and adjacent variables (e.g. 2m).
export function uprightUnits(source) {
  return source.replace(/(\d\s+)([A-Za-zΩ°]+[²³]?)(?![A-Za-z])/g,
    (full, prefix, word) => UNIT.test(word) ? prefix + 'rm{' + word + '}' : full);
}

// Local file access is explicit and scoped to the current tab. No font bytes
// enter the project, uploaded data or the downloadable SVG.
let localFace, outline;
let desktopFontTask;
export function initDesktopMarkFont(bridge = window.fiveEDesktop) {
  if (!bridge?.loadLocalMarkFont) return Promise.resolve(false);
  if (!desktopFontTask) desktopFontTask = (async () => {
    try {
      const font = await bridge.loadLocalMarkFont();
      if (!font || localFace) return false;
      await loadMarkFont(new File([font.bytes],font.name,{type:font.mimeType}));
      return true;
    } catch { return false; }
  })();
  return desktopFontTask;
}
export function hasMarkFont() { return hasGlyph('\ue034') && hasGlyph('\ue0e8'); }
export async function loadMarkFont(file) {
  if (!file || file.size > 8*1024*1024 || !/\.(ttf|otf)$/i.test(file.name)) throw Error('TTF 또는 OTF 글꼴을 선택하세요.');
  const bytes = await file.arrayBuffer();
  const extract = createMarkOutliner(bytes);
  if (!extract('\ue034') || !extract('\ue0e8')) throw Error('HYhwpEQ TrueType 글꼴을 선택하세요.');
  // Chromium may reject an old TTF as a webfont even when the OS can
  // render the installed family. Outline extraction only needs the bytes.
  if (!hasMarkFont()) {
    const face = await new FontFace(HWP_MARK_FONT, bytes).load();
    document.fonts.add(face);
    support.clear();
    if (!hasMarkFont()) {
      document.fonts.delete(face);
      support.clear();
      throw Error('한글 수식 글꼴의 문자표를 확인할 수 없습니다.');
    }
    localFace = face;
  }
  outline = extract;
}
export function useRasterMarkFont(svg) {
  if (outline) portableMarkText(svg);
}
export function markFontPicker(refresh) {
  const row = document.createElement('div');
  row.dataset.liteControl = 'dimension';
  row.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:5px;font-size:11px';
  const status = document.createElement('span'), button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'HYhwpEQ 불러오기';
  button.title = '이 탭에서만 사용합니다. 글꼴 파일을 전송하거나 프로젝트에 저장하지 않습니다.';
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.ttf,.otf'; input.hidden = true;
  button.onclick = () => input.click();
  row.append(status,button,input);
  const sync = visible => {
    row.style.display = visible ? 'flex' : 'none';
    if (!visible) return;
    const ok = hasMarkFont();
    status.textContent = ok ? 'HYhwpEQ 사용 중' : '대체 수식 글꼴 사용 중';
    button.hidden = !!outline;
    button.textContent = ok ? 'SVG용 HYhwpEQ 불러오기' : 'HYhwpEQ 불러오기';
  };
  input.onchange = async () => {
    if (!input.files.length) return;
    try { await loadMarkFont(input.files[0]); sync(true); refresh(); }
    catch { status.textContent = 'HYhwpEQ 글꼴 파일을 확인하세요.'; }
    finally { input.value=''; }
  };
  return {row,sync};
}

// Standalone SVG cannot rely on a tab-local private character map. Keep
// the original letters at the measured positions with the portable fonts.
export function portableMarkText(svg) {
  for (const t of svg.querySelectorAll('text[data-mark-style][aria-label]')) {
    const d = outline?.(t.textContent);
    const size = Number(t.getAttribute('font-size'));
    if (d && size > 0) {
      const path = document.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('d',d);
      const italic = t.getAttribute('font-style') === 'italic' ? ' skewX(-12)' : '';
      path.setAttribute('transform', 'translate('+t.getAttribute('x')+' '+t.getAttribute('y')+') scale('+size+')'+italic);
      path.setAttribute('aria-label',t.getAttribute('aria-label'));
      path.setAttribute('data-mark-outline','');
      for (const attr of ['fill','stroke','stroke-opacity','opacity']) {
        if (t.hasAttribute(attr)) path.setAttribute(attr,t.getAttribute(attr));
      }
      if (t.getAttribute('font-weight') === 'bold') {
        path.setAttribute('stroke',t.getAttribute('fill') || 'black');
        path.setAttribute('stroke-width','.025');
      }
      t.replaceWith(path);
      continue;
    }
    t.textContent = t.getAttribute('aria-label');
    t.setAttribute('font-style', t.getAttribute('data-mark-style'));
    t.setAttribute('font-family', '"Latin Modern Roman", "Latin Modern Math", serif');
    t.removeAttribute('data-mark-style');
  }
}
