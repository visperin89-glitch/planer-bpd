/**
 * Модуль взаємодії з ШІ-помічником (Google Gemini, Anthropic Claude, OpenAI ChatGPT)
 * Запити йдуть через Cloudflare Worker-проксі (/api/ai/*) з підтримкою спільного ключа відділу
 * та особистих API-ключів користувача. ПІБ та реквізити клієнта анонімізуються перед відправкою.
 */

const GEMINI_MODEL = "gemini-4-hydrogen";
const AI_SETTINGS_STORAGE_KEY = "bvpdAiSettingsV2";
const AI_MODELS_CACHE_KEY = "bvpdAiModelsCacheV1";
const LEGACY_GEMINI_KEY_STORAGE = "geminiApiKeyLocal";
const CUSTOM_MODEL_VALUE = "__custom__";

const AI_PROVIDERS_CONFIG = {
    gemini: {
        id: "gemini",
        shortLabel: "Gemini",
        label: "Google Gemini",
        defaultModel: "gemini-4-hydrogen",
        keyLabel: "Особистий API-ключ Google Gemini",
        keyPlaceholder: "Вставте ваш Gemini API-ключ (AIza... або AQ...)",
        consoleUrl: "https://aistudio.google.com/app/apikey",
        consoleName: "aistudio.google.com",
        presets: [
            { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (рекомендовано)" },
            { id: "gemini-4-carbon", label: "Gemini 4 Carbon" },
            { id: "gemini-4-argon", label: "Gemini 4 Argon" },
            { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
            { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro Preview" },
            { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
            { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" }
        ]
    },
    claude: {
        id: "claude",
        shortLabel: "Claude",
        label: "Anthropic Claude",
        defaultModel: "claude-sonnet-5-5",
        keyLabel: "Особистий API-ключ Anthropic Claude",
        keyPlaceholder: "Вставте ваш Claude API-ключ (sk-ant-...)",
        consoleUrl: "https://console.anthropic.com/settings/keys",
        consoleName: "console.anthropic.com",
        presets: [
            { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (збалансована)" },
            { id: "claude-opus-5-5", label: "Claude Opus 5.5 (флагман)" },
            { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (швидка)" },
            { id: "claude-fable-5-2", label: "Claude Fable 5.2 (глибокий аналіз)" }
        ]
    },
    openai: {
        id: "openai",
        shortLabel: "ChatGPT",
        label: "OpenAI (ChatGPT)",
        defaultModel: "gpt-6.2-sol",
        keyLabel: "Особистий API-ключ OpenAI (ChatGPT)",
        keyPlaceholder: "Вставте ваш OpenAI API-ключ (sk-...)",
        consoleUrl: "https://platform.openai.com/api-keys",
        consoleName: "platform.openai.com",
        presets: [
            { id: "gpt-6.2-sol", label: "GPT-6.2 Sol (рекомендовано)" },
            { id: "gpt-6.3-astra", label: "GPT-6.3 Astra (флагман)" },
            { id: "gpt-6.1-terra", label: "GPT-6.1 Terra" },
            { id: "gpt-6-luna", label: "GPT-6 Luna (швидка)" },
            { id: "gpt-5.6-sol", label: "GPT-5.6 Sol" }
        ]
    }
};

let _aiModalResolve = null;
let _aiModalReject = null;
let _aiModalSettingsMode = false;
let _modalDraft = null;
let _statusFetchPromise = null;

const _serverStatus = {
    checked: false,
    proxyAvailable: false,
    sharedKeys: { gemini: false, claude: false, openai: false }
};

function createDefaultSettings() {
    return {
        provider: "gemini",
        keyModes: { gemini: "", claude: "", openai: "" },
        models: {
            gemini: AI_PROVIDERS_CONFIG.gemini.defaultModel,
            claude: AI_PROVIDERS_CONFIG.claude.defaultModel,
            openai: AI_PROVIDERS_CONFIG.openai.defaultModel
        },
        customModels: { gemini: "", claude: "", openai: "" },
        keys: { gemini: "", claude: "", openai: "" }
    };
}

function loadAiSettings() {
    const base = createDefaultSettings();
    try {
        const raw = localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && AI_PROVIDERS_CONFIG[parsed.provider]) {
                base.provider = parsed.provider;
            }
            Object.keys(AI_PROVIDERS_CONFIG).forEach((p) => {
                if (parsed?.keyModes?.[p] === "shared" || parsed?.keyModes?.[p] === "personal") {
                    base.keyModes[p] = parsed.keyModes[p];
                }
                if (typeof parsed?.models?.[p] === "string" && parsed.models[p].trim()) {
                    base.models[p] = parsed.models[p].trim();
                }
                if (typeof parsed?.customModels?.[p] === "string") {
                    base.customModels[p] = parsed.customModels[p].trim();
                }
                if (typeof parsed?.keys?.[p] === "string") {
                    base.keys[p] = parsed.keys[p].trim();
                }
            });
        }
    } catch (e) {}

    if (!base.keys.gemini) {
        const legacy = (localStorage.getItem(LEGACY_GEMINI_KEY_STORAGE) || "").trim();
        if (legacy) base.keys.gemini = legacy;
    }
    return base;
}

function saveAiSettings(settings) {
    const clean = createDefaultSettings();
    if (settings && AI_PROVIDERS_CONFIG[settings.provider]) {
        clean.provider = settings.provider;
    }
    Object.keys(AI_PROVIDERS_CONFIG).forEach((p) => {
        const km = settings?.keyModes?.[p];
        clean.keyModes[p] = (km === "shared" || km === "personal") ? km : "";
        clean.models[p] = String(settings?.models?.[p] || AI_PROVIDERS_CONFIG[p].defaultModel).trim();
        clean.customModels[p] = String(settings?.customModels?.[p] || "").trim();
        clean.keys[p] = String(settings?.keys?.[p] || "").trim();
    });

    localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(clean));
    if (clean.keys.gemini) {
        localStorage.setItem(LEGACY_GEMINI_KEY_STORAGE, clean.keys.gemini);
    } else {
        localStorage.removeItem(LEGACY_GEMINI_KEY_STORAGE);
    }
    return clean;
}

function loadModelsCache() {
    try {
        const raw = localStorage.getItem(AI_MODELS_CACHE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch (e) {
        return {};
    }
}

function saveProviderModelsCache(provider, models) {
    const cache = loadModelsCache();
    cache[provider] = { ts: Date.now(), models: Array.isArray(models) ? models : [] };
    try {
        localStorage.setItem(AI_MODELS_CACHE_KEY, JSON.stringify(cache));
    } catch (e) {}
}

function resolveEffectiveKeyMode(settings, provider) {
    const explicit = settings?.keyModes?.[provider];
    const hasShared = Boolean(_serverStatus.sharedKeys?.[provider]);
    const hasPersonal = Boolean((settings?.keys?.[provider] || "").trim());

    if (explicit === "shared") return hasShared ? "shared" : "personal";
    if (explicit === "personal") return "personal";
    if (hasShared && !hasPersonal) return "shared";
    if (hasPersonal) return "personal";
    return hasShared ? "shared" : "personal";
}

function resolveSelectedModelId(settings, provider) {
    const selected = String(settings?.models?.[provider] || "").trim();
    if (selected === CUSTOM_MODEL_VALUE) {
        const custom = String(settings?.customModels?.[provider] || "").trim();
        return custom || AI_PROVIDERS_CONFIG[provider].defaultModel;
    }
    return selected || AI_PROVIDERS_CONFIG[provider].defaultModel;
}

function isProviderReady(settings, provider) {
    const mode = resolveEffectiveKeyMode(settings, provider);
    if (mode === "shared") return Boolean(_serverStatus.sharedKeys?.[provider]);
    return Boolean((settings?.keys?.[provider] || "").trim());
}

/**
 * Завантаження статусу спільних ключів з Worker-проксі
 */
async function fetchAiServerStatus(force = false) {
    if (_statusFetchPromise && !force) return _statusFetchPromise;
    _statusFetchPromise = (async () => {
        if (window.location.protocol === "file:") {
            _serverStatus.checked = true;
            _serverStatus.proxyAvailable = false;
            return _serverStatus;
        }
        try {
            const resp = await fetch("/api/ai/status", {
                method: "GET",
                credentials: "same-origin",
                headers: { "Accept": "application/json" }
            });
            if (!resp.ok) {
                _serverStatus.checked = true;
                _serverStatus.proxyAvailable = resp.status === 401;
                return _serverStatus;
            }
            const data = await resp.json().catch(() => null);
            if (data && data.ok) {
                _serverStatus.checked = true;
                _serverStatus.proxyAvailable = true;
                _serverStatus.sharedKeys = {
                    gemini: Boolean(data.sharedKeys?.gemini),
                    claude: Boolean(data.sharedKeys?.claude),
                    openai: Boolean(data.sharedKeys?.openai)
                };
            } else {
                _serverStatus.checked = true;
            }
        } catch (e) {
            _serverStatus.checked = true;
            _serverStatus.proxyAvailable = false;
        }
        updateAiKeyStatusDots();
        if (_modalDraft) renderAiModalState();
        return _serverStatus;
    })();
    return _statusFetchPromise;
}

/**
 * Оновлення індикаторів наявності ШІ в шапці (Desktop та Mobile) та всередині модалки
 */
function updateAiKeyStatusDots() {
    const settings = loadAiSettings();
    const provider = settings.provider || "gemini";
    const ready = isProviderReady(settings, provider);
    const provLabel = AI_PROVIDERS_CONFIG[provider]?.shortLabel || provider;
    const modeLabel = resolveEffectiveKeyMode(settings, provider) === "shared" ? "спільний ключ відділу" : "особистий ключ";

    ["aiKeyStatusDotDesktop", "aiKeyStatusDotMobile"].forEach((id) => {
        const dot = document.getElementById(id);
        if (dot) {
            dot.classList.toggle("is-active", ready);
            dot.title = ready
                ? `ШІ налаштовано (${provLabel} · ${modeLabel})`
                : "API-ключ ШІ не вказано";
        }
    });

    const tabDots = {
        gemini: document.getElementById("aiTabDotGemini"),
        claude: document.getElementById("aiTabDotClaude"),
        openai: document.getElementById("aiTabDotOpenai")
    };
    Object.keys(tabDots).forEach((p) => {
        if (tabDots[p]) {
            tabDots[p].classList.toggle("is-active", isProviderReady(settings, p));
        }
    });

    if (window.parent && window.parent !== window) {
        try {
            const targetOrigin = window.location.protocol === "file:" ? "*" : window.location.origin;
            window.parent.postMessage({ type: "bpd:bvpd-state", hasAiKey: ready }, targetOrigin);
        } catch (e) {}
    }
}

function populateModelSelectForProvider(provider, draftSettings) {
    const select = document.getElementById("aiModelSelect");
    const customWrap = document.getElementById("aiCustomModelWrap");
    const customInput = document.getElementById("aiCustomModelInput");
    const modelHint = document.getElementById("aiModelHint");
    if (!select) return;

    const cfg = AI_PROVIDERS_CONFIG[provider];
    const cache = loadModelsCache();
    const cachedEntry = cache[provider];
    const liveModels = Array.isArray(cachedEntry?.models) ? cachedEntry.models : [];

    const merged = [];
    const seen = new Set();
    const addOption = (id, label) => {
        const cleanId = String(id || "").trim();
        if (!cleanId || seen.has(cleanId)) return;
        seen.add(cleanId);
        merged.push({ id: cleanId, label: String(label || cleanId).trim() });
    };

    if (liveModels.length > 0) {
        liveModels.forEach((m) => addOption(m.id, m.label && m.label !== m.id ? `${m.label} (${m.id})` : m.id));
    }
    cfg.presets.forEach((m) => addOption(m.id, m.label));

    select.innerHTML = "";
    merged.forEach((m) => {
        const opt = document.createElement("option");
        opt.value = m.id;
        opt.textContent = m.label;
        select.appendChild(opt);
    });

    const customOpt = document.createElement("option");
    customOpt.value = CUSTOM_MODEL_VALUE;
    customOpt.textContent = "Інша модель (вписати ID вручну)...";
    select.appendChild(customOpt);

    const wantedModel = draftSettings?.models?.[provider] || cfg.defaultModel;
    const isCustomMode = wantedModel === CUSTOM_MODEL_VALUE || (wantedModel && !seen.has(wantedModel));

    if (isCustomMode) {
        select.value = CUSTOM_MODEL_VALUE;
        if (customWrap) customWrap.style.display = "block";
        if (customInput) {
            customInput.value = wantedModel === CUSTOM_MODEL_VALUE
                ? (draftSettings?.customModels?.[provider] || "")
                : wantedModel;
        }
    } else {
        select.value = seen.has(wantedModel) ? wantedModel : cfg.defaultModel;
        if (customWrap) customWrap.style.display = "none";
        if (customInput) customInput.value = draftSettings?.customModels?.[provider] || "";
    }

    if (modelHint) {
        if (liveModels.length > 0) {
            modelHint.textContent = `Завантажено з API ${cfg.shortLabel}: ${liveModels.length} діючих моделей (включно з безкоштовними та платними).`;
        } else {
            modelHint.textContent = `Базовий перелік ${cfg.shortLabel} — натисніть «↻ Оновити моделі», щоб завантажити всі доступні моделі для ключа.`;
        }
    }
}

function renderAiModalState() {
    if (!_modalDraft) return;
    const provider = _modalDraft.provider || "gemini";
    const cfg = AI_PROVIDERS_CONFIG[provider];

    document.querySelectorAll("#aiProviderTabs .ai-provider-tab").forEach((btn) => {
        const p = btn.getAttribute("data-provider");
        const active = p === provider;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
        const dot = btn.querySelector(".ai-tab-dot");
        if (dot) {
            dot.classList.toggle("is-active", isProviderReady(_modalDraft, p));
        }
    });

    const hasShared = Boolean(_serverStatus.sharedKeys?.[provider]);
    const effMode = resolveEffectiveKeyMode(_modalDraft, provider);
    _modalDraft.keyModes[provider] = effMode;

    const sharedBadge = document.getElementById("aiSharedKeyBadge");
    const sharedText = document.getElementById("aiSharedKeyBadgeText");
    const modeToggle = document.getElementById("aiKeyModeToggle");
    const keyWrap = document.getElementById("aiApiKeyWrap");
    const keyLabel = document.getElementById("aiApiKeyLabel");
    const keyInput = document.getElementById("aiApiKeyInput");
    const keyHint = document.getElementById("aiApiKeyHint");

    if (sharedBadge) {
        sharedBadge.style.display = hasShared ? "flex" : "none";
        if (sharedText) {
            sharedText.textContent = `Спільний ключ відділу для ${cfg.shortLabel} активний на сервері`;
        }
    }

    if (modeToggle) {
        modeToggle.style.display = hasShared ? "grid" : "none";
        modeToggle.querySelectorAll(".ai-key-mode-btn").forEach((btn) => {
            btn.classList.toggle("active", btn.getAttribute("data-key-mode") === effMode);
        });
    }

    if (keyWrap) {
        keyWrap.style.display = (hasShared && effMode === "shared") ? "none" : "block";
    }
    if (keyLabel) keyLabel.textContent = cfg.keyLabel;
    if (keyInput) {
        keyInput.placeholder = cfg.keyPlaceholder;
        keyInput.value = _modalDraft.keys[provider] || "";
        keyInput.classList.remove("error-border");
    }
    if (keyHint) {
        keyHint.innerHTML = `Ключ (безкоштовний або платний) можна створити на <a href="${cfg.consoleUrl}" target="_blank" rel="noopener noreferrer">${cfg.consoleName}</a>.`;
    }

    populateModelSelectForProvider(provider, _modalDraft);
}

function closeAiKeyModal(reasonError = null) {
    const modal = document.getElementById("aiKeyModal");
    if (modal) modal.style.display = "none";
    const input = document.getElementById("aiApiKeyInput");
    if (input) {
        input.classList.remove("error-border");
        input.type = "password";
    }
    _modalDraft = null;
    const rejectFn = _aiModalReject;
    _aiModalResolve = null;
    _aiModalReject = null;
    if (reasonError && rejectFn) {
        rejectFn(reasonError);
    }
}

/**
 * Відкриття модального вікна налаштувань ШІ
 */
function openAiKeyModal(options = {}) {
    const modal = document.getElementById("aiKeyModal");
    const input = document.getElementById("aiApiKeyInput");

    if (!modal || !input) {
        const key = prompt("Вставте API-ключ Google Gemini:");
        if (key && key.trim()) {
            const s = loadAiSettings();
            s.provider = "gemini";
            s.keyModes.gemini = "personal";
            s.keys.gemini = key.trim();
            saveAiSettings(s);
            updateAiKeyStatusDots();
            return Promise.resolve({ provider: "gemini", keyMode: "personal", apiKey: s.keys.gemini, model: s.models.gemini });
        }
        return Promise.reject(new Error("API ключ не надано користувачем."));
    }

    _aiModalSettingsMode = !!options.settingsMode;
    _modalDraft = loadAiSettings();
    if (!_serverStatus.checked) {
        fetchAiServerStatus().catch(() => {});
    }
    renderAiModalState();
    input.type = "password";
    modal.style.display = "flex";

    const currentProvider = _modalDraft.provider;
    const cache = loadModelsCache();
    if (!cache[currentProvider]?.models?.length && isProviderReady(_modalDraft, currentProvider) && window.location.protocol !== "file:") {
        refreshModelsForProvider(currentProvider, _modalDraft, { silent: true }).catch(() => {});
    }

    setTimeout(() => {
        if (document.getElementById("aiApiKeyWrap")?.style.display !== "none") {
            input.focus();
        }
    }, 50);

    return new Promise((resolve, reject) => {
        _aiModalResolve = resolve;
        _aiModalReject = reject;
    });
}

async function refreshModelsForProvider(provider, draftOverride = null, options = {}) {
    const toastFn = window.showToast || (typeof showToast === "function" ? showToast : alert);
    const btn = document.getElementById("btnRefreshAiModels");
    const settings = draftOverride || _modalDraft || loadAiSettings();
    const keyMode = resolveEffectiveKeyMode(settings, provider);
    const personalKey = String(settings?.keys?.[provider] || "").trim();

    if (keyMode === "personal" && !personalKey) {
        if (!options.silent) {
            toastFn(`Спочатку введіть API-ключ для ${AI_PROVIDERS_CONFIG[provider].shortLabel}.`, false);
            document.getElementById("aiApiKeyInput")?.focus();
        }
        return [];
    }

    if (btn && !options.silent) {
        btn.disabled = true;
        btn.textContent = "⏳ Завантаження...";
    }

    try {
        const resp = await fetch("/api/ai/models", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                provider,
                keyMode,
                apiKey: keyMode === "personal" ? personalKey : ""
            })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data?.ok) {
            throw new Error(data?.error || `Помилка завантаження моделей (${resp.status})`);
        }
        const models = Array.isArray(data.models) ? data.models : [];
        saveProviderModelsCache(provider, models);
        if (_modalDraft && _modalDraft.provider === provider) {
            populateModelSelectForProvider(provider, _modalDraft);
        }
        if (!options.silent) {
            toastFn(`Завантажено ${models.length} моделей ${AI_PROVIDERS_CONFIG[provider].shortLabel}.`, true);
        }
        return models;
    } catch (err) {
        if (!options.silent) {
            toastFn("Не вдалося оновити моделі: " + (err?.message || "помилка з'єднання"), false);
        }
        return [];
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = "↻ Оновити моделі";
        }
    }
}

/**
 * Fallback-виклик напряму (використовується лише при відкритті через file:// для Gemini)
 */
async function callGeminiDirectFallback(promptText, systemInstructionText, modelName, apiKey) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;
    const payload = {
        contents: [{ parts: [{ text: promptText }] }],
        systemInstruction: { parts: [{ text: systemInstructionText }] }
    };
    const response = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
        },
        body: JSON.stringify(payload)
    });
    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData?.error?.message || `Помилка сервера: ${response.status}`);
    }
    const result = await response.json();
    return result.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

