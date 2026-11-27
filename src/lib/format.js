export const money = (value) =>
  new Intl.NumberFormat("vi-VN").format(value ?? 0) + " đ";
export const time = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const formatDate = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return "";
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
};
export function today() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(new Date())
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}
