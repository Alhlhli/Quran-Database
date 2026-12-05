'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

// Small localStorage shim to exercise persistent attempt history in Node.
const memory = new Map();
global.localStorage = {
  getItem: key => memory.has(key) ? memory.get(key) : null,
  setItem: (key, value) => memory.set(key, String(value)),
};

require(path.join(root, 'data-bundle.js'));
vm.runInNewContext(fs.readFileSync(path.join(root, 'mushaf-locations.js'), 'utf8'), { window: global });
const Core = require(path.join(root, 'core.js'));
const Quiz = require(path.join(root, 'quiz.js'));
const configFile = JSON.parse(fs.readFileSync(path.join(root, 'quiz/questions.json'), 'utf8'));
assert.deepEqual(global.__QURAN_QUIZ__, configFile, 'Embedded quiz config must match questions.json');
assert.equal((fs.readFileSync(path.join(root, 'data-bundle.js'), 'utf8').match(/globalThis\.__QURAN_QUIZ__\s*=/g) || []).length, 1, 'Quiz config must be embedded exactly once');

const surahs = Core.normalizeData(global.__QURAN_DATA__);
assert.equal(surahs.length, 114, 'The source dataset must retain all 114 surahs');
assert.deepEqual(surahs.map(s => s.number), Array.from({ length: 114 }, (_, i) => i + 1), 'Surah numbering must remain sequential');
Quiz.Q.surahs = surahs;
Quiz.Q.config = global.__QURAN_QUIZ__;
Quiz.buildDerived(surahs);

for (const level of Quiz.Q.config.levels) {
  for (let round = 0; round < 100; round++) {
    const questions = Quiz.buildQuiz(level, 20);
    assert.equal(questions.length, 20, `${level}: round ${round + 1} should produce 20 questions`);
    for (const q of questions) {
      assert.ok(q.text && q.text.trim(), 'Question text must not be empty');
      assert.ok(q.options.length >= 2 && q.options.length <= 4, 'Question must have 2–4 choices');
      assert.equal(new Set(q.options).size, q.options.length, 'Choices must be unique');
      assert.equal(q.order, undefined);
      assert.ok(q.options.includes(q.answer), 'Correct answer must be one of the choices');
    }
  }
}

// Category filtering: generated questions must belong only to the requested category.
for (const category of Object.keys(Quiz.Q.config.categories)) {
  for (const level of Quiz.Q.config.levels) {
    const allowed = Quiz.Q.config.questions.filter(t => t.level === level && t.category === category);
    if (!allowed.length) continue; // The UI hides categories unavailable at the selected level.
    const questions = Quiz.buildQuiz(level, 8, category);
    assert.ok(questions.length > 0, `${category}/${level}: category should generate questions`);
  }
}
assert.equal(Quiz.Q.config.questions.every(q => Object.hasOwn(Quiz.Q.config.categories, q.category)), true, 'Every template must have a known category');

const prohibited = new Set(['field', 'extreme', 'whichByField', 'verseAverage', 'freqItem', 'mostProphet', 'textField', 'dragVerses']);
assert.ok(configFile.questions.every(q => q.gen !== 'completeVerse' && !prohibited.has(q.gen)));
assert.ok(!Object.hasOwn(configFile.formats, 'dragOrder'));
const passageIndex = new Map(global.QuranVerseBank.map(row => [row[0] + ':' + row[1], row]));
const surahNames = new Map(surahs.map(surah => [surah.number, surah.name]));
for (const level of configFile.levels) {
  for (const format of ['sequence', 'recall']) {
    const questions = Quiz.buildQuiz(level, 20, 'verses', format);
    assert.equal(questions.length, 20);
    for (const q of questions) {
      assert.equal(q.category, 'verses');
      assert.equal(q.format, format);
      assert.ok(q.quote && q.ref[0] >= 1 && q.ref[0] <= 114 && q.ref[1] > 0);
      const [surah, ayah] = q.ref;
      if (format === 'recall') {
        const passage = passageIndex.get(surah + ':' + ayah);
        assert.equal(q.quote, passage[2].join(' '));
        assert.equal(q.answer, surahNames.get(surah));
        assert.equal(passage[3], true);
      } else {
        const before = q.text.includes('تسبق');
        const passage = passageIndex.get(surah + ':' + (ayah + (before ? 1 : -1)));
        assert.equal(q.quote, passage[2].join(' '));
        assert.equal(q.answer, passage[before ? 4 : 5]);
      }
    }
  }
}

