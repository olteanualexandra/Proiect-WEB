# ADR-002 — Evaluarea securității cu OWASP ZAP și teste manuale (pachetul SEC)

**Stare:** acceptat; **raportul ZAP trebuie încărcat de echipă după rularea planului din `docs/packages/sec/zap-plan.md`**

## Problemă

O scanare automată găsește probleme de configurare (headere, cookie-uri, scurgeri de informații), dar nu înțelege regulile de business: nu poate ști că documentul 17 aparține altei organizații sau că un membru nu are voie să aprobe. Trebuie un plan care să combine scanarea automată cu teste de autorizare scrise de noi, plus dovada că remedierile rămân în vigoare.

## Alternative

| Variantă | Observații |
| --- | --- |
| Doar ZAP | Rapid, dar nu verifică autorizarea pe obiect și nu poate parcurge un API JSON fără definiție |
| Doar teste manuale | Acoperă regulile de business, dar scapă configurări uitate |
| **ZAP (baseline + API scan pe `openapi.json`, cu sesiune autentificată) + teste automate de regresie** | Alesă |

## Decizie

1. Instanță țintă: aplicația proprie, local, cu baza populată sintetic (`npm run db:init`), niciodată o instanță străină.
2. Scanări: `zap-baseline.py` (pasiv) pe interfață și `zap-api-scan.py` pe `docs/openapi.json`, o dată cu cookie-ul unui membru și o dată al unui administrator. Detalii și comenzi: `docs/packages/sec/zap-plan.md`.
3. Fiecare constatare este triată în `docs/packages/sec/triage.md` (real / fals pozitiv / acceptat), cu remediere și test de regresie.
4. Autorizarea pe obiect se verifică manual-automat în `backend/tests/security.test.js` și `tenant-isolation.test.js`, indiferent de rezultatul ZAP.
5. Remedieri deja aplicate în proiect înainte de scanare (fiecare are test): headere `helmet`, cookie `HttpOnly`/`SameSite=Strict`/`Secure` în producție, rate limit la login, mesaj de login uniform, validare strictă a id-urilor și a parametrilor, `415` pentru corpuri non-JSON, erori fără detalii interne, neutralizare CSV, descărcare ca `attachment` + `nosniff` + `sandbox`, eliminarea endpointului public de sincronizare al bazei.

## Limitele scanării automate

- ZAP nu cunoaște modelul de roluri/organizații; nu poate detecta IDOR logic.
- Fără sesiune autentificată vede doar `401`; cu sesiune vede doar ce parcurge, iar un API JSON se descoperă doar prin `openapi.json`.
- Scanarea activă poate crea/modifica date: se rulează doar pe baza de test.
- Securitatea sesiunii: tokenul nu poate fi revocat înainte de expirare (8 ore); mitigare: utilizatorul este căutat la fiecare cerere, deci ștergerea contului îl invalidează. Nu există reînnoire sau listă de revocare.
- Fără protecție CSRF cu token: se bazează pe `SameSite=Strict`, pe cereri `application/json` obligatorii și pe lipsa CORS.
- Rate limit doar pe login, nu pe restul API-ului.

## Adendă: ruta de sincronizare pentru Postman

Ruta `POST /api/sync` din seminarii a fost reintrodusă la cererea echipei, cu trei restricții: dezactivată implicit, activă doar cu `ALLOW_DB_SYNC=true` și `NODE_ENV != production`, și acceptă doar cereri de pe localhost. Riscul rămas: cine are acces la mașina de dezvoltare cu ruta activă poate șterge baza (`force=true`). Pentru ținta ZAP și pentru orice rulare în afara dezvoltării, lasă `ALLOW_DB_SYNC` nesetat și verifică faptul că ruta dă 404.
