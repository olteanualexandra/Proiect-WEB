// PACHETUL TEN: teste negative de acces intre organizatii (citire, scriere, cautare, export),
// cu 3 organizatii seed. Fiecare test incearca sa obtina date ale altei organizatii.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createContext } = require('./helpers');

const ORGS = [
  { slug: 'alpha', admin: 'admin@alpha.test', member: 'ana@alpha.test' },
  { slug: 'beta', admin: 'admin@beta.test', member: 'dan@beta.test' },
  { slug: 'gamma', admin: 'admin@gamma.test', member: 'gina@gamma.test' }
];

async function setup(t) {
  const ctx = await createContext({ docsPerOrg: 15 });
  t.after(() => ctx.close());
  const orgIdBySlug = Object.fromEntries(ctx.summary.map((row) => [row.slug, row.organizationId]));
  const documents = await ctx.models.Document.findAll({ raw: true });
  const folders = await ctx.models.Folder.findAll({ raw: true });
  const users = await ctx.models.User.findAll({ raw: true });
  return { ctx, orgIdBySlug, documents, folders, users };
}

test('TEN: parcurgerea tuturor id-urilor de document dezvaluie doar documentele propriei organizatii', async (t) => {
  const { ctx, orgIdBySlug, documents } = await setup(t);

  for (const org of ORGS) {
    const api = await ctx.loginAs(org.slug, org.admin);
    for (const document of documents) {
      const response = await api.get(`/api/documents/${document.id}`);
      const own = document.organizationId === orgIdBySlug[org.slug];
      // Adminul vede orice document din propria organizatie si NIMIC din alta.
      assert.equal(response.status, own ? 200 : 404, `${org.slug} -> document ${document.id}`);
      if (!own) assert.equal(response.body.error, 'Documentul nu a fost gasit.');
    }
  }
});

test('TEN: un membru nu poate citi, modifica sau sterge documente din alte organizatii (toate endpointurile)', async (t) => {
  const { ctx, orgIdBySlug, documents } = await setup(t);

  for (const attacker of ORGS) {
    const api = await ctx.loginAs(attacker.slug, attacker.member);
    const foreign = documents.filter((document) => document.organizationId !== orgIdBySlug[attacker.slug]);
    assert.ok(foreign.length > 0);

    for (const document of foreign.slice(0, 10)) {
      const base = `/api/documents/${document.id}`;
      const attempts = [
        ['GET', base], ['PUT', base, { title: 'furat' }], ['DELETE', base],
        ['POST', `${base}/transition`, { to: 'in_review' }],
        ['POST', `${base}/versions`, { fileName: 'x.txt', mimeType: 'text/plain', content: 'x' }],
        ['GET', `${base}/versions/1/download`], ['POST', `${base}/versions/1/scan`],
        ['GET', `${base}/shares`], ['PUT', `${base}/shares`, { shares: [] }]
      ];
      for (const [method, url, body] of attempts) {
        const response = await api.request(method, url, body);
        assert.equal(response.status, 404, `${attacker.slug}: ${method} ${url} -> ${response.status}`);
      }
    }
  }

  // Dupa toate atacurile, nimic nu s-a schimbat in baza de date.
  const after = await ctx.models.Document.findAll({ raw: true });
  assert.equal(after.length, documents.length);
  for (const before of documents) {
    const current = after.find((row) => row.id === before.id);
    assert.equal(current.title, before.title);
    assert.equal(current.status, before.status);
    assert.equal(current.organizationId, before.organizationId);
  }
});

test('TEN: listele si cautarea nu contin niciodata documente din alte organizatii', async (t) => {
  const { ctx, orgIdBySlug, documents } = await setup(t);
  const ownerOf = new Map(documents.map((document) => [document.id, document.organizationId]));

  for (const org of ORGS) {
    for (const email of [org.admin, org.member]) {
      const api = await ctx.loginAs(org.slug, email);
      const list = await api.get('/api/documents?limit=100');
      assert.equal(list.status, 200);
      assert.ok(list.body.data.length > 0);
      for (const item of list.body.data) {
        assert.equal(ownerOf.get(item.id), orgIdBySlug[org.slug], `${email} a primit documentul ${item.id}`);
      }

      for (const other of ORGS.filter((candidate) => candidate.slug !== org.slug)) {
        const marker = `secret-${other.slug}`;
        const search = await api.get(`/api/documents?q=${encodeURIComponent(marker)}&limit=100`);
        assert.equal(search.status, 200);
        assert.equal(search.body.pagination.total, 0, `${email} a gasit continut ${marker}`);
        assert.deepEqual(search.body.data, []);
      }

      const own = await api.get(`/api/documents?q=${encodeURIComponent(`secret-${org.slug}`)}&limit=100`);
      assert.ok(own.body.pagination.total > 0, 'cautarea in propria organizatie trebuie sa functioneze');
    }
  }
});

