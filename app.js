import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import { createAssignmentController } from "./controllers/assignmentController.js";
import { createAuthController } from "./controllers/authController.js";
import { createSubmissionController } from "./controllers/submissionController.js";
import { requireAuth as createRequireAuth } from "./middleware/auth.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { originCheck } from "./middleware/originCheck.js";
import { createRateLimits } from "./middleware/rateLimits.js";
import { assignmentRoutes } from "./routes/assignmentRoutes.js";
import { authRoutes } from "./routes/authRoutes.js";
import { legacyRoutes } from "./routes/legacyRoutes.js";
import { submissionRoutes } from "./routes/submissionRoutes.js";

export function createApp(env) {
  const app = express();
  app.set("trust proxy", env.trustProxy);

  app.use(helmet());
  app.get("/health", (_req, res) => {
    const healthy = mongoose.connection.readyState === 1;
    res.status(healthy ? 200 : 503).json({ success: healthy, status: healthy ? "ok" : "unavailable" });
  });

  app.use(cors({ origin: env.clientOrigins, credentials: true, maxAge: 600 }));
  app.use(cookieParser());
  app.use(originCheck(env));
  app.use(express.json({ limit: "100kb" }));
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  const requireAuth = createRequireAuth(env);
  const auth = createAuthController(env);
  const assignments = createAssignmentController(env);
  const submissions = createSubmissionController(env);

  const api = express.Router();
  api.use(legacyRoutes());
  api.use("/auth", authRoutes({ auth, requireAuth, limits: createRateLimits() }));
  api.use("/assignments", assignmentRoutes({ assignments, submissions, requireAuth }));
  api.use("/submissions", submissionRoutes({ submissions, requireAuth }));
  app.use("/api", api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
