# SUBMISSION · P10 · Zidu Andreea Maria
- Live URL: https://proiect-web2-1.onrender.com (frontend)
- Backend API URL: https://proiect-web2.onrender.com/api
- Repo: https://github.com/AndreeaZiduu/proiect-web2
- Conturi de test: user@sibiu.ro / Parola123! · moderator@sibiu.ro / Parola123! · admin@sibiu.ro / admin123
- Rulare locală: docker compose up -d (vezi README.md)
- Comanda de teste: npm test --prefix backend
- Date reale / teren: 10 unități verificate în Sibiu (FIELD.md)

---

## Descriere & Scop
<!-- TODO: Adaugă o descriere scurtă a aplicației și a problemei rezolvate (vezi README.md / SPEC.md). -->

## Funcționalități implementate & Fluxuri de test
<!-- TODO: Listează funcționalitățile principale și pașii de testare pe roluri (ANON, USER, MODERATOR, ADMIN). -->

## Arhitectură & Stack tehnic
<!-- TODO: Rezumat backend, frontend, bază de date, Status Engine și PWA / offline. -->
- Variabilă de mediu frontend: `VITE_API_BASE_URL` (exemplu: `https://proiect-web2.onrender.com/api`, conform `frontend/src/services/api.js`)

## Verificare, Teste & Date din teren
<!-- TODO: Adaugă rezultatele rulării testelor (`npm test --prefix backend`), build/lint și rezumatul verificărilor din `FIELD.md`. -->

## Limitări cunoscute & Out of Scope
<!-- TODO: Menționează limitele explicite ale proiectului (ex. fără comenzi online/plăți/stocuri live) și eventuale limitări cunoscute. -->

## Capturi de ecran / Demo (opțional)
<!-- TODO: Adaugă linkuri sau capturi de ecran relevante pentru prezentare. -->

## Self-check Definition of Done

| Item DoD | Status | Dovadă |
| :--- | :--- | :--- |
| Lista reală de unități | OK | `sibiu-facilities.json` (65 intrări brute), deduplicate la 63 unități unice din județul Sibiu prin `deduplicateFacilityCatalog` în `backend/prisma/seed.js` (verificat în `backend/tests/seed-deduplication.test.js`) |
| Verificare pe teren a minim 10 unități | OK | `FIELD.md` — Secțiunea 2 (Observațiile 1–10 verificate pe teren și telefonic în Sibiu, inclusiv corectările Catena / fostă Adefarm Plus din Observațiile 1 și 8) |
| Geocodate | OK | Câmpurile `latitude` / `longitude` pe `Facility` și `GeocodeCache` în `backend/prisma/schema.prisma`, populate în `backend/prisma/seed.js` (plus `geocodeAddress` în `backend/src/geocode.js`), afișate ca markere Leaflet în `frontend/src/components/ds01-explorer/SibiuMap.jsx` |
| Program pe zile, telefon și servicii | OK | Modelele `RegularSchedule`, `FacilityService` și câmpul `Facility.phone` în `backend/prisma/schema.prisma`, returnate de `GET /api/facilities/:id` (`backend/src/server.js`) și afișate în `frontend/src/components/ds02-details/FacilityDetailModal.jsx` |
| Hartă și navigare către unitate | OK | Harta Leaflet și rutarea OSRM (`api.getOsrmRoute` în `frontend/src/services/api.js`) în `frontend/src/components/ds01-explorer/SibiuMap.jsx`, plus link-uri externe Google Maps / Waze în `SibiuMap.jsx` și `frontend/src/components/ds02-details/FacilityDetailModal.jsx` |
| Rotația de gardă | OK | Modelul `OnCallRotation` (`backend/prisma/schema.prisma`), logica din `backend/src/status.js`, rutele `POST /api/rotations/import` și `POST /api/admin/on-call/import` (`backend/src/server.js`), importul din `frontend/src/components/ds05-admin/AdminPanel.jsx` și filtrul „De Gardă” (`filterOnCall`) în `frontend/src/components/ds01-explorer/ExplorerView.jsx` |
| Sesizări de la utilizatori | OK | Modelele `ScheduleCorrection` și `ReportConfirmation` (`backend/prisma/schema.prisma`), rutele `POST /api/corrections`, `POST /api/facilities/:id/corrections`, `POST /api/corrections/:id/confirm` și `GET/PATCH /api/moderation/corrections` (`backend/src/server.js`), plus UI-ul din `frontend/src/components/ds06-sesizari/SesizariView.jsx` și `frontend/src/components/ds05-admin/AdminPanel.jsx` |
| Favorite | OK | Modelul `Favorite` (`backend/prisma/schema.prisma`), rutele `GET /api/favorites` și `POST /api/favorites/:facilityId` (`backend/src/server.js`) și interfața `frontend/src/components/ds04-favorites/FavoritesView.jsx` |
| Căutare după filtre | OK | Filtrare server-side în `GET /api/facilities` (`backend/src/server.js`: `q`, `type`, `city`, `openNow`, `onCall`/`onDuty`, `lat`/`lng`) și client-side în `frontend/src/components/ds01-explorer/ExplorerView.jsx` (nume, stradă, serviciu/medicament, tip unitate, localitate, „Deschis Acum”, „De Gardă”) |
| 4 roluri | OK | `enum Role` (`USER`, `MODERATOR`, `ADMIN`) în `backend/prisma/schema.prisma` + `ANON` în `frontend/src/context/AuthContext.jsx` / `frontend/src/components/auth/AuthWelcomeScreen.jsx`, middleware-ul `authenticateToken` și `requireRole` (`backend/src/server.js`, `backend/tests/rbac.test.js`) și conturile din `backend/prisma/seed.js` / `SUBMISSION.md` |
| Service Worker | OK | `frontend/public/sw.js` și înregistrarea `navigator.serviceWorker.register('/sw.js')` în `frontend/src/main.jsx` pentru acces offline |
| Importul listei de gardă | OK | Endpoint-urile `POST /api/rotations/import` și `POST /api/admin/on-call/import` (`backend/src/server.js`, testate în `backend/tests/csv-import.test.js`), `api.importRotations` (`frontend/src/services/api.js`) și interfața admin de import/preview CSV din `frontend/src/components/ds05-admin/AdminPanel.jsx` |

