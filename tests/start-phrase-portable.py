"""Exercise single, tied and missing phrases, longest words and shortest words in the portable app."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from openpyxl import load_workbook
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as driver, TemporaryDirectory() as temp:
    browser = driver.chromium.launch(channel="msedge")
    cases = [
        ('startPhrase1', 'تكرار عبارات البدايات', 'أكثر جملة بدأت بها الآيات', 'أكثر العبارات في بدايات الآيات',
         {1:None, 2:'(يٰأيها ٱلذين 11)', 3:'(إن ٱلذين 8)', 4:'(يٰأيها ٱلذين 10)', 6:'(وهو ٱلذى 7)', 27:'(حتىٰ إذا | قالت يٰأيها | وإن ربك 2)'},
         (1,2,27), ('الفاتحة','النمل'), {'حتىٰ إذا','قالت يٰأيها','وإن ربك'},
         {'يٰأيها ٱلذين':2,'إن ٱلذين':1,'وهو ٱلذى':1,'حتىٰ إذا':1,'قالت يٰأيها':1,'وإن ربك':1}),
        ('endPhrase1', 'تكرار عبارات الخواتيم', 'أكثر جملة انتهت بها الآيات', 'أكثر العبارات في خواتيم الآيات',
         {1:'(ٱلرحمٰن ٱلرحيم 2)', 2:'(فيها خٰلدون 7)', 3:'(ٱلعزيز ٱلحكيم | شىء قدير 4)', 6:'(كانوا يعملون 5)', 31:None},
         (31,2,3), ('لقمان','آل عمران'), {'ٱلعزيز ٱلحكيم','شىء قدير'},
         {'ٱلرحمٰن ٱلرحيم':1,'فيها خٰلدون':1,'ٱلعزيز ٱلحكيم':1,'شىء قدير':1,'كانوا يعملون':1}),
        ('longestWord', 'طول الكلمة والتعادل', 'أطول كلمة', 'أطول الكلمات في السور',
         {1:'(ٱلعٰلمين، ٱلمستقيم 8)', 2:'(فليستجيبوا 10)', 3:None, 5:'(يستغفرونهۥ 10)', 7:'(أتجٰدلوننى، فليستجيبوا 10)'},
         (3,2,1), ('آل عمران','الفاتحة'), {'ٱلعٰلمين','ٱلمستقيم'},
         {'ٱلعٰلمين':1,'ٱلمستقيم':1,'فليستجيبوا':2,'يستغفرونهۥ':1,'أتجٰدلوننى':1}),
        ('shortestWord', 'قِصر الكلمة والتعادل', 'أقصر كلمة', 'أقصر الكلمات في السور',
         {1:'(رب 2)', 3:None, 38:'(ص 1)', 50:'(ق 1)', 99:'(ما 2)', 106:'(رب، من 2)'},
         (3,1,106), ('آل عمران','قريش'), {'رب','من'},
         {'رب':2,'ص':1,'ق':1,'ما':1,'من':1}),
    ]
    for field, title, label, chart_title, records, sample_ids, names, tied_phrases, expected_counts in cases:
        note = 'الكلمات المتعادلة' if field in ('longestWord', 'shortestWord') else 'العبارات المتعادلة'
        missing, single, tied_id = sample_ids
        missing_name, tied_name = names
        page = browser.new_page(offline=True)
        ids = list(records)
        sample = [missing, single, tied_id]
        values = [records[i] or 'ـــ' for i in sample]
        page.add_init_script("""
            localStorage.setItem('quranTutorialSeen', '1');
            Object.defineProperty(window, '__QURAN_DATA__', {configurable:true, set(raw) {
                const number = raw.columns.indexOf('number');
                raw.data = raw.data.filter(row => IDS.includes(row[number]));
                const fixtures = FIXTURES;
                for (const row of raw.data) row[raw.columns.indexOf('FIELD')] = fixtures[row[number]];
                Object.defineProperty(window, '__QURAN_DATA__', {value:raw});
            }});
        """.replace("IDS", str(ids)).replace("FIELD", field).replace("FIXTURES", json.dumps(records, ensure_ascii=False)))
        page.goto((root / 'index.html').as_uri())
        header = page.locator(f'th[data-field="{field}"]')
        col = header.evaluate('h => h.cellIndex + 1')
        cells = page.locator(f'#tableBody tr td:nth-child({col})')
        cells.first.wait_for()
        assert cells.all_text_contents() == [value or 'ـــ' for value in records.values()]
        for _ in range(2):
            header.locator('.th-sort-btn').click()
            assert cells.last.inner_text() == 'ـــ'
        with page.expect_download() as event:
            page.locator('#btnExportExcel').click()
        target = Path(temp) / 'phrases.xlsx'
        event.value.save_as(target)
        wb = load_workbook(target)
        sheet = wb.active
        headers = [cell.value for cell in sheet[1]]
        column = headers.index(label) + 1
        by_number = {sheet.cell(i, headers.index('رقمها') + 1).value: sheet.cell(i, column).value
                   for i in range(2, sheet.max_row + 1)}
        assert by_number == records
        assert sheet.cell(1, column).comment is None
        wb.close()
        page.goto((root / 'compare.html').as_uri())
        for slot, number in enumerate(sample, 1):
            page.select_option(f'#cmpSurah{slot}', str(number))
        row = page.locator(f'#cmpBody tr[data-field="{field}"]')
        assert row.locator('td').all_text_contents()[1:] == values
        page.goto((root / 'stats.html').as_uri())
        chart = page.locator(f'canvas[aria-label="{chart_title}"]')
        chart.wait_for(state='attached')
        counts = chart.evaluate("""c => {
            const {labels, datasets} = Chart.getChart(c).data;
            return Object.fromEntries(labels.map((k,i) => [k,datasets[0].data[i]]));
        }""")
        assert counts == expected_counts
        assert 'سور بلا بيانات: 1' in chart.locator('xpath=ancestor::article').inner_text()
        page.close()
    browser.close()
print('PASS: single, tied and missing phrases, longest words and shortest words across offline pages and XLSX')
