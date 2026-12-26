import mongoose from "mongoose";

const submissionSchema = new mongoose.Schema({
  assignment: { type: mongoose.Schema.Types.ObjectId, ref: "ContentModel", required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: "UserModel", required: true },
  text: { type: String, default: "" },
  link: { type: String, default: "" },
  submittedAt: { type: Date, required: true },
  marks: { type: Number, min: 0, max: 100, default: null },
  feedback: { type: String, default: "" },
  reviewedAt: { type: Date, default: null },
});

// One submission per student and assignment. submitWork relies on this being unique.
submissionSchema.index({ assignment: 1, student: 1 }, { unique: true });
submissionSchema.index({ assignment: 1, submittedAt: 1 });

export default mongoose.model("SubmissionModel", submissionSchema);
