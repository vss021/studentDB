import express from "express";

/**
 * The original API paths, rewritten onto the current routes. They follow the current rules:
 * a session is required and any `userId` in the body is ignored.
 */
const ALIASES = [
  ["POST", /^\/signup\/?$/, () => "/auth/signup"],
  ["POST", /^\/login\/?$/, () => "/auth/login"],
  ["GET", /^\/(?:get|all\/assiment)\/?$/, () => "/assignments"],
  ["POST", /^\/add\/?$/, () => "/assignments"],
  ["GET", /^\/([a-f\d]{24})\/?$/i, (id) => `/assignments/${id}`],
  ["PUT", /^\/([a-f\d]{24})\/?$/i, (id) => `/assignments/${id}`],
  ["DELETE", /^\/delete\/([a-f\d]{24})\/?$/i, (id) => `/assignments/${id}`],
];

export function legacyRoutes() {
  const router = express.Router();
  router.use((req, _res, next) => {
    for (const [method, pattern, target] of ALIASES) {
      const match = req.method === method && req.path.match(pattern);
      if (match) {
        const query = req.url.slice(req.path.length);
        req.url = target(match[1]) + query;
        break;
      }
    }
    next();
  });
  return router;
}
