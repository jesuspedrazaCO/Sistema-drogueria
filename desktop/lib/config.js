const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { findFreePort } = require('./ports');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I para no confundir al anotarlo
const normalize = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function makeRecoveryCode() {
  const chars = Array.from({ length: 12 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]);
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8)].map((g) => g.join('')).join('-');
}

function hashCode(code, salt) {
  return crypto.scryptSync(normalize(code), Buffer.from(salt, 'hex'), 32).toString('hex');
}

function verifyRecoveryCode(config, code) {
  if (!config.recovery?.salt || !config.recovery?.hash) return false;
  const expected = Buffer.from(config.recovery.hash, 'hex');
  const given = Buffer.from(hashCode(code, config.recovery.salt), 'hex');
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// Lee (o crea la primera vez) la configuración local: claves secretas de sesión, puerto de MongoDB
// y el hash del código de recuperación. Se guarda en la carpeta de datos del usuario de Windows.
async function loadConfig(userDataDir) {
  fs.mkdirSync(userDataDir, { recursive: true });
  const file = path.join(userDataDir, 'config.json');
  let config = {};
  try {
    config = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    config = {};
  }

  let changed = false;
  const ensure = (key, make) => {
    if (!config[key]) {
      config[key] = make();
      changed = true;
    }
  };
  ensure('jwtAccessSecret', () => crypto.randomBytes(48).toString('hex'));
  ensure('jwtRefreshSecret', () => crypto.randomBytes(48).toString('hex'));
  if (!config.mongoPort) {
    // El puerto debe ser siempre el mismo: MongoDB lo recuerda en la configuración del conjunto de réplicas
    config.mongoPort = await findFreePort(47200, 47999);
    changed = true;
  }

  let newRecoveryCode = null;
  if (!config.recovery) {
    newRecoveryCode = makeRecoveryCode();
    const salt = crypto.randomBytes(16).toString('hex');
    config.recovery = { salt, hash: hashCode(newRecoveryCode, salt) };
    changed = true;
  }

  if (changed) fs.writeFileSync(file, JSON.stringify(config, null, 2), { mode: 0o600 });
  return { config, newRecoveryCode };
}

function saveConfig(userDataDir, config) {
  fs.writeFileSync(path.join(userDataDir, 'config.json'), JSON.stringify(config, null, 2), { mode: 0o600 });
}

// Cambia el código de recuperación por uno nuevo (el anterior deja de servir) y devuelve el nuevo en claro.
function rotateRecoveryCode(userDataDir, config) {
  const code = makeRecoveryCode();
  const salt = crypto.randomBytes(16).toString('hex');
  config.recovery = { salt, hash: hashCode(code, salt) };
  saveConfig(userDataDir, config);
  return code;
}

module.exports = { loadConfig, saveConfig, rotateRecoveryCode, verifyRecoveryCode, makeRecoveryCode };
