/* =====================================================================
   مسابقة قاعدة بيانات القرآن الكريم — محرّك توليد الأسئلة (quiz.js)
   جميع الأسئلة تُولَّد ديناميكيًا من quran-data.json + قوالب quiz/questions.json
   ===================================================================== */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./core.js'));
    } else {
        root.QuranQuiz = factory(root.QuranCore);
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
    'use strict';

    const Q = {
        surahs: [],
        config: null,
        quiz: [],
        history: [],
        index: 0,
        score: 0,
        correct: 0,
        level: 'مبتدئ',
        answered: false,
        muted: false,
        mode: 'classic',
        category: 'all',
        timerId: null,
        timeLeft: 15,
    };

    const rand = n => Math.floor(Math.random() * n);
    const pick = arr => arr[rand(arr.length)];
    function shuffle(arr) {
        const a = [...arr];
        for (let i = a.length - 1; i > 0; i--) {
            const j = rand(i + 1);
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }
    const sampleN = (arr, n) => shuffle(arr).slice(0, n);
    const num = n => (typeof n === 'number' ? C.formatNumber(n) : String(n));

    function buildFourOptions(correct, candidatePool, mapFn) {
        const distract = sampleN(candidatePool, 3);
        if (distract.length < 3) return null;
        const opts = shuffle([correct, ...distract]);
        return mapFn ? opts.map(mapFn) : opts;
    }

    /* ---------- بيانات مشتقّة ---------- */
    let ALL_PROPHETS = [];
    let PROPHET_SURAHS = {};

    function buildDerived(surahs = Q.surahs) {
        const set = new Set();
        PROPHET_SURAHS = {};
        for (const s of surahs) {
            for (const p of C.splitListItems(s.prophets)) {
                set.add(p);
                (PROPHET_SURAHS[p] = PROPHET_SURAHS[p] || []).push(s);
            }
        }
        ALL_PROPHETS = [...set];
    }

    /* ---------- مولّدات الأسئلة ---------- */
    const GEN = {
        type(t) {
            if (!Q.surahs.length) return null;
            const s = pick(Q.surahs);
            return {
                text: t.prompt.replace('{name}', s.name),
                options: ['مكية', 'مدنية'],
                answer: s.type,
                explanation: `سورة ${s.name} ${s.type}.`,
            };
        },

        field(t) {
            const pool = Q.surahs.filter(s => typeof s[t.field] === 'number');
            if (!pool.length) return null;
            const s = pick(pool);
            const correct = s[t.field];
            const others = [...new Set(pool.map(x => x[t.field]).filter(v => v !== correct))];
            const distract = sampleN(others, 3);
            if (distract.length < 3 && Number.isInteger(correct) && correct >= 0) {
                let candidate = 0;
                while (distract.length < 3) {
                    if (candidate !== correct && !distract.includes(candidate)) distract.push(candidate);
                    candidate++;
                }
            }
            if (distract.length < 3) return null;
            const opts = shuffle([correct, ...distract]).map(num);
            return {
                text: t.prompt.replace('{name}', s.name),
                options: opts,
                answer: num(correct),
                explanation: `${t.prompt.replace('{name}', 'سورة ' + s.name).replace('؟', '')} = ${num(correct)}${t.unit ? ' ' + t.unit : ''}.`,
            };
        },

        prefixCount(t) {
            const pool = Q.surahs
                .map(s => ({ surah: s, val: C.parseLeadingCount(s[t.field]) }))
                .filter(x => x.val !== null);
            if (!pool.length) return null;
            const chosen = pick(pool);
            const others = [...new Set(pool.map(x => x.val).filter(v => v !== chosen.val))];
            const options = buildFourOptions(chosen.val, others, num);
            if (!options) return null;
            return {
                text: t.prompt.replace('{name}', chosen.surah.name),
                options,
                answer: num(chosen.val),
                explanation: `في سورة ${chosen.surah.name}: ${chosen.surah[t.field]}${t.unit ? ' (' + t.unit + ')' : ''}.`,
            };
        },

        extreme(t) {
            const pool = Q.surahs.filter(s => typeof s[t.field] === 'number');
            if (pool.length < 4) return null;
            const vals = pool.map(s => s[t.field]);
            const extVal = t.mode === 'min' ? Math.min(...vals) : Math.max(...vals);
            const bestPool = pool.filter(s => s[t.field] === extVal);
            const nonExtPool = pool.filter(s => s[t.field] !== extVal);
            if (!bestPool.length) return null;
            const best = pick(bestPool);
            const options = buildFourOptions(best, nonExtPool, s => s.name);
            if (!options) return null;
            return {
                text: t.prompt,
                options,
                answer: best.name,
                explanation: `سورة ${best.name} (${num(best[t.field])}).`,
            };
        },

        whichByField(t) {
            const counts = {};
            for (const s of Q.surahs) {
                const v = s[t.field];
                if (typeof v === 'number') counts[v] = (counts[v] || 0) + 1;
            }
            const uniquePool = Q.surahs.filter(s => typeof s[t.field] === 'number' && counts[s[t.field]] === 1);
            if (!uniquePool.length) return null;
            const s = pick(uniquePool);
            const options = buildFourOptions(s, Q.surahs.filter(x => x.name !== s.name), x => x.name);
            if (!options) return null;
            return {
                text: t.prompt.replace('{value}', num(s[t.field])),
                options,
                answer: s.name,
                explanation: `سورة ${s.name}: ${num(s[t.field])}.`,
            };
        },

        prophetIn(t) {
            const pool = Q.surahs.filter(s => C.splitListItems(s.prophets).length > 0);
            if (!pool.length) return null;
            const s = pick(pool);
            const inSurah = C.splitListItems(s.prophets);
            const correct = pick(inSurah);
            const options = buildFourOptions(correct, ALL_PROPHETS.filter(p => !inSurah.includes(p)));
            if (!options) return null;
            return {
                text: t.prompt.replace('{name}', s.name),
                options,
                answer: correct,
                explanation: `ذُكِر ${correct} في سورة ${s.name}.`,
            };
        },

        prophetWhere(t) {
            const candidates = ALL_PROPHETS.filter(
                p => PROPHET_SURAHS[p].length >= 1 && PROPHET_SURAHS[p].length <= Q.surahs.length - 4
            );
            const pool = candidates.length ? candidates : ALL_PROPHETS;
            if (!pool.length) return null;
            const p = pick(pool);
            const inSet = new Set(PROPHET_SURAHS[p].map(s => s.name));
            const correct = pick(PROPHET_SURAHS[p]);
            const options = buildFourOptions(correct, Q.surahs.filter(s => !inSet.has(s.name)), s => s.name);
            if (!options) return null;
            return {
                text: t.prompt.replace('{prophet}', p),
                options,
                answer: correct.name,
                explanation: `ذُكِر النبيُّ ${p} في سورة ${correct.name}.`,
            };
        },

        disconnected(t) {
            const pool = Q.surahs.filter(
                s => s.disconnectedLetters && s.disconnectedLetters !== 'لا' && s.disconnectedLetters !== C.PLACEHOLDER
            );
            if (!pool.length) return null;
            const s = pick(pool);
            const others = [...new Set(pool.map(x => x.disconnectedLetters).filter(v => v !== s.disconnectedLetters))];
            const options = buildFourOptions(s.disconnectedLetters, others);
            if (!options) return null;
            return {
                text: t.prompt.replace('{name}', s.name),
                options,
                answer: s.disconnectedLetters,
                explanation: `تبدأ سورة ${s.name} بالحروف المقطَّعة: ${s.disconnectedLetters}.`,
            };
        },

        mostProphet(t) {
            const ranked = ALL_PROPHETS.map(p => [p, PROPHET_SURAHS[p].length]).sort((a, b) => b[1] - a[1]);
            if (ranked.length < 4) return null;
            const correct = ranked[0];
            const options = buildFourOptions(correct[0], ranked.slice(1).map(r => r[0]));
            if (!options) return null;
            return {
                text: t.prompt,
                options,
                answer: correct[0],
                explanation: `${correct[0]} ذُكِر في ${correct[1]} سورة — الأكثر بين الأنبياء.`,
            };
        },

        nextInMushaf(t) {
            const pool = Q.surahs.filter(x => x.number < 114);
            if (!pool.length) return null;
            const s = pick(pool);
            const nextSurah = Q.surahs.find(x => x.number === s.number + 1);
            if (!nextSurah) return null;
            const options = buildFourOptions(
                nextSurah,
                Q.surahs.filter(x => x.name !== s.name && x.name !== nextSurah.name),
                x => x.name
            );
            if (!options) return null;
            return {
                text: t.prompt.replace('{name}', s.name),
                options,
                answer: nextSurah.name,
                explanation: `السورة التالية لسورة ${s.name} في ترتيب المصحف الشريف هي سورة ${nextSurah.name}.`,
            };
        },

        nextInRevelation(t) {
            const pool = Q.surahs.filter(x => x.revelationOrder < 114);
            if (!pool.length) return null;
            const s = pick(pool);
            const nextSurah = Q.surahs.find(x => x.revelationOrder === s.revelationOrder + 1);
            if (!nextSurah) return null;
            const options = buildFourOptions(
                nextSurah,
                Q.surahs.filter(x => x.name !== s.name && x.name !== nextSurah.name),
                x => x.name
            );
            if (!options) return null;
            return {
                text: t.prompt.replace('{name}', s.name),
                options,
                answer: nextSurah.name,
                explanation: `السورة التالية لسورة ${s.name} في ترتيب النزول هي سورة ${nextSurah.name} (ترتيب نزولها: ${nextSurah.revelationOrder}).`,
            };
        },

        freqItem(t) {
            const pool = Q.surahs
                .map(s => ({ surah: s, items: C.parseFreqItems(s[t.field]) }))
                .filter(x => x.items.length > 0);
            if (!pool.length) return null;

            const allItems = new Set();
            for (const x of pool) for (const it of x.items) allItems.add(it);
            if (t.field === 'mostFrequentLetter') {
                ['م', 'ن', 'و'].forEach(ch => allItems.add(ch));
            }

            const chosen = pick(pool);
            const correct = pick(chosen.items);
            const exclude = new Set(chosen.items);
            const options = buildFourOptions(correct, [...allItems].filter(it => !exclude.has(it)));
            if (!options) return null;

            return {
                text: t.prompt.replace('{name}', chosen.surah.name),
                options,
                answer: correct,
                explanation: `في سورة ${chosen.surah.name}: ${chosen.surah[t.field]}.`,
            };
        },

        textField(t) {
            const isVerse = t.field === 'longestVerse' || t.field === 'shortestVerse';
            const pool = Q.surahs.filter(s => {
                const v = s[t.field];
                if (!v || v === C.PLACEHOLDER || v === '___' || v === 'لا') return false;
                if (isVerse && String(v).length > 220) return false;
                return true;
            });
            if (!pool.length) return null;
            const s = pick(pool);
            const correct = String(s[t.field]);
            const others = [...new Set(pool.map(x => String(x[t.field])).filter(v => v !== correct))];
            const options = buildFourOptions(correct, others);
            if (!options) return null;
            return {
                text: t.prompt.replace('{name}', s.name),
                options,
                answer: correct,
                explanation: `في سورة ${s.name}: ${correct}.`,
            };
        },

        itemIn(t) {
            const col = C.COLUMN_BY_KEY[t.field];
            if (!col) return null;
            const pool = Q.surahs
                .map(s => ({ surah: s, items: C.getColumnTokens(s, col) }))
                .filter(x => x.items.length > 0);
            if (!pool.length) return null;
            const allItems = [...new Set(pool.flatMap(x => x.items))];
            const chosen = pick(pool);
            const correct = pick(chosen.items);
            const inSet = new Set(chosen.items);
            const options = buildFourOptions(correct, allItems.filter(it => !inSet.has(it)));
            if (!options) return null;
            return {
                text: t.prompt.replace('{name}', chosen.surah.name),
                options,
                answer: correct,
                explanation: `ورد «${correct}» في سورة ${chosen.surah.name}.`,
            };
        },

        itemWhere(t) {
            const col = C.COLUMN_BY_KEY[t.field];
            if (!col) return null;
            const itemMap = new Map();
            for (const s of Q.surahs) {
                for (const it of C.getColumnTokens(s, col)) {
                    if (!itemMap.has(it)) itemMap.set(it, []);
                    itemMap.get(it).push(s);
                }
            }
            const candidates = [...itemMap.entries()]
                .filter(([, list]) => list.length >= 1 && list.length <= Q.surahs.length - 4);
            if (!candidates.length) return null;
            const [item, withItem] = pick(candidates);
            const inSet = new Set(withItem.map(s => s.name));
            const correct = pick(withItem);
            const options = buildFourOptions(correct, Q.surahs.filter(s => !inSet.has(s.name)), s => s.name);
            if (!options) return null;
            return {
                text: t.prompt.replace('{item}', item),
                options,
                answer: correct.name,
                explanation: `ورد «${item}» في سورة ${correct.name}.`,
            };
        },

        surahByDisconnected(t) {
            const counts = {};
            const pool = Q.surahs.filter(s => s.disconnectedLetters && s.disconnectedLetters !== 'لا' && s.disconnectedLetters !== C.PLACEHOLDER);
            for (const s of pool) counts[s.disconnectedLetters] = (counts[s.disconnectedLetters] || 0) + 1;
            const unique = pool.filter(s => counts[s.disconnectedLetters] === 1);
            if (!unique.length) return null;
            const s = pick(unique);
            const options = buildFourOptions(s, Q.surahs.filter(x => x.name !== s.name), x => x.name);
            if (!options) return null;
            return {
                text: t.prompt.replace('{letters}', s.disconnectedLetters),
                options,
                answer: s.name,
                explanation: `تبدأ سورة ${s.name} وحدها بالحروف المقطعة «${s.disconnectedLetters}».`,
            };
        },

        hasSajdah(t) {
            const withSajdah = Q.surahs.filter(s => typeof s.sajdahs === 'number' && s.sajdahs > 0);
            const withoutSajdah = Q.surahs.filter(s => s.sajdahs === 0);
            if (!withSajdah.length) return null;
            const correct = pick(withSajdah);
            const options = buildFourOptions(correct, withoutSajdah, s => s.name);
            if (!options) return null;
            return {
                text: t.prompt,
                options,
                answer: correct.name,
                explanation: `سورة ${correct.name} تحتوي على ${correct.sajdahs === 2 ? 'سجدتي' : 'سجدة'} تلاوة.`,
            };
        },

        notProphetIn(t) {
            const pool = Q.surahs.filter(s => {
                const p = C.splitListItems(s.prophets);
                return p.length >= 3 && p.length <= ALL_PROPHETS.length - 1;
            });
            if (!pool.length) return null;
            const s = pick(pool);
            const inSurah = C.splitListItems(s.prophets);
            const outside = ALL_PROPHETS.filter(p => !inSurah.includes(p));
            if (!outside.length) return null;
            const correct = pick(outside);
            const distract = sampleN(inSurah, 3);
            if (distract.length < 3) return null;
            return {
                text: t.prompt.replace('{name}', s.name),
                options: shuffle([correct, ...distract]),
                answer: correct,
                explanation: `لم يُذكَر اسم «${correct}» صراحةً في سورة ${s.name}، بخلاف (${distract.join('، ')}).`,
            };
        },

        phraseSurah(t) {
            const cleanPhrase = v => String(v).replace(/^\(/, '').replace(/\s+\d+\)$/, '').trim();
            const counts = {};
            const candidates = [];
            for (const s of Q.surahs) {
                const raw = s[t.field];
                if (!raw || raw === C.PLACEHOLDER || String(raw).includes('|')) continue;
                const phrase = cleanPhrase(raw);
                if (!phrase) continue;
                counts[phrase] = (counts[phrase] || 0) + 1;
                candidates.push({ surah: s, phrase });
            }
            const unique = candidates.filter(c => counts[c.phrase] === 1);
            if (!unique.length) return null;
            const chosen = pick(unique);
            const options = buildFourOptions(chosen.surah, Q.surahs.filter(x => x.name !== chosen.surah.name), x => x.name);
            if (!options) return null;
            return {
                text: t.prompt.replace('{phrase}', chosen.phrase),
                options,
                answer: chosen.surah.name,
                explanation: `تتكرر عبارة «${chosen.phrase}» في سورة ${chosen.surah.name}.`,
            };
        },

        prophetsPair(t) {
            const pool = Q.surahs.filter(s => C.splitListItems(s.prophets).length >= 2);
            if (!pool.length) return null;
            for (let attempt = 0; attempt < 25; attempt++) {
                const s = pick(pool);
                const list = C.splitListItems(s.prophets);
                const [p1, p2] = sampleN(list, 2);
                const matching = Q.surahs.filter(x => {
                    const xp = C.splitListItems(x.prophets);
                    return xp.includes(p1) && xp.includes(p2);
                });
                const nonMatching = Q.surahs.filter(x => {
                    const xp = C.splitListItems(x.prophets);
                    return !(xp.includes(p1) && xp.includes(p2));
                });
                if (matching.length >= 1 && nonMatching.length >= 3) {
                    const correct = pick(matching);
                    const distract = sampleN(nonMatching, 3);
                    return {
                        text: t.prompt.replace('{p1}', p1).replace('{p2}', p2),
                        options: shuffle([correct, ...distract]).map(x => x.name),
                        answer: correct.name,
                        explanation: `سورة ${correct.name} جمعت بين ذكر «${p1}» و«${p2}» صراحةً.`,
                    };
                }
            }
            return null;
        },
    };

    function buildQuiz(level, count, category = 'all') {
        const templates = (Q.config?.questions || []).filter(q => q.level === level &&
            (category === 'all' || q.category === category));
        if (!templates.length) return [];
        const out = [];
        let guard = 0;
        const seen = new Set();
        while (out.length < count && guard < count * 50) {
            guard++;
            const t = pick(templates);
            const gen = GEN[t.gen];
            if (!gen) continue;
            const q = gen(t);
            if (!q || typeof q.text !== 'string' || !q.text.trim() ||
                typeof q.answer !== 'string' && typeof q.answer !== 'number' ||
                !Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4) continue;
            q.options = q.options.map(value => String(value).trim());
            if (q.options.some(value => !value) || new Set(q.options).size !== q.options.length) continue;
            q.answer = String(q.answer);
            if (!q.options.includes(q.answer)) continue;
            const key = q.text + '|' + q.answer;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(q);
        }
        return out;
    }

    /* ---------- واجهة المستخدم ---------- */
    const $ = id => document.getElementById(id);

    function syncMuteButton() {
        const btn = $('muteBtn');
        if (!btn) return;
        btn.setAttribute('aria-pressed', String(Q.muted));
        btn.replaceChildren(
            C.iconEl(Q.muted ? 'fa-volume-xmark' : 'fa-volume-high'),
            ' ',
            C.el('span', { text: Q.muted ? 'الصوت مكتوم' : 'الصوت مفعّل' })
        );
    }

    function startQuiz() {
        const count = +$('amountSelect').value || 10;
        Q.mode = $('modeSelect')?.value || 'classic';
        Q.category = $('categorySelect')?.value || 'all';
        Q.quiz = buildQuiz(Q.level, count, Q.category);
        if (!Q.quiz.length) {
            C.toast('تعذّر توليد الأسئلة لهذه الجولة');
            return;
        }
        if (Q.quiz.length < count) {
            C.toast(`تم إعداد ${Q.quiz.length} سؤالاً فقط من أصل ${count} بسبب تنوع البيانات المتاح`);
        }
        Q.history = [];
        Q.index = 0;
        Q.score = 0;
        Q.correct = 0;
        Q.answered = false;
        $('startScreen').hidden = true;
        $('resultScreen').hidden = true;
        $('quizScreen').hidden = false;
        renderQuestion();
    }

    const QUESTION_TIME = 15;
    function stopQuestionTimer() {
        if (Q.timerId) { clearInterval(Q.timerId); Q.timerId = null; }
    }
    function startQuestionTimer() {
        stopQuestionTimer();
        const panel = $('quizTimer');
        if (!panel) return;
        panel.hidden = Q.mode !== 'timed';
        if (Q.mode !== 'timed') return;
        Q.timeLeft = QUESTION_TIME;
        const value = $('timerValue');
        const bar = $('timerBar');
        const update = () => {
            value.textContent = String(Q.timeLeft);
            bar.style.width = `${(Q.timeLeft / QUESTION_TIME) * 100}%`;
            panel.classList.toggle('urgent', Q.timeLeft <= 5);
        };
        update();
        Q.timerId = setInterval(() => {
            if (Q.answered) { stopQuestionTimer(); return; }
            Q.timeLeft--;
            update();
            if (Q.timeLeft <= 0) {
                stopQuestionTimer();
                answer(null, null, Q.quiz[Q.index], true);
            }
        }, 1000);
    }

    function renderQuestion() {
        const q = Q.quiz[Q.index];
        Q.answered = false;
        $('qProgress').textContent = `سؤال ${Q.index + 1} من ${Q.quiz.length}`;
        $('qScore').replaceChildren(C.iconEl('fa-star'), ' ', `${Q.score} نقطة`);
        $('qBar').style.width = ((Q.index / Q.quiz.length) * 100) + '%';
        $('qLevelTag').textContent = Q.level;
        $('qText').textContent = q.text;
        startQuestionTimer();

        const fb = $('qFeedback');
        fb.className = 'q-feedback';
        fb.replaceChildren();
        $('nextBtn').hidden = true;

        const box = $('qOptions');
        box.replaceChildren(...q.options.map(opt =>
            C.el('button', {
                type: 'button',
                className: 'q-option',
                text: opt,
                onClick: e => answer(e.currentTarget, opt, q),
            })
        ));
    }

    function answer(btn, opt, q, timedOut = false) {
        if (Q.answered) return;
        Q.answered = true;
        stopQuestionTimer();
        const pts = Q.config.points[Q.level];
        const isCorrect = !timedOut && opt === q.answer;
        Q.history.push({ q, chosen: timedOut ? 'انتهى الوقت' : opt, isCorrect, timedOut });

        for (const b of document.querySelectorAll('.q-option')) {
            b.disabled = true;
            if (b.textContent === q.answer) b.classList.add('correct');
        }

        const fb = $('qFeedback');
        if (timedOut) {
            fb.className = 'q-feedback bad';
            fb.replaceChildren(C.iconEl('fa-clock'), ' انتهى الوقت! الإجابة الصحيحة: ', C.el('strong', { text: q.answer }), ` — ${q.explanation}`);
        } else if (isCorrect) {
            Q.score += pts;
            Q.correct++;
            fb.className = 'q-feedback ok';
            fb.replaceChildren(
                C.iconEl('fa-circle-check'),
                ' ',
                `إجابة صحيحة! +${pts} نقطة — ${q.explanation}`
            );
        } else if (!timedOut) {
            btn.classList.add('wrong');
            fb.className = 'q-feedback bad';
            fb.replaceChildren(
                C.iconEl('fa-circle-xmark'),
                ' الإجابة الصحيحة: ',
                C.el('strong', { text: q.answer }),
                ` — ${q.explanation}`
            );
        }

        $('qScore').replaceChildren(C.iconEl('fa-star'), ' ', `${Q.score} نقطة`);
        $('qBar').style.width = (((Q.index + 1) / Q.quiz.length) * 100) + '%';
        $('nextBtn').hidden = false;
        $('nextBtnLabel').textContent = Q.index === Q.quiz.length - 1 ? 'عرض النتيجة' : 'السؤال التالي';
        $('nextBtn').focus();
    }

    function nextQuestion() {
        Q.index++;
        if (Q.index < Q.quiz.length) renderQuestion();
        else showResult();
    }

    /* ---------- مؤثرات صوتية (Web Audio) ومرئية ---------- */
    let _audioCtx = null;
    function audioCtx() {
        if (!_audioCtx) {
            try { _audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {}
        }
        return _audioCtx;
    }

    function playMelody(notes, type) {
        if (Q.muted) return;
        const ctx = audioCtx();
        if (!ctx) return;
        try {
            if (ctx.state === 'suspended') ctx.resume();
            let t = ctx.currentTime + 0.02;
            for (const [freq, dur] of notes) {
                const o = ctx.createOscillator();
                const g = ctx.createGain();
                o.type = type || 'triangle';
                o.frequency.value = freq;
                g.gain.setValueAtTime(0.0001, t);
                g.gain.exponentialRampToValueAtTime(0.24, t + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
                o.connect(g);
                g.connect(ctx.destination);
                o.start(t);
                o.stop(t + dur + 0.02);
                t += dur * 0.92;
            }
        } catch (_) {}
    }

    const playWin = () => playMelody([[523.25, 0.14], [659.25, 0.14], [783.99, 0.14], [1046.5, 0.4]], 'triangle');
    const playLose = () => playMelody([[392, 0.2], [329.63, 0.2], [261.63, 0.45]], 'sine');

    function confettiBurst() {
        const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduced || document.documentElement.getAttribute('data-motion') === 'off') return;
        const colors = ['#27ae60', '#3498db', '#f1c40f', '#e74c3c', '#9b59b6', '#1abc9c'];
        const wrap = C.el('div', { className: 'confetti', 'aria-hidden': 'true' });
        for (let i = 0; i < 80; i++) {
            const p = document.createElement('i');
            p.style.left = Math.floor((i / 80) * 100) + '%';
            p.style.background = colors[i % colors.length];
            p.style.animationDelay = (i % 12) * 0.06 + 's';
            p.style.transform = `rotate(${(i * 37) % 360}deg)`;
            wrap.appendChild(p);
        }
        document.body.appendChild(wrap);
        setTimeout(() => wrap.remove(), 3200);
    }

    function renderReview() {
        const box = $('quizReview');
        box.replaceChildren(...Q.history.map((item, idx) =>
            C.el('div', { className: `review-item ${item.isCorrect ? 'ok' : 'bad'}` },
                C.el('div', { className: 'rq', text: `${idx + 1}. ${item.q.text}` }),
                C.el('div', { className: 'ra' },
                    item.isCorrect
                        ? `إجابتك: ${item.chosen} ✅ — ${item.q.explanation}`
                        : `إجابتك: ${item.chosen} ❌ · الصحيحة: ${item.q.answer} — ${item.q.explanation}`
                )
            )
        ));
    }

    const HISTORY_LIMIT = 30;

    function readAttemptHistory() {
        try {
            const raw = JSON.parse(C.safeStorageGet(C.STORAGE_KEYS.QUIZ_HISTORY) || '[]');
            if (!Array.isArray(raw)) return [];
            return raw.filter(item => item && typeof item === 'object' &&
                ['مبتدئ', 'متوسط', 'متقدم'].includes(item.level) &&
                Number.isInteger(item.total) && item.total > 0 &&
                Number.isInteger(item.correct) && item.correct >= 0 && item.correct <= item.total &&
                Number.isFinite(item.score) && item.score >= 0 &&
                Number.isFinite(item.percentage) && item.percentage >= 0 && item.percentage <= 100 &&
                Number.isFinite(item.timestamp))
                .slice(0, HISTORY_LIMIT);
        } catch (_) { return []; }
    }

    function recordAttempt(result) {
        if (!result || !['مبتدئ', 'متوسط', 'متقدم'].includes(result.level)) return false;
        const total = Number(result.total);
        const correct = Number(result.correct);
        const score = Number(result.score);
        if (!Number.isInteger(total) || total < 1 || !Number.isInteger(correct) || correct < 0 || correct > total || !Number.isFinite(score) || score < 0) return false;
        const attempts = readAttemptHistory();
        attempts.unshift({
            mode: result.mode === 'timed' ? 'timed' : 'classic',
            category: typeof result.category === 'string' ? result.category : 'all',
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            timestamp: Date.now(),
            level: result.level,
            total,
            correct,
            score,
            percentage: Math.round((correct / total) * 100),
        });
        return C.safeStorageSet(C.STORAGE_KEYS.QUIZ_HISTORY, JSON.stringify(attempts.slice(0, HISTORY_LIMIT)));
    }

    function saveAttempt() {
        recordAttempt({ level: Q.level, total: Q.quiz.length, correct: Q.correct, score: Q.score, mode: Q.mode, category: Q.category });
        renderAttemptHistory();
    }

    function renderAttemptHistory() {
        const list = $('quizHistoryList');
        if (!list) return;
        const attempts = readAttemptHistory();
        const count = $('quizHistoryCount');
        const summary = $('quizHistorySummary');
        if (count) count.textContent = `${attempts.length} محاولة`;
        if (!attempts.length) {
            if (summary) summary.textContent = 'ستظهر نتائجك هنا بعد إكمال أول مسابقة.';
            list.replaceChildren();
            return;
        }
        const average = Math.round(attempts.reduce((sum, item) => sum + item.percentage, 0) / attempts.length);
        const best = Math.max(...attempts.map(item => item.percentage));
        if (summary) summary.textContent = `متوسط أدائك ${average}% · أفضل نسبة ${best}% · آخر ${attempts.length} محاولة محفوظة على هذا الجهاز.`;
        list.replaceChildren(...attempts.slice(0, 5).map(item => {
            const date = new Date(item.timestamp);
            const dateText = Number.isNaN(date.getTime()) ? 'تاريخ غير معروف' : date.toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' });
            return C.el('div', { className: 'quiz-history-item' },
                C.el('div', { className: 'quiz-history-main' },
                    C.el('strong', { text: `${item.level} · ${item.correct}/${item.total} صحيحة${item.mode === 'timed' ? ' · تحدي الوقت' : ''}` }),
                    C.el('small', { text: dateText })
                ),
                C.el('span', { className: 'quiz-history-score', text: `${item.percentage}%` })
            );
        }));
    }

    function renderBestScores() {
        let best = {};
        try { best = JSON.parse(C.safeStorageGet(C.STORAGE_KEYS.QUIZ_BEST) || '{}'); } catch (_) {}
        $('bestScores').replaceChildren(...Q.config.levels.map(l =>
            C.el('span', { className: 'best-chip' }, C.iconEl('fa-medal'), ` ${l}: ${best[l] || 0}`)
        ));
    }

    function showResult() {
        $('quizScreen').hidden = true;
        $('resultScreen').hidden = false;

        const total = Q.quiz.length;
        const pct = total ? Math.round((Q.correct / total) * 100) : 0;
        const maxScore = total * Q.config.points[Q.level];

        let best = {};
        try { best = JSON.parse(C.safeStorageGet(C.STORAGE_KEYS.QUIZ_BEST) || '{}'); } catch (_) {}
        const prevBest = best[Q.level] || 0;
        const isRecord = Q.score > prevBest;
        if (isRecord) {
            best[Q.level] = Q.score;
            C.safeStorageSet(C.STORAGE_KEYS.QUIZ_BEST, JSON.stringify(best));
            renderBestScores();
        }

        const enc = Q.config.encouragement.find(e => pct >= e.min) || Q.config.encouragement[Q.config.encouragement.length - 1];
        $('resultIcon').replaceChildren(C.iconEl(enc.icon));
        $('resultMsg').textContent = enc.text;
        $('resultScore').replaceChildren(String(Q.score), ' ', C.el('small', { text: `/ ${maxScore} نقطة` }));
        $('resultDetail').textContent = `أجبتَ بشكلٍ صحيح عن ${Q.correct} من ${total} سؤالًا (${pct}%) — المستوى: ${Q.level}`;
        $('resultBest').replaceChildren(
            C.iconEl('fa-medal'),
            ' ',
            isRecord ? 'رقمٌ قياسيٌّ جديد! 🎉' : `أفضل نتيجة لك في هذا المستوى: ${prevBest} نقطة`
        );

        const review = $('quizReview');
        review.hidden = true;
        renderReview();
        saveAttempt();

        const card = $('resultCard');
        const win = pct >= 50;
        card.classList.remove('win', 'lose');
        void card.offsetWidth;
        card.classList.add(win ? 'win' : 'lose');
        if (win) { playWin(); confettiBurst(); } else { playLose(); }
    }

    function backToStart() {
        $('resultScreen').hidden = true;
        $('quizScreen').hidden = true;
        $('startScreen').hidden = false;
    }

    function updateCategoryOptions() {
        const select = $('categorySelect');
        if (!select || !Q.config) return;
        const current = select.value || 'all';
        const available = new Set(Q.config.questions.filter(t => t.level === Q.level).map(t => t.category));
        select.replaceChildren(
            C.el('option', { value: 'all', text: 'جميع المجالات' }),
            ...Object.entries(Q.config.categories || {}).filter(([key]) => available.has(key)).map(([key, label]) => C.el('option', { value: key, text: label }))
        );
        select.value = available.has(current) ? current : 'all';
    }

    function bindLevelButtons() {
        const cards = [...document.querySelectorAll('.level-card')];
        for (const card of cards) {
            card.addEventListener('click', () => {
                for (const c of cards) {
                    c.classList.remove('selected');
                    c.setAttribute('aria-checked', 'false');
                }
                card.classList.add('selected');
                card.setAttribute('aria-checked', 'true');
                Q.level = card.dataset.level;
                updateCategoryOptions();
            });
        }
    }

    async function init() {
        C.bindPageThemeButton($('btnThemePage'));
        Q.muted = C.safeStorageGet(C.STORAGE_KEYS.QUIZ_MUTE) === '1';
        syncMuteButton();

        try {
            const [{ surahs }, cfg] = await Promise.all([
                C.fetchQuranData(),
                C.fetchQuizConfig(),
            ]);
            Q.config = cfg;
            Q.surahs = surahs;
            buildDerived(Q.surahs);

            const sel = $('amountSelect');
            sel.replaceChildren(...Q.config.amounts.map(n =>
                C.el('option', { value: n, text: `${n} أسئلة` })
            ));
            sel.value = '10';

            renderBestScores();
            renderAttemptHistory();
            bindLevelButtons();

            $('startBtn').addEventListener('click', startQuiz);
            $('nextBtn').addEventListener('click', nextQuestion);
            $('retryBtn').addEventListener('click', backToStart);
            $('muteBtn').addEventListener('click', () => {
                Q.muted = !Q.muted;
                C.safeStorageSet(C.STORAGE_KEYS.QUIZ_MUTE, Q.muted ? '1' : '0');
                syncMuteButton();
            });
            $('toggleReviewBtn').addEventListener('click', () => {
                const rev = $('quizReview');
                rev.hidden = !rev.hidden;
            });
        } catch (_) {
            $('startScreen').replaceChildren(C.el('p', {
                style: 'padding:20px;color:var(--text-muted);text-align:center;',
                text: '⚠️ تعذّر تحميل المسابقة. افتح الصفحة عبر خادم محلي.',
            }));
        }
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', init);
        C.registerServiceWorker();
    }

    return {
        Q,
        GEN,
        buildDerived,
        buildQuiz,
        readAttemptHistory,
        recordAttempt,
        startQuestionTimer,
        stopQuestionTimer,
    };
}));
