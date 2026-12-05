"""Offline end-to-end regression for the portable verse, word and letter counts."""
import re
from pathlib import Path
from tempfile import TemporaryDirectory

from openpyxl import load_workbook
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as playwright, TemporaryDirectory() as temp:
    browser = playwright.chromium.launch(channel="msedge")
    for field, label, chart_index in [('verses', 'الآيات', 0), ('words', 'الكلمات', 1), ('letters', 'الحروف', 2), ('sajdahs', 'السجدات', 4), ('allah', 'ذكر «الله»', 3), ('uniqueLetters', 'الحروف الفريدة', 5)]:
        positive = 2 if field == 'sajdahs' else 12
        note = {'sajdahs': 'مواضع', 'allah': 'الصيغ المتصلة', 'uniqueLetters': 'الهمزة'}.get(field, 'حفص')
        page = browser.new_page(offline=True)
        page.add_init_script("""
            localStorage.setItem('quranTutorialSeen', '1');
            Object.defineProperty(window, '__QURAN_DATA__', {
                set(raw) {
                    const index = raw.columns.indexOf('FIELD');
                    raw.data = raw.data.slice(0, 3);
                    [0, null, POSITIVE].forEach((value, i) => raw.data[i][index] = value);
                    Object.defineProperty(window, '__QURAN_DATA__', {value: raw});
                }, configurable: true
            });
        """.replace("FIELD", field).replace("POSITIVE", str(positive)))
        page.goto((root / 'index.html').as_uri())
        header = page.locator(f'th[data-field="{field}"]')
        header.wait_for()
        column = header.evaluate('th => th.cellIndex + 1')
        cells = page.locator(f'#tableBody tr td:nth-child({column})')
        cells.first.wait_for(timeout=5000)
        assert cells.all_text_contents() == ['0', 'ـــ', str(positive)]
        if field != 'uniqueLetters':
            assert page.locator('#stat' + field.title()).inner_text() == 'الإجمالي غير مكتمل'
        assert header.locator('details').count() == 0
        header.locator('.th-sort-btn').click()
        assert cells.all_text_contents() == ['0', str(positive), 'ـــ']
        header.locator('.th-sort-btn').click()
        assert cells.all_text_contents() == [str(positive), '0', 'ـــ']
        with page.expect_download() as download:
            page.locator('#btnExportExcel').click()
        target = Path(temp) / 'words.xlsx'
        download.value.save_as(target)
        book = load_workbook(target)
        sheet = book.active
        headers = [cell.value for cell in sheet[1]]
        counts = {sheet.cell(row, headers.index('اسم السورة') + 1).value:
                  sheet.cell(row, headers.index(label) + 1).value for row in range(2, 5)}
        assert counts == {'الفاتحة': 0, 'البقرة': None, 'آل عمران': positive}, counts
        assert sheet.cell(1, headers.index(label) + 1).comment is None
        book.close()
        page.goto((root / 'compare.html').as_uri())
        row = page.locator(f'#cmpBody tr[data-field="{field}"]')
        row.wait_for()
        assert row.locator('td').all_text_contents()[1:] == ['0', 'ـــ']
        assert row.locator('.compare-win').count() == 0
        assert page.evaluate("Chart.getChart('cmpChart').data.datasets.map(d => d.data[INDEX])".replace("INDEX", str(chart_index))) == [0, None]
        page.select_option('#cmpSurah2', '3')
        assert row.locator('.compare-win').inner_text() == str(positive)

        if field in ('letters', 'verses', 'allah'):
            page.goto((root / 'stats.html').as_uri())
            chart_label = 'ذكرًا للفظ «الله»' if field == 'allah' else f'(بعدد {label})'
            chart = page.locator(f'canvas[aria-label*="{chart_label}"]')
            chart.wait_for(state='attached')
            assert chart.evaluate('c => Chart.getChart(c).data.datasets[0].data') == [12, 0]
            assert 'الإجمالي غير مكتمل' in page.locator('#summaryCards .stat-card').filter(has_text=label).inner_text()
            assert note not in chart.locator('xpath=ancestor::article').inner_text()
        if field == 'uniqueLetters':
            page.goto((root / 'letters.html').as_uri())
            cards = page.locator('#incompleteGrid article')
            cards.first.wait_for()
            assert cards.count() == 2
            assert 'البقرة' not in page.locator('#incompleteGrid').inner_text()
            page.goto((root / 'stats.html').as_uri())
            chart = page.locator('canvas[aria-label*="(بالحروف الفريدة)"]')
            chart.wait_for(state='attached')
            assert chart.evaluate('c => Chart.getChart(c).data.datasets[0].data') == [12, 0]
            assert note not in chart.locator('xpath=ancestor::article').inner_text()
        if field == 'sajdahs':
            page.goto((root / 'stats.html').as_uri())
            page.locator('#chartsGrid canvas').first.wait_for(state='attached')
            assert page.locator('#chartsGrid canvas').evaluate_all('cs => cs.every(c => Chart.getChart(c).config.type === "bar")')
            assert 'الإجمالي غير مكتمل' in page.locator('#summaryCards').inner_text()
        page.close()
    browser.close()
print('PASS: offline table, both sort directions, comparison, chart and exported workbook')
