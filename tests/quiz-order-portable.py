"""Offline quiz witnesses and scoped multiple choice on desktop and touch layouts."""
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
quiz = (root / 'quiz.html').as_uri()


def open_quiz(page):
    page.goto(quiz)
    page.locator('#categorySelect option[value="statistics"]').wait_for(state='attached')
    assert page.locator('#formatSelect option[value="dragOrder"]').count() == 0


def prepare_witness(page, field, generator, repeated, surah):
    return page.evaluate("""([field, generator, repeated, surah]) => {
        const {Q, GEN} = QuranQuiz;
        const template = Q.config.questions.find(t =>
            t.gen === generator && (t.field || t.category) === field);
        const generate = GEN[generator];
        let selected, index;
        for (let i = 0; i < 4000; i++) {
            const q = generate(template);
            if (!q?.refs?.length || (surah != null && q.ref[0] !== surah)) continue;
            if (field === 'numbers' && repeated && (q.ref[0] !== 7 || q.ref[3] !== 'اثنا عشر')) continue;
            index = repeated ? q.refs.findIndex((r, j) => j && r[1] === q.refs[j-1][1] && r[3] === q.refs[j-1][3]) : 0;
            if (index >= 0 && (surah != null || field === 'colors' || q.refs.length > 1)) {
                selected = q;
                break;
            }
        }
        if (!selected) throw new Error('No matching witness for ' + field);
        Q.level = template.level;
        Q.config.questions = [template];
        GEN[generator] = () => selected;
        document.querySelector('#amountSelect').replaceChildren(new Option('1', '1'));
        return {selected, index};
    }""", [field, generator, repeated, surah])


