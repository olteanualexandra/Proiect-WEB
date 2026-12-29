# Triere constatări ZAP (șablon + remedieri deja aplicate)

## A. Remedieri aplicate înainte de prima scanare (fiecare cu test în `backend/tests/security.test.js`)

| # | Problemă (risc tipic ZAP) | Remediere | Test |
| --- | --- | --- | --- |
| 1 | Headere lipsă: CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` | `helmet()` | `SEC: headere de securitate` |
| 2 | `X-Powered-By` dezvăluie Express | `app.disable('x-powered-by')` | idem |
| 3 | Cookie fără `HttpOnly`/`SameSite`/`Secure` | `HttpOnly`, `SameSite=Strict`, `Secure` în producție, expirare 8 h | `SEC: cookie-ul de sesiune…`, `…modul productie` |
| 4 | Forță brută pe login | `express-rate-limit` (20 de eșecuri / 15 min) | `SEC: protectie la forta bruta…` |
| 5 | Enumerarea conturilor | același mesaj și același cost de calcul (hash fals) pentru organizație/email/parolă greșite; email unic doar per organizație | `autentificare, sesiune si deconectare` |
| 6 | Stack trace / SQL în erori | handler central de erori, mesaj generic la 500 | `SEC: erorile nu dezvaluie…` |
| 7 | Injecție SQL | interogări parametrizate; `instr()` cu parametri; validare strictă a id-urilor și a parametrilor | `SEC: injectie SQL…`, `SEC: identificatori invalizi…` |
| 8 | CSRF pe mutații | `SameSite=Strict` + `415` pentru corpuri non-JSON + fără CORS | `SEC: protectie la forta bruta si CSRF de baza` |
| 9 | XSS stocat prin fișiere HTML încărcate | `attachment` + `nosniff` + `Content-Security-Policy: sandbox` + nume de fișier validat | `SEC: numele fisierelor…` |
| 10 | CSV injection în export | prefix `'` pentru celule care încep cu `= + - @` | `export CSV: neutralizeaza formulele` |
| 11 | Endpoint public de administrare a bazei (`POST /api/sync` din seminarii) | eliminat; `npm run db:init` | `SEC: nu exista endpoint de sincronizare…` |
| 12 | IDOR / acces între organizații | `tenantScope`, `404` uniform, declanșatoare | `tenant-isolation.test.js`, `SEC: autorizare pe obiect` |
| 13 | Mass assignment | câmpurile protejate sunt ignorate | `SEC: mass assignment…` |
| 14 | JWT slab | HS256 fixat, secret ≥ 32 caractere în producție, `alg: none`/secret străin/expirat respinse | `SEC: tokenuri falsificate…` |
| 15 | Fișiere lipsă primesc `index.html` (mascarea 404) | fallback SPA doar pentru GET fără extensie care acceptă HTML | `SEC: serverul de productie serveste SPA-ul…` |

## B. Constatări ZAP (de completat după rulare)

| Alertă ZAP | Risc | URL | Verdict | Remediere / justificare | Test de regresie | Raport „după” |
| --- | --- | --- | --- | --- | --- | --- |
| ** Forță brută pe login | Mic | `http://localhost:5173/login` | acceptat | A fost rezolvata prin neacceptarea altor parole dupa prea multe incercari | — | |



