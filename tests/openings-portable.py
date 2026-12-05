"""Exercise known openings, explicit absence and missing data in the portable app."""
from pathlib import Path
from tempfile import TemporaryDirectory

from openpyxl import load_workbook
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as driver, TemporaryDirectory() as temp:
    browser = driver.chromium.launch(channel="msedge")
    page = browser.new_page(offline=True)
    page.add_init_script("""
        localStorage.setItem('quranTutorialSeen', '1');
        Object.defineProperty(window, '__QURAN_DATA__', {configurable:true, set(raw) {
            raw.data = raw.data.slice(0, 6);
            const col = raw.columns.indexOf('disconnectedLetters');
            ['لا', 'الم', null, 'حم', 'حم عسق', 'ص'].forEach((v,i) => raw.data[i][col] = v);
            Object.defineProperty(window, '__QURAN_DATA__', {value:raw});
        }});
    """)
    page.goto((root / 'index.html').as_uri())
    header = page.locator(f'th[data-field="disconnectedLetters"]')
    col = header.evaluate('h => h.cellIndex + 1')
    cells = page.locator(f'#tableBody tr td:nth-child({col})')
    cells.first.wait_for()
    assert cells.all_text_contents()[:3] == ['ـــ', 'الم', 'ـــ']
    for _ in range(2):
        header.locator('.th-sort-btn').click()
        assert cells.last.inner_text() == 'ـــ'
    with page.expect_download() as event:
        page.locator('#btnExportExcel').click()
    target = Path(temp) / 'openings.xlsx'
    event.value.save_as(target)
    wb = load_workbook(target)
    sheet = wb.active
    headers = [cell.value for cell in sheet[1]]
    column = headers.index('حروف مقطعة') + 1
    by_name = {sheet.cell(i, headers.index('اسم السورة') + 1).value: sheet.cell(i, column).value
               for i in range(2, sheet.max_row + 1)}
    assert [by_name[n] for n in ('الفاتحة', 'البقرة', 'آل عمران')] == ['ـــ', 'الم', None]
    assert sheet.cell(1, column).comment is None
    wb.close()
    page.goto((root / 'compare.html').as_uri())
    page.select_option('#cmpSurah3', '3')
    row = page.locator(f'#cmpBody tr[data-field="disconnectedLetters"]')
    assert row.locator('td').all_text_contents()[1:] == ['ـــ', 'الم', 'ـــ']
    page.goto((root / 'stats.html').as_uri())
    chart = page.locator('canvas[aria-label^="الحروف المقطعة"]')
    chart.wait_for(state='attached')
    def groups():
        return chart.evaluate("""c => {
            const {labels,datasets} = Chart.getChart(c).data;
            return Object.fromEntries(labels.map((k,i) => [k,datasets[0].data[i]]));
        }""")
    assert groups() == {'حم (تشمل حم عسق)': 2, 'الم': 1, 'ص': 1}
    assert 'سور بلا حروف مقطعة: 1، وسور بياناتها غائبة: 1' in chart.locator('xpath=ancestor::article').inner_text()
    page.locator('#hamimToggle').click()
    assert groups() == {'حم': 1, 'حم عسق': 1, 'الم': 1, 'ص': 1}
    page.goto((root / 'quiz.html').as_uri())
    page.wait_for_function('window.QuranQuiz?.Q.config?.questions')
    pools = page.evaluate("""() => {
        const {Q,buildQuiz} = QuranQuiz;
        const templates = [...new Map(Q.config.questions.filter(t => ['disconnected','surahByDisconnected'].includes(t.gen)).map(t => [t.gen, t])).values()];
        return Object.fromEntries(templates.map(t => {
            Q.config = {...Q.config,questions:[t]};
            return [t.gen,buildQuiz(t.level,4)];
        }));
    }""")
    assert set(pools) == {'disconnected', 'surahByDisconnected'}
    for gen, questions in pools.items():
        assert len(questions) == 4
        for q in questions:
            assert 'آل عمران' not in q['text'] and 'آل عمران' not in q['options']
            assert q['answer'] not in ['لا', 'ـــ', 'الفاتحة']
            assert 'غياب البيانات' not in q['explanation']
            if gen == 'disconnected':
                assert set(q['options']) == {'الم', 'حم', 'حم عسق', 'ص'}
    browser.close()
print('PASS: three opening states across table, comparison, statistics, quiz and XLSX')