/**
 * Універсальний виклик ШІ (Gemini / Claude / ChatGPT) через Cloudflare Worker-проксі з retry
 */
async function callAiWithBackoff(promptText, systemInstructionText) {
    if (!_serverStatus.checked) {
        await fetchAiServerStatus().catch(() => {});
    }

    let settings = loadAiSettings();
    let provider = settings.provider || "gemini";
    let keyMode = resolveEffectiveKeyMode(settings, provider);
    let apiKey = (settings.keys[provider] || "").trim();

    if (!isProviderReady(settings, provider)) {
        await openAiKeyModal({ settingsMode: false });
        settings = loadAiSettings();
        provider = settings.provider || "gemini";
        keyMode = resolveEffectiveKeyMode(settings, provider);
        apiKey = (settings.keys[provider] || "").trim();
    }

    const model = resolveSelectedModelId(settings, provider);

    if (window.location.protocol === "file:") {
        if (provider !== "gemini") {
            throw new Error("Локальний режим file:// напряму підтримує лише Gemini. Для Claude та ChatGPT відкрийте сайт на сервері.");
        }
        const text = await callGeminiDirectFallback(promptText, systemInstructionText, model, apiKey);
        return { text, provider, model, keySource: "personal" };
    }

    const delays = [1000, 2000, 4000];
    for (let i = 0; i < delays.length; i++) {
        try {
            const resp = await fetch("/api/ai/generate", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    provider,
                    model,
                    keyMode,
                    apiKey: keyMode === "personal" ? apiKey : "",
                    prompt: promptText,
                    systemInstruction: systemInstructionText
                })
            });

            const data = await resp.json().catch(() => ({}));
            if (!resp.ok || !data?.ok) {
                const errMsg = data?.error || `Помилка сервера ШІ: ${resp.status}`;
                const err = new Error(errMsg);
                err.status = resp.status;
                throw err;
            }

            return {
                text: data.text || "",
                provider: data.provider || provider,
                model: data.model || model,
                keySource: data.keySource || keyMode
            };
        } catch (e) {
            const st = Number(e?.status) || 0;
            const msg = String(e?.message || "");
            const nonRetryable = (st >= 400 && st < 500 && st !== 429) ||
                msg.includes("Недійсний API-ключ") ||
                msg.includes("API ключ не надано") ||
                msg.includes("Потрібна авторизація") ||
                msg.includes("Не вказано API-ключ");
            if (nonRetryable || i === delays.length - 1) throw e;
            await new Promise((r) => setTimeout(r, delays[i]));
        }
    }
}

