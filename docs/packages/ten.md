# Dovezi pentru pachetul TEN

## Rulare

```powershell
cd backend
node --test tests/tenant-isolation.test.js
```

## Matricea testelor negative (3 organizații × utilizator admin și membru)

| Canal | Test | Rezultat așteptat |
| --- | --- | --- |
| Citire | parcurgerea tuturor id-urilor de document (admin al fiecărei organizații) | `200` doar pentru documentele propriei organizații, `404` pentru restul |
| Citire | listă `GET /documents?limit=100` | niciun id din altă organizație |
| Căutare | `q=secret-<altă organizație>` (marcajul din conținutul documentelor seed) | `total = 0`; `q=secret-<propria organizație>` găsește documente |
| Descărcare | `GET /documents/:id/versions/1/download` pe 10 documente străine / atacator | `404` |
| Export | JSON și CSV | doar proprietari `@<org>.test` și titluri ale organizației |
| Scriere | `PUT`, `DELETE`, `transition`, `versions`, `scan`, `shares` pe documente străine | `404`; documentele nu s-au modificat (verificat în baza de date) |
| Foldere / membri / partajări | PUT/DELETE pe folder străin; `parentId`/`folderId` străin; `PATCH`/`DELETE` pe membru străin; partajare cu un `userId` străin | `404`, nicio modificare |
| Mass assignment | `organizationId`, `id`, `ownerId`, `status` în corp | ignorate |
| Baza de date | `UPDATE`/`INSERT` care leagă organizații | respinse de declanșatoare (`tenant_violation`, `tenant_immutable`) |
| Sesiune | cont șters / rol schimbat | efect imediat |

## Verificare prin mutație (dovadă că testele prind scurgeri)

Rezultate obținute prin modificarea temporară a codului, apoi restaurare (toate cele 77 de teste trec din nou după restaurare):

| Defect introdus | Teste picate |
| --- | --- |
| `scopeOptions` nu mai adaugă `organizationId` (stratul 2) | 6 din 9 teste TEN |
| `visibleDocumentFilter` returnează `null` și pentru membri (stratul de acces pe document) | 5 teste (permisiuni, listare, IDOR) |
| declanșatoarele nu se mai instalează (stratul 3) | testul declanșatoarelor |

Testele „mass assignment” și „declanșatoare” rămân verzi în primul scenariu, pentru că verifică alte straturi independente.

## Limite

Vezi secțiunea „Limite” din `docs/adr/ADR-001-tenant-isolation.md`.