const quizCounts = Quiz.buildQuiz('متقدم', 20, 'statistics');
assert.equal(quizCounts.length, 20);
assert.ok(quizCounts.every(q => q.category === 'statistics'));
const equalTemplate = configFile.questions.find(q => q.gen === 'equalVerses');
const countTemplate = configFile.questions.find(q => q.gen === 'prophetCount');
for (let i = 0; i < 24; i++) {
  const equal = Quiz.GEN.equalVerses(equalTemplate);
  const baseName = equal.text.match(/آيات سورة (.+) نفسه/)[1];
  const base = surahs.find(s => s.name === baseName);
  assert.deepEqual(equal.options.filter(name => surahs.find(s => s.name === name).verses === base.verses), [equal.answer]);
  const question = Quiz.GEN.prophetCount(countTemplate);
  const [surah, , , name] = question.ref;
  assert.equal(Number(question.answer), global.mushafLocations[surah].prophets[name].length);
}
for (const scope of [{kind:'surah',id:112}, {kind:'juz',id:30}]) {
  const questions = Quiz.buildQuiz('مبتدئ', 5, 'verses', 'sequence', scope);
  assert.ok(questions.length);
  for (const q of questions) {
    const [s, v] = q.ref;
    const field = scope.kind === 'surah' ? 0 : 2;
    const quote = global.QuranOrderBank.find(row => row[0] === s && row[1] === v - 1);
    const answer = global.QuranOrderBank.find(row => row[0] === s && row[1] === v);
    assert.equal(quote[field], scope.id);
    assert.equal(answer[field], scope.id);
    assert.equal(q.quote, quote[3]);
    assert.equal(q.answer, answer[3]);
  }
}

for (const template of configFile.questions.filter(t =>
  (['colors', 'animals', 'allahNames', 'numbers'].includes(t.field) && /^(itemIn|itemWhere)$/.test(t.gen)) ||
  t.gen === 'hasSajdah' || t.category === 'prophets'
)) {
  for (let i = 0; i < 30; i++) {
    const q = Quiz.GEN[template.gen](template);
    assert.deepEqual(q.ref, q.refs[0]);
    const [surah, , field] = q.ref;
    assert.equal(field, template.field || 'prophets');
    const items = new Set(q.refs.map(ref => ref[3]));
    const expected = [...items].flatMap(item => global.mushafLocations[surah][field][item]
      .map(([v], index) => [surah, v, field, item, index + 1]));
    assert.equal(q.refs.length, expected.length);
    for (const ref of expected) assert.ok(q.refs.some(actual => actual.every((value, i) => value === ref[i])));
    assert.ok(q.refs.every((ref, i) => !i || ref[1] >= q.refs[i - 1][1]));
  }
}

for (const surah of surahs) {
  const targets = global.mushafLocations[surah.number]?.sajdahs?.[''] ?? [];
  assert.equal(targets.length, surah.sajdahs, surah.name);
}
assert.deepEqual(Array.from(global.mushafLocations[22].sajdahs[''], ([v]) => v), [18, 77]);

assert.equal(Quiz.recordAttempt({ level: 'مبتدئ', total: 10, correct: 8, score: 80, mode: 'timed', category: 'surah' }), true);
assert.equal(Quiz.recordAttempt({ level: 'مستوى غير معروف', total: 10, correct: 8, score: 80 }), false);
assert.equal(Quiz.recordAttempt({ level: 'متوسط', total: 10, correct: 11, score: 100 }), false);
let history = Quiz.readAttemptHistory();
assert.equal(history.length, 1);
assert.equal(history[0].percentage, 80);
assert.equal(history[0].mode, 'timed');
assert.equal(history[0].category, 'surah');
const legacy = { level: 'متوسط', total: 4, correct: 3, score: 45, percentage: 75, timestamp: 1 };
memory.set(Core.STORAGE_KEYS.QUIZ_HISTORY, JSON.stringify([legacy]));
const details = Array.from({ length: 4 }, () => ({
  text: 'سؤال تجريبي', options: ['أ', 'ب'], answer: 'ب', chosen: 'ب',
  explanation: 'التفسير عند الإجابة', isCorrect: true, timedOut: false,
}));
details[0].answer = 'أ';
details[0].isCorrect = false;
const attempt = { level: 'متوسط', total: 4, correct: 3, score: 45, details, dataVersion: 'v1' };
assert.equal(Quiz.recordAttempt(attempt), true);
details[0].answer = 'ب';
details[0].isCorrect = true;
assert.equal(Quiz.recordAttempt({ ...attempt, correct: 4, score: 60, dataVersion: 'v2' }), true);
const [after, before, old] = Quiz.readAttemptHistory();
assert.deepEqual(old, legacy);
assert.deepEqual([before.percentage, after.percentage], [75, 100]);
assert.deepEqual([before.details[0].answer, after.details[0].answer], ['أ', 'ب']);
assert.deepEqual([before.dataVersion, after.dataVersion], ['v1', 'v2']);
details[0] = { ...details[0], chosen: null, isCorrect: false, timedOut: true };
assert.equal(Quiz.recordAttempt(attempt), true);
assert.deepEqual(Quiz.readAttemptHistory()[0].details[0], details[0]);
const originalWrite = global.localStorage.setItem;
global.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
assert.equal(Quiz.recordAttempt(attempt), false);
assert.equal(Quiz.readAttemptHistory().length, 4);
global.localStorage.setItem = originalWrite;
for (let i = 0; i < 35; i++) Quiz.recordAttempt({ level: 'متقدم', total: 5, correct: i % 6, score: (i % 6) * 20 });
history = Quiz.readAttemptHistory();
assert.equal(history.length, 30, 'History must be capped to the latest 30 valid attempts');
console.log('PASS: 114 surahs intact; synchronized config; 6,000 questions valid; category filtering and attempt metadata validated.');
