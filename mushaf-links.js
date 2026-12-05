window.MushafLinks = (() => {
    const C = window.QuranCore;
    function href(surah, field, item = '', verse, occurrence, from) {
        const targets = window.mushafLocations?.[surah]?.[field]?.[item];
        if (!targets?.length && !verse) return null;
        return C.pageHref('mushaf.html', { s: surah, v: verse || targets[0][0], field, item, o: occurrence, from });
    }
    function textLinks(surah, column, text) {
        const parts = [];
        let offset = 0;
        for (const word of C.getColumnTokens(surah, column)) {
            const start = text.indexOf(word, offset);
            if (start < 0) continue;
            parts.push(text.slice(offset, start));
            const url = href(surah.number, column.key, word);
            parts.push(url ? C.el('a', { href: url, text: word, className: 'mushaf-link' }) : word);
            offset = start + word.length;
        }
        parts.push(text.slice(offset));
        return parts;
    }
    const linksEnabled = C.loadSettings().mushafLinks;
    function cell(surah, column, text, enabled = linksEnabled) {
        if (!enabled) return [text];
        const field = column.key;
        const surahLetters = window.mushafLocations?.[surah.number]?.uniqueLetters;
        if ((field === 'uniqueLetters' || field === 'missingLetters') && surahLetters && surah[field] != null) {
            return [C.el('a', {
                href: C.pageHref('methodology.html#alphabetAudit', { s: surah.number }),
                text, className: 'mushaf-link', title: 'شواهد حروف السورة',
            })];
        }
        const entries = window.mushafLocations?.[surah.number]?.[column.key];
        if (!entries || surah[column.key] == null || surah[column.key] === C.PLACEHOLDER) return [text];
        if (['mostFrequentWord', 'longestWord', 'shortestWord', 'mostFrequentLetter', 'mostCommonEndLetter', 'uniqueEndLetters', 'mostCommonLastWord', 'startPhrase1', 'endPhrase1'].includes(column.key)) {
            return textLinks(surah, column, text);
        }
        const separator = column.verse ? ' | ' : '، ';
        const items = column.key === 'sajdahs' ? [text] : text.split(separator);
        return items.flatMap((item, i) => {
            const key = column.key === 'sajdahs' ? '' : item.split(' (')[0];
            const url = href(surah.number, column.key, key);
            return [i ? separator : '', url ? C.el('a', { href: url, text: item, className: 'mushaf-link' }) : item];
        });
    }
    function occurrences(surah, field, item) {
        const targets = window.mushafLocations?.[surah]?.[field]?.[item] || [];
        // حم عسق forms one opening, spread over two numbered verses.
        return field === 'disconnectedLetters' ? Number(targets.length > 0) : targets.length;
    }
    return { href, cell, occurrences };
})();
