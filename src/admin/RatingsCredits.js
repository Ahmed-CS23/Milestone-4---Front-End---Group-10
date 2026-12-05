import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import formatDate from "../auth/dates";
import AdminLayout from "./AdminLayout";
import api from "../auth/api";
import AdminCreditHistory from "./AdminCreditHistory";
import { Toast, Modal } from "./AdminUI";
import "./Admin.css";
import "./RatingsCredits.css";

function RatingsCredits() {
   const [searchParams] = useSearchParams();
   const userId = searchParams.get("user");

   const [tab, setTab] = useState("ratings");
   const [deleting, setDeleting] = useState(null);   // the rating in the delete dialog
   const [rejecting, setRejecting] = useState(null); // the approval in the reject dialog
   const [text, setText] = useState("");            // justification or rejection reason
   const [error, setError] = useState("");
   const [rowError, setRowError] = useState("");
   const [toast, setToast] = useState("");
   const [flagged, setFlagged] = useState(null);
   const [approvals, setApprovals] = useState(null);
   const [loadError, setLoadError] = useState("");
   const [refreshKey, setRefreshKey] = useState(0);

   // GET /api/admin/ratings and GET /api/admin/credits. Runs again after every action.
   useEffect(() => {
      if (userId) {
         return;
      }
      Promise.all([api.request("GET", "/admin/ratings"), api.request("GET", "/admin/credits")]).then(([ratings, credits]) => {
         if (ratings.ok && credits.ok) {
            setFlagged(ratings.data.ratings);
            setApprovals(credits.data.approvals);   // each approval has a "mine" flag
            setLoadError("");
         }
         else {
            setLoadError(ratings.ok ? credits.data.error : ratings.data.error);
         }
      });
   }, [userId, refreshKey]);

   function refresh() {
      setRefreshKey(refreshKey + 1);
   }

   if (userId) {
      return (
         <AdminLayout title="Ratings & credits" refreshKey={refreshKey}>
            <AdminCreditHistory userId={userId} openAdjust={searchParams.get("adjust") === "1"} onChange={refresh} />
         </AdminLayout>
      );
   }

   if (!flagged || !approvals) {
      return <AdminLayout title="Ratings & credits"><p>{loadError || "Loading…"}</p></AdminLayout>;
   }

   function closeDialogs() {
      setDeleting(null);
      setRejecting(null);
      setText("");
      setError("");
   }

   // ---------- WF-57a: delete a rating (FR-A7 steps 3, 4 and 6) ----------
   // PATCH /api/admin/ratings/:id. The server hides it, notifies the author and writes the audit entry.
   async function handleDelete() {
      const result = await api.request("PATCH", "/admin/ratings/" + deleting.id, { reason: text });
      if (!result.ok) {
         if (result.status === 400) {
            setError(result.data.fields.reason);
            return;
         }
         closeDialogs();
         setToast(result.data.error);   // 409: already removed
         refresh();
         return;
      }
      closeDialogs();
      setToast(result.data.message);
      refresh();
   }

   // ---------- WF-58c / WF-58e: second approval ----------
   // PATCH /api/admin/credits/:id/approve. The server re-checks the balance and refuses your own request.
   async function handleApprove(approval) {
      setRowError("");
      const result = await api.request("PATCH", "/admin/credits/" + approval.id + "/approve");
      if (!result.ok) {
         setRowError(result.data.error);
         refresh();
         return;
      }
      setToast(result.data.message);
      refresh();
   }

   // PATCH /api/admin/credits/:id/reject { reason }
   async function handleReject() {
      const result = await api.request("PATCH", "/admin/credits/" + rejecting.id + "/reject", { reason: text });
      if (!result.ok) {
         if (result.status === 400) {
            setError(result.data.fields.reason);
            return;
         }
         closeDialogs();
         setRowError(result.data.error);
         refresh();
         return;
      }
      closeDialogs();
      setToast(result.data.message);
      refresh();
   }

   return (
      <AdminLayout title="Ratings & credits" refreshKey={refreshKey}>
         <Toast text={toast} />

         <div className="admin-tabs">
            <button type="button" className={tab === "ratings" ? "active" : ""} onClick={() => setTab("ratings")}>Flagged ratings ({flagged.length})</button>
            <button type="button" className={tab === "approvals" ? "active" : ""} onClick={() => setTab("approvals")}>Credit approvals ({approvals.length})</button>
         </div>

         {/* WF-57: flagged ratings */}
         {tab === "ratings" && (
            <>
               {flagged.length === 0 && <p className="admin-muted">No flagged ratings.</p>}
               {flagged.length > 0 && (
                  <div className="admin-table-wrap">
                     <table className="admin-table">
                        <thead><tr><th>Rating</th><th>Author</th><th>Subject</th><th>Trip</th><th>Review (admin view)</th><th>Flagged by</th><th></th></tr></thead>
                        <tbody>
                           {flagged.map(r => (
                              <tr key={r.id}>
                                 <td>{r.stars} / 5</td>
                                 <td>{r.fromName}</td>
                                 <td>{r.toName}</td>
                                 <td>{r.tripId.toUpperCase()}</td>
                                 <td className="credit-detail">“{r.review}”</td>
                                 <td>{r.flaggedBy ? <Link to={"/admin/reports/" + r.flaggedBy}>Report {r.flaggedBy}</Link> : "—"}</td>
                                 <td><button type="button" className="credit-link" onClick={() => setDeleting(r)}>Delete…</button></td>
                              </tr>
                           ))}
                        </tbody>
                     </table>
                  </div>
               )}
            </>
         )}

         {/* WF-58c: credit approvals */}
         {tab === "approvals" && (
            <>
               <p className="admin-muted">Adjustments above the threshold wait here until a different administrator approves or rejects them.</p>
               {rowError && <p className="admin-banner error" role="alert">{rowError}</p>}
               {approvals.length === 0 && <p className="admin-muted">Nothing waiting for approval.</p>}
               {approvals.length > 0 && (
                  <div className="admin-table-wrap">
                     <table className="admin-table">
                        <thead><tr><th>Requested by</th><th>User</th><th>Change</th><th>Justification</th><th>Requested</th><th></th></tr></thead>
                        <tbody>
                           {approvals.map(a => (
                              <tr key={a.id}>
                                 <td>{a.requestedByName}{a.mine ? " (you)" : ""}</td>
                                 <td><Link to={"/admin/ratings?user=" + a.userId}>{a.userName}</Link></td>
                                 <td>{a.amount > 0 ? "+" + a.amount : a.amount}</td>
                                 <td className="credit-detail">{a.reason}</td>
                                 <td>{formatDate(a.date)}</td>
                                 <td>
                                    {/* The requester can't approve their own adjustment (FR-A7 step 3) */}
                                    {a.mine
                                       ? <span className="admin-hint">You can't approve your own request</span>
                                       : <div className="credit-actions">
                                          <button type="button" className="admin-button secondary" onClick={() => { setText(""); setError(""); setRejecting(a); }}>Reject</button>
                                          <button type="button" className="admin-button primary" onClick={() => handleApprove(a)}>Approve</button>
                                       </div>}
                                 </td>
                              </tr>
                           ))}
                        </tbody>
                     </table>
                  </div>
               )}
            </>
         )}

         {/* WF-57a: delete dialog */}
         {deleting && (
            <Modal title="Delete this rating?" onClose={closeDialogs}>
               <div className="credit-quote">
                  <strong>{deleting.stars} / 5 by {deleting.fromName} for {deleting.toName} · {formatDate(deleting.date)}</strong>
                  <span>“{deleting.review}”</span>
               </div>
               <label htmlFor="reason">Justification *</label>
               <textarea id="reason" rows="3" value={text} onChange={e => setText(e.target.value)} className={error ? "invalid" : ""}></textarea>
               {error ? <p className="admin-error">⚠ {error}</p> : <p className="admin-hint">Required · up to 500 characters · {text.length}/500</p>}
               <p className="admin-hint">The rating is removed, {deleting.toName}'s average recalculated and {deleting.fromName} notified. An audit entry is written.</p>
               <div className="admin-modal-actions">
                  <button type="button" className="admin-button secondary" onClick={closeDialogs}>Cancel</button>
                  <button type="button" className="admin-button danger" onClick={handleDelete}>Delete rating</button>
               </div>
            </Modal>
         )}

         {/* Reject an adjustment */}
         {rejecting && (
            <Modal title={"Reject " + (rejecting.amount > 0 ? "+" : "") + rejecting.amount + " for " + rejecting.userName + "?"} onClose={closeDialogs}>
               <label htmlFor="rejectReason">Reason *</label>
               <textarea id="rejectReason" rows="3" value={text} onChange={e => setText(e.target.value)} className={error ? "invalid" : ""}></textarea>
               {error ? <p className="admin-error">⚠ {error}</p> : <p className="admin-hint">Sent to {rejecting.requestedByName} · up to 500 characters</p>}
               <p className="admin-hint">Nothing is applied. The requester is notified and an audit entry is written.</p>
               <div className="admin-modal-actions">
                  <button type="button" className="admin-button secondary" onClick={closeDialogs}>Cancel</button>
                  <button type="button" className="admin-button danger" onClick={handleReject}>Reject adjustment</button>
               </div>
            </Modal>
         )}
      </AdminLayout>
   );
}

export default RatingsCredits;
