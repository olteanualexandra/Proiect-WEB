# API documente multi-tenant

Backend REST cu Node.js 22+, Express 4, Sequelize 6 și SQLite, în stilul seminariilor 6 și 9
(`entities/`, `routers/`, `repo/`, `asyncHandler`, `HttpError`, validare manuală, tratarea centralizată a erorilor).

## Instalare și pornire

```powershell
npm install
Copy-Item .env.example .env
npm run db:init           # tabele + declanșatoare de izolare + seed (400 documente / organizație)
npm run dev
```

`POST /api/sync` (ca la seminarii, pentru Postman) există, dar **doar în dezvoltare**: ruta se montează numai când `ALLOW_DB_SYNC=true` și `NODE_ENV` nu este `production`, iar cererea trebuie să vină de pe localhost; altfel răspunde 404. Un endpoint public care poate crea sau șterge schema ar fi o vulnerabilitate, de aceea nu este activ implicit și nu apare în `openapi.json`.

| Cerere | Efect |
|---|---|
| `POST /api/sync` | creează tabelele și declanșatoarele lipsă; nu șterge date |
| `POST /api/sync?seed=true&docsPerOrg=40` | în plus adaugă datele demo (alpha, beta, gamma), doar dacă baza este goală |
| `POST /api/sync?force=true&seed=true` | **șterge tot** și recreează baza (doar pentru dezvoltare) |

Alternativa din linia de comandă rămâne `npm run db:init`. Serverul creează oricum tabelele lipsă la pornire (`sequelize.sync()` fără `force`/`alter`).

## Model de date

- `Organization` (1) — (N) `User`, `Folder`, `Document`, `DocumentVersion`, `DocumentShare`. Toate tabelele de date au `organizationId`.
- `User`: email unic **per organizație**; rol `admin` sau `member`; hash bcrypt (nu iese din model decât explicit).
- `Folder`: ierarhie (`parentId`), nume unic în același loc.
- `Document`: stare `draft → in_review → approved → archived`, vizibilitate `private`/`organization`, etichete, proprietar.
- `DocumentVersion`: număr unic per document, conținut text, checksum SHA-256, rezultat scanare (`pending|clean|infected|failed`).
- `DocumentShare`: partajare în aceeași organizație, cu permisiune `read` sau `edit`.

## Autentificare

`POST /api/auth/login` cu `{ organization, email, password }` setează cookie-ul `token` (JWT, `HttpOnly`, `SameSite=Strict`, `Secure` în producție, 8 ore). La fiecare cerere, utilizatorul, rolul și organizația sunt citite din baza de date, deci schimbările de rol și ștergerea contului au efect imediat.

## Endpointuri

Toate sub `/api`. Rutele, mai puțin `health` și `auth/login|logout`, cer sesiune. Contract complet: `docs/openapi.json`.

| Metodă | Rută | Acțiune | Cine |
| --- | --- | --- | --- |
| GET | `/health` | Verifică serverul și baza | oricine |
| POST | `/auth/login` | Autentificare | oricine (limitat la 20 de eșecuri / 15 min) |
| POST | `/auth/logout` | Șterge cookie-ul | oricine |
| GET | `/auth/me` | Sesiunea curentă | autentificat |
| POST | `/auth/change-password` | Schimbă parola proprie | autentificat |
| GET | `/organization` | Organizația proprie | autentificat |
| PUT | `/organization` | Redenumește organizația | admin |
| GET | `/members` | Membrii organizației | autentificat |
| POST | `/members` | Adaugă membru | admin |
| PATCH | `/members/:id` | Schimbă rol/nume | admin |
| DELETE | `/members/:id` | Șterge membru (nu ultimul admin, nu proprietar de documente) | admin |
| GET | `/folders` | Folderele organizației | autentificat |
| POST | `/folders` | Creează folder | autentificat |
| PUT | `/folders/:id` | Redenumește / mută (fără cicluri) | admin |
| DELETE | `/folders/:id` | Șterge folder gol | admin |
| GET | `/documents` | Listă cu filtre, căutare, sortare, paginare | autentificat (doar documentele vizibile) |
| POST | `/documents` | Creează document + versiunea 1 (scanată) | autentificat |
| GET | `/documents/:id` | Detaliu cu versiuni, permisiuni, stări permise | cine are drept de citire |
| PUT | `/documents/:id` | Modifică metadate (doar `draft`) | editor / proprietar / admin |
| DELETE | `/documents/:id` | Șterge documentul | proprietar / admin |
| POST | `/documents/:id/transition` | Schimbă starea `{ "to": "..." }` | vezi tabelul de mai jos |
| POST | `/documents/:id/versions` | Adaugă versiune (doar `draft`) | editor / proprietar / admin |
| POST | `/documents/:id/versions/:no/scan` | Re-scanează | editor / proprietar / admin |
| GET | `/documents/:id/versions/:no/download` | Descarcă (doar dacă scanarea e `clean`) | cine are drept de citire |
| GET/PUT | `/documents/:id/shares` | Vezi / înlocuiește partajările | proprietar / admin |
| GET | `/export/documents?format=json\|csv` | Export al documentelor vizibile | autentificat |

Răspuns de eroare: `{ "error": "mesaj" }` (+ `details` la validare). Un document din altă organizație sau privat și nepartajat primește același `404` ca unul inexistent.

### Filtrare, paginare, sortare

`GET /api/documents?q=&status=&tag=&folderId=&ownerId=&visibility=&page=&limit=&sortBy=&sortOrder=`

- `q` caută (fără diferență între litere mari/mici, doar ASCII) în titlu, descriere, etichete, numele fișierului și conținutul **versiunii curente**; `%` și `_` sunt text obișnuit.
- `page` (implicit 1), `limit` (implicit 10, maxim 100), `sortBy` ∈ `title|status|updatedAt|createdAt`, `sortOrder` ∈ `ASC|DESC`. Răspuns: `data` + `pagination { page, limit, total, totalPages }`.

### Tranziții de stare

| Din | În | Cine |
| --- | --- | --- |
| `draft` | `in_review` | proprietar, editor, admin |
| `draft` | `archived` | admin |
| `in_review` | `approved` | admin (cu versiune curentă scanată `clean`) |
| `in_review` | `draft` | proprietar, editor, admin |
| `approved` | `archived` | admin |
| `archived` | `draft` | admin |

Orice altă combinație dă `409`; lipsa dreptului dă `403`. Actualizarea este condiționată de starea anterioară, deci două cereri simultane nu pot aplica aceeași tranziție de două ori.

### Scanarea (integrare externă simulată)

`src/services/scanner.js` simulează un serviciu antivirus cu timeout, reîncercări cu backoff exponențial doar pentru erori temporare și rezultate deterministe. Marcaje în conținut: `EICAR` (infectat), `[[scan:flaky]]` (503 de două ori, apoi curat), `[[scan:down]]` (mereu 503), `[[scan:timeout]]` (nu răspunde), `[[scan:reject]]` (eroare permanentă).
