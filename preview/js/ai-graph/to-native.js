// 그림으로 만드는 그래프(1.8.0) ⑤ 설계값 → 5E 객체 그래프. AI 없음, DOM 없음.
// 11-29 하네스: 새 엔진의 설계값(graphPlan)을 5E 객체 그래프 설계(5e.graph-reconstruction/v1)로 옮겨
// 「정확하면서 고칠 수 있는 그래프」를 만든다(5E 그래프 편집기로 축·눈금·곡선을 고칠 수 있음).
// 객체 그래프가 못 그리는 설계(역방향 축, 로그 가로축)는 supported:false — 부르는 쪽이 그림(PNG)으로 남긴다.
// 글자는 LaTeX 꼴 그대로 넘긴다(5E graph-label이 v_0, \frac{a}{b}를 그린다).

export const AI_GRAPH_NATIVE_VERSION = 'ai-graph-native-v1';
const PLOT = { x: 170, y: 170, w: 800, h: 540 };

const text = (s) => String(s ?? '').replace(/\$/g, '').trim();
// 「이름(단위)」 → { title, unit }
function splitAxis(s) {
  const t = text(s).replace(/\\;/g, ' ').trim();
  const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(t);
  return m ? { title: m[1].trim(), unit: m[2].trim() } : { title: t, unit: '' };
}
const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

/** 지원하지 않는 설계면 이유(글), 되면 null. */
export function nativeUnsupportedReason(gp) {
  if (!gp || typeof gp !== 'object') return '설계값 없음';
  if (gp.xReverse || gp.yReverse) return '역방향 축';
  if (gp.xLog) return '로그 가로축';
  for (const k of ['xMin', 'xMax', 'yMin', 'yMax']) if (!Number.isFinite(num(gp[k]))) return `축 범위(${k}) 없음`;
  if (!(num(gp.xMax) > num(gp.xMin)) || !(num(gp.yMax) > num(gp.yMin))) return '축 범위가 뒤집힘';
  if (gp.yLog && !(num(gp.yMin) > 0)) return '로그 축 범위가 0 이하';
  const drawable = (gp.series || []).some((s) => (Array.isArray(s?.points) && s.points.length >= 2) || s?.expr);
  if (!drawable && !(gp.marks || []).length) return '그릴 곡선·점 없음';
  return null;
}

/**
 * graphPlan → { ok, plan, notes, reason }. source는 graphDescriptionSource()가 낸 것({id,hash,width,height}).
 * 고르게 실패하지 않게: 숫자가 아닌 점·식 없는 곡선은 빼고 notes에 남긴다.
 */
