require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');

const { connectDB, closeDB } = require('./config/database');
const { assertSecrets } = require('./utils/token');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { generalLimiter } = require('./middleware/rateLimiter');
const { ensureDir, UPLOAD_DIR } = require('./middleware/upload');
const sanitizeInput = require('./middleware/sanitize');
const logger = require('./utils/logger');

const app = express();

/* ---------- Security & parsing ---------- */
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

const IS_PROD = process.env.NODE_ENV === 'production';
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true); // non-browser clients / same-origin
      if (allowedOrigins.length === 0) return cb(null, !IS_PROD); // open in dev only
      // Unknown origins simply get no CORS headers (browser blocks), not a 500.
      return cb(null, allowedOrigins.includes(origin));
    },
    credentials: true
  })
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(sanitizeInput); // strip $-operators / dotted keys (NoSQL injection)
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(generalLimiter);

/* ---------- Static uploads ---------- */
// UPLOAD_DIR is resolved once (relative to backend/) in middleware/upload.js.
['images', 'pdfs', 'media'].forEach((d) => ensureDir(path.join(UPLOAD_DIR, d)));
const INLINE_EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.mp4', '.webm', '.mp3', '.m4a', '.ogg', '.wav']);
// Library PDFs may be paid: they are only served through
// GET /api/education/library/:id/download, which checks access.
app.use('/uploads/pdfs', (_req, res) => res.status(404).end());
// Vendor identity documents: admins read them through the market vendor API.
app.use('/uploads/kyc', (_req, res) => res.status(404).end());
app.use(
  '/uploads',
  express.static(UPLOAD_DIR, {
    maxAge: '7d',
    dotfiles: 'deny',
    setHeaders: (res, filePath) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      if (!INLINE_EXT.has(path.extname(filePath).toLowerCase())) {
        res.setHeader('Content-Disposition', 'attachment');
      }
    }
  })
);

/* ---------- Optional static frontend ---------- */
// If you drop the frontend build (or your index.html + css/images) in ../public,
// these lines will serve it from the same origin.
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

/* ---------- Routes ---------- */
app.use('/api/health', require('./routes/health'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/wallet', require('./routes/wallet'));
app.use('/api/shares', require('./routes/shares'));
app.use('/api/partners', require('./routes/partners'));
app.use('/api/adverts', require('./routes/adverts'));
app.use('/api/rentals', require('./routes/rentals'));
app.use('/api/agriculture', require('./routes/agriculture'));
app.use('/api/education', require('./routes/education'));
app.use('/api/entertainment', require('./routes/entertainment'));
app.use('/api/finance', require('./routes/finance'));
app.use('/api/chess', require('./routes/chess'));
app.use('/api/prohire', require('./routes/prohire'));
app.use('/api/ai', require('./routes/ai'));
app.use('/api/search', require('./routes/search'));

/* ---------- Legacy endpoints (no v3 equivalent yet) ----------
   These controllers share the v3 User / Wallet models via
   utils/walletBridge.js and the v3 auth middleware. */
const legacyRoutes = {
  services: 'serviceRoutes',
  applications: 'applicationRoutes',
  payments: 'paymentRoutes',
  hardware: 'hardwareRoutes',
  contact: 'contactRoutes',
  market: 'marketRoutes',
  etf: 'etfRoutes',
  bets: 'betRoutes',
  consultation: 'consultationRoutes',
  construction: 'constructionRoutes',
  social: 'socialRoutes',
  notifications: 'notificationRoutes',
  messages: 'messageRoutes'
};
for (const [mount, file] of Object.entries(legacyRoutes)) {
  app.use(`/api/${mount}`, require(`./routes/${file}`));
}

/* ---------- API index ---------- */
app.get('/api', (req, res) => {
  res.json({
    success: true,
    name: 'Zeroth Business Solutions API',
    version: process.env.npm_package_version || '3.4.0',
    endpoints: [
      '/api/health',
      '/api/auth',
      '/api/users',
      '/api/wallet',
      '/api/shares',
      '/api/partners',
      '/api/adverts',
      '/api/rentals',
      '/api/agriculture',
      '/api/education',
      '/api/entertainment',
      '/api/finance',
      '/api/prohire',
      '/api/ai',
      '/api/search',
      ...Object.keys(legacyRoutes).map((m) => `/api/${m}`)
    ]
  });
});

/* ---------- SPA fallback for non-API GET requests ---------- */
app.get(/^\/(?!api\/|uploads\/).*/, (req, res, next) => {
  const indexPath = path.join(PUBLIC_DIR, 'index.html');
  res.sendFile(indexPath, (err) => {
    if (err) next();
  });
});

/* ---------- Errors ---------- */
app.use(notFound);
app.use(errorHandler);

/* ---------- Boot ---------- */
const PORT = Number(process.env.PORT || 5000);

async function start() {
  const missing = ['MONGODB_URI', 'JWT_SECRET', 'JWT_REFRESH_SECRET'].filter((k) => !process.env[k]);
  if (missing.length) {
    logger.error(`Missing required environment variables: ${missing.join(', ')} (see .env.example)`);
    process.exit(1);
  }
  try {
    assertSecrets();
  } catch (err) {
    logger.error(err.message);
    process.exit(1);
  }
  if (IS_PROD && allowedOrigins.length === 0) {
    logger.error('CORS_ORIGIN must be set in production (comma-separated list of allowed origins)');
    process.exit(1);
  }
  try {
    await connectDB();
    const server = app.listen(PORT, () => logger.info(`Zeroth API listening on port ${PORT}`));

    const shutdown = (signal) => {
      logger.warn(`${signal} received, shutting down...`);
      server.close(async () => {
        await closeDB().catch(() => {});
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10000).unref();
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (err) {
    logger.error('Failed to start server', err);
    process.exit(1);
  }
}

if (require.main === module) start();

module.exports = app;