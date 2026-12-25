import { createServer } from 'node:http';
import { readFileSync, chmodSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { createReviews } from '../cloudflare/reviews/api.mjs';

export function openReviews(filename) {
  const sql = new DatabaseSync(filename);
  if (filename !== ':memory:') chmodSync(filename, 0o600);
  sql.exec(readFileSync(new URL('../cloudflare/reviews/migrations/0001_reviews.sql', import.meta.url), 'utf8'));
  return {
    close: () => sql.close(),
    prepare(statement) {
      const query = sql.prepare(statement);
      function bind(...values) {
        return {
          first: async () => query.get(...values) ?? null,
          all: async () => ({ results: query.all(...values) }),
          run: async () => ({ meta: { changes: query.run(...values).changes } }),
        };
      }
      return { ...bind(), bind };
    },
  };
}

const types = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.png':'image/png', '.svg':'image/svg+xml',
  '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.gif':'image/gif', '.woff2':'font/woff2',
};
async function staticPage(path) {
  const name = path === '/page/' || path === '/page' ? '/page/index.html' : path;
  const type = types[extname(name)];
  if (!type || !(name === '/page/index.html' || name === '/fonts/pretendard/PretendardVariable.woff2' ||
      /^\/page\/talk\/js\/(?:loading\/)?[a-z0-9-]+\.js$/.test(name) ||
      /^\/page\/img\/[A-Za-z0-9_./-]+$/.test(name))) return new Response(null, { status: 404 });
  const bytes = await readFile(new URL(`..${name}`, import.meta.url));
  return new Response(bytes, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store' } });
}

export function reviewServer({ filename = ':memory:', adminToken, email }) {
  const db = openReviews(filename);
  let handle;
  const server = createServer({ requestTimeout: 10000 }, async (incoming, outgoing) => {
    try {
      const host = `127.0.0.1:${server.address().port}`;
      if (incoming.headers.host !== host || !incoming.url.startsWith('/') || incoming.url.startsWith('//')) {
        outgoing.writeHead(403).end();
        return;
      }
      const origin = 'http://' + host;
      handle ??= createReviews({ db, adminToken, email, origins: [origin] });
      const request = new Request(origin + incoming.url, {
        method: incoming.method, headers: incoming.headers,
        ...(['GET','HEAD'].includes(incoming.method) ? {} : { body: Readable.toWeb(incoming), duplex: 'half' }),
      });
      const path = new URL(request.url).pathname;
      const result = path.startsWith('/api/') ? await handle(request, incoming.socket.remoteAddress) : await staticPage(path);
      outgoing.writeHead(result.status, Object.fromEntries(result.headers));
      outgoing.end(Buffer.from(await result.arrayBuffer()));
    } catch (error) {
      if (!outgoing.headersSent) outgoing.writeHead(error.code === 'ENOENT' ? 404 : 503);
      outgoing.end();
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 57998);
  const server = reviewServer({
    filename: process.env.REVIEW_DB,
    adminToken: process.env.REVIEW_ADMIN_TOKEN || crypto.randomUUID(),
    email: process.env.PUBLIC_CONTACT_EMAIL,
  });
  server.listen(port, '127.0.0.1', () => console.log(`후기 확인: http://127.0.0.1:${port}/page/#voices`));
}
