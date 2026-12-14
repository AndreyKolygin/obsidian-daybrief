import type { App, TFile } from "obsidian";

export function wikiQuery(text: string, caret: number) {
  const left = text.slice(0, caret);
  const start = left.lastIndexOf("[[");
  if (start < 0 || left[start - 1] === "\\") return null;
  const fragment = left.slice(start + 2);
  if (/[[\]\n\r|#]/.test(fragment)) return null;
  const tail = text.slice(caret);
  const closed = tail.match(/^([^[\]\r\n|#]*)([|#][^[\]\r\n]*)?\]\]/);
  const end = caret + (closed?.[0].length ?? (tail.startsWith("]") ? 1 : 0));
  return {
    start,
    end,
    query: fragment.trim().toLowerCase(),
    suffix: closed?.[2] ?? "",
  };
}

function candidates(app: App, q: string) {
  const terms = q.split(/\s+/);
  const found: { file: TFile; rank: number }[] = [];
  for (const file of app.vault.getMarkdownFiles()) {
    const name = file.basename.toLowerCase();
    if (!terms.every((t) => file.path.toLowerCase().includes(t))) continue;
    const rank = !q
      ? 0
      : name === q
        ? 4
        : name.startsWith(q)
          ? 3
          : name.includes(q)
            ? 2
            : 1;
    found.push({ file, rank });
  }
  return found
    .sort((a, b) => b.rank - a.rank || b.file.stat.mtime - a.file.stat.mtime)
    .slice(0, 12)
    .map((x) => x.file);
}

export function wikiPicker(
  app: App,
  form: HTMLElement,
  input: HTMLTextAreaElement,
  source: () => string,
  sync: () => void,
) {
  const menu = form.createDiv({
    cls: "db-suggest",
    attr: { role: "listbox", "aria-label": "Obsidian notes" },
  });
  menu.id = "db-notes-" + crypto.randomUUID();
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", menu.id);
  let files: TFile[] = [],
    index = 0;
  function close() {
    files = [];
    menu.hidden = true;
    menu.empty();
    input.setAttribute("aria-activedescendant", "");
  }
  function highlight() {
    const items = Array.from(menu.children);
    items.forEach((el, i) =>
      el.setAttribute("aria-selected", String(i === index)),
    );
    input.setAttribute("aria-activedescendant", menu.id + "-" + index);
    const active = items[index] as HTMLElement;
    if (active) {
      if (active.offsetTop < menu.scrollTop) menu.scrollTop = active.offsetTop;
      else if (
        active.offsetTop + active.offsetHeight >
        menu.scrollTop + menu.clientHeight
      )
        menu.scrollTop =
          active.offsetTop + active.offsetHeight - menu.clientHeight;
    }
  }
  function insert(file: TFile) {
    const range = wikiQuery(input.value, input.selectionStart);
    if (!range) return close();
    const path = app.metadataCache.fileToLinktext(file, source(), true);
    input.setRangeText(
      "[[" + path + range.suffix + "]]",
      range.start,
      range.end,
      "end",
    );
    close();
    sync();
    input.focus();
    if (input.dispatchEvent)
      input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function update() {
    close();
    if (
      input.selectionStart !== input.selectionEnd ||
      !input.value.includes("[[")
    )
      return;
    const range = wikiQuery(input.value, input.selectionStart);
    if (!range) return;
    files = candidates(app, range.query);
    index = 0;
    if (!files.length) return;
    menu.hidden = false;
    files.forEach((file, i) => {
      const item = menu.createDiv({
        cls: "db-choice",
        attr: { role: "option", id: menu.id + "-" + i },
      });
      item.createSpan({ text: file.basename });
      item.createEl("small", { text: file.parent?.path || "/" });
      item.onmousedown = (e) => e.preventDefault();
      item.onclick = () => insert(file);
    });
    menu.scrollTop = 0;
    highlight();
  }
  close();
  input.oninput = () => {
    sync();
    update();
  };
  input.onblur = close;
  input.onclick = update;
  input.onkeyup = (e) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) update();
  };
  return (e: KeyboardEvent) => {
    if (
      !files.length ||
      e.isComposing ||
      e.shiftKey ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey
    )
      return false;
    if (!["Escape", "Enter", "Tab", "ArrowUp", "ArrowDown"].includes(e.key))
      return false;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") close();
    else if (e.key === "Enter" || e.key === "Tab") insert(files[index]);
    else {
      index =
        (index + (e.key === "ArrowDown" ? 1 : -1) + files.length) %
        files.length;
      highlight();
    }
    return true;
  };
}
