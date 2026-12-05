"""Offline coverage for source text, an explicit synthetic tie and missing verse text."""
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
    for field, label in [('longestVerse', 'أطول آية'), ('shortestVerse', 'أقصر آية')]:
        records = {row[cols.index('number')]: row[cols.index(field)] for row in source['data']}
        assert len(records) == 114
        ids = [1, 2, 3, 4, 5, 6]
        expected = {i: records[i] for i in ids}
        tied = ['نص اختباري أول', 'نص اختباري ثان']
        expected[1] = ' | '.join(tied)
        expected[3] = None
        page = browser.new_page(offline=True)
        page.add_init_script("""
            localStorage.setItem('quranTutorialSeen','1');
            Object.defineProperty(window,'__QURAN_DATA__',{configurable:true,set(raw){
                const col = raw.columns.indexOf('FIELD');
                raw.data = raw.data.slice(0,6);
                raw.data[0][col] = TIED;
                raw.data[2][col] = null;
                Object.defineProperty(window,'__QURAN_DATA__',{value:raw});
            }});
        """.replace('FIELD', field).replace('TIED', json.dumps(expected[1])))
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
        target = Path(temp)/'verses.xlsx'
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
        page.select_option('#cmpSurah3','3')
        row = page.locator(f'#cmpBody tr[data-field="{field}"]')
        assert row.locator('td').all_text_contents()[1:] == [expected[1],expected[2],'ـــ']
        page.goto((root/'stats.html').as_uri())
        page.locator('#chartsGrid canvas').first.wait_for(state='attached')
        assert page.locator('#chartsGrid canvas').evaluate_all('cs => cs.every(c => Chart.getChart(c).config.type === "bar")')
        page.close()
    browser.close()
print('PASS: longest and shortest verse across offline pages and XLSX')
