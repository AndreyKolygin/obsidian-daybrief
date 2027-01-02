import { Drafts, Draft } from "./drafts";
import { attachEditor, renderMarkdown, TaskControls } from "./markdown";
import { wikiPicker } from "./wiki";
import { ProjectSuggest } from "./project";
import { planChange, commitChange, folderName, Mode, Plan } from "./migration";
import {
  defaults,
  entryKeys,
  PreferencesTab,
  Place,
  nextDay,
  include,
  loadPreferences,
  weekdays,
  weekOrder,
} from "./settings";
import {
  App,
  ItemView,
  Menu,
  Modal,
  Notice,
  Platform,
  Plugin,
  TFile,
  WorkspaceLeaf,
  setIcon,
} from "obsidian";
import {
  Picked,
  projectScope,
  scopeProjects,
  Row,
  types,
  linkParts,
  openTask,
  iso,
  clock,
  entryTime,
  visibleTime,
  journalOrder,
  dayBlocks,
  moveChains,
  moveDays,
  linkLabel,
  wikiLabel,
  noTime,
  date,
  plus,
  monday,
  period,
  storageRoot,
  pathFor,
  parseInput,
  inputPrefix,
  closed,
  isClosed,
  isJournal,
  remove,
  read,
  append,
  replace,
  latest,
  moveEntry,
  transfer,
  report,
} from "./core";

const VIEW = "daybrief-journal";
const pageSize = 100;
const carriedLimit = 5;
const daily = /(?:^|\/)(\d{4})\/(\d{2})\/(\d{4}-\d{2}-\d{2})\.md$/;
const entryTips =
  "+ plan   ·   > in progress   ·   ! blocker   ·   @ meeting   ·   ? note   ·   #project   ·   [[ link   ·   ";
const pretty = (s: string) =>
  date(s).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const shortDay = (s: string, near: string) =>
  date(s).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(s.slice(0, 4) !== near.slice(0, 4) && { year: "numeric" }),
  });
