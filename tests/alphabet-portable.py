"""Check all alphabet sets and their verse links offline."""
import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = json.loads((root.parents[1] / 'quran-data.json').read_bytes())
alphabet = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'
fields = ['uniqueLetters', 'missingLetters', 'uniqueEndLetters']
with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge')
    page = browser.new_page(offline=True)
    page.add_init_script("localStorage.setItem('quranTutorialSeen','1')")
    page.goto((root / 'index.html').as_uri())
    bundled = page.evaluate('window.__QURAN_DATA__')
    locations = page.evaluate('window.mushafLocations')
    link = page.locator('#tableBody a[href*="s=1&"][href*="#alphabetAudit"]').first
    link.click()
    page.locator('#alphabetSurah option:checked').wait_for(state='attached')
    assert page.locator('#alphabetSurah').input_value() == '1'
    checks = page.evaluate("""fields => {
        const select = document.getElementById('alphabetSurah');
        return Array.from(select.options, option => {
            select.value = option.value;
            select.dispatchEvent(new Event('change'));
            return fields.map(field => {
                const section = document.querySelector('#alphabetVerses section[data-field=' + field + ']');
                return [Number(section.querySelector('p').dataset.count),
                    Array.from(section.querySelectorAll('li'), li => [
                        li.dataset.term, Array.from(li.querySelectorAll('a'), link => {
                            const p = new URL(link.href).searchParams;
                            return [Number(p.get('s')), p.get('field'), p.get('item'), Number(p.get('v'))];
                        })
                    ])];
            });
        });
    }""", fields)
    assert len(checks) == 114
    witness_total = 0
    for surah, (groups, row, portable) in enumerate(zip(checks, source['data'], bundled['data']), 1):
        present = locations[str(surah)]['uniqueLetters']
        endings = locations[str(surah)]['uniqueEndLetters']
        absent = [letter for letter in alphabet if letter not in present]
        assert set(present) | set(absent) == set(alphabet)
        assert set(endings) <= set(present)
        assert [group[0] for group in groups] == [len(present), len(absent), len(endings)]
        expected = [len(present), f'{len(absent)} ({" ".join(absent)})', f'{len(endings)} ({" ".join(endings)})']
        for field, value in zip(fields, expected):
            col = source['columns'].index(field)
            assert row[col] == portable[col] == value, (surah, field)
        for field, actual, refs in zip(fields[::2], groups[::2], [present, endings]):
            assert actual[1] == [[letter, [[surah, field, letter, verse] for verse, *_ in matches]]
                                 for letter, matches in refs.items()]
            witness_total += sum(map(len, refs.values()))
        assert sum(map(len, endings.values())) == row[source['columns'].index('verses')]

    page.select_option('#alphabetSurah', '98')
    taa = page.locator('#alphabetVerses section[data-field=uniqueEndLetters] li[data-term="ت"] a').first
    taa.click()
    page.locator('#readerLetter mark').wait_for()
    assert page.locator('#readerLetter mark').inner_text() == 'ة'
    assert 'محسوب ضمن «ت»' in page.locator('#readerLetter').inner_text()
    assert parse_qs(urlparse(page.url).query)['s'] == ['98']
    if page.locator('#readerTargets a').count() > 1:
        page.locator('#readerTargets a').last.click()
        page.locator('#mushafPage[aria-busy="false"] .is-target').wait_for()
        assert page.locator('#readerLetter mark').inner_text() == 'ة'
    page.goto((root / 'index.html').as_uri())
    page.locator('#tableBody a[href*="s=1&"][href*="field=uniqueEndLetters"]').last.click()
    page.locator('#readerLetter mark').wait_for()
    assert page.locator('#readerLetter mark').inner_text() == 'ن'
    print(f'PASS: 114 surahs, {witness_total} witnesses, final letter and alphabet-form highlighting offline')
    browser.close()
