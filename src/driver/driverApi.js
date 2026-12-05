import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../auth/api";
import data from "../shared/data";
import NavBar from "../shared/NavBar";

// Replaces the items of a shared list in place, so every page that reads data.js sees the new values.
function replaceWhere(list, remove, add) {
   const kept = list.filter(item => !remove(item));
   list.splice(0, list.length, ...kept, ...add);
}

// Loads the signed-in driver's trips, requests, given ratings, profile and credits from the API
// into data.js, so the Milestone 4 pages keep reading the same fields.
export async function loadDriverData() {
   const userId = data.session.userId;
   if (!userId || !data.session.token) {
      return { ok: false, status: 401, data: { error: "Sign in to continue." } };
   }

   const me = await api.request("GET", "/auth/me");
   if (me.ok) {
      api.saveUser(me.data.user);
   }

   const result = await api.request("GET", "/driver/trips");
   if (!result.ok) {
      return result;
   }

   const tripIds = new Set(result.data.map(trip => trip.id));
   const trips = result.data.map(({ bookings, state, pending, accepted, travelled, ...trip }) => trip);
   const bookings = result.data.flatMap(trip => trip.bookings);
   replaceWhere(data.trips, trip => trip.driverId === userId || tripIds.has(trip.id), trips);
   replaceWhere(data.bookings, booking => tripIds.has(booking.tripId),
      bookings.map(({ riderName, rated, myStars, ...booking }) => booking));
   replaceWhere(data.ratings, rating => rating.fromId === userId && tripIds.has(rating.tripId),
      bookings.filter(booking => booking.rated).map(booking => ({
         id: "r-" + booking.tripId + "-" + booking.riderId, tripId: booking.tripId, fromId: userId,
         toId: booking.riderId, stars: booking.myStars, review: "", flagged: false, deleted: false
      })));
   for (const booking of bookings) {
      if (!data.users.some(user => user.id === booking.riderId)) {
         api.saveUser({ id: booking.riderId, name: booking.riderName });
      }
   }

   const credits = await api.request("GET", "/credits");
   if (credits.ok) {
      replaceWhere(data.credits, credit => credit.userId === userId,
         credits.data.history.map(entry => ({ ...entry, userId })));
      data.creditSummary = { userId, available: credits.data.available, balance: credits.data.balance };
   }
   return result;
}

// Wraps a driver page: loads the data first, then shows the page.
export function withDriverData(Page) {
   return function DriverDataPage(props) {
      const [state, setState] = useState({ loading: true, error: "", status: 0 });

      useEffect(() => {
         let current = true;
         loadDriverData().then(result => {
            if (current) {
               setState({ loading: false, error: result.ok ? "" : result.data.error, status: result.status });
            }
         });
         return () => { current = false; };
      }, []);

      if (state.loading) {
         return <>
            <NavBar />
            <div className="driver-card"><p role="status">Loading…</p></div>
         </>;
      }
      // 401: the page shows its own sign-in screen. Any other failure stops here.
      if (state.error && state.status !== 401) {
         return <>
            <NavBar />
            <div className="driver-card">
               <p role="alert">{state.error}</p>
               <Link to="/driver">Back to Drive</Link>
            </div>
         </>;
      }
      return <Page {...props} />;
   };
}

// Sends a driver request, then reloads the driver data so the page shows what the server saved.
export async function driverRequest(method, path, body) {
   const result = await api.request(method, path, body);
   await loadDriverData();
   return result;
}
