import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value) => createHash("sha256").update(value).digest();

/** Hashing first gives equal lengths, so timing reveals neither length nor content. */
export const isInviteCodeValid = (given, expected) =>
  Boolean(expected) && timingSafeEqual(digest(given), digest(expected));
