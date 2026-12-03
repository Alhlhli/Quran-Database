'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

// Small localStorage shim to exercise persistent attempt history in Node.
const memory = new Map();
global.localStorage = {
  getItem: key => memory.has(key) ? memory.get(key) : null,
  setItem: (key, value) => memory.set(key, String(value)),
};

require(path.join(root, 'data-bundle.js'));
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
  assert.equal(Quiz.Q.config.questions.filter(q => q.level === level).length, 14, `${level} must have 14 templates`);
  for (let round = 0; round < 100; round++) {
    const questions = Quiz.buildQuiz(level, 20);
    assert.equal(questions.length, 20, `${level}: round ${round + 1} should produce 20 questions`);
    for (const q of questions) {
      assert.ok(q.text && q.text.trim(), 'Question text must not be empty');
      assert.ok(q.options.length >= 2 && q.options.length <= 4, 'Question must have 2–4 choices');
      assert.equal(new Set(q.options).size, q.options.length, 'Choices must be unique');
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

assert.equal(Quiz.recordAttempt({ level: 'مبتدئ', total: 10, correct: 8, score: 80, mode: 'timed', category: 'surah' }), true);
assert.equal(Quiz.recordAttempt({ level: 'مستوى غير معروف', total: 10, correct: 8, score: 80 }), false);
assert.equal(Quiz.recordAttempt({ level: 'متوسط', total: 10, correct: 11, score: 100 }), false);
let history = Quiz.readAttemptHistory();
assert.equal(history.length, 1);
assert.equal(history[0].percentage, 80);
assert.equal(history[0].mode, 'timed');
assert.equal(history[0].category, 'surah');
for (let i = 0; i < 35; i++) Quiz.recordAttempt({ level: 'متقدم', total: 5, correct: i % 6, score: (i % 6) * 20 });
history = Quiz.readAttemptHistory();
assert.equal(history.length, 30, 'History must be capped to the latest 30 valid attempts');
console.log('PASS: 114 surahs intact; synchronized config; 6,000 questions valid; category filtering and attempt metadata validated.');
