import station from "./station.css?inline";
import browser from "./browser.css?inline";

// Keep even unqualified rules (including media queries and popup styles) out of other skins.
const styles = document.createElement("style");
styles.dataset.interface = "station";
styles.textContent = station + "\n" + browser;

export function setStationStyles(enabled:boolean) {
 if(enabled)document.head.append(styles);
 else styles.remove();
}
