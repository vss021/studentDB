/** An error whose message is safe to show to the client. */
export class ApiError extends Error {
  constructor(status, code, message, fieldErrors) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export const notFound = (what) => new ApiError(404, "NOT_FOUND", `${what} not found`);
export const forbidden = (message) => new ApiError(403, "FORBIDDEN", message);
