"""Check all verse-boundary and ranked-word counts and witness links offline."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = json.loads((root.parents[1] / 'quran-data.json').read_bytes())
boundary_fields = ['mostCommonLastWord', 'startPhrase1', 'endPhrase1']
word_fields = ['mostFrequentWord', 'longestWord', 'shortestWord']
letter_fields = ['mostFrequentLetter', 'mostCommonEndLetter']
length_fields = {'longestWord', 'shortestWord'}
with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge')
    page = browser.new_page(offline=True)
    page.goto((root / 'methodology.html').as_uri())
    def read_links(panel, fields):
        return page.evaluate("""({panel, fields}) => {
            const select = document.getElementById(panel + 'Surah');
            return Array.from(select.options, option => {
                select.value = option.value;
                select.dispatchEvent(new Event('change'));
                return fields.map(field => Array.from(document.querySelectorAll(
                    '#' + panel + 'Verses section[data-field="' + field + '"] li'
                ), li => [li.dataset.term, Number(li.dataset.count), Array.from(li.querySelectorAll('a'), a => {
                    const params = new URL(a.href).searchParams;
                    return [Number(params.get('s')), params.get('field'), params.get('item'),
                        Number(params.get('v')), Number(params.get('o')), Number(a.dataset.count)];
                })]));
            });
        }""", {'panel': panel, 'fields': fields})
    boundaries = read_links('boundary', boundary_fields)
    words = read_links('word', word_fields)
    letters = read_links('letter', letter_fields)
    page.goto((root / 'mushaf.html').as_uri())
    locations = page.evaluate('window.mushafLocations')
    page.goto((root / 'index.html').as_uri())
    bundled = page.evaluate('window.__QURAN_DATA__')
    for fields, checks in [(boundary_fields, boundaries), (word_fields, words), (letter_fields, letters)]:
        assert len(checks) == len(source['data']) == 114
        witness_count = 0
        for surah, (groups, row, portable) in enumerate(zip(checks, source['data'], bundled['data']), 1):
            for field, group in zip(fields, groups):
                column = source['columns'].index(field)
                assert row[column] == portable[column], (surah, field)
                raw = row[column]
                targets = locations[str(surah)].get(field, {})
                assert list(targets) == [term for term, _, _ in group], (surah, field)
                if raw == 'ـــ':
                    assert not group
                    continue
                if field in {'mostCommonLastWord', 'mostFrequentWord', *letter_fields}:
                    terms, number = raw.rsplit(' (', 1)
                else:
                    terms, number = raw[1:].rsplit(' ', 1)
                assert terms.split('، ' if field in length_fields else ' | ') == list(targets), (surah, field)
                count = int(number.rstrip(')'))
                for term, shown, links in group:
                    refs = targets[term]
                    assert (len(term) if field in length_fields else len(refs)) == shown == count, (surah, field, term)
                    if field in letter_fields:
                        groups = {}
                        for i, (verse, _, _, _) in enumerate(refs, 1):
                            group = groups.setdefault(verse, [i, 0])
                            group[1] += 1
                        expected_links = [[surah, field, term, verse, i, times] for verse, (i, times) in groups.items()]
                    else:
                        expected_links = [[surah, field, term, ref[0], i, 1] for i, ref in enumerate(refs, 1)]
                    assert links == expected_links
                    witness_count += len(refs)
        print(f'PASS: 114 surahs, {fields[0]} and related fields, {witness_count} offline links')
    browser.close()
