# Arhitectură

```text
Browser (React SPA, MUI, axios)
   │  cookie HttpOnly "token" (same-origin; fără CORS)
   ▼
Express 4  ── helmet ── cookie-parser ── express.json(2mb) ── cerere JSON obligatorie (anti-CSRF)
   ├─ /api/auth/*            login (rate limit), logout, me, change-password
   ├─ authenticate           token → utilizator + organizație din baza de date → req.tenant
   ├─ /api/organization, /members, /folders, /documents, /export
   └─ static + fallback SPA  (doar pentru GET de pagini fără extensie care acceptă HTML)
        │
        ▼
   repo/tenantScope.js  — singurul acces la tabelele cu date de organizație (adaugă organizationId)
   repo/access.js       — cine vede / editează / administrează un document
   repo/workflow.js     — mașina de stări a documentelor
   services/scanner.js  — simulator de scanare cu timeout + retry/backoff
        │
        ▼
   Sequelize 6 → SQLite (fișier)   + declanșatoare tenant_* (apărare în adâncime)
```

## Straturi de apărare pentru izolarea organizațiilor (TEN)

1. **Identitate din server:** organizația vine din baza de date, pe baza tokenului, niciodată din URL sau din corpul cererii.
2. **Filtrare centralizată:** rutele primesc doar `req.tenant.<Model>`, un obiect înghețat care adaugă `organizationId` la fiecare `find/count/update/destroy` și îl impune la `create`.
3. **Nu dezvăluim existența:** obiectele din altă organizație primesc același `404` ca cele inexistente.
4. **Constrângeri în baza de date:** declanșatoare `BEFORE INSERT/UPDATE` refuză legături între organizații și schimbarea `organizationId`.
5. **Teste negative** pentru citire, scriere, căutare, export și descărcare, plus verificarea că aceste teste chiar pică dacă un strat este stricat (`docs/packages/ten.md`).

## Decizii de proiectare

- Un utilizator = o organizație; emailul este unic doar în organizație, deci login-ul cere codul organizației și nu dezvăluie conturi din alte organizații.
- Conținutul fișierelor este text stocat în baza de date (cel mult 1.000.000 de caractere): evită riscurile încărcării de fișiere binare (căi, tipuri) într-un proiect de seminar. Limită documentată în `docs/testing.md`.
- Descărcarea se face cu `Content-Disposition: attachment`, `nosniff` și `Content-Security-Policy: sandbox`, ca un document HTML încărcat să nu se execute.
- **Scrieri serializate (SQLite):** SQLite permite un singur scriitor. Fără coordonare, 30 de scrieri simultane depășeau 10 s (blocări `SQLITE_BUSY`). Soluția: baza rulează în mod WAL (`PRAGMA journal_mode = WAL`), iar `src/repo/writeQueue.js` execută cererile de scriere (POST/PUT/PATCH/DELETE) una câte una, în proces; citirile nu așteaptă. Cererile abandonate de client sunt sărite. Limită: funcționează doar cu **un singur proces** Node; pentru mai multe procese trebuie un SGBD client-server (de ex. PostgreSQL). Acoperit de teste (40 de creări paralele, 10 versiuni concurente, scrieri mixte între organizații).
- **`POST /api/sync` (doar dezvoltare):** ruta din seminarii, folosită din Postman, este montată doar cu `ALLOW_DB_SYNC=true` în afara producției și acceptă numai cereri de pe localhost; în rest răspunde 404. `force=true` dezactivează temporar cheile externe (`database.reset()`), deoarece ele sunt `RESTRICT`. Testele din `tests/sync.test.js` verifică dezactivarea implicită, reinstalarea garzilor de tenant și reactivarea cheilor externe.
