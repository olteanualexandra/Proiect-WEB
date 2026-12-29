const test = require('node:test');
const assert = require('node:assert/strict');
const { createContext } = require('./helpers');
const { csvCell } = require('../src/routers/exports');

test('creare document, versiuni, descarcare si validare', async (t) => {
  const ctx = await createContext({ docsPerOrg: 3 });
  t.after(() => ctx.close());
  const ana = await ctx.loginAs('alpha', 'ana@alpha.test');

  await t.test('creeaza document cu prima versiune scanata si curata', async () => {
    const response = await ana.post('/api/documents', ctx.sample('prima'));
    assert.equal(response.status, 201);
    assert.equal(response.body.status, 'draft');
    assert.equal(response.body.currentVersionNo, 1);
    assert.equal(response.body.versions[0].scanStatus, 'clean');
    assert.equal(response.body.versions[0].checksum.length, 64);
    assert.deepEqual(response.body.tags, ['test']);
    assert.ok(!('content' in response.body.versions[0]), 'continutul nu apare in detaliu');
  });

  await t.test('intrari invalide -> 400 si nimic nu este salvat', async () => {
    const before = await ctx.models.Document.count();
    const base = ctx.sample('invalid');
    const cases = [
      { ...base, title: '' },
      { ...base, title: 'x'.repeat(201) },
      { ...base, title: 5 },
      { ...base, tags: 'nu-array' },
      { ...base, tags: ['<script>'] },
      { ...base, tags: Array.from({ length: 11 }, (_, i) => `t${i}`) },
      { ...base, visibility: 'public' },
      { ...base, file: undefined },
      { ...base, file: { ...base.file, fileName: '../../etc/passwd' } },
      { ...base, file: { ...base.file, fileName: 'a\r\nb.txt' } },
      { ...base, file: { ...base.file, fileName: '..' } },
      { ...base, file: { ...base.file, mimeType: 'nu-e-mime' } },
      { ...base, file: { ...base.file, content: '' } },
      { ...base, folderId: 'abc' }
    ];
    for (const body of cases) {
      const response = await ana.post('/api/documents', body);
      assert.equal(response.status, 400, JSON.stringify(body).slice(0, 120));
    }
    const tooBig = await ana.post('/api/documents', { ...base, file: { ...base.file, content: 'a'.repeat(1_000_001) } });
    assert.equal(tooBig.status, 413);
    assert.equal(await ctx.models.Document.count(), before);
  });

  await t.test('versiuni noi si descarcare cu headere sigure', async () => {
    const created = (await ana.post('/api/documents', { ...ctx.sample('versiuni'), file: { fileName: 'raport ăâ.txt', mimeType: 'text/plain', content: 'versiunea unu' } })).body;
    const v2 = await ana.post(`/api/documents/${created.id}/versions`, { fileName: 'raport-v2.txt', mimeType: 'text/plain', content: 'versiunea doi', note: 'corecturi' });
    assert.equal(v2.status, 201);
    assert.deepEqual(v2.body.versions.map((version) => version.versionNo), [2, 1]);

    const download = await ana.get(`/api/documents/${created.id}/versions/1/download`);
    assert.equal(download.status, 200);
    assert.equal(download.text, 'versiunea unu');
    assert.match(download.headers.get('content-disposition'), /^attachment; filename="raport __\.txt"; filename\*=UTF-8''raport%20%C4%83%C3%A2\.txt$/);
    assert.equal(download.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(download.headers.get('content-security-policy'), 'sandbox');

    assert.equal((await ana.get(`/api/documents/${created.id}/versions/9/download`)).status, 404);
    assert.equal((await ana.get(`/api/documents/${created.id}/versions/abc/download`)).status, 400);
  });

  await t.test('metadate: editare, mutare in folder, stergere in cascada', async () => {
    const folder = (await ana.post('/api/folders', { name: 'Test-meta' })).body;
    const created = (await ana.post('/api/documents', ctx.sample('meta'))).body;
    const updated = await ana.put(`/api/documents/${created.id}`, { title: 'Titlu nou', tags: ['A', 'a', 'b-2'], folderId: folder.id, description: '' });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.title, 'Titlu nou');
    assert.deepEqual(updated.body.tags, ['a', 'b-2']);
    assert.equal(updated.body.folderId, folder.id);
    assert.equal(updated.body.description, null);

    assert.equal((await ana.put(`/api/documents/${created.id}`, {})).status, 400);
    assert.equal((await ana.delete(`/api/documents/${created.id}`)).status, 204);
    assert.equal(await ctx.models.DocumentVersion.count({ where: { documentId: created.id } }), 0);
    assert.equal((await ana.delete(`/api/documents/${created.id}`)).status, 404);
  });
});

