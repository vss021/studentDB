import { forbidden } from "../lib/errors.js";
import { SESSION_COOKIE } from "../lib/session.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const originOf = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/**
 * CSRF defence that also holds when the cookie is SameSite=None: writes must come from an
 * allowed origin. Browsers always send Origin (or Referer) on cross-site writes; a request
 * with neither is accepted only when it carries no session.
 */
export const originCheck = (env) => (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  const source = req.get("origin") ?? (req.get("referer") && originOf(req.get("referer")));
  const allowed =
    source === undefined ? !req.cookies?.[SESSION_COOKIE] : env.clientOrigins.includes(source);
  if (!allowed) throw forbidden("This request came from an origin that is not allowed");
  next();
};
