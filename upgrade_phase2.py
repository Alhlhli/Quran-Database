import json,re,os
root='/mnt/data/quran_phase2_work'
# Load question configuration and assign meaningful topical categories.
p=os.path.join(root,'quiz/questions.json')
cfg=json.load(open(p,encoding='utf-8'))
labels={
 'surah':'السور وترتيب المصحف',
 'statistics':'الإحصاءات والأعداد',
 'prophets':'الأنبياء والقصص',
 'language':'المفردات والعبارات',
 'topics':'الموضوعات القرآنية',
 'revelation':'الوحي وترتيب النزول'
}
def category(q):
 g=q.get('gen'); f=q.get('field')
 if g in ('prophetIn','prophetWhere','mostProphet','notProphetIn','prophetsPair'): return 'prophets'
 if g in ('freqItem','phraseSurah') or f in ('firstWord','lastWord','longestVerse','shortestVerse'): return 'language'
 if g in ('nextInRevelation',) or f=='revelationOrder': return 'revelation'
 if g in ('itemIn','itemWhere') or f in ('animals','colors','allahNames','numbers'): return 'topics'
 if g in ('field','extreme','whichByField','prefixCount') and f not in ('number','verses','sajdahs','juzCount','pageCount'): return 'statistics'
 if g in ('disconnected','surahByDisconnected','nextInMushaf','hasSajdah','type','textField'): return 'surah'
 if f in ('verses','number','sajdahs','juzCount','pageCount'): return 'surah'
 return 'statistics'
for q in cfg['questions']:
 q['category']=category(q)
cfg['categories']=labels
open(p,'w',encoding='utf-8').write(json.dumps(cfg,ensure_ascii=False,indent=2)+'\n')
# Sync embedded portable config exactly once.
bundle=os.path.join(root,'data-bundle.js')
s=open(bundle,encoding='utf-8').read()
embedded='/* Embedded quiz configuration: supports file:// portable mode */\nglobalThis.__QURAN_QUIZ__ = '+json.dumps(cfg,ensure_ascii=False,separators=(',',':'))+';'
s=re.sub(r'/\* Embedded quiz configuration: supports file:// portable mode \*/\s*globalThis\.__QURAN_QUIZ__\s*=\s*.*?;\s*$',embedded+'\n',s,flags=re.S)
open(bundle,'w',encoding='utf-8').write(s)
# HTML controls and timer UI.
h=os.path.join(root,'quiz.html'); html=open(h,encoding='utf-8').read()
old='''                <div class="start-row">
                    <label for="amountSelect">عدد الأسئلة:</label>
                    <select class="select-input" id="amountSelect"></select>
                    <button type="button" class="btn btn-primary" id="startBtn"><i class="fa-solid fa-play" aria-hidden="true"></i> ابدأ المسابقة</button>'''
new='''                <div class="quiz-settings-grid" aria-label="إعدادات المسابقة">
                    <div class="quiz-setting"><label for="amountSelect">عدد الأسئلة:</label><select class="select-input" id="amountSelect"></select></div>
                    <div class="quiz-setting"><label for="categorySelect">مجال الأسئلة:</label><select class="select-input" id="categorySelect"><option value="all">جميع المجالات</option></select></div>
                    <div class="quiz-setting"><label for="modeSelect">نمط المسابقة:</label><select class="select-input" id="modeSelect"><option value="classic">مسابقة عادية</option><option value="timed">تحدي الوقت (15 ثانية للسؤال)</option></select></div>
                </div>
                <div class="start-row">
                    <button type="button" class="btn btn-primary" id="startBtn"><i class="fa-solid fa-play" aria-hidden="true"></i> ابدأ المسابقة</button>'''
assert old in html
html=html.replace(old,new)
html=html.replace('''                    <div class="q-bar-track" aria-hidden="true"><div class="q-bar" id="qBar"></div></div>
                    <h2 class="q-text" id="qText"></h2>''','''                    <div class="q-bar-track" aria-hidden="true"><div class="q-bar" id="qBar"></div></div>
                    <div class="quiz-timer" id="quizTimer" hidden aria-live="off"><span><i class="fa-regular fa-clock" aria-hidden="true"></i> الوقت المتبقي</span><strong id="timerValue">15</strong><div class="timer-track"><div id="timerBar"></div></div></div>
                    <h2 class="q-text" id="qText"></h2>''')
open(h,'w',encoding='utf-8').write(html)
# JS enhancements
p=os.path.join(root,'quiz.js'); js=open(p,encoding='utf-8').read()
js=js.replace("        muted: false,\n", "        muted: false,\n        mode: 'classic',\n        category: 'all',\n        timerId: null,\n        timeLeft: 15,\n")
js=js.replace('''    function buildQuiz(level, count) {
        const templates = (Q.config?.questions || []).filter(q => q.level === level);''','''    function buildQuiz(level, count, category = 'all') {
        const templates = (Q.config?.questions || []).filter(q => q.level === level &&
            (category === 'all' || q.category === category));''')
js=js.replace('''        const count = +$('amountSelect').value || 10;
        Q.quiz = buildQuiz(Q.level, count);''','''        const count = +$('amountSelect').value || 10;
        Q.mode = $('modeSelect')?.value || 'classic';
        Q.category = $('categorySelect')?.value || 'all';
        Q.quiz = buildQuiz(Q.level, count, Q.category);''')
js=js.replace('''        $('qLevelTag').textContent = Q.level;
        $('qText').textContent = q.text;''','''        $('qLevelTag').textContent = Q.level;
        $('qText').textContent = q.text;
        startQuestionTimer();''')