test('TEN: exporturile contin doar randuri din organizatia utilizatorului', async (t) => {
  const { ctx, orgIdBySlug, documents } = await setup(t);
  const ownerOf = new Map(documents.map((document) => [document.id, document.organizationId]));

  for (const org of ORGS) {
    for (const email of [org.admin, org.member]) {
      const api = await ctx.loginAs(org.slug, email);

      const json = await api.get('/api/export/documents?format=json');
      assert.equal(json.status, 200);
      for (const row of json.body.data) {
        assert.equal(ownerOf.get(row.id), orgIdBySlug[org.slug]);
        assert.ok(row.owner.endsWith(`@${org.slug}.test`), `owner din alta organizatie: ${row.owner}`);
      }

      const csv = await api.get('/api/export/documents?format=csv');
      assert.equal(csv.status, 200);
      for (const other of ORGS.filter((candidate) => candidate.slug !== org.slug)) {
        assert.ok(!csv.text.includes(`@${other.slug}.test`), `CSV-ul contine date ${other.slug}`);
        assert.ok(!csv.text.includes(`-${other.slug}-`), `CSV-ul contine titluri ${other.slug}`);
      }
    }
  }
});

test('TEN: foldere, membri si partajari din alte organizatii raspund 404', async (t) => {
  const { ctx, orgIdBySlug, documents, folders, users } = await setup(t);
  const alphaAdmin = await ctx.loginAs('alpha', 'admin@alpha.test');
  const foreignFolder = folders.find((folder) => folder.organizationId === orgIdBySlug.beta);
  const foreignUser = users.find((user) => user.organizationId === orgIdBySlug.beta && user.role === 'member');
  const ownDocument = documents.find((document) => document.organizationId === orgIdBySlug.alpha && document.status === 'draft');

  const list = await alphaAdmin.get('/api/folders');
  assert.ok(list.body.data.every((folder) => !folders.some((other) => other.id === folder.id && other.organizationId !== orgIdBySlug.alpha)));

  assert.equal((await alphaAdmin.put(`/api/folders/${foreignFolder.id}`, { name: 'furat' })).status, 404);
  assert.equal((await alphaAdmin.delete(`/api/folders/${foreignFolder.id}`)).status, 404);
  assert.equal((await alphaAdmin.post('/api/folders', { name: 'nou', parentId: foreignFolder.id })).status, 404);
  assert.equal((await alphaAdmin.post('/api/documents', { ...ctx.sample('x'), folderId: foreignFolder.id })).status, 404);
  assert.equal((await alphaAdmin.put(`/api/documents/${ownDocument.id}`, { folderId: foreignFolder.id })).status, 404);

  const members = await alphaAdmin.get('/api/members');
  assert.ok(members.body.data.every((member) => member.email.endsWith('@alpha.test')));
  assert.equal((await alphaAdmin.patch(`/api/members/${foreignUser.id}`, { role: 'admin' })).status, 404);
  assert.equal((await alphaAdmin.delete(`/api/members/${foreignUser.id}`)).status, 404);

  const share = await alphaAdmin.put(`/api/documents/${ownDocument.id}/shares`, {
    shares: [{ userId: foreignUser.id, permission: 'read' }]
  });
  assert.equal(share.status, 404);
  assert.equal(await ctx.models.DocumentShare.count({ where: { userId: foreignUser.id } }), 0);

  const betaUser = await ctx.models.User.findByPk(foreignUser.id);
  assert.equal(betaUser.role, 'member');
});

test('TEN: organizationId, id si ownerId trimise de client in corp sunt ignorate (mass assignment)', async (t) => {
  const { ctx, orgIdBySlug } = await setup(t);
  const api = await ctx.loginAs('alpha', 'ana@alpha.test');

  const created = await api.post('/api/documents', {
    ...ctx.sample('mass'), organizationId: orgIdBySlug.beta, id: 99999, ownerId: 1, status: 'approved', currentVersionNo: 50
  });
  assert.equal(created.status, 201);
  const row = await ctx.models.Document.findByPk(created.body.id);
  assert.equal(row.organizationId, orgIdBySlug.alpha);
  assert.notEqual(row.id, 99999);
  assert.equal(row.ownerId, api.user.id);
  assert.equal(row.status, 'draft');
  assert.equal(row.currentVersionNo, 1);

  const folder = await api.post('/api/folders', { name: 'mass-folder', organizationId: orgIdBySlug.gamma });
  assert.equal(folder.status, 201);
  assert.equal((await ctx.models.Folder.findByPk(folder.body.id)).organizationId, orgIdBySlug.alpha);

  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');
  const member = await admin.post('/api/members', {
    email: 'nou@alpha.test', nume: 'Nou', prenume: 'Membru', password: 'parola-lunga-123', organizationId: orgIdBySlug.beta
  });
  assert.equal(member.status, 201);
  assert.equal((await ctx.models.User.findByPk(member.body.id)).organizationId, orgIdBySlug.alpha);
});

