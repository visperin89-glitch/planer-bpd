/**
 * Головний модуль додатку 'Генератор документів на БВПД' (версія 2.11 — Stitch Dual-Theme & Mobile UI)
 * Відповідає за ініціалізацію форми, валідацію, обробку подій, відмінювання ПІБ, розрахунки, теми, мобільні компоненти та взаємодію з користувачем.
 */

document.addEventListener('DOMContentLoaded', function () {

    // 1. Блокування випадкового відправлення форми при натисканні Enter у текстових полях
    const legalForm = document.getElementById('legalForm');
    legalForm?.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') {
            e.preventDefault();
        }
    });

    // Отримання посилань на ключові DOM-елементи
    const lawPointSearch = document.getElementById('lawPointSearch');
    const lawPointHidden = document.getElementById('lawPointSelect');
    const clearLawSearchBtn = document.getElementById('clearLawSearchBtn');
    const helpIconBtn = document.getElementById('helpIconBtn');
    const previewModal = document.getElementById('previewModal');
    const closePreviewBtn = document.getElementById('closePreviewBtn');
    const dropZone = document.getElementById('dropZone');
    const logoUpload = document.getElementById('logoUpload');
    const logoPreview = document.getElementById('logoPreview');
    const logoPreviewImg = document.getElementById('logoPreviewImg');
    const themeToggle = document.getElementById('themeToggle');
    const btnThemeLight = document.getElementById('btnThemeLight');
    const btnThemeDark = document.getElementById('btnThemeDark');

    // Вибір типу звернення перед роботою з формою (4 режими БВПД × 3 способи прийняття)
    const BVPD_INTAKE_CHANNELS = {
        bureau: { key: 'bureau', label: 'Прийнято у бюро', shortLabel: 'У бюро' },
        kep: { key: 'kep', label: 'КЕП', shortLabel: 'КЕП' },
        post: { key: 'post', label: 'Пошта', shortLabel: 'Пошта' }
    };
    const BVPD_WORKFLOW_MODES = {
        lawyer: {
            label: 'Призначення адвоката',
            dbLabel: 'Адвокат · Активна',
            tone: 'lawyer',
            docsCountBureau: 4,
            docsCountRemote: 3,
            quickPreviewBureau: 'btnPreviewDoc',
            quickPreviewRemote: 'btnPreviewTalon',
            autoSyncCase: { assigned_type: 'Адвокат', status: 'Активна' }
        },
        employee: {
            label: 'Уповноваження працівника',
            dbLabel: 'Працівник · Активна',
            tone: 'employee',
            docsCountBureau: 4,
            docsCountRemote: 3,
            quickPreviewBureau: 'btnPreviewDoc',
            quickPreviewRemote: 'btnPreviewTalon',
            autoSyncCase: { assigned_type: 'Працівник', status: 'Активна' }
        },
        return: {
            label: 'Повернення заяви',
            dbLabel: 'Повернення · Повернуто',
            tone: 'return',
            docsCountBureau: 2,
            docsCountRemote: 1,
            quickPreviewBureau: 'btnPreviewDocReturn',
            quickPreviewRemote: 'btnPreviewTalonViolation',
            autoSyncCase: { assigned_type: 'Повернення', status: 'Повернуто' }
        },
        refusal: {
            label: 'Відмова',
            dbLabel: 'Відмова · Відмова',
            tone: 'refusal',
            docsCountBureau: 2,
            docsCountRemote: 1,
            quickPreviewBureau: 'btnPreviewDocRefusal',
            quickPreviewRemote: 'btnPreviewTalonRefusal',
            autoSyncCase: { assigned_type: 'Відмова', status: 'Відмова' }
        }
    };
    let currentBvpdMode = '';
    let currentBvpdIntake = 'bureau';

    function isRemoteIntakeChannel() {
        return currentBvpdIntake === 'kep' || currentBvpdIntake === 'post';
    }

    function getCurrentIntakeChannelLabel() {
        return (BVPD_INTAKE_CHANNELS[currentBvpdIntake] || BVPD_INTAKE_CHANNELS.bureau).label;
    }

    function getActiveModeAutoSyncCase(fallback) {
        const cfg = BVPD_WORKFLOW_MODES[currentBvpdMode];
        return cfg ? { assigned_type: cfg.autoSyncCase.assigned_type, status: cfg.autoSyncCase.status } : fallback;
    }

    function syncActiveModeHeaderUI() {
        const cfg = BVPD_WORKFLOW_MODES[currentBvpdMode];
        const intakeCfg = BVPD_INTAKE_CHANNELS[currentBvpdIntake] || BVPD_INTAKE_CHANNELS.bureau;
        if (!cfg) return;
        const remote = isRemoteIntakeChannel();
        const docsCount = remote ? cfg.docsCountRemote : cfg.docsCountBureau;

        const activeBar = document.getElementById('activeModeBar');
        const activeTitle = document.getElementById('activeModeTitle');
        const activeDbBadge = document.getElementById('activeModeDbBadge');
        const drawerBadge = document.getElementById('drawerModeBadge');
        const mobDocsSpan = document.querySelector('#btnOpenActionsSheet span');

        if (activeBar) activeBar.dataset.tone = cfg.tone;
        if (activeTitle) activeTitle.textContent = 'Режим: ' + cfg.label + ' · ' + intakeCfg.label;
        if (activeDbBadge) activeDbBadge.textContent = 'База клієнтів: ' + cfg.dbLabel;
        if (drawerBadge) drawerBadge.textContent = cfg.label + ' · ' + intakeCfg.shortLabel;
        if (mobDocsSpan) mobDocsSpan.textContent = 'Документи (' + docsCount + ') ▴';

        document.querySelectorAll('#activeIntakeSwitcher [data-switch-intake]').forEach(btn => {
            const active = btn.getAttribute('data-switch-intake') === currentBvpdIntake;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });

        document.querySelectorAll('.mode-card[data-mode-card]').forEach(card => {
            const isCurCard = card.getAttribute('data-mode-card') === currentBvpdMode;
            card.classList.toggle('is-current', isCurCard);
            card.querySelectorAll('.mode-intake-btn').forEach(btn => {
                const isActiveBtn = isCurCard && btn.getAttribute('data-bvpd-intake') === currentBvpdIntake;
                btn.classList.toggle('is-active', isActiveBtn);
            });
        });
    }

    function setBvpdIntakeChannel(intakeKey) {
        const nextKey = BVPD_INTAKE_CHANNELS[intakeKey] ? intakeKey : 'bureau';
        currentBvpdIntake = nextKey;
        document.body.dataset.bvpdIntake = nextKey;

        if (nextKey === 'bureau') {
            ['applicantPhoneNotSpecified', 'applicantAddressNotSpecified', 'applicantPassportNotSpecified', 'clientBirthDateNotSpecified', 'clientRnokppNotSpecified'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.checked = false;
            });
        }
        if (typeof syncNotSpecifiedFields === 'function') syncNotSpecifiedFields();
        if (typeof syncRnokppDisabledState === 'function') syncRnokppDisabledState();
        if (typeof syncSameAsRepFields === 'function') syncSameAsRepFields();
        if (currentBvpdMode) syncActiveModeHeaderUI();
        if (typeof updateNavStatus === 'function') updateNavStatus();
    }

    function setBvpdMode(modeKey, intakeKey) {
        const cfg = BVPD_WORKFLOW_MODES[modeKey];
        if (!cfg) return;
        currentBvpdMode = modeKey;
        document.body.dataset.bvpdMode = modeKey;
        document.body.classList.remove('bvpd-mode-selecting');
        setBvpdIntakeChannel(intakeKey || currentBvpdIntake || 'bureau');
        syncActiveModeHeaderUI();

        try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); }
    }

    function openModeSelector(opts) {
        const options = opts || {};
        closeActionsSheet();
        document.body.classList.add('bvpd-mode-selecting');

        const bannerEl = document.getElementById('modeSelectorContextBanner');
        const backBtn = document.getElementById('btnBackToFormFromSelector');

        if (options.handoffName) {
            currentBvpdMode = '';
            delete document.body.dataset.bvpdMode;
            setBvpdIntakeChannel('bureau');
            if (bannerEl) {
                bannerEl.textContent = 'Дані клієнта «' + options.handoffName + '» вже підтягнуто — оберіть тип звернення та спосіб прийняття.';
                bannerEl.style.display = 'block';
            }
            if (backBtn) backBtn.style.display = 'none';
        } else if (options.preserveData && currentBvpdMode) {
            if (bannerEl) {
                bannerEl.textContent = 'Введені дані форми збережено — оберіть новий тип звернення і спосіб прийняття або поверніться до форми.';
                bannerEl.style.display = 'block';
            }
            if (backBtn) backBtn.style.display = 'inline-flex';
        } else {
            currentBvpdMode = '';
            delete document.body.dataset.bvpdMode;
            setBvpdIntakeChannel('bureau');
            if (bannerEl) {
                bannerEl.textContent = '';
                bannerEl.style.display = 'none';
            }
            if (backBtn) backBtn.style.display = 'none';
        }

        document.querySelectorAll('.mode-card[data-mode-card]').forEach(card => {
            const isCurCard = Boolean(currentBvpdMode) && card.getAttribute('data-mode-card') === currentBvpdMode;
            card.classList.toggle('is-current', isCurCard);
            card.querySelectorAll('.mode-intake-btn').forEach(btn => {
                btn.classList.toggle('is-active', isCurCard && btn.getAttribute('data-bvpd-intake') === currentBvpdIntake);
            });
        });

        try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); }
    }

    document.querySelectorAll('.mode-intake-btn[data-bvpd-mode][data-bvpd-intake]').forEach(btn => {
        btn.addEventListener('click', () => {
            const m = btn.getAttribute('data-bvpd-mode') || '';
            const ic = btn.getAttribute('data-bvpd-intake') || 'bureau';
            if (BVPD_WORKFLOW_MODES[m]) setBvpdMode(m, ic);
        });
    });
    document.querySelectorAll('#activeIntakeSwitcher [data-switch-intake]').forEach(btn => {
        btn.addEventListener('click', () => {
            const ic = btn.getAttribute('data-switch-intake') || 'bureau';
            setBvpdIntakeChannel(ic);
        });
    });
    document.getElementById('btnChangeBvpdMode')?.addEventListener('click', () => openModeSelector({ preserveData: true }));
    document.getElementById('btnBackToFormFromSelector')?.addEventListener('click', () => {
        if (currentBvpdMode && BVPD_WORKFLOW_MODES[currentBvpdMode]) setBvpdMode(currentBvpdMode, currentBvpdIntake);
    });

    function escHtmlBvpd(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // 2. Сповіщення (Toast)
    let toastTimeout;
    function showToast(message, isInfo = false) {
        const toast = document.getElementById('toastMessage');
        if (!toast) return;
        toast.textContent = message;
        if (isInfo) toast.classList.add('info'); else toast.classList.remove('info');
        toast.classList.add('show');
        clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    }
    window.showToast = showToast;

    // 3. Перемикач теми (Світла / Темна)
    function applyTheme(theme) {
        const isDark = theme === 'dark';
        if (isDark) {
            document.documentElement.setAttribute('data-theme', 'dark');
            document.documentElement.classList.add('dark');
            localStorage.setItem('theme', 'dark');
        } else {
            document.documentElement.removeAttribute('data-theme');
            document.documentElement.classList.remove('dark');
            localStorage.setItem('theme', 'light');
        }

        btnThemeLight?.classList.toggle('active', !isDark);
        btnThemeDark?.classList.toggle('active', isDark);

        const mobileIcon = document.getElementById('mobileThemeIcon');
        if (mobileIcon) {
            mobileIcon.innerHTML = isDark
                ? '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>'
                : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';
        }

        const caption = document.getElementById('previewSheetCaption');
        if (caption) {
            caption.textContent = isDark ? 'Темна тема · Адаптований аркуш' : 'Світла тема · A4';
        }
    }

    const savedTheme = localStorage.getItem('theme') || 'light';
    applyTheme(savedTheme);

    btnThemeLight?.addEventListener('click', () => applyTheme('light'));
    btnThemeDark?.addEventListener('click', () => applyTheme('dark'));
    themeToggle?.addEventListener('click', () => {
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        applyTheme(isDark ? 'light' : 'dark');
        if (window.parent && window.parent !== window) {
            try {
                window.parent.postMessage({ type: 'bpd:theme-changed', theme: isDark ? 'light' : 'dark' }, window.location.origin);
            } catch (e) {}
        }
    });

    // 4. Попередження при закритті вкладки з незбереженими даними
    let isFormDirty = false;
    legalForm?.addEventListener('input', () => {
        isFormDirty = true;
        updateNavStatus();
    });
    legalForm?.addEventListener('change', () => {
        updateNavStatus();
    });
    window.addEventListener('beforeunload', (e) => {
        if (isFormDirty) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    // 5. Відновлення та автоматичне збереження службових даних працівника
    const workerFields = window.WORKER_FIELDS || ['workerName', 'workerNameGenitive', 'orderSigner', 'letterPosition', 'letterBureau'];
    workerFields.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            const savedVal = localStorage.getItem(id);
            if (savedVal) { el.value = savedVal; }
            el.addEventListener('input', () => localStorage.setItem(id, el.value));
        }
    });

    // 6. Встановлення поточної дати за замовчуванням
    const today = new Date().toISOString().split('T')[0];
    const docDateInput = document.getElementById('docDate');
    const regDateInput = document.getElementById('regDate');
    if (docDateInput && !docDateInput.value) docDateInput.value = today;
    if (regDateInput && !regDateInput.value) regDateInput.value = today;

    // Автоматичне заповнення поля підпису ПІБ заявника
    const applicantNameInput = document.getElementById('applicantName');
    const signerNameInput = document.getElementById('signerName');
    function syncSignerName() {
        if (signerNameInput && applicantNameInput) {
            signerNameInput.value = applicantNameInput.value.trim();
        }
    }
    applicantNameInput?.addEventListener('input', syncSignerName);
    syncSignerName();

    // 7. Маска введення номера телефону (+38 (0XX) XXX-XX-XX)
    function formatBvpdUaPhone(val) {
        const s = String(val || '').trim();
        if (!s) return '';
        let d = s.replace(/\D/g, '');
        if (!d || d === '38' || d === '380') return '';
        let ten = '';
        if (d.length === 15 && d.indexOf('380380') === 0) ten = d.slice(5);
        else if (d.length === 13 && d.indexOf('3800') === 0) ten = d.slice(3);
        else if (d.length === 12 && d.indexOf('380') === 0) ten = d.slice(2);
        else if (d.length === 11 && d.indexOf('80') === 0) ten = d.slice(1);
        else if (d.length === 10 && d.charAt(0) === '0') ten = d;
        else if (d.length === 9 && d.charAt(0) !== '0') ten = '0' + d;
        else return s;
        return '+38 (' + ten.slice(0, 3) + ') ' + ten.slice(3, 6) + '-' + ten.slice(6, 8) + '-' + ten.slice(8, 10);
    }

    const phoneInput = document.getElementById('applicantPhone');
    if (phoneInput) {
        phoneInput.addEventListener('input', function (e) {
            const val = e.target.value;
            if (!val || /^\+3?8?\s?\(?$/.test(val)) return;
            const digits = val.replace(/\D/g, '');
            if (val.indexOf('+38 (') !== 0 && (digits === '3' || digits === '38' || digits === '8' || digits === '80')) {
                return;
            }
            let sub = '';
            if (digits.indexOf('380380') === 0) sub = digits.slice(5);
            else if (digits.indexOf('3800') === 0) sub = digits.slice(3);
            else if (digits.indexOf('380') === 0) sub = digits.slice(2);
            else if (digits.indexOf('38') === 0) {
                const after38 = digits.slice(2);
                sub = after38.charAt(0) === '0' ? after38 : ('0' + after38);
            } else if (digits.indexOf('80') === 0) sub = digits.slice(1);
            else if (digits.charAt(0) === '0') sub = digits;
            else sub = '0' + digits;
            sub = sub.slice(0, 10);
            if (!sub) { e.target.value = ''; return; }

            let res = '+38 (' + sub.substring(0, 3);
            if (sub.length >= 4) res += ') ' + sub.substring(3, 6);
            if (sub.length >= 7) res += '-' + sub.substring(6, 8);
            if (sub.length >= 9) res += '-' + sub.substring(8, 10);
            e.target.value = res;
        });
        phoneInput.addEventListener('blur', function (e) {
            const formatted = formatBvpdUaPhone(e.target.value);
            if (e.target.value !== formatted) e.target.value = formatted;
        });
    }

    function bindBvpdPhoneMask(el) {
        if (!el) return;
        el.addEventListener('input', function (e) {
            const val = e.target.value;
            if (!val || /^\+3?8?\s?\(?$/.test(val)) return;
            const digits = val.replace(/\D/g, '');
            if (val.indexOf('+38 (') !== 0 && (digits === '3' || digits === '38' || digits === '8' || digits === '80')) {
                return;
            }
            let sub = '';
            if (digits.indexOf('380380') === 0) sub = digits.slice(5);
            else if (digits.indexOf('3800') === 0) sub = digits.slice(3);
            else if (digits.indexOf('380') === 0) sub = digits.slice(2);
            else if (digits.indexOf('38') === 0) {
                const after38 = digits.slice(2);
                sub = after38.charAt(0) === '0' ? after38 : ('0' + after38);
            } else if (digits.indexOf('80') === 0) sub = digits.slice(1);
            else if (digits.charAt(0) === '0') sub = digits;
            else sub = '0' + digits;
            sub = sub.slice(0, 10);
            if (!sub) { e.target.value = ''; return; }
            let res = '+38 (' + sub.substring(0, 3);
            if (sub.length >= 4) res += ') ' + sub.substring(3, 6);
            if (sub.length >= 7) res += '-' + sub.substring(6, 8);
            if (sub.length >= 9) res += '-' + sub.substring(8, 10);
            e.target.value = res;
        });
        el.addEventListener('blur', function (e) {
            const formatted = formatBvpdUaPhone(e.target.value);
            if (e.target.value !== formatted) e.target.value = formatted;
        });
    }

    // 8. Керування відображенням секцій за типом справи
    function syncCaseTypeCards() {
        const selected = document.querySelector('input[name="caseType"]:checked')?.value || 'civil';
        document.querySelectorAll('.radio-label').forEach(lbl => {
            const radio = lbl.querySelector('input[name="caseType"]');
            lbl.classList.toggle('is-selected', !!radio && radio.value === selected);
        });
    }

    document.querySelectorAll('input[name="caseType"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            const val = e.target.value;
            const civilBlock = document.getElementById('civilFieldsBlock');
            const criminalBlock = document.getElementById('criminalFieldsBlock');
            const adminBlock = document.getElementById('adminFieldsBlock');

            if (civilBlock) civilBlock.style.display = (val === 'civil') ? 'block' : 'none';
            if (criminalBlock) criminalBlock.style.display = (val === 'criminal') ? 'block' : 'none';
            if (adminBlock) adminBlock.style.display = (val === 'admin') ? 'block' : 'none';
            syncCaseTypeCards();
            updateNavStatus();
        });
    });
    syncCaseTypeCards();

    // 9. Перемикання полів у вкладці КУпАП (оскарження постанови vs судова справа)
    document.getElementById('adminServiceType')?.addEventListener('change', (e) => {
        const val = e.target.value;
        const courtBlock = document.getElementById('adminCourtBlock');
        const appealBlock = document.getElementById('adminAppealBlock');

        if (val === 'representation_appeal') {
            if (courtBlock) courtBlock.style.display = 'none';
            if (appealBlock) appealBlock.style.display = 'grid';
        } else {
            if (courtBlock) courtBlock.style.display = 'block';
            if (appealBlock) appealBlock.style.display = 'none';
        }
    });

    // 10. Керування гербом: використання вшитого за замовчуванням та завантаження нового
    function initLogo() {
        const activeLogo = localStorage.getItem('savedTryzub') || window.DEFAULT_TRYZUB_BASE64 || '';
        if (activeLogo && logoPreviewImg && logoPreview) {
            logoPreviewImg.src = activeLogo;
            logoPreview.style.display = 'flex';
        }
    }

    function handleLogoFile(file) {
        if (!file || !file.type.match('image.*')) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                const ratio = 200 / img.height;
                canvas.width = img.width * ratio;
                canvas.height = 200;
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                const dataUrl = canvas.toDataURL('image/png');
                localStorage.setItem('savedTryzub', dataUrl);
                if (logoPreviewImg) logoPreviewImg.src = dataUrl;
                if (logoPreview) logoPreview.style.display = 'flex';
                showToast("Герб збережено!", true);
            };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
    }

    dropZone?.addEventListener('click', () => logoUpload?.click());
    logoUpload?.addEventListener('change', (e) => handleLogoFile(e.target.files[0]));
    dropZone?.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
    dropZone?.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
    dropZone?.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files?.[0]) handleLogoFile(e.dataTransfer.files[0]);
    });

    document.getElementById('btnClearLogo')?.addEventListener('click', () => {
        localStorage.removeItem('savedTryzub');
        if (window.DEFAULT_TRYZUB_BASE64 && logoPreviewImg && logoPreview) {
            logoPreviewImg.src = window.DEFAULT_TRYZUB_BASE64;
            logoPreview.style.display = 'flex';
            showToast("Герб скинуто до типового!", true);
        } else if (logoPreview) {
            logoPreview.style.display = 'none';
        }
    });

    initLogo();

    // 11. Інтеграція бібліотеки shevchenko з кешуванням для відмінювання ПІБ
    const namesCache = {};

    async function declineFullName(fullName, caseName) {
        if (!window.shevchenko || !fullName) return fullName;

        const cacheKey = `${fullName.trim()}_${caseName}`;
        if (namesCache[cacheKey]) return namesCache[cacheKey];

        const parts = fullName.trim().split(/\s+/);
        let person = parts.length >= 3
            ? { familyName: parts[0], givenName: parts[1], patronymicName: parts.slice(2).join(' ') }
            : { givenName: parts[0] };
        person.gender = (person.patronymicName?.toLowerCase().endsWith('на') ? 'feminine' : 'masculine');

        try {
            const declined = (caseName === 'genitive' ? await window.shevchenko.inGenitive(person) : await window.shevchenko.inDative(person));
            const result = [declined.familyName, declined.givenName, declined.patronymicName].filter(Boolean).join(' ');
            namesCache[cacheKey] = result;
            return result;
        } catch (e) {
            return fullName;
        }
    }

    async function setupAutoDecline(inputId, spinnerId, genId, datId, helperIds) {
        const input = document.getElementById(inputId);
        const ids = Array.isArray(helperIds) ? helperIds : [helperIds];
        input?.addEventListener('blur', async () => {
            if (!input.value.trim()) return;
            const spinner = document.getElementById(spinnerId);
            if (spinner) spinner.style.display = 'block';

            if (genId) {
                const genEl = document.getElementById(genId);
                if (genEl && (!genEl.value.trim() || genEl.dataset.sourceNom !== input.value)) {
                    genEl.value = await declineFullName(input.value, 'genitive');
                    genEl.dataset.sourceNom = input.value;
                }
            }
            if (datId) {
                const datEl = document.getElementById(datId);
                if (datEl && (!datEl.value.trim() || datEl.dataset.sourceNom !== input.value)) {
                    datEl.value = await declineFullName(input.value, 'dative');
                    datEl.dataset.sourceNom = input.value;
                }
            }
            ids.forEach(hid => {
                const helper = document.getElementById(hid);
                if (helper) helper.style.display = 'block';
            });
            if (spinner) spinner.style.display = 'none';
        });
    }

    setupAutoDecline('applicantName', 'spinnerApplicant', 'applicantNameGenitive', null, 'applicantGenitiveHelper');
    setupAutoDecline('helpReceiverName', 'spinnerReceiver', 'helpReceiverNameGenitive', 'helpReceiverNameDative', ['receiverDativeHelper', 'receiverGenitiveHelper']);
    setupAutoDecline('workerName', 'spinnerWorker', 'workerNameGenitive', null, 'workerGenitiveHelper');

    async function ensureAllNamesDeclined() {
        const tasks = [];

        const appInput = document.getElementById('applicantName')?.value.trim();
        if (appInput) {
            const genEl = document.getElementById('applicantNameGenitive');
            if (genEl && (!genEl.value.trim() || genEl.dataset.sourceNom !== appInput)) {
                tasks.push(declineFullName(appInput, 'genitive').then(r => {
                    genEl.value = r || appInput;
                    genEl.dataset.sourceNom = appInput;
                }));
            }
        }

        const recInput = document.getElementById('helpReceiverName')?.value.trim();
        if (recInput) {
            const genEl = document.getElementById('helpReceiverNameGenitive');
            const datEl = document.getElementById('helpReceiverNameDative');
            if (genEl && (!genEl.value.trim() || genEl.dataset.sourceNom !== recInput)) {
                tasks.push(declineFullName(recInput, 'genitive').then(r => {
                    genEl.value = r || recInput;
                    genEl.dataset.sourceNom = recInput;
                }));
            }
            if (datEl && (!datEl.value.trim() || datEl.dataset.sourceNom !== recInput)) {
                tasks.push(declineFullName(recInput, 'dative').then(r => {
                    datEl.value = r || recInput;
                    datEl.dataset.sourceNom = recInput;
                }));
            }
        }

        const workerInput = document.getElementById('workerName')?.value.trim();
        if (workerInput) {
            const genEl = document.getElementById('workerNameGenitive');
            if (genEl && (!genEl.value.trim() || genEl.dataset.sourceNom !== workerInput)) {
                tasks.push(declineFullName(workerInput, 'genitive').then(r => {
                    genEl.value = r || workerInput;
                    genEl.dataset.sourceNom = workerInput;
                }));
            }
        }

        await Promise.all(tasks);
    }

    // 12. Пошук категорії суб'єкта права та відображення підказок
    lawPointSearch?.addEventListener('input', (e) => {
        const val = e.target.value.trim();
        if (clearLawSearchBtn) {
            clearLawSearchBtn.style.display = val ? 'inline-flex' : 'none';
        }

        const revMap = window.categoryReverseMap || {};
        if (revMap[val]) {
            lawPointHidden.value = revMap[val];
            lawPointSearch.classList.remove('error-border');
        } else {
            lawPointHidden.value = "";
        }
        handleCategoryChange();
    });

    lawPointSearch?.addEventListener('focus', function () {
        this.select();
    });

    clearLawSearchBtn?.addEventListener('click', () => {
        if (lawPointSearch) {
            lawPointSearch.value = '';
            lawPointHidden.value = '';
            clearLawSearchBtn.style.display = 'none';
            lawPointSearch.focus();
            handleCategoryChange();
        }
    });

    helpIconBtn?.addEventListener('click', () => {
        const lawDesc = document.getElementById('lawDescription');
        if (lawDesc && lawPointHidden.value) {
            lawDesc.style.display = (lawDesc.style.display === 'block' ? 'none' : 'block');
        }
    });

    // 12Б. Додаткова інформація про клієнта (РНОКПП, дата народження) та про справу (Категорія/Підкатегорія права)
    const clientRnokppInput = document.getElementById('clientRnokpp');
    const clientRnokppReqStar = document.getElementById('clientRnokppReqStar');
    const clientIsChildCheckbox = document.getElementById('clientIsChild');
    const clientNoRnokppRefusalCheckbox = document.getElementById('clientNoRnokppRefusal');
    const clientRnokppNotSpecifiedCheckbox = document.getElementById('clientRnokppNotSpecified');
    const clientRnokppAutoHint = document.getElementById('clientRnokppAutoHint');
    const clientRnokppWarning = document.getElementById('clientRnokppWarning');
    const clientBirthDateInput = document.getElementById('clientBirthDate');

    const NOT_SPECIFIED_FIELD_MAP = [
        { inputId: 'applicantPhone', checkId: 'applicantPhoneNotSpecified', starId: 'applicantPhoneReqStar' },
        { inputId: 'applicantAddress', checkId: 'applicantAddressNotSpecified', starId: 'applicantAddressReqStar' },
        { inputId: 'applicantPassport', checkId: 'applicantPassportNotSpecified', starId: 'applicantPassportReqStar' },
        { inputId: 'clientBirthDate', checkId: 'clientBirthDateNotSpecified', starId: 'clientBirthDateReqStar' }
    ];

    function isFieldMarkedNotSpecified(inputId) {
        if (!isRemoteIntakeChannel()) return false;
        if (inputId === 'clientRnokpp') return Boolean(clientRnokppNotSpecifiedCheckbox?.checked);
        const item = NOT_SPECIFIED_FIELD_MAP.find(f => f.inputId === inputId);
        return Boolean(item && document.getElementById(item.checkId)?.checked);
    }

    function syncNotSpecifiedFields() {
        const remote = isRemoteIntakeChannel();
        NOT_SPECIFIED_FIELD_MAP.forEach(item => {
            const inp = document.getElementById(item.inputId);
            const chk = document.getElementById(item.checkId);
            const star = document.getElementById(item.starId);
            const skip = Boolean(remote && chk?.checked);
            if (inp) {
                inp.disabled = skip;
                if (skip) {
                    inp.value = '';
                    inp.classList.remove('error-border');
                    if (item.inputId === 'clientBirthDate') {
                        inp.dataset.autoFromRnokpp = '';
                    }
                }
            }
            if (star) star.style.display = skip ? 'none' : 'inline';
        });
    }

    NOT_SPECIFIED_FIELD_MAP.forEach(item => {
        const chk = document.getElementById(item.checkId);
        chk?.addEventListener('change', () => {
            syncNotSpecifiedFields();
            if (item.inputId === 'applicantPhone' || item.inputId === 'applicantAddress') {
                syncSameAsRepFields();
            }
            updateNavStatus();
        });
    });

    const bvpdRepresentativePanel = document.getElementById('bvpdRepresentativePanel');
    const bvpdRepSummaryBanner = document.getElementById('bvpdRepSummaryBanner');
    const bvpdRepresentativeTypeSelect = document.getElementById('bvpdRepresentativeType');
    const bvpdRepresentativeBasisInput = document.getElementById('bvpdRepresentativeBasis');
    const bvpdClientPhoneInput = document.getElementById('bvpdClientPhone');
    const bvpdClientPhoneSameAsRep = document.getElementById('bvpdClientPhoneSameAsRep');
    const bvpdClientEmailInput = document.getElementById('bvpdClientEmail');
    const bvpdClientAddressInput = document.getElementById('bvpdClientAddress');
    const bvpdClientAddressSameAsRep = document.getElementById('bvpdClientAddressSameAsRep');
    const bvpdClientPassportInput = document.getElementById('bvpdClientPassport');
    const bvpdPoaRepOfferBanner = document.getElementById('bvpdPoaRepOfferBanner');
    const bvpdPoaRepOfferText = document.getElementById('bvpdPoaRepOfferText');
    const btnBvpdApplyPoaRep = document.getElementById('btnBvpdApplyPoaRep');
    const btnBvpdDismissPoaRep = document.getElementById('btnBvpdDismissPoaRep');
    let _pendingPoaRepOffer = null;

    bindBvpdPhoneMask(bvpdClientPhoneInput);

    function isRepresentativeMode() {
        const appName = (document.getElementById('applicantName')?.value || '').trim();
        const recName = (document.getElementById('helpReceiverName')?.value || '').trim();
        return Boolean(appName && recName && appName.toLowerCase() !== recName.toLowerCase());
    }

    function syncSameAsRepFields() {
        if (bvpdClientPhoneInput) {
            if (bvpdClientPhoneSameAsRep?.checked) {
                const repPhoneVal = formatBvpdUaPhone(document.getElementById('applicantPhone')?.value || '');
                bvpdClientPhoneInput.value = repPhoneVal;
                bvpdClientPhoneInput.disabled = true;
            } else {
                bvpdClientPhoneInput.disabled = false;
            }
        }
        if (bvpdClientAddressInput) {
            if (bvpdClientAddressSameAsRep?.checked) {
                bvpdClientAddressInput.value = (document.getElementById('applicantAddress')?.value || '').trim();
                bvpdClientAddressInput.disabled = true;
            } else {
                bvpdClientAddressInput.disabled = false;
            }
        }
    }

    function syncRepresentativePanelVisibility() {
        const repMode = isRepresentativeMode();
        if (!bvpdRepresentativePanel) return repMode;
        bvpdRepresentativePanel.style.display = repMode ? 'block' : 'none';
        if (repMode) {
            const appName = (document.getElementById('applicantName')?.value || '').trim();
            const recName = (document.getElementById('helpReceiverName')?.value || '').trim();
            if (bvpdRepSummaryBanner) {
                bvpdRepSummaryBanner.innerHTML =
                    'Виявлено представника: у базу клієнтів буде окремо записано представника <strong>«' + escHtmlBvpd(appName) + '»</strong> (без власних справ) та клієнта <strong>«' + escHtmlBvpd(recName) + '»</strong> (із цією справою та посиланням на представника).';
            }
            if (bvpdRepresentativeTypeSelect && !bvpdRepresentativeTypeSelect.value && clientIsChildCheckbox?.checked) {
                bvpdRepresentativeTypeSelect.value = 'Законний представник';
            }
            syncSameAsRepFields();
        } else if (bvpdRepresentativeTypeSelect) {
            bvpdRepresentativeTypeSelect.classList.remove('error-border');
        }
        return repMode;
    }

    document.getElementById('applicantName')?.addEventListener('input', () => {
        syncRepresentativePanelVisibility();
        updateNavStatus();
    });
    document.getElementById('helpReceiverName')?.addEventListener('input', () => {
        syncRepresentativePanelVisibility();
        updateNavStatus();
    });
    document.getElementById('applicantPhone')?.addEventListener('input', () => {
        if (bvpdClientPhoneSameAsRep?.checked) syncSameAsRepFields();
    });
    document.getElementById('applicantAddress')?.addEventListener('input', () => {
        if (bvpdClientAddressSameAsRep?.checked) syncSameAsRepFields();
    });
    bvpdClientPhoneSameAsRep?.addEventListener('change', () => {
        syncSameAsRepFields();
    });
    bvpdClientAddressSameAsRep?.addEventListener('change', () => {
        syncSameAsRepFields();
    });
    bvpdRepresentativeTypeSelect?.addEventListener('change', () => {
        if (bvpdRepresentativeTypeSelect.value) {
            bvpdRepresentativeTypeSelect.classList.remove('error-border');
        }
        updateNavStatus();
    });
    btnBvpdDismissPoaRep?.addEventListener('click', () => {
        _pendingPoaRepOffer = null;
        if (bvpdPoaRepOfferBanner) bvpdPoaRepOfferBanner.style.display = 'none';
    });
    btnBvpdApplyPoaRep?.addEventListener('click', () => {
        if (!_pendingPoaRepOffer || !_pendingPoaRepOffer.client) return;
        const rep = _pendingPoaRepOffer;
        const repCl = rep.client;
        const appNameEl = document.getElementById('applicantName');
        const appPhoneEl = document.getElementById('applicantPhone');
        const appEmailEl = document.getElementById('applicantEmail');
        const appAddressEl = document.getElementById('applicantAddress');
        const appPassportEl = document.getElementById('applicantPassport');
        const receiverEl = document.getElementById('helpReceiverName');

        const curClientPhone = (appPhoneEl?.value || '').trim();
        const curClientEmail = (appEmailEl?.value || '').trim();
        const curClientAddress = (appAddressEl?.value || '').trim();
        const curClientPassport = (appPassportEl?.value || '').trim();
        const curClientName = (receiverEl?.value || appNameEl?.value || '').trim();

        if (receiverEl && curClientName) {
            receiverEl.value = curClientName;
            receiverEl.dispatchEvent(new Event('input', { bubbles: true }));
            triggerInflectionWhenReady(receiverEl);
        }

        if (bvpdClientPhoneSameAsRep) bvpdClientPhoneSameAsRep.checked = false;
        if (bvpdClientAddressSameAsRep) bvpdClientAddressSameAsRep.checked = false;
        syncSameAsRepFields();
        if (bvpdClientPhoneInput) bvpdClientPhoneInput.value = formatBvpdUaPhone(curClientPhone);
        if (bvpdClientEmailInput) bvpdClientEmailInput.value = curClientEmail;
        if (bvpdClientAddressInput) bvpdClientAddressInput.value = curClientAddress;
        if (bvpdClientPassportInput) bvpdClientPassportInput.value = curClientPassport;

        if (appNameEl) {
            appNameEl.value = repCl.full_name || '';
            const genEl = document.getElementById('applicantNameGenitive');
            if (genEl) { genEl.value = ''; delete genEl.dataset.sourceNom; }
            appNameEl.dispatchEvent(new Event('input', { bubbles: true }));
            triggerInflectionWhenReady(appNameEl);
        }
        if (appPhoneEl) {
            appPhoneEl.value = formatBvpdUaPhone(repCl.phone || '');
            appPhoneEl.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (appEmailEl) appEmailEl.value = repCl.email || '';
        if (appAddressEl) appAddressEl.value = repCl.address || '';
        if (appPassportEl) appPassportEl.value = repCl.passport_info || '';
        if (bvpdRepresentativeTypeSelect) bvpdRepresentativeTypeSelect.value = rep.type || 'За довіреністю';
        if (bvpdRepresentativeBasisInput) bvpdRepresentativeBasisInput.value = rep.basis || '';

        _pendingPoaRepOffer = null;
        if (bvpdPoaRepOfferBanner) bvpdPoaRepOfferBanner.style.display = 'none';
        syncRepresentativePanelVisibility();
        updateNavStatus();
        showToast('Дані представника за довіреністю підставлено у блок 1', true);
    });

    const caseLawCategorySelect = document.getElementById('caseLawCategory');
    const caseLawSubcategorySelect = document.getElementById('caseLawSubcategory');
    const caseLawSubcategoryCustomBlock = document.getElementById('caseLawSubcategoryCustomBlock');
    const caseLawSubcategoryCustomInput = document.getElementById('caseLawSubcategoryCustom');

    function getClientRnokppStatus() {
        if (clientIsChildCheckbox?.checked) return 'child';
        if (clientNoRnokppRefusalCheckbox?.checked) return 'refused';
        if (isRemoteIntakeChannel() && clientRnokppNotSpecifiedCheckbox?.checked) return 'not_specified';
        return '';
    }

    function syncRnokppDisabledState() {
        const exempt = Boolean(
            clientIsChildCheckbox?.checked ||
            clientNoRnokppRefusalCheckbox?.checked ||
            (isRemoteIntakeChannel() && clientRnokppNotSpecifiedCheckbox?.checked)
        );
        if (clientRnokppInput) {
            clientRnokppInput.disabled = exempt;
            if (exempt) {
                clientRnokppInput.value = '';
                clientRnokppInput.classList.remove('error-border');
            }
        }
        if (clientRnokppReqStar) {
            clientRnokppReqStar.style.display = exempt ? 'none' : 'inline';
        }
        if (exempt) {
            if (clientRnokppWarning) clientRnokppWarning.style.display = 'none';
            if (clientRnokppAutoHint) clientRnokppAutoHint.style.display = 'none';
        }
    }

    function evaluateRnokppInput(applyAutoBirthDate) {
        if (!clientRnokppInput) return;
        const digits = String(clientRnokppInput.value || '').replace(/\D/g, '').slice(0, 10);
        if (clientRnokppInput.value !== digits) {
            clientRnokppInput.value = digits;
        }
        const parsed = typeof window.parseUaRnokpp === 'function'
            ? window.parseUaRnokpp(digits)
            : { digits, is10Digits: digits.length === 10, checksumValid: true, birthDate: '' };

        if (parsed.is10Digits) {
            clientRnokppInput.classList.remove('error-border');
            if (clientRnokppWarning) {
                if (!parsed.checksumValid) {
                    clientRnokppWarning.textContent = 'Увага: контрольна цифра РНОКПП не збігається — перевірте цифри. Генерація не блокується.';
                    clientRnokppWarning.style.display = 'block';
                } else {
                    clientRnokppWarning.style.display = 'none';
                }
            }
            if (applyAutoBirthDate && parsed.birthDate && clientBirthDateInput) {
                const curBirth = String(clientBirthDateInput.value || '').trim();
                if (!curBirth || clientBirthDateInput.dataset.autoFromRnokpp === '1') {
                    clientBirthDateInput.value = parsed.birthDate;
                    clientBirthDateInput.dataset.autoFromRnokpp = '1';
                    clientBirthDateInput.classList.remove('error-border');
                    if (clientRnokppAutoHint) {
                        clientRnokppAutoHint.textContent = `Дату народження визначено з РНОКПП: ${parsed.birthDate}`;
                        clientRnokppAutoHint.style.display = 'block';
                    }
                }
            }
        } else {
            if (clientRnokppWarning) clientRnokppWarning.style.display = 'none';
            if (clientRnokppAutoHint) clientRnokppAutoHint.style.display = 'none';
        }
    }

    clientRnokppInput?.addEventListener('input', () => {
        evaluateRnokppInput(true);
        updateNavStatus();
    });

    clientIsChildCheckbox?.addEventListener('change', () => {
        if (clientIsChildCheckbox.checked) {
            if (clientNoRnokppRefusalCheckbox) clientNoRnokppRefusalCheckbox.checked = false;
            if (clientRnokppNotSpecifiedCheckbox) clientRnokppNotSpecifiedCheckbox.checked = false;
        }
        syncRnokppDisabledState();
        syncRepresentativePanelVisibility();
        updateNavStatus();
    });

    clientNoRnokppRefusalCheckbox?.addEventListener('change', () => {
        if (clientNoRnokppRefusalCheckbox.checked) {
            if (clientIsChildCheckbox) clientIsChildCheckbox.checked = false;
            if (clientRnokppNotSpecifiedCheckbox) clientRnokppNotSpecifiedCheckbox.checked = false;
        }
        syncRnokppDisabledState();
        updateNavStatus();
    });

    clientRnokppNotSpecifiedCheckbox?.addEventListener('change', () => {
        if (clientRnokppNotSpecifiedCheckbox.checked) {
            if (clientIsChildCheckbox) clientIsChildCheckbox.checked = false;
            if (clientNoRnokppRefusalCheckbox) clientNoRnokppRefusalCheckbox.checked = false;
        }
        syncRnokppDisabledState();
        updateNavStatus();
    });

    clientBirthDateInput?.addEventListener('input', () => {
        const formatted = typeof window.formatUaDateInputMask === 'function'
            ? window.formatUaDateInputMask(clientBirthDateInput.value)
            : clientBirthDateInput.value;
        if (clientBirthDateInput.value !== formatted) {
            clientBirthDateInput.value = formatted;
        }
        clientBirthDateInput.dataset.autoFromRnokpp = '';
        if (clientRnokppAutoHint) clientRnokppAutoHint.style.display = 'none';
        if (typeof window.isValidUaBirthDate === 'function' && window.isValidUaBirthDate(formatted)) {
            clientBirthDateInput.classList.remove('error-border');
        }
        updateNavStatus();
    });

    function syncCustomSubcategoryVisibility() {
        if (!caseLawSubcategorySelect || !caseLawSubcategoryCustomBlock) return;
        const isOther = typeof window.isOtherLawSubcategory === 'function'
            ? window.isOtherLawSubcategory(caseLawSubcategorySelect.value)
            : String(caseLawSubcategorySelect.value || '').toLowerCase().startsWith('інша підкатегорія');
        if (isOther) {
            caseLawSubcategoryCustomBlock.style.display = 'block';
        } else {
            caseLawSubcategoryCustomBlock.style.display = 'none';
            if (caseLawSubcategoryCustomInput) {
                caseLawSubcategoryCustomInput.value = '';
                caseLawSubcategoryCustomInput.classList.remove('error-border');
            }
        }
    }

    function populateCaseSubcategories(categoryName, preselectStoredValue) {
        if (!caseLawSubcategorySelect) return;
        const normCat = typeof window.normalizeLawCategoryName === 'function'
            ? window.normalizeLawCategoryName(categoryName)
            : String(categoryName || '').trim();
        const subs = typeof window.getLawSubcategories === 'function'
            ? window.getLawSubcategories(normCat)
            : [];

        caseLawSubcategorySelect.innerHTML = '';
        const placeholderOpt = document.createElement('option');
        placeholderOpt.value = '';
        placeholderOpt.disabled = true;
        placeholderOpt.selected = true;
        placeholderOpt.textContent = normCat && subs.length
            ? 'Оберіть підкатегорію права...'
            : 'Спочатку оберіть категорію права...';
        caseLawSubcategorySelect.appendChild(placeholderOpt);

        if (!normCat || !subs.length) {
            caseLawSubcategorySelect.disabled = true;
            if (caseLawSubcategoryCustomInput) caseLawSubcategoryCustomInput.value = '';
            syncCustomSubcategoryVisibility();
            return;
        }

        subs.forEach(sub => {
            const opt = document.createElement('option');
            opt.value = sub;
            opt.textContent = sub;
            caseLawSubcategorySelect.appendChild(opt);
        });
        caseLawSubcategorySelect.disabled = false;

        if (preselectStoredValue) {
            const parsed = typeof window.parseStoredLawSubcategory === 'function'
                ? window.parseStoredLawSubcategory(normCat, preselectStoredValue)
                : { selectValue: preselectStoredValue, customText: '' };
            if (parsed.selectValue) {
                caseLawSubcategorySelect.value = parsed.selectValue;
                if (caseLawSubcategoryCustomInput) {
                    caseLawSubcategoryCustomInput.value = parsed.customText || '';
                }
            }
        } else if (subs.length === 1 && typeof window.isOtherLawSubcategory === 'function' && window.isOtherLawSubcategory(subs[0])) {
            caseLawSubcategorySelect.value = subs[0];
        }

        syncCustomSubcategoryVisibility();
    }

    if (caseLawCategorySelect) {
        const categoriesList = Array.isArray(window.BPD_LAW_CATEGORY_LIST) ? window.BPD_LAW_CATEGORY_LIST : [];
        categoriesList.forEach(cat => {
            const opt = document.createElement('option');
            opt.value = cat;
            opt.textContent = cat;
            caseLawCategorySelect.appendChild(opt);
        });
        caseLawCategorySelect.addEventListener('change', () => {
            caseLawCategorySelect.classList.remove('error-border');
            caseLawSubcategorySelect?.classList.remove('error-border');
            populateCaseSubcategories(caseLawCategorySelect.value, '');
            updateNavStatus();
        });
    }

    caseLawSubcategorySelect?.addEventListener('change', () => {
        caseLawSubcategorySelect.classList.remove('error-border');
        syncCustomSubcategoryVisibility();
        updateNavStatus();
    });

    caseLawSubcategoryCustomInput?.addEventListener('input', () => {
        if (caseLawSubcategoryCustomInput.value.trim()) {
            caseLawSubcategoryCustomInput.classList.remove('error-border');
        }
        updateNavStatus();
    });

    syncRnokppDisabledState();
    populateCaseSubcategories('', '');

    // 13. Доходи: розрахунок середнього доходу за 3 місяці, визначення кварталу та валідація лімітів
    let activeIncomeTab = 'simple';
    let incomeCalcMode = 'simple';
    window.incomeCalcMode = 'simple';

    function setIncomeTab(tabName) {
        const isAdvanced = (tabName === 'extended' || tabName === 'advanced');
        activeIncomeTab = isAdvanced ? 'extended' : 'simple';
        incomeCalcMode = isAdvanced ? 'advanced' : 'simple';
        window.incomeCalcMode = incomeCalcMode;

        const btnSimple = document.getElementById('tabSimpleCalc');
        const btnExt = document.getElementById('tabExtendedCalc');
        const blockSimple = document.getElementById('threeMonthsBlock');
        const blockExt = document.getElementById('extendedCalcBlock');

        if (isAdvanced) {
            btnSimple?.classList.remove('active');
            btnExt?.classList.add('active');
            if (blockSimple) blockSimple.style.display = 'none';
            if (blockExt) blockExt.style.display = 'block';

            ['incomeMonth1', 'incomeMonth2', 'incomeMonth3'].forEach(id => {
                document.getElementById(id)?.classList.remove('error-border');
            });

            // Якщо всі картки місяців порожні, створимо по одному рядку
            [1, 2, 3].forEach(m => {
                const c = document.getElementById(`incomeRowsContainer${m}`);
                if (c && c.children.length === 0) {
                    createIncomeRow(m);
                }
            });

            syncExtendedIncome();
        } else {
            btnSimple?.classList.add('active');
            btnExt?.classList.remove('active');
            if (blockSimple) blockSimple.style.display = 'grid';
            if (blockExt) blockExt.style.display = 'none';

            calculateAverageIncome();
        }
        updateNavStatus();
    }
    window.setIncomeTab = setIncomeTab;

    document.getElementById('tabSimpleCalc')?.addEventListener('click', () => setIncomeTab('simple'));
    document.getElementById('tabExtendedCalc')?.addEventListener('click', () => setIncomeTab('extended'));

    // Мобільний акордеон для карток місяців доходів
    function toggleMonthCard(card) {
        if (!card) return;
        const collapsed = card.classList.toggle('is-collapsed');
        const header = card.querySelector('.month-card-header');
        header?.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    }

    document.querySelectorAll('.month-card-header').forEach(header => {
        header.addEventListener('click', () => toggleMonthCard(header.closest('.month-card')));
        header.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleMonthCard(header.closest('.month-card'));
            }
        });
    });

    function updateQuarterMonths() {
        const quarterEl = document.getElementById('incomePeriodQuarter');
        if (!quarterEl) return;
        const q = quarterEl.value;
        const qMap = window.QUARTER_MONTHS || {};
        const months = qMap[q];
        if (months) {
            const l1 = document.getElementById('labelMonth1');
            const l2 = document.getElementById('labelMonth2');
            const l3 = document.getElementById('labelMonth3');
            if (l1) l1.textContent = months[0].charAt(0).toUpperCase() + months[0].slice(1);
            if (l2) l2.textContent = months[1].charAt(0).toUpperCase() + months[1].slice(1);
            if (l3) l3.textContent = months[2].charAt(0).toUpperCase() + months[2].slice(1);

            const mTitle1 = document.getElementById('monthTitle1');
            const mTitle2 = document.getElementById('monthTitle2');
            const mTitle3 = document.getElementById('monthTitle3');
            if (mTitle1) mTitle1.textContent = months[0].charAt(0).toUpperCase() + months[0].slice(1);
            if (mTitle2) mTitle2.textContent = months[1].charAt(0).toUpperCase() + months[1].slice(1);
            if (mTitle3) mTitle3.textContent = months[2].charAt(0).toUpperCase() + months[2].slice(1);
        }
        if (activeIncomeTab === 'extended') {
            checkIncomeLimits();
        }
    }
    document.getElementById('incomePeriodQuarter')?.addEventListener('change', updateQuarterMonths);

    // Створення рядка доходу в розширеному калькуляторі
    function createIncomeRow(containerIndex, initialData = {}) {
        const container = document.getElementById(`incomeRowsContainer${containerIndex}`);
        if (!container) return null;

        const row = document.createElement('div');
        row.className = 'income-row';

        const codes = window.IncomeCalculator?.INCOME_CODES || [];
        const optgroups = [
            { label: "💼 Оподатковувані доходи (зарплата, пенсія, ЦПД)", codes: ['101', '102', 'pfu', '185', '140', '103', '157', '126', '127'] },
            { label: "🌾 Доходи з періодичним розподілом (паї, майно)", codes: ['106_195', '104', '105', '109', '114_115'] },
            { label: "🔻 Відрахування з доходу (пп. 1 п. 4 Методики)", codes: ['alimony_paid'] },
            { label: "🏛️ Соціальні виплати код 128 (ВРАХОВУЮТЬСЯ)", codes: ['128_low_income', '128_birth_monthly', '128_unemployment', '128_utilities_privilege', '128_single_mother'] },
            { label: "🛡️ Соціальні виплати код 128 (НЕ враховуються)", codes: ['128_vpo', '128_pregnancy', '128_birth_lump', '128_adoption_lump', '128_subsidy', '128_baby_package', '128_nanny', '128_care', '128_independence_day', '128_alimony_temp', '128_guardianship', '128_other_lump'] },
            { label: "🚫 Інші неоподатковувані доходи (НЕ враховуються)", codes: ['113', '153_197', '151', '148_179', '131_205', '156', '129'] }
        ];

        let selectHtml = `<select class="income-code-select">`;
        optgroups.forEach(grp => {
            selectHtml += `<optgroup label="${grp.label}">`;
            grp.codes.forEach(cid => {
                const cDef = codes.find(c => c.id === cid);
                if (cDef) {
                    const sel = (initialData.codeId === cDef.id) ? 'selected' : '';
                    selectHtml += `<option value="${cDef.id}" ${sel}>${cDef.name}</option>`;
                }
            });
            selectHtml += `</optgroup>`;
        });
        selectHtml += `</select>`;

        row.innerHTML = `
            <div class="income-row-main">
                ${selectHtml}
                <input type="number" class="income-amount-input" placeholder="Сума (грн)" step="0.01" min="0">
                <select class="income-periodicity-select" style="display: none;">
                    <option value="1">Період: 1 міс.</option>
                    <option value="3">Період: 3 міс. (квартал)</option>
                    <option value="6">Період: 6 міс. (півріччя)</option>
                    <option value="12" selected>Період: 12 міс. (рік)</option>
                </select>
                <button type="button" class="btn-icon btn-remove-income" title="Видалити рядок" aria-label="Видалити рядок">✕</button>
            </div>
            <div class="income-row-options">
                <label class="income-checkbox-label income-tax-label" style="display: none;">
                    <input type="checkbox" class="income-tax-zero" ${initialData.isTaxZero ? 'checked' : ''}>
                    <span>Податок у 4ДФ = 0,00 грн</span>
                </label>
                <label class="income-checkbox-label income-debt-label" style="display: none;">
                    <input type="checkbox" class="income-debt-check" ${initialData.isDebt ? 'checked' : ''}>
                    <span>Фактично НЕ виплачено (довідка про заборгованість)</span>
                </label>
            </div>
            <div class="income-badge"></div>
        `;

        container.appendChild(row);

        const codeSelect = row.querySelector('.income-code-select');
        const amountInput = row.querySelector('.income-amount-input');
        if (amountInput && initialData.amount !== undefined && initialData.amount !== null) {
            amountInput.value = String(initialData.amount);
        }
        const periodicitySelect = row.querySelector('.income-periodicity-select');
        const taxLabel = row.querySelector('.income-tax-label');
        const taxCheck = row.querySelector('.income-tax-zero');
        const debtLabel = row.querySelector('.income-debt-label');
        const debtCheck = row.querySelector('.income-debt-check');
        const removeBtn = row.querySelector('.btn-remove-income');
        const optionsWrap = row.querySelector('.income-row-options');

        function updateRowControls() {
            const selectedCodeId = codeSelect.value;
            const cfg = window.IncomeCalculator?.getCodeConfig(selectedCodeId) || {};

            if (cfg.allowPeriodicity) {
                periodicitySelect.style.display = 'inline-block';
                if (initialData.periodicity) {
                    periodicitySelect.value = initialData.periodicity;
                }
            } else {
                periodicitySelect.style.display = 'none';
            }

            if (cfg.allowTaxZero) {
                taxLabel.style.display = 'inline-flex';
            } else {
                taxLabel.style.display = 'none';
                taxCheck.checked = false;
            }

            if (cfg.allowDebt) {
                debtLabel.style.display = 'inline-flex';
            } else {
                debtLabel.style.display = 'none';
                debtCheck.checked = false;
            }

            if (optionsWrap) {
                optionsWrap.style.display = (cfg.allowTaxZero || cfg.allowDebt) ? 'flex' : 'none';
            }
        }

        codeSelect.addEventListener('change', () => {
            updateRowControls();
            syncExtendedIncome();
        });

        amountInput.addEventListener('input', syncExtendedIncome);
        periodicitySelect.addEventListener('change', syncExtendedIncome);
        taxCheck.addEventListener('change', syncExtendedIncome);
        debtCheck.addEventListener('change', syncExtendedIncome);

        removeBtn.addEventListener('click', () => {
            row.remove();
            syncExtendedIncome();
        });

        updateRowControls();
        return row;
    }
    window.createIncomeRow = createIncomeRow;

    [1, 2, 3].forEach(mIndex => {
        document.getElementById(`btnAddIncome${mIndex}`)?.addEventListener('click', () => {
            const card = document.getElementById(`monthCard${mIndex}`);
            if (card?.classList.contains('is-collapsed')) {
                toggleMonthCard(card);
            }
            const r = createIncomeRow(mIndex);
            r?.querySelector('.income-amount-input')?.focus();
            syncExtendedIncome();
        });
    });

    document.getElementById('fopStatusSelect')?.addEventListener('change', syncExtendedIncome);
    document.getElementById('pensionFirstTimeCheck')?.addEventListener('change', (e) => {
        const pBlock = document.getElementById('pensionFirstTimeBlock');
        if (pBlock) pBlock.style.display = e.target.checked ? 'block' : 'none';
        syncExtendedIncome();
    });
    document.getElementById('pensionFirstTimeAmount')?.addEventListener('input', syncExtendedIncome);

    function syncExtendedIncome() {
        if (activeIncomeTab !== 'extended' || !window.IncomeCalculator) return;

        const monthsData = [];
        for (let m = 1; m <= 3; m++) {
            const container = document.getElementById(`incomeRowsContainer${m}`);
            const rows = container ? Array.from(container.querySelectorAll('.income-row')) : [];
            const mRowsData = rows.map(r => {
                const codeId = r.querySelector('.income-code-select')?.value || '101';
                const rawAmount = r.querySelector('.income-amount-input')?.value || '';
                const amount = window.IncomeCalculator.parseMoneyToKopecks(rawAmount) / 100;
                const periodicity = parseInt(r.querySelector('.income-periodicity-select')?.value) || 12;
                const isTaxZero = !!r.querySelector('.income-tax-zero')?.checked;
                const isDebt = !!r.querySelector('.income-debt-check')?.checked;
                return { codeId, rawAmount, amount, periodicity, isTaxZero, isDebt, rowEl: r };
            });
            monthsData.push(mRowsData);
        }

        const fopStatus = document.getElementById('fopStatusSelect')?.value || 'none';
        const isPensionFirst = !!document.getElementById('pensionFirstTimeCheck')?.checked;
        const pensionRaw = document.getElementById('pensionFirstTimeAmount')?.value || '';
        const pensionAmount = window.IncomeCalculator.parseMoneyToKopecks(pensionRaw) / 100;

        const calcResult = window.IncomeCalculator.calculateFullState({
            monthsData,
            fopStatus,
            isPensionFirst,
            pensionAmount
        });

        window._lastExtendedIncomeResult = calcResult;

        calcResult.monthsResults.forEach((mRes, idx) => {
            const mNum = idx + 1;
            const accountedSpan = document.getElementById(`monthAccounted${mNum}`);
            if (accountedSpan) {
                accountedSpan.textContent = mRes.accountedSum.toFixed(2);
            }

            mRes.rows.forEach((evalRes, rIdx) => {
                const rowObj = monthsData[idx][rIdx];
                if (!rowObj || !rowObj.rowEl) return;
                const badgeEl = rowObj.rowEl.querySelector('.income-badge');
                if (!badgeEl) return;

                badgeEl.className = 'income-badge';
                if (evalRes.badgeType === 'excluded') {
                    badgeEl.classList.add('badge-excluded');
                    badgeEl.textContent = `Не враховується (0,00 грн)`;
                    badgeEl.title = evalRes.reason || evalRes.badgeText || 'Не підлягає включенню до сукупного доходу';
                } else if (evalRes.badgeType === 'deduction') {
                    badgeEl.classList.add('badge-deduction');
                    badgeEl.textContent = `Відрахування (-${Math.abs(evalRes.accountedAmount).toFixed(2)} грн)`;
                    badgeEl.title = evalRes.reason || evalRes.badgeText || 'Відрахування з доходу згідно з пп. 1 п. 4 Методики';
                } else {
                    badgeEl.classList.add('badge-included');
                    badgeEl.textContent = `Враховується (+${evalRes.accountedAmount.toFixed(2)} грн)`;
                    badgeEl.title = evalRes.normRef || evalRes.badgeText || 'Враховується до сукупного доходу';
                }
            });
        });

        const totalEl = document.getElementById('incomeTotalAmount');
        const avgEl = document.getElementById('incomeAverageAmount');
        const srcEl = document.getElementById('incomeSource');

        if (totalEl) totalEl.value = calcResult.finalQuarterSum.toFixed(2);
        if (avgEl) avgEl.value = calcResult.finalAverageSum.toFixed(2);
        if (srcEl && calcResult.sourcesString) srcEl.value = calcResult.sourcesString;

        checkIncomeLimits();
    }
    window.syncExtendedIncome = syncExtendedIncome;

    function checkIncomeLimits() {
        const val = lawPointHidden?.value;
        const okBanner = document.getElementById('incomeOkBanner');
        const okText = document.getElementById('incomeOkText');
        const statusPill = document.getElementById('incomeStatusPill');
        const warningBox = document.getElementById('incomeWarning');
        const warningDetails = document.getElementById('incomeWarningDetails');
        const limitSpan = document.getElementById('incomeLimitSpan');
        const avgEl = document.getElementById('incomeAverageAmount');
        const totEl = document.getElementById('incomeTotalAmount');

        if (!warningBox) return;

        if (!val || (val !== '1_low' && val !== '1_disability')) {
            warningBox.style.display = 'none';
            if (okBanner) okBanner.style.display = 'none';
            if (warningDetails) warningDetails.innerHTML = '';
            avgEl?.classList.remove('error-border');
            totEl?.classList.remove('error-border');
            if (statusPill) {
                statusPill.className = 'income-status-pill';
                statusPill.textContent = 'п. 1 — Розрахунок';
            }
            return;
        }

        let amountToCheck = 0;
        let limit = 0;
        let errorField = null;

        if (val === '1_disability') {
            limit = window.LIMIT_ABLE || 6656;
            amountToCheck = parseFloat(totEl?.value) || 0;
            errorField = totEl;
            avgEl?.classList.remove('error-border');
        } else if (val === '1_low') {
            const cap = document.getElementById('workingCapacitySelect')?.value;
            const limitAble = window.LIMIT_ABLE || 6656;
            const limitDisabled = window.LIMIT_DISABLED || 5190;
            limit = (cap === 'able') ? limitAble : limitDisabled;
            amountToCheck = parseFloat(avgEl?.value) || 0;
            errorField = avgEl;
            totEl?.classList.remove('error-border');
        }

        const hasEnteredAmount = (errorField && errorField.value.trim() !== '') || amountToCheck > 0;
        let isLimitExceeded = limit > 0 && amountToCheck > limit;
        if (val === '1_low' && limit > 0) {
            const kopecksSource = activeIncomeTab === 'extended'
                ? window._lastExtendedIncomeResult?.finalQuarterKopecks
                : window._lastSimpleQuarterKopecks;
            if (typeof kopecksSource === 'number' && errorField && Math.abs((kopecksSource / 300) - amountToCheck) < 0.01) {
                isLimitExceeded = kopecksSource > Math.round(limit * 300);
            }
        }

        if (isLimitExceeded) {
            if (okBanner) okBanner.style.display = 'none';
            if (statusPill) {
                statusPill.className = 'income-status-pill is-over';
                statusPill.textContent = 'Перевищення порогу';
            }
            if (limitSpan) limitSpan.textContent = limit;
            warningBox.style.display = 'block';
            errorField?.classList.add('error-border');

            if (warningDetails) {
                const diff = amountToCheck - limit;
                let detailsHtml = `
                    <p class="warning-excess-line">
                        Перевищення ліміту на ${diff.toFixed(2)} грн/міс. (середньомісячний дохід: ${amountToCheck.toFixed(2)} грн, встановлений законом поріг: ${limit.toFixed(2)} грн).
                    </p>
                `;

                if (activeIncomeTab === 'extended' && window._lastExtendedIncomeResult) {
                    const res = window._lastExtendedIncomeResult;
                    const q = document.getElementById('incomePeriodQuarter')?.value;
                    const qMap = window.QUARTER_MONTHS || {};
                    const months = qMap[q] || ['Місяць 1', 'Місяць 2', 'Місяць 3'];

                    detailsHtml += `
                        <div class="table-scroll-wrap">
                        <table class="warning-breakdown-table">
                            <thead>
                                <tr>
                                    <th>Період</th>
                                    <th>Нараховано брутто (грн)</th>
                                    <th>Виключено / не враховано (грн)</th>
                                    <th>Враховано до розрахунку (грн)</th>
                                </tr>
                            </thead>
                            <tbody>
                    `;

                    res.monthsResults.forEach((mRes, i) => {
                        const mName = months[i] ? (months[i].charAt(0).toUpperCase() + months[i].slice(1)) : `Місяць ${i + 1}`;
                        detailsHtml += `
                            <tr>
                                <td><strong>${escHtmlBvpd(mName)}</strong></td>
                                <td>${mRes.rawSum.toFixed(2)}</td>
                                <td>${mRes.excludedSum.toFixed(2)}</td>
                                <td><strong>${mRes.accountedSum.toFixed(2)}</strong></td>
                            </tr>
                        `;
                    });

                    detailsHtml += `
                            <tr class="row-total">
                                <td>Разом за квартал:</td>
                                <td>${res.totalRawSum.toFixed(2)}</td>
                                <td>${res.totalExcludedSum.toFixed(2)}</td>
                                <td>${res.monthsAccountedSum.toFixed(2)}</td>
                            </tr>
                            <tr class="row-avg">
                                <td>Підсумковий середньомісячний:</td>
                                <td colspan="2">Джерела: ${escHtmlBvpd(res.sourcesString || '—')}</td>
                                <td>${res.finalAverageSum.toFixed(2)} грн/міс.</td>
                            </tr>
                        </tbody>
                        </table>
                        </div>
                    `;

                    if (res.fopStandard && res.fopStandard.group && res.fopStandard.group !== 'none') {
                        detailsHtml += `
                            <div class="warning-stat-note">
                                <strong>Застосовано законодавчий норматив ФОП (${escHtmlBvpd(res.fopStandard.label)}):</strong>
                                нормативний дохід зафіксовано у розмірі <strong>${res.fopStandard.monthly.toFixed(2)} грн/міс.</strong> (${res.fopStandard.quarterly.toFixed(2)} грн за квартал) згідно з абз. 1–4 пп. 6 п. 3 Методики № 1445/5. Суми за кодом 157 у таблицях ігноруються.
                            </div>
                        `;
                    }

                    if (res.isPensionFirst) {
                        detailsHtml += `
                            <div class="warning-stat-note">
                                <strong>Режим первинного призначення пенсії / звільнення (пп. 5 п. 3 Методики № 1445/5):</strong>
                                середньомісячний дохід зафіксовано на рівні призначеної пенсії <strong>${res.pensionAmount.toFixed(2)} грн/міс.</strong>
                            </div>
                        `;
                    }
                }

                detailsHtml += `
                    <div>
                        <div class="legal-checklist-title">Юридичний чеклист перед прийняттям рішення про відмову:</div>
                        <ul class="legal-checklist">
                            <li>1. Перевірте, чи не належить заявник до інших суб'єктів права за ст. 14 Закону (ВПО, ветерани війни, постраждалі від домашнього насильства, діти тощо), де право на БВПД надається без урахування доходів.</li>
                            <li>2. Перевірте наявність неоподатковуваних доходів за ст. 165 ПК України та абз. 16 пп. 3 п. 2 Методики (одноразова матеріальна допомога, кредити, позики, спадщина, допомога на поховання).</li>
                            <li>3. У разі заборгованості з виплати зарплати чи пенсії — вимагайте довідку про заборгованість від роботодавця або органу ПФУ (абз. 2 пп. 1 п. 2 Методики). Фактично невиплачені суми виключаються з розрахунку.</li>
                            <li>4. У разі підтвердження перевищення ліміту — підготуйте мотивоване письмове рішення про відмову у наданні БВПД відповідно до ч. 1 ст. 15 Закону із зазначенням порядку та строків його оскарження.</li>
                        </ul>
                    </div>
                `;

                warningDetails.innerHTML = detailsHtml;
            }
        } else {
            warningBox.style.display = 'none';
            if (warningDetails) warningDetails.innerHTML = '';
            if (hasEnteredAmount) {
                errorField?.classList.remove('error-border');
                if (okBanner && okText && limit > 0) {
                    const labelTerm = val === '1_disability' ? 'дохід' : 'середньомісячний дохід';
                    okText.innerHTML = `<strong>Дохід у межах норми:</strong> ${labelTerm} ${amountToCheck.toFixed(2)} грн не перевищує встановлений законом поріг (${limit.toFixed(2)} грн).`;
                    okBanner.style.display = 'flex';
                }
                if (statusPill) {
                    statusPill.className = 'income-status-pill is-ok';
                    statusPill.textContent = 'У межах норми';
                }
            } else {
                if (okBanner) okBanner.style.display = 'none';
                if (statusPill) {
                    statusPill.className = 'income-status-pill';
                    statusPill.textContent = val === '1_disability' ? 'п. 1 — Особи з інвалідністю' : 'п. 1 — Малозабезпечені особи';
                }
            }
        }
    }

    document.getElementById('workingCapacitySelect')?.addEventListener('change', checkIncomeLimits);
    document.getElementById('incomeAverageAmount')?.addEventListener('input', () => {
        window._lastSimpleQuarterKopecks = null;
        checkIncomeLimits();
    });
    document.getElementById('incomeTotalAmount')?.addEventListener('input', checkIncomeLimits);

    function calculateAverageIncome() {
        const v1 = document.getElementById('incomeMonth1')?.value || '';
        const v2 = document.getElementById('incomeMonth2')?.value || '';
        const v3 = document.getElementById('incomeMonth3')?.value || '';
        const totalEl = document.getElementById('incomeTotalAmount');
        const avgEl = document.getElementById('incomeAverageAmount');

        if (v1 !== '' || v2 !== '' || v3 !== '') {
            const toKop = window.IncomeCalculator?.parseMoneyToKopecks || (x => Math.max(0, Math.round((Number(String(x).replace(',', '.')) || 0) * 100)));
            const sumKopecks = toKop(v1) + toKop(v2) + toKop(v3);
            window._lastSimpleQuarterKopecks = sumKopecks;
            const sum = sumKopecks / 100;
            const avg = sumKopecks / 300;
            if (totalEl) totalEl.value = sum.toFixed(2);
            if (avgEl) avgEl.value = avg.toFixed(2);
        } else {
            window._lastSimpleQuarterKopecks = null;
            if (totalEl) totalEl.value = '';
            if (avgEl) avgEl.value = '';
        }
        checkIncomeLimits();
    }

    ['incomeMonth1', 'incomeMonth2', 'incomeMonth3'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', calculateAverageIncome);
    });

    function autoFillIncomePeriod() {
        const lawVal = lawPointHidden?.value;
        if (lawVal !== '1_low' && lawVal !== '1_disability') return;

        const dateInput = document.getElementById('docDate');
        const baseDate = dateInput?.valueAsDate ? new Date(dateInput.valueAsDate) : new Date();
        const currentMonth = baseDate.getMonth();
        let targetYear = baseDate.getFullYear();

        const quarterSelect = document.getElementById('incomePeriodQuarter');
        const monthSelect = document.getElementById('incomePeriodMonth');
        const yearInput = document.getElementById('incomeYear');

        if (lawVal === '1_low') {
            let targetQuarter = "";
            switch (currentMonth) {
                case 0: targetQuarter = "3 квартал"; targetYear -= 1; break;
                case 1: case 2: case 3: targetQuarter = "4 квартал"; targetYear -= 1; break;
                case 4: case 5: case 6: targetQuarter = "1 квартал"; break;
                case 7: case 8: case 9: targetQuarter = "2 квартал"; break;
                case 10: case 11: targetQuarter = "3 квартал"; break;
            }
            if (quarterSelect) quarterSelect.value = targetQuarter;
            if (yearInput) yearInput.value = targetYear;
        } else if (lawVal === '1_disability') {
            const months = window.MONTH_NAMES || ["січень", "лютий", "березень", "квітень", "травень", "червень", "липень", "серпень", "вересень", "жовтень", "листопад", "грудень"];
            let targetMonthIndex = currentMonth - 1;
            if (targetMonthIndex < 0) {
                targetMonthIndex = 11;
                targetYear -= 1;
            }

            if (monthSelect) monthSelect.value = months[targetMonthIndex];
            if (yearInput) yearInput.value = targetYear;
        }
        updateQuarterMonths();
    }

    document.getElementById('docDate')?.addEventListener('change', autoFillIncomePeriod);

    function handleCategoryChange() {
        const val = lawPointHidden?.value;
        const lawDesc = document.getElementById('lawDescription');
        const lawDescMap = window.LAW_DESCRIPTIONS || {};

        if (lawDesc) {
            lawDesc.textContent = lawDescMap[val] || "";
            lawDesc.style.display = val ? 'block' : 'none';
        }

        const incSec = document.getElementById('incomeSection');
        const incResBlock = document.getElementById('incomeResultsBlock');
        const avgGrp = document.getElementById('averageAmountGroup');

        if (val === '1_low' || val === '1_disability') {
            if (incSec) incSec.style.display = 'block';
            const periodQ = document.getElementById('periodQuarterBlock');
            const periodM = document.getElementById('periodMonthBlock');
            if (periodQ) periodQ.style.display = (val === '1_low' ? 'block' : 'none');
            if (periodM) periodM.style.display = (val === '1_low' ? 'none' : 'block');

            const tabsContainer = document.getElementById('incomeCalcTabsContainer');
            if (tabsContainer) {
                tabsContainer.style.display = (val === '1_low') ? 'block' : 'none';
            }

            const threeMonthsBlock = document.getElementById('threeMonthsBlock');
            const extendedCalcBlock = document.getElementById('extendedCalcBlock');
            if (val === '1_low') {
                if (activeIncomeTab === 'extended') {
                    if (threeMonthsBlock) threeMonthsBlock.style.display = 'none';
                    if (extendedCalcBlock) extendedCalcBlock.style.display = 'block';
                } else {
                    if (threeMonthsBlock) threeMonthsBlock.style.display = 'grid';
                    if (extendedCalcBlock) extendedCalcBlock.style.display = 'none';
                }
            } else {
                if (threeMonthsBlock) threeMonthsBlock.style.display = 'none';
                if (extendedCalcBlock) extendedCalcBlock.style.display = 'none';
            }

            const capacityRow = document.getElementById('workingCapacityRow');
            if (capacityRow) {
                capacityRow.style.display = (val === '1_low') ? 'block' : 'none';
            }

            if (val === '1_low') {
                if (incResBlock) incResBlock.className = 'row-3';
                if (avgGrp) avgGrp.style.display = 'block';
            } else {
                if (incResBlock) incResBlock.className = 'row';
                if (avgGrp) avgGrp.style.display = 'none';
                const avgEl = document.getElementById('incomeAverageAmount');
                if (avgEl) avgEl.value = '';
            }

            autoFillIncomePeriod();
            checkIncomeLimits();
        } else {
            if (incSec) incSec.style.display = 'none';
            const tabsContainer = document.getElementById('incomeCalcTabsContainer');
            if (tabsContainer) tabsContainer.style.display = 'none';
            const extendedCalcBlock = document.getElementById('extendedCalcBlock');
            if (extendedCalcBlock) extendedCalcBlock.style.display = 'none';
            const warnBox = document.getElementById('incomeWarning');
            if (warnBox) warnBox.style.display = 'none';
            const okBanner = document.getElementById('incomeOkBanner');
            if (okBanner) okBanner.style.display = 'none';
        }
        if (val === '2' && clientIsChildCheckbox && !clientIsChildCheckbox.checked && !clientNoRnokppRefusalCheckbox?.checked && !(clientRnokppInput?.value || '').trim()) {
            clientIsChildCheckbox.checked = true;
            syncRnokppDisabledState();
        }
        updateNavStatus();
    }

    handleCategoryChange();

    // 14. Динамічна таблиця додатків
    function addAttachmentRow() {
        const container = document.getElementById('attachmentsContainer');
        if (!container) return;
        const index = container.children.length + 1;
        const row = document.createElement('div');
        row.className = 'attachment-row';
        row.innerHTML = `<span class="attachment-number">${index}.</span><input type="text" class="attachment-name" placeholder="Назва документа"><div class="attachment-pages-wrap"><span class="attachment-suffix">на</span><input type="text" class="attachment-pages" placeholder="__"><span class="attachment-suffix">арк.</span></div><button type="button" class="btn-icon btn-remove" title="Видалити рядок" aria-label="Видалити рядок">✕</button>`;
        container.appendChild(row);
    }

    const attContainer = document.getElementById('attachmentsContainer');
    if (attContainer && attContainer.children.length === 0) {
        for (let i = 0; i < 5; i++) addAttachmentRow();
    }

    document.getElementById('btnAddAttachment')?.addEventListener('click', addAttachmentRow);
    document.getElementById('attachmentsContainer')?.addEventListener('click', (e) => {
        if (e.target.classList.contains('btn-remove')) {
            e.target.closest('.attachment-row').remove();
            Array.from(document.getElementById('attachmentsContainer').children).forEach((r, i) => {
                const numEl = r.querySelector('.attachment-number');
                if (numEl) numEl.textContent = `${i + 1}.`;
            });
        }
    });

    // 15. Експорт та імпорт профілю клієнта (JSON)
    const profileFields = window.PROFILE_FIELDS || [
        'applicantName', 'applicantNameGenitive', 'applicantPhone', 'applicantEmail',
        'applicantAddress', 'notifyMethod', 'applicantPassport', 'helpReceiverName',
        'helpReceiverNameDative', 'helpReceiverNameGenitive'
    ];

    document.getElementById('btnExportProfile')?.addEventListener('click', () => {
        const profile = {};
        profileFields.forEach(f => { profile[f] = document.getElementById(f)?.value || ''; });
        profile.clientRnokpp = clientRnokppInput?.value || '';
        profile.clientRnokppStatus = getClientRnokppStatus();
        profile.clientBirthDate = clientBirthDateInput?.value || '';
        const blob = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' });
        const name = document.getElementById('applicantName')?.value?.trim() || 'Клієнт';
        saveAs(blob, `Profile_${name}.json`);
        showToast("Профіль завантажено на ПК!", true);
    });

    document.getElementById('btnImportProfile')?.addEventListener('click', () => {
        document.getElementById('importProfileInput')?.click();
    });

    document.getElementById('importProfileInput')?.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const data = JSON.parse(event.target.result);
                profileFields.forEach(f => {
                    const el = document.getElementById(f);
                    if (data[f] !== undefined && el) el.value = data[f];
                });
                if (clientIsChildCheckbox) clientIsChildCheckbox.checked = data.clientRnokppStatus === 'child';
                if (clientNoRnokppRefusalCheckbox) clientNoRnokppRefusalCheckbox.checked = data.clientRnokppStatus === 'refused';
                syncRnokppDisabledState();
                if (clientRnokppInput && data.clientRnokpp !== undefined && !getClientRnokppStatus()) {
                    clientRnokppInput.value = String(data.clientRnokpp || '').replace(/\D/g, '').slice(0, 10);
                    evaluateRnokppInput(false);
                }
                if (clientBirthDateInput && data.clientBirthDate !== undefined) {
                    clientBirthDateInput.value = String(data.clientBirthDate || '');
                    clientBirthDateInput.dataset.autoFromRnokpp = '';
                }
                syncSignerName();
                showToast('Профіль успішно завантажено!', true);
                document.querySelectorAll('.error-border').forEach(el => el.classList.remove('error-border'));
                ['applicantGenitiveHelper', 'receiverDativeHelper', 'receiverGenitiveHelper'].forEach(id => {
                    const h = document.getElementById(id);
                    if (h) h.style.display = 'block';
                });
                updateNavStatus();
            } catch (err) {
                showToast('Помилка читання файлу профілю');
            }
            e.target.value = '';
        };
        reader.readAsText(file);
    });

    // 16. Скидання клієнтських даних
    document.getElementById('btnClearClientData')?.addEventListener('click', function () {
        const fieldsToKeep = ['centerSelect', 'workerName', 'workerNameGenitive', 'orderSigner', 'letterPosition', 'letterBureau', 'docDate', 'regDate', 'incomeYear'];
        document.querySelectorAll('#legalForm input, #legalForm textarea, #legalForm select').forEach(el => {
            if (!fieldsToKeep.includes(el.id) && el.type !== 'file' && el.type !== 'radio' && el.type !== 'checkbox') {
                if (el.tagName === 'SELECT') el.selectedIndex = 0; else el.value = '';
            }
        });
        document.querySelectorAll('.inflection-helper').forEach(el => el.style.display = 'none');
        document.querySelectorAll('.error-border').forEach(el => el.classList.remove('error-border'));

        const ac = document.getElementById('attachmentsContainer');
        if (ac) {
            ac.innerHTML = '';
            for (let i = 0; i < 5; i++) addAttachmentRow();
        }

        if (lawPointHidden) lawPointHidden.value = '';
        if (lawPointSearch) lawPointSearch.value = '';
        if (clearLawSearchBtn) clearLawSearchBtn.style.display = 'none';

        if (clientIsChildCheckbox) clientIsChildCheckbox.checked = false;
        if (clientNoRnokppRefusalCheckbox) clientNoRnokppRefusalCheckbox.checked = false;
        if (clientRnokppNotSpecifiedCheckbox) clientRnokppNotSpecifiedCheckbox.checked = false;
        NOT_SPECIFIED_FIELD_MAP.forEach(item => {
            const chk = document.getElementById(item.checkId);
            if (chk) chk.checked = false;
        });
        syncNotSpecifiedFields();
        syncRnokppDisabledState();
        if (clientRnokppInput) clientRnokppInput.value = '';
        if (clientRnokppWarning) clientRnokppWarning.style.display = 'none';
        if (clientRnokppAutoHint) clientRnokppAutoHint.style.display = 'none';
        if (clientBirthDateInput) {
            clientBirthDateInput.value = '';
            clientBirthDateInput.dataset.autoFromRnokpp = '';
        }
        _pendingPoaRepOffer = null;
        if (bvpdPoaRepOfferBanner) bvpdPoaRepOfferBanner.style.display = 'none';
        if (bvpdRepresentativeTypeSelect) {
            bvpdRepresentativeTypeSelect.value = '';
            bvpdRepresentativeTypeSelect.classList.remove('error-border');
        }
        if (bvpdRepresentativeBasisInput) bvpdRepresentativeBasisInput.value = '';
        if (bvpdClientPhoneSameAsRep) bvpdClientPhoneSameAsRep.checked = false;
        if (bvpdClientAddressSameAsRep) bvpdClientAddressSameAsRep.checked = false;
        if (bvpdClientPhoneInput) { bvpdClientPhoneInput.value = ''; bvpdClientPhoneInput.disabled = false; }
        if (bvpdClientEmailInput) bvpdClientEmailInput.value = '';
        if (bvpdClientAddressInput) { bvpdClientAddressInput.value = ''; bvpdClientAddressInput.disabled = false; }
        if (bvpdClientPassportInput) bvpdClientPassportInput.value = '';
        syncRepresentativePanelVisibility();
        if (caseLawCategorySelect) caseLawCategorySelect.selectedIndex = 0;
        populateCaseSubcategories('', '');

        const civilRadio = document.querySelector('input[name="caseType"][value="civil"]');
        if (civilRadio) civilRadio.checked = true;
        syncCaseTypeCards();

        const civilBlock = document.getElementById('civilFieldsBlock');
        const criminalBlock = document.getElementById('criminalFieldsBlock');
        const adminBlock = document.getElementById('adminFieldsBlock');
        if (civilBlock) civilBlock.style.display = 'block';
        if (criminalBlock) criminalBlock.style.display = 'none';
        if (adminBlock) adminBlock.style.display = 'none';

        if (typeof window.setIncomeTab === 'function') window.setIncomeTab('simple');
        [1, 2, 3].forEach(m => {
            const container = document.getElementById(`incomeRowsContainer${m}`);
            if (container) container.innerHTML = '';
            const acc = document.getElementById(`monthAccounted${m}`);
            if (acc) acc.textContent = '0,00';
            const card = document.getElementById(`monthCard${m}`);
            if (card) {
                const collapsed = m > 1;
                card.classList.toggle('is-collapsed', collapsed);
                card.querySelector('.month-card-header')?.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            }
        });
        const fopSel = document.getElementById('fopStatusSelect');
        if (fopSel) fopSel.selectedIndex = 0;
        const penCheck = document.getElementById('pensionFirstTimeCheck');
        if (penCheck) penCheck.checked = false;
        const penBlock = document.getElementById('pensionFirstTimeBlock');
        if (penBlock) penBlock.style.display = 'none';
        const penAmt = document.getElementById('pensionFirstTimeAmount');
        if (penAmt) penAmt.value = '';
        const warnDetails = document.getElementById('incomeWarningDetails');
        if (warnDetails) warnDetails.innerHTML = '';
        const okBanner = document.getElementById('incomeOkBanner');
        if (okBanner) okBanner.style.display = 'none';

        syncSignerName();
        handleCategoryChange();
        updateNavStatus();
        openModeSelector({ preserveData: false });
        showToast("Дані клієнта очищено! Оберіть тип нового звернення.", true);
    });

    // 17. Валідація форми
    function validateForm() {
        let isValid = true;
        let customValidationMsg = '';

        const commonFields = window.COMMON_MANDATORY_FIELDS || [
            'applicantName', 'applicantPhone', 'applicantAddress', 'applicantPassport',
            'helpReceiverName', 'workerName', 'rkzkNum'
        ];

        commonFields.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            if (isFieldMarkedNotSpecified(id)) {
                el.classList.remove('error-border');
                return;
            }
            if (!el.value.trim()) { el.classList.add('error-border'); isValid = false; }
            else { el.classList.remove('error-border'); }
        });

        // Валідація блоку «Додаткова інформація про клієнта» (не йде в DOCX)
        const rnokppExempt = Boolean(
            clientIsChildCheckbox?.checked ||
            clientNoRnokppRefusalCheckbox?.checked ||
            isFieldMarkedNotSpecified('clientRnokpp')
        );
        if (clientRnokppInput) {
            if (rnokppExempt) {
                clientRnokppInput.classList.remove('error-border');
            } else {
                const rnDigits = String(clientRnokppInput.value || '').replace(/\D/g, '');
                if (!/^\d{10}$/.test(rnDigits)) {
                    clientRnokppInput.classList.add('error-border');
                    isValid = false;
                    if (!customValidationMsg) {
                        customValidationMsg = isRemoteIntakeChannel()
                            ? 'Введіть коректний 10-значний РНОКПП або позначте «Дитина» / «Відмова від РНОКПП» / «Не зазначено клієнтом».'
                            : 'Введіть коректний 10-значний РНОКПП або позначте «Дитина» / «Відмова від РНОКПП».';
                    }
                } else {
                    clientRnokppInput.classList.remove('error-border');
                }
            }
        }
        if (clientBirthDateInput) {
            if (isFieldMarkedNotSpecified('clientBirthDate')) {
                clientBirthDateInput.classList.remove('error-border');
            } else {
                const birthVal = String(clientBirthDateInput.value || '').trim();
                const birthValid = typeof window.isValidUaBirthDate === 'function'
                    ? window.isValidUaBirthDate(birthVal)
                    : /^\d{2}\.\d{2}\.\d{4}$/.test(birthVal);
                if (!birthValid) {
                    clientBirthDateInput.classList.add('error-border');
                    isValid = false;
                    if (!customValidationMsg) {
                        customValidationMsg = 'Введіть коректну дату народження клієнта у форматі дд.мм.рррр.';
                    }
                } else {
                    clientBirthDateInput.classList.remove('error-border');
                }
            }
        }

        if (isRepresentativeMode() && bvpdRepresentativeTypeSelect) {
            if (!String(bvpdRepresentativeTypeSelect.value || '').trim()) {
                bvpdRepresentativeTypeSelect.classList.add('error-border');
                isValid = false;
                if (!customValidationMsg) {
                    customValidationMsg = 'Оберіть тип представника: «Законний представник» або «За довіреністю».';
                }
            } else {
                bvpdRepresentativeTypeSelect.classList.remove('error-border');
            }
        } else if (bvpdRepresentativeTypeSelect) {
            bvpdRepresentativeTypeSelect.classList.remove('error-border');
        }

        // Валідація блоку «Додаткова інформація про справу» (не йде в DOCX)
        if (caseLawCategorySelect) {
            if (!String(caseLawCategorySelect.value || '').trim()) {
                caseLawCategorySelect.classList.add('error-border');
                isValid = false;
            } else {
                caseLawCategorySelect.classList.remove('error-border');
            }
        }
        if (caseLawSubcategorySelect) {
            const subVal = String(caseLawSubcategorySelect.value || '').trim();
            if (!subVal) {
                caseLawSubcategorySelect.classList.add('error-border');
                isValid = false;
            } else {
                caseLawSubcategorySelect.classList.remove('error-border');
            }
            const isOtherSub = typeof window.isOtherLawSubcategory === 'function'
                ? window.isOtherLawSubcategory(subVal)
                : subVal.toLowerCase().startsWith('інша підкатегорія');
            if (caseLawSubcategoryCustomInput) {
                if (isOtherSub && !String(caseLawSubcategoryCustomInput.value || '').trim()) {
                    caseLawSubcategoryCustomInput.classList.add('error-border');
                    isValid = false;
                } else {
                    caseLawSubcategoryCustomInput.classList.remove('error-border');
                }
            }
        }

        if (!lawPointHidden?.value) {
            lawPointSearch?.classList.add('error-border');
            isValid = false;
        } else {
            lawPointSearch?.classList.remove('error-border');
        }

        const caseType = document.querySelector('input[name="caseType"]:checked')?.value;
        if (caseType === 'civil') {
            ['questionDetails', 'caseDetails'].forEach(id => {
                const el = document.getElementById(id);
                if (el && !el.value.trim()) { el.classList.add('error-border'); isValid = false; }
                else if (el) { el.classList.remove('error-border'); }
            });
        } else if (caseType === 'criminal') {
            ['erdrNum', 'erdrDate', 'criminalArticle'].forEach(id => {
                const el = document.getElementById(id);
                if (el && !el.value.trim()) { el.classList.add('error-border'); isValid = false; }
                else if (el) { el.classList.remove('error-border'); }
            });
        } else if (caseType === 'admin') {
            ['adminArticle', 'adminPostanovaSeries', 'adminPostanovaNumber', 'adminCourtCaseNum'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.classList.remove('error-border');
            });
        }

        if (lawPointHidden?.value === '1_low' || lawPointHidden?.value === '1_disability') {
            let fieldsToCheck = [];
            const currentCalcMode = (window.incomeCalcMode === 'advanced' || incomeCalcMode === 'advanced' || activeIncomeTab === 'extended') ? 'advanced' : 'simple';

            if (lawPointHidden.value === '1_low') {
                if (currentCalcMode === 'simple') {
                    ['incomeMonth1', 'incomeMonth2', 'incomeMonth3'].forEach(id => {
                        const el = document.getElementById(id);
                        if (el && !el.value.trim()) { el.classList.add('error-border'); isValid = false; }
                        else if (el) { el.classList.remove('error-border'); }
                    });
                    fieldsToCheck = ['incomeTotalAmount', 'incomeAverageAmount', 'incomeSource'];
                } else {
                    ['incomeMonth1', 'incomeMonth2', 'incomeMonth3'].forEach(id => {
                        const el = document.getElementById(id);
                        if (el) el.classList.remove('error-border');
                    });
                    fieldsToCheck = ['incomeTotalAmount'];
                    const avgEl = document.getElementById('incomeAverageAmount');
                    if (avgEl) avgEl.classList.remove('error-border');
                    const srcEl = document.getElementById('incomeSource');
                    if (srcEl) srcEl.classList.remove('error-border');
                }
            } else {
                ['incomeMonth1', 'incomeMonth2', 'incomeMonth3', 'incomeAverageAmount'].forEach(id => {
                    const el = document.getElementById(id);
                    if (el) el.classList.remove('error-border');
                });
                fieldsToCheck = ['incomeTotalAmount', 'incomeSource'];
            }

            fieldsToCheck.forEach(id => {
                const el = document.getElementById(id);
                if (el && !el.value.trim()) { el.classList.add('error-border'); isValid = false; }
                else if (el) { el.classList.remove('error-border'); }
            });
        }

        updateNavStatus();

        if (!isValid) {
            showToast(customValidationMsg || "Заповніть обов'язкові поля!");
            const firstError = document.querySelector('.error-border');
            if (firstError) {
                firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });
                firstError.focus({ preventScroll: true });
            }
        }
        return isValid;
    }
    window.validateForm = validateForm;

    // 18. Мобільна шторка (Bottom Sheet) та меню утиліт
    const actionsDrawer = document.getElementById('actionsDrawer');
    const sheetBackdrop = document.getElementById('sheetBackdrop');
    const mobileUtilityMenu = document.getElementById('mobileUtilityMenu');
    const btnMobileMoreMenu = document.getElementById('btnMobileMoreMenu');

    function openActionsSheet() {
        actionsDrawer?.classList.add('open');
        sheetBackdrop?.classList.add('open');
    }

    function closeActionsSheet() {
        actionsDrawer?.classList.remove('open');
        sheetBackdrop?.classList.remove('open');
    }

    document.getElementById('btnOpenActionsSheet')?.addEventListener('click', openActionsSheet);
    document.getElementById('closeActionsSheetBtn')?.addEventListener('click', closeActionsSheet);
    sheetBackdrop?.addEventListener('click', closeActionsSheet);
    document.getElementById('btnMobileQuickPreview')?.addEventListener('click', () => {
        const cfg = BVPD_WORKFLOW_MODES[currentBvpdMode];
        const previewId = cfg
            ? (isRemoteIntakeChannel() ? cfg.quickPreviewRemote : cfg.quickPreviewBureau)
            : 'btnPreviewDoc';
        document.getElementById(previewId)?.click();
    });

    btnMobileMoreMenu?.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = mobileUtilityMenu?.classList.toggle('open');
        btnMobileMoreMenu.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    document.getElementById('btnMobileImportProfile')?.addEventListener('click', () => {
        mobileUtilityMenu?.classList.remove('open');
        document.getElementById('btnImportProfile')?.click();
    });
    document.getElementById('btnMobileExportProfile')?.addEventListener('click', () => {
        mobileUtilityMenu?.classList.remove('open');
        document.getElementById('btnExportProfile')?.click();
    });
    document.getElementById('btnMobileClearClientData')?.addEventListener('click', () => {
        mobileUtilityMenu?.classList.remove('open');
        document.getElementById('btnClearClientData')?.click();
    });

    document.addEventListener('click', (e) => {
        if (mobileUtilityMenu?.classList.contains('open') && !e.target.closest('.header-actions-mobile')) {
            mobileUtilityMenu.classList.remove('open');
            btnMobileMoreMenu?.setAttribute('aria-expanded', 'false');
        }
    });

    // 19. Обробка дій (кнопки генерації та перегляду)
    async function handleAction(actionFn, opts) {
        closeActionsSheet();
        if (!validateForm()) return;
        document.body.style.cursor = 'wait';
        try {
            await ensureAllNamesDeclined();
            isFormDirty = false;
            await actionFn();
            if (opts && (opts.autoSyncClient || opts.autoSyncCase)) {
                const casePayload = opts.autoSyncCase
                    ? collectCasePayloadForPlaner(opts.autoSyncCase.assigned_type, opts.autoSyncCase.status)
                    : null;
                sendClientToPlanerClients({ silent: true, casePayload });
            }
        } finally {
            document.body.style.cursor = 'default';
        }
    }
    window.handleAction = handleAction;

    // Слухачі кнопок попереднього перегляду
    document.getElementById('btnPreviewDoc')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.openPreview('zayava')));
    document.getElementById('btnPreviewTalon')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.openPreview('talon')));
    document.getElementById('btnPreviewOrderLawyer')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.openPreview('order', true)));
    document.getElementById('btnPreviewOrderEmployee')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.openPreview('order', false)));
    document.getElementById('btnPreviewLetterLawyer')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.openPreview('letter', true)));
    document.getElementById('btnPreviewLetterEmployee')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.openPreview('letter', false)));
    document.getElementById('btnPreviewDocReturn')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.openPreview('zayava')));
    document.getElementById('btnPreviewTalonViolation')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.openPreview('talon_violation')));
    document.getElementById('btnPreviewDocRefusal')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.openPreview('zayava_refusal')));
    document.getElementById('btnPreviewTalonRefusal')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.openPreview('talon_refusal')));

    // Слухачі кнопок генерації DOCX
    document.getElementById('btnGenerateDoc')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.generateDoc(), { autoSyncClient: true, autoSyncCase: getActiveModeAutoSyncCase({ assigned_type: 'Працівник', status: 'Активна' }) }));
    document.getElementById('btnGenerateTalon')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.generateTalon(), { autoSyncClient: true, autoSyncCase: getActiveModeAutoSyncCase({ assigned_type: 'Працівник', status: 'Активна' }) }));
    document.getElementById('btnGenerateOrderLawyer')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.generateOrder(true), { autoSyncClient: true, autoSyncCase: { assigned_type: 'Адвокат', status: 'Активна' } }));
    document.getElementById('btnGenerateOrderEmployee')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.generateOrder(false), { autoSyncClient: true, autoSyncCase: { assigned_type: 'Працівник', status: 'Активна' } }));
    document.getElementById('btnGenerateLetterLawyer')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.generateServiceLetter(true), { autoSyncClient: true, autoSyncCase: { assigned_type: 'Адвокат', status: 'Активна' } }));
    document.getElementById('btnGenerateLetterEmployee')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.generateServiceLetter(false), { autoSyncClient: true, autoSyncCase: { assigned_type: 'Працівник', status: 'Активна' } }));
    document.getElementById('btnGenerateDocReturn')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.generateDoc(), { autoSyncClient: true, autoSyncCase: { assigned_type: 'Повернення', status: 'Повернуто' } }));
    document.getElementById('btnGenerateTalonViolation')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.generateTalon({ withViolation: true }), { autoSyncClient: true, autoSyncCase: { assigned_type: 'Повернення', status: 'Повернуто' } }));
    document.getElementById('btnGenerateDocRefusal')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.generateDoc(), { autoSyncClient: true, autoSyncCase: { assigned_type: 'Відмова', status: 'Відмова' } }));
    document.getElementById('btnGenerateTalonRefusal')?.addEventListener('click', () => handleAction(() => window.DocxGenerator.generateTalon(), { autoSyncClient: true, autoSyncCase: { assigned_type: 'Відмова', status: 'Відмова' } }));

    // Зум і завантаження з модального вікна попереднього перегляду
    let previewZoom = 100;
    function applyPreviewZoom() {
        const bodyEl = document.getElementById('previewDocContent');
        const labelEl = document.getElementById('zoomLevelDisplay');
        if (bodyEl) bodyEl.style.zoom = (previewZoom / 100).toString();
        if (labelEl) labelEl.textContent = `${previewZoom}%`;
    }
    window.resetPreviewZoom = function () {
        previewZoom = 100;
        applyPreviewZoom();
    };

    document.getElementById('btnZoomIn')?.addEventListener('click', () => {
        if (previewZoom < 150) { previewZoom += 10; applyPreviewZoom(); }
    });
    document.getElementById('btnZoomOut')?.addEventListener('click', () => {
        if (previewZoom > 60) { previewZoom -= 10; applyPreviewZoom(); }
    });

    document.getElementById('btnDownloadFromPreview')?.addEventListener('click', () => {
        const st = window._lastPreviewState || { type: 'zayava', isLawyer: false };
        if (st.type === 'zayava') handleAction(() => window.DocxGenerator.generateDoc(), { autoSyncClient: true, autoSyncCase: getActiveModeAutoSyncCase({ assigned_type: 'Працівник', status: 'Активна' }) });
        else if (st.type === 'talon') handleAction(() => window.DocxGenerator.generateTalon(), { autoSyncClient: true, autoSyncCase: getActiveModeAutoSyncCase({ assigned_type: 'Працівник', status: 'Активна' }) });
        else if (st.type === 'talon_violation') handleAction(() => window.DocxGenerator.generateTalon({ withViolation: true }), { autoSyncClient: true, autoSyncCase: { assigned_type: 'Повернення', status: 'Повернуто' } });
        else if (st.type === 'zayava_refusal') handleAction(() => window.DocxGenerator.generateDoc(), { autoSyncClient: true, autoSyncCase: { assigned_type: 'Відмова', status: 'Відмова' } });
        else if (st.type === 'talon_refusal') handleAction(() => window.DocxGenerator.generateTalon(), { autoSyncClient: true, autoSyncCase: { assigned_type: 'Відмова', status: 'Відмова' } });
        else if (st.type === 'order') handleAction(() => window.DocxGenerator.generateOrder(!!st.isLawyer), { autoSyncClient: true, autoSyncCase: { assigned_type: st.isLawyer ? 'Адвокат' : 'Працівник', status: 'Активна' } });
        else if (st.type === 'letter') handleAction(() => window.DocxGenerator.generateServiceLetter(!!st.isLawyer), { autoSyncClient: true, autoSyncCase: { assigned_type: st.isLawyer ? 'Адвокат' : 'Працівник', status: 'Активна' } });
    });

    // Закриття модальних вікон
    closePreviewBtn?.addEventListener('click', () => {
        if (previewModal) previewModal.style.display = 'none';
    });

    window.addEventListener('click', (e) => {
        if (e.target === previewModal) previewModal.style.display = 'none';
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (previewModal && previewModal.style.display === 'flex') previewModal.style.display = 'none';
            if (actionsDrawer?.classList.contains('open')) closeActionsSheet();
            if (mobileUtilityMenu?.classList.contains('open')) {
                mobileUtilityMenu.classList.remove('open');
                btnMobileMoreMenu?.setAttribute('aria-expanded', 'false');
            }
            const aiModal = document.getElementById('aiKeyModal');
            if (aiModal && aiModal.style.display === 'flex') {
                document.getElementById('closeAiModalBtn')?.click();
            }
        }
    });

    // 20. Навігаційна панель секцій (підсвічування активної та статусів)
    function setActiveNavSection(sectionId) {
        document.querySelectorAll('.nav-link, .mobile-nav-chip').forEach(link => {
            link.classList.toggle('active', link.dataset.section === sectionId);
        });
    }

    function updateNavStatus() {
        const incomeActive = lawPointHidden?.value === '1_low' || lawPointHidden?.value === '1_disability';
        const sec1Ok = ['applicantName', 'applicantPhone', 'applicantAddress', 'applicantPassport']
            .every(id => isFieldMarkedNotSpecified(id) || !!document.getElementById(id)?.value?.trim());
        const rnokppExempt = Boolean(
            clientIsChildCheckbox?.checked ||
            clientNoRnokppRefusalCheckbox?.checked ||
            isFieldMarkedNotSpecified('clientRnokpp')
        );
        const rnokppOk = rnokppExempt || /^\d{10}$/.test(String(clientRnokppInput?.value || '').replace(/\D/g, ''));
        const birthRaw = String(clientBirthDateInput?.value || '').trim();
        const birthOk = isFieldMarkedNotSpecified('clientBirthDate') || (
            typeof window.isValidUaBirthDate === 'function'
                ? window.isValidUaBirthDate(birthRaw)
                : /^\d{2}\.\d{2}\.\d{4}$/.test(birthRaw)
        );
        const repModeOk = !isRepresentativeMode() || Boolean(String(bvpdRepresentativeTypeSelect?.value || '').trim());
        const sec1bOk = rnokppOk && birthOk && repModeOk;
        const sec2Ok = !!document.getElementById('helpReceiverName')?.value?.trim() && !!lawPointHidden?.value;
        const lawCatVal = String(caseLawCategorySelect?.value || '').trim();
        const lawSubVal = String(caseLawSubcategorySelect?.value || '').trim();
        const isOtherSub = typeof window.isOtherLawSubcategory === 'function' && window.isOtherLawSubcategory(lawSubVal);
        const lawCustomVal = String(caseLawSubcategoryCustomInput?.value || '').trim();
        const sec2bOk = Boolean(lawCatVal) && Boolean(lawSubVal) && (!isOtherSub || Boolean(lawCustomVal));
        const sec6Ok = ['workerName', 'rkzkNum'].every(id => !!document.getElementById(id)?.value?.trim());

        const doneMap = {
            'sec-1': sec1Ok,
            'sec-1b': sec1bOk,
            'sec-2': sec2Ok,
            'sec-2b': sec2bOk,
            'sec-4': true,
            'sec-5': !!document.getElementById('docDate')?.value,
            'sec-6': sec6Ok,
            'sec-7': !!document.getElementById('orderSigner')?.value,
            'sec-8': !!document.getElementById('letterPosition')?.value
        };

        document.querySelectorAll('.nav-link, .mobile-nav-chip').forEach(item => {
            const secId = item.dataset.section;
            const secEl = document.getElementById(secId);
            const hasErr = !!secEl?.querySelector('.error-border');
            item.classList.toggle('has-error', hasErr);
            item.classList.toggle('is-done', !!doneMap[secId] && !hasErr);

            if (secId === 'incomeSection') {
                item.classList.toggle('is-inactive-conditional', !incomeActive);
                item.classList.toggle('is-income-active', incomeActive);
            }
        });
    }

    document.querySelectorAll('.nav-link, .mobile-nav-chip').forEach(link => {
        link.addEventListener('click', (e) => {
            const secId = link.dataset.section;
            if (secId === 'incomeSection') {
                const incSec = document.getElementById('incomeSection');
                if (incSec && getComputedStyle(incSec).display === 'none') {
                    e.preventDefault();
                    showToast("Розділ «3. Доходи» з'являється для категорій п. 1 Закону.", true);
                    return;
                }
            }
            setActiveNavSection(secId);
        });
    });

    let scrollTicking = false;
    window.addEventListener('scroll', () => {
        if (scrollTicking) return;
        scrollTicking = true;
        window.requestAnimationFrame(() => {
            const sectionIds = ['sec-1', 'sec-1b', 'sec-2', 'sec-2b', 'incomeSection', 'sec-4', 'sec-5', 'sec-6', 'sec-7', 'sec-8'];
            let currentId = 'sec-1';
            for (const id of sectionIds) {
                const el = document.getElementById(id);
                if (!el || getComputedStyle(el).display === 'none') continue;
                const rect = el.getBoundingClientRect();
                if (rect.top <= 160) {
                    currentId = id;
                }
            }
            setActiveNavSection(currentId);
            scrollTicking = false;
        });
    }, { passive: true });

    updateNavStatus();

    // 21. Ініціалізація модуля ШІ
    if (window.AIHelper && typeof window.AIHelper.initAI === 'function') {
        window.AIHelper.initAI();
    }

    // 22. Інтеграція з Робочим планером Одеського відділу БПД (автозаповнення профілю, клієнта та теми)
    function triggerInflectionWhenReady(inputEl) {
        if (!inputEl || !inputEl.value.trim()) return;
        let attempts = 0;
        function tryInflect() {
            if (window.shevchenko) {
                inputEl.dispatchEvent(new Event('blur'));
            } else if (attempts < 12) {
                attempts += 1;
                setTimeout(tryInflect, 250);
            }
        }
        tryInflect();
    }

    function mapPlanerBureauToBvpdOption(bureauId) {
        const map = {
            B1: 'Одеського бюро правничої допомоги №1',
            B3: 'Одеського бюро правничої допомоги №3',
            B4: 'Одеського бюро правничої допомоги №4',
            DOB: 'Доброславського бюро правничої допомоги',
            BIL: 'Біляївського бюро правничої допомоги',
            B6: 'Овідіопольського бюро правничої допомоги'
        };
        return map[String(bureauId || '')] || '';
    }

    function applyPlanerContext(ctx) {
        if (!ctx || !ctx.staff || !ctx.staff.full_name) return;
        const workerEl = document.getElementById('workerName');
        const posEl = document.getElementById('letterPosition');
        const burEl = document.getElementById('letterBureau');
        const syncedId = localStorage.getItem('bpd_bvpd_synced_staff_id') || '';
        const shouldApplyWorker = syncedId !== ctx.staff.id || !(workerEl?.value || '').trim();

        if (shouldApplyWorker && workerEl) {
            workerEl.value = ctx.staff.full_name;
            localStorage.setItem('workerName', ctx.staff.full_name);
            const genEl = document.getElementById('workerNameGenitive');
            if (genEl && genEl.dataset.sourceNom !== ctx.staff.full_name) {
                genEl.value = '';
                delete genEl.dataset.sourceNom;
            }
            workerEl.dispatchEvent(new Event('input', { bubbles: true }));
            triggerInflectionWhenReady(workerEl);
        }

        if (shouldApplyWorker && posEl) {
            const rawPos = `${ctx.staff.short_position || ''} ${ctx.staff.position || ''}`.toLowerCase();
            let mappedPos = 'юрист';
            if (rawPos.includes('помічник')) mappedPos = 'помічник юриста';
            else if (rawPos.includes('начальник')) mappedPos = 'начальник';
            posEl.value = mappedPos;
            localStorage.setItem('letterPosition', mappedPos);
        }

        if (shouldApplyWorker && burEl && ctx.bureau && ctx.bureau.id) {
            const mappedBur = mapPlanerBureauToBvpdOption(ctx.bureau.id);
            if (mappedBur) {
                burEl.value = mappedBur;
                localStorage.setItem('letterBureau', mappedBur);
            }
        }

        try {
            localStorage.setItem('bpd_bvpd_synced_staff_id', ctx.staff.id);
        } catch (e) {}
        updateNavStatus();
    }

    function applyPlanerClientHandoff(handoff) {
        if (!handoff || !handoff.clientName) return;
        const appNameEl = document.getElementById('applicantName');
        const appPhoneEl = document.getElementById('applicantPhone');
        const appEmailEl = document.getElementById('applicantEmail');
        const appAddressEl = document.getElementById('applicantAddress');
        const appPassportEl = document.getElementById('applicantPassport');
        const receiverEl = document.getElementById('helpReceiverName');
        const caseDetailsEl = document.getElementById('caseDetails');
        const docDateEl = document.getElementById('docDate');
        const regDateEl = document.getElementById('regDate');

        _pendingPoaRepOffer = null;
        if (bvpdPoaRepOfferBanner) bvpdPoaRepOfferBanner.style.display = 'none';
        if (bvpdRepresentativeTypeSelect) { bvpdRepresentativeTypeSelect.value = ''; bvpdRepresentativeTypeSelect.classList.remove('error-border'); }
        if (bvpdRepresentativeBasisInput) bvpdRepresentativeBasisInput.value = '';
        if (bvpdClientPhoneSameAsRep) bvpdClientPhoneSameAsRep.checked = false;
        if (bvpdClientAddressSameAsRep) bvpdClientAddressSameAsRep.checked = false;
        if (bvpdClientPhoneInput) { bvpdClientPhoneInput.value = ''; bvpdClientPhoneInput.disabled = false; }
        if (bvpdClientEmailInput) bvpdClientEmailInput.value = '';
        if (bvpdClientAddressInput) { bvpdClientAddressInput.value = ''; bvpdClientAddressInput.disabled = false; }
        if (bvpdClientPassportInput) bvpdClientPassportInput.value = '';

        const latestRep = (handoff.latestRepresentative && handoff.latestRepresentative.client && handoff.latestRepresentative.client.full_name)
            ? handoff.latestRepresentative
            : null;
        const isAutoLegalRep = Boolean(latestRep && latestRep.type === 'Законний представник');

        if (isAutoLegalRep) {
            const repCl = latestRep.client;
            if (appNameEl) {
                appNameEl.value = repCl.full_name || '';
                const genEl = document.getElementById('applicantNameGenitive');
                if (genEl) { genEl.value = ''; delete genEl.dataset.sourceNom; }
                appNameEl.dispatchEvent(new Event('input', { bubbles: true }));
                triggerInflectionWhenReady(appNameEl);
            }
            if (appPhoneEl) {
                appPhoneEl.value = formatBvpdUaPhone(repCl.phone || '');
                appPhoneEl.dispatchEvent(new Event('input', { bubbles: true }));
            }
            if (appEmailEl) appEmailEl.value = repCl.email || '';
            if (appAddressEl) appAddressEl.value = repCl.address || '';
            if (appPassportEl) appPassportEl.value = repCl.passport_info || '';

            if (receiverEl) {
                receiverEl.value = handoff.clientName;
                const recDatEl = document.getElementById('helpReceiverNameDative');
                const recGenEl = document.getElementById('helpReceiverNameGenitive');
                if (recDatEl) { recDatEl.value = ''; delete recDatEl.dataset.sourceNom; }
                if (recGenEl) { recGenEl.value = ''; delete recGenEl.dataset.sourceNom; }
                receiverEl.dispatchEvent(new Event('input', { bubbles: true }));
                triggerInflectionWhenReady(receiverEl);
            }
            if (bvpdRepresentativeTypeSelect) bvpdRepresentativeTypeSelect.value = 'Законний представник';
            if (bvpdRepresentativeBasisInput) bvpdRepresentativeBasisInput.value = latestRep.basis || '';
            if (bvpdClientPhoneInput) bvpdClientPhoneInput.value = formatBvpdUaPhone(handoff.clientPhone || '');
            if (bvpdClientEmailInput) bvpdClientEmailInput.value = handoff.clientEmail || '';
            if (bvpdClientAddressInput) bvpdClientAddressInput.value = handoff.clientAddress || '';
            if (bvpdClientPassportInput) bvpdClientPassportInput.value = handoff.clientPassport || '';
            syncRepresentativePanelVisibility();
        } else {
            if (appNameEl) {
                appNameEl.value = handoff.clientName;
                const genEl = document.getElementById('applicantNameGenitive');
                if (genEl) {
                    genEl.value = '';
                    delete genEl.dataset.sourceNom;
                }
                appNameEl.dispatchEvent(new Event('input', { bubbles: true }));
                triggerInflectionWhenReady(appNameEl);
            }

            if (receiverEl) {
                receiverEl.value = handoff.clientName;
                const recDatEl = document.getElementById('helpReceiverNameDative');
                const recGenEl = document.getElementById('helpReceiverNameGenitive');
                if (recDatEl) { recDatEl.value = ''; delete recDatEl.dataset.sourceNom; }
                if (recGenEl) { recGenEl.value = ''; delete recGenEl.dataset.sourceNom; }
                receiverEl.dispatchEvent(new Event('input', { bubbles: true }));
                triggerInflectionWhenReady(receiverEl);
            }

            if (appPhoneEl && handoff.clientPhone) {
                appPhoneEl.value = handoff.clientPhone;
                appPhoneEl.dispatchEvent(new Event('input', { bubbles: true }));
            }

            if (appEmailEl && handoff.clientEmail) {
                appEmailEl.value = handoff.clientEmail;
                appEmailEl.dispatchEvent(new Event('input', { bubbles: true }));
            }

            if (appAddressEl && handoff.clientAddress) {
                appAddressEl.value = handoff.clientAddress;
                appAddressEl.dispatchEvent(new Event('input', { bubbles: true }));
            }

            if (appPassportEl && handoff.clientPassport) {
                appPassportEl.value = handoff.clientPassport;
                appPassportEl.dispatchEvent(new Event('input', { bubbles: true }));
            }

            if (latestRep && latestRep.type === 'За довіреністю' && bvpdPoaRepOfferBanner && bvpdPoaRepOfferText) {
                _pendingPoaRepOffer = latestRep;
                bvpdPoaRepOfferText.innerHTML =
                    'Попереднє звернення цього клієнта подавав представник за довіреністю: <strong>' +
                    escHtmlBvpd(latestRep.client.full_name || '') + '</strong>' +
                    (latestRep.basis ? (' (' + escHtmlBvpd(latestRep.basis) + ')') : '') +
                    '. Підставити його у блок 1 чи клієнт звернувся особисто?';
                bvpdPoaRepOfferBanner.style.display = 'flex';
            }
            syncRepresentativePanelVisibility();
        }

        const cleanHandoffRnokpp = String(handoff.clientRnokpp || '').replace(/\D/g, '').slice(0, 10);
        if (cleanHandoffRnokpp) {
            if (clientIsChildCheckbox) clientIsChildCheckbox.checked = false;
            if (clientNoRnokppRefusalCheckbox) clientNoRnokppRefusalCheckbox.checked = false;
            syncRnokppDisabledState();
            if (clientRnokppInput) {
                clientRnokppInput.value = cleanHandoffRnokpp;
                evaluateRnokppInput(false);
            }
        } else if (handoff.clientRnokppStatus === 'child' || handoff.clientRnokppStatus === 'refused') {
            if (clientIsChildCheckbox) clientIsChildCheckbox.checked = handoff.clientRnokppStatus === 'child';
            if (clientNoRnokppRefusalCheckbox) clientNoRnokppRefusalCheckbox.checked = handoff.clientRnokppStatus === 'refused';
            syncRnokppDisabledState();
        }

        if (clientBirthDateInput && handoff.clientBirthDate) {
            clientBirthDateInput.value = typeof window.formatUaDateInputMask === 'function'
                ? window.formatUaDateInputMask(handoff.clientBirthDate)
                : String(handoff.clientBirthDate);
            clientBirthDateInput.dataset.autoFromRnokpp = '';
        }

        if (handoff.lawCategory && caseLawCategorySelect) {
            const normCat = typeof window.normalizeLawCategoryName === 'function'
                ? window.normalizeLawCategoryName(handoff.lawCategory)
                : String(handoff.lawCategory).trim();
            if (Array.from(caseLawCategorySelect.options).some(opt => opt.value === normCat)) {
                caseLawCategorySelect.value = normCat;
                populateCaseSubcategories(normCat, handoff.lawSubcategory || '');
            }
        }

        if (caseDetailsEl && handoff.issueSummary && !caseDetailsEl.value.trim()) {
            caseDetailsEl.value = handoff.issueSummary;
            caseDetailsEl.dispatchEvent(new Event('input', { bubbles: true }));
        }

        if (handoff.serviceType) {
            const qSel = document.getElementById('questionDetails');
            if (qSel && Array.from(qSel.options).some(opt => opt.value === handoff.serviceType)) {
                qSel.value = handoff.serviceType;
                qSel.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }

        if (handoff.kiasNumber) {
            const rkzkEl = document.getElementById('rkzkNum');
            if (rkzkEl && !rkzkEl.value.trim()) {
                rkzkEl.value = handoff.kiasNumber;
                rkzkEl.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }

        if (handoff.clientCategory) {
            const catEl = document.getElementById('lawPointSearch');
            if (catEl) {
                catEl.value = handoff.clientCategory;
                catEl.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }

        if (handoff.visitDate) {
            if (docDateEl) docDateEl.value = handoff.visitDate;
            if (regDateEl) regDateEl.value = handoff.visitDate;
        }

        if (handoff.bureauId) {
            const burEl = document.getElementById('letterBureau');
            const mappedBur = mapPlanerBureauToBvpdOption(handoff.bureauId);
            if (burEl && mappedBur) {
                burEl.value = mappedBur;
                localStorage.setItem('letterBureau', mappedBur);
            }
        }

        isFormDirty = false;
        updateNavStatus();
        openModeSelector({ handoffName: handoff.clientName });
        const sourceLabel = handoff.source === 'clients_db' ? 'Бази клієнтів' : 'Планера';
        showToast('Дані клієнта «' + handoff.clientName + '» підставлено з ' + sourceLabel, true);
    }

    function collectCasePayloadForPlaner(assignedType, statusOverride) {
        const gV = (id) => (document.getElementById(id)?.value || '').trim();
        const caseType = document.querySelector('input[name="caseType"]:checked')?.value || 'civil';
        const kiasNumber = gV('rkzkNum');
        let serviceType = '';
        let caseTitle = '';

        if (caseType === 'civil') {
            serviceType = gV('questionDetails');
            caseTitle = gV('caseDetails');
        } else if (caseType === 'criminal') {
            serviceType = 'здійснення представництва інтересів потерпілого';
            const erdr = gV('erdrNum');
            const article = gV('criminalArticle');
            const courtNum = gV('courtCaseNum');
            const parts = [];
            if (courtNum) parts.push('справа № ' + courtNum);
            if (erdr) parts.push('ЄРДР № ' + erdr);
            if (article) parts.push(article);
            caseTitle = parts.join(', ');
        } else if (caseType === 'admin') {
            const adminService = gV('adminServiceType');
            if (adminService === 'representation_appeal') serviceType = 'здійснення представництва інтересів в суді';
            else if (adminService === 'representation_court') serviceType = 'здійснення представництва інтересів';
            else if (adminService === 'defense') serviceType = 'з питання захисту';
            const article = gV('adminArticle');
            const courtNum = gV('adminCourtCaseNum');
            const postSeries = gV('adminPostanovaSeries');
            const postNum = gV('adminPostanovaNumber');
            const parts = [];
            if (adminService === 'representation_appeal' && (postSeries || postNum)) {
                parts.push('постанова ' + [postSeries, postNum ? ('№' + postNum) : ''].filter(Boolean).join(' '));
            } else if (courtNum) {
                parts.push('справа № ' + courtNum);
            }
            if (article) parts.push(article);
            caseTitle = parts.join(', ');
        }

        if (!caseTitle) {
            caseTitle = serviceType || 'Справа БВПД';
        }

        const lawCategory = gV('caseLawCategory');
        const lawSubcategory = typeof window.formatLawSubcategoryForSave === 'function'
            ? window.formatLawSubcategoryForSave(gV('caseLawSubcategory'), gV('caseLawSubcategoryCustom'))
            : gV('caseLawSubcategory');

        let normAssigned = 'Працівник';
        if (assignedType === 'Адвокат') normAssigned = 'Адвокат';
        else if (assignedType === 'Повернення') normAssigned = 'Повернення';
        else if (assignedType === 'Відмова') normAssigned = 'Відмова';

        const defaultStatus = normAssigned === 'Повернення'
            ? 'Повернуто'
            : (normAssigned === 'Відмова' ? 'Відмова' : 'Активна');

        return {
            kias_number: kiasNumber,
            service_type: serviceType,
            law_category: lawCategory,
            law_subcategory: lawSubcategory,
            case_title: caseTitle,
            assigned_type: normAssigned,
            status: statusOverride || defaultStatus,
            intake_channel: getCurrentIntakeChannelLabel()
        };
    }

    function sendClientToPlanerClients(opts) {
        const silent = Boolean(opts && opts.silent);
        const casePayload = (opts && opts.casePayload) ? opts.casePayload : null;
        const applicantName = (document.getElementById('applicantName')?.value || '').trim();
        const receiverName = (document.getElementById('helpReceiverName')?.value || '').trim();
        const repMode = isRepresentativeMode();
        const fullName = repMode ? receiverName : (receiverName || applicantName);
        if (!fullName) {
            if (!silent) showToast('Введіть ПІБ заявника перед збереженням у Базу клієнтів', false);
            return;
        }
        const passportRaw = (document.getElementById('applicantPassport')?.value || '').trim();
        const appPhoneRaw = formatBvpdUaPhone((document.getElementById('applicantPhone')?.value || '').trim());
        const appEmailRaw = (document.getElementById('applicantEmail')?.value || '').trim();
        const appAddressRaw = (document.getElementById('applicantAddress')?.value || '').trim();
        const rnokppStatus = getClientRnokppStatus();
        const rnokppRaw = rnokppStatus ? '' : String(clientRnokppInput?.value || '').replace(/\D/g, '').slice(0, 10);
        const birthDateRaw = String(clientBirthDateInput?.value || '').trim();
        const bureauRaw = (document.getElementById('letterBureau')?.value || '').toLowerCase();
        let bureauId = '';
        if (bureauRaw.includes('№ 1') || bureauRaw.includes('№1')) bureauId = 'B1';
        else if (bureauRaw.includes('№ 3') || bureauRaw.includes('№3')) bureauId = 'B3';
        else if (bureauRaw.includes('№ 4') || bureauRaw.includes('№4')) bureauId = 'B4';
        else if (bureauRaw.includes('біляїв')) bureauId = 'BIL';
        else if (bureauRaw.includes('доброслав')) bureauId = 'DOB';
        else if (bureauRaw.includes('овідіопол')) bureauId = 'B6';

        const notes = (document.getElementById('caseDetails')?.value || '').trim();
        let payload = null;
        let representativePayload = null;

        if (repMode) {
            syncSameAsRepFields();
            const repType = String(bvpdRepresentativeTypeSelect?.value || '').trim() || (clientIsChildCheckbox?.checked ? 'Законний представник' : '');
            const repBasis = String(bvpdRepresentativeBasisInput?.value || '').trim();
            const clientOwnPhone = bvpdClientPhoneSameAsRep?.checked
                ? appPhoneRaw
                : formatBvpdUaPhone((bvpdClientPhoneInput?.value || '').trim());
            const clientOwnAddress = bvpdClientAddressSameAsRep?.checked
                ? appAddressRaw
                : (bvpdClientAddressInput?.value || '').trim();
            const clientOwnEmail = (bvpdClientEmailInput?.value || '').trim();
            const clientOwnPassport = (bvpdClientPassportInput?.value || '').trim();

            payload = {
                full_name: receiverName,
                phone: clientOwnPhone,
                email: clientOwnEmail,
                address: clientOwnAddress,
                passport_info: clientOwnPassport,
                rnokpp: rnokppRaw,
                rnokpp_status: rnokppStatus,
                birth_date: birthDateRaw,
                category: (document.getElementById('lawPointSearch')?.value || '').trim(),
                notes: notes,
                bureau_id: bureauId
            };
            representativePayload = {
                full_name: applicantName,
                phone: appPhoneRaw,
                email: appEmailRaw,
                address: appAddressRaw,
                passport_info: passportRaw,
                bureau_id: bureauId,
                type: repType,
                basis: repBasis
            };
        } else {
            payload = {
                full_name: fullName,
                phone: appPhoneRaw,
                email: appEmailRaw,
                address: appAddressRaw,
                passport_info: passportRaw,
                rnokpp: rnokppRaw,
                rnokpp_status: rnokppStatus,
                birth_date: birthDateRaw,
                category: (document.getElementById('lawPointSearch')?.value || '').trim(),
                notes: notes,
                bureau_id: bureauId
            };
        }

        if (window.parent && window.parent !== window) {
            try {
                const targetOrigin = window.location.protocol === 'file:' ? '*' : window.location.origin;
                window.parent.postMessage({ type: 'bpd:bvpd-save-client', payload, representativePayload, auto: silent, casePayload }, targetOrigin);
            } catch (e) {}
        } else if (!silent) {
            showToast('Збереження у Базу клієнтів доступне при роботі всередині Планера', false);
        }
    }

    const saveToClientsBtn = document.getElementById('btnSaveToPlanerClients');
    if (saveToClientsBtn) {
        saveToClientsBtn.addEventListener('click', () => sendClientToPlanerClients({ silent: false }));
    }

    try {
        const rawCtx = localStorage.getItem('bpd_active_context_v1');
        if (rawCtx) {
            const parsedCtx = JSON.parse(rawCtx);
            if (parsedCtx && typeof parsedCtx === 'object' && !Array.isArray(parsedCtx)) {
                applyPlanerContext(parsedCtx);
            }
        }
    } catch (e) {}

    try {
        const rawHandoff = sessionStorage.getItem('bpd_handoff_client_v1');
        if (rawHandoff) {
            const parsedHandoff = JSON.parse(rawHandoff);
            sessionStorage.removeItem('bpd_handoff_client_v1');
            if (parsedHandoff && typeof parsedHandoff === 'object' && !Array.isArray(parsedHandoff) && (!parsedHandoff.ts || (Date.now() - parsedHandoff.ts) < 300000)) {
                applyPlanerClientHandoff(parsedHandoff);
            }
        }
    } catch (e) {}

    window.addEventListener('message', function (event) {
        if (window.parent && window.parent !== window && event.source !== window.parent) return;
        if (window.location.protocol !== 'file:' && event.origin !== window.location.origin) return;
        if (!event.data || typeof event.data !== 'object') return;
        if (event.data.type === 'bpd:theme') {
            applyTheme(event.data.theme === 'dark' ? 'dark' : 'light');
        } else if (event.data.type === 'bpd:context' && event.data.payload) {
            applyPlanerContext(event.data.payload);
        } else if (event.data.type === 'bpd:prefill-client' && event.data.payload) {
            try { sessionStorage.removeItem('bpd_handoff_client_v1'); } catch (e) {}
            applyPlanerClientHandoff(event.data.payload);
        } else if (event.data.type === 'bpd:bvpd-action') {
            const act = event.data.action;
            if (act === 'save-to-clients') {
                sendClientToPlanerClients({ silent: false });
            } else if (act === 'import-profile') {
                document.getElementById('importProfileInput')?.click();
            } else if (act === 'export-profile') {
                document.getElementById('btnExportProfile')?.click();
            } else if (act === 'open-ai-settings') {
                window.AIHelper?.openAiKeyModal?.({ settingsMode: true }).catch(() => {});
            } else if (act === 'clear-client-data') {
                document.getElementById('btnClearClientData')?.click();
            }
        }
    });
});
