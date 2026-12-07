import data from "../shared/data";

// In the production build the API is served from the same origin as the pages.
const API_URL = process.env.NODE_ENV === "production" ? "/api" : "http://localhost:5000/api";

async function request(method, path, body) {
   const options = {
      method: method,
      headers: { "Content-Type": "application/json" }
   };
   if (data.session.token) {
      options.headers.Authorization = "Bearer " + data.session.token;
   }
   if (body) {
      options.body = JSON.stringify(body);
   }

   try {
      const response = await fetch(API_URL + path, options);
      const result = await response.json();
      return { ok: response.ok, status: response.status, data: result };
   }
   catch (error) {
      return { ok: false, status: 0, data: { error: "Can’t reach the server. Check that it is running." } };
   }
}

function saveUser(user) {
   const index = data.users.findIndex(u => u.id === user.id);
   if (index === -1) {
      data.users.push(user);
   }
   else {
      data.users[index] = { ...data.users[index], ...user };
   }
}

const api = { request: request, saveUser: saveUser };

export default api;
