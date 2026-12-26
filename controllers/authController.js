import bcrypt from "bcrypt";
import UserModel from "../models/userModel.js";
import { ApiError } from "../lib/errors.js";
import { isInviteCodeValid } from "../lib/inviteCode.js";
import { endSession, startSession } from "../lib/session.js";

const SALT_ROUNDS = 10;
const publicUser = ({ _id, name, email, role }) => ({ _id, name, email, role });

// Compared against when the email is unknown, so both cases take equally long.
const dummyHash = bcrypt.hash("no-such-user", SALT_ROUNDS);

export const createAuthController = (env) => ({
  async signup(req, res) {
    const { name, email, password, teacherCode } = req.valid.body;

    if (teacherCode && !isInviteCodeValid(teacherCode, env.teacherInviteCode)) {
      throw new ApiError(403, "INVALID_TEACHER_CODE", "This teacher invite code is not valid", {
        teacherCode: "This teacher invite code is not valid",
      });
    }

    const emailTaken = new ApiError(409, "EMAIL_TAKEN", "An account with this email already exists", {
      email: "An account with this email already exists",
    });
    if (await UserModel.exists({ email })) throw emailTaken;

    let user;
    try {
      user = await UserModel.create({
        name,
        email,
        password: await bcrypt.hash(password, SALT_ROUNDS),
        role: teacherCode ? "teacher" : "student",
      });
    } catch (error) {
      if (error.code === 11000) throw emailTaken; // two sign-ups at the same moment
      throw error;
    }

    startSession(res, env, user._id);
    res.status(201).json({ success: true, message: "Account created", data: publicUser(user) });
  },

  async login(req, res) {
    const { email, password } = req.valid.body;
    const user = await UserModel.findOne({ email }).select("+password").lean();
    const matches = await bcrypt.compare(password, user?.password ?? (await dummyHash));
    if (!user || !matches) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
    }
    startSession(res, env, user._id);
    res.json({ success: true, message: "Login successful", data: publicUser(user) });
  },

  logout(_req, res) {
    endSession(res, env);
    res.json({ success: true, message: "Logged out" });
  },

  me(req, res) {
    res.json({ success: true, data: publicUser(req.user) });
  },
});
