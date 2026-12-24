const offices = {
  seoul: '서울특별시교육청', busan: '부산광역시교육청', daegu: '대구광역시교육청', incheon: '인천광역시교육청',
  daejeon: '대전광역시교육청', ulsan: '울산광역시교육청', sejong: '세종특별자치시교육청', gyeonggi: '경기도교육청',
  gangwon: '강원특별자치도교육청', chungbuk: '충청북도교육청', chungnam: '충청남도교육청', jeonbuk: '전북특별자치도교육청',
  jngj: '전남광주통합특별시교육청', gyeongbuk: '경상북도교육청', gyeongnam: '경상남도교육청', jeju: '제주특별자치도교육청',
};
const subjects = ['물리학','화학','생명과학','지구과학','국어','영어','수학','역사','지리','사회','윤리',
  '과학','기술 · 가정','정보','음악','미술','체육','한문','제2외국어','초등','유아','특수','보건 · 상담','그 밖'];
const reviewId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const endpoint = '/api/reviews';
const minute = 60_000;
const day = 24 * 60 * minute;
const encoder = new TextEncoder();
const fields = 'id, text, nick, subject, edu';

class ReviewError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readReview(request) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type') || '')) {
    throw new ReviewError(415, '후기 형식을 확인해 주세요.');
  }
  const bytes = new Uint8Array(4096);
  const tooLarge = new ReviewError(413, '내용이 너무 깁니다. 후기는 200자까지 쓸 수 있습니다.');
  if (Number(request.headers.get('Content-Length')) > bytes.length) throw tooLarge;
  const reader = request.body?.getReader();
  if (!reader) throw new ReviewError(400, '후기를 한 줄 써 주세요.');
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > bytes.length) {
      await reader.cancel();
      throw tooLarge;
    }
    bytes.set(value, size);
    size += value.length;
  }
  let input;
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
  } catch (error) {
    if (!(error instanceof SyntaxError || error instanceof TypeError)) throw error;
    throw new ReviewError(400, '후기 내용을 읽지 못했습니다.');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.entries(input).some(([k,v]) => !['id','text','nick','edu','subject'].includes(k) || typeof v !== 'string') ||
      !reviewId.test(input.id)) throw new ReviewError(400, '후기 형식을 확인해 주세요.');
  const { id, edu = '', subject = '' } = input;
  const text = input.text?.trim() || '';
  const nick = input.nick?.trim() || '';
  if (!text || text.length > 200 || nick.length > 10 || /[\p{Cc}]/u.test(nick) ||
      !text.replace(/[\p{C}\s]/gu, '') || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/u.test(text + nick)) {
    throw new ReviewError(400, '후기는 1~200자, 닉네임은 10자 이내로 써 주세요.');
  }
  if ((edu && !Object.hasOwn(offices, edu)) || (subject && !subjects.includes(subject))) {
    throw new ReviewError(400, '교육청과 과목을 목록에서 골라 주세요.');
  }
  const content = `${text} ${nick}`.normalize('NFKC').replace(/\p{Cf}/gu, '');
  if (/https?:|www\.|(?:[\w-]+\.)+(?:com|net|org|kr|io|me|co|ai|dev|xyz|app|link)\b/i.test(content)) {
    throw new ReviewError(400, '링크는 넣을 수 없습니다. 링크를 지우고 다시 올려 주세요.');
  }
  if (/\S+@\S+\.\S+|01[016789][\s.-]?\d{3,4}[\s.-]?\d{4}/.test(content)) {
    throw new ReviewError(400, '연락처는 빼고 올려 주세요.');
  }
  return { id, text, nick, edu, subject };
}

async function sign(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
}

