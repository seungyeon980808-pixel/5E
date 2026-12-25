import { kstDate } from '../visitor/api.mjs';

export const catalog = {
  features: ['save', 'hwp', 'image', 'graph', 'pdf'],
  outcomes: ['ok', 'again', 'stop', 'fail'],
  reasons: ['timeout', 'connection', 'convert', 'folder', 'other'],
  spots: ['undo', 'redo', 'file', 'share', 'page', 'zoom', 'more', 'select', 'erase', 'text', 'line', 'shape', 'angle', 'anchor',
    'objects', 'graph', 'ai-image', 'photo', 'arrange', 'writing', 'halign', 'valign', 'objectify', 'clipboard'],
  reach: ['top', 'image', 'exam', 'exam-maker', 'hwp', 'clipboard', 'architecture', 'history', 'reviews', 'download', 'faq'],
  clicks: ['web', 'install', 'github', 'maker', 'review'],
};
// 걸린 시간은 구간 번호로만 받는다. 값은 각 구간의 위쪽 끝(초)이고 마지막 구간은 그보다 긴 모든 경우다.
export const seconds = [1, 2, 3, 5, 8, 12, 20, 30, 45, 60, 90, 120, 180, 300, 600];

const official = new Set(['https://www.5e.ai.kr', 'https://5e.ai.kr']);
export const refusals = {
  401: '구글 로그인을 다시 해 주세요.', 403: '이 구글 계정으로는 볼 수 없습니다.', 503: '로그인 설정이 아직 끝나지 않았습니다.',
};
const bodyLimit = 4096;
const smallest = 5;
const periods = new Set([7, 30, 90]);

const moveDay = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const onlyKeys = (value, keys) => isRecord(value) && Object.keys(value).every(key => keys.includes(key));
const listOf = (value, allowed) => Array.isArray(value) && value.length <= allowed.length &&
  new Set(value).size === value.length && value.every(item => allowed.includes(item));
const masked = n => (n > 0 && n < smallest ? null : n);

async function readBody(request) {
  if (request.headers.get('Content-Type') !== 'application/json' || !request.body) return null;
  if (Number(request.headers.get('Content-Length')) > bodyLimit) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(bodyLimit);
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > bodyLimit) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, size);
    size += value.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)));
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

function pageCounts(body) {
  const { reach = [], clicks = [] } = body;
  if (!onlyKeys(body, ['source', 'reach', 'clicks']) || !listOf(reach, catalog.reach) || !listOf(clicks, catalog.clicks)) return null;
  return [...reach.map(name => ['reach', name, 1]), ...clicks.map(name => ['click', name, 1])];
}

function editorCounts(body, hour) {
  const { os, version, active = false, spots = {}, results = [] } = body;
  const systems = body.source === 'web' ? ['web'] : ['win', 'mac'];
  if (!onlyKeys(body, ['source', 'os', 'version', 'active', 'spots', 'results']) || !systems.includes(os) ||
      typeof version !== 'string' || !/^\d{1,2}\.\d{1,2}\.\d{1,3}$/.test(version) || typeof active !== 'boolean' ||
      !onlyKeys(spots, catalog.spots) || !Array.isArray(results) || results.length > 50) return null;
  const counts = active ? [['hour', String(hour), 1], ['build', `${os}|${version}`, 1]] : [];
  for (const [name, n] of Object.entries(spots)) {
    if (!Number.isInteger(n) || n < 1 || n > 2000) return null;
    counts.push(['spot', name, n]);
  }
  for (const result of results) {
    if (!onlyKeys(result, ['feature', 'outcome', 'time', 'reason'])) return null;
    const { feature, outcome, time, reason } = result;
    if (!catalog.features.includes(feature) || !catalog.outcomes.includes(outcome) ||
        (time !== undefined && (!Number.isInteger(time) || time < 0 || time >= seconds.length)) ||
        (outcome === 'fail' ? !catalog.reasons.includes(reason) : reason !== undefined)) return null;
    counts.push(['result', `${feature}|${outcome}`, 1], ['version', `${version}|${outcome}`, 1]);
    if (time !== undefined && (outcome === 'ok' || outcome === 'again')) counts.push(['time', `${feature}|${time}`, 1]);
    if (outcome === 'fail') counts.push(['reason', `${feature}|${reason}`, 1]);
  }
  return counts;
}

