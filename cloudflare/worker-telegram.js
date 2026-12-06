/**
 * Cloudflare Worker: planer-bpd-tg
 * Миттєвий Telegram Webhook (D1 + інтерактивні кнопки) та Cron-нагадування / щоденний бекап у Google Таблиці.
 */

const MAX_BODY_BYTES = 1048576; // 1 MB

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

async function sha256Bytes(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value))));
}

async function verifySecretHeader(headerVal, expectedSecret) {
  if (!headerVal || !expectedSecret) return false;
  const [a, b] = await Promise.all([sha256Bytes(headerVal), sha256Bytes(expectedSecret)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

function escTg(str) {
  return String(str == null ? '' : str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay(); // 0=Нд, 1=Пн .. 6=Сб
  return {
    date,
    time,
    iso: `${date}T${h}:${map.minute}:${map.second}`,
    hour: Number(h),
    minute: Number(map.minute),
    minutesTotal: Number(h) * 60 + Number(map.minute),
    dow
  };
}

function shiftIsoDate(iso, deltaDays) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function timeToMinutes(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function minutesToTime(totalMins) {
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function addWorkingDaysIso(startIso, workingDays) {
  let cur = startIso;
  let added = 0;
  while (added < workingDays) {
    cur = shiftIsoDate(cur, 1);
    const dt = new Date(`${cur}T12:00:00Z`);
    const dow = dt.getUTCDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return cur;
}

async function tgCall(env, method, payload) {
  if (!env.TELEGRAM_BOT_TOKEN) return null;
  try {
    const resp = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await resp.json();
  } catch (e) {
    console.error(JSON.stringify({ event: 'tg_api_error', method, msg: e?.message || String(e) }));
    return null;
  }
}

async function sendTelegram(env, chatId, text, replyMarkup = null) {
  if (!chatId || !text) return null;
  const payload = {
    chat_id: String(chatId),
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  return tgCall(env, 'sendMessage', payload);
}

async function ensureBotCommands(env) {
  if (!env.TELEGRAM_BOT_TOKEN) return false;
  if (env.PLANER_CACHE) {
    const cached = await env.PLANER_CACHE.get('tg:commands:v1');
    if (cached) return true;
  }
  const res = await tgCall(env, 'setMyCommands', {
    commands: [
      { command: 'today', description: 'План і клієнти на сьогодні' },
      { command: 'week', description: 'Розклад завдань і прийомів на 7 днів' },
      { command: 'status', description: 'Оперативне зведення відділу (керівникам)' },
      { command: 'start', description: 'Підключення профілю та довідка' }
    ]
  });
  if (res && res.ok) {
    await tgCall(env, 'setChatMenuButton', { menu_button: { type: 'commands' } });
    if (env.PLANER_CACHE) {
      await env.PLANER_CACHE.put('tg:commands:v1', '1', { expirationTtl: 86400 * 30 });
    }
    return true;
  }
  return false;
}

async function logAudit(env, actorId, actorName, action, entity, entityId, summary) {
  try {
    await env.DB.prepare(
      'INSERT INTO audit_log (created_at, actor_id, actor_name, actor_email, action, entity, entity_id, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(kyivNow().iso, actorId || '', actorName || 'Telegram Bot', '', action, entity, entityId || '', summary).run();
  } catch (ignore) {}
}

async function notifyTelegramTaskOverdue(env, task) {
  if (!task || !task.assignee_id) return;
  const st = await env.DB.prepare('SELECT telegram_chat_id FROM staff WHERE id = ?').bind(task.assignee_id).first();
  if (!st || !st.telegram_chat_id) return;

  const msg =
    `<b>🔴 [ЗАВДАННЯ ПРОСТРОЧЕНО]</b>\n` +
    `<b>Назва:</b> ${escTg(task.title)}\n` +
    `<b>Пріоритет:</b> ${escTg(task.priority || 'Звичайний')}\n` +
    `<b>Контрольний строк:</b> ${fmtDeadlineTg(task.deadline, task.deadline_time)}\n` +
    (task.description ? `<b>Опис:</b> ${escTg(task.description)}\n` : '') +
    `\n<i>Терміново оновіть статус або подайте звіт у планері.</i>`;

  await sendTelegram(env, st.telegram_chat_id, msg, {
    inline_keyboard: [[
      { text: '✅ Виконано', callback_data: `tsk:done:${task.id}` },
      { text: '🔄 В роботі', callback_data: `tsk:work:${task.id}` }
    ]]
  });
}

async function recalculateOverdue(env, nowInfo) {
  const todayIso = typeof nowInfo === 'string' ? nowInfo : nowInfo.date;
  const nowTime = (typeof nowInfo === 'object' && nowInfo.time) ? nowInfo.time : '00:00';

  const [tasksUpdRes] = await env.DB.batch([
    env.DB.prepare(
      "UPDATE tasks SET status = 'Прострочено', overdue_notified = 1 WHERE deadline <> '' AND (deadline < ? OR (deadline = ? AND deadline_time <> '' AND deadline_time < ?)) AND status NOT IN ('Виконано', 'Прострочено') RETURNING *"
    ).bind(todayIso, todayIso, nowTime),
    env.DB.prepare(
      "UPDATE directives SET status = 'Прострочено' WHERE deadline <> '' AND (deadline < ? OR (deadline = ? AND deadline_time <> '' AND deadline_time < ?)) AND status NOT IN ('Виконано', 'Прострочено')"
    ).bind(todayIso, todayIso, nowTime)
  ]);

  const newlyOverdue = (tasksUpdRes && tasksUpdRes.results) || [];
  for (const t of newlyOverdue) {
    await notifyTelegramTaskOverdue(env, t);
  }
}

function fmtDeadlineTg(dDate, dTime) {
  if (!dDate) return 'без строку';
  return `${escTg(dDate)}${dTime ? ' до ' + escTg(dTime) : ''}`;
}

async function sendPersonalDigest(env, staff, nowInfo, withButtons = true) {
  const todayStr = nowInfo.date;
  const [tasksRes, dirsRes, apptsRes] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM tasks WHERE assignee_id = ? AND status <> 'Виконано' AND (deadline <= ? OR status = 'Прострочено') ORDER BY deadline, deadline_time").bind(staff.id, todayStr),
    env.DB.prepare("SELECT * FROM directives WHERE assignee_id = ? AND status <> 'Виконано' AND (deadline <= ? OR intermediate_date = ?) ORDER BY deadline, deadline_time").bind(staff.id, todayStr, todayStr),
    env.DB.prepare("SELECT * FROM appointments WHERE (staff_id = ? OR (staff_id = '' AND bureau_id = ?)) AND visit_date = ? AND status <> 'Перенесено' ORDER BY visit_time").bind(staff.id, staff.bureau_id, todayStr)
  ]);

  const tasks = tasksRes.results || [];
  const dirs = dirsRes.results || [];
  const appts = apptsRes.results || [];
  const greeting = nowInfo.hour < 12 ? 'Доброго ранку' : 'Доброго дня';

  const lines = [
    `<b>${greeting}, ${escTg(staff.full_name)}!</b>`,
    `Актуальний план на сьогодні (${todayStr} · ${nowInfo.time}):`,
    '',
    `<b>Дедлайни завдань (${tasks.length}):</b>`
  ];
  if (tasks.length) {
    tasks.forEach((t) => lines.push(`• [${escTg(t.status)}] ${escTg(t.title)} (${fmtDeadlineTg(t.deadline, t.deadline_time)})`));
  } else {
    lines.push('• Термінових дедлайнів на сьогодні немає');
  }

  if (dirs.length) {
    lines.push('', `<b>Доручення на контролі (${dirs.length}):</b>`);
    dirs.forEach((d) => lines.push(`• [${escTg(d.status)}] ${escTg(d.summary)} (${escTg(d.askod_ref || 'без №')}, ${fmtDeadlineTg(d.deadline, d.deadline_time)})`));
  }

  lines.push('', `<b>Записані клієнти (${appts.length}):</b>`);
  if (appts.length) {
    appts.forEach((a) => {
      const dur = Number(a.duration_min) || 30;
      const tLbl = dur > 30 ? `${a.visit_time}–${minutesToTime(timeToMinutes(a.visit_time) + dur)}` : a.visit_time;
      const phLbl = a.client_phone || 'без телефону';
      lines.push(`• ${escTg(tLbl)} — ${escTg(a.client_name)} (${escTg(phLbl)}) [${escTg(a.status)}]`);
    });
  } else {
    lines.push('• Записів клієнтів на сьогодні немає');
  }

  await sendTelegram(env, staff.telegram_chat_id, lines.join('\n'));

  if (withButtons) {
    const activeAppts = appts.filter((a) => a.status === 'Записаний').slice(0, 5);
    for (const a of activeAppts) {
      const dur = Number(a.duration_min) || 30;
      const tLbl = dur > 30 ? `${a.visit_time}–${minutesToTime(timeToMinutes(a.visit_time) + dur)}` : a.visit_time;
      await sendTelegram(
        env,
        staff.telegram_chat_id,
        `<b>Прийом ${escTg(tLbl)}:</b> ${escTg(a.client_name)} (${escTg(a.client_phone || 'без телефону')})`,
        {
          inline_keyboard: [[
            { text: '✅ Прийшов', callback_data: `apt:done:${a.id}` },
            { text: "❌ Не з'явився", callback_data: `apt:noshow:${a.id}` }
          ]]
        }
      );
    }
  }
}

async function sendWeekPlan(env, staff, nowInfo) {
  const todayStr = nowInfo.date;
  const weekEnd = shiftIsoDate(todayStr, 6);
  const [tasksRes, dirsRes, apptsRes] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM tasks WHERE assignee_id = ? AND status <> 'Виконано' AND deadline >= ? AND deadline <= ? ORDER BY deadline, deadline_time").bind(staff.id, todayStr, weekEnd),
    env.DB.prepare("SELECT * FROM directives WHERE assignee_id = ? AND status <> 'Виконано' AND deadline >= ? AND deadline <= ? ORDER BY deadline, deadline_time").bind(staff.id, todayStr, weekEnd),
    env.DB.prepare("SELECT * FROM appointments WHERE (staff_id = ? OR (staff_id = '' AND bureau_id = ?)) AND visit_date >= ? AND visit_date <= ? AND status <> 'Перенесено' ORDER BY visit_date, visit_time").bind(staff.id, staff.bureau_id, todayStr, weekEnd)
  ]);

  const tasks = tasksRes.results || [];
  const dirs = dirsRes.results || [];
  const appts = apptsRes.results || [];

  const lines = [
    `<b>План на тиждень (${todayStr} – ${weekEnd})</b>`,
    `${escTg(staff.full_name)}`,
    '',
    `<b>Завдання (${tasks.length}):</b>`
  ];
  if (tasks.length) {
    tasks.slice(0, 15).forEach((t) => lines.push(`• ${fmtDeadlineTg(t.deadline, t.deadline_time)} — ${escTg(t.title)} [${escTg(t.status)}]`));
  } else {
    lines.push('• Запланованих завдань немає');
  }
  if (dirs.length) {
    lines.push('', `<b>Доручення (${dirs.length}):</b>`);
    dirs.slice(0, 10).forEach((d) => lines.push(`• ${fmtDeadlineTg(d.deadline, d.deadline_time)} — ${escTg(d.summary)} [${escTg(d.status)}]`));
  }
  lines.push('', `<b>Записи клієнтів (${appts.length}):</b>`);
  if (appts.length) {
    appts.slice(0, 20).forEach((a) => lines.push(`• ${escTg(a.visit_date)} ${escTg(a.visit_time)} — ${escTg(a.client_name)} [${escTg(a.status)}]`));
  } else {
    lines.push('• Записів на найближчі 7 днів немає');
  }
  await sendTelegram(env, staff.telegram_chat_id, lines.join('\n'));
}

async function buildAdminSummaryText(env, nowInfo, titlePrefix = 'ЗВЕДЕНИЙ') {
  const todayStr = nowInfo.date;
  const [bRes, sRes, tRes, aRes, avRes] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM bureaus ORDER BY rowid'),
    env.DB.prepare('SELECT * FROM staff WHERE is_active = 1'),
    env.DB.prepare('SELECT * FROM tasks'),
    env.DB.prepare('SELECT * FROM appointments WHERE visit_date = ?').bind(todayStr),
    env.DB.prepare('SELECT * FROM availability WHERE date = ?').bind(todayStr)
  ]);

  const bureaus = bRes.results || [];
  const staff = sRes.results || [];
  const tasks = tRes.results || [];
  const appts = aRes.results || [];
  const avail = avRes.results || [];

  const bureauLines = bureaus.map((b) => {
    const bTasks = tasks.filter((t) => t.bureau_id === b.id && t.status !== 'Виконано').length;
    const bAppts = appts.filter((a) => a.bureau_id === b.id && a.status !== 'Перенесено').length;
    const bStaff = staff.filter((s) => s.bureau_id === b.id);
    let extra = '';
    if (!b.is_active) extra = ' [Неактивне]';
    else if (bStaff.length === 1) {
      const av = avail.find((x) => x.staff_id === bStaff[0].id);
      if (av && av.status !== 'На робочому місці') extra = ` [Авто-неакт.: ${av.status}]`;
    }
    return `• ${escTg(b.short_name || b.name)}: завд. <b>${bTasks}</b>, клієнтів <b>${bAppts}</b>${escTg(extra)}`;
  });

  const overdueList = tasks.filter((t) => t.status === 'Прострочено');
  const overdueLines = overdueList.length
    ? overdueList.slice(0, 12).map((t) => `• ${escTg(t.title)} (строк: ${escTg(t.deadline)})`)
    : ['• Прострочених завдань немає'];

  const awayToday = avail.filter((a) => a.status !== 'На робочому місці');
  const awayLines = awayToday.length
    ? awayToday.map((a) => {
        const st = staff.find((x) => x.id === a.staff_id);
        const tLbl = (a.time_from && a.time_to) ? ` (${a.time_from}–${a.time_to})` : '';
        return `• ${escTg(st ? st.full_name : a.staff_id)} — <i>${escTg(a.status + tLbl)}</i>`;
      })
    : ['• Усі працівники на робочому місці'];

  return (
    `<b>${escTg(titlePrefix)} ЗВІТ ОДЕСЬКОГО ВІДДІЛУ БПД (${todayStr} · ${nowInfo.time})</b>\n\n` +
    `<b>Підрозділи (6):</b>\n${bureauLines.join('\n')}\n\n` +
    `<b>Прострочені завдання (${overdueList.length}):</b>\n${overdueLines.join('\n')}\n\n` +
    `<b>Табель присутності:</b>\n${awayLines.join('\n')}`
  );
}

async function handleCallbackQuery(env, cq) {
  const data = String(cq.data || '');
  const parts = data.split(':');
  const chatId = String(cq.message?.chat?.id || '');
  const msgId = cq.message?.message_id;
  if (parts.length !== 3) {
    await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Невідома дія' });
    return;
  }

  const [kind, act, entityId] = parts;
  const staff = chatId
    ? await env.DB.prepare('SELECT id, full_name, role, bureau_id, acting_head_mode, acting_head_from, acting_head_to FROM staff WHERE telegram_chat_id = ? AND is_active = 1 LIMIT 1').bind(chatId).first()
    : null;
  if (!staff) {
    await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Доступ заборонено: профіль не прив\'язано' });
    return;
  }

  const actorId = staff.id;
  const actorName = staff.full_name;
  const isAdm = hasAdminPowers(staff, kyivNow().date);
  const isHead = staff.role === 'BUREAU_HEAD';
  let toast = 'Оновлено';
  let statusBadge = '';

  if (kind === 'tsk') {
    const taskRow = await env.DB.prepare('SELECT id, assignee_id, author_id, bureau_id FROM tasks WHERE id = ? LIMIT 1').bind(entityId).first();
    if (!taskRow) {
      await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Завдання не знайдено' });
      return;
    }
    const canAct = isAdm || (isHead && taskRow.bureau_id === staff.bureau_id) || taskRow.assignee_id === staff.id || taskRow.author_id === staff.id;
    if (!canAct) {
      await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Недостатньо прав для цієї дії' });
      return;
    }
    const newStatus = act === 'done' ? 'Виконано' : 'В роботі';
    const closedAt = act === 'done' ? kyivNow().iso : '';
    await env.DB.prepare('UPDATE tasks SET status = ?, closed_at = COALESCE(NULLIF(?, \'\'), closed_at) WHERE id = ?').bind(newStatus, closedAt, entityId).run();
    await logAudit(env, actorId, actorName, 'tg_status', 'Tasks', entityId, `Telegram: статус завдання -> ${newStatus}`);
    toast = act === 'done' ? 'Завдання: Виконано' : 'Завдання прийнято: В роботі';
    statusBadge = `\n\n<i>Статус у планері оновлено: ${escTg(newStatus)}</i>`;
  } else if (kind === 'dir') {
    const dirRow = await env.DB.prepare('SELECT id, assignee_id, bureau_id FROM directives WHERE id = ? LIMIT 1').bind(entityId).first();
    if (!dirRow) {
      await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Доручення не знайдено' });
      return;
    }
    const canAct = isAdm || (isHead && dirRow.bureau_id === staff.bureau_id) || dirRow.assignee_id === staff.id;
    if (!canAct) {
      await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Недостатньо прав для цієї дії' });
      return;
    }
    const newStatus = act === 'done' ? 'Виконано' : 'В роботі';
    await env.DB.prepare('UPDATE directives SET status = ? WHERE id = ?').bind(newStatus, entityId).run();
    await logAudit(env, actorId, actorName, 'tg_status', 'Directives', entityId, `Telegram: статус доручення -> ${newStatus}`);
    toast = act === 'done' ? 'Доручення: Виконано' : 'Доручення прийнято: В роботі';
    statusBadge = `\n\n<i>Статус у планері оновлено: ${escTg(newStatus)}</i>`;
  } else if (kind === 'apt') {
    const aptRow = await env.DB.prepare('SELECT id, staff_id, bureau_id FROM appointments WHERE id = ? LIMIT 1').bind(entityId).first();
    if (!aptRow) {
      await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Запис не знайдено' });
      return;
    }
    const canAct = isAdm || aptRow.staff_id === staff.id || aptRow.bureau_id === staff.bureau_id;
    if (!canAct) {
      await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Недостатньо прав для цієї дії' });
      return;
    }
    const newStatus = act === 'done' ? 'Прийом відбувся' : "Клієнт не з'явився";
    await env.DB.prepare('UPDATE appointments SET status = ? WHERE id = ?').bind(newStatus, entityId).run();
    await logAudit(env, actorId, actorName, 'tg_status', 'Appointments', entityId, `Telegram: статус прийому -> ${newStatus}`);
    toast = `Прийом: ${newStatus}`;
    statusBadge = `\n\n<i>Відмітка збережена: ${escTg(newStatus)}</i>`;
  } else {
    await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Невідома дія' });
    return;
  }

  await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: toast });
  if (chatId && msgId) {
    await tgCall(env, 'editMessageReplyMarkup', { chat_id: chatId, message_id: msgId, reply_markup: { inline_keyboard: [] } });
    if (cq.message?.text) {
      await tgCall(env, 'editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text: escTg(cq.message.text) + statusBadge,
        parse_mode: 'HTML'
      });
    }
  }
}

