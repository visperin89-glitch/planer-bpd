/**
 * Cloudflare Worker: planer-bpd
 * Нативні Cloudflare Workers Static Assets + Cloudflare D1 API + Access SSO + Audit Log + бекап у Google Таблиці.
 */

const MAX_API_BODY = 524288; // 512 KB
const BLOCKING_STATUSES = new Set(['Відпустка', 'Лікарняний', 'Відрядження', 'Виїзний прийом', 'Правопросвітництво', 'Навчання']);

const VER_KEY_CORE = 'ver:core';
const VER_KEY_CLIENTS = 'ver:clients';
const VER_KEY_KIAS = 'ver:kias';
const MEM_CACHE_TTL_MS = 120000;
const KV_CACHE_TTL_SEC = 1800;
const KIAS_KV_CACHE_TTL_SEC = 3600;
const OVERDUE_RECALC_MEM_MS = 300000;
const OVERDUE_RECALC_KV_SEC = 600;
const STAFF_MEM_TTL_MS = 60000;

const MEM_CACHE = {
  coreData: null,
  clientsMeta: null,
  recentByStaff: new Map(),
  staffById: new Map(),
  staffByEmail: new Map(),
  kiasOpts: new Map(),
  kiasSummary: new Map(),
  kiasQuality: new Map(),
  lastOverdueCheckMs: 0
};

function memMapSet(map, key, value, maxSize = 60) {
  if (map.size >= maxSize && !map.has(key)) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

async function getSingleVersion(env, key) {
  if (!env.PLANER_CACHE) return '0';
  try {
    const v = await env.PLANER_CACHE.get(key);
    return v ? String(v) : '0';
  } catch (ignore) {
    return '0';
  }
}

async function getVersionTokens(env) {
  if (!env.PLANER_CACHE) return { verCore: '0', verClients: '0', verKias: '0' };
  const [verCore, verClients, verKias] = await Promise.all([
    getSingleVersion(env, VER_KEY_CORE),
    getSingleVersion(env, VER_KEY_CLIENTS),
    getSingleVersion(env, VER_KEY_KIAS)
  ]);
  return { verCore, verClients, verKias };
}

async function bumpVersion(env, key) {
  const nextVer = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  if (key === VER_KEY_CORE) {
    MEM_CACHE.coreData = null;
    MEM_CACHE.staffById.clear();
    MEM_CACHE.staffByEmail.clear();
  } else if (key === VER_KEY_CLIENTS) {
    MEM_CACHE.clientsMeta = null;
    MEM_CACHE.recentByStaff.clear();
  } else if (key === VER_KEY_KIAS) {
    MEM_CACHE.kiasOpts.clear();
    MEM_CACHE.kiasSummary.clear();
    MEM_CACHE.kiasQuality.clear();
  }
  if (env.PLANER_CACHE) {
    try {
      await env.PLANER_CACHE.put(key, nextVer);
    } catch (ignore) {}
  }
  return nextVer;
}

function normalizeAssignedTypeServer(val) {
  if (val === 'Адвокат') return 'Адвокат';
  if (val === 'Повернення') return 'Повернення';
  if (val === 'Відмова') return 'Відмова';
  return 'Працівник';
}

function normalizeRepresentativeTypeServer(val) {
  const s = String(val || '').trim();
  if (s === 'Законний представник') return 'Законний представник';
  if (s === 'За довіреністю') return 'За довіреністю';
  return '';
}

function normalizeIntakeChannelServer(val) {
  const s = String(val || '').trim();
  if (s === 'Прийнято у бюро' || s === 'bureau') return 'Прийнято у бюро';
  if (s === 'КЕП' || s === 'kep') return 'КЕП';
  if (s === 'Пошта' || s === 'post') return 'Пошта';
  return '';
}

function formatUaPhone(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const d = s.replace(/\D/g, '');
  if (!d || d === '38' || d === '380') return '';
  let ten = '';
  if (d.length === 15 && d.startsWith('380380')) ten = d.slice(5);
  else if (d.length === 13 && d.startsWith('3800')) ten = d.slice(3);
  else if (d.length === 12 && d.startsWith('380')) ten = d.slice(2);
  else if (d.length === 11 && d.startsWith('80')) ten = d.slice(1);
  else if (d.length === 10 && d.startsWith('0')) ten = d;
  else if (d.length === 9 && !d.startsWith('0')) ten = '0' + d;
  else return s;
  return `+38 (${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6, 8)}-${ten.slice(8, 10)}`;
}

const LEGACY_CLIENT_CATEGORY_MAP_SERVER = {
  'Малозабезпечена особа': 'п. 1 - Малозабезпечені особи',
  'Особа з інвалідністю': 'п. 1 - Особи з інвалідністю',
  'Внутрішньо переміщена особа (ВПО)': 'п. 14 – Внутрішньо переміщені особи (ВПО)',
  'Ветеран війни / УБД': "п. 17 – Ветерани війни та сім'ї загиблих",
  "Член сім'ї загиблого (померлого) Захисника/Захисниці": "п. 17 – Ветерани війни та сім'ї загиблих",
  'Дитина / законний представник дитини': 'п. 2 – Діти',
  'Постраждала особа від домашнього насильства': 'п. 22 – Постраждалі від домашнього насильства'
};

function normalizeClientCategoryServer(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  return Object.prototype.hasOwnProperty.call(LEGACY_CLIENT_CATEGORY_MAP_SERVER, s)
    ? LEGACY_CLIENT_CATEGORY_MAP_SERVER[s]
    : s;
}

function extractPhoneDigits(raw) {
  return String(raw || '').replace(/\D/g, '');
}

function extractPhoneTail9(raw) {
  const d = extractPhoneDigits(raw);
  return d.length >= 9 ? d.slice(-9) : '';
}

const UK_SORT_ALPHABET = 'абвгґдеєёжзиіїйклмнопрстуфхцчшщъыьэюя';
const UK_SORT_MAP = (() => {
  const m = Object.create(null);
  for (let i = 0; i < UK_SORT_ALPHABET.length; i++) {
    m[UK_SORT_ALPHABET[i]] = String.fromCharCode(0xE000 + i);
  }
  return m;
})();

function ukSortKey(str) {
  const s = String(str || '').trim().toLowerCase();
  if (!s) return '\uFFFF';
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    out += UK_SORT_MAP[ch] || ch;
  }
  return out;
}

function escapeLike(val) {
  return String(val || '').replace(/[\\%_]/g, '\\$&');
}

function tokenizeSearchQuery(q) {
  return String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
}

function getExtraDocTypeLabelServer(docType, assignedType) {
  if (docType === 'auth') return assignedType === 'Адвокат' ? 'Доручення' : 'Наказ про уповноваження';
  if (docType === 'replace') return 'Наказ про заміну';
  if (docType === 'poa') return 'Довіреність';
  if (docType === 'terminate') return 'Наказ про припинення';
  return String(docType || 'Документ');
}

function buildClientDerivedFields(rec) {
  const phone = formatUaPhone(rec.phone || '');
  const category = normalizeClientCategoryServer(rec.category || '');
  const fullName = String(rec.full_name || '').trim();
  const fullNameLower = fullName.toLowerCase();
  const sortName = ukSortKey(fullName);
  const phoneDigits = extractPhoneDigits(phone || rec.phone || '');
  const phoneTail9 = extractPhoneTail9(phoneDigits);
  const searchText = [
    fullName,
    phone,
    phoneDigits,
    rec.email || '',
    rec.address || '',
    rec.passport_info || '',
    rec.rnokpp || '',
    category,
    rec.notes || ''
  ].join(' ').toLowerCase();
  return {
    phone,
    category,
    full_name_lower: fullNameLower,
    sort_name: sortName,
    phone_digits: phoneDigits,
    phone_tail9: phoneTail9,
    search_text: searchText
  };
}

function extractCaseYear(rec) {
  const created = String(rec?.created_at || '').trim();
  const mCreated = created.match(/^(\d{4})/);
  if (mCreated) return mCreated[1];
  for (const field of [rec?.grant_order_date, rec?.auth_order_date]) {
    const s = String(field || '').trim();
    const mUa = s.match(/(\d{4})$/);
    if (mUa) return mUa[1];
    const mIso = s.match(/^(\d{4})-/);
    if (mIso) return mIso[1];
  }
  const updated = String(rec?.updated_at || '').trim();
  const mUpdated = updated.match(/^(\d{4})/);
  if (mUpdated) return mUpdated[1];
  return kyivNow().date.slice(0, 4);
}

function buildCaseSearchText(rec) {
  let extras = [];
  if (Array.isArray(rec?.extra_orders)) {
    extras = rec.extra_orders;
  } else if (typeof rec?.extra_orders_json === 'string' && rec.extra_orders_json.trim()) {
    try {
      const parsed = JSON.parse(rec.extra_orders_json);
      if (Array.isArray(parsed)) extras = parsed;
    } catch (ignore) {}
  }
  const assignedType = normalizeAssignedTypeServer(rec?.assigned_type);
  const extraParts = extras.map((d) => (
    d && typeof d === 'object'
      ? [getExtraDocTypeLabelServer(d.type, assignedType), d.num || '', d.date || '', d.lawyer_name || ''].join(' ')
      : ''
  )).join(' ');
  const yearVal = rec?.case_year || extractCaseYear(rec);
  return [
    rec?.kias_number || '',
    rec?.service_type || '',
    rec?.law_category || '',
    rec?.law_subcategory || '',
    rec?.case_title || '',
    assignedType,
    rec?.lawyer_name || '',
    rec?.auth_lawyer_name || '',
    rec?.notes || '',
    rec?.grant_order_num || '',
    rec?.grant_order_date || '',
    rec?.auth_order_num || '',
    rec?.auth_order_date || '',
    rec?.replace_order_num || '',
    rec?.replace_order_date || '',
    rec?.terminate_order_num || '',
    rec?.terminate_order_date || '',
    rec?.representative_type || '',
    rec?.representative_name || '',
    rec?.representative_phone || '',
    extractPhoneDigits(rec?.representative_phone || ''),
    rec?.representative_basis || '',
    normalizeIntakeChannelServer(rec?.intake_channel),
    extraParts,
    yearVal
  ].join(' ').toLowerCase();
}

function mapClientRow(r) {
  if (!r) return null;
  const out = {
    id: r.id,
    full_name: r.full_name || '',
    phone: formatUaPhone(r.phone || ''),
    email: r.email || '',
    address: r.address || '',
    passport_info: r.passport_info || '',
    rnokpp: r.rnokpp || '',
    rnokpp_status: r.rnokpp_status || '',
    birth_date: r.birth_date || '',
    category: normalizeClientCategoryServer(r.category || ''),
    bureau_id: r.bureau_id || '',
    staff_id: r.staff_id || '',
    notes: r.notes || '',
    created_by: r.created_by || '',
    created_at: r.created_at || '',
    updated_at: r.updated_at || ''
  };
  if (r.cases_count !== undefined) {
    out.cases_count = Number(r.cases_count) || 0;
  }
  if (r.represented_count !== undefined) {
    out.represented_count = Number(r.represented_count) || 0;
  }
  return out;
}

function mapClientCaseRow(r) {
  if (!r) return null;
  const out = {
    id: r.id,
    client_id: r.client_id || '',
    kias_number: r.kias_number || '',
    service_type: r.service_type || '',
    law_category: r.law_category || '',
    law_subcategory: r.law_subcategory || '',
    case_title: r.case_title || '',
    assigned_type: normalizeAssignedTypeServer(r.assigned_type),
    bureau_id: r.bureau_id || '',
    staff_id: r.staff_id || '',
    lawyer_name: r.lawyer_name || '',
    status: r.status || 'Активна',
    grant_order_num: r.grant_order_num || '',
    grant_order_date: r.grant_order_date || '',
    auth_order_num: r.auth_order_num || '',
    auth_order_date: r.auth_order_date || '',
    auth_bureau_id: r.auth_bureau_id || '',
    auth_staff_id: r.auth_staff_id || '',
    auth_lawyer_name: r.auth_lawyer_name || '',
    replace_order_num: r.replace_order_num || '',
    replace_order_date: r.replace_order_date || '',
    terminate_order_num: r.terminate_order_num || '',
    terminate_order_date: r.terminate_order_date || '',
    extra_orders_json: r.extra_orders_json || '[]',
    dossier_checklist_json: r.dossier_checklist_json || '{}',
    notes: r.notes || '',
    created_by: r.created_by || '',
    created_at: r.created_at || '',
    updated_at: r.updated_at || '',
    case_year: r.case_year || extractCaseYear(r),
    representative_client_id: r.representative_client_id || '',
    representative_type: normalizeRepresentativeTypeServer(r.representative_type),
    representative_name: r.representative_name || '',
    representative_phone: formatUaPhone(r.representative_phone || ''),
    representative_basis: r.representative_basis || '',
    intake_channel: normalizeIntakeChannelServer(r.intake_channel)
  };
  if (r.client_full_name !== undefined) out.client_full_name = r.client_full_name || '';
  if (r.client_phone !== undefined) out.client_phone = formatUaPhone(r.client_phone || '');
  if (r.client_address !== undefined) out.client_address = r.client_address || '';
  if (r.client_email !== undefined) out.client_email = r.client_email || '';
  if (r.client_bureau_id !== undefined) out.client_bureau_id = r.client_bureau_id || '';
  return out;
}

function shiftIsoDateServer(isoDate, deltaDays) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + (Number(deltaDays) || 0)));
  return dt.toISOString().slice(0, 10);
}

function applySecurityHeaders(headers) {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set(
    'Content-Security-Policy',
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.tailwindcss.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://cdn.sheetjs.com https://unpkg.com https://esm.sh; " +
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src 'self' data: https://fonts.gstatic.com; " +
    "img-src 'self' data: blob:; " +
    "connect-src 'self' https://generativelanguage.googleapis.com https://esm.sh https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://cdn.tailwindcss.com https://unpkg.com https://cdn.sheetjs.com https://script.google.com https://script.googleusercontent.com; " +
    "frame-src 'self'; " +
    "frame-ancestors 'self'; " +
    "worker-src 'self' blob:; " +
    "object-src 'none'; " +
    "base-uri 'self'; " +
    "form-action 'self'"
  );
}

const PIN_COOKIE_NAME = 'bpd_pin_session';
const PIN_SESSION_TTL_SEC = 12 * 60 * 60;
const PIN_PBKDF2_ITERS = 100000;
const PIN_FAIL_LIMIT = 5;
const PIN_FAIL_TTL_SEC = 900;

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function hexToBytes(hex) {
  const clean = String(hex || '').trim();
  if (!clean || clean.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const norm = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 ? '='.repeat(4 - (norm.length % 4)) : '';
  const bin = atob(norm + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function timingSafeEqualStr(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(String(a == null ? '' : a))),
    crypto.subtle.digest('SHA-256', enc.encode(String(b == null ? '' : b)))
  ]);
  return crypto.subtle.timingSafeEqual(new Uint8Array(ha), new Uint8Array(hb));
}

