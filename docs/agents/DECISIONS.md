# Decisions — proiect-web2

<!-- graffino-agentic:begin v1 -->
> Constraints the code must obey. Status: `approved` (obey) · `proposed` (do not
> build on it) · `superseded-by <ID>` (kept to explain old code).
> Adding or changing an entry needs the user's OK (AGENTS.md → The gate).
<!-- graffino-agentic:end -->

## Index
- D-001 · 8 Community confirmations for automatic temporary correction approval
- D-002 · Strict boundary: commerce, payments and telemedicine are out of scope
- D-003 · 4-Role hierarchy (ANON, USER, MODERATOR, ADMIN) and server-side RBAC rules
- D-004 · Timezone calculation strictly anchored to Europe/Bucharest
- D-005 · Haversine distance formula with client-side coordinates for sorting
- D-006 · Warm Editorial Minimalist design tokens and semantic status palette
- D-007 · P10 domain scope (Sibiu County, PHARMACY and EMERGENCY_VET) and on-call CSV import format
- D-008 · Moderation, trust thresholds, and conflict resolution for community schedule corrections
- D-009 · Offline caching strategy in Service Worker for catalog and favorites availability

---

## D-001 · 8 Community confirmations for automatic temporary correction approval
- **Status:** approved
- **Confirmed:** 2026-11-19
- **Rule:** Corecțiile de orar raportate de comunitate necesită 8 confirmări de la utilizatori autentificați activi pentru a trece automat în status temporar aprobat (`APPROVED`) până la verificarea și decizia finală a unui moderator sau administrator.
- **Why:** Previne raportările false sau vandalismul menținând în același timp viteza de reacție în timp util dacă o farmacie s-a închis neașteptat.
- **Evidence:** Decis în interviul de cerințe P10 (A3); gestionat în `backend/src/server.js` la `/api/corrections/:id/confirm`.

---

## D-002 · Strict boundary: commerce, payments and telemedicine are out of scope
- **Status:** approved
- **Confirmed:** 2026-11-19
- **Rule:** Comanda online de medicamente, plățile electronice, coșul de cumpărături, telemedicina și chat-ul direct cu personalul medical sunt strict out of scope pentru P10; aplicația este dedicată exclusiv informării de urgență și triajului orarului în timp real.
- **Why:** Delimitarea clară a complexității proiectului academic și alinierea la realitatea operațională (fără integrări bancare și de stocuri farmaceutice).
- **Evidence:** Decis în interviul de cerințe P10 (răspuns la Întrebarea 1).

---

## D-003 · 4-Role hierarchy (ANON, USER, MODERATOR, ADMIN) and server-side RBAC rules
- **Status:** approved
- **Confirmed:** 2026-11-21
- **Rule:** Aplicația implementează o ierarhie strictă cu 4 roluri și control al accesului bazat pe roluri (RBAC) pe server și client:
  1. `ANON` (vizitator neautentificat): acces liber fără cont la căutare, filtrare, vizualizare pe hartă, calcul distanță Haversine și apel direct către unități.
  2. `USER` (utilizator autentificat): include toate permisiunile `ANON` + salvare/ștergere unități la favorite și trimitere sau confirmare (vot) a corecțiilor de orar din comunitate.
  3. `MODERATOR`: include toate permisiunile `USER` + acces la coada de moderare a sesizărilor comunitare de orar (`DS-05` / `ScheduleCorrection`), aprobare (`APPROVED`), respingere (`REJECTED`) și rezolvare a rapoartelor conflictuale (`CONFLICT`). Rutele administrative de import CSV și gestiune facilități sunt restricționate (`403 Forbidden`).
  4. `ADMIN`: include toate permisiunile `MODERATOR` + drepturi depline de administrare: creare, editare și ștergere unități medicale/veterinare (`Facility`) și importul fișierelor CSV lunare pentru rotațiile de gardă (`OnCallRotation`).
  La nivel de backend, middleware-ul `authenticateToken` validează JWT, iar middleware-urile `requireRole(['MODERATOR', 'ADMIN'])` și `requireRole('ADMIN')` impun restricțiile pe rutele protejate.
