// Restablece la contraseña de un usuario desde la línea de comandos (por si el único
// administrador olvidó la suya):  npm run reset-password -- correo@ejemplo.com
// Genera una contraseña temporal, la muestra una vez y obliga a cambiarla al entrar.
import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../models/index.js';
import { revokeAllSessions } from '../services/authService.js';
import { generateTemporaryPassword } from '../utils/tokens.js';

async function main() {
  const arg = (process.argv[2] ?? process.env.RESET_EMAIL ?? '').trim().toLowerCase();
  const useAdmin = arg === '--admin';
  const email = useAdmin ? '' : arg;
  if (!email && !useAdmin) {
    console.error('Uso: npm run reset-password -- correo@ejemplo.com   (o --admin para el administrador activo más antiguo)');
    process.exitCode = 1;
    return;
  }

  await connectDB();
  try {
    const user = useAdmin
      ? await User.findOne({ role: 'admin', isActive: true }).sort({ createdAt: 1 })
      : await User.findOne({ email });
    if (!user) {
      console.error(useAdmin ? 'No existe un usuario con ese correo (no hay administradores activos).' : 'No existe un usuario con ese correo.');
      process.exitCode = 1;
      return;
    }
    const temporaryPassword = generateTemporaryPassword();
    user.password = temporaryPassword;
    user.mustChangePassword = true;
    user.failedLoginAttempts = 0;
    user.lockUntil = undefined;
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    user.isActive = true;
    await user.save();
    await revokeAllSessions(user._id);
    console.log(`Contraseña temporal para ${user.email}: ${temporaryPassword}`);
    console.log('Deberá cambiarla al iniciar sesión.');
  } finally {
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
