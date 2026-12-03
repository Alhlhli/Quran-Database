/* =====================================================================
   النواة المشتركة لتطبيق قاعدة بيانات القرآن الكريم (core.js)
   - مصدر واحد للحقيقة للأعمدة والإعدادات والبيانات
   - دوال نقية قابلة للاختبار (Browser + Node CommonJS)
   - أدوات آمنة لبناء DOM ومنع ثغرات XSS
   ===================================================================== */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.QuranCore = factory();
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const PLACEHOLDER = 'ـــ';

    const STORAGE_KEYS = Object.freeze({
        SETTINGS: 'quranSettings',
        FAVORITES: 'quranFavorites',
        STATS_PREFS: 'quranStatsPrefs',
        QUIZ_BEST: 'quranQuizBest',
        QUIZ_HISTORY: 'quranQuizHistory',
        QUIZ_MUTE: 'quranQuizMute',
        TUTORIAL: 'quranTutorialSeen',
        COMPARE_HIDDEN: 'quranCompareHidden',
    });

    const NAV_ITEMS = Object.freeze([
        { id: 'index',      href: 'index.html',          icon: 'fa-solid fa-table',           label: 'الجدول' },
        { id: 'stats',      href: 'stats.html',          icon: 'fa-solid fa-chart-pie',       label: 'الإحصائيات' },
        { id: 'compare',    href: 'compare.html',        icon: 'fa-solid fa-scale-balanced',  label: 'مقارنة السور' },
        { id: 'entities',   href: 'entities.html',       icon: 'fa-solid fa-compass',         label: 'الكشّاف' },
        { id: 'revelation', href: 'revelation.html',     icon: 'fa-solid fa-timeline',        label: 'ترتيب النزول' },
        { id: 'letters',    href: 'letters.html',        icon: 'fa-solid fa-font',            label: 'الحروف والتشكيل' },
        { id: 'quiz',       href: 'quiz.html',           icon: 'fa-solid fa-trophy',          label: 'المسابقة' },
        { id: 'faq',        href: 'faq.html',            icon: 'fa-solid fa-circle-question', label: 'أسئلة ومعلومات' },
        { id: 'tutorial',   href: 'index.html#tutorial', icon: 'fa-solid fa-graduation-cap',  label: 'جولة تعليمية', tutorial: true },
        { id: 'github',     href: 'https://github.com/Alhlhli/Quran-Database', icon: 'fa-brands fa-github', label: 'GitHub', external: true },
    ]);

    /* تعريف الأعمدة — مصدر واحد للحقيقة للجدول والفرز والتصفية والتصدير */
    const COLUMNS = Object.freeze([
        // ① التعريف
        { key: 'name',                label: 'اسم السورة',               icon: 'fa-book-quran',        type: 'text' },
        { key: 'number',              label: 'رقمها',                    icon: 'fa-hashtag',           type: 'num' },
        { key: 'type',                label: 'التصنيف',                  icon: 'fa-kaaba',             type: 'text' },
        { key: 'revelationOrder',     label: 'ترتيب النزول',             icon: 'fa-arrow-down-1-9',    type: 'num' },
        // ② الإحصاء العددي
        { key: 'verses',              label: 'الآيات',                   icon: 'fa-list-ol',           type: 'num' },
        { key: 'words',               label: 'الكلمات',                  icon: 'fa-font',              type: 'num' },
        { key: 'letters',             label: 'الحروف',                   icon: 'fa-spell-check',       type: 'num' },
        { key: 'sajdahs',             label: 'السجدات',                  icon: 'fa-person-praying',    type: 'num' },
        { key: 'allah',               label: 'ذكر «الله»',               icon: 'fa-mosque',            type: 'num' },
        // ③ المذكورات
        { key: 'prophets',            label: 'الأنبياء المذكورون',       icon: 'fa-users',             type: 'text', multiValue: true },
        { key: 'allahNames',          label: 'أسماء الله المذكورة',      icon: 'fa-star-and-crescent', type: 'text', multiValue: true },
        { key: 'numbers',             label: 'الأرقام المذكورة',         icon: 'fa-calculator',        type: 'text', multiValue: true, mergeVariants: true },
        { key: 'colors',              label: 'الألوان المذكورة',         icon: 'fa-palette',           type: 'text', multiValue: true, mergeVariants: true },
        { key: 'animals',             label: 'الحيوانات المذكورة',       icon: 'fa-dove',              type: 'text', multiValue: true },
        // ④ تحليل الحروف
        { key: 'disconnectedLetters', label: 'حروف مقطعة',               icon: 'fa-puzzle-piece',      type: 'text' },
        { key: 'mostFrequentLetter',  label: 'أكثر حرف',                 icon: 'fa-a',                 type: 'text' },
        { key: 'uniqueLetters',       label: 'الحروف الفريدة',           icon: 'fa-fingerprint',       type: 'num' },
        { key: 'missingLetters',      label: 'الحروف غير المذكورة',      icon: 'fa-ban',               type: 'text' },
        { key: 'mostCommonEndLetter', label: 'أكثر نهاية (حرف)',         icon: 'fa-flag-checkered',    type: 'text' },
        { key: 'uniqueEndLetters',    label: 'نهايات الحروف الفريدة',    icon: 'fa-fingerprint',       type: 'text' },
        // ⑤ تحليل الكلمات والجُمل
        { key: 'mostCommonLastWord',  label: 'أكثر كلمة نهاية',          icon: 'fa-flag',              type: 'text', multiValue: true, freqItems: true },
        { key: 'longestWord',         label: 'أطول كلمة',                icon: 'fa-maximize',          type: 'text' },
        { key: 'shortestWord',        label: 'أقصر كلمة',                icon: 'fa-minimize',          type: 'text' },
        { key: 'startPhrase1',        label: 'أكثر جملة بدأت بها الآيات',  icon: 'fa-quote-right',     type: 'text' },
        { key: 'endPhrase1',          label: 'أكثر جملة انتهت بها الآيات', icon: 'fa-quote-left',      type: 'text' },
        // ⑥ الآيات
        { key: 'longestVerse',        label: 'أطول آية',                 icon: 'fa-maximize',          type: 'text', verse: true },
        { key: 'shortestVerse',       label: 'أقصر آية',                 icon: 'fa-minimize',          type: 'text', verse: true },
        { key: 'avgWords',            label: 'متوسط الآية (كلمات)',      icon: 'fa-percent',           type: 'num' },
        { key: 'avgLetters',          label: 'متوسط الآية (حروف)',       icon: 'fa-percent',           type: 'num' },

        // ===== بيانات إضافية — تظهر من قسم "بيانات إضافية" بالإعدادات =====
        { key: 'firstWord',           label: 'أول كلمة',                 icon: 'fa-quote-right',       type: 'text', extra: true },
        { key: 'lastWord',            label: 'آخر كلمة',                 icon: 'fa-quote-left',        type: 'text', extra: true },
        { key: 'mostFrequentWord',    label: 'أكثر كلمة',                icon: 'fa-chart-simple',      type: 'text', extra: true, multiValue: true, freqItems: true },
        // إحصاءات مصحف ١٤٤١
        { key: 'juzCount',            label: 'عدد الأجزاء',              icon: 'fa-layer-group',       type: 'num',  extra: true },
        { key: 'hizbCount',           label: 'عدد الأحزاب',              icon: 'fa-layer-group',       type: 'num',  extra: true },
        { key: 'pageCount',           label: 'عدد الصفحات',              icon: 'fa-file-lines',        type: 'num',  extra: true },
        { key: 'lineCount',           label: 'عدد الأسطر',               icon: 'fa-align-justify',     type: 'num',  extra: true },
        { key: 'dotCount',            label: 'عدد النقاط',               icon: 'fa-braille',           type: 'num',  extra: true },
        { key: 'stopMarks',           label: 'علامات الوقف',             icon: 'fa-circle-stop',       type: 'num',  extra: true },
        { key: 'fatha',               label: 'الفتحات',                  icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'damma',               label: 'الضمات',                   icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'kasra',               label: 'الكسرات',                  icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'sukoon',              label: 'السكون',                   icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'shadda',              label: 'الشدّات',                  icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'tanwinFath',          label: 'تنوين الفتح',              icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'tanwinDamm',          label: 'تنوين الضم',               icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'tanwinKasr',          label: 'تنوين الكسر',              icon: 'fa-quran',             type: 'num',  extra: true },
        { key: 'madd',                label: 'المدود',                   icon: 'fa-wave-square',       type: 'num',  extra: true },
        { key: 'daggerAlif',          label: 'الألف الخنجرية',           icon: 'fa-pen-nib',           type: 'num',  extra: true },
    ]);

    const COLUMN_BY_KEY = Object.freeze(Object.fromEntries(COLUMNS.map(c => [c.key, c])));

    /* ---------- أدوات النصوص والأرقام ---------- */
    function stripTashkeel(text) {
        if (text == null) return '';
        return String(text)
            .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');
    }

    function normalizeArabic(text) {
        return stripTashkeel(text)
            .replace(/[أإآٱ]/g, 'ا')
            .replace(/ى/g, 'ي')
            .replace(/ة/g, 'ه')
            .replace(/ؤ/g, 'و')
            .replace(/ئ/g, 'ي')
            .toLowerCase()
            .trim();
    }

    function formatNumber(value) {
        return typeof value === 'number' ? value.toLocaleString('en-US') : value;
    }

    function cellText(surah, col) {
        const v = surah ? surah[col.key] : undefined;
        if (v === undefined || v === null || v === '') return PLACEHOLDER;
        if (col.key === 'disconnectedLetters') return v === 'لا' ? '0' : String(v);
        if (col.type === 'num' && typeof v === 'number') {
            return (col.key === 'avgWords' || col.key === 'avgLetters') ? v.toFixed(2) : formatNumber(v);
        }
        return String(v);
    }

    function parseLeadingCount(value) {
        if (typeof value === 'number' && Number.isFinite(value)) return value;
        if (typeof value !== 'string') return null;
        const m = value.trim().match(/^(\d+)/);
        return m ? Number(m[1]) : null;
    }

    function splitListItems(text) {
        if (!text || text === PLACEHOLDER || text === '___') return [];
        return String(text)
            .split(/[،,|]/)
            .map(t => t.trim())
            .filter(t => t && t !== PLACEHOLDER && t !== '___');
    }

    function stripParenCount(text) {
        if (text == null) return '';
        return String(text).replace(/\s*\(\d+\)\s*$/g, '').trim();
    }

    function parseFreqItems(text) {
        if (!text || text === PLACEHOLDER || text === '___' || text === 'لا') return [];
        const clean = stripParenCount(text);
        return clean.split('|').map(t => t.trim()).filter(t => t && t !== PLACEHOLDER && t !== '___');
    }

    function mergeVariantName(text) {
        return String(text).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function getColumnTokens(surah, col) {
        const raw = surah ? surah[col.key] : undefined;
        if (raw == null || raw === '' || raw === PLACEHOLDER || raw === '___') return [];
        if (col.freqItems) return [...new Set(parseFreqItems(raw))];
        const items = splitListItems(raw);
        if (col.mergeVariants) {
            return [...new Set(items.map(mergeVariantName).filter(Boolean))];
        }
        return [...new Set(items)];
    }

    /* ---------- تطبيع وتحميل قاعدة البيانات ---------- */
    function normalizeData(raw) {
        if (!raw || typeof raw !== 'object') throw new Error('صيغة ملف البيانات غير صالحة');
        if (Array.isArray(raw.surahs)) return raw.surahs;
        if (!Array.isArray(raw.columns) || !Array.isArray(raw.data)) {
            throw new Error('بنية البيانات غير مكتملة (columns/data مفقودة)');
        }
        const cols = raw.columns;
        return raw.data.map(row => {
            const obj = {};
            for (let i = 0; i < cols.length; i++) obj[cols[i]] = row[i];
            return obj;
        });
    }

    async function fetchQuranData(url = 'quran-data.json') {
        if (typeof globalThis !== 'undefined' && globalThis.__QURAN_DATA__) {
            const raw = globalThis.__QURAN_DATA__;
            return { meta: raw.meta || {}, surahs: normalizeData(raw) };
        }
        const res = await fetch(url);
        if (!res.ok) throw new Error('تعذّر تحميل البيانات (' + res.status + ')');
        const raw = await res.json();
        return {
            meta: raw.meta || {},
            surahs: normalizeData(raw),
        };
    }

    async function fetchQuizConfig(url = 'quiz/questions.json') {
        if (typeof globalThis !== 'undefined' && globalThis.__QURAN_QUIZ__) {
            return globalThis.__QURAN_QUIZ__;
        }
        const res = await fetch(url);
        if (!res.ok) throw new Error('تعذّر تحميل قوالب المسابقة (' + res.status + ')');
        return res.json();
    }

    const VALID_DEFAULT_SORTS = new Set([
        'number-asc', 'number-desc', 'revelationOrder-asc',
        'verses-desc', 'verses-asc', 'words-desc', 'name-asc'
    ]);

    /* ---------- إدارة الإعدادات والسمة ---------- */
    function defaultSettings() {
        const allKeys = COLUMNS.map(c => c.key);
        const mainKeys = COLUMNS.filter(c => !c.extra).map(c => c.key);
        return {
            settingsVersion: 2,
            theme: 'system', // 'light' | 'dark' | 'system'
            motion: true,
            density: 'normal',
            fontSize: 14,
            favoritesOnly: false,
            rowExpand: false,
            pinNameCol: true,
            highlightTypeRows: true,
            showStatsBar: true,
            defaultSort: 'number-asc',
            visibleColumns: [...allKeys],
            columnOrder: [...mainKeys],
        };
    }

    function sanitizeSettings(raw) {
        const def = defaultSettings();
        if (!raw || typeof raw !== 'object') return def;

        const theme = (raw.theme === 'light' || raw.theme === 'dark' || raw.theme === 'system')
            ? raw.theme
            : def.theme;
        const density = (raw.density === 'normal' || raw.density === 'compact')
            ? raw.density
            : def.density;
        const fontSizeNum = Number(raw.fontSize);
        const fontSize = Number.isFinite(fontSizeNum)
            ? Math.min(20, Math.max(10, Math.round(fontSizeNum)))
            : def.fontSize;
        const defaultSort = VALID_DEFAULT_SORTS.has(raw.defaultSort)
            ? raw.defaultSort
            : def.defaultSort;

        const validCols = new Set(COLUMNS.map(c => c.key));
        const mainSet = new Set(COLUMNS.filter(c => !c.extra).map(c => c.key));

        const visibleColumns = Array.isArray(raw.visibleColumns)
            ? [...new Set(raw.visibleColumns.filter(k => validCols.has(k)))]
            : def.visibleColumns;

        let columnOrder = Array.isArray(raw.columnOrder)
            ? [...new Set(raw.columnOrder.filter(k => mainSet.has(k)))]
            : [...def.columnOrder];
        for (const k of def.columnOrder) {
            if (!columnOrder.includes(k)) columnOrder.push(k);
        }

        return {
            settingsVersion: 2,
            theme,
            motion: typeof raw.motion === 'boolean' ? raw.motion : def.motion,
            density,
            fontSize,
            favoritesOnly: typeof raw.favoritesOnly === 'boolean' ? raw.favoritesOnly : def.favoritesOnly,
            rowExpand: typeof raw.rowExpand === 'boolean' ? raw.rowExpand : def.rowExpand,
            pinNameCol: typeof raw.pinNameCol === 'boolean' ? raw.pinNameCol : def.pinNameCol,
            highlightTypeRows: typeof raw.highlightTypeRows === 'boolean' ? raw.highlightTypeRows : def.highlightTypeRows,
            showStatsBar: typeof raw.showStatsBar === 'boolean' ? raw.showStatsBar : def.showStatsBar,
            defaultSort,
            visibleColumns: visibleColumns.length ? visibleColumns : def.visibleColumns,
            columnOrder,
        };
    }

    function safeStorageGet(key) {
        try { return localStorage.getItem(key); } catch (_) { return null; }
    }

    function safeStorageSet(key, value) {
        try { localStorage.setItem(key, value); return true; } catch (_) { return false; }
    }

    function isFileProtocol() {
        return typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
    }

    function syncFileThemeLinks(effectiveTheme) {
        if (!isFileProtocol() || typeof document === 'undefined') return;
        for (const a of document.querySelectorAll('.header-links a[href*=".html"]')) {
            const rawHref = a.getAttribute('href') || '';
            if (/^https?:/i.test(rawHref)) continue;
            a.setAttribute('href', pageHref(rawHref));
        }
    }

    function loadSettings() {
        try {
            const saved = JSON.parse(safeStorageGet(STORAGE_KEYS.SETTINGS) || '{}');
            const isLegacyV1 = saved && typeof saved === 'object' && Object.keys(saved).length > 0 && Number(saved.settingsVersion || 0) < 2;
            const clean = sanitizeSettings(saved);
            if (isLegacyV1) {
                clean.visibleColumns = defaultSettings().visibleColumns;
                saveSettings(clean);
            }
            if (isFileProtocol() && typeof window !== 'undefined') {
                const urlTheme = new URLSearchParams(window.location.search).get('theme');
                if (urlTheme === 'light' || urlTheme === 'dark') clean.theme = urlTheme;
            }
            return clean;
        } catch (_) {
            return defaultSettings();
        }
    }

    function saveSettings(settings) {
        return safeStorageSet(STORAGE_KEYS.SETTINGS, JSON.stringify(sanitizeSettings(settings)));
    }

    function loadFavorites() {
        try {
            const arr = JSON.parse(safeStorageGet(STORAGE_KEYS.FAVORITES) || '[]');
            return new Set(Array.isArray(arr) ? arr.filter(n => Number.isInteger(n)) : []);
        } catch (_) {
            return new Set();
        }
    }

    function saveFavorites(favSet) {
        return safeStorageSet(STORAGE_KEYS.FAVORITES, JSON.stringify([...favSet]));
    }

    function resolveTheme(theme) {
        if (theme === 'dark' || theme === 'light') return theme;
        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        return 'light';
    }

    function applyThemeToDocument(theme) {
        if (typeof document === 'undefined') return 'light';
        const effective = resolveTheme(theme);
        document.documentElement.setAttribute('data-theme', effective);
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) {
            meta.setAttribute('content', theme === 'dark' || theme === 'light' ? theme : 'light dark');
        }
        const themeColor = document.querySelector('meta[name="theme-color"]');
        if (themeColor) {
            themeColor.setAttribute('content', effective === 'dark' ? '#16212f' : '#2c3e50');
        }
        syncFileThemeLinks(effective);
        return effective;
    }

    function initThemeSync(onThemeApplied) {
        const current = loadSettings();
        const eff = applyThemeToDocument(current.theme);
        if (typeof onThemeApplied === 'function') onThemeApplied(eff, current.theme);

        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            const mq = window.matchMedia('(prefers-color-scheme: dark)');
            const handler = () => {
                const s = loadSettings();
                if (s.theme === 'system') {
                    const nextEff = applyThemeToDocument('system');
                    if (typeof onThemeApplied === 'function') onThemeApplied(nextEff, 'system');
                }
            };
            if (typeof mq.addEventListener === 'function') mq.addEventListener('change', handler);
        }

        if (typeof window !== 'undefined') {
            window.addEventListener('storage', e => {
                if (e.key === STORAGE_KEYS.SETTINGS) {
                    const s = loadSettings();
                    const nextEff = applyThemeToDocument(s.theme);
                    if (typeof onThemeApplied === 'function') onThemeApplied(nextEff, s.theme);
                }
            });
        }
    }

    function syncThemeButton(btn, effective) {
        if (!btn) return;
        const dark = effective === 'dark';
        const icon = btn.querySelector('i');
        const label = btn.querySelector('.btn-text, span');
        if (icon) icon.className = `fa-solid ${dark ? 'fa-sun' : 'fa-moon'}`;
        if (label) label.textContent = dark ? 'فاتح' : 'غامق';
        btn.classList.toggle('active', dark);
        btn.setAttribute('aria-pressed', String(dark));
    }

    function bindPageThemeButton(btn, onAfterChange) {
        if (!btn) return;
        initThemeSync(eff => {
            syncThemeButton(btn, eff);
            if (typeof onAfterChange === 'function') onAfterChange(eff);
        });
        btn.addEventListener('click', () => {
            const s = loadSettings();
            const currentEff = resolveTheme(s.theme);
            s.theme = currentEff === 'dark' ? 'light' : 'dark';
            saveSettings(s);
            const nextEff = applyThemeToDocument(s.theme);
            syncThemeButton(btn, nextEff);
            if (typeof onAfterChange === 'function') onAfterChange(nextEff);
        });
    }

    /* ---------- أدوات بناء DOM آمنة ---------- */
    function el(tag, props, ...children) {
        const node = document.createElement(tag);
        if (props) {
            for (const [k, v] of Object.entries(props)) {
                if (v == null || v === false) continue;
                if (k === 'className') node.className = v;
                else if (k === 'text') node.textContent = v;
                else if (k === 'dataset' && typeof v === 'object') {
                    for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = dv;
                } else if (k.startsWith('on') && typeof v === 'function') {
                    node.addEventListener(k.slice(2).toLowerCase(), v);
                } else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'autofocus') {
                    node[k] = Boolean(v);
                } else {
                    node.setAttribute(k, v === true ? '' : String(v));
                }
            }
        }
        for (const child of children) {
            if (child == null || child === false) continue;
            if (Array.isArray(child)) {
                for (const c of child) if (c != null && c !== false) node.append(c);
            } else {
                node.append(child);
            }
        }
        return node;
    }

    function iconEl(faClass) {
        return el('i', { className: `fa-solid ${faClass}`, 'aria-hidden': 'true' });
    }

    function renderStatCards(container, cards) {
        if (!container) return;
        container.replaceChildren(...cards.map(([ico, numVal, lbl]) =>
            el('div', { className: 'stat-card' },
                el('div', { className: 'stat-icon' }, iconEl(ico)),
                el('div', { className: 'stat-number', text: String(numVal) }),
                el('div', { className: 'stat-label', text: lbl })
            )
        ));
    }

    function toast(message, duration = 2400) {
        if (typeof document === 'undefined') return;
        let box = document.getElementById('toast');
        if (!box) {
            box = el('div', { id: 'toast', className: 'toast', role: 'status', 'aria-live': 'polite' });
            document.body.appendChild(box);
        }
        box.textContent = message;
        box.classList.add('show');
        clearTimeout(box._t);
        box._t = setTimeout(() => box.classList.remove('show'), duration);
    }

    function pageHref(href, extraParams) {
        const [beforeHash, hash = ''] = String(href || '').split('#');
        const [base, existingQuery = ''] = beforeHash.split('?');
        const params = new URLSearchParams(existingQuery);
        if (extraParams && typeof extraParams === 'object') {
            for (const [k, v] of Object.entries(extraParams)) {
                if (v != null && v !== '') params.set(k, String(v));
            }
        }
        if (isFileProtocol() && typeof document !== 'undefined') {
            const currentTheme = document.documentElement.getAttribute('data-theme');
            if (currentTheme === 'light' || currentTheme === 'dark') {
                params.set('theme', currentTheme);
            }
        }
        const qs = params.toString();
        return `${base}${qs ? '?' + qs : ''}${hash ? '#' + hash : ''}`;
    }

    let deferredInstallPrompt = null;
    if (typeof window !== 'undefined') {
        window.addEventListener('beforeinstallprompt', e => {
            e.preventDefault();
            deferredInstallPrompt = e;
        });
        window.addEventListener('appinstalled', () => {
            deferredInstallPrompt = null;
            const btn = document.getElementById('btnInstall');
            if (btn) btn.hidden = true;
            toast('تم تثبيت التطبيق بنجاح');
        });
    }

    function showInstallHelpDialog() {
        let dlg = document.getElementById('installHelpDialog');
        if (!dlg) {
            const closeBtn = el('button', { type: 'button', className: 'modal-close', 'aria-label': 'إغلاق', onclick: () => dlg.close() }, '×');
            dlg = el('dialog', { id: 'installHelpDialog', className: 'modal-dialog', 'aria-labelledby': 'installHelpTitle' },
                el('div', { className: 'modal-head' },
                    el('h2', { id: 'installHelpTitle' }, iconEl('fa-download'), ' تثبيت التطبيق على جهازك'),
                    closeBtn
                ),
                el('div', { className: 'modal-body' },
                    el('div', { className: 'install-guide' },
                        el('p', { text: 'يمكنك تثبيت «قاعدة بيانات القرآن الكريم» كتطبيق مستقل يعمل دون إنترنت:' }),
                        el('div', { className: 'install-step' },
                            iconEl('fa-desktop'),
                            el('div', null, el('strong', { text: 'الكمبيوتر (Chrome / Edge): ' }), 'انقر أيقونة التثبيت (⊕) في شريط العنوان أو قائمة المتصفح ← «تثبيت التطبيق».')
                        ),
                        el('div', { className: 'install-step' },
                            iconEl('fa-mobile-screen'),
                            el('div', null, el('strong', { text: 'أندرويد (Chrome): ' }), 'افتح قائمة (⋮) ← اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».')
                        ),
                        el('div', { className: 'install-step' },
                            iconEl('fa-compass'),
                            el('div', null, el('strong', { text: 'آيفون وآيباد (Safari): ' }), 'اضغط زر المشاركة (⬆️) ← «إضافة إلى الشاشة الرئيسية».')
                        )
                    )
                )
            );
            dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
            document.body.appendChild(dlg);
        }
        if (!dlg.open) dlg.showModal();
    }

    function initSharedHeader() {
        if (typeof document === 'undefined') return;
        const header = document.querySelector('header.header');
        if (!header || header.dataset.headerReady === '1') return;
        header.dataset.headerReady = '1';

        const activePage = document.body?.dataset?.page || '';
        const nav = document.getElementById('mainNav');
        if (nav) {
            nav.replaceChildren(...NAV_ITEMS.map(item => {
                const isActive = item.id === activePage;
                const href = (item.tutorial && activePage === 'index') ? '#tutorial' : item.href;
                const attrs = {
                    href: item.external ? href : pageHref(href),
                    'aria-current': isActive ? 'page' : null,
                    id: item.tutorial ? 'btnTutorial' : null,
                    target: item.external ? '_blank' : null,
                    rel: item.external ? 'noopener noreferrer' : null,
                };
                return el('a', attrs, el('i', { className: item.icon, 'aria-hidden': 'true' }), ' ', item.label);
            }));
            const eff = resolveTheme(loadSettings().theme);
            syncFileThemeLinks(eff);
        }

        const burger = document.getElementById('navBurger');
        if (burger && nav) {
            const setOpen = (open) => {
                nav.classList.toggle('open', open);
                burger.setAttribute('aria-expanded', String(open));
                const ico = burger.querySelector('i');
                if (ico) ico.className = `fa-solid ${open ? 'fa-xmark' : 'fa-bars'}`;
            };
            burger.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
            nav.addEventListener('click', e => {
                if (e.target.closest('a')) setOpen(false);
            });
            document.addEventListener('click', e => {
                if (nav.classList.contains('open') && !header.contains(e.target)) setOpen(false);
            });
            document.addEventListener('keydown', e => {
                if (e.key === 'Escape' && nav.classList.contains('open')) setOpen(false);
            });
        }

        const tools = document.querySelector('.header-tools');
        const isStandalone = typeof window !== 'undefined' && (
            (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
            window.navigator.standalone === true
        );
        if (tools && !isFileProtocol() && !isStandalone && !document.getElementById('btnInstall')) {
            const btnInstall = el('button', {
                type: 'button',
                className: 'btn btn-install',
                id: 'btnInstall',
                'aria-label': 'تثبيت التطبيق',
                onclick: async () => {
                    if (deferredInstallPrompt) {
                        deferredInstallPrompt.prompt();
                        try { await deferredInstallPrompt.userChoice; } catch (_) {}
                        deferredInstallPrompt = null;
                    } else {
                        showInstallHelpDialog();
                    }
                },
            }, iconEl('fa-download'), ' ', el('span', { className: 'btn-text', text: 'تثبيت' }));
            const themeBtn = document.getElementById('btnTheme') || document.getElementById('btnThemePage');
            tools.insertBefore(btnInstall, themeBtn || null);
        }
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', initSharedHeader);
    }

    /* ---------- تسجيل Service Worker وإشعار التحديث ---------- */
    function registerServiceWorker() {
        if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
        if (typeof window === 'undefined' || !/^https?:$/.test(window.location.protocol)) return;
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('sw.js').then(reg => {
                reg.addEventListener('updatefound', () => {
                    const nw = reg.installing;
                    if (!nw) return;
                    nw.addEventListener('statechange', () => {
                        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                            toast('يتوفّر تحديث جديد للتطبيق — أعد تحميل الصفحة لتطبيقه', 4000);
                        }
                    });
                });
            }).catch(() => {});
        });
    }

    return {
        PLACEHOLDER,
        STORAGE_KEYS,
        NAV_ITEMS,
        COLUMNS,
        COLUMN_BY_KEY,
        stripTashkeel,
        normalizeArabic,
        formatNumber,
        cellText,
        parseLeadingCount,
        splitListItems,
        stripParenCount,
        parseFreqItems,
        mergeVariantName,
        getColumnTokens,
        normalizeData,
        fetchQuranData,
        fetchQuizConfig,
        defaultSettings,
        sanitizeSettings,
        loadSettings,
        saveSettings,
        loadFavorites,
        saveFavorites,
        resolveTheme,
        applyThemeToDocument,
        initThemeSync,
        syncThemeButton,
        bindPageThemeButton,
        isFileProtocol,
        pageHref,
        initSharedHeader,
        safeStorageGet,
        safeStorageSet,
        el,
        iconEl,
        renderStatCards,
        toast,
        registerServiceWorker,
    };
}));
