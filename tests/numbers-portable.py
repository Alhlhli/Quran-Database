"""Offline coverage for number lists, no recorded number and missing data."""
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
    field, label = 'numbers', 'الأرقام المذكورة'
    records = {row[cols.index('number')]: row[cols.index(field)] for row in source['data']}
    assert len(records) == 114
    audit = browser.new_page(offline=True)
    audit.goto((root/'index.html').as_uri())
    portable = audit.evaluate('QuranCore.normalizeData(window.__QURAN_DATA__).map(s => s.numbers)')
    audit.goto((root/'methodology.html').as_uri())
    witnesses = audit.evaluate('window.numberWitnesses')
    assert len(witnesses) == len(portable) == 114
    for number, row in enumerate(witnesses, 1):
        items = row['numbers']
        assert row['number'] == number
        assert records[number] == portable[number-1] == ('، '.join(items) or 'ـــ')
        audit.select_option('#numberSurah', str(number))
        rendered = audit.locator('#numberVerses li').all_text_contents()
        expected_lines = []
        for number_label, witness in items.items():
            verse = witness['verse']
            assert 1 <= verse <= source['data'][number-1][cols.index('verses')]
            digits = str(verse).translate(str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩'))
            expected_lines.append(f"{number_label} — «{witness['text']}» (الآية {digits})")
        assert rendered == (expected_lines or ['ـــ'])
    def verse(surah, label):
        return witnesses[surah-1]['numbers'][label]['verse']
    assert verse(18,'ثلاثمائة') == verse(18,'تسعة') == 25
    assert verse(29,'ألف') == verse(29,'خمسون') == 14
    assert verse(38,'تسعة وتسعون') == 23 and verse(74,'تسعة عشر') == 30
    assert verse(4,'الثمن') == 12 and verse(36,'الثالث') == 14
    assert 'سبعة' not in witnesses[4]['numbers'] and 'الثاني' not in witnesses[21]['numbers']
    audit.close()
    ids = [1, 3, 5, 6, 97, 112]
    expected = {i: records[i] for i in ids}
    assert expected[97] == 'ألف' and expected[1] == 'ـــ'
    expected[1] = 'ـــ'
    expected[5] = None
    page = browser.new_page(offline=True)
    page.add_init_script("""
        localStorage.setItem('quranTutorialSeen','1');
        Object.defineProperty(window,'__QURAN_DATA__',{configurable:true,set(raw){
            const col = raw.columns.indexOf('FIELD');
            raw.data = raw.data.filter(r => [1,3,5,6,97,112].includes(r[raw.columns.indexOf('number')]));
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
    target = Path(temp)/'numbers.xlsx'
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
    page.select_option('#cmpSurah2','6')
    page.select_option('#cmpSurah3','5')
    row = page.locator(f'#cmpBody tr[data-field="{field}"]')
    assert row.locator('td').all_text_contents()[1:] == [expected[1],expected[6],'ـــ']
    page.select_option('#cmpSurah2','97')
    assert row.locator('td').all_text_contents()[1:] == [expected[1],'ألف','ـــ']
    page.goto((root/'stats.html').as_uri())
    chart = page.locator('canvas[aria-label*="الأرقام ذكرًا"]')
    chart.wait_for(state='attached')
    page.select_option('#limitSelect', '114')
    counts = chart.evaluate("""c => {const d=Chart.getChart(c).data;
        return Object.fromEntries(d.labels.map((k,i)=>[k,d.datasets[0].data[i]]));}""")
    from collections import Counter
    assert counts == Counter(label for s in ids if s != 5 for label in witnesses[s-1]['numbers'])
    assert 'ـــ' not in counts
    assert 'سور بلا عدد مسجّل: 1، وسور بلا بيانات: 1' in chart.locator('xpath=ancestor::article').inner_text()
    browser.close()
print('PASS: single, multiple, no recorded number and missing data offline, including XLSX')
