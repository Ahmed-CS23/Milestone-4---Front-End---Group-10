# UniRide

UniRide is a ride-sharing web app for the KFUPM community. Drivers post trips, riders request seats, and riders pay with ride credits instead of money. Administrators review vehicles and handle reports.

SWE 363, Term 261, Group 10. The front end is built with React and the back end with Node.js, Express and MongoDB.

## Setup

You need Node.js 20.19 or newer, Git, and a MongoDB database (MongoDB Atlas or a local MongoDB server).

Clone the repository:

```bash
git clone https://github.com/Ahmed-CS23/Milestone-4---Front-End---Group-10.git
cd Milestone-4---Front-End---Group-10
```

Start the back end:

```bash
cd server
npm install
copy .env.example .env
npm run seed
npm start
```

On macOS or Linux, use `cp` instead of `copy`. Fill in `.env` before running `npm run seed`. The seed command loads the sample data, and `npm start` runs the API at `http://localhost:5000/api`.

Start the front end in a second terminal, from the project folder:

```bash
npm install
npm start
```

The app opens at `http://localhost:1234`. Keep both terminals running. If PowerShell blocks `npm`, use `npm.cmd`.

### Environment variables

These go in `server/.env`. Never commit this file.

| Variable | Example | Purpose |
|---|---|---|
| `MONGO_URI` | `mongodb://127.0.0.1:27017/uniride` | MongoDB connection string. For Atlas, copy it from Connect > Drivers. |
| `JWT_SECRET` | any long random text | Used to sign login tokens |
| `PORT` | `5000` | API port. The front end expects 5000. |
| `CLIENT_URL` | `http://localhost:1234` | Front-end address allowed by CORS |

## Usage

After running `npm run seed`, you can sign in with these accounts. The password for all of them is `password123`, except the administrator.

| Email | Account |
|---|---|
| ahmed.a@kfupm.edu.sa | Driver with an approved vehicle |
| faisal.a@kfupm.edu.sa | Rider |
| majed.o@kfupm.edu.sa | Rider with an accepted seat |
| yasser.h@kfupm.edu.sa | Driver whose vehicle is waiting for review |
| nawaf.h@kfupm.edu.sa | Email not verified |
| rayan.f@kfupm.edu.sa | Suspended |
| noura.admin@kfupm.edu.sa | Administrator (password `admin1234`), signs in at `/admin/sign-in` |
| omar.admin@kfupm.edu.sa | Second administrator (password `admin1234`), for approving credit adjustments |
| s202267890@kfupm.edu.sa | Hamad S., vehicle waiting for review |

Refreshing the page signs you out, so use the links in the app to move between pages. Run `npm run seed` again to reset the database.

## API

The base URL is `http://localhost:5000/api`. Requests and responses use JSON.

### Authentication

Signing in returns a `token`. Routes marked "Yes" under Login need it in this header:

```
Authorization: Bearer <token>
```

### Errors

Errors return a status code and a message:

```json
{ "error": "Email or password is incorrect." }
```

Form errors also list the problem with each field:

```json
{ "error": "Fix 2 fields to continue", "fields": { "email": "Use your KFUPM email address (…@kfupm.edu.sa).", "password": "Password must be at least 8 characters." } }
```

| Code | Meaning |
|---|---|
| 400 | Invalid input |
| 401 | Not signed in, or wrong email or password |
| 403 | Not allowed |
| 404 | Not found |
| 409 | Already exists |
| 410 | Verification link expired |
| 429 | Link resent too soon |
| 500 | Server error |

### Testing

Postman collections are in `server/postman/`. Run `npm run seed` before each run, because the tests change the data. To run one from the terminal: `npx newman run server/postman/admin.json`.

### Accounts routes

| Method | Route | Login | Description |
|---|---|---|---|
| POST | /auth/signup | No | Create an account |
| POST | /auth/verify | No | Verify the email and add 2 starting credits |
| POST | /auth/resend | No | Send a new verification link |
| POST | /auth/signin | No | Sign in as a rider or driver |
| POST | /auth/admin/signin | No | Sign in as an administrator |
| POST | /auth/signout | Yes | Sign out |
| GET | /auth/me | Yes | Get the signed-in user |
| GET | /users/:id | Yes | Get a user's profile and reviews |
| PATCH | /users/me/vehicle | Yes | Submit a vehicle for review |
| GET | /notifications | Yes | Get my notifications |
| PATCH | /notifications/:id/read | Yes | Mark a notification as read |
| PATCH | /notifications/read-all | Yes | Mark all notifications as read |
| GET | /messages/:tripId | Yes | Get the messages for a trip |
| POST | /messages/:tripId | Yes | Send a message |
| POST | /reports | Yes | Report a user |