def check_witness(page, field, generator, repeated=False, surah=None):
    open_quiz(page)
    prepared = prepare_witness(page, field, generator, repeated, surah)
    selected, index = prepared['selected'], prepared['index']
    if field == 'sajdahs':
        verses = {7: [206], 22: [18, 77]}[surah]
        assert selected['refs'] == [[surah, verse, field, '', i+1] for i, verse in enumerate(verses)]
    page.locator('#startBtn').click()
    options = page.locator('#qOptions button')
    # Exercise witnesses after both a wrong answer and a correct one.
    choice = selected['answer']
    if (repeated and generator == 'itemWhere') or (field == 'sajdahs' and surah == 22):
        choice = next(option for option in selected['options'] if option != choice)
    page.locator('#qOptions').get_by_role('button', name=choice, exact=True).click()
    assert options.count() == len(selected['options'])
    feedback = page.locator('#qFeedback')
    panel = feedback.locator('.quiz-witness')
    assert panel.is_visible()
    link = panel.get_by_role('link')
    previous = panel.get_by_role('button', name='الموضع السابق')
    next_location = panel.get_by_role('button', name='الموضع التالي')

    def assert_current(i):
        s, v, key, item, occurrence = selected['refs'][i]
        href = link.get_attribute('href')
        params = parse_qs(urlparse(href).query)
        params.pop('theme', None)
        expected = {'s':[str(s)], 'v':[str(v)], 'field':[key], 'o':[str(occurrence)]}
        if item:
            expected['item'] = [item]
        assert params == expected
        text = page.evaluate('([s,v]) => QuranOrderBank.find(row => row[0] === s && row[1] === v)[3]', [s, v])
        assert panel.locator('blockquote').inner_text() == '﴿' + text + '﴾'
        location = panel.locator('.quiz-witness-location').inner_text()
        assert int(location.split('الآية ')[-1]) == v
        if key == 'sajdahs':
            assert location.startswith('سجدة تلاوة · سورة ')
        if key == 'numbers':
            assert (s, v, item) == (7, 160, 'اثنا عشر')
            wording = {1: 'اثْنَتَيْ عَشْرَةَ', 2: 'اثْنَتَا عَشْرَةَ'}[occurrence]
            assert location.startswith(f'«{wording}»')
            assert ' '.join(panel.locator('mark').all_text_contents()) == wording
        return href

    first_href = assert_current(0)
    if len(selected['refs']) == 1:
        assert previous.count() == next_location.count() == 0
    else:
        assert previous.is_disabled()
        for i in range(1, len(selected['refs'])):
            next_location.click()
            assert_current(i)
        assert next_location.is_disabled()
        for i in reversed(range(len(selected['refs']) - 1)):
            previous.click()
            assert_current(i)
        assert previous.is_disabled()
    for _ in range(index):
        next_location.click()
    current_href = assert_current(index)
    if repeated:
        assert current_href != first_href
        previous.click()
        prior_link = assert_current(index - 1)
        next_location.click()
        assert current_href != prior_link
    else:
        prior_link = None
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    marks = []
    for expected in [prior_link, current_href] if prior_link else [current_href]:
        assert expected
        if expected == prior_link:
            previous.click()
        with page.expect_popup() as popup:
            link.click()
        reader = popup.value
        assert parse_qs(urlparse(reader.url).query) == parse_qs(urlparse(expected).query)
        reader.locator('.is-target').first.wait_for()
        marks.append(reader.locator('.is-target').evaluate_all(
            "els => els.map(e => [Number(e.dataset.position), e.title])"
        ))
        if field == 'numbers':
            occurrence = parse_qs(urlparse(expected).query)['o'][0]
            assert [position for position, _ in marks[-1]] == {'1': [2, 3], '2': [18, 19]}[occurrence]
            assert panel.locator('mark').all_text_contents() == [word for _, word in marks[-1]]
        reader.close()
        if expected == prior_link:
            next_location.click()
    if repeated:
        assert marks[0] != marks[1], 'Same-verse occurrences must highlight different words'
    if field == 'sajdahs':
        for i, verse in enumerate(verses):
            if i:
                next_location.click()
            assert_current(i)
            with page.expect_popup() as popup:
                link.click()
            reader = popup.value
            end_marker = reader.locator('.is-target[data-type="end"]')
            end_marker.wait_for()
            assert end_marker.get_attribute('title') == f'V{verse}'
            reader.close()
    page.locator('#nextBtn').click()
    page.locator('#toggleReviewBtn').click()
    page.locator('#quizReview .quiz-witness').wait_for()
    assert page.evaluate('QuranQuiz.readAttemptHistory()[0].details[0].refs') == selected['refs']
    if field == 'numbers':
        review = page.locator('#quizReview .quiz-witness')
        assert ' '.join(review.locator('mark').all_text_contents()) == 'اثْنَتَيْ عَشْرَةَ'
        review.get_by_role('button', name='الموضع التالي').click()
        assert ' '.join(review.locator('mark').all_text_contents()) == 'اثْنَتَا عَشْرَةَ'


