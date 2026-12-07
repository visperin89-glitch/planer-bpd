(function (global) {
  'use strict';

  var LEGACY_PROFILE_STORAGE_KEY = 'bpd_nakaz10_profile_v1';
  var LEGACY_DRAFT_STORAGE_KEY = 'bpd_nakaz10_draft_v1';
  var CASES_STORAGE_KEY = 'bpd_nakaz10_cases_v1';
  var PROFILES_STORAGE_KEY = 'bpd_nakaz10_profiles_v1';
  var THEME_STORAGE_KEY = 'bpd_nakaz10_theme_v1';

  function generateId(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function createDefaultProfile() {
    return {
      employeePib: '',
      employeeInitials: '',
      employeeSignatureName: '',
      employeeRole: 'юрист/начальник',
      bureauName: 'назва бюро',
      employeePositionText: [
        'юрист/начальник (назва бюро)',
        'Одеського відділу надання безоплатної',
        'правничої допомоги Південного управління',
        'надання безоплатної правничої допомоги',
        'Південного міжрегіонального центру',
        'з надання безоплатної правничої допомоги'
      ].join('\n'),
      bureauAddress: '',
      bureauPhone: '',
      bureauEmail: '',
      bureauPost: '',
      bureauOtherContact: '',
      reviewerSignatureName: 'Ігор ТУРОВСЬКИЙ',
      reviewerPositionText: [
        'начальник Одеського відділу надання',
        'безоплатної правничої допомоги Південного',
        'управління надання безоплатної правничої',
        'допомоги Південного міжрегіонального центру',
        'з надання безоплатної правничої допомоги'
      ].join('\n')
    };
  }

  function createDefaultCase() {
    return {
      planerClientId: '',
      planerCaseId: '',
      clientPib: '',
      kiasNumber: '',
      orderDate: '',
      orderNumber: '',
      poaDate: '',
      poaNumber: '',
      meetingDate: '',
      meetingFormat: 'очний',
      meetingFormatOther: '',
      meetingPlace: '',
      issueSummary: '',
      clientPhone: '',
      clientEmail: '',
      clientPost: '',
      clientOtherContact: '',
      titul: {
        orderGrantNumber: '',
        orderGrantDate: '',
        orderClientName: '',
        serviceType: 'складення документів процесуального характеру',
        disputeSubject: '',
        courtName: '',
        caseNumber: '',
        proceedingNumber: '',
        startDate: '',
        endDate: ''
      },
      dodatok1: {
        meetingType: 'first',
        repeatNumber: '',
        dateAgreed: 'within7',
        providedDocs: [{ name: '', issuer: '', date: '' }],
        neededDocs: [{ name: '', source: '' }],
        desiredResult: '',
        expl51: true,
        expl52: true,
        expl53: true,
        expl54: true,
        expl55: false,
        expl55Text: '',
        positionAgreed: 'yes',
        agreedPositionText: '',
        notAgreedDocs: false,
        notAgreedMeeting: false,
        notAgreedOther: false,
        notAgreedOtherText: '',
        nextActions: [{ action: '', byWorker: true, byClient: false, deadline: '' }],
        commAfterAction: true,
        commAfterDocs: true,
        commNewFacts: true,
        commOther: false,
        commOtherText: '',
        recording: 'no',
        recordingMethod: '',
        recordingConsent: '',
        consentForm: '',
        consentFormOther: '',
        refusedSign: 'no',
        refusalReason: '',
        includeSignInitials: true
      },
      dodatok2: {
        actDate: '',
        actPlace: '',
        docs: [{ name: '', pages: '', notes: '' }]
      },
      dodatok3: {
        questionText: '',
        satisfaction: '',
        informing: '',
        clarity: '',
        comments: ''
      },
      dodatok4: {
        serviceDrafting: false,
        serviceRepresentation: false,
        procCivil: false,
        procAdmin: false,
        procCommercial: false,
        procOther: false,
        procOtherText: '',
        stageNotOpened: false,
        stageFirst: false,
        stageAppeal: false,
        stageCassation: false,
        stageNewlyDiscovered: false,
        stageOther: false,
        stageOtherText: '',
        firstMeetingDate: '',
        delayReason: '',
        preparedDocs: [{ name: '', date: '', remarks: '' }],
        representation: [{ date: '', authority: '', form: '', result: '' }],
        appeals: [{ dateReg: '', summary: '', measures: '' }],
        resultSummary: '',
        decisions: '',
        furtherActions: '',
        fbProposed: '',
        fbNotProposedReason: '',
        fbFact: '',
        fbOtherReason: '',
        fbInDossier: '',
        fbNotAttachedReason: '',
        completionGrounds: '',
        notes: '',
        reportDate: '',
        checkedDate: ''
      }
    };
  }

  function mergeDeep(target, source) {
    if (!source || typeof source !== 'object') return target;
    Object.keys(target).forEach(function (key) {
      var val = source[key];
      if (val === undefined) return;
      if (Array.isArray(target[key])) {
        if (Array.isArray(val)) {
          target[key] = val.map(function (item) {
            return item && typeof item === 'object' ? Object.assign({}, item) : item;
          });
        }
      } else if (target[key] && typeof target[key] === 'object') {
        if (val && typeof val === 'object') {
          mergeDeep(target[key], val);
        }
      } else {
        target[key] = val;
      }
    });
    return target;
  }

  function safeReadJson(key) {
    try {
      var raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function deriveProfileDisplayName(profile, idx) {
    var init = String((profile && profile.employeeInitials) || '').trim();
    var pib = String((profile && profile.employeePib) || '').trim();
    var bureau = String((profile && profile.bureauName) || '').trim();
    var base = init || pib || ('Профіль ' + (idx + 1));
    if (bureau && bureau !== 'назва бюро') {
      return base + ' (' + bureau + ')';
    }
    return base;
  }

  function initStores() {
    var profilesStore = safeReadJson(PROFILES_STORAGE_KEY);
    if (!profilesStore || !Array.isArray(profilesStore.items) || profilesStore.items.length === 0) {
      var legacyProfile = safeReadJson(LEGACY_PROFILE_STORAGE_KEY);
      var firstProfile = mergeDeep(createDefaultProfile(), legacyProfile);
      var profId = generateId('prof');
      profilesStore = {
        activeId: profId,
        items: [{
          id: profId,
          name: deriveProfileDisplayName(firstProfile, 0),
          data: firstProfile
        }]
      };
    } else {
      profilesStore.items = profilesStore.items.map(function (item, idx) {
        var data = mergeDeep(createDefaultProfile(), item && item.data);
        return {
          id: (item && item.id) || generateId('prof'),
          name: (item && item.name) || deriveProfileDisplayName(data, idx),
          data: data
        };
      });
    }

    var casesStore = safeReadJson(CASES_STORAGE_KEY);
    if (!casesStore || !Array.isArray(casesStore.items) || casesStore.items.length === 0) {
      var legacyCase = safeReadJson(LEGACY_DRAFT_STORAGE_KEY);
      var firstCase = mergeDeep(createDefaultCase(), legacyCase);
      var caseId = generateId('case');
      casesStore = {
        activeId: caseId,
        deletedIds: {},
        items: [{
          id: caseId,
          updatedAt: new Date().toISOString(),
          data: firstCase
        }]
      };
    } else {
      if (!casesStore.deletedIds || typeof casesStore.deletedIds !== 'object') {
        casesStore.deletedIds = {};
      }
      casesStore.items = casesStore.items.map(function (item) {
        return {
          id: (item && item.id) || generateId('case'),
          updatedAt: (item && item.updatedAt) || new Date().toISOString(),
          data: mergeDeep(createDefaultCase(), item && item.data)
        };
      });
    }

    var activeCaseItem = casesStore.items.find(function (it) { return it.id === casesStore.activeId; }) || casesStore.items[0];
    casesStore.activeId = activeCaseItem.id;

    var activeProfileItem = profilesStore.items.find(function (it) { return it.id === profilesStore.activeId; }) || profilesStore.items[0];
    profilesStore.activeId = activeProfileItem.id;

    return {
      casesStore: casesStore,
      profilesStore: profilesStore,
      activeCaseItem: activeCaseItem,
      activeProfileItem: activeProfileItem
    };
  }

  var initial = initStores();
  var state = {
    casesStore: initial.casesStore,
    profilesStore: initial.profilesStore,
    caseData: initial.activeCaseItem.data,
    profile: initial.activeProfileItem.data,
    initialsCustom: false,
    sigNameCustom: false,
    orderClientCustom: false
  };

  function recomputeProfileFlags() {
    var empInit = String(state.profile.employeeInitials || '').trim();
    var empSig = String(state.profile.employeeSignatureName || '').trim();
    state.initialsCustom = !!(empInit && empInit !== global.DocxEngine.deriveInitials(state.profile.employeePib));
    state.sigNameCustom = !!(empSig && empSig !== global.DocxEngine.deriveSignatureName(state.profile.employeePib));
  }

  function recomputeCaseFlags() {
    var oc = String((state.caseData.titul && state.caseData.titul.orderClientName) || '').trim();
    state.orderClientCustom = !!(oc && oc !== global.DocxEngine.deriveOrderClientName(state.caseData.clientPib));
  }

  function showToast(message, type) {
    var container = document.getElementById('toastContainer');
    if (!container) return;
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' toast-' + type : '');
    var txt = document.createElement('span');
    txt.textContent = message;
    var prog = document.createElement('div');
    prog.className = 'toast-progress';
    el.appendChild(txt);
    el.appendChild(prog);
    container.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3600);
  }

  var saveTimer = null;

  function syncActiveStoreMetadata() {
    var activeCaseItem = state.casesStore.items.find(function (it) { return it.id === state.casesStore.activeId; });
    if (activeCaseItem) {
      activeCaseItem.data = state.caseData;
      activeCaseItem.updatedAt = new Date().toISOString();
    }
    var activeProfIdx = state.profilesStore.items.findIndex(function (it) { return it.id === state.profilesStore.activeId; });
    if (activeProfIdx !== -1) {
      var activeProf = state.profilesStore.items[activeProfIdx];
      activeProf.data = state.profile;
      activeProf.name = deriveProfileDisplayName(state.profile, activeProfIdx);
    }
  }

  var activeTabId = 'common';

  function notifyParentNakaz10State(tabName) {
    if (tabName) activeTabId = tabName;
    if (global.parent && global.parent !== global) {
      try {
        var targetOrigin = global.location.protocol === 'file:' ? '*' : global.location.origin;
        global.parent.postMessage({
          type: 'bpd:nakaz10-state',
          casesCount: state.casesStore.items.length,
          activeTab: activeTabId
        }, targetOrigin);
      } catch (e) {}
    }
  }

  function updateHeaderBadges() {
    var badge = document.getElementById('casesCountBadge');
    if (badge) {
      badge.textContent = String(state.casesStore.items.length);
    }
    var sel = document.getElementById('profileSelector');
    if (sel) {
      var activeProfIdx = state.profilesStore.items.findIndex(function (it) { return it.id === state.profilesStore.activeId; });
      if (activeProfIdx !== -1 && sel.options[activeProfIdx]) {
        sel.options[activeProfIdx].textContent = state.profilesStore.items[activeProfIdx].name;
      }
    }
    notifyParentNakaz10State(activeTabId);
  }

  var saveTimer = null;
  var cloudSaveTimer = null;
  var cloudStaffId = '';
  var cloudBureauId = '';
  var handoffActiveId = '';

  function isCloudApiAvailable() {
    if (!global.location) return false;
    var proto = global.location.protocol;
    var host = (global.location.hostname || '').toLowerCase();
    if (proto === 'file:' || host === 'localhost' || host === '127.0.0.1' || /\.github\.io$/i.test(host)) {
      return false;
    }
    return true;
  }

  function scheduleCloudUpsert(caseItem) {
    if (!isCloudApiAvailable() || !cloudStaffId || !caseItem || !caseItem.id) return;
    if (cloudSaveTimer) clearTimeout(cloudSaveTimer);
    cloudSaveTimer = setTimeout(function () {
      cloudSaveTimer = null;
      fetch('/api/nakaz10/cases', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert',
          staffId: cloudStaffId,
          bureauId: cloudBureauId,
          caseItem: caseItem
        })
      }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (res) {
        if (res && res.ok) {
          var status = document.getElementById('saveStatus');
          if (status) {
            var now = new Date();
            var hh = String(now.getHours()).padStart(2, '0');
            var mm = String(now.getMinutes()).padStart(2, '0');
            status.textContent = 'Збережено в хмарі о ' + hh + ':' + mm;
          }
        }
      }).catch(function () {
        var status = document.getElementById('saveStatus');
        if (status) status.textContent = 'Збережено локально (офлайн)';
      });
    }, 1200);
  }

  function saveStateNow(skipCloud) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    syncActiveStoreMetadata();
    updateHeaderBadges();
    try {
      global.localStorage.setItem(CASES_STORAGE_KEY, JSON.stringify(state.casesStore));
      global.localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(state.profilesStore));
      var status = document.getElementById('saveStatus');
      if (status) {
        var now = new Date();
        var hh = String(now.getHours()).padStart(2, '0');
        var mm = String(now.getMinutes()).padStart(2, '0');
        status.textContent = 'Збережено о ' + hh + ':' + mm;
      }
    } catch (e) {
      // localStorage може бути заблокований політиками браузера
    }
    if (!skipCloud) {
      var activeCase = state.casesStore.items.find(function (it) { return it.id === state.casesStore.activeId; });
      if (activeCase) scheduleCloudUpsert(activeCase);
      if (typeof global.__postNakaz10SyncToPlaner === 'function') {
        global.__postNakaz10SyncToPlaner(false);
      }
    }
  }

  function scheduleSave() {
    var status = document.getElementById('saveStatus');
    if (status) {
      status.textContent = 'Збереження…';
    }
    if (saveTimer) {
      clearTimeout(saveTimer);
    }
    saveTimer = setTimeout(saveStateNow, 300);
  }

  function getByPath(path) {
    var parts = path.split('.');
    var root = parts[0] === 'profile' ? state.profile : state.caseData;
    var cur = root;
    for (var i = 1; i < parts.length; i++) {
      if (cur == null) return '';
      cur = cur[parts[i]];
    }
    return cur;
  }

  function setByPath(path, value) {
    var parts = path.split('.');
    var cur = parts[0] === 'profile' ? state.profile : state.caseData;
    for (var i = 1; i < parts.length - 1; i++) {
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  }

  function setCheckboxBoundValue(path, checked) {
    setByPath(path, !!checked);
    var els = document.querySelectorAll('[data-bind="' + path + '"]');
    for (var i = 0; i < els.length; i++) {
      if (els[i].type === 'checkbox') {
        els[i].checked = !!checked;
      }
    }
  }

  function setRadioBoundValue(path, value) {
    setByPath(path, value);
    var els = document.querySelectorAll('[data-bind="' + path + '"]');
    for (var i = 0; i < els.length; i++) {
      if (els[i].type === 'radio') {
        els[i].checked = String(value || '') === els[i].value;
      }
    }
  }

  function syncBindingsToDom() {
    var els = document.querySelectorAll('[data-bind]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var path = el.getAttribute('data-bind');
      var val = getByPath(path);
      if (el.type === 'checkbox') {
        el.checked = !!val;
      } else if (el.type === 'radio') {
        el.checked = String(val || '') === el.value;
      } else {
        el.value = val == null ? '' : String(val);
      }
    }
    updateConditionalVisibility();
    updateSignaturePreview();
    updateWorkingDaysHint();
    updateTitulPreview();
    updateAnketaCardsState();
    scheduleDocPreviewUpdate(true);
  }

  var PREVIEW_DOC_IDS = ['dodatok1', 'dodatok2', 'dodatok3', 'dodatok4'];
  var PREVIEW_DOC_LABELS = {
    dodatok1: 'Додаток 1: Протокол узгодження (А4)',
    dodatok2: 'Додаток 2: Акт приймання-передавання (А4)',
    dodatok3: 'Додаток 3: Анкета зворотного зв’язку (А4)',
    dodatok4: 'Додаток 4: Звіт про надання БВПД (А4)'
  };
  var dirtyPreviews = { dodatok1: true, dodatok2: true, dodatok3: true, dodatok4: true };
  var previewTimer = null;
  var activeModalPreviewDocId = '';

  function updatePageIndicatorUi(docId, currentPage, pageCount) {
    var total = Math.max(1, pageCount || 1);
    var cur = Math.max(1, Math.min(total, currentPage || 1));
    var ind = document.getElementById('pageIndicator_' + docId);
    if (ind) ind.textContent = 'Стор. ' + cur + ' / ' + total;
    var prevBtn = document.querySelector('[data-page-prev="' + docId + '"]');
    var nextBtn = document.querySelector('[data-page-next="' + docId + '"]');
    if (prevBtn) prevBtn.disabled = cur <= 1 || total <= 1;
    if (nextBtn) nextBtn.disabled = cur >= total || total <= 1;
  }

  function updateModalPageIndicatorUi(currentPage, pageCount) {
    var total = Math.max(1, pageCount || 1);
    var cur = Math.max(1, Math.min(total, currentPage || 1));
    var ind = document.getElementById('modalPageIndicator');
    if (ind) ind.textContent = 'Стор. ' + cur + ' / ' + total;
    var prevBtn = document.getElementById('btnModalPagePrev');
    var nextBtn = document.getElementById('btnModalPageNext');
    if (prevBtn) prevBtn.disabled = cur <= 1 || total <= 1;
    if (nextBtn) nextBtn.disabled = cur >= total || total <= 1;
  }

  function renderDocPreview(docId) {
    if (PREVIEW_DOC_IDS.indexOf(docId) === -1 || !global.DocPreview) return;
    var viewport = document.getElementById('previewViewport_' + docId);
    if (viewport) {
      var res = global.DocPreview.render(docId, viewport, state.caseData, state.profile);
      updatePageIndicatorUi(docId, res.currentPage, res.pageCount);
      dirtyPreviews[docId] = false;
    }
    if (activeModalPreviewDocId === docId) {
      var modalVp = document.getElementById('docPreviewModalViewport');
      if (modalVp) {
        var mRes = global.DocPreview.render(docId, modalVp, state.caseData, state.profile);
        updateModalPageIndicatorUi(mRes.currentPage, mRes.pageCount);
      }
    }
  }

  function scheduleDocPreviewUpdate(immediate) {
    PREVIEW_DOC_IDS.forEach(function (id) {
      dirtyPreviews[id] = true;
    });
    var targetId = PREVIEW_DOC_IDS.indexOf(activeTabId) !== -1
      ? activeTabId
      : (activeModalPreviewDocId || '');
    if (!targetId) return;

    if (immediate) {
      clearTimeout(previewTimer);
      renderDocPreview(targetId);
    } else {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(function () {
        renderDocPreview(targetId);
      }, 120);
    }
  }

  function updateAnketaCardsState() {
    var ank = state.caseData.dodatok3 || {};
    var cards = document.querySelectorAll('.anketa-card[data-anketa-group]');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var key = card.getAttribute('data-anketa-group');
      var selected = !!(ank[key] && String(ank[key]).trim());
      card.classList.toggle('is-selected', selected);
      var mark = card.querySelector('.anketa-card-mark');
      if (mark) mark.textContent = selected ? '☑' : '☐';
    }
  }

  function updateConditionalVisibility() {
    var formatOther = document.getElementById('wrap_meetingFormatOther');
    if (formatOther) {
      formatOther.hidden = state.caseData.meetingFormat !== 'other';
    }
    var repeatWrap = document.getElementById('wrap_p1_repeatNumber');
    if (repeatWrap) {
      repeatWrap.hidden = state.caseData.dodatok1.meetingType !== 'repeat';
    }
    var consentOther = document.getElementById('p1_consentFormOther');
    if (consentOther) {
      consentOther.hidden = state.caseData.dodatok1.consentForm !== 'other';
    }
    var titulRep = document.getElementById('wrap_titul_representation');
    var prevRep = document.getElementById('prevTitulRepBlock');
    var isRep = (state.caseData.titul && state.caseData.titul.serviceType) === 'здійснення представництва інтересів';
    if (titulRep) {
      titulRep.hidden = !isRep;
    }
    if (prevRep) {
      prevRep.hidden = !isRep;
    }
  }

  function updateTitulPreview() {
    var preview = document.getElementById('a4Preview');
    if (!preview) return;
    var c = state.caseData;
    var p = state.profile;
    var t = c.titul || {};

    function setTxt(id, txt) {
      var el = document.getElementById(id);
      if (el) el.textContent = txt;
    }

    var clientPib = String(c.clientPib || '').trim();
    var clientParts = clientPib ? clientPib.split(/\s+/).filter(Boolean) : [];
    var orderClient = String(t.orderClientName || '').trim() ||
      global.DocxEngine.deriveOrderClientName(clientPib) ||
      '___________________';
    var order1Date = global.DocxEngine.formatDateUkFull(t.orderGrantDate);
    var order1Num = String(t.orderGrantNumber || '').trim() || '________________';
    var order2Date = global.DocxEngine.formatDateUkFull(c.orderDate);
    var order2Num = String(c.orderNumber || '').trim() || '________________';
    var rawBureau = String(p.bureauName || '').trim();
    var bureauText = (rawBureau && rawBureau !== 'назва бюро') ? (' ' + rawBureau) : '';
    var serviceType = String(t.serviceType || 'складення документів процесуального характеру');
    var dispute = String(t.disputeSubject || '').trim() ||
      String(c.issueSummary || '').trim() ||
      '________________________________________';

    setTxt('prevTitulKias', String(c.kiasNumber || '').trim() || '___________________');
    setTxt('prevTitulOrder1Date', order1Date);
    setTxt('prevTitulOrder1Number', order1Num);
    setTxt('prevTitulOrderClient1', orderClient);
    setTxt('prevTitulOrder2Date', order2Date);
    setTxt('prevTitulOrder2Number', order2Num);
    setTxt('prevTitulOrderClient2', orderClient);
    setTxt('prevTitulEmpName', String(p.employeePib || '').trim() || '___________________');
    setTxt('prevTitulEmpPos', String(p.employeeRole || 'юрист/начальник').trim());
    setTxt('prevTitulEmpBureau', bureauText);
    setTxt('prevTitulClientLast', clientParts.length > 0 ? clientParts[0] : '___________________');
    setTxt('prevTitulClientFirstMid', clientParts.length > 1 ? clientParts.slice(1).join(' ') : '');
    setTxt('prevTitulServiceType', serviceType);
    setTxt('prevTitulDispute', dispute);
    setTxt('prevTitulCourt', String(t.courtName || '').trim() || '_______________________________');
    setTxt('prevTitulCaseNum', String(t.caseNumber || '').trim() || '_____________');
    setTxt('prevTitulProcNum', String(t.proceedingNumber || '').trim() || '_____________');
    setTxt('prevTitulStartDate', global.DocxEngine.formatDateUkQuoted(t.startDate));
    setTxt('prevTitulEndDate', global.DocxEngine.formatDateUkQuoted(t.endDate));
  }

  function updateWorkingDaysHint() {
    var containers = [
      document.getElementById('workingDaysHint'),
      document.getElementById('workingDaysHintP1')
    ].filter(Boolean);
    if (containers.length === 0) return;

    var orderDate = state.caseData.orderDate;
    var meetingDate = state.caseData.meetingDate;
    var wd = global.DocxEngine.countWorkingDays(orderDate, meetingDate);

    if (wd === null) {
      containers.forEach(function (el) {
        el.hidden = true;
        el.innerHTML = '';
      });
      return;
    }

    var cls = 'working-days-hint ';
    var text = '';
    var suggestValue = '';
    var suggestLabel = '';

    if (wd < 0) {
      cls += 'is-error';
      text = 'Увага: дата конфіденційної зустрічі раніша за дату наказу про уповноваження.';
    } else if (wd <= 7) {
      cls += 'is-ok';
      text = 'Між наказом і зустріччю: ' + wd + ' роб. дн. (у межах 7 робочих днів).';
      if (state.caseData.dodatok1.dateAgreed !== 'within7') {
        suggestValue = 'within7';
        suggestLabel = 'Позначити «у межах 7 днів»';
      }
    } else {
      cls += 'is-warn';
      text = 'Між наказом і зустріччю: ' + wd + ' роб. дн. (поза межами 7 робочих днів).';
      if (state.caseData.dodatok1.dateAgreed !== 'beyond7') {
        suggestValue = 'beyond7';
        suggestLabel = 'Позначити «поза межами 7 днів»';
      }
    }

    containers.forEach(function (el) {
      el.hidden = false;
      el.className = cls;
      el.innerHTML = '';
      var span = document.createElement('span');
      span.textContent = text;
      el.appendChild(span);
      if (suggestValue) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'working-days-apply';
        btn.textContent = suggestLabel;
        btn.addEventListener('click', function () {
          setRadioBoundValue('case.dodatok1.dateAgreed', suggestValue);
          updateWorkingDaysHint();
          scheduleSave();
        });
        el.appendChild(btn);
      }
    });
  }

  function updateSignaturePreview() {
    var box = document.getElementById('zvitSignaturePreview');
    if (!box) return;
    var empLines = String(state.profile.employeePositionText || '').split(/\r?\n/).filter(Boolean);
    var revLines = String(state.profile.reviewerPositionText || '').split(/\r?\n/).filter(Boolean);
    var empSig = (state.profile.employeeSignatureName || '').trim() ||
      global.DocxEngine.deriveSignatureName(state.profile.employeePib) || '[ПІБ працівника]';
    var revSig = (state.profile.reviewerSignatureName || '').trim() || '[ПІБ керівника]';

    function renderLines(lines, sig) {
      if (lines.length === 0) lines = ['[Посада]'];
      return lines.map(function (line, idx) {
        var safeLine = escapeHtml(line);
        if (idx === lines.length - 1) {
          return '<div class="sig-box-line"><span>' + safeLine + '</span><strong>' + escapeHtml(sig) + '</strong></div>';
        }
        return '<div>' + safeLine + '</div>';
      }).join('');
    }

    box.innerHTML =
      '<div><div style="color:#64748b;font-size:11px;margin-bottom:4px;">Уповноважений працівник:</div>' +
      renderLines(empLines, empSig) + '</div>' +
      '<div><div style="color:#64748b;font-size:11px;margin-bottom:4px;">Перевірено:</div>' +
      renderLines(revLines, revSig) + '</div>';
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // =========================================================================
  // РЕНДЕР ДИНАМІЧНИХ ТАБЛИЦЬ (ТОЧКОВО ПО КЛЮЧУ)
  // =========================================================================
  var TABLE_CONFIGS = {
    providedDocs: {
      containerId: 'list_p1_providedDocs',
      getRows: function () { return state.caseData.dodatok1.providedDocs; },
      rowClass: 'dyn-row-3',
      columns: [
        { key: 'name', label: 'Назва документа', placeholder: 'Копія паспорта, рішення суду...' },
        { key: 'issuer', label: 'Ким виданий', placeholder: 'Орган / установа' },
        { key: 'date', label: 'Дата видачі', type: 'date' }
      ]
    },
    neededDocs: {
      containerId: 'list_p1_neededDocs',
      getRows: function () { return state.caseData.dodatok1.neededDocs; },
      rowClass: 'dyn-row-2',
      columns: [
        { key: 'name', label: 'Назва документа', placeholder: 'Довідка, витяг...' },
        { key: 'source', label: 'Хто має надати / де отримати', placeholder: 'Клієнт / ЦНАП / суд' }
      ]
    },
    nextActions: {
      containerId: 'list_p1_nextActions',
      getRows: function () { return state.caseData.dodatok1.nextActions; },
      rowClass: 'dyn-row-actions',
      columns: [
        { key: 'action', label: 'Дія', placeholder: 'Підготувати заяву, подати запит...' },
        { type: 'who', label: 'Хто виконує' },
        { key: 'deadline', label: 'Орієнтовний строк', placeholder: 'Напр.: до 10.12.2026' }
      ]
    },
    p2Docs: {
      containerId: 'list_p2_docs',
      getRows: function () { return state.caseData.dodatok2.docs; },
      rowClass: 'dyn-row-akt',
      columns: [
        { key: 'name', label: 'Найменування документа', placeholder: 'Копія договору / паспорта...' },
        { key: 'pages', label: 'Кількість арк.', placeholder: '2' },
        { key: 'notes', label: 'Особливі відмітки', placeholder: 'Копія завірена / без зауважень' }
      ]
    },
    preparedDocs: {
      containerId: 'list_p4_preparedDocs',
      getRows: function () { return state.caseData.dodatok4.preparedDocs; },
      rowClass: 'dyn-row-zvit-prep',
      columns: [
        { key: 'name', label: 'Найменування документа', placeholder: 'Позовна заява, клопотання...' },
        { key: 'date', label: 'Дата передачі/подання', type: 'date' },
        { key: 'remarks', label: 'Зауваження клієнта (так/ні; чи обґрунтовані)', placeholder: 'ні' }
      ]
    },
    representation: {
      containerId: 'list_p4_representation',
      getRows: function () { return state.caseData.dodatok4.representation; },
      rowClass: 'dyn-row-zvit-rep',
      columns: [
        { key: 'date', label: 'Дата', type: 'date' },
        { key: 'authority', label: 'Орган/установа/особа', placeholder: 'Суд / орган' },
        { key: 'form', label: 'Форма участі', placeholder: 'особисто / дистанційно' },
        { key: 'result', label: 'Результат / рішення', placeholder: 'Відкладено / ухвалено рішення' }
      ]
    },
    appeals: {
      containerId: 'list_p4_appeals',
      getRows: function () { return state.caseData.dodatok4.appeals; },
      rowClass: 'dyn-row-zvit-appeal',
      columns: [
        { key: 'dateReg', label: 'Дата та реєстр. № звернення', placeholder: '12.10.2026 № 45' },
        { key: 'summary', label: 'Короткий зміст звернення', placeholder: 'Зміст...' },
        { key: 'measures', label: 'Вжиті заходи', placeholder: 'Надано розʼяснення...' }
      ]
    }
  };

  function renderTableByKey(tableKey) {
    var cfg = TABLE_CONFIGS[tableKey];
    if (!cfg) return;
    var container = document.getElementById(cfg.containerId);
    if (!container) return;
    var rows = cfg.getRows();
    container.innerHTML = '';

    if (!rows || rows.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'empty-table-note';
      empty.textContent = 'Рядків немає — у документі залишаться порожні графи для заповнення від руки.';
      container.appendChild(empty);
      return;
    }

    rows.forEach(function (row, idx) {
      var rowEl = document.createElement('div');
      rowEl.className = 'dyn-row ' + cfg.rowClass;

      cfg.columns.forEach(function (col) {
        var cell = document.createElement('div');
        cell.className = 'dyn-cell';
        var lbl = document.createElement('label');
        lbl.textContent = col.label;
        cell.appendChild(lbl);

        if (col.type === 'who') {
          var wrap = document.createElement('div');
          wrap.className = 'who-checks';
          ['byWorker', 'byClient'].forEach(function (k, kIdx) {
            var chLbl = document.createElement('label');
            chLbl.className = 'check-row';
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !!row[k];
            cb.addEventListener('change', function () {
              row[k] = cb.checked;
              scheduleSave();
              scheduleDocPreviewUpdate(true);
            });
            chLbl.appendChild(cb);
            chLbl.appendChild(document.createTextNode(kIdx === 0 ? 'працівник' : 'клієнт'));
            wrap.appendChild(chLbl);
          });
          cell.appendChild(wrap);
        } else {
          var inp = document.createElement('input');
          inp.type = col.type || 'text';
          inp.value = row[col.key] || '';
          if (col.key === 'authority') inp.setAttribute('list', 'bpdDirectoryOrgsList');
          if (col.placeholder) inp.placeholder = col.placeholder;
          inp.addEventListener(col.type === 'date' ? 'change' : 'input', function () {
            row[col.key] = inp.value;
            scheduleSave();
            scheduleDocPreviewUpdate(col.type === 'date');
          });
          cell.appendChild(inp);
        }
        rowEl.appendChild(cell);
      });

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-remove-row';
      delBtn.title = 'Видалити рядок';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', function () {
        rows.splice(idx, 1);
        renderTableByKey(tableKey);
        scheduleSave();
        scheduleDocPreviewUpdate(true);
      });
      rowEl.appendChild(delBtn);

      container.appendChild(rowEl);
    });
  }

  function renderAllDynamicTables() {
    Object.keys(TABLE_CONFIGS).forEach(renderTableByKey);
  }

  // =========================================================================
  // ПРОФІЛІ ЮРИСТІВ ТА РЕЄСТР СПРАВ
  // =========================================================================
  function renderProfileSelector() {
    var sel = document.getElementById('profileSelector');
    var delBtn = document.getElementById('btnDeleteProfile');
    if (!sel) return;
    sel.innerHTML = '';
    state.profilesStore.items.forEach(function (item, idx) {
      var opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = deriveProfileDisplayName(item.data, idx);
      opt.selected = item.id === state.profilesStore.activeId;
      sel.appendChild(opt);
    });
    if (delBtn) {
      delBtn.disabled = state.profilesStore.items.length <= 1;
    }
  }

  function switchActiveProfile(profileId) {
    saveStateNow();
    var target = state.profilesStore.items.find(function (it) { return it.id === profileId; });
    if (!target) return;
    state.profilesStore.activeId = target.id;
    state.profile = target.data;
    recomputeProfileFlags();
    renderProfileSelector();
    syncBindingsToDom();
    saveStateNow();
  }

  function switchActiveCase(caseId) {
    saveStateNow();
    var target = state.casesStore.items.find(function (it) { return it.id === caseId; });
    if (!target) return;
    state.casesStore.activeId = target.id;
    state.caseData = target.data;
    recomputeCaseFlags();
    syncBindingsToDom();
    renderAllDynamicTables();
    saveStateNow();
  }

  function createAndActivateNewCase() {
    saveStateNow();
    var newData = createDefaultCase();
    if (String(state.profile.bureauAddress || '').trim()) {
      newData.meetingPlace = state.profile.bureauAddress;
    }
    var newId = generateId('case');
    state.casesStore.items.unshift({
      id: newId,
      updatedAt: new Date().toISOString(),
      data: newData
    });
    state.casesStore.activeId = newId;
    state.caseData = newData;
    recomputeCaseFlags();
    syncBindingsToDom();
    renderAllDynamicTables();
    saveStateNow();
  }

  function formatUpdatedAt(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      return d.toLocaleDateString('uk-UA') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    } catch (e) {
      return '';
    }
  }

  function renderCasesList() {
    var listEl = document.getElementById('casesList');
    var searchEl = document.getElementById('casesSearchInput');
    if (!listEl) return;
    var q = String((searchEl && searchEl.value) || '').trim().toLowerCase();
    listEl.innerHTML = '';

    var filtered = state.casesStore.items.filter(function (item) {
      if (!q) return true;
      var pib = String((item.data && item.data.clientPib) || '').toLowerCase();
      var kias = String((item.data && item.data.kiasNumber) || '').toLowerCase();
      return pib.indexOf(q) !== -1 || kias.indexOf(q) !== -1;
    });

    if (filtered.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'empty-table-note';
      empty.textContent = 'Справ за вашим запитом не знайдено.';
      listEl.appendChild(empty);
      return;
    }

    filtered.forEach(function (item) {
      var isActive = item.id === state.casesStore.activeId;
      var card = document.createElement('div');
      card.className = 'case-item' + (isActive ? ' is-active' : '');

      var info = document.createElement('div');
      var titleRow = document.createElement('div');
      titleRow.className = 'case-item-title-row';

      var title = document.createElement('div');
      title.className = 'case-item-title';
      title.textContent = String((item.data && item.data.clientPib) || '').trim() || 'Без імені (чернетка справи)';
      titleRow.appendChild(title);

      var kias = String((item.data && item.data.kiasNumber) || '').trim();
      if (kias) {
        var kiasPill = document.createElement('span');
        kiasPill.className = 'case-kias-pill';
        kiasPill.textContent = kias;
        titleRow.appendChild(kiasPill);
      }

      if (isActive) {
        var badge = document.createElement('span');
        badge.className = 'case-badge';
        badge.textContent = 'Поточна';
        titleRow.appendChild(badge);
      }

      var meta = document.createElement('div');
      meta.className = 'case-item-meta';
      var parts = [];
      var summary = String((item.data && item.data.issueSummary) || '').trim();
      if (summary) parts.push(summary.length > 48 ? summary.slice(0, 48) + '…' : summary);
      if (item.updatedAt) parts.push('Оновлено: ' + formatUpdatedAt(item.updatedAt));
      meta.textContent = parts.join(' • ');

      info.appendChild(titleRow);
      info.appendChild(meta);

      var actions = document.createElement('div');
      actions.className = 'btn-group';

      if (!isActive) {
        var openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'btn btn-primary btn-sm';
        openBtn.textContent = 'Відкрити';
        openBtn.addEventListener('click', function () {
          switchActiveCase(item.id);
          closeCasesModal();
          showToast('Справу відкрито.', 'success');
        });
        actions.appendChild(openBtn);
      }

      var dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'btn btn-secondary btn-sm';
      dupBtn.textContent = 'Дублювати';
      dupBtn.addEventListener('click', function () {
        saveStateNow();
        var cloned = mergeDeep(createDefaultCase(), JSON.parse(JSON.stringify(item.data)));
        var newId = generateId('case');
        state.casesStore.items.unshift({
          id: newId,
          updatedAt: new Date().toISOString(),
          data: cloned
        });
        switchActiveCase(newId);
        renderCasesList();
        showToast('Справу дубльовано.', 'success');
      });
      actions.appendChild(dupBtn);

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-secondary btn-sm';
      delBtn.textContent = 'Видалити';
      delBtn.addEventListener('click', function () {
        if (state.casesStore.items.length <= 1) {
          if (!global.confirm('Це єдина справа у списку. Очистити її поля?')) return;
          state.caseData = createDefaultCase();
          if (String(state.profile.bureauAddress || '').trim()) {
            state.caseData.meetingPlace = state.profile.bureauAddress;
          }
          state.casesStore.items[0].data = state.caseData;
          syncBindingsToDom();
          renderAllDynamicTables();
          saveStateNow();
          renderCasesList();
          showToast('Справу очищено.', 'success');
          return;
        }
        if (!global.confirm('Видалити цю справу зі списку в браузері' + (isCloudApiAvailable() && cloudStaffId ? ' та хмарі D1' : '') + '?')) return;
        state.casesStore.items = state.casesStore.items.filter(function (it) { return it.id !== item.id; });
        if (!state.casesStore.deletedIds || typeof state.casesStore.deletedIds !== 'object') state.casesStore.deletedIds = {};
        state.casesStore.deletedIds[item.id] = new Date().toISOString();
        if (isCloudApiAvailable() && cloudStaffId) {
          fetch('/api/nakaz10/cases', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'delete', staffId: cloudStaffId, id: item.id })
          }).catch(function () {
            showToast('Видалено локально (хмарна синхронізація при підключенні)', 'info');
          });
        }
        if (isActive) {
          switchActiveCase(state.casesStore.items[0].id);
        } else {
          saveStateNow();
        }
        renderCasesList();
        showToast('Справу видалено.', 'success');
      });
      actions.appendChild(delBtn);

      card.appendChild(info);
      card.appendChild(actions);
      listEl.appendChild(card);
    });
  }

  function openCasesModal() {
    saveStateNow();
    var modal = document.getElementById('casesModal');
    var search = document.getElementById('casesSearchInput');
    if (!modal) return;
    if (search) search.value = '';
    renderCasesList();
    modal.hidden = false;
    if (search) search.focus();
  }

  function closeCasesModal() {
    var modal = document.getElementById('casesModal');
    if (modal) modal.hidden = true;
  }

  // =========================================================================
  // МОДАЛКА М'ЯКОЇ ВАЛІДАЦІЇ ПЕРЕД ГЕНЕРАЦІЄЮ
  // =========================================================================
  var pendingGenerateFn = null;

  function closeValidationModal() {
    var modal = document.getElementById('validationModal');
    if (modal) modal.hidden = true;
    pendingGenerateFn = null;
  }

  function openValidationModal(warnings, onProceed) {
    var modal = document.getElementById('validationModal');
    var list = document.getElementById('validationWarningsList');
    var sub = document.getElementById('validationModalSub');
    if (!modal || !list) {
      onProceed();
      return;
    }
    if (sub) {
      sub.textContent = 'Виявлено рекомендацій: ' + warnings.length + ' — можна виправити або продовжити';
    }
    pendingGenerateFn = onProceed;
    list.innerHTML = '';

    warnings.forEach(function (w) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'validation-item-btn';
      var msgSpan = document.createElement('span');
      msgSpan.textContent = w.message;
      var arrowSpan = document.createElement('span');
      arrowSpan.textContent = '→';
      arrowSpan.setAttribute('aria-hidden', 'true');
      btn.appendChild(msgSpan);
      btn.appendChild(arrowSpan);
      btn.addEventListener('click', function () {
        closeValidationModal();
        if (w.tab) switchTab(w.tab);
        if (w.fieldId) {
          var target = document.getElementById(w.fieldId);
          if (target) {
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            if (typeof target.focus === 'function') target.focus();
          }
        }
      });
      li.appendChild(btn);
      list.appendChild(li);
    });

    modal.hidden = false;
  }

  function runWithValidation(docIds, actionFn) {
    saveStateNow();
    var warnings = global.DocxEngine.validateCaseForDocs(docIds, state.caseData, state.profile);
    if (!warnings || warnings.length === 0) {
      actionFn();
      return;
    }
    openValidationModal(warnings, actionFn);
  }

  // =========================================================================
  // ІНІЦІАЛІЗАЦІЯ ПОДІЙ, ТЕМИ, ІНДИКАТОРА ВКЛАДОК ТА МОБІЛЬНОГО UI
  // =========================================================================
  function updateTabIndicator(activeBtn) {
    var indicator = document.getElementById('tabIndicator');
    if (!indicator || !activeBtn) return;
    if (activeBtn.offsetWidth === 0) return;
    indicator.style.width = activeBtn.offsetWidth + 'px';
    indicator.style.transform = 'translateX(' + activeBtn.offsetLeft + 'px)';
  }

  function switchTab(tabName) {
    activeTabId = tabName || 'common';
    var btns = document.querySelectorAll('.tab-btn');
    var activeBtn = null;
    for (var i = 0; i < btns.length; i++) {
      var isActive = btns[i].getAttribute('data-tab') === tabName;
      btns[i].classList.toggle('active', isActive);
      if (isActive) activeBtn = btns[i];
    }
    var panels = document.querySelectorAll('.tab-panel');
    for (var j = 0; j < panels.length; j++) {
      panels[j].classList.toggle('active', panels[j].id === 'tab-' + tabName);
    }
    if (activeBtn) {
      updateTabIndicator(activeBtn);
      if (typeof activeBtn.scrollIntoView === 'function') {
        activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
      }
    }
    if (PREVIEW_DOC_IDS.indexOf(tabName) !== -1) {
      global.requestAnimationFrame(function () {
        if (dirtyPreviews[tabName]) {
          renderDocPreview(tabName);
        } else if (global.DocPreview) {
          var vp = document.getElementById('previewViewport_' + tabName);
          if (vp) {
            global.DocPreview.rescale(vp);
            var total = vp.querySelectorAll('.a4-page-slot').length || 1;
            updatePageIndicatorUi(tabName, global.DocPreview.getCurrentPage(vp), total);
          }
        }
      });
    }
    notifyParentNakaz10State(activeTabId);
  }

  function applyExternalTheme(mode) {
    var isDark = mode === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      global.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch (e) {}
    var btn = document.getElementById('btnThemeToggle');
    if (btn) btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
  }

  function setupTheme() {
    var btn = document.getElementById('btnThemeToggle');
    if (!btn) return;
    function syncAria() {
      var isDark = document.documentElement.classList.contains('dark');
      btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    }
    syncAria();
    btn.addEventListener('click', function () {
      var isDark = document.documentElement.classList.toggle('dark');
      try {
        global.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
      } catch (e) {}
      syncAria();
      if (global.parent && global.parent !== global) {
        try {
          global.parent.postMessage({ type: 'bpd:theme-changed', theme: isDark ? 'dark' : 'light' }, global.location.origin);
        } catch (e) {}
      }
    });
  }

  function setupMobileControls() {
    var menuBtn = document.getElementById('btnMobileMenu');
    var menu = document.getElementById('mobileActionsMenu');
    if (menuBtn && menu) {
      function closeMenu() {
        menu.hidden = true;
        menuBtn.setAttribute('aria-expanded', 'false');
      }
      menuBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var nextHidden = !menu.hidden;
        menu.hidden = nextHidden;
        menuBtn.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
      });
      document.addEventListener('click', function (e) {
        if (!menu.hidden && !menu.contains(e.target) && e.target !== menuBtn) {
          closeMenu();
        }
      });
      var map = [
        ['btnMobNewCase', 'btnNewCase'],
        ['btnMobExportJson', 'btnExportJson'],
        ['btnMobImportJson', 'btnImportJson']
      ];
      map.forEach(function (pair) {
        var mob = document.getElementById(pair[0]);
        var orig = document.getElementById(pair[1]);
        if (mob && orig) {
          mob.addEventListener('click', function () {
            closeMenu();
            orig.click();
          });
        }
      });
    }

    // Перемикач Заповнення | Макет А4 на планшеті/телефоні
    var switchBtns = document.querySelectorAll('[data-titul-view]');
    var layout = document.getElementById('titulLayout');
    for (var s = 0; s < switchBtns.length; s++) {
      switchBtns[s].addEventListener('click', function () {
        var mode = this.getAttribute('data-titul-view');
        for (var k = 0; k < switchBtns.length; k++) {
          switchBtns[k].classList.toggle('is-active', switchBtns[k] === this);
        }
        if (layout) {
          layout.classList.toggle('is-preview-mode', mode === 'preview');
        }
      });
    }

    // Bottom-sheet для вибору документів на мобільному
    var docsToggle = document.getElementById('btnMobileDocsToggle');
    var drawer = document.getElementById('docSelectorDrawer');
    var backdrop = document.getElementById('mobileDocsBackdrop');
    if (docsToggle && drawer && backdrop) {
      function setDrawerOpen(open) {
        drawer.classList.toggle('is-open', open);
        backdrop.hidden = !open;
        docsToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      }
      docsToggle.addEventListener('click', function () {
        setDrawerOpen(!drawer.classList.contains('is-open'));
      });
      backdrop.addEventListener('click', function () {
        setDrawerOpen(false);
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          setDrawerOpen(false);
          if (menu) menu.hidden = true;
        }
      });
    }
  }

  function setupDocPreviews() {
    // Мобільний перемикач Заповнення | Макет А4 для Додатків 1-4
    var switchers = document.querySelectorAll('[data-preview-switch]');
    for (var s = 0; s < switchers.length; s++) {
      (function (sw) {
        var docId = sw.getAttribute('data-preview-switch');
        var btns = sw.querySelectorAll('[data-preview-view]');
        var layout = document.getElementById('layout_' + docId);
        for (var b = 0; b < btns.length; b++) {
          btns[b].addEventListener('click', function () {
            var mode = this.getAttribute('data-preview-view');
            for (var k = 0; k < btns.length; k++) {
              btns[k].classList.toggle('is-active', btns[k] === this);
            }
            if (layout) {
              layout.classList.toggle('is-preview-mode', mode === 'preview');
            }
            if (mode === 'preview') {
              global.requestAnimationFrame(function () {
                if (dirtyPreviews[docId]) {
                  renderDocPreview(docId);
                } else if (global.DocPreview) {
                  var vp = document.getElementById('previewViewport_' + docId);
                  if (vp) {
                    global.DocPreview.rescale(vp);
                    var total = vp.querySelectorAll('.a4-page-slot').length || 1;
                    updatePageIndicatorUi(docId, global.DocPreview.getCurrentPage(vp), total);
                  }
                }
              });
            }
          });
        }
      })(switchers[s]);
    }

    // Посторінкове прокручування та синхронізація індикатора сторінок
    PREVIEW_DOC_IDS.forEach(function (docId) {
      var vp = document.getElementById('previewViewport_' + docId);
      if (vp) {
        var scrollRaf = 0;
        vp.addEventListener('scroll', function () {
          if (scrollRaf) return;
          scrollRaf = global.requestAnimationFrame(function () {
            scrollRaf = 0;
            if (!global.DocPreview) return;
            var total = vp.querySelectorAll('.a4-page-slot').length || 1;
            updatePageIndicatorUi(docId, global.DocPreview.getCurrentPage(vp), total);
          });
        });
      }

      var prevBtn = document.querySelector('[data-page-prev="' + docId + '"]');
      var nextBtn = document.querySelector('[data-page-next="' + docId + '"]');
      if (prevBtn && vp) {
        prevBtn.addEventListener('click', function () {
          if (!global.DocPreview) return;
          var cur = global.DocPreview.getCurrentPage(vp);
          var dest = global.DocPreview.scrollToPage(vp, cur - 1);
          var total = vp.querySelectorAll('.a4-page-slot').length || 1;
          updatePageIndicatorUi(docId, dest, total);
        });
      }
      if (nextBtn && vp) {
        nextBtn.addEventListener('click', function () {
          if (!global.DocPreview) return;
          var cur = global.DocPreview.getCurrentPage(vp);
          var dest = global.DocPreview.scrollToPage(vp, cur + 1);
          var total = vp.querySelectorAll('.a4-page-slot').length || 1;
          updatePageIndicatorUi(docId, dest, total);
        });
      }
    });

    // Повноекранне модальне вікно попереднього перегляду
    var modal = document.getElementById('docPreviewModal');
    var modalVp = document.getElementById('docPreviewModalViewport');
    var modalTitle = document.getElementById('docPreviewModalTitle');
    var modalClose = document.getElementById('btnDocPreviewClose');
    var modalPrev = document.getElementById('btnModalPagePrev');
    var modalNext = document.getElementById('btnModalPageNext');
    var modalDl = document.getElementById('btnModalDownloadDocx');

    function closeModal() {
      if (modal) modal.hidden = true;
      activeModalPreviewDocId = '';
    }

    var expandBtns = document.querySelectorAll('[data-preview-expand]');
    for (var eb = 0; eb < expandBtns.length; eb++) {
      expandBtns[eb].addEventListener('click', function () {
        var docId = this.getAttribute('data-preview-expand');
        if (!modal || !modalVp || !global.DocPreview) return;
        activeModalPreviewDocId = docId;
        if (modalTitle) {
          modalTitle.textContent = PREVIEW_DOC_LABELS[docId] || 'Попередній перегляд (А4)';
        }
        modal.hidden = false;
        global.requestAnimationFrame(function () {
          var res = global.DocPreview.render(docId, modalVp, state.caseData, state.profile);
          modalVp.scrollTop = 0;
          updateModalPageIndicatorUi(1, res.pageCount);
        });
      });
    }

    if (modalVp) {
      var mScrollRaf = 0;
      modalVp.addEventListener('scroll', function () {
        if (mScrollRaf) return;
        mScrollRaf = global.requestAnimationFrame(function () {
          mScrollRaf = 0;
          if (!global.DocPreview) return;
          var total = modalVp.querySelectorAll('.a4-page-slot').length || 1;
          updateModalPageIndicatorUi(global.DocPreview.getCurrentPage(modalVp), total);
        });
      });
    }

    if (modalPrev && modalVp) {
      modalPrev.addEventListener('click', function () {
        if (!global.DocPreview) return;
        var cur = global.DocPreview.getCurrentPage(modalVp);
        var dest = global.DocPreview.scrollToPage(modalVp, cur - 1);
        var total = modalVp.querySelectorAll('.a4-page-slot').length || 1;
        updateModalPageIndicatorUi(dest, total);
      });
    }
    if (modalNext && modalVp) {
      modalNext.addEventListener('click', function () {
        if (!global.DocPreview) return;
        var cur = global.DocPreview.getCurrentPage(modalVp);
        var dest = global.DocPreview.scrollToPage(modalVp, cur + 1);
        var total = modalVp.querySelectorAll('.a4-page-slot').length || 1;
        updateModalPageIndicatorUi(dest, total);
      });
    }
    if (modalDl) {
      modalDl.addEventListener('click', function () {
        if (!activeModalPreviewDocId) return;
        var drawerBtn = document.querySelector('.doc-selector-drawer [data-download-doc="' + activeModalPreviewDocId + '"]');
        if (drawerBtn) drawerBtn.click();
      });
    }
    if (modalClose) {
      modalClose.addEventListener('click', closeModal);
    }
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeModal();
      });
    }
  }

  function setupTabs() {
    var btns = document.querySelectorAll('.tab-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        switchTab(this.getAttribute('data-tab'));
      });
    }
    var goToProfile = document.getElementById('btnGoToProfile');
    if (goToProfile) {
      goToProfile.addEventListener('click', function () {
        switchTab('profile');
      });
    }
    global.addEventListener('resize', function () {
      var active = document.querySelector('.tab-btn.active');
      if (active) updateTabIndicator(active);
    });
  }

  function setupBindings() {
    var els = document.querySelectorAll('[data-bind]');
    for (var i = 0; i < els.length; i++) {
      (function (el) {
        var path = el.getAttribute('data-bind');
        var evt = (el.type === 'checkbox' || el.type === 'radio' || el.tagName === 'SELECT' || el.type === 'date')
          ? 'change'
          : 'input';

        el.addEventListener(evt, function () {
          var val = el.type === 'checkbox' ? el.checked : el.value;
          setByPath(path, val);

          // Автозаповнення ініціалів і підпису при введенні ПІБ працівника
          if (path === 'profile.employeePib') {
            if (!state.initialsCustom || !state.profile.employeeInitials) {
              state.profile.employeeInitials = global.DocxEngine.deriveInitials(val);
              var initEl = document.getElementById('prof_employeeInitials');
              if (initEl) initEl.value = state.profile.employeeInitials;
            }
            if (!state.sigNameCustom || !state.profile.employeeSignatureName) {
              state.profile.employeeSignatureName = global.DocxEngine.deriveSignatureName(val);
              var sigEl = document.getElementById('prof_employeeSignatureName');
              if (sigEl) sigEl.value = state.profile.employeeSignatureName;
            }
          }
          if (path === 'profile.employeeInitials') {
            state.initialsCustom = !!String(val).trim();
          }
          if (path === 'profile.employeeSignatureName') {
            state.sigNameCustom = !!String(val).trim();
          }

          // Автозаповнення клієнта у наказах (О.М. Коваленко) при введенні П.І.Б. клієнта
          if (path === 'case.clientPib') {
            if (!state.orderClientCustom || !state.caseData.titul.orderClientName) {
              state.caseData.titul.orderClientName = global.DocxEngine.deriveOrderClientName(val);
              var ocEl = document.getElementById('titul_orderClientName');
              if (ocEl) ocEl.value = state.caseData.titul.orderClientName;
            }
          }
          if (path === 'case.titul.orderClientName') {
            state.orderClientCustom = !!String(val).trim();
          }

          // Точкове автопозначення повʼязаних чекбоксів «інше» та радіо «причина»
          var hasText = String(val).trim() !== '';
          if (hasText) {
            if (path === 'case.dodatok1.expl55Text') {
              setCheckboxBoundValue('case.dodatok1.expl55', true);
            } else if (path === 'case.dodatok1.notAgreedOtherText') {
              setCheckboxBoundValue('case.dodatok1.notAgreedOther', true);
            } else if (path === 'case.dodatok1.commOtherText') {
              setCheckboxBoundValue('case.dodatok1.commOther', true);
            } else if (path === 'case.dodatok4.procOtherText') {
              setCheckboxBoundValue('case.dodatok4.procOther', true);
            } else if (path === 'case.dodatok4.stageOtherText') {
              setCheckboxBoundValue('case.dodatok4.stageOther', true);
            } else if (path === 'case.dodatok4.fbNotProposedReason') {
              setRadioBoundValue('case.dodatok4.fbProposed', 'no');
            } else if (path === 'case.dodatok4.fbOtherReason') {
              setRadioBoundValue('case.dodatok4.fbFact', 'other');
            } else if (path === 'case.dodatok4.fbNotAttachedReason') {
              setRadioBoundValue('case.dodatok4.fbInDossier', 'not_attached');
            }
          }

          if (path === 'profile.employeeRole' || path === 'profile.bureauName') {
            updatePositionFirstLineIfTemplate();
          }

          if (path === 'case.meetingFormat' || path === 'case.dodatok1.meetingType' || path === 'case.dodatok1.consentForm' || path === 'case.titul.serviceType') {
            updateConditionalVisibility();
          }
          if (path.indexOf('profile.') === 0) {
            updateSignaturePreview();
          }
          if (path === 'case.orderDate' || path === 'case.meetingDate' || path === 'case.dodatok1.dateAgreed') {
            updateWorkingDaysHint();
          }
          if (path.indexOf('case.titul.') === 0 || path.indexOf('profile.') === 0 ||
              path === 'case.clientPib' || path === 'case.kiasNumber' ||
              path === 'case.orderDate' || path === 'case.orderNumber' || path === 'case.issueSummary') {
            updateTitulPreview();
          }
          if (path.indexOf('case.dodatok3.') === 0) {
            updateAnketaCardsState();
          }
          scheduleSave();
          scheduleDocPreviewUpdate(evt === 'change');
        });
      })(els[i]);
    }
  }

  function updatePositionFirstLineIfTemplate(force) {
    var role = state.profile.employeeRole || 'юрист/начальник';
    var bureau = (state.profile.bureauName || '').trim() || 'назва бюро';
    var firstLine = role + ' (' + bureau + ')';
    var lines = String(state.profile.employeePositionText || '').split(/\r?\n/);
    if (force || (lines[0] && /^(помічник юриста|юрист|начальник|юрист\/начальник)\s*\(/.test(lines[0]))) {
      lines[0] = firstLine;
      state.profile.employeePositionText = lines.join('\n');
      var posEl = document.getElementById('prof_employeePositionText');
      if (posEl) posEl.value = state.profile.employeePositionText;
    }
  }

  function getTodayIsoLocal() {
    var now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  }

  function setupSnippetsAndToday() {
    var todayBtns = document.querySelectorAll('[data-set-today]');
    for (var i = 0; i < todayBtns.length; i++) {
      todayBtns[i].addEventListener('click', function () {
        var path = this.getAttribute('data-set-today');
        var today = getTodayIsoLocal();
        setByPath(path, today);
        var inputs = document.querySelectorAll('[data-bind="' + path + '"]');
        for (var j = 0; j < inputs.length; j++) {
          inputs[j].value = today;
        }
        updateWorkingDaysHint();
        updateTitulPreview();
        scheduleSave();
        scheduleDocPreviewUpdate(true);
      });
    }

    function flashChip(chip) {
      chip.classList.remove('is-flash');
      void chip.offsetWidth;
      chip.classList.add('is-flash');
      setTimeout(function () { chip.classList.remove('is-flash'); }, 450);
    }

    var textSnippets = document.querySelectorAll('[data-snippet-bind]');
    for (var t = 0; t < textSnippets.length; t++) {
      textSnippets[t].addEventListener('click', function () {
        var path = this.getAttribute('data-snippet-bind');
        var text = this.getAttribute('data-snippet-text') || '';
        var current = String(getByPath(path) || '').trim();
        var next = current ? (current.indexOf(text) !== -1 ? current : current + '\n' + text) : text;
        setByPath(path, next);
        var els = document.querySelectorAll('[data-bind="' + path + '"]');
        for (var j = 0; j < els.length; j++) {
          els[j].value = next;
          els[j].focus();
        }
        flashChip(this);
        updateTitulPreview();
        scheduleSave();
        scheduleDocPreviewUpdate(true);
      });
    }

    var docSnippets = document.querySelectorAll('[data-doc-snippet]');
    for (var d = 0; d < docSnippets.length; d++) {
      docSnippets[d].addEventListener('click', function () {
        var kind = this.getAttribute('data-doc-snippet');
        var name = this.getAttribute('data-doc-name') || '';
        if (kind === 'p1Provided') {
          var issuer = this.getAttribute('data-doc-issuer') || '';
          var list1 = state.caseData.dodatok1.providedDocs;
          var emptyRow1 = list1.find(function (r) {
            return !String(r.name || '').trim() && !String(r.issuer || '').trim() && !String(r.date || '').trim();
          });
          if (emptyRow1) {
            emptyRow1.name = name;
            emptyRow1.issuer = issuer;
          } else {
            list1.push({ name: name, issuer: issuer, date: '' });
          }
          renderTableByKey('providedDocs');
          flashChip(this);
          scheduleSave();
          scheduleDocPreviewUpdate(true);
        } else if (kind === 'p2Doc') {
          var pages = this.getAttribute('data-doc-pages') || '';
          var notes = this.getAttribute('data-doc-notes') || '';
          var list2 = state.caseData.dodatok2.docs;
          var emptyRow2 = list2.find(function (r) {
            return !String(r.name || '').trim() && !String(r.pages || '').trim() && !String(r.notes || '').trim();
          });
          if (emptyRow2) {
            emptyRow2.name = name;
            emptyRow2.pages = pages;
            emptyRow2.notes = notes;
          } else {
            list2.push({ name: name, pages: pages, notes: notes });
          }
          renderTableByKey('p2Docs');
          flashChip(this);
          scheduleSave();
          scheduleDocPreviewUpdate(true);
        }
      });
    }

    var actionSnippets = document.querySelectorAll('[data-action-snippet]');
    for (var a = 0; a < actionSnippets.length; a++) {
      actionSnippets[a].addEventListener('click', function () {
        var actionText = this.getAttribute('data-action-snippet') || '';
        var byWorker = this.getAttribute('data-action-worker') === 'true';
        var byClient = this.getAttribute('data-action-client') === 'true';
        var list = state.caseData.dodatok1.nextActions;
        var emptyRow = list.find(function (r) {
          return !String(r.action || '').trim() && !String(r.deadline || '').trim();
        });
        if (emptyRow) {
          emptyRow.action = actionText;
          emptyRow.byWorker = byWorker;
          emptyRow.byClient = byClient;
        } else {
          list.push({ action: actionText, byWorker: byWorker, byClient: byClient, deadline: '' });
        }
        renderTableByKey('nextActions');
        flashChip(this);
        scheduleSave();
        scheduleDocPreviewUpdate(true);
      });
    }
  }

  function setupButtons() {
    document.getElementById('btnUseBureauAddress').addEventListener('click', function () {
      if (!String(state.profile.bureauAddress || '').trim()) {
        showToast('Спочатку вкажіть адресу бюро у вкладці «Профіль юриста та бюро».', 'error');
        return;
      }
      state.caseData.meetingPlace = state.profile.bureauAddress;
      syncBindingsToDom();
      scheduleSave();
      showToast('Адресу бюро підставлено.', 'success');
    });

    document.getElementById('btnApplyPositionFirstLine').addEventListener('click', function () {
      updatePositionFirstLineIfTemplate(true);
      updateSignaturePreview();
      scheduleSave();
      showToast('Перший рядок посади оновлено.', 'success');
    });

    document.getElementById('btnAddP1Provided').addEventListener('click', function () {
      state.caseData.dodatok1.providedDocs.push({ name: '', issuer: '', date: '' });
      renderTableByKey('providedDocs');
      scheduleSave();
    });
    document.getElementById('btnAddP1Needed').addEventListener('click', function () {
      state.caseData.dodatok1.neededDocs.push({ name: '', source: '' });
      renderTableByKey('neededDocs');
      scheduleSave();
    });
    document.getElementById('btnAddP1Action').addEventListener('click', function () {
      state.caseData.dodatok1.nextActions.push({ action: '', byWorker: true, byClient: false, deadline: '' });
      renderTableByKey('nextActions');
      scheduleSave();
    });
    document.getElementById('btnAddP2Doc').addEventListener('click', function () {
      state.caseData.dodatok2.docs.push({ name: '', pages: '', notes: '' });
      renderTableByKey('p2Docs');
      scheduleSave();
    });
    document.getElementById('btnAddP4Prep').addEventListener('click', function () {
      state.caseData.dodatok4.preparedDocs.push({ name: '', date: '', remarks: '' });
      renderTableByKey('preparedDocs');
      scheduleSave();
    });
    document.getElementById('btnAddP4Rep').addEventListener('click', function () {
      state.caseData.dodatok4.representation.push({ date: '', authority: '', form: '', result: '' });
      renderTableByKey('representation');
      scheduleSave();
    });
    document.getElementById('btnAddP4Appeal').addEventListener('click', function () {
      state.caseData.dodatok4.appeals.push({ dateReg: '', summary: '', measures: '' });
      renderTableByKey('appeals');
      scheduleSave();
    });

    // Перенесення копій документів із Протоколу (п. 3.1) до Акта (Додаток 2)
    document.getElementById('btnSyncDocsFromP1').addEventListener('click', function () {
      var src = (state.caseData.dodatok1.providedDocs || []).filter(function (d) {
        return d && String(d.name || '').trim() !== '';
      });
      if (src.length === 0) {
        showToast('У пункті 3.1 Протоколу ще не вказано жодного документа.', 'error');
        return;
      }
      var existing = (state.caseData.dodatok2.docs || []).filter(function (d) {
        return d && (String(d.name || '').trim() || String(d.pages || '').trim() || String(d.notes || '').trim());
      });
      var existingNames = existing.map(function (d) { return String(d.name || '').trim().toLowerCase(); });
      var added = 0;
      src.forEach(function (d) {
        var nm = String(d.name || '').trim();
        if (existingNames.indexOf(nm.toLowerCase()) === -1) {
          existing.push({ name: nm, pages: '', notes: '' });
          added++;
        }
      });
      state.caseData.dodatok2.docs = existing.length > 0 ? existing : [{ name: '', pages: '', notes: '' }];
      renderTableByKey('p2Docs');
      scheduleSave();
      scheduleDocPreviewUpdate(true);
      showToast(added > 0 ? ('Перенесено документів: ' + added) : 'Усі документи вже є в Акті.', 'success');
    });

    // Титульний аркуш: формування ініціалів клієнта, копіювання суті спору та перехід у профіль
    document.getElementById('btnDeriveOrderClient').addEventListener('click', function () {
      var pib = String(state.caseData.clientPib || '').trim();
      if (!pib) {
        showToast('Спочатку вкажіть П.І.Б. клієнта у спільній картці.', 'error');
        return;
      }
      state.caseData.titul.orderClientName = global.DocxEngine.deriveOrderClientName(pib);
      state.orderClientCustom = false;
      syncBindingsToDom();
      scheduleSave();
      showToast('Клієнта у наказах сформовано.', 'success');
    });

    document.getElementById('btnCopyIssueToTitul').addEventListener('click', function () {
      if (!String(state.caseData.issueSummary || '').trim()) {
        showToast('Поле «Суть правового питання» у спільній картці порожнє.', 'error');
        return;
      }
      state.caseData.titul.disputeSubject = state.caseData.issueSummary;
      syncBindingsToDom();
      scheduleSave();
      showToast('Суть спору скопійовано зі спільної картки.', 'success');
    });

    document.getElementById('btnTitulGoToProfile').addEventListener('click', function () {
      switchTab('profile');
    });

    // Анкета: копіювати питання та очистити оцінки
    document.getElementById('btnCopyIssueToAnketa').addEventListener('click', function () {
      if (!String(state.caseData.issueSummary || '').trim()) {
        showToast('Поле «Суть правового питання» у спільній картці порожнє.', 'error');
        return;
      }
      state.caseData.dodatok3.questionText = state.caseData.issueSummary;
      syncBindingsToDom();
      scheduleSave();
      showToast('Питання скопійовано зі спільної картки.', 'success');
    });

    document.getElementById('btnClearAnketaRatings').addEventListener('click', function () {
      state.caseData.dodatok3.satisfaction = '';
      state.caseData.dodatok3.informing = '';
      state.caseData.dodatok3.clarity = '';
      syncBindingsToDom();
      scheduleSave();
      showToast('Оцінки очищено — в анкеті залишаться порожні квадратики.', 'success');
    });

    // Керування кількома профілями юристів
    document.getElementById('profileSelector').addEventListener('change', function () {
      switchActiveProfile(this.value);
      showToast('Профіль перемкнено.', 'success');
    });

    document.getElementById('btnNewProfile').addEventListener('click', function () {
      saveStateNow();
      var fresh = createDefaultProfile();
      var newId = generateId('prof');
      state.profilesStore.items.push({
        id: newId,
        name: deriveProfileDisplayName(fresh, state.profilesStore.items.length),
        data: fresh
      });
      switchActiveProfile(newId);
      showToast('Створено новий профіль юриста.', 'success');
    });

    document.getElementById('btnDuplicateProfile').addEventListener('click', function () {
      saveStateNow();
      var cloned = mergeDeep(createDefaultProfile(), JSON.parse(JSON.stringify(state.profile)));
      var newId = generateId('prof');
      state.profilesStore.items.push({
        id: newId,
        name: deriveProfileDisplayName(cloned, state.profilesStore.items.length),
        data: cloned
      });
      switchActiveProfile(newId);
      showToast('Профіль дубльовано.', 'success');
    });

    document.getElementById('btnDeleteProfile').addEventListener('click', function () {
      if (state.profilesStore.items.length <= 1) return;
      if (!global.confirm('Видалити поточний профіль юриста?')) return;
      var activeId = state.profilesStore.activeId;
      state.profilesStore.items = state.profilesStore.items.filter(function (it) { return it.id !== activeId; });
      switchActiveProfile(state.profilesStore.items[0].id);
      showToast('Профіль видалено.', 'success');
    });

    document.getElementById('btnResetProfile').addEventListener('click', function () {
      if (!global.confirm('Скинути дані поточного профілю до стандартних значень?')) return;
      state.profile = createDefaultProfile();
      recomputeProfileFlags();
      syncBindingsToDom();
      saveStateNow();
      renderProfileSelector();
      showToast('Профіль скинуто до типових налаштувань.', 'success');
    });

    // Нова справа та реєстр справ
    document.getElementById('btnNewCase').addEventListener('click', function () {
      if (!global.confirm('Створити нову чисту справу? Поточна справа залишиться збереженою у «Мої справи».')) return;
      createAndActivateNewCase();
      switchTab('common');
      showToast('Створено нову справу.', 'success');
    });

    document.getElementById('btnCasesModal').addEventListener('click', openCasesModal);
    document.getElementById('btnCasesModalClose').addEventListener('click', closeCasesModal);
    document.getElementById('casesSearchInput').addEventListener('input', renderCasesList);
    document.getElementById('btnModalNewCase').addEventListener('click', function () {
      createAndActivateNewCase();
      closeCasesModal();
      switchTab('common');
      showToast('Створено нову справу.', 'success');
    });

    document.getElementById('casesModal').addEventListener('click', function (e) {
      if (e.target === this) closeCasesModal();
    });

    document.getElementById('btnValidationClose').addEventListener('click', closeValidationModal);
    document.getElementById('btnValidationCancel').addEventListener('click', closeValidationModal);
    document.getElementById('btnValidationProceed').addEventListener('click', function () {
      var fn = pendingGenerateFn;
      closeValidationModal();
      if (typeof fn === 'function') fn();
    });
    document.getElementById('validationModal').addEventListener('click', function (e) {
      if (e.target === this) closeValidationModal();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeCasesModal();
        closeValidationModal();
        var pm = document.getElementById('docPreviewModal');
        if (pm && !pm.hidden) {
          pm.hidden = true;
          activeModalPreviewDocId = '';
        }
      }
    });

    // Експорт / імпорт JSON
    document.getElementById('btnExportJson').addEventListener('click', function () {
      saveStateNow();
      var payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        caseData: state.caseData
      };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      var kias = String(state.caseData.kiasNumber || '').trim().replace(/[\\/:*?"<>|\s]+/g, '_');
      var surname = String(state.caseData.clientPib || '').trim().split(/\s+/)[0] || '';
      var fname = ['Справа_БВПД', kias, surname].filter(Boolean).join('_') + '.json';
      triggerDownload(blob, fname);
      showToast('Справу збережено у файл ' + fname, 'success');
    });

    var importInput = document.getElementById('importJsonInput');
    document.getElementById('btnImportJson').addEventListener('click', function () {
      importInput.value = '';
      importInput.click();
    });
    importInput.addEventListener('change', function () {
      var file = importInput.files && importInput.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var parsed = JSON.parse(String(reader.result || '{}'));
          var data = parsed.caseData || parsed;
          state.caseData = mergeDeep(createDefaultCase(), data);
          recomputeCaseFlags();
          syncBindingsToDom();
          renderAllDynamicTables();
          saveStateNow();
          showToast('Справу успішно відкрито.', 'success');
        } catch (err) {
          showToast('Не вдалося прочитати JSON-файл справи.', 'error');
        }
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function setupGenerationBar() {
    var singleBtns = document.querySelectorAll('[data-download-doc]');
    for (var i = 0; i < singleBtns.length; i++) {
      singleBtns[i].addEventListener('click', function () {
        var btn = this;
        var docId = btn.getAttribute('data-download-doc');
        runWithValidation([docId], async function () {
          btn.disabled = true;
          btn.classList.add('is-loading');
          try {
            var result = await global.DocxEngine.generateDocx(docId, state.caseData, state.profile);
            triggerDownload(result.blob, result.filename);
            showToast('Сформовано: ' + result.filename, 'success');
          } catch (err) {
            showToast('Помилка генерації: ' + (err.message || err), 'error');
          } finally {
            btn.disabled = false;
            btn.classList.remove('is-loading');
          }
        });
      });
    }

    var docCheckboxes = ['titul', 'dodatok1', 'dodatok2', 'dodatok3', 'dodatok4'].map(function (id) {
      return { id: id, el: document.getElementById('sel_' + id) };
    });

    function updateBatchButtonLabel() {
      var checkedCount = docCheckboxes.filter(function (c) { return c.el && c.el.checked; }).length;
      var btn = document.getElementById('btnGenerateBatch');
      var btnLabel = document.getElementById('btnGenerateBatchLabel');
      var toggle = document.getElementById('btnToggleSelectAll');
      var mobToggle = document.getElementById('btnMobileSelectAll');
      var mobCount = document.getElementById('mobileDocsCount');
      var isCompact = global.innerWidth <= 1180;
      var labelText = isCompact
        ? (checkedCount === 1 ? 'Завантажити (.docx)' : 'Завантажити (.zip)')
        : (checkedCount === 1 ? 'Завантажити обраний (.docx)' : 'Завантажити пакетом (.zip)');
      if (btnLabel) {
        btnLabel.textContent = labelText;
      } else if (btn) {
        btn.textContent = labelText;
      }
      var allText = checkedCount === docCheckboxes.length ? 'Зняти вибір' : 'Обрати всі';
      if (toggle) toggle.textContent = allText;
      if (mobToggle) mobToggle.textContent = allText;
      if (mobCount) mobCount.textContent = checkedCount + '/' + docCheckboxes.length;

      docCheckboxes.forEach(function (c) {
        if (!c.el) return;
        var chip = c.el.closest('.doc-chip');
        if (chip) chip.classList.toggle('is-checked', !!c.el.checked);
      });
    }

    global.addEventListener('resize', updateBatchButtonLabel);

    docCheckboxes.forEach(function (c) {
      if (c.el) c.el.addEventListener('change', updateBatchButtonLabel);
    });

    function toggleAllDocs() {
      var allChecked = docCheckboxes.every(function (c) { return c.el && c.el.checked; });
      docCheckboxes.forEach(function (c) {
        if (c.el) c.el.checked = !allChecked;
      });
      updateBatchButtonLabel();
    }

    document.getElementById('btnToggleSelectAll').addEventListener('click', toggleAllDocs);
    var mobSelectAll = document.getElementById('btnMobileSelectAll');
    if (mobSelectAll) mobSelectAll.addEventListener('click', toggleAllDocs);

    document.getElementById('btnGenerateBatch').addEventListener('click', function () {
      var btn = this;
      var selected = docCheckboxes
        .filter(function (c) { return c.el && c.el.checked; })
        .map(function (c) { return c.id; });
      if (selected.length === 0) {
        showToast('Оберіть хоча б один документ галочкою.', 'error');
        return;
      }
      runWithValidation(selected, async function () {
        btn.disabled = true;
        btn.classList.add('is-loading');
        try {
          var result = selected.length === 1
            ? await global.DocxEngine.generateDocx(selected[0], state.caseData, state.profile)
            : await global.DocxEngine.generateBatchZip(selected, state.caseData, state.profile);
          triggerDownload(result.blob, result.filename);
          showToast('Сформовано: ' + result.filename, 'success');
        } catch (err) {
          showToast('Помилка генерації: ' + (err.message || err), 'error');
        } finally {
          btn.disabled = false;
          btn.classList.remove('is-loading');
        }
      });
    });

    updateBatchButtonLabel();
  }

  document.addEventListener('DOMContentLoaded', function () {
    recomputeProfileFlags();
    recomputeCaseFlags();
    setupTheme();
    setupTabs();
    setupMobileControls();
    setupDocPreviews();
    setupBindings();
    setupSnippetsAndToday();
    setupButtons();
    setupGenerationBar();
    renderProfileSelector();
    syncBindingsToDom();
    renderAllDynamicTables();
    updateHeaderBadges();

    global.requestAnimationFrame(function () {
      var activeBtn = document.querySelector('.tab-btn.active');
      if (activeBtn) updateTabIndicator(activeBtn);
    });

    // Інтеграція з Робочим планером БПД (профіль, 1-клік клієнт, D1-сховище, тема)
    function syncPlanerProfile(ctx) {
      if (!ctx || !ctx.staff || !ctx.staff.full_name) return;
      cloudStaffId = ctx.staff.id || '';
      cloudBureauId = (ctx.bureau && ctx.bureau.id) || ctx.staff.bureau_id || 'DEPT';

      var rawPos = String((ctx.staff.short_position || '') + ' ' + (ctx.staff.position || '')).toLowerCase();
      var empRole = 'юрист';
      if (rawPos.indexOf('помічник') !== -1) empRole = 'помічник юриста';
      else if (rawPos.indexOf('начальник') !== -1) empRole = 'начальник';

      var bureauName = (ctx.bureau && ctx.bureau.name) ? ctx.bureau.name : 'Одеський відділ БПД';
      var firstPosLine = cloudBureauId === 'DEPT' ? empRole : (empRole + ' (' + bureauName + ')');
      var posLines = [
        firstPosLine,
        'Одеського відділу надання безоплатної',
        'правничої допомоги Південного управління',
        'надання безоплатної правничої допомоги',
        'Південного міжрегіонального центру',
        'з надання безоплатної правничої допомоги'
      ].join('\n');

      var syncedProfId = 'planer_' + ctx.staff.id;
      var syncedData = mergeDeep(createDefaultProfile(), {
        employeePib: ctx.staff.full_name,
        employeeInitials: global.DocxEngine.deriveInitials(ctx.staff.full_name),
        employeeSignatureName: global.DocxEngine.deriveSignatureName(ctx.staff.full_name),
        employeeRole: empRole,
        bureauName: bureauName,
        employeePositionText: posLines,
        bureauAddress: (ctx.bureau && ctx.bureau.address) || '',
        bureauPost: (ctx.bureau && (ctx.bureau.mail_address || ctx.bureau.address)) || '',
        bureauPhone: (ctx.bureau && ctx.bureau.phone) || '',
        bureauEmail: ctx.staff.email || '',
        reviewerSignatureName: (ctx.departmentHead && ctx.departmentHead.full_name)
          ? global.DocxEngine.deriveSignatureName(ctx.departmentHead.full_name)
          : 'Ігор ТУРОВСЬКИЙ'
      });

      var idx = state.profilesStore.items.findIndex(function (it) { return it.id === syncedProfId; });
      var entry = {
        id: syncedProfId,
        name: deriveProfileDisplayName(syncedData, 0),
        data: syncedData
      };
      if (idx !== -1) {
        state.profilesStore.items[idx] = entry;
      } else {
        state.profilesStore.items.unshift(entry);
      }

      var curProfIsBlank = !String((state.profile && state.profile.employeePib) || '').trim();
      var curProfIsPlaner = String(state.profilesStore.activeId || '').indexOf('planer_') === 0;
      if (curProfIsBlank || curProfIsPlaner || state.profilesStore.activeId === syncedProfId) {
        state.profilesStore.activeId = syncedProfId;
        state.profile = syncedData;
        if (!String(state.caseData.meetingPlace || '').trim() && syncedData.bureauAddress) {
          state.caseData.meetingPlace = syncedData.bureauAddress;
        }
      }

      recomputeProfileFlags();
      renderProfileSelector();
      syncBindingsToDom();
      saveStateNow(true);
    }

    function uaDateToIso(str) {
      var s = String(str || '').trim();
      var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);
      if (m) return m[3] + '-' + m[2] + '-' + m[1];
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      return '';
    }

    function applyPlanerClientHandoff(handoff) {
      if (!handoff || !handoff.clientName) return;
      var targetName = String(handoff.clientName).trim().toLowerCase();
      var targetDate = String(handoff.visitDate || '').trim();
      var targetKias = String(handoff.kiasNumber || '').trim().toLowerCase();
      var existing = state.casesStore.items.find(function (it) {
        var d = it && it.data;
        if (!d) return false;
        if (targetKias && String(d.kiasNumber || '').trim().toLowerCase() === targetKias) {
          return true;
        }
        return String(d.clientPib || '').trim().toLowerCase() === targetName &&
          String(d.meetingDate || '').trim() === targetDate;
      });

      if (existing) {
        switchActiveCase(existing.id);
      } else {
        var curBlank = !String(state.caseData.clientPib || '').trim() && !String(state.caseData.kiasNumber || '').trim();
        if (!curBlank) {
          createAndActivateNewCase();
        }
      }

      state.caseData.planerClientId = String(handoff.clientId || state.caseData.planerClientId || '');
      state.caseData.planerCaseId = String(handoff.caseId || state.caseData.planerCaseId || '');
      state.caseData.clientPib = handoff.clientName;
      if (handoff.clientPhone) state.caseData.clientPhone = handoff.clientPhone;
      if (handoff.clientEmail) state.caseData.clientEmail = handoff.clientEmail;
      if (handoff.clientAddress) state.caseData.clientPost = handoff.clientAddress;
      if (handoff.kiasNumber) state.caseData.kiasNumber = handoff.kiasNumber;
      if (handoff.issueSummary) state.caseData.issueSummary = handoff.issueSummary;

      if (handoff.grantOrderNum) state.caseData.titul.orderGrantNumber = handoff.grantOrderNum;
      var gIso = uaDateToIso(handoff.grantOrderDate);
      if (gIso) state.caseData.titul.orderGrantDate = gIso;

      if (handoff.authOrderNum) state.caseData.orderNumber = handoff.authOrderNum;
      var aIso = uaDateToIso(handoff.authOrderDate);
      if (aIso) state.caseData.orderDate = aIso;

      if (handoff.poaNumber) state.caseData.poaNumber = handoff.poaNumber;
      var pIso = uaDateToIso(handoff.poaDate);
      if (pIso) state.caseData.poaDate = pIso;

      if (handoff.bureauName || handoff.bureauAddress || handoff.bureauPhone || handoff.bureauMailAddress) {
        if (handoff.bureauName) state.profile.bureauName = handoff.bureauName;
        if (handoff.bureauAddress) state.profile.bureauAddress = handoff.bureauAddress;
        if (handoff.bureauPhone) state.profile.bureauPhone = handoff.bureauPhone;
        if (handoff.bureauMailAddress || handoff.bureauAddress) {
          state.profile.bureauPost = handoff.bureauMailAddress || handoff.bureauAddress;
        }
      }

      if (handoff.visitDate) {
        state.caseData.meetingDate = handoff.visitDate;
        state.caseData.dodatok2.actDate = handoff.visitDate;
        state.caseData.dodatok4.firstMeetingDate = handoff.visitDate;
      }
      var place = handoff.bureauAddress || state.profile.bureauAddress || '';
      if (place) {
        state.caseData.meetingPlace = place;
        state.caseData.dodatok2.actPlace = place;
      }
      state.caseData.titul.orderClientName = global.DocxEngine.deriveOrderClientName(handoff.clientName);
      state.orderClientCustom = false;

      recomputeCaseFlags();
      syncBindingsToDom();
      if (typeof updateTitulPreview === 'function') updateTitulPreview();
      renderAllDynamicTables();
      handoffActiveId = state.casesStore.activeId || '';
      saveStateNow();
      var sourceLabel = handoff.source === 'clients_db' ? 'Бази клієнтів' : 'Планера';
      showToast('Дані клієнта «' + handoff.clientName + '» перенесено з ' + sourceLabel, 'success');
    }

    function isNonBlankCaseItem(item) {
      var d = item && item.data;
      if (!d) return false;
      return Boolean(String(d.clientPib || '').trim() || String(d.kiasNumber || '').trim() || String(d.issueSummary || '').trim());
    }

    function syncNakaz10CloudOnLoad() {
      if (!isCloudApiAvailable() || !cloudStaffId) return;
      fetch('/api/nakaz10/cases?staffId=' + encodeURIComponent(cloudStaffId), {
        method: 'GET',
        credentials: 'same-origin'
      }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (res) {
        if (!res || !res.ok || !Array.isArray(res.cases)) return;
        var map = {};
        var serverDeleted = (res.deletedIds && typeof res.deletedIds === 'object') ? res.deletedIds : {};
        var localDeleted = (state.casesStore.deletedIds && typeof state.casesStore.deletedIds === 'object') ? state.casesStore.deletedIds : {};
        var localDeletesToPush = [];

        res.cases.forEach(function (sc) {
          if (!sc || !sc.id) return;
          var scUpdated = sc.updatedAt || new Date().toISOString();
          if (localDeleted[sc.id] && localDeleted[sc.id] >= scUpdated) {
            localDeletesToPush.push(sc.id);
            return;
          }
          map[sc.id] = {
            id: sc.id,
            updatedAt: scUpdated,
            data: mergeDeep(createDefaultCase(), sc.data)
          };
        });

        var localOnlyToPush = [];
        state.casesStore.items.forEach(function (lc) {
          if (!lc || !lc.id) return;
          var lcUpdated = lc.updatedAt || '';
          if (serverDeleted[lc.id] && serverDeleted[lc.id] >= lcUpdated) {
            return;
          }
          var sc = map[lc.id];
          if (!sc) {
            map[lc.id] = lc;
            if (isNonBlankCaseItem(lc)) localOnlyToPush.push(lc);
          } else if (lcUpdated > (sc.updatedAt || '')) {
            map[lc.id] = lc;
            if (isNonBlankCaseItem(lc)) localOnlyToPush.push(lc);
          }
        });

        var mergedList = Object.keys(map).map(function (k) { return map[k]; });
        mergedList.sort(function (a, b) {
          return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
        });
        if (mergedList.length > 0) {
          state.casesStore.items = mergedList;
          var preferredId = handoffActiveId || state.casesStore.activeId;
          var activeItem = mergedList.find(function (it) { return it.id === preferredId; }) || mergedList[0];
          state.casesStore.activeId = activeItem.id;
          state.caseData = activeItem.data;
          recomputeCaseFlags();
          syncBindingsToDom();
          renderAllDynamicTables();
          updateHeaderBadges();
          saveStateNow(true);
        }

        if (localOnlyToPush.length > 0) {
          for (var cIdx = 0; cIdx < localOnlyToPush.length; cIdx += 25) {
            var chunk = localOnlyToPush.slice(cIdx, cIdx + 25);
            fetch('/api/nakaz10/cases', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'syncBatch',
                staffId: cloudStaffId,
                bureauId: cloudBureauId,
                cases: chunk
              })
            }).catch(function () {});
          }
        }

        if (localDeletesToPush.length > 0) {
          localDeletesToPush.forEach(function (delId) {
            fetch('/api/nakaz10/cases', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'delete', staffId: cloudStaffId, id: delId })
            }).catch(function () {});
          });
        }

        var status = document.getElementById('saveStatus');
        if (status) status.textContent = 'Хмара D1 синхронізована';
      }).catch(function () {
        var status = document.getElementById('saveStatus');
        if (status) status.textContent = 'Збережено локально (офлайн)';
      });
    }

    function updateDirectoryOrgsDatalist(orgs) {
      var dl = document.getElementById('bpdDirectoryOrgsList');
      if (!dl || !Array.isArray(orgs)) return;
      dl.innerHTML = '';
      orgs.forEach(function (o) {
        if (!o || !o.name) return;
        var opt = document.createElement('option');
        opt.value = o.name;
        var labelParts = [o.short_name && o.short_name !== o.name ? o.short_name : '', o.address || '', o.edrpou ? ('ЄДРПОУ ' + o.edrpou) : ''].filter(Boolean);
        if (labelParts.length) opt.label = labelParts.join(' · ');
        dl.appendChild(opt);
      });
    }

    function isoToUaDateStr(iso) {
      var s = String(iso || '').trim();
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
      return m ? (m[3] + '.' + m[2] + '.' + m[1]) : s;
    }

    function buildPlanerCaseSyncPayload() {
      var c = state.caseData || {};
      var d1 = c.dodatok1 || {};
      var d2 = c.dodatok2 || {};
      var d3 = c.dodatok3 || {};
      var d4 = c.dodatok4 || {};
      var hasPrepDocs = Array.isArray(d4.preparedDocs) && d4.preparedDocs.some(function (r) { return r && String(r.name || '').trim(); });
      var hasActDocs = Array.isArray(d2.docs) && d2.docs.some(function (r) { return r && String(r.name || '').trim(); });
      var firstMeet = String(d4.firstMeetingDate || c.meetingDate || '').trim();

      return {
        planerClientId: c.planerClientId || '',
        planerCaseId: c.planerCaseId || '',
        clientPib: String(c.clientPib || '').trim(),
        clientPhone: String(c.clientPhone || '').trim(),
        clientEmail: String(c.clientEmail || '').trim(),
        clientAddress: String(c.clientPost || '').trim(),
        kiasNumber: String(c.kiasNumber || '').trim(),
        issueSummary: String((c.titul && c.titul.disputeSubject) || c.issueSummary || '').trim(),
        grantOrderNum: String((c.titul && c.titul.orderGrantNumber) || '').trim(),
        grantOrderDate: isoToUaDateStr(c.titul && c.titul.orderGrantDate),
        authOrderNum: String(c.orderNumber || '').trim(),
        authOrderDate: isoToUaDateStr(c.orderDate),
        firstMeetingDate: firstMeet,
        checklist: {
          grant_order: Boolean(c.titul && String(c.titul.orderGrantNumber || '').trim()),
          auth_order: Boolean(String(c.orderNumber || '').trim()),
          protocol_meeting: Boolean(c.meetingDate || d1.agreedPositionText || d1.desiredResult),
          act_docs: Boolean(d2.actDate || hasActDocs),
          procedural_doc: Boolean((c.titul && c.titul.caseNumber) || hasPrepDocs),
          anketa: Boolean(d3.satisfaction || d3.informing || d3.clarity),
          zvit: Boolean(d4.resultSummary || d4.decisions || d4.firstMeetingDate || d4.fbFact)
        }
      };
    }

    var lastPlanerSyncAt = 0;
    function postCaseSyncToPlaner(manual) {
      var c = state.caseData || {};
      if (!manual && !c.planerCaseId && !String(c.kiasNumber || '').trim()) return;
      if (!manual && (Date.now() - lastPlanerSyncAt) < 1200) return;
      if (!(global.parent && global.parent !== global)) {
        if (manual) showToast('Синхронізація доступна при роботі всередині Планера', 'warning');
        return;
      }
      lastPlanerSyncAt = Date.now();
      try {
        var targetOrigin = global.location.protocol === 'file:' ? '*' : global.location.origin;
        global.parent.postMessage({
          type: 'bpd:nakaz10-sync-case',
          payload: buildPlanerCaseSyncPayload(),
          manual: Boolean(manual)
        }, targetOrigin);
      } catch (e) {}
    }
    global.__postNakaz10SyncToPlaner = postCaseSyncToPlaner;

    var btnSyncPlaner = document.getElementById('btnSyncToPlanerClients');
    if (btnSyncPlaner) {
      btnSyncPlaner.addEventListener('click', function () { postCaseSyncToPlaner(true); });
    }

    try {
      var rawOrgs = global.localStorage.getItem('bpd_directory_orgs_v1');
      if (rawOrgs) {
        var parsedOrgs = JSON.parse(rawOrgs);
        if (Array.isArray(parsedOrgs)) updateDirectoryOrgsDatalist(parsedOrgs);
      }
    } catch (e) {}

    try {
      var rawCtx = global.localStorage.getItem('bpd_active_context_v1');
      if (rawCtx) {
        var parsedCtx = JSON.parse(rawCtx);
        if (parsedCtx && typeof parsedCtx === 'object' && !Array.isArray(parsedCtx)) {
          syncPlanerProfile(parsedCtx);
          if (Array.isArray(parsedCtx.directoryOrgs)) updateDirectoryOrgsDatalist(parsedCtx.directoryOrgs);
        }
      }
    } catch (e) {}

    syncNakaz10CloudOnLoad();

    try {
      var rawHandoff = global.sessionStorage.getItem('bpd_handoff_client_v1');
      if (rawHandoff) {
        var parsedHandoff = JSON.parse(rawHandoff);
        global.sessionStorage.removeItem('bpd_handoff_client_v1');
        if (parsedHandoff && typeof parsedHandoff === 'object' && !Array.isArray(parsedHandoff) && (!parsedHandoff.ts || (Date.now() - parsedHandoff.ts) < 300000)) {
          applyPlanerClientHandoff(parsedHandoff);
        }
      }
    } catch (e) {}

    global.addEventListener('message', function (event) {
      if (global.parent && global.parent !== global && event.source !== global.parent) return;
      if (global.location.protocol !== 'file:' && event.origin !== global.location.origin) return;
      if (!event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'bpd:theme') {
        applyExternalTheme(event.data.theme);
      } else if (event.data.type === 'bpd:context' && event.data.payload) {
        syncPlanerProfile(event.data.payload);
        if (Array.isArray(event.data.payload.directoryOrgs)) updateDirectoryOrgsDatalist(event.data.payload.directoryOrgs);
      } else if (event.data.type === 'bpd:prefill-client' && event.data.payload) {
        try { global.sessionStorage.removeItem('bpd_handoff_client_v1'); } catch (e) {}
        applyPlanerClientHandoff(event.data.payload);
      } else if (event.data.type === 'bpd:nakaz10-action') {
        var nAct = event.data.action;
        if (nAct === 'sync-to-clients') {
          postCaseSyncToPlaner(true);
        } else if (nAct === 'open-cases') {
          openCasesModal();
        } else if (nAct === 'new-case') {
          var newCaseBtn = document.getElementById('btnNewCase');
          if (newCaseBtn) newCaseBtn.click();
        } else if (nAct === 'export-json') {
          var expBtn = document.getElementById('btnExportJson');
          if (expBtn) expBtn.click();
        } else if (nAct === 'import-json') {
          var impIn = document.getElementById('importJsonInput');
          if (impIn) {
            impIn.value = '';
            impIn.click();
          }
        } else if (nAct === 'switch-tab' && event.data.tab) {
          switchTab(String(event.data.tab));
        }
      }
    });

    global.addEventListener('beforeunload', saveStateNow);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        saveStateNow();
      }
    });
  });
})(window);
