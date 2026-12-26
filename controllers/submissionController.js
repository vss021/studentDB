import ContentModel from "../models/contentModel.js";
import SubmissionModel from "../models/submissionModel.js";
import { isLate } from "../lib/deadline.js";
import { ApiError, notFound } from "../lib/errors.js";
import { findOwnAssignment } from "./assignmentController.js";

const MAX_ATTEMPTS = 2;

/**
 * Creates or replaces a student's work, atomically refusing once it has been marked.
 * The filter skips marked work, so the upsert then collides with the unique index. An
 * unmarked collision means a parallel first submission won the race: try again to replace it.
 */
async function saveUnmarked(assignment, student, work) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await SubmissionModel.findOneAndUpdate(
        { assignment, student, reviewedAt: null },
        { $set: { ...work, submittedAt: new Date() } },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
      ).lean();
    } catch (error) {
      if (error.code !== 11000) throw error;
      if (attempt === MAX_ATTEMPTS) {
        throw new ApiError(
          409,
          "ALREADY_REVIEWED",
          "Your teacher has already marked this work, so it can no longer be changed",
        );
      }
    }
  }
}

export const createSubmissionController = (env) => {
  const serialize = (s, deadline) => ({
    _id: s._id,
    text: s.text,
    link: s.link,
    submittedAt: s.submittedAt,
    isLate: isLate(s.submittedAt, deadline, env.timeZone),
    marks: s.marks,
    feedback: s.feedback,
    reviewedAt: s.reviewedAt,
  });
  const withStudent = (s, deadline) => ({
    ...serialize(s, deadline),
    student: s.student ? { _id: s.student._id, name: s.student.name, email: s.student.email } : null,
  });

  return {
    async submit(req, res) {
      const assignment = await ContentModel.findById(req.valid.params.id).select("deadline").lean();
      if (!assignment) throw notFound("Assignment");
      const saved = await saveUnmarked(assignment._id, req.user._id, req.valid.body);
      res.json({ success: true, message: "Work submitted", data: serialize(saved, assignment.deadline) });
    },

    async listForAssignment(req, res) {
      const assignment = await findOwnAssignment(req.valid.params.id, req.user);
      const { page, limit } = req.valid.query;
      const filter = { assignment: assignment._id };
      const [docs, total] = await Promise.all([
        SubmissionModel.find(filter)
          .sort({ submittedAt: 1, _id: 1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .populate("student", "name email")
          .lean(),
        SubmissionModel.countDocuments(filter),
      ]);
      res.json({
        success: true,
        data: docs.map((s) => withStudent(s, assignment.deadline)),
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    },

    async review(req, res) {
      const { marks, feedback, submittedAt } = req.valid.body;
      const submission = await SubmissionModel.findById(req.valid.params.id).select("assignment").lean();
      const assignment =
        submission &&
        (await ContentModel.findOne({ _id: submission.assignment, createdBy: req.user._id }).lean());
      // Same answer for "missing" and "not yours": submissions are private.
      if (!assignment) throw notFound("Submission");

      const saved = await SubmissionModel.findOneAndUpdate(
        { _id: submission._id, ...(submittedAt && { submittedAt: new Date(submittedAt) }) },
        { $set: { marks, feedback, reviewedAt: new Date() } },
        { returnDocument: "after" },
      )
        .populate("student", "name email")
        .lean();
      if (!saved) {
        throw new ApiError(
          409,
          "SUBMISSION_CHANGED",
          "The student has changed this work since you opened it. Read the new version, then mark it.",
        );
      }
      res.json({ success: true, message: "Marks saved", data: withStudent(saved, assignment.deadline) });
    },
  };
};