const fail = (e: unknown) => {
  console.error("DayBrief", e);
  new Notice(
    "DayBrief · " + (e instanceof Error ? e.message : String(e)),
    7000,
  );
};
type Box = HTMLElement;
function row(el: Box, cls = "") {
  return el.createDiv({ cls: "wl-row " + cls });
}
function button(
  el: Box,
  title: string,
  action: () => unknown,
  cls = "",
  icon = "",
) {
  const b = el.createEl("button", {
    cls,
    attr: { type: "button", "aria-label": title, title },
  });
  if (icon) setIcon(b, icon);
  else b.textContent = title;
  b.onclick = async () => {
    if (b.disabled) return;
    b.disabled = true;
    try {
      await action();
    } catch (e) {
      fail(e);
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
// The app's own menu instead of a native one, so titles can carry a color.
function showMenu(b: HTMLElement, build: (menu: Menu) => void) {
  const menu = new Menu().setUseNativeMenu(false);
  build(menu);
  b.setAttribute("aria-expanded", "true");
  menu.onHide(() => b.setAttribute("aria-expanded", "false"));
  const at = b.getBoundingClientRect();
  menu.showAtPosition({ x: at.left, y: at.bottom + 4 }, b.ownerDocument);
}
function shortcuts(host: Box, controls: Box, cls: string, hintText: string) {
  const hint = host.createDiv({ cls: "wl-hint", text: entryTips + hintText });
  hint.id = "db-tips-" + crypto.randomUUID();
  hint.hidden = true;
  const toggle = button(
    controls,
    "Shortcuts",
    () => {
      hint.hidden = !hint.hidden;
      toggle.setAttribute("aria-expanded", String(!hint.hidden));
    },
    cls,
    "circle-help",
  );
  toggle.setAttribute("aria-controls", hint.id);
  toggle.setAttribute("aria-expanded", "false");
}

function select(
  el: Box,
  items: string[],
  index: number,
  label: string,
  fn?: (i: number) => unknown,
) {
  const s = el.createEl("select", { attr: { "aria-label": label } });
  items.forEach((t) => s.createEl("option", { text: t }));
  s.selectedIndex = index;
  s.onchange = async () => {
    try {
      await fn?.(s.selectedIndex);
    } catch (e) {
      s.selectedIndex = index;
      fail(e);
    }
  };
  return s;
}
function multiFilter<T>(
  app: App,
  host: Box,
  title: string,
  selected: Picked<T>,
  options: () => T[],
  label: (value: T) => string,
  refresh: () => void,
  ready: () => boolean = () => true,
) {
  const all = "All " + title.toLowerCase();
  const trigger = button(
    host,
    title,
    () => {
      if (!ready()) return;
      const m = modal(app, title, "db-filter-modal");
      const option = (
        host: Box,
        name: string,
        checked: boolean,
        apply: (on: boolean) => void,
      ) => {
        const line = host.createEl("label");
        const check = line.createEl("input", {
          type: "checkbox",
          attr: { "aria-label": name },
        });
        line.createSpan({ text: name });
        check.checked = checked;
        check.onchange = () => {
          apply(check.checked);
          refresh();
        };
        return check;
      };
      // "Not" stays above the scrolling list and applies to every value in it.
      const not = option(
        m.contentEl.createDiv({ cls: "db-filter-options db-filter-not" }),
        "Not",
        selected.not,
        (on) => (selected.not = on),
      );
      const list = m.contentEl.createDiv({ cls: "db-filter-options" });
      const checks = options().map((value) =>
        option(list, label(value), selected.has(value), (on) => {
          if (on) selected.add(value);
          else selected.delete(value);
        }),
      );
      if (!checks.length) list.createDiv({ text: "No projects yet" });
      const actions = row(m.contentEl);
      button(actions, all, () => {
        selected.reset();
        for (const check of [not, ...checks]) check.checked = false;
        refresh();
      });
      button(actions, "Done", () => m.close(), "wl-push mod-cta");
      m.open();
    },
    "db-multi-filter",
  );
  trigger.setAttribute("aria-haspopup", "dialog");
  return () => {
    const names = [...selected].map(label);
    const not = selected.not && names.length ? "Not " : "";
    const summary =
      names.length > 1
        ? not
          ? not + names.length + " " + title.toLowerCase()
          : title + " · " + names.length
        : not + (names[0] ?? all);
    trigger.setText(summary);
    trigger.setAttribute("title", not + (names.join(", ") || all));
    trigger.setAttribute("aria-label", title + ", " + summary);
    trigger.setAttribute("data-active", String(selected.size > 0));
  };
}
function field(el: Box, label: string, value = "", type = "text") {
  const input = el.createEl("input", {
    type,
    placeholder: label,
    attr: { "aria-label": label },
  });
  input.value = value;
  return input;
}
// Browsers report a change after every typed digit. Wait for Enter or for
// the field to lose focus, but accept a date from the picker at once.
function onDate(input: HTMLInputElement, commit: () => void) {
  let typing = false;
  const apply = () => {
    typing = false;
    commit();
  };
  input.addEventListener("pointerdown", () => (typing = false));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && typing) {
      e.preventDefault();
      apply();
    } else if (/^(?:\d|Backspace|Delete|ArrowUp|ArrowDown)$/.test(e.key))
      typing = true;
  });
  input.addEventListener("change", () => {
    if (!typing) apply();
  });
  // Let a click on another control finish before the view is redrawn.
  input.addEventListener("blur", () => {
    if (typing)
      window.setTimeout(() => {
        if (typing && input.isConnected) apply();
      }, 200);
  });
}
function projects(rows: Row[]) {
  return [...new Set(rows.map((x) => x.p).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "en"),
  );
}
function linkChip(a: HTMLElement, icon: string, text?: string) {
  if (text) a.textContent = text;
  a.addClass("db-link");
  setIcon(a.createSpan({ cls: "db-link-icon", prepend: true }), icon);
}
function renderedChips(box: HTMLElement) {
  for (const a of box.querySelectorAll<HTMLAnchorElement>("a")) {
    const text = a.textContent ?? "";
    const target = a.getAttribute("data-href");
    if (target && a.classList.contains("internal-link")) {
      const label = wikiLabel(text, target);
      a.title = target;
      linkChip(a, "file", label === text ? undefined : label);
    } else if (/^https?:/i.test(a.href)) {
      const { text: label, icon } = linkLabel(a.href);
      a.title = a.href;
      linkChip(a, icon, /^https?:\/\//i.test(text) ? label : undefined);
    }
  }
}
function noteText(
  el: Box,
  text: string,
  plugin: DayBrief,
  source: string,
  tasks?: TaskControls,
) {
  const app = plugin.app;
  const parts = linkParts(text);
  const box = el.createDiv({ cls: "db-note" });
  if (
    plugin.settings.renderMarkdown &&
    /[\n*_`~=#>]|^\s*(?:[-+] |\d+[.)] )/.test(text)
  ) {
    box.setText(text);
    void renderMarkdown(
      app,
      box,
      text,
      source,
      plugin.settings.compactLists,
      tasks,
    ).then(() => renderedChips(box));
    return;
  }
  if (parts.length === 1 && !parts[0].href && !parts[0].wiki) {
    box.setText(text);
    return;
  }
  for (const part of parts) {
    if (part.wiki) {
      const target = part.wiki;
      const link = box.createEl("a", {
        cls: "db-wiki",
        attr: { title: target, href: "#", "data-href": target },
      });
      linkChip(link, "file", wikiLabel(part.text, target));
      link.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        app.workspace.openLinkText(target, source, "tab").catch(fail);
      };
    } else if (part.href) {
      const { text, icon } = linkLabel(part.href);
      const link = box.createEl("a", {
        attr: {
          href: part.href,
          title: part.href,
          target: "_blank",
          rel: "noopener noreferrer",
        },
      });
      linkChip(link, icon, /^https?:\/\//i.test(part.text) ? text : part.text);
    } else box.createSpan({ text: part.text });
  }
}
function modal(app: App, title: string, size = "") {
  const m = new Modal(app);
  m.setTitle(title);
  m.contentEl.addClass("wl");
  m.modalEl.addClass("wl-modal");
  if (size) m.modalEl.addClass(size);
  return m;
}
export default class DayBrief extends Plugin {
  settings = { ...defaults };
  async saveSettings() {
    await this.saveData(this.settings);
  }
  private preferencesTimer?: number;
  applyPreferences(delay = 0) {
    window.clearTimeout(this.preferencesTimer);
    if (delay) {
      this.preferencesTimer = window.setTimeout(
        () => this.applyPreferences(),
        delay,
      );
      return;
    }
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) {
      if (leaf.view instanceof Journal) leaf.view.preferencesChanged();
    }
  }
  rows: Row[] = [];
  finished = new Set<string>();
  private chain: Promise<unknown> = Promise.resolve();
  private timer?: number;
  private live = true;
  drafts!: Drafts;
  openDrafts() {
    this.drafts.flushAll();
    const m = modal(this.app, "Drafts", "db-drafts-modal");
    const list = m.contentEl.createDiv({ cls: "db-draft-list" });
    const draw = () => {
      const rows = this.drafts.list();
      list.empty();
      m.setTitle("Drafts · " + rows.length);
      if (!rows.length)
        list.createDiv({ cls: "wl-muted", text: "No drafts on this device." });
      for (const r of rows) {
        const [root, day, kind, target, place, ...scope] = JSON.parse(
          r.key,
        ) as string[];
        const isReport = day === "report";
        const dateLabel = isReport
          ? kind === target
            ? kind
            : kind + " – " + target
          : day;
        const type = isReport
          ? "Report"
          : kind === "edit"
            ? "Entry edit"
            : "New entry";
        const area = isReport ? place : kind === "new" ? target : "";
        const labels: Record<string, string> = {
          main: "Main tab",
          quick: "Quick entry",
          left: "Left sidebar",
          right: "Right sidebar",
          sidebar: "Sidebar",
          "end-day": "End of day",
        };
        const card = list.createDiv({ cls: "db-draft-card" });
        card.createEl("strong", { text: type + " · " + dateLabel });
        const meta = [
          labels[area],
          isReport ? scope[0] : r.value.project,
          isReport ? "" : r.value.work ? "Work" : "Personal",
          root === storageRoot(this.settings.root) ? "" : root || "/",
        ];
        card.createDiv({
          cls: "wl-muted",
          text: meta.filter(Boolean).join(" · "),
        });
        card.createDiv({
          cls: "db-draft-excerpt",
          text: r.value.text || "Empty text",
        });
        const actions = row(card, "db-draft-buttons");
        actions.createSpan({
          cls: "wl-muted",
          text: new Date(r.time).toLocaleString("en-GB", {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          }),
        });
        button(actions, "Edit", () => {
          const edit = modal(this.app, "Edit draft · " + dateLabel);
          const area = edit.contentEl.createEl("textarea", {
            cls: "wl-draft",
            attr: { "aria-label": "Draft text" },
          });
          area.value = r.value.text;
          const controls = row(edit.contentEl);
          button(
            controls,
            "Save draft",
            () => {
              this.drafts.edit(r, area.value);
              edit.close();
              draw();
            },
            "mod-cta",
          );
          button(controls, "Cancel", () => edit.close());
          edit.open();
          area.focus();
        });
        button(
          actions,
          "Restore",
          async () => {
            const input = this.drafts.activate(r);
            if (input) {
              const leaf = this.app.workspace
                .getLeavesOfType(VIEW)
                .find((l) => l.view instanceof Journal && l.view.owns(input));
              m.close();
              if (leaf) await this.app.workspace.revealLeaf(leaf);
              this.editFields.get(input)?.();
              return;
            }
            const current = root === storageRoot(this.settings.root);
            const original =
              current && kind === "edit" && !isReport
                ? this.rows.find((x) => x.day === day && x.id === target)
                : undefined;
            const open = () => {
              const restored = modal(this.app, type + " · " + dateLabel);
              const field = isReport
                ? this.preview(
                    restored.contentEl,
                    report(this.rows, kind, target, scopeProjects(scope)),
                    kind,
                    target,
                    undefined,
                    [place, ...scope],
                    r,
                  )
                : this.capture(
                    restored.contentEl,
                    day,
                    () => restored.close(),
                    original,
                    "",
                    false,
                    "quick",
                    undefined,
                    r,
                  );
              m.close();
              if (isReport) {
                restored.onClose = () => this.drafts.close(field);
                restored.open();
              } else this.openEntry(restored, field);
            };
            if (!current || (!isReport && kind === "edit" && !original)) {
              const confirm = modal(
                this.app,
                "Restore as a copy?",
                "db-ask-modal",
              );
              confirm.contentEl.createDiv({
                text: "The original folder or entry is unavailable in the current journal. Open a copy here? Nothing is written to the journal until you save.",
              });
              button(
                confirm.contentEl,
                "Open copy",
                () => {
                  confirm.close();
                  open();
                },
                "mod-cta",
              );
              button(confirm.contentEl, "Cancel", () => confirm.close());
              confirm.open();
            } else open();
          },
          "mod-cta",
        );
        button(actions, "Delete", () => {
          const confirm = modal(this.app, "Delete draft?", "db-ask-modal");
          confirm.contentEl.createDiv({
            text: "Discard this draft and its open edits? Saved entries and reports will stay unchanged.",
          });
          confirm.contentEl.createDiv({
            cls: "db-draft-excerpt",
            text: r.value.text,
          });
          const bar = row(confirm.contentEl);
          button(
            bar,
            "Delete draft",
            () => {
              this.drafts.delete(r);
              confirm.close();
              draw();
            },
            "mod-warning",
          );
          button(bar, "Cancel", () => confirm.close());
          confirm.open();
        });
      }
    };
    draw();
    m.open();
  }

  clearDrafts() {
    const m = modal(this.app, "Clear all local drafts?", "db-ask-modal");
    m.contentEl.createDiv({
      text: "This deletes saved drafts for this vault on this device. Open editors keep their current text.",
    });
    button(
      m.contentEl,
      "Clear all drafts",
      () => {
        this.drafts.clear();
        m.close();
        new Notice("Local drafts cleared");
      },
      "mod-warning",
    );
    button(m.contentEl, "Cancel", () => m.close());
    m.open();
  }
  chooseSkipDays(updated: () => void) {
    const m = modal(this.app, "Days to skip");
    m.modalEl.addClass("db-days-modal");
    const el = m.contentEl;
    el.createDiv({
      cls: "wl-muted",
      text: "Select days to skip when suggesting a transfer date. You can always choose a date manually.",
    });
    const selected = new Set(this.settings.skipDays);
    const days = el.createDiv({
      cls: "db-days",
      attr: { role: "group", "aria-label": "Days to skip" },
    });
    const controls = weekOrder.map((day) => {
      const b = days.createEl("button", {
        text: weekdays[day],
        attr: { type: "button" },
      });
      b.onclick = () => {
        if (selected.has(day)) selected.delete(day);
        else selected.add(day);
        paint();
      };
      return b;
    });
    const presets = row(el, "db-presets");
    button(presets, "Sat + Sun", () => {
      selected.clear();
      selected.add(6);
      selected.add(0);
      paint();
    });
    button(presets, "None", () => {
      selected.clear();
      paint();
    });
    const hint = el.createDiv({
      cls: "wl-muted",
      attr: { "aria-live": "polite" },
    });
    const actions = row(el);
    button(actions, "Cancel", () => m.close(), "wl-push");
    const save = button(
      actions,
      "Save",
      async () => {
        const skipDays = weekOrder.filter((day) => selected.has(day));
        if (skipDays.length === 7) return;
        await this.saveData({ ...this.settings, skipDays });
        this.settings.skipDays = skipDays;
        for (const { view } of this.app.workspace.getLeavesOfType(VIEW)) {
          if (view instanceof Journal) view.updateCalendar();
        }
        m.close();
        updated();
      },
      "mod-cta",
    );
    function paint() {
      controls.forEach((b, i) =>
        b.setAttribute("aria-pressed", String(selected.has(weekOrder[i]))),
      );
      save.disabled = selected.size === 7;
      const available = weekOrder.filter((day) => !selected.has(day));
      hint.setText(
        save.disabled
          ? "Leave at least one day available."
          : !selected.size
            ? "All days are available."
            : "Available days · " +
              available.map((day) => weekdays[day]).join(", "),
      );
    }
    paint();
    m.open();
  }
  private async storedSettings() {
    const data = (await this.loadData()) as Parameters<
      typeof loadPreferences
    >[0];
    if (!data) return null;
    const settings = loadPreferences(data);
    settings.root ??= defaults.root;
    return settings;
  }
  // Another device or program has changed data.json.
  async onExternalSettingsChange() {
    try {
      await this.refresh(async () => {
        const settings = await this.storedSettings();
        if (!settings) return;
        storageRoot(settings.root);
        this.drafts.flushAll();
        // Open editors hold a reference to this object.
        Object.assign(this.settings, settings);
      });
      this.drafts.preferencesChanged();
      this.drafts.prune();
      this.applyPreferences();
    } catch (e) {
      fail(e);
    }
  }
  async onload() {
    this.live = true;
    this.settings = (await this.storedSettings()) ?? { ...defaults };
    this.drafts = new Drafts(
      this.app,
      () => this.settings,
      (count) => {
        for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) {
          if (leaf.view instanceof Journal) leaf.view.updateDraftCount(count);
        }
      },
    );
    this.drafts.prune();
    this.registerDomEvent(window, "pagehide", () => this.drafts.flushAll());
    this.registerDomEvent(window, "blur", () => this.drafts.flushAll());
    const doc = activeDocument;
    this.registerDomEvent(doc, "visibilitychange", () => {
      if (doc.hidden) this.drafts.flushAll();
    });
    this.addSettingTab(new PreferencesTab(this.app, this));
    this.registerView(VIEW, (l) => new Journal(l, this));
    this.addRibbonIcon("notebook-pen", "DayBrief", () =>
      this.show().catch(fail),
    );
    this.addCommand({
      id: "change-root",
      name: "Change root folder",
      callback: () => this.chooseRoot(),
    });
    this.addCommand({
      id: "open",
      name: "Open journal",
      callback: () => this.show().catch(fail),
    });
    for (const [place, name] of [
      ["left", "Open in left sidebar"],
      ["right", "Open in right sidebar"],
      ["tab", "Open in main tab"],
    ] as const) {
      this.addCommand({
        id: "open-" + place,
        name,
        callback: () => this.show(false, place).catch(fail),
      });
    }
    this.addCommand({
      id: "quick",
      name: "Quick entry",
      callback: () => this.quick(),
    });
    this.addCommand({
      id: "finish",
      name: "End workday",
      callback: () => this.finish(iso()).catch(fail),
    });
    this.addCommand({
      id: "report",
      name: "Prepare report",
      callback: () => this.show(true).catch(fail),
    });
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor) => {
        const text = editor.getSelection();
        if (text)
          menu.addItem((i) =>
            i
              .setTitle("Add to DayBrief")
              .setIcon("notebook-pen")
              .onClick(() => this.quick(text)),
          );
      }),
    );
    const vault = this.app.vault;
    const changed = (f: { path: string }, old = "") => {
      if (!this.isJournalPath(f.path) && !this.isJournalPath(old)) return;
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => {
        void this.refresh().catch(fail);
      }, 350);
    };
    this.app.workspace.onLayoutReady(() => {
      if (!this.live) return;
      for (const leaf of this.app.workspace.getLeavesOfType(
        "worklog-journal",
      )) {
        leaf.setViewState({ type: VIEW }).catch(fail);
      }
      this.registerEvent(vault.on("modify", (f) => changed(f)));
      this.registerEvent(vault.on("create", (f) => changed(f)));
      this.registerEvent(vault.on("delete", (f) => changed(f)));
      this.registerEvent(vault.on("rename", changed));
      this.refresh().catch(fail);
    });
  }
  onunload() {
    this.drafts.stop();
    this.live = false;
    window.clearTimeout(this.timer);
    window.clearTimeout(this.preferencesTimer);
  }
  private opening = Promise.resolve();
  show(summary = false, place: Place = this.settings.place, day = iso()) {
    const op = this.opening.then(async () => {
      const w = this.app.workspace;
      const root =
        place === "left"
          ? w.leftSplit
          : place === "right"
            ? w.rightSplit
            : w.rootSplit;
      let leaf = w.getLeavesOfType(VIEW).find((l) => l.getRoot() === root);
      if (!leaf) {
        const target =
          place === "left"
            ? w.getLeftLeaf(false)
            : place === "right"
              ? w.getRightLeaf(false)
              : w.getLeaf("tab");
        if (!target) throw Error("Could not open the sidebar.");
        await target.setViewState({ type: VIEW, active: true });
        leaf = target;
      }
      if (place === "left") w.leftSplit.expand();
      if (place === "right") w.rightSplit.expand();
      await w.revealLeaf(leaf);
      if (leaf.view instanceof Journal) {
        leaf.view.navigate(day, summary);
        if (!summary) leaf.view.focusEntry();
      }
    });
    this.opening = op.catch(() => {});
    return op;
  }
  private changing = false;
  async prepareRoot(value: string) {
    this.checkRoot(value);
    return planChange(this.app, this.settings.root, value);
  }
  async useRoot(plan: Plan, mode: Mode) {
    if (this.changing) throw Error("A folder change is already in progress.");
    this.changing = true;
    try {
      await this.refresh(async () => {
        this.checkRoot(plan.to);
        if (folderName(this.settings.root) !== plan.from)
          throw Error("The current folder has changed. Please start again.");
        await commitChange(this.app, plan, mode, async () => {
          const settings = { ...this.settings, root: plan.to };
          await this.saveData(settings);
          this.settings = settings;
        });
      });
      this.applyPreferences();
    } finally {
      this.changing = false;
    }
  }
  chooseRoot(done = () => {}) {
    const m = modal(this.app, "Change root folder"),
      el = m.contentEl;
    const start = () => {
      el.empty();
      el.createDiv({
        text: "Current folder: " + folderName(this.settings.root),
      });
      const input = field(el, "Folder in this vault");
      input.addClass("db-root");
      const list = el.createEl("datalist");
      list.id = "db-" + crypto.randomUUID();
      input.setAttribute("list", list.id);
      const dirs = new Set([
        "DayBrief",
        ...this.app.vault.getAllFolders().map((f) => f.path),
      ]);
      for (const path of dirs) list.createEl("option", { value: path });
      el.createDiv({
        cls: "wl-hint",
        text: "Select a folder or enter a path such as Work/Journal. You can review the files before making changes.",
      });
      const actions = row(el);
      button(actions, "Cancel", () => m.close());
      const proceed = button(
        actions,
        "Next",
        async () => {
          if (!input.value.trim()) throw Error("Enter a folder path.");
          const plan = await this.prepareRoot(input.value);
          el.empty();
          el.createEl("strong", { text: plan.from + " → " + plan.to });
          const details = (title: string, entries: Plan["source"]) => {
            const group = el.createEl("details", { cls: "db-files" });
            group.open = entries.length > 0 && entries.length <= 5;
            const reports = entries.filter((e) => e.report).length;
            group.createEl("summary", {
              text:
                title +
                " · Entries: " +
                entries.reduce((n, e) => n + e.rows, 0) +
                " · Daily files: " +
                (entries.length - reports) +
                " · Reports: " +
                reports,
            });
            for (const e of entries) group.createDiv({ text: e.path });
          };
          details("Current journal", plan.source);
          if (plan.existing.length) details("Selected folder", plan.existing);
          const note = el.createDiv({ cls: "wl-hint" });
          const bar = row(el);
          const apply = async (mode: Mode) => {
            if (this.changing) return;
            const buttons = Array.from(bar.querySelectorAll("button"));
            buttons.forEach((b) => (b.disabled = true));
            note.setText(
              mode === "move" ? "Moving files…" : "Opening journal…",
            );
            try {
              await this.useRoot(plan, mode);
            } catch (e) {
              note.setText(e instanceof Error ? e.message : String(e));
              buttons.forEach((b) => (b.disabled = false));
              throw e;
            }
            m.close();
            done();
            new Notice(
              "DayBrief · " +
                (mode === "move"
                  ? "Files moved: " + plan.source.length + " · "
                  : "") +
                plan.to,
            );
          };
          if (plan.existing.length) {
            note.setText(
              "This folder already contains a journal. Open it without moving files or choose an empty folder.",
            );
            button(bar, "Open journal", () => apply("open"), "mod-cta");
          } else if (plan.conflict) {
            note.setText(
              "Cannot move files because the destination already exists. Check " +
                plan.conflict,
            );
          } else {
            note.setText(
              "Moving the journal includes personal entries and saved reports. Starting a new journal leaves all files in place.",
            );
            if (plan.source.length)
              button(bar, "Move all files", () => apply("move"), "mod-cta");
            button(bar, "Start a new journal", () => apply("new"));
          }
          button(bar, "Back", start);
          button(bar, "Cancel", () => m.close());
        },
        "mod-cta",
      );
      input.onkeydown = (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          proceed.click();
        }
      };
      input.focus();
    };
    m.open();
    start();
  }
  checkRoot(value: string) {
    const parts = storageRoot(value).split("/").filter(Boolean);
    for (let i = 1; i <= parts.length; i++) {
      if (
        this.app.vault.getAbstractFileByPath(
          parts.slice(0, i).join("/"),
        ) instanceof TFile
      )
        throw Error("A file already uses this path. Choose a folder.");
    }
    if (
      this.app.workspace
        .getLeavesOfType(VIEW)
        .some((l) => l.view instanceof Journal && l.view.hasDraft())
    )
      throw Error("Save your journal or report changes first.");
  }
  // Check both locations: deleting a DayBrief file can reveal a legacy one.
  private isJournalPath(path: string) {
    const day = path.match(daily)?.[3];
    if (!day) return false;
    const current = pathFor(day, this.settings.root);
    return (
      path === current ||
      (storageRoot(this.settings.root) === "DayBrief/" &&
        path === current.replace(/^DayBrief\//, "Worklog/"))
    );
  }
  journalPath(day: string) {
    const current = pathFor(day, this.settings.root);
    if (storageRoot(this.settings.root) !== "DayBrief/") return current;
    const legacy = current.replace(/^DayBrief\//, "Worklog/");
    const v = this.app.vault;
    return !v.getAbstractFileByPath(current) &&
      v.getAbstractFileByPath(legacy) instanceof TFile
      ? legacy
      : current;
  }
  private async scan() {
    const vault = this.app.vault,
      rows: Row[] = [],
      done = new Set<string>();
    for (const f of vault.getMarkdownFiles()) {
      const match = f.path.match(daily);
      if (!match || this.journalPath(match[3]) !== f.path) continue;
      const md = await vault.cachedRead(f);
      rows.push(...read(md, match[3]));
      if (isClosed(md)) done.add(match[3]);
    }
    // The vault also reports our own writes. Keep the existing row references
    // and DOM when that notification brings no new journal data.
    if (
      rows.length === this.rows.length &&
      rows.every(
        (r, i) => r.day === this.rows[i].day && r.raw === this.rows[i].raw,
      ) &&
      done.size === this.finished.size &&
      [...done].every((day) => this.finished.has(day))
    )
      return false;
    this.rows = rows;
    this.finished = done;
    return true;
  }
  private enqueue(run: () => Promise<void>) {
    const op = this.chain.then(run);
    this.chain = op.catch(() => {});
    return op;
  }
  refresh(write?: () => Promise<void>) {
    return this.enqueue(async () => {
      if (write) await write();
      let changed: boolean;
      try {
        changed = await this.scan();
      } catch (e) {
        if (!write) throw e;
        // The change is already on disk. Reporting it as failed would invite
        // a second attempt and a duplicate entry.
        fail(e);
        return;
      }
      if (this.live && (changed || write))
        this.app.workspace.getLeavesOfType(VIEW).forEach((l) => {
          if (l.view instanceof Journal) l.view.update();
        });
    });
  }
  saveTask(current: () => Row, offset: number, checked: boolean) {
    return this.enqueue(async () => {
      const old = current();
      const index = this.rows.indexOf(old);
      if (index < 0 || !old.raw)
        throw Error("The entry changed. Please try again.");
      if ((old.t[offset] !== " ") === checked) return;
      const next = {
        ...old,
        t:
          old.t.slice(0, offset) +
          (checked ? "x" : " ") +
          old.t.slice(offset + 1),
      };
      await this.patch(old.day, (md) => {
        const updated = replace(md, old, next);
        const saved = read(updated, old.day).find((r) => r.id === old.id);
        if (!saved || saved.t !== next.t)
          throw Error("Could not save this task.");
        next.raw = saved.raw;
        return updated;
      });
      this.rows[index] = next;
      if (this.live)
        for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) {
          if (leaf.view instanceof Journal) leaf.view.taskUpdated(old, next);
        }
    });
  }
  async folder(path: string) {
    const v = this.app.vault;
    if (!v.getAbstractFileByPath(path)) await v.createFolder(path);
  }
  async patch(day: string, fn: (md: string) => string) {
    const v = this.app.vault,
      path = this.journalPath(day),
      file = v.getAbstractFileByPath(path);
    if (file instanceof TFile)
      await v.process(file, (md) => {
        if (!isJournal(md, day))
          throw Error(
            "Another note already uses this path. Choose a separate folder for DayBrief.",
          );
        return fn(md);
      });
    else {
      const body = fn("# " + day + "\n\n");
      await this.folder(path.slice(0, path.lastIndexOf("/")));
      await v.create(path, body);
    }
  }
  change(x: Row, next?: Row) {
    return this.refresh(() =>
      this.patch(x.day, (md) => (next ? replace(md, x, next) : remove(md, x))),
    );
  }
  quick(text = "", x?: Row) {
    const m = modal(
      this.app,
      x ? "Edit entry · " + x.day : "Quick entry · " + pretty(iso()),
    );
    const input = this.capture(
      m.contentEl,
      x?.day || iso(),
      () => m.close(),
      x,
      text,
      false,
      "quick",
    );
    this.openEntry(m, input);
  }
  private openEntry(m: Modal, input: HTMLTextAreaElement) {
    m.modalEl.addClass("db-entry-modal");
    // On iOS the keyboard can shrink and pan only the visual viewport.
    const viewport = Platform.isMobile
      ? m.containerEl.win.visualViewport
      : null;
    const fit = () => {
      if (!viewport) return;
      m.containerEl.setCssProps({
        "--db-visible-height": viewport.height + "px",
        "--db-visible-top": viewport.offsetTop + "px",
      });
    };
    if (viewport) {
      m.containerEl.addClass("db-entry-container");
      viewport.addEventListener("resize", fit);
      viewport.addEventListener("scroll", fit);
      fit();
    }
    m.onClose = () => {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      this.drafts.close(input);
    };
    m.open();
    input.focus();
  }
  readonly previewUpdates = new WeakMap<HTMLTextAreaElement, () => void>();
  readonly editFields = new WeakMap<HTMLTextAreaElement, () => void>();
  readonly captureUpdates = new WeakMap<HTMLTextAreaElement, () => void>();
  capture(
    root: Box,
    day: string,
    after: (work: boolean) => void,
    x?: Row,
    text = "",
    compact = false,
    place = "main",
    initialProject = this.settings.project,
    selected?: Draft,
  ) {
    // A selected quote keeps its marker instead of becoming a type shortcut.
    const original = x?.t ?? (/^\s*>\s/.test(text) ? "> " : "");
    let literal = original;
    const form = root.createDiv({ cls: "wl-capture" });
    const top = form.createDiv({ cls: "db-entry-top" });
    const kinds = top.createDiv({
      cls: "db-kinds",
      attr: { role: "group", "aria-label": "Entry type" },
    });
    const input = form.createEl("textarea", {
      cls: "wl-entry",
      attr: {
        rows: "1",
        "aria-label": "Entry text",
      },
    });
    input.value = x?.t ?? text.replace(/\r\n?/g, "\n");
    const { edit, refresh } = attachEditor(
      this.app,
      form,
      input,
      this.settings,
      this.journalPath(day),
      false,
      () => {
        for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) {
          if (leaf.view instanceof Journal) leaf.view.syncPreview(input);
        }
        void this.saveSettings().catch(fail);
      },
      (s) => parseInput(s, 0, "", literal).t,
      top,
    );
    this.editFields.set(input, edit);
    this.previewUpdates.set(input, refresh);
    const suggest = wikiPicker(
      this.app,
      form,
      input,
      () => this.journalPath(day),
      sync,
    );
    let draft: ReturnType<Drafts["bind"]> | undefined;
    const bar = row(form, "wl-controls");
    let chosen = x?.k ?? Number(this.settings.kind);
    let current = chosen;
    const typeButtons = types.map((name, i) => {
      const b = button(kinds, name, () => {
        chosen = i;
        const prefix = inputPrefix(input.value, literal);
        if (prefix) input.value = input.value.slice(prefix[0].length);
        sync();
        draft?.change();
        edit();
      });
      b.addClass("wl-k" + i);
      b.empty();
      b.createSpan({ text: name });
      // Keep the focus, and the keyboard on a phone, in the text.
      b.onmousedown = (e) => e.preventDefault();
      return b;
    });
    const box = bar.createDiv({ cls: "db-project" });
    const project = field(box, "+ Project", x?.p ?? initialProject);
    project.addClass("wl-project");
    project.setAttribute("autocomplete", "off");
    setIcon(box.createSpan({ cls: "db-chevron" }), "chevron-down");
    new ProjectSuggest(
      this.app,
      project,
      () => this.rows,
      (name) => {
        project.value = name;
        sync();
        draft?.change();
        edit();
      },
    );
    const prefs = this.settings;
    let manual = x?.share;
    let work = false;
    const category = button(
      bar,
      "Entry category",
      () =>
        showMenu(category, (menu) => {
          for (const [name, value, note] of [
            ["Work", true, "Include in reports"],
            ["Personal", false, "Exclude from reports"],
          ] as const)
            menu.addItem((item) =>
              item
                .setTitle(name + " · " + note)
                .setChecked(work === value)
                .onClick(() => {
                  manual = value;
                  sync();
                  draft?.change();
                }),
            );
        }),
      "db-category",
    );
    category.empty();
    const categoryName = category.createSpan();
    setIcon(category.createSpan({ cls: "db-chevron" }), "chevron-down");
    category.setAttribute("aria-haspopup", "menu");
    category.setAttribute("aria-expanded", "false");
    function sync() {
      if (!x && !input.value.trim()) literal = "";
      input.rows = Math.min(8, input.value.split("\n").length);
      const k = parseInput(input.value, chosen, project.value, literal).k;
      current = k;
      typeButtons.forEach((b, i) =>
        b.setAttribute("aria-pressed", String(i === k)),
      );
      // Sets the width where the browser cannot size a field to its text.
      project.size = project.value.length || 9;
      category.hidden = !prefs.showCategories;
      work = manual ?? include(prefs, k);
      const name = work ? "Work" : "Personal";
      categoryName.setText(name);
      category.setAttribute("aria-label", "Entry category: " + name);
      category.setAttribute(
        "title",
        work ? "Work · Include in reports" : "Personal · Exclude from reports",
      );
      input.placeholder = [
        "What did you finish?",
        "What are you planning?",
        "What are you working on?",
        "What’s blocking you?",
        "What did you agree on?",
        "What do you want to remember?",
      ][k];
    }
    const initialTime = x ? visibleTime(x) || noTime : undefined;
    let selectedTime = initialTime;
    const actions = bar.createDiv({ cls: "db-entry-actions" });
    const panel = form.createDiv({ cls: "db-time-panel" });
    panel.id = "db-time-" + crypto.randomUUID();
    panel.hidden = true;
    const timeField = field(panel, "Entry time", "", "time");
    if (!compact && prefs.hints)
      shortcuts(form, actions, "wl-icon wl-help", entryKeys(prefs).hint);
    const toggleTime = button(
      actions,
      "Set entry time",
      () => {
        panel.hidden = !panel.hidden;
        toggleTime.setAttribute("aria-expanded", String(!panel.hidden));
        if (!panel.hidden) {
          paintTime();
          timeField.focus();
        }
      },
      "db-time-button",
      "clock",
    );
    toggleTime.setAttribute("aria-controls", panel.id);
    toggleTime.setAttribute("aria-expanded", "false");
    const label = toggleTime.createSpan();
    function paintTime() {
      const value = selectedTime ?? entryTime(day);
      const fieldValue = value === noTime ? "" : value;
      if (timeField.value !== fieldValue || !timeField.validity.valid)
        timeField.value = fieldValue;
      const automatic = selectedTime === undefined && value !== noTime;
      const description = automatic
        ? "Automatic at save"
        : value === noTime
          ? "No time"
          : value;
      label.setText(automatic ? "" : value);
      toggleTime.setAttribute("title", "Set entry time · " + description);
      toggleTime.setAttribute("aria-label", "Set entry time · " + description);
    }
    function chooseTime(value: string) {
      selectedTime = value;
      paintTime();
      draft?.change();
    }
    function closeTime() {
      panel.hidden = true;
      toggleTime.setAttribute("aria-expanded", "false");
      toggleTime.focus();
    }
    timeField.oninput = () => {
      if (timeField.validity.valid) chooseTime(timeField.value || noTime);
    };
    timeField.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Enter" && timeField.validity.valid)
          chooseTime(timeField.value || noTime);
        closeTime();
      }
    };
    button(panel, "Now", () => {
      chooseTime(clock());
      closeTime();
    });
    button(panel, "Clear", () => {
      chooseTime(noTime);
      closeTime();
    });
    button(
      panel,
      "Done",
      () => {
        if (!timeField.reportValidity()) return;
        closeTime();
      },
      "wl-icon",
      "check",
    );
    paintTime();
    sync();
    draft = this.drafts.bind(
      input,
      form,
      [storageRoot(prefs.root), day, ...(x ? ["edit", x.id] : ["new", place])],
      () => ({
        text: input.value,
        kind: chosen,
        project: project.value,
        work,
        entryTime: selectedTime,
        literal: literal || undefined,
      }),
      (v) => {
        literal = v.literal ?? original;
        input.value = v.text;
        chosen = v.kind ?? Number(prefs.kind);
        project.value = v.project ?? "";
        manual = v.work;
        selectedTime = v.entryTime ?? initialTime;
        paintTime();
        sync();
        refresh();
      },
      !!x,
      !!text && !x,
      selected,
    );
    project.addEventListener("input", () => {
      sync();
      draft?.change();
    });
    project.addEventListener("blur", draft.flush);
    const save = button(
      actions,
      x ? "Save" : "Log ↵",
      async () => {
        const parsed = parseInput(input.value, current, project.value, literal);
        if (!parsed.t) {
          edit();
          return;
        }
        if (!timeField.validity.valid) {
          panel.hidden = false;
          toggleTime.setAttribute("aria-expanded", "true");
          timeField.reportValidity();
          return;
        }
        const time = selectedTime ?? entryTime(day);
        const item: Row = {
          ...parsed,
          id: x?.id ?? crypto.randomUUID(),
          time: x?.from && time === noTime ? "00:00" : time,
          explicitMidnight: !!x?.from && time === "00:00",
          day,
          share: work,
          from: x?.from,
        };
        input.readOnly = true;
        try {
          if (x) await this.change(x, item);
          else
            await this.refresh(() =>
              this.patch(day, (md) => append(md, [item])),
            );
          draft?.saved();
          this.drafts.close(input);
          input.value = "";
          chosen = Number(prefs.kind);
          manual = undefined;
          selectedTime = undefined;
          paintTime();
          sync();
          after(work);
          if (!compact) new Notice("DayBrief · Entry saved", 1400);
        } finally {
          input.readOnly = false;
          edit();
        }
      },
      "mod-cta",
      x ? "" : "send",
    );
    if (!x) save.addClass("wl-submit");
    const updateKeys = () => {
      const { hint, quick } = entryKeys(prefs);
      if (!x) save.setAttribute("aria-label", quick ? "Log ↵" : "Log");
      input.title = hint;
      save.title = hint;
      root.querySelector<HTMLElement>(".wl-hint")?.setText(entryTips + hint);
    };
    updateKeys();
    this.captureUpdates.set(input, () => {
      sync();
      updateKeys();
    });
    for (const f of [input, project])
      f.onkeydown = (e) => {
        if (e.defaultPrevented || e.isComposing || e.key === "Process") return;
        if (f === input && suggest(e)) return;
        if (e.key !== "Enter" && e.code !== "Enter" && e.code !== "NumpadEnter")
          return;
        if (f === input && !entryKeys(prefs).saves(e)) return;
        e.preventDefault();
        if (!e.repeat) save.click();
      };
    return input;
  }
  preview(
    root: Box,
    body: string,
    a: string,
    b: string,
    saved?: (text: string) => void,
    scope: string[] = ["end-day"],
    selected?: Draft,
  ) {
    const reportActions =
      scope[0] === "end-day" ? row(root, "db-end-export") : undefined;
    const editor = root.createDiv({ cls: "db-report-editor" });
    const area = editor.createEl("textarea", {
      cls: "wl-draft",
      attr: {
        "aria-label": "Report text",
        placeholder: "No work entries for this period.",
      },
    });
    area.value = body;
    let updateReport: (() => void) | undefined;
    const draft = this.drafts.bind(
      area,
      editor,
      [storageRoot(this.settings.root), "report", a, b, ...scope],
      () => ({ text: area.value }),
      (v) => {
        area.value = v.text;
        updateReport?.();
      },
      false,
      false,
      selected,
    );
    const { edit, show } = attachEditor(
      this.app,
      editor,
      area,
      this.settings,
      this.journalPath(a),
      true,
    );
    this.editFields.set(area, edit);
    updateReport = () => {
      if (!area.value.trim()) {
        edit();
        return;
      }
      area.hidden = false;
      show();
    };
    const actions = reportActions ?? row(root);
    button(actions, "Copy", async () => {
      if (!area.value.trim()) return;
      try {
        await navigator.clipboard.writeText(area.value);
        new Notice("Report copied");
      } catch {
        edit();
        area.select();
        new Notice("Copy the selected text manually.");
      }
    });
    button(actions, "Save as Markdown", async () => {
      if (!area.value.trim()) return;
      if (this.changing) throw Error("Wait for the folder change to finish.");
      const dir = storageRoot(this.settings.root) + "Reports";
      await this.folder(dir);
      const base = dir + "/" + a + (a === b ? "" : " – " + b);
      let path = base + ".md",
        n = 2;
      while (this.app.vault.getAbstractFileByPath(path))
        path = base + " (" + n++ + ").md";
      const snapshot = area.value;
      await this.app.vault.create(path, snapshot);
      if (snapshot === area.value) draft.saved();
      saved?.(snapshot);
      new Notice("Saved · " + path);
    });
    return area;
  }
  async moveOne(x: Row, dest: string) {
    if (this.changing) throw Error("Wait for the folder change to finish.");
    await this.refresh(async () => {
      await this.scan();
      const copy = moveEntry(this.rows, x, dest);
      await this.patch(dest, (md) => {
        const updated = append(md, [copy]);
        if (updated === md)
          throw Error("This entry already exists in the selected file.");
        return updated;
      });
    });
  }
  chooseMove(x: Row) {
    const m = modal(this.app, "Move entry"),
      el = m.contentEl;
    m.modalEl.addClass("db-move-modal");
    el.createDiv({
      cls: "wl-muted",
      text: [pretty(x.day), types[x.k], x.p].filter(Boolean).join(" · "),
    });
    const preview = el.createDiv({ cls: "db-move-preview" });
    noteText(preview, x.t, this, this.journalPath(x.day));
    const fieldLabel = el.createEl("label", { cls: "db-destination" });
    fieldLabel.createSpan({ text: "New date" });
    const today = iso();
    const target = field(
      fieldLabel,
      "Move to date",
      nextDay(x.day < today ? plus(today, -1) : x.day, this.settings.skipDays),
      "date",
    );
    const quick = row(el, "db-move-dates");
    const hint = el.createDiv({ cls: "wl-hint" });
    const actions = row(el, "db-move-actions");
    const cancel = button(actions, "Cancel", () => m.close(), "wl-push");
    const apply = button(
      actions,
      "Move",
      async () => {
        const dest = target.value;
        cancel.disabled = true;
        try {
          await this.moveOne(x, dest);
          m.close();
          new Notice("Entry moved to " + pretty(dest));
        } catch (e) {
          hint.setText(e instanceof Error ? e.message : String(e));
        } finally {
          cancel.disabled = false;
        }
      },
      "mod-cta",
    );
    const validate = () => {
      try {
        moveEntry(this.rows, x, target.value);
        apply.disabled = false;
        hint.setText("The original journal entry will link to the new date.");
      } catch (e) {
        apply.disabled = true;
        hint.setText(e instanceof Error ? e.message : String(e));
      }
    };
    const dates = [
      ["Today", today],
      ["Tomorrow", plus(today, 1)],
      ["Next Monday", plus(monday(today), 7)],
    ];
    const shown = new Set([x.day]);
    for (const [label, day] of dates) {
      if (shown.has(day)) continue;
      shown.add(day);
      button(quick, label, () => {
        target.value = day;
        validate();
      }).setAttribute("title", pretty(day));
    }
    target.oninput = validate;
    target.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        apply.click();
      }
    };
    validate();
    m.open();
    target.focus();
  }
  async finish(day: string) {
    await this.refresh();
    const m = modal(this.app, "End workday · " + pretty(day)),
      el = m.contentEl;
    const rows = this.rows.filter((x) => x.day === day),
      current = new Set(latest(this.rows));
    const tasks = rows.filter((x) => openTask(x.k) && current.has(x));
    const done = rows.filter((x) => x.k === 0);
    m.modalEl.addClass("db-end-modal");
    el.addClass("db-end");
    const nav = el.createDiv({
      cls: "db-end-nav",
      attr: { role: "group", "aria-label": "Day review" },
    });
    const body = el.createDiv({ cls: "db-end-body" });
    if (tasks.length || done.length) body.addClass("db-end-filled");
    const sections: { trigger: HTMLButtonElement; panel: HTMLElement }[] = [];
    function section(label: string, count: number, icon: string) {
      const panel = body.createDiv({
        cls: "db-end-pane",
        attr: { role: "region", "aria-label": label },
      });
      const trigger = button(
        nav,
        label,
        () => selectPanel(panel),
        "db-end-tab",
        icon,
      );
      trigger.createSpan({ text: label });
      trigger.createSpan({ cls: "db-end-count", text: String(count) });
      trigger.setAttribute("aria-label", label + " (" + count + ")");
      sections.push({ trigger, panel });
      return panel;
    }
    function selectPanel(active: HTMLElement) {
      for (const { trigger, panel } of sections) {
        panel.hidden = panel !== active;
        trigger.setAttribute("aria-pressed", String(!panel.hidden));
      }
    }
    const carry = section("Carry over", tasks.length, "corner-down-right");
    const completed = section("Done", done.length, "circle-check");
    const work = latest(rows, day, day).filter((x) => x.share);
    const daily = section("Report", work.length, "file-text");
    const line = carry.createDiv({ cls: "db-end-tools" });
    line.createSpan({ text: "Choose tasks to move." });
    const toggle = button(
      line,
      "Deselect all",
      () => {
        const select = choices.some((o) => !o.c.checked);
        for (const { c } of choices) c.checked = select;
        update();
      },
      "db-end-toggle",
    );
    line.hidden = !tasks.length;
    const empty = (parent: HTMLElement, text: string) => {
      const area = parent.createDiv({ cls: "db-end-empty" });
      setIcon(area.createSpan(), "circle-check");
      area.createSpan({ text });
    };
    const entry = (parent: HTMLElement, x: Row) => {
      const group = parent.createDiv({ cls: "db-summary wl-k" + x.k });
      const copy = group.createDiv({ cls: "db-end-copy" });
      noteText(copy, x.t, this, this.journalPath(x.day));
      const meta = copy.createDiv({ cls: "db-end-meta" });
      if (x.k) meta.createSpan({ cls: "db-end-kind", text: types[x.k] });
      if (x.p) meta.createSpan({ text: x.p });
      if (!x.share) meta.createSpan({ text: "Personal" });
      if (visibleTime(x)) meta.createSpan({ cls: "db-end-time", text: x.time });
      return group;
    };
    const choices = tasks.map((x) => {
      const group = entry(carry, x);
      group.addClass("db-carry-choice");
      const label = group.createEl("label", { cls: "wl-check" });
      const c = label.createEl("input", {
        type: "checkbox",
        attr: { "aria-label": "Carry over " + x.t },
      });
      c.checked = true;
      c.onchange = update;
      group.onclick = (event) => {
        if (
          (event.target as HTMLElement).closest(
            "label, input, a, button, pre",
          ) ||
          group.ownerDocument.getSelection()?.toString()
        )
          return;
        c.click();
      };
      return { x, c };
    });
    if (!tasks.length) empty(carry, "No unfinished tasks to carry over.");
    for (const x of done) {
      const group = entry(completed, x);
      setIcon(group.createSpan({ cls: "db-end-check" }), "check");
    }
    if (!done.length) empty(completed, "No entries marked done.");
    daily.createDiv({
      cls: "db-end-explain",
      text: "Work entries only. Save separately.",
    });
    const reportInput = this.preview(daily, report(rows, day, day), day, day);
    m.onClose = () => this.drafts.close(reportInput);
    const footer = el.createDiv({ cls: "db-end-footer" });
    const destination = footer.createDiv({ cls: "db-end-destination" });
    const summary = destination.createDiv({
      cls: "db-end-selection",
      attr: { "aria-live": "polite" },
    });
    const dateLabel = destination.createEl("label", { cls: "db-end-date" });
    dateLabel.createSpan({ text: "To" });
    const target = field(
      dateLabel,
      "Move to date",
      nextDay(day, this.settings.skipDays),
      "date",
    );
    target.min = plus(day, 1);
    dateLabel.hidden = !tasks.length;
    function update() {
      const n = choices.filter((o) => o.c.checked).length;
      const action = n === choices.length ? "Deselect all" : "Select all";
      toggle.setText(action);
      toggle.setAttribute("aria-label", action);
      toggle.setAttribute("title", action);
      target.disabled = !n;
      summary.setText(
        !choices.length
          ? "No tasks to carry over"
          : "Carry over " + n + " of " + choices.length,
      );
    }
    update();
    selectPanel(
      tasks.length
        ? carry
        : done.length
          ? completed
          : work.length
            ? daily
            : carry,
    );
    const actions = footer.createDiv({ cls: "db-end-actions" });
    actions.createSpan({
      cls: "wl-muted",
      text: "Original entries stay in the journal.",
    });
    button(actions, "Cancel", () => m.close());
    button(
      actions,
      "End day",
      async () => {
        const chosen = choices.filter((o) => o.c.checked).map((o) => o.x),
          dest = target.value;
        if (chosen.length && (!dest || dest <= day || !target.validity.valid))
          throw Error("Choose a date after " + day);
        let count = 0;
        await this.refresh(async () => {
          await this.scan();
          if (
            this.rows.some(
              (x) => x.day === dest && chosen.some((y) => y.id === x.id),
            )
          )
            throw Error(
              "A selected task already appears on that date. Choose another date or uncheck the task.",
            );
          const copies = transfer(this.rows, chosen, dest);
          if (copies.length !== chosen.length)
            throw Error(
              "The task list has changed. Reopen the end-of-day review.",
            );
          if (copies.length) await this.patch(dest, (md) => append(md, copies));
          count = copies.length;
          await this.patch(day, (md) =>
            isClosed(md) ? md : md + "\n" + closed + "\n",
          );
        });
        m.close();
        new Notice("Workday closed · Tasks carried over: " + count);
      },
      "mod-cta",
    );
    m.open();
  }
}

class Journal extends ItemView {
  private day = iso();
  private summary = false;
  private range = 1;
  private a = "";
  private b = "";
  private selectedProjects = new Picked<string>();
  private periodProjects = new Picked<string>();
  private target?: { day: string; id: string };
  private categoryFilter = 0;
  private statuses = new Picked<number>();
  private query = "";
  private body?: Box;
  private calendar?: Box;
  private heading?: Box;
  private captureInput?: HTMLTextAreaElement;
  private refreshList?: () => void;
  private searchTimer?: number;
  private taskViews = new Map<Row, (next: Row) => void>();
  taskUpdated(old: Row, next: Row) {
    if (this.summary) {
      this.refreshList?.();
      return;
    }
    const matches = (x: Row) =>
      (x.t + " " + x.p)
        .toLowerCase()
        .replace(/\s+/g, " ")
        .includes(this.query.trim().toLowerCase());
    if (this.query && matches(old) !== matches(next)) {
      this.refreshList?.();
      return;
    }
    const update = this.taskViews.get(old);
    if (!update) return;
    this.taskViews.delete(old);
    this.taskViews.set(next, update);
    update(next);
  }
  private draft?: HTMLTextAreaElement;
  private generated = "";
  private today = iso();
  constructor(
    leaf: WorkspaceLeaf,
    private plugin: DayBrief,
  ) {
    super(leaf);
    this.range = Number(plugin.settings.range);
  }
  // The entry whose status is being saved, to highlight it in its new block.
  private changed?: { id: string; day: string };
  private side = false;
  private calendarOpen = false;
  private badge?: HTMLElement;
  updateDraftCount(count: number) {
    this.badge?.setText(String(count));
  }
  owns(input: HTMLTextAreaElement) {
    return input === this.captureInput || input === this.draft;
  }
  private draftsButton(parent: Box) {
    const b = button(
      parent,
      "Drafts",
      () => this.plugin.openDrafts(),
      "db-drafts-button",
    );
    b.empty();
    b.createSpan({ text: "Drafts", cls: "db-draft-label" });
    const icon = b.createSpan({ cls: "db-draft-icon" });
    setIcon(icon, "files");
    this.badge = b.createSpan({ cls: "db-draft-count" });
    try {
      this.updateDraftCount(this.plugin.drafts.list().length);
    } catch {
      this.badge.setText("?");
    }
  }
  hasDraft() {
    return (
      !!this.captureInput?.value.trim() ||
      (!!this.draft && this.draft.value !== this.generated)
    );
  }
  focusEntry() {
    if (this.captureInput) this.plugin.editFields.get(this.captureInput)?.();
  }
  syncPreview(except?: HTMLTextAreaElement) {
    if (this.captureInput && this.captureInput !== except)
      this.plugin.previewUpdates.get(this.captureInput)?.();
  }
  preferencesChanged() {
    this.syncPreview();
    if (!this.summary) this.range = Number(this.plugin.settings.range);
    if (!this.plugin.settings.showCategories) this.categoryFilter = 0;
    if (this.summary) {
      if (!this.hasDraft()) this.draw();
      return;
    }
    if (!this.captureInput?.value) this.draw();
    else {
      this.plugin.captureUpdates.get(this.captureInput)?.();
      this.refreshList?.();
    }
  }
  getViewType() {
    return VIEW;
  }
  getDisplayText() {
    return "DayBrief";
  }
  getIcon() {
    return "notebook-pen";
  }
  async onOpen() {
    this.contentEl.addClass("wl-scroll");
    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        if (
          this.side !==
            (this.leaf.getRoot() !== this.app.workspace.rootSplit) &&
          !this.hasDraft()
        )
          this.draw();
      }),
    );
    this.draw();
    this.registerInterval(
      window.setInterval(() => {
        if (this.today !== iso()) {
          const old = this.today;
          this.today = iso();
          if (this.day === old && !this.summary && !this.captureInput?.value)
            this.navigate(this.today, false);
        }
      }, 30000),
    );
  }
  async onClose() {
    this.releaseDrafts();
  }
  private releaseDrafts() {
    window.clearTimeout(this.searchTimer);
    this.plugin.drafts.close(this.captureInput);
    this.plugin.drafts.close(this.draft);
  }
  private canLeave() {
    return !!this.plugin.drafts.get(this.captureInput ?? this.draft)?.flush();
  }
  private async setKind(x: Row, k: number, undo = false) {
    if (x.k === k) return;
    const { id, day, k: old } = x;
    this.changed = { id, day };
    try {
      await this.plugin.change(x, { ...x, k });
    } finally {
      this.changed = undefined;
    }
    if (undo) return;
    const notice = new Notice(types[old] + " → " + types[k], 6000);
    button(
      notice.messageEl,
      "Undo",
      async () => {
        notice.hide();
        const now = this.plugin.rows.find((r) => r.id === id && r.day === day);
        if (now?.k !== k)
          throw Error("The entry changed, so its status was left as is.");
        await this.setKind(now, old, true);
      },
      "db-undo",
    );
  }
  private entryAt(day: string, id: string) {
    const entry = this.plugin.rows.find((x) => x.day === day && x.id === id);
    if (!entry)
      new Notice(
        "Could not find the entry for " +
          day +
          ". It may have been moved or deleted.",
      );
    return entry;
  }
  private openMoved(day: string, id: string) {
    if (this.plugin.settings.moveLink === "popup") this.peek(day, id);
    else this.jump(day, id);
  }
  // Show one copy of a moved entry without leaving the current day.
  private peek(day: string, id: string) {
    if (!this.entryAt(day, id)) return;
    const m = modal(this.app, "", "db-peek-modal");
    const show = (day: string) => {
      const x = this.entryAt(day, id);
      if (!x) return;
      m.setTitle(pretty(day));
      m.contentEl.empty();
      const time = visibleTime(x);
      m.contentEl.createDiv({
        cls: "wl-muted",
        text: [
          types[x.k],
          x.p,
          this.plugin.settings.showCategories &&
            (x.share ? "Work" : "Personal"),
          time !== noTime && time,
        ]
          .filter(Boolean)
          .join(" · "),
      });
      const text = m.contentEl.createDiv({ cls: "db-peek-text" });
      noteText(text, x.t, this.plugin, this.plugin.journalPath(day));
      const chain = moveChains(this.plugin.rows).get(id);
      const days = m.contentEl.createDiv({
        cls: "db-peek-days",
        attr: { role: "group", "aria-label": "Move history" },
      });
      (chain ? moveDays(chain) : []).forEach((other, i) => {
        if (i) days.createSpan({ text: "→" });
        const label = shortDay(other, day);
        if (other === day) days.createEl("strong", { text: label });
        else
          button(days, label, () => show(other)).setAttribute(
            "title",
            "Show the entry for " + other,
          );
      });
      button(
        row(m.contentEl),
        "Go to day",
        () => {
          m.close();
          this.jump(day, id);
        },
        "mod-cta wl-push",
      );
    };
    show(day);
    m.open();
  }
  private jump(day: string, id: string) {
    const entry = this.entryAt(day, id);
    if (!entry) return;
    if (this.hasDraft() && !this.canLeave()) {
      new Notice("Save your entry or clear the field first.");
      return;
    }
    if (!this.statuses.accepts(entry.k)) this.statuses.reset();
    if (!this.selectedProjects.accepts(entry.p)) this.selectedProjects.reset();
    if (this.categoryFilter && this.categoryFilter !== (entry.share ? 2 : 1))
      this.categoryFilter = 0;
    this.target = { day, id };
    this.navigate(day, false);
  }
  navigate(day: string, summary: boolean) {
    if (this.captureInput?.value.trim() && !this.canLeave()) {
      new Notice("Save your entry or clear the field first.");
      return;
    }
    if (this.draft && this.draft.value !== this.generated && !this.canLeave()) {
      const m = modal(this.app, "Unsaved report changes", "db-ask-modal");
      m.contentEl.createDiv({
        text: "Close this dialog to save your report as Markdown before leaving.",
      });
      button(row(m.contentEl), "Leave without saving", () => {
        m.close();
        this.plugin.drafts.close(this.draft);
        this.draft = undefined;
        this.navigate(day, summary);
      });
      m.open();
      return;
    }
    if (summary && !this.summary)
      this.range = Number(this.plugin.settings.range);
    this.day = day;
    this.summary = summary;
    this.query = "";
    this.draw();
  }
  private draw() {
    this.releaseDrafts();
    this.taskViews.clear();
    const el = this.contentEl;
    el.empty();
    this.captureInput = undefined;
    this.refreshList = undefined;
    this.draft = undefined;
    const inSide = (this.side =
      this.leaf.getRoot() !== this.app.workspace.rootSplit);
    const root = el.createDiv({
      cls: inSide ? "wl wl-main db-side" : "wl wl-main db-center",
    });
    const top = row(root, "wl-top");
    if (inSide) {
      button(
        top,
        "Previous day",
        () => this.navigate(plus(this.day, -1), this.summary),
        "wl-icon",
        "chevron-left",
      );
      this.heading = button(
        top,
        "Show or hide calendar",
        () => {
          this.calendarOpen = !this.calendarOpen;
          line.hidden = this.calendar!.hidden = !this.calendarOpen;
        },
        "db-date",
      );
      button(
        top,
        "Next day",
        () => this.navigate(plus(this.day, 1), this.summary),
        "wl-icon",
        "chevron-right",
      );
      button(
        top,
        this.summary ? "Journal" : "Report",
        () => this.navigate(this.day, !this.summary),
        "wl-push db-switch",
      );
      this.draftsButton(top);
    } else {
      const logo = top.createSpan({ cls: "wl-logo" });
      setIcon(logo, "check");
      this.heading = top.createEl("h2");
    }
    button(
      top,
      inSide ? "Open in main tab" : "Open in sidebar",
      () =>
        this.plugin.show(
          this.summary,
          inSide
            ? "tab"
            : this.plugin.settings.place === "left"
              ? "left"
              : "right",
          this.day,
        ),
      "wl-icon",
      inSide ? "panels-top-left" : "panel-right-open",
    );
    if (!inSide) {
      const tabs = row(top, "wl-tabs wl-push");
      button(
        tabs,
        "Journal",
        () => this.navigate(this.day, false),
        this.summary ? "" : "wl-active",
      );
      button(
        tabs,
        "Report",
        () => this.navigate(this.day, true),
        this.summary ? "wl-active" : "",
      );
      this.draftsButton(tabs);
    }
    const line = inSide ? row(root) : row(top, "db-week-nav");
    button(
      line,
      "Previous week",
      () => this.navigate(plus(this.day, -7), this.summary),
      "wl-push",
      "chevron-left",
    );
    button(line, "Today", () => this.navigate(iso(), this.summary));
    button(
      line,
      "Next week",
      () => this.navigate(plus(this.day, 7), this.summary),
      "",
      "chevron-right",
    );
    const d = field(line, "Go to date", this.day, "date");
    onDate(d, () => {
      if (d.value && d.value !== this.day) this.navigate(d.value, this.summary);
      d.value = this.day;
    });
    this.calendar = root.createDiv({ cls: "wl-week" });
    line.hidden = this.calendar.hidden = inSide && !this.calendarOpen;
    this.body = root.createDiv();
    if (this.summary) this.drawReport(this.body);
    else this.drawDay(this.body);
    this.update();
  }
  update() {
    if (!this.heading || !this.calendar) return;
    const selected = this.day;
    const label = this.side
      ? date(selected).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          ...(selected.slice(0, 4) !== iso().slice(0, 4)
            ? { year: "numeric" as const }
            : {}),
        })
      : pretty(selected);
    this.heading.setText(
      (selected === iso() ? "Today, " : "") +
        label +
        (this.plugin.finished.has(selected) ? " ✓" : "") +
        (this.side ? " ▾" : ""),
    );
    this.updateCalendar();
    this.refreshList?.();
  }
  updateCalendar() {
    if (!this.calendar) return;
    const selected = this.day;
    this.calendar.empty();
    const start = monday(selected);
    for (let i = 0; i < 7; i++) {
      const day = plus(start, i);
      const off = this.plugin.settings.skipDays.includes(weekOrder[i]);
      const b = button(
        this.calendar,
        pretty(day) + (off ? " · Day off" : ""),
        () => this.navigate(day, this.summary),
        day === selected ? "wl-selected" : "",
      );
      b.setAttribute("data-day-off", String(off));
      b.empty();
      b.createSpan({ text: weekdays[weekOrder[i]] });
      b.createEl("strong", { text: String(date(day).getDate()) });
      const dots = b.createDiv({ cls: "wl-dots" });
      for (const k of new Set(
        this.plugin.rows.filter((x) => x.day === day).map((x) => x.k),
      ))
        dots.createSpan({ cls: "wl-k" + k });
    }
  }
  private nextProject?: string;
  private drawDay(root: Box) {
    this.captureInput = this.plugin.capture(
      root,
      this.day,
      (work) => {
        if (this.categoryFilter && this.categoryFilter !== (work ? 2 : 1))
          new Notice("Entry saved. The current category filter hides it.");
        const p =
          this.body?.querySelector<HTMLInputElement>(".wl-project")?.value ||
          "";
        this.query = "";
        this.statuses.reset();
        this.selectedProjects.reset();
        this.nextProject = p;
        this.draw();
        if (this.captureInput)
          this.plugin.editFields.get(this.captureInput)?.();
      },
      undefined,
      "",
      this.side,
      this.side
        ? this.leaf.getRoot() === this.app.workspace.leftSplit
          ? "left"
          : "right"
        : "main",
      this.nextProject,
    );
    this.nextProject = undefined;
    const bar = row(root, "db-actions");
    const count = bar.createEl("strong");
    const showTips = this.side && this.plugin.settings.hints;
    if (showTips)
      shortcuts(
        root,
        bar,
        "wl-push wl-icon wl-help",
        entryKeys(this.plugin.settings).hint,
      );
    const filters = this.side
      ? row(root, "db-filters")
      : row(bar, "db-filters");
    const search = field(
      this.side ? filters : bar,
      "Search all days",
      this.query,
      "search",
    );
    search.addClass("wl-push");
    if (this.side) {
      filters.hidden = !(
        this.statuses.size ||
        this.selectedProjects.size ||
        this.query ||
        this.categoryFilter
      );
      button(
        bar,
        "Search and filters",
        () => {
          filters.hidden = !filters.hidden;
          if (!filters.hidden) search.focus();
        },
        showTips ? "wl-icon" : "wl-push wl-icon",
        "search",
      );
    }
    const categories = select(
      filters,
      ["All entries", "Personal", "Work"],
      this.categoryFilter,
      "Filter by category",
      (i) => {
        this.categoryFilter = i;
        this.refreshList?.();
      },
    );
    categories.addClass("db-category-filter");
    categories.hidden = !this.plugin.settings.showCategories;
    const updateStatuses = multiFilter(
      this.app,
      filters,
      "Statuses",
      this.statuses,
      () => types.map((_, i) => i),
      (i) => types[i],
      () => this.refreshList?.(),
    );
    const updateProjects = multiFilter(
      this.app,
      filters,
      "Projects",
      this.selectedProjects,
      () => projects(this.plugin.rows),
      (p) => p,
      () => this.refreshList?.(),
    );
    const list = root.createDiv({ cls: "wl-list" });
    const bottom = this.side ? bar : row(root);
    button(
      bottom,
      "Open Markdown",
      async () => {
        const f = this.app.vault.getAbstractFileByPath(
          this.plugin.journalPath(this.day),
        );
        if (f instanceof TFile)
          await this.app.workspace.getLeaf("tab").openFile(f);
        else new Notice("Add an entry for this day first.");
      },
      this.side ? "wl-icon" : "",
      this.side ? "file-text" : "",
    );
    const finish = button(
      bottom,
      "End workday",
      () => this.plugin.finish(this.day),
      this.side ? "db-finish" : "mod-cta wl-push",
    );
    if (this.side) finish.setText("End day");
    search.oninput = () => {
      this.query = search.value;
      window.clearTimeout(this.searchTimer);
      this.searchTimer = window.setTimeout(() => this.refreshList?.(), 200);
    };
    let shown = pageSize;
    let listKey = "";
    let allCarried = false;
    this.refreshList = () => {
      categories.hidden = !this.plugin.settings.showCategories;
      categories.selectedIndex = this.categoryFilter;
      const all = this.plugin.rows;
      if (this.selectedProjects.size) this.selectedProjects.keep(projects(all));
      updateStatuses();
      updateProjects();
      const filtered = this.statuses.size || this.selectedProjects.size;
      const q = this.query.trim().toLowerCase();
      const key = JSON.stringify([
        q,
        this.categoryFilter,
        this.statuses.not,
        [...this.statuses],
        this.selectedProjects.not,
        [...this.selectedProjects],
      ]);
      if (key !== listKey) {
        shown = pageSize;
        allCarried = false;
      }
      listKey = key;
      const found = all.filter(
        (x) =>
          (q
            ? (x.t + " " + x.p).toLowerCase().replace(/\s+/g, " ").includes(q)
            : x.day === this.day) &&
          (!this.categoryFilter || x.share === (this.categoryFilter === 2)) &&
          this.statuses.accepts(x.k) &&
          this.selectedProjects.accepts(x.p),
      );
      const moves = moveChains(all);
      const isAt = (x: Row, at?: { id: string; day: string }) =>
        x.id === at?.id && x.day === at.day;
      const { attention, timeline, untimed } = dayBlocks(q ? [] : found, moves);
      const carried = untimed.filter((x) => x.from);
      const extra = carried.slice(carriedLimit);
      if (extra.some((x) => isAt(x, this.target) || isAt(x, this.changed)))
        allCarried = true;
      const collapsed = new Set(allCarried ? [] : extra);
      // Search spans all days, so its results stay a plain list.
      const rows = q
        ? found.sort(journalOrder)
        : [...attention, ...timeline, ...untimed].filter(
            (x) => !collapsed.has(x),
          );
      count.setText(
        (this.categoryFilter
          ? ["", "Personal", "Work"][this.categoryFilter]
          : q || filtered
            ? "Matches"
            : "Entries") +
          " · " +
          found.length,
      );
      this.taskViews.clear();
      const scroll = this.contentEl.scrollTop;
      list.empty();
      if (!rows.length)
        list.createDiv({
          cls: "wl-empty",
          text:
            q || this.categoryFilter || filtered
              ? "No matches"
              : "Add your first entry for this day",
        });
      const targetIndex = rows.findIndex(
        (x) => isAt(x, this.target) || isAt(x, this.changed),
      );
      shown = Math.max(shown, targetIndex + 1);
      const blocks = new Map<Row[], Box>();
      const hostOf = (x: Row) => {
        if (q) return list;
        const block = [attention, timeline, untimed].find((b) =>
          b.includes(x),
        )!;
        let host = blocks.get(block);
        if (!host) {
          const [title, cls] =
            block === attention
              ? ["Needs attention", "db-attention"]
              : block === timeline
                ? ["Timeline", "db-timeline"]
                : ["No time", "db-no-time"];
          host = list.createDiv({ cls: "db-block " + cls });
          const heading = host.createEl("h3", { cls: "db-block-title" });
          if (block === attention)
            setIcon(heading.createSpan(), "circle-alert");
          heading.createSpan({ text: title });
          heading.createSpan({
            cls: "db-block-count",
            text: String(block.length),
          });
          blocks.set(block, host);
        }
        return host;
      };
      const lastCarried = extra.length
        ? carried[allCarried ? carried.length - 1 : carriedLimit - 1]
        : undefined;
      const render = (x: Row) => {
        const host = hostOf(x);
        const chain = moves.get(x.id),
          dest = chain?.get(x.day);
        const time = visibleTime(x);
        const item = host.createDiv({
          cls:
            "wl-item wl-k" +
            x.k +
            (dest ? " db-moved" : "") +
            (time === noTime ? " db-untimed" : ""),
        });
        const showTime = (parent: Box) =>
          parent.createSpan({
            cls: "wl-time",
            text: x.time,
            attr: { title: time === noTime ? "No time set" : "Entry time" },
          });
        const onLine = !q && timeline.includes(x);
        if (onLine) showTime(item);
        if (!dest && x.k > 0 && x.k < 4)
          button(
            item,
            "Mark as done",
            () => this.setKind(x, 0),
            "db-dot db-tick",
            "check",
          );
        else item.createSpan({ cls: "db-dot" });
        const body = item.createDiv({ cls: "wl-text" });
        const tasks: TaskControls = {
          text: () => x.t,
          save: (offset, checked) =>
            this.plugin.saveTask(() => x, offset, checked),
        };
        if (!dest)
          this.taskViews.set(x, (next) => {
            x = next;
            tasks.sync?.();
          });
        noteText(
          body,
          x.t,
          this.plugin,
          this.plugin.journalPath(x.day),
          dest ? undefined : tasks,
        );
        const info = body.createDiv({ cls: "db-info" });
        if (dest) info.createSpan({ cls: "db-kind", text: types[x.k] });
        else {
          const kind = button(
            info,
            "Change status",
            () =>
              showMenu(kind, (menu) =>
                types.forEach((type, k) =>
                  menu.addItem((option) => {
                    const title = createFragment();
                    title.createSpan({ cls: "db-menu-dot db-menu-k" + k });
                    title.createSpan({ text: type });
                    option
                      .setTitle(title)
                      .setChecked(x.k === k)
                      .onClick(() => void this.setKind(x, k).catch(fail));
                  }),
                ),
              ),
            "db-kind",
          );
          kind.empty();
          kind.createSpan({ text: types[x.k] });
          setIcon(kind.createSpan(), "chevron-down");
          kind.setAttribute("aria-label", "Change status, " + types[x.k]);
          kind.setAttribute("aria-haspopup", "menu");
          kind.setAttribute("aria-expanded", "false");
        }
        if (x.p) info.createSpan({ cls: "db-entry-project", text: x.p });
        if (this.plugin.settings.showCategories) {
          const visibility = select(
            info,
            ["Personal", "Work"],
            Number(x.share),
            "Change entry category",
            async (i) => {
              if ((i === 1) === x.share) return;
              await this.plugin.change(x, { ...x, share: i === 1 });
              new Notice(
                i
                  ? "Work · Included in reports"
                  : "Personal · Excluded from reports",
                1400,
              );
            },
          );
          visibility.className = "db-visibility";
          visibility.setAttribute(
            "title",
            x.share
              ? "Work · Included in reports"
              : "Personal · Excluded from reports",
          );
        }
        if (time && !onLine) showTime(info);
        const openLabel =
          this.plugin.settings.moveLink === "popup"
            ? "Show the entry for "
            : "Go to the entry for ";
        if (chain && (x.from || dest)) {
          const days = moveDays(chain);
          const history = body.createDiv({ cls: "db-history" });
          history.hidden = true;
          history.id = "db-history-" + crypto.randomUUID();
          const label = chain.size === 1 ? "1 move" : chain.size + " moves";
          const toggle = button(
            info,
            label,
            () => {
              history.hidden = !history.hidden;
              toggle.setAttribute("aria-expanded", String(!history.hidden));
            },
            "db-move-count" + (chain.size > 2 ? " db-many" : ""),
          );
          toggle.empty();
          setIcon(toggle.createSpan(), "redo-2");
          toggle.createSpan({ text: label });
          toggle.setAttribute("title", "Show move history");
          toggle.setAttribute("aria-expanded", "false");
          toggle.setAttribute("aria-controls", history.id);
          days.forEach((day, i) => {
            if (i) history.createSpan({ text: "→" });
            const text = shortDay(day, x.day);
            if (day === x.day)
              history.createSpan({ cls: "db-history-now", text });
            else
              button(
                history,
                text,
                () => this.openMoved(day, x.id),
                "db-history-day",
              ).setAttribute("title", openLabel + day);
          });
        }
        if (dest)
          button(
            info,
            "→ " + shortDay(dest, x.day),
            () => this.openMoved(dest, x.id),
            "db-next",
          ).setAttribute("title", openLabel + dest);
        if (q)
          button(info, x.day, () => this.navigate(x.day, false), "db-daylink");
        if (!dest) {
          const actions: [string, string, () => void][] = [
            ["Edit", "pencil", () => this.plugin.quick("", x)],
            [
              "Move to another date",
              "calendar-clock",
              () => this.plugin.chooseMove(x),
            ],
            ["Delete", "trash-2", () => this.askDelete(x)],
          ];
          const tools = item.createDiv({ cls: "db-tools" });
          for (const [label, icon, run] of actions)
            button(tools, label, run, "wl-icon", icon);
          const more = button(
            tools,
            "Actions",
            () =>
              showMenu(more, (menu) => {
                for (const [label, icon, run] of actions)
                  menu.addItem((option) =>
                    option
                      .setTitle(label)
                      .setIcon(icon)
                      .setWarning(label === "Delete")
                      .onClick(run),
                  );
              }),
            "wl-icon db-more-actions",
            "ellipsis",
          );
          more.setAttribute("aria-haspopup", "menu");
        }
        if (x === lastCarried)
          button(
            host,
            allCarried ? "Show less" : "Show " + extra.length + " more",
            () => {
              allCarried = !allCarried;
              this.refreshList?.();
            },
            "db-carried-more",
          );
        return item;
      };
      const items = rows.slice(0, shown).map(render);
      const showMore = () => {
        if (rows.length <= shown) return;
        const more = button(
          list,
          "Show more · " + (rows.length - shown),
          () => {
            const start = shown;
            shown += pageSize;
            more.remove();
            rows.slice(start, shown).forEach(render);
            showMore();
          },
          "db-more",
        );
      };
      showMore();
      this.contentEl.scrollTop = scroll;
      const targetItem = items[targetIndex];
      const jumped = !!this.target;
      this.target = undefined;
      targetItem?.addClass("db-target");
      if (targetItem && jumped) {
        targetItem.tabIndex = -1;
        targetItem.focus({ preventScroll: true });
        targetItem.scrollIntoView({
          block: "center",
          inline: "nearest",
          behavior: "instant",
        });
      }
    };
  }
  private askDelete(x: Row) {
    const m = modal(this.app, "Delete entry?", "db-ask-modal");
    noteText(m.contentEl, x.t, this.plugin, this.plugin.journalPath(x.day));
    button(
      row(m.contentEl),
      "Delete",
      async () => {
        await this.plugin.change(x);
        m.close();
      },
      "mod-warning",
    );
    m.open();
  }
  private drawReport(root: Box) {
    const bar = row(root, "db-report-bar"),
      dates = row(root),
      preview = root.createDiv();
    const range = select(
      bar,
      ["Day", "Week", "Month", "Custom range"],
      this.range,
      "Period",
    );
    const edited = () => !!this.draft && this.draft.value !== this.generated;
    const updateProjects = multiFilter(
      this.app,
      bar,
      "Projects",
      this.periodProjects,
      () => projects(this.plugin.rows),
      (p) => p,
      () => changed(),
      () => {
        if (!edited() || this.canLeave()) return true;
        hint.setText(unsaved);
        return false;
      },
    );
    const a = field(dates, "Start date", this.a || this.day, "date"),
      b = field(dates, "End date", this.b || this.day, "date");
    const hint = root.createDiv({ cls: "wl-hint" });
    const unsaved = "Save your edits before changing filters.";
    const refresh = () => {
      this.periodProjects.keep(projects(this.plugin.rows));
      updateProjects();
      if (edited()) {
        hint.setText(unsaved);
        range.selectedIndex = this.range;
        a.value = this.a;
        b.value = this.b;
        return;
      }
      dates.hidden = this.range !== 3;
      const [start, end] =
        this.range === 3 ? [a.value, b.value] : period(this.day, this.range);
      this.a = start;
      this.b = end;
      a.value = start;
      b.value = end;
      this.plugin.drafts.close(this.draft);
      preview.empty();
      if (!start || !end || start > end) {
        this.draft = undefined;
        hint.setText("Choose a valid date range.");
        return;
      }
      this.generated = report(
        this.plugin.rows,
        start,
        end,
        this.periodProjects,
      );
      this.draft = this.plugin.preview(
        preview,
        this.generated,
        start,
        end,
        (text) => {
          this.generated = text;
          hint.setText("Report saved. You can now change the period.");
        },
        [this.side ? "sidebar" : "main", ...projectScope(this.periodProjects)],
      );
      hint.setText(
        "Only work entries are included. Carried tasks use their latest status in the selected period.",
      );
    };
    button(bar, "Regenerate", () => {
      if (edited()) {
        const confirm = modal(
          this.app,
          "Discard your changes to the report?",
          "db-ask-modal",
        );
        button(
          row(confirm.contentEl),
          "Regenerate from journal",
          () => {
            confirm.close();
            this.plugin.drafts.get(this.draft)?.reset();
            this.plugin.drafts.close(this.draft);
            this.draft = undefined;
            refresh();
          },
          "mod-warning",
        );
        confirm.open();
      } else refresh();
    });
    const changed = () => {
      if (edited()) {
        if (!this.canLeave()) {
          refresh();
          return;
        }
        this.plugin.drafts.close(this.draft);
        this.draft = undefined;
      }
      this.range = range.selectedIndex;
      refresh();
    };
    range.onchange = changed;
    onDate(a, changed);
    onDate(b, changed);
    this.refreshList = refresh;
  }
}
