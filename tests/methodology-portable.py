from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as driver:
    browser = driver.chromium.launch(channel="msedge")
    page = browser.new_page(offline=True)
    page.goto((root / "index.html").as_uri())
    guide = page.locator('#mainNav a[href*="methodology.html"]')
    page.goto(guide.evaluate('a => a.href'))
    notes = page.evaluate("QuranCore.COLUMNS.filter(c => c.note).map(c => c.note)")
    assert notes and page.locator('#fieldMethods section p').all_text_contents() == notes
    search = page.locator('#fieldSearch')
    search.fill('البسملة')
    assert 0 < page.locator('.guide-card').count() < len(notes)
    search.fill('xyz')
    assert page.locator('#fieldCount').inner_text() == 'لا توجد حقول مطابقة'
    search.fill('')
    for width in (360, 1280):
        page.set_viewport_size({'width': width, 'height': 800})
        assert page.locator('.guide-card').count() == len(notes)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    for filename, ready in [
        ('index.html', '#tableBody tr'), ('compare.html', '#cmpBody tr'),
        ('entities.html', '#entGrid .data-card'), ('letters.html', '#incompleteGrid .data-card'),
        ('revelation.html', '#revGrid .data-card'), ('faq.html', '#faqList details'),
        ('quiz.html', '#quizHistoryList'), ('stats.html', '#chartsGrid canvas'),
    ]:
        page.goto((root / filename).as_uri())
        page.locator(ready).first.wait_for(state='attached')
        content = page.locator('body').text_content()
        assert all(note not in content for note in notes), filename
    page.goto((root / 'stats.html').as_uri())
    page.locator('#chartsGrid canvas').first.wait_for(state='attached')
    assert not any(note in page.locator('main').inner_text() for note in notes)
    captions = page.locator('.chart-desc').all_text_contents()
    assert captions and all(text.startswith(('سور بلا', 'عدد السور التي تغيب')) for text in captions)
    page.goto((root / 'quiz.html').as_uri())
    saved = page.evaluate("""() => {
        const key = QuranCore.STORAGE_KEYS.QUIZ_HISTORY;
        const record = [{timestamp:Date.now(), level:'مبتدئ', total:1, correct:1, score:1,
            percentage:100, details:[{options:['موسى'], answer:'موسى', chosen:'موسى',
            text:'من ذُكر في السورة؟', explanation:'ذُكر موسى. ' + QuranCore.COLUMN_BY_KEY.prophets.note}]}];
        localStorage.setItem(key, JSON.stringify(record));
        return localStorage.getItem(key);
    }""")
    page.reload()
    review = page.locator('#quizHistoryList .review-item')
    assert review.locator('p').last.text_content() == 'ذُكر موسى.'
    assert page.evaluate("localStorage.getItem(QuranCore.STORAGE_KEYS.QUIZ_HISTORY)") == saved
    print(f'PASS: offline guide with {len(notes)} notes and historical answer display')
    browser.close()
