import dotenv from "dotenv";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { connectDB } from "./db/connectDB.js";

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function start() {
  dotenv.config({ quiet: true });
  const env = loadEnv();
  if (!env.hasPersistentSecret) {
    console.warn("JWT_SECRET is not set: using a temporary one, so sessions end when the server restarts.");
  }

  await connectDB(env);
  const server = createApp(env).listen(env.port, (error) => {
    if (error) {
      console.error("Could not start the server:", error.message);
      process.exit(1);
    }
    console.log(`Server is running on http://localhost:${server.address().port}`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

start().catch((error) => {
  console.error("Startup failed:", error.message);
  process.exit(1);
});