/**
 * Зворотна сумісність: повертає лише згенерований текст
 */
async function callGeminiWithBackoff(promptText, systemInstructionText) {
    const res = await callAiWithBackoff(promptText, systemInstructionText);
    return typeof res === "string" ? res : (res?.text || "");
}

/**
 * Екранування спецсимволів для RegExp
 */
function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Анонімізація персональних даних клієнта перед відправкою до зовнішнього API
 */
function anonymizeText(text, restoreMap = null) {
    if (!text) return text;
    let res = text;

    const dat = document.getElementById("helpReceiverNameDative")?.value.trim();
    const gen = document.getElementById("helpReceiverNameGenitive")?.value.trim() || document.getElementById("applicantNameGenitive")?.value.trim();
    const nom = document.getElementById("helpReceiverName")?.value.trim() || document.getElementById("applicantName")?.value.trim();

    const replaceRules = [
        { name: dat, marker: "[CLIENT_DAT]" },
        { name: gen, marker: "[CLIENT_GEN]" },
        { name: nom, marker: "[CLIENT_NOM]" }
    ];

    replaceRules.forEach((rule) => {
        if (rule.name) {
            res = res.replaceAll(new RegExp(escapeRegExp(rule.name), "gi"), () => rule.marker);
            const parts = rule.name.split(/\s+/);
            if (parts.length > 0 && parts[0].length > 2) {
                res = res.replaceAll(new RegExp(escapeRegExp(parts[0]), "gi"), () => rule.marker);
            }
        }
    });

    function maskPattern(regex, prefix) {
        let idx = 0;
        res = res.replace(regex, function (match) {
            idx++;
            const marker = `[${prefix}_${idx}]`;
            if (restoreMap && typeof restoreMap === "object") {
                restoreMap[marker] = match;
            }
            return marker;
        });
    }

    maskPattern(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "EMAIL");
    maskPattern(/(?:\+?38[\s\-()]*)?(?:0\d{2}[\s\-()]*\d{3}[\s\-()]*\d{2}[\s\-()]*\d{2})/g, "PHONE");
    maskPattern(/\b\d{17}\b/g, "ERDR");
    maskPattern(/\b\d{3}\/\d{3,6}\/\d{2}(?:-[а-яіїєґa-z]+)?\b/gi, "CASE");
    maskPattern(/\b\d{10}\b/g, "RNOKPP");
    maskPattern(/\b[А-ЯІЇЄҐA-Z]{2}\s?\d{6}\b/g, "DOC");

    return res;
}

