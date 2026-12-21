// Mundo Renda para Windows: abre o mesmo jogo HTML5 do APK numa janela própria, 100% offline.
// O salvamento usa o armazenamento local da janela (fica na pasta do usuário, em %APPDATA%\Mundo Renda).
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

if (!app.requestSingleInstanceLock()) { app.quit(); }

let janela = null;

function criarJanela() {
  janela = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 500,
    backgroundColor: '#14261f',
    title: 'Mundo Renda',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  Menu.setApplicationMenu(null);
  janela.once('ready-to-show', () => { janela.maximize(); janela.show(); });

  // F11 alterna tela cheia
  janela.webContents.on('before-input-event', (ev, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { janela.setFullScreen(!janela.isFullScreen()); ev.preventDefault(); }
  });

  // links externos abrem no navegador; a janela do jogo nunca sai do jogo
  janela.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  janela.webContents.on('will-navigate', (ev, url) => {
    if (!url.startsWith('file://')) { ev.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });

  janela.loadFile(path.join(__dirname, 'www', 'index.html'));
}

app.on('second-instance', () => { if (janela) { if (janela.isMinimized()) janela.restore(); janela.focus(); } });
app.whenReady().then(criarJanela);
app.on('window-all-closed', () => app.quit());
