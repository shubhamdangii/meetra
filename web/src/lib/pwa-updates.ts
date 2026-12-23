// A service worker can activate without replacing the JavaScript already running
// in an installed window. Compare the document's release with a live, uncached
// release marker; never apply an update in the middle of a booking/edit/game.
const RELEASE = /^(\d+)-[0-9a-z]+$/;
const UPDATE_PARAM = "__minglos_update";
const ATTEMPT_KEY = "minglos-pwa-update-attempt";
const CHECK_INTERVAL = 60_000;
const MIN_CHECK_GAP = 10_000;

export function isNewerRelease(current: string, next: unknown): next is string {
  if (typeof next !== "string" || next === current) return false;
  const a = current.match(RELEASE), b = next.match(RELEASE);
  return !!a && !!b && Number(b[1]) >= Number(a[1]);
}

export function safeToRefreshHome(base: string): boolean {
  const url = new URL(window.location.href);
  if (url.pathname !== base + "/" || document.visibilityState !== "visible" || window.scrollY > 120) return false;
  // Preserve login callbacks, search/filter state, active dialogs and focused fields.
  if (Array.from(url.searchParams.keys()).some(k => k !== "source" && k !== UPDATE_PARAM)) return false;
  if (url.hash || document.querySelector('[role="dialog"], [aria-modal="true"], [contenteditable="true"]')) return false;
  if (document.activeElement?.matches("input, textarea, select, button, a")) return false;
  if (Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea")).some(el => el.value && el.value !== el.defaultValue)) return false;
  return true;
}

function attempted(build: string): boolean {
  // Keep the URL guard even if sessionStorage is unavailable (e.g. restricted webviews).
  const pending = new URL(location.href).searchParams.get(UPDATE_PARAM)?.split(".")[0];
  if (pending === build) return true;
  try { return sessionStorage.getItem(ATTEMPT_KEY) === build; } catch { return false; }
}

/** Explicit or safe automatic refresh. Retains route, other parameters, and auth/session storage. */
export function applyAppRelease(build: string) {
  if (!RELEASE.test(build)) return;
  try { sessionStorage.setItem(ATTEMPT_KEY, build); } catch { /* URL still guards retries */ }
  const url = new URL(location.href);
  // Bypass old HTML held by browser/CDN; nonce also allows an explicit retry.
  url.searchParams.set(UPDATE_PARAM, build + "." + Date.now());
  location.replace(url.href);
}

function clearAppliedMarker(current: string) {
  const url = new URL(location.href), marker = url.searchParams.get(UPDATE_PARAM)?.split(".")[0];
  if (!marker || (marker !== current && !isNewerRelease(marker, current))) return;
  url.searchParams.delete(UPDATE_PARAM);
  history.replaceState(history.state, "", url.pathname + url.search + url.hash);
}

type Options = {
  base: string;
  currentBuild: string;
  isInstalled: () => boolean;
  onAvailable: (build: string) => void;
};

/** Only installed windows poll. Normal browser tabs keep the existing service worker behavior. */
export function startAppReleaseUpdates({base, currentBuild, isInstalled, onAvailable}: Options): () => void {
  if (!RELEASE.test(currentBuild)) return () => {};
  clearAppliedMarker(currentBuild);
  let stopped = false, busy = false, lastCheck = 0, newest = currentBuild;
  let controller: AbortController | undefined;
  const check = async () => {
    if (stopped || busy || document.visibilityState !== "visible" || !isInstalled() || navigator.onLine === false || Date.now() - lastCheck < MIN_CHECK_GAP) return;
    lastCheck = Date.now(); busy = true;
    controller = new AbortController();
    const timeout = window.setTimeout(() => controller?.abort(), 8000);
    try {
      const response = await fetch(base + "/app-version.json?check=" + Date.now(), { cache: "no-store", credentials: "omit", signal: controller.signal });
      if (!response.ok || stopped) return;
      const data = await response.json();
      if (stopped || !isNewerRelease(currentBuild, data?.build) || (data.build !== newest && !isNewerRelease(newest, data.build))) return;
      newest = data.build;
      if (safeToRefreshHome(base) && !attempted(newest)) applyAppRelease(newest);
      else onAvailable(newest);
    } catch { /* Offline, blocked or incomplete deploy: keep the current usable app. */ }
    finally { window.clearTimeout(timeout); controller = undefined; busy = false; }
  };
  const resume = () => { void check(); };
  const online = () => { lastCheck = 0; resume(); };
  // Stay off the first-paint critical path; resume checks happen when a user returns.
  const initial = window.setTimeout(resume, 1500);
  const interval = window.setInterval(resume, CHECK_INTERVAL);
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("focus", resume);
  window.addEventListener("pageshow", resume);
  window.addEventListener("online", online);
  return () => {
    stopped = true; controller?.abort();
    window.clearTimeout(initial); window.clearInterval(interval);
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("focus", resume);
    window.removeEventListener("pageshow", resume);
    window.removeEventListener("online", online);
  };
}
