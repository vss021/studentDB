# EduAssign API

REST API for a student/teacher assignment board. Teachers publish assignments, students submit work (text or a link), teachers mark it. Express 5, Mongoose, zod. The web app is in the separate `front-end` repository.

## Setup

Needs Node 20.19+ and MongoDB 4.2+.

```bash
npm install
cp .env.example .env   # then fill it in
npm run dev
```

| Script | Does |
|---|---|
| `npm start` / `npm run dev` | Run `server.js` (dev restarts on changes) |
| `npm run lint` | ESLint |
| `npm test` | API tests against an in-memory MongoDB. The first run downloads a MongoDB binary; set `MONGOMS_SYSTEM_BINARY` (and `MONGOMS_VERSION`) to use an installed one |

## Environment

Checked at startup; the server refuses to start when something is wrong.

| Variable | Default | Meaning |
|---|---|---|
| `NODE_ENV` | `development` | Set `production` when deployed: makes cookies Secure and the two variables below required |
| `MONGO_URL` | required | MongoDB connection string |
| `JWT_SECRET` | temporary outside production | Signs sessions, 32+ characters |
| `CLIENT_ORIGINS` | `http://localhost:5173` | Comma-separated origins of the web app |
| `PORT` | `5000` | |
| `DB_NAME` | `Stundet-DB` | Original name kept so existing data is found |
| `JWT_EXPIRES_DAYS` | `7` | Session length |
| `COOKIE_SAMESITE` | `lax` | See deployment |
| `TRUST_PROXY` | `0` | Reverse proxies in front of the API (Render: `1`; add one if the web host proxies `/api`). When too low, all visitors share one rate limit |
| `TEACHER_INVITE_CODE` | disabled | Sign-up code that creates a teacher, 12+ characters |
| `APP_TIMEZONE` | `UTC` | Zone in which a deadline day ends, e.g. `Asia/Kolkata` |

## Deployment

Start command: `npm start` (`node app.js` no longer starts a server).

- **Recommended:** let the web host rewrite `/api/*` to this API. The cookie is then first-party; keep `COOKIE_SAMESITE=lax`.
- **Different sites** (two `onrender.com` subdomains count as different sites): set `COOKIE_SAMESITE=none`. Some browsers block or restrict such cookies, so prefer the rewrite.

In both cases `CLIENT_ORIGINS` must list the address users see. Writes from any other origin are refused, which is the CSRF defence.

## API

Everything is under `/api`. Success: `{ success, message?, data, meta? }`. Error: `{ success: false, code, message, fieldErrors? }`. The session is an httpOnly cookie. Non-browser clients must send an allowed `Origin` header with authenticated writes.

| Method and path | Who | Notes |
|---|---|---|
| `POST /auth/signup` | anyone | `name, email, password, teacherCode?`; starts a session |
| `POST /auth/login`, `POST /auth/logout` | anyone | |
| `GET /auth/me` | signed in | |
| `GET /assignments` | signed in | `page, limit (max 100), search, subject, status=upcoming\|overdue, mine=true` |
| `GET /assignments/subjects` | signed in | |
| `GET /assignments/:id` | signed in | Students also get their own submission |
| `POST /assignments` | teacher | `title, subject, description, deadline` |
| `PUT`, `DELETE /assignments/:id` | owner | Deleting also deletes its submissions |
| `PUT /assignments/:id/submission` | student | `text` and/or `link`; replaceable until marked |
| `GET /assignments/:id/submissions` | owner | `page, limit` |
| `PATCH /submissions/:id/review` | owner | `marks (0-100), feedback, submittedAt?` |
| `GET /health` (no `/api`) | anyone | 503 when the database is down |

The original paths (`/signup`, `/login`, `/get`, `/all/assiment`, `/add`, `/:id`, `/delete/:id`) are aliases that follow the same rules.

## Data

Existing users and assignments work unchanged; no migration is needed. Submissions are a new collection, and new indexes are built on first start. Teachers created earlier keep their role. An existing student becomes a teacher only by changing `role` in the database.

## Structure

`app.js` builds the app, `server.js` runs it. `config/` environment, `routes/` → `middleware/` → `controllers/` → `models/`, `validation/` request schemas, `lib/` sessions, deadlines and errors, `tests/`.
