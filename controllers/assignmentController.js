import ContentModel from "../models/contentModel.js";
import SubmissionModel from "../models/submissionModel.js";
import { calendarDay, deadlineStatus, isLate } from "../lib/deadline.js";
import { forbidden, notFound } from "../lib/errors.js";

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Loads an assignment and proves the signed-in teacher owns it. */
export async function findOwnAssignment(id, user) {
  const assignment = await ContentModel.findById(id);
  if (!assignment) throw notFound("Assignment");
  if (!assignment.createdBy?.equals(user._id)) {
    throw forbidden("Only the teacher who created this assignment can do this");
  }
  return assignment;
}

export const createAssignmentController = (env) => {
  const serialize = (doc, user) => {
    const { _id, title, description, subject, deadline, createdAt, createdBy } = doc;
    const ownerId = createdBy?._id ?? createdBy;
    return {
      _id,
      title,
      description,
      subject,
      deadline,
      createdAt,
      createdBy: createdBy?.name ? { _id: createdBy._id, name: createdBy.name } : null,
      status: deadlineStatus(deadline, env.timeZone),
      isOwner: Boolean(ownerId) && String(ownerId) === String(user._id),
    };
  };

  /** Students see the state of their own work; teachers see counts for their own assignments. */
  const withSubmissionInfo = async (docs, user) => {
    const items = docs.map((doc) => serialize(doc, user));

    if (user.role === "student") {
      const mine = await SubmissionModel.find({
        student: user._id,
        assignment: { $in: items.map((i) => i._id) },
      })
        .select("assignment submittedAt marks reviewedAt")
        .lean();
      const byAssignment = new Map(mine.map((s) => [String(s.assignment), s]));
      return items.map((item) => {
        const s = byAssignment.get(String(item._id));
        return {
          ...item,
          mySubmission: s
            ? {
                submittedAt: s.submittedAt,
                marks: s.marks,
                reviewedAt: s.reviewedAt,
                isLate: isLate(s.submittedAt, item.deadline, env.timeZone),
              }
            : null,
        };
      });
    }

    const counts = await SubmissionModel.aggregate([
      { $match: { assignment: { $in: items.filter((i) => i.isOwner).map((i) => i._id) } } },
      {
        $group: {
          _id: "$assignment",
          total: { $sum: 1 },
          toReview: { $sum: { $cond: [{ $ifNull: ["$reviewedAt", false] }, 0, 1] } },
        },
      },
    ]);
    const byAssignment = new Map(counts.map((c) => [String(c._id), c]));
    return items.map((item) => {
      if (!item.isOwner) return item;
      const count = byAssignment.get(String(item._id));
      return { ...item, submissions: { total: count?.total ?? 0, toReview: count?.toReview ?? 0 } };
    });
  };

  return {
    async list(req, res) {
      const { page, limit, search, subject, status, mine } = req.valid.query;
      const filter = {};
      if (search) {
        const pattern = new RegExp(escapeRegex(search), "i");
        filter.$or = [{ title: pattern }, { subject: pattern }];
      }
      if (subject) filter.subject = subject;
      if (status) {
        const today = calendarDay(new Date(), env.timeZone);
        filter.deadline = status === "overdue" ? { $lt: today } : { $gte: today };
      }
      if (mine === "true") filter.createdBy = req.user._id;

      const [docs, total] = await Promise.all([
        ContentModel.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .populate("createdBy", "name")
          .lean(),
        ContentModel.countDocuments(filter),
      ]);

      res.json({
        success: true,
        data: await withSubmissionInfo(docs, req.user),
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    },

    async subjects(_req, res) {
      const subjects = await ContentModel.distinct("subject");
      res.json({ success: true, data: subjects.sort((a, b) => a.localeCompare(b)) });
    },

    async get(req, res) {
      const doc = await ContentModel.findById(req.valid.params.id).populate("createdBy", "name").lean();
      if (!doc) throw notFound("Assignment");
      const [data] = await withSubmissionInfo([doc], req.user);
      if (data.mySubmission) {
        const full = await SubmissionModel.findOne({ assignment: doc._id, student: req.user._id })
          .select("text link feedback")
          .lean();
        Object.assign(data.mySubmission, { text: full?.text, link: full?.link, feedback: full?.feedback });
      }
      res.json({ success: true, data });
    },

    async create(req, res) {
      const doc = await ContentModel.create({ ...req.valid.body, createdBy: req.user._id });
      await doc.populate("createdBy", "name");
      res.status(201).json({
        success: true,
        message: "Assignment created",
        data: (await withSubmissionInfo([doc], req.user))[0],
      });
    },

    async update(req, res) {
      const doc = await findOwnAssignment(req.valid.params.id, req.user);
      doc.set(req.valid.body);
      await doc.save();
      await doc.populate("createdBy", "name");
      res.json({
        success: true,
        message: "Assignment updated",
        data: (await withSubmissionInfo([doc], req.user))[0],
      });
    },

    async remove(req, res) {
      const doc = await findOwnAssignment(req.valid.params.id, req.user);
      await doc.deleteOne();
      await SubmissionModel.deleteMany({ assignment: doc._id });
      res.json({ success: true, message: "Assignment deleted" });
    },
  };
};
