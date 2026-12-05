import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import formatDate from "../auth/dates";
import api from "../auth/api";
import AdjustBalance from "./AdjustBalance";
import { Toast, Pill } from "./AdminUI";

const typeLabels = { starting: "Starting credits", earned: "Earned", spent: "Spent", held: "Held", released: "Released", admin: "Admin correction" };
const typeTones = { starting: "grey", earned: "green", spent: "grey", held: "amber", released: "grey", admin: "blue" };

// Credit history (admin view) and WF-58d "adjustment applied" (FR-A7 steps 5–6)
function AdminCreditHistory(props) {
   const [info, setInfo] = useState(null);
   const [error, setError] = useState("");
   const [showAdjust, setShowAdjust] = useState(false);
   const [toast, setToast] = useState("");
   const [refreshKey, setRefreshKey] = useState(0);

   // GET /api/admin/users/:id/credits → user, summary, entries (newest first, with adminName and approvedByName)
   useEffect(() => {
      api.request("GET", "/admin/users/" + props.userId + "/credits").then(result => {
         if (result.ok) {
            setInfo(result.data);
            setError("");
            // "Adjust balance…" link from the user page opens the dialog straight away
            if (props.openAdjust && refreshKey === 0 && result.data.user.role !== "admin") {
               setShowAdjust(true);
            }
         }
         else {
            setError(result.data.error);
         }
      });
   }, [props.userId, refreshKey]);

   if (!info) {
      return (
         <>
            <Link className="admin-back" to="/admin/users">← Users</Link>
            {error ? <p className="admin-banner error">{error}</p> : <p>Loading…</p>}
         </>
      );
   }

   const user = info.user;
   const summary = info.summary;
   const entries = info.entries;

   function handleDone(message) {
      setShowAdjust(false);
      setToast(message);
      setRefreshKey(refreshKey + 1);   // fetch the balance and history again
      if (props.onChange) {
         props.onChange();             // lets the parent page refresh its approvals list and badges
      }
   }

   return (
      <>
         <Toast text={toast} />
         <Link className="admin-back" to={"/admin/users/" + user.id}>← {user.name}</Link>
         <div className="credit-head">
            <h2 className="admin-title">{user.name} · credit history (admin view)</h2>
            <span>Balance {summary.balance} · held {summary.held} · available {summary.available}</span>
         </div>

         {entries.length === 0 && <p className="admin-muted">No credit entries yet.</p>}
         {entries.length > 0 && (
            <div className="admin-table-wrap">
               <table className="admin-table">
                  <thead><tr><th>Date</th><th>Type</th><th>Detail</th><th>Amount</th></tr></thead>
                  <tbody>
                     {entries.map(c => (
                        <tr key={c.id}>
                           <td>{formatDate(c.date)}</td>
                           <td><Pill tone={typeTones[c.type]}>{typeLabels[c.type] || c.type}</Pill></td>
                           <td className="credit-detail">
                              {c.type === "admin"
                                 ? "“" + c.label + "” — " + c.adminName + (c.approvedByName ? ", approved by " + c.approvedByName : "")
                                 : c.label}
                           </td>
                           <td>{c.amount > 0 ? "+" + c.amount : "−" + Math.abs(c.amount)}</td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            </div>
         )}

         {user.role !== "admin" && (
            <button type="button" className="admin-button secondary credit-adjust" onClick={() => setShowAdjust(true)}>Adjust balance…</button>
         )}

         {showAdjust && <AdjustBalance user={user} summary={summary} onClose={() => setShowAdjust(false)} onDone={handleDone} />}
      </>
   );
}

export default AdminCreditHistory;
