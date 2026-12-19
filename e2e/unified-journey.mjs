import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env.FOCUS_TEST_URL || 'http://127.0.0.1:4173';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-webgl'],
});
try {
  for (const width of [390, 800]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 1280 }, timezoneId: 'Europe/Istanbul', isMobile: true, hasTouch: true, reducedMotion: 'reduce',
    });
    await context.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
    await context.addInitScript(() => {
      if (localStorage.getItem('nevo_journey_qa')) return;
      localStorage.setItem('nevo_journey_qa', '1');
      localStorage.setItem('fokus_guest_mode', 'true');
      localStorage.setItem('fokus_profile_v4', JSON.stringify({ name: 'Focus QA', userId: '', email: '', hasCompletedOnboarding: true, preferredFocusMode: 'clock' }));
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    const open = page.getByRole('button', { name: /Rastgele çalış/ });
    const dialog = page.getByRole('dialog');
    await open.click();
    assert.equal(await open.count(), 1);
    await page.getByRole('button', {name:/Uçak yolculuğu/}).click();
    assert.equal(await page.getByRole('button', { name: /Rastgele biriyle çalış/ }).count(), 0);
    if (width === 800) await dialog.getByRole('button', { name: 'Sanal yol arkadaşıyla' }).click();
    await dialog.getByRole('button', { name: 'Rota seç' }).click();
    await dialog.getByRole('heading', { name: 'Biletin hazır' }).waitFor({ timeout: 20000 });
    assert.equal(await dialog.locator('.rf-ticket-partner').count(), width === 800 ? 1 : 0);
    assert.equal(await dialog.locator('.rf-ticket-country').count(), 2);
    assert.equal(await dialog.locator('.rf-picker-pin').getAttribute('data-airport'), await dialog.locator('.rf-stop').last().locator('b').innerText());
    if (process.env.NEVO_SCREENSHOTS) await page.screenshot({path: `${process.env.NEVO_SCREENSHOTS}/ticket-${width}.png`});
    await dialog.getByRole('button', { name: 'Uçağa bin ve odaklan' }).click();
    await dialog.getByText('BİNİLDİ', { exact: true }).waitFor();
    await dialog.getByRole('timer', { name:'Kalan uçuş süresi' }).waitFor();
    const cabin = dialog.getByRole('complementary', { name: 'Odak kabini' });
    assert.equal(await cabin.locator('.rf-traveler').count(), width === 800 ? 1 : 0);
    const timerRect = await dialog.getByRole('timer').boundingBox();
    const dialogRect = await dialog.boundingBox();
    assert(timerRect.y + timerRect.height < dialogRect.y + dialogRect.height);
    if (width === 800) {
      await cabin.getByRole('button', { name: 'Enerji' }).click();
      await cabin.getByRole('status').getByText('Enerji tepkisi gösterildi.').waitFor();
    } else {
      await cabin.getByText('Pencere kenarı senin').waitFor();
      assert.equal(await cabin.getByRole('button').count(), 0);
    }
    if (process.env.NEVO_SCREENSHOTS) await page.screenshot({path: `${process.env.NEVO_SCREENSHOTS}/cabin-${width}.png`});
    assert(await dialog.evaluate(el => el.clientWidth >= el.scrollWidth));
    await dialog.getByRole('button', { name: 'Mola ver' }).click();
    const remaining = await dialog.getByRole('timer').innerText();
    await page.reload();
    await page.getByRole('button', {name:/Yolculuğa dön/}).click();
    await dialog.getByRole('button', { name: 'Devam et' }).waitFor();
    assert.equal(await dialog.getByRole('timer').innerText(), remaining);
    if (width === 800) assert.equal(await cabin.getByRole('button', { name:'Enerji' }).isEnabled(), false);
    await dialog.getByRole('button', { name: 'Devam et' }).click();
    await page.waitForTimeout(5300);
    await dialog.getByRole('button', { name: 'Kapat', exact: true }).click();
    await dialog.getByRole('button', { name: 'Uçuşu bitir ve süreyi kaydet' }).click();
    const summary = page.getByRole('button', { name: /Bu hafta.*İstatistikleri aç/ });
    await summary.getByText('1 seans').waitFor();
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`${width}px: one card, ${width === 800 ? 'virtual companion, reaction' : 'solo cabin'}, boarding, pause/reload, and exactly one recorded session.`);
  }
} finally { await browser.close(); }
