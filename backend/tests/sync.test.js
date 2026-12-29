// POST /api/sync: ruta de dezvoltare pentru Postman (stil seminar), dezactivata implicit.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createContext, DEMO_PASSWORD } = require('./helpers');

test('SYNC: ruta nu exista cand allowSync este dezactivat (implicit / productie)', async (t) => {
  const ctx = await createContext({ docsPerOrg: 2 });
  t.after(ctx.close);
  const res = await ctx.client().post('/api/sync');
  assert.equal(res.status, 404);
});

test('SYNC: creeaza tabelele pe o baza goala si apoi permite login dupa seed', async (t) => {
  const ctx = await createContext({ seed: false, allowSync: true });
  t.after(ctx.close);
  const api = ctx.client();

  const first = await api.post('/api/sync');
  assert.equal(first.status, 200);
  assert.equal(first.body.seeded, false);

  const seeded = await api.post('/api/sync?seed=true&docsPerOrg=3');
  assert.equal(seeded.status, 200);
  assert.equal(seeded.body.seeded, true);
  assert.equal(seeded.body.demoPassword, DEMO_PASSWORD);
  assert.equal((await api.login('alpha', 'admin@alpha.test')).status, 200);

  // A doua rulare cu seed nu duplica datele si nu sterge nimic.
  const again = await api.post('/api/sync?seed=true');
  assert.equal(again.status, 200);
  assert.equal(again.body.seeded, false);
  assert.equal(await ctx.models.Organization.count(), 3);
});

test('SYNC: force=true recreeaza baza si sterge datele existente', async (t) => {
  const ctx = await createContext({ docsPerOrg: 2, allowSync: true });
  t.after(ctx.close);
  const api = ctx.client();
  await ctx.models.Organization.create({ name: 'Extra', slug: 'extra' });
  assert.equal(await ctx.models.Organization.count(), 4);

  const res = await api.post('/api/sync?force=true');
  assert.equal(res.status, 200);
  assert.equal(await ctx.models.Organization.count(), 0);

  // Garzile de tenant sunt reinstalate dupa recreare.
  const [triggers] = await ctx.sequelize.query("SELECT name FROM sqlite_master WHERE type='trigger'");
  assert.ok(triggers.length > 0);
});

test('SYNC: parametri invalizi sunt respinsi cu 400', async (t) => {
  const ctx = await createContext({ docsPerOrg: 2, allowSync: true });
  t.after(ctx.close);
  const api = ctx.client();
  assert.equal((await api.post('/api/sync?force=da')).status, 400);
  assert.equal((await api.post('/api/sync?seed=true&docsPerOrg=0')).status, 400);
  assert.equal((await api.post('/api/sync?seed=true&docsPerOrg=abc')).status, 400);
  // Datele existente nu au fost atinse de cererile respinse.
  assert.equal(await ctx.models.Organization.count(), 3);
});

test('SYNC: dupa force=true cheile externe raman active (RESTRICT functioneaza)', async (t) => {
  const ctx = await createContext({ seed: false, allowSync: true });
  t.after(ctx.close);
  const api = ctx.client();
  await api.post('/api/sync?force=true&seed=true&docsPerOrg=2');
  const rows = await ctx.sequelize.query('PRAGMA foreign_keys', { type: 'SELECT' });
  assert.equal(rows[0].foreign_keys, 1);
  const org = await ctx.models.Organization.findOne({ where: { slug: 'alpha' } });
  await assert.rejects(() => org.destroy(), /FOREIGN KEY|Constraint/i);
});
