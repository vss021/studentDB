import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import ContentModel from "../models/contentModel.js";
import SubmissionModel from "../models/submissionModel.js";
import { ORIGIN, assignment, clearDb, day, newApp, signedIn, startDb, stopDb } from "./helpers.js";

let app, teacher, other, student;
before(startDb);
after(stopDb);
beforeEach(async () => {
  await clearDb();
  app = newApp();
  teacher = await signedIn(app, "teacher", "Tina");
  other = await signedIn(app, "teacher", "Omar");
  student = await signedIn(app, "student", "Sam");
});

const create = async (overrides, by = teacher) =>
  (await by.post("/api/assignments").send(assignment(overrides)).expect(201)).body.data;

describe("assignment access", () => {
  it("requires a session", async () => {
    for (const path of ["/api/assignments", "/api/assignments/subjects", "/api/get", "/api/all/assiment"]) {
      await request(app).get(path).expect(401);
    }
  });

  it("ignores identity sent in the body", async () => {
    const body = assignment({ userId: teacher.user._id, createdBy: teacher.user._id });
    await student.post("/api/assignments").send(body).expect(403);
    await request(app).post("/api/add").set("Origin", ORIGIN).send(body).expect(401);
    const res = await other.post("/api/assignments").send(body).expect(201);
    assert.equal(res.body.data.createdBy._id, String(other.user._id));
  });

  it("lets only the owner change or delete", async () => {
    const { _id } = await create();
    for (const agent of [other, student]) {
      await agent.put(`/api/assignments/${_id}`).send({ title: "Hacked" }).expect(403);
      await agent.delete(`/api/assignments/${_id}`).expect(403);
    }
    const res = await teacher
      .put(`/api/assignments/${_id}`)
      .send({ title: "Rivers", createdBy: other.user._id })
      .expect(200);
    assert.equal(res.body.data.title, "Rivers");
    assert.equal(res.body.data.subject, "Geography");
    assert.equal(res.body.data.createdBy.name, "Tina");
    await teacher.delete(`/api/assignments/${_id}`).expect(200);
    await teacher.get(`/api/assignments/${_id}`).expect(404);
  });

  it("does not expose teacher emails", async () => {
    await create();
    const res = await student.get("/api/assignments").expect(200);
    assert.deepEqual(Object.keys(res.body.data[0].createdBy).sort(), ["_id", "name"]);
  });

  it("validates input and ids", async () => {
    const res = await teacher.post("/api/assignments").send({ title: "", deadline: "2026-02-31" }).expect(400);
    assert.deepEqual(Object.keys(res.body.fieldErrors).sort(), ["deadline", "description", "subject", "title"]);
    await teacher.get("/api/assignments/nope").expect(400);
    await teacher.get("/api/assignments?limit=1000").expect(400);
    await teacher.put(`/api/assignments/${new mongoose.Types.ObjectId()}`).send({}).expect(400);
  });
});

