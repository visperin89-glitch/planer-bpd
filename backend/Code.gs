/**
 * ============================================================================
 * РОБОЧИЙ ПЛАНЕР ОДЕСЬКОГО ВІДДІЛУ НАДАННЯ БЕЗОПЛАТНОЇ ПРАВНИЧОЇ ДОПОМОГИ
 * Google Apps Script Backend (REST API, 7 аркушів БД, Telegram Webhook і тригери)
 * ============================================================================
 */

var SHEET_SCHEMAS = {
  Bureaus: ['id', 'name', 'short_name', 'address', 'mail_address', 'phone', 'shelter_address', 'is_active', 'inactive_from_date', 'inactive_to_date', 'inactive_time_from', 'inactive_time_to', 'inactive_reason'],
  Staff: ['id', 'full_name', 'position', 'short_position', 'bureau_id', 'email', 'phone', 'role', 'telegram_chat_id', 'is_active', 'acting_head_mode', 'acting_head_from', 'acting_head_to'],
  Tasks: ['id', 'created_at', 'author_id', 'bureau_id', 'assignee_id', 'title', 'description', 'priority', 'deadline', 'deadline_time', 'status', 'report_text', 'closed_at', 'overdue_notified'],
  Directives: ['id', 'created_at', 'initiator', 'askod_ref', 'summary', 'bureau_id', 'assignee_id', 'intermediate_date', 'deadline', 'deadline_time', 'status', 'result_text'],
  Appointments: ['id', 'ticket_number', 'bureau_id', 'staff_id', 'visit_date', 'visit_time', 'duration_min', 'client_name', 'client_phone', 'internal_note', 'is_repeat', 'status', 'created_by', 'reminded_30m'],
  Availability: ['id', 'staff_id', 'date', 'status', 'note', 'time_from', 'time_to'],
  RecurringTemplates: ['id', 'title', 'description', 'frequency', 'day_trigger', 'target_bureau_ids', 'is_active'],
  AuditLog: ['id', 'created_at', 'actor_id', 'actor_name', 'actor_email', 'action', 'entity', 'entity_id', 'summary'],
  Clients: ['id', 'full_name', 'phone', 'email', 'address', 'passport_info', 'rnokpp', 'birth_date', 'category', 'bureau_id', 'staff_id', 'notes', 'created_by', 'created_at', 'updated_at'],
  ClientCases: ['id', 'client_id', 'kias_number', 'service_type', 'case_title', 'assigned_type', 'bureau_id', 'staff_id', 'lawyer_name', 'status', 'grant_order_num', 'grant_order_date', 'auth_order_num', 'auth_order_date', 'auth_bureau_id', 'auth_staff_id', 'auth_lawyer_name', 'replace_order_num', 'replace_order_date', 'terminate_order_num', 'terminate_order_date', 'extra_orders_json', 'dossier_checklist_json', 'notes', 'created_by', 'created_at', 'updated_at'],
  DirectoryOrgs: ['id', 'category', 'name', 'short_name', 'district', 'address', 'edrpou', 'email', 'phone', 'court_fee_info', 'notes', 'is_active', 'updated_at'],
  Nakaz10Cases: ['id', 'staff_id', 'bureau_id', 'client_pib', 'kias_number', 'updated_at', 'deleted_at', 'payload_json']
};

var BLOCKING_STATUSES = ['Відпустка', 'Лікарняний', 'Відрядження', 'Виїзний прийом', 'Правопросвітництво'];

/**
 * Первинна ініціалізація бази даних (7 аркушів + 6 бюро + 11 працівників + шаблони).
 * Запускається вручну 1 раз після створення Google Таблиці.
 */
function setupDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  Object.keys(SHEET_SCHEMAS).forEach(function (sheetName) {
    var headers = SHEET_SCHEMAS[sheetName];
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, headers.length)
        .setBackground('#286E28')
        .setFontColor('#FFFFFF')
        .setFontWeight('bold');
    }
  });

  // Заповнення 6 підпорядкованих бюро
  var bureausSheet = ss.getSheetByName('Bureaus');
  if (bureausSheet.getLastRow() <= 1) {
    var initialBureaus = [
      ['B1', 'Одеське бюро правничої допомоги № 1', 'Одеське БПД № 1', 'м. Одеса, вул. Разумовська, 37', '', '(048) 763-05-75', '', true, '', '', '', '', ''],
      ['B3', 'Одеське бюро правничої допомоги № 3', 'Одеське БПД № 3', 'м. Одеса, вул. Академіка Заболотного, 6', '', '(048) 758-05-13', '', true, '', '', '', '', ''],
      ['B4', 'Одеське бюро правничої допомоги № 4', 'Одеське БПД № 4', 'м. Одеса, вул. Павла Зеленого (колишня Коблевська), 41', '', '(048) 726-14-45', '', true, '', '', '', '', ''],
      ['BIL', 'Біляївське бюро правничої допомоги', 'Біляївське БПД', 'вул. Кіпенка, 6, м. Біляївка, Одеський район, Одеська область, 67602', '', '(04852) 2-12-22', '', true, '', '', '', '', ''],
      ['DOB', 'Доброславське бюро правничої допомоги', 'Доброславське БПД', 'вул. Центральна, 75, с-ще. Доброслав, Одеський р-н., Одеська обл., 67500', '', '(04855) 9-16-16', '', true, '', '', '', '', ''],
      ['B6', 'Овідіопольське бюро правничої допомоги', 'Овідіопольське БПД', 'вул. Тараса Шевченка, 169, с. Овідіополь, Одеський район., Одеська область – кабінет 311', '', '(048) 726-14-45', '', true, '', '', '', '', '']
    ];
    bureausSheet.getRange(2, 1, initialBureaus.length, SHEET_SCHEMAS.Bureaus.length).setValues(initialBureaus);
  }

  // Заповнення штатного розпису (керівництво + 6 бюро)
  var staffSheet = ss.getSheetByName('Staff');
  if (staffSheet.getLastRow() <= 1) {
    var initialStaff = [
      ['S01', 'Туровський Ігор Сергійович', 'Начальник Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги', 'Начальник Одеського відділу', 'DEPT', 'ihor.turovskyi@legalaid.od.ua', '(048) 726-14-45', 'ADMIN', '', true, '', '', ''],
      ['S02', 'Пучкова Інна Василівна', 'Заступник начальника Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги', 'Заст. начальника відділу', 'DEPT', 'inna.puchkova@legalaid.od.ua', '(048) 726-14-45', 'ADMIN', '', true, '', '', ''],
      ['S03', 'Кононенко Марина Олександрівна', 'Юрист', 'Юрист', 'B1', 'maryna.kononenko@legalaid.od.ua', '(048) 763-05-75', 'USER', '', true, '', '', ''],
      ['S04', 'Антоновська Богдана Вячеславівна', 'Юрист', 'Юрист', 'B3', 'bohdana.antonovska@legalaid.od.ua', '(048) 758-05-13', 'USER', '', true, '', '', ''],
      ['S05', 'Пихтін Максим Олегович', 'Начальник бюро', 'Начальник бюро', 'B4', 'maksym.pykhtin@legalaid.od.ua', '(048) 726-14-45', 'BUREAU_HEAD', '', true, '', '', ''],
      ['S06', 'Кривопиша Анастасія Олександрівна', 'Юрист', 'Юрист', 'B4', 'anastasiia.kryvopysha@legalaid.od.ua', '(048) 726-14-45', 'USER', '', true, '', '', ''],
      ['S07', 'Гой Ірина Михайлівна', 'Юрист', 'Юрист', 'B4', 'iryna.hoi@legalaid.od.ua', '(048) 726-14-45', 'USER', '', true, '', '', ''],
      ['S08', 'Віюк Валерія Юріївна', 'Помічник юриста', 'Помічник юриста', 'B4', 'valeriia.viiuk@legalaid.od.ua', '(048) 726-14-45', 'USER', '', true, '', '', ''],
      ['S09', 'Кіцнак Катерина Миколаївна', 'Помічник юриста', 'Помічник юриста', 'B4', 'kateryna.kitsnak@legalaid.od.ua', '(048) 726-14-45', 'USER', '', true, '', '', ''],
      ['S10', 'Олефір Вікторія Миколаївна', 'Юрист', 'Юрист', 'BIL', 'viktoriia.olefir@legalaid.od.ua', '(04852) 2-12-22', 'USER', '', true, '', '', ''],
      ['S11', 'Мацуєва Ірина Леонідівна', 'Помічник юриста', 'Помічник юриста', 'DOB', 'iryna.matsuieva@legalaid.od.ua', '(04855) 9-16-16', 'USER', '', true, '', '', '']
    ];
    staffSheet.getRange(2, 1, initialStaff.length, SHEET_SCHEMAS.Staff.length).setValues(initialStaff);
  }

  // Початкові шаблони циклічних завдань
  var recSheet = ss.getSheetByName('RecurringTemplates');
  if (recSheet.getLastRow() <= 1) {
    var initialRec = [
      ['REC-01', 'Щотижневий звіт по зверненнях КІАС', 'Звірка зареєстрованих звернень у системі КІАС по всіх підпорядкованих бюро.', 'weekly', '5', 'ALL', true],
      ['REC-02', 'Щомісячний звіт щодо правопросвітницьких заходів', 'Узагальнення проведених правопросвітницьких заходів та виїзних прийомів для передачі через АСКОД.', 'monthly', '28', 'B1,B3,B4,BIL,DOB', true],
      ['REC-03', 'Щоквартальний аналітичний огляд представництва інтересів у суді', 'Формування квартальної статистики по дорученнях на надання БВПД.', 'quarterly', '25', 'B1,B3,B4,BIL', true]
    ];
    recSheet.getRange(2, 1, initialRec.length, SHEET_SCHEMAS.RecurringTemplates.length).setValues(initialRec);
  }

  Object.keys(SHEET_SCHEMAS).forEach(function (sheetName) {
    var sh = ss.getSheetByName(sheetName);
    sh.autoResizeColumns(1, SHEET_SCHEMAS[sheetName].length);
  });

  // Видалення порожнього стандартного аркуша, якщо він зайвий
  var defaultSheet = ss.getSheetByName('Аркуш1') || ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 7 && defaultSheet.getLastRow() === 0) {
    ss.deleteSheet(defaultSheet);
  }
}

/**
 * Видалення старих часових тригерів GAS, оскільки весь розклад, нагадування та Telegram-бот
 * тепер обслуговуються миттєвим Cloudflare Worker `planer-bpd-tg` (Cron кожні 15 хв + Webhook).
 */
function setupTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function (tr) {
    var fn = tr.getHandlerFunction();
    if (fn === 'processRecurringTasks' || fn === 'dailyMorningDigest' || fn === 'pollTelegramUpdates') {
      ScriptApp.deleteTrigger(tr);
    }
  });
}

function deleteTelegramWebhook_() {
  var token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN');
  if (!token) return;
  token = String(token).trim();
  UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/deleteWebhook?drop_pending_updates=false', {
    muteHttpExceptions: true
  });
}

/**
 * Опитування Telegram Bot API (getUpdates) раз на хвилину для стабільної роботи /start та /today.
 */
function pollTelegramUpdates() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('TELEGRAM_BOT_TOKEN');
  if (!token) return;
  token = String(token).trim();

  var lastId = Number(props.getProperty('TELEGRAM_LAST_UPDATE_ID') || '0');
  var url = 'https://api.telegram.org/bot' + token + '/getUpdates?timeout=0' + (lastId ? ('&offset=' + (lastId + 1)) : '');
  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) return;

  var json = JSON.parse(resp.getContentText() || '{}');
  if (!json.ok || !Array.isArray(json.result) || !json.result.length) return;

  var maxId = lastId;
  json.result.forEach(function (u) {
    if (u.update_id > maxId) maxId = u.update_id;
  });
  props.setProperty('TELEGRAM_LAST_UPDATE_ID', String(maxId));

  json.result.forEach(function (update) {
    try {
      handleTelegramWebhook_(update);
    } catch (err) {
      Logger.log('pollTelegramUpdates item error: ' + err.message);
    }
  });
}

/**
 * Реєстрація Webhook для Telegram-бота (через зовнішній HTTPS-проксі Cloudflare Worker `planer-bpd-tg`).
 */
function setTelegramWebhook(webAppUrl, secretToken) {
  var token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN');
  if (!token) throw new Error('Не задано TELEGRAM_BOT_TOKEN у Властивостях скрипта');
  token = String(token).trim();
  var url = 'https://api.telegram.org/bot' + token + '/setWebhook?url=' + encodeURIComponent(webAppUrl);
  if (secretToken) {
    url += '&secret_token=' + encodeURIComponent(String(secretToken).trim());
  }
  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  return resp.getContentText();
}

// ==================== REST API (doGet / doPost) ====================

function verifyProxySecret_(body, e) {
  var expected = PropertiesService.getScriptProperties().getProperty('PROXY_SECRET');
  if (!expected) return true; // Сумісність, доки PROXY_SECRET ще не задано у Властивостях скрипта
  var provided = (body && body.proxy_secret) || (e && e.parameter && e.parameter.secret) || '';
  return String(provided).trim() === String(expected).trim();
}

