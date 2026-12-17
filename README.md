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
npm run build               # builds the React client into public/
npm run seed                # demo festival, 2 organizers, 8 published events + 1 draft
npm start                   # http://localhost:5000
npm test                    # unit tests for the festival rules
```
For live client development: `npm run dev` in one terminal and `npm run dev --prefix client` in another (Vite proxies `/api`).

## Deploy (HTTPS) — Vercel + MongoDB Atlas
1. Create a MongoDB Atlas cluster and database user. Configure Atlas network access so Vercel can connect, and keep the database password private.
2. Push this project to the `main` branch of a private GitHub repository. The `.env` file is git-ignored.
3. Import the repository in Vercel. Set the Root Directory to this project folder, Framework Preset to **Express** (or **Other** if Express is unavailable), and Build Command to `npm run build`. Leave Output Directory override off and blank.
4. Add `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` to Vercel's Production Environment Variables. `ADMIN_NAME` is optional.
5. Seed the production database once from your machine using the same `MONGODB_URI` and seed credentials in `.env`: `npm run seed`. The seed script creates the demo festival, admin and organizer accounts, and events. `npm run seed -- --reset` replaces existing festival data and deletes non-admin users.
6. Deploy, then test the HTTPS URL in a fresh browser, including direct refreshes on Events and role-specific pages.

## Seeded demo data
Festival: *University Technology Festival 2027*, 20–22 Jan 2027. Clock: 05 Jan 2027 12:00 PKT (15 days before).
- Closed: AIWS01 (Workshop), CTF101 (Competition)
- Open: WEBDEV1 (Workshop), ROBO22, DATA7 (Competition)
- Upcoming: CLOUD3, UIUX5 (Workshop), HACK48 (Competition)
- Draft: SEC9
