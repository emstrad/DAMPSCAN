/** A real browser on the real staff routes, signed in as the owners, for the click tests. Call it once per test file, with
    lib/db.js already mocked onto the test database (mock.module has to be in the test's own file). */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }
export const skip = { skip: !chromium && 'no browser' };
const root = new URL('../../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

export async function staffPage({ width = 390, height = 844 } = {}) {
  if (!chromium) return { p: null, close: async () => {} };
  const admin = (await import('../../api/admin/[action].js')).default, { signSession, COOKIE_NAME } = await import('../../lib/session.js');
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); req.query = Object.fromEntries(u.searchParams);
    if (u.pathname.startsWith('/api/admin/')) { req.query.action = u.pathname.split('/')[3]; return admin(req, res); }
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    try { const body = await readFile(join(root, decodeURIComponent(u.pathname))); res.writeHead(200, { 'content-type': TYPES[extname(u.pathname)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch(), now = Math.floor(Date.now() / 1000);
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: 'en-GB', timezoneId: 'Europe/London' });
  await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ sub: 0, name: 'Owners', role: 'admin', person: false, jti: 'r', iat: now, exp: now + 3600 }), url: base }]);
  const p = await ctx.newPage(); p.errors = []; p.setDefaultTimeout(9000); p.on('pageerror', (e) => p.errors.push(e.message)); p.on('dialog', (d) => d.accept());
  return {
    p, base,
    go: async (path, wait) => { await p.goto('about:blank'); await p.goto(`${base}/staff/${path}`); await p.waitForSelector(wait); },
    fits: () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    shot: async (n) => { if (process.env.SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: `${process.env.SHOT}/${n}.png` }); } },
    close: async () => { await browser.close(); server.close(); }
  };
}
