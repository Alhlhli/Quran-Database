/* =====================================================================
   الكشاف الموضوعي (entities.js)
   ===================================================================== */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./core.js'));
    } else {
        root.QuranEntities = factory(root.QuranCore);
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
    'use strict';

    const { COLUMN_BY_KEY, PLACEHOLDER, el, iconEl, getColumnTokens, normalizeArabic, pageHref } = C;
    let SURAHS = [];
    let activeField = 'prophets';

    function indexEntities(surahs, field) {
        const col = COLUMN_BY_KEY[field];
        const map = new Map();
        for (const s of surahs) {
            let tokens = [];
            if (field === 'disconnectedLetters') {
                const v = s[field];
                if (v && v !== 'لا' && v !== PLACEHOLDER) tokens = [v];
            } else if (col) {
                tokens = getColumnTokens(s, col);
            }
            for (const t of new Set(tokens)) {
                if (!map.has(t)) map.set(t, []);
                map.get(t).push(s);
            }
        }
        return [...map.entries()]
            .map(([name, list]) => ({ name, surahs: list, count: list.length }))
            .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ar'));
    }

    function renderGrid() {
        const query = normalizeArabic(document.getElementById('entSearch').value.trim());
        const items = indexEntities(SURAHS, activeField)
            .filter(it => !query || normalizeArabic(it.name).includes(query))
            .map(item => {
                const counts = item.surahs.map(s => MushafLinks.occurrences(s.number, activeField, item.name));
                return { ...item, counts, occurrences: counts.reduce((sum, n) => sum + n, 0) };
            })
            .sort((a, b) => b.occurrences - a.occurrences || b.count - a.count || a.name.localeCompare(b.name, 'ar'));
        document.getElementById('entSummary').textContent = `${items.length} عنصرًا`;

        const col = COLUMN_BY_KEY[activeField];
        const grid = document.getElementById('entGrid');
        if (!items.length) {
            grid.replaceChildren(el('p', { style: 'padding:20px;color:var(--text-muted);', text: 'لا توجد نتائج مطابقة.' }));
            return;
        }

        grid.replaceChildren(...items.map(item =>
            el('article', { className: 'data-card' },
                el('div', { className: 'data-card-head' },
                    el('h2', { className: 'data-card-title' }, iconEl(col ? col.icon : 'fa-tag'), ' ', item.name),
                    el('a', {
                        className: 'data-card-badge',
                        href: pageHref('index.html', { q: item.name }),
                        text: item.occurrences + ' موضع · ' + item.count + ' سورة',
                        title: 'عرض في الجدول الرئيسي',
                    })
                ),
                el('div', { className: 'chip-list' },
                    ...item.surahs.map((s, index) => el('a', {
                        className: 'chip-link',
                        href: MushafLinks.href(s.number, activeField, item.name, undefined, undefined, "entities") || pageHref('index.html', { q: s.name }),
                        text: s.number + '. ' + s.name + ' (' + item.counts[index] + ')',
                    }))
                )
            )
        ));
    }

    async function init() {
        C.bindPageThemeButton(document.getElementById('btnThemePage'));
        try {
            const { surahs } = await C.fetchQuranData();
            SURAHS = surahs;
            document.querySelectorAll('#entTabs .pill-tab').forEach(btn => {
                btn.addEventListener('click', () => {
                    activeField = btn.dataset.field;
                    document.querySelectorAll('#entTabs .pill-tab').forEach(b => b.classList.toggle('active', b === btn));
                    renderGrid();
                });
            });
            document.getElementById('entSearch').addEventListener('input', renderGrid);
            renderGrid();
        } catch (_) {
            const grid = document.getElementById('entGrid');
            if (grid) grid.replaceChildren(el('p', { style: 'padding:20px;color:var(--text-muted);', text: '⚠️ تعذّر تحميل البيانات.' }));
        }
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', init);
        C.registerServiceWorker();
    }

    return { indexEntities };
}));
