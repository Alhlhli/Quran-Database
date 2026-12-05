"""Offline coverage for listed letters, a complete alphabet and a missing record."""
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
    field, label = 'missingLetters', 'الحروف غير المذكورة'
    records = {row[cols.index('number')]: row[cols.index(field)] for row in source['data']}
    assert len(records) == 114
    ids = [1, 2, 3, 61, 62]
    expected = {i: records[i] for i in ids}
    assert expected[1] == '7 (ث ج خ ز ش ظ ف)' and expected[2] == '0 ()'
    expected[3] = None
    page = browser.new_page(offline=True)
    page.add_init_script("""
        localStorage.setItem('quranTutorialSeen','1');
        Object.defineProperty(window,'__QURAN_DATA__',{configurable:true,set(raw){
            const col = raw.columns.indexOf('FIELD');
            raw.data = raw.data.filter(r => [1,2,3,61,62].includes(r[raw.columns.indexOf('number')]));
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
    target = Path(temp)/'missing-letters.xlsx'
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
    page.goto((root/'letters.html').as_uri())
    page.locator('#missingSurahsList a').first.wait_for()
    assert 'الفاتحة' in page.locator('#missingSurahsList').inner_text()
    assert 'البقرة' not in page.locator('#missingSurahsList').inner_text()
    assert 'آل عمران' not in page.locator('#missingSurahsList').inner_text()
    browser.close()
print('PASS: missing-letter lists and complete alphabets across offline pages and XLSX')
