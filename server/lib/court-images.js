export function isLocalCourtImage(url) {
  return typeof url === "string" && (
    /^\/images\/(?:courts\/)?[a-z0-9-]+\.(png|jpe?g|webp)$/i.test(url) ||
    /^\/api\/courts\/uploads\/[a-f0-9]{24}$/i.test(url)
  );
}
