import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "./api";
import "./SignIn.css";
import "./CheckInbox.css";

let checkedToken = "";

function Verify() {
   const [searchParams] = useSearchParams();
   const [result, setResult] = useState("checking");
   const [newToken, setNewToken] = useState("");
   const [message, setMessage] = useState("");

   const token = searchParams.get("token") || "";
   const email = searchParams.get("email") || "";
   const vehiclePending = searchParams.get("vehicle") === "pending";

   useEffect(() => {
      async function verifyEmail() {
         const response = await api.request("POST", "/auth/verify", { token: token });
         if (response.ok) {
            setResult("success");
         }
         else if (response.status === 410) {
            setResult("expired");
         }
         else {
            setResult("invalid");
         }
      }

      if (token !== "" && checkedToken !== token) {
         checkedToken = token;
         verifyEmail();
      }
      else if (token === "") {
         setResult("invalid");
      }
   }, [token]);

   async function handleSendNew() {
      const response = await api.request("POST", "/auth/resend", { email: email });
      if (!response.ok) {
         setMessage(response.data.error);
         return;
      }
      setNewToken(response.data.verifyToken);
   }

   if (result === "checking") {
      return (
         <div className="auth-card">
            <h1>Checking your link…</h1>
         </div>
      );
   }

   if (result === "success") {
      return (
         <div className="auth-card">
            <h1>Email verified</h1>
            <p>You can now find rides. We added <strong>2 starting credits</strong> to your account.</p>
            {vehiclePending && (
               <p className="auth-muted">Your vehicle is pending review. You can offer seats once an administrator approves it.</p>
            )}
            <Link className="auth-link-button" to="/account/sign-in">Sign in</Link>
         </div>
      );
   }

   if (result === "expired") {
      return (
         <div className="auth-card">
            {message && <p className="auth-alert" role="alert">{message}</p>}
            <p className="auth-icon">⏰</p>
            <h1>This link has expired</h1>
            <p className="auth-muted">Verification links expire after 24 hours.</p>
            {newToken ?
               <Link className="auth-link-button" to={"/account/check-inbox?email=" + email + "&token=" + newToken + (vehiclePending ? "&vehicle=pending" : "")}>Check your inbox</Link> :
               <button type="button" className="auth-link-button" onClick={handleSendNew}>Send a new link</button>}
            <p className="auth-center">
               <Link to="/account/sign-in">Back to sign in</Link>
            </p>
         </div>
      );
   }

   return (
      <div className="auth-card">
         <p className="auth-icon">⚠</p>
         <h1>This link can’t be used</h1>
         <p className="auth-muted">The link is invalid or has already been used.</p>
         <Link className="auth-link-button" to="/account/sign-in">Sign in</Link>
      </div>
   );
}

export default Verify;
