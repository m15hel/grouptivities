// Place suggestions for the event location box, from Photon (https://photon.komoot.io),
// a free search-as-you-type service built on OpenStreetMap data.

const PHOTON_URL = "https://photon.komoot.io/api/";
const SUGGESTION_COUNT = 5;
const MIN_CHARACTERS = 3;
const TYPING_PAUSE_MS = 300;
const SEARCH_TIMEOUT_MS = 6000;

/** The address parts Photon returns for a place (any of them can be missing). */
export interface PhotonPlace {
  name?: string;
  housenumber?: string;
  street?: string;
  city?: string;
  state?: string;
  country?: string;
}

/** "Grainger Engineering Library, 1301 West Springfield Avenue, Urbana, Illinois" — skipping missing parts and repeats. */
export function formatPlace(place: PhotonPlace): string {
  const street = [place.housenumber, place.street].filter(Boolean).join(" ");
  const parts = [place.name, street, place.city, place.state].filter((part): part is string => Boolean(part));
  // Leave out the country for US places to keep names short; include it elsewhere.
  if (place.country && place.country !== "United States") parts.push(place.country);
  return parts.filter((part, index) => parts.indexOf(part) === index).join(", ");
}

async function searchPlaces(text: string, signal: AbortSignal): Promise<string[]> {
  const url = new URL(PHOTON_URL);
  url.searchParams.set("q", text);
  url.searchParams.set("limit", String(SUGGESTION_COUNT));
  url.searchParams.set("lang", "en");
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Place search failed (${response.status}).`);
  const data = (await response.json()) as { features: { properties: PhotonPlace }[] };
  const names = data.features.map((feature) => formatPlace(feature.properties)).filter(Boolean);
  return names.filter((name, index) => names.indexOf(name) === index);
}

/**
 * Turns a text input into a place search: as the person types, a list of real
 * places appears under it, and choosing one fills in its full name and address.
 */
export function attachPlaceSuggestions(input: HTMLInputElement): void {
  const wrapper = document.createElement("div");
  wrapper.className = "place-search";
  input.replaceWith(wrapper);
  const list = document.createElement("ul");
  list.className = "place-suggestions";
  list.id = `place-suggestions-${Math.random().toString(36).slice(2)}`;
  list.setAttribute("role", "listbox");
  list.hidden = true;
  wrapper.append(input, list);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-expanded", "false");

  let suggestions: string[] = [];
  let highlighted = -1;
  let pending: AbortController | null = null;
  let timer: number | undefined;

  function close(): void {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    highlighted = -1;
  }

  function choose(place: string): void {
    input.value = place;
    close();
  }

  /** A gray, unselectable line in the list, e.g. "Searching…". */
  function showMessage(message: string): void {
    const note = document.createElement("li");
    note.className = "place-message";
    note.textContent = message;
    list.replaceChildren(note);
    list.hidden = false;
    input.setAttribute("aria-expanded", "false");
  }

  function show(): void {
    if (suggestions.length === 0) {
      showMessage("No places found. You can still use what you typed.");
      return;
    }
    list.replaceChildren(
      ...suggestions.map((place, index) => {
        const option = document.createElement("li");
        option.className = "place-option";
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", String(index === highlighted));
        option.textContent = place;
        // mousedown (not click) so it runs before the input loses focus and closes the list.
        option.addEventListener("mousedown", (event) => {
          event.preventDefault();
          choose(place);
        });
        return option;
      }),
    );
    list.hidden = suggestions.length === 0;
    input.setAttribute("aria-expanded", String(!list.hidden));
  }

  input.addEventListener("input", () => {
    window.clearTimeout(timer);
    pending?.abort();
    const text = input.value.trim();
    if (text.length < MIN_CHARACTERS) {
      suggestions = [];
      close();
      return;
    }
    // Wait for a pause in typing so we don't search on every keystroke.
    timer = window.setTimeout(async () => {
      const controller = new AbortController();
      pending = controller;
      // Give up on a slow search so the list doesn't sit on "Searching…" forever.
      const giveUp = window.setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
      showMessage("Searching…");
      try {
        suggestions = await searchPlaces(text, controller.signal);
        highlighted = -1;
        if (document.activeElement === input) show();
      } catch {
        // A newer search replaced this one; it will update the list itself.
        if (pending !== controller) return;
        suggestions = [];
        if (document.activeElement === input) showMessage("Couldn't look up places right now. You can still type the location.");
      } finally {
        window.clearTimeout(giveUp);
      }
    }, TYPING_PAUSE_MS);
  });

  input.addEventListener("keydown", (event) => {
    if (list.hidden || suggestions.length === 0) {
      if (event.key === "Escape") close();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      highlighted = (highlighted + step + suggestions.length) % suggestions.length;
      show();
    } else if (event.key === "Enter" && highlighted >= 0) {
      event.preventDefault();
      choose(suggestions[highlighted]);
    } else if (event.key === "Escape") {
      close();
    }
  });

  input.addEventListener("blur", close);
}
