document.addEventListener('DOMContentLoaded', () => {
    const C = window.QuranCore;
    const dialog = document.getElementById('mushafSearch');
    const input = document.getElementById('mushafQuery');
    const results = document.getElementById('mushafSearchResults');
    const status = document.getElementById('mushafSearchStatus');
    const { pages, surahs, versePages } = window.mushafData;
    let index;
    const normalize = text => C.normalizeArabic(text).replace(/[^\p{Script=Arabic}\s]/gu, '').replace(/\s+/g, ' ');
    const arabicDigits = text => text.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));

    function buildIndex() {
        const verses = new Map();
        pages.forEach(([, lines], pageIndex) => {
            for (const line of lines) {
                for (const [, , text, type, key, position] of line) {
                    if (type !== 'word') continue;
                    if (!verses.has(key)) verses.set(key, []);
                    verses.get(key).push({ text, normalized: normalize(text), position, page: pageIndex + 1 });
                }
            }
        });
        return verses;
    }
    document.getElementById('openMushafSearch').addEventListener('click', () => dialog.showModal());
    document.getElementById('closeMushafSearch').addEventListener('click', () => dialog.close());
    document.getElementById('mushafSearchForm').addEventListener('submit', event => {
        event.preventDefault();
        index ||= buildIndex();
        const reference = arabicDigits(input.value.trim()).match(/^(\d{1,3})\s*[:：]\s*(\d{1,3})$/);
        const found = [];
        if (reference) {
            const key = Number(reference[1]) + ':' + Number(reference[2]);
            if (versePages[key]) found.push([key, index.get(key), null, null, null]);
        } else {
            const query = normalize(input.value).trim();
            if (query) {
                const terms = query.split(' ');
                for (const [key, words] of index) {
                    for (let i = 0; i <= words.length - terms.length; i++) {
                        if (terms.every((term, offset) => words[i + offset].normalized === term)) {
                            found.push([key, words, words[i].position, words[i + terms.length - 1].position, words[i].page]);
                        }
                    }
                }
            }
        }
        status.textContent = found.length ? 'عدد المواضع: ' + found.length.toLocaleString('ar-EG') : 'لا توجد نتائج مطابقة';
        const fragment = document.createDocumentFragment();
        let offset = 0;
        const more = C.el('button', { type: 'button', className: 'btn-mini', text: 'عرض المزيد' });
        function appendResults() {
            const end = Math.min(offset + 60, found.length);
            for (; offset < end; offset++) {
                const [key, words, w, endWord, page] = found[offset];
                const [s, v] = key.split(':').map(Number);
                const start = w ? words.findIndex(word => word.position === w) : 0;
                const excerpt = words.slice(Math.max(0, start - 4), Math.max(start + 8, 14)).map(word => word.text).join(' ');
                fragment.append(C.el('li', null, C.el('a', {
                    href: C.pageHref('mushaf.html', { s, v, w, endWord, matchPage: page }),
                    text: surahs[s - 1][1] + ' · ' + v.toLocaleString('ar-EG') + ' — ' + excerpt,
                })));
            }
            results.append(fragment);
            more.hidden = offset >= found.length;
        }
        more.addEventListener('click', appendResults);
        results.replaceChildren();
        dialog.querySelector('#moreMushafResults')?.remove();
        more.id = 'moreMushafResults';
        dialog.append(more);
        appendResults();
    });
});
