"""Offline coverage for animal lists, no recorded animal and missing data."""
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
    field, label = 'animals', 'الحيوانات المذكورة'
    records = {row[cols.index('number')]: row[cols.index(field)] for row in source['data']}
    assert len(records) == 114
    audit = browser.new_page(offline=True)
    audit.goto((root/'index.html').as_uri())
    portable = audit.evaluate('QuranCore.normalizeData(window.__QURAN_DATA__).map(s => s.animals)')
    audit.goto((root/'methodology.html').as_uri())
    witnesses = audit.evaluate('window.animalWitnesses')
    assert len(witnesses) == len(portable) == 114
    locations = {}
    for number, row in enumerate(witnesses, 1):
        assert row['number'] == number and row['surah'] == source['data'][number-1][cols.index('name')]
        audit.select_option('#animalSurah', str(number))
        lines, cells = [], []
        for animal, entries in row['animals'].items():
            forms = dict.fromkeys(entry['text'] for entry in entries)
            cells.append(animal + ' (' + ' / '.join(forms) + ')')
            for entry in entries:
                verse = entry['verse']
                assert 1 <= verse <= source['data'][number-1][cols.index('verses')]
                locations.setdefault(animal, []).append((number, verse))
                digits = str(verse).translate(str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩'))
                lines.append(f"{animal} — «{entry['text']}» (الآية {digits})")
        assert audit.locator('#animalVerses li').all_text_contents() == (lines or ['ـــ'])
        assert portable[number-1] == records[number] == ('، '.join(cells) or 'ـــ')
    assert (38,24) in locations['النعجة'] and (12,65) in locations['البعير']
    assert (27,10) in locations['الحية'] and (55,39) not in locations['الحية']
    assert (35,27) not in locations['الحمار'] and (74,50) in locations['الحمار']
    assert witnesses[99]['animals'] == {}
    audit.close()
    ids = [1, 3, 5, 74, 88, 100, 105]
    expected = {i: records[i] for i in ids}
    assert expected[100] == 'ـــ' and expected[1] == 'ـــ'
    expected[1] = 'ـــ'
    expected[100] = 'ـــ'
    expected[5] = None
    page = browser.new_page(offline=True)
    page.add_init_script("""
        localStorage.setItem('quranTutorialSeen','1');
        Object.defineProperty(window,'__QURAN_DATA__',{configurable:true,set(raw){
            const col = raw.columns.indexOf('FIELD');
            raw.data = raw.data.filter(r => [1,3,5,74,88,100,105].includes(r[raw.columns.indexOf('number')]));
            raw.data[2][col] = null;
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
    target = Path(temp)/'animals.xlsx'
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
    page.select_option('#cmpSurah2','74')
    page.select_option('#cmpSurah3','5')
    row = page.locator(f'#cmpBody tr[data-field="{field}"]')
    assert row.locator('td').all_text_contents()[1:] == [expected[1],expected[74],'ـــ']
    page.select_option('#cmpSurah2','100')
    assert row.locator('td').all_text_contents()[1:] == [expected[1],expected[100],'ـــ']
    page.goto((root/'stats.html').as_uri())
    chart = page.locator('canvas[aria-label*="الحيوانات ذكرًا"]')
    chart.wait_for(state='attached')
    counts = chart.evaluate("""c => {const d=Chart.getChart(c).data;
        return Object.fromEntries(d.labels.map((k,i)=>[k,d.datasets[0].data[i]]));}""")
    assert counts == {'الخيل':1, 'الأنعام':1, 'الحمار':1, 'الإبل':1, 'الفيل':1, 'الطير':2}
    assert 'ـــ' not in counts
    assert 'سور بلا أسماء حيوانات: 2، وسور بلا بيانات: 1' in chart.locator('xpath=ancestor::article').inner_text()
    page.goto((root/'quiz.html').as_uri())
    page.wait_for_function('window.QuranQuiz?.Q.config?.questions')
    results = page.evaluate("""() => {
        const {Q,buildQuiz} = QuranQuiz;
        const templates = Q.config.questions.filter(t=>t.field==='animals' && ['itemIn','itemWhere'].includes(t.gen));
        return templates.map(t=>{
            Q.config={...Q.config,questions:[t]};
            return [t.gen,buildQuiz(t.level,10)];
        });
    }""")
    assert {kind for kind,_ in results} == {'itemIn', 'itemWhere'}
    names = {row[cols.index('name')]: {n.split(' (')[0] for n in row[cols.index(field)].split('، ')}
             for row in source['data'] if row[cols.index('number')] in ids}
    for kind, questions in results:
        assert questions
        for q in questions:
            assert 'للمفرد والجمع' not in q['explanation']
            assert 'المائدة' not in q['text'] and 'المائدة' not in q['options']
            if kind == 'itemWhere':
                animal = q['text'].split('«')[1].split('»')[0]
                assert {surah for surah in q['options'] if animal in names[surah]} == {q['answer']}
            else:
                surah = next(s for s in names if 'سورة ' + s + '؟' in q['text'])
                assert surah != 'الفاتحة'
                assert set(q['options']) & names[surah] == {q['answer']}
    browser.close()
print('PASS: single, multiple, no recorded animal and missing data offline, including XLSX')
