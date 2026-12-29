// PACHETUL SEC: teste automate de regresie pentru remedieri si verificari manuale de autorizare.
// (Scanarea ZAP este documentata in docs/packages/sec; aici sunt dovezile repetabile.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const { createContext, JWT_SECRET } = require('./helpers');

async function setup(t, options) {
  const ctx = await createContext({ docsPerOrg: 5, ...options });
  t.after(() => ctx.close());
  return ctx;
}

test('SEC: headere de securitate si absenta informatiilor despre tehnologie', async (t) => {
  const ctx = await setup(t);
  const response = await ctx.client().get('/api/health');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
  assert.match(response.headers.get('content-security-policy'), /object-src 'none'/);
  assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('access-control-allow-origin'), null, 'fara CORS: aplicatia este same-origin');
});

test('SEC: cookie-ul de sesiune este HttpOnly, SameSite=Strict si expira', async (t) => {
  const ctx = await setup(t);
  const response = await ctx.client().login('alpha', 'admin@alpha.test');
  const cookie = response.setCookie.find((entry) => entry.startsWith('token='));
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
  assert.match(cookie, /Max-Age=\d+/i);
  assert.match(cookie, /Path=\//i);
  assert.ok(!cookie.includes('Secure'), 'Secure este activ doar in productie (HTTPS)');
});

test('SEC: cookie Secure si HSTS in modul productie', async (t) => {
  const { createDatabase } = require('../src/entities');
  const { createApp } = require('../src/app');
  const http = require('node:http');
  const database = createDatabase({ storage: ':memory:' });
  await database.init();
  const org = await database.models.Organization.create({ name: 'P', slug: 'p' });
  const bcrypt = require('bcryptjs');
  await database.models.User.create({ organizationId: org.id, email: 'a@p.test', nume: 'A', prenume: 'B', role: 'admin', passwordHash: await bcrypt.hash('parola-lunga-123', 4) });
  const app = createApp({ database, jwtSecret: JWT_SECRET, bcryptRounds: 4, secureCookies: true });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); await database.close(); });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ organization: 'p', email: 'a@p.test', password: 'parola-lunga-123' })
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.getSetCookie()[0], /Secure/);
  assert.match(response.headers.get('strict-transport-security'), /max-age=/);
  assert.match(response.headers.get('content-security-policy'), /upgrade-insecure-requests/);
});

test('SEC: hash-urile de parola nu apar in niciun raspuns', async (t) => {
  const ctx = await setup(t);
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');
  const document = (await admin.get('/api/documents')).body.data[0];
  const responses = [
    await ctx.client().login('alpha', 'admin@alpha.test'),
    await admin.get('/api/auth/me'), await admin.get('/api/members'), await admin.get('/api/documents'),
    await admin.get(`/api/documents/${document.id}`), await admin.get('/api/export/documents'),
    await admin.get('/api/folders'), await admin.get('/api/organization')
  ];
  for (const response of responses) {
    assert.ok(!/passwordHash|\$2[aby]\$/.test(response.text));
  }
});

test('SEC: erorile nu dezvaluie stack trace, SQL sau cai din sistem', async (t) => {
  const ctx = await setup(t);
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');

  const malformed = await admin.post('/api/documents', '{"title":');
  assert.equal(malformed.status, 400);
  const huge = await admin.post('/api/documents', { title: 'x', file: { content: 'a'.repeat(3 * 1024 * 1024) } });
  assert.equal(huge.status, 413);
  const unknown = await admin.get('/api/nu-exista');
  assert.equal(unknown.status, 404);

  // Fortam o eroare interna: tabelul dispare, cererea trebuie sa raspunda generic.
  await ctx.sequelize.query('DROP TABLE "DocumentShare"');
  const broken = await admin.get('/api/documents?limit=5');
  const regular = await ctx.loginAs('alpha', 'ana@alpha.test').then((api) => api.get('/api/documents'));
  for (const response of [malformed, huge, unknown, broken, regular]) {
    assert.ok(!/SELECT|SQLITE|node_modules|\/home\/|at .*\.js:\d+|Sequelize/i.test(response.text), response.text);
  }
  assert.equal(regular.status, 500);
  assert.deepEqual(regular.body, { error: 'A aparut o eroare interna.' });
});

