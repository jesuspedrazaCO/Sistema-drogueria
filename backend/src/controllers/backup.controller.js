import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import * as backups from '../services/backupService.js';

const requestMeta = (req) => ({ ip: req.ip, userAgent: req.get('user-agent') });

const sendFile = (res, filename, buffer) => {
  res.set({
    'Content-Type': 'application/gzip',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Content-Length': buffer.length,
    'Cache-Control': 'no-store',
  });
  res.send(buffer);
};

export const status = asyncHandler(async (_req, res) => {
  const items = await backups.listLocalBackups();
  res.json({ status: 'success', data: { localEnabled: Boolean(backups.backupDir()), dir: backups.backupDir(), items } });
});

export const exportAll = asyncHandler(async (req, res) => {
  const { buffer, filename } = await backups.exportBackup(req.user, requestMeta(req));
  sendFile(res, filename, buffer);
});

export const saveNow = asyncHandler(async (req, res) => {
  const data = await backups.saveBackupToDisk(req.user, requestMeta(req));
  res.status(201).json({ status: 'success', data });
});

export const downloadLocal = asyncHandler(async (req, res) => {
  sendFile(res, req.params.name, await backups.readLocalBackup(req.params.name));
});

export const restoreUpload = asyncHandler(async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new AppError('No se recibió ningún archivo', 400);
  const data = await backups.restoreBackup(req.body, req.user, requestMeta(req));
  res.json({ status: 'success', data });
});

export const restoreLocal = asyncHandler(async (req, res) => {
  const buffer = await backups.readLocalBackup(req.params.name);
  const data = await backups.restoreBackup(buffer, req.user, requestMeta(req));
  res.json({ status: 'success', data });
});