async function handleUpdate(env, update) {
  if (update.callback_query) {
    await handleCallbackQuery(env, update.callback_query);
    return;
  }
  const msg = update.message;
  if (!msg || !msg.chat || !msg.text) return;

  const chatId = String(msg.chat.id);
  const text = String(msg.text).trim();
  const cmd = text.split(/\s+/)[0].split('@')[0].toLowerCase();
  const nowInfo = kyivNow();

  async function bindByCode(codeArg) {
    const code = String(codeArg || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6,10}$/.test(code)) {
      await sendTelegram(env, chatId, 'Некоректний формат коду прив\'язки. Згенеруйте одноразовий код у Планері (розділ «Табель і Адміністрування» → Telegram) і надішліть <code>/start КОД</code>.');
      return;
    }
    if (!env.PLANER_CACHE) {
      await sendTelegram(env, chatId, 'Сервіс одноразових кодів тимчасово недоступний. Зверніться до адміністратора.');
      return;
    }
    const kvKey = `tg_bind:${code}`;
    const staffId = await env.PLANER_CACHE.get(kvKey);
    if (!staffId) {
      await sendTelegram(env, chatId, 'Код прив\'язки не знайдено або термін його дії (10 хв) минув. Згенеруйте новий код у Планері.');
      return;
    }
    const st = await env.DB.prepare('SELECT * FROM staff WHERE id = ? AND is_active = 1 LIMIT 1').bind(staffId).first();
    if (!st) {
      await env.PLANER_CACHE.delete(kvKey);
      await sendTelegram(env, chatId, 'Профіль працівника не знайдено або деактивовано.');
      return;
    }
    await env.PLANER_CACHE.delete(kvKey);
    await env.DB.prepare('UPDATE staff SET telegram_chat_id = ? WHERE id = ?').bind(chatId, st.id).run();
    await logAudit(env, st.id, st.full_name, 'tg_bind', 'Staff', st.id, `Прив'язано Telegram Chat ID ${chatId} за одноразовим кодом`);
    await sendTelegram(
      env,
      chatId,
      `Профіль <b>${escTg(st.full_name)}</b> успішно підключено до планера БПД!\nКоманди:\n• /today — план на сьогодні + кнопки відмітки прийому\n• /week — розклад на 7 днів\n• /status — оперативний статус відділу (для керівників)`
    );
  }

  if (cmd === '/start') {
    const parts = text.split(/\s+/);
    if (parts.length > 1) {
      await bindByCode(parts[1]);
      return;
    }
    await sendTelegram(
      env,
      chatId,
      `Вітаємо у боті <b>Одеського відділу БПД</b>!\nВаш Chat ID: <code>${chatId}</code>\nДля прив'язки профілю відкрийте Планер → «Табель і Адміністрування» → «Telegram» → натисніть «Код для бота» та надішліть <code>/start КОД</code>.\nКоманди: /today, /week, /status`
    );
    return;
  }

  if (/^[A-Za-z0-9]{6,10}$/.test(text) && text.indexOf('/') === -1) {
    await bindByCode(text);
    return;
  }

  const user = await env.DB.prepare('SELECT * FROM staff WHERE telegram_chat_id = ? AND is_active = 1 LIMIT 1').bind(chatId).first();
  if (!user) {
    await sendTelegram(env, chatId, `Ваш Chat ID (<code>${chatId}</code>) ще не прив'язано. Отримайте одноразовий код у Планері (Адміністрування → Telegram → «Код для бота») і надішліть <code>/start КОД</code>.`);
    return;
  }

  if (cmd === '/today') {
    await recalculateOverdue(env, nowInfo);
    await sendPersonalDigest(env, user, nowInfo, true);
    return;
  }

  if (cmd === '/week') {
    await sendWeekPlan(env, user, nowInfo);
    return;
  }

  if (cmd === '/status') {
    if (!hasAdminPowers(user, nowInfo.date) && user.role !== 'BUREAU_HEAD') {
      await sendTelegram(env, chatId, 'Команда /status доступна керівництву відділу та начальникам бюро.');
      return;
    }
    const summary = await buildAdminSummaryText(env, nowInfo, 'ОПЕРАТИВНИЙ СТАТУС:');
    await sendTelegram(env, chatId, summary);
    return;
  }

  await sendTelegram(env, chatId, 'Доступні команди:\n• /today — план і клієнти на сьогодні\n• /week — план на 7 днів\n• /status — зведення по відділу\n• /start КОД — прив\'язка профілю за одноразовим кодом');
}