test('listare: paginare, sortare, filtre si cautare', async (t) => {
  const ctx = await createContext({ docsPerOrg: 40 });
  t.after(() => ctx.close());
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');
  const member = await ctx.loginAs('alpha', 'carmen@alpha.test');

  await t.test('paginarea este corecta si stabila', async () => {
    const all = [];
    for (let page = 1; page <= 4; page += 1) {
      const response = await admin.get(`/api/documents?limit=10&page=${page}&sortBy=title&sortOrder=ASC`);
      assert.equal(response.status, 200);
      assert.equal(response.body.pagination.total, 40);
      assert.equal(response.body.pagination.totalPages, 4);
      all.push(...response.body.data);
    }
    assert.equal(new Set(all.map((item) => item.id)).size, 40, 'fara duplicate intre pagini');
    const titles = all.map((item) => item.title);
    assert.deepEqual(titles, [...titles].sort(), 'ordonat dupa titlu');
    assert.equal((await admin.get('/api/documents?limit=10&page=5')).body.data.length, 0);
  });

  await t.test('un membru vede mai putine documente decat adminul (acces pe document)', async () => {
    const adminTotal = (await admin.get('/api/documents')).body.pagination.total;
    const memberResponse = await member.get('/api/documents?limit=100');
    assert.equal(adminTotal, 40);
    assert.ok(memberResponse.body.pagination.total < adminTotal);
    const rows = await ctx.models.Document.findAll({ where: { organizationId: 1 }, raw: true });
    const shares = await ctx.models.DocumentShare.findAll({ where: { userId: member.user.id }, raw: true });
    const expected = rows.filter((row) => row.visibility === 'organization' || row.ownerId === member.user.id
      || shares.some((share) => share.documentId === row.id)).length;
    assert.equal(memberResponse.body.pagination.total, expected);
  });

  await t.test('filtre: status, eticheta, proprietar, folder', async () => {
    const approved = await admin.get('/api/documents?status=approved&limit=100');
    assert.ok(approved.body.data.length > 0);
    assert.ok(approved.body.data.every((item) => item.status === 'approved'));

    const tagged = await admin.get('/api/documents?tag=urgent&limit=100');
    assert.ok(tagged.body.data.every((item) => item.tags.includes('urgent')));
    // "urgen" este doar un fragment: etichetele se potrivesc exact
    assert.equal((await admin.get('/api/documents?tag=urgen')).body.pagination.total, 0);

    const mine = await admin.get(`/api/documents?ownerId=${member.user.id}&limit=100`);
    assert.ok(mine.body.data.every((item) => item.ownerId === member.user.id));

    const loose = await admin.get('/api/documents?folderId=none&limit=100');
    assert.ok(loose.body.data.every((item) => item.folderId === null));
  });

  await t.test('cautarea gaseste dupa titlu si dupa continutul versiunii curente, nu dupa cel vechi', async () => {
    const created = (await member.post('/api/documents', {
      ...ctx.sample('cautare'), title: 'Plan Strategic Unic', file: { fileName: 'plan.txt', mimeType: 'text/plain', content: 'cuvantvechi zorila' }
    })).body;
    await member.post(`/api/documents/${created.id}/versions`, { fileName: 'plan2.txt', mimeType: 'text/plain', content: 'cuvantnou ARMONIE' });

    const byTitle = await member.get('/api/documents?q=strategic%20unic');
    assert.deepEqual(byTitle.body.data.map((item) => item.id), [created.id]);
    assert.equal((await member.get('/api/documents?q=armonie')).body.data[0].id, created.id);
    assert.equal((await member.get('/api/documents?q=zorila')).body.pagination.total, 0);
  });

  await t.test('% si _ sunt cautate ca text, nu ca joker', async () => {
    assert.equal((await admin.get('/api/documents?q=%25')).body.pagination.total, 0);
    assert.equal((await admin.get('/api/documents?q=_')).body.pagination.total, 0);
  });

  await t.test('parametri invalizi -> 400', async () => {
    for (const query of ['page=0', 'page=abc', 'limit=101', 'limit=-1', 'sortBy=password', 'sortOrder=sideways',
      'status=ceva', 'ownerId=1;DROP', 'folderId=x', 'q=', 'page=1&page=2']) {
      const response = await admin.get(`/api/documents?${query}`);
      assert.equal(response.status, 400, query);
    }
  });
});

