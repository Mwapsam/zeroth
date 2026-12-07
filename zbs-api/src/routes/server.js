const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const cfg = require('./config');
const api = require('./routes');
const { notFound, errorHandler } = require('./middleware');

const app = express();
app.set('trust proxy', 1);

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({ origin: cfg.corsOrigins, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

app.use('/api', rateLimit({ windowMs: 60_000, max: 300, standardHeaders: true, legacyHeaders: false }));
app.use('/api', api);

app.get('/', (_req, res) => res.json({ ok: true, service: 'Zeroth Business Solutions API', version: '1.0.0' }));

app.use(notFound);
app.use(errorHandler);

app.listen(cfg.port, () => {
  console.log(`\n✅ ZBS API ready → http://localhost:${cfg.port}/api/health\n`);
});