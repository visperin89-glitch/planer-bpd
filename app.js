/**
 * Головний модуль бізнес-логіки фронтенду SPA
 * Авторизація та RBAC, Табло запису (09:00–18:00), Завдання, Доручення, Табель, Адмінка, Експорт .xlsx/.csv
 */
(function (global) {
  'use strict';

  var CFG = global.APP_CONFIG;
  var TG = global.TicketGenerator;

  var UA_MONTHS = [
    'січня', 'лютого', 'березня', 'квітня', 'травня', 'червня',
    'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'
  ];
  var UA_MONTHS_NOM = [
    'Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень',
    'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'
  ];
  var UA_WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function shiftIsoDate(iso, deltaDays) {
    var parts = String(iso || todayIso()).split('-').map(Number);
    var d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setDate(d.getDate() + deltaDays);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function shiftIsoMonths(iso, deltaMonths) {
    var parts = String(iso || todayIso()).split('-').map(Number);
    var targetFirst = new Date(parts[0], (parts[1] - 1) + deltaMonths, 1);
    var maxDay = new Date(targetFirst.getFullYear(), targetFirst.getMonth() + 1, 0).getDate();
    var clampedDay = Math.min(parts[2] || 1, maxDay);
    return targetFirst.getFullYear() + '-' + String(targetFirst.getMonth() + 1).padStart(2, '0') + '-' + String(clampedDay).padStart(2, '0');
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

  function rangesOverlap(aStart, aEnd, bStart, bEnd) {
    return aStart < bEnd && bStart < aEnd;
  }

  function getCurrentTimeHm() {
    var d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function formatTimeRange(startTime, durationMin) {
    var start = String(startTime || '09:00');
    var dur = Number(durationMin) || 30;
    return start + ' – ' + minutesToTime(timeToMinutes(start) + dur);
  }

  function getWeekMondayIso(iso) {
    var parts = String(iso || todayIso()).split('-').map(Number);
    var d = new Date(parts[0], parts[1] - 1, parts[2]);
    var day = d.getDay();
    var diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function formatUaLongDate(iso) {
    if (!iso) return '—';
    var p = String(iso).split('-').map(Number);
    if (p.length !== 3) return iso;
    return p[2] + ' ' + (UA_MONTHS[p[1] - 1] || '') + ' ' + p[0];
  }

  function formatUaShortDate(iso) {
    if (!iso) return '—';
    var p = String(iso).split('-');
    if (p.length !== 3) return iso;
    return p[2] + '.' + p[1] + '.' + p[0];
  }

  function formatUaDayMonth(iso) {
    if (!iso) return '—';
    var p = String(iso).split('-');
    if (p.length !== 3) return iso;
    return p[2] + '.' + p[1];
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function genId(prefix) {
    return prefix + '-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2, 5).toUpperCase();
  }

  function debounce(fn, waitMs) {
    var timer = null;
    return function () {
      var args = arguments;
      var ctx = this;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        fn.apply(ctx, args);
      }, waitMs || 180);
    };
  }

  function guardFormSubmit(formEl, handler) {
    if (!formEl) return;
    formEl.addEventListener('submit', function (e) {
      if (formEl.dataset.submitting === '1') {
        e.preventDefault();
        return;
      }
      formEl.dataset.submitting = '1';
      var submitBtn = formEl.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      var released = false;
      function release() {
        if (released) return;
        released = true;
        formEl.dataset.submitting = '';
        if (submitBtn) submitBtn.disabled = false;
      }
      try {
        var res = handler(e, release);
        if (res && typeof res.then === 'function') {
          res.then(release, release);
        } else {
          setTimeout(release, 0);
        }
      } catch (err) {
        release();
        throw err;
      }
    });
  }

  function shortName(fullName) {
    if (!fullName) return '—';
    var parts = String(fullName).trim().split(/\s+/);
    if (parts.length < 2) return fullName;
    var res = parts[0] + ' ' + parts[1].charAt(0) + '.';
    if (parts[2]) res += ' ' + parts[2].charAt(0) + '.';
    return res;
  }

  // ==================== ВЕРСІОНУВАННЯ, АВТООНОВЛЕННЯ ТА HASH-МАРШРУТИЗАЦІЯ ====================
  var CURRENT_APP_VERSION = (function () {
    var m = document.querySelector('meta[name="app-version"]');
    return m ? String(m.getAttribute('content') || '').trim() : '';
  })();
  var VALID_VIEWS = [
    'home', 'dashboard', 'appointments', 'clients', 'tasks', 'directives',
    'ticket', 'analytics', 'kias', 'admin', 'calculators', 'directory',
    'portal', 'analytics2026', 'bvpd', 'nakaz10'
  ];
  var ROUTE_STORAGE_KEY = 'bpd_last_route_v1';
  var UPDATE_RELOAD_GUARD_KEY = 'bpd_reloaded_to_version_v1';

  var appUpdateState = {
    available: false,
    remoteVersion: '',
    dismissed: false,
    checking: false,
    lastCheckAt: 0,
    lastActivityAt: Date.now(),
    hiddenSince: 0
  };

  function parseHashRoute(rawHash) {
    var cleaned = String(rawHash || '').trim().replace(/^#/, '').replace(/^\/+/, '').replace(/\/+$/, '');
    if (!cleaned) return null;
    var parts = cleaned.split('/');
    var view = parts[0];
    if (VALID_VIEWS.indexOf(view) === -1) return null;
    var sub = '';
    if (view === 'clients' && parts[1] === 'cases') sub = 'cases';
    return { view: view, sub: sub };
  }

  function resolveInitialRoute() {
    var fromHash = parseHashRoute(global.location ? global.location.hash : '');
    if (fromHash) return fromHash;
    try {
      var saved = sessionStorage.getItem(ROUTE_STORAGE_KEY) || '';
      var fromSession = parseHashRoute(saved);
      if (fromSession) return fromSession;
    } catch (e) {}
    return { view: 'home', sub: '' };
  }

  function formatRouteHash(viewName, subTab) {
    if (viewName === 'clients' && subTab === 'cases') return '#clients/cases';
    return '#' + (VALID_VIEWS.indexOf(viewName) !== -1 ? viewName : 'home');
  }

  function syncUrlHash(viewName, subTab, useReplace) {
    var targetHash = formatRouteHash(viewName, subTab);
    try { sessionStorage.setItem(ROUTE_STORAGE_KEY, targetHash); } catch (e) {}
    if (!global.location || global.location.hash === targetHash) return;
    try {
      if (global.history && typeof global.history.replaceState === 'function' && typeof global.history.pushState === 'function') {
        if (useReplace) global.history.replaceState(null, '', targetHash);
        else global.history.pushState(null, '', targetHash);
        return;
      }
    } catch (e) {}
    try { global.location.hash = targetHash; } catch (e2) {}
  }

  function isSafeToAutoReload() {
    if (state && (state.activeView === 'bvpd' || state.activeView === 'nakaz10')) return false;
    var modalRoot = document.getElementById('modal-root');
    if (modalRoot && !modalRoot.classList.contains('hidden')) return false;
    var authModalRoot = document.getElementById('auth-order-modal-root');
    if (authModalRoot && !authModalRoot.classList.contains('hidden')) return false;
    var drawerRoot = document.getElementById('clients-drawer-root');
    if (drawerRoot && !drawerRoot.classList.contains('hidden')) return false;
    var activeEl = document.activeElement;
    var mainEl = document.getElementById('main-view-container');
    if (activeEl && mainEl && mainEl.contains(activeEl)) {
      var tag = String(activeEl.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl.isContentEditable) {
        return false;
      }
    }
    if ((Date.now() - appUpdateState.lastActivityAt) < 30000) return false;
    return true;
  }

  function showUpdateBanner(remoteVersion) {
    if (appUpdateState.dismissed && appUpdateState.remoteVersion === remoteVersion) return;
    var banner = document.getElementById('app-update-banner');
    var textEl = document.getElementById('app-update-text');
    if (!banner) return;
    if (textEl) {
      textEl.textContent = 'Доступне оновлення Планера БПД (' + remoteVersion + '). Збережіть поточну форму та оновіть сторінку.';
    }
    banner.classList.remove('hidden');
  }

  function triggerSafeAppReload(remoteVersion, targetView, targetSub) {
    var viewToSave = targetView || (state && state.activeView) || 'home';
    var subToSave = typeof targetSub === 'string'
      ? targetSub
      : (viewToSave === 'clients' && state && state.filters ? state.filters.clientsSubTab : '');
    syncUrlHash(viewToSave, subToSave, true);
    try {
      if (remoteVersion) sessionStorage.setItem(UPDATE_RELOAD_GUARD_KEY, remoteVersion);
    } catch (e) {}
    global.location.reload();
  }

  function checkForAppUpdate(opts) {
    var options = opts || {};
    if (!CURRENT_APP_VERSION || appUpdateState.checking) return Promise.resolve(false);
    var now = Date.now();
    if (!options.force && (now - appUpdateState.lastCheckAt) < 25000) return Promise.resolve(false);
    appUpdateState.checking = true;
    appUpdateState.lastCheckAt = now;
    return fetch('./version.json?t=' + now, { cache: 'no-store' })
      .then(function (resp) {
        if (!resp || !resp.ok) return null;
        return resp.json();
      })
      .then(function (data) {
        var ver = data && data.version ? String(data.version).trim() : '';
        if (!ver || ver === CURRENT_APP_VERSION) return false;
        if (appUpdateState.remoteVersion !== ver) {
          appUpdateState.dismissed = false;
        }
        appUpdateState.available = true;
        appUpdateState.remoteVersion = ver;
        var alreadyReloaded = '';
        try { alreadyReloaded = sessionStorage.getItem(UPDATE_RELOAD_GUARD_KEY) || ''; } catch (e) {}
        if (alreadyReloaded !== ver && isSafeToAutoReload() && (options.fromVisibilityAfterAway || (Date.now() - appUpdateState.lastActivityAt) >= 60000)) {
          triggerSafeAppReload(ver, state.activeView, state.activeView === 'clients' ? state.filters.clientsSubTab : '');
          return true;
        }
        showUpdateBanner(ver);
        return true;
      })
      .catch(function () { return false; })
      .finally(function () {
        appUpdateState.checking = false;
      });
  }

  // ==================== СТАН ДОДАТКУ ====================
  var state = {
    db: null,
    currentUser: null,
    accessAuth: null,
    ssoLoggedOut: false,
    requiresPinLogin: false,
    storageMode: 'local',
    clientsMode: 'local', // 'local' | 'server'
    lastFingerprint: '',
    lastDataVersion: '',
    activeView: 'home',
    syncMode: 'local', // 'cloud' | 'local' | 'syncing'
    lastSyncedAt: null,
    clientsMeta: {
      totalClients: 0,
      totalCases: 0,
      activeCasesTotal: 0,
      recentWeekActiveCases: 0,
      activeCasesByBureau: {},
      categoryCounts: {},
      emptyCategoryCount: 0,
      caseLawCategoryCounts: {},
      emptyCaseLawCategoryCount: 0,
      caseIntakeChannelCounts: {},
      emptyCaseIntakeChannelCount: 0,
      availableYears: [],
      recentCases: [],
      alertCases: []
    },
    clientsViewData: {
      loading: false,
      loadingMore: false,
      error: '',
      requestSeq: 0,
      loadedKey: '',
      clientsItems: [],
      clientsTotal: 0,
      clientsHasMore: false,
      casesItems: [],
      casesTotal: 0,
      casesHasMore: false,
      drawerLoading: false,
      drawerSeq: 0,
      drawerClient: null,
      drawerClientCases: [],
      drawerCase: null,
      drawerCaseOwner: null
    },
    filters: {
      homeScheduleScope: 'lawyer', // 'lawyer' | 'bureau'
      homeTaskTab: 'all', // 'all' | 'task' | 'order'
      homePeriod: 'today', // 'today' | 'week' | 'month'
      homeAlertFilter: 'all', // 'all' | 'order' | 'overdue' | 'missing-order'
      apptBureau: 'ALL',
      apptStaff: 'ALL',
      apptDate: todayIso(),
      apptScale: 'day', // 'day' | 'week' | 'month'
      apptSearch: '',
      clientSearch: '',
      clientBureau: 'ALL',
      clientCategory: 'ALL',
      clientOnlyMine: false,
      clientsSubTab: 'clients', // 'clients' | 'cases'
      selectedClientId: '',
      selectedCaseId: '',
      clientsLimit: 50,
      casesLimit: 50,
      caseStatusFilter: 'ALL',
      caseAssignedFilter: 'ALL',
      caseYearFilter: 'ALL',
      caseLawCategoryFilter: 'ALL',
      caseIntakeChannelFilter: 'ALL',
      taskBureau: 'ALL',
      taskAssignee: 'ALL',
      taskPriority: 'ALL',
      taskStatus: 'ALL',
      taskSearch: '',
      taskViewMode: 'table', // 'table' | 'kanban'
      tasksLimit: 50,
      tasksKanbanLimit: 30,
      dirTab: 'all', // 'all' | 'director' | 'head' | 'interim' | 'overdue'
      dirSearch: '',
      dirsLimit: 50,
      availWeekStart: getWeekMondayIso(todayIso()),
      availShowWeekend: false,
      availScale: 'week', // 'week' | 'month' | 'quarter' | 'custom'
      availAnchorDate: todayIso(),
      availCustomFrom: '',
      availCustomTo: '',
      analyticsPreset: 'month', // 'today' | 'week' | 'month' | 'quarter' | 'custom'
      analyticsFrom: '',
      analyticsTo: '',
      auditEntity: 'ALL',
      auditSearch: ''
    },
    ticketDraft: {
      appointment_id: '',
      bureau_id: 'B4',
      staff_id: '',
      visit_date: todayIso(),
      visit_time: '14:00',
      duration_min: 30,
      client_name: '',
      client_phone: '',
      shelter_address: '',
      is_repeat: false
    }
  };

  // ==================== API ТА ЛОКАЛЬНИЙ КЕШ (INDEXEDDB + OFFLINE OUTBOX) ====================
  var IDB_NAME = 'bpd_cache_idb_v1';
  var IDB_STORE = 'kv';
  var OUTBOX_KEY = 'bpd_outbox_v1';
  var _idbOpenPromise = null;
  var _cacheWarnShown = false;
  var _flushingOutbox = false;

  function openCacheDb() {
    if (_idbOpenPromise) return _idbOpenPromise;
    if (!global.indexedDB) {
      return Promise.reject(new Error('IndexedDB недоступна'));
    }
    _idbOpenPromise = new Promise(function (resolve, reject) {
      try {
        var req = global.indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () {
          _idbOpenPromise = null;
          reject(req.error || new Error('IndexedDB open error'));
        };
      } catch (e) {
        _idbOpenPromise = null;
        reject(e);
      }
    });
    return _idbOpenPromise;
  }

  function idbGet(key) {
    return openCacheDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function () { return null; });
  }

  function idbPut(key, val) {
    return openCacheDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        var req = tx.objectStore(IDB_STORE).put(val, key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || req.error); };
      });
    });
  }

  function idbDelete(key) {
    return openCacheDb().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      });
    }).catch(function () { return false; });
  }

  function getApiUrl() {
    try {
      var override = localStorage.getItem(CFG.STORAGE_KEYS.apiUrl);
      if (override !== null && override.trim() !== '') return override.trim();
    } catch (e) {}
    return (CFG.API_URL || '').trim();
  }

  function getApiBase() {
    return getApiUrl().replace(/\/+$/, '');
  }

  function isServerClientsMode() {
    return Boolean(getApiBase() && (state.storageMode === 'd1' || state.clientsMode === 'server'));
  }

  function apiGetJson(subPath, paramsObj) {
    var base = getApiBase();
    if (!base) return Promise.reject(new Error('API не налаштовано'));
    var qsParts = [];
    if (paramsObj && typeof paramsObj === 'object') {
      Object.keys(paramsObj).forEach(function (k) {
        var v = paramsObj[k];
        if (v === undefined || v === null || v === '') return;
        qsParts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
      });
    }
    var reqUrl = base + subPath + (qsParts.length ? ((subPath.indexOf('?') === -1 ? '?' : '&') + qsParts.join('&')) : '');
    return fetch(reqUrl, { method: 'GET', credentials: 'same-origin', redirect: 'follow' })
      .then(function (resp) {
        var contentType = (resp.headers && resp.headers.get('content-type')) || '';
        if ((resp.redirected && resp.url && resp.url.indexOf('cloudflareaccess.com') !== -1) || contentType.indexOf('text/html') !== -1) {
          throw new Error('Потрібно оновити сесію входу Cloudflare Access (оновіть сторінку)');
        }
        if (resp.status === 401) {
          state.requiresPinLogin = true;
          if (state.currentUser) {
            state.currentUser = null;
            showAuthScreen();
          }
          throw new Error('Потрібна авторизація');
        }
        return resp.json().catch(function () { return null; }).then(function (data) {
          if (!resp.ok || !data || !data.ok) {
            throw new Error((data && data.error) || ('HTTP ' + resp.status));
          }
          return data;
        });
      });
  }

  function apiPostJson(subPath, bodyObj) {
    var base = getApiBase();
    if (!base) return Promise.reject(new Error('API не налаштовано'));
    return fetch(base + subPath, {
      method: 'POST',
      credentials: 'same-origin',
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyObj || {})
    }).then(function (resp) {
      var contentType = (resp.headers && resp.headers.get('content-type')) || '';
      if ((resp.redirected && resp.url && resp.url.indexOf('cloudflareaccess.com') !== -1) || contentType.indexOf('text/html') !== -1) {
        throw new Error('Потрібно оновити сесію входу Cloudflare Access (оновіть сторінку)');
      }
      if (resp.status === 401) {
        state.requiresPinLogin = true;
        if (state.currentUser) {
          state.currentUser = null;
          showAuthScreen();
        }
        throw new Error('Потрібна авторизація');
      }
      return resp.json().catch(function () { return null; }).then(function (data) {
        if (!resp.ok || !data || !data.ok) {
          throw new Error((data && data.error) || ('HTTP ' + resp.status));
        }
        return data;
      });
    });
  }

  function updateClientsTabCountBadges() {
    var meta = state.clientsMeta || {};
    var clCountEl = document.getElementById('tab-clients-count');
    var csCountEl = document.getElementById('tab-cases-count');
    if (clCountEl && typeof meta.totalClients === 'number') {
      clCountEl.textContent = String(meta.totalClients);
    }
    if (csCountEl && typeof meta.totalCases === 'number') {
      csCountEl.textContent = String(meta.totalCases);
    }
  }

  function applyServerClientsMeta(rawMeta) {
    if (!rawMeta || typeof rawMeta !== 'object') return;
    state.clientsMeta = {
      totalClients: Number(rawMeta.totalClients) || 0,
      totalCases: Number(rawMeta.totalCases) || 0,
      activeCasesTotal: Number(rawMeta.activeCasesTotal) || 0,
      recentWeekActiveCases: Number(rawMeta.recentWeekActiveCases) || 0,
      activeCasesByBureau: (rawMeta.activeCasesByBureau && typeof rawMeta.activeCasesByBureau === 'object') ? rawMeta.activeCasesByBureau : {},
      categoryCounts: (rawMeta.categoryCounts && typeof rawMeta.categoryCounts === 'object') ? rawMeta.categoryCounts : {},
      emptyCategoryCount: Number(rawMeta.emptyCategoryCount) || 0,
      caseLawCategoryCounts: (rawMeta.caseLawCategoryCounts && typeof rawMeta.caseLawCategoryCounts === 'object') ? rawMeta.caseLawCategoryCounts : {},
      emptyCaseLawCategoryCount: Number(rawMeta.emptyCaseLawCategoryCount) || 0,
      caseIntakeChannelCounts: (rawMeta.caseIntakeChannelCounts && typeof rawMeta.caseIntakeChannelCounts === 'object') ? rawMeta.caseIntakeChannelCounts : {},
      emptyCaseIntakeChannelCount: Number(rawMeta.emptyCaseIntakeChannelCount) || 0,
      availableYears: Array.isArray(rawMeta.availableYears) ? rawMeta.availableYears.map(String) : [],
      recentCases: (Array.isArray(rawMeta.recentCases) ? rawMeta.recentCases : []).map(normalizeClientCaseRecord),
      alertCases: (Array.isArray(rawMeta.alertCases) ? rawMeta.alertCases : []).map(normalizeClientCaseRecord)
    };
    updateNavBadges();
    updateClientsTabCountBadges();
  }

  function fetchClientsMeta() {
    if (!isServerClientsMode()) return Promise.resolve(null);
    return apiGetJson('/clients/meta', {}).then(function (res) {
      if (res && res.meta) applyServerClientsMeta(res.meta);
      return state.clientsMeta;
    }).catch(function () { return null; });
  }

  function fetchClientDuplicatesFromServer(criteria, excludeId, includeCases) {
    if (!isServerClientsMode()) {
      var localMatches = findDuplicateClients(criteria, excludeId).map(function (m) {
        var out = { client: m.client, reasons: m.reasons };
        if (includeCases && m.client && m.client.id) {
          out.cases = getClientCasesList(m.client.id);
        }
        return out;
      });
      return Promise.resolve(localMatches);
    }
    var params = {
      mode: 'duplicates',
      full_name: String((criteria && (criteria.full_name || criteria.clientName)) || '').trim(),
      phone: String((criteria && (criteria.phone || criteria.clientPhone)) || '').trim(),
      rnokpp: String((criteria && (criteria.rnokpp || criteria.clientRnokpp)) || '').replace(/\D/g, ''),
      excludeId: excludeId || '',
      includeCases: includeCases ? '1' : '0'
    };
    return apiGetJson('/clients/search', params).then(function (res) {
      return (Array.isArray(res && res.matches) ? res.matches : []).map(function (m) {
        return {
          client: normalizeClientRecord(m.client || {}),
          reasons: Array.isArray(m.reasons) ? m.reasons : [],
          cases: Array.isArray(m.cases) ? m.cases.map(normalizeClientCaseRecord) : []
        };
      });
    });
  }

  function fetchQuickClientsSearch(q, opts) {
    var options = opts || {};
    var limit = options.limit || 8;
    var includeCases = Boolean(options.includeCases);
    if (!isServerClientsMode()) {
      var term = String(q || '').trim().toLowerCase();
      var clList = ((state.db && state.db.Clients) || []).filter(function (c) {
        if (!term) return true;
        return (String(c.full_name || '') + ' ' + String(c.phone || '') + ' ' + normalizePhoneDigits(c.phone) + ' ' + String(c.rnokpp || '')).toLowerCase().indexOf(term) !== -1;
      }).slice(0, limit);
      var ccList = [];
      if (includeCases && term) {
        ccList = ((state.db && state.db.ClientCases) || []).filter(function (cc) {
          return (String(cc.kias_number || '') + ' ' + String(cc.auth_order_num || '') + ' ' + String(cc.case_title || '')).toLowerCase().indexOf(term) !== -1;
        }).slice(0, limit);
      }
      return Promise.resolve({ clients: clList, cases: ccList });
    }
    return apiGetJson('/clients/search', {
      mode: 'quick',
      q: String(q || '').trim(),
      limit: String(limit),
      includeCases: includeCases ? '1' : '0'
    }).then(function (res) {
      return {
        clients: (Array.isArray(res && res.clients) ? res.clients : []).map(normalizeClientRecord),
        cases: (Array.isArray(res && res.cases) ? res.cases : []).map(normalizeClientCaseRecord)
      };
    });
  }

  function saveDbToCache() {
    if (!state.db) return;
    var dbToCache = isServerClientsMode()
      ? Object.assign({}, state.db, { Clients: [], ClientCases: [] })
      : state.db;
    var lsOk = false;
    try {
      var serialized = JSON.stringify(dbToCache);
      if (serialized.length < 3600000) {
        localStorage.setItem(CFG.STORAGE_KEYS.db, serialized);
        lsOk = true;
      } else {
        localStorage.removeItem(CFG.STORAGE_KEYS.db);
      }
    } catch (e) {
      lsOk = false;
    }
    idbPut(CFG.STORAGE_KEYS.db, dbToCache).catch(function () {
      if (!lsOk && !_cacheWarnShown) {
        _cacheWarnShown = true;
        if (typeof showToast === 'function') {
          showToast('Увага: локальний кеш браузера недоступний або переповнений', 'warning');
        }
      }
    });
  }

  function loadDbFromCacheOrSeed() {
    try {
      var raw = localStorage.getItem(CFG.STORAGE_KEYS.db);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.Bureaus) && Array.isArray(parsed.Staff)) {
          return parsed;
        }
      }
    } catch (e) {}
    return global.createInitialSeedData();
  }

  function loadOutbox() {
    try {
      var raw = localStorage.getItem(OUTBOX_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveOutbox(list) {
    try {
      if (!list || !list.length) {
        localStorage.removeItem(OUTBOX_KEY);
      } else {
        localStorage.setItem(OUTBOX_KEY, JSON.stringify(list));
      }
    } catch (e) {}
  }

  function enqueueOfflineMutation(action, sheet, payload) {
    var queue = loadOutbox();
    var recId = (payload && payload.id) || (payload && payload.record && payload.record.id) || '';
    if (sheet && recId) {
      var filtered = [];
      for (var i = 0; i < queue.length; i++) {
        var item = queue[i];
        var itemRecId = (item.payload && item.payload.id) || (item.payload && item.payload.record && item.payload.record.id) || '';
        if (item.sheet === sheet && itemRecId === recId) {
          if (action === 'update' && item.action === 'create') {
            item.payload = payload;
            item.ts = Date.now();
            saveOutbox(queue);
            return;
          }
          if (action === 'update' && item.action === 'update') {
            continue;
          }
          if (action === 'delete' && (item.action === 'create' || item.action === 'update')) {
            if (item.action === 'create') {
              queue.splice(i, 1);
              saveOutbox(queue);
              return;
            }
            continue;
          }
        }
        filtered.push(item);
      }
      queue = filtered;
    }
    queue.push({
      id: genId('OBX'),
      action: action,
      sheet: sheet || '',
      payload: payload || {},
      ts: Date.now()
    });
    saveOutbox(queue);
  }

  function flushOfflineOutbox() {
    var apiUrl = getApiUrl();
    if (!apiUrl || _flushingOutbox) return Promise.resolve();
    var queue = loadOutbox();
    if (!queue.length) return Promise.resolve();
    _flushingOutbox = true;

    function step() {
      var cur = loadOutbox();
      if (!cur.length) {
        _flushingOutbox = false;
        return Promise.resolve();
      }
      var item = cur[0];
      return postApiAction(Object.assign({ action: item.action, sheet: item.sheet }, item.payload || {}))
        .then(function (res) {
          if (res && res.ok) {
            cur.shift();
            saveOutbox(cur);
            return step();
          }
          if (res && !res.offline && (!res.httpStatus || res.httpStatus < 500)) {
            cur.shift();
            saveOutbox(cur);
            if (res.error) showToast('Відкладену зміну відхилено сервером: ' + res.error, 'warning');
            return step();
          }
          _flushingOutbox = false;
        })
        .catch(function () {
          _flushingOutbox = false;
        });
    }

    return step();
  }

  function applyPendingOutboxToDb(db) {
    if (!db) return db;
    var queue = loadOutbox();
    if (!queue.length) return db;
    queue.forEach(function (item) {
      var list = item.sheet && Array.isArray(db[item.sheet]) ? db[item.sheet] : null;
      if (!list) return;
      var rec = item.payload && item.payload.record;
      var targetId = (item.payload && item.payload.id) || (rec && rec.id) || '';
      if ((item.action === 'create' || item.action === 'update') && rec && rec.id) {
        var idx = list.findIndex(function (x) { return x.id === rec.id; });
        if (idx !== -1) list[idx] = rec;
        else list.unshift(rec);
      } else if (item.action === 'delete' && targetId) {
        db[item.sheet] = list.filter(function (x) { return x.id !== targetId; });
        if (item.sheet === 'Clients' && Array.isArray(db.ClientCases)) {
          db.ClientCases = db.ClientCases.filter(function (cc) { return cc.client_id !== targetId; });
        }
      }
    });
    return db;
  }

  function parseSheetBool(val, defaultVal) {
    if (val === undefined || val === null || val === '') return defaultVal;
    if (typeof val === 'boolean') return val;
    var s = String(val).trim().toUpperCase();
    if (s === 'TRUE' || s === '1' || s === 'ТАК') return true;
    if (s === 'FALSE' || s === '0' || s === 'НІ') return false;
    return defaultVal;
  }

  function extractCaseYearClient(cc) {
    if (cc && cc.case_year) return String(cc.case_year);
    var created = String((cc && cc.created_at) || '').trim();
    var mC = created.match(/^(\d{4})/);
    if (mC) return mC[1];
    var gDate = String((cc && cc.grant_order_date) || '').trim();
    var mG = gDate.match(/(\d{4})$/) || gDate.match(/^(\d{4})-/);
    if (mG) return mG[1];
    var aDate = String((cc && cc.auth_order_date) || '').trim();
    var mA = aDate.match(/(\d{4})$/) || aDate.match(/^(\d{4})-/);
    if (mA) return mA[1];
    var updated = String((cc && cc.updated_at) || '').trim();
    var mU = updated.match(/^(\d{4})/);
    if (mU) return mU[1];
    return todayIso().slice(0, 4);
  }

  function normalizeClientRecord(c) {
    var rec = c || {};
    var cleanRn = String(rec.rnokpp || '').trim();
    var rawRnStatus = String(rec.rnokpp_status || '').trim();
    var cleanRnStatus = cleanRn ? '' : ((rawRnStatus === 'child' || rawRnStatus === 'refused' || rawRnStatus === 'not_specified') ? rawRnStatus : '');
    var out = {
      id: String(rec.id || ''),
      full_name: String(rec.full_name || ''),
      phone: formatUaPhone(rec.phone),
      email: String(rec.email || ''),
      address: String(rec.address || ''),
      passport_info: String(rec.passport_info || ''),
      rnokpp: cleanRn,
      rnokpp_status: cleanRnStatus,
      birth_date: String(rec.birth_date || ''),
      category: normalizeClientCategory(rec.category),
      bureau_id: String(rec.bureau_id || ''),
      staff_id: String(rec.staff_id || ''),
      notes: String(rec.notes || ''),
      created_by: String(rec.created_by || ''),
      created_at: String(rec.created_at || ''),
      updated_at: String(rec.updated_at || '')
    };
    if (rec.cases_count !== undefined) out.cases_count = Number(rec.cases_count) || 0;
    if (rec.represented_count !== undefined) out.represented_count = Number(rec.represented_count) || 0;
    return out;
  }

  function normalizeCaseAssignedType(val) {
    if (val === 'Адвокат') return 'Адвокат';
    if (val === 'Повернення') return 'Повернення';
    if (val === 'Відмова') return 'Відмова';
    return 'Працівник';
  }

  function normalizeCaseRepresentativeType(val) {
    var s = String(val || '').trim();
    if (s === 'Законний представник') return 'Законний представник';
    if (s === 'За довіреністю') return 'За довіреністю';
    return '';
  }

  function normalizeCaseIntakeChannel(val) {
    var s = String(val || '').trim();
    if (s === 'Прийнято у бюро' || s === 'bureau') return 'Прийнято у бюро';
    if (s === 'КЕП' || s === 'kep') return 'КЕП';
    if (s === 'Пошта' || s === 'post') return 'Пошта';
    return '';
  }

  function getIntakeChannelBadgeClass(val) {
    var ch = normalizeCaseIntakeChannel(val);
    if (ch === 'КЕП') return 'bg-light-primary-tint dark:bg-dark-primary-tint border-light-primary/35 dark:border-dark-primary/35 text-light-on-primary-tint dark:text-dark-on-primary-tint';
    if (ch === 'Пошта') return 'bg-light-warning-container dark:bg-dark-warning-container border-light-warning/40 dark:border-dark-warning/40 text-light-on-warning-container dark:text-dark-on-warning-container';
    if (ch === 'Прийнято у бюро') return 'bg-light-surface-variant dark:bg-dark-surface-variant border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface';
    return '';
  }

  function normalizeClientCaseRecord(cc) {
    var rec = cc || {};
    var parsedExtra = parseCaseExtraOrders(rec);
    var assignedType = normalizeCaseAssignedType(rec.assigned_type);
    var isNoExec = assignedType === 'Повернення' || assignedType === 'Відмова';
    var rawAuthBur = isNoExec ? '' : String(rec.auth_bureau_id || '');
    var rawAuthStf = isNoExec ? '' : String(rec.auth_staff_id || '');
    var rawAuthLawyer = isNoExec ? '' : String(rec.auth_lawyer_name || '');
    if (!isNoExec && assignedType !== 'Адвокат' && !rawAuthBur && !rawAuthStf && (rec.bureau_id || rec.staff_id)) {
      rawAuthBur = String(rec.bureau_id || '');
      rawAuthStf = String(rec.staff_id || '');
    }
    if (assignedType === 'Адвокат' && !rawAuthLawyer && rec.lawyer_name) {
      rawAuthLawyer = String(rec.lawyer_name || '');
    }
    var out = {
      id: String(rec.id || ''),
      client_id: String(rec.client_id || ''),
      kias_number: String(rec.kias_number || ''),
      service_type: String(rec.service_type || ''),
      law_category: String(rec.law_category || ''),
      law_subcategory: String(rec.law_subcategory || ''),
      case_title: String(rec.case_title || ''),
      assigned_type: assignedType,
      bureau_id: String(rec.bureau_id || ''),
      staff_id: String(rec.staff_id || ''),
      lawyer_name: String(rec.lawyer_name || ''),
      status: String(rec.status || 'Активна'),
      grant_order_num: String(rec.grant_order_num || ''),
      grant_order_date: String(rec.grant_order_date || ''),
      auth_order_num: String(rec.auth_order_num || ''),
      auth_order_date: String(rec.auth_order_date || ''),
      auth_bureau_id: rawAuthBur,
      auth_staff_id: rawAuthStf,
      auth_lawyer_name: rawAuthLawyer,
      replace_order_num: String(rec.replace_order_num || ''),
      replace_order_date: String(rec.replace_order_date || ''),
      terminate_order_num: String(rec.terminate_order_num || ''),
      terminate_order_date: String(rec.terminate_order_date || ''),
      extra_orders_json: String(rec.extra_orders_json || ''),
      extra_orders: parsedExtra,
      dossier_checklist_json: String(rec.dossier_checklist_json || '{}'),
      notes: String(rec.notes || ''),
      created_by: String(rec.created_by || ''),
      created_at: String(rec.created_at || ''),
      updated_at: String(rec.updated_at || ''),
      case_year: extractCaseYearClient(rec),
      representative_client_id: String(rec.representative_client_id || ''),
      representative_type: normalizeCaseRepresentativeType(rec.representative_type),
      representative_name: String(rec.representative_name || ''),
      representative_phone: formatUaPhone(rec.representative_phone || ''),
      representative_basis: String(rec.representative_basis || ''),
      intake_channel: normalizeCaseIntakeChannel(rec.intake_channel)
    };
    if (rec.client_full_name !== undefined) out.client_full_name = String(rec.client_full_name || '');
    if (rec.client_phone !== undefined) out.client_phone = formatUaPhone(rec.client_phone || '');
    if (rec.client_address !== undefined) out.client_address = String(rec.client_address || '');
    if (rec.client_email !== undefined) out.client_email = String(rec.client_email || '');
    if (rec.client_bureau_id !== undefined) out.client_bureau_id = String(rec.client_bureau_id || '');
    return out;
  }

  function normalizeDbStructure(data) {
    var seed = global.createInitialSeedData();
    var bureauDefaults = {};
    (global.INITIAL_BUREAUS || []).forEach(function (b) { bureauDefaults[b.id] = b; });
    var staffDefaults = {};
    (global.INITIAL_STAFF || []).forEach(function (s) { staffDefaults[s.id] = s; });

    var rawBureaus = (Array.isArray(data.Bureaus) && data.Bureaus.length) ? data.Bureaus : seed.Bureaus;
    var bureaus = rawBureaus.map(function (b) {
      var def = bureauDefaults[b.id] || {};
      return Object.assign({}, b, {
        short_name: b.short_name || def.short_name || b.name,
        mail_address: b.mail_address || def.mail_address || '',
        is_active: parseSheetBool(b.is_active, true),
        inactive_from_date: b.inactive_from_date || '',
        inactive_to_date: b.inactive_to_date || '',
        inactive_time_from: b.inactive_time_from || '',
        inactive_time_to: b.inactive_time_to || '',
        inactive_reason: b.inactive_reason || ''
      });
    });

    var rawStaff = (Array.isArray(data.Staff) && data.Staff.length) ? data.Staff : seed.Staff;
    var staff = rawStaff.map(function (s) {
      var def = staffDefaults[s.id] || {};
      return Object.assign({}, s, {
        short_position: s.short_position || def.short_position || s.position,
        is_active: parseSheetBool(s.is_active, true),
        acting_head_mode: String(s.acting_head_mode || ''),
        acting_head_from: String(s.acting_head_from || ''),
        acting_head_to: String(s.acting_head_to || '')
      });
    });

    var appointments = (Array.isArray(data.Appointments) ? data.Appointments : []).map(function (a) {
      return Object.assign({}, a, {
        duration_min: Number(a.duration_min) || 30,
        is_repeat: parseSheetBool(a.is_repeat, false)
      });
    });

    var availability = (Array.isArray(data.Availability) ? data.Availability : []).map(function (av) {
      return Object.assign({}, av, {
        time_from: av.time_from || '',
        time_to: av.time_to || ''
      });
    });

    var tasksList = (Array.isArray(data.Tasks) ? data.Tasks : []).map(function (t) {
      return Object.assign({}, t, { deadline_time: t.deadline_time ? String(t.deadline_time) : '' });
    });
    var directivesList = (Array.isArray(data.Directives) ? data.Directives : []).map(function (d) {
      return Object.assign({}, d, { deadline_time: d.deadline_time ? String(d.deadline_time) : '' });
    });

    appointments = appointments.map(function (a) {
      return Object.assign({}, a, {
        client_phone: formatUaPhone(a.client_phone),
        internal_note: a.internal_note ? String(a.internal_note) : ''
      });
    });

    var clientsList = (Array.isArray(data.Clients) ? data.Clients : []).map(normalizeClientRecord);
    var clientCasesList = (Array.isArray(data.ClientCases) ? data.ClientCases : []).map(normalizeClientCaseRecord);

    var directoryOrgsList = (Array.isArray(data.DirectoryOrgs) && data.DirectoryOrgs.length)
      ? data.DirectoryOrgs.map(function (o) {
          return {
            id: String(o.id || ''),
            category: String(o.category || 'Суд'),
            name: String(o.name || ''),
            short_name: String(o.short_name || o.name || ''),
            district: String(o.district || ''),
            address: String(o.address || ''),
            edrpou: String(o.edrpou || ''),
            email: String(o.email || ''),
            phone: String(o.phone || ''),
            court_fee_info: String(o.court_fee_info || ''),
            notes: String(o.notes || ''),
            is_active: parseSheetBool(o.is_active, true),
            updated_at: String(o.updated_at || '')
          };
        })
      : (seed.DirectoryOrgs || []).slice();

    return {
      Bureaus: bureaus,
      Staff: staff,
      Tasks: tasksList,
      Directives: directivesList,
      Appointments: appointments,
      Availability: availability,
      Clients: clientsList,
      ClientCases: clientCasesList,
      DirectoryOrgs: directoryOrgsList,
      RecurringTemplates: [],
      AuditLog: Array.isArray(data.AuditLog) ? data.AuditLog : []
    };
  }

  function loadData(silent) {
    var apiUrl = getApiUrl();
    if (!state.db) {
      state.db = normalizeDbStructure(loadDbFromCacheOrSeed());
      recalculateDeadlines(false);
    }

    if (!apiUrl) {
      state.syncMode = 'local';
      saveDbToCache();
      updateSyncBadge();
      return Promise.resolve(false);
    }

    state.syncMode = 'syncing';
    updateSyncBadge();

    var sep = apiUrl.indexOf('?') === -1 ? '?' : '&';
    var requestUrl = apiUrl + sep + 'action=getAll';
    if (!silent && apiUrl === '/api') {
      requestUrl += '&nocache=1';
    } else if (silent && apiUrl === '/api' && state.lastDataVersion) {
      requestUrl += '&since=' + encodeURIComponent(state.lastDataVersion);
    }
    return flushOfflineOutbox().then(function () {
      return fetch(requestUrl, { method: 'GET', credentials: 'same-origin', redirect: 'follow' });
    })
      .then(function (resp) {
        var contentType = (resp.headers && resp.headers.get('content-type')) || '';
        if ((resp.redirected && resp.url && resp.url.indexOf('cloudflareaccess.com') !== -1) || contentType.indexOf('text/html') !== -1) {
          throw new Error('Потрібно оновити сесію входу Cloudflare Access (оновіть сторінку)');
        }
        if (resp.status === 401) {
          state.requiresPinLogin = true;
          return fetch(apiUrl + sep + 'action=loginDirectory', { method: 'GET', credentials: 'same-origin', redirect: 'follow' })
            .then(function (dirResp) {
              if (!dirResp.ok) throw new Error('HTTP 401');
              return dirResp.json();
            })
            .then(function (dirRes) {
              if (dirRes && dirRes.ok && dirRes.data) {
                state.db = normalizeDbStructure(Object.assign({}, loadDbFromCacheOrSeed(), {
                  Bureaus: dirRes.data.Bureaus,
                  Staff: dirRes.data.Staff
                }));
                state.storageMode = dirRes.storage || 'd1';
              }
              return { ok: false, authRequired: true };
            });
        }
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        state.requiresPinLogin = false;
        return resp.json();
      })
      .then(function (res) {
        if (res && res.authRequired) {
          state.syncMode = 'cloud';
          updateSyncBadge();
          if (state.currentUser) {
            state.currentUser = null;
            showAuthScreen();
          }
          return false;
        }
        if (res && res.ok && res.notModified) {
          if (res.dataVersion) state.lastDataVersion = res.dataVersion;
          state.syncMode = loadOutbox().length ? 'local' : 'cloud';
          state.lastSyncedAt = new Date();
          updateSyncBadge();
          return false;
        }
        if (!res || !res.ok || !res.data) throw new Error((res && res.error) || 'Некоректна відповідь сервера');
        var prevFp = state.lastFingerprint;
        if (res.dataVersion) state.lastDataVersion = res.dataVersion;
        if (res.auth) state.accessAuth = res.auth;
        state.storageMode = res.storage || (getApiUrl() === '/api' ? 'd1' : 'sheets');
        state.clientsMode = (res.data && res.data.ClientsMode) || (state.storageMode === 'd1' ? 'server' : 'local');
        if (res.data && res.data.ClientsMeta) {
          applyServerClientsMeta(res.data.ClientsMeta);
        }
        var normalized = applyPendingOutboxToDb(normalizeDbStructure(res.data));
        var nextFp = JSON.stringify(normalized);
        var dataChanged = prevFp !== nextFp;
        state.db = normalized;
        state.lastFingerprint = nextFp;
        state.syncMode = loadOutbox().length ? 'local' : 'cloud';
        state.lastSyncedAt = new Date();
        recalculateDeadlines(Boolean(getApiUrl()) && state.storageMode !== 'd1' && getApiUrl() !== '/api');
        saveDbToCache();
        if (state.currentUser && state.currentUser.id) {
          var refreshedUser = getStaffById(state.currentUser.id);
          if (refreshedUser) {
            state.currentUser = refreshedUser;
            updateUserProfileChrome();
          }
        }
        updateSyncBadge();
        updateNavBadges();
        if (state.currentUser && typeof syncActiveContextToStorage === 'function') {
          syncActiveContextToStorage();
        }
        if (!silent) {
          showToast('Дані синхронізовано з ' + (state.storageMode === 'd1' ? 'Cloudflare D1' : 'Google Таблицями'), 'safe');
        } else if (dataChanged && state.currentUser && !EMBEDDED_MODULES[state.activeView]) {
          if (state.activeView === 'clients' && isServerClientsMode()) {
            updateClientsTabCountBadges();
          } else {
            var mr = document.getElementById('modal-root');
            var aor = document.getElementById('auth-order-modal-root');
            var ae = document.activeElement;
            var vc = document.getElementById('main-view-container') || document.getElementById('view-container');
            var isTypingInView = Boolean(ae && vc && vc.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
            if (!isTypingInView && (!mr || mr.classList.contains('hidden')) && (!aor || aor.classList.contains('hidden'))) {
              var scrollSaved = vc ? vc.scrollTop : 0;
              renderCurrentView();
              var vcAfter = document.getElementById('main-view-container') || document.getElementById('view-container');
              if (vcAfter) vcAfter.scrollTop = scrollSaved;
            }
          }
        }
        return true;
      })
      .catch(function (err) {
        state.syncMode = 'local';
        updateSyncBadge();
        if (!silent) {
          showToast('Офлайн-режим: використано локальний кеш (' + err.message + ')', 'warning');
        }
        return false;
      });
  }

  function getActorMeta() {
    var u = state.currentUser;
    if (!u) return null;
    return {
      id: u.id || '',
      name: u.full_name || '',
      email: u.email || (state.accessAuth && state.accessAuth.email) || ''
    };
  }

  function postApiAction(payload) {
    var apiUrl = getApiUrl();
    if (!apiUrl) return Promise.resolve({ ok: false, offline: true, error: 'Немає підключення до сервера' });

    var bodyObj = Object.assign({}, payload || {});
    if (!bodyObj.actor) {
      var actor = getActorMeta();
      if (actor) bodyObj.actor = actor;
    }

    return fetch(apiUrl, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bodyObj),
      redirect: 'follow'
    }).then(function (r) {
      var contentType = (r.headers && r.headers.get('content-type')) || '';
      if ((r.redirected && r.url && r.url.indexOf('cloudflareaccess.com') !== -1) || contentType.indexOf('text/html') !== -1) {
        throw new Error('Потрібно оновити сесію входу Cloudflare Access (оновіть сторінку)');
      }
      return r.json().catch(function () { return null; }).then(function (data) {
        if (data && typeof data === 'object') {
          if (data.status === undefined) data.httpStatus = r.status;
          return data;
        }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        throw new Error('Некоректна відповідь сервера');
      });
    });
  }

  function syncMutationToCloud(action, sheet, payload) {
    var apiUrl = getApiUrl();
    if (!apiUrl) {
      enqueueOfflineMutation(action, sheet, payload);
      return Promise.resolve(false);
    }

    return postApiAction(Object.assign({ action: action, sheet: sheet }, payload))
      .then(function (res) {
        if (res && res.ok) {
          state.lastFingerprint = JSON.stringify(state.db);
          state.syncMode = loadOutbox().length ? 'local' : 'cloud';
          state.lastSyncedAt = new Date();
          updateSyncBadge();
          return true;
        }
        if (res && !res.offline && (!res.httpStatus || res.httpStatus < 500)) {
          showToast((res && res.error) || 'Помилка запису в хмару', 'error');
          if (res.httpStatus === 409 || res.conflict) {
            loadData(true);
          }
          return false;
        }
        throw new Error((res && res.error) || 'Помилка запису в хмару');
      })
      .catch(function (err) {
        enqueueOfflineMutation(action, sheet, payload);
        state.syncMode = 'local';
        updateSyncBadge();
        showToast('Збережено локально; хмарна синхронізація у черзі: ' + err.message, 'warning');
        return false;
      });
  }

  // ==================== СВІТЛОФОР СТРОКІВ ТА АВТО-ПРОСТРОЧЕННЯ ====================
  function formatDeadlineText(deadlineIso, deadlineTime) {
    if (!deadlineIso) return 'Без строку';
    return formatUaDayMonth(deadlineIso) + (deadlineTime ? (' до ' + deadlineTime) : '');
  }

  function computeDeadlineInfo(deadlineIso, status, deadlineTime) {
    var lblDate = formatDeadlineText(deadlineIso, deadlineTime);
    if (status === 'Виконано') {
      return { level: 'done', label: 'Виконано · ' + lblDate, hoursLeft: 999 };
    }
    if (!deadlineIso) {
      return { level: 'safe', label: 'Без строку', hoursLeft: 999 };
    }
    var parts = String(deadlineIso).split('-').map(Number);
    if (parts.length !== 3) {
      return { level: 'safe', label: deadlineIso + (deadlineTime ? (' до ' + deadlineTime) : ''), hoursLeft: 999 };
    }
    var endH = 23, endM = 59, endS = 59;
    if (deadlineTime && /^\d{2}:\d{2}$/.test(String(deadlineTime))) {
      var tParts = String(deadlineTime).split(':').map(Number);
      endH = tParts[0];
      endM = tParts[1];
      endS = 0;
    }
    var now = new Date();
    var endOfDeadline = new Date(parts[0], parts[1] - 1, parts[2], endH, endM, endS, endS === 59 ? 999 : 0);
    var hoursLeft = (endOfDeadline.getTime() - now.getTime()) / 3600000;
    var today = todayIso();

    if (hoursLeft < 0) {
      return { level: 'critical', label: 'Прострочено · ' + lblDate, hoursLeft: hoursLeft };
    }
    if (deadlineIso === today) {
      return { level: 'warning', label: 'Сьогодні · ' + lblDate, hoursLeft: hoursLeft };
    }
    if (hoursLeft <= 48) {
      return { level: 'warning', label: '<=48 год · ' + lblDate, hoursLeft: hoursLeft };
    }
    return { level: 'safe', label: '>48 год · ' + lblDate, hoursLeft: hoursLeft };
  }

  function recalculateDeadlines(syncChanges) {
    if (!state.db) return;
    var changedTasks = [];
    var changedDirectives = [];

    state.db.Tasks.forEach(function (t) {
      var info = computeDeadlineInfo(t.deadline, t.status, t.deadline_time);
      if (info.level === 'critical' && t.status !== 'Виконано' && t.status !== 'Прострочено') {
        t.status = 'Прострочено';
        changedTasks.push(t);
      }
    });

    state.db.Directives.forEach(function (d) {
      var info = computeDeadlineInfo(d.deadline, d.status, d.deadline_time);
      if (info.level === 'critical' && d.status !== 'Виконано' && d.status !== 'Прострочено') {
        d.status = 'Прострочено';
        changedDirectives.push(d);
      }
    });

    if (changedTasks.length || changedDirectives.length) {
      saveDbToCache();
      if (syncChanges) {
        changedTasks.forEach(function (t) { syncMutationToCloud('update', 'Tasks', { record: t }); });
        changedDirectives.forEach(function (d) { syncMutationToCloud('update', 'Directives', { record: d }); });
      }
    }
  }

  // ==================== ДОВІДНИКИ ТА РОЛЬОВА МОДЕЛЬ (RBAC) ====================
  function getBureauById(id) {
    if (!state.db) return null;
    for (var i = 0; i < state.db.Bureaus.length; i++) {
      if (state.db.Bureaus[i].id === id) return state.db.Bureaus[i];
    }
    return null;
  }

  function getStaffById(id) {
    if (!state.db) return null;
    for (var i = 0; i < state.db.Staff.length; i++) {
      if (state.db.Staff[i].id === id) return state.db.Staff[i];
    }
    return null;
  }

  function getBureauDisplayName(bureauId) {
    if (bureauId === 'DEPT') return 'Одеський відділ';
    var b = getBureauById(bureauId);
    return b ? b.name : (bureauId || '—');
  }

  function getBureauShortName(bureauId) {
    if (bureauId === 'DEPT') return 'Одеський відділ';
    var b = getBureauById(bureauId);
    return b ? (b.short_name || b.name) : (bureauId || '—');
  }

  function buildUnitSelectOptions(selectedUnitId) {
    var html = '<option value="DEPT"' + (selectedUnitId === 'DEPT' ? ' selected' : '') + '>Одеський відділ</option>';
    state.db.Bureaus.forEach(function (b) {
      html += '<option value="' + esc(b.id) + '"' + (selectedUnitId === b.id ? ' selected' : '') + '>' + esc(b.name) + '</option>';
    });
    return html;
  }

  function buildUnitStaffOptions(unitId, selectedStaffId) {
    var list = state.db.Staff.filter(function (s) {
      return s.is_active !== false && s.bureau_id === unitId;
    });
    if (!list.length) {
      return '<option value="">— У цьому підрозділі немає працівників —</option>';
    }
    var hasSelected = list.some(function (s) { return s.id === selectedStaffId; });
    return list.map(function (s, idx) {
      var isSel = hasSelected ? (s.id === selectedStaffId) : (idx === 0);
      return '<option value="' + esc(s.id) + '"' + (isSel ? ' selected' : '') + '>' + esc(s.full_name) + ' (' + esc(s.short_position || s.position) + ')</option>';
    }).join('');
  }

  function isActingHeadActive(staffMember, dateIso) {
    if (!staffMember || !staffMember.acting_head_mode) return false;
    if (staffMember.acting_head_mode === 'permanent') return true;
    if (staffMember.acting_head_mode === 'term') {
      var d = dateIso || todayIso();
      return Boolean(staffMember.acting_head_from && staffMember.acting_head_to && d >= staffMember.acting_head_from && d <= staffMember.acting_head_to);
    }
    return false;
  }

  function isPermanentAdmin(staffMember) {
    return Boolean(staffMember && staffMember.role === 'ADMIN');
  }

  function formatActingHeadShort(st) {
    if (!st || !st.acting_head_mode) return '';
    if (st.acting_head_mode === 'permanent') return 'В.о. (пост.)';
    if (st.acting_head_mode === 'term') {
      return 'В.о. ' + formatUaDayMonth(st.acting_head_from) + '–' + formatUaDayMonth(st.acting_head_to);
    }
    return '';
  }

  function isAdmin() {
    return Boolean(state.currentUser && (state.currentUser.role === 'ADMIN' || isActingHeadActive(state.currentUser, todayIso())));
  }

  function isBureauHead() {
    return state.currentUser && state.currentUser.role === 'BUREAU_HEAD';
  }

  function canManageTask(task) {
    if (!state.currentUser) return false;
    if (isAdmin()) return true;
    if (isBureauHead() && task.bureau_id === state.currentUser.bureau_id) return true;
    return task.assignee_id === state.currentUser.id || task.author_id === state.currentUser.id;
  }

  function canEditTaskFull(task) {
    if (!state.currentUser || !task) return false;
    if (isAdmin()) return true;
    if (isBureauHead() && task.bureau_id === state.currentUser.bureau_id) return true;
    return task.author_id === state.currentUser.id && task.assignee_id === state.currentUser.id;
  }

  function canDeleteTask(task) {
    if (!state.currentUser) return false;
    if (isAdmin()) return true;
    if (isBureauHead() && task.bureau_id === state.currentUser.bureau_id) return true;
    return task.author_id === state.currentUser.id && task.assignee_id === state.currentUser.id;
  }

  function canManageDirective(dir) {
    if (!state.currentUser) return false;
    if (isAdmin()) return true;
    if (isBureauHead() && dir.bureau_id === state.currentUser.bureau_id) return true;
    return dir.assignee_id === state.currentUser.id;
  }

  function canEditAppointment(appt) {
    if (!state.currentUser) return false;
    if (isAdmin()) return true;
    if (isBureauHead() && appt.bureau_id === state.currentUser.bureau_id) return true;
    return appt.bureau_id === state.currentUser.bureau_id || appt.created_by === state.currentUser.id;
  }

  function canEditAvailability(staffMember) {
    if (!state.currentUser || !staffMember) return false;
    if (isAdmin()) return true;
    if (isBureauHead() && staffMember.bureau_id === state.currentUser.bureau_id) return true;
    return false;
  }

  function canDeleteClient(client) {
    if (!state.currentUser || !client) return false;
    if (isAdmin()) return true;
    if (isBureauHead() && client.bureau_id === state.currentUser.bureau_id) return true;
    return client.created_by === state.currentUser.id || client.staff_id === state.currentUser.id;
  }

  function canDeleteCase(cc) {
    if (!state.currentUser || !cc) return false;
    if (isAdmin()) return true;
    if (isBureauHead() && cc.bureau_id === state.currentUser.bureau_id) return true;
    return cc.created_by === state.currentUser.id || cc.staff_id === state.currentUser.id;
  }

  function getVisibleTasks() {
    var list = state.db.Tasks.slice();
    if (!state.currentUser) return list;
    if (isAdmin()) return list;
    if (isBureauHead()) {
      return list.filter(function (t) { return t.bureau_id === state.currentUser.bureau_id; });
    }
    return list.filter(function (t) {
      return t.assignee_id === state.currentUser.id || t.author_id === state.currentUser.id;
    });
  }

  function getVisibleDirectives() {
    var list = state.db.Directives.slice();
    if (!state.currentUser) return list;
    if (isAdmin()) return list;
    if (isBureauHead()) {
      return list.filter(function (d) { return d.bureau_id === state.currentUser.bureau_id; });
    }
    return list.filter(function (d) { return d.assignee_id === state.currentUser.id; });
  }

  function getAvailabilityRecord(staffId, dateIso) {
    for (var i = 0; i < state.db.Availability.length; i++) {
      var a = state.db.Availability[i];
      if (a.staff_id === staffId && a.date === dateIso) return a;
    }
    return null;
  }

  function getAvailabilityStatus(staffId, dateIso) {
    var rec = getAvailabilityRecord(staffId, dateIso);
    return rec ? rec.status : 'На робочому місці';
  }

  function formatAvailabilityLabel(rec) {
    if (!rec || !rec.status) return 'На робочому місці';
    if (rec.time_from && rec.time_to) {
      return rec.status + ' (' + rec.time_from + '–' + rec.time_to + ')';
    }
    return rec.status;
  }

  function isStaffBlockedForRange(staffId, dateIso, startMin, endMin, includeAllNonOffice) {
    var rec = getAvailabilityRecord(staffId, dateIso);
    if (!rec || !rec.status || rec.status === 'На робочому місці') {
      return { blocked: false, label: '' };
    }
    var isBlockingStatus = includeAllNonOffice || CFG.BLOCKING_AVAILABILITY_STATUSES.indexOf(rec.status) !== -1;
    if (!isBlockingStatus) {
      return { blocked: false, label: '' };
    }
    if (rec.time_from && rec.time_to) {
      var avStart = timeToMinutes(rec.time_from);
      var avEnd = timeToMinutes(rec.time_to);
      if (!rangesOverlap(startMin, endMin, avStart, avEnd)) {
        return { blocked: false, label: '' };
      }
    }
    return { blocked: true, label: formatAvailabilityLabel(rec) };
  }

  function getBureauActivityStatus(bureau, dateIso, timeOrNull, durationMin) {
    if (!bureau) return { active: false, partial: false, reason: 'Підрозділ не знайдено' };
    if (bureau.is_active === false) {
      return { active: false, partial: false, reason: bureau.inactive_reason || 'Підрозділ деактивовано' };
    }

    var checkDate = dateIso || todayIso();
    var hasSlot = Boolean(timeOrNull);
    var slotStart = hasSlot ? timeToMinutes(timeOrNull) : 0;
    var slotEnd = hasSlot ? (slotStart + (Number(durationMin) || 30)) : 0;
    var isTodayCheck = checkDate === todayIso();
    var nowMin = isTodayCheck ? timeToMinutes(getCurrentTimeHm()) : -1;

    // 1. Заплановане вікно неактивності з налаштувань підрозділу
    if (bureau.inactive_from_date) {
      var endDate = bureau.inactive_to_date || bureau.inactive_from_date;
      if (checkDate >= bureau.inactive_from_date && checkDate <= endDate) {
        if (bureau.inactive_time_from && bureau.inactive_time_to) {
          var inStart = timeToMinutes(bureau.inactive_time_from);
          var inEnd = timeToMinutes(bureau.inactive_time_to);
          var tRange = bureau.inactive_time_from + '–' + bureau.inactive_time_to;
          var rLabel = bureau.inactive_reason ? (bureau.inactive_reason + ' (' + tRange + ')') : ('Тимчасово неактивне (' + tRange + ')');
          if (hasSlot) {
            if (rangesOverlap(slotStart, slotEnd, inStart, inEnd)) {
              return { active: false, partial: true, timeRange: tRange, reason: rLabel };
            }
          } else if (isTodayCheck) {
            if (nowMin >= inStart && nowMin < inEnd) {
              return { active: false, partial: true, timeRange: tRange, reason: rLabel };
            }
            if (nowMin < inStart) {
              return { active: true, upcomingInactive: true, timeRange: tRange, reason: (bureau.inactive_reason || 'Неактивне') + ' ' + tRange };
            }
          }
        } else {
          return { active: false, partial: false, reason: bureau.inactive_reason || 'Тимчасово неактивне' };
        }
      }
    }

    // 2. Автоматична неактивність, якщо в підрозділі 1 активний юрист і він відсутній у табелі
    var activeStaff = state.db.Staff.filter(function (s) {
      return s.is_active !== false && s.bureau_id === bureau.id;
    });
    if (activeStaff.length === 1) {
      var avRec = getAvailabilityRecord(activeStaff[0].id, checkDate);
      if (avRec && avRec.status && avRec.status !== 'На робочому місці') {
        if (avRec.time_from && avRec.time_to) {
          var avStart = timeToMinutes(avRec.time_from);
          var avEnd = timeToMinutes(avRec.time_to);
          var avRange = avRec.time_from + '–' + avRec.time_to;
          if (hasSlot) {
            if (rangesOverlap(slotStart, slotEnd, avStart, avEnd)) {
              return { active: false, partial: true, auto: true, timeRange: avRange, reason: 'Єдиний юрист: ' + avRec.status + ' (' + avRange + ')' };
            }
          } else if (isTodayCheck) {
            if (nowMin >= avStart && nowMin < avEnd) {
              return { active: false, partial: true, auto: true, timeRange: avRange, reason: 'Єдиний юрист: ' + avRec.status + ' (' + avRange + ')' };
            }
            if (nowMin < avStart) {
              return { active: true, upcomingInactive: true, auto: true, timeRange: avRange, reason: 'Неактивне ' + avRange + ' (' + avRec.status + ')' };
            }
          }
        } else {
          return { active: false, partial: false, auto: true, reason: 'Єдиний юрист: ' + avRec.status + ' (весь день)' };
        }
      }
    }

    return { active: true, partial: false, reason: '' };
  }

  function getAvailabilityBadgeClass(status) {
    if (status === 'На робочому місці') {
      return 'bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container';
    }
    if (status === 'Чергування 0 800' || status === 'Виїзний прийом' || status === 'Правопросвітництво' || status === 'Навчання' || status === 'Відрядження') {
      return 'bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container';
    }
    return 'bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container';
  }

  function getStaffLoadMetrics(staffId, dateIso) {
    var activeTasks = state.db.Tasks.filter(function (t) {
      return t.assignee_id === staffId && t.status !== 'Виконано';
    }).length;
    var todayClients = state.db.Appointments.filter(function (a) {
      return a.staff_id === staffId &&
        a.visit_date === dateIso &&
        a.status !== 'Перенесено' &&
        a.status !== "Клієнт не з'явився";
    }).length;
    var totalIndex = activeTasks + todayClients;
    var level = totalIndex >= 16 ? 'critical' : (totalIndex >= 10 ? 'warning' : 'safe');
    var pct = Math.min(100, Math.round((totalIndex / 18) * 100));
    return {
      activeTasks: activeTasks,
      todayClients: todayClients,
      totalIndex: totalIndex,
      level: level,
      pct: pct
    };
  }

  // ==================== АВТОРИЗАЦІЯ (PIN) ====================
  function getPinsMap() {
    try {
      var raw = localStorage.getItem(CFG.STORAGE_KEYS.pins);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function getUserPin(staffId) {
    var map = getPinsMap();
    return map[staffId] || CFG.DEFAULT_PIN;
  }

  function setUserPin(staffId, newPin) {
    var map = getPinsMap();
    map[staffId] = String(newPin);
    localStorage.setItem(CFG.STORAGE_KEYS.pins, JSON.stringify(map));
  }

  function populateLoginSelect() {
    var sel = document.getElementById('login-staff-select');
    if (!sel || !state.db) return;

    var groups = { DEPT: [] };
    state.db.Bureaus.forEach(function (b) { groups[b.id] = []; });
    state.db.Staff.filter(function (s) { return s.is_active !== false; }).forEach(function (s) {
      if (!groups[s.bureau_id]) groups[s.bureau_id] = [];
      groups[s.bureau_id].push(s);
    });

    var html = '';
    if (groups.DEPT.length) {
      html += '<optgroup label="Керівництво Одеського відділу (ADMIN)">';
      groups.DEPT.forEach(function (s) {
        html += '<option value="' + esc(s.id) + '">' + esc(s.full_name) + ' — ' + esc(s.short_position || s.position) + '</option>';
      });
      html += '</optgroup>';
    }

    state.db.Bureaus.forEach(function (b) {
      var list = groups[b.id] || [];
      if (!list.length) return;
      html += '<optgroup label="' + esc(b.name) + '">';
      list.forEach(function (s) {
        html += '<option value="' + esc(s.id) + '">' + esc(s.full_name) + ' — ' + esc(s.short_position || s.position) + ' (' + esc(s.role) + ')</option>';
      });
      html += '</optgroup>';
    });

    sel.innerHTML = html;
  }

  function showAuthScreen() {
    state.lastDataVersion = '';
    populateLoginSelect();
    document.getElementById('auth-overlay').classList.remove('hidden');
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('mobile-fab').classList.add('hidden');
    document.getElementById('mobile-bottom-nav').classList.add('hidden');
    document.getElementById('login-error').classList.add('hidden');
  }

  function enterApp(staffMember) {
    state.currentUser = staffMember;
    try {
      localStorage.setItem(CFG.STORAGE_KEYS.session, staffMember.id);
    } catch (e) {}

    // Якщо користувач — керівник бюро чи юрист, за замовчуванням можна показати всі 6 бюро або своє бюро в талоні
    if (staffMember.bureau_id && staffMember.bureau_id !== 'DEPT') {
      state.ticketDraft.bureau_id = staffMember.bureau_id;
      var b = getBureauById(staffMember.bureau_id);
      if (b) state.ticketDraft.shelter_address = b.shelter_address || '';
      if (staffMember.role === 'USER') {
        state.ticketDraft.staff_id = staffMember.id;
      }
    }

    document.getElementById('auth-overlay').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    document.getElementById('mobile-fab').classList.remove('hidden');
    document.getElementById('mobile-bottom-nav').classList.remove('hidden');

    updateUserProfileChrome();
    populateMobileBureauSelect();
    syncActiveContextToStorage();
    var initialRoute = resolveInitialRoute();
    if (initialRoute.view === 'clients') {
      state.filters.clientsSubTab = initialRoute.sub === 'cases' ? 'cases' : 'clients';
    }
    setActiveView(initialRoute.view, { skipPushHistory: true, skipAutoReload: true });
  }

  function updateUserProfileChrome() {
    if (!state.currentUser) return;
    document.getElementById('sidebar-user-name').textContent = shortName(state.currentUser.full_name);
    var isActing = !isPermanentAdmin(state.currentUser) && isActingHeadActive(state.currentUser, todayIso());
    var roleText = isActing ? 'В.О. НАЧАЛЬНИКА' : (state.currentUser.role || '');
    if (state.accessAuth && state.accessAuth.email && !state.ssoLoggedOut) {
      roleText += ' · SSO';
    }
    document.getElementById('sidebar-user-role').textContent = roleText;
    document.getElementById('sidebar-user-bureau').textContent = isActing
      ? (getBureauShortName(state.currentUser.bureau_id) + ' · В.о. відділу')
      : getBureauShortName(state.currentUser.bureau_id);
    document.getElementById('mobile-more-user').textContent = state.currentUser.full_name;
    document.getElementById('mobile-more-role').textContent = (state.currentUser.short_position || state.currentUser.position) + ' · ' + (isActing ? 'В.о. начальника відділу' : state.currentUser.role);
    syncActiveContextToStorage();
  }

  // ==================== ІНТЕГРОВАНІ МОДУЛІ (КОРИСНІ ІНСТРУМЕНТИ, ДАШБОРД, БВПД, ДОСЬЄ) ====================
  var EMBEDDED_MODULES = {
    portal: {
      src: './modules/portal/index.html?embedded=1',
      fullUrl: './modules/portal/index.html',
      title: 'Корисні інструменти',
      subtitle: 'Єдиний каталог робочих сервісів, реєстрів, документообігу та навчальних ресурсів'
    },
    analytics2026: {
      src: './modules/portal/dashboard.html?embedded=1',
      fullUrl: './modules/portal/dashboard.html',
      title: 'Дашборд',
      subtitle: ''
    },
    bvpd: {
      src: './modules/bvpd/index.html?embedded=1',
      fullUrl: './modules/bvpd/index.html',
      title: 'Генератор документів БВПД',
      subtitle: ''
    },
    nakaz10: {
      src: './modules/nakaz10/index.html?embedded=1',
      fullUrl: './modules/nakaz10/index.html',
      title: 'Генератор документів досьє',
      subtitle: ''
    }
  };

  var moduleHeaderState = {
    bvpdHasAiKey: false,
    nakaz10CasesCount: 1,
    nakaz10ActiveTab: 'common'
  };

  function postMessageToEmbeddedModule(msg) {
    var frame = document.getElementById('module-embed-iframe');
    if (!frame || !frame.contentWindow) return;
    try {
      var targetOrigin = window.location.protocol === 'file:' ? '*' : window.location.origin;
      frame.contentWindow.postMessage(msg, targetOrigin);
    } catch (e) {}
  }

  function buildActiveContextPayload() {
    if (!state.currentUser || !state.db) return null;
    var staff = state.currentUser;
    var bureau = (staff.bureau_id && staff.bureau_id !== 'DEPT')
      ? getBureauById(staff.bureau_id)
      : {
          id: 'DEPT',
          name: CFG.DEPARTMENT_TITLE,
          short_name: 'Одеський відділ',
          address: CFG.DEPARTMENT_ADDRESS,
          phone: CFG.DEPARTMENT_PHONE
        };
    var dirOrgsCompact = ((state.db && state.db.DirectoryOrgs) || []).filter(function (o) {
      return o && o.is_active !== false;
    }).map(function (o) {
      return {
        id: o.id,
        category: o.category || '',
        name: o.name || '',
        short_name: o.short_name || o.name || '',
        district: o.district || '',
        address: o.address || '',
        edrpou: o.edrpou || '',
        email: o.email || '',
        phone: o.phone || ''
      };
    });

    var deptHead = (state.db.Staff || []).find(function (s) { return s.id === 'S01'; }) || null;
    return {
      staff: {
        id: staff.id,
        full_name: staff.full_name,
        position: staff.position || '',
        short_position: staff.short_position || staff.position || '',
        bureau_id: staff.bureau_id || 'DEPT',
        email: staff.email || '',
        phone: staff.phone || '',
        role: isAdmin() ? 'ADMIN' : (staff.role || 'USER'),
        is_acting_head: isActingHeadActive(staff, todayIso())
      },
      bureau: bureau ? {
        id: bureau.id,
        name: bureau.name,
        short_name: bureau.short_name || bureau.name,
        address: bureau.address || '',
        mail_address: bureau.mail_address || '',
        phone: bureau.phone || ''
      } : {
        id: 'DEPT',
        name: CFG.DEPARTMENT_TITLE,
        short_name: 'Одеський відділ',
        address: CFG.DEPARTMENT_ADDRESS,
        mail_address: '',
        phone: CFG.DEPARTMENT_PHONE
      },
      departmentHead: deptHead ? {
        id: deptHead.id,
        full_name: deptHead.full_name,
        position: deptHead.position || ''
      } : {
        id: 'S01',
        full_name: 'Туровський Ігор Сергійович',
        position: ''
      },
      directoryOrgs: dirOrgsCompact,
      updatedAt: new Date().toISOString()
    };
  }

  function syncActiveContextToStorage() {
    var payload = buildActiveContextPayload();
    if (!payload) return;
    try {
      localStorage.setItem('bpd_active_context_v1', JSON.stringify(payload));
      localStorage.setItem('bpd_directory_orgs_v1', JSON.stringify(payload.directoryOrgs || []));
    } catch (e) {}
    postMessageToEmbeddedModule({ type: 'bpd:context', payload: payload });
  }

  function syncThemeKeys(isDark) {
    var mode = isDark ? 'dark' : 'light';
    try {
      localStorage.setItem(CFG.STORAGE_KEYS.theme, mode);
      localStorage.setItem('bpd-portal-theme', mode);
      localStorage.setItem('theme', mode);
      localStorage.setItem('bpd_nakaz10_theme_v1', mode);
    } catch (e) {}
    postMessageToEmbeddedModule({ type: 'bpd:theme', theme: mode });
  }

  function formatUaDateInputValue(raw) {
    var digits = String(raw || '').replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return digits.slice(0, 2) + '.' + digits.slice(2);
    return digits.slice(0, 2) + '.' + digits.slice(2, 4) + '.' + digits.slice(4);
  }

  function isValidUaDateStr(str) {
    var s = String(str || '').trim();
    if (!s) return true;
    var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);
    if (!m) return false;
    var d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return false;
    var dt = new Date(y, mo - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === (mo - 1) && dt.getDate() === d;
  }

  function attachUaDateMask(inputEl) {
    if (!inputEl) return;
    inputEl.addEventListener('input', function () {
      var formatted = formatUaDateInputValue(inputEl.value);
      if (inputEl.value !== formatted) inputEl.value = formatted;
    });
  }

  function normalizePhoneDigits(str) {
    return String(str || '').replace(/\D/g, '');
  }

  function formatUaPhone(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    var d = s.replace(/\D/g, '');
    if (!d || d === '38' || d === '380') return '';
    var ten = '';
    if (d.length === 15 && d.indexOf('380380') === 0) ten = d.slice(5);
    else if (d.length === 13 && d.indexOf('3800') === 0) ten = d.slice(3);
    else if (d.length === 12 && d.indexOf('380') === 0) ten = d.slice(2);
    else if (d.length === 11 && d.indexOf('80') === 0) ten = d.slice(1);
    else if (d.length === 10 && d.charAt(0) === '0') ten = d;
    else if (d.length === 9 && d.charAt(0) !== '0') ten = '0' + d;
    else return s;
    return '+38 (' + ten.slice(0, 3) + ') ' + ten.slice(3, 6) + '-' + ten.slice(6, 8) + '-' + ten.slice(8, 10);
  }

  function attachUaPhoneMask(inputEl) {
    if (!inputEl) return;
    inputEl.addEventListener('input', function () {
      var val = inputEl.value;
      if (!val || /^\+3?8?\s?\(?$/.test(val)) return;
      var d = val.replace(/\D/g, '');
      if (val.indexOf('+38 (') !== 0 && (d === '3' || d === '38' || d === '8' || d === '80')) return;
      var sub = '';
      if (d.indexOf('380380') === 0) sub = d.slice(5);
      else if (d.indexOf('3800') === 0) sub = d.slice(3);
      else if (d.indexOf('380') === 0) sub = d.slice(2);
      else if (d.indexOf('38') === 0) {
        var after38 = d.slice(2);
        sub = after38.charAt(0) === '0' ? after38 : ('0' + after38);
      } else if (d.indexOf('80') === 0) sub = d.slice(1);
      else if (d.charAt(0) === '0') sub = d;
      else sub = '0' + d;
      sub = sub.slice(0, 10);
      if (!sub) {
        inputEl.value = '';
        return;
      }
      var res = '+38 (' + sub.slice(0, 3);
      if (sub.length >= 4) res += ') ' + sub.slice(3, 6);
      if (sub.length >= 7) res += '-' + sub.slice(6, 8);
      if (sub.length >= 9) res += '-' + sub.slice(8, 10);
      if (inputEl.value !== res) inputEl.value = res;
    });
    inputEl.addEventListener('blur', function () {
      var formatted = formatUaPhone(inputEl.value);
      if (inputEl.value !== formatted) inputEl.value = formatted;
    });
  }

  function uaOrIsoToIso(str) {
    var s = String(str || '').trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);
    return m ? (m[3] + '-' + m[2] + '-' + m[1]) : '';
  }

  function countWorkingDaysBetween(startIso, endIso) {
    var aIso = uaOrIsoToIso(startIso);
    var bIso = uaOrIsoToIso(endIso);
    if (!aIso || !bIso) return null;
    var pA = aIso.split('-').map(Number);
    var pB = bIso.split('-').map(Number);
    var dA = new Date(pA[0], pA[1] - 1, pA[2]);
    var dB = new Date(pB[0], pB[1] - 1, pB[2]);
    if (dB < dA) return 0;
    var cur = new Date(dA.getFullYear(), dA.getMonth(), dA.getDate());
    var workDays = 0;
    var guard = 0;
    while (cur < dB && guard < 2000) {
      cur.setDate(cur.getDate() + 1);
      var wd = cur.getDay();
      if (wd !== 0 && wd !== 6) workDays++;
      guard++;
    }
    return workDays;
  }

  function parseCaseChecklist(cc) {
    if (!cc || !cc.dossier_checklist_json) return {};
    try {
      var parsed = typeof cc.dossier_checklist_json === 'string'
        ? JSON.parse(cc.dossier_checklist_json)
        : cc.dossier_checklist_json;
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function evaluateCaseChecklist(cc) {
    var raw = parseCaseChecklist(cc);
    var schema = Array.isArray(CFG.DOSSIER_CHECKLIST_ITEMS) ? CFG.DOSSIER_CHECKLIST_ITEMS : [
      { key: 'grant_order', label: 'Наказ про надання БВПД', shortLabel: 'Наказ БВПД' },
      { key: 'auth_order', label: 'Наказ про уповноваження', shortLabel: 'Уповноваження' },
      { key: 'protocol_meeting', label: 'Протокол зустрічі з клієнтом (≤ 7 роб. дн.)', shortLabel: 'Протокол (≤7 дн.)' },
      { key: 'act_docs', label: 'Акт приймання-передачі документів', shortLabel: 'Акт док.' },
      { key: 'procedural_doc', label: 'Процесуальний документ / заява / позов', shortLabel: 'Проц. док.' },
      { key: 'anketa', label: "Анкета зворотного зв'язку", shortLabel: 'Анкета' },
      { key: 'zvit', label: 'Звіт про надання БВПД (Додаток 4)', shortLabel: 'Звіт' }
    ];
    var items = {};
    var doneCount = 0;
    schema.forEach(function (it) {
      var checked = Boolean(raw[it.key]);
      if (it.key === 'grant_order' && String((cc && cc.grant_order_num) || '').trim()) {
        checked = true;
      }
      if (it.key === 'auth_order' && String((cc && cc.auth_order_num) || '').trim()) {
        checked = true;
      }
      items[it.key] = checked;
      if (checked) doneCount++;
    });

    var authIso = uaOrIsoToIso(cc && cc.auth_order_date);
    var firstMeetingDate = uaOrIsoToIso(raw.first_meeting_date || '');
    var workingDaysDiff = (authIso && firstMeetingDate) ? countWorkingDaysBetween(authIso, firstMeetingDate) : null;
    var isOver7WorkDays = workingDaysDiff !== null && workingDaysDiff > 7;
    var daysSinceAuth = (authIso && cc && cc.status === 'Активна' && !firstMeetingDate && !items.protocol_meeting)
      ? countWorkingDaysBetween(authIso, todayIso())
      : null;
    var isMeetingOverdueNoProtocol = daysSinceAuth !== null && daysSinceAuth > 7;

    return {
      schema: schema,
      items: items,
      doneCount: doneCount,
      total: schema.length,
      pct: Math.round((doneCount / schema.length) * 100),
      firstMeetingDate: firstMeetingDate,
      authIso: authIso,
      workingDaysDiff: workingDaysDiff,
      isOver7WorkDays: isOver7WorkDays,
      isMeetingOverdueNoProtocol: isMeetingOverdueNoProtocol,
      daysSinceAuth: daysSinceAuth,
      isComplete: doneCount === schema.length
    };
  }

  function findDuplicateClients(criteria, excludeId) {
    var clients = (state.db && state.db.Clients) || [];
    var qName = String((criteria && (criteria.full_name || criteria.clientName)) || '').trim().toLowerCase();
    var qPhone = normalizePhoneDigits((criteria && (criteria.phone || criteria.clientPhone)) || '');
    var qPhoneTail = qPhone.length >= 9 ? qPhone.slice(-9) : '';
    var qRnokpp = String((criteria && (criteria.rnokpp || criteria.clientRnokpp)) || '').replace(/\D/g, '');
    var matches = [];

    clients.forEach(function (c) {
      if (!c || (excludeId && c.id === excludeId)) return;
      var reasons = [];
      var cRnokpp = String(c.rnokpp || '').replace(/\D/g, '');
      if (qRnokpp.length >= 10 && cRnokpp === qRnokpp) reasons.push('РНОКПП');
      var cPhone = normalizePhoneDigits(c.phone);
      if (qPhoneTail && cPhone.length >= 9 && cPhone.slice(-9) === qPhoneTail) reasons.push('Телефон');
      if (qName.length >= 4 && String(c.full_name || '').trim().toLowerCase() === qName) reasons.push('ПІБ');
      if (reasons.length) {
        matches.push({ client: c, reasons: reasons });
      }
    });
    return matches;
  }

  function findClientByAppointment(clientName, clientPhone) {
    var clients = (state.db && state.db.Clients) || [];
    var targetName = String(clientName || '').trim().toLowerCase();
    var targetPhone = normalizePhoneDigits(clientPhone);
    for (var i = 0; i < clients.length; i++) {
      var c = clients[i];
      var nameMatch = targetName && String(c.full_name || '').trim().toLowerCase() === targetName;
      var phoneDigits = normalizePhoneDigits(c.phone);
      var phoneMatch = targetPhone.length >= 9 && phoneDigits.length >= 9 && targetPhone.slice(-9) === phoneDigits.slice(-9);
      if (nameMatch || phoneMatch) return c;
    }
    return null;
  }

  function openModuleWithAppointment(moduleView, apptId) {
    var a = (state.db && state.db.Appointments || []).find(function (item) { return item.id === apptId; });
    if (!a) return;

    function launchWithMatched(matchedClient, clientCases) {
      var latestCase = clientCases.length ? clientCases[0] : null;
      var chron = latestCase ? getCaseChronology(latestCase) : null;
      var effBureauId = (chron && chron.effectiveBureauId) || a.bureau_id || (matchedClient ? matchedClient.bureau_id : '') || '';
      var b = (effBureauId && effBureauId !== 'DEPT') ? getBureauById(effBureauId) : null;
      var effStaffId = (chron && chron.activeAuth)
        ? (chron.effectiveStaffId || '')
        : (chron ? '' : (a.staff_id || (matchedClient ? matchedClient.staff_id : '') || (state.currentUser ? state.currentUser.id : '')));
      var handoff = {
        source: 'appointment',
        appointmentId: a.id,
        clientId: matchedClient ? matchedClient.id : '',
        clientName: (matchedClient && matchedClient.full_name) || a.client_name || '',
        clientPhone: (matchedClient && matchedClient.phone) || a.client_phone || '',
        clientEmail: matchedClient ? (matchedClient.email || '') : '',
        clientAddress: matchedClient ? (matchedClient.address || '') : '',
        clientPassport: matchedClient ? (matchedClient.passport_info || '') : '',
        clientRnokpp: matchedClient ? (matchedClient.rnokpp || '') : '',
        clientCategory: matchedClient ? (matchedClient.category || '') : '',
        visitDate: a.visit_date || todayIso(),
        visitTime: a.visit_time || '',
        bureauId: effBureauId,
        bureauName: effBureauId === 'DEPT' ? 'Одеський відділ' : (b ? (b.name || '') : ''),
        bureauAddress: b ? (b.address || '') : '',
        bureauMailAddress: b ? (b.mail_address || '') : '',
        bureauPhone: b ? (b.phone || '') : '',
        staffId: effStaffId,
        caseId: latestCase ? latestCase.id : '',
        kiasNumber: latestCase ? (latestCase.kias_number || '') : '',
        serviceType: latestCase ? (latestCase.service_type || '') : '',
        issueSummary: latestCase ? (latestCase.case_title || '') : '',
        grantOrderNum: latestCase ? (latestCase.grant_order_num || '') : '',
        grantOrderDate: latestCase ? (latestCase.grant_order_date || '') : '',
        authOrderNum: chron ? chron.effectiveAuthNum : '',
        authOrderDate: chron ? chron.effectiveAuthDate : '',
        poaNumber: (chron && chron.effectivePoa) ? (chron.effectivePoa.num || '') : '',
        poaDate: (chron && chron.effectivePoa) ? (chron.effectivePoa.date || '') : '',
        replaceOrderNum: latestCase ? (latestCase.replace_order_num || '') : '',
        replaceOrderDate: latestCase ? (latestCase.replace_order_date || '') : '',
        terminateOrderNum: latestCase ? (latestCase.terminate_order_num || '') : '',
        terminateOrderDate: latestCase ? (latestCase.terminate_order_date || '') : '',
        ts: Date.now()
      };
      try {
        sessionStorage.setItem('bpd_handoff_client_v1', JSON.stringify(handoff));
      } catch (e) {}
      syncActiveContextToStorage();
      setActiveView(moduleView);
    }

    if (isServerClientsMode()) {
      fetchClientDuplicatesFromServer({ full_name: a.client_name, phone: a.client_phone }, '', true)
        .then(function (matches) {
          var first = matches && matches.length ? matches[0] : null;
          launchWithMatched(first ? first.client : null, first && Array.isArray(first.cases) ? first.cases : []);
        })
        .catch(function () {
          launchWithMatched(null, []);
        });
      return;
    }

    var matchedClient = findClientByAppointment(a.client_name, a.client_phone);
    var clientCases = matchedClient
      ? (state.db.ClientCases || []).filter(function (cc) { return cc.client_id === matchedClient.id; })
      : [];
    launchWithMatched(matchedClient, clientCases);
  }

  function openModuleWithClient(moduleView, client, clientCase, latestRepresentative) {
    if (!client) return;
    var chron = clientCase ? getCaseChronology(clientCase) : null;
    var burId = (chron && chron.effectiveBureauId) || (!chron && client.bureau_id) || ((!chron && state.currentUser) ? state.currentUser.bureau_id : '') || '';
    var b = (burId && burId !== 'DEPT') ? getBureauById(burId) : null;
    var effStaffId = (chron && chron.activeAuth)
      ? (chron.effectiveStaffId || '')
      : (chron ? '' : (client.staff_id || (state.currentUser ? state.currentUser.id : '')));
    var handoff = {
      source: 'clients_db',
      clientId: client.id || '',
      clientName: client.full_name || '',
      clientPhone: client.phone || '',
      clientEmail: client.email || '',
      clientAddress: client.address || '',
      clientPassport: client.passport_info || '',
      clientRnokpp: client.rnokpp || '',
      clientRnokppStatus: client.rnokpp_status || '',
      clientBirthDate: client.birth_date || '',
      clientCategory: client.category || '',
      visitDate: todayIso(),
      visitTime: '',
      bureauId: burId,
      bureauName: burId === 'DEPT' ? 'Одеський відділ' : (b ? (b.name || '') : ''),
      bureauAddress: b ? (b.address || '') : '',
      bureauMailAddress: b ? (b.mail_address || '') : '',
      bureauPhone: b ? (b.phone || '') : '',
      staffId: effStaffId,
      caseId: clientCase ? (clientCase.id || '') : '',
      kiasNumber: clientCase ? (clientCase.kias_number || '') : '',
      serviceType: clientCase ? (clientCase.service_type || '') : '',
      lawCategory: clientCase ? (clientCase.law_category || '') : '',
      lawSubcategory: clientCase ? (clientCase.law_subcategory || '') : '',
      issueSummary: clientCase ? (clientCase.case_title || '') : '',
      grantOrderNum: clientCase ? (clientCase.grant_order_num || '') : '',
      grantOrderDate: clientCase ? (clientCase.grant_order_date || '') : '',
      authOrderNum: chron ? chron.effectiveAuthNum : '',
      authOrderDate: chron ? chron.effectiveAuthDate : '',
      poaNumber: (chron && chron.effectivePoa) ? (chron.effectivePoa.num || '') : '',
      poaDate: (chron && chron.effectivePoa) ? (chron.effectivePoa.date || '') : '',
      replaceOrderNum: clientCase ? (clientCase.replace_order_num || '') : '',
      replaceOrderDate: clientCase ? (clientCase.replace_order_date || '') : '',
      terminateOrderNum: clientCase ? (clientCase.terminate_order_num || '') : '',
      terminateOrderDate: clientCase ? (clientCase.terminate_order_date || '') : '',
      latestRepresentative: (latestRepresentative && latestRepresentative.client) ? latestRepresentative : null,
      ts: Date.now()
    };
    try {
      sessionStorage.setItem('bpd_handoff_client_v1', JSON.stringify(handoff));
    } catch (e) {}
    syncActiveContextToStorage();
    setActiveView(moduleView);
  }

  // ==================== ТЕМА, БІЧНА ПАНЕЛЬ, НАВІГАЦІЯ ТА TOASTS ====================
  function updateThemeUI() {
    var isDark = document.documentElement.classList.contains('dark');
    document.querySelectorAll('[data-theme-icon]').forEach(function (el) {
      el.textContent = isDark ? 'light_mode' : 'dark_mode';
    });
    document.querySelectorAll('[data-theme-label]').forEach(function (el) {
      el.textContent = isDark ? 'Світла тема' : 'Темна тема';
    });
  }

  function toggleTheme() {
    document.documentElement.classList.toggle('dark');
    var isDark = document.documentElement.classList.contains('dark');
    syncThemeKeys(isDark);
    updateThemeUI();
  }

  function toggleSidebar() {
    var sb = document.getElementById('sidebar');
    if (!sb) return;
    if (window.innerWidth >= 768 && window.innerWidth < 1024) {
      sb.classList.toggle('force-expanded');
    } else {
      sb.classList.toggle('is-collapsed');
      try {
        localStorage.setItem(CFG.STORAGE_KEYS.sidebar, sb.classList.contains('is-collapsed') ? '1' : '0');
      } catch (e) {}
    }
  }

  function updateSyncBadge() {
    var badge = document.getElementById('sync-status-badge');
    if (!badge) return;
    if (state.syncMode === 'cloud') {
      var label = state.storageMode === 'd1' ? 'Cloudflare D1' : (getApiUrl() === '/api' ? 'Cloudflare + Google Таблиці' : 'Google Таблиці');
      badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-light-safe dark:bg-dark-safe"></span><span>' + label + '</span>';
    } else if (state.syncMode === 'syncing') {
      badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-light-warning dark:bg-dark-warning animate-pulse"></span><span>Синхронізація...</span>';
    } else {
      badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-light-warning dark:bg-dark-warning"></span><span>Локальний режим</span>';
    }
  }

  function updateNavBadges() {
    if (!state.db) return;
    var visTasks = getVisibleTasks();
    var overdueCount = visTasks.filter(function (t) { return t.status === 'Прострочено'; }).length;
    var badge = document.getElementById('nav-overdue-badge');
    if (badge) {
      badge.textContent = String(overdueCount);
      badge.classList.toggle('hidden', overdueCount === 0);
    }

    var visDirs = getVisibleDirectives();
    var openDirs = visDirs.filter(function (d) { return d.status !== 'Виконано'; }).length;
    var dBadge = document.getElementById('nav-directives-badge');
    if (dBadge) {
      dBadge.textContent = String(openDirs);
      dBadge.classList.toggle('hidden', openDirs === 0);
    }

    var cBadge = document.getElementById('nav-clients-badge');
    if (cBadge) {
      var clientsCount = isServerClientsMode()
        ? (Number(state.clientsMeta && state.clientsMeta.totalClients) || 0)
        : (state.db.Clients || []).length;
      cBadge.textContent = String(clientsCount);
      cBadge.classList.toggle('hidden', clientsCount === 0);
    }
  }

  function populateMobileBureauSelect() {
    var sel = document.getElementById('mobile-bureau-select');
    if (!sel || !state.db) return;
    var html = '<option value="ALL">Усі 6 бюро Одеського відділу</option>';
    state.db.Bureaus.forEach(function (b) {
      html += '<option value="' + esc(b.id) + '"' + (state.filters.apptBureau === b.id ? ' selected' : '') + '>' + esc(b.short_name || b.name) + ' (' + esc(b.phone) + ')</option>';
    });
    sel.innerHTML = html;
  }

  function updateNakaz10SubbarActive(activeTab) {
    moduleHeaderState.nakaz10ActiveTab = activeTab || 'common';
    var subbarEl = document.getElementById('header-module-subbar');
    if (!subbarEl) return;
    subbarEl.querySelectorAll('[data-n10-tab]').forEach(function (btn) {
      var isAct = btn.getAttribute('data-n10-tab') === moduleHeaderState.nakaz10ActiveTab;
      btn.className = (btn.getAttribute('data-n10-tab') === 'profile' ? 'ml-auto ' : '') +
        'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-t border-b-2 font-label text-label-md whitespace-nowrap transition-colors duration-state-change ' +
        (isAct
          ? 'border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary bg-light-primary-tint/45 dark:bg-dark-primary-tint/45'
          : 'border-transparent text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface');
    });
  }

  function renderHeaderModuleControls(viewName) {
    var actionsEl = document.getElementById('header-module-actions');
    var subbarEl = document.getElementById('header-module-subbar');
    if (!actionsEl || !subbarEl) return;

    if (viewName === 'bvpd') {
      actionsEl.innerHTML =
        '<button type="button" data-bvpd-cmd="save-to-clients" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">' +
          '<span class="material-symbols-outlined text-[17px]">person_add</span>' +
          '<span class="hidden lg:inline">У Базу клієнтів</span>' +
        '</button>' +
        '<button type="button" data-bvpd-cmd="import-profile" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md">' +
          '<span class="material-symbols-outlined text-[17px]">upload_file</span>' +
          '<span class="hidden lg:inline">Імпорт профілю</span>' +
        '</button>' +
        '<button type="button" data-bvpd-cmd="export-profile" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md">' +
          '<span class="material-symbols-outlined text-[17px]">download</span>' +
          '<span class="hidden lg:inline">Експорт профілю</span>' +
        '</button>' +
        '<button type="button" data-bvpd-cmd="open-ai-settings" class="inline-flex items-center gap-1.5 px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md">' +
          '<span class="material-symbols-outlined text-[17px] text-light-primary dark:text-dark-primary">auto_awesome</span>' +
          '<span class="hidden lg:inline">Налаштування ШІ</span>' +
          '<span id="header-bvpd-ai-dot" class="w-2 h-2 rounded-full ' + (moduleHeaderState.bvpdHasAiKey ? 'bg-light-safe dark:bg-dark-safe' : 'bg-light-on-surface-variant/40 dark:bg-dark-on-surface-variant/40') + '"></span>' +
        '</button>' +
        '<button type="button" data-bvpd-cmd="clear-client-data" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-critical/40 dark:border-dark-critical/40 bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-critical dark:hover:border-dark-critical text-light-critical dark:text-dark-critical font-label text-label-md">' +
          '<span class="material-symbols-outlined text-[17px]">restart_alt</span>' +
          '<span class="hidden lg:inline">Скинути дані</span>' +
        '</button>';
      actionsEl.classList.remove('hidden');
      actionsEl.querySelectorAll('[data-bvpd-cmd]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          postMessageToEmbeddedModule({
            type: 'bpd:bvpd-action',
            action: btn.getAttribute('data-bvpd-cmd')
          });
        });
      });

      subbarEl.innerHTML = '';
      subbarEl.classList.add('hidden');
      return;
    }

    if (viewName === 'nakaz10') {
      actionsEl.innerHTML =
        '<button type="button" data-n10-cmd="sync-to-clients" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">' +
          '<span class="material-symbols-outlined text-[17px]">sync</span>' +
          '<span class="hidden lg:inline">Синхронізувати у Базу</span>' +
        '</button>' +
        '<button type="button" data-n10-cmd="open-cases" class="inline-flex items-center gap-1.5 px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md">' +
          '<span class="material-symbols-outlined text-[17px]">folder_open</span>' +
          '<span>Мої справи</span>' +
          '<span id="header-n10-cases-count" class="px-1.5 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-mono text-[11px] tabular-nums">' + esc(String(moduleHeaderState.nakaz10CasesCount || 0)) + '</span>' +
        '</button>' +
        '<button type="button" data-n10-cmd="new-case" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md">' +
          '<span class="material-symbols-outlined text-[17px]">note_add</span>' +
          '<span class="hidden lg:inline">Нова справа</span>' +
        '</button>' +
        '<button type="button" data-n10-cmd="export-json" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md">' +
          '<span class="material-symbols-outlined text-[17px]">download</span>' +
          '<span class="hidden lg:inline">Зберегти .json</span>' +
        '</button>' +
        '<button type="button" data-n10-cmd="import-json" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md">' +
          '<span class="material-symbols-outlined text-[17px]">folder_open</span>' +
          '<span class="hidden lg:inline">Відкрити .json</span>' +
        '</button>';
      actionsEl.classList.remove('hidden');
      actionsEl.querySelectorAll('[data-n10-cmd]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          postMessageToEmbeddedModule({
            type: 'bpd:nakaz10-action',
            action: btn.getAttribute('data-n10-cmd')
          });
        });
      });

      var tabs = [
        { id: 'common', label: '1. Спільні дані', icon: '' },
        { id: 'titul', label: '2. Титульний аркуш', icon: 'description' },
        { id: 'dodatok1', label: '3. Протокол', icon: '' },
        { id: 'dodatok2', label: '4. Акт', icon: '' },
        { id: 'dodatok3', label: '5. Анкета', icon: '' },
        { id: 'dodatok4', label: '6. Звіт', icon: '' },
        { id: 'profile', label: 'Профіль юриста та бюро', icon: 'apartment' }
      ];
      subbarEl.innerHTML =
        '<div class="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Розділи документації">' +
          tabs.map(function (t) {
            return (
              '<button type="button" role="tab" data-n10-tab="' + esc(t.id) + '">' +
                (t.icon ? '<span class="material-symbols-outlined text-[16px]">' + t.icon + '</span>' : '') +
                '<span>' + esc(t.label) + '</span>' +
              '</button>'
            );
          }).join('') +
        '</div>';
      subbarEl.classList.remove('hidden');
      updateNakaz10SubbarActive(moduleHeaderState.nakaz10ActiveTab || 'common');
      subbarEl.querySelectorAll('[data-n10-tab]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var tabId = btn.getAttribute('data-n10-tab');
          updateNakaz10SubbarActive(tabId);
          postMessageToEmbeddedModule({
            type: 'bpd:nakaz10-action',
            action: 'switch-tab',
            tab: tabId
          });
        });
      });
      return;
    }

    actionsEl.innerHTML = '';
    actionsEl.classList.add('hidden');
    subbarEl.innerHTML = '';
    subbarEl.classList.add('hidden');
  }

  function setActiveView(viewName, opts) {
    if (VALID_VIEWS.indexOf(viewName) === -1) viewName = 'home';
    var navOpts = opts || {};

    if (appUpdateState.available && !navOpts.skipAutoReload && !navOpts.fromPopState) {
      var alreadyReloadedVer = '';
      try { alreadyReloadedVer = sessionStorage.getItem(UPDATE_RELOAD_GUARD_KEY) || ''; } catch (e) {}
      var modalEl = document.getElementById('modal-root');
      var aoModalEl = document.getElementById('auth-order-modal-root');
      var noBlockingModal = (!modalEl || modalEl.classList.contains('hidden')) && (!aoModalEl || aoModalEl.classList.contains('hidden'));
      if (alreadyReloadedVer !== appUpdateState.remoteVersion && noBlockingModal) {
        var nextSub = viewName === 'clients' ? state.filters.clientsSubTab : '';
        syncUrlHash(viewName, nextSub, false);
        triggerSafeAppReload(appUpdateState.remoteVersion, viewName, nextSub);
        return;
      }
    }

    state.activeView = viewName;
    syncUrlHash(viewName, viewName === 'clients' ? state.filters.clientsSubTab : '', Boolean(navOpts.skipPushHistory));
    document.getElementById('mobile-more-sheet').classList.add('hidden');

    var isAdmNow = isAdmin();
    var homeTitle = isAdmNow ? 'Командний центр відділу · Усі 6 бюро' : 'Головна';
    var homeSubtitle = isAdmNow
      ? (formatUaLongDate(todayIso()) + ' · Оперативний моніторинг' + (!isPermanentAdmin(state.currentUser) ? ' · Режим В.о.' : ''))
      : (formatUaLongDate(todayIso()) + ' · ' + getBureauShortName(state.currentUser ? state.currentUser.bureau_id : 'DEPT'));

    var titles = {
      home: [homeTitle, homeSubtitle],
      dashboard: ['Огляд відділу', 'Оперативна панель · 6 підпорядкованих бюро · ' + formatUaLongDate(todayIso())],
      appointments: ['Запис на прийом', 'Інтерактивне табло попереднього запису · Повний робочий день 09:00 – 18:00'],
      clients: ['База клієнтів', 'Єдиний реєстр клієнтів відділу, справи БВПД та реквізити наказів'],
      tasks: ['Завдання з контрольними строками', 'Контроль виконання в АСКОД та КІАС · Автоматичний світлофор строків'],
      directives: ['Доручення керівництва', 'Реєстр доручень начальника Південного управління та начальника відділу'],
      ticket: ['Талон попереднього запису', 'Генерація офіційного талона на 1 аркуші (PDF, Word .docx, QR-код)'],
      analytics: ['Аналітика', 'Статистика прийому громадян, виконання завдань та навантаження по підрозділах'],
      kias: ['Аналітика КІАС', isAdmNow
        ? 'Офіційна статистика КІАС, аудит характеристик клієнтів та видів послуг, щомісячне оновлення'
        : 'Особистий контроль ваших справ у КІАС та виправлення помилок'],
      admin: ['Табель і Адміністрування', 'Матриця присутності, штатний розпис, довідник бюро, укриття, журнал дій та Telegram'],
      calculators: ['Юридичні калькулятори', 'Судовий збір (2026), процесуальні строки, ст. 625 ЦК та неустойка по аліментах (ст. 196 СК)'],
      directory: ['Довідник судів та органів', 'Суди, ДРАЦС, ЦНАП, ПФУ, ДПС, ДМС та органи опіки Одеси й області з автодоповненням у Досьє'],
      portal: [EMBEDDED_MODULES.portal.title, EMBEDDED_MODULES.portal.subtitle],
      analytics2026: [EMBEDDED_MODULES.analytics2026.title, EMBEDDED_MODULES.analytics2026.subtitle],
      bvpd: [EMBEDDED_MODULES.bvpd.title, EMBEDDED_MODULES.bvpd.subtitle],
      nakaz10: [EMBEDDED_MODULES.nakaz10.title, EMBEDDED_MODULES.nakaz10.subtitle]
    };

    var meta = titles[viewName] || titles.dashboard;
    document.getElementById('header-title').textContent = meta[0];
    var subEl = document.getElementById('header-subtitle');
    if (subEl) {
      subEl.textContent = meta[1] || '';
      subEl.classList.toggle('hidden', !meta[1]);
    }

    var quickBookBtn = document.getElementById('btn-quick-book');
    if (quickBookBtn) {
      quickBookBtn.style.display = (viewName === 'bvpd' || viewName === 'nakaz10') ? 'none' : '';
    }
    var mobileFabBtn = document.getElementById('mobile-fab');
    if (mobileFabBtn) {
      mobileFabBtn.style.display = EMBEDDED_MODULES[viewName] ? 'none' : '';
    }

    renderHeaderModuleControls(viewName);

    var mobBar = document.getElementById('mobile-bureau-bar');
    if (mobBar) {
      mobBar.classList.toggle('hidden', viewName !== 'appointments' && viewName !== 'dashboard');
    }

    document.querySelectorAll('.sidebar-nav-item').forEach(function (btn) {
      var active = btn.getAttribute('data-nav-view') === viewName;
      btn.className = 'sidebar-nav-item w-full flex items-center justify-start gap-gutter-sm px-gutter-sm py-1.5 rounded font-label text-[13px] leading-5 text-left transition-colors duration-state-change ' +
        (active
          ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint'
          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface');
    });

    document.querySelectorAll('.mobile-nav-item[data-nav-view]').forEach(function (btn) {
      var active = btn.getAttribute('data-nav-view') === viewName;
      btn.className = 'mobile-nav-item flex flex-col items-center justify-center gap-gutter-xs py-gutter-xs ' +
        (active ? 'text-light-primary dark:text-dark-primary' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant');
    });

    if (viewName !== 'clients') {
      closeClientsDrawer(false);
    }

    renderCurrentView();
  }

  function showToast(msg, type) {
    var container = document.getElementById('toast-container');
    if (!container) return;
    var colorClass = 'bg-light-safe-container dark:bg-dark-safe-container border-light-safe dark:border-dark-safe text-light-on-safe-container dark:text-dark-on-safe-container';
    var icon = 'check_circle';
    if (type === 'error') {
      colorClass = 'bg-light-critical-container dark:bg-dark-critical-container border-light-critical dark:border-dark-critical text-light-on-critical-container dark:text-dark-on-critical-container';
      icon = 'error';
    } else if (type === 'warning') {
      colorClass = 'bg-light-warning-container dark:bg-dark-warning-container border-light-warning dark:border-dark-warning text-light-on-warning-container dark:text-dark-on-warning-container';
      icon = 'warning';
    }

    var toast = document.createElement('div');
    toast.className = 'pointer-events-auto border rounded-md px-gutter-md py-gutter-sm flex items-start gap-gutter-sm shadow-sm ' + colorClass;
    toast.innerHTML =
      '<span class="material-symbols-outlined text-[18px] mt-0.5 shrink-0">' + icon + '</span>' +
      '<p class="font-label text-label-md flex-1">' + esc(msg) + '</p>';
    container.appendChild(toast);

    setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 4200);
  }

  function closeAuthOrderModal() {
    var root = document.getElementById('auth-order-modal-root');
    if (root) {
      root.classList.add('hidden');
      root.innerHTML = '';
    }
  }

  function openAuthOrderGeneratorModal(opts) {
    opts = opts || {};
    if (!isAdmin()) {
      showToast('Генерація наказу про уповноваження доступна лише адміністраторам та В.о. начальника відділу', 'warning');
      return;
    }
    var client = opts.client;
    var clientCase = opts.clientCase || null;
    var liveDraft = opts.liveDraft || null;
    var targetAuthId = opts.targetAuthId || '__PRIMARY_AUTH__';
    if (!client) {
      showToast('Не вказано картку клієнта', 'warning');
      return;
    }
    var effectiveAssigned = (liveDraft && liveDraft.assigned_type) || (clientCase && clientCase.assigned_type) || 'Працівник';
    if (effectiveAssigned === 'Адвокат') {
      showToast('Для справ із призначеним адвокатом формується Доручення, а не наказ УПП', 'warning');
      return;
    }
    if (!global.AuthOrderGenerator) {
      showToast('Модуль генерації наказу УПП не завантажено', 'error');
      return;
    }

    var src = Object.assign({}, clientCase || {}, liveDraft || {});
    var initBur = '';
    var initStf = '';
    if (targetAuthId === '__PRIMARY_AUTH__') {
      initBur = String(src.auth_bureau_id || '');
      initStf = String(src.auth_staff_id || '');
      if (!initBur && !initStf && src.status !== 'Замінено' && (src.bureau_id || src.staff_id)) {
        initBur = String(src.bureau_id || '');
        initStf = String(src.staff_id || '');
      }
    } else {
      var targetDoc = Array.isArray(src.extra_orders)
        ? src.extra_orders.find(function (d) { return d && d.id === targetAuthId; })
        : null;
      if (targetDoc) {
        initBur = String(targetDoc.bureau_id || '');
        initStf = String(targetDoc.staff_id || '');
      }
    }
    if (initStf && !isStaffCompatibleWithBureau(initStf, initBur)) {
      initStf = '';
    }

    var savedSigner = 'Сергій МЕРЗЛЯКОВ';
    try {
      var storedSigner = localStorage.getItem('bpd_auth_order_signer_v1');
      if (storedSigner && global.AuthOrderGenerator.SIGNERS[storedSigner]) {
        savedSigner = storedSigner;
      }
    } catch (e) {}

    var initGrantNum = String(src.grant_order_num || '').trim();
    var initGrantDate = String(src.grant_order_date || '').trim();
    var initActionPhrase = global.AuthOrderGenerator.buildServiceAndCasePhrase(src.service_type || '', src.case_title || '');
    var initClientFullDative = String(client.full_name || '').trim();
    var initClientInitialsDative = global.AuthOrderGenerator.formatInitialsDative(initClientFullDative);

    var root = document.getElementById('auth-order-modal-root');
    if (!root) return;

    var signerOptionsHtml = Object.keys(global.AuthOrderGenerator.SIGNERS).map(function (key) {
      var lbl = key === 'Сергій МЕРЗЛЯКОВ' ? 'Сергій МЕРЗЛЯКОВ (Начальник управління)' : 'Сергій КУДРЯВЦЕВ (Заступник начальника)';
      return '<option value="' + esc(key) + '"' + (savedSigner === key ? ' selected' : '') + '>' + esc(lbl) + '</option>';
    }).join('');

    root.innerHTML =
      '<div class="w-full max-w-5xl bg-light-surface dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline rounded-md overflow-hidden my-auto flex flex-col max-h-[92vh]">' +
        '<div class="px-gutter-lg py-gutter-md border-b border-light-outline dark:border-dark-outline flex items-center justify-between gap-gutter-sm shrink-0">' +
          '<div class="min-w-0">' +
            '<h2 class="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">Генератор наказу про уповноваження працівника (УПП)</h2>' +
            '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">Клієнт: <strong>' + esc(client.full_name) + '</strong>' + (src.kias_number ? (' · КІАС ' + esc(src.kias_number)) : '') + '</p>' +
          '</div>' +
          '<button type="button" id="ao-close-x" aria-label="Закрити вікно" class="w-8 h-8 rounded border border-light-outline dark:border-dark-outline flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">' +
            '<span class="material-symbols-outlined text-[18px]">close</span>' +
          '</button>' +
        '</div>' +

        '<div class="p-gutter-lg overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg flex-1">' +
          '<div class="lg:col-span-5 flex flex-col gap-gutter-sm">' +
            '<div id="ao-err" class="hidden p-gutter-xs rounded bg-light-critical-container dark:bg-dark-critical-container border border-light-critical dark:border-dark-critical text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-md"></div>' +
            '<div id="ao-grant-warn" class="' + ((initGrantNum && initGrantDate) ? 'hidden ' : '') + 'p-gutter-xs rounded bg-light-warning-container dark:bg-dark-warning-container border border-light-warning dark:border-dark-warning text-light-on-warning-container dark:text-dark-on-warning-container font-body text-body-sm">' +
              'Реквізити наказу про надання БВПД ще не повністю заповнені — за потреби допишіть їх нижче перед завантаженням.' +
            '</div>' +

            '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-gutter-sm">' +
              '<div class="flex flex-col gap-1">' +
                '<label class="font-label text-label-sm" for="ao-bureau">Підрозділ *</label>' +
                '<select id="ao-bureau" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
                  buildCaseUnitOptions(initBur) +
                '</select>' +
              '</div>' +
              '<div class="flex flex-col gap-1">' +
                '<label class="font-label text-label-sm" for="ao-staff">Уповноважений працівник *</label>' +
                '<select id="ao-staff" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
                  buildCaseStaffOptions(initStf, initBur) +
                '</select>' +
              '</div>' +
            '</div>' +

            '<div class="flex flex-col gap-1">' +
              '<label class="font-label text-label-sm" for="ao-signer">Підписант наказу</label>' +
              '<select id="ao-signer" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
                signerOptionsHtml +
              '</select>' +
            '</div>' +

            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
              '<div class="flex flex-col gap-1">' +
                '<label class="font-label text-label-sm" for="ao-grant-num">№ наказу про надання БВПД</label>' +
                '<input id="ao-grant-num" type="text" value="' + esc(initGrantNum) + '" placeholder="Напр. Н-БВПД/013/02-07/99" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-sm">' +
              '</div>' +
              '<div class="flex flex-col gap-1">' +
                '<label class="font-label text-label-sm" for="ao-grant-date">Дата наказу БВПД (дд.мм.рррр)</label>' +
                '<input id="ao-grant-date" type="text" inputmode="numeric" maxlength="10" value="' + esc(initGrantDate) + '" placeholder="дд.мм.рррр" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-sm">' +
              '</div>' +
            '</div>' +

            '<div class="flex flex-col gap-1">' +
              '<div class="flex items-center justify-between gap-2">' +
                '<label class="font-label text-label-sm" for="ao-client-dative">ПІБ клієнта (давальний відмінок — Кому?)</label>' +
                '<span id="ao-decline-status" class="font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant"></span>' +
              '</div>' +
              '<input id="ao-client-dative" type="text" value="' + esc(initClientFullDative) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
            '</div>' +

            '<div class="flex flex-col gap-1">' +
              '<label class="font-label text-label-sm" for="ao-client-initials">Ініціали та прізвище клієнта (у заголовку)</label>' +
              '<input id="ao-client-initials" type="text" value="' + esc(initClientInitialsDative) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
            '</div>' +

            '<div class="flex flex-col gap-1">' +
              '<label class="font-label text-label-sm" for="ao-action-phrase">Вид послуги та суть справи (у п. 1)</label>' +
              '<textarea id="ao-action-phrase" rows="2" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-sm">' + esc(initActionPhrase) + '</textarea>' +
            '</div>' +

            '<div class="flex flex-col gap-1">' +
              '<label class="font-label text-label-sm" for="ao-staff-phrase">Формулювання працівника у п. 1 (знахідний відмінок)</label>' +
              '<textarea id="ao-staff-phrase" rows="3" placeholder="Оберіть підрозділ і працівника вище..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-sm"></textarea>' +
              '<p class="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Дата і № наказу УПП в шапці завжди залишаються порожніми під реєстрацію. Контроль виконання — Туровський І. С.</p>' +
            '</div>' +
          '</div>' +

          '<div class="lg:col-span-7 flex flex-col gap-2 min-h-[380px]">' +
            '<div class="flex items-center justify-between gap-2">' +
              '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Попередній перегляд документа (A4 · Times New Roman)</span>' +
              '<span class="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">від __________________ · № _________</span>' +
            '</div>' +
            '<div id="ao-preview-wrap" class="flex-1 overflow-y-auto rounded border border-light-outline dark:border-dark-outline bg-slate-200/70 dark:bg-slate-900/70 p-3 max-h-[65vh]"></div>' +
          '</div>' +
        '</div>' +

        '<div class="px-gutter-lg py-gutter-sm border-t border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-gutter-sm shrink-0 bg-light-surface-variant/40 dark:bg-dark-surface-variant/40">' +
          '<p class="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">При завантаженні .DOCX вибрані Підрозділ і Працівник автоматично збережуться у справу («Чинний виконавець» з\'явиться лише після внесення №/дати наказу).</p>' +
          '<div class="flex items-center gap-gutter-sm ml-auto">' +
            '<button type="button" id="ao-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Закрити</button>' +
            '<button type="button" id="ao-download" class="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">' +
              '<span class="material-symbols-outlined text-[18px]">download</span><span>Завантажити .DOCX</span>' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    root.classList.remove('hidden');

    var burSel = document.getElementById('ao-bureau');
    var stfSel = document.getElementById('ao-staff');
    var signerSel = document.getElementById('ao-signer');
    var grantNumEl = document.getElementById('ao-grant-num');
    var grantDateEl = document.getElementById('ao-grant-date');
    var grantWarnEl = document.getElementById('ao-grant-warn');
    var clientDativeEl = document.getElementById('ao-client-dative');
    var clientInitialsEl = document.getElementById('ao-client-initials');
    var declineStatusEl = document.getElementById('ao-decline-status');
    var actionPhraseEl = document.getElementById('ao-action-phrase');
    var staffPhraseEl = document.getElementById('ao-staff-phrase');
    var previewWrapEl = document.getElementById('ao-preview-wrap');
    var errEl = document.getElementById('ao-err');
    var dlBtn = document.getElementById('ao-download');

    attachUaDateMask(grantDateEl);

    var dativeEditedManually = false;
    var initialsEditedManually = false;
    var staffPhraseEditedManually = false;

    function collectOrderData() {
      var stId = stfSel ? stfSel.value : '';
      var stObj = stId ? getStaffById(stId) : null;
      return {
        bureauId: burSel ? burSel.value : '',
        staffId: stId,
        staffName: stObj ? stObj.full_name : '',
        clientName: client.full_name || '',
        kiasNumber: src.kias_number || '',
        signerName: signerSel ? signerSel.value : 'Сергій МЕРЗЛЯКОВ',
        grantOrderNum: grantNumEl ? grantNumEl.value : '',
        grantOrderDate: grantDateEl ? grantDateEl.value : '',
        clientFullDative: clientDativeEl ? clientDativeEl.value : '',
        clientInitialsDative: clientInitialsEl ? clientInitialsEl.value : '',
        serviceAndCasePhrase: actionPhraseEl ? actionPhraseEl.value : '',
        staffAccusativePhrase: staffPhraseEl ? staffPhraseEl.value : ''
      };
    }

    function refreshPreview() {
      if (!previewWrapEl) return;
      previewWrapEl.innerHTML = global.AuthOrderGenerator.buildPreviewHtml(collectOrderData());
      if (grantWarnEl) {
        var hasGrant = Boolean(String(grantNumEl.value || '').trim() && String(grantDateEl.value || '').trim());
        grantWarnEl.classList.toggle('hidden', hasGrant);
      }
    }

    function refreshStaffAccusativePhrase() {
      var stId = stfSel ? stfSel.value : '';
      var burId = burSel ? burSel.value : '';
      var stObj = stId ? getStaffById(stId) : null;
      var burObj = (burId && burId !== 'DEPT') ? getBureauById(burId) : null;
      if (!stObj) {
        if (!staffPhraseEditedManually && staffPhraseEl) staffPhraseEl.value = '';
        refreshPreview();
        return;
      }
      global.AuthOrderGenerator.buildStaffAccusativePhrase(stObj, burObj).then(function (phrase) {
        if (!staffPhraseEditedManually && staffPhraseEl) {
          staffPhraseEl.value = phrase;
        }
        refreshPreview();
      });
    }

    if (burSel && stfSel) {
      burSel.addEventListener('change', function () {
        var curSt = stfSel.value;
        if (!isStaffCompatibleWithBureau(curSt, burSel.value)) {
          curSt = '';
        }
        stfSel.innerHTML = buildCaseStaffOptions(curSt, burSel.value);
        staffPhraseEditedManually = false;
        if (errEl) errEl.classList.add('hidden');
        refreshStaffAccusativePhrase();
      });
      stfSel.addEventListener('change', function () {
        staffPhraseEditedManually = false;
        if (errEl) errEl.classList.add('hidden');
        refreshStaffAccusativePhrase();
      });
    }

    if (signerSel) {
      signerSel.addEventListener('change', function () {
        try { localStorage.setItem('bpd_auth_order_signer_v1', signerSel.value); } catch (e) {}
        refreshPreview();
      });
    }
    if (grantNumEl) grantNumEl.addEventListener('input', refreshPreview);
    if (grantDateEl) grantDateEl.addEventListener('input', refreshPreview);
    if (actionPhraseEl) actionPhraseEl.addEventListener('input', refreshPreview);
    if (staffPhraseEl) {
      staffPhraseEl.addEventListener('input', function () {
        staffPhraseEditedManually = true;
        refreshPreview();
      });
    }
    if (clientDativeEl) {
      clientDativeEl.addEventListener('input', function () {
        dativeEditedManually = true;
        if (!initialsEditedManually && clientInitialsEl) {
          clientInitialsEl.value = global.AuthOrderGenerator.formatInitialsDative(clientDativeEl.value);
        }
        refreshPreview();
      });
    }
    if (clientInitialsEl) {
      clientInitialsEl.addEventListener('input', function () {
        initialsEditedManually = true;
        refreshPreview();
      });
    }

    document.getElementById('ao-close-x').addEventListener('click', closeAuthOrderModal);
    document.getElementById('ao-cancel').addEventListener('click', closeAuthOrderModal);

    if (dlBtn) {
      dlBtn.addEventListener('click', function () {
        var data = collectOrderData();
        if (!data.bureauId || !data.staffId || !isStaffCompatibleWithBureau(data.staffId, data.bureauId)) {
          errEl.textContent = 'Оберіть підрозділ та уповноваженого працівника цього підрозділу.';
          errEl.classList.remove('hidden');
          return;
        }
        if (errEl) errEl.classList.add('hidden');
        dlBtn.disabled = true;

        global.AuthOrderGenerator.downloadDocx(data)
          .then(function (fileName) {
            try { localStorage.setItem('bpd_auth_order_signer_v1', data.signerName); } catch (e) {}

            if (typeof opts.onStaffApplied === 'function') {
              opts.onStaffApplied(data.bureauId, data.staffId);
            }

            if (clientCase && clientCase.id) {
              var cvd = state.clientsViewData || {};
              var liveRec = (cvd.drawerCase && cvd.drawerCase.id === clientCase.id ? cvd.drawerCase : null) ||
                (cvd.drawerClientCases || []).find(function (cc) { return cc.id === clientCase.id; }) ||
                (cvd.casesItems || []).find(function (cc) { return cc.id === clientCase.id; }) ||
                (state.db && state.db.ClientCases || []).find(function (cc) { return cc.id === clientCase.id; }) ||
                clientCase;
              if (liveRec) {
                if (targetAuthId === '__PRIMARY_AUTH__') {
                  liveRec.auth_bureau_id = data.bureauId;
                  liveRec.auth_staff_id = data.staffId;
                } else {
                  var extras = parseCaseExtraOrders(liveRec);
                  extras.forEach(function (doc) {
                    if (doc && doc.id === targetAuthId) {
                      doc.bureau_id = data.bureauId;
                      doc.staff_id = data.staffId;
                    }
                  });
                  liveRec.extra_orders = extras;
                  liveRec.extra_orders_json = JSON.stringify(extras);
                }
                var updatedChron = getCaseChronology(liveRec);
                liveRec.bureau_id = updatedChron.effectiveBureauId;
                liveRec.staff_id = updatedChron.effectiveStaffId;
                liveRec.updated_at = new Date().toISOString().slice(0, 19);
                saveDbToCache();
                var syncP = syncMutationToCloud('update', 'ClientCases', { record: liveRec });
                if (isServerClientsMode()) {
                  refreshServerClientsAfterMutation({ savedCase: liveRec });
                  Promise.resolve(syncP).then(function () { fetchClientsMeta(); });
                } else {
                  var mainModal = document.getElementById('modal-root');
                  if (!mainModal || mainModal.classList.contains('hidden')) {
                    renderCurrentView();
                  }
                }
              }
            }

            showToast('Наказ УПП «' + fileName + '» сформовано; підрозділ і працівника збережено у справі', 'safe');
          })
          .catch(function (err) {
            errEl.textContent = 'Помилка генерації .DOCX: ' + (err && err.message ? err.message : String(err));
            errEl.classList.remove('hidden');
          })
          .finally(function () {
            dlBtn.disabled = false;
          });
      });
    }

    refreshStaffAccusativePhrase();
    refreshPreview();

    if (client.full_name && declineStatusEl) {
      declineStatusEl.textContent = 'Відмінювання ПІБ...';
      global.AuthOrderGenerator.declineName(client.full_name, 'dative').then(function (datName) {
        if (declineStatusEl) declineStatusEl.textContent = '';
        if (!dativeEditedManually && datName && clientDativeEl) {
          clientDativeEl.value = datName;
          if (!initialsEditedManually && clientInitialsEl) {
            clientInitialsEl.value = global.AuthOrderGenerator.formatInitialsDative(datName);
          }
          refreshPreview();
        }
      });
    }
  }

  function openModal(title, bodyHtml, maxWidthClass) {
    var root = document.getElementById('modal-root');
    if (!root) return;
    root.innerHTML =
      '<div class="w-full ' + (maxWidthClass || 'max-w-xl') + ' bg-light-surface dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline rounded-md overflow-hidden my-auto">' +
        '<div class="px-gutter-lg py-gutter-md border-b border-light-outline dark:border-dark-outline flex items-center justify-between gap-gutter-sm">' +
          '<h2 class="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">' + esc(title) + '</h2>' +
          '<button type="button" id="modal-close-x" aria-label="Закрити вікно" class="w-8 h-8 rounded border border-light-outline dark:border-dark-outline flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
            '<span class="material-symbols-outlined text-[18px]">close</span>' +
          '</button>' +
        '</div>' +
        '<div class="p-gutter-lg max-h-[80vh] overflow-y-auto">' + bodyHtml + '</div>' +
      '</div>';
    root.classList.remove('hidden');
    document.getElementById('modal-close-x').addEventListener('click', closeModal);
  }

  function closeModal() {
    var root = document.getElementById('modal-root');
    if (root) {
      root.classList.add('hidden');
      root.innerHTML = '';
    }
  }

  // ==================== ГОЛОВНИЙ РЕНДЕРЕР ВКЛАДОК ====================
  function renderEmbeddedModuleView(container, viewName) {
    var mod = EMBEDDED_MODULES[viewName];
    if (!mod) return;

    syncActiveContextToStorage();
    var isDark = document.documentElement.classList.contains('dark');
    syncThemeKeys(isDark);

    var frameSrc = mod.src + (CURRENT_APP_VERSION ? ((mod.src.indexOf('?') !== -1 ? '&v=' : '?v=') + encodeURIComponent(CURRENT_APP_VERSION)) : '');
    container.innerHTML =
      '<div class="module-embed-wrap' + (viewName === 'nakaz10' ? ' has-subbar' : '') + '">' +
        '<iframe id="module-embed-iframe" src="' + esc(frameSrc) + '" title="' + esc(mod.title) + '" class="module-embed-frame border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface"></iframe>' +
      '</div>';

    var frame = document.getElementById('module-embed-iframe');
    if (frame) {
      frame.addEventListener('load', function () {
        var darkNow = document.documentElement.classList.contains('dark');
        postMessageToEmbeddedModule({ type: 'bpd:theme', theme: darkNow ? 'dark' : 'light' });
        var ctxPayload = buildActiveContextPayload();
        if (ctxPayload) {
          postMessageToEmbeddedModule({ type: 'bpd:context', payload: ctxPayload });
        }
        try {
          var rawHandoff = sessionStorage.getItem('bpd_handoff_client_v1');
          if (rawHandoff && (viewName === 'bvpd' || viewName === 'nakaz10')) {
            var parsedHandoff = JSON.parse(rawHandoff);
            if (parsedHandoff && (!parsedHandoff.ts || (Date.now() - parsedHandoff.ts) < 300000)) {
              postMessageToEmbeddedModule({ type: 'bpd:prefill-client', payload: parsedHandoff });
            }
          }
        } catch (e) {}
      });
    }
  }

  function renderCurrentView() {
    recalculateDeadlines(Boolean(getApiUrl()));
    updateNavBadges();
    var container = document.getElementById('main-view-container');
    if (!container) return;

    var isEmbed = Boolean(EMBEDDED_MODULES[state.activeView]);
    container.className = isEmbed
      ? 'flex-1 p-gutter-sm md:p-gutter-md max-w-none w-full mx-auto flex flex-col gap-gutter-sm'
      : 'flex-1 p-gutter-md md:p-gutter-lg max-w-7xl w-full mx-auto flex flex-col gap-gutter-lg';

    if (isEmbed) {
      renderEmbeddedModuleView(container, state.activeView);
      return;
    }

    if (state.activeView === 'home') renderHomeView(container);
    else if (state.activeView === 'dashboard') renderDashboardView(container);
    else if (state.activeView === 'appointments') renderAppointmentsView(container);
    else if (state.activeView === 'clients') renderClientsView(container);
    else if (state.activeView === 'tasks') renderTasksView(container);
    else if (state.activeView === 'directives') renderDirectivesView(container);
    else if (state.activeView === 'ticket') renderTicketView(container);
    else if (state.activeView === 'analytics') renderAnalyticsView(container);
    else if (state.activeView === 'kias' && global.KiasAnalytics) {
      global.KiasAnalytics.renderView(container, {
        esc: esc,
        showToast: showToast,
        openModal: openModal,
        closeModal: closeModal,
        isAdmin: isAdmin,
        getCurrentUser: function () { return state.currentUser; },
        getStaffList: function () { return (state.db && state.db.Staff) || []; },
        getApiBase: getApiBase,
        apiGetJson: apiGetJson,
        apiPostJson: apiPostJson
      });
    }
    else if (state.activeView === 'admin') renderAdminView(container);
    else if (state.activeView === 'calculators' && global.LegalCalculators) {
      global.LegalCalculators.renderView(container, {
        esc: esc,
        showToast: showToast,
        getStaffName: function () { return state.currentUser ? state.currentUser.full_name : ''; }
      });
    } else if (state.activeView === 'directory' && global.LegalDirectory) {
      global.LegalDirectory.renderView(container, {
        esc: esc,
        showToast: showToast,
        openModal: openModal,
        closeModal: closeModal,
        isAdmin: isAdmin,
        getOrgs: function () { return (state.db && state.db.DirectoryOrgs) || []; },
        saveOrg: function (orgPayload, isEdit) {
          if (!state.db.DirectoryOrgs) state.db.DirectoryOrgs = [];
          var nowIso = new Date().toISOString().slice(0, 19);
          var saved = Object.assign({}, orgPayload, {
            id: isEdit && orgPayload.id ? orgPayload.id : genId('ORG'),
            updated_at: nowIso
          });
          if (isEdit) {
            var idx = state.db.DirectoryOrgs.findIndex(function (x) { return x.id === saved.id; });
            if (idx !== -1) state.db.DirectoryOrgs[idx] = saved;
            else state.db.DirectoryOrgs.unshift(saved);
          } else {
            state.db.DirectoryOrgs.unshift(saved);
          }
          saveDbToCache();
          syncActiveContextToStorage();
          syncMutationToCloud(isEdit ? 'update' : 'create', 'DirectoryOrgs', { record: saved });
          showToast(isEdit ? 'Реквізити установи оновлено' : 'Установу додано до довідника', 'safe');
          return Promise.resolve(saved);
        },
        deleteOrg: function (orgId) {
          state.db.DirectoryOrgs = (state.db.DirectoryOrgs || []).filter(function (x) { return x.id !== orgId; });
          saveDbToCache();
          syncActiveContextToStorage();
          syncMutationToCloud('delete', 'DirectoryOrgs', { id: orgId });
          showToast('Установу видалено з довідника', 'safe');
          return Promise.resolve(true);
        }
      });
    }
  }

  // ==================== МОДУЛЬ 2.5: БАЗА КЛІЄНТІВ ТА СПРАВИ БВПД ====================
  function buildCaseUnitOptions(selectedUnitId) {
    var html = '<option value="">— Оберіть підрозділ —</option>';
    var hasDept = ((state.db && state.db.Bureaus) || []).some(function (b) { return b.id === 'DEPT'; });
    if (!hasDept) {
      html += '<option value="DEPT"' + (selectedUnitId === 'DEPT' ? ' selected' : '') + '>Одеський відділ</option>';
    }
    ((state.db && state.db.Bureaus) || []).forEach(function (b) {
      html += '<option value="' + esc(b.id) + '"' + (selectedUnitId === b.id ? ' selected' : '') + '>' +
        esc(b.short_name || b.name) +
      '</option>';
    });
    return html;
  }

  function buildCaseStaffOptions(selectedStaffId, bureauFilterId) {
    if (!bureauFilterId) {
      return '<option value="">— Спочатку оберіть підрозділ —</option>';
    }
    var allStaff = (state.db && state.db.Staff) || [];
    var filteredStaff = allStaff.filter(function (s) {
      if (s.bureau_id !== bureauFilterId) return false;
      return s.is_active !== false || s.id === selectedStaffId;
    });
    var html = '<option value="">— Оберіть працівника —</option>';
    filteredStaff.forEach(function (s) {
      html += '<option value="' + esc(s.id) + '"' + (selectedStaffId === s.id ? ' selected' : '') + '>' +
        esc(s.full_name) + ' (' + esc(getBureauShortName(s.bureau_id)) + ')' +
        '</option>';
    });
    return html;
  }

  function isStaffCompatibleWithBureau(staffId, bureauId) {
    if (!staffId) return true;
    if (!bureauId) return false;
    var st = getStaffById(staffId);
    if (!st) return false;
    return st.bureau_id === bureauId;
  }

  function hasAuthOrderRequisites(entry) {
    if (!entry) return false;
    return Boolean(String(entry.num || '').trim() || String(entry.date || '').trim());
  }

  function isAuthEntryCompleteExecutor(entry, assignedType) {
    if (!hasAuthOrderRequisites(entry)) return false;
    if (assignedType === 'Адвокат') {
      return Boolean(String(entry.lawyer_name || '').trim());
    }
    if (!entry.bureau_id || !entry.staff_id) return false;
    var st = getStaffById(entry.staff_id);
    return Boolean(st && st.bureau_id === entry.bureau_id);
  }

  function computeCaseChronology(primaryAuth, extraDocs, assignedType) {
    var mode = assignedType === 'Адвокат' ? 'Адвокат' : 'Працівник';
    var isLawyerMode = mode === 'Адвокат';
    var pAuth = {
      id: '__PRIMARY_AUTH__',
      orderNo: 2,
      label: isLawyerMode ? '2. Доручення' : '2. Наказ про уповноваження працівника',
      num: String((primaryAuth && primaryAuth.num) || ''),
      date: String((primaryAuth && primaryAuth.date) || ''),
      bureau_id: isLawyerMode ? '' : String((primaryAuth && primaryAuth.bureau_id) || ''),
      staff_id: isLawyerMode ? '' : String((primaryAuth && primaryAuth.staff_id) || ''),
      lawyer_name: isLawyerMode ? String((primaryAuth && primaryAuth.lawyer_name) || '').trim() : ''
    };

    var authEntries = [pAuth];
    var authById = {};
    authById[pAuth.id] = pAuth;
    var activeAuth = hasAuthOrderRequisites(pAuth) ? pAuth : null;
    var lastAuthEntry = pAuth;
    var replacedAuthIds = {};
    var lastEventType = hasAuthOrderRequisites(pAuth) ? 'auth' : 'none';
    var hasTerminateWithRequisites = false;

    (extraDocs || []).forEach(function (doc, idx) {
      if (!doc || typeof doc !== 'object') return;
      if (doc.type === 'replace') {
        var hasReplaceReq = Boolean(String(doc.num || '').trim() || String(doc.date || '').trim());
        if (hasReplaceReq) {
          if (activeAuth) {
            replacedAuthIds[activeAuth.id] = true;
          } else if (lastAuthEntry && hasAuthOrderRequisites(lastAuthEntry)) {
            replacedAuthIds[lastAuthEntry.id] = true;
          }
          activeAuth = null;
          lastEventType = 'replace';
        }
      } else if (doc.type === 'auth') {
        var entry = {
          id: String(doc.id || ('ORD_AUTH_' + idx)),
          orderNo: idx + 3,
          label: (idx + 3) + '. ' + (isLawyerMode ? 'Доручення' : 'Наказ про уповноваження'),
          num: String(doc.num || ''),
          date: String(doc.date || ''),
          bureau_id: isLawyerMode ? '' : String(doc.bureau_id || ''),
          staff_id: isLawyerMode ? '' : String(doc.staff_id || ''),
          lawyer_name: isLawyerMode ? String(doc.lawyer_name || '').trim() : ''
        };
        authEntries.push(entry);
        authById[entry.id] = entry;
        lastAuthEntry = entry;
        if (hasAuthOrderRequisites(entry)) {
          activeAuth = entry;
          lastEventType = 'auth';
        }
      } else if (doc.type === 'terminate') {
        if (String(doc.num || '').trim() && String(doc.date || '').trim()) {
          hasTerminateWithRequisites = true;
          activeAuth = null;
        }
      }
    });

    var effectivePoa = null;
    if (!isLawyerMode && activeAuth) {
      var fallbackPoa = null;
      (extraDocs || []).forEach(function (doc) {
        if (doc && doc.type === 'poa' && String(doc.linked_auth_id || '') === activeAuth.id) {
          fallbackPoa = doc;
          if (String(doc.num || '').trim() || String(doc.date || '').trim()) {
            effectivePoa = doc;
          }
        }
      });
      if (!effectivePoa) effectivePoa = fallbackPoa;
    }

    var hasValidActiveExecutor = Boolean(activeAuth && isAuthEntryCompleteExecutor(activeAuth, mode));

    return {
      assignedType: mode,
      authEntries: authEntries,
      authById: authById,
      replacedAuthIds: replacedAuthIds,
      activeAuth: activeAuth,
      hasValidActiveExecutor: hasValidActiveExecutor,
      lastEventType: lastEventType,
      hasTerminateWithRequisites: hasTerminateWithRequisites,
      effectiveBureauId: (!isLawyerMode && hasValidActiveExecutor) ? activeAuth.bureau_id : '',
      effectiveStaffId: (!isLawyerMode && hasValidActiveExecutor) ? activeAuth.staff_id : '',
      effectiveLawyerName: (isLawyerMode && hasValidActiveExecutor) ? activeAuth.lawyer_name : '',
      effectiveAuthNum: activeAuth ? activeAuth.num : '',
      effectiveAuthDate: activeAuth ? activeAuth.date : '',
      effectivePoa: effectivePoa,
      autoStatus: hasTerminateWithRequisites ? 'Припинено' : (lastEventType === 'replace' ? 'Замінено' : null)
    };
  }

  function formatAuthBindingLabel(entry, isReplaced) {
    if (!entry) return 'Не прив\'язано';
    var st = entry.staff_id ? getStaffById(entry.staff_id) : null;
    var burLbl = entry.bureau_id ? getBureauShortName(entry.bureau_id) : '';
    var parts = ['#' + entry.orderNo];
    parts.push(String(entry.num || '').trim() ? ('№ ' + String(entry.num).trim()) : 'без №');
    if (st) parts.push(shortName(st.full_name));
    else parts.push('працівник не вибраний');
    if (burLbl) parts.push('(' + burLbl + ')');
    if (isReplaced) parts.push('[Замінено]');
    return parts.join(' · ');
  }

  function getCaseChronology(cc) {
    if (!cc) return computeCaseChronology({}, [], 'Працівник');
    var extra = parseCaseExtraOrders(cc);
    var assignedType = normalizeCaseAssignedType(cc.assigned_type);
    if (assignedType === 'Повернення' || assignedType === 'Відмова') {
      return computeCaseChronology({ num: '', date: '', bureau_id: '', staff_id: '', lawyer_name: '' }, [], assignedType);
    }
    var pBur = (assignedType !== 'Адвокат')
      ? ((cc.auth_bureau_id !== undefined && cc.auth_bureau_id !== '')
          ? cc.auth_bureau_id
          : ((cc.status !== 'Замінено' && cc.bureau_id) ? cc.bureau_id : ''))
      : '';
    var pStf = (assignedType !== 'Адвокат')
      ? ((cc.auth_staff_id !== undefined && cc.auth_staff_id !== '')
          ? cc.auth_staff_id
          : ((cc.status !== 'Замінено' && cc.staff_id) ? cc.staff_id : ''))
      : '';
    var pLawyer = assignedType === 'Адвокат' ? (cc.auth_lawyer_name || cc.lawyer_name || '') : '';
    return computeCaseChronology({
      num: cc.auth_order_num || '',
      date: cc.auth_order_date || '',
      bureau_id: pBur,
      staff_id: pStf,
      lawyer_name: pLawyer
    }, extra, assignedType);
  }

  function getClientCasesList(clientId) {
    return ((state.db && state.db.ClientCases) || [])
      .filter(function (cc) { return cc.client_id === clientId; })
      .sort(function (a, b) {
        return String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''));
      });
  }

  function getCaseStatusBadgeClass(status) {
    if (status === 'Активна') return 'bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container border-light-safe/30 dark:border-dark-safe/30';
    if (status === 'Замінено' || status === 'Повернуто') return 'bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container border-light-warning/30 dark:border-dark-warning/30';
    if (status === 'Припинено' || status === 'Відмова') return 'bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container border-light-critical/30 dark:border-dark-critical/30';
    return 'bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant border-light-outline dark:border-dark-outline';
  }

  function formatOrderMeta(num, dateStr) {
    var n = String(num || '').trim();
    var d = String(dateStr || '').trim();
    if (!n && !d) return '<span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Не внесено</span>';
    return '<span class="font-mono font-semibold tabular-nums text-light-on-surface dark:text-dark-on-surface">' +
      (n ? ('№ ' + esc(n)) : '№ —') +
      (d ? (' від ' + esc(d)) : '') +
      '</span>';
  }

  var LEGACY_CLIENT_CATEGORY_MAP = {
    'Малозабезпечена особа': 'п. 1 - Малозабезпечені особи',
    'Особа з інвалідністю': 'п. 1 - Особи з інвалідністю',
    'Внутрішньо переміщена особа (ВПО)': 'п. 14 – Внутрішньо переміщені особи (ВПО)',
    'Ветеран війни / УБД': "п. 17 – Ветерани війни та сім'ї загиблих",
    "Член сім'ї загиблого (померлого) Захисника/Захисниці": "п. 17 – Ветерани війни та сім'ї загиблих",
    'Дитина / законний представник дитини': 'п. 2 – Діти',
    'Постраждала особа від домашнього насильства': 'п. 22 – Постраждалі від домашнього насильства'
  };
  var UK_COLLATOR = (typeof Intl !== 'undefined' && Intl.Collator) ? new Intl.Collator('uk') : null;

  function normalizeClientCategory(val) {
    var s = String(val || '').trim();
    if (!s) return '';
    return Object.prototype.hasOwnProperty.call(LEGACY_CLIENT_CATEGORY_MAP, s) ? LEGACY_CLIENT_CATEGORY_MAP[s] : s;
  }

  function getExtraDocTypeLabel(docType, assignedType) {
    if (docType === 'auth') return assignedType === 'Адвокат' ? 'Доручення' : 'Наказ про уповноваження';
    if (docType === 'replace') return 'Наказ про заміну';
    if (docType === 'poa') return 'Довіреність';
    if (docType === 'terminate') return 'Наказ про припинення';
    return String(docType || 'Документ');
  }

  function parseCaseExtraOrders(cc) {
    if (!cc) return [];
    var rawList = null;
    if (Array.isArray(cc.extra_orders)) {
      rawList = cc.extra_orders;
    } else if (typeof cc.extra_orders_json === 'string' && cc.extra_orders_json.trim()) {
      try {
        var parsed = JSON.parse(cc.extra_orders_json);
        if (Array.isArray(parsed)) rawList = parsed;
      } catch (e) {}
    }

    var result = [];
    if (Array.isArray(rawList)) {
      rawList.forEach(function (item) {
        if (!item || typeof item !== 'object') return;
        var t = (item.type === 'auth' || item.type === 'poa' || item.type === 'terminate') ? item.type : 'replace';
        result.push({
          id: String(item.id || genId('ORD')),
          type: t,
          num: String(item.num || ''),
          date: String(item.date || ''),
          bureau_id: String(item.bureau_id || ''),
          staff_id: String(item.staff_id || ''),
          lawyer_name: String(item.lawyer_name || ''),
          linked_auth_id: String(item.linked_auth_id || '')
        });
      });
    }

    if (!result.length) {
      if (String(cc.replace_order_num || '').trim() || String(cc.replace_order_date || '').trim()) {
        result.push({
          id: 'LEGACY_REP_' + String(cc.id || '0'),
          type: 'replace',
          num: String(cc.replace_order_num || ''),
          date: String(cc.replace_order_date || '')
        });
      }
      if (String(cc.terminate_order_num || '').trim() || String(cc.terminate_order_date || '').trim()) {
        result.push({
          id: 'LEGACY_TERM_' + String(cc.id || '0'),
          type: 'terminate',
          num: String(cc.terminate_order_num || ''),
          date: String(cc.terminate_order_date || '')
        });
      }
    }
    return result;
  }

  function getClientAppointments(client) {
    if (!client) return [];
    var targetName = String(client.full_name || '').trim().toLowerCase();
    var targetPhone = normalizePhoneDigits(client.phone);
    return ((state.db && state.db.Appointments) || []).filter(function (a) {
      var nm = targetName && String(a.client_name || '').trim().toLowerCase() === targetName;
      var ph = normalizePhoneDigits(a.client_phone);
      var pm = targetPhone.length >= 9 && ph.length >= 9 && targetPhone.slice(-9) === ph.slice(-9);
      return nm || pm;
    }).sort(function (a, b) {
      return (b.visit_date + ' ' + b.visit_time).localeCompare(a.visit_date + ' ' + a.visit_time);
    });
  }

  function buildStaffSelectOptions(selectedStaffId, bureauFilterId) {
    var activeStaff = ((state.db && state.db.Staff) || []).filter(function (s) {
      if (s.is_active === false) return false;
      if (bureauFilterId && bureauFilterId !== 'DEPT' && bureauFilterId !== 'ALL') {
        return s.bureau_id === bureauFilterId || s.bureau_id === 'DEPT';
      }
      return true;
    });
    var html = '<option value="">— Не вказано —</option>';
    activeStaff.forEach(function (s) {
      html += '<option value="' + esc(s.id) + '"' + (selectedStaffId === s.id ? ' selected' : '') + '>' +
        esc(s.full_name) + ' (' + esc(getBureauShortName(s.bureau_id)) + ')' +
        '</option>';
    });
    return html;
  }

  function closeClientsDrawer(clearSelection) {
    var drEl = document.getElementById('clients-drawer-root');
    if (drEl) {
      drEl.classList.add('hidden');
      drEl.innerHTML = '';
    }
    if (clearSelection !== false && state && state.filters) {
      state.filters.selectedClientId = '';
      state.filters.selectedCaseId = '';
      var listEl = document.getElementById('clients-list-body');
      if (listEl) {
        listEl.querySelectorAll('[data-open-client-drawer], [data-open-case-drawer]').forEach(function (row) {
          row.classList.remove('bg-light-primary-tint/55', 'dark:bg-dark-primary-tint/55', 'border-l-4', 'border-l-light-primary', 'dark:border-l-dark-primary');
        });
      }
    }
  }

  function renderCaseDetailCardHtml(cc, client) {
    var assignedNorm = normalizeCaseAssignedType(cc.assigned_type);
    var isLawyerCase = assignedNorm === 'Адвокат';
    var isReturnCase = assignedNorm === 'Повернення';
    var isRefusalCase = assignedNorm === 'Відмова';
    var isNoExecCase = isReturnCase || isRefusalCase;
    var extraList = parseCaseExtraOrders(cc);
    var chron = getCaseChronology(cc);
    var ccStaff = chron.effectiveStaffId ? getStaffById(chron.effectiveStaffId) : null;
    var pAuthStaff = chron.authEntries[0] && chron.authEntries[0].staff_id ? getStaffById(chron.authEntries[0].staff_id) : null;
    var pAuthBur = chron.authEntries[0] ? chron.authEntries[0].bureau_id : '';
    var pAuthLawyer = chron.authEntries[0] ? chron.authEntries[0].lawyer_name : '';
    var pAuthReplaced = Boolean(chron.replacedAuthIds['__PRIMARY_AUTH__']);
    var isReplacedUnassigned = !chron.activeAuth && chron.lastEventType === 'replace';
    var chkEval = evaluateCaseChecklist(cc);
    var chkBadgeClass = (chkEval.isOver7WorkDays || chkEval.isMeetingOverdueNoProtocol)
      ? 'bg-light-critical-container dark:bg-dark-critical-container border-light-critical dark:border-dark-critical text-light-on-critical-container dark:text-dark-on-critical-container'
      : (chkEval.isComplete
        ? 'bg-light-safe-container dark:bg-dark-safe-container border-light-safe dark:border-dark-safe text-light-on-safe-container dark:text-dark-on-safe-container'
        : (chkEval.doneCount >= 4
          ? 'bg-light-warning-container dark:bg-dark-warning-container border-light-warning dark:border-dark-warning text-light-on-warning-container dark:text-dark-on-warning-container'
          : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'));
    var activeExecHtml = '';
    if (chron.hasValidActiveExecutor) {
      if (isLawyerCase) {
        activeExecHtml = '<span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Адвокат · ' + esc(chron.effectiveLawyerName) + '</span>';
      } else {
        activeExecHtml =
          (chron.effectiveBureauId ? '<span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(getBureauShortName(chron.effectiveBureauId)) + '</span>' : '') +
          (ccStaff ? '<span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">· ' + esc(shortName(ccStaff.full_name)) + '</span>' : '');
      }
    } else if (isReplacedUnassigned) {
      activeExecHtml = '<span class="font-body text-body-sm text-light-warning dark:text-dark-warning">· ' + (isLawyerCase ? 'Адвоката замінено (очікує нового доручення)' : 'Уповноваженого замінено (очікує нового наказу)') + '</span>';
    }
    var assignedBadgePillClass = 'border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface';
    if (isReturnCase) {
      assignedBadgePillClass = 'border-light-warning/40 dark:border-dark-warning/40 bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container';
    } else if (isRefusalCase) {
      assignedBadgePillClass = 'border-light-critical/40 dark:border-dark-critical/40 bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container';
    }
    var dossierStatusPillsHtml = isNoExecCase
      ? ''
      : (
          '<span class="px-2 py-0.5 rounded-full border font-label text-label-sm tabular-nums ' + chkBadgeClass + '" title="Комплектність досьє за Наказом №10">Досьє ' + chkEval.doneCount + '/' + chkEval.total + '</span>' +
          (chkEval.isOver7WorkDays
            ? '<span class="px-2 py-0.5 rounded-full border border-light-critical bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-[11px]">Зустріч через ' + chkEval.workingDaysDiff + ' роб. дн. (&gt; 7)</span>'
            : (chkEval.isMeetingOverdueNoProtocol
              ? '<span class="px-2 py-0.5 rounded-full border border-light-critical bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-[11px]">Прострочено 1-у зустріч (&gt; 7 роб. дн.)</span>'
              : (chkEval.workingDaysDiff !== null ? '<span class="px-2 py-0.5 rounded-full bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container font-label text-[11px]">1-а зустріч: ' + chkEval.workingDaysDiff + ' роб. дн.</span>' : '')))
        );
    var grantOrderCardTitle = isRefusalCase ? '1. Наказ про відмову в наданні БВПД' : '1. Наказ про надання БВПД';
    var ordersSectionHtml = isNoExecCase
      ? (
          (isRefusalCase || cc.grant_order_num || cc.grant_order_date)
            ? '<div class="grid grid-cols-1 gap-gutter-sm">' +
                '<div class="p-2.5 rounded border border-light-outline/60 dark:border-dark-outline/60 bg-light-surface dark:bg-dark-surface flex flex-col gap-0.5">' +
                  '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(grantOrderCardTitle) + '</span>' +
                  '<div class="text-body-sm">' + formatOrderMeta(cc.grant_order_num, cc.grant_order_date) + '</div>' +
                '</div>' +
              '</div>'
            : ''
        )
      : (
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
            '<div class="p-2.5 rounded border border-light-outline/60 dark:border-dark-outline/60 bg-light-surface dark:bg-dark-surface flex flex-col gap-0.5">' +
              '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">1. Наказ про надання БВПД</span>' +
              '<div class="text-body-sm">' + formatOrderMeta(cc.grant_order_num, cc.grant_order_date) + '</div>' +
            '</div>' +
            '<div class="p-2.5 rounded border border-light-outline/60 dark:border-dark-outline/60 ' + (pAuthReplaced ? 'opacity-80 ' : '') + 'bg-light-surface dark:bg-dark-surface flex flex-col gap-0.5">' +
              '<div class="flex items-center justify-between gap-1">' +
                '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + (isLawyerCase ? '2. Доручення' : '2. Наказ про уповноваження працівника') + '</span>' +
                (pAuthReplaced ? '<span class="px-1.5 py-0.5 rounded bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-label text-[10px]">Замінено</span>' : '') +
              '</div>' +
              '<div class="text-body-sm">' + formatOrderMeta(cc.auth_order_num, cc.auth_order_date) + '</div>' +
              (isLawyerCase
                ? (pAuthLawyer ? '<div class="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Адвокат: ' + esc(pAuthLawyer) + '</div>' : '')
                : ((pAuthBur || pAuthStaff) ? '<div class="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc([pAuthBur ? getBureauShortName(pAuthBur) : '', pAuthStaff ? shortName(pAuthStaff.full_name) : ''].filter(Boolean).join(' · ')) + '</div>' : '')) +
            '</div>' +
            extraList.map(function (doc, docIdx) {
              var extraSub = '';
              var isDocReplaced = doc.type === 'auth' && Boolean(chron.replacedAuthIds[doc.id]);
              if (doc.type === 'auth') {
                if (isLawyerCase) {
                  if (doc.lawyer_name) {
                    extraSub = '<div class="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Адвокат: ' + esc(doc.lawyer_name) + '</div>';
                  }
                } else {
                  var dSt = doc.staff_id ? getStaffById(doc.staff_id) : null;
                  if (doc.bureau_id || dSt) {
                    extraSub = '<div class="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
                      esc([doc.bureau_id ? getBureauShortName(doc.bureau_id) : '', dSt ? shortName(dSt.full_name) : ''].filter(Boolean).join(' · ')) +
                    '</div>';
                  }
                }
              } else if (doc.type === 'poa') {
                var linkedEntry = doc.linked_auth_id ? chron.authById[doc.linked_auth_id] : null;
                if (linkedEntry) {
                  var lRep = Boolean(chron.replacedAuthIds[linkedEntry.id]);
                  extraSub = '<div class="font-body text-[11px] ' + (lRep ? 'text-light-warning dark:text-dark-warning' : 'text-light-primary dark:text-dark-primary') + '">' +
                    'Прив\'язано до: ' + esc(formatAuthBindingLabel(linkedEntry, lRep)) +
                  '</div>';
                }
              }
              return (
                '<div class="p-2.5 rounded border border-light-outline/60 dark:border-dark-outline/60 bg-light-surface dark:bg-dark-surface flex flex-col gap-0.5">' +
                  '<div class="flex items-center justify-between gap-1">' +
                    '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + (docIdx + 3) + '. ' + esc(getExtraDocTypeLabel(doc.type, cc.assigned_type)) + '</span>' +
                    (isDocReplaced ? '<span class="px-1.5 py-0.5 rounded bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-label text-[10px]">Замінено</span>' : '') +
                  '</div>' +
                  '<div class="text-body-sm">' + formatOrderMeta(doc.num, doc.date) + '</div>' +
                  extraSub +
                '</div>'
              );
            }).join('') +
          '</div>'
        );
    var checklistSectionHtml = isNoExecCase
      ? ''
      : (
          '<div class="p-2.5 rounded border border-light-outline/60 dark:border-dark-outline/60 bg-light-surface dark:bg-dark-surface flex flex-col gap-2">' +
            '<div class="flex flex-wrap items-center justify-between gap-2">' +
              '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Чек-лист комплектності досьє (Наказ №10 · ' + chkEval.doneCount + '/' + chkEval.total + ')</span>' +
              '<label class="inline-flex items-center gap-1.5 font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
                '<span>1-а зустріч:</span>' +
                '<input type="date" data-checklist-meeting-date="' + esc(cc.id) + '" value="' + esc(chkEval.firstMeetingDate) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-1.5 py-0.5 font-mono text-[11px]">' +
              '</label>' +
            '</div>' +
            '<div class="flex flex-wrap gap-1.5">' +
              chkEval.schema.map(function (it) {
                var checked = Boolean(chkEval.items[it.key]);
                var chipLabel = (it.key === 'auth_order' && isLawyerCase) ? 'Доручення' : it.shortLabel;
                return '<button type="button" data-toggle-checklist="' + esc(cc.id) + '" data-check-key="' + esc(it.key) + '" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border font-label text-[11px] transition-colors ' +
                  (checked
                    ? 'bg-light-safe-container dark:bg-dark-safe-container border-light-safe dark:border-dark-safe text-light-on-safe-container dark:text-dark-on-safe-container'
                    : 'bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant') + '">' +
                  '<span class="material-symbols-outlined text-[13px]">' + (checked ? 'check_circle' : 'radio_button_unchecked') + '</span>' +
                  '<span>' + esc(chipLabel) + '</span>' +
                '</button>';
              }).join('') +
            '</div>' +
          '</div>'
        );

    return (
      '<div class="p-gutter-md rounded-md border border-light-outline dark:border-dark-outline bg-light-surface-variant/25 dark:bg-dark-surface-variant/25 flex flex-col gap-gutter-md">' +
        '<div class="flex flex-wrap items-start justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline/70 dark:border-dark-outline/70">' +
          '<div class="flex flex-col gap-1 min-w-0">' +
            '<div class="flex flex-wrap items-center gap-2">' +
              '<span class="px-2 py-0.5 rounded-full border font-label text-label-sm ' + getCaseStatusBadgeClass(cc.status) + '">' + esc(cc.status || 'Активна') + '</span>' +
              '<span class="px-2 py-0.5 rounded-full border font-label text-label-sm ' + assignedBadgePillClass + '">' + esc(assignedNorm) + '</span>' +
              (normalizeCaseIntakeChannel(cc.intake_channel) ? '<span class="px-2 py-0.5 rounded-full border font-label text-label-sm ' + getIntakeChannelBadgeClass(cc.intake_channel) + '">' + esc(normalizeCaseIntakeChannel(cc.intake_channel)) + '</span>' : '') +
              dossierStatusPillsHtml +
              (cc.kias_number ? '<span class="px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-mono text-label-sm tabular-nums">КІАС: ' + esc(cc.kias_number) + '</span>' : '') +
              activeExecHtml +
            '</div>' +
            (cc.service_type ? '<p class="font-label text-label-sm text-light-primary dark:text-dark-primary">' + esc(cc.service_type) + '</p>' : '') +
            '<h3 class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">' + esc(cc.case_title || 'Справа БВПД без назви') + '</h3>' +
            ((cc.law_category || cc.law_subcategory)
              ? '<div class="flex flex-wrap items-center gap-1.5 text-body-sm mt-0.5">' +
                  (cc.law_category ? '<span class="px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-[11px] text-light-on-surface dark:text-dark-on-surface">' + esc(cc.law_category) + '</span>' : '') +
                  (cc.law_subcategory ? '<span class="text-light-on-surface-variant dark:text-dark-on-surface-variant text-[12px]">' + esc(cc.law_subcategory) + '</span>' : '') +
                '</div>'
              : '') +
            ((cc.representative_name || cc.representative_client_id)
              ? '<div class="flex flex-wrap items-center gap-1.5 text-body-sm mt-1 px-2 py-1 rounded border border-light-primary/30 dark:border-dark-primary/30 bg-light-primary-tint/45 dark:bg-dark-primary-tint/35">' +
                  '<span class="material-symbols-outlined text-[15px] text-light-primary dark:text-dark-primary">badge</span>' +
                  '<span class="font-label text-[11px] text-light-on-primary-tint dark:text-dark-on-primary-tint">' + esc(cc.representative_type || 'Представник') + ':</span>' +
                  (cc.representative_client_id
                    ? '<button type="button" data-jump-client-id="' + esc(cc.representative_client_id) + '" class="font-semibold text-light-primary dark:text-dark-primary hover:underline text-left">' + esc(cc.representative_name || 'Відкрити картку представника') + '</button>'
                    : '<span class="font-semibold">' + esc(cc.representative_name) + '</span>') +
                  (cc.representative_phone ? '<span class="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">' + esc(formatUaPhone(cc.representative_phone)) + '</span>' : '') +
                  (cc.representative_basis ? '<span class="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">(' + esc(cc.representative_basis) + ')</span>' : '') +
                '</div>'
              : '') +
          '</div>' +
          '<div class="flex items-center gap-gutter-xs shrink-0">' +
            '<button type="button" data-edit-case="' + esc(cc.id) + '" class="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm">' +
              '<span class="material-symbols-outlined text-[15px]" aria-hidden="true">edit</span><span>Редагувати</span>' +
            '</button>' +
            (canDeleteCase(cc)
              ? '<button type="button" data-delete-case="' + esc(cc.id) + '" title="Видалити справу" aria-label="Видалити справу" class="inline-flex items-center justify-center w-8 h-8 rounded border border-light-outline dark:border-dark-outline hover:border-light-critical dark:hover:border-dark-critical text-light-critical dark:text-dark-critical">' +
                  '<span class="material-symbols-outlined text-[16px]" aria-hidden="true">delete</span>' +
                '</button>'
              : '') +
          '</div>' +
        '</div>' +

        ordersSectionHtml +

        (cc.notes ? '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(cc.notes) + '</p>' : '') +

        checklistSectionHtml +

        '<div class="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs border-t border-light-outline dark:border-dark-outline">' +
          '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Підтягнути у форму:</span>' +
          '<button type="button" data-case-to-nakaz10="' + esc(cc.id) + '" class="inline-flex items-center gap-1.5 px-gutter-sm py-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm">' +
            '<span class="material-symbols-outlined text-[15px]">folder_shared</span><span>У «Досьє» (з наказами)</span>' +
          '</button>' +
          '<button type="button" data-case-to-bvpd="' + esc(cc.id) + '" class="inline-flex items-center gap-1.5 px-gutter-sm py-1.5 rounded border border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-sm hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint">' +
            '<span class="material-symbols-outlined text-[15px]">description</span><span>У «Генератор БВПД»</span>' +
          '</button>' +
          (isAdmin() && !isLawyerCase
            ? '<button type="button" data-case-auth-order="' + esc(cc.id) + '" class="inline-flex items-center gap-1.5 px-gutter-sm py-1.5 rounded border border-light-primary dark:border-dark-primary bg-light-primary-tint/60 dark:bg-dark-primary-tint/60 text-light-on-primary-tint dark:text-dark-on-primary-tint hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint font-label text-label-sm">' +
                '<span class="material-symbols-outlined text-[15px]">gavel</span><span>Наказ УПП</span>' +
              '</button>'
            : '') +
        '</div>' +
      '</div>'
    );
  }

  function refreshServerClientsAfterMutation(opts) {
    var o = opts || {};
    var cvd = state.clientsViewData;
    if (!cvd) return;

    if (o.createdClient) {
      var nc = normalizeClientRecord(o.createdClient);
      nc.cases_count = Number(nc.cases_count) || 0;
      cvd.clientsItems = [nc].concat((cvd.clientsItems || []).filter(function (c) { return c.id !== nc.id; }));
      cvd.clientsTotal = (Number(cvd.clientsTotal) || 0) + 1;
      cvd.drawerClient = nc;
      cvd.drawerClientCases = [];
      cvd.drawerRepresentedCases = [];
      cvd.drawerLatestRep = null;
      cvd.drawerCase = null;
      cvd.drawerCaseOwner = null;
      cvd.drawerCaseRepClient = null;
      if (state.clientsMeta) state.clientsMeta.totalClients = (Number(state.clientsMeta.totalClients) || 0) + 1;
    }

    if (o.updatedClient) {
      var uc = normalizeClientRecord(o.updatedClient);
      cvd.clientsItems = (cvd.clientsItems || []).map(function (c) {
        if (c.id !== uc.id) return c;
        return Object.assign({}, uc, {
          cases_count: uc.cases_count !== undefined ? uc.cases_count : (c.cases_count || 0),
          represented_count: uc.represented_count !== undefined ? uc.represented_count : (c.represented_count || 0)
        });
      });
      if (cvd.drawerClient && cvd.drawerClient.id === uc.id) {
        cvd.drawerClient = Object.assign({}, uc, {
          cases_count: cvd.drawerClient.cases_count || (cvd.drawerClientCases || []).length,
          represented_count: cvd.drawerClient.represented_count || 0
        });
      }
      if (cvd.drawerCaseOwner && cvd.drawerCaseOwner.id === uc.id) {
        cvd.drawerCaseOwner = uc;
      }
      if (cvd.drawerCaseRepClient && cvd.drawerCaseRepClient.id === uc.id) {
        cvd.drawerCaseRepClient = uc;
      }
    }

    if (o.deletedClientId) {
      var delClId = o.deletedClientId;
      cvd.clientsItems = (cvd.clientsItems || []).filter(function (c) { return c.id !== delClId; });
      cvd.casesItems = (cvd.casesItems || []).filter(function (cc) { return cc.client_id !== delClId; });
      cvd.clientsTotal = Math.max(0, (Number(cvd.clientsTotal) || 1) - 1);
      if (cvd.drawerClient && cvd.drawerClient.id === delClId) {
        cvd.drawerClient = null;
        cvd.drawerClientCases = [];
      }
      if (cvd.drawerCaseOwner && cvd.drawerCaseOwner.id === delClId) {
        cvd.drawerCase = null;
        cvd.drawerCaseOwner = null;
      }
    }

    if (o.savedCase) {
      var sc = normalizeClientCaseRecord(o.savedCase);
      if (!sc.client_full_name) {
        if (cvd.drawerClient && cvd.drawerClient.id === sc.client_id) {
          sc.client_full_name = cvd.drawerClient.full_name || '';
        } else if (cvd.drawerCaseOwner && cvd.drawerCaseOwner.id === sc.client_id) {
          sc.client_full_name = cvd.drawerCaseOwner.full_name || '';
        } else {
          var exCaseRow = (cvd.casesItems || []).find(function (x) { return x.id === sc.id; });
          if (exCaseRow && exCaseRow.client_full_name) sc.client_full_name = exCaseRow.client_full_name;
        }
      }
      if (cvd.drawerCase && cvd.drawerCase.id === sc.id) {
        cvd.drawerCase = sc;
      }
      if (cvd.drawerClient && cvd.drawerClient.id === sc.client_id) {
        var dccIdx = (cvd.drawerClientCases || []).findIndex(function (x) { return x.id === sc.id; });
        if (dccIdx !== -1) cvd.drawerClientCases[dccIdx] = sc;
        else cvd.drawerClientCases.unshift(sc);
      }
      var ciIdx = (cvd.casesItems || []).findIndex(function (x) { return x.id === sc.id; });
      if (ciIdx !== -1) {
        cvd.casesItems[ciIdx] = sc;
      } else if (o.isNewCase) {
        cvd.casesItems = [sc].concat(cvd.casesItems || []);
        cvd.casesTotal = (Number(cvd.casesTotal) || 0) + 1;
        if (state.clientsMeta) state.clientsMeta.totalCases = (Number(state.clientsMeta.totalCases) || 0) + 1;
        cvd.clientsItems = (cvd.clientsItems || []).map(function (c) {
          return c.id === sc.client_id ? Object.assign({}, c, { cases_count: (Number(c.cases_count) || 0) + 1 }) : c;
        });
      }
    }

    if (o.deletedCaseId) {
      var delCaseId = o.deletedCaseId;
      var removedCase = (cvd.casesItems || []).find(function (x) { return x.id === delCaseId; }) ||
        (cvd.drawerClientCases || []).find(function (x) { return x.id === delCaseId; }) ||
        cvd.drawerCase;
      var affectedClientId = removedCase ? removedCase.client_id : '';
      cvd.casesItems = (cvd.casesItems || []).filter(function (x) { return x.id !== delCaseId; });
      cvd.drawerClientCases = (cvd.drawerClientCases || []).filter(function (x) { return x.id !== delCaseId; });
      if (cvd.drawerCase && cvd.drawerCase.id === delCaseId) {
        cvd.drawerCase = null;
        cvd.drawerCaseOwner = null;
      }
      cvd.casesTotal = Math.max(0, (Number(cvd.casesTotal) || 1) - 1);
      if (affectedClientId) {
        cvd.clientsItems = (cvd.clientsItems || []).map(function (c) {
          return c.id === affectedClientId ? Object.assign({}, c, { cases_count: Math.max(0, (Number(c.cases_count) || 1) - 1) }) : c;
        });
      }
    }

    updateNavBadges();
    updateClientsTabCountBadges();
    if (!o.skipRender && state.activeView === 'clients') {
      renderCurrentView();
    }
  }

  function bindCaseDetailActions(rootEl, fallbackClient, onMutated) {
    if (!rootEl) return;
    function resolveCaseAndClient(caseId) {
      var cvd = state.clientsViewData || {};
      var item = (cvd.drawerCase && cvd.drawerCase.id === caseId ? cvd.drawerCase : null) ||
        (cvd.drawerClientCases || []).find(function (cc) { return cc.id === caseId; }) ||
        (cvd.casesItems || []).find(function (cc) { return cc.id === caseId; }) ||
        (state.db.ClientCases || []).find(function (cc) { return cc.id === caseId; }) || null;
      var owner = fallbackClient ||
        (cvd.drawerClient && item && cvd.drawerClient.id === item.client_id ? cvd.drawerClient : null) ||
        (cvd.drawerCaseOwner && item && cvd.drawerCaseOwner.id === item.client_id ? cvd.drawerCaseOwner : null) ||
        (item ? (cvd.clientsItems || []).find(function (cl) { return cl.id === item.client_id; }) : null) ||
        (item ? (state.db.Clients || []).find(function (cl) { return cl.id === item.client_id; }) : null) || null;
      return { item: item, client: owner };
    }

    rootEl.querySelectorAll('[data-jump-client-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetClientId = btn.getAttribute('data-jump-client-id') || '';
        if (!targetClientId) return;
        state.filters.clientsSubTab = 'clients';
        state.filters.selectedCaseId = '';
        state.filters.selectedClientId = targetClientId;
        if (isServerClientsMode() && state.clientsViewData) {
          state.clientsViewData.loadedKey = '';
          state.clientsViewData.drawerClient = null;
          state.clientsViewData.drawerClientCases = [];
          state.clientsViewData.drawerRepresentedCases = [];
          state.clientsViewData.drawerLatestRep = null;
        }
        renderCurrentView();
      });
    });

    rootEl.querySelectorAll('[data-jump-case-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetCaseId = btn.getAttribute('data-jump-case-id') || '';
        if (!targetCaseId) return;
        state.filters.clientsSubTab = 'cases';
        state.filters.selectedClientId = '';
        state.filters.selectedCaseId = targetCaseId;
        if (isServerClientsMode() && state.clientsViewData) {
          state.clientsViewData.loadedKey = '';
          state.clientsViewData.drawerCase = null;
          state.clientsViewData.drawerCaseOwner = null;
          state.clientsViewData.drawerCaseRepClient = null;
        }
        renderCurrentView();
      });
    });

    rootEl.querySelectorAll('[data-edit-case]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var res = resolveCaseAndClient(btn.getAttribute('data-edit-case'));
        if (res.item && res.client) openClientCaseModal(res.client, res.item);
      });
    });

    rootEl.querySelectorAll('[data-delete-case]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cid = btn.getAttribute('data-delete-case');
        state.db.ClientCases = (state.db.ClientCases || []).filter(function (cc) { return cc.id !== cid; });
        if (state.filters.selectedCaseId === cid) state.filters.selectedCaseId = '';
        saveDbToCache();
        if (isServerClientsMode()) {
          refreshServerClientsAfterMutation({ deletedCaseId: cid, skipRender: true });
        }
        var syncP = syncMutationToCloud('delete', 'ClientCases', { id: cid });
        if (isServerClientsMode()) {
          Promise.resolve(syncP).then(function () { fetchClientsMeta(); });
        }
        if (typeof onMutated === 'function') onMutated('delete');
        showToast('Справу клієнта видалено', 'safe');
      });
    });

    rootEl.querySelectorAll('[data-case-to-nakaz10]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var res = resolveCaseAndClient(btn.getAttribute('data-case-to-nakaz10'));
        if (res.client) openModuleWithClient('nakaz10', res.client, res.item || null);
      });
    });

    rootEl.querySelectorAll('[data-case-to-bvpd]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var res = resolveCaseAndClient(btn.getAttribute('data-case-to-bvpd'));
        if (res.client) openModuleWithClient('bvpd', res.client, res.item || null);
      });
    });

    rootEl.querySelectorAll('[data-case-auth-order]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var res = resolveCaseAndClient(btn.getAttribute('data-case-auth-order'));
        if (res.item && res.client) {
          openAuthOrderGeneratorModal({
            client: res.client,
            clientCase: res.item,
            targetAuthId: '__PRIMARY_AUTH__'
          });
        }
      });
    });

    rootEl.querySelectorAll('[data-toggle-checklist]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cid = btn.getAttribute('data-toggle-checklist');
        var key = btn.getAttribute('data-check-key');
        var res = resolveCaseAndClient(cid);
        var item = res.item;
        if (!item || !key) return;
        var curEval = evaluateCaseChecklist(item);
        var rawMap = parseCaseChecklist(item);
        rawMap[key] = !curEval.items[key];
        item.dossier_checklist_json = JSON.stringify(rawMap);
        item.updated_at = new Date().toISOString().slice(0, 19);
        saveDbToCache();
        if (isServerClientsMode()) {
          refreshServerClientsAfterMutation({ savedCase: item, skipRender: true });
        }
        syncMutationToCloud('update', 'ClientCases', { record: item });
        if (typeof onMutated === 'function') onMutated('checklist');
      });
    });

    rootEl.querySelectorAll('[data-checklist-meeting-date]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var cid = inp.getAttribute('data-checklist-meeting-date');
        var res = resolveCaseAndClient(cid);
        var item = res.item;
        if (!item) return;
        var rawMap = parseCaseChecklist(item);
        rawMap.first_meeting_date = inp.value || '';
        if (inp.value && !rawMap.protocol_meeting) rawMap.protocol_meeting = true;
        item.dossier_checklist_json = JSON.stringify(rawMap);
        item.updated_at = new Date().toISOString().slice(0, 19);
        saveDbToCache();
        if (isServerClientsMode()) {
          refreshServerClientsAfterMutation({ savedCase: item, skipRender: true });
        }
        syncMutationToCloud('update', 'ClientCases', { record: item });
        if (typeof onMutated === 'function') onMutated('checklist_date');
      });
    });
  }

  function renderClientsView(container) {
    var serverMode = isServerClientsMode();
    var meta = state.clientsMeta || {};
    var cvd = state.clientsViewData;

    var allClients = [];
    var clientsById = {};
    var allCasesSorted = [];
    var casesByClientId = {};
    var repCasesByRepId = {};
    var categoryCounts = {};
    var emptyCatCount = 0;
    var caseLawCategoryCounts = {};
    var emptyCaseLawCategoryCount = 0;
    var caseIntakeChannelCounts = {};
    var emptyCaseIntakeChannelCount = 0;
    var availableYears = [];

    if (!serverMode) {
      allClients = ((state.db && state.db.Clients) || []).slice().sort(function (a, b) {
        var na = String(a.full_name || '').trim();
        var nb = String(b.full_name || '').trim();
        if (!na && nb) return 1;
        if (na && !nb) return -1;
        return UK_COLLATOR ? UK_COLLATOR.compare(na, nb) : na.localeCompare(nb, 'uk');
      });
      allClients.forEach(function (c) {
        if (c && c.id) clientsById[c.id] = c;
      });
      allCasesSorted = ((state.db && state.db.ClientCases) || []).slice().sort(function (a, b) {
        var ta = a.created_at || a.updated_at || '';
        var tb = b.created_at || b.updated_at || '';
        if (ta !== tb) return tb > ta ? 1 : -1;
        var ua = a.updated_at || '';
        var ub = b.updated_at || '';
        if (ua !== ub) return ub > ua ? 1 : -1;
        return String(b.id || '') > String(a.id || '') ? 1 : -1;
      });
      var yearsSet = {};
      allCasesSorted.forEach(function (cc) {
        var cid = cc && cc.client_id;
        if (cid) {
          if (!casesByClientId[cid]) casesByClientId[cid] = [];
          casesByClientId[cid].push(cc);
        }
        var rid = cc && cc.representative_client_id;
        if (rid) {
          if (!repCasesByRepId[rid]) repCasesByRepId[rid] = [];
          repCasesByRepId[rid].push(cc);
        }
        var yr = extractCaseYearClient(cc);
        if (yr) yearsSet[yr] = true;
        var lc = String((cc && cc.law_category) || '').trim();
        if (!lc) emptyCaseLawCategoryCount++;
        else caseLawCategoryCounts[lc] = (caseLawCategoryCounts[lc] || 0) + 1;
        var ic = normalizeCaseIntakeChannel(cc && cc.intake_channel);
        if (!ic) emptyCaseIntakeChannelCount++;
        else caseIntakeChannelCounts[ic] = (caseIntakeChannelCounts[ic] || 0) + 1;
      });
      availableYears = Object.keys(yearsSet).sort(function (a, b) { return b.localeCompare(a); });
      allClients.forEach(function (c) {
        var nc = normalizeClientCategory(c.category);
        if (!nc) emptyCatCount++;
        else categoryCounts[nc] = (categoryCounts[nc] || 0) + 1;
      });
    } else {
      categoryCounts = (meta.categoryCounts && typeof meta.categoryCounts === 'object') ? meta.categoryCounts : {};
      emptyCatCount = Number(meta.emptyCategoryCount) || 0;
      caseLawCategoryCounts = (meta.caseLawCategoryCounts && typeof meta.caseLawCategoryCounts === 'object') ? meta.caseLawCategoryCounts : {};
      emptyCaseLawCategoryCount = Number(meta.emptyCaseLawCategoryCount) || 0;
      caseIntakeChannelCounts = (meta.caseIntakeChannelCounts && typeof meta.caseIntakeChannelCounts === 'object') ? meta.caseIntakeChannelCounts : {};
      emptyCaseIntakeChannelCount = Number(meta.emptyCaseIntakeChannelCount) || 0;
      availableYears = Array.isArray(meta.availableYears) ? meta.availableYears.slice() : [];
    }

    var subTab = state.filters.clientsSubTab === 'cases' ? 'cases' : 'clients';
    var selYearFilter = state.filters.caseYearFilter || 'ALL';
    var selLawCatFilter = state.filters.caseLawCategoryFilter || 'ALL';
    var selIntakeFilter = state.filters.caseIntakeChannelFilter || 'ALL';
    var intakeChannelOptions = ['Прийнято у бюро', 'КЕП', 'Пошта'];
    var lawCatFilterList = Array.isArray(global.BPD_LAW_CATEGORY_LIST) ? global.BPD_LAW_CATEGORY_LIST.slice() : [];
    Object.keys(caseLawCategoryCounts).forEach(function (k) {
      if (k && lawCatFilterList.indexOf(k) === -1) lawCatFilterList.push(k);
    });
    if (selLawCatFilter !== 'ALL' && selLawCatFilter !== '__EMPTY__' && lawCatFilterList.indexOf(selLawCatFilter) === -1) {
      lawCatFilterList.push(selLawCatFilter);
    }
    if (selYearFilter !== 'ALL' && availableYears.indexOf(selYearFilter) === -1) {
      availableYears.push(selYearFilter);
      availableYears.sort(function (a, b) { return b.localeCompare(a); });
    }

    var clientsCountDisplay = serverMode ? (Number(meta.totalClients) || 0) : allClients.length;
    var casesCountDisplay = serverMode ? (Number(meta.totalCases) || 0) : allCasesSorted.length;
    var caseStatusOptions = (CFG.CLIENT_CASE_STATUSES || ['Активна', 'Замінено', 'Припинено', 'Завершено', 'Повернуто', 'Відмова']);
    var searchPlaceholder = subTab === 'cases'
      ? 'Пошук за ПІБ клієнта, назвою справи, послугою, КІАС, № наказу або виконавцем...'
      : 'Пошук за ПІБ, адресою, телефоном, email, РНОКПП чи № справи...';

    container.innerHTML =
      '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm">' +
        '<div class="flex flex-wrap items-center justify-between gap-gutter-sm">' +
          '<div class="inline-flex items-center p-1 rounded-md bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline dark:border-dark-outline" role="tablist" aria-label="Режим бази клієнтів">' +
            '<button type="button" role="tab" aria-selected="' + (subTab === 'clients' ? 'true' : 'false') + '" data-clients-tab="clients" class="inline-flex items-center gap-2 px-gutter-md py-1.5 rounded font-label text-label-lg transition-colors ' +
              (subTab === 'clients'
                ? 'bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary shadow-sm'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface') + '">' +
              '<span class="material-symbols-outlined text-[18px]">group</span>' +
              '<span>Клієнти</span>' +
              '<span id="tab-clients-count" class="px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm tabular-nums">' + clientsCountDisplay + '</span>' +
            '</button>' +
            '<button type="button" role="tab" aria-selected="' + (subTab === 'cases' ? 'true' : 'false') + '" data-clients-tab="cases" class="inline-flex items-center gap-2 px-gutter-md py-1.5 rounded font-label text-label-lg transition-colors ' +
              (subTab === 'cases'
                ? 'bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary shadow-sm'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface') + '">' +
              '<span class="material-symbols-outlined text-[18px]">folder_open</span>' +
              '<span>Справи</span>' +
              '<span id="tab-cases-count" class="px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm tabular-nums">' + casesCountDisplay + '</span>' +
            '</button>' +
          '</div>' +
          '<button type="button" id="btn-new-client" class="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover font-label text-label-lg">' +
            '<span class="material-symbols-outlined text-[18px]">person_add</span><span>Новий клієнт</span>' +
          '</button>' +
        '</div>' +

        '<div class="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs border-t border-light-outline dark:border-dark-outline">' +
          '<div class="relative w-full md:w-auto flex-1 md:min-w-[260px]">' +
            '<span class="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true">search</span>' +
            '<input id="client-search-input" type="search" value="' + esc(state.filters.clientSearch) + '" placeholder="' + esc(searchPlaceholder) + '" class="w-full pl-9 pr-3 py-gutter-xs rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md">' +
          '</div>' +
          '<select id="client-bureau-filter" aria-label="Фільтр за підрозділом" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant pl-gutter-sm pr-8 py-gutter-xs font-label text-label-md">' +
            '<option value="ALL">Усі підрозділи</option>' +
            '<option value="DEPT"' + ((state.filters.clientBureau || 'ALL') === 'DEPT' ? ' selected' : '') + '>Одеський відділ</option>' +
            state.db.Bureaus.map(function (b) {
              return '<option value="' + esc(b.id) + '"' + ((state.filters.clientBureau || 'ALL') === b.id ? ' selected' : '') + '>' + esc(b.short_name || b.name) + '</option>';
            }).join('') +
          '</select>' +
          (subTab === 'clients'
            ? '<select id="client-category-filter" aria-label="Фільтр за категорією права" class="max-w-[260px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant pl-gutter-sm pr-8 py-gutter-xs font-label text-label-md">' +
                '<option value="ALL"' + ((state.filters.clientCategory || 'ALL') === 'ALL' ? ' selected' : '') + '>Усі категорії (' + clientsCountDisplay + ')</option>' +
                '<option value="__EMPTY__"' + (state.filters.clientCategory === '__EMPTY__' ? ' selected' : '') + '>Без категорії' + (emptyCatCount ? ' (' + emptyCatCount + ')' : '') + '</option>' +
                (CFG.CLIENT_CATEGORIES || []).map(function (cat) {
                  var cnt = categoryCounts[cat] || 0;
                  return '<option value="' + esc(cat) + '"' + (state.filters.clientCategory === cat ? ' selected' : '') + '>' + esc(cat) + (cnt ? ' (' + cnt + ')' : '') + '</option>';
                }).join('') +
              '</select>'
            : '<select id="case-year-filter" aria-label="Фільтр за роком" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant pl-gutter-sm pr-8 py-gutter-xs font-label text-label-md">' +
                '<option value="ALL"' + (selYearFilter === 'ALL' ? ' selected' : '') + '>Усі роки</option>' +
                availableYears.map(function (yr) {
                  return '<option value="' + esc(yr) + '"' + (selYearFilter === yr ? ' selected' : '') + '>' + esc(yr) + ' рік</option>';
                }).join('') +
              '</select>' +
              '<select id="case-status-filter" aria-label="Фільтр за станом справи" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant pl-gutter-sm pr-8 py-gutter-xs font-label text-label-md">' +
                '<option value="ALL"' + ((state.filters.caseStatusFilter || 'ALL') === 'ALL' ? ' selected' : '') + '>Усі стани</option>' +
                caseStatusOptions.map(function (st) {
                  return '<option value="' + esc(st) + '"' + ((state.filters.caseStatusFilter || 'ALL') === st ? ' selected' : '') + '>' + esc(st) + '</option>';
                }).join('') +
              '</select>' +
              '<select id="case-assigned-filter" aria-label="Фільтр за призначенням" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant pl-gutter-sm pr-8 py-gutter-xs font-label text-label-md">' +
                '<option value="ALL"' + ((state.filters.caseAssignedFilter || 'ALL') === 'ALL' ? ' selected' : '') + '>Усі виконавці</option>' +
                '<option value="Працівник"' + (state.filters.caseAssignedFilter === 'Працівник' ? ' selected' : '') + '>Працівник</option>' +
                '<option value="Адвокат"' + (state.filters.caseAssignedFilter === 'Адвокат' ? ' selected' : '') + '>Адвокат</option>' +
                '<option value="Повернення"' + (state.filters.caseAssignedFilter === 'Повернення' ? ' selected' : '') + '>Повернення</option>' +
                '<option value="Відмова"' + (state.filters.caseAssignedFilter === 'Відмова' ? ' selected' : '') + '>Відмова</option>' +
              '</select>' +
              '<select id="case-law-category-filter" aria-label="Фільтр за категорією права" class="max-w-[240px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant pl-gutter-sm pr-8 py-gutter-xs font-label text-label-md">' +
                '<option value="ALL"' + (selLawCatFilter === 'ALL' ? ' selected' : '') + '>Усі категорії права</option>' +
                '<option value="__EMPTY__"' + (selLawCatFilter === '__EMPTY__' ? ' selected' : '') + '>Без категорії права' + (emptyCaseLawCategoryCount ? ' (' + emptyCaseLawCategoryCount + ')' : '') + '</option>' +
                lawCatFilterList.map(function (lc) {
                  var lcCnt = caseLawCategoryCounts[lc] || 0;
                  return '<option value="' + esc(lc) + '"' + (selLawCatFilter === lc ? ' selected' : '') + '>' + esc(lc) + (lcCnt ? ' (' + lcCnt + ')' : '') + '</option>';
                }).join('') +
              '</select>' +
              '<select id="case-intake-channel-filter" aria-label="Фільтр за способом прийняття" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant pl-gutter-sm pr-8 py-gutter-xs font-label text-label-md">' +
                '<option value="ALL"' + (selIntakeFilter === 'ALL' ? ' selected' : '') + '>Усі способи прийняття</option>' +
                intakeChannelOptions.map(function (ic) {
                  var icCnt = caseIntakeChannelCounts[ic] || 0;
                  return '<option value="' + esc(ic) + '"' + (selIntakeFilter === ic ? ' selected' : '') + '>' + esc(ic) + (icCnt ? ' (' + icCnt + ')' : '') + '</option>';
                }).join('') +
                '<option value="__EMPTY__"' + (selIntakeFilter === '__EMPTY__' ? ' selected' : '') + '>Не вказано' + (emptyCaseIntakeChannelCount ? ' (' + emptyCaseIntakeChannelCount + ')' : '') + '</option>' +
              '</select>') +
          '<button type="button" id="client-only-mine-btn" aria-pressed="' + (state.filters.clientOnlyMine ? 'true' : 'false') + '" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border font-label text-label-md ' +
            (state.filters.clientOnlyMine
              ? 'bg-light-primary-tint dark:bg-dark-primary-tint border-light-primary dark:border-dark-primary text-light-on-primary-tint dark:text-dark-on-primary-tint'
              : 'bg-light-surface-variant dark:bg-dark-surface-variant border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant') + '">' +
            '<span class="material-symbols-outlined text-[16px]">person</span><span>Лише мої</span>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div id="clients-list-body"></div>';

    var listEl = document.getElementById('clients-list-body');

    function buildFilterKey() {
      if (subTab === 'clients') {
        return ['clients', state.filters.clientSearch || '', state.filters.clientBureau || 'ALL', state.filters.clientCategory || 'ALL', state.filters.clientOnlyMine ? '1' : '0'].join('|');
      }
      return ['cases', state.filters.clientSearch || '', state.filters.clientBureau || 'ALL', state.filters.caseStatusFilter || 'ALL', state.filters.caseAssignedFilter || 'ALL', state.filters.caseYearFilter || 'ALL', state.filters.caseLawCategoryFilter || 'ALL', state.filters.caseIntakeChannelFilter || 'ALL', state.filters.clientOnlyMine ? '1' : '0'].join('|');
    }

    function openClientDrawerFromServer(clientId) {
      if (!clientId) return;
      cvd.drawerSeq++;
      var seq = cvd.drawerSeq;
      var previewClient = (cvd.clientsItems || []).find(function (c) { return c.id === clientId; }) ||
        (cvd.drawerClient && cvd.drawerClient.id === clientId ? cvd.drawerClient : null);
      cvd.drawerLoading = true;
      cvd.drawerClient = previewClient;
      cvd.drawerClientCases = [];
      cvd.drawerRepresentedCases = [];
      cvd.drawerLatestRep = null;
      cvd.drawerCase = null;
      cvd.drawerCaseOwner = null;
      cvd.drawerCaseRepClient = null;
      renderClientsDrawer();

      apiGetJson('/clients/' + encodeURIComponent(clientId), {})
        .then(function (res) {
          if (seq !== cvd.drawerSeq || state.activeView !== 'clients' || state.filters.selectedClientId !== clientId) return;
          cvd.drawerLoading = false;
          cvd.drawerClient = res && res.client ? normalizeClientRecord(res.client) : null;
          cvd.drawerClientCases = (Array.isArray(res && res.cases) ? res.cases : []).map(normalizeClientCaseRecord);
          cvd.drawerRepresentedCases = (Array.isArray(res && res.representedCases) ? res.representedCases : []).map(normalizeClientCaseRecord);
          cvd.drawerLatestRep = (res && res.latestRepresentative) ? res.latestRepresentative : null;
          renderClientsDrawer();
        })
        .catch(function (err) {
          if (seq !== cvd.drawerSeq || state.activeView !== 'clients') return;
          cvd.drawerLoading = false;
          closeClientsDrawer(true);
          showToast((err && err.message) || 'Не вдалося завантажити картку клієнта', 'error');
        });
    }

    function openCaseDrawerFromServer(caseId) {
      if (!caseId) return;
      cvd.drawerSeq++;
      var seq = cvd.drawerSeq;
      var previewCase = (cvd.casesItems || []).find(function (cc) { return cc.id === caseId; }) ||
        (cvd.drawerCase && cvd.drawerCase.id === caseId ? cvd.drawerCase : null);
      cvd.drawerLoading = true;
      cvd.drawerClient = null;
      cvd.drawerClientCases = [];
      cvd.drawerRepresentedCases = [];
      cvd.drawerLatestRep = null;
      cvd.drawerCase = previewCase;
      cvd.drawerCaseOwner = null;
      cvd.drawerCaseRepClient = null;
      renderClientsDrawer();

      apiGetJson('/cases/' + encodeURIComponent(caseId), {})
        .then(function (res) {
          if (seq !== cvd.drawerSeq || state.activeView !== 'clients' || state.filters.selectedCaseId !== caseId) return;
          cvd.drawerLoading = false;
          cvd.drawerCase = res && res.caseItem ? normalizeClientCaseRecord(res.caseItem) : null;
          cvd.drawerCaseOwner = res && res.client ? normalizeClientRecord(res.client) : null;
          cvd.drawerCaseRepClient = res && res.representativeClient ? normalizeClientRecord(res.representativeClient) : null;
          renderClientsDrawer();
        })
        .catch(function (err) {
          if (seq !== cvd.drawerSeq || state.activeView !== 'clients') return;
          cvd.drawerLoading = false;
          closeClientsDrawer(true);
          showToast((err && err.message) || 'Не вдалося завантажити деталі справи', 'error');
        });
    }

    function loadServerPage(append) {
      if (!serverMode) return;
      cvd.requestSeq++;
      var seq = cvd.requestSeq;
      var curKey = buildFilterKey();
      var currentList = subTab === 'clients' ? (cvd.clientsItems || []) : (cvd.casesItems || []);
      var offset = append ? currentList.length : 0;
      if (!append) {
        cvd.loading = true;
        cvd.error = '';
      } else {
        cvd.loadingMore = true;
      }
      renderClientsListBody();

      var promise;
      if (subTab === 'clients') {
        promise = apiGetJson('/clients', {
          q: String(state.filters.clientSearch || '').trim(),
          bureau: state.filters.clientBureau || 'ALL',
          category: state.filters.clientCategory || 'ALL',
          onlyMine: state.filters.clientOnlyMine ? '1' : '0',
          limit: '50',
          offset: String(offset)
        });
      } else {
        promise = apiGetJson('/cases', {
          q: String(state.filters.clientSearch || '').trim(),
          bureau: state.filters.clientBureau || 'ALL',
          status: state.filters.caseStatusFilter || 'ALL',
          assigned: state.filters.caseAssignedFilter || 'ALL',
          year: state.filters.caseYearFilter || 'ALL',
          lawCategory: state.filters.caseLawCategoryFilter || 'ALL',
          intakeChannel: state.filters.caseIntakeChannelFilter || 'ALL',
          onlyMine: state.filters.clientOnlyMine ? '1' : '0',
          limit: '50',
          offset: String(offset)
        });
      }

      promise
        .then(function (res) {
          if (seq !== cvd.requestSeq || state.activeView !== 'clients') return;
          cvd.loading = false;
          cvd.loadingMore = false;
          cvd.error = '';
          cvd.loadedKey = curKey;

          if (subTab === 'clients') {
            var clItems = (Array.isArray(res.items) ? res.items : []).map(normalizeClientRecord);
            cvd.clientsItems = append ? (cvd.clientsItems || []).concat(clItems) : clItems;
            cvd.clientsTotal = Number(res.total) || 0;
            cvd.clientsHasMore = Boolean(res.hasMore);
            if (typeof res.totalAll === 'number') {
              state.clientsMeta.totalClients = Number(res.totalAll) || 0;
            }
          } else {
            var ccItems = (Array.isArray(res.items) ? res.items : []).map(normalizeClientCaseRecord);
            cvd.casesItems = append ? (cvd.casesItems || []).concat(ccItems) : ccItems;
            cvd.casesTotal = Number(res.total) || 0;
            cvd.casesHasMore = Boolean(res.hasMore);
            if (typeof res.totalAll === 'number') {
              state.clientsMeta.totalCases = Number(res.totalAll) || 0;
            }
          }
          updateNavBadges();
          updateClientsTabCountBadges();
          renderClientsListBody();
        })
        .catch(function (err) {
          if (seq !== cvd.requestSeq || state.activeView !== 'clients') return;
          cvd.loading = false;
          cvd.loadingMore = false;
          cvd.error = (err && err.message) || 'Помилка завантаження даних з сервера';
          renderClientsListBody();
        });
    }

    function renderClientsDrawer() {
      if (state.activeView !== 'clients') {
        closeClientsDrawer(false);
        return;
      }
      var drEl = document.getElementById('clients-drawer-root');
      if (!drEl) return;

      var wantCaseId = state.filters.selectedCaseId || '';
      var wantClientId = !wantCaseId ? (state.filters.selectedClientId || '') : '';

      if (!wantCaseId && !wantClientId) {
        closeClientsDrawer(false);
        return;
      }

      if (serverMode && cvd.drawerLoading) {
        var loadingTitle = wantCaseId
          ? ((cvd.drawerCase && cvd.drawerCase.case_title) || 'Деталі справи')
          : ((cvd.drawerClient && cvd.drawerClient.full_name) || 'Картка клієнта');
        drEl.classList.remove('hidden');
        drEl.innerHTML =
          '<div class="w-full max-w-2xl bg-light-surface dark:bg-dark-surface h-full shadow-2xl border-l border-light-outline dark:border-dark-outline flex flex-col overflow-hidden">' +
            '<div class="px-gutter-lg py-gutter-md border-b border-light-outline dark:border-dark-outline flex items-center justify-between gap-gutter-sm shrink-0">' +
              '<h2 class="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface truncate">' + esc(loadingTitle) + '</h2>' +
              '<button type="button" id="btn-close-clients-drawer" title="Закрити панель" aria-label="Закрити панель" class="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline dark:border-dark-outline hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
                '<span class="material-symbols-outlined text-[20px]">close</span>' +
              '</button>' +
            '</div>' +
            '<div class="flex-1 flex flex-col items-center justify-center gap-gutter-sm p-gutter-xl text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
              '<span class="material-symbols-outlined text-[32px] animate-spin">progress_activity</span>' +
              '<p class="font-body text-body-md">Завантаження з Cloudflare D1...</p>' +
            '</div>' +
          '</div>';
        var closeBtnLoad = document.getElementById('btn-close-clients-drawer');
        if (closeBtnLoad) closeBtnLoad.addEventListener('click', function () {
          cvd.drawerSeq++;
          cvd.drawerLoading = false;
          closeClientsDrawer(true);
        });
        return;
      }

      var activeCase = null;
      var activeClient = null;
      var ownerClient = null;
      var clCases = [];
      var repCases = [];
      var latestRep = null;

      if (serverMode) {
        if (wantCaseId) {
          activeCase = (cvd.drawerCase && cvd.drawerCase.id === wantCaseId) ? cvd.drawerCase : null;
          ownerClient = (cvd.drawerCaseOwner && activeCase && cvd.drawerCaseOwner.id === activeCase.client_id) ? cvd.drawerCaseOwner : null;
        } else if (wantClientId) {
          activeClient = (cvd.drawerClient && cvd.drawerClient.id === wantClientId) ? cvd.drawerClient : null;
          clCases = (cvd.drawerClientCases || []).filter(function (cc) { return cc.client_id === wantClientId; });
          repCases = (cvd.drawerRepresentedCases || []).filter(function (cc) { return cc.representative_client_id === wantClientId; });
          latestRep = cvd.drawerLatestRep || null;
        }
      } else {
        activeCase = wantCaseId ? (allCasesSorted.find(function (cc) { return cc.id === wantCaseId; }) || null) : null;
        ownerClient = activeCase ? (clientsById[activeCase.client_id] || null) : null;
        activeClient = !activeCase && wantClientId ? (clientsById[wantClientId] || null) : null;
        clCases = activeClient ? (casesByClientId[activeClient.id] || []) : [];
        repCases = activeClient ? (repCasesByRepId[activeClient.id] || []) : [];
        if (activeClient) {
          var latestRepCase = clCases.find(function (cc) { return cc.representative_client_id && cc.representative_type; });
          if (latestRepCase && clientsById[latestRepCase.representative_client_id]) {
            latestRep = {
              client: clientsById[latestRepCase.representative_client_id],
              type: latestRepCase.representative_type,
              basis: latestRepCase.representative_basis || '',
              case_id: latestRepCase.id,
              case_title: latestRepCase.case_title || '',
              created_at: latestRepCase.created_at || ''
            };
          }
        }
      }

      if (!activeCase && !activeClient) {
        closeClientsDrawer(false);
        return;
      }

      if (activeCase) {
        drEl.classList.remove('hidden');
        drEl.innerHTML =
          '<div class="w-full max-w-2xl bg-light-surface dark:bg-dark-surface h-full shadow-2xl border-l border-light-outline dark:border-dark-outline flex flex-col overflow-hidden">' +
            '<div class="px-gutter-lg py-gutter-md border-b border-light-outline dark:border-dark-outline flex items-start justify-between gap-gutter-sm bg-light-surface dark:bg-dark-surface shrink-0">' +
              '<div class="min-w-0 flex flex-col gap-0.5">' +
                '<span class="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">Деталі справи</span>' +
                '<h2 class="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface truncate">' + esc(ownerClient ? ownerClient.full_name : (activeCase.client_full_name || 'Клієнта не знайдено')) + '</h2>' +
              '</div>' +
              '<div class="flex items-center gap-gutter-xs shrink-0">' +
                (ownerClient
                  ? '<button type="button" id="btn-drawer-goto-client" class="inline-flex items-center gap-1.5 px-gutter-sm py-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover font-label text-label-md">' +
                      '<span class="material-symbols-outlined text-[16px]">person</span><span>До картки клієнта</span>' +
                    '</button>'
                  : '') +
                '<button type="button" id="btn-close-clients-drawer" title="Закрити панель" aria-label="Закрити панель" class="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline dark:border-dark-outline hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
                  '<span class="material-symbols-outlined text-[20px]">close</span>' +
                '</button>' +
              '</div>' +
            '</div>' +
            '<div class="flex-1 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">' +
              (ownerClient
                ? '<div class="p-gutter-sm rounded-md border border-light-outline dark:border-dark-outline bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm text-body-sm">' +
                    '<div><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Клієнт</span><span class="font-semibold">' + esc(ownerClient.full_name) + '</span></div>' +
                    '<div><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Телефон</span><span class="font-mono tabular-nums">' + esc(ownerClient.phone || '—') + '</span></div>' +
                    '<div><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Адреса</span><span>' + esc(ownerClient.address || '—') + '</span></div>' +
                  '</div>'
                : '') +
              renderCaseDetailCardHtml(activeCase, ownerClient) +
            '</div>' +
          '</div>';

        var closeBtn1 = document.getElementById('btn-close-clients-drawer');
        if (closeBtn1) closeBtn1.addEventListener('click', function () { closeClientsDrawer(true); });

        var gotoClientBtn = document.getElementById('btn-drawer-goto-client');
        if (gotoClientBtn && ownerClient) {
          gotoClientBtn.addEventListener('click', function () {
            state.filters.clientsSubTab = 'clients';
            state.filters.selectedCaseId = '';
            state.filters.selectedClientId = ownerClient.id;
            if (serverMode) {
              cvd.loadedKey = '';
              cvd.drawerClient = null;
              cvd.drawerClientCases = [];
            }
            renderClientsView(container);
          });
        }

        bindCaseDetailActions(drEl, ownerClient, function (mutKind) {
          if (serverMode) {
            if (mutKind === 'delete') closeClientsDrawer(true);
            else renderClientsDrawer();
            renderClientsListBody();
          } else {
            renderClientsView(container);
          }
        });
        return;
      }

      var clAppts = getClientAppointments(activeClient);
      var clStaff = activeClient.staff_id ? getStaffById(activeClient.staff_id) : null;

      var casesHtml = !clCases.length
        ? '<div class="p-gutter-lg rounded-md border border-dashed border-light-outline dark:border-dark-outline text-center flex flex-col items-center gap-gutter-sm">' +
            '<p class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">У цього клієнта ще немає внесених справ БВПД та наказів.</p>' +
            '<button type="button" id="btn-add-first-case" class="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">' +
              '<span class="material-symbols-outlined text-[16px]">create_new_folder</span>' +
              '<span>Додати справу з наказами</span>' +
            '</button>' +
          '</div>'
        : clCases.map(function (cc) { return renderCaseDetailCardHtml(cc, activeClient); }).join('');

      var apptsHistHtml = !clAppts.length
        ? '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Попередніх записів на прийом за цим клієнтом поки немає.</p>'
        : clAppts.slice(0, 6).map(function (a) {
            return (
              '<div class="flex flex-wrap items-center justify-between gap-2 py-2 border-b last:border-b-0 border-light-outline dark:border-dark-outline text-body-sm">' +
                '<div class="flex items-center gap-2">' +
                  '<span class="font-mono tabular-nums font-semibold">' + esc(formatUaShortDate(a.visit_date)) + ' ' + esc(a.visit_time) + '</span>' +
                  '<span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(getBureauShortName(a.bureau_id)) + '</span>' +
                '</div>' +
                '<span class="px-2 py-0.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant font-label text-label-sm">' + esc(a.status) + '</span>' +
              '</div>'
            );
          }).join('');

      var repClientsCount = new Set(repCases.map(function (rc) { return rc.client_id; }).filter(Boolean)).size;
      var repSectionHtml = !repCases.length
        ? ''
        : (
            '<section class="bg-light-surface dark:bg-dark-surface border border-light-primary/35 dark:border-dark-primary/35 rounded-md p-gutter-md flex flex-col gap-gutter-sm">' +
              '<div class="flex flex-wrap items-center justify-between gap-2">' +
                '<h3 class="font-headline text-title-lg flex items-center gap-1.5">' +
                  '<span class="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary">groups</span>' +
                  '<span>Представляє інтереси клієнтів (' + repClientsCount + ')</span>' +
                '</h3>' +
                '<span class="px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">Справ: ' + repCases.length + '</span>' +
              '</div>' +
              '<div class="divide-y divide-light-outline/60 dark:divide-dark-outline/60">' +
                repCases.map(function (rc) {
                  var rcOwner = serverMode ? null : (clientsById[rc.client_id] || null);
                  var rcOwnerName = rc.client_full_name || (rcOwner ? rcOwner.full_name : 'Клієнт');
                  return (
                    '<div class="py-2 first:pt-0 last:pb-0 flex flex-wrap items-start justify-between gap-2">' +
                      '<div class="min-w-0 flex-1 flex flex-col gap-0.5">' +
                        '<div class="flex flex-wrap items-center gap-1.5">' +
                          '<button type="button" data-jump-client-id="' + esc(rc.client_id) + '" class="font-title text-title-sm text-light-primary dark:text-dark-primary hover:underline text-left">' + esc(rcOwnerName) + '</button>' +
                          '<span class="px-1.5 py-0.5 rounded border border-light-primary/30 dark:border-dark-primary/30 bg-light-primary-tint/50 dark:bg-dark-primary-tint/40 font-label text-[10px]">' + esc(rc.representative_type || 'Представник') + '</span>' +
                          '<span class="px-1.5 py-0.5 rounded-full border font-label text-[10px] ' + getCaseStatusBadgeClass(rc.status) + '">' + esc(rc.status || 'Активна') + '</span>' +
                        '</div>' +
                        '<p class="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface truncate">' + esc(rc.case_title || rc.service_type || 'Справа БВПД') + '</p>' +
                        (rc.representative_basis ? '<p class="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(rc.representative_basis) + '</p>' : '') +
                      '</div>' +
                      '<button type="button" data-jump-case-id="' + esc(rc.id) + '" class="inline-flex items-center gap-1 px-2 py-1 rounded border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary font-label text-[11px] shrink-0">' +
                        '<span class="material-symbols-outlined text-[14px]">folder_open</span><span>До справи</span>' +
                      '</button>' +
                    '</div>'
                  );
                }).join('') +
              '</div>' +
            '</section>'
          );

      drEl.classList.remove('hidden');
      drEl.innerHTML =
        '<div class="w-full max-w-2xl bg-light-surface dark:bg-dark-surface h-full shadow-2xl border-l border-light-outline dark:border-dark-outline flex flex-col overflow-hidden">' +
          '<div class="px-gutter-lg py-gutter-md border-b border-light-outline dark:border-dark-outline flex items-start justify-between gap-gutter-sm bg-light-surface dark:bg-dark-surface shrink-0">' +
            '<div class="min-w-0 flex flex-col gap-1">' +
              '<h2 class="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">' + esc(activeClient.full_name) + '</h2>' +
              '<div class="flex flex-wrap items-center gap-2 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
                (clCases.length === 0 && repCases.length > 0 ? '<span class="px-2 py-0.5 rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">Представник</span>' : '') +
                (activeClient.bureau_id ? '<span class="px-2 py-0.5 rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">' + esc(getBureauShortName(activeClient.bureau_id)) + '</span>' : '') +
                (clStaff ? '<span>Прийняв: <strong>' + esc(clStaff.full_name) + '</strong></span>' : '') +
                (activeClient.category ? '<span>· ' + esc(activeClient.category) + '</span>' : '') +
              '</div>' +
            '</div>' +
            '<div class="flex items-center gap-gutter-xs shrink-0">' +
              '<button type="button" id="btn-edit-client" class="inline-flex items-center gap-1 px-gutter-sm py-1.5 rounded border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md">' +
                '<span class="material-symbols-outlined text-[16px]">edit</span><span>Редагувати</span>' +
              '</button>' +
              (canDeleteClient(activeClient)
                ? '<button type="button" id="btn-delete-client" title="Видалити клієнта" aria-label="Видалити клієнта" class="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline dark:border-dark-outline hover:border-light-critical dark:hover:border-dark-critical text-light-critical dark:text-dark-critical">' +
                    '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>' +
                  '</button>'
                : '') +
              '<button type="button" id="btn-close-clients-drawer" title="Закрити панель" aria-label="Закрити панель" class="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline dark:border-dark-outline hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
                '<span class="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>' +
              '</button>' +
            '</div>' +
          '</div>' +

          '<div class="flex-1 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">' +
            '<section class="bg-light-surface-variant/30 dark:bg-dark-surface-variant/30 border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
              '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-sm text-body-sm">' +
                '<div><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Телефон</span><span class="font-mono tabular-nums">' + esc(activeClient.phone || '—') + '</span></div>' +
                '<div><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Email</span><span>' + esc(activeClient.email || '—') + '</span></div>' +
                '<div><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Дата народження</span><span class="font-mono tabular-nums">' + esc(activeClient.birth_date || '—') + '</span></div>' +
                '<div><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">РНОКПП (ІПН)</span><span class="font-mono tabular-nums">' +
                  esc(activeClient.rnokpp || (activeClient.rnokpp_status === 'child' ? 'Без РНОКПП (дитина)' : (activeClient.rnokpp_status === 'refused' ? 'Відмова від РНОКПП' : (activeClient.rnokpp_status === 'not_specified' ? 'Не зазначено клієнтом' : '—')))) +
                '</span></div>' +
                '<div class="sm:col-span-2"><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Паспорт / документ особи</span><span>' + esc(activeClient.passport_info || '—') + '</span></div>' +
                '<div class="sm:col-span-2 lg:col-span-3"><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Адреса проживання / поштова адреса</span><span>' + esc(activeClient.address || '—') + '</span></div>' +
                (activeClient.notes ? '<div class="sm:col-span-2 lg:col-span-3"><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Нотатки</span><span>' + esc(activeClient.notes) + '</span></div>' : '') +
              '</div>' +

              '<div class="flex flex-wrap items-center gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
                '<button type="button" id="btn-client-to-appt" class="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">' +
                  '<span class="material-symbols-outlined text-[16px]">calendar_add_on</span><span>Записати на прийом</span>' +
                '</button>' +
                '<button type="button" id="btn-client-to-bvpd" class="inline-flex items-center gap-1.5 px-gutter-sm py-gutter-xs rounded border border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint">' +
                  '<span class="material-symbols-outlined text-[16px]">description</span><span>Заява БВПД</span>' +
                '</button>' +
                '<button type="button" id="btn-client-to-nakaz10" class="inline-flex items-center gap-1.5 px-gutter-sm py-gutter-xs rounded border border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint">' +
                  '<span class="material-symbols-outlined text-[16px]">folder_shared</span><span>Справа (Досьє)</span>' +
                '</button>' +
              '</div>' +
            '</section>' +

            repSectionHtml +

            '<section class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
              '<div class="flex flex-wrap items-center justify-between gap-gutter-sm">' +
                '<div>' +
                  '<h3 class="font-headline text-title-lg">Окремі справи БВПД та реквізити наказів (' + clCases.length + ')</h3>' +
                  '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">За замовчуванням: наказ про надання БВПД та наказ про уповноваження; додаткові документи додаються у хронологічному порядку (формат дати дд.мм.рррр)</p>' +
                '</div>' +
                '<button type="button" id="btn-add-case" class="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">' +
                  '<span class="material-symbols-outlined text-[17px]">create_new_folder</span><span>Додати справу</span>' +
                '</button>' +
              '</div>' +
              '<div class="flex flex-col gap-gutter-sm">' + casesHtml + '</div>' +
            '</section>' +

            '<section class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs">' +
              '<h3 class="font-title text-title-md">Історія прийомів у Планері (' + clAppts.length + ')</h3>' +
              apptsHistHtml +
            '</section>' +
          '</div>' +
        '</div>';

      var closeBtn2 = document.getElementById('btn-close-clients-drawer');
      if (closeBtn2) closeBtn2.addEventListener('click', function () { closeClientsDrawer(true); });

      var editClBtn = document.getElementById('btn-edit-client');
      if (editClBtn) editClBtn.addEventListener('click', function () { openClientModal(activeClient); });

      var delClBtn = document.getElementById('btn-delete-client');
      if (delClBtn) {
        delClBtn.addEventListener('click', function () {
          var delId = activeClient.id;
          state.db.Clients = (state.db.Clients || []).filter(function (c) { return c.id !== delId; });
          state.db.ClientCases = (state.db.ClientCases || []).filter(function (cc) { return cc.client_id !== delId; });
          state.filters.selectedClientId = '';
          closeClientsDrawer(false);
          saveDbToCache();
          if (serverMode) {
            refreshServerClientsAfterMutation({ deletedClientId: delId, skipRender: true });
          }
          var syncP = syncMutationToCloud('delete', 'Clients', { id: delId });
          if (serverMode) {
            renderClientsListBody();
            Promise.resolve(syncP).then(function () {
              fetchClientsMeta();
              loadServerPage(false);
            });
          } else {
            renderCurrentView();
          }
          showToast('Картку клієнта та її справи видалено', 'safe');
        });
      }

      var clToAppt = document.getElementById('btn-client-to-appt');
      if (clToAppt) {
        clToAppt.addEventListener('click', function () {
          openAppointmentModal({
            bureau_id: (activeClient.bureau_id && activeClient.bureau_id !== 'DEPT') ? activeClient.bureau_id : ((state.currentUser && state.currentUser.bureau_id !== 'DEPT') ? state.currentUser.bureau_id : 'B4'),
            staff_id: activeClient.staff_id || '',
            client_name: activeClient.full_name || '',
            client_phone: formatUaPhone(activeClient.phone),
            fromClientId: activeClient.id
          });
        });
      }

      var clToBvpd = document.getElementById('btn-client-to-bvpd');
      if (clToBvpd) clToBvpd.addEventListener('click', function () { openModuleWithClient('bvpd', activeClient, null, latestRep); });

      var clToNakaz = document.getElementById('btn-client-to-nakaz10');
      if (clToNakaz) clToNakaz.addEventListener('click', function () { openModuleWithClient('nakaz10', activeClient, null); });

      var addCaseBtn = document.getElementById('btn-add-case');
      if (addCaseBtn) addCaseBtn.addEventListener('click', function () { openClientCaseModal(activeClient, null); });
      var addFirstCaseBtn = document.getElementById('btn-add-first-case');
      if (addFirstCaseBtn) addFirstCaseBtn.addEventListener('click', function () { openClientCaseModal(activeClient, null); });

      bindCaseDetailActions(drEl, activeClient, function () {
        if (serverMode) {
          renderClientsDrawer();
          renderClientsListBody();
        } else {
          renderClientsView(container);
        }
      });
    }

    function renderClientsListBody() {
      if (!listEl) return;

      if (serverMode && cvd.loading) {
        listEl.innerHTML =
          '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-xl text-center flex flex-col items-center gap-gutter-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
            '<span class="material-symbols-outlined text-[32px] animate-spin">progress_activity</span>' +
            '<p class="font-body text-body-md">Пошук у Cloudflare D1...</p>' +
          '</div>';
        return;
      }

      if (serverMode && cvd.error) {
        listEl.innerHTML =
          '<div class="bg-light-surface dark:bg-dark-surface border border-light-critical dark:border-dark-critical rounded-md p-gutter-xl text-center flex flex-col items-center gap-gutter-sm text-light-critical dark:text-dark-critical">' +
            '<span class="material-symbols-outlined text-[32px]">cloud_off</span>' +
            '<p class="font-body text-body-md">' + esc(cvd.error) + '</p>' +
            '<button type="button" id="btn-retry-clients-fetch" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">Повторити</button>' +
          '</div>';
        var retryBtn = document.getElementById('btn-retry-clients-fetch');
        if (retryBtn) retryBtn.addEventListener('click', function () { loadServerPage(false); });
        return;
      }

      if (subTab === 'clients') {
        var visibleClients = [];
        var filteredClientsTotal = 0;
        var hasMoreClients = false;
        var hasAnyClientsInDb = clientsCountDisplay > 0;

        if (serverMode) {
          visibleClients = cvd.clientsItems || [];
          filteredClientsTotal = Number(cvd.clientsTotal) || 0;
          hasMoreClients = Boolean(cvd.clientsHasMore);
          if (visibleClients.length) hasAnyClientsInDb = true;
        } else {
          var q = String(state.filters.clientSearch || '').trim().toLowerCase();
          var bFilter = state.filters.clientBureau || 'ALL';
          var catFilter = state.filters.clientCategory || 'ALL';
          var onlyMine = Boolean(state.filters.clientOnlyMine);
          var curUserId = state.currentUser ? state.currentUser.id : '';

          var filteredClients = allClients.filter(function (c) {
            var clientCases = casesByClientId[c.id] || [];
            if (bFilter !== 'ALL' && c.bureau_id !== bFilter) {
              var casesBurMatch = clientCases.some(function (cc) { return cc.bureau_id === bFilter; });
              if (!casesBurMatch) return false;
            }
            if (catFilter !== 'ALL') {
              var normCat = normalizeClientCategory(c.category);
              if (catFilter === '__EMPTY__') {
                if (normCat) return false;
              } else if (normCat !== catFilter) {
                return false;
              }
            }
            if (onlyMine && curUserId) {
              var isOwner = c.staff_id === curUserId || c.created_by === curUserId;
              var hasMyCase = clientCases.some(function (cc) { return cc.staff_id === curUserId || cc.created_by === curUserId; });
              if (!isOwner && !hasMyCase) return false;
            }
            if (!q) return true;
            var hay = [
              c.full_name, c.phone, normalizePhoneDigits(c.phone), c.email, c.address, c.passport_info, c.rnokpp, c.category, c.notes
            ].concat(clientCases.map(function (cc) {
              var extraText = parseCaseExtraOrders(cc).map(function (d) {
                return [getExtraDocTypeLabel(d.type, cc.assigned_type), d.num, d.date, d.lawyer_name].join(' ');
              }).join(' ');
              return [
                cc.kias_number, cc.service_type, cc.case_title, cc.assigned_type, cc.lawyer_name, cc.auth_lawyer_name, cc.notes,
                cc.grant_order_num, cc.grant_order_date,
                cc.auth_order_num, cc.auth_order_date,
                cc.replace_order_num, cc.replace_order_date,
                cc.terminate_order_num, cc.terminate_order_date,
                extraText
              ].join(' ');
            })).join(' ').toLowerCase();
            return hay.indexOf(q) !== -1;
          });

          var limitC = state.filters.clientsLimit || 50;
          visibleClients = filteredClients.slice(0, limitC);
          filteredClientsTotal = filteredClients.length;
          hasMoreClients = filteredClients.length > visibleClients.length;
        }

        if (!visibleClients.length) {
          listEl.innerHTML =
            '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-xl text-center flex flex-col items-center gap-gutter-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
              '<span class="material-symbols-outlined text-[32px]">person_search</span>' +
              '<p class="font-body text-body-md">' + (hasAnyClientsInDb ? 'Клієнтів за заданим фільтром не знайдено.' : 'У базі ще немає жодного клієнта.') + '</p>' +
              (!hasAnyClientsInDb
                ? '<button type="button" id="btn-empty-new-client" class="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">' +
                    '<span class="material-symbols-outlined text-[16px]">person_add</span><span>Додати першого клієнта</span>' +
                  '</button>'
                : '') +
            '</div>';
          var emptyBtn = document.getElementById('btn-empty-new-client');
          if (emptyBtn) emptyBtn.addEventListener('click', function () { openClientModal(null); });
          return;
        }

        listEl.innerHTML =
          '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md overflow-hidden">' +
            '<div class="hidden md:grid md:grid-cols-[minmax(190px,1.4fr)_minmax(190px,1.6fr)_minmax(130px,0.9fr)_minmax(160px,1.1fr)_96px] gap-gutter-sm px-gutter-md py-gutter-xs bg-light-surface-variant/70 dark:bg-dark-surface-variant/70 border-b border-light-outline dark:border-dark-outline font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
              '<span>ПІБ</span>' +
              '<span>Адреса</span>' +
              '<span>Телефон</span>' +
              '<span>Електронна пошта</span>' +
              '<span class="text-right">Справи</span>' +
            '</div>' +
            '<div class="divide-y divide-light-outline dark:divide-dark-outline">' +
              visibleClients.map(function (c) {
                var cCasesCount = serverMode ? (Number(c.cases_count) || 0) : ((casesByClientId[c.id] || []).length);
                var cRepCount = serverMode
                  ? (Number(c.represented_count) || 0)
                  : new Set((repCasesByRepId[c.id] || []).map(function (rc) { return rc.client_id; }).filter(Boolean)).size;
                var isRepOnly = cCasesCount === 0 && cRepCount > 0;
                var isSel = state.filters.selectedClientId === c.id;
                return (
                  '<button type="button" data-open-client-drawer="' + esc(c.id) + '" aria-label="Відкрити картку клієнта: ' + esc(c.full_name) + '" class="w-full text-left px-gutter-md py-gutter-sm grid grid-cols-1 md:grid-cols-[minmax(190px,1.4fr)_minmax(190px,1.6fr)_minmax(130px,0.9fr)_minmax(160px,1.1fr)_96px] gap-1.5 md:gap-gutter-sm items-center transition-colors duration-state-change hover:bg-light-surface-variant/50 dark:hover:bg-dark-surface-variant/50 ' +
                    (isSel ? 'bg-light-primary-tint/55 dark:bg-dark-primary-tint/55 border-l-4 border-l-light-primary dark:border-l-dark-primary' : '') + '">' +
                    '<span class="flex items-center gap-1.5 min-w-0">' +
                      '<span class="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate" title="' + esc(c.full_name) + '">' + esc(c.full_name) + '</span>' +
                      (isRepOnly ? '<span class="shrink-0 px-1.5 py-0.5 rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-[10px]">Представник</span>' : '') +
                    '</span>' +
                    '<span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2" title="' + esc(c.address || '') + '">' +
                      '<span class="md:hidden font-label text-label-sm">Адреса: </span>' + esc(c.address || '—') +
                    '</span>' +
                    '<span class="font-mono text-body-sm tabular-nums text-light-on-surface dark:text-dark-on-surface truncate">' +
                      '<span class="md:hidden font-sans font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Тел.: </span>' + esc(c.phone || '—') +
                    '</span>' +
                    '<span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate" title="' + esc(c.email || '') + '">' +
                      '<span class="md:hidden font-label text-label-sm">Email: </span>' + esc(c.email || '—') +
                    '</span>' +
                    '<span class="flex md:justify-end">' +
                      '<span class="px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm tabular-nums">' +
                        '<span class="md:hidden">Справ: </span>' + cCasesCount +
                      '</span>' +
                    '</span>' +
                  '</button>'
                );
              }).join('') +
            '</div>' +
          '</div>' +
          (hasMoreClients
            ? '<button type="button" data-load-more-clients="1"' + (serverMode && cvd.loadingMore ? ' disabled' : '') + ' class="mt-gutter-sm w-full py-gutter-sm px-gutter-md rounded-md border border-dashed border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary hover:bg-light-primary-tint/40 dark:hover:bg-dark-primary-tint/40 font-label text-label-md disabled:opacity-60">' +
                ((serverMode && cvd.loadingMore)
                  ? 'Завантаження...'
                  : ('Показати ще (показано ' + visibleClients.length + ' з ' + filteredClientsTotal + ')')) +
              '</button>'
            : '');

        listEl.querySelectorAll('[data-open-client-drawer]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var cid = btn.getAttribute('data-open-client-drawer') || '';
            state.filters.selectedCaseId = '';
            state.filters.selectedClientId = cid;
            renderClientsListBody();
            if (serverMode) openClientDrawerFromServer(cid);
            else renderClientsDrawer();
          });
        });

        var loadMoreClientsBtn = listEl.querySelector('[data-load-more-clients]');
        if (loadMoreClientsBtn) {
          loadMoreClientsBtn.addEventListener('click', function () {
            if (serverMode) {
              loadServerPage(true);
            } else {
              state.filters.clientsLimit = (state.filters.clientsLimit || 50) + 50;
              renderClientsListBody();
            }
          });
        }
        return;
      }

      var visibleCases = [];
      var filteredCasesTotal = 0;
      var hasMoreCases = false;
      var hasAnyCasesInDb = casesCountDisplay > 0;

      if (serverMode) {
        visibleCases = cvd.casesItems || [];
        filteredCasesTotal = Number(cvd.casesTotal) || 0;
        hasMoreCases = Boolean(cvd.casesHasMore);
        if (visibleCases.length) hasAnyCasesInDb = true;
      } else {
        var qC = String(state.filters.clientSearch || '').trim().toLowerCase();
        var bFilterC = state.filters.clientBureau || 'ALL';
        var onlyMineC = Boolean(state.filters.clientOnlyMine);
        var curUserIdC = state.currentUser ? state.currentUser.id : '';
        var statusFilter = state.filters.caseStatusFilter || 'ALL';
        var assignedFilter = state.filters.caseAssignedFilter || 'ALL';
        var yearFilter = state.filters.caseYearFilter || 'ALL';
        var lawCatFilter = state.filters.caseLawCategoryFilter || 'ALL';
        var intakeFilter = state.filters.caseIntakeChannelFilter || 'ALL';

        var filteredCases = allCasesSorted.filter(function (cc) {
          var cl = clientsById[cc.client_id] || null;
          var chron = getCaseChronology(cc);
          if (bFilterC !== 'ALL') {
            var matchBur = (cc.bureau_id === bFilterC) ||
              (chron.effectiveBureauId === bFilterC) ||
              (!cc.bureau_id && !chron.effectiveBureauId && cl && cl.bureau_id === bFilterC);
            if (!matchBur) return false;
          }
          if (yearFilter !== 'ALL' && extractCaseYearClient(cc) !== yearFilter) return false;
          if (statusFilter !== 'ALL' && (cc.status || 'Активна') !== statusFilter) return false;
          if (lawCatFilter === '__EMPTY__' && String(cc.law_category || '').trim() !== '') return false;
          if (lawCatFilter !== 'ALL' && lawCatFilter !== '__EMPTY__' && String(cc.law_category || '').trim() !== lawCatFilter) return false;
          var normIntake = normalizeCaseIntakeChannel(cc.intake_channel);
          if (intakeFilter === '__EMPTY__' && normIntake !== '') return false;
          if (intakeFilter !== 'ALL' && intakeFilter !== '__EMPTY__' && normIntake !== intakeFilter) return false;
          var normAssigned = normalizeCaseAssignedType(cc.assigned_type);
          if (assignedFilter !== 'ALL' && normAssigned !== assignedFilter) return false;
          if (onlyMineC && curUserIdC) {
            var matchMine = cc.staff_id === curUserIdC || cc.created_by === curUserIdC || chron.effectiveStaffId === curUserIdC;
            if (!matchMine) return false;
          }
          if (!qC) return true;
          var effStaff = chron.effectiveStaffId ? getStaffById(chron.effectiveStaffId) : null;
          var extraText = parseCaseExtraOrders(cc).map(function (d) {
            return [getExtraDocTypeLabel(d.type, cc.assigned_type), d.num, d.date, d.lawyer_name].join(' ');
          }).join(' ');
          var hay = [
            cl ? cl.full_name : '',
            cl ? cl.phone : '',
            cl ? normalizePhoneDigits(cl.phone) : '',
            cl ? cl.rnokpp : '',
            cc.service_type,
            cc.law_category,
            cc.law_subcategory,
            cc.case_title,
            cc.kias_number,
            cc.assigned_type,
            cc.lawyer_name,
            cc.auth_lawyer_name,
            cc.notes,
            cc.grant_order_num, cc.grant_order_date,
            cc.auth_order_num, cc.auth_order_date,
            cc.replace_order_num, cc.replace_order_date,
            cc.terminate_order_num, cc.terminate_order_date,
            cc.representative_type,
            cc.representative_name,
            cc.representative_phone,
            normalizePhoneDigits(cc.representative_phone),
            cc.representative_basis,
            normalizeCaseIntakeChannel(cc.intake_channel),
            effStaff ? effStaff.full_name : '',
            effStaff ? shortName(effStaff.full_name) : '',
            extraText
          ].join(' ').toLowerCase();
          return hay.indexOf(qC) !== -1;
        });

        var limitCases = state.filters.casesLimit || 50;
        visibleCases = filteredCases.slice(0, limitCases);
        filteredCasesTotal = filteredCases.length;
        hasMoreCases = filteredCases.length > visibleCases.length;
      }

      if (!visibleCases.length) {
        listEl.innerHTML =
          '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-xl text-center flex flex-col items-center gap-gutter-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
            '<span class="material-symbols-outlined text-[32px]">folder_off</span>' +
            '<p class="font-body text-body-md">' + (hasAnyCasesInDb ? 'Справ за заданим фільтром не знайдено.' : 'У базі ще немає жодної справи.') + '</p>' +
          '</div>';
        return;
      }

      listEl.innerHTML =
        '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md overflow-hidden">' +
          '<div class="hidden md:grid md:grid-cols-[minmax(180px,1.2fr)_minmax(170px,1.1fr)_minmax(220px,1.7fr)_minmax(145px,0.9fr)] gap-gutter-sm px-gutter-md py-gutter-xs bg-light-surface-variant/70 dark:bg-dark-surface-variant/70 border-b border-light-outline dark:border-dark-outline font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
            '<span>ПІБ</span>' +
            '<span>Вид правничої послуги</span>' +
            '<span>Назва справи / суть правового питання</span>' +
            '<span>Призначено</span>' +
          '</div>' +
          '<div class="divide-y divide-light-outline dark:divide-dark-outline">' +
            visibleCases.map(function (cc) {
              var cl = serverMode ? null : (clientsById[cc.client_id] || null);
              var clName = (cc.client_full_name || (cl ? cl.full_name : '') || 'Клієнта не знайдено');
              var chron = getCaseChronology(cc);
              var assignedNorm = normalizeCaseAssignedType(cc.assigned_type);
              var isLawyer = assignedNorm === 'Адвокат';
              var ccStaff = (!isLawyer && assignedNorm === 'Працівник' && chron.hasValidActiveExecutor && chron.effectiveStaffId) ? getStaffById(chron.effectiveStaffId) : null;
              var assignedBadgeHtml = '';
              if (assignedNorm === 'Повернення') {
                assignedBadgeHtml = '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-label text-label-sm">Повернення</span>';
              } else if (assignedNorm === 'Відмова') {
                assignedBadgeHtml = '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-sm">Відмова</span>';
              } else if (isLawyer) {
                assignedBadgeHtml = '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">Адвокат</span>';
              } else if (ccStaff) {
                assignedBadgeHtml = '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container font-label text-label-sm">' + esc(shortName(ccStaff.full_name)) + '</span>';
              } else {
                assignedBadgeHtml = '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">Очікує наказ</span>';
              }
              var isSel = state.filters.selectedCaseId === cc.id;
              return (
                '<button type="button" data-open-case-drawer="' + esc(cc.id) + '" aria-label="Відкрити справу: ' + esc(cc.case_title || clName) + '" class="w-full text-left px-gutter-md py-gutter-sm grid grid-cols-1 md:grid-cols-[minmax(180px,1.2fr)_minmax(170px,1.1fr)_minmax(220px,1.7fr)_minmax(145px,0.9fr)] gap-1.5 md:gap-gutter-sm items-center transition-colors duration-state-change hover:bg-light-surface-variant/50 dark:hover:bg-dark-surface-variant/50 ' +
                  (isSel ? 'bg-light-primary-tint/55 dark:bg-dark-primary-tint/55 border-l-4 border-l-light-primary dark:border-l-dark-primary' : '') + '">' +
                  '<span class="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate" title="' + esc(clName) + '">' + esc(clName) + '</span>' +
                  '<span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2" title="' + esc(cc.service_type || '') + '">' +
                    '<span class="md:hidden font-label text-label-sm">Послуга: </span>' + esc(cc.service_type || '—') +
                  '</span>' +
                  '<span class="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface line-clamp-2" title="' + esc(cc.case_title || '') + '">' +
                    esc(cc.case_title || 'Справа БВПД без назви') +
                    ((cc.law_category || cc.law_subcategory)
                      ? '<span class="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate mt-0.5">' + esc([cc.law_category, cc.law_subcategory].filter(Boolean).join(' · ')) + '</span>'
                      : '') +
                  '</span>' +
                  '<span class="flex items-center gap-1.5 flex-wrap">' + assignedBadgeHtml +
                    (normalizeCaseIntakeChannel(cc.intake_channel)
                      ? '<span class="inline-flex items-center px-2 py-0.5 rounded-full border font-label text-[11px] ' + getIntakeChannelBadgeClass(cc.intake_channel) + '">' + esc(normalizeCaseIntakeChannel(cc.intake_channel)) + '</span>'
                      : '') +
                  '</span>' +
                '</button>'
              );
            }).join('') +
          '</div>' +
        '</div>' +
        (hasMoreCases
          ? '<button type="button" data-load-more-cases="1"' + (serverMode && cvd.loadingMore ? ' disabled' : '') + ' class="mt-gutter-sm w-full py-gutter-sm px-gutter-md rounded-md border border-dashed border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary hover:bg-light-primary-tint/40 dark:hover:bg-dark-primary-tint/40 font-label text-label-md disabled:opacity-60">' +
              ((serverMode && cvd.loadingMore)
                ? 'Завантаження...'
                : ('Показати ще (показано ' + visibleCases.length + ' з ' + filteredCasesTotal + ')')) +
            '</button>'
          : '');

      listEl.querySelectorAll('[data-open-case-drawer]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var cid = btn.getAttribute('data-open-case-drawer') || '';
          state.filters.selectedClientId = '';
          state.filters.selectedCaseId = cid;
          renderClientsListBody();
          if (serverMode) openCaseDrawerFromServer(cid);
          else renderClientsDrawer();
        });
      });

      var loadMoreCasesBtn = listEl.querySelector('[data-load-more-cases]');
      if (loadMoreCasesBtn) {
        loadMoreCasesBtn.addEventListener('click', function () {
          if (serverMode) {
            loadServerPage(true);
          } else {
            state.filters.casesLimit = (state.filters.casesLimit || 50) + 50;
            renderClientsListBody();
          }
        });
      }
    }

    if (serverMode) {
      var curKey = buildFilterKey();
      var hasCachedList = subTab === 'clients' ? (cvd.clientsItems && cvd.clientsItems.length > 0) : (cvd.casesItems && cvd.casesItems.length > 0);
      if (cvd.loadedKey !== curKey || !hasCachedList) {
        loadServerPage(false);
      } else {
        renderClientsListBody();
      }
      if (state.filters.selectedCaseId) {
        if (cvd.drawerCase && cvd.drawerCase.id === state.filters.selectedCaseId && !cvd.drawerLoading) {
          renderClientsDrawer();
        } else {
          openCaseDrawerFromServer(state.filters.selectedCaseId);
        }
      } else if (state.filters.selectedClientId) {
        if (cvd.drawerClient && cvd.drawerClient.id === state.filters.selectedClientId && !cvd.drawerLoading) {
          renderClientsDrawer();
        } else {
          openClientDrawerFromServer(state.filters.selectedClientId);
        }
      } else {
        renderClientsDrawer();
      }
    } else {
      renderClientsListBody();
      renderClientsDrawer();
    }

    container.querySelectorAll('[data-clients-tab]').forEach(function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        var nextTab = tabBtn.getAttribute('data-clients-tab') === 'cases' ? 'cases' : 'clients';
        if (state.filters.clientsSubTab === nextTab) return;
        state.filters.clientsSubTab = nextTab;
        syncUrlHash('clients', nextTab, false);
        state.filters.selectedClientId = '';
        state.filters.selectedCaseId = '';
        if (serverMode) cvd.loadedKey = '';
        closeClientsDrawer(false);
        renderClientsView(container);
      });
    });

    var searchEl = document.getElementById('client-search-input');
    if (searchEl) {
      searchEl.addEventListener('input', debounce(function () {
        state.filters.clientSearch = searchEl.value;
        state.filters.clientsLimit = 50;
        state.filters.casesLimit = 50;
        if (serverMode) loadServerPage(false);
        else renderClientsListBody();
      }, serverMode ? 240 : 180));
    }
    var burSel = document.getElementById('client-bureau-filter');
    if (burSel) {
      burSel.addEventListener('change', function () {
        state.filters.clientBureau = burSel.value;
        state.filters.clientsLimit = 50;
        state.filters.casesLimit = 50;
        if (serverMode) loadServerPage(false);
        else renderClientsListBody();
      });
    }
    var catFilterSel = document.getElementById('client-category-filter');
    if (catFilterSel) {
      catFilterSel.addEventListener('change', function () {
        state.filters.clientCategory = catFilterSel.value;
        state.filters.clientsLimit = 50;
        if (serverMode) loadServerPage(false);
        else renderClientsListBody();
      });
    }
    var yearFilterSel = document.getElementById('case-year-filter');
    if (yearFilterSel) {
      yearFilterSel.addEventListener('change', function () {
        state.filters.caseYearFilter = yearFilterSel.value;
        state.filters.casesLimit = 50;
        if (serverMode) loadServerPage(false);
        else renderClientsListBody();
      });
    }
    var caseStatusSel = document.getElementById('case-status-filter');
    if (caseStatusSel) {
      caseStatusSel.addEventListener('change', function () {
        state.filters.caseStatusFilter = caseStatusSel.value;
        state.filters.casesLimit = 50;
        if (serverMode) loadServerPage(false);
        else renderClientsListBody();
      });
    }
    var caseAssignedSel = document.getElementById('case-assigned-filter');
    if (caseAssignedSel) {
      caseAssignedSel.addEventListener('change', function () {
        state.filters.caseAssignedFilter = caseAssignedSel.value;
        state.filters.casesLimit = 50;
        if (serverMode) loadServerPage(false);
        else renderClientsListBody();
      });
    }
    var caseLawCatSel = document.getElementById('case-law-category-filter');
    if (caseLawCatSel) {
      caseLawCatSel.addEventListener('change', function () {
        state.filters.caseLawCategoryFilter = caseLawCatSel.value;
        state.filters.casesLimit = 50;
        if (serverMode) loadServerPage(false);
        else renderClientsListBody();
      });
    }
    var caseIntakeSel = document.getElementById('case-intake-channel-filter');
    if (caseIntakeSel) {
      caseIntakeSel.addEventListener('change', function () {
        state.filters.caseIntakeChannelFilter = caseIntakeSel.value;
        state.filters.casesLimit = 50;
        if (serverMode) loadServerPage(false);
        else renderClientsListBody();
      });
    }
    var mineBtn = document.getElementById('client-only-mine-btn');
    if (mineBtn) {
      mineBtn.addEventListener('click', function () {
        state.filters.clientOnlyMine = !state.filters.clientOnlyMine;
        state.filters.clientsLimit = 50;
        state.filters.casesLimit = 50;
        if (serverMode) cvd.loadedKey = '';
        renderClientsView(container);
      });
    }

    document.getElementById('btn-new-client').addEventListener('click', function () { openClientModal(null); });
  }

  function openClientModal(existingClient, onSavedCallback) {
    var isEdit = Boolean(existingClient && existingClient.id);
    var defBureau = (state.currentUser && state.currentUser.bureau_id && state.currentUser.bureau_id !== 'DEPT')
      ? state.currentUser.bureau_id
      : 'B4';
    var rec = Object.assign({
      id: '',
      full_name: '',
      phone: '+380',
      email: '',
      address: '',
      passport_info: '',
      rnokpp: '',
      rnokpp_status: '',
      birth_date: '',
      category: '',
      bureau_id: defBureau,
      staff_id: state.currentUser ? state.currentUser.id : '',
      notes: '',
      created_by: state.currentUser ? state.currentUser.id : '',
      created_at: '',
      updated_at: ''
    }, existingClient || {});

    var baseCategories = Array.isArray(CFG.CLIENT_CATEGORIES) ? CFG.CLIENT_CATEGORIES : [];
    var currentCategory = normalizeClientCategory(rec.category);
    if (baseCategories.indexOf(currentCategory) === -1) currentCategory = '';
    var categoryOptionsHtml = '<option value="">— Не вказано —</option>' +
      baseCategories.map(function (cat) {
        return '<option value="' + esc(cat) + '"' + (currentCategory === cat ? ' selected' : '') + '>' + esc(cat) + '</option>';
      }).join('');

    var html =
      '<form id="client-modal-form" class="flex flex-col gap-gutter-md">' +
        '<div id="client-form-err" class="hidden p-gutter-xs rounded bg-light-critical-container dark:bg-dark-critical-container border border-light-critical dark:border-dark-critical text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-md"></div>' +
        '<div id="m-cl-dup-alert" class="hidden p-gutter-sm rounded bg-light-warning-container dark:bg-dark-warning-container border border-light-warning dark:border-dark-warning text-light-on-warning-container dark:text-dark-on-warning-container flex flex-col gap-1.5"></div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs sm:col-span-2">' +
            '<label class="font-label text-label-md" for="m-cl-name">ПІБ клієнта (повністю) *</label>' +
            '<input id="m-cl-name" type="text" required value="' + esc(rec.full_name) + '" placeholder="Коваленко Олена Петрівна" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-cl-phone">Телефон</label>' +
            '<input id="m-cl-phone" type="tel" value="' + esc(formatUaPhone(rec.phone)) + '" placeholder="+38 (067) 000-00-00" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-cl-email">Електронна пошта</label>' +
            '<input id="m-cl-email" type="email" value="' + esc(rec.email) + '" placeholder="client@example.com" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
          '</div>' +
        '</div>' +

        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="m-cl-address">Адреса проживання / поштова адреса</label>' +
          '<input id="m-cl-address" type="text" value="' + esc(rec.address) + '" placeholder="м. Одеса, вул. ..., буд. ..., кв. ..., індекс" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
        '</div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs sm:col-span-2">' +
            '<label class="font-label text-label-md" for="m-cl-passport">Паспорт / ID-картка (серія, номер, ким і коли виданий)</label>' +
            '<input id="m-cl-passport" type="text" value="' + esc(rec.passport_info) + '" placeholder="Паспорт або ID-картка №..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-cl-rnokpp">РНОКПП (ІПН)</label>' +
            '<input id="m-cl-rnokpp" type="text" inputmode="numeric" maxlength="10" value="' + esc(rec.rnokpp) + '" placeholder="10 цифр" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md disabled:opacity-60 disabled:cursor-not-allowed">' +
            '<div class="flex flex-col gap-1 pt-0.5 text-body-sm">' +
              '<label class="inline-flex items-center gap-1.5 cursor-pointer select-none">' +
                '<input id="m-cl-rnokpp-child" type="checkbox"' + (!rec.rnokpp && rec.rnokpp_status === 'child' ? ' checked' : '') + ' class="w-4 h-4 accent-light-primary dark:accent-dark-primary">' +
                '<span>Дитина (без РНОКПП)</span>' +
              '</label>' +
              '<label class="inline-flex items-center gap-1.5 cursor-pointer select-none">' +
                '<input id="m-cl-rnokpp-refused" type="checkbox"' + (!rec.rnokpp && rec.rnokpp_status === 'refused' ? ' checked' : '') + ' class="w-4 h-4 accent-light-primary dark:accent-dark-primary">' +
                '<span>Відмова від РНОКПП</span>' +
              '</label>' +
            '</div>' +
            '<p id="m-cl-rnokpp-warn" class="hidden text-[11px] px-2 py-1 rounded bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container"></p>' +
            '<p id="m-cl-rnokpp-auto-hint" class="hidden text-[11px] px-2 py-1 rounded bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container"></p>' +
          '</div>' +
        '</div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-cl-birth">Дата народження (дд.мм.рррр)</label>' +
            '<input id="m-cl-birth" type="text" inputmode="numeric" maxlength="10" value="' + esc(rec.birth_date) + '" placeholder="дд.мм.рррр" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs sm:col-span-2">' +
            '<label class="font-label text-label-md" for="m-cl-category">Категорія права на БВПД (Пункт ч. 1 ст. 14 Закону)</label>' +
            '<div class="flex items-center gap-1.5">' +
              '<select id="m-cl-category" class="flex-1 min-w-0 rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
                categoryOptionsHtml +
              '</select>' +
              '<button type="button" id="m-cl-category-clear" title="Очистити категорію" aria-label="Очистити категорію" class="' + (currentCategory ? '' : 'hidden ') + 'shrink-0 inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-critical dark:hover:border-dark-critical text-light-on-surface-variant hover:text-light-critical dark:text-dark-on-surface-variant dark:hover:text-dark-critical">' +
                '<span class="material-symbols-outlined text-[18px]">close</span>' +
              '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-cl-bureau">Бюро правничої допомоги</label>' +
            '<select id="m-cl-bureau" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              '<option value="">— Увесь відділ / без прив\'язки —</option>' +
              state.db.Bureaus.map(function (b) {
                return '<option value="' + esc(b.id) + '"' + (rec.bureau_id === b.id ? ' selected' : '') + '>' + esc(b.short_name || b.name) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-cl-staff">Прийняв</label>' +
            '<select id="m-cl-staff" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              buildStaffSelectOptions(rec.staff_id, '') +
            '</select>' +
          '</div>' +
        '</div>' +

        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="m-cl-notes">Примітки про клієнта</label>' +
          '<textarea id="m-cl-notes" rows="2" placeholder="Додаткові відомості, контакт представника тощо" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' + esc(rec.notes) + '</textarea>' +
        '</div>' +

        '<div class="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<button type="button" id="m-cl-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
          '<button type="submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">' + (isEdit ? 'Зберегти зміни' : 'Створити клієнта') + '</button>' +
        '</div>' +
      '</form>';

    openModal(isEdit ? ('Редагування клієнта: ' + rec.full_name) : 'Новий клієнт у Базі клієнтів', html, 'max-w-2xl');

    var birthIn = document.getElementById('m-cl-birth');
    var rnokppIn = document.getElementById('m-cl-rnokpp');
    var rnChildChk = document.getElementById('m-cl-rnokpp-child');
    var rnRefusedChk = document.getElementById('m-cl-rnokpp-refused');
    var rnWarnEl = document.getElementById('m-cl-rnokpp-warn');
    var rnAutoHintEl = document.getElementById('m-cl-rnokpp-auto-hint');
    var catSel = document.getElementById('m-cl-category');
    var catClearBtn = document.getElementById('m-cl-category-clear');
    var errEl = document.getElementById('client-form-err');
    var dupAlertEl = document.getElementById('m-cl-dup-alert');
    attachUaPhoneMask(document.getElementById('m-cl-phone'));
    attachUaDateMask(birthIn);

    function syncModalRnokppDisabled() {
      var exempt = Boolean((rnChildChk && rnChildChk.checked) || (rnRefusedChk && rnRefusedChk.checked));
      if (rnokppIn) {
        rnokppIn.disabled = exempt;
        if (exempt) rnokppIn.value = '';
      }
      if (exempt) {
        if (rnWarnEl) rnWarnEl.classList.add('hidden');
        if (rnAutoHintEl) rnAutoHintEl.classList.add('hidden');
      }
    }

    function evaluateModalRnokpp(applyAutoBirth) {
      if (!rnokppIn) return;
      var digits = String(rnokppIn.value || '').replace(/\D/g, '').slice(0, 10);
      if (rnokppIn.value !== digits) rnokppIn.value = digits;
      var parsed = typeof global.parseUaRnokpp === 'function'
        ? global.parseUaRnokpp(digits)
        : { digits: digits, is10Digits: digits.length === 10, checksumValid: true, birthDate: '' };
      if (parsed.is10Digits) {
        if (rnWarnEl) {
          if (!parsed.checksumValid) {
            rnWarnEl.textContent = 'Контрольна цифра РНОКПП не збігається — перевірте цифри.';
            rnWarnEl.classList.remove('hidden');
          } else {
            rnWarnEl.classList.add('hidden');
          }
        }
        if (applyAutoBirth && parsed.birthDate && birthIn) {
          var curB = String(birthIn.value || '').trim();
          if (!curB || birthIn.dataset.autoFromRnokpp === '1') {
            birthIn.value = parsed.birthDate;
            birthIn.dataset.autoFromRnokpp = '1';
            if (rnAutoHintEl) {
              rnAutoHintEl.textContent = 'Дату визначено з РНОКПП: ' + parsed.birthDate;
              rnAutoHintEl.classList.remove('hidden');
            }
          }
        }
      } else {
        if (rnWarnEl) rnWarnEl.classList.add('hidden');
        if (rnAutoHintEl) rnAutoHintEl.classList.add('hidden');
      }
    }

    if (rnokppIn) {
      rnokppIn.addEventListener('input', function () {
        evaluateModalRnokpp(true);
      });
    }
    if (rnChildChk) {
      rnChildChk.addEventListener('change', function () {
        if (rnChildChk.checked && rnRefusedChk) rnRefusedChk.checked = false;
        syncModalRnokppDisabled();
        refreshDuplicateMatches();
      });
    }
    if (rnRefusedChk) {
      rnRefusedChk.addEventListener('change', function () {
        if (rnRefusedChk.checked && rnChildChk) rnChildChk.checked = false;
        syncModalRnokppDisabled();
        refreshDuplicateMatches();
      });
    }
    if (birthIn) {
      birthIn.addEventListener('input', function () {
        birthIn.dataset.autoFromRnokpp = '';
        if (rnAutoHintEl) rnAutoHintEl.classList.add('hidden');
      });
    }
    syncModalRnokppDisabled();
    evaluateModalRnokpp(false);

    var _dupSeq = 0;
    function renderDuplicateAlert(matches) {
      if (!dupAlertEl) return;
      if (!matches.length) {
        dupAlertEl.innerHTML = '';
        dupAlertEl.classList.add('hidden');
        return;
      }
      dupAlertEl.innerHTML =
        '<div class="flex items-center gap-1.5 font-label text-label-md"><span class="material-symbols-outlined text-[18px]">warning</span><span>Знайдено можливі дублікати в Базі клієнтів (' + matches.length + '):</span></div>' +
        matches.slice(0, 3).map(function (m) {
          return '<div class="flex flex-wrap items-center justify-between gap-2 bg-light-surface/80 dark:bg-dark-surface/80 rounded px-2 py-1 text-body-sm">' +
            '<span class="min-w-0 truncate"><strong>' + esc(m.client.full_name) + '</strong> (' + esc(m.reasons.join(', ')) + (m.client.phone ? (' · ' + esc(m.client.phone)) : '') + ')</span>' +
            '<button type="button" data-open-dup-client="' + esc(m.client.id) + '" class="px-2 py-0.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm shrink-0">Відкрити картку</button>' +
          '</div>';
        }).join('');
      dupAlertEl.classList.remove('hidden');
      dupAlertEl.querySelectorAll('[data-open-dup-client]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var cid = btn.getAttribute('data-open-dup-client');
          state.filters.selectedCaseId = '';
          state.filters.selectedClientId = cid;
          closeModal();
          setActiveView('clients');
        });
      });
    }

    function refreshDuplicateMatches() {
      if (!dupAlertEl) return;
      var qNameVal = ((document.getElementById('m-cl-name') || {}).value || '').trim();
      var qPhoneVal = ((document.getElementById('m-cl-phone') || {}).value || '').trim();
      var qRnokppVal = ((document.getElementById('m-cl-rnokpp') || {}).value || '').trim();
      var criteria = { full_name: qNameVal, phone: qPhoneVal, rnokpp: qRnokppVal };
      if (!isServerClientsMode()) {
        renderDuplicateAlert(findDuplicateClients(criteria, isEdit ? rec.id : ''));
        return;
      }
      var phDigits = normalizePhoneDigits(qPhoneVal);
      var rnDigits = qRnokppVal.replace(/\D/g, '');
      if (qNameVal.length < 4 && phDigits.length < 9 && rnDigits.length < 10) {
        renderDuplicateAlert([]);
        return;
      }
      _dupSeq++;
      var seq = _dupSeq;
      fetchClientDuplicatesFromServer(criteria, isEdit ? rec.id : '', false)
        .then(function (matches) {
          if (seq !== _dupSeq || !document.getElementById('m-cl-dup-alert')) return;
          renderDuplicateAlert(matches || []);
        })
        .catch(function () {});
    }
    var dupDeb = debounce(refreshDuplicateMatches, isServerClientsMode() ? 250 : 150);
    ['m-cl-name', 'm-cl-phone', 'm-cl-rnokpp'].forEach(function (eid) {
      var el = document.getElementById(eid);
      if (el) el.addEventListener('input', dupDeb);
    });
    refreshDuplicateMatches();

    function syncCatClearBtn() {
      if (!catSel || !catClearBtn) return;
      catClearBtn.classList.toggle('hidden', !String(catSel.value || '').trim());
    }
    if (catSel) catSel.addEventListener('change', syncCatClearBtn);
    if (catClearBtn) {
      catClearBtn.addEventListener('click', function () {
        if (!catSel) return;
        catSel.value = '';
        syncCatClearBtn();
        catSel.focus();
      });
    }

    document.getElementById('m-cl-cancel').addEventListener('click', closeModal);
    guardFormSubmit(document.getElementById('client-modal-form'), function (e) {
      e.preventDefault();
      var fullName = document.getElementById('m-cl-name').value.trim();
      var birthVal = birthIn.value.trim();
      if (!fullName) {
        errEl.textContent = 'Введіть ПІБ клієнта.';
        errEl.classList.remove('hidden');
        return;
      }
      if (!isValidUaDateStr(birthVal)) {
        errEl.textContent = 'Некоректна дата народження. Використовуйте формат дд.мм.рррр.';
        errEl.classList.remove('hidden');
        birthIn.focus();
        return;
      }

      var nowIso = new Date().toISOString().slice(0, 19);
      var rnStatusVal = (rnChildChk && rnChildChk.checked) ? 'child' : ((rnRefusedChk && rnRefusedChk.checked) ? 'refused' : '');
      var rnVal = rnStatusVal ? '' : (rnokppIn ? rnokppIn.value.replace(/\D/g, '').slice(0, 10) : '');
      var saved = {
        id: isEdit ? rec.id : genId('CLN'),
        full_name: fullName,
        phone: formatUaPhone(document.getElementById('m-cl-phone').value),
        email: document.getElementById('m-cl-email').value.trim(),
        address: document.getElementById('m-cl-address').value.trim(),
        passport_info: document.getElementById('m-cl-passport').value.trim(),
        rnokpp: rnVal,
        rnokpp_status: rnVal ? '' : rnStatusVal,
        birth_date: birthVal,
        category: document.getElementById('m-cl-category').value.trim(),
        bureau_id: document.getElementById('m-cl-bureau').value,
        staff_id: document.getElementById('m-cl-staff').value,
        notes: document.getElementById('m-cl-notes').value.trim(),
        created_by: isEdit ? rec.created_by : (state.currentUser ? state.currentUser.id : ''),
        created_at: isEdit ? (rec.created_at || nowIso) : nowIso,
        updated_at: nowIso
      };

      if (!state.db.Clients) state.db.Clients = [];
      if (isEdit) {
        var idx = state.db.Clients.findIndex(function (c) { return c.id === rec.id; });
        if (idx !== -1) state.db.Clients[idx] = saved;
      } else {
        state.db.Clients.unshift(saved);
      }
      state.filters.selectedCaseId = '';
      state.filters.selectedClientId = saved.id;
      saveDbToCache();
      if (isServerClientsMode()) {
        refreshServerClientsAfterMutation(isEdit ? { updatedClient: saved, skipRender: true } : { createdClient: saved, skipRender: true });
      }
      var syncP = syncMutationToCloud(isEdit ? 'update' : 'create', 'Clients', { record: saved });
      if (isServerClientsMode()) {
        Promise.resolve(syncP).then(function () { fetchClientsMeta(); });
      }
      closeModal();
      updateNavBadges();
      if (typeof onSavedCallback === 'function') {
        onSavedCallback(saved);
      } else {
        renderCurrentView();
      }
      showToast(isEdit ? 'Дані клієнта оновлено' : 'Клієнта додано до бази', 'safe');
    });
  }

  function openClientCaseModal(client, existingCase) {
    if (!client) return;
    var isEdit = Boolean(existingCase && existingCase.id);
    var rec = Object.assign({
      id: '',
      client_id: client.id,
      kias_number: '',
      service_type: '',
      law_category: '',
      law_subcategory: '',
      case_title: '',
      assigned_type: 'Працівник',
      bureau_id: '',
      staff_id: '',
      lawyer_name: '',
      status: 'Активна',
      grant_order_num: '',
      grant_order_date: '',
      auth_order_num: '',
      auth_order_date: '',
      auth_bureau_id: '',
      auth_staff_id: '',
      auth_lawyer_name: '',
      replace_order_num: '',
      replace_order_date: '',
      terminate_order_num: '',
      terminate_order_date: '',
      extra_orders_json: '[]',
      extra_orders: [],
      notes: '',
      created_by: state.currentUser ? state.currentUser.id : '',
      created_at: '',
      updated_at: '',
      representative_client_id: '',
      representative_type: '',
      representative_name: '',
      representative_phone: '',
      representative_basis: '',
      intake_channel: ''
    }, existingCase || {});

    var initAssignedType = normalizeCaseAssignedType(rec.assigned_type);
    var initIsLawyer = initAssignedType === 'Адвокат';
    var initIsNoExecutor = initAssignedType === 'Повернення' || initAssignedType === 'Відмова';
    var initPrimaryBureau = (isEdit && !initIsLawyer && !initIsNoExecutor)
      ? ((rec.auth_bureau_id !== undefined && rec.auth_bureau_id !== '')
          ? rec.auth_bureau_id
          : (rec.status !== 'Замінено' ? (rec.bureau_id || '') : ''))
      : '';
    var initPrimaryStaff = (isEdit && !initIsLawyer && !initIsNoExecutor)
      ? ((rec.auth_staff_id !== undefined && rec.auth_staff_id !== '')
          ? rec.auth_staff_id
          : (rec.status !== 'Замінено' ? (rec.staff_id || '') : ''))
      : '';
    if (initPrimaryStaff && !isStaffCompatibleWithBureau(initPrimaryStaff, initPrimaryBureau)) {
      initPrimaryStaff = '';
    }
    var initPrimaryLawyer = (isEdit && initIsLawyer)
      ? String(rec.auth_lawyer_name || rec.lawyer_name || '')
      : '';

    var extraDocs = parseCaseExtraOrders(rec).map(function (d) {
      return Object.assign({ bureau_id: '', staff_id: '', lawyer_name: '', linked_auth_id: '' }, d);
    });

    function buildBureauDropdownHtml(selectedId) {
      return buildCaseUnitOptions(selectedId);
    }

    var serviceTypes = (Array.isArray(CFG.LEGAL_SERVICE_TYPES) ? CFG.LEGAL_SERVICE_TYPES : [
      'здійснення представництва інтересів в суді',
      'здійснення представництва інтересів',
      'складення документів процесуального характеру',
      'здійснення представництва інтересів в інших державних органах, органах місцевого самоврядування, перед іншими особами',
      'здійснення представництва інтересів потерпілого',
      'з питання захисту'
    ]).slice();
    if (rec.service_type && serviceTypes.indexOf(rec.service_type) === -1) {
      serviceTypes.push(rec.service_type);
    }
    var serviceTypeOptionsHtml = '<option value="">— Оберіть вид послуги —</option>' +
      serviceTypes.map(function (st) {
        return '<option value="' + esc(st) + '"' + (rec.service_type === st ? ' selected' : '') + '>' + esc(st) + '</option>';
      }).join('');

    var lawCatOptionsList = Array.isArray(global.BPD_LAW_CATEGORY_LIST) ? global.BPD_LAW_CATEGORY_LIST.slice() : [];
    var initLawCategory = typeof global.normalizeLawCategoryName === 'function'
      ? global.normalizeLawCategoryName(rec.law_category || '')
      : String(rec.law_category || '').trim();
    if (initLawCategory && lawCatOptionsList.indexOf(initLawCategory) === -1) {
      lawCatOptionsList.push(initLawCategory);
    }
    var lawCatOptionsHtml = '<option value="">— Оберіть категорію права —</option>' +
      lawCatOptionsList.map(function (cat) {
        return '<option value="' + esc(cat) + '"' + (initLawCategory === cat ? ' selected' : '') + '>' + esc(cat) + '</option>';
      }).join('');

    var assignedTypes = Array.isArray(CFG.CLIENT_CASE_ASSIGNED_TYPES) ? CFG.CLIENT_CASE_ASSIGNED_TYPES : ['Працівник', 'Адвокат', 'Повернення', 'Відмова'];
    var docTypes = Array.isArray(CFG.CLIENT_CASE_EXTRA_DOC_TYPES) ? CFG.CLIENT_CASE_EXTRA_DOC_TYPES : [
      { value: 'auth', label: 'Наказ про уповноваження' },
      { value: 'replace', label: 'Наказ про заміну' },
      { value: 'poa', label: 'Довіреність' },
      { value: 'terminate', label: 'Наказ про припинення' }
    ];

    var html =
      '<form id="case-modal-form" class="flex flex-col gap-gutter-md">' +
        '<div id="case-form-err" class="hidden p-gutter-xs rounded bg-light-critical-container dark:bg-dark-critical-container border border-light-critical dark:border-dark-critical text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-md"></div>' +

        '<div class="p-gutter-sm rounded bg-light-primary-tint/50 dark:bg-dark-primary-tint/50 border border-light-primary/30 dark:border-dark-primary/30 font-body text-body-sm flex flex-wrap items-center justify-between gap-2">' +
          '<span>Клієнт: <strong>' + esc(client.full_name) + '</strong></span>' +
          '<span id="m-cc-active-worker-summary" class="hidden"></span>' +
        '</div>' +

        ((rec.representative_name || rec.representative_client_id)
          ? '<div class="px-gutter-sm py-1.5 rounded border border-light-primary/30 dark:border-dark-primary/30 bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 font-body text-[12px] flex flex-wrap items-center gap-1.5">' +
              '<span class="material-symbols-outlined text-[15px] text-light-primary dark:text-dark-primary">badge</span>' +
              '<span>' + esc(rec.representative_type || 'Представник') + ': <strong>' + esc(rec.representative_name || rec.representative_client_id) + '</strong></span>' +
              (rec.representative_phone ? '<span class="font-mono tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(formatUaPhone(rec.representative_phone)) + '</span>' : '') +
              (rec.representative_basis ? '<span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">(' + esc(rec.representative_basis) + ')</span>' : '') +
            '</div>'
          : '') +

        '<div class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-cc-kias">Реєстраційний № КІАС</label>' +
            '<input id="m-cc-kias" type="text" value="' + esc(rec.kias_number) + '" placeholder="Напр. 00001234/2026" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<div class="flex items-center justify-between gap-1">' +
              '<label class="font-label text-label-md" for="m-cc-status">Стан справи</label>' +
              '<span id="m-cc-status-hint" class="hidden px-1.5 py-0.5 rounded font-label text-[10px]"></span>' +
            '</div>' +
            '<select id="m-cc-status" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              (CFG.CLIENT_CASE_STATUSES || ['Активна', 'Замінено', 'Припинено', 'Завершено', 'Повернуто', 'Відмова']).map(function (st) {
                return '<option value="' + esc(st) + '"' + (rec.status === st ? ' selected' : '') + '>' + esc(st) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-cc-assigned-type">Призначено</label>' +
            '<select id="m-cc-assigned-type" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              assignedTypes.map(function (at) {
                return '<option value="' + esc(at) + '"' + (initAssignedType === at ? ' selected' : '') + '>' + esc(at) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs sm:col-span-3">' +
            '<label class="font-label text-label-md" for="m-cc-service-type">Вид правничої послуги</label>' +
            '<select id="m-cc-service-type" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              serviceTypeOptionsHtml +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs sm:col-span-3">' +
            '<label class="font-label text-label-md" for="m-cc-intake-channel">Спосіб прийняття звернення</label>' +
            '<select id="m-cc-intake-channel" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              '<option value=""' + (!normalizeCaseIntakeChannel(rec.intake_channel) ? ' selected' : '') + '>— Не вказано —</option>' +
              '<option value="Прийнято у бюро"' + (normalizeCaseIntakeChannel(rec.intake_channel) === 'Прийнято у бюро' ? ' selected' : '') + '>Прийнято у бюро</option>' +
              '<option value="КЕП"' + (normalizeCaseIntakeChannel(rec.intake_channel) === 'КЕП' ? ' selected' : '') + '>КЕП</option>' +
              '<option value="Пошта"' + (normalizeCaseIntakeChannel(rec.intake_channel) === 'Пошта' ? ' selected' : '') + '>Пошта</option>' +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs sm:col-span-3">' +
            '<label class="font-label text-label-md" for="m-cc-title">Назва справи / суть правового питання *</label>' +
            '<input id="m-cc-title" type="text" required value="' + esc(rec.case_title) + '" placeholder="Напр., стягнення аліментів / розірвання шлюбу" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
          '</div>' +
          '<div class="sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
            '<div class="flex flex-col gap-gutter-xs">' +
              '<label class="font-label text-label-md" for="m-cc-law-category">Категорія права (довідник КІАС)</label>' +
              '<select id="m-cc-law-category" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
                lawCatOptionsHtml +
              '</select>' +
            '</div>' +
            '<div class="flex flex-col gap-gutter-xs">' +
              '<label class="font-label text-label-md" for="m-cc-law-subcategory">Підкатегорія права</label>' +
              '<select id="m-cc-law-subcategory" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md disabled:opacity-60">' +
                '<option value="">— Оберіть підкатегорію —</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div id="m-cc-law-subcategory-custom-wrap" class="hidden flex-col gap-gutter-xs sm:col-span-3">' +
            '<label class="font-label text-label-md" for="m-cc-law-subcategory-custom">Інша підкатегорія права (вказати вручну)</label>' +
            '<input id="m-cc-law-subcategory-custom" type="text" value="" placeholder="Впишіть підкатегорію права..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
          '</div>' +
        '</div>' +

        '<div id="m-cc-orders-block" class="flex flex-col gap-gutter-sm">' +
          '<p id="m-cc-orders-heading" class="font-headline text-title-md">Реквізити наказів у справі (формат дати: дд.мм.рррр)</p>' +

          '<div id="m-cc-grant-card" class="p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 flex flex-col gap-gutter-xs">' +
            '<p id="m-cc-grant-title" class="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">' + (initAssignedType === 'Відмова' ? '1. Наказ про відмову в наданні БВПД' : '1. Наказ про надання БВПД') + '</p>' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
              '<div class="flex flex-col gap-1">' +
                '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="m-cc-grant-num">№ наказу</label>' +
                '<input id="m-cc-grant-num" type="text" value="' + esc(rec.grant_order_num) + '" placeholder="Напр. 140-б" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
              '</div>' +
              '<div class="flex flex-col gap-1">' +
                '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="m-cc-grant-date">Дата (дд.мм.рррр)</label>' +
                '<input id="m-cc-grant-date" type="text" inputmode="numeric" maxlength="10" value="' + esc(rec.grant_order_date) + '" placeholder="дд.мм.рррр" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div id="m-cc-primary-auth-card" class="p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 flex flex-col gap-gutter-xs">' +
            '<div class="flex items-center justify-between gap-2 flex-wrap">' +
              '<p id="m-cc-primary-auth-title" class="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">' + (initIsLawyer ? '2. Доручення' : '2. Наказ про уповноваження працівника') + '</p>' +
              '<div class="flex items-center gap-1.5">' +
                '<span id="m-cc-primary-auth-badge" class="hidden px-2 py-0.5 rounded font-label text-[11px]"></span>' +
                (isAdmin()
                  ? '<button type="button" id="m-cc-btn-gen-auth-order" class="' + (initIsLawyer ? 'hidden ' : '') + 'inline-flex items-center gap-1 px-2 py-0.5 rounded border border-light-primary dark:border-dark-primary bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint font-label text-[11px]">' +
                      '<span class="material-symbols-outlined text-[13px]">gavel</span><span>Наказ УПП</span>' +
                    '</button>'
                  : '') +
              '</div>' +
            '</div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
              '<div class="flex flex-col gap-1">' +
                '<label id="m-cc-auth-num-label" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="m-cc-auth-num">' + (initIsLawyer ? '№ доручення' : '№ наказу') + '</label>' +
                '<input id="m-cc-auth-num" type="text" value="' + esc(rec.auth_order_num) + '" placeholder="' + (initIsLawyer ? 'Напр. 015-0001234' : 'Напр. 140-б') + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
              '</div>' +
              '<div class="flex flex-col gap-1">' +
                '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="m-cc-auth-date">Дата (дд.мм.рррр)</label>' +
                '<input id="m-cc-auth-date" type="text" inputmode="numeric" maxlength="10" value="' + esc(rec.auth_order_date) + '" placeholder="дд.мм.рррр" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
              '</div>' +
            '</div>' +
            '<div id="m-cc-auth-staff-fields" class="' + (initIsLawyer ? 'hidden ' : '') + 'grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm pt-1">' +
              '<div class="flex flex-col gap-1">' +
                '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="m-cc-auth-bureau">Підрозділ</label>' +
                '<select id="m-cc-auth-bureau" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-body text-body-md">' +
                  buildBureauDropdownHtml(initPrimaryBureau) +
                '</select>' +
              '</div>' +
              '<div class="flex flex-col gap-1">' +
                '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="m-cc-auth-staff">Уповноважений працівник</label>' +
                '<select id="m-cc-auth-staff" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-body text-body-md">' +
                  buildCaseStaffOptions(initPrimaryStaff, initPrimaryBureau) +
                '</select>' +
              '</div>' +
            '</div>' +
            '<div id="m-cc-auth-lawyer-fields" class="' + (initIsLawyer ? '' : 'hidden ') + 'flex flex-col gap-1 pt-1">' +
              '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="m-cc-auth-lawyer">ПІБ адвоката</label>' +
              '<input id="m-cc-auth-lawyer" type="text" value="' + esc(initPrimaryLawyer) + '" placeholder="Прізвище Ім\'я По батькові" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-body text-body-md">' +
            '</div>' +
          '</div>' +

          '<div id="m-cc-extra-orders-list" class="flex flex-col gap-gutter-sm"></div>' +
          '<div id="m-cc-extra-add-wrap" class="p-gutter-sm rounded border border-dashed border-light-outline dark:border-dark-outline bg-light-surface-variant/25 dark:bg-dark-surface-variant/25 flex flex-col gap-gutter-xs">' +
            '<p class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Додати документ у справу:</p>' +
            '<div class="flex flex-wrap gap-gutter-xs">' +
              docTypes.map(function (dt) {
                var btnLabel = (dt.value === 'auth' && initIsLawyer) ? 'Доручення' : dt.label;
                var btnHide = (dt.value === 'poa' && initIsLawyer) ? ' hidden' : '';
                return (
                  '<button type="button" data-add-extra-doc="' + esc(dt.value) + '" class="inline-flex items-center gap-1 px-gutter-sm py-1.5 rounded border border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary bg-light-surface dark:bg-dark-surface hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint font-label text-label-sm transition-colors duration-state-change' + btnHide + '">' +
                    '<span class="material-symbols-outlined text-[15px]">add</span>' +
                    '<span data-add-extra-label="' + esc(dt.value) + '">' + esc(btnLabel) + '</span>' +
                  '</button>'
                );
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div id="m-cc-dossier-wrap" class="p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant/30 dark:bg-dark-surface-variant/30 flex flex-col gap-2">' +
          '<div class="flex flex-wrap items-center justify-between gap-2">' +
            '<p class="font-label text-label-md">Комплектність досьє (Наказ №10)</p>' +
            '<span id="m-cc-workdays-hint" class="font-label text-label-sm"></span>' +
          '</div>' +
          '<label class="flex flex-wrap items-center gap-2 font-body text-body-sm">' +
            '<span>Дата першої зустрічі з клієнтом (норма ≤ 7 роб. дн. від уповноваження):</span>' +
            '<input id="m-cc-first-meeting-date" type="date" value="' + esc(evaluateCaseChecklist(rec).firstMeetingDate) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-2 py-1 font-mono text-body-sm">' +
          '</label>' +
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">' +
            evaluateCaseChecklist(rec).schema.map(function (it) {
              var ev = evaluateCaseChecklist(rec);
              var itemLbl = (it.key === 'auth_order' && initIsLawyer) ? 'Доручення' : it.label;
              return '<label class="inline-flex items-center gap-2 font-body text-body-sm cursor-pointer">' +
                '<input type="checkbox" data-modal-chk="' + esc(it.key) + '" ' + (ev.items[it.key] ? 'checked' : '') + ' class="w-4 h-4">' +
                '<span data-modal-chk-label="' + esc(it.key) + '">' + esc(itemLbl) + '</span>' +
              '</label>';
            }).join('') +
          '</div>' +
        '</div>' +

        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="m-cc-notes">Нотатки по справі</label>' +
          '<textarea id="m-cc-notes" rows="2" placeholder="Суд, номер судової справи, коментарі..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' + esc(rec.notes) + '</textarea>' +
        '</div>' +

        '<div class="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<button type="button" id="m-cc-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
          '<button type="submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">' + (isEdit ? 'Зберегти справу' : 'Створити справу') + '</button>' +
        '</div>' +
      '</form>';

    openModal(isEdit ? 'Редагування справи БВПД' : 'Нова справа клієнта', html, 'max-w-2xl');

    var grantNumEl = document.getElementById('m-cc-grant-num');
    var grantDateEl = document.getElementById('m-cc-grant-date');
    var authNumEl = document.getElementById('m-cc-auth-num');
    var authDateEl = document.getElementById('m-cc-auth-date');
    var authBureauEl = document.getElementById('m-cc-auth-bureau');
    var authStaffEl = document.getElementById('m-cc-auth-staff');
    var authLawyerEl = document.getElementById('m-cc-auth-lawyer');
    var assignedTypeEl = document.getElementById('m-cc-assigned-type');
    var serviceTypeEl = document.getElementById('m-cc-service-type');
    var intakeChannelEl = document.getElementById('m-cc-intake-channel');
    var lawCatEl = document.getElementById('m-cc-law-category');
    var lawSubcatEl = document.getElementById('m-cc-law-subcategory');
    var lawSubcatCustomWrap = document.getElementById('m-cc-law-subcategory-custom-wrap');
    var lawSubcatCustomEl = document.getElementById('m-cc-law-subcategory-custom');

    function syncModalLawCustomVisibility() {
      if (!lawSubcatEl || !lawSubcatCustomWrap) return;
      var isOther = typeof global.isOtherLawSubcategory === 'function'
        ? global.isOtherLawSubcategory(lawSubcatEl.value)
        : String(lawSubcatEl.value || '').toLowerCase().indexOf('інша підкатегорія') === 0;
      if (isOther) {
        lawSubcatCustomWrap.classList.remove('hidden');
        lawSubcatCustomWrap.classList.add('flex');
      } else {
        lawSubcatCustomWrap.classList.add('hidden');
        lawSubcatCustomWrap.classList.remove('flex');
        if (lawSubcatCustomEl) lawSubcatCustomEl.value = '';
      }
    }

    function populateModalLawSubcategories(catVal, storedSubVal) {
      if (!lawSubcatEl) return;
      var normCat = typeof global.normalizeLawCategoryName === 'function'
        ? global.normalizeLawCategoryName(catVal)
        : String(catVal || '').trim();
      var subs = typeof global.getLawSubcategories === 'function'
        ? global.getLawSubcategories(normCat)
        : [];
      lawSubcatEl.innerHTML = '';
      var defOpt = document.createElement('option');
      defOpt.value = '';
      defOpt.textContent = normCat && subs.length ? '— Оберіть підкатегорію —' : '— Спочатку оберіть категорію —';
      lawSubcatEl.appendChild(defOpt);

      if (!normCat) {
        lawSubcatEl.disabled = true;
        if (lawSubcatCustomEl) lawSubcatCustomEl.value = '';
        syncModalLawCustomVisibility();
        return;
      }

      if (!subs.length && global.BPD_LAW_OTHER_SUBCATEGORY) {
        subs = [global.BPD_LAW_OTHER_SUBCATEGORY];
      }
      subs.forEach(function (s) {
        var o = document.createElement('option');
        o.value = s;
        o.textContent = s;
        lawSubcatEl.appendChild(o);
      });
      lawSubcatEl.disabled = false;

      if (storedSubVal) {
        var parsedSub = typeof global.parseStoredLawSubcategory === 'function'
          ? global.parseStoredLawSubcategory(normCat, storedSubVal)
          : { selectValue: storedSubVal, customText: '' };
        if (parsedSub.selectValue) {
          lawSubcatEl.value = parsedSub.selectValue;
          if (lawSubcatCustomEl) lawSubcatCustomEl.value = parsedSub.customText || '';
        }
      } else if (subs.length === 1 && typeof global.isOtherLawSubcategory === 'function' && global.isOtherLawSubcategory(subs[0])) {
        lawSubcatEl.value = subs[0];
      }
      syncModalLawCustomVisibility();
    }

    if (lawCatEl) {
      lawCatEl.addEventListener('change', function () {
        populateModalLawSubcategories(lawCatEl.value, '');
      });
      populateModalLawSubcategories(initLawCategory, rec.law_subcategory || '');
    }
    if (lawSubcatEl) {
      lawSubcatEl.addEventListener('change', syncModalLawCustomVisibility);
    }
    var primaryAuthTitleEl = document.getElementById('m-cc-primary-auth-title');
    var authNumLabelEl = document.getElementById('m-cc-auth-num-label');
    var authStaffFieldsEl = document.getElementById('m-cc-auth-staff-fields');
    var authLawyerFieldsEl = document.getElementById('m-cc-auth-lawyer-fields');
    var statusSel = document.getElementById('m-cc-status');
    var statusHintEl = document.getElementById('m-cc-status-hint');
    var workerSummaryEl = document.getElementById('m-cc-active-worker-summary');
    var primaryBadgeEl = document.getElementById('m-cc-primary-auth-badge');
    var extraListEl = document.getElementById('m-cc-extra-orders-list');
    var firstMeetingEl = document.getElementById('m-cc-first-meeting-date');
    var workdaysHintEl = document.getElementById('m-cc-workdays-hint');

    function getCurrentAssignedType() {
      return normalizeCaseAssignedType(assignedTypeEl ? assignedTypeEl.value : 'Працівник');
    }

    function syncAssignedTypeModeUI() {
      var mode = getCurrentAssignedType();
      var isLawyerMode = mode === 'Адвокат';
      var isReturnMode = mode === 'Повернення';
      var isRefusalMode = mode === 'Відмова';
      var isNoExecutorMode = isReturnMode || isRefusalMode;
      var ordersHeadingEl = document.getElementById('m-cc-orders-heading');
      var grantCardEl = document.getElementById('m-cc-grant-card');
      var grantTitleEl = document.getElementById('m-cc-grant-title');
      var primaryAuthCardEl = document.getElementById('m-cc-primary-auth-card');
      var extraAddWrapEl = document.getElementById('m-cc-extra-add-wrap');
      var dossierWrapEl = document.getElementById('m-cc-dossier-wrap');

      if (ordersHeadingEl) ordersHeadingEl.classList.toggle('hidden', isReturnMode);
      if (grantCardEl) grantCardEl.classList.toggle('hidden', isReturnMode);
      if (grantTitleEl) {
        grantTitleEl.textContent = isRefusalMode ? '1. Наказ про відмову в наданні БВПД' : '1. Наказ про надання БВПД';
      }
      if (primaryAuthCardEl) primaryAuthCardEl.classList.toggle('hidden', isNoExecutorMode);
      if (extraListEl) extraListEl.classList.toggle('hidden', isNoExecutorMode);
      if (extraAddWrapEl) extraAddWrapEl.classList.toggle('hidden', isNoExecutorMode);
      if (dossierWrapEl) dossierWrapEl.classList.toggle('hidden', isNoExecutorMode);

      if (primaryAuthTitleEl) {
        primaryAuthTitleEl.textContent = isLawyerMode ? '2. Доручення' : '2. Наказ про уповноваження працівника';
      }
      if (authNumLabelEl) {
        authNumLabelEl.textContent = isLawyerMode ? '№ доручення' : '№ наказу';
      }
      if (authNumEl) {
        authNumEl.placeholder = isLawyerMode ? 'Напр. 015-0001234' : 'Напр. 140-б';
      }
      if (authStaffFieldsEl) authStaffFieldsEl.classList.toggle('hidden', isLawyerMode || isNoExecutorMode);
      if (authLawyerFieldsEl) authLawyerFieldsEl.classList.toggle('hidden', !isLawyerMode || isNoExecutorMode);

      var addAuthLbl = document.querySelector('#case-modal-form [data-add-extra-label="auth"]');
      if (addAuthLbl) addAuthLbl.textContent = isLawyerMode ? 'Доручення' : 'Наказ про уповноваження';
      var addPoaBtn = document.querySelector('#case-modal-form [data-add-extra-doc="poa"]');
      if (addPoaBtn) addPoaBtn.classList.toggle('hidden', isLawyerMode);
      var chkAuthLbl = document.querySelector('#case-modal-form [data-modal-chk-label="auth_order"]');
      if (chkAuthLbl) chkAuthLbl.textContent = isLawyerMode ? 'Доручення' : 'Наказ про уповноваження';
      var genAuthBtn = document.getElementById('m-cc-btn-gen-auth-order');
      if (genAuthBtn) genAuthBtn.classList.toggle('hidden', isLawyerMode || isNoExecutorMode);
    }

    if (grantNumEl) {
      grantNumEl.addEventListener('input', function () {
        var chk = document.querySelector('#case-modal-form [data-modal-chk="grant_order"]');
        if (chk && String(grantNumEl.value || '').trim()) chk.checked = true;
      });
    }
    if (authNumEl) {
      authNumEl.addEventListener('input', function () {
        var chk = document.querySelector('#case-modal-form [data-modal-chk="auth_order"]');
        if (chk && String(authNumEl.value || '').trim()) chk.checked = true;
      });
    }

    function refreshCaseWorkdaysPreview() {
      if (!workdaysHintEl) return;
      var aIso = uaOrIsoToIso(authDateEl ? authDateEl.value : '');
      var mIso = uaOrIsoToIso(firstMeetingEl ? firstMeetingEl.value : '');
      if (aIso && mIso) {
        var wd = countWorkingDaysBetween(aIso, mIso);
        if (wd > 7) {
          workdaysHintEl.className = 'font-label text-label-sm text-light-critical dark:text-dark-critical';
          workdaysHintEl.textContent = 'Перевищення: ' + wd + ' роб. дн. (> 7)';
        } else {
          workdaysHintEl.className = 'font-label text-label-sm text-light-safe dark:text-dark-safe';
          workdaysHintEl.textContent = 'У межах норми: ' + wd + ' роб. дн.';
        }
      } else {
        workdaysHintEl.textContent = '';
      }
    }
    if (authDateEl) authDateEl.addEventListener('input', refreshCaseWorkdaysPreview);
    if (firstMeetingEl) firstMeetingEl.addEventListener('change', refreshCaseWorkdaysPreview);
    refreshCaseWorkdaysPreview();

    [grantDateEl, authDateEl].forEach(attachUaDateMask);

    function readPrimaryAuthState() {
      return {
        num: authNumEl ? authNumEl.value : '',
        date: authDateEl ? authDateEl.value : '',
        bureau_id: authBureauEl ? authBureauEl.value : '',
        staff_id: authStaffEl ? authStaffEl.value : '',
        lawyer_name: authLawyerEl ? authLawyerEl.value : ''
      };
    }

    var lastAutoAppliedStatus = null;

    function syncCaseDerivedUI(shouldAutoStatus) {
      var mode = getCurrentAssignedType();
      var isLawyerMode = mode === 'Адвокат';
      var pState = readPrimaryAuthState();
      var chron = computeCaseChronology(pState, extraDocs, mode);

      if (workerSummaryEl) {
        if (chron.hasValidActiveExecutor) {
          var lbl = '';
          if (isLawyerMode) {
            lbl = 'Адвокат · ' + chron.effectiveLawyerName;
          } else {
            var actSt = chron.effectiveStaffId ? getStaffById(chron.effectiveStaffId) : null;
            var actBur = chron.effectiveBureauId ? getBureauShortName(chron.effectiveBureauId) : '';
            lbl = [actBur, actSt ? shortName(actSt.full_name) : ''].filter(Boolean).join(' · ');
          }
          workerSummaryEl.className = 'font-label text-label-sm text-light-primary dark:text-dark-primary';
          workerSummaryEl.textContent = 'Чинний виконавець: ' + lbl;
        } else if (!chron.activeAuth && chron.lastEventType === 'replace') {
          workerSummaryEl.className = 'font-label text-label-sm text-light-warning dark:text-dark-warning';
          workerSummaryEl.textContent = isLawyerMode
            ? 'Адвоката замінено — додайте нове доручення'
            : 'Уповноваженого замінено — додайте новий наказ про уповноваження';
        } else {
          workerSummaryEl.className = 'hidden';
          workerSummaryEl.textContent = '';
        }
      }

      if (primaryBadgeEl) {
        var pHasReq = hasAuthOrderRequisites(pState);
        var pRep = Boolean(chron.replacedAuthIds['__PRIMARY_AUTH__']);
        if (pRep) {
          primaryBadgeEl.textContent = 'Замінено (не відноситься до справи)';
          primaryBadgeEl.className = 'px-2 py-0.5 rounded font-label text-[11px] bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container';
        } else if (pHasReq && chron.activeAuth && chron.activeAuth.id === '__PRIMARY_AUTH__') {
          primaryBadgeEl.textContent = isLawyerMode ? 'Чинне' : 'Чинний';
          primaryBadgeEl.className = 'px-2 py-0.5 rounded font-label text-[11px] bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container';
        } else {
          primaryBadgeEl.textContent = '';
          primaryBadgeEl.className = 'hidden';
        }
      }

      if (shouldAutoStatus !== false && statusSel) {
        if (chron.autoStatus) {
          statusSel.value = chron.autoStatus;
          lastAutoAppliedStatus = chron.autoStatus;
        } else if (lastAutoAppliedStatus === 'Замінено' || lastAutoAppliedStatus === 'Припинено') {
          statusSel.value = 'Активна';
          lastAutoAppliedStatus = null;
        } else if (statusSel.value === 'Замінено' && chron.lastEventType === 'auth') {
          statusSel.value = 'Активна';
        }
      }

      if (statusHintEl) {
        if (chron.hasTerminateWithRequisites) {
          statusHintEl.textContent = 'Авто: Припинено (Наказ про припинення)';
          statusHintEl.className = 'px-1.5 py-0.5 rounded bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-[10px]';
        } else if (chron.lastEventType === 'replace') {
          statusHintEl.textContent = 'Авто: Замінено';
          statusHintEl.className = 'px-1.5 py-0.5 rounded bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-label text-[10px]';
        } else {
          statusHintEl.textContent = '';
          statusHintEl.className = 'hidden';
        }
      }

      if (extraListEl) {
        extraDocs.forEach(function (doc, idx) {
          if (doc.type === 'auth') {
            var bEl = extraListEl.querySelector('[data-auth-badge-idx="' + idx + '"]');
            if (bEl) {
              var isRep = Boolean(chron.replacedAuthIds[doc.id]);
              var docHasReq = hasAuthOrderRequisites(doc);
              if (isRep) {
                bEl.textContent = 'Замінено (не відноситься до справи)';
                bEl.className = 'px-2 py-0.5 rounded font-label text-[11px] bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container';
              } else if (docHasReq && chron.activeAuth && chron.activeAuth.id === doc.id) {
                bEl.textContent = isLawyerMode ? 'Чинне' : 'Чинний';
                bEl.className = 'px-2 py-0.5 rounded font-label text-[11px] bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container';
              } else {
                bEl.textContent = '';
                bEl.className = 'hidden';
              }
            }
          } else if (doc.type === 'poa') {
            var pEl = extraListEl.querySelector('[data-poa-summary-idx="' + idx + '"]');
            if (pEl) {
              var entry = doc.linked_auth_id ? chron.authById[doc.linked_auth_id] : null;
              var eRep = entry ? Boolean(chron.replacedAuthIds[entry.id]) : false;
              pEl.textContent = entry
                ? ('Прив\'язка: ' + formatAuthBindingLabel(entry, eRep))
                : 'Оберіть наказ про уповноваження вище';
            }
          } else if (doc.type === 'terminate') {
            var tEl = extraListEl.querySelector('[data-terminate-hint-idx="' + idx + '"]');
            if (tEl) {
              var filled = Boolean(String(doc.num || '').trim() && String(doc.date || '').trim());
              tEl.textContent = filled
                ? 'Реквізити внесено — стан справи автоматично змінено на «Припинено».'
                : 'Введіть № наказу та дату (дд.мм.рррр) для автоматичної зміни стану на «Припинено».';
              tEl.className = 'font-body text-[11px] ' + (filled
                ? 'text-light-critical dark:text-dark-critical font-medium'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant');
            }
          }
        });
      }

      return chron;
    }

    function getPrecedingAuthEntries(docIdx) {
      var pAuth = readPrimaryAuthState();
      var list = [{
        id: '__PRIMARY_AUTH__',
        orderNo: 2,
        num: pAuth.num,
        date: pAuth.date,
        bureau_id: pAuth.bureau_id,
        staff_id: pAuth.staff_id
      }];
      for (var i = 0; i < docIdx; i++) {
        if (extraDocs[i] && extraDocs[i].type === 'auth') {
          list.push({
            id: extraDocs[i].id,
            orderNo: i + 3,
            num: extraDocs[i].num,
            date: extraDocs[i].date,
            bureau_id: extraDocs[i].bureau_id,
            staff_id: extraDocs[i].staff_id
          });
        }
      }
      return list;
    }

    function refreshPoaSelectOptionsInDom() {
      if (!extraListEl) return;
      var mode = getCurrentAssignedType();
      var chron = computeCaseChronology(readPrimaryAuthState(), extraDocs, mode);
      extraDocs.forEach(function (doc, idx) {
        if (doc.type !== 'poa') return;
        var sel = extraListEl.querySelector('[data-extra-linked-auth="' + idx + '"]');
        if (!sel) return;
        var prec = getPrecedingAuthEntries(idx);
        sel.innerHTML = prec.map(function (entry) {
          var isRep = Boolean(chron.replacedAuthIds[entry.id]);
          return '<option value="' + esc(entry.id) + '"' + (doc.linked_auth_id === entry.id ? ' selected' : '') + '>' +
            esc(formatAuthBindingLabel(entry, isRep)) +
          '</option>';
        }).join('');
      });
    }

    function renderExtraDocsList(focusLast) {
      if (!extraListEl) return;
      var mode = getCurrentAssignedType();
      var isLawyerMode = mode === 'Адвокат';
      if (!extraDocs.length) {
        extraListEl.innerHTML = '';
        syncCaseDerivedUI(true);
        return;
      }
      var chron = computeCaseChronology(readPrimaryAuthState(), extraDocs, mode);
      extraListEl.innerHTML = extraDocs.map(function (doc, idx) {
        if (doc.type === 'poa' && isLawyerMode) return '';
        var title = (idx + 3) + '. ' + getExtraDocTypeLabel(doc.type, mode);
        var numId = 'm-cc-extra-num-' + idx;
        var dateId = 'm-cc-extra-date-' + idx;
        var numLabel = doc.type === 'poa'
          ? '№ довіреності'
          : ((doc.type === 'auth' && isLawyerMode) ? '№ доручення' : '№ наказу');
        var numPlaceholder = (doc.type === 'auth' && isLawyerMode) ? 'Напр. 015-0001234' : 'Напр. 140-б';
        var extraBody = '';

        if (doc.type === 'auth') {
          if (isLawyerMode) {
            var lawId = 'm-cc-extra-lawyer-' + idx;
            extraBody =
              '<div class="flex flex-col gap-1 pt-1">' +
                '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="' + lawId + '">ПІБ адвоката</label>' +
                '<input id="' + lawId + '" data-extra-lawyer="' + idx + '" type="text" value="' + esc(doc.lawyer_name || '') + '" placeholder="Прізвище Ім\'я По батькові" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-body text-body-md">' +
              '</div>';
          } else {
            var burId = 'm-cc-extra-bur-' + idx;
            var stfId = 'm-cc-extra-stf-' + idx;
            var compatSt = isStaffCompatibleWithBureau(doc.staff_id || '', doc.bureau_id || '') ? (doc.staff_id || '') : '';
            extraBody =
              '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm pt-1">' +
                '<div class="flex flex-col gap-1">' +
                  '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="' + burId + '">Підрозділ</label>' +
                  '<select id="' + burId + '" data-extra-bureau="' + idx + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-body text-body-md">' +
                    buildBureauDropdownHtml(doc.bureau_id || '') +
                  '</select>' +
                '</div>' +
                '<div class="flex flex-col gap-1">' +
                  '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="' + stfId + '">Уповноважений працівник</label>' +
                  '<select id="' + stfId + '" data-extra-staff="' + idx + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-body text-body-md">' +
                    buildCaseStaffOptions(compatSt, doc.bureau_id || '') +
                  '</select>' +
                '</div>' +
              '</div>';
          }
        } else if (doc.type === 'replace') {
          extraBody =
            '<p class="font-body text-[11px] text-light-warning dark:text-dark-warning">' +
              (isLawyerMode
                ? 'Після заміни попередній адвокат більше не відноситься до справи, доки не буде додано нове «Доручення».'
                : 'Після заміни попередній уповноважений працівник більше не відноситься до справи, доки не буде додано новий «Наказ про уповноваження».') +
            '</p>';
        } else if (doc.type === 'poa') {
          var linkId = 'm-cc-extra-link-' + idx;
          var prec = getPrecedingAuthEntries(idx);
          var hasLinked = prec.some(function (p) { return p.id === doc.linked_auth_id; });
          if (!hasLinked && prec.length) {
            doc.linked_auth_id = prec[prec.length - 1].id;
          }
          extraBody =
            '<div class="flex flex-col gap-1 pt-1">' +
              '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="' + linkId + '">Прив\'язка до наказу про уповноваження та працівника *</label>' +
              '<select id="' + linkId + '" data-extra-linked-auth="' + idx + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-body text-body-sm">' +
                prec.map(function (entry) {
                  var isRep = Boolean(chron.replacedAuthIds[entry.id]);
                  return '<option value="' + esc(entry.id) + '"' + (doc.linked_auth_id === entry.id ? ' selected' : '') + '>' +
                    esc(formatAuthBindingLabel(entry, isRep)) +
                  '</option>';
                }).join('') +
              '</select>' +
              '<p data-poa-summary-idx="' + idx + '" class="font-body text-[11px] text-light-primary dark:text-dark-primary"></p>' +
            '</div>';
        } else if (doc.type === 'terminate') {
          extraBody = '<p data-terminate-hint-idx="' + idx + '" class="font-body text-[11px]"></p>';
        }

        return (
          '<div class="p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 flex flex-col gap-gutter-xs">' +
            '<div class="flex items-center justify-between gap-gutter-xs">' +
              '<div class="flex items-center gap-2 min-w-0">' +
                '<p class="font-label text-label-md text-light-on-surface dark:text-dark-on-surface truncate">' + esc(title) + '</p>' +
                (doc.type === 'auth' ? '<span data-auth-badge-idx="' + idx + '" class="hidden px-2 py-0.5 rounded font-label text-[11px]"></span>' : '') +
              '</div>' +
              '<div class="flex items-center gap-1.5 shrink-0">' +
                (doc.type === 'auth' && !isLawyerMode && isAdmin()
                  ? '<button type="button" data-gen-extra-auth-order="' + idx + '" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-light-primary dark:border-dark-primary bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint font-label text-[11px]">' +
                      '<span class="material-symbols-outlined text-[13px]">gavel</span><span>Наказ УПП</span>' +
                    '</button>'
                  : '') +
                '<button type="button" data-remove-extra-doc="' + idx + '" title="Видалити документ" aria-label="Видалити документ" class="inline-flex items-center justify-center w-7 h-7 rounded border border-light-outline dark:border-dark-outline hover:border-light-critical dark:hover:border-dark-critical text-light-critical dark:text-dark-critical bg-light-surface dark:bg-dark-surface shrink-0">' +
                  '<span class="material-symbols-outlined text-[16px]" aria-hidden="true">delete</span>' +
                '</button>' +
              '</div>' +
            '</div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
              '<div class="flex flex-col gap-1">' +
                '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="' + numId + '">' + numLabel + '</label>' +
                '<input id="' + numId + '" data-extra-num="' + idx + '" type="text" value="' + esc(doc.num) + '" placeholder="' + numPlaceholder + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
              '</div>' +
              '<div class="flex flex-col gap-1">' +
                '<label class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" for="' + dateId + '">Дата (дд.мм.рррр)</label>' +
                '<input id="' + dateId + '" data-extra-date="' + idx + '" type="text" inputmode="numeric" maxlength="10" value="' + esc(doc.date) + '" placeholder="дд.мм.рррр" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
              '</div>' +
            '</div>' +
            extraBody +
          '</div>'
        );
      }).join('');

      extraListEl.querySelectorAll('[data-extra-num]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var i = Number(inp.getAttribute('data-extra-num'));
          if (extraDocs[i]) extraDocs[i].num = inp.value;
          refreshPoaSelectOptionsInDom();
          syncCaseDerivedUI(true);
        });
      });

      extraListEl.querySelectorAll('[data-extra-date]').forEach(function (inp) {
        attachUaDateMask(inp);
        inp.addEventListener('input', function () {
          var i = Number(inp.getAttribute('data-extra-date'));
          if (extraDocs[i]) extraDocs[i].date = inp.value;
          syncCaseDerivedUI(true);
        });
      });

      extraListEl.querySelectorAll('[data-extra-lawyer]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var i = Number(inp.getAttribute('data-extra-lawyer'));
          if (extraDocs[i]) extraDocs[i].lawyer_name = inp.value;
          syncCaseDerivedUI(true);
        });
      });

      extraListEl.querySelectorAll('[data-extra-bureau]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var i = Number(sel.getAttribute('data-extra-bureau'));
          if (!extraDocs[i]) return;
          extraDocs[i].bureau_id = sel.value;
          if (!isStaffCompatibleWithBureau(extraDocs[i].staff_id, sel.value)) {
            extraDocs[i].staff_id = '';
          }
          var stSel = extraListEl.querySelector('[data-extra-staff="' + i + '"]');
          if (stSel) {
            stSel.innerHTML = buildCaseStaffOptions(extraDocs[i].staff_id, sel.value);
          }
          refreshPoaSelectOptionsInDom();
          syncCaseDerivedUI(true);
        });
      });

      extraListEl.querySelectorAll('[data-extra-staff]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var i = Number(sel.getAttribute('data-extra-staff'));
          if (extraDocs[i]) extraDocs[i].staff_id = sel.value;
          refreshPoaSelectOptionsInDom();
          syncCaseDerivedUI(true);
        });
      });

      extraListEl.querySelectorAll('[data-extra-linked-auth]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var i = Number(sel.getAttribute('data-extra-linked-auth'));
          if (extraDocs[i]) extraDocs[i].linked_auth_id = sel.value;
          syncCaseDerivedUI(true);
        });
      });

      extraListEl.querySelectorAll('[data-gen-extra-auth-order]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = Number(btn.getAttribute('data-gen-extra-auth-order'));
          if (!extraDocs[i]) return;
          openAuthOrderGeneratorModal({
            client: client,
            clientCase: isEdit ? existingCase : null,
            targetAuthId: extraDocs[i].id,
            liveDraft: {
              kias_number: (document.getElementById('m-cc-kias') || {}).value || '',
              service_type: serviceTypeEl ? serviceTypeEl.value : '',
              case_title: (document.getElementById('m-cc-title') || {}).value || '',
              assigned_type: getCurrentAssignedType(),
              grant_order_num: grantNumEl ? grantNumEl.value : '',
              grant_order_date: grantDateEl ? grantDateEl.value : '',
              extra_orders: extraDocs
            },
            onStaffApplied: function (appliedBur, appliedStf) {
              if (extraDocs[i]) {
                extraDocs[i].bureau_id = appliedBur;
                extraDocs[i].staff_id = appliedStf;
                renderExtraDocsList(false);
              }
            }
          });
        });
      });

      extraListEl.querySelectorAll('[data-remove-extra-doc]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = Number(btn.getAttribute('data-remove-extra-doc'));
          extraDocs.splice(i, 1);
          renderExtraDocsList(false);
        });
      });

      syncCaseDerivedUI(true);

      if (focusLast && extraDocs.length) {
        var lastNum = extraListEl.querySelector('[data-extra-num="' + (extraDocs.length - 1) + '"]');
        if (lastNum) lastNum.focus();
      }
    }

    if (authNumEl) {
      authNumEl.addEventListener('input', function () {
        refreshPoaSelectOptionsInDom();
        syncCaseDerivedUI(true);
      });
    }
    if (authDateEl) {
      authDateEl.addEventListener('input', function () {
        syncCaseDerivedUI(true);
      });
    }
    if (authLawyerEl) {
      authLawyerEl.addEventListener('input', function () {
        syncCaseDerivedUI(true);
      });
    }
    if (authBureauEl && authStaffEl) {
      authBureauEl.addEventListener('change', function () {
        var curSt = authStaffEl.value;
        if (!isStaffCompatibleWithBureau(curSt, authBureauEl.value)) {
          curSt = '';
        }
        authStaffEl.innerHTML = buildCaseStaffOptions(curSt, authBureauEl.value);
        refreshPoaSelectOptionsInDom();
        syncCaseDerivedUI(true);
      });
      authStaffEl.addEventListener('change', function () {
        refreshPoaSelectOptionsInDom();
        syncCaseDerivedUI(true);
      });
    }
    if (assignedTypeEl) {
      assignedTypeEl.addEventListener('change', function () {
        var nextMode = getCurrentAssignedType();
        if (statusSel) {
          if (nextMode === 'Повернення') statusSel.value = 'Повернуто';
          else if (nextMode === 'Відмова') statusSel.value = 'Відмова';
          else if (statusSel.value === 'Повернуто' || statusSel.value === 'Відмова') statusSel.value = 'Активна';
        }
        syncAssignedTypeModeUI();
        renderExtraDocsList(false);
      });
    }

    var modalGenAuthOrderBtn = document.getElementById('m-cc-btn-gen-auth-order');
    if (modalGenAuthOrderBtn) {
      modalGenAuthOrderBtn.addEventListener('click', function () {
        var pState = readPrimaryAuthState();
        openAuthOrderGeneratorModal({
          client: client,
          clientCase: isEdit ? existingCase : null,
          targetAuthId: '__PRIMARY_AUTH__',
          liveDraft: {
            kias_number: (document.getElementById('m-cc-kias') || {}).value || '',
            service_type: serviceTypeEl ? serviceTypeEl.value : '',
            case_title: (document.getElementById('m-cc-title') || {}).value || '',
            assigned_type: getCurrentAssignedType(),
            grant_order_num: grantNumEl ? grantNumEl.value : '',
            grant_order_date: grantDateEl ? grantDateEl.value : '',
            auth_bureau_id: pState.bureau_id,
            auth_staff_id: pState.staff_id
          },
          onStaffApplied: function (appliedBur, appliedStf) {
            if (authBureauEl && authStaffEl) {
              authBureauEl.value = appliedBur;
              authStaffEl.innerHTML = buildCaseStaffOptions(appliedStf, appliedBur);
              authStaffEl.value = appliedStf;
              refreshPoaSelectOptionsInDom();
              syncCaseDerivedUI(true);
            }
          }
        });
      });
    }

    syncAssignedTypeModeUI();
    renderExtraDocsList(false);

    document.querySelectorAll('#case-modal-form [data-add-extra-doc]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var docType = btn.getAttribute('data-add-extra-doc') || 'replace';
        var curMode = getCurrentAssignedType();
        var curChron = computeCaseChronology(readPrimaryAuthState(), extraDocs, curMode);
        var newDoc = {
          id: genId('ORD'),
          type: docType,
          num: '',
          date: '',
          bureau_id: '',
          staff_id: '',
          lawyer_name: '',
          linked_auth_id: ''
        };
        if (docType === 'poa') {
          newDoc.linked_auth_id = curChron.activeAuth
            ? curChron.activeAuth.id
            : (curChron.authEntries.length ? curChron.authEntries[curChron.authEntries.length - 1].id : '__PRIMARY_AUTH__');
        }
        extraDocs.push(newDoc);
        renderExtraDocsList(true);
      });
    });

    var errEl = document.getElementById('case-form-err');
    document.getElementById('m-cc-cancel').addEventListener('click', closeModal);
    guardFormSubmit(document.getElementById('case-modal-form'), function (e) {
      e.preventDefault();
      var titleVal = document.getElementById('m-cc-title').value.trim();
      if (!titleVal) {
        errEl.textContent = 'Вкажіть назву справи або суть питання.';
        errEl.classList.remove('hidden');
        return;
      }

      var finalAssignedType = getCurrentAssignedType();
      var isLawyerMode = finalAssignedType === 'Адвокат';
      var isNoExecutorMode = finalAssignedType === 'Повернення' || finalAssignedType === 'Відмова';

      var dateChecks = isNoExecutorMode
        ? [[grantDateEl, finalAssignedType === 'Відмова' ? '1. Наказ про відмову в наданні БВПД' : '1. Наказ про надання БВПД']]
        : [
            [grantDateEl, '1. Наказ про надання БВПД'],
            [authDateEl, isLawyerMode ? '2. Доручення' : '2. Наказ про уповноваження працівника']
          ];
      for (var i = 0; i < dateChecks.length; i++) {
        if (!isValidUaDateStr(dateChecks[i][0].value.trim())) {
          errEl.textContent = 'Некоректна дата у полі «' + dateChecks[i][1] + '». Введіть у форматі дд.мм.рррр.';
          errEl.classList.remove('hidden');
          dateChecks[i][0].focus();
          return;
        }
      }

      for (var j = 0; j < extraDocs.length; j++) {
        if (extraDocs[j].type === 'poa' && isLawyerMode) continue;
        var dVal = String(extraDocs[j].date || '').trim();
        if (!isValidUaDateStr(dVal)) {
          errEl.textContent = 'Некоректна дата у полі «' + (j + 3) + '. ' + getExtraDocTypeLabel(extraDocs[j].type, finalAssignedType) + '». Введіть у форматі дд.мм.рррр.';
          errEl.classList.remove('hidden');
          var badDateInput = extraListEl ? extraListEl.querySelector('[data-extra-date="' + j + '"]') : null;
          if (badDateInput) badDateInput.focus();
          return;
        }
        if (extraDocs[j].type === 'poa') {
          var precAuth = getPrecedingAuthEntries(j);
          var linkOk = precAuth.some(function (a) { return a.id === extraDocs[j].linked_auth_id; });
          if (!linkOk) {
            errEl.textContent = 'Оберіть наказ про уповноваження та працівника для «' + (j + 3) + '. Довіреність».';
            errEl.classList.remove('hidden');
            return;
          }
        }
      }

      var cleanedExtra = extraDocs.map(function (d) {
        var obj = {
          id: String(d.id || genId('ORD')),
          type: (d.type === 'auth' || d.type === 'poa' || d.type === 'terminate') ? d.type : 'replace',
          num: String(d.num || '').trim(),
          date: String(d.date || '').trim()
        };
        if (obj.type === 'auth') {
          if (isLawyerMode) {
            obj.bureau_id = '';
            obj.staff_id = '';
            obj.lawyer_name = String(d.lawyer_name || '').trim();
          } else {
            obj.bureau_id = String(d.bureau_id || '');
            obj.staff_id = isStaffCompatibleWithBureau(d.staff_id || '', obj.bureau_id) ? String(d.staff_id || '') : '';
            obj.lawyer_name = '';
          }
        } else if (obj.type === 'poa') {
          obj.linked_auth_id = String(d.linked_auth_id || '__PRIMARY_AUTH__');
        }
        return obj;
      });
      var lastReplace = null;
      var lastTerminate = null;
      cleanedExtra.forEach(function (d) {
        if (d.type === 'replace') lastReplace = d;
        if (d.type === 'terminate') lastTerminate = d;
      });

      var primaryAuth = readPrimaryAuthState();
      if (isLawyerMode) {
        primaryAuth.bureau_id = '';
        primaryAuth.staff_id = '';
        primaryAuth.lawyer_name = String(primaryAuth.lawyer_name || '').trim();
      } else {
        primaryAuth.staff_id = isStaffCompatibleWithBureau(primaryAuth.staff_id, primaryAuth.bureau_id) ? primaryAuth.staff_id : '';
        primaryAuth.lawyer_name = '';
      }
      var finalChron = computeCaseChronology(primaryAuth, cleanedExtra, finalAssignedType);
      var finalStatus = statusSel.value;
      if (!isNoExecutorMode) {
        if (finalChron.hasTerminateWithRequisites) {
          finalStatus = 'Припинено';
        } else if (finalChron.lastEventType === 'replace') {
          finalStatus = 'Замінено';
        }
      }

      // Неблокуюча перевірка хронології дат наказів
      function uaDateToCmp(dStr) {
        var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(dStr || '').trim());
        return m ? (m[3] + '-' + m[2] + '-' + m[1]) : '';
      }
      var dateChain = [uaDateToCmp(grantDateEl.value), uaDateToCmp(authDateEl.value)];
      cleanedExtra.forEach(function (d) { dateChain.push(uaDateToCmp(d.date)); });
      var prevCmpDate = '';
      var hasDateOutOfOrder = false;
      for (var dc = 0; dc < dateChain.length; dc++) {
        if (!dateChain[dc]) continue;
        if (prevCmpDate && dateChain[dc] < prevCmpDate) {
          hasDateOutOfOrder = true;
          break;
        }
        prevCmpDate = dateChain[dc];
      }

      var checklistObj = parseCaseChecklist(rec);
      document.querySelectorAll('#case-modal-form [data-modal-chk]').forEach(function (chk) {
        checklistObj[chk.getAttribute('data-modal-chk')] = Boolean(chk.checked);
      });
      checklistObj.first_meeting_date = firstMeetingEl ? (firstMeetingEl.value || '') : '';

      var nowIso = new Date().toISOString().slice(0, 19);
      var savedLawCat = lawCatEl ? lawCatEl.value.trim() : '';
      var savedLawSub = typeof global.formatLawSubcategoryForSave === 'function'
        ? global.formatLawSubcategoryForSave(lawSubcatEl ? lawSubcatEl.value : '', lawSubcatCustomEl ? lawSubcatCustomEl.value : '')
        : (lawSubcatEl ? lawSubcatEl.value.trim() : '');

      var saved = {
        id: isEdit ? rec.id : genId('CAS'),
        client_id: client.id,
        kias_number: document.getElementById('m-cc-kias').value.trim(),
        service_type: serviceTypeEl ? serviceTypeEl.value.trim() : '',
        law_category: savedLawCat,
        law_subcategory: savedLawSub,
        case_title: titleVal,
        assigned_type: finalAssignedType,
        bureau_id: isNoExecutorMode ? '' : finalChron.effectiveBureauId,
        staff_id: isNoExecutorMode ? '' : finalChron.effectiveStaffId,
        lawyer_name: isNoExecutorMode ? '' : finalChron.effectiveLawyerName,
        status: finalStatus,
        grant_order_num: finalAssignedType === 'Повернення' ? '' : document.getElementById('m-cc-grant-num').value.trim(),
        grant_order_date: finalAssignedType === 'Повернення' ? '' : grantDateEl.value.trim(),
        auth_order_num: isNoExecutorMode ? '' : primaryAuth.num.trim(),
        auth_order_date: isNoExecutorMode ? '' : authDateEl.value.trim(),
        auth_bureau_id: (isLawyerMode || isNoExecutorMode) ? '' : primaryAuth.bureau_id,
        auth_staff_id: (isLawyerMode || isNoExecutorMode) ? '' : primaryAuth.staff_id,
        auth_lawyer_name: (!isLawyerMode || isNoExecutorMode) ? '' : primaryAuth.lawyer_name,
        replace_order_num: lastReplace ? lastReplace.num : '',
        replace_order_date: lastReplace ? lastReplace.date : '',
        terminate_order_num: lastTerminate ? lastTerminate.num : '',
        terminate_order_date: lastTerminate ? lastTerminate.date : '',
        extra_orders: cleanedExtra,
        extra_orders_json: JSON.stringify(cleanedExtra),
        representative_client_id: String(rec.representative_client_id || ''),
        representative_type: normalizeCaseRepresentativeType(rec.representative_type),
        representative_name: String(rec.representative_name || ''),
        representative_phone: formatUaPhone(rec.representative_phone || ''),
        representative_basis: String(rec.representative_basis || ''),
        intake_channel: normalizeCaseIntakeChannel(intakeChannelEl ? intakeChannelEl.value : rec.intake_channel),
        dossier_checklist_json: JSON.stringify(checklistObj),
        notes: document.getElementById('m-cc-notes').value.trim(),
        created_by: isEdit ? rec.created_by : (state.currentUser ? state.currentUser.id : ''),
        created_at: isEdit ? (rec.created_at || nowIso) : nowIso,
        updated_at: nowIso
      };

      if (!state.db.ClientCases) state.db.ClientCases = [];
      if (isEdit) {
        var idx = state.db.ClientCases.findIndex(function (cc) { return cc.id === rec.id; });
        if (idx !== -1) state.db.ClientCases[idx] = saved;
      } else {
        state.db.ClientCases.unshift(saved);
      }

      saveDbToCache();
      if (isServerClientsMode()) {
        refreshServerClientsAfterMutation({ savedCase: saved, isNewCase: !isEdit, skipRender: true });
      }
      var syncP = syncMutationToCloud(isEdit ? 'update' : 'create', 'ClientCases', { record: saved });
      if (isServerClientsMode()) {
        Promise.resolve(syncP).then(function () { fetchClientsMeta(); });
      }
      closeModal();
      renderCurrentView();
      if (hasDateOutOfOrder) {
        showToast('Справу збережено, але дата наступного документа передує попередньому', 'warning');
      } else {
        showToast(isEdit ? 'Справу та реквізити наказів оновлено' : 'Справу клієнта додано', 'safe');
      }
    });
  }

  // ==================== МОДУЛЬ 3.5: АНАЛІТИКА ====================
  function getAnalyticsDateRange() {
    var today = todayIso();
    var preset = state.filters.analyticsPreset || 'month';
    var parts = today.split('-').map(Number);
    var yr = parts[0], mo = parts[1], da = parts[2];

    function pad2(n) { return n < 10 ? '0' + n : String(n); }
    function toIso(dt) {
      return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
    }

    if (preset === 'today') return { from: today, to: today };
    if (preset === 'week') {
      var mon = getWeekMondayIso(today);
      var mParts = mon.split('-').map(Number);
      var sunDt = new Date(Date.UTC(mParts[0], mParts[1] - 1, mParts[2] + 6));
      return { from: mon, to: toIso(sunDt) };
    }
    if (preset === 'quarter') {
      var qStartMo = Math.floor((mo - 1) / 3) * 3;
      var qStart = new Date(Date.UTC(yr, qStartMo, 1));
      var qEnd = new Date(Date.UTC(yr, qStartMo + 3, 0));
      return { from: toIso(qStart), to: toIso(qEnd) };
    }
    if (preset === 'custom') {
      var f = state.filters.analyticsFrom || (yr + '-' + pad2(mo) + '-01');
      var t = state.filters.analyticsTo || today;
      if (f > t) { var tmp = f; f = t; t = tmp; }
      return { from: f, to: t };
    }
    var mStart = new Date(Date.UTC(yr, mo - 1, 1));
    var mEnd = new Date(Date.UTC(yr, mo, 0));
    return { from: toIso(mStart), to: toIso(mEnd) };
  }

  function exportAnalyticsXlsx(range, kpi, bureauRows, staffRows) {
    if (!window.XLSX || !window.XLSX.utils) {
      showToast('Бібліотека Excel (XLSX) ще завантажується або недоступна офлайн.', 'warning');
      return;
    }
    var wb = window.XLSX.utils.book_new();
    var kpiSheet = window.XLSX.utils.json_to_sheet([
      { 'Показник': 'Період з', 'Значення': range.from },
      { 'Показник': 'Період по', 'Значення': range.to },
      { 'Показник': 'Всього записів на прийом', 'Значення': kpi.apptsTotal },
      { 'Показник': 'Прийшло клієнтів', 'Значення': kpi.apptsAttended },
      { 'Показник': 'Не зʼявились', 'Значення': kpi.apptsNoShow },
      { 'Показник': 'Повторних звернень', 'Значення': kpi.apptsRepeat },
      { 'Показник': 'Завдань у періоді', 'Значення': kpi.tasksTotal },
      { 'Показник': 'Виконано завдань', 'Значення': kpi.tasksDone },
      { 'Показник': 'Прострочено завдань', 'Значення': kpi.tasksOverdue },
      { 'Показник': 'Доручень керівництва', 'Значення': kpi.dirsTotal },
      { 'Показник': 'Виконано доручень', 'Значення': kpi.dirsDone }
    ]);
    var bSheet = window.XLSX.utils.json_to_sheet(bureauRows.map(function (r) {
      return {
        'Підрозділ': r.name,
        'Активних фахівців': r.staffCount,
        'Записів на прийом': r.appts,
        'Прийшло': r.attended,
        'Повторних': r.repeat,
        'Завдань всього': r.tasks,
        'Завдань виконано': r.tasksDone,
        'Завдань прострочено': r.tasksOverdue,
        'Доручень всього': r.dirs,
        'Доручень виконано': r.dirsDone
      };
    }));
    var sSheet = window.XLSX.utils.json_to_sheet(staffRows.map(function (r) {
      return {
        'Фахівець': r.name,
        'Підрозділ': r.bureau,
        'Записів': r.appts,
        'Прийшло': r.attended,
        'Завдань всього': r.tasks,
        'Виконано': r.tasksDone,
        'Прострочено': r.tasksOverdue,
        'Доручень': r.dirs,
        'Чергування 0 800': r.dutyCount,
        'Виїзд / Правопросвітництво': r.outreachCount,
        'Навчання': r.trainingCount,
        'Відпустка / Лікарняний / Відрядження': r.absenceCount
      };
    }));
    window.XLSX.utils.book_append_sheet(wb, kpiSheet, 'Зведення');
    window.XLSX.utils.book_append_sheet(wb, bSheet, 'Підрозділи');
    window.XLSX.utils.book_append_sheet(wb, sSheet, 'Фахівці');
    window.XLSX.writeFile(wb, 'Аналітика_БПД_' + range.from + '_' + range.to + '.xlsx');
    showToast('Звіт Excel сформовано', 'safe');
  }

  function renderAnalyticsView(container) {
    var range = getAnalyticsDateRange();
    function inRange(iso) {
      var d = String(iso || '').slice(0, 10);
      return Boolean(d) && d >= range.from && d <= range.to;
    }

    var appts = (state.db.Appointments || []).filter(function (a) { return inRange(a.visit_date); });
    var tasks = (state.db.Tasks || []).filter(function (t) { return inRange(t.deadline || t.created_at); });
    var dirs = (state.db.Directives || []).filter(function (d) { return inRange(d.deadline || d.created_at); });
    var avails = (state.db.Availability || []).filter(function (av) { return inRange(av.date); });

    var apptsTotal = appts.length;
    var apptsAttended = appts.filter(function (a) { return a.status === 'Прийшов' || a.status === 'Завершено'; }).length;
    var apptsNoShow = appts.filter(function (a) { return a.status === "Клієнт не з'явився"; }).length;
    var apptsRepeat = appts.filter(function (a) { return Boolean(a.is_repeat); }).length;

    var tasksTotal = tasks.length;
    var tasksDone = tasks.filter(function (t) { return t.status === 'Виконано'; }).length;
    var tasksOverdue = tasks.filter(function (t) { return t.status === 'Прострочено'; }).length;
    var dirsTotal = dirs.length;
    var dirsDone = dirs.filter(function (d) { return d.status === 'Виконано'; }).length;
    var dirsOverdue = dirs.filter(function (d) { return d.status === 'Прострочено'; }).length;

    var dutyAll = avails.filter(function (a) { return a.status === 'Чергування на 0 800'; }).length;
    var outreachAll = avails.filter(function (a) { return a.status === 'Виїзний прийом' || a.status === 'Правопросвітництво'; }).length;
    var trainingAll = avails.filter(function (a) { return a.status === 'Навчання'; }).length;
    var absenceAll = avails.filter(function (a) { return a.status === 'Відпустка' || a.status === 'Лікарняний' || a.status === 'Відрядження'; }).length;

    var kpi = {
      apptsTotal: apptsTotal,
      apptsAttended: apptsAttended,
      apptsNoShow: apptsNoShow,
      apptsRepeat: apptsRepeat,
      tasksTotal: tasksTotal,
      tasksDone: tasksDone,
      tasksOverdue: tasksOverdue,
      dirsTotal: dirsTotal,
      dirsDone: dirsDone
    };

    var bureauRows = (state.db.Bureaus || []).map(function (b) {
      var bAppts = appts.filter(function (a) { return a.bureau_id === b.id; });
      var bTasks = tasks.filter(function (t) { return t.bureau_id === b.id; });
      var bDirs = dirs.filter(function (d) { return d.bureau_id === b.id; });
      return {
        id: b.id,
        name: b.short_name || b.name,
        staffCount: (state.db.Staff || []).filter(function (s) { return s.bureau_id === b.id && s.is_active !== false; }).length,
        appts: bAppts.length,
        attended: bAppts.filter(function (a) { return a.status === 'Прийшов' || a.status === 'Завершено'; }).length,
        repeat: bAppts.filter(function (a) { return Boolean(a.is_repeat); }).length,
        tasks: bTasks.length,
        tasksDone: bTasks.filter(function (t) { return t.status === 'Виконано'; }).length,
        tasksOverdue: bTasks.filter(function (t) { return t.status === 'Прострочено'; }).length,
        dirs: bDirs.length,
        dirsDone: bDirs.filter(function (d) { return d.status === 'Виконано'; }).length
      };
    });

    var staffRows = (state.db.Staff || []).filter(function (s) { return s.is_active !== false; }).map(function (s) {
      var sAppts = appts.filter(function (a) { return a.staff_id === s.id; });
      var sTasks = tasks.filter(function (t) { return t.assignee_id === s.id; });
      var sDirs = dirs.filter(function (d) { return d.assignee_id === s.id; });
      var sAv = avails.filter(function (av) { return av.staff_id === s.id; });
      return {
        name: s.full_name,
        bureau: getBureauShortName(s.bureau_id),
        appts: sAppts.length,
        attended: sAppts.filter(function (a) { return a.status === 'Прийшов' || a.status === 'Завершено'; }).length,
        tasks: sTasks.length,
        tasksDone: sTasks.filter(function (t) { return t.status === 'Виконано'; }).length,
        tasksOverdue: sTasks.filter(function (t) { return t.status === 'Прострочено'; }).length,
        dirs: sDirs.length,
        dutyCount: sAv.filter(function (av) { return av.status === 'Чергування на 0 800'; }).length,
        outreachCount: sAv.filter(function (av) { return av.status === 'Виїзний прийом' || av.status === 'Правопросвітництво'; }).length,
        trainingCount: sAv.filter(function (av) { return av.status === 'Навчання'; }).length,
        absenceCount: sAv.filter(function (av) { return av.status === 'Відпустка' || av.status === 'Лікарняний' || av.status === 'Відрядження'; }).length
      };
    });

    var presets = [
      { id: 'today', label: 'Сьогодні' },
      { id: 'week', label: 'Тиждень' },
      { id: 'month', label: 'Місяць' },
      { id: 'quarter', label: 'Квартал' },
      { id: 'custom', label: 'Період' }
    ];

    var intakeCounts = { 'Прийнято у бюро': 0, 'КЕП': 0, 'Пошта': 0, empty: 0 };
    if (isServerClientsMode() && state.clientsMeta && state.clientsMeta.caseIntakeChannelCounts) {
      intakeCounts['Прийнято у бюро'] = Number(state.clientsMeta.caseIntakeChannelCounts['Прийнято у бюро']) || 0;
      intakeCounts['КЕП'] = Number(state.clientsMeta.caseIntakeChannelCounts['КЕП']) || 0;
      intakeCounts['Пошта'] = Number(state.clientsMeta.caseIntakeChannelCounts['Пошта']) || 0;
      intakeCounts.empty = Number(state.clientsMeta.emptyCaseIntakeChannelCount) || 0;
    } else {
      (state.db.ClientCases || []).forEach(function (cc) {
        var ch = normalizeCaseIntakeChannel(cc && cc.intake_channel);
        if (!ch) intakeCounts.empty++;
        else intakeCounts[ch] = (intakeCounts[ch] || 0) + 1;
      });
    }
    var intakeTotalAll = intakeCounts['Прийнято у бюро'] + intakeCounts['КЕП'] + intakeCounts['Пошта'] + intakeCounts.empty;
    function intakePct(n) { return intakeTotalAll ? Math.round((n / intakeTotalAll) * 100) : 0; }

    container.innerHTML =
      '<div class="flex flex-col gap-gutter-lg">' +
        '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">' +
          '<div class="flex flex-wrap items-center gap-gutter-xs">' +
            presets.map(function (p) {
              var active = (state.filters.analyticsPreset || 'month') === p.id;
              return '<button type="button" data-an-preset="' + p.id + '" class="px-gutter-md py-gutter-xs rounded border font-label text-label-md ' +
                (active ? 'border-light-primary bg-light-primary text-light-on-primary dark:border-dark-primary dark:bg-dark-primary dark:text-dark-on-primary' : 'border-light-outline dark:border-dark-outline bg-light-surface-variant/60 dark:bg-dark-surface-variant/60') +
              '">' + esc(p.label) + '</button>';
            }).join('') +
            (state.filters.analyticsPreset === 'custom'
              ? '<div class="flex items-center gap-gutter-xs ml-gutter-xs">' +
                  '<input id="an-from" type="date" value="' + esc(range.from) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
                  '<span class="font-body text-body-sm">—</span>' +
                  '<input id="an-to" type="date" value="' + esc(range.to) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
                '</div>'
              : '<span class="ml-gutter-sm font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(formatUaShortDate(range.from) + ' – ' + formatUaShortDate(range.to)) + '</span>') +
          '</div>' +
          '<button type="button" id="btn-export-analytics-xlsx" class="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">' +
            '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">download</span><span>Експорт в Excel (.xlsx)</span>' +
          '</button>' +
        '</div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">' +
          '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs">' +
            '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">Прийом громадян</span>' +
            '<span class="font-display text-headline-lg tabular-nums">' + apptsTotal + '</span>' +
            '<span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Прийшло: ' + apptsAttended + ' · Повторних: ' + apptsRepeat + ' · Не зʼявились: ' + apptsNoShow + '</span>' +
          '</div>' +
          '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs">' +
            '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">Завдання (строки)</span>' +
            '<span class="font-display text-headline-lg tabular-nums">' + tasksDone + ' / ' + tasksTotal + '</span>' +
            '<span class="font-body text-body-sm ' + (tasksOverdue > 0 ? 'text-light-critical dark:text-dark-critical font-medium' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant') + '">Виконано: ' + (tasksTotal ? Math.round((tasksDone / tasksTotal) * 100) : 0) + '% · Прострочено: ' + tasksOverdue + '</span>' +
          '</div>' +
          '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs">' +
            '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">Доручення керівництва</span>' +
            '<span class="font-display text-headline-lg tabular-nums">' + dirsDone + ' / ' + dirsTotal + '</span>' +
            '<span class="font-body text-body-sm ' + (dirsOverdue > 0 ? 'text-light-critical dark:text-dark-critical font-medium' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant') + '">Прострочено: ' + dirsOverdue + '</span>' +
          '</div>' +
          '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs">' +
            '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">Табель: активності</span>' +
            '<span class="font-display text-headline-lg tabular-nums">' + (dutyAll + outreachAll + trainingAll) + '</span>' +
            '<span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">0 800: ' + dutyAll + ' · Виїзди/Лекції: ' + outreachAll + ' · Навчання: ' + trainingAll + ' · Відсутності: ' + absenceAll + '</span>' +
          '</div>' +
        '</div>' +

        '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
          '<div class="flex flex-wrap items-center justify-between gap-2">' +
            '<h2 class="font-headline text-title-lg">Звернення БВПД за способом прийняття</h2>' +
            '<span class="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Усього справ: ' + intakeTotalAll + '</span>' +
          '</div>' +
          '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">' +
            [
              { label: 'Прийнято у бюро', count: intakeCounts['Прийнято у бюро'], cls: 'border-light-outline dark:border-dark-outline bg-light-surface-variant/40 dark:bg-dark-surface-variant/40' },
              { label: 'КЕП', count: intakeCounts['КЕП'], cls: 'border-light-primary/35 dark:border-dark-primary/35 bg-light-primary-tint/50 dark:bg-dark-primary-tint/40' },
              { label: 'Пошта', count: intakeCounts['Пошта'], cls: 'border-light-warning/40 dark:border-dark-warning/40 bg-light-warning-container/60 dark:bg-dark-warning-container/50' },
              { label: 'Не вказано', count: intakeCounts.empty, cls: 'border-light-outline/70 dark:border-dark-outline/70 bg-light-surface dark:bg-dark-surface' }
            ].map(function (item) {
              return '<div class="rounded border p-gutter-sm flex flex-col gap-1 ' + item.cls + '">' +
                '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(item.label) + '</span>' +
                '<div class="flex items-baseline justify-between gap-2">' +
                  '<span class="font-display text-headline-md tabular-nums">' + item.count + '</span>' +
                  '<span class="font-mono text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">' + intakePct(item.count) + '%</span>' +
                '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</div>' +

        '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md overflow-hidden">' +
          '<div class="p-gutter-md border-b border-light-outline dark:border-dark-outline flex items-center justify-between">' +
            '<h2 class="font-headline text-title-lg">Розріз по підрозділах (бюро / відділ)</h2>' +
          '</div>' +
          '<div class="overflow-x-auto">' +
            '<table class="w-full text-left border-collapse">' +
              '<thead class="bg-light-surface-variant dark:bg-dark-surface-variant font-label text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
                '<tr><th class="p-gutter-md">Підрозділ</th><th class="p-gutter-md">Штат</th><th class="p-gutter-md">Записів</th><th class="p-gutter-md">Прийшло</th><th class="p-gutter-md">Повторні</th><th class="p-gutter-md">Завдань (Вик. / Простр.)</th><th class="p-gutter-md">Доручень (Вик.)</th></tr>' +
              '</thead>' +
              '<tbody class="divide-y divide-light-outline dark:divide-dark-outline font-body text-body-md">' +
                bureauRows.map(function (r) {
                  return '<tr>' +
                    '<td class="p-gutter-md font-medium">' + esc(r.name) + '</td>' +
                    '<td class="p-gutter-md font-mono text-mono-md">' + r.staffCount + '</td>' +
                    '<td class="p-gutter-md font-mono text-mono-md">' + r.appts + '</td>' +
                    '<td class="p-gutter-md font-mono text-mono-md">' + r.attended + '</td>' +
                    '<td class="p-gutter-md font-mono text-mono-md">' + r.repeat + '</td>' +
                    '<td class="p-gutter-md font-mono text-mono-md">' + r.tasks + ' (' + r.tasksDone + ' / <span class="' + (r.tasksOverdue > 0 ? 'text-light-critical dark:text-dark-critical font-semibold' : '') + '">' + r.tasksOverdue + '</span>)</td>' +
                    '<td class="p-gutter-md font-mono text-mono-md">' + r.dirs + ' (' + r.dirsDone + ')</td>' +
                  '</tr>';
                }).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>' +

        '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md overflow-hidden">' +
          '<div class="p-gutter-md border-b border-light-outline dark:border-dark-outline">' +
            '<h2 class="font-headline text-title-lg">Продуктивність і завантаженість фахівців</h2>' +
          '</div>' +
          '<div class="overflow-x-auto">' +
            '<table class="w-full text-left border-collapse">' +
              '<thead class="bg-light-surface-variant dark:bg-dark-surface-variant font-label text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
                '<tr><th class="p-gutter-md">Фахівець</th><th class="p-gutter-md">Підрозділ</th><th class="p-gutter-md">Записів</th><th class="p-gutter-md">Завдань (Вик. / Простр.)</th><th class="p-gutter-md">Доручень</th><th class="p-gutter-md">0 800 / Виїзди / Навчання / Відсутності</th></tr>' +
              '</thead>' +
              '<tbody class="divide-y divide-light-outline dark:divide-dark-outline font-body text-body-md">' +
                staffRows.map(function (r) {
                  return '<tr>' +
                    '<td class="p-gutter-md font-medium">' + esc(r.name) + '</td>' +
                    '<td class="p-gutter-md text-body-sm">' + esc(r.bureau) + '</td>' +
                    '<td class="p-gutter-md font-mono text-mono-md whitespace-nowrap">' + r.appts + ' (прийшло: ' + r.attended + ')</td>' +
                    '<td class="p-gutter-md font-mono text-mono-md">' + r.tasks + ' (' + r.tasksDone + ' / ' + r.tasksOverdue + ')</td>' +
                    '<td class="p-gutter-md font-mono text-mono-md">' + r.dirs + '</td>' +
                    '<td class="p-gutter-md font-mono text-mono-md">' + r.dutyCount + ' / ' + r.outreachCount + ' / ' + r.trainingCount + ' / ' + r.absenceCount + '</td>' +
                  '</tr>';
                }).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>' +
      '</div>';

    container.querySelectorAll('[data-an-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filters.analyticsPreset = btn.dataset.anPreset;
        if (state.filters.analyticsPreset === 'custom') {
          state.filters.analyticsFrom = range.from;
          state.filters.analyticsTo = range.to;
        }
        renderAnalyticsView(container);
      });
    });
    var anFrom = document.getElementById('an-from');
    var anTo = document.getElementById('an-to');
    if (anFrom) anFrom.addEventListener('change', function () { state.filters.analyticsFrom = anFrom.value; renderAnalyticsView(container); });
    if (anTo) anTo.addEventListener('change', function () { state.filters.analyticsTo = anTo.value; renderAnalyticsView(container); });
    document.getElementById('btn-export-analytics-xlsx').addEventListener('click', function () {
      exportAnalyticsXlsx(range, kpi, bureauRows, staffRows);
    });
  }

  // ==================== МОДУЛЬ 0: ГОЛОВНА (РОБОЧИЙ СТІЛ / КОМАНДНИЙ ЦЕНТР) ====================
  function getGreetingByHour() {
    var h = new Date().getHours();
    if (h < 12) return 'Доброго ранку';
    if (h < 18) return 'Доброго дня';
    return 'Доброго вечора';
  }

  function getGreetingFirstMiddle(fullName) {
    var parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 3) return parts[1] + ' ' + parts[2];
    if (parts.length === 2) return parts[1];
    return parts[0] || 'колего';
  }

  function findMatchingClientForAppointment(appt) {
    if (!appt || !state.db || !Array.isArray(state.db.Clients)) return null;
    var phoneDigits = String(appt.client_phone || '').replace(/\D/g, '');
    var tailDigits = phoneDigits.length >= 7 ? phoneDigits.slice(-9) : '';
    var nameNorm = String(appt.client_name || '').trim().toLowerCase();
    return state.db.Clients.find(function (c) {
      if (tailDigits) {
        var cDigits = String(c.phone || '').replace(/\D/g, '');
        if (cDigits.length >= 7 && cDigits.slice(-9) === tailDigits) return true;
      }
      if (nameNorm && String(c.full_name || '').trim().toLowerCase() === nameNorm) return true;
      return false;
    }) || null;
  }

  function openClientForAppointment(appt) {
    if (!appt) return;
    function openCreateModal() {
      openClientModal({
        full_name: appt.client_name || '',
        phone: formatUaPhone(appt.client_phone),
        bureau_id: appt.bureau_id || (state.currentUser && state.currentUser.bureau_id !== 'DEPT' ? state.currentUser.bureau_id : 'B4'),
        staff_id: appt.staff_id || (state.currentUser ? state.currentUser.id : '')
      }, function (createdClient) {
        if (createdClient && createdClient.id) {
          state.filters.selectedCaseId = '';
          state.filters.selectedClientId = createdClient.id;
          setActiveView('clients');
        }
      });
    }
    if (isServerClientsMode()) {
      fetchClientDuplicatesFromServer({ full_name: appt.client_name, phone: appt.client_phone }, '', false)
        .then(function (matches) {
          var matched = matches && matches.length ? matches[0].client : null;
          if (matched && matched.id) {
            state.filters.selectedCaseId = '';
            state.filters.selectedClientId = matched.id;
            setActiveView('clients');
            return;
          }
          openCreateModal();
        })
        .catch(openCreateModal);
      return;
    }
    var matched = findMatchingClientForAppointment(appt);
    if (matched) {
      state.filters.selectedCaseId = '';
      state.filters.selectedClientId = matched.id;
      setActiveView('clients');
      return;
    }
    openCreateModal();
  }

  function renderHomeView(container) {
    if (!container || !state.currentUser || !state.db) return;
    if (isAdmin()) {
      renderCommandCenterHome(container);
    } else {
      renderEmployeeWorkspaceHome(container);
    }
  }

  function renderEmployeeWorkspaceHome(container) {
    var today = todayIso();
    var u = state.currentUser;
    var f = state.filters;
    var nowMin = timeToMinutes(getCurrentTimeHm());
    var isLawyerDefault = u.bureau_id && u.bureau_id !== 'DEPT';
    var scope = f.homeScheduleScope || 'lawyer';
    var taskTab = f.homeTaskTab || 'all';

    var todayAllAppts = (state.db.Appointments || []).filter(function (a) {
      return a.visit_date === today && a.status !== 'Перенесено' && a.status !== "Клієнт не з'явився";
    });
    var myTodayAppts = todayAllAppts.filter(function (a) {
      return a.staff_id === u.id || (!a.staff_id && a.bureau_id === u.bureau_id);
    });
    var bureauTodayAppts = isLawyerDefault
      ? todayAllAppts.filter(function (a) { return a.bureau_id === u.bureau_id; })
      : todayAllAppts;

    var shownAppts = (scope === 'bureau' ? bureauTodayAppts : myTodayAppts).slice().sort(function (a, b) {
      return String(a.visit_time || '').localeCompare(String(b.visit_time || ''));
    });

    var activeApptId = '';
    for (var ai = 0; ai < shownAppts.length; ai++) {
      var apCandidate = shownAppts[ai];
      if (apCandidate.status === 'Прийом відбувся') continue;
      var sMin = timeToMinutes(apCandidate.visit_time);
      var eMin = sMin + (Number(apCandidate.duration_min) || 30);
      if (nowMin >= sMin && nowMin < eMin) {
        activeApptId = apCandidate.id;
        break;
      }
    }
    if (!activeApptId) {
      var nextAppt = shownAppts.find(function (a) {
        return a.status !== 'Прийом відбувся' && (timeToMinutes(a.visit_time) + (Number(a.duration_min) || 30)) >= nowMin;
      });
      if (nextAppt) activeApptId = nextAppt.id;
    }

    var allVisibleTasks = getVisibleTasks().filter(function (t) { return t.status !== 'Виконано'; });
    var allVisibleDirs = getVisibleDirectives().filter(function (d) { return d.status !== 'Виконано'; });

    var combinedUrgent = [];
    allVisibleTasks.forEach(function (t) {
      var dInfo = computeDeadlineInfo(t.deadline, t.status, t.deadline_time);
      combinedUrgent.push({
        kind: 'task',
        id: t.id,
        title: t.title,
        deadline: t.deadline || '',
        deadline_time: t.deadline_time || '',
        status: t.status || 'Нове',
        level: dInfo.level,
        isToday: t.deadline === today,
        raw: t
      });
    });
    allVisibleDirs.forEach(function (d) {
      var dInfo = computeDeadlineInfo(d.deadline, d.status, d.deadline_time);
      combinedUrgent.push({
        kind: 'order',
        id: d.id,
        title: (d.askod_ref ? (d.askod_ref + ': ') : '') + d.summary,
        deadline: d.deadline || '',
        deadline_time: d.deadline_time || '',
        status: d.status || 'Нове',
        level: dInfo.level,
        isToday: d.deadline === today || d.intermediate_date === today,
        raw: d
      });
    });
    combinedUrgent.sort(function (a, b) {
      var rankA = a.level === 'critical' ? 0 : (a.isToday ? 1 : (a.level === 'warning' ? 2 : 3));
      var rankB = b.level === 'critical' ? 0 : (b.isToday ? 1 : (b.level === 'warning' ? 2 : 3));
      if (rankA !== rankB) return rankA - rankB;
      return String(a.deadline || '9999-12-31').localeCompare(String(b.deadline || '9999-12-31'));
    });

    var filteredUrgent = combinedUrgent.filter(function (it) {
      return taskTab === 'all' || it.kind === taskTab;
    }).slice(0, 6);

    var urgentTaskCount = allVisibleTasks.filter(function (t) {
      return t.status === 'Прострочено' || t.priority === 'Терміновий' || t.deadline === today;
    }).length;
    var urgentDirCount = allVisibleDirs.filter(function (d) {
      return d.status === 'Прострочено' || d.deadline === today || d.intermediate_date === today;
    }).length;

    var clientsById = {};
    var recentCases = [];
    if (isServerClientsMode()) {
      recentCases = ((state.clientsMeta && state.clientsMeta.recentCases) || []).slice(0, 4);
    } else {
      (state.db.Clients || []).forEach(function (c) { clientsById[c.id] = c; });
      recentCases = (state.db.ClientCases || []).slice().sort(function (a, b) {
        var mineA = (a.staff_id === u.id || a.auth_staff_id === u.id) ? 0 : (a.bureau_id === u.bureau_id ? 1 : 2);
        var mineB = (b.staff_id === u.id || b.auth_staff_id === u.id) ? 0 : (b.bureau_id === u.bureau_id ? 1 : 2);
        if (mineA !== mineB) return mineA - mineB;
        return String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''));
      }).slice(0, 4);
    }

    var timelineHtml = shownAppts.length
      ? shownAppts.map(function (a) {
          var isDone = a.status === 'Прийом відбувся';
          var isNow = a.id === activeApptId && !isDone;
          var stObj = a.staff_id ? getStaffById(a.staff_id) : null;
          var metaLine = a.internal_note
            ? a.internal_note
            : (stObj ? ('Фахівець: ' + shortName(stObj.full_name)) : getBureauShortName(a.bureau_id));

          if (isDone) {
            return (
              '<div class="flex items-center justify-between gap-gutter-md p-gutter-sm rounded-md bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline">' +
                '<div class="flex items-center gap-gutter-md min-w-0">' +
                  '<span class="px-2 py-1 rounded-sm bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums shrink-0">' + esc(a.visit_time) + '</span>' +
                  '<div class="min-w-0">' +
                    '<div class="flex items-center gap-gutter-sm flex-wrap">' +
                      '<span class="font-title text-title-md text-light-on-surface-variant dark:text-dark-on-surface-variant line-through">' + esc(a.client_name) + '</span>' +
                      '<span class="px-2 py-0.5 rounded-sm bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(getBureauShortName(a.bureau_id)) + '</span>' +
                    '</div>' +
                    '<p class="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 truncate">' + esc(metaLine) + '</p>' +
                  '</div>' +
                '</div>' +
                '<button type="button" data-home-open-client="' + esc(a.id) + '" class="inline-flex items-center justify-center gap-1 px-gutter-sm py-1.5 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md transition-colors duration-state-change shrink-0">' +
                  '<span class="material-symbols-outlined text-[16px]" aria-hidden="true">folder_open</span>' +
                  '<span>Картка</span>' +
                '</button>' +
              '</div>'
            );
          }

          if (isNow) {
            return (
              '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md p-gutter-md rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-primary dark:border-dark-primary">' +
                '<div class="flex items-start gap-gutter-md min-w-0">' +
                  '<div class="flex flex-col items-center gap-1 shrink-0">' +
                    '<span class="px-2 py-1 rounded-sm bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-mono text-mono-sm tabular-nums">' + esc(a.visit_time) + '</span>' +
                    '<span class="px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint border border-light-primary dark:border-dark-primary text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">Зараз</span>' +
                  '</div>' +
                  '<div class="min-w-0">' +
                    '<div class="flex items-center gap-gutter-xs flex-wrap">' +
                      '<span class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface-elevated">' + esc(a.client_name) + '</span>' +
                      (a.is_repeat ? '<span class="px-2 py-0.5 rounded-sm bg-light-primary-tint dark:bg-dark-primary-tint border border-light-primary dark:border-dark-primary text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">Повторний</span>' : '') +
                    '</div>' +
                    '<p class="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">' + esc(metaLine) + (a.client_phone ? (' · ' + esc(a.client_phone)) : '') + '</p>' +
                  '</div>' +
                '</div>' +
                '<div class="flex items-center gap-gutter-sm shrink-0">' +
                  '<button type="button" data-home-open-client="' + esc(a.id) + '" class="inline-flex items-center gap-1 px-gutter-sm py-1.5 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover font-label text-label-md transition-colors duration-state-change">Відкрити клієнта</button>' +
                  '<button type="button" data-home-ticket="' + esc(a.id) + '" class="inline-flex items-center justify-center gap-1 px-gutter-sm py-1.5 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md transition-colors duration-state-change">Талон</button>' +
                '</div>' +
              '</div>'
            );
          }

          return (
            '<div class="flex items-center justify-between gap-gutter-md p-gutter-sm rounded-md bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change">' +
              '<div class="flex items-center gap-gutter-md min-w-0">' +
                '<span class="px-2 py-1 rounded-sm bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm tabular-nums shrink-0">' + esc(a.visit_time) + '</span>' +
                '<div class="min-w-0">' +
                  '<div class="flex items-center gap-gutter-sm flex-wrap">' +
                    '<span class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">' + esc(a.client_name) + '</span>' +
                    (a.is_repeat ? '<span class="px-2 py-0.5 rounded-sm bg-light-primary-tint dark:bg-dark-primary-tint border border-light-primary dark:border-dark-primary text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">БВПД</span>' : '') +
                  '</div>' +
                  '<p class="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 truncate">' + esc(metaLine) + '</p>' +
                '</div>' +
              '</div>' +
              '<button type="button" data-home-edit-appt="' + esc(a.id) + '" aria-label="Деталі прийому" class="inline-flex items-center justify-center w-9 h-9 rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change shrink-0">' +
                '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_right</span>' +
              '</button>' +
            '</div>'
          );
        }).join('')
      : '<div class="p-gutter-lg rounded-md bg-light-background dark:bg-dark-background border border-dashed border-light-outline dark:border-dark-outline text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">На сьогодні записів клієнтів у цьому режимі немає.</div>';

    var urgentListHtml = filteredUrgent.length
      ? filteredUrgent.map(function (it) {
          var isOverdue = it.level === 'critical';
          var isWarn = it.level === 'warning' || it.isToday;
          var badgeHtml = isOverdue
            ? '<span class="px-2 py-0.5 rounded-full bg-light-critical-container dark:bg-dark-critical-container border border-light-critical dark:border-dark-critical text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-sm">Прострочено</span>'
            : (it.isToday
                ? '<span class="px-2 py-0.5 rounded-full bg-light-warning-container dark:bg-dark-warning-container border border-light-warning dark:border-dark-warning text-light-on-warning-container dark:text-dark-on-warning-container font-label text-label-sm">Сьогодні</span>'
                : '<span class="px-2 py-0.5 rounded-full bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">' + esc(it.status) + '</span>');
          var dateColor = isOverdue
            ? 'text-light-critical dark:text-dark-critical'
            : (isWarn ? 'text-light-warning dark:text-dark-warning' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant');
          return (
            '<div class="flex items-center justify-between gap-gutter-sm p-gutter-sm rounded-md bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change">' +
              '<div class="flex items-start gap-gutter-sm min-w-0 flex-1">' +
                '<input type="checkbox" data-home-done-kind="' + esc(it.kind) + '" data-home-done-id="' + esc(it.id) + '" aria-label="Позначити виконаним" class="mt-0.5 rounded-sm bg-light-surface-variant dark:bg-dark-surface-elevated border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary focus:ring-0 focus:ring-offset-0 shrink-0 cursor-pointer">' +
                '<button type="button" data-home-open-kind="' + esc(it.kind) + '" data-home-open-id="' + esc(it.id) + '" class="flex flex-col gap-1 min-w-0 text-left flex-1">' +
                  '<span class="text-body-sm text-light-on-surface dark:text-dark-on-surface hover:text-light-primary dark:hover:text-dark-primary truncate block">' + esc(it.title) + '</span>' +
                  '<span class="inline-flex items-center gap-1">' + badgeHtml + '</span>' +
                '</button>' +
              '</div>' +
              '<span class="font-mono text-mono-sm ' + dateColor + ' tabular-nums shrink-0">' + esc(it.deadline ? formatUaDayMonth(it.deadline) : '—') + '</span>' +
            '</div>'
          );
        }).join('')
      : '<div class="p-gutter-md rounded-md bg-light-background dark:bg-dark-background border border-dashed border-light-outline dark:border-dark-outline text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Активних завдань або доручень у цій вкладці немає.</div>';

    var recentCasesHtml = recentCases.length
      ? recentCases.map(function (cc) {
          var cl = clientsById[cc.client_id];
          var clName = cc.client_full_name || (cl ? cl.full_name : '') || cc.case_title || 'Справа БВПД';
          return (
            '<div class="flex items-center justify-between gap-gutter-sm p-gutter-sm rounded-md bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change">' +
              '<div class="min-w-0 flex flex-col gap-0.5">' +
                '<div class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">' + esc(clName) + '</div>' +
                '<div class="flex flex-wrap items-center gap-gutter-sm">' +
                  (cc.kias_number ? '<span class="font-mono text-mono-sm text-light-primary dark:text-dark-primary tabular-nums">КІАС ' + esc(cc.kias_number) + '</span>' : '') +
                  (cc.auth_order_num ? '<span class="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">' + esc(cc.auth_order_num) + '</span>' : '') +
                  (!cc.kias_number && !cc.auth_order_num ? '<span class="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">' + esc(cc.case_title || cc.status || 'Активна') + '</span>' : '') +
                '</div>' +
              '</div>' +
              '<button type="button" data-home-case-client="' + esc(cc.client_id || '') + '" aria-label="Відкрити справу клієнта" class="inline-flex items-center justify-center w-9 h-9 rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change shrink-0">' +
                '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>' +
              '</button>' +
            '</div>'
          );
        }).join('')
      : '<div class="p-gutter-md rounded-md bg-light-background dark:bg-dark-background border border-dashed border-light-outline dark:border-dark-outline text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Справ БВПД ще не додано.</div>';

    container.innerHTML =
      '<div class="flex flex-col gap-gutter-lg">' +
        '<!-- Глобальний швидкий пошук клієнтів / справ -->' +
        '<div class="relative max-w-md w-full">' +
          '<label class="relative flex items-center">' +
            '<span class="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">search</span>' +
            '<input id="home-global-search" type="search" autocomplete="off" placeholder="Пошук клієнта, № КІАС, телефону..." aria-label="Пошук клієнта, № КІАС, телефону" class="w-full pl-10 pr-3 py-2 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-body-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:border-light-primary dark:focus:border-dark-primary focus:ring-0 focus:outline-none">' +
          '</label>' +
          '<div id="home-search-results" class="hidden absolute left-0 right-0 top-full mt-1 z-30 bg-light-surface dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline rounded-md overflow-hidden max-h-80 overflow-y-auto"></div>' +
        '</div>' +

        '<!-- 1. Вітання та панель швидких дій -->' +
        '<section aria-label="Вітання та швидкі дії" class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md md:p-gutter-lg flex flex-col gap-gutter-md">' +
          '<div class="flex flex-col gap-1">' +
            '<h2 class="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">' + esc(getGreetingByHour() + ', ' + getGreetingFirstMiddle(u.full_name) + '!') + '</h2>' +
            '<p class="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Сьогодні у вас <strong class="text-light-on-surface dark:text-dark-on-surface tabular-nums">' + myTodayAppts.length + '</strong> прийомів, <strong class="text-light-on-surface dark:text-dark-on-surface tabular-nums">' + urgentTaskCount + '</strong> термінових завдань та <strong class="text-light-on-surface dark:text-dark-on-surface tabular-nums">' + urgentDirCount + '</strong> доручень на контролі.</p>' +
          '</div>' +

          '<div class="flex flex-wrap items-center gap-gutter-sm">' +
            '<button type="button" id="home-act-book" class="inline-flex items-center justify-center gap-1.5 px-gutter-md py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover font-label text-label-md transition-colors duration-state-change">' +
              '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span><span>Записати клієнта</span>' +
            '</button>' +
            '<button type="button" id="home-act-client" class="inline-flex items-center justify-center gap-1.5 px-gutter-md py-2 rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md transition-colors duration-state-change">' +
              '<span class="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">person_add</span><span>+ Новий клієнт</span>' +
            '</button>' +
            '<button type="button" id="home-act-task" class="inline-flex items-center justify-center gap-1.5 px-gutter-md py-2 rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md transition-colors duration-state-change">' +
              '<span class="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">add_task</span><span>+ Завдання</span>' +
            '</button>' +
            '<button type="button" id="home-act-bvpd" class="inline-flex items-center justify-center gap-1.5 px-gutter-md py-2 rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md transition-colors duration-state-change">' +
              '<span class="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">description</span><span>Генератор БВПД</span>' +
            '</button>' +
            '<button type="button" id="home-act-nakaz10" class="inline-flex items-center justify-center gap-1.5 px-gutter-md py-2 rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md transition-colors duration-state-change">' +
              '<span class="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">folder_shared</span><span>Досьє</span>' +
            '</button>' +
            '<button type="button" id="home-act-calculators" class="inline-flex items-center justify-center gap-1.5 px-gutter-md py-2 rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md transition-colors duration-state-change">' +
              '<span class="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">calculate</span><span>Калькулятори</span>' +
            '</button>' +
            '<button type="button" id="home-act-directory" class="inline-flex items-center justify-center gap-1.5 px-gutter-md py-2 rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md transition-colors duration-state-change">' +
              '<span class="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">account_balance</span><span>Довідник судів</span>' +
            '</button>' +
          '</div>' +
        '</section>' +

        '<!-- 2. Основний 60% / 40% спліт: Мій день сьогодні -->' +
        '<section aria-label="Мій день сьогодні" class="flex flex-col gap-gutter-md">' +
          '<div class="flex flex-wrap items-center gap-gutter-sm" role="group" aria-label="Режим записів на сьогодні">' +
            '<button type="button" data-home-scope="lawyer" aria-pressed="' + (scope === 'lawyer' ? 'true' : 'false') + '" class="inline-flex items-center gap-1.5 px-gutter-md py-2 rounded-md border font-title text-title-md transition-colors duration-state-change ' +
              (scope === 'lawyer'
                ? 'bg-light-primary-tint dark:bg-dark-primary-tint border-light-primary dark:border-dark-primary text-light-on-primary-tint dark:text-dark-on-primary-tint'
                : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary dark:hover:border-dark-primary') + '">' +
              '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">person</span><span>Мій день</span>' +
            '</button>' +
            '<button type="button" data-home-scope="bureau" aria-pressed="' + (scope === 'bureau' ? 'true' : 'false') + '" class="inline-flex items-center gap-1.5 px-gutter-md py-2 rounded-md border font-title text-title-md transition-colors duration-state-change ' +
              (scope === 'bureau'
                ? 'bg-light-primary-tint dark:bg-dark-primary-tint border-light-primary dark:border-dark-primary text-light-on-primary-tint dark:text-dark-on-primary-tint'
                : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary dark:hover:border-dark-primary') + '">' +
              '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">domain</span><span>Запис по бюро</span>' +
            '</button>' +
          '</div>' +

          '<div class="grid grid-cols-1 lg:grid-cols-5 gap-gutter-lg items-start">' +
            '<!-- Ліва картка (60%): Таймлайн прийомів -->' +
            '<article class="lg:col-span-3 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md md:p-gutter-lg flex flex-col gap-gutter-md">' +
              '<header class="flex items-center justify-between gap-gutter-md pb-gutter-sm border-b border-light-outline dark:border-dark-outline">' +
                '<div class="flex items-center gap-gutter-sm">' +
                  '<span class="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary" aria-hidden="true">schedule</span>' +
                  '<h3 class="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">' +
                    (scope === 'bureau' ? ('Запис по ' + esc(getBureauShortName(u.bureau_id)) + ' (' + shownAppts.length + ')') : ('Прийоми на сьогодні (' + shownAppts.length + ')')) +
                  '</h3>' +
                '</div>' +
                '<button type="button" id="home-open-schedule" class="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary hover:underline font-label text-label-md">Відкрити розклад →</button>' +
              '</header>' +
              '<div class="flex flex-col gap-gutter-sm">' + timelineHtml + '</div>' +
            '</article>' +

            '<!-- Права колонка (40%): Термінові завдання + Останні справи -->' +
            '<div class="lg:col-span-2 flex flex-col gap-gutter-lg">' +
              '<article class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md md:p-gutter-lg flex flex-col gap-gutter-md">' +
                '<header class="flex items-center gap-gutter-sm">' +
                  '<span class="material-symbols-outlined text-[20px] text-light-warning dark:text-dark-warning" aria-hidden="true">priority_high</span>' +
                  '<h3 class="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">Термінові завдання та доручення</h3>' +
                '</header>' +

                '<div role="tablist" aria-label="Фільтр завдань та доручень" class="inline-flex items-center gap-1 p-1 rounded-md bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline self-start">' +
                  [
                    { id: 'all', label: 'Усі (' + combinedUrgent.length + ')' },
                    { id: 'task', label: 'Завдання (' + allVisibleTasks.length + ')' },
                    { id: 'order', label: 'Доручення (' + allVisibleDirs.length + ')' }
                  ].map(function (tb) {
                    var active = taskTab === tb.id;
                    return '<button type="button" role="tab" aria-selected="' + (active ? 'true' : 'false') + '" data-home-task-tab="' + tb.id + '" class="px-2.5 py-1 rounded-sm font-label text-label-md transition-colors duration-state-change ' +
                      (active
                        ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint border border-light-primary dark:border-dark-primary'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface') + '">' + esc(tb.label) + '</button>';
                  }).join('') +
                '</div>' +

                '<div class="flex flex-col gap-gutter-sm">' + urgentListHtml + '</div>' +
              '</article>' +

              '<article class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md md:p-gutter-lg flex flex-col gap-gutter-md">' +
                '<header class="flex items-center justify-between gap-gutter-md pb-gutter-sm border-b border-light-outline dark:border-dark-outline">' +
                  '<div class="flex items-center gap-gutter-sm">' +
                    '<span class="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary" aria-hidden="true">folder_shared</span>' +
                    '<h3 class="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">Останні справи клієнтів</h3>' +
                  '</div>' +
                  '<button type="button" id="home-open-clients" class="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline">Усі клієнти →</button>' +
                '</header>' +
                '<div class="flex flex-col gap-gutter-sm">' + recentCasesHtml + '</div>' +
              '</article>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';

    var gSearchEl = document.getElementById('home-global-search');
    var gResEl = document.getElementById('home-search-results');
    if (gSearchEl && gResEl) {
      var _gSearchSeq = 0;
      function paintGlobalSearchDropdown(top) {
        if (!top.length) {
          gResEl.innerHTML = '<div class="p-gutter-sm font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Збігів не знайдено</div>';
        } else {
          gResEl.innerHTML = top.map(function (m) {
            return '<button type="button" data-home-pick-client="' + esc(m.clientId) + '" class="w-full px-gutter-sm py-2 text-left hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant flex items-center justify-between gap-2 border-b border-light-outline dark:border-dark-outline last:border-b-0">' +
              '<span class="font-title text-title-md truncate">' + esc(m.title) + '</span>' +
              '<span class="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">' + esc(m.sub || '') + '</span>' +
            '</button>';
          }).join('');
        }
        gResEl.classList.remove('hidden');
        gResEl.querySelectorAll('[data-home-pick-client]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            state.filters.selectedCaseId = '';
            state.filters.selectedClientId = btn.getAttribute('data-home-pick-client');
            setActiveView('clients');
          });
        });
      }

      function renderGlobalSearchMatches() {
        var rawQ = gSearchEl.value.trim();
        var q = rawQ.toLowerCase();
        if (!q) {
          _gSearchSeq++;
          gResEl.classList.add('hidden');
          gResEl.innerHTML = '';
          return;
        }
        if (isServerClientsMode()) {
          _gSearchSeq++;
          var seq = _gSearchSeq;
          fetchQuickClientsSearch(rawQ, { includeCases: true, limit: 8 })
            .then(function (res) {
              if (seq !== _gSearchSeq || !document.getElementById('home-search-results')) return;
              var matches = [];
              (res.clients || []).forEach(function (c) {
                matches.push({ clientId: c.id, title: c.full_name, sub: c.phone || getBureauShortName(c.bureau_id) });
              });
              (res.cases || []).forEach(function (cc) {
                matches.push({
                  clientId: cc.client_id,
                  title: cc.client_full_name || cc.case_title || 'Справа БВПД',
                  sub: 'КІАС ' + (cc.kias_number || '—')
                });
              });
              var uniq = [];
              var seenCl = {};
              matches.forEach(function (m) {
                if (!m.clientId || seenCl[m.clientId]) return;
                seenCl[m.clientId] = true;
                uniq.push(m);
              });
              paintGlobalSearchDropdown(uniq.slice(0, 8));
            })
            .catch(function () {});
          return;
        }

        var matches = [];
        (state.db.Clients || []).forEach(function (c) {
          var hay = (String(c.full_name || '') + ' ' + String(c.phone || '') + ' ' + normalizePhoneDigits(c.phone) + ' ' + String(c.rnokpp || '')).toLowerCase();
          if (hay.indexOf(q) !== -1) {
            matches.push({ clientId: c.id, title: c.full_name, sub: c.phone || getBureauShortName(c.bureau_id) });
          }
        });
        (state.db.ClientCases || []).forEach(function (cc) {
          var hay = (String(cc.kias_number || '') + ' ' + String(cc.auth_order_num || '') + ' ' + String(cc.case_title || '')).toLowerCase();
          if (hay.indexOf(q) !== -1) {
            var cl = clientsById[cc.client_id];
            matches.push({ clientId: cc.client_id, title: cl ? cl.full_name : (cc.case_title || 'Справа БВПД'), sub: 'КІАС ' + (cc.kias_number || '—') });
          }
        });
        var uniq = [];
        var seenCl = {};
        matches.forEach(function (m) {
          if (!m.clientId || seenCl[m.clientId]) return;
          seenCl[m.clientId] = true;
          uniq.push(m);
        });
        paintGlobalSearchDropdown(uniq.slice(0, 8));
      }
      gSearchEl.addEventListener('input', debounce(renderGlobalSearchMatches, isServerClientsMode() ? 220 : 160));
    }

    document.getElementById('home-act-book').addEventListener('click', function () {
      openAppointmentModal({
        bureau_id: isLawyerDefault ? u.bureau_id : 'B4',
        staff_id: isLawyerDefault ? u.id : '',
        visit_date: today,
        visit_time: '14:00'
      });
    });
    document.getElementById('home-act-client').addEventListener('click', function () {
      openClientModal(null, function (savedClient) {
        if (savedClient && savedClient.id) {
          state.filters.selectedCaseId = '';
          state.filters.selectedClientId = savedClient.id;
        }
        renderCurrentView();
      });
    });
    document.getElementById('home-act-task').addEventListener('click', function () { openTaskEditModal(null); });
    document.getElementById('home-act-bvpd').addEventListener('click', function () { setActiveView('bvpd'); });
    document.getElementById('home-act-nakaz10').addEventListener('click', function () { setActiveView('nakaz10'); });
    document.getElementById('home-act-calculators').addEventListener('click', function () { setActiveView('calculators'); });
    document.getElementById('home-act-directory').addEventListener('click', function () { setActiveView('directory'); });
    document.getElementById('home-open-schedule').addEventListener('click', function () {
      state.filters.apptDate = today;
      if (scope === 'bureau' && isLawyerDefault) state.filters.apptBureau = u.bureau_id;
      setActiveView('appointments');
    });
    document.getElementById('home-open-clients').addEventListener('click', function () {
      state.filters.selectedCaseId = '';
      state.filters.selectedClientId = '';
      setActiveView('clients');
    });

    container.querySelectorAll('[data-home-scope]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        f.homeScheduleScope = btn.getAttribute('data-home-scope');
        renderHomeView(container);
      });
    });
    container.querySelectorAll('[data-home-task-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        f.homeTaskTab = btn.getAttribute('data-home-task-tab');
        renderHomeView(container);
      });
    });
    container.querySelectorAll('[data-home-open-client]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var ap = (state.db.Appointments || []).find(function (x) { return x.id === btn.getAttribute('data-home-open-client'); });
        if (ap) openClientForAppointment(ap);
      });
    });
    container.querySelectorAll('[data-home-ticket]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openTicketFromAppointmentId(btn.getAttribute('data-home-ticket'));
      });
    });
    container.querySelectorAll('[data-home-edit-appt]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var ap = (state.db.Appointments || []).find(function (x) { return x.id === btn.getAttribute('data-home-edit-appt'); });
        if (ap) openAppointmentModal(ap);
      });
    });
    container.querySelectorAll('[data-home-done-id]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        if (!chk.checked) return;
        var kind = chk.getAttribute('data-home-done-kind');
        var itemId = chk.getAttribute('data-home-done-id');
        if (kind === 'task') {
          var t = (state.db.Tasks || []).find(function (x) { return x.id === itemId; });
          if (t) {
            t.status = 'Виконано';
            t.closed_at = new Date().toISOString().slice(0, 19);
            saveDbToCache();
            syncMutationToCloud('update', 'Tasks', { record: t });
            showToast('Завдання виконано', 'safe');
            renderCurrentView();
          }
        } else {
          var d = (state.db.Directives || []).find(function (x) { return x.id === itemId; });
          if (d) {
            d.status = 'Виконано';
            saveDbToCache();
            syncMutationToCloud('update', 'Directives', { record: d });
            showToast('Доручення виконано', 'safe');
            renderCurrentView();
          }
        }
      });
    });
    container.querySelectorAll('[data-home-open-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-home-open-kind');
        var itemId = btn.getAttribute('data-home-open-id');
        if (kind === 'task') {
          var t = (state.db.Tasks || []).find(function (x) { return x.id === itemId; });
          if (t) openTaskQuickViewModal(t);
        } else {
          var d = (state.db.Directives || []).find(function (x) { return x.id === itemId; });
          if (d) {
            if (isAdmin()) openDirectiveModal(d);
            else openDirectiveReportModal(d);
          }
        }
      });
    });
    container.querySelectorAll('[data-home-case-client]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cId = btn.getAttribute('data-home-case-client');
        state.filters.selectedCaseId = '';
        if (cId) state.filters.selectedClientId = cId;
        setActiveView('clients');
      });
    });
  }

  function renderCommandCenterHome(container) {
    var today = todayIso();
    var f = state.filters;
    var period = f.homePeriod || 'today';
    var alertFilter = f.homeAlertFilter || 'all';

    var rangeFrom = today;
    var rangeTo = today;
    var prevFrom = shiftIsoDate(today, -1);
    var prevTo = prevFrom;
    var periodDays = 1;
    var periodLabel = 'сьогодні';
    if (period === 'week') {
      rangeFrom = shiftIsoDate(today, -6);
      prevFrom = shiftIsoDate(today, -13);
      prevTo = shiftIsoDate(today, -7);
      periodDays = 7;
      periodLabel = 'за 7 днів';
    } else if (period === 'month') {
      rangeFrom = shiftIsoDate(today, -29);
      prevFrom = shiftIsoDate(today, -59);
      prevTo = shiftIsoDate(today, -30);
      periodDays = 30;
      periodLabel = 'за 30 днів';
    }

    var activeAppts = (state.db.Appointments || []).filter(function (a) {
      return a.status !== 'Перенесено' && a.status !== "Клієнт не з'явився";
    });
    var periodAppts = activeAppts.filter(function (a) {
      return a.visit_date >= rangeFrom && a.visit_date <= rangeTo;
    });
    var prevPeriodApptsCount = activeAppts.filter(function (a) {
      return a.visit_date >= prevFrom && a.visit_date <= prevTo;
    }).length;
    var deltaAppts = periodAppts.length - prevPeriodApptsCount;
    var deltaApptsText = deltaAppts > 0 ? ('+' + deltaAppts + ' до попер.') : (deltaAppts < 0 ? (deltaAppts + ' до попер.') : '= до попер.');

    var sparkCounts = [];
    for (var si = 5; si >= 0; si--) {
      var sDay = shiftIsoDate(today, -si);
      sparkCounts.push(activeAppts.filter(function (a) { return a.visit_date === sDay; }).length);
    }
    var sparkMax = Math.max.apply(null, sparkCounts.concat([1]));

    var serverClientsMode = isServerClientsMode();
    var cMeta = state.clientsMeta || {};
    var activeCases = serverClientsMode
      ? ((cMeta.alertCases || []).filter(function (cc) { return cc.status === 'Активна'; }))
      : (state.db.ClientCases || []).filter(function (cc) { return cc.status === 'Активна'; });
    var activeCasesTotalCount = serverClientsMode ? (Number(cMeta.activeCasesTotal) || 0) : activeCases.length;
    var weekAgo = shiftIsoDate(today, -6);
    var recentCasesCount = serverClientsMode
      ? (Number(cMeta.recentWeekActiveCases) || 0)
      : activeCases.filter(function (cc) {
          return String(cc.created_at || cc.updated_at || '').slice(0, 10) >= weekAgo;
        }).length;

    var overdueTasksList = (state.db.Tasks || []).filter(function (t) { return t.status === 'Прострочено'; });
    var activeDirectivesList = (state.db.Directives || []).filter(function (d) { return d.status !== 'Виконано'; });
    var dueTodayDirsCount = activeDirectivesList.filter(function (d) {
      return d.deadline === today || d.intermediate_date === today || d.status === 'Прострочено';
    }).length;

    var activeStaff = (state.db.Staff || []).filter(function (s) { return s.is_active !== false; });
    var awayStaffCount = 0;
    activeStaff.forEach(function (s) {
      var av = getAvailabilityRecord(s.id, today);
      if (av && av.status && av.status !== 'На робочому місці') awayStaffCount++;
    });
    var presentStaffCount = Math.max(0, activeStaff.length - awayStaffCount);

    var clientsById = {};
    (state.db.Clients || []).forEach(function (c) { clientsById[c.id] = c; });

    var bureauCardsHtml = (state.db.Bureaus || []).map(function (b) {
      var bStaff = activeStaff.filter(function (s) { return s.bureau_id === b.id; });
      var dutyStaffCount = bStaff.filter(function (s) {
        var av = getAvailabilityRecord(s.id, today);
        return !av || !av.status || av.status === 'На робочому місці' || av.status === 'Чергування 0 800';
      }).length;
      var slotCap = Math.max(1, (dutyStaffCount || bStaff.length || 1) * 6 * periodDays);
      var bPeriodAppts = periodAppts.filter(function (a) { return a.bureau_id === b.id; }).length;
      var loadPct = Math.min(100, Math.round((bPeriodAppts / slotCap) * 100));
      var bOverdue = overdueTasksList.filter(function (t) { return t.bureau_id === b.id; }).length;
      var bCasesCount = serverClientsMode
        ? (Number((cMeta.activeCasesByBureau || {})[b.id]) || 0)
        : activeCases.filter(function (cc) { return cc.bureau_id === b.id; }).length;
      var actStatus = getBureauActivityStatus(b, today, null);

      var cardBorder = !actStatus.active
        ? 'border-light-critical dark:border-dark-critical'
        : ((loadPct >= 80 || bOverdue > 0) ? 'border-light-warning dark:border-dark-warning' : 'border-light-outline dark:border-dark-outline');
      var barColor = !actStatus.active
        ? 'bg-light-critical dark:bg-dark-critical'
        : ((loadPct >= 80 || bOverdue > 0) ? 'bg-light-warning dark:bg-dark-warning' : 'bg-light-primary dark:bg-dark-primary');
      var statusPill = !actStatus.active
        ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-critical-container dark:bg-dark-critical-container border border-light-critical dark:border-dark-critical text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-sm">Неактивне</span>'
        : ((loadPct >= 80 || bOverdue > 0)
            ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-warning-container dark:bg-dark-warning-container border border-light-warning dark:border-dark-warning text-light-on-warning-container dark:text-dark-on-warning-container font-label text-label-sm"><span class="w-2 h-2 rounded-full bg-light-warning dark:bg-dark-warning" aria-hidden="true"></span>Високе навантаження</span>'
            : '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint border border-light-primary dark:border-dark-primary text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm"><span class="w-2 h-2 rounded-full bg-light-primary dark:bg-dark-primary" aria-hidden="true"></span>У нормі</span>');

      return (
        '<article data-cmd-bureau="' + esc(b.id) + '" class="' + (b.id === 'DEPT' ? 'md:col-span-2 lg:col-span-3 ' : '') + 'cursor-pointer bg-light-surface dark:bg-dark-surface border ' + cardBorder + ' rounded-lg p-gutter-md flex flex-col justify-between gap-gutter-md h-full hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change">' +
          '<div class="flex flex-col gap-1">' +
            '<div class="flex items-center justify-between gap-gutter-sm">' +
              '<h3 class="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">' + esc(b.short_name || b.name) + '</h3>' +
              statusPill +
            '</div>' +
            '<p class="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">' + esc(b.address) + '</p>' +
          '</div>' +
          '<div class="flex flex-col gap-1">' +
            '<div class="flex items-center justify-between">' +
              '<span class="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Прийоми (' + esc(periodLabel) + ')</span>' +
              '<span class="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">' + bPeriodAppts + ' / ' + slotCap + ' слотів</span>' +
            '</div>' +
            '<div class="w-full h-2 rounded-full bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline overflow-hidden">' +
              '<div class="h-full ' + barColor + ' rounded-full" style="width:' + Math.max(4, loadPct) + '%;"></div>' +
            '</div>' +
          '</div>' +
          '<div class="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
            '<div class="flex items-center gap-gutter-md">' +
              '<span class="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">Чергових: ' + dutyStaffCount + '</span>' +
              '<span class="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">Справ: ' + bCasesCount + '</span>' +
            '</div>' +
            (bOverdue > 0
              ? '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-light-critical-container dark:bg-dark-critical-container border border-light-critical dark:border-dark-critical text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-sm">' + bOverdue + ' простр.</span>'
              : '') +
          '</div>' +
        '</article>'
      );
    }).join('');

    var alerts = [];
    activeDirectivesList.forEach(function (d) {
      var st = d.assignee_id ? getStaffById(d.assignee_id) : null;
      var isOv = d.status === 'Прострочено';
      alerts.push({
        type: isOv ? 'overdue' : 'order',
        icon: isOv ? 'error' : 'schedule',
        iconClass: isOv ? 'text-light-critical dark:text-dark-critical' : 'text-light-warning dark:text-dark-warning',
        text: (d.askod_ref ? (d.askod_ref + ': ') : '') + d.summary + ' — строк ' + (d.deadline ? formatUaShortDate(d.deadline) : 'без строку') + (d.deadline_time ? (' ' + d.deadline_time) : '') + ' · ' + getBureauShortName(d.bureau_id),
        owner: 'Відповідальний: ' + (st ? st.full_name : getBureauShortName(d.bureau_id)),
        actionKind: 'directive',
        actionId: d.id
      });
    });
    overdueTasksList.forEach(function (t) {
      var st = t.assignee_id ? getStaffById(t.assignee_id) : null;
      alerts.push({
        type: 'overdue',
        icon: 'error',
        iconClass: 'text-light-critical dark:text-dark-critical',
        text: 'Прострочене завдання: ' + t.title + ' · ' + getBureauShortName(t.bureau_id),
        owner: 'Відповідальний: ' + (st ? st.full_name : getBureauShortName(t.bureau_id)),
        actionKind: 'task',
        actionId: t.id
      });
    });
    activeCases.forEach(function (cc) {
      var ccAssigned = normalizeCaseAssignedType(cc.assigned_type);
      if (ccAssigned === 'Повернення' || ccAssigned === 'Відмова' || cc.status === 'Повернуто' || cc.status === 'Відмова') {
        return;
      }
      var cl = clientsById[cc.client_id];
      var clFullName = cc.client_full_name || (cl ? cl.full_name : '');
      var isLawyerCase = ccAssigned === 'Адвокат';
      var st = (!isLawyerCase && (cc.staff_id || cc.auth_staff_id)) ? getStaffById(cc.staff_id || cc.auth_staff_id) : null;
      var caseLabel = 'Справа ' + (cc.kias_number ? ('КІАС ' + cc.kias_number) : (cc.case_title || cc.id)) + (clFullName ? (' (' + shortName(clFullName) + ')') : '');
      var unitTxt = cc.bureau_id ? getBureauShortName(cc.bureau_id) : '';
      var ownerLabel = isLawyerCase
        ? ('Адвокат: ' + (cc.lawyer_name || cc.auth_lawyer_name || 'не вказано'))
        : ('Відповідальний: ' + (st ? st.full_name : (unitTxt || 'не призначено')));

      if (!String(cc.auth_order_num || '').trim()) {
        alerts.push({
          type: 'missing-order',
          icon: 'gavel',
          iconClass: 'text-light-critical dark:text-dark-critical',
          text: caseLabel + (isLawyerCase ? ' — відсутнє доручення' : (' — відсутній наказ про уповноваження' + (unitTxt ? ' · ' + unitTxt : ''))),
          owner: ownerLabel,
          actionKind: 'client',
          actionId: cc.client_id || ''
        });
      }

      if (isLawyerCase) return;

      var chk = evaluateCaseChecklist(cc);
      if (chk.isOver7WorkDays || chk.isMeetingOverdueNoProtocol) {
        alerts.push({
          type: 'dossier',
          icon: 'rule_folder',
          iconClass: 'text-light-critical dark:text-dark-critical',
          text: caseLabel + ' — ' + (chk.isOver7WorkDays ? ('1-а зустріч через ' + chk.workingDaysDiff + ' роб. дн. (> 7)') : ('прострочено протокол 1-ї зустрічі (' + chk.daysSinceAuth + ' роб. дн.)')) + (unitTxt ? ' · ' + unitTxt : ''),
          owner: ownerLabel,
          actionKind: 'client',
          actionId: cc.client_id || ''
        });
      } else if (chk.doneCount < chk.total && chk.authIso && chk.authIso <= shiftIsoDate(today, -14)) {
        alerts.push({
          type: 'dossier',
          icon: 'folder_off',
          iconClass: 'text-light-warning dark:text-dark-warning',
          text: caseLabel + ' — неповне досьє (' + chk.doneCount + '/' + chk.total + ')' + (unitTxt ? ' · ' + unitTxt : ''),
          owner: ownerLabel,
          actionKind: 'client',
          actionId: cc.client_id || ''
        });
      }
    });

    var shownAlerts = alerts.filter(function (al) {
      return alertFilter === 'all' || al.type === alertFilter;
    }).slice(0, 6);

    var alertsHtml = shownAlerts.length
      ? shownAlerts.map(function (al) {
          return (
            '<div class="flex items-center justify-between gap-gutter-md p-gutter-sm rounded-md bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change">' +
              '<div class="flex items-start gap-gutter-sm min-w-0">' +
                '<span class="material-symbols-outlined text-[20px] ' + al.iconClass + ' mt-0.5 shrink-0" aria-hidden="true">' + al.icon + '</span>' +
                '<div class="min-w-0 flex flex-col gap-0.5">' +
                  '<p class="text-body-sm text-light-on-surface dark:text-dark-on-surface">' + esc(al.text) + '</p>' +
                  '<span class="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(al.owner) + '</span>' +
                '</div>' +
              '</div>' +
              '<button type="button" data-cmd-alert-kind="' + esc(al.actionKind) + '" data-cmd-alert-id="' + esc(al.actionId) + '" class="inline-flex items-center justify-center px-gutter-sm py-1.5 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md transition-colors duration-state-change shrink-0">Перейти</button>' +
            '</div>'
          );
        }).join('')
      : '<div class="p-gutter-md rounded-md bg-light-background dark:bg-dark-background border border-dashed border-light-outline dark:border-dark-outline text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Подій у цій категорії не виявлено.</div>';

    var weekChartDays = [];
    var weekChartSum = 0;
    for (var wi = 6; wi >= 0; wi--) {
      var wDate = shiftIsoDate(today, -wi);
      var wCnt = activeAppts.filter(function (a) { return a.visit_date === wDate; }).length;
      weekChartSum += wCnt;
      weekChartDays.push({ date: wDate, label: formatUaDayMonth(wDate), count: wCnt, isToday: wi === 0 });
    }
    var weekChartMax = Math.max.apply(null, weekChartDays.map(function (d) { return d.count; }).concat([1]));

    container.innerHTML =
      '<div class="flex flex-col gap-gutter-lg">' +
        '<!-- Верхня панель керування командним центром -->' +
        '<div class="flex flex-wrap items-center justify-between gap-gutter-sm">' +
          '<div role="group" aria-label="Період статистики" class="inline-flex items-center gap-1 p-1 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline">' +
            [
              { id: 'today', label: 'Сьогодні' },
              { id: 'week', label: 'Тиждень' },
              { id: 'month', label: 'Місяць' }
            ].map(function (p) {
              var act = period === p.id;
              return '<button type="button" data-cmd-period="' + p.id + '" aria-pressed="' + (act ? 'true' : 'false') + '" class="px-gutter-sm py-1 rounded-sm font-label text-label-md transition-colors duration-state-change ' +
                (act
                  ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint border border-light-primary dark:border-dark-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface') + '">' + esc(p.label) + '</button>';
            }).join('') +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-gutter-sm">' +
            '<button type="button" id="cmd-new-task" class="inline-flex items-center justify-center gap-1 px-gutter-md py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover font-label text-label-md transition-colors duration-state-change">' +
              '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span><span>Нове завдання</span>' +
            '</button>' +
            '<button type="button" id="cmd-new-directive" class="inline-flex items-center justify-center gap-1 px-gutter-md py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover font-label text-label-md transition-colors duration-state-change">' +
              '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span><span>Нове доручення</span>' +
            '</button>' +
          '</div>' +
        '</div>' +

        '<!-- 1. Топ-5 KPI карток -->' +
        '<section aria-label="Ключові показники відділу" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-gutter-md items-stretch min-w-0">' +
          '<article class="min-w-0 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md flex flex-col justify-between gap-gutter-sm h-full">' +
            '<div class="flex items-center justify-between gap-1">' +
              '<span class="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Прийомів ' + esc(periodLabel) + '</span>' +
              '<span class="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary" aria-hidden="true">event_available</span>' +
            '</div>' +
            '<div class="flex flex-wrap items-baseline justify-between gap-1">' +
              '<span class="font-display text-display-md text-light-on-surface dark:text-dark-on-surface tabular-nums">' + periodAppts.length + '</span>' +
              '<span class="font-mono text-mono-sm text-light-primary dark:text-dark-primary tabular-nums">' + esc(deltaApptsText) + '</span>' +
            '</div>' +
            '<div class="flex items-end gap-1 h-4 pt-1 border-t border-light-outline dark:border-dark-outline" aria-hidden="true">' +
              sparkCounts.map(function (c, idx) {
                var hPct = Math.max(20, Math.round((c / sparkMax) * 100));
                var cls = idx === 5 ? 'bg-light-primary dark:bg-dark-primary' : (idx === 4 ? 'bg-light-primary-tint dark:bg-dark-primary-tint' : 'bg-light-surface-variant dark:bg-dark-surface-elevated');
                return '<span class="flex-1 rounded-sm ' + cls + '" style="height:' + hPct + '%;"></span>';
              }).join('') +
            '</div>' +
          '</article>' +

          '<article class="min-w-0 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md flex flex-col justify-between gap-gutter-sm h-full">' +
            '<div class="flex items-center justify-between gap-1">' +
              '<span class="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Активні справи БВПД</span>' +
              '<span class="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">folder_open</span>' +
            '</div>' +
            '<div class="flex flex-wrap items-baseline justify-between gap-1">' +
              '<span class="font-display text-display-md text-light-on-surface dark:text-dark-on-surface tabular-nums">' + activeCasesTotalCount + '</span>' +
            '</div>' +
            '<div class="pt-1 border-t border-light-outline dark:border-dark-outline">' +
              '<span class="font-mono text-mono-sm text-light-primary dark:text-dark-primary tabular-nums">+' + recentCasesCount + ' за тиждень</span>' +
            '</div>' +
          '</article>' +

          (overdueTasksList.length > 0
            ? '<button type="button" id="cmd-kpi-overdue" class="min-w-0 text-left bg-light-critical-container dark:bg-dark-critical-container border border-light-critical dark:border-dark-critical rounded-lg p-gutter-md flex flex-col justify-between gap-gutter-sm h-full hover:opacity-95 transition-opacity">' +
                '<div class="flex items-center justify-between gap-1 w-full">' +
                  '<span class="font-label text-label-md text-light-on-critical-container dark:text-dark-on-critical-container">Прострочені завдання</span>' +
                  '<span class="material-symbols-outlined text-[18px] text-light-critical dark:text-dark-critical shrink-0" aria-hidden="true">error</span>' +
                '</div>' +
                '<div class="flex flex-wrap items-baseline justify-between gap-1 w-full">' +
                  '<span class="font-display text-display-md text-light-on-surface dark:text-dark-on-surface tabular-nums">' + overdueTasksList.length + '</span>' +
                  '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-light-surface dark:bg-dark-surface border border-light-critical dark:border-dark-critical text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-sm">Критично</span>' +
                '</div>' +
                '<div class="pt-1 border-t border-light-critical/50 dark:border-dark-critical/50 w-full">' +
                  '<span class="font-label text-label-sm text-light-on-critical-container dark:text-dark-on-critical-container">Переглянути в стрічці ↓</span>' +
                '</div>' +
              '</button>'
            : '<button type="button" id="cmd-kpi-overdue" class="min-w-0 text-left bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md flex flex-col justify-between gap-gutter-sm h-full hover:border-light-primary dark:hover:border-dark-primary transition-colors">' +
                '<div class="flex items-center justify-between gap-1 w-full">' +
                  '<span class="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Прострочені завдання</span>' +
                  '<span class="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true">check_circle</span>' +
                '</div>' +
                '<div class="flex flex-wrap items-baseline justify-between gap-1 w-full">' +
                  '<span class="font-display text-display-md text-light-on-surface dark:text-dark-on-surface tabular-nums">0</span>' +
                  '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">Без прострочень</span>' +
                '</div>' +
                '<div class="pt-1 border-t border-light-outline dark:border-dark-outline w-full">' +
                  '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Усе вчасно</span>' +
                '</div>' +
              '</button>') +

          '<article class="min-w-0 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md flex flex-col justify-between gap-gutter-sm h-full">' +
            '<div class="flex items-center justify-between gap-1">' +
              '<span class="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Активні доручення</span>' +
              '<span class="material-symbols-outlined text-[18px] ' + (dueTodayDirsCount > 0 ? 'text-light-warning dark:text-dark-warning' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant') + '" aria-hidden="true">assignment_late</span>' +
            '</div>' +
            '<div class="flex flex-wrap items-baseline justify-between gap-1">' +
              '<span class="font-display text-display-md text-light-on-surface dark:text-dark-on-surface tabular-nums">' + activeDirectivesList.length + '</span>' +
            '</div>' +
            '<div class="pt-1 border-t border-light-outline dark:border-dark-outline">' +
              '<span class="inline-flex items-center px-2 py-0.5 rounded-full border font-label text-label-sm ' +
                (dueTodayDirsCount > 0
                  ? 'bg-light-warning-container dark:bg-dark-warning-container border-light-warning dark:border-dark-warning text-light-on-warning-container dark:text-dark-on-warning-container'
                  : 'bg-light-surface-variant dark:bg-dark-surface-variant border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant') + '">' + dueTodayDirsCount + ' на контролі сьогодні</span>' +
            '</div>' +
          '</article>' +

          '<article class="min-w-0 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md flex flex-col justify-between gap-gutter-sm h-full">' +
            '<div class="flex items-center justify-between gap-1">' +
              '<span class="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Працівників на зміні</span>' +
              '<span class="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">badge</span>' +
            '</div>' +
            '<div class="flex flex-wrap items-baseline justify-between gap-1">' +
              '<span class="font-display text-display-md text-light-on-surface dark:text-dark-on-surface tabular-nums">' + presentStaffCount + ' / ' + activeStaff.length + '</span>' +
            '</div>' +
            '<div class="pt-1 border-t border-light-outline dark:border-dark-outline">' +
              '<span class="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + (awayStaffCount > 0 ? (awayStaffCount + ' поза робочим місцем') : 'Усі на робочих місцях') + '</span>' +
            '</div>' +
          '</article>' +
        '</section>' +

        '<!-- 2. Сітка підрозділів та бюро -->' +
        '<section aria-label="Оперативний стан підрозділів" class="flex flex-col gap-gutter-sm">' +
          '<div class="flex items-center justify-between gap-gutter-md">' +
            '<h2 class="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">Оперативний стан підрозділів (' + state.db.Bureaus.length + ')</h2>' +
            '<button type="button" id="cmd-open-admin" class="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary hover:underline font-label text-label-md">Табель і графік →</button>' +
          '</div>' +
          '<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md items-stretch">' + bureauCardsHtml + '</div>' +
        '</section>' +

        '<!-- 3. Нижній спліт: Стрічка уваги керівника (55%) + Оперативний дашборд (45%) -->' +
        '<section id="home-alerts-feed" aria-label="Оперативний контроль та звітність" class="grid grid-cols-1 lg:grid-cols-11 gap-gutter-lg items-stretch">' +
          '<article class="lg:col-span-6 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md md:p-gutter-lg flex flex-col gap-gutter-md h-full">' +
            '<header class="flex flex-col gap-gutter-sm pb-gutter-sm border-b border-light-outline dark:border-dark-outline">' +
              '<div class="flex items-center justify-between gap-gutter-md">' +
                '<div class="flex items-center gap-gutter-sm">' +
                  '<span class="material-symbols-outlined text-[20px] ' + (alerts.length > 0 ? 'text-light-critical dark:text-dark-critical' : 'text-light-primary dark:text-dark-primary') + '" aria-hidden="true">' + (alerts.length > 0 ? 'notifications_active' : 'notifications') + '</span>' +
                  '<h2 class="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">Потребує уваги керівника</h2>' +
                '</div>' +
                '<span class="inline-flex items-center px-2 py-0.5 rounded-full border font-mono text-mono-sm tabular-nums ' +
                  (alerts.length > 0
                    ? 'bg-light-critical-container dark:bg-dark-critical-container border-light-critical dark:border-dark-critical text-light-on-critical-container dark:text-dark-on-critical-container'
                    : 'bg-light-surface-variant dark:bg-dark-surface-variant border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant') + '">' + alerts.length + ' подій</span>' +
              '</div>' +
              '<div role="tablist" aria-label="Фільтр подій контролю" class="flex flex-wrap items-center gap-1.5">' +
                [
                  { id: 'all', label: 'Усі' },
                  { id: 'order', label: 'Доручення' },
                  { id: 'overdue', label: 'Прострочені' },
                  { id: 'missing-order', label: 'Незаповнені накази' },
                  { id: 'dossier', label: 'Досьє' }
                ].map(function (fl) {
                  var act = alertFilter === fl.id;
                  return '<button type="button" role="tab" aria-selected="' + (act ? 'true' : 'false') + '" data-cmd-alert-filter="' + fl.id + '" class="px-gutter-sm py-1 rounded-full border font-label text-label-md transition-colors duration-state-change ' +
                    (act
                      ? 'bg-light-primary-tint dark:bg-dark-primary-tint border-light-primary dark:border-dark-primary text-light-on-primary-tint dark:text-dark-on-primary-tint'
                      : 'bg-light-background dark:bg-dark-background border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface') + '">' + esc(fl.label) + '</button>';
                }).join('') +
              '</div>' +
            '</header>' +
            '<div class="flex flex-col gap-gutter-sm">' + alertsHtml + '</div>' +
          '</article>' +

          '<article class="lg:col-span-5 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md md:p-gutter-lg flex flex-col justify-between gap-gutter-md h-full">' +
            '<header class="flex items-center justify-between gap-gutter-md pb-gutter-sm border-b border-light-outline dark:border-dark-outline">' +
              '<div class="flex items-center gap-gutter-sm">' +
                '<span class="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary" aria-hidden="true">bar_chart</span>' +
                '<h2 class="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">Оперативний дашборд</h2>' +
              '</div>' +
            '</header>' +
            '<div class="bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm">' +
              '<div class="flex items-center justify-between gap-gutter-sm">' +
                '<span class="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">Прийоми за останні 7 днів по відділу</span>' +
                '<span class="font-mono text-mono-sm text-light-primary dark:text-dark-primary tabular-nums">Усього: ' + weekChartSum + '</span>' +
              '</div>' +
              '<div class="grid grid-cols-7 gap-2 items-end pt-2" style="height: 120px;">' +
                weekChartDays.map(function (d) {
                  var hPct = d.count > 0 ? Math.max(14, Math.round((d.count / weekChartMax) * 78)) : 6;
                  var barCls = d.isToday
                    ? 'bg-light-primary dark:bg-dark-primary'
                    : 'bg-light-primary-tint dark:bg-dark-primary-tint border border-light-primary dark:border-dark-primary';
                  return '<div class="flex flex-col items-center justify-end gap-1 h-full">' +
                    '<span class="font-mono text-mono-sm ' + (d.isToday ? 'text-light-primary dark:text-dark-primary' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant') + ' tabular-nums">' + d.count + '</span>' +
                    '<div class="w-full rounded-sm ' + barCls + '" style="height:' + hPct + '%;"></div>' +
                    '<span class="font-mono text-mono-sm ' + (d.isToday ? 'text-light-on-surface dark:text-dark-on-surface' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant') + ' tabular-nums">' + esc(d.label) + '</span>' +
                  '</div>';
                }).join('') +
              '</div>' +
            '</div>' +
            '<div class="grid grid-cols-2 gap-gutter-sm">' +
              '<button type="button" data-cmd-nav="analytics" class="flex items-center gap-gutter-sm p-gutter-sm rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change text-left">' +
                '<span class="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true">analytics</span>' +
                '<span class="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">Аналітика відділу</span>' +
              '</button>' +
              '<button type="button" data-cmd-nav="analytics2026" class="flex items-center gap-gutter-sm p-gutter-sm rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change text-left">' +
                '<span class="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true">monitoring</span>' +
                '<span class="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">Дашборд</span>' +
              '</button>' +
              '<button type="button" data-cmd-nav="clients" class="flex items-center gap-gutter-sm p-gutter-sm rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change text-left">' +
                '<span class="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true">group</span>' +
                '<span class="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">База клієнтів</span>' +
              '</button>' +
              '<button type="button" data-cmd-nav="admin" class="flex items-center gap-gutter-sm p-gutter-sm rounded-md bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change text-left">' +
                '<span class="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true">badge</span>' +
                '<span class="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">Табель працівників</span>' +
              '</button>' +
            '</div>' +
          '</article>' +
        '</section>' +
      '</div>';

    container.querySelectorAll('[data-cmd-period]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        f.homePeriod = btn.getAttribute('data-cmd-period');
        renderHomeView(container);
      });
    });
    document.getElementById('cmd-new-task').addEventListener('click', function () { openTaskEditModal(null); });
    document.getElementById('cmd-new-directive').addEventListener('click', function () { openDirectiveModal(null); });
    document.getElementById('cmd-open-admin').addEventListener('click', function () { setActiveView('admin'); });
    document.getElementById('cmd-kpi-overdue').addEventListener('click', function () {
      f.homeAlertFilter = 'overdue';
      renderHomeView(container);
      var feedEl = document.getElementById('home-alerts-feed');
      if (feedEl && feedEl.scrollIntoView) feedEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    container.querySelectorAll('[data-cmd-bureau]').forEach(function (card) {
      card.addEventListener('click', function () {
        state.filters.apptBureau = card.getAttribute('data-cmd-bureau');
        state.filters.apptDate = today;
        setActiveView('appointments');
      });
    });
    container.querySelectorAll('[data-cmd-alert-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        f.homeAlertFilter = btn.getAttribute('data-cmd-alert-filter');
        renderHomeView(container);
      });
    });
    container.querySelectorAll('[data-cmd-alert-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-cmd-alert-kind');
        var id = btn.getAttribute('data-cmd-alert-id');
        if (kind === 'directive') {
          var d = (state.db.Directives || []).find(function (x) { return x.id === id; });
          if (d) openDirectiveModal(d);
        } else if (kind === 'task') {
          var t = (state.db.Tasks || []).find(function (x) { return x.id === id; });
          if (t) openTaskQuickViewModal(t);
        } else if (kind === 'client') {
          state.filters.selectedCaseId = '';
          if (id) state.filters.selectedClientId = id;
          setActiveView('clients');
        }
      });
    });
    container.querySelectorAll('[data-cmd-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var navView = btn.getAttribute('data-cmd-nav');
        if (navView === 'clients') {
          state.filters.selectedCaseId = '';
          state.filters.selectedClientId = '';
        }
        setActiveView(navView);
      });
    });
  }

  // ==================== МОДУЛЬ 1: ОГЛЯД ВІДДІЛУ (DASHBOARD) ====================
  function renderDashboardView(container) {
    var today = todayIso();
    var allTasks = getVisibleTasks();
    var allDirs = getVisibleDirectives();
    var activeTasks = allTasks.filter(function (t) { return t.status !== 'Виконано'; });
    var inProgressCount = activeTasks.filter(function (t) { return t.status === 'В роботі' || t.status === 'Нове'; }).length;
    var reviewCount = activeTasks.filter(function (t) { return t.status === 'На перевірці'; }).length;
    var overdueTasks = activeTasks.filter(function (t) { return t.status === 'Прострочено'; }).length;

    var warningTasks = activeTasks.filter(function (t) {
      return computeDeadlineInfo(t.deadline, t.status, t.deadline_time).level === 'warning';
    }).length;
    var warningDirs = allDirs.filter(function (d) {
      return d.status !== 'Виконано' && computeDeadlineInfo(d.deadline, d.status, d.deadline_time).level === 'warning';
    }).length;

    var todayAppts = state.db.Appointments.filter(function (a) {
      return a.visit_date === today && a.status !== 'Перенесено' && a.status !== "Клієнт не з'явився";
    });
    var morningAppts = todayAppts.filter(function (a) { return a.visit_time < '14:00'; }).length;
    var mainAppts = todayAppts.filter(function (a) { return a.visit_time >= '14:00'; }).length;

    var bureauCardsHtml = state.db.Bureaus.map(function (b) {
      var bTasks = state.db.Tasks.filter(function (t) { return t.bureau_id === b.id && t.status !== 'Виконано'; });
      var bOverdue = bTasks.filter(function (t) { return t.status === 'Прострочено'; }).length;
      var bDirs = state.db.Directives.filter(function (d) { return d.bureau_id === b.id && d.status !== 'Виконано'; }).length;
      var bClients = todayAppts.filter(function (a) { return a.bureau_id === b.id; }).length;
      var bStaffCount = state.db.Staff.filter(function (s) { return s.bureau_id === b.id && s.is_active !== false; }).length;
      var actStatus = getBureauActivityStatus(b, today, null);

      var statusBadge = '<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container font-label text-label-sm shrink-0">В нормі</span>';
      if (!actStatus.active) {
        statusBadge = '<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-sm shrink-0">Неактивне</span>';
      } else if (bOverdue > 0 || bTasks.length >= 6) {
        statusBadge = '<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-sm shrink-0">Високий контроль</span>';
      } else if (bDirs > 0 || bTasks.length >= 3) {
        statusBadge = '<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-label text-label-sm shrink-0">Контроль</span>';
      } else if (bStaffCount === 0) {
        statusBadge = '<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm shrink-0">Без працівників</span>';
      }

      return (
        '<article data-open-bureau="' + esc(b.id) + '" class="cursor-pointer h-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary rounded-md p-gutter-md flex flex-col justify-between gap-gutter-md transition-colors duration-state-change">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<div class="flex items-start justify-between gap-gutter-sm">' +
              '<h3 class="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">' + esc(b.name) + '</h3>' +
              statusBadge +
            '</div>' +
            '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(b.address) + '</p>' +
            '<p class="font-mono text-mono-md tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(b.phone) + '</p>' +
            (!actStatus.active && actStatus.reason ? '<p class="font-body text-body-sm text-light-critical dark:text-dark-critical">' + esc(actStatus.reason) + '</p>' : '') +
            (actStatus.active && actStatus.upcomingInactive ? '<p class="font-body text-body-sm text-light-warning dark:text-dark-warning">' + esc(actStatus.reason) + '</p>' : '') +
            (bStaffCount === 0 ? '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant italic">Працівники поки відсутні</p>' : '') +
          '</div>' +
          '<div class="grid grid-cols-3 gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline text-center">' +
            '<div><p class="font-title text-title-lg tabular-nums ' + (bOverdue > 0 ? 'text-light-critical dark:text-dark-critical' : '') + '">' + bTasks.length + '</p><p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Завдання</p></div>' +
            '<div><p class="font-title text-title-lg tabular-nums">' + bDirs + '</p><p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Доручення</p></div>' +
            '<div><p class="font-title text-title-lg tabular-nums text-light-primary dark:text-dark-primary">' + bClients + '</p><p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Клієнти</p></div>' +
          '</div>' +
        '</article>'
      );
    }).join('');

    var heatmapRowsHtml = state.db.Staff.filter(function (s) { return s.is_active !== false; }).map(function (s) {
      var avRec = getAvailabilityRecord(s.id, today);
      var avStatus = avRec ? avRec.status : 'На робочому місці';
      var avLabel = formatAvailabilityLabel(avRec);
      var m = getStaffLoadMetrics(s.id, today);
      var barColor = m.level === 'critical' ? 'bg-light-critical dark:bg-dark-critical' : (m.level === 'warning' ? 'bg-light-warning dark:bg-dark-warning' : 'bg-light-safe dark:bg-dark-safe');
      var txtColor = m.level === 'critical' ? 'text-light-critical dark:text-dark-critical font-bold' : (m.level === 'warning' ? 'text-light-on-warning-container dark:text-dark-warning font-bold' : 'text-light-safe dark:text-dark-safe');
      var levelLabel = m.level === 'critical' ? '16+' : (m.level === 'warning' ? '10–15' : '0–9');

      return (
        '<div class="py-gutter-sm grid grid-cols-1 lg:grid-cols-12 items-center gap-gutter-sm">' +
          '<div class="lg:col-span-4">' +
            '<p class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">' + esc(s.full_name) + '</p>' +
            '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(s.short_position || s.position) + ' · ' + esc(getBureauShortName(s.bureau_id)) + '</p>' +
          '</div>' +
          '<div class="lg:col-span-3">' +
            '<span class="px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ' + getAvailabilityBadgeClass(avStatus) + '">' + esc(avLabel) + '</span>' +
          '</div>' +
          '<div class="lg:col-span-2">' +
            '<span class="font-mono text-mono-md tabular-nums">' + m.activeTasks + ' завд. + ' + m.todayClients + ' клієнт.</span>' +
          '</div>' +
          '<div class="lg:col-span-3 flex items-center gap-gutter-sm">' +
            '<div class="flex-1 h-2 rounded-full bg-light-surface-variant dark:bg-dark-surface-variant overflow-hidden">' +
              '<div class="h-full rounded-full ' + barColor + '" style="width:' + Math.max(8, m.pct) + '%"></div>' +
            '</div>' +
            '<span class="font-label text-label-sm tabular-nums w-16 text-right ' + txtColor + '">Індекс ' + m.totalIndex + ' (' + levelLabel + ')</span>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    container.innerHTML =
      '<!-- Топ-4 KPI картки -->' +
      '<section aria-label="Ключові показники відділу" class="grid grid-cols-2 xl:grid-cols-4 gap-gutter-sm md:gap-gutter-md items-stretch">' +
        '<article class="h-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm md:p-gutter-md flex flex-col justify-between gap-gutter-sm">' +
          '<div class="flex flex-wrap items-center justify-between gap-1"><span class="font-label text-label-sm md:text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Активні завдання</span><span class="material-symbols-outlined text-[18px] md:text-[20px] text-light-primary dark:text-dark-primary">assignment</span></div>' +
          '<p class="font-display text-display-lg-mobile md:text-display-lg tabular-nums">' + activeTasks.length + '</p>' +
          '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + inProgressCount + ' у роботі · ' + reviewCount + ' на перевірці</p>' +
        '</article>' +

        '<article class="h-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm md:p-gutter-md flex flex-col justify-between gap-gutter-sm">' +
          '<div class="flex flex-wrap items-center justify-between gap-1"><span class="font-label text-label-sm md:text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">На контролі (≤48 год)</span><span class="px-2 py-0.5 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-label text-[10px] md:text-label-sm">≤48 год</span></div>' +
          '<p class="font-display text-display-lg-mobile md:text-display-lg tabular-nums text-light-warning dark:text-dark-warning">' + (warningTasks + warningDirs) + '</p>' +
          '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + warningTasks + ' завдань · ' + warningDirs + ' доручень</p>' +
        '</article>' +

        '<article class="h-full bg-light-critical-container dark:bg-dark-critical-container border border-light-critical dark:border-dark-critical rounded-md p-gutter-sm md:p-gutter-md flex flex-col justify-between gap-gutter-sm">' +
          '<div class="flex flex-wrap items-center justify-between gap-1"><span class="font-label text-label-sm md:text-label-md text-light-on-critical-container dark:text-dark-on-critical-container">Прострочені</span><span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-critical dark:bg-dark-critical text-light-on-critical dark:text-dark-on-critical font-label text-[10px] md:text-label-sm"><span class="w-1.5 h-1.5 rounded-full bg-light-on-critical dark:bg-dark-on-critical animate-pulse"></span>Контроль</span></div>' +
          '<p class="font-display text-display-lg-mobile md:text-display-lg tabular-nums text-light-critical dark:text-dark-critical">' + overdueTasks + '</p>' +
          '<p class="font-body text-body-sm text-light-on-critical-container dark:text-dark-on-critical-container">Потребують негайного звіту</p>' +
        '</article>' +

        '<article class="h-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm md:p-gutter-md flex flex-col justify-between gap-gutter-sm">' +
          '<div class="flex flex-wrap items-center justify-between gap-1"><span class="font-label text-label-sm md:text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Клієнтів сьогодні</span><span class="px-2 py-0.5 rounded-full bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container font-label text-[10px] md:text-label-sm">6 бюро</span></div>' +
          '<p class="font-display text-display-lg-mobile md:text-display-lg tabular-nums text-light-primary dark:text-dark-primary">' + todayAppts.length + '</p>' +
          '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + morningAppts + ' ранок · ' + mainAppts + ' основний прийом</p>' +
        '</article>' +
      '</section>' +

      '<!-- Сітка 6 підпорядкованих бюро -->' +
      '<section aria-label="Статус 6 бюро" class="flex flex-col gap-gutter-md">' +
        '<div class="flex flex-wrap items-center justify-between gap-gutter-sm">' +
          '<div>' +
            '<h2 class="font-headline text-headline-md">Статус підпорядкованих бюро (6)</h2>' +
            '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Натисніть на картку бюро, щоб перейти до його розкладу запису на ' + formatUaShortDate(today) + '</p>' +
          '</div>' +
          '<div class="flex items-center gap-gutter-sm">' +
            '<button type="button" id="dash-export-btn" class="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md"><span class="material-symbols-outlined text-[16px]">download</span>Експорт звітів (.xlsx / .csv)</button>' +
            '<button type="button" id="dash-open-board" class="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline">Відкрити розклад →</button>' +
          '</div>' +
        '</div>' +
        '<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-md items-stretch">' + bureauCardsHtml + '</div>' +
      '</section>' +

      '<!-- Карта завантаженості персоналу -->' +
      '<section aria-label="Карта завантаженості персоналу" class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
        '<div class="flex flex-wrap items-center justify-between gap-gutter-sm">' +
          '<div>' +
            '<h2 class="font-headline text-headline-md">Карта завантаженості персоналу</h2>' +
            '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Формула: Активні завдання + Записані клієнти на сьогодні (' + formatUaShortDate(today) + ')</p>' +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-gutter-md font-label text-label-sm">' +
            '<span class="flex items-center gap-gutter-xs text-light-safe dark:text-dark-safe"><span class="w-2.5 h-2.5 rounded-full bg-light-safe dark:bg-dark-safe"></span>0–9 (Норма)</span>' +
            '<span class="flex items-center gap-gutter-xs text-light-on-warning-container dark:text-dark-warning"><span class="w-2.5 h-2.5 rounded-full bg-light-warning dark:bg-dark-warning"></span>10–15 (Підвищене)</span>' +
            '<span class="flex items-center gap-gutter-xs text-light-critical dark:text-dark-critical"><span class="w-2.5 h-2.5 rounded-full bg-light-critical dark:bg-dark-critical"></span>16+ (Перевантаження)</span>' +
          '</div>' +
        '</div>' +
        '<div class="divide-y divide-light-outline dark:divide-dark-outline">' + heatmapRowsHtml + '</div>' +
      '</section>';

    container.querySelectorAll('[data-open-bureau]').forEach(function (card) {
      card.addEventListener('click', function () {
        state.filters.apptBureau = card.getAttribute('data-open-bureau');
        setActiveView('appointments');
      });
    });
    document.getElementById('dash-open-board').addEventListener('click', function () {
      setActiveView('appointments');
    });
    document.getElementById('dash-export-btn').addEventListener('click', openExportModal);
  }

  // ==================== МОДУЛЬ 2: ІНТЕРАКТИВНЕ ТАБЛО ЗАПИСУ КЛІЄНТІВ ====================
  function getFilteredAppointments() {
    var q = (state.filters.apptSearch || '').trim().toLowerCase();
    return state.db.Appointments.filter(function (a) {
      if (state.filters.apptBureau !== 'ALL' && a.bureau_id !== state.filters.apptBureau) return false;
      if (state.filters.apptStaff !== 'ALL' && a.staff_id !== state.filters.apptStaff) return false;
      if (q) {
        var hay = (a.client_name + ' ' + a.client_phone + ' ' + a.ticket_number).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderAppointmentsBodyHtml() {
    var f = state.filters;
    if (f.apptScale === 'day') {
      return f.apptBureau === 'ALL' ? renderAppointmentsMatrixDay() : renderAppointmentsSingleBureauDay();
    }
    if (f.apptScale === 'week') {
      return renderAppointmentsWeekView();
    }
    if (f.apptScale === 'quarter') {
      return renderAppointmentsQuarterView();
    }
    return renderAppointmentsMonthView();
  }

  function renderAppointmentsView(container) {
    var f = state.filters;
    var staffList = state.db.Staff.filter(function (s) {
      if (s.is_active === false) return false;
      if (f.apptBureau !== 'ALL') return s.bureau_id === f.apptBureau;
      return s.bureau_id !== 'DEPT';
    });

    var bureauTabsHtml = '<button type="button" data-appt-bureau="ALL" class="px-gutter-sm py-gutter-xs rounded font-label text-label-md ' +
      (f.apptBureau === 'ALL'
        ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint'
        : 'border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant') +
      '">Усі 6 бюро</button>';

    state.db.Bureaus.forEach(function (b) {
      var active = f.apptBureau === b.id;
      bureauTabsHtml += '<button type="button" data-appt-bureau="' + esc(b.id) + '" class="px-gutter-sm py-gutter-xs rounded font-label text-label-md ' +
        (active
          ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint'
          : 'border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant') +
        '">' + esc(b.short_name || b.name) + '</button>';
    });

    var staffOptsHtml = '<option value="ALL">Усі фахівці (' + staffList.length + ')</option>';
    staffList.forEach(function (s) {
      var avRec = getAvailabilityRecord(s.id, f.apptDate);
      var avLabel = formatAvailabilityLabel(avRec);
      var suffix = avLabel !== 'На робочому місці' ? (' [' + avLabel + ']') : '';
      staffOptsHtml += '<option value="' + esc(s.id) + '"' + (f.apptStaff === s.id ? ' selected' : '') + '>' +
        esc(s.full_name) + ' (' + esc(getBureauShortName(s.bureau_id)) + ')' + esc(suffix) + '</option>';
    });

    var bodyHtml = renderAppointmentsBodyHtml();

    container.innerHTML =
      '<section aria-label="Фільтри розкладу" class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
        '<div class="flex flex-wrap items-center justify-between gap-gutter-md">' +
          '<div class="flex flex-wrap items-center gap-gutter-xs">' + bureauTabsHtml + '</div>' +
          '<div class="flex flex-wrap items-center gap-gutter-xs">' +
            '<button type="button" id="appt-prev-period" aria-label="Попередній період" class="w-8 h-8 rounded border border-light-outline dark:border-dark-outline flex items-center justify-center"><span class="material-symbols-outlined text-[18px]">chevron_left</span></button>' +
            '<input type="date" id="appt-date-picker" value="' + esc(f.apptDate) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-mono text-mono-md px-gutter-sm py-1">' +
            '<button type="button" id="appt-today-btn" class="px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-md">Сьогодні</button>' +
            '<button type="button" id="appt-next-period" aria-label="Наступний період" class="w-8 h-8 rounded border border-light-outline dark:border-dark-outline flex items-center justify-center"><span class="material-symbols-outlined text-[18px]">chevron_right</span></button>' +
          '</div>' +
        '</div>' +

        '<div class="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<div class="flex flex-wrap items-center gap-gutter-sm flex-1">' +
            '<select id="appt-staff-filter" aria-label="Фільтр за фахівцем" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md py-gutter-xs px-gutter-sm max-w-xs">' + staffOptsHtml + '</select>' +
            '<div class="relative flex-1 min-w-[200px] max-w-sm">' +
              '<span class="material-symbols-outlined text-[18px] absolute left-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant">search</span>' +
              '<input id="appt-search-input" type="search" value="' + esc(f.apptSearch) + '" placeholder="Пошук за ПІБ, телефоном, № талона..." class="w-full pl-8 pr-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md">' +
            '</div>' +
          '</div>' +

          '<div class="flex items-center gap-gutter-sm">' +
            '<div role="tablist" aria-label="Масштаб календаря" class="inline-flex items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline dark:border-dark-outline">' +
              scaleTabBtn('day', 'День') +
              scaleTabBtn('week', 'Тиждень') +
              scaleTabBtn('month', 'Місяць') +
              scaleTabBtn('quarter', '3 місяці') +
            '</div>' +
            '<button type="button" id="appt-new-btn" class="inline-flex items-center gap-1 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">' +
              '<span class="material-symbols-outlined text-[18px]">add</span><span>Записати</span>' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<div id="appt-body-wrap" class="flex flex-col gap-gutter-md">' + bodyHtml + '</div>';

    bindAppointmentsEvents(container);
  }

  function scaleTabBtn(scale, label) {
    var active = state.filters.apptScale === scale;
    return '<button type="button" role="tab" aria-selected="' + active + '" data-appt-scale="' + scale + '" class="px-gutter-sm py-gutter-xs rounded font-label text-label-md ' +
      (active
        ? 'bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary border border-light-outline dark:border-dark-outline'
        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant') +
      '">' + label + '</button>';
  }

  function getApptStatusBadge(status) {
    if (status === 'Прийом відбувся') {
      return 'bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container';
    }
    if (status === 'Записаний') {
      return 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint';
    }
    if (status === 'Перенесено') {
      return 'bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container';
    }
    return 'bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container';
  }

  function renderAppointmentsMatrixDay() {
    var dayDate = state.filters.apptDate;
    var dayAppts = getFilteredAppointments().filter(function (a) { return a.visit_date === dayDate; });
    var bureaus = state.db.Bureaus;

    // Pre-index day appointments and staff by bureau once (O(N) vs 108 x O(N))
    var filteredDayByBureau = {};
    dayAppts.forEach(function (a) {
      if (!filteredDayByBureau[a.bureau_id]) filteredDayByBureau[a.bureau_id] = [];
      var sMin = timeToMinutes(a.visit_time);
      filteredDayByBureau[a.bureau_id].push({
        appt: a,
        startMin: sMin,
        endMin: sMin + (Number(a.duration_min) || 30)
      });
    });

    var activeAllDayByBureau = {};
    state.db.Appointments.forEach(function (a) {
      if (a.visit_date !== dayDate) return;
      if (a.status === 'Перенесено' || a.status === "Клієнт не з'явився") return;
      if (!activeAllDayByBureau[a.bureau_id]) activeAllDayByBureau[a.bureau_id] = [];
      var sMin = timeToMinutes(a.visit_time);
      activeAllDayByBureau[a.bureau_id].push({
        startMin: sMin,
        endMin: sMin + (Number(a.duration_min) || 30)
      });
    });

    var staffByBureau = {};
    state.db.Staff.forEach(function (s) {
      if (s.is_active === false) return;
      if (!staffByBureau[s.bureau_id]) staffByBureau[s.bureau_id] = [];
      staffByBureau[s.bureau_id].push(s);
    });

    function getBureauSlotCapacity(bureauId, time) {
      var act = getBureauActivityStatus(getBureauById(bureauId), dayDate, time, 30);
      if (!act.active) return { active: false, reason: act.reason, canBookMore: false };
      var slotStart = timeToMinutes(time);
      var slotEnd = slotStart + 30;
      var bureauStaff = staffByBureau[bureauId] || [];
      var isSingleStaff = bureauStaff.length === 1;
      var availCount = 0;
      for (var i = 0; i < bureauStaff.length; i++) {
        if (!isStaffBlockedForRange(bureauStaff[i].id, dayDate, slotStart, slotEnd, isSingleStaff).blocked) {
          availCount++;
        }
      }
      if (bureauStaff.length > 0 && availCount === 0) {
        return { active: false, reason: 'Усі фахівці підрозділу відсутні у цей час', canBookMore: false };
      }
      var bureauActiveAppts = activeAllDayByBureau[bureauId] || [];
      var activeOverlapping = 0;
      for (var j = 0; j < bureauActiveAppts.length; j++) {
        if (rangesOverlap(bureauActiveAppts[j].startMin, bureauActiveAppts[j].endMin, slotStart, slotEnd)) {
          activeOverlapping++;
        }
      }
      var effectiveMax = bureauStaff.length ? availCount : 1;
      return {
        active: true,
        reason: '',
        canBookMore: activeOverlapping < effectiveMax
      };
    }

    function buildRows(slots, isMainBlock) {
      return slots.map(function (time) {
        var slotStart = timeToMinutes(time);
        var cells = bureaus.map(function (b) {
          var bList = filteredDayByBureau[b.id] || [];
          var startingMatches = [];
          var continuingMatches = [];
          for (var k = 0; k < bList.length; k++) {
            var item = bList[k];
            var a = item.appt;
            if (a.visit_time === time) {
              startingMatches.push(a);
            } else if (a.status !== 'Перенесено' && a.status !== "Клієнт не з'явився" && item.startMin < slotStart && item.endMin > slotStart) {
              continuingMatches.push(a);
            }
          }
          var cap = getBureauSlotCapacity(b.id, time);

          if (!startingMatches.length && !continuingMatches.length) {
            if (!cap.active) {
              return '<td class="px-gutter-sm py-gutter-xs align-top min-w-[145px]">' +
                '<div title="' + esc(cap.reason) + '" class="px-2 py-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-[11px] opacity-75">Неактивне</div>' +
              '</td>';
            }
            return '<td class="px-gutter-sm py-gutter-xs align-top min-w-[145px]">' +
              '<button type="button" data-book-slot="1" data-bureau="' + esc(b.id) + '" data-date="' + esc(dayDate) + '" data-time="' + esc(time) + '" class="w-full text-left px-2 py-1 rounded border border-dashed border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-sm">+ Записати</button>' +
            '</td>';
          }

          var itemsHtml = startingMatches.map(function (a) {
            var sp = a.staff_id ? getStaffById(a.staff_id) : null;
            var dur = Number(a.duration_min) || 30;
            var endLbl = minutesToTime(timeToMinutes(a.visit_time) + dur);
            return '<div class="p-1.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant flex flex-col gap-0.5">' +
              '<div class="flex items-center justify-between gap-1">' +
                '<button type="button" data-edit-appt="' + esc(a.id) + '" class="font-title text-label-md text-left hover:underline truncate">' + esc(shortName(a.client_name)) + '</button>' +
                (a.is_repeat ? '<span class="material-symbols-outlined text-[14px] text-light-warning dark:text-dark-warning shrink-0" title="Повторне звернення">repeat</span>' : '') +
              '</div>' +
              '<span class="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">' +
                (sp ? esc(shortName(sp.full_name)) : 'Черговий') + (dur > 30 ? (' · ' + esc(a.visit_time + '–' + endLbl)) : '') +
              '</span>' +
              (a.internal_note ? '<span class="font-body text-[10px] text-light-primary dark:text-dark-primary truncate" title="' + esc(a.internal_note) + '">📝 ' + esc(a.internal_note) + '</span>' : '') +
              '<div class="flex items-center justify-between gap-1 mt-0.5">' +
                '<span class="px-1.5 py-0.2 rounded-full text-[10px] font-label ' + getApptStatusBadge(a.status) + '">' + esc(a.status) + '</span>' +
                '<div class="flex items-center gap-1.5 shrink-0">' +
                  '<button type="button" data-appt-client-db="' + esc(a.id) + '" title="Відкрити або створити картку в Базі клієнтів" class="font-label text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary hover:underline">Клієнт</button>' +
                  '<button type="button" data-appt-bvpd="' + esc(a.id) + '" title="Оформити заяву / наказ БВПД" class="font-label text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary hover:underline">БВПД</button>' +
                  '<button type="button" data-appt-nakaz10="' + esc(a.id) + '" title="Створити справу в «Досьє»" class="font-label text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary hover:underline">Досьє</button>' +
                  '<button type="button" data-open-ticket="' + esc(a.id) + '" class="font-label text-[11px] text-light-primary dark:text-dark-primary hover:underline">Талон</button>' +
                '</div>' +
              '</div>' +
            '</div>';
          }).join('');

          var contHtml = continuingMatches.map(function (a) {
            var sp = a.staff_id ? getStaffById(a.staff_id) : null;
            var endLbl = minutesToTime(timeToMinutes(a.visit_time) + (Number(a.duration_min) || 30));
            return '<div class="px-1.5 py-1 rounded border border-dashed border-light-primary/40 dark:border-dark-primary/40 bg-light-primary-tint/40 dark:bg-dark-primary-tint/40 text-[11px]">' +
              '<p class="font-label truncate">↳ ' + esc(shortName(a.client_name)) + ' (до ' + esc(endLbl) + ')</p>' +
              (sp ? '<p class="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">' + esc(shortName(sp.full_name)) + '</p>' : '') +
            '</div>';
          }).join('');

          var addMoreBtn = cap.canBookMore
            ? '<button type="button" data-book-slot="1" data-bureau="' + esc(b.id) + '" data-date="' + esc(dayDate) + '" data-time="' + esc(time) + '" class="w-full text-left px-2 py-0.5 rounded border border-dashed border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary text-light-primary dark:text-dark-primary font-label text-[11px]">+ Ще клієнт</button>'
            : '';

          return '<td class="px-gutter-sm py-gutter-xs align-top min-w-[155px]"><div class="flex flex-col gap-1">' + itemsHtml + contHtml + addMoreBtn + '</div></td>';
        }).join('');

        return '<tr class="' + (isMainBlock ? '' : 'bg-light-surface-variant/30 dark:bg-dark-surface-variant/30') + '">' +
          '<td class="sticky left-0 z-10 bg-light-surface dark:bg-dark-surface px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums font-bold border-r border-light-outline dark:border-dark-outline whitespace-nowrap">' + esc(time) + '</td>' +
          cells +
        '</tr>';
      }).join('');
    }

    var desktopTable =
      '<section aria-label="Зведена матриця запису по 6 бюро" class="hidden md:block bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md overflow-x-auto">' +
        '<table class="min-w-[1020px] w-full border-collapse text-left">' +
          '<thead class="bg-light-surface-variant dark:bg-dark-surface-variant border-b border-light-outline dark:border-dark-outline">' +
            '<tr>' +
              '<th scope="col" class="sticky left-0 z-10 bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-md py-gutter-sm font-label text-label-md border-r border-light-outline dark:border-dark-outline w-24">Час</th>' +
              bureaus.map(function (b) {
                return '<th scope="col" class="px-gutter-sm py-gutter-sm font-label text-label-md">' + esc(b.short_name || b.name) + '</th>';
              }).join('') +
            '</tr>' +
          '</thead>' +
          '<tbody class="divide-y divide-light-outline dark:divide-dark-outline">' +
            '<tr><td colspan="7" class="bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-md py-1.5 font-title text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">09:00 – 14:00 • Ранковий прийом / додатковий запис</td></tr>' +
            buildRows(CFG.TIME_SLOTS.morning, false) +
            '<tr><td colspan="7" class="bg-light-primary-tint dark:bg-dark-primary-tint px-gutter-md py-1.5 font-title text-label-md text-light-on-primary-tint dark:text-dark-on-primary-tint">14:00 – 18:00 • Основний прийом за попереднім записом (пріоритетне вікно)</td></tr>' +
            buildRows(CFG.TIME_SLOTS.afternoon, true) +
          '</tbody>' +
        '</table>' +
      '</section>';

    var mobileBureauId = state.filters.apptBureau === 'ALL' ? 'B4' : state.filters.apptBureau;
    var mobileCards =
      '<div class="md:hidden flex flex-col gap-gutter-md">' +
        renderMobileAccordionSection('acc-morning', '09:00 – 14:00', 'Ранковий прийом / додатковий запис', CFG.TIME_SLOTS.morning, dayAppts, false, function (t, bId) { return getBureauSlotCapacity(bId || mobileBureauId, t); }) +
        renderMobileAccordionSection('acc-afternoon', '14:00 – 18:00', 'Основний прийом за попереднім записом', CFG.TIME_SLOTS.afternoon, dayAppts, true, function (t, bId) { return getBureauSlotCapacity(bId || mobileBureauId, t); }) +
      '</div>';

    return desktopTable + mobileCards;
  }

  function renderMobileAccordionSection(id, title, subtitle, slots, dayAppts, isPrimary, getSlotCapFn) {
    var defaultBureauId = state.filters.apptBureau === 'ALL' ? 'B4' : state.filters.apptBureau;
    var rowsHtml = slots.map(function (time) {
      var list = dayAppts.filter(function (a) { return a.visit_time === time; });
      if (!list.length) {
        var emptyCap = typeof getSlotCapFn === 'function' ? getSlotCapFn(time, defaultBureauId) : { active: true };
        return '<div class="p-gutter-sm flex items-center justify-between gap-gutter-sm">' +
          '<span class="font-mono text-mono-md tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(time) + '</span>' +
          (emptyCap.active
            ? '<button type="button" data-book-slot="1" data-bureau="' + esc(defaultBureauId) + '" data-date="' + esc(state.filters.apptDate) + '" data-time="' + esc(time) + '" class="px-gutter-sm py-1 rounded border border-dashed border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-sm">+ Записати</button>'
            : '<span title="' + esc(emptyCap.reason || '') + '" class="px-gutter-sm py-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">Неактивне</span>') +
        '</div>';
      }
      return list.map(function (a) {
        var durLbl = formatTimeRange(a.visit_time, a.duration_min);
        var phoneLbl = a.client_phone ? a.client_phone : 'Телефон відсутній';
        var itemCap = typeof getSlotCapFn === 'function' ? getSlotCapFn(time, a.bureau_id) : { active: true, canBookMore: true };
        return '<div class="p-gutter-sm flex flex-col gap-1">' +
          '<div class="flex items-center justify-between gap-2">' +
            '<span class="font-mono text-mono-md tabular-nums font-bold">' + esc(durLbl) + '</span>' +
            '<span class="px-gutter-sm py-0.5 rounded-full font-label text-label-sm ' + getApptStatusBadge(a.status) + '">' + esc(a.status) + '</span>' +
          '</div>' +
          '<p class="font-title text-title-md">' + esc(a.client_name) + (a.is_repeat ? ' (Повторне)' : '') + '</p>' +
          '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(phoneLbl) + ' · ' + esc(getBureauShortName(a.bureau_id)) + '</p>' +
          (a.internal_note ? '<p class="font-body text-body-sm text-light-primary dark:text-dark-primary">📝 ' + esc(a.internal_note) + '</p>' : '') +
          '<div class="flex flex-wrap items-center gap-2 pt-1">' +
            '<button type="button" data-open-ticket="' + esc(a.id) + '" class="px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm">Талон PDF / Word</button>' +
            '<button type="button" data-appt-client-db="' + esc(a.id) + '" class="px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-sm">Клієнт</button>' +
            '<button type="button" data-appt-bvpd="' + esc(a.id) + '" class="px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-sm">БВПД</button>' +
            '<button type="button" data-appt-nakaz10="' + esc(a.id) + '" class="px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-sm">Досьє</button>' +
            '<button type="button" data-edit-appt="' + esc(a.id) + '" class="px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-sm">Деталі</button>' +
            (itemCap.active && itemCap.canBookMore
              ? '<button type="button" data-book-slot="1" data-bureau="' + esc(a.bureau_id) + '" data-date="' + esc(state.filters.apptDate) + '" data-time="' + esc(time) + '" class="px-gutter-sm py-1 rounded border border-dashed border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-sm">+ Ще</button>'
              : '') +
          '</div>' +
        '</div>';
      }).join('');
    }).join('');

    return '<section class="bg-light-surface dark:bg-dark-surface border ' + (isPrimary ? 'border-light-primary dark:border-dark-primary' : 'border-light-outline dark:border-dark-outline') + ' rounded-md overflow-hidden">' +
      '<button type="button" data-toggle-acc="' + id + '" class="w-full px-gutter-md py-gutter-sm ' + (isPrimary ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint' : 'bg-light-surface-variant dark:bg-dark-surface-variant') + ' flex items-center justify-between text-left">' +
        '<div><p class="font-title text-title-md">' + esc(title) + '</p><p class="font-body text-body-sm opacity-85">' + esc(subtitle) + '</p></div>' +
        '<span class="material-symbols-outlined text-[20px]">expand_more</span>' +
      '</button>' +
      '<div id="' + id + '" class="divide-y divide-light-outline dark:divide-dark-outline">' + rowsHtml + '</div>' +
    '</section>';
  }

  function renderAppointmentsSingleBureauDay() {
    var bureauId = state.filters.apptBureau;
    var dayDate = state.filters.apptDate;
    var bureau = getBureauById(bureauId);
    var dayAppts = getFilteredAppointments().filter(function (a) { return a.visit_date === dayDate; }).map(function (a) {
      var sMin = timeToMinutes(a.visit_time);
      return { appt: a, startMin: sMin, endMin: sMin + (Number(a.duration_min) || 30) };
    });
    var activeAllDay = state.db.Appointments.filter(function (a) {
      return a.bureau_id === bureauId && a.visit_date === dayDate &&
        a.status !== 'Перенесено' && a.status !== "Клієнт не з'явився";
    }).map(function (a) {
      var sMin = timeToMinutes(a.visit_time);
      return { startMin: sMin, endMin: sMin + (Number(a.duration_min) || 30) };
    });
    var bureauStaff = state.db.Staff.filter(function (s) { return s.is_active !== false && s.bureau_id === bureauId; });
    var isSingleStaff = bureauStaff.length === 1;

    function renderSlotList(slots, isMain) {
      return slots.map(function (time) {
        var slotStart = timeToMinutes(time);
        var slotEnd = slotStart + 30;
        var endHour = minutesToTime(slotEnd);
        var actStatus = getBureauActivityStatus(bureau, dayDate, time, 30);
        var availCount = 0;
        for (var i = 0; i < bureauStaff.length; i++) {
          if (!isStaffBlockedForRange(bureauStaff[i].id, dayDate, slotStart, slotEnd, isSingleStaff).blocked) {
            availCount++;
          }
        }
        var slotActive = actStatus.active && !(bureauStaff.length > 0 && availCount === 0);
        var slotInactiveReason = !actStatus.active ? actStatus.reason : 'Усі фахівці підрозділу відсутні у цей час';
        var activeOverlapping = 0;
        for (var j = 0; j < activeAllDay.length; j++) {
          if (rangesOverlap(activeAllDay[j].startMin, activeAllDay[j].endMin, slotStart, slotEnd)) {
            activeOverlapping++;
          }
        }
        var effectiveMax = bureauStaff.length ? availCount : 1;
        var canBookMore = slotActive && activeOverlapping < effectiveMax;

        var list = [];
        var contList = [];
        for (var k = 0; k < dayAppts.length; k++) {
          var item = dayAppts[k];
          var a = item.appt;
          if (a.visit_time === time) {
            list.push(a);
          } else if (a.status !== 'Перенесено' && a.status !== "Клієнт не з'явився" && item.startMin < slotStart && item.endMin > slotStart) {
            contList.push(a);
          }
        }

        if (!list.length && !contList.length) {
          return '<div class="p-gutter-md grid grid-cols-1 lg:grid-cols-12 items-center gap-gutter-sm bg-light-surface-variant/40 dark:bg-dark-surface-variant/40">' +
            '<div class="lg:col-span-2 font-mono text-mono-md tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(time + ' – ' + endHour) + '</div>' +
            '<div class="lg:col-span-6 font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
              (slotActive ? (isMain ? 'Вільний слот основного прийому' : 'Вільний слот для додаткового запису') : ('<span class="text-light-critical dark:text-dark-critical">' + esc(slotInactiveReason) + '</span>')) +
            '</div>' +
            '<div class="lg:col-span-4 flex justify-end">' +
              (slotActive
                ? '<button type="button" data-book-slot="1" data-bureau="' + esc(bureauId) + '" data-date="' + esc(dayDate) + '" data-time="' + esc(time) + '" class="px-gutter-sm py-gutter-xs rounded border border-dashed border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-md">+ Записати</button>'
                : '<span title="' + esc(slotInactiveReason) + '" class="px-gutter-sm py-1 rounded bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-sm">Неактивне</span>') +
            '</div>' +
          '</div>';
        }

        var cards = list.map(function (a) {
          var sp = a.staff_id ? getStaffById(a.staff_id) : null;
          var spLabel = sp ? shortName(sp.full_name) : 'Черговий фахівець бюро';
          var rangeLbl = formatTimeRange(a.visit_time, a.duration_min);
          var phoneLbl = a.client_phone ? a.client_phone : 'Телефон відсутній';
          return '<div class="p-gutter-md grid grid-cols-1 lg:grid-cols-12 items-center gap-gutter-sm">' +
            '<div class="lg:col-span-2 font-mono text-mono-md tabular-nums font-bold">' + esc(rangeLbl) + '</div>' +
            '<div class="lg:col-span-5 flex flex-col gap-gutter-xs">' +
              '<div class="flex flex-wrap items-center gap-gutter-sm">' +
                '<span class="font-title text-title-md">' + esc(a.client_name) + '</span>' +
                (a.is_repeat ? '<span class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-label text-[11px]" title="Повторне звернення"><span class="material-symbols-outlined text-[13px]">repeat</span>Повторно</span>' : '') +
              '</div>' +
              '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(phoneLbl) + ' · ' + esc(spLabel) + ' · <span class="font-mono">' + esc(a.ticket_number) + '</span></p>' +
              (a.internal_note ? '<p class="font-body text-body-sm text-light-primary dark:text-dark-primary">📝 Службова нотатка: ' + esc(a.internal_note) + '</p>' : '') +
            '</div>' +
            '<div class="lg:col-span-5 flex flex-wrap items-center justify-end gap-gutter-xs">' +
              '<select data-appt-status="' + esc(a.id) + '" aria-label="Статус прийому" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-label text-label-sm py-1 px-2">' +
                CFG.APPOINTMENT_STATUSES.map(function (st) {
                  return '<option value="' + esc(st) + '"' + (a.status === st ? ' selected' : '') + '>' + esc(st) + '</option>';
                }).join('') +
              '</select>' +
              '<button type="button" data-appt-client-db="' + esc(a.id) + '" title="Відкрити або створити картку клієнта в Базі клієнтів" class="px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm">Клієнт</button>' +
              '<button type="button" data-appt-bvpd="' + esc(a.id) + '" title="Сформувати заяву / наказ БВПД для клієнта" class="px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm">БВПД</button>' +
              '<button type="button" data-appt-nakaz10="' + esc(a.id) + '" title="Створити справу в «Досьє»" class="px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm">Досьє</button>' +
              '<button type="button" data-open-ticket="' + esc(a.id) + '" class="px-gutter-sm py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">Талон PDF / Word</button>' +
              '<button type="button" data-edit-appt="' + esc(a.id) + '" class="px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md">Редагувати</button>' +
            '</div>' +
          '</div>';
        }).join('');

        var contCards = contList.map(function (a) {
          var sp = a.staff_id ? getStaffById(a.staff_id) : null;
          var endLbl = minutesToTime(timeToMinutes(a.visit_time) + (Number(a.duration_min) || 30));
          return '<div class="px-gutter-md py-gutter-xs bg-light-primary-tint/30 dark:bg-dark-primary-tint/30 flex flex-wrap items-center justify-between gap-2 text-body-sm">' +
            '<span class="font-mono text-mono-md tabular-nums text-light-primary dark:text-dark-primary">' + esc(time + ' – ' + endHour) + '</span>' +
            '<span class="font-body flex-1">↳ Продовження прийому: <strong>' + esc(a.client_name) + '</strong> (' + (sp ? esc(shortName(sp.full_name)) : 'Черговий') + ', до ' + esc(endLbl) + ')</span>' +
            '<button type="button" data-edit-appt="' + esc(a.id) + '" class="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline">Редагувати</button>' +
          '</div>';
        }).join('');

        var addMoreRow = canBookMore
          ? '<div class="px-gutter-md py-gutter-xs bg-light-surface-variant/25 dark:bg-dark-surface-variant/25 flex items-center justify-between gap-2">' +
              '<span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Слот ' + esc(time) + ': доступний паралельний запис до іншого юриста</span>' +
              '<button type="button" data-book-slot="1" data-bureau="' + esc(bureauId) + '" data-date="' + esc(dayDate) + '" data-time="' + esc(time) + '" class="px-gutter-sm py-1 rounded border border-dashed border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-sm">+ Записати ще клієнта</button>' +
            '</div>'
          : '';

        return cards + contCards + addMoreRow;
      }).join('');
    }

    return (
      '<section aria-label="Ранковий блок прийому" class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md overflow-hidden">' +
        '<div class="bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-md py-gutter-sm border-b border-light-outline dark:border-dark-outline flex items-center justify-between">' +
          '<h2 class="font-title text-title-md">09:00 – 14:00 • Ранковий прийом / додатковий запис юриста</h2>' +
          '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">10 слотів по 30 хв</span>' +
        '</div>' +
        '<div class="divide-y divide-light-outline dark:divide-dark-outline">' + renderSlotList(CFG.TIME_SLOTS.morning, false) + '</div>' +
      '</section>' +
      '<section aria-label="Основний прийом за попереднім записом" class="bg-light-surface dark:bg-dark-surface border border-light-primary dark:border-dark-primary rounded-md overflow-hidden">' +
        '<div class="bg-light-primary-tint dark:bg-dark-primary-tint px-gutter-md py-gutter-sm border-b border-light-primary dark:border-dark-primary flex items-center justify-between">' +
          '<h2 class="font-title text-title-md text-light-on-primary-tint dark:text-dark-on-primary-tint">14:00 – 18:00 • Основний прийом за попереднім записом</h2>' +
          '<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm">Пріоритетне вікно</span>' +
        '</div>' +
        '<div class="divide-y divide-light-outline dark:divide-dark-outline">' + renderSlotList(CFG.TIME_SLOTS.afternoon, true) + '</div>' +
      '</section>'
    );
  }

  function renderAppointmentsWeekView() {
    var monday = getWeekMondayIso(state.filters.apptDate);
    var appts = getFilteredAppointments();
    var apptsByDate = {};
    appts.forEach(function (a) {
      if (!apptsByDate[a.visit_date]) apptsByDate[a.visit_date] = [];
      apptsByDate[a.visit_date].push(a);
    });
    var colsHtml = '';

    for (var i = 0; i < 5; i++) {
      var dIso = shiftIsoDate(monday, i);
      var dayList = (apptsByDate[dIso] || []).slice()
        .sort(function (x, y) { return x.visit_time.localeCompare(y.visit_time); });
      var isSelected = dIso === state.filters.apptDate;

      colsHtml +=
        '<div class="bg-light-surface dark:bg-dark-surface border ' + (isSelected ? 'border-light-primary dark:border-dark-primary' : 'border-light-outline dark:border-dark-outline') + ' rounded-md p-gutter-sm flex flex-col gap-gutter-sm min-h-[260px]">' +
          '<button type="button" data-jump-day="' + esc(dIso) + '" class="flex items-center justify-between pb-gutter-xs border-b border-light-outline dark:border-dark-outline text-left">' +
            '<div><p class="font-title text-title-md">' + UA_WEEKDAYS_SHORT[i] + '</p><p class="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">' + formatUaDayMonth(dIso) + '</p></div>' +
            '<span class="px-gutter-sm py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm tabular-nums">' + dayList.length + '</span>' +
          '</button>' +
          '<div class="flex flex-col gap-1.5 flex-1">' +
            (dayList.length
              ? dayList.map(function (a) {
                  return '<button type="button" data-open-ticket="' + esc(a.id) + '" class="text-left p-1.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant hover:border-light-primary dark:hover:border-dark-primary">' +
                    '<div class="flex items-center justify-between gap-1"><span class="font-mono text-[11px] font-bold">' + esc(a.visit_time) + '</span><span class="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(getBureauShortName(a.bureau_id)) + '</span></div>' +
                    '<p class="font-title text-label-md truncate">' + esc(a.client_name) + '</p>' +
                  '</button>';
                }).join('')
              : '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Немає записів</p>') +
          '</div>' +
          '<button type="button" data-jump-day="' + esc(dIso) + '" class="w-full py-1 rounded border border-dashed border-light-outline dark:border-dark-outline font-label text-label-sm text-light-primary dark:text-dark-primary">Відкрити день →</button>' +
        '</div>';
    }

    return '<section aria-label="Тижневий огляд" class="grid grid-cols-1 md:grid-cols-5 gap-gutter-md">' + colsHtml + '</section>';
  }

  function renderAppointmentsMonthView() {
    var parts = state.filters.apptDate.split('-').map(Number);
    var year = parts[0];
    var monthIdx = parts[1] - 1;
    var firstDay = new Date(year, monthIdx, 1);
    var daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    var startOffset = (firstDay.getDay() + 6) % 7; // Пн = 0
    var countByDate = {};
    getFilteredAppointments().forEach(function (a) {
      countByDate[a.visit_date] = (countByDate[a.visit_date] || 0) + 1;
    });

    var cellsHtml = '';
    for (var pad = 0; pad < startOffset; pad++) {
      cellsHtml += '<div class="min-h-[84px] rounded border border-transparent bg-light-surface-variant/30 dark:bg-dark-surface-variant/20"></div>';
    }

    for (var day = 1; day <= daysInMonth; day++) {
      var dIso = year + '-' + String(monthIdx + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      var count = countByDate[dIso] || 0;
      var isToday = dIso === todayIso();
      var badgeClass = count >= 8
        ? 'bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container'
        : (count > 0
          ? 'bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container'
          : 'bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant');

      cellsHtml +=
        '<button type="button" data-jump-day="' + esc(dIso) + '" class="min-h-[84px] p-gutter-sm rounded border ' + (isToday ? 'border-light-primary dark:border-dark-primary' : 'border-light-outline dark:border-dark-outline') + ' bg-light-surface dark:bg-dark-surface hover:border-light-primary dark:hover:border-dark-primary flex flex-col justify-between text-left">' +
          '<span class="font-mono text-mono-md tabular-nums font-bold">' + day + '</span>' +
          '<span class="self-start px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums ' + badgeClass + '">' + (count ? (count + ' зап.') : 'Вільно') + '</span>' +
        '</button>';
    }

    return (
      '<section aria-label="Календар завантаженості на місяць" class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
        '<h2 class="font-headline text-title-lg">' + UA_MONTHS_NOM[monthIdx] + ' ' + year + ' · Натисніть на день для детального перегляду</h2>' +
        '<div class="grid grid-cols-7 gap-gutter-xs text-center font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
          UA_WEEKDAYS_SHORT.map(function (w) { return '<div class="py-1">' + w + '</div>'; }).join('') +
        '</div>' +
        '<div class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-gutter-xs">' + cellsHtml + '</div>' +
      '</section>'
    );
  }

  function renderAppointmentsQuarterView() {
    var parts = state.filters.apptDate.split('-').map(Number);
    var baseYear = parts[0];
    var baseMonthIdx = parts[1] - 1;
    var countByDate = {};
    getFilteredAppointments().forEach(function (a) {
      countByDate[a.visit_date] = (countByDate[a.visit_date] || 0) + 1;
    });
    var today = todayIso();
    var totalQuarterCount = 0;

    var startDateObj = new Date(baseYear, baseMonthIdx, 1);
    var endDateObj = new Date(baseYear, baseMonthIdx + 2, 1);
    var rangeLabel = UA_MONTHS_NOM[startDateObj.getMonth()] + ' ' + startDateObj.getFullYear() +
      ' – ' + UA_MONTHS_NOM[endDateObj.getMonth()] + ' ' + endDateObj.getFullYear();

    var cardsHtml = [0, 1, 2].map(function (offset) {
      var mDate = new Date(baseYear, baseMonthIdx + offset, 1);
      var y = mDate.getFullYear();
      var mIdx = mDate.getMonth();
      var mPrefix = y + '-' + String(mIdx + 1).padStart(2, '0');
      var daysInMonth = new Date(y, mIdx + 1, 0).getDate();
      var startOffset = (mDate.getDay() + 6) % 7;
      var monthCount = 0;

      var cellsHtml = '';
      for (var pad = 0; pad < startOffset; pad++) {
        cellsHtml += '<div class="min-h-[48px] rounded bg-light-surface-variant/30 dark:bg-dark-surface-variant/20"></div>';
      }

      for (var day = 1; day <= daysInMonth; day++) {
        var dIso = mPrefix + '-' + String(day).padStart(2, '0');
        var count = countByDate[dIso] || 0;
        monthCount += count;
        var isToday = dIso === today;
        var badgeClass = count >= 8
          ? 'bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container'
          : (count >= 5
            ? 'bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container'
            : (count > 0
              ? 'bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'));

        cellsHtml +=
          '<button type="button" data-jump-day="' + esc(dIso) + '" title="' + esc(formatUaShortDate(dIso) + ': ' + count + ' зап.') + '" class="min-h-[48px] p-1 rounded border ' +
            (isToday ? 'border-light-primary dark:border-dark-primary' : 'border-light-outline dark:border-dark-outline') +
            ' bg-light-surface dark:bg-dark-surface hover:border-light-primary dark:hover:border-dark-primary flex flex-col items-center justify-between transition-colors duration-state-change">' +
            '<span class="font-mono text-[11px] tabular-nums font-bold self-start">' + day + '</span>' +
            '<span class="px-1 rounded-full font-label text-[10px] tabular-nums ' + badgeClass + '">' + (count || '·') + '</span>' +
          '</button>';
      }

      totalQuarterCount += monthCount;

      return (
        '<article class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm">' +
          '<div class="flex items-center justify-between gap-2 pb-gutter-xs border-b border-light-outline dark:border-dark-outline">' +
            '<h3 class="font-headline text-title-md">' + UA_MONTHS_NOM[mIdx] + ' ' + y + '</h3>' +
            '<span class="px-gutter-sm py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm tabular-nums">' + monthCount + ' зап.</span>' +
          '</div>' +
          '<div class="grid grid-cols-7 gap-1 text-center font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
            UA_WEEKDAYS_SHORT.map(function (w) { return '<div>' + w + '</div>'; }).join('') +
          '</div>' +
          '<div class="grid grid-cols-7 gap-1">' + cellsHtml + '</div>' +
        '</article>'
      );
    }).join('');

    return (
      '<section aria-label="Квартальний календар завантаженості на 3 місяці" class="flex flex-col gap-gutter-md">' +
        '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-2">' +
          '<h2 class="font-headline text-title-lg">' + esc(rangeLabel) + ' · Огляд на 3 місяці</h2>' +
          '<span class="font-label text-label-md text-light-primary dark:text-dark-primary tabular-nums">Усього записів за період: ' + totalQuarterCount + '</span>' +
        '</div>' +
        '<div class="grid grid-cols-1 xl:grid-cols-3 gap-gutter-md items-start">' + cardsHtml + '</div>' +
      '</section>'
    );
  }

  function bindAppointmentsBodyEvents(scopeEl) {
    if (!scopeEl) return;

    scopeEl.querySelectorAll('[data-book-slot]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openAppointmentModal({
          bureau_id: btn.getAttribute('data-bureau'),
          visit_date: btn.getAttribute('data-date'),
          visit_time: btn.getAttribute('data-time')
        });
      });
    });

    scopeEl.querySelectorAll('[data-edit-appt]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-edit-appt');
        var appt = state.db.Appointments.find(function (a) { return a.id === id; });
        if (appt) openAppointmentModal(appt);
      });
    });

    scopeEl.querySelectorAll('[data-open-ticket]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openTicketFromAppointmentId(btn.getAttribute('data-open-ticket'));
      });
    });

    scopeEl.querySelectorAll('[data-appt-client-db]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-appt-client-db');
        var appt = (state.db.Appointments || []).find(function (a) { return a.id === id; });
        if (appt) openClientForAppointment(appt);
      });
    });

    scopeEl.querySelectorAll('[data-appt-bvpd]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openModuleWithAppointment('bvpd', btn.getAttribute('data-appt-bvpd'));
      });
    });

    scopeEl.querySelectorAll('[data-appt-nakaz10]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openModuleWithAppointment('nakaz10', btn.getAttribute('data-appt-nakaz10'));
      });
    });

    scopeEl.querySelectorAll('[data-appt-status]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var id = sel.getAttribute('data-appt-status');
        var appt = state.db.Appointments.find(function (a) { return a.id === id; });
        if (!appt) return;
        appt.status = sel.value;
        saveDbToCache();
        syncMutationToCloud('update', 'Appointments', { record: appt });
        showToast('Статус запису оновлено: ' + appt.status, 'safe');
      });
    });

    scopeEl.querySelectorAll('[data-jump-day]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filters.apptDate = btn.getAttribute('data-jump-day');
        state.filters.apptScale = 'day';
        renderCurrentView();
      });
    });

    scopeEl.querySelectorAll('[data-toggle-acc]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = document.getElementById(btn.getAttribute('data-toggle-acc'));
        if (target) target.classList.toggle('hidden');
      });
    });
  }

  function bindAppointmentsEvents(container) {
    container.querySelectorAll('[data-appt-bureau]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filters.apptBureau = btn.getAttribute('data-appt-bureau');
        state.filters.apptStaff = 'ALL';
        populateMobileBureauSelect();
        renderCurrentView();
      });
    });

    container.querySelectorAll('[data-appt-scale]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filters.apptScale = btn.getAttribute('data-appt-scale');
        renderCurrentView();
      });
    });

    var dp = document.getElementById('appt-date-picker');
    if (dp) {
      dp.addEventListener('change', function () {
        if (dp.value) {
          state.filters.apptDate = dp.value;
          renderCurrentView();
        }
      });
    }

    document.getElementById('appt-today-btn').addEventListener('click', function () {
      state.filters.apptDate = todayIso();
      renderCurrentView();
    });

    document.getElementById('appt-prev-period').addEventListener('click', function () {
      if (state.filters.apptScale === 'quarter') {
        state.filters.apptDate = shiftIsoMonths(state.filters.apptDate, -3);
      } else if (state.filters.apptScale === 'month') {
        state.filters.apptDate = shiftIsoMonths(state.filters.apptDate, -1);
      } else {
        state.filters.apptDate = shiftIsoDate(state.filters.apptDate, state.filters.apptScale === 'week' ? -7 : -1);
      }
      renderCurrentView();
    });

    document.getElementById('appt-next-period').addEventListener('click', function () {
      if (state.filters.apptScale === 'quarter') {
        state.filters.apptDate = shiftIsoMonths(state.filters.apptDate, 3);
      } else if (state.filters.apptScale === 'month') {
        state.filters.apptDate = shiftIsoMonths(state.filters.apptDate, 1);
      } else {
        state.filters.apptDate = shiftIsoDate(state.filters.apptDate, state.filters.apptScale === 'week' ? 7 : 1);
      }
      renderCurrentView();
    });

    document.getElementById('appt-staff-filter').addEventListener('change', function (e) {
      state.filters.apptStaff = e.target.value;
      var bw = document.getElementById('appt-body-wrap');
      if (bw) {
        bw.innerHTML = renderAppointmentsBodyHtml();
        bindAppointmentsBodyEvents(bw);
      }
    });

    var searchEl = document.getElementById('appt-search-input');
    searchEl.addEventListener('input', debounce(function () {
      state.filters.apptSearch = searchEl.value;
      var bw = document.getElementById('appt-body-wrap');
      if (bw) {
        bw.innerHTML = renderAppointmentsBodyHtml();
        bindAppointmentsBodyEvents(bw);
      }
    }, 180));

    document.getElementById('appt-new-btn').addEventListener('click', function () {
      openAppointmentModal({
        bureau_id: state.filters.apptBureau === 'ALL' ? (state.currentUser.bureau_id !== 'DEPT' ? state.currentUser.bureau_id : 'B4') : state.filters.apptBureau,
        visit_date: state.filters.apptDate,
        visit_time: '14:00'
      });
    });

    bindAppointmentsBodyEvents(document.getElementById('appt-body-wrap'));
  }

  function validateAppointmentSlot(apptId, bureauId, staffId, visitDate, visitTime, durationMin) {
    var dur = Number(durationMin) || 30;
    var startMin = timeToMinutes(visitTime);
    var endMin = startMin + dur;
    if (endMin > 18 * 60) {
      return {
        ok: false,
        message: 'Тривалість прийому (' + dur + ' хв) виходить за межі робочого часу (після 18:00). Оберіть раніший час або меншу тривалість.'
      };
    }

    var bureau = getBureauById(bureauId);
    var bAct = getBureauActivityStatus(bureau, visitDate, visitTime, dur);
    if (!bAct.active) {
      return {
        ok: false,
        message: 'Запис у підрозділ заблоковано: ' + bAct.reason
      };
    }

    var activeDayAppts = state.db.Appointments.filter(function (a) {
      return a.id !== apptId &&
        a.visit_date === visitDate &&
        a.status !== 'Перенесено' &&
        a.status !== "Клієнт не з'явився";
    });

    if (staffId) {
      var staffBlock = isStaffBlockedForRange(staffId, visitDate, startMin, endMin, true);
      if (staffBlock.blocked) {
        var st = getStaffById(staffId);
        return {
          ok: false,
          message: 'Запис до фахівця заблоковано: ' + (st ? shortName(st.full_name) : 'фахівець') + ' ' + formatUaShortDate(visitDate) + ' перебуває у статусі «' + staffBlock.label + '».'
        };
      }

      var clash = activeDayAppts.find(function (a) {
        if (a.staff_id !== staffId) return false;
        var aStart = timeToMinutes(a.visit_time);
        var aEnd = aStart + (Number(a.duration_min) || 30);
        return rangesOverlap(aStart, aEnd, startMin, endMin);
      });
      if (clash) {
        var clashRange = formatTimeRange(clash.visit_time, clash.duration_min);
        return {
          ok: false,
          message: 'Подвійне бронювання заборонено: з ' + clashRange + ' (' + formatUaShortDate(visitDate) + ') у цього фахівця вже записано клієнта (' + clash.client_name + '). Виберіть іншого юриста або інший час.'
        };
      }

      return { ok: true, message: '' };
    }

    // Черговий фахівець бюро: дозволяємо паралельні записи відповідно до кількості вільних фахівців
    var bureauStaff = state.db.Staff.filter(function (s) {
      return s.is_active !== false && s.bureau_id === bureauId;
    });
    if (bureauStaff.length > 0) {
      var freeStaffCount = bureauStaff.filter(function (s) {
        return !isStaffBlockedForRange(s.id, visitDate, startMin, endMin, bureauStaff.length === 1).blocked;
      }).length;
      var overlappingCount = activeDayAppts.filter(function (a) {
        if (a.bureau_id !== bureauId) return false;
        var aStart = timeToMinutes(a.visit_time);
        var aEnd = aStart + (Number(a.duration_min) || 30);
        return rangesOverlap(aStart, aEnd, startMin, endMin);
      }).length;

      if (freeStaffCount === 0 || overlappingCount >= freeStaffCount) {
        return {
          ok: false,
          message: 'Усі доступні фахівці підрозділу зайняті у проміжок ' + formatTimeRange(visitTime, dur) + ' (' + formatUaShortDate(visitDate) + ').'
        };
      }
    }

    return { ok: true, message: '' };
  }

  function openAppointmentModal(preset) {
    var isEdit = Boolean(preset && preset.id);
    var rec = Object.assign({
      id: '',
      bureau_id: 'B4',
      staff_id: '',
      visit_date: todayIso(),
      visit_time: '14:00',
      duration_min: 30,
      client_name: '',
      client_phone: '',
      is_repeat: false,
      status: 'Записаний'
    }, preset || {});
    var noPhoneInitial = isEdit ? (!String(rec.client_phone || '').trim()) : false;
    var phoneInitialValue = noPhoneInitial ? '' : formatUaPhone(rec.client_phone);

    function buildStaffOptions(bureauId, selectedStaffId) {
      var list = state.db.Staff.filter(function (s) {
        return s.is_active !== false && s.bureau_id === bureauId;
      });
      var html = '<option value="">— Не зазначати (черговий фахівець бюро) —</option>';
      list.forEach(function (s) {
        html += '<option value="' + esc(s.id) + '"' + (selectedStaffId === s.id ? ' selected' : '') + '>' + esc(s.full_name) + ' (' + esc(s.short_position || s.position) + ')</option>';
      });
      return html;
    }

    var clientsListForPicker = (state.db && state.db.Clients) || [];
    var pickerTotalClients = isServerClientsMode()
      ? (Number(state.clientsMeta && state.clientsMeta.totalClients) || 0)
      : clientsListForPicker.length;
    var pickerBlockHtml = (!isEdit && pickerTotalClients > 0)
      ? '<div class="p-gutter-sm rounded border border-light-primary/30 dark:border-dark-primary/30 bg-light-primary-tint/35 dark:bg-dark-primary-tint/35 flex flex-col gap-1.5 relative">' +
          '<label class="font-label text-label-sm text-light-on-primary-tint dark:text-dark-on-primary-tint flex items-center gap-1" for="m-appt-client-picker">' +
            '<span class="material-symbols-outlined text-[16px]">contacts</span>' +
            '<span>Підтягнути з «Бази клієнтів» (' + pickerTotalClients + ')</span>' +
          '</label>' +
          '<input id="m-appt-client-picker" type="search" autocomplete="off" placeholder="Почніть вводити ПІБ або телефон для автозаповнення..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-body text-body-sm">' +
          '<div id="m-appt-client-picker-list" class="hidden max-h-40 overflow-y-auto rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface-elevated divide-y divide-light-outline dark:divide-dark-outline"></div>' +
        '</div>'
      : '';

    var saveToClientsHtml = !isEdit
      ? '<label class="flex items-center gap-gutter-sm cursor-pointer font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
          '<input id="m-appt-save-to-clients" type="checkbox"' + (rec.fromClientId ? '' : ' checked') + ' class="rounded border-light-outline text-light-primary">' +
          '<span>Також зберегти нового клієнта у «Базу клієнтів»</span>' +
        '</label>'
      : '';

    var matchedApptClient = (isEdit && !isServerClientsMode()) ? findClientByAppointment(rec.client_name, rec.client_phone) : null;

    var html =
      '<form id="appt-modal-form" class="flex flex-col gap-gutter-md">' +
        '<div id="appt-validation-alert" class="hidden p-gutter-sm rounded bg-light-critical-container dark:bg-dark-critical-container border border-light-critical dark:border-dark-critical text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-md"></div>' +
        pickerBlockHtml +

        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-appt-bureau">Бюро правничої допомоги *</label>' +
            '<select id="m-appt-bureau" required class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              state.db.Bureaus.map(function (b) {
                return '<option value="' + esc(b.id) + '"' + (rec.bureau_id === b.id ? ' selected' : '') + '>' + esc(b.name) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-appt-staff">Фахівець (необов\'язково)</label>' +
            '<select id="m-appt-staff" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              buildStaffOptions(rec.bureau_id, rec.staff_id) +
            '</select>' +
          '</div>' +
        '</div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-appt-date">Дата прийому *</label>' +
            '<input id="m-appt-date" type="date" required value="' + esc(rec.visit_date) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-appt-time">Час початку *</label>' +
            '<select id="m-appt-time" required class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
              '<optgroup label="14:00 – 18:00 Основний прийом за записом">' +
                CFG.TIME_SLOTS.afternoon.map(function (t) {
                  return '<option value="' + t + '"' + (rec.visit_time === t ? ' selected' : '') + '>' + t + '</option>';
                }).join('') +
              '</optgroup>' +
              '<optgroup label="09:00 – 14:00 Ранковий / додатковий запис">' +
                CFG.TIME_SLOTS.morning.map(function (t) {
                  return '<option value="' + t + '"' + (rec.visit_time === t ? ' selected' : '') + '>' + t + '</option>';
                }).join('') +
              '</optgroup>' +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-appt-duration">Тривалість прийому *</label>' +
            '<select id="m-appt-duration" required class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              CFG.APPOINTMENT_DURATIONS.map(function (dOpt) {
                return '<option value="' + dOpt.value + '"' + (Number(rec.duration_min || 30) === dOpt.value ? ' selected' : '') + '>' + esc(dOpt.label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
        '</div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-appt-client">ПІБ клієнта *</label>' +
            '<input id="m-appt-client" type="text" required value="' + esc(rec.client_name) + '" placeholder="Петренко Іван Васильович" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="m-appt-phone">Телефон клієнта</label>' +
            '<input id="m-appt-phone" type="tel" value="' + esc(phoneInitialValue) + '" placeholder="+38 (067) 000-00-00"' + (noPhoneInitial ? ' disabled' : ' required') + ' class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md disabled:opacity-50">' +
            '<label class="inline-flex items-center gap-1.5 cursor-pointer font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">' +
              '<input id="m-appt-no-phone" type="checkbox"' + (noPhoneInitial ? ' checked' : '') + ' class="rounded border-light-outline text-light-primary">' +
              '<span>Номер телефону відсутній</span>' +
            '</label>' +
          '</div>' +
        '</div>' +

        (isEdit
          ? '<div class="flex flex-col gap-gutter-xs">' +
              '<label class="font-label text-label-md" for="m-appt-status">Статус прийому</label>' +
              '<select id="m-appt-status" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
                CFG.APPOINTMENT_STATUSES.map(function (st) {
                  return '<option value="' + esc(st) + '"' + (rec.status === st ? ' selected' : '') + '>' + esc(st) + '</option>';
                }).join('') +
              '</select>' +
            '</div>'
          : '') +

        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="m-appt-internal-note">Службова нотатка (лише для колег, не друкується в талоні)</label>' +
          '<input id="m-appt-internal-note" type="text" value="' + esc(rec.internal_note || '') + '" placeholder="Напр., уточнення питання / додаткові документи" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
        '</div>' +

        '<label class="p-gutter-sm rounded border border-light-warning dark:border-dark-warning bg-light-warning-container dark:bg-dark-warning-container flex items-start gap-gutter-sm cursor-pointer">' +
          '<input id="m-appt-repeat" type="checkbox"' + (rec.is_repeat ? ' checked' : '') + ' class="mt-0.5 rounded border-light-warning text-light-warning">' +
          '<span class="font-label text-label-md text-light-on-warning-container dark:text-dark-on-warning-container">Повторне звернення (у талон буде додано жовте попередження про повний пакет документів)</span>' +
        '</label>' +

        '<label class="flex items-center gap-gutter-sm cursor-pointer font-body text-body-md">' +
          '<input id="m-appt-open-ticket" type="checkbox" class="rounded border-light-outline text-light-primary">' +
          '<span>Одразу відкрити генератор талона (PDF / Word / QR) після збереження</span>' +
        '</label>' +
        saveToClientsHtml +

        (isEdit
          ? '<div class="p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant flex flex-col gap-gutter-xs">' +
              '<p class="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">Швидке оформлення документів та База клієнтів</p>' +
              '<div class="flex flex-wrap items-center gap-gutter-sm">' +
                '<button type="button" id="m-appt-to-bvpd" class="inline-flex items-center gap-1.5 px-gutter-sm py-1.5 rounded border border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint">' +
                  '<span class="material-symbols-outlined text-[16px]">description</span>' +
                  '<span>Заява / Наказ БВПД</span>' +
                '</button>' +
                '<button type="button" id="m-appt-to-nakaz10" class="inline-flex items-center gap-1.5 px-gutter-sm py-1.5 rounded border border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint">' +
                  '<span class="material-symbols-outlined text-[16px]">folder_shared</span>' +
                  '<span>Справа (Досьє)</span>' +
                '</button>' +
                '<button type="button" id="m-appt-client-db-btn" class="inline-flex items-center gap-1.5 px-gutter-sm py-1.5 rounded border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary font-label text-label-md">' +
                  '<span class="material-symbols-outlined text-[16px]">contacts</span>' +
                  '<span id="m-appt-client-db-btn-label">' + (matchedApptClient ? 'Відкрити в Базі клієнтів' : (isServerClientsMode() ? 'Перевірити в Базі клієнтів' : 'Додати в Базу клієнтів')) + '</span>' +
                '</button>' +
              '</div>' +
            '</div>'
          : '') +

        '<div class="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          (isEdit && canEditAppointment(rec)
            ? '<button type="button" id="m-appt-delete" class="px-gutter-md py-gutter-xs rounded border border-light-critical dark:border-dark-critical text-light-critical dark:text-dark-critical font-label text-label-md">Видалити</button>'
            : '<span></span>') +
          '<div class="flex items-center gap-gutter-sm">' +
            '<button type="button" id="m-appt-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
            '<button type="submit" id="m-appt-submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">' + (isEdit ? 'Зберегти зміни' : 'Зберегти запис') + '</button>' +
          '</div>' +
        '</div>' +
      '</form>';

    openModal(isEdit ? ('Редагування запису ' + rec.ticket_number) : 'Новий попередній запис клієнта', html);

    var bSel = document.getElementById('m-appt-bureau');
    var sSel = document.getElementById('m-appt-staff');
    var dIn = document.getElementById('m-appt-date');
    var tSel = document.getElementById('m-appt-time');
    var durSel = document.getElementById('m-appt-duration');
    var phoneIn = document.getElementById('m-appt-phone');
    var noPhoneCb = document.getElementById('m-appt-no-phone');
    var alertEl = document.getElementById('appt-validation-alert');
    var submitBtn = document.getElementById('m-appt-submit');
    attachUaPhoneMask(phoneIn);

    function runLiveValidation() {
      var res = validateAppointmentSlot(rec.id, bSel.value, sSel.value, dIn.value, tSel.value, durSel.value);
      if (!res.ok) {
        alertEl.textContent = res.message;
        alertEl.classList.remove('hidden');
        submitBtn.disabled = true;
        submitBtn.classList.add('opacity-50', 'cursor-not-allowed');
      } else {
        alertEl.classList.add('hidden');
        submitBtn.disabled = false;
        submitBtn.classList.remove('opacity-50', 'cursor-not-allowed');
      }
      return res;
    }

    noPhoneCb.addEventListener('change', function () {
      if (noPhoneCb.checked) {
        phoneIn.value = '';
        phoneIn.disabled = true;
        phoneIn.required = false;
      } else {
        phoneIn.disabled = false;
        phoneIn.required = true;
        phoneIn.focus();
      }
    });

    bSel.addEventListener('change', function () {
      sSel.innerHTML = buildStaffOptions(bSel.value, '');
      runLiveValidation();
    });
    sSel.addEventListener('change', runLiveValidation);
    dIn.addEventListener('change', runLiveValidation);
    tSel.addEventListener('change', runLiveValidation);
    durSel.addEventListener('change', runLiveValidation);
    runLiveValidation();

    document.getElementById('m-appt-cancel').addEventListener('click', closeModal);

    var toBvpdBtn = document.getElementById('m-appt-to-bvpd');
    if (toBvpdBtn) {
      toBvpdBtn.addEventListener('click', function () {
        closeModal();
        openModuleWithAppointment('bvpd', rec.id);
      });
    }
    var toNakazBtn = document.getElementById('m-appt-to-nakaz10');
    if (toNakazBtn) {
      toNakazBtn.addEventListener('click', function () {
        closeModal();
        openModuleWithAppointment('nakaz10', rec.id);
      });
    }

    var clientDbBtn = document.getElementById('m-appt-client-db-btn');
    var clientDbLbl = document.getElementById('m-appt-client-db-btn-label');
    if (clientDbBtn) {
      var _apptMatchChecked = !isServerClientsMode();
      if (isEdit && isServerClientsMode()) {
        fetchClientDuplicatesFromServer({ full_name: rec.client_name, phone: rec.client_phone }, '', false)
          .then(function (matches) {
            _apptMatchChecked = true;
            matchedApptClient = matches && matches.length ? matches[0].client : null;
            if (clientDbLbl && document.getElementById('m-appt-client-db-btn')) {
              clientDbLbl.textContent = matchedApptClient ? 'Відкрити в Базі клієнтів' : 'Додати в Базу клієнтів';
            }
          })
          .catch(function () { _apptMatchChecked = true; });
      }
      clientDbBtn.addEventListener('click', function () {
        function handleDbAction(found) {
          closeModal();
          if (found && found.id) {
            state.filters.selectedCaseId = '';
            state.filters.selectedClientId = found.id;
            setActiveView('clients');
          } else {
            openClientModal({
              full_name: rec.client_name || '',
              phone: formatUaPhone(rec.client_phone),
              bureau_id: rec.bureau_id || '',
              staff_id: rec.staff_id || (state.currentUser ? state.currentUser.id : '')
            }, function (createdClient) {
              state.filters.selectedCaseId = '';
              state.filters.selectedClientId = createdClient.id;
              setActiveView('clients');
            });
          }
        }
        if (isServerClientsMode() && !_apptMatchChecked) {
          fetchClientDuplicatesFromServer({ full_name: rec.client_name, phone: rec.client_phone }, '', false)
            .then(function (matches) { handleDbAction(matches && matches.length ? matches[0].client : null); })
            .catch(function () { handleDbAction(null); });
        } else {
          handleDbAction(matchedApptClient);
        }
      });
    }

    var pickerIn = document.getElementById('m-appt-client-picker');
    var pickerList = document.getElementById('m-appt-client-picker-list');
    if (pickerIn && pickerList) {
      var pickerMap = {};
      clientsListForPicker.forEach(function (c) { if (c && c.id) pickerMap[c.id] = c; });
      var _pickerSeq = 0;

      function paintPickerMatches(matches) {
        matches.forEach(function (c) { if (c && c.id) pickerMap[c.id] = c; });
        if (!matches.length) {
          pickerList.innerHTML = '<div class="px-gutter-sm py-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Збігів не знайдено</div>';
        } else {
          pickerList.innerHTML = matches.map(function (c) {
            return '<button type="button" data-pick-client="' + esc(c.id) + '" class="w-full text-left px-gutter-sm py-2 hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint flex items-center justify-between gap-2 text-body-sm">' +
              '<span class="font-medium truncate">' + esc(c.full_name) + '</span>' +
              '<span class="font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">' + esc(c.phone || 'без тел.') + '</span>' +
            '</button>';
          }).join('');
        }
        pickerList.classList.remove('hidden');
      }

      function renderClientPickerMatches(term) {
        if (isServerClientsMode()) {
          _pickerSeq++;
          var seq = _pickerSeq;
          fetchQuickClientsSearch(term, { limit: 8, includeCases: false })
            .then(function (res) {
              if (seq !== _pickerSeq || !document.getElementById('m-appt-client-picker-list')) return;
              paintPickerMatches(res.clients || []);
            })
            .catch(function () {});
          return;
        }
        var q = String(term || '').trim().toLowerCase();
        var matches = clientsListForPicker.filter(function (c) {
          if (!q) return true;
          return (String(c.full_name || '') + ' ' + String(c.phone || '') + ' ' + normalizePhoneDigits(c.phone) + ' ' + String(c.rnokpp || '')).toLowerCase().indexOf(q) !== -1;
        }).slice(0, 8);
        paintPickerMatches(matches);
      }

      var pickerDeb = isServerClientsMode() ? debounce(renderClientPickerMatches, 200) : renderClientPickerMatches;
      pickerIn.addEventListener('focus', function () { renderClientPickerMatches(pickerIn.value); });
      pickerIn.addEventListener('input', function () { pickerDeb(pickerIn.value); });
      pickerList.addEventListener('click', function (ev) {
        var pickBtn = ev.target.closest('[data-pick-client]');
        if (!pickBtn) return;
        var cid = pickBtn.getAttribute('data-pick-client');
        var chosen = pickerMap[cid];
        if (!chosen) return;
        document.getElementById('m-appt-client').value = chosen.full_name || '';
        if (chosen.phone) {
          noPhoneCb.checked = false;
          phoneIn.disabled = false;
          phoneIn.required = true;
          phoneIn.value = formatUaPhone(chosen.phone);
        }
        if (chosen.bureau_id && bSel.querySelector('option[value="' + chosen.bureau_id + '"]')) {
          bSel.value = chosen.bureau_id;
          sSel.innerHTML = buildStaffOptions(bSel.value, chosen.staff_id || '');
          runLiveValidation();
        }
        var saveCb = document.getElementById('m-appt-save-to-clients');
        if (saveCb) saveCb.checked = false;
        pickerIn.value = chosen.full_name;
        pickerList.classList.add('hidden');
      });
    }

    var delBtn = document.getElementById('m-appt-delete');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        state.db.Appointments = state.db.Appointments.filter(function (a) { return a.id !== rec.id; });
        saveDbToCache();
        syncMutationToCloud('delete', 'Appointments', { id: rec.id });
        closeModal();
        renderCurrentView();
        showToast('Запис видалено', 'safe');
      });
    }

    guardFormSubmit(document.getElementById('appt-modal-form'), function (e) {
      e.preventDefault();
      var check = runLiveValidation();
      if (!check.ok) return;

      var phoneVal = '';
      if (!noPhoneCb.checked) {
        phoneVal = formatUaPhone(phoneIn.value);
        phoneIn.value = phoneVal;
        var digitsOnly = phoneVal.replace(/\D/g, '');
        if (!phoneVal || digitsOnly.length < 9) {
          alertEl.textContent = 'Введіть коректний номер телефону у форматі +38 (0XX) XXX-XX-XX або поставте позначку «Номер телефону відсутній».';
          alertEl.classList.remove('hidden');
          phoneIn.focus();
          return;
        }
      }

      var internalNoteEl = document.getElementById('m-appt-internal-note');
      var saved = {
        id: isEdit ? rec.id : genId('APT'),
        ticket_number: TG.buildTicketNumber(dIn.value, tSel.value),
        bureau_id: bSel.value,
        staff_id: sSel.value || '',
        visit_date: dIn.value,
        visit_time: tSel.value,
        duration_min: Number(durSel.value) || 30,
        client_name: document.getElementById('m-appt-client').value.trim(),
        client_phone: phoneVal,
        internal_note: internalNoteEl ? internalNoteEl.value.trim() : (isEdit ? (rec.internal_note || '') : ''),
        is_repeat: document.getElementById('m-appt-repeat').checked,
        status: isEdit ? document.getElementById('m-appt-status').value : 'Записаний',
        created_by: isEdit ? rec.created_by : state.currentUser.id
      };

      if (isEdit) {
        var idx = state.db.Appointments.findIndex(function (a) { return a.id === rec.id; });
        if (idx !== -1) state.db.Appointments[idx] = saved;
        syncMutationToCloud('update', 'Appointments', { record: saved });
      } else {
        state.db.Appointments.push(saved);
        syncMutationToCloud('create', 'Appointments', { record: saved });

        var saveClientCb = document.getElementById('m-appt-save-to-clients');
        if (saveClientCb && saveClientCb.checked) {
          var createApptClientRecord = function () {
            var nowClIso = new Date().toISOString().slice(0, 19);
            var newClientRec = {
              id: genId('CLN'),
              full_name: saved.client_name,
              phone: saved.client_phone || '',
              email: '',
              address: '',
              passport_info: '',
              rnokpp: '',
              birth_date: '',
              category: '',
              bureau_id: saved.bureau_id || '',
              staff_id: saved.staff_id || (state.currentUser ? state.currentUser.id : ''),
              notes: '',
              created_by: state.currentUser ? state.currentUser.id : '',
              created_at: nowClIso,
              updated_at: nowClIso
            };
            if (!state.db.Clients) state.db.Clients = [];
            state.db.Clients.unshift(newClientRec);
            if (isServerClientsMode()) {
              refreshServerClientsAfterMutation({ createdClient: newClientRec, skipRender: true });
              Promise.resolve(syncMutationToCloud('create', 'Clients', { record: newClientRec })).then(function () {
                fetchClientsMeta();
              });
            } else {
              syncMutationToCloud('create', 'Clients', { record: newClientRec });
            }
            updateNavBadges();
          };
          if (isServerClientsMode()) {
            fetchClientDuplicatesFromServer({ full_name: saved.client_name, phone: saved.client_phone }, '', false)
              .then(function (matches) {
                if (!matches || !matches.length) createApptClientRecord();
              })
              .catch(function () {});
          } else if (!findClientByAppointment(saved.client_name, saved.client_phone)) {
            createApptClientRecord();
          }
        }
      }

      saveDbToCache();
      var openTicketNow = document.getElementById('m-appt-open-ticket').checked;
      closeModal();
      showToast('Запис збережено (' + saved.ticket_number + ')', 'safe');
      if (openTicketNow) {
        openTicketFromAppointmentId(saved.id);
      } else {
        renderCurrentView();
      }
    });
  }

  function openTicketFromAppointmentId(apptId) {
    var a = state.db.Appointments.find(function (item) { return item.id === apptId; });
    if (!a) return;
    var b = getBureauById(a.bureau_id);
    state.ticketDraft = {
      appointment_id: a.id,
      bureau_id: a.bureau_id,
      staff_id: a.staff_id || '',
      visit_date: a.visit_date,
      visit_time: a.visit_time,
      duration_min: Number(a.duration_min) || 30,
      client_name: a.client_name,
      client_phone: a.client_phone || '',
      shelter_address: b ? (b.shelter_address || '') : '',
      is_repeat: Boolean(a.is_repeat)
    };
    setActiveView('ticket');
  }

  // ==================== МОДУЛЬ 3: ГЕНЕРАТОР ТАЛОНА ПОПЕРЕДНЬОГО ЗАПИСУ ====================
  function renderTicketView(container) {
    var d = state.ticketDraft;
    var bureau = getBureauById(d.bureau_id) || state.db.Bureaus[0];
    var bureauStaff = state.db.Staff.filter(function (s) {
      return s.is_active !== false && s.bureau_id === bureau.id;
    });

    var recentOptions = '<option value="">— Заповнити вручну або обрати існуючий запис —</option>' +
      state.db.Appointments.slice().reverse().slice(0, 25).map(function (a) {
        return '<option value="' + esc(a.id) + '"' + (d.appointment_id === a.id ? ' selected' : '') + '>' +
          esc(formatUaShortDate(a.visit_date) + ' ' + a.visit_time + ' — ' + a.client_name + ' (' + getBureauShortName(a.bureau_id) + ')') +
        '</option>';
      }).join('');

    container.innerHTML =
      '<div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">' +
        '<section aria-label="Параметри талона" class="lg:col-span-5 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm">' +
          '<h2 class="font-headline text-title-lg">Дані попереднього запису</h2>' +

          '<div class="flex flex-col gap-gutter-xs">' +
            '<label for="t-from-appt" class="font-label text-label-md">Підтягнути з табло запису</label>' +
            '<select id="t-from-appt" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md px-gutter-sm py-gutter-xs">' + recentOptions + '</select>' +
          '</div>' +

          '<div class="flex flex-col gap-gutter-xs">' +
            '<label for="t-bureau" class="font-label text-label-md">Підрозділ (Бюро правничої допомоги)</label>' +
            '<select id="t-bureau" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md px-gutter-sm py-gutter-xs">' +
              state.db.Bureaus.map(function (b) {
                return '<option value="' + esc(b.id) + '"' + (b.id === bureau.id ? ' selected' : '') + '>' + esc(b.name) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +

          '<div class="flex flex-col gap-gutter-xs">' +
            '<div class="flex items-center justify-between"><label for="t-spec" class="font-label text-label-md">Фахівець, який проводить прийом</label><span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">необов\'язково</span></div>' +
            '<select id="t-spec" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md px-gutter-sm py-gutter-xs">' +
              '<option value="">— Не зазначати (черговий фахівець бюро) —</option>' +
              bureauStaff.map(function (s) {
                return '<option value="' + esc(s.id) + '"' + (d.staff_id === s.id ? ' selected' : '') + '>' + esc(s.full_name) + ' (' + esc(s.short_position || s.position) + ')</option>';
              }).join('') +
            '</select>' +
          '</div>' +

          '<div class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">' +
            '<div class="flex flex-col gap-gutter-xs">' +
              '<label for="t-date" class="font-label text-label-md">Дата прийому</label>' +
              '<input id="t-date" type="date" value="' + esc(d.visit_date) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-mono text-mono-md px-gutter-sm py-gutter-xs">' +
            '</div>' +
            '<div class="flex flex-col gap-gutter-xs">' +
              '<label for="t-time" class="font-label text-label-md">Час початку</label>' +
              '<select id="t-time" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-mono text-mono-md px-gutter-sm py-gutter-xs">' +
                '<optgroup label="14:00 – 18:00 Основний прийом за записом">' +
                  CFG.TIME_SLOTS.afternoon.map(function (t) {
                    return '<option value="' + t + '"' + (d.visit_time === t ? ' selected' : '') + '>' + t + '</option>';
                  }).join('') +
                '</optgroup>' +
                '<optgroup label="09:00 – 14:00 Ранковий / додатковий запис">' +
                  CFG.TIME_SLOTS.morning.map(function (t) {
                    return '<option value="' + t + '"' + (d.visit_time === t ? ' selected' : '') + '>' + t + '</option>';
                  }).join('') +
                '</optgroup>' +
              '</select>' +
            '</div>' +
            '<div class="flex flex-col gap-gutter-xs">' +
              '<label for="t-duration" class="font-label text-label-md">Тривалість</label>' +
              '<select id="t-duration" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md px-gutter-sm py-gutter-xs">' +
                CFG.APPOINTMENT_DURATIONS.map(function (dOpt) {
                  return '<option value="' + dOpt.value + '"' + (Number(d.duration_min || 30) === dOpt.value ? ' selected' : '') + '>' + esc(dOpt.label) + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
          '</div>' +

          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
            '<div class="flex flex-col gap-gutter-xs">' +
              '<label for="t-client" class="font-label text-label-md">ПІБ клієнта</label>' +
              '<input id="t-client" type="text" value="' + esc(d.client_name) + '" placeholder="Введіть ПІБ клієнта" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md px-gutter-sm py-gutter-xs">' +
            '</div>' +
            '<div class="flex flex-col gap-gutter-xs">' +
              '<label for="t-phone" class="font-label text-label-md">Телефон (для обліку)</label>' +
              '<input id="t-phone" type="tel" value="' + esc(formatUaPhone(d.client_phone)) + '" placeholder="+38 (067) 000-00-00"' + (d.appointment_id && !d.client_phone ? ' disabled' : '') + ' class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-mono text-mono-md px-gutter-sm py-gutter-xs disabled:opacity-50">' +
              '<label class="inline-flex items-center gap-1.5 cursor-pointer font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
                '<input id="t-no-phone" type="checkbox"' + (d.appointment_id && !d.client_phone ? ' checked' : '') + ' class="rounded border-light-outline text-light-primary">' +
                '<span>Номер телефону відсутній</span>' +
              '</label>' +
            '</div>' +
          '</div>' +

          '<div class="flex flex-col gap-gutter-xs">' +
            '<div class="flex items-center justify-between"><label for="t-shelter" class="font-label text-label-md">Найближче укриття</label><span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">необов\'язково</span></div>' +
            '<input id="t-shelter" type="text" value="' + esc(d.shelter_address) + '" placeholder="напр., вул. Павла Зеленого, 43 (підвальне приміщення)" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md px-gutter-sm py-gutter-xs">' +
          '</div>' +

          '<label class="p-gutter-sm rounded border border-light-warning dark:border-dark-warning bg-light-warning-container dark:bg-dark-warning-container flex items-start gap-gutter-sm cursor-pointer">' +
            '<input id="t-repeat" type="checkbox"' + (d.is_repeat ? ' checked' : '') + ' class="mt-0.5 rounded border-light-warning text-light-warning">' +
            '<span class="font-label text-label-md text-light-on-warning-container dark:text-dark-on-warning-container">Повторне звернення (обов\'язкове повторне надання всіх документів)</span>' +
          '</label>' +

          '<div class="pt-gutter-sm border-t border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">' +
            '<button type="button" id="btn-export-pdf" class="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-critical dark:bg-dark-critical text-light-on-critical dark:text-dark-on-critical font-label text-label-lg"><span class="material-symbols-outlined text-[18px]">picture_as_pdf</span>Завантажити PDF (1 аркуш)</button>' +
            '<button type="button" id="btn-export-docx" class="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-info text-on-info font-label text-label-lg"><span class="material-symbols-outlined text-[18px]">description</span>Завантажити Word (.docx, 1 аркуш)</button>' +
            '<button type="button" id="btn-copy-msg" class="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg"><span class="material-symbols-outlined text-[18px]">content_copy</span>Скопіювати для Viber / Telegram</button>' +
            '<button type="button" id="btn-print-ticket" class="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-label text-label-md"><span class="material-symbols-outlined text-[18px]">print</span>Швидкий друк на принтері (A5 / A4)</button>' +
          '</div>' +
        '</section>' +

        '<section id="ticket-preview-mount" aria-label="Попередній перегляд офіційного талона" class="lg:col-span-7"></section>' +
      '</div>';

    function getCurrentTicketData() {
      var b = getBureauById(state.ticketDraft.bureau_id) || state.db.Bureaus[0];
      var sp = state.ticketDraft.staff_id ? getStaffById(state.ticketDraft.staff_id) : null;
      var specLabel = sp ? (sp.full_name + ' (' + (sp.short_position || sp.position) + ')') : '';
      return {
        ticket_number: TG.buildTicketNumber(state.ticketDraft.visit_date, state.ticketDraft.visit_time),
        bureau_name: b.name,
        bureau_address: b.address,
        bureau_phone: b.phone,
        visit_date: state.ticketDraft.visit_date,
        visit_time: state.ticketDraft.visit_time,
        duration_min: Number(state.ticketDraft.duration_min) || 30,
        client_name: state.ticketDraft.client_name,
        specialist_name: specLabel,
        shelter_address: state.ticketDraft.shelter_address,
        is_repeat: state.ticketDraft.is_repeat
      };
    }

    function refreshTicketPreview() {
      var data = getCurrentTicketData();
      TG.generateQrDataUrl(data).then(function (qrUrl) {
        var mount = document.getElementById('ticket-preview-mount');
        if (mount) {
          mount.innerHTML = TG.renderTicketMarkup(data, qrUrl);
        }
      });
    }

    document.getElementById('t-from-appt').addEventListener('change', function (e) {
      if (!e.target.value) return;
      openTicketFromAppointmentId(e.target.value);
    });

    document.getElementById('t-bureau').addEventListener('change', function (e) {
      state.ticketDraft.bureau_id = e.target.value;
      state.ticketDraft.staff_id = '';
      var b = getBureauById(e.target.value);
      state.ticketDraft.shelter_address = b ? (b.shelter_address || '') : '';
      renderCurrentView();
    });

    document.getElementById('t-spec').addEventListener('change', function (e) {
      state.ticketDraft.staff_id = e.target.value;
      refreshTicketPreview();
    });

    document.getElementById('t-date').addEventListener('change', function (e) {
      state.ticketDraft.visit_date = e.target.value || todayIso();
      refreshTicketPreview();
    });

    document.getElementById('t-time').addEventListener('change', function (e) {
      state.ticketDraft.visit_time = e.target.value;
      refreshTicketPreview();
    });

    document.getElementById('t-duration').addEventListener('change', function (e) {
      state.ticketDraft.duration_min = Number(e.target.value) || 30;
      refreshTicketPreview();
    });

    document.getElementById('t-client').addEventListener('input', function (e) {
      state.ticketDraft.client_name = e.target.value;
      refreshTicketPreview();
    });

    var tPhoneEl = document.getElementById('t-phone');
    var tNoPhoneEl = document.getElementById('t-no-phone');
    attachUaPhoneMask(tPhoneEl);
    tPhoneEl.addEventListener('input', function (e) {
      state.ticketDraft.client_phone = e.target.value;
    });
    tPhoneEl.addEventListener('blur', function () {
      state.ticketDraft.client_phone = formatUaPhone(tPhoneEl.value);
    });
    tNoPhoneEl.addEventListener('change', function () {
      if (tNoPhoneEl.checked) {
        tPhoneEl.value = '';
        tPhoneEl.disabled = true;
        state.ticketDraft.client_phone = '';
      } else {
        tPhoneEl.disabled = false;
        state.ticketDraft.client_phone = tPhoneEl.value;
        tPhoneEl.focus();
      }
    });

    document.getElementById('t-shelter').addEventListener('input', function (e) {
      state.ticketDraft.shelter_address = e.target.value;
      refreshTicketPreview();
    });

    document.getElementById('t-repeat').addEventListener('change', function (e) {
      state.ticketDraft.is_repeat = e.target.checked;
      refreshTicketPreview();
    });

    document.getElementById('btn-export-pdf').addEventListener('click', function () {
      var data = getCurrentTicketData();
      TG.downloadPDF(data)
        .then(function () { showToast('Талон завантажено у форматі PDF (1 аркуш A5)', 'safe'); })
        .catch(function (err) { showToast('Помилка PDF: ' + err.message, 'error'); });
    });

    document.getElementById('btn-export-docx').addEventListener('click', function () {
      var data = getCurrentTicketData();
      TG.downloadDocx(data)
        .then(function () { showToast('Талон завантажено у форматі Word (.docx, 1 аркуш A5)', 'safe'); })
        .catch(function (err) { showToast('Помилка Word: ' + err.message, 'error'); });
    });

    document.getElementById('btn-copy-msg').addEventListener('click', function () {
      var data = getCurrentTicketData();
      TG.copyForMessenger(data)
        .then(function () { showToast('Текст талона скопійовано для Viber / Telegram', 'safe'); })
        .catch(function (err) { showToast('Помилка копіювання: ' + err.message, 'error'); });
    });

    document.getElementById('btn-print-ticket').addEventListener('click', function () {
      TG.printTicket();
    });

    refreshTicketPreview();
  }

  // ==================== МОДУЛЬ 4A: ЗАВДАННЯ ІЗ СВІТЛОФОРОМ СТРОКІВ ====================
  function renderDeadlinePill(deadlineIso, status, deadlineTime) {
    var info = computeDeadlineInfo(deadlineIso, status, deadlineTime);
    if (info.level === 'done') {
      return '<span class="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container font-label text-label-sm">' + esc(info.label) + '</span>';
    }
    if (info.level === 'critical') {
      return '<span class="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-critical dark:bg-dark-critical text-light-on-critical dark:text-dark-on-critical font-label text-label-sm"><span class="w-2 h-2 rounded-full bg-light-on-critical dark:bg-dark-on-critical animate-pulse"></span>' + esc(info.label) + '</span>';
    }
    if (info.level === 'warning') {
      return '<span class="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-label text-label-sm">' + esc(info.label) + '</span>';
    }
    return '<span class="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container font-label text-label-sm">' + esc(info.label) + '</span>';
  }

  function renderPriorityBadge(priority) {
    if (priority === 'Терміновий') {
      return '<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-sm">Терміновий</span>';
    }
    if (priority === 'Важливий') {
      return '<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-label text-label-sm">Важливий</span>';
    }
    return '<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">Звичайний</span>';
  }

  function renderTasksView(container) {
    var f = state.filters;

    container.innerHTML =
      '<section aria-label="Фільтри завдань" class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-sm">' +
          '<select id="tsk-f-bureau" aria-label="Фільтр підрозділу" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md py-gutter-xs px-gutter-sm">' +
            '<option value="ALL">Усі підрозділи</option>' +
            '<option value="DEPT"' + (f.taskBureau === 'DEPT' ? ' selected' : '') + '>Одеський відділ</option>' +
            state.db.Bureaus.map(function (b) {
              return '<option value="' + esc(b.id) + '"' + (f.taskBureau === b.id ? ' selected' : '') + '>' + esc(b.short_name || b.name) + '</option>';
            }).join('') +
          '</select>' +
          '<select id="tsk-f-assignee" aria-label="Фільтр виконавця" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md py-gutter-xs px-gutter-sm">' +
            '<option value="ALL">Усі виконавці</option>' +
            state.db.Staff.map(function (s) {
              return '<option value="' + esc(s.id) + '"' + (f.taskAssignee === s.id ? ' selected' : '') + '>' + esc(shortName(s.full_name)) + '</option>';
            }).join('') +
          '</select>' +
          '<select id="tsk-f-priority" aria-label="Фільтр пріоритету" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md py-gutter-xs px-gutter-sm">' +
            '<option value="ALL">Усі пріоритети</option>' +
            CFG.TASK_PRIORITIES.map(function (p) {
              return '<option value="' + esc(p) + '"' + (f.taskPriority === p ? ' selected' : '') + '>' + esc(p) + '</option>';
            }).join('') +
          '</select>' +
          '<select id="tsk-f-status" aria-label="Фільтр статусу" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md py-gutter-xs px-gutter-sm">' +
            '<option value="ALL">Усі статуси</option>' +
            CFG.TASK_STATUSES.map(function (st) {
              return '<option value="' + esc(st) + '"' + (f.taskStatus === st ? ' selected' : '') + '>' + esc(st) + '</option>';
            }).join('') +
          '</select>' +
          '<input id="tsk-f-search" type="search" value="' + esc(f.taskSearch) + '" placeholder="Пошук завдання..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant font-body text-body-md py-gutter-xs px-gutter-sm">' +
        '</div>' +

        '<div class="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<div role="tablist" aria-label="Режим перегляду" class="inline-flex items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline dark:border-dark-outline">' +
            '<button type="button" data-tsk-view="table" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded font-label text-label-md ' + (f.taskViewMode === 'table' ? 'bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary border border-light-outline dark:border-dark-outline' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant') + '"><span class="material-symbols-outlined text-[16px]">table_rows</span>Таблиця</button>' +
            '<button type="button" data-tsk-view="kanban" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded font-label text-label-md ' + (f.taskViewMode === 'kanban' ? 'bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary border border-light-outline dark:border-dark-outline' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant') + '"><span class="material-symbols-outlined text-[16px]">view_kanban</span>Канбан-дошка</button>' +
          '</div>' +
          '<div class="flex items-center gap-gutter-sm">' +
            '<button type="button" id="tsk-export-btn" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-md"><span class="material-symbols-outlined text-[16px]">download</span>Експорт</button>' +
            '<button type="button" id="tsk-new-btn" class="inline-flex items-center gap-1 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg"><span class="material-symbols-outlined text-[18px]">add_task</span>' + (isAdmin() || isBureauHead() ? 'Нове завдання' : 'Особисте завдання') + '</button>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<div id="tasks-content-wrap"></div>';

    var contentWrap = document.getElementById('tasks-content-wrap');

    function renderTasksBodyOnly(wrapEl) {
      if (!wrapEl) return;
      var q = (f.taskSearch || '').trim().toLowerCase();
      var tasks = getVisibleTasks().filter(function (t) {
        if (f.taskBureau !== 'ALL' && t.bureau_id !== f.taskBureau) return false;
        if (f.taskAssignee !== 'ALL' && t.assignee_id !== f.taskAssignee) return false;
        if (f.taskPriority !== 'ALL' && t.priority !== f.taskPriority) return false;
        if (f.taskStatus !== 'ALL' && t.status !== f.taskStatus) return false;
        if (q) {
          var hay = (t.title + ' ' + t.description + ' ' + t.report_text).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      wrapEl.innerHTML = f.taskViewMode === 'table' ? renderTasksTable(tasks) : renderTasksKanban(tasks);

      wrapEl.querySelectorAll('[data-tsk-view-detail]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var t = state.db.Tasks.find(function (item) { return item.id === btn.getAttribute('data-tsk-view-detail'); });
          if (t) openTaskQuickViewModal(t);
        });
      });

      wrapEl.querySelectorAll('[data-tsk-report]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var t = state.db.Tasks.find(function (item) { return item.id === btn.getAttribute('data-tsk-report'); });
          if (t) openTaskReportModal(t);
        });
      });

      wrapEl.querySelectorAll('[data-tsk-edit]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var t = state.db.Tasks.find(function (item) { return item.id === btn.getAttribute('data-tsk-edit'); });
          if (t) openTaskEditModal(t);
        });
      });

      wrapEl.querySelectorAll('[data-load-more-tasks]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          f.tasksLimit = (f.tasksLimit || 50) + 50;
          renderTasksBodyOnly(wrapEl);
        });
      });

      wrapEl.querySelectorAll('[data-load-more-kanban]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          f.tasksKanbanLimit = (f.tasksKanbanLimit || 30) + 30;
          renderTasksBodyOnly(wrapEl);
        });
      });
    }

    renderTasksBodyOnly(contentWrap);

    function resetAndRenderBody() {
      f.tasksLimit = 50;
      f.tasksKanbanLimit = 30;
      renderTasksBodyOnly(contentWrap);
    }

    document.getElementById('tsk-f-bureau').addEventListener('change', function (e) { f.taskBureau = e.target.value; resetAndRenderBody(); });
    document.getElementById('tsk-f-assignee').addEventListener('change', function (e) { f.taskAssignee = e.target.value; resetAndRenderBody(); });
    document.getElementById('tsk-f-priority').addEventListener('change', function (e) { f.taskPriority = e.target.value; resetAndRenderBody(); });
    document.getElementById('tsk-f-status').addEventListener('change', function (e) { f.taskStatus = e.target.value; resetAndRenderBody(); });

    var tskSearch = document.getElementById('tsk-f-search');
    tskSearch.addEventListener('input', debounce(function () {
      f.taskSearch = tskSearch.value;
      resetAndRenderBody();
    }, 180));

    container.querySelectorAll('[data-tsk-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        f.taskViewMode = btn.getAttribute('data-tsk-view');
        f.tasksLimit = 50;
        f.tasksKanbanLimit = 30;
        renderCurrentView();
      });
    });

    document.getElementById('tsk-export-btn').addEventListener('click', openExportModal);
    var newBtn = document.getElementById('tsk-new-btn');
    if (newBtn) newBtn.addEventListener('click', function () { openTaskEditModal(null); });
  }

  function renderTasksTable(tasks) {
    if (!tasks.length) {
      return '<div class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Завдань за обраними фільтрами не знайдено.</div>';
    }

    var limit = state.filters.tasksLimit || 50;
    var visible = tasks.slice(0, limit);

    var rowsHtml = visible.map(function (t) {
      var sp = getStaffById(t.assignee_id);
      return '<tr class="hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant">' +
        '<td class="px-gutter-md py-gutter-sm max-w-md">' +
          '<button type="button" data-tsk-view-detail="' + esc(t.id) + '" class="font-title text-title-md text-left hover:text-light-primary dark:hover:text-dark-primary hover:underline cursor-pointer">' + esc(t.title) + '</button>' +
          (t.description ? '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2">' + esc(t.description) + '</p>' : '') +
          (t.report_text ? '<p class="font-mono text-[11px] text-light-primary dark:text-dark-primary mt-1">Звіт: ' + esc(t.report_text) + '</p>' : '') +
        '</td>' +
        '<td class="px-gutter-md py-gutter-sm">' +
          '<p class="font-body text-body-md">' + esc(sp ? sp.full_name : '—') + '</p>' +
          '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(getBureauShortName(t.bureau_id)) + '</p>' +
        '</td>' +
        '<td class="px-gutter-md py-gutter-sm">' + renderPriorityBadge(t.priority) + '</td>' +
        '<td class="px-gutter-md py-gutter-sm font-label text-label-md ' + (t.status === 'Прострочено' ? 'text-light-critical dark:text-dark-critical' : (t.status === 'Виконано' ? 'text-light-safe dark:text-dark-safe' : '')) + '">' + esc(t.status) + '</td>' +
        '<td class="px-gutter-md py-gutter-sm whitespace-nowrap">' + renderDeadlinePill(t.deadline, t.status, t.deadline_time) + '</td>' +
        '<td class="px-gutter-md py-gutter-sm text-right whitespace-nowrap">' +
          '<div class="inline-flex items-center gap-gutter-xs">' +
            (canManageTask(t) ? '<button type="button" data-tsk-report="' + esc(t.id) + '" class="px-gutter-sm py-1 rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-md">Звітувати</button>' : '') +
            (canEditTaskFull(t) ? '<button type="button" data-tsk-edit="' + esc(t.id) + '" class="px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-md">Ред.</button>' : '') +
          '</div>' +
        '</td>' +
      '</tr>';
    }).join('');

    var loadMoreHtml = tasks.length > visible.length
      ? '<div class="p-gutter-sm border-t border-light-outline dark:border-dark-outline flex justify-center">' +
          '<button type="button" data-load-more-tasks="1" class="px-gutter-md py-gutter-xs rounded border border-dashed border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary hover:bg-light-primary-tint/40 dark:hover:bg-dark-primary-tint/40 font-label text-label-md">' +
            'Показати ще (показано ' + visible.length + ' з ' + tasks.length + ')' +
          '</button>' +
        '</div>'
      : '';

    return '<section class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md overflow-x-auto">' +
      '<table class="min-w-[880px] w-full text-left border-collapse">' +
        '<thead class="bg-light-surface-variant dark:bg-dark-surface-variant border-b border-light-outline dark:border-dark-outline">' +
          '<tr>' +
            '<th scope="col" class="px-gutter-md py-gutter-sm font-label text-label-md">Завдання та опис</th>' +
            '<th scope="col" class="px-gutter-md py-gutter-sm font-label text-label-md">Виконавець / Підрозділ</th>' +
            '<th scope="col" class="px-gutter-md py-gutter-sm font-label text-label-md">Пріоритет</th>' +
            '<th scope="col" class="px-gutter-md py-gutter-sm font-label text-label-md">Статус</th>' +
            '<th scope="col" class="px-gutter-md py-gutter-sm font-label text-label-md">Світлофор строків</th>' +
            '<th scope="col" class="px-gutter-md py-gutter-sm font-label text-label-md text-right">Дії</th>' +
          '</tr>' +
        '</thead>' +
        '<tbody class="divide-y divide-light-outline dark:divide-dark-outline">' + rowsHtml + '</tbody>' +
      '</table>' +
      loadMoreHtml +
    '</section>';
  }

  function renderTasksKanban(tasks) {
    var cols = [
      { key: 'Нове', title: 'Нове', critical: false },
      { key: 'В роботі', title: 'В роботі', critical: false },
      { key: 'На перевірці', title: 'На перевірці', critical: false },
      { key: 'Прострочено', title: 'Прострочено', critical: true },
      { key: 'Виконано', title: 'Виконано', critical: false }
    ];
    var byStatus = {};
    cols.forEach(function (c) { byStatus[c.key] = []; });
    tasks.forEach(function (t) {
      if (byStatus[t.status]) byStatus[t.status].push(t);
    });
    var colLimit = state.filters.tasksKanbanLimit || 30;

    return '<section class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-gutter-md items-start">' +
      cols.map(function (c) {
        var colTasks = byStatus[c.key] || [];
        var visibleCol = colTasks.slice(0, colLimit);
        var moreColBtn = colTasks.length > visibleCol.length
          ? '<button type="button" data-load-more-kanban="1" class="w-full py-1.5 px-2 rounded border border-dashed border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-sm">Показати ще (' + visibleCol.length + ' з ' + colTasks.length + ')</button>'
          : '';
        return '<div class="' + (c.critical ? 'bg-light-critical-container dark:bg-dark-critical-container border-light-critical dark:border-dark-critical' : 'bg-light-surface-variant dark:bg-dark-surface-variant border-light-outline dark:border-dark-outline') + ' border rounded-md p-gutter-sm flex flex-col gap-gutter-sm">' +
          '<h2 class="font-title text-title-md px-1 ' + (c.critical ? 'text-light-on-critical-container dark:text-dark-on-critical-container' : '') + '">' + esc(c.title) + ' (' + colTasks.length + ')</h2>' +
          (colTasks.length
            ? visibleCol.map(function (t) {
                var sp = getStaffById(t.assignee_id);
                return '<article class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-sm flex flex-col gap-1.5">' +
                  '<div class="flex items-center justify-between gap-1">' + renderPriorityBadge(t.priority) + renderDeadlinePill(t.deadline, t.status, t.deadline_time) + '</div>' +
                  '<button type="button" data-tsk-view-detail="' + esc(t.id) + '" class="font-title text-title-md text-left hover:text-light-primary dark:hover:text-dark-primary hover:underline cursor-pointer">' + esc(t.title) + '</button>' +
                  '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(sp ? shortName(sp.full_name) : '—') + ' · ' + esc(getBureauShortName(t.bureau_id)) + '</p>' +
                  (canManageTask(t) ? '<button type="button" data-tsk-report="' + esc(t.id) + '" class="self-start mt-1 px-2 py-0.5 rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">Оновити / Звіт</button>' : '') +
                '</article>';
              }).join('') + moreColBtn
            : '<p class="px-1 py-2 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Порожньо</p>') +
        '</div>';
      }).join('') +
    '</section>';
  }

  function openTaskQuickViewModal(task) {
    if (!task) return;
    var assignee = task.assignee_id ? getStaffById(task.assignee_id) : null;
    var author = task.author_id ? getStaffById(task.author_id) : null;
    var canReport = canManageTask(task);
    var canEdit = canEditTaskFull(task);

    var html =
      '<div class="flex flex-col gap-gutter-md">' +
        '<div class="flex flex-wrap items-center gap-2">' +
          renderPriorityBadge(task.priority) +
          '<span class="px-gutter-sm py-gutter-xs rounded-full border border-light-outline dark:border-dark-outline font-label text-label-sm ' +
            (task.status === 'Прострочено' ? 'text-light-critical dark:text-dark-critical border-light-critical/40 dark:border-dark-critical/40' : (task.status === 'Виконано' ? 'text-light-safe dark:text-dark-safe border-light-safe/40 dark:border-dark-safe/40' : '')) +
          '">' + esc(task.status || 'Нове') + '</span>' +
          renderDeadlinePill(task.deadline, task.status, task.deadline_time) +
        '</div>' +

        '<div>' +
          '<h3 class="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">' + esc(task.title) + '</h3>' +
        '</div>' +

        '<div class="p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 flex flex-col gap-1">' +
          '<p class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Опис завдання</p>' +
          '<p class="font-body text-body-md whitespace-pre-wrap">' + esc(task.description || 'Детальний опис відсутній.') + '</p>' +
        '</div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm text-body-sm">' +
          '<div><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Виконавець</span><span>' + esc(assignee ? assignee.full_name : '—') + '</span></div>' +
          '<div><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Підрозділ</span><span>' + esc(getBureauDisplayName(task.bureau_id)) + '</span></div>' +
          '<div><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Автор</span><span>' + esc(author ? author.full_name : '—') + '</span></div>' +
          '<div><span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Створено / Закрито</span><span class="font-mono text-mono-md">' + esc(String(task.created_at || '—').replace('T', ' ').slice(0, 16)) + (task.closed_at ? (' · Закр. ' + esc(String(task.closed_at).replace('T', ' ').slice(0, 16))) : '') + '</span></div>' +
        '</div>' +

        (task.report_text
          ? '<div class="p-gutter-sm rounded border border-light-primary/30 dark:border-dark-primary/30 bg-light-primary-tint/30 dark:bg-dark-primary-tint/30 flex flex-col gap-1">' +
              '<p class="font-label text-label-sm text-light-primary dark:text-dark-primary">Звіт про виконання</p>' +
              '<p class="font-body text-body-md whitespace-pre-wrap">' + esc(task.report_text) + '</p>' +
            '</div>'
          : '') +

        '<div class="flex flex-wrap justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<button type="button" id="qv-tsk-close" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Закрити</button>' +
          (canEdit ? '<button type="button" id="qv-tsk-edit" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary font-label text-label-lg">Редагувати</button>' : '') +
          (canReport ? '<button type="button" id="qv-tsk-report" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">Звітувати</button>' : '') +
        '</div>' +
      '</div>';

    openModal('Швидкий перегляд завдання', html, 'max-w-xl');
    document.getElementById('qv-tsk-close').addEventListener('click', closeModal);
    var repBtn = document.getElementById('qv-tsk-report');
    if (repBtn) {
      repBtn.addEventListener('click', function () {
        closeModal();
        openTaskReportModal(task);
      });
    }
    var edBtn = document.getElementById('qv-tsk-edit');
    if (edBtn) {
      edBtn.addEventListener('click', function () {
        closeModal();
        openTaskEditModal(task);
      });
    }
  }

  function openTaskReportModal(task) {
    var html =
      '<form id="tsk-report-form" class="flex flex-col gap-gutter-md">' +
        '<div><p class="font-label text-label-sm text-light-primary dark:text-dark-primary">Завдання</p><p class="font-title text-title-md mt-0.5">' + esc(task.title) + '</p></div>' +
        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="r-tsk-status">Статус виконання</label>' +
          '<select id="r-tsk-status" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
            CFG.TASK_STATUSES.map(function (st) {
              return '<option value="' + esc(st) + '"' + (task.status === st ? ' selected' : '') + '>' + esc(st) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="r-tsk-text">Звіт про виконання (номер АСКОД / КІАС, результат)</label>' +
          '<textarea id="r-tsk-text" rows="3" placeholder="Вкажіть вихідний номер АСКОД / КІАС та короткий підсумок..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' + esc(task.report_text || '') + '</textarea>' +
        '</div>' +
        '<div class="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<button type="button" id="r-tsk-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
          '<button type="submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">Зберегти звіт</button>' +
        '</div>' +
      '</form>';

    openModal('Звіт про виконання завдання', html);
    document.getElementById('r-tsk-cancel').addEventListener('click', closeModal);
    guardFormSubmit(document.getElementById('tsk-report-form'), function (e) {
      e.preventDefault();
      task.status = document.getElementById('r-tsk-status').value;
      task.report_text = document.getElementById('r-tsk-text').value.trim();
      if (task.status === 'Виконано') {
        task.closed_at = new Date().toISOString().slice(0, 19);
      } else {
        task.closed_at = '';
      }
      saveDbToCache();
      syncMutationToCloud('update', 'Tasks', { record: task });
      closeModal();
      renderCurrentView();
      showToast('Звіт по завданню збережено', 'safe');
    });
  }

  function openTaskEditModal(existing) {
    var isEdit = Boolean(existing);
    var selfOnlyMode = !isAdmin() && !isBureauHead();
    var rec = Object.assign({
      id: '',
      bureau_id: selfOnlyMode
        ? (state.currentUser.bureau_id || 'DEPT')
        : (state.currentUser.bureau_id !== 'DEPT' ? state.currentUser.bureau_id : 'B4'),
      assignee_id: selfOnlyMode ? state.currentUser.id : '',
      title: '',
      description: '',
      priority: 'Звичайний',
      deadline: shiftIsoDate(todayIso(), 2),
      deadline_time: '',
      status: 'Нове',
      report_text: ''
    }, existing || {});
    if (selfOnlyMode) {
      rec.bureau_id = state.currentUser.bureau_id || rec.bureau_id;
      rec.assignee_id = state.currentUser.id;
    }

    var assigneeOptionsHtml = selfOnlyMode
      ? ('<option value="' + esc(state.currentUser.id) + '" selected>' + esc(state.currentUser.full_name) + ' (' + esc(state.currentUser.short_position || state.currentUser.position || 'Мій профіль') + ')</option>')
      : buildUnitStaffOptions(rec.bureau_id, rec.assignee_id);

    var html =
      '<form id="tsk-edit-form" class="flex flex-col gap-gutter-md">' +
        (selfOnlyMode ? '<p class="px-gutter-sm py-gutter-xs rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">Особисте завдання (призначається виключно на ваш профіль)</p>' : '') +
        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="e-tsk-title">Назва завдання *</label>' +
          '<input id="e-tsk-title" type="text" required value="' + esc(rec.title) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
        '</div>' +
        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="e-tsk-desc">Детальний опис</label>' +
          '<textarea id="e-tsk-desc" rows="2" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' + esc(rec.description) + '</textarea>' +
        '</div>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="e-tsk-bureau">Підрозділ *</label>' +
            '<select id="e-tsk-bureau" ' + (!isAdmin() ? 'disabled' : '') + ' class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              buildUnitSelectOptions(rec.bureau_id) +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="e-tsk-assignee">Виконавець *</label>' +
            '<select id="e-tsk-assignee" required ' + (selfOnlyMode ? 'disabled' : '') + ' class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              assigneeOptionsHtml +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="e-tsk-prio">Пріоритет</label>' +
            '<select id="e-tsk-prio" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              CFG.TASK_PRIORITIES.map(function (p) { return '<option value="' + esc(p) + '"' + (rec.priority === p ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('') +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="e-tsk-deadline">Дедлайн *</label>' +
            '<input id="e-tsk-deadline" type="date" required value="' + esc(rec.deadline) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="e-tsk-deadline-time">До години</label>' +
            '<input id="e-tsk-deadline-time" type="time" value="' + esc(rec.deadline_time || '') + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="e-tsk-status">Статус</label>' +
            '<select id="e-tsk-status" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              CFG.TASK_STATUSES.map(function (st) { return '<option value="' + esc(st) + '"' + (rec.status === st ? ' selected' : '') + '>' + esc(st) + '</option>'; }).join('') +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          (isEdit && canDeleteTask(rec) ? '<button type="button" id="e-tsk-del" class="px-gutter-md py-gutter-xs rounded border border-light-critical text-light-critical font-label text-label-md">Видалити</button>' : '<span></span>') +
          '<div class="flex gap-gutter-sm">' +
            '<button type="button" id="e-tsk-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
            '<button type="submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">Зберегти</button>' +
          '</div>' +
        '</div>' +
      '</form>';

    openModal(isEdit ? 'Редагувати завдання' : 'Нове завдання', html);
    document.getElementById('e-tsk-cancel').addEventListener('click', closeModal);

    var tskBureauSel = document.getElementById('e-tsk-bureau');
    var tskAssigneeSel = document.getElementById('e-tsk-assignee');
    tskBureauSel.addEventListener('change', function () {
      tskAssigneeSel.innerHTML = buildUnitStaffOptions(tskBureauSel.value, '');
    });

    var delBtn = document.getElementById('e-tsk-del');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        state.db.Tasks = state.db.Tasks.filter(function (t) { return t.id !== rec.id; });
        saveDbToCache();
        syncMutationToCloud('delete', 'Tasks', { id: rec.id });
        closeModal();
        renderCurrentView();
        showToast('Завдання видалено', 'safe');
      });
    }

    guardFormSubmit(document.getElementById('tsk-edit-form'), function (e) {
      e.preventDefault();
      if (!tskAssigneeSel.value) {
        showToast('У вибраному підрозділі відсутні активні працівники', 'warning');
        return;
      }
      var saved = {
        id: isEdit ? rec.id : genId('TSK'),
        created_at: isEdit ? rec.created_at : new Date().toISOString().slice(0, 19),
        author_id: isEdit ? rec.author_id : state.currentUser.id,
        bureau_id: selfOnlyMode ? state.currentUser.bureau_id : document.getElementById('e-tsk-bureau').value,
        assignee_id: selfOnlyMode ? state.currentUser.id : document.getElementById('e-tsk-assignee').value,
        title: document.getElementById('e-tsk-title').value.trim(),
        description: document.getElementById('e-tsk-desc').value.trim(),
        priority: document.getElementById('e-tsk-prio').value,
        deadline: document.getElementById('e-tsk-deadline').value,
        deadline_time: document.getElementById('e-tsk-deadline-time').value,
        status: document.getElementById('e-tsk-status').value,
        report_text: rec.report_text || '',
        closed_at: document.getElementById('e-tsk-status').value === 'Виконано' ? new Date().toISOString().slice(0, 19) : ''
      };

      if (isEdit) {
        var idx = state.db.Tasks.findIndex(function (t) { return t.id === rec.id; });
        if (idx !== -1) state.db.Tasks[idx] = saved;
        syncMutationToCloud('update', 'Tasks', { record: saved });
      } else {
        state.db.Tasks.unshift(saved);
        syncMutationToCloud('create', 'Tasks', { record: saved });
      }
      recalculateDeadlines(false);
      saveDbToCache();
      closeModal();
      renderCurrentView();
      showToast(isEdit ? 'Завдання оновлено' : 'Завдання створено', 'safe');
    });
  }

  // ==================== МОДУЛЬ 4B: ДОРУЧЕННЯ КЕРІВНИЦТВА ====================
  function renderDirectivesView(container) {
    var f = state.filters;
    var allDirs = getVisibleDirectives();

    var counts = {
      all: allDirs.length,
      director: allDirs.filter(function (d) { return d.initiator === 'Начальник Південного управління'; }).length,
      head: allDirs.filter(function (d) { return d.initiator === 'Начальник Одеського відділу'; }).length,
      interim: allDirs.filter(function (d) { return Boolean(d.intermediate_date) && d.status !== 'Виконано'; }).length,
      overdue: allDirs.filter(function (d) { return d.status === 'Прострочено'; }).length
    };

    function tabBtn(id, label) {
      var active = f.dirTab === id;
      return '<button type="button" data-dir-tab="' + id + '" class="px-gutter-sm py-gutter-xs rounded font-label text-label-md ' +
        (active
          ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint'
          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant') +
        '">' + label + ' (' + counts[id] + ')</button>';
    }

    container.innerHTML =
      '<div class="flex flex-wrap items-center justify-between gap-gutter-md">' +
        '<div role="tablist" aria-label="Фільтр доручень" class="inline-flex flex-wrap items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline">' +
          tabBtn('all', 'Усі доручення') +
          tabBtn('director', 'Від начальника управління') +
          tabBtn('head', 'Від начальника відділу') +
          tabBtn('interim', 'Проміжний контроль') +
          tabBtn('overdue', 'Прострочені') +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-gutter-sm">' +
          '<input id="dir-search" type="search" value="' + esc(f.dirSearch) + '" placeholder="Пошук за АСКОД або змістом..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-body text-body-md">' +
          '<button type="button" id="dir-export-btn" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface font-label text-label-md"><span class="material-symbols-outlined text-[16px]">download</span>Експорт</button>' +
          (isAdmin() ? '<button type="button" id="dir-new-btn" class="inline-flex items-center gap-1 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg"><span class="material-symbols-outlined text-[18px]">add</span>Нове доручення</button>' : '') +
        '</div>' +
      '</div>' +
      '<div id="dirs-content-wrap" class="flex flex-col gap-gutter-md"></div>';

    var dirsWrap = document.getElementById('dirs-content-wrap');

    function renderDirsBodyOnly(wrapEl) {
      if (!wrapEl) return;
      var q = (f.dirSearch || '').trim().toLowerCase();
      var filtered = allDirs.filter(function (d) {
        if (f.dirTab === 'director' && d.initiator !== 'Начальник Південного управління') return false;
        if (f.dirTab === 'head' && d.initiator !== 'Начальник Одеського відділу') return false;
        if (f.dirTab === 'interim' && !(d.intermediate_date && d.status !== 'Виконано')) return false;
        if (f.dirTab === 'overdue' && d.status !== 'Прострочено') return false;
        if (q) {
          var hay = (d.askod_ref + ' ' + d.summary + ' ' + d.result_text).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      var limit = f.dirsLimit || 50;
      var visible = filtered.slice(0, limit);

      var cardsHtml = visible.map(function (d) {
        var sp = getStaffById(d.assignee_id);
        var initBadge = d.initiator === 'Начальник Південного управління'
          ? '<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-sm">' + esc(d.initiator) + '</span>'
          : '<span class="px-gutter-sm py-gutter-xs rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-sm">' + esc(d.initiator) + '</span>';

        return '<article class="h-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col justify-between gap-gutter-md">' +
          '<div class="flex flex-col gap-gutter-sm">' +
            '<div class="flex flex-wrap items-center justify-between gap-gutter-sm">' +
              initBadge +
              '<span class="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(d.askod_ref || 'Без № АСКОД') + '</span>' +
            '</div>' +
            '<h2 class="font-title text-title-lg">' + esc(d.summary) + '</h2>' +
            (d.result_text ? '<p class="font-body text-body-sm text-light-primary dark:text-dark-primary bg-light-primary-tint/50 dark:bg-dark-primary-tint/50 p-2 rounded">Результат: ' + esc(d.result_text) + '</p>' : '') +
          '</div>' +
          '<div class="pt-gutter-sm border-t border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">' +
            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">' +
              '<div><p class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Відповідальний</p><p class="font-body text-body-md">' + esc(sp ? shortName(sp.full_name) : '—') + ' · ' + esc(getBureauShortName(d.bureau_id)) + '</p></div>' +
              '<div><p class="font-label text-label-sm text-light-on-warning-container dark:text-dark-warning">Проміжний контроль</p><p class="font-mono text-mono-md tabular-nums">' + (d.intermediate_date ? formatUaShortDate(d.intermediate_date) : '—') + '</p></div>' +
              '<div><p class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mb-0.5">Фінальний строк</p>' + renderDeadlinePill(d.deadline, d.status, d.deadline_time) + '</div>' +
            '</div>' +
            '<div class="flex items-center justify-between gap-gutter-sm">' +
              '<span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Статус: <strong>' + esc(d.status) + '</strong></span>' +
              '<div class="flex items-center gap-gutter-xs">' +
                (canManageDirective(d) ? '<button type="button" data-dir-report="' + esc(d.id) + '" class="px-gutter-sm py-1 rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-md">Звітувати</button>' : '') +
                (isAdmin() ? '<button type="button" data-dir-edit="' + esc(d.id) + '" class="px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-md">Ред.</button>' : '') +
              '</div>' +
            '</div>' +
          '</div>' +
        '</article>';
      }).join('');

      var loadMoreDirsHtml = filtered.length > visible.length
        ? '<div class="flex justify-center">' +
            '<button type="button" data-load-more-dirs="1" class="px-gutter-md py-gutter-xs rounded border border-dashed border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary hover:bg-light-primary-tint/40 dark:hover:bg-dark-primary-tint/40 font-label text-label-md">' +
              'Показати ще (показано ' + visible.length + ' з ' + filtered.length + ')' +
            '</button>' +
          '</div>'
        : '';

      wrapEl.innerHTML =
        '<section class="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch">' +
          (cardsHtml || '<div class="lg:col-span-2 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-lg text-center font-body text-body-md">Доручень за цим фільтром не знайдено.</div>') +
        '</section>' +
        loadMoreDirsHtml;

      wrapEl.querySelectorAll('[data-dir-report]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var d = state.db.Directives.find(function (item) { return item.id === btn.getAttribute('data-dir-report'); });
          if (d) openDirectiveReportModal(d);
        });
      });

      wrapEl.querySelectorAll('[data-dir-edit]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var d = state.db.Directives.find(function (item) { return item.id === btn.getAttribute('data-dir-edit'); });
          if (d) openDirectiveModal(d);
        });
      });

      var moreBtn = wrapEl.querySelector('[data-load-more-dirs]');
      if (moreBtn) {
        moreBtn.addEventListener('click', function () {
          f.dirsLimit = limit + 50;
          renderDirsBodyOnly(wrapEl);
        });
      }
    }

    renderDirsBodyOnly(dirsWrap);

    container.querySelectorAll('[data-dir-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        f.dirTab = btn.getAttribute('data-dir-tab');
        f.dirsLimit = 50;
        renderCurrentView();
      });
    });

    var dirSearch = document.getElementById('dir-search');
    dirSearch.addEventListener('input', debounce(function () {
      f.dirSearch = dirSearch.value;
      f.dirsLimit = 50;
      renderDirsBodyOnly(dirsWrap);
    }, 180));

    document.getElementById('dir-export-btn').addEventListener('click', openExportModal);
    var newBtn = document.getElementById('dir-new-btn');
    if (newBtn) newBtn.addEventListener('click', function () { openDirectiveModal(null); });
  }

  function openDirectiveReportModal(dir) {
    var html =
      '<form id="dir-rep-form" class="flex flex-col gap-gutter-md">' +
        '<div><p class="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(dir.askod_ref) + '</p><p class="font-title text-title-md mt-0.5">' + esc(dir.summary) + '</p></div>' +
        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="r-dir-status">Статус</label>' +
          '<select id="r-dir-status" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
            CFG.DIRECTIVE_STATUSES.map(function (st) { return '<option value="' + esc(st) + '"' + (dir.status === st ? ' selected' : '') + '>' + esc(st) + '</option>'; }).join('') +
          '</select>' +
        '</div>' +
        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="r-dir-res">Результат виконання / № відповіді АСКОД</label>' +
          '<textarea id="r-dir-res" rows="3" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' + esc(dir.result_text || '') + '</textarea>' +
        '</div>' +
        '<div class="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<button type="button" id="r-dir-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
          '<button type="submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">Зберегти</button>' +
        '</div>' +
      '</form>';

    openModal('Звіт по дорученню керівництва', html);
    document.getElementById('r-dir-cancel').addEventListener('click', closeModal);
    guardFormSubmit(document.getElementById('dir-rep-form'), function (e) {
      e.preventDefault();
      dir.status = document.getElementById('r-dir-status').value;
      dir.result_text = document.getElementById('r-dir-res').value.trim();
      saveDbToCache();
      syncMutationToCloud('update', 'Directives', { record: dir });
      closeModal();
      renderCurrentView();
      showToast('Доручення оновлено', 'safe');
    });
  }

  function openDirectiveModal(existing) {
    var isEdit = Boolean(existing);
    var rec = Object.assign({
      id: '',
      initiator: CFG.DIRECTIVE_INITIATORS[1],
      askod_ref: '',
      summary: '',
      bureau_id: 'B4',
      assignee_id: 'S05',
      intermediate_date: shiftIsoDate(todayIso(), 1),
      deadline: shiftIsoDate(todayIso(), 3),
      deadline_time: '',
      status: 'Нове',
      result_text: ''
    }, existing || {});

    var html =
      '<form id="dir-edit-form" class="flex flex-col gap-gutter-md">' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="e-dir-init">Ініціатор *</label>' +
            '<select id="e-dir-init" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              CFG.DIRECTIVE_INITIATORS.map(function (i) { return '<option value="' + esc(i) + '"' + (rec.initiator === i ? ' selected' : '') + '>' + esc(i) + '</option>'; }).join('') +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="e-dir-askod">Реєстрація АСКОД / Протокол</label>' +
            '<input id="e-dir-askod" type="text" value="' + esc(rec.askod_ref) + '" placeholder="АСКОД № ..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
          '</div>' +
        '</div>' +
        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="e-dir-summary">Зміст доручення *</label>' +
          '<textarea id="e-dir-summary" required rows="3" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' + esc(rec.summary) + '</textarea>' +
        '</div>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="e-dir-bureau">Підрозділ *</label>' +
            '<select id="e-dir-bureau" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              buildUnitSelectOptions(rec.bureau_id) +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-md" for="e-dir-assignee">Відповідальний виконавець *</label>' +
            '<select id="e-dir-assignee" required class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
              buildUnitStaffOptions(rec.bureau_id, rec.assignee_id) +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="e-dir-inter">Проміжний строк</label><input id="e-dir-inter" type="date" value="' + esc(rec.intermediate_date || '') + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md"></div>' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="e-dir-dead">Фінальний строк *</label><input id="e-dir-dead" type="date" required value="' + esc(rec.deadline) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md"></div>' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="e-dir-dead-time">До години</label><input id="e-dir-dead-time" type="time" value="' + esc(rec.deadline_time || '') + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md"></div>' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="e-dir-status">Статус</label><select id="e-dir-status" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
            CFG.DIRECTIVE_STATUSES.map(function (st) { return '<option value="' + esc(st) + '"' + (rec.status === st ? ' selected' : '') + '>' + esc(st) + '</option>'; }).join('') +
          '</select></div>' +
        '</div>' +
        '<div class="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          (isEdit ? '<button type="button" id="e-dir-del" class="px-gutter-md py-gutter-xs rounded border border-light-critical text-light-critical font-label text-label-md">Видалити</button>' : '<span></span>') +
          '<div class="flex gap-gutter-sm">' +
            '<button type="button" id="e-dir-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
            '<button type="submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">Зберегти</button>' +
          '</div>' +
        '</div>' +
      '</form>';

    openModal(isEdit ? 'Редагувати доручення' : 'Нове доручення керівництва', html);
    document.getElementById('e-dir-cancel').addEventListener('click', closeModal);
    var dirBureauSel = document.getElementById('e-dir-bureau');
    var dirAssigneeSel = document.getElementById('e-dir-assignee');
    dirBureauSel.addEventListener('change', function () {
      dirAssigneeSel.innerHTML = buildUnitStaffOptions(dirBureauSel.value, '');
    });
    var delBtn = document.getElementById('e-dir-del');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        state.db.Directives = state.db.Directives.filter(function (d) { return d.id !== rec.id; });
        saveDbToCache();
        syncMutationToCloud('delete', 'Directives', { id: rec.id });
        closeModal();
        renderCurrentView();
        showToast('Доручення видалено', 'safe');
      });
    }
    guardFormSubmit(document.getElementById('dir-edit-form'), function (e) {
      e.preventDefault();
      if (!dirAssigneeSel.value) {
        showToast('У вибраному підрозділі відсутні активні працівники', 'warning');
        return;
      }
      var saved = {
        id: isEdit ? rec.id : genId('DIR'),
        created_at: isEdit ? rec.created_at : new Date().toISOString().slice(0, 19),
        initiator: document.getElementById('e-dir-init').value,
        askod_ref: document.getElementById('e-dir-askod').value.trim(),
        summary: document.getElementById('e-dir-summary').value.trim(),
        bureau_id: document.getElementById('e-dir-bureau').value,
        assignee_id: document.getElementById('e-dir-assignee').value,
        intermediate_date: document.getElementById('e-dir-inter').value,
        deadline: document.getElementById('e-dir-dead').value,
        deadline_time: document.getElementById('e-dir-dead-time').value,
        status: document.getElementById('e-dir-status').value,
        result_text: rec.result_text || ''
      };
      if (isEdit) {
        var idx = state.db.Directives.findIndex(function (d) { return d.id === rec.id; });
        if (idx !== -1) state.db.Directives[idx] = saved;
        syncMutationToCloud('update', 'Directives', { record: saved });
      } else {
        state.db.Directives.unshift(saved);
        syncMutationToCloud('create', 'Directives', { record: saved });
      }
      recalculateDeadlines(false);
      saveDbToCache();
      closeModal();
      renderCurrentView();
      showToast('Доручення збережено', 'safe');
    });
  }

  // ==================== МОДУЛЬ 5: ТАБЕЛЬ І АДМІНІСТРУВАННЯ ====================
  function renderAdminView(container) {
    var scale = state.filters.availScale || 'week';
    var anchor = state.filters.availAnchorDate || state.filters.availWeekStart || todayIso();
    var showWeekend = Boolean(state.filters.availShowWeekend);
    var dayLabels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

    function pad2(n) { return n < 10 ? '0' + n : String(n); }
    function toIsoLocal(dt) { return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()); }

    var rangeStart, rangeEnd;
    if (scale === 'week') {
      rangeStart = getWeekMondayIso(anchor);
      rangeEnd = shiftIsoDate(rangeStart, 6);
    } else if (scale === 'month') {
      var mParts = anchor.split('-').map(Number);
      rangeStart = toIsoLocal(new Date(mParts[0], mParts[1] - 1, 1));
      rangeEnd = toIsoLocal(new Date(mParts[0], mParts[1], 0));
    } else if (scale === 'quarter') {
      var qParts = anchor.split('-').map(Number);
      var qStartMonth = Math.floor((qParts[1] - 1) / 3) * 3;
      rangeStart = toIsoLocal(new Date(qParts[0], qStartMonth, 1));
      rangeEnd = toIsoLocal(new Date(qParts[0], qStartMonth + 3, 0));
    } else {
      var tNow = todayIso();
      var tParts = tNow.split('-').map(Number);
      rangeStart = state.filters.availCustomFrom || toIsoLocal(new Date(tParts[0], tParts[1] - 1, 1));
      rangeEnd = state.filters.availCustomTo || toIsoLocal(new Date(tParts[0], tParts[1], 0));
      if (rangeStart > rangeEnd) { var tmpR = rangeStart; rangeStart = rangeEnd; rangeEnd = tmpR; }
    }

    var weekDates = [];
    var sParts = rangeStart.split('-').map(Number);
    var eParts = rangeEnd.split('-').map(Number);
    var curDt = new Date(sParts[0], sParts[1] - 1, sParts[2]);
    var endDt = new Date(eParts[0], eParts[1] - 1, eParts[2]);
    var maxLoop = 0;
    while (curDt <= endDt && maxLoop < 125) {
      var dowJs = curDt.getDay(); // 0=Sun..6=Sat
      var dowIdx = dowJs === 0 ? 6 : (dowJs - 1); // 0=Mon..6=Sun
      if (showWeekend || dowIdx < 5) {
        weekDates.push({ iso: toIsoLocal(curDt), dowIdx: dowIdx, dayNum: curDt.getDate() });
      }
      curDt.setDate(curDt.getDate() + 1);
      maxLoop++;
    }
    if (!weekDates.length) {
      weekDates.push({ iso: rangeStart, dowIdx: 0, dayNum: Number(rangeStart.slice(8, 10)) });
    }

    var compactMode = weekDates.length > 7;
    function getCompactAvailCode(status) {
      if (status === 'На робочому місці') return '·';
      if (status === 'Чергування 0 800') return '0800';
      if (status === 'Виїзний прийом') return 'ВП';
      if (status === 'Правопросвітництво') return 'ПР';
      if (status === 'Навчання') return 'НВ';
      if (status === 'Відпустка') return 'В';
      if (status === 'Лікарняний') return 'Л';
      if (status === 'Відрядження') return 'К';
      return '•';
    }

    var today = todayIso();
    var availRowsHtml = state.db.Staff.filter(function (s) { return s.is_active !== false; }).map(function (s) {
      var editable = canEditAvailability(s);
      var nonOfficeDays = 0;
      var cells = weekDates.map(function (dObj) {
        var avRec = getAvailabilityRecord(s.id, dObj.iso);
        var st = avRec ? avRec.status : 'На робочому місці';
        if (st !== 'На робочому місці') nonOfficeDays++;
        var fullLabel = formatAvailabilityLabel(avRec);
        var cellText = compactMode ? getCompactAvailCode(st) : fullLabel;
        return '<td class="' + (compactMode ? 'px-0.5 py-gutter-xs' : 'px-gutter-xs py-gutter-sm') + ' text-center">' +
          '<button type="button" aria-label="' + esc(shortName(s.full_name) + ', ' + formatUaShortDate(dObj.iso) + ': ' + fullLabel) + '" title="' + esc(formatUaShortDate(dObj.iso) + ' — ' + fullLabel) + '" ' + (editable ? ('data-edit-avail="' + esc(s.id) + '|' + esc(dObj.iso) + '"') : 'disabled') + ' class="' + (compactMode ? 'min-w-[26px] min-h-[28px] px-1 py-0.5 text-[11px]' : 'px-2 py-1 text-[11px]') + ' rounded-full font-label ' + getAvailabilityBadgeClass(st) + (editable ? ' hover:opacity-85 cursor-pointer' : ' cursor-default') + '">' + esc(cellText) + '</button>' +
        '</td>';
      }).join('');

      var ahActive = !isPermanentAdmin(s) && isActingHeadActive(s, today);
      var ahLabel = !isPermanentAdmin(s) ? formatActingHeadShort(s) : '';
      var ahBadge = isPermanentAdmin(s)
        ? '<span class="px-1.5 py-0.5 rounded bg-light-surface-variant dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline font-label text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Керівництво</span>'
        : (ahLabel
            ? '<span class="px-1.5 py-0.5 rounded font-label text-[10px] ' + (ahActive ? 'bg-light-primary-tint dark:bg-dark-primary-tint border border-light-primary dark:border-dark-primary text-light-on-primary-tint dark:text-dark-on-primary-tint' : 'bg-light-warning-container dark:bg-dark-warning-container border border-light-warning dark:border-dark-warning text-light-on-warning-container dark:text-dark-on-warning-container') + '">' + esc(ahLabel) + '</span>'
            : '');
      var ahBtn = (isAdmin() && !isPermanentAdmin(s))
        ? '<button type="button" data-acting-head="' + esc(s.id) + '" title="Призначити або зняти В.о. начальника відділу" class="px-1.5 py-0.5 rounded border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary font-label text-[10px] text-light-on-surface dark:text-dark-on-surface transition-colors">' + (ahLabel ? 'Змінити В.о.' : 'В.о.') + '</button>'
        : '';

      return '<tr>' +
        '<td class="sticky left-0 z-10 bg-light-surface dark:bg-dark-surface px-gutter-md py-gutter-sm border-r border-light-outline dark:border-dark-outline ' + (compactMode ? 'min-w-[185px]' : 'min-w-[220px]') + '">' +
          '<div class="flex items-start justify-between gap-1.5">' +
            '<div class="min-w-0">' +
              '<p class="font-title text-title-md whitespace-nowrap">' + esc(shortName(s.full_name)) + '</p>' +
              '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(getBureauShortName(s.bureau_id)) + '</p>' +
            '</div>' +
            ((ahBadge || ahBtn) ? '<div class="flex flex-col items-end gap-1 shrink-0">' + ahBadge + ahBtn + '</div>' : '') +
          '</div>' +
        '</td>' +
        '<td class="px-gutter-xs py-gutter-sm text-center font-mono text-[11px] whitespace-nowrap border-r border-light-outline dark:border-dark-outline">' + (nonOfficeDays > 0 ? '<span class="px-1.5 py-0.5 rounded bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container">' + nonOfficeDays + ' дн.</span>' : '—') + '</td>' +
        cells +
      '</tr>';
    }).join('');
    var bureausAdminHtml = state.db.Bureaus.map(function (b) {
      var actSt = getBureauActivityStatus(b, today, null);
      var scheduleInfo = (b.inactive_from_date)
        ? ('Запланована неактивність: ' + formatUaShortDate(b.inactive_from_date) +
          (b.inactive_to_date && b.inactive_to_date !== b.inactive_from_date ? (' – ' + formatUaShortDate(b.inactive_to_date)) : '') +
          (b.inactive_time_from && b.inactive_time_to ? (' · ' + b.inactive_time_from + '–' + b.inactive_time_to) : ' · весь день'))
        : '';
      return '<div class="p-gutter-sm rounded border border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-gutter-sm">' +
        '<div class="min-w-0 flex-1">' +
          '<div class="flex flex-wrap items-center gap-2">' +
            '<p class="font-title text-title-md">' + esc(b.name) + '</p>' +
            (!actSt.active ? '<span class="px-2 py-0.5 rounded-full bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-[11px]">' + esc(actSt.reason || 'Неактивне') + '</span>' : '') +
          '</div>' +
          '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(b.address) + ' · <span class="font-mono">' + esc(b.phone) + '</span></p>' +
          '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Для листування: ' + esc(b.mail_address || 'не вказано') + '</p>' +
          '<p class="font-body text-body-sm text-light-primary dark:text-dark-primary">Укриття: ' + esc(b.shelter_address || 'не вказано') + '</p>' +
          (scheduleInfo ? '<p class="font-body text-body-sm text-light-warning dark:text-dark-warning">' + esc(scheduleInfo) + '</p>' : '') +
        '</div>' +
        ((isAdmin() || (isBureauHead() && b.id === state.currentUser.bureau_id))
          ? '<button type="button" data-edit-bureau="' + esc(b.id) + '" class="px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline hover:border-light-primary font-label text-label-md">Редагувати</button>'
          : '') +
      '</div>';
    }).join('');

    var staffAdminHtml = state.db.Staff.map(function (s) {
      var active = s.is_active !== false;
      var ahShort = !isPermanentAdmin(s) ? formatActingHeadShort(s) : '';
      return '<div class="p-gutter-sm rounded border border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-2 ' + (active ? '' : 'opacity-65') + '">' +
        '<div class="min-w-0 flex-1">' +
          '<div class="flex flex-wrap items-center gap-1.5">' +
            '<p class="font-title text-label-lg">' + esc(s.full_name) + '</p>' +
            '<span class="px-1.5 py-0.5 rounded-full font-label text-[10px] ' + (active ? 'bg-light-safe-container dark:bg-dark-safe-container text-light-on-safe-container dark:text-dark-on-safe-container' : 'bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container') + '">' + (active ? esc(s.role) : 'Деактивовано') + '</span>' +
            (ahShort ? '<span class="px-1.5 py-0.5 rounded-full font-label text-[10px] bg-light-primary-tint dark:bg-dark-primary-tint border border-light-primary dark:border-dark-primary text-light-on-primary-tint dark:text-dark-on-primary-tint">' + esc(ahShort) + '</span>' : '') +
          '</div>' +
          '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(s.position || s.short_position || '') + ' · ' + esc(getBureauShortName(s.bureau_id)) + '</p>' +
          '<p class="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(s.email || 'без email') + (s.phone ? (' · ' + esc(s.phone)) : '') + '</p>' +
        '</div>' +
        (isAdmin()
          ? '<div class="flex flex-wrap items-center gap-1">' +
              (!isPermanentAdmin(s) && active ? '<button type="button" data-acting-head="' + esc(s.id) + '" class="px-2 py-1 rounded border border-light-primary/60 dark:border-dark-primary/60 text-light-primary dark:text-dark-primary font-label text-label-sm">В.о.</button>' : '') +
              '<button type="button" data-edit-staff="' + esc(s.id) + '" class="px-2 py-1 rounded border border-light-outline dark:border-dark-outline hover:border-light-primary font-label text-label-sm">Змінити</button>' +
              '<button type="button" data-reset-pin="' + esc(s.id) + '" class="px-2 py-1 rounded border border-light-outline dark:border-dark-outline text-light-warning dark:text-dark-warning font-label text-label-sm" title="Скинути PIN на 1111">PIN 1111</button>' +
            '</div>'
          : '') +
      '</div>';
    }).join('');

    var staffTgHtml = state.db.Staff.map(function (s) {
      var canGenCode = Boolean(getApiUrl()) && (isAdmin() || (state.currentUser && s.id === state.currentUser.id));
      return '<div class="py-1.5 flex flex-wrap items-center justify-between gap-2 border-b border-light-outline dark:border-dark-outline last:border-b-0">' +
        '<div class="min-w-0"><p class="font-title text-label-lg truncate">' + esc(shortName(s.full_name)) + ' <span class="text-light-on-surface-variant dark:text-dark-on-surface-variant font-normal">(' + esc(s.role) + ')</span></p><p class="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(s.email) + '</p></div>' +
        '<div class="flex flex-wrap items-center gap-1.5">' +
          (canGenCode ? '<button type="button" data-tg-code="' + esc(s.id) + '" class="px-2 py-1 rounded border border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-label text-label-sm">Код для бота</button>' : '') +
          (isAdmin()
            ? '<input type="text" data-tg-input="' + esc(s.id) + '" value="' + esc(s.telegram_chat_id || '') + '" placeholder="Chat ID" class="w-28 rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-2 py-1 font-mono text-[12px]"><button type="button" data-tg-save="' + esc(s.id) + '" class="px-2 py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm">OK</button>'
            : '<span class="font-mono text-mono-md">' + esc(s.telegram_chat_id || 'не прив\'язано') + '</span>') +
        '</div>' +
      '</div>';
    }).join('');

    function buildAuditRowsHtml() {
      var entFilter = state.filters.auditEntity || 'ALL';
      var q = (state.filters.auditSearch || '').trim().toLowerCase();
      var logs = (state.db.AuditLog || []).filter(function (row) {
        var rowEnt = row.entity || row.entity_type || '';
        if (entFilter !== 'ALL' && rowEnt !== entFilter) return false;
        if (q) {
          var hay = ((row.actor_name || '') + ' ' + (row.action || '') + ' ' + rowEnt + ' ' + (row.summary || '')).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      }).slice(0, 100);
      if (!logs.length) {
        return '<tr><td colspan="5" class="p-gutter-md text-center text-light-on-surface-variant dark:text-dark-on-surface-variant font-body text-body-sm">Записів журналу не знайдено</td></tr>';
      }
      return logs.map(function (row) {
        var rowEnt = row.entity || row.entity_type || '';
        return '<tr>' +
          '<td class="px-gutter-sm py-gutter-xs font-mono text-[12px] whitespace-nowrap">' + esc(String(row.created_at || '').replace('T', ' ').slice(0, 16)) + '</td>' +
          '<td class="px-gutter-sm py-gutter-xs font-body text-body-sm">' + esc(row.actor_name || 'Система') + '</td>' +
          '<td class="px-gutter-sm py-gutter-xs font-mono text-[11px]">' + esc(row.action || '') + '</td>' +
          '<td class="px-gutter-sm py-gutter-xs font-label text-label-sm">' + esc(rowEnt) + '</td>' +
          '<td class="px-gutter-sm py-gutter-xs font-body text-body-sm">' + esc(row.summary || '') + '</td>' +
        '</tr>';
      }).join('');
    }

    var auditEntities = ['ALL', 'Appointments', 'Tasks', 'Directives', 'Availability', 'Staff', 'Bureaus', 'Auth', 'Backup'];
    var auditSectionHtml = (isAdmin() || isBureauHead())
      ? '<section aria-label="Журнал дій" class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md overflow-hidden">' +
          '<div class="p-gutter-md border-b border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-gutter-sm">' +
            '<div>' +
              '<h2 class="font-headline text-title-lg">Журнал дій (Audit Log)</h2>' +
              '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Останні 100 подій у системі: зміни статусів, входи, табель, бекапи</p>' +
            '</div>' +
            '<div class="flex flex-wrap items-center gap-gutter-xs">' +
              '<select id="adm-audit-entity" aria-label="Фільтр журналу за розділом" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant pl-gutter-sm pr-8 py-1 font-label text-label-sm">' +
                auditEntities.map(function (en) {
                  return '<option value="' + esc(en) + '"' + ((state.filters.auditEntity || 'ALL') === en ? ' selected' : '') + '>' + (en === 'ALL' ? 'Всі розділи' : esc(en)) + '</option>';
                }).join('') +
              '</select>' +
              '<input id="adm-audit-search" type="search" value="' + esc(state.filters.auditSearch || '') + '" placeholder="Пошук у журналі..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-1 font-body text-body-sm">' +
            '</div>' +
          '</div>' +
          '<div class="overflow-x-auto max-h-96">' +
            '<table class="min-w-[780px] w-full text-left border-collapse">' +
              '<thead class="bg-light-surface-variant dark:bg-dark-surface-variant font-label text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">' +
                '<tr><th class="px-gutter-sm py-2">Час</th><th class="px-gutter-sm py-2">Працівник</th><th class="px-gutter-sm py-2">Дія</th><th class="px-gutter-sm py-2">Розділ</th><th class="px-gutter-sm py-2">Опис</th></tr>' +
              '</thead>' +
              '<tbody id="adm-audit-tbody" class="divide-y divide-light-outline dark:divide-dark-outline">' + buildAuditRowsHtml() + '</tbody>' +
            '</table>' +
          '</div>' +
        '</section>'
      : '';

    var avScales = [
      { id: 'week', label: 'Тиждень' },
      { id: 'month', label: 'Місяць' },
      { id: 'quarter', label: 'Квартал' },
      { id: 'custom', label: 'Період' }
    ];
    var currBtnLabel = scale === 'week' ? 'Поточний тиждень' : (scale === 'month' ? 'Поточний місяць' : 'Поточний квартал');

    container.innerHTML =
      '<!-- Матриця табеля присутності та чергувань -->' +
      '<section aria-label="Матриця присутності та чергувань" class="min-w-0 max-w-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md overflow-hidden">' +
        '<div class="p-gutter-md border-b border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">' +
          '<div class="flex flex-wrap items-center justify-between gap-gutter-sm">' +
            '<div>' +
              '<h2 class="font-headline text-title-lg">Табель присутності та чергувань (' + formatUaShortDate(rangeStart) + ' – ' + formatUaShortDate(rangeEnd) + ')</h2>' +
              '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Статуси «Відпустка», «Лікарняний», «Відрядження», «Виїзний прийом», «Правопросвітництво», «Навчання» блокують запис у відповідний час; якщо в бюро 1 юрист — підрозділ стає неактивним на період його відсутності</p>' +
            '</div>' +
            '<div class="flex flex-wrap items-center gap-gutter-xs">' +
              avScales.map(function (sc) {
                var active = scale === sc.id;
                return '<button type="button" data-av-scale="' + sc.id + '" class="px-gutter-sm py-1 rounded border font-label text-label-md ' + (active ? 'border-light-primary bg-light-primary text-light-on-primary dark:border-dark-primary dark:bg-dark-primary dark:text-dark-on-primary' : 'border-light-outline dark:border-dark-outline') + '">' + esc(sc.label) + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<div class="flex flex-wrap items-center justify-between gap-gutter-xs">' +
            '<button type="button" id="av-toggle-weekend" class="px-gutter-sm py-1 rounded border font-label text-label-md ' + (showWeekend ? 'border-light-primary bg-light-primary text-light-on-primary dark:border-dark-primary dark:bg-dark-primary dark:text-dark-on-primary' : 'border-light-outline dark:border-dark-outline') + '">Вихідні (Сб–Нд)</button>' +
            (scale === 'custom'
              ? '<div class="flex flex-wrap items-center gap-gutter-xs">' +
                  '<input id="av-custom-from" type="date" value="' + esc(rangeStart) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-1 font-mono text-mono-md">' +
                  '<span class="font-body text-body-sm">—</span>' +
                  '<input id="av-custom-to" type="date" value="' + esc(rangeEnd) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-1 font-mono text-mono-md">' +
                '</div>'
              : '<div class="flex items-center gap-gutter-xs">' +
                  '<button type="button" id="av-prev-period" aria-label="Попередній період" class="w-8 h-8 rounded border border-light-outline dark:border-dark-outline flex items-center justify-center"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_left</span></button>' +
                  '<button type="button" id="av-curr-period" class="px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-md">' + currBtnLabel + '</button>' +
                  '<button type="button" id="av-next-period" aria-label="Наступний період" class="w-8 h-8 rounded border border-light-outline dark:border-dark-outline flex items-center justify-center"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_right</span></button>' +
                '</div>') +
          '</div>' +
        '</div>' +
        '<div class="overflow-x-auto max-w-full">' +
          '<table class="min-w-full w-full text-left border-collapse">' +
            '<thead class="bg-light-surface-variant dark:bg-dark-surface-variant border-b border-light-outline dark:border-dark-outline">' +
              '<tr>' +
                '<th scope="col" class="sticky left-0 z-10 bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-md py-gutter-sm font-label text-label-md border-r border-light-outline dark:border-dark-outline ' + (compactMode ? 'min-w-[185px]' : 'min-w-[220px]') + '">Працівник / Бюро</th>' +
                '<th scope="col" class="px-gutter-xs py-gutter-sm font-label text-label-sm text-center border-r border-light-outline dark:border-dark-outline whitespace-nowrap">Поза місцем</th>' +
                weekDates.map(function (dObj) {
                  return '<th scope="col" class="' + (compactMode ? 'px-0.5 py-1.5 text-[11px]' : 'px-gutter-sm py-gutter-sm text-label-md') + ' font-label text-center whitespace-nowrap">' + dayLabels[dObj.dowIdx] + (compactMode ? ('<br>' + dObj.dayNum) : (' ' + formatUaDayMonth(dObj.iso))) + '</th>';
                }).join('') +
              '</tr>' +
            '</thead>' +
            '<tbody class="divide-y divide-light-outline dark:divide-dark-outline">' + availRowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
      '</section>' +

      '<section class="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-start">' +
        '<!-- Довідник бюро та Telegram -->' +
        '<div class="flex flex-col gap-gutter-md">' +
          '<article class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
            '<div class="flex items-center justify-between"><h2 class="font-headline text-title-lg">Довідник бюро</h2></div>' +
            '<div class="flex flex-col gap-gutter-sm">' + bureausAdminHtml + '</div>' +
          '</article>' +

          '<article class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
            '<h2 class="font-headline text-title-lg">Telegram Chat ID працівників</h2>' +
            '<div class="flex flex-col">' + staffTgHtml + '</div>' +
          '</article>' +
        '</div>' +

        '<!-- Штатний розпис, API та Бекапи (праворуч від Довідника бюро) -->' +
        '<div class="flex flex-col gap-gutter-md">' +
          '<article class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">' +
            '<div class="flex items-center justify-between gap-2">' +
              '<h2 class="font-headline text-title-lg">Штатний розпис (персонал)</h2>' +
              (isAdmin() ? '<button type="button" id="adm-new-staff" class="px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">+ Додати працівника</button>' : '') +
            '</div>' +
            '<div class="flex flex-col gap-gutter-sm">' + staffAdminHtml + '</div>' +
          '</article>' +

          '<article class="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm">' +
            '<h2 class="font-headline text-title-lg">Підключення API, Бекап та Звіти</h2>' +
            '<label for="adm-api-url" class="font-label text-label-md">API endpoint (за замовчуванням /api через Cloudflare Worker + D1)</label>' +
            '<div class="flex gap-gutter-xs">' +
              '<input id="adm-api-url" type="text" value="' + esc(getApiUrl()) + '" placeholder="/api або https://script.google.com/macros/s/.../exec" class="flex-1 rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
              '<button type="button" id="adm-save-api" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">Зберегти</button>' +
            '</div>' +
            '<div class="flex flex-wrap gap-gutter-sm pt-gutter-xs">' +
              (isAdmin() ? '<button type="button" id="adm-backup-sheets" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-label text-label-md"><span class="material-symbols-outlined text-[16px]" aria-hidden="true">cloud_upload</span>Бекап у Google Таблицю зараз</button>' : '') +
              '<button type="button" id="adm-export-reports" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-md"><span class="material-symbols-outlined text-[16px]" aria-hidden="true">download</span>Експорт звітів (.xlsx / .csv)</button>' +
              '<button type="button" id="adm-reset-demo" class="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline text-light-warning dark:text-dark-warning font-label text-label-md"><span class="material-symbols-outlined text-[16px]" aria-hidden="true">restart_alt</span>Скинути локальний кеш</button>' +
            '</div>' +
          '</article>' +
        '</div>' +
      '</section>' +
      auditSectionHtml;

    container.querySelectorAll('[data-av-scale]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filters.availScale = btn.getAttribute('data-av-scale');
        if (state.filters.availScale === 'custom' && !state.filters.availCustomFrom) {
          state.filters.availCustomFrom = rangeStart;
          state.filters.availCustomTo = rangeEnd;
        }
        renderCurrentView();
      });
    });

    document.getElementById('av-toggle-weekend').addEventListener('click', function () {
      state.filters.availShowWeekend = !state.filters.availShowWeekend;
      renderCurrentView();
    });

    var avCustomFrom = document.getElementById('av-custom-from');
    var avCustomTo = document.getElementById('av-custom-to');
    if (avCustomFrom) {
      avCustomFrom.addEventListener('change', function () {
        state.filters.availCustomFrom = avCustomFrom.value;
        renderCurrentView();
      });
    }
    if (avCustomTo) {
      avCustomTo.addEventListener('change', function () {
        state.filters.availCustomTo = avCustomTo.value;
        renderCurrentView();
      });
    }

    var avPrev = document.getElementById('av-prev-period');
    var avCurr = document.getElementById('av-curr-period');
    var avNext = document.getElementById('av-next-period');
    if (avPrev) {
      avPrev.addEventListener('click', function () {
        if (scale === 'week') state.filters.availAnchorDate = shiftIsoDate(anchor, -7);
        else if (scale === 'month') state.filters.availAnchorDate = shiftIsoMonths(anchor, -1);
        else state.filters.availAnchorDate = shiftIsoMonths(anchor, -3);
        state.filters.availWeekStart = getWeekMondayIso(state.filters.availAnchorDate);
        renderCurrentView();
      });
    }
    if (avCurr) {
      avCurr.addEventListener('click', function () {
        state.filters.availAnchorDate = todayIso();
        state.filters.availWeekStart = getWeekMondayIso(todayIso());
        renderCurrentView();
      });
    }
    if (avNext) {
      avNext.addEventListener('click', function () {
        if (scale === 'week') state.filters.availAnchorDate = shiftIsoDate(anchor, 7);
        else if (scale === 'month') state.filters.availAnchorDate = shiftIsoMonths(anchor, 1);
        else state.filters.availAnchorDate = shiftIsoMonths(anchor, 3);
        state.filters.availWeekStart = getWeekMondayIso(state.filters.availAnchorDate);
        renderCurrentView();
      });
    }

    container.querySelectorAll('[data-edit-avail]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var parts = btn.getAttribute('data-edit-avail').split('|');
        openAvailabilityModal(parts[0], parts[1]);
      });
    });

    container.querySelectorAll('[data-acting-head]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openActingHeadModal(btn.getAttribute('data-acting-head'));
      });
    });

    container.querySelectorAll('[data-edit-bureau]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var b = getBureauById(btn.getAttribute('data-edit-bureau'));
        if (b) openBureauModal(b);
      });
    });

    var newStaffBtn = document.getElementById('adm-new-staff');
    if (newStaffBtn) newStaffBtn.addEventListener('click', function () { openStaffModal(null); });

    container.querySelectorAll('[data-edit-staff]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var st = getStaffById(btn.getAttribute('data-edit-staff'));
        if (st) openStaffModal(st);
      });
    });

    container.querySelectorAll('[data-reset-pin]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var st = getStaffById(btn.getAttribute('data-reset-pin'));
        if (!st) return;
        if (!getApiUrl()) {
          setUserPin(st.id, '1111');
          showToast('PIN для ' + shortName(st.full_name) + ' скинуто на 1111 локально', 'safe');
          return;
        }
        postApiAction({ action: 'resetStaffPin', staffId: st.id }).then(function (res) {
          if (res && res.ok) {
            showToast('PIN для ' + shortName(st.full_name) + ' скинуто на 1111', 'safe');
            loadData(true);
          } else {
            showToast('Помилка скидання PIN: ' + ((res && res.error) || 'невідома'), 'error');
          }
        }).catch(function (err) {
          showToast('Сервер недоступний: ' + err.message, 'warning');
        });
      });
    });

    container.querySelectorAll('[data-tg-code]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sId = btn.getAttribute('data-tg-code');
        var st = getStaffById(sId);
        if (!st) return;
        btn.disabled = true;
        postApiAction({ action: 'generateTelegramBindCode', staffId: sId }).then(function (res) {
          btn.disabled = false;
          if (!res || !res.ok || !res.code) {
            showToast((res && res.error) || 'Не вдалося згенерувати код', 'error');
            return;
          }
          var cmdStr = '/start ' + res.code;
          var modalHtml =
            '<div class="flex flex-col gap-gutter-md">' +
              '<p class="font-body text-body-md">Надішліть цю команду нашому Telegram-боту протягом <strong>10 хвилин</strong> для прив\'язки профілю <strong>' + esc(st.full_name) + '</strong>:</p>' +
              '<div class="p-gutter-md rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline dark:border-dark-outline flex items-center justify-between gap-2">' +
                '<code id="tg-bind-cmd-text" class="font-mono text-title-lg select-all">' + esc(cmdStr) + '</code>' +
                '<button type="button" id="tg-bind-copy-btn" class="px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md">Копіювати</button>' +
              '</div>' +
              '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Код є одноразовим і перестане діяти після першого використання або через 10 хвилин.</p>' +
            '</div>';
          openModal('Код прив\'язки Telegram', modalHtml, 'max-w-md');
          var cpBtn = document.getElementById('tg-bind-copy-btn');
          if (cpBtn) {
            cpBtn.addEventListener('click', function () {
              if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(cmdStr).then(function () {
                  showToast('Команду скопійовано', 'safe');
                }).catch(function () {});
              }
            });
          }
        }).catch(function (err) {
          btn.disabled = false;
          showToast('Сервер недоступний: ' + err.message, 'warning');
        });
      });
    });

    container.querySelectorAll('[data-tg-save]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sId = btn.getAttribute('data-tg-save');
        var input = container.querySelector('[data-tg-input="' + sId + '"]');
        var st = getStaffById(sId);
        if (!st || !input) return;
        st.telegram_chat_id = input.value.trim();
        saveDbToCache();
        syncMutationToCloud('update', 'Staff', { record: st });
        showToast('Telegram Chat ID оновлено для ' + shortName(st.full_name), 'safe');
      });
    });

    document.getElementById('adm-save-api').addEventListener('click', function () {
      var val = document.getElementById('adm-api-url').value.trim();
      try { localStorage.setItem(CFG.STORAGE_KEYS.apiUrl, val); } catch (e) {}
      if (val) {
        loadData(false).then(function () { renderCurrentView(); });
      } else {
        state.syncMode = 'local';
        state.storageMode = 'local';
        updateSyncBadge();
        showToast('Перемкнуто на локальний режим (localStorage)', 'safe');
      }
    });

    var backupBtn = document.getElementById('adm-backup-sheets');
    if (backupBtn) {
      backupBtn.addEventListener('click', function () {
        backupBtn.disabled = true;
        backupBtn.classList.add('opacity-50');
        postApiAction({ action: 'backupToSheets' }).then(function (res) {
          backupBtn.disabled = false;
          backupBtn.classList.remove('opacity-50');
          if (res && res.ok) {
            showToast('Резервну копію збережено в Google Таблиці', 'safe');
            loadData(true);
          } else {
            showToast('Помилка бекапу: ' + ((res && res.error) || 'невідома'), 'warning');
          }
        });
      });
    }

    document.getElementById('adm-export-reports').addEventListener('click', openExportModal);
    document.getElementById('adm-reset-demo').addEventListener('click', function () {
      try { localStorage.removeItem(CFG.STORAGE_KEYS.db); } catch (e) {}
      try { localStorage.removeItem(OUTBOX_KEY); } catch (e) {}
      idbDelete(CFG.STORAGE_KEYS.db);
      state.db = global.createInitialSeedData();
      recalculateDeadlines(false);
      saveDbToCache();
      renderCurrentView();
      showToast('Локальний кеш скинуто до початкових даних Одеського відділу', 'safe');
    });

    var auditEntEl = document.getElementById('adm-audit-entity');
    var auditSearchEl = document.getElementById('adm-audit-search');
    var auditTbodyEl = document.getElementById('adm-audit-tbody');
    if (auditEntEl && auditTbodyEl) {
      auditEntEl.addEventListener('change', function () {
        state.filters.auditEntity = auditEntEl.value;
        auditTbodyEl.innerHTML = buildAuditRowsHtml();
      });
    }
    if (auditSearchEl && auditTbodyEl) {
      auditSearchEl.addEventListener('input', debounce(function () {
        state.filters.auditSearch = auditSearchEl.value;
        auditTbodyEl.innerHTML = buildAuditRowsHtml();
      }, 180));
    }
  }

  function openStaffModal(rec) {
    var isEdit = Boolean(rec && rec.id);
    var st = rec || {
      id: '',
      full_name: '',
      position: 'Головний юрист',
      short_position: 'Головний юрист',
      bureau_id: 'B4',
      email: '',
      phone: '',
      role: 'USER',
      telegram_chat_id: '',
      is_active: true
    };
    var roles = ['USER', 'BUREAU_HEAD', 'ADMIN'];
    var subOptions = '<option value="DEPT"' + (st.bureau_id === 'DEPT' ? ' selected' : '') + '>Одеський відділ (управління)</option>' +
      state.db.Bureaus.map(function (b) {
        return '<option value="' + esc(b.id) + '"' + (st.bureau_id === b.id ? ' selected' : '') + '>' + esc(b.name) + '</option>';
      }).join('');

    var html =
      '<form id="staff-modal-form" class="flex flex-col gap-gutter-sm">' +
        '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-st-name">ПІБ працівника *</label><input id="m-st-name" type="text" required value="' + esc(st.full_name) + '" placeholder="Прізвище Імʼя По батькові" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md"></div>' +
        '<div class="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-st-pos">Посада *</label><input id="m-st-pos" type="text" required value="' + esc(st.position) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md"></div>' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-st-short-pos">Скорочена посада</label><input id="m-st-short-pos" type="text" value="' + esc(st.short_position || st.position) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md"></div>' +
        '</div>' +
        '<div class="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-st-bureau">Підрозділ *</label><select id="m-st-bureau" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' + subOptions + '</select></div>' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-st-role">Роль доступу *</label><select id="m-st-role" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
            roles.map(function (rl) { return '<option value="' + rl + '"' + (st.role === rl ? ' selected' : '') + '>' + rl + '</option>'; }).join('') +
          '</select></div>' +
        '</div>' +
        '<div class="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-st-email">Email (для Cloudflare SSO)</label><input id="m-st-email" type="email" value="' + esc(st.email || '') + '" placeholder="user@legalaid.od.ua" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md"></div>' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-st-phone">Телефон</label><input id="m-st-phone" type="text" value="' + esc(st.phone || '') + '" placeholder="+380..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md"></div>' +
        '</div>' +
        '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-st-tg">Telegram Chat ID</label><input id="m-st-tg" type="text" value="' + esc(st.telegram_chat_id || '') + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md"></div>' +
        '<label class="flex items-center gap-gutter-sm font-body text-body-md cursor-pointer"><input id="m-st-active" type="checkbox"' + (st.is_active !== false ? ' checked' : '') + ' class="rounded"><span>Працівник активний (показувати у списках та табелі)</span></label>' +
        '<div class="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<button type="button" id="m-st-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
          '<button type="submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">' + (isEdit ? 'Зберегти зміни' : 'Додати працівника') + '</button>' +
        '</div>' +
      '</form>';

    openModal(isEdit ? ('Редагування працівника: ' + shortName(st.full_name)) : 'Новий працівник штату', html);
    document.getElementById('m-st-cancel').addEventListener('click', closeModal);
    guardFormSubmit(document.getElementById('staff-modal-form'), function (e) {
      e.preventDefault();
      var fullName = document.getElementById('m-st-name').value.trim();
      var pos = document.getElementById('m-st-pos').value.trim();
      var shortPos = document.getElementById('m-st-short-pos').value.trim() || pos;
      var saved = {
        id: isEdit ? st.id : ('S' + String(Date.now()).slice(-4)),
        full_name: fullName,
        position: pos,
        short_position: shortPos,
        bureau_id: document.getElementById('m-st-bureau').value,
        email: document.getElementById('m-st-email').value.trim(),
        phone: document.getElementById('m-st-phone').value.trim(),
        role: document.getElementById('m-st-role').value,
        telegram_chat_id: document.getElementById('m-st-tg').value.trim(),
        is_active: document.getElementById('m-st-active').checked
      };
      if (isEdit) {
        var idx = state.db.Staff.findIndex(function (x) { return x.id === st.id; });
        if (idx !== -1) state.db.Staff[idx] = Object.assign({}, state.db.Staff[idx], saved);
        syncMutationToCloud('update', 'Staff', { record: saved });
      } else {
        state.db.Staff.push(saved);
        syncMutationToCloud('create', 'Staff', { record: saved });
      }
      saveDbToCache();
      closeModal();
      renderCurrentView();
      showToast((isEdit ? 'Оновлено працівника: ' : 'Додано працівника: ') + shortName(saved.full_name), 'safe');
    });
  }

  function openActingHeadModal(staffId) {
    var st = getStaffById(staffId);
    if (!st) return;
    var today = todayIso();
    var mode = st.acting_head_mode || '';
    var dFrom = st.acting_head_from || today;
    var dTo = st.acting_head_to || shiftIsoDate(today, 7);

    var html =
      '<form id="acting-head-form" class="flex flex-col gap-gutter-md">' +
        '<div>' +
          '<p class="font-title text-title-md">' + esc(st.full_name) + '</p>' +
          '<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + esc(st.short_position || st.position) + ' · ' + esc(getBureauShortName(st.bureau_id)) + '</p>' +
        '</div>' +
        '<p class="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">На період виконання обов\'язків працівник отримує повні повноваження начальника відділу (усі 6 бюро, Командний центр, табель, штат, доручення та Telegram-зведення).</p>' +
        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="flex items-center gap-2 p-gutter-sm rounded border border-light-outline dark:border-dark-outline cursor-pointer">' +
            '<input type="radio" name="ah-mode" value=""' + (mode === '' ? ' checked' : '') + ' class="text-light-primary dark:text-dark-primary">' +
            '<span class="font-body text-body-md">Звичайні повноваження (без В.о.)</span>' +
          '</label>' +
          '<label class="flex items-center gap-2 p-gutter-sm rounded border border-light-outline dark:border-dark-outline cursor-pointer">' +
            '<input type="radio" name="ah-mode" value="term"' + (mode === 'term' ? ' checked' : '') + ' class="text-light-primary dark:text-dark-primary">' +
            '<span class="font-body text-body-md">Виконуючий обов\'язки на визначений строк</span>' +
          '</label>' +
          '<label class="flex items-center gap-2 p-gutter-sm rounded border border-light-outline dark:border-dark-outline cursor-pointer">' +
            '<input type="radio" name="ah-mode" value="permanent"' + (mode === 'permanent' ? ' checked' : '') + ' class="text-light-primary dark:text-dark-primary">' +
            '<span class="font-body text-body-md">Постійно виконуючий обов\'язки (безстроково)</span>' +
          '</label>' +
        '</div>' +
        '<div id="ah-dates-wrap" class="' + (mode === 'term' ? '' : 'hidden ') + 'grid grid-cols-2 gap-gutter-sm p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant">' +
          '<div class="flex flex-col gap-1">' +
            '<label class="font-label text-label-sm" for="m-ah-from">Дата початку *</label>' +
            '<input id="m-ah-from" type="date" value="' + esc(dFrom) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-1 font-mono text-mono-md">' +
          '</div>' +
          '<div class="flex flex-col gap-1">' +
            '<label class="font-label text-label-sm" for="m-ah-to">Дата завершення *</label>' +
            '<input id="m-ah-to" type="date" value="' + esc(dTo) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-1 font-mono text-mono-md">' +
          '</div>' +
        '</div>' +
        '<div class="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<button type="button" id="m-ah-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
          '<button type="submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">Зберегти</button>' +
        '</div>' +
      '</form>';

    openModal('Повноваження В.о. начальника відділу', html, 'max-w-md');
    document.getElementById('m-ah-cancel').addEventListener('click', closeModal);
    var formEl = document.getElementById('acting-head-form');
    var datesWrap = document.getElementById('ah-dates-wrap');
    formEl.querySelectorAll('input[name="ah-mode"]').forEach(function (r) {
      r.addEventListener('change', function () {
        datesWrap.classList.toggle('hidden', r.value !== 'term');
      });
    });

    guardFormSubmit(formEl, function (e) {
      e.preventDefault();
      var chosen = formEl.querySelector('input[name="ah-mode"]:checked');
      var nextMode = chosen ? chosen.value : '';
      var nextFrom = nextMode === 'term' ? document.getElementById('m-ah-from').value : '';
      var nextTo = nextMode === 'term' ? document.getElementById('m-ah-to').value : '';
      if (nextMode === 'term' && (!nextFrom || !nextTo || nextFrom > nextTo)) {
        showToast('Дата початку має бути не пізніше дати завершення', 'warning');
        return;
      }

      function applyLocalActingHead(serverStaff) {
        var patch = serverStaff
          ? serverStaff
          : {
              acting_head_mode: nextMode,
              acting_head_from: nextFrom,
              acting_head_to: nextTo
            };
        st.acting_head_mode = String(patch.acting_head_mode || '');
        st.acting_head_from = String(patch.acting_head_from || '');
        st.acting_head_to = String(patch.acting_head_to || '');
        if (state.currentUser && state.currentUser.id === st.id) {
          state.currentUser = st;
          updateUserProfileChrome();
        }
        saveDbToCache();
        closeModal();
        renderCurrentView();
        var msg = st.acting_head_mode === 'permanent'
          ? ('Призначено постійним В.о.: ' + shortName(st.full_name))
          : (st.acting_head_mode === 'term'
              ? ('Призначено В.о. (' + formatUaShortDate(nextFrom) + '–' + formatUaShortDate(nextTo) + '): ' + shortName(st.full_name))
              : ('Знято повноваження В.о.: ' + shortName(st.full_name)));
        showToast(msg, 'safe');
      }

      if (!getApiUrl()) {
        applyLocalActingHead(null);
        return;
      }

      return postApiAction({
        action: 'setActingHead',
        staffId: st.id,
        mode: nextMode,
        date_from: nextFrom,
        date_to: nextTo
      }).then(function (res) {
        if (res && res.ok) {
          applyLocalActingHead(res.staff || null);
          return;
        }
        if (res && res.offline) {
          applyLocalActingHead(null);
          return;
        }
        showToast((res && res.error) || 'Не вдалося оновити повноваження В.о.', 'error');
      }).catch(function (err) {
        showToast('Сервер недоступний: ' + err.message, 'warning');
      });
    });
  }

  function openAvailabilityModal(staffId, dateIso) {
    var st = getStaffById(staffId);
    var rec = getAvailabilityRecord(staffId, dateIso);
    var currentStatus = rec ? rec.status : 'На робочому місці';
    var currentNote = rec ? (rec.note || '') : '';
    var currentTimeFrom = rec ? (rec.time_from || '') : '';
    var currentTimeTo = rec ? (rec.time_to || '') : '';
    var timedStatuses = CFG.TIMED_AVAILABILITY_STATUSES || ['Чергування 0 800', 'Виїзний прийом', 'Правопросвітництво', 'Навчання'];
    var showTimeInitially = timedStatuses.indexOf(currentStatus) !== -1;

    function buildTimeSelectOptions(selected) {
      return '<option value="">Весь день</option>' +
        CFG.WORK_TIME_OPTIONS.map(function (t) {
          return '<option value="' + t + '"' + (selected === t ? ' selected' : '') + '>' + t + '</option>';
        }).join('');
    }

    var html =
      '<form id="av-modal-form" class="flex flex-col gap-gutter-md">' +
        '<div><p class="font-title text-title-md">' + esc(st ? st.full_name : staffId) + '</p><p class="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Дата: ' + formatUaShortDate(dateIso) + '</p></div>' +
        '<div id="av-time-error" class="hidden p-gutter-xs rounded bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-md"></div>' +
        '<div class="grid grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-sm" for="m-av-date-from">Дата з</label>' +
            '<input id="m-av-date-from" type="date" required value="' + esc(dateIso) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-sm" for="m-av-date-to">Дата по (для діапазону)</label>' +
            '<input id="m-av-date-to" type="date" required value="' + esc(dateIso) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
          '</div>' +
        '</div>' +
        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="m-av-status">Статус присутності</label>' +
          '<select id="m-av-status" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
            CFG.AVAILABILITY_STATUSES.map(function (s) {
              return '<option value="' + esc(s) + '"' + (currentStatus === s ? ' selected' : '') + '>' + esc(s) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div id="m-av-time-wrap" class="' + (showTimeInitially ? '' : 'hidden ') + 'grid grid-cols-2 gap-gutter-sm p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant/60 dark:bg-dark-surface-variant/60">' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-sm" for="m-av-time-from">Час з</label>' +
            '<select id="m-av-time-from" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
              buildTimeSelectOptions(currentTimeFrom) +
            '</select>' +
          '</div>' +
          '<div class="flex flex-col gap-gutter-xs">' +
            '<label class="font-label text-label-sm" for="m-av-time-to">Час по</label>' +
            '<select id="m-av-time-to" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md">' +
              buildTimeSelectOptions(currentTimeTo) +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="flex flex-col gap-gutter-xs">' +
          '<label class="font-label text-label-md" for="m-av-note">Примітка</label>' +
          '<input id="m-av-note" type="text" value="' + esc(currentNote) + '" placeholder="Напр., чергування 0 800, виїзд або лекція" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md">' +
        '</div>' +
        '<div class="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<button type="button" id="m-av-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
          '<button type="submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">Зберегти</button>' +
        '</div>' +
      '</form>';

    openModal('Оновлення табеля присутності', html);
    var dFromIn = document.getElementById('m-av-date-from');
    var dToIn = document.getElementById('m-av-date-to');
    var statusSel = document.getElementById('m-av-status');
    var timeWrap = document.getElementById('m-av-time-wrap');
    var tFromSel = document.getElementById('m-av-time-from');
    var tToSel = document.getElementById('m-av-time-to');
    var errEl = document.getElementById('av-time-error');

    dFromIn.addEventListener('change', function () {
      if (dToIn.value < dFromIn.value) dToIn.value = dFromIn.value;
    });

    statusSel.addEventListener('change', function () {
      var isTimed = timedStatuses.indexOf(statusSel.value) !== -1;
      timeWrap.classList.toggle('hidden', !isTimed);
      if (!isTimed) {
        tFromSel.value = '';
        tToSel.value = '';
      }
      errEl.classList.add('hidden');
    });

    document.getElementById('m-av-cancel').addEventListener('click', closeModal);
    guardFormSubmit(document.getElementById('av-modal-form'), function (e) {
      e.preventDefault();
      var dFrom = dFromIn.value;
      var dTo = dToIn.value || dFrom;
      var newStatus = statusSel.value;
      var newNote = document.getElementById('m-av-note').value.trim();
      var isTimed = timedStatuses.indexOf(newStatus) !== -1;
      var tFrom = isTimed ? tFromSel.value : '';
      var tTo = isTimed ? tToSel.value : '';

      if (!dFrom || dFrom > dTo) {
        errEl.textContent = '«Дата з» не може бути пізнішою за «Дата по».';
        errEl.classList.remove('hidden');
        return;
      }
      var startDt = new Date(dFrom + 'T00:00:00Z');
      var endDt = new Date(dTo + 'T00:00:00Z');
      var totalDays = Math.round((endDt - startDt) / 86400000) + 1;
      if (totalDays < 1 || totalDays > 62) {
        errEl.textContent = 'Діапазон має бути від 1 до 62 днів.';
        errEl.classList.remove('hidden');
        return;
      }

      if ((tFrom && !tTo) || (!tFrom && tTo)) {
        errEl.textContent = 'Оберіть обидва значення часу («Час з» і «Час по») або залиште «Весь день».';
        errEl.classList.remove('hidden');
        return;
      }
      if (tFrom && tTo && timeToMinutes(tFrom) >= timeToMinutes(tTo)) {
        errEl.textContent = '«Час з» повинен бути меншим за «Час по».';
        errEl.classList.remove('hidden');
        return;
      }

      var lastRec = null;
      for (var i = 0; i < totalDays; i++) {
        var curIso = new Date(startDt.getTime() + i * 86400000).toISOString().slice(0, 10);
        var existing = state.db.Availability.find(function (a) { return a.staff_id === staffId && a.date === curIso; });
        if (existing) {
          existing.status = newStatus;
          existing.note = newNote;
          existing.time_from = tFrom;
          existing.time_to = tTo;
          lastRec = existing;
        } else {
          lastRec = {
            id: 'AV-' + staffId + '-' + curIso,
            staff_id: staffId,
            date: curIso,
            status: newStatus,
            note: newNote,
            time_from: tFrom,
            time_to: tTo
          };
          state.db.Availability.push(lastRec);
        }
      }
      saveDbToCache();
      if (totalDays === 1) {
        syncMutationToCloud('upsertAvailability', 'Availability', { record: lastRec });
      } else {
        syncMutationToCloud('upsertAvailabilityRange', 'Availability', {
          staff_id: staffId,
          date_from: dFrom,
          date_to: dTo,
          status: newStatus,
          note: newNote,
          time_from: tFrom,
          time_to: tTo
        });
      }
      closeModal();
      renderCurrentView();
      showToast('Табель оновлено (' + totalDays + ' дн.): ' + formatAvailabilityLabel(lastRec), 'safe');
    });
  }

  function openBureauModal(bureau) {
    var hasScheduled = Boolean(bureau.inactive_from_date);
    function buildBureauTimeOpts(selected) {
      return '<option value="">Весь день</option>' +
        CFG.WORK_TIME_OPTIONS.map(function (t) {
          return '<option value="' + t + '"' + (selected === t ? ' selected' : '') + '>' + t + '</option>';
        }).join('');
    }

    var html =
      '<form id="bur-modal-form" class="flex flex-col gap-gutter-md">' +
        '<div id="bur-err" class="hidden p-gutter-xs rounded bg-light-critical-container dark:bg-dark-critical-container text-light-on-critical-container dark:text-dark-on-critical-container font-label text-label-md"></div>' +
        '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-b-name">Повна назва бюро *</label><input id="m-b-name" type="text" required value="' + esc(bureau.name) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md"></div>' +
        '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-b-addr">Адреса прийому *</label><input id="m-b-addr" type="text" required value="' + esc(bureau.address) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md"></div>' +
        '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-b-phone">Телефон бюро *</label><input id="m-b-phone" type="text" required value="' + esc(bureau.phone) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md"></div>' +
        '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-b-mail-addr">Адреса для листування (підтягується у документи досьє)</label><input id="m-b-mail-addr" type="text" value="' + esc(bureau.mail_address || '') + '" placeholder="Індекс, місто/селище, вулиця, будинок..." class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md"></div>' +
        '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="m-b-shelter">Адреса найближчого укриття (підтягується в талони)</label><input id="m-b-shelter" type="text" value="' + esc(bureau.shelter_address || '') + '" placeholder="напр., вул. Павла Зеленого, 43 (підвальне приміщення)" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-body text-body-md"></div>' +
        '<label class="flex items-center gap-gutter-sm font-body text-body-md cursor-pointer"><input id="m-b-active" type="checkbox"' + (bureau.is_active !== false ? ' checked' : '') + ' class="rounded"><span>Підрозділ активний</span></label>' +
        '<div class="p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 flex flex-col gap-gutter-sm">' +
          '<label class="flex items-center gap-gutter-sm font-label text-label-md cursor-pointer">' +
            '<input id="m-b-has-inactive" type="checkbox"' + (hasScheduled ? ' checked' : '') + ' class="rounded">' +
            '<span>Вказати час тимчасової неактивності підрозділу</span>' +
          '</label>' +
          '<div id="m-b-inactive-box" class="' + (hasScheduled ? '' : 'hidden ') + 'flex flex-col gap-gutter-sm">' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
              '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-sm" for="m-b-inact-d-from">Дата з</label><input id="m-b-inact-d-from" type="date" value="' + esc(bureau.inactive_from_date || todayIso()) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md"></div>' +
              '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-sm" for="m-b-inact-d-to">Дата по</label><input id="m-b-inact-d-to" type="date" value="' + esc(bureau.inactive_to_date || bureau.inactive_from_date || todayIso()) + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md"></div>' +
            '</div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
              '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-sm" for="m-b-inact-t-from">Час з (необов\'язково)</label><select id="m-b-inact-t-from" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md">' + buildBureauTimeOpts(bureau.inactive_time_from || '') + '</select></div>' +
              '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-sm" for="m-b-inact-t-to">Час по (необов\'язково)</label><select id="m-b-inact-t-to" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-mono text-mono-md">' + buildBureauTimeOpts(bureau.inactive_time_to || '') + '</select></div>' +
            '</div>' +
            '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-sm" for="m-b-inact-reason">Причина тимчасової неактивності</label><input id="m-b-inact-reason" type="text" value="' + esc(bureau.inactive_reason || '') + '" placeholder="Напр., технічні роботи / навчання юриста" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-gutter-sm py-gutter-xs font-body text-body-md"></div>' +
          '</div>' +
        '</div>' +
        '<div class="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<button type="button" id="m-b-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
          '<button type="submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">Зберегти</button>' +
        '</div>' +
      '</form>';

    openModal('Редагування підрозділу: ' + (bureau.short_name || bureau.name), html);
    var hasInactCb = document.getElementById('m-b-has-inactive');
    var inactBox = document.getElementById('m-b-inactive-box');
    var errEl = document.getElementById('bur-err');

    hasInactCb.addEventListener('change', function () {
      inactBox.classList.toggle('hidden', !hasInactCb.checked);
      errEl.classList.add('hidden');
    });

    document.getElementById('m-b-cancel').addEventListener('click', closeModal);
    guardFormSubmit(document.getElementById('bur-modal-form'), function (e) {
      e.preventDefault();
      var dFrom = hasInactCb.checked ? document.getElementById('m-b-inact-d-from').value : '';
      var dTo = hasInactCb.checked ? (document.getElementById('m-b-inact-d-to').value || dFrom) : '';
      var tFrom = hasInactCb.checked ? document.getElementById('m-b-inact-t-from').value : '';
      var tTo = hasInactCb.checked ? document.getElementById('m-b-inact-t-to').value : '';
      var reason = hasInactCb.checked ? document.getElementById('m-b-inact-reason').value.trim() : '';

      if (hasInactCb.checked) {
        if (!dFrom || (dTo && dFrom > dTo)) {
          errEl.textContent = 'Перевірте дати неактивності: «Дата з» не може бути більшою за «Дата по».';
          errEl.classList.remove('hidden');
          return;
        }
        if ((tFrom && !tTo) || (!tFrom && tTo)) {
          errEl.textContent = 'Оберіть обидва значення («Час з» і «Час по») або залиште «Весь день».';
          errEl.classList.remove('hidden');
          return;
        }
        if (tFrom && tTo && timeToMinutes(tFrom) >= timeToMinutes(tTo)) {
          errEl.textContent = '«Час з» повинен бути меншим за «Час по».';
          errEl.classList.remove('hidden');
          return;
        }
      }

      bureau.name = document.getElementById('m-b-name').value.trim();
      bureau.address = document.getElementById('m-b-addr').value.trim();
      bureau.phone = document.getElementById('m-b-phone').value.trim();
      bureau.mail_address = document.getElementById('m-b-mail-addr').value.trim();
      bureau.shelter_address = document.getElementById('m-b-shelter').value.trim();
      bureau.is_active = document.getElementById('m-b-active').checked;
      bureau.inactive_from_date = dFrom;
      bureau.inactive_to_date = dTo;
      bureau.inactive_time_from = tFrom;
      bureau.inactive_time_to = tTo;
      bureau.inactive_reason = reason;
      saveDbToCache();
      syncActiveContextToStorage();
      syncMutationToCloud('update', 'Bureaus', { record: bureau });
      closeModal();
      populateMobileBureauSelect();
      renderCurrentView();
      showToast('Дані підрозділу оновлено', 'safe');
    });
  }

  // ==================== ЕКСПОРТ ЗВІТІВ (.XLSX / .CSV) ТА ЗМІНА PIN ====================
  function openExportModal() {
    var fromDefault = shiftIsoDate(todayIso(), -7);
    var toDefault = shiftIsoDate(todayIso(), 7);
    var html =
      '<div class="flex flex-col gap-gutter-md">' +
        '<p class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Оберіть період для формування звіту по завданнях, дорученнях керівництва та графіку прийому громадян.</p>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="exp-from">Дата з</label><input id="exp-from" type="date" value="' + fromDefault + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md"></div>' +
          '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="exp-to">Дата по</label><input id="exp-to" type="date" value="' + toDefault + '" class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono text-mono-md"></div>' +
        '</div>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">' +
          '<button type="button" id="exp-run-xlsx" class="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg"><span class="material-symbols-outlined text-[18px]">table_view</span>Завантажити Excel (.xlsx)</button>' +
          '<button type="button" id="exp-run-csv" class="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded border border-light-outline dark:border-dark-outline font-label text-label-lg"><span class="material-symbols-outlined text-[18px]">csv</span>Завантажити CSV (.csv)</button>' +
        '</div>' +
      '</div>';

    openModal('Експорт звітів відділу БПД', html);
    document.getElementById('exp-run-xlsx').addEventListener('click', function () {
      exportReports('xlsx', document.getElementById('exp-from').value, document.getElementById('exp-to').value);
    });
    document.getElementById('exp-run-csv').addEventListener('click', function () {
      exportReports('csv', document.getElementById('exp-from').value, document.getElementById('exp-to').value);
    });
  }

  function exportReports(format, dateFrom, dateTo) {
    function inRange(d) {
      if (!d) return true;
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      return true;
    }

    var tasksRows = getVisibleTasks().filter(function (t) { return inRange(t.deadline); }).map(function (t) {
      var sp = getStaffById(t.assignee_id);
      return {
        'ID': t.id,
        'Бюро': getBureauDisplayName(t.bureau_id),
        'Виконавець': sp ? sp.full_name : '',
        'Завдання': t.title,
        'Пріоритет': t.priority,
        'Дедлайн': t.deadline + (t.deadline_time ? (' ' + t.deadline_time) : ''),
        'Статус': t.status,
        'Звіт': t.report_text || ''
      };
    });

    var dirRows = getVisibleDirectives().filter(function (d) { return inRange(d.deadline); }).map(function (d) {
      var sp = getStaffById(d.assignee_id);
      return {
        'ID': d.id,
        'Ініціатор': d.initiator,
        'АСКОД': d.askod_ref,
        'Зміст': d.summary,
        'Бюро': getBureauDisplayName(d.bureau_id),
        'Відповідальний': sp ? sp.full_name : '',
        'Проміжний контроль': d.intermediate_date || '',
        'Фінальний строк': d.deadline + (d.deadline_time ? (' ' + d.deadline_time) : ''),
        'Статус': d.status,
        'Результат': d.result_text || ''
      };
    });

    var apptRows = state.db.Appointments.filter(function (a) { return inRange(a.visit_date); }).map(function (a) {
      var sp = a.staff_id ? getStaffById(a.staff_id) : null;
      return {
        '№ Талона': a.ticket_number,
        'Дата': a.visit_date,
        'Час': a.visit_time,
        'Бюро': getBureauDisplayName(a.bureau_id),
        'Фахівець': sp ? sp.full_name : 'Черговий фахівець',
        'Клієнт': a.client_name,
        'Телефон': a.client_phone,
        'Повторно': a.is_repeat ? 'Так' : 'Ні',
        'Статус': a.status
      };
    });

    if (format === 'xlsx' && global.XLSX) {
      var wb = global.XLSX.utils.book_new();
      global.XLSX.utils.book_append_sheet(wb, global.XLSX.utils.json_to_sheet(tasksRows.length ? tasksRows : [{ 'Інфо': 'Немає записів' }]), 'Завдання');
      global.XLSX.utils.book_append_sheet(wb, global.XLSX.utils.json_to_sheet(dirRows.length ? dirRows : [{ 'Інфо': 'Немає записів' }]), 'Доручення');
      global.XLSX.utils.book_append_sheet(wb, global.XLSX.utils.json_to_sheet(apptRows.length ? apptRows : [{ 'Інфо': 'Немає записів' }]), 'Запис клієнтів');
      global.XLSX.writeFile(wb, 'Звіт_Одеський_відділ_БПД_' + todayIso() + '.xlsx');
      closeModal();
      showToast('Звіт Excel (.xlsx) сформовано', 'safe');
      return;
    }

    // CSV (UTF-8 з BOM для коректного відкриття кирилиці в Excel)
    var combined = [];
    combined.push(['РОЗДІЛ', 'Ідентифікатор / АСКОД', 'Бюро', 'Відповідальний / Клієнт', 'Дата / Строк', 'Статус', 'Опис / Примітка']);
    tasksRows.forEach(function (r) { combined.push(['Завдання', r['ID'], r['Бюро'], r['Виконавець'], r['Дедлайн'], r['Статус'], r['Завдання']]); });
    dirRows.forEach(function (r) { combined.push(['Доручення', r['АСКОД'], r['Бюро'], r['Відповідальний'], r['Фінальний строк'], r['Статус'], r['Зміст']]); });
    apptRows.forEach(function (r) { combined.push(['Запис клієнта', r['№ Талона'], r['Бюро'], r['Клієнт'] + ' (' + r['Телефон'] + ')', r['Дата'] + ' ' + r['Час'], r['Статус'], r['Фахівець']]); });

    var csvText = '\uFEFF' + combined.map(function (row) {
      return row.map(function (cell) {
        var str = String(cell == null ? '' : cell);
        if (typeof cell !== 'number' && /^[=+\-@\t\r]/.test(str)) {
          str = "'" + str;
        }
        return '"' + str.replace(/"/g, '""') + '"';
      }).join(';');
    }).join('\r\n');

    var blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'Звіт_Одеський_відділ_БПД_' + todayIso() + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    closeModal();
    showToast('Звіт CSV (.csv) сформовано', 'safe');
  }

  function openChangePinModal() {
    var html =
      '<form id="pin-change-form" class="flex flex-col gap-gutter-md">' +
        '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="pin-old">Поточний PIN</label><input id="pin-old" type="password" inputmode="numeric" required class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono"></div>' +
        '<div class="flex flex-col gap-gutter-xs"><label class="font-label text-label-md" for="pin-new">Новий PIN (4–8 цифр)</label><input id="pin-new" type="password" inputmode="numeric" minlength="4" maxlength="8" required class="rounded border border-light-outline dark:border-dark-outline bg-light-surface-variant dark:bg-dark-surface-variant px-gutter-sm py-gutter-xs font-mono"></div>' +
        '<div class="flex justify-end gap-gutter-sm">' +
          '<button type="button" id="pin-cancel" class="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-lg">Скасувати</button>' +
          '<button type="submit" id="pin-submit" class="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">Змінити PIN</button>' +
        '</div>' +
      '</form>';

    openModal('Зміна персонального PIN-коду', html, 'max-w-sm');
    document.getElementById('pin-cancel').addEventListener('click', closeModal);
    guardFormSubmit(document.getElementById('pin-change-form'), function (e) {
      e.preventDefault();
      var oldPin = document.getElementById('pin-old').value.trim();
      var newPin = document.getElementById('pin-new').value.trim();
      if (!/^\d{4,8}$/.test(newPin)) {
        showToast('PIN-код має містити від 4 до 8 цифр', 'error');
        return;
      }
      var btn = document.getElementById('pin-submit');
      btn.disabled = true;

      if (getApiUrl()) {
        return postApiAction({
          action: 'changePin',
          staffId: state.currentUser.id,
          oldPin: oldPin,
          newPin: newPin
        }).then(function (res) {
          btn.disabled = false;
          if (res && res.ok) {
            closeModal();
            showToast('PIN-код успішно змінено на сервері', 'safe');
          } else {
            showToast((res && res.error) || 'Помилка зміни PIN-коду', 'error');
          }
        }).catch(function (err) {
          btn.disabled = false;
          showToast('Не вдалося змінити PIN: сервер недоступний (' + (err && err.message ? err.message : '') + ')', 'error');
        });
      }

      btn.disabled = false;
      if (oldPin !== getUserPin(state.currentUser.id)) {
        showToast('Невірний поточний PIN-код', 'error');
        return;
      }
      setUserPin(state.currentUser.id, newPin);
      closeModal();
      showToast('PIN-код успішно змінено', 'safe');
    });
  }

  // ==================== ІНІЦІАЛІЗАЦІЯ ДОДАТКУ ====================
  function bindGlobalListeners() {
    document.getElementById('btn-theme-toggle').addEventListener('click', toggleTheme);
    document.getElementById('login-theme-btn').addEventListener('click', toggleTheme);
    document.getElementById('sidebar-collapse-btn').addEventListener('click', toggleSidebar);

    document.getElementById('toggle-pin-visibility').addEventListener('click', function () {
      var input = document.getElementById('login-pin-input');
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    var loginFormEl = document.getElementById('login-form');
    loginFormEl.addEventListener('submit', function (e) {
      e.preventDefault();
      if (loginFormEl.dataset.submitting === '1') return;
      var staffId = document.getElementById('login-staff-select').value;
      var pin = document.getElementById('login-pin-input').value.trim();
      var errEl = document.getElementById('login-error');
      var st = getStaffById(staffId);
      if (!st) return;

      var submitBtn = loginFormEl.querySelector('button[type="submit"]');
      function setLoginBusy(busy) {
        loginFormEl.dataset.submitting = busy ? '1' : '';
        if (submitBtn) submitBtn.disabled = Boolean(busy);
      }

      function completeLocalPinCheck() {
        var expectedPin = getUserPin(staffId);
        if (pin !== expectedPin) {
          errEl.textContent = 'Невірний PIN-код. Перевірте введені дані (початковий PIN: 1111).';
          errEl.classList.remove('hidden');
          return;
        }
        errEl.classList.add('hidden');
        state.ssoLoggedOut = false;
        state.requiresPinLogin = false;
        enterApp(st);
      }

      if (getApiUrl()) {
        setLoginBusy(true);
        postApiAction({ action: 'verifyPin', staffId: staffId, pin: pin }).then(function (res) {
          if (res && res.ok && res.valid) {
            errEl.classList.add('hidden');
            state.ssoLoggedOut = false;
            state.requiresPinLogin = false;
            return loadData(true).then(function () {
              setLoginBusy(false);
              enterApp(getStaffById(staffId) || res.staff || st);
            });
          }
          setLoginBusy(false);
          if (res && res.offline) {
            completeLocalPinCheck();
          } else if (res && res.ok && !res.valid) {
            errEl.textContent = 'Невірний PIN-код. Перевірте введені дані.';
            errEl.classList.remove('hidden');
          } else {
            errEl.textContent = (res && res.error) || 'Помилка перевірки PIN-коду.';
            errEl.classList.remove('hidden');
          }
        }).catch(function () {
          setLoginBusy(false);
          if (!state.requiresPinLogin) {
            completeLocalPinCheck();
          } else {
            errEl.textContent = 'Сервер тимчасово недоступний. Перевірте з\'єднання.';
            errEl.classList.remove('hidden');
          }
        });
      } else {
        completeLocalPinCheck();
      }
    });

    document.querySelectorAll('[data-nav-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var nextView = btn.getAttribute('data-nav-view');
        if (nextView === 'clients') {
          state.filters.selectedClientId = '';
          state.filters.selectedCaseId = '';
        }
        setActiveView(nextView);
      });
    });

    document.getElementById('btn-sync-now').addEventListener('click', function () {
      loadData(false).then(function () { renderCurrentView(); });
    });

    document.getElementById('btn-quick-book').addEventListener('click', function () {
      openAppointmentModal({
        bureau_id: (state.currentUser && state.currentUser.bureau_id !== 'DEPT') ? state.currentUser.bureau_id : 'B4',
        visit_date: todayIso(),
        visit_time: '14:00'
      });
    });

    document.getElementById('mobile-fab').addEventListener('click', function () {
      openAppointmentModal({
        bureau_id: state.filters.apptBureau === 'ALL' ? ((state.currentUser && state.currentUser.bureau_id !== 'DEPT') ? state.currentUser.bureau_id : 'B4') : state.filters.apptBureau,
        visit_date: state.filters.apptDate || todayIso(),
        visit_time: '14:00'
      });
    });

    document.getElementById('mobile-bureau-select').addEventListener('change', function (e) {
      state.filters.apptBureau = e.target.value;
      setActiveView('appointments');
    });

    document.getElementById('btn-change-pin').addEventListener('click', openChangePinModal);
    document.getElementById('mobile-btn-pin').addEventListener('click', function () {
      document.getElementById('mobile-more-sheet').classList.add('hidden');
      openChangePinModal();
    });

    function doLogout() {
      state.currentUser = null;
      state.ssoLoggedOut = true;
      try { localStorage.removeItem(CFG.STORAGE_KEYS.session); } catch (e) {}
      if (getApiUrl()) {
        postApiAction({ action: 'logout' }).catch(function () {});
      }
      document.getElementById('mobile-more-sheet').classList.add('hidden');
      showAuthScreen();
    }
    document.getElementById('btn-logout').addEventListener('click', doLogout);
    document.getElementById('mobile-btn-logout').addEventListener('click', doLogout);

    document.getElementById('btn-mobile-more').addEventListener('click', function () {
      document.getElementById('mobile-more-sheet').classList.remove('hidden');
    });
    document.getElementById('close-mobile-more').addEventListener('click', function () {
      document.getElementById('mobile-more-sheet').classList.add('hidden');
    });
    document.getElementById('mobile-btn-export').addEventListener('click', function () {
      document.getElementById('mobile-more-sheet').classList.add('hidden');
      openExportModal();
    });

    var modalRootEl = document.getElementById('modal-root');
    var modalBackdropDown = null;
    modalRootEl.addEventListener('mousedown', function (e) {
      modalBackdropDown = {
        onBackdrop: e.target === modalRootEl,
        x: e.clientX,
        y: e.clientY
      };
    });
    modalRootEl.addEventListener('click', function (e) {
      var st = modalBackdropDown;
      modalBackdropDown = null;
      if (!st || !st.onBackdrop || e.target !== modalRootEl) return;
      if (Math.abs(e.clientX - st.x) > 5 || Math.abs(e.clientY - st.y) > 5) return;
      var sel = global.getSelection ? String(global.getSelection() || '').trim() : '';
      if (sel) return;
      closeModal();
    });

    var authOrderRootEl = document.getElementById('auth-order-modal-root');
    if (authOrderRootEl) {
      var aoBackdropDown = null;
      authOrderRootEl.addEventListener('mousedown', function (e) {
        aoBackdropDown = {
          onBackdrop: e.target === authOrderRootEl,
          x: e.clientX,
          y: e.clientY
        };
      });
      authOrderRootEl.addEventListener('click', function (e) {
        var st = aoBackdropDown;
        aoBackdropDown = null;
        if (!st || !st.onBackdrop || e.target !== authOrderRootEl) return;
        if (Math.abs(e.clientX - st.x) > 5 || Math.abs(e.clientY - st.y) > 5) return;
        var sel = global.getSelection ? String(global.getSelection() || '').trim() : '';
        if (sel) return;
        closeAuthOrderModal();
      });
    }

    var clientsDrawerRootEl = document.getElementById('clients-drawer-root');
    if (clientsDrawerRootEl) {
      var drawerBackdropDown = null;
      clientsDrawerRootEl.addEventListener('mousedown', function (e) {
        drawerBackdropDown = {
          onBackdrop: e.target === clientsDrawerRootEl,
          x: e.clientX,
          y: e.clientY
        };
      });
      clientsDrawerRootEl.addEventListener('click', function (e) {
        var st = drawerBackdropDown;
        drawerBackdropDown = null;
        if (!st || !st.onBackdrop || e.target !== clientsDrawerRootEl) return;
        if (Math.abs(e.clientX - st.x) > 5 || Math.abs(e.clientY - st.y) > 5) return;
        var sel = global.getSelection ? String(global.getSelection() || '').trim() : '';
        if (sel) return;
        closeClientsDrawer(true);
      });
    }

    global.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var aoEl = document.getElementById('auth-order-modal-root');
      if (aoEl && !aoEl.classList.contains('hidden')) {
        closeAuthOrderModal();
        return;
      }
      var mrEl = document.getElementById('modal-root');
      if (mrEl && !mrEl.classList.contains('hidden')) {
        closeModal();
        return;
      }
      var drEl = document.getElementById('clients-drawer-root');
      if (drEl && !drEl.classList.contains('hidden')) {
        closeClientsDrawer(true);
      }
    });

    var btnApplyUpdate = document.getElementById('btn-apply-app-update');
    if (btnApplyUpdate) {
      btnApplyUpdate.addEventListener('click', function () {
        triggerSafeAppReload(appUpdateState.remoteVersion, state.activeView, state.activeView === 'clients' ? state.filters.clientsSubTab : '');
      });
    }
    var btnDismissUpdate = document.getElementById('btn-dismiss-app-update');
    if (btnDismissUpdate) {
      btnDismissUpdate.addEventListener('click', function () {
        appUpdateState.dismissed = true;
        var bannerEl = document.getElementById('app-update-banner');
        if (bannerEl) bannerEl.classList.add('hidden');
      });
    }

    var markUserActivity = function () {
      appUpdateState.lastActivityAt = Date.now();
    };
    document.addEventListener('pointerdown', markUserActivity, { passive: true });
    document.addEventListener('keydown', markUserActivity, { passive: true });
    document.addEventListener('input', markUserActivity, { passive: true });

    var onBrowserRouteChange = function () {
      if (!state.currentUser) return;
      var parsed = parseHashRoute(global.location ? global.location.hash : '');
      if (!parsed) return;
      var curSub = state.activeView === 'clients' ? (state.filters.clientsSubTab === 'cases' ? 'cases' : '') : '';
      if (parsed.view === state.activeView && parsed.sub === curSub) return;
      if (parsed.view === 'clients') {
        state.filters.clientsSubTab = parsed.sub === 'cases' ? 'cases' : 'clients';
      }
      setActiveView(parsed.view, { skipPushHistory: true, fromPopState: true });
    };
    global.addEventListener('hashchange', onBrowserRouteChange);
    global.addEventListener('popstate', onBrowserRouteChange);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        appUpdateState.hiddenSince = Date.now();
      } else {
        var wasAway = appUpdateState.hiddenSince > 0 && (Date.now() - appUpdateState.hiddenSince) >= 60000;
        appUpdateState.hiddenSince = 0;
        checkForAppUpdate({ fromVisibilityAfterAway: wasAway });
      }
    });

    global.addEventListener('message', function (event) {
      var frame = document.getElementById('module-embed-iframe');
      if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return;
      var sameOrigin = global.location.protocol === 'file:'
        ? (event.origin === 'null' || !event.origin)
        : (event.origin === global.location.origin);
      if (!sameOrigin || !event.data || typeof event.data !== 'object') return;
      var allowedViews = ['home', 'dashboard', 'appointments', 'clients', 'tasks', 'directives', 'ticket', 'analytics', 'kias', 'admin', 'calculators', 'directory', 'portal', 'analytics2026', 'bvpd', 'nakaz10'];
      if (event.data.type === 'bpd:navigate' && event.data.view) {
        var nextView = String(event.data.view);
        if (allowedViews.indexOf(nextView) !== -1) {
          setActiveView(nextView);
        }
      } else if (event.data.type === 'bpd:bvpd-save-client' && event.data.payload) {
        var bp = event.data.payload;
        var rp = (event.data.representativePayload && typeof event.data.representativePayload === 'object') ? event.data.representativePayload : null;
        var cp = (event.data.casePayload && typeof event.data.casePayload === 'object') ? event.data.casePayload : null;
        var isAutoBvpd = Boolean(event.data.auto);
        var bName = String(bp.full_name || bp.clientName || '').trim();
        if (!bName) {
          if (!isAutoBvpd) showToast('Введіть ПІБ заявника у формі БВПД перед збереженням', 'warning');
          return;
        }
        if (!state.db.Clients) state.db.Clients = [];
        if (!state.db.ClientCases) state.db.ClientCases = [];
        var nowBvpdIso = new Date().toISOString().slice(0, 19);

        function pickExactAutoMatch(dupsList, targetName, targetRnokpp, targetBirthDate) {
          if (!Array.isArray(dupsList) || !dupsList.length) return null;
          var cleanTargetRn = String(targetRnokpp || '').replace(/\D/g, '');
          if (cleanTargetRn.length === 10) {
            var rnMatch = dupsList.find(function (d) {
              return d && d.client && String(d.client.rnokpp || '').replace(/\D/g, '') === cleanTargetRn;
            });
            if (rnMatch) return rnMatch;
          }
          var nameLower = String(targetName || '').trim().toLowerCase();
          var bdTrim = String(targetBirthDate || '').trim();
          if (nameLower) {
            var exactNameMatch = dupsList.find(function (d) {
              if (!d || !d.client) return false;
              var candName = String(d.client.full_name || '').trim().toLowerCase();
              if (candName !== nameLower) return false;
              var candBd = String(d.client.birth_date || '').trim();
              if (bdTrim && candBd && bdTrim !== candBd) return false;
              return true;
            });
            if (exactNameMatch) return exactNameMatch;
          }
          return null;
        }

        function upsertBvpdClientEntity(entityData, opts) {
          var o = opts || {};
          var isRepEntity = Boolean(o.isRepresentative);
          var eName = String(entityData.full_name || '').trim();
          var ePhone = formatUaPhone(entityData.phone || '');
          var eRnokpp = isRepEntity ? '' : String(entityData.rnokpp || '').trim();
          var eBirthDate = isRepEntity ? '' : String(entityData.birth_date || '').trim();
          return fetchClientDuplicatesFromServer(
            { full_name: eName, phone: ePhone, rnokpp: eRnokpp },
            '',
            !isRepEntity
          ).then(function (dups) {
            var matched = pickExactAutoMatch(dups, eName, eRnokpp, eBirthDate);
            if (matched && matched.client) {
              var targetCl = matched.client;
              var existingCasesList = Array.isArray(matched.cases) ? matched.cases : [];
              var dupReason = (matched.reasons || []).filter(function (r) {
                return r === 'РНОКПП' || r === 'ПІБ';
              }).join(', ') || (matched.reasons || []).join(', ');
              var mergedFields;
              if (isRepEntity) {
                mergedFields = {
                  full_name: eName || targetCl.full_name || '',
                  phone: ePhone || formatUaPhone(targetCl.phone) || '',
                  email: String(entityData.email || '').trim() || targetCl.email || '',
                  address: String(entityData.address || '').trim() || targetCl.address || '',
                  passport_info: String(entityData.passport_info || '').trim() || targetCl.passport_info || ''
                };
              } else {
                var mergedRnokpp = eRnokpp ? eRnokpp : (targetCl.rnokpp || '');
                var mergedRnokppStatus = mergedRnokpp ? '' : (String(entityData.rnokpp_status || '').trim() || targetCl.rnokpp_status || '');
                mergedFields = {
                  full_name: eName || targetCl.full_name || '',
                  phone: ePhone || formatUaPhone(targetCl.phone) || '',
                  email: String(entityData.email || '').trim() || targetCl.email || '',
                  address: String(entityData.address || '').trim() || targetCl.address || '',
                  passport_info: String(entityData.passport_info || '').trim() || targetCl.passport_info || '',
                  rnokpp: mergedRnokpp,
                  rnokpp_status: mergedRnokppStatus,
                  birth_date: eBirthDate || targetCl.birth_date || '',
                  category: normalizeClientCategory(entityData.category) || targetCl.category || '',
                  notes: targetCl.notes || String(entityData.notes || '').trim()
                };
              }
              var hasFieldChanges = Object.keys(mergedFields).some(function (k) {
                return String(mergedFields[k] || '') !== String(targetCl[k] || '');
              });
              if (hasFieldChanges || (!isAutoBvpd && !isRepEntity)) {
                var updatedCl = Object.assign({}, targetCl, mergedFields, { updated_at: nowBvpdIso });
                var tIdx = state.db.Clients.findIndex(function (c) { return c.id === targetCl.id; });
                if (tIdx !== -1) state.db.Clients[tIdx] = updatedCl;
                saveDbToCache();
                if (isServerClientsMode()) refreshServerClientsAfterMutation({ updatedClient: updatedCl, skipRender: true });
                var updPromise = syncMutationToCloud('update', 'Clients', { record: updatedCl });
                return { client: updatedCl, existingCases: existingCasesList, created: false, updated: true, reason: dupReason, syncPromise: updPromise };
              }
              return { client: targetCl, existingCases: existingCasesList, created: false, updated: false, reason: dupReason, syncPromise: Promise.resolve() };
            }

            var newCl = {
              id: genId('CLN'),
              full_name: eName,
              phone: ePhone,
              email: String(entityData.email || ''),
              address: String(entityData.address || ''),
              passport_info: String(entityData.passport_info || ''),
              rnokpp: isRepEntity ? '' : eRnokpp,
              rnokpp_status: isRepEntity ? '' : (eRnokpp ? '' : String(entityData.rnokpp_status || '')),
              birth_date: isRepEntity ? '' : eBirthDate,
              category: isRepEntity ? '' : normalizeClientCategory(entityData.category),
              bureau_id: String(entityData.bureau_id || (state.currentUser && state.currentUser.bureau_id !== 'DEPT' ? state.currentUser.bureau_id : 'B4')),
              staff_id: state.currentUser ? state.currentUser.id : '',
              notes: isRepEntity ? '' : String(entityData.notes || ''),
              created_by: state.currentUser ? state.currentUser.id : '',
              created_at: nowBvpdIso,
              updated_at: nowBvpdIso
            };
            if (!isServerClientsMode()) state.db.Clients.unshift(newCl);
            saveDbToCache();
            if (isServerClientsMode()) refreshServerClientsAfterMutation({ createdClient: newCl, skipRender: true });
            var crePromise = syncMutationToCloud('create', 'Clients', { record: newCl });
            return { client: newCl, existingCases: [], created: true, updated: false, reason: '', syncPromise: crePromise };
          });
        }

        var repPromise = (rp && String(rp.full_name || '').trim())
          ? upsertBvpdClientEntity(rp, { isRepresentative: true })
          : Promise.resolve(null);

        repPromise
          .then(function (repRes) {
            return Promise.resolve(repRes ? repRes.syncPromise : null)
              .then(function () {
                return upsertBvpdClientEntity(bp, { isRepresentative: false });
              })
              .then(function (clRes) {
                return { repRes: repRes, clRes: clRes };
              });
          })
          .then(function (both) {
            var repRes = both.repRes;
            var clRes = both.clRes;
            var targetClientObj = clRes.client;
            var existingCasesList = clRes.existingCases || [];
            var clientSyncPromise = clRes.syncPromise;
            var clientUpdated = clRes.updated;
            var clientCreated = clRes.created;
            var clientDupReason = clRes.reason;

            state.filters.selectedCaseId = '';
            state.filters.selectedClientId = targetClientObj.id;
            updateNavBadges();

            var repLinkFields = null;
            if (repRes && repRes.client && rp) {
              repLinkFields = {
                representative_client_id: repRes.client.id,
                representative_type: normalizeCaseRepresentativeType(rp.type),
                representative_name: repRes.client.full_name || String(rp.full_name || '').trim(),
                representative_phone: formatUaPhone(rp.phone || repRes.client.phone || ''),
                representative_basis: String(rp.basis || '').trim()
              };
            }

            var caseToastMsg = '';
            var caseSyncPromise = Promise.resolve(clientSyncPromise);
            if (cp && targetClientObj) {
              var cpAssignedType = normalizeCaseAssignedType(cp.assigned_type);
              var cpAllowedStatuses = CFG.CLIENT_CASE_STATUSES || ['Активна', 'Замінено', 'Припинено', 'Завершено', 'Повернуто', 'Відмова'];
              var cpStatus = (cp.status && cpAllowedStatuses.indexOf(cp.status) !== -1)
                ? cp.status
                : (cpAssignedType === 'Повернення' ? 'Повернуто' : (cpAssignedType === 'Відмова' ? 'Відмова' : 'Активна'));
              var cpKias = String(cp.kias_number || '').trim();
              var cpServiceType = String(cp.service_type || '').trim();
              var cpLawCategory = String(cp.law_category || '').trim();
              var cpLawSubcategory = String(cp.law_subcategory || '').trim();
              var cpIntakeChannel = normalizeCaseIntakeChannel(cp.intake_channel);
              var cpTitle = String(cp.case_title || cpServiceType || 'Справа БВПД').trim();

              var matchBvpdCase = null;
              if (cpKias) {
                var cpKiasLower = cpKias.toLowerCase();
                matchBvpdCase = existingCasesList.find(function (cc) {
                  return cc.client_id === targetClientObj.id && String(cc.kias_number || '').trim().toLowerCase() === cpKiasLower;
                });
              }
              if (!matchBvpdCase && cpTitle) {
                var cpTitleLower = cpTitle.toLowerCase();
                matchBvpdCase = existingCasesList.find(function (cc) {
                  var existingKias = String(cc.kias_number || '').trim().toLowerCase();
                  if (cpKias && existingKias && existingKias !== cpKias.toLowerCase()) return false;
                  return cc.client_id === targetClientObj.id && String(cc.case_title || '').trim().toLowerCase() === cpTitleLower;
                });
              }

              if (matchBvpdCase) {
                var isSwitchingToLawyer = cpAssignedType === 'Адвокат';
                var isNoExecType = cpAssignedType === 'Повернення' || cpAssignedType === 'Відмова';
                var updatedCase = Object.assign({}, matchBvpdCase, {
                  kias_number: cpKias || matchBvpdCase.kias_number || '',
                  service_type: cpServiceType || matchBvpdCase.service_type || '',
                  law_category: cpLawCategory || matchBvpdCase.law_category || '',
                  law_subcategory: cpLawSubcategory || matchBvpdCase.law_subcategory || '',
                  case_title: matchBvpdCase.case_title || cpTitle,
                  assigned_type: cpAssignedType,
                  status: isNoExecType ? cpStatus : (cp.status || matchBvpdCase.status || 'Активна'),
                  bureau_id: (isSwitchingToLawyer || isNoExecType) ? '' : (matchBvpdCase.bureau_id || ''),
                  staff_id: (isSwitchingToLawyer || isNoExecType) ? '' : (matchBvpdCase.staff_id || ''),
                  auth_bureau_id: (isSwitchingToLawyer || isNoExecType) ? '' : (matchBvpdCase.auth_bureau_id || ''),
                  auth_staff_id: (isSwitchingToLawyer || isNoExecType) ? '' : (matchBvpdCase.auth_staff_id || ''),
                  lawyer_name: (isSwitchingToLawyer && !isNoExecType) ? (matchBvpdCase.lawyer_name || '') : '',
                  auth_lawyer_name: (isSwitchingToLawyer && !isNoExecType) ? (matchBvpdCase.auth_lawyer_name || '') : '',
                  representative_client_id: repLinkFields ? repLinkFields.representative_client_id : String(matchBvpdCase.representative_client_id || ''),
                  representative_type: repLinkFields ? repLinkFields.representative_type : normalizeCaseRepresentativeType(matchBvpdCase.representative_type),
                  representative_name: repLinkFields ? repLinkFields.representative_name : String(matchBvpdCase.representative_name || ''),
                  representative_phone: repLinkFields ? repLinkFields.representative_phone : formatUaPhone(matchBvpdCase.representative_phone || ''),
                  representative_basis: repLinkFields ? repLinkFields.representative_basis : String(matchBvpdCase.representative_basis || ''),
                  intake_channel: cpIntakeChannel || normalizeCaseIntakeChannel(matchBvpdCase.intake_channel),
                  updated_at: nowBvpdIso
                });
                var mcIdx = state.db.ClientCases.findIndex(function (cc) { return cc.id === matchBvpdCase.id; });
                if (mcIdx !== -1) state.db.ClientCases[mcIdx] = updatedCase;
                saveDbToCache();
                if (isServerClientsMode()) refreshServerClientsAfterMutation({ savedCase: updatedCase, isNewCase: false, skipRender: true });
                caseSyncPromise = Promise.resolve(clientSyncPromise).then(function () {
                  return syncMutationToCloud('update', 'ClientCases', { record: updatedCase });
                });
                updateNavBadges();
                caseToastMsg = 'Оновлено справу клієнта «' + targetClientObj.full_name + '» (Призначено: ' + cpAssignedType + (isNoExecType ? (' · ' + updatedCase.status) : '') + ')';
              } else {
                var newBvpdCase = {
                  id: genId('CAS'),
                  client_id: targetClientObj.id,
                  kias_number: cpKias,
                  service_type: cpServiceType,
                  law_category: cpLawCategory,
                  law_subcategory: cpLawSubcategory,
                  case_title: cpTitle,
                  assigned_type: cpAssignedType,
                  bureau_id: '',
                  staff_id: '',
                  lawyer_name: '',
                  status: cpStatus,
                  grant_order_num: '',
                  grant_order_date: '',
                  auth_order_num: '',
                  auth_order_date: '',
                  auth_bureau_id: '',
                  auth_staff_id: '',
                  auth_lawyer_name: '',
                  replace_order_num: '',
                  replace_order_date: '',
                  terminate_order_num: '',
                  terminate_order_date: '',
                  extra_orders: [],
                  extra_orders_json: '[]',
                  dossier_checklist_json: '{}',
                  notes: '',
                  representative_client_id: repLinkFields ? repLinkFields.representative_client_id : '',
                  representative_type: repLinkFields ? repLinkFields.representative_type : '',
                  representative_name: repLinkFields ? repLinkFields.representative_name : '',
                  representative_phone: repLinkFields ? repLinkFields.representative_phone : '',
                  representative_basis: repLinkFields ? repLinkFields.representative_basis : '',
                  intake_channel: cpIntakeChannel,
                  created_by: state.currentUser ? state.currentUser.id : '',
                  created_at: nowBvpdIso,
                  updated_at: nowBvpdIso
                };
                if (!isServerClientsMode()) state.db.ClientCases.unshift(newBvpdCase);
                saveDbToCache();
                if (isServerClientsMode()) refreshServerClientsAfterMutation({ savedCase: newBvpdCase, isNewCase: true, skipRender: true });
                caseSyncPromise = Promise.resolve(clientSyncPromise).then(function () {
                  return syncMutationToCloud('create', 'ClientCases', { record: newBvpdCase });
                });
                updateNavBadges();
                caseToastMsg = 'Додано справу клієнта «' + targetClientObj.full_name + '» (Призначено: ' + cpAssignedType + ((cpAssignedType === 'Повернення' || cpAssignedType === 'Відмова') ? (' · ' + cpStatus) : '') + ')';
              }
            }

            if (isServerClientsMode()) {
              Promise.resolve(caseSyncPromise).then(function () { fetchClientsMeta(); });
            }

            var repNote = (repRes && repRes.client)
              ? (' · Представник: «' + repRes.client.full_name + '»')
              : '';
            if (caseToastMsg) {
              showToast(caseToastMsg + repNote, 'safe');
            } else if (clientCreated) {
              showToast((isAutoBvpd ? 'Автозбережено клієнта' : 'Клієнта') + ' «' + targetClientObj.full_name + '» у Базі клієнтів' + repNote, 'safe');
            } else if (clientUpdated) {
              showToast((isAutoBvpd ? 'Автооновлено' : 'Оновлено') + ' картку клієнта «' + targetClientObj.full_name + '» у Базі клієнтів (' + clientDupReason + ')' + repNote, 'safe');
            }
          })
          .catch(function (err) {
            if (!isAutoBvpd) showToast('Помилка збереження у Базу клієнтів: ' + ((err && err.message) || ''), 'error');
          });
      } else if (event.data.type === 'bpd:nakaz10-sync-case' && event.data.payload) {
        var np = event.data.payload;
        var isManual = Boolean(event.data.manual);
        if (!state.db.ClientCases) state.db.ClientCases = [];
        if (!state.db.Clients) state.db.Clients = [];
        var nowN10Iso = new Date().toISOString().slice(0, 19);

        var mergeChecklistPayload = function (existingCc, incomingChk, firstMeet) {
          var cur = parseCaseChecklist(existingCc);
          if (incomingChk && typeof incomingChk === 'object') {
            Object.keys(incomingChk).forEach(function (k) {
              if (incomingChk[k]) cur[k] = true;
            });
          }
          if (firstMeet) cur.first_meeting_date = uaOrIsoToIso(firstMeet) || cur.first_meeting_date || '';
          return JSON.stringify(cur);
        };

        var applyNakaz10Matched = function (matchCase) {
          if (matchCase) {
            matchCase.kias_number = np.kiasNumber || matchCase.kias_number || '';
            if (np.issueSummary) matchCase.case_title = np.issueSummary;
            if (np.grantOrderNum) matchCase.grant_order_num = np.grantOrderNum;
            if (np.grantOrderDate) matchCase.grant_order_date = np.grantOrderDate;
            if (np.authOrderNum) matchCase.auth_order_num = np.authOrderNum;
            if (np.authOrderDate) matchCase.auth_order_date = np.authOrderDate;
            matchCase.dossier_checklist_json = mergeChecklistPayload(matchCase, np.checklist, np.firstMeetingDate);
            matchCase.updated_at = nowN10Iso;
            saveDbToCache();
            if (isServerClientsMode()) refreshServerClientsAfterMutation({ savedCase: matchCase, isNewCase: false, skipRender: true });
            var upP = syncMutationToCloud('update', 'ClientCases', { record: matchCase });
            if (isServerClientsMode()) Promise.resolve(upP).then(function () { fetchClientsMeta(); });
            if (isManual) showToast('Справу та чек-лист досьє синхронізовано у Базу клієнтів', 'safe');
          } else if (isManual) {
            var nClientName = String(np.clientPib || '').trim();
            if (!nClientName) {
              showToast('Вкажіть ПІБ клієнта у Досьє перед синхронізацією', 'warning');
              return;
            }
            fetchClientDuplicatesFromServer({ full_name: nClientName, phone: np.clientPhone || '' }, '', false)
              .then(function (clMatches) {
                var linkedCl = clMatches && clMatches.length ? clMatches[0].client : null;
                var clCreateP = Promise.resolve();
                if (!linkedCl) {
                  linkedCl = {
                    id: genId('CLN'),
                    full_name: nClientName,
                    phone: formatUaPhone(np.clientPhone || ''),
                    email: String(np.clientEmail || ''),
                    address: String(np.clientAddress || ''),
                    passport_info: '',
                    rnokpp: '',
                    birth_date: '',
                    category: '',
                    bureau_id: state.currentUser && state.currentUser.bureau_id !== 'DEPT' ? state.currentUser.bureau_id : 'B4',
                    staff_id: state.currentUser ? state.currentUser.id : '',
                    notes: '',
                    created_by: state.currentUser ? state.currentUser.id : '',
                    created_at: nowN10Iso,
                    updated_at: nowN10Iso
                  };
                  if (!isServerClientsMode()) state.db.Clients.unshift(linkedCl);
                  if (isServerClientsMode()) refreshServerClientsAfterMutation({ createdClient: linkedCl, skipRender: true });
                  clCreateP = syncMutationToCloud('create', 'Clients', { record: linkedCl });
                }
                var hasN10Auth = Boolean(np.authOrderNum || np.authOrderDate);
                var n10Bur = hasN10Auth ? (linkedCl.bureau_id || (state.currentUser ? state.currentUser.bureau_id : '')) : '';
                var n10Stf = hasN10Auth ? (state.currentUser && state.currentUser.bureau_id === n10Bur ? state.currentUser.id : '') : '';
                var newCaseRec = {
                  id: genId('CAS'),
                  client_id: linkedCl.id,
                  kias_number: String(np.kiasNumber || ''),
                  service_type: String(np.serviceType || ''),
                  law_category: '',
                  law_subcategory: '',
                  case_title: String(np.issueSummary || 'Справа БВПД (з Досьє)'),
                  assigned_type: 'Працівник',
                  bureau_id: n10Bur,
                  staff_id: n10Stf,
                  lawyer_name: '',
                  status: 'Активна',
                  grant_order_num: String(np.grantOrderNum || ''),
                  grant_order_date: String(np.grantOrderDate || ''),
                  auth_order_num: String(np.authOrderNum || ''),
                  auth_order_date: String(np.authOrderDate || ''),
                  auth_bureau_id: n10Bur,
                  auth_staff_id: n10Stf,
                  auth_lawyer_name: '',
                  replace_order_num: '',
                  replace_order_date: '',
                  terminate_order_num: '',
                  terminate_order_date: '',
                  extra_orders: [],
                  extra_orders_json: '[]',
                  dossier_checklist_json: mergeChecklistPayload({}, np.checklist, np.firstMeetingDate),
                  notes: '',
                  created_by: state.currentUser ? state.currentUser.id : '',
                  created_at: nowN10Iso,
                  updated_at: nowN10Iso
                };
                if (!isServerClientsMode()) state.db.ClientCases.unshift(newCaseRec);
                state.filters.selectedCaseId = '';
                state.filters.selectedClientId = linkedCl.id;
                saveDbToCache();
                if (isServerClientsMode()) refreshServerClientsAfterMutation({ savedCase: newCaseRec, isNewCase: true, skipRender: true });
                var ccCreateP = Promise.resolve(clCreateP).then(function () {
                  return syncMutationToCloud('create', 'ClientCases', { record: newCaseRec });
                });
                if (isServerClientsMode()) Promise.resolve(ccCreateP).then(function () { fetchClientsMeta(); });
                updateNavBadges();
                showToast('Створено справу в Базі клієнтів для «' + linkedCl.full_name + '»', 'safe');
              });
          }
        };

        if (isServerClientsMode()) {
          if (np.planerCaseId || np.kiasNumber) {
            apiGetJson('/cases/find', { id: np.planerCaseId || '', kias: np.kiasNumber || '' })
              .then(function (res) {
                var foundCase = res && res.caseItem ? normalizeClientCaseRecord(res.caseItem) : null;
                applyNakaz10Matched(foundCase);
              })
              .catch(function () {
                if (isManual) applyNakaz10Matched(null);
              });
          } else if (isManual) {
            applyNakaz10Matched(null);
          }
        } else {
          var matchCase = null;
          if (np.planerCaseId) {
            matchCase = state.db.ClientCases.find(function (cc) { return cc.id === np.planerCaseId; });
          }
          if (!matchCase && np.kiasNumber) {
            var kLower = String(np.kiasNumber).trim().toLowerCase();
            matchCase = state.db.ClientCases.find(function (cc) { return String(cc.kias_number || '').trim().toLowerCase() === kLower; });
          }
          applyNakaz10Matched(matchCase);
        }
      } else if (event.data.type === 'bpd:theme-changed') {
        var wantDark = event.data.theme === 'dark';
        var curDark = document.documentElement.classList.contains('dark');
        if (wantDark !== curDark) {
          document.documentElement.classList.toggle('dark', wantDark);
          syncThemeKeys(wantDark);
          updateThemeUI();
        }
      } else if (event.data.type === 'bpd:bvpd-state') {
        moduleHeaderState.bvpdHasAiKey = Boolean(event.data.hasAiKey);
        var aiDot = document.getElementById('header-bvpd-ai-dot');
        if (aiDot) {
          aiDot.className = 'w-2 h-2 rounded-full ' + (moduleHeaderState.bvpdHasAiKey ? 'bg-light-safe dark:bg-dark-safe' : 'bg-light-on-surface-variant/40 dark:bg-dark-on-surface-variant/40');
        }
      } else if (event.data.type === 'bpd:nakaz10-state') {
        if (typeof event.data.casesCount === 'number') {
          moduleHeaderState.nakaz10CasesCount = event.data.casesCount;
          var nBadge = document.getElementById('header-n10-cases-count');
          if (nBadge) nBadge.textContent = String(event.data.casesCount);
        }
        if (event.data.activeTab) {
          updateNakaz10SubbarActive(String(event.data.activeTab));
        }
      }
    });
  }

  function bootstrap() {
    syncThemeKeys(document.documentElement.classList.contains('dark'));
    updateThemeUI();
    try {
      if (localStorage.getItem(CFG.STORAGE_KEYS.sidebar) === '1') {
        document.getElementById('sidebar').classList.add('is-collapsed');
      }
    } catch (e) {}

    bindGlobalListeners();

    idbGet(CFG.STORAGE_KEYS.db).then(function (idbCached) {
      if (idbCached && Array.isArray(idbCached.Bureaus) && Array.isArray(idbCached.Staff)) {
        state.db = applyPendingOutboxToDb(normalizeDbStructure(idbCached));
        recalculateDeadlines(false);
      }
      return loadData(true);
    }).then(function () {
      var ssoStaff = (!state.ssoLoggedOut && !state.requiresPinLogin && state.accessAuth && state.accessAuth.staffId)
        ? getStaffById(state.accessAuth.staffId)
        : null;
      if (ssoStaff && ssoStaff.is_active !== false) {
        enterApp(ssoStaff);
      } else if (!state.requiresPinLogin) {
        var savedStaffId = '';
        try { savedStaffId = localStorage.getItem(CFG.STORAGE_KEYS.session) || ''; } catch (e) {}
        var savedUser = savedStaffId ? getStaffById(savedStaffId) : null;
        if (savedUser && savedUser.is_active !== false) {
          enterApp(savedUser);
        } else {
          showAuthScreen();
        }
      } else {
        showAuthScreen();
      }
    });

    global.__bpdCheckAppUpdate = checkForAppUpdate;

    setInterval(function () {
      if (state.currentUser && !document.hidden && getApiUrl()) {
        loadData(true);
      }
    }, 120000);

    setTimeout(function () {
      checkForAppUpdate({});
    }, 15000);

    setInterval(function () {
      if (!document.hidden) {
        checkForAppUpdate({});
      }
    }, 300000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
