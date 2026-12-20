import { snapKey, modKey, keyLabel, shortcutKey, isComposingKey, isTextEntryTarget, SNAP_LABEL } from './platform.js?v=1.7.0-four-session-integration';
import { TEXT_FONTS } from './state.js?v=1.7.0-four-session-integration';
import { getFormulaScriptSpans } from './formula.js?v=1.7.0-four-session-integration';
import { renderObject } from './render/scene.js?v=1.7.0-four-session-integration';
import { prepareEditableLabelFonts, measureLabelTypography, renderLabelTypography } from './ai-label-typography.js?v=1.7.0-four-session-integration';
import { getImageStageGeometry } from './ai-image-comments.js?v=1.7.0-four-session-integration';
import { createPointerMagnifier, svgMagnifierSample, rasterMagnifierSample, cropMagnifierEnabled } from './tools/pointer-magnifier.js?v=1.7.0-four-session-integration';
import { changeLabelText, labelEditFrame, labelEditObjects, labelEditBounds, moveLabel, moveLeaderHandle, moveLeaderWhole, leaderPoints as leaderGrabPoints, leaderSegments, snappedLeaderDelta, preserveLabelPresentation, labelPaperBounds, syncPaperGrow, planPaperGrown } from './ai-label-edit-model.js?v=1.7.0-four-session-integration';
import { dimensionDefaultStroke } from './ai-editable-image-labels.js?v=1.7.0-four-session-integration';
// 11-29: 라벨 수식 입력기(한글 수식·LaTeX, 틀·형광펜) — 캔버스 글자 입력 창과 같은 것
import { attachFormulaInput, isFormulaInput, buildFormulaPreviewSvg } from './label-formula-input.js?v=1.7.0-four-session-integration';
import { getFontDefaults, fontStackFor, labelLatinStack, primaryFontName } from './font-defaults.js?v=1.7.0-four-session-integration';

const NS = 'http://www.w3.org/2000/svg';
const roles = [['text','일반 글자'],['name','물체·점 이름'],['quantity','물리량'],['chemical','화학식'],['unit','단위'],['number','숫자'],['symbol','기호']];
const point = n => Math.max(0,Math.min(1,n));
// 12-07 라벨 복사·붙여넣기(⌘C·⌘V): 편집기마다가 아니라 한 곳에 두어 다른 그림·작업·생성/변환으로도 붙인다.
let labelClipboard = null; // { labels: [...], pastes: 0 }
// 시안 v6: 좌우 정렬(옛 가로 정렬)은 같은 높이(y), 상하 정렬(옛 세로 정렬)은 같은 X 위치. 첫 선택 라벨이 기준.
const alignTools = [
  {axis:'y', label:'좌우 정렬', key:'W', tip:'같은 높이에 정렬', path:'M2 12h20M5 9h4v6H5zM15 6h4v12h-4z'},
  {axis:'x', label:'상하 정렬', key:'H', tip:'같은 X 위치에 정렬', path:'M12 2v20M9 5h6v4H9zM6 15h12v4H6z'},
];
// 12-07 할로 정도(시안 지시선라벨칸 ③): 끔 0 · 얇게 0.07 · 보통 0.13(캔버스 HALO_RATIO, 켤 때 기본) · 굵게 0.34(예전 「할로」 켬 값).
// 값이 없는 라벨은 그리기 기본(0.13)이라 「보통」으로 보인다. 예전에 켠 라벨(0.34)은 그대로 「굵게」.
const HALO_LEVELS = [[0,'끔'],[.07,'얇게'],[.13,'보통'],[.34,'굵게']];
const haloRatioOf = label => Number.isFinite(label?.haloRatio) && label.haloRatio >= 0 ? label.haloRatio : .13;
// 네 칸 밖의 값(다른 곳에서 넣은 0.2 같은 값)은 가장 가까운 칸으로 보인다.
const haloLevelOf = label => { const r = haloRatioOf(label); return HALO_LEVELS.reduce((best,[v]) => Math.abs(v-r) < Math.abs(best-r) ? v : best, HALO_LEVELS[0][0]); };
const stepButtons = (key,[downName,upName],prefix) => [[-1,downName,'['],[1,upName,']']].map(([delta,name,bracket]) =>
  `<button type="button" data-label-step="${key}" data-delta="${delta}" aria-label="${name}" aria-keyshortcuts="${prefix}${bracket}" data-tip="${name} (${prefix}${bracket})">${delta < 0 ? '−' : '+'}</button>`).join('');

// 12-14 확대 수식 편집기 미리보기: 「적용」(change → changeSelected → 문구 change)과 같은 단계로 고친 초안의 라벨 객체.
// 그 객체를 캔버스·PNG와 같은 renderLabelTypography로 그려, 「2m」의 숫자 정자·문자 기울임(Latin Modern)이 결과와 같게 한다.
export function bigEditorPreviewObject({ plan, id, objects, frame, edit }) {
  const next = structuredClone(plan), label = next.labels.find(item => item.id === id);
  if (!label) return null;
  const isMain = object => object.aiSourceLabelId === id && !object.aiDimensionLine;
  preserveLabelPresentation(next,objects,frame);
  const object = objects.find(isMain);
  label.manualStyle ||= { size:(object?.fontSize || object?.labelSize || 3.5)/frame.h };
  label.typography ||= { role:'text' };
  edit(label);
  return labelEditObjects(next,frame).find(isMain) || null;
}
export function labelTypographyPreviewSvg(object, doc = document) {
  const m = measureLabelTypography(object);
  const svg = doc.createElementNS(NS,'svg');
  svg.setAttribute('class','formula-preview-svg');
  svg.setAttribute('overflow','visible'); // 기울임 글자 끝·내림 글자가 측정 상자 밖으로 나가도 잘리지 않게(배율은 그대로)
  svg.setAttribute('viewBox',`0 0 ${Math.max(m.rotatedW,.1)} ${Math.max(m.rotatedH,.1)}`);
  svg.appendChild(renderLabelTypography({ ...object, haloRatio:0 },{ x:m.rotatedW/2, y:m.rotatedH/2 },'#111'));
  return svg;
}

