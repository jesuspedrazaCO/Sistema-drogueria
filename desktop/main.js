// Droguería - aplicación de escritorio (Windows).
// Arranca por dentro la base de datos (MongoDB local) y el servidor de la aplicación, y los muestra
// en una ventana. Todo queda en este computador y funciona sin internet.
const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { findFreePort, isPortFree } = require('./lib/ports');
const { loadConfig, saveConfig, rotateRecoveryCode, verifyRecoveryCode } = require('./lib/config');
const { makeChallenge, verifySupportResponse } = require('./lib/support');
const { startMongod, ensureReplicaSet, stopMongod } = require('./lib/mongo');
const { startApi, waitForHealth, runScript, stopApi } = require('./lib/api');

// Carpeta de datos en ASCII (aunque el nombre del programa lleve tilde): MongoDB es más estable así
app.setPath('userData', path.join(app.getPath('appData'), 'DrogueriaApp'));

const RESOURCES = app.isPackaged ? process.resourcesPath : path.join(__dirname, 'build-resources');
const BACKEND_DIR = path.join(RESOURCES, 'backend');
const WEB_DIR = path.join(RESOURCES, 'web');
const MONGOD = path.join(RESOURCES, 'mongod', process.platform === 'win32' ? 'mongod.exe' : 'mongod');

const USER_DATA = app.getPath('userData');
const DB_DIR = path.join(USER_DATA, 'db');
const LOG_DIR = path.join(USER_DATA, 'logs');
const BACKUP_DIR = path.join(app.getPath('documents'), 'Drogueria - Respaldos');

let mainWindow = null;
let config = null;
let mongoHandle = null;
let apiHandle = null;
let apiEnv = null;
let origin = null;
let quitting = false;
let started = false;
const recoveryAttempts = [];

function log(message) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.appendFileSync(path.join(LOG_DIR, 'main.log'), `${new Date().toISOString()} ${message}\n`);
  } catch {
    // el registro nunca debe impedir que la app abra
  }
}

// Detiene el servidor y la base de datos (si ya estaban abiertos)
async function cleanup() {
  await stopApi(apiHandle).catch(() => {});
  if (config) {
    const mongodb = createRequire(path.join(BACKEND_DIR, 'package.json'))('mongodb');
    await stopMongod({ mongodb, port: config.mongoPort, handle: mongoHandle }).catch((err) => log(`Apagado de MongoDB: ${err.message}`));
  }
}

function fatal(message) {
  log(`ERROR: ${message}`);
  dialog.showErrorBox('Droguería no pudo iniciar', `${message}\n\nRegistros: ${LOG_DIR}`);
  quitting = true;
  cleanup().finally(() => app.exit(1));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#F5F5F7',
    title: 'Droguería',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.loadFile(path.join(__dirname, 'ui', 'loading.html'));

  // La ventana solo puede mostrar la propia aplicación; los enlaces externos se abren en el navegador
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && (!origin || !url.startsWith(origin))) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('file://') || (origin && url.startsWith(origin))) return;
    event.preventDefault();
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
  });
}

function buildMenu() {
  return Menu.buildFromTemplate([
    {
      label: 'Archivo',
      submenu: [
        { label: 'Abrir carpeta de respaldos', click: () => { fs.mkdirSync(BACKUP_DIR, { recursive: true }); shell.openPath(BACKUP_DIR); } },
        { label: 'Abrir carpeta de registros', click: () => shell.openPath(LOG_DIR) },
        { type: 'separator' },
        { label: 'Salir', role: 'quit' },
      ],
    },
    {
      label: 'Ver',
      submenu: [
        { label: 'Recargar', role: 'reload' },
        { label: 'Pantalla completa', role: 'togglefullscreen' },
        { type: 'separator' },
        { label: 'Acercar', role: 'zoomIn' },
        { label: 'Alejar', role: 'zoomOut' },
        { label: 'Tamaño normal', role: 'resetZoom' },
      ],
    },
    {
      label: 'Ayuda',
      submenu: [
        { label: 'Recuperar acceso de administrador…', click: openRecovery },
        { type: 'separator' },
        { label: 'Acerca de Droguería', click: () => dialog.showMessageBox({ type: 'info', title: 'Droguería', message: `Droguería ${app.getVersion()}`, detail: `Funciona sin internet.\nDatos: ${DB_DIR}\nRespaldos: ${BACKUP_DIR}` }) },
      ],
    },
  ]);
}

