const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { rotateLog } = require('./logs');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// El servidor y los scripts corren con el propio Node de Electron (ELECTRON_RUN_AS_NODE):
// no hace falta instalar Node en el computador del cliente.
const nodeEnv = (env) => ({ ...process.env, ...env, ELECTRON_RUN_AS_NODE: '1' });

function startApi({ backendDir, env, logPath }) {
  rotateLog(logPath);
  const fd = fs.openSync(logPath, 'a');
  const child = spawn(process.execPath, [path.join(backendDir, 'src', 'server.js')], {
    cwd: backendDir,
    env: nodeEnv(env),
    windowsHide: true,
    stdio: ['ignore', fd, fd],
  });
  const handle = { child, exitCode: null };
  handle.exited = new Promise((resolve) => {
    child.once('error', () => { handle.exitCode = -1; resolve(-1); });
    child.once('exit', (code) => { handle.exitCode = code ?? -1; resolve(handle.exitCode); });
  }).finally(() => fs.closeSync(fd));
  return handle;
}

function ping(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 2000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

async function waitForHealth({ url, handle, timeoutMs = 60000 }) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (handle.exitCode !== null) throw new Error('El servidor de la aplicación se cerró al iniciar. Revisa el archivo api.log.');
    if (await ping(url)) return;
    await sleep(400);
  }
  throw new Error('El servidor de la aplicación tardó demasiado en iniciar.');
}

// Ejecuta uno de los scripts del backend (restablecer contraseña, copia al cerrar) y devuelve su salida
function runScript({ backendDir, env, script, args = [], timeoutMs = 60000 }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(backendDir, 'src', 'scripts', script), ...args], {
      cwd: backendDir,
      env: nodeEnv(env),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.once('error', (err) => { clearTimeout(timer); resolve({ code: -1, output: err.message }); });
    child.once('exit', (code) => { clearTimeout(timer); resolve({ code: code ?? -1, output }); });
  });
}

async function stopApi(handle) {
  if (!handle || handle.exitCode !== null) return;
  handle.child.kill();
  await Promise.race([handle.exited, sleep(8000)]);
}

module.exports = { startApi, waitForHealth, runScript, stopApi };
