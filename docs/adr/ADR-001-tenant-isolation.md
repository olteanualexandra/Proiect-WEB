# ADR-001 — Izolarea datelor între organizații (pachetul TEN)

**Stare:** acceptat

## Problemă

Mai multe organizații folosesc același serviciu și aceleași tabele. Un singur `WHERE` uitat într-o rută (listă, căutare, export, descărcare) ar expune documentele altei organizații. Invariantul temei: nicio dată nu trece între organizații, prin niciun canal.

## Alternative

| Variantă | Avantaje | Dezavantaje |
| --- | --- | --- |
| A. Bază de date (fișier SQLite) separată pe organizație | Izolare fizică; imposibil de amestecat | Migrări și seed per organizație; conexiuni multiple; căutare/raportare globală dificilă; număr mare de fișiere deschise |
| B. Coloană `organizationId` + `WHERE` scris manual în fiecare rută | Simplu | Fiecare rută nouă este un risc; erorile sunt invizibile până la un test |
| C. Coloană `organizationId` + filtrare **centralizată** + constrângeri în baza de date + teste negative | Un singur punct de control; apărare în adâncime; potrivit pentru SQLite | Disciplină: rutele trebuie să folosească doar `req.tenant.*` |
| D. Politici de acces la nivel de rând (Row-Level Security) | Impus de SGBD | SQLite nu are RLS; ar cere mutarea pe PostgreSQL |

## Decizie

Varianta **C**, în patru straturi:

1. `authenticate` determină organizația din baza de date (nu din cerere) și creează `req.tenant = forTenant(models, organizationId)`.
2. `repo/tenantScope.js` expune pentru fiecare model tenant un obiect înghețat cu `findAll/findOne/findByPk/findAndCountAll/count/create/bulkCreate/update/destroy`; fiecare metodă adaugă `organizationId = <sesiune>` (în `Op.and`, deci nu poate fi suprascris), iar `create`/`update` elimină `id` și `organizationId` din valorile primite de la client.
3. `entities/tenantGuards.js` instalează declanșatoare SQLite: o legătură (`Folder.parentId`, `Document.folderId|ownerId`, `DocumentVersion.documentId|createdById`, `DocumentShare.documentId|userId`) către un rând din altă organizație este refuzată (`tenant_violation`), iar schimbarea `organizationId` este refuzată (`tenant_immutable`).
4. Un obiect din altă organizație primește `404`, identic cu unul inexistent.

Emailul de utilizator este unic doar în interiorul organizației, iar login-ul cere codul organizației: un administrator nu poate afla dacă un email există în altă organizație.

## Experimente și teste

- `backend/tests/tenant-isolation.test.js` (9 teste): parcurge **toate** id-urile de document ca administrator al fiecărei organizații; încearcă toate endpointurile de citire/scriere/ștergere/tranziție/versiune/descărcare/scanare/partajare pe documente străine; verifică liste, căutare cu marcajele `secret-<org>`, exporturi JSON și CSV, foldere, membri, partajări; mass assignment; declanșatoarele, cu SQL direct; refolosirea sesiunii după ștergerea contului.
- **Verificare prin mutație** (rezultate în `docs/packages/ten.md`): cu stratul 2 stricat pică 6 din 9 teste; cu stratul 3 dezactivat pică testul declanșatoarelor; cu filtrul de acces la documente stricat pică 5 teste de permisiuni/IDOR.

## Limite

- Rutele pot ocoli stratul 2 dacă folosesc direct `models.X` în loc de `req.tenant.X`. Aplicația scrisă acum nu face asta decât pentru `Organization`, `User` la autentificare (filtrat explicit pe organizație) și `include`-uri de lectură. Revizuirea codului trebuie să verifice acest lucru; declanșatoarele opresc doar scrierile, nu citirile.
- `include`-urile (ex. proprietarul unui document) nu primesc filtru propriu, deoarece declanșatoarele garantează că părintele și copilul sunt în aceeași organizație.
- Izolarea nu protejează împotriva unui administrator de bază de date, a copiilor de siguranță sau a unui fișier SQLite copiat. Datele nu sunt criptate la repaus.
- Performanța: orice interogare poartă un predicat în plus pe `organizationId`; indexurile compuse pornesc cu `organizationId`.
