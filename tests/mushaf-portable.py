from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge')
    page = browser.new_page(offline=True, viewport={'width': 390, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("localStorage.setItem('quranTutorialSeen','1')")
    main = (root/'index.html').as_uri()
    page.goto(main)
    links = page.locator('#tableBody .mushaf-link')
    links.first.wait_for()
    examples = links.evaluate_all("""links => Object.fromEntries(links.map(a => {
        const p = new URL(a.href).searchParams;
        return [p.get('field'), a.href];
    }))""")
    fields = {'sajdahs','prophets','allahNames','numbers','colors','animals','longestVerse','shortestVerse'}
    assert fields | {'firstWord','lastWord','disconnectedLetters','mostFrequentWord','longestWord','shortestWord'} <= examples.keys(), examples
    link = page.locator('#tableBody a.mushaf-link[href*="field=animals"]').first
    link.click()
    page.locator('.is-target').first.wait_for()
    assert parse_qs(urlparse(page.url).query)['field'] == ['animals']
    page.goto((root/'methodology.html').as_uri())
    page.select_option('#animalSurah','12')
    page.locator('#animalVerses a').first.click()
    page.locator('.is-target').first.wait_for()
    assert parse_qs(urlparse(page.url).query)['s'] == ['12']
    for field in fields:
        page.goto(examples[field])
        mark = page.locator('.is-target').first
        mark.wait_for()
        assert mark.evaluate("el => el.style.fontFamily.startsWith('QCF4')")
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.goto((root/'mushaf.html').as_uri()+'?s=22&v=18&field=sajdahs')
    page.locator('.is-target').first.wait_for()
    page.locator('#readerTargets a').last.click()
    page.locator('.is-target').first.wait_for()
    assert parse_qs(urlparse(page.url).query)['v'] == ['77']
    page.locator('#pageNumber').fill('604')
    page.locator('#pageNumber').press('Tab')
    page.locator('#mushafPage[aria-busy="false"]').wait_for()
    assert page.locator('#nextPage').is_disabled()
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.goto((root/'mushaf.html').as_uri()+'?p=604')
    page.locator('#mushafPage[aria-busy="false"]').wait_for()
    assert page.locator('.mushaf-leaf').evaluate_all('(leaves) => leaves.map(leaf => leaf.dataset.page)') == ['603','604']
    assert page.locator('#nextPage').is_disabled()
    assert page.locator('a[href*="MohamadHajjRabee"]').count() == 0
    page.locator('#previousPage').click()
    page.wait_for_selector('.mushaf-leaf[data-page="601"]')
    assert page.locator('.mushaf-leaf').count() == 2
    page.goto((root/'mushaf.html').as_uri()+'?s=2&v=51&field=prophets&item=موسى')
    picker = page.locator('#readerOccurrence')
    assert picker.locator('option').count() > 8
    picker.locator('option').filter(has_text='الآية ٥٣').evaluate('(el) => { el.parentElement.value = el.value; el.parentElement.dispatchEvent(new Event("change")); }')
    page.wait_for_selector('#mushafPage[aria-busy="false"] .is-target')
    assert parse_qs(urlparse(page.url).query)['v'] == ['53']
    assert 'موس' in page.locator('.is-target').first.get_attribute('title').replace('ُ','').replace('َ','')
    cases = [
        ('allahNames', 2, 20, 'الله', [16,21]),
        ('numbers', 2, 282, 'واحد', [68,70]),
        ('colors', 3, 106, 'الأسود', [4,8]),
        ('animals', 2, 196, 'الهدي', [10,16,44]),
    ]
    for field, surah, verse, item, expected in cases:
        from urllib.parse import urlencode
        query = urlencode({'s':surah,'v':verse,'field':field,'item':item})
        page.goto((root/'mushaf.html').as_uri()+'?'+query)
        picked = page.locator('#readerOccurrence')
        if picked.count():
            options = picked.locator('option').filter(has_text='الموضع').all()
            options = [option.get_attribute('value') for option in options
                       if 'الآية ' + str(verse).translate(str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩')) + ' ·' in option.inner_text()]
            for option, position in zip(options, expected, strict=True):
                picked.select_option(option)
                page.wait_for_selector('#mushafPage[aria-busy="false"] .is-target')
                assert page.locator('.is-target').evaluate_all('(els) => els.map(e => +e.dataset.position)') == [position]
        else:
            links = page.locator('#readerTargets a').filter(has_text='الموضع')
            assert links.count() == len(expected)
            for i, position in enumerate(expected):
                links.nth(i).click()
                page.wait_for_selector('#mushafPage[aria-busy="false"] .is-target')
                assert page.locator('.is-target').evaluate_all('(els) => els.map(e => +e.dataset.position)') == [position]
    page.goto((root/'mushaf.html').as_uri()+'?s=101&v=1')
    page.locator('#mushafPage[aria-busy="false"]').wait_for()
    assert page.locator('.mushaf-bismillah path').count() >= 1
    assert page.locator('[data-type="bismillah"]').count() == 0
    assert page.locator('.mushaf-bismillah').first.evaluate("""svg =>
        svg.getBoundingClientRect().width <= svg.closest('.mushaf-leaf').clientWidth * 0.55""")
    page.goto(main)
    for field in ['mostFrequentWord','longestWord','shortestWord']:
        cell = page.locator(f'#tableBody tr:first-child td:nth-child({page.locator(f"th[data-field={field}]").evaluate("th => th.cellIndex + 1")})')
        link = cell.locator('a').last
        page.goto(link.get_attribute('href') if link.get_attribute('href').startswith('file:') else link.evaluate('a => a.href'))
        page.locator('.is-target').first.wait_for()
        assert page.locator('.is-target').count() == 1
        if field == 'mostFrequentWord':
            page.locator('#readerTargets a').last.click()
            page.locator('.is-target').first.wait_for()
            assert parse_qs(urlparse(page.url).query)['o'] == ['2']
        page.goto(main)
    boundary_cases = [
        ('mostCommonLastWord', 2, 'عليم', 16, 1),
        ('startPhrase1', 2, 'ياأيها الذين', 11, 2),
        ('endPhrase1', 2, 'فيها خالدون', 7, 2),
    ]
    for field, surah, term, count, width in boundary_cases:
        page.goto(main)
        link = page.locator(f'#tableBody a[href*="s={surah}&"][href*="field={field}"]').filter(has_text=term).first
        link.click()
        page.wait_for_selector('#mushafPage[aria-busy="false"] .is-target')
        first_verse = parse_qs(urlparse(page.url).query)['v']
        assert page.locator('.is-target').count() == width
        picker = page.locator('#readerOccurrence')
        if count > 8:
            assert picker.locator('option').count() == count
            picker.select_option(str(count))
        else:
            options = page.locator('#readerTargets a')
            assert options.count() == count
            options.last.click()
        page.wait_for_selector('#mushafPage[aria-busy="false"] .is-target')
        assert parse_qs(urlparse(page.url).query)['v'] != first_verse
        assert page.locator('.is-target').count() == width
    page.goto((root/'compare.html').as_uri())
    for field, *_ in boundary_cases:
        assert page.locator(f'#cmpBody tr[data-field={field}] a.mushaf-link').count() > 0
    page.goto((root/'entities.html').as_uri())
    page.locator('#entSearch').fill('صالح')
    card = page.locator('#entGrid article')
    assert card.locator('.data-card-badge').inner_text() == '9 موضع · 4 سورة'
    assert card.locator('.chip-link').count() == 4
    card.locator('a.chip-link').filter(has_text='هود').click()
    page.locator('.is-target').first.wait_for()
    page.locator('#readerTargets a').nth(3).wait_for()
    assert page.locator('#readerTargets a').count() == 4
    page.goto((root/'entities.html').as_uri())
    for field in ['prophets','allahNames','numbers','colors','animals','disconnectedLetters']:
        page.locator(f'#entTabs [data-field={field}]').click()
        assert page.locator('#entGrid .chip-link').count() > 0
        assert page.locator('#entGrid .chip-link').evaluate_all("""(links, field) => links.every(link => {
            const url = new URL(link.href);
            const params = url.searchParams;
            const name = params.get('item');
            const surah = params.get('s');
            const count = MushafLinks.occurrences(surah, field, name);
            return url.pathname.endsWith('/mushaf.html') && count > 0 && link.textContent.endsWith('(' + count + ')');
        })""", field)
    page.goto((root/'mushaf.html').as_uri())
    page.locator('#openMushafSearch').click()
    page.locator('#mushafQuery').fill('٢:٢٥٥')
    page.locator('#mushafQuery').press('Enter')
    page.locator('#mushafSearchResults a').first.click()
    page.wait_for_selector('#mushafPage[aria-busy="false"] .is-target')
    assert parse_qs(urlparse(page.url).query)['v'] == ['255']
    page.locator('#openMushafSearch').click()
    page.locator('#mushafQuery').fill('الرحمن الرحيم')
    page.locator('#mushafQuery').press('Enter')
    page.locator('#mushafSearchResults a').first.click()
    page.wait_for_selector('#mushafPage[aria-busy="false"] .is-target')
    assert page.locator('.is-target').count() == 2
    page.locator('#readerSettings').click()
    page.locator('#settingsDrawer[open]').wait_for()
    page.select_option('#setMushafLayout','single')
    page.select_option('#setMushafScale','90')
    assert page.locator('.telegram-link').get_attribute('href') == 'https://t.me/alhlhli'
    page.locator('#setMushafLinks').uncheck()
    page.locator('#drawerClose').click()
    assert page.locator('#tableBody .mushaf-link').count() == 0
    page.goto((root/'mushaf.html').as_uri())
    page.locator('#mushafPage[aria-busy="false"]').wait_for()
    assert page.locator('.mushaf-leaf').count() == 1
    assert page.locator('#mushafPage').evaluate("el => el.style.getPropertyValue('--mushaf-scale')") == '0.9'
    for palette in ['desert', 'morning', 'emerald', 'night']:
        page.goto(main+'#settings')
        page.locator('#settingsDrawer[open]').wait_for()
        page.select_option('#setTheme', palette)
        assert page.locator('html').get_attribute('data-palette') == palette
        reader = page.locator('#mainNav a[href*="mushaf.html"]').evaluate('a => a.href')
        page.goto(reader)
        assert page.locator('html').get_attribute('data-palette') == palette
        assert page.locator('html').get_attribute('data-theme') == ('dark' if palette == 'night' else 'light')
    page.goto((root/'entities.html').as_uri())
    page.locator('#entSearch').fill('صالح')
    page.locator('#entGrid a.chip-link').filter(has_text='الأعراف').click()
    page.locator('#readerTargets a').last.click()
    page.get_by_role('button', name='الموضع التالي', exact=True).click()
    page.wait_for_selector('#mushafPage[aria-busy="false"] .is-target')
    assert parse_qs(urlparse(page.url).query)['s'] == ['11']
    page.get_by_role('button', name='الموضع السابق', exact=True).click()
    page.wait_for_selector('#mushafPage[aria-busy="false"] .is-target')
    assert parse_qs(urlparse(page.url).query)['s'] == ['7']
    page.goto((root/'methodology.html').as_uri())
    page.select_option('#boundarySurah', '113')
    assert page.locator('#boundaryVerses section[data-field=startPhrase1] a').count() == 3
    page.goto(main+'#settings')
    page.locator('#settingsDrawer[open]').wait_for()
    page.locator('#setMushafLinks').check()
    page.locator('#drawerClose').click()
    page.locator('#tableBody a[href*="s=1&"][href*="field=mostFrequentLetter"]').first.click()
    picker = page.locator('#readerOccurrence')
    picker.select_option('5')
    page.locator('#readerLetter mark[data-offset="0"]').wait_for()
    word_position = page.locator('.is-target').get_attribute('data-position')
    picker.select_option('6')
    page.locator('#readerLetter mark[data-offset="3"]').wait_for()
    assert page.locator('#readerLetter mark').inner_text() == 'ا'
    assert page.locator('.is-target').get_attribute('data-position') == word_position
    page.goto(main)
    page.locator('#tableBody a[href*="s=1&"][href*="field=mostCommonEndLetter"]').first.click()
    page.locator('#readerTargets a').nth(3).wait_for()
    assert page.locator('#readerTargets a').count() == 4
    page.locator('#readerTargets a').last.click()
    page.locator('#readerLetter mark').wait_for()
    assert page.locator('#readerLetter mark').inner_text() == 'ن'
    assert parse_qs(urlparse(page.url).query)['v'] == ['7']
    assert not errors, errors
    print('PASS: QCF4 WOFF2, all eight field routes, both Hajj targets, last page and mobile width offline')
