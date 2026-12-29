require('dotenv').config();
const path = require('node:path');
const { createDatabase } = require('./entities');
const { createApp } = require('./app');

async function main() {
  const production = process.env.NODE_ENV === 'production';
  const jwtSecret = process.env.JWT_SECRET;
  if (production && (!jwtSecret || jwtSecret.length < 32)) {
    throw new Error('In productie JWT_SECRET este obligatoriu si trebuie sa aiba cel putin 32 de caractere.');
  }

  const database = createDatabase({ storage: process.env.DATABASE_STORAGE });
  await database.init();

  const clientDist = process.env.CLIENT_DIST
    ? path.resolve(process.env.CLIENT_DIST)
    : path.resolve(__dirname, '../../frontend/dist');

  const app = createApp({
    database,
    jwtSecret: jwtSecret || 'dev-only-secret-change-me',
    bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || 10,
    secureCookies: production && process.env.COOKIE_SECURE !== 'false',
    clientDist,
    allowSync: !production && process.env.ALLOW_DB_SYNC === 'true'
  });

  const port = Number(process.env.PORT) || 3000;
  const server = app.listen(port, () => {
    console.log(`API pornit pe http://localhost:${port}`);
    if (!production && process.env.ALLOW_DB_SYNC === 'true') console.log('ATENTIE: POST /api/sync este activ (doar dezvoltare, doar de pe localhost).');
  });

  async function shutdown() {
    server.close(async () => {
      await database.close();
      process.exit(0);
    });
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
