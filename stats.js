/* =====================================================================
   صفحة الإحصائيات — حساب البيانات ورسمها باستخدام Chart.js (stats.js)
   تدعم: التحكم بالعدد، عكس الترتيب، دمج المتشابه، ضم «حم عسق» إلى «حم»،
   وإظهار القيم الرقمية على الأعمدة مع شروحات توضيحية.
   ===================================================================== */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./core.js'));
    } else {
        root.QuranStats = factory(root.QuranCore);
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
    'use strict';

    const PALETTE = [
        '#3498db', '#27ae60', '#e67e22', '#9b59b6', '#e74c3c', '#1abc9c',
        '#f1c40f', '#34495e', '#16a085', '#d35400', '#2980b9', '#8e44ad',
    ];
    const TIEBREAK = ['letters', 'words', 'verses', 'allah', 'pageCount', 'revelationOrder', 'number'];

    const uiState = {
        dir: 'desc',     // 'desc' | 'asc'
        limit: 10,       // 1..114
        mergeTied: false,
        mergeHamim: true,
    };

    let SURAHS = [];
    let chartInstances = [];

    const dirCmp = (a, b, dir = uiState.dir) => (dir === 'desc' ? b - a : a - b);

    /* تكرار القيم في عمود متعدد القيم */
    function topMulti(surahs, key, limit = uiState.limit, merge = false, dir = uiState.dir) {
        const counts = {};
        for (const s of surahs) {
            for (const it of C.splitListItems(s[key])) {
                const name = merge ? C.mergeVariantName(it) : it;
                if (name) counts[name] = (counts[name] || 0) + 1;
            }
        }
        return Object.entries(counts)
            .sort((a, b) => dirCmp(a[1], b[1], dir) || a[0].localeCompare(b[0], 'ar'))
            .slice(0, limit);
    }

    /* توزيع الحروف/الكلمات الأكثر شيوعًا بعد إزالة العدد (N) وفصل المتعادل بـ | */
    function freqDistribution(surahs, key, limit = uiState.limit, dir = uiState.dir) {
        const counts = {};
        for (const s of surahs) {
            for (const item of C.getColumnTokens(s, C.COLUMN_BY_KEY[key])) {
                counts[item] = (counts[item] || 0) + 1;
            }
        }
        return Object.entries(counts)
            .sort((a, b) => dirCmp(a[1], b[1], dir) || a[0].localeCompare(b[0], 'ar'))
            .slice(0, limit);
    }

    /* أعلى/أدنى السور وفق عمود رقمي — مع خيار دمج السور المتساوية في القيمة */
    function topNumeric(surahs, key, limit = uiState.limit, dir = uiState.dir, mergeTied = false) {
        const keys = [key, ...TIEBREAK.filter(k => k !== key)];
        const num = (s, k) => (typeof s[k] === 'number' ? s[k] : 0);
        const sorted = [...surahs]
            .filter(s => typeof s[key] === 'number')
            .sort((a, b) => {
                for (const k of keys) {
                    const diff = dirCmp(num(a, k), num(b, k), dir);
                    if (diff !== 0) return diff;
                }
                return 0;
            });

        if (!mergeTied) {
            return sorted.slice(0, limit).map(s => [s.name, s[key], s.name]);
        }

        const groups = new Map();
        for (const s of sorted) {
            const val = s[key];
            if (!groups.has(val)) groups.set(val, []);
            groups.get(val).push(s.name);
        }

        const merged = [];
        for (const [val, names] of groups.entries()) {
            const fullLabel = names.join('، ');
            let shortLabel = fullLabel;
            if (names.length > 3) {
                shortLabel = `${names.slice(0, 2).join('، ')} (+${names.length - 2} سور)`;
            } else if (names.length > 1) {
                shortLabel = `${fullLabel} (${names.length} سور)`;
            }
            merged.push([shortLabel, val, fullLabel]);
            if (merged.length >= limit) break;
        }
        return merged;
    }

    /* الحروف المقطعة: الترتيب حسب عدد الأحرف ثم هجائيًا — مع خيار ضم «حم عسق» إلى «حم» */
    function disconnectedSorted(surahs, limit = 16, mergeHamim = uiState.mergeHamim) {
        const counts = {};
        for (const s of surahs) {
            let v = s.disconnectedLetters;
            if (!v || v === C.PLACEHOLDER || v === 'لا') continue;
            if (mergeHamim && (v === 'حم' || v === 'حم عسق')) {
                v = 'حم (تشمل حم عسق)';
            }
            counts[v] = (counts[v] || 0) + 1;
        }
        const letterLen = v => v.replace(/\s*\([^)]*\)/g, '').replace(/\s/g, '').length;
        return Object.entries(counts)
            .sort((a, b) => letterLen(a[0]) - letterLen(b[0]) || a[0].localeCompare(b[0], 'ar'))
            .slice(0, limit);
    }

    /* مجموع علامات التشكيل في القرآن كله */
    function diacriticsTotals(surahs, dir = uiState.dir) {
        const sumField = key => surahs.reduce((a, s) => a + (typeof s[key] === 'number' ? s[key] : 0), 0);
        return [
            ['فتحة', 'fatha'], ['ضمة', 'damma'], ['كسرة', 'kasra'], ['سكون', 'sukoon'],
            ['شدّة', 'shadda'], ['تنوين فتح', 'tanwinFath'], ['تنوين ضم', 'tanwinDamm'],
            ['تنوين كسر', 'tanwinKasr'], ['مدّ', 'madd'], ['ألف خنجرية', 'daggerAlif'],
        ].map(([label, key]) => [label, sumField(key)])
         .sort((a, b) => dirCmp(a[1], b[1], dir));
    }

    /* ---------- واجهة الرسوم البيانية ---------- */
    function cssVar(name) {
        return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    }

    /* إضافة إظهار القيمة الرقمية بجانب كل شريط أفقي (حتى لقيم 0) */
    const barValueLabelPlugin = {
        id: 'barValueLabels',
        afterDatasetsDraw(chart) {
            if (chart.config.type !== 'bar') return;
            const { ctx, data } = chart;
            const meta = chart.getDatasetMeta(0);
            if (!meta || !meta.data) return;
            const textColor = cssVar('--text-muted') || '#5a6877';
            ctx.save();
            ctx.font = "600 11px 'Segoe UI', Tahoma, sans-serif";
            ctx.fillStyle = textColor;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            meta.data.forEach((bar, i) => {
                const raw = data.datasets[0].data[i];
                const txt = data.datasets[0].formatValue(raw);
                ctx.fillText(txt, bar.x + 6, bar.y);
            });
            ctx.restore();
        },
    };

    function buildSummary(surahs) {
        const sum = k => surahs.reduce((a, s) => a + (typeof s[k] === 'number' ? s[k] : 0), 0);
        const cards = [
            ['fa-book-quran', C.formatNumber(surahs.length), 'إجمالي السور'],
            ['fa-kaaba', C.formatNumber(surahs.filter(s => s.type === 'مكية').length), 'المكية'],
            ['fa-moon', C.formatNumber(surahs.filter(s => s.type === 'مدنية').length), 'المدنية'],
            ['fa-list-ol', surahs.some(s => s.verses == null) ? 'الإجمالي غير مكتمل' : C.formatNumber(sum('verses')), 'الآيات'],
            ['fa-font', C.formatNumber(sum('words')), 'الكلمات'],
            ['fa-spell-check', surahs.some(s => s.letters == null) ? 'الإجمالي غير مكتمل' : C.formatNumber(sum('letters')), 'الحروف'],
            ['fa-mosque', surahs.some(s => s.allah == null) ? 'الإجمالي غير مكتمل' : C.formatNumber(sum('allah')), 'ذكر «الله»'],
            ['fa-person-praying', surahs.some(s => s.sajdahs == null) ? 'الإجمالي غير مكتمل' : C.formatNumber(sum('sajdahs')), 'السجدات'],
        ];
        C.renderStatCards(document.getElementById('summaryCards'), cards);
    }

    function destroyCharts() {
        for (const ch of chartInstances) ch.destroy();
        chartInstances = [];
    }

    function addChartCard(title, icon, desc) {
        const canvas = C.el('canvas', { role: 'img', 'aria-label': title });
        const children = [
            C.el('h2', null, C.iconEl(icon), ' ', title),
        ];
        if (desc) children.push(C.el('p', { className: 'chart-desc', text: desc }));
        children.push(C.el('div', { className: 'chart-wrap' }, canvas));
        document.getElementById('chartsGrid').appendChild(C.el('article', { className: 'chart-card' }, ...children));
        return canvas;
    }

    function drawChart(canvas, type, entries, label, colors) {
        if (typeof Chart === 'undefined') return;
        const textColor = cssVar('--text-main') || '#1f2d3d';
        const gridColor = cssVar('--border-soft') || 'rgba(0,0,0,0.08)';
        Chart.defaults.font.family = "'Segoe UI', Tahoma, sans-serif";
        Chart.defaults.color = textColor;

        const labels = entries.map(e => e[0]);
        const data = entries.map(e => e[1]);
        const fullLabels = entries.map(e => e[2] || e[0]);

        const ch = new Chart(canvas, {
            type,
            data: {
                labels,
                datasets: [{
                    label,
                    data,
                    formatValue: ['كلمة/آية', 'حرف/آية'].includes(label) ? value => value.toFixed(2) : C.formatNumber,
                    backgroundColor: colors,
                    borderRadius: type === 'bar' ? 6 : 0,
                    borderWidth: type === 'doughnut' ? 2 : 0,
                    borderColor: type === 'doughnut' ? (cssVar('--bg-surface') || '#ffffff') : undefined,
                }],
            },
            plugins: type === 'bar' ? [barValueLabelPlugin] : [],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                indexAxis: type === 'bar' ? 'y' : 'x',
                layout: type === 'bar' ? { padding: { right: 34 } } : {},
                plugins: {
                    legend: { display: type === 'doughnut', position: 'bottom', labels: { color: textColor } },
                    tooltip: {
                        callbacks: {
                            label(context) {
                                if (['كلمة/آية', 'حرف/آية'].includes(context.dataset.label)) return context.dataset.formatValue(context.raw) + ' ' + context.dataset.label;
                                return undefined;
                            },
                            title(items) {
                                const idx = items[0]?.dataIndex ?? 0;
                                return fullLabels[idx] || items[0]?.label || '';
                            },
                        },
                    },
                },
                scales: type === 'bar' ? {
                    x: { beginAtZero: true, ticks: { precision: 0, color: textColor }, grid: { color: gridColor } },
                    y: { ticks: { color: textColor }, grid: { display: false } },
                } : {},
            },
        });
        chartInstances.push(ch);
    }

    function bar(title, icon, entries, label, desc = '') {
        drawChart(addChartCard(title, icon, desc), 'bar', entries, label, PALETTE);
    }

    function renderAllCharts(surahs) {
        const grid = document.getElementById('chartsGrid');
        if (!grid) return;
        destroyCharts();
        grid.replaceChildren();

        if (typeof Chart === 'undefined') {
            grid.appendChild(C.el('p', {
                style: 'padding:20px;color:var(--text-muted);text-align:center;grid-column:1/-1;',
                text: '⚠️ تعذّر تحميل مكتبة الرسوم البيانية (Chart.js).',
            }));
            return;
        }

        const N = uiState.limit;
        const M = uiState.dir === 'desc' ? 'أكثر' : 'أقل';
        const TOP = uiState.dir === 'desc' ? 'أعلى' : 'أدنى';
        const LONG = uiState.dir === 'desc' ? 'أطول' : 'أقصر';
        const hasExtra = surahs.some(s => typeof s.pageCount === 'number');
        const numEntries = key => topNumeric(surahs, key, N, uiState.dir, uiState.mergeTied);

        /* ===== المجموعة ٢: أعلى/أدنى السور بمعيار رقمي ===== */
        bar(`${LONG} ${N} سور (بعدد الآيات)`, 'fa-list-ol', numEntries('verses'), 'آية');
        bar(`${M} ${N} سور (مقدار السورة بالأجزاء)`, 'fa-layer-group', numEntries('juzCount'), 'جزء');
        bar(`${M} ${N} سور (بعدد الكلمات)`, 'fa-font', numEntries('words'), 'كلمة');
        bar(`${M} ${N} سور (بعدد الحروف)`, 'fa-spell-check', numEntries('letters'), 'حرف');
        bar('الحروف المختلفة في نهايات الآيات', 'fa-fingerprint',
            freqDistribution(surahs, 'uniqueEndLetters', N), 'عدد السور',
            'سور بلا بيانات: ' +
            surahs.filter(s => s.uniqueEndLetters == null).length);
        bar(`${M} ${N} سور (بالحروف الفريدة)`, 'fa-fingerprint', numEntries('uniqueLetters'), 'حرف فريد');
        bar(`${TOP} ${N} سور (متوسط الكلمات بالآية)`, 'fa-percent', numEntries('avgWords'), 'كلمة/آية');
        bar(`${M} ${N} سور ذكرًا للفظ «الله»`, 'fa-mosque', numEntries('allah'), 'مرة');
        bar(`${M} ${N} سور (ترتيب النزول)`, 'fa-arrow-down-1-9', numEntries('revelationOrder'), 'الترتيب');
        bar(`${TOP} ${N} سور (متوسط الحروف بالآية)`, 'fa-ruler-horizontal', numEntries('avgLetters'), 'حرف/آية');
        if (hasExtra) {
            bar(`${M} ${N} سور (بعدد الصفحات)`, 'fa-file-lines', numEntries('pageCount'), 'صفحة');
            bar(`${M} ${N} سور (بعدد الأسطر)`, 'fa-align-justify', numEntries('lineCount'), 'سطر');
            bar(`${M} ${N} سور (بعلامات الوقف)`, 'fa-circle-stop', numEntries('stopMarks'), 'علامة');
            bar(`${M} ${N} سور (بعدد المدود)`, 'fa-wave-square', numEntries('madd'), 'مدّ');
            bar(`${M} ${N} سور (بالشدّات)`, 'fa-quran', numEntries('shadda'), 'شدّة');
            bar(`${M} ${N} سور (بعدد النقاط)`, 'fa-braille', numEntries('dotCount'), 'نقطة');
            bar(`${M} ${N} سور (بالألف الخنجرية)`, 'fa-pen-nib', numEntries('daggerAlif'), 'ألف خنجرية');
        }

        /* ===== المجموعة ٣: أكثر المذكورات في السور ===== */
        bar(`${M} الأنبياء ذكرًا (${N})`, 'fa-users', freqDistribution(surahs, 'prophets', N), 'عدد السور',
            'سور بلا اسم مسجّل: ' + surahs.filter(s => s.prophets === C.PLACEHOLDER).length +
            '، وسور بلا بيانات: ' + surahs.filter(s => s.prophets == null).length);
        bar(`${M} الأسماء الحسنى ذكرًا (${N})`, 'fa-star-and-crescent', freqDistribution(surahs, 'allahNames', N), 'عدد السور',
            'سور بلا اسم مسجّل: ' + surahs.filter(s => s.allahNames === C.PLACEHOLDER).length +
            '، وسور بلا بيانات: ' + surahs.filter(s => s.allahNames == null).length);
        bar(`${M} الألوان ذكرًا (${N})`, 'fa-palette', freqDistribution(surahs, 'colors', N), 'عدد السور',
            'سور بلا لون مسجّل: ' + surahs.filter(s => s.colors === C.PLACEHOLDER).length +
            '، وسور بلا بيانات: ' + surahs.filter(s => s.colors == null).length);
        bar(`${M} الحيوانات ذكرًا (${N})`, 'fa-dove', freqDistribution(surahs, 'animals', N), 'عدد السور',
            'سور بلا أسماء حيوانات: ' + surahs.filter(s => s.animals === C.PLACEHOLDER).length +
            '، وسور بلا بيانات: ' + surahs.filter(s => s.animals == null).length);
        bar(`${M} الأرقام ذكرًا (${N})`, 'fa-calculator', freqDistribution(surahs, 'numbers', N), 'عدد السور',
            'سور بلا عدد مسجّل: ' + surahs.filter(s => s.numbers === C.PLACEHOLDER).length +
            '، وسور بلا بيانات: ' + surahs.filter(s => s.numbers == null).length);

        /* ===== المجموعة ٤: تحليل الحروف والكلمات ===== */
        bar(
            uiState.mergeHamim ? 'الحروف المقطعة (مع ضم «حم عسق» إلى «حم»)' : 'الحروف المقطعة (مفصّلة)',
            'fa-puzzle-piece',
            disconnectedSorted(surahs, 114, uiState.mergeHamim).sort((a, b) => dirCmp(a[1], b[1])).slice(0, N),
            'عدد السور',
            'سور بلا حروف مقطعة: ' + surahs.filter(s => s.disconnectedLetters === 'لا').length +
                '، وسور بياناتها غائبة: ' + surahs.filter(s => s.disconnectedLetters == null).length
        );
        for (const key of ['firstWord', 'lastWord']) {
            const column = C.COLUMN_BY_KEY[key];
            const counts = new Map();
            let missing = 0;
            for (const surah of surahs) {
                const word = surah[key];
                if (word == null) missing++;
                else counts.set(word, (counts.get(word) || 0) + 1);
            }
            const ranked = [...counts].sort((a, b) =>
                dirCmp(a[1], b[1], uiState.dir) || a[0].localeCompare(b[0], 'ar'));
            bar(column.label + ' في السورة', column.icon, ranked.slice(0, N), 'عدد السور',
                'عدد السور التي تغيب عنها الكلمة: ' + missing);
        }
        bar(
            'أكثر الكلمات تكرارًا داخل السور (توزيع السور)',
            'fa-chart-simple',
            freqDistribution(surahs, 'mostFrequentWord', N),
            'عدد السور',
            'سور بلا بيانات: ' +
                surahs.filter(s => s.mostFrequentWord == null).length
        );
        bar(
            'أكثر الحروف تكرارًا داخل السور (توزيع السور)', 'fa-a',
            freqDistribution(surahs, 'mostFrequentLetter', N), 'عدد السور',
            'سور بلا بيانات: ' +
                surahs.filter(s => s.mostFrequentLetter == null).length
        );
        bar(
            'حروف نهايات الآيات الأكثر شيوعًا في السور',
            'fa-flag-checkered',
            freqDistribution(surahs, 'mostCommonEndLetter', N),
            'عدد السور',
            'سور بلا بيانات: ' +
                surahs.filter(s => s.mostCommonEndLetter == null).length
        );
        for (const [key, title] of [['startPhrase1', 'أكثر العبارات في بدايات الآيات'], ['endPhrase1', 'أكثر العبارات في خواتيم الآيات']]) {
            const column = C.COLUMN_BY_KEY[key];
            bar(title, column.icon, freqDistribution(surahs, key, N), 'عدد السور',
                'سور بلا بيانات: ' +
                surahs.filter(s => s[key] == null).length);
        }
        for (const [key, title] of [['longestWord', 'أطول الكلمات في السور'], ['shortestWord', 'أقصر الكلمات في السور']]) {
            const column = C.COLUMN_BY_KEY[key];
            bar(title, column.icon, freqDistribution(surahs, key, N), 'عدد السور',
                'سور بلا بيانات: ' +
                surahs.filter(s => s[key] == null).length);
        }
        bar(
            'كلمات نهايات الآيات الأكثر شيوعًا في السور',
            'fa-flag',
            freqDistribution(surahs, 'mostCommonLastWord', N),
            'عدد السور',
            'سور بلا بيانات: ' +
                surahs.filter(s => s.mostCommonLastWord == null).length
        );

        /* ===== المجموعة ٥: توزيع التشكيل ===== */
        if (hasExtra) {
            bar('توزيع علامات التشكيل في القرآن كله', 'fa-quran', diacriticsTotals(surahs), 'العدد الكلي');
        }
    }

    function loadStatsPrefs() {
        try {
            const p = JSON.parse(C.safeStorageGet(C.STORAGE_KEYS.STATS_PREFS) || '{}');
            if (p.dir === 'asc' || p.dir === 'desc') uiState.dir = p.dir;
            const lim = Number(p.limit);
            if (Number.isInteger(lim) && lim >= 1 && lim <= 114) uiState.limit = lim;
            if (typeof p.mergeTied === 'boolean') uiState.mergeTied = p.mergeTied;
            if (typeof p.mergeHamim === 'boolean') uiState.mergeHamim = p.mergeHamim;
        } catch (_) {}
    }

    function saveStatsPrefs() {
        C.safeStorageSet(C.STORAGE_KEYS.STATS_PREFS, JSON.stringify(uiState));
    }

    function syncToolbarUi() {
        const dirBtn = document.getElementById('dirToggle');
        if (dirBtn) {
            const icon = dirBtn.querySelector('i');
            const lbl = document.getElementById('dirLabel');
            if (icon) icon.className = `fa-solid ${uiState.dir === 'desc' ? 'fa-arrow-down-wide-short' : 'fa-arrow-up-short-wide'}`;
            if (lbl) lbl.textContent = uiState.dir === 'desc' ? 'من الأكثر إلى الأقل' : 'من الأقل إلى الأكثر';
        }
        const limitSelect = document.getElementById('limitSelect');
        const limitCustom = document.getElementById('limitCustom');
        if (limitSelect && limitCustom) {
            const presets = new Set(['5', '10', '15', '20', '30', '114']);
            const strLim = String(uiState.limit);
            if (presets.has(strLim)) {
                limitSelect.value = strLim;
                limitCustom.hidden = true;
            } else {
                limitSelect.value = 'custom';
                limitCustom.hidden = false;
                limitCustom.value = strLim;
            }
        }
        const mergeBtn = document.getElementById('mergeToggle');
        const mergeLbl = document.getElementById('mergeLabel');
        if (mergeBtn) {
            mergeBtn.classList.toggle('active', uiState.mergeTied);
            mergeBtn.setAttribute('aria-pressed', String(uiState.mergeTied));
            if (mergeLbl) mergeLbl.textContent = uiState.mergeTied ? 'دمج المتشابه: مفعّل' : 'دمج المتشابه: إيقاف';
        }
        const hamimBtn = document.getElementById('hamimToggle');
        if (hamimBtn) {
            hamimBtn.classList.toggle('active', uiState.mergeHamim);
            hamimBtn.setAttribute('aria-pressed', String(uiState.mergeHamim));
        }
    }

    function bindToolbar() {
        syncToolbarUi();

        const dirBtn = document.getElementById('dirToggle');
        if (dirBtn) dirBtn.addEventListener('click', () => {
            uiState.dir = uiState.dir === 'desc' ? 'asc' : 'desc';
            saveStatsPrefs();
            syncToolbarUi();
            renderAllCharts(SURAHS);
        });

        const limitSelect = document.getElementById('limitSelect');
        const limitCustom = document.getElementById('limitCustom');
        const applyLimit = val => {
            uiState.limit = Math.min(114, Math.max(1, Math.round(Number(val) || 10)));
            saveStatsPrefs();
            renderAllCharts(SURAHS);
        };
        if (limitSelect) limitSelect.addEventListener('change', () => {
            if (limitSelect.value === 'custom') {
                limitCustom.hidden = false;
                limitCustom.value = String(uiState.limit);
                limitCustom.focus();
            } else {
                limitCustom.hidden = true;
                applyLimit(limitSelect.value);
            }
        });
        if (limitCustom) limitCustom.addEventListener('input', () => applyLimit(limitCustom.value));

        const mergeBtn = document.getElementById('mergeToggle');
        if (mergeBtn) mergeBtn.addEventListener('click', () => {
            uiState.mergeTied = !uiState.mergeTied;
            saveStatsPrefs();
            syncToolbarUi();
            renderAllCharts(SURAHS);
        });

        const hamimBtn = document.getElementById('hamimToggle');
        if (hamimBtn) hamimBtn.addEventListener('click', () => {
            uiState.mergeHamim = !uiState.mergeHamim;
            saveStatsPrefs();
            syncToolbarUi();
            renderAllCharts(SURAHS);
        });
    }

    async function init() {
        loadStatsPrefs();
        C.bindPageThemeButton(document.getElementById('btnThemePage'), () => {
            if (SURAHS.length) renderAllCharts(SURAHS);
        });

        try {
            const { surahs } = await C.fetchQuranData();
            SURAHS = surahs;
            bindToolbar();
            buildSummary(SURAHS);
            renderAllCharts(SURAHS);
        } catch (_) {
            const grid = document.getElementById('chartsGrid');
            if (grid) {
                grid.replaceChildren(C.el('p', {
                    style: 'padding:20px;color:var(--text-muted);text-align:center;',
                    text: '⚠️ تعذّر تحميل البيانات.',
                }));
            }
        }
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', init);
        C.registerServiceWorker();
    }

    return {
        topMulti,
        freqDistribution,
        topNumeric,
        disconnectedSorted,
        diacriticsTotals,
    };
}));
