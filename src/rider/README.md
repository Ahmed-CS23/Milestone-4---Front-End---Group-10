# Rider API · Milestone 5

The Rider screens use the shared client in `src/auth/api.js`. The API reads the rider ID from the authenticated request. Clients send the ID of a trip, booking, or alert as applicable.

## Server integration for Ahmed

Register the two routers in `server/server.js` before the 404 middleware:

```js
app.use("/api", require("./routes/rider"));
app.use("/api/credits", require("./routes/credits"));
```

Booking writes and expiry use MongoDB transactions. Use Atlas or a local replica set (a single-node replica set is sufficient for development). Set `MONGO_URI` accordingly and follow the root README for the client and server setup. The server uses the existing local date/time convention for trip and schedule data.

The Rider routes enforce rating publication when computing averages. In the Accounts profile controller, Ahmed can use `publishedRatings([person._id])` from `server/utils/riderRatings.js` for review visibility and the profile average. The current profile collection query has no publication check.

## Endpoints

All paths below start with `/api`. Send the Bearer token acquired from `POST /api/auth/signin`.

| Method | Path | Input | Success |
|---|---|---|---|
| GET | `/trips` | `origin`, `destination`, `date` (YYYY-MM-DD), optional `after`, `before` and `nearby`. With no query parameters, returns area choices. | 200, array of trips with driver summaries or `{ origins, destinations }` |
| GET | `/trips/:id` | Trip ID | 200, `{ trip, driver, completedTrips, credits, booking, ownTrip, canOfferSeat }` |
| POST | `/bookings` | `{ tripId, note? }`. Note up to 200 characters. | 201, pending booking |
| DELETE | `/bookings/:id` | Booking ID | 200, `{ booking, wasAccepted }` |
| GET | `/bookings/mine` | None | 200, `{ credits, canOfferSeat, bookings: [{ booking, trip, driver, rating }] }` |
| POST | `/bookings/:id/rating` | `{ stars, review? }`. Integer stars from 1–5 and review up to 300 characters. | 201, saved rating |
| GET | `/credits` | None | 200, `{ balance, held, available, history }` |
| GET | `/alerts` | None | 200, list of the rider's alerts |
| POST | `/alerts` | `{ search: { origin, destination, date, after?, before?, nearby? }, filters? }` | 201, saved alert |
| DELETE | `/alerts/:id` | Alert ID | 200, `{ id }` |

```json
{
  "balance": 1,
  "held": 0,
  "available": 1,
  "history": [
    { "id": "c1", "userId": "u1", "type": "starting", "amount": 2, "label": "Starting credits", "date": "2026-08-24" },
    { "id": "c2", "userId": "u1", "type": "spent", "amount": -1, "label": "Rode with Ahmed A.", "date": "2026-11-05" }
  ]
}
```

Errors return `{ "error": "Message." }`. Common cases are 400 for an invalid field, 401 for a missing or expired token, 403 for a suspended or unverified account or another rider's booking, 404 for a missing resource, and 409 for duplicate requests, insufficient credit, a full or departed trip, conflicting accepted seats, or a closed rating window.

## Data contract for the team

- `server/utils/credits.js` exports `addCredit(userId, type, amount, label, options?)` and `getBalance(userId, session?)`. `options` can carry `session`, `bookingId`, `adminId`, and `justification`.
- A pending seat request holds one credit without decrementing `seatsLeft`. Acceptance and trip settlement are Driver operations. For a travelled rider and a no-show, write `spent -1`. For each travelled rider, also write `earned +1` for the driver. Use the shared helper with the same session as the booking update. Declines, trip cancellation, and removal should record a `released +1` history entry per affected hold.
- Rider cancellation records `cancelledAt`, `cancelledBy: "rider"`, and `late`. Pending requests expire at departure. `held` and `released` entries describe availability changes and do not change the balance.
- The rating window starts at `completedAt`, with a departure fallback for older data. Driver completion should notify travelled riders at `/rider/rate/:bookingId`.
- Alerts retain the optional time window and filters used by Find a Ride. The nearby option and distance filter require `pickupKm` on a trip. The Driver posting route owns delivery of matching alert notifications.
- Admin adjustments may include `adminId` and `justification` for Credit History. The existing Accounts verification flow writes the two starting credits.
- Booking transactions use an internal `riderBookingRevision` counter on the rider and trip to serialize writes. It is excluded from Rider responses.

## Verification

Import `server/postman/rider.json`. Run it on a freshly seeded **development** database after mounting the routes. It signs in with the seeded Faisal account and takes the search date from the dynamic trip `t4`. The run creates and cleans up an alert, and creates then cancels a booking.

Then sign in through the web app. Open **Find a ride**, search for the future seeded trip, request it with an optional note, and confirm it appears in **My Rides**. Cancel it and check that **Credit History** shows a release and the same balance. To try a successful rating from the UI, use a completed booking with a `completedAt` within the previous seven days.

## Phase 5 AI disclosure · Asim Khalid Al Ghamdi

**Tool** — OpenAI Codex. **Date** — 4 December 2026.

**Purpose and affected work** — Codex implemented the Rider Express routes, controllers, Mongoose models and credit helpers. It connected the five Rider pages to the shared API client and generated the Rider Postman collection and integration documentation.

**Verification performed with Codex** — Parcel production build and an isolated MongoDB/Express run with the Rider Postman collection. Additional checks covered concurrent duplicate requests, late cancellation, seat restoration, rating visibility and request expiry.

Add this entry to the team's Phase 5 declaration with the conversation evidence and personal signature after reviewing it.
