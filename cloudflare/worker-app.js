/**
 * Cloudflare Worker: planer-bpd
 * Edge-проксі для SPA + прихований /api проксі до Google Apps Script + Workers KV кеш.
 */

const ORIGIN_BASE = 'https://visperin89-glitch.github.io/planer-bpd';
const CACHE_KEY = 'gas:getAll';
const KV_TTL_SECONDS = 60;
const MAX_API_BODY = 524288; // 512 KB
const GAS_TIMEOUT_MS = 25000;

const ALLOWED_GET_ACTIONS = new Set(['getAll', 'ping', 'getSheet']);
const ALLOWED_POST_ACTIONS = new Set(['create', 'update', 'delete', 'upsertAvailability', 'sendTestTelegram']);
const BLOCKED_PREFIXES = ['/backend/', '/cloudflare/', '/.git/', '/stitch_workspace/'];
const BLOCKED_EXACT = new Set(['/README.md', '/.gitignore', '/backend', '/cloudflare', '/.git', '/stitch_workspace']);

function applySecurityHeaders(headers) {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store'
  });
  applySecurityHeaders(headers);
  for (const [k, v] of Object.entries(extraHeaders)) {
    headers.set(k, v);
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

async function handleApiGet(url, env, ctx) {
  const action = url.searchParams.get('action') || 'getAll';
  if (!ALLOWED_GET_ACTIONS.has(action)) {
    return jsonResponse({ ok: false, error: 'Invalid action' }, 400);
  }
  if (!env.GAS_WEB_APP_URL) {
    return jsonResponse({ ok: false, error: 'Server misconfigured' }, 500);
  }

  const nocache = url.searchParams.get('nocache') === '1';
  if (action === 'getAll' && !nocache && env.PLANER_CACHE) {
    const cached = await env.PLANER_CACHE.get(CACHE_KEY);
    if (cached) {
      const headers = new Headers({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Cache': 'HIT'
      });
      applySecurityHeaders(headers);
      return new Response(cached, { status: 200, headers });
    }
  }

  const upstreamParams = new URLSearchParams(url.searchParams);
  upstreamParams.delete('nocache');
  if (!upstreamParams.has('action')) upstreamParams.set('action', action);

  const upstreamUrl = env.GAS_WEB_APP_URL + '?' + upstreamParams.toString();
  const resp = await fetch(upstreamUrl, {
    method: 'GET',
    redirect: 'follow',
    signal: AbortSignal.timeout(GAS_TIMEOUT_MS)
  });

  const text = await resp.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return jsonResponse({ ok: false, error: 'Upstream returned invalid JSON' }, 502);
  }

  if (action === 'getAll' && resp.ok && parsed && parsed.ok && env.PLANER_CACHE) {
    ctx.waitUntil(env.PLANER_CACHE.put(CACHE_KEY, text, { expirationTtl: KV_TTL_SECONDS }));
  }

  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Cache': 'MISS'
  });
  applySecurityHeaders(headers);
  return new Response(text, { status: resp.status, headers });
}

async function handleApiPost(request, env, ctx) {
  if (!env.GAS_WEB_APP_URL) {
    return jsonResponse({ ok: false, error: 'Server misconfigured' }, 500);
  }

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (contentLength > MAX_API_BODY) {
    return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_API_BODY) {
    return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
  }

  let parsed;
  try {
    parsed = JSON.parse(rawBody);
  } catch (e) {
    return jsonResponse({ ok: false, error: 'Invalid JSON' }, 400);
  }

  if (!parsed || typeof parsed !== 'object') {
    return jsonResponse({ ok: false, error: 'Invalid payload' }, 400);
  }

  if (parsed.message || parsed.callback_query) {
    return jsonResponse({ ok: false, error: 'Telegram webhooks are not accepted on /api' }, 403);
  }

  if (!ALLOWED_POST_ACTIONS.has(parsed.action)) {
    return jsonResponse({ ok: false, error: 'Invalid action' }, 400);
  }

  const resp = await fetch(env.GAS_WEB_APP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: rawBody,
    redirect: 'follow',
    signal: AbortSignal.timeout(GAS_TIMEOUT_MS)
  });

  if (env.PLANER_CACHE) {
    ctx.waitUntil(env.PLANER_CACHE.delete(CACHE_KEY));
  }

  const text = await resp.text();
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Cache': 'BYPASS'
  });
  applySecurityHeaders(headers);
  return new Response(text, { status: resp.status, headers });
}

function isBlockedPath(pathname) {
  if (pathname.includes('..') || pathname.includes('\\')) return true;
  const lower = pathname.toLowerCase();
  if (BLOCKED_EXACT.has(pathname) || BLOCKED_EXACT.has(lower)) return true;
  return BLOCKED_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

async function handleStaticAsset(request, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
  }

  let pathname = url.pathname;
  if (isBlockedPath(pathname)) {
    return new Response('Not Found', { status: 404 });
  }

  const targetPath = pathname === '/' ? '/index.html' : pathname;
  const isBrandbookAsset = targetPath.startsWith('/brnadbook-bpd/');
  const edgeTtl = isBrandbookAsset ? 2592000 : 120;
  const browserCacheControl = isBrandbookAsset
    ? 'public, max-age=2592000, immutable'
    : 'public, max-age=60, must-revalidate';

  const upstreamResp = await fetch(ORIGIN_BASE + targetPath, {
    method: request.method,
    cf: {
      cacheEverything: true,
      cacheTtl: edgeTtl
    }
  });

  const headers = new Headers(upstreamResp.headers);
  applySecurityHeaders(headers);
  headers.set('Cache-Control', upstreamResp.ok ? browserCacheControl : 'no-store');
  headers.set('X-Edge-Origin', 'github-pages');

  return new Response(upstreamResp.body, {
    status: upstreamResp.status,
    statusText: upstreamResp.statusText,
    headers
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/api/health') {
      const resp = jsonResponse({ ok: true, worker: 'planer-bpd', cache: 'kv' }, 200, { 'Cache-Control': 'no-store' });
      return request.method === 'HEAD' ? new Response(null, { status: resp.status, headers: resp.headers }) : resp;
    }

    if (url.pathname === '/api' || url.pathname === '/api/') {
      if (request.method === 'GET') {
        return handleApiGet(url, env, ctx);
      }
      if (request.method === 'POST') {
        return handleApiPost(request, env, ctx);
      }
      return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ ok: false, error: 'Not found' }, 404);
    }

    return handleStaticAsset(request, url);
  }
};
