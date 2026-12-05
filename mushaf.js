document.addEventListener('DOMContentLoaded', () => {
    const C = window.QuranCore;
    const { pages, versePages, surahs } = window.mushafData;
    const article = document.getElementById('mushafPage');
    const letterPreview = document.getElementById('readerLetter');
    const status = document.getElementById('readerStatus');
    const input = document.getElementById('pageNumber');
    const select = document.getElementById('readerSurah');
    const targetsNav = document.getElementById('readerTargets');
    const previous = document.getElementById('previousPage');
    const next = document.getElementById('nextPage');
    const fonts = new Map();
    let renderId = 0;
    let firstPage = 1;
    const settings = C.loadSettings();
    const desktop = matchMedia("(min-width: 980px)");
    const showSpread = () => desktop.matches && settings.mushafLayout === 'auto';
    article.classList.toggle('single-page', settings.mushafLayout === 'single');
    article.style.setProperty('--mushaf-scale', settings.mushafScale / 100);
    document.getElementById('readerSettings').href = C.pageHref('index.html#settings');
    C.bindPageThemeButton(document.getElementById('btnThemePage'));
    select.replaceChildren(...surahs.map(([number, name]) => C.el('option', { value: number, text: name })));

    function loadFont(name) {
        if (!fonts.has(name)) {
            const suffix = name === 'QCF4_QBSML' ? '' : '_W';
            const font = new FontFace(name, 'url("vendor/qcf4/' + name + suffix + '.woff2")');
            fonts.set(name, font.load().then(loaded => document.fonts.add(loaded)).catch(() => {
                fonts.delete(name);
                return null;
            }));
        }
        return fonts.get(name);
    }
    function renderBismillah(glyph, text) {
        const form = window.mushafBismillah[glyph.codePointAt(0).toString(16).toUpperCase()];
        if (!form) return C.el('span', { className: 'mushaf-bismillah-text', text });
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 ' + form.w + ' ' + form.h);
        svg.setAttribute('class', 'mushaf-bismillah');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', text);
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', form.d);
        svg.append(path);
        return svg;
    }
    async function render() {
        const current = ++renderId;
        const params = new URLSearchParams(location.search);
        const surah = Number(params.get('s'));
        const verse = Number(params.get('v'));
        const field = params.get('field');
        const item = params.get('item') || '';
        const from = params.get('from') === 'entities' ? 'entities' : undefined;
        const key = versePages[surah + ':' + verse] ? surah + ':' + verse : '';
        const targets = window.mushafLocations?.[surah]?.[field]?.[item] || [];
        const chosen = Number(params.get('o')) - 1;
        const active = targets[chosen]?.[0] === verse ? chosen : targets.findIndex(target => target[0] === verse);
        const positions = targets[active]?.[1] || [];
        const letterOffset = targets[active]?.[3];
        const verseWordCount = targets[active]?.[4];
        const searchStart = Number(params.get('w'));
        const searchEnd = Number(params.get('endWord'));
        const searchPage = Number(params.get('matchPage'));
        const pageNumber = (key && searchStart > 0 && pages[searchPage - 1] ? searchPage : 0) || targets[active]?.[2] || versePages[key] || versePages[surah + ':1'] ||
            Math.max(1, Math.min(pages.length, Math.trunc(Number(params.get('p'))) || 1));
        firstPage = showSpread() ? pageNumber - (pageNumber - 1) % 2 : pageNumber;
        const displayed = pages.slice(firstPage - 1, firstPage - 1 + (showSpread() ? 2 : 1));
        const [firstSurah] = pages[pageNumber - 1];
        input.value = pageNumber;
        select.value = surah && versePages[surah + ':1'] ? surah : firstSurah;
        previous.disabled = firstPage === 1;
        next.disabled = firstPage + displayed.length > pages.length;
        const countsByVerse = new Map();
        const occurrenceInVerse = new Map();
        targets.forEach(([v]) => countsByVerse.set(v, (countsByVerse.get(v) || 0) + 1));
        const occurrences = targets.map(([v], i) => {
            const ordinal = (occurrenceInVerse.get(v) || 0) + 1;
            occurrenceInVerse.set(v, ordinal);
            const text = 'الآية ' + v.toLocaleString('ar-EG') + (countsByVerse.get(v) > 1 ?
                ' · الموضع ' + ordinal.toLocaleString('ar-EG') : '');
            return { v, text, index: i + 1 };
        });
        if (occurrences.length > 8) {
            const picker = C.el('select', { id: 'readerOccurrence', className: 'select-input' },
                ...occurrences.map(({ index, text }) => C.el('option', {
                    value: index, text, selected: index === active + 1,
                })));
            picker.addEventListener('change', () => {
                const { v, index } = occurrences[Number(picker.value) - 1];
                go({ s: surah, v, field, item, o: index, from });
            });
            targetsNav.replaceChildren(C.el('label', { for: 'readerOccurrence',
                text: 'المواضع (' + occurrences.length.toLocaleString('ar-EG') + ')' }), picker);
        } else {
            targetsNav.replaceChildren(...(occurrences.length > 1 ? occurrences.map(({ v, text, index }) =>
                C.el('a', { className: 'btn-mini', href: MushafLinks.href(surah, field, item, v, index, from), 'aria-current': index === active + 1 ? 'location' : null, text })) : []));
        }
        const steps = document.getElementById('readerSteps');
        const journey = from ? surahs.flatMap(([s]) =>
            (window.mushafLocations?.[s]?.[field]?.[item] || []).map(([v], i) => ({ s, v, o: i + 1 }))) :
            Number.isInteger(verseWordCount) ?
                Object.entries(window.mushafLocations[surah][field]).flatMap(([text, refs]) =>
                    refs.map(([v], i) => ({ s: surah, v, o: i + 1, item: text }))).sort((a, b) => a.v - b.v) :
                occurrences.map(({ v, index }) => ({ s: surah, v, o: index }));
        const cursor = journey.findIndex(target => target.s === surah && target.o === active + 1 &&
            (target.item === undefined || target.item === item));
        const panel = document.getElementById('readerLocations');
        panel.hidden = journey.length < 2 || cursor < 0;
        const move = (delta, label) => {
            const target = journey[cursor + delta];
            return C.el('button', {
                type: 'button', className: 'btn-mini', text: label, disabled: !target,
                onClick: () => go({ field, item, from, ...target }),
            });
        };
        steps.replaceChildren(...(panel.hidden ? [] : [
            move(-1, 'الموضع السابق'),
            C.el('span', { className: 'reader-progress', role: 'status',
                text: (cursor + 1).toLocaleString('ar-EG') + ' / ' + journey.length.toLocaleString('ar-EG') + (from ? ' في المصحف' : ' في السورة') }),
            move(1, 'الموضع التالي'),
        ]));
        status.textContent = (displayed.length === 2 ? 'الصفحتان ' + firstPage.toLocaleString('ar-EG') + ' و' + (firstPage + 1).toLocaleString('ar-EG') : 'الصفحة ' + pageNumber.toLocaleString('ar-EG')) +
            (key ? ' · ' + surahs[surah - 1][1] + ' · الآية ' + verse.toLocaleString('ar-EG') : '') +
            (Number.isInteger(verseWordCount) ? ' · ' + verseWordCount.toLocaleString('ar-EG') + ' كلمة' : '');
        article.setAttribute('aria-busy', 'true');
        const needed = [...new Set(displayed.flatMap(([, lines]) => lines.flat().map(word => word[1])))];
        const loaded = await Promise.all(needed.map(loadFont));
        if (current !== renderId) return;
        const available = new Set(needed.filter((_, i) => loaded[i]));
        article.replaceChildren(...displayed.map(([, lines], index) => C.el('section', {
            className: 'mushaf-leaf', dataset: { page: firstPage + index },
        }, ...lines.map(line => C.el('div', { className: 'mushaf-line' },
            ...line.map(([glyph, font, text, type, verseKey, position]) => {
                if (type === 'bismillah') return renderBismillah(glyph, text);
                const marked = key && key === verseKey && (searchStart > 0 ? position >= searchStart && position <= searchEnd : (!positions.length || positions.includes(position)));
                const span = C.el('span', {
                    className: 'mushaf-glyph' + (marked ? ' is-target' : ''),
                    dataset: { type, position: position ?? "" }, title: text, 'aria-label': text,
                    text: available.has(font) ? glyph : text + ' ',
                });
                if (available.has(font)) span.style.fontFamily = font;
                return span;
            }))), C.el('div', { className: 'mushaf-folio', text: (firstPage + index).toLocaleString('ar-EG') }))));
        for (const line of article.querySelectorAll('.mushaf-line')) {
            const width = [...line.children].reduce((sum, glyph) => sum + glyph.getBoundingClientRect().width, 0);
            if (width > line.clientWidth) line.style.setProperty('--glyph-scale', line.clientWidth / width);
        }
        const targetWord = article.querySelector('.is-target')?.title;
        letterPreview.replaceChildren();
        letterPreview.hidden = true;
        if (targetWord && Number.isInteger(letterOffset)) {
            const word = Array.from(targetWord.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
                .normalize('NFC').replace(/[ـ]/g, '').replace(/[^\p{L}]/gu, '').replace(/ٱ/g, 'ا').replace(/ءا/g, 'آ'));
            const written = word[letterOffset];
            const alphabetField = field === 'uniqueLetters' || field === 'uniqueEndLetters';
            if ((alphabetField ? C.alphabetLetter(written) : written) === item) {
                letterPreview.append('الحرف في الكلمة: ', C.el('span', { dir: 'rtl', className: 'reader-letter-word' },
                    word.slice(0, letterOffset).join(''),
                    C.el('mark', { text: written, dataset: { offset: letterOffset } }),
                    word.slice(letterOffset + 1).join('')),
                    written === item ? '' : ' · محسوب ضمن «' + item + '»');
                letterPreview.hidden = false;
            }
        }
        article.setAttribute('aria-busy', 'false');
        article.querySelector('.is-target')?.scrollIntoView({ block: 'center' });
    }
    function go(query) {
        history.pushState(null, '', C.pageHref('mushaf.html', query));
        render();
    }
    targetsNav.addEventListener('click', event => {
        const link = event.target.closest('a');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        go(Object.fromEntries(new URL(link.href).searchParams));
    });
    select.addEventListener('change', () => go({ s: select.value }));
    input.addEventListener('change', () => go({ p: input.value }));
    function flip(direction) {
        const step = showSpread() ? 2 : 1;
        go({ p: Math.min(pages.length, Math.max(1, firstPage + direction * step)) });
    }
    previous.addEventListener('click', () => flip(-1));
    next.addEventListener('click', () => flip(1));
    desktop.addEventListener('change', render);
    document.addEventListener('keydown', event => {
        if (event.target.closest('input, select, textarea, dialog, [contenteditable]') ||
            event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const direction = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
        if (!direction) return;
        event.preventDefault();
        flip(direction);
    });
    window.addEventListener('popstate', render);
    render();
});
