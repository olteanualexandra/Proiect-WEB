const test = require('node:test');
const assert = require('node:assert/strict');
const { Op } = require('sequelize');
const { createContext } = require('./helpers');

async function setup(t) {
  const ctx = await createContext({ docsPerOrg: 6 });
  t.after(() => ctx.close());
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');
  const ana = await ctx.loginAs('alpha', 'ana@alpha.test');
  const bogdan = await ctx.loginAs('alpha', 'bogdan@alpha.test');
  const create = async (api, extra = {}) => (await api.post('/api/documents', { ...ctx.sample(extra.title || 'wf'), ...extra })).body;
  return { ctx, admin, ana, bogdan, create };
}

test('rolul obisnuit nu poate exercita operatiile rolului privilegiat', async (t) => {
  const { ana, create } = await setup(t);
  const document = await create(ana);

  const forbidden = [
    ['POST', '/api/members', { email: 'x@alpha.test', nume: 'X', prenume: 'Y', password: 'parola-lunga-123' }],
    ['PATCH', '/api/members/1', { role: 'admin' }],
    ['DELETE', '/api/members/1'],
    ['PUT', '/api/organization', { name: 'Furat SRL' }],
    ['PUT', '/api/folders/1', { name: 'redenumit' }],
    ['DELETE', '/api/folders/1']
  ];
  for (const [method, url, body] of forbidden) {
    const response = await ana.request(method, url, body);
    assert.equal(response.status, 403, `${method} ${url}`);
  }

  // Ana isi poate trimite documentul la revizuire, dar nu il poate aproba singura.
  assert.equal((await ana.post(`/api/documents/${document.id}/transition`, { to: 'in_review' })).status, 200);
  const approve = await ana.post(`/api/documents/${document.id}/transition`, { to: 'approved' });
  assert.equal(approve.status, 403);
});

test('documentele private sunt vizibile doar proprietarului, celor cu care sunt partajate si adminilor', async (t) => {
  const { ctx, admin, ana, bogdan, create } = await setup(t);
  const document = await create(ana, { title: 'privat', visibility: 'private' });
  const url = `/api/documents/${document.id}`;

  assert.equal((await bogdan.get(url)).status, 404);
  assert.ok(!(await bogdan.get('/api/documents?limit=100')).body.data.some((item) => item.id === document.id));
  assert.equal((await admin.get(url)).status, 200);

  // partajare doar pentru citire
  const shared = await ana.put(`${url}/shares`, { shares: [{ userId: bogdan.user.id, permission: 'read' }] });
  assert.equal(shared.status, 200);
  assert.equal((await bogdan.get(url)).status, 200);
  assert.equal((await bogdan.put(url, { title: 'schimbat' })).status, 403);
  assert.equal((await bogdan.delete(url)).status, 403);
  assert.equal((await bogdan.get(`${url}/shares`)).status, 403);
  assert.equal((await bogdan.post(`${url}/versions`, { fileName: 'a.txt', mimeType: 'text/plain', content: 'a' })).status, 403);

  // upgrade la editare, aplicat imediat pe server
  await ana.put(`${url}/shares`, { shares: [{ userId: bogdan.user.id, permission: 'edit' }] });
  assert.equal((await bogdan.put(url, { title: 'schimbat de editor' })).status, 200);
  assert.equal((await bogdan.put(url, { visibility: 'organization' })).status, 403, 'editorul nu schimba vizibilitatea');
  assert.equal((await bogdan.delete(url)).status, 403);

  // revocare
  await ana.put(`${url}/shares`, { shares: [] });
  assert.equal((await bogdan.get(url)).status, 404);
  assert.equal(await ctx.models.DocumentShare.count({ where: { documentId: document.id } }), 0);
});

test('documentele vizibile in organizatie pot fi citite de toti, dar modificate doar de proprietar/admin', async (t) => {
  const { admin, ana, bogdan, create } = await setup(t);
  const document = await create(ana, { visibility: 'organization' });
  const url = `/api/documents/${document.id}`;

  assert.equal((await bogdan.get(url)).status, 200);
  assert.equal((await bogdan.put(url, { title: 'x' })).status, 403);
  assert.equal((await bogdan.delete(url)).status, 403);
  assert.equal((await admin.put(url, { title: 'editat de admin' })).status, 200);
  assert.equal((await ana.delete(url)).status, 204);
  assert.equal((await admin.get(url)).status, 404);
});

