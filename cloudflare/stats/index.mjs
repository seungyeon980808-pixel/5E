import { createReviews } from '../reviews/api.mjs';
import { createStats, refusals } from './api.mjs';
import { googleAdmin } from './google.mjs';

export async function route(request, env, admin) {
  const url = new URL(request.url);
  const address = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (url.pathname === '/api/reviews' || url.pathname.startsWith('/api/reviews/')) {
    const reading = url.pathname === '/api/reviews' && request.method === 'GET';
    if (!reading) {
      if (url.pathname === '/api/reviews') return new Response(null, { status: 405 });
      const allowed = await admin(request);
      if (allowed !== 200) return Response.json({ error: refusals[allowed] }, { status: allowed, headers: { 'Cache-Control': 'no-store' } });
    }
    // 구글 로그인을 확인한 요청에만, 이 요청 동안만 쓰는 키를 붙여 후기 서버의 관리 기능에 넘긴다.
    const pass = crypto.randomUUID();
    const headers = new Headers(request.headers);
    headers.set('Authorization', reading ? '' : `Bearer ${pass}`);
    return createReviews({ db: env.REVIEWS, adminToken: pass, origins: [url.origin] })(new Request(request, { headers }), address);
  }
  return createStats({
    db: env.DB, web: env.VISITORS, desktop: env.DESKTOP, bugs: env.BUGS, reviews: env.REVIEWS, admin, limiter: env.WRITES,
  })(request, address);
}

export default {
  fetch: (request, env) => route(request, env, req => googleAdmin(req, { clientId: env.GOOGLE_CLIENT_ID, email: env.ADMIN_EMAIL })),
};
