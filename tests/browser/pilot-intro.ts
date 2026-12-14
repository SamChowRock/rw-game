import type { Page } from 'playwright-core';

export async function readPilotIntro(page: Page) {
  const intro = page.locator('#quest-dialog[data-kind="intro"]');
  for (let step = 0; step < 4; step++) {
    await intro.getByRole('button', { name: '下一步', exact: true }).click();
  }
  await intro.getByRole('button', { name: '去领任务' }).click();
  await page.locator('#quest-dialog').waitFor({ state: 'hidden' });
}