async function hashPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PIN_PBKDF2_ITERS },
    key,
    256
  );
  return `pbkdf2$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyPinStored(plainPin, storedVal) {
  const candidate = String(plainPin == null ? '' : plainPin);
  const stored = String(storedVal || '1111');
  if (stored.startsWith('pbkdf2$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { valid: false, needsUpgrade: false };
    const salt = hexToBytes(parts[1]);
    if (!salt.length) return { valid: false, needsUpgrade: false };
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(candidate), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PIN_PBKDF2_ITERS },
      key,
      256
    );
    const derivedHex = bytesToHex(new Uint8Array(bits));
    const valid = await timingSafeEqualStr(derivedHex, parts[2]);
    return { valid, needsUpgrade: false };
  }
  const valid = await timingSafeEqualStr(candidate, stored);
  return { valid, needsUpgrade: valid };
}

function getSessionSecret(env) {
  return String(env.PROXY_SECRET || env.TG_WEBHOOK_SECRET || 'bpd-planer-local-hmac-fallback');
}

async function hmacSignString(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return toBase64Url(new Uint8Array(sig));
}

async function signPinSessionCookie(request, env, staffId) {
  const payload = JSON.stringify({ sid: String(staffId), exp: Date.now() + PIN_SESSION_TTL_SEC * 1000 });
  const payloadB64 = toBase64Url(new TextEncoder().encode(payload));
  const sigB64 = await hmacSignString(getSessionSecret(env), payloadB64);
  const isHttps = String(request.url || '').startsWith('https://');
  return `${PIN_COOKIE_NAME}=${payloadB64}.${sigB64}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${PIN_SESSION_TTL_SEC}${isHttps ? '; Secure' : ''}`;
}

function buildClearPinSessionCookie(request) {
  const isHttps = String(request.url || '').startsWith('https://');
  return `${PIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps ? '; Secure' : ''}`;
}

function parseCookies(headerStr) {
  const map = {};
  if (!headerStr) return map;
  const parts = String(headerStr).split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map[k] = v;
  }
  return map;
}

async function verifyPinSessionCookie(request, env) {
  const cookies = parseCookies(request.headers.get('Cookie') || '');
  const rawToken = cookies[PIN_COOKIE_NAME];
  if (!rawToken) return '';
  const dotIdx = rawToken.indexOf('.');
  if (dotIdx <= 0) return '';
  const payloadB64 = rawToken.slice(0, dotIdx);
  const sigB64 = rawToken.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return '';
  const expectedSig = await hmacSignString(getSessionSecret(env), payloadB64);
  if (!(await timingSafeEqualStr(sigB64, expectedSig))) return '';
  try {
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64)));
    if (!decoded || !decoded.sid || !decoded.exp || Number(decoded.exp) <= Date.now()) return '';
    return String(decoded.sid);
  } catch (e) {
    return '';
  }
}

function generateTelegramCodeString() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rnd = crypto.getRandomValues(new Uint8Array(8));
  let code = '';
  for (let i = 0; i < rnd.length; i++) {
    code += alphabet[rnd[i] % alphabet.length];
  }
  return code;
}

function isActingHeadActive(st, todayIso) {
  if (!st || !st.acting_head_mode) return false;
  if (st.acting_head_mode === 'permanent') return true;
  if (st.acting_head_mode === 'term') {
    const d = todayIso || kyivNow().date;
    return Boolean(st.acting_head_from && st.acting_head_to && d >= st.acting_head_from && d <= st.acting_head_to);
  }
  return false;
}

function hasAdminPowers(st, todayIso) {
  return Boolean(st && (st.role === 'ADMIN' || isActingHeadActive(st, todayIso)));
}

function isActorAdmin(actor) {
  return Boolean(actor && actor.staff && hasAdminPowers(actor.staff, kyivNow().date));
}

function isActorHead(actor) {
  return Boolean(actor && actor.staff && actor.staff.role === 'BUREAU_HEAD');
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

function kyivNow() {
  const now = new Date();
  const dParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Kyiv',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(now);
  const map = {};
  for (const p of dParts) map[p.type] = p.value;
  const h = map.hour === '24' ? '00' : map.hour;
  const date = `${map.year}-${map.month}-${map.day}`;
  const time = `${h}:${map.minute}`;
  return {
    date,
    time,
    iso: `${date}T${h}:${map.minute}:${map.second}`,
    hour: Number(h)
  };
}

function timeToMinutes(hhmm) {
  const parts = String(hhmm || '00:00').split(':').map(Number);
  return ((parts[0] || 0) * 60) + (parts[1] || 0);
}

function minutesToTime(totalMins) {
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

function toBoolInt(val, defVal = 1) {
  if (val === undefined || val === null || val === '') return defVal;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'number') return val ? 1 : 0;
  const s = String(val).trim().toUpperCase();
  if (s === 'FALSE' || s === '0' || s === 'НІ') return 0;
  if (s === 'TRUE' || s === '1' || s === 'ТАК') return 1;
  return defVal;
}

function mapBureauRow(r) {
  return {
    id: r.id,
    name: r.name,
    short_name: r.short_name || r.name,
    address: r.address || '',
    mail_address: r.mail_address || '',
    phone: r.phone || '',
    shelter_address: r.shelter_address || '',
    is_active: Boolean(r.is_active),
    inactive_from_date: r.inactive_from_date || '',
    inactive_to_date: r.inactive_to_date || '',
    inactive_time_from: r.inactive_time_from || '',
    inactive_time_to: r.inactive_time_to || '',
    inactive_reason: r.inactive_reason || ''
  };
}

function mapStaffRow(r) {
  const mode = String(r.acting_head_mode || '');
  const dFrom = String(r.acting_head_from || '');
  const dTo = String(r.acting_head_to || '');
  return {
    id: r.id,
    full_name: r.full_name,
    position: r.position || '',
    short_position: r.short_position || r.position || '',
    bureau_id: r.bureau_id || 'DEPT',
    email: r.email || '',
    phone: r.phone || '',
    role: r.role || 'USER',
    telegram_chat_id: r.telegram_chat_id || '',
    is_active: Boolean(r.is_active),
    acting_head_mode: mode,
    acting_head_from: dFrom,
    acting_head_to: dTo,
    is_acting_head: isActingHeadActive({ acting_head_mode: mode, acting_head_from: dFrom, acting_head_to: dTo }, kyivNow().date)
  };
}

function mapAppointmentRow(r) {
  return {
    id: r.id,
    ticket_number: r.ticket_number || '',
    bureau_id: r.bureau_id,
    staff_id: r.staff_id || '',
    visit_date: r.visit_date,
    visit_time: r.visit_time,
    duration_min: Number(r.duration_min) || 30,
    client_name: r.client_name,
    client_phone: formatUaPhone(r.client_phone || ''),
    internal_note: r.internal_note || '',
    is_repeat: Boolean(r.is_repeat),
    status: r.status || 'Записаний',
    created_by: r.created_by || ''
  };
}

function mapRecurringRow(r) {
  return {
    id: r.id,
    title: r.title,
    description: r.description || '',
    frequency: r.frequency || 'monthly',
    day_trigger: r.day_trigger || '1',
    target_bureau_ids: r.target_bureau_ids || 'ALL',
    is_active: Boolean(r.is_active)
  };
}

function mapDirectoryOrgRow(r) {
  return {
    id: r.id,
    category: r.category || 'Суд',
    name: r.name || '',
    short_name: r.short_name || r.name || '',
    district: r.district || '',
    address: r.address || '',
    edrpou: r.edrpou || '',
    email: r.email || '',
    phone: r.phone || '',
    court_fee_info: r.court_fee_info || '',
    notes: r.notes || '',
    is_active: r.is_active === undefined ? true : Boolean(r.is_active),
    updated_at: r.updated_at || ''
  };
}

async function resolveAccessActor(request, env) {
  const ownerEmail = String(env.OWNER_EMAIL || 'visperin89@gmail.com').trim().toLowerCase();
  const accessEmail = (request.headers.get('Cf-Access-Authenticated-User-Email') || '').trim().toLowerCase();
  const nowMs = Date.now();

  const pinStaffId = await verifyPinSessionCookie(request, env);
  if (pinStaffId) {
    const cachedById = MEM_CACHE.staffById.get(pinStaffId);
    let st;
    if (cachedById && (nowMs - cachedById.ts < STAFF_MEM_TTL_MS)) {
      st = cachedById.row;
    } else {
      st = await env.DB.prepare('SELECT * FROM staff WHERE id = ? AND is_active = 1 LIMIT 1').bind(pinStaffId).first();
      memMapSet(MEM_CACHE.staffById, pinStaffId, { ts: nowMs, row: st || null }, 40);
    }
    if (st) {
      const mapped = mapStaffRow(st);
      const stEmail = String(mapped.email || '').trim().toLowerCase();
      const today = kyivNow().date;
      return {
        email: stEmail || accessEmail,
        staff: mapped,
        role: hasAdminPowers(mapped, today) ? 'ADMIN' : (mapped.role || 'USER'),
        isActingHead: isActingHeadActive(mapped, today),
        isOwner: (accessEmail && accessEmail === ownerEmail) || (stEmail && stEmail === ownerEmail),
        authMethod: 'pin_cookie'
      };
    }
  }

  if (accessEmail) {
    const cachedByEmail = MEM_CACHE.staffByEmail.get(accessEmail);
    let st;
    if (cachedByEmail && (nowMs - cachedByEmail.ts < STAFF_MEM_TTL_MS)) {
      st = cachedByEmail.row;
    } else {
      st = await env.DB.prepare('SELECT * FROM staff WHERE LOWER(email) = ? AND is_active = 1 LIMIT 1').bind(accessEmail).first();
      if (!st && accessEmail === ownerEmail) {
        st = await env.DB.prepare("SELECT * FROM staff WHERE id = 'S01' AND is_active = 1 LIMIT 1").first();
      }
      memMapSet(MEM_CACHE.staffByEmail, accessEmail, { ts: nowMs, row: st || null }, 40);
    }
    const mapped = st ? mapStaffRow(st) : null;
    const today = kyivNow().date;
    return {
      email: accessEmail,
      staff: mapped,
      role: mapped ? (hasAdminPowers(mapped, today) ? 'ADMIN' : (mapped.role || 'USER')) : '',
      isActingHead: mapped ? isActingHeadActive(mapped, today) : false,
      isOwner: accessEmail === ownerEmail,
      authMethod: 'cf_access'
    };
  }

  return { email: '', staff: null, role: '', isOwner: false, authMethod: 'none' };
}

async function logAudit(env, actor, action, entity, entityId, summary) {
  try {
    const now = kyivNow().iso;
    await env.DB.prepare(
      'INSERT INTO audit_log (created_at, actor_id, actor_name, actor_email, action, entity, entity_id, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
      now,
      actor?.staff?.id || '',
      actor?.staff?.full_name || actor?.email || 'Система',
      actor?.email || '',
      String(action || ''),
      String(entity || ''),
      String(entityId || ''),
      String(summary || '').slice(0, 500)
    ).run();
  } catch (e) {
    console.error(JSON.stringify({ event: 'audit_log_err', msg: e?.message || String(e) }));
  }
}

async function recalculateOverdueInD1(env, ctx) {
  const nowMs = Date.now();
  if (nowMs - MEM_CACHE.lastOverdueCheckMs < OVERDUE_RECALC_MEM_MS) return false;

  if (env.PLANER_CACHE) {
    try {
      const last = await env.PLANER_CACHE.get('recalc:overdue:last');
      if (last) {
        MEM_CACHE.lastOverdueCheckMs = nowMs;
        return false;
      }
      await env.PLANER_CACHE.put('recalc:overdue:last', '1', { expirationTtl: OVERDUE_RECALC_KV_SEC });
    } catch (ignore) {}
  }

  const { date: today, time: nowTime } = kyivNow();
  const [tRes, dRes] = await env.DB.batch([
    env.DB.prepare(
      "UPDATE tasks SET status = 'Прострочено', overdue_notified = 1 WHERE deadline <> '' AND (deadline < ? OR (deadline = ? AND deadline_time <> '' AND deadline_time < ?)) AND status NOT IN ('Виконано', 'Прострочено')"
    ).bind(today, today, nowTime),
    env.DB.prepare(
      "UPDATE directives SET status = 'Прострочено' WHERE deadline <> '' AND (deadline < ? OR (deadline = ? AND deadline_time <> '' AND deadline_time < ?)) AND status NOT IN ('Виконано', 'Прострочено')"
    ).bind(today, today, nowTime)
  ]);
  MEM_CACHE.lastOverdueCheckMs = nowMs;
  const changed = (tRes?.meta?.changes || 0) > 0 || (dRes?.meta?.changes || 0) > 0;
  if (changed) {
    await bumpVersion(env, VER_KEY_CORE);
  }
  return changed;
}

async function readClientsMetaShared(env, verClients, forceFresh = false) {
  const today = kyivNow().date;
  const nowMs = Date.now();
  const mem = MEM_CACHE.clientsMeta;
  if (!forceFresh && mem && mem.ver === verClients && mem.day === today && (nowMs - mem.ts < MEM_CACHE_TTL_MS)) {
    return mem.data;
  }

  const kvKey = `cache:cmeta:${verClients}:${today}`;
  if (!forceFresh && env.PLANER_CACHE) {
    try {
      const cached = await env.PLANER_CACHE.get(kvKey, 'json');
      if (cached && typeof cached === 'object') {
        MEM_CACHE.clientsMeta = { ver: verClients, day: today, ts: nowMs, data: cached };
        return cached;
      }
    } catch (ignore) {}
  }

  const weekAgo = shiftIsoDateServer(today, -6);
  const stmts = [
    env.DB.prepare('SELECT category, COUNT(*) AS cnt FROM clients GROUP BY category'),
    env.DB.prepare(
      "SELECT COUNT(*) AS total_cases, SUM(CASE WHEN status = 'Активна' THEN 1 ELSE 0 END) AS active_cases, SUM(CASE WHEN status = 'Активна' AND substr(COALESCE(NULLIF(created_at,''), updated_at), 1, 10) >= ? THEN 1 ELSE 0 END) AS recent_week_active FROM client_cases"
    ).bind(weekAgo),
    env.DB.prepare("SELECT bureau_id, COUNT(*) AS cnt FROM client_cases WHERE status = 'Активна' AND bureau_id <> '' GROUP BY bureau_id"),
    env.DB.prepare("SELECT DISTINCT case_year FROM client_cases WHERE case_year <> '' ORDER BY case_year DESC"),
    env.DB.prepare('SELECT law_category, COUNT(*) AS cnt FROM client_cases GROUP BY law_category'),
    env.DB.prepare('SELECT intake_channel, COUNT(*) AS cnt FROM client_cases GROUP BY intake_channel'),
    env.DB.prepare(
      'SELECT cc.*, c.full_name AS client_full_name, c.phone AS client_phone FROM client_cases cc LEFT JOIN clients c ON c.id = cc.client_id ORDER BY cc.updated_at DESC, cc.created_at DESC LIMIT 6'
    ),
    env.DB.prepare(
      "SELECT cc.*, c.full_name AS client_full_name, c.phone AS client_phone FROM client_cases cc LEFT JOIN clients c ON c.id = cc.client_id WHERE cc.status = 'Активна' AND cc.assigned_type NOT IN ('Повернення', 'Відмова') AND cc.auth_order_num = '' ORDER BY cc.updated_at DESC LIMIT 30"
    ),
    env.DB.prepare(
      "SELECT cc.*, c.full_name AS client_full_name, c.phone AS client_phone FROM client_cases cc LEFT JOIN clients c ON c.id = cc.client_id WHERE cc.status = 'Активна' AND cc.assigned_type NOT IN ('Адвокат', 'Повернення', 'Відмова') AND cc.auth_order_date <> '' ORDER BY cc.updated_at DESC LIMIT 50"
    )
  ];

  const results = await env.DB.batch(stmts);
  let idx = 0;

  let totalClients = 0;
  const categoryCounts = {};
  let emptyCategoryCount = 0;
  for (const r of (results[idx++]?.results || [])) {
    const cnt = Number(r.cnt) || 0;
    totalClients += cnt;
    const normCat = normalizeClientCategoryServer(r.category);
    if (!normCat) emptyCategoryCount += cnt;
    else categoryCounts[normCat] = (categoryCounts[normCat] || 0) + cnt;
  }

  const caseAgg = results[idx++]?.results?.[0] || {};
  const totalCases = Number(caseAgg.total_cases || 0);
  const activeCasesTotal = Number(caseAgg.active_cases || 0);
  const recentWeekActiveCases = Number(caseAgg.recent_week_active || 0);

  const activeCasesByBureau = {};
  for (const r of (results[idx++]?.results || [])) {
    if (r.bureau_id) activeCasesByBureau[r.bureau_id] = Number(r.cnt) || 0;
  }

  const availableYears = (results[idx++]?.results || [])
    .map((r) => String(r.case_year || '').trim())
    .filter(Boolean);

  const caseLawCategoryCounts = {};
  let emptyCaseLawCategoryCount = 0;
  for (const r of (results[idx++]?.results || [])) {
    const cnt = Number(r.cnt) || 0;
    const lc = String(r.law_category || '').trim();
    if (!lc) emptyCaseLawCategoryCount += cnt;
    else caseLawCategoryCounts[lc] = (caseLawCategoryCounts[lc] || 0) + cnt;
  }

  const caseIntakeChannelCounts = {};
  let emptyCaseIntakeChannelCount = 0;
  for (const r of (results[idx++]?.results || [])) {
    const cnt = Number(r.cnt) || 0;
    const ic = normalizeIntakeChannelServer(r.intake_channel);
    if (!ic) emptyCaseIntakeChannelCount += cnt;
    else caseIntakeChannelCounts[ic] = (caseIntakeChannelCounts[ic] || 0) + cnt;
  }

  const anyRecentCases = (results[idx++]?.results || []).map(mapClientCaseRow);

  const missRes = results[idx++]?.results || [];
  const dosRes = results[idx++]?.results || [];
  const alertCases = [];
  const seenAlerts = new Set();
  for (const r of [...missRes, ...dosRes]) {
    if (!r || !r.id || seenAlerts.has(r.id)) continue;
    seenAlerts.add(r.id);
    alertCases.push(mapClientCaseRow(r));
  }

  const shared = {
    totalClients,
    totalCases,
    activeCasesTotal,
    recentWeekActiveCases,
    activeCasesByBureau,
    categoryCounts,
    emptyCategoryCount,
    caseLawCategoryCounts,
    emptyCaseLawCategoryCount,
    caseIntakeChannelCounts,
    emptyCaseIntakeChannelCount,
    availableYears,
    anyRecentCases,
    alertCases
  };

  MEM_CACHE.clientsMeta = { ver: verClients, day: today, ts: nowMs, data: shared };
  if (env.PLANER_CACHE) {
    try {
      await env.PLANER_CACHE.put(kvKey, JSON.stringify(shared), { expirationTtl: KV_CACHE_TTL_SEC });
    } catch (ignore) {}
  }
  return shared;
}

async function readClientsMeta(env, actor, opts = {}) {
  const me = actor && actor.staff ? actor.staff : null;
  const isAdm = isActorAdmin(actor);
  const verClients = opts.verClients || await getSingleVersion(env, VER_KEY_CLIENTS);
  const forceFresh = Boolean(opts.forceFresh);
  const shared = await readClientsMetaShared(env, verClients, forceFresh);

  const recentCases = [];
  if (me) {
    const staffKey = `${verClients}:${me.id}`;
    const cachedRec = MEM_CACHE.recentByStaff.get(staffKey);
    const nowMs = Date.now();
    let myCases;
    if (!forceFresh && cachedRec && (nowMs - cachedRec.ts < MEM_CACHE_TTL_MS)) {
      myCases = cachedRec.data;
    } else {
      const [s1, s2] = await env.DB.batch([
        env.DB.prepare(
          'SELECT cc.*, c.full_name AS client_full_name, c.phone AS client_phone FROM client_cases cc LEFT JOIN clients c ON c.id = cc.client_id WHERE cc.staff_id = ? ORDER BY cc.created_at DESC LIMIT 6'
        ).bind(me.id),
        env.DB.prepare(
          'SELECT cc.*, c.full_name AS client_full_name, c.phone AS client_phone FROM client_cases cc LEFT JOIN clients c ON c.id = cc.client_id WHERE cc.auth_staff_id = ? ORDER BY cc.created_at DESC LIMIT 6'
        ).bind(me.id)
      ]);
      myCases = [...(s1?.results || []), ...(s2?.results || [])].map(mapClientCaseRow);
      memMapSet(MEM_CACHE.recentByStaff, staffKey, { ts: nowMs, data: myCases }, 60);
    }

    const seen = new Set();
    for (const r of [...myCases, ...(shared.anyRecentCases || [])]) {
      if (!r || !r.id || seen.has(r.id)) continue;
      seen.add(r.id);
      recentCases.push(r);
    }
    recentCases.sort((a, b) => {
      const mineA = (a.staff_id === me.id || a.auth_staff_id === me.id) ? 0 : (a.bureau_id === me.bureau_id ? 1 : 2);
      const mineB = (b.staff_id === me.id || b.auth_staff_id === me.id) ? 0 : (b.bureau_id === me.bureau_id ? 1 : 2);
      if (mineA !== mineB) return mineA - mineB;
      return String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''));
    });
    if (recentCases.length > 8) recentCases.length = 8;
  }

  return {
    totalClients: shared.totalClients,
    totalCases: shared.totalCases,
    activeCasesTotal: shared.activeCasesTotal,
    recentWeekActiveCases: shared.recentWeekActiveCases,
    activeCasesByBureau: shared.activeCasesByBureau,
    categoryCounts: shared.categoryCounts,
    emptyCategoryCount: shared.emptyCategoryCount,
    caseLawCategoryCounts: shared.caseLawCategoryCounts,
    emptyCaseLawCategoryCount: shared.emptyCaseLawCategoryCount,
    caseIntakeChannelCounts: shared.caseIntakeChannelCounts,
    emptyCaseIntakeChannelCount: shared.emptyCaseIntakeChannelCount,
    availableYears: shared.availableYears,
    recentCases,
    alertCases: isAdm ? (shared.alertCases || []) : []
  };
}

async function readCoreData(env, verCore, forceFresh = false) {
  const nowMs = Date.now();
  const mem = MEM_CACHE.coreData;
  if (!forceFresh && mem && mem.ver === verCore && (nowMs - mem.ts < MEM_CACHE_TTL_MS)) {
    return mem.data;
  }

  const kvKey = `cache:core:${verCore}`;
  if (!forceFresh && env.PLANER_CACHE) {
    try {
      const cached = await env.PLANER_CACHE.get(kvKey, 'json');
      if (cached && typeof cached === 'object' && Array.isArray(cached.Staff)) {
        MEM_CACHE.coreData = { ver: verCore, ts: nowMs, data: cached };
        return cached;
      }
    } catch (ignore) {}
  }

  const [bRes, sRes, tRes, dRes, aRes, avRes, logRes] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM bureaus ORDER BY rowid'),
    env.DB.prepare('SELECT id, full_name, position, short_position, bureau_id, email, phone, role, telegram_chat_id, is_active, acting_head_mode, acting_head_from, acting_head_to FROM staff ORDER BY id'),
    env.DB.prepare('SELECT * FROM tasks ORDER BY created_at DESC'),
    env.DB.prepare('SELECT * FROM directives ORDER BY created_at DESC'),
    env.DB.prepare('SELECT * FROM appointments ORDER BY visit_date, visit_time'),
    env.DB.prepare('SELECT * FROM availability ORDER BY date, staff_id'),
    env.DB.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 120')
  ]);

  let directoryOrgs = [];
  try {
    const dirRes = await env.DB.prepare('SELECT * FROM directory_orgs ORDER BY category, name').all();
    directoryOrgs = (dirRes.results || []).map(mapDirectoryOrgRow);
  } catch (ignore) {
    directoryOrgs = [];
  }

  const core = {
    Bureaus: (bRes.results || []).map(mapBureauRow),
    Staff: (sRes.results || []).map(mapStaffRow),
    Tasks: tRes.results || [],
    Directives: dRes.results || [],
    Appointments: (aRes.results || []).map(mapAppointmentRow),
    Availability: avRes.results || [],
    RecurringTemplates: [],
    AuditLog: logRes.results || [],
    DirectoryOrgs: directoryOrgs
  };

  MEM_CACHE.coreData = { ver: verCore, ts: nowMs, data: core };
  if (env.PLANER_CACHE) {
    try {
      await env.PLANER_CACHE.put(kvKey, JSON.stringify(core), { expirationTtl: KV_CACHE_TTL_SEC });
    } catch (ignore) {}
  }
  return core;
}

async function readAllData(env, actor = null, opts = {}) {
  const forceFresh = Boolean(opts.forceFresh);
  const verCore = opts.verCore || await getSingleVersion(env, VER_KEY_CORE);
  const verClients = opts.verClients || await getSingleVersion(env, VER_KEY_CLIENTS);
  const [core, clientsMeta] = await Promise.all([
    readCoreData(env, verCore, forceFresh),
    readClientsMeta(env, actor, { verClients, forceFresh })
  ]);

  return {
    Bureaus: core.Bureaus,
    Staff: core.Staff,
    Tasks: core.Tasks,
    Directives: core.Directives,
    Appointments: core.Appointments,
    Availability: core.Availability,
    RecurringTemplates: core.RecurringTemplates,
    AuditLog: core.AuditLog,
    Clients: [],
    ClientCases: [],
    ClientsMode: 'server',
    ClientsMeta: clientsMeta,
    DirectoryOrgs: core.DirectoryOrgs
  };
}

async function readFullDataForBackup(env) {
  const base = await readAllData(env, null, { forceFresh: true });
  const [clRes, ccRes] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM clients ORDER BY updated_at DESC, full_name ASC'),
    env.DB.prepare('SELECT * FROM client_cases ORDER BY updated_at DESC, created_at DESC')
  ]);
  base.Clients = (clRes.results || []).map(mapClientRow);
  base.ClientCases = (ccRes.results || []).map(mapClientCaseRow);
  return base;
}

function isStaffBlockedRange(avRows, staffId, dateIso, startMin, endMin, includeAllNonOffice) {
  for (const av of avRows) {
    if (av.staff_id === staffId && av.date === dateIso) {
      if (!av.status || av.status === 'На робочому місці') continue;
      if (!includeAllNonOffice && !BLOCKING_STATUSES.has(av.status)) continue;
      if (av.time_from && av.time_to) {
        if (!rangesOverlap(startMin, endMin, timeToMinutes(av.time_from), timeToMinutes(av.time_to))) {
          continue;
        }
      }
      return { blocked: true, status: av.status };
    }
  }
  return { blocked: false, status: '' };
}

async function validateAppointmentInD1(env, record) {
  const stStr = String(record.status || 'Записаний');
  if (!record.visit_date || !record.visit_time) {
    return { ok: false, error: 'Вкажіть дату та час прийому' };
  }
  if (stStr === 'Перенесено' || stStr === "Клієнт не з'явився") {
    return { ok: true, skipRaceCheck: true, freeCount: 0, bureauStaffCount: 0 };
  }

  const dur = Number(record.duration_min) || 30;
  if (dur < 15 || dur > 240) {
    return { ok: false, error: 'Некоректна тривалість прийому (від 15 до 240 хв)' };
  }
  const startMin = timeToMinutes(record.visit_time);
  const endMin = startMin + dur;
  if (startMin < 9 * 60 || endMin > 18 * 60) {
    return { ok: false, error: 'Час прийому має бути в межах робочого часу (09:00 – 18:00)' };
  }

  const [bRow, staffRes, avRes, apptsRes] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM bureaus WHERE id = ?').bind(record.bureau_id),
    env.DB.prepare('SELECT id, bureau_id, is_active FROM staff WHERE bureau_id = ? AND is_active = 1').bind(record.bureau_id),
    env.DB.prepare('SELECT * FROM availability WHERE date = ?').bind(record.visit_date),
    env.DB.prepare("SELECT * FROM appointments WHERE visit_date = ? AND status NOT IN ('Перенесено', ?)").bind(record.visit_date, "Клієнт не з'явився")
  ]);

  const bureau = (bRow.results || [])[0];
  if (bureau) {
    if (!bureau.is_active) {
      return { ok: false, error: bureau.inactive_reason || 'Підрозділ неактивний' };
    }
    if (bureau.inactive_from_date && record.visit_date >= bureau.inactive_from_date && record.visit_date <= (bureau.inactive_to_date || bureau.inactive_from_date)) {
      if (bureau.inactive_time_from && bureau.inactive_time_to) {
        if (rangesOverlap(startMin, endMin, timeToMinutes(bureau.inactive_time_from), timeToMinutes(bureau.inactive_time_to))) {
          return { ok: false, error: 'Підрозділ тимчасово неактивний у вибраний час' };
        }
      } else {
        return { ok: false, error: 'Підрозділ тимчасово неактивний у вибрану дату' };
      }
    }
  }

  const bureauStaff = staffRes.results || [];
  const avRows = avRes.results || [];
  const appts = apptsRes.results || [];

  if (bureauStaff.length === 1) {
    const soleBlock = isStaffBlockedRange(avRows, bureauStaff[0].id, record.visit_date, startMin, endMin, true);
    if (soleBlock.blocked) {
      return { ok: false, error: `Підрозділ автоматично неактивний: єдиний юрист у статусі «${soleBlock.status}»` };
    }
  }

  if (record.staff_id) {
    const stBlock = isStaffBlockedRange(avRows, record.staff_id, record.visit_date, startMin, endMin, true);
    if (stBlock.blocked) {
      return { ok: false, error: `Запис заблоковано: фахівець у статусі «${stBlock.status}»` };
    }

    for (const a of appts) {
      if (a.id !== record.id && a.staff_id === record.staff_id) {
        const aStart = timeToMinutes(a.visit_time);
        const aEnd = aStart + (Number(a.duration_min) || 30);
        if (rangesOverlap(aStart, aEnd, startMin, endMin)) {
          return { ok: false, error: 'Подвійне бронювання слота заборонено для цього фахівця' };
        }
      }
    }
    return { ok: true, freeCount: 1, bureauStaffCount: bureauStaff.length };
  }

  if (bureauStaff.length > 0) {
    const freeCount = bureauStaff.filter((s) => !isStaffBlockedRange(avRows, s.id, record.visit_date, startMin, endMin, bureauStaff.length === 1).blocked).length;
    const overlapCount = appts.filter((a) => {
      if (a.id === record.id || a.bureau_id !== record.bureau_id) return false;
      const aStart = timeToMinutes(a.visit_time);
      const aEnd = aStart + (Number(a.duration_min) || 30);
      return rangesOverlap(aStart, aEnd, startMin, endMin);
    }).length;
    if (freeCount === 0 || overlapCount >= freeCount) {
      return { ok: false, error: 'Усі доступні фахівці підрозділу зайняті у вибраний проміжок часу' };
    }
    return { ok: true, freeCount, bureauStaffCount: bureauStaff.length };
  }

  return { ok: true, freeCount: 1, bureauStaffCount: 0 };
}

function escTg(str) {
  return String(str == null ? '' : str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function sendTelegram(env, chatId, text, replyMarkup = null) {
  if (!env.TELEGRAM_BOT_TOKEN || !chatId || !text) return false;
  const payload = {
    chat_id: String(chatId),
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  try {
    const resp = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return resp.ok;
  } catch (e) {
    return false;
  }
}

async function notifyTelegramTaskOverdue(env, task) {
  if (!task || !task.assignee_id) return;
  const st = await env.DB.prepare('SELECT telegram_chat_id FROM staff WHERE id = ?').bind(task.assignee_id).first();
  if (!st || !st.telegram_chat_id) return;

  const deadlineStr = task.deadline
    ? `${escTg(task.deadline)}${task.deadline_time ? ' до ' + escTg(task.deadline_time) : ''}`
    : 'без строку';

  const msg =
    `<b>🔴 [ЗАВДАННЯ ПРОСТРОЧЕНО]</b>\n` +
    `<b>Назва:</b> ${escTg(task.title)}\n` +
    `<b>Пріоритет:</b> ${escTg(task.priority || 'Звичайний')}\n` +
    `<b>Контрольний строк:</b> ${deadlineStr}\n` +
    (task.description ? `<b>Опис:</b> ${escTg(task.description)}\n` : '') +
    `\n<i>Терміново оновіть статус або подайте звіт у планері.</i>`;

  await sendTelegram(env, st.telegram_chat_id, msg, {
    inline_keyboard: [[
      { text: '✅ Виконано', callback_data: `tsk:done:${task.id}` },
      { text: '🔄 В роботі', callback_data: `tsk:work:${task.id}` }
    ]]
  });
}

async function notifyTelegramOnCreate(env, sheet, record) {
  if (!record.assignee_id) return;
  const st = await env.DB.prepare('SELECT telegram_chat_id FROM staff WHERE id = ?').bind(record.assignee_id).first();
  if (!st || !st.telegram_chat_id) return;

  const deadlineStr = record.deadline
    ? `${escTg(record.deadline)}${record.deadline_time ? ' до ' + escTg(record.deadline_time) : ''}`
    : 'без строку';

  if (sheet === 'Tasks') {
    const header = record.priority === 'Терміновий' ? '[ТЕРМІНОВЕ ЗАВДАННЯ]' : '[НОВЕ ЗАВДАННЯ]';
    const msg =
      `<b>${header}</b>\n` +
      `<b>Назва:</b> ${escTg(record.title)}\n` +
      `<b>Пріоритет:</b> ${escTg(record.priority || 'Звичайний')}\n` +
      `<b>Контрольний строк:</b> ${deadlineStr}\n` +
      (record.description ? `<b>Опис:</b> ${escTg(record.description)}` : '');
    await sendTelegram(env, st.telegram_chat_id, msg, {
      inline_keyboard: [[
        { text: '✅ Прийняти', callback_data: `tsk:work:${record.id}` }
      ]]
    });
  }

  if (sheet === 'Directives') {
    const msg =
      `<b>[НОВЕ ДОРУЧЕННЯ КЕРІВНИЦТВА]</b>\n` +
      `<b>Ініціатор:</b> ${escTg(record.initiator)}\n` +
      (record.askod_ref ? `<b>АСКОД:</b> ${escTg(record.askod_ref)}\n` : '') +
      `<b>Зміст:</b> ${escTg(record.summary)}\n` +
      `<b>Фінальний строк:</b> ${deadlineStr}`;
    await sendTelegram(env, st.telegram_chat_id, msg, {
      inline_keyboard: [[
        { text: '✅ Прийняти', callback_data: `dir:work:${record.id}` }
      ]]
    });
  }
}

async function pushBackupToSheets(env) {
  if (!env.GAS_WEB_APP_URL) throw new Error('GAS_WEB_APP_URL не налаштовано');
  const [data, n10Res] = await Promise.all([
    readFullDataForBackup(env),
    env.DB.prepare("SELECT id, staff_id, bureau_id, client_pib, kias_number, updated_at, deleted_at, payload_json FROM nakaz10_cases WHERE deleted_at = '' ORDER BY updated_at DESC").all()
  ]);
  data.Nakaz10Cases = (n10Res && n10Res.results) || [];
  const resp = await fetch(env.GAS_WEB_APP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'syncFullBackup',
      proxy_secret: env.PROXY_SECRET || '',
      data
    }),
    redirect: 'follow',
    signal: AbortSignal.timeout(25000)
  });
  const text = await resp.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new Error('Google Apps Script повернув некоректну відповідь при бекапі');
  }
  if (!parsed || !parsed.ok) {
    throw new Error((parsed && parsed.error) || 'Помилка бекапу у Google Таблиці');
  }
  return parsed;
}

function filterDataByActor(data, actor) {
  const me = actor && actor.staff ? actor.staff : null;
  if (!me) return null;
  const role = me.role || 'USER';
  const isAdm = hasAdminPowers(me, kyivNow().date);
  const isHead = role === 'BUREAU_HEAD';

  const staffFiltered = (data.Staff || []).map((s) => {
    if (isAdm || s.id === me.id) return s;
    return Object.assign({}, s, { telegram_chat_id: '' });
  });

  if (isAdm) {
    return Object.assign({}, data, { Staff: staffFiltered });
  }

  const tasksFiltered = (data.Tasks || []).filter((t) => {
    if (isHead && t.bureau_id === me.bureau_id) return true;
    return t.assignee_id === me.id || t.author_id === me.id;
  });

  const directivesFiltered = (data.Directives || []).filter((d) => {
    if (isHead && d.bureau_id === me.bureau_id) return true;
    return d.assignee_id === me.id;
  });

  const auditFiltered = isHead
    ? (data.AuditLog || []).filter((a) => a.actor_id === me.id)
    : [];

  return {
    Bureaus: data.Bureaus || [],
    Staff: staffFiltered,
    Tasks: tasksFiltered,
    Directives: directivesFiltered,
    Appointments: data.Appointments || [],
    Availability: data.Availability || [],
    RecurringTemplates: data.RecurringTemplates || [],
    AuditLog: auditFiltered,
    Clients: data.Clients || [],
    ClientCases: data.ClientCases || [],
    ClientsMode: data.ClientsMode || 'server',
    ClientsMeta: data.ClientsMeta || null,
    DirectoryOrgs: data.DirectoryOrgs || []
  };
}

async function handleApiGet(request, url, env, ctx) {
  const action = url.searchParams.get('action') || 'getAll';
  if (action === 'ping') {
    return jsonResponse({ ok: true, service: 'planer-bpd', storage: 'd1', timestamp: new Date().toISOString() });
  }

  if (action === 'loginDirectory') {
    const today = kyivNow().date;
    const [bRes, sRes] = await env.DB.batch([
      env.DB.prepare('SELECT id, name, short_name, is_active FROM bureaus ORDER BY rowid'),
      env.DB.prepare('SELECT id, full_name, position, short_position, bureau_id, role, is_active, acting_head_mode, acting_head_from, acting_head_to FROM staff WHERE is_active = 1 ORDER BY id')
    ]);
    return jsonResponse({
      ok: true,
      storage: 'd1',
      data: {
        Bureaus: (bRes.results || []).map((b) => ({
          id: b.id,
          name: b.name,
          short_name: b.short_name || b.name,
          is_active: Boolean(b.is_active)
        })),
        Staff: (sRes.results || []).map((s) => ({
          id: s.id,
          full_name: s.full_name,
          position: s.position || '',
          short_position: s.short_position || s.position || '',
          bureau_id: s.bureau_id || 'DEPT',
          role: s.role || 'USER',
          is_active: Boolean(s.is_active),
          acting_head_mode: s.acting_head_mode || '',
          acting_head_from: s.acting_head_from || '',
          acting_head_to: s.acting_head_to || '',
          is_acting_head: isActingHeadActive(s, today)
        }))
      }
    });
  }

  if (action !== 'getAll' && action !== 'getSheet') {
    return jsonResponse({ ok: false, error: 'Invalid action' }, 400);
  }

  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }

  await recalculateOverdueInD1(env, ctx);
  const { verCore, verClients } = await getVersionTokens(env);
  const today = kyivNow().date;
  const dataVersion = `${verCore}:${verClients}:${today}:${actor.staff.id}:${actor.role || 'USER'}:${actor.isActingHead ? 1 : 0}`;
  const since = (url.searchParams.get('since') || '').trim();
  const nocache = url.searchParams.get('nocache') === '1';

  if (action === 'getAll' && !nocache && since && since === dataVersion) {
    return jsonResponse({
      ok: true,
      notModified: true,
      storage: 'd1',
      dataVersion,
      syncedAt: new Date().toISOString()
    });
  }

  const rawData = await readAllData(env, actor, { verCore, verClients, forceFresh: nocache });
  const data = filterDataByActor(rawData, actor);

  if (action === 'getSheet') {
    const sheet = url.searchParams.get('sheet');
    if (sheet === 'Clients') {
      const cRes = await env.DB.prepare('SELECT * FROM clients ORDER BY sort_name ASC, id ASC LIMIT 500').all();
      return jsonResponse({ ok: true, sheet, rows: (cRes.results || []).map(mapClientRow), storage: 'd1' });
    }
    if (sheet === 'ClientCases') {
      const ccRes = await env.DB.prepare('SELECT * FROM client_cases ORDER BY created_at DESC, updated_at DESC, id DESC LIMIT 500').all();
      return jsonResponse({ ok: true, sheet, rows: (ccRes.results || []).map(mapClientCaseRow), storage: 'd1' });
    }
    if (!sheet || !data[sheet]) return jsonResponse({ ok: false, error: 'Невідомий аркуш БД' }, 400);
    return jsonResponse({ ok: true, sheet, rows: data[sheet], storage: 'd1' });
  }

  return jsonResponse({
    ok: true,
    storage: 'd1',
    dataVersion,
    auth: {
      email: actor.email || '',
      staffId: actor.staff ? actor.staff.id : '',
      role: actor.role || 'USER',
      isActingHead: Boolean(actor.isActingHead),
      isOwner: Boolean(actor.isOwner),
      authMethod: actor.authMethod || 'none'
    },
    data,
    syncedAt: new Date().toISOString()
  });
}

function genServerId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

async function handleApiPost(request, env, ctx) {
  const contentLength = Number(request.headers.get('content-length') || '0');
  if (contentLength > MAX_API_BODY) return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_API_BODY) {
    return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch (e) {
    return jsonResponse({ ok: false, error: 'Invalid JSON' }, 400);
  }
  if (!body || typeof body !== 'object') return jsonResponse({ ok: false, error: 'Invalid payload' }, 400);
  if (body.message || body.callback_query) {
    return jsonResponse({ ok: false, error: 'Telegram webhooks are not accepted on /api' }, 403);
  }

  const actor = await resolveAccessActor(request, env);
  const action = body.action;
  const sheet = body.sheet;
  const record = body.record || {};
  const now = kyivNow();

  if (action === 'logout') {
    if (actor && actor.staff) {
      await logAudit(env, actor, 'logout', 'Auth', actor.staff.id, `Вихід з профілю: ${actor.staff.full_name}`);
    }
    return jsonResponse({ ok: true }, 200, { 'Set-Cookie': buildClearPinSessionCookie(request) });
  }

  if (action === 'verifyPin') {
    const staffId = String(body.staffId || '').trim();
    if (!staffId) return jsonResponse({ ok: false, valid: false, error: 'Не вказано працівника' }, 400);

    const failKey = `pin_fail:${staffId}`;
    if (env.PLANER_CACHE) {
      const fails = Number((await env.PLANER_CACHE.get(failKey)) || '0');
      if (fails >= PIN_FAIL_LIMIT) {
        return jsonResponse({
          ok: false,
          valid: false,
          locked: true,
          error: 'Забагато невдалих спроб входу. Повторіть через 15 хвилин.'
        }, 429);
      }
    }

    const st = await env.DB.prepare('SELECT * FROM staff WHERE id = ? AND is_active = 1 LIMIT 1').bind(staffId).first();
    if (!st) return jsonResponse({ ok: false, valid: false, error: 'Працівника не знайдено або деактивовано' }, 404);

    const check = await verifyPinStored(body.pin, st.pin_code);
    if (!check.valid) {
      if (env.PLANER_CACHE) {
        const prev = Number((await env.PLANER_CACHE.get(failKey)) || '0');
        await env.PLANER_CACHE.put(failKey, String(prev + 1), { expirationTtl: PIN_FAIL_TTL_SEC });
      }
      return jsonResponse({ ok: true, valid: false });
    }

    if (env.PLANER_CACHE) {
      try { await env.PLANER_CACHE.delete(failKey); } catch (ignore) {}
    }
    if (check.needsUpgrade) {
      const upgradedHash = await hashPin(String(body.pin || ''));
      await env.DB.prepare('UPDATE staff SET pin_code = ? WHERE id = ?').bind(upgradedHash, st.id).run();
    }

    const cookieVal = await signPinSessionCookie(request, env, st.id);
    await logAudit(env, { email: st.email || actor.email, staff: st }, 'login', 'Auth', st.id, `Вхід за PIN-кодом: ${st.full_name}`);
    return jsonResponse({ ok: true, valid: true, staff: mapStaffRow(st) }, 200, { 'Set-Cookie': cookieVal });
  }

  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }
  const me = actor.staff;
  const isAdm = isActorAdmin(actor);
  const isHead = isActorHead(actor);

  if (action === 'changePin') {
    const targetStaffId = String(body.staffId || '').trim();
    if (!isAdm && targetStaffId !== me.id) {
      return jsonResponse({ ok: false, error: 'Недостатньо прав для зміни чужого PIN-коду' }, 403);
    }
    const st = await env.DB.prepare('SELECT * FROM staff WHERE id = ? AND is_active = 1 LIMIT 1').bind(targetStaffId).first();
    if (!st) return jsonResponse({ ok: false, error: 'Працівника не знайдено' }, 404);
    const checkOld = await verifyPinStored(body.oldPin, st.pin_code);
    if (!checkOld.valid) {
      return jsonResponse({ ok: false, error: 'Невірний поточний PIN-код' }, 400);
    }
    const newPin = String(body.newPin || '').trim();
    if (!/^\d{4,8}$/.test(newPin)) {
      return jsonResponse({ ok: false, error: 'PIN-код має містити від 4 до 8 цифр' }, 400);
    }
    const hashed = await hashPin(newPin);
    await env.DB.prepare('UPDATE staff SET pin_code = ? WHERE id = ?').bind(hashed, st.id).run();
    await bumpVersion(env, VER_KEY_CORE);
    await logAudit(env, actor, 'change_pin', 'Auth', st.id, `Змінено PIN-код для ${st.full_name}`);
    return jsonResponse({ ok: true });
  }

  if (action === 'resetStaffPin') {
    if (!isAdm) {
      return jsonResponse({ ok: false, error: 'Скидання PIN-коду доступне лише адміністратору' }, 403);
    }
    const st = await env.DB.prepare('SELECT id, full_name FROM staff WHERE id = ?').bind(String(body.staffId || '')).first();
    if (!st) return jsonResponse({ ok: false, error: 'Працівника не знайдено' }, 404);
    const defaultHash = await hashPin('1111');
    await env.DB.prepare('UPDATE staff SET pin_code = ? WHERE id = ?').bind(defaultHash, st.id).run();
    await bumpVersion(env, VER_KEY_CORE);
    await logAudit(env, actor, 'reset_pin', 'Staff', st.id, `Скинуто PIN на 1111 для ${st.full_name}`);
    return jsonResponse({ ok: true });
  }

  if (action === 'setActingHead') {
    if (!isAdm) {
      return jsonResponse({ ok: false, error: 'Призначення В.о. начальника відділу доступне лише керівнику' }, 403);
    }
    const targetStaffId = String(body.staffId || '').trim();
    const st = await env.DB.prepare('SELECT * FROM staff WHERE id = ? AND is_active = 1 LIMIT 1').bind(targetStaffId).first();
    if (!st) return jsonResponse({ ok: false, error: 'Працівника не знайдено або деактивовано' }, 404);
    const mode = String(body.mode || '').trim();
    if (mode !== '' && mode !== 'term' && mode !== 'permanent') {
      return jsonResponse({ ok: false, error: 'Некоректний режим В.о.' }, 400);
    }
    let dateFrom = '';
    let dateTo = '';
    if (mode === 'term') {
      dateFrom = String(body.date_from || '').trim();
      dateTo = String(body.date_to || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo) || dateFrom > dateTo) {
        return jsonResponse({ ok: false, error: 'Вкажіть коректний період (дата початку має бути не пізніше дати завершення)' }, 400);
      }
    }
    await env.DB.prepare(
      'UPDATE staff SET acting_head_mode = ?, acting_head_from = ?, acting_head_to = ? WHERE id = ?'
    ).bind(mode, dateFrom, dateTo, st.id).run();
    await bumpVersion(env, VER_KEY_CORE);
    const updated = await env.DB.prepare('SELECT * FROM staff WHERE id = ? LIMIT 1').bind(st.id).first();
    const summaryText = mode === 'permanent'
      ? `Призначено постійним В.о. начальника відділу: ${st.full_name}`
      : (mode === 'term'
          ? `Призначено В.о. начальника відділу на строк ${dateFrom} – ${dateTo}: ${st.full_name}`
          : `Знято повноваження В.о. начальника відділу: ${st.full_name}`);
    await logAudit(env, actor, 'set_acting_head', 'Staff', st.id, summaryText);
    return jsonResponse({ ok: true, staff: mapStaffRow(updated || st) });
  }

  if (action === 'backupToSheets') {
    if (!isAdm) {
      return jsonResponse({ ok: false, error: 'Резервне копіювання доступне лише адміністратору' }, 403);
    }
    const res = await pushBackupToSheets(env);
    await logAudit(env, actor, 'backup', 'Backup', 'GAS', 'Виконано ручний бекап D1 у Google Таблиці');
    return jsonResponse({ ok: true, backedUpAt: now.iso, sheetsResult: res });
  }

  if (action === 'rebuildClientsSearchIndex') {
    if (!isAdm) {
      return jsonResponse({ ok: false, error: 'Переіндексація доступна лише адміністратору' }, 403);
    }
    const batchLimit = Math.min(200, Math.max(1, Number(body.limit) || 100));
    const clientOffset = Math.max(0, Number(body.clientOffset) || 0);
    const caseOffset = Math.max(0, Number(body.caseOffset) || 0);

    const [clRes, ccRes] = await env.DB.batch([
      env.DB.prepare('SELECT * FROM clients ORDER BY id ASC LIMIT ? OFFSET ?').bind(batchLimit, clientOffset),
      env.DB.prepare('SELECT * FROM client_cases ORDER BY id ASC LIMIT ? OFFSET ?').bind(batchLimit, caseOffset)
    ]);
    const clRows = clRes.results || [];
    const ccRows = ccRes.results || [];
    const stmts = [];

    for (const r of clRows) {
      const der = buildClientDerivedFields(r);
      stmts.push(
        env.DB.prepare(
          'UPDATE clients SET phone = ?, category = ?, full_name_lower = ?, sort_name = ?, phone_digits = ?, phone_tail9 = ?, search_text = ? WHERE id = ?'
        ).bind(der.phone, der.category, der.full_name_lower, der.sort_name, der.phone_digits, der.phone_tail9, der.search_text, r.id)
      );
    }
    for (const r of ccRows) {
      const cy = extractCaseYear(r);
      const st = buildCaseSearchText(Object.assign({}, r, { case_year: cy }));
      stmts.push(
        env.DB.prepare('UPDATE client_cases SET case_year = ?, search_text = ? WHERE id = ?').bind(cy, st, r.id)
      );
    }
    if (stmts.length) {
      await env.DB.batch(stmts);
      await Promise.all([bumpVersion(env, VER_KEY_CLIENTS), bumpVersion(env, VER_KEY_CORE)]);
    }

    const hasMore = clRows.length >= batchLimit || ccRows.length >= batchLimit;
    return jsonResponse({
      ok: true,
      clientsUpdated: clRows.length,
      casesUpdated: ccRows.length,
      hasMore
    });
  }

  if (action === 'sendTestTelegram') {
    if (!isAdm) {
      return jsonResponse({ ok: false, error: 'Недостатньо прав' }, 403);
    }
    const safeText = escTg(body.text || 'Тестове сповіщення від Робочого планера Одеського відділу БПД.');
    const sent = await sendTelegram(env, body.chatId, safeText);
    return jsonResponse({ ok: sent });
  }

  if (action === 'generateTelegramBindCode') {
    if (!env.PLANER_CACHE) {
      return jsonResponse({ ok: false, error: 'Кеш KV недоступний для генерації коду' }, 503);
    }
    const targetStaffId = String(body.staffId || me.id).trim();
    if (!isAdm && targetStaffId !== me.id) {
      return jsonResponse({ ok: false, error: 'Можна згенерувати код лише для власного профілю' }, 403);
    }
    const targetSt = await env.DB.prepare('SELECT id, full_name FROM staff WHERE id = ? AND is_active = 1 LIMIT 1').bind(targetStaffId).first();
    if (!targetSt) return jsonResponse({ ok: false, error: 'Працівника не знайдено' }, 404);
    const code = generateTelegramCodeString();
    await env.PLANER_CACHE.put(`tg_bind:${code}`, targetSt.id, { expirationTtl: 600 });
    await logAudit(env, actor, 'tg_bind_code', 'Staff', targetSt.id, `Згенеровано одноразовий код прив'язки Telegram для ${targetSt.full_name}`);
    return jsonResponse({ ok: true, code, expiresIn: 600, staffId: targetSt.id });
  }

  if (action === 'upsertAvailability') {
    const targetStaffId = String(record.staff_id || '').trim();
    const targetSt = await env.DB.prepare('SELECT id, bureau_id FROM staff WHERE id = ? LIMIT 1').bind(targetStaffId).first();
    if (!targetSt) return jsonResponse({ ok: false, error: 'Працівника не знайдено' }, 404);
    if (!isAdm && !(isHead && targetSt.bureau_id === me.bureau_id)) {
      return jsonResponse({ ok: false, error: 'Недостатньо прав для зміни табелю цього працівника' }, 403);
    }
    const avId = record.id || `AV-${targetStaffId}-${record.date}`;
    await env.DB.prepare(
      `INSERT INTO availability (id, staff_id, date, status, note, time_from, time_to)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(staff_id, date) DO UPDATE SET
         status = excluded.status,
         note = excluded.note,
         time_from = excluded.time_from,
         time_to = excluded.time_to`
    ).bind(
      avId,
      targetStaffId,
      String(record.date || ''),
      String(record.status || 'На робочому місці'),
      String(record.note || ''),
      String(record.time_from || ''),
      String(record.time_to || '')
    ).run();
    await logAudit(env, actor, 'upsert', 'Availability', avId, `${targetStaffId} на ${record.date}: ${record.status}`);
    await bumpVersion(env, VER_KEY_CORE);
    return jsonResponse({ ok: true, record: Object.assign({}, record, { id: avId }) });
  }

  if (action === 'upsertAvailabilityRange') {
    const staffId = String(body.staff_id || '').trim();
    const targetSt = await env.DB.prepare('SELECT id, bureau_id FROM staff WHERE id = ? LIMIT 1').bind(staffId).first();
    if (!targetSt) return jsonResponse({ ok: false, error: 'Працівника не знайдено' }, 404);
    if (!isAdm && !(isHead && targetSt.bureau_id === me.bureau_id)) {
      return jsonResponse({ ok: false, error: 'Недостатньо прав для зміни табелю цього працівника' }, 403);
    }
    const dFrom = String(body.date_from || '');
    const dTo = String(body.date_to || dFrom);
    if (!staffId || !dFrom || dFrom > dTo) {
      return jsonResponse({ ok: false, error: 'Некоректний діапазон дат' }, 400);
    }
    const startDt = new Date(`${dFrom}T00:00:00Z`);
    const endDt = new Date(`${dTo}T00:00:00Z`);
    const dayMs = 86400000;
    const totalDays = Math.round((endDt - startDt) / dayMs) + 1;
    if (totalDays < 1 || totalDays > 62) {
      return jsonResponse({ ok: false, error: 'Період має бути від 1 до 62 днів' }, 400);
    }

    const stmts = [];
    const createdRecords = [];
    for (let i = 0; i < totalDays; i++) {
      const cur = new Date(startDt.getTime() + i * dayMs);
      const iso = cur.toISOString().slice(0, 10);
      const avId = `AV-${staffId}-${iso}`;
      const rec = {
        id: avId,
        staff_id: staffId,
        date: iso,
        status: String(body.status || 'На робочому місці'),
        note: String(body.note || ''),
        time_from: String(body.time_from || ''),
        time_to: String(body.time_to || '')
      };
      createdRecords.push(rec);
      stmts.push(
        env.DB.prepare(
          `INSERT INTO availability (id, staff_id, date, status, note, time_from, time_to)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(staff_id, date) DO UPDATE SET
             status = excluded.status,
             note = excluded.note,
             time_from = excluded.time_from,
             time_to = excluded.time_to`
        ).bind(rec.id, rec.staff_id, rec.date, rec.status, rec.note, rec.time_from, rec.time_to)
      );
    }
    await env.DB.batch(stmts);
    await bumpVersion(env, VER_KEY_CORE);
    await logAudit(env, actor, 'upsert_range', 'Availability', staffId, `${staffId} (${dFrom} – ${dTo}): ${body.status}`);
    return jsonResponse({ ok: true, count: createdRecords.length, records: createdRecords });
  }

  if (action === 'create' || action === 'update') {
    if (!record.id) {
      const prefixMap = { Bureaus: 'B', Staff: 'S', Tasks: 'TSK', Directives: 'DIR', Appointments: 'APT', RecurringTemplates: 'REC', Clients: 'CLN', ClientCases: 'CAS', DirectoryOrgs: 'ORG' };
      record.id = genServerId(prefixMap[sheet] || 'REC');
    }

    if (sheet === 'Bureaus') {
      if (action === 'create' && !isAdm) {
        return jsonResponse({ ok: false, error: 'Створення підрозділів доступне лише адміністратору' }, 403);
      }
      if (!isAdm && !(isHead && record.id === me.bureau_id)) {
        return jsonResponse({ ok: false, error: 'Недостатньо прав для редагування цього підрозділу' }, 403);
      }
      await env.DB.prepare(
        `INSERT INTO bureaus (id, name, short_name, address, mail_address, phone, shelter_address, is_active, inactive_from_date, inactive_to_date, inactive_time_from, inactive_time_to, inactive_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name=excluded.name, short_name=excluded.short_name, address=excluded.address, mail_address=excluded.mail_address, phone=excluded.phone,
           shelter_address=excluded.shelter_address, is_active=excluded.is_active,
           inactive_from_date=excluded.inactive_from_date, inactive_to_date=excluded.inactive_to_date,
           inactive_time_from=excluded.inactive_time_from, inactive_time_to=excluded.inactive_time_to,
           inactive_reason=excluded.inactive_reason`
      ).bind(
        record.id, record.name || '', record.short_name || record.name || '', record.address || '', record.mail_address || '', record.phone || '',
        record.shelter_address || '', toBoolInt(record.is_active, 1),
        record.inactive_from_date || '', record.inactive_to_date || '', record.inactive_time_from || '',
        record.inactive_time_to || '', record.inactive_reason || ''
      ).run();
      await logAudit(env, actor, action, 'Bureaus', record.id, `${action === 'create' ? 'Створено' : 'Оновлено'} підрозділ ${record.short_name || record.name}`);
      await bumpVersion(env, VER_KEY_CORE);
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'Staff') {
      if (!isAdm) {
        return jsonResponse({ ok: false, error: 'Управління штатом доступне лише адміністратору' }, 403);
      }
      const existing = await env.DB.prepare('SELECT pin_code, acting_head_mode, acting_head_from, acting_head_to FROM staff WHERE id = ?').bind(record.id).first();
      const pinCode = (record.reset_pin || !existing) ? (await hashPin('1111')) : (existing.pin_code || (await hashPin('1111')));
      const ahMode = record.acting_head_mode !== undefined ? String(record.acting_head_mode || '') : (existing ? (existing.acting_head_mode || '') : '');
      const ahFrom = ahMode === 'term' ? (record.acting_head_from !== undefined ? String(record.acting_head_from || '') : (existing ? (existing.acting_head_from || '') : '')) : '';
      const ahTo = ahMode === 'term' ? (record.acting_head_to !== undefined ? String(record.acting_head_to || '') : (existing ? (existing.acting_head_to || '') : '')) : '';
      await env.DB.prepare(
        `INSERT INTO staff (id, full_name, position, short_position, bureau_id, email, phone, role, telegram_chat_id, pin_code, is_active, acting_head_mode, acting_head_from, acting_head_to)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           full_name=excluded.full_name, position=excluded.position, short_position=excluded.short_position,
           bureau_id=excluded.bureau_id, email=excluded.email, phone=excluded.phone, role=excluded.role,
           telegram_chat_id=excluded.telegram_chat_id, pin_code=excluded.pin_code, is_active=excluded.is_active,
           acting_head_mode=excluded.acting_head_mode, acting_head_from=excluded.acting_head_from, acting_head_to=excluded.acting_head_to`
      ).bind(
        record.id, record.full_name || '', record.position || '', record.short_position || record.position || '',
        record.bureau_id || 'DEPT', record.email || '', record.phone || '', record.role || 'USER',
        String(record.telegram_chat_id || ''), pinCode, toBoolInt(record.is_active, 1),
        ahMode, ahFrom, ahTo
      ).run();
      await logAudit(env, actor, action, 'Staff', record.id, `${action === 'create' ? 'Додано' : 'Оновлено'} працівника ${record.full_name}`);
      await bumpVersion(env, VER_KEY_CORE);
      return jsonResponse({ ok: true, record: Object.assign({}, record, { acting_head_mode: ahMode, acting_head_from: ahFrom, acting_head_to: ahTo }) });
    }

    if (sheet === 'Tasks') {
      const prevTask = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(record.id).first();
      if (action === 'create' || !prevTask) {
        const isSelfCreate = record.assignee_id === me.id && (!record.bureau_id || record.bureau_id === me.bureau_id);
        if (!isAdm && !(isHead && record.bureau_id === me.bureau_id) && !isSelfCreate) {
          return jsonResponse({ ok: false, error: 'Недостатньо прав для створення завдання іншому працівнику' }, 403);
        }
        if (!isAdm && !isHead) {
          record.author_id = me.id;
          record.assignee_id = me.id;
          record.bureau_id = me.bureau_id;
        }
      } else {
        const canFullEdit = isAdm || (isHead && prevTask.bureau_id === me.bureau_id);
        const canSelfEdit = prevTask.author_id === me.id && prevTask.assignee_id === me.id;
        const canReport = prevTask.assignee_id === me.id || prevTask.author_id === me.id;
        if (!canFullEdit && !canReport) {
          return jsonResponse({ ok: false, error: 'Недостатньо прав для редагування цього завдання' }, 403);
        }
        if (!canFullEdit && canSelfEdit) {
          record.created_at = prevTask.created_at;
          record.author_id = prevTask.author_id;
          record.bureau_id = prevTask.bureau_id;
          record.assignee_id = prevTask.assignee_id;
        } else if (!canFullEdit) {
          record.created_at = prevTask.created_at;
          record.author_id = prevTask.author_id;
          record.bureau_id = prevTask.bureau_id;
          record.assignee_id = prevTask.assignee_id;
          record.title = prevTask.title;
          record.description = prevTask.description;
          record.priority = prevTask.priority;
          record.deadline = prevTask.deadline;
          record.deadline_time = prevTask.deadline_time;
        }
      }
      if (!record.created_at) record.created_at = now.iso;
      if (record.status === 'Виконано' && !record.closed_at) record.closed_at = now.iso;
      const becameOverdue = record.status === 'Прострочено' && (!prevTask || prevTask.status !== 'Прострочено' || !prevTask.overdue_notified);
      const nextOverdueNotified = record.status === 'Прострочено' ? 1 : 0;
      await env.DB.prepare(
        `INSERT INTO tasks (id, created_at, author_id, bureau_id, assignee_id, title, description, priority, deadline, deadline_time, status, report_text, closed_at, overdue_notified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           bureau_id=excluded.bureau_id, assignee_id=excluded.assignee_id, title=excluded.title,
           description=excluded.description, priority=excluded.priority, deadline=excluded.deadline,
           deadline_time=excluded.deadline_time, status=excluded.status, report_text=excluded.report_text, closed_at=excluded.closed_at,
           overdue_notified=excluded.overdue_notified`
      ).bind(
        record.id, record.created_at, record.author_id || me.id, record.bureau_id || '', record.assignee_id || '',
        record.title || '', record.description || '', record.priority || 'Звичайний', record.deadline || '',
        record.deadline_time || '', record.status || 'Нове', record.report_text || '', record.closed_at || '', nextOverdueNotified
      ).run();
      if (action === 'create') ctx.waitUntil(notifyTelegramOnCreate(env, 'Tasks', record));
      await logAudit(env, actor, action, 'Tasks', record.id, `${action === 'create' ? 'Створено' : 'Оновлено'} завдання: ${record.title} (${record.status})`);
      await bumpVersion(env, VER_KEY_CORE);
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'Directives') {
      const prevDir = await env.DB.prepare('SELECT * FROM directives WHERE id = ?').bind(record.id).first();
      if (action === 'create' || !prevDir) {
        if (!isAdm) {
          return jsonResponse({ ok: false, error: 'Створення доручень керівництва доступне лише адміністратору' }, 403);
        }
      } else {
        const canReport = (isHead && prevDir.bureau_id === me.bureau_id) || prevDir.assignee_id === me.id;
        if (!isAdm && !canReport) {
          return jsonResponse({ ok: false, error: 'Недостатньо прав для оновлення цього доручення' }, 403);
        }
        if (!isAdm) {
          record.created_at = prevDir.created_at;
          record.initiator = prevDir.initiator;
          record.askod_ref = prevDir.askod_ref;
          record.summary = prevDir.summary;
          record.bureau_id = prevDir.bureau_id;
          record.assignee_id = prevDir.assignee_id;
          record.intermediate_date = prevDir.intermediate_date;
          record.deadline = prevDir.deadline;
          record.deadline_time = prevDir.deadline_time;
        }
      }
      if (!record.created_at) record.created_at = now.iso;
      await env.DB.prepare(
        `INSERT INTO directives (id, created_at, initiator, askod_ref, summary, bureau_id, assignee_id, intermediate_date, deadline, deadline_time, status, result_text)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           initiator=excluded.initiator, askod_ref=excluded.askod_ref, summary=excluded.summary,
           bureau_id=excluded.bureau_id, assignee_id=excluded.assignee_id, intermediate_date=excluded.intermediate_date,
           deadline=excluded.deadline, deadline_time=excluded.deadline_time, status=excluded.status, result_text=excluded.result_text`
      ).bind(
        record.id, record.created_at, record.initiator || '', record.askod_ref || '', record.summary || '',
        record.bureau_id || '', record.assignee_id || '', record.intermediate_date || '', record.deadline || '',
        record.deadline_time || '', record.status || 'Нове', record.result_text || ''
      ).run();
      if (action === 'create') ctx.waitUntil(notifyTelegramOnCreate(env, 'Directives', record));
      await logAudit(env, actor, action, 'Directives', record.id, `${action === 'create' ? 'Створено' : 'Оновлено'} доручення: ${record.askod_ref || record.summary}`);
      await bumpVersion(env, VER_KEY_CORE);
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'Appointments') {
      const existing = await env.DB.prepare('SELECT * FROM appointments WHERE id = ?').bind(record.id).first();
      if (existing && !isAdm && !(isHead && existing.bureau_id === me.bureau_id) && existing.bureau_id !== me.bureau_id && existing.created_by !== me.id) {
        return jsonResponse({ ok: false, error: 'Недостатньо прав для редагування цього запису на прийом' }, 403);
      }
      const check = await validateAppointmentInD1(env, record);
      if (!check.ok) return jsonResponse({ ok: false, error: check.error }, 400);
      const timeChanged = !existing || existing.visit_date !== record.visit_date || existing.visit_time !== record.visit_time;
      const reminded = timeChanged ? 0 : (existing.reminded_30m || 0);
      record.client_phone = formatUaPhone(record.client_phone || '');
      await env.DB.prepare(
        `INSERT INTO appointments (id, ticket_number, bureau_id, staff_id, visit_date, visit_time, duration_min, client_name, client_phone, internal_note, is_repeat, status, created_by, reminded_30m)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           ticket_number=excluded.ticket_number, bureau_id=excluded.bureau_id, staff_id=excluded.staff_id,
           visit_date=excluded.visit_date, visit_time=excluded.visit_time, duration_min=excluded.duration_min,
           client_name=excluded.client_name, client_phone=excluded.client_phone, internal_note=excluded.internal_note,
           is_repeat=excluded.is_repeat, status=excluded.status, reminded_30m=excluded.reminded_30m`
      ).bind(
        record.id, record.ticket_number || '', record.bureau_id || '', record.staff_id || '',
        record.visit_date || '', record.visit_time || '', Number(record.duration_min) || 30,
        record.client_name || '', record.client_phone || '', record.internal_note || '',
        toBoolInt(record.is_repeat, 0), record.status || 'Записаний', existing ? existing.created_by : (record.created_by || me.id), reminded
      ).run();

      if (!check.skipRaceCheck && check.bureauStaffCount > 0) {
        const postRes = await env.DB.prepare(
          "SELECT id, staff_id, visit_time, duration_min FROM appointments WHERE bureau_id = ? AND visit_date = ? AND status NOT IN ('Перенесено', ?)"
        ).bind(record.bureau_id || '', record.visit_date || '', "Клієнт не з'явився").all();
        const startMin = timeToMinutes(record.visit_time);
        const endMin = startMin + (Number(record.duration_min) || 30);
        const rows = postRes.results || [];
        let raceConflict = false;
        if (record.staff_id) {
          raceConflict = rows.some((a) => {
            if (a.id === record.id || a.staff_id !== record.staff_id) return false;
            const aS = timeToMinutes(a.visit_time);
            const aE = aS + (Number(a.duration_min) || 30);
            return rangesOverlap(aS, aE, startMin, endMin);
          });
        } else {
          const totalOverlap = rows.filter((a) => {
            const aS = timeToMinutes(a.visit_time);
            const aE = aS + (Number(a.duration_min) || 30);
            return rangesOverlap(aS, aE, startMin, endMin);
          }).length;
          raceConflict = totalOverlap > check.freeCount;
        }
        if (raceConflict) {
          if (!existing) {
            await env.DB.prepare('DELETE FROM appointments WHERE id = ?').bind(record.id).run();
          } else {
            await env.DB.prepare(
              'UPDATE appointments SET ticket_number=?, bureau_id=?, staff_id=?, visit_date=?, visit_time=?, duration_min=?, client_name=?, client_phone=?, internal_note=?, is_repeat=?, status=?, reminded_30m=? WHERE id=?'
            ).bind(
              existing.ticket_number, existing.bureau_id, existing.staff_id, existing.visit_date, existing.visit_time,
              existing.duration_min, existing.client_name, existing.client_phone, existing.internal_note,
              existing.is_repeat, existing.status, existing.reminded_30m, existing.id
            ).run();
          }
          return jsonResponse({ ok: false, conflict: true, error: 'Цей часовий слот щойно зайняв інший користувач. Оновіть розклад.' }, 409);
        }
      }

      await logAudit(env, actor, action, 'Appointments', record.id, `${action === 'create' ? 'Записано' : 'Оновлено'} ${record.client_name} на ${record.visit_date} ${record.visit_time} (${record.status})`);
      await bumpVersion(env, VER_KEY_CORE);
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'RecurringTemplates') {
      if (!isAdm) {
        return jsonResponse({ ok: false, error: 'Шаблони доступні лише адміністратору' }, 403);
      }
      await env.DB.prepare(
        `INSERT INTO recurring_templates (id, title, description, frequency, day_trigger, target_bureau_ids, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title=excluded.title, description=excluded.description, frequency=excluded.frequency,
           day_trigger=excluded.day_trigger, target_bureau_ids=excluded.target_bureau_ids, is_active=excluded.is_active`
      ).bind(
        record.id, record.title || '', record.description || '', record.frequency || 'monthly',
        String(record.day_trigger || '1'), record.target_bureau_ids || 'ALL', toBoolInt(record.is_active, 1)
      ).run();
      await logAudit(env, actor, action, 'RecurringTemplates', record.id, `${action === 'create' ? 'Створено' : 'Оновлено'} шаблон: ${record.title}`);
      await bumpVersion(env, VER_KEY_CORE);
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'Clients') {
      if (!record.created_at) record.created_at = now.iso;
      record.updated_at = now.iso;
      if (!record.created_by) record.created_by = me.id;
      const derived = buildClientDerivedFields(record);
      record.phone = derived.phone;
      record.category = derived.category;
      const cleanRnokpp = String(record.rnokpp || '').trim();
      const rawRnokppStatus = String(record.rnokpp_status || '').trim();
      const cleanRnokppStatus = cleanRnokpp ? '' : ((rawRnokppStatus === 'child' || rawRnokppStatus === 'refused' || rawRnokppStatus === 'not_specified') ? rawRnokppStatus : '');
      record.rnokpp_status = cleanRnokppStatus;
      await env.DB.prepare(
        `INSERT INTO clients (
           id, full_name, phone, email, address, passport_info, rnokpp, rnokpp_status, birth_date, category,
           bureau_id, staff_id, notes, created_by, created_at, updated_at,
           full_name_lower, sort_name, phone_digits, phone_tail9, search_text
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           full_name=excluded.full_name, phone=excluded.phone, email=excluded.email, address=excluded.address,
           passport_info=excluded.passport_info, rnokpp=excluded.rnokpp, rnokpp_status=excluded.rnokpp_status, birth_date=excluded.birth_date,
           category=excluded.category, bureau_id=excluded.bureau_id, staff_id=excluded.staff_id,
           notes=excluded.notes, updated_at=excluded.updated_at,
           full_name_lower=excluded.full_name_lower, sort_name=excluded.sort_name,
           phone_digits=excluded.phone_digits, phone_tail9=excluded.phone_tail9, search_text=excluded.search_text`
      ).bind(
        record.id, record.full_name || '', record.phone || '', record.email || '', record.address || '',
        record.passport_info || '', cleanRnokpp, cleanRnokppStatus, record.birth_date || '', record.category || '',
        record.bureau_id || '', record.staff_id || '', record.notes || '', record.created_by || me.id,
        record.created_at, record.updated_at,
        derived.full_name_lower, derived.sort_name, derived.phone_digits, derived.phone_tail9, derived.search_text
      ).run();
      await logAudit(env, actor, action, 'Clients', record.id, `${action === 'create' ? 'Додано' : 'Оновлено'} клієнта: ${record.full_name}`);
      await Promise.all([bumpVersion(env, VER_KEY_CLIENTS), bumpVersion(env, VER_KEY_CORE)]);
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'ClientCases') {
      if (!record.created_at) record.created_at = now.iso;
      record.updated_at = now.iso;
      if (!record.created_by) record.created_by = me.id;
      const assignedType = normalizeAssignedTypeServer(record.assigned_type);
      record.assigned_type = assignedType;
      const extraOrdersJson = typeof record.extra_orders_json === 'string'
        ? record.extra_orders_json
        : (Array.isArray(record.extra_orders) ? JSON.stringify(record.extra_orders) : '[]');
      record.extra_orders_json = extraOrdersJson;
      const dossierChecklistJson = typeof record.dossier_checklist_json === 'string'
        ? record.dossier_checklist_json
        : (record.dossier_checklist && typeof record.dossier_checklist === 'object' ? JSON.stringify(record.dossier_checklist) : '{}');
      record.dossier_checklist_json = dossierChecklistJson;
      const caseYear = extractCaseYear(record);
      record.case_year = caseYear;
      record.law_category = String(record.law_category || '').trim();
      record.law_subcategory = String(record.law_subcategory || '').trim();
      record.representative_client_id = String(record.representative_client_id || '').trim();
      record.representative_type = normalizeRepresentativeTypeServer(record.representative_type);
      record.representative_name = String(record.representative_name || '').trim();
      record.representative_phone = formatUaPhone(record.representative_phone || '');
      record.representative_basis = String(record.representative_basis || '').trim();
      record.intake_channel = normalizeIntakeChannelServer(record.intake_channel);
      const caseSearchText = buildCaseSearchText(record);
      await env.DB.prepare(
        `INSERT INTO client_cases (
           id, client_id, kias_number, service_type, law_category, law_subcategory, case_title, assigned_type, bureau_id, staff_id, lawyer_name, status,
           grant_order_num, grant_order_date, auth_order_num, auth_order_date,
           auth_bureau_id, auth_staff_id, auth_lawyer_name,
           replace_order_num, replace_order_date, terminate_order_num, terminate_order_date,
           extra_orders_json, dossier_checklist_json, notes, created_by, created_at, updated_at,
           case_year, search_text,
           representative_client_id, representative_type, representative_name, representative_phone, representative_basis,
           intake_channel
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           client_id=excluded.client_id, kias_number=excluded.kias_number, service_type=excluded.service_type,
           law_category=excluded.law_category, law_subcategory=excluded.law_subcategory,
           case_title=excluded.case_title, assigned_type=excluded.assigned_type,
           bureau_id=excluded.bureau_id, staff_id=excluded.staff_id, lawyer_name=excluded.lawyer_name, status=excluded.status,
           grant_order_num=excluded.grant_order_num, grant_order_date=excluded.grant_order_date,
           auth_order_num=excluded.auth_order_num, auth_order_date=excluded.auth_order_date,
           auth_bureau_id=excluded.auth_bureau_id, auth_staff_id=excluded.auth_staff_id, auth_lawyer_name=excluded.auth_lawyer_name,
           replace_order_num=excluded.replace_order_num, replace_order_date=excluded.replace_order_date,
           terminate_order_num=excluded.terminate_order_num, terminate_order_date=excluded.terminate_order_date,
           extra_orders_json=excluded.extra_orders_json, dossier_checklist_json=excluded.dossier_checklist_json,
           notes=excluded.notes, updated_at=excluded.updated_at,
           case_year=excluded.case_year, search_text=excluded.search_text,
           representative_client_id=excluded.representative_client_id,
           representative_type=excluded.representative_type,
           representative_name=excluded.representative_name,
           representative_phone=excluded.representative_phone,
           representative_basis=excluded.representative_basis,
           intake_channel=excluded.intake_channel`
      ).bind(
        record.id, record.client_id || '', record.kias_number || '', record.service_type || '',
        record.law_category, record.law_subcategory, record.case_title || '',
        assignedType, record.bureau_id || '', record.staff_id || '', record.lawyer_name || '', record.status || 'Активна',
        record.grant_order_num || '', record.grant_order_date || '',
        record.auth_order_num || '', record.auth_order_date || '',
        record.auth_bureau_id || '', record.auth_staff_id || '', record.auth_lawyer_name || '',
        record.replace_order_num || '', record.replace_order_date || '',
        record.terminate_order_num || '', record.terminate_order_date || '',
        extraOrdersJson, dossierChecklistJson, record.notes || '', record.created_by || me.id, record.created_at, record.updated_at,
        caseYear, caseSearchText,
        record.representative_client_id, record.representative_type, record.representative_name, record.representative_phone, record.representative_basis,
        record.intake_channel
      ).run();
      await logAudit(env, actor, action, 'ClientCases', record.id, `${action === 'create' ? 'Створено' : 'Оновлено'} справу БВПД: ${record.kias_number || record.case_title || record.id}`);
      await Promise.all([bumpVersion(env, VER_KEY_CLIENTS), bumpVersion(env, VER_KEY_CORE)]);
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'DirectoryOrgs') {
      if (!isAdm) {
        return jsonResponse({ ok: false, error: 'Редагування довідника доступне лише керівництву (ADMIN / В.о.)' }, 403);
      }
      record.updated_at = now.iso;
      await env.DB.prepare(
        `INSERT INTO directory_orgs (id, category, name, short_name, district, address, edrpou, email, phone, court_fee_info, notes, is_active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           category=excluded.category, name=excluded.name, short_name=excluded.short_name, district=excluded.district,
           address=excluded.address, edrpou=excluded.edrpou, email=excluded.email, phone=excluded.phone,
           court_fee_info=excluded.court_fee_info, notes=excluded.notes, is_active=excluded.is_active, updated_at=excluded.updated_at`
      ).bind(
        record.id, record.category || 'Суд', record.name || '', record.short_name || record.name || '',
        record.district || '', record.address || '', record.edrpou || '', record.email || '', record.phone || '',
        record.court_fee_info || '', record.notes || '', toBoolInt(record.is_active, 1), record.updated_at
      ).run();
      await logAudit(env, actor, action, 'DirectoryOrgs', record.id, `${action === 'create' ? 'Додано' : 'Оновлено'} установу в довіднику: ${record.name || record.id}`);
      await bumpVersion(env, VER_KEY_CORE);
      return jsonResponse({ ok: true, record });
    }

    return jsonResponse({ ok: false, error: `Невідомий аркуш БД: ${sheet}` }, 400);
  }

  if (action === 'delete') {
    const tableMap = {
      Bureaus: 'bureaus',
      Staff: 'staff',
      Tasks: 'tasks',
      Directives: 'directives',
      Appointments: 'appointments',
      Availability: 'availability',
      RecurringTemplates: 'recurring_templates',
      Clients: 'clients',
      ClientCases: 'client_cases',
      DirectoryOrgs: 'directory_orgs'
    };
    const tbl = tableMap[sheet];
    if (!tbl) return jsonResponse({ ok: false, error: `Невідомий аркуш БД: ${sheet}` }, 400);
    const delId = String(body.id || record.id || '').trim();
    if (!delId) return jsonResponse({ ok: false, error: 'Не вказано id запису' }, 400);

    const existing = await env.DB.prepare(`SELECT * FROM ${tbl} WHERE id = ? LIMIT 1`).bind(delId).first();
    if (!existing) return jsonResponse({ ok: true });

    let allowed = isAdm;
    if (!allowed) {
      if (sheet === 'Tasks') {
        allowed = (isHead && existing.bureau_id === me.bureau_id) || (existing.author_id === me.id && existing.assignee_id === me.id);
      } else if (sheet === 'Availability') {
        const avSt = await env.DB.prepare('SELECT bureau_id FROM staff WHERE id = ? LIMIT 1').bind(existing.staff_id || '').first();
        allowed = isHead && avSt && avSt.bureau_id === me.bureau_id;
      } else if (sheet === 'Appointments') {
        allowed = (isHead && existing.bureau_id === me.bureau_id) || existing.created_by === me.id || existing.bureau_id === me.bureau_id;
      } else if (sheet === 'Clients' || sheet === 'ClientCases') {
        allowed = (isHead && existing.bureau_id === me.bureau_id) || existing.created_by === me.id || existing.staff_id === me.id;
      }
    }
    if (!allowed) {
      return jsonResponse({ ok: false, error: 'Недостатньо прав для видалення запису' }, 403);
    }

    await env.DB.prepare(`DELETE FROM ${tbl} WHERE id = ?`).bind(delId).run();
    if (sheet === 'Clients') {
      await env.DB.prepare('DELETE FROM client_cases WHERE client_id = ?').bind(delId).run();
    }
    await logAudit(env, actor, 'delete', sheet, delId, `Видалено запис ${delId} з ${sheet}`);
    if (sheet === 'Clients' || sheet === 'ClientCases') {
      await Promise.all([bumpVersion(env, VER_KEY_CLIENTS), bumpVersion(env, VER_KEY_CORE)]);
    } else {
      await bumpVersion(env, VER_KEY_CORE);
    }
    return jsonResponse({ ok: true });
  }

  return jsonResponse({ ok: false, error: `Невідома дія: ${action}` }, 400);
}

