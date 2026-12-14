// Prepara todo lo que va dentro del instalador (carpeta build-resources/):
//   web/      la aplicación web compilada (frontend)
//   backend/  el servidor con sus dependencias de producción
//   mongod/   mongod.exe (la base de datos para Windows)
// Se ejecuta solo con:  npm run dist   (o a mano: npm run prepare:resources)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MONGO_VERSION = process.env.MONGO_VERSION ?? '7.0.14';
const MONGO_URL = process.env.MONGOD_ZIP_URL ?? `https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-${MONGO_VERSION}.zip`;

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(desktop, '..');
const out = path.join(desktop, 'build-resources');
const vendor = path.join(desktop, 'vendor');
const cache = path.join(desktop, '.cache');

const step = (text) => console.log(`\n=== ${text}`);

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) throw new Error(`Falló: ${command} ${args.join(' ')}`);
}

const copyDir = (from, to) => fs.cpSync(from, to, { recursive: true });

function download(url, file, redirects = 5) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
          res.resume();
          return resolve(download(new URL(res.headers.location, url).href, file, redirects - 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`Descarga fallida (${res.statusCode}) de ${url}`));
        }
        const total = Number(res.headers['content-length'] ?? 0);
        let done = 0;
        let lastPct = -1;
        const stream = fs.createWriteStream(file);
        res.on('data', (chunk) => {
          done += chunk.length;
          const pct = total ? Math.floor((done / total) * 10) * 10 : -1;
          if (pct !== lastPct && pct >= 0) { lastPct = pct; process.stdout.write(`  ${pct}%\r`); }
        });
        res.pipe(stream);
        stream.on('finish', () => stream.close(() => resolve()));
        stream.on('error', reject);
      })
      .on('error', reject);
  });
}

function findFile(dir, name) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFile(full, name);
      if (found) return found;
    } else if (entry.name.toLowerCase() === name) {
      return full;
    }
  }
  return null;
}

async function ensureMongod() {
  const target = path.join(vendor, 'mongod.exe');
  if (process.env.MONGOD_EXE) {
    fs.mkdirSync(vendor, { recursive: true });
    fs.copyFileSync(process.env.MONGOD_EXE, target);
  }
  if (fs.existsSync(target)) return target;

  fs.mkdirSync(cache, { recursive: true });
  const zip = path.join(cache, `mongodb-${MONGO_VERSION}.zip`);
  if (!fs.existsSync(zip)) {
    console.log(`Descargando MongoDB ${MONGO_VERSION} para Windows (~300 MB, solo la primera vez)…`);
    try {
      await download(MONGO_URL, zip + '.part');
      fs.renameSync(zip + '.part', zip);
    } catch (err) {
      fs.rmSync(zip + '.part', { force: true });
      throw new Error(`${err.message}\n\nSolución manual: descarga el ZIP de Windows desde https://www.mongodb.com/try/download/community, extrae bin\\mongod.exe y ejecútalo así:\n  set MONGOD_EXE=C:\\ruta\\mongod.exe && npm run dist`);
    }
  }
  console.log('Extrayendo mongod.exe…');
  const { default: extract } = await import('extract-zip');
  const dir = path.join(cache, 'mongo-extract');
  fs.rmSync(dir, { recursive: true, force: true });
  await extract(zip, { dir });
  const found = findFile(dir, 'mongod.exe');
  if (!found) throw new Error('No se encontró mongod.exe dentro del ZIP de MongoDB');
  fs.mkdirSync(vendor, { recursive: true });
  fs.copyFileSync(found, target);
  fs.rmSync(dir, { recursive: true, force: true });
  return target;
}

try {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });

  step('1/3 Web (frontend)');
  if (!fs.existsSync(path.join(root, 'frontend', 'node_modules'))) run('npm', ['install'], path.join(root, 'frontend'));
  run('npm', ['run', 'build'], path.join(root, 'frontend'));
  copyDir(path.join(root, 'frontend', 'dist'), path.join(out, 'web'));

  step('2/3 Servidor (backend)');
  const backendOut = path.join(out, 'backend');
  fs.mkdirSync(backendOut, { recursive: true });
  copyDir(path.join(root, 'backend', 'src'), path.join(backendOut, 'src'));
  for (const file of ['package.json', 'package-lock.json']) {
    if (fs.existsSync(path.join(root, 'backend', file))) fs.copyFileSync(path.join(root, 'backend', file), path.join(backendOut, file));
  }
  run('npm', [fs.existsSync(path.join(backendOut, 'package-lock.json')) ? 'ci' : 'install', '--omit=dev'], backendOut);
  // electron-builder omite las carpetas "node_modules" al copiar recursos extra: se guarda como "deps"
  // y la app la enlaza como node_modules al iniciar (ver ensureModules en main.js)
  fs.renameSync(path.join(backendOut, 'node_modules'), path.join(backendOut, 'deps'));

  step('3/3 Base de datos (mongod.exe)');
  const mongod = await ensureMongod();
  fs.mkdirSync(path.join(out, 'mongod'), { recursive: true });
  fs.copyFileSync(mongod, path.join(out, 'mongod', 'mongod.exe'));

  console.log('\nRecursos listos en desktop/build-resources');
} catch (err) {
  console.error(`\nERROR: ${err.message}`);
  process.exit(1);
}
