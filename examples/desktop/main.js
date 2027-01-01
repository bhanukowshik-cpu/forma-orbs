// Memo: press the keys anywhere, say it, and it is saved. A see-through window that holds one orb.
const { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, screen, session, shell, systemPreferences, Tray } = require('electron'), fs = require('fs'), path = require('path');
const KEYS = 'CommandOrControl+Shift+Space', W = 460, H = 150; let win, tray;
const folder = () => { const d = path.join(app.getPath('documents'), 'Memo'); fs.mkdirSync(d, { recursive: true }); return d; };

function place() { const { workArea: a } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()); win.setBounds({ x: Math.round(a.x + (a.width - W) / 2), y: a.y + a.height - H - 24, width: W, height: H }); }
function toggle() { if (win.isVisible()) return win.webContents.send('keys'); place(); win.show(); win.webContents.send('open'); }

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => win && toggle());
app.whenReady().then(async () => {
  app.dock?.hide(); if (process.platform === 'win32') app.setAppUserModelId('build.forma.memo');
  session.defaultSession.setPermissionRequestHandler((w, what, ok) => ok(what === 'media'));
  win = new BrowserWindow({ width: W, height: H, show: false, frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.setAlwaysOnTop(true, 'screen-saver'); win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  await win.loadFile('memo.html', { query: { keys: process.platform === 'darwin' ? '⌘ ⇧ Space' : 'Ctrl Shift Space' } });
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'tray.png')).resize({ width: 18, height: 18 })); tray.setToolTip('Memo'); tray.on('click', toggle);
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'New memo', accelerator: KEYS, click: toggle }, { label: 'Open the folder', click: () => shell.openPath(folder()) }, { type: 'separator' }, { label: 'Quit Memo', click: () => app.quit() }]));
  if (!globalShortcut.register(KEYS, toggle)) console.warn('Memo: another app already uses ' + KEYS);
  toggle();
});
ipcMain.handle('microphone', () => (process.platform === 'darwin' ? systemPreferences.askForMediaAccess('microphone') : true));
ipcMain.handle('save', (e, bytes) => { const d = new Date(), two = (n) => String(n).padStart(2, '0'), name = `Memo ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.webm`; fs.writeFileSync(path.join(folder(), name), Buffer.from(bytes)); return name; });
ipcMain.on('hide', () => win.hide()); ipcMain.on('folder', () => shell.openPath(folder()));
app.on('will-quit', () => globalShortcut.unregisterAll()); app.on('window-all-closed', () => {});
