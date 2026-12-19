import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.FOCUS_TEST_URL || 'http://127.0.0.1:4173';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--disable-webgl'],
});
try {
  const context = await browser.newContext({ viewport: { width: 800, height: 1280 }, timezoneId: 'Europe/Istanbul', isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  await context.addInitScript(() => {
    if (localStorage.getItem('nevo_week_qa')) return;
    localStorage.setItem('nevo_week_qa', '1');
    localStorage.setItem('fokus_guest_mode', 'true');
    localStorage.setItem('fokus_profile_v4', JSON.stringify({ name: 'Focus QA', userId: '', email: '', hasCompletedOnboarding: true, preferredFocusMode: 'clock' }));
    // A previous account's cache must not contribute to the guest overview.
    localStorage.setItem('fokus_sessions_v4', JSON.stringify([{ id: 'private', userId: 'previous-account', completedSeconds: 1800, completed: true, timestamp: Date.now() }]));
  });
  const page = await context.newPage();
  await page.goto(base);
  const summary = page.getByRole('button', { name: /Bu hafta.*İstatistikleri aç/ });
  await summary.getByText('Henüz kayıt yok').waitFor();
  await page.getByRole('button', { name: /Rastgele çalış/ }).click();
  await page.getByRole('button', {name:/Uçak yolculuğu/}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Rota seç' }).click();
  await dialog.locator('.rf-picker-pin').waitFor({ state:'attached' });
  await dialog.getByRole('button', { name: 'Uçağa bin ve odaklan' }).click({ timeout: 20000 });
  await page.waitForTimeout(6200);
  await dialog.getByRole('button', { name: 'Kapat', exact: true }).click();
  await dialog.getByRole('button', { name: 'Uçuşu bitir ve süreyi kaydet' }).click();
  await summary.getByText('1 seans').waitFor();
  assert.match(await summary.innerText(), /\d+ sn/);
  await page.reload();
  await summary.getByText('1 seans').waitFor();
  await summary.click();
  await page.getByText('Odak İstatistikleri & Zaman Çizelgesi').waitFor();
  await page.getByRole('heading', { name: 'O Günün Seans Geçmişi (1)' }).waitFor();
  await page.getByText(/· Rastgele Uçuş/).first().waitFor();
  console.log('Tablet viewport: isolated guest cache, flight session, weekly update, reload, and Stats link verified.');
} finally {
  await browser.close();
}
