"""Verify the stored fractional juz measure, one juz and missing data offline."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from openpyxl import load_workbook
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = json.loads((root.parents[1] / 'quran-data.json').read_text(encoding='utf8'))
with sync_playwright() as driver, TemporaryDirectory() as temp:
    browser = driver.chromium.launch(channel='msedge')
    field = 'juzCount'
    index = source['columns'].index(field)
    source_values = [row[index] for row in source['data']]
    third, fourth = str(source_values[2]), str(source_values[3])
    page = browser.new_page(offline=True)
    page.goto((root / 'index.html').as_uri())
    assert page.evaluate("""field => {const raw = window.__QURAN_DATA__;
        return raw.data.map(row => row[raw.columns.indexOf(field)]);}""", field) == source_values
    page.add_init_script("""
        localStorage.setItem('quranTutorialSeen', '1');
        Object.defineProperty(window,'__QURAN_DATA__',{configurable:true,set(raw){
            const col = raw.columns.indexOf('FIELD');
            raw.data = raw.data.slice(0,5);
            raw.data[0][col] = 1;
            raw.data[4][col] = null;

            Object.defineProperty(window,'__QURAN_DATA__',{value:raw});
        }});
    """.replace("FIELD", field))
    page.reload()
    header = page.locator(f'th[data-field="{field}"]')
    col = header.evaluate('h => h.cellIndex+1')
    cells = page.locator(f'#tableBody tr td:nth-child({col})')
    cells.first.wait_for()
    assert cells.all_text_contents() == ['1','2.382',third,fourth,'ـــ']
    assert 'الإجمالي غير مكتمل' in page.locator('#statJuzHizb').inner_text()
    header.locator('.th-sort-btn').click()
    assert cells.all_text_contents() == ['1',third,fourth,'2.382','ـــ']
    header.locator('.th-sort-btn').click()
    assert cells.all_text_contents() == ['2.382',fourth,third,'1','ـــ']
    with page.expect_download() as event:
        page.locator('#btnExportExcel').click()
    target = Path(temp) / 'juz.xlsx'
    event.value.save_as(target)
    book = load_workbook(target)
    sheet = book.active
    headers = [c.value for c in sheet[1]]
    col = headers.index('عدد الأجزاء')+1
    assert sheet.cell(1,col).comment is None
    by_number = {sheet.cell(r,headers.index('رقمها')+1).value:sheet.cell(r,col) for r in range(2,7)}
    assert {k:c.value for k,c in by_number.items()} == {1:1,2:2.382,3:source_values[2],4:source_values[3],5:None}
    assert all(c.data_type == 'n' for c in by_number.values() if c.value is not None)
    book.close()
    page.goto((root/'compare.html').as_uri())
    row = page.locator(f'#cmpBody tr[data-field="{field}"]')
    page.select_option('#cmpSurah2','5')
    assert row.locator('td').all_text_contents()[1:] == ['1','ـــ']
    assert row.locator('.compare-win').count() == 0
    page.select_option('#cmpSurah2','3')
    assert row.locator('.compare-win').inner_text() == third
    page.goto((root/'stats.html').as_uri())
    chart = page.locator('canvas[aria-label*="مقدار السورة بالأجزاء"]')
    chart.wait_for(state='attached')
    assert chart.evaluate('c => Chart.getChart(c).data.datasets[0].data') == [2.382,source_values[3],source_values[2],1]
    assert 'جزء البداية والنهاية' not in chart.locator('xpath=ancestor::article').inner_text()
    browser.close()
print('PASS: source parity, offline table, sorting, comparison, statistics and numeric XLSX')
