/**
 * Cloudflare Worker: planer-bpd
 * Нативні Cloudflare Workers Static Assets + Cloudflare D1 API + Access SSO + Audit Log + бекап у Google Таблиці.
 */

const MAX_API_BODY = 524288; // 512 KB
const BLOCKING_STATUSES = new Set(['Відпустка', 'Лікарняний', 'Відрядження', 'Виїзний прийом', 'Правопросвітництво']);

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
    is_active: Boolean(r.is_active)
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
    client_phone: r.client_phone || '',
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

async function resolveAccessActor(request, env, fallbackActor = null) {
  const accessEmail = (request.headers.get('Cf-Access-Authenticated-User-Email') || '').trim().toLowerCase();
  if (accessEmail) {
    let st = await env.DB.prepare('SELECT * FROM staff WHERE LOWER(email) = ? LIMIT 1').bind(accessEmail).first();
    if (!st && accessEmail === 'visperin89@gmail.com') {
      st = await env.DB.prepare("SELECT * FROM staff WHERE id = 'S01' LIMIT 1").first();
    }
    return {
      email: accessEmail,
      staff: st ? mapStaffRow(st) : null,
      isOwner: accessEmail === 'visperin89@gmail.com'
    };
  }
  if (fallbackActor && fallbackActor.id) {
    return {
      email: String(fallbackActor.email || '').toLowerCase(),
      staff: {
        id: String(fallbackActor.id),
        full_name: String(fallbackActor.name || ''),
        email: String(fallbackActor.email || '')
      },
      isOwner: false
    };
  }
  return { email: '', staff: null, isOwner: false };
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
  const { date: today, time: nowTime } = kyivNow();
  const newlyOverdueRes = await env.DB.prepare(
    "SELECT * FROM tasks WHERE deadline <> '' AND (deadline < ? OR (deadline = ? AND deadline_time <> '' AND deadline_time < ?)) AND status NOT IN ('Виконано', 'Прострочено')"
  ).bind(today, today, nowTime).all();
  const newlyOverdue = newlyOverdueRes.results || [];

  await env.DB.batch([
    env.DB.prepare("UPDATE tasks SET status = 'Прострочено', overdue_notified = 1 WHERE deadline <> '' AND (deadline < ? OR (deadline = ? AND deadline_time <> '' AND deadline_time < ?)) AND status NOT IN ('Виконано', 'Прострочено')").bind(today, today, nowTime),
    env.DB.prepare("UPDATE directives SET status = 'Прострочено' WHERE deadline <> '' AND (deadline < ? OR (deadline = ? AND deadline_time <> '' AND deadline_time < ?)) AND status NOT IN ('Виконано', 'Прострочено')").bind(today, today, nowTime)
  ]);

  if (newlyOverdue.length) {
    const notifyWork = Promise.all(newlyOverdue.map((t) => notifyTelegramTaskOverdue(env, t)));
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(notifyWork);
    } else {
      await notifyWork;
    }
  }
}

async function readAllData(env) {
  const [bRes, sRes, tRes, dRes, aRes, avRes, logRes, clRes, ccRes] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM bureaus ORDER BY rowid'),
    env.DB.prepare('SELECT id, full_name, position, short_position, bureau_id, email, phone, role, telegram_chat_id, is_active FROM staff ORDER BY id'),
    env.DB.prepare('SELECT * FROM tasks ORDER BY created_at DESC'),
    env.DB.prepare('SELECT * FROM directives ORDER BY created_at DESC'),
    env.DB.prepare('SELECT * FROM appointments ORDER BY visit_date, visit_time'),
    env.DB.prepare('SELECT * FROM availability ORDER BY date, staff_id'),
    env.DB.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 120'),
    env.DB.prepare('SELECT * FROM clients ORDER BY updated_at DESC, full_name ASC'),
    env.DB.prepare('SELECT * FROM client_cases ORDER BY updated_at DESC, created_at DESC')
  ]);

  return {
    Bureaus: (bRes.results || []).map(mapBureauRow),
    Staff: (sRes.results || []).map(mapStaffRow),
    Tasks: tRes.results || [],
    Directives: dRes.results || [],
    Appointments: (aRes.results || []).map(mapAppointmentRow),
    Availability: avRes.results || [],
    RecurringTemplates: [],
    AuditLog: logRes.results || [],
    Clients: clRes.results || [],
    ClientCases: ccRes.results || []
  };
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
  const dur = Number(record.duration_min) || 30;
  const startMin = timeToMinutes(record.visit_time);
  const endMin = startMin + dur;
  if (endMin > 18 * 60) {
    return { ok: false, error: 'Тривалість прийому виходить за межі робочого часу (після 18:00)' };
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
    return { ok: true };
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
  }

  return { ok: true };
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
  const data = await readAllData(env);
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

