export function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function validateObjectId(value) {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}
