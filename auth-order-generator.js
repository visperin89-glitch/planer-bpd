/**
 * Модуль формування та попереднього перегляду Наказу про уповноваження працівника (УПП)
 * Використовується виключно користувачами з правами ADMIN / В.о. начальника відділу зі справ БВПД (Призначено: Працівник).
 */
(function (global) {
  'use strict';

  var TRYZUB_PNG_BASE64 = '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';

  var SIGNERS = {
    'Сергій МЕРЗЛЯКОВ': {
      name: 'Сергій МЕРЗЛЯКОВ',
      lines: [
        'Начальник Південного управління',
        'надання безоплатної правничої',
        'допомоги'
      ]
    },
    'Сергій КУДРЯВЦЕВ': {
      name: 'Сергій КУДРЯВЦЕВ',
      lines: [
        'Заступник начальника Південного',
        'управління надання безоплатної',
        'правничої допомоги'
      ]
    }
  };

  var STAFF_ACCUSATIVE_BY_ID = {
    S04: 'юриста Одеського бюро правничої допомоги №3 Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Бойчеву Богдану Вячеславівну',
    S08: 'помічника юриста Одеського бюро правничої допомоги №4 Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Віюк Валерію Юріївну',
    S07: 'юриста Одеського бюро правничої допомоги №1 Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Гой Ірину Михайлівну',
    S09: 'помічника юриста Одеського бюро правничої допомоги №4 Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Кіцнак Катерину Миколаївну',
    S03: 'юриста Одеського бюро правничої допомоги №3 Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Кононенко Марину Олександрівну',
    S06: 'юриста Одеського бюро правничої допомоги №4 Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Кривопишу Анастасію Олександрівну',
    S2380: 'помічника юриста Одеського бюро правничої допомоги №1 Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Лелет Анну Анатоліївну',
    S11: 'помічника юриста Доброславського бюро правничої допомоги Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Мацуєву Ірину Леонідівну',
    S10: 'юриста Біляївського бюро правничої допомоги Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Олефір Вікторію Миколаївну',
    S05: 'начальника Одеського бюро правничої допомоги №4 Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Пихтіна Максима Олеговича',
    S02: 'заступника начальника Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Пучкову Інну Василівну',
    S01: 'начальника Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Туровського Ігоря Сергійовича'
  };

  var STAFF_ACCUSATIVE_BY_NAME = {
    'бойчева богдана вячеславівна': STAFF_ACCUSATIVE_BY_ID.S04,
    'віюк валерія юріївна': STAFF_ACCUSATIVE_BY_ID.S08,
    'гой ірина михайлівна': STAFF_ACCUSATIVE_BY_ID.S07,
    'кіцнак катерина миколаївна': STAFF_ACCUSATIVE_BY_ID.S09,
    'кононенко марина олександрівна': STAFF_ACCUSATIVE_BY_ID.S03,
    'кривопиша анастасія олександрівна': STAFF_ACCUSATIVE_BY_ID.S06,
    'лелет анна анатоліївна': STAFF_ACCUSATIVE_BY_ID.S2380,
    'мацуєва ірина леонідівна': STAFF_ACCUSATIVE_BY_ID.S11,
    'олефір вікторія миколаївна': STAFF_ACCUSATIVE_BY_ID.S10,
    'пихтін максим олегович': STAFF_ACCUSATIVE_BY_ID.S05,
    'пучкова інна василівна': STAFF_ACCUSATIVE_BY_ID.S02,
    'туровський ігор сергійович': STAFF_ACCUSATIVE_BY_ID.S01
  };

  var BUREAU_GENITIVE_BY_ID = {
    B1: 'Одеського бюро правничої допомоги №1',
    B3: 'Одеського бюро правничої допомоги №3',
    B4: 'Одеського бюро правничої допомоги №4',
    B6: 'Овідіопольського бюро правничої допомоги',
    BIL: 'Біляївського бюро правничої допомоги',
    DOB: 'Доброславського бюро правничої допомоги',
    DEPT: ''
  };

  var DEPT_TAIL_GENITIVE = 'Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги';

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function base64ToUint8Array(b64) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function declineName(fullName, caseName) {
    var clean = String(fullName || '').trim().replace(/\s+/g, ' ');
    if (!clean) return Promise.resolve('');
    var sh = global.shevchenko;
    if (!sh) return Promise.resolve(clean);

    var parts = clean.split(' ');
    var person = parts.length >= 3
      ? { familyName: parts[0], givenName: parts[1], patronymicName: parts.slice(2).join(' ') }
      : (parts.length === 2 ? { familyName: parts[0], givenName: parts[1] } : { givenName: parts[0] });
    var pat = (person.patronymicName || '').toLowerCase();
    person.gender = (pat.endsWith('на') || pat.endsWith('ївна') || pat.endsWith('івна')) ? 'feminine' : 'masculine';

    var fn = caseName === 'accusative' ? sh.inAccusative : sh.inDative;
    if (typeof fn !== 'function') return Promise.resolve(clean);
    return Promise.resolve()
      .then(function () { return fn(person); })
      .then(function (res) {
        return [res.familyName, res.givenName, res.patronymicName].filter(Boolean).join(' ') || clean;
      })
      .catch(function () { return clean; });
  }

  function formatInitialsDative(dativeFullName) {
    var clean = String(dativeFullName || '').trim().replace(/\s+/g, ' ');
    if (!clean) return '';
    var p = clean.split(' ');
    if (p.length >= 3) {
      return p[1].charAt(0).toUpperCase() + '. ' + p[2].charAt(0).toUpperCase() + '. ' + p[0];
    }
    if (p.length === 2) {
      return p[1].charAt(0).toUpperCase() + '. ' + p[0];
    }
    return clean;
  }

  function declinePositionAccusative(rawPos) {
    var s = String(rawPos || '').trim();
    if (!s) return 'працівника';
    var replacements = [
      [/^Заступник начальника\b/i, 'заступника начальника'],
      [/^Начальник\b/i, 'начальника'],
      [/^Помічник юриста\b/i, 'помічника юриста'],
      [/^Головний юрист\b/i, 'головного юриста'],
      [/^Провідний юрист\b/i, 'провідного юриста'],
      [/^Головний фахівець\b/i, 'головного фахівця'],
      [/^Провідний фахівець\b/i, 'провідного фахівця'],
      [/^Фахівець\b/i, 'фахівця'],
      [/^Юрист\b/i, 'юриста']
    ];
    for (var i = 0; i < replacements.length; i++) {
      if (replacements[i][0].test(s)) {
        return s.replace(replacements[i][0], replacements[i][1]);
      }
    }
    return s.charAt(0).toLowerCase() + s.slice(1);
  }

  function buildStaffAccusativePhrase(staffMember, bureauObj) {
    if (!staffMember) return Promise.resolve('');
    var sid = String(staffMember.id || '').trim();
    if (sid && STAFF_ACCUSATIVE_BY_ID[sid]) {
      return Promise.resolve(STAFF_ACCUSATIVE_BY_ID[sid]);
    }
    var normName = String(staffMember.full_name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (normName && STAFF_ACCUSATIVE_BY_NAME[normName]) {
      return Promise.resolve(STAFF_ACCUSATIVE_BY_NAME[normName]);
    }
    return declineName(staffMember.full_name, 'accusative').then(function (accName) {
      var posBase = String(staffMember.position || staffMember.short_position || 'юрист').trim();
      var posAcc = declinePositionAccusative(posBase);
      var lowPos = posAcc.toLowerCase();
      var hasFullChain = lowPos.indexOf('одеського відділу') !== -1 || lowPos.indexOf('південного міжрегіонального центру') !== -1;
      var unitGen = BUREAU_GENITIVE_BY_ID[staffMember.bureau_id] || '';
      if (!unitGen && bureauObj && bureauObj.name) {
        unitGen = String(bureauObj.name).replace(/^([А-ЯІЇЄҐа-яіїєґ']+)е\s+бюро/i, '$1ого бюро');
      }
      var prefixParts = [posAcc];
      if (!hasFullChain) {
        if (unitGen) prefixParts.push(unitGen);
        prefixParts.push(DEPT_TAIL_GENITIVE);
      }
      prefixParts.push(accName);
      return prefixParts.join(' ');
    });
  }

  function buildServiceAndCasePhrase(serviceType, caseTitle) {
    var srv = String(serviceType || '').trim();
    var title = String(caseTitle || '').trim();
    if (/^з питання захисту$/i.test(srv)) {
      srv = 'захисту';
    }
    if (srv && title) {
      var lowTitle = title.toLowerCase();
      var lowSrv = srv.toLowerCase();
      if (lowTitle.indexOf(lowSrv) === 0) {
        return title.replace(/\.+$/, '');
      }
      if (/^(у|в)\s+(справі|кримінальному|адміністративному)\b/i.test(title) || /^по\s+справі\b/i.test(title)) {
        return srv + ' ' + title.replace(/\.+$/, '');
      }
      return srv + ' у справі ' + title.replace(/\.+$/, '');
    }
    if (srv) return srv.replace(/\.+$/, '');
    return title.replace(/\.+$/, '') || '______________________________';
  }

  function getSignerConfig(signerName) {
    return SIGNERS[signerName] || SIGNERS['Сергій МЕРЗЛЯКОВ'];
  }

  function ensurePeriod(text) {
    var s = String(text || '').trim();
    if (!s) return '.';
    return /[.!?»"]$/.test(s) ? (/[.!?]$/.test(s) ? s : s + '.') : (s + '.');
  }

  function buildPreviewHtml(data) {
    var d = data || {};
    var signerCfg = getSignerConfig(d.signerName);
    var clientIni = String(d.clientInitialsDative || '').trim() || '____________________';
    var clientFull = String(d.clientFullDative || '').trim() || '________________________________________';
    var grantDate = String(d.grantOrderDate || '').trim() || '__.__.____';
    var grantNum = String(d.grantOrderNum || '').trim() || '_______________';
    var staffPhrase = String(d.staffAccusativePhrase || '').trim() || '________________________________________________';
    var actionPhrase = ensurePeriod(d.serviceAndCasePhrase || '______________________________');
    var imgSrc = 'data:image/png;base64,' + TRYZUB_PNG_BASE64;

    return (
      '<div style="background:#ffffff;color:#000000;font-family:\'Times New Roman\',Times,serif;width:100%;max-width:740px;margin:0 auto;padding:34px 28px 42px 52px;box-shadow:0 4px 18px rgba(15,23,42,0.14);border:1px solid #cbd5e1;font-size:13pt;line-height:1.15;">' +
        '<div style="text-align:center;margin-bottom:4px;">' +
          '<img src="' + imgSrc + '" alt="Герб України" style="width:45px;height:64px;display:inline-block;">' +
        '</div>' +
        '<div style="text-align:center;font-size:14pt;font-weight:700;line-height:1.1;margin-bottom:14px;">' +
          'ПІВДЕННИЙ МІЖРЕГІОНАЛЬНИЙ ЦЕНТР З НАДАННЯ<br>' +
          'БЕЗОПЛАТНОЇ ПРАВНИЧОЇ ДОПОМОГИ' +
        '</div>' +
        '<div style="text-align:center;font-size:14pt;font-weight:700;letter-spacing:1px;margin:10px 0 14px 0;">Н А К А З</div>' +
        '<table style="width:100%;border-collapse:collapse;font-size:13pt;margin-bottom:16px;">' +
          '<tr>' +
            '<td style="width:33%;text-align:left;padding:0;border:none;">від __________________</td>' +
            '<td style="width:34%;text-align:center;padding:0;border:none;">Одеса</td>' +
            '<td style="width:33%;text-align:right;padding:0;border:none;">№ _________</td>' +
          '</tr>' +
        '</table>' +
        '<div style="font-weight:700;line-height:1.15;margin-bottom:14px;">' +
          'Про уповноваження працівника<br>' +
          'Південного міжрегіонального центру<br>' +
          'з надання безоплатної правничої допомоги<br>' +
          'для надання безоплатної вторинної<br>' +
          'правничої допомоги<br>' +
          escHtml(clientIni) +
        '</div>' +
        '<p style="text-align:justify;text-indent:1.2cm;margin:0 0 12px 0;">' +
          'Відповідно до пункту 10 частини першої статті 17, частин третьої та четвертої статті 21, пункту 3 частини першої статті 25 Закону України «Про безоплатну правничу допомогу» та на підставі наказу Південного міжрегіонального центру з надання безоплатної правничої допомоги від ' +
          escHtml(grantDate) + ' № ' + escHtml(grantNum) +
          ' «Про надання безоплатної вторинної правничої допомоги ' + escHtml(clientIni) + '», -' +
        '</p>' +
        '<p style="font-weight:700;margin:0 0 10px 0;">НАКАЗУЮ:</p>' +
        '<p style="text-align:justify;text-indent:1.2cm;margin:0 0 10px 0;">' +
          '1. Уповноважити ' + escHtml(staffPhrase) +
          ' для надання безоплатної вторинної правничої допомоги ' + escHtml(clientFull) +
          ' у вигляді ' + escHtml(actionPhrase) +
        '</p>' +
        '<p style="text-align:justify;text-indent:1.2cm;margin:0 0 10px 0;">' +
          '2. Цей наказ діє до використання всіх національних засобів правового захисту, а у випадку складення документів процесуального характеру як виду правничої допомоги – до моменту передання клієнту відповідних складених документів.' +
        '</p>' +
        '<p style="text-align:justify;text-indent:1.2cm;margin:0 0 24px 0;">' +
          '3. Контроль за виконанням цього наказу покласти на начальника Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Туровського Ігоря Сергійовича.' +
        '</p>' +
        '<table style="width:100%;border-collapse:collapse;font-size:13pt;font-weight:700;">' +
          '<tr>' +
            '<td style="width:62%;text-align:left;vertical-align:bottom;padding:0;border:none;line-height:1.15;">' +
              escHtml(signerCfg.lines[0]) + '<br>' +
              escHtml(signerCfg.lines[1]) + '<br>' +
              escHtml(signerCfg.lines[2]) +
            '</td>' +
            '<td style="width:38%;text-align:right;vertical-align:bottom;padding:0;border:none;">' +
              escHtml(signerCfg.name) +
            '</td>' +
          '</tr>' +
        '</table>' +
      '</div>'
    );
  }

  function tr(text, opts) {
    var cfg = Object.assign({
      text: String(text == null ? '' : text),
      font: 'Times New Roman',
      size: 26,
      language: 'uk-UA'
    }, opts || {});
    return new global.docx.TextRun(cfg);
  }

  function generateDocxBlob(data) {
    var D = global.docx;
    if (!D || !D.Document || !D.Packer) {
      return Promise.reject(new Error('Бібліотека Word (.docx) ще не завантажилася'));
    }
    var d = data || {};
    var signerCfg = getSignerConfig(d.signerName);
    var clientIni = String(d.clientInitialsDative || '').trim() || '____________________';
    var clientFull = String(d.clientFullDative || '').trim() || '________________________________________';
    var grantDate = String(d.grantOrderDate || '').trim() || '__.__.____';
    var grantNum = String(d.grantOrderNum || '').trim() || '_______________';
    var staffPhrase = String(d.staffAccusativePhrase || '').trim() || '________________________________________________';
    var actionPhrase = ensurePeriod(d.serviceAndCasePhrase || '______________________________');
    var imgBytes = base64ToUint8Array(TRYZUB_PNG_BASE64);

    var noBorders = {
      top: { style: D.BorderStyle.NONE },
      bottom: { style: D.BorderStyle.NONE },
      left: { style: D.BorderStyle.NONE },
      right: { style: D.BorderStyle.NONE },
      insideHorizontal: { style: D.BorderStyle.NONE },
      insideVertical: { style: D.BorderStyle.NONE }
    };
    var spacingTight = { line: 240, after: 0 };
    var spacingBody = { line: 240, after: 120 };
    var indentPx = 680;

    var doc = new D.Document({
      creator: 'Робочий планер Одеського відділу БПД',
      title: 'Наказ про уповноваження працівника',
      sections: [
        {
          properties: {
            page: {
              size: { width: 11906, height: 16838 },
              margin: { top: 1134, right: 567, bottom: 1701, left: 1701 }
            }
          },
          children: [
            new D.Paragraph({
              alignment: D.AlignmentType.CENTER,
              spacing: { after: 60 },
              children: [
                new D.ImageRun({
                  data: imgBytes,
                  transformation: { width: 45, height: 64 }
                })
              ]
            }),
            new D.Paragraph({
              alignment: D.AlignmentType.CENTER,
              spacing: spacingTight,
              children: [tr('ПІВДЕННИЙ МІЖРЕГІОНАЛЬНИЙ ЦЕНТР З НАДАННЯ', { bold: true, size: 28 })]
            }),
            new D.Paragraph({
              alignment: D.AlignmentType.CENTER,
              spacing: { line: 240, after: 240 },
              children: [tr('БЕЗОПЛАТНОЇ ПРАВНИЧОЇ ДОПОМОГИ', { bold: true, size: 28 })]
            }),
            new D.Paragraph({
              alignment: D.AlignmentType.CENTER,
              spacing: { line: 240, after: 240 },
              children: [tr('Н А К А З', { bold: true, size: 28 })]
            }),
            new D.Table({
              width: { size: 100, type: D.WidthType.PERCENTAGE },
              borders: noBorders,
              rows: [
                new D.TableRow({
                  children: [
                    new D.TableCell({
                      width: { size: 34, type: D.WidthType.PERCENTAGE },
                      borders: noBorders,
                      children: [new D.Paragraph({ alignment: D.AlignmentType.LEFT, spacing: spacingTight, children: [tr('від __________________')] })]
                    }),
                    new D.TableCell({
                      width: { size: 33, type: D.WidthType.PERCENTAGE },
                      borders: noBorders,
                      children: [new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: spacingTight, children: [tr('Одеса')] })]
                    }),
                    new D.TableCell({
                      width: { size: 33, type: D.WidthType.PERCENTAGE },
                      borders: noBorders,
                      children: [new D.Paragraph({ alignment: D.AlignmentType.RIGHT, spacing: spacingTight, children: [tr('№ _________')] })]
                    })
                  ]
                })
              ]
            }),
            new D.Paragraph({ spacing: spacingBody, children: [] }),
            new D.Paragraph({ spacing: spacingTight, children: [tr('Про уповноваження працівника', { bold: true })] }),
            new D.Paragraph({ spacing: spacingTight, children: [tr('Південного міжрегіонального центру', { bold: true })] }),
            new D.Paragraph({ spacing: spacingTight, children: [tr('з надання безоплатної правничої допомоги', { bold: true })] }),
            new D.Paragraph({ spacing: spacingTight, children: [tr('для надання безоплатної вторинної', { bold: true })] }),
            new D.Paragraph({ spacing: spacingTight, children: [tr('правничої допомоги', { bold: true })] }),
            new D.Paragraph({ spacing: { line: 240, after: 200 }, children: [tr(clientIni, { bold: true })] }),
            new D.Paragraph({
              alignment: D.AlignmentType.JUSTIFIED,
              indent: { firstLine: indentPx },
              spacing: { line: 240, after: 200 },
              children: [
                tr(
                  'Відповідно до пункту 10 частини першої статті 17, частин третьої та четвертої статті 21, пункту 3 частини першої статті 25 Закону України «Про безоплатну правничу допомогу» та на підставі наказу Південного міжрегіонального центру з надання безоплатної правничої допомоги від ' +
                  grantDate + ' № ' + grantNum +
                  ' «Про надання безоплатної вторинної правничої допомоги ' + clientIni + '», -'
                )
              ]
            }),
            new D.Paragraph({
              spacing: spacingBody,
              children: [tr('НАКАЗУЮ:', { bold: true })]
            }),
            new D.Paragraph({
              alignment: D.AlignmentType.JUSTIFIED,
              indent: { firstLine: indentPx },
              spacing: spacingBody,
              children: [
                tr('1. Уповноважити ' + staffPhrase + ' для надання безоплатної вторинної правничої допомоги ' + clientFull + ' у вигляді ' + actionPhrase)
              ]
            }),
            new D.Paragraph({
              alignment: D.AlignmentType.JUSTIFIED,
              indent: { firstLine: indentPx },
              spacing: spacingBody,
              children: [
                tr('2. Цей наказ діє до використання всіх національних засобів правового захисту, а у випадку складення документів процесуального характеру як виду правничої допомоги – до моменту передання клієнту відповідних складених документів.')
              ]
            }),
            new D.Paragraph({
              alignment: D.AlignmentType.JUSTIFIED,
              indent: { firstLine: indentPx },
              spacing: { line: 240, after: 360 },
              children: [
                tr('3. Контроль за виконанням цього наказу покласти на начальника Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги Туровського Ігоря Сергійовича.')
              ]
            }),
            new D.Table({
              width: { size: 100, type: D.WidthType.PERCENTAGE },
              borders: noBorders,
              rows: [
                new D.TableRow({
                  children: [
                    new D.TableCell({
                      width: { size: 62, type: D.WidthType.PERCENTAGE },
                      borders: noBorders,
                      children: signerCfg.lines.map(function (ln) {
                        return new D.Paragraph({ spacing: spacingTight, children: [tr(ln, { bold: true })] });
                      })
                    }),
                    new D.TableCell({
                      width: { size: 38, type: D.WidthType.PERCENTAGE },
                      verticalAlign: D.VerticalAlign.BOTTOM,
                      borders: noBorders,
                      children: [
                        new D.Paragraph({
                          alignment: D.AlignmentType.RIGHT,
                          spacing: spacingTight,
                          children: [tr(signerCfg.name, { bold: true })]
                        })
                      ]
                    })
                  ]
                })
              ]
            })
          ]
        }
      ]
    });

    return D.Packer.toBlob(doc);
  }

  function sanitizeFilenamePart(str) {
    return String(str || '')
      .trim()
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, '_');
  }

  function buildDocxFilename(staffName, clientName, kiasNumber) {
    var stfLast = sanitizeFilenamePart(String(staffName || '').trim().split(/\s+/)[0] || 'Працівник');
    var clLast = sanitizeFilenamePart(String(clientName || '').trim().split(/\s+/)[0] || 'Клієнт');
    var kiasPart = kiasNumber ? ('_' + sanitizeFilenamePart(kiasNumber)) : '';
    return 'Наказ_УПП_' + stfLast + '_' + clLast + kiasPart + '.docx';
  }

  function downloadDocx(data) {
    return generateDocxBlob(data).then(function (blob) {
      var fileName = buildDocxFilename(data && data.staffName, data && data.clientName, data && data.kiasNumber);
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      return fileName;
    });
  }

  global.AuthOrderGenerator = {
    SIGNERS: SIGNERS,
    declineName: declineName,
    formatInitialsDative: formatInitialsDative,
    buildStaffAccusativePhrase: buildStaffAccusativePhrase,
    buildServiceAndCasePhrase: buildServiceAndCasePhrase,
    buildPreviewHtml: buildPreviewHtml,
    generateDocxBlob: generateDocxBlob,
    downloadDocx: downloadDocx
  };
})(window);
