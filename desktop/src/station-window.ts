import { Service, events } from "./mygo";
import { t } from "./i18n";

const sidebarKey = "synomusic.station.sidebarHidden";
let collapsed = false;
try { collapsed = localStorage.getItem(sidebarKey) === "true"; } catch { /* Session only. */ }

export function bindStationSidebar(app: HTMLElement, inQueue: boolean, closeQueue: () => void, refresh: () => void) {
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
  else { sync(); refresh(); }
 };
 sync();
}

// Reuse the web toolbar's localized commands and permissions. Only display
// labels and small integer IDs cross the bridge, never connection credentials.
export function nativeStationToolbar(app: HTMLElement) {
 const ids = new Map<string, number>();
 const buttons = new Map<number, HTMLButtonElement>();
 events.stationToolbarCommand.on(id => {
  const button = buttons.get(id);
  if (button?.isConnected && !button.closest("[inert]")) button.click();
 });

 let desired = "", pending = false;
 async function apply() {
  pending = true;
  try {
   let sent: string;
   do {
    sent = desired;
    const active = await Service.setStationToolbar(sent);
    app.classList.toggle("station-native", active);
   } while (sent !== desired);
  } catch {
   app.classList.remove("station-native");
   desired = "";
  } finally { pending = false; }
 }

 return () => {
  const strip = app.querySelector<HTMLElement>(".window-strip");
  buttons.clear();
  let next = "";
  if (strip) {
   const action = (node: Element | null) => {
    if (!(node instanceof HTMLButtonElement)) return {id:-1,label:"",checked:false};
    const key = node.dataset.switchSource ? "source:"+node.dataset.switchSource :
     node.id || node.dataset.action || "view:"+node.dataset.view;
    if (!ids.has(key)) ids.set(key, ids.size);
    const id = ids.get(key)!;
    buttons.set(id, node);
    const label = node.textContent?.trim() || node.getAttribute("aria-label") || node.title;
    const checked = node.getAttribute("aria-pressed")==="true" || node.getAttribute("aria-expanded")==="true";
    return {id,label,checked};
   };
   const item = (selector: string) => action(strip.querySelector(selector));
   const menu = (selector: string) => Array.from(strip.querySelectorAll(selector+" > *"),action);
   next = JSON.stringify({
    brand:strip.querySelector(".brand")?.textContent?.trim(), sidebar:item("#toggle-sidebar"),
    mini:item('[data-action="mini-player"]'), refresh:item('[data-action="refresh"]'),
    source:item(".station-connection > button"), account:item("#user-btn"),
    sources:menu("#source-menu"), settings:menu("#user-menu"),
    sidebarWidth:parseFloat(getComputedStyle(app).getPropertyValue("--station-sidebar")),
    appearance:document.documentElement.dataset.appearance || "system", blocked:strip.inert
   });
  }
  if (desired === next) return;
  desired = next;
  if (!pending) void apply();
 };
}
