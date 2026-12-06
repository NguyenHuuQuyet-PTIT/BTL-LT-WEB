export const money = (value) =>
  new Intl.NumberFormat("vi-VN").format(value ?? 0) + " đ";
export const time = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const formatDate = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return "";
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
};
export const formatDateTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit",
    day: "2-digit", month: "2-digit", year: "numeric", hourCycle: "h23",
  }).format(date);
};
function vietnamNowParts(now = new Date()) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
}

export function today(now = new Date()) {
  const parts = vietnamNowParts(now);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function currentTimeLabel(now = new Date()) {
  const parts = vietnamNowParts(now);
  return `${parts.hour}:${parts.minute}`;
}

export function isFutureSlot(date, startMinute, now = new Date()) {
  const parts = vietnamNowParts(now);
  const currentDate = `${parts.year}-${parts.month}-${parts.day}`;
  const currentMinute = Number(parts.hour) * 60 + Number(parts.minute);
  return date > currentDate || (date === currentDate && startMinute > currentMinute);
}

const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export function nextDays(count = 14, baseDate = today()) {
  const [year, month, day] = baseDate.split("-").map(Number);
  return Array.from({ length: count }, (_, offset) => {
    const dt = new Date(Date.UTC(year, month - 1, day + offset));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    const dow = dt.getUTCDay();
    return {
      date: `${y}-${m}-${d}`,
      dayNum: `${d}/${m}`,
      weekdayLabel: offset === 0 ? "Hôm nay" : WEEKDAYS[dow],
      isWeekend: dow === 0 || dow === 6,
    };
  });
}

export function formatDuration(slotCount) {
  const minutes = Math.max(0, Number(slotCount) || 0) * 30;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours && remainder) return `${hours}g ${remainder}p`;
  if (hours) return `${hours} giờ`;
  return `${remainder} phút`;
}

export function dayTypeLabel(dayType) {
  if (dayType === "weekday") return "Thứ 2 – Thứ 6";
  if (dayType === "weekend") return "Thứ 7 – Chủ nhật";
  return "Cả tuần";
}
