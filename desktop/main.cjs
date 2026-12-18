// @ts-check
const { app, BrowserWindow, dialog, ipcMain, Menu, protocol, screen, session } = require('electron');
const { readFileSync, writeFileSync } = require('node:fs');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

// Match the AppUserModelID used by the NSIS Start menu and desktop shortcuts.
if (process.platform === 'win32') app.setAppUserModelId('com.samchowrock.fogharbor');

// A stable origin keeps saves independent of the installation directory.
const gameURL = 'harbor://game/index.html';
protocol.registerSchemesAsPrivileged([
  { scheme: 'harbor', privileges: { standard: true, secure: true } },
]);

function serveGame() {
  const types = new Map([
    ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
    ['.css', 'text/css; charset=utf-8'], ['.png', 'image/png'], ['.jpg', 'image/jpeg'],
  ]);
  const policy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
  protocol.handle('harbor', async request => {
    const url = new URL(request.url);
    if (url.host !== 'game' || request.method !== 'GET') return new Response(null, { status: 403 });
    try {
      // The web build is flat. Reject encoded separators as well as nested paths.
      const name = decodeURIComponent(url.pathname.slice(1));
      const type = types.get(path.extname(name));
      if (type && !/[/\\:\0]/.test(name)) {
        const data = await readFile(path.join(app.getAppPath(), 'dist', name));
        return new Response(new Uint8Array(data), { headers: {
          'Content-Type': type, 'Content-Security-Policy': policy, 'X-Content-Type-Options': 'nosniff',
        } });
      }
    } catch { /* Missing asset or malformed URL. */ }
    return new Response(null, { status: 404 });
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, done) => done(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
}

function createWindow() {
  const stateFile = path.join(app.getPath('userData'), 'window.json');
  const area = screen.getPrimaryDisplay().workAreaSize;
  const minWidth = Math.min(1024, area.width), minHeight = Math.min(680, area.height);
  let width = 1366, height = 846;
  try {
    const size = JSON.parse(readFileSync(stateFile, 'utf8'));
    if (Number.isInteger(size.width) && Number.isInteger(size.height)) {
      width = size.width;
      height = size.height;
    }
  } catch { /* First launch or invalid preferences. */ }
  const win = new BrowserWindow({
    width: Math.max(minWidth, Math.min(width, area.width)),
    height: Math.max(minHeight, Math.min(height, area.height)),
    minWidth, minHeight, center: true, show: false, backgroundColor: '#123c48',
    title: '雾港引航',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      devTools: !app.isPackaged,
    },
  });
  const contents = win.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question', message: '放弃本段航程并退出？',
      detail: '下次将从最近的港口或友岛继续。离开存档点后获得的物品、救援记录和任务进度都会回退。',
      buttons: ['取消', '放弃并退出'], defaultId: 0, cancelId: 0,
    });
    // Electron treats preventing this event as consent to unload the page.
    if (choice === 1) event.preventDefault();
  });
  win.on('close', () => {
    const { width, height } = win.getNormalBounds();
    try { writeFileSync(stateFile, JSON.stringify({ width, height })); }
    catch { /* A window preference must never prevent quitting. */ }
  });
  const toggleFullscreen = () => win.setFullScreen(!win.isFullScreen());
  if (process.platform === 'win32') {
    // The game captures unhandled keys. Consume Windows shortcuts before the
    // renderer and menu accelerators so that holding F11 toggles only once.
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || input.control || input.meta || input.shift) return;
      const fullscreen = input.key === 'F11' && !input.alt;
      const close = input.key === 'F4' && input.alt;
      if (!fullscreen && !close) return;
      event.preventDefault();
      if (input.isAutoRepeat) return;
      if (fullscreen) toggleFullscreen();
      else win.close();
    });
  }
  ipcMain.on('harbor:toggle-fullscreen', event => {
    if (event.senderFrame === contents.mainFrame && event.senderFrame.url === gameURL) toggleFullscreen();
  });
  const syncFullscreen = () => contents.send('harbor:fullscreen', win.isFullScreen());
  win.on('enter-full-screen', syncFullscreen);
  win.on('leave-full-screen', syncFullscreen);
  contents.on('did-finish-load', syncFullscreen);
  installMenu(toggleFullscreen);
  win.once('ready-to-show', () => win.show());
  win.loadURL(gameURL).catch(() => {
    dialog.showErrorBox('雾港引航', '无法加载游戏资源，请重新安装客户端。');
    app.quit();
  });
}

/** @param {() => void} toggleFullscreen */
function installMenu(toggleFullscreen) {
  const mac = process.platform === 'darwin';
  /** @type {Electron.MenuItemConstructorOptions[]} */
  const menu = [
    { label: '雾港引航', submenu: [
      { role: 'about', label: '关于雾港引航' },
      { type: 'separator' },
      { role: 'hide', label: '隐藏雾港引航', visible: mac },
      { role: 'hideOthers', label: '隐藏其他应用', visible: mac },
      { role: 'unhide', label: '显示全部', visible: mac },
      { role: 'quit', label: '退出雾港引航' },
    ] },
    { label: '编辑', submenu: [
      { role: 'undo', label: '撤销' }, { role: 'redo', label: '重做' },
      { type: 'separator' },
      { role: 'cut', label: '剪切' }, { role: 'copy', label: '复制' },
      { role: 'paste', label: '粘贴' }, { role: 'selectAll', label: '全选' },
    ] },
    { label: '窗口', submenu: [
      { label: '切换全屏', accelerator: mac ? 'Ctrl+Cmd+F' : 'F11', click: toggleFullscreen },
      { role: 'minimize', label: '最小化' }, { role: 'close', label: '关闭窗口' },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win?.isMinimized()) win.restore();
    win?.show();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    serveGame();
    createWindow();
  });
}
