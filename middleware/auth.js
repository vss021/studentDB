import UserModel from "../models/userModel.js";
import { ApiError, forbidden } from "../lib/errors.js";
import { readSession } from "../lib/session.js";

/** Loads the user from the verified session on every request, so role changes apply at once. */
export const requireAuth = (env) => async (req, _res, next) => {
  const userId = readSession(req, env);
  const user = userId && (await UserModel.findById(userId).lean());
  if (!user) throw new ApiError(401, "UNAUTHENTICATED", "Please log in to continue");
  req.user = user;
  next();
};

export const requireRole = (role) => (req, _res, next) => {
  if (req.user.role !== role) throw forbidden(`Only ${role}s can do this`);
  next();
};
