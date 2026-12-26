import { randomBytes } from "node:crypto";
import { z } from "zod";

// Hosting dashboards often leave blank variables; treat them as unset.
const optional = (schema) => z.preprocess((v) => (v === "" ? undefined : v), schema);

const isTimeZone = (value) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

const isOrigin = (value) => {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
};

const schema = z
  .object({
    NODE_ENV: optional(z.enum(["development", "test", "production"]).default("development")),
    PORT: optional(z.coerce.number().int().min(0).max(65535).default(5000)),
    MONGO_URL: z.string().min(1),
    DB_NAME: optional(z.string().default("Stundet-DB")),
    JWT_SECRET: optional(z.string().min(32).optional()),
    JWT_EXPIRES_DAYS: optional(z.coerce.number().int().min(1).max(90).default(7)),
    CLIENT_ORIGINS: optional(z.string().optional()),
    COOKIE_SAMESITE: optional(z.enum(["lax", "strict", "none"]).default("lax")),
    TRUST_PROXY: optional(z.coerce.number().int().min(0).max(10).default(0)),
    TEACHER_INVITE_CODE: optional(z.string().min(12).optional()),
    APP_TIMEZONE: optional(z.string().refine(isTimeZone, "is not a known time zone").default("UTC")),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return;
    for (const key of ["JWT_SECRET", "CLIENT_ORIGINS"]) {
      if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: "is required in production" });
    }
  });

/** Validates configuration once at boot. Errors name the variable, never its value. */
export function loadEnv(source = process.env) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join("\n")}`);
  }

  const env = parsed.data;
  const clientOrigins = (env.CLIENT_ORIGINS ?? "http://localhost:5173")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);
  if (clientOrigins.length === 0 || !clientOrigins.every(isOrigin)) {
    throw new Error("CLIENT_ORIGINS must be comma-separated origins such as https://app.example.com");
  }

  const isProduction = env.NODE_ENV === "production";
  return {
    isProduction,
    port: env.PORT,
    mongoUrl: env.MONGO_URL,
    dbName: env.DB_NAME,
    // Outside production a throwaway secret keeps setup simple; sessions end on restart.
    jwtSecret: env.JWT_SECRET ?? randomBytes(48).toString("hex"),
    hasPersistentSecret: Boolean(env.JWT_SECRET),
    sessionMs: env.JWT_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
    clientOrigins,
    cookieSameSite: env.COOKIE_SAMESITE,
    // Browsers reject SameSite=None cookies that are not Secure.
    cookieSecure: isProduction || env.COOKIE_SAMESITE === "none",
    trustProxy: env.TRUST_PROXY,
    teacherInviteCode: env.TEACHER_INVITE_CODE,
    timeZone: env.APP_TIMEZONE,
  };
}