function quantile(times, share) {
  const total = times.reduce((sum, n) => sum + n, 0);
  let seen = 0;
  for (let i = 0; i < times.length; i++) {
    seen += times[i];
    if (seen >= total * share) return seconds[i];
  }
  return seconds.at(-1);
}

function readFeatures(count) {
  return catalog.features.map(name => {
    const n = Object.fromEntries(catalog.outcomes.map(outcome => [outcome, count('result', `${name}|${outcome}`)]));
    const tries = n.ok + n.again + n.stop + n.fail;
    if (tries < smallest) return { name, tries: masked(tries) };
    const done = n.ok + n.again;
    const times = seconds.map((_, i) => count('time', `${name}|${i}`));
    const timed = times.reduce((sum, n) => sum + n, 0) >= smallest;
    return {
      name, tries, fail: masked(n.fail),
      rate: done / tries,
      share: catalog.outcomes.map(outcome => Math.round(n[outcome] / tries * 100)),
      usual: timed ? quantile(times, .5) : null,
      most: timed ? quantile(times, .9) : null,
      reasons: catalog.reasons.map(reason => [reason, count('reason', `${name}|${reason}`)]).filter(([, v]) => v)
        .sort((a, b) => b[1] - a[1]).map(([reason, v]) => [reason, masked(v)]),
    };
  });
}

const cohorts = `WITH joined AS (
    SELECT visitor_hash, MIN(day) AS d FROM daily_visitors GROUP BY visitor_hash
  ), weeks AS (
    SELECT visitor_hash, date(d, '-' || strftime('%w', d) || ' days') AS week FROM joined
  )
  SELECT w.week AS week, CAST((julianday(v.day) - julianday(w.week)) / 7 AS INTEGER) AS later, COUNT(DISTINCT v.visitor_hash) AS n
  FROM weeks w JOIN daily_visitors v ON v.visitor_hash = w.visitor_hash
  WHERE w.week >= ? GROUP BY w.week, later ORDER BY w.week`;

function readReturning(rows, today) {
  const weeks = new Map();
  for (const { week, later, n } of rows) weeks.set(week, { ...weeks.get(week), [later]: n });
  return [...weeks].map(([week, n]) => ({
    week, size: masked(n[0]),
    later: [1, 2, 3].map(k => (moveDay(week, 7 * (k + 1)) > today || n[0] < smallest ? null : (n[k] || 0) / n[0])),
  }));
}

