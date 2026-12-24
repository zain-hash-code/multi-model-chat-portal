import { expect, test, type Page } from '@playwright/test';

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function makeCode(page: Page, budget = '2'): Promise<string> {
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill('admin@example.test');
  await page.getByLabel('Password').fill('correct horse battery');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Who is it for?').fill('Class 4B');
  await page.getByLabel('Budget in USD').fill(budget);
  await page.getByRole('button', { name: 'Make code' }).click();
  return page.locator('.made code').innerText();
}

test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 40[13]/.test(m.text())) throw new Error(m.text()); });
});

test('staff make a code, a student uses it, staff see the usage', async ({ page, browser }) => {
  const code = await makeCode(page);
  const student = await (await browser.newContext({ locale: 'en-US' })).newPage();
  await student.goto('/');
  await student.getByLabel('Access code').fill('wrong');
  await student.getByRole('button', { name: 'Start chatting' }).click();
  await expect(student.locator('form [role=alert]')).toContainText('doesn’t exist');
  await student.getByLabel('Access code').fill(code.toLowerCase());
  await student.getByRole('button', { name: 'Start chatting' }).click();
  await student.getByPlaceholder('Write a message').fill('Explain photosynthesis');
  await student.keyboard.press('Enter');
  await expect(student.locator('.msg .md')).toContainText('Press Stop while', { timeout: 10_000 });
  await expect(student.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  await student.reload();
  await student.getByRole('button', { name: 'Explain photosynthesis', exact: true }).click();
  await expect(student.locator('.msg.user')).toHaveText('Explain photosynthesis');
  await page.reload();
  await expect(page.locator('.codes tbody tr').first()).toContainText('Active');
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Revoke' }).first().click();
  await expect(page.locator('.codes tbody tr').first()).toContainText('Revoked');
  await student.reload();
  await expect(student.getByText('Enter your access code')).toBeVisible();
});

test('stop keeps what was written', async ({ page }) => {
  const code = await makeCode(page);
  await page.goto('/enter');
  await page.getByLabel('Access code').fill(code);
  await page.keyboard.press('Enter');
  await page.getByPlaceholder('Write a message').fill('Hello');
  await page.keyboard.press('Enter');
  await expect(page.locator('.msg .md')).toContainText('Demo reply');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.msg .note')).toHaveText('Stopped.');
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
});

test('language, dark mode, colour and banner', async ({ page }) => {
  const code = await makeCode(page);
  await page.getByRole('tab', { name: 'Look' }).click();
  await page.getByLabel('Portal name').fill('Kelas Pintar');
  await page.locator('#hex').fill('#0b5fff');
  await page.getByLabel('Add a slide').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PIXEL });
  await page.getByLabel('Slide 1, English').fill('Exam week help');
  await page.getByLabel('Slide 1, 中文').fill('考试周帮助');
  await page.getByRole('button', { name: 'Save look' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.goto('/enter');
  await page.getByLabel('Access code').fill(code);
  await page.keyboard.press('Enter');
  await expect(page.locator('.slides p')).toHaveText('Exam week help');
  await page.getByLabel('Language').selectOption('zh');
  await expect(page.locator('.slides p')).toHaveText('考试周帮助');
  await expect(page.getByRole('button', { name: '新对话' })).toBeVisible();
  await page.getByRole('button', { name: '深色模式' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('.prefs select').selectOption('id');
  await expect(page.getByPlaceholder('Tulis pesan')).toBeVisible();
});

test('it fits a phone', async ({ browser, page }) => {
  const code = await makeCode(page);
  const phone = await (await browser.newContext({ viewport: { width: 375, height: 740 }, locale: 'en-US' })).newPage();
  await phone.goto('/enter');
  await phone.getByLabel('Access code').fill(code);
  await phone.keyboard.press('Enter');
  await phone.getByRole('button', { name: 'Menu' }).click();
  await expect(phone.getByRole('progressbar')).toBeInViewport();
  await phone.getByRole('button', { name: 'New chat' }).click();
  expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
