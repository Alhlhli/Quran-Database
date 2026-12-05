/* =====================================================================
   صفحة تحليل الحروف والتشكيل (letters.js)
   ===================================================================== */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./core.js'));
    } else {
        root.QuranLetters = factory(root.QuranCore);
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
    'use strict';

    const { el, formatNumber, pageHref } = C;
    const { ARABIC_ALPHABET } = C;
    let SURAHS = [];
    let selectedLetter = 'ف';

    function parseMissingLettersList(str) {
        const m = /\(([^)]+)\)/.exec(String(str || ''));
        return m ? m[1].trim().split(/\s+/).filter(Boolean) : [];
    }

    function surahsMissingLetter(surahs, letter) {
        return surahs.filter(s => parseMissingLettersList(s.missingLetters).includes(letter));
    }

    function renderSummary(surahs) {
        const sum = k => surahs.reduce((a, s) => a + (Number(s[k]) || 0), 0);
        C.renderStatCards(document.getElementById('lettersSummary'), [
            ['fa-braille', formatNumber(sum('dotCount')), 'إجمالي النقاط'],
            ['fa-circle-stop', formatNumber(sum('stopMarks')), 'علامات الوقف'],
            ['fa-quran', formatNumber(sum('fatha')), 'الفتحات'],
            ['fa-quran', formatNumber(sum('kasra')), 'الكسرات'],
            ['fa-quran', formatNumber(sum('damma')), 'الضمات'],
            ['fa-quran', formatNumber(sum('sukoon')), 'السكون'],
            ['fa-quran', formatNumber(sum('shadda')), 'الشدّات'],
            ['fa-wave-square', formatNumber(sum('madd')), 'المدود'],
            ['fa-pen-nib', formatNumber(sum('daggerAlif')), 'الألف الخنجرية'],
        ]);
    }

    function renderMissingResult() {
        const matches = surahsMissingLetter(SURAHS, selectedLetter);
        document.getElementById('missingBadge').textContent = `خالية من «${selectedLetter}»: ${matches.length} سورة`;
        const box = document.getElementById('missingSurahsList');
        if (!matches.length) {
            box.replaceChildren(el('span', { className: 'setting-hint', text: `لا تسجّل القوائم المتاحة غياب حرف «${selectedLetter}» عن أي سورة.` }));
            return;
        }
        box.replaceChildren(...matches.map(s =>
            el('a', {
                className: 'chip-link',
                href: pageHref('methodology.html#alphabetAudit', { s: s.number }),
                text: `${s.number}. ${s.name} (${s.uniqueLetters ?? C.PLACEHOLDER}/28)`,
            })
        ));
    }

    function renderLetterPicker() {
        const picker = document.getElementById('letterPicker');
        picker.replaceChildren(...ARABIC_ALPHABET.map(ch => {
            const cnt = surahsMissingLetter(SURAHS, ch).length;
            const btn = el('button', {
                type: 'button',
                className: `letter-btn${ch === selectedLetter ? ' active' : ''}`,
                onclick: () => {
                    selectedLetter = ch;
                    renderLetterPicker();
                    renderMissingResult();
                },
            }, ch, el('small', { text: `(${cnt})` }));
            return btn;
        }));
    }

    function renderIncompleteSurahs() {
        const inc = SURAHS.filter(s => s.uniqueLetters != null && s.uniqueLetters < 28)
            .sort((a, b) => a.uniqueLetters - b.uniqueLetters || a.number - b.number);
        document.getElementById('incompleteBadge').textContent = `${inc.length} سورة`;
        document.getElementById('incompleteGrid').replaceChildren(...inc.map(s => {
            const missing = parseMissingLettersList(s.missingLetters);
            return el('article', { className: 'data-card' },
                el('div', { className: 'data-card-head' },
                    el('h3', { className: 'data-card-title', text: `${s.number}. سورة ${s.name}` }),
                    el('span', { className: 'data-card-badge', text: `${s.uniqueLetters} / 28 حرفًا` })
                ),
                el('div', { className: 'chip-list' },
                    ...missing.map(l => el('button', {
                        type: 'button',
                        className: 'chip-link',
                        text: `ناقص: ${l}`,
                        onclick: () => {
                            selectedLetter = l;
                            renderLetterPicker();
                            renderMissingResult();
                        },
                    })),
                    el('a', { className: 'chip-link active', href: pageHref('methodology.html#alphabetAudit', { s: s.number }), text: 'تفاصيل' })
                )
            );
        }));
    }

    async function init() {
        C.bindPageThemeButton(document.getElementById('btnThemePage'));
        try {
            const { surahs } = await C.fetchQuranData();
            SURAHS = surahs;
            renderSummary(SURAHS);
            renderLetterPicker();
            renderMissingResult();
            renderIncompleteSurahs();
        } catch (_) {
            const main = document.getElementById('main-content');
            if (main) main.replaceChildren(el('p', { style: 'padding:20px;color:var(--text-muted);text-align:center;', text: '⚠️ تعذّر تحميل البيانات.' }));
        }
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', init);
        C.registerServiceWorker();
    }

    return { parseMissingLettersList, surahsMissingLetter };
}));
