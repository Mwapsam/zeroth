// src/server.js
const app = require('./app');
const config = require('./config');
const { getDB } = require('./db');

getDB(); // initialise
const server = app.listen(config.PORT, () => {
  console.log(`\n🟢 ZBS API  →  http://localhost:${config.PORT}/api`);
  console.log(`   health   →  http://localhost:${config.PORT}/api/health\n`);
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}