### Rider routes

| Method | Route | Login | Description |
|---|---|---|---|
| GET | /trips | Yes | Search trips (`origin`, `destination`, `date`) |
| GET | /trips/:id | Yes | Get trip details |
| POST | /bookings | Yes | Request a seat |
| DELETE | /bookings/:id | Yes | Cancel a request |
| GET | /bookings/mine | Yes | Get my rides |
| POST | /bookings/:id/rating | Yes | Rate the driver |
| GET | /credits | Yes | Get my credits and history |
| POST | /alerts | Yes | Save a search alert |

### Driver routes

Every driver route needs a signed-in user. Posting, editing and recurring trips also need an approved vehicle (`vehicleStatus` is `approved`), or they return `403`. A driver can only see and change their own trips and the requests on them.

| Method | Route | Body | Description |
|---|---|---|---|
| GET | /driver/trips | | My trips, oldest departure first, with the requests on each trip |
| POST | /driver/trips | `origin`, `destination`, `pickup`, `departure` (`YYYY-MM-DDTHH:MM`), `seats`, `note` | Post a trip |
| GET | /driver/trips/:id | | One trip with its requests and passengers (driver only) |
| PATCH | /driver/trips/:id | any of the post fields | Edit before departure; accepted riders are told what changed |
| DELETE | /driver/trips/:id | `reason` (optional) | Cancel; releases every held credit and tells the riders |
| PATCH | /driver/bookings/:id/accept | | Accept a request; takes one seat |
| PATCH | /driver/bookings/:id/decline | `reason` (optional, ≤ 200) | Decline a request; releases the held credit |
| POST | /driver/trips/:id/complete | `noShows`: booking ids | Mark as completed, from departure to 48 hours after |
| POST | /driver/trips/:id/ratings | `ratings`: `[{ riderId, stars, review }]` | Rate riders who travelled, within 7 days |
| GET | /driver/schedule | | My class schedule |
| PUT | /driver/schedule | `schedule`: `[{ day, start, end, course }]` | Save my class schedule |
| POST | /driver/recurring | `trips`: `[{ origin, destination, pickup, departure, seats }]` | Create a weekly series, all or nothing |

Rules the server checks (the same rules as the Drive pages):

- Origin and destination must be different. Seats go from 1 to the car's capacity. The note is 200 characters or fewer.
- The departure must be in the future, and no other open trip of the same driver can leave within 60 minutes (`409`).
- Seats can't go below the riders already accepted.
- A trip still open 48 hours after departure expires. No credits move, and every held credit is released.
- Completing a trip: each rider who travelled spends their held credit, a no-show's credit is not returned, and the driver earns 1 credit per rider who travelled.
- Ratings: 1 to 5 stars, review up to 300 characters, one rating per rider per trip, only within 7 days of completion.
- Recurring trips must end on or before 17 Dec 2026 (end of Term 261). If one trip fails, nothing is saved.

**Post a trip:** `POST /driver/trips`

```json
{ "origin": "Al-Khobar", "destination": "KFUPM Gate 2", "pickup": "Rashid Mall", "departure": "2026-12-08T10:00", "seats": 3, "note": "I leave on time." }
```

Response `201`:

```json
{ "trip": { "id": "t1765011000000-1", "driverId": "u2", "origin": "Al-Khobar", "destination": "KFUPM Gate 2", "pickup": "Rashid Mall", "departure": "2026-12-08T10:00", "seats": 3, "seatsLeft": 3, "note": "I leave on time.", "status": "open" } }
```

Errors: 400 with `fields` (the same keys as the form: `origin`, `destination`, `pickup`, `time`, `seats`, `note`), 403 without an approved vehicle, 409 when another trip leaves within 60 minutes (`fields.conflict` explains which one).

**Accept a request:** `PATCH /driver/bookings/b4/accept` returns `200`:

```json
{ "booking": { "id": "b4", "tripId": "t4", "riderId": "u3", "status": "accepted" }, "seatsLeft": 1, "full": false }
```

Errors: 403 if it isn't your trip, 404 if the request doesn't exist, 409 if it is no longer pending, the trip left, or no seats are left.

**Complete a trip:** `POST /driver/trips/t4/complete` with `{ "noShows": ["b5"] }` returns `200`:

```json
{ "trip": { "id": "t4", "status": "completed" }, "earned": 1, "riders": [{ "bookingId": "b4", "riderId": "u3", "travelled": true }, { "bookingId": "b5", "riderId": "u1", "travelled": false }] }
```