def check_retry_mistakes(page):
    open_quiz(page)
    page.clock.install()
    page.evaluate("""() => {
        const {Q, GEN} = QuranQuiz;
        const template = Q.config.questions.find(t => t.gen === 'hasSajdah');
        const generated = new Map();
        for (let i = 0; i < 400 && generated.size < 3; i++) {
            const q = GEN.hasSajdah(template);
            const surah = q.ref[0];
            if ([7, 22, 96].includes(surah)) generated.set(surah, q);
        }
        Q.config = {...Q.config, questions: [template]};
        const questions = [7, 22, 96].map(n => generated.get(n));
        GEN.hasSajdah = () => questions.shift();
        document.querySelector('#amountSelect').replaceChildren(new Option('3', '3'));
    }""")
    page.select_option('#modeSelect', 'timed')
    page.locator('#startBtn').click()
    original = page.evaluate('QuranQuiz.Q.quiz')
    assert [q['ref'][0] for q in original] == [7, 22, 96]

    def answer(question, correct=True):
        label = question['answer']
        if not correct:
            label = next(option for option in question['options'] if option != label)
        page.locator('#qOptions').get_by_role('button', name=label, exact=True).click()

    answer(original[0])
    page.locator('#nextBtn').click()
    answer(original[1], correct=False)
    page.locator('#nextBtn').click()
    page.clock.run_for(15_000)
    assert page.evaluate('QuranQuiz.Q.history[2].timedOut')
    page.locator('#nextBtn').click()

    retry = page.get_by_role('button', name='أعد الأسئلة التي أخطأت فيها')
    retry.click()
    assert page.evaluate('QuranQuiz.Q.quiz') == original[1:]
    assert page.evaluate('QuranQuiz.Q.history.length === 0 && QuranQuiz.Q.score === 0')
    assert page.locator('#qText').evaluate('element => document.activeElement === element')
    assert int(page.locator('#timerValue').inner_text()) == 15
    answer(original[1])
    feedback = page.locator('#qFeedback')
    assert feedback.locator('blockquote').is_visible()
    assert parse_qs(urlparse(feedback.get_by_role('link').get_attribute('href')).query)['v'] == ['18']
    feedback.get_by_role('button', name='الموضع التالي').click()
    assert int(feedback.locator('.quiz-witness-location').inner_text().split()[-1]) == 77
    with page.expect_popup() as popup:
        feedback.get_by_role('link').click()
    reader = popup.value
    marker = reader.locator('.is-target[data-type="end"]')
    marker.wait_for()
    assert marker.get_attribute('title') == 'V77'
    reader.close()
    page.locator('#nextBtn').click()
    answer(original[2])
    assert parse_qs(urlparse(feedback.get_by_role('link').get_attribute('href')).query)['s'] == ['96']
    page.locator('#nextBtn').click()
    assert not retry.is_visible()
    history = page.evaluate('QuranQuiz.readAttemptHistory()')
    assert (history[0]['total'], history[0]['correct']) == (2, 2)
    assert (history[1]['total'], history[1]['correct']) == (3, 1)
    assert history[0]['details'][0]['refs'] == original[1]['refs']
    assert history[1]['details'][2]['timedOut']
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.clock.resume()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='msedge')
    for mobile in (False, True):
        page = browser.new_page(offline=True, has_touch=mobile, is_mobile=mobile,
                                viewport={'width':390 if mobile else 1280, 'height':900})
        page.add_init_script("localStorage.setItem('quranTutorialSeen','1')")
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        for field, generator, repeated in [('prophets', 'prophetWhere', False),
                                            ('animals', 'itemWhere', True),
                                            ('allahNames', 'itemWhere', False),
                                            ('colors', 'itemWhere', False),
                                            ('numbers', 'itemIn', True),
                                            ('numbers', 'itemWhere', True)]:
            check_witness(page, field, generator, repeated)
        for surah in (7, 22):
            check_witness(page, 'sajdahs', 'hasSajdah', surah=surah)
        check_retry_mistakes(page)
        for kind, target, key in [('surah', '112', 0), ('juz', '30', 2)]:
            open_quiz(page)
            page.select_option('#scopeSelect', kind)
            page.select_option('#scopeTarget', target)
            page.locator('#startBtn').click()
            assert page.evaluate("""([key, target]) => QuranQuiz.Q.quiz.every(q => {
                const [s, v] = q.ref;
                return !q.order && q.options.includes(q.answer) &&
                    QuranOrderBank.some(row => row[0] === s && row[1] === v && row[key] === target &&
                        row[3] === q.answer) &&
                    QuranOrderBank.some(row => row[0] === s && row[1] === v - 1 && row[key] === target &&
                        row[3] === q.quote);
            })""", [key, int(target)])
        page.goto((root/'index.html').as_uri())
        page.wait_for_function("document.querySelector('#statJuzHizb').textContent === '30 / 60'")
        assert not errors, errors
        page.close()
    browser.close()
print('PASS: offline quiz witnesses, same-verse Mushaf highlights, attempt history, mistake retries, and scoped multiple choice on desktop and mobile')