async function handleAnalyticsProxy(request, url, env) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }
  if (!env.ANALYTICS_GAS_URL) {
    return jsonResponse({ ok: false, error: 'ANALYTICS_GAS_URL не налаштовано' }, 503);
  }
  const from = (url.searchParams.get('from') || '').trim();
  const to = (url.searchParams.get('to') || '').trim();
  const bureau = (url.searchParams.get('bureau') || '').trim();
  const refresh = url.searchParams.get('refresh') === '1' || Boolean(url.searchParams.get('t'));
  const cacheKey = `analytics2026:${from || 'all'}:${to || 'all'}:${bureau || 'all'}`;

  if (!refresh && env.PLANER_CACHE) {
    const cached = await env.PLANER_CACHE.get(cacheKey);
    if (cached) {
      try {
        return jsonResponse(JSON.parse(cached), 200, { 'X-Cache': 'HIT' });
      } catch (ignore) {}
    }
  }

  const upstreamParams = new URLSearchParams();
  if (from) upstreamParams.set('from', from);
  if (to) upstreamParams.set('to', to);
  if (bureau) upstreamParams.set('bureau', bureau);
  if (refresh) upstreamParams.set('t', String(Date.now()));
  const qs = upstreamParams.toString();
  const upstreamUrl = qs ? `${env.ANALYTICS_GAS_URL}${env.ANALYTICS_GAS_URL.includes('?') ? '&' : '?'}${qs}` : env.ANALYTICS_GAS_URL;

  const resp = await fetch(upstreamUrl, {
    method: 'GET',
    redirect: 'follow',
    signal: AbortSignal.timeout(25000)
  });
  if (!resp.ok) {
    return jsonResponse({ ok: false, error: `Помилка upstream аналітики: HTTP ${resp.status}` }, 502);
  }
  const text = await resp.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return jsonResponse({ ok: false, error: 'Некоректна JSON-відповідь від сервісу аналітики' }, 502);
  }
  if (!data || typeof data !== 'object' || !data.bvpd) {
    return jsonResponse({ ok: false, error: 'Отримано неповну структуру даних аналітики' }, 502);
  }

  if (env.PLANER_CACHE) {
    try {
      await env.PLANER_CACHE.put(cacheKey, JSON.stringify(data), { expirationTtl: 600 });
    } catch (ignore) {}
  }

  return jsonResponse(data, 200, { 'X-Cache': 'MISS' });
}

