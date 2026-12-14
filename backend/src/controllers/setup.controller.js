import { asyncHandler } from '../utils/asyncHandler.js';
import * as setupService from '../services/setupService.js';

export const status = asyncHandler(async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ status: 'success', data: { needsSetup: await setupService.needsSetup() } });
});

export const create = asyncHandler(async (req, res) => {
  const user = await setupService.createFirstAdmin(req.body, { ip: req.ip, userAgent: req.get('user-agent') });
  res.status(201).json({ status: 'success', data: { user } });
});
