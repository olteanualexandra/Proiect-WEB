const http = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { createDatabase } = require('../src/entities');
const { createApp } = require('../src/app');
const { createScanner } = require('../src/services/scanner');
const { seedDatabase, DEMO_PASSWORD } = require('../src/seed');

const JWT_SECRET = 'test-secret-0123456789abcdef0123456789';

// Creeaza o aplicatie completa pe o baza SQLite proaspata (fisier temporar) si un server HTTP real
// pe un port liber, ca testele sa ruleze exact ca in productie (cookies, headere, middleware).
async function createContext({
  docsPerOrg = 12,
  scanner = createScanner({ timeoutMs: 40, backoffMs: 1, retries: 2 }),
  loginRateLimit = { windowMs: 60_000, limit: 10_000 },
  clientDist = null,
  seed = true,
  allowSync = false
} = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tema5-'));
  const database = createDatabase({ storage: path.join(directory, 'test.sqlite') });
  await database.init();

  let summary = [];
  if (seed) {
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 4);
    summary = await seedDatabase(database, { docsPerOrg, passwordHash });
  }

  const app = createApp({ database, jwtSecret: JWT_SECRET, bcryptRounds: 4, scanner, loginRateLimit, clientDist, allowSync });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  function client() {
    let cookie = '';
    const api = {
      cookie: () => cookie,
      setCookie(value) { cookie = value; },
      async request(method, url, body, headers = {}) {
        const init = {
          method,
          headers: { ...(cookie ? { cookie } : {}), ...headers },
          signal: AbortSignal.timeout(10_000)
        };
        if (body !== undefined) {
          init.headers['content-type'] = init.headers['content-type'] || 'application/json';
          init.body = typeof body === 'string' ? body : JSON.stringify(body);
        }
        const response = await fetch(`${baseUrl}${url}`, init);
        const text = await response.text();
        let json = null;
        try { json = JSON.parse(text); } catch { /* raspuns non-JSON */ }
        const setCookie = response.headers.getSetCookie?.() || [];
        return { status: response.status, headers: response.headers, setCookie, text, body: json };
      },
      get: (url, headers) => api.request('GET', url, undefined, headers),
      post: (url, body, headers) => api.request('POST', url, body, headers),
      put: (url, body, headers) => api.request('PUT', url, body, headers),
      patch: (url, body, headers) => api.request('PATCH', url, body, headers),
      delete: (url) => api.request('DELETE', url),
      async login(organization, email, password = DEMO_PASSWORD) {
        const response = await api.post('/api/auth/login', { organization, email, password });
        const tokenCookie = response.setCookie.find((entry) => entry.startsWith('token='));
        if (tokenCookie) cookie = tokenCookie.split(';')[0];
        return response;
      }
    };
    return api;
  }

  async function loginAs(organization, email) {
    const api = client();
    const response = await api.login(organization, email);
    if (response.status !== 200) throw new Error(`Login esuat pentru ${email}: ${response.status}`);
    api.user = response.body.user;
    return api;
  }

  const sample = (suffix = '') => ({
    title: `Document test ${suffix}`.trim(),
    description: 'Descriere de test',
    tags: ['test'],
    visibility: 'private',
    file: { fileName: 'test.txt', mimeType: 'text/plain', content: `continut de test ${suffix}` }
  });

  async function close() {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    await database.close();
    await fs.rm(directory, { recursive: true, force: true });
  }

  return { baseUrl, database, models: database.models, sequelize: database.sequelize, summary, client, loginAs, sample, close };
}

module.exports = { createContext, JWT_SECRET, DEMO_PASSWORD };
