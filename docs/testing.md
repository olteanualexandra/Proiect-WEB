# Strategia de testare

Rulare: `cd backend; npm test` (77 de teste, ~20 s), `npm run coverage`, `npm run e2e`.
Teste scrise cu `node:test` și `fetch` nativ, ca în `Activitate` (Seminar 9): fiecare test pornește un server HTTP real pe un port liber, cu o bază SQLite temporară proaspătă populată sintetic (3 organizații), deci verifică și cookie-uri, headere și middleware, nu doar funcții izolate.

| Fișier | Nivel | Ce verifică |
| --- | --- | --- |
| `tests/unit.test.js` | unitate | masina de stări, validări, `tenantScope` (filtrul nu poate fi suprascris), `forTenant`, tokenuri JWT |
| `tests/scanner.test.js` | unitate + integrare | retry doar pentru erori temporare, backoff exponențial, timeout cu `AbortController` nou la fiecare încercare, efectul asupra descărcării |
| `tests/auth.test.js` | integrare | login/logout/me, mesaj uniform de eroare, parolă schimbată, hash bcrypt în baza de date, rute fără sesiune |
| `tests/documents.test.js` | integrare | creare, versiuni, descărcare, validări negative, paginare/sortare/filtre/căutare, export CSV, foldere, organizație |
| `tests/permissions-workflow.test.js` | integrare | roluri, vizibilitate, partajări, ultimul admin, tranziții valide/invalide/neautorizate/repetate, aprobări și versiuni simultane |
| `tests/tenant-isolation.test.js` | **pachet TEN** | vezi `docs/packages/ten.md` |
| `tests/security.test.js` | **pachet SEC** | headere, cookie, hash-uri, erori, injecție SQL, tokenuri, IDOR, mass assignment, forță brută, CSRF, fișiere, fallback SPA |
| `e2e/e2e.test.js` | end-to-end (Chromium) | login greșit, creare + versiune, trimitere la revizuire, aprobare de admin, descărcare, utilizator din altă organizație, link direct |

## Coverage

Raport complet: `docs/coverage-report.txt` (generat cu `npm run coverage`, care **eșuează** sub 70% linii sau 60% ramuri).
Rezultat: **98,61% linii, 94,61% ramuri, 99,38% funcții** pentru `backend/src`.

Excluderi documentate: `src/server.js` (pornirea procesului: citește `.env`, ascultă pe port; este verificat prin testul E2E, care pornește aceeași aplicație prin `createApp`) și `scripts/` (seed, generator OpenAPI). Frontend-ul nu este inclus în coverage, conform specificației (doar cod backend).

## Lacune și riscuri cunoscute

- Ramuri neacoperite: `app.js` (cazuri rare de erori ale bazei), `members.js` (ștergerea unui membru care a încărcat versiuni fără să dețină documente), `repo/database.js` (calea pentru `storage` implicit). Risc scăzut.
- Nu există teste pentru interfață la nivel de componentă; interfața este acoperită doar de fluxul E2E.
- Testele de concurență sunt pe o singură instanță de proces și pe SQLite; nu demonstrează comportamentul pe alt SGBD.
- Căutarea folosește `lower()` din SQLite, care schimbă doar litere ASCII: „Ă” nu este egalat cu „ă”. Nu este testat explicit, este o limită cunoscută.
- Conținutul fișierelor este text (≤ 1.000.000 de caractere); încărcarea de fișiere binare nu este implementată și deci nu este testată.
- Scanarea ZAP nu este inclusă; vezi `docs/packages/sec/zap-plan.md`.
