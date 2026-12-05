import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import utils from "../driver/driverUtils";
import AdminLayout from "./AdminLayout";
import admin from "./adminData";
import api from "../auth/api";
import { Toast, Pill, Modal } from "./AdminUI";
import "./Admin.css";
import "./Users.css";

// Date n days from today, as "2026-11-21"
function daysFromToday(n) {
   const d = new Date();
   d.setDate(d.getDate() + n);
   return d.getFullYear() + "-" + utils.pad(d.getMonth() + 1) + "-" + utils.pad(d.getDate());
}

// Suspension durations (assumption A-22). "until" is the last day, or "" for until reactivated.
function getDurations() {
   const week = daysFromToday(7);
   const month = daysFromToday(30);
   return [
      { value: "7", label: "7 days (until " + utils.formatDay(week + "T12:00") + ")", until: week },
      { value: "30", label: "30 days (until " + utils.formatDay(month + "T12:00") + ")", until: month },
      { value: "term", label: "Until the end of the term (" + utils.formatDay(admin.termEnd + "T12:00") + " 2026)", until: admin.termEnd },
      { value: "manual", label: "Until reactivated", until: "" }
   ];
}

const reportTones = { open: "blue", investigating: "blue", escalated: "amber", closed: "grey" };

// WF-56a detail, 56b suspend, 56c suspended, 56d reactivate, 56e not allowed (FR-A6)
function UserDetails() {
   const { userId } = useParams();
   const location = useLocation();
   // Coming from a report with outcome "Suspend": open the form with the outcome note as the reason
   const fromReport = location.state || {};

   const [info, setInfo] = useState(null);
   const [loadError, setLoadError] = useState("");
   const [dialog, setDialog] = useState(fromReport.suspendFor ? "suspend" : "");
   const [reason, setReason] = useState(fromReport.reason || "");
   const [duration, setDuration] = useState("");
   const [errors, setErrors] = useState({});
   const [toast, setToast] = useState("");
   const [refreshKey, setRefreshKey] = useState(0);

   // GET /api/admin/users/:id → user, activity, impact, reports, credits. Runs again after each action.
   useEffect(() => {
      api.request("GET", "/admin/users/" + userId).then(result => {
         if (result.ok) {
            setInfo(result.data);
            setLoadError("");
         }
         else {
            setLoadError(result.data.error);
         }
      });
   }, [userId, refreshKey]);

   if (!info) {
      return (
         <AdminLayout title="Users">
            <Link className="admin-back" to="/admin/users">← Users</Link>
            {loadError ? <p className="admin-banner error">{loadError}</p> : <p>Loading…</p>}
         </AdminLayout>
      );
   }

   const user = info.user;
   const activity = info.activity;
   const impact = info.impact;
   const reports = info.reports;
   const isAdminTarget = user.role === "admin";
   const isSuspended = user.status === "suspended";
   const tones = { Active: "green", Suspended: "red", Unverified: "grey" };

   // Header label: "Suspended until Sun 21 Nov"
   let statusLabel = info.statusText;
   if (isSuspended && user.suspension && user.suspension.until) {
      statusLabel = "Suspended until " + utils.formatDay(user.suspension.until + "T12:00");
   }

   function openDialog(name) {
      setErrors({});
      // WF-56e: administrator accounts can't be changed here (FR-A6 step 3)
      setDialog(isAdminTarget ? "notAllowed" : name);
   }

   function closeDialog() {
      setDialog("");
      setErrors({});
   }

   // Show a 400/409/403 from the server in the right place
   function showFailure(result) {
      if (result.status === 400) {
         setErrors(result.data.fields || {});
         return;
      }
      if (result.data.error === "This account is already suspended.") {
         setDialog("alreadySuspended");
      }
      else if (result.data.error === "This account is already active.") {
         setDialog("alreadyActive");
      }
      else if (result.status === 403 && result.data.error.startsWith("Administrator accounts")) {
         setDialog("notAllowed");
      }
      else {
         setErrors({ reason: result.data.error });
      }
   }

   // [2] Suspend (FR-A6 steps 2–4). The server cancels trips/bookings, notifies, audits and closes the report.
   async function handleSuspend() {
      const body = { reason: reason, duration: duration };
      if (fromReport.suspendFor) {
         body.reportId = fromReport.suspendFor;
      }
      const result = await api.request("PATCH", "/admin/users/" + user.id + "/suspend", body);
      if (!result.ok) {
         showFailure(result);
         return;
      }
      setDialog("");
      setReason("");
      setDuration("");
      setErrors({});
      setToast(result.data.message);
      setRefreshKey(refreshKey + 1);
   }

   // [3] Reactivate (FR-A6 step 5): cancelled trips and bookings are not restored
   async function handleReactivate() {
      const result = await api.request("PATCH", "/admin/users/" + user.id + "/reactivate", { reason: reason });
      if (!result.ok) {
         showFailure(result);
         return;
      }
      setDialog("");
      setReason("");
      setErrors({});
      setToast(result.data.message);
      setRefreshKey(refreshKey + 1);
   }

   return (
      <AdminLayout title="Users" refreshKey={refreshKey}>
         <Toast text={toast} />
         <Link className="admin-back" to="/admin/users">← Users</Link>
         <h2 className="admin-title">{user.name} <Pill tone={tones[info.statusText]}>{statusLabel}</Pill></h2>
         <p className="user-sub">{user.email} · {info.capability} · Joined {info.joined}</p>

         {isSuspended && user.suspension && (
            <p className="admin-banner error">Suspended by {info.suspendedBy} · Reason: {user.suspension.reason}</p>
         )}

         <div className="user-grid">
            <div className="user-column">
               <section className="admin-panel">
                  <h2>Activity</h2>
                  <div className="admin-row"><span>Rating</span><span>{activity.ratingCount > 0 ? activity.rating + " (" + activity.ratingCount + " ratings)" : "No ratings yet"}</span></div>
                  <div className="admin-row"><span>Completed trips</span><span>{activity.completedTrips}</span></div>
                  <div className="admin-row"><span>Upcoming trips</span>
                     <span>{activity.upcomingTrips} ({activity.ridersBooked} riders booked){activity.cancelledTrips > 0 ? " · " + activity.cancelledTrips + " cancelled by UniRide" : ""}</span></div>
                  <div className="admin-row"><span>Upcoming bookings</span>
                     <span>{activity.upcomingBookings}{activity.cancelledBookings > 0 ? " · " + activity.cancelledBookings + " cancelled by UniRide" : ""}</span></div>
                  <div className="admin-row"><span>Late cancellations</span><span>{activity.lateCancellations}</span></div>
                  <div className="admin-row"><span>Vehicle</span>
                     <span>{user.vehicle ? user.vehicle.colour + " " + user.vehicle.make + " " + user.vehicle.model + " · plate " + admin.formatPlate(user.vehicle.plate) + " (" + user.vehicleStatus + ")" : "None"}</span></div>
               </section>

               <section className="admin-panel">
                  <h2>Reports about this user</h2>
                  {reports.length === 0 && <p className="admin-muted">No reports.</p>}
                  {reports.map(r => (
                     <div key={r.id} className="user-report">
                        <Link to={"/admin/reports/" + r.id}>{r.id} · {r.category}</Link>
                        <Pill tone={reportTones[r.status]}>{r.outcome || r.status}</Pill>
                     </div>
                  ))}
               </section>
            </div>

            <div className="user-column">
               <section className="admin-panel">
                  <h2>Credits</h2>
                  <div className="admin-row"><span>Balance</span><span>{info.credits.balance}</span></div>
                  <div className="admin-row"><span>Held</span><span>{info.credits.held}</span></div>
                  <div className="admin-row"><span>Available</span><span>{info.credits.available}</span></div>
                  <Link className="user-link" to={"/admin/ratings?user=" + user.id}>Full credit history</Link>
                  {!isAdminTarget && (
                     <Link className="admin-button secondary user-adjust" to={"/admin/ratings?user=" + user.id + "&adjust=1"}>Adjust balance…</Link>
                  )}
               </section>

               <section className="admin-panel user-actions">
                  <h2>Account actions</h2>
                  {isSuspended
                     ? <button type="button" className="admin-button secondary" onClick={() => openDialog("reactivate")}>Reactivate account…</button>
                     : <button type="button" className="admin-button danger" onClick={() => openDialog("suspend")}>Suspend account…</button>}
                  <p className="admin-hint">Every suspension and reactivation is written to the audit log.</p>
               </section>
               <p className="admin-hint">Restricted data (email, plate, full credit history) is visible to administrators only.</p>
            </div>
         </div>

         {/* WF-56b: suspend dialog */}
         {dialog === "suspend" && (
            <Modal title={"Suspend " + user.name + "?"} onClose={closeDialog}>
               {fromReport.suspendFor && <p className="admin-hint">Outcome of report {fromReport.suspendFor}. The report closes when you confirm.</p>}
               <label htmlFor="reason">Reason *</label>
               <textarea id="reason" rows="3" value={reason} onChange={e => setReason(e.target.value)} className={errors.reason ? "invalid" : ""}></textarea>
               {errors.reason
                  ? <p className="admin-error">⚠ {errors.reason}</p>
                  : <p className="admin-hint">Shown to the user · up to 500 characters · {reason.length}/500</p>}

               <label>Duration *</label>
               {getDurations().map(d => (
                  <label key={d.value} className="user-option">
                     <input type="radio" name="duration" value={d.value} checked={duration === d.value} onChange={e => setDuration(e.target.value)} />
                     {d.label}
                  </label>
               ))}
               {errors.duration && <p className="admin-error">⚠ {errors.duration}</p>}

               <div className="user-warning">
                  <strong>⚠ Impact</strong>
                  Sign-in will be blocked. {impact.trips} upcoming {impact.trips === 1 ? "trip" : "trips"} ({impact.tripRequests} riders booked or waiting) and {impact.bookings} upcoming {impact.bookings === 1 ? "booking" : "bookings"} will be cancelled. Affected riders' held credits will be released and all {impact.people} {impact.people === 1 ? "person" : "people"} notified.
               </div>

               <div className="admin-modal-actions">
                  <button type="button" className="admin-button secondary" onClick={closeDialog}>Cancel</button>
                  <button type="button" className="admin-button danger" onClick={handleSuspend}>Suspend account</button>
               </div>
            </Modal>
         )}

         {/* WF-56d: reactivate dialog */}
         {dialog === "reactivate" && (
            <Modal title={"Reactivate " + user.name + "?"} onClose={closeDialog}>
               <label htmlFor="reason">Reason *</label>
               <textarea id="reason" rows="3" value={reason} onChange={e => setReason(e.target.value)} className={errors.reason ? "invalid" : ""}></textarea>
               {errors.reason
                  ? <p className="admin-error">⚠ {errors.reason}</p>
                  : <p className="admin-hint">Required · up to 500 characters · {reason.length}/500</p>}
               <p className="admin-hint">Access is restored immediately and the user is notified. Cancelled trips and bookings are not restored.</p>
               <div className="admin-modal-actions">
                  <button type="button" className="admin-button secondary" onClick={closeDialog}>Cancel</button>
                  <button type="button" className="admin-button primary" onClick={handleReactivate}>Reactivate account</button>
               </div>
            </Modal>
         )}

         {/* WF-56e: action not allowed */}
         {(dialog === "notAllowed" || dialog === "alreadySuspended" || dialog === "alreadyActive") && (
            <Modal title="Can't change this account" onClose={closeDialog}>
               <div className="admin-banner error">
                  <strong>⚠ Action not allowed</strong><br />
                  {dialog === "notAllowed" && "Administrator accounts can't be suspended or reactivated from this console."}
                  {dialog === "alreadySuspended" && "This account is already suspended."}
                  {dialog === "alreadyActive" && "This account is already active."}
               </div>
               <div className="admin-modal-actions user-close">
                  <button type="button" className="admin-button primary" onClick={closeDialog}>Close</button>
               </div>
            </Modal>
         )}
      </AdminLayout>
   );
}

export default UserDetails;
