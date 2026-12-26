import express from "express";
import { validate } from "../middleware/validate.js";
import { loginBody, signupBody } from "../validation/schemas.js";

export function authRoutes({ auth, requireAuth, limits }) {
  const router = express.Router();
  router.post("/signup", limits.signupsPerIp, limits.failuresPerIp, validate({ body: signupBody }), auth.signup);
  router.post(
    "/login",
    limits.failuresPerIp,
    limits.failuresPerAccount,
    validate({ body: loginBody }),
    auth.login,
  );
  router.post("/logout", auth.logout);
  router.get("/me", requireAuth, auth.me);
  return router;
}
