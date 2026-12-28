# HCL SATHEE

A multi-centre learning-management portal for the **HCL SATHEE** programme and the **SATHEE Kendras** (IIT Kanpur). It lets a central team (Admins), centre-level HCL / CSR Partners and on-the-ground SATHEE MITRAs run coaching Kendras (centres) end to end: student enrolment, class attendance with photo proof, SATHEE MITRA check-in/check-out with selfie and GPS, SATHEE VISHIST (visiting teacher) attendance, leave, test marks, progress analytics, timetables, teaching schedules, announcements, support queries and printable Kendra reports.

| | Address |
|---|---|
| **Website (portal)** | https://hcl-sathee.vercel.app |
| **Server (API)** | https://hcl-sathee-tsgk.onrender.com |
| **Server health / live version** | https://hcl-sathee-tsgk.onrender.com/api/health |

- **Frontend:** React 19 + Vite, deployed on **Vercel** (installable as a phone app)
- **Backend:** Node.js + Express 5 REST API, deployed on **Render** (Standard instance, always on)
- **Database and file storage:** **Supabase** (PostgreSQL + Supabase Storage)
- **Notifications:** Web Push (VAPID) and Gmail API email

**More documentation:** [PAGES.md](PAGES.md) shows which role can open which page, [MANAGEMENT.md](MANAGEMENT.md) explains what every button does and describes every file in the repository.

---

## Table of contents

