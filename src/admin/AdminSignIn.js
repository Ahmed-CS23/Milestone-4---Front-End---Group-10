import {useState} from "react";
import {Link, useNavigate} from "react-router-dom";
import data from "../shared/data";
import api from "../auth/api";
import "../auth/SignIn.css";

function AdminSignIn() {
   const navigate = useNavigate();

   const [inputs, setInputs] = useState({email: "", password: ""});
   const [errors, setErrors] = useState({});
   const [message, setMessage] = useState("");
   const [failedTries, setFailedTries] = useState(0);
   const [submitting, setSubmitting] = useState(false);

   function handleChange(event) {
      const name = event.target.name;
      const value = event.target.value;
      setInputs(values => ({...values, [name]: value}));
   }

   async function handleSubmit(event) {
      event.preventDefault();

      // Ignore a second click while the first request is still running
      if (submitting) {
         return;
      }

      // Locked after 5 wrong passwords (resets when the page is refreshed)
      if (failedTries >= 5) {
         setMessage("Too many attempts. Refresh the page and try again.");
         return;
      }

      const email = inputs.email.trim().toLowerCase();
      const password = inputs.password;

      const emptyError = {};
      if (email === "") {
         emptyError.email = "Enter your email.";
      }
      if (password === "") {
         emptyError.password = "Enter your password.";
      }
      setErrors(emptyError);
      setMessage("");
      if (emptyError.email || emptyError.password) {
         return;
      }

      setSubmitting(true);
      const result = await api.request("POST", "/auth/admin/signin", { email: email, password: password });
      setSubmitting(false);

      if (!result.ok) {
         // Only a wrong email or password counts as a failed try (not "server is down")
         if (result.status === 401) {
            setFailedTries(tries => tries + 1);
         }
         setMessage(result.data.error);
         return;
      }

      data.session.userId = result.data.user.id;
      data.session.token = result.data.token;
      api.saveUser(result.data.user);   // AdminLayout reads the admin's name from here
      navigate("/admin");
   }

   return (
       <form className="auth-card" onSubmit={handleSubmit} noValidate>
          <h1>UniRide Admin</h1>
          <p className="auth-muted">Use your KFUPM account.</p>

          {message && <p className="auth-alert">{message}</p>}

          <label htmlFor="email">Email *</label>
          <input
              type="email"
              id="email"
              name="email"
              value={inputs.email}
              onChange={handleChange} />
          {errors.email && <p className="auth-error">{errors.email}</p>}

          <label htmlFor="password">Password *</label>
          <input
              type="password"
              id="password"
              name="password"
              value={inputs.password}
              onChange={handleChange} />
          {errors.password && <p className="auth-error">{errors.password}</p>}

          <input type="submit" value={submitting ? "Signing in…" : "Sign in"} disabled={submitting} />

          <p className="auth-center">
             <Link to="/account/sign-in">Back to user sign-in</Link>
          </p>
       </form>
   );
}

export default AdminSignIn;