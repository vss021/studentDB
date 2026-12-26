import express from "express";
import { requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { idParams, reviewBody } from "../validation/schemas.js";

export function submissionRoutes({ submissions, requireAuth }) {
  const router = express.Router();
  router.patch(
    "/:id/review",
    requireAuth,
    requireRole("teacher"),
    validate({ params: idParams, body: reviewBody }),
    submissions.review,
  );
  return router;
}