async function handleNakaz10Cases(request, url, env) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }
  const isAdm = isActorAdmin(actor);

  if (request.method === 'GET') {
    const reqStaffId = (url.searchParams.get('staffId') || '').trim();
    const effStaffId = (isAdm && reqStaffId) ? reqStaffId : actor.staff.id;
    const [res, delRes] = await env.DB.batch([
      env.DB.prepare(
        "SELECT id, staff_id, bureau_id, client_pib, kias_number, updated_at, payload_json FROM nakaz10_cases WHERE staff_id = ? AND deleted_at = '' ORDER BY updated_at DESC LIMIT 500"
      ).bind(effStaffId),
      env.DB.prepare(
        "SELECT id, deleted_at FROM nakaz10_cases WHERE staff_id = ? AND deleted_at <> '' ORDER BY deleted_at DESC LIMIT 200"
      ).bind(effStaffId)
    ]);

    const cases = [];
    for (const r of (res.results || [])) {
      try {
        const parsed = JSON.parse(r.payload_json || '{}');
        cases.push({
          id: r.id,
          updatedAt: r.updated_at || new Date().toISOString(),
          data: parsed
        });
      } catch (ignore) {}
    }
    const deletedIds = {};
    for (const d of (delRes.results || [])) {
      if (d.id) deletedIds[d.id] = d.deleted_at;
    }
    return jsonResponse({ ok: true, storage: 'd1', cases, deletedIds });
  }

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (contentLength > MAX_API_BODY) return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_API_BODY) {
    return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch (e) {
    return jsonResponse({ ok: false, error: 'Invalid JSON' }, 400);
  }
  if (!body || typeof body !== 'object') return jsonResponse({ ok: false, error: 'Invalid payload' }, 400);

  const reqStaffId = String(body.staffId || '').trim();
  const effStaffId = (isAdm && reqStaffId) ? reqStaffId : actor.staff.id;
  const effBureauId = String(body.bureauId || actor.staff.bureau_id || '').trim();
  const action = String(body.action || '');

  const upsertSql = `INSERT INTO nakaz10_cases (id, staff_id, bureau_id, client_pib, kias_number, updated_at, deleted_at, payload_json)
    VALUES (?, ?, ?, ?, ?, ?, '', ?)
    ON CONFLICT(id) DO UPDATE SET
      bureau_id = excluded.bureau_id,
      client_pib = excluded.client_pib,
      kias_number = excluded.kias_number,
      updated_at = excluded.updated_at,
      deleted_at = '',
      payload_json = excluded.payload_json
    WHERE nakaz10_cases.staff_id = excluded.staff_id`;

  if (action === 'upsert') {
    const item = body.caseItem || {};
    const caseId = String(item.id || '').trim();
    if (!caseId || !item.data || typeof item.data !== 'object') {
      return jsonResponse({ ok: false, error: 'Некоректні дані справи' }, 400);
    }
    const existingOwner = await env.DB.prepare('SELECT staff_id FROM nakaz10_cases WHERE id = ? LIMIT 1').bind(caseId).first();
    if (existingOwner && existingOwner.staff_id !== effStaffId && !isAdm) {
      return jsonResponse({ ok: false, error: 'Заборонено змінювати справу іншого працівника' }, 403);
    }
    const targetOwnerId = existingOwner && isAdm ? existingOwner.staff_id : effStaffId;
    const updatedAt = String(item.updatedAt || new Date().toISOString());
    const clientPib = String(item.data.clientPib || '').slice(0, 240);
    const kiasNum = String(item.data.kiasNumber || '').slice(0, 120);
    await env.DB.prepare(upsertSql).bind(
      caseId, targetOwnerId, effBureauId, clientPib, kiasNum, updatedAt, JSON.stringify(item.data)
    ).run();
    return jsonResponse({ ok: true, id: caseId, updatedAt });
  }

  if (action === 'syncBatch') {
    const rawList = Array.isArray(body.cases) ? body.cases : [];
    const list = rawList.slice(0, 200);
    const batchSql = `INSERT INTO nakaz10_cases (id, staff_id, bureau_id, client_pib, kias_number, updated_at, deleted_at, payload_json)
      VALUES (?, ?, ?, ?, ?, ?, '', ?)
      ON CONFLICT(id) DO UPDATE SET
        bureau_id = excluded.bureau_id,
        client_pib = excluded.client_pib,
        kias_number = excluded.kias_number,
        updated_at = excluded.updated_at,
        deleted_at = '',
        payload_json = excluded.payload_json
      WHERE excluded.updated_at >= nakaz10_cases.updated_at
        AND (nakaz10_cases.deleted_at = '' OR excluded.updated_at > nakaz10_cases.deleted_at)
        AND nakaz10_cases.staff_id = excluded.staff_id`;
    const stmts = [];
    for (const item of list) {
      if (!item || !item.id || !item.data || typeof item.data !== 'object') continue;
      const updatedAt = String(item.updatedAt || new Date().toISOString());
      const clientPib = String(item.data.clientPib || '').slice(0, 240);
      const kiasNum = String(item.data.kiasNumber || '').slice(0, 120);
      stmts.push(
        env.DB.prepare(batchSql).bind(
          String(item.id), effStaffId, effBureauId, clientPib, kiasNum, updatedAt, JSON.stringify(item.data)
        )
      );
    }
    if (stmts.length) {
      await env.DB.batch(stmts);
      await Promise.all([bumpVersion(env, VER_KEY_CLIENTS), bumpVersion(env, VER_KEY_CORE)]);
    }
    return jsonResponse({ ok: true, synced: stmts.length, remaining: Math.max(0, rawList.length - list.length) });
  }

  if (action === 'delete') {
    const delId = String(body.id || '').trim();
    if (!delId) return jsonResponse({ ok: false, error: 'Не вказано id справи' }, 400);
    const nowIso = new Date().toISOString();
    const res = await env.DB.prepare(
      `INSERT INTO nakaz10_cases (id, staff_id, bureau_id, client_pib, kias_number, updated_at, deleted_at, payload_json)
       VALUES (?, ?, ?, '', '', ?, ?, '{}')
       ON CONFLICT(id) DO UPDATE SET
         deleted_at = excluded.deleted_at,
         updated_at = excluded.updated_at,
         payload_json = '{}'
       WHERE nakaz10_cases.staff_id = excluded.staff_id`
    ).bind(delId, effStaffId, effBureauId, nowIso, nowIso).run();
    await logAudit(env, actor, 'delete', 'Nakaz10Cases', delId, `Видалено справу Досьє (${delId})`);
    return jsonResponse({ ok: true, id: delId, deletedAt: nowIso, deleted: Boolean(res?.meta?.changes) });
  }

  return jsonResponse({ ok: false, error: `Невідома дія для nakaz10/cases: ${action}` }, 400);
}

