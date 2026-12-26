import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import request from "supertest";
import UserModel from "../models/userModel.js";
import { INVITE_CODE, ORIGIN, PASSWORD, clearDb, newApp, signedIn, startDb, stopDb } from "./helpers.js";

before(startDb);
after(stopDb);
beforeEach(clearDb);

const ann = { name: "Ann", email: "Ann@Example.com", password: PASSWORD };
const post = (app, path, body, origin = ORIGIN) => request(app).post(path).set("Origin", origin).send(body);

describe("sign-up", () => {
  it("creates a student, starts a session and never returns the password", async () => {
    const res = await post(newApp(), "/api/auth/signup", { ...ann, role: "teacher" }).expect(201);
    assert.deepEqual(Object.keys(res.body.data).sort(), ["_id", "email", "name", "role"]);
    assert.equal(res.body.data.role, "student");
    assert.equal(res.body.data.email, "ann@example.com");
    assert.match(res.headers["set-cookie"][0], /HttpOnly.*SameSite=Lax/);
    const stored = await UserModel.findOne().select("+password");
    assert.ok(await bcrypt.compare(PASSWORD, stored.password));
  });

  it("creates a teacher only with the right invite code", async () => {
    const app = newApp();
    const wrong = await post(app, "/api/auth/signup", { ...ann, teacherCode: "guess" }).expect(403);
    assert.ok(wrong.body.fieldErrors.teacherCode);
    assert.equal(await UserModel.countDocuments(), 0);
    const res = await post(app, "/api/auth/signup", { ...ann, teacherCode: INVITE_CODE }).expect(201);
    assert.equal(res.body.data.role, "teacher");
  });

  it("has teacher sign-up disabled when no code is configured", async () => {
    await post(newApp({ TEACHER_INVITE_CODE: "" }), "/api/auth/signup", { ...ann, teacherCode: INVITE_CODE }).expect(403);
  });

  it("rejects duplicates and invalid input with field errors", async () => {
    const app = newApp();
    await post(app, "/api/auth/signup", ann).expect(201);
    await post(app, "/api/auth/signup", { ...ann, email: "ANN@example.com" }).expect(409);
    const res = await post(app, "/api/auth/signup", { name: " ", email: "x", password: "short" }).expect(400);
    assert.deepEqual(Object.keys(res.body.fieldErrors).sort(), ["email", "name", "password"]);
  });
});

describe("login", () => {
  it("answers identically for an unknown email and a wrong password", async () => {
    const app = newApp();
    await signedIn(app, "student", "Ann");
    const wrong = await post(app, "/api/auth/login", { email: ann.email, password: "nope" }).expect(401);
    const unknown = await post(app, "/api/auth/login", { email: "no@example.com", password: "nope" }).expect(401);
    assert.deepEqual(wrong.body, unknown.body);
  });

  it("rejects query objects in place of strings", async () => {
    await post(newApp(), "/api/auth/login", { email: { $ne: null }, password: { $ne: null } }).expect(400);
  });

  it("limits repeated failures per account", async () => {
    const app = newApp();
    const attempt = () => post(app, "/api/auth/login", { email: ann.email, password: "nope" });
    for (let i = 0; i < 10; i += 1) await attempt().expect(401);
    const res = await attempt().expect(429);
    assert.equal(res.body.code, "RATE_LIMITED");
  });
});

describe("session", () => {
  it("identifies the user, and ends on logout", async () => {
    const agent = await signedIn(newApp(), "student", "Ann");
    const me = await agent.get("/api/auth/me").expect(200);
    assert.equal(me.body.data.name, "Ann");
    assert.equal(me.body.data.password, undefined);
    await agent.post("/api/auth/logout").expect(200);
    await agent.get("/api/auth/me").expect(401);
  });

  it("rejects forged, unsigned and expired tokens, and deleted users", async () => {
    const app = newApp();
    const agent = await signedIn(app, "teacher", "Tom");
    const sub = String(agent.user._id);
    const secret = "test-secret-test-secret-test-secret-test";
    const tokens = [
      jwt.sign({ sub }, "another-secret"),
      jwt.sign({ sub }, null, { algorithm: "none" }),
      jwt.sign({ sub }, secret, { expiresIn: -1 }),
      "garbage",
    ];
    for (const token of tokens) {
      await request(app).get("/api/auth/me").set("Cookie", `eduassign_session=${token}`).expect(401);
    }
    await UserModel.deleteMany();
    await agent.get("/api/auth/me").expect(401);
  });

  it("applies a role change immediately", async () => {
    const agent = await signedIn(newApp(), "teacher", "Tom");
    await UserModel.updateOne({ _id: agent.user._id }, { role: "student" });
    await agent.post("/api/assignments").send({}).expect(403);
  });
});

describe("cross-origin protection", () => {
  it("rejects writes from other origins and session writes without an origin", async () => {
    const app = newApp({ COOKIE_SAMESITE: "none" });
    await post(app, "/api/auth/login", {}, "https://evil.example").expect(403);
    await post(app, "/api/auth/login", {}, "null").expect(403);
    await request(app).post("/api/auth/logout").set("Cookie", "eduassign_session=x").expect(403);
    await request(app)
      .post("/api/auth/logout")
      .set("Cookie", "eduassign_session=x")
      .set("Referer", `${ORIGIN}/teacher`)
      .expect(200);
  });

  it("sends a Secure, partitioned cookie when SameSite is none", async () => {
    const res = await post(newApp({ COOKIE_SAMESITE: "none" }), "/api/auth/signup", ann).expect(201);
    const cookie = res.headers["set-cookie"][0];
    for (const flag of ["HttpOnly", "Secure", "Partitioned", "SameSite=None"]) assert.ok(cookie.includes(flag), flag);
  });

  it("allows credentials only for configured origins", async () => {
    const app = newApp();
    const ok = await request(app).get("/api/auth/me").set("Origin", ORIGIN);
    assert.equal(ok.headers["access-control-allow-origin"], ORIGIN);
    assert.equal(ok.headers["access-control-allow-credentials"], "true");
    const bad = await request(app).get("/api/auth/me").set("Origin", "https://evil.example");
    assert.equal(bad.headers["access-control-allow-origin"], undefined);
  });
});
