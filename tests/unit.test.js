import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadEnv } from "../config/env.js";
import { calendarDay, deadlineStatus, isLate } from "../lib/deadline.js";

const utc = (value) => new Date(value);

describe("deadlines", () => {
  it("end with the day in the configured time zone", () => {
    const deadline = utc("2026-01-05T00:00:00Z");
    const lateEveningInIndia = utc("2026-01-05T18:00:00Z"); // 23:30 IST
    const nextDayInIndia = utc("2026-01-05T19:00:00Z"); // 00:30 IST
    assert.equal(deadlineStatus(deadline, "Asia/Kolkata", lateEveningInIndia), "due-soon");
    assert.equal(deadlineStatus(deadline, "Asia/Kolkata", nextDayInIndia), "overdue");
    assert.equal(isLate(nextDayInIndia, deadline, "Asia/Kolkata"), true);
    assert.equal(isLate(nextDayInIndia, deadline, "UTC"), false);
    assert.equal(calendarDay(nextDayInIndia, "Asia/Kolkata").toISOString(), "2026-01-06T00:00:00.000Z");
  });

  it("distinguishes upcoming from due soon", () => {
    const now = utc("2026-01-01T12:00:00Z");
    assert.equal(deadlineStatus(utc("2026-01-03T00:00:00Z"), "UTC", now), "due-soon");
    assert.equal(deadlineStatus(utc("2026-01-04T00:00:00Z"), "UTC", now), "upcoming");
    assert.equal(deadlineStatus(null, "UTC", now), "none");
  });
});

describe("environment", () => {
  const base = { MONGO_URL: "mongodb://x" };

  it("fails fast in production without a secret or origins, without printing values", () => {
    const attempt = () => loadEnv({ ...base, NODE_ENV: "production", TEACHER_INVITE_CODE: "short" });
    assert.throws(attempt, (error) => {
      assert.match(error.message, /TEACHER_INVITE_CODE/);
      assert.doesNotMatch(error.message, /short"/);
      return true;
    });
    assert.throws(() => loadEnv({ ...base, NODE_ENV: "production" }), /JWT_SECRET[\s\S]*CLIENT_ORIGINS/);
  });

  it("rejects wildcard origins and forces Secure with SameSite=None", () => {
    assert.throws(() => loadEnv({ ...base, CLIENT_ORIGINS: "*" }), /CLIENT_ORIGINS/);
    const env = loadEnv({ ...base, COOKIE_SAMESITE: "none", CLIENT_ORIGINS: "https://a.example/, https://b.example" });
    assert.equal(env.cookieSecure, true);
    assert.deepEqual(env.clientOrigins, ["https://a.example", "https://b.example"]);
  });
});
