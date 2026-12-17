<<<<<<< HEAD
# University Technology Festival — CSC336 P22 (MERN)

MongoDB + Express + React + Node app for a three-day university technology festival.
Pakistan time (UTC+05:00), one-minute precision. Profile ID **P22**: max capacity 26 entries, max fee PKR 5,500.

## Views (11, each with its own URL — refresh keeps the view)

| # | View | URL | Access |
|---|------|-----|--------|
| 01 | Home | `/` | Public |
| 02 | Events | `/events?q=&format=&state=&sort=&page=` | Public |
| 03 | Event Details | `/events/:code` | Public (drafts: owner + admin) |
| 04 | Sign In | `/signin` | Public |
| 05 | Register | `/register` | Public (creates participants) |
| 06 | Participant Dashboard | `/participant` | Participant |
| 07 | My Profile | `/profile` | Participant (edit name/university), Judge (view identity) |
| 08 | Organizer Dashboard | `/organizer` | Organizer |
| 09 | Manage Events | `/organizer/events?q=&edit=` | Organizer |
| 10 | Admin Dashboard | `/admin` | Admin |
| 11 | Users | `/admin/users?q=&role=` | Admin |

## Rules implemented (server-side, see `server/rules.js`)
- Festival: title, first date, initial clock. Spans 3 consecutive days. Clock only advances to a later date/time. Dates lock permanently at first publication. Date changes that would invalidate existing events are rejected.
- Events: unique immutable code `[A-Z0-9]+`, nonblank title/description, Workshop/Competition, capacity 1–26, fee 0–5,500 whole rupees, opening < closing < 00:00 on first festival date.
- New events are drafts; only the owner edits/publishes/unpublishes; publish/unpublish only before opening; after opening only title/description editable; only drafts may be rescheduled.
- **Assigned constraint:** among published Workshops with the same fee, at most two windows `[opening, closing)` open at any instant (touching windows don't overlap; Competitions exempt; unpublishing releases the place). Rejected changes leave stored data untouched.
- States: Upcoming → Open (from opening) → Closed (from closing).
- Catalog default order: Upcoming, Closed, Open → closing time ascending → code descending (text). Explicit fee/closing sort replaces grouping. 6 per page; filter/sort change returns to page 1.
- Home: next 3 published events closing strictly after the clock.
- Emails unique across roles (trimmed, case-insensitive). Unauthorized access returns a reason and changes nothing.

## Run locally
```bash
cp .env.example .env        # fill in MongoDB URI, secrets and passwords
npm install
npm run build               # builds the React client into client/dist
npm run seed                # demo festival, 2 organizers, 8 published events + 1 draft
npm start                   # http://localhost:5000
npm test                    # unit tests for the festival rules
```
For live client development: `npm run dev` in one terminal and `npm run dev --prefix client` in another (Vite proxies `/api`).

## Deploy (HTTPS) — Render + MongoDB Atlas
1. Create a free MongoDB Atlas cluster, a database user, and allow network access `0.0.0.0/0`. Copy the connection string.
2. Push this folder to `main` of a **private** GitHub repository (`.env` is git-ignored).
3. On Render: New → Web Service → connect the repo. Build: `npm install && npm run build`. Start: `npm start`.
4. Environment variables: `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
5. Seed once from your machine with the same `MONGODB_URI` in `.env`: `npm run seed` (use `npm run seed -- --reset` to start over).
6. Open the `https://…onrender.com` URL in a fresh/incognito browser and test every role.

## Seeded demo data
Festival: *University Technology Festival 2027*, 20–22 Jan 2027. Clock: 05 Jan 2027 12:00 PKT (15 days before).
- Closed: AIWS01 (Workshop), CTF101 (Competition)
- Open: WEBDEV1 (Workshop), ROBO22, DATA7 (Competition)
- Upcoming: CLOUD3, UIUX5 (Workshop), HACK48 (Competition)
- Draft: SEC9
=======
# university-technology-festival
University Technology Festival MERN Application
>>>>>>> 2aae2b4bdc09944d29b1ac9dc5a38bf6e6397486
