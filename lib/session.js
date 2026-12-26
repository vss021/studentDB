import jwt from "jsonwebtoken";

export const SESSION_COOKIE = "eduassign_session";

const cookieOptions = (env) => ({
  httpOnly: true,
  secure: env.cookieSecure,
  sameSite: env.cookieSameSite,
  // Lets browsers that block third-party cookies keep a cross-site session (CHIPS).
  partitioned: env.cookieSameSite === "none",
  path: "/",
});

export function startSession(res, env, userId) {
  const token = jwt.sign({ sub: String(userId) }, env.jwtSecret, {
    algorithm: "HS256",
    expiresIn: Math.floor(env.sessionMs / 1000),
  });
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(env), maxAge: env.sessionMs });
}

export function endSession(res, env) {
  res.clearCookie(SESSION_COOKIE, cookieOptions(env));
}

/** Returns the user id, or null when the token is missing, forged or expired. */
export function readSession(req, env) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string") return null;
  try {
    return jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"] }).sub ?? null;
  } catch {
    return null;
  }
}
