export function portalForPath(pathname) {
  return /^\/(owner|admin)(\/|$)/.test(pathname) ? "management" : "customer";
}