async function handleClientsMeta(request, url, env) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }
  const meta = await readClientsMeta(env, actor);
  return jsonResponse({ ok: true, meta });
}

async function handleClientsList(request, url, env) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }

  const q = String(url.searchParams.get('q') || '').trim();
  const bureau = String(url.searchParams.get('bureau') || 'ALL').trim() || 'ALL';
  const category = String(url.searchParams.get('category') || 'ALL').trim() || 'ALL';
  const onlyMine = url.searchParams.get('onlyMine') === '1' || url.searchParams.get('onlyMine') === 'true';
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50));
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);

  const whereClauses = [];
  const binds = [];

  if (bureau !== 'ALL') {
    whereClauses.push(
      '(c.bureau_id = ? OR EXISTS (SELECT 1 FROM client_cases cc WHERE cc.client_id = c.id AND (cc.bureau_id = ? OR cc.auth_bureau_id = ?)))'
    );
    binds.push(bureau, bureau, bureau);
  }

  if (category !== 'ALL') {
    if (category === '__EMPTY__') {
      whereClauses.push("c.category = ''");
    } else {
      whereClauses.push('c.category = ?');
      binds.push(normalizeClientCategoryServer(category));
    }
  }

  if (onlyMine && actor.staff.id) {
    const uid = actor.staff.id;
    whereClauses.push(
      '(c.staff_id = ? OR c.created_by = ? OR EXISTS (SELECT 1 FROM client_cases cc WHERE cc.client_id = c.id AND (cc.staff_id = ? OR cc.created_by = ? OR cc.auth_staff_id = ?)))'
    );
    binds.push(uid, uid, uid, uid, uid);
  }

  const tokens = tokenizeSearchQuery(q);
  for (const tok of tokens) {
    const likePat = `%${escapeLike(tok)}%`;
    const tokDigits = extractPhoneDigits(tok);
    if (tokDigits.length >= 3) {
      const digitPat = `%${escapeLike(tokDigits)}%`;
      whereClauses.push(
        "(c.search_text LIKE ? ESCAPE '\\' OR c.phone_digits LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM client_cases cc WHERE cc.client_id = c.id AND cc.search_text LIKE ? ESCAPE '\\'))"
      );
      binds.push(likePat, digitPat, likePat);
    } else {
      whereClauses.push(
        "(c.search_text LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM client_cases cc WHERE cc.client_id = c.id AND cc.search_text LIKE ? ESCAPE '\\'))"
      );
      binds.push(likePat, likePat);
    }
  }

  const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const dataSql = `SELECT c.*, (SELECT COUNT(*) FROM client_cases cc WHERE cc.client_id = c.id) AS cases_count, (SELECT COUNT(DISTINCT cc2.client_id) FROM client_cases cc2 WHERE cc2.representative_client_id = c.id) AS represented_count FROM clients c ${whereSql} ORDER BY c.sort_name ASC, c.id ASC LIMIT ? OFFSET ?`;

  const stmts = [
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM clients'),
    env.DB.prepare(dataSql).bind(...binds, limit, offset)
  ];
  if (whereClauses.length) {
    stmts.push(env.DB.prepare(`SELECT COUNT(*) AS cnt FROM clients c ${whereSql}`).bind(...binds));
  }

  const resList = await env.DB.batch(stmts);
  const totalAll = Number(resList[0]?.results?.[0]?.cnt || 0);
  const items = (resList[1]?.results || []).map(mapClientRow);
  const total = whereClauses.length ? Number(resList[2]?.results?.[0]?.cnt || 0) : totalAll;

  return jsonResponse({
    ok: true,
    items,
    total,
    totalAll,
    hasMore: offset + items.length < total
  });
}

async function handleCasesList(request, url, env) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }

  const q = String(url.searchParams.get('q') || '').trim();
  const bureau = String(url.searchParams.get('bureau') || 'ALL').trim() || 'ALL';
  const status = String(url.searchParams.get('status') || 'ALL').trim() || 'ALL';
  const assigned = String(url.searchParams.get('assigned') || 'ALL').trim() || 'ALL';
  const year = String(url.searchParams.get('year') || 'ALL').trim() || 'ALL';
  const lawCategory = String(url.searchParams.get('lawCategory') || 'ALL').trim() || 'ALL';
  const intakeChannel = String(url.searchParams.get('intakeChannel') || 'ALL').trim() || 'ALL';
  const onlyMine = url.searchParams.get('onlyMine') === '1' || url.searchParams.get('onlyMine') === 'true';
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50));
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);

  const whereClauses = [];
  const binds = [];

  if (bureau !== 'ALL') {
    whereClauses.push("(cc.bureau_id = ? OR cc.auth_bureau_id = ? OR (cc.bureau_id = '' AND cc.auth_bureau_id = '' AND c.bureau_id = ?))");
    binds.push(bureau, bureau, bureau);
  }

  if (status !== 'ALL') {
    whereClauses.push('cc.status = ?');
    binds.push(status);
  }

  if (assigned !== 'ALL') {
    whereClauses.push('cc.assigned_type = ?');
    binds.push(normalizeAssignedTypeServer(assigned));
  }

  if (year !== 'ALL') {
    whereClauses.push('cc.case_year = ?');
    binds.push(year);
  }

  if (lawCategory === '__EMPTY__') {
    whereClauses.push("TRIM(cc.law_category) = ''");
  } else if (lawCategory !== 'ALL') {
    whereClauses.push('cc.law_category = ?');
    binds.push(lawCategory);
  }

  if (intakeChannel === '__EMPTY__') {
    whereClauses.push("TRIM(cc.intake_channel) = ''");
  } else if (intakeChannel !== 'ALL') {
    whereClauses.push('cc.intake_channel = ?');
    binds.push(normalizeIntakeChannelServer(intakeChannel));
  }

  if (onlyMine && actor.staff.id) {
    const uid = actor.staff.id;
    whereClauses.push('(cc.staff_id = ? OR cc.created_by = ? OR cc.auth_staff_id = ?)');
    binds.push(uid, uid, uid);
  }

  const tokens = tokenizeSearchQuery(q);
  let staffList = null;
  if (tokens.length) {
    const sRes = await env.DB.prepare('SELECT id, full_name FROM staff').all();
    staffList = (sRes.results || []).map((s) => ({
      id: String(s.id || ''),
      nameLower: String(s.full_name || '').toLowerCase()
    }));
  }

  for (const tok of tokens) {
    const likePat = `%${escapeLike(tok)}%`;
    const parts = ["cc.search_text LIKE ? ESCAPE '\\'", "c.search_text LIKE ? ESCAPE '\\'"];
    binds.push(likePat, likePat);

    const tokDigits = extractPhoneDigits(tok);
    if (tokDigits.length >= 3) {
      parts.push("c.phone_digits LIKE ? ESCAPE '\\'");
      binds.push(`%${escapeLike(tokDigits)}%`);
    }

    if (staffList) {
      const matchedStaffIds = staffList.filter((s) => s.nameLower.includes(tok)).map((s) => s.id).filter(Boolean);
      if (matchedStaffIds.length) {
        const placeholders = matchedStaffIds.map(() => '?').join(',');
        parts.push(`cc.staff_id IN (${placeholders})`);
        parts.push(`cc.auth_staff_id IN (${placeholders})`);
        binds.push(...matchedStaffIds, ...matchedStaffIds);
      }
    }
    whereClauses.push(`(${parts.join(' OR ')})`);
  }

  const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const dataSql = `SELECT cc.*, c.full_name AS client_full_name, c.phone AS client_phone, c.bureau_id AS client_bureau_id FROM client_cases cc LEFT JOIN clients c ON c.id = cc.client_id ${whereSql} ORDER BY cc.created_at DESC, cc.updated_at DESC, cc.id DESC LIMIT ? OFFSET ?`;

  const stmts = [
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM client_cases'),
    env.DB.prepare(dataSql).bind(...binds, limit, offset)
  ];
  if (whereClauses.length) {
    stmts.push(env.DB.prepare(`SELECT COUNT(*) AS cnt FROM client_cases cc LEFT JOIN clients c ON c.id = cc.client_id ${whereSql}`).bind(...binds));
  }

  const resList = await env.DB.batch(stmts);
  const totalAll = Number(resList[0]?.results?.[0]?.cnt || 0);
  const items = (resList[1]?.results || []).map(mapClientCaseRow);
  const total = whereClauses.length ? Number(resList[2]?.results?.[0]?.cnt || 0) : totalAll;

  return jsonResponse({
    ok: true,
    items,
    total,
    totalAll,
    hasMore: offset + items.length < total
  });
}

async function handleClientsSearch(request, url, env) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }

  const mode = String(url.searchParams.get('mode') || 'quick').trim();
  const includeCases = url.searchParams.get('includeCases') === '1' || url.searchParams.get('includeCases') === 'true';

  if (mode === 'duplicates') {
    const qName = String(url.searchParams.get('full_name') || url.searchParams.get('name') || '').trim().toLowerCase();
    const qPhoneTail9 = extractPhoneTail9(url.searchParams.get('phone') || '');
    const qRnokpp = String(url.searchParams.get('rnokpp') || '').replace(/\D/g, '');
    const excludeId = String(url.searchParams.get('excludeId') || '').trim();

    const stmts = [];
    const tags = [];
    if (qRnokpp.length >= 10) {
      stmts.push(env.DB.prepare('SELECT * FROM clients WHERE rnokpp = ? LIMIT 10').bind(qRnokpp));
      tags.push('РНОКПП');
    }
    if (qPhoneTail9.length === 9) {
      stmts.push(env.DB.prepare('SELECT * FROM clients WHERE phone_tail9 = ? LIMIT 10').bind(qPhoneTail9));
      tags.push('Телефон');
    }
    if (qName.length >= 4) {
      stmts.push(env.DB.prepare('SELECT * FROM clients WHERE full_name_lower = ? LIMIT 10').bind(qName));
      tags.push('ПІБ');
    }

    if (!stmts.length) {
      return jsonResponse({ ok: true, matches: [] });
    }

    const resList = await env.DB.batch(stmts);
    const byId = new Map();
    resList.forEach((res, idx) => {
      const reason = tags[idx];
      for (const r of (res.results || [])) {
        if (!r || !r.id || (excludeId && r.id === excludeId)) continue;
        let entry = byId.get(r.id);
        if (!entry) {
          entry = { client: mapClientRow(r), reasons: [] };
          byId.set(r.id, entry);
        }
        if (!entry.reasons.includes(reason)) {
          entry.reasons.push(reason);
        }
      }
    });

    const matches = Array.from(byId.values());
    if (includeCases && matches.length) {
      const targetIds = matches.slice(0, 5).map((m) => m.client.id);
      const placeholders = targetIds.map(() => '?').join(',');
      const ccRes = await env.DB.prepare(
        `SELECT * FROM client_cases WHERE client_id IN (${placeholders}) ORDER BY created_at DESC, updated_at DESC`
      ).bind(...targetIds).all();
      const casesMap = new Map();
      for (const cc of (ccRes.results || [])) {
        if (!casesMap.has(cc.client_id)) casesMap.set(cc.client_id, []);
        casesMap.get(cc.client_id).push(mapClientCaseRow(cc));
      }
      matches.forEach((m) => {
        m.cases = casesMap.get(m.client.id) || [];
      });
    }

    return jsonResponse({ ok: true, matches });
  }

  const q = String(url.searchParams.get('q') || '').trim();
  const limit = Math.min(20, Math.max(1, Number(url.searchParams.get('limit')) || 8));

  if (!q) {
    const recentRes = await env.DB.prepare('SELECT * FROM clients ORDER BY updated_at DESC, sort_name ASC LIMIT ?').bind(limit).all();
    return jsonResponse({
      ok: true,
      clients: (recentRes.results || []).map(mapClientRow),
      cases: []
    });
  }

  const tokens = tokenizeSearchQuery(q);
  const clWhere = [];
  const clBinds = [];
  const ccWhere = [];
  const ccBinds = [];

  for (const tok of tokens) {
    const likePat = `%${escapeLike(tok)}%`;
    const tokDigits = extractPhoneDigits(tok);
    if (tokDigits.length >= 3) {
      const digitPat = `%${escapeLike(tokDigits)}%`;
      clWhere.push("(search_text LIKE ? ESCAPE '\\' OR phone_digits LIKE ? ESCAPE '\\')");
      clBinds.push(likePat, digitPat);
    } else {
      clWhere.push("search_text LIKE ? ESCAPE '\\'");
      clBinds.push(likePat);
    }
    ccWhere.push("(cc.search_text LIKE ? ESCAPE '\\' OR c.search_text LIKE ? ESCAPE '\\')");
    ccBinds.push(likePat, likePat);
  }

  const stmts = [
    env.DB.prepare(`SELECT * FROM clients WHERE ${clWhere.join(' AND ')} ORDER BY sort_name ASC LIMIT ?`).bind(...clBinds, limit)
  ];
  if (includeCases) {
    stmts.push(
      env.DB.prepare(
        `SELECT cc.*, c.full_name AS client_full_name, c.phone AS client_phone FROM client_cases cc LEFT JOIN clients c ON c.id = cc.client_id WHERE ${ccWhere.join(' AND ')} ORDER BY cc.created_at DESC, cc.updated_at DESC LIMIT ?`
      ).bind(...ccBinds, limit)
    );
  }

  const resList = await env.DB.batch(stmts);
  return jsonResponse({
    ok: true,
    clients: (resList[0]?.results || []).map(mapClientRow),
    cases: includeCases ? (resList[1]?.results || []).map(mapClientCaseRow) : []
  });
}

