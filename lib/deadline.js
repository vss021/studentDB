/*
 * A deadline is a calendar day stored as UTC midnight of that day (the format the app
 * has always used). The day ends at midnight in the configured time zone.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const DUE_SOON_DAYS = 2;

/** The calendar day of `date` in `timeZone`, as UTC midnight, comparable with a deadline. */
export function calendarDay(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day")));
}

export function deadlineStatus(deadline, timeZone, now = new Date()) {
  if (!deadline) return "none";
  const days = (deadline - calendarDay(now, timeZone)) / DAY_MS;
  if (days < 0) return "overdue";
  return days <= DUE_SOON_DAYS ? "due-soon" : "upcoming";
}

export const isLate = (submittedAt, deadline, timeZone) =>
  Boolean(deadline) && calendarDay(submittedAt, timeZone) > deadline;
