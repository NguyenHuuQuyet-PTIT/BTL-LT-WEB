export function cartFingerprint(courtId, date, items) {
  const sorted = [...items].sort((a, b) =>
    a.subCourt.localeCompare(b.subCourt, "vi") || a.startMinute - b.startMinute,
  );
  return `${courtId}|${date}|${sorted.map((item) => `${item.subCourt}:${item.startMinute}`).join(",")}`;
}
