// 1.7.3 시안 23 「자르기 통일」(사용자 12-01): AI 결과 그림 직접 편집의 자르기도 공통 부품(js/crop-region.js)의 손동작을 쓴다.
//   끌면 영역만 생기고, 손잡이·방향키로 고친 뒤 영역 옆 막대에서 끝낸다.
//   [✂ 자르기 ↩] = 영역 안만 남기고 나머지를 버린다(사진 앱의 자르기). 그림이 새 크기가 되고 라벨 좌표도 새 그림 기준으로 옮긴다.
//                  영역 밖 라벨은 빠진다. 자유형은 모양 밖이 흰색. 수정본(초안) 기록 한 단계라 ⌘Z 한 번으로 돌아온다.
//   [⧉ 복사 ⌘C]  = 영역 부분(보이는 라벨 포함)을 5E 클립보드에 넣는다. 그림은 그대로.
//   Esc 한 번 = 영역 버림, 한 번 더 = 자르기 도구 나가기. 자른 뒤에도 도구는 그대로 남는다.
// 11-26의 「잘라 내기 = 떼어 옮기는 조각」은 없앴다(떼어 옮기려면 복사 뒤 붙여넣기).
import { getImageStageGeometry } from './ai-image-comments.js?v=1.7.0-four-session-integration';
import { cropImageRegion, cropPixelRect, flattenPieces } from './ai-image-pieces-core.js?v=1.7.0-four-session-integration';
import { cropLabelPlan } from './ai-label-plan-crop.js?v=1.7.0-four-session-integration';
import { labelEditFrame, labelEditObjects, preserveLabelPresentation } from './ai-label-edit-model.js?v=1.7.0-four-session-integration';
import { createCropRegion, cropMagnifierOn } from './crop-region.js?v=1.7.0-four-session-integration';
import { createPointerMagnifier, rasterMagnifierSample } from './tools/pointer-magnifier.js?v=1.7.0-four-session-integration';
import { registerEscapeLayer } from './escape-layers.js?v=1.7.0-four-session-integration';

const boxOf = pts => { const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };

