/**
 * Модуль генерації талона попереднього запису на прийом (строго 1 аркуш A5/A4)
 * QR-код (qrcode@1.5.1 UTF-8), офіційна емблема з ./brnadbook-bpd/, експорт PDF, Word (.docx) та текст
 */
(function (global) {
  'use strict';

  var EMBEDDED_LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 731 564"><style>.bpd-t{fill:#000000;}.bpd-g{fill:#286E28;}</style><g><path class="bpd-t" d="M221.46,234.6v6.4h5.98c4.62,0,4.58-6.4,0-6.4H221.46z M227.48,227.22c15.63,0,15.63,21.19,0,21.23H213.1v-32.67h23.47v7.46h-15.12v3.97H227.48z"/><path class="bpd-t" d="M265.07,223.25h-12.08v4.62h11.11v7.42h-11.11v5.74h12.52v7.42h-20.81v-32.67h20.4v7.46H265.07z"/><path class="bpd-t" d="M270.83,223.4c-0.28-6.02,4.62-8.82,10.31-8.82c7.15,0,10.74,4.72,10.74,9.47c0,2.15-0.94,4.62-2.85,6.07c3.32,1.77,4.72,4.39,4.72,8.08c0,5.79-4.2,10.27-12.6,10.27c-7.09,0-11.43-3.93-11.43-11.25h7.33c0,2.57,1.69,4.2,4.11,4.2c5.6,0,5.6-7.42,0-7.42h-2.3v-6.81h2.19c4.1,0,4.02-5.69,0.09-5.69c-1.82,0-2.9,0.69-2.9,1.91H270.83z"/><path class="bpd-t" d="M322.21,231.48c0-11.76-16.38-11.76-16.38,0C305.82,243.24,322.21,243.33,322.21,231.48z M297.23,231.48c0-22.59,33.52-22.59,33.52,0S297.23,254.11,297.23,231.48z"/><path class="bpd-t" d="M363.55,248.46h-8.54v-24.97h-10.08v24.97h-8.54v-32.67h27.17V248.46z"/><path class="bpd-t" d="M375.39,248.44h-8.17v-1.21l14.71-31.87h3.6l14.75,31.87v1.21h-8.17l-8.4-19.14L375.39,248.44z"/><path class="bpd-t" d="M418.43,228.62l-3.68,8.59h7.46L418.43,228.62z M424.92,244.34h-12.88l-1.92,4.1h-8.17v-1.21l14.7-31.87h3.6L435,247.23v1.21h-8.17l-1.92-4.1H424.92z"/><path class="bpd-t" d="M433.08,223.25v-7.46h24.28v7.46h-7.98v25.2h-8.26v-25.2H433.08z"/><path class="bpd-t" d="M488.67,248.46h-8.54v-13.12h-10.08v13.12h-8.54v-32.67h8.54v11.86h10.08v-11.86h8.54V248.46z"/><path class="bpd-t" d="M508.8,228.62l-3.68,8.59h7.46L508.8,228.62z M515.3,244.34h-12.89l-1.92,4.1h-8.16v-1.21l14.7-31.87h3.6l14.75,31.87v1.21h-8.17L515.3,244.34z"/><path class="bpd-t" d="M220.81,336.62h9.24l-4.71-11.81L220.81,336.62z M215.96,347.63h-6.9v-10.92h3.31l11.2-25.86h3.6l11.58,25.86h3.41v10.92h-6.87v-3.6h-19.33L215.96,347.63z"/><path class="bpd-t" d="M268.82,327.68c0-11.75-16.38-11.75-16.38,0C252.44,339.43,268.82,339.53,268.82,327.68z M243.85,327.68c0-22.59,33.52-22.59,33.52,0S243.85,350.32,243.85,327.68z"/><path class="bpd-t" d="M310.17,343.96h-8.54v-24.97h-10.09v24.97H283v-32.68h27.17V343.96z"/><path class="bpd-t" d="M340.86,327.68c0-11.75-16.38-11.75-16.38,0C324.48,339.43,340.86,339.53,340.86,327.68z M315.89,327.68c0-22.59,33.52-22.59,33.52,0S315.89,350.32,315.89,327.68z"/><path class="bpd-t" d="M383.89,311.18h2.99v32.77h-8.54v-14.57l-6.96,7.28h-0.94l-6.9-7.28v14.57H355v-32.77h3.08l12.79,14.19L383.89,311.18z"/><path class="bpd-t" d="M417.55,327.68c0-11.75-16.38-11.75-16.38,0C401.17,339.43,417.55,339.53,417.55,327.68z M392.58,327.68c0-22.59,33.52-22.59,33.52,0S392.58,350.32,392.58,327.68z"/><path class="bpd-t" d="M440.2,343.96h-8.49v-32.68h20.34v7.46H440.2V343.96z"/><path class="bpd-t" d="M465.93,324.1l-3.68,8.59h7.46L465.93,324.1z M472.41,339.84h-12.88l-1.91,4.11h-8.17v-1.22l14.71-31.89h3.6l14.75,31.89v1.22h-8.17L472.41,339.84z"/><path class="bpd-t" d="M240.38,296.17h-8.57v-25.05H221.7v25.05h-8.57v-32.78h27.25V296.17z"/><path class="bpd-t" d="M247.64,296.17v-32.78h14.42c15.69,0.05,15.69,24.4,0,24.4h-6.04v8.38h-8.38V296.17z M262.02,270.87c-1.97-0.05-4.08,0-5.99,0v9.37h5.99C266.6,280.24,266.89,270.92,262.02,270.87z"/><path class="bpd-t" d="M295.98,292.04h-12.92l-1.92,4.12h-8.2v-1.22l14.75-31.98h3.6l14.8,31.98v1.22h-8.2L295.98,292.04z M289.47,276.26l-3.7,8.62h7.49L289.47,276.26z"/><path class="bpd-t" d="M330.9,279.12c2.67,1.36,3.93,3.79,3.93,6.7c-0.05,5.71-3.52,10.35-10.21,10.35h-15.36v-32.78h14c5.66,0,10.21,4.4,10.21,10.07C333.48,275.43,332.49,277.81,330.9,279.12z M317.37,270.88v5.29h5.29c3.33,0,3.33-5.29-0.04-5.29H317.37z M317.37,283.14v5.57h6.7c3.37,0,3.33-5.57-0.04-5.57H317.37z"/><path class="bpd-t" d="M367.57,296.17H359v-13.16h-10.11v13.16h-8.57v-32.78h8.57v11.9H359v-11.9h8.57V296.17z"/><path class="bpd-t" d="M377.89,296.2h-2.99v-32.82h8.57v16.06l16.58-16.19h3.04v32.92h-8.66v-16.11l-16.52,16.15L377.89,296.2z"/><path class="bpd-t" d="M426.12,296.17v-11.42h-1.69c-11.38,0-15.5-5.81-15.5-17.33v-4.02h8.62v4.02c0,5.57,0.42,9.37,6.93,9.37h1.64v-13.4h8.52v32.78H426.12z"/><path class="bpd-t" d="M460.77,292.04h-12.92l-1.92,4.12h-8.2v-1.22l14.75-31.98h3.6l14.8,31.98v1.22h-8.2L460.77,292.04z M454.26,276.26l-3.7,8.62h7.49L454.26,276.26z"/><polygon class="bpd-g" points="486.41,113.77 486.41,169.74 561.14,169.74 561.14,393.64 486.41,393.64 486.41,449.62 617.11,449.62 617.11,113.77"/><polygon class="bpd-g" points="244.97,169.74 244.97,113.77 114.27,113.77 114.27,449.62 244.97,449.62 244.97,393.64 170.25,393.64 170.25,169.74"/></g></svg>';

  var cachedLogoPng = null; // { bytes: Uint8Array, dataUrl: string }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatUaDate(isoDate) {
    if (!isoDate) return '—';
    var parts = String(isoDate).split('-');
    if (parts.length === 3) {
      return parts[2] + '.' + parts[1] + '.' + parts[0];
    }
    return isoDate;
  }

  function buildTicketNumber(visitDate, visitTime) {
    var d = String(visitDate || '').replace(/-/g, '') || '00000000';
    var t = String(visitTime || '00:00').replace(/:/g, '');
    return 'БПД-' + d + '-' + t;
  }

  function uint8ToBase64(bytes) {
    var bin = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function dataUrlToUint8Array(dataUrl) {
    var base64 = String(dataUrl).split(',')[1] || '';
    var binary = atob(base64);
    var len = binary.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function renderSvgToPng(svgString, width, height) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);
      img.onload = function () {
        try {
          var canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          var dataUrl = canvas.toDataURL('image/png');
          resolve({ bytes: dataUrlToUint8Array(dataUrl), dataUrl: dataUrl });
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = function () {
        reject(new Error('Помилка рендерингу емблеми у PNG'));
      };
      img.src = svgUrl;
    });
  }

  function getLogoAssets() {
    if (cachedLogoPng) {
      return Promise.resolve(cachedLogoPng);
    }
    var pngPath = (global.APP_CONFIG && global.APP_CONFIG.ASSETS && global.APP_CONFIG.ASSETS.logoMainColorPng) || './brnadbook-bpd/main_logo/png/color.png';
    return fetch(pngPath)
      .then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.arrayBuffer();
      })
      .then(function (buf) {
        var bytes = new Uint8Array(buf);
        var dataUrl = 'data:image/png;base64,' + uint8ToBase64(bytes);
        cachedLogoPng = { bytes: bytes, dataUrl: dataUrl };
        return cachedLogoPng;
      })
      .catch(function () {
        return renderSvgToPng(EMBEDDED_LOGO_SVG, 366, 282).then(function (res) {
          cachedLogoPng = res;
          return res;
        });
      });
  }

  function timeToMinutes(hhmm) {
    var parts = String(hhmm || '00:00').split(':').map(Number);
    return ((parts[0] || 0) * 60) + (parts[1] || 0);
  }

  function minutesToTime(totalMins) {
    var h = Math.floor(totalMins / 60);
    var m = totalMins % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }

  function formatVisitTimeRange(visitTime, durationMin) {
    var start = String(visitTime || '09:00');
    var dur = Number(durationMin) || 30;
    return start + ' – ' + minutesToTime(timeToMinutes(start) + dur);
  }

  function buildQrPayload(ticketData) {
    var compactDate = String(ticketData.visit_date || '').replace(/-/g, '') || '20260101';
    var startTime = String(ticketData.visit_time || '09:00');
    var dur = Number(ticketData.duration_min) || 30;
    var endTime = minutesToTime(timeToMinutes(startTime) + dur);
    var dtStart = compactDate + 'T' + startTime.replace(/:/g, '') + '00';
    var dtEnd = compactDate + 'T' + endTime.replace(/:/g, '') + '00';
    return [
      'BEGIN:VEVENT',
      'SUMMARY:Прийом БПД (№ ' + (ticketData.ticket_number || '') + ')',
      'DTSTART:' + dtStart,
      'DTEND:' + dtEnd,
      'LOCATION:' + (ticketData.bureau_address || ''),
      'DESCRIPTION:' + (ticketData.bureau_name || '') + ' | Тел: ' + (ticketData.bureau_phone || ''),
      'END:VEVENT'
    ].join('\n');
  }

  function generateQrDataUrl(ticketData) {
    var payload = buildQrPayload(ticketData);
    var opts = {
      width: 320,
      margin: 4,
      errorCorrectionLevel: 'L',
      color: { dark: '#000000', light: '#ffffff' }
    };

    if (!global.QRCode || typeof global.QRCode.toDataURL !== 'function') {
      return Promise.resolve('');
    }

    return new Promise(function (resolve) {
      global.QRCode.toDataURL(payload, opts, function (err, url) {
        if (!err && url) {
          resolve(url);
          return;
        }
        try {
          var utf8Bytes = new TextEncoder().encode(payload);
          global.QRCode.toDataURL([{ data: utf8Bytes, mode: 'byte' }], opts, function (err2, url2) {
            resolve(err2 ? '' : url2);
          });
        } catch (e) {
          resolve('');
        }
      });
    });
  }

  function renderTicketMarkup(ticketData, qrDataUrl, logoDataUrl) {
    var uaDate = formatUaDate(ticketData.visit_date);
    var timeDisplay = formatVisitTimeRange(ticketData.visit_time, ticketData.duration_min);
    var logoSrc = logoDataUrl || ((global.APP_CONFIG && global.APP_CONFIG.ASSETS && global.APP_CONFIG.ASSETS.logoMainColorSvg) || './brnadbook-bpd/main_logo/svg/color.svg');
    var shelterText = ticketData.shelter_address ? (' (' + escapeHtml(ticketData.shelter_address) + ')') : '';
    var hasSpecialist = Boolean(ticketData.specialist_name && String(ticketData.specialist_name).trim());

    var qrHtml = qrDataUrl
      ? '<img src="' + qrDataUrl + '" alt="QR-код талона" style="image-rendering:pixelated;" class="ticket-qr-img w-[108px] h-[108px] block">'
      : '<div class="w-[108px] h-[108px] flex items-center justify-center text-[10px] text-slate-500 border border-slate-200">QR</div>';

    return (
      '<div id="ticket-preview-sheet" class="bg-white text-slate-900 border-2 border-[#286E28] rounded-md p-4 md:p-5 flex flex-col gap-2.5">' +
        '<!-- Шапка талона -->' +
        '<div class="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-200">' +
          '<div class="flex items-center gap-3 min-w-0">' +
            '<img src="' + logoSrc + '" alt="Безоплатна правнича допомога" class="ticket-logo-img h-11 w-auto shrink-0" onerror="this.onerror=null;this.src=\'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(EMBEDDED_LOGO_SVG) + '\'">' +
            '<div class="border-l border-slate-300 pl-3 min-w-0">' +
              '<p class="font-title font-semibold text-[13px] leading-snug text-slate-900">Одеський відділ надання<br>безоплатної правничої допомоги</p>' +
            '</div>' +
          '</div>' +
          '<div class="flex flex-col items-center gap-1 shrink-0 max-w-[148px]">' +
            '<div class="p-1 bg-white border border-slate-200 rounded">' + qrHtml + '</div>' +
            '<span class="text-[9.5px] leading-tight text-slate-600 text-center">Відскануйте QR-код, щоб зберегти адресу, телефон бюро, дату та час прийому</span>' +
          '</div>' +
        '</div>' +

        '<!-- Заголовок талона -->' +
        '<h2 class="font-headline font-bold text-[13px] md:text-[14px] text-center text-slate-900 tabular-nums tracking-tight">' +
          'ТАЛОН ПОПЕРЕДНЬОГО ЗАПИСУ НА ПРИЙОМ № ' + escapeHtml(ticketData.ticket_number) +
        '</h2>' +

        '<!-- Зелений блок дати та часу -->' +
        '<div class="ticket-banner border rounded px-3 py-2 grid grid-cols-2 gap-3 items-center">' +
          '<div class="flex items-center gap-1.5">' +
            '<span class="font-label font-semibold text-[10.5px] uppercase">ДАТА ПРИЙОМУ:</span>' +
            '<span class="font-headline font-bold text-[13px] tabular-nums">' + escapeHtml(uaDate) + '</span>' +
          '</div>' +
          '<div class="flex items-center justify-end gap-1.5 border-l border-[#1f7a3e]/30 pl-3">' +
            '<span class="font-label font-semibold text-[10.5px] uppercase">ЧАС ПРИЙОМУ:</span>' +
            '<span class="font-headline font-bold text-[13px] tabular-nums">' + escapeHtml(timeDisplay) + '</span>' +
          '</div>' +
        '</div>' +

        '<!-- Таблиця реквізитів (без категорії питання та виду допомоги) -->' +
        '<div class="border border-slate-200 rounded overflow-hidden">' +
          '<table class="w-full border-collapse text-left text-[11.5px]">' +
            '<tbody class="divide-y divide-slate-200">' +
              '<tr>' +
                '<th scope="row" class="ticket-table-th w-40 px-2.5 py-1.5 font-semibold text-left">Підрозділ:</th>' +
                '<td class="px-2.5 py-1.5 font-semibold text-slate-900">' + escapeHtml(ticketData.bureau_name) + '</td>' +
              '</tr>' +
              '<tr>' +
                '<th scope="row" class="ticket-table-th px-2.5 py-1.5 font-semibold text-left">Адреса прийому:</th>' +
                '<td class="px-2.5 py-1.5 text-slate-900">' + escapeHtml(ticketData.bureau_address) + '</td>' +
              '</tr>' +
              '<tr>' +
                '<th scope="row" class="ticket-table-th px-2.5 py-1.5 font-semibold text-left">Телефон бюро:</th>' +
                '<td class="px-2.5 py-1.5 font-mono tabular-nums text-slate-900">' + escapeHtml(ticketData.bureau_phone) + '</td>' +
              '</tr>' +
              '<tr>' +
                '<th scope="row" class="ticket-table-th px-2.5 py-1.5 font-semibold text-left">Клієнт:</th>' +
                '<td class="px-2.5 py-1.5 font-semibold text-slate-900">' + escapeHtml(ticketData.client_name || '—') + '</td>' +
              '</tr>' +
              (hasSpecialist
                ? '<tr>' +
                    '<th scope="row" class="ticket-table-th px-2.5 py-1.5 font-semibold text-left">Фахівець, який проводить прийом:</th>' +
                    '<td class="px-2.5 py-1.5 text-slate-900">' + escapeHtml(ticketData.specialist_name) + '</td>' +
                  '</tr>'
                : '') +
            '</tbody>' +
          '</table>' +
        '</div>' +

        '<!-- Об\'єднана пам\'ятка клієнта -->' +
        '<div class="ticket-memo-box rounded-r p-2.5 flex flex-col gap-1.5 text-[10.8px] leading-snug">' +
          '<h3 class="font-headline font-bold text-[11px] uppercase text-slate-900">ЩО ВЗЯТИ З СОБОЮ НА ПРИЙОМ</h3>' +
          '<ul class="list-disc pl-4 flex flex-col gap-1 text-slate-800">' +
            '<li>Для отримання усної правової консультації пред&#39;явлення документів не є обов&#39;язковим, проте рекомендовано взяти наявні матеріали по суті питання.</li>' +
            '<li>Для подання звернення про надання безоплатної вторинної правничої допомоги (звернення до суду, представництво інтересів) обов&#39;язково мати оригінали:' +
              '<ol class="list-decimal pl-4 mt-0.5 flex flex-col gap-0.5">' +
                '<li>Документа, що посвідчує особу (паспорт громадянина України або інший документ, що посвідчує особу).</li>' +
                '<li>РНОКПП / ІПН (крім осіб, які через свої релігійні переконання відмовилися від його прийняття та мають відповідну відмітку в паспорті).</li>' +
                '<li>Усіх наявних документів по суті справи (копії позовів, ухвал чи рішень судів, договорів, довідок, відповідей органів влади тощо).</li>' +
              '</ol>' +
            '</li>' +
          '</ul>' +
          (ticketData.is_repeat
            ? '<div class="ticket-repeat-box rounded p-2 text-[10.5px] leading-snug">' +
                '<strong>ЗВЕРНІТЬ УВАГУ (ПОВТОРНЕ ЗВЕРНЕННЯ):</strong> Якщо ви раніше вже зверталися до бюро правничої допомоги та подавали документи, під час повторного звернення необхідно надати весь пакет документів заново у повному обсязі.' +
              '</div>'
            : '') +
        '</div>' +

        '<!-- Нижній блок правил та безпеки -->' +
        '<div class="pt-2 border-t border-slate-200 flex flex-col gap-0.5 text-[10.2px] leading-snug text-slate-600">' +
          '<p class="font-semibold text-slate-800">ВАЖЛИВА ІНФОРМАЦІЯ ДЛЯ ВІДВІДУВАЧІВ:</p>' +
          '<p>• <strong>Час візиту:</strong> просимо прибути за 5–10 хв до призначеного часу; при запізненні &gt;15 хв — жива черга або перенесення на інший час.</p>' +
          '<p>• <strong>Скасування / перенесення запису:</strong> будь ласка, завчасно повідомте бюро за телефоном <span class="font-mono tabular-nums text-slate-900">' + escapeHtml(ticketData.bureau_phone) + '</span>.</p>' +
          '<p>• <strong>Повітряна тривога:</strong> під час тривоги прийом тимчасово припиняється, відвідувачі прямують до укриття' + shelterText + '; відновлення прийому — упродовж 30 хв після відбою.</p>' +
          '<p>• <strong>Єдиний контакт-центр БПД:</strong> <strong class="font-mono tabular-nums text-[#1f7a3e]">0 800 213 103</strong> (у будні 08:00–18:00, безкоштовно) та месенджери (Telegram, Viber, Facebook, Instagram).</p>' +
        '</div>' +
      '</div>'
    );
  }

  function downloadPDF(ticketData) {
    if (typeof global.html2pdf !== 'function') {
      return Promise.reject(new Error('Бібліотека html2pdf не завантажена'));
    }

    return Promise.all([getLogoAssets(), generateQrDataUrl(ticketData)]).then(function (results) {
      var logo = results[0];
      var qrUrl = results[1];

      var wrapper = document.createElement('div');
      wrapper.style.position = 'fixed';
      wrapper.style.left = '-9999px';
      wrapper.style.top = '0';
      wrapper.style.width = '140mm';
      wrapper.style.background = '#ffffff';
      wrapper.style.color = '#0f172a';
      wrapper.style.zIndex = '-1';
      wrapper.innerHTML = renderTicketMarkup(ticketData, qrUrl, logo.dataUrl);

      var sheet = wrapper.querySelector('#ticket-preview-sheet');
      sheet.classList.add('pdf-a5-compact');

      document.body.appendChild(wrapper);

      var opt = {
        margin: [3, 4, 3, 4],
        filename: 'Талон_' + ticketData.ticket_number + '.pdf',
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollY: 0 },
        jsPDF: { unit: 'mm', format: 'a5', orientation: 'portrait' },
        pagebreak: { mode: ['avoid-all'] }
      };

      function cleanup() {
        if (wrapper.parentNode) {
          wrapper.parentNode.removeChild(wrapper);
        }
      }

      return new Promise(function (resolve, reject) {
        global.html2pdf().set(opt).from(sheet).save().then(
          function () {
            cleanup();
            resolve();
          },
          function (err) {
            cleanup();
            reject(err);
          }
        );
      });
    });
  }

  function downloadDocx(ticketData) {
    if (!global.docx) {
      return Promise.reject(new Error('Бібліотека docx не завантажена'));
    }

    return Promise.all([getLogoAssets(), generateQrDataUrl(ticketData)]).then(function (results) {
      var logo = results[0];
      var qrUrl = results[1];
      var qrBytes = qrUrl ? dataUrlToUint8Array(qrUrl) : null;

      var D = global.docx;
      var Document = D.Document;
      var Packer = D.Packer;
      var Paragraph = D.Paragraph;
      var TextRun = D.TextRun;
      var Table = D.Table;
      var TableRow = D.TableRow;
      var TableCell = D.TableCell;
      var ImageRun = D.ImageRun;
      var WidthType = D.WidthType;
      var AlignmentType = D.AlignmentType;
      var BorderStyle = D.BorderStyle;
      var ShadingType = D.ShadingType;
      var VerticalAlign = D.VerticalAlign;

      var uaDate = formatUaDate(ticketData.visit_date);
      var noBorders = {
        top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
      };
      var thinBorder = {
        top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' }
      };

      function tr(text, opts) {
        opts = opts || {};
        return new TextRun({
          text: text,
          bold: Boolean(opts.bold),
          size: opts.size || 16,
          color: opts.color || '0F172A',
          font: opts.font || 'Arial'
        });
      }

      // Шапка: Емблема + Назва установи + QR-код
      var headerLeftChildren = [
        new Paragraph({
          spacing: { after: 30 },
          children: [
            new ImageRun({
              data: logo.bytes,
              transformation: { width: 70, height: 54 }
            })
          ]
        }),
        new Paragraph({
          spacing: { after: 0 },
          children: [tr('Одеський відділ надання безоплатної правничої допомоги', { bold: true, size: 17, color: '0F172A' })]
        })
      ];

      var headerRightChildren = [];
      if (qrBytes) {
        headerRightChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 20 },
            children: [
              new ImageRun({
                data: qrBytes,
                transformation: { width: 86, height: 86 }
              })
            ]
          })
        );
      }
      headerRightChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 0 },
          children: [tr('Відскануйте QR-код, щоб зберегти адресу, телефон бюро, дату та час прийому', { size: 12, color: '475569' })]
        })
      );

      var headerTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 68, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                borders: noBorders,
                children: headerLeftChildren
              }),
              new TableCell({
                width: { size: 32, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                borders: noBorders,
                children: headerRightChildren
              })
            ]
          })
        ]
      });

      // Зелений банер дати та часу
      var bannerTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'EEF7F1' },
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 6, color: '1F7A3E' },
                  bottom: { style: BorderStyle.SINGLE, size: 6, color: '1F7A3E' },
                  left: { style: BorderStyle.SINGLE, size: 6, color: '1F7A3E' },
                  right: { style: BorderStyle.SINGLE, size: 4, color: 'A7D7B7' }
                },
                margins: { top: 60, bottom: 60, left: 100, right: 80 },
                children: [
                  new Paragraph({
                    spacing: { after: 0 },
                    children: [
                      tr('ДАТА ПРИЙОМУ: ', { bold: true, size: 16, color: '14542A' }),
                      tr(uaDate, { bold: true, size: 18, color: '14542A' })
                    ]
                  })
                ]
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'EEF7F1' },
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 6, color: '1F7A3E' },
                  bottom: { style: BorderStyle.SINGLE, size: 6, color: '1F7A3E' },
                  left: { style: BorderStyle.SINGLE, size: 4, color: 'A7D7B7' },
                  right: { style: BorderStyle.SINGLE, size: 6, color: '1F7A3E' }
                },
                margins: { top: 60, bottom: 60, left: 80, right: 100 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { after: 0 },
                    children: [
                      tr('ЧАС ПРИЙОМУ: ', { bold: true, size: 16, color: '14542A' }),
                      tr(formatVisitTimeRange(ticketData.visit_time, ticketData.duration_min), { bold: true, size: 18, color: '14542A' })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      });

      // Таблиця реквізитів
      function detailRow(label, value, boldVal) {
        return new TableRow({
          children: [
            new TableCell({
              width: { size: 34, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
              borders: thinBorder,
              margins: { top: 45, bottom: 45, left: 90, right: 90 },
              children: [new Paragraph({ spacing: { after: 0 }, children: [tr(label, { bold: true, size: 15, color: '475569' })] })]
            }),
            new TableCell({
              width: { size: 66, type: WidthType.PERCENTAGE },
              borders: thinBorder,
              margins: { top: 45, bottom: 45, left: 90, right: 90 },
              children: [new Paragraph({ spacing: { after: 0 }, children: [tr(value, { bold: Boolean(boldVal), size: 16, color: '0F172A' })] })]
            })
          ]
        });
      }

      var detailRows = [
        detailRow('Підрозділ:', ticketData.bureau_name, true),
        detailRow('Адреса прийому:', ticketData.bureau_address, false),
        detailRow('Телефон бюро:', ticketData.bureau_phone, false),
        detailRow('Клієнт:', ticketData.client_name || '—', true)
      ];
      if (ticketData.specialist_name && String(ticketData.specialist_name).trim()) {
        detailRows.push(detailRow('Фахівець, який проводить прийом:', ticketData.specialist_name, false));
      }

      var detailsTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: detailRows
      });

      // Блок пам'ятки клієнта
      var memoChildren = [
        new Paragraph({
          spacing: { after: 40 },
          children: [tr('ЩО ВЗЯТИ З СОБОЮ НА ПРИЙОМ', { bold: true, size: 16, color: '14542A' })]
        }),
        new Paragraph({
          spacing: { after: 30 },
          children: [tr('• Для усної правової консультації пред\'явлення документів не є обов\'язковим, але рекомендовано взяти наявні матеріали по суті питання.', { size: 14 })]
        }),
        new Paragraph({
          spacing: { after: 20 },
          children: [tr('• Для подання звернення про надання БВПД (звернення до суду, представництво інтересів) обов\'язково мати оригінали:', { size: 14 })]
        }),
        new Paragraph({
          spacing: { after: 15 },
          indent: { left: 220 },
          children: [tr('1) документа, що посвідчує особу (паспорт громадянина України або інший документ);', { size: 14 })]
        }),
        new Paragraph({
          spacing: { after: 15 },
          indent: { left: 220 },
          children: [tr('2) РНОКПП / ІПН (крім осіб із відміткою про відмову за релігійними переконаннями);', { size: 14 })]
        }),
        new Paragraph({
          spacing: { after: ticketData.is_repeat ? 40 : 0 },
          indent: { left: 220 },
          children: [tr('3) усіх наявних документів по суті справи (позови, рішення судів, договори, довідки тощо).', { size: 14 })]
        })
      ];

      var memoTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 100, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                  right: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                  left: { style: BorderStyle.SINGLE, size: 18, color: '1F7A3E' }
                },
                margins: { top: 60, bottom: 60, left: 100, right: 90 },
                children: memoChildren
              })
            ]
          })
        ]
      });

      var docChildren = [
        headerTable,
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 70, after: 70 },
          children: [tr('ТАЛОН ПОПЕРЕДНЬОГО ЗАПИСУ НА ПРИЙОМ № ' + ticketData.ticket_number, { bold: true, size: 18 })]
        }),
        bannerTable,
        new Paragraph({ spacing: { before: 60, after: 0 }, children: [] }),
        detailsTable,
        new Paragraph({ spacing: { before: 60, after: 0 }, children: [] }),
        memoTable
      ];

      if (ticketData.is_repeat) {
        docChildren.push(new Paragraph({ spacing: { before: 50, after: 0 }, children: [] }));
        docChildren.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 100, type: WidthType.PERCENTAGE },
                    shading: { type: ShadingType.CLEAR, fill: 'FEF3C7' },
                    borders: {
                      top: { style: BorderStyle.SINGLE, size: 6, color: 'D97706' },
                      bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D97706' },
                      left: { style: BorderStyle.SINGLE, size: 6, color: 'D97706' },
                      right: { style: BorderStyle.SINGLE, size: 6, color: 'D97706' }
                    },
                    margins: { top: 50, bottom: 50, left: 90, right: 90 },
                    children: [
                      new Paragraph({
                        spacing: { after: 0 },
                        children: [
                          tr('ЗВЕРНІТЬ УВАГУ (ПОВТОРНЕ ЗВЕРНЕННЯ): ', { bold: true, size: 14, color: '92400E' }),
                          tr('Якщо ви раніше вже зверталися до бюро правничої допомоги та подавали документи, під час повторного звернення необхідно надати весь пакет документів заново у повному обсязі.', { size: 14, color: '92400E' })
                        ]
                      })
                    ]
                  })
                ]
              })
            ]
          })
        );
      }

      var shelterText = ticketData.shelter_address ? (' (' + ticketData.shelter_address + ')') : '';
      docChildren.push(
        new Paragraph({
          spacing: { before: 70, after: 20 },
          children: [tr('ВАЖЛИВА ІНФОРМАЦІЯ ДЛЯ ВІДВІДУВАЧІВ:', { bold: true, size: 14, color: '0F172A' })]
        }),
        new Paragraph({
          spacing: { after: 15 },
          children: [tr('• Час візиту: прибути за 5–10 хв до призначеного часу; при запізненні >15 хв — жива черга або перенесення.', { size: 13, color: '475569' })]
        }),
        new Paragraph({
          spacing: { after: 15 },
          children: [tr('• Скасування / перенесення запису за телефоном бюро: ' + ticketData.bureau_phone + '.', { size: 13, color: '475569' })]
        }),
        new Paragraph({
          spacing: { after: 15 },
          children: [tr('• Повітряна тривога: прийом тимчасово припиняється; відвідувачі прямують до укриття' + shelterText + '; відновлення — упродовж 30 хв після відбою.', { size: 13, color: '475569' })]
        }),
        new Paragraph({
          spacing: { after: 0 },
          children: [tr('• Єдиний контакт-центр БПД: 0 800 213 103 (у будні 08:00–18:00, безкоштовно), Telegram, Viber, Facebook, Instagram.', { bold: true, size: 13, color: '1F7A3E' })]
        })
      );

      var doc = new Document({
        sections: [
          {
            properties: {
              page: {
                size: { width: 8391, height: 11906 }, // Точний формат A5 у twips
                margin: { top: 340, right: 380, bottom: 320, left: 380 }
              }
            },
            children: docChildren
          }
        ]
      });

      return Packer.toBlob(doc).then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'Талон_' + ticketData.ticket_number + '.docx';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      });
    });
  }

  function buildMessengerText(ticketData) {
    var uaDate = formatUaDate(ticketData.visit_date);
    var lines = [
      'Одеський відділ надання безоплатної правничої допомоги',
      'ТАЛОН ПОПЕРЕДНЬОГО ЗАПИСУ № ' + ticketData.ticket_number,
      '----------------------------------------',
      'Дата прийому: ' + uaDate,
      'Час прийому: ' + formatVisitTimeRange(ticketData.visit_time, ticketData.duration_min),
      'Підрозділ: ' + ticketData.bureau_name,
      'Адреса прийому: ' + ticketData.bureau_address,
      'Телефон бюро: ' + ticketData.bureau_phone,
      'Клієнт: ' + (ticketData.client_name || '—')
    ];

    if (ticketData.specialist_name && String(ticketData.specialist_name).trim()) {
      lines.push('Фахівець, який проводить прийом: ' + ticketData.specialist_name);
    }

    lines.push('----------------------------------------');
    lines.push('ЩО ВЗЯТИ З СОБОЮ НА ПРИЙОМ:');
    lines.push('• Для усної консультації документи не обов\'язкові, але бажано взяти наявні матеріали.');
    lines.push('• Для подання звернення про надання БВПД (суд, представництво) обов\'язково мати оригінали:');
    lines.push('  1) паспорта або іншого документа, що посвідчує особу;');
    lines.push('  2) РНОКПП / ІПН (крім осіб із відміткою про відмову за релігійними переконаннями);');
    lines.push('  3) усіх наявних документів по суті справи.');

    if (ticketData.is_repeat) {
      lines.push('');
      lines.push('ЗВЕРНІТЬ УВАГУ (ПОВТОРНЕ ЗВЕРНЕННЯ): Якщо ви раніше вже зверталися та подавали документи, під час повторного звернення необхідно надати весь пакет документів заново у повному обсязі.');
    }

    lines.push('');
    lines.push('• Просимо прибути за 5–10 хв; при запізненні >15 хв — жива черга або перенесення.');
    lines.push('• Під час повітряної тривоги прийом припиняється' + (ticketData.shelter_address ? ' (укриття: ' + ticketData.shelter_address + ')' : '') + ' і відновлюється упродовж 30 хв після відбою.');
    lines.push('• Контакт-центр БПД: 0 800 213 103 (будні 08:00–18:00, безкоштовно).');

    return lines.join('\n');
  }

  function copyForMessenger(ticketData) {
    var text = buildMessengerText(ticketData);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(function () {
        return fallbackCopyText(text);
      });
    }
    return fallbackCopyText(text);
  }

  function fallbackCopyText(text) {
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('Не вдалося скопіювати текст'));
      } catch (err) {
        reject(err);
      }
    });
  }

  function printTicket() {
    global.print();
  }

  global.TicketGenerator = {
    buildTicketNumber: buildTicketNumber,
    formatUaDate: formatUaDate,
    formatVisitTimeRange: formatVisitTimeRange,
    generateQrDataUrl: generateQrDataUrl,
    renderTicketMarkup: renderTicketMarkup,
    downloadPDF: downloadPDF,
    downloadDocx: downloadDocx,
    copyForMessenger: copyForMessenger,
    printTicket: printTicket
  };
})(window);