async function handleCaseFind(request, url, env) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }

  const id = String(url.searchParams.get('id') || '').trim();
  const kias = String(url.searchParams.get('kias') || '').trim();
  const clientId = String(url.searchParams.get('clientId') || '').trim();
  const title = String(url.searchParams.get('title') || '').trim();

  let row = null;
  if (id) {
    row = await env.DB.prepare('SELECT * FROM client_cases WHERE id = ? LIMIT 1').bind(id).first();
  }
  if (!row && kias) {
    const kLower = kias.toLowerCase();
    const res = await env.DB.prepare(
      clientId
        ? 'SELECT * FROM client_cases WHERE client_id = ? AND kias_number = ? LIMIT 1'
        : 'SELECT * FROM client_cases WHERE kias_number = ? LIMIT 1'
    ).bind(...(clientId ? [clientId, kias] : [kias])).first();
    if (res) {
      row = res;
    } else {
      const likePat = `%${escapeLike(kLower)}%`;
      const candRes = await env.DB.prepare(
        clientId
          ? "SELECT * FROM client_cases WHERE client_id = ? AND search_text LIKE ? ESCAPE '\\' LIMIT 20"
          : "SELECT * FROM client_cases WHERE search_text LIKE ? ESCAPE '\\' LIMIT 20"
      ).bind(...(clientId ? [clientId, likePat] : [likePat])).all();
      row = (candRes.results || []).find((cc) => String(cc.kias_number || '').trim().toLowerCase() === kLower) || null;
    }
  }
  if (!row && clientId && title) {
    const titleLower = title.toLowerCase();
    const candRes = await env.DB.prepare('SELECT * FROM client_cases WHERE client_id = ? ORDER BY updated_at DESC LIMIT 50').bind(clientId).all();
    row = (candRes.results || []).find((cc) => String(cc.case_title || '').trim().toLowerCase() === titleLower) || null;
  }

  if (!row) {
    return jsonResponse({ ok: true, caseItem: null, client: null });
  }
  const clRow = row.client_id
    ? await env.DB.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(row.client_id).first()
    : null;
  return jsonResponse({
    ok: true,
    caseItem: mapClientCaseRow(row),
    client: clRow ? mapClientRow(clRow) : null
  });
}

async function handleClientById(request, url, env, clientId) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }
  const [clRow, ccRes, repCasesRes] = await Promise.all([
    env.DB.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(clientId).first(),
    env.DB.prepare('SELECT * FROM client_cases WHERE client_id = ? ORDER BY created_at DESC, updated_at DESC, id DESC').bind(clientId).all(),
    env.DB.prepare(
      `SELECT cc.*, c.full_name AS client_full_name, c.phone AS client_phone, c.email AS client_email, c.address AS client_address, c.bureau_id AS client_bureau_id
       FROM client_cases cc
       LEFT JOIN clients c ON c.id = cc.client_id
       WHERE cc.representative_client_id = ?
       ORDER BY cc.created_at DESC, cc.updated_at DESC, cc.id DESC`
    ).bind(clientId).all()
  ]);
  if (!clRow) {
    return jsonResponse({ ok: false, error: 'Клієнта не знайдено' }, 404);
  }
  const mappedCases = (ccRes.results || []).map(mapClientCaseRow);
  const mappedRepCases = (repCasesRes.results || []).map(mapClientCaseRow);
  const latestCaseWithRep = mappedCases.find((c) => c.representative_client_id && c.representative_type);
  let latestRepresentative = null;
  if (latestCaseWithRep) {
    const repRow = await env.DB.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(latestCaseWithRep.representative_client_id).first();
    if (repRow) {
      latestRepresentative = {
        client: mapClientRow(repRow),
        type: latestCaseWithRep.representative_type,
        basis: latestCaseWithRep.representative_basis || '',
        case_id: latestCaseWithRep.id,
        case_title: latestCaseWithRep.case_title || '',
        created_at: latestCaseWithRep.created_at || ''
      };
    }
  }
  const clientOut = mapClientRow(clRow);
  clientOut.cases_count = mappedCases.length;
  clientOut.represented_count = new Set(mappedRepCases.map((c) => c.client_id).filter(Boolean)).size;
  return jsonResponse({
    ok: true,
    client: clientOut,
    cases: mappedCases,
    representedCases: mappedRepCases,
    latestRepresentative
  });
}

async function handleCaseById(request, url, env, caseId) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }
  const ccRow = await env.DB.prepare('SELECT * FROM client_cases WHERE id = ? LIMIT 1').bind(caseId).first();
  if (!ccRow) {
    return jsonResponse({ ok: false, error: 'Справу не знайдено' }, 404);
  }
  const [clRow, repRow] = await Promise.all([
    ccRow.client_id
      ? env.DB.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(ccRow.client_id).first()
      : Promise.resolve(null),
    ccRow.representative_client_id
      ? env.DB.prepare('SELECT * FROM clients WHERE id = ? LIMIT 1').bind(ccRow.representative_client_id).first()
      : Promise.resolve(null)
  ]);
  return jsonResponse({
    ok: true,
    caseItem: mapClientCaseRow(ccRow),
    client: clRow ? mapClientRow(clRow) : null,
    representativeClient: repRow ? mapClientRow(repRow) : null
  });
}

// ============================================================================
// Standalone KIAS BI Analytics & Quality Control Module (isolated D1 tables)
// ============================================================================

const KIAS_PENDING_STATES = new Set([
  'Очікування документів від клієнта',
  'Встановлення належності клієнта до вразливої категорії',
  'Прийнято заяву про надання БВПД',
  'Прийнято рішення про надання БВПД (наказ)',
  'Належність клієнта до вразливої категорії підтверджено',
  'Надання консультації'
]);

const KIAS_VALID_PRELIM_TYPES = new Set([
  'Надано БППД',
  'Прийнято заяву про надання БВПД'
]);

const KIAS_CHAR_NEGATIVE_MARKERS = new Set([
  'Клієнт не належить до жодної з запропонованих категорій',
  'Клієнт не бажав надати інформацію',
  'Не зазначено в КІАС'
]);

const KIAS_CRITICAL_RULES = new Set([
  'char_contradiction',
  'char_not_specified',
  'char_refused_bvpd',
  'kias_service_empty',
  'kias_service_mismatch',
  'stuck_pending_30d'
]);

const KIAS_WARNING_RULES = new Set([
  'kias_service_summary_conflict',
  'char_summary_hint',
  'empty_summary',
  'stuck_pending_14d',
  'same_day_dup'
]);

function normalizeKiasPersonName(raw) {
  const cleaned = String(raw || '')
    .replace(/[’ʼ`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return { display: '', lower: '' };
  const lower = cleaned.toLowerCase();
  const isAllLower = cleaned === lower;
  const display = isAllLower
    ? lower.replace(/(^|[\s-])([а-яіїєґa-z])/g, (m, sep, ch) => sep + ch.toUpperCase())
    : cleaned;
  return { display, lower };
}

function extractKiasLinkInfo(rawHtmlOrUrl, directUuid) {
  const s = String(rawHtmlOrUrl || '').trim();
  let url = '';
  if (s) {
    const hrefMatch = s.match(/href\s*=\s*["']([^"']+)["']/i);
    url = hrefMatch ? hrefMatch[1].trim() : s;
  }
  if (url && !/^https:\/\/kias\.legalaid\.gov\.ua\//i.test(url)) {
    url = '';
  }
  let caseId = String(directUuid || '').trim();
  if (!caseId && url) {
    const idMatch = url.match(/caseId=([0-9a-f-]{16,})/i);
    if (idMatch) caseId = idMatch[1];
  }
  if (!url && caseId) {
    url = `https://kias.legalaid.gov.ua/CaseCard/ClientCaseGeneral?caseId=${encodeURIComponent(caseId)}`;
  }
  return { kiasCaseId: caseId, kiasUrl: url };
}

function normalizeKiasWrittenUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  return /^https:\/\/kias\.legalaid\.gov\.ua\//i.test(s) ? s : '';
}

function parseKiasIsoDate(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw > 1e11 ? raw : raw * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(d);
    }
  }
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const ua = s.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (ua) return `${ua[3]}-${ua[2]}-${ua[1]}`;
  return '';
}

function diffIsoDaysServer(fromIso, toIso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromIso) || !/^\d{4}-\d{2}-\d{2}$/.test(toIso)) return 0;
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.floor((b - a) / 86400000);
}

