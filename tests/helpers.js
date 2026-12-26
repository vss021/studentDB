import bcrypt from "bcrypt";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import ContentModel from "../models/contentModel.js";
import SubmissionModel from "../models/submissionModel.js";
import UserModel from "../models/userModel.js";

export const ORIGIN = "http://localhost:5173";
export const PASSWORD = "correct-horse";
export const INVITE_CODE = "test-invite-code";

export const testEnv = (overrides = {}) =>
  loadEnv({
    NODE_ENV: "test",
    MONGO_URL: "mongodb://unused",
    JWT_SECRET: "test-secret-test-secret-test-secret-test",
    TEACHER_INVITE_CODE: INVITE_CODE,
    ...overrides,
  });

let mongod;
export async function startDb() {
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
  await mongoose.connect(mongod.getUri(), { dbName: "student-test" });
  await Promise.all([UserModel.init(), ContentModel.init(), SubmissionModel.init()]);
}
export async function stopDb() {
  await mongoose.disconnect();
  await mongod?.stop();
}
export const clearDb = () =>
  Promise.all([UserModel.deleteMany(), ContentModel.deleteMany(), SubmissionModel.deleteMany()]);

export const newApp = (overrides) => createApp(testEnv(overrides));

let hash;
/** Creates a user directly and returns an agent signed in as them. */
export async function signedIn(app, role, name = role) {
  hash ??= await bcrypt.hash(PASSWORD, 4);
  const email = `${name.toLowerCase().replaceAll(" ", ".")}@example.com`;
  const user = await UserModel.create({ name, email, role, password: hash });
  const agent = request.agent(app).set("Origin", ORIGIN);
  await agent.post("/api/auth/login").send({ email, password: PASSWORD }).expect(200);
  agent.user = user;
  return agent;
}

export const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

export const assignment = (overrides = {}) => ({
  title: "Essay on rivers",
  subject: "Geography",
  description: "Write 500 words",
  deadline: day(10),
  ...overrides,
});
