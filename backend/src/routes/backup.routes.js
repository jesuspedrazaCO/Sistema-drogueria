import { Router, raw } from 'express';
import * as backups from '../controllers/backup.controller.js';
import { protect } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { PERMISSIONS } from '../config/permissions.js';
import { fileParamSchema, restoreLocalSchema, restoreUploadSchema } from '../validators/backup.validators.js';

const router = Router();

// Copias de seguridad: solo administradores
router.use(protect, authorize(...PERMISSIONS.manageBackups));

router.get('/', backups.status);
router.get('/export', backups.exportAll);
router.post('/save', backups.saveNow);
router.get('/files/:name', validate(fileParamSchema), backups.downloadLocal);

// El archivo llega como cuerpo binario (no JSON); este parser solo aplica a esta ruta
router.post('/restore', validate(restoreUploadSchema), raw({ type: () => true, limit: '300mb' }), backups.restoreUpload);
router.post('/restore/:name', validate(restoreLocalSchema), backups.restoreLocal);

export default router;
