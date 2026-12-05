import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import formatDate from "../auth/dates";
import utils from "../driver/driverUtils";
import AdminLayout from "./AdminLayout";
import api from "../auth/api";
import { Toast, Pill, Modal } from "./AdminUI";
import "./Admin.css";
import "./AdminTrips.css";

const reasons = [
   "Requests money or payment",
   "Misleading or unsafe trip details",
   "Duplicate or spam posting",
   "Inappropriate content",
   "Other rule violation"
];

const tripTones = { open: "green", full: "amber", awaiting: "blue", completed: "green", cancelled: "grey", removed: "red", expired: "grey" };
const bookingTones = { accepted: "green", pending: "blue", completed: "green", declined: "grey", cancelled: "grey", no_show: "red", expired: "grey" };

// WF-53a detail, WF-54 remove dialog, WF-54a removed, WF-54b completed: annotate only (FR-A3, FR-A4)
function AdminTripDetails() {
   const { tripId } = useParams();

   const [info, setInfo] = useState(null);   // { trip, bookings, reports, viewEntry }
   const [loadError, setLoadError] = useState("");
   const [showRemove, setShowRemove] = useState(false);
   const [reason, setReason] = useState("");
   const [note, setNote] = useState("");
   const [annotation, setAnnotation] = useState("");
   const [errors, setErrors] = useState({});
   const [toast, setToast] = useState("");
   const [refreshKey, setRefreshKey] = useState(0);

   // GET /api/admin/trips/:id. The server writes the "Opened trip" audit entry itself (FR-A3 step 4)
   // and returns it as viewEntry.
   useEffect(() => {
      api.request("GET", "/admin/trips/" + tripId).then(result => {
         if (result.ok) {
            setInfo(result.data);
         }
         else {
            setLoadError(result.data.error);
         }
      });
   }, [tripId, refreshKey]);

   if (!info) {
      return (
          <AdminLayout title="Trips">
             <Link className="admin-back" to="/admin/trips">← Trips</Link>
             {loadError ? <p className="admin-banner error">{loadError}</p> : <p>Loading…</p>}
          </AdminLayout>
      );
   }

   const trip = info.trip;
   const viewEntry = info.viewEntry;
   const state = trip.state;
   const bookings = info.bookings;
   const accepted = bookings.filter(b => b.status === "accepted");
   const pending = bookings.filter(b => b.status === "pending");
   const reports = info.reports;
   const canRemove = state === "open" || state === "full" || state === "awaiting";
   const driverName = trip.driverName;

   // [3] Remove trip (FR-A4 steps 3–5). The server cancels bookings, notifies and audits.
   async function handleRemove() {
      const result = await api.request("PATCH", "/admin/trips/" + trip.id + "/remove", { reason: reason, note: note });
      if (!result.ok) {
         setErrors(result.data.fields || { reason: result.data.error });
         return;
      }
      setShowRemove(false);
      setErrors({});
      setToast(result.data.message);
      setRefreshKey(refreshKey + 1);
   }

   // WF-54b: completed trips can only be annotated (visible to administrators only)
   async function handleAnnotate() {
      const result = await api.request("POST", "/admin/trips/" + trip.id + "/notes", { text: annotation });
      if (!result.ok) {
         // The server calls the field "text"
         setErrors({ annotation: result.data.fields ? result.data.fields.text : result.data.error });
         return;
      }
      setErrors({});
      setAnnotation("");
      setToast(result.data.message);
      // Use the note the server returned instead of fetching the whole trip again
      setInfo({ ...info, trip: { ...trip, adminNotes: trip.adminNotes.concat(result.data.note) } });
   }

   function closeRemove() {
      setShowRemove(false);
      setErrors({});
   }

   // Heading pill: seats filled while the trip is live, otherwise the state
   let headerPill = <Pill tone={tripTones[state]}>{utils.stateText[state]}</Pill>;
   if (state === "open" || state === "full") {
      headerPill = <Pill tone="green">{(trip.seats - trip.seatsLeft) + " of " + trip.seats + " seats filled"}</Pill>;
   }

   let subLine = trip.origin + " → " + trip.destination + " · Driver " + driverName + " · Pickup: " + trip.pickup;
   if (state === "completed") {
      const travelled = bookings.filter(b => b.status === "completed").length;
      const noShow = bookings.filter(b => b.status === "no_show").length;
      subLine = trip.origin + " → " + trip.destination + " · Driver " + driverName + " · " + travelled + " travelled, " + noShow + " did not travel";
   }

   const removedBy = trip.removal ? trip.removal.adminName : "";
   const viewer = viewEntry ? viewEntry.adminName : "";

   return (
       <AdminLayout title="Trips" refreshKey={refreshKey}>
          <Toast text={toast} />
          <Link className="admin-back" to="/admin/trips">← Trips</Link>
          <h2 className="admin-title">{trip.id.toUpperCase()} · {utils.formatDeparture(trip.departure)} {headerPill}</h2>
          <p className="trip-sub">{subLine}</p>

          {viewEntry && (
              <p className="admin-banner info">ⓘ Opening this trip was recorded in the audit log ({viewer}, {formatDate(viewEntry.date)}, entry {viewEntry.id}).</p>
          )}

          {/* WF-54b */}
          {state === "completed" && (
              <>
                 <p className="admin-banner info">ⓘ Completed trips can't be removed, only annotated.</p>
                 <section className="admin-panel trip-annotate">
                    <h2>Add annotation (visible to administrators only)</h2>
                    {trip.adminNotes.map((n, i) => (
                        <p key={i} className="admin-hint">{n.adminName} · {formatDate(n.date)}: {n.text}</p>
                    ))}
                    <textarea rows="3" value={annotation} onChange={e => setAnnotation(e.target.value)} aria-label="Annotation"></textarea>
                    {errors.annotation
                        ? <p className="admin-error">⚠ {errors.annotation}</p>
                        : <p className="admin-hint">Up to 500 characters · {annotation.length}/500</p>}
                    <button type="button" className="admin-button primary" onClick={handleAnnotate}>Save annotation</button>
                 </section>
              </>
          )}

          <div className="trip-grid">
             <div className="trip-column">
                <section className="admin-panel">
                   <h2>Trip details</h2>
                   <div className="admin-row"><span>Seats</span><span>{trip.seats} offered · {accepted.length} accepted · {pending.length} pending</span></div>
                   <div className="admin-row"><span>Driver's note</span><span>{trip.note ? "“" + trip.note + "”" : "—"}</span></div>
                   <div className="admin-row"><span>Status</span><span>{utils.stateText[state]}</span></div>
                </section>

                <section className="admin-panel">
                   <h2>Passengers and requests</h2>
                   {bookings.length === 0 && <p className="admin-muted">No requests yet.</p>}
                   {bookings.length > 0 && (
                       <div className="admin-table-wrap">
                          <table className="admin-table">
                             <thead><tr><th>Rider</th><th>Status</th><th>Note</th></tr></thead>
                             <tbody>
                             {bookings.map(b => (
                                 <tr key={b.id}>
                                    <td>{b.riderName}</td>
                                    <td><Pill tone={bookingTones[b.status]}>{b.status.replace("_", "-")}</Pill></td>
                                    <td>{b.note || "—"}</td>
                                 </tr>
                             ))}
                             </tbody>
                          </table>
                       </div>
                   )}
                </section>
             </div>

             <div className="trip-column">
                <section className="admin-panel">
                   <h2>Reports ({reports.length})</h2>
                   {reports.length === 0 && <p className="admin-muted">No reports on this trip.</p>}
                   {reports.map(r => (
                       <Link key={r.id} className="trip-report" to={"/admin/reports/" + r.id}>
                          <strong>{r.id} · {r.category}</strong>
                          <p>“{r.details}” — {r.reporterName}</p>
                       </Link>
                   ))}
                </section>

                <section className="admin-panel trip-moderation">
                   <h2>Moderation</h2>
                   {canRemove && (
                       <button type="button" className="admin-button danger" onClick={() => setShowRemove(true)}>Remove trip…</button>
                   )}
                   {state === "completed" && (
                       <button type="button" className="admin-button danger" disabled>Remove trip…</button>
                   )}
                   {state === "removed" && trip.removal && (
                       <p>Removed by {removedBy} · Reason: {trip.removal.reason}<br />
                          <span className="admin-hint">Audit entry {trip.removal.auditId}</span></p>
                   )}
                   {(state === "cancelled" || state === "expired") && (
                       <p className="admin-muted">This trip is {utils.stateText[state].toLowerCase()}. There is nothing to remove.</p>
                   )}
                   <Link to={"/admin/users/" + trip.driverId}>Open driver (admin view)</Link>
                </section>
             </div>
          </div>

          {/* WF-54: remove dialog */}
          {showRemove && (
              <Modal title={"Remove trip " + trip.id.toUpperCase() + "?"} onClose={closeRemove}>
                 <label htmlFor="reason">Reason *</label>
                 <select id="reason" value={reason} onChange={e => setReason(e.target.value)} className={errors.reason ? "invalid" : ""}>
                    <option value="">Select a reason</option>
                    {reasons.map(r => <option key={r} value={r}>{r}</option>)}
                 </select>
                 {errors.reason && <p className="admin-error">⚠ {errors.reason}</p>}

                 <label htmlFor="note">Note (optional)</label>
                 <textarea id="note" rows="3" value={note} onChange={e => setNote(e.target.value)} className={errors.note ? "invalid" : ""}></textarea>
                 {errors.note
                     ? <p className="admin-error">⚠ {errors.note}</p>
                     : <p className="admin-hint">Sent to the driver and riders · {note.length}/500 characters</p>}

                 <div className="trip-warning">
                    <strong>⚠ {accepted.length + pending.length + 1} {accepted.length + pending.length + 1 === 1 ? "person" : "people"} affected</strong>
                    {accepted.length + pending.length} {accepted.length + pending.length === 1 ? "rider" : "riders"} ({accepted.length} accepted, {pending.length} pending) and the driver will be notified with the reason. All held credits will be released and an audit entry written.
                 </div>

                 <div className="admin-modal-actions">
                    <button type="button" className="admin-button secondary" onClick={closeRemove}>Cancel</button>
                    <button type="button" className="admin-button danger" onClick={handleRemove}>Remove trip</button>
                 </div>
              </Modal>
          )}
       </AdminLayout>
   );
}

export default AdminTripDetails;