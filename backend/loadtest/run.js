// Test de incarcare reproductibil (cerinta "Performanta si planificarea capacitatii").
// Model inchis: N utilizatori virtuali, fiecare trimite cereri una dupa alta pe durata testului.
// Masoara throughput, p50/p95/p99, rata erorilor si (optional) CPU/memorie ale procesului server.
//
// Utilizare (serverul trebuie sa ruleze, baza populata cu `npm run db:init`):
//   BASE_URL=http://localhost:3000 LEVELS=10,50,100 DURATION=10 SERVER_PID=<pid> npm run load
//
// De ce nu k6/Artillery: sunt doar exemple in specificatie; scriptul de mai jos nu are dependinte
// externe, ruleaza oriunde exista Node si calculeaza exact percentilele p50/p95.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const LEVELS = (process.env.LEVELS || '10,50,100').split(',').map(Number);
const DURATION_S = Number(process.env.DURATION || 10);
const SERVER_PID = process.env.SERVER_PID;
const PASSWORD = process.env.DEMO_PASSWORD || 'Parola-Demo-2026!';
const USERS = ['admin@alpha.test', 'ana@alpha.test', 'bogdan@alpha.test', 'carmen@alpha.test'];
const ORG = 'alpha';
const SEARCH_TERMS = ['contract', 'raport', 'secret-alpha', 'factura', 'audit'];

async function login(email) {
  const response = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ organization: ORG, email, password: PASSWORD })
  });
  if (response.status !== 200) throw new Error(`Login esuat (${response.status}) pentru ${email}`);
  return response.headers.getSetCookie().find((c) => c.startsWith('token=')).split(';')[0];
}

// Mixul de operatii al unui utilizator real: mult listare/cautare, putin detaliu si export.
function pickRequest(random, ids) {
  const roll = random();
  if (roll < 0.45) return ['list', `/api/documents?page=${1 + Math.floor(random() * 15)}&limit=20&sortBy=updatedAt`];
  if (roll < 0.70) return ['search', `/api/documents?q=${SEARCH_TERMS[Math.floor(random() * SEARCH_TERMS.length)]}&limit=20`];
  if (roll < 0.85) return ['filter', `/api/documents?status=approved&tag=${['urgent', 'legal', 'hr'][Math.floor(random() * 3)]}&limit=20`];
  if (roll < 0.95) return ['detail', `/api/documents/${ids[Math.floor(random() * ids.length)]}`];
  return ['folders', '/api/folders'];
}

function sampleProcess() {
  if (!SERVER_PID) return null;
  try {
    const [cpu, rss] = execFileSync('ps', ['-o', '%cpu=,rss=', '-p', SERVER_PID]).toString().trim().split(/\s+/);
    return { cpu: Number(cpu), rssMb: Number(rss) / 1024 };
  } catch { return null; }
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

async function runLevel(users, concurrency) {
  const latencies = [];
  let errors = 0;
  let total = 0;
  const statuses = {};
  const byKind = {};
  const samples = [];
  const stopAt = performance.now() + DURATION_S * 1000;
  const sampler = setInterval(() => { const s = sampleProcess(); if (s) samples.push(s); }, 1000);

  async function worker(index) {
    let seed = (index + 1) * 2654435761 % 2 ** 32;
    const random = () => { seed = (seed * 1664525 + 1013904223) % 2 ** 32; return seed / 2 ** 32; };
    const cookie = users[index % users.length].cookie;
    const ids = users[index % users.length].ids;
    while (performance.now() < stopAt) {
      const [kind, url] = pickRequest(random, ids);
      const started = performance.now();
      try {
        const response = await fetch(`${BASE_URL}${url}`, { headers: { cookie } });
        await response.arrayBuffer();
        const elapsedMs = performance.now() - started;
        latencies.push(elapsedMs);
        (byKind[kind] ||= []).push(elapsedMs);
        statuses[response.status] = (statuses[response.status] || 0) + 1;
        if (response.status >= 400) errors += 1;
      } catch {
        latencies.push(performance.now() - started);
        errors += 1;
        statuses.network = (statuses.network || 0) + 1;
      }
      total += 1;
    }
  }

  const startedAt = performance.now();
  await Promise.all(Array.from({ length: concurrency }, (_, index) => worker(index)));
  const elapsed = (performance.now() - startedAt) / 1000;
  clearInterval(sampler);

  latencies.sort((a, b) => a - b);
  return {
    concurrency,
    requests: total,
    throughputRps: Number((total / elapsed).toFixed(1)),
    p50Ms: Number(percentile(latencies, 50).toFixed(1)),
    p95Ms: Number(percentile(latencies, 95).toFixed(1)),
    p99Ms: Number(percentile(latencies, 99).toFixed(1)),
    maxMs: Number((latencies.at(-1) || 0).toFixed(1)),
    errorRatePct: Number(((errors / Math.max(total, 1)) * 100).toFixed(2)),
    statuses,
    perOperation: Object.fromEntries(Object.entries(byKind).map(([kind, values]) => {
      values.sort((a, b) => a - b);
      return [kind, { count: values.length, p50Ms: Number(percentile(values, 50).toFixed(1)), p95Ms: Number(percentile(values, 95).toFixed(1)) }];
    })),
    serverCpuAvgPct: samples.length ? Number((samples.reduce((a, s) => a + s.cpu, 0) / samples.length).toFixed(1)) : null,
    serverRssMaxMb: samples.length ? Number(Math.max(...samples.map((s) => s.rssMb)).toFixed(0)) : null
  };
}

async function main() {
  const cookies = await Promise.all(USERS.map(login));
  // Fiecare utilizator virtual cere doar documente pe care are voie sa le vada (altfel ar primi 404).
  const users = [];
  for (const cookie of cookies) {
    const list = await (await fetch(`${BASE_URL}/api/documents?limit=100`, { headers: { cookie } })).json();
    users.push({ cookie, ids: list.data.map((document) => document.id) });
  }
  const adminList = await (await fetch(`${BASE_URL}/api/documents?limit=1`, { headers: { cookie: cookies[0] } })).json();
  const total = adminList.pagination.total;

  console.log(`Tinta: ${BASE_URL}  documente vizibile adminului: ${total}  durata/nivel: ${DURATION_S}s`);
  await runLevel(users, 5); // incalzire (JIT, cache SQLite), nu se raporteaza

  const results = [];
  for (const level of LEVELS) {
    const result = await runLevel(users, level);
    results.push(result);
    console.log(JSON.stringify(result));
  }

  const environment = {
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    cpus: require('node:os').cpus().length,
    cpuModel: require('node:os').cpus()[0]?.model,
    memoryGb: Number((require('node:os').totalmem() / 2 ** 30).toFixed(1)),
    note: 'Generatorul de sarcina si serverul ruleaza pe aceeasi masina.'
  };
  const outDir = path.join(__dirname, 'results');
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `load-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify({ environment, durationSeconds: DURATION_S, visibleDocuments: total, results }, null, 2));
  console.log(`\nRezultate salvate in ${file}`);
}

main().catch((error) => { console.error(error); process.exit(1); });