Errors: 400 if a no-show is not an accepted rider, 409 before departure, after 48 hours (the trip expired) or if it is already completed.

**Rate riders:** `POST /driver/trips/t4/ratings`

```json
{ "ratings": [{ "riderId": "u3", "stars": 5, "review": "Was on time." }] }
```

Response `201`: `{ "ratings": [{ "id": "…", "tripId": "t4", "fromId": "u2", "toId": "u3", "stars": 5, "review": "Was on time." }] }`. Errors: 400 for invalid stars or a review over 300 characters, 403 for a rider who didn't travel, 409 before completion, after 7 days, or for a second rating.

**Save the class schedule:** `PUT /driver/schedule`

```json
{ "schedule": [{ "day": "Sun", "start": "08:00", "end": "09:15", "course": "SWE 363" }] }
```

Response `200`: the saved schedule, sorted by day and time. Errors: 400 with `fields.row1`, `fields.row2`… for each row that has a problem.

**Recurring trips:** `POST /driver/recurring` returns `201` with `{ "seriesId": "s…", "count": 26, "trips": [ … ] }`. Every trip gets the same `seriesId`. Errors: 400 for an invalid trip (the message names the trip), 409 if a trip clashes with another trip within 60 minutes.

Test them with `npx newman run server/postman/driver.json` after `npm run seed`. The rider routes must be mounted too, because the collection books seats as two riders before the driver accepts and declines them.

### Admin routes

Every admin route needs an administrator token (`POST /auth/admin/signin`). A rider or driver token gets `403`, no token gets `401`. Every action that changes data, and every trip an administrator opens, writes a row to the audit log.

| Method | Route | Body / query | Description |
|---|---|---|---|
| GET | /admin/dashboard | `?from=&to=` (YYYY-MM-DD, inside Term 261) | Dashboard numbers for a date range |
| GET | /admin/counts | | Pending verifications, open reports and approvals (sidebar badges) |
| GET | /admin/verifications | | Every submitted vehicle, oldest first |
| GET | /admin/verifications/:userId | | One submission with the plate check |
| PATCH | /admin/verifications/:userId | `decision` (`approve`/`reject`), `reason`, `note` | Approve or reject a vehicle |
| GET | /admin/users | `?search=&status=&capability=` | Search and filter users |
| GET | /admin/users/:id | | Activity, reports, credits and what a suspension would cancel |
| GET | /admin/users/:id/credits | | Credit balance and full history |
| PATCH | /admin/users/:id/suspend | `reason`, `duration` (`7`/`30`/`term`/`manual`), `reportId` (optional) | Suspend; cancels upcoming trips and bookings |
| PATCH | /admin/users/:id/reactivate | `reason` | Reactivate |
| GET | /admin/trips | `?status=&from=&to=&route=&driver=&page=` | Trips, 10 per page, newest first |
| GET | /admin/trips/:id | | Trip, passengers and reports (writes an audit entry) |
| PATCH | /admin/trips/:id/remove | `reason`, `note` | Remove a live trip; releases held credits |
| POST | /admin/trips/:id/notes | `text` | Annotate a completed trip |
| GET | /admin/reports | `?status=open\|escalated\|closed` | Reports, newest first |
| GET | /admin/reports/:id | | Report, linked trip and both parties' histories |
| PATCH | /admin/reports/:id | `outcome` (`dismiss`/`warn`/`escalate`), `note` | Decide a report (not one you are part of) |
| GET | /admin/ratings | | Flagged ratings |
| PATCH | /admin/ratings/:id | `reason` | Hide a flagged rating |
| GET | /admin/credits | | Adjustments waiting for a second administrator |
| POST | /admin/credits | `userId`, `amount` (whole number, not 0), `reason` | Adjust credits; above 5 waits for approval |
| PATCH | /admin/credits/:id/approve | | Approve another administrator's adjustment |
| PATCH | /admin/credits/:id/reject | `reason` | Reject another administrator's adjustment |
| GET | /admin/audit | `?targetId=&page=` | Audit log, 50 per page, newest first |

Admin errors: `400` invalid input, `403` not allowed (administrator target, your own report, your own adjustment), `404` not found, `409` the record already changed (already suspended, report already closed, trip already removed, adjustment already decided).

A second administrator for testing the approval flow: `omar.admin@kfupm.edu.sa` (password `admin1234`).

### Admin examples

**Reject a vehicle:** `PATCH /admin/verifications/u21`

```json
{ "decision": "reject", "reason": "Plate does not match the vehicle", "note": "Please upload the right plate." }
```

`200 OK`

