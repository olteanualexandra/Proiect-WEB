# Cerințe

## Actori și roluri

| Actor | Poate |
| --- | --- |
| Membru (`member`) | Se autentifică în organizația lui; creează documente și foldere; vede documentele „Toată organizația”, pe ale lui și pe cele partajate cu el; își trimite documentele la revizuire; partajează documentele proprii. |
| Administrator (`admin`) | Tot ce poate un membru, plus: vede toate documentele organizației; aprobă, arhivează, restaurează; gestionează membri și roluri; redenumește organizația; redenumește/șterge foldere. |

Un utilizator aparține unei singure organizații. Nu există utilizator cu drepturi peste mai multe organizații (extensia opțională de partajare între organizații nu este implementată).

## Fluxuri utilizator cu criterii de acceptare

**F1. Încărcarea unui document și a versiunilor lui**
- Dat fiind un membru autentificat, când creează un document cu fișier text, atunci documentul apare în `draft`, cu versiunea 1 scanată (`clean`).
- Când adaugă o versiune nouă cât timp documentul e `draft`, atunci versiunea primește numărul următor, iar versiunile vechi rămân descărcabile.
- Când documentul nu mai e `draft`, atunci adăugarea de versiuni și modificarea metadatelor primesc `409`.
- Un fișier infectat sau nescanat nu poate fi descărcat (`423`).

**F2. Revizuire și aprobare**
- Membrul (proprietar/editor) trimite documentul la revizuire; doar un administrator îl aprobă.
- Aprobarea este refuzată dacă versiunea curentă nu e `clean`.
- Aceeași tranziție cerută de două ori sau simultan reușește o singură dată.

**F3. Căutare și partajare în organizație**
- Un document `private` este vizibil doar proprietarului, adminilor și celor cu care e partajat (citire sau editare).
- Căutarea (titlu, descriere, etichete, conținut curent) întoarce doar documente vizibile utilizatorului, doar din organizația lui.
- Revocarea unei partajări are efect imediat.

**F4. Administrarea organizației**
- Adminul adaugă/șterge membri și schimbă roluri; schimbarea are efect fără re-autentificare.
- Organizația păstrează cel puțin un administrator; un membru care deține documente nu poate fi șters.

**F5. Export**
- Orice utilizator exportă (JSON/CSV) documentele pe care le poate vedea; celulele CSV care încep cu `= + - @` sunt neutralizate.

## Invarianți critici (impuși pe server/baza de date)

1. Nicio cerere nu atinge date ale altei organizații prin API, căutare, descărcare sau export (TEN).
2. O versiune, un folder, o partajare sau un proprietar nu pot lega rânduri din organizații diferite; `organizationId` nu se schimbă niciodată (declanșatoare SQLite).
3. Un document nu este aprobat fără o versiune curentă curată; tranzițiile respectă mașina de stări.
4. Parolele sunt păstrate doar ca hash bcrypt.
5. Rolul și organizația se citesc din baza de date la fiecare cerere.

## Cerințe nefuncționale

- Obiectiv de serviciu: p95 ≤ 300 ms și erori < 1% pentru mixul de operații din `docs/capacity.md`.
- Interfață responsivă (verificat la 390 px lățime: fără scroll orizontal al paginii).
