// The AI chat section: ask about the group's schedule ("when is everyone free Friday?"),
// chat a little, or add an event in plain words and confirm it before it goes on your
// Google Calendar. The conversation lives only on this page.

import type { Auth } from "firebase/auth";
import { parseEventRequest, parseTimeAnswer, parseWhenAnswer, type EventDraft } from "./assistant";
import { ADD_REQUEST, HELP_TEXT, answer, type ScheduleContext } from "./assistantBrain";
import { eventTimeLabel } from "./events";
import { addToGoogleCalendar, getGoogleAccess, type GoogleSignIn } from "./googleCalendar";

const EXAMPLES = [
  "When is everyone free this week?",
  "Who's busy tonight?",
  "What's my next event?",
  "Add study session tomorrow 6-8pm at Grainger",
];
const CANCEL_WORDS = /^(?:cancel|never ?mind|stop|no|nope)\b/i;

/** What the assistant is waiting for after asking a follow-up question. */
type Pending =
  | { kind: "time"; title: string; location: string; day: Date }
  | { kind: "date"; title: string; location: string }
  | null;

export interface AssistantView {
  element: HTMLElement;
  /** Gives the chatbot the latest view of the group's calendars. */
  update(context: Omit<ScheduleContext, "now">): void;
}

/**
 * Builds the AI chat once per group page, so the conversation survives the page
 * re-rendering. `onEventAdded` lets the group page refresh the person's busy times.
 */
export function createAssistantView(auth: Auth, onEventAdded: (signIn: GoogleSignIn) => Promise<void>): AssistantView {
  const element = document.createElement("section");
  element.className = "panel chat assistant";
  element.innerHTML = `
    <ul class="chat-messages assistant-messages" aria-live="polite"></ul>
    <form class="row chat-form">
      <input type="text" maxlength="200" placeholder="Ask about the schedule, or add an event" aria-label="Message the assistant" autocomplete="off" />
      <button type="submit">Send</button>
    </form>
  `;
  const list = element.querySelector<HTMLUListElement>(".assistant-messages")!;
  const form = element.querySelector<HTMLFormElement>(".chat-form")!;
  const input = form.querySelector("input")!;
  let pending: Pending = null;
  let schedule: Omit<ScheduleContext, "now"> | null = null;

  function addMessage(from: "me" | "assistant", ...content: (string | Node)[]): HTMLElement {
    const item = document.createElement("li");
    item.className = from === "me" ? "chat-message mine" : "chat-message assistant-message";
    const bubble = document.createElement("div");
    bubble.className = "chat-bubble";
    const text = document.createElement("div");
    text.className = "chat-text";
    text.append(...content);
    bubble.append(text);
    item.append(bubble);
    list.append(item);
    list.scrollTop = list.scrollHeight;
    return bubble;
  }

  function reply(...content: (string | Node)[]): HTMLElement {
    return addMessage("assistant", ...content);
  }

  function dayName(date: Date): string {
    return date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
  }

  /** Shows what the assistant understood, with buttons to add it or not. */
  function preview(event: EventDraft): void {
    pending = null;
    const card = document.createElement("div");
    card.className = "assistant-preview";
    const title = document.createElement("strong");
    title.textContent = event.title;
    const when = document.createElement("span");
    when.textContent = eventTimeLabel(event);
    card.append(title, when);
    if (event.location) {
      const where = document.createElement("span");
      where.textContent = `📍 ${event.location}`;
      card.append(where);
    }
    const buttons = document.createElement("div");
    buttons.className = "row";
    const add = document.createElement("button");
    add.type = "button";
    add.textContent = "Add to my calendar";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "link";
    cancel.textContent = "Cancel";
    buttons.append(add, cancel);
    card.append(buttons);

    const finish = () => {
      add.disabled = true;
      cancel.disabled = true;
    };
    add.addEventListener("click", async () => {
      finish();
      add.textContent = "Adding…";
      try {
        // Sign-in (if needed) comes first, straight from the click, so the popup isn't blocked.
        const signIn = await getGoogleAccess(auth);
        const { link } = await addToGoogleCalendar(signIn.accessToken, { ...event, notes: "" }, "Added with Grouptivities");
        add.textContent = "Added ✓";
        const open = document.createElement("a");
        open.href = link;
        open.target = "_blank";
        open.rel = "noopener noreferrer";
        open.textContent = "Open it in Google Calendar";
        reply(`Done! "${event.title}" is on your calendar. `, open);
        // Update the group's view of your busy times so the heatmap includes it.
        await onEventAdded(signIn).catch(() => undefined);
      } catch (error) {
        add.textContent = "Add to my calendar";
        add.disabled = false;
        cancel.disabled = false;
        reply(`Sorry, I couldn't add that. ${error instanceof Error ? error.message : ""}`);
      }
    });
    cancel.addEventListener("click", () => {
      finish();
      reply("Okay, I won't add it.");
    });
    reply("Here's what I got. Should I add it?", card);
  }

  function respond(text: string): void {
    const now = new Date();
    if (CANCEL_WORDS.test(text)) {
      pending = null;
      reply("Okay, never mind. Tell me about another event whenever you're ready.");
      return;
    }
    if (pending?.kind === "time") {
      const times = parseTimeAnswer(text, pending.day, now);
      if (times) preview({ title: pending.title, start: times.start, end: times.end, location: times.location || pending.location });
      else reply(`I didn't catch a time. When on ${dayName(pending.day)}? Try "3pm" or "6-8pm".`);
      return;
    }
    if (pending?.kind === "date") {
      const when = parseWhenAnswer(text, now);
      if (!when) reply(`I didn't catch that. When is "${pending.title}"? Try "tomorrow at 4pm" or "Friday 6-8pm".`);
      else if ("day" in when) {
        pending = { kind: "time", title: pending.title, location: when.location || pending.location, day: when.day };
        reply(`What time on ${dayName(when.day)}?`);
      } else preview({ title: pending.title, start: when.start, end: when.end, location: when.location || pending.location });
      return;
    }
    const scheduleAnswer = schedule ? answer(text, { ...schedule, now }) : null;
    if (scheduleAnswer) {
      reply(scheduleAnswer);
      return;
    }
    const result = parseEventRequest(text, now);
    // Only treat a message as a new event if it asks to add one, or clearly gives a day and time.
    if (!ADD_REQUEST.test(text) && result.kind !== "event") {
      reply(`I'm not sure how to help with that one. ${HELP_TEXT}`);
      return;
    }
    if (result.kind === "event") preview(result.event);
    else if (result.kind === "needsTime") {
      pending = { kind: "time", title: result.title, location: result.location, day: result.day };
      reply(`What time is "${result.title}" on ${dayName(result.day)}?`);
    } else if (result.kind === "needsDate") {
      pending = { kind: "date", title: result.title, location: result.location };
      reply(`When is "${result.title}"? Try something like "tomorrow at 4pm" or "Friday 6-8pm".`);
    } else reply(result.message);
  }

  function send(text: string): void {
    const message = text.trim();
    if (!message) return;
    addMessage("me", message);
    respond(message);
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    send(input.value);
    input.value = "";
    input.focus();
  });

  // A greeting with examples you can click to try.
  const examples = document.createElement("div");
  examples.className = "assistant-examples";
  for (const example of EXAMPLES) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "secondary small";
    chip.textContent = example;
    chip.addEventListener("click", () => send(example));
    examples.append(chip);
  }
  reply("Hi! I know your group's schedule. Ask me who's free or busy, what's coming up, or tell me an event to add to your calendar. Try one of these:", examples);

  return {
    element,
    update(context) {
      schedule = context;
    },
  };
}
