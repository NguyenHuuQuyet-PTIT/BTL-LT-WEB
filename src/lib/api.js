import { portalForPath } from "./portal";

export async function api(path, { body, portal = portalForPath(window.location.pathname), ...options } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      credentials: "include",
      ...options,
      headers: {
        "X-SanNha-Portal": portal,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error("Không thể kết nối máy chủ. Vui lòng thử lại.");
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      data.message || "Không thể xử lý yêu cầu. Vui lòng thử lại.",
    );
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}
