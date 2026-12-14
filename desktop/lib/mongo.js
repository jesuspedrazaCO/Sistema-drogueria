const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { rotateLog } = require('./logs');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const STATUS_DLL_NOT_FOUND = [3221225781, -1073741515]; // falta Visual C++ Redistributable

// Arranca mongod (la base de datos) oculto, solo en 127.0.0.1, como conjunto de réplicas de un nodo.
// Las transacciones de la aplicación (ventas, compras, inventario) lo exigen.
function startMongod({ mongodPath, dbPath, port, logPath }) {
  fs.mkdirSync(dbPath, { recursive: true });
  rotateLog(logPath);
  const child = spawn(
    mongodPath,
    [
      '--dbpath', dbPath,
      '--port', String(port),
      '--bind_ip', '127.0.0.1',
      '--replSet', 'rs0',
      '--oplogSize', '256',
      '--wiredTigerCacheSizeGB', '0.5',
      '--logpath', logPath,
      '--logappend',
    ],
    { windowsHide: true, stdio: 'ignore' }
  );

  const handle = { child, exitCode: null, spawnError: null };
  handle.exited = new Promise((resolve) => {
    child.once('error', (err) => {
      handle.spawnError = err;
      resolve(-1);
    });
    child.once('exit', (code) => {
      handle.exitCode = code;
      resolve(code);
    });
  });
  return handle;
}

function describeMongodFailure(handle) {
  if (handle.spawnError) return `No se pudo iniciar la base de datos (${handle.spawnError.message}).`;
  if (STATUS_DLL_NOT_FOUND.includes(handle.exitCode)) {
    return 'Falta "Microsoft Visual C++ Redistributable". Instálalo desde https://aka.ms/vs/17/release/vc_redist.x64.exe y abre la aplicación de nuevo.';
  }
  return `La base de datos se cerró al iniciar (código ${handle.exitCode}). Revisa el archivo mongod.log.`;
}

// Espera a que mongod acepte conexiones, inicia el conjunto de réplicas la primera vez
// y espera a que sea el nodo principal (listo para escribir).
async function ensureReplicaSet({ mongodb, port, handle, timeoutMs = 90000 }) {
  const uri = `mongodb://127.0.0.1:${port}/?directConnection=true`;
  const deadline = Date.now() + timeoutMs;
  let client = null;

  while (!client) {
    if (handle && handle.exitCode !== null) throw new Error(describeMongodFailure(handle));
    if (handle?.spawnError) throw new Error(describeMongodFailure(handle));
    if (Date.now() > deadline) throw new Error('La base de datos tardó demasiado en iniciar.');
    const candidate = new mongodb.MongoClient(uri, { serverSelectionTimeoutMS: 1500 });
    try {
      await candidate.connect();
      client = candidate;
    } catch {
      await candidate.close().catch(() => {});
      await sleep(500);
    }
  }

  try {
    const admin = client.db('admin');
    try {
      await admin.command({ replSetGetStatus: 1 });
    } catch (err) {
      if (err.codeName === 'NotYetInitialized' || err.code === 94) {
        await admin.command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } });
      } else {
        throw err;
      }
    }
    while (Date.now() < deadline) {
      const hello = await admin.command({ hello: 1 });
      if (hello.isWritablePrimary) return;
      await sleep(400);
    }
    throw new Error('La base de datos no quedó lista para escribir.');
  } finally {
    await client.close().catch(() => {});
  }
}

// Apagado ordenado (evita dejar la base "a medias" si se corta la luz justo al cerrar)
async function stopMongod({ mongodb, port, handle }) {
  const client = new mongodb.MongoClient(`mongodb://127.0.0.1:${port}/?directConnection=true`, { serverSelectionTimeoutMS: 2000 });
  try {
    await client.connect();
    await client.db('admin').command({ shutdown: 1, timeoutSecs: 10 });
  } catch {
    // al apagarse, MongoDB corta la conexión: es lo esperado
  } finally {
    await client.close().catch(() => {});
  }
  if (handle) {
    const result = await Promise.race([handle.exited.then(() => 'exited'), sleep(20000).then(() => 'timeout')]);
    if (result === 'timeout') handle.child.kill();
  }
}

module.exports = { startMongod, ensureReplicaSet, stopMongod, describeMongodFailure };
