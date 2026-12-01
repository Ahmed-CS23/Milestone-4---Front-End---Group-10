const express = require("express");
const { requireUser } = require("../middleware/auth");
const auth = require("../controllers/authController");

const router = express.Router();

router.post("/signup", auth.signup);
router.post("/verify", auth.verify);
router.post("/resend", auth.resend);
router.post("/signin", auth.signin);
router.post("/admin/signin", auth.adminSignin);
router.post("/signout", requireUser, auth.signout);
router.get("/me", requireUser, auth.me);

module.exports = router;
