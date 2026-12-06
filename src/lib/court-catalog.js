import { api } from "./api";

let activeCitiesRequest;

export function readCourtCities() {
  activeCitiesRequest ??= api("/courts/cities", { signal: AbortSignal.timeout(10_000) })
    .then(({ cities }) => {
      if (!Array.isArray(cities)) throw new Error("Chưa nhận được danh sách khu vực.");
      return cities;
    })
    .finally(() => { activeCitiesRequest = undefined; });
  return activeCitiesRequest;
}

export async function readCourtCatalog(query, signal) {
  const load = async (timeout) => {
    const result = await api(`/courts?${query}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]) });
    if (!Array.isArray(result?.courts) || !Number.isInteger(result.total) || !Number.isInteger(result.pages))
      throw new Error("Chưa nhận được danh sách sân. Vui lòng thử lại.");
    return result;
  };
  try {
    return await load(5_000);
  } catch (error) {
    if (signal.aborted || (error.status && ![502, 503, 504].includes(error.status))) throw error;
    return load(11_000);
  }
}
