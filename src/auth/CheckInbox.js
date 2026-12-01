import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "./api";
import "./SignIn.css";
import "./SignUp.css";
import "./CheckInbox.css";

function CheckInbox() {
   const [searchParams] = useSearchParams();
   const [message, setMessage] = useState("");
   const [messageClass, setMessageClass] = useState("");
   const [token, setToken] = useState(searchParams.get("token") || "");

   const email = searchParams.get("email") || "";
   const vehiclePending = searchParams.get("vehicle") === "pending";

   if (email === "") {
      return (
         <div className="auth-card">
            <h1>Account not found</h1>
            <p className="auth-alert">No account was found for this email address.</p>
            <Link className="auth-link-button" to="/account/sign-up">Create an account</Link>
         </div>
      );
   }

   async function handleResend() {
      const result = await api.request("POST", "/auth/resend", { email: email });
      if (!result.ok) {
         setMessage(result.data.error);
         setMessageClass("auth-alert");
         return;
      }
      setToken(result.data.verifyToken);
      setMessage(result.data.message);
      setMessageClass("auth-success");
   }

   return (
      <div className="auth-card">
         {message && (
            <p className={messageClass} role={messageClass === "auth-alert" ? "alert" : "status"}>{message}</p>
         )}

         <p className="auth-icon" aria-hidden="true">✉</p>
         <h1>Check your inbox</h1>
         <p>We sent a verification link to <strong>{email}</strong>. The link works once and expires in 24 hours.</p>

         <button type="button" className="auth-secondary-button" onClick={handleResend}>
            Resend verification link
         </button>

         <p className="auth-center">
            <Link to="/account/sign-up">Use a different email address</Link>
         </p>

         {vehiclePending && (
            <p className="auth-info">Your vehicle will be reviewed by an administrator after you verify your email.</p>
         )}

         {token && (
            <p className="auth-demo">
               Prototype: no email is sent. <Link to={"/account/verify?token=" + token + "&email=" + email + (vehiclePending ? "&vehicle=pending" : "")}>Open the verification link</Link>
            </p>
         )}
      </div>
   );
}

export default CheckInbox;
