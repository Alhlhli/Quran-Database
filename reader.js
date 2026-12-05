document.addEventListener('DOMContentLoaded', () => {
    const C = window.QuranCore;
    const byId = id => document.getElementById(id);
    const surahSelect = byId('readingSurah');
    const verseSelect = byId('readingVerse');
    const versesList = byId('readingVerses');
    const previous = byId('readingPrevious');
    const next = byId('readingNext');
    const reciterSelect = byId('readingReciter');
    const audio = byId('readingAudio');
    const play = byId('playReadingVerse');
    const status = byId('readingAudioStatus');
    const reciters = new Map([
        [5, 'هاني الرفاعي'],
        [7, 'مشاري راشد العفاسي'],
        [6, 'محمود خليل الحصري'],
        [9, 'محمد صديق المنشاوي'],
        [4, 'أبو بكر الشاطري'],
        [13, 'سعد الغامدي'],
        [10, 'سعود الشريم'],
        [3, 'عبد الرحمن السديس'],
    ]);
    const reciterKey = 'quranReadingReciter';
    const surahNames = new Map(C.normalizeData(window.__QURAN_DATA__).map(row => [row.number, row.name]));
    const texts = new Map();
    for (const [surah, , , text] of window.QuranOrderBank) {
        if (!texts.has(surah)) texts.set(surah, []);
        texts.get(surah).push(text);
    }

    let surah;
    let verse;
    let activeVerse;
    let pending;
    let startTime;
    const params = new URLSearchParams(location.search);
    const suppliedReciter = Number(/^precision_(d+)$/.exec(params.get('r') || '')?.[1]);
    const lastReciter = Number(C.safeStorageGet(reciterKey));
    const initialReciter = reciters.has(suppliedReciter) ? suppliedReciter : reciters.has(lastReciter) ? lastReciter : 5;
    reciterSelect.replaceChildren(...Array.from(reciters, ([value, text]) => C.el('option', { value, text })));
    reciterSelect.value = String(initialReciter);
    surahSelect.replaceChildren(...Array.from(surahNames, ([value, text]) => C.el('option', { value, text })));

    const number = n => n.toLocaleString('ar-EG');

    function syncLinks() {
        byId('returnToMushaf').href = C.pageHref('mushaf.html', { s: surah, v: verse });
        const reciter = reciterSelect.value;
        const url = new URL('https://alhlhli.github.io/Quran-Player/');
        url.search = new URLSearchParams({ r: 'precision_' + reciter, m: 'm_prec_' + reciter, s: surah, a: verse });
        byId('openExternalReader').href = url.href;
    }

    function updateAudioStatus() {
        play.disabled = !navigator.onLine || Boolean(pending);
        status.textContent = navigator.onLine ? '' : 'يتطلّب تشغيل التلاوة اتصالًا بالإنترنت.';
    }

    function clearAudio() {
        pending?.abort();
        pending = undefined;
        startTime = undefined;
        if (audio.hasAttribute('src')) {
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
        }
        audio.hidden = true;
        updateAudioStatus();
    }

    function show(requestedSurah, requestedVerse, remember = true) {
        const nextSurah = texts.has(requestedSurah) ? requestedSurah : 1;
        const verses = texts.get(nextSurah);
        const nextVerse = Number.isInteger(requestedVerse) && verses[requestedVerse - 1] ? requestedVerse : 1;
        if (nextSurah !== surah) {
            activeVerse = undefined;
            surahSelect.value = String(nextSurah);
            verseSelect.replaceChildren(...verses.map((_, i) => C.el('option', { value: i + 1, text: number(i + 1) })));
            const fragment = document.createDocumentFragment();
            for (const [i, text] of verses.entries()) {
                const button = C.el('button', { type: 'button', className: 'ayah-line', onClick: () => show(nextSurah, i + 1) },
                    C.el('bdi', { className: 'ayah-number', text: number(i + 1) }),
                    C.el('span', { className: 'ayah-text', text })
                );
                fragment.append(C.el('li', null, button));
            }
            versesList.replaceChildren(fragment);
        }
        clearAudio();
        surah = nextSurah;
        verse = nextVerse;
        verseSelect.value = String(verse);
        activeVerse?.removeAttribute('aria-current');
        activeVerse = versesList.children[verse - 1].firstElementChild;
        activeVerse.setAttribute('aria-current', 'location');
        byId('currentSurahName').textContent = 'سورة ' + surahNames.get(surah);
        byId('currentAyahLabel').textContent = 'الآية ' + number(verse);
        byId('currentAyahText').textContent = verses[verse - 1];
        previous.disabled = verse === 1;
        next.disabled = verse === verses.length;
        if (remember) history.replaceState(null, '', C.pageHref('reader.html', { s: surah, a: verse }));
        syncLinks();
    }

    async function playVerse() {
        if (!navigator.onLine || pending) return;
        const request = new AbortController();
        const reciter = reciterSelect.value;
        const chapter = surah;
        const key = chapter + ':' + verse;
        pending = request;
        updateAudioStatus();
        status.textContent = 'جارٍ تحميل التلاوة…';
        try {
            const response = await fetch(
                'https://api.quran.com/api/v4/chapter_recitations/' + reciter + '/' + chapter + '?segments=true',
                { signal: request.signal }
            );
            if (!response.ok) throw new Error('Audio data unavailable');
            const { audio_file: file } = await response.json();
            if (pending !== request) return;
            const timing = file?.timestamps?.find(item => item.verse_key === key);
            const url = new URL(file?.audio_url || '');
            if (url.protocol !== 'https:' || !Number.isFinite(timing?.timestamp_from)) {
                throw new Error('Verse timing unavailable');
            }
            startTime = timing.timestamp_from / 1000;
            audio.src = url.href;
            audio.currentTime = startTime;
            audio.hidden = false;
            await audio.play();
            if (pending === request) status.textContent = '';
        } catch (error) {
            if (pending !== request) return;
            status.textContent = error.name === 'NotAllowedError' ? 'اضغط زر التشغيل في مشغّل الصوت.' :
                'تعذّر تشغيل التلاوة. يمكنك فتح الموضع في مشغّل القرآن.';
        } finally {
            if (pending === request) {
                pending = undefined;
                play.disabled = !navigator.onLine;
            }
        }
    }

    audio.addEventListener('loadedmetadata', () => {
        if (startTime !== undefined && audio.currentTime < startTime) audio.currentTime = startTime;
    });
    audio.addEventListener('error', () => {
        if (audio.hasAttribute('src')) status.textContent = 'تعذّر تحميل الصوت. يمكنك فتح الموضع في مشغّل القرآن.';
    });
    audio.addEventListener('playing', () => { status.textContent = ''; });
    window.addEventListener('online', updateAudioStatus);
    window.addEventListener('offline', clearAudio);
    surahSelect.addEventListener('change', () => show(Number(surahSelect.value), 1));
    verseSelect.addEventListener('change', () => show(surah, Number(verseSelect.value)));
    previous.addEventListener('click', () => show(surah, verse - 1));
    next.addEventListener('click', () => show(surah, verse + 1));
    reciterSelect.addEventListener('change', () => {
        clearAudio();
        C.safeStorageSet(reciterKey, reciterSelect.value);
        syncLinks();
    });
    play.addEventListener('click', playVerse);
    show(Number(params.get('s')), Number(params.get('a') || params.get('v')), false);
    C.bindPageThemeButton(byId('btnThemePage'), syncLinks);
});