/**
 * Обробка задач ШІ: «formalize» (✨ Офіційно) або «proofread» (📝 Коректор)
 */
async function handleAITask(taskType) {
    const infoField = document.getElementById("letterAdditionalInfo");
    const overlay = document.getElementById("aiLoadingOverlay");
    if (!infoField) return;

    const draftText = infoField.value.trim();
    const toastFn = window.showToast || (typeof showToast === "function" ? showToast : alert);

    if (!draftText) {
        toastFn("Спочатку введіть короткі нотатки або чернетку в поле!", false);
        return;
    }

    if (overlay) overlay.style.display = "flex";
    const restoreMap = {};
    const safeText = anonymizeText(draftText, restoreMap);
    let sysInstr = "";
    let userPrompt = "";

    if (taskType === "formalize") {
        const caseContextData = typeof collectData === "function" ? collectData() : (window.collectData ? window.collectData() : {});
        const caseContext = anonymizeText(caseContextData.actionDescription || "", restoreMap);
        sysInstr = "Ти досвідчений юрист системи БВПД в Україні. Перетвори короткі нотатки на формальне обґрунтування. Замість імені та реквізитів клієнта обов'язково зберігай маркери ([CLIENT_NOM], [CLIENT_GEN], [CLIENT_DAT], [RNOKPP_1], [PHONE_1], [EMAIL_1], [DOC_1], [CASE_1], [ERDR_1]).";
        userPrompt = `Суть справи: ${caseContext || "Не вказано"}.\n\nЧернетка працівника: ${safeText}`;
    } else if (taskType === "proofread") {
        sysInstr = "Виправ орфографічні, пунктуаційні та стилістичні помилки в тексті, зберігши юридичний зміст, термінологію та всі маркери у квадратних дужках. Виведи лише виправлений текст без коментарів.";
        userPrompt = safeText;
    }

    try {
        const aiResult = await callAiWithBackoff(userPrompt, sysInstr);
        let resultText = aiResult?.text || "";
        if (resultText) {
            const nom = document.getElementById("helpReceiverName")?.value.trim() || document.getElementById("applicantName")?.value.trim();
            const gen = document.getElementById("helpReceiverNameGenitive")?.value.trim() || document.getElementById("applicantNameGenitive")?.value.trim() || nom;
            const dat = document.getElementById("helpReceiverNameDative")?.value.trim() || nom;

            Object.keys(restoreMap).forEach((marker) => {
                const origVal = restoreMap[marker];
                resultText = resultText.replaceAll(marker, origVal);
            });

            if (nom) {
                resultText = resultText.replace(/\[CLIENT_DAT\]/gi, () => dat);
                resultText = resultText.replace(/\[CLIENT_GEN\]/gi, () => gen);
                resultText = resultText.replace(/\[CLIENT_NOM\]/gi, () => nom);
                resultText = resultText.replace(/\[CLIENT_[A-Z]+\]/gi, () => nom);
            }

            infoField.value = resultText.trim();
            const usedModel = aiResult?.model ? ` (${aiResult.model})` : "";
            toastFn(`Текст успішно оброблено ШІ${usedModel}!`, true);
        }
    } catch (err) {
        console.error("AI Error:", err);
        let displayError = "Спробуйте пізніше.";
        if (err.message && err.message.includes("API key not valid")) {
            displayError = "Недійсний API-ключ. Перевірте «Налаштування ШІ».";
        } else if (err.message) {
            displayError = err.message;
        }
        toastFn("Помилка ШІ: " + displayError, false);
    } finally {
        if (overlay) overlay.style.display = "none";
    }
}

