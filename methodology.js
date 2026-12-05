document.addEventListener('DOMContentLoaded', () => {
    const C = window.QuranCore;
    C.bindPageThemeButton(document.getElementById('btnThemePage'));

    const list = document.getElementById('fieldMethods');
    const search = document.getElementById('fieldSearch');
    const count = document.getElementById('fieldCount');
    const fields = C.COLUMNS.filter(col => col.note);
    const evidenceLinks = { prophets: '#prophetEvidence', numbers: '#numberEvidence', colors: '#colorEvidence', animals: '#animalEvidence',
        mostCommonLastWord: '#boundaryAudit', startPhrase1: '#boundaryAudit', endPhrase1: '#boundaryAudit',
        mostFrequentWord: '#wordAudit', longestWord: '#wordAudit', shortestWord: '#wordAudit',
        mostFrequentLetter: '#letterAudit', mostCommonEndLetter: '#letterAudit',
        uniqueLetters: '#alphabetAudit', missingLetters: '#alphabetAudit', uniqueEndLetters: '#alphabetAudit',
        longestVerse: '#verseLengthAudit', shortestVerse: '#verseLengthAudit',
    };
    function render() {
        const query = C.normalizeArabic(search.value.trim());
        const matches = fields.filter(col => C.normalizeArabic(col.label + ' ' + col.note).includes(query));
        count.textContent = matches.length ? matches.length.toLocaleString('ar') + ' من ' +
            fields.length.toLocaleString('ar') : 'لا توجد حقول مطابقة';
        list.replaceChildren(...matches.map(col => C.el('section', { className: 'guide-card', id: 'field-' + col.key },
            C.el('h2', null, C.iconEl(col.icon), col.label),
            C.el('p', { text: col.note }),
            evidenceLinks[col.key] ? C.el('a', { href: evidenceLinks[col.key], text: 'عرض الشواهد بحسب السورة' }) : null
        )));
    }
    function bindSurahSelect(id, rows, show, initialSurah) {
        const select = document.getElementById(id);
        select.replaceChildren(...rows.map(row => C.el('option', {
            value: row.number, text: row.number.toLocaleString('ar') + ' · ' + row.surah
        })));
        if (rows.some(row => String(row.number) === initialSurah)) select.value = initialSurah;
        const update = () => show(rows[select.selectedIndex]);
        select.addEventListener('change', update);
        update();
    }
    bindSurahSelect('prophetSurah', window.prophetWitnesses, row => {
        const entries = Object.entries(row.names);
        document.getElementById('prophetVerses').replaceChildren(...(entries.length ?
            entries.flatMap(([name, verse], i) => [i ? '، ' : '', name + ' (', verseLink(row, 'prophets', name, verse), ')']) :
            [C.PLACEHOLDER]));
    });
    bindSurahSelect('numberSurah', window.numberWitnesses, row => {
        const items = Object.entries(row.numbers).map(([label, witness]) =>
            C.el('li', null, label + ' — «' + witness.text + '» (',
                verseLink(row, 'numbers', label, witness.verse), ')'));
        document.getElementById('numberVerses').replaceChildren(...(items.length ? items :
            [C.el('li', { text: C.PLACEHOLDER })]));
    });
    function verseLink(row, field, label, verse, repeatIndex = 0) {
        const targets = window.mushafLocations?.[row.number]?.[field]?.[label] || [];
        const matching = targets.flatMap(([v], i) => v === verse ? [i + 1] : []);
        return C.el('a', {
            className: 'mushaf-link', href: MushafLinks.href(row.number, field, label, verse, matching[repeatIndex]),
            text: 'الآية ' + verse.toLocaleString('ar-EG'),
        });
    }
    function bindWordWitnesses(id, rows, field, emptyText) {
        bindSurahSelect(id + 'Surah', rows, row => {
            const items = Object.entries(row[field]).flatMap(([label, witnesses]) => {
                const seenPerVerse = new Map();
                return witnesses.map(({ text, verse }) => {
                    const repeatIndex = seenPerVerse.get(verse) || 0;
                    seenPerVerse.set(verse, repeatIndex + 1);
                    return C.el('li', null, label + ' — «' + text + '» (',
                        verseLink(row, field, label, verse, repeatIndex), ')');
                });
            });
            document.getElementById(id + 'Verses').replaceChildren(...(items.length ? items :
                [C.el('li', { text: emptyText })]));
        });
    }
    bindWordWitnesses('color', window.colorWitnesses, 'colors', C.PLACEHOLDER);
    bindWordWitnesses('animal', window.animalWitnesses, 'animals', C.PLACEHOLDER);
    function bindRankedWitnesses(id, fields, groupVerses = false, initialSurah) {
        bindSurahSelect(id + 'Surah', window.prophetWitnesses, row => {
            const sections = fields.map(field => {
                const entries = Object.entries(window.mushafLocations[row.number]?.[field] || {});
                return C.el('section', { dataset: { field } },
                    C.el('h3', { text: C.COLUMN_BY_KEY[field].label }),
                    id === 'alphabet' ? C.el('p', {
                        className: 'alphabet-total', dataset: { count: entries.length },
                        text: entries.length.toLocaleString('ar-EG') + ' حرفًا',
                    }) : null,
                    entries.length ? C.el('ul', null, ...entries.map(([term, refs]) => {
                        const isLength = field === 'longestWord' || field === 'shortestWord';
                        const isVerseLength = field === 'longestVerse' || field === 'shortestVerse';
                        const count = isVerseLength ? refs[0][4] : isLength ? Array.from(term).length : refs.length;
                        const unit = isVerseLength ? ' · عدد الكلمات ' : isLength ? ' · طول الكلمة ' : ' · مرات الورود ';
                        const seenByVerse = new Map();
                        const verseGroups = new Map();
                        if (groupVerses) refs.forEach(([verse], index) => {
                            if (!verseGroups.has(verse)) verseGroups.set(verse, { index, count: 0 });
                            verseGroups.get(verse).count++;
                        });
                        const links = groupVerses ?
                            [...verseGroups].map(([verse, { index, count }]) => ({ verse, index, count })) :
                            refs.map(([verse], index) => ({ verse, index }));
                        return C.el('li', { dataset: { term, count } },
                            C.el('strong', { text: id === 'alphabet' ? term : term + unit + count.toLocaleString('ar-EG') }),
                            ' · ', ...links.flatMap(({ verse, index, count }, linkIndex) => {
                                const ordinal = (seenByVerse.get(verse) || 0) + 1;
                                seenByVerse.set(verse, ordinal);
                                return [linkIndex ? '، ' : '', C.el('a', {
                                    className: 'mushaf-link',
                                    dataset: { count: count ?? 1 },
                                    href: MushafLinks.href(row.number, field, term, verse, index + 1),
                                    text: 'الآية ' + verse.toLocaleString('ar-EG') +
                                        (count > 1 ? ' (' + count.toLocaleString('ar-EG') + ' مواضع)' :
                                            ordinal > 1 ? ' (' + ordinal.toLocaleString('ar-EG') + ')' : ''),
                                })];
                            }));
                    })) : C.el('p', { text: C.PLACEHOLDER }));
            });
            if (id === 'alphabet') {
                const present = window.mushafLocations[row.number]?.uniqueLetters || {};
                const missing = C.ARABIC_ALPHABET.filter(letter => !present[letter]);
                sections.splice(1, 0, C.el('section', { dataset: { field: 'missingLetters' } },
                    C.el('h3', { text: C.COLUMN_BY_KEY.missingLetters.label }),
                    C.el('p', { dataset: { count: missing.length },
                        text: missing.length ? missing.length.toLocaleString('ar-EG') + ' · ' + missing.join('، ') : '٠ · جميع الحروف موجودة' })));
            }
            document.getElementById(id + 'Verses').replaceChildren(...sections);
        }, initialSurah);
    }
    bindRankedWitnesses('boundary', ['mostCommonLastWord', 'startPhrase1', 'endPhrase1']);
    bindRankedWitnesses('word', ['mostFrequentWord', 'longestWord', 'shortestWord']);
    bindRankedWitnesses('letter', ['mostFrequentLetter', 'mostCommonEndLetter'], true);
    bindRankedWitnesses('alphabet', ['uniqueLetters', 'uniqueEndLetters'], true,
        new URLSearchParams(location.search).get('s'));
    bindRankedWitnesses('verseLength', ['longestVerse', 'shortestVerse'], false,
        new URLSearchParams(location.search).get('s'));
    search.addEventListener('input', render);
    render();
});