test('SEC: injectie SQL in parametri nu are efect', async (t) => {
  const ctx = await setup(t);
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');
  const before = await ctx.models.Document.count();
  const payloads = ["' OR '1'='1", "'; DROP TABLE \"Document\";--", '1 OR 1=1', '" OR ""="', "%' UNION SELECT passwordHash FROM User--", '\\'];

  for (const payload of payloads) {
    const encoded = encodeURIComponent(payload);
    const search = await admin.get(`/api/documents?q=${encoded}`);
    assert.equal(search.status, 200, payload);
    assert.equal(search.body.pagination.total, 0, `q=${payload} ar fi returnat ceva`);
    assert.ok([200, 400].includes((await admin.get(`/api/documents?tag=${encoded}`)).status));
    assert.equal((await admin.get(`/api/documents?sortBy=${encoded}`)).status, 400);
    assert.equal((await admin.get(`/api/documents?status=${encoded}`)).status, 400);
    assert.equal((await admin.get(`/api/documents/${encoded}`)).status, 400);

    const login = await ctx.client().login(payload, payload, payload);
    assert.ok([400, 401].includes(login.status));
  }
  assert.equal(await ctx.models.Document.count(), before);
  assert.ok(await ctx.models.User.count() > 0);
});

test('SEC: identificatori invalizi sunt respinsi cu 400', async (t) => {
  const ctx = await setup(t);
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');
  for (const id of ['0', '-1', '1.5', '1e3', '0x10', 'abc', '99999999999999999999']) {
    for (const base of ['/api/documents', '/api/folders', '/api/members']) {
      const response = await admin.request(base === '/api/documents' ? 'GET' : 'DELETE', `${base}/${id}`);
      assert.equal(response.status, 400, `${base}/${id}`);
    }
  }
});

test('SEC: tokenuri falsificate, expirate sau cu algoritm "none" sunt respinse', async (t) => {
  const ctx = await setup(t);
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');
  const userId = admin.user.id;

  const forged = [
    jwt.sign({ sub: String(userId) }, 'alt-secret-total-diferit-123456'),
    jwt.sign({ sub: String(userId) }, JWT_SECRET, { expiresIn: -10 }),
    `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: String(userId) })).toString('base64url')}.`,
    jwt.sign({ sub: 'abc' }, JWT_SECRET),
    jwt.sign({ sub: '99999' }, JWT_SECRET),
    jwt.sign({ sub: String(userId) }, JWT_SECRET, { algorithm: 'HS512' }),
    'nu.este.jwt', ''
  ];
  for (const token of forged) {
    const api = ctx.client();
    api.setCookie(`token=${token}`);
    assert.equal((await api.get('/api/documents')).status, 401, token.slice(0, 40));
  }

  const valid = ctx.client();
  valid.setCookie(`token=${jwt.sign({ sub: String(userId) }, JWT_SECRET)}`);
  assert.equal((await valid.get('/api/documents')).status, 200);
});

test('SEC: autorizare pe obiect (IDOR) intre utilizatori ai aceleiasi organizatii', async (t) => {
  const ctx = await setup(t);
  const ana = await ctx.loginAs('alpha', 'ana@alpha.test');
  const bogdan = await ctx.loginAs('alpha', 'bogdan@alpha.test');
  const privateDoc = (await ana.post('/api/documents', ctx.sample('privat'))).body;
  const base = `/api/documents/${privateDoc.id}`;

  const attempts = [
    ['GET', base], ['PUT', base, { title: 'x' }], ['DELETE', base],
    ['POST', `${base}/transition`, { to: 'in_review' }],
    ['POST', `${base}/versions`, { fileName: 'a.txt', mimeType: 'text/plain', content: 'a' }],
    ['GET', `${base}/versions/1/download`], ['POST', `${base}/versions/1/scan`],
    ['GET', `${base}/shares`], ['PUT', `${base}/shares`, { shares: [{ userId: bogdan.user.id, permission: 'edit' }] }]
  ];
  for (const [method, url, body] of attempts) {
    assert.equal((await bogdan.request(method, url, body)).status, 404, `${method} ${url}`);
  }
  assert.equal(await ctx.models.DocumentShare.count({ where: { documentId: privateDoc.id } }), 0);
  const exported = (await bogdan.get('/api/export/documents')).body.data;
  assert.ok(!exported.some((row) => row.id === privateDoc.id));
});

test('SEC: mass assignment — campurile protejate sunt ignorate la creare si actualizare', async (t) => {
  const ctx = await setup(t);
  const ana = await ctx.loginAs('alpha', 'ana@alpha.test');
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');

  const created = (await ana.post('/api/documents', { ...ctx.sample('mass'), status: 'approved', ownerId: admin.user.id })).body;
  assert.equal(created.status, 'draft');
  assert.equal(created.ownerId, ana.user.id);

  const updated = await ana.put(`/api/documents/${created.id}`, { title: 'ok', status: 'approved', ownerId: admin.user.id, currentVersionNo: 9, organizationId: 3 });
  assert.equal(updated.status, 200);
  const row = await ctx.models.Document.findByPk(created.id);
  assert.equal(row.status, 'draft');
  assert.equal(row.ownerId, ana.user.id);
  assert.equal(row.currentVersionNo, 1);
  assert.equal(row.organizationId, 1);

  // escaladare de privilegii prin profil: rolul nu se poate schimba pe sine
  assert.equal((await ana.patch(`/api/members/${ana.user.id}`, { role: 'admin' })).status, 403);
  assert.equal((await ctx.models.User.findByPk(ana.user.id)).role, 'member');
});