test('export CSV: neutralizeaza formulele si respecta accesul', async (t) => {
  const ctx = await createContext({ docsPerOrg: 5 });
  t.after(() => ctx.close());
  const ana = await ctx.loginAs('alpha', 'ana@alpha.test');

  const created = await ana.post('/api/documents', { ...ctx.sample('csv'), title: '=HYPERLINK("http://rau.test","clic")' });
  assert.equal(created.status, 201);

  const csv = await ana.get('/api/export/documents?format=csv');
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.headers.get('content-disposition'), /attachment/);
  assert.ok(csv.text.includes(`"'=HYPERLINK(""http://rau.test"",""clic"")"`));
  assert.ok(!csv.text.split('\r\n').some((line) => line.split(',').some((cell) => /^"[=+\-@]/.test(cell))));

  assert.equal((await ana.get('/api/export/documents?format=xml')).status, 400);
  const json = await ana.get('/api/export/documents');
  assert.equal(json.body.data.length, json.body.data.filter((row) => row.owner.endsWith('@alpha.test')).length);

  assert.equal(csvCell(null), '""');
  assert.equal(csvCell('+1'), `"'+1"`);
  assert.equal(csvCell('a"b'), '"a""b"');
});

test('foldere: ierarhie, nume unice, cicluri si stergere', async (t) => {
  const ctx = await createContext({ docsPerOrg: 2 });
  t.after(() => ctx.close());
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');
  const ana = await ctx.loginAs('alpha', 'ana@alpha.test');

  const parent = (await ana.post('/api/folders', { name: 'Radacina' })).body;
  const child = (await ana.post('/api/folders', { name: 'Copil', parentId: parent.id })).body;
  assert.equal((await ana.post('/api/folders', { name: 'Radacina' })).status, 409);
  assert.equal((await ana.post('/api/folders', { name: '' })).status, 400);
  assert.equal((await ana.post('/api/folders', { name: 'x', parentId: 999999 })).status, 404);

  assert.equal((await admin.put(`/api/folders/${parent.id}`, { parentId: child.id })).status, 400);
  assert.equal((await admin.put(`/api/folders/${parent.id}`, { parentId: parent.id })).status, 400);
  assert.equal((await admin.put(`/api/folders/${child.id}`, { name: 'Redenumit', parentId: null })).status, 200);

  assert.equal((await admin.delete(`/api/folders/${parent.id}`)).status, 204);
  const document = (await ana.post('/api/documents', { ...ctx.sample('in-folder'), folderId: child.id })).body;
  assert.equal((await admin.delete(`/api/folders/${child.id}`)).status, 409);
  await ana.delete(`/api/documents/${document.id}`);
  assert.equal((await admin.delete(`/api/folders/${child.id}`)).status, 204);
  assert.equal((await admin.delete(`/api/folders/${child.id}`)).status, 404);
});

test('organizatia poate fi redenumita doar de admin', async (t) => {
  const ctx = await createContext({ docsPerOrg: 1 });
  t.after(() => ctx.close());
  const admin = await ctx.loginAs('alpha', 'admin@alpha.test');
  const renamed = await admin.put('/api/organization', { name: 'Alpha Nou SRL' });
  assert.equal(renamed.status, 200);
  assert.equal((await admin.get('/api/organization')).body.name, 'Alpha Nou SRL');
  assert.equal((await admin.put('/api/organization', { name: '' })).status, 400);
  const beta = await ctx.loginAs('beta', 'admin@beta.test');
  assert.equal((await beta.get('/api/organization')).body.name, 'Beta Studio SA');
});
