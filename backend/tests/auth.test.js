const test = require('node:test');
const assert = require('node:assert/strict');
const { createContext, DEMO_PASSWORD } = require('./helpers');

test('autentificare, sesiune si deconectare', async (t) => {
  const ctx = await createContext();
  t.after(() => ctx.close());

  await t.test('login reusit intoarce utilizatorul si organizatia, fara hash de parola', async () => {
    const api = ctx.client();
    const response = await api.login('alpha', 'admin@alpha.test');
    assert.equal(response.status, 200);
    assert.equal(response.body.user.role, 'admin');
    assert.equal(response.body.organization.slug, 'alpha');
    assert.ok(!JSON.stringify(response.body).includes('passwordHash'));
    assert.ok(api.cookie().startsWith('token='));
  });

  await t.test('emailul si organizatia nu sunt sensibile la litere mari/mici', async () => {
    const response = await ctx.client().login(' ALPHA ', 'Admin@Alpha.TEST');
    assert.equal(response.status, 200);
  });

  await t.test('parola gresita, email inexistent si organizatie inexistenta primesc acelasi raspuns', async () => {
    const api = ctx.client();
    const wrongPassword = await api.login('alpha', 'admin@alpha.test', 'gresita-gresita');
    const unknownEmail = await api.login('alpha', 'nimeni@alpha.test');
    const unknownOrg = await api.login('nu-exista', 'admin@alpha.test');
    for (const response of [wrongPassword, unknownEmail, unknownOrg]) {
      assert.equal(response.status, 401);
    }
    assert.equal(wrongPassword.text, unknownEmail.text);
    assert.equal(wrongPassword.text, unknownOrg.text);
  });

  await t.test('acelasi email intr-o alta organizatie nu da acces (utilizatorii sunt per organizatie)', async () => {
    const response = await ctx.client().login('beta', 'admin@alpha.test');
    assert.equal(response.status, 401);
  });

  await t.test('campuri lipsa sau de tip gresit -> 400', async () => {
    const api = ctx.client();
    for (const body of [{}, { organization: 'alpha' }, { organization: 'alpha', email: 'a@b.c', password: 5 }, [], 'text']) {
      const response = await api.post('/api/auth/login', body);
      assert.equal(response.status, 400, JSON.stringify(body));
    }
  });

  await t.test('/me cere autentificare; dupa logout cookie-ul este sters', async () => {
    const anonymous = ctx.client();
    assert.equal((await anonymous.get('/api/auth/me')).status, 401);

    const api = await ctx.loginAs('beta', 'admin@beta.test');
    const me = await api.get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'admin@beta.test');

    const logout = await api.post('/api/auth/logout');
    assert.equal(logout.status, 204);
    assert.match(logout.setCookie.join(';'), /token=;/);
  });

  await t.test('schimbarea parolei cere parola curenta si respecta lungimea minima', async () => {
    const api = await ctx.loginAs('gamma', 'gina@gamma.test');
    assert.equal((await api.post('/api/auth/change-password', { currentPassword: 'gresita-gresita', newPassword: 'o-parola-noua-1234' })).status, 401);
    assert.equal((await api.post('/api/auth/change-password', { currentPassword: DEMO_PASSWORD, newPassword: 'scurta' })).status, 400);
    assert.equal((await api.post('/api/auth/change-password', { currentPassword: DEMO_PASSWORD, newPassword: 'o-parola-noua-1234' })).status, 204);

    assert.equal((await ctx.client().login('gamma', 'gina@gamma.test')).status, 401);
    assert.equal((await ctx.client().login('gamma', 'gina@gamma.test', 'o-parola-noua-1234')).status, 200);
  });

  await t.test('parolele sunt stocate ca hash bcrypt, niciodata in clar', async () => {
    const [rows] = await ctx.sequelize.query('SELECT "passwordHash" FROM "User"');
    assert.ok(rows.length > 0);
    for (const row of rows) {
      assert.match(row.passwordHash, /^\$2[aby]\$/);
      assert.ok(!row.passwordHash.includes(DEMO_PASSWORD));
    }
  });
});

test('rutele protejate refuza cererile fara sesiune', async (t) => {
  const ctx = await createContext({ docsPerOrg: 2 });
  t.after(() => ctx.close());
  const anonymous = ctx.client();

  const routes = [
    ['GET', '/api/documents'], ['POST', '/api/documents'], ['GET', '/api/documents/1'],
    ['GET', '/api/folders'], ['GET', '/api/members'], ['GET', '/api/organization'],
    ['GET', '/api/export/documents?format=csv'], ['GET', '/api/documents/1/versions/1/download']
  ];
  for (const [method, url] of routes) {
    const response = await anonymous.request(method, url, method === 'POST' ? {} : undefined);
    assert.equal(response.status, 401, `${method} ${url}`);
  }
});
