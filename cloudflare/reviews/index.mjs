import { createReviews, pruneReviews } from './api.mjs';

const reviewOrigin = 'https://5e-reviews.5e-desktop.workers.dev';

async function usage(visitors) {
  const unavailable = reason => Response.json({ error:'집계를 확인할 수 없습니다.', reason }, { status:503 });
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 4000);
  try {
    const result = await visitors.fetch('https://5e-visitor-stats.5e-desktop.workers.dev/api/visitor-stats',
      { method:'GET', signal:timeout.signal });
    if (!result.ok) return unavailable(`stats_${result.status}`);
    const { total, today, date, timezone } = await result.json();
    return Response.json({ total, today, date, timezone }, { headers:{ 'Cache-Control':'private, max-age=60' } });
  } catch (error) {
    if (error instanceof Error) return unavailable(timeout.signal.aborted ? 'timeout' : 'connection');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/') return Response.redirect(new URL('/page/#voices',url), 302);
    if (url.pathname === '/api/reviews/usage' && request.method === 'GET') return usage(env.VISITORS);
    const handle = createReviews({
      db: env.DB, adminToken: env.REVIEW_ADMIN_TOKEN, email: env.PUBLIC_CONTACT_EMAIL,
      origins: ['https://www.5e.ai.kr', 'https://5e.ai.kr', reviewOrigin],
    });
    return handle(request, request.headers.get('CF-Connecting-IP') || 'unknown');
  },
  scheduled(event, env, ctx) {
    ctx.waitUntil(pruneReviews(env.DB, event.scheduledTime));
  },
};