async function runCronOnce(env, kvKey, fn) {
  const lockKey = `${kvKey}:lock`;
  if (env.PLANER_CACHE) {
    const [seen, running] = await Promise.all([
      env.PLANER_CACHE.get(kvKey),
      env.PLANER_CACHE.get(lockKey)
    ]);
    if (seen || running) return;
    await env.PLANER_CACHE.put(lockKey, '1', { expirationTtl: 120 });
  }
  try {
    await fn();
    if (env.PLANER_CACHE) {
      await env.PLANER_CACHE.put(kvKey, '1', { expirationTtl: 86400 });
    }
  } finally {
    if (env.PLANER_CACHE) {
      try { await env.PLANER_CACHE.delete(lockKey); } catch (ignore) {}
    }
  }
}

async function sendSundayNextWeekBriefings(env, todayStr) {
  const mon = shiftIsoDate(todayStr, 1);
  const fri = shiftIsoDate(todayStr, 5);
  const [staffRes, tasksRes, dirsRes, apptsRes, avRes, burRes] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM staff WHERE is_active = 1'),
    env.DB.prepare("SELECT * FROM tasks WHERE status <> 'Виконано' AND ((deadline >= ? AND deadline <= ?) OR status = 'Прострочено') ORDER BY deadline, deadline_time").bind(mon, fri),
    env.DB.prepare("SELECT * FROM directives WHERE status <> 'Виконано' AND ((deadline >= ? AND deadline <= ?) OR (intermediate_date >= ? AND intermediate_date <= ?) OR status = 'Прострочено') ORDER BY deadline, deadline_time").bind(mon, fri, mon, fri),
    env.DB.prepare("SELECT * FROM appointments WHERE visit_date >= ? AND visit_date <= ? AND status <> 'Перенесено' ORDER BY visit_date, visit_time").bind(mon, fri),
    env.DB.prepare("SELECT * FROM availability WHERE date >= ? AND date <= ? AND status <> 'На робочому місці' ORDER BY date").bind(mon, fri),
    env.DB.prepare('SELECT * FROM bureaus ORDER BY rowid')
  ]);

  const activeStaff = staffRes.results || [];
  const tasks = tasksRes.results || [];
  const dirs = dirsRes.results || [];
  const appts = apptsRes.results || [];
  const avails = avRes.results || [];
  const bureaus = burRes.results || [];

  for (const s of activeStaff.filter((x) => x.telegram_chat_id)) {
    const myT = tasks.filter((t) => t.assignee_id === s.id);
    const myD = dirs.filter((d) => d.assignee_id === s.id);
    const myA = appts.filter((a) => a.staff_id === s.id || (a.staff_id === '' && a.bureau_id === s.bureau_id));
    const myAv = avails.filter((av) => av.staff_id === s.id);

    const lines = [
      `<b>План на наступний робочий тиждень (${mon} – ${fri})</b>`,
      `${escTg(s.full_name)}`,
      '',
      `<b>Завдання (${myT.length}):</b>`
    ];
    if (myT.length) {
      myT.slice(0, 15).forEach((t) => lines.push(`• [${escTg(t.status)}] ${escTg(t.title)} (${fmtDeadlineTg(t.deadline, t.deadline_time)})`));
    } else {
      lines.push('• Запланованих завдань немає');
    }

    if (myD.length) {
      lines.push('', `<b>Доручення керівництва (${myD.length}):</b>`);
      myD.slice(0, 10).forEach((d) => lines.push(`• [${escTg(d.status)}] ${escTg(d.summary)} (${fmtDeadlineTg(d.deadline, d.deadline_time)})`));
    }

    lines.push('', `<b>Записи клієнтів (${myA.length}):</b>`);
    if (myA.length) {
      myA.slice(0, 20).forEach((a) => lines.push(`• ${escTg(a.visit_date)} ${escTg(a.visit_time)} — ${escTg(a.client_name)} [${escTg(a.status)}]`));
    } else {
      lines.push('• Попередніх записів на тиждень поки немає');
    }

    if (myAv.length) {
      lines.push('', `<b>Табель (особливі статуси):</b>`);
      myAv.forEach((av) => {
        const tLbl = (av.time_from && av.time_to) ? ` (${av.time_from}–${av.time_to})` : '';
        lines.push(`• ${escTg(av.date)} — ${escTg(av.status + tLbl)}`);
      });
    }

    await sendTelegram(env, s.telegram_chat_id, lines.join('\n'));
  }

  const adminLines = [
    `<b>ЗВЕДЕНИЙ ОГЛЯД НА НАСТУПНИЙ ТИЖДЕНЬ (${mon} – ${fri})</b>`,
    '',
    `<b>По підрозділах:</b>`
  ];
  bureaus.forEach((b) => {
    const bTasks = tasks.filter((t) => t.bureau_id === b.id).length;
    const bDirs = dirs.filter((d) => d.bureau_id === b.id).length;
    const bAppts = appts.filter((a) => a.bureau_id === b.id).length;
    adminLines.push(`• ${escTg(b.short_name || b.name)}: завд. <b>${bTasks}</b>, доруч. <b>${bDirs}</b>, клієнтів <b>${bAppts}</b>`);
  });
  adminLines.push('', `<b>Всього по відділу:</b> завдань ${tasks.length}, доручень ${dirs.length}, записів клієнтів ${appts.length}.`);
  const adminSummary = adminLines.join('\n');

  for (const adm of activeStaff.filter((x) => hasAdminPowers(x, todayStr) && x.telegram_chat_id)) {
    await sendTelegram(env, adm.telegram_chat_id, adminSummary);
  }
}

