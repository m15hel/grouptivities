// The group chat, stored in Firestore:
//   groups/{groupId}/messages/{messageId}   { uid, name, text, sentAt, editedAt? }

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { clockLabel } from "./combinedCalendar";
import { confirmDialog } from "./dialog";

export const MAX_MESSAGE_LENGTH = 500;
const MESSAGES_SHOWN = 100;
const UNKNOWN_SENDER_COLOR = "#cbd5e1";

export interface ChatMessage {
  id: string;
  uid: string;
  name: string;
  text: string;
  sentAt: Date;
  edited: boolean;
}

export interface ChatPerson {
  id: string;
  name: string;
  color: string;
}

export type AvatarMaker = (uid: string, fallbackName: string) => HTMLElement;

/** Trims a message and returns an error if it can't be sent. */
export function validateMessage(rawText: string): { text: string } | { error: string } {
  const text = rawText.trim();
  if (!text) return { error: "Type a message first." };
  if (text.length > MAX_MESSAGE_LENGTH) return { error: `Keep messages under ${MAX_MESSAGE_LENGTH} characters.` };
  return { text };
}

/** "2:30 PM" for today, otherwise "Thu 2:30 PM". */
export function messageTimeLabel(sentAt: Date, now: Date): string {
  const sameDay = sentAt.toDateString() === now.toDateString();
  return sameDay ? clockLabel(sentAt) : `${sentAt.toLocaleDateString(undefined, { weekday: "short" })} ${clockLabel(sentAt)}`;
}

async function sendMessage(db: Firestore, groupId: string, user: User, text: string): Promise<void> {
  await addDoc(collection(db, "groups", groupId, "messages"), {
    uid: user.uid,
    name: user.displayName || "Someone",
    text,
    sentAt: serverTimestamp(),
  });
}

async function editMessage(db: Firestore, groupId: string, messageId: string, text: string): Promise<void> {
  await updateDoc(doc(db, "groups", groupId, "messages", messageId), { text, editedAt: serverTimestamp() });
}

async function deleteMessage(db: Firestore, groupId: string, messageId: string): Promise<void> {
  await deleteDoc(doc(db, "groups", groupId, "messages", messageId));
}