function syncFullBackup_(data) {
  if (!data || typeof data !== 'object') throw new Error('Порожні дані для бекапу');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEET_SCHEMAS).forEach(function (sheetName) {
    var headers = SHEET_SCHEMAS[sheetName];
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) sheet = ss.insertSheet(sheetName);
    var rows = Array.isArray(data[sheetName]) ? data[sheetName] : [];
    sheet.clearContents();
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length)
      .setBackground('#286E28')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold');
    if (rows.length) {
      var matrix = rows.map(function (obj) {
        return headers.map(function (h) {
          return obj && obj[h] !== undefined && obj[h] !== null ? obj[h] : '';
        });
      });
      sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
    }
  });
  return { ok: true, backedUpAt: new Date().toISOString() };
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    if (!verifyProxySecret_(null, e)) {
      return jsonResponse_({ ok: false, error: 'Forbidden' });
    }
    var action = params.action || 'getAll';

    if (action === 'ping') {
      return jsonResponse_({ ok: true, service: 'planer-bpd', timestamp: new Date().toISOString() });
    }

    if (action === 'getSheet' && params.sheet && SHEET_SCHEMAS[params.sheet]) {
      return jsonResponse_({ ok: true, sheet: params.sheet, rows: readSheetObjects_(params.sheet) });
    }

    recalculateOverdueStatuses_();

    var data = {};
    Object.keys(SHEET_SCHEMAS).forEach(function (name) {
      data[name] = readSheetObjects_(name);
    });

    return jsonResponse_({ ok: true, data: data, syncedAt: new Date().toISOString() });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var body = JSON.parse(raw);

    // Обробка вхідних повідомлень від Telegram Webhook (HtmlService повертає HTTP 200 без 302-редіректу)
    if (body && (body.message || body.callback_query)) {
      try {
        handleTelegramWebhook_(body);
      } catch (tgErr) {
        Logger.log('Telegram webhook error: ' + tgErr.message);
      }
      return HtmlService.createHtmlOutput('OK');
    }

    lock.waitLock(15000);
    if (!verifyProxySecret_(body, e)) {
      return jsonResponse_({ ok: false, error: 'Forbidden' });
    }
    var action = body.action;
    var sheetName = body.sheet;

    if (action === 'syncFullBackup') {
      return jsonResponse_(syncFullBackup_(body.data));
    }

    if (action === 'sendTestTelegram') {
      var sent = sendTelegramMessage(body.chatId, body.text || 'Тестове сповіщення від Робочого планера Одеського відділу БПД.');
      return jsonResponse_({ ok: sent });
    }

    if (!sheetName || !SHEET_SCHEMAS[sheetName]) {
      return jsonResponse_({ ok: false, error: 'Невідомий аркуш БД: ' + sheetName });
    }

    var record = body.record || {};

    if (action === 'create') {
      if (sheetName === 'Appointments') {
        var check = validateAppointmentServer_(record);
        if (!check.ok) return jsonResponse_({ ok: false, error: check.error });
      }
      if (!record.id) record.id = Utilities.getUuid().slice(0, 8).toUpperCase();
      if ((sheetName === 'Tasks' || sheetName === 'Directives') && !record.created_at) {
        record.created_at = Utilities.formatDate(new Date(), 'Europe/Kyiv', "yyyy-MM-dd'T'HH:mm:ss");
      }
      appendRowObject_(sheetName, record);
      notifyOnCreate_(sheetName, record);
      return jsonResponse_({ ok: true, record: record });
    }

    if (action === 'update') {
      if (sheetName === 'Appointments') {
        var checkUpd = validateAppointmentServer_(record);
        if (!checkUpd.ok) return jsonResponse_({ ok: false, error: checkUpd.error });
      }
      if (sheetName === 'Tasks' && record.status === 'Виконано' && !record.closed_at) {
        record.closed_at = Utilities.formatDate(new Date(), 'Europe/Kyiv', "yyyy-MM-dd'T'HH:mm:ss");
      }
      var updated = updateRowObject_(sheetName, record);
      return jsonResponse_({ ok: updated, record: record });
    }

    if (action === 'delete') {
      var deleted = deleteRowById_(sheetName, body.id || record.id);
      return jsonResponse_({ ok: deleted });
    }

    if (action === 'upsertAvailability') {
      var upserted = upsertAvailability_(record);
      return jsonResponse_({ ok: true, record: upserted });
    }

    return jsonResponse_({ ok: false, error: 'Невідома дія: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

// ==================== ВАЛІДАЦІЯ СЛОТІВ ТА ПРОСТРОЧЕНЬ ====================

function timeToMinutesServer_(hhmm) {
  var parts = String(hhmm || '00:00').split(':');
  return (Number(parts[0] || 0) * 60) + Number(parts[1] || 0);
}

function rangesOverlapServer_(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

function isStaffBlockedRangeServer_(avRows, staffId, dateIso, startMin, endMin, includeAllNonOffice) {
  for (var i = 0; i < avRows.length; i++) {
    var av = avRows[i];
    if (av.staff_id === staffId && av.date === dateIso) {
      if (!av.status || av.status === 'На робочому місці') continue;
      if (!includeAllNonOffice && BLOCKING_STATUSES.indexOf(av.status) === -1) continue;
      if (av.time_from && av.time_to) {
        if (!rangesOverlapServer_(startMin, endMin, timeToMinutesServer_(av.time_from), timeToMinutesServer_(av.time_to))) {
          continue;
        }
      }
      return { blocked: true, status: av.status };
    }
  }
  return { blocked: false, status: '' };
}

function validateAppointmentServer_(record) {
  var dur = Number(record.duration_min) || 30;
  var startMin = timeToMinutesServer_(record.visit_time);
  var endMin = startMin + dur;
  if (endMin > 18 * 60) {
    return { ok: false, error: 'Тривалість прийому виходить за межі робочого часу (після 18:00)' };
  }

  var availRows = readSheetObjects_('Availability');
  var bureaus = readSheetObjects_('Bureaus');
  var staffRows = readSheetObjects_('Staff');
  var appts = readSheetObjects_('Appointments');

  var bureau = null;
  for (var bIdx = 0; bIdx < bureaus.length; bIdx++) {
    if (bureaus[bIdx].id === record.bureau_id) {
      bureau = bureaus[bIdx];
      break;
    }
  }
  if (bureau) {
    if (bureau.is_active === false || String(bureau.is_active).toUpperCase() === 'FALSE') {
      return { ok: false, error: 'Підрозділ неактивний' };
    }
    if (bureau.inactive_from_date && record.visit_date >= bureau.inactive_from_date && record.visit_date <= (bureau.inactive_to_date || bureau.inactive_from_date)) {
      if (bureau.inactive_time_from && bureau.inactive_time_to) {
        if (rangesOverlapServer_(startMin, endMin, timeToMinutesServer_(bureau.inactive_time_from), timeToMinutesServer_(bureau.inactive_time_to))) {
          return { ok: false, error: 'Підрозділ тимчасово неактивний у вибраний час' };
        }
      } else {
        return { ok: false, error: 'Підрозділ тимчасово неактивний у вибрану дату' };
      }
    }
  }

  var bureauStaff = staffRows.filter(function (s) {
    return s.bureau_id === record.bureau_id && s.is_active !== false && String(s.is_active).toUpperCase() !== 'FALSE';
  });

  if (bureauStaff.length === 1) {
    var soleBlock = isStaffBlockedRangeServer_(availRows, bureauStaff[0].id, record.visit_date, startMin, endMin, true);
    if (soleBlock.blocked) {
      return { ok: false, error: 'Підрозділ автоматично неактивний: єдиний юрист у статусі «' + soleBlock.status + '»' };
    }
  }

  if (record.staff_id) {
    var stBlock = isStaffBlockedRangeServer_(availRows, record.staff_id, record.visit_date, startMin, endMin, true);
    if (stBlock.blocked) {
      return { ok: false, error: 'Запис заблоковано: фахівець у статусі «' + stBlock.status + '»' };
    }

    for (var j = 0; j < appts.length; j++) {
      var a = appts[j];
      if (
        a.id !== record.id &&
        a.staff_id === record.staff_id &&
        a.visit_date === record.visit_date &&
        a.status !== 'Перенесено' &&
        a.status !== "Клієнт не з'явився"
      ) {
        var aStart = timeToMinutesServer_(a.visit_time);
        var aEnd = aStart + (Number(a.duration_min) || 30);
        if (rangesOverlapServer_(aStart, aEnd, startMin, endMin)) {
          return { ok: false, error: 'Подвійне бронювання слота заборонено для цього фахівця' };
        }
      }
    }
    return { ok: true };
  }

  if (bureauStaff.length > 0) {
    var freeCount = bureauStaff.filter(function (s) {
      return !isStaffBlockedRangeServer_(availRows, s.id, record.visit_date, startMin, endMin, bureauStaff.length === 1).blocked;
    }).length;
    var overlapCount = appts.filter(function (a) {
      if (a.id === record.id || a.bureau_id !== record.bureau_id || a.visit_date !== record.visit_date) return false;
      if (a.status === 'Перенесено' || a.status === "Клієнт не з'явився") return false;
      var aStart = timeToMinutesServer_(a.visit_time);
      var aEnd = aStart + (Number(a.duration_min) || 30);
      return rangesOverlapServer_(aStart, aEnd, startMin, endMin);
    }).length;
    if (freeCount === 0 || overlapCount >= freeCount) {
      return { ok: false, error: 'Усі доступні фахівці підрозділу зайняті у вибраний проміжок часу' };
    }
  }

  return { ok: true };
}

function recalculateOverdueStatuses_() {
  var todayStr = Utilities.formatDate(new Date(), 'Europe/Kyiv', 'yyyy-MM-dd');
  ['Tasks', 'Directives'].forEach(function (sheetName) {
    var rows = readSheetObjects_(sheetName);
    rows.forEach(function (r) {
      if (r.deadline && r.deadline < todayStr && r.status !== 'Виконано' && r.status !== 'Прострочено') {
        r.status = 'Прострочено';
        updateRowObject_(sheetName, r);
      }
    });
  });
}

// ==================== TELEGRAM-ІНТЕГРАЦІЯ ====================

function sendTelegramMessage(chatId, text) {
  if (!chatId || !text) return false;
  var token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN');
  if (!token) return false;
  token = String(token).trim();

  var url = 'https://api.telegram.org/bot' + token + '/sendMessage';
  var payload = {
    chat_id: String(chatId),
    text: text,
    parse_mode: 'HTML',
    disable_web_page_preview: true
  };

  var resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  return resp.getResponseCode() === 200;
}

function notifyOnCreate_(sheetName, record) {
  var staffRows = readSheetObjects_('Staff');
  var assignee = null;
  for (var i = 0; i < staffRows.length; i++) {
    if (staffRows[i].id === record.assignee_id) {
      assignee = staffRows[i];
      break;
    }
  }
  if (!assignee || !assignee.telegram_chat_id) return;

  if (sheetName === 'Tasks' && record.priority === 'Терміновий') {
    var taskMsg = '<b>[ТЕРМІНОВЕ ЗАВДАННЯ]</b>\n' +
      '<b>Назва:</b> ' + escapeTg_(record.title) + '\n' +
      '<b>Контрольний строк:</b> ' + escapeTg_(record.deadline) + '\n' +
      (record.description ? ('<b>Опис:</b> ' + escapeTg_(record.description)) : '');
    sendTelegramMessage(assignee.telegram_chat_id, taskMsg);
  }

  if (sheetName === 'Directives') {
    var dirMsg = '<b>[НОВЕ ДОРУЧЕННЯ КЕРІВНИЦТВА]</b>\n' +
      '<b>Ініціатор:</b> ' + escapeTg_(record.initiator) + '\n' +
      (record.askod_ref ? ('<b>АСКОД:</b> ' + escapeTg_(record.askod_ref) + '\n') : '') +
      '<b>Зміст:</b> ' + escapeTg_(record.summary) + '\n' +
      '<b>Фінальний строк:</b> ' + escapeTg_(record.deadline);
    sendTelegramMessage(assignee.telegram_chat_id, dirMsg);
  }
}

function bindTelegramByEmail_(chatId, emailArg, staffRows) {
  var email = String(emailArg || '').trim().toLowerCase();
  for (var i = 0; i < staffRows.length; i++) {
    if (String(staffRows[i].email).trim().toLowerCase() === email) {
      staffRows[i].telegram_chat_id = chatId;
      updateRowObject_('Staff', staffRows[i]);
      sendTelegramMessage(chatId, 'Профіль <b>' + escapeTg_(staffRows[i].full_name) + '</b> успішно підключено до сповіщень планера БПД!\nДоступна команда: /today');
      return;
    }
  }
  sendTelegramMessage(chatId, 'Працівника з email <code>' + escapeTg_(email) + '</code> не знайдено у штатному розписі.');
}

function handleTelegramWebhook_(update) {
  var msg = update.message;
  if (!msg || !msg.chat || !msg.text) return;

  var chatId = String(msg.chat.id);
  var text = String(msg.text).trim();
  var cmd = text.split(/\s+/)[0].split('@')[0].toLowerCase();
  var staffRows = readSheetObjects_('Staff');

  if (cmd === '/start') {
    var parts = text.split(/\s+/);
    if (parts.length > 1) {
      bindTelegramByEmail_(chatId, parts[1], staffRows);
      return;
    }
    sendTelegramMessage(chatId, 'Вітаємо у боті <b>Одеського відділу БПД</b>!\nВаш Chat ID: <code>' + chatId + '</code>\nДля автоматичної прив\'язки надішліть свій службовий email (наприклад, <code>ihor.turovskyi@legalaid.od.ua</code>) або команду <code>/start ваш_email@legalaid.od.ua</code>.\nДоступна команда: /today');
    return;
  }

  // Підтримка прямої відправки email без /start
  if (text.indexOf('@') !== -1 && text.indexOf(' ') === -1) {
    bindTelegramByEmail_(chatId, text, staffRows);
    return;
  }

  if (cmd === '/today') {
    var user = null;
    for (var j = 0; j < staffRows.length; j++) {
      if (String(staffRows[j].telegram_chat_id) === chatId) {
        user = staffRows[j];
        break;
      }
    }
    if (!user) {
      sendTelegramMessage(chatId, 'Ваш Chat ID (<code>' + chatId + '</code>) ще не прив\'язано. Надішліть свій службовий email або виконайте <code>/start email</code>.');
      return;
    }
    sendPersonalDigest_(user);
    return;
  }

  sendTelegramMessage(chatId, 'Доступні команди:\n• <code>/start ваш_email@legalaid.od.ua</code> — прив\'язка профілю\n• /today — план завдань та клієнтів на сьогодні');
}

/**
 * Щоденний дайджест (09:00 / 12:00 / 15:00):
 * 1) Кожному працівнику — його дедлайни на сьогодні та записані клієнти.
 * 2) Керівництву (ADMIN) — зведена статистика по 6 бюро, перелік прострочених завдань та відсутніх за табелем.
 */
function dailyMorningDigest() {
  recalculateOverdueStatuses_();
  var now = new Date();
  var todayStr = Utilities.formatDate(now, 'Europe/Kyiv', 'yyyy-MM-dd');
  var timeStr = Utilities.formatDate(now, 'Europe/Kyiv', 'HH:mm');
  var hourKyiv = Number(Utilities.formatDate(now, 'Europe/Kyiv', 'H'));
  var staffRows = readSheetObjects_('Staff');
  var bureaus = readSheetObjects_('Bureaus');
  var tasks = readSheetObjects_('Tasks');
  var directives = readSheetObjects_('Directives');
  var appts = readSheetObjects_('Appointments');
  var avail = readSheetObjects_('Availability');

  // 1. Персональні дайджести
  staffRows.forEach(function (s) {
    if (s.is_active !== false && s.telegram_chat_id) {
      sendPersonalDigest_(s, todayStr, tasks, directives, appts, timeStr, hourKyiv);
    }
  });

  // 2. Зведений звіт керівництву (ADMIN)
  var admins = staffRows.filter(function (s) {
    return s.role === 'ADMIN' && s.is_active !== false && s.telegram_chat_id;
  });
  if (!admins.length) return;

  var bureauLines = bureaus.map(function (b) {
    var bTasks = tasks.filter(function (t) { return t.bureau_id === b.id && t.status !== 'Виконано'; }).length;
    var bAppts = appts.filter(function (a) { return a.bureau_id === b.id && a.visit_date === todayStr && a.status !== 'Перенесено'; }).length;
    return '• ' + escapeTg_(b.name) + ': завд. <b>' + bTasks + '</b>, клієнтів <b>' + bAppts + '</b>';
  });

  var overdueList = tasks.filter(function (t) { return t.status === 'Прострочено'; });
  var overdueLines = overdueList.length
    ? overdueList.slice(0, 15).map(function (t) {
        return '• ' + escapeTg_(t.title) + ' (строк: ' + escapeTg_(t.deadline) + ')';
      })
    : ['• Прострочених завдань немає'];

  var awayToday = avail.filter(function (a) {
    return a.date === todayStr && a.status !== 'На робочому місці';
  });
  var awayLines = awayToday.length
    ? awayToday.map(function (a) {
        var st = staffRows.filter(function (x) { return x.id === a.staff_id; })[0];
        var tLbl = (a.time_from && a.time_to) ? (' (' + a.time_from + '–' + a.time_to + ')') : '';
        return '• ' + escapeTg_(st ? st.full_name : a.staff_id) + ' — <i>' + escapeTg_(a.status + tLbl) + '</i>';
      })
    : ['• Усі працівники на робочому місці'];

  var periodLabel = hourKyiv < 12 ? 'РАНКОВИЙ' : (hourKyiv < 15 ? 'ДЕННИЙ' : 'ПІСЛЯОБІДНІЙ');

  var adminText =
    '<b>ЗВЕДЕНИЙ ' + periodLabel + ' ЗВІТ ОДЕСЬКОГО ВІДДІЛУ БПД (' + todayStr + ' · ' + timeStr + ')</b>\n\n' +
    '<b>Статистика по 6 бюро:</b>\n' + bureauLines.join('\n') + '\n\n' +
    '<b>Прострочені завдання (' + overdueList.length + '):</b>\n' + overdueLines.join('\n') + '\n\n' +
    '<b>Табель присутності (відсутні / виїзні / чергування):</b>\n' + awayLines.join('\n');

  admins.forEach(function (adm) {
    sendTelegramMessage(adm.telegram_chat_id, adminText);
  });
}

function sendPersonalDigest_(staffMember, todayStr, tasks, directives, appts, timeStr, hourKyiv) {
  var now = new Date();
  todayStr = todayStr || Utilities.formatDate(now, 'Europe/Kyiv', 'yyyy-MM-dd');
  timeStr = timeStr || Utilities.formatDate(now, 'Europe/Kyiv', 'HH:mm');
  hourKyiv = (hourKyiv !== undefined) ? hourKyiv : Number(Utilities.formatDate(now, 'Europe/Kyiv', 'H'));
  tasks = tasks || readSheetObjects_('Tasks');
  directives = directives || readSheetObjects_('Directives');
  appts = appts || readSheetObjects_('Appointments');

  var myTodayTasks = tasks.filter(function (t) {
    return t.assignee_id === staffMember.id && t.status !== 'Виконано' && (t.deadline <= todayStr || t.status === 'Прострочено');
  });
  var myTodayDirs = directives.filter(function (d) {
    return d.assignee_id === staffMember.id && d.status !== 'Виконано' && (d.deadline <= todayStr || d.intermediate_date === todayStr);
  });
  var myTodayAppts = appts.filter(function (a) {
    return (a.staff_id === staffMember.id || (!a.staff_id && a.bureau_id === staffMember.bureau_id)) &&
      a.visit_date === todayStr && a.status !== 'Перенесено';
  }).sort(function (x, y) { return String(x.visit_time).localeCompare(String(y.visit_time)); });

  var greeting = hourKyiv < 12 ? 'Доброго ранку' : 'Доброго дня';
  var lines = ['<b>' + greeting + ', ' + escapeTg_(staffMember.full_name) + '!</b>', 'Актуальний план на сьогодні (' + todayStr + ' · ' + timeStr + '):', ''];
  lines.push('<b>Дедлайни завдань (' + myTodayTasks.length + '):</b>');
  if (myTodayTasks.length) {
    myTodayTasks.forEach(function (t) {
      lines.push('• [' + escapeTg_(t.status) + '] ' + escapeTg_(t.title) + ' (до ' + escapeTg_(t.deadline) + ')');
    });
  } else {
    lines.push('• Термінових дедлайнів на сьогодні немає');
  }

  if (myTodayDirs.length) {
    lines.push('');
    lines.push('<b>Доручення на контролі (' + myTodayDirs.length + '):</b>');
    myTodayDirs.forEach(function (d) {
      lines.push('• ' + escapeTg_(d.summary) + ' (' + escapeTg_(d.askod_ref || 'без №') + ')');
    });
  }

  lines.push('');
  lines.push('<b>Записані клієнти (' + myTodayAppts.length + '):</b>');
  if (myTodayAppts.length) {
    myTodayAppts.forEach(function (a) {
      var dur = Number(a.duration_min) || 30;
      var tEndMins = timeToMinutesServer_(a.visit_time) + dur;
      var tEnd = String(Math.floor(tEndMins / 60)).padStart(2, '0') + ':' + String(tEndMins % 60).padStart(2, '0');
      var tLabel = dur > 30 ? (a.visit_time + '–' + tEnd) : a.visit_time;
      var phLabel = a.client_phone ? a.client_phone : 'без телефону';
      lines.push('• ' + escapeTg_(tLabel) + ' — ' + escapeTg_(a.client_name) + ' (' + escapeTg_(phLabel) + ')');
    });
  } else {
    lines.push('• Записів клієнтів на сьогодні немає');
  }

  sendTelegramMessage(staffMember.telegram_chat_id, lines.join('\n'));
}

/**
 * Автоматична генерація циклічних завдань за 3 робочі дні до планової дати (07:00).
 */
function processRecurringTasks() {
  var templates = readSheetObjects_('RecurringTemplates');
  var existingTasks = readSheetObjects_('Tasks');
  var staffRows = readSheetObjects_('Staff');
  var bureaus = readSheetObjects_('Bureaus');

  var targetDate = addWorkingDays_(new Date(), 3);
  var targetIso = Utilities.formatDate(targetDate, 'Europe/Kyiv', 'yyyy-MM-dd');
  var targetDow = Number(Utilities.formatDate(targetDate, 'Europe/Kyiv', 'u')); // 1=Пн .. 7=Нд
  var targetDay = targetDate.getDate();
  var targetMonth = targetDate.getMonth() + 1;
  var lastDayOfMonth = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 0).getDate();

  templates.forEach(function (tpl) {
    if (tpl.is_active === false || String(tpl.is_active).toUpperCase() === 'FALSE') return;

    var trigNum = Number(tpl.day_trigger) || 1;
    var matches = false;

    if (tpl.frequency === 'weekly') {
      matches = (targetDow === trigNum);
    } else if (tpl.frequency === 'monthly') {
      var effectiveDay = Math.min(trigNum, lastDayOfMonth);
      matches = (targetDay === effectiveDay);
    } else if (tpl.frequency === 'quarterly') {
      var isQuarterEndMonth = (targetMonth === 3 || targetMonth === 6 || targetMonth === 9 || targetMonth === 12);
      var effectiveQDay = Math.min(trigNum, lastDayOfMonth);
      matches = isQuarterEndMonth && (targetDay === effectiveQDay);
    }

    if (!matches) return;

    var targetBureaus = String(tpl.target_bureau_ids || 'ALL').trim().toUpperCase() === 'ALL'
      ? bureaus.filter(function (b) { return b.is_active !== false; }).map(function (b) { return b.id; })
      : String(tpl.target_bureau_ids).split(',').map(function (x) { return x.trim(); }).filter(Boolean);

    targetBureaus.forEach(function (bId) {
      var duplicate = existingTasks.some(function (t) {
        return t.title === tpl.title && t.deadline === targetIso && t.bureau_id === bId;
      });
      if (duplicate) return;

      var assignee = findBureauAssignee_(staffRows, bId);
      var newTask = {
        id: 'REC-' + Utilities.getUuid().slice(0, 6).toUpperCase(),
        created_at: Utilities.formatDate(new Date(), 'Europe/Kyiv', "yyyy-MM-dd'T'HH:mm:ss"),
        author_id: 'S01',
        bureau_id: bId,
        assignee_id: assignee ? assignee.id : 'S01',
        title: tpl.title,
        description: tpl.description || '',
        priority: 'Важливий',
        deadline: targetIso,
        status: 'Нове',
        report_text: '',
        closed_at: ''
      };

      appendRowObject_('Tasks', newTask);
      existingTasks.push(newTask);

      if (assignee && assignee.telegram_chat_id) {
        sendTelegramMessage(
          assignee.telegram_chat_id,
          '<b>[ПЛАНОВЕ ЦИКЛІЧНЕ ЗАВДАННЯ]</b>\n' +
          '<b>Назва:</b> ' + escapeTg_(newTask.title) + '\n' +
          '<b>Виконати до:</b> ' + newTask.deadline + ' (за 3 робочі дні)'
        );
      }
    });
  });
}

// ==================== ДОПОМІЖНІ ФУНКЦІЇ ТАБЛИЦЬ ====================

function ensureSheetHeaders_(sheetName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return null;
  var headers = SHEET_SCHEMAS[sheetName];
  var lastCol = sheet.getLastColumn();
  if (lastCol < headers.length) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setBackground('#286E28')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold');
  }
  return sheet;
}

function readSheetObjects_(sheetName) {
  var sheet = ensureSheetHeaders_(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];

  var headers = SHEET_SCHEMAS[sheetName];
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues();

  return values.map(function (row) {
    var obj = {};
    headers.forEach(function (h, idx) {
      var val = row[idx];
      if (val instanceof Date) {
        if (h === 'visit_date' || h === 'deadline' || h === 'intermediate_date' || h === 'date' || h === 'inactive_from_date' || h === 'inactive_to_date') {
          val = Utilities.formatDate(val, 'Europe/Kyiv', 'yyyy-MM-dd');
        } else if (h === 'visit_time' || h === 'time_from' || h === 'time_to' || h === 'inactive_time_from' || h === 'inactive_time_to') {
          val = Utilities.formatDate(val, 'Europe/Kyiv', 'HH:mm');
        } else {
          val = Utilities.formatDate(val, 'Europe/Kyiv', "yyyy-MM-dd'T'HH:mm:ss");
        }
      }
      obj[h] = val;
    });
    return obj;
  });
}

function appendRowObject_(sheetName, obj) {
  var sheet = ensureSheetHeaders_(sheetName);
  if (!sheet) return;
  var headers = SHEET_SCHEMAS[sheetName];
  var row = headers.map(function (h) {
    return obj[h] !== undefined ? obj[h] : '';
  });
  sheet.appendRow(row);
}

function updateRowObject_(sheetName, obj) {
  var sheet = ensureSheetHeaders_(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return false;
  var headers = SHEET_SCHEMAS[sheetName];
  var idIdx = headers.indexOf('id');
  var ids = sheet.getRange(2, idIdx + 1, sheet.getLastRow() - 1, 1).getValues();

  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(obj.id)) {
      var row = headers.map(function (h) { return obj[h] !== undefined ? obj[h] : ''; });
      sheet.getRange(i + 2, 1, 1, headers.length).setValues([row]);
      return true;
    }
  }
  return false;
}

