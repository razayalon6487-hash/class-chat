'use strict';

const { app, BrowserWindow, ipcMain, dialog, Menu, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');
const https = require('node:https');
const { spawn } = require('node:child_process');

const MIME_BY_EXT = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
};

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1120,
    height: 740,
    minWidth: 860,
    minHeight: 580,
    title: "הצ'אט של השכבה",
    backgroundColor: '#0b1020',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.on('closed', () => {
    win = null;
  });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === 'media' || permission === 'audioCapture');
  });
  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    return permission === 'media' || permission === 'audioCapture';
  });
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('pick-image', async () => {
  const result = await dialog.showOpenDialog(win, {
    title: 'בחר תמונת רקע',
    properties: ['openFile'],
    filters: [{ name: 'תמונות', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
  });
  if (result.canceled || !result.filePaths.length) return null;

  const filePath = result.filePaths[0];
  const ext = path.extname(filePath).slice(1).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) return null;

  try {
    const data = await fs.promises.readFile(filePath);
    return `data:${mime};base64,${data.toString('base64')}`;
  } catch {
    return null;
  }
});

// ===================== עדכון אוטומטי =====================

const UPDATE_MAX_REDIRECTS = 6;
const UPDATE_MIN_SIZE = 1024 * 1024;
let updateInProgress = false;

function sendUpdateProgress(data) {
  if (win && !win.isDestroyed()) win.webContents.send('update-progress', data);
}

function downloadUpdateFile(url, dest, redirectsLeft, onProgress) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return reject(new Error('כתובת ההורדה של העדכון לא תקינה'));
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return reject(new Error('כתובת ההורדה של העדכון לא תקינה'));
    }
    const mod = parsed.protocol === 'https:' ? https : http;
    const req = mod.get(
      parsed,
      { headers: { 'User-Agent': 'ClassChat-Updater', Accept: 'application/octet-stream' }, timeout: 30000 },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) return reject(new Error('יותר מדי הפניות בהורדת העדכון'));
          let next;
          try {
            next = new URL(res.headers.location, parsed).toString();
          } catch {
            return reject(new Error('כתובת ההורדה של העדכון לא תקינה'));
          }
          downloadUpdateFile(next, dest, redirectsLeft - 1, onProgress).then(resolve, reject);
          return;
        }
        if (status !== 200) {
          res.resume();
          return reject(new Error(status === 404 ? 'קובץ העדכון לא נמצא בשרת (404)' : 'ההורדה נכשלה (קוד ' + status + ')'));
        }
        const total = Number(res.headers['content-length']) || 0;
        let received = 0;
        let lastEmit = 0;
        let settled = false;
        const out = fs.createWriteStream(dest);
        const fail = (message) => {
          if (settled) return;
          settled = true;
          res.destroy();
          out.destroy();
          reject(new Error(message));
        };
        res.on('data', (chunk) => {
          received += chunk.length;
          const now = Date.now();
          if (now - lastEmit > 150) {
            lastEmit = now;
            onProgress(received, total);
          }
        });
        res.on('error', () => fail('החיבור נקטע באמצע ההורדה'));
        res.on('aborted', () => fail('החיבור נקטע באמצע ההורדה'));
        res.on('close', () => {
          if (!settled && !res.complete) fail('החיבור נקטע באמצע ההורדה');
        });
        out.on('error', () => fail('לא הצלחתי לשמור את קובץ העדכון'));
        out.on('finish', () => {
          if (settled) return;
          settled = true;
          onProgress(received, total || received);
          resolve({ size: received });
        });
        res.pipe(out);
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (err) => {
      reject(new Error(err && err.message === 'timeout' ? 'ההורדה ארכה יותר מדי זמן' : 'אין חיבור לאינטרנט או שמקור העדכון לא זמין'));
    });
  });
}

async function runUpdate(url) {
  if (updateInProgress) return { ok: false, error: 'העדכון כבר בהורדה' };
  const target = String(url || '').trim();
  if (!/^https?:\/\/\S+$/i.test(target)) return { ok: false, error: 'לא הוגדר קישור להורדת העדכון' };
  updateInProgress = true;
  const dir = path.join(os.tmpdir(), 'ClassChat-Update');
  const file = path.join(dir, 'ClassChat-Setup.exe');
  try {
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.rm(file, { force: true }).catch(() => {});
    sendUpdateProgress({ phase: 'download', percent: 0 });
    const info = await downloadUpdateFile(target, file, UPDATE_MAX_REDIRECTS, (received, total) => {
      sendUpdateProgress({
        phase: 'download',
        received,
        total,
        percent: total ? Math.min(100, Math.round((received / total) * 100)) : 0,
      });
    });
    if (info.size < UPDATE_MIN_SIZE) throw new Error('קובץ העדכון שהורד לא תקין');
    const fh = await fs.promises.open(file, 'r');
    let magicOk = false;
    try {
      const buf = Buffer.alloc(2);
      await fh.read(buf, 0, 2, 0);
      magicOk = buf[0] === 0x4d && buf[1] === 0x5a;
    } finally {
      await fh.close();
    }
    if (!magicOk) throw new Error('קובץ העדכון שהורד לא תקין');
    sendUpdateProgress({ phase: 'install', percent: 100 });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const installer = spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' });
    installer.on('error', () => {});
    installer.unref();
    setTimeout(() => app.quit(), 500);
    return { ok: true };
  } catch (err) {
    updateInProgress = false;
    return { ok: false, error: (err && err.message) || 'הורדת העדכון נכשלה' };
  }
}

ipcMain.handle('install-update', (_event, url) => runUpdate(url));
