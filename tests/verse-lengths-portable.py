"""Verify ranked verses, tied references and reader highlighting offline."""
import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = json.loads((root.parents[1] / 'quran-data.json').read_bytes())
fields = ['longestVerse', 'shortestVerse']
with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge')
    page = browser.new_page(offline=True)
    page.add_init_script("localStorage.setItem('quranTutorialSeen','1')")
    page.goto((root/'methodology.html').as_uri())
    checks = page.evaluate("""fields => {
        const select = document.getElementById('verseLengthSurah');
        return Array.from(select.options, option => {
            select.value = option.value;
            select.dispatchEvent(new Event('change'));
            return fields.map(field => Array.from(document.querySelectorAll(
                '#verseLengthVerses section[data-field=' + field + '] li'
            ), li => [li.dataset.term, Number(li.dataset.count),
                Array.from(li.querySelectorAll('a'), link => {
                    const q = new URL(link.href).searchParams;
                    return [Number(q.get('s')), q.get('field'), Number(q.get('v')), Number(q.get('o'))];
                })]));
        });
    }""", fields)
    page.goto((root/'mushaf.html').as_uri())
    counts = page.evaluate("""() => {
        const result = {};
        for (const [, lines] of mushafData.pages) for (const line of lines)
            for (const [, , text, type, key] of line)
                if (type === 'word' && text !== '#1969') {
                    const [s, v] = key.split(':');
                    const verses = result[s] ??= {};
                    verses[v] = (verses[v] || 0) + 1;
                }
        return result;
    }""")
    page.goto((root/'index.html').as_uri())
    bundled = page.evaluate('window.__QURAN_DATA__.data')
    assert len(checks) == len(source['data']) == 114
    witness_count = 0
    for surah, (guides, row, portable) in enumerate(zip(checks, source['data'], bundled), 1):
        for field, guide, rank in zip(fields, guides, (max, min)):
            column = source['columns'].index(field)
            assert row[column] == portable[column] == ' | '.join(term for term, _, _ in guide)
            by_verse = counts[str(surah)]
            target_count = rank(by_verse.values())
            expected = {int(verse) for verse, count in by_verse.items() if count == target_count}
            seen = []
            for _, number, links in guide:
                assert number == target_count
                for index, (s, key, verse, occurrence) in enumerate(links, 1):
                    assert (s, key, occurrence) == (surah, field, index)
                    seen.append(verse)
            assert sorted(seen) == sorted(expected), (surah, field)
            witness_count += len(seen)
    table_link = page.locator('#tableBody a[href*="s=2&"][href*="field=longestVerse"]').first
    table_link.click()
    page.locator('#mushafPage[aria-busy="false"] .is-target').first.wait_for()
    assert parse_qs(urlparse(page.url).query)['v'] == ['282']
    assert page.locator('.is-target[data-type="word"]').count() == counts['2']['282']
    page.goto((root/'methodology.html').as_uri())
    page.select_option('#verseLengthSurah', '55')
    page.locator('#verseLengthVerses section[data-field=shortestVerse] a').first.click()
    page.locator('#mushafPage[aria-busy="false"] .is-target').first.wait_for()
    page.get_by_role('button', name='الموضع التالي', exact=True).click()
    page.locator('#mushafPage[aria-busy="false"] .is-target').first.wait_for()
    assert parse_qs(urlparse(page.url).query)['v'] == ['64']
    assert page.locator('.is-target[data-type="word"]').count() == 1
    print(f'PASS: 114 surahs, {witness_count} extreme verses, counts and offline navigation')
    browser.close()
