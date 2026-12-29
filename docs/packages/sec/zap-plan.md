# Plan de scanare OWASP ZAP (pachetul SEC)

> **Nerulat în mediul de dezvoltare al acestui proiect** (fără Docker/ZAP disponibil). Rulează pașii de mai jos pe calculatorul tău și pune rapoartele în `docs/packages/sec/reports/`. Fără ele, pachetul SEC nu este complet.

## 0. Reguli

- Scanezi **doar** instanța ta locală (`http://localhost:3000`), cu baza populată sintetic. Nu scana alte site-uri.
- Scanarea activă scrie în baza de date: folosește o bază de test (`DATABASE_STORAGE=./zap.sqlite`).

## 1. Pregătire

```powershell
cd frontend; npm run build
cd ../backend
$env:DATABASE_STORAGE = "./zap.sqlite"; $env:NODE_ENV = "production"; $env:COOKIE_SECURE = "false"
$env:JWT_SECRET = "zap-test-secret-0123456789abcdef0123456789"
npm run db:init:small
npm start
```

Autentifică-te și copiază valoarea cookie-ului `token` (pentru un **membru** și pentru un **administrator**):

```powershell
curl.exe -s -i -X POST http://localhost:3000/api/auth/login -H "content-type: application/json" `
  -d '{\"organization\":\"alpha\",\"email\":\"ana@alpha.test\",\"password\":\"Parola-Demo-2026!\"}'
# caută linia: Set-Cookie: token=eyJ...; deci TOKEN_ANA = eyJ...
```

## 2. Scanare pasivă a interfeței (neautentificat)

```powershell
mkdir zap-out
docker run --rm --add-host=host.docker.internal:host-gateway -v ${PWD}/zap-out:/zap/wrk:rw -t ghcr.io/zaproxy/zaproxy:stable `
  zap-baseline.py -t http://host.docker.internal:3000 -r baseline.html -J baseline.json
```

## 3. Scanarea API-ului cu sesiune (membru, apoi administrator)

```powershell
docker run --rm --add-host=host.docker.internal:host-gateway -v ${PWD}/zap-out:/zap/wrk:rw -t ghcr.io/zaproxy/zaproxy:stable `
  zap-api-scan.py -t /zap/wrk/openapi.json -f openapi -O http://host.docker.internal:3000 -r api-ana.html -J api-ana.json `
  -z "-config replacer.full_list(0).description=sesiune -config replacer.full_list(0).enabled=true -config replacer.full_list(0).matchtype=REQ_HEADER -config replacer.full_list(0).matchstring=Cookie -config replacer.full_list(0).replacement=token=TOKEN_ANA"
```

Copiază `docs/openapi.json` în `zap-out/` înainte. Repetă cu tokenul administratorului (`api-admin.*`). Pentru scanare activă folosește `zap-full-scan.py` doar pe baza de test.

## 4. Triere

Completează `triage.md` (șablon): pentru fiecare alertă — risc, URL, descriere, verdict (real / fals pozitiv / acceptat), remediere, test de regresie. Alertele așteptate sunt descrise în șablon, ca să știi ce să cauți.

## 5. Remediere și regresie

După fiecare remediere: adaugă/rulează un test în `backend/tests/security.test.js`, apoi rulează din nou scanarea și atașează raportul „după”. Păstrează ambele rapoarte (`before` / `after`).

## 6. Teste manuale de autorizare (obligatorii, nu le înlocuiește ZAP)

Rulate automat în `backend/tests/security.test.js` și `tenant-isolation.test.js`:

- IDOR între utilizatori ai aceleiași organizații: document privat al Anei, accesat de Bogdan pe toate rutele (`SEC: autorizare pe obiect`).
- IDOR între organizații: vezi `docs/packages/ten.md`.
- Escaladare de privilegii: membrul nu poate schimba rolul nici al altora, nici al lui.
- Tokenuri falsificate, expirate, `alg: none`, secret diferit, utilizator inexistent.
