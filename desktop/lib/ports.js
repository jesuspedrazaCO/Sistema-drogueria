const net = require('node:net');

// true si nadie está usando ese puerto en 127.0.0.1
function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(port, '127.0.0.1');
  });
}

async function findFreePort(min, max) {
  for (let i = 0; i < 100; i += 1) {
    const port = min + Math.floor(Math.random() * (max - min + 1));
    if (await isPortFree(port)) return port;
  }
  throw new Error('No se encontró un puerto libre en este equipo');
}

module.exports = { isPortFree, findFreePort };
