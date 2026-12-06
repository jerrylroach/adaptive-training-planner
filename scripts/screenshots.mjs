// Regenerates docs/*.png. Needs a local Chrome and `npm i --no-save playwright-core`.
// Usage: node scripts/screenshots.mjs   (starts its own dev server on :3199 with a fixed date)
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { chromium } from 'playwright-core';

const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const dataFile = 'data/screenshot-state.json';
rmSync(dataFile, { force: true });
const server = spawn('npx', ['tsx', 'src/server/index.ts'], {
  env: { ...process.env, PORT: '3199', DATA_FILE: dataFile, PLANNER_TODAY: '2026-09-09' },
  stdio: 'inherit',
});
const url = 'http://localhost:3199';
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(`${url}/api/state`)).ok) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 500));
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1.5, colorScheme: 'light' });
  await page.goto(url);
  await page.locator('.chip').first().waitFor();
  await page.locator('button.chip', { hasText: 'Sweet spot' }).nth(1).click();
  await page.screenshot({ path: 'docs/overview.png' });

  // Skip the second sweet spot: the week is refilled and the log explains why.
  await page.getByRole('button', { name: 'Skip & re-plan' }).click();
  await page.locator('.change').first().waitFor();
  await page.screenshot({ path: 'docs/skip-replan.png' });
} finally {
  await browser.close();
  server.kill();
}