export function createInlineLabelEditor({ panel, getTarget, getPlan, isBusy, artboard, apply, displayChanged, enableLabels, labelsVisible, cancelTools, status }) {
  const doc = panel.ownerDocument, win = doc.defaultView, lifetime = new AbortController();
  let active = false, selection = [], owner = null, svg = null, stage = null, image = null;
  let frame = null, objects = [], gesture = null, paintFrame = 0, paintedKey = '', destroyed = false, applying = false, displayEpoch = 0;
  let preparedFontKey = '', fontPromise = null, pendingFontKey = '', paintedSelection = '';
  let presentedItem = null, lastClick = null;
  // 1.7.3 길이 표시: 마지막에 쓴 선 굵기·화살표 머리를 다음 길이 표시의 처음 값으로(앱을 다시 열어도).
  const DIM_KEY = '5e.ai.dimensionStyle.v1';
  const readDimDefaults = () => { try { const v = JSON.parse(globalThis.localStorage?.getItem(DIM_KEY) || '{}'); return { stroke:Number.isFinite(v.stroke) && v.stroke >= .05 && v.stroke <= 1 ? v.stroke : null, head:['small','medium','large','xlarge'].includes(v.head) ? v.head : null, bars:v.bars === 'none' || v.bars === 'both' ? v.bars : null }; } catch { return { stroke:null, head:null }; } };
  let dimDefaults = readDimDefaults();
  const rememberDim = patch => { dimDefaults = { ...dimDefaults, ...patch }; try { globalThis.localStorage?.setItem(DIM_KEY,JSON.stringify(dimDefaults)); } catch {} };
  // 1.7.3 판 늘리기: 「판이 많이 커졌습니다」는 결과마다 한 번만.
  const warnedPaper = new WeakSet();
  let paperChip = null;
  // 11-26 시안 v6 도구: select(선택)·text(텍스트)·leader(지시선 라벨)·dimension(길이 표시). 텍스트·지시선·길이 표시는 하나 만들면 선택으로 돌아간다.
  let tool = 'select', leaderPoints = [], leaderHover = null, drawPreview = null;
  const magnifierSceneId = `ai-label-magnifier-scene-${crypto.randomUUID()}`;
  const fontKey = plan => JSON.stringify(plan.labels.map(label => [label.text,label.contentMode,label.typography,Boolean(label.manualStyle)]));
  async function prepare(item) {
    const plan = getPlan(item), key = fontKey(plan);
    if (preparedFontKey === key) return;
    if (pendingFontKey !== key) {
      pendingFontKey = key;
      fontPromise = prepareEditableLabelFonts(plan.labels).then(() => {
        if (!destroyed && pendingFontKey === key) preparedFontKey = key;
      });
    }
    await fontPromise;
  }
  const entry = doc.createElement('button'); entry.type = 'button'; entry.dataset.aiLabelEdit = '';
  entry.className = 'ai-label-edit-entry'; entry.textContent = '라벨 편집'; entry.setAttribute('aria-pressed','false');
  panel.querySelector('[data-ai-result-tools]')?.append(entry);
  const section = doc.createElement('section'); section.className = 'ai-label-edit-panel'; section.dataset.aiInlineLabelEditor = ''; section.dataset.escapeFieldScope = '';
  section.setAttribute('aria-label','라벨 편집'); section.hidden = true;
  // 12-07 시안(지시선라벨칸): 머리 줄 = 「라벨 편집 · 지시선 라벨 1개 · 닫기」 / 「라벨 2개 · 모두에 적용 · 닫기」.
  section.innerHTML = `<header><strong>라벨 편집</strong><span class="ai-label-edit-headinfo"><span data-label-count hidden></span><button type="button" data-label-close aria-label="라벨 편집 닫기">닫기</button></span></header>
    <div class="ai-label-edit-tools"><button type="button" data-label-add>라벨 추가</button><button type="button" data-label-add-leader>지시선 라벨</button>${alignTools.map(a =>
      `<button type="button" class="ai-label-edit-align" data-label-align="${a.axis}" aria-disabled="true" aria-keyshortcuts="${a.key}" aria-label="${a.label} (${a.key})" data-tip="${a.label} (${a.key}) · 라벨 두 개 이상 선택"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${a.path}"/></svg>${a.label}</button>`).join('')}</div>
    <p class="ai-label-edit-hint">라벨과 지시선 끝점을 드래그해 옮기세요. 빈 곳을 드래그하거나 ${keyLabel('Ctrl')} 클릭으로 여러 라벨을 고릅니다. ${SNAP_LABEL}를 누르고 끌면 지시선 각도가 15°씩 맞춰집니다. 편집을 마치면 수정 저장을 누르세요.</p>
    <div data-label-fields hidden>
      <div class="ai-label-dim-fields" data-label-dim hidden>
        <div class="ai-label-dim-row"><span>선 굵기</span><span class="ai-label-edit-step ai-label-dim-step"><button type="button" data-label-dim-stroke="-1" aria-label="선 가늘게">−</button><output data-label-dim-stroke-value aria-live="polite">0.15 mm</output><button type="button" data-label-dim-stroke="1" aria-label="선 굵게">＋</button></span></div>
        <div class="ai-label-dim-row"><span>화살표 머리</span><div class="ai-erase-modes ai-label-dim-heads" role="group" aria-label="화살표 머리 크기"><button type="button" data-label-dim-head="small" aria-pressed="false">작게</button><button type="button" data-label-dim-head="medium" aria-pressed="false">보통</button><button type="button" data-label-dim-head="large" aria-pressed="true">크게</button><button type="button" data-label-dim-head="xlarge" aria-pressed="false">더 크게</button></div></div>
        <div class="ai-label-dim-row"><span>끝 세로선</span><div class="ai-erase-modes ai-label-dim-bars" role="group" aria-label="길이 표시 끝 세로선"><button type="button" data-label-dim-bars="both" aria-pressed="true">있음</button><button type="button" data-label-dim-bars="none" aria-pressed="false">없음</button></div></div>
        <div class="ai-label-dim-row"><span>글자</span><span class="ai-label-dim-text"><input type="text" data-label-dim-text maxlength="200" aria-label="길이 표시 글자" spellcheck="false"><small>수식 입력기와 같은 칸</small></span></div>
        <p class="ai-label-dim-help">처음 값은 그림 크기에 맞춥니다. 마지막에 쓴 값으로 다음 길이 표시를 그립니다.</p>
      </div>
      <label class="ai-label-edit-text" data-label-single>문구<textarea data-label-text aria-label="라벨 문구" maxlength="1000" rows="2"></textarea></label>
      <div class="ai-label-edit-grid">
        <label data-label-single>표현<select data-label-content aria-label="라벨 표현"><option value="plain">텍스트</option><option value="formula">수식</option></select></label>
        <label data-label-single>종류<select data-label-role aria-label="라벨 종류"></select></label>
        <label class="ai-label-edit-wide">글꼴<select data-label-font aria-label="라벨 글꼴"><option value="">종류에 맞게</option><option value="__mixed" data-label-font-mixed disabled hidden>혼합</option></select></label>
        <div class="ai-label-edit-stepped"><span data-tip="크기 줄이기 [ · 키우기 ]">크기(pt)</span><span class="ai-label-edit-step"><input type="number" min="3" max="72" step="0.5" data-label-size aria-label="라벨 크기(pt)">${stepButtons('size',['글씨 크기 줄이기','글씨 크기 키우기'],'')}</span></div>
        <div class="ai-label-edit-stepped"><span data-tip="자간 좁히기 Shift+[ · 넓히기 Shift+]">자간(em)</span><span class="ai-label-edit-step"><input type="number" min="-0.1" max="0.5" step="0.01" data-label-spacing aria-label="라벨 자간">${stepButtons('spacing',['자간 좁히기','자간 넓히기'],'Shift+')}</span></div>
        <label data-label-single>회전(°)<input type="number" min="-180" max="180" step="1" data-label-rotation aria-label="라벨 회전"></label>
      </div>
      <div class="ai-label-edit-group" data-label-group="text"><div class="ai-label-edit-group-title">글자</div>
        <div class="ai-label-edit-row"><span class="ai-label-edit-key">크기</span><span class="ai-label-edit-step ai-label-dim-step ai-label-edit-pt"><button type="button" data-label-size-step="-1" aria-label="글씨 크기 줄이기" data-tip="글씨 크기 줄이기 (${keyLabel('⌘↓')} 0.5pt · ${keyLabel('⇧⌘↓')} 2pt)">−</button><output data-label-size-value aria-live="polite">—</output><button type="button" data-label-size-step="1" aria-label="글씨 크기 키우기" data-tip="글씨 크기 키우기 (${keyLabel('⌘↑')} 0.5pt · ${keyLabel('⇧⌘↑')} 2pt)">＋</button></span></div>
        <div class="ai-label-edit-row"><span class="ai-label-edit-key">서식</span><div class="ai-label-edit-tools"><button type="button" data-label-bold aria-pressed="false">굵게</button><button type="button" data-label-italic aria-pressed="false">기울임</button><button type="button" data-label-sub data-label-single>아래첨자</button><button type="button" data-label-sup data-label-single>위첨자</button></div></div>
        <div class="ai-label-edit-row" data-label-halo-row><span class="ai-label-edit-key">할로</span><div class="ai-label-halo-seg" data-label-halo role="group" aria-label="할로(글자 뒤 흰 테두리) 정도" title="글자 뒤에 흰 테두리(할로)를 둘러, 선 위에 글자를 끼워 넣습니다">${HALO_LEVELS.map(([value,name]) => `<button type="button" data-label-halo-level="${value}" aria-pressed="false">${name}</button>`).join('')}</div><span class="ai-label-edit-mixed" data-label-halo-mixed hidden>혼합</span></div>
      </div>
      <details class="ai-label-edit-detail" data-label-single><summary>위치·지시선·세부 서식</summary><div class="ai-label-edit-grid">
        <label>가로(%)<input type="number" min="0" max="100" step="0.1" data-label-x aria-label="라벨 가로 위치"></label>
        <label>세로(%)<input type="number" min="0" max="100" step="0.1" data-label-y aria-label="라벨 세로 위치"></label>
        <label>줄 간격<input type="number" min="0.8" max="2.5" step="0.1" data-label-line-height aria-label="라벨 줄 간격"></label>
        <label>지시선<select data-label-mode aria-label="라벨 지시선"><option value="text">없음</option><option value="leader">사용</option></select></label>
        <label>끝 모양<select data-label-arrow aria-label="지시선 끝 모양"><option value="none">없음</option><option value="open-arrow">열린 화살표</option><option value="filled-arrow">화살표</option><option value="circle">원형</option></select></label>
        <label>선 모양<select data-label-dash aria-label="지시선 선 모양"><option value="solid">실선</option><option value="dashed">파선</option><option value="dotted">점선</option></select></label>
        <label>첨자 서체<select data-label-script-role aria-label="선택한 첨자 서체"></select></label>
        <label>연결 가로(%)<input type="number" min="0" max="100" step="0.1" data-label-anchor-x aria-label="지시선 연결 가로 위치"></label>
        <label>연결 세로(%)<input type="number" min="0" max="100" step="0.1" data-label-anchor-y aria-label="지시선 연결 세로 위치"></label>
      </div></details>
      <div class="ai-label-edit-group ai-label-leader-row" data-label-leader hidden><div class="ai-label-edit-group-title">지시선</div>
        <div class="ai-label-edit-row"><span class="ai-label-edit-key">굵기</span><span class="ai-label-edit-step ai-label-dim-step ai-label-edit-pt"><button type="button" data-label-leader-stroke="-1" aria-label="지시선 가늘게">−</button><output data-label-leader-value aria-live="polite">0.20 mm</output><button type="button" data-label-leader-stroke="1" aria-label="지시선 굵게">＋</button></span></div>
      </div>
      <div class="ai-label-edit-foot ai-label-edit-removal"><span class="ai-label-edit-howto">글자는 두 번 눌러 고침 · <button type="button" data-label-open-big>⤢ 확대 편집기</button></span><span class="ai-label-edit-actions"><button type="button" data-label-duplicate>복제</button><button type="button" data-label-delete>삭제</button></span></div>
    </div>`;
  // 11-15: 오른쪽 칸이 「그림 설정」으로 바뀌며 옛 탭 줄(.ai-side-tabs)이 없어져 편집 칸이 붙지 않았다(「라벨 편집」을 누르면 오른쪽이 텅 빔) — 칸 제목 아래에 붙인다.
  { const tabs = panel.querySelector('.ai-side-tabs'); if (tabs) tabs.after(section); else (panel.querySelector('.ai-conversation-caption') || panel.querySelector('.ai-conversation')?.firstElementChild)?.after(section); }
  // 11-29: 문구 칸 아래 읽음 표시·못 읽은 낱말 알림·틀 단추(미리보기는 그림 위 그 자리). 단추로 바꾸면 바로 반영(change).
  const formulaField = section.querySelector('[data-label-text]');
  const formulaInput = attachFormulaInput(formulaField, { mode: 'full', onChange: () => formulaField.dispatchEvent(new Event('change', { bubbles: true })) });
  formulaField.closest('label').after(formulaInput.el.hint, formulaInput.el.warns, formulaInput.el.palette);
  // 크기는 pt — 카드·한글에 넣을 때와 같은 기준(그림 폭 100mm)으로 바꿔 보인다. 저장은 지금처럼 그림 높이에 대한 비율.
  const ptOf = r => +(r * 100 * image.naturalHeight / image.naturalWidth * 72 / 25.4).toFixed(1);
  const ratioOf = pt => pt * 25.4 / 72 / (100 * image.naturalHeight / image.naturalWidth);
  // 1.7.3: 확대 편집기가 열린 동안에는 칸들이 그 창으로 옮겨 가 있다 — 거기서도 찾는다.
  const q = name => section.querySelector(`[data-label-${name}]`) || doc.querySelector(`.ai-label-big [data-label-${name}]`);
  for (const [value,label] of roles) for (const name of ['role','script-role']) {
    const option = doc.createElement('option'); option.value = value; option.textContent = label; q(name).append(option);
  }
  for (const font of TEXT_FONTS) { const option = doc.createElement('option'); option.value = font.label; option.textContent = font.label; q('font').append(option); }
  const listen = (node,event,callback,options = {}) => node?.addEventListener(event,callback,{ ...options, signal:lifetime.signal });
  const eligible = item => item?.kind === 'generated' && !item.graphResult && !item.sceneResult && /^data:image\/png;/.test(item.data || '');
  // 여러 라벨 선택(시안 v6): 고른 순서를 지킨다 — 정렬은 첫 선택 라벨이 기준.
  const selectedLabels = plan => selection.map(id => plan.labels.find(label => label.id === id)).filter(Boolean);
  const selected = plan => selection.length === 1 ? plan.labels.find(label => label.id === selection[0]) : undefined;
  const objectOf = id => objects.find(object => object.aiSourceLabelId === id);
  const canEdit = () => active && !destroyed && !isBusy() && panel.dataset.aiSharingMode !== 'view';
  const editable = () => canEdit() && !applying;
  const resizeObserver = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(geometry) : null;
  const endpointDragging = () => editable() && Boolean(gesture && !['position','box','whole'].includes(gesture.part));
  const magnifier = createPointerMagnifier({
    surface: panel, id: 'ai-label-endpoint-magnifier', available: endpointDragging,
    sample: pointer => svg?.querySelector(`#${magnifierSceneId}`)
      ? { ...svgMagnifierSample(svg,pointer), href:`#${magnifierSceneId}` } : null,
  });

  // 11-26 사용자: 텍스트·지시선·길이 표시로 점을 찍을 때도 확대경(지우개와 같은 켬/끔). 만드는 중인 선도 확대경 안에 보인다.
  let placeTrail = [];
  const placeMagnifier = createPointerMagnifier({
    surface: panel, id: 'ai-label-place-magnifier',
    // 11-26 사용자: 텍스트에는 확대경을 쓰지 않는다 — 점을 정확히 찍는 지시선·길이 표시만.
    available: () => active && ['leader','dimension'].includes(tool) && cropMagnifierEnabled('erase') && Boolean(image?.isConnected),
    sample: pointer => {
      const source = rasterMagnifierSample(image, pointer); if (!source) return null;
      const W = image.naturalWidth, H = image.naturalHeight;
      if (placeTrail.length > 1) {
        const path = doc.createElementNS(NS,'path');
        path.setAttribute('d',placeTrail.map((p,i) => `${i ? 'L' : 'M'}${p.x*W} ${p.y*H}`).join(' '));
        path.setAttribute('vector-effect','non-scaling-stroke');
        Object.assign(path.style,{ fill:'none', stroke:'#3479d0', strokeWidth:'1.8px', strokeDasharray:'6 4' });
        source.overlays = [path];
      }
      return source;
    },
  });
  function removeOverlay(preservePresentation = false) {
    if (inPlace) { inPlace.input.remove(); inPlace = null; }
    magnifier.hide(); placeMagnifier.hide();
    resizeObserver?.disconnect();
    if (paintFrame) win.cancelAnimationFrame(paintFrame); paintFrame = 0;
    if (gesture) { try { stage?.releasePointerCapture(gesture.pointerId); } catch {} gesture = null; }
    svg?.remove(); svg = null; paperChip?.remove(); paperChip = null; if (!preservePresentation) presentedItem = null;
    paintedKey = ''; paintedSelection = ''; stage = image = null;
  }
  function setActive(value) {
    active = Boolean(value && eligible(getTarget()) && !isBusy() && panel.dataset.aiSharingMode !== 'view');
    // Keep the last live composition while the closed preview is prepared.
    // Opening likewise keeps the raster preview until the live fonts are ready.
    if (active || panel.hidden || owner !== getTarget()) removeOverlay();
    svg?.classList.toggle('is-preview-only',!active);
    panel.dataset.aiLabelEditing = String(active);
    if (!active && tool !== 'select') setTool('select');
    section.hidden = !active; entry.setAttribute('aria-pressed',String(active));
    const epoch = ++displayEpoch;
    if (active) {
      applying = true;
      // Controls start disabled, even before the first bitmap/font presentation
      // reaches refresh(). Only the completed display may enable editing.
      section.querySelectorAll('input,textarea,select,button').forEach(control => {
        if (!control.matches('[data-label-close]')) control.disabled = true;
      });
    }
    if (active) { cancelTools(); enableLabels(); }
    refresh();
    void Promise.resolve(displayChanged(getTarget())).finally(() => { if (!destroyed && displayEpoch === epoch) { applying = false; refresh(); } });
  }
  function labelGroup({ id, object, extras, label }) {
    const group = doc.createElementNS(NS,'g'); group.dataset.aiLabelId = id;
    group.dataset.aiCommentDragPreview = ''; group.setAttribute('role','button'); group.setAttribute('tabindex','0');
    group.setAttribute('aria-label',`라벨 ${object.text}`); group.append(renderObject(object));
    const b = labelEditBounds(object), pad = frame.h * .005;
    const hit = doc.createElementNS(NS,'rect'); hit.classList.add('ai-label-edit-hit');
    for (const [key,value] of Object.entries({x:b.x-pad,y:b.y-pad,width:Math.max(b.w+pad*2,frame.w*.015),height:Math.max(b.h+pad*2,frame.h*.025)})) hit.setAttribute(key,value);
    hit.setAttribute('vector-effect','non-scaling-stroke');
    // 12-07(시안 ④): 지시선은 가늘어 잡기 어렵다 — 선을 따라 보이지 않는 넓은 잡는 줄을 둔다(글자 상자가 그 위, 글자 쪽이 먼저).
    for (const [a,b] of leaderSegments(label)) {
      const line = doc.createElementNS(NS,'line'); line.classList.add('ai-label-edit-line-hit');
      for (const [key,value] of Object.entries({x1:a.x*frame.w,y1:a.y*frame.h,x2:b.x*frame.w,y2:b.y*frame.h})) line.setAttribute(key,value);
      line.setAttribute('vector-effect','non-scaling-stroke'); group.append(line);
    }
    group.append(hit);
    // 길이 표시 선은 같은 라벨 묶음에 글자 뒤로 넣는다(선택·끌기는 글자 묶음 하나로).
    for (const extra of extras) group.prepend(renderObject(extra));
    return group;
  }
  // 12-02(F062·F066): 끌기·그 자리 고치기(incremental)에서는 지난 그리기와 객체가 같은 라벨 묶음은 그대로 두고
  // 바뀐 묶음만 새로 만들어 바꿔 끼운다. 결과 SVG는 전부 다시 만든 것과 같다.
  let paintedUnits = null; const magnifierClones = new WeakMap();
  function paint(plan, { incremental = false, prepared = null } = {}) {
    if (!svg || !frame) return;
    objects = prepared || labelEditObjects(plan,frame);
    const units = [], byId = new Map();
    for (const object of objects) {
      const id = object.aiSourceLabelId;
      if (object.aiDimensionLine && byId.has(id)) { byId.get(id).extras.push(object); continue; }
      const unit = { id, object, extras:[], label:plan.labels.find(label => label.id === id) }; byId.set(id,unit); units.push(unit);
    }
    let keys = null;
    try { const size = `${frame.w}:${frame.h}`; keys = units.map(unit => JSON.stringify([size,unit.object,unit.extras,unit.label?.mode === 'leader' ? leaderSegments(unit.label) : 0])); } catch { keys = null; }
    const previous = paintedUnits;
    const reuse = incremental && keys && previous?.svg === svg && previous.units.length === units.length
      && previous.units.every((old,i) => old.id === units[i].id && old.group.parentNode === svg);
    const keepDefs = reuse && endpointDragging() && previous.defs?.parentNode === svg ? previous.defs : null;
    if (reuse) {
      const kept = new Set(previous.units.map(old => old.group)); if (keepDefs) kept.add(keepDefs);
      for (const child of [...svg.children]) if (!kept.has(child)) child.remove();
      units.forEach((unit,i) => {
        const old = previous.units[i];
        if (old.key === keys[i]) { unit.group = old.group; return; }
        unit.group = labelGroup(unit); old.group.replaceWith(unit.group);
      });
      if (drawPreview) svg.append(drawPreview);
    } else {
      const fragment = doc.createDocumentFragment();
      for (const unit of units) { unit.group = labelGroup(unit); fragment.append(unit.group); }
      // A selection change updates handles only; it must not rebuild glyphs.
      svg.replaceChildren(fragment); if (drawPreview) svg.append(drawPreview);
    }
    paintedUnits = keys ? { svg, units:units.map((unit,i) => ({ id:unit.id, key:keys[i], group:unit.group })), defs:null } : null;
    // 1.7.3 판 늘리기: 라벨을 그림 밖으로 끄는 동안 판이 따라 늘어난다(끝나면 그 판으로 저장·복사·삽입).
    const dragging = Boolean(gesture?.moved && ['position','whole'].includes(gesture.part));
    if (dragging) syncPaperGrow(plan,objects,frame,true);
    paintPaper(plan,svg,{dragging});
    if (endpointDragging()) {
      // Reuse the live SVG scene rather than encoding the full image on every
      // pointer move. The sample contains the image and labels, never handles.
      // 12-02(F062): 끄는 동안에는 지난 확대경 장면을 두고 바뀐 라벨 묶음의 복제본만 바꾼다(첫 자식 자리 그대로).
      const cloneOf = group => { let clone = magnifierClones.get(group); if (!clone) magnifierClones.set(group,clone = group.firstElementChild.cloneNode(true)); return clone; };
      if (keepDefs && svg.firstElementChild === keepDefs) {
        const sample = keepDefs.firstElementChild, bitmap = sample.firstElementChild;
        for (const [key,value] of [['href',image.currentSrc || image.src],['width',String(frame.w)],['height',String(frame.h)]]) if (bitmap.getAttribute(key) !== value) bitmap.setAttribute(key,value);
        const wanted = [...svg.children].filter(child => child !== keepDefs).map(cloneOf), keep = new Set(wanted);
        for (const child of [...sample.children]) if (child !== bitmap && !keep.has(child)) child.remove();
        let cursor = bitmap.nextElementSibling;
        for (const clone of wanted) { if (cursor === clone) cursor = cursor.nextElementSibling; else sample.insertBefore(clone,cursor); }
      } else {
        keepDefs?.remove();
        const defs = doc.createElementNS(NS,'defs'), sample = doc.createElementNS(NS,'g');
        sample.id = magnifierSceneId;
        const bitmap = doc.createElementNS(NS,'image'); bitmap.setAttribute('href',image.currentSrc || image.src);
        bitmap.setAttribute('width',frame.w); bitmap.setAttribute('height',frame.h); sample.append(bitmap);
        for (const group of [...svg.children]) sample.append(cloneOf(group));
        defs.append(sample); svg.prepend(defs);
      }
      if (paintedUnits) paintedUnits.defs = svg.firstElementChild;
    }
    paintedSelection = ''; paintSelection(plan);
  }
  // 12-07: 판 한계 = 원래 그림 폭·높이의 절반(사방 각각). paperOf는 끄는 중인 계획의 판(늘리기 켠 것으로 셈).
  const PAPER_LIMIT = .5;
  function paperOf(plan) { if (!frame?.w || !frame?.h || !plan?.labels?.length) return null; try { return labelPaperBounds({ ...plan, paperGrow:true },frame); } catch { return null; } }
  function paperOverLimit(paper) {
    const lx = -PAPER_LIMIT*frame.w, ly = -PAPER_LIMIT*frame.h, rx = (1+PAPER_LIMIT)*frame.w, ry = (1+PAPER_LIMIT)*frame.h;
    return { x:paper.x < lx ? paper.x - lx : paper.x + paper.w > rx ? paper.x + paper.w - rx : 0,
      y:paper.y < ly ? paper.y - ly : paper.y + paper.h > ry ? paper.y + paper.h - ry : 0 };
  }
  // 늘어난 자리만 흰 종이로 칠한다(그림 자리는 비워 그림이 그대로 보이게). 끄는 동안에는 원래 판을 점선으로, 새 판 크기를 작은 표로 보인다.
  let lastFittedPaper;
  function paintPaper(plan, host, { dragging = false } = {}) {
    if (!host || !frame) return null;
    host.querySelectorAll(':scope > .ai-label-paper, :scope > .ai-label-paper-origin, :scope > .ai-label-paper-limit').forEach(node => node.remove());
    let paper; try { paper = labelPaperBounds(plan,frame,objects); } catch { paper = { x:0, y:0, w:frame.w, h:frame.h, grown:false }; }
    host.classList.toggle('is-paper-grown',paper.grown);
    // 끌기 외에도 글자 변경·서체 변경·저장 후 다시 열기에서 확장된 판을 맞춘다.
    const signature = JSON.stringify([paper,frame.w,frame.h,active]);
    if (!dragging && paper.grown && (lastFittedPaper?.owner !== owner || lastFittedPaper?.key !== signature)) {
      const current = {owner,key:signature};
      lastFittedPaper = current;
      const over = {left:-paper.x/frame.w,top:-paper.y/frame.h,
        right:Math.max(0,(paper.x+paper.w)/frame.w-1), bottom:Math.max(0,(paper.y+paper.h)/frame.h-1)};
      requestAnimationFrame(() => {
        if (!destroyed && current===lastFittedPaper && current.owner===owner) panel.aiWorkbench?.fitResultPaper?.(over);
      });
    } else if (!paper.grown && !dragging && lastFittedPaper) {
      lastFittedPaper=null;
      panel.aiWorkbench?.resetPaperFit?.();
    }
    if (paper.grown) {
      const sheet = doc.createElementNS(NS,'path'); sheet.classList.add('ai-label-paper'); sheet.setAttribute('fill-rule','evenodd');
      sheet.setAttribute('d',`M${paper.x} ${paper.y}h${paper.w}v${paper.h}h${-paper.w}Z M0 0v${frame.h}h${frame.w}v${-frame.h}Z`);
      host.prepend(sheet);
      if (dragging) {
        const origin = doc.createElementNS(NS,'rect'); origin.classList.add('ai-label-paper-origin');
        for (const [key,value] of Object.entries({x:0,y:0,width:frame.w,height:frame.h})) origin.setAttribute(key,value);
        origin.setAttribute('vector-effect','non-scaling-stroke'); host.append(origin);
        // 12-07: 한계 선 — 판이 늘어난 쪽에만 주황 점선(원래 그림 폭·높이의 절반 자리).
        const lim = { l:-PAPER_LIMIT*frame.w, t:-PAPER_LIMIT*frame.h, r:(1+PAPER_LIMIT)*frame.w, b:(1+PAPER_LIMIT)*frame.h };
        const sides = [];
        if (paper.x < 0) sides.push(`M${lim.l} ${lim.t}V${lim.b}`);
        if (paper.x + paper.w > frame.w) sides.push(`M${lim.r} ${lim.t}V${lim.b}`);
        if (paper.y < 0) sides.push(`M${lim.l} ${lim.t}H${lim.r}`);
        if (paper.y + paper.h > frame.h) sides.push(`M${lim.l} ${lim.b}H${lim.r}`);
        if (sides.length) { const line = doc.createElementNS(NS,'path'); line.classList.add('ai-label-paper-limit'); line.setAttribute('d',sides.join(' ')); line.setAttribute('vector-effect','non-scaling-stroke'); host.append(line); }
      }
    }
    placePaperChip(dragging && paper.grown ? paper : null);
    return paper;
  }
  function placePaperChip(paper) {
    if (!paper || !stage || !image) { paperChip?.remove(); paperChip = null; return; }
    const g = getImageStageGeometry(stage,image); if (!g) return;
    if (!paperChip) { paperChip = doc.createElement('div'); paperChip.className = 'ai-label-paper-chip'; paperChip.setAttribute('aria-live','polite'); paperChip.dataset.aiCommentDragPreview = ''; }
    // 12-02(F063): 끄는 프레임마다 같은 값을 다시 쓰지 않는다(글자를 다시 쓰면 작업대가 결과가 바뀐 줄 안다).
    // F070: 판이 왼쪽·위로 늘어 칩 자리가 칸 밖(음수)이 되면 칸 안쪽 끝에 붙인다(「75 × 54 mm」의 앞자리가 잘리던 것).
    const text = `${Math.round(paper.w)} × ${Math.round(paper.h)} mm`;
    const left = `${Math.max(4, g.left + paper.x/frame.w*g.width)}px`, top = `${Math.max(4, g.top + paper.y/frame.h*g.height - 26)}px`;
    if (paperChip.textContent !== text) paperChip.textContent = text;
    if (paperChip.style.left !== left) paperChip.style.left = left;
    if (paperChip.style.top !== top) paperChip.style.top = top;
    if (paperChip.parentNode !== stage) stage.append(paperChip);
  }
  function paintSelection(plan) {
    const key = selection.join('\n') || '-';
    if (!svg || paintedSelection === key) return;
    for (const group of svg.querySelectorAll('[data-ai-label-id]')) {
      const chosen = selection.includes(group.dataset.aiLabelId);
      group.classList.toggle('is-selected',chosen);
      group.querySelectorAll('.ai-label-edit-handle').forEach(handle => handle.remove());
      group.classList.toggle('is-multi-selected', chosen && selection.length > 1);
      // 11-26: 캔버스 글자 선택과 같은 표시 — 파란 1px 테두리만(여러 개면 점선). 크기 손잡이는 두지 않는다(크기는 [ ]·칸으로).
      // 끝점 손잡이는 라벨 하나만 골랐을 때만 보인다.
      if (chosen && selection.length === 1) {
        const label = selected(plan), handles = [];
        if (label.dimension) handles.push(['dim:a',label.dimension.a],['dim:b',label.dimension.b]);
        if (label.mode === 'leader' && !label.leaderRoutes?.length) {
          handles.push(['anchor',label.anchor]);
          if (label.elbow) handles.push(['elbow',label.elbow]);
          (label.extraAnchors || []).forEach((p,i) => handles.push([`extra:${i}`,p]));
        }
        if (label.mode === 'leader' && label.leaderRoutes?.length) {
          label.leaderRoutes.forEach((r,i) => { handles.push([`route:${i}:target`,r.target]); (r.controls || []).forEach((p,j) => handles.push([`control:${i}:${j}`,p])); });
        }
        const unique = handles.filter(([,p],i) => !handles.slice(0,i).some(([,old]) => Math.hypot(old.x-p.x,old.y-p.y) < 1e-6));
        for (const [part,p] of unique) {
          const handle = doc.createElementNS(NS,'circle'); handle.dataset.aiLabelHandle = part;
          handle.setAttribute('cx',p.x*frame.w); handle.setAttribute('cy',p.y*frame.h); handle.setAttribute('r',frame.h*.008);
          handle.setAttribute('vector-effect','non-scaling-stroke'); handle.classList.add('ai-label-edit-handle'); group.append(handle);
        }
      }
    }
    paintedSelection = key;
    panel.dispatchEvent(new CustomEvent('5e:ai-label-selection-change'));
  }
  function geometry() {
    if (!svg || !stage || !image) return;
    const g = getImageStageGeometry(stage,image); if (!g) return;
    Object.assign(svg.style,{ left:`${g.left}px`,top:`${g.top}px`,width:`${g.width}px`,height:`${g.height}px` });
  }
  function presented(item) {
    if (active && getTarget() === item) { presentedItem = item; refresh(); }
    else if (!active && getTarget() === item) { removeOverlay(); refreshPassive(); }
  }
  function fieldValues(label) {
    const object = objectOf(label.id);
    const typography = label.typography || {};
    const values = { text:label.text, content:label.contentMode, role:typography.role || object?.aiLabelRole || 'text',
      font:object?.aiScriptRuns ? '' : label.manualStyle ? typography.font || '' : TEXT_FONTS.find(font => font.css === object?.fontFamily)?.label || '', // 조각 글꼴로 그린 라벨은 「종류에 맞게」(11-25 밤샘 검수)
      size:ptOf((!label.manualStyle?.autoSize && label.manualStyle?.size) || (object?.fontSize || object?.labelSize || 3.5)/frame.h),
      rotation:typography.rotation || 0, x:+(label.position.x*100).toFixed(1), y:+(label.position.y*100).toFixed(1),
      spacing:object?.letterSpacing || 0, 'line-height':object?.labelLineHeight || 1.2, mode:label.mode,
      arrow:label.leaderRoutes?.[0]?.end || (label.leaderArrowHead === 'target' ? 'filled-arrow' : 'none'), dash:label.leaderDash || 'solid',
      'anchor-x':+(label.anchor.x*100).toFixed(1),'anchor-y':+(label.anchor.y*100).toFixed(1) };
    return { values, bold:object?.fontWeight === 'bold', italic:object?.italic === true };
  }
  // 1.7.3 길이 표시만 골랐으면 오른쪽 칸은 「길이 표시」 칸(선 굵기·화살표 머리·글자)이 된다.
  const dimStroke = label => { const v = Number(label.dimension?.stroke); return Number.isFinite(v) && v >= .05 && v <= 1 ? v : dimensionDefaultStroke(frame?.h || 100); };
  const dimHead = label => ['small','medium','large','xlarge'].includes(label.dimension?.head) ? label.dimension.head : 'large';
  const dimBars = label => label.dimension?.bars === 'none' ? 'none' : 'both';
  function syncDimension(labels) {
    const on = labels.length > 0 && labels.every(label => label.dimension);
    section.classList.toggle('is-dimension',on);
    section.querySelector('header strong').textContent = on ? '길이 표시' : '라벨 편집';
    section.setAttribute('aria-label',on ? '길이 표시' : '라벨 편집');
    q('dim').hidden = !on;
    q('delete').textContent = on ? '길이 표시 삭제' : '삭제';
    if (!on) return false;
    q('count').hidden = false; q('count').textContent = `길이 표시 ${labels.length}개`;
    const strokes = labels.map(dimStroke), heads = labels.map(dimHead), texts = labels.map(label => label.text);
    q('dim-stroke-value').textContent = strokes.every(v => v === strokes[0]) ? `${strokes[0].toFixed(2)} mm` : '혼합';
    for (const button of section.querySelectorAll('[data-label-dim-head]')) button.setAttribute('aria-pressed',String(heads.every(h => h === button.dataset.labelDimHead)));
    { const bars = labels.map(dimBars); for (const button of section.querySelectorAll('[data-label-dim-bars]')) button.setAttribute('aria-pressed',String(bars.every(v => v === button.dataset.labelDimBars))); }
    if (doc.activeElement !== q('dim-text')) { q('dim-text').value = texts.every(t => t === texts[0]) ? texts[0] : ''; q('dim-text').placeholder = texts.every(t => t === texts[0]) ? '' : '혼합'; }
    return true;
  }
  function syncFields(plan) {
    const labels = selectedLabels(plan), single = labels.length === 1;
    // 1.7.3(시안 7): 오른쪽 칸은 선만 — 글자는 간단 편집기(그림 위)·확대 편집기에서. 여러 개면 글자 크기도 여기서.
    section.dataset.kind = !labels.length ? '' : labels.every(label => label.dimension) ? 'dim' : labels.length > 1 ? 'multi' : labels[0].mode === 'leader' ? 'leader' : 'text';
    { const leaders = labels.filter(label => label.mode === 'leader' && !label.dimension), row = q('leader');
      row.hidden = !leaders.length;
      if (leaders.length) { const v = leaders.map(l => Number.isFinite(Number(l.leaderStroke)) && l.leaderStroke >= .05 ? Number(l.leaderStroke) : .2); q('leader-value').textContent = v.every(x => x === v[0]) ? `${v[0].toFixed(2)} mm` : '혼합'; } }
    q('fields').hidden = !labels.length;
    syncAlign(labels.length);
    // 12-07 시안: 고른 수는 머리 줄에 — 「지시선 라벨 1개」「라벨 1개」「라벨 2개 · 모두에 적용」.
    q('count').hidden = !labels.length;
    q('count').textContent = !labels.length ? '' : single ? `${labels[0].mode === 'leader' && !labels[0].dimension ? '지시선 라벨' : '라벨'} 1개` : `라벨 ${labels.length}개 · 모두에 적용`;
    if (!labels.length) { syncDimension(labels); return; }
    section.querySelectorAll('[data-label-single]').forEach(node => { node.hidden = !single; });
    if (syncDimension(labels)) return;
    const states = labels.map(fieldValues);
    // 값이 섞이면 칸을 비우고 「혼합」(시안 v6). 숫자를 넣고 Enter면 고른 라벨 모두에 들어간다.
    const keys = single ? Object.keys(states[0].values) : ['font','size','spacing'];
    for (const key of keys) {
      const value = states[0].values[key], mixed = states.some(state => state.values[key] !== value);
      if (q(key).type === 'number') q(key).placeholder = mixed ? '혼합' : '';
      if (key === 'font') q('font-mixed').hidden = !mixed;
      if (doc.activeElement !== q(key)) q(key).value = mixed ? key === 'font' ? '__mixed' : '' : value;
    }
    formulaInput.refresh(); // 11-29: 고른 라벨이 바뀌면 읽음 표시·알림도 새로
    for (const key of ['bold','italic']) {
      const on = states.filter(state => state[key]).length;
      q(key).setAttribute('aria-pressed',on === states.length ? 'true' : on ? 'mixed' : 'false');
    }
    // 크기: 한 개든 여러 개든 같은 자리(시안 ①②). 값이 다르면 「혼합」.
    { const sizes = states.map(state => state.values.size); q('size-value').textContent = sizes.every(v => v === sizes[0]) ? `${sizes[0].toFixed(1)} pt` : '혼합'; }
    // 할로 정도: 모두 같은 칸이면 그 칸을 밝은 테두리로, 다르면 아무 칸도 고르지 않고 「혼합」.
    { const levels = labels.map(label => haloLevelOf(label)), same = levels.every(v => v === levels[0]);
      for (const button of section.querySelectorAll('[data-label-halo-level]')) button.setAttribute('aria-pressed',String(same && Number(button.dataset.labelHaloLevel) === levels[0]));
      q('halo-mixed').hidden = same; }
    q('spacing').disabled = labels.every(label => label.contentMode === 'formula');
    for (const key of ['arrow','dash','anchor-x','anchor-y']) q(key).disabled = labels[0].mode !== 'leader';
  }
  function syncAlign(count) {
    for (const button of section.querySelectorAll('[data-label-align]')) {
      const tool = alignTools.find(a => a.axis === button.dataset.labelAlign);
      button.setAttribute('aria-disabled',String(count < 2 || !editable()));
      button.dataset.tip = `${tool.label} (${tool.key}) · ${count < 2 ? '라벨 두 개 이상 선택' : `${tool.tip} · 첫 선택 라벨 기준`}`;
    }
  }
  function refreshPassive() {
    const item = getTarget();
    if (active || destroyed) return;
    if (panel.hidden || !eligible(item) || !labelsVisible?.(item) || isBusy() || panel.dataset.aiLocalEraseActive === 'true') { removeOverlay(); return; }
    const nextStage = item.card?.querySelector('.ai-preview-stage'), nextImage = nextStage?.querySelector(':scope > img');
    if (!nextImage?.complete || !nextImage.naturalWidth || svg?.classList.contains('is-preview-only')) return;
    const plan = getPlan(item), key = JSON.stringify(plan);
    if (owner === item && image === nextImage && paintedKey === key && svg?.classList.contains('ai-label-click-overlay')) { geometry(); return; }
    removeOverlay(); owner = item; stage = nextStage; image = nextImage;
    frame = labelEditFrame(image.naturalWidth,image.naturalHeight,artboard());
    objects = labelEditObjects(plan,frame);
    svg = doc.createElementNS(NS,'svg'); svg.classList.add('ai-label-click-overlay'); svg.setAttribute('viewBox',`0 0 ${frame.w} ${frame.h}`);
    for (const object of objects) {
      const group = doc.createElementNS(NS,'g'); group.dataset.aiLabelId = object.aiSourceLabelId;
      group.setAttribute('role','button'); group.setAttribute('tabindex','0'); group.setAttribute('aria-label',`라벨 ${object.text} 편집`);
      const b = labelEditBounds(object), pad = frame.h*.005, hit = doc.createElementNS(NS,'rect');
      hit.classList.add('ai-label-edit-hit');
      for (const [k,v] of Object.entries({x:b.x-pad,y:b.y-pad,width:Math.max(b.w+pad*2,frame.w*.015),height:Math.max(b.h+pad*2,frame.h*.025)})) hit.setAttribute(k,v);
      group.append(hit); svg.append(group);
    }
    // 1.7.3 판이 늘어난 결과는 합성 그림(그림 크기로 잘림) 대신 여기서 라벨을 그대로 그린다 — 그림 밖 라벨이 보이게.
    if (planPaperGrown(plan,frame,objects)) {
      if (preparedFontKey === fontKey(plan)) {
        for (const group of svg.querySelectorAll('[data-ai-label-id]')) for (const object of objects.filter(o => o.aiSourceLabelId === group.dataset.aiLabelId)) group.prepend(renderObject(object));
        paintPaper(plan,svg);
      } else void prepare(item).then(() => { if (!destroyed && !active && owner === item) { paintedKey = ''; refreshPassive(); } });
    }
    paintedKey = key; stage.append(svg); resizeObserver?.observe(stage); resizeObserver?.observe(image); geometry();
  }
  function refresh() {
    const item = getTarget(); entry.disabled = !eligible(item) || isBusy() || panel.dataset.aiSharingMode === 'view';
    if (active && (panel.hidden || item && !eligible(item))) { setActive(false); return; }
    if (!active) { refreshPassive(); return; }
    // Restoring another task briefly empties the result list. Keep the chosen
    // editor open through that transition, without retaining its old handles.
    if (!item) { owner = null; selection = []; removeOverlay(); return; }
    if (owner !== item) { owner = item; selection = []; removeOverlay(true); }
    const nextStage = item.card?.querySelector('.ai-preview-stage'), nextImage = nextStage?.querySelector(':scope > img');
    if (!nextImage?.naturalWidth) return;
    if (stage !== nextStage || image !== nextImage) {
      removeOverlay(true); stage = nextStage; image = nextImage;
      frame = labelEditFrame(image.naturalWidth,image.naturalHeight,artboard());
      svg = doc.createElementNS(NS,'svg'); svg.classList.add('ai-label-edit-overlay'); svg.dataset.aiCommentDragPreview = '';
      svg.setAttribute('viewBox',`0 0 ${frame.w} ${frame.h}`); stage.append(svg);
      resizeObserver?.observe(stage); resizeObserver?.observe(image);
    }
    const plan = getPlan(item);
    if (presentedItem !== item) return;
    if (preparedFontKey !== fontKey(plan)) return;
    selection = selection.filter(id => plan.labels.some(label => label.id === id));
    const key = JSON.stringify(plan);
    if (key !== paintedKey && !gesture && !inPlace) {
      paintedKey = key; paint(plan);
    }
    if (!gesture) paintSelection(plan);
    syncFields(plan);
    const labels = selectedLabels(plan);
    section.querySelectorAll('input,textarea,select,button').forEach(control => {
      // 정렬 단추는 aria-disabled로 막는다 — 막혀 있어도 마우스를 올리면 단축키가 보인다.
      if (control.matches('[data-label-close],[data-label-align]')) return;
      control.disabled = isBusy() || applying || panel.dataset.aiSharingMode === 'view'
        || control.matches('[data-label-spacing],[data-label-step="spacing"]') && labels.every(label => label.contentMode === 'formula')
        || control.matches('[data-label-arrow],[data-label-dash],[data-label-anchor-x],[data-label-anchor-y]') && labels[0]?.mode !== 'leader';
    });
    syncAlign(labels.length);
    geometry();
  }
  // 11-26: 그림 위에서 바로 고치기 — 라벨을 두 번 누르면 라벨 바로 아래(왼쪽 끝 맞춤)에 한 줄 입력창이 붙고,
  // 치는 대로 그림 속 글자가 바뀐다. 커서·한글 조합·수식 원문은 입력창에서 정확히 보인다(사용자 결정: 늘 입력창).
  // Enter·다른 곳 누르기 = 반영(실행 취소 한 단계), Esc = 처음 글자로 되돌림.
  let inPlace = null;
  const BLANK = '\u200B';
  function openInPlace(id, { fresh = false } = {}) {
    // 12-11(g8): 다른 라벨을 두 번 눌러 열면 앞 입력창은 blur 없이 닫힌다 — 고친 글자를 버리지 않고 반영하고,
    // 반영(apply)이 끝나 편집할 수 있게 되면 새 라벨 입력창을 연다(반영 중에는 editable()이 거짓이라 바로 열 수 없다).
    const pending = closeInPlace(true);
    if (pending) { void pending.then(() => { if (!inPlace && !destroyed) { selection = [id]; openInPlace(id,{ fresh }); } }); return; }
    const plan = getPlan(getTarget()), label = plan.labels.find(item => item.id === id);
    const group = svg && [...svg.querySelectorAll('[data-ai-label-id]')].find(node => node.dataset.aiLabelId === id);
    if (!label || !group || !stage || !editable()) return;
    const input = doc.createElement('input'); input.type = 'text'; input.className = 'ai-label-inplace';
    input.value = label.text === BLANK ? '' : label.text; input.dataset.escapeFieldScope = ''; input.setAttribute('aria-label',`라벨 ${label.text} 문구`);
    stage.append(input);
    const place = () => {
      const live = svg && [...svg.querySelectorAll('[data-ai-label-id]')].find(node => node.dataset.aiLabelId === id) || group;
      const box = live.querySelector('.ai-label-edit-hit') || live;
      const r = box.getBoundingClientRect(), s = stage.getBoundingClientRect();
      const w = Math.max(120,Math.min(360,(input.value.length + 3) * 9, Math.max(60, stage.clientWidth - 8)));
      input.style.width = `${w}px`;
      // 1.7.3 F121: 입력 칸이 그림 칸 밖으로 나가면 브라우저가 칸을 스크롤해 그림이 밀린다 — 칸 안에 가두고, 아래가 모자라면 라벨 위로.
      const h = input.offsetHeight || 28;
      let top = r.bottom - s.top + 4;
      if (top + h > stage.clientHeight - 2) top = Math.max(2, r.top - s.top - h - 4);
      input.style.left = `${Math.max(2, Math.min(r.left - s.left, stage.clientWidth - w - 2))}px`; input.style.top = `${Math.min(top, Math.max(2, stage.clientHeight - h - 2))}px`;
    };
    const startObject = objectOf(id);
    // 글자가 늘거나 줄어도 왼쪽 끝은 그 자리에 둔다(가운데 기준으로 좌우로 퍼지지 않게).
    // 1.7.3(시안 7): 종류(가·A·f(x))는 사람이 고른다 — 고르기 전에는 예전처럼 친 글로 짐작, 고른 뒤에는 고른 대로.
    const startKind = label.contentMode === 'formula' ? 'formula' : label.typography?.role === 'name' ? 'latin' : 'ko';
    inPlace = { id, input, fresh, original:label.text, originalMode:label.contentMode || 'plain', left: startObject ? labelEditBounds(startObject).x : null, shift: 0,
      kind:startKind, kindSet:false, size:null, startSize:fieldValues(label).values.size };
    place();
    input.addEventListener('input',() => {
      if (doc.activeElement !== q('text')) q('text').value = input.value;
      place();
      // \the… 처럼 명령을 치는 중에는 그림을 그대로 두고, 명령이 끝나면(다음 글자) 바꿔 그린다.
      if (/\\[a-zA-Z]*$/.test(input.value.slice(0,input.selectionEnd ?? input.value.length))) return;
      const next = structuredClone(getPlan(getTarget())), target = next.labels.find(item => item.id === id);
      if (!target) return;
      try {
        preserveLabelPresentation(next,objects,frame); changeLabelText(target,input.value || BLANK);
        applyInPlaceKind(target,inPlace,input.value,input.selectionEnd);
        // 12-02(F066): 결과를 버리던 전체 계산을 빼고, 옮길 필요가 없으면 잰 객체를 그대로 그리기에 쓴다.
        const measured = labelEditObjects(next,frame), grown = measured.find(object => object.aiSourceLabelId === id);
        inPlace.shift = inPlace.left == null || !grown ? 0 : (inPlace.left - labelEditBounds(grown).x) / frame.w;
        if (inPlace.shift) moveLabel(target,inPlace.shift,0);
        paint(next,{incremental:true,prepared:inPlace.shift ? null : measured}); place();
      } catch {}
      if (doc.activeElement !== q('text')) q('text').value = input.value;
    });
    input.addEventListener('keydown',event => {
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === 'Enter') { event.preventDefault(); closeInPlace(true); }
      else if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); closeInPlace(false); }
    });
    input.addEventListener('blur',() => closeInPlace(true));
    // 1.7.3(시안 7) 간단 편집기: 입력 · 가/A/f(x) · 글자 크기 · ⤢ 확대 편집기(⌘↩).
    const current = inPlace;
    // 간단 편집기 막대가 라벨을 덮지 않게 입력 칸과 라벨을 함께 감싼 상자를 기준으로 놓는다.
    const anchorBox = () => { const i = input.getBoundingClientRect(); const live = svg && [...svg.querySelectorAll('[data-ai-label-id]')].find(node => node.dataset.aiLabelId === current.id);
      const l = (live?.querySelector('.ai-label-edit-hit') || live)?.getBoundingClientRect(); if (!l) return i;
      return { left: Math.min(i.left, l.left), right: Math.max(i.right, l.right), top: Math.min(i.top, l.top), bottom: Math.max(i.bottom, l.bottom) }; };
    inPlace.formula = attachFormulaInput(input, { mode: 'compact', mirror: false, host: stage, anchor: anchorBox,
      simple: {
        getKind: () => current.kind,
        setKind: kind => { current.kind = kind; current.kindSet = true; input.dispatchEvent(new Event('input')); },
        getSize: () => current.size ?? current.startSize,
        stepSize: delta => { current.size = Math.min(72, Math.max(3, Math.round(((current.size ?? current.startSize) + delta * .5) * 2) / 2)); input.dispatchEvent(new Event('input')); },
      },
      onOpenFull: () => { const id = current.id; closeInPlace(true); openBigEditor(id); } });
    input.focus({ preventScroll: true }); input.select();
  }
  function applyInPlaceKind(target,state,value,caret) {
    target.contentMode = state.kindSet ? (state.kind === 'formula' ? 'formula' : 'plain') : inPlaceMode(value,state.originalMode,caret);
    if (state.kindSet && state.kind !== 'formula') {
      // 종류 칸(role) 변경과 같게: 그려진 모습만 고정한 라벨의 굳은 글꼴·기울임은 새 종류에 맞게 놓아 준다(물리량 m → 한글이 기울어지던 것).
      if (target.manualStyle?.defaultFontPinned) {
        delete target.typography.font; delete target.typography.fontProfile; delete target.typography.italic;
        delete target.manualStyle.defaultFontPinned;
      }
      target.typography.role = state.kind === 'latin' ? 'name' : 'text'; delete target.typography.runs;
    }
    formulaTypography(target,state.originalMode);
    if (state.size != null) { target.manualStyle = target.manualStyle || {}; target.manualStyle.size = ratioOf(state.size); delete target.manualStyle.autoSize; }
  }
  // 캔버스 글자 도구와 같은 규칙: \theta·v_0·x^2·frac{…} 같은 문법이 있으면 수식으로 그린다.
  // 다만 \the… 처럼 명령을 치는 중이면(커서 바로 앞이 \글자) 친 그대로 보이다가, 다음 글자에서 θ로 바뀐다.
  function inPlaceMode(value,original,caretAt = null) {
    if (/\n/.test(value)) return 'plain';
    if (caretAt !== null && /\\[a-zA-Z]*$/.test(value.slice(0,caretAt))) return 'plain';
    return /\\[a-zA-Z]/.test(value) || /\b(frac|vec|sqrt)\s*\{/.test(value) || /[_^]/.test(value) || isFormulaInput(value) ? 'formula' : original === 'formula' && !value.trim() ? 'formula' : 'plain';
  }
  // 보통 글자 라벨이 수식으로 바뀌면 수식 글꼴(Latin Modern 기울임, 캔버스 수식과 같은 종류 'quantity')로 그린다 —
  // 바탕 글꼴(돋움)을 그대로 이어받아 θ′₀가 고딕 정자로 그려졌다(11-26).
  function formulaTypography(label,originalMode) {
    if (label.contentMode !== 'formula') return;
    label.typography ||= {}; delete label.typography.letterSpacing;
    if (originalMode === 'formula') return;
    if (!label.typography.role || ['text','name','symbol'].includes(label.typography.role)) label.typography.role = 'quantity';
    delete label.typography.font; delete label.typography.fontProfile; delete label.typography.italic; delete label.typography.runs;
    if (label.manualStyle) delete label.manualStyle.defaultFontPinned;
  }
  function closeInPlace(accept) {
    const current = inPlace; if (!current) return;
    inPlace = null; current.formula?.destroy(); current.input.remove();
    const text = current.input.value.trim();
    // 새로 만든 라벨을 비운 채 끝내거나 Esc로 나오면 만들기를 되돌린다(빈 라벨을 남기지 않는다).
    if (current.fresh && (!accept || !text)) { selection = []; panel.querySelector('[data-ai-edit-undo]')?.click(); return; }
    if (accept && text && (text !== current.original || current.kindSet || current.size != null)) {
      selection = [current.id];
      return changeSelected(label => {
        changeLabelText(label,text); applyInPlaceKind(label,current,text,null);
        if (current.shift) moveLabel(label,current.shift,0);
      });
    }
    else { paintedKey = ''; refresh(); }
  }
  async function change(fn, { growPaper = false, group = null } = {}) {
    if (!canEdit()) return;
    const item = getTarget(), editor = big, epoch = displayEpoch;
    // 초안은 apply가 즉시 바꾸고, 글꼴과 미리보기만 뒤늦게 끝난다.
    // 같은 확대 편집기에서 이어서 바꾼 값은 최신 초안에 순서대로 반영한다.
    if (editor && (editor.item !== item || editor.epoch !== epoch || selection.length !== 1 || selection[0] !== editor.id)) return;
    if (applying && !editor?.pending) return;
    const plan = structuredClone(getPlan(item));
    if (editor) editor.pending++;
    try {
      preserveLabelPresentation(plan,objects,frame); fn(plan);
      // Validate before adding an undo entry. 판 늘리기 표시도 같은 실행 취소 한 단계에 들어간다(⌘Z 한 번에 라벨 자리·판 크기가 함께 돌아옴).
      syncPaperGrow(plan,labelEditObjects(plan,frame),frame,growPaper);
      applying = true;
      await apply(item,plan,{ group });
    } catch (error) { status(error.message,'error'); }
    finally {
      if (editor) editor.pending--;
      if (!destroyed && epoch === displayEpoch && !editor?.pending) {
        applying = false; paintedKey = ''; refresh();
      }
    }
  }
  // 고른 라벨 모두에 같은 조작을 한 번에 넣는다 — 실행 취소 한 단계.
  function changeSelected(fn, options) {
    return change(plan => {
      const labels = selectedLabels(plan); if (!labels.length) throw new Error('편집할 라벨을 선택하세요.');
      for (const label of labels) {
        const object = objectOf(label.id);
        label.manualStyle ||= { size:(object?.fontSize || object?.labelSize || 3.5)/frame.h };
        label.typography ||= { role:'text' };
      }
      for (const label of labels) fn(label,plan,labels);
    }, options);
  }
  // 글씨 크기 [ / ] ±1pt, 자간 Shift+[ / Shift+] ±0.01em(시안 v6 nudgeProperty).
  function nudge(key,delta,group = null) {
    if (!selection.length || !editable()) return;
    if (key === 'spacing' && selectedLabels(getPlan(getTarget())).every(label => label.contentMode === 'formula')) return;
    return changeSelected(label => {
      if (key === 'size') { label.manualStyle.size = ratioOf(Math.min(72,Math.max(3,Math.round((ptOf(label.manualStyle.size)+delta)*10)/10))); delete label.manualStyle.autoSize; }
      else if (label.contentMode !== 'formula') {
        const now = Number.isFinite(label.typography.letterSpacing) ? label.typography.letterSpacing : objectOf(label.id)?.letterSpacing || 0;
        label.typography.letterSpacing = Math.min(.5,Math.max(-.1,Math.round((now+delta*.01)*100)/100));
      }
    }, { group });
  }
  function align(axis) {
    if (selection.length < 2 || !editable()) return;
    const baseId = selection[0];
    return changeSelected((label,plan) => {
      const base = plan.labels.find(item => item.id === baseId);
      if (label !== base) moveLabel(label,axis === 'x' ? base.position.x-label.position.x : 0,axis === 'y' ? base.position.y-label.position.y : 0);
    }).then(() => status(`첫 선택 라벨에 맞춰 ${axis === 'y' ? '좌우' : '상하'}로 정렬했습니다.`));
  }
  // 12-08 캔버스와 같은 키: ⇧W·⇧H 등간격(셋 이상, 양 끝 그대로), ⌃⌥W·⌃⌥H 간격 줄이기(누를 때마다 1mm, 0에서 멈춤, 첫째로 고른 라벨은 그대로).
  // 간격은 화면에 그린 라벨 테두리 끝↔끝으로 잰다. 그림 가로 = 100mm(ptOf와 같은 기준).
  function spacing(axis,mode) {
    if (!editable()) return;
    const img = image.getBoundingClientRect();
    if (!img.width || !img.height) return;
    const boxes = selection.map(id => {
      const node = svg && [...svg.querySelectorAll('[data-ai-label-id]')].find(group => group.dataset.aiLabelId === id);
      const r = node?.getBoundingClientRect();
      if (!r || (!r.width && !r.height)) return null;
      return axis === 'x' ? { id, s:(r.left-img.left)/img.width, n:r.width/img.width } : { id, s:(r.top-img.top)/img.height, n:r.height/img.height };
    }).filter(Boolean);
    if (boxes.length < (mode === 'even' ? 3 : 2)) return;
    const order = [...boxes].sort((a,b) => (a.s+a.n/2)-(b.s+b.n/2));
    const want = new Map(order.map(b => [b.id,b.s]));
    if (mode === 'even') {
      const lo = order[0].s, hi = order.at(-1).s+order.at(-1).n, gap = (hi-lo-order.reduce((sum,b) => sum+b.n,0))/(order.length-1);
      let at = lo; for (const b of order) { want.set(b.id,at); at += b.n+gap; }
      want.set(order.at(-1).id,order.at(-1).s);
    } else {
      const step = axis === 'x' ? .01 : image.naturalWidth/(100*image.naturalHeight);
      const shrink = gap => gap > 0 ? Math.max(0,gap-step) : gap;
      let k = order.findIndex(b => b.id === selection[0]); if (k < 0) k = 0;
      for (let i = k+1; i < order.length; i++) want.set(order[i].id,want.get(order[i-1].id)+order[i-1].n+shrink(order[i].s-(order[i-1].s+order[i-1].n)));
      for (let i = k-1; i >= 0; i--) want.set(order[i].id,want.get(order[i+1].id)-shrink(order[i+1].s-(order[i].s+order[i].n))-order[i].n);
    }
    const delta = new Map(order.map(b => [b.id,want.get(b.id)-b.s]));
    if ([...delta.values()].every(d => Math.abs(d) < 1e-6)) return;
    return changeSelected(label => { const d = delta.get(label.id) || 0; if (d) moveLabel(label,axis === 'x' ? d : 0,axis === 'y' ? d : 0); },
      mode === 'tight' ? { group:`tight:${axis}:${selection.join(',')}` } : undefined)
      .then(() => status(mode === 'even' ? `${axis === 'x' ? '좌우' : '상하'} 간격을 같게 했습니다.` : `${axis === 'x' ? '좌우' : '상하'} 간격을 1mm 줄였습니다.`));
  }
  function setTool(next) {
    tool = ['text','leader','dimension'].includes(next) ? next : 'select';
    leaderPoints = []; leaderHover = null; clearPreview(); placeMagnifier.hide(); // 만들기를 끝내면 확대경도 닫는다
    if (stage) stage.dataset.aiLabelTool = tool;
    panel.dataset.aiLabelTool = tool;
    panel.dispatchEvent(new CustomEvent('5e:ai-label-tool-change',{detail:{tool}}));
  }
  function clearPreview() { drawPreview?.remove(); drawPreview = null; placeTrail = []; }
  function showPreview(points) {
    placeTrail = points;
    if (!svg || !frame || points.length < 2) { clearPreview(); return; }
    if (!drawPreview) { drawPreview = doc.createElementNS(NS,'path'); drawPreview.classList.add('ai-label-draw-preview'); drawPreview.setAttribute('vector-effect','non-scaling-stroke'); }
    drawPreview.setAttribute('d',points.map((p,i) => `${i ? 'L' : 'M'}${p.x*frame.w} ${p.y*frame.h}`).join(' '));
    if (drawPreview.parentNode !== svg) svg.append(drawPreview);
  }
  // 캔버스 snapAngle과 같은 15° 맞춤(Ctrl·⌥) — 그림 픽셀 기준으로 각을 잰다.
  function leaderPoint(pivot,p,event) {
    if (!pivot || !(event.ctrlKey || event.altKey || snapKey(event))) return p;
    const w = image.naturalWidth, h = image.naturalHeight, dx = (p.x-pivot.x)*w, dy = (p.y-pivot.y)*h, length = Math.hypot(dx,dy);
    const step = Math.round(Math.atan2(dy,dx)/(Math.PI/12)), angle = step*Math.PI/12;
    return { x:pivot.x + (Math.abs(step)%12 === 6 ? 0 : Math.cos(angle)*length/w), y:pivot.y + (step%12 === 0 ? 0 : Math.sin(angle)*length/h) };
  }
  // 새 라벨 크기는 그림에 이미 있는 라벨들의 가운데 크기(없으면 24px)— 24px 고정이면 큰 그림에서 너무 작았다.
  function typicalSize() {
    const sizes = objects.filter(o => !o.aiDimensionLine).map(o => (o.fontSize || o.labelSize) / frame.h).filter(v => Number.isFinite(v) && v > 0).sort((x,y) => x-y);
    return sizes.length ? sizes[Math.floor(sizes.length/2)] : Math.max(24/image.naturalHeight,.04); // 라벨이 없으면 그림 높이의 4%
  }
  function addAt(kind,{position,points,a,b}) {
    let id = null;
    return change(plan => {
      if (plan.labels.length >= 128) throw new Error('라벨은 128개까지 추가할 수 있습니다.');
      id = `manual-${crypto.randomUUID()}`; selection = [id];
      const base = { ...(panel.dataset.aiCreateUi === 'true' && kind !== 'dimension' ? { haloRatio: 0 } : {}), id, contentMode:'plain', scope:'general',
        typography:{role:'text'}, manualStyle:{size:typicalSize()}, leaderArrowHead:'none' };
      // 11-26 사용자: 「텍스트」「지시선 라벨」 같은 글자를 미리 넣지 않는다 — 캔버스 라벨 도구처럼 빈 글자에서 바로 친다(빈 칸은 보이지 않는 글자로 둔다).
      if (kind === 'text') plan.labels.push({ ...base, text:BLANK, mode:'text', anchor:{...position}, position:{...position} });
      else if (kind === 'leader') plan.labels.push({ ...base, text:BLANK, mode:'leader', anchor:{...points[0]}, position:{...points.at(-1)},
        ...(points.length === 3 ? { elbow:{...points[1]} } : {}) });
      else {
        const mid = { x:(a.x+b.x)/2, y:(a.y+b.y)/2 };
        plan.labels.push({ ...base, text:'L', contentMode:'formula', typography:{role:'quantity'}, mode:'text', anchor:{...mid}, position:{...mid}, dimension:{ a:{...a}, b:{...b},
          ...(dimDefaults.stroke ? { stroke:dimDefaults.stroke } : {}), ...(dimDefaults.head ? { head:dimDefaults.head } : {}), ...(dimDefaults.bars ? { bars:dimDefaults.bars } : {}) } });
      }
    }).then(() => {
      setTool('select');
      if (id && getPlan(getTarget()).labels.some(label => label.id === id)) { refresh(); openInPlace(id,{ fresh: kind !== 'dimension' }); }
    });
  }
  function finishLeader() {
    if (leaderPoints.length < 2) return;
    const points = leaderPoints; leaderPoints = []; leaderHover = null; clearPreview(); placeMagnifier.hide();
    void addAt('leader',{points});
  }
  function add(leader) {
    return change(plan => {
      if (plan.labels.length >= 128) throw new Error('라벨은 128개까지 추가할 수 있습니다.');
      const id = `manual-${crypto.randomUUID()}`; selection = [id];
      // 11-25 밤샘 검수: 새 라벨이 늘 같은 자리에 생겨 앞 라벨을 덮었다 — 겹치면 오른쪽 아래로 조금씩 비켜 놓는다.
      const near = (a,b) => Math.abs(a.x-b.x) < .035 && Math.abs(a.y-b.y) < .035;
      let shift = 0;
      while (shift < 6 && plan.labels.some(label => near(label.position,{x:.5+shift*.07,y:.5+shift*.07})
        || leader && label.mode === 'leader' && near(label.anchor,{x:.35+shift*.07,y:point(.65+shift*.07)}))) shift++;
      const step = (shift % 6)*.07;
      plan.labels.push({ ...(panel.dataset.aiCreateUi === 'true' ? { haloRatio: 0 } : {}), id,text:'라벨',mode:leader?'leader':'text',contentMode:'plain',scope:'general',
        anchor:{x:point((leader ? .35 : .5)+step),y:point((leader ? .65 : .5)+step)},position:{x:.5+step,y:.5+step},typography:{role:'text'},
        manualStyle:{size:24/image.naturalHeight},leaderArrowHead:'none' });
    });
  }
  listen(entry,'click',() => setActive(!active)); listen(q('close'),'click',() => setActive(false));
  listen(q('add'),'click',() => void add(false)); listen(q('add-leader'),'click',() => void add(true));
  listen(q('text'),'change',() => void changeSelected(label => {
    changeLabelText(label,q('text').value);
    // 11-29: 한글 수식·LaTeX으로 쳤으면 수식으로 그린다.
    if (label.contentMode !== 'formula' && isFormulaInput(q('text').value)) { const was = label.contentMode || 'plain'; label.contentMode = 'formula'; formulaTypography(label,was); }
  }));
  for (const key of ['content','role','font','size','rotation','spacing','line-height','mode','arrow','dash','x','y','anchor-x','anchor-y']) {
    listen(q(key),'change',() => void changeSelected((label,plan) => {
      const value = q(key).value;
      if (key === 'font' && value === '__mixed') return;
      if (q(key).type === 'number' && (!value.trim() || !q(key).checkValidity())) throw new Error('입력 범위 안의 숫자를 입력하세요.');
      if (key === 'content') { label.contentMode = value; delete label.typography.runs; delete label.typography.letterSpacing; }
      else if (key === 'role') {
        if (label.manualStyle.defaultFontPinned) {
          delete label.typography.font; delete label.typography.fontProfile; delete label.typography.italic;
          delete label.manualStyle.defaultFontPinned;
        }
        label.typography.role = value; delete label.typography.runs;
      }
      else if (key === 'font') {
        delete label.typography.fontProfile; delete label.manualStyle.defaultFontPinned;
        if (value) label.typography.font = value; else delete label.typography.font;
      }
      else if (key === 'size') { label.manualStyle.size = ratioOf(Number(value)); delete label.manualStyle.autoSize; }
      else if (key === 'rotation') label.typography.rotation = Number(value);
      else if (key === 'spacing') { if (label.contentMode !== 'formula') label.typography.letterSpacing = Number(value); }
      else if (key === 'line-height') label.typography.lineHeight = Number(value);
      else if (key === 'mode') {
        label.mode = value;
        if (value === 'text') { label.anchor = {...label.position}; for (const k of ['leaderRoutes','elbow','extraAnchors']) delete label[k]; }
        else label.anchor = { x:point(label.position.x-.15),y:point(label.position.y+.15) };
      } else if (key === 'arrow') { label.leaderArrowHead = 'none'; label.leaderRoutes ||= [{kind:'straight',attachment:'label',start:{...label.position},target:{...label.anchor},controls:[],end:value}]; for (const r of label.leaderRoutes) r.end = value; }
      else if (key === 'dash') { label.leaderDash = value; }
      else {
        const part = key.startsWith('anchor') ? 'anchor' : 'position', axis = key.endsWith('x') ? 'x' : 'y';
        moveLabel(label,axis === 'x' ? Number(value)/100-label[part].x : 0,axis === 'y' ? Number(value)/100-label[part].y : 0,part);
      }
    }));
  }
  // 여러 개를 고르면 모두 켜져 있을 때만 끄고, 아니면 모두 켠다(시안 v6). 켤지 끌지는 바꾸기 전에 한 번만 정한다.
  const toggleFace = (isOn,set) => change(plan => {
    const labels = selectedLabels(plan); if (!labels.length) throw new Error('편집할 라벨을 선택하세요.');
    for (const label of labels) { label.manualStyle ||= { size:(objectOf(label.id)?.fontSize || objectOf(label.id)?.labelSize || 3.5)/frame.h }; label.typography ||= { role:'text' }; }
    const on = !labels.every(isOn);
    for (const label of labels) set(label,on);
  });
  listen(q('bold'),'click',() => void toggleFace(label => label.typography.fontWeight === 'bold',(label,on) => { label.typography.fontWeight = on ? 'bold' : 'normal'; }));
  listen(q('italic'),'click',() => void toggleFace(label => label.typography.italic === true,(label,on) => {
    // 조각 글꼴로 그린 라벨은 글꼴을 그대로 두고 기울임만 바꾼다(11-25 밤샘 검수).
    if (!objectOf(label.id)?.aiScriptRuns) delete label.manualStyle.defaultFontPinned;
    label.typography.italic = on;
  }));
  // 12-07: 할로 정도 네 칸(끔·얇게·보통·굵게) — 고른 라벨 모두에 한 번에(실행 취소 한 단계).
  for (const button of section.querySelectorAll('[data-label-halo-level]')) listen(button,'click',() => void change(plan => {
    const labels = selectedLabels(plan); if (!labels.length) throw new Error('편집할 라벨을 선택하세요.');
    for (const label of labels) label.haloRatio = Number(button.dataset.labelHaloLevel);
  }));
  // 12-07: 오른쪽 칸 글씨 크기 −/＋ 0.5pt(⌘↓·⌘↑와 같은 걸음). 이어 누르면 실행 취소 한 단계.
  for (const button of section.querySelectorAll('[data-label-size-step]')) listen(button,'click',() => void nudge('size',Number(button.dataset.labelSizeStep)*.5,`nudge:size-step:${selection.join(',')}`));
  for (const button of section.querySelectorAll('[data-label-step]')) listen(button,'click',() => void nudge(button.dataset.labelStep,Number(button.dataset.delta)));
  for (const button of section.querySelectorAll('[data-label-align]')) listen(button,'click',() => { if (button.getAttribute('aria-disabled') === 'false') void align(button.dataset.labelAlign); });
  for (const [key,symbol] of [['sub','_'],['sup','^']]) listen(q(key),'click',() => {
    const input = q('text'), a = input.selectionStart, b = input.selectionEnd;
    if (a === b) { status('첨자로 바꿀 글자를 문구에서 선택하세요.','warn'); input.focus({ preventScroll: true }); return; }
    const next = input.value.slice(0,a)+symbol+'{'+input.value.slice(a,b)+'}'+input.value.slice(b);
    void changeSelected(label => { changeLabelText(label,next); label.contentMode = 'formula'; delete label.typography.letterSpacing; }).then(() => { input.value = next; input.focus({ preventScroll: true }); input.setSelectionRange(a+2,b+2); });
  });
  listen(q('script-role'),'change',() => {
    const input = q('text');
    void changeSelected(label => {
      const spans = getFormulaScriptSpans(label.text).filter(span => span.start < input.selectionEnd && span.end > input.selectionStart);
      if (!spans.length) throw new Error('문구에서 서체를 바꿀 첨자를 선택하세요.');
      label.typography.scriptStyles = [...(label.typography.scriptStyles || []).filter(style => !spans.some(span => span.start === style.start && span.end === style.end)),
        ...spans.map(span => ({start:span.start,end:span.end,kind:span.kind,role:q('script-role').value}))];
    });
  });
  listen(q('open-big'),'click',() => { if (selection.length === 1) openBigEditor(selection[0]); });
  listen(q('duplicate'),'click',() => void change(plan => {
    const sources = selectedLabels(plan); if (!sources.length) return;
    if (plan.labels.length + sources.length > 128) throw new Error('라벨은 128개까지 추가할 수 있습니다.');
    const copies = sources.map(source => { const label = structuredClone(source); label.id = `manual-${crypto.randomUUID()}`; moveLabel(label,.03,.03); return label; });
    plan.labels.push(...copies); selection = copies.map(label => label.id);
  }));
  // 1.7.3 길이 표시 칸: 선 굵기 0.05mm씩(0.05~1.0), 화살표 머리 작게·보통·크게, 글자(수식). 고른 길이 표시 모두에 한 번에.
  for (const button of section.querySelectorAll('[data-label-dim-stroke]')) listen(button,'click',() => {
    const delta = Number(button.dataset.labelDimStroke);
    let next = null;
    void changeSelected(label => {
      if (!label.dimension) return;
      next = Math.min(1,Math.max(.05,Math.round((dimStroke(label) + delta*.05)/.05)*.05));
      label.dimension.stroke = Math.round(next*1000)/1000;
    }).then(() => { if (next !== null) rememberDim({ stroke:Math.round(next*1000)/1000 }); });
  });
  for (const button of section.querySelectorAll('[data-label-dim-head]')) listen(button,'click',() => {
    const head = button.dataset.labelDimHead;
    void changeSelected(label => { if (label.dimension) label.dimension.head = head; }).then(() => rememberDim({ head }));
  });
  for (const button of section.querySelectorAll('[data-label-dim-bars]')) listen(button,'click',() => {
    const bars = button.dataset.labelDimBars;
    void changeSelected(label => { if (label.dimension) label.dimension.bars = bars; }).then(() => rememberDim({ bars }));
  });
  for (const button of section.querySelectorAll('[data-label-leader-stroke]')) listen(button,'click',() => {
    const delta = Number(button.dataset.labelLeaderStroke);
    void changeSelected(label => {
      if (label.mode !== 'leader' || label.dimension) return;
      const now = Number.isFinite(Number(label.leaderStroke)) && label.leaderStroke >= .05 ? Number(label.leaderStroke) : .2;
      label.leaderStroke = Math.round(Math.min(1,Math.max(.05,now + delta*.05))*1000)/1000;
    });
  });
  // 1.7.3(시안 7) 확대 편집기(⤢·⌘↩): 미리보기 → 입력 · 가/A/f(x) · 글자 크기 → 글꼴 한 줄 → 틀·기호 → ▸ 서식.
  // 오른쪽 칸에 있던 칸들을 열려 있는 동안만 빌려 온다(값·동작은 그대로). 취소하면 연 때의 라벨로 되돌린다.
  let big = null;
  function bigPreviewSvg(id,text) {
    try {
      const object = bigEditorPreviewObject({ plan:getPlan(getTarget()), id, objects, frame, edit:label => {
        changeLabelText(label,text);
        if (label.contentMode !== 'formula' && isFormulaInput(text)) { const was = label.contentMode || 'plain'; label.contentMode = 'formula'; formulaTypography(label,was); }
      } });
      return object ? labelTypographyPreviewSvg(object,doc) : null;
    } catch { return null; }
  }
  function openBigEditor(id) {
    if (big || !editable()) return;
    const plan = getPlan(getTarget()), label = plan.labels.find(item => item.id === id);
    if (!label) return;
    selection = [id]; refresh();
    const snapshot = structuredClone(plan.labels);
    const overlay = doc.createElement('div'); overlay.className = 'ai-label-big'; overlay.setAttribute('role','dialog'); overlay.setAttribute('aria-modal','true'); overlay.setAttribute('aria-label','수식 편집기');
    const d = getFontDefaults(), latin = primaryFontName(labelLatinStack(d));
    overlay.innerHTML = `<div class="ai-label-big-dlg"><header><b>수식 편집기</b><small></small><button type="button" data-big-close aria-label="닫기">✕</button></header>
      <div class="ai-label-big-pv"></div><div data-slot="text"></div>
      <div class="ai-label-big-row"><div class="ai-label-big-kind" role="group" aria-label="글자 종류"><button type="button" data-kind="ko"><b>가</b> 한글</button><button type="button" data-kind="latin"><b>A</b> 영어</button><button type="button" data-kind="formula"><b><i>f</i>(<i>x</i>)</b> 수식</button></div><div data-slot="size"></div></div>
      <div class="ai-label-big-font">글꼴: ${d.labelKo} · ${latin} · 한글 수식 <button type="button" data-big-font-settings>설정에서 바꾸기</button><button type="button" data-big-font-toggle aria-expanded="false">▸ 이 라벨만 다르게</button></div>
      <div data-slot="font" hidden></div><div data-slot="hint"></div><div data-slot="palette"></div>
      <details class="ai-label-big-more"><summary>서식 — 굵게·기울임·할로·자간·회전·위치·지시선 모양</summary><div data-slot="style"></div><div data-slot="grid"></div><div data-slot="detail"></div></details>
      <footer><button type="button" data-big-cancel>취소 <kbd>Esc</kbd></button><button type="button" data-big-apply class="primary">적용 <kbd>↩</kbd></button></footer></div>`;
    doc.body.append(overlay);
    const slot = name => overlay.querySelector(`[data-slot="${name}"]`);
    const borrowed = [];
    const borrow = (node,name) => { if (!node) return; const home = doc.createComment('ai-label-big'); node.before(home); borrowed.push({node,home}); slot(name).append(node); };
    borrow(q('text').closest('label'),'text');
    borrow(q('size').closest('.ai-label-edit-stepped'),'size');
    borrow(q('font').closest('label'),'font');
    borrow(formulaInput.el.hint,'hint'); borrow(formulaInput.el.warns,'hint'); borrow(formulaInput.el.palette,'palette');
    borrow(q('bold').closest('.ai-label-edit-tools'),'style'); borrow(q('halo')?.closest('.ai-label-edit-row'),'style');
    borrow(section.querySelector('.ai-label-edit-grid'),'grid');
    borrow(section.querySelector('.ai-label-edit-detail'),'detail');
    overlay.querySelector('small').textContent = `라벨 「${label.text}」`;
    const pv = overlay.querySelector('.ai-label-big-pv');
    const kindOf = l => l.contentMode === 'formula' ? 'formula' : l.typography?.role === 'name' ? 'latin' : 'ko';
    const paint = () => {
      const now = getPlan(getTarget()).labels.find(item => item.id === id); if (!now) return;
      overlay.querySelectorAll('[data-kind]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.kind === kindOf(now))));
      pv.replaceChildren();
      const text = q('text').value;
      // 12-14: 미리보기는 「적용」과 같은 길로 그린다 — 예전에는 수식이면 글꼴 없이(돋움·정체) buildFormulaPreviewSvg,
      // 아니면 Times/한글 글꼴 span 하나로 그려 「2m」이 미리보기(통째 정체·다른 글꼴)와 결과(2 정자 + m 기울임 Latin Modern)가 달랐다.
      const svg = text.trim() ? bigPreviewSvg(id,text) : null;
      if (svg) pv.append(svg);
      else if (text.trim()) { const fallback = kindOf(now) === 'formula' ? buildFormulaPreviewSvg(text,{ fontSize:3.7 }) : null; if (fallback) pv.append(fallback); else { const span = doc.createElement('span'); span.textContent = text; span.style.fontFamily = kindOf(now) === 'latin' ? labelLatinStack(d) : fontStackFor(d.labelKo); pv.append(span); } }
    };
    overlay.querySelectorAll('[data-kind]').forEach(button => button.addEventListener('click',() => {
      const kind = button.dataset.kind;
      q('content').value = kind === 'formula' ? 'formula' : 'plain'; q('content').dispatchEvent(new Event('change',{bubbles:true}));
      if (kind !== 'formula') { q('role').value = kind === 'latin' ? 'name' : 'text'; q('role').dispatchEvent(new Event('change',{bubbles:true})); }
      setTimeout(paint,60);
    }));
    overlay.querySelector('[data-big-font-toggle]').addEventListener('click',event => { const open = slot('font').hidden; slot('font').hidden = !open; event.currentTarget.setAttribute('aria-expanded',String(open)); event.currentTarget.textContent = open ? '▾ 이 라벨만 다르게' : '▸ 이 라벨만 다르게'; });
    overlay.querySelector('[data-big-font-settings]').addEventListener('click',async () => { try { (await import('./font-defaults.js?v=1.7.0-four-session-integration')).openFontDefaults?.(); } catch {} });
    const onInput = () => paint();
    q('text').addEventListener('input',onInput);
    const close = async cancel => {
      if (!big) return;
      q('text').removeEventListener('input',onInput);
      if (!cancel) q('text').dispatchEvent(new Event('change',{bubbles:true}));
      for (const {node,home} of borrowed) { home.replaceWith(node); }
      const restoring = cancel && change(next => { next.labels = structuredClone(snapshot); });
      overlay.remove(); big = null;
      if (restoring) await restoring;
      refresh();
    };
    overlay.querySelector('[data-big-close]').addEventListener('click',() => void close(false));
    overlay.querySelector('[data-big-cancel]').addEventListener('click',() => void close(true));
    overlay.querySelector('[data-big-apply]').addEventListener('click',() => void close(false));
    overlay.addEventListener('keydown',event => {
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); void close(true); }
      else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey || !event.target.closest('textarea'))) { event.preventDefault(); void close(false); }
    });
    overlay.addEventListener('mousedown',event => { if (event.target === overlay) void close(false); });
    big = { close, item:getTarget(), id, epoch:displayEpoch, pending:0 };
    paint(); q('text').focus({ preventScroll: true }); q('text').select?.();
  }
  listen(q('dim-text'),'change',() => {
    const value = q('dim-text').value.trim(); if (!value) return;
    void changeSelected(label => { changeLabelText(label,value); label.contentMode = 'formula'; delete label.typography.letterSpacing; });
  });
  const deleteSelected = () => { const ids = new Set(selection); return change(plan => {
    plan.labels = plan.labels.filter(label => !ids.has(label.id));
    plan.relationGroups = (plan.relationGroups || []).map(group => ({...group,labelIds:group.labelIds.filter(id => !ids.has(id))})).filter(group => group.labelIds.length > 1);
    selection = [];
  }); };
  listen(q('delete'),'click',() => void deleteSelected());
  function normalized(event) { const r = image.getBoundingClientRect(); return {x:(event.clientX-r.left)/r.width,y:(event.clientY-r.top)/r.height}; }
  const manualAllowed = () => panel.dataset.aiResultMode !== 'chat' && panel.dataset.aiLocalEraseActive !== 'true';
  // 빈 곳을 끌면 사각 안에 걸친 라벨을 고른다. Shift·Ctrl/⌘이면 있던 선택에 더한다(시안 v6 'box').
  function boxSelect(g,end) {
    const x1 = Math.min(g.start.x,end.x)*frame.w, x2 = Math.max(g.start.x,end.x)*frame.w;
    const y1 = Math.min(g.start.y,end.y)*frame.h, y2 = Math.max(g.start.y,end.y)*frame.h;
    const hits = objects.filter(object => { const b = labelEditBounds(object); return b.x <= x2 && b.x+b.w >= x1 && b.y <= y2 && b.y+b.h >= y1; })
      .map(object => object.aiSourceLabelId);
    selection = [...new Set([...g.base,...hits])];
    if (!g.rect) { g.rect = doc.createElementNS(NS,'rect'); g.rect.classList.add('ai-label-edit-marquee'); g.rect.setAttribute('vector-effect','non-scaling-stroke'); }
    for (const [key,value] of Object.entries({x:x1,y:y1,width:x2-x1,height:y2-y1})) g.rect.setAttribute(key,value);
    if (!g.rect.isConnected) svg?.append(g.rect);
    paintSelection(getPlan(g.item)); syncFields(getPlan(g.item));
  }
  // 잡은 점이 지시선 끝에서 몇 px 안이면 그 끝, 선 위면 'whole', 아니면 null(글자). 화면 px로 잰다.
  const ENDPOINT_GRAB_PX = 10, LINE_GRAB_PX = 8;
  function leaderGrab(id,event) {
    let label; try { label = getPlan(getTarget()).labels.find(item => item.id === id); } catch { return null; }
    if (label?.mode !== 'leader' || label.dimension || !image) return null;
    const r = image.getBoundingClientRect(); if (!r.width || !r.height) return null;
    const p = normalized(event), px = (a,b) => Math.hypot((a.x-b.x)*r.width,(a.y-b.y)*r.height);
    let best = null;
    for (const [part,q] of leaderGrabPoints(label).ends) { const d = px(p,q); if (d <= ENDPOINT_GRAB_PX && (!best || d < best.d)) best = { part, d }; }
    if (best) return best.part;
    if (event.target.classList?.contains('ai-label-edit-hit')) return null;
    const toSegment = ([a,b]) => {
      const ax = a.x*r.width, ay = a.y*r.height, bx = b.x*r.width, by = b.y*r.height, x = p.x*r.width, y = p.y*r.height;
      const vx = bx-ax, vy = by-ay, len = vx*vx+vy*vy, t = len ? Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/len)) : 0;
      return Math.hypot(x-ax-t*vx,y-ay-t*vy);
    };
    return leaderSegments(label).some(segment => toSegment(segment) <= LINE_GRAB_PX) ? 'whole' : null;
  }
  listen(panel,'pointerdown',event => {
    if (event.button !== 0) return;
    const target = event.target.closest?.('[data-ai-label-id]');
    if (active && tool !== 'select' && svg && stage && editable() && manualAllowed()
      && (stage.contains(event.target) || getTarget()?.card?.contains(event.target))
      && !event.target.closest?.('.ai-label-inplace,button,input,select,textarea,summary,[role="button"]:not([data-ai-label-id])')) {
      const p = normalized(event);
      if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (tool === 'text') { void addAt('text',{position:p}); return; }
      if (tool === 'leader') {
        if (leaderPoints.length === 3) leaderPoints.pop();
        leaderPoints.push(leaderPoint(leaderPoints.at(-1),p,event)); leaderHover = null; showPreview(leaderPoints);
        status(leaderPoints.length < 2 ? '글자 자리를 클릭하세요.' : 'Enter 또는 Space로 완성합니다. 한 번 더 클릭하면 꺾인 지시선이 됩니다.','ok');
        return;
      }
      gesture = { part:'dimension', item:getTarget(), start:p, end:p, pointerId:event.pointerId, moved:false };
      try { stage.setPointerCapture(event.pointerId); } catch {}
      return;
    }
    if (active && !target && svg && stage && editable() && manualAllowed() && [image,stage,svg].includes(event.target)) {
      const start = normalized(event);
      if (start.x < 0 || start.x > 1 || start.y < 0 || start.y > 1) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const additive = event.shiftKey || event.ctrlKey || event.metaKey;
      gesture = { part:'box', item:getTarget(), start, pointerId:event.pointerId, moved:false, base:additive ? [...selection] : [] };
      try { stage.setPointerCapture(event.pointerId); } catch {}
      return;
    }
    if (!target || !svg?.contains(target)) return;
    if (!active) {
      if (panel.dataset.aiResultMode === 'chat') return;
      if (isBusy() || panel.dataset.aiLocalEraseActive === 'true' || panel.dataset.aiSharingMode === 'view') return;
      event.preventDefault(); event.stopImmediatePropagation(); selection = [target.dataset.aiLabelId]; setActive(true); return;
    }
    if (!editable() || !manualAllowed()) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const id = target.dataset.aiLabelId, handle = event.target.dataset.aiLabelHandle;
    // 12-07(시안 ④): 지시선 라벨은 잡은 곳으로 나눈다 — 끝 근처면 끝만(고르지 않았어도, 확대경), 선 가운데면 통째로, 글자면 글자만.
    const part = handle || leaderGrab(id,event) || 'position', endpoint = !['position','whole'].includes(part);
    // Ctrl/⌘ 클릭은 놓을 때 선택에 더하거나 뺀다. 고른 라벨 중 하나를 잡으면 고른 것을 함께 옮긴다.
    const toggle = (event.metaKey || event.ctrlKey) && !endpoint, previous = [...selection];
    if (endpoint || !selection.includes(id) && !toggle) selection = [id];
    refresh(); const plan = structuredClone(getPlan(getTarget()));
    gesture = { plan,item:getTarget(),part,start:normalized(event),pointerId:event.pointerId,moved:false,
      id,toggle,previous,ids:!endpoint && !toggle && selection.includes(id) ? [...selection] : [id] };
    try { stage.setPointerCapture(event.pointerId); } catch {}
  },{capture:true});
  listen(panel,'pointermove',event => {
    if (!gesture && active && tool === 'leader' && leaderPoints.length && image) {
      leaderHover = leaderPoint(leaderPoints.at(-1),normalized(event),event); showPreview([...leaderPoints,leaderHover]); placeMagnifier.move({x:event.clientX,y:event.clientY}); return;
    }
    if (gesture?.part === 'dimension' && gesture.pointerId === event.pointerId) {
      event.preventDefault(); event.stopImmediatePropagation();
      gesture.end = leaderPoint(gesture.start,normalized(event),event); gesture.moved = true; showPreview([gesture.start,gesture.end]); placeMagnifier.move({x:event.clientX,y:event.clientY}); return;
    }
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (!editable() || getTarget() !== gesture.item) { gesture?.rect?.remove(); gesture = null; magnifier.hide(); refresh(); return; }
    event.preventDefault(); event.stopImmediatePropagation(); const end = normalized(event), g = gesture;
    let dx = end.x-g.start.x, dy = end.y-g.start.y;
    if (Math.hypot(dx,dy) < .001) return;
    if (g.part === 'box') { g.moved = true; boxSelect(g,end); return; }
    if (!g.moved && (g.toggle || snapKey(event) && g.ids.length > 1)) {
      // 시안 v6: Ctrl/⌘·각도 맞춤 키를 누른 채 끌면 잡은 라벨 하나만 옮긴다.
      selection = [g.id]; g.ids = [g.id]; paintedSelection = ''; paintSelection(g.plan); syncFields(g.plan);
    }
    g.moved = true;
    // 12-02(F062): 계획 전체를 프레임마다 복제하지 않는다 — 옮기는 라벨만 새로 복제하고 나머지는 시작 때 복제본(g.plan)을 같이 쓴다.
    const moving = new Set(g.ids.length === 1 ? [g.id] : g.ids);
    const build = (mx, my) => {
      const plan = { ...g.plan, labels:g.plan.labels.map(label => moving.has(label.id) ? structuredClone(label) : label) };
      if (g.ids.length === 1) {
        const label = plan.labels.find(item => item.id === g.id);
        if (g.part === 'whole') { moveLeaderWhole(label,mx,my); return plan; }
        if ((snapKey(event) || event.ctrlKey || event.altKey) && (label.mode === 'leader' || label.dimension && g.part.startsWith('dim:'))) ({dx:mx,dy:my} = snappedLeaderDelta(label,g.part,mx,my,frame));
        if (['position','anchor'].includes(g.part)) moveLabel(label,mx,my,g.part);
        else moveLeaderHandle(label,g.part,mx,my);
      } else for (const label of plan.labels) if (g.ids.includes(label.id)) { if (g.part === 'whole') moveLeaderWhole(label,mx,my); else moveLabel(label,mx,my); }
      return plan;
    };
    let plan = build(dx,dy);
    // 12-07(시안 real2.html): 판은 원래 그림 폭·높이의 절반까지만(사방 각각) 늘어난다 — 넘으면 그 자리에서 멈춘다.
    let paper = paperOf(plan);
    if (paper) {
      const over = paperOverLimit(paper);
      if (over.x || over.y) { dx -= over.x/frame.w; dy -= over.y/frame.h; plan = build(dx,dy); paper = paperOf(plan); g.limited = true; }
      // 끄는 동안 화면이 따라간다: 늘어난 판이 결과 칸에 다 보이게 배율을 줄인다(줄이기만, 놓은 뒤에도 그 배율).
      if (paper && frame.w && frame.h) panel.aiWorkbench?.fitResultPaper?.({ left:Math.max(0,-paper.x)/frame.w, top:Math.max(0,-paper.y)/frame.h,
        right:Math.max(0,paper.x+paper.w-frame.w)/frame.w, bottom:Math.max(0,paper.y+paper.h-frame.h)/frame.h });
    }
    g.next = plan;
    if (!paintFrame) paintFrame = win.requestAnimationFrame(() => { paintFrame = 0; if (gesture === g) paint(g.next,{incremental:true}); });
    if (endpointDragging()) magnifier.move({x:event.clientX,y:event.clientY});
  },{capture:true});
  function finishGesture(event,accept) {
    const g = gesture; if (!g || g.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopImmediatePropagation(); gesture = null;
    magnifier.hide();
    if (paintFrame) win.cancelAnimationFrame(paintFrame); paintFrame = 0;
    try { stage.releasePointerCapture(g.pointerId); } catch {}
    if (g.part === 'dimension') {
      clearPreview(); placeMagnifier.hide();
      const end = g.end || normalized(event), px = Math.hypot((end.x-g.start.x)*image.getBoundingClientRect().width,(end.y-g.start.y)*image.getBoundingClientRect().height);
      if (accept && px >= 3) void addAt('dimension',{a:g.start,b:{x:Math.max(0,Math.min(1,end.x)),y:Math.max(0,Math.min(1,end.y))}});
      return;
    }
    if (g.part === 'box') {
      g.rect?.remove();
      if (!accept) selection = g.base; else if (!g.moved) selection = g.base; // 빈 곳 클릭은 선택을 비운다.
      paintedSelection = ''; refresh(); return;
    }
    placePaperChip(null);
    if (accept && g.moved && editable() && getTarget() === g.item) {
      lastClick = null;
      void change(plan => { Object.assign(plan,g.next); if (!g.next.paperGrow) delete plan.paperGrow; }, { growPaper:Boolean(g.next.paperGrow) }).then(() => {
        // 12-07: 30mm 알림 대신 한계 알림 — 판은 그림 폭·높이의 절반까지만 늘어난다.
        if (g.limited && !warnedPaper.has(g.item)) { warnedPaper.add(g.item); status('판은 그림 폭·높이의 절반까지만 늘어납니다 · 주황 점선이 한계입니다.','warn'); }
      });
      return;
    }
    if (g.moved) paintedKey = '';
    else if (accept && ['position','whole'].includes(g.part)) {
      if (g.toggle) selection = g.previous.includes(g.id) ? g.previous.filter(id => id !== g.id) : [...g.previous,g.id];
      else selection = [g.id];
      // 라벨을 두 번 누르면 문구 칸에서 바로 고친다.
      const now = event.timeStamp, again = !g.toggle && lastClick?.id === g.id && now-lastClick.time < 450;
      lastClick = again || g.toggle ? null : {id:g.id,time:now};
      if (again) { refresh(); openInPlace(g.id); return; }
    }
    refresh();
  }
  listen(panel,'pointerup',event => finishGesture(event,true),{capture:true});
  listen(panel,'pointercancel',event => finishGesture(event,false),{capture:true});
  // 11-25 밤샘 검수: 문구·서식 칸에서 Esc는 그 칸에 쓰던 것을 버리고 칸에서 나온다(창은 닫지 않는다).
  let fieldStart = null;
  listen(section,'focusin',event => { if (event.target.matches?.('input,textarea,select')) fieldStart = {field:event.target, value:event.target.value}; });
  listen(section,'keydown',event => {
    if (event.isComposing) return;
    // 숫자 칸에서 Enter는 값을 넣고(고른 라벨 모두) 칸에서 나온다 — 바로 [ ] W H를 쓸 수 있게.
    if (event.key === 'Enter' && event.target.matches?.('input')) { event.preventDefault(); event.target.blur(); return; }
    if (event.key !== 'Escape' || !event.target.matches?.('input,textarea,select')) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (fieldStart?.field === event.target) event.target.value = fieldStart.value;
    event.target.blur();
  });
  // 라벨 단축키. 그림 쪽(본문)이나 AI 창 안에 포커스가 있을 때만 받고, 글 입력 칸에서는 글자로 들어간다.
  listen(doc,'keydown',event => {
    const t = event.target;
    if (panel.hidden || panel.inert || !(panel.contains(t) || t === doc.body || t === doc.documentElement)) return;
    // 체크칸·슬라이더에 초점이 남아도 라벨 키는 받는다(F031). 슬라이더의 방향키·체크칸의 Space만 그 칸에 남긴다.
    if (isTextEntryTarget(t) || isComposingKey(event)) return;
    if (t.matches?.('input[type=range]') && event.key.startsWith('Arrow')) return;
    if (t.matches?.('input') && event.key === ' ') return;
    if (doc.querySelector('dialog[open],.modal-overlay:not([hidden]):not(#ai-image-panel)')) return;
    const group = t.closest?.('[data-ai-label-id]'), key = shortcutKey(event), plain = !event.metaKey && !event.ctrlKey && !event.altKey;
    const take = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    if (!active) {
      if (group && ['Enter',' '].includes(event.key) && !event.repeat && !entry.disabled) { take(); selection = [group.dataset.aiLabelId]; setActive(true); }
      return;
    }
    if (!manualAllowed()) return;
    if (tool === 'leader' && ['Enter',' '].includes(event.key) && leaderPoints.length) { take(); finishLeader(); return; }
    if (tool !== 'select' && event.key === 'Escape') { take(); setTool('select'); status('선택 도구로 돌아왔습니다.','ok'); return; }
    if (group && ['Enter',' '].includes(event.key)) { event.preventDefault(); selection = [group.dataset.aiLabelId]; refresh(); q('text').focus({ preventScroll: true }); }
    else if (modKey(event) && !event.altKey && !event.shiftKey && key === 'a') {
      take(); selection = getPlan(getTarget()).labels.map(label => label.id); refresh();
    }
    else if (plain && !event.shiftKey && ['w','h'].includes(key)) {
      if (selection.length < 2) return;
      take(); if (!event.repeat) void align(key === 'w' ? 'y' : 'x');
    }
    else if (plain && event.shiftKey && ['KeyW','KeyH'].includes(event.code)) {
      if (selection.length < 3) return;
      take(); if (!event.repeat) void spacing(event.code === 'KeyW' ? 'x' : 'y','even');
    }
    else if (event.ctrlKey && event.altKey && !event.metaKey && !event.shiftKey && ['KeyW','KeyH'].includes(event.code)) {
      if (selection.length < 2) return;
      take(); void spacing(event.code === 'KeyW' ? 'x' : 'y','tight');
    }
    else if (plain && selection.length && ['BracketLeft','BracketRight'].includes(event.code)) {
      take(); void nudge(event.shiftKey ? 'spacing' : 'size',event.code === 'BracketLeft' ? -1 : 1,`nudge:${event.shiftKey ? 'spacing' : 'size'}:${selection.join(',')}`);
    }
    else if (modKey(event) && !event.altKey && selection.length && ['ArrowUp','ArrowDown'].includes(event.key)) {
      // 12-07: ⌘↑·⌘↓ = 고른 라벨 글씨 크기 ±0.5pt, ⇧⌘↑·⇧⌘↓ = ±2pt. 1초 안에 이어 누르면 실행 취소 한 단계.
      take(); void nudge('size',(event.key === 'ArrowUp' ? 1 : -1)*(event.shiftKey ? 2 : .5),`nudge:size-arrow:${selection.join(',')}`);
    }
    else if (selection.length && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) {
      take(); const step = event.shiftKey ? 10 : 1;
      void changeSelected(label => moveLabel(label,event.key === 'ArrowLeft' ? -step/image.naturalWidth : event.key === 'ArrowRight' ? step/image.naturalWidth : 0,
        event.key === 'ArrowUp' ? -step/image.naturalHeight : event.key === 'ArrowDown' ? step/image.naturalHeight : 0), { growPaper:true, group:`move:${selection.join(',')}` });
    } else if (modKey(event) && !event.altKey && !event.shiftKey && key === 'c' && selection.length && editable()) {
      // ⌘C: 고른 라벨을 라벨 클립보드에. 글자 라벨만이면 맥·윈도우 클립보드에도 글자로(전의 「글자 복사」와 같게).
      take();
      let labels = []; try { labels = selectedLabels(getPlan(getTarget())); } catch {}
      if (!labels.length) return;
      labelClipboard = { labels: labels.map(label => structuredClone(label)), pastes: 0 };
      const text = labels.some(label => label.mode === 'leader' || label.dimension) ? '' : labels.map(label => String(label.text ?? '').trim()).filter(Boolean).join('\n');
      if (text) { try { void win.navigator.clipboard?.writeText(text)?.catch?.(() => {}); } catch {} }
      status(`라벨 ${labels.length}개를 복사했습니다 · ${keyLabel('Ctrl')}V로 붙여 넣습니다.`,'ok');
    } else if (modKey(event) && !event.altKey && !event.shiftKey && key === 'v' && labelClipboard?.labels.length && editable()) {
      // ⌘V: 복사한 라벨을 조금씩 비켜 붙이고 붙인 것을 고른다(다른 그림이면 같은 자리 비율로).
      take();
      const clip = labelClipboard; clip.pastes += 1;
      const shift = Math.min(.03 * clip.pastes, .3);
      void change(plan => {
        if (plan.labels.length + clip.labels.length > 128) throw new Error('라벨은 128개까지 추가할 수 있습니다.');
        const copies = clip.labels.map(source => { const label = structuredClone(source); label.id = `manual-${crypto.randomUUID()}`; moveLabel(label,shift,shift); return label; });
        plan.labels.push(...copies); selection = copies.map(label => label.id);
      }).then(() => status(`라벨 ${clip.labels.length}개를 붙여 넣었습니다.`,'ok'));
    } else if (selection.length && ['Delete','Backspace'].includes(event.key)) { take(); void deleteSelected(); }
    else if (event.key === 'Escape' && panel.contains(t)) { take(); setActive(false); }
  },{capture:true});
  listen(panel,'5e:ai-workbench-geometry-change',geometry);
  listen(panel,'load',event => { if (event.target === getTarget()?.card?.querySelector('.ai-preview-stage > img')) refresh(); },{capture:true});
  const switchTarget = () => { if (active) { owner = null; setActive(true); } };
  listen(panel,'5e:ai-candidate-select',switchTarget);
  listen(panel,'5e:ai-task-change',switchTarget);
  listen(panel,'5e:ai-local-erase-tool-change',() => { if (panel.dataset.aiLocalEraseActive === 'true' && active) setActive(false); });
  // 고른 것은 한 번에 한 층만(12-02 F032): 그림 조각을 고르면 라벨 선택을 비운다 — ⌫가 마지막에 고른 조각을 지우게.
  listen(panel,'5e:ai-cut-piece-select',() => { if (selection.length) { selection = []; refresh(); } });
  listen(panel,'click',event => { if (event.target.closest?.('[data-ai-side-tab],[data-ai-comment-tool]') && active) setActive(false); });
  const observer = new win.MutationObserver(() => { if (panel.hidden && active) setActive(false); else refresh(); });
  observer.observe(panel,{attributes:true,attributeFilter:['hidden','inert','data-ai-busy']});
  return { prepare, presented, refresh, active:() => active, activeFor:item => active && getTarget() === item,
    setTool, tool:() => tool, align:axis => align(axis), alignAvailable:() => selection.length >= 2 && editable(),
    // 1.7.3 Esc 한 겹씩(js/ai-edit-escape.js): ① 만들던 지시선·길이 표시 버리기 ② 라벨 선택 풀기.
    drawing:() => active && (leaderPoints.length > 0 || Boolean(drawPreview)),
    cancelDrawing:() => { leaderPoints = []; leaderHover = null; clearPreview(); placeMagnifier.hide(); refresh(); },
    hasSelection:() => active && selection.length > 0,
    clearSelection:() => { if (!selection.length) return; selection = []; refresh(); },
    // 1.7.3 「글자 복사」(js/ai-text-copy.js): 지금 고른 라벨들(고른 순서).
    selectedLabels:() => { if (!active || !selection.length) return []; try { return selectedLabels(getPlan(getTarget())); } catch { return []; } },
    close:() => setActive(false), destroy() { destroyed = true; active = false; removeOverlay(); magnifier.destroy(); placeMagnifier.destroy(); lifetime.abort(); observer.disconnect(); section.remove(); entry.remove(); delete panel.dataset.aiLabelEditing; } };
}
