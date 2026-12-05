/* =====================================================================
   قاعدة بيانات القرآن الكريم — منطق الصفحة الرئيسية (app.js)
   - البحث العربي الذكي (تجاهل التشكيل وتوحيد الألف والهمزة)
   - الفرز والتصفية المتعددة والجدول القابل لإعادة الترتيب
   - النوافذ الأصلية (<dialog>) والتصدير إلى Excel
   ===================================================================== */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./core.js'));
    } else {
        root.QuranTableApp = factory(root.QuranCore);
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
    'use strict';

    const { COLUMNS, COLUMN_BY_KEY, PLACEHOLDER, el, iconEl, formatNumber, cellText } = C;
    const collator = new Intl.Collator('ar', { numeric: true, sensitivity: 'base' });

    const state = {
        surahs: [],
        filtered: [],
        meta: {},
        sort: { key: null, asc: true },
        columnFilters: {},
        settings: C.defaultSettings(),
        favorites: new Set(),
    };

    /* ---------- فهرسة البحث العربي الذكي ---------- */
    function indexSurahs(surahs) {
        return surahs.map(s => {
            const blob = C.normalizeArabic(
                Object.values(s).filter(v => v != null && v !== PLACEHOLDER).join(' ')
            );
            return Object.assign({}, s, { _searchBlob: blob });
        });
    }

    function searchData(list, term) {
        const clean = C.normalizeArabic(term || '');
        if (!clean) return list;
        const tokens = clean.split(/\s+/).filter(Boolean);
        return list.filter(s => {
            const blob = s._searchBlob || C.normalizeArabic(Object.values(s).filter(v => v != null).join(' '));
            return tokens.every(tok => blob.includes(tok));
        });
    }

    function filterData(list, settings = state.settings, favorites = state.favorites, columnFilters = state.columnFilters) {
        return list.filter(s => {
            if (settings.favoritesOnly && !favorites.has(s.id)) return false;
            for (const key in columnFilters) {
                const target = String(columnFilters[key]);
                const col = COLUMN_BY_KEY[key];
                if (col && col.multiValue) {
                    const tokens = C.getColumnTokens(s, col);
                    if (target === PLACEHOLDER) {
                        if (tokens.length > 0 || (col.emptyListLabel && col.emptyListLabel !== PLACEHOLDER && s[key] === PLACEHOLDER)) return false;
                    } else if (col.emptyListLabel && target === col.emptyListLabel) {
                        if (s[key] !== PLACEHOLDER) return false;
                    } else if (!tokens.includes(target)) {
                        return false;
                    }
                } else {
                    let v = s[key];
                    if (v === undefined || v === null || v === '') v = PLACEHOLDER;
                    if (String(v) !== target) return false;
                }
            }
            return true;
        });
    }

    function compareValues(a, b, asc = true) {
        if (typeof a === 'number' && typeof b === 'number') return asc ? a - b : b - a;
        const na = parseFloat(a), nb = parseFloat(b);
        const isNa = !Number.isNaN(na) && /^\d/.test(String(a));
        const isNb = !Number.isNaN(nb) && /^\d/.test(String(b));
        if (isNa && isNb) return asc ? na - nb : nb - na;
        const cmp = collator.compare(a == null ? '' : String(a), b == null ? '' : String(b));
        return asc ? cmp : -cmp;
    }

    function sortData(list, sort = state.sort) {
        if (!sort || !sort.key) return list;
        const { key, asc } = sort;
        return [...list].sort((x, y) => {
            if (['verses', 'words', 'letters', 'sajdahs', 'allah', 'disconnectedLetters', 'firstWord', 'lastWord', 'mostFrequentWord', 'mostFrequentLetter', 'mostCommonEndLetter', 'mostCommonLastWord', 'startPhrase1', 'endPhrase1', 'longestWord', 'shortestWord', 'longestVerse', 'shortestVerse', 'avgWords', 'avgLetters', 'uniqueLetters', 'missingLetters', 'uniqueEndLetters', 'prophets', 'allahNames', 'numbers', 'colors', 'animals', 'juzCount'].includes(key) && (x[key] == null || y[key] == null)) {
                return Number(x[key] == null) - Number(y[key] == null);
            }
            return compareValues(x[key], y[key], asc);
        });
    }

    function parseDefaultSort(val) {
        const [key, dir] = String(val || 'number-asc').split('-');
        if (key === 'number' && dir === 'asc') return { key: null, asc: true };
        return { key, asc: dir !== 'desc' };
    }

    function extractRowValues(surah, cols = COLUMNS) {
        return [
            surah.id,
            ...cols.map(c => {
                const v = surah[c.key];
                if (['verses', 'words', 'letters', 'sajdahs', 'allah', 'disconnectedLetters', 'firstWord', 'lastWord', 'mostFrequentWord', 'mostFrequentLetter', 'mostCommonEndLetter', 'mostCommonLastWord', 'startPhrase1', 'endPhrase1', 'longestWord', 'shortestWord', 'longestVerse', 'shortestVerse', 'avgWords', 'avgLetters', 'uniqueLetters', 'missingLetters', 'uniqueEndLetters', 'prophets', 'allahNames', 'numbers', 'colors', 'animals', 'juzCount'].includes(c.key) && v == null) return null;
                return (c.type === 'num' && typeof v === 'number') ? v : cellText(surah, c);
            }),
        ];
    }

    /* ---------- ترتيب وظهور الأعمدة ---------- */
    function isColumnVisible(key) {
        return state.settings.visibleColumns.includes(key);
    }

    function orderedColumns() {
        const order = (state.settings.columnOrder || []).filter(k => k !== 'name');
        const main = [];
        if (COLUMN_BY_KEY.name) main.push(COLUMN_BY_KEY.name);
        order.map(k => COLUMN_BY_KEY[k]).filter(c => c && !c.extra).forEach(c => main.push(c));
        COLUMNS.filter(c => !c.extra && c.key !== 'name' && !order.includes(c.key)).forEach(c => main.push(c));
        const extras = COLUMNS.filter(c => c.extra);
        return [...main, ...extras];
    }

    function visibleColumns() {
        return orderedColumns().filter(c => isColumnVisible(c.key));
    }

    /* ---------- تطبيق الإعدادات على DOM ---------- */
    function syncThemeControls(effective) {
        const eff = effective || C.resolveTheme(state.settings.theme);
        C.syncThemeButton(document.getElementById('btnTheme'), eff);
        const sel = document.getElementById('setTheme');
        if (sel) sel.value = state.settings.theme;
    }

    function applySettingsToDom() {
        const root = document.documentElement;
        const effective = C.applyThemeToDocument(state.settings.theme);
        root.setAttribute('data-motion', state.settings.motion ? 'on' : 'off');
        root.setAttribute('data-density', state.settings.density);
        root.setAttribute('data-rows', state.settings.rowExpand ? 'expanded' : 'compact');
        root.setAttribute('data-pin-name', state.settings.pinNameCol ? 'on' : 'off');
        root.setAttribute('data-type-colors', state.settings.highlightTypeRows ? 'on' : 'off');
        root.setAttribute('data-stats-bar', state.settings.showStatsBar ? 'on' : 'off');
        root.style.setProperty('--cell-font', state.settings.fontSize + 'px');
        syncThemeControls(effective);
    }

    function setTheme(theme) {
        state.settings.theme = theme;
        applySettingsToDom();
        C.saveSettings(state.settings);
    }

    /* ---------- شريط التقدم ---------- */
    function runProgress(done) {
        const fill = document.getElementById('progressFill');
        if (!fill) { done(); return; }
        let p = 0;
        const iv = setInterval(() => {
            p += 20;
            fill.style.width = Math.min(p, 100) + '%';
            if (p >= 100) {
                clearInterval(iv);
                setTimeout(() => { fill.style.width = '0%'; done(); }, 180);
            }
        }, 45);
    }

    /* ---------- بناء رأس الجدول ---------- */
    function makeStaticTh(label, width, className) {
        const th = el('th', { scope: 'col', className: `th-static ${className || ''}`.trim(), text: label });
        th.style.width = width;
        return th;
    }

    function renderHeader() {
        const tr = document.getElementById('headerRow');
        const cells = [
            makeStaticTh('م', '40px', 'col-seq'),
            makeStaticTh('★', '38px', 'col-fav'),
        ];

        for (const col of visibleColumns()) {
            const isSorted = state.sort.key === col.key;
            const th = el('th', {
                scope: 'col', dataset: { field: col.key },
                className: [
                    col.key === 'name' ? 'col-name' : '',
                    col.key === 'longestVerse' ? 'th-longest' : '',
                ].filter(Boolean).join(' ') || null,
                'aria-sort': isSorted ? (state.sort.asc ? 'ascending' : 'descending') : null,
            });

            const sortBtn = el('button', {
                type: 'button',
                className: 'th-sort-btn',
                onClick: () => sortByKey(col.key),
            },
                iconEl(col.icon),
                ' ',
                col.label,
                el('span', {
                    className: 'sort-indicator',
                    'aria-hidden': 'true',
                    text: isSorted ? (state.sort.asc ? '▲' : '▼') : '⇅',
                })
            );

            const isFiltered = Object.prototype.hasOwnProperty.call(state.columnFilters, col.key);
            const filterBtn = el('button', {
                type: 'button',
                className: 'filter-btn' + (isFiltered ? ' filtered' : ''),
                'aria-label': `تصفية حسب ${col.label}`,
                'aria-expanded': 'false',
                onClick: e => { e.stopPropagation(); showFilterMenu(col, th, e.currentTarget); },
            }, '▼');

            th.appendChild(el('div', { className: 'th-inner' }, sortBtn, filterBtn));
            cells.push(th);
        }

        tr.replaceChildren(...cells);
    }

    /* ---------- بناء صفوف الجدول ---------- */
    function createBadge(type) {
        const makki = type === 'مكية';
        return el('span', { className: 'type-badge ' + (makki ? 'makki-badge' : 'madani-badge') },
            iconEl(makki ? 'fa-kaaba' : 'fa-moon'),
            ' ',
            type
        );
    }

    function createCell(surah, col) {
        if (col.key === 'type') {
            return el('td', null, createBadge(surah.type));
        }

        const text = cellText(surah, col);
        const classes = [];
        if (col.verse) {
            classes.push('cell-verse');
            if (col.key === 'longestVerse') classes.push('cell-longest');
        } else if (col.type === 'text') {
            classes.push('cell-tag');
        }
        if (col.key === 'prophets' && text !== PLACEHOLDER) classes.push('cell-prophets');

        if (col.key === 'name') {
            const btn = el('button', {
                type: 'button',
                className: 'surah-name-btn',
                text,
                'aria-label': `عرض تفاصيل سورة ${text}`,
                onClick: () => openDetail(surah),
            });
            return el('td', { className: 'surah-name col-name' }, btn);
        }

        const td = el('td', { className: classes.join(' ') || null }, ...MushafLinks.cell(surah, col, text, state.settings.mushafLinks));
        if (col.verse || (col.type === 'text' && text.length > 18)) td.title = text;
        return td;
    }

    const rowMap = new Map();

    function createRow(surah, index) {
        const isFav = state.favorites.has(surah.id);
        const tr = el('tr', { className: surah.type === 'مكية' ? 'makki' : 'madani' });

        const seqStrong = el('strong', { text: String(index + 1) });
        tr.appendChild(el('td', { className: 'col-seq' }, seqStrong));

        const favBtn = el('button', {
            type: 'button',
            className: 'fav-btn' + (isFav ? ' active' : ''),
            'aria-label': isFav ? `إزالة سورة ${surah.name} من المفضلة` : `إضافة سورة ${surah.name} إلى المفضلة`,
            'aria-pressed': String(isFav),
            onClick: e => { e.stopPropagation(); toggleFavorite(surah.id); },
        }, iconEl('fa-star'));
        tr.appendChild(el('td', { className: 'col-fav' }, favBtn));

        for (const col of visibleColumns()) {
            tr.appendChild(createCell(surah, col));
        }
        return { tr, seqStrong, favBtn };
    }

    function rebuildAllRows() {
        rowMap.clear();
        state.surahs.forEach((surah, idx) => {
            rowMap.set(surah.id, createRow(surah, idx));
        });
    }

    function refreshColumns() {
        renderHeader();
        rebuildAllRows();
        renderTable();
    }

    function renderTable() {
        const tbody = document.getElementById('tableBody');
        const colSpan = visibleColumns().length + 2;

        if (state.filtered.length === 0) {
            tbody.replaceChildren(
                el('tr', { className: 'empty-row' },
                    el('td', { colspan: String(colSpan), text: 'لا توجد نتائج مطابقة 🔍' })
                )
            );
            return;
        }

        const activeEl = document.activeElement && tbody.contains(document.activeElement) ? document.activeElement : null;
        const fragment = document.createDocumentFragment();
        state.filtered.forEach((surah, idx) => {
            let entry = rowMap.get(surah.id);
            if (!entry) {
                entry = createRow(surah, idx);
                rowMap.set(surah.id, entry);
            }
            entry.seqStrong.textContent = String(idx + 1);
            fragment.appendChild(entry.tr);
        });
        tbody.replaceChildren(fragment);
        if (activeEl && tbody.contains(activeEl)) activeEl.focus({ preventScroll: true });
    }

    /* ---------- شريط حالة التصفية والبحث ---------- */
    function renderFilterStatusBar(term) {
        const bar = document.getElementById('filterStatusBar');
        const chipsBox = document.getElementById('filterChips');
        const rc = document.getElementById('resultCount');
        if (!bar || !chipsBox) return;

        const chips = [];
        if (term && term.trim()) {
            chips.push(el('span', { className: 'filter-chip' },
                `بحث: «${term.trim()}»`,
                el('button', {
                    type: 'button',
                    'aria-label': 'إزالة نص البحث',
                    text: '×',
                    onClick: () => {
                        const sb = document.getElementById('searchBox');
                        sb.value = '';
                        updateSearchClear();
                        applyAll();
                    },
                })
            ));
        }
        if (state.settings.favoritesOnly) {
            chips.push(el('span', { className: 'filter-chip' },
                'المفضلة فقط ★',
                el('button', {
                    type: 'button',
                    'aria-label': 'إلغاء عرض المفضلة فقط',
                    text: '×',
                    onClick: () => {
                        state.settings.favoritesOnly = false;
                        C.saveSettings(state.settings);
                        applyAll();
                    },
                })
            ));
        }
        for (const [key, val] of Object.entries(state.columnFilters)) {
            const colLabel = COLUMN_BY_KEY[key]?.label || key;
            const displayVal = val;
            chips.push(el('span', { className: 'filter-chip' },
                `${colLabel}: ${displayVal}`,
                el('button', {
                    type: 'button',
                    'aria-label': `إزالة تصفية ${colLabel}`,
                    text: '×',
                    onClick: () => {
                        delete state.columnFilters[key];
                        renderHeader();
                        applyAll();
                    },
                })
            ));
        }

        chipsBox.replaceChildren(...chips);
        if (rc) rc.textContent = `عرض ${state.filtered.length} من ${state.surahs.length} سورة`;
        bar.classList.toggle('visible', chips.length > 0);
    }

    /* ---------- خط الأنابيب الموحّد ---------- */
    function applyAll() {
        const term = document.getElementById('searchBox').value;
        let list = searchData(state.surahs, term);
        list = filterData(list);
        list = sortData(list);
        state.filtered = list;
        renderTable();
        updateStats();
        renderFilterStatusBar(term);

        const status = document.getElementById('tableStatus');
        if (status) status.textContent = `عرض ${list.length} من ${state.surahs.length} سورة`;
    }

    function sortByKey(key) {
        if (state.sort.key === key) state.sort.asc = !state.sort.asc;
        else { state.sort.key = key; state.sort.asc = true; }
        renderHeader();
        applyAll();
    }

    /* ---------- قائمة تصفية الأعمدة ---------- */
    let openMenu = null;
    let openMenuTrigger = null;

    function closeFilterMenu() {
        if (openMenu) {
            openMenu.remove();
            openMenu = null;
        }
        if (openMenuTrigger) {
            openMenuTrigger.setAttribute('aria-expanded', 'false');
            openMenuTrigger = null;
        }
    }

    function showFilterMenu(col, headerEl, triggerBtn) {
        if (openMenu && openMenuTrigger === triggerBtn) {
            closeFilterMenu();
            return;
        }
        closeFilterMenu();

        const counts = {};
        for (const s of state.surahs) {
            if (col.multiValue) {
                const tokens = C.getColumnTokens(s, col);
                if (!tokens.length) {
                    const label = col.emptyListLabel ? cellText(s, col) : PLACEHOLDER;
                    counts[label] = (counts[label] || 0) + 1;
                }
                else for (const tok of tokens) counts[tok] = (counts[tok] || 0) + 1;
            } else {
                let v = s[col.key];
                if (v === undefined || v === null || v === '') v = PLACEHOLDER;
                counts[v] = (counts[v] || 0) + 1;
            }
        }
        const entries = Object.entries(counts).sort((a, b) => compareValues(a[0], b[0], true));

        const ul = el('ul');
        const makeOpt = (label, count, active, onClick) => el('li', null,
            el('button', {
                type: 'button',
                className: 'filter-option' + (active ? ' active' : ''),
                onClick,
            }, label, el('span', { text: String(count) }))
        );

        const renderOptions = (query = '') => {
            const qNorm = C.normalizeArabic(query);
            const items = [
                makeOpt('عرض الكل', state.surahs.length, !Object.prototype.hasOwnProperty.call(state.columnFilters, col.key), () => {
                    delete state.columnFilters[col.key];
                    closeFilterMenu(); renderHeader(); applyAll();
                }),
            ];
            for (const [value, count] of entries) {
                const display = col.key === 'disconnectedLetters' && value === 'لا' ? 'بلا حروف مقطعة' : String(value);
                if (qNorm && !C.normalizeArabic(display).includes(qNorm)) continue;
                items.push(makeOpt(display, count, state.columnFilters[col.key] === value, () => {
                    state.columnFilters[col.key] = value;
                    closeFilterMenu(); renderHeader(); applyAll();
                }));
            }
            ul.replaceChildren(...items);
        };

        renderOptions();

        const menu = el('div', { className: 'filter-menu', role: 'region', 'aria-label': `قائمة تصفية ${col.label}` });
        if (entries.length > 8) {
            const filterInput = el('input', {
                type: 'search',
                placeholder: 'تصفية القائمة...',
                'aria-label': `بحث في قيم ${col.label}`,
                onInput: e => renderOptions(e.target.value),
            });
            menu.appendChild(el('div', { className: 'filter-search' }, filterInput));
            setTimeout(() => filterInput.focus(), 0);
        }
        menu.appendChild(ul);
        document.body.appendChild(menu);

        // تموضع ذكي لا يخرج عن حدود الشاشة
        const rect = headerEl.getBoundingClientRect();
        const menuW = menu.offsetWidth || 220;
        const menuH = menu.offsetHeight || 280;
        let left = rect.right - menuW;
        if (left < 8) left = 8;
        if (left + menuW > window.innerWidth - 8) left = window.innerWidth - menuW - 8;
        let top = rect.bottom + 2;
        if (top + menuH > window.innerHeight - 8) top = Math.max(8, rect.top - menuH - 2);

        menu.style.top = top + 'px';
        menu.style.left = left + 'px';

        openMenu = menu;
        openMenuTrigger = triggerBtn;
        if (triggerBtn) triggerBtn.setAttribute('aria-expanded', 'true');
    }

    /* ---------- الإحصائيات السفلية ---------- */
    function updateStats() {
        const list = state.filtered;
        const set = (id, val) => { const n = document.getElementById(id); if (n) n.textContent = val; };
        const sum = k => list.reduce((a, s) => a + (typeof s[k] === 'number' ? s[k] : 0), 0);

        set('statShown', formatNumber(list.length));
        set('statMakki', formatNumber(list.filter(s => s.type === 'مكية').length));
        set('statMadani', formatNumber(list.filter(s => s.type === 'مدنية').length));
        set('statVerses', list.some(s => s.verses == null) ? 'الإجمالي غير مكتمل' : formatNumber(sum('verses')));
        set('statWords', list.some(s => s.words == null) ? 'الإجمالي غير مكتمل' : formatNumber(sum('words')));
        set('statAllah', list.some(s => s.allah == null) ? 'الإجمالي غير مكتمل' : formatNumber(sum('allah')));
        set('statSajdahs', list.some(s => s.sajdahs == null) ? 'الإجمالي غير مكتمل' : formatNumber(sum('sajdahs')));
        set('statLetters', list.some(s => s.letters == null) ? 'الإجمالي غير مكتمل' : formatNumber(sum('letters')));
        set('statPages', formatNumber(Math.round(sum('pageCount'))));
        set('statLines', formatNumber(sum('lineCount')));
        set('statJuzHizb', `${list.some(s => s.juzCount == null) ? 'الإجمالي غير مكتمل' : formatNumber(Math.round(sum('juzCount') * 100) / 100)} / ${Math.round(sum('hizbCount'))}`);
        set('statProphets', formatNumber(list.filter(s => s.prophets && s.prophets !== PLACEHOLDER).length));
        set('statFav', formatNumber(state.favorites.size));
    }

    /* ---------- المفضلة (تحديث دقيق بدون إعادة بناء الجدول) ---------- */
    function toggleFavorite(id) {
        const isFav = !state.favorites.has(id);
        if (isFav) state.favorites.add(id);
        else state.favorites.delete(id);
        C.saveFavorites(state.favorites);

        const entry = rowMap.get(id);
        const surah = state.surahs.find(s => s.id === id);
        if (entry && entry.favBtn) {
            entry.favBtn.classList.toggle('active', isFav);
            entry.favBtn.setAttribute('aria-pressed', String(isFav));
            if (surah) {
                entry.favBtn.setAttribute('aria-label', isFav ? `إزالة سورة ${surah.name} من المفضلة` : `إضافة سورة ${surah.name} إلى المفضلة`);
            }
        }

        if (state.settings.favoritesOnly) applyAll();
        else updateStats();
    }

    /* ---------- دعم Light Dismiss للنوافذ الأصلية (<dialog>) ---------- */
    function installDialogDismissFallback(dialog) {
        if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) return;
        const outside = e => {
            const r = dialog.getBoundingClientRect();
            return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', e => { pressedOutside = outside(e); });
        dialog.addEventListener('pointerup', e => { if (pressedOutside && outside(e)) dialog.close(); });
    }

    /* ---------- نافذة تفاصيل السورة ---------- */
    function openDetail(surah) {
        const modal = document.getElementById('detailModal');
        document.getElementById('detailTitle').textContent = 'سورة ' + surah.name;
        const body = document.getElementById('detailBody');
        body.replaceChildren(el('a', {
            className: 'mushaf-link', href: C.pageHref('mushaf.html', { s: surah.number }), text: 'قراءة السورة في المصحف',
        }), ...COLUMNS.map(col =>
            el('div', { className: 'detail-item' + (col.verse || col.key === 'allahNames' ? ' full' : '') },
                el('div', { className: 'k', text: col.label }),
                el('div', { className: 'v' + (col.verse ? ' detail-verse' : '') }, ...MushafLinks.cell(surah, col, cellText(surah, col), state.settings.mushafLinks))
            )
        ));
        if (!modal.open) modal.showModal();
    }

    /* ---------- لوحة الإعدادات وإعادة ترتيب الأعمدة ---------- */
    function makeColumnToggle(col, draggable) {
        const canDrag = Boolean(draggable && col.key !== 'name');
        const children = [];
        if (canDrag) {
            children.push(el('i', { className: 'fa-solid fa-grip-vertical drag-grip', title: 'اسحب لإعادة الترتيب', 'aria-hidden': 'true' }));
        } else if (draggable && col.key === 'name') {
            children.push(el('i', { className: 'fa-solid fa-thumbtack', title: 'عمود مثبّت في البداية', style: 'color:var(--color-info);font-size:.78rem;padding:0 3px;', 'aria-hidden': 'true' }));
        }
        const cb = el('input', {
            type: 'checkbox',
            checked: isColumnVisible(col.key),
            onChange: () => {
                const set = new Set(state.settings.visibleColumns);
                if (cb.checked) set.add(col.key); else set.delete(col.key);
                state.settings.visibleColumns = COLUMNS.filter(c => set.has(c.key)).map(c => c.key);
                C.saveSettings(state.settings);
                refreshColumns();
            },
        });
        children.push(cb);
        children.push(el('span', null, iconEl(col.icon), ' ', col.label));
        return el('label', { className: 'column-item', dataset: { key: col.key, draggable: canDrag ? '1' : '0' } }, ...children);
    }

    function getDragAfterElement(container, y) {
        const els = [...container.querySelectorAll('.column-item[data-draggable="1"]:not(.dragging)')];
        return els.reduce((closest, child) => {
            const box = child.getBoundingClientRect();
            const offset = y - box.top - box.height / 2;
            return (offset < 0 && offset > closest.offset) ? { offset, element: child } : closest;
        }, { offset: -Infinity }).element;
    }

    function enableDragReorder(listEl) {
        if (listEl._dndBound) return;
        listEl._dndBound = true;
        let dragEl = null;

        listEl.addEventListener('pointerdown', e => {
            const grip = e.target.closest('.drag-grip');
            if (!grip) return;
            dragEl = grip.closest('.column-item[data-draggable="1"]');
            if (!dragEl) return;
            dragEl.classList.add('dragging');
            listEl.setPointerCapture(e.pointerId);
            e.preventDefault();
        });

        listEl.addEventListener('pointermove', e => {
            if (!dragEl) return;
            e.preventDefault();
            const after = getDragAfterElement(listEl, e.clientY);
            if (after == null) listEl.appendChild(dragEl);
            else if (after !== dragEl) listEl.insertBefore(dragEl, after);
        });

        const finish = e => {
            if (!dragEl) return;
            dragEl.classList.remove('dragging');
            dragEl = null;
            try { listEl.releasePointerCapture(e.pointerId); } catch (_) {}
            state.settings.columnOrder = [...listEl.querySelectorAll('.column-item')].map(node => node.dataset.key);
            C.saveSettings(state.settings);
            refreshColumns();
        };
        listEl.addEventListener('pointerup', finish);
        listEl.addEventListener('pointercancel', finish);
    }

    function buildSettingsPanel() {
        const list = document.getElementById('columnsList');
        list.replaceChildren(...orderedColumns().filter(c => !c.extra).map(col => makeColumnToggle(col, true)));
        enableDragReorder(list);

        const extraList = document.getElementById('extraColumnsList');
        if (extraList) {
            extraList.replaceChildren(...COLUMNS.filter(c => c.extra).map(col => makeColumnToggle(col, false)));
        }

        document.getElementById('setTheme').value = state.settings.theme;
        document.getElementById('setMotion').checked = state.settings.motion;
        document.getElementById('setDensity').value = state.settings.density;
        document.getElementById('setFontSize').value = state.settings.fontSize;
        document.getElementById('fontSizeVal').textContent = state.settings.fontSize + 'px';
        document.getElementById('setFavOnly').checked = state.settings.favoritesOnly;
        document.getElementById('setRowExpand').checked = state.settings.rowExpand;
        document.getElementById('setPinNameCol').checked = state.settings.pinNameCol;
        document.getElementById('setTypeColors').checked = state.settings.highlightTypeRows;
        document.getElementById('setMushafLayout').value = state.settings.mushafLayout;
        document.getElementById('setMushafScale').value = state.settings.mushafScale;
        document.getElementById('setMushafLinks').checked = state.settings.mushafLinks;
        document.getElementById('setShowStatsBar').checked = state.settings.showStatsBar;
        document.getElementById('setDefaultSort').value = state.settings.defaultSort;
    }

    function updateVisibleColumns(nextVisible, nextOrder) {
        state.settings.visibleColumns = nextVisible.length ? nextVisible : ['name'];
        if (nextOrder) state.settings.columnOrder = nextOrder;
        C.saveSettings(state.settings);
        buildSettingsPanel();
        refreshColumns();
    }

    function bindSettingsControls() {
        document.getElementById('setTheme').addEventListener('change', e => setTheme(e.target.value));
        document.getElementById('setMotion').addEventListener('change', e => {
            state.settings.motion = e.target.checked; applySettingsToDom(); C.saveSettings(state.settings);
        });
        document.getElementById('setDensity').addEventListener('change', e => {
            state.settings.density = e.target.value; applySettingsToDom(); C.saveSettings(state.settings);
        });
        document.getElementById('setFontSize').addEventListener('input', e => {
            state.settings.fontSize = +e.target.value;
            document.getElementById('fontSizeVal').textContent = e.target.value + 'px';
            applySettingsToDom(); C.saveSettings(state.settings);
        });
        document.getElementById('setFavOnly').addEventListener('change', e => {
            state.settings.favoritesOnly = e.target.checked; C.saveSettings(state.settings); applyAll();
        });
        document.getElementById('setRowExpand').addEventListener('change', e => {
            state.settings.rowExpand = e.target.checked; applySettingsToDom(); C.saveSettings(state.settings);
        });
        document.getElementById('setPinNameCol').addEventListener('change', e => {
            state.settings.pinNameCol = e.target.checked; applySettingsToDom(); C.saveSettings(state.settings);
        });
        document.getElementById('setTypeColors').addEventListener('change', e => {
            state.settings.highlightTypeRows = e.target.checked; applySettingsToDom(); C.saveSettings(state.settings);
        });
        document.getElementById('setMushafLayout').addEventListener('change', e => {
            state.settings.mushafLayout = e.target.value; C.saveSettings(state.settings);
        });
        document.getElementById('setMushafScale').addEventListener('change', e => {
            state.settings.mushafScale = Number(e.target.value); C.saveSettings(state.settings);
        });
        document.getElementById('setMushafLinks').addEventListener('change', e => {
            state.settings.mushafLinks = e.target.checked; rowMap.clear(); C.saveSettings(state.settings); renderTable();
        });
        document.getElementById('setShowStatsBar').addEventListener('change', e => {
            state.settings.showStatsBar = e.target.checked; applySettingsToDom(); C.saveSettings(state.settings);
        });
        document.getElementById('setDefaultSort').addEventListener('change', e => {
            state.settings.defaultSort = e.target.value;
            state.sort = parseDefaultSort(e.target.value);
            C.saveSettings(state.settings);
            renderHeader();
            applyAll();
        });

        const extraKeys = new Set(COLUMNS.filter(c => c.extra).map(c => c.key));
        const keptExtras = () => state.settings.visibleColumns.filter(k => extraKeys.has(k));

        document.getElementById('colsShowAll').addEventListener('click', () => {
            const set = new Set([...COLUMNS.filter(c => !c.extra).map(c => c.key), ...keptExtras()]);
            updateVisibleColumns(COLUMNS.filter(c => set.has(c.key)).map(c => c.key));
        });
        const colsHideAll = document.getElementById('colsHideAll');
        if (colsHideAll) colsHideAll.addEventListener('click', () => {
            updateVisibleColumns(['name', ...keptExtras()]);
        });
        document.getElementById('colsReset').addEventListener('click', () => {
            const def = C.defaultSettings();
            updateVisibleColumns([...new Set([...def.visibleColumns, ...keptExtras()])], def.columnOrder);
        });

        const extraShowAll = document.getElementById('extraShowAll');
        if (extraShowAll) extraShowAll.addEventListener('click', () => {
            const set = new Set([...state.settings.visibleColumns, ...extraKeys]);
            updateVisibleColumns(COLUMNS.filter(c => set.has(c.key)).map(c => c.key));
        });

        const extraHideAll = document.getElementById('extraHideAll');
        if (extraHideAll) extraHideAll.addEventListener('click', () => {
            updateVisibleColumns(state.settings.visibleColumns.filter(k => !extraKeys.has(k)));
        });

        document.getElementById('resetAll').addEventListener('click', () => {
            if (confirm('استعادة جميع الإعدادات الافتراضية؟')) {
                state.settings = C.defaultSettings();
                state.columnFilters = {};
                state.sort = parseDefaultSort(state.settings.defaultSort);
                C.saveSettings(state.settings);
                applySettingsToDom();
                document.getElementById('searchBox').value = '';
                updateSearchClear();
                buildSettingsPanel(); renderHeader(); rebuildAllRows(); applyAll();
                C.toast('تمت استعادة الإعدادات الافتراضية');
            }
        });

        document.getElementById('clearFav').addEventListener('click', () => {
            state.favorites.clear();
            C.saveFavorites(state.favorites);
            for (const entry of rowMap.values()) {
                entry.favBtn.classList.remove('active');
                entry.favBtn.setAttribute('aria-pressed', 'false');
            }
            applyAll();
            C.toast('تم مسح المفضلة');
        });
    }

    function openSettings() {
        const drawer = document.getElementById('settingsDrawer');
        buildSettingsPanel();
        if (!drawer.open) drawer.showModal();
        document.getElementById('btnSettings').setAttribute('aria-expanded', 'true');
    }

    /* ---------- التصدير (Excel) ---------- */
    function downloadBlob(blob, filename) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    }

    function getExportRows() {
        if (state.filtered.length > 0) return state.filtered;
        if (document.getElementById('searchBox')?.value || Object.keys(state.columnFilters).length || state.settings.favoritesOnly) {
            C.toast('لا توجد صفوف مطابقة للتصدير');
            return [];
        }
        return state.surahs;
    }

    async function exportToExcel() {
        if (typeof ExcelJS === 'undefined') {
            C.toast('مكتبة التصدير قيد التحميل أو غير متوفرة حاليًا');
            return;
        }
        const rowsSource = getExportRows();
        if (!rowsSource.length) return;
        C.toast('جارٍ تجهيز ملف Excel...');

        const headers = ['م', ...COLUMNS.map(c => c.label)];
        const dataRows = rowsSource.map(s => extractRowValues(s, COLUMNS));

        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('قاعدة بيانات القرآن', {
            views: [{ rightToLeft: true, state: 'frozen', xSplit: 2, ySplit: 1, topLeftCell: 'C2' }],
        });

        ws.addRow(headers);
        dataRows.forEach(r => ws.addRow(r));

        const thin = { style: 'thin', color: { argb: 'FFD8DEE6' } };
        const allBorders = { top: thin, bottom: thin, left: thin, right: thin };

        const headerRow = ws.getRow(1);
        headerRow.height = 24;
        headerRow.eachCell(cell => {
            cell.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2980B9' } };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            cell.border = allBorders;
        });

        ws.columns.forEach((col, i) => {
            let max = String(headers[i]).length;
            col.eachCell({ includeEmpty: false }, (cell, rowNumber) => {
                if (rowNumber === 1) return;
                if (['avgWords', 'avgLetters'].includes(COLUMNS[i - 1]?.key)) cell.numFmt = '0.00';
                cell.font = { name: 'Arial', size: 12 };
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
                cell.border = allBorders;
                const len = String(cell.value == null ? '' : cell.value).length;
                if (len > max) max = len;
            });
            col.width = Math.min(Math.max(max + 2, 6), 70);
        });

        ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };

        const buffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        downloadBlob(blob, 'قاعدة_بيانات_القرآن_الكريم.xlsx');
        C.toast(`تم تصدير ${rowsSource.length} سورة إلى Excel`);
    }

    /* ---------- الجولة التعليمية (Onboarding Dialog) ---------- */
    const TUTORIAL_STEPS = [
        { icon: 'fa-magnifying-glass', title: 'ابحث في السور',
            body: 'اكتب اسم سورة أو لفظًا مثل «موسى» في البحث أعلى الجدول. تظهر السور التي تطابق بياناتها عبارة البحث.',
            demo: ['موسى', 'بحث في الجدول'], action: 'بحث موسى', sample: 'موسى' },
        { icon: 'fa-filter', title: 'رتّب النتائج وصفِّها',
            body: 'انقر اسم العمود لتبديل اتجاه الفرز، أو افتح زر التصفية بجواره واختر قيمة من القائمة.',
            demo: ['الآيات', 'ترتيب ↑', 'تصفية القيم'] },
        { icon: 'fa-table-columns', title: 'خصّص الجدول واحفظ المفضلة',
            body: 'تضبط الإعدادات الأعمدة وحجم الكتابة والسمة. استخدم نجمة السورة لإضافتها إلى المفضلة، أو زر Excel لحفظ النتائج.',
            demo: ['الأعمدة', 'المفضلة', 'Excel'], action: 'فتح الإعدادات', settings: true },
        { icon: 'fa-book-quran', title: 'انتقل من البيانات إلى المصحف',
            body: 'اضغط على لفظ مرتبط بشاهد لتراه مميّزًا داخل الآية. استخدم أزرار المواضع للتنقّل بين التكرارات.',
            demo: ['موسى', 'البقرة ٥١', 'عرض الشاهد'], action: 'جرّب فتح آية', href: 'mushaf.html?s=2&v=51&field=prophets&item=موسى' },
        { icon: 'fa-compass', title: 'استكشف الكشّاف والدليل',
            body: 'يعرض الكشّاف عدد مرات ورود العنصر والسور التي ورد فيها. ويجمع دليل الحقول الشواهد وطرق العدّ.',
            demo: ['الكشّاف', 'دليل الحقول'], action: 'فتح الكشّاف', href: 'entities.html' },
        { icon: 'fa-trophy', title: 'جرّب جولة في الحفظ',
            body: 'اختر مجال الأسئلة ونوعها. جرّب اختيار الآية السابقة أو التالية أو التعرّف على سورتها، ثم راجع إجاباتك وشواهدها في المصحف.',
            demo: ['السورة المطابقة', 'الآية التالية', 'إحصاءات السور'], action: 'فتح المسابقة', href: 'quiz.html' },
    ];
    let tutStep = 0;

    function renderTutorial() {
        const step = TUTORIAL_STEPS[tutStep];
        document.querySelector('#onboarding .onboarding-icon').replaceChildren(iconEl(step.icon));
        document.getElementById('tutProgress').textContent = (tutStep + 1) + ' من ' + TUTORIAL_STEPS.length;
        document.getElementById('tutTitle').textContent = step.title;
        document.getElementById('tutBody').textContent = step.body;
        const demo = document.getElementById('tutDemo');
        const preview = el('div', { className: 'onboarding-preview', 'aria-hidden': 'true' },
            step.demo.map(text => el('span', { text })));
        let action;
        if (step.href) action = el('a', { className: 'btn-mini', href: C.pageHref(step.href), text: step.action,
            onClick: closeTutorial });
        else if (step.action) action = el('button', { className: 'btn-mini', type: 'button', text: step.action,
            onClick: () => {
                closeTutorial();
                if (step.settings) openSettings();
                else {
                    const search = document.getElementById('searchBox');
                    search.value = step.sample;
                    search.dispatchEvent(new Event('input'));
                    search.focus();
                }
            },
        });
        demo.replaceChildren(preview, ...(action ? [action] : []));
        document.getElementById('tutDots').replaceChildren(
            ...TUTORIAL_STEPS.map((item, i) => el('button', {
                type: 'button', text: String(i + 1), 'aria-label': item.title,
                'aria-current': i === tutStep ? 'step' : null,
                onClick: () => { tutStep = i; renderTutorial(); document.getElementById('tutTitle').focus(); },
            }))
        );
        document.getElementById('tutPrev').disabled = tutStep === 0;
        document.getElementById('tutNext').textContent = tutStep === TUTORIAL_STEPS.length - 1 ? 'إنهاء الجولة' : 'التالي';
    }

    function gotoTutStep(delta) {
        const n = tutStep + delta;
        if (n >= 0 && n < TUTORIAL_STEPS.length) { tutStep = n; renderTutorial(); document.getElementById('tutTitle').focus(); }
        else if (n >= TUTORIAL_STEPS.length) closeTutorial();
    }

    function openTutorial() {
        tutStep = 0;
        renderTutorial();
        const dlg = document.getElementById('onboarding');
        if (!dlg.open) dlg.showModal();
    }

    function closeTutorial() {
        const dlg = document.getElementById('onboarding');
        if (dlg.open) dlg.close();
        C.safeStorageSet(C.STORAGE_KEYS.TUTORIAL, '1');
    }

    function bindTutorial() {
        const dlg = document.getElementById('onboarding');
        document.getElementById('btnTutorial').addEventListener('click', e => { e.preventDefault(); openTutorial(); });
        document.getElementById('tutorialSkip').addEventListener('click', closeTutorial);
        document.getElementById('tutFinish').addEventListener('click', closeTutorial);
        document.getElementById('tutPrev').addEventListener('click', () => gotoTutStep(-1));
        document.getElementById('tutNext').addEventListener('click', () => gotoTutStep(1));
        dlg.addEventListener('close', () => C.safeStorageSet(C.STORAGE_KEYS.TUTORIAL, '1'));
        dlg.addEventListener('keydown', e => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                gotoTutStep(e.key === 'ArrowLeft' ? 1 : -1);
            }
        });

        const card = dlg.querySelector('.onboarding-card');
        let sx = null;
        card.addEventListener('pointerdown', e => { sx = e.target.closest('button, a') ? null : e.clientX; });
        card.addEventListener('pointerup', e => {
            if (sx == null) return;
            const dx = e.clientX - sx;
            sx = null;
            if (Math.abs(dx) < 45) return;
            gotoTutStep(dx < 0 ? 1 : -1);
        });
    }

    /* ---------- ربط الأحداث والتشغيل ---------- */
    function updateSearchClear() {
        const btn = document.getElementById('searchClear');
        if (btn) btn.classList.toggle('show', !!document.getElementById('searchBox').value);
    }

    function bindGlobalEvents() {
        const searchBox = document.getElementById('searchBox');
        let searchTimer = null;
        searchBox.addEventListener('input', () => {
            updateSearchClear();
            clearTimeout(searchTimer);
            searchTimer = setTimeout(applyAll, 90);
        });

        const searchClear = document.getElementById('searchClear');
        if (searchClear) searchClear.addEventListener('click', () => {
            searchBox.value = '';
            updateSearchClear();
            applyAll();
            searchBox.focus();
        });

        const clearAllBtn = document.getElementById('btnClearFilters');
        if (clearAllBtn) clearAllBtn.addEventListener('click', () => {
            searchBox.value = '';
            updateSearchClear();
            state.columnFilters = {};
            state.settings.favoritesOnly = false;
            C.saveSettings(state.settings);
            renderHeader();
            applyAll();
        });

        document.getElementById('btnTheme').addEventListener('click', () => {
            const currentEff = C.resolveTheme(state.settings.theme);
            setTheme(currentEff === 'dark' ? 'light' : 'dark');
        });
        document.getElementById('btnExportExcel').addEventListener('click', exportToExcel);
        document.getElementById('btnSettings').addEventListener('click', openSettings);

        const drawer = document.getElementById('settingsDrawer');
        const detail = document.getElementById('detailModal');
        const onboarding = document.getElementById('onboarding');
        [drawer, detail, onboarding].forEach(installDialogDismissFallback);

        document.getElementById('drawerClose').addEventListener('click', () => drawer.close());
        drawer.addEventListener('close', () => {
            document.getElementById('btnSettings').setAttribute('aria-expanded', 'false');
        });
        document.getElementById('detailClose').addEventListener('click', () => detail.close());
        const detailPrint = document.getElementById('detailPrint');
        if (detailPrint) detailPrint.addEventListener('click', () => {
            const printArea = document.getElementById('printArea');
            if (printArea) {
                const titleText = document.getElementById('detailTitle').textContent;
                const gridClone = document.getElementById('detailBody').cloneNode(true);
                printArea.replaceChildren(
                    el('div', { className: 'print-header' }, el('h1', { text: titleText })),
                    gridClone
                );
            }
            window.print();
        });

        document.addEventListener('click', e => {
            if (openMenu && !openMenu.contains(e.target) && !e.target.closest('.filter-btn')) {
                closeFilterMenu();
            }
        });
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && openMenu) closeFilterMenu();
        });
        const tableContainer = document.querySelector('.table-container');
        if (tableContainer) tableContainer.addEventListener('scroll', closeFilterMenu, { passive: true });

        bindSettingsControls();
        bindTutorial();
    }

    async function init() {
        C.initSharedHeader();
        state.settings = C.loadSettings();
        state.sort = parseDefaultSort(state.settings.defaultSort);
        state.favorites = C.loadFavorites();
        applySettingsToDom();
        C.initThemeSync(eff => {
            state.settings = C.loadSettings();
            syncThemeControls(eff);
        });
        bindGlobalEvents();

        const urlQuery = typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('q')
            : '';
        document.getElementById('searchBox').value = urlQuery || '';
        updateSearchClear();

        try {
            const { meta, surahs } = await C.fetchQuranData();
            state.meta = meta;
            const metaEl = document.getElementById('settingsMeta');
            if (metaEl && meta.schemaVersion) {
                metaEl.textContent = `الإصدار ${meta.schemaVersion} · ${meta.riwayah || ''}`.trim();
            }
            state.surahs = indexSurahs(surahs);
            renderHeader();
            rebuildAllRows();
            runProgress(() => {
                applyAll();
                if (window.location.hash === '#settings') document.getElementById('btnSettings').click();
                else if (!C.safeStorageGet(C.STORAGE_KEYS.TUTORIAL) || window.location.hash === '#tutorial') openTutorial();
            });
        } catch (err) {
            const msg = err && err.message ? err.message : 'تعذّر تحميل البيانات';
            document.getElementById('tableBody').replaceChildren(
                el('tr', { className: 'empty-row' },
                    el('td', { colspan: '12' },
                        `⚠️ ${msg} `,
                        el('br'),
                        el('small', { text: 'افتح الصفحة عبر خادم محلي (Live Server) لتفعيل تحميل JSON.' })
                    )
                )
            );
        }
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', init);
        C.registerServiceWorker();
    }

    return {
        indexSurahs,
        searchData,
        filterData,
        compareValues,
        sortData,
        parseDefaultSort,
        extractRowValues,
    };
}));
