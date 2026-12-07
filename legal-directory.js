/**
 * Довідник судів, органів і установ Одеси та області (2.4):
 * - Пошук за назвою (включно з історичними назвами до перейменування 2025 р.), ЄДРПОУ, адресою, email
 * - Фільтри за категорією та районом
 * - Копіювання реквізитів у 1 клік (адреса, ЄДРПОУ, email, повна картка)
 * - CRUD для керівництва (ADMIN / В.о.) через D1 table directory_orgs
 */
(function (global) {
  'use strict';

  var dirState = {
    search: '',
    category: 'ALL',
    district: 'ALL'
  };
  var searchTimer = null;

  function copyText(text, label, ctx) {
    var val = String(text || '').trim();
    if (!val) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(val).then(function () {
        ctx.showToast('Скопійовано: ' + label, 'success');
      }).catch(function () {
        ctx.showToast(label + ': ' + val, 'info');
      });
    } else {
      ctx.showToast(label + ': ' + val, 'info');
    }
  }

  function formatFullRequisites(org) {
    return [
      org.name,
      org.address ? ('Адреса: ' + org.address) : '',
      org.edrpou ? ('ЄДРПОУ: ' + org.edrpou) : '',
      org.email ? ('E-mail: ' + org.email) : '',
      org.phone ? ('Телефон: ' + org.phone) : '',
      org.court_fee_info ? ('Реквізити судового збору: ' + org.court_fee_info) : ''
    ].filter(Boolean).join('\n');
  }

  function openOrgModal(org, container, ctx) {
    var esc = ctx.esc;
    var isEdit = Boolean(org && org.id);
    var rec = org || {
      category: 'Суд',
      name: '',
      short_name: '',
      district: 'м. Одеса',
      address: '',
      edrpou: '',
      email: '',
      phone: '',
      court_fee_info: '',
      notes: '',
      is_active: true
    };
    var categories = (global.APP_CONFIG && global.APP_CONFIG.DIRECTORY_CATEGORIES) || ['Суд', 'ДРАЦС / ЦНАП', 'Соціальний захист / ПФУ', 'ДПС / ДМС / ДВС', 'Органи опіки та ОМС', 'Поліція / Прокутура / Інше'];
    var districts = (global.APP_CONFIG && global.APP_CONFIG.DIRECTORY_DISTRICTS) || ['м. Одеса', 'Одеський район', 'Біляївка', 'Доброслав', 'Овідіополь', 'Чорноморськ / Південне', 'Одеська область'];

    var bodyHtml =
      '<form id="dir-org-form" class="flex flex-col gap-gutter-sm">' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
          '<label class="flex flex-col gap-1 font-label text-label-sm">Категорія *' +
            '<select id="m-dir-cat" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-md">' +
              categories.map(function (c) {
                return '<option value="' + esc(c) + '"' + (rec.category === c ? ' selected' : '') + '>' + esc(c) + '</option>';
              }).join('') +
            '</select>' +
          '</label>' +
          '<label class="flex flex-col gap-1 font-label text-label-sm">Район / Юрисдикція' +
            '<select id="m-dir-dist" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-md">' +
              districts.map(function (d) {
                return '<option value="' + esc(d) + '"' + (rec.district === d ? ' selected' : '') + '>' + esc(d) + '</option>';
              }).join('') +
            '</select>' +
          '</label>' +
        '</div>' +
        '<label class="flex flex-col gap-1 font-label text-label-sm">Повна офіційна назва установи / суду *' +
          '<input id="m-dir-name" type="text" required value="' + esc(rec.name) + '" placeholder="Наприклад: Хаджибейський районний суд міста Одеси" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-md">' +
        '</label>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
          '<label class="flex flex-col gap-1 font-label text-label-sm">Коротка назва' +
            '<input id="m-dir-short" type="text" value="' + esc(rec.short_name) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-md">' +
          '</label>' +
          '<label class="flex flex-col gap-1 font-label text-label-sm">Код ЄДРПОУ' +
            '<input id="m-dir-edrpou" type="text" value="' + esc(rec.edrpou) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-md">' +
          '</label>' +
        '</div>' +
        '<label class="flex flex-col gap-1 font-label text-label-sm">Поштова адреса (з індексом)' +
          '<input id="m-dir-addr" type="text" value="' + esc(rec.address) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-md">' +
        '</label>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
          '<label class="flex flex-col gap-1 font-label text-label-sm">Офіційний E-mail' +
            '<input id="m-dir-email" type="email" value="' + esc(rec.email) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-md">' +
          '</label>' +
          '<label class="flex flex-col gap-1 font-label text-label-sm">Телефон' +
            '<input id="m-dir-phone" type="text" value="' + esc(rec.phone) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-mono text-body-md">' +
          '</label>' +
        '</div>' +
        '<label class="flex flex-col gap-1 font-label text-label-sm">Реквізити судового збору / оплати' +
          '<textarea id="m-dir-fee" rows="2" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-sm">' + esc(rec.court_fee_info) + '</textarea>' +
        '</label>' +
        '<label class="flex flex-col gap-1 font-label text-label-sm">Примітки (перейменування, підсудність, графік)' +
          '<textarea id="m-dir-notes" rows="2" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-sm">' + esc(rec.notes) + '</textarea>' +
        '</label>' +
        '<div class="flex flex-wrap justify-between gap-2 pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          (isEdit ? '<button type="button" id="m-dir-del" class="px-gutter-md py-gutter-xs rounded border border-light-critical text-light-critical dark:text-dark-critical font-label text-label-md">Видалити</button>' : '<span></span>') +
          '<div class="flex gap-gutter-sm">' +
            '<button type="button" id="m-dir-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-md">Скасувати</button>' +
            '<button type="submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">Зберегти</button>' +
          '</div>' +
        '</div>' +
      '</form>';

    ctx.openModal(isEdit ? 'Редагувати установу' : 'Додати суд або установу', bodyHtml);

    var cancelBtn = document.getElementById('m-dir-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', ctx.closeModal);

    var delBtn = document.getElementById('m-dir-del');
    if (delBtn && isEdit) {
      delBtn.addEventListener('click', function () {
        ctx.deleteOrg(rec.id).then(function () {
          ctx.closeModal();
          renderView(container, ctx);
        });
      });
    }

    var form = document.getElementById('dir-org-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var nameVal = String(document.getElementById('m-dir-name').value || '').trim();
        if (!nameVal) {
          ctx.showToast('Вкажіть назву установи або суду', 'warning');
          return;
        }
        var payload = {
          id: isEdit ? rec.id : '',
          category: document.getElementById('m-dir-cat').value,
          district: document.getElementById('m-dir-dist').value,
          name: nameVal,
          short_name: String(document.getElementById('m-dir-short').value || '').trim() || nameVal,
          edrpou: String(document.getElementById('m-dir-edrpou').value || '').trim(),
          address: String(document.getElementById('m-dir-addr').value || '').trim(),
          email: String(document.getElementById('m-dir-email').value || '').trim(),
          phone: String(document.getElementById('m-dir-phone').value || '').trim(),
          court_fee_info: String(document.getElementById('m-dir-fee').value || '').trim(),
          notes: String(document.getElementById('m-dir-notes').value || '').trim(),
          is_active: true
        };
        ctx.saveOrg(payload, isEdit).then(function () {
          ctx.closeModal();
          renderView(container, ctx);
        });
      });
    }
  }

  function renderView(container, ctx) {
    var esc = ctx.esc;
    var allOrgs = (ctx.getOrgs() || []).filter(function (o) { return o && o.is_active !== false; });
    var isAdm = Boolean(ctx.isAdmin && ctx.isAdmin());
    var categories = (global.APP_CONFIG && global.APP_CONFIG.DIRECTORY_CATEGORIES) || ['Суд', 'ДРАЦС / ЦНАП', 'Соціальний захист / ПФУ', 'ДПС / ДМС / ДВС', 'Органи опіки та ОМС', 'Поліція / Прокутура / Інше'];
    var districts = (global.APP_CONFIG && global.APP_CONFIG.DIRECTORY_DISTRICTS) || ['м. Одеса', 'Одеський район', 'Біляївка', 'Доброслав', 'Овідіополь', 'Чорноморськ / Південне', 'Одеська область'];

    var q = String(dirState.search || '').trim().toLowerCase();
    var filtered = allOrgs.filter(function (o) {
      if (dirState.category !== 'ALL' && o.category !== dirState.category) return false;
      if (dirState.district !== 'ALL' && o.district !== dirState.district) return false;
      if (!q) return true;
      var hay = [o.name, o.short_name, o.address, o.edrpou, o.email, o.phone, o.notes, o.district].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    var courtsCount = allOrgs.filter(function (o) { return o.category === 'Суд'; }).length;

    var headerHtml =
      '<section class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm">' +
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
          '<div class="flex flex-wrap items-center gap-gutter-sm">' +
            '<span class="px-2.5 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm tabular-nums">Усього: ' + allOrgs.length + '</span>' +
            '<span class="px-2.5 py-0.5 rounded-full bg-light-surface-variant dark:bg-dark-surface-variant font-label text-label-sm tabular-nums">Суди: ' + courtsCount + '</span>' +
            '<span class="px-2.5 py-0.5 rounded-full bg-light-surface-variant dark:bg-dark-surface-variant font-label text-label-sm tabular-nums">Інші органи: ' + (allOrgs.length - courtsCount) + '</span>' +
          '</div>' +
          (isAdm ? '<button type="button" id="btn-dir-add" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">+ Додати установу</button>' : '') +
        '</div>' +
        '<div class="grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-center">' +
          '<div class="md:col-span-8 relative">' +
            '<input id="dir-search-input" type="search" value="' + esc(dirState.search) + '" placeholder="Пошук за назвою (також старою: Малиновський, Суворовський...), ЄДРПОУ, адресою..." class="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-3 py-1.5 font-body text-body-md">' +
          '</div>' +
          '<div class="md:col-span-4">' +
            '<select id="dir-district-select" aria-label="Фільтр за районом" class="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1.5 font-body text-body-md">' +
              '<option value="ALL">Усі райони / області</option>' +
              districts.map(function (d) {
                return '<option value="' + esc(d) + '"' + (dirState.district === d ? ' selected' : '') + '>' + esc(d) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="flex flex-wrap gap-1.5">' +
          '<button type="button" data-dir-cat="ALL" class="px-2.5 py-1 rounded-full font-label text-label-sm ' + (dirState.category === 'ALL' ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary' : 'bg-light-surface-variant dark:bg-dark-surface-variant') + '">Усі (' + allOrgs.length + ')</button>' +
          categories.map(function (cat) {
            var cnt = allOrgs.filter(function (o) { return o.category === cat; }).length;
            return '<button type="button" data-dir-cat="' + esc(cat) + '" class="px-2.5 py-1 rounded-full font-label text-label-sm ' + (dirState.category === cat ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary' : 'bg-light-surface-variant dark:bg-dark-surface-variant') + '">' + esc(cat) + ' (' + cnt + ')</button>';
          }).join('') +
        '</div>' +
      '</section>';

    var gridHtml = filtered.length
      ? '<section class="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">' +
          filtered.map(function (org) {
            return '<article class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col justify-between gap-gutter-sm">' +
              '<div class="flex flex-col gap-1.5">' +
                '<div class="flex flex-wrap items-center justify-between gap-2">' +
                  '<div class="flex flex-wrap items-center gap-1.5">' +
                    '<span class="px-2 py-0.5 rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">' + esc(org.category) + '</span>' +
                    (org.district ? '<span class="px-2 py-0.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant font-label text-label-sm">' + esc(org.district) + '</span>' : '') +
                  '</div>' +
                  (isAdm ? '<button type="button" data-dir-edit="' + esc(org.id) + '" class="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline">Редагувати</button>' : '') +
                '</div>' +
                '<h3 class="font-title text-title-md">' + esc(org.name) + '</h3>' +
                (org.address ? '<p class="font-body text-body-sm"><strong>Адреса:</strong> ' + esc(org.address) + ' <button type="button" data-copy-field="address" data-org-id="' + esc(org.id) + '" class="text-light-primary dark:text-dark-primary font-label text-label-sm hover:underline">[копіювати]</button></p>' : '') +
                '<div class="flex flex-wrap gap-x-4 gap-y-1 font-body text-body-sm">' +
                  (org.edrpou ? '<span><strong>ЄДРПОУ:</strong> <span class="font-mono">' + esc(org.edrpou) + '</span> <button type="button" data-copy-field="edrpou" data-org-id="' + esc(org.id) + '" class="text-light-primary dark:text-dark-primary font-label text-label-sm hover:underline">[коп.]</button></span>' : '') +
                  (org.phone ? '<span><strong>Тел.:</strong> <span class="font-mono">' + esc(org.phone) + '</span></span>' : '') +
                '</div>' +
                (org.email ? '<p class="font-body text-body-sm"><strong>E-mail:</strong> <span class="font-mono">' + esc(org.email) + '</span> <button type="button" data-copy-field="email" data-org-id="' + esc(org.id) + '" class="text-light-primary dark:text-dark-primary font-label text-label-sm hover:underline">[копіювати]</button></p>' : '') +
                (org.court_fee_info ? '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"><strong>Судовий збір:</strong> ' + esc(org.court_fee_info) + '</p>' : '') +
                (org.notes ? '<p class="font-body text-body-sm text-light-primary dark:text-dark-primary">' + esc(org.notes) + '</p>' : '') +
              '</div>' +
              '<div class="pt-gutter-xs border-t border-light-outline dark:border-dark-outline flex justify-end">' +
                '<button type="button" data-copy-field="full" data-org-id="' + esc(org.id) + '" class="px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline hover:border-light-primary font-label text-label-sm">Копіювати всі реквізити</button>' +
              '</div>' +
            '</article>';
          }).join('') +
        '</section>'
      : '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">За вашим запитом установ не знайдено.</div>';

    container.innerHTML = '<div class="flex flex-col gap-gutter-md">' + headerHtml + gridHtml + '</div>';

    var searchEl = document.getElementById('dir-search-input');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        dirState.search = searchEl.value;
        var pos = searchEl.selectionStart;
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          renderView(container, ctx);
          var restored = document.getElementById('dir-search-input');
          if (restored) {
            restored.focus();
            if (typeof pos === 'number') restored.setSelectionRange(pos, pos);
          }
        }, 150);
      });
    }

    var distSel = document.getElementById('dir-district-select');
    if (distSel) {
      distSel.addEventListener('change', function () {
        dirState.district = distSel.value;
        renderView(container, ctx);
      });
    }

    container.querySelectorAll('[data-dir-cat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        dirState.category = btn.getAttribute('data-dir-cat');
        renderView(container, ctx);
      });
    });

    container.querySelectorAll('[data-copy-field]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var orgId = btn.getAttribute('data-org-id');
        var field = btn.getAttribute('data-copy-field');
        var found = allOrgs.find(function (o) { return o.id === orgId; });
        if (!found) return;
        if (field === 'full') copyText(formatFullRequisites(found), 'реквізити «' + (found.short_name || found.name) + '»', ctx);
        else if (field === 'address') copyText(found.address, 'адресу', ctx);
        else if (field === 'edrpou') copyText(found.edrpou, 'ЄДРПОУ', ctx);
        else if (field === 'email') copyText(found.email, 'E-mail', ctx);
      });
    });

    var addBtn = document.getElementById('btn-dir-add');
    if (addBtn && isAdm) {
      addBtn.addEventListener('click', function () {
        openOrgModal(null, container, ctx);
      });
    }

    container.querySelectorAll('[data-dir-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-dir-edit');
        var found = allOrgs.find(function (o) { return o.id === id; });
        if (found && isAdm) openOrgModal(found, container, ctx);
      });
    });
  }

  global.LegalDirectory = {
    renderView: renderView
  };
})(window);
