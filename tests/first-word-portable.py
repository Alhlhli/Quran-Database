"""Exercise recorded and missing first, last and most frequent words in the portable app."""
from pathlib import Path
from tempfile import TemporaryDirectory

from openpyxl import load_workbook
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as driver, TemporaryDirectory() as temp:
    browser = driver.chromium.launch(channel="msedge")
    cases = [
        ('firstWord', 'أول كلمة', 'البسملة', ['بِسْمِ', 'الم', 'بَرَاءَةٌ', 'حم', 'قُلْ']),
        ('lastWord', 'آخر كلمة', 'ختام السورة', ['الضَّالِّينَ', 'الْكَافِرِينَ', 'العَظِيمِ', 'الأُمُورُ', 'وَالنَّاسِ']),
        ('mostFrequentWord', 'أكثر كلمة', 'الكلمات المتعادلة', ['الرحمن | الرحيم | عليهم (2)', 'من (219)', 'الله (126)', 'من (46)', 'الناس (4)']),
        ('mostFrequentLetter', 'أكثر حرف', 'الحروف المتعادلة', ['ا (23)', 'ا (3582)', 'ل (19)', 'ي | ل (16)', 'ا (17)']),
        ('mostCommonEndLetter', 'أكثر نهاية (حرف)', 'نهايات آيات السورة', ['ن (4)', 'ن (193)', 'د | ر (11)', 'ر (20)', 'س (6)']),
        ('mostCommonLastWord', 'أكثر كلمة نهاية', 'كلمة متصدّرة', ['الرحيم (2)', 'عليم (16)', 'حكيم (8)', 'قدير | سبيل (3)', 'الناس (4)']),
    ]
    for field, label, note, words in cases:
        ending = field == 'mostCommonEndLetter'
        letter = ending or field == 'mostFrequentLetter'
        tied_name, tied_id, tied_value = ('إبراهيم', '14', 'د | ر (11)') if ending else ('الماعون', '107', 'ي | ل (16)')
        ending_word = field == 'mostCommonLastWord'
        if ending_word:
            tied_name, tied_id, tied_value = 'الشورى', '42', 'قدير | سبيل (3)'
        frequent = letter or ending_word or field == 'mostFrequentWord'
        title = 'التكرار والتعادل' if frequent else 'اختيار ' + label
        if letter:
            title = 'تكرار حروف الخواتيم' if ending else 'تكرار الحروف والتعادل'
        if ending_word:
            title = 'تكرار كلمات الخواتيم'
        page = browser.new_page(offline=True)
        page.add_init_script("""
            localStorage.setItem('quranTutorialSeen', '1');
            Object.defineProperty(window, '__QURAN_DATA__', {configurable:true, set(raw) {
                const ids = 'FIELD' === 'mostCommonEndLetter' ? [1, 2, 3, 14, 42, 114] : 'FIELD' === 'mostFrequentLetter' ? [1, 2, 3, 102, 107, 114] : [1, 2, 3, 9, 42, 114];
                raw.data = raw.data.filter(row => ids.includes(row[raw.columns.indexOf('number')]));
                const col = raw.columns.indexOf('FIELD');
                raw.data[2][col] = null;
                Object.defineProperty(window, '__QURAN_DATA__', {value:raw});
            }});
        """.replace("FIELD", field))
        page.goto((root / 'index.html').as_uri())
        header = page.locator(f'th[data-field="{field}"]')
        col = header.evaluate('h => h.cellIndex + 1')
        cells = page.locator(f'#tableBody tr td:nth-child({col})')
        cells.first.wait_for()
        assert cells.all_text_contents()[:3] == [*words[:2], 'ـــ']
        if letter or ending_word:
            assert tied_value in cells.all_text_contents()
        for _ in range(2):
            header.locator('.th-sort-btn').click()
            assert cells.last.inner_text() == 'ـــ'
        with page.expect_download() as event:
            page.locator('#btnExportExcel').click()
        target = Path(temp) / f'{field}.xlsx'
        event.value.save_as(target)
        wb = load_workbook(target)
        sheet = wb.active
        headers = [cell.value for cell in sheet[1]]
        column = headers.index(label) + 1
        by_name = {sheet.cell(i, headers.index('اسم السورة') + 1).value: sheet.cell(i, column).value
                   for i in range(2, sheet.max_row + 1)}
        assert [by_name[n] for n in ('الفاتحة', 'البقرة', 'آل عمران')] == [*words[:2], None]
        assert sheet.cell(1, column).comment is None
        if letter or ending_word:
            assert by_name[tied_name] == tied_value
        wb.close()
        page.goto((root / 'compare.html').as_uri())
        page.select_option('#cmpSurah3', '3')
        row = page.locator(f'#cmpBody tr[data-field="{field}"]')
        assert row.locator('td').all_text_contents()[1:] == [*words[:2], 'ـــ']
        if letter or ending_word:
            page.select_option('#cmpSurah2', tied_id)
            assert row.locator('td').all_text_contents()[1:] == [words[0], tied_value, 'ـــ']
        page.goto((root / 'stats.html').as_uri())
        chart_title = 'أكثر الكلمات تكرارًا داخل السور (توزيع السور)' if frequent else label + ' في السورة'
        if letter:
            chart_title = 'حروف نهايات الآيات الأكثر شيوعًا في السور' if ending else 'أكثر الحروف تكرارًا داخل السور (توزيع السور)'
        if ending_word:
            chart_title = 'كلمات نهايات الآيات الأكثر شيوعًا في السور'
        chart = page.locator(f'canvas[aria-label="{chart_title}"]')
        chart.wait_for(state='attached')
        counts = chart.evaluate("""c => {
            const {labels, datasets} = Chart.getChart(c).data;
            return Object.fromEntries(labels.map((word,i) => [word, datasets[0].data[i]]));
        }""")
        expected = {'الرحمن':1, 'الرحيم':1, 'عليهم':1, 'من':2, 'الله':1, 'الناس':1} if frequent else {word: 1 for word in words}
        if letter:
            expected = {'ن':2, 'د':1, 'ر':2, 'س':1} if ending else {'ا': 3, 'ل': 2, 'ي': 1}
        if ending_word:
            expected = dict.fromkeys(['الرحيم', 'عليم', 'حكيم', 'قدير', 'سبيل', 'الناس'], 1)
        assert counts == expected
        assert ('سور بلا بيانات: 1' if frequent else 'تغيب عنها الكلمة: 1') in chart.locator('xpath=ancestor::article').inner_text()
        page.close()
    browser.close()
print('PASS: recorded and missing first, last and most frequent words across the offline app and downloaded XLSX')