1. [Roles at a glance](#1-roles-at-a-glance)
2. [Architecture](#2-architecture)
3. [Repository layout](#3-repository-layout)
4. [Core concepts](#4-core-concepts)
5. [Getting started (local development)](#5-getting-started-local-development)
6. [Environment variables](#6-environment-variables)
7. [Database and storage](#7-database-and-storage)
8. [Authentication and security](#8-authentication-and-security)
9. [Permission matrix](#9-permission-matrix)
10. [Admin operations](#10-admin-operations)
11. [HCL Partner operations](#11-hcl-partner-operations)
12. [Sathee Mitra operations](#12-sathee-mitra-operations)
13. [Notifications and emails](#13-notifications-and-emails)
14. [REST API reference](#14-rest-api-reference)
15. [Frontend internals](#15-frontend-internals)
16. [Deployment](#16-deployment)
17. [Scripts and tests](#17-scripts-and-tests)
18. [Known limitations](#18-known-limitations)
19. [Troubleshooting](#19-troubleshooting)
20. [Recent changes (Nov–Dec 2026)](#20-recent-changes-novdec-2026)

---

## 1. Roles at a glance

| Role (stored as) | Who they are | Scope | Summary |
|---|---|---|---|
| **Admin** (`ADMIN`) | Central programme team | All centres and platforms | Full control: users, students, centres, announcements, attendance approval, leave decisions, support replies, reports |
| **HCL Partner** (`HCL PARTNER`) | HCL representative (shown as **CSR PARTNER** on SATHEE Kendra portals) | Own centre only | Read-only oversight: dashboard, attendance, analytics, students, announcements; can raise support queries |
| **SATHEE MITRA** (`SATHEE MITRA`) | Mentor / teacher at a centre | Own centre only | Operational: checks in and out with a selfie (GPS-checked), takes class attendance, enters test marks, manages students, timetable and schedule, records SATHEE VISHIST visits, applies for leave |
| **SATHEE VISHIST** (`SATHEE VISHIST`) | Visiting teacher | Own centre | Its own role with **no login** and no invite email. Has visit days and an optional visit time. The Kendra's SATHEE MITRA answers "Did they come?"; only an Admin approves. (Older Vishists stored as a SATHEE MITRA with `is_vishist = true` are still recognised.) |

There is **no self sign-up**. Every account is created by an Admin, who sends an invite link by email (or imports users from Excel). Each user can open only their own platform card (HCL SATHEE, SATHEE Kendras or SATHEE Barmer); Admins see all.

---

## 2. Architecture

```mermaid
flowchart LR
  B[Browser<br/>React SPA] -->|HTTPS + Bearer JWT| API[Render<br/>Express API]
  B -->|Web Push subscribe| SW[Service worker<br/>push-sw.js]
  API -->|service_role key| SB[(Supabase<br/>Postgres)]
  API -->|upload / signed URL| ST[(Supabase Storage<br/>bucket sathee-uploads)]
  API -->|Gmail API OAuth2| MAIL[Gmail]
  API -->|web-push VAPID| PUSH[Browser push services]
  PUSH --> SW
  V[Vercel] -.serves static build.-> B
```

- The browser **never talks to Supabase directly**. All data goes through the Express API, which holds the Supabase `service_role` key. Row Level Security is therefore left off; access control is enforced in the API layer (JWT + role middleware + centre scoping).
- The SPA is served by Vercel with a rewrite of every path **except `/assets/`** to `index.html` (`Client/vercel.json`), so a page file missing after an update returns 404 and the app reloads itself to the new version instead of showing a blank page.
- Centre scoping is enforced **server-side** for Partner and Mitra requests (`filterByUserCentre`, `matchesCentre`), and additionally filtered in the UI for Admins browsing one centre at a time.

### Tech stack

| Layer | Technology |
|---|---|
| Client | React 19, Vite 8, Tailwind CSS 4, React Router 7, Axios, Recharts, jsPDF + jspdf-autotable, SheetJS `xlsx`, lucide-react, vite-plugin-svgr |
| Server | Node.js (20+ recommended), Express 5, `@supabase/supabase-js`, `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `express-rate-limit`, `multer`, `googleapis` (Gmail), `web-push`, `dotenv` |
| Data | Supabase Postgres (schema in `Server/supabase/schema.sql`), Supabase Storage |
| Hosting | Vercel (Client), Render web service (Server), Supabase (DB + files) |

---

## 3. Repository layout

```
HCL Sathee/
├── Client/                         React SPA (Vite)
│   ├── public/
│   │   ├── push-sw.js              Web Push service worker
│   │   └── favicon.svg
│   ├── src/
│   │   ├── App.jsx                 Routes, role guards, session state, nav config
│   │   ├── Pages/                  One folder per feature (Auth, Dashboard, Attendance,
│   │   │                           Analytics, User, Student, Announcements, Support,
│   │   │                           TestMarks, Schedule, Report, Profile, Selector)
│   │   ├── Components/             Feature components (Analytics, Attendance, Auth, Dashboard,
│   │   │                           Announcements, Schedule, Selector, Student, TestMarks, User, common)
│   │   ├── services/               Axios wrappers, one file per backend resource
│   │   ├── utils/                  Auth session, exports (XLSX/SVG/PDF), course/subject rules,
│   │   │                           centre directory, web push, image compression, sorting…
│   │   ├── config/api.js           Resolves the API base URL (VITE_API_URL)
│   │   └── Data/EquipmentCatalog.js  ~200 predefined equipment names/descriptions
│   ├── vercel.json                 SPA rewrite
│   └── vite.config.js              Dev server on :5173
└── Server/                         Express API
    ├── src/
    │   ├── index.js                App bootstrap, CORS, rate limits, route mounting
    │   ├── config/                 supabase.js (client), storage.js (uploads)
    │   ├── Middleware/             auth.js (JWT + role guards), rateLimits.js
    │   ├── Routes/                 One router per resource
    │   ├── Controllers/            Request handlers and business rules
    │   ├── Models/                 Supabase data access, one per table
    │   └── Utils/                  Passwords, tokens, OTP, email, push, course rules, centre matching
    ├── supabase/schema.sql         Full database schema (idempotent)
    └── tests/                      Node assertion tests
```

---

## 4. Core concepts

### 4.1 Centres (Kendras)

Everything is partitioned by **centre**. The home screen has three **platform** cards, and each user opens only their own:

| Platform card | Centres | Partner label |
|---|---|---|
| **HCL SATHEE** | The three HCL state portals below (+ HCL centres an Admin adds) | HCL PARTNER |
| **SATHEE Barmer** | `SATHEE BARMER` (`RJ-BA-01`, Bharti Vidhya Mandir, Shiv, Barmer, supported by Hero Future Energies) | CSR PARTNER |
| **SATHEE Kendras** (IIT Kanpur) | 17 Kendras from the SATHEE master list, e.g. `SATHEE ITANAGAR` (AR-PE-01), `SATHEE SOUTH EAST DELHI` (DL-SE-01), `SATHEE ERODE I`–`V` (TN-EE-01…05), `SATHEE DEHRADUN` (UK-DN-01). Full list in `Client/src/utils/satheeKendras.js` | CSR PARTNER |

| HCL portal | Centre value | Kendra ID | Place |
|---|---|---|---|
| HCL SATHEE RAJASTHAN | `HCL RAJASTHAN` | `RJ-JU-01` | Khetri Nagar, Jhunjhunu, Rajasthan |
| HCL SATHEE JHARKHAND | `HCL JHARKHAND` | `JH-EM-01` | Sohda / Ghatshila, East Singhbhum, Jharkhand |
| HCL SATHEE MADHYA PRADESH | `HCL MADHYA PRADESH` | `MP-BT-01` | Malanjkhand, Balaghat, Madhya Pradesh |

Every portal belongs to exactly one centre, so pages such as Attendance Record show that centre as a fixed label instead of a dropdown. A centre name starting with `SATHEE` is its own Kendra (`SATHEE ERODE I` and `SATHEE ERODE II` never mix).

- The Kendra directory (ID, place, address) is hard-coded in `Client/src/utils/centreDirectory.js` and mirrored in `Server/src/Utils/centreDirectory.js`. Custom centres have no Kendra ID (shown as "—").
- Centre names are compared with a **canonical key** (uppercase, letters only, with rules for `RAJASTHAN`/`RAJATHAN`, `JHARKHAND`, `MADHYAPRADESH`), so `"hcl rajasthan"` and `"HCL RAJATHAN"` match. See `getCanonicalCentreKey` in `centreMatch.js`.
- New centres are normalised to `HCL <NAME>` form (e.g. `HCL UTTAR PRADESH`). A custom centre can only be renamed or deleted while **no students, users or equipment** are assigned to it.
- Users carry one `centre`. Admins may open any centre's portal; Partners and Mitras can open only their own.

### 4.2 Courses and subjects

Eight courses are supported (`Server/src/Utils/courseSubjects.js`, mirrored on the client):

| Course | Subjects |
|---|---|
| JEE | Physics, Chemistry, Mathematics |
| NEET | Physics, Chemistry, Biology |
| SSC | Quantitative Aptitude, Reasoning Ability, English Language, General Awareness |
| CLAT | English Language, Current Affairs & General Knowledge, Legal Reasoning, Logical Reasoning, Quantitative Techniques |
| IBPS | Quantitative Aptitude, Reasoning Ability, English Language, General Awareness, Computer Knowledge |
| RRB | Mathematics, General Intelligence & Reasoning, General Science (the three RRB papers) |
| ICAR | Compulsory: Physics, Chemistry. Choose **exactly one** of Mathematics, Biology, Agriculture |
| CUET | Compulsory: Language, General Test. Choose **1 to 6** domain subjects from Physics, Chemistry, Mathematics, Biology, Agriculture, Accountancy, Business Studies, Economics, History, Political Science, Geography, Psychology, Sociology, Computer Science, Informatics Practices, Physical Education, Fine Arts, Home Science, Entrepreneurship |

Course text is normalised (`"IPBS"` is accepted as `IBPS`). Subject selection is validated on both client and server; fixed-subject courses ignore any extra subjects.

**Combined batches** (`Client/src/utils/combinedBatches.js`): IBPS and RRB students sit the **SSC** classes, and JEE, NEET and ICAR share classes. One class sheet lists everyone in the room; each student's mark is saved under their own subject (e.g. an RRB student in SSC *Quantitative Aptitude* is saved under *Mathematics*, SSC *General Awareness / G.S.* under RRB *General Science*). In the class sheet students are grouped under headings: **SSC + RRB (+ IBPS)** first, then **JEE + NEET (+ ICAR)**, then other courses, A–Z inside each group.

### 4.3 Student IDs

- **Student ID** is generated per Kendra and locked in the form: the Kendra ID loses its trailing `-NN` and gets a zero-padded sequence, e.g. `RJ-JU-001`, `RJ-JU-002`. The counter lives in Postgres (`student_id_counters`, atomically incremented by the `increment_student_counter` RPC), so concurrent adds never collide.
- Custom centres without a Kendra ID fall back to `STU` + 6 digits.
- **Enrollment number** defaults to `ENR` + 6 digits.
- Student **email is optional** (unique when given); phone numbers must be exactly 10 digits. Adding the same student twice (same name + phone, or same email) is refused.

### 4.4 Test types and tests

| Test type (code) | UI label | Slots shown in analytics |
|---|---|---|
| `performance` | Weekly | Week 1, Week 2, Week 3 |
| `pre-mid` | Monthly (Pre-Mid) | Month 1, Month 2, Month 3 |
| `mid` | Six months (Mid) | Mid 1, Mid 2, Mid 3 |

A **test** is just a named container per course and centre (auto-numbered). The *type* is attached when marks are saved against it, so one test record is not tied to a type until marks exist.

- A test name that already exists for the course and centre (ignoring capitals and spaces) **selects the existing test** instead of creating a copy, and a student's name is refused as a test name. One test holds every student's marks.
- Marks can have decimals and **negative marking** (down to minus the total).
- Student analytics have a **Compare** view: Weekly vs Monthly vs Mid average % per subject side by side, with a table and a "Mid vs Weekly" change column.

### 4.5 Attendance kinds

| Kind | Who is recorded | Recorded by | Evidence | Table |
|---|---|---|---|---|
| **Class (student) attendance** | Students, per subject, date and time slot | Mitra (or Admin API) | Optional class photo | `daily_subject_attendances` (rolled up into `subject_attendances`) |
| **SATHEE MITRA attendance** | The SATHEE MITRA themselves | The SATHEE MITRA: in-app selfie for check-in and check-out, GPS-checked | Selfie + location (required) | `mitra_attendances` |
| **SATHEE VISHIST attendance** | A visiting teacher's visit | The Kendra's SATHEE MITRA ("Did they come?" card, or inside the class card for teachers named in the timetable) | Optional photo | `vishist_attendances` |

**Student attendance %:** `days present ÷ working days since the student joined`. A student is present on a day if marked present in at least one class. Working days are every day except Sundays and Kendra holidays (added by the admin on Progress and Analytics; `kendra_holidays.sql`), up to yesterday, plus any day attendance was taken (today included once taken). A working day the student wasn't marked, or nobody took attendance, counts as not present. The Daily Attendance chart uses `students present ÷ all enrolled students` per working day, showing unmarked students in grey. Students marked Left are not counted. Status bands used everywhere: **90+ Excellent, 85–89 Good, 80–84 Average, below 80 Low**.

**SATHEE MITRA attendance rule** (`Client/src/utils/mitraAttendancePolicy.js`, used by every screen):

| What happened that day | Counted as |
|---|---|
| Checked in + checked out + **approved by Admin** | Present |
| In + out, waiting for approval (within 7 days of check-out) | Not counted yet |
| In + out, never approved within 7 days | Absent |
| Checked in, never checked out | Absent |
| Nothing, on a working day | Absent |
| Approved leave / day off / today | Not counted |

Attendance % = present days ÷ counted working days (their own working days, or Monday–Saturday). A forgotten check-out must be uploaded **the next day before checking in** (within 7 days); it is tagged **Late check-out** and counts once approved.

**Check-in location:** within **200 m** of the Kendra (plus up to 50 m for weak GPS); HCL Jharkhand allows **2 km** because its SATHEE MITRA uses a laptop. Laptops and computers have no GPS, so the card asks them to check in from a phone. Kendra coordinates: `Server/src/Utils/kendraLocations.js`.

### 4.6 Notifications preference

Push notifications are opt-in per browser through a Yes/No banner on every dashboard (see [§13](#13-notifications-and-emails)).

---

## 5. Getting started (local development)

### Prerequisites

- Node.js 20 or newer and npm
- A Supabase project (free tier is fine)
- Optional: a Google Cloud OAuth client for Gmail (only needed to send real emails)

### 5.1 Set up Supabase

1. Create a project at supabase.com.
2. Open **SQL Editor**, paste the entire contents of `Server/supabase/schema.sql` and run it. The script is idempotent and also grants table/sequence privileges to `service_role`.
3. Open **Storage** and create a bucket named **`sathee-uploads`** (private is fine; the server issues long-lived signed URLs, and falls back to public URLs if the bucket is public).
4. From **Project Settings → API**, copy the **Project URL** and the **`service_role` secret key**.

### 5.2 Configure and run the server

```bash
cd Server
npm install
cp .env.example .env      # then fill in the values (see §6)
npm run dev               # nodemon, http://localhost:5000
```

On boot you should see `✅ Supabase Connected Successfully` and `🚀 Server running…`. The server exits if `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is missing.

Generate a VAPID key pair for push notifications:

```bash
npx web-push generate-vapid-keys
```

### 5.3 Configure and run the client

```bash
cd Client
npm install
```

Create `Client/.env`:

```
VITE_API_URL=http://localhost:5000
VITE_VAPID_PUBLIC_KEY=<the VAPID public key generated above>
```

```bash
npm run dev               # http://localhost:5173
```

### 5.4 Create the first Admin

Because nobody can sign up, seed the first Admin directly in Supabase (SQL editor):

```sql
insert into users (name, email, phone, role, centre)
values ('Your Name', 'you@example.com', '9876543210', 'ADMIN', 'HCL RAJASTHAN');
```

Then give that account a password with either route:

- **Forgot-password flow** (needs Gmail configured): on the login page choose *Forgot password*, enter the email, enter the 6-digit code, set a password.
- **Manual hash:** generate a bcrypt hash and set it directly:
  ```bash
  node -e "require('bcryptjs').hash('Str0ng!Passw0rd',12).then(console.log)"
  ```
  ```sql
  update users set password = '<hash>' where email = 'you@example.com';
  ```

After that the Admin creates every other account from **Users & Roles**.

### 5.5 Useful commands

| Where | Command | Purpose |
|---|---|---|
| Server | `npm run dev` | Start API with auto-reload |
| Server | `npm start` | Start API (production) |
| Server | `npm test` | Run the Node assertion tests |
| Client | `npm run dev` | Vite dev server on port 5173 |
| Client | `npm run build` | Production build into `dist/` |
| Client | `npm run preview` | Serve the production build locally |
| Client | `npm run lint` | ESLint |

---

## 6. Environment variables

### Server (`Server/.env`, or Render → Environment)

| Variable | Required | Purpose |
|---|---|---|
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase secret (service role) key. **Server only, never expose** |
| `SUPABASE_STORAGE_BUCKET` | No | Storage bucket name. Defaults to `sathee-uploads` |
| `JWT_SECRET` | Yes | Signs login, invite and reset tokens. Changing it logs everyone out and invalidates invite links |
| `CLIENT_URL` | Yes | Public URL of the SPA, used to build invite links in emails (e.g. `https://hcl-sathee.vercel.app`) |
| `PORT` | No | Defaults to 5000 locally; Render injects its own |
| `VAPID_PUBLIC_KEY` | For push | Web Push public key |
| `VAPID_PRIVATE_KEY` | For push | Web Push private key. **Server only** |
| `VAPID_SUBJECT` | For push | Contact URI, e.g. `mailto:you@example.com` |
| `EMAIL_USER` | For email | Gmail address that sends mail |
| `EMAIL_CLIENT_ID` | For email | Google OAuth client ID |
| `EMAIL_CLIENT_SECRET` | For email | Google OAuth client secret |
| `EMAIL_REFRESH_TOKEN` | For email | OAuth refresh token for `EMAIL_USER` (Gmail send scope) |
| `RESEND_API_KEY` | Optional | When set, email is sent through Resend instead of Gmail |
| `EMAIL_FROM` | With Resend | Sender address on a domain verified in Resend (e.g. `noreply@yourdomain.in`) |
| `EMAIL_FROM_NAME` | Optional | Sender display name for Resend (default *SATHEE Admin*) |
| `MAX_CONCURRENT_UPLOADS` | No | Cap on simultaneous file uploads (default 4; extra requests get 503 "server busy") |

Push and email failures are logged but never break the request that triggered them.

### Client (`Client/.env`, or Vercel → Environment Variables)

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Base URL of the API (Render). Falls back to the value hard-coded in `Client/src/config/api.js` if unset |
| `VITE_VAPID_PUBLIC_KEY` | Must equal the server's `VAPID_PUBLIC_KEY` **exactly** |

`VITE_` variables are compiled into the JavaScript bundle at build time and are public. **Changing them on Vercel requires a redeploy.** Do not mark them as "Secret" in Vercel (Vercel rejects secret visibility for public-prefixed variables).

`.env` files are git-ignored; only `Server/.env.example` is tracked.

---

## 7. Database and storage

### 7.1 Tables (`Server/supabase/schema.sql`)

| Table | Purpose |
|---|---|
| `users` | Accounts: name, unique email and phone, bcrypt password (null until invite accepted; always null for SATHEE VISHIST), `role`, `centre`, `is_vishist` (legacy), `available_days`, `subject` and `visit_time` (`HH:MM-HH:MM`) for Vishists, `last_login_at`, `push_subscriptions` (JSON), OTP hash/expiry/attempts |
| `centres` | Admin-created centres (the 3 defaults are built in and merged in code) |
| `students` | Student profile: IDs, contact, `centre`, `course`, `category`, `address`, parents (JSON), `subjects`, marks/attendance/qualification JSON |
| `tests` | Named tests per course and centre, auto-numbered (`test_number`, `test_date`) |
| `test_subject_marks` | Marks per test × student × test type × subject (unique), percentage, answer-sheet URL/path, `entered_by`, cascade-deleted with their test |
| `daily_subject_attendances` | Per student × subject × date × time slot: status (`present`/`absent`), topic, photo. Unique on that combination |
| `subject_attendances` | Roll-up per student × subject: totals, `percentage`, and daily/weekly/monthly percentages |
| `subject_performances` | Per-subject marks records (seeded at student creation, `max_marks` default 100) |
| `mitra_attendances` | One row per SATHEE MITRA per day: arrival/departure photo and time, GPS (`*_lat`, `*_lng`, `*_accuracy_m`, `*_distance_m`), `*_sent_at` (check-in saved offline, sent later), `departure_late` (check-out uploaded next day), `approved`, `approved_by`. Unique on `(user_id, date)`; `id` is GENERATED ALWAYS (never send it on save) |
| `vishist_attendances` | SATHEE VISHIST visits: Vishist (or `teacher_name` for a timetable teacher), subject, `topic_taught`, `time_slot`, photo, `status` (`pending`/`approved`/`absent`), who recorded it, approver |
| `announcements` | Title, description, category, priority, posted-by, target `centre` + `other_centres`, attachment |
| `equipments` | Centre equipment inventory (name, description, quantity, serial number) |
| `leave_requests` | Mitra leave: dates, reason, `status` (`pending`/`approved`/`rejected`), reviewer, reviewed-at |
| `support_queries` | Partner/user queries with a JSON array of admin replies and a status (`Open`/`Replied`) |
| `schedules` | Teaching schedule rows per centre (keyed by canonical centre key) |
| `timetables` | Timetable per centre: `grid` (days + slots, plus `weeks` for a month timetable with dated weeks) or `svg` (image) |
| `student_id_counters` | Per-Kendra sequence for student IDs |

- `updated_at` is maintained by a `set_updated_at()` trigger.
- Numeric IDs are `bigint generated by default as identity`, except `mitra_attendances`, `daily_subject_attendances`, `test_subject_marks` and `vishist_attendances`, which are `generated always` (a save must never include `id`; a test enforces this).
- `vishist_attendances.firestore_id` is an unused leftover column from the earlier Firebase version; it is harmless and intentionally kept.

### 7.2 Storage

One bucket, `sathee-uploads`, with folder-style prefixes:

| Prefix | Content | Server upload limit |
|---|---|---|
| `announcements/` | Announcement attachments (PDF, DOC/DOCX, JPG, PNG, WEBP) | 10 MB |
| `mitra-attendance/<userId>/<date>/` | Arrival/departure photos | 8 MB, images only |
| `vishist-attendance/<userId>/<date>/` | Vishist session photos | 8 MB, images only |
| `class-attendance/<date>/<subject>/` | Class attendance proof photo | 8 MB, images only |
| `test-marks/<testId>/` | Answer sheets (PDF, image, DOC/DOCX) | 15 MB |
| `timetables/<centreKey>/` | Large SVG timetables | body limit 3 MB |

If a Storage upload fails, announcement attachments (≤ 600 KB) and SATHEE MITRA photos (≤ ~700 KB) fall back to inline `data:` URLs; SVG timetables ≤ 700 KB are always stored inline. Every storage path is cleaned to plain characters before upload (`safeStoragePath`), since Supabase refuses keys with `:` or `–`. Photos are shrunk on the phone (≤ 1280 px, ≤ 650 KB) before upload.

### 7.3 One-time SQL updates

Besides `schema.sql`, these files in `Server/supabase/` are run once in the Supabase SQL Editor (all safe to re-run). **`/api/health` lists any that are still missing** under `databaseUpdatesMissing`.

| File | Adds |
|---|---|
| `mitra_attendance_location.sql` | GPS columns on check-in/out |
| `mitra_attendance_offline.sql` | `*_sent_at` for check-ins saved offline |
| `mitra_attendance_late.sql` | `departure_late` (forgotten check-out uploaded next day) |
| `sathee_vishist.sql` | SATHEE VISHIST as its own role, `users.subject` |
| `class_teachers.sql` | `timetables.weeks`, teacher attendance from the class card |
| `vishist_visit_time.sql` | `users.visit_time` |
| `fix_student_ids.sql` | One-time: plain-number student IDs → Kendra IDs |
| `merge_duplicate_tests.sql` | One-time: merge tests created more than once |
| `check_marks_uploaded.sql` | Read-only report: which HCL Kendras have uploaded marks |

---

## 8. Authentication and security

**Login.** `POST /api/auth/login` takes **email and password**. Passwords are bcrypt hashes (cost 10, older cost-12 hashes are re-hashed on next login), checked in a worker-thread pool so 200 people can log in at once without slowing the server. On success the server returns a **JWT valid for 1 day** carrying `id, email, role, centre`. The client keeps the token and session in `sessionStorage`, so closing the tab signs the user out. Any `401` from the API clears the session and returns to the login page. "Remember my email" stores only the email address in `localStorage`; passwords are never stored by the app (the form allows the browser's own password manager to save them).

**Invite flow.** Admin creates a user, the server emails a link `CLIENT_URL/create-password?token=…` (a 24-hour JWT with the user's name, email and role). The user sets a password on that page. The link works only while the account still has no password; **Resend invite** issues a fresh link. For `@example.com` test addresses the email is skipped and the link is returned to the Admin instead. If Gmail sending fails, the UI shows the error and a copyable setup link.

**Password policy** (client and server): at least 8 characters with an uppercase letter, a lowercase letter, a digit and a special character.

**Forgot password** (three steps, all rate limited):
1. `request-otp` emails a 6-digit code (always returns a generic response, so account existence is not revealed).
2. `verify-otp` checks the code (bcrypt-hashed, expires in **10 minutes**, max **5 attempts**, single-use) and returns a 10-minute reset token.
3. `reset` sets the new password using that token.

**Authorisation.** `authenticate` verifies the Bearer JWT, then role guards apply:

| Guard | Allows |
|---|---|
| `requireAdmin` | Admin |
| `requireSatheeMitra` | Mitra |
| `requireAdminOrMitra` | Admin, Mitra |
| `requireAdminOrPartner` | **Any of the three roles** (the name is historical; it accepts every portal-viewer role) |

Partner and Mitra data is always filtered to their own centre on the server.

**Hardening in place**
- `helmet` security headers; CORS allow-list: `https://hcl-sathee.vercel.app`, any `*.vercel.app` (e.g. `hcl-sathee-jet.vercel.app`), `http://localhost:5173`, `http://127.0.0.1:5173`.
- Rate limits are counted **per account** (many phones at one Kendra share an internet address): login 8/min per address + email (300/min per address overall); API reads 100/min and changes 200/min per logged-in user.
- SATHEE MITRA check-in location is checked **on the server**, so it can't be bypassed in the browser.
- JSON body limit 1 MB (3 MB for timetable and schedule saves); upload concurrency cap (503 when exceeded).
- Google Sheets import only fetches from `docs.google.com` / `drive.google.com` and rejects redirects to other hosts (SSRF guard), with a 2 MB and 15 s cap.
- Secrets live only in environment variables; `.env` files are git-ignored.

---

## 9. Permission matrix

✔ = allowed, — = not allowed, "own" = limited to the user's own centre. The server enforces these rules; the UI hides controls accordingly.

| Capability | Admin | Partner | Mitra |
|---|:--:|:--:|:--:|
| Choose any centre's portal | ✔ | own | own |
| Add / rename / delete centres | ✔ | — | — |
| See "Other Centres" overview | ✔ | — | — |
| Create, delete users; resend invites | ✔ | — | — |
| List users | all | own-centre Mitras | own-centre Mitras |
| Edit own name, email, phone | ✔ | ✔ | ✔ |
| Edit another user's days/phone/centre/Vishist flag | ✔ | — | — |
| View students | ✔ | own | own |
| Add / import / delete students | ✔ | — | own |
| Edit student details | ✔ | — | own (API allows; details view is read-only in the UI) |
| View student analytics and dashboards | ✔ | own | own |
| Take class (student) attendance (today or up to 2 days late) | ✔ (API) | — | ✔ |
| Check in / check out with selfie (GPS-checked) | — | — | ✔ |
| Approve SATHEE MITRA attendance (within 7 days of check-out) | ✔ | — | — |
| Record SATHEE VISHIST visits ("Did they come?") | ✔ | — | ✔ |
| Approve SATHEE VISHIST visits | ✔ | — | — |
| View Mitra attendance | ✔ | own | own |
| Apply for leave / see own requests | — | — | ✔ |
| Approve / reject leave | ✔ | — | — |
| Create / edit / delete announcements | ✔ | — | — |
| Read announcements | all | targeted at own centre | targeted at own centre |
| Add equipment | ✔ | — | — |
| View equipment | ✔ | own | own |
| Upload / replace / delete timetable and schedule | ✔ | — | own |
| View timetable and schedule | ✔ | own | own |
| Create tests, enter marks, upload answer sheets | ✔ | — | own |
| Delete a test and its marks | ✔ | — | own |
| Kendra Report and raw attendance/marks export | ✔ | — | — |
| Raise a support query | ✔ | ✔ | ✔ (API) |
| Read all queries and reply | ✔ | — | — |
| See own queries and replies | ✔ | ✔ | ✔ (API) |
| Enable push notifications | ✔ | ✔ | ✔ |

---

## 10. Admin operations

Admin sidebar: **Dashboard, Attendance Record, Progress and Analytics, Users & Roles, Students, Announcements, Queries, Kendra Report.** The header has **Other Centres** and **Logout**. An Admin first picks a centre portal; almost every page then shows data for that centre.

### 10.1 Signing in and choosing where to work

- **Login** with email and password. Cold servers may take up to ~90 s; the login screen retries automatically and shows "Waking up server…".
- **Home selector (`/`)** shows the platform cards (*HCL SATHEE*, *SATHEE Kendras* (IIT Kanpur), *SATHEE Barmer*); each user only opens their own. The SATHEE Kendras card opens `/kendras`, a page like the state portals with the 17 Kendra boxes. Admins also see any **custom dashboards** they have added: an "ADD NEW DASHBOARD" card takes a name and an http(s) URL and stores it in the browser's `localStorage` only (no backend call). A custom card opens its URL in a new tab; its ✕ removes it immediately.
- **State portal selector (`/portals`)** lists the three default centres plus custom ones, each with its Kendra ID.
  - **Add a centre:** "ADD NEW CENTRE" → enter a name; the server normalises it (e.g. `HCL UTTAR PRADESH`) and rejects blanks and near-duplicates.
  - **Rename** (pencil) or **delete** (trash, with confirmation) a custom centre. Refused with a clear message while students, users or equipment still belong to it. Default centres are locked.
- **Other Centres (`/centres`)** shows one card per centre with a Default/Custom badge, "You're here" marker, Kendra ID and live headcounts: **Students, Sathee Mitras, Sathee Vishists, HCL Partners**. Refresh reloads; clicking a card asks to confirm, then switches portal and opens its dashboard.

### 10.2 Dashboard

- **Notification banner:** Yes/No toggle + Save to turn web push on or off for this browser.
- **Welcome banner:** greeting, an "Online" indicator and a clock (labelled "Last Login" but showing the current time).
- **Quick Actions:** *Add Students*, *View Attendance*, *View Timetable*, *View Schedule*.
- **Students by Course:** bar chart over the eight courses; hover shows student names.
- **Attendance pie:** Daily / Weekly / Monthly toggle for the centre (present vs absent, with percentage).
- **Waiting for your approval:** every SATHEE MITRA day (checked in and out, most urgent first, with both selfies and time left in the 7-day window) and SATHEE VISHIST visit waiting for approval, each with **Approve**, plus **Approve all**. SATHEE MITRAs checked in but not out yet are listed as coming. A red number on **Attendance Record** in the menu shows the same count on every admin page.
- **Batch Exam Progress:** one bar per course, the average of each student's latest weekly (`performance`) test percentage per subject. Colours: 80+ dark green, 60–79 green, 40–59 yellow, 25–39 orange, under 25 red; "No Students" when empty.

**Timetable modal (upload, replace, remove)**
- Upload `.xls`, `.xlsx`, `.csv` or `.svg`. Spreadsheets are read as a **weekly grid** (a `Time`/`Timing`/`Period`/`Slot` column plus at least three weekday columns), a **month timetable with dated weeks** (several "1st Week / 2nd Week" blocks, each with dates under the day names; the page shows week buttons and each date gets that week's classes), or **long form** (`Day`, `Time`, `Subject/Class/Course`). SVGs are shown as an image.
- Cell styles understood: `JEE - Physics`, `Mathematics - RRB`, `Physics (JEE)`, `Quant/Maths / (SSC+RRB) SHYAM SIR` (subject, courses, then a visiting teacher or ONLINE), and `SSC/RRB-general math` (courses first). Common spelling slips (e.g. "knowedge", "gernernal science") and short names (Quant, GK, G.S.) are recognised; a cell with two subjects counts the first one. Lunch/break/recess, holidays and test-paper / doubt-solving slots are not classes.
- Timetables can be saved for every centre: HCL, Barmer and every SATHEE Kendra.
- Uploading saves to the server immediately. *Save / Sync to phone* re-syncs a local copy; *Remove* deletes it; *Template* downloads `hcl-sathee-timetable-template.xlsx`.
- The UI keeps a `localStorage` copy per centre and re-syncs it if the server copy is empty.

**Schedule modal (teaching plan)**
- Filters: Subject, Month, topic search. Columns: Topic, Planned Days, Start, End, Faculty, Completion bar, Status (Pending / In Progress / Completed; completion defaults to 0 / 50 / 100 when blank).
- Upload `.xls`, `.xlsx`, `.csv` with columns Subject, Month/Period, Topic/Chapter/Unit, Planned Days, Start Date, End Date, Faculty, Completion, Status. The month can be inferred from a title row, file name or dates. **Add Month** replaces existing rows for the months in the file, then auto-saves.
- **Delete** opens a month picker (deleting the last month deletes the whole schedule). **Export Schedule** downloads the filtered rows as XLSX or SVG. *Template* downloads `hcl-sathee-schedule-template.xlsx`.

### 10.3 Attendance Record

Filters: **Type** (Daily / Weekly / Monthly), **Centre** (fixed to the portal's own centre), **Role** (Student, SATHEE MITRA, SATHEE VISHIST), then **Show attendance**. Search, a date picker (Daily and Mitra views) and **Export (XLSX or SVG)** are in the toolbar.

- **Students:** Daily shows the Monday–Sunday week containing the chosen date; Weekly shows Week 1..n of the month; Monthly shows Jan–Dec. Weekly/monthly figures average the daily percentages. Each row shows %, a bar and a status (Excellent / Good / Average / Low). Export columns: `#`, Day/Week/Month, `Attendance (%)`, `Status`.
- **SATHEE MITRA:** Daily table with check-in and check-out selfies, times, GPS distance, the day's state (Present / Waiting for approval / No check-out / Absent / Leave) and a **Late check-out** tag. **Mark Attendance** approves a day (`PATCH /api/mitra-attendance/:userId/approve`); it needs both selfies and turns to **Expired** 7 days after check-out. Weekly/Monthly show the last 5 weeks/months using the rule in [§4.5](#45-attendance-kinds). Export is not yet available for this view.
- **SATHEE VISHIST:** the last 30 days of recorded visits (with class time), Approve / Approve all, and a note about visit days nobody answered. Weekly/Monthly are not available.
- **Leave Requests** (button → `/leave-requests`): cards with name, email, from/to dates, centre, reason and status, sorted newest first, with search and sort. **Approve** or **Reject** a *Pending* request; once reviewed it is locked (no comment field). Statuses: pending, approved, rejected.

### 10.4 Progress and Analytics

Two tabs.

**Students tab**
- *Overall:* highest and lowest student cards (by average progress) and a per-course table (student count, average, highest, lowest). **View Graph** per course opens a bar chart of the average % for a chosen test type (Weekly / Monthly / Six-monthly) across its three slots.
- *Individual:* pick a course, tick one or more students, choose a test type and press Go. Shows per-test subject marks (obtained/total), the change in percentage points between consecutive tests (green up, red down) and a bar + trend chart. Test type **Compare: Weekly vs Monthly vs Mid** shows the comparison graph and table for each selected student.

**Mentors tab**
- **Mentors Overview:** each non-Vishist Mitra's attendance over the last 7 days (days with an arrival ÷ 7). Badge colours: 95+ green, 85–94 yellow, below 85 red.
- **Sathee Vishist schedule:** toggle Mon–Sun chips to set each Vishist mentor's **available days** (saved immediately, rolled back on error).
- **Mentor details:** click a name for email, phone, centre and address; **Edit Days Available** edits days and the 10-digit phone number.

**Utilities (equipment)**
- Table of the centre's equipment: name, description, quantity, serial number.
- **Add Equipment:** name (required, ≤ 100 characters, picked from a ~200-item catalogue or typed freely), description (required, ≤ 250, auto-filled from the catalogue), quantity (integer ≥ 1), serial number (optional). The centre is taken from the current portal.

### 10.5 Users & Roles

- Table of **Name, Phone, Email, Role, Actions** with role tabs (All, Admin, Sathee Mitra, HCL Partner) and counts, search (name, email, phone) and sort. Admin users show in every portal; others only in their own centre.
- **Add User:** name, email, phone (10 digits) and role. The centre is the current portal's. The server creates the account with no password and emails the invite (subject *"Set up your HCL SATHEE account"*). Duplicate email or phone returns a conflict error. The form scrolls with the buttons always in view.
- **SATHEE VISHIST** (role): subject, **visit days** and an optional **visit time** (e.g. 4:45 – 5:45 PM). No login, no email. Leave days empty for a teacher whose days change each week (the timetable says when they teach). **Edit visits** changes them later.
- **Import users from Excel:** template download, preview with per-row problems, then import (each row follows the same rules as Add User).
- **Resend invite** (paper-plane icon, shown only while the user has no password).
- **Delete** with a confirmation modal.
- SATHEE MITRA editing (days, phone) happens from the Mentors tab in Analytics; SATHEE VISHIST visits from **Edit visits** here.

### 10.6 Students

- Table: S.No, full name (opens details), gender, centre, Kendra ID, Student ID, email, phone, course badge, delete. Search (name, ID, enrolment number, centre, course), course filter, sort, **8 rows per page**.
- **Add Student:** first/last name, gender (Male/Female/Other), course, subjects (locked compulsory subjects plus choice chips with per-course limits), category (General/OBC/SC/ST/EWS), email, phone (10 digits), father's and mother's names and phones (10 digits or blank), address. Student ID is read-only and auto-generated. The centre is the current portal. Marks and attendance start at 0.
- **Import Data:**
  - Source: upload `.xlsx/.xls/.csv` (first sheet only) **or** paste a Google Sheets link (sheet must be shared "Anyone with the link"; fetched by the server).
  - Download the **template** (`student-data-import-template.xlsx`). Required columns: *Name* (or *First Name*), *Gender*, *Email*, *Phone*, *Course*. Optional: Last Name, Category, Centre, Student ID, Enrollment No, Address, Father/Mother Name and Phone, Subjects (comma-separated; required for ICAR and CUET). Headers match loosely (e.g. "mobile", "roll no").
  - A preview marks each row *Ready* or shows its issue (missing name, bad gender/email/phone/course, bad parent phone, missing subjects). Phone numbers tolerate `+91` and a leading `0`.
  - **Import** sends all rows (max **500 per import**); the server re-validates each, skips bad ones, rejects duplicate emails inside the sheet, and returns a report of Imported / Failed / Total with per-row reasons.
- **Student details modal:**
  - *Student Details:* profile, parents, marks by test type (Weekly / Pre-Mid / Mid) as `obtained/total` with percentages, overall performance, per-subject attendance and overall attendance.
  - **Edit Details → Save:** name, student ID, gender, course, category, email, phone, centre, address, parents. Marks and attendance are read-only here.
  - *View Analytics:* attendance bars, a performance chart over up to three tests, and subject-wise percentages colour-coded like the dashboard.
  - **Delete** (trash) after confirmation.

### 10.7 Announcements

- Cards show title, a priority badge (High / Medium / Low), a two-line description, the posted date and attachment name. Search (title, description, category, date), category filter and sort.
- **Create / edit:** title (required), category (JEE, NEET, SSC, CLAT, CUET, General), priority (default Medium), **centres** (one or more; defaults to the current portal), description (required), optional attachment (PDF, DOC, DOCX, JPG, PNG; up to 10 MB). The first selected centre becomes the announcement's `centre`; the rest are stored as `other_centres`. `postedBy` is the Admin's name.
- When editing an announcement whose attachment has no stored file, the file must be re-attached.
- **View** shows full text and an Open/Download link, with an inline preview for PDFs and images. **Delete** asks for confirmation.
- On creation, all **Sathee Mitras** in the targeted centres receive a push notification ("New Announcement").

### 10.8 Queries

- All support queries from every centre, newest first, with title, status (Open / Replied), submitter name, email, role, centre, timestamp and description; a counter shows how many are pending.
- **Reply** to any query with a message. Multiple replies are allowed and shown in order. The submitter is notified by **push and email** (*"Re: <title>"*).

### 10.9 Kendra Report

A printable report for the current centre.

1. Choose a period, one or more courses (default all), then **Go**:
   - **This week** (current Mon–Sun), **Month** (any month), **Year** (Jan–Dec) or **Academic year** (Apr–Mar).
2. On screen:
   1. **Summary:** students, new admissions, average attendance, average test score, tests held and students at risk (attendance below 75% or average score below 35%), with the change against the previous period.
   2. For week and month reports, per course:
      - **Performance:** an average-score trend line, plus student × subject tables for the first four Performance tests in range (and, for Month, every Pre-Mid test). Cells show `obtained/total`, "Not Opted" if the subject was not chosen, and "0/0" if enrolled but no mark.
      - **Attendance:** a daily attendance trend up to today (days with no records count as 0%) and a per-student table with attendance % (present days ÷ working days since joining, see §4.5).
      - Courses with no students are listed in one line.
   3. For year reports, a **Year overview**: month-by-month attendance and average score, plus a per-student table (attendance, average score, tests taken) for each course.
   4. **Student engagement:** attendance spread (90%+, 75–89%, below 75%, none), students needing attention, low attendance with the longest absence streak, top and bottom 5 students, subject-wise average marks.
   5. **Mentors & centre activity:** days present for each Sathee Mitra (Vishists: days they taught), Vishist sessions and subjects, leave requests, queries raised and replied, and announcements posted. If one of these sources cannot be loaded, the report says so and still shows the rest.
   - Header: centre, Kendra ID, place, address, period dates, generated date.
3. **Export Report** produces an A4 **PDF** with the same sections (`hcl-sathee-<centre>-<period>-report-<date>.pdf`). A dialog lets the Admin include a **Sathee Mitra** list (name, email, phone) and/or a **Sathee Vishist** list.

---

## 11. HCL Partner operations

A Partner is a **read-only observer of their own centre**. After login they choose their centre's portal (any other portal shows "Restricted / Access denied") and land on the Partner dashboard.

Sidebar: **Dashboard, Attendance Record, Progress and Analytics, Students, Announcements, Query and Support, My Profile.** There is no "Other Centres" button, no export, and no create/edit/delete for students, announcements or equipment.

| Page | What the Partner can do |
|---|---|
| **Dashboard** | Yes/No push banner ("Get notified about Announcements and Query replies"); Students-by-Course chart, Daily/Weekly/Monthly attendance pie, Batch Exam Progress; Quick Actions to view Students, Attendance, **Timetable** and **Schedule** (view-only modals; empty state if none uploaded) |
| **Attendance Record** | Choose Type (Daily/Weekly/Monthly) and Role, then Go. **Student** attendance is fully available (same bands and calculations as the Admin view) with search and a date picker for Daily. The centre is fixed to the portal. No export, leave, photo or approve actions. The Sathee Mitra and Sathee Vishist role options are offered but currently return empty results for Partners (see [Known limitations](#18-known-limitations)) |
| **Progress and Analytics** | *Students tab:* Overall (highest/lowest, per-course table, per-course graph by test type) and Individual (course → students → test type). *Mentors tab:* Mentors Overview (7-day Mitra attendance) and a read-only Mentor Details modal; the Vishist day chips are disabled. *Utilities:* equipment table only (no Add Equipment) |
| **Students** | Search, course filter, sort, 8 per page. Open a student for details (profile, parents, marks per test type, per-subject attendance) and **View Analytics**. No add, import, edit or delete |
| **Announcements** | Read announcements targeted at their centre: search, category filter, sort, view full text and open/download attachments (PDF/image preview). No create/edit/delete |
| **Query and Support** | Submit a query (title and description, description ≤ 2000 characters). All admins are notified by push and email. Shows a contact card, up to three admin contacts with a prefilled Gmail compose link, and **Your queries** with admin replies (read-only, expandable) |
| **My Profile** | View name, email, phone, role, centre, member-since; **edit name, email and phone** (email and phone must remain unique; phone exactly 10 digits) |

---

## 12. Sathee Mitra operations

A Mitra is the operational user at a centre. After login they choose their centre's portal and land on the Mitra dashboard.

Sidebar: **Dashboard, Attendance Record, Progress and Analytics, Students, Test Marks, Announcements, My Profile.** (There is no Support page for Mitras in the UI.)

### 12.1 Dashboard

Same widgets as the Partner dashboard (banner "Get notified about Announcements by Admins", Students-by-Course, attendance pie, Batch Exam Progress) with these differences:
- **Add Students** in Quick Actions jumps to the Students page.
- **Classes not marked yet today** (with a *Mark now* button) and **"Did … come?"** cards for SATHEE VISHIST visits (shown once a Vishist's visit time has started).
- The **Timetable** and **Schedule** modals are editable: upload, replace, remove, save/sync, template download, delete a month, export the schedule. Rules are identical to the Admin section ([§10.2](#102-dashboard)), limited to the Mitra's own centre.

### 12.2 Attendance Record

A header bar offers **Attendance ▾** (My Attendance / Vishist Attendance), **MyRequests** and **Apply Leave**.

**Class attendance (default view)**
- **Today's Classes:** an expandable card built from the timetable for today (needs a grid timetable; SVG timetables and empty days show a message).
- **Mark Class Attendance:** day chips **Today / Yesterday / the day before** (a forgotten class can be marked up to 2 days late). All of the day's classes show straight away; Course, Subject and Time Slot filters only narrow them down. Combined batches are listed together (see [§4.2](#42-courses-and-subjects)), grouped by batch with headings.
- Everyone starts as **Present**; tap **A** for the absent ones, then **Save** once. The **topic** is filled in from the teaching schedule. Classes taught by a visiting teacher named in the timetable ask "**Came / Didn't come**" inside the class card.
- **Class photo proof:** **Take photo** opens the back camera inside the app (the phone's camera app can make Android close the portal); **From gallery** is a backup. Photos are shrunk on the phone before upload. Unsaved marks and topic are kept on the phone, so a reload never loses them.
- After a successful save the table is locked ("Saved"). Saving updates each student's per-subject attendance roll-up.
- Below is the **Attendance Record** table (Type, Role, Go, search, date picker, export). Roles: **Student**, **My Attendance** (own row: arrival, departure, "Present" once an Admin approves; weekly/monthly show the last 5 periods) and **Sathee Vishist** (Daily only, availability days). Approve buttons are Admin-only here and Mitra-view export is not yet available.

**My Attendance (check-in and check-out)**
- One big button: **Check in**, later **Check out**. It opens a selfie camera **inside the app** (with the phone's camera app as a backup). Time and GPS location are saved automatically; the server refuses a location too far from the Kendra (see [§4.5](#45-attendance-kinds)).
- If anything fails, the selfie is kept, so **Try again** needs no new photo. With **no internet**, the check-in is saved on the phone with the time the selfie was taken and sent automatically when the network is back (accepted within 24 hours).
- **Forgot to check out?** The next time the card opens it asks for that day's check-out selfie first (**Check out for Tuesday**), tagged *Late check-out*; then today's check-in works.
- On a laptop or computer the card says to check in from a phone (no GPS on computers).
- An Admin must **approve** the day within 7 days of check-out for it to count as Present. **My month** shows the calendar, attendance %, present / waiting / absent / leave.

**SATHEE VISHIST visits**
- On a Vishist's visit day (after their visit time, if set) the SATHEE MITRA sees "**Did <name> come?**": **Yes, came** (optional topic and in-app photo) or **Didn't come**. Unanswered visits stay for 7 days. Only an Admin approves.

**Apply Leave / MyRequests**
- **Apply Leave:** From and To dates (default today; To cannot precede From), live day count and a **reason (max 1000 characters)**. All Admins receive a push notification.
- **MyRequests** lists your requests with date range, reason and status (Pending / Approved / Rejected). Decisions are made by an Admin and are read-only for the Mitra.

### 12.3 Progress and Analytics

Students tab only (Overall and Individual views, per-course graphs). The Mentors tab and "Add Equipment" are not available; Utilities is a view-only equipment table.

### 12.4 Students

Full list features (search, course filter, sort, 8 per page) plus:
- **Add Student** and **Import Data** exactly as described for Admins ([§10.6](#106-students)). The centre defaults to the portal's centre.
- **Delete** a student (trash icon with a "Delete Student?" confirmation), restricted to the Mitra's own centre by the server.
- The details modal is read-only (profile, parents, marks, attendance) but **View Analytics** is available.

### 12.5 Test Marks

- Choose **Type** (Performance-Weekly / Pre-Mid-Monthly / Mid-Six months), **Course** (remembered between visits), **Test** and **Student** (filtered by course).
- **+ Add** creates a new test (name only; auto-numbered per course and centre). Typing a name that already exists selects that test; a student's name is refused. The test list shows how many students already have marks in each test. A test can be **deleted** with confirmation, which also deletes its saved marks.
- **Manual entry:** one row per subject of the student's course (RRB: Mathematics, General Intelligence & Reasoning, General Science), with *Marks Gained*, *Total Marks* and a live *Percentage*, plus Grand Total, Max Marks and Average %. Decimals and negative marking are allowed (not below minus the total; obtained ≤ total, total > 0). When **Save** is grey, a note under it says exactly what's missing. Choosing the test after typing the marks keeps them.
- If marks already exist for that test/type/subject, the Mitra is asked to confirm the **override**.
- Optionally attach the **answer sheet** (PDF, image, DOC or DOCX, up to 15 MB) stored in Supabase Storage.
- Saving writes every subject row (upsert on test, student, type and subject) and records who entered it. These marks feed the dashboards, analytics and Kendra Report.

### 12.6 Announcements

Read-only, same as Partner: announcements targeted at their centre, with search, category filter, sort and attachment preview. A push notification is sent when a new one is posted for their centre.

### 12.7 My Profile

As for Partners (view and edit name, email, phone) plus **Available Days** (read-only, set by an Admin), and a panel listing the centre's **SATHEE VISHISTs** with their visit days.

### 12.8 SATHEE VISHIST (visiting teacher)

A SATHEE VISHIST is its own role with **no login**. The Admin adds them (subject, visit days, optional visit time). On their visit day the Kendra's SATHEE MITRA answers whether they came; a teacher named in the timetable (e.g. "SHYAM SIR") is asked about inside that class's card and linked to the Vishist whose name starts the same. Only an Admin approves visits. Vishists are excluded from the "Mentors Overview".

---

## 13. Notifications and emails

### Web Push (browser notifications)

- Opt-in via the **Yes/No + Save** banner on each dashboard. Saving *Yes* asks the browser for permission, registers `/push-sw.js`, subscribes with `VITE_VAPID_PUBLIC_KEY` and stores the subscription on the user (`PATCH /api/users/me/push-subscription`). *No* unsubscribes and deletes it. If permission is already granted, the subscription is silently refreshed on each dashboard visit.
- The service worker shows the notification (title, body, `/favicon.svg`) and, on click, focuses an open tab or opens the app.
- Multiple devices per user are supported (subscriptions are de-duplicated by endpoint). Failed sends are logged and skipped.

| Event | Push to | Email to |
|---|---|---|
| New announcement | Sathee Mitras in the targeted centres | — |
| New leave request | All Admins | — |
| New support query | All Admins | All Admins (*"New partner query submitted"*) |
| Admin replies to a query | The query's author | The query's author (*"Re: <title>"*) |
| User account created / invite resent | — | The new user (*"Set up your HCL SATHEE account"*) |
| Forgot-password request | — | The requesting user (*"Your HCL SATHEE verification code"*) |

Leave decisions and attendance approvals do not currently trigger notifications.

### Email

Sent through the **Gmail API** using OAuth2 (`EMAIL_*` variables). If Gmail is misconfigured the API still returns success for the action and logs the failure; when creating a user the response includes `emailSent`, `emailError` and a copyable `passwordSetupLink`. A Gmail `invalid_grant` error means `EMAIL_REFRESH_TOKEN` has expired and must be regenerated.

**Deliverability.** Emails are built in `Server/src/Utils/sendEmail.js` to look like ordinary transactional mail: plain layout with no banner graphics, a single setup link (shown once in the HTML and once in the plain-text part), the portal address spelled out so recipients can verify it, no "click below / urgent" wording, UTF-8 content encoded as base64 with RFC 2047-encoded subjects, a `Message-ID`, and every user-supplied value HTML-escaped. The sender's display name is set to *SATHEE Admin*, but Gmail replaces it with the account's **Settings → Accounts and Import → Send mail as** name, so set that name in the sending Gmail account.

Whether a message lands in Inbox or Spam is still decided per recipient by Gmail, and a new sending address has no reputation yet. For consistently good delivery, send from a custom domain through a transactional provider (Resend, Brevo, SendGrid) with SPF, DKIM and DMARC configured, and host the portal on that domain instead of `*.vercel.app`. Until then, ask new users to check Spam and mark the message "Not spam".

---

## 14. REST API reference

Base URL = `VITE_API_URL`. All routes except `/` and `/api/auth/*` require `Authorization: Bearer <JWT>`. Responses are JSON: `{ "success": true, ... }` or `{ "success": false, "message": "..." }`. "Any role" means Admin, Partner or Mitra; centre-scoped for non-Admins.

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/` | public | Simple alive check |
| GET | `/api/health` | public | `{ok, database, version, databaseUpdatesMissing}`: `version` is the deployed Git commit; `databaseUpdatesMissing` lists SQL files from [§7.3](#73-one-time-sql-updates) not yet run |
| **Auth** | | | |
| POST | `/api/auth/login` | public (8/min) | `{email, password}` → `{token, user}` (`user.lastLoginAt` is the previous login) |
| GET | `/api/site-notice` | public | → `{notice}` (login page notice, or null) |
| PUT | `/api/site-notice` | admin | `{message, level: "info"|"warning"}`; empty message removes it |
| POST | `/api/auth/create-password` | public | `{token, password}` from invite link |
| POST | `/api/auth/forgot-password/request-otp` | public (8/min) | `{email}` |
| POST | `/api/auth/forgot-password/verify-otp` | public (8/min) | `{email, otp}` → `{resetToken}` |
| POST | `/api/auth/forgot-password/reset` | public (8/min) | `{resetToken, password}` |
| **Public summary** | | | |
| GET | `/api/public/kendras` | public (60/min per address) | `{updated, kendras: [{id, name, district, state, partner, students}]}`: every Kendra with its place, CSR partner and **number** of students. No personal data: only the `centre` of each student is read. Kept in memory for 10 minutes. Used by the SATHEE IIT Kanpur website for its Kendra map. Kendra names and partners are in `Server/src/Utils/publicKendras.js` |
| **Centres** | | | |
| GET | `/api/centres` | any | Defaults + custom |
| GET | `/api/centres/overview` | Admin | Headcounts per centre |
| POST | `/api/centres` | Admin | `{name}` |
| PATCH / DELETE | `/api/centres/:id` | Admin | Custom centres only, and only while empty |
| **Users** | | | |
| GET | `/api/users/me` | any | Current user |
| PATCH | `/api/users/me` | any | `{name, email, phone}` |
| PATCH / DELETE | `/api/users/me/push-subscription` | any | `{subscription}` / `{endpoint}` |
| GET | `/api/users/vishist` | any | Vishist mentors (centre-scoped; Admin may pass `?centre=`) |
| GET | `/api/users/admins` | any | Admin users (for contact card) |
| GET | `/api/users` | any | Admin: all. Others: Mitras in their centre. Supports `limit`, `cursor` |
| POST | `/api/users` | Admin | Create + send invite |
| POST | `/api/users/:id/resend-invite` | Admin | Only if no password yet |
| PATCH / DELETE | `/api/users/:id` | Admin | name, phone, centre, availableDays, isVishist, subject, visitTime |
| POST | `/api/users/import` | Admin | Users from Excel rows |
| **Students** | | | |
| GET | `/api/students` | any | Enriched with subject records; supports `limit`, `cursor` |
| POST | `/api/students` | Admin, Mitra | |
| POST | `/api/students/import` | Admin, Mitra | `{students: [...]}` max 500 |
| POST | `/api/students/import/fetch-sheet` | Admin, Mitra | `{url}` → `{csv}` |
| PATCH / DELETE | `/api/students/:id` | Admin, Mitra | Centre-scoped for Mitra |
| **Performance and class attendance** (`/api/students/performance`) | | | |
| GET | `/` | any | All students with performances, attendance, test marks |
| POST | `/performance`, `/attendance` | Admin | Add subject performance / attendance |
| GET | `/daily-attendance` | any | `?date&subject&time&centre` |
| POST | `/daily-attendance` | Admin, Mitra | Multipart, optional `photo` (image ≤ 8 MB) |
| GET | `/attendance-summary` | any | `?period=daily|weekly|monthly&date&centre` |
| GET | `/attendance-range` | any | `?from&to&centre` (per-day totals) |
| GET | `/attendance-detail` | Admin | Raw per-student records for reports |
| **Mitra and Vishist attendance** | | | |
| GET | `/api/mitra-attendance` | any | `?date=` or `?from&to`; centre-scoped |
| GET | `/api/mitra-attendance/open-checkout` | Mitra | → `{openCheckout}`: a day in the last 7 with a check-in and no check-out, or null |
| POST | `/api/mitra-attendance/upload` | Mitra | Multipart `photo`, `type=arrival|departure`, `date`, `latitude`, `longitude`, `accuracy`, optional `capturedAt` (offline). A missing check-out gives `409 {openCheckout}` on check-in; a past `date` with `type=departure` uploads that late check-out |
| PATCH | `/api/mitra-attendance/:userId/approve` | Admin | `{date}`; needs check-in and check-out, within 24 h of check-out, once |
| GET | `/api/vishist-attendance` | Admin, Mitra | `?date` or `?from&to`, `centre`, `status` |
| GET | `/api/vishist-attendance/due` | Admin, Mitra | Visits from the last 7 days nobody answered yet |
| POST | `/api/vishist-attendance` | Admin, Mitra | Multipart; `vishistUserId, date, came`, optional `topicTaught`, `photo` |
| POST | `/api/vishist-attendance/class` | Admin, Mitra | `{date, time, subject, teacher, came}` from the class card |
| PATCH | `/api/vishist-attendance/:id/approve` | Admin | |
| **Leave** | | | |
| POST | `/api/leave-requests` | Mitra | `{fromDate, toDate, reason ≤ 1000}` |
| GET | `/api/leave-requests/mine` | Mitra | |
| GET | `/api/leave-requests` | Admin | |
| PATCH | `/api/leave-requests/:id/status` | Admin | `{status: approved|rejected}`, once |
| **Tests and marks** (`/api/test-marks`) | | | |
| GET / POST | `/tests` | Admin, Mitra | List by `?course&centre` / create |
| DELETE | `/tests/:id` | Admin, Mitra | Deletes the test and its marks |
| POST | `/` | Admin, Mitra | Multipart `answerSheet` (≤ 15 MB) + `records` |
| GET | `/test-type-progress` | Admin, Mitra | `?course&testType&centre` |
| GET | `/course-marks` | Admin | Raw marks for reports |
| **Content** | | | |
| GET | `/api/announcements` | any | Filtered to the user's centre |
| POST | `/api/announcements` | Admin | Multipart `attachment` ≤ 10 MB |
| POST / PUT / DELETE | `/api/announcements/:id` | Admin | Update (POST preferred for multipart) / delete |
| GET | `/api/equipments` | any | Centre-scoped |
| POST | `/api/equipments` | Admin | |
| GET | `/api/schedules`, `/api/timetables` | any | `?centre=` |
| PUT / DELETE | `/api/schedules`, `/api/timetables` | Admin, Mitra | Own centre for Mitra; 3 MB body |
| **Support** | | | |
| POST | `/api/support-queries` | any | `{title, description ≤ 2000}` |
| GET | `/api/support-queries/mine` | any | Own queries |
| GET | `/api/support-queries` | Admin | All queries |
| POST | `/api/support-queries/:id/reply` | Admin | `{message}` |

Error codes used: `400` validation, `401` missing/invalid token or bad credentials, `403` role or centre denied, `404` not found, `409` duplicate/already reviewed, `413/422` import size/empty, `429` rate limit, `502` upstream (Gmail/Sheets), `503` server busy (uploads).

---

## 15. Frontend internals

- **Routing and guards (`App.jsx`)**: three route families: Admin (`/dashboard`, `/attendance`, `/leave-requests`, `/analytics`, `/users`, `/students`, `/announcements`, `/queries`, `/report`, `/centres`), Partner (`/partner/*`) and Mitra (`/mitra/*`). A guard redirects to `/portals` unless the role, selected portal and centre access all match. `/create-password` and `/forgot-password` render outside the guard. Pressing **Enter** in a form field moves to the next field and submits on the last.
- **Portal selection and remount**: the chosen portal is stored in the session; pages are keyed by portal so they refetch when the portal changes.
- **API layer**: `services/apiClient.js` (Axios, 60 s timeout, Bearer token, global 401 handler). Auth calls use `utils/apiRequest.js`, which retries for Render cold starts (90 s timeout, up to 3 retries, 2.5 s apart, on network errors and 502/503/504).
- **Storage keys**: `sessionStorage`: `hcl_sathee_auth_token`, `hcl_sathee_session`. `localStorage`: `hcl_sathee_remember_me`, `sathee_notifications_pref`, `sathee_custom_dashboards`, `testMarks_course`, `hcl_sathee_timetable_<CENTREKEY>`, `hcl_sathee_schedule_<CENTREKEY>`.
- **Exports**: tables export to **XLSX** or **SVG** (`utils/exportTable.js`, `exportAttendance.js`); the Kendra Report exports **PDF** (`utils/centreReportPdf.js`); templates for students, timetable and schedule are downloadable spreadsheets (`utils/uploadTemplates.js`).
- **Images**: photos are compressed client-side (`utils/compressImage.js`) before upload; the in-app camera (`Components/Attendance/SelfieCamera.jsx`, front or back camera) uses `getUserMedia` (HTTPS or localhost required).
- **After an update**: if a page file of the old version is gone, the app reloads itself once (`utils/newVersion.js`); any crash shows a **Reload** screen instead of a blank page (`Components/AppErrorBoundary.jsx`).
- **Offline check-ins** are kept in IndexedDB (`utils/offlineCheckIns.js`) and sent when the network returns; unsaved class marks are kept in `localStorage` (`sathee_class_draft:*`).
- **Styling**: Tailwind CSS 4; icons from lucide-react; charts from Recharts.
- **Centre data**: the Admin dashboards fetch a centre's records and filter them in the browser with `matchesPortalCentre`.

---

## 16. Deployment

### Releasing a change (day-to-day)
Work happens on a branch; to put it live:
1. **Supabase:** if the change adds a SQL file, run it first (SQL Editor → paste → Run).
2. **GitHub:** open the compare page (`main...<branch>`) → **Create pull request** → **Merge** → **Confirm**.
3. **Render:** **Manual Deploy → Deploy latest commit** (needed for server changes).
4. **Vercel** deploys the website by itself from `main` (use **Redeploy** if it doesn't).
5. Check `https://hcl-sathee-tsgk.onrender.com/api/health`: `version` should be the new commit and `databaseUpdatesMissing` should be `[]`.

### Supabase
Run `Server/supabase/schema.sql` and the files in [§7.3](#73-one-time-sql-updates), create the `sathee-uploads` bucket, and copy the URL and `service_role` key. Plans are billed per **organisation**; adding members to the organisation never changes the project URL or keys. Never delete the organisation unless you intend to destroy the project.

### Render (API)
- New **Web Service** from the GitHub repo. **Root Directory** `Server`, **Build Command** `npm install`, **Start Command** `npm start` (there is no `render.yaml`; these are dashboard settings).
- Add all Server environment variables from [§6](#6-environment-variables).
- The live service runs on a **Standard** (paid) instance, which stays awake. Free instances sleep after ~15 minutes idle (first request can take 30–50 s, which the login screen tolerates).
- `onrender.com` subdomains are globally unique. Deploying a second service from the same repo gives a different URL, so update `VITE_API_URL` on Vercel if you move the API.

### Vercel (Client)
- Import the same repo with **Root Directory** `Client` (Vite; build `npm run build`, output `dist`). `vercel.json` rewrites every path except `/assets/` to `index.html` and caches `/assets/` for a year.
- Set `VITE_API_URL` (the Render URL) and `VITE_VAPID_PUBLIC_KEY` for Production (and Preview). **Redeploy after changing them.**
- Deployments run automatically on every push to `main`.

### Cross-service checklist

| If this changes… | …update this |
|---|---|
| Website URL (Vercel or a custom domain) | `CLIENT_URL` on Render (invite links); CORS already accepts any `*.vercel.app`, a custom domain must be added in `Server/src/index.js`; the table at the top of this README |
| Render URL | `VITE_API_URL` on Vercel (+ redeploy) |
| VAPID key pair | Both `VAPID_*` on Render **and** `VITE_VAPID_PUBLIC_KEY` on Vercel; existing browser subscriptions stop working until users re-subscribe |
| `JWT_SECRET` | Everyone is logged out; outstanding invite links become invalid |
| Sending Gmail account | Whole `EMAIL_*` bundle (client ID/secret and refresh token belong to that account's Google Cloud OAuth app) |
| Supabase project | `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on Render; re-run `schema.sql`, recreate the bucket |

### Handing the project to someone else
- **Vercel** supports *Transfer Project* between teams (env vars and history move; the `.vercel.app` URL may change if the name is taken).
- **Render** has no project transfer: the new owner deploys a new service from the repo and re-enters every environment variable. Reuse the same `JWT_SECRET` and VAPID keys to avoid logging users out or breaking push.
- **Supabase**: promote the new person to **Owner** in the organisation, then leave. Do not delete the organisation.

---

## 17. Scripts and tests

**Tests** (`npm test` in `Server/`): 24 test files using stand-in database and email, covering among others: check-in location and laptop message (`roughLocation`), forgotten check-out (`lateCheckout`), check-out saving (`mitraCheckout`), never sending a generated `id` (`noIdResend`), storage file names (`storagePath`), timetables for every centre (`timetableCentres`), duplicate test names (`duplicateTests`), missing SQL updates (`databaseCheck`), class teachers and Vishist visits/times (`classTeacher`, `vishistVisits`, `vishistEndpoints`), attendance date rules, student IDs/duplicates/optional email, passwords and rate limits, combined batches, centre matching, user import, the public Kendra summary, support queries and email encoding. All pass.

There are no maintenance scripts. The three old Firebase-era scripts (attendance cleanup, password re-hash, dummy-student seeder) were removed because they depended on Firebase, which is gone. To load sample students, use **Import Data** on the Students page with the downloadable template.

---

## 18. Known limitations

These are accurate to the current code and are good candidates for follow-up work:

1. **Laptop check-ins:** computers have no GPS; their guessed location can be kilometres off. Check-in from a phone is recommended (HCL Jharkhand allows 2 km for this reason).
2. **`GET /api/students`** still enriches each student with three separate queries (an N+1 pattern); `GET /api/students/performance` was already batched. With many students the Students page will be slower than the dashboard.
3. **Partner attendance for Mitras/Vishists** is offered in the UI but returns no data for Partners because the page never loads Mitra records for that role.
4. **Client-side centre filtering for Admins.** Admin dashboards fetch all centres' rows and filter in the browser; fine at current scale.
5. **Announcement categories** differ between the filter (includes IPBS, ICAR, RRB) and the create form (JEE, NEET, SSC, CLAT, CUET, General). The 10 MB attachment limit is enforced only on the server.
6. **Multi-subject timetable cells** ("Exercise of reasoning and math") save attendance under the first subject named.
7. **No Mitra self-service for support queries** in the UI, and leave decisions do not notify the Mitra.
8. **Legacy naming:** `Utils/firestoreHelpers.js` now only contains date helpers; some comments still mention Firestore.
9. **Remember me** stores the password base64-encoded in `localStorage`; treat it as convenience, not security, and consider removing it.

---

## 19. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Login says "Server is waking up" | Render free instance is starting; wait up to ~90 s or use a paid plan |
| `Supabase Connection Failed` on boot | `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` missing or wrong |
| `permission denied for table …` from Supabase | The grants block in `schema.sql` was not run; re-run the script |
| "Invalid credentials" though the password is right | Check the email for typos, or reset the password with *Forgot password* |
| Invite email not received | Check the recipient's **Spam** folder first. Otherwise Gmail OAuth is not configured or returned `invalid_grant`: use the setup link shown in the Add User result and regenerate `EMAIL_REFRESH_TOKEN` |
| Invite link "expired" | Links last 24 h; use **Resend invite** |
| Push toggle says notifications are not configured/enabled | `VITE_VAPID_PUBLIC_KEY` missing in the client build (redeploy after adding), or the browser blocked notifications |
| Push never arrives | Server `VAPID_*` missing or not matching the client key; subscriptions created with an old key must be re-enabled |
| Everyone logged out unexpectedly | `JWT_SECRET` changed |
| Uploads fail with "server busy" | More than `MAX_CONCURRENT_UPLOADS` uploads at once; retry |
| Photos/attachments stored inline | Storage upload failed (bucket missing or wrong name); check `SUPABASE_STORAGE_BUCKET` |
| Camera does not open for attendance | Needs HTTPS (or localhost) and camera permission (phone Settings → Apps → Chrome/SATHEE → Permissions → Camera → Allow) |
| "You seem to be about N m from the Kendra" | Weak GPS indoors: step near a window and Try again; on a laptop, check in from a phone |
| Blank page right after an update | Old version still open; the app now reloads itself. If not, close and reopen the portal |
| A change isn't on the live site | Check `/api/health` `version`; merge on GitHub, then Render Manual Deploy / Vercel Redeploy |
| `databaseUpdatesMissing` lists a file | Run that file from `Server/supabase/` in the Supabase SQL Editor |
| Timetable class says "Course not specified" | Write cells like `Physics (JEE)`, `Mathematics - RRB` or `SSC/RRB-Maths` |
| Test Marks **Save** is grey | Read the note under the button (usually: choose the test first) |
| CORS error from a custom domain | Add the origin to the CORS list in `Server/src/index.js` (only `*.vercel.app` and localhost are allowed by default) |
| Frontend still calls the old API after changing `VITE_API_URL` | Vercel needs a redeploy (values are baked in at build time) |

---

## 20. Recent changes (Nov–Dec 2026)

- **Platforms:** SATHEE Kendras page (17 Kendras, IIT Kanpur) and SATHEE Barmer card; users open only their own platform; CSR PARTNER label on SATHEE portals; fixed centre per portal.
- **SATHEE MITRA check-in:** in-app selfie camera, GPS check on the server, offline check-ins, laptop warning, forgotten check-out uploaded next day, stricter attendance % (present = in + out + approved).
- **Admin:** "Waiting for your approval" card with Approve / Approve all and a red count in the menu; Excel user import.
- **SATHEE VISHIST:** own role without login, visit days and time, "Did they come?" card, teacher check inside the class card, admin-only approval.
- **Class attendance:** all classes shown at once, up to 2 days late, topic from the schedule, in-app class photo, marks kept on the phone, combined batches grouped by heading.
- **Timetables:** month timetables with dated weeks, Ghatshila and Barmer cell styles, saving for every centre.
- **Tests and marks:** RRB papers (Maths, Reasoning, General Science), decimals and negative marks, no duplicate or student-named tests, Compare graph (student details and Progress and Analytics).
- **Reliability:** 200 simultaneous logins, per-account rate limits, safe storage file names, no `id` sent on saves, self-reload after updates, `/api/health` with version and missing SQL updates.

