// The map under a place: "Open in Google Maps · Directions · Show map", and the map itself.
// Events and the wishlist both use these, so a place looks and works the same in both.

import { mapsDirectionsUrl, mapsEmbedUrl, mapsSearchUrl } from "./events";
import { createMoreMenu } from "./moreMenu";

/** The links under a place. `onToggle` is called when "Show map" or "Hide map" is pressed. */
export function renderMapLinks(location: string, open: boolean, onToggle: () => void): HTMLElement {
  const links = document.createElement("p");
  links.className = "event-map-links";
  const link = (text: string, href: string) => {
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.textContent = text;
    return anchor;
  };
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "link";
  toggle.textContent = open ? "Hide map" : "Show map";
  toggle.setAttribute("aria-expanded", String(open));
  toggle.addEventListener("click", onToggle);
  links.append(link("Open in Google Maps", mapsSearchUrl(location)), " · ", link("Directions", mapsDirectionsUrl(location)), " · ", toggle);
  return links;
}

/** The same three map choices tucked behind one "Map" button, for places where room is tight. */
export function renderMapMenu(location: string, open: boolean, onToggle: () => void): HTMLElement {
  const links = renderMapLinks(location, open, onToggle);
  const [search, directions] = links.querySelectorAll("a");
  return createMoreMenu({ label: "🗺️ Map ▾", name: "Map choices", className: "event-map-menu", items: [links.querySelector("button")!, directions, search] });
}

/** A small map pinned at the place. */
export function renderMap(location: string): HTMLElement {
  const map = document.createElement("iframe");
  map.className = "event-map";
  map.src = mapsEmbedUrl(location);
  map.title = `Map of ${location}`;
  map.loading = "lazy";
  map.referrerPolicy = "no-referrer-when-downgrade";
  return map;
}