// ---------- Recuperar acceso (código de recuperación + correo del usuario) ----------
function openRecovery() {
  if (!started) return;
  const win = new BrowserWindow({
    parent: mainWindow ?? undefined,
    modal: Boolean(mainWindow),
    width: 520,
    height: 700,
    resizable: false,
    minimizable: false,
    maximizable: false,
    autoHideMenuBar: true,
    title: 'Recuperar acceso',
    webPreferences: { preload: path.join(__dirname, 'ui', 'recovery-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'ui', 'recovery.html'));
}

// Código de solicitud para la recuperación con ayuda del desarrollador (se conserva hasta que se use)
ipcMain.handle('recovery:challenge', () => {
  if (!config.supportChallenge) {
    config.supportChallenge = makeChallenge();
    saveConfig(USER_DATA, config);
  }
  return config.supportChallenge;
});

ipcMain.handle('recovery:run', async (_event, { email, code, response }) => {
  const now = Date.now();
  while (recoveryAttempts.length && now - recoveryAttempts[0] > 10 * 60 * 1000) recoveryAttempts.shift();
  if (recoveryAttempts.length >= 5) return { ok: false, message: 'Demasiados intentos. Espera 10 minutos e inténtalo de nuevo.' };
  recoveryAttempts.push(now);

  const typed = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (typed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed)) return { ok: false, message: 'Escribe un correo válido (o déjalo vacío para usar el administrador).' };

  const viaSupport = typeof response === 'string' && response.trim() !== '';
  if (viaSupport) {
    if (!config.supportChallenge || !verifySupportResponse(config.supportChallenge, response)) {
      return { ok: false, message: 'El código de respuesta no es correcto para este código de solicitud.' };
    }
  } else if (!verifyRecoveryCode(config, code)) {
    return { ok: false, message: 'El código de recuperación no es correcto.' };
  }

  // Sin correo: se restablece el administrador (el más antiguo que esté activo)
  const { code: exit, output } = await runScript({ backendDir: BACKEND_DIR, env: apiEnv, script: 'resetPassword.js', args: [typed || '--admin'] });
  const match = output.match(/Contraseña temporal para (.+?): (\S+)/);
  if (exit === 0 && match) {
    recoveryAttempts.length = 0;
    log(`Recuperación de acceso usada para ${match[1]} (${viaSupport ? 'con ayuda del desarrollador' : 'con código'})`);
    delete config.supportChallenge; // un código de respuesta sirve una sola vez
    const newCode = rotateRecoveryCode(USER_DATA, config); // el código usado deja de servir: se entrega uno nuevo
    return { ok: true, email: match[1], password: match[2], newCode };
  }
  if (/No existe un usuario/.test(output)) return { ok: false, message: typed ? 'No existe un usuario con ese correo.' : 'No hay ningún administrador activo.' };
  log(`Falló la recuperación: ${output.slice(0, 300)}`);
  return { ok: false, message: 'No se pudo restablecer la contraseña. Revisa el archivo de registros.' };
});

// Las dependencias del servidor viajan en backend/deps (el instalador omite carpetas "node_modules");
// al iniciar se enlazan como backend/node_modules, que es donde Node las busca.
function ensureModules() {
  const link = path.join(BACKEND_DIR, 'node_modules');
  const deps = path.join(BACKEND_DIR, 'deps');
  if (fs.existsSync(link) || !fs.existsSync(deps)) return;
  try {
    fs.symlinkSync(deps, link, 'junction'); // enlace de carpeta: no necesita permisos de administrador
  } catch (err) {
    log(`No se pudo enlazar node_modules (${err.message}); se copia`);
    fs.cpSync(deps, link, { recursive: true });
  }
}

// ---------- Arranque ----------
async function boot() {
  Menu.setApplicationMenu(buildMenu());
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  createWindow();

  for (const [label, file] of [['la base de datos', MONGOD], ['el servidor', path.join(BACKEND_DIR, 'src', 'server.js')], ['la web', path.join(WEB_DIR, 'index.html')]]) {
    if (!fs.existsSync(file)) return fatal(`Instalación incompleta: falta ${label}. Vuelve a instalar la aplicación.`);
  }

  try {
    ensureModules();
  } catch (err) {
    return fatal(`No se pudieron preparar los componentes del servidor: ${err.message}`);
  }

  const loaded = await loadConfig(USER_DATA);
  config = loaded.config;
  const mongodb = createRequire(path.join(BACKEND_DIR, 'package.json'))('mongodb');

  // 1) Base de datos local
  if (await isPortFree(config.mongoPort)) {
    mongoHandle = startMongod({ mongodPath: MONGOD, dbPath: DB_DIR, port: config.mongoPort, logPath: path.join(LOG_DIR, 'mongod.log') });
    log(`mongod iniciado en el puerto ${config.mongoPort}`);
  } else {
    log(`El puerto ${config.mongoPort} ya estaba en uso: se intenta reutilizar la base de datos que quedó abierta`);
  }
  try {
    await ensureReplicaSet({ mongodb, port: config.mongoPort, handle: mongoHandle });
  } catch (err) {
    return fatal(err.message);
  }

  // 2) Servidor de la aplicación (sirve también la web)
  const apiPort = (await isPortFree(47615)) ? 47615 : await findFreePort(47616, 47699);
  origin = `http://127.0.0.1:${apiPort}`;
  apiEnv = {
    NODE_ENV: 'production',
    PORT: String(apiPort),
    HOST: '127.0.0.1',
    MONGODB_URI: `mongodb://127.0.0.1:${config.mongoPort}/drogueria?replicaSet=rs0`,
    CLIENT_URL: origin,
    JWT_ACCESS_SECRET: config.jwtAccessSecret,
    JWT_REFRESH_SECRET: config.jwtRefreshSecret,
    TRUST_PROXY_HOPS: '0',
    COOKIE_SECURE: 'false',
    ALLOW_SETUP: 'true',
    SERVE_WEB_DIR: WEB_DIR,
    BACKUP_DIR,
    RATE_LIMIT_API: '5000',
    RESEND_API_KEY: '',
  };
  apiHandle = startApi({ backendDir: BACKEND_DIR, env: apiEnv, logPath: path.join(LOG_DIR, 'api.log') });
  try {
    await waitForHealth({ url: `${origin}/api/v1/health`, handle: apiHandle });
  } catch (err) {
    return fatal(err.message);
  }

  started = true;
  log(`Aplicación lista en ${origin}`);
  apiHandle.exited.then(() => {
    if (!quitting) fatal('El servidor de la aplicación se detuvo inesperadamente. Abre la aplicación de nuevo.');
  });
  if (mainWindow) await mainWindow.loadURL(origin);

  // 3) Primera vez: mostrar el código de recuperación una sola vez
  if (loaded.newRecoveryCode && mainWindow) {
    await dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Código de recuperación',
      message: `Tu código de recuperación es:\n\n${loaded.newRecoveryCode}`,
      detail: 'Anótalo en papel y guárdalo en un lugar seguro. Sirve para recuperar el acceso si se olvida la contraseña del administrador (menú Ayuda > Recuperar acceso). No se volverá a mostrar.',
      buttons: ['Ya lo anoté'],
    });
  }
}

// ---------- Cierre ordenado: copia del día, servidor y luego base de datos ----------
app.on('before-quit', (event) => {
  if (quitting) return;
  quitting = true;
  if (!started && !mongoHandle && !apiHandle) return;
  event.preventDefault();
  (async () => {
    try {
      if (mainWindow) mainWindow.hide();
      if (started && apiEnv) await runScript({ backendDir: BACKEND_DIR, env: apiEnv, script: 'backupNow.js', timeoutMs: 45000 });
    } catch (err) {
      log(`No se pudo guardar la copia al cerrar: ${err.message}`);
    }
    await cleanup();
    log('Aplicación cerrada');
    app.exit(0);
  })();
});

app.on('window-all-closed', () => app.quit());

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(boot).catch((err) => fatal(err.message));
}
