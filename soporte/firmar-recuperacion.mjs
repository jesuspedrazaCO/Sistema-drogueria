// HERRAMIENTA SOLO PARA EL DESARROLLADOR (no se incluye en el instalador).
// Uso:  node soporte/firmar-recuperacion.mjs XXXX-XXXX-XXXX-XXXX [ruta/soporte-privada.pem]
// Imprime el "código de respuesta" que debes enviarle al cliente.
import crypto from 'node:crypto';
import fs from 'node:fs';

const challenge = String(process.argv[2] ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const keyPath = process.argv[3] ?? process.env.SOPORTE_CLAVE ?? 'soporte-privada.pem';
if (challenge.length !== 16) {
  console.error('Uso: node soporte/firmar-recuperacion.mjs XXXX-XXXX-XXXX-XXXX [soporte-privada.pem]');
  process.exit(1);
}
const key = crypto.createPrivateKey(fs.readFileSync(keyPath));
const signature = crypto.sign(null, Buffer.from(`drogueria-recovery:${challenge}`), key);
console.log(signature.toString('base64url'));
