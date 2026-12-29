# Colecția Postman

1. În `backend/.env` trebuie să existe `ALLOW_DB_SYNC=true` (este în `.env.example`), apoi `npm run dev`.
2. În Postman: *Import* → `Documente_Multi_Tenant_API.postman_collection.json`.
3. Rulează în ordine folderul **1. Sistem**: *Sync baza de date* și apoi *Sync + date demo*.
4. Folderul **2. Autentificare** → *Login*. Postman păstrează singur cookie-ul `token` (HttpOnly).
5. Variabilele `documentId`, `folderId`, `memberId`, `versionNo` se completează automat după cererile POST.
6. Poți rula toată colecția (*Run collection*); verificările de status sunt incluse. Folderul **10. SYNC RESET** șterge toată baza: dezactivează-l dacă nu vrei asta.

Conturi demo: organizația `alpha`, `admin@alpha.test`, parola `Parola-Demo-2026!` (la fel pentru `beta` și `gamma`).
