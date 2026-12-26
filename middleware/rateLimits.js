import { ipKeyGenerator, rateLimit } from "express-rate-limit";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

const limiter = (options) =>
  rateLimit({
    windowMs: FIFTEEN_MINUTES,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).json({
        success: false,
        code: "RATE_LIMITED",
        message: "Too many attempts. Please wait a few minutes and try again.",
      }),
    ...options,
  });

/*
 * A whole school can share one IP address, so successful requests are not counted against
 * guessing limits and the strict limit is per address AND account.
 */
export const createRateLimits = () => ({
  failuresPerIp: limiter({ limit: 50, skipSuccessfulRequests: true }),
  failuresPerAccount: limiter({
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) =>
      `${ipKeyGenerator(req.ip)}|${String(req.body?.email ?? "").trim().toLowerCase()}`,
  }),
  signupsPerIp: limiter({ limit: 200 }),
});
