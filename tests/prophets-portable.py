"""Offline coverage for prophet lists, no recorded name and missing data."""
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
    field, label = 'prophets', 'الأنبياء المذكورون'
    records = {row[cols.index('number')]: row[cols.index(field)] for row in source['data']}
    assert len(records) == 114
    audit = browser.new_page(offline=True)
    audit.goto((root/'index.html').as_uri())
    actual = audit.evaluate('QuranCore.normalizeData(window.__QURAN_DATA__).map(s => s.prophets)')
    audit.goto((root/'methodology.html').as_uri())
    witnesses = audit.evaluate('window.prophetWitnesses')
    assert len(witnesses) == len(actual) == 114
    assert all('إسرائيل' not in row['names'] for row in witnesses)
    assert all('إسرائيل' not in row for row in actual)
    assert witnesses[2]['names']['يعقوب'] == 84
    for number, row in enumerate(witnesses, 1):
        assert row['number'] == number
        assert actual[number-1] == records[number]
        assert set(row['names']) == (set(records[number].split('، ')) - {'ـــ'})
        audit.select_option('#prophetSurah', str(number))
        rendered = audit.locator('#prophetVerses').inner_text()
        for name, verse in row['names'].items():
            assert 1 <= verse <= source['data'][number-1][cols.index('verses')]
            digits = str(verse).translate(str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩'))
            assert f'{name} (الآية {digits})' in rendered
        if not row['names']:
            assert rendered == 'ـــ'
    assert witnesses[4]['names']['آدم'] == 27 and 'هارون' not in witnesses[4]['names']
    assert witnesses[13]['names']['إسماعيل'] == witnesses[13]['names']['إسحاق'] == 39
    assert witnesses[35]['names']['آدم'] == 60 and witnesses[60]['names']['أحمد'] == 6
    assert 'يونس' not in witnesses[20]['names']
    assert {s['number'] for s in witnesses if 'ذو الكفل' in s['names']} == {21, 38}
    audit.close()
    ids = [1, 2, 3, 16, 32]
    expected = {i: records[i] for i in ids}
    assert expected[16] == 'إبراهيم' and expected[1] == 'ـــ'
    expected[1] = 'ـــ'
    expected[3] = None
    page = browser.new_page(offline=True)
    page.add_init_script("""
        localStorage.setItem('quranTutorialSeen','1');
        Object.defineProperty(window,'__QURAN_DATA__',{configurable:true,set(raw){
            const col = raw.columns.indexOf('FIELD');
            raw.data = raw.data.filter(r => [1,2,3,16,32].includes(r[raw.columns.indexOf('number')]));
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
    target = Path(temp)/'prophets.xlsx'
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
    page.select_option('#cmpSurah2','16')
    assert row.locator('td').all_text_contents()[1:] == [expected[1],'إبراهيم','ـــ']
    page.goto((root/'stats.html').as_uri())
    chart = page.locator('canvas[aria-label*="الأنبياء ذكرًا"]')
    chart.wait_for(state='attached')
    counts = chart.evaluate("""c => {const d=Chart.getChart(c).data;
        return Object.fromEntries(d.labels.map((k,i)=>[k,d.datasets[0].data[i]]));}""")
    assert counts['إبراهيم'] == counts['موسى'] == 2
    assert 'ـــ' not in counts
    assert 'سور بلا اسم مسجّل: 1، وسور بلا بيانات: 1' in chart.locator('xpath=ancestor::article').inner_text()
    page.goto((root/'quiz.html').as_uri())
    page.wait_for_function('window.QuranQuiz?.Q.config?.questions')
    # Keep the full source pool to exercise the available generators.
    quiz_input = [dict(zip(cols,row)) for row in source['data']]
    quiz_input[2]['prophets'] = None
    results = page.evaluate("""rows => {
        const {Q,buildQuiz,buildDerived} = QuranQuiz;
        Q.surahs = QuranCore.normalizeData({surahs:rows});
        buildDerived(Q.surahs);
        const kinds = ['prophetIn','prophetWhere','notProphetIn','mostProphet','prophetsPair'];
        const templates = [...new Map(Q.config.questions.filter(t=>kinds.includes(t.gen)).map(t => [t.gen, t])).values()];
        return templates.map(t=>{
            Q.config={...Q.config,questions:[t]};
            return [t.gen,buildQuiz(t.level,1)[0]];
        });
    }""", quiz_input)
    assert len(results) == 4
    for kind, q in results:
        assert 'الضمير' not in q['explanation'] and 'آل عمران' not in q['text']
        assert 'آل عمران' not in q['options']
    browser.close()
print('PASS: single, multiple, no recorded prophet and missing data offline, including XLSX')
