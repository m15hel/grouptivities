// Drag-to-reorder for a vertical list of buttons (the sidebar menu).
// Items need a `data-id`. Dragging starts once the pointer moves a few pixels,
// so an ordinary click still works; Option/Alt + ↑/↓ moves the focused item.

const DRAG_START_PX = 6;

/** Which slot a dragged item belongs in, given the pointer's height and the other items' middles. */
export function dropIndex(pointerY: number, middles: number[]): number {
  const index = middles.findIndex((middle) => pointerY < middle);
  return index === -1 ? middles.length : index;
}

/**
 * Makes the items in `list` (matched by `itemSelector`) draggable. Works with
 * items that are re-rendered later, because it listens on the list itself.
 * `onReorder` gets the new order of ids.
 */
export function makeSortable(list: HTMLElement, itemSelector: string, onReorder: (ids: string[]) => void): void {
  let drag: {
    item: HTMLElement;
    pointerId: number;
    startY: number;
    started: boolean;
    others: HTMLElement[];
    itemHeight: number;
    target: number;
  } | null = null;
  let suppressClick = false;

  const items = () => [...list.querySelectorAll<HTMLElement>(itemSelector)];
  const ids = (elements: HTMLElement[]) => elements.map((element) => element.dataset.id!);

  list.addEventListener("pointerdown", (event) => {
    const item = (event.target as Element).closest<HTMLElement>(itemSelector);
    // Only mouse/pen and the main button; touch is left alone so the list can scroll.
    if (!item || event.button !== 0 || event.pointerType === "touch") return;
    drag = { item, pointerId: event.pointerId, startY: event.clientY, started: false, others: [], itemHeight: 0, target: 0 };
  });

  list.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dy = event.clientY - drag.startY;
    if (!drag.started) {
      if (Math.abs(dy) < DRAG_START_PX) return;
      drag.started = true;
      drag.item.setPointerCapture(event.pointerId);
      drag.item.classList.add("dragging");
      list.classList.add("sorting");
      const rect = drag.item.getBoundingClientRect();
      const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
      drag.itemHeight = rect.height + gap;
      drag.others = items().filter((other) => other !== drag!.item);
    }
    drag.item.style.transform = `translateY(${dy}px)`;
    // Slide the other items to open a gap where the dragged one would land.
    const startIndex = items().indexOf(drag.item);
    const middles = drag.others.map((other) => {
      const rect = other.getBoundingClientRect();
      const shift = parseFloat(other.dataset.shift ?? "0");
      return rect.top - shift + rect.height / 2;
    });
    drag.target = dropIndex(event.clientY, middles);
    drag.others.forEach((other, index) => {
      const originalIndex = index < startIndex ? index : index + 1;
      let shift = 0;
      if (originalIndex < startIndex && index >= drag!.target) shift = drag!.itemHeight;
      if (originalIndex > startIndex && index < drag!.target) shift = -drag!.itemHeight;
      other.dataset.shift = String(shift);
      other.style.transform = shift ? `translateY(${shift}px)` : "";
    });
  });

  const finish = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const { item, started, others, target } = drag;
    drag = null;
    if (!started) return;
    // The browser sends a click right after letting go (if released over the item);
    // ignore just that one, and stop ignoring right after so later clicks work.
    suppressClick = true;
    window.setTimeout(() => (suppressClick = false), 0);
    for (const element of [item, ...others]) {
      element.style.transform = "";
      delete element.dataset.shift;
    }
    item.classList.remove("dragging");
    list.classList.remove("sorting");
    const order = ids(others);
    order.splice(target, 0, item.dataset.id!);
    if (order.join() !== ids(items()).join()) onReorder(order);
  };
  list.addEventListener("pointerup", finish);
  list.addEventListener("pointercancel", finish);

  // A drag ends with a click on the item; don't let that also open the section.
  list.addEventListener(
    "click",
    (event) => {
      if (suppressClick) {
        event.stopPropagation();
        event.preventDefault();
        suppressClick = false;
      }
    },
    true,
  );

  list.addEventListener("keydown", (event) => {
    const item = (event.target as Element).closest<HTMLElement>(itemSelector);
    if (!item || !event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    const order = ids(items());
    const from = order.indexOf(item.dataset.id!);
    const to = event.key === "ArrowUp" ? from - 1 : from + 1;
    if (to < 0 || to >= order.length) return;
    order.splice(to, 0, ...order.splice(from, 1));
    onReorder(order);
    // The list re-renders; keep focus on the moved item so it can keep moving.
    requestAnimationFrame(() => list.querySelector<HTMLElement>(`${itemSelector}[data-id="${item.dataset.id}"]`)?.focus());
  });
}
