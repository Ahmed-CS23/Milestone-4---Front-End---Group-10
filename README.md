# UniRide

Ride-sharing for the KFUPM community using ride credits instead of money. Drivers post trips between campus and nearby areas, riders request seats, and each completed ride moves one credit from the rider to the driver. Administrators verify vehicles and handle reports.

SWE 363, Term 261, Group 10 — React front end (Milestone 4) with a Node.js, Express.js and MongoDB back end (Milestone 5).

Figma reference: https://www.figma.com/proto/LeH2fHKTJn8vSuiLRa2ySG/UniRide?page-id=0%3A1&node-id=8-962&starting-point-node-id=8%3A962

## Setup and installation

Requires [Node.js](https://nodejs.org) (version 20.19 or newer), Git, and MongoDB: either a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster or [MongoDB Community Server](https://www.mongodb.com/try/download/community) on your computer.

### 1. Get the code

```bash
git clone https://github.com/Ahmed-CS23/Milestone-4---Front-End---Group-10.git
cd Milestone-4---Front-End---Group-10
```

### 2. Back end (`server/`)

```bash
cd server
npm install
cp .env.example .env        # Windows: copy .env.example .env
```

Fill in `.env` (see [Environment variables](#environment-variables)), then:

```bash
npm run seed                # loads the sample users, trips, bookings and credits
npm start                   # API at http://localhost:5000/api
```

### 3. Front end (project root, in a second terminal)

```bash
npm install
npm start
```

`npm start` runs Parcel and opens the app at http://localhost:1234. Keep the back end running at the same time.

On Windows PowerShell, if `npm` is blocked by the execution policy, use `npm.cmd` instead of `npm`.

### Environment variables

The back end reads these from `server/.env`. This file is in `.gitignore`: never commit it.

| Variable | Example | What it is |
|---|---|---|
| `MONGO_URI` | `mongodb://127.0.0.1:27017/uniride` | MongoDB connection string. For Atlas, use the string from **Connect → Drivers** with your database user and password. |
| `JWT_SECRET` | any long random string | Secret used to sign sign-in tokens |
| `PORT` | `5000` | Port the API listens on. The front end expects `5000`. |
| `CLIENT_URL` | `http://localhost:1234` | Front-end address allowed by CORS |

## Usage

### Demo accounts

All user passwords are `password123`.

| Email | Account |
|---|---|
| `ahmed.a@kfupm.edu.sa` | Driver with an approved vehicle and posted trips |
| `faisal.a@kfupm.edu.sa` | Rider with a pending request and a completed ride |
| `majed.o@kfupm.edu.sa` | Rider with an accepted seat |
| `yasser.h@kfupm.edu.sa` | Driver whose vehicle is waiting for review |
| `nawaf.h@kfupm.edu.sa` | Account whose email is not verified |
| `rayan.f@kfupm.edu.sa` | Suspended account |
| `noura.admin@kfupm.edu.sa` | Administrator (password `admin1234`) |

### What is saved

Data handled by the back end is saved in MongoDB and stays after a reload. Pages that are not connected to the back end yet still use the sample data in `src/shared/data.js`, which resets on reload. Refreshing the page also signs you out, so move around the app using its links and buttons. Run `npm run seed` in `server/` to reset the database to the sample data.

Purple dashed boxes marked **Prototype** or **Simulate** are demo controls that stand in for things a back end would do, such as sending an email or a network failure.

### Example: rider

1. Sign in as `majed.o@kfupm.edu.sa`.
2. **Find a ride**: search for a trip, open it and request a seat.
3. **My Rides**: follow the request, cancel it, or rate the driver after the trip.
4. **Account**: see available and held credits and the credit history.

### Example: driver

1. Sign in as `ahmed.a@kfupm.edu.sa` and open **Drive**.
2. **Post a trip**, or set up **recurring trips** from your class schedule.
3. Open a trip to accept or decline seat requests and message accepted riders.
4. After departure, **mark the trip as completed** to earn credits, then rate the riders.

### Example: administrator

1. Go to `/admin/sign-in` from the app and sign in as `noura.admin@kfupm.edu.sa`.
2. Review pending vehicle verifications, user reports, users, trips, and ratings and credits.

### Pages

| Area | Route | Page |
|---|---|---|
| Accounts | `/account/sign-up`, `/account/sign-in` | Sign up and sign in |
| Accounts | `/account/check-inbox`, `/account/verify` | Email verification |
| Accounts | `/account` | Account, credits and vehicle |
| Accounts | `/account/profile/:userId` | Public profile and reviews |
| Accounts | `/account/notifications` | Notifications |
| Accounts | `/account/report` | Report a user |
| Accounts | `/account/messages/:tripId` | Trip messages |
| Rider | `/rider` | Find a ride |
| Rider | `/rider/trip/:tripId` | Trip details and seat request |
| Rider | `/rider/rides` | My Rides |
| Rider | `/rider/credits` | Credit history |
| Rider | `/rider/rate/:bookingId` | Rate your driver |
| Driver | `/driver` | Driver dashboard |
| Driver | `/driver/trips` | My Trips |
| Driver | `/driver/post` | Post a trip |
| Driver | `/driver/trips/:tripId` | Manage a trip (requests, passengers, details) |
| Driver | `/driver/trips/:tripId/edit` | Edit a trip |
| Driver | `/driver/trips/:tripId/complete` | Mark a trip as completed |
| Driver | `/driver/trips/:tripId/rate` | Rate riders |
| Driver | `/driver/schedule` | My Schedule |
| Driver | `/driver/recurring` | Recurring trips |
| Admin | `/admin/sign-in` | Administrator sign in |
| Admin | `/admin` | Dashboard |
| Admin | `/admin/verifications`, `/admin/verifications/:userId` | Vehicle verifications |
| Admin | `/admin/trips`, `/admin/trips/:tripId` | Trips |
| Admin | `/admin/reports`, `/admin/reports/:reportId` | Reports |
| Admin | `/admin/users`, `/admin/users/:userId` | Users |
| Admin | `/admin/ratings` | Ratings and credits |

More detail on the driver pages is in [`src/driver/README.md`](src/driver/README.md).

## API documentation

Base URL: `http://localhost:5000/api`. Send and receive JSON.

**Signing in.** `POST /auth/signin` returns a `token`. Send it on every route marked 🔒 as a header:

```
Authorization: Bearer <token>
```

**Errors.** Every error returns a status code and `{ "error": "message" }`. Form errors also include `fields`, one message per field:

```json
{ "error": "Fix 2 fields to continue", "fields": { "email": "Use your KFUPM email address (…@kfupm.edu.sa).", "password": "Password must be at least 8 characters." } }
```

| Code | Meaning |
|---|---|
| 200 / 201 | OK / created |
| 400 | Invalid input |
| 401 | Not signed in, or the token expired |
| 403 | Not allowed (suspended, unverified, not your data) |
| 404 | Not found |
| 409 | Conflict (already exists, duplicate report) |
| 410 | Verification link expired |
| 429 | Too many requests (resending a link within 60 seconds) |
| 500 | Server error |

Postman collections are in `server/postman/` (`accounts.json`, `rider.json`, `driver.json`, `admin.json`). Import one into Postman. Run `npm run seed` in `server/` before **each** run of a collection, because the tests change the data (for example, a report can only be sent once).

### Routes

#### Accounts

| Method | Route | Auth | Does |
|---|---|---|---|
| POST | `/auth/signup` | – | Create an account |
| POST | `/auth/verify` | – | Verify the email; adds 2 starting credits |
| POST | `/auth/resend` | – | Send a new verification link |
| POST | `/auth/signin` | – | Sign in (riders and drivers) |
| POST | `/auth/admin/signin` | – | Administrator sign in |
| POST | `/auth/signout` | 🔒 | Sign out |
| GET | `/auth/me` | 🔒 | Current user |
| GET | `/users/:id` | 🔒 | Public profile, stats and reviews |
| PATCH | `/users/me/vehicle` | 🔒 | Submit or resubmit a vehicle for review |
| GET | `/notifications` | 🔒 | My notifications, newest first |
| PATCH | `/notifications/:id/read` | 🔒 | Mark one notification as read |
| PATCH | `/notifications/read-all` | 🔒 | Mark all as read |
| GET | `/messages/:tripId` | 🔒 | Trip message thread |
| POST | `/messages/:tripId` | 🔒 | Send a message |
| POST | `/reports` | 🔒 | Report a user |

#### Rider

| Method | Route | Auth | Does |
|---|---|---|---|
| GET | `/trips?origin=&destination=&date=` | 🔒 | Search open trips |
| GET | `/trips/:id` | 🔒 | Trip details |
| POST | `/bookings` | 🔒 | Request a seat (holds 1 credit) |
| DELETE | `/bookings/:id` | 🔒 | Cancel a request (releases the hold) |
| GET | `/bookings/mine` | 🔒 | My rides |
| POST | `/bookings/:id/rating` | 🔒 | Rate the driver |
| GET | `/credits` | 🔒 | Balance, held, available and history |
| POST | `/alerts` | 🔒 | Save a search alert |

#### Driver

| Method | Route | Auth | Does |
|---|---|---|---|
| GET | `/driver/trips` | 🔒 | My trips (upcoming, awaiting, past) |
| POST | `/driver/trips` | 🔒 | Post a trip |
| PATCH | `/driver/trips/:id` | 🔒 | Edit a trip before departure |
| DELETE | `/driver/trips/:id` | 🔒 | Cancel a trip |
| PATCH | `/driver/bookings/:id/accept` | 🔒 | Accept a seat request |
| PATCH | `/driver/bookings/:id/decline` | 🔒 | Decline with a reason |
| POST | `/driver/trips/:id/complete` | 🔒 | Mark as completed; credits move |
| POST | `/driver/trips/:id/ratings` | 🔒 | Rate riders |
| PUT | `/driver/schedule` | 🔒 | Save the class schedule |
| POST | `/driver/recurring` | 🔒 | Create recurring trips |

#### Admin (administrator account only)

| Method | Route | Auth | Does |
|---|---|---|---|
| GET | `/admin/dashboard` | 🔒 | Counts and stats |
| GET | `/admin/verifications` | 🔒 | Vehicles waiting for review |
| PATCH | `/admin/verifications/:userId` | 🔒 | Approve or reject a vehicle |
| GET | `/admin/users`, `/admin/users/:id` | 🔒 | Users and user details |
| PATCH | `/admin/users/:id/suspend` | 🔒 | Suspend a user |
| PATCH | `/admin/users/:id/reactivate` | 🔒 | Reactivate a user |
| GET | `/admin/trips`, `/admin/trips/:id` | 🔒 | Trips and trip details |
| GET | `/admin/reports`, `/admin/reports/:id` | 🔒 | Reports and report details |
| PATCH | `/admin/reports/:id` | 🔒 | Update a report's status and outcome |
| PATCH | `/admin/ratings/:id` | 🔒 | Hide a flagged rating |
| POST | `/admin/credits` | 🔒 | Request a credit adjustment |
| PATCH | `/admin/credits/:id/approve` | 🔒 | Approve an adjustment (second administrator) |
| GET | `/admin/audit` | 🔒 | Audit log |

### Examples

#### POST /auth/signup

KFUPM email only. Password: at least 8 characters with a letter and a digit. `vehicle` is required when `offerSeats` is `true` (plate: 1–4 digits and 3 letters; capacity 1–7).

```json
{
  "name": "Sami K.",
  "email": "sami.k@kfupm.edu.sa",
  "password": "password123",
  "offerSeats": true,
  "vehicle": { "make": "Kia", "model": "Rio", "colour": "Red", "plate": "12 ABC", "capacity": 3 }
}
```

`201 Created`. No email is sent in this prototype, so the response includes the verification token that the link would carry.

```json
{
  "user": { "id": "6b0d…", "name": "Sami K.", "email": "sami.k@kfupm.edu.sa", "role": "user", "verified": false, "status": "active", "vehicleStatus": "pending", "vehicle": { "make": "Kia", "model": "Rio", "colour": "Red", "plate": "12ABC", "capacity": 3 } },
  "verifyToken": "fe57c0f5e822…"
}
```

Errors: `400` invalid fields, `409` email already registered.

#### POST /auth/verify

```json
{ "token": "fe57c0f5e822…" }
```

`200` → `{ "user": { … "verified": true }, "token": "<sign-in token>" }`

Errors: `400` link invalid or already used, `410` link older than 24 hours.

#### POST /auth/resend

```json
{ "email": "sami.k@kfupm.edu.sa" }
```

`200` → `{ "message": "A new link was sent. Open the newest link within 24 hours.", "verifyToken": "…" }`

Errors: `400` no email, `404` account not found, `409` already verified, `429` `"You can resend the link in 42 seconds."`

#### POST /auth/signin

```json
{ "email": "majed.o@kfupm.edu.sa", "password": "password123" }
```

`200` → `{ "user": { "id": "u3", "name": "Majed O.", … }, "token": "eyJhbGciOi…" }` (the token is valid for 1 day)

`POST /auth/admin/signin` takes the same body and only accepts administrator accounts.

Errors: `400` empty field, `401` `"Email or password is incorrect."` (also for the wrong account type), `403` `"Verify your email before signing in."` or `"Your account is suspended."`

#### POST /auth/signout 🔒 and GET /auth/me 🔒

Sign out: `200` → `{ "message": "Signed out." }`. The front end then forgets the token.
Current user: `200` → `{ "user": { … } }`

#### GET /users/:id 🔒

`200`. The plate, email and schedule are never included.

```json
{
  "id": "u2",
  "name": "Ahmed A.",
  "isDriver": true,
  "vehicle": { "make": "Toyota", "model": "Corolla", "colour": "White" },
  "stats": { "rating": 4.5, "ratingCount": 2, "completedTrips": 1, "lateCancellations": 0 },
  "reviews": [ { "id": "rt1", "stars": 5, "review": "On time.", "date": "2026-11-06", "fromId": "u1", "fromName": "Faisal A.", "fromRole": "Rider" } ]
}
```

Errors: `404` user not found (administrators have no public profile).

#### PATCH /users/me/vehicle 🔒

```json
{ "make": "Kia", "model": "Rio", "colour": "Blue", "plate": "77 XYZ", "capacity": 4 }
```

`200` → `{ "user": { … "vehicleStatus": "pending" } }`

Errors: `400` invalid fields or a plate registered to another account, `403` administrator account.

#### GET /notifications 🔒

`200`

```json
{
  "notifications": [ { "id": "n1", "userId": "u3", "type": "accepted", "title": "Request accepted", "text": "Ahmed accepted your request.", "link": "/rider/rides", "read": false, "date": "2026-11-29" } ],
  "unread": 1
}
```

#### PATCH /notifications/:id/read 🔒 and PATCH /notifications/read-all 🔒

`200` → `{ "notification": { … "read": true } }` and `{ "updated": 3 }`

Errors: `403` another user's notification, `404` not found.

Other parts of the back end create notifications with `createNotification(userId, type, title, text, link)` from `server/utils/notify.js`.

#### GET /messages/:tripId 🔒 and POST /messages/:tripId 🔒

Only the trip's driver and its accepted riders can open a thread. A rider is matched with the driver; the driver adds `?with=<riderId>`.

GET `/messages/t1?with=u3` → `200`

```json
{
  "trip": { "id": "t1", "driverId": "u2", "origin": "Al-Rakah", "destination": "KFUPM Gate 2", "departure": "2026-11-15T07:15" },
  "with": { "id": "u3", "name": "Majed O." },
  "closed": false,
  "messages": [ { "id": "6b0d…", "tripId": "t1", "fromId": "u3", "toId": "u2", "text": "Salam! At the pharmacy corner.", "date": "2026-11-14T06:40:00.000Z" } ]
}
```

POST body `{ "text": "Great, white Corolla." }` → `201` → `{ "message": { … } }`

Errors: `400` empty message, more than 500 characters, or driver without `?with=`; `403` not on this trip, or thread closed (24 hours after departure); `404` trip not found.

#### POST /reports 🔒

`category` is one of: `Unsafe driving`, `Did not show up or was very late`, `Harassment or inappropriate behaviour`, `Asked for money or payment`, `Other`. `details`: 10–500 characters. `tripId` is optional; when given, both users must have been on that trip.

```json
{ "subjectId": "u2", "tripId": "t1", "category": "Unsafe driving", "details": "Drove way too fast on the highway." }
```

`201` → `{ "report": { "id": "R-1001", "subjectId": "u2", "tripId": "t1", "category": "Unsafe driving", "status": "open", "date": "2026-11-30" } }`

Errors: `400` invalid fields or reporting yourself, `403` you and this user were not both on the trip, `404` user or trip not found, `409` you already have an open report about this user (for this trip).

## Dependencies and frameworks

Front end:
- [React](https://react.dev) and ReactDOM — UI components
- [React Router](https://reactrouter.com) version 6 — page routing
- [Parcel](https://parceljs.org) — development server and build tool
- Plain CSS (no CSS framework)

Back end (`server/`):
- [Express](https://expressjs.com) — web server and routes
- [MongoDB](https://www.mongodb.com) with [Mongoose](https://mongoosejs.com) — database and schemas
- [bcryptjs](https://www.npmjs.com/package/bcryptjs) — password hashing
- [jsonwebtoken](https://www.npmjs.com/package/jsonwebtoken) — sign-in tokens
- [dotenv](https://www.npmjs.com/package/dotenv) — reads `.env`
- [cors](https://www.npmjs.com/package/cors) — lets the front end call the API

## Project structure

```
src/
  index.html, index.js, App.js   entry point and routes
  index.css                      shared colours and base styles
  shared/                        mock data (data.js), navigation bar, not-found page
  auth/                          accounts pages
  rider/                         rider pages
  driver/                        driver pages
  admin/                         administrator pages
server/
  server.js                      starts Express and connects to MongoDB
  config/                        database connection
  middleware/                    sign-in checks and error handler
  models/                        Mongoose schemas
  routes/                        API routes, one file per area
  controllers/                   route logic
  utils/                         shared helpers
  seed/                          sample data and seed script
  postman/                       Postman collections
```

## Team

| Name | Role |
|---|---|
| Ahmed Alshareef | Accounts: pages (`src/auth/`), API, and the shared server setup |
| Asim Alghamdi | Rider: pages (`src/rider/`) and API |
| Abdulaziz Abdulrazaq | Driver: pages (`src/driver/`) and API |
| Bader Alghamdi | Admin: pages (`src/admin/`) and API |
