/* =====================================================================
   مسابقة قاعدة بيانات القرآن الكريم — محرّك توليد الأسئلة (quiz.js)
   جميع الأسئلة تُولَّد ديناميكيًا من quran-data.json + قوالب quiz/questions.json
   ===================================================================== */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        require('./quiz/verse-bank.js');
        require('./quiz/order-bank.js');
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
        format: 'all',
        scope: null,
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

    let verseSurahs = new Map();
    let versePools = new Map();

    function prepareVersePools(surahs) {
        verseSurahs = new Map(surahs.map(surah => [surah.number, surah.name]));
        const eligible = (globalThis.QuranVerseBank || []).filter(([surah]) => verseSurahs.has(surah));
        const ranges = { 'مبتدئ': [3, 6], 'متوسط': [5, 10], 'متقدم': [8, 17] };
        versePools = new Map(Object.entries(ranges).map(([level, [min, max]]) => [level,
            eligible.filter(([, , words]) => words.length >= min && words.length <= max),
        ]));
    }

    function verseChoices(answer, pool, choice) {
        const choices = [answer];
        const seen = new Set([C.normalizeArabic(answer)]);
        for (let attempts = 0; choices.length < 4 && attempts < 60; attempts++) {
            const candidate = pool.length ? choice(pick(pool)) : '';
            if (!candidate) continue;
            const key = C.normalizeArabic(candidate);
            if (seen.has(key)) continue;
            seen.add(key);
            choices.push(candidate);
        }
        return choices.length === 4 ? shuffle(choices) : null;
    }

    function buildDerived(surahs = Q.surahs) {
        prepareVersePools(surahs);
        scopedPairs.clear();
        const set = new Set();
        PROPHET_SURAHS = {};
        for (const s of surahs) {
            for (const p of C.getColumnTokens(s, C.COLUMN_BY_KEY.prophets)) {
                set.add(p);
                (PROPHET_SURAHS[p] = PROPHET_SURAHS[p] || []).push(s);
            }
        }
        ALL_PROPHETS = [...set];
    }

    const orderRows = globalThis.QuranOrderBank || [];
    const verseText = new Map(orderRows.map(([s, v, , text]) => [s + ':' + v, text]));
    const scopedPairs = new Map();
    const witnessFields = new Set(['colors', 'animals', 'allahNames', 'prophets', 'numbers', 'sajdahs']);

    function versePairs(scope) {
        const key = scope.kind + ':' + scope.id;
        if (!scopedPairs.has(key)) {
            const rows = orderRows.filter(([s, , juz]) => scope.kind === 'surah' ? s === scope.id : juz === scope.id);
            const pairs = rows.slice(1).flatMap((row, i) => {
                const previous = rows[i];
                return previous[0] === row[0] && previous[1] + 1 === row[1] ? [[previous, row]] : [];
            });
            scopedPairs.set(key, pairs);
        }
        return scopedPairs.get(key);
    }

    function topicWitnesses(surah, field, items) {
        if (!witnessFields.has(field)) return {};
        items ??= C.getColumnTokens(surah, C.COLUMN_BY_KEY[field]);
        const byItem = globalThis.mushafLocations?.[surah.number]?.[field];
        const refs = items.flatMap(item => (byItem?.[item] || []).map(([verse], index) =>
            [surah.number, verse, field, item, index + 1]
        )).sort((a, b) => a[1] - b[1]);
        return refs.length ? { ref: refs[0], refs } : {};
    }

    function statistic(surah, field) {
        if (['verses', 'words', 'letters'].includes(field)) return Number.isInteger(surah[field]) ? surah[field] : null;
        return surah[field] == null ? null : C.getColumnTokens(surah, C.COLUMN_BY_KEY[field]).length;
    }

    function numericQuestion(text, value, explanation, evidence = {}) {
        const adjacent = [value - 2, value - 1, value + 1, value + 2, value + 3].filter(n => n >= 0);
        return { text, answer: num(value), options: buildFourOptions(value, adjacent, num), explanation, ...evidence };
    }

    /* ---------- مولّدات الأسئلة ---------- */
    const GEN = {
        verseSurah(t) {
            const pool = versePools.get(t.level) || [];
            for (let tries = 0; tries < 24 && pool.length; tries++) {
                const [surah, verse, words, unique] = pick(pool);
                if (!unique) continue;
                const answer = verseSurahs.get(surah);
                const others = [...verseSurahs.values()].filter(name => name !== answer);
                const options = buildFourOptions(answer, others);
                if (options) return {
                    text: t.prompt, quote: words.join(' '), answer, options,
                    ref: [surah, verse], explanation: 'وردت الآية في سورة ' + answer + '، الآية ' + num(verse) + '.',
                };
            }
            return null;
        },

        equalVerses(t) {
            const known = Q.surahs.filter(s => Number.isInteger(s.verses));
            for (let tries = 0; tries < 35 && known.length >= 5; tries++) {
                const base = pick(known);
                const peers = known.filter(s => s.number !== base.number && s.verses === base.verses);
                if (!peers.length) continue;
                const peer = pick(peers);
                const options = buildFourOptions(peer, known.filter(s => s.verses !== base.verses), s => s.name);
                if (options) return { text: t.prompt.replace('{name}', base.name), options, answer: peer.name,
                    explanation: 'في كلٍّ من السورتين ' + num(base.verses) + ' آية.' };
            }
            return null;
        },

        statRanking(t) {
            const rows = Q.surahs.map(s => ({ surah: s, name: s.name, n: statistic(s, t.field) })).filter(r => r.n != null);
            if (t.global && rows.length < 4) return null;
            const maximum = t.global ? Math.max(...rows.map(row => row.n)) : null;
            const largest = t.global || Math.random() >= 0.5;
            const eligible = rows.filter(row => (!t.global || row.n === maximum) &&
                rows.filter(other => largest ? other.n < row.n : other.n > row.n).length >= 3);
            if (!eligible.length) return null;
            const correct = pick(eligible);
            const others = sampleN(rows.filter(row => largest ? row.n < correct.n : row.n > correct.n), 3);
            const choices = shuffle([correct, ...others]);
            const label = {verses: 'الآيات', words: 'الكلمات', letters: 'الحروف', prophets: 'أسماء الأنبياء', animals: 'مداخل الحيوانات'}[t.field];
            return {
                text: t.prompt.replace('{rank}', largest ? 'الأكثر' : 'الأقل').replace('{label}', label),
                options: choices.map(row => row.name), answer: correct.name,
                explanation: (t.global ? 'العدد الأعلى في الفهرس هو ' + num(maximum) + '. ' : '') +
                    choices.map(row => row.name + ' (' + num(row.n) + ')').join('، ') + '.',
                ...topicWitnesses(correct.surah, t.field),
            };
        },

        statCount(t) {
            const pool = Q.surahs.map(s => ({ surah: s, name: s.name, n: statistic(s, t.field) })).filter(row => row.n > 0);
            if (!pool.length) return null;
            const chosen = pick(pool);
            return numericQuestion(t.prompt.replace('{name}', chosen.name), chosen.n,
                'العدد في قائمة سورة ' + chosen.name + ' هو ' + num(chosen.n) + '.',
                topicWitnesses(chosen.surah, t.field));
        },

        prophetCount(t) {
            const surahs = Q.surahs.filter(s => globalThis.mushafLocations?.[s.number]?.prophets);
            if (!surahs.length) return null;
            const surah = pick(surahs);
            const entries = Object.entries(globalThis.mushafLocations[surah.number].prophets);
            if (!entries.length) return null;
            const [name, refs] = pick(entries);
            return numericQuestion(t.prompt.replace('{item}', name).replace('{name}', surah.name), refs.length,
                'ورد الاسم في ' + num(refs.length) + ' موضعًا في السورة.', topicWitnesses(surah, 'prophets', [name]));
        },

        adjacentVerse(t, scope) {
            const pool = versePools.get(t.level) || [];
            const previous = t.direction === 'previous';
            const index = previous ? 4 : 5;
            if (scope) {
                const pairs = versePairs(scope);
                if (!pairs.length) return null;
                const pair = pick(pairs);
                const [surah, verse, , quote] = pair[previous ? 1 : 0];
                const [, adjacent, , answer] = pair[previous ? 0 : 1];
                const options = verseChoices(answer, pool, candidate => candidate[index]);
                if (!options) return null;
                const name = verseSurahs.get(surah);
                return {
                    text: t.prompt.replace('{name}', name) + ' (الآية ' + num(verse) + ')',
                    quote, options, answer, ref: [surah, adjacent],
                    explanation: 'موضع الإجابة في سورة ' + name + '، الآية ' + num(adjacent) + '.',
                };
            }
            for (let tries = 0; tries < 24 && pool.length; tries++) {
                const row = pick(pool);
                const [surah, verse, words] = row;
                const answer = row[index];
                if (!answer) continue;
                const options = verseChoices(answer, pool, candidate => candidate[index]);
                if (!options) continue;
                const adjacent = verse + (previous ? -1 : 1);
                return {
                    text: t.prompt.replace('{name}', verseSurahs.get(surah)) + ' (الآية ' + num(verse) + ')',
                    quote: words.join(' '), options, answer, ref: [surah, adjacent],
                    explanation: 'موضع الإجابة في سورة ' + verseSurahs.get(surah) + '، الآية ' + num(adjacent) + '.',
                };
            }
            return null;
        },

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

        verseAverage(t) {
            const column = C.COLUMN_BY_KEY[t.field];
            const pool = Q.surahs.filter(s => Number.isFinite(s[t.field]));
            if (!pool.length) return null;
            const surah = pick(pool);
            const answer = C.cellText(surah, column);
            const values = new Set(pool.map(s => C.cellText(s, column)));
            values.delete(answer);
            const options = buildFourOptions(answer, [...values]);
            if (!options) return null;
            return { text: t.prompt.replace('{name}', surah.name), options, answer,
                explanation: `متوسط سورة ${surah.name} هو ${answer} ${t.unit} لكل آية.` };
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
            const options = buildFourOptions(s, Q.surahs.filter(x => x.name !== s.name && typeof x[t.field] === 'number'), x => x.name);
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
                ...topicWitnesses(s, 'prophets', [correct]),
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
            const options = buildFourOptions(correct, Q.surahs.filter(s => s.prophets != null && !inSet.has(s.name)), s => s.name);
            if (!options) return null;
            return {
                text: t.prompt.replace('{prophet}', p),
                options,
                answer: correct.name,
                ...topicWitnesses(correct, 'prophets', [p]),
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
            const options = buildFourOptions(correct[0], ranked.filter(r => r[1] < correct[1]).map(r => r[0]));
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
                .map(s => ({ surah: s, items: C.getColumnTokens(s, C.COLUMN_BY_KEY[t.field]) }))
                .filter(x => x.items.length > 0);
            if (!pool.length) return null;

            const allItems = new Set();
            for (const x of pool) for (const it of x.items) allItems.add(it);
            if (['mostFrequentLetter', 'mostCommonEndLetter'].includes(t.field)) {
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
                if (!v || v === C.PLACEHOLDER || v === '___' || (v === 'لا' && !['firstWord', 'lastWord'].includes(t.field))) return false;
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
                ...topicWitnesses(chosen.surah, t.field, [correct]),
                explanation: 'ورد «' + correct + '» في سورة ' + chosen.surah.name + '.',
            };
        },

        itemWhere(t) {
            const col = C.COLUMN_BY_KEY[t.field];
            if (!col) return null;
            const known = col.emptyListLabel ? Q.surahs.filter(s => s[t.field] != null) : Q.surahs;
            const itemMap = new Map();
            for (const s of known) {
                for (const it of C.getColumnTokens(s, col)) {
                    if (!itemMap.has(it)) itemMap.set(it, []);
                    itemMap.get(it).push(s);
                }
            }
            const candidates = [...itemMap.entries()]
                .filter(([, list]) => list.length >= 1 && list.length <= known.length - 3);
            if (!candidates.length) return null;
            const [item, withItem] = pick(candidates);
            const inSet = new Set(withItem.map(s => s.name));
            const correct = pick(withItem);
            const options = buildFourOptions(correct, known.filter(s => !inSet.has(s.name)), s => s.name);
            if (!options) return null;
            return {
                text: t.prompt.replace('{item}', item),
                options,
                answer: correct.name,
                ...topicWitnesses(correct, t.field, [item]),
                explanation: 'ورد «' + item + '» في سورة ' + correct.name + '.',
            };
        },

        surahByDisconnected(t) {
            const counts = {};
            const pool = Q.surahs.filter(s => s.disconnectedLetters && s.disconnectedLetters !== 'لا' && s.disconnectedLetters !== C.PLACEHOLDER);
            for (const s of pool) counts[s.disconnectedLetters] = (counts[s.disconnectedLetters] || 0) + 1;
            const unique = pool.filter(s => counts[s.disconnectedLetters] === 1);
            if (!unique.length) return null;
            const s = pick(unique);
            const options = buildFourOptions(s, Q.surahs.filter(x => x.disconnectedLetters && x.name !== s.name), x => x.name);
            if (!options) return null;
            return {
                text: t.prompt.replace('{letters}', s.disconnectedLetters),
                options,
                answer: s.name,
                explanation: `تبدأ سورة ${s.name} دون غيرها من السور ذات الفاتحة المعلومة بالحروف المقطعة «${s.disconnectedLetters}».`,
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
                ...topicWitnesses(correct, 'sajdahs', ['']),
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
                ...topicWitnesses(s, 'prophets', distract),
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
                    return x.prophets != null && !(xp.includes(p1) && xp.includes(p2));
                });
                if (matching.length >= 1 && nonMatching.length >= 3) {
                    const correct = pick(matching);
                    const distract = sampleN(nonMatching, 3);
                    return {
                        text: t.prompt.replace('{p1}', p1).replace('{p2}', p2),
                        options: shuffle([correct, ...distract]).map(x => x.name),
                        answer: correct.name,
                        ...topicWitnesses(correct, 'prophets', [p1, p2]),
                        explanation: `سورة ${correct.name} جمعت بين ذكر «${p1}» و«${p2}» صراحةً.`,
                    };
                }
            }
            return null;
        },
    };

    function buildQuiz(level, count, category = 'all', format = 'all', scope = null) {
        const templates = (Q.config?.questions || []).filter(q => q.level === level &&
            (!scope || q.gen === 'adjacentVerse') && (category === 'all' || q.category === category) && (format === 'all' || q.format === format));
        if (!templates.length) return [];
        const out = [];
        let guard = 0;
        const seen = new Set();
        while (out.length < count && guard < count * 50) {
            guard++;
            const t = pick(templates);
            const gen = GEN[t.gen];
            if (!gen) continue;
            const q = gen(t, scope);
            if (!q || typeof q.text !== 'string' || !q.text.trim() ||
                typeof q.answer !== 'string' && typeof q.answer !== 'number' ||
                !Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4) continue;
            q.options = q.options.map(value => String(value).trim());
            if (q.options.some(value => !value) || new Set(q.options).size !== q.options.length) continue;
            q.answer = String(q.answer);
            if (!q.options.includes(q.answer)) continue;
            const key = [q.text, q.quote || '', q.answer].join('|');
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ ...q, category: t.category, format: t.format });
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
        Q.format = $('formatSelect')?.value || 'all';
        Q.scope = selectedScope();
        const questions = buildQuiz(Q.level, count, Q.category, Q.format, Q.scope);
        if (!questions.length) {
            C.toast('تعذّر توليد الأسئلة لهذه الجولة');
            return;
        }
        if (questions.length < count) {
            C.toast(`تم إعداد ${questions.length} سؤالاً فقط من أصل ${count} بسبب تنوع البيانات المتاح`);
        }
        startRound(questions);
    }

    function retryMistakes() {
        const questions = Q.history.filter(item => !item.isCorrect).map(item => item.q);
        if (questions.length) startRound(questions);
    }

    function startRound(questions) {
        Q.quiz = questions;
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
        const quote = $('qQuote');
        quote.textContent = q.quote || '';
        quote.hidden = !q.quote;
        $('qCategory').textContent = Q.config.categories?.[q.category] || '';
        startQuestionTimer();

        const fb = $('qFeedback');
        fb.className = 'q-feedback';
        fb.replaceChildren();
        $('nextBtn').hidden = true;

        const box = $('qOptions');
        box.dataset.layout = q.options.every(opt => opt.length <= 42) ? 'compact' : 'full';
        box.replaceChildren(...q.options.map((opt, i) =>
            C.el('button', {
                type: 'button', className: 'q-option',
                onClick: e => answer(e.currentTarget, opt, q),
            }, C.el('span', {
                className: 'q-option-index', 'aria-hidden': 'true', dataset: { letter: ['أ', 'ب', 'ج', 'د'][i] },
            }), C.el('span', { text: opt }))
        ));
        $('qText').focus();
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

        if (isCorrect) {
            Q.score += pts;
            Q.correct++;
        } else if (btn) {
            btn.classList.add('wrong');
        }

        const fb = $('qFeedback');
        fb.className = 'q-feedback ' + (isCorrect ? 'ok' : 'bad');
        const icon = timedOut ? 'fa-clock' : isCorrect ? 'fa-circle-check' : 'fa-circle-xmark';
        const title = timedOut ? 'انتهى الوقت' : isCorrect ? 'إجابة صحيحة · ' + num(pts) + (pts === 10 ? ' نقاط' : ' نقطة') : 'إجابة غير صحيحة';
        fb.replaceChildren(
            C.el('h3', { className: 'q-feedback-heading' }, C.iconEl(icon), ' ', title),
            ...(isCorrect ? [] : [C.el('p', null, 'الإجابة الصحيحة: ', C.el('strong', { text: q.answer }))]),
            C.el('p', { text: q.explanation })
        );

        $('qScore').replaceChildren(C.iconEl('fa-star'), ' ', `${Q.score} نقطة`);
        const witness = verseWitnessPanel(q);
        if (witness) fb.append(witness);
        $('qBar').style.width = (((Q.index + 1) / Q.quiz.length) * 100) + '%';
        $('nextBtn').hidden = false;
        $('nextBtnLabel').textContent = Q.index === Q.quiz.length - 1 ? 'عرض النتيجة' : 'السؤال التالي';
        (q.refs?.length ? fb : $('nextBtn')).focus();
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

    function verseReference(ref) {
        if (!Array.isArray(ref) || !Number.isInteger(ref[0]) || !Number.isInteger(ref[1])) return null;
        return C.el('a', { className: 'quiz-verse-reference',
            href: C.pageHref('mushaf.html', { s: ref[0], v: ref[1], field: ref[2], item: ref[3], o: ref[4] }), target: '_blank', rel: 'noopener',
            text: 'اعرض الآية في المصحف' });
    }

    function numberWitness(ref, text) {
        const [surah, , field, item, occurrence] = ref;
        const positions = globalThis.mushafLocations?.[surah]?.[field]?.[item]?.[occurrence - 1]?.[1];
        if (!positions?.length) return null;
        const words = text.split(' ');
        return {
            wording: positions.map(position => words[position - 1]).join(' '),
            text: words.flatMap((word, i) => [
                i ? ' ' : '',
                positions.includes(i + 1) ? C.el('mark', { text: word }) : word,
            ]),
        };
    }

    function verseWitnessPanel({ ref, refs }) {
        if (!Array.isArray(refs) || !refs.length) return verseReference(ref);
        const location = C.el('p', { className: 'quiz-witness-location' });
        const verse = C.el('blockquote', { className: 'quiz-witness-text' });
        const link = C.el('div');
        const status = C.el('span', { className: 'quiz-witness-status' });
        const previous = C.el('button', { type: 'button', className: 'btn-mini', text: 'الموضع السابق',
            onClick: () => show(index - 1) });
        const next = C.el('button', { type: 'button', className: 'btn-mini', text: 'الموضع التالي',
            onClick: () => show(index + 1) });
        let index = 0;

        function show(position) {
            const selected = refs[position];
            if (!selected) return;
            index = position;
            const [surah, number, field, item] = selected;
            const text = verseText.get(surah + ':' + number) || '';
            const numberMatch = field === 'numbers' ? numberWitness(selected, text) : null;
            const label = field === 'sajdahs' ? 'سجدة تلاوة' : '«' + (numberMatch?.wording || item) + '»';
            location.textContent = label + ' · سورة ' + verseSurahs.get(surah) + ' · الآية ' + num(number);
            verse.replaceChildren('﴿', ...(numberMatch?.text || [text]), '﴾');
            link.replaceChildren(verseReference(selected));
            status.textContent = 'الموضع ' + num(index + 1) + ' من ' + num(refs.length);
            previous.disabled = index === 0;
            next.disabled = index === refs.length - 1;
        }

        show(0);
        return C.el('div', { className: 'quiz-witness', role: 'group', 'aria-label': 'شواهد من المصحف' },
            C.el('div', { 'aria-live': 'polite' }, location, verse, status), link,
            refs.length > 1 ? C.el('div', { className: 'quiz-witness-controls' }, previous, next) : null
        );
    }

    function renderReview() {
        const box = $('quizReview');
        box.replaceChildren(...Q.history.map((item, idx) =>
            C.el('div', { className: `review-item ${item.isCorrect ? 'ok' : 'bad'}` },
                C.el('div', { className: 'rq', text: `${idx + 1}. ${item.q.text}` }),
                item.q.quote ? C.el('p', { className: 'review-quote', text: item.q.quote }) : null,
                C.el('div', { className: 'ra' },
                    item.isCorrect
                        ? `إجابتك: ${item.chosen} ✅ — ${item.q.explanation}`
                        : `إجابتك: ${item.chosen} ❌ · الصحيحة: ${item.q.answer} — ${item.q.explanation}`
                ),
                verseWitnessPanel(item.q)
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
            ...(typeof result.format === 'string' ? { format: result.format } : {}),
            ...(Array.isArray(result.details) ? { details: result.details, dataVersion: result.dataVersion } : {}),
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
        const saved = recordAttempt({
            level: Q.level, total: Q.quiz.length, correct: Q.correct, score: Q.score,
            mode: Q.mode, category: Q.category, format: Q.format, dataVersion: Q.config.dataVersion,
            details: Q.history.map(({ q, chosen, timedOut, isCorrect }) => ({
                text: q.text, options: q.options.slice(), answer: q.answer, explanation: q.explanation,
                ...(q.quote ? { quote: q.quote } : {}), ...(q.ref ? { ref: q.ref.slice() } : {}),
                ...(q.refs ? { refs: q.refs.map(ref => ref.slice()) } : {}),
                chosen: timedOut ? null : chosen, timedOut, isCorrect,
            })),
        });
        $('attemptSaveError').hidden = saved;
        renderAttemptHistory();
    }

    function answerExplanation(text) {
        if (typeof text !== 'string') return '';
        const legacyAnimalNote = 'تعرض القائمة المداخل التي يسجّلها المصدر للسورة، مع الصيغة أو التوضيح بين القوسين مثل «الخيل (العاديات)» و«قسورة (الأسد)». تُجمع القوائم بحسب الاسم قبل القوس، وتبقى الألفاظ المختلفة مثل «البقرة» و«البقر» مستقلة. لا يحدّد التوثيق قاعدة عامة للمفرد والجمع أو للإدراج بالتفسير. تعني «لا حيوان مسجّل» أن المصدر وضع شرطة مكان القائمة.';
        if (text.endsWith(legacyAnimalNote)) return text.slice(0, -legacyAnimalNote.length).trimEnd();
        const legacyColorNote = 'تعرض القائمة الألوان التي أدرجها المصدر للسورة. يسبق اسم اللون الصيغة المسجّلة بين قوسين، مثل «الأبيض (بيضاء)» و«الأبيض (وابيضّت)». يُجمع المثالان تحت «الأبيض» في الإحصاءات والمسابقة. لا يفصّل التوثيق قاعدة شاملة لاختيار الصيغ. تعني «لا لون مسجّل» أن المصدر وضع شرطة مكان القائمة.';
        if (text.endsWith(legacyColorNote)) return text.slice(0, -legacyColorNote.length).trimEnd();
        const legacyNumberNote = 'تعرض القائمة ألفاظ الأعداد التي أدرجها المصدر للسورة، ومنها الكسور والأعداد المركّبة. تُحفظ الصيغ والتوضيحات بين القوسين في العرض والتصدير، ويُستخدم اللفظ قبل القوس في الإحصاءات والمسابقة. لا يبيّن التوثيق قاعدة شاملة لاختيار الألفاظ أو توحيد صيغ العدد. تعني «لا عدد مسجّل» أن المصدر وضع شرطة مكان القائمة.';
        if (text.endsWith(legacyNumberNote)) return text.slice(0, -legacyNumberNote.length).trimEnd();
        const note = C.COLUMNS.find(col => col.note && text.endsWith(col.note));
        return note ? text.slice(0, -note.note.length).trimEnd() : text;
    }

    function attemptReview(item) {
        if (!Array.isArray(item.details) || item.details.length !== item.total ||
            !item.details.every(d => d && Array.isArray(d.options))) {
            return C.el('small', { text: 'تفاصيل الأسئلة غير محفوظة لهذه المحاولة' });
        }
        return C.el('details', null,
            C.el('summary', { text: 'مراجعة الأسئلة' }),
            C.el('small', { text: item.dataVersion ? 'إصدار البيانات ' + item.dataVersion : '' }),
            item.details.map((d, index) => C.el('div', { className: 'review-item ' + (d.isCorrect ? 'ok' : 'bad') },
                C.el('strong', { text: (index + 1) + '. ' + d.text }),
                d.quote ? C.el('p', { className: 'review-quote', text: d.quote }) : null,
                C.el('ol', null, d.options.map(option => C.el('li', { text: option }))),
                C.el('p', { text: d.timedOut ? 'انتهى الوقت' : 'إجابتك: ' + d.chosen }),
                C.el('p', { text: 'الإجابة المعتمدة وقت المحاولة: ' + d.answer }),
                C.el('p', { text: answerExplanation(d.explanation) }), verseWitnessPanel(d)
            ))
        );
    }

    function renderAttemptHistory() {
        const list = $('quizHistoryList');
        if (!list) return;
        const attempts = readAttemptHistory();
        const count = $('quizHistoryCount');
        const summary = $('quizHistorySummary');
        if (count) {
            count.hidden = !attempts.length;
            count.textContent = num(attempts.length) + (attempts.length < 3 || attempts.length > 10 ? ' محاولة' : ' محاولات');
        }
        if (!attempts.length) {
            if (summary) summary.textContent = 'ستظهر نتائجك هنا بعد إكمال أول جولة.';
            list.replaceChildren();
            return;
        }
        const average = Math.round(attempts.reduce((sum, item) => sum + item.percentage, 0) / attempts.length);
        const best = Math.max(...attempts.map(item => item.percentage));
        if (summary) summary.textContent = `متوسط أدائك ${average}% · أفضل نسبة ${best}% · آخر ${attempts.length} محاولة محفوظة على هذا الجهاز.`;
        const rows = attempts.map(item => {
            const date = new Date(item.timestamp);
            const dateText = Number.isNaN(date.getTime()) ? 'تاريخ غير معروف' : date.toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' });
            return C.el('div', { className: 'quiz-history-item' },
                C.el('div', { className: 'quiz-history-main' },
                    C.el('strong', { text: `${item.level} · ${item.correct}/${item.total} صحيحة${item.mode === 'timed' ? ' · تحدي الوقت' : ''}` }),
                    C.el('small', { text: [dateText, Q.config.categories?.[item.category],
                        Q.config.formats?.[item.format]].filter(Boolean).join(' · ') }),
                    attemptReview(item)
                ),
                C.el('span', { className: 'quiz-history-score', text: `${item.percentage}%` })
            );
        });
        list.replaceChildren(...rows.slice(0, 5));
        if (rows.length > 5) {
            list.append(C.el('details', null,
                C.el('summary', { text: 'عرض المحاولات الأقدم' }), rows.slice(5)));
        }
    }

    function renderBestScores() {
        let best = {};
        try { best = JSON.parse(C.safeStorageGet(C.STORAGE_KEYS.QUIZ_BEST) || '{}'); } catch (_) {}
        const container = $('bestScores');
        const levels = Q.config.levels.filter(level => best[level] > 0);
        container.hidden = !levels.length;
        container.replaceChildren(...levels.map(level =>
            C.el('span', { className: 'best-chip' }, C.iconEl('fa-medal'), ` ${level} · ${num(best[level])} نقطة`)
        ));
    }

    function showResult() {
        $('quizScreen').hidden = true;
        $('resultScreen').hidden = false;

        const total = Q.quiz.length;
        $('retryMistakesBtn').hidden = Q.correct === total;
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
        $('resultAccuracy').textContent = num(pct) + '٪';
        $('resultScore').textContent = num(Q.score) + ' / ' + num(maxScore);
        $('resultDetail').textContent = num(Q.correct) + ' / ' + num(total);
        $('resultBest').replaceChildren(
            C.iconEl('fa-medal'),
            ' ',
            isRecord ? 'رقمٌ قياسيٌّ جديد! 🎉' : `أفضل نتيجة لك في هذا المستوى: ${prevBest} نقطة`
        );

        const review = $('quizReview');
        review.hidden = true;
        $('toggleReviewBtn').setAttribute('aria-expanded', 'false');
        renderReview();
        saveAttempt();

        const card = $('resultCard');
        const win = pct >= 50;
        card.classList.remove('win', 'lose');
        void card.offsetWidth;
        card.classList.add(win ? 'win' : 'lose');
        $('resultMsg').focus();
        if (win) {
            playWin();
            if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) confettiBurst();
        } else {
            playLose();
        }
    }

    function backToStart() {
        $('resultScreen').hidden = true;
        $('quizScreen').hidden = true;
        $('startScreen').hidden = false;
        document.querySelector('.level-card.selected')?.focus();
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
        const scoped = $('scopeSelect').value !== 'all';
        select.value = scoped ? 'verses' : available.has(current) ? current : 'all';
        select.disabled = scoped;
        updateFormatOptions();
    }

    function updateFormatOptions() {
        const select = $('formatSelect');
        const category = $('categorySelect').value;
        const current = select.value;
        const available = new Set(Q.config.questions.filter(t => t.level === Q.level &&
            (category === 'all' || t.category === category)).map(t => t.format));
        select.replaceChildren(
            C.el('option', { value: 'all', text: 'أنواع متنوعة' }),
            ...Object.entries(Q.config.formats || {}).filter(([key]) => available.has(key))
                .map(([key, label]) => C.el('option', { value: key, text: label })),
        );
        const scoped = $('scopeSelect').value !== 'all';
        select.value = scoped ? 'sequence' : available.has(current) ? current : 'all';
        select.disabled = scoped;
    }

    function selectedScope() {
        const kind = $('scopeSelect').value;
        return kind === 'all' ? null : { kind, id: Number($('scopeTarget').value) };
    }

    function updateRoundSummary() {
        const count = Number($('amountSelect').value);
        const timing = $('modeSelect').value === 'timed'
            ? num(QUESTION_TIME) + ' ثانية لكل سؤال' : 'بدون مؤقّت';
        const countLabel = count === 1 ? 'سؤال واحد' : count === 2 ? 'سؤالان' :
            num(count) + (count <= 10 ? ' أسئلة' : ' سؤالًا');
        $('roundSummary').textContent = count
            ? [Q.level, countLabel, timing].join(' · ')
            : 'لا توجد أسئلة متاحة لهذا النطاق. اختر سورة أو جزءًا آخر.';
    }

    function updateRoundAmounts() {
        const select = $('amountSelect');
        const scope = selectedScope();
        const maximum = scope ? versePairs(scope).length * Q.config.questions.filter(t =>
            t.level === Q.level && t.gen === 'adjacentVerse').length : Infinity;
        const amounts = Q.config.amounts.filter(n => n <= maximum);
        if (Number.isFinite(maximum) && maximum > 0 && maximum < Q.config.amounts[0]) {
            amounts.push(...Array.from({length: maximum}, (_, i) => i + 1));
        }
        const current = Number(select.value) || 10;
        select.replaceChildren(...amounts.map(n => C.el('option', { value: n, text: num(n) })));
        select.value = String(amounts.includes(current) ? current : amounts.at(-1) || '');
        $('startBtn').disabled = !amounts.length;
        updateRoundSummary();
    }

    function updateScope() {
        const kind = $('scopeSelect').value;
        const target = $('scopeTarget');
        const wrapper = $('scopeTargetSetting');
        wrapper.hidden = kind === 'all';
        if (kind !== 'all') {
            const choices = kind === 'surah' ? Q.surahs.map(s => [s.number, s.name]) :
                Array.from({ length: 30 }, (_, i) => [i + 1, 'الجزء ' + num(i + 1)]);
            target.replaceChildren(...choices.map(([value, text]) => C.el('option', { value, text })));
        }
        updateCategoryOptions();
        updateRoundAmounts();
    }

    function bindLevelButtons() {
        const cards = [...document.querySelectorAll('.level-card')];
        function activate(card) {
            for (const node of cards) {
                const selected = node === card;
                node.classList.toggle('selected', selected);
                node.setAttribute('aria-checked', String(selected));
                node.tabIndex = selected ? 0 : -1;
            }
            Q.level = card.dataset.level;
            updateCategoryOptions();
            updateRoundAmounts();
        }
        activate(cards.find(card => card.dataset.level === Q.level) || cards[0]);
        for (const [index, card] of cards.entries()) {
            card.addEventListener('click', () => activate(card));
            card.addEventListener('keydown', event => {
                const direction = { ArrowLeft: 1, ArrowRight: -1, ArrowDown: 1, ArrowUp: -1 }[event.key];
                if (!direction) return;
                event.preventDefault();
                const next = cards[(index + direction + cards.length) % cards.length];
                activate(next);
                next.focus();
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
            $('categorySelect').addEventListener('change', updateFormatOptions);
            $('scopeSelect').addEventListener('change', updateScope);
            $('amountSelect').addEventListener('change', updateRoundSummary);
            $('modeSelect').addEventListener('change', updateRoundSummary);
            $('scopeTarget').addEventListener('change', updateRoundAmounts);
            updateScope();

            $('startBtn').addEventListener('click', startQuiz);
            $('nextBtn').addEventListener('click', nextQuestion);
            $('retryBtn').addEventListener('click', backToStart);
            $('retryMistakesBtn').addEventListener('click', retryMistakes);
            $('muteBtn').addEventListener('click', () => {
                Q.muted = !Q.muted;
                C.safeStorageSet(C.STORAGE_KEYS.QUIZ_MUTE, Q.muted ? '1' : '0');
                syncMuteButton();
            });
            $('toggleReviewBtn').addEventListener('click', event => {
                const rev = $('quizReview');
                rev.hidden = !rev.hidden;
                event.currentTarget.setAttribute('aria-expanded', String(!rev.hidden));
                if (!rev.hidden) rev.scrollIntoView({ block: 'nearest' });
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