test('SEC: protectie la forta bruta pe login si CSRF de baza', async (t) => {
  const ctx = await setup(t, { loginRateLimit: { windowMs: 60_000, limit: 3 } });
  const api = ctx.client();
  const statuses = [];
  for (let i = 0; i < 5; i += 1) {
    statuses.push((await api.login('alpha', 'admin@alpha.test', 'gresita-gresita')).status);
  }
  assert.deepEqual(statuses, [401, 401, 401, 429, 429]);
  assert.equal((await api.login('alpha', 'admin@alpha.test')).status, 429, 'chiar si parola corecta este blocata in fereastra');

  // corp non-JSON pe rute care modifica date (cale clasica de CSRF cu formular HTML)
  const loggedIn = await createContext({ docsPerOrg: 1 });
  t.after(() => loggedIn.close());
  const admin = await loggedIn.loginAs('alpha', 'admin@alpha.test');
  const form = await admin.request('POST', '/api/folders', 'name=csrf', { 'content-type': 'application/x-www-form-urlencoded' });
  assert.equal(form.status, 415);
  const text = await admin.request('POST', '/api/folders', '{"name":"csrf"}', { 'content-type': 'text/plain' });
  assert.equal(text.status, 415);
  assert.equal(await loggedIn.models.Folder.count({ where: { name: 'csrf' } }), 0);
});

test('SEC: nu exista endpoint de sincronizare/administrare a bazei expus', async (t) => {
  const ctx = await setup(t);
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');
  for (const url of ['/api/sync', '/api/testing/reset', '/api/admin', '/api/users', '/api/debug']) {
    assert.equal((await admin.post(url, {})).status, 404, url);
  }
});

test('SEC: numele fisierelor nu pot injecta headere sau cai la descarcare', async (t) => {
  const ctx = await setup(t);
  const ana = await ctx.loginAs('alpha', 'ana@alpha.test');
  const bad = ['../secret.txt', 'a/b.txt', 'a\\b.txt', 'x\r\nSet-Cookie: a=b', 'nul\u0000.txt'];
  for (const fileName of bad) {
    const response = await ana.post('/api/documents', { ...ctx.sample('nume'), file: { fileName, mimeType: 'text/plain', content: 'x' } });
    assert.equal(response.status, 400, JSON.stringify(fileName));
  }
  const quote = await ana.post('/api/documents', { ...ctx.sample('citat'), file: { fileName: 'a";filename="b.html', mimeType: 'text/html', content: '<script>alert(1)</script>' } });
  assert.equal(quote.status, 201);
  const download = await ana.get(`/api/documents/${quote.body.id}/versions/1/download`);
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-disposition'), /^attachment; filename="a__filename=_b\.html"/);
  assert.equal(download.headers.get('content-security-policy'), 'sandbox');
  assert.equal(download.headers.get('x-content-type-options'), 'nosniff');
});

test('SEC: serverul de productie serveste SPA-ul fara a ascunde API-ul sau fisierele lipsa', async (t) => {
  const dist = await fs.mkdtemp(path.join(os.tmpdir(), 'dist-'));
  await fs.mkdir(path.join(dist, 'assets'));
  await fs.writeFile(path.join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
  await fs.writeFile(path.join(dist, 'assets', 'app.js'), 'console.log(1)');
  const ctx = await setup(t, { clientDist: dist });
  t.after(() => fs.rm(dist, { recursive: true, force: true }));
  const api = ctx.client();
  const html = { accept: 'text/html' };

  const deepLink = await api.get('/documents/42', html);
  assert.equal(deepLink.status, 200);
  assert.match(deepLink.text, /id="root"/);
  assert.equal((await api.get('/assets/app.js')).status, 200);
  assert.equal((await api.get('/assets/lipsa.js', html)).status, 404, 'fisierele lipsa nu primesc index.html');
  assert.equal((await api.get('/api/inexistent', html)).status, 404);
  assert.match((await api.get('/api/inexistent', html)).headers.get('content-type'), /json/);
  assert.equal((await api.get('/documents/42', { accept: 'application/json' })).status, 404);
  // cai de tip path traversal: nu se citeste niciodata un fisier din afara build-ului
  for (const traversal of ['/..%2f..%2fetc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/assets/..%2f..%2f..%2f..%2fetc/passwd']) {
    const response = await api.get(traversal, html);
    assert.ok(!response.text.includes('root:'), traversal);
  }
});
