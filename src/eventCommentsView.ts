// The comments section under an event card: read, post, edit and delete your own, and react to anyone's.
// It is built once per event and kept, so what's being typed survives the event list redrawing.

import { messageTimeLabel } from "./chat";
import { confirmDialog } from "./dialog";
import { allEmojiGroups } from "./emojiList";
import { MAX_COMMENT_LENGTH, QUICK_REACTIONS, summarizeReactions, validateComment, type EventComment } from "./eventComments";
import { createMoreMenu } from "./moreMenu";

/** Where one event's comments are read from and saved to. */
export interface CommentStore {
  watch(onChange: (comments: EventComment[]) => void, onError: (error: Error) => void): () => void;
  add(text: string): Promise<void>;
  edit(commentId: string, text: string): Promise<void>;
  remove(commentId: string): Promise<void>;
  react(commentId: string, emoji: string, isOn: boolean): Promise<void>;
}

export interface CommentsSection {
  element: HTMLElement;
  /** Stops listening for changes, when the event goes away. */
  stop(): void;
}

const errorDetail = (error: unknown): string => (error instanceof Error ? error.message : "");

function makeButton(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

export function createCommentsSection(store: CommentStore, viewerUid: () => string): CommentsSection {
  const element = document.createElement("div");
  element.className = "comments";
  element.innerHTML = `
    <button type="button" class="link comments-toggle" aria-expanded="false">💬 Comments</button>
    <div class="comments-body" hidden>
      <ul class="comment-list" aria-live="polite"></ul>
      <form class="row comment-form">
        <input type="text" class="comment-input" maxlength="${MAX_COMMENT_LENGTH}" placeholder="Suggest a change or say something" aria-label="Comment" autocomplete="off" />
        <button type="submit" class="small">Post</button>
      </form>
    </div>
    <p class="status comments-status" role="status"></p>
  `;
  const toggle = element.querySelector<HTMLButtonElement>(".comments-toggle")!;
  const body = element.querySelector<HTMLDivElement>(".comments-body")!;
  const list = element.querySelector<HTMLUListElement>(".comment-list")!;
  const form = element.querySelector<HTMLFormElement>(".comment-form")!;
  const input = element.querySelector<HTMLInputElement>(".comment-input")!;
  const postButton = form.querySelector("button")!;
  const status = element.querySelector<HTMLParagraphElement>(".comments-status")!;

  let comments: EventComment[] = [];
  let loaded = false;
  // What's being edited and which comment's emoji picker is open, so redrawing doesn't lose them.
  let editing: { id: string; draft: string } | null = null;
  let picker: { id: string; showAll: boolean } | null = null;

  function showStatus(message: string, isError = false): void {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  function react(commentId: string, emoji: string, isOn: boolean): void {
    showStatus("");
    store.react(commentId, emoji, isOn).catch((error) => showStatus(`Couldn't save your reaction. ${errorDetail(error)}`, true));
  }

  function renderPicker(comment: EventComment, showAll: boolean): HTMLElement {
    const mine = comment.reactions[viewerUid()] ?? [];
    const choose = (emoji: string) => {
      picker = null;
      render();
      react(comment.id, emoji, !mine.includes(emoji));
    };
    const emojiButton = (emoji: string) => {
      const button = makeButton(emoji, "emoji-choice", () => choose(emoji));
      button.setAttribute("aria-pressed", String(mine.includes(emoji)));
      return button;
    };
    const panel = document.createElement("div");
    panel.className = "reaction-picker";
    const quick = document.createElement("div");
    quick.className = "reaction-quick";
    quick.append(...QUICK_REACTIONS.map(emojiButton));
    const more = makeButton(showAll ? "Fewer" : "All emoji", "link reaction-more", () => {
      picker = { id: comment.id, showAll: !showAll };
      render();
    });
    const row = document.createElement("div");
    row.className = "reaction-picker-row";
    row.append(quick, more);
    panel.append(row);
    if (showAll) {
      const menu = document.createElement("div");
      menu.className = "emoji-menu";
      for (const group of allEmojiGroups()) {
        const heading = document.createElement("p");
        heading.className = "emoji-menu-heading";
        heading.textContent = group.name;
        const grid = document.createElement("div");
        grid.className = "emoji-menu-grid";
        grid.append(...group.emojis.map(emojiButton));
        menu.append(heading, grid);
      }
      panel.append(menu);
    }
    return panel;
  }

  function renderReactions(comment: EventComment): HTMLElement {
    const bar = document.createElement("div");
    bar.className = "reaction-bar";
    for (const { emoji, count, mine } of summarizeReactions(comment.reactions, viewerUid())) {
      const chip = makeButton(`${emoji} ${count}`, "reaction-chip", () => react(comment.id, emoji, !mine));
      chip.setAttribute("aria-pressed", String(mine));
      chip.setAttribute("aria-label", `${emoji} ${count}. ${mine ? "Take yours back" : "Add yours"}`);
      bar.append(chip);
    }
    const isOpen = picker?.id === comment.id;
    const add = makeButton("😊 +", "reaction-add", () => {
      picker = isOpen ? null : { id: comment.id, showAll: false };
      render();
    });
    add.setAttribute("aria-label", "Add a reaction");
    add.setAttribute("aria-expanded", String(isOpen));
    bar.append(add);
    return bar;
  }

  function renderEditor(comment: EventComment, state: { id: string; draft: string }): HTMLElement {
    const editor = document.createElement("form");
    editor.className = "comment-editor";
    const field = document.createElement("input");
    field.type = "text";
    field.className = "comment-edit-input";
    field.maxLength = MAX_COMMENT_LENGTH;
    field.value = state.draft;
    field.setAttribute("aria-label", "Edit comment");
    field.addEventListener("input", () => (state.draft = field.value));
    const close = () => {
      editing = null;
      render();
    };
    field.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close();
    });
    const save = document.createElement("button");
    save.type = "submit";
    save.className = "secondary small";
    save.textContent = "Save";
    editor.addEventListener("submit", async (event) => {
      event.preventDefault();
      const validated = validateComment(field.value);
      if ("error" in validated) {
        showStatus(validated.error, true);
        return;
      }
      save.disabled = true;
      try {
        if (validated.text !== comment.text) await store.edit(comment.id, validated.text);
        showStatus("");
        close();
      } catch (error) {
        save.disabled = false;
        showStatus(`Couldn't save your edit. ${errorDetail(error)}`, true);
      }
    });
    editor.append(field, save, makeButton("Cancel", "link", close));
    return editor;
  }

  function renderOwnActions(comment: EventComment): HTMLElement {
    const edit = makeButton("Edit", "link", () => {
      editing = { id: comment.id, draft: comment.text };
      render();
      list.querySelector<HTMLInputElement>(".comment-edit-input")?.focus();
    });
    const remove = makeButton("Delete", "link", async () => {
      if (!(await confirmDialog({ title: "Delete this comment?", message: "It will disappear for everyone.", confirmLabel: "Delete", danger: true }))) return;
      try {
        await store.remove(comment.id);
        showStatus("");
      } catch (error) {
        showStatus(`Couldn't delete that comment. ${errorDetail(error)}`, true);
      }
    });
    return createMoreMenu({ label: "⋯", name: "Comment options", className: "comment-options", items: [edit, remove] });
  }

  function renderComment(comment: EventComment): HTMLElement {
    const item = document.createElement("li");
    item.className = "comment";
    const header = document.createElement("div");
    header.className = "comment-meta";
    const name = document.createElement("strong");
    name.textContent = comment.name;
    const time = document.createElement("time");
    time.textContent = messageTimeLabel(comment.createdAt, new Date());
    header.append(name, time);
    if (comment.edited) {
      const edited = document.createElement("span");
      edited.textContent = "edited";
      header.append(edited);
    }
    item.append(header);
    const isMine = comment.uid === viewerUid();
    if (isMine && editing?.id === comment.id) {
      item.append(renderEditor(comment, editing));
    } else {
      const text = document.createElement("p");
      text.className = "comment-text";
      text.textContent = comment.text;
      item.append(text);
      if (isMine) header.append(renderOwnActions(comment));
    }
    item.append(renderReactions(comment));
    if (picker?.id === comment.id) item.append(renderPicker(comment, picker.showAll));
    return item;
  }

  function render(): void {
    toggle.textContent = loaded ? `💬 Comments (${comments.length})` : "💬 Comments";
    if (!loaded) return;
    const wasEditing = document.activeElement?.classList.contains("comment-edit-input") === true && list.contains(document.activeElement);
    const menuScroll = list.querySelector(".emoji-menu")?.scrollTop ?? 0;
    list.replaceChildren(...comments.map(renderComment));
    if (comments.length === 0) {
      const empty = document.createElement("li");
      empty.className = "comment-empty";
      empty.textContent = "No comments yet. Suggest a change or say something.";
      list.append(empty);
    }
    if (wasEditing) list.querySelector<HTMLInputElement>(".comment-edit-input")?.focus();
    const menu = list.querySelector(".emoji-menu");
    if (menu) menu.scrollTop = menuScroll;
  }

  toggle.addEventListener("click", () => {
    body.hidden = !body.hidden;
    toggle.setAttribute("aria-expanded", String(!body.hidden));
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const validated = validateComment(input.value);
    if ("error" in validated) {
      showStatus(validated.error, true);
      return;
    }
    postButton.disabled = true;
    try {
      await store.add(validated.text);
      input.value = "";
      showStatus("");
    } catch (error) {
      showStatus(`Couldn't post your comment. ${errorDetail(error)}`, true);
    } finally {
      postButton.disabled = false;
    }
  });

  const stop = store.watch(
    (updated) => {
      comments = updated;
      loaded = true;
      showStatus("");
      render();
    },
    (error) => showStatus(`Couldn't load the comments. ${error.message}`, true),
  );

  return { element, stop };
}