async function authorize(request, secret) {
  const supplied = request.headers.get('Authorization');
  if (!supplied || supplied.length > 256) return false;
  const a = await sign(secret, `admin:Bearer ${secret}`);
  const b = await sign(secret, `admin:${supplied}`);
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

async function create(db, review, { tag, now }) {
  const { id, text, nick, edu, subject } = review;
  // 제한 확인과 쓰기를 한 문장으로 묶어 동시 요청도 같은 한도를 지키게 한다.
  const result = await db.prepare(`INSERT INTO reviews (id,text,nick,edu,subject,rate_tag,created_at)
    SELECT ?,?,?,?,?,?,?
    WHERE (SELECT COUNT(*) FROM reviews WHERE rate_tag=? AND created_at>?) < 5
      AND NOT EXISTS (SELECT 1 FROM reviews WHERE rate_tag=? AND created_at>? AND text=?)
    ON CONFLICT(id) DO NOTHING`)
    .bind(id, text, nick, edu, subject, tag, now, tag, now - minute, tag, now - minute, text).run();
  if (result.meta.changes === 1) return 201;
  const previous = await db.prepare(`SELECT ${fields} FROM reviews WHERE id=? AND hidden_at IS NULL`).bind(id).first();
  if (!previous) throw new ReviewError(429, '같은 내용이거나 짧은 시간에 여러 건을 올렸습니다. 1분 뒤에 다시 시도해 주세요.');
  if (Object.keys(review).some(k => previous[k] !== review[k])) {
    throw new ReviewError(409, '등록 번호가 겹쳤습니다. 다시 올려 주세요.');
  }
  return 200;
}

export async function pruneReviews(db, now) {
  await db.prepare('UPDATE reviews SET rate_tag=NULL WHERE rate_tag IS NOT NULL AND created_at<=?').bind(now - minute).run();
  await db.prepare('DELETE FROM reviews WHERE hidden_at<=?').bind(now - day).run();
}

export function createReviews({ db, adminToken, origins, email, clock = Date.now }) {
  return async function handle(request, address) {
    const origin = request.headers.get('Origin');
    const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' });
    const json = (data, status = 200) => Response.json(data, { status, headers });
    const busy = () => json({ error: '후기 서버에 연결할 수 없습니다. 잠시 뒤 다시 시도해 주세요.' }, 503);
    const path = new URL(request.url).pathname;
    const method = request.method;
    if (origin && origins.includes(origin)) headers.set('Access-Control-Allow-Origin', origin);
    else if (origin || method !== 'GET') return json({ error: '소개 페이지에서 다시 시도해 주세요.' }, 403);
    if (method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE');
      headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      return new Response(null, { status: 204, headers });
    }
    if (method === 'GET' && path === `${endpoint}/contact`) return json({ email: email || '' });
    if (!db || typeof adminToken !== 'string' || !/^[\x21-\x7e]{32,192}$/.test(adminToken)) return busy();
    try {
      const now = clock();
      if (path === endpoint && method === 'GET') {
        const { results } = await db.prepare(`SELECT ${fields} FROM reviews WHERE hidden_at IS NULL
          ORDER BY created_at DESC, id DESC LIMIT 50`).all();
        return json({ reviews: results, offices, subjects });
      }
      if (path === endpoint && method === 'POST') {
        const review = await readReview(request);
        const tag = Array.from(await sign(adminToken, `rate:${address}`), b => b.toString(16).padStart(2, '0')).join('');
        return json({ review }, await create(db, review, { tag, now }));
      }
      const [prefix, api, resource, id, action, extra] = path.split('/');
      if (prefix || api !== 'api' || resource !== 'reviews' || extra !== undefined ||
          !((method === 'POST' && id === 'admin' && action === undefined) ||
            (reviewId.test(id) && ((method === 'DELETE' && action === undefined) || (method === 'POST' && action === 'restore'))))) {
        return json({ error: '요청한 기능을 찾을 수 없습니다.' }, 404);
      }
      if (!await authorize(request, adminToken)) return json({ error: '관리자 접속 키를 확인해 주세요.' }, 401);
      if (id === 'admin') return json({ ok: true });
      const changed = method === 'DELETE'
        ? await db.prepare('UPDATE reviews SET hidden_at=? WHERE id=? AND hidden_at IS NULL').bind(now, id).run()
        : await db.prepare('UPDATE reviews SET hidden_at=NULL WHERE id=? AND hidden_at>?').bind(id, now - day).run();
      return changed.meta.changes === 1 ? json({ ok: true }) : json({ error: '이미 변경되었거나 없는 후기입니다. 목록을 새로 확인해 주세요.' }, 409);
    } catch (error) {
      if (!(error instanceof ReviewError)) return busy();
      if (error.status === 429) headers.set('Retry-After', '60');
      return json({ error: error.message }, error.status);
    }
  };
}
