import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { ROLES } from '../config/roles.js';
import { AppError } from '../utils/AppError.js';
import {
  AuditLog, Batch, Counter, Customer, Expense, Product, Purchase, Sale, Session,
  Settings, StockMovement, Supplier, User,
} from '../models/index.js';
import { audit } from './auditService.js';

// EJSON viene incluido en el driver de MongoDB que ya usa Mongoose (no hace falta otra dependencia)
const { EJSON } = mongoose.mongo.BSON;

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

export const BACKUP_FORMAT = 'drogueria-backup';
export const BACKUP_VERSION = 1;
const MAX_UNZIPPED_BYTES = 800 * 1024 * 1024;
const CHUNK = 500;
const FILE_RE = /^(auto|respaldo|pre-restauracion)-[\w.-]+\.json\.gz$/;

// Todo lo que se respalda. Las sesiones no: al restaurar todos deben volver a iniciar sesión.
const MODELS = [User, Supplier, Customer, Product, Batch, StockMovement, Purchase, Sale, Expense, AuditLog, Counter, Settings];
const nameOf = (Model) => Model.collection.collectionName;

let busy = false;
const exclusive = async (fn) => {
  if (busy) throw new AppError('Hay otra copia o restauración en curso. Espera unos segundos.', 409);
  busy = true;
  try {
    return await fn();
  } finally {
    busy = false;
  }
};

// Fecha/hora en Colombia (UTC-5, sin horario de verano) para los nombres de archivo
const stamp = (date = new Date()) => new Date(date.getTime() - 5 * 3600 * 1000).toISOString();
const dayStamp = (date) => stamp(date).slice(0, 10);
const fileStamp = (date) => stamp(date).slice(0, 16).replace('T', '_').replace(':', '-');

// ---------- Crear y leer el contenido de una copia ----------
async function buildPayload() {
  const collections = {};
  const counts = {};
  for (const Model of MODELS) {
    const docs = await Model.collection.find({}).toArray();
    collections[nameOf(Model)] = docs;
    counts[nameOf(Model)] = docs.length;
  }
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: new Date(), counts, collections };
}

// Cabecera en JSON normal (legible: formato, versión, conteos) y los datos en EJSON canónico,
// que conserva los tipos exactos de MongoDB (ObjectId, fechas, enteros vs decimales).
async function buildBackup() {
  const { collections, ...header } = await buildPayload();
  const json = `${JSON.stringify(header).slice(0, -1)},"collections":${EJSON.stringify(collections, { relaxed: false })}}`;
  return { buffer: await gzip(Buffer.from(json, 'utf8')), counts: header.counts };
}

async function parseBackup(buffer) {
  let text;
  try {
    text = (await gunzip(buffer, { maxOutputLength: MAX_UNZIPPED_BYTES })).toString('utf8');
  } catch {
    throw new AppError('El archivo no es una copia de seguridad válida (no se pudo descomprimir).', 422);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new AppError('El archivo está dañado: no se pudo leer su contenido.', 422);
  }

  if (data?.format !== BACKUP_FORMAT) throw new AppError('Este archivo no es una copia de seguridad de la droguería.', 422);
  if (!Number.isInteger(data.version) || data.version > BACKUP_VERSION) {
    throw new AppError('La copia viene de una versión más nueva del sistema. Actualiza el sistema antes de restaurarla.', 422);
  }

  try {
    data.collections = EJSON.deserialize(data.collections ?? {}, { relaxed: false });
  } catch {
    throw new AppError('El archivo está dañado: los datos no se pudieron interpretar.', 422);
  }

  const known = new Set(MODELS.map(nameOf));
  for (const [name, docs] of Object.entries(data.collections ?? {})) {
    if (!known.has(name)) throw new AppError(`La copia trae datos desconocidos ("${name}").`, 422);
    if (!Array.isArray(docs) || docs.some((d) => !d || typeof d !== 'object' || d._id === undefined)) {
      throw new AppError(`La copia está dañada en "${name}".`, 422);
    }
  }

  const users = data.collections?.[nameOf(User)] ?? [];
  if (!users.some((u) => u.role === ROLES.ADMIN && u.isActive !== false)) {
    throw new AppError('La copia no tiene ningún administrador activo; restaurarla te dejaría sin acceso.', 422);
  }
  return data;
}

// ---------- Carpeta de copias automáticas (modo escritorio) ----------
export const backupDir = () => env.BACKUP_DIR || null;

const safeName = (name) => {
  if (!FILE_RE.test(name ?? '') || path.basename(name) !== name) throw new AppError('Nombre de archivo inválido', 400);
  return name;
};

