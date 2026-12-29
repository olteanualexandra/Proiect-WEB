const test = require('node:test');
const assert = require('node:assert/strict');
const { Op } = require('sequelize');
const { TRANSITIONS, STATUSES, requiredActor, allowedTransitions } = require('../src/repo/workflow');
const { tenantModel, forTenant, scopeOptions } = require('../src/repo/tenantScope');
const {
  parseId, parseText, parseEnum, parsePagination, parseSort, queryText, requireFields, ensureObject
} = require('../src/repo/validation');
const { createAuth } = require('../src/repo/auth');
const { EventEmitter } = require('node:events');
const { createWriteQueue } = require('../src/repo/writeQueue');
const { createContext } = require('./helpers');

test('workflow: fiecare stare are tranzitii definite si doar catre stari cunoscute', () => {
  for (const [from, targets] of Object.entries(TRANSITIONS)) {
    assert.ok(STATUSES.includes(from));
    for (const [to, actor] of Object.entries(targets)) {
      assert.ok(STATUSES.includes(to));
      assert.ok(['edit', 'admin'].includes(actor));
      assert.notEqual(from, to);
    }
  }
  assert.equal(requiredActor('draft', 'approved'), null);
  assert.equal(requiredActor('nope', 'draft'), null);
  assert.deepEqual(allowedTransitions('draft', { canEdit: false, isAdmin: false }), []);
  assert.deepEqual(allowedTransitions('draft', { canEdit: true, isAdmin: false }), ['in_review']);
  assert.deepEqual(allowedTransitions('draft', { canEdit: true, isAdmin: true }), ['in_review', 'archived']);
});

test('validare: id-uri, text, enum, paginare, sortare', () => {
  assert.equal(parseId('12'), 12);
  assert.equal(parseId(7), 7);
  for (const bad of ['0', '-1', '1.5', '1e3', ' 12', '0x1', 'abc', '', null, undefined, 1.5, 2 ** 60, '9'.repeat(20)]) {
    assert.throws(() => parseId(bad), (error) => error.status === 400, String(bad));
  }
  assert.equal(parseText('  ab ', 'x', { max: 5 }), 'ab');
  assert.equal(parseText('   ', 'x', { optional: true }), null);
  assert.equal(parseText(undefined, 'x', { optional: true }), null);
  assert.throws(() => parseText(undefined, 'x'));
  assert.throws(() => parseText('abcdef', 'x', { max: 5 }));
  assert.throws(() => parseText(5, 'x'));
  assert.throws(() => parseText('  ', 'x'));
  assert.equal(parseEnum('a', ['a', 'b'], 'x'), 'a');
  assert.throws(() => parseEnum('c', ['a', 'b'], 'x'));
  assert.deepEqual(parsePagination({}), { page: 1, limit: 10, offset: 0 });
  assert.deepEqual(parsePagination({ page: '3', limit: '20' }), { page: 3, limit: 20, offset: 40 });
  assert.throws(() => parsePagination({ limit: '1000' }));
  assert.throws(() => parsePagination({ page: '9007199254740991', limit: '100' }));
  assert.deepEqual(parseSort({}, ['a', 'b'], 'b', 'DESC'), { sortBy: 'b', sortOrder: 'DESC' });
  assert.deepEqual(parseSort({ sortBy: 'a', sortOrder: 'asc' }, ['a', 'b'], 'b'), { sortBy: 'a', sortOrder: 'ASC' });
  assert.throws(() => parseSort({ sortBy: 'x' }, ['a'], 'a'));
  assert.throws(() => parseSort({ sortOrder: ['ASC'] }, ['a'], 'a'));
  assert.equal(queryText({ q: ' abc ' }, 'q'), 'abc');
  assert.equal(queryText({}, 'q'), undefined);
  assert.throws(() => queryText({ q: ['a', 'b'] }, 'q'));
  assert.throws(() => requireFields({ a: ' ' }, ['a']));
  assert.throws(() => ensureObject([]));
  assert.throws(() => ensureObject(null));
});

