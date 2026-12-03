const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();

/* Pings the database (bounded by a timeout) instead of trusting readyState. */
async function pingDb(timeoutMs = 2000) {
  if (mongoose.connection.readyState !== 1) return false;
  let timer;
  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); })
    ]);
    return true;
  } catch (_) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

router.get('/', async (req, res) => {
  const healthy = await pingDb();
  res.status(healthy ? 200 : 503).json({
    success: healthy,
    status: healthy ? 'ok' : 'degraded',
    uptime: process.uptime(),
    db: healthy ? 'up' : 'down',
    version: process.env.npm_package_version || '3.4.0',
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