test('partajarile sunt validate: duplicate, proprietar, permisiune necunoscuta', async (t) => {
  const { ana, bogdan, create } = await setup(t);
  const document = await create(ana);
  const url = `/api/documents/${document.id}/shares`;

  assert.equal((await ana.put(url, { shares: [{ userId: bogdan.user.id, permission: 'read' }, { userId: bogdan.user.id, permission: 'edit' }] })).status, 400);
  assert.equal((await ana.put(url, { shares: [{ userId: ana.user.id, permission: 'read' }] })).status, 400);
  assert.equal((await ana.put(url, { shares: [{ userId: bogdan.user.id, permission: 'owner' }] })).status, 400);
  assert.equal((await ana.put(url, { shares: 'nu-array' })).status, 400);
  assert.equal((await ana.put(url, { shares: [{ userId: 999999, permission: 'read' }] })).status, 404);
});

test('organizatia pastreaza cel putin un administrator', async (t) => {
  const { admin, ana } = await setup(t);
  assert.equal((await admin.patch(`/api/members/${admin.user.id}`, { role: 'member' })).status, 409);
  assert.equal((await admin.delete(`/api/members/${admin.user.id}`)).status, 409);

  // dupa promovarea Anei, adminul initial poate fi retrogradat
  assert.equal((await admin.patch(`/api/members/${ana.user.id}`, { role: 'admin' })).status, 200);
  assert.equal((await admin.patch(`/api/members/${admin.user.id}`, { role: 'member' })).status, 200);
});

test('un membru care detine documente nu poate fi sters', async (t) => {
  const { admin, ana, create } = await setup(t);
  await create(ana);
  assert.equal((await admin.delete(`/api/members/${ana.user.id}`)).status, 409);
});

test('workflow: traseul complet draft -> in_review -> approved -> archived -> draft', async (t) => {
  const { ana, admin, create } = await setup(t);
  const document = await create(ana, { visibility: 'organization' });
  const url = `/api/documents/${document.id}/transition`;
  assert.deepEqual(document.permissions.allowedTransitions, ['in_review']);

  const submitted = await ana.post(url, { to: 'in_review' });
  assert.equal(submitted.status, 200);
  assert.equal(submitted.body.status, 'in_review');
  assert.deepEqual(submitted.body.permissions.allowedTransitions, ['draft']);

  const approved = await admin.post(url, { to: 'approved' });
  assert.equal(approved.body.status, 'approved');
  assert.deepEqual(approved.body.permissions.allowedTransitions, ['archived']);

  assert.equal((await ana.post(url, { to: 'archived' })).status, 403, 'proprietarul nu arhiveaza');

  const archived = await admin.post(url, { to: 'archived' });
  assert.equal(archived.body.status, 'archived');
  assert.deepEqual(archived.body.permissions.allowedTransitions, ['draft']);
  assert.equal((await admin.post(url, { to: 'draft' })).body.status, 'draft');
});

test('workflow: tranzitii invalide, neautorizate si cereri repetate', async (t) => {
  const { ana, bogdan, admin, create } = await setup(t);
  const document = await create(ana, { visibility: 'organization' });
  const url = `/api/documents/${document.id}/transition`;

  // invalide: sarituri peste stari, aceeasi stare, stare necunoscuta
  assert.equal((await ana.post(url, { to: 'approved' })).status, 409);
  assert.equal((await ana.post(url, { to: 'draft' })).status, 409);
  assert.equal((await ana.post(url, { to: 'arhivat' })).status, 400);
  assert.equal((await ana.post(url, {})).status, 400);

  // neautorizate: un membru fara drept de editare nu muta documentul
  assert.equal((await bogdan.post(url, { to: 'in_review' })).status, 403);
  assert.equal((await admin.get(`/api/documents/${document.id}`)).body.status, 'draft');

  // repetate: a doua trimitere la revizuire este refuzata, starea ramane coerenta
  assert.equal((await ana.post(url, { to: 'in_review' })).status, 200);
  assert.equal((await ana.post(url, { to: 'in_review' })).status, 409);

  // aprobare repetata
  assert.equal((await admin.post(url, { to: 'approved' })).status, 200);
  assert.equal((await admin.post(url, { to: 'approved' })).status, 409);

  // restaurare din arhiva doar de admin
  assert.equal((await admin.post(url, { to: 'archived' })).status, 200);
  assert.equal((await ana.post(url, { to: 'draft' })).status, 403);
  assert.equal((await admin.post(url, { to: 'draft' })).status, 200);
});