/** Calls `onChange` with the latest messages, oldest first, whenever someone sends one. */
function watchMessages(
  db: Firestore,
  groupId: string,
  onChange: (messages: ChatMessage[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const latest = query(collection(db, "groups", groupId, "messages"), orderBy("sentAt", "desc"), limit(MESSAGES_SHOWN));
  return onSnapshot(
    latest,
    (snapshot) => {
      const messages = snapshot.docs.map((messageDoc) => {
        // A just-sent message has no server time yet; estimate it so it shows right away.
        const data = messageDoc.data({ serverTimestamps: "estimate" });
        return {
          id: messageDoc.id,
          uid: data.uid,
          name: data.name,
          text: data.text,
          sentAt: data.sentAt.toDate(),
          edited: Boolean(data.editedAt),
        };
      });
      onChange(messages.reverse());
    },
    onError,
  );
}

export interface ChatView {
  element: HTMLElement;
  /** Starts or stops the chat as the viewer signs in, joins, or leaves. */
  update(user: User | null, isMember: boolean, people: ChatPerson[], avatarFor?: AvatarMaker): void;
}

/**
 * Builds the chat tab once per group page, so typing and the live connection
 * survive the page re-rendering when someone's calendar changes.
 */
export function createChatView(db: Firestore, groupId: string): ChatView {
  const element = document.createElement("section");
  element.className = "panel chat";
  element.innerHTML = `
    <ul class="chat-messages" aria-live="polite"></ul>
    <p class="status chat-status" role="status"></p>
    <form class="row chat-form">
      <input type="text" maxlength="${MAX_MESSAGE_LENGTH}" placeholder="Message the group" aria-label="Message" autocomplete="off" />
      <button type="submit">Send</button>
    </form>
  `;
  const list = element.querySelector<HTMLUListElement>(".chat-messages")!;
  const status = element.querySelector<HTMLParagraphElement>(".chat-status")!;
  const form = element.querySelector<HTMLFormElement>(".chat-form")!;
  const input = form.querySelector("input")!;
  const sendButton = form.querySelector("button")!;

  let currentUser: User | null = null;
  let peopleById = new Map<string, ChatPerson>();
  let makeAvatar: AvatarMaker | undefined;
  let messages: ChatMessage[] = [];
  let loaded = false;
  // The message being edited, and what's typed so far, so a re-render doesn't lose it.
  let editing: { id: string; draft: string } | null = null;
  let stopWatching: Unsubscribe | undefined;

  function showStatus(message: string, isError = false): void {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  function renderMessages(): void {
    const wasNearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    const now = new Date();
    list.replaceChildren(
      ...messages.map((message) => {
        const item = document.createElement("li");
        item.className = message.uid === currentUser?.uid ? "chat-message mine" : "chat-message";
        const sender = peopleById.get(message.uid);
        const bubble = document.createElement("div");
        bubble.className = "chat-bubble";
        const header = document.createElement("div");
        header.className = "chat-meta";
        const name = document.createElement("span");
        name.className = "chat-name";
        name.style.setProperty("--sender-color", sender?.color ?? UNKNOWN_SENDER_COLOR);
        // Show the sender's current display name, even if they've changed it since.
        name.textContent = sender?.name ?? message.name;
        const time = document.createElement("time");
        time.textContent = messageTimeLabel(message.sentAt, now);
        header.append(name, time);
        if (message.edited) {
          const edited = document.createElement("span");
          edited.className = "chat-edited";
          edited.textContent = "edited";
          header.append(edited);
        }
        const isMine = message.uid === currentUser?.uid;
        if (isMine && editing?.id === message.id) {
          bubble.append(header, renderEditor(message, editing));
        } else {
          const text = document.createElement("p");
          text.className = "chat-text";
          text.textContent = message.text;
          bubble.append(header, text);
        }
        const column = document.createElement("div");
        column.className = "chat-column";
        column.append(bubble);
        if (isMine && editing?.id !== message.id) column.append(renderOwnActions(message));
        if (makeAvatar) item.append(makeAvatar(message.uid, message.name));
        item.append(column);
        return item;
      }),
    );
    if (messages.length === 0) {
      const empty = document.createElement("li");
      empty.className = "chat-empty";
      empty.textContent = "No messages yet. Say hi!";
      list.append(empty);
    }
    if (wasNearBottom) list.scrollTop = list.scrollHeight;
  }

  /** Edit and Delete buttons under the viewer's own messages. */
  function renderOwnActions(message: ChatMessage): HTMLElement {
    const actions = document.createElement("div");
    actions.className = "chat-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "link";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => {
      editing = { id: message.id, draft: message.text };
      renderMessages();
      element.querySelector<HTMLInputElement>(".chat-edit-input")?.focus();
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "link";
    remove.textContent = "Delete";
    remove.addEventListener("click", async () => {
      if (!(await confirmDialog({ title: "Delete this message?", message: "It will disappear for everyone.", confirmLabel: "Delete", danger: true }))) return;
      remove.disabled = true;
      try {
        await deleteMessage(db, groupId, message.id);
      } catch (error) {
        remove.disabled = false;
        showStatus(`Couldn't delete that message. ${error instanceof Error ? error.message : ""}`, true);
      }
    });
    actions.append(edit, remove);
    return actions;
  }

  /** The text box that replaces a message while it's being edited. */
  function renderEditor(message: ChatMessage, state: { id: string; draft: string }): HTMLElement {
    const form = document.createElement("form");
    form.className = "chat-editor";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "chat-edit-input";
    input.maxLength = MAX_MESSAGE_LENGTH;
    input.value = state.draft;
    input.setAttribute("aria-label", "Edit message");
    input.addEventListener("input", () => (state.draft = input.value));
    const cancel = () => {
      editing = null;
      renderMessages();
    };
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") cancel();
    });
    const save = document.createElement("button");
    save.type = "submit";
    save.className = "secondary small";
    save.textContent = "Save";
    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "link";
    cancelButton.textContent = "Cancel";
    cancelButton.addEventListener("click", cancel);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const validated = validateMessage(input.value);
      if ("error" in validated) {
        showStatus(validated.error, true);
        return;
      }
      if (validated.text === message.text) {
        cancel();
        return;
      }
      save.disabled = true;
      try {
        await editMessage(db, groupId, message.id, validated.text);
        showStatus("");
        cancel();
      } catch (error) {
        save.disabled = false;
        showStatus(`Couldn't save your edit. ${error instanceof Error ? error.message : ""}`, true);
      }
    });
    const buttons = document.createElement("div");
    buttons.className = "row";
    buttons.append(save, cancelButton);
    form.append(input, buttons);
    return form;
  }

  function stop(): void {
    stopWatching?.();
    stopWatching = undefined;
    messages = [];
    loaded = false;
    editing = null;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser) return;
    const validated = validateMessage(input.value);
    if ("error" in validated) {
      showStatus(validated.error, true);
      return;
    }
    sendButton.disabled = true;
    try {
      await sendMessage(db, groupId, currentUser, validated.text);
      input.value = "";
      showStatus("");
      list.scrollTop = list.scrollHeight;
    } catch (error) {
      showStatus(`Couldn't send your message. ${error instanceof Error ? error.message : ""}`, true);
    } finally {
      sendButton.disabled = false;
      input.focus();
    }
  });

  return {
    element,
    update(user, isMember, people, avatarFor) {
      currentUser = user;
      peopleById = new Map(people.map((person) => [person.id, person]));
      makeAvatar = avatarFor;
      form.hidden = !isMember;
      if (!isMember) {
        stop();
        list.replaceChildren();
        showStatus("Add your calendar to join the group chat.");
        return;
      }
      if (!stopWatching) {
        showStatus("Loading messages…");
        stopWatching = watchMessages(
          db,
          groupId,
          (updated) => {
            messages = updated;
            loaded = true;
            showStatus("");
            renderMessages();
          },
          (error) => showStatus(`Couldn't load the chat. ${error.message}`, true),
        );
      }
      if (loaded) renderMessages();
    },
  };
}