/**
 * Ініціалізація слухачів подій для кнопок ШІ та модалки налаштувань
 */
function initAI() {
    const toastFn = () => window.showToast || (typeof showToast === "function" ? showToast : alert);

    document.getElementById("btnAIFormalize")?.addEventListener("click", () => handleAITask("formalize"));
    document.getElementById("btnAIProofread")?.addEventListener("click", () => handleAITask("proofread"));

    document.getElementById("helpAiBtn")?.addEventListener("click", () => {
        const aiDesc = document.getElementById("aiHelpDescription");
        if (aiDesc) {
            aiDesc.style.display = (aiDesc.style.display === "block" ? "none" : "block");
        }
    });

    document.getElementById("resetAiKeyBtn")?.addEventListener("click", (e) => {
        e.preventDefault();
        const s = loadAiSettings();
        const p = s.provider || "gemini";
        s.keys[p] = "";
        if (_serverStatus.sharedKeys?.[p]) s.keyModes[p] = "shared";
        saveAiSettings(s);
        updateAiKeyStatusDots();
        toastFn()(`Особистий ключ для ${AI_PROVIDERS_CONFIG[p].shortLabel} скинуто!`, true);
    });

    const openSettingsHandler = () => {
        openAiKeyModal({ settingsMode: true }).catch(() => {});
    };
    document.getElementById("btnOpenAiModal")?.addEventListener("click", openSettingsHandler);
    document.getElementById("btnMobileAiModal")?.addEventListener("click", openSettingsHandler);

    const aiModal = document.getElementById("aiKeyModal");
    const apiInput = document.getElementById("aiApiKeyInput");
    const modelSelect = document.getElementById("aiModelSelect");
    const customModelInput = document.getElementById("aiCustomModelInput");

    document.getElementById("closeAiModalBtn")?.addEventListener("click", () => {
        closeAiKeyModal(_aiModalSettingsMode ? null : new Error("API ключ не надано користувачем."));
    });

    aiModal?.addEventListener("click", (e) => {
        if (e.target === aiModal) {
            closeAiKeyModal(_aiModalSettingsMode ? null : new Error("API ключ не надано користувачем."));
        }
    });

    document.querySelectorAll("#aiProviderTabs .ai-provider-tab").forEach((btn) => {
        btn.addEventListener("click", () => {
            if (!_modalDraft) return;
            const nextProvider = btn.getAttribute("data-provider");
            if (!AI_PROVIDERS_CONFIG[nextProvider] || _modalDraft.provider === nextProvider) return;
            _modalDraft.provider = nextProvider;
            renderAiModalState();
            const cache = loadModelsCache();
            if (!cache[nextProvider]?.models?.length && isProviderReady(_modalDraft, nextProvider) && window.location.protocol !== "file:") {
                refreshModelsForProvider(nextProvider, _modalDraft, { silent: true }).catch(() => {});
            }
        });
    });

    document.querySelectorAll("#aiKeyModeToggle .ai-key-mode-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            if (!_modalDraft) return;
            const mode = btn.getAttribute("data-key-mode");
            if (mode !== "shared" && mode !== "personal") return;
            _modalDraft.keyModes[_modalDraft.provider] = mode;
            renderAiModalState();
            if (mode === "personal" && apiInput) {
                setTimeout(() => apiInput.focus(), 20);
            }
        });
    });

    apiInput?.addEventListener("input", () => {
        if (!_modalDraft) return;
        _modalDraft.keys[_modalDraft.provider] = apiInput.value.trim();
        apiInput.classList.remove("error-border");
    });

    modelSelect?.addEventListener("change", () => {
        if (!_modalDraft) return;
        const p = _modalDraft.provider;
        _modalDraft.models[p] = modelSelect.value;
        const customWrap = document.getElementById("aiCustomModelWrap");
        if (customWrap) {
            customWrap.style.display = modelSelect.value === CUSTOM_MODEL_VALUE ? "block" : "none";
        }
        if (modelSelect.value === CUSTOM_MODEL_VALUE && customModelInput) {
            customModelInput.focus();
        }
    });

    customModelInput?.addEventListener("input", () => {
        if (!_modalDraft) return;
        _modalDraft.customModels[_modalDraft.provider] = customModelInput.value.trim();
    });

    document.getElementById("btnToggleAiKeyVis")?.addEventListener("click", () => {
        if (!apiInput) return;
        apiInput.type = apiInput.type === "password" ? "text" : "password";
    });

    document.getElementById("btnRefreshAiModels")?.addEventListener("click", () => {
        if (!_modalDraft) return;
        refreshModelsForProvider(_modalDraft.provider, _modalDraft, { silent: false });
    });

    document.getElementById("btnModalSaveAiKey")?.addEventListener("click", () => {
        if (!_modalDraft) return;
        const p = _modalDraft.provider || "gemini";
        const effMode = resolveEffectiveKeyMode(_modalDraft, p);
        _modalDraft.keyModes[p] = effMode;

        if (apiInput) {
            _modalDraft.keys[p] = apiInput.value.trim();
        }
        if (effMode === "personal" && !_modalDraft.keys[p]) {
            apiInput?.classList.add("error-border");
            apiInput?.focus();
            toastFn()(`Введіть API-ключ для ${AI_PROVIDERS_CONFIG[p].shortLabel}!`, false);
            return;
        }
        if (modelSelect?.value === CUSTOM_MODEL_VALUE) {
            const customVal = (customModelInput?.value || "").trim();
            if (!customVal) {
                customModelInput?.focus();
                toastFn()("Вкажіть ідентифікатор моделі вручну або оберіть модель зі списку!", false);
                return;
            }
            _modalDraft.customModels[p] = customVal;
            _modalDraft.models[p] = CUSTOM_MODEL_VALUE;
        } else if (modelSelect?.value) {
            _modalDraft.models[p] = modelSelect.value;
        }

        const saved = saveAiSettings(_modalDraft);
        updateAiKeyStatusDots();
        const resolveFn = _aiModalResolve;
        const wasSettings = _aiModalSettingsMode;
        _aiModalResolve = null;
        _aiModalReject = null;
        _modalDraft = null;
        if (aiModal) aiModal.style.display = "none";
        if (apiInput) apiInput.type = "password";
        if (wasSettings) {
            const chosenModel = resolveSelectedModelId(saved, p);
            toastFn()(`Налаштування ШІ збережено (${AI_PROVIDERS_CONFIG[p].shortLabel} · ${chosenModel})!`, true);
        }
        if (resolveFn) {
            resolveFn({
                provider: p,
                keyMode: effMode,
                apiKey: saved.keys[p],
                model: resolveSelectedModelId(saved, p)
            });
        }
    });

    document.getElementById("btnModalResetAiKey")?.addEventListener("click", () => {
        if (!_modalDraft) return;
        const p = _modalDraft.provider || "gemini";
        _modalDraft.keys[p] = "";
        _modalDraft.keyModes[p] = _serverStatus.sharedKeys?.[p] ? "shared" : "personal";
        const saved = saveAiSettings(_modalDraft);
        renderAiModalState();
        updateAiKeyStatusDots();
        toastFn()(`Особистий ключ для ${AI_PROVIDERS_CONFIG[p].shortLabel} скинуто!`, true);
        if (!_aiModalSettingsMode && !isProviderReady(saved, p)) {
            closeAiKeyModal(new Error("API ключ не надано користувачем."));
        }
    });

    updateAiKeyStatusDots();
    fetchAiServerStatus().catch(() => {});
}

// Експорт
window.AIHelper = {
    GEMINI_MODEL,
    AI_PROVIDERS_CONFIG,
    callAiWithBackoff,
    callGeminiWithBackoff,
    escapeRegExp,
    anonymizeText,
    handleAITask,
    initAI,
    openAiKeyModal,
    updateAiKeyStatusDots,
    fetchAiServerStatus,
    refreshModelsForProvider
};
window.callAiWithBackoff = callAiWithBackoff;
window.callGeminiWithBackoff = callGeminiWithBackoff;
window.anonymizeText = anonymizeText;
window.handleAITask = handleAITask;
window.initAI = initAI;
window.openAiKeyModal = openAiKeyModal;
window.updateAiKeyStatusDots = updateAiKeyStatusDots;
