import data from "../shared/data";

// Term 261 dates (term calendar setting). Same end date the driver pages use.
// The server has the same dates in server/utils/adminTools.js.
const termStart = "2026-08-23";
const termEnd = "2026-12-17";

// The signed-in administrator, or undefined. AdminSignIn saves the user from the API with api.saveUser().
function getAdmin() {
   return data.users.find(e => e.id === data.session.userId && e.role === "admin");
}

// "4821RKA" → "4821 RKA" (same as auth/Account.js)
function formatPlate(plate) {
   return plate.substring(0, plate.length - 3) + " " + plate.substring(plate.length - 3);
}

const admin = {
   termStart: termStart,
   termEnd: termEnd,
   getAdmin: getAdmin,
   formatPlate: formatPlate
};

export default admin;