```json
{ "user": { "id": "u21", "name": "Omar B.", "vehicleStatus": "rejected", "rejectReason": "Plate does not match the vehicle — Please upload the right plate.", "...": "..." }, "message": "Rejected. Omar B. was notified with the steps to resubmit.", "auditId": "A-2003" }
```

`409 Conflict` if another administrator already decided it: `{ "error": "This submission is no longer pending." }`

**Suspend a user:** `PATCH /admin/users/u3/suspend`

```json
{ "reason": "No-show three times this month.", "duration": "7" }
```

`200 OK`

```json
{ "user": { "id": "u3", "status": "suspended", "suspension": { "reason": "No-show three times this month.", "until": "2026-12-12", "adminId": "a1", "date": "2026-12-05T14:10:00.000Z" }, "...": "..." }, "message": "Majed O. suspended until Sat 12 Dec. 0 trips and 1 booking cancelled; held credits released; 2 people notified; audit entry A-2010 written.", "auditId": "A-2010" }
```

`400 Bad Request` if a field is missing:

```json
{ "error": "Choose a duration.", "fields": { "duration": "Choose a duration." } }
```

**Decide a report:** `PATCH /admin/reports/R-1001`

```json
{ "outcome": "warn", "note": "Please keep to the speed limit." }
```

`200 OK`

```json
{ "report": { "id": "R-1001", "status": "closed", "outcome": "Warn", "closedBy": "a1", "...": "..." }, "message": "R-1001 closed — outcome: Warn. Majed O. was told it was reviewed; Ahmed A. was notified of the warning. Audit entry A-2020 written.", "auditId": "A-2020" }
```

`403 Forbidden` on a report you filed: `{ "error": "You are part of this report, so you can't decide its outcome. Another administrator must review it." }`

**Adjust credits:** `POST /admin/credits`

```json
{ "userId": "u3", "amount": 8, "reason": "Refund for a whole week of cancelled trips." }
```

`201 Created`. Above 5 credits nothing is applied until another administrator approves:

```json
{ "applied": false, "approval": { "id": "675a…", "userId": "u3", "amount": 8, "status": "pending", "requestedBy": "a1" }, "message": "Submitted for approval. Another administrator must approve +8 for Majed O. before it is applied.", "auditId": "A-2031" }
```

**Trips list:** `GET /admin/trips?status=completed&page=1`

```json
{ "trips": [ { "id": "t3", "departure": "2026-11-05T07:15", "origin": "Al-Rakah", "destination": "KFUPM Gate 2", "seats": 3, "seatsLeft": 2, "driverName": "Ahmed A.", "state": "completed", "reports": 3 } ], "total": 1, "page": 1, "pages": 1, "pageSize": 10 }
```

### Examples

**Sign up:** `POST /auth/signup`

```json
{
  "name": "Sami K.",
  "email": "sami.k@kfupm.edu.sa",
  "password": "password123",
  "offerSeats": true,
  "vehicle": { "make": "Kia", "model": "Rio", "colour": "Red", "plate": "12 ABC", "capacity": 3 }
}
```

Response `201`:

```json
{
  "user": { "id": "6b0d…", "name": "Sami K.", "email": "sami.k@kfupm.edu.sa", "verified": false, "vehicleStatus": "pending" },
  "verifyToken": "fe57c0f5e822…"
}
```

The app doesn't send real emails, so the verification token comes back in the response. Errors: 400 for invalid fields, 409 if the email is already registered.

**Verify email:** `POST /auth/verify`

```json
{ "token": "fe57c0f5e822…" }
```

Response `200`: `{ "user": { … }, "token": "…" }`. Errors: 400 if the link was already used, 410 if it is older than 24 hours.

**Resend link:** `POST /auth/resend`

```json
{ "email": "sami.k@kfupm.edu.sa" }
```

Response `200`: `{ "message": "A new link was sent. Open the newest link within 24 hours.", "verifyToken": "…" }`. Errors: 404 if there is no account, 409 if it is already verified, 429 if less than 60 seconds have passed.

**Sign in:** `POST /auth/signin`

```json
{ "email": "majed.o@kfupm.edu.sa", "password": "password123" }
```

Response `200`: `{ "user": { "id": "u3", "name": "Majed O.", … }, "token": "eyJhbGciOi…" }`. The token lasts one day. Errors: 401 for a wrong email or password, 403 if the email isn't verified or the account is suspended. `/auth/admin/signin` works the same way for administrators.

**Profile:** `GET /users/u2`

