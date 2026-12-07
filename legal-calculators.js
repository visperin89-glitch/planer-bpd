/**
 * Юридичні мікрокалькулятори (2.1):
 * 1. Судовий збір (2026, ПМПО 3 328 грн, інстанції, Електронний суд 0.8, пільги ст. 5)
 * 2. Процесуальні строки (ЦПК / КАСУ / ГПК / БВПД: календарні/робочі дні, місяці, роки, перенесення вихідних)
 * 3. Стягнення за ст. 625 ЦК (3% річних + інфляція + пеня) та неустойка по аліментах (ст. 196 СК, 1%/день, ліміт 100%)
 * + Експорт офіційного розрахунку у Word (.docx) через window.docx (docx@8.5.0)
 */
(function (global) {
  'use strict';

  var UA_WEEKDAYS_FULL = [
    'неділя', 'понеділок', 'вівторок', 'середа', 'четвер', "п'ятниця", 'субота'
  ];

  var UA_MONTHS_NOM = [
    'Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень',
    'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'
  ];

  var CLAIM_TYPES = [
    { id: 'civil_prop', label: 'Позов майнового характеру (ЦПК / ГПК)' },
    { id: 'civil_nonprop', label: 'Позов немайнового характеру (ЦПК / ГПК)' },
    { id: 'divorce', label: 'Позов про розірвання шлюбу (фіз. особа)' },
    { id: 'divorce_prop', label: 'Поділ майна при розірванні шлюбу' },
    { id: 'separate', label: 'Заява окремого провадження / забезпечення позову чи доказів / перегляд заочного' },
    { id: 'order_issue', label: 'Заява про видачу судового наказу (ЦПК / ГПК)' },
    { id: 'order_cancel', label: 'Заява про скасування судового наказу' },
    { id: 'admin_nonprop', label: 'Адміністративний позов немайнового характеру (КАСУ)' },
    { id: 'admin_prop', label: 'Адміністративний позов майнового характеру (КАСУ)' }
  ];

  var ART5_EXEMPTIONS = [
    { id: 'alimony', label: 'Стягнення аліментів, оплата праці, захист трудових прав (п. 1, 3 ч. 1 ст. 5)' },
    { id: 'disability', label: 'Особи з інвалідністю I або II групи / законні представники (п. 9 ч. 1 ст. 5)' },
    { id: 'veteran', label: 'УБД, учасники війни, постраждалі учасники Революції Гідності, сім’ї загиблих (п. 13 ч. 1 ст. 5)' },
    { id: 'dv_victim', label: 'Постраждалі від домашнього насильства / насильства за ознакою статі (п. 14 ч. 1 ст. 5)' },
    { id: 'health_crime', label: 'Відшкодування шкоди каліцтвом, ушкодженням здоров’я, смертю або злочином (п. 2, 6 ч. 1 ст. 5)' },
    { id: 'consumer', label: 'Захист прав споживачів (ст. 22 ЗУ «Про захист прав споживачів»)' },
    { id: 'rf_aggression', label: 'Справи щодо збройної агресії РФ (ВПО / встановлення фактів, п. 21, 22 ч. 1 ст. 5)' },
    { id: 'child_rights', label: 'Захист прав та інтересів дитини (ст. 5 / Сімейний кодекс)' },
    { id: 'rehab', label: 'Реабілітовані громадяни / захист соцвиплат ЧАЕС (п. 10 ч. 1 ст. 5)' }
  ];

  var DEADLINE_PRESETS = [
    { label: '7 роб. дн. (1-а зустріч БВПД)', count: 7, unit: 'working_days' },
    { label: '10 днів (Заочне / судовий наказ)', count: 10, unit: 'calendar_days' },
    { label: '15 днів (Відзив / окрема ухвала)', count: 15, unit: 'calendar_days' },
    { label: '20 днів (Апеляція ГПК)', count: 20, unit: 'calendar_days' },
    { label: '30 днів (Апеляція ЦПК/КАСУ / БВПД)', count: 30, unit: 'calendar_days' },
    { label: '6 міс. (Позов КАСУ)', count: 6, unit: 'months' },
    { label: '3 роки (Позовна давність ЦКУ)', count: 3, unit: 'years' }
  ];

  function todayIsoLocal() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function formatMoney(n) {
    var val = Number(n) || 0;
    return val.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function isoToUa(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
    var p = iso.split('-');
    return p[2] + '.' + p[1] + '.' + p[0];
  }

  function parseIsoDate(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    var p = iso.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }

  function dateToIso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function diffCalendarDays(startIso, endIso) {
    var a = parseIsoDate(startIso);
    var b = parseIsoDate(endIso);
    if (!a || !b) return 0;
    var utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    var utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((utcB - utcA) / 86400000);
  }

  function roundMoney(v) {
    return Math.round((Number(v) + Number.EPSILON) * 100) / 100;
  }

  function defaultEndOfMonthSixBack() {
    var d = new Date();
    d.setMonth(d.getMonth() - 3);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01';
  }

  var calcState = {
    activeTab: 'fee',
    fee: {
      pmpo: 3328,
      subject: 'phys',
      claimType: 'civil_prop',
      claimPrice: 100000,
      instance: 'first',
      eCourt: false,
      exemptions: {}
    },
    deadline: {
      startDate: todayIsoLocal(),
      count: 30,
      unit: 'calendar_days',
      rolloverWeekend: true
    },
    debt: {
      subTab: 'art625',
      s625: {
        principal: 50000,
        startDate: defaultEndOfMonthSixBack(),
        endDate: todayIsoLocal(),
        include3Pct: true,
        penaltyRatePerDay: 0,
        inflationRows: []
      },
      alimony: {
        endDate: todayIsoLocal(),
        genStartMonth: (function () {
          var d = new Date();
          d.setMonth(d.getMonth() - 4);
          return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        })(),
        genMonthsCount: 4,
        genMonthlyAmount: 3500,
        rows: []
      }
    }
  };

  function initDefaultRows() {
    if (!calcState.debt.s625.inflationRows.length) {
      calcState.debt.s625.inflationRows = [
        { label: 'Місяць 1', indexPct: 100.8 },
        { label: 'Місяць 2', indexPct: 100.5 },
        { label: 'Місяць 3', indexPct: 100.4 }
      ];
    }
    if (!calcState.debt.alimony.rows.length) {
      generateAlimonyRows();
    }
  }

  function generateAlimonyRows() {
    var al = calcState.debt.alimony;
    var parts = String(al.genStartMonth || '').split('-').map(Number);
    var y = parts[0] || new Date().getFullYear();
    var m = parts[1] || 1;
    var count = Math.max(1, Math.min(60, parseInt(al.genMonthsCount, 10) || 1));
    var amt = Math.max(0, Number(al.genMonthlyAmount) || 0);
    var rows = [];
    for (var i = 0; i < count; i++) {
      var d = new Date(y, (m - 1) + i, 1);
      var ym = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      rows.push({
        month: ym,
        label: UA_MONTHS_NOM[d.getMonth()] + ' ' + d.getFullYear(),
        amount: amt
      });
    }
    al.rows = rows;
  }

  function populateInflationMonthsFromPeriod() {
    var s = calcState.debt.s625;
    var a = parseIsoDate(s.startDate);
    var b = parseIsoDate(s.endDate);
    if (!a || !b || b < a) return false;
    var rows = [];
    var cur = new Date(a.getFullYear(), a.getMonth(), 1);
    var limit = new Date(b.getFullYear(), b.getMonth(), 1);
    var guard = 0;
    while (cur <= limit && guard < 120) {
      rows.push({
        label: UA_MONTHS_NOM[cur.getMonth()] + ' ' + cur.getFullYear(),
        indexPct: 100.0
      });
      cur.setMonth(cur.getMonth() + 1);
      guard++;
    }
    if (rows.length) {
      s.inflationRows = rows;
      return true;
    }
    return false;
  }

  function computeCourtFee() {
    var f = calcState.fee;
    var pmpo = Math.max(1, Number(f.pmpo) || 3328);
    var price = Math.max(0, Number(f.claimPrice) || 0);
    var isLegal = f.subject === 'legal';
    var baseFee = 0;
    var formulaParts = [];

    if (f.claimType === 'civil_prop') {
      if (isLegal) {
        var rawL = price * 0.015;
        var minL = pmpo * 1;
        var maxL = pmpo * 350;
        baseFee = Math.min(maxL, Math.max(minL, rawL));
        formulaParts.push('1,5% від ціни позову (' + formatMoney(price) + ' грн), але не менше 1 ПМПО (' + formatMoney(minL) + ') та не більше 350 ПМПО');
      } else {
        var rawP = price * 0.01;
        var minP = pmpo * 0.4;
        var maxP = pmpo * 5;
        baseFee = Math.min(maxP, Math.max(minP, rawP));
        formulaParts.push('1% від ціни позову (' + formatMoney(price) + ' грн), але не менше 0,4 ПМПО (' + formatMoney(minP) + ') та не більше 5 ПМПО (' + formatMoney(maxP) + ')');
      }
    } else if (f.claimType === 'civil_nonprop' || f.claimType === 'admin_nonprop') {
      baseFee = isLegal ? pmpo * 1 : pmpo * 0.4;
      formulaParts.push((isLegal ? '1 ПМПО' : '0,4 ПМПО') + ' для ' + (isLegal ? 'юридичної особи' : 'фізичної особи'));
    } else if (f.claimType === 'divorce') {
      baseFee = pmpo * 0.4;
      formulaParts.push('0,4 ПМПО (розірвання шлюбу)');
    } else if (f.claimType === 'divorce_prop') {
      var rawDp = price * 0.01;
      var minDp = pmpo * 0.4;
      var maxDp = pmpo * 3;
      baseFee = Math.min(maxDp, Math.max(minDp, rawDp));
      formulaParts.push('1% ціни позову про поділ майна, але від 0,4 ПМПО (' + formatMoney(minDp) + ') до 3 ПМПО (' + formatMoney(maxDp) + ')');
    } else if (f.claimType === 'separate') {
      baseFee = pmpo * 0.2;
      formulaParts.push('0,2 ПМПО (окреме провадження / забезпечення / перегляд заочного рішення)');
    } else if (f.claimType === 'order_issue') {
      baseFee = pmpo * 0.1;
      formulaParts.push('0,1 ПМПО (видача судового наказу)');
    } else if (f.claimType === 'order_cancel') {
      baseFee = pmpo * 0.05;
      formulaParts.push('0,05 ПМПО (скасування судового наказу)');
    } else if (f.claimType === 'admin_prop') {
      if (isLegal) {
        var rawAl = price * 0.015;
        baseFee = Math.min(pmpo * 10, Math.max(pmpo * 1, rawAl));
        formulaParts.push('1,5% ціни адмінпозову (від 1 до 10 ПМПО)');
      } else {
        var rawAp = price * 0.01;
        baseFee = Math.min(pmpo * 5, Math.max(pmpo * 0.4, rawAp));
        formulaParts.push('1% ціни адмінпозову (від 0,4 до 5 ПМПО)');
      }
    }

    var instMult = 1;
    var instLabel = 'Перша інстанція (100%)';
    if (f.instance === 'appeal') {
      instMult = 1.5;
      instLabel = 'Апеляційна скарга (150%)';
    } else if (f.instance === 'cassation') {
      instMult = 2.0;
      instLabel = 'Касаційна скарга (200%)';
    } else if (f.instance === 'newly') {
      instMult = 1.5;
      instLabel = 'Нововиявлені обставини (150%)';
    }

    var afterInst = roundMoney(baseFee * instMult);
    var afterECourt = f.eCourt ? roundMoney(afterInst * 0.8) : afterInst;

    var selectedExemptions = ART5_EXEMPTIONS.filter(function (ex) { return Boolean(f.exemptions[ex.id]); });
    var isExempt = selectedExemptions.length > 0;
    var finalAmount = isExempt ? 0 : afterECourt;

    return {
      pmpo: pmpo,
      baseFee: roundMoney(baseFee),
      instMult: instMult,
      instLabel: instLabel,
      afterInst: afterInst,
      afterECourt: afterECourt,
      isExempt: isExempt,
      selectedExemptions: selectedExemptions,
      finalAmount: finalAmount,
      formulaText: formulaParts.join('; ')
    };
  }

  function computeDeadline() {
    var dl = calcState.deadline;
    var start = parseIsoDate(dl.startDate);
    if (!start) return null;
    var n = Math.max(0, parseInt(dl.count, 10) || 0);
    var res = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    var unitLabel = '';

    if (dl.unit === 'working_days') {
      unitLabel = n + ' робочих днів';
      var added = 0;
      while (added < n) {
        res.setDate(res.getDate() + 1);
        var wd = res.getDay();
        if (wd !== 0 && wd !== 6) added++;
      }
    } else if (dl.unit === 'calendar_days') {
      unitLabel = n + ' календарних днів';
      res.setDate(res.getDate() + n);
    } else if (dl.unit === 'months') {
      unitLabel = n + ' місяців';
      var origDay = res.getDate();
      res.setMonth(res.getMonth() + n);
      if (res.getDate() !== origDay) {
        res.setDate(0);
      }
    } else if (dl.unit === 'years') {
      unitLabel = n + ' років';
      var origMonth = res.getMonth();
      res.setFullYear(res.getFullYear() + n);
      if (res.getMonth() !== origMonth) {
        res.setDate(0);
      }
    }

    var preRolloverIso = dateToIso(res);
    var preRolloverDay = res.getDay();
    var rolledOver = false;
    if (dl.rolloverWeekend && dl.unit !== 'working_days') {
      if (preRolloverDay === 6) {
        res.setDate(res.getDate() + 2);
        rolledOver = true;
      } else if (preRolloverDay === 0) {
        res.setDate(res.getDate() + 1);
        rolledOver = true;
      }
    }

    var finalIso = dateToIso(res);
    var daysFromToday = diffCalendarDays(todayIsoLocal(), finalIso);

    return {
      startIso: dl.startDate,
      unitLabel: unitLabel,
      preRolloverIso: preRolloverIso,
      rolledOver: rolledOver,
      finalIso: finalIso,
      weekdayName: UA_WEEKDAYS_FULL[res.getDay()],
      daysFromToday: daysFromToday
    };
  }

  function computeArt625() {
    var s = calcState.debt.s625;
    var principal = Math.max(0, Number(s.principal) || 0);
    var totalDays = Math.max(0, diffCalendarDays(s.startDate, s.endDate));
    var pct3Amount = s.include3Pct ? roundMoney(principal * 0.03 * (totalDays / 365)) : 0;
    var penRate = Math.max(0, Number(s.penaltyRatePerDay) || 0);
    var penaltyAmount = penRate > 0 ? roundMoney(principal * (penRate / 100) * totalDays) : 0;

    var compoundIdx = 1;
    (s.inflationRows || []).forEach(function (r) {
      var val = Number(r.indexPct);
      if (val > 0) compoundIdx *= (val / 100);
    });
    var inflationGain = compoundIdx > 1 ? roundMoney(principal * (compoundIdx - 1)) : 0;
    var totalClaim = roundMoney(principal + pct3Amount + inflationGain + penaltyAmount);

    return {
      principal: roundMoney(principal),
      totalDays: totalDays,
      pct3Amount: pct3Amount,
      penaltyRatePerDay: penRate,
      penaltyAmount: penaltyAmount,
      compoundPercent: roundMoney(compoundIdx * 100),
      inflationGain: inflationGain,
      totalExtra: roundMoney(pct3Amount + inflationGain + penaltyAmount),
      totalClaim: totalClaim
    };
  }

  function computeAlimony196() {
    var al = calcState.debt.alimony;
    var endIso = al.endDate || todayIsoLocal();
    var endObj = parseIsoDate(endIso) || new Date();
    var totalDebt = 0;
    var totalRawPenalty = 0;
    var totalCappedPenalty = 0;

    var breakdown = (al.rows || []).map(function (row) {
      var amt = Math.max(0, Number(row.amount) || 0);
      var parts = String(row.month || '').split('-').map(Number);
      var dueStartObj = (parts[0] && parts[1]) ? new Date(parts[0], parts[1], 1) : null;
      var days = 0;
      if (dueStartObj && endObj >= dueStartObj) {
        days = Math.round((Date.UTC(endObj.getFullYear(), endObj.getMonth(), endObj.getDate()) - Date.UTC(dueStartObj.getFullYear(), dueStartObj.getMonth(), dueStartObj.getDate())) / 86400000) + 1;
      }
      var rawPenalty = roundMoney(amt * 0.01 * days);
      var cappedPenalty = roundMoney(Math.min(amt, rawPenalty));
      totalDebt += amt;
      totalRawPenalty += rawPenalty;
      totalCappedPenalty += cappedPenalty;
      return {
        month: row.month,
        label: row.label || row.month,
        dueFromIso: dueStartObj ? dateToIso(dueStartObj) : '—',
        amount: roundMoney(amt),
        days: days,
        rawPenalty: rawPenalty,
        cappedPenalty: cappedPenalty
      };
    });

    return {
      endIso: endIso,
      breakdown: breakdown,
      totalDebt: roundMoney(totalDebt),
      totalRawPenalty: roundMoney(totalRawPenalty),
      totalCappedPenalty: roundMoney(totalCappedPenalty),
      grandTotal: roundMoney(totalDebt + totalCappedPenalty)
    };
  }

  function buildCopySummaryText() {
    if (calcState.activeTab === 'fee') {
      var res = computeCourtFee();
      var claimObj = CLAIM_TYPES.find(function (c) { return c.id === calcState.fee.claimType; });
      var lines = [
        'РОЗРАХУНОК СУДОВОГО ЗБОРУ (ЗУ «Про судовий збір»)',
        'ПМПО станом на 01 січня: ' + formatMoney(res.pmpo) + ' грн',
        'Суб’єкт звернення: ' + (calcState.fee.subject === 'legal' ? 'Юридична особа' : 'Фізична особа / ФОП'),
        'Категорія заяви: ' + (claimObj ? claimObj.label : calcState.fee.claimType),
        'Інстанція: ' + res.instLabel,
        'Електронний суд (коефіцієнт 0,8): ' + (calcState.fee.eCourt ? 'Так' : 'Ні'),
        'Базова ставка: ' + formatMoney(res.baseFee) + ' грн (' + res.formulaText + ')'
      ];
      if (res.isExempt) {
        lines.push('Пільга (звільнення за ст. 5 ЗУ «Про судовий збір»):');
        res.selectedExemptions.forEach(function (ex) { lines.push(' - ' + ex.label); });
      }
      lines.push('ПІДСУМКОВИЙ СУДОВИЙ ЗБІР ДО СПЛАТИ: ' + formatMoney(res.finalAmount) + ' грн');
      return lines.join('\n');
    }

    if (calcState.activeTab === 'deadline') {
      var dl = computeDeadline();
      if (!dl) return '';
      return [
        'РОЗРАХУНОК ПРОЦЕСУАЛЬНОГО СТРОКУ',
        'Початкова дата: ' + isoToUa(dl.startIso),
        'Тривалість строку: ' + dl.unitLabel,
        dl.rolledOver ? ('Попередня межа припала на вихідний (' + isoToUa(dl.preRolloverIso) + '), перенесено на перший робочий день') : '',
        'КІНЦЕВИЙ ДЕНЬ СТРОКУ: ' + isoToUa(dl.finalIso) + ' (' + dl.weekdayName + ')'
      ].filter(Boolean).join('\n');
    }

    if (calcState.debt.subTab === 'alimony') {
      var al = computeAlimony196();
      var alLines = [
        'РОЗРАХУНОК ЗАБОРГОВАНОСТІ ТА НЕУСТОЙКИ (ПЕНІ) ЗА АЛІМЕНТАМИ (ст. 196 СК України)',
        'Станом на дату: ' + isoToUa(al.endIso)
      ];
      al.breakdown.forEach(function (r) {
        alLines.push(r.label + ': борг ' + formatMoney(r.amount) + ' грн, простр. з ' + isoToUa(r.dueFromIso) + ' (' + r.days + ' дн.), пеня ' + formatMoney(r.cappedPenalty) + ' грн (ліміт 100%)');
      });
      alLines.push('Разом основний борг: ' + formatMoney(al.totalDebt) + ' грн');
      alLines.push('Разом пеня (1% за день, не більше 100% заборгованості за місяць): ' + formatMoney(al.totalCappedPenalty) + ' грн');
      alLines.push('ВСЬОГО ДО СТЯГНЕННЯ: ' + formatMoney(al.grandTotal) + ' грн');
      return alLines.join('\n');
    }

    var s = calcState.debt.s625;
    var r625 = computeArt625();
    return [
      'РОЗРАХУНОК СТЯГНЕННЯ ЗА СТ. 625 ЦК УКРАЇНИ',
      'Період прострочення: з ' + isoToUa(s.startDate) + ' по ' + isoToUa(s.endDate) + ' (' + r625.totalDays + ' дн.)',
      'Сума основного боргу: ' + formatMoney(r625.principal) + ' грн',
      s.include3Pct ? ('3% річних (' + formatMoney(r625.principal) + ' × 3% × ' + r625.totalDays + ' / 365): ' + formatMoney(r625.pct3Amount) + ' грн') : '',
      'Сукупний індекс інфляції (ІСЦ): ' + r625.compoundPercent.toFixed(2) + '% · Інфляційні втрати: ' + formatMoney(r625.inflationGain) + ' грн',
      r625.penaltyAmount > 0 ? ('Договірна пеня (' + r625.penaltyRatePerDay + '%/день): ' + formatMoney(r625.penaltyAmount) + ' грн') : '',
      'ВСЬОГО (основний борг + нарахування): ' + formatMoney(r625.totalClaim) + ' грн'
    ].filter(Boolean).join('\n');
  }

  function exportDocxCalculation(ctx) {
    if (!global.docx) {
      ctx.showToast('Бібліотека docx ще не завантажена', 'warning');
      return;
    }
    var D = global.docx;
    var Document = D.Document;
    var Packer = D.Packer;
    var Paragraph = D.Paragraph;
    var TextRun = D.TextRun;
    var Table = D.Table;
    var TableRow = D.TableRow;
    var TableCell = D.TableCell;
    var WidthType = D.WidthType;
    var AlignmentType = D.AlignmentType;
    var BorderStyle = D.BorderStyle;
    var ShadingType = D.ShadingType;

    var cellBorder = {
      top: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
      left: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
      right: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' }
    };

    function p(text, opts) {
      opts = opts || {};
      return new Paragraph({
        alignment: opts.align || AlignmentType.LEFT,
        spacing: { before: opts.before || 60, after: opts.after || 100 },
        children: [
          new TextRun({
            text: String(text || ''),
            bold: Boolean(opts.bold),
            italics: Boolean(opts.italic),
            size: opts.size || 24,
            font: 'Times New Roman',
            color: opts.color || '0F172A'
          })
        ]
      });
    }

    function cell(text, opts) {
      opts = opts || {};
      return new TableCell({
        borders: cellBorder,
        shading: opts.header ? { type: ShadingType.CLEAR, fill: 'E2E8F0' } : undefined,
        margins: { top: 80, bottom: 80, left: 110, right: 110 },
        children: [p(text, { bold: opts.bold || opts.header, size: 22, align: opts.align, before: 0, after: 0 })]
      });
    }

    var children = [
      p('Одеський відділ надання безоплатної правничої допомоги', { size: 20, color: '475569', after: 40 })
    ];
    var fileName = 'Розрахунок_БПД.docx';

    if (calcState.activeTab === 'fee') {
      var res = computeCourtFee();
      var claimObj = CLAIM_TYPES.find(function (c) { return c.id === calcState.fee.claimType; });
      fileName = 'Розрахунок_судового_збору_' + todayIsoLocal() + '.docx';
      children.push(p('РОЗРАХУНОК СУМИ СУДОВОГО ЗБОРУ', { bold: true, size: 28, align: AlignmentType.CENTER, after: 140 }));
      children.push(p('Правова підстава: Закон України «Про судовий збір» (ПМПО на 01 січня року: ' + formatMoney(res.pmpo) + ' грн).'));
      children.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({ children: [cell('Параметр', { header: true }), cell('Значення', { header: true })] }),
          new TableRow({ children: [cell('Суб’єкт звернення'), cell(calcState.fee.subject === 'legal' ? 'Юридична особа' : 'Фізична особа / ФОП')] }),
          new TableRow({ children: [cell('Категорія заяви'), cell(claimObj ? claimObj.label : calcState.fee.claimType)] }),
          new TableRow({ children: [cell('Ціна позову'), cell((calcState.fee.claimType.indexOf('prop') !== -1) ? (formatMoney(calcState.fee.claimPrice) + ' грн') : 'Не застосовується (немайнова)')] }),
          new TableRow({ children: [cell('Формула базової ставки'), cell(res.formulaText + ' = ' + formatMoney(res.baseFee) + ' грн')] }),
          new TableRow({ children: [cell('Інстанція'), cell(res.instLabel + ' → ' + formatMoney(res.afterInst) + ' грн')] }),
          new TableRow({ children: [cell('Електронний суд (×0,8)'), cell(calcState.fee.eCourt ? ('Так → ' + formatMoney(res.afterECourt) + ' грн') : 'Ні')] }),
          new TableRow({ children: [cell('Пільги за ст. 5 Закону'), cell(res.isExempt ? res.selectedExemptions.map(function (x) { return x.label; }).join('; ') : 'Не застосовано')] }),
          new TableRow({ children: [cell('ДО СПЛАТИ', { bold: true }), cell(formatMoney(res.finalAmount) + ' грн', { bold: true })] })
        ]
      }));
    } else if (calcState.activeTab === 'deadline') {
      var dl = computeDeadline();
      fileName = 'Розрахунок_процесуального_строку_' + todayIsoLocal() + '.docx';
      children.push(p('РОЗРАХУНОК ПРОЦЕСУАЛЬНОГО СТРОКУ', { bold: true, size: 28, align: AlignmentType.CENTER, after: 140 }));
      children.push(p('Початкова дата події: ' + isoToUa(dl.startIso)));
      children.push(p('Тривалість строку: ' + dl.unitLabel));
      if (dl.rolledOver) {
        children.push(p('Примітка: розрахунковий день (' + isoToUa(dl.preRolloverIso) + ') є вихідним, тому згідно з ч. 3 ст. 124 ЦПК / ч. 6 ст. 120 КАСУ / ч. 3 ст. 116 ГПК закінчення строку перенесено на наступний робочий день.'));
      }
      children.push(p('Кінцева дата строку: ' + isoToUa(dl.finalIso) + ' (' + dl.weekdayName + ')', { bold: true, size: 26 }));
    } else if (calcState.debt.subTab === 'alimony') {
      var al = computeAlimony196();
      fileName = 'Розрахунок_неустойки_аліментів_' + todayIsoLocal() + '.docx';
      children.push(p('РОЗРАХУНОК ЗАБОРГОВАНОСТІ ТА НЕУСТОЙКИ (ПЕНІ) ЗА АЛІМЕНТАМИ', { bold: true, size: 28, align: AlignmentType.CENTER, after: 120 }));
      children.push(p('Правова підстава: ст. 196 Сімейного кодексу України (1% від суми несплачених аліментів за кожен день прострочення, але не більше 100% заборгованості за відповідний місяць, станом на ' + isoToUa(al.endIso) + ').'));
      var alRows = [
        new TableRow({
          children: [
            cell('Місяць', { header: true }),
            cell('Борг, грн', { header: true }),
            cell('Прострочення з', { header: true }),
            cell('Днів', { header: true }),
            cell('Пеня 1% (обмеж. 100%), грн', { header: true })
          ]
        })
      ];
      al.breakdown.forEach(function (r) {
        alRows.push(new TableRow({
          children: [
            cell(r.label),
            cell(formatMoney(r.amount)),
            cell(isoToUa(r.dueFromIso)),
            cell(String(r.days)),
            cell(formatMoney(r.cappedPenalty))
          ]
        }));
      });
      alRows.push(new TableRow({
        children: [
          cell('РАЗОМ', { bold: true }),
          cell(formatMoney(al.totalDebt), { bold: true }),
          cell('—'),
          cell('—'),
          cell(formatMoney(al.totalCappedPenalty), { bold: true })
        ]
      }));
      children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: alRows }));
      children.push(p('ВСЬОГО ДО СТЯГНЕННЯ (борг + пеня): ' + formatMoney(al.grandTotal) + ' грн', { bold: true, before: 140 }));
    } else {
      var s = calcState.debt.s625;
      var r625 = computeArt625();
      fileName = 'Розрахунок_ст625_ЦК_' + todayIsoLocal() + '.docx';
      children.push(p('РОЗРАХУНОК ЗАБОРГОВАНОСТІ ЗА СТ. 625 ЦК УКРАЇНИ', { bold: true, size: 28, align: AlignmentType.CENTER, after: 120 }));
      children.push(p('Період прострочення: з ' + isoToUa(s.startDate) + ' по ' + isoToUa(s.endDate) + ' (' + r625.totalDays + ' календарних днів).'));
      children.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({ children: [cell('Складова вимоги', { header: true }), cell('Формула / обґрунтування', { header: true }), cell('Сума, грн', { header: true })] }),
          new TableRow({ children: [cell('Основний борг'), cell('Сума заборгованості'), cell(formatMoney(r625.principal))] }),
          new TableRow({ children: [cell('3% річних (ст. 625 ЦКУ)'), cell(s.include3Pct ? (formatMoney(r625.principal) + ' × 3% × ' + r625.totalDays + ' / 365') : 'Не нараховувалось'), cell(formatMoney(r625.pct3Amount))] }),
          new TableRow({ children: [cell('Інфляційні втрати (ст. 625 ЦКУ)'), cell('ІСЦ = ' + r625.compoundPercent.toFixed(2) + '% (' + s.inflationRows.length + ' міс.)'), cell(formatMoney(r625.inflationGain))] }),
          new TableRow({ children: [cell('Договірна пеня'), cell(r625.penaltyRatePerDay > 0 ? (r625.penaltyRatePerDay + '% / день × ' + r625.totalDays + ' дн.') : 'Не нараховувалась'), cell(formatMoney(r625.penaltyAmount))] }),
          new TableRow({ children: [cell('РАЗОМ ДО СТЯГНЕННЯ', { bold: true }), cell('Основний борг + нарахування', { bold: true }), cell(formatMoney(r625.totalClaim), { bold: true })] })
        ]
      }));
    }

    var staffName = ctx.getStaffName ? ctx.getStaffName() : '';
    children.push(p('Розрахунок сформовано: ' + isoToUa(todayIsoLocal()) + (staffName ? (' · Виконавець: ' + staffName) : ''), { size: 20, color: '475569', before: 180 }));

    var doc = new Document({
      sections: [{ children: children }]
    });

    Packer.toBlob(doc).then(function (blob) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        URL.revokeObjectURL(url);
        a.remove();
      }, 1500);
      ctx.showToast('Файл ' + fileName + ' сформовано', 'success');
    }).catch(function (err) {
      ctx.showToast('Помилка формування .docx: ' + (err && err.message ? err.message : String(err)), 'error');
    });
  }

  function renderView(container, ctx) {
    initDefaultRows();
    var esc = ctx.esc;

    var tabBarHtml =
      '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm flex flex-wrap gap-gutter-xs">' +
        '<button type="button" data-calc-tab="fee" class="px-gutter-md py-gutter-xs rounded font-label text-label-md transition-colors ' + (calcState.activeTab === 'fee' ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary' : 'bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary') + '">1. Судовий збір (2026)</button>' +
        '<button type="button" data-calc-tab="deadline" class="px-gutter-md py-gutter-xs rounded font-label text-label-md transition-colors ' + (calcState.activeTab === 'deadline' ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary' : 'bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary') + '">2. Процесуальні строки (ЦПК / КАСУ / ГПК)</button>' +
        '<button type="button" data-calc-tab="debt" class="px-gutter-md py-gutter-xs rounded font-label text-label-md transition-colors ' + (calcState.activeTab === 'debt' ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary' : 'bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary') + '">3. Ст. 625 ЦК та Аліменти (ст. 196 СК)</button>' +
      '</div>';

    var bodyHtml = '';

    if (calcState.activeTab === 'fee') {
      var res = computeCourtFee();
      var f = calcState.fee;
      var showPrice = f.claimType === 'civil_prop' || f.claimType === 'divorce_prop' || f.claimType === 'admin_prop';

      bodyHtml =
        '<div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">' +
          '<section class="lg:col-span-7 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
              '<label class="flex flex-col gap-1 font-label text-label-sm">ПМПО на 1 січня, грн' +
                '<div class="flex items-center gap-1">' +
                  '<input id="calc-fee-pmpo" type="number" min="1" step="1" value="' + esc(String(f.pmpo)) + '" class="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-md">' +
                  '<button type="button" data-pmpo-preset="3328" class="px-2 py-1.5 rounded border border-light-outline dark:border-dark-outline font-mono text-label-sm whitespace-nowrap">2026: 3328</button>' +
                  '<button type="button" data-pmpo-preset="3028" class="px-2 py-1.5 rounded border border-light-outline dark:border-dark-outline font-mono text-label-sm whitespace-nowrap">2025: 3028</button>' +
                '</div>' +
              '</label>' +
              '<label class="flex flex-col gap-1 font-label text-label-sm">Позивач / Заявник' +
                '<select id="calc-fee-subject" class="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-md">' +
                  '<option value="phys"' + (f.subject === 'phys' ? ' selected' : '') + '>Фізична особа / ФОП</option>' +
                  '<option value="legal"' + (f.subject === 'legal' ? ' selected' : '') + '>Юридична особа</option>' +
                '</select>' +
              '</label>' +
            '</div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
              '<label class="flex flex-col gap-1 font-label text-label-sm">Тип позову / заяви' +
                '<select id="calc-fee-type" class="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-md">' +
                  CLAIM_TYPES.map(function (c) {
                    return '<option value="' + esc(c.id) + '"' + (f.claimType === c.id ? ' selected' : '') + '>' + esc(c.label) + '</option>';
                  }).join('') +
                '</select>' +
              '</label>' +
              '<label class="flex flex-col gap-1 font-label text-label-sm">Інстанція' +
                '<select id="calc-fee-inst" class="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-md">' +
                  '<option value="first"' + (f.instance === 'first' ? ' selected' : '') + '>Перша інстанція (100%)</option>' +
                  '<option value="appeal"' + (f.instance === 'appeal' ? ' selected' : '') + '>Апеляційна скарга (150%)</option>' +
                  '<option value="cassation"' + (f.instance === 'cassation' ? ' selected' : '') + '>Касаційна скарга (200%)</option>' +
                  '<option value="newly"' + (f.instance === 'newly' ? ' selected' : '') + '>Нововиявлені обставини (150%)</option>' +
                '</select>' +
              '</label>' +
            '</div>' +
            (showPrice
              ? '<label class="flex flex-col gap-1 font-label text-label-sm">Ціна позову (грн)' +
                  '<input id="calc-fee-price" type="number" min="0" step="0.01" value="' + esc(String(f.claimPrice)) + '" class="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-md">' +
                '</label>'
              : '') +
            '<label class="inline-flex items-center gap-2 font-body text-body-md cursor-pointer">' +
              '<input id="calc-fee-ecourt" type="checkbox" ' + (f.eCourt ? 'checked' : '') + ' class="w-4 h-4">' +
              '<span>Подання через підсистему «Електронний суд» (знижуючий коефіцієнт <strong>0,8</strong>)</span>' +
            '</label>' +
            '<div class="border-t border-light-outline dark:border-dark-outline pt-gutter-sm">' +
              '<p class="font-title text-title-sm mb-2">Перевірка пільг та звільнення (ст. 5 ЗУ «Про судовий збір»)</p>' +
              '<div class="grid grid-cols-1 gap-1.5">' +
                ART5_EXEMPTIONS.map(function (ex) {
                  return '<label class="flex items-start gap-2 font-body text-body-sm cursor-pointer">' +
                    '<input type="checkbox" data-fee-exempt="' + esc(ex.id) + '" ' + (f.exemptions[ex.id] ? 'checked' : '') + ' class="mt-0.5 w-4 h-4">' +
                    '<span>' + esc(ex.label) + '</span>' +
                  '</label>';
                }).join('') +
              '</div>' +
            '</div>' +
          '</section>' +
          '<aside class="lg:col-span-5 bg-light-surface dark:bg-dark-surface border border-light-primary dark:border-dark-primary rounded-md p-gutter-md flex flex-col justify-between gap-gutter-md">' +
            '<div class="flex flex-col gap-gutter-sm">' +
              '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">Результат розрахунку</span>' +
              '<p class="font-headline text-3xl font-bold tabular-nums ' + (res.isExempt ? 'text-light-safe dark:text-dark-safe' : 'text-light-primary dark:text-dark-primary') + '" id="calc-fee-total">' + esc(formatMoney(res.finalAmount)) + ' грн</p>' +
              (res.isExempt ? '<p class="px-2 py-1 rounded bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container font-label text-label-sm">Особу звільнено від сплати судового збору за ст. 5 Закону</p>' : '') +
              '<div class="bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 rounded p-gutter-sm flex flex-col gap-1 font-body text-body-sm">' +
                '<p><strong>Базова ставка (1 інст.):</strong> <span class="font-mono">' + esc(formatMoney(res.baseFee)) + ' грн</span></p>' +
                '<p class="text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(res.formulaText) + '</p>' +
                '<p><strong>З урахуванням інстанції:</strong> <span class="font-mono">' + esc(formatMoney(res.afterInst)) + ' грн</span></p>' +
                (f.eCourt ? '<p><strong>Із коефіцієнтом 0,8 (Електронний суд):</strong> <span class="font-mono">' + esc(formatMoney(res.afterECourt)) + ' грн</span></p>' : '') +
              '</div>' +
            '</div>' +
            '<div class="flex flex-wrap gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
              '<button type="button" id="btn-calc-copy" class="flex-1 px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline hover:border-light-primary font-label text-label-md">Копіювати текст</button>' +
              '<button type="button" id="btn-calc-docx" class="flex-1 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">Експорт .docx</button>' +
            '</div>' +
          '</aside>' +
        '</div>';
    } else if (calcState.activeTab === 'deadline') {
      var dl = computeDeadline();
      var dState = calcState.deadline;
      var badgeText = '';
      var badgeCls = 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint';
      if (dl) {
        if (dl.daysFromToday > 0) badgeText = 'Залишилось ' + dl.daysFromToday + ' дн.';
        else if (dl.daysFromToday === 0) {
          badgeText = 'Закінчується сьогодні!';
          badgeCls = 'bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container';
        } else {
          badgeText = 'Минуло ' + Math.abs(dl.daysFromToday) + ' дн. тому';
          badgeCls = 'bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container';
        }
      }

      bodyHtml =
        '<div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">' +
          '<section class="lg:col-span-7 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
            '<div>' +
              '<p class="font-label text-label-sm mb-2 text-light-on-surface-variant dark:text-dark-on-surface-variant">Швидкі пресети строків (ЦПК / КАСУ / ГПК / БВПД)</p>' +
              '<div class="flex flex-wrap gap-1.5">' +
                DEADLINE_PRESETS.map(function (pr, idx) {
                  return '<button type="button" data-dl-preset="' + idx + '" class="px-2.5 py-1 rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary font-label text-label-sm">' + esc(pr.label) + '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">' +
              '<label class="flex flex-col gap-1 font-label text-label-sm">Початкова дата події' +
                '<input id="calc-dl-start" type="date" value="' + esc(dState.startDate) + '" class="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-md">' +
              '</label>' +
              '<label class="flex flex-col gap-1 font-label text-label-sm">Кількість' +
                '<input id="calc-dl-count" type="number" min="0" step="1" value="' + esc(String(dState.count)) + '" class="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-md">' +
              '</label>' +
              '<label class="flex flex-col gap-1 font-label text-label-sm">Одиниця виміру' +
                '<select id="calc-dl-unit" class="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-md">' +
                  '<option value="calendar_days"' + (dState.unit === 'calendar_days' ? ' selected' : '') + '>Календарні дні</option>' +
                  '<option value="working_days"' + (dState.unit === 'working_days' ? ' selected' : '') + '>Робочі дні (Пн–Пт)</option>' +
                  '<option value="months"' + (dState.unit === 'months' ? ' selected' : '') + '>Місяці</option>' +
                  '<option value="years"' + (dState.unit === 'years' ? ' selected' : '') + '>Роки</option>' +
                '</select>' +
              '</label>' +
            '</div>' +
            '<label class="inline-flex items-center gap-2 font-body text-body-md cursor-pointer">' +
              '<input id="calc-dl-rollover" type="checkbox" ' + (dState.rolloverWeekend ? 'checked' : '') + ' class="w-4 h-4">' +
              '<span>Якщо кінець строку припадає на Сб/Нд — переносити на понеділок (ч. 3 ст. 124 ЦПК, ч. 6 ст. 120 КАСУ, ч. 3 ст. 116 ГПК)</span>' +
            '</label>' +
          '</section>' +
          '<aside class="lg:col-span-5 bg-light-surface dark:bg-dark-surface border border-light-primary dark:border-dark-primary rounded-md p-gutter-md flex flex-col justify-between gap-gutter-md">' +
            '<div class="flex flex-col gap-gutter-sm">' +
              '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">Кінцевий день строку</span>' +
              (dl
                ? '<p class="font-headline text-3xl font-bold text-light-primary dark:text-dark-primary tabular-nums" id="calc-dl-result">' + esc(isoToUa(dl.finalIso)) + '</p>' +
                  '<p class="font-title text-title-md capitalize">' + esc(dl.weekdayName) + '</p>' +
                  '<span class="self-start px-2.5 py-1 rounded-full font-label text-label-sm ' + badgeCls + '">' + esc(badgeText) + '</span>' +
                  (dl.rolledOver ? '<p class="font-body text-body-sm text-light-warning dark:text-dark-warning">Перенесено з вихідного (' + esc(isoToUa(dl.preRolloverIso)) + ') на перший робочий день.</p>' : '')
                : '<p class="font-body text-body-md text-light-critical dark:text-dark-critical">Оберіть коректну початкову дату</p>') +
            '</div>' +
            '<div class="flex flex-wrap gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
              '<button type="button" id="btn-calc-copy" class="flex-1 px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline hover:border-light-primary font-label text-label-md">Копіювати</button>' +
              '<button type="button" id="btn-calc-docx" class="flex-1 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">Експорт .docx</button>' +
            '</div>' +
          '</aside>' +
        '</div>';
    } else {
      var subTab = calcState.debt.subTab;
      var subBar =
        '<div class="flex flex-wrap gap-gutter-xs mb-gutter-sm">' +
          '<button type="button" data-debt-sub="art625" class="px-gutter-sm py-1 rounded border font-label text-label-sm ' + (subTab === 'art625' ? 'border-light-primary bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint' : 'border-light-outline dark:border-dark-outline') + '">Стягнення за ст. 625 ЦК (3% річних + інфляція + пеня)</button>' +
          '<button type="button" data-debt-sub="alimony" class="px-gutter-sm py-1 rounded border font-label text-label-sm ' + (subTab === 'alimony' ? 'border-light-primary bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint' : 'border-light-outline dark:border-dark-outline') + '">Неустойка по аліментах (ст. 196 СК · 1%/день, ліміт 100%)</button>' +
        '</div>';

      if (subTab === 'art625') {
        var s6 = calcState.debt.s625;
        var r6 = computeArt625();
        bodyHtml = subBar +
          '<div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">' +
            '<section class="lg:col-span-7 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
              '<div class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">' +
                '<label class="flex flex-col gap-1 font-label text-label-sm">Основний борг (грн)' +
                  '<input id="calc-625-principal" type="number" min="0" step="0.01" value="' + esc(String(s6.principal)) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-md">' +
                '</label>' +
                '<label class="flex flex-col gap-1 font-label text-label-sm">Дата початку простроч.' +
                  '<input id="calc-625-start" type="date" value="' + esc(s6.startDate) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-md">' +
                '</label>' +
                '<label class="flex flex-col gap-1 font-label text-label-sm">Кінцева дата розрахунку' +
                  '<input id="calc-625-end" type="date" value="' + esc(s6.endDate) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-md">' +
                '</label>' +
              '</div>' +
              '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm items-center">' +
                '<label class="inline-flex items-center gap-2 font-body text-body-md cursor-pointer">' +
                  '<input id="calc-625-pct3" type="checkbox" ' + (s6.include3Pct ? 'checked' : '') + ' class="w-4 h-4">' +
                  '<span>Нараховувати 3% річних (ст. 625 ЦКУ)</span>' +
                '</label>' +
                '<label class="flex items-center gap-2 font-label text-label-sm">Договірна пеня (%/день):' +
                  '<input id="calc-625-penrate" type="number" min="0" step="0.01" value="' + esc(String(s6.penaltyRatePerDay)) + '" class="w-28 rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1 font-mono text-body-md">' +
                '</label>' +
              '</div>' +
              '<div class="border-t border-light-outline dark:border-dark-outline pt-gutter-sm flex flex-col gap-2">' +
                '<div class="flex flex-wrap items-center justify-between gap-2">' +
                  '<span class="font-title text-title-sm">Щомісячні індекси інфляції (ІСЦ ДССУ, %)</span>' +
                  '<div class="flex gap-1.5">' +
                    '<button type="button" id="btn-625-fill-months" class="px-2 py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-sm">Заповнити місяці періоду</button>' +
                    '<button type="button" id="btn-625-add-month" class="px-2 py-1 rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">+ Місяць</button>' +
                  '</div>' +
                '</div>' +
                '<div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-1">' +
                  s6.inflationRows.map(function (row, idx) {
                    return '<div class="flex items-center gap-1.5 bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 rounded p-1.5">' +
                      '<input type="text" data-inf-label="' + idx + '" value="' + esc(row.label) + '" class="flex-1 min-w-0 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-1.5 py-1 text-body-sm">' +
                      '<input type="number" step="0.1" data-inf-val="' + idx + '" value="' + esc(String(row.indexPct)) + '" class="w-20 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-1.5 py-1 font-mono text-body-sm">' +
                      '<button type="button" data-inf-del="' + idx + '" title="Видалити" class="px-1.5 text-light-critical dark:text-dark-critical font-bold">×</button>' +
                    '</div>';
                  }).join('') +
                '</div>' +
              '</div>' +
            '</section>' +
            '<aside class="lg:col-span-5 bg-light-surface dark:bg-dark-surface border border-light-primary dark:border-dark-primary rounded-md p-gutter-md flex flex-col justify-between gap-gutter-md">' +
              '<div class="flex flex-col gap-gutter-sm">' +
                '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">Разом до стягнення</span>' +
                '<p class="font-headline text-3xl font-bold text-light-primary dark:text-dark-primary tabular-nums" id="calc-625-total">' + esc(formatMoney(r6.totalClaim)) + ' грн</p>' +
                '<div class="bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 rounded p-gutter-sm flex flex-col gap-1 font-body text-body-sm">' +
                  '<p><strong>Днів прострочення:</strong> <span class="font-mono">' + r6.totalDays + ' дн.</span></p>' +
                  '<p><strong>Основний борг:</strong> <span class="font-mono">' + esc(formatMoney(r6.principal)) + ' грн</span></p>' +
                  '<p><strong>3% річних:</strong> <span class="font-mono">' + esc(formatMoney(r6.pct3Amount)) + ' грн</span></p>' +
                  '<p><strong>Інфляційні втрати (ІСЦ ' + r6.compoundPercent.toFixed(2) + '%):</strong> <span class="font-mono">' + esc(formatMoney(r6.inflationGain)) + ' грн</span></p>' +
                  '<p><strong>Пеня:</strong> <span class="font-mono">' + esc(formatMoney(r6.penaltyAmount)) + ' грн</span></p>' +
                '</div>' +
              '</div>' +
              '<div class="flex flex-wrap gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
                '<button type="button" id="btn-calc-copy" class="flex-1 px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline hover:border-light-primary font-label text-label-md">Копіювати розрахунок</button>' +
                '<button type="button" id="btn-calc-docx" class="flex-1 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">Експорт для суду .docx</button>' +
              '</div>' +
            '</aside>' +
          '</div>';
      } else {
        var alState = calcState.debt.alimony;
        var alRes = computeAlimony196();
        bodyHtml = subBar +
          '<div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">' +
            '<section class="lg:col-span-7 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
              '<div class="grid grid-cols-1 sm:grid-cols-4 gap-gutter-xs items-end">' +
                '<label class="flex flex-col gap-1 font-label text-label-sm">Дата розрахунку' +
                  '<input id="calc-al-end" type="date" value="' + esc(alState.endDate) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-sm">' +
                '</label>' +
                '<label class="flex flex-col gap-1 font-label text-label-sm">Початок (рік-міс)' +
                  '<input id="calc-al-startm" type="month" value="' + esc(alState.genStartMonth) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-sm">' +
                '</label>' +
                '<label class="flex flex-col gap-1 font-label text-label-sm">Місяців / Сума' +
                  '<div class="flex gap-1">' +
                    '<input id="calc-al-cnt" type="number" min="1" max="60" value="' + esc(String(alState.genMonthsCount)) + '" class="w-16 rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-1.5 py-1.5 font-mono text-body-sm">' +
                    '<input id="calc-al-amt" type="number" min="0" step="1" value="' + esc(String(alState.genMonthlyAmount)) + '" class="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-1.5 py-1.5 font-mono text-body-sm">' +
                  '</div>' +
                '</label>' +
                '<button type="button" id="btn-al-gen" class="px-2 py-1.5 rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">Згенерувати</button>' +
              '</div>' +
              '<div class="overflow-x-auto max-h-64 border border-light-outline dark:border-dark-outline rounded">' +
                '<table class="w-full text-left font-body text-body-sm">' +
                  '<thead class="bg-light-surface-variant dark:bg-dark-surface-variant font-label text-label-sm">' +
                    '<tr><th class="p-2">Місяць</th><th class="p-2">Борг, грн</th><th class="p-2">Днів</th><th class="p-2">Пеня 1% (макс. 100%)</th></tr>' +
                  '</thead>' +
                  '<tbody class="divide-y divide-light-outline dark:divide-dark-outline">' +
                    alRes.breakdown.map(function (r, idx) {
                      return '<tr>' +
                        '<td class="p-1.5 font-medium">' + esc(r.label) + '</td>' +
                        '<td class="p-1.5"><input type="number" min="0" step="1" data-al-row-amt="' + idx + '" value="' + esc(String(r.amount)) + '" class="w-28 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-1.5 py-0.5 font-mono text-body-sm"></td>' +
                        '<td class="p-1.5 font-mono tabular-nums">' + r.days + '</td>' +
                        '<td class="p-1.5 font-mono tabular-nums font-bold">' + esc(formatMoney(r.cappedPenalty)) + '</td>' +
                      '</tr>';
                    }).join('') +
                  '</tbody>' +
                '</table>' +
              '</div>' +
            '</section>' +
            '<aside class="lg:col-span-5 bg-light-surface dark:bg-dark-surface border border-light-primary dark:border-dark-primary rounded-md p-gutter-md flex flex-col justify-between gap-gutter-md">' +
              '<div class="flex flex-col gap-gutter-sm">' +
                '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">Неустойка по аліментах (ст. 196 СК)</span>' +
                '<p class="font-headline text-3xl font-bold text-light-primary dark:text-dark-primary tabular-nums" id="calc-al-total">' + esc(formatMoney(alRes.totalCappedPenalty)) + ' грн</p>' +
                '<div class="bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 rounded p-gutter-sm flex flex-col gap-1 font-body text-body-sm">' +
                  '<p><strong>Основна заборгованість:</strong> <span class="font-mono">' + esc(formatMoney(alRes.totalDebt)) + ' грн</span></p>' +
                  '<p><strong>Пеня без обмеження (1%/день):</strong> <span class="font-mono">' + esc(formatMoney(alRes.totalRawPenalty)) + ' грн</span></p>' +
                  '<p><strong>Пеня до стягнення (ліміт 100% за місяць):</strong> <span class="font-mono font-bold">' + esc(formatMoney(alRes.totalCappedPenalty)) + ' грн</span></p>' +
                  '<p><strong>Разом борг + пеня:</strong> <span class="font-mono">' + esc(formatMoney(alRes.grandTotal)) + ' грн</span></p>' +
                '</div>' +
              '</div>' +
              '<div class="flex flex-wrap gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
                '<button type="button" id="btn-calc-copy" class="flex-1 px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline hover:border-light-primary font-label text-label-md">Копіювати розрахунок</button>' +
                '<button type="button" id="btn-calc-docx" class="flex-1 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">Експорт для суду .docx</button>' +
              '</div>' +
            '</aside>' +
          '</div>';
      }
    }

    container.innerHTML = '<div class="flex flex-col gap-gutter-md">' + tabBarHtml + bodyHtml + '</div>';
    bindEvents(container, ctx);
  }

  function bindEvents(container, ctx) {
    container.querySelectorAll('[data-calc-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        calcState.activeTab = btn.getAttribute('data-calc-tab');
        renderView(container, ctx);
      });
    });

    container.querySelectorAll('[data-debt-sub]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        calcState.debt.subTab = btn.getAttribute('data-debt-sub');
        renderView(container, ctx);
      });
    });

    var copyBtn = document.getElementById('btn-calc-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var txt = buildCopySummaryText();
        if (!txt) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(function () {
            ctx.showToast('Розрахунок скопійовано у буфер обміну', 'success');
          }).catch(function () {
            ctx.showToast('Скопіюйте текст вручну (буфер обмежено)', 'info');
          });
        } else {
          ctx.showToast('Буфер обміну недоступний', 'warning');
        }
      });
    }

    var docxBtn = document.getElementById('btn-calc-docx');
    if (docxBtn) {
      docxBtn.addEventListener('click', function () {
        exportDocxCalculation(ctx);
      });
    }

    if (calcState.activeTab === 'fee') {
      var pmpoEl = document.getElementById('calc-fee-pmpo');
      if (pmpoEl) pmpoEl.addEventListener('change', function () { calcState.fee.pmpo = Number(pmpoEl.value) || 3328; renderView(container, ctx); });
      container.querySelectorAll('[data-pmpo-preset]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          calcState.fee.pmpo = Number(btn.getAttribute('data-pmpo-preset')) || 3328;
          renderView(container, ctx);
        });
      });
      var subjEl = document.getElementById('calc-fee-subject');
      if (subjEl) subjEl.addEventListener('change', function () { calcState.fee.subject = subjEl.value; renderView(container, ctx); });
      var typeEl = document.getElementById('calc-fee-type');
      if (typeEl) typeEl.addEventListener('change', function () { calcState.fee.claimType = typeEl.value; renderView(container, ctx); });
      var instEl = document.getElementById('calc-fee-inst');
      if (instEl) instEl.addEventListener('change', function () { calcState.fee.instance = instEl.value; renderView(container, ctx); });
      var priceEl = document.getElementById('calc-fee-price');
      if (priceEl) priceEl.addEventListener('change', function () { calcState.fee.claimPrice = Number(priceEl.value) || 0; renderView(container, ctx); });
      var ecEl = document.getElementById('calc-fee-ecourt');
      if (ecEl) ecEl.addEventListener('change', function () { calcState.fee.eCourt = ecEl.checked; renderView(container, ctx); });
      container.querySelectorAll('[data-fee-exempt]').forEach(function (chk) {
        chk.addEventListener('change', function () {
          calcState.fee.exemptions[chk.getAttribute('data-fee-exempt')] = chk.checked;
          renderView(container, ctx);
        });
      });
    } else if (calcState.activeTab === 'deadline') {
      container.querySelectorAll('[data-dl-preset]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var pr = DEADLINE_PRESETS[Number(btn.getAttribute('data-dl-preset'))];
          if (pr) {
            calcState.deadline.count = pr.count;
            calcState.deadline.unit = pr.unit;
            renderView(container, ctx);
          }
        });
      });
      var dlStart = document.getElementById('calc-dl-start');
      if (dlStart) dlStart.addEventListener('change', function () { calcState.deadline.startDate = dlStart.value; renderView(container, ctx); });
      var dlCnt = document.getElementById('calc-dl-count');
      if (dlCnt) dlCnt.addEventListener('change', function () { calcState.deadline.count = Number(dlCnt.value) || 0; renderView(container, ctx); });
      var dlUnit = document.getElementById('calc-dl-unit');
      if (dlUnit) dlUnit.addEventListener('change', function () { calcState.deadline.unit = dlUnit.value; renderView(container, ctx); });
      var dlRoll = document.getElementById('calc-dl-rollover');
      if (dlRoll) dlRoll.addEventListener('change', function () { calcState.deadline.rolloverWeekend = dlRoll.checked; renderView(container, ctx); });
    } else if (calcState.debt.subTab === 'art625') {
      var pEl = document.getElementById('calc-625-principal');
      if (pEl) pEl.addEventListener('change', function () { calcState.debt.s625.principal = Number(pEl.value) || 0; renderView(container, ctx); });
      var sEl = document.getElementById('calc-625-start');
      if (sEl) sEl.addEventListener('change', function () { calcState.debt.s625.startDate = sEl.value; renderView(container, ctx); });
      var eEl = document.getElementById('calc-625-end');
      if (eEl) eEl.addEventListener('change', function () { calcState.debt.s625.endDate = eEl.value; renderView(container, ctx); });
      var p3El = document.getElementById('calc-625-pct3');
      if (p3El) p3El.addEventListener('change', function () { calcState.debt.s625.include3Pct = p3El.checked; renderView(container, ctx); });
      var prEl = document.getElementById('calc-625-penrate');
      if (prEl) prEl.addEventListener('change', function () { calcState.debt.s625.penaltyRatePerDay = Number(prEl.value) || 0; renderView(container, ctx); });

      var fillBtn = document.getElementById('btn-625-fill-months');
      if (fillBtn) {
        fillBtn.addEventListener('click', function () {
          if (populateInflationMonthsFromPeriod()) renderView(container, ctx);
          else ctx.showToast('Перевірте коректність дат періоду', 'warning');
        });
      }
      var addBtn = document.getElementById('btn-625-add-month');
      if (addBtn) {
        addBtn.addEventListener('click', function () {
          calcState.debt.s625.inflationRows.push({ label: 'Місяць ' + (calcState.debt.s625.inflationRows.length + 1), indexPct: 100.0 });
          renderView(container, ctx);
        });
      }
      container.querySelectorAll('[data-inf-label]').forEach(function (inp) {
        inp.addEventListener('change', function () {
          var i = Number(inp.getAttribute('data-inf-label'));
          if (calcState.debt.s625.inflationRows[i]) calcState.debt.s625.inflationRows[i].label = inp.value;
        });
      });
      container.querySelectorAll('[data-inf-val]').forEach(function (inp) {
        inp.addEventListener('change', function () {
          var i = Number(inp.getAttribute('data-inf-val'));
          if (calcState.debt.s625.inflationRows[i]) calcState.debt.s625.inflationRows[i].indexPct = Number(inp.value) || 100;
          renderView(container, ctx);
        });
      });
      container.querySelectorAll('[data-inf-del]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = Number(btn.getAttribute('data-inf-del'));
          calcState.debt.s625.inflationRows.splice(i, 1);
          renderView(container, ctx);
        });
      });
    } else {
      var alEnd = document.getElementById('calc-al-end');
      if (alEnd) alEnd.addEventListener('change', function () { calcState.debt.alimony.endDate = alEnd.value; renderView(container, ctx); });
      var alSm = document.getElementById('calc-al-startm');
      if (alSm) alSm.addEventListener('change', function () { calcState.debt.alimony.genStartMonth = alSm.value; });
      var alCnt = document.getElementById('calc-al-cnt');
      if (alCnt) alCnt.addEventListener('change', function () { calcState.debt.alimony.genMonthsCount = Number(alCnt.value) || 1; });
      var alAmt = document.getElementById('calc-al-amt');
      if (alAmt) alAmt.addEventListener('change', function () { calcState.debt.alimony.genMonthlyAmount = Number(alAmt.value) || 0; });
      var alGen = document.getElementById('btn-al-gen');
      if (alGen) {
        alGen.addEventListener('click', function () {
          calcState.debt.alimony.genStartMonth = document.getElementById('calc-al-startm').value;
          calcState.debt.alimony.genMonthsCount = Number(document.getElementById('calc-al-cnt').value) || 1;
          calcState.debt.alimony.genMonthlyAmount = Number(document.getElementById('calc-al-amt').value) || 0;
          generateAlimonyRows();
          renderView(container, ctx);
        });
      }
      container.querySelectorAll('[data-al-row-amt]').forEach(function (inp) {
        inp.addEventListener('change', function () {
          var i = Number(inp.getAttribute('data-al-row-amt'));
          if (calcState.debt.alimony.rows[i]) calcState.debt.alimony.rows[i].amount = Number(inp.value) || 0;
          renderView(container, ctx);
        });
      });
    }
  }

  global.LegalCalculators = {
    renderView: renderView
  };
})(window);
