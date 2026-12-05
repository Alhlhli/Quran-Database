/* =====================================================================
   صفحة ترتيب النزول والمكي والمدني (revelation.js)
   ===================================================================== */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./core.js'));
    } else {
        root.QuranRevelation = factory(root.QuranCore);
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
    'use strict';

    const { el, formatNumber, normalizeArabic, pageHref } = C;
    let SURAHS = [];
    let activeType = 'all';
    let asc = true;

    function sortByRevelation(surahs, type = 'all', isAsc = true, query = '') {
        const q = normalizeArabic(query.trim());
        return surahs
            .filter(s => (type === 'all' || s.type === type) && (!q || normalizeArabic(s.name).includes(q)))
            .sort((a, b) => isAsc ? a.revelationOrder - b.revelationOrder : b.revelationOrder - a.revelationOrder);
    }

    function renderSummary(surahs) {
        const makki = surahs.filter(s => s.type === 'مكية');
        const madani = surahs.filter(s => s.type === 'مدنية');
        const sum = (list, k) => list.reduce((a, s) => a + s[k], 0);
        C.renderStatCards(document.getElementById('revSummary'), [
            ['fa-kaaba', formatNumber(makki.length), 'سورة مكية'],
            ['fa-list-ol', formatNumber(sum(makki, 'verses')), 'آيات المكي'],
            ['fa-mosque', formatNumber(madani.length), 'سورة مدنية'],
            ['fa-list-check', formatNumber(sum(madani, 'verses')), 'آيات المدني'],
            ['fa-person-praying', `${sum(makki, 'sajdahs')} / ${sum(madani, 'sajdahs')}`, 'سجدات مكي / مدني'],
            ['fa-puzzle-piece', `${makki.filter(s => s.disconnectedLetters !== 'لا').length} / ${madani.filter(s => s.disconnectedLetters !== 'لا').length}`, 'فواتح مكي / مدني'],
        ]);
    }

    function renderList() {
        const q = document.getElementById('revSearch').value;
        const list = sortByRevelation(SURAHS, activeType, asc, q);
        const grid = document.getElementById('revGrid');
        if (!list.length) {
            grid.replaceChildren(el('p', { style: 'padding:20px;color:var(--text-muted);', text: 'لا توجد سور مطابقة.' }));
            return;
        }
        grid.replaceChildren(...list.map(s =>
            el('article', { className: 'data-card' },
                el('div', { className: 'data-card-head' },
                    el('h2', { className: 'data-card-title' },
                        el('span', { className: 'data-card-badge', text: `النزول #${s.revelationOrder}` }),
                        ` سورة ${s.name}`
                    ),
                    el('span', { className: `type-badge ${s.type === 'مكية' ? 'makki-badge' : 'madani-badge'}`, text: s.type })
                ),
                el('div', { className: 'chip-list' },
                    el('span', { className: 'chip-link', text: `المصحف: ${s.number}` }),
                    el('span', { className: 'chip-link', text: `${formatNumber(s.verses)} آية` }),
                    el('span', { className: 'chip-link', text: `${formatNumber(s.words)} كلمة` }),
                    el('a', { className: 'chip-link', href: pageHref('mushaf.html', { s: s.number }), text: 'قراءة السورة' }),
                    el('a', { className: 'chip-link active', href: pageHref('index.html', { q: s.name }), text: 'عرض بالجدول' })
                )
            )
        ));
    }

    async function init() {
        C.bindPageThemeButton(document.getElementById('btnThemePage'));
        try {
            const { surahs } = await C.fetchQuranData();
            SURAHS = surahs;
            renderSummary(SURAHS);
            document.querySelectorAll('#revTabs .pill-tab').forEach(btn => {
                btn.addEventListener('click', () => {
                    activeType = btn.dataset.type;
                    document.querySelectorAll('#revTabs .pill-tab').forEach(b => b.classList.toggle('active', b === btn));
                    renderList();
                });
            });
            document.getElementById('revDirBtn').addEventListener('click', () => {
                asc = !asc;
                document.getElementById('revDirLabel').textContent = asc ? 'الأول نزولًا ← الأخير' : 'الأخير نزولًا ← الأول';
                renderList();
            });
            document.getElementById('revSearch').addEventListener('input', renderList);
            renderList();
        } catch (_) {
            const grid = document.getElementById('revGrid');
            if (grid) grid.replaceChildren(el('p', { style: 'padding:20px;color:var(--text-muted);', text: '⚠️ تعذّر تحميل البيانات.' }));
        }
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', init);
        C.registerServiceWorker();
    }

    return { sortByRevelation };
}));