async function handleApiGet(request, url, env, ctx) {
  const action = url.searchParams.get('action') || 'getAll';
  if (action === 'ping') {
    return jsonResponse({ ok: true, service: 'planer-bpd', storage: 'd1', timestamp: new Date().toISOString() });
  }

  if (action !== 'getAll' && action !== 'getSheet') {
    return jsonResponse({ ok: false, error: 'Invalid action' }, 400);
  }

  await recalculateOverdueInD1(env, ctx);
  const data = await readAllData(env);

  if (action === 'getSheet') {
    const sheet = url.searchParams.get('sheet');
    if (!sheet || !data[sheet]) return jsonResponse({ ok: false, error: 'Невідомий аркуш БД' }, 400);
    return jsonResponse({ ok: true, sheet, rows: data[sheet], storage: 'd1' });
  }

  const actor = await resolveAccessActor(request, env);
  return jsonResponse({
    ok: true,
    storage: 'd1',
    auth: {
      email: actor.email || '',
      staffId: actor.staff ? actor.staff.id : '',
      isOwner: Boolean(actor.isOwner)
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

  const actor = await resolveAccessActor(request, env, body.actor || null);
  const action = body.action;
  const sheet = body.sheet;
  const record = body.record || {};
  const now = kyivNow();

  if (action === 'verifyPin') {
    const st = await env.DB.prepare('SELECT id, full_name, email, pin_code FROM staff WHERE id = ?').bind(String(body.staffId || '')).first();
    if (!st) return jsonResponse({ ok: false, valid: false, error: 'Працівника не знайдено' }, 404);
    const valid = String(body.pin || '') === String(st.pin_code || '1111');
    if (valid) {
      await logAudit(env, { email: actor.email || st.email, staff: st }, 'login', 'Auth', st.id, `Вхід за PIN-кодом: ${st.full_name}`);
    }
    return jsonResponse({ ok: true, valid });
  }

  if (action === 'changePin') {
    const st = await env.DB.prepare('SELECT id, full_name, email, pin_code FROM staff WHERE id = ?').bind(String(body.staffId || '')).first();
    if (!st) return jsonResponse({ ok: false, error: 'Працівника не знайдено' }, 404);
    if (String(body.oldPin || '') !== String(st.pin_code || '1111')) {
      return jsonResponse({ ok: false, error: 'Невірний поточний PIN-код' }, 400);
    }
    const newPin = String(body.newPin || '').trim();
    if (!/^\d{4,8}$/.test(newPin)) {
      return jsonResponse({ ok: false, error: 'PIN-код має містити від 4 до 8 цифр' }, 400);
    }
    await env.DB.prepare('UPDATE staff SET pin_code = ? WHERE id = ?').bind(newPin, st.id).run();
    await logAudit(env, actor, 'change_pin', 'Auth', st.id, `Змінено PIN-код для ${st.full_name}`);
    return jsonResponse({ ok: true });
  }

  if (action === 'resetStaffPin') {
    const st = await env.DB.prepare('SELECT id, full_name FROM staff WHERE id = ?').bind(String(body.staffId || '')).first();
    if (!st) return jsonResponse({ ok: false, error: 'Працівника не знайдено' }, 404);
    await env.DB.prepare("UPDATE staff SET pin_code = '1111' WHERE id = ?").bind(st.id).run();
    await logAudit(env, actor, 'reset_pin', 'Staff', st.id, `Скинуто PIN на 1111 для ${st.full_name}`);
    return jsonResponse({ ok: true });
  }

  if (action === 'backupToSheets') {
    const res = await pushBackupToSheets(env);
    await logAudit(env, actor, 'backup', 'Backup', 'GAS', 'Виконано ручний бекап D1 у Google Таблиці');
    return jsonResponse({ ok: true, backedUpAt: now.iso, sheetsResult: res });
  }

  if (action === 'sendTestTelegram') {
    const sent = await sendTelegram(env, body.chatId, body.text || 'Тестове сповіщення від Робочого планера Одеського відділу БПД.');
    return jsonResponse({ ok: sent });
  }

  if (action === 'upsertAvailability') {
    const avId = record.id || `AV-${record.staff_id}-${record.date}`;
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
      String(record.staff_id || ''),
      String(record.date || ''),
      String(record.status || 'На робочому місці'),
      String(record.note || ''),
      String(record.time_from || ''),
      String(record.time_to || '')
    ).run();
    await logAudit(env, actor, 'upsert', 'Availability', avId, `${record.staff_id} на ${record.date}: ${record.status}`);
    return jsonResponse({ ok: true, record: Object.assign({}, record, { id: avId }) });
  }

  if (action === 'upsertAvailabilityRange') {
    const staffId = String(body.staff_id || '');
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
    await logAudit(env, actor, 'upsert_range', 'Availability', staffId, `${staffId} (${dFrom} – ${dTo}): ${body.status}`);
    return jsonResponse({ ok: true, count: createdRecords.length, records: createdRecords });
  }

  if (action === 'create' || action === 'update') {
    if (sheet === 'Appointments') {
      const check = await validateAppointmentInD1(env, record);
      if (!check.ok) return jsonResponse({ ok: false, error: check.error }, 400);
    }

    if (!record.id) {
      const prefixMap = { Bureaus: 'B', Staff: 'S', Tasks: 'TSK', Directives: 'DIR', Appointments: 'APT', RecurringTemplates: 'REC', Clients: 'CLN', ClientCases: 'CAS' };
      record.id = genServerId(prefixMap[sheet] || 'REC');
    }

    if (sheet === 'Bureaus') {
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
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'Staff') {
      const existing = await env.DB.prepare('SELECT pin_code FROM staff WHERE id = ?').bind(record.id).first();
      const pinCode = (record.reset_pin || !existing) ? '1111' : (existing.pin_code || '1111');
      await env.DB.prepare(
        `INSERT INTO staff (id, full_name, position, short_position, bureau_id, email, phone, role, telegram_chat_id, pin_code, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           full_name=excluded.full_name, position=excluded.position, short_position=excluded.short_position,
           bureau_id=excluded.bureau_id, email=excluded.email, phone=excluded.phone, role=excluded.role,
           telegram_chat_id=excluded.telegram_chat_id, pin_code=excluded.pin_code, is_active=excluded.is_active`
      ).bind(
        record.id, record.full_name || '', record.position || '', record.short_position || record.position || '',
        record.bureau_id || 'DEPT', record.email || '', record.phone || '', record.role || 'USER',
        String(record.telegram_chat_id || ''), pinCode, toBoolInt(record.is_active, 1)
      ).run();
      await logAudit(env, actor, action, 'Staff', record.id, `${action === 'create' ? 'Додано' : 'Оновлено'} працівника ${record.full_name}`);
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'Tasks') {
      if (!record.created_at) record.created_at = now.iso;
      if (record.status === 'Виконано' && !record.closed_at) record.closed_at = now.iso;
      const prevTask = await env.DB.prepare('SELECT status, overdue_notified FROM tasks WHERE id = ?').bind(record.id).first();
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
        record.id, record.created_at, record.author_id || '', record.bureau_id || '', record.assignee_id || '',
        record.title || '', record.description || '', record.priority || 'Звичайний', record.deadline || '',
        record.deadline_time || '', record.status || 'Нове', record.report_text || '', record.closed_at || '', nextOverdueNotified
      ).run();
      if (becameOverdue) ctx.waitUntil(notifyTelegramTaskOverdue(env, record));
      if (action === 'create' && !becameOverdue) ctx.waitUntil(notifyTelegramOnCreate(env, 'Tasks', record));
      await logAudit(env, actor, action, 'Tasks', record.id, `${action === 'create' ? 'Створено' : 'Оновлено'} завдання: ${record.title} (${record.status})`);
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'Directives') {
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
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'Appointments') {
      const existing = await env.DB.prepare('SELECT reminded_30m, visit_date, visit_time FROM appointments WHERE id = ?').bind(record.id).first();
      const timeChanged = !existing || existing.visit_date !== record.visit_date || existing.visit_time !== record.visit_time;
      const reminded = timeChanged ? 0 : (existing.reminded_30m || 0);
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
        toBoolInt(record.is_repeat, 0), record.status || 'Записаний', record.created_by || '', reminded
      ).run();
      await logAudit(env, actor, action, 'Appointments', record.id, `${action === 'create' ? 'Записано' : 'Оновлено'} ${record.client_name} на ${record.visit_date} ${record.visit_time} (${record.status})`);
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'RecurringTemplates') {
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
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'Clients') {
      if (!record.created_at) record.created_at = now.iso;
      record.updated_at = now.iso;
      await env.DB.prepare(
        `INSERT INTO clients (id, full_name, phone, email, address, passport_info, rnokpp, birth_date, category, bureau_id, staff_id, notes, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           full_name=excluded.full_name, phone=excluded.phone, email=excluded.email, address=excluded.address,
           passport_info=excluded.passport_info, rnokpp=excluded.rnokpp, birth_date=excluded.birth_date,
           category=excluded.category, bureau_id=excluded.bureau_id, staff_id=excluded.staff_id,
           notes=excluded.notes, updated_at=excluded.updated_at`
      ).bind(
        record.id, record.full_name || '', record.phone || '', record.email || '', record.address || '',
        record.passport_info || '', record.rnokpp || '', record.birth_date || '', record.category || '',
        record.bureau_id || '', record.staff_id || '', record.notes || '', record.created_by || '',
        record.created_at, record.updated_at
      ).run();
      await logAudit(env, actor, action, 'Clients', record.id, `${action === 'create' ? 'Додано' : 'Оновлено'} клієнта: ${record.full_name}`);
      return jsonResponse({ ok: true, record });
    }

    if (sheet === 'ClientCases') {
      if (!record.created_at) record.created_at = now.iso;
      record.updated_at = now.iso;
      const extraOrdersJson = typeof record.extra_orders_json === 'string'
        ? record.extra_orders_json
        : (Array.isArray(record.extra_orders) ? JSON.stringify(record.extra_orders) : '[]');
      record.extra_orders_json = extraOrdersJson;
      await env.DB.prepare(
        `INSERT INTO client_cases (
           id, client_id, kias_number, case_title, bureau_id, staff_id, status,
           grant_order_num, grant_order_date, auth_order_num, auth_order_date,
           auth_bureau_id, auth_staff_id,
           replace_order_num, replace_order_date, terminate_order_num, terminate_order_date,
           extra_orders_json, notes, created_by, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           client_id=excluded.client_id, kias_number=excluded.kias_number, case_title=excluded.case_title,
           bureau_id=excluded.bureau_id, staff_id=excluded.staff_id, status=excluded.status,
           grant_order_num=excluded.grant_order_num, grant_order_date=excluded.grant_order_date,
           auth_order_num=excluded.auth_order_num, auth_order_date=excluded.auth_order_date,
           auth_bureau_id=excluded.auth_bureau_id, auth_staff_id=excluded.auth_staff_id,
           replace_order_num=excluded.replace_order_num, replace_order_date=excluded.replace_order_date,
           terminate_order_num=excluded.terminate_order_num, terminate_order_date=excluded.terminate_order_date,
           extra_orders_json=excluded.extra_orders_json, notes=excluded.notes, updated_at=excluded.updated_at`
      ).bind(
        record.id, record.client_id || '', record.kias_number || '', record.case_title || '',
        record.bureau_id || '', record.staff_id || '', record.status || 'Активна',
        record.grant_order_num || '', record.grant_order_date || '',
        record.auth_order_num || '', record.auth_order_date || '',
        record.auth_bureau_id || '', record.auth_staff_id || '',
        record.replace_order_num || '', record.replace_order_date || '',
        record.terminate_order_num || '', record.terminate_order_date || '',
        extraOrdersJson, record.notes || '', record.created_by || '', record.created_at, record.updated_at
      ).run();
      await logAudit(env, actor, action, 'ClientCases', record.id, `${action === 'create' ? 'Створено' : 'Оновлено'} справу БВПД: ${record.kias_number || record.case_title || record.id}`);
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
      ClientCases: 'client_cases'
    };
    const tbl = tableMap[sheet];
    if (!tbl) return jsonResponse({ ok: false, error: `Невідомий аркуш БД: ${sheet}` }, 400);
    const delId = String(body.id || record.id || '');
    await env.DB.prepare(`DELETE FROM ${tbl} WHERE id = ?`).bind(delId).run();
    if (sheet === 'Clients') {
      await env.DB.prepare('DELETE FROM client_cases WHERE client_id = ?').bind(delId).run();
    }
    await logAudit(env, actor, 'delete', sheet, delId, `Видалено запис ${delId} з ${sheet}`);
    return jsonResponse({ ok: true });
  }

  return jsonResponse({ ok: false, error: `Невідома дія: ${action}` }, 400);
}

