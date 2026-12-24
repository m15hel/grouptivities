// The trading stall card: your coins, the treasure to sell, and the next straw to buy.

import { button, element, formatCoins, icon, treasureName } from "./oceanDom";
import { strawArt } from "./oceanStrawArt";
import type { Straw, Treasure } from "./oceanTypes";

export interface ShopOptions {
  coins: number;
  straw: Straw;
  /** The straw for sale, or null once you own the best one. */
  next: Straw | null;
  bag: Treasure[];
  bagValue: number;
  /** What just happened ("Sold your treasure…"), or empty. */
  notice: string;
  warning: string;
  onSell: () => void;
  onBuy: () => void;
  onClose: () => void;
}

/** The picture of one straw. */
function strawPicture({ id }: Straw): HTMLElement {
  const art = element("span", "ocean-straw-art");
  art.setAttribute("aria-hidden", "true");
  art.dataset.straw = id;
  art.innerHTML = strawArt(id);
  return art;
}

function percentOf(value: number, whole: number): string {
  return `${Math.min(100, Math.round((value / whole) * 100))}%`;
}

function bar(className: string, value: number, whole: number): HTMLElement {
  const track = element("div", className);
  const fill = element("span");
  fill.style.width = percentOf(value, whole);
  track.append(fill);
  return track;
}

/** One stat, with your straw's bar above the new straw's. The better of the two fills its bar. */
function statComparison(name: string, now: number, next: number, unit: string): HTMLElement {
  const stat = element("div", "ocean-compare-stat");
  const heading = element("div", "ocean-row");
  heading.append(element("span", "ocean-label", name), element("strong", undefined, `${now}${unit} → ${next}${unit}`));
  const best = Math.max(now, next);
  const bars = element("div", "ocean-bars");
  bars.setAttribute("aria-hidden", "true");
  for (const [label, value, kind] of [["Now", now, "now"], ["New", next, "new"]] as const) {
    bars.append(element("span", "ocean-label", label), bar(`ocean-stat-bar ocean-stat-bar-${kind}`, value, best));
  }
  stat.append(heading, bars);
  return stat;
}

function wallet({ coins, straw }: ShopOptions): HTMLElement {
  const node = element("div", "ocean-wallet");
  const total = element("p", "ocean-coins");
  total.append(icon("coin"), element("strong", undefined, formatCoins(coins)));
  const owned = element("p", "ocean-chip");
  owned.append(icon("straw"), element("span", undefined, straw.name));
  owned.title = "Your straw";
  node.append(total, owned);
  return node;
}

/** The bag's treasure counted by kind, such as "Shell ×2". */
function bagContents(bag: Treasure[]): HTMLElement {
  const counts = new Map<string, number>();
  for (const treasure of bag) counts.set(treasureName(treasure), (counts.get(treasureName(treasure)) ?? 0) + 1);
  const list = element("ul", "ocean-loot");
  for (const [name, count] of counts) list.append(element("li", "ocean-chip", `${name} ×${count}`));
  return list;
}

function sellBox({ bag, bagValue, onSell }: ShopOptions): HTMLElement {
  const box = element("div", "ocean-box ocean-sell-box");
  const heading = element("div", "ocean-row");
  const title = element("h3");
  title.append(icon("bag"), element("span", undefined, "Your bag"));
  heading.append(title);
  if (bagValue > 0) heading.append(element("strong", undefined, `Worth ${formatCoins(bagValue)}`));
  const contents = bagValue > 0 ? bagContents(bag) : element("p", "ocean-empty", "Walk over treasure to pick it up.");
  const sell = button(bagValue > 0 ? `Sell bag for ${formatCoins(bagValue)}` : "Your bag is empty", "ocean-primary ocean-sell", onSell);
  sell.disabled = bagValue <= 0;
  box.append(heading, contents, sell);
  return box;
}

/** How close your coins are to the price. */
function priceMeter(coins: number, price: number): HTMLElement {
  const saved = Math.min(coins, price);
  const meter = element("div", "ocean-price");
  const heading = element("div", "ocean-row");
  heading.append(element("span", "ocean-label", "Price"), element("strong", undefined, `${saved} / ${formatCoins(price)}`));
  const track = bar("ocean-price-bar", saved, price);
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-label", "Coins saved for this straw");
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", String(price));
  track.setAttribute("aria-valuenow", String(saved));
  meter.append(heading, track);
  return meter;
}

function strawOffer(options: ShopOptions, next: Straw): HTMLElement {
  const { coins, straw, onBuy } = options;
  const offer = element("div", "ocean-box ocean-offer");
  const heading = element("div", "ocean-offer-heading");
  const names = element("div");
  names.append(element("span", "ocean-label", "Next straw"), element("h3", undefined, next.name));
  heading.append(strawPicture(next), names);
  const missing = next.price - coins;
  const buy = button(missing > 0 ? `Need ${missing} more ${missing === 1 ? "coin" : "coins"}` : `Buy for ${formatCoins(next.price)}`, "ocean-primary ocean-buy", onBuy);
  buy.disabled = missing > 0;
  offer.append(
    heading,
    statComparison("Power", straw.power, next.power, ""),
    statComparison("Reach", straw.reach, next.reach, " m"),
    priceMeter(coins, next.price),
    buy,
  );
  return offer;
}

function bestStraw(straw: Straw): HTMLElement {
  const box = element("div", "ocean-box ocean-offer ocean-best");
  box.append(strawPicture(straw), element("p", undefined, "You have the best straw."), element("span", "ocean-label", straw.name));
  return box;
}

/** Builds the card. `close` is returned so the game can focus it. */
export function createShopPanel(options: ShopOptions): { panel: HTMLElement; close: HTMLButtonElement } {
  const panel = element("div", "ocean-panel ocean-shop");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Trading stall");
  const awning = element("div", "ocean-awning");
  awning.setAttribute("aria-hidden", "true");
  const status = element("p", "ocean-notice", options.notice);
  status.setAttribute("role", "status");
  const goods = element("div", "ocean-goods");
  goods.append(sellBox(options), options.next ? strawOffer(options, options.next) : bestStraw(options.straw));
  const close = button("Close (E)", "secondary ocean-close", options.onClose);
  const footer = element("div", "ocean-shop-footer");
  footer.append(status, close);
  const body = element("div", "ocean-shop-body");
  body.append(element("h2", "ocean-panel-title", "Trading stall"), wallet(options), goods, footer);
  if (options.warning) body.append(element("p", "ocean-warning", options.warning));
  panel.append(awning, body);
  return { panel, close };
}