- **Why:** Respectă cerințele formale din fișa de catalog P10, asigurând acces nocturn fără piedici pentru cetățeni, implicarea comunității cu protecție anti-spam, delegarea moderării sesizărilor către moderatori și rezervarea modificărilor structurale (date facilități, import CSV) exclusiv administratorilor.
- **Evidence:** Definit în fișa de catalog P10 și interviul de cerințe; implementat în middleware-ul RBAC din `backend/src/server.js`, schema Prisma (`Role` enum) și demonstrat în prototipul `docs/design/mocks/full-site-prototype.html`.

---

## D-004 · Timezone calculation strictly anchored to Europe/Bucharest
- **Status:** approved
- **Confirmed:** 2026-11-18
- **Rule:** Calculul statusului unităților (deschis/închis, pauză, de gardă, sărbători) se realizează deterministic exclusiv în fusul orar `Europe/Bucharest`, indiferent de fusul orar al mașinii client sau al serverului containerizat.
- **Why:** Previne erorile critice cauzate de serverele rulate în UTC sau utilizatori care accesează aplicația de pe dispozitive cu alt timezone; garantează consecvența rotațiilor de gardă și a sărbătorilor legale românești.
- **Evidence:** Implementat în `backend/src/status.js` (`getBucharestParts`, `Intl.DateTimeFormat`) și testat prin `backend/tests/status.test.js` (testul 16).

---

## D-005 · Haversine distance formula with client-side coordinates for sorting
- **Status:** approved
- **Confirmed:** 2026-11-18
- **Rule:** Distanța terestră dintre utilizator și fiecare unitate se calculează prin formula Haversine în backend/frontend pe baza coordonatelor GPS `(latitude, longitude)`, iar dacă permisiunea de locație lipsește, se folosește un punct de referință implicit (Sibiu Centru - Piața Mare).
- **Why:** Permite sortarea directă a farmaciilor și clinicilor veterinare de la cea mai apropiată la cea mai depărtată în caz de urgență, fără dependențe externe de geocoding plătite.
- **Evidence:** Implementat în `backend/src/server.js` (`calculateDistanceKm`).

---

## D-006 · Warm Editorial Minimalist design tokens and semantic status palette
- **Status:** approved
- **Confirmed:** 2026-11-21
- **Rule:** Aplicația P10 utilizează exclusiv sistemul de design tokens documentat în `docs/design/DESIGN.md` (estetica caldă Warm Editorial Minimalist, inspirată din Originle): fontul `Plus Jakarta Sans` cu cifre tabulare (`tabular-nums`), paletă de culori pe bază de Warm Alabaster (`#FAF7F4`) în Light Mode și Warm Obsidian (`#141210`) în Dark Mode, carduri generoase cu geometrie rotunjită (`24px`), borduri ultra-fine (`1px solid rgba(226, 218, 208, 0.85)`), umbre difuze calde, accente de teracotă caldă (`#C25E34`) pentru numere de index și micro-labels, carduri pe suprafață cărbune inversată (`#1C1917`) pentru atenționare critică în urgențe, diferențiere cromatică de domeniu (Herbal Teal `#0E7465` pentru `PHARMACY` și Royal Indigo `#5548A8` pentru `EMERGENCY_VET`) și semnalistică pentru cele 5 stări de status (`ON_DUTY` cu pulse dot teracotă, `OPEN`, `CLOSING_SOON`, `CLOSED`, `UNKNOWN`).
- **Why:** Asigură consecvență vizuală, un ton calmant și umanist pentru cetățeni în situații nocturne de alertă, lizibilitate optimă și contrast de accesibilitate WCAG AAA, permițând diferențierea imediată a tipului și disponibilității unităților medicale din județul Sibiu.
- **Evidence:** Decis în interviul de stil și revizuirea vizuală Originle aprobată formal de utilizator la 2026-11-21; documentat în `docs/design/DESIGN.md` și prototipat în `docs/design/mocks/full-site-prototype.html`.

