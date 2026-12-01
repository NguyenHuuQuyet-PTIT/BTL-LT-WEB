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

export function isWeekendDate(date) {
  validateDate(date);
  const [year, month, day] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 || weekday === 6;
}

function findPriceRule(rules, dayType, startMinute) {
  const appliesAtTime = (rule) =>
    startMinute >= rule.startMinute && startMinute < rule.endMinute;
  return (
    rules.find((rule) => rule.dayType === dayType && appliesAtTime(rule)) ||
    rules.find((rule) => rule.dayType === "all" && appliesAtTime(rule))
  );
}

export function getSlotPricePerHour(court, date, startMinute) {
  const rules = Array.isArray(court?.priceRules) ? court.priceRules : [];
  if (!rules.length) return Number(court?.pricePerHour || 0);
  const dayType = isWeekendDate(date) ? "weekend" : "weekday";
  const matchRule = findPriceRule(rules, dayType, startMinute);
  return Number(matchRule ? matchRule.pricePerHour : court?.pricePerHour || 0);
}

export function getSlotPrice(court, date, startMinute) {
  return Math.round(getSlotPricePerHour(court, date, startMinute) / 2);
}

export function buildCourtPriceTable(court) {
  const starts = buildSlots(court.openMinute, court.closeMinute);
  const rules = Array.isArray(court.priceRules) ? court.priceRules : [];
  const dayTypes = rules.some((rule) => rule.dayType !== "all")
    ? ["weekday", "weekend"]
    : ["all"];

  return dayTypes.flatMap((dayType) => {
    const rows = [];
    for (const startMinute of starts) {
      const rule = findPriceRule(rules, dayType, startMinute);
      const pricePerHour = Number(rule?.pricePerHour ?? court.pricePerHour);
      const label = rule ? rule.label || "Khung giá" : "Giá tiêu chuẩn";
      const endMinute = startMinute + 30;
      const previous = rows.at(-1);
      if (previous?.pricePerHour === pricePerHour && previous.label === label) {
        previous.endMinute = endMinute;
      } else {
        rows.push({
          dayType,
          label,
          startMinute,
          endMinute,
          pricePerHour,
          pricePerSlot: Math.round(pricePerHour / 2),
        });
      }
    }
    return rows;
  });
}

export function validatePriceRules(rules = []) {
  if (!Array.isArray(rules))
    throw new Error("Bảng giá theo khung giờ không hợp lệ.");
  if (rules.length > 20)
    throw new Error("Tối đa 20 khung giá cho mỗi sân.");
  return rules.map((rule) => {
    const dayType = ["all", "weekday", "weekend"].includes(rule?.dayType)
      ? rule.dayType
      : "all";
    const startMinute = Number(rule?.startMinute);
    const endMinute = Number(rule?.endMinute);
    const pricePerHour = Number(rule?.pricePerHour);
    const label = String(rule?.label ?? "").trim().slice(0, 60);
    if (
      !Number.isInteger(startMinute) ||
      !Number.isInteger(endMinute) ||
      startMinute < 0 ||
      endMinute > 1440 ||
      startMinute >= endMinute ||
      startMinute % 30 ||
      endMinute % 30
    ) {
      throw new Error("Khung giờ trong bảng giá phải theo bước 30 phút.");
    }
    if (
      !Number.isFinite(pricePerHour) ||
      pricePerHour < 0 ||
      pricePerHour > 100_000_000
    ) {
      throw new Error("Giá theo giờ trong bảng giá không hợp lệ.");
    }
    return { label, dayType, startMinute, endMinute, pricePerHour };
  });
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