# Add timer funcs before renderQuestion
needle='''    function renderQuestion() {'''
timer='''    const QUESTION_TIME = 15;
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

    function renderQuestion() {'''
assert needle in js; js=js.replace(needle,timer,1)
js=js.replace('''    function answer(btn, opt, q) {
        if (Q.answered) return;
        Q.answered = true;
        const pts = Q.config.points[Q.level];
        const isCorrect = opt === q.answer;
        Q.history.push({ q, chosen: opt, isCorrect });''','''    function answer(btn, opt, q, timedOut = false) {
        if (Q.answered) return;
        Q.answered = true;
        stopQuestionTimer();
        const pts = Q.config.points[Q.level];
        const isCorrect = !timedOut && opt === q.answer;
        Q.history.push({ q, chosen: timedOut ? 'انتهى الوقت' : opt, isCorrect, timedOut });''')
js=js.replace('''        const fb = $('qFeedback');
        if (isCorrect) {''','''        const fb = $('qFeedback');
        if (timedOut) {
            fb.className = 'q-feedback bad';
            fb.replaceChildren(C.iconEl('fa-clock'), ' انتهى الوقت! الإجابة الصحيحة: ', C.el('strong', { text: q.answer }), ` — ${q.explanation}`);
        } else if (isCorrect) {''',1)
js=js.replace("        } else {\n            btn.classList.add('wrong');", "        } else if (!timedOut) {\n            btn.classList.add('wrong');",1)
js=js.replace("        $('nextBtn').focus();", "        $('nextBtn').focus();",1)
js=js.replace('''        attempts.unshift({
            id:''','''        attempts.unshift({
            mode: result.mode === 'timed' ? 'timed' : 'classic',
            category: typeof result.category === 'string' ? result.category : 'all',
            id:''')
js=js.replace('''        recordAttempt({ level: Q.level, total: Q.quiz.length, correct: Q.correct, score: Q.score });''','''        recordAttempt({ level: Q.level, total: Q.quiz.length, correct: Q.correct, score: Q.score, mode: Q.mode, category: Q.category });''')
js=js.replace("C.el('strong', { text: `${item.level} · ${item.correct}/${item.total} صحيحة` }),", "C.el('strong', { text: `${item.level} · ${item.correct}/${item.total} صحيحة${item.mode === 'timed' ? ' · تحدي الوقت' : ''}` }),")
js=js.replace('''        const sel = $('amountSelect');
        sel.replaceChildren(...Q.config.amounts.map(n =>''','''        const catSel = $('categorySelect');
        catSel.replaceChildren(C.el('option', { value: 'all', text: 'جميع المجالات' }), ...Object.entries(Q.config.categories || {}).map(([key, label]) => C.el('option', { value: key, text: label })));
        const sel = $('amountSelect');
        sel.replaceChildren(...Q.config.amounts.map(n =>''')
# export additional helpers for tests
js=js.replace('''        recordAttempt,
    };''','''        recordAttempt,
        startQuestionTimer,
        stopQuestionTimer,
    };''')
open(p,'w',encoding='utf-8').write(js)
# CSS
cssp=os.path.join(root,'style.css'); css=open(cssp,encoding='utf-8').read()
css += '''\n\n/* Phase 2 — quiz categories and timed mode */
.quiz-settings-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:22px 0 14px}
.quiz-setting{display:flex;flex-direction:column;gap:7px;min-width:0}
.quiz-setting label{font-weight:700;color:var(--text-main);font-size:.9rem}
.quiz-setting .select-input{width:100%;min-width:0}
.quiz-timer{display:grid;grid-template-columns:1fr auto;align-items:center;gap:6px 12px;margin:14px 0;padding:11px 14px;border:1px solid var(--border-color);border-radius:12px;background:var(--bg-soft,#f7f8f8)}
.quiz-timer span{color:var(--text-muted);font-size:.88rem}
.quiz-timer strong{font-size:1.25rem;color:var(--color-accent);font-variant-numeric:tabular-nums}
.timer-track{grid-column:1/-1;height:7px;background:var(--border-color);border-radius:99px;overflow:hidden}
.timer-track>div{height:100%;width:100%;background:var(--color-accent);border-radius:99px;transition:width .25s linear}
.quiz-timer.urgent strong{color:#c0392b}.quiz-timer.urgent .timer-track>div{background:#c0392b}
@media(max-width:650px){.quiz-settings-grid{grid-template-columns:1fr}.quiz-settings-grid{gap:10px}}
'''
open(cssp,'w',encoding='utf-8').write(css)
# changelog
open(os.path.join(root,'CHANGELOG-PHASE-2.md'),'w',encoding='utf-8').write('''# المرحلة الثانية — تطوير المسابقات\n\n- إضافة تصنيفات موضوعية لقوالب الأسئلة الحالية (السور، الإحصاءات، الأنبياء، المفردات، الموضوعات، وترتيب النزول).\n- إضافة اختيار مجال الأسئلة أو المسابقة الشاملة.\n- إضافة نمط تحدي الوقت بمدة 15 ثانية لكل سؤال، مع إظهار الإجابة الصحيحة عند انتهاء الوقت واحتساب السؤال غير صحيح.\n- حفظ نمط المسابقة والمجال ضمن سجل المحاولات مع الحفاظ على توافق السجلات القديمة.\n- الحفاظ على مستويات الصعوبة ونقاطها وبنية بيانات السور الأصلية.\n- مزامنة ملف quiz/questions.json مع الإعداد المضمّن في data-bundle.js لتشغيل النسخة المحمولة.\n''')
print('phase2 files updated')