test('tenantScope: filtrul de organizatie este mereu adaugat si nu poate fi suprascris', async () => {
  const calls = [];
  const fakeModel = new Proxy({}, {
    get: (_target, method) => (...args) => { calls.push({ method, args }); return Promise.resolve(); }
  });
  const scoped = tenantModel(fakeModel, 7);

  await scoped.findAll({ where: { organizationId: 99, title: 'x' } });
  assert.deepEqual(calls[0].args[0].where, { [Op.and]: [{ organizationId: 99, title: 'x' }, { organizationId: 7 }] });

  await scoped.findAll();
  assert.deepEqual(calls[1].args[0].where, { organizationId: 7 });

  await scoped.findByPk(5);
  assert.deepEqual(calls[2].args[0].where, { [Op.and]: [{ id: 5 }, { organizationId: 7 }] });

  await scoped.create({ title: 't', organizationId: 99, id: 1 });
  assert.deepEqual(calls[3].args[0], { title: 't', organizationId: 7 });

  await scoped.bulkCreate([{ a: 1, organizationId: 3 }]);
  assert.deepEqual(calls[4].args[0], [{ a: 1, organizationId: 7 }]);

  await scoped.update({ title: 'n', organizationId: 99 }, { where: { id: 1 } });
  assert.deepEqual(calls[5].args[0], { title: 'n' });
  assert.deepEqual(calls[5].args[1].where, { [Op.and]: [{ id: 1 }, { organizationId: 7 }] });

  await scoped.destroy({ where: { id: 1 } });
  await scoped.count();
  await scoped.findOne({});
  await scoped.findAndCountAll({});
  assert.deepEqual(calls.slice(6).map((call) => call.method), ['destroy', 'count', 'findOne', 'findAndCountAll']);
  assert.deepEqual(scopeOptions(undefined, 3).where, { organizationId: 3 });

  for (const bad of [0, -1, 1.5, '1', undefined, null]) {
    assert.throws(() => tenantModel(fakeModel, bad));
  }
  assert.ok(Object.isFrozen(scoped), 'obiectul scoped este inghetat: metodele nu pot fi inlocuite');
});

test('tenantScope: forTenant expune doar modele cu scoping', async (t) => {
  const ctx = await createContext({ docsPerOrg: 3 });
  t.after(() => ctx.close());
  const alpha = forTenant(ctx.models, 1);
  const beta = forTenant(ctx.models, 2);
  const alphaDocs = await alpha.Document.findAll();
  const betaDocs = await beta.Document.findAll();
  assert.equal(alphaDocs.length, 3);
  assert.ok(alphaDocs.every((doc) => doc.organizationId === 1));
  assert.ok(betaDocs.every((doc) => doc.organizationId === 2));
  assert.equal(await alpha.Document.findByPk(betaDocs[0].id), null);
  assert.equal(await alpha.Document.count({ where: { id: betaDocs[0].id } }), 0);
  assert.deepEqual(await alpha.Document.update({ title: 'x' }, { where: { id: betaDocs[0].id } }), [0]);
  assert.equal(await alpha.Document.destroy({ where: { id: betaDocs[0].id } }), 0);
  const withContent = await alpha.DocumentVersionFull.findOne({});
  assert.equal(typeof withContent.content, 'string');
  const withoutContent = await alpha.DocumentVersion.findOne({});
  assert.equal(withoutContent.content, undefined);
});

test('auth: secret prea scurt este refuzat, tokenii manipulati nu sunt acceptati', () => {
  assert.throws(() => createAuth({ jwtSecret: 'scurt' }));
  const auth = createAuth({ jwtSecret: 'un-secret-suficient-de-lung', bcryptRounds: 4 });
  const token = auth.signToken(42);
  assert.equal(auth.verifyToken(token), 42);
  assert.equal(auth.verifyToken(`${token}x`), null);
  assert.equal(auth.verifyToken('abc'), null);
  const other = createAuth({ jwtSecret: 'alt-secret-suficient-de-lung!', bcryptRounds: 4 });
  assert.equal(other.verifyToken(token), null);
  assert.equal(auth.cookieOptions.httpOnly, true);
  assert.equal(auth.cookieOptions.sameSite, 'strict');
});

test('writeQueue: scrierile ruleaza pe rand, citirile trec direct, clientii plecati sunt sariti', async () => {
  const queue = createWriteQueue();
  const makeResponse = () => Object.assign(new EventEmitter(), { writableFinished: false });
  const order = [];
  const run = (name, method = 'POST') => {
    const res = makeResponse();
    queue({ method }, res, () => order.push(`start:${name}`));
    return {
      res,
      finish() { res.writableFinished = true; res.emit('finish'); res.emit('close'); },
      abandon() { res.emit('close'); }
    };
  };
  const tick = () => new Promise((resolve) => setImmediate(resolve));

  const first = run('a');
  const second = run('b');
  const abandoned = run('c');
  const third = run('d');
  const read = run('citire', 'GET');
  await tick();
  const writes = () => order.filter((entry) => entry !== 'start:citire');
  assert.ok(order.includes('start:citire'), 'citirea nu asteapta');
  assert.deepEqual(writes(), ['start:a'], 'doar prima scriere porneste');

  abandoned.abandon(); // clientul c a renuntat cat astepta la coada
  first.finish();
  await tick();
  assert.deepEqual(writes(), ['start:a', 'start:b']);

  second.finish();
  await tick();
  assert.deepEqual(writes(), ['start:a', 'start:b', 'start:d'], 'c este sarit');
  third.finish();
  read.finish();
});