test('workflow: precondiții — nu se aproba o versiune nescanata/infectata si se blocheaza modificarile in afara starii draft', async (t) => {
  const { ctx, ana, admin } = await setup(t);
  const infected = (await ana.post('/api/documents', {
    ...ctx.sample('infectat'), file: { fileName: 'virus.txt', mimeType: 'text/plain', content: 'X5O!P%@AP EICAR test' }
  })).body;
  assert.equal(infected.versions[0].scanStatus, 'infected');

  const url = `/api/documents/${infected.id}/transition`;
  assert.equal((await ana.post(url, { to: 'in_review' })).status, 200);
  const approve = await admin.post(url, { to: 'approved' });
  assert.equal(approve.status, 409);
  assert.match(approve.body.error, /scanata si curata/);

  // in revizuire: metadatele si versiunile sunt inghetate
  assert.equal((await ana.put(`/api/documents/${infected.id}`, { title: 'nou' })).status, 409);
  const version = await ana.post(`/api/documents/${infected.id}/versions`, { fileName: 'v2.txt', mimeType: 'text/plain', content: 'curat' });
  assert.equal(version.status, 409);

  // dupa retragere la draft se poate incarca o versiune curata, apoi aproba
  assert.equal((await ana.post(url, { to: 'draft' })).status, 200);
  const v2 = await ana.post(`/api/documents/${infected.id}/versions`, { fileName: 'v2.txt', mimeType: 'text/plain', content: 'curat' });
  assert.equal(v2.status, 201);
  assert.equal(v2.body.currentVersionNo, 2);
  assert.equal((await ana.post(url, { to: 'in_review' })).status, 200);
  assert.equal((await admin.post(url, { to: 'approved' })).status, 200);
});

test('workflow: aprobari simultane — exact una reuseste, restul primesc 409', async (t) => {
  const { ana, admin, create } = await setup(t);
  const document = await create(ana);
  const url = `/api/documents/${document.id}/transition`;
  await ana.post(url, { to: 'in_review' });

  const results = await Promise.all(Array.from({ length: 12 }, () => admin.post(url, { to: 'approved' })));
  const statuses = results.map((response) => response.status).sort();
  assert.equal(statuses.filter((status) => status === 200).length, 1, statuses.join(','));
  assert.equal(statuses.filter((status) => status === 409).length, 11);
  assert.equal((await admin.get(`/api/documents/${document.id}`)).body.status, 'approved');
});

test('versiuni simultane: toate reusesc, cu numere unice si consecutive, fara pierderi', async (t) => {
  const { ana, create } = await setup(t);
  const document = await create(ana);
  const url = `/api/documents/${document.id}/versions`;

  const results = await Promise.all(Array.from({ length: 10 }, (_, index) => ana.post(url, {
    fileName: `v${index}.txt`, mimeType: 'text/plain', content: `continut ${index}`
  })));
  assert.deepEqual(results.map((response) => response.status), Array(10).fill(201));

  const detail = (await ana.get(`/api/documents/${document.id}`)).body;
  assert.deepEqual(detail.versions.map((version) => version.versionNo), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  assert.equal(detail.currentVersionNo, 11);
  assert.equal(new Set(detail.versions.map((version) => version.checksum)).size, 11, 'fiecare incarcare a pastrat continutul propriu');
});

test('scrieri simultane: 40 de documente create in paralel reusesc toate, rapid', async (t) => {
  const { ctx, ana } = await setup(t);
  const started = Date.now();
  const results = await Promise.all(Array.from({ length: 40 }, (_, index) => ana.post('/api/documents', ctx.sample(`paralel-${index}`))));
  assert.deepEqual([...new Set(results.map((response) => response.status))], [201]);
  assert.equal(new Set(results.map((response) => response.body.id)).size, 40);
  assert.ok(Date.now() - started < 8000, `prea lent: ${Date.now() - started} ms`);
  assert.equal(await ctx.models.Document.count({ where: { ownerId: ana.user.id, title: { [Op.like]: 'Document test paralel-%' } } }), 40);
});

test('scrieri simultane din organizatii diferite nu se pierd si nu se amesteca', async (t) => {
  const ctx = await createContext({ docsPerOrg: 3 });
  t.after(() => ctx.close());
  const apis = await Promise.all([ctx.loginAs('alpha', 'ana@alpha.test'), ctx.loginAs('beta', 'dan@beta.test'), ctx.loginAs('gamma', 'gina@gamma.test')]);
  const jobs = [];
  for (let index = 0; index < 10; index += 1) {
    for (const api of apis) jobs.push(api.post('/api/documents', ctx.sample(`mix-${index}`)));
  }
  const results = await Promise.all(jobs);
  assert.ok(results.every((response) => response.status === 201));
  for (const [position, slug] of ['alpha', 'beta', 'gamma'].entries()) {
    const own = await ctx.models.Document.count({ where: { ownerId: apis[position].user.id, title: { [Op.like]: 'Document test mix-%' } } });
    assert.equal(own, 10, slug);
  }
});
