import { useState } from "react";
import api from "../auth/api";
import { Modal } from "./AdminUI";

// Adjustments bigger than this need a second administrator (assumption A-17). The server checks it too.
const THRESHOLD = 5;

// WF-58 dialog, WF-58a validation, WF-58b above the threshold (FR-A7 steps 2–3)
function AdjustBalance(props) {
   const user = props.user;
   const summary = props.summary;   // { balance, held, available } from GET /api/admin/users/:id/credits

   const [amount, setAmount] = useState("");
   const [reason, setReason] = useState("");
   const [errors, setErrors] = useState({});

   // "+8" → 8, "-4" → -4, anything else → NaN
   const number = /^[+-]?\d+$/.test(amount.trim()) ? Number(amount.trim()) : NaN;
   const needsApproval = Math.abs(number) > THRESHOLD;

   // POST /api/admin/credits. The server checks the amount, the balance and the threshold,
   // writes the credit entry or the approval request, the notification and the audit entry.
   async function handleSubmit() {
      // Quick check so a typo doesn't need a round trip. The server repeats every check.
      if (isNaN(number) || number === 0) {
         setErrors({ amount: "Enter a whole number other than 0." });
         return;
      }

      const result = await api.request("POST", "/admin/credits", {
         userId: user.id,
         amount: number,          // a number, not the text from the input box
         reason: reason
      });
      if (!result.ok) {
         setErrors(result.data.fields || { amount: result.data.error });
         return;
      }
      // result.data.applied: true = applied now (WF-58d), false = waiting for approval (WF-58b)
      props.onDone(result.data.message);
   }

   return (
      <Modal title={"Adjust " + user.name + "'s balance"} onClose={props.onClose}>
         <div className="credit-tiles">
            <div><span>Balance</span><strong>{summary.balance}</strong></div>
            <div><span>Held</span><strong>{summary.held}</strong></div>
            <div><span>Available</span><strong>{summary.available}</strong></div>
         </div>

         <label htmlFor="amount">Adjustment (credits) *</label>
         <input type="text" id="amount" className={"credit-input" + (errors.amount ? " invalid" : "")}
            placeholder="+1 or -1" value={amount} onChange={e => { setAmount(e.target.value); setErrors({...errors, amount: ""}); }} />
         {errors.amount
            ? <p className="admin-error">⚠ {errors.amount}</p>
            : <p className="admin-hint">Whole number, not zero. Use − to remove credits; available credits can't go below 0.</p>}

         <label htmlFor="reason">Justification * (visible to the user)</label>
         <textarea id="reason" rows="3" value={reason} onChange={e => { setReason(e.target.value); setErrors({...errors, reason: ""}); }}
            className={errors.reason ? "invalid" : ""}></textarea>
         {errors.reason
            ? <p className="admin-error">⚠ {errors.reason}</p>
            : <p className="admin-hint">Required · up to 500 characters · {reason.length}/500</p>}

         {needsApproval
            ? <p className="admin-banner info">ⓘ <strong>Second approval needed</strong><br />{amount.trim()} is above the {THRESHOLD}-credit threshold, so it will wait for a second administrator's approval before it is applied.</p>
            : <p className="admin-hint">Adjustments of more than {THRESHOLD} credits need a second administrator's approval.</p>}

         <div className="admin-modal-actions">
            <button type="button" className="admin-button secondary" onClick={props.onClose}>Cancel</button>
            <button type="button" className="admin-button primary" onClick={handleSubmit}>
               {needsApproval ? "Submit for approval" : "Apply adjustment"}
            </button>
         </div>
      </Modal>
   );
}

export default AdjustBalance;