## Ce nu am terminat și de ce

- **Notificări Web Push (VAPID) pentru schimbarea turei de gardă:** Aplicația folosește momentan Service Worker-ul (`frontend/public/sw.js`) exclusiv pentru caching și acces offline, fără abonare Push API (`push` listener) sau gestionare de chei VAPID pe backend (`backend/package.json` nu include `web-push`). În schimb, modificările de program pentru unitățile favorite sunt semnalate direct în interfață prin `GET /api/favorites` (`getFavoriteScheduleNotification` în `backend/src/server.js`) și `FavoritesView.jsx`. Implementarea Web Push necesită persistarea subscripțiilor pe utilizator/dispozitiv și job-uri programate pentru trimiterea notificărilor la schimbarea turelor.
- **Integrarea API în timp real cu stocurile ERP ale farmaciilor:** În România nu există un API public și interoperabil pentru stocurile farmaceutice în timp real, iar integrările comerciale cu ERP-uri private depășesc scopul proiectului academic P10 (decizia `D-002` și `Q-005` din `docs/agents/`). De aceea, aplicația se concentrează pe disponibilitatea operațională a unităților și pe căutarea după servicii și categorii din catalogul `FacilityService`, fără promisiuni de stoc live.

## Cum verifici twist-ul în 2 minute

Deschide aplicația live la [https://proiect-web2-1.onrender.com](https://proiect-web2-1.onrender.com) și parcurge cei 4 pași:

1. **Filtrare în timp real și căutare după stradă:** În ecranul Explorer (`ExplorerView`), apasă alternativ filtrele **„Deschis Acum”** și **„De Gardă”** (evaluate în fusul orar `Europe/Bucharest`) și caută după o stradă din Sibiu (ex. `Mihai Viteazu`), observând actualizarea listei, a numărului de unități și a markerelor pe hartă.
2. **Verificare unitate din `FIELD.md` și navigare pe hartă:** Selectează **Farmacia Catena** (fostă Adefarm Plus) de pe **B-dul Mihai Viteazu nr. 11, Sibiu** (Observația 1 din `FIELD.md`), deschide modalul de detalii (`FacilityDetailModal`) pentru a verifica programul pe zile, telefonul și serviciile, apoi activează traseul OSRM pe harta Leaflet (`SibiuMap`) sau deschide navigarea externă în Google Maps / Waze.
3. **Rol ADMIN — import CSV de gardă și moderare sesizări:** Autentifică-te cu `admin@sibiu.ro` / `admin123`, accesează panoul de administrare (`AdminPanel`), încarcă eșantionul CSV de rotație de gardă (`POST /api/rotations/import`) pentru a verifica previzualizarea și importul idempotent, respectiv coada de moderare a sesizărilor (`/api/moderation/corrections`).
4. **Mod offline prin Service Worker:** După încărcarea inițială a aplicației, activează modul **Offline** din DevTools (`Network -> Offline`), reîncarcă pagina și verifică servirea aplicației prin `frontend/public/sw.js` împreună cu afișarea catalogului salvat local, a favoritelor și a Ghidului de Urgență.