---

## D-007 · P10 domain scope (Sibiu County, PHARMACY and EMERGENCY_VET) and on-call CSV import format
- **Status:** approved
- **Date:** 2026-12-03
- **Confirmed:** 2026-12-03
- **Rule:** Domeniul aplicației P10 este delimitat strict la județul Sibiu (Sibiu, Mediaș, Cisnădie, Șelimbăr, Avrig, Cristian, Șura Mică) și la exact două tipuri de unități (`FacilityType`: `PHARMACY` și `EMERGENCY_VET`), populate din catalogul verificat (`sibiu-facilities.json`, 65 de intrări brute deduplicate în `backend/prisma/seed.js`). Importul lunar al listei oficiale de gardă (`OnCallRotation`, contract `C-004`) utilizează exclusiv formatul CSV standardizat cu antetul `facilityId,name,type,city,startDate,endDate,startHour,endHour,onCallPhone,notes` (acceptând separatori `,`, `;` sau `\t`), procesat idempotent prin `POST /api/rotations/import` cu omiterea duplicatelor și raportarea conflictelor pentru unitățile negăsite.
- **Why:** Păstrează datele reale, verificabile pe teren (`FIELD.md`) pentru arealul județului Sibiu și oferă administratorilor un flux rapid, previzibil și idempotent pentru actualizarea lunară a graficelor oficiale de gardă emise de Colegiul Farmaciștilor și Colegiul Medicilor Veterinari Sibiu.
- **Rejected:** Extinderea la nivel național sau includerea altor tipuri de unități medicale generale/pet-shopuri fără date reale verificate, respectiv importul exclusiv manual ori în formate nestandardizate fără verificare idempotentă.
- **Evidence:** Definit în `DATA.md` (Secțiunea 1 și 2.3), `CONTEXT.md` și `backend/prisma/schema.prisma` (`FacilityType`, `OnCallRotation`); populat prin `sibiu-facilities.json` și `backend/prisma/seed.js`; implementat în `backend/src/server.js` (`/api/rotations/import`) și `frontend/src/components/ds05-admin/AdminPanel.jsx` (`C004_CSV_HEADER`, `handleCsvFileSelect`, `handleExecuteImport`); verificat în `backend/tests/csv-import.test.js`.
- **Source:** user

---

## D-008 · Moderation, trust thresholds, and conflict resolution for community schedule corrections
- **Status:** approved
- **Date:** 2026-12-03
- **Confirmed:** 2026-12-03
- **Rule:** Corecțiile de orar trimise de utilizatorii autentificați (`ScheduleCorrection`, `C-003`) urmează un flux combinat de încredere comunitară și moderare umană:
  1. Propunerile identice pe aceeași unitate incrementează contorul `confirmations` și pot fi aprobate temporar automat doar în absența conflictelor (`!hasOtherConflict` / `status !== 'CONFLICT'`), cu pragul de 4 confirmări pentru închideri temporare/pauze (`isClosedOverride: true`) și 8 confirmări pentru modificări generale de orar (completare la `D-001`, implementată prin `shouldAutoApproveCorrection`).
  2. Dacă pentru aceeași unitate există deja o propunere activă (`PENDING` sau `CONFLICT`) cu valori diferite, sistemul marchează atât sesizările `PENDING` existente, cât și noua propunere cu statusul `CONFLICT` și blochează auto-aprobarea comunitară până la decizia unui moderator.
  3. Doar rolurile `MODERATOR` și `ADMIN` (`requireRole('ADMIN', 'MODERATOR')`, conform `D-003`) pot accesa coada de moderare (`GET /api/moderation/corrections`, care listează intrările `PENDING` și `CONFLICT`) și pot emite decizia finală `APPROVED` sau `REJECTED` prin `PATCH /api/moderation/corrections/:id` și `PATCH /api/corrections/:id/status`, înregistrând `reviewedById` și actualizând `facility.lastVerifiedAt` la aprobare.
