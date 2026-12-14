import { User, Settings } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';
import { ROLES } from '../config/roles.js';
import { audit } from './auditService.js';

let creating = false;

// Solo en la instalación de escritorio (ALLOW_SETUP=true) y mientras no exista ningún usuario.
// En la nube no se habilita: ahí el primer administrador se crea con "npm run create-admin".
export async function needsSetup() {
  if (!env.ALLOW_SETUP) return false;
  return (await User.countDocuments({})) === 0;
}

export async function createFirstAdmin({ businessName, name, email, password }, meta) {
  if (creating) throw new AppError('Ya se está configurando el sistema', 409);
  creating = true;
  try {
    if (!(await needsSetup())) throw new AppError('El sistema ya fue configurado', 409);

    const user = await User.create({ name, email, password, role: ROLES.ADMIN });
    const settings = await Settings.getSingleton();
    settings.set({ businessName, updatedBy: user._id });
    await settings.save();

    await audit({
      userId: user._id,
      userEmail: user.email,
      action: 'setup_completed',
      entity: 'User',
      entityId: user._id,
      meta,
    });
    return user;
  } finally {
    creating = false;
  }
}
