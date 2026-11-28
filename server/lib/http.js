// Tạo lỗi HTTP kèm mã `code` tùy chọn (ví dụ WRONG_PORTAL_*) để frontend xử lý theo ngữ cảnh.
export function httpError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  if (code) error.code = code;
  return error;
}

export function validateObjectId(value) {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}