- **Why:** Previne manipularea orarului în caz de raportări contradictorii sau spam coordonat (blocând auto-aprobarea când există conflict) și asigură trasabilitate completă prin validarea finală a unui moderator sau administrator.
- **Rejected:** Auto-aprobarea pe baza celui mai mare număr de voturi atunci când există sesizări conflictuale pe aceeași unitate, ori acordarea dreptului de moderare utilizatorilor `USER` sau restrângerea moderării exclusiv la `ADMIN`.
- **Evidence:** Implementat în `backend/prisma/schema.prisma` (`CorrectionStatus`, `ScheduleCorrection`, `ReportConfirmation`), `backend/src/server.js` (`handleCreateCorrection`, `/api/corrections/:id/confirm`, `/api/moderation/corrections`, `/api/corrections/:id/status`) și `backend/src/status.js` (`shouldAutoApproveCorrection`); interfața în `frontend/src/components/ds06-sesizari/SesizariView.jsx` și `frontend/src/components/ds05-admin/AdminPanel.jsx`; testat în `backend/tests/rbac.test.js` și `backend/tests/status.test.js`.
- **Source:** user

---

## D-009 · Offline caching strategy in Service Worker for catalog and favorites availability
- **Status:** approved
- **Date:** 2026-12-03
- **Confirmed:** 2026-12-03
- **Rule:** Disponibilitatea aplicației fără conexiune la internet (scenarii de urgență nocturnă fără semnal) este asigurată printr-o strategie hibridă în Service Worker (`frontend/public/sw.js`, cache `p10-sibiu-cache-v2`) combinată cu persistența datelor în `localStorage`:
  1. La `install`, Service Worker-ul pre-cache-uiește shell-ul static (`STATIC_ASSETS`: `/`, `/index.html`, `/manifest.json`, `/manifest.webmanifest`, `/favicon.svg`, `/icons.svg`) cu `skipWaiting()`, iar la `activate` șterge versiunile vechi de cache și apelează `clients.claim()`.
  2. Cererile de navigare SPA (`req.mode === 'navigate'`) folosesc **Network-First** cu actualizare în cache pe HTTP 200 și fallback la ruta din cache sau `/index.html` / `/`.
  3. Apelurile `GET /api/facilities*` folosesc **Network-First** cu salvarea răspunsului HTTP 200 în `CACHE_NAME` și fallback la `caches.match(req)` offline, completat în client (`frontend/src/services/api.js`) de cache-ul în memorie și `localStorage` (`cached_facilities`, `local_favorites`) pentru păstrarea catalogului și a unităților favorite (`DS-04`).
  4. Resursele statice (JS, CSS, SVG, fonturi) folosesc **Stale-While-Revalidate** (livrare imediată din cache cu reîmprospătare în fundal).
- **Why:** Oferă date proaspete de gardă și status atunci când există conexiune (evitând informații medicale expirate prin Cache-First pe API), garantând totodată accesul instantaneu la catalog, numere de telefon, detalii și favorite atunci când utilizatorul devine offline.
- **Rejected:** Strategia Cache-First pentru endpoint-urile `/api/facilities` (care ar servi orare/gărzi învechite când dispozitivul este online) sau funcționarea strict online fără Service Worker și fallback local pentru favorite.
- **Evidence:** Implementat în `frontend/public/sw.js`, înregistrat în `frontend/src/main.jsx` și configurat cu `frontend/public/manifest.json`; fallback-ul de date offline și alertele UI sunt implementate în `frontend/src/services/api.js` (`getFacilities`, `getFacilityById`, `getFavorites`), `frontend/src/App.jsx` și `frontend/src/components/ds04-favorites/FavoritesView.jsx`.
- **Source:** user
