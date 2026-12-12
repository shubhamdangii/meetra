/** Canonical profile values shared by the form and regression checks. */
export function instagramUrl(value: string) {
  const v = value.trim(); if (!v) return null;
  const m = v.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#][^\s]*)?$/i) || v.match(/^@?([A-Za-z0-9._]{1,30})$/);
  if (!m || /^(?:p|reel|reels|stories|explore|accounts|direct)$/i.test(m[1]) || /^\.|\.$|\.\./.test(m[1])) return undefined;
  return `https://instagram.com/${m[1]}`;
}
export function linkedinUrl(value: string) {
  const v = value.trim(); if (!v) return null;
  const m = v.match(/^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([A-Za-z0-9_-]{3,100})\/?(?:[?#][^\s]*)?$/i);
  return m ? `https://www.linkedin.com/in/${m[1]}` : undefined;
}
export function nationalPhone(value: string) {
  let n = value.replace(/\D/g, "");
  if (n.length === 12 && n.startsWith("91")) n = n.slice(2);
  if (n.length === 11 && n.startsWith("0")) n = n.slice(1);
  return n.slice(0, 10);
}
export function adultDate(value: string, today = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y,m,d] = value.split("-").map(Number), parsed = new Date(y,m-1,d);
  if (y < 1900 || parsed.getFullYear() !== y || parsed.getMonth() !== m-1 || parsed.getDate() !== d) return false;
  const age = today.getFullYear()-y - (today.getMonth()+1 < m || (today.getMonth()+1===m && today.getDate()<d) ? 1 : 0);
  return age >= 18;
}
/** Only local, ordinary site paths are valid after-login destinations. */
export function safeReturnPath(value: string | null | undefined, fallback = "/events/") {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(value)) return fallback;
  try {
    const decoded = decodeURIComponent(value);
    if (decoded.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(decoded)) return fallback;
    const u = new URL(value, "https://minglos.invalid");
    return u.origin === "https://minglos.invalid" && !/^\/login\/?$/i.test(u.pathname) ? value : fallback;
  } catch { return fallback; }
}

/** Preserve query and section anchors when returning from login; remove only the deployed base path. */
export function loginReturnPath(location: Pick<Location, "pathname" | "search" | "hash">, basePath = "", fallback = "/events/") {
  const base = basePath.replace(/\/$/, "");
  const pathname = base && (location.pathname === base || location.pathname.startsWith(base + "/"))
    ? location.pathname.slice(base.length) || "/" : location.pathname;
  return safeReturnPath(pathname + location.search + location.hash, fallback);
}

/** Validate without truncating: only an Indian 10-digit mobile, optionally prefixed by +91/91/0. */
export function whatsappContact(value: string | null | undefined): string | null {
  const clean = (value ?? "").trim().replace(/[\s-]/g, "");
  const national = clean.replace(/^(?:\+91|0091|91(?=\d{10}$)|0)/, "");
  return /^[6-9]\d{9}$/.test(national) ? "+91" + national : null;
}
