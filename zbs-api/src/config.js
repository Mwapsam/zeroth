require('dotenv').config();

module.exports = {
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  dbFile: process.env.DB_FILE || 'data/zbs.db',
  paymentProvider: process.env.PAYMENT_PROVIDER || 'mock',
  corsOrigins: (process.env.CORS_ORIGINS ||
    'http://localhost:5500,http://127.0.0.1:5500,http://localhost:3000,http://127.0.0.1:3000'
  ).split(',').map(s => s.trim()).filter(Boolean),
  bcryptRounds: 10,
};