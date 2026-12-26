import express from "express";
import { requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  assignmentBody,
  assignmentQuery,
  assignmentUpdateBody,
  idParams,
  submissionBody,
  submissionQuery,
} from "../validation/schemas.js";

export function assignmentRoutes({ assignments, submissions, requireAuth }) {
  const router = express.Router();
  const teacher = requireRole("teacher");
  const student = requireRole("student");
  router.use(requireAuth);

  router.get("/", validate({ query: assignmentQuery }), assignments.list);
  router.post("/", teacher, validate({ body: assignmentBody }), assignments.create);
  router.get("/subjects", assignments.subjects);
  router.get("/:id", validate({ params: idParams }), assignments.get);
  router.put("/:id", teacher, validate({ params: idParams, body: assignmentUpdateBody }), assignments.update);
  router.delete("/:id", teacher, validate({ params: idParams }), assignments.remove);

  router.put("/:id/submission", student, validate({ params: idParams, body: submissionBody }), submissions.submit);
  router.get(
    "/:id/submissions",
    teacher,
    validate({ params: idParams, query: submissionQuery }),
    submissions.listForAssignment,
  );
  return router;
}
