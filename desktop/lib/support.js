// Recuperación con ayuda del desarrollador (cuando se perdió el código de recuperación).
// La app muestra un "código de solicitud"; el desarrollador lo firma con su clave PRIVADA
// (que nunca está en la app) y devuelve un "código de respuesta". Aquí solo se verifica con la clave pública.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PREFIX = 'drogueria-recovery:';

function publicKey() {
  return crypto.createPublicKey(fs.readFileSync(path.join(__dirname, 'soporte-publica.pem')));
}

function makeChallenge() {
  const chars = Array.from({ length: 16 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

const normalizeChallenge = (value) => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function verifySupportResponse(challenge, response) {
  try {
    const signature = Buffer.from(String(response ?? '').replace(/\s+/g, ''), 'base64url');
    if (signature.length !== 64) return false;
    return crypto.verify(null, Buffer.from(PREFIX + normalizeChallenge(challenge)), publicKey(), signature);
  } catch {
    return false;
  }
}

module.exports = { makeChallenge, verifySupportResponse, normalizeChallenge };