describe("assignment list", () => {
  it("paginates, newest first", async () => {
    for (const title of ["One", "Two", "Three"]) await create({ title });
    const res = await student.get("/api/assignments?limit=2&page=2").expect(200);
    assert.deepEqual(res.body.data.map((a) => a.title), ["One"]);
    assert.deepEqual(res.body.meta, { page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  it("filters by literal search, subject, status and owner", async () => {
    await create({ title: "Sums (part 1)", subject: "Maths" });
    await create({ title: "Old", deadline: day(-3) });
    await create({ title: "Today", deadline: day(0) }, other);
    const titles = async (query, agent = teacher) =>
      (await agent.get("/api/assignments").query(query).expect(200)).body.data.map((a) => a.title).sort();
    assert.deepEqual(await titles({ search: "(PART" }), ["Sums (part 1)"]);
    assert.deepEqual(await titles({ search: ".*" }), []);
    assert.deepEqual(await titles({ subject: "Maths" }), ["Sums (part 1)"]);
    assert.deepEqual(await titles({ status: "overdue" }), ["Old"]);
    assert.deepEqual(await titles({ status: "upcoming" }), ["Sums (part 1)", "Today"]);
    assert.deepEqual(await titles({ mine: "true" }, other), ["Today"]);
    const subjects = await student.get("/api/assignments/subjects").expect(200);
    assert.deepEqual(subjects.body.data, ["Geography", "Maths"]);
  });

  it("reads records created before this version", async () => {
    await ContentModel.collection.insertOne({
      title: "Legacy",
      subject: "Art",
      createdBy: new mongoose.Types.ObjectId(),
      createdAt: new Date("2025-07-01"),
    });
    const [item] = (await student.get("/api/assignments").expect(200)).body.data;
    assert.equal(item.createdBy, null);
    assert.equal(item.status, "none");
  });
});

describe("original API paths", () => {
  it("still work, under the current rules", async () => {
    const { body } = await teacher.post("/api/add").send(assignment()).expect(201);
    const id = body.data._id;
    assert.equal((await student.get("/api/get?limit=5").expect(200)).body.meta.limit, 5);
    assert.equal((await student.get("/api/all/assiment").expect(200)).body.data.length, 1);
    await student.get(`/api/${id}`).expect(200);
    await other.put(`/api/${id}`).send({ title: "x" }).expect(403);
    await teacher.put(`/api/${id}`).send({ title: "x" }).expect(200);
    await other.delete(`/api/delete/${id}`).expect(403);
    await teacher.delete(`/api/delete/${id}`).expect(200);
    await student.get("/api/unknown").expect(404);
  });
});

describe("submissions", () => {
  const submit = (agent, id, body) => agent.put(`/api/assignments/${id}/submission`).send(body);
  const list = (agent, id) => agent.get(`/api/assignments/${id}/submissions`);

  it("runs the full cycle: submit, replace, mark, lock", async () => {
    const { _id } = await create();
    await submit(student, _id, { text: "Draft" }).expect(200);
    await submit(student, _id, { text: "Final", link: "https://example.com/doc" }).expect(200);

    const { body } = await list(teacher, _id).expect(200);
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].text, "Final");
    assert.equal(body.data[0].student.name, "Sam");
    assert.equal(body.data[0].isLate, false);

    const url = `/api/submissions/${body.data[0]._id}/review`;
    await teacher.patch(url).send({ marks: 101 }).expect(400);
    await teacher
      .patch(url)
      .send({ marks: 88, feedback: "Good", submittedAt: body.data[0].submittedAt })
      .expect(200);

    const locked = await submit(student, _id, { text: "Sneaky" }).expect(409);
    assert.equal(locked.body.code, "ALREADY_REVIEWED");
    const mine = (await student.get(`/api/assignments/${_id}`).expect(200)).body.data.mySubmission;
    assert.equal(mine.text, "Final");
    assert.equal(mine.marks, 88);
    assert.equal(mine.feedback, "Good");

    const [row] = (await teacher.get("/api/assignments").expect(200)).body.data;
    assert.deepEqual(row.submissions, { total: 1, toReview: 0 });
  });

  it("keeps submissions private to their student and the owning teacher", async () => {
    const { _id } = await create();
    const peer = await signedIn(app, "student", "Pia");
    await submit(student, _id, { text: "Secret" }).expect(200);
    await list(other, _id).expect(403);
    await list(peer, _id).expect(403);
    const [{ _id: submissionId }] = (await list(teacher, _id)).body.data;
    await other.patch(`/api/submissions/${submissionId}/review`).send({ marks: 1 }).expect(404);
    await student.patch(`/api/submissions/${submissionId}/review`).send({ marks: 100 }).expect(403);
    assert.equal((await peer.get(`/api/assignments/${_id}`)).body.data.mySubmission, null);
    assert.equal((await other.get(`/api/assignments/${_id}`)).body.data.submissions, undefined);
    await submit(teacher, _id, { text: "x" }).expect(403);
  });

  it("refuses to mark work that changed since the teacher read it", async () => {
    const { _id } = await create();
    await submit(student, _id, { text: "v1" });
    const [seen] = (await list(teacher, _id)).body.data;
    await submit(student, _id, { text: "v2" }).expect(200);
    const res = await teacher
      .patch(`/api/submissions/${seen._id}/review`)
      .send({ marks: 50, submittedAt: seen.submittedAt })
      .expect(409);
    assert.equal(res.body.code, "SUBMISSION_CHANGED");
  });

  it("stores one submission when first submissions race", async () => {
    const { _id } = await create();
    const results = await Promise.all(["a", "b", "c", "d"].map((text) => submit(student, _id, { text })));
    assert.ok(results.some((r) => r.status === 200));
    assert.equal(await SubmissionModel.countDocuments(), 1);
  });

  it("rejects empty work and unsafe links", async () => {
    const { _id } = await create();
    for (const body of [{}, { text: "  " }, { link: "javascript:alert(1)" }, { link: "example.com" }]) {
      await submit(student, _id, body).expect(400);
    }
    await submit(student, new mongoose.Types.ObjectId(), { text: "x" }).expect(404);
  });

  it("flags late work and removes submissions with their assignment", async () => {
    const { _id } = await create({ deadline: day(-2) });
    const res = await submit(student, _id, { text: "Sorry" }).expect(200);
    assert.equal(res.body.data.isLate, true);
    await teacher.delete(`/api/assignments/${_id}`).expect(200);
    assert.equal(await SubmissionModel.countDocuments(), 0);
  });
});

describe("service", () => {
  it("reports health and hides internals in errors", async () => {
    await request(app).get("/health").expect(200);
    const bad = await teacher.post("/api/assignments").type("json").send("{oops").expect(400);
    assert.deepEqual(Object.keys(bad.body).sort(), ["code", "message", "success"]);
    await teacher.post("/api/assignments").send({ title: "x".repeat(200_000) }).expect(413);
  });
});
