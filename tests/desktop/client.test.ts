import assert from 'node:assert/strict';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { _electron, type ElectronApplication } from 'playwright-core';

test('离线客户端可切换原生全屏、取消海上退出、重开续玩及迁移存档', { timeout: 90000 }, async t => {
  const profile = await mkdtemp(join(tmpdir(), '雾港引航 测试-'));
  const binary = process.env.HARBOR_EXECUTABLE;
  const errors: string[] = [];
  const apps = new Set<ElectronApplication>();
  t.after(async () => {
    for (const app of apps) {
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(win => win.destroy())).catch(() => {});
      await app.close().catch(() => {});
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  });
  async function launch() {
    const app = await _electron.launch({
      executablePath: binary,
      // A cross-build can also exercise its real app.asar in the host's Electron runtime.
      args: ['--user-data-dir=' + profile, ...(binary ? [] : [resolve(process.env.HARBOR_ASAR ?? '.')])],
      timeout: 15000,
    });
    apps.add(app);
    app.once('close', () => apps.delete(app));
    const data = await app.evaluate(({ app }) => app.getPath('userData'));
    assert.equal(await realpath(data), await realpath(profile));
    await app.context().setOffline(true);
    const page = await app.firstWindow({ timeout: 10000 });
    page.setDefaultTimeout(8000);
    // Electron already handles beforeunload in will-prevent-unload. A second
    // attempt by Playwright to close the same dialog races the native answer.
    page.on('dialog', async dialog => {
      if (dialog.type() !== 'beforeunload') errors.push(dialog.message());
      await dialog.dismiss().catch(() => {});
    });
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (/^https?:/.test(request.url())) errors.push(request.url());
    });
    await page.locator('#choose-game:enabled').waitFor();
    assert.equal(page.url(), 'harbor://game/index.html');
    assert.equal(await page.evaluate(() => typeof window.harborApp?.toggleFullscreen), 'function');
    assert.equal(await page.evaluate(() => typeof require), 'undefined');
    assert.equal(await page.evaluate(() => window.open('about:blank') === null), true);
    return { app, page };
  }

  // Exercise the actual BrowserWindow close path without displaying a native sheet.
  async function closeAtSea(app: ElectronApplication, accept: boolean) {
    return app.evaluate(({ BrowserWindow, dialog }, accept) => new Promise<string>(resolve => {
      const win = BrowserWindow.getAllWindows()[0];
      dialog.showMessageBoxSync = (_parent, options?: Electron.MessageBoxSyncOptions) => {
        resolve(options?.message ?? '');
        return accept ? 1 : 0;
      };
      if (process.platform === 'win32' && !accept) {
        win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F4', modifiers: ['alt'] });
        win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F4', modifiers: ['alt'] });
      } else {
        win.close();
      }
    }), accept);
  }

  const first = await launch();
  const { page, app } = first;
  await page.click('#choose-game');
  await page.click('#start-game');
  await page.getByRole('button', { name: '熟悉操作，跳过教学' }).click();
  await page.click('#quest-action');
  await page.click('#quest-next');
  await page.click('#quest-next');
  const initial = await app.evaluate(({ BrowserWindow, screen }) => {
    const win = BrowserWindow.getAllWindows()[0];
    const { width, height } = screen.getPrimaryDisplay().workAreaSize;
    win.setSize(Math.min(1120, width), Math.min(720, height));
    return win.getSize();
  });
  await page.click('#fullscreen');
  await page.locator('#fullscreen[aria-pressed=true]').waitFor();
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen()), true);
  await page.click('#fullscreen');
  await page.locator('#fullscreen[aria-pressed=false]').waitFor();
  if (process.platform === 'win32') {
    // Use Electron input rather than a synthetic DOM event so the native shortcut runs.
    for (const active of [true, false]) {
      await app.evaluate(({ BrowserWindow }) => {
        const { webContents } = BrowserWindow.getAllWindows()[0];
        webContents.focus();
        webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F11' });
        webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F11', modifiers: ['isautorepeat'] });
        webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F11' });
      });
      await page.locator(`#fullscreen[aria-pressed=${active}]`).waitFor();
      assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen()), active);
    }
  }
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  await page.keyboard.press('m');
  await page.locator('#atlas-dialog[open]').waitFor();
  await page.keyboard.press('m');
  await page.keyboard.press('ArrowRight');
  assert.equal(await closeAtSea(app, false), '放弃本段航程并退出？');
  await page.waitForFunction(() => document.hasFocus());
  const quit = app.waitForEvent('close', { timeout: 8000 });
  await closeAtSea(app, true);
  await quit;

  const second = await launch();
  assert.deepEqual(await second.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getSize()), initial);
  assert.match(await second.page.innerText('#continue-detail'), /西湾邮埠/);
  await second.page.click('#save-manager');
  const file = join(profile, '雾港引航 西湾邮埠.json');
  // Let Electron write the actual file without displaying a system save dialog.
  const download = await second.app.evaluateHandle(({ session }, file) => ({
    done: new Promise<string>(resolve => {
      session.defaultSession.once('will-download', (_event, item) => {
        item.setSavePath(file);
        item.once('done', (_event, state) => resolve(state));
      });
    }),
  }), file);
  await second.page.click('#export-save');
  assert.equal(await download.evaluate(transfer => transfer.done), 'completed');
  assert.equal(JSON.parse(await readFile(file, 'utf8')).ship.berth, '西湾邮埠');
  await second.page.setInputFiles('#save-file', file);
  await second.page.click('#confirm-proceed');
  await second.page.locator('#start-status:visible').waitFor();
  assert.match(await second.page.innerText('#start-status'), /已导入/);
  await second.page.click('#continue-game');
  await second.page.locator('#scene[data-phase=port]').waitFor();
  const saved = await second.page.evaluate(() => JSON.parse(localStorage.getItem('fog-harbor-world-v1')!));
  assert.equal(saved.progress.quests['main-first'], 'active');
  assert.equal(saved.ship.berth, '西湾邮埠');
  assert.deepEqual(errors, []);
  await second.app.close();
});
