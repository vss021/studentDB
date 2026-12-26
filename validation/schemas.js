import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const requiredText = (label, max) =>
  z
    .string(`${label} is required`)
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

export const idParams = z.object({ id: objectId });

const email = z
  .string("Email is required")
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Enter a valid email address"));

export const signupBody = z.object({
  name: requiredText("Name", 80),
  email,
  password: z
    .string("Password is required")
    .min(8, "Password must be at least 8 characters")
    // bcrypt silently ignores everything after 72 bytes.
    .refine((v) => Buffer.byteLength(v) <= 72, "Password must be at most 72 characters"),
  teacherCode: z.string().trim().max(200).optional(),
});

// No minimum length: accounts created before the rule existed must still get in.
export const loginBody = z.object({
  email,
  password: z.string("Password is required").min(1, "Password is required").max(1000),
});

// "2026-03-01" or a full ISO timestamp; only the day is kept.
const deadline = z
  .string("Deadline is required")
  .min(1, "Deadline is required")
  .transform((v) => v.split("T")[0])
  .pipe(z.iso.date("Enter a valid date"))
  .transform((v) => new Date(`${v}T00:00:00.000Z`));

export const assignmentBody = z.object({
  title: requiredText("Title", 150),
  subject: requiredText("Subject", 80),
  description: requiredText("Description", 5000),
  deadline,
});

export const assignmentUpdateBody = assignmentBody
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Send at least one field to change");

const paging = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const assignmentQuery = z.object({
  ...paging,
  search: z.string().trim().max(100).optional(),
  subject: z.string().trim().max(80).optional(),
  status: z.enum(["upcoming", "overdue"]).optional(),
  mine: z.enum(["true", "false"]).optional(),
});

export const submissionQuery = z.object(paging);

export const submissionBody = z
  .object({
    text: z.string().trim().max(20_000, "Answer must be at most 20000 characters").default(""),
    // http(s) only: a javascript: link would run in the teacher's browser.
    link: z.union(
      [z.literal(""), z.url({ protocol: /^https?$/ }).max(2000)],
      "Enter a full link starting with http:// or https://",
    ).default(""),
  })
  .refine((v) => v.text || v.link, { path: ["text"], message: "Write an answer or add a link" });

export const reviewBody = z.object({
  marks: z
    .number("Enter marks from 0 to 100")
    .min(0, "Marks cannot be below 0")
    .max(100, "Marks cannot be above 100"),
  feedback: z.string().trim().max(5000, "Feedback must be at most 5000 characters").default(""),
  // The version the teacher was looking at; protects against marking replaced work.
  submittedAt: z.iso.datetime().optional(),
});
