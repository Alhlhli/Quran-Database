"""Offline coverage for divine-name lists, no recorded name and missing data."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = json.loads((root.parents[1] / 'quran-data.json').read_text(encoding='utf-8'))
cols = source['columns']
with sync_playwright() as driver, TemporaryDirectory() as temp:
    browser = driver.chromium.launch(channel='msedge')
    field, label = 'allahNames', 'أسماء الله المذكورة'
    records = {row[cols.index('number')]: row[cols.index(field)] for row in source['data']}
    witnesses = json.loads((root/'divine-name-witnesses.json').read_text(encoding='utf8'))['surahs']
    assert len(records) == len(witnesses) == 114
    for number, recorded in records.items():
        assert recorded == ('، '.join(witnesses[str(number)]) or 'ـــ')
    assert {s: names['الخلاق'] for s,names in witnesses.items() if 'الخلاق' in names} == {'15':86,'36':81}
    assert not {'الحكيم','العظيم','القدير','الغني','النور','الوارث'} & witnesses['36'].keys()
    assert witnesses['36']['القادر'] == 81 and witnesses['100']['الخبير'] == 11
    ids = [1, 3, 103, 104, 110, 114]
    expected = {i: records[i] for i in ids}
    assert expected[104] == 'الله' and expected[103] == 'ـــ'
    expected[103] = 'ـــ'
    expected[3] = None
    page = browser.new_page(offline=True)
    page.add_init_script("""
        localStorage.setItem('quranTutorialSeen','1');
        Object.defineProperty(window,'__QURAN_DATA__',{configurable:true,set(raw){
            const col = raw.columns.indexOf('FIELD');
            raw.data = raw.data.filter(r => [1,3,103,104,110,114].includes(r[raw.columns.indexOf('number')]));
            raw.data[1][col] = null;
            Object.defineProperty(window,'__QURAN_DATA__',{value:raw});
        }});
    """.replace('FIELD', field))
    page.goto((root/'index.html').as_uri())
    header = page.locator(f'th[data-field="{field}"]')
    column = header.evaluate('h => h.cellIndex+1')
    cells = page.locator(f'#tableBody tr td:nth-child({column})')
    cells.first.wait_for()
    assert cells.all_text_contents() == [v or 'ـــ' for v in expected.values()]
    for _ in range(2):
        header.locator('.th-sort-btn').click()
        assert cells.last.inner_text() == 'ـــ'
    with page.expect_download() as download:
        page.locator('#btnExportExcel').click()
    target = Path(temp)/'divine-names.xlsx'
    download.value.save_as(target)
    book = load_workbook(target)
    sheet = book.active
    headers = [cell.value for cell in sheet[1]]
    col = headers.index(label)+1
    assert {sheet.cell(r,headers.index('رقمها')+1).value:sheet.cell(r,col).value
            for r in range(2,sheet.max_row+1)} == expected
    assert sheet.cell(1,col).comment is None
    book.close()
    page.goto((root/'compare.html').as_uri())
    page.select_option('#cmpSurah2','103')
    page.select_option('#cmpSurah3','3')
    row = page.locator(f'#cmpBody tr[data-field="{field}"]')
    assert row.locator('td').all_text_contents()[1:] == [expected[1],expected[103],'ـــ']
    page.select_option('#cmpSurah2','104')
    assert row.locator('td').all_text_contents()[1:] == [expected[1],'الله','ـــ']
    page.goto((root/'stats.html').as_uri())
    chart = page.locator('canvas[aria-label*="الأسماء الحسنى ذكرًا"]')
    chart.wait_for(state='attached')
    page.select_option('#limitSelect', '114')
    counts = chart.evaluate("""c => {const d=Chart.getChart(c).data;
        return Object.fromEntries(d.labels.map((k,i)=>[k,d.datasets[0].data[i]]));}""")
    assert counts['الله'] == 3 and counts['مالك يوم الدين'] == counts['إله الناس'] == 1
    assert 'ـــ' not in counts
    assert 'سور بلا اسم مسجّل: 1، وسور بلا بيانات: 1' in chart.locator('xpath=ancestor::article').inner_text()
    page.goto((root/'quiz.html').as_uri())
    page.wait_for_function('window.QuranQuiz?.Q.config?.questions')
    results = page.evaluate("""() => {
        const {Q,buildQuiz} = QuranQuiz;
        const templates = Q.config.questions.filter(t=>t.field==='allahNames');
        return templates.map(t=>{
            Q.config={...Q.config,questions:[t]};
            return [t.gen,buildQuiz(t.level,10)];
        });
    }""")
    assert {kind for kind,_ in results} == {'itemIn','itemWhere'}
    names = {row[cols.index('name')]: set(row[cols.index(field)].split('، '))
             for row in source['data'] if row[cols.index('number')] in ids}
    for kind, questions in results:
        assert questions
        for q in questions:
            assert 'الصفات والمشتقات' not in q['explanation']
            assert 'آل عمران' not in q['text'] and 'آل عمران' not in q['options']
            if kind == 'itemWhere':
                name = q['text'].split('«')[1].split('»')[0]
                assert {s for s in q['options'] if name in names[s]} == {q['answer']}
            else:
                surah = next(s for s in names if 'سورة ' + s + '؟' in q['text'])
                assert surah != 'العصر'
                assert set(q['options']) & names[surah] == {q['answer']}
    browser.close()
print('PASS: single, multiple, no recorded divine name and missing data offline, including XLSX')
