import { expect, test } from '@playwright/test';

/** Open the game and fail the test on any console error, warning or failed request. */
async function open(page, query = '') {
  const problems = [];
  page.on('console', (message) => {
    // Headless Chrome reports its own slow pixel reads, which are not the game's.
    if (['error', 'warning'].includes(message.type()) && !message.text().includes('GPU stall')) {
      problems.push(message.text());
    }
  });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('requestfailed', (request) => problems.push(`failed: ${request.url()}`));
  await page.goto(`./${query}`);
  await expect(page.getByRole('heading', { name: 'Alien Escape' })).toBeVisible({ timeout: 20_000 });
  return problems;
}

const seconds = async (page) => {
  const [minutes, rest] = (await page.locator('#time').innerText()).split(':').map(Number);
  return minutes * 60 + rest;
};
const metres = async (page) => Number((await page.locator('#height').innerText()).replaceAll(',', ''));

test('the keyboard alone starts, steers, fires, pauses and restarts', async ({ page }) => {
  const problems = await open(page, '?seed=5');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Fast' })).toBeChecked();
  await page.keyboard.press('Enter');
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'play');
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.down('Space');
  await expect.poll(() => metres(page)).toBeGreaterThan(40);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.up('Space');

  await page.keyboard.press('KeyP');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeFocused();
  const [height, time] = [await metres(page), await seconds(page)];
  await page.waitForTimeout(2200);
  expect(await metres(page)).toBe(height);
  expect(await seconds(page)).toBe(time);
  await page.keyboard.press('Enter');
  await expect.poll(() => metres(page)).toBeGreaterThan(height);

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Restart flight' }).click();
  await expect.poll(() => metres(page)).toBeLessThan(height);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Change settings' }).click();
  await expect(page.getByRole('button', { name: 'Start flight' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('reaching the black hole wins', async ({ page }) => {
  const problems = await open(page, '?at=24000&pilot=1&seed=5');
  await page.getByRole('radio', { name: 'Fast' }).check();
  await page.getByRole('button', { name: 'Start flight' }).click();
  await expect(page.getByRole('heading', { name: 'You escaped' })).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('#result-stats')).toContainText('25,000 m');
  await expect(page.getByRole('button', { name: 'Fly again' })).toBeFocused();
  expect(problems).toEqual([]);
});

test('hitting things ends a Regular flight and says why', async ({ page }) => {
  const problems = await open(page, '?at=9000&seed=5');
  await page.getByRole('radio', { name: 'Custom' }).check();
  await page.getByLabel(/Top speed/).fill('1200');
  await page.getByLabel(/Acceleration/).fill('5000');
  await page.getByLabel(/Acceleration/).blur();
  await expect(page.getByLabel(/Acceleration/)).toHaveValue('100');
  await page.getByRole('button', { name: 'Start flight' }).click();
  await expect(page.getByRole('heading', { name: 'Flight over' })).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('#result-text')).toContainText(/You hit an?.* with [\d,]+ m to go\./);
  await page.getByRole('button', { name: 'Fly again' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'play');
  expect(problems).toEqual([]);
});

test('mute is remembered', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start flight' }).click();
  await page.getByRole('button', { name: 'Mute' }).click();
  await page.reload();
  await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'true');
});

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [768, 1024],
  [844, 390],
  [1280, 800],
  [1920, 1080],
]) {
  test(`everything fits at ${width} x ${height}`, async ({ browser }) => {
    const touch = width < 1000;
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
    });
    const page = await context.newPage();
    const problems = await open(page, '?seed=5');
    const start = page.getByRole('button', { name: 'Start flight' });
    await expect(start).toBeInViewport({ ratio: 1 });
    await start.click();
    const shown = touch
      ? ['#height', '#shields', '#time', '#pause', '#boost', '#fire', '#hint']
      : ['#height', '#shields', '#time', '#pause', '#hint'];
    for (const id of shown) await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(problems).toEqual([]);
    await context.close();
  });
}

test('a thumb steers while the other one holds Boost', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await open(page, '?seed=5');
  await page.getByRole('radio', { name: 'Invincible' }).check();
  await page.getByRole('button', { name: 'Start flight' }).tap();
  const touches = await context.newCDPSession(page);
  const boost = await page.locator('#boost').boundingBox();
  const thumb = { x: boost.x + 38, y: boost.y + 38, id: 1 };
  const send = (type, touchPoints) => touches.send('Input.dispatchTouchEvent', { type, touchPoints });
  await send('touchStart', [thumb]);
  await expect(page.locator('#boost')).toHaveClass('held');
  await send('touchStart', [thumb, { x: 120, y: 500, id: 2 }]);
  await send('touchMove', [thumb, { x: 60, y: 460, id: 2 }]);
  await expect(page.locator('#boost')).toHaveClass('held');
  // Boost passes Medium's normal top speed.
  await expect
    .poll(async () => Number(await page.locator('#speed').innerText()), { timeout: 20_000 })
    .toBeGreaterThan(210);
  await send('touchEnd', []);
  await expect(page.locator('#boost')).not.toHaveClass('held');
  await context.close();
});

test('it runs with reduced motion', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  const problems = await open(page, '?at=24000&pilot=1&seed=5');
  await page.getByRole('button', { name: 'Start flight' }).click();
  await expect.poll(() => metres(page)).toBeGreaterThan(24050);
  expect(problems).toEqual([]);
  await context.close();
});

for (const [width, height] of [
  [940, 640],
  [288, 560],
]) {
  test(`it plays inside a ${width} x ${height} sandboxed frame, as on ronpicard.com`, async ({
    page,
    baseURL,
  }) => {
    await page.setContent(
      `<iframe style="width:${width}px;height:${height}px" sandbox="allow-scripts allow-same-origin" src="${baseURL}?seed=5"></iframe>`,
    );
    const game = page.frameLocator('iframe');
    await game.getByRole('button', { name: 'Start flight' }).click({ timeout: 20_000 });
    await expect(game.locator('#height')).toHaveText(/[1-9]\d/);
    // The page's own button covers the top right corner, so Pause must be clear of it.
    const frame = await page.locator('iframe').boundingBox();
    const pause = await game.locator('#pause').boundingBox();
    const right = frame.x + frame.width - pause.x - pause.width;
    expect(right > 100 || pause.y - frame.y > 60).toBe(true);
    await game.locator('#pause').click();
    await expect(game.getByRole('button', { name: 'Resume' })).toBeVisible();
    await page.keyboard.press('KeyP');
    await expect(game.locator('body')).toHaveAttribute('data-screen', 'play');
  });
}
