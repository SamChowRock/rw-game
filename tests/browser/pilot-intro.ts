import type { Page } from 'playwright-core';

export async function readPilotIntro(page: Page,slot:0|1=0) {
  const intro = page.locator('#quest-dialog[data-kind="intro"]');
  await intro.getByRole('button', { name: '下一步', exact: true }).click();
  await intro.getByRole('button', { name: '开始实操', exact: true }).click();
  for (const [step,key] of [
    ['tour-station-open','j'], ['tour-station-close','j'],
    ['tour-atlas-open','m'], ['tour-atlas-close','m'],
    ['equip-open','b'],
  ]) {
    await page.locator('#pilot-coach[data-step='+step+']').waitFor();
    await page.keyboard.press(key);
  }
  await page.locator('#pilot-coach[data-step=equip-fit]').waitFor();
  await page.selectOption('#equip-'+slot,'turtle');
  await page.locator('#pilot-coach[data-step=equip-stowed]').waitFor();
  await page.keyboard.press('b');
  await page.locator('#pilot-coach').waitFor({state:'hidden'});
  await page.locator('#quest-action').waitFor();
}
