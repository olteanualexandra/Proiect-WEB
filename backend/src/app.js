const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { createAuth } = require('./repo/auth');
const { createAuthenticate, requireJsonBody } = require('./repo/middleware');
const { createScanner } = require('./services/scanner');
const { createWriteQueue } = require('./repo/writeQueue');
const createAuthRouter = require('./routers/auth');
const createOrganizationRouter = require('./routers/organization');
const createMembersRouter = require('./routers/members');
const createFoldersRouter = require('./routers/folders');
const createDocumentsRouter = require('./routers/documents');
const createExportsRouter = require('./routers/exports');
const createSyncRouter = require('./routers/sync');

function createApp({
  database,
  jwtSecret,
  bcryptRounds = 10,
  secureCookies = false,
  scanner = createScanner(),
  loginRateLimit = { windowMs: 15 * 60 * 1000, limit: 20 },
  clientDist = null,
  allowSync = false
}) {
  const { sequelize, models } = database;
  const auth = createAuth({ jwtSecret, bcryptRounds, secureCookies });
  const authenticate = createAuthenticate({ models, auth });
  const writeQueue = createWriteQueue();

  const app = express();
  app.disable('x-powered-by');
  // In dezvoltare (HTTP simplu) dezactivam HSTS si upgrade-insecure-requests, altfel
  // browserul ar incerca HTTPS pe localhost. In productie raman activate.
  app.use(helmet({
    strictTransportSecurity: secureCookies,
    contentSecurityPolicy: {
      useDefaults: true,
      directives: { 'upgrade-insecure-requests': secureCookies ? [] : null }
    }
  }));
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', requireJsonBody);

  app.get('/api/health', async (_req, res, next) => {
    try {
      await sequelize.authenticate();
      res.json({ status: 'ok' });
    } catch (error) {
      next(error);
    }
  });

  // Doar in dezvoltare, cu ALLOW_DB_SYNC=true (vezi routers/sync.js). In rest ruta nu exista (404).
  if (allowSync) app.use('/api/sync', writeQueue, createSyncRouter({ database, bcryptRounds }));

  // Rute publice: doar autentificarea. Tot restul trece prin `authenticate`.
  app.use('/api/auth', createAuthRouter({ models, auth, authenticate, writeQueue, loginRateLimit }));

  app.use('/api/organization', authenticate, writeQueue, createOrganizationRouter({ models }));
  app.use('/api/members', authenticate, writeQueue, createMembersRouter({ auth }));
  app.use('/api/folders', authenticate, writeQueue, createFoldersRouter());
  app.use('/api/documents', authenticate, writeQueue, createDocumentsRouter({ models, scanner }));
  app.use('/api/export', authenticate, writeQueue, createExportsRouter({ models }));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: `Ruta ${req.method} ${req.path} nu exista.` });
  });

  // Productie: serveste build-ul React. Fallback-ul SPA raspunde cu index.html doar pentru
  // cereri GET de pagini (fara extensie, care accepta HTML); fisierele lipsa raman 404.
  if (clientDist && fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist, { index: false }));
    app.get('*', (req, res, next) => {
      if (path.extname(req.path) || !req.accepts('html')) return next();
      return res.sendFile(path.join(path.resolve(clientDist), 'index.html'));
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: 'Resursa nu a fost gasita.' });
  });

  // Tratarea centralizata a erorilor: niciodata stack trace, SQL sau cai din sistem in raspuns.
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);

    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Corpul cererii nu este JSON valid.' });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Corpul cererii este prea mare.' });
    }
    if (error.name === 'SequelizeValidationError') {
      return res.status(400).json({
        error: 'Date invalide.',
        details: error.errors.map(({ message, path: field }) => ({ field, message }))
      });
    }
    // Declansatoarele din tenantGuards.js: inseamna ca o ruta a incercat sa lege date din
    // organizatii diferite. Operatia este oprita de baza de date; raspundem generic si logam.
    if (/tenant_(violation|immutable)/.test(error.parent?.message || error.message || '')) {
      console.error('Incalcare a izolarii intre organizatii oprita de baza de date:', error.parent?.message);
      return res.status(409).json({ error: 'Operatia incalca regulile de izolare intre organizatii.' });
    }
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ error: 'Valoare deja existenta.' });
    }
    if (error.name === 'SequelizeForeignKeyConstraintError') {
      return res.status(409).json({ error: 'Operatia incalca o relatie existenta.' });
    }

    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status === 500) {
      console.error(error);
    }
    return res.status(status).json({
      error: status === 500 ? 'A aparut o eroare interna.' : error.message
    });
  });

  return app;
}

module.exports = { createApp };
