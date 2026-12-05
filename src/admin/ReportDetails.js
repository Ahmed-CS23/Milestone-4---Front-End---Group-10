import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import formatDate from "../auth/dates";
import utils from "../driver/driverUtils";
import AdminLayout from "./AdminLayout";
import api from "../auth/api";
import { Pill } from "./AdminUI";
import "./Admin.css";
import "./Reports.css";

// Outcomes (FR-A5 step 3, assumption A-23)
const outcomes = [
   { value: "dismiss", label: "Dismiss", short: "Dismiss" },
   { value: "warn", label: "Warn the subject", short: "Warn" },
   { value: "suspend", label: "Suspend the subject", short: "Suspend" },
   { value: "escalate", label: "Escalate to a senior administrator", short: "Escalate" }
];

const statusTones = { open: "blue", investigating: "blue", escalated: "amber", closed: "grey" };

// WF-55a investigation, WF-55b conflict of interest, WF-55d validation (FR-A5 steps 2–5)
function ReportDetails() {
   const navigate = useNavigate();
   const { reportId } = useParams();

   const [info, setInfo] = useState(null);   // { report, isParty, trip, subject, reporter }
   const [loadError, setLoadError] = useState("");
   const [outcome, setOutcome] = useState("");
   const [note, setNote] = useState("");
   const [errors, setErrors] = useState({});
   const [message, setMessage] = useState("");

   // GET /api/admin/reports/:id: the server works out both parties' histories
   useEffect(() => {
      api.request("GET", "/admin/reports/" + reportId).then(result => {
         if (result.ok) {
            setInfo(result.data);
         }
         else {
            setLoadError(result.data.error);
         }
      });
   }, [reportId]);

   if (!info) {
      return (
         <AdminLayout title="Reports">
            <Link className="admin-back" to="/admin/reports">← Reports</Link>
            {loadError ? <p className="admin-banner error">{loadError}</p> : <p>Loading…</p>}
         </AdminLayout>
      );
   }

   const report = info.report;
   const trip = info.trip;
   const subject = info.subject;
   const reporter = info.reporter;
   const reporterName = report.reporterName;
   const subjectName = report.subjectName;
   const reporterIsAdmin = report.reporterRole === "admin";

   // An administrator may not act on a report they are part of (FR-A5 step 4). The server checks it too.
   const isParty = info.isParty;
   const isClosed = report.status === "closed";

   // rating is { rating, count } or null
   function ratingText(rating) {
      return rating ? rating.rating + " (" + rating.count + ")" : "No ratings yet";
   }

   // [2] Submit outcome (FR-A5 steps 4–5)
   async function handleSubmit(event) {
      event.preventDefault();

      // Suspend continues to the suspension form (WF-56b). The suspend route closes the report (it gets reportId).
      if (outcome === "suspend") {
         if (note.trim() === "") {
            setErrors({ note: "An outcome note is required." });
            return;
         }
         navigate("/admin/users/" + report.subjectId, { state: { suspendFor: report.id, reason: note.trim() } });
         return;
      }

      // Dismiss, Warn or Escalate: the server closes/escalates, notifies and writes the audit entry
      const result = await api.request("PATCH", "/admin/reports/" + report.id, { outcome: outcome, note: note });
      if (!result.ok) {
         if (result.status === 400) {
            setErrors(result.data.fields || {});
         }
         else {
            setErrors({});
            setMessage(result.data.error);   // 403 conflict of interest, 409 already closed
         }
         return;
      }
      navigate("/admin/reports", { state: { tab: "open", toast: result.data.message } });
   }

   return (
      <AdminLayout title="Reports">
         <Link className="admin-back" to="/admin/reports">← Reports</Link>
         <h2 className="admin-title">{report.id} · {report.category} <Pill tone={statusTones[report.status]}>{report.status}</Pill></h2>

         {message && <p className="admin-banner error" role="alert">{message}</p>}

         <div className="report-grid">
            {/* Column 1: the report and its trip */}
            <div className="report-column">
               <section className="admin-panel">
                  <h2>Report</h2>
                  <div className="admin-row"><span>Reporter</span><span>{reporterName} ({report.reporterRole})</span></div>
                  <div className="admin-row"><span>Subject</span><span>{subjectName} ({report.subjectRole})</span></div>
                  <div className="admin-row"><span>Trip</span><span>{trip ? trip.id.toUpperCase() + " · " + utils.formatDeparture(trip.departure) : "No trip linked"}</span></div>
                  <div className="admin-row"><span>Submitted</span><span>{formatDate(report.date)}</span></div>
                  <div className="admin-row"><span>Description</span><span>“{report.details}”</span></div>
               </section>

               <section className="admin-panel">
                  <h2>Linked trip</h2>
                  {!trip && <p className="admin-muted">This report is not about a specific trip.</p>}
                  {trip && (
                     <>
                        <p className="admin-muted">
                           {trip.origin} → {trip.destination} · {utils.stateText[trip.state]} ·{" "}
                           {trip.travelled} riders travelled
                        </p>
                        <Link to={"/admin/trips/" + trip.id}>Open trip (admin view)</Link>
                     </>
                  )}
               </section>
            </div>

            {/* Column 2: both parties' histories */}
            <div className="report-column">
               <section className="admin-panel">
                  <h2>Subject history — {subjectName}</h2>
                  <div className="admin-row"><span>Rating</span><span>{ratingText(subject.rating)}</span></div>
                  <div className="admin-row"><span>Completed trips</span><span>{subject.completedTrips}</span></div>
                  <div className="admin-row"><span>Late cancellations</span><span>{subject.lateCancellations}</span></div>
                  <div className="admin-row"><span>Earlier reports</span>
                     <span>{subject.earlierReports.length === 0 ? "None" : subject.earlierReports.map(r => (
                        <span key={r.id} style={{ display: "block" }}>{r.id} · {r.outcome || r.status} ({formatDate(r.date).slice(0, -5)})</span>
                     ))}</span>
                  </div>
                  <Link to={"/admin/users/" + report.subjectId}>Open user (admin view)</Link>
               </section>

               <section className="admin-panel">
                  <h2>{reporterIsAdmin ? "Reporter" : "Reporter history — " + reporterName}</h2>
                  <div className="admin-row"><span>Rating</span><span>{reporterIsAdmin ? "—" : ratingText(reporter.rating)}</span></div>
                  <div className="admin-row"><span>Reports filed</span><span>{reporterIsAdmin ? "—" : reporter.reportsFiled + " (" + reporter.upheld + " upheld)"}</span></div>
               </section>
            </div>

            {/* Column 3: outcome */}
            <form className="admin-panel report-outcome" onSubmit={handleSubmit} noValidate>
               <h2>Outcome</h2>

               {isClosed && (
                  <p>Closed with outcome <strong>{report.outcome}</strong>{report.closedByName ? " by " + report.closedByName : ""}.<br />
                     <span className="admin-hint">Note: {report.note}</span></p>
               )}

               {!isClosed && (
                  <>
                     {/* WF-55b */}
                     {isParty && (
                        <div className="admin-banner error" role="alert">
                           <strong>⚠ Conflict of interest</strong><br />
                           You are part of this report, so you can't decide its outcome. Another administrator must review it.
                        </div>
                     )}

                     <fieldset disabled={isParty}>
                        <legend className="admin-hint">Choose one</legend>
                        {outcomes
                           .filter(o => !(o.value === "escalate" && report.status === "escalated"))
                           .map(o => (
                              <label key={o.value} className="report-option">
                                 <input type="radio" name="outcome" value={o.value}
                                    checked={outcome === o.value} onChange={e => setOutcome(e.target.value)} />
                                 {o.label}
                              </label>
                           ))}
                        {errors.outcome && <p className="admin-error">⚠ {errors.outcome}</p>}

                        <label htmlFor="note"><strong>Outcome note *</strong></label>
                        <textarea id="note" rows="4" value={note} onChange={e => setNote(e.target.value)}
                           className={errors.note ? "invalid" : ""}></textarea>
                        {errors.note
                           ? <p className="admin-error">⚠ {errors.note}</p>
                           : <p className="admin-hint">Required · up to 500 characters · {note.length}/500</p>}

                        <button type="submit" className="admin-button primary">Submit outcome</button>
                     </fieldset>
                     <p className="admin-hint">Suspend continues to the suspension form (reason and duration).</p>
                  </>
               )}
            </form>
         </div>
      </AdminLayout>
   );
}

export default ReportDetails;
