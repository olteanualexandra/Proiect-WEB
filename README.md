# Documente pentru organizații multiple (Tema 5) — TEN + SEC

Aplicație web full-stack în care mai multe organizații independente gestionează foldere, documente și versiuni de documente într-un singur serviciu, fără scurgeri de date între organizații.

Stack: Node.js 22+, Express 4, Sequelize 6 + SQLite, React 18 + Vite, MUI, axios, React Router. JavaScript (fără TypeScript).
Structura urmează seminariile 6 și 9: `entities/`, `routers/`, `repo/` în backend; `pages/` în frontend.

```text
backend/     API REST (src/entities, src/routers, src/repo, src/services), teste, e2e, loadtest, scripturi
frontend/    SPA React (src/pages, src/components)
postman/     colecția Postman (importă-o și rulează întâi Sync baza de date)
docs/        cerințe, arhitectură, ADR, teste, capacitate, utilizare AI, dovezile pachetelor TEN și SEC
```

## Pornire rapidă (dezvoltare)

```powershell
cd backend
npm install
Copy-Item .env.example .env
npm run db:init            # creează tabelele + 3 organizații și 1.200 de documente sintetice
npm run dev                # API pe http://localhost:3000 (cu ALLOW_DB_SYNC=true din .env.example activ și POST /api/sync, pentru Postman)

# într-un al doilea terminal
cd frontend
npm install
npm run dev                # SPA pe http://localhost:5173 (proxy /api -> :3000)
```

Conturi demo (parola pentru toate: `Parola-Demo-2026!`; cod organizație + email):

| Organizație | Administrator | Membri |
| --- | --- | --- |
| `alpha` | `admin@alpha.test` | `ana@`, `bogdan@`, `carmen@alpha.test` |
| `beta` | `admin@beta.test` | `dan@`, `elena@`, `filip@beta.test` |
| `gamma` | `admin@gamma.test` | `gina@`, `horia@`, `ioana@gamma.test` |

Parola demo este doar pentru date sintetice locale. Nu o folosi nicăieri altundeva.

## Rulare în mod producție (local)

```powershell
cd frontend; npm install; npm run build
cd ../backend
$env:NODE_ENV = "production"
$env:JWT_SECRET = "<minim 32 de caractere aleatoare>"
npm run db:init
npm start                  # serverul servește și build-ul React, cu fallback SPA pe http://localhost:3000
```

Pe HTTP simplu (fără TLS) setează și `COOKIE_SECURE=false`, altfel cookie-ul `Secure` nu este trimis de browser.

## Teste, coverage, E2E, încărcare

```powershell
cd backend
npm test                   # 77 de teste (unitate, integrare, TEN, SEC, workflow)
npm run coverage           # raport statement/branch + praguri 70% / 60%
# E2E în browser (o singură dată: npm install; npx playwright install chromium; iar în frontend: npm run build)
npm run e2e
# test de încărcare (serverul rulează pe baza populată cu db:init)
$env:BASE_URL = "http://localhost:3000"; $env:LEVELS = "10,30,50,100"; npm run load
```

## Ce acoperă pachetele

- **TEN, izolare multi-tenant:** `backend/src/repo/tenantScope.js` (filtrare centralizată), `backend/src/entities/tenantGuards.js` (declanșatoare SQLite), `backend/tests/tenant-isolation.test.js`. Vezi `docs/adr/ADR-001-tenant-isolation.md` și `docs/packages/ten.md`.
- **SEC, securitate:** teste de regresie în `backend/tests/security.test.js`, plan și șabloane pentru ZAP în `docs/packages/sec/`. Vezi `docs/adr/ADR-002-security-assessment.md`.

**Important:** raportul OWASP ZAP trebuie rulat de echipă pe propria instanță; nu a putut fi rulat în mediul în care a fost scris proiectul. Pașii exacți sunt în `docs/packages/sec/zap-plan.md`.
