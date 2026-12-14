// Guarda la copia automática del día ahora mismo (reemplaza la de hoy si ya existe).
// La app de escritorio lo ejecuta al cerrarse:  npm run backup-now   (requiere BACKUP_DIR)
import { connectDB, disconnectDB } from '../config/db.js';
import { writeDailyBackup } from '../services/backupService.js';

async function main() {
  await connectDB();
  try {
    console.log(`Copia guardada: ${await writeDailyBackup()}`);
  } finally {
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