export function createStats({ db, web, desktop, bugs, reviews, admin, limiter, clock = Date.now }) {
  async function collect(request, address) {
    const origin = request.headers.get('Origin');
    if (origin ? !official.has(origin) : request.headers.get('X-5E-Desktop') !== '1') return 403;
    if (!(await limiter.limit({ key: address })).success) return 429;
    const body = await readBody(request);
    if (!isRecord(body) || !(origin ? ['page', 'web'] : ['desktop']).includes(body.source)) return 400;
    const now = clock();
    const counts = body.source === 'page' ? pageCounts(body) : editorCounts(body, new Date(now + 32400000).getUTCHours());
    if (!counts?.length) return 400;
    const day = kstDate(now);
    await db.batch(counts.map(([metric, key, n]) => db.prepare(`INSERT INTO counts(day, metric, key, n) VALUES (?,?,?,?)
      ON CONFLICT(day, metric, key) DO UPDATE SET n = n + excluded.n`).bind(day, metric, key, n)));
    return 204;
  }

  async function summary(period) {
    const today = kstDate(clock());
    const from = moveDay(today, 1 - period);
    const before = moveDay(today, 1 - 2 * period);
    const week = moveDay(today, -28);
    const rows = async (database, sql, ...values) => (await database.prepare(sql).bind(...values).all()).results;
    const perDay = (database, table) => rows(database, `SELECT day, COUNT(*) AS n FROM ${table} WHERE day >= ? GROUP BY day`, before);
    const [webDays, appDays, firstWeb, returning, sums, hourly, recentReviews, reports] = await Promise.all([
      perDay(web, 'daily_visitors'), perDay(desktop, 'daily_installations'),
      rows(web, 'SELECT MIN(day) AS day FROM daily_visitors WHERE day > ?', ''),
      rows(web, cohorts, moveDay(week, -new Date(week).getUTCDay())),
      rows(db, 'SELECT metric, key, SUM(n) AS n FROM counts WHERE day >= ? GROUP BY metric, key', from),
      rows(db, `SELECT CAST(strftime('%w', day) AS INTEGER) AS wday, CAST(key AS INTEGER) AS hour, SUM(n) AS n
        FROM counts WHERE metric = 'hour' AND day >= ? GROUP BY wday, hour`, from),
      rows(reviews, 'SELECT COUNT(*) AS n FROM reviews WHERE hidden_at IS NULL AND created_at > ?', clock() - 7 * 86400000),
      rows(bugs, 'SELECT title, status, version, created_at FROM reports WHERE title <> ? ORDER BY created_at DESC LIMIT 50', ''),
    ]);
    const table = new Map(sums.map(({ metric, key, n }) => [`${metric}|${key}`, n]));
    const count = (metric, key) => table.get(`${metric}|${key}`) || 0;
    const group = metric => sums.filter(row => row.metric === metric).map(row => [...row.key.split('|'), row.n]);
    const byDay = list => new Map(list.map(({ day, n }) => [day, n]));
    const webMap = byDay(webDays);
    const appMap = byDay(appDays);
    const hours = Array.from({ length: 7 }, () => Array(24).fill(0));
    for (const { wday, hour, n } of hourly) hours[wday][hour] = masked(n);
    const builds = group('build');
    const versions = [...new Set(builds.filter(([os]) => os !== 'web').map(([, version]) => version))].map(version => {
      const n = Object.fromEntries(catalog.outcomes.map(outcome => [outcome, count('version', `${version}|${outcome}`)]));
      const tries = n.ok + n.again + n.stop + n.fail;
      return { version, used: builds.reduce((sum, [os, v, k]) => sum + (os !== 'web' && v === version ? k : 0), 0),
        rate: tries < smallest ? null : (n.ok + n.again) / tries };
    }).sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }));
    return {
      today, period, webSince: firstWeb[0]?.day || null,
      days: Array.from({ length: 2 * period }, (_, i) => {
        const day = moveDay(before, i);
        return { day, web: webMap.get(day) || 0, app: appMap.get(day) || 0 };
      }),
      returning: readReturning(returning, today),
      hours, features: readFeatures(count),
      spots: catalog.spots.map(name => [name, masked(count('spot', name))]),
      reach: catalog.reach.map(name => [name, masked(count('reach', name))]),
      clicks: catalog.clicks.map(name => [name, masked(count('click', name))]),
      systems: ['win', 'mac', 'web'].map(os => [os, builds.reduce((sum, [name, , n]) => sum + (name === os ? n : 0), 0)]),
      versions, newReviews: recentReviews[0].n, reports,
    };
  }

  return async function handle(request, address) {
    const url = new URL(request.url);
    const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' });
    const origin = request.headers.get('Origin');
    const reply = (status, data) => (data ? Response.json(data, { status, headers }) : new Response(null, { status, headers }));
    try {
      if (url.pathname === '/api/stats') {
        if (official.has(origin)) headers.set('Access-Control-Allow-Origin', origin);
        if (request.method === 'OPTIONS') {
          headers.set('Access-Control-Allow-Methods', 'POST');
          headers.set('Access-Control-Allow-Headers', 'Content-Type');
          return reply(official.has(origin) ? 204 : 403);
        }
        return reply(request.method === 'POST' ? await collect(request, address) : 405);
      }
      if (url.pathname !== '/api/admin/summary') return reply(404);
      if (request.method !== 'GET') return reply(405);
      const allowed = await admin(request);
      if (allowed !== 200) return reply(allowed, { error: refusals[allowed] });
      const period = Number(url.searchParams.get('days'));
      return periods.has(period) ? reply(200, await summary(period)) : reply(400, { error: '기간을 다시 골라 주세요.' });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      console.error(error.message);
      return reply(503, { error: '통계를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.' });
    }
  };
}
