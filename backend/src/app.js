import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import morgan from 'morgan';
import hpp from 'hpp';
import mongoSanitize from 'express-mongo-sanitize';

import { env } from './config/env.js';
import { AppError } from './utils/AppError.js';
import { apiLimiter } from './middleware/rateLimiters.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import routes from './routes/index.js';

const app = express();

// Render / Vercel van detrás de proxies: necesario para el rate limit y la auditoría por IP.
// Ajustar TRUST_PROXY_HOPS según la cadena real (ver README).
app.set('trust proxy', env.TRUST_PROXY_HOPS);
app.disable('x-powered-by');

// Seguridad
// En modo escritorio la API también sirve la web por http://127.0.0.1, así que no se fuerza https
app.use(
  helmet(
    env.SERVE_WEB_DIR
      ? { contentSecurityPolicy: { useDefaults: true, directives: { 'upgrade-insecure-requests': null } } }
      : {}
  )
);
app.use(
  cors({
    origin(origin, callback) {
      // Permite herramientas sin origen (Postman, health checks) y la lista blanca
      if (!origin || env.CLIENT_URLS.includes(origin)) return callback(null, true);
      return callback(new AppError('Origen no permitido por CORS', 403));
    },
    credentials: true,
  })
);
app.use('/api', apiLimiter);

// Parsers (con límite de tamaño). Las compras y cargas de inventario traen muchas líneas,
// por eso esas rutas aceptan un cuerpo mayor; el resto de la API se queda en 10kb.
app.use(['/api/v1/purchases', '/api/v1/inventory', '/api/v1/sales'], express.json({ limit: '100kb' }));
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use(cookieParser());

// Sanitización contra inyección NoSQL y contaminación de parámetros
app.use(mongoSanitize());
app.use(hpp());

app.use(compression());
if (!env.isProd) app.use(morgan('dev'));

// Rutas
app.use('/api/v1', routes);

// Modo escritorio: la misma aplicación entrega la web compilada (y deja que React maneje las rutas)
if (env.SERVE_WEB_DIR) {
  const indexFile = path.join(env.SERVE_WEB_DIR, 'index.html');
  app.use(
    express.static(env.SERVE_WEB_DIR, {
      index: false,
      setHeaders: (res, file) => {
        if (file.endsWith('index.html')) res.set('Cache-Control', 'no-cache');
      },
    })
  );
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(indexFile, { headers: { 'Cache-Control': 'no-cache' } }));
}

// Errores
app.use(notFound);
app.use(errorHandler);

export default app;