function evaluateKiasQuality(rec, todayIso) {
  const flags = [];
  const prelim = String(rec.preliminary_review_type || '').trim();
  const aid = String(rec.aid_type || '').trim();
  const state = String(rec.case_state || '').trim();
  const summary = String(rec.question_summary || '').trim();
  const summaryLower = summary.toLowerCase();
  const category = String(rec.question_category || '').trim();
  const categoryLower = category.toLowerCase();
  const rawChar = String(rec.client_characteristics || '').trim();
  const charTokens = rawChar.split(';').map((t) => t.trim()).filter(Boolean);

  // 1. Client characteristics checks (CRITICAL)
  if (!rawChar || charTokens.includes('Не зазначено в КІАС')) {
    flags.push('char_not_specified');
  }
  const hasNegChar = charTokens.some((t) => KIAS_CHAR_NEGATIVE_MARKERS.has(t));
  const hasPosChar = charTokens.some((t) => !KIAS_CHAR_NEGATIVE_MARKERS.has(t));
  if (charTokens.length > 1 && hasNegChar && hasPosChar) {
    flags.push('char_contradiction');
  }
  if (aid === 'БВПД' && charTokens.includes('Клієнт не бажав надати інформацію')) {
    flags.push('char_refused_bvpd');
  }

  // 2. KIAS service type («Вид послуги КІАС») checks (CRITICAL)
  if (!prelim || !aid || aid === 'Невідомо') {
    flags.push('kias_service_empty');
  } else if (!KIAS_VALID_PRELIM_TYPES.has(prelim)) {
    flags.push('kias_service_mismatch');
  } else if (prelim === 'Надано БППД' && (aid !== 'БППД' || state !== 'Надано БППД')) {
    flags.push('kias_service_mismatch');
  } else if (prelim === 'Прийнято заяву про надання БВПД' && (aid !== 'БВПД' || state === 'Надано БППД')) {
    flags.push('kias_service_mismatch');
  }

  // 3. Stuck pending state checks
  if (KIAS_PENDING_STATES.has(state) && rec.registered_at) {
    const ageDays = diffIsoDaysServer(rec.registered_at, todayIso);
    if (ageDays >= 30) {
      flags.push('stuck_pending_30d');
    } else if (ageDays >= 14) {
      flags.push('stuck_pending_14d');
    }
  }

  // 4. Semantic mismatch between Вид послуги КІАС and summary (WARNING)
  if (prelim === 'Надано БППД' && summaryLower) {
    if (/(представництв[а-яіїєґ']*\s+інтерес|захист[а-яіїєґ']*\s+інтерес|призначен[а-яіїєґ']*\s+адвокат|уповноважен[а-яіїєґ']*\s+працівник|складенн[а-яіїєґ']*\s+документів\s+процесуальн)/i.test(summaryLower)) {
      flags.push('kias_service_summary_conflict');
    }
  } else if (prelim === 'Прийнято заяву про надання БВПД' && summaryLower) {
    if (/^(роз['’]яснено|надано\s+(усну|письмову)?\s*консультац)/i.test(summaryLower) &&
        !/(представництв|складенн|позов|захист|заяв)/i.test(summaryLower)) {
      flags.push('kias_service_summary_conflict');
    }
  }

  // 5. Missed vulnerable characteristic hint in summary/category (WARNING)
  const combinedHintText = `${summaryLower} ${categoryLower}`;
  let hasCharHint = false;
  if (rawChar === 'Клієнт не належить до жодної з запропонованих категорій') {
    if (/(^|[^а-яіїєґa-z])(убд|впо)([^а-яіїєґa-z]|$)|(ветеран|військовослужб|учасник[а-яіїєґ']*\s+бойов|внутрішньо\s+переміщ|переселен|інвалід|мсек|домашн[а-яіїєґ']*\s+насильств|зникл[а-яіїєґ']*\s+безвісти|військовополон|загибл[а-яіїєґ']*\s+(захисн|військов))/i.test(combinedHintText)) {
      flags.push('char_summary_hint');
      hasCharHint = true;
    }
  }

  // 6. Empty / too short summary or empty category (WARNING)
  if (summary.length < 15 || !category) {
    flags.push('empty_summary');
  }

  // 7. Info: БВПД marked non-vulnerable (without explicit summary hint)
  if (aid === 'БВПД' && rawChar === 'Клієнт не належить до жодної з запропонованих категорій' && !hasCharHint) {
    flags.push('bvpd_no_char');
  }

  let hasCrit = false;
  let hasWarn = false;
  let issuesCount = 0;
  for (const fl of flags) {
    if (KIAS_CRITICAL_RULES.has(fl)) {
      hasCrit = true;
      issuesCount++;
    } else if (KIAS_WARNING_RULES.has(fl)) {
      hasWarn = true;
      issuesCount++;
    }
  }
  const severity = hasCrit ? 'critical' : (hasWarn ? 'warning' : (flags.length ? 'info' : 'ok'));
  return { flags, severity, issuesCount };
}

function getKiasScope(actor) {
  if (!actor || !actor.staff) return null;
  const isAdm = isActorAdmin(actor);
  const norm = normalizeKiasPersonName(actor.staff.full_name || '');
  return {
    isAdmin: isAdm,
    ownJuristLower: norm.lower,
    staff: actor.staff
  };
}

function buildKiasWhere(url, scope, options = {}) {
  const where = [];
  const binds = [];

  if (!scope.isAdmin) {
    where.push('r.jurist_name_lower = ?');
    binds.push(scope.ownJuristLower);
  } else {
    const jurist = String(url.searchParams.get('jurist') || 'ALL').trim();
    if (jurist && jurist !== 'ALL') {
      where.push('r.jurist_name_lower = ?');
      binds.push(normalizeKiasPersonName(jurist).lower);
    }
  }

  const year = String(url.searchParams.get('year') || 'ALL').trim();
  if (year && year !== 'ALL') {
    where.push('r.record_year = ?');
    binds.push(year);
  }

  const month = String(url.searchParams.get('month') || 'ALL').trim();
  if (month && month !== 'ALL') {
    if (/^\d{4}-\d{2}$/.test(month)) {
      where.push('r.record_month = ?');
      binds.push(month);
    } else if (/^\d{2}$/.test(month)) {
      where.push("substr(r.record_month, 6, 2) = ?");
      binds.push(month);
    }
  }

  if (scope.isAdmin) {
    const bureau = String(url.searchParams.get('bureau') || 'ALL').trim();
    if (bureau && bureau !== 'ALL') {
      if (bureau === '__NO_CENTRAL__') {
        where.push("r.bureau <> 'Центральний офіс'");
      } else {
        where.push('r.bureau = ?');
        binds.push(bureau);
      }
    }
  }

  const aidType = String(url.searchParams.get('aidType') || 'ALL').trim();
  if (aidType && aidType !== 'ALL') {
    where.push('r.aid_type = ?');
    binds.push(aidType);
  }

  const prelimType = String(url.searchParams.get('prelimType') || 'ALL').trim();
  if (prelimType && prelimType !== 'ALL') {
    if (prelimType === '__EMPTY__') {
      where.push("r.preliminary_review_type = ''");
    } else {
      where.push('r.preliminary_review_type = ?');
      binds.push(prelimType);
    }
  }

  const state = String(url.searchParams.get('state') || 'ALL').trim();
  if (state && state !== 'ALL') {
    where.push('r.case_state = ?');
    binds.push(state);
  }

  const category = String(url.searchParams.get('category') || 'ALL').trim();
  if (category && category !== 'ALL') {
    if (category === '__EMPTY__') {
      where.push("r.question_category = ''");
    } else {
      where.push('r.question_category = ?');
      binds.push(category);
    }
  }

  if (!options.skipExtraFilters) {
    const reviewStatus = String(url.searchParams.get('reviewStatus') || 'ALL').trim();
    if (reviewStatus && reviewStatus !== 'ALL') {
      if (reviewStatus === 'open') {
        where.push("r.review_status IN ('', 'needs_fix')");
      } else if (reviewStatus === 'empty') {
        where.push("r.review_status = ''");
      } else {
        where.push('r.review_status = ?');
        binds.push(reviewStatus);
      }
    }

    const severity = String(url.searchParams.get('severity') || 'ALL').trim();
    if (severity && severity !== 'ALL') {
      if (severity === 'issues') {
        where.push("r.quality_severity IN ('critical', 'warning')");
      } else {
        where.push('r.quality_severity = ?');
        binds.push(severity);
      }
    }

    const rule = String(url.searchParams.get('rule') || 'ALL').trim();
    if (rule && rule !== 'ALL') {
      if (rule === 'ALL_ISSUES') {
        where.push("r.quality_severity IN ('critical', 'warning')");
      } else if (rule === 'critical' || rule === 'warning' || rule === 'info') {
        where.push('r.quality_severity = ?');
        binds.push(rule);
      } else {
        where.push("(',' || r.quality_flags || ',') LIKE ? ESCAPE '\\'");
        binds.push(`%,${escapeLike(rule)},%`);
      }
    }

    if (url.searchParams.get('onlyWritten') === '1') {
      where.push("r.written_file_url <> ''");
    }
    if (url.searchParams.get('onlyRemote') === '1') {
      where.push("r.consultation_unit <> ''");
    }
    if (url.searchParams.get('onlyChanged') === '1') {
      where.push("r.prev_case_state <> ''");
    }

    const q = String(url.searchParams.get('q') || '').trim();
    for (const tok of tokenizeSearchQuery(q)) {
      where.push("r.search_text LIKE ? ESCAPE '\\'");
      binds.push(`%${escapeLike(tok)}%`);
    }
  }

  return {
    whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '',
    binds
  };
}

function mapKiasRecordRow(r) {
  if (!r) return null;
  return {
    registration_number: r.registration_number || '',
    registered_at: r.registered_at || '',
    record_year: r.record_year || '',
    record_month: r.record_month || '',
    management: r.management || '',
    department: r.department || '',
    bureau: r.bureau || '',
    jurist_name: r.jurist_name || '',
    jurist_name_lower: r.jurist_name_lower || '',
    client_characteristics: r.client_characteristics || '',
    client_full_name: r.client_full_name || '',
    question_category: r.question_category || '',
    question_summary: r.question_summary || '',
    preliminary_review_type: r.preliminary_review_type || '',
    aid_type: r.aid_type || '',
    case_state: r.case_state || '',
    prev_case_state: r.prev_case_state || '',
    state_changed_at: r.state_changed_at || '',
    written_file_url: r.written_file_url || '',
    consultation_unit: r.consultation_unit || '',
    kias_case_id: r.kias_case_id || '',
    kias_url: r.kias_url || '',
    quality_flags: r.quality_flags ? String(r.quality_flags).split(',').filter(Boolean) : [],
    quality_severity: r.quality_severity || 'ok',
    issues_count: Number(r.issues_count) || 0,
    review_status: r.review_status || '',
    review_note: r.review_note || '',
    reviewed_by: r.reviewed_by || '',
    reviewed_at: r.reviewed_at || '',
    last_import_id: r.last_import_id || '',
    updated_at: r.updated_at || ''
  };
}

async function readKiasFilterOptions(env, scope, verKias) {
  const scopeKey = scope.isAdmin ? 'all' : `own:${scope.ownJuristLower}`;
  const memKey = `${verKias}:${scopeKey}`;
  const nowMs = Date.now();
  const cachedMem = MEM_CACHE.kiasOpts.get(memKey);
  if (cachedMem && (nowMs - cachedMem.ts < MEM_CACHE_TTL_MS * 5)) {
    return cachedMem.data;
  }

  const kvKey = `cache:kias_opts:${verKias}:all`;
  if (scope.isAdmin && env.PLANER_CACHE) {
    try {
      const kvVal = await env.PLANER_CACHE.get(kvKey, 'json');
      if (kvVal && kvVal.filterOptions) {
        memMapSet(MEM_CACHE.kiasOpts, memKey, { ts: nowMs, data: kvVal }, 30);
        return kvVal;
      }
    } catch (ignore) {}
  }

  const optWhereSql = scope.isAdmin ? '' : 'WHERE jurist_name_lower = ?';
  const optBinds = scope.isAdmin ? [] : [scope.ownJuristLower];
  const stmts = [
    env.DB.prepare(`SELECT DISTINCT record_year FROM kias_records ${optWhereSql} ORDER BY record_year DESC`).bind(...optBinds),
    env.DB.prepare(`SELECT DISTINCT bureau FROM kias_records ${optWhereSql} ORDER BY bureau ASC`).bind(...optBinds),
    env.DB.prepare(`SELECT DISTINCT case_state FROM kias_records ${optWhereSql} ORDER BY case_state ASC`).bind(...optBinds),
    env.DB.prepare(`SELECT DISTINCT question_category FROM kias_records ${optWhereSql} ORDER BY question_category ASC`).bind(...optBinds),
    env.DB.prepare(`SELECT DISTINCT preliminary_review_type FROM kias_records ${optWhereSql} ORDER BY preliminary_review_type ASC`).bind(...optBinds)
  ];
  if (scope.isAdmin) {
    stmts.push(
      env.DB.prepare('SELECT full_name FROM staff WHERE is_active = 1'),
      env.DB.prepare("SELECT DISTINCT jurist_name FROM kias_records WHERE jurist_name <> '' ORDER BY jurist_name ASC"),
      env.DB.prepare('SELECT * FROM kias_imports ORDER BY uploaded_at DESC LIMIT 12')
    );
  } else {
    stmts.push(
      env.DB.prepare('SELECT id, filename, uploaded_at, period_from, period_to FROM kias_imports ORDER BY uploaded_at DESC LIMIT 1')
    );
  }

  const res = await env.DB.batch(stmts);
  let i = 0;
  const years = (res[i++]?.results || []).map((r) => r.record_year).filter(Boolean);
  const bureaus = (res[i++]?.results || []).map((r) => r.bureau).filter(Boolean);
  const states = (res[i++]?.results || []).map((r) => r.case_state).filter(Boolean);
  const categories = (res[i++]?.results || []).map((r) => r.question_category).filter(Boolean);
  const prelimTypes = (res[i++]?.results || []).map((r) => r.preliminary_review_type);

  let jurists = [];
  let imports = [];
  let activeStaffList = [];
  if (scope.isAdmin) {
    activeStaffList = (res[i++]?.results || []).map((s) => normalizeKiasPersonName(s.full_name).lower).filter(Boolean);
    jurists = (res[i++]?.results || []).map((r) => r.jurist_name).filter(Boolean);
    imports = res[i++]?.results || [];
  } else {
    imports = res[i++]?.results || [];
  }

  const data = {
    filterOptions: { years, bureaus, states, categories, prelimTypes, jurists },
    imports,
    activeStaffList
  };
  memMapSet(MEM_CACHE.kiasOpts, memKey, { ts: nowMs, data }, 30);
  if (scope.isAdmin && env.PLANER_CACHE) {
    try {
      await env.PLANER_CACHE.put(kvKey, JSON.stringify(data), { expirationTtl: KIAS_KV_CACHE_TTL_SEC });
    } catch (ignore) {}
  }
  return data;
}

async function handleKiasSummary(request, url, env) {
  const actor = await resolveAccessActor(request, env);
  const scope = getKiasScope(actor);
  if (!scope) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }

  const verKias = await getSingleVersion(env, VER_KEY_KIAS);
  const sigPairs = [];
  for (const [k, v] of Array.from(url.searchParams.entries()).sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))) {
    if (!v || v === 'ALL' || k === '_' || k === 't' || k === 'nocache') continue;
    sigPairs.push(`${k}=${v}`);
  }
  const filterSig = sigPairs.join('&');
  const scopeKey = scope.isAdmin ? 'all' : `own:${scope.ownJuristLower}`;
  const cacheKey = `${verKias}:${scopeKey}:${filterSig}`;
  const nowMs = Date.now();

  const memHit = MEM_CACHE.kiasSummary.get(cacheKey);
  if (memHit && (nowMs - memHit.ts < MEM_CACHE_TTL_MS * 5)) {
    return jsonResponse(memHit.payload);
  }

  const isLowCardAdmin = scope.isAdmin && (filterSig === '' || /^year=[^&]*$/.test(filterSig));
  const kvKey = `cache:kias_sum:${cacheKey}`;
  if (isLowCardAdmin && env.PLANER_CACHE) {
    try {
      const kvVal = await env.PLANER_CACHE.get(kvKey, 'json');
      if (kvVal && kvVal.ok) {
        memMapSet(MEM_CACHE.kiasSummary, cacheKey, { ts: nowMs, payload: kvVal }, 50);
        return jsonResponse(kvVal);
      }
    } catch (ignore) {}
  }

  const { whereSql, binds } = buildKiasWhere(url, scope, { skipExtraFilters: false });
  const optsData = await readKiasFilterOptions(env, scope, verKias);

  const stmts = [
    env.DB.prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN aid_type = 'БППД' THEN 1 ELSE 0 END) AS bppd,
         SUM(CASE WHEN aid_type = 'БВПД' THEN 1 ELSE 0 END) AS bvpd,
         SUM(CASE WHEN aid_type = '' OR aid_type = 'Невідомо' THEN 1 ELSE 0 END) AS unknown_aid,
         COUNT(DISTINCT NULLIF(client_full_name_lower, '')) AS unique_clients,
         SUM(CASE WHEN case_state LIKE '%відмову%' THEN 1 ELSE 0 END) AS refusals,
         SUM(CASE WHEN written_file_url <> '' THEN 1 ELSE 0 END) AS written_count,
         SUM(CASE WHEN consultation_unit <> '' THEN 1 ELSE 0 END) AS remote_count,
         SUM(CASE WHEN quality_severity = 'critical' THEN 1 ELSE 0 END) AS critical_count,
         SUM(CASE WHEN quality_severity = 'warning' THEN 1 ELSE 0 END) AS warning_count,
         SUM(CASE WHEN quality_severity = 'info' THEN 1 ELSE 0 END) AS info_count,
         SUM(CASE WHEN quality_severity IN ('critical', 'warning') AND review_status IN ('', 'needs_fix') THEN 1 ELSE 0 END) AS open_issues_count,
         SUM(CASE WHEN review_status = 'fixed_waiting_sync' THEN 1 ELSE 0 END) AS fixed_waiting_count,
         SUM(CASE WHEN prev_case_state <> '' THEN 1 ELSE 0 END) AS changed_count
       FROM kias_records r ${whereSql}`
    ).bind(...binds),
    env.DB.prepare(
      `SELECT record_month AS month,
         COUNT(*) AS total,
         SUM(CASE WHEN aid_type = 'БВПД' THEN 1 ELSE 0 END) AS bvpd,
         SUM(CASE WHEN aid_type = 'БППД' THEN 1 ELSE 0 END) AS bppd,
         SUM(CASE WHEN quality_severity IN ('critical', 'warning') THEN 1 ELSE 0 END) AS issues
       FROM kias_records r ${whereSql}
       GROUP BY record_month
       ORDER BY record_month ASC`
    ).bind(...binds),
    env.DB.prepare(
      `SELECT bureau,
         COUNT(*) AS total,
         SUM(CASE WHEN aid_type = 'БВПД' THEN 1 ELSE 0 END) AS bvpd,
         SUM(CASE WHEN aid_type = 'БППД' THEN 1 ELSE 0 END) AS bppd,
         SUM(CASE WHEN quality_severity IN ('critical', 'warning') THEN 1 ELSE 0 END) AS issues
       FROM kias_records r ${whereSql}
       GROUP BY bureau
       ORDER BY total DESC`
    ).bind(...binds),
    env.DB.prepare(
      `SELECT preliminary_review_type AS prelim, aid_type, COUNT(*) AS cnt
       FROM kias_records r ${whereSql}
       GROUP BY preliminary_review_type, aid_type
       ORDER BY cnt DESC`
    ).bind(...binds),
    env.DB.prepare(
      `SELECT case_state, COUNT(*) AS cnt
       FROM kias_records r ${whereSql}
       GROUP BY case_state
       ORDER BY cnt DESC`
    ).bind(...binds),
    env.DB.prepare(
      `SELECT question_category, COUNT(*) AS cnt
       FROM kias_records r ${whereSql}
       GROUP BY question_category
       ORDER BY cnt DESC
       LIMIT 25`
    ).bind(...binds),
    env.DB.prepare(
      `SELECT consultation_unit, COUNT(*) AS cnt
       FROM kias_records r ${whereSql ? `${whereSql} AND` : 'WHERE'} r.consultation_unit <> ''
       GROUP BY consultation_unit
       ORDER BY cnt DESC
       LIMIT 15`
    ).bind(...binds),
    env.DB.prepare(
      `SELECT client_characteristics, COUNT(*) AS cnt
       FROM kias_records r ${whereSql}
       GROUP BY client_characteristics`
    ).bind(...binds)
  ];

  if (scope.isAdmin) {
    stmts.push(
      env.DB.prepare(
        `SELECT jurist_name_lower,
           MAX(jurist_name) AS jurist_name,
           MAX(bureau) AS bureau,
           COUNT(*) AS total,
           SUM(CASE WHEN aid_type = 'БППД' THEN 1 ELSE 0 END) AS bppd,
           SUM(CASE WHEN aid_type = 'БВПД' THEN 1 ELSE 0 END) AS bvpd,
           SUM(CASE WHEN written_file_url <> '' THEN 1 ELSE 0 END) AS written,
           SUM(CASE WHEN case_state LIKE '%відмову%' THEN 1 ELSE 0 END) AS refusals,
           SUM(CASE WHEN quality_severity = 'critical' THEN 1 ELSE 0 END) AS critical_cnt,
           SUM(CASE WHEN quality_severity = 'warning' THEN 1 ELSE 0 END) AS warning_cnt,
           SUM(CASE WHEN quality_severity IN ('critical', 'warning') AND review_status IN ('', 'needs_fix') THEN 1 ELSE 0 END) AS open_issues
         FROM kias_records r ${whereSql}
         GROUP BY jurist_name_lower
         ORDER BY total DESC`
      ).bind(...binds)
    );
  }

  const res = await env.DB.batch(stmts);
  let i = 0;
  const totRow = res[i++]?.results?.[0] || {};
  const byMonth = res[i++]?.results || [];
  const byBureau = res[i++]?.results || [];
  const byPrelim = res[i++]?.results || [];
  const byState = res[i++]?.results || [];
  const byCategory = res[i++]?.results || [];
  const byRemoteUnit = res[i++]?.results || [];
  const rawChars = res[i++]?.results || [];

  const charTokenMap = new Map();
  for (const r of rawChars) {
    const cnt = Number(r.cnt) || 0;
    const rawStr = String(r.client_characteristics || '').trim();
    const parts = rawStr ? rawStr.split(';').map((t) => t.trim()).filter(Boolean) : ['(порожньо)'];
    for (const p of parts) {
      charTokenMap.set(p, (charTokenMap.get(p) || 0) + cnt);
    }
  }
  const byCharacteristics = Array.from(charTokenMap.entries())
    .map(([name, cnt]) => ({ name, cnt }))
    .sort((a, b) => b.cnt - a.cnt);

  let byJurist = [];
  if (scope.isAdmin) {
    const jRows = res[i++]?.results || [];
    const activeStaffSet = new Set(optsData.activeStaffList || []);
    byJurist = jRows.map((r) => ({
      jurist_name_lower: r.jurist_name_lower || '',
      jurist_name: r.jurist_name || '(не вказано)',
      bureau: r.bureau || '',
      total: Number(r.total) || 0,
      bppd: Number(r.bppd) || 0,
      bvpd: Number(r.bvpd) || 0,
      written: Number(r.written) || 0,
      refusals: Number(r.refusals) || 0,
      critical: Number(r.critical_cnt) || 0,
      warning: Number(r.warning_cnt) || 0,
      openIssues: Number(r.open_issues) || 0,
      isActiveStaff: activeStaffSet.has(r.jurist_name_lower || '')
    }));
  }

  const payload = {
    ok: true,
    scope: scope.isAdmin ? 'all' : 'own',
    ownJuristName: scope.staff.full_name || '',
    summary: {
      total: Number(totRow.total) || 0,
      bppd: Number(totRow.bppd) || 0,
      bvpd: Number(totRow.bvpd) || 0,
      unknownAid: Number(totRow.unknown_aid) || 0,
      uniqueClients: Number(totRow.unique_clients) || 0,
      refusals: Number(totRow.refusals) || 0,
      writtenCount: Number(totRow.written_count) || 0,
      remoteCount: Number(totRow.remote_count) || 0,
      criticalCount: Number(totRow.critical_count) || 0,
      warningCount: Number(totRow.warning_count) || 0,
      infoCount: Number(totRow.info_count) || 0,
      openIssuesCount: Number(totRow.open_issues_count) || 0,
      fixedWaitingCount: Number(totRow.fixed_waiting_count) || 0,
      changedCount: Number(totRow.changed_count) || 0,
      byMonth,
      byBureau,
      byPrelim,
      byState,
      byCategory,
      byRemoteUnit,
      byCharacteristics,
      byJurist
    },
    filterOptions: optsData.filterOptions,
    imports: optsData.imports
  };

  memMapSet(MEM_CACHE.kiasSummary, cacheKey, { ts: nowMs, payload }, 50);
  if (isLowCardAdmin && env.PLANER_CACHE) {
    try {
      await env.PLANER_CACHE.put(kvKey, JSON.stringify(payload), { expirationTtl: KIAS_KV_CACHE_TTL_SEC });
    } catch (ignore) {}
  }

  return jsonResponse(payload);
}

async function handleKiasQuality(request, url, env) {
  const actor = await resolveAccessActor(request, env);
  const scope = getKiasScope(actor);
  if (!scope) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }

  const verKias = await getSingleVersion(env, VER_KEY_KIAS);
  const qKey = `${verKias}:${scope.isAdmin ? 'all' : scope.ownJuristLower}:${url.search}`;
  const nowMs = Date.now();
  const cachedMem = MEM_CACHE.kiasQuality.get(qKey);
  if (cachedMem && (nowMs - cachedMem.ts < 300000)) {
    return jsonResponse(cachedMem.payload);
  }

  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 50));
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);

  const base = buildKiasWhere(url, scope, { skipExtraFilters: true });
  const baseWhere = base.whereSql;
  const baseBinds = base.binds;

  const filtered = buildKiasWhere(url, scope, { skipExtraFilters: false });
  let listWhere = filtered.whereSql;
  const listBinds = filtered.binds;
  const requestedRule = String(url.searchParams.get('rule') || 'ALL_ISSUES').trim();
  if (!requestedRule || requestedRule === 'ALL' || requestedRule === 'ALL_ISSUES') {
    const cond = "r.quality_severity IN ('critical', 'warning')";
    listWhere = listWhere ? `${listWhere} AND ${cond}` : `WHERE ${cond}`;
  }

  const countsSql = `
    SELECT
      SUM(CASE WHEN r.quality_severity IN ('critical', 'warning') THEN 1 ELSE 0 END) AS all_issues,
      SUM(CASE WHEN r.quality_severity = 'critical' THEN 1 ELSE 0 END) AS critical,
      SUM(CASE WHEN r.quality_severity = 'warning' THEN 1 ELSE 0 END) AS warning,
      SUM(CASE WHEN r.quality_severity = 'info' THEN 1 ELSE 0 END) AS info,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,char_contradiction,%' THEN 1 ELSE 0 END) AS char_contradiction,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,char_not_specified,%' THEN 1 ELSE 0 END) AS char_not_specified,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,char_refused_bvpd,%' THEN 1 ELSE 0 END) AS char_refused_bvpd,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,char_summary_hint,%' THEN 1 ELSE 0 END) AS char_summary_hint,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,bvpd_no_char,%' THEN 1 ELSE 0 END) AS bvpd_no_char,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,kias_service_empty,%' THEN 1 ELSE 0 END) AS kias_service_empty,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,kias_service_mismatch,%' THEN 1 ELSE 0 END) AS kias_service_mismatch,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,kias_service_summary_conflict,%' THEN 1 ELSE 0 END) AS kias_service_summary_conflict,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,stuck_pending_30d,%' THEN 1 ELSE 0 END) AS stuck_pending_30d,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,stuck_pending_14d,%' THEN 1 ELSE 0 END) AS stuck_pending_14d,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,empty_summary,%' THEN 1 ELSE 0 END) AS empty_summary,
      SUM(CASE WHEN (',' || r.quality_flags || ',') LIKE '%,same_day_dup,%' THEN 1 ELSE 0 END) AS same_day_dup,
      SUM(CASE WHEN r.quality_severity IN ('critical', 'warning') AND r.review_status IN ('', 'needs_fix') THEN 1 ELSE 0 END) AS open_cnt,
      SUM(CASE WHEN r.review_status = 'needs_fix' THEN 1 ELSE 0 END) AS needs_fix_cnt,
      SUM(CASE WHEN r.review_status = 'fixed_waiting_sync' THEN 1 ELSE 0 END) AS fixed_waiting_sync_cnt,
      SUM(CASE WHEN r.review_status = 'verified_ok' THEN 1 ELSE 0 END) AS verified_ok_cnt
    FROM kias_records r ${baseWhere}
  `;

  const res = await env.DB.batch([
    env.DB.prepare(countsSql).bind(...baseBinds),
    env.DB.prepare(
      `SELECT r.* FROM kias_records r ${listWhere}
       ORDER BY CASE r.quality_severity WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 WHEN 'info' THEN 2 ELSE 3 END ASC,
                r.registered_at DESC, r.registration_number DESC
       LIMIT ? OFFSET ?`
    ).bind(...listBinds, limit, offset),
    env.DB.prepare(`SELECT COUNT(*) AS cnt FROM kias_records r ${listWhere}`).bind(...listBinds)
  ]);

  const cRow = res[0]?.results?.[0] || {};
  const items = (res[1]?.results || []).map(mapKiasRecordRow);
  const total = Number(res[2]?.results?.[0]?.cnt || 0);

  const payload = {
    ok: true,
    scope: scope.isAdmin ? 'all' : 'own',
    ruleCounts: {
      ALL_ISSUES: Number(cRow.all_issues) || 0,
      critical: Number(cRow.critical) || 0,
      warning: Number(cRow.warning) || 0,
      info: Number(cRow.info) || 0,
      char_contradiction: Number(cRow.char_contradiction) || 0,
      char_not_specified: Number(cRow.char_not_specified) || 0,
      char_refused_bvpd: Number(cRow.char_refused_bvpd) || 0,
      char_summary_hint: Number(cRow.char_summary_hint) || 0,
      bvpd_no_char: Number(cRow.bvpd_no_char) || 0,
      kias_service_empty: Number(cRow.kias_service_empty) || 0,
      kias_service_mismatch: Number(cRow.kias_service_mismatch) || 0,
      kias_service_summary_conflict: Number(cRow.kias_service_summary_conflict) || 0,
      stuck_pending_30d: Number(cRow.stuck_pending_30d) || 0,
      stuck_pending_14d: Number(cRow.stuck_pending_14d) || 0,
      empty_summary: Number(cRow.empty_summary) || 0,
      same_day_dup: Number(cRow.same_day_dup) || 0,
      open: Number(cRow.open_cnt) || 0,
      needs_fix: Number(cRow.needs_fix_cnt) || 0,
      fixed_waiting_sync: Number(cRow.fixed_waiting_sync_cnt) || 0,
      verified_ok: Number(cRow.verified_ok_cnt) || 0
    },
    items,
    total,
    hasMore: offset + items.length < total
  };
  memMapSet(MEM_CACHE.kiasQuality, qKey, { ts: nowMs, payload }, 50);
  return jsonResponse(payload);
}

async function handleKiasRecords(request, url, env) {
  const actor = await resolveAccessActor(request, env);
  const scope = getKiasScope(actor);
  if (!scope) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }

  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 50));
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
  const { whereSql, binds } = buildKiasWhere(url, scope, { skipExtraFilters: false });
  const totalAllSql = scope.isAdmin
    ? env.DB.prepare('SELECT COUNT(*) AS cnt FROM kias_records')
    : env.DB.prepare('SELECT COUNT(*) AS cnt FROM kias_records WHERE jurist_name_lower = ?').bind(scope.ownJuristLower);

  const stmts = [
    totalAllSql,
    env.DB.prepare(
      `SELECT r.* FROM kias_records r ${whereSql} ORDER BY r.registered_at DESC, r.registration_number DESC LIMIT ? OFFSET ?`
    ).bind(...binds, limit, offset)
  ];
  if (whereSql) {
    stmts.push(env.DB.prepare(`SELECT COUNT(*) AS cnt FROM kias_records r ${whereSql}`).bind(...binds));
  }

  const res = await env.DB.batch(stmts);
  const totalAll = Number(res[0]?.results?.[0]?.cnt || 0);
  const items = (res[1]?.results || []).map(mapKiasRecordRow);
  const total = whereSql ? Number(res[2]?.results?.[0]?.cnt || 0) : totalAll;

  return jsonResponse({
    ok: true,
    scope: scope.isAdmin ? 'all' : 'own',
    items,
    total,
    totalAll,
    hasMore: offset + items.length < total
  });
}

async function handleKiasImportStart(request, env) {
  const actor = await resolveAccessActor(request, env);
  const scope = getKiasScope(actor);
  if (!scope) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }
  if (!scope.isAdmin) {
    return jsonResponse({ ok: false, error: 'Оновлення даних КІАС доступне лише адміністратору або В.о. начальника' }, 403);
  }

  let body;
  try { body = await request.json(); } catch { body = {}; }
  const now = kyivNow();
  const importId = `KIMP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const importMode = body.importMode === 'replace' ? 'replace' : 'upsert';
  const filename = String(body.filename || 'kias_export').slice(0, 200);
  const filtersJson = typeof body.filters === 'object' && body.filters ? JSON.stringify(body.filters) : '{}';
  const totalRows = Math.max(0, Number(body.totalRows) || 0);

  if (importMode === 'replace') {
    await env.DB.prepare('DELETE FROM kias_records').run();
    await bumpVersion(env, VER_KEY_KIAS);
  }

  await env.DB.prepare(
    `INSERT INTO kias_imports (
       id, filename, uploaded_by, uploaded_by_name, uploaded_at, import_mode, filters_json, total_rows,
       inserted_count, updated_count, fixed_issues_count, period_from, period_to
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, '', '')`
  ).bind(
    importId,
    filename,
    scope.staff.id || '',
    scope.staff.full_name || actor.email || '',
    now.iso,
    importMode,
    filtersJson,
    totalRows
  ).run();

  return jsonResponse({ ok: true, importId });
}

async function handleKiasImportBatch(request, env) {
  const actor = await resolveAccessActor(request, env);
  const scope = getKiasScope(actor);
  if (!scope) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }
  if (!scope.isAdmin) {
    return jsonResponse({ ok: false, error: 'Оновлення даних КІАС доступне лише адміністратору або В.о. начальника' }, 403);
  }

  let body;
  try { body = await request.json(); } catch { body = {}; }
  const importId = String(body.importId || '').trim();
  const rawRows = Array.isArray(body.rows) ? body.rows : [];
  if (!importId) return jsonResponse({ ok: false, error: 'Відсутній importId' }, 400);
  if (rawRows.length > 250) return jsonResponse({ ok: false, error: 'Максимум 250 записів у пакеті' }, 400);

  const now = kyivNow();
  const todayIso = now.date;

  const normalizedRows = [];
  const regNums = [];
  const seenInBatch = new Set();
  for (const r of rawRows) {
    if (!r || typeof r !== 'object') continue;
    const regNum = String(r.registration_number || r['Номер справи'] || '').trim();
    if (!regNum || seenInBatch.has(regNum)) continue;
    seenInBatch.add(regNum);

    const regDate = parseKiasIsoDate(r.registered_at ?? r['Дата справи']);
    const recYear = regDate ? regDate.slice(0, 4) : '';
    const recMonth = regDate ? regDate.slice(0, 7) : '';
    const jurNorm = normalizeKiasPersonName(r.jurist_name || r['Юрист'] || '');
    const clientNorm = normalizeKiasPersonName(r.client_full_name || r['ПІБ клієнта'] || '');
    const linkInfo = extractKiasLinkInfo(r.kias_url || r.case_link_html || r['Відкрити в КІАС'] || '', r.kias_case_id);
    const writtenUrl = normalizeKiasWrittenUrl(r.written_file_url || r['Файл письмової консультації'] || '');
    const item = {
      registration_number: regNum,
      registered_at: regDate,
      record_year: recYear,
      record_month: recMonth,
      management: String(r.management || r['Управління'] || '').trim(),
      department: String(r.department || r['Відділ'] || '').trim(),
      bureau: String(r.bureau || r['Бюро'] || '').trim(),
      jurist_name: jurNorm.display,
      jurist_name_lower: jurNorm.lower,
      client_characteristics: String(r.client_characteristics || r['Додаткові характеристики клієнта'] || '').trim(),
      client_full_name: clientNorm.display,
      client_full_name_lower: clientNorm.lower,
      question_category: String(r.question_category || r['Категорія питання'] || '').trim(),
      question_summary: String(r.question_summary || r['Коротка суть питання'] || '').trim(),
      preliminary_review_type: String(r.preliminary_review_type || r.preliminary_review_type_name || r['Вид послуги КІАС'] || '').trim(),
      aid_type: String(r.aid_type || r['Вид послуги'] || '').trim(),
      case_state: String(r.case_state || r['Стан справи'] || '').trim(),
      written_file_url: writtenUrl,
      consultation_unit: String(r.consultation_unit || r['Дистанційний пункт доступу'] || '').trim(),
      kias_case_id: linkInfo.kiasCaseId,
      kias_url: linkInfo.kiasUrl
    };
    normalizedRows.push(item);
    regNums.push(regNum);
  }

  // Fetch existing rows in sub-chunks of 60 (respect D1 bind param limit)
  const existingMap = new Map();
  for (let i = 0; i < regNums.length; i += 60) {
    const chunk = regNums.slice(i, i + 60);
    const placeholders = chunk.map(() => '?').join(',');
    const exRes = await env.DB.prepare(
      `SELECT registration_number, case_state, prev_case_state, state_changed_at, quality_severity, issues_count, review_status, review_note, reviewed_by, reviewed_at
       FROM kias_records WHERE registration_number IN (${placeholders})`
    ).bind(...chunk).all();
    for (const ex of (exRes.results || [])) {
      existingMap.set(ex.registration_number, ex);
    }
  }

  let insertedCount = 0;
  let updatedCount = 0;
  let fixedIssuesCount = 0;
  const stmts = [];

  for (const item of normalizedRows) {
    const qEval = evaluateKiasQuality(item, todayIso);
    const ex = existingMap.get(item.registration_number);

    let prevCaseState = '';
    let stateChangedAt = '';
    let reviewStatus = '';
    let reviewNote = '';
    let reviewedBy = '';
    let reviewedAt = '';

    if (ex) {
      updatedCount++;
      if (ex.case_state && ex.case_state !== item.case_state) {
        prevCaseState = ex.case_state;
        stateChangedAt = now.iso;
      } else {
        prevCaseState = ex.prev_case_state || '';
        stateChangedAt = ex.state_changed_at || '';
      }
      reviewStatus = ex.review_status || '';
      reviewNote = ex.review_note || '';
      reviewedBy = ex.reviewed_by || '';
      reviewedAt = ex.reviewed_at || '';

      const hadProblem = ex.quality_severity === 'critical' || ex.quality_severity === 'warning';
      const nowClean = qEval.severity === 'ok' || qEval.severity === 'info';
      if (hadProblem && nowClean) {
        fixedIssuesCount++;
        if (reviewStatus === 'fixed_waiting_sync' || reviewStatus === 'needs_fix') {
          reviewStatus = 'verified_ok';
          reviewedAt = now.iso;
        }
      }
    } else {
      insertedCount++;
    }

    const searchText = [
      item.registration_number,
      item.registered_at,
      item.bureau,
      item.jurist_name,
      item.client_full_name,
      item.client_characteristics,
      item.question_category,
      item.question_summary,
      item.preliminary_review_type,
      item.aid_type,
      item.case_state,
      item.consultation_unit
    ].join(' ').toLowerCase();

    stmts.push(
      env.DB.prepare(
        `INSERT INTO kias_records (
           registration_number, registered_at, record_year, record_month,
           management, department, bureau, jurist_name, jurist_name_lower,
           client_characteristics, client_full_name, client_full_name_lower,
           question_category, question_summary, preliminary_review_type, aid_type, case_state,
           prev_case_state, state_changed_at, written_file_url, consultation_unit,
           kias_case_id, kias_url, quality_flags, quality_severity, issues_count,
           review_status, review_note, reviewed_by, reviewed_at, last_import_id, updated_at, search_text
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(registration_number) DO UPDATE SET
           registered_at=excluded.registered_at, record_year=excluded.record_year, record_month=excluded.record_month,
           management=excluded.management, department=excluded.department, bureau=excluded.bureau,
           jurist_name=excluded.jurist_name, jurist_name_lower=excluded.jurist_name_lower,
           client_characteristics=excluded.client_characteristics, client_full_name=excluded.client_full_name,
           client_full_name_lower=excluded.client_full_name_lower,
           question_category=excluded.question_category, question_summary=excluded.question_summary,
           preliminary_review_type=excluded.preliminary_review_type, aid_type=excluded.aid_type,
           case_state=excluded.case_state, prev_case_state=excluded.prev_case_state, state_changed_at=excluded.state_changed_at,
           written_file_url=excluded.written_file_url, consultation_unit=excluded.consultation_unit,
           kias_case_id=excluded.kias_case_id, kias_url=excluded.kias_url,
           quality_flags=excluded.quality_flags, quality_severity=excluded.quality_severity, issues_count=excluded.issues_count,
           review_status=excluded.review_status, review_note=excluded.review_note,
           reviewed_by=excluded.reviewed_by, reviewed_at=excluded.reviewed_at,
           last_import_id=excluded.last_import_id, updated_at=excluded.updated_at, search_text=excluded.search_text`
      ).bind(
        item.registration_number, item.registered_at, item.record_year, item.record_month,
        item.management, item.department, item.bureau, item.jurist_name, item.jurist_name_lower,
        item.client_characteristics, item.client_full_name, item.client_full_name_lower,
        item.question_category, item.question_summary, item.preliminary_review_type, item.aid_type, item.case_state,
        prevCaseState, stateChangedAt, item.written_file_url, item.consultation_unit,
        item.kias_case_id, item.kias_url, qEval.flags.join(','), qEval.severity, qEval.issuesCount,
        reviewStatus, reviewNote, reviewedBy, reviewedAt, importId, now.iso, searchText
      )
    );
  }

  for (let i = 0; i < stmts.length; i += 50) {
    await env.DB.batch(stmts.slice(i, i + 50));
  }

  return jsonResponse({
    ok: true,
    processed: normalizedRows.length,
    insertedCount,
    updatedCount,
    fixedIssuesCount
  });
}