```json
{
  "id": "u2",
  "name": "Ahmed A.",
  "isDriver": true,
  "vehicle": { "make": "Toyota", "model": "Corolla", "colour": "White" },
  "stats": { "rating": 4.5, "ratingCount": 2, "completedTrips": 1, "lateCancellations": 0 },
  "reviews": [ { "stars": 5, "review": "On time.", "date": "2026-11-06", "fromName": "Faisal A.", "fromRole": "Rider" } ]
}
```

**Submit a vehicle:** `PATCH /users/me/vehicle`

```json
{ "make": "Kia", "model": "Rio", "colour": "Blue", "plate": "77 XYZ", "capacity": 4 }
```

Response `200`: `{ "user": { … "vehicleStatus": "pending" } }`. Errors: 400 for invalid fields or a plate that is already registered.

**Notifications:** `GET /notifications`

```json
{
  "notifications": [ { "id": "n1", "title": "Request accepted", "text": "Ahmed accepted your request.", "link": "/rider/rides", "read": false, "date": "2026-11-29" } ],
  "unread": 1
}
```

`PATCH /notifications/n1/read` returns the updated notification. Errors: 403 if it belongs to someone else, 404 if it doesn't exist.

**Messages:** `GET /messages/t4`

Only the driver and accepted riders of a trip can use it. The driver adds `?with=<riderId>` to choose the rider.

```json
{
  "trip": { "id": "t4", "driverId": "u2", "origin": "Al-Rakah", "destination": "KFUPM Gate 2", "departure": "2026-12-03T19:41" },
  "with": { "id": "u2", "name": "Ahmed A." },
  "closed": false,
  "messages": [ { "fromId": "u3", "toId": "u2", "text": "I'm at the pharmacy corner.", "date": "2026-12-01T16:40:00.000Z" } ]
}
```

`POST /messages/t4` with `{ "text": "On my way." }` returns `201`. Errors: 400 for an empty message or more than 500 characters, 403 if you aren't on the trip or the thread closed (24 hours after departure), 404 if the trip doesn't exist.

**Report a user:** `POST /reports`

```json
{ "subjectId": "u2", "tripId": "t1", "category": "Unsafe driving", "details": "Drove way too fast on the highway." }
```

`category` must be one of: Unsafe driving, Did not show up or was very late, Harassment or inappropriate behaviour, Asked for money or payment, Other. `details` must be 10 to 500 characters, and `tripId` is optional.

Response `201`: `{ "report": { "id": "R-1001", "status": "open", … } }`. Errors: 400 for invalid fields or reporting yourself, 403 if you weren't both on the trip, 404 if the user or trip doesn't exist, 409 if you already have an open report about this user.

## Dependencies

Front end: React, React Router 6, Parcel.

Back end: Express, Mongoose (MongoDB), bcryptjs, jsonwebtoken, dotenv, cors.

## Team

| Name | Part |
|---|---|
| Ahmed Alshareef | Accounts pages and API, server setup |
| Asim Alghamdi | Rider pages and API |
| Abdulaziz Abdulrazaq | Driver pages and API |
| Bader Alghamdi | Admin pages and API |

## Deployment (Phase 6)

The app is deployed on **Vercel** with the database on **MongoDB Atlas**:

- The React pages are built by Parcel (`npm run build`, minified, no source maps) and served from Vercel's CDN over HTTPS.
- Every `/api/*` request runs the Express app as a Vercel serverless function (`api/index.js` loads `server/app.js`).
- Local and other Node hosts still start the API with `npm start` inside `server/` (`server/server.js`).

| Setting | Value |
|---|---|
| Install command | `npm ci && npm ci --prefix server --omit=dev` |
| Build command | `npm run build && node server/seed/seedIfEmpty.js` |
| Output directory | `dist` |
| Health check | `GET /api/health` returns `{ "ok": true }` |

`seedIfEmpty.js` loads the sample data only when the database has no users, so a redeploy never wipes data.

### Environment variables (set on Vercel, never in the repo)

| Variable | Value |
|---|---|
| `MONGODB_URI` or `MONGO_URI` | Atlas connection string (added by the Vercel MongoDB Atlas integration) |
| `JWT_SECRET` | Optional. If it is missing, a stable secret is derived from the private connection string |
| `CLIENT_URL` | Optional. Only needed if another site must call the API |
| `TZ` | `Asia/Riyadh` is set in code, because trip times are stored as local Saudi times |

### Security

- HTTPS everywhere (Vercel certificate) with HSTS, `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy` headers (`vercel.json`).
- The API adds Helmet headers, gzip compression, a 100 kB JSON body limit and no cross-site CORS access.
- Passwords are hashed with bcrypt, routes check a signed JWT, and admin routes check the admin role.
