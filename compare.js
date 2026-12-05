/* =====================================================================
   صفحة مقارنة السور (compare.js)
   ===================================================================== */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./core.js'));
    } else {
        root.QuranCompare = factory(root.QuranCore);
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
    'use strict';

    const { COLUMNS, COLUMN_BY_KEY, STORAGE_KEYS, el, cellText } = C;
    let SURAHS = [];
    let chartInst = null;
    let diffOnly = false;
    let hiddenRows = new Set();

    function loadHiddenRows() {
        try {
            const arr = JSON.parse(C.safeStorageGet(STORAGE_KEYS.COMPARE_HIDDEN) || '[]');
            return new Set(Array.isArray(arr) ? arr.filter(k => Boolean(COLUMN_BY_KEY[k])) : []);
        } catch (_) {
            return new Set();
        }
    }

    function saveHiddenRows() {
        C.safeStorageSet(STORAGE_KEYS.COMPARE_HIDDEN, JSON.stringify([...hiddenRows]));
    }

    function buildCompareRows(selected, onlyDiff = false, hiddenSet = new Set()) {
        return COLUMNS.filter(col => {
            if (hiddenSet && hiddenSet.has(col.key)) return false;
            if (!onlyDiff || selected.length < 2) return true;
            const vals = selected.map(s => cellText(s, col));
            return new Set(vals).size > 1;
        }).map(col => {
            const texts = selected.map(s => cellText(s, col));
            const allSame = new Set(texts).size <= 1;
            let maxVal = -Infinity;
            if (col.type === 'num') {
                const nums = selected.map(s => s[col.key]);
                if (nums.every(Number.isFinite) && new Set(nums).size > 1) maxVal = Math.max(...nums);
            }
            return { col, texts, allSame, maxVal };
        });
    }

    function getSelectedSurahs() {
        const ids = ['cmpSurah1', 'cmpSurah2', 'cmpSurah3']
            .map(id => Number(document.getElementById(id)?.value))
            .filter(n => n > 0);
        return ids.map(n => SURAHS.find(s => s.number === n)).filter(Boolean);
    }

    function renderChart(selected) {
        const canvas = document.getElementById('cmpChart');
        if (!canvas || typeof Chart === 'undefined' || !selected.length) return;
        const dark = document.documentElement.getAttribute('data-theme') === 'dark';
        const textColor = dark ? '#e2e8f0' : '#2c3e50';
        const gridColor = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
        const palette = ['rgba(52, 152, 219, 0.85)', 'rgba(39, 174, 96, 0.85)', 'rgba(243, 156, 18, 0.85)'];

        if (chartInst) chartInst.destroy();
        chartInst = new Chart(canvas, {
            type: 'bar',
            data: {
                labels: ['الآيات', 'الكلمات (÷10)', 'الحروف (÷40)', 'ذكر «الله»', 'السجدات', 'الحروف الفريدة'],
                datasets: selected.map((s, idx) => ({
                    label: `${s.number}. ${s.name}`,
                    data: [s.verses, s.words == null ? null : Math.round(s.words / 10), s.letters == null ? null : Math.round(s.letters / 40), s.allah, s.sajdahs, s.uniqueLetters],
                    backgroundColor: palette[idx % palette.length],
                    borderRadius: 6,
                })),
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { labels: { color: textColor, font: { family: 'Segoe UI, Tahoma, sans-serif', weight: 'bold' } } },
                },
                scales: {
                    x: { ticks: { color: textColor }, grid: { display: false } },
                    y: { beginAtZero: true, ticks: { color: textColor }, grid: { color: gridColor } },
                },
            },
        });
    }

    function syncRowsToolbar() {
        const visibleCount = COLUMNS.length - hiddenRows.size;
        const countEl = document.getElementById('cmpVisibleCount');
        if (countEl) countEl.textContent = `${visibleCount}/${COLUMNS.length}`;

        const quickBtn = document.getElementById('cmpShowAllQuick');
        const hiddenCountEl = document.getElementById('cmpHiddenCount');
        if (quickBtn && hiddenCountEl) {
            hiddenCountEl.textContent = String(hiddenRows.size);
            quickBtn.hidden = hiddenRows.size === 0;
        }
    }

    function renderRowsPanel() {
        const grid = document.getElementById('cmpRowsGrid');
        if (!grid) return;
        grid.replaceChildren(...COLUMNS.map(col => {
            const visible = !hiddenRows.has(col.key);
            const cb = el('input', {
                type: 'checkbox',
                checked: visible,
                onchange: () => {
                    if (cb.checked) hiddenRows.delete(col.key);
                    else hiddenRows.add(col.key);
                    saveHiddenRows();
                    renderTable();
                },
            });
            return el('label', { className: `compare-row-chip${visible ? '' : ' is-hidden'}` }, cb, el('span', { text: col.label }));
        }));
    }

    function renderTable() {
        syncRowsToolbar();
        const panel = document.getElementById('cmpRowsPanel');
        if (panel && !panel.hidden) renderRowsPanel();

        const selected = getSelectedSurahs();
        if (!selected.length) return;
        const head = document.getElementById('cmpHead');
        const body = document.getElementById('cmpBody');

        head.replaceChildren(el('tr', null,
            el('th', { text: 'البيان / الحقل' }),
            ...selected.map(s => el('th', { text: `${s.number}. سورة ${s.name}` }))
        ));

        const rows = buildCompareRows(selected, diffOnly, hiddenRows);
        if (!rows.length) {
            body.replaceChildren(el('tr', null,
                el('td', { colspan: String(selected.length + 1), style: 'text-align:center;padding:20px;', text: 'جميع الصفوف مخفية حاليًا — اضغط «إظهار المخفي» لاستعادتها.' })
            ));
            renderChart(selected);
            return;
        }

        body.replaceChildren(...rows.map(({ col, texts, allSame, maxVal }) => {
            const hideBtn = el('button', {
                type: 'button',
                className: 'row-hide-btn',
                title: `إخفاء صف «${col.label}»`,
                'aria-label': `إخفاء صف ${col.label}`,
                onclick: () => {
                    hiddenRows.add(col.key);
                    saveHiddenRows();
                    renderTable();
                },
            }, C.iconEl('fa-eye-slash'));

            const labelCell = el('td', null,
                el('div', { className: 'compare-label-cell' },
                    el('span', { className: 'compare-label-text' }, C.iconEl(col.icon), ' ', col.label),
                    hideBtn
                )
            );

            return el('tr', { dataset: { field: col.key }, className: !allSame ? 'diff-row' : null },
                labelCell,
                ...selected.map((s, idx) => {
                    const isWin = col.type === 'num' && maxVal !== -Infinity && Number(s[col.key]) === maxVal;
                    return el('td', { className: isWin ? 'compare-win' : null }, ...MushafLinks.cell(s, col, texts[idx]));
                })
            );
        }));

        renderChart(selected);
    }

    function populateSelects() {
        const s1 = document.getElementById('cmpSurah1');
        const s2 = document.getElementById('cmpSurah2');
        const s3 = document.getElementById('cmpSurah3');
        const opts = () => SURAHS.map(s => el('option', { value: String(s.number), text: `${s.number}. ${s.name} (${cellText(s, COLUMN_BY_KEY.verses)} آية)` }));
        s1.replaceChildren(...opts());
        s2.replaceChildren(...opts());
        s3.replaceChildren(el('option', { value: '0', text: '— بدون سورة ثالثة —' }), ...opts());
        s1.value = '1';
        s2.value = '2';
        s3.value = '0';

        [s1, s2, s3].forEach(sel => sel.addEventListener('change', renderTable));

        document.querySelectorAll('[data-preset]').forEach(btn => {
            btn.addEventListener('click', () => {
                const [a, b, c = '0'] = btn.dataset.preset.split(',');
                s1.value = a; s2.value = b; s3.value = c;
                renderTable();
            });
        });

        document.getElementById('cmpSwap').addEventListener('click', () => {
            const tmp = s1.value;
            s1.value = s2.value;
            s2.value = tmp;
            renderTable();
        });

        const diffBtn = document.getElementById('cmpDiffOnly');
        diffBtn.addEventListener('click', () => {
            diffOnly = !diffOnly;
            diffBtn.classList.toggle('active', diffOnly);
            renderTable();
        });

        const rowsBtn = document.getElementById('cmpRowsBtn');
        const rowsPanel = document.getElementById('cmpRowsPanel');
        if (rowsBtn && rowsPanel) {
            rowsBtn.addEventListener('click', () => {
                const open = rowsPanel.hidden;
                rowsPanel.hidden = !open;
                rowsBtn.classList.toggle('active', open);
                rowsBtn.setAttribute('aria-expanded', String(open));
                if (open) renderRowsPanel();
            });
        }

        const restoreAllRows = () => {
            hiddenRows.clear();
            saveHiddenRows();
            renderTable();
        };
        document.getElementById('cmpShowAllQuick')?.addEventListener('click', restoreAllRows);
        document.getElementById('cmpShowAllRows')?.addEventListener('click', restoreAllRows);

        document.getElementById('cmpPrint').addEventListener('click', () => {
            const printArea = document.getElementById('printArea');
            const selected = getSelectedSurahs();
            const title = `مقارنة: ${selected.map(s => 'سورة ' + s.name).join(' × ')}`;
            printArea.replaceChildren(
                el('div', { className: 'print-header' }, el('h1', { text: title })),
                document.getElementById('cmpTable').cloneNode(true)
            );
            window.print();
        });
    }

    async function init() {
        hiddenRows = loadHiddenRows();
        C.bindPageThemeButton(document.getElementById('btnThemePage'), () => {
            if (SURAHS.length) renderChart(getSelectedSurahs());
        });
        try {
            const { surahs } = await C.fetchQuranData();
            SURAHS = surahs;
            populateSelects();
            renderTable();
        } catch (_) {
            const wrap = document.getElementById('main-content');
            if (wrap) wrap.replaceChildren(el('p', { style: 'padding:20px;text-align:center;color:var(--text-muted);', text: '⚠️ تعذّر تحميل البيانات.' }));
        }
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', init);
        C.registerServiceWorker();
    }

    return { buildCompareRows };
}));
