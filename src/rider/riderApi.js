import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../auth/api";

export function useRiderData(path) {
   const [result, setResult] = useState(null);
   const [version, setVersion] = useState(0);

   useEffect(() => {
      if (!path) return;
      let current = true;
      api.request("GET", path).then(response => {
         if (current) setResult({ ...response, path });
      });
      return () => { current = false; };
   }, [path, version]);

   return {
      response: result && result.path === path ? result : null,
      reload: () => setVersion(previous => previous + 1)
   };
}

export function RiderLoadState({ response }) {
   if (!response) return <p role="status">Loading…</p>;
   if (response.ok) return null;
   return <>
      <p role="alert">{response.data.error}</p>
      {response.status === 401 && <Link to="/account/sign-in">Sign in</Link>}
   </>;
}
