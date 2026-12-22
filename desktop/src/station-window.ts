import { t } from "./i18n";

const sidebarKey = "synomusic.station.sidebarHidden";
let collapsed = false;
try { collapsed = localStorage.getItem(sidebarKey) === "true"; } catch { /* Session only. */ }

// mygo reports the native inset in windowed mode and zero in full screen.
// AppKit can temporarily reveal the controls without changing the window size.
export function watchStationTitlebar(app: HTMLElement, signal: AbortSignal) {
 function trackEdge(event: PointerEvent) {
  if (event.clientY <= 7) app.classList.add("station-reveal");
  else if (event.clientY >= 48) clear();
 }
 function clear() { app.classList.remove("station-reveal"); }
 window.addEventListener("pointermove", trackEdge, {signal});
 document.documentElement.addEventListener("pointerleave", trackEdge, {signal});
 window.addEventListener("blur", clear, {signal});
 signal.addEventListener("abort", clear, {once:true});
}

export function bindStationSidebar(app: HTMLElement, inQueue: boolean, closeQueue: () => void) {
 const button = app.querySelector<HTMLButtonElement>("#toggle-sidebar");
 if (!button) return;
 const sidebar = app.querySelector<HTMLElement>("#station-sidebar")!;
 const search = app.querySelector<HTMLElement>(".catalog-search")!;
 const heading = app.querySelector<HTMLElement>(".toolbar .breadcrumbs")!;
 const sync = () => {
  const hidden = inQueue || collapsed;
  button.setAttribute("aria-expanded", String(!hidden));
  button.title = t(hidden ? "Show sidebar" : "Hide sidebar");
  button.setAttribute("aria-label", button.title);
  app.classList.toggle("station-sidebar-hidden", collapsed);
  if (inQueue) return;
  const focused = search.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
  sidebar.inert = hidden;
  if (collapsed) heading.after(search);
  else if (!sidebar.contains(search)) sidebar.prepend(search);
  focused?.focus({preventScroll:true});
 };
 button.onmousedown = event => {
  if (search.contains(document.activeElement)) event.preventDefault();
 };
 button.onclick = () => {
  collapsed = inQueue ? false : !collapsed;
  try { localStorage.setItem(sidebarKey, String(collapsed)); } catch { /* Session only. */ }
  if (inQueue) closeQueue();
  else sync();
 };
 sync();
}
