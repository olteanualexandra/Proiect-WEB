# Capacitate (test de încărcare de bază)

## Model de trafic și date

- **Date:** 3 organizații × 400 documente = 1.200 de documente sintetice (≈ 2.400 de versiuni), generate reproductibil (`npm run db:init`, generator cu seed fix).
- **Utilizatori:** 4 conturi din organizația `alpha`, autentificați o singură dată (cookie reutilizat), model închis: fiecare utilizator virtual trimite cererea următoare imediat ce primește răspunsul.
- **Mix de operații:** 45% listă paginată (20 / pagină), 25% căutare text, 15% listă filtrată (stare + etichetă), 10% detaliu document, 5% foldere. Fiecare utilizator cere doar documente pe care are voie să le vadă.
- **Obiectiv de serviciu:** p95 ≤ 300 ms, erori < 1%.
- **Nivele:** 10, 30, 50 și 100 de utilizatori virtuali, 10 s fiecare, după 5 s de încălzire. Script: `backend/loadtest/run.js` (`npm run load`). Date brute: `docs/capacity-results.json`.

## Mediu (obligatoriu de descris)

Container cloud cu 2 vCPU (Intel Xeon 2,1 GHz), 7,8 GB RAM, Linux x64, Node.js 22.23.5, SQLite într-un fișier local (mod WAL), bcrypt cu cost 10. **Serverul și generatorul de sarcină rulează pe aceeași mașină**, deci concurează pentru cele 2 nuclee. Nu compara aceste cifre cu ale altor calculatoare.

## Rezultate

| Utilizatori virtuali | Cereri/s | p50 (ms) | p95 (ms) | p99 (ms) | Erori | CPU server* | RAM server (max) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 185,3 | 51,4 | 90,1 | 108,1 | 0% | 91,7% | 166 MB |
| 30 | 189,5 | 152,8 | 269,4 | 323,6 | 0% | 95,2% | 168 MB |
| 50 | 194,4 | 251,9 | 432,8 | 490,6 | 0% | 96,9% | 185 MB |
| 100 | 193 | 516,9 | 896,3 | 984,8 | 0% | 98,1% | 194 MB |

\* `ps -o %cpu` raportează media de la pornirea procesului, nu valoarea instantanee; subestimează utilizarea în timpul testului, dar arată că un singur nucleu este aproape saturat.

Latență (p50 / p95, ms) pe operație:

| Operație | 10 | 30 | 50 | 100 |
|---|---:|---:|---:|---:|
| listă | 49,1 / 73,6 | 148,8 / 204,1 | 246,2 / 324,5 | 504,9 / 614,5 |
| căutare | 50,6 / 76,9 | 153 / 208,4 | 249,4 / 318,7 | 505,7 / 616 |
| listă filtrată | 48,6 / 70,8 | 148,1 / 209,9 | 245,1 / 312,8 | 500,3 / 616,7 |
| detaliu | 85,3 / 112,3 | 267,8 / 344,1 | 431,9 / 504,6 | 895,6 / 992,5 |
| foldere | 35,3 / 55,2 | 104,4 / 145,9 | 173,4 / 213 | 351,1 / 425,1 |

## Interpretare

- Debitul rămâne ≈ 190 cereri/s la orice nivel, iar latența crește proporțional cu numărul de utilizatori (legea lui Little: 10 / 0,0514 s ≈ 195 cereri/s). Sistemul este deci **saturat deja la 10 utilizatori virtuali**: cererile stau la coadă, nu se execută mai repede.
- **Blocaj probabil:** costul fix pe cerere (≈ 5 ms de procesor în procesul Node) — autentificarea face o interogare (`User` + `Organization`) la fiecare cerere, apoi ruta face cel puțin una, iar Sequelize construiește instanțe de model. Dovezi: lista, căutarea și lista filtrată au aceeași latență (căutarea în conținut pe 400 de documente nu contează la acest volum); chiar și `foldere` (o singură interogare simplă) costă ≈ 32 ms la 10 utilizatori; `detaliu` (≈ 6 interogări) costă de ≈ 1,7 ori mai mult. Este o ipoteză bazată pe aceste măsurători, **nu** pe profilare; pentru confirmare rulează `node --cpu-prof`.
- **Capacitate susținută față de obiectiv (p95 ≤ 300 ms):** ≈ **30 de utilizatori concurenți** (p95 = 269 ms la 30; 433 ms la 50), la ≈ 190 cereri/s. Dacă un utilizator real face o acțiune la fiecare ≈ 5 s, relația N ≈ λ·(R + Z) dă teoretic ≈ 190 · (0,15 + 5) ≈ 980 de utilizatori activi. Estimarea este teoretică, nemăsurată.
- Nicio cerere nu a eșuat (0% erori) nici la 100 de utilizatori: serverul degradează latența, nu corectitudinea.

## Limite ale măsurătorii

Volum mic (1.200 de documente), fără operații de scriere în mix (scrierile sunt serializate de o coadă în proces, vezi architecture.md, și testate separat: 40 de creări paralele în < 8 s), fără furtună de autentificări (bcrypt cost 10 ≈ 60–100 ms procesor pe login), un singur proces Node, generator și server pe aceeași mașină, 10 s pe nivel (fără repetare pentru varianță).
