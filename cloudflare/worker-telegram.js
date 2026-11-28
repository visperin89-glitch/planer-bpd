/**
 * Cloudflare Worker: planer-bpd-tg
 * Миттєвий прийом Telegram Webhook (HTTP 200 OK) та асинхронна пересилка до Google Apps Script.
 */

const MAX_BODY_BYTES = 1048576; // 1 MB
const GAS_TIMEOUT_MS = 25000;

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

async function sha256Bytes(value) {
  const encoded = new TextEncoder().encode(String(value));
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoded));
}

async function verifySecretHeader(headerVal, expectedSecret) {
  if (!headerVal || !expectedSecret) return false;
  const [a, b] = await Promise.all([sha256Bytes(headerVal), sha256Bytes(expectedSecret)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

async function forwardToGas(gasUrl, rawBody) {
  try {
    const resp = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: rawBody,
      redirect: 'follow',
      signal: AbortSignal.timeout(GAS_TIMEOUT_MS)
    });
    console.log(JSON.stringify({ event: 'gas_forward', status: resp.status, ok: resp.ok }));
  } catch (err) {
    console.error(JSON.stringify({ event: 'gas_forward_error', message: err && err.message ? err.message : String(err) }));
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/health') {
      const resp = jsonResponse({ ok: true, worker: 'planer-bpd-tg' }, 200);
      return request.method === 'HEAD' ? new Response(null, { status: resp.status, headers: resp.headers }) : resp;
    }

    if (request.method === 'POST' && url.pathname === '/webhook') {
      const incomingToken = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
      const validToken = await verifySecretHeader(incomingToken, env.TG_WEBHOOK_SECRET);
      if (!validToken) {
        return jsonResponse({ ok: false, error: 'Unauthorized' }, 401);
      }

      const contentLength = Number(request.headers.get('content-length') || '0');
      if (contentLength > MAX_BODY_BYTES) {
        return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
      }

      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
        return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
      }

      try {
        JSON.parse(rawBody);
      } catch (e) {
        return jsonResponse({ ok: false, error: 'Invalid JSON' }, 400);
      }

      if (!env.GAS_WEB_APP_URL) {
        return jsonResponse({ ok: false, error: 'Server misconfigured' }, 500);
      }

      ctx.waitUntil(forwardToGas(env.GAS_WEB_APP_URL, rawBody));
      return jsonResponse({ ok: true }, 200);
    }

    return jsonResponse({ ok: false, error: 'Not found' }, 404);
  }
};
