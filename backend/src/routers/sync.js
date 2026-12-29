const express = require('express');
const bcrypt = require('bcryptjs');
const asyncHandler = require('../repo/asyncHandler');
const HttpError = require('../repo/httpErrors');
const { seedDatabase, DEMO_PASSWORD } = require('../seed');

// POST /api/sync — ruta de dezvoltare in stilul seminarelor (creeaza tabelele din Postman).
// Nu exista in productie: app.js o monteaza doar cand allowSync este adevarat (ALLOW_DB_SYNC=true
// si NODE_ENV != production), iar cererea trebuie sa vina de pe aceeasi masina (loopback).
//   POST /api/sync                       -> creeaza tabelele lipsa (nu sterge date)
//   POST /api/sync?seed=true&docsPerOrg=40 -> in plus, adauga datele demo daca baza este goala
//   POST /api/sync?force=true            -> sterge si recreeaza TOATE tabelele (apoi, optional, seed)
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function flag(value, name) {
  if (value === undefined) return false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new HttpError(400, `Parametrul ${name} trebuie sa fie true sau false.`);
}

module.exports = function createSyncRouter({ database, bcryptRounds }) {
  const router = express.Router();

  router.post('/', asyncHandler(async (req, res) => {
    if (!LOOPBACK.has(req.socket.remoteAddress)) {
      throw new HttpError(403, 'Sincronizarea bazei de date este permisa doar de pe aceeasi masina.');
    }
    const force = flag(req.query.force, 'force');
    const seed = flag(req.query.seed, 'seed');
    const docsPerOrg = req.query.docsPerOrg === undefined ? 40 : Number(req.query.docsPerOrg);
    if (!Number.isInteger(docsPerOrg) || docsPerOrg < 1 || docsPerOrg > 1000) {
      throw new HttpError(400, 'docsPerOrg trebuie sa fie un intreg intre 1 si 1000.');
    }

    if (force) await database.reset();
    await database.init();

    const result = { message: 'Baza de date este sincronizata.', force, seeded: false };
    if (seed) {
      if (await database.models.Organization.count() > 0) {
        result.message = 'Tabelele exista; datele demo nu au fost adaugate pentru ca baza contine deja date (foloseste force=true).';
      } else {
        const passwordHash = await bcrypt.hash(DEMO_PASSWORD, bcryptRounds);
        result.organizations = await seedDatabase(database, { docsPerOrg, passwordHash });
        result.seeded = true;
        result.demoPassword = DEMO_PASSWORD;
        result.message = 'Baza de date este sincronizata si populata cu date demo.';
      }
    }
    res.json(result);
  }));

  return router;
};
