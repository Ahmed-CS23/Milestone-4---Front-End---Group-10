import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import data from "../shared/data";
import NavBar from "../shared/NavBar";
import names from "./names";
import formatDate from "./dates";
import api from "./api";
import "./SignIn.css";
import "./SignUp.css";
import "./Account.css";
import "./Profile.css";

function Profile() {
   const { userId } = useParams();
   const [person, setPerson] = useState(null);
   const [error, setError] = useState("");

   useEffect(() => {
      async function loadProfile() {
         setPerson(null);
         setError("");
         const result = await api.request("GET", "/users/" + userId);
         if (result.ok) {
            setPerson(result.data);
         }
         else {
            setError(result.data.error);
         }
      }

      if (data.session.userId) {
         loadProfile();
      }
   }, [userId]);

   if (!data.session.userId) {
      return (
         <div className="auth-card">
            <h1>Sign in to view profiles</h1>
            <p className="auth-muted">Profiles are only visible to signed-in KFUPM members.</p>
            <Link className="auth-link-button" to="/account/sign-in">Sign in</Link>
         </div>
      );
   }

   if (error) {
      return (
         <div>
            <NavBar />
            <div className="auth-card">
               <h1>Profile not found</h1>
               <p className="auth-muted">{error}</p>
               <Link className="auth-link-button" to="/rider">Find a ride</Link>
            </div>
         </div>
      );
   }

   if (!person) {
      return (
         <div>
            <NavBar />
            <div className="auth-card">
               <p className="auth-muted">Loading profile…</p>
            </div>
         </div>
      );
   }

   const ratings = person.reviews;
   const average = person.stats.rating === null ? "–" : person.stats.rating;
   const roleText = person.isDriver ? "Driver and rider" : "Rider";

   const isMe = person.id === data.session.userId;

   return (
      <div>
         <NavBar />
         <div className="auth-card">
            <h1>Profile</h1>

            <div className="account-box account-header">
               <p className="account-avatar">{names.getInitials(person.name)}</p>
               <div>
                  <p className="account-name">{names.getShortName(person.name)}</p>
                  <p className="auth-muted account-left">{roleText}</p>
               </div>
            </div>

            <div className="account-box account-row">
               <div>
                  <p className="auth-hint">Rating</p>
                  <p className="account-number">{average}</p>
                  <p className="auth-hint">{ratings.length} {ratings.length === 1 ? "rating" : "ratings"}</p>
               </div>
               <div>
                  <p className="auth-hint">Completed trips</p>
                  <p className="account-number">{person.stats.completedTrips}</p>
               </div>
               <div>
                  <p className="auth-hint">Late cancellations</p>
                  <p className="account-number">{person.stats.lateCancellations}</p>
               </div>
            </div>

            {person.vehicle && (
               <div className="account-box">
                  <h2>Vehicle</h2>
                  <p className="account-left">{person.vehicle.make} {person.vehicle.model} · {person.vehicle.colour}</p>
                  <p className="auth-hint">Plates are never shown to other users.</p>
               </div>
            )}

            {ratings.length > 0 && (
               <div className="account-box">
                  <h2>{roleText === "Rider" ? "Reviews from drivers" : "Reviews"}</h2>
                  {ratings.map(r => (
                     <div key={r.id} className="profile-review">
                        <p>★ {r.stars} · {r.fromRole} · {formatDate(r.date)}</p>
                        {r.review && <p className="auth-muted account-left">“{r.review}”</p>}
                     </div>
                  ))}
               </div>
            )}

            <p className="auth-hint">Only coordination details are shown. Email, plate and schedule stay private.</p>

            {isMe ?
               <Link className="auth-center" to="/account">Back to my account</Link> :
               <Link className="profile-report" to={"/account/report?subject=" + person.id}>Report this user</Link>}
         </div>
      </div>
   );
}

export default Profile;