export function createCropPieces({ panel, getTarget, getPlan, eraser, status, artboard = () => ({ w: 210, h: 297 }), labelsShown = () => true,
  compose = async data => data, copy = async () => { throw new Error('복사할 수 없습니다.'); }, onExit = () => {}, signal }) {
  const doc = panel.ownerDocument, win = doc.defaultView;
  let active = false, working = false, view = null;
  const options = doc.createElement('section');
  options.className = 'ai-crop-options'; options.dataset.aiCropOptions = ''; options.hidden = true; options.setAttribute('aria-label','자르기 안내');
  const MOD = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '') ? '⌘' : 'Ctrl';
  options.innerHTML = `<small>끌어서 영역 · 손잡이로 고치기 · ⇧ 비율 고정 · 방향키 이동 · ${MOD}+방향키 크기 · Tab 사각형↔자유형 · ↩ 자르기(영역 안만 남김) · Esc 취소</small>`;
  panel.querySelector('.ai-manual-tools')?.append(options);
  // Esc는 창 단계의 Esc 층(js/escape-layers.js)이 먼저 받는다 — 층으로 올려 두지 않으면 AI 창 전체가 닫힌다(지우개와 같은 방법).
  // 한 번 = 영역만 버림, 영역이 없을 때 한 번 더 = 자르기 도구 나가기(공통 부품의 Esc와 같은 약속).
  const leave = () => { close(); onExit(); };
  const unregisterEscape = registerEscapeLayer(options, () => { if (view?.crop.region) view.crop.clear(); else leave(); });

  const eligible = item => item?.kind === 'generated' && !item.graphResult && !item.sceneResult && typeof item.data === 'string' && item.data.startsWith('data:image/png;base64,');
  const stageOf = item => item?.card?.querySelector('.ai-preview-stage');
  const imageOf = item => stageOf(item)?.querySelector(':scope > img');
  const setRegionFlag = on => { if ((panel.dataset.aiCropRegion === 'true') !== on) { if (on) panel.dataset.aiCropRegion = 'true'; else delete panel.dataset.aiCropRegion; } };

  function unmount() {
    if (!view) return;
    view.magnifier.destroy(); view.abort.abort(); view.host.remove(); view = null; setRegionFlag(false);
  }
  function place() {
    if (!view) return;
    const { stage, img, host, crop } = view;
    const g = getImageStageGeometry(stage, img);
    if (g) Object.assign(host.style, { left: `${g.left}px`, top: `${g.top}px`, width: `${g.width}px`, height: `${g.height}px` });
    // 그림 크기가 바뀌면(자름·되돌리기) 옛 좌표의 영역은 버린다.
    const key = `${img.naturalWidth}x${img.naturalHeight}`;
    if (view.sizeKey !== key) { view.sizeKey = key; if (crop.region) crop.clear(); }
    crop.paint();
  }
  function mount(item) {
    const stage = stageOf(item), img = imageOf(item);
    if (!stage || !img?.naturalWidth) { unmount(); return; }
    if (view?.stage !== stage || view.img !== img) {
      unmount();
      const abort = new AbortController();
      const host = doc.createElement('div'); host.className = 'ai-crop-host'; host.dataset.aiCropHost = ''; host.dataset.aiCommentDragPreview = '';
      stage.append(host);
      // 확대경: 이 화면의 확대경(js/tools/pointer-magnifier.js)을 부품 막대의 확대경 단추에 잇는다. 그리는 영역도 확대경 안에 같이 보인다.
      const magnifier = createPointerMagnifier({ surface: host, id: 'ai-crop-magnifier',
        available: () => active && cropMagnifierOn() && img.isConnected && !panel.hidden,
        sample: pointer => {
          const source = rasterMagnifierSample(img, pointer); const outline = host.querySelector('.crop-region-outline');
          if (source && outline?.getAttribute('d')) {
            const copyNode = outline.cloneNode(false); copyNode.removeAttribute('class');
            Object.assign(copyNode.style, { fill: 'none', stroke: '#4f8ef7', strokeWidth: '1.5px' }); source.overlays = [copyNode];
          }
          return source;
        } });
      const crop = createCropRegion({ host, size: () => ({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 }),
        formatSize: (w, h) => `${Math.round(w)} × ${Math.round(h)} px`,
        actions: [{ id: 'crop', label: '자르기', key: '↩', icon: 'cut', primary: true }, { id: 'copy', label: '복사', key: '⌘C', icon: 'copy' }],
        onAction: (id, region) => id === 'copy' ? copyRegion(region) : applyCrop(region),
        onExit: leave,
        onChange: region => { setRegionFlag(!!region); magnifier.refresh(); },
        magnifier: on => { if (on) magnifier.refresh(); else magnifier.hide(); },
        signal: abort.signal });
      img.addEventListener('load', () => win.requestAnimationFrame(place), { signal: abort.signal });
      view = { stage, img, host, crop, magnifier, abort, sizeKey: `${img.naturalWidth}x${img.naturalHeight}` };
    }
    place();
  }
  function render() {
    if (active && (panel.hidden || panel.dataset.aiResultMode !== 'manual' || !eligible(getTarget()))) { close(); return; }
    if (active) mount(getTarget()); else unmount();
    if (options.hidden !== !active) options.hidden = !active;
  }
  function open() {
    const item = getTarget(); if (!eligible(item)) { status('이미지 수정본을 선택하면 자를 수 있습니다.','warn'); return; }
    if (active) return;
    active = true; panel.dataset.aiCropActive = 'true'; options.setAttribute('data-escape-layer','');
    panel.dispatchEvent(new CustomEvent('5e:ai-crop-tool-change')); render();
  }
  function close() {
    if (!active) return;
    active = false; delete panel.dataset.aiCropActive; options.removeAttribute('data-escape-layer'); unmount();
    if (!options.hidden) options.hidden = true;
    panel.dispatchEvent(new CustomEvent('5e:ai-crop-tool-change'));
  }

  // 영역(그림 화소) → 자를 사각형과 자유형 꼭짓점.
  const shapeOf = region => region.shape === 'free' ? { box: boxOf(region.points), polygon: region.points } : { box: region.rect, polygon: null };
  async function sourceOf(item) {
    const draft = eraser.getDraft(item);
    return draft?.pieces?.length ? flattenPieces(draft.data, draft.pieces) : draft?.data || eraser.resolveSource(item);
  }
  // 라벨 계획을 자른 그림 기준으로. 라벨이 없으면 null(계획을 건드리지 않는다).
  function croppedPlan(item, cut, polygon) {
    const current = getPlan(item);
    if (!current?.labels?.length) return null;
    const plan = structuredClone(current), W = cut.sourceWidth, H = cut.sourceHeight;
    // 글자 크기를 정하지 않은 라벨은 지금 보이는 크기로 먼저 적어 둔다(라벨 편집기가 고치기 전에 하는 것과 같다) — 그림이 작아져도 글자가 따라 변하지 않게.
    try { const frame = labelEditFrame(W, H, artboard()); preserveLabelPresentation(plan, labelEditObjects(plan, frame), frame); } catch { }
    return cropLabelPlan(plan, { x: cut.x / W, y: cut.y / H, w: cut.w / W, h: cut.h / H }, polygon?.map(p => ({ x: p.x / W, y: p.y / H })) || null);
  }
  // ✂ 자르기: 영역 안만 남긴다. 참을 돌려주면 부품이 영역을 지운다(도구는 그대로).
  async function applyCrop(region) {
    const item = getTarget(); if (working || !eligible(item)) return false;
    working = true;
    try {
      const { box, polygon } = shapeOf(region), draft = eraser.getDraft(item);
      const cut = await cropImageRegion(await sourceOf(item), box, polygon);
      if (!polygon && cut.w === cut.sourceWidth && cut.h === cut.sourceHeight) { status('영역이 그림 전체입니다. 남길 부분만 둘러싸세요.','warn'); return false; }
      const plan = croppedPlan(item, cut, polygon), before = getPlan(item)?.labels?.length || 0, dropped = plan ? before - plan.labels.length : 0;
      const ok = await eraser.updateDraft(item, { data: cut.data, width: cut.w, height: cut.h, pieces: [], ...(plan ? { labelPlan: plan } : {}),
        operations: [...(draft?.operations || []), { mode: 'crop', shape: polygon ? 'free' : 'rect', rect: { x: cut.x, y: cut.y, w: cut.w, h: cut.h } }] },
        `${cut.w} × ${cut.h} px로 잘랐습니다${dropped > 0 ? ` · 영역 밖 라벨 ${dropped}개는 뺐습니다` : ''}. 모두 끝나면 수정 저장을 누르세요.`);
      if (!ok) status('지금은 자를 수 없습니다. 잠시 뒤 다시 시도하세요.','warn');
      return ok;
    } catch (error) { status(error.message || '자르지 못했습니다. 다시 시도하세요.','warn'); return false; }
    finally { working = false; }
  }
  // ⧉ 복사: 영역 부분을 5E 클립보드에. 그림·영역은 그대로 둔다. (Safari는 누른 그 순간에 써야 해서 그림은 약속(Promise)으로 넘긴다.)
  function copyRegion(region) {
    const item = getTarget(); if (!eligible(item) || !view) return false;
    const { box, polygon } = shapeOf(region), r = view.img.getBoundingClientRect(), W = view.img.naturalWidth, H = view.img.naturalHeight;
    const px = cropPixelRect(box, W, H);
    const sourceRect = { left: r.left + px.x / W * r.width, top: r.top + px.y / H * r.height, width: px.w / W * r.width, height: px.h / H * r.height };
    const blob = (async () => {
      const cut = await cropImageRegion(await sourceOf(item), box, polygon);
      const plan = labelsShown(item) ? croppedPlan(item, cut, polygon) : null;
      const data = plan?.labels?.length ? await compose(cut.data, plan) : cut.data;
      return (await fetch(data)).blob();
    })();
    blob.catch(() => {});
    let sent; try { sent = copy({ blob, sourceRect, name: `${item.name || 'AI 결과'} 영역` }); } catch (error) { sent = Promise.reject(error); }
    return Promise.resolve(sent).then(async () => {
      await blob; status('고른 영역을 복사했습니다 · 5E 클립보드에 넣었습니다.','ok'); return false;
    }).catch(error => { status(`영역을 복사하지 못했습니다. ${error?.message || ''}`.trim(),'warn'); return false; });
  }

  for (const name of ['5e:ai-edit-draft-change','5e:ai-workbench-geometry-change','5e:ai-candidate-select','5e:ai-local-erase-tool-change']) panel.addEventListener(name,() => win.requestAnimationFrame(render),{signal});
  const observer = new win.MutationObserver(() => render());
  observer.observe(panel,{attributes:true,attributeFilter:['data-ai-result-mode','hidden']});
  signal?.addEventListener('abort',() => { observer.disconnect(); unmount(); unregisterEscape(); options.remove(); },{once:true});
  return { open, close, active:() => active, render, region:() => view?.crop.region || null };
}
