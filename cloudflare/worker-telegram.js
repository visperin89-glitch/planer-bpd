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
    hour: Number(h),
    minute: Number(map.minute),
    minutesTotal: Number(h) * 60 + Number(map.minute)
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

async function recalculateOverdue(env, todayIso) {
  await env.DB.batch([
    env.DB.prepare("UPDATE tasks SET status = 'Прострочено' WHERE deadline <> '' AND deadline < ? AND status NOT IN ('Виконано', 'Прострочено')").bind(todayIso),
    env.DB.prepare("UPDATE directives SET status = 'Прострочено' WHERE deadline <> '' AND deadline < ? AND status NOT IN ('Виконано', 'Прострочено')").bind(todayIso)
  ]);
}

async function sendPersonalDigest(env, staff, nowInfo, withButtons = true) {
  const todayStr = nowInfo.date;
  const [tasksRes, dirsRes, apptsRes] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM tasks WHERE assignee_id = ? AND status <> 'Виконано' AND (deadline <= ? OR status = 'Прострочено') ORDER BY deadline").bind(staff.id, todayStr),
    env.DB.prepare("SELECT * FROM directives WHERE assignee_id = ? AND status <> 'Виконано' AND (deadline <= ? OR intermediate_date = ?) ORDER BY deadline").bind(staff.id, todayStr, todayStr),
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
    tasks.forEach((t) => lines.push(`• [${escTg(t.status)}] ${escTg(t.title)} (до ${escTg(t.deadline)})`));
  } else {
    lines.push('• Термінових дедлайнів на сьогодні немає');
  }

  if (dirs.length) {
    lines.push('', `<b>Доручення на контролі (${dirs.length}):</b>`);
    dirs.forEach((d) => lines.push(`• ${escTg(d.summary)} (${escTg(d.askod_ref || 'без №')})`));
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
    env.DB.prepare("SELECT * FROM tasks WHERE assignee_id = ? AND status <> 'Виконано' AND deadline >= ? AND deadline <= ? ORDER BY deadline").bind(staff.id, todayStr, weekEnd),
    env.DB.prepare("SELECT * FROM directives WHERE assignee_id = ? AND status <> 'Виконано' AND deadline >= ? AND deadline <= ? ORDER BY deadline").bind(staff.id, todayStr, weekEnd),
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
    tasks.slice(0, 15).forEach((t) => lines.push(`• ${escTg(t.deadline)} — ${escTg(t.title)} [${escTg(t.status)}]`));
  } else {
    lines.push('• Запланованих завдань немає');
  }
  if (dirs.length) {
    lines.push('', `<b>Доручення (${dirs.length}):</b>`);
    dirs.slice(0, 10).forEach((d) => lines.push(`• ${escTg(d.deadline)} — ${escTg(d.summary)}`));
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
  const staff = chatId ? await env.DB.prepare('SELECT id, full_name FROM staff WHERE telegram_chat_id = ? LIMIT 1').bind(chatId).first() : null;
  const actorId = staff?.id || '';
  const actorName = staff?.full_name || 'Telegram';
  let toast = 'Оновлено';
  let statusBadge = '';

  if (kind === 'tsk') {
    const newStatus = act === 'done' ? 'Виконано' : 'В роботі';
    const closedAt = act === 'done' ? kyivNow().iso : '';
    await env.DB.prepare('UPDATE tasks SET status = ?, closed_at = COALESCE(NULLIF(?, \'\'), closed_at) WHERE id = ?').bind(newStatus, closedAt, entityId).run();
    await logAudit(env, actorId, actorName, 'tg_status', 'Tasks', entityId, `Telegram: статус завдання -> ${newStatus}`);
    toast = `Завдання: ${newStatus}`;
    statusBadge = `\n\n<i>Статус у планері оновлено: ${escTg(newStatus)}</i>`;
  } else if (kind === 'apt') {
    const newStatus = act === 'done' ? 'Прийом відбувся' : "Клієнт не з'явився";
    await env.DB.prepare('UPDATE appointments SET status = ? WHERE id = ?').bind(newStatus, entityId).run();
    await logAudit(env, actorId, actorName, 'tg_status', 'Appointments', entityId, `Telegram: статус прийому -> ${newStatus}`);
    toast = `Прийом: ${newStatus}`;
    statusBadge = `\n\n<i>Відмітка збережена: ${escTg(newStatus)}</i>`;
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

  async function bindByEmail(emailArg) {
    const email = String(emailArg || '').trim().toLowerCase();
    const st = await env.DB.prepare('SELECT * FROM staff WHERE LOWER(email) = ? LIMIT 1').bind(email).first();
    if (!st) {
      await sendTelegram(env, chatId, `Працівника з email <code>${escTg(email)}</code> не знайдено у штатному розписі.`);
      return;
    }
    await env.DB.prepare('UPDATE staff SET telegram_chat_id = ? WHERE id = ?').bind(chatId, st.id).run();
    await logAudit(env, st.id, st.full_name, 'tg_bind', 'Staff', st.id, `Прив'язано Telegram Chat ID ${chatId}`);
    await sendTelegram(
      env,
      chatId,
      `Профіль <b>${escTg(st.full_name)}</b> успішно підключено до планера БПД!\nКоманди:\n• /today — план на сьогодні + кнопки відмітки прийому\n• /week — розклад на 7 днів\n• /status — оперативний статус відділу (для керівників)`
    );
  }

  if (cmd === '/start') {
    const parts = text.split(/\s+/);
    if (parts.length > 1) {
      await bindByEmail(parts[1]);
      return;
    }
    await sendTelegram(
      env,
      chatId,
      `Вітаємо у боті <b>Одеського відділу БПД</b>!\nВаш Chat ID: <code>${chatId}</code>\nНадішліть свій службовий email (наприклад, <code>ihor.turovskyi@legalaid.od.ua</code>) або <code>/start ваш_email</code>.\nКоманди: /today, /week, /status`
    );
    return;
  }

  if (text.indexOf('@') !== -1 && text.indexOf(' ') === -1) {
    await bindByEmail(text);
    return;
  }

  const user = await env.DB.prepare('SELECT * FROM staff WHERE telegram_chat_id = ? LIMIT 1').bind(chatId).first();
  if (!user) {
    await sendTelegram(env, chatId, `Ваш Chat ID (<code>${chatId}</code>) ще не прив'язано. Надішліть свій службовий email.`);
    return;
  }

  if (cmd === '/today') {
    await recalculateOverdue(env, nowInfo.date);
    await sendPersonalDigest(env, user, nowInfo, true);
    return;
  }

  if (cmd === '/week') {
    await sendWeekPlan(env, user, nowInfo);
    return;
  }

  if (cmd === '/status') {
    if (user.role !== 'ADMIN' && user.role !== 'BUREAU_HEAD') {
      await sendTelegram(env, chatId, 'Команда /status доступна керівництву відділу та начальникам бюро.');
      return;
    }
    const summary = await buildAdminSummaryText(env, nowInfo, 'ОПЕРАТИВНИЙ СТАТУС:');
    await sendTelegram(env, chatId, summary);
    return;
  }

  await sendTelegram(env, chatId, 'Доступні команди:\n• /today — план і клієнти на сьогодні\n• /week — план на 7 днів\n• /status — зведення по відділу\n• email — прив\'язка профілю');
}

async function runCronOnce(env, kvKey, fn) {
  if (env.PLANER_CACHE) {
    const seen = await env.PLANER_CACHE.get(kvKey);
    if (seen) return;
    await env.PLANER_CACHE.put(kvKey, '1', { expirationTtl: 86400 });
  }
  await fn();
}

async function handleScheduled(env) {
  const nowInfo = kyivNow();
  const todayStr = nowInfo.date;
  await recalculateOverdue(env, todayStr);

  // 1. Нагадування за 30 хвилин до прийому (перевіряється кожні 15 хв)
  const apptsRes = await env.DB.prepare("SELECT * FROM appointments WHERE visit_date = ? AND status = 'Записаний' AND reminded_30m = 0").bind(todayStr).all();
  const staffRes = await env.DB.prepare('SELECT * FROM staff WHERE is_active = 1').all();
  const activeStaff = staffRes.results || [];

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

  // 2. 07:00 — автогенерація циклічних завдань за 3 робочі дні
  if (nowInfo.hour === 7) {
    await runCronOnce(env, `cron:recurring:${todayStr}`, async () => {
      const targetIso = addWorkingDaysIso(todayStr, 3);
      const tDt = new Date(`${targetIso}T12:00:00Z`);
      const targetDow = tDt.getUTCDay() === 0 ? 7 : tDt.getUTCDay();
      const targetDay = tDt.getUTCDate();
      const targetMonth = tDt.getUTCMonth() + 1;
      const lastDay = new Date(Date.UTC(tDt.getUTCFullYear(), targetMonth, 0)).getUTCDate();

      const [tplRes, bRes, exRes] = await env.DB.batch([
        env.DB.prepare('SELECT * FROM recurring_templates WHERE is_active = 1'),
        env.DB.prepare('SELECT * FROM bureaus WHERE is_active = 1'),
        env.DB.prepare('SELECT title, deadline, bureau_id FROM tasks WHERE deadline = ?').bind(targetIso)
      ]);
      const bureaus = bRes.results || [];
      const existing = exRes.results || [];

      for (const tpl of (tplRes.results || [])) {
        const trig = Number(tpl.day_trigger) || 1;
        let matches = false;
        if (tpl.frequency === 'weekly') matches = targetDow === trig;
        else if (tpl.frequency === 'monthly') matches = targetDay === Math.min(trig, lastDay);
        else if (tpl.frequency === 'quarterly') matches = [3, 6, 9, 12].includes(targetMonth) && targetDay === Math.min(trig, lastDay);
        if (!matches) continue;

        const targetBureaus = String(tpl.target_bureau_ids || 'ALL').trim().toUpperCase() === 'ALL'
          ? bureaus.map((b) => b.id)
          : String(tpl.target_bureau_ids).split(',').map((x) => x.trim()).filter(Boolean);

        for (const bId of targetBureaus) {
          if (existing.some((t) => t.title === tpl.title && t.bureau_id === bId)) continue;
          const assignee = activeStaff.find((s) => s.bureau_id === bId && s.role === 'BUREAU_HEAD')
            || activeStaff.find((s) => s.bureau_id === bId)
            || activeStaff[0];
          const newId = `REC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
          await env.DB.prepare(
            'INSERT INTO tasks (id, created_at, author_id, bureau_id, assignee_id, title, description, priority, deadline, status, report_text, closed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).bind(newId, nowInfo.iso, 'S01', bId, assignee?.id || 'S01', tpl.title, tpl.description || '', 'Важливий', targetIso, 'Нове', '', '').run();
          if (assignee?.telegram_chat_id) {
            await sendTelegram(
              env,
              assignee.telegram_chat_id,
              `<b>[ПЛАНОВЕ ЦИКЛІЧНЕ ЗАВДАННЯ]</b>\n<b>Назва:</b> ${escTg(tpl.title)}\n<b>Виконати до:</b> ${targetIso}`,
              { inline_keyboard: [[{ text: '▶️ Взяти в роботу', callback_data: `tsk:work:${newId}` }]] }
            );
          }
        }
      }
    });
  }

  // 3. 09:00 / 12:00 / 15:00 — дайджести та зведений звіт керівництву
  if (nowInfo.hour === 9 || nowInfo.hour === 12 || nowInfo.hour === 15) {
    await runCronOnce(env, `cron:digest:${todayStr}:${nowInfo.hour}`, async () => {
      for (const s of activeStaff) {
        if (s.telegram_chat_id) await sendPersonalDigest(env, s, nowInfo, false);
      }
      const period = nowInfo.hour < 12 ? 'РАНКОВИЙ' : (nowInfo.hour < 15 ? 'ДЕННИЙ' : 'ПІСЛЯОБІДНІЙ');
      const adminText = await buildAdminSummaryText(env, nowInfo, `ЗВЕДЕНИЙ ${period}`);
      for (const adm of activeStaff.filter((s) => s.role === 'ADMIN' && s.telegram_chat_id)) {
        await sendTelegram(env, adm.telegram_chat_id, adminText);
      }
    });
  }

  // 4. 17:00 — нагадування про завтрашні дедлайни
  if (nowInfo.hour === 17) {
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
        myT.forEach((t) => lines.push(`• Завдання: ${escTg(t.title)}`));
        myD.forEach((d) => lines.push(`• Доручення: ${escTg(d.summary)}`));
        await sendTelegram(env, s.telegram_chat_id, lines.join('\n'));
      }
    });
  }

  // 5. 21:00 — щоденний автобекап D1 у Google Таблиці
  if (nowInfo.hour === 21 && env.GAS_WEB_APP_URL) {
    await runCronOnce(env, `cron:backup:${todayStr}`, async () => {
      const [bRes, sRes, tRes, dRes, aRes, avRes, rRes, logRes] = await env.DB.batch([
        env.DB.prepare('SELECT * FROM bureaus ORDER BY rowid'),
        env.DB.prepare('SELECT id, full_name, position, short_position, bureau_id, email, phone, role, telegram_chat_id, is_active FROM staff ORDER BY id'),
        env.DB.prepare('SELECT * FROM tasks ORDER BY created_at DESC'),
        env.DB.prepare('SELECT * FROM directives ORDER BY created_at DESC'),
        env.DB.prepare('SELECT * FROM appointments ORDER BY visit_date, visit_time'),
        env.DB.prepare('SELECT * FROM availability ORDER BY date, staff_id'),
        env.DB.prepare('SELECT * FROM recurring_templates ORDER BY id'),
        env.DB.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200')
      ]);
      const data = {
        Bureaus: (bRes.results || []).map((r) => Object.assign({}, r, { is_active: Boolean(r.is_active) })),
        Staff: (sRes.results || []).map((r) => Object.assign({}, r, { is_active: Boolean(r.is_active) })),
        Tasks: tRes.results || [],
        Directives: dRes.results || [],
        Appointments: (aRes.results || []).map((r) => Object.assign({}, r, { is_repeat: Boolean(r.is_repeat) })),
        Availability: avRes.results || [],
        RecurringTemplates: (rRes.results || []).map((r) => Object.assign({}, r, { is_active: Boolean(r.is_active) })),
        AuditLog: logRes.results || []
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