test('TEN: emailul poate exista in doua organizatii fara a se dezvalui intre ele', async (t) => {
  const { ctx } = await setup(t);
  const alphaAdmin = await ctx.loginAs('alpha', 'admin@alpha.test');
  const betaAdmin = await ctx.loginAs('beta', 'admin@beta.test');

  const body = { email: 'comun@exemplu.test', nume: 'Comun', prenume: 'Om', password: 'parola-lunga-123' };
  assert.equal((await alphaAdmin.post('/api/members', body)).status, 201);
  // In beta nu exista inca: nu primim 409 care ar dezvalui ca emailul exista in alpha.
  assert.equal((await betaAdmin.post('/api/members', body)).status, 201);
  assert.equal((await alphaAdmin.post('/api/members', body)).status, 409);
});

test('TEN: baza de date refuza legaturi intre organizatii chiar daca aplicatia ar uita filtrul', async (t) => {
  const { ctx, orgIdBySlug, documents, folders, users } = await setup(t);
  const alphaDocument = documents.find((document) => document.organizationId === orgIdBySlug.alpha);
  const betaFolder = folders.find((folder) => folder.organizationId === orgIdBySlug.beta);
  const betaUser = users.find((user) => user.organizationId === orgIdBySlug.beta);
  const { Document, DocumentVersion, DocumentShare, Folder } = ctx.models;

  // Sequelize transforma orice SQLITE_CONSTRAINT in UniqueConstraintError; mesajul real e in `parent`.
  const expectViolation = (promise, pattern = /tenant_/) => assert.rejects(promise, (error) => {
    assert.match(error.parent?.message ?? error.message, pattern);
    return true;
  });

  // Document alpha mutat intr-un folder beta
  await expectViolation(Document.update({ folderId: betaFolder.id }, { where: { id: alphaDocument.id } }));
  // Document nou in alpha, cu proprietar din beta
  await expectViolation(Document.create({
    organizationId: orgIdBySlug.alpha, ownerId: betaUser.id, title: 'x', currentVersionNo: 1
  }));
  // Versiune beta atasata unui document alpha
  await expectViolation(DocumentVersion.create({
    organizationId: orgIdBySlug.beta, documentId: alphaDocument.id, versionNo: 99, fileName: 'x.txt',
    mimeType: 'text/plain', size: 1, checksum: '0'.repeat(64), createdById: betaUser.id, content: 'x'
  }));
  // Partajare a unui document alpha cu un utilizator beta
  await expectViolation(DocumentShare.create({
    organizationId: orgIdBySlug.alpha, documentId: alphaDocument.id, userId: betaUser.id, permission: 'read'
  }));
  // Subfolder alpha sub un folder beta
  await expectViolation(Folder.create({ organizationId: orgIdBySlug.alpha, name: 'x', parentId: betaFolder.id }));
  // Schimbarea organizatiei unui rand existent este interzisa
  await expectViolation(
    ctx.sequelize.query(`UPDATE "Document" SET "organizationId" = ${orgIdBySlug.beta} WHERE "id" = ${alphaDocument.id}`),
    /tenant_/
  );
  await expectViolation(
    ctx.sequelize.query(`UPDATE "User" SET "organizationId" = ${orgIdBySlug.beta} WHERE "id" = ${users[0].id}`),
    /tenant_immutable/
  );
});

test('TEN: o sesiune nu poate fi refolosita dupa stergerea contului, iar schimbarea de rol are efect imediat', async (t) => {
  const { ctx } = await setup(t);
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');
  const member = await admin.post('/api/members', {
    email: 'temporar@alpha.test', nume: 'Temp', prenume: 'Om', password: 'parola-lunga-123'
  });
  const session = ctx.client();
  await session.login('alpha', 'temporar@alpha.test', 'parola-lunga-123');
  assert.equal((await session.get('/api/documents')).status, 200);

  // Promovat la admin: primeste imediat drepturile (fara re-login)
  assert.equal((await session.post('/api/members', { email: 'x@alpha.test', nume: 'X', prenume: 'Y', password: 'parola-lunga-123' })).status, 403);
  await admin.patch(`/api/members/${member.body.id}`, { role: 'admin' });
  assert.equal((await session.post('/api/members', { email: 'x@alpha.test', nume: 'X', prenume: 'Y', password: 'parola-lunga-123' })).status, 201);

  // Sters: cookie-ul existent nu mai functioneaza
  assert.equal((await admin.delete(`/api/members/${member.body.id}`)).status, 204);
  assert.equal((await session.get('/api/documents')).status, 401);
});
