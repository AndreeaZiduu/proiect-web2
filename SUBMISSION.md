# SUBMISSION · P10 · Zidu Andreea Maria
- Live URL: https://proiect-web2-1.onrender.com
- (Backend API: https://proiect-web2.onrender.com/api)
- Repo: https://github.com/AndreeaZiduu/proiect-web2
- Conturi de test (4 roluri din `backend/prisma/seed.js` și `frontend/src/components/auth/AuthWelcomeScreen.jsx`):
  - `ANON`: vizitator fără cont („Continuă ca Vizitator (fără cont)” pe ecranul de bun venit)
  - `USER`: `user@sibiu.ro` / `Parola123!`
  - `MODERATOR`: `moderator@sibiu.ro` / `Parola123!`
  - `ADMIN`: `admin@sibiu.ro` / `admin123`
- Rulare locală: `docker compose up -d` (MySQL 8.0 pe portul `3307`), apoi în `backend/`: `npm install && npx prisma db push && npm run seed && npm start` și în `frontend/`: `npm install && npm run dev` (vezi `README.md`)
- Comanda de teste: `npm test --prefix backend`
- Sursă date reale / Client: Colegiul Farmaciștilor Sibiu, Colegiul Medicilor Veterinari Sibiu & 10 verificări pe teren în Sibiu (`FIELD.md`)
- Variabile de mediu:
  - Backend: `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV` (opțional `PORT`, `APP_TIMEZONE` — vezi `README.md` și `backend/src/server.js`)
  - Frontend: `VITE_API_BASE_URL` (exemplu: `https://proiect-web2.onrender.com/api`, conform `frontend/src/services/api.js`)

## Self-check Definition of Done

| Item DoD | Status | Dovadă |
| :--- | :--- | :--- |
| Lista reală de unități | OK | 63 farmacii și cabinete veterinare din județul Sibiu (`backend/prisma/seed.js`) |
| Verificare pe teren a minim 10 unități | OK | `FIELD.md` (10 unități verificate fizic în Sibiu) |
| Geocodate | OK | Coordonate GPS reale pentru fiecare unitate (`backend/prisma/seed.js`) |
| Program pe zile, telefon și servicii | OK | Orar complet Luni–Duminică, telefon și servicii în baza de date și în pagina de detalii |
| Hartă și navigare către unitate | OK | Hartă interactivă cu locațiile și buton de traseu/navigare |
| Rotația de gardă | OK | Calendarul turelor de gardă și filtrul „De Gardă” din aplicație |
| Sesizări de la utilizatori | OK | Formular de raportare erori și panou de moderare (`POST /api/corrections`) |
| Favorite | OK | Salvare unități favorite pe cont de utilizator (`/api/favorites`) |
| Căutare după filtre | OK | Filtrare după nume, stradă, serviciu, localitate, „Deschis Acum” și „De Gardă” |
| 4 roluri | OK | Vizitator, Utilizator, Moderator și Admin (`backend/prisma/schema.prisma`) |
| Service Worker | OK | `frontend/public/sw.js` (funcționare în modul offline) |
| Importul listei de gardă | OK | Încărcare listă gardă din fișier CSV în panoul de admin (`POST /api/rotations/import`) |

## Ce nu am terminat și de ce

- **Notificări push pe telefon/browser:** Necesită configurare suplimentară pentru abonarea dispozitivelor; în schimb, modificările la unitățile favorite apar direct în aplicație.
- **Stocuri în timp real:** Farmaciile nu oferă acces public la stocurile lor interne, așa că aplicația afișează serviciile și categoriile disponibile.

## Cum verifici twist-ul în 2 minute

1. Deschide `https://proiect-web2-1.onrender.com`, apasă **Deschis Acum** / **De Gardă** și caută `Mihai Viteazu`.
2. Selectează **Farmacia Catena** (B-dul Mihai Viteazu nr. 11) pentru program, telefon și traseu pe hartă.
3. Intră în cont cu `admin@sibiu.ro` / `admin123` și testează importul CSV de gardă sau aprobarea unei sesizări.
4. Activează **Offline** în browser (DevTools -> Network -> Offline) și dă refresh pentru a vedea că aplicația rămâne accesibilă.
