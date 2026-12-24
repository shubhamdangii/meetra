// Let the initial page assets finish before starting secondary work. The timer
// is a backstop for pages held open by an unrelated slow resource.
export function afterWindowLoad(run: () => void) {
  let timer: number;
  const start = () => {
    cancel();
    run();
  };
  const cancel = () => {
    window.removeEventListener("load", start);
    window.clearTimeout(timer);
  };
  if (document.readyState === "complete") timer = window.setTimeout(start, 0);
  else {
    window.addEventListener("load", start, { once: true });
    timer = window.setTimeout(start, 4_000);
  }
  return cancel;
}
