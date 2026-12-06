const vietnamClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function buildSlots(openMinute, closeMinute) {
  if (
    !Number.isInteger(openMinute) ||
    !Number.isInteger(closeMinute) ||
    openMinute < 0 ||
    closeMinute > 1440 ||
    openMinute >= closeMinute ||
    openMinute % 30 ||
    closeMinute % 30
  ) {
    throw new Error(
      "Giờ mở cửa phải theo khung 30 phút và nhỏ hơn giờ đóng cửa.",
    );
  }
  return Array.from(
    { length: (closeMinute - openMinute) / 30 },
    (_, index) => openMinute + index * 30,
  );
}

export function validateDate(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new Error("Ngày đặt sân không hợp lệ.");
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  )
    throw new Error("Ngày đặt sân không hợp lệ.");
}

export function vietnamNowParts(now = new Date()) {
  const parts = Object.fromEntries(
    vietnamClock
      .formatToParts(now)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return {
    today: `${parts.year}-${parts.month}-${parts.day}`,
    currentMinute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export function isFutureSlot(date, start, now = new Date()) {
  const { today, currentMinute } = vietnamNowParts(now);
  return date > today || (date === today && start > currentMinute);
}

export function validateBooking({
  date,
  starts,
  openMinute,
  closeMinute,
  now = new Date(),
}) {
  validateDate(date);
  const available = new Set(buildSlots(openMinute, closeMinute));
  if (
    !Array.isArray(starts) ||
    !starts.length ||
    starts.length > 48 ||
    new Set(starts).size !== starts.length ||
    starts.some((start) => !Number.isInteger(start) || !available.has(start))
  ) {
    throw new Error("Khung giờ đặt sân không hợp lệ.");
  }
  if (starts.some((start) => !isFutureSlot(date, start, now)))
    throw new Error("Không thể đặt khung giờ đã qua.");
  return [...starts].sort((a, b) => a - b);
}