async function writeToDisk(prefix, buffer, date = new Date()) {
  const dir = backupDir();
  const name = `${prefix}-${prefix === 'auto' ? dayStamp(date) : fileStamp(date)}.json.gz`;
  await fs.mkdir(dir, { recursive: true });
  const finalPath = path.join(dir, name);
  const tmpPath = `${finalPath}.tmp`; // se escribe aparte y se renombra: nunca queda una copia a medias
  await fs.writeFile(tmpPath, buffer);
  await fs.rename(tmpPath, finalPath);
  return name;
}

export async function listLocalBackups() {
  const dir = backupDir();
  if (!dir) return [];
  let names;
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const items = [];
  for (const name of names.filter((n) => FILE_RE.test(n))) {
    const stat = await fs.stat(path.join(dir, name));
    items.push({
      name,
      size: stat.size,
      createdAt: stat.mtime,
      kind: name.startsWith('auto-') ? 'auto' : name.startsWith('pre-') ? 'pre-restore' : 'manual',
    });
  }
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

async function prune() {
  const items = await listLocalBackups();
  const drop = [
    ...items.filter((i) => i.kind === 'auto').slice(env.BACKUP_KEEP_DAILY),
    ...items.filter((i) => i.kind === 'pre-restore').slice(10),
  ];
  for (const item of drop) await fs.rm(path.join(backupDir(), item.name), { force: true });
}

export async function readLocalBackup(name) {
  if (!backupDir()) throw new AppError('Las copias en disco no están habilitadas', 400);
  try {
    return await fs.readFile(path.join(backupDir(), safeName(name)));
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('No se encontró esa copia', 404);
  }
}

// ---------- Operaciones ----------
export const exportBackup = (actor, meta) =>
  exclusive(async () => {
    const { buffer, counts } = await buildBackup();
    await audit({ userId: actor._id, userEmail: actor.email, action: 'backup_exported', metadata: { counts }, meta });
    return { buffer, filename: `respaldo-drogueria-${fileStamp(new Date())}.json.gz` };
  });

export const saveBackupToDisk = (actor, meta) =>
  exclusive(async () => {
    if (!backupDir()) throw new AppError('Las copias en disco no están habilitadas en este servidor', 400);
    const { buffer, counts } = await buildBackup();
    const name = await writeToDisk('respaldo', buffer);
    await audit({ userId: actor._id, userEmail: actor.email, action: 'backup_saved', metadata: { name, counts }, meta });
    return { name, size: buffer.length };
  });

export const restoreBackup = (buffer, actor, meta) =>
  exclusive(async () => {
    const data = await parseBackup(buffer); // se valida TODO antes de tocar la base de datos

    // Red de seguridad: copia del estado actual antes de reemplazarlo
    let safetyFile = null;
    if (backupDir()) {
      const current = await buildBackup();
      safetyFile = await writeToDisk('pre-restauracion', current.buffer);
    }

    const restored = {};
    for (const Model of MODELS) {
      const docs = data.collections?.[nameOf(Model)] ?? [];
      await Model.collection.deleteMany({});
      for (let i = 0; i < docs.length; i += CHUNK) await Model.collection.insertMany(docs.slice(i, i + CHUNK));
      restored[nameOf(Model)] = docs.length;
    }
    await Session.deleteMany({}); // todos deben iniciar sesión de nuevo

    await audit({
      userEmail: actor.email,
      action: 'backup_restored',
      metadata: { createdAt: data.createdAt, counts: restored, safetyFile },
      meta,
    });
    return { restored, safetyFile };
  });

// Copia automática del día (si ya existe la de hoy, se reemplaza por una más reciente)
export const writeDailyBackup = () =>
  exclusive(async () => {
    if (!backupDir()) throw new AppError('Las copias en disco no están habilitadas', 400);
    const { buffer } = await buildBackup();
    const name = await writeToDisk('auto', buffer);
    await prune();
    return name;
  });

// Una copia por día mientras la aplicación esté abierta (revisa cada hora y al arrancar)
async function runDailyBackup() {
  if (!backupDir() || busy) return;
  const today = dayStamp(new Date());
  const existing = await listLocalBackups();
  if (existing.some((i) => i.name === `auto-${today}.json.gz`)) return;
  console.log(`Copia automática creada: ${await writeDailyBackup()}`);
}

export function startBackupScheduler() {
  if (!backupDir()) return;
  const tick = () => runDailyBackup().catch((err) => console.error('Falló la copia automática:', err.message));
  setTimeout(tick, 20 * 1000).unref();
  setInterval(tick, 60 * 60 * 1000).unref();
}
