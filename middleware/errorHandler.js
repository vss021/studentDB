import { ApiError } from "../lib/errors.js";

export const notFoundHandler = (_req, _res, next) =>
  next(new ApiError(404, "NOT_FOUND", "This endpoint does not exist"));

const fromBodyParser = (err) => {
  if (err.type === "entity.too.large") return new ApiError(413, "TOO_LARGE", "The request is too large");
  if (err.type?.startsWith("entity.") || err.type?.startsWith("encoding.") || err.type?.startsWith("charset.")) {
    return new ApiError(400, "BAD_REQUEST", "The request body could not be read");
  }
  // Malformed percent-encoding in the URL.
  if (err instanceof URIError) return new ApiError(400, "BAD_REQUEST", "The address is not valid");
  return null;
};

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const known = err instanceof ApiError ? err : fromBodyParser(err);
  if (!known) console.error(`${req.method} ${req.path} failed:`, err);

  const { status, code, message, fieldErrors } =
    known ?? new ApiError(500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
  res.status(status).json({ success: false, code, message, ...(fieldErrors && { fieldErrors }) });
}