async function handleAnalyticsProxy(request, url, env) {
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
  if (request.method === 'GET') {
    const actor = await resolveAccessActor(request, env);
    const staffId = (url.searchParams.get('staffId') || actor.staff?.id || '').trim();
    if (!staffId) {
      return jsonResponse({ ok: true, storage: 'd1', cases: [] });
    }
    const res = await env.DB.prepare(
      'SELECT id, staff_id, bureau_id, client_pib, kias_number, updated_at, payload_json FROM nakaz10_cases WHERE staff_id = ? ORDER BY updated_at DESC LIMIT 200'
    ).bind(staffId).all();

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
    return jsonResponse({ ok: true, storage: 'd1', cases });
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

  const actor = await resolveAccessActor(request, env, body.actor || null);
  const effStaffId = String(body.staffId || actor.staff?.id || '').trim();
  if (!effStaffId) {
    return jsonResponse({ ok: false, error: 'Не визначено працівника (staffId)' }, 400);
  }
  const effBureauId = String(body.bureauId || actor.staff?.bureau_id || '').trim();
  const action = String(body.action || '');

  const upsertSql = `INSERT INTO nakaz10_cases (id, staff_id, bureau_id, client_pib, kias_number, updated_at, payload_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      staff_id = excluded.staff_id,
      bureau_id = excluded.bureau_id,
      client_pib = excluded.client_pib,
      kias_number = excluded.kias_number,
      updated_at = excluded.updated_at,
      payload_json = excluded.payload_json`;

  if (action === 'upsert') {
    const item = body.caseItem || {};
    const caseId = String(item.id || '').trim();
    if (!caseId || !item.data || typeof item.data !== 'object') {
      return jsonResponse({ ok: false, error: 'Некоректні дані справи' }, 400);
    }
    const updatedAt = String(item.updatedAt || new Date().toISOString());
    const clientPib = String(item.data.clientPib || '').slice(0, 240);
    const kiasNum = String(item.data.kiasNumber || '').slice(0, 120);
    await env.DB.prepare(upsertSql).bind(
      caseId, effStaffId, effBureauId, clientPib, kiasNum, updatedAt, JSON.stringify(item.data)
    ).run();
    return jsonResponse({ ok: true, id: caseId, updatedAt });
  }

  if (action === 'syncBatch') {
    const list = Array.isArray(body.cases) ? body.cases.slice(0, 50) : [];
    const batchSql = `INSERT INTO nakaz10_cases (id, staff_id, bureau_id, client_pib, kias_number, updated_at, payload_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        staff_id = excluded.staff_id,
        bureau_id = excluded.bureau_id,
        client_pib = excluded.client_pib,
        kias_number = excluded.kias_number,
        updated_at = excluded.updated_at,
        payload_json = excluded.payload_json
      WHERE excluded.updated_at >= nakaz10_cases.updated_at`;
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
    if (stmts.length) await env.DB.batch(stmts);
    return jsonResponse({ ok: true, synced: stmts.length });
  }

  if (action === 'delete') {
    const delId = String(body.id || '').trim();
    if (!delId) return jsonResponse({ ok: false, error: 'Не вказано id справи' }, 400);
    await env.DB.prepare('DELETE FROM nakaz10_cases WHERE id = ? AND staff_id = ?').bind(delId, effStaffId).run();
    await logAudit(env, actor, 'delete', 'Nakaz10Cases', delId, `Видалено справу Досьє (${delId})`);
    return jsonResponse({ ok: true, id: delId });
  }

  return jsonResponse({ ok: false, error: `Невідома дія для nakaz10/cases: ${action}` }, 400);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/api/health') {
      const resp = jsonResponse({ ok: true, worker: 'planer-bpd', storage: 'd1' }, 200);
      return request.method === 'HEAD' ? new Response(null, { status: resp.status, headers: resp.headers }) : resp;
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
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  }
};
