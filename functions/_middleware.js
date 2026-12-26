// language: JavaScript, file: functions/_middleware.js
// Cloudflare Pages Functions root middleware — guards /api/*, handles CORS, headers

const ALLOWED_ORIGIN = '*';
const ALLOWED_METHODS = 'GET,POST,OPTIONS';
const ALLOWED_HEADERS = 'Content-Type,X-Sync-Secret,X-Request-Id';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': ALLOWED_METHODS,
  'Access-Control-Allow-Headers': ALLOWED_HEADERS,
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
    },
  });
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function isSyncRoute(pathname) {
  return pathname === '/api/sync' || pathname.startsWith('/api/sync/');
}

function decorate(response, rid, started) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  headers.set('X-Request-Id', rid);
  headers.set('X-Response-Time-Ms', String(Date.now() - started));
  return new Response(response.body, { status: response.status, headers });
}

export async function onRequest(context) {
  const { request, next, env } = context;
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const pathname = url.pathname;
  const rid = request.headers.get('X-Request-Id') || crypto.randomUUID();

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...SECURITY_HEADERS, 'Access-Control-Max-Age': '86400' },
    });
  }

  if (isSyncRoute(pathname)) {
    const secret = request.headers.get('X-Sync-Secret') || '';
    const expected = env.SYNC_SECRET || '';
    if (!expected) return decorate(json({ error: 'server_misconfigured' }, 500), rid, Date.now());
    if (!secret || !timingSafeEqual(secret, expected)) {
      return decorate(json({ error: 'unauthorized' }, 401), rid, Date.now());
    }
  }

  const started = Date.now();
  let response;
  try {
    response = await next();
  } catch (err) {
    response = json({ error: 'internal_error', detail: err?.message || String(err) }, 500);
  }
  return decorate(response, rid, started);
}

export const config = { runtime: 'edge' };