function deleteRowById_(sheetName, id) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return false;
  var ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) {
      sheet.deleteRow(i + 2);
      return true;
    }
  }
  return false;
}

function upsertAvailability_(obj) {
  var rows = readSheetObjects_('Availability');
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].staff_id === obj.staff_id && rows[i].date === obj.date) {
      obj.id = rows[i].id;
      updateRowObject_('Availability', obj);
      return obj;
    }
  }
  if (!obj.id) obj.id = 'AV-' + obj.staff_id + '-' + obj.date;
  appendRowObject_('Availability', obj);
  return obj;
}

function findBureauAssignee_(staffRows, bureauId) {
  var head = staffRows.filter(function (s) {
    return s.bureau_id === bureauId && s.role === 'BUREAU_HEAD' && s.is_active !== false;
  })[0];
  if (head) return head;
  var member = staffRows.filter(function (s) {
    return s.bureau_id === bureauId && s.is_active !== false;
  })[0];
  if (member) return member;
  return staffRows[0] || null;
}

function addWorkingDays_(startDate, workingDays) {
  var d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  var added = 0;
  while (added < workingDays) {
    d.setDate(d.getDate() + 1);
    var day = d.getDay();
    if (day !== 0 && day !== 6) {
      added++;
    }
  }
  return d;
}

function escapeTg_(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
