# Utilizarea AI și cazuri tehnice


## Instrumente

Claude (agent de codare, Claude Code / sesiune cloud): scheletul backend și frontend în stilul seminariilor 6 și 9, teste, scripturi de seed și de încărcare, documentație. Playwright pentru testul E2E. Inspecția diferențelor și rularea testelor au fost obligatorii înainte de acceptarea fiecărei etape.

## Caz 1 — Izolarea între organizații și o eroare ascunsă de Sequelize

- **Cerință:** niciun canal (API, căutare, descărcare, export) nu poate scurge date între organizații (TEN).
- **Intervenția agentului:** a propus filtrarea centralizată (`tenantScope`) și declanșatoare SQLite ca a doua barieră, apoi a scris testele negative.
- **Inspecție / defect:** testul declanșatoarelor a eșuat cu `SequelizeUniqueConstraintError: Validation error`, deși niciun câmp unic nu fusese încălcat. Sequelize transformă **orice** `SQLITE_CONSTRAINT` (inclusiv `RAISE(ABORT)` din declanșatoare) în `UniqueConstraintError`; mesajul real (`tenant_violation`) este în `error.parent.message`. Același defect ar fi făcut ca aplicația să răspundă `409 „Valoare deja existentă”` pentru o încălcare a izolării.
- **Remediere:** testul verifică `error.parent.message`; `app.js` are un handler dedicat, pus înaintea celui pentru `UniqueConstraintError`, care răspunde generic și loghează.
- **Verificare:** am stricat pe rând fiecare strat (filtrul de organizație, filtrul de acces pe document, declanșatoarele) și am confirmat că testele pică (vezi `docs/packages/ten.md`), apoi am restaurat codul.

## Caz 2 — Eroare falsă în testul de încărcare

- **Cerință:** test de încărcare reproductibil cu 3 niveluri.
- **Intervenția agentului:** scriptul `loadtest/run.js` și prima rulare.
- **Inspecție:** prima rulare a arătat 2% erori (`404`). Cauza nu era serverul: scriptul alegea id-uri de documente din lista adminului și le cerea cu conturi de membru, care nu au voie să vadă documentele private ale altora (comportament corect al aplicației).
- **Remediere:** fiecare utilizator virtual cere doar id-uri din propria listă vizibilă; rezultatele finale au 0% erori.

## Caz 3 — Headere de securitate care strică modul de dezvoltare

- **Cerință:** headere de securitate (SEC).
- **Intervenția agentului:** `helmet()` cu valorile implicite.
- **Inspecție:** valorile implicite includ `upgrade-insecure-requests` și HSTS, care pot face browserul să încerce HTTPS pe `http://localhost`.
- **Remediere:** dezactivate în afara producției, active când `secureCookies` este adevărat; testul `SEC: cookie Secure si HSTS in modul productie` verifică modul de producție.

## Caz 4 — Scrieri concurente în SQLite

- **Cerință:** aplicația să suporte utilizatori simultani.
- **Intervenția agentului:** prima versiune nu avea nicio coordonare a scrierilor; apoi a încercat `busy_timeout` printr-un hook `afterConnect`.
- **Inspecție:** un test cu 30 de creări paralele a depășit 10 s; hook-ul nu este rulat de dialectul sqlite din Sequelize, iar `busy_timeout` a blocat firele din libuv.
- **Remediere:** mod WAL plus o coadă de scrieri în proces (`writeQueue.js`); o primă variantă se bloca deoarece `req.destroyed` este adevărat după citirea corpului, deci coada folosește evenimentele `finish`/`close` ale răspunsului. Teste dedicate în `permissions-workflow.test.js` și `unit.test.js`.


