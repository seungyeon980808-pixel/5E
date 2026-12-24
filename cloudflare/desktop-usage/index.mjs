import { kstDate } from '../visitor/api.mjs';

const origins = new Set(['https://5e.ai.kr','https://www.5e.ai.kr','https://5e-reviews.5e-desktop.workers.dev']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function identifier(request) {
  if (request.headers.get('Content-Type') !== 'application/json' ||
      !(Number(request.headers.get('Content-Length')) <= 256) || !request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(256);
  let count = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    if (count+value.length > bytes.length) {
      await reader.cancel();
      return null;
    }
    bytes.set(value,count);
    count += value.length;
  }
  try {
    const body = JSON.parse(new TextDecoder().decode(bytes.subarray(0,count)));
    return body && Object.keys(body).length === 1 && typeof body.visitorId === 'string' && uuid.test(body.visitorId)
      ? body.visitorId.toLowerCase() : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

async function fingerprint(secret, id) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC',hash:'SHA-256'},false,['sign']);
  const result = await crypto.subtle.sign('HMAC',key,encoder.encode(id));
  return Array.from(new Uint8Array(result), value=>value.toString(16).padStart(2,'0')).join('');
}

export async function handleUsage(request, env, now = Date.now()) {
  const origin = request.headers.get('Origin');
  const headers = new Headers({'Cache-Control':'no-store', Vary:'Origin'});
  const reply = (status, data = {}) => Response.json(data,{status,headers});
  if (new URL(request.url).pathname !== '/api/desktop-usage') return reply(404);
  if (origin && !origins.has(origin)) return reply(403);
  if (origin) headers.set('Access-Control-Allow-Origin',origin);
  if (!env.DB || !env.WRITES || !(env.USAGE_SECRET?.length >= 32)) return reply(503);
  const date = kstDate(now);
  try {
    if (request.method === 'GET') {
      const row = await env.DB.prepare(`SELECT (SELECT count(*) FROM installations) AS total,
        (SELECT count(*) FROM installations WHERE last_day=?) AS today`).bind(date).first();
      return reply(200,{date,timezone:'Asia/Seoul',total:row.total,today:row.today});
    }
    if (request.method !== 'POST') return reply(405);
    if (request.headers.has('Origin') || request.headers.get('X-5E-Desktop') !== '1') return reply(403);
    if (!(await env.WRITES.limit({key:request.headers.get('CF-Connecting-IP') || 'unknown'})).success) return reply(429);
    const id = await identifier(request);
    if (!id) return reply(400);
    const tag = await fingerprint(env.USAGE_SECRET,id);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO installations(fingerprint,last_day) VALUES (?,?)
        ON CONFLICT(fingerprint) DO UPDATE SET last_day=excluded.last_day WHERE last_day<excluded.last_day`).bind(tag,date),
      env.DB.prepare('INSERT OR IGNORE INTO daily_installations(day,fingerprint) VALUES (?,?)').bind(date,tag),
    ]);
    return reply(200,{date});
  } catch (error) {
    if (error instanceof Error) return reply(503);
    throw error;
  }
}
export async function pruneUsage(db, now) {
  const oldest = kstDate(now - 365 * 86400000);
  await db.batch([
    db.prepare(`INSERT OR REPLACE INTO daily_totals(day,total)
      SELECT day, COUNT(*) FROM daily_installations WHERE day<? GROUP BY day`).bind(oldest),
    db.prepare('DELETE FROM daily_installations WHERE day<?').bind(oldest),
  ]);
}
export default {
  fetch:(request, env) => handleUsage(request,env),
  scheduled(event, env, ctx) { ctx.waitUntil(pruneUsage(env.DB,event.scheduledTime)); },
};
