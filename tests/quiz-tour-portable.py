"""Exercise the updated tutorial and new quiz formats without a network."""
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge')
    page = browser.new_page(offline=True, viewport={'width': 390, 'height': 840})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto((root / 'index.html').as_uri() + '#tutorial')
    guide = page.locator('#onboarding[open]')
    guide.wait_for()
    guide.locator('#tutDots button').nth(3).click()
    assert guide.locator('#tutTitle').inner_text() == 'انتقل من البيانات إلى المصحف'
    guide.get_by_role('link', name='جرّب فتح آية').click()
    page.locator('.is-target').first.wait_for()
    page.goto((root / 'index.html').as_uri() + '#tutorial')
    guide.wait_for()
    guide.get_by_role('button', name='بحث موسى').click()
    assert page.locator('#searchBox').input_value() == 'موسى'
    page.reload()
    guide.wait_for()
    guide.locator('#tutDots button').last.click()
    guide.get_by_role('link', name='فتح المسابقة').click()
    page.locator('#categorySelect option[value="verses"]').wait_for(state='attached')
    assert page.locator('#categorySelect option[value="statistics"]').count() == 1
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.locator('.level-card.selected').focus()
    page.keyboard.press('ArrowLeft')
    assert page.locator('.level-card.selected').get_attribute('data-level') == page.locator('.level-card').nth(1).get_attribute('data-level')
    page.keyboard.press('ArrowRight')
    page.select_option('#modeSelect', 'timed')
    assert '15' in page.locator('#roundSummary').inner_text()
    page.select_option('#modeSelect', 'classic')
    page.select_option('#categorySelect','verses')
    page.select_option('#formatSelect','recall')
    page.select_option('#amountSelect','5')
    page.locator('#muteBtn').click()
    page.locator('#startBtn').click()
    for index in range(5):
        assert page.locator('#qQuote').is_visible()
        current = page.evaluate('QuranQuiz.Q.quiz[QuranQuiz.Q.index]')
        assert current['format'] == 'recall' and current['category'] == 'verses'
        page.locator('#qOptions button').get_by_text(current['answer'], exact=True).click()
        assert page.locator('#qFeedback .q-feedback-heading').is_visible()
        assert 'null' not in page.locator('#qFeedback').inner_text()
        reference = page.locator('#qFeedback a')
        assert parse_qs(urlparse(reference.get_attribute('href')).query)['v'] == [str(current['ref'][1])]
        page.locator('#nextBtn').click()
    page.locator('#resultScreen').wait_for()
    assert page.locator('#resultMsg').evaluate('element => document.activeElement === element')
    assert page.locator('#resultDetail').inner_text() == '5 / 5'
    page.locator('#toggleReviewBtn').click()
    assert page.locator('#toggleReviewBtn').get_attribute('aria-expanded') == 'true'
    assert page.locator('#quizReview .review-quote').count() == 5
    history = page.evaluate('QuranQuiz.readAttemptHistory()')
    assert history[0]['correct'] == 5 and len(history[0]['details']) == 5
    assert all(detail['ref'] and detail['quote'] for detail in history[0]['details'])
    page.set_viewport_size({'width':1280,'height':900})
    page.locator('#retryBtn').click()
    page.select_option('#formatSelect','sequence')
    page.locator('#startBtn').click()
    assert page.locator('#qQuote').is_visible()
    assert page.evaluate("QuranQuiz.Q.quiz.every(q => q.category === 'verses' && q.format === 'sequence')")
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not errors, errors
    browser.close()
print('PASS: tutorial actions, mobile/desktop layout, question formats, verse links and attempt history offline')
