"""Offline coverage for color lists, no recorded color and missing data."""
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
    field, label = 'colors', 'الألوان المذكورة'
    records = {row[cols.index('number')]: row[cols.index(field)] for row in source['data']}
    assert len(records) == 114
    audit = browser.new_page(offline=True)
    audit.goto((root/'index.html').as_uri())
    portable = audit.evaluate('QuranCore.normalizeData(window.__QURAN_DATA__).map(s => s.colors)')
    audit.goto((root/'methodology.html').as_uri())
    witnesses = audit.evaluate('window.colorWitnesses')
    assert len(witnesses) == len(portable) == 114
    locations = {}
    for number, row in enumerate(witnesses, 1):
        assert row['number'] == number and row['surah'] == source['data'][number-1][cols.index('name')]
        audit.select_option('#colorSurah', str(number))
        lines, cells = [], []
        for color, entries in row['colors'].items():
            forms = dict.fromkeys(entry['text'] for entry in entries)
            cells.append(color + ' (' + ' / '.join(forms) + ')')
            for entry in entries:
                verse = entry['verse']
                assert 1 <= verse <= source['data'][number-1][cols.index('verses')]
                locations.setdefault(color, []).append((number, verse))
                digits = str(verse).translate(str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩'))
                lines.append(f"{color} — «{entry['text']}» (الآية {digits})")
        assert audit.locator('#colorVerses li').all_text_contents() == (lines or ['ـــ'])
        assert portable[number-1] == records[number] == ('، '.join(cells) or 'ـــ')
    assert locations == {
        'الأصفر': [(2,69),(30,51),(39,21),(57,20),(77,33)],
        'الأبيض': [(2,187),(3,106),(3,107),(7,108),(12,84),(20,22),(26,33),(27,12),(28,32),(35,27),(37,46)],
        'الأسود': [(2,187),(3,106),(3,106),(16,58),(35,27),(39,60),(43,17),(87,5)],
        'الأخضر': [(6,99),(12,43),(12,46),(18,31),(22,63),(36,80),(55,64),(55,76),(76,21)],
        'الأحمر': [(35,27)], 'الأزرق': [(20,102)]
    }
    audit.close()
    ids = [1, 2, 5, 7, 12, 18, 20, 35]
    expected = {i: records[i] for i in ids}
    assert expected[7] == 'الأبيض (بَيضاءُ)' and expected[1] == 'ـــ'
    expected[1] = 'ـــ'
    expected[5] = None
    page = browser.new_page(offline=True)
    page.add_init_script("""
        localStorage.setItem('quranTutorialSeen','1');
        Object.defineProperty(window,'__QURAN_DATA__',{configurable:true,set(raw){
            const col = raw.columns.indexOf('FIELD');
            raw.data = raw.data.filter(r => [1,2,5,7,12,18,20,35].includes(r[raw.columns.indexOf('number')]));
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
    target = Path(temp)/'colors.xlsx'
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
    page.select_option('#cmpSurah2','2')
    page.select_option('#cmpSurah3','5')
    row = page.locator(f'#cmpBody tr[data-field="{field}"]')
    assert row.locator('td').all_text_contents()[1:] == [expected[1],expected[2],'ـــ']
    page.select_option('#cmpSurah2','7')
    assert row.locator('td').all_text_contents()[1:] == [expected[1],expected[7],'ـــ']
    page.goto((root/'stats.html').as_uri())
    chart = page.locator('canvas[aria-label*="الألوان ذكرًا"]')
    chart.wait_for(state='attached')
    counts = chart.evaluate("""c => {const d=Chart.getChart(c).data;
        return Object.fromEntries(d.labels.map((k,i)=>[k,d.datasets[0].data[i]]));}""")
    assert counts == {'الأبيض':5, 'الأصفر':1, 'الأسود':2, 'الأخضر':2, 'الأزرق':1, 'الأحمر':1}
    assert 'ـــ' not in counts
    assert 'سور بلا لون مسجّل: 1، وسور بلا بيانات: 1' in chart.locator('xpath=ancestor::article').inner_text()
    page.goto((root/'quiz.html').as_uri())
    page.wait_for_function('window.QuranQuiz?.Q.config?.questions')
    results = page.evaluate("""() => {
        const {Q,buildQuiz} = QuranQuiz;
        const templates = Q.config.questions.filter(t=>t.field==='colors');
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
            assert 'الصيغة المسجّلة' not in q['explanation']
            assert 'المائدة' not in q['text'] and 'المائدة' not in q['options']
            if kind == 'itemWhere':
                color = q['text'].split('«')[1].split('»')[0]
                assert q['text'].startswith('في أيّ السور التالية ذُكر اللون')
                number, verse, field_key, term, _ = q['ref']
                assert field_key == 'colors' and term == color
                assert any(row['verse'] == verse for row in witnesses[number-1]['colors'][color])
                assert q['refs'][0] == q['ref'] and all(ref[1] > 0 for ref in q['refs'])
                assert {surah for surah in q['options'] if color in names[surah]} == {q['answer']}
            else:
                surah = next(s for s in names if 'سورة ' + s + '؟' in q['text'])
                assert surah != 'الفاتحة'
                assert set(q['options']) & names[surah] == {q['answer']}
    browser.close()
print('PASS: single, multiple, no recorded color and missing data offline, including XLSX')
