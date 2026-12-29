const test = require('node:test');
const assert = require('node:assert/strict');
const { createContext } = require('./helpers');
const {
  createScanner, createSimulatedEngine, ScanUnavailableError, ScanRejectedError
} = require('../src/services/scanner');

test('scanner: reincearca doar erorile temporare, cu backoff exponential si limita', async () => {
  const calls = [];
  const engine = async () => {
    calls.push(Date.now());
    throw new ScanUnavailableError();
  };
  const scanner = createScanner({ engine, retries: 3, backoffMs: 20, timeoutMs: 100 });
  const result = await scanner.scan('orice');
  assert.equal(result.status, 'failed');
  assert.equal(result.attempts, 4);
  assert.equal(calls.length, 4);
  // pauze minime 20, 40, 80 ms intre incercari
  assert.ok(calls[1] - calls[0] >= 18);
  assert.ok(calls[2] - calls[1] >= 38);
  assert.ok(calls[3] - calls[2] >= 78);
});

test('scanner: eroarea permanenta nu este reincercata', async () => {
  let count = 0;
  const scanner = createScanner({ engine: async () => { count += 1; throw new ScanRejectedError(); }, backoffMs: 1 });
  const result = await scanner.scan('x');
  assert.equal(result.status, 'failed');
  assert.equal(result.attempts, 1);
  assert.equal(count, 1);
});

test('scanner: timeout abandoneaza cererea (semnal abort) si se reincearca', async () => {
  let aborted = 0;
  const engine = (_content, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => { aborted += 1; reject(signal.reason); });
  });
  const scanner = createScanner({ engine, timeoutMs: 15, retries: 1, backoffMs: 1 });
  const result = await scanner.scan('x');
  assert.equal(result.status, 'failed');
  assert.equal(result.attempts, 2);
  assert.equal(aborted, 2, 'fiecare incercare are propriul AbortController');
  assert.match(result.reason, /timpul permis/);
});

test('scanner: simulatorul recunoaste scenariile deterministe', async () => {
  const scanner = createScanner({ engine: createSimulatedEngine(), timeoutMs: 20, backoffMs: 1, retries: 2 });
  assert.deepEqual((await scanner.scan('text normal')).status, 'clean');
  assert.equal((await scanner.scan('EICAR')).status, 'infected');
  const flaky = await scanner.scan('[[scan:flaky]] continut');
  assert.equal(flaky.status, 'clean');
  assert.equal(flaky.attempts, 3);
  assert.equal((await scanner.scan('[[scan:down]]')).status, 'failed');
  assert.equal((await scanner.scan('[[scan:timeout]]')).status, 'failed');
  assert.equal((await scanner.scan('[[scan:reject]]')).attempts, 1);
});

test('integrare: starea scanarii controleaza descarcarea, iar adminul poate reincerca', async (t) => {
  const ctx = await createContext({ docsPerOrg: 1 });
  t.after(() => ctx.close());
  const ana = await ctx.loginAs('alpha', 'ana@alpha.test');
  const upload = async (content) => (await ana.post('/api/documents', {
    ...ctx.sample(content.slice(0, 8)), file: { fileName: 'f.txt', mimeType: 'text/plain', content }
  })).body;

  const flaky = await upload('[[scan:flaky]] fisier');
  assert.equal(flaky.versions[0].scanStatus, 'clean');
  assert.equal(flaky.versions[0].scanAttempts, 3);
  assert.equal((await ana.get(`/api/documents/${flaky.id}/versions/1/download`)).status, 200);

  const down = await upload('[[scan:down]] fisier');
  assert.equal(down.versions[0].scanStatus, 'failed');
  assert.equal((await ana.get(`/api/documents/${down.id}/versions/1/download`)).status, 423);

  const infected = await upload('EICAR');
  assert.equal(infected.versions[0].scanStatus, 'infected');
  assert.equal((await ana.get(`/api/documents/${infected.id}/versions/1/download`)).status, 423);

  // re-scanare manuala: continutul tot "down", ramane failed
  const rescan = await ana.post(`/api/documents/${down.id}/versions/1/scan`);
  assert.equal(rescan.status, 200);
  assert.equal(rescan.body.versions[0].scanStatus, 'failed');
  assert.equal((await ana.post(`/api/documents/${down.id}/versions/7/scan`)).status, 404);
});
