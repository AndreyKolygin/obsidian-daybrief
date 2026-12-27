import { App, Notice } from "obsidian";
import type { Preferences } from "./settings";

type Value = {
  text: string;
  kind?: number;
  project?: string;
  work?: boolean;
  entryTime?: string;
  // Text whose leading shortcut or trailing tag must stay literal.
  literal?: string;
};
export type Draft = {
  key: string;
  id: string;
  time: number;
  value: Value;
  source?: number;
};
// Detect changed generated reports without retaining an extra copy of the source.
function fingerprint(text: string) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash;
}
const storage = "daybrief:drafts:v1";
const same = (a: Value, b: Value) =>
  a.text === b.text &&
  a.kind === b.kind &&
  a.project === b.project &&
  a.work === b.work &&
  a.entryTime === b.entryTime;
type Editor = {
  id: string;
  update: () => void;
  apply: (r: Draft, activate: boolean) => void;
  discard: () => void;
  flush: () => boolean;
  change: () => void;
  reset: () => void;
  saved: () => void;
  close: () => void;
  clear: () => void;
};
export class Drafts {
  private editors = new Map<HTMLTextAreaElement, Editor>();
  constructor(
    private app: App,
    private settings: () => Preferences,
    private countChanged: (count: number) => void,
  ) {}
  private read() {
    const raw: unknown = this.app.loadLocalStorage(storage);
    if (raw == null) return [];
    if (!Array.isArray(raw)) throw Error("Invalid local drafts");
    return raw as Draft[];
  }
  private write(rows: Draft[]) {
    this.app.saveLocalStorage(storage, rows.length ? rows : null);
    this.countChanged(rows.length);
  }
  list() {
    this.prune();
    return this.read().sort((a, b) => b.time - a.time);
  }
  private owner(id: string) {
    return Array.from(this.editors.entries()).find(([, e]) => e.id === id);
  }
  private check(r: Draft) {
    const owner = this.owner(r.id);
    if (owner && !owner[1].flush()) throw Error("Save the open changes first.");
    const rows = this.read();
    const row = rows.find((item) => item.id === r.id);
    if (!row || row.time !== r.time || !same(row.value, r.value))
      throw Error("This draft has changed. Reopen Drafts to refresh the list.");
    return { owner, rows, row };
  }
  edit(r: Draft, text: string) {
    const { owner, rows, row } = this.check(r);
    row.value = { ...row.value, text };
    row.time = Date.now();
    this.write(rows);
    owner?.[1].apply(row, false);
  }
  delete(r: Draft) {
    const { owner, rows } = this.check(r);
    this.write(rows.filter((item) => item.id !== r.id));
    owner?.[1].discard();
  }
  activate(r: Draft) {
    const { owner } = this.check(r);
    owner?.[1].apply(r, true);
    return owner?.[0];
  }
  prune() {
    const days = Number(this.settings().draftDays);
    if (!days) return;
    try {
      const rows = this.read();
      const keep = rows.filter(
        (r) => r.time >= Date.now() - days * 86400000 || this.claimed(r.id),
      );
      if (keep.length !== rows.length) this.write(keep);
    } catch {
      new Notice("DayBrief could not read local drafts.");
    }
  }
  private claimed(id: string) {
    return Array.from(this.editors.values()).some((editor) => editor.id === id);
  }
  clear() {
    this.write([]);
    for (const editor of this.editors.values()) editor.clear();
  }
  preferencesChanged() {
    for (const editor of this.editors.values()) editor.update();
  }
  flushAll() {
    for (const editor of this.editors.values()) editor.flush();
  }
  close(input?: HTMLTextAreaElement) {
    if (!input) return;
    this.editors.get(input)?.close();
    this.editors.delete(input);
  }
  stop() {
    for (const input of this.editors.keys()) this.close(input);
  }
  get(input?: HTMLTextAreaElement) {
    return input ? this.editors.get(input) : undefined;
  }
  bind(
    input: HTMLTextAreaElement,
    host: HTMLElement,
    scope: string[],
    get: () => Value,
    put: (v: Value) => void,
    offer = false,
    seed = false,
    selected?: Draft,
  ) {
    const key = selected?.key ?? JSON.stringify(scope);
    const bar = host.createDiv({ cls: "db-drafts" });
    const status = bar.createSpan();
    const action = (label: string, fn: () => void) => {
      const b = bar.createEl("button", {
        text: label,
        attr: { type: "button" },
      });
      b.onclick = fn;
      return b;
    };
    let base = get();
    if (seed) base = { ...base, text: "" };
    const source = scope[1] === "report" ? fingerprint(base.text) : undefined;
    let last = base;
    let timer: number | undefined;
    let closed = false;
    let pending: Draft | undefined;
    let stored = false;
    let forgotten: Value | undefined;
    const cancel = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    };
    function display(text: string, restore = false) {
      status.setText(text);
      bar.setAttribute("data-empty", String(!text));
      restoreButton.hidden = !restore;
      discard.hidden = !text;
    }
    const failed = () => {
      display("Draft not saved");
      discard.hidden = true;
      return false;
    };
    const remove = (id: string) => {
      try {
        const all = this.read();
        const rest = all.filter((r) => r.id !== id);
        if (rest.length !== all.length) this.write(rest);
        return true;
      } catch {
        new Notice("Could not delete the local draft.");
        return false;
      }
    };
    const forget = () => {
      cancel();
      if (stored && !remove(editor.id)) return false;
      stored = false;
      pending = undefined;
      forgotten = undefined;
      last = base;
      display("");
      return true;
    };
    const restore = () => {
      if (!pending) return;
      last = pending.value;
      pending = undefined;
      put(last);
      display("Draft restored");
    };
    const restoreButton = action("Restore", restore);
    const discard = action("Discard", () => {
      const offerOnly = !!pending;
      if (forget() && !offerOnly) put(base);
    });
    const flush = () => {
      cancel();
      if (closed) return true;
      const value = get();
      if (forgotten && same(value, forgotten)) return same(value, base);
      if (same(value, last)) {
        if (status.textContent === "Saving…")
          display(stored ? "Draft saved" : "");
        return true;
      }
      if (!this.settings().autoSaveDrafts) return false;
      if (pending) {
        // Leave an unaccepted recovery copy intact when starting another edit.
        pending = undefined;
        stored = false;
        editor.id = crypto.randomUUID();
      }
      if (same(value, base)) return forget();
      try {
        const rows = this.read().filter((r) => r.id !== editor.id);
        rows.push({ key, id: editor.id, time: Date.now(), value, source });
        this.write(rows);
        stored = true;
        last = value;
        display("Draft saved");
        return true;
      } catch {
        return failed();
      }
    };
    const change = () => {
      if (closed || !this.settings().autoSaveDrafts) return;
      forgotten = undefined;
      cancel();
      if (pending && !same(get(), last)) {
        editor.id = crypto.randomUUID();
        stored = false;
        pending = undefined;
      }
      display("Saving…");
      timer = window.setTimeout(flush, 500);
    };
    const editor: Editor = {
      id: crypto.randomUUID(),
      apply: (r, activate) => {
        cancel();
        if (pending && !activate) {
          pending = r;
          return;
        }
        pending = r;
        restore();
        if (!activate) display("Draft saved");
      },
      discard: () => {
        const offerOnly = !!pending;
        stored = false;
        forget();
        if (!offerOnly) put(base);
      },
      flush,
      change,
      update: () => {
        bar.hidden = !this.settings().autoSaveDrafts;
        if (!bar.hidden) flush();
      },
      reset: () => {
        if (forget()) put(base);
      },
      saved: () => {
        base = get();
        forget();
      },
      clear: () => {
        stored = false;
        forget();
        forgotten = get();
      },
      close: () => {
        if (!flush() && this.settings().autoSaveDrafts && !forgotten)
          new Notice("DayBrief could not save this draft on the device.");
        closed = true;
        cancel();
      },
    };
    this.editors.set(input, editor);
    bar.hidden = !this.settings().autoSaveDrafts;
    display("");
    input.addEventListener("input", change);
    input.addEventListener("blur", flush);
    if (selected) {
      editor.id = selected.id;
      stored = true;
      pending = selected;
      restore();
    } else if (!bar.hidden) {
      this.prune();
      try {
        pending = this.read()
          .filter((r) => r.key === key && !this.claimed(r.id))
          .sort((a, b) => b.time - a.time)[0];
        if (pending && !seed) {
          editor.id = pending.id;
          stored = true;
          if (source !== pending.source)
            display("Report changed · draft available", true);
          else if (offer || !this.settings().restoreDrafts)
            display("Draft available", true);
          else restore();
        } else if (seed) {
          pending = undefined;
          change();
        }
      } catch {
        failed();
      }
    }
    return editor;
  }
}
