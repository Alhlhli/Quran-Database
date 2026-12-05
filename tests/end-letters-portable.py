"""Offline coverage for single, multiple and missing verse-ending letters."""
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
    field, label = 'uniqueEndLetters', 'نهايات الحروف الفريدة'
    records = {row[cols.index('number')]: row[cols.index(field)] for row in source['data']}
    assert len(records) == 114
    ids = [1, 2, 3, 97, 114]
    expected = {i: records[i] for i in ids}
    assert expected[1] == '2 (م ن)' and expected[97] == '1 (ر)'
    expected[3] = None
    page = browser.new_page(offline=True)
    page.add_init_script("""
        localStorage.setItem('quranTutorialSeen','1');
        Object.defineProperty(window,'__QURAN_DATA__',{configurable:true,set(raw){
            const col = raw.columns.indexOf('FIELD');
            raw.data = raw.data.filter(r => [1,2,3,97,114].includes(r[raw.columns.indexOf('number')]));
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
    target = Path(temp)/'end-letters.xlsx'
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
    page.select_option('#cmpSurah2','97')
    page.select_option('#cmpSurah3','3')
    row = page.locator(f'#cmpBody tr[data-field="{field}"]')
    assert row.locator('td').all_text_contents()[1:] == [expected[1],expected[97],'ـــ']
    page.goto((root/'stats.html').as_uri())
    chart = page.locator('canvas[aria-label="الحروف المختلفة في نهايات الآيات"]')
    chart.wait_for(state='attached')
    assert chart.evaluate("""c => {const d=Chart.getChart(c).data;
        return Object.fromEntries(d.labels.map((k,i)=>[k,d.datasets[0].data[i]]));}""") == {
        'م':2,'ن':2,'ب':1,'د':1,'ر':2,'ق':1,'ل':1,'س':1}
    assert 'سور بلا بيانات: 1' in chart.locator('xpath=ancestor::article').inner_text()
    browser.close()
print('PASS: unique verse-ending letters across offline pages and XLSX')