async function handleScheduled(env) {
  const nowInfo = kyivNow();
  const todayStr = nowInfo.date;
  await recalculateOverdue(env, nowInfo);

  const isWeekday = nowInfo.dow >= 1 && nowInfo.dow <= 5;
  const isMonToThu = nowInfo.dow >= 1 && nowInfo.dow <= 4;
  const staffRes = await env.DB.prepare('SELECT * FROM staff WHERE is_active = 1').all();
  const activeStaff = staffRes.results || [];

  // 1. Будні дні (Пн–Пт): нагадування за 30 хв до прийому
  if (isWeekday) {
    const apptsRes = await env.DB.prepare("SELECT * FROM appointments WHERE visit_date = ? AND status = 'Записаний' AND reminded_30m = 0").bind(todayStr).all();
    for (const a of (apptsRes.results || [])) {
      const diff = timeToMinutes(a.visit_time) - nowInfo.minutesTotal;
      if (diff >= 15 && diff <= 38) {
        const recipients = a.staff_id
          ? activeStaff.filter((s) => s.id === a.staff_id && s.telegram_chat_id)
          : activeStaff.filter((s) => s.bureau_id === a.bureau_id && s.telegram_chat_id);
        for (const rec of recipients) {
          await sendTelegram(
            env,
            rec.telegram_chat_id,
            `<b>⏰ Нагадування: прийом через ~${diff} хв (${escTg(a.visit_time)})</b>\nКлієнт: <b>${escTg(a.client_name)}</b> (${escTg(a.client_phone || 'без телефону')})`,
            {
              inline_keyboard: [[
                { text: '✅ Прийшов', callback_data: `apt:done:${a.id}` },
                { text: "❌ Не з'явився", callback_data: `apt:noshow:${a.id}` }
              ]]
            }
          );
        }
        await env.DB.prepare('UPDATE appointments SET reminded_30m = 1 WHERE id = ?').bind(a.id).run();
      }
    }
  }

  // 2. Будні дні (Пн–Пт) 09:00 / 12:00 / 15:00 — дайджести та зведений звіт керівництву
  if (isWeekday && (nowInfo.hour === 9 || nowInfo.hour === 12 || nowInfo.hour === 15)) {
    await runCronOnce(env, `cron:digest:${todayStr}:${nowInfo.hour}`, async () => {
      for (const s of activeStaff) {
        if (s.telegram_chat_id) await sendPersonalDigest(env, s, nowInfo, false);
      }
      const period = nowInfo.hour < 12 ? 'РАНКОВИЙ' : (nowInfo.hour < 15 ? 'ДЕННИЙ' : 'ПІСЛЯОБІДНІЙ');
      const adminText = await buildAdminSummaryText(env, nowInfo, `ЗВЕДЕНИЙ ${period}`);
      for (const adm of activeStaff.filter((s) => hasAdminPowers(s, todayStr) && s.telegram_chat_id)) {
        await sendTelegram(env, adm.telegram_chat_id, adminText);
      }
    });
  }

  // 3. Пн–Чт 17:00 — нагадування про завтрашні (робочий день) дедлайни
  if (isMonToThu && nowInfo.hour === 17) {
    await runCronOnce(env, `cron:tomorrow:${todayStr}`, async () => {
      const tomorrow = shiftIsoDate(todayStr, 1);
      const [tRes, dRes] = await env.DB.batch([
        env.DB.prepare("SELECT * FROM tasks WHERE deadline = ? AND status <> 'Виконано'").bind(tomorrow),
        env.DB.prepare("SELECT * FROM directives WHERE deadline = ? AND status <> 'Виконано'").bind(tomorrow)
      ]);
      const tRows = tRes.results || [];
      const dRows = dRes.results || [];
      for (const s of activeStaff.filter((x) => x.telegram_chat_id)) {
        const myT = tRows.filter((t) => t.assignee_id === s.id);
        const myD = dRows.filter((d) => d.assignee_id === s.id);
        if (!myT.length && !myD.length) continue;
        const lines = [`<b>Нагадування на завтра (${tomorrow}):</b>`];
        myT.forEach((t) => lines.push(`• Завдання: ${escTg(t.title)}${t.deadline_time ? ' (до ' + escTg(t.deadline_time) + ')' : ''}`));
        myD.forEach((d) => lines.push(`• Доручення: ${escTg(d.summary)}${d.deadline_time ? ' (до ' + escTg(d.deadline_time) + ')' : ''}`));
        await sendTelegram(env, s.telegram_chat_id, lines.join('\n'));
      }
    });
  }

  // 4. Неділя 19:00 — огляд планів на наступний робочий тиждень (Пн–Пт)
  if (nowInfo.dow === 0 && nowInfo.hour === 19) {
    await runCronOnce(env, `cron:sunday_week:${todayStr}`, async () => {
      await sendSundayNextWeekBriefings(env, todayStr);
    });
  }

  // 5. 21:00 — тихий щоденний автобекап D1 у Google Таблиці (без сповіщень у Telegram)
  if (nowInfo.hour === 21 && env.GAS_WEB_APP_URL) {
    await runCronOnce(env, `cron:backup:${todayStr}`, async () => {
      const [bRes, sRes, tRes, dRes, aRes, avRes, logRes, clRes, ccRes, n10Res] = await env.DB.batch([
        env.DB.prepare('SELECT * FROM bureaus ORDER BY rowid'),
        env.DB.prepare('SELECT id, full_name, position, short_position, bureau_id, email, phone, role, telegram_chat_id, is_active, acting_head_mode, acting_head_from, acting_head_to FROM staff ORDER BY id'),
        env.DB.prepare('SELECT * FROM tasks ORDER BY created_at DESC'),
        env.DB.prepare('SELECT * FROM directives ORDER BY created_at DESC'),
        env.DB.prepare('SELECT * FROM appointments ORDER BY visit_date, visit_time'),
        env.DB.prepare('SELECT * FROM availability ORDER BY date, staff_id'),
        env.DB.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200'),
        env.DB.prepare('SELECT * FROM clients ORDER BY updated_at DESC, full_name ASC'),
        env.DB.prepare('SELECT * FROM client_cases ORDER BY updated_at DESC, created_at DESC'),
        env.DB.prepare("SELECT id, staff_id, bureau_id, client_pib, kias_number, updated_at, deleted_at, payload_json FROM nakaz10_cases WHERE deleted_at = '' ORDER BY updated_at DESC")
      ]);
      const data = {
        Bureaus: (bRes.results || []).map((r) => Object.assign({}, r, { is_active: Boolean(r.is_active) })),
        Staff: (sRes.results || []).map((r) => Object.assign({}, r, { is_active: Boolean(r.is_active) })),
        Tasks: tRes.results || [],
        Directives: dRes.results || [],
        Appointments: (aRes.results || []).map((r) => Object.assign({}, r, { is_repeat: Boolean(r.is_repeat) })),
        Availability: avRes.results || [],
        RecurringTemplates: [],
        AuditLog: logRes.results || [],
        Clients: clRes.results || [],
        ClientCases: ccRes.results || [],
        Nakaz10Cases: n10Res.results || []
      };
      const resp = await fetch(env.GAS_WEB_APP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'syncFullBackup', proxy_secret: env.PROXY_SECRET || '', data }),
        redirect: 'follow'
      });
      await logAudit(env, 'CRON', 'Автобекап D1 -> Sheets', 'backup', 'Backup', 'GAS', `HTTP ${resp.status}`);
    });
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/health') {
      const commandsRegistered = await ensureBotCommands(env);
      const resp = jsonResponse({ ok: true, worker: 'planer-bpd-tg', mode: 'd1-direct', commandsRegistered }, 200);
      return request.method === 'HEAD' ? new Response(null, { status: resp.status, headers: resp.headers }) : resp;
    }

    if (request.method === 'POST' && url.pathname === '/webhook') {
      const incomingToken = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
      const validToken = await verifySecretHeader(incomingToken, env.TG_WEBHOOK_SECRET);
      if (!validToken) return jsonResponse({ ok: false, error: 'Unauthorized' }, 401);

      const contentLength = Number(request.headers.get('content-length') || '0');
      if (contentLength > MAX_BODY_BYTES) return jsonResponse({ ok: false, error: 'Payload too large' }, 413);

      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) return jsonResponse({ ok: false, error: 'Payload too large' }, 413);

      let update;
      try {
        update = JSON.parse(rawBody);
      } catch (e) {
        return jsonResponse({ ok: false, error: 'Invalid JSON' }, 400);
      }

      ctx.waitUntil(handleUpdate(env, update));
      return jsonResponse({ ok: true }, 200);
    }

    return jsonResponse({ ok: false, error: 'Not found' }, 404);
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(handleScheduled(env));
  }
};
