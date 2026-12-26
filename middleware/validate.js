import { ApiError } from "../lib/errors.js";

/** Parses the given request parts and exposes only validated, known fields on `req.valid`. */
export const validate = (schemas) => (req, _res, next) => {
  req.valid = {};
  const fieldErrors = {};
  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (result.success) {
      req.valid[part] = result.data;
      continue;
    }
    for (const issue of result.error.issues) {
      fieldErrors[issue.path.join(".") || "form"] ??= issue.message;
    }
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Please check the highlighted fields", fieldErrors);
  }
  next();
};