export function graphPlanToNativePlan(gp, source) {
  const reason = nativeUnsupportedReason(gp);
  if (reason) return { ok: false, reason, plan: null, notes: [] };
  const notes = [];
  const ticks = (list, min, max) => (Array.isArray(list) ? list : [])
    .filter((t) => Number.isFinite(num(t?.value)) && num(t.value) >= min && num(t.value) <= max)
    .map((t) => ({ value: num(t.value), label: text(t.label ?? String(t.value)) }));
  const stepOf = (tk, min, max, log) => {
    if (log) return 1;
    const v = tk.map((t) => t.value).sort((a, b) => a - b), d = v.slice(1).map((x, i) => x - v[i]).filter((x) => x > 1e-12);
    return Math.max(d.length ? Math.min(...d) : (max - min) / 4, (max - min) / 40);
  };
  const axis = (label, min, max, list, log) => {
    const { title, unit } = splitAxis(label), tk = ticks(list, min, max);
    return { scale: log ? 'log' : 'linear', title, unit, min, max, step: stepOf(tk, min, max, log), ticks: tk, orientation: 'horizontal' };
  };
  const X = axis(gp.labelX, num(gp.xMin), num(gp.xMax), gp.xTicks, false);
  const Y = axis(gp.labelY, num(gp.yMin), num(gp.yMax), gp.yTicks, !!gp.yLog);
  // 원점 0이 두 번 찍히지 않게: 가로축에 0 눈금이 있고 세로축이 0에서 시작하면 세로축 0은 뺀다.
  if (X.ticks.some((t) => t.value === 0) && Y.min === 0) Y.ticks = Y.ticks.filter((t) => t.value !== 0);
  // 12-14: 원점 이름(O 등)을 그림 엔진은 그리는데 객체 그래프로 옮기면 빠졌다 → 원점 이름으로 넘기고, 같은 자리 0 눈금은 뺀다.
  const originLabel = text(gp.originLabel);
  const originShown = originLabel && originLabel !== '0' && X.min <= 0 && X.max >= 0 && Y.min <= 0 && Y.max >= 0;
  if (originShown) { X.ticks = X.ticks.filter((t) => t.value !== 0); Y.ticks = Y.ticks.filter((t) => t.value !== 0); }
  const place = (min, max) => (min <= 0 && max >= 0 ? { mode: 'zero' } : { mode: 'fraction', value: 0 });
  const at = { axis: 'y', coordinateSpace: 'data', orientation: 'horizontal', endStyle: 'none' };
  const series = [], annotations = [];
  (gp.series || []).forEach((s, i) => {
    const id = 's' + (i + 1);
    const common = { id, label: '', axis: 'y', certainty: 'exact', coordinateSpace: 'data', lineVisible: true,
      lineStyle: s.dashed ? 'dashed' : 'solid', strokeWidth: s.thin ? 0.25 : 0.5, markerShape: 'none' };
    if (s.dashed) Object.assign(common, { dashLength: 2, dashGap: 1.5 });
    const pts = Array.isArray(s.points) ? s.points.map((p) => ({ x: num(p?.[0]), y: num(p?.[1]) })).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) : [];
    if (pts.length >= 2) series.push({ ...common, kind: 'points', points: pts, curveStyle: s.smooth ? 'smooth' : 'straight', breaks: [], endpoints: [] });
    else if (s.expr) {
      const d = Array.isArray(s.domain) && s.domain.every((v) => Number.isFinite(num(v))) ? s.domain.map(num) : [X.min, X.max];
      series.push({ ...common, kind: 'expression', expression: String(s.expr).replace(/\*\*/g, '^'), domain: { min: d[0], max: d[1] } });
    } else { notes.push(`곡선 ${i + 1}: 식·점이 없어 뺌`); return; }
    if (s.label) {
      if (Array.isArray(s.labelAt) && s.labelAt.every((v) => Number.isFinite(num(v))))
        annotations.push({ id: id + '-name', kind: 'text', text: text(s.label), x: num(s.labelAt[0]), y: num(s.labelAt[1]), ...at, seriesId: id });
      else series[series.length - 1].label = text(s.label);
    }
  });
  const off = (v, a, k) => (a.scale === 'log' ? v * Math.pow(a.max / a.min, k) : v + (a.max - a.min) * k);
  (gp.marks || []).forEach((m, i) => {
    const x = num(m?.x), y = num(m?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (m.style !== 'none') annotations.push({ id: 'mk' + i, kind: 'point', text: '', x, y, ...at, endStyle: m.style === 'open' ? 'open' : 'closed' });
    // 점 이름은 점 오른쪽 위로 비켜 둔다(점과 겹치지 않게)
    if (m.name) annotations.push({ id: 'mkn' + i, kind: 'text', text: text(m.name), x: m.style === 'none' ? x : off(x, X, 0.05), y: m.style === 'none' ? y : off(y, Y, 0.06), ...at });
  });
  const x0 = X.min <= 0 && X.max >= 0 ? 0 : X.min, y0 = Y.min <= 0 && Y.max >= 0 ? 0 : Y.min;
  const gs = { ...at, strokeWidth: 0.2, dashLength: 0.5, dashGap: 1 };
  (gp.guides || []).forEach((g, i) => {
    if (Array.isArray(g?.points) && g.points.length >= 2) {   // 선분 꼴 {points:[[x,y],[x,y]]}
      const a = g.points[0], z = g.points[g.points.length - 1];
      if ([a[0], a[1], z[0], z[1]].every((v) => Number.isFinite(num(v)))) annotations.push({ id: 'gp' + i, kind: 'guide', text: '', x: num(a[0]), y: num(a[1]), to: { x: num(z[0]), y: num(z[1]) }, ...gs });
      return;
    }
    const gx = num(g?.x), gy = num(g?.y);
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) return;
    if (gx !== x0) annotations.push({ id: 'gx' + i, kind: 'guide', text: '', x: gx, y: gy, to: { x: gx, y: y0 }, ...gs });
    if (gy !== y0) annotations.push({ id: 'gy' + i, kind: 'guide', text: '', x: gx, y: gy, to: { x: x0, y: gy }, ...gs });
  });
  (gp.lineLabels || []).forEach((l, i) => {
    if (Number.isFinite(num(l?.x)) && Number.isFinite(num(l?.y)) && l.text) annotations.push({ id: 'll' + i, kind: 'text', text: text(l.text), x: num(l.x), y: num(l.y), ...at });
  });
  const plan = {
    schema: '5e.graph-reconstruction/v1', variant: 'cartesian', coordinateMode: 'data',
    source: { ...source, plotBox: { ...PLOT } },
    axes: { x: X, y: Y }, axisPlacement: { x: place(Y.min, Y.max), y: place(X.min, X.max) },
    frame: { variant: 'quadrant', arrowX: true, arrowY: true },
    style: { fontSizePx: 26, labelWeight: 400, strokeWidth: 0.35 },
    series, annotations, review: [],
    ...(originShown ? { originLabel } : {}),
  };
  return { ok: true, plan, notes, reason: null };
}

/** 만든 뒤 축 이름 자리를 새 엔진과 같게: 세로축 이름은 한 줄로 화살표 오른쪽 위, 가로축 이름은 화살표 오른쪽. */
export function tuneNativeAxisTitles(result, plan) {
  const plane = result?.objects?.find((o) => o.type === 'coordplane');
  if (!plane || !plan?.axes) return result;
  const t = (a) => [a.title, a.unit ? `(${a.unit})` : ''].filter(Boolean).join('');
  const X = plan.axes.x, Y = plan.axes.y;
  const fx0 = X.min <= 0 && X.max >= 0 ? (0 - X.min) / (X.max - X.min) : 0;
  const fy0 = Y.scale !== 'log' && Y.min <= 0 && Y.max >= 0 ? 1 - (0 - Y.min) / (Y.max - Y.min) : 1;
  Object.assign(plane, {
    labelY: t(Y), labelYPos: { fx: fx0 + 0.03, fy: -0.11 }, labelYAnchor: 'start',
    labelX: t(X), labelXPos: { fx: 1.14, fy: fy0 }, labelXAnchor: 'start',
    ...(plan.originLabel ? { showOrigin: true, labelOrigin: plan.originLabel } : {}),
  });
  return result;
}
