const fs = require('node:fs');

// Si un registro pasó de 5 MB se archiva (conserva uno anterior) para que no crezca sin límite
function rotateLog(file, maxBytes = 5 * 1024 * 1024) {
  try {
    if (fs.statSync(file).size > maxBytes) fs.renameSync(file, `${file}.1`);
  } catch {
    // no existe todavía
  }
}

module.exports = { rotateLog };