async function handleKiasImportFinalize(request, env) {
  const actor = await resolveAccessActor(request, env);
  const scope = getKiasScope(actor);
  if (!scope) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }
  if (!scope.isAdmin) {
    return jsonResponse({ ok: false, error: 'Оновлення даних КІАС доступне лише адміністратору або В.о. начальника' }, 403);
  }

  let body;
  try { body = await request.json(); } catch { body = {}; }
  const importId = String(body.importId || '').trim();
  if (!importId) return jsonResponse({ ok: false, error: 'Відсутній importId' }, 400);

  const totalRows = Math.max(0, Number(body.totalRows) || 0);
  const insertedCount = Math.max(0, Number(body.insertedCount) || 0);
  const updatedCount = Math.max(0, Number(body.updatedCount) || 0);
  const fixedIssuesCount = Math.max(0, Number(body.fixedIssuesCount) || 0);

  // Flag same-day duplicate submissions in SQL using idx_kias_dup (scoped to rows from this import)
  await env.DB.prepare(
    `UPDATE kias_records
     SET quality_flags = CASE WHEN quality_flags = '' THEN 'same_day_dup' ELSE quality_flags || ',same_day_dup' END,
         quality_severity = CASE WHEN quality_severity = 'critical' THEN 'critical' ELSE 'warning' END,
         issues_count = issues_count + 1
     WHERE last_import_id = ?
       AND client_full_name_lower <> ''
       AND (',' || quality_flags || ',') NOT LIKE '%,same_day_dup,%'
       AND EXISTS (
         SELECT 1 FROM kias_records k2
         WHERE k2.registered_at = kias_records.registered_at
           AND k2.client_full_name_lower = kias_records.client_full_name_lower
           AND k2.aid_type = kias_records.aid_type
           AND k2.question_category = kias_records.question_category
           AND k2.registration_number <> kias_records.registration_number
       )`
  ).bind(importId).run();

  const statsRes = await env.DB.prepare(
    `SELECT
       MIN(NULLIF(registered_at, '')) AS min_d,
       MAX(NULLIF(registered_at, '')) AS max_d,
       SUM(CASE WHEN (',' || quality_flags || ',') LIKE '%,same_day_dup,%' THEN 1 ELSE 0 END) AS dup_cnt
     FROM kias_records
     WHERE last_import_id = ?`
  ).bind(importId).first();

  const pRow = statsRes || {};
  const periodFrom = pRow.min_d || '';
  const periodTo = pRow.max_d || '';
  const sameDayDupRows = Number(pRow.dup_cnt || 0);

  await env.DB.prepare(
    `UPDATE kias_imports
     SET total_rows = ?, inserted_count = ?, updated_count = ?, fixed_issues_count = ?, period_from = ?, period_to = ?
     WHERE id = ?`
  ).bind(totalRows, insertedCount, updatedCount, fixedIssuesCount, periodFrom, periodTo, importId).run();

  const impRow = await env.DB.prepare('SELECT * FROM kias_imports WHERE id = ? LIMIT 1').bind(importId).first();
  await Promise.all([bumpVersion(env, VER_KEY_KIAS), bumpVersion(env, VER_KEY_CORE)]);
  await logAudit(
    env,
    actor,
    'kias_import',
    'KiasAnalytics',
    importId,
    `Імпорт КІАС (${impRow?.filename || ''}): всього ${totalRows}, додано ${insertedCount}, оновлено ${updatedCount}, виправлено ${fixedIssuesCount}`
  );

  return jsonResponse({
    ok: true,
    importRecord: impRow || null,
    sameDayDupRows
  });
}

async function handleKiasReview(request, env) {
  const actor = await resolveAccessActor(request, env);
  const scope = getKiasScope(actor);
  if (!scope) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }

  let body;
  try { body = await request.json(); } catch { body = {}; }
  const regNum = String(body.registration_number || '').trim();
  const reviewStatus = String(body.review_status || '').trim();
  const reviewNote = String(body.review_note ?? '').trim().slice(0, 600);
  if (!regNum) return jsonResponse({ ok: false, error: 'Відсутній номер справи КІАС' }, 400);

  const existing = await env.DB.prepare('SELECT * FROM kias_records WHERE registration_number = ? LIMIT 1').bind(regNum).first();
  if (!existing) return jsonResponse({ ok: false, error: 'Запис КІАС не знайдено' }, 404);

  if (!scope.isAdmin) {
    if (existing.jurist_name_lower !== scope.ownJuristLower) {
      return jsonResponse({ ok: false, error: 'Можна позначати лише власні справи КІАС' }, 403);
    }
    if (reviewStatus !== '' && reviewStatus !== 'fixed_waiting_sync') {
      return jsonResponse({ ok: false, error: 'Неприпустимий статус перевірки для користувача' }, 403);
    }
  } else {
    if (!['', 'needs_fix', 'fixed_waiting_sync', 'verified_ok'].includes(reviewStatus)) {
      return jsonResponse({ ok: false, error: 'Невірний статус перевірки' }, 400);
    }
  }

  const now = kyivNow();
  const reviewedBy = scope.staff.full_name || scope.staff.id || '';
  await env.DB.prepare(
    'UPDATE kias_records SET review_status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE registration_number = ?'
  ).bind(reviewStatus, reviewNote, reviewedBy, now.iso, regNum).run();
  await bumpVersion(env, VER_KEY_KIAS);

  const updated = await env.DB.prepare('SELECT * FROM kias_records WHERE registration_number = ? LIMIT 1').bind(regNum).first();
  return jsonResponse({ ok: true, record: mapKiasRecordRow(updated) });
}

const AI_PROVIDERS = ['gemini', 'claude', 'openai'];
const AI_DEFAULT_MODELS = {
  gemini: 'gemini-4-hydrogen',
  claude: 'claude-sonnet-5-5',
  openai: 'gpt-6.2-sol'
};

function normalizeAiProvider(provider) {
  const p = String(provider || 'gemini').trim().toLowerCase();
  return AI_PROVIDERS.includes(p) ? p : '';
}

function validateAiModelId(model) {
  const m = String(model || '').trim();
  return /^[a-zA-Z0-9._:/-]{2,120}$/.test(m) ? m : '';
}

function resolveSharedAiKey(env, provider) {
  if (provider === 'gemini') return String(env.GEMINI_API_KEY || '').trim();
  if (provider === 'claude') return String(env.ANTHROPIC_API_KEY || '').trim();
  if (provider === 'openai') return String(env.OPENAI_API_KEY || '').trim();
  return '';
}

function resolveEffectiveAiKey(env, provider, keyMode, personalKey) {
  const mode = String(keyMode || '').trim().toLowerCase();
  const cleanPersonal = String(personalKey || '').trim();
  const cleanShared = resolveSharedAiKey(env, provider);

  if (mode === 'personal') {
    return { apiKey: cleanPersonal, usedShared: false };
  }
  if (mode === 'shared') {
    return { apiKey: cleanShared, usedShared: Boolean(cleanShared) };
  }
  if (cleanPersonal) {
    return { apiKey: cleanPersonal, usedShared: false };
  }
  return { apiKey: cleanShared, usedShared: Boolean(cleanShared) };
}

function sanitizeAiErrorMessage(rawMessage, provider, apiKey) {
  let msg = String(rawMessage || '').trim();
  if (apiKey && msg) {
    msg = msg.split(apiKey).join('[KEY]');
  }
  const lower = msg.toLowerCase();
  if (lower.includes('api key not valid') || lower.includes('invalid x-api-key') || lower.includes('incorrect api key') || lower.includes('invalid_api_key') || lower.includes('authentication_error')) {
    return `Недійсний API-ключ для ${provider === 'claude' ? 'Claude' : provider === 'openai' ? 'ChatGPT (OpenAI)' : 'Gemini'}. Перевірте ключ у «Налаштуваннях ШІ».`;
  }
  if (lower.includes('quota') || lower.includes('rate limit') || lower.includes('insufficient_quota') || lower.includes('credit balance')) {
    return `Перевищено квоту або вичерпано баланс для обраного ключа (${provider}).`;
  }
  return msg || 'Помилка зовнішнього сервісу ШІ.';
}

async function handleAiStatus(request, env) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }
  return jsonResponse({
    ok: true,
    sharedKeys: {
      gemini: Boolean(resolveSharedAiKey(env, 'gemini')),
      claude: Boolean(resolveSharedAiKey(env, 'claude')),
      openai: Boolean(resolveSharedAiKey(env, 'openai'))
    },
    defaults: {
      provider: 'gemini',
      models: AI_DEFAULT_MODELS
    }
  });
}

async function fetchProviderModels(provider, apiKey) {
  if (provider === 'gemini') {
    const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey }
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(sanitizeAiErrorMessage(data?.error?.message || `HTTP ${resp.status}`, provider, apiKey));
    }
    const list = Array.isArray(data?.models) ? data.models : [];
    return list
      .filter((m) => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => {
        const id = String(m?.name || '').replace(/^models\//, '').trim();
        return { id, label: String(m?.displayName || id).trim() || id };
      })
      .filter((m) => m.id && !/(embedding|aqa|imagen|veo|tts|robotics|computer-use|-image\b|image-preview|nano-banana|deep-research)/i.test(m.id))
      .sort((a, b) => {
        const score = (id) => {
          if (/^gemini-4/i.test(id)) return 400;
          if (/^gemini-3\.8/i.test(id)) return 380;
          if (/^gemini-3/i.test(id)) return 300;
          if (/^gemini-2\.5/i.test(id)) return 250;
          if (/^gemini-2/i.test(id)) return 200;
          return 100;
        };
        const diff = score(b.id) - score(a.id);
        return diff !== 0 ? diff : b.id.localeCompare(a.id);
      });
  }

  if (provider === 'claude') {
    const resp = await fetch('https://api.anthropic.com/v1/models?limit=100', {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      }
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(sanitizeAiErrorMessage(data?.error?.message || `HTTP ${resp.status}`, provider, apiKey));
    }
    const list = Array.isArray(data?.data) ? data.data : [];
    return list
      .map((m) => ({
        id: String(m?.id || '').trim(),
        label: String(m?.display_name || m?.id || '').trim()
      }))
      .filter((m) => m.id);
  }

  const resp = await fetch('https://api.openai.com/v1/models', {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${apiKey}`
    }
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(sanitizeAiErrorMessage(data?.error?.message || `HTTP ${resp.status}`, provider, apiKey));
  }
  const list = Array.isArray(data?.data) ? data.data : [];
  return list
    .filter((m) => {
      const id = String(m?.id || '');
      return /^(gpt-|o1|o3|o4|chatgpt-)/i.test(id) &&
        !/(embedding|whisper|tts|dall-e|moderation|audio|realtime|transcribe|image|sora|search|instruct|babbage|davinci)/i.test(id);
    })
    .sort((a, b) => Number(b?.created || 0) - Number(a?.created || 0) || String(b?.id || '').localeCompare(String(a?.id || '')))
    .map((m) => {
      const id = String(m.id).trim();
      return { id, label: id };
    });
}

async function handleAiModels(request, env) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }

  let body;
  try { body = await request.json(); } catch { body = {}; }
  const provider = normalizeAiProvider(body?.provider);
  if (!provider) {
    return jsonResponse({ ok: false, error: 'Невідомий провайдер ШІ.' }, 400);
  }

  const { apiKey, usedShared } = resolveEffectiveAiKey(env, provider, body?.keyMode, body?.apiKey);
  if (!apiKey) {
    return jsonResponse({
      ok: false,
      code: 'NO_API_KEY',
      error: `Не вказано API-ключ для ${provider === 'claude' ? 'Claude' : provider === 'openai' ? 'ChatGPT (OpenAI)' : 'Gemini'}.`
    }, 400);
  }

  try {
    const models = await fetchProviderModels(provider, apiKey);
    return jsonResponse({
      ok: true,
      provider,
      keySource: usedShared ? 'shared' : 'personal',
      models
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: sanitizeAiErrorMessage(err?.message || String(err), provider, apiKey)
    }, 502);
  }
}

async function callUpstreamAi({ provider, model, apiKey, prompt, systemInstruction }) {
  if (provider === 'gemini') {
    const cleanModel = model.replace(/^models\//, '');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`;
    const payload = {
      contents: [{ parts: [{ text: prompt }] }]
    };
    if (systemInstruction) {
      payload.systemInstruction = { parts: [{ text: systemInstruction }] };
    }
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(payload)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const err = new Error(sanitizeAiErrorMessage(data?.error?.message || `Помилка Gemini: ${resp.status}`, provider, apiKey));
      err.status = resp.status;
      throw err;
    }
    const parts = data?.candidates?.[0]?.content?.parts;
    return Array.isArray(parts) ? parts.map((p) => p?.text || '').join('') : '';
  }

  if (provider === 'claude') {
    const payload = {
      model,
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }]
    };
    if (systemInstruction) {
      payload.system = systemInstruction;
    }
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(payload)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const err = new Error(sanitizeAiErrorMessage(data?.error?.message || `Помилка Claude: ${resp.status}`, provider, apiKey));
      err.status = resp.status;
      throw err;
    }
    const content = Array.isArray(data?.content) ? data.content : [];
    return content
      .filter((blk) => blk?.type === 'text' && blk?.text)
      .map((blk) => blk.text)
      .join('\n');
  }

  const sendOpenAi = async (sysRole, useLegacyMaxTokens) => {
    const messages = [];
    if (systemInstruction) messages.push({ role: sysRole, content: systemInstruction });
    messages.push({ role: 'user', content: prompt });
    const body = { model, messages };
    if (useLegacyMaxTokens) body.max_tokens = 4096;
    else body.max_completion_tokens = 4096;

    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    });
    const data = await resp.json().catch(() => ({}));
    return { resp, data };
  };

  let sysRole = 'system';
  let useLegacyMax = false;
  let attempt = await sendOpenAi(sysRole, useLegacyMax);
  if (!attempt.resp.ok && attempt.resp.status === 400) {
    const msg = String(attempt.data?.error?.message || '').toLowerCase();
    let changed = false;
    if (msg.includes('max_completion_tokens')) {
      useLegacyMax = true;
      changed = true;
    }
    if (msg.includes('role') && msg.includes('system')) {
      sysRole = 'developer';
      changed = true;
    }
    if (changed) {
      attempt = await sendOpenAi(sysRole, useLegacyMax);
    }
  }

  if (!attempt.resp.ok) {
    const err = new Error(sanitizeAiErrorMessage(attempt.data?.error?.message || `Помилка OpenAI: ${attempt.resp.status}`, provider, apiKey));
    err.status = attempt.resp.status;
    throw err;
  }
  const msgContent = attempt.data?.choices?.[0]?.message?.content;
  if (Array.isArray(msgContent)) {
    return msgContent.map((p) => p?.text || '').join('');
  }
  return String(msgContent || '');
}

async function handleAiGenerate(request, env) {
  const actor = await resolveAccessActor(request, env);
  if (!actor || !actor.staff) {
    return jsonResponse({ ok: false, error: 'Потрібна авторизація', authRequired: true }, 401);
  }

  let body;
  try { body = await request.json(); } catch { body = {}; }

  const provider = normalizeAiProvider(body?.provider);
  if (!provider) {
    return jsonResponse({ ok: false, error: 'Невідомий провайдер ШІ.' }, 400);
  }

  const rawModel = String(body?.model || '').trim() || AI_DEFAULT_MODELS[provider];
  const model = validateAiModelId(rawModel);
  if (!model) {
    return jsonResponse({ ok: false, error: 'Некоректний ідентифікатор моделі ШІ.' }, 400);
  }

  const prompt = String(body?.prompt || '').trim();
  const systemInstruction = String(body?.systemInstruction || '').trim();
  if (!prompt) {
    return jsonResponse({ ok: false, error: 'Порожній текст запиту.' }, 400);
  }
  if (prompt.length + systemInstruction.length > 40000) {
    return jsonResponse({ ok: false, error: 'Текст запиту занадто великий (максимум 40 000 символів).' }, 400);
  }

  const { apiKey, usedShared } = resolveEffectiveAiKey(env, provider, body?.keyMode, body?.apiKey);
  if (!apiKey) {
    return jsonResponse({
      ok: false,
      code: 'NO_API_KEY',
      error: `Не вказано API-ключ для ${provider === 'claude' ? 'Claude' : provider === 'openai' ? 'ChatGPT (OpenAI)' : 'Gemini'}.`
    }, 400);
  }

  try {
    const text = await callUpstreamAi({ provider, model, apiKey, prompt, systemInstruction });
    return jsonResponse({
      ok: true,
      text,
      provider,
      model,
      keySource: usedShared ? 'shared' : 'personal'
    });
  } catch (err) {
    const status = Number(err?.status) || 502;
    const httpStatus = (status >= 400 && status < 500) ? status : 502;
    return jsonResponse({
      ok: false,
      error: sanitizeAiErrorMessage(err?.message || String(err), provider, apiKey)
    }, httpStatus);
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/api/health') {
      const resp = jsonResponse({ ok: true, worker: 'planer-bpd', storage: 'd1' }, 200);
      return request.method === 'HEAD' ? new Response(null, { status: resp.status, headers: resp.headers }) : resp;
    }

    if (url.pathname === '/api/clients/meta') {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleClientsMeta(request, url, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/clients/search') {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleClientsSearch(request, url, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/clients') {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleClientsList(request, url, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname.startsWith('/api/clients/')) {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        const clientId = decodeURIComponent(url.pathname.slice('/api/clients/'.length)).replace(/\/+$/, '');
        if (!clientId || clientId.includes('/')) return jsonResponse({ ok: false, error: 'Not found' }, 404);
        return await handleClientById(request, url, env, clientId);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/cases/find') {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleCaseFind(request, url, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/cases') {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleCasesList(request, url, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname.startsWith('/api/cases/')) {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        const caseId = decodeURIComponent(url.pathname.slice('/api/cases/'.length)).replace(/\/+$/, '');
        if (!caseId || caseId.includes('/')) return jsonResponse({ ok: false, error: 'Not found' }, 404);
        return await handleCaseById(request, url, env, caseId);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/kias/summary') {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleKiasSummary(request, url, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/kias/quality') {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleKiasQuality(request, url, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/kias/records') {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleKiasRecords(request, url, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/kias/import/start') {
      try {
        if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleKiasImportStart(request, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/kias/import/batch') {
      try {
        if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleKiasImportBatch(request, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/kias/import/finalize') {
      try {
        if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleKiasImportFinalize(request, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/kias/review') {
      try {
        if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleKiasReview(request, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/analytics') {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleAnalyticsProxy(request, url, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/nakaz10/cases') {
      try {
        if (request.method === 'GET' || request.method === 'POST') {
          return await handleNakaz10Cases(request, url, env);
        }
        return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/ai/status') {
      try {
        if (request.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleAiStatus(request, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/ai/models') {
      try {
        if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleAiModels(request, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api/ai/generate') {
      try {
        if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
        return await handleAiGenerate(request, env);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname === '/api' || url.pathname === '/api/') {
      try {
        if (request.method === 'GET') {
          return await handleApiGet(request, url, env, ctx);
        }
        if (request.method === 'POST') {
          return await handleApiPost(request, env, ctx);
        }
        return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
      } catch (err) {
        return jsonResponse({ ok: false, error: err?.message || String(err) }, 500);
      }
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ ok: false, error: 'Not found' }, 404);
    }

    if (env.ASSETS) {
      const assetResp = await env.ASSETS.fetch(request);
      const headers = new Headers(assetResp.headers);
      if (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/version.json' || url.pathname.endsWith('.html')) {
        headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        headers.set('Pragma', 'no-cache');
      }
      applySecurityHeaders(headers);
      return new Response(assetResp.body, {
        status: assetResp.status,
        statusText: assetResp.statusText,
        headers
      });
    }

    return new Response('Not Found', { status: 404 });
  }
};
