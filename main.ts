import { wikiPicker } from "./wiki";
import { planChange, commitChange, folderName, Mode, Plan } from "./migration";
import { defaults, PreferencesTab, Place, nextDay, include } from "./settings";
import {
  App,
  ItemView,
  Modal,
  Notice,
  Plugin,
  TFile,
  WorkspaceLeaf,
  setIcon,
} from "obsidian";
import {
  Row,
  types,
  linkParts,
  openTask,
  iso,
  clock,
  date,
  plus,
  monday,
  period,
  storageRoot,
  pathFor,
  parseInput,
  read,
  append,
  replace,
  latest,
  moveEntry,
  transfer,
  report,
} from "./core";

const VIEW = "daybrief-journal";
const daily = /(?:^|\/)(\d{4})\/(\d{2})\/(\d{4}-\d{2}-\d{2})\.md$/;
const closed = "<!-- daybrief:closed -->";
const pretty = (s: string) =>
  date(s).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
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
function field(el: Box, label: string, value = "", type = "text") {
  const input = el.createEl("input", {
    type,
    placeholder: label,
    attr: { "aria-label": label },
  });
  input.value = value;
  return input;
}
function check(el: Box, label: string, on: boolean) {
  const l = el.createEl("label", { cls: "wl-check" });
  const c = l.createEl("input", { type: "checkbox" });
  c.checked = on;
  l.createSpan({ text: label });
  return c;
}
function projects(rows: Row[]) {
  return [...new Set(rows.map((x) => x.p).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "ru"),
  );
}
function noteText(el: Box, text: string, app: App, source: string) {
  const parts = linkParts(text);
  const box = el.createDiv({ cls: "db-note" });
  if (parts.length === 1 && !parts[0].href && !parts[0].wiki) {
    box.setText(text);
    return;
  }
  for (const part of parts) {
    if (part.wiki) {
      const target = part.wiki;
      const link = box.createEl("a", {
        text: part.text,
        cls: "db-wiki",
        attr: { title: target, href: "#", "data-href": target },
      });
      link.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        app.workspace.openLinkText(target, source, "tab").catch(fail);
      };
    } else if (part.href)
      box.createEl("a", {
        text: part.text,
        attr: {
          href: part.href,
          title: part.href,
          target: "_blank",
          rel: "noopener noreferrer",
        },
      });
    else box.createSpan({ text: part.text });
  }
}
function modal(app: App, title: string) {
  const m = new Modal(app);
  m.setTitle(title);
  m.contentEl.addClass("wl");
  m.modalEl.addClass("wl-modal");
  return m;
}
export default class DayBrief extends Plugin {
  settings = { ...defaults };
  async saveSettings() {
    await this.saveData(this.settings);
  }
  applyPreferences() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) {
      if (leaf.view instanceof Journal) leaf.view.preferencesChanged();
    }
  }
  rows: Row[] = [];
  finished = new Set<string>();
  private chain: Promise<unknown> = Promise.resolve();
  private timer?: number;
  private live = true;
  async onload() {
    this.live = true;
    this.settings = {
      ...defaults,
      ...((await this.loadData()) as Partial<typeof defaults> | null),
    };
    this.settings.root ??= defaults.root;
    this.addSettingTab(new PreferencesTab(this.app, this));
    this.registerView(VIEW, (l) => new Journal(l, this));
    this.addRibbonIcon("notebook-pen", "DayBrief", () =>
      this.show().catch(fail),
    );
    this.addCommand({
      id: "change-root",
      name: "Сменить корневую папку",
      callback: () => this.chooseRoot(),
    });
    this.addCommand({
      id: "open",
      name: "Открыть журнал",
      callback: () => this.show().catch(fail),
    });
    for (const [place, name] of [
      ["left", "Открыть на левой боковой панели"],
      ["right", "Открыть на правой боковой панели"],
      ["tab", "Открыть в центральной вкладке"],
    ] as const) {
      this.addCommand({
        id: "open-" + place,
        name,
        callback: () => this.show(false, place).catch(fail),
      });
    }
    this.addCommand({
      id: "quick",
      name: "Быстрая запись",
      callback: () => this.quick(),
    });
    this.addCommand({
      id: "finish",
      name: "Завершить рабочий день",
      callback: () => this.finish(iso()).catch(fail),
    });
    this.addCommand({
      id: "report",
      name: "Подготовить отчёт",
      callback: () => this.show(true).catch(fail),
    });
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor) => {
        const text = editor.getSelection();
        if (text)
          menu.addItem((i) =>
            i
              .setTitle("Добавить в DayBrief")
              .setIcon("notebook-pen")
              .onClick(() => this.quick(text)),
          );
      }),
    );
    const vault = this.app.vault;
    const changed = (f: { path: string }, old = "") => {
      if (!daily.test(f.path) && !daily.test(old)) return;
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
    this.live = false;
    window.clearTimeout(this.timer);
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
        if (!target) throw Error("Не удалось открыть панель");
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
      if (md.includes(closed) || md.includes("<!-- worklog:closed -->"))
        done.add(match[3]);
    }
    this.rows = rows;
    this.finished = done;
  }
  refresh(write?: () => Promise<void>) {
    const op = this.chain.then(async () => {
      if (write) await write();
      await this.scan();
      if (this.live)
        this.app.workspace.getLeavesOfType(VIEW).forEach((l) => {
          if (l.view instanceof Journal) l.view.update();
        });
    });
    this.chain = op.catch(() => {});
    return op;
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
        if (
          md.trim() &&
          md.trim() !== "# " + day &&
          !md.includes("<!-- wl:") &&
          !md.includes(closed)
        )
          throw Error(
            "По этому пути уже есть другая заметка. Выберите отдельную папку DayBrief.",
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
    return this.refresh(() => this.patch(x.day, (md) => replace(md, x, next)));
  }
  quick(text = "", x?: Row) {
    const m = modal(
      this.app,
      x ? "Изменить запись · " + x.day : "Быстрая запись · " + pretty(iso()),
    );
    const input = this.capture(
      m.contentEl,
      x?.day || iso(),
      () => m.close(),
      x,
      text,
    );
    m.open();
    input.focus();
  }
  readonly captureUpdates = new WeakMap<HTMLTextAreaElement, () => void>();
  capture(
    root: Box,
    day: string,
    after: (work: boolean) => void,
    x?: Row,
    text = "",
    compact = false,
  ) {
    const form = root.createDiv({ cls: "wl-capture" });
    const input = form.createEl("textarea", {
      cls: "wl-entry",
      attr: {
        rows: "1",
        "aria-label": "Текст записи",
        title: "Shift+Enter – новая строка · Enter – сохранить",
      },
    });
    input.value = x?.t ?? text.replace(/\r\n?/g, "\n");
    const suggest = wikiPicker(
      this.app,
      form,
      input,
      () => this.journalPath(day),
      sync,
    );
    const bar = row(form, "wl-controls");
    const kind = select(
      bar,
      types,
      x?.k ?? Number(this.settings.kind),
      "Тип записи",
      (i) => {
        chosen = i;
        input.value = input.value.replace(/^([+!@?>])\s+/, "");
        sync();
        input.focus();
      },
    );
    const project = field(bar, "+ Проект", x?.p ?? this.settings.project);
    project.addClass("wl-project");
    const list = form.createEl("datalist");
    list.id = "wl-" + crypto.randomUUID();
    project.setAttribute("list", list.id);
    const fill = () => {
      list.empty();
      projects(this.rows).forEach((t) => list.createEl("option", { value: t }));
    };
    project.onfocus = fill;
    const group = bar.createDiv({
      cls: "db-category",
      attr: { role: "group", "aria-label": "Категория записи" },
    });
    const prefs = this.settings;
    group.hidden = !prefs.showCategories;
    let chosen = kind.selectedIndex;
    let manual = x?.share;
    let work = false;
    const options = ["Личное", "Рабочее"].map((name, i) => {
      const b = button(group, name, () => {
        manual = i === 1;
        sync();
      });
      b.setAttribute(
        "title",
        i ? "Рабочее · включить в отчёт" : "Личное · исключить из отчёта",
      );
      return b;
    });
    function sync() {
      input.rows = Math.min(8, input.value.split("\n").length);
      const k = parseInput(input.value, chosen, project.value).k;
      kind.selectedIndex = k;
      group.hidden = !prefs.showCategories;
      bar.setAttribute("data-categories", String(prefs.showCategories));
      work = manual ?? include(prefs, k);
      options.forEach((b, i) =>
        b.setAttribute("aria-pressed", String(work === (i === 1))),
      );
      kind.className = "wl-status wl-k" + k;
      input.placeholder = [
        "Что удалось сделать?",
        "Что запланировано?",
        "Над чем работаешь?",
        "Что мешает?",
        "О чём договорились?",
        "Что важно запомнить?",
      ][k];
    }
    this.captureUpdates.set(input, sync);
    sync();
    const save = button(
      compact ? form : bar,
      x ? "Сохранить" : "Записать ↵",
      async () => {
        const parsed = parseInput(
          input.value,
          kind.selectedIndex,
          project.value,
        );
        if (!parsed.t) {
          input.focus();
          return;
        }
        const item: Row = {
          ...parsed,
          id: x?.id ?? crypto.randomUUID(),
          time: x?.time ?? clock(),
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
          input.value = "";
          chosen = Number(prefs.kind);
          manual = undefined;
          sync();
          after(work);
          if (!compact) new Notice("DayBrief · Запись сохранена", 1400);
        } finally {
          input.readOnly = false;
          input.focus();
        }
      },
      "mod-cta wl-push",
      compact ? "corner-down-left" : "",
    );
    if (compact) save.addClass("wl-submit");
    for (const f of [input, project])
      f.onkeydown = (e) => {
        if (f === input && suggest(e)) return;
        if (
          e.key === "Enter" &&
          !e.isComposing &&
          !(f === input && e.shiftKey)
        ) {
          e.preventDefault();
          save.click();
        }
      };
    if (this.settings.hints) {
      const hint = form.createDiv({
        cls: "wl-hint",
        text: "+ план   ·   > в работе   ·   ! блокер   ·   @ встреча   ·   ? заметка   ·   #проект   ·   [[ заметка   ·   Shift+Enter – новая строка",
      });
      if (compact) {
        hint.hidden = true;
        button(
          bar,
          "Сокращения",
          () => {
            hint.hidden = !hint.hidden;
            input.focus();
          },
          "wl-icon wl-help",
          "circle-help",
        );
      }
    }
    return input;
  }
  preview(
    root: Box,
    body: string,
    a: string,
    b: string,
    saved?: (text: string) => void,
  ) {
    const area = root.createEl("textarea", {
      cls: "wl-draft",
      attr: {
        "aria-label": "Текст отчёта",
        placeholder: "Нет записей с отметкой «В отчёт».",
      },
    });
    area.value = body;
    const actions = row(root);
    button(actions, "Копировать", async () => {
      if (!area.value.trim()) return;
      try {
        await navigator.clipboard.writeText(area.value);
        new Notice("Отчёт скопирован");
      } catch {
        area.focus();
        area.select();
        new Notice("Скопируйте выделенный текст вручную");
      }
    });
    button(actions, "Сохранить в Markdown", async () => {
      if (!area.value.trim()) return;
      if (this.changing) throw Error("Дождитесь завершения смены папки.");
      const dir = storageRoot(this.settings.root) + "Reports";
      await this.folder(dir);
      const base = dir + "/" + a + (a === b ? "" : " – " + b);
      let path = base + ".md",
        n = 2;
      while (this.app.vault.getAbstractFileByPath(path))
        path = base + " (" + n++ + ").md";
      const snapshot = area.value;
      await this.app.vault.create(path, snapshot);
      saved?.(snapshot);
      new Notice("Сохранено · " + path);
    });
    return area;
  }
  async moveOne(x: Row, dest: string) {
    if (this.changing) throw Error("Дождитесь завершения смены папки.");
    await this.refresh(async () => {
      await this.scan();
      const copy = moveEntry(this.rows, x, dest);
      await this.patch(dest, (md) => {
        const updated = append(md, [copy]);
        if (updated === md) throw Error("Запись уже есть в выбранном файле.");
        return updated;
      });
    });
  }
  chooseMove(x: Row) {
    const m = modal(this.app, "Перенести запись"),
      el = m.contentEl;
    m.modalEl.addClass("db-move-modal");
    el.createDiv({
      cls: "wl-muted",
      text: [pretty(x.day), types[x.k], x.p].filter(Boolean).join(" · "),
    });
    const preview = el.createDiv({ cls: "db-move-preview" });
    noteText(preview, x.t, this.app, this.journalPath(x.day));
    const fieldLabel = el.createEl("label", { cls: "db-destination" });
    fieldLabel.createSpan({ text: "Новая дата" });
    const today = iso();
    const target = field(
      fieldLabel,
      "Дата переноса",
      x.day < today ? today : nextDay(x.day, this.settings.skipWeekend),
      "date",
    );
    const quick = row(el, "db-move-dates");
    const hint = el.createDiv({ cls: "wl-hint" });
    const actions = row(el, "db-move-actions");
    const cancel = button(actions, "Отмена", () => m.close(), "wl-push");
    const apply = button(
      actions,
      "Перенести",
      async () => {
        const dest = target.value;
        cancel.disabled = true;
        try {
          await this.moveOne(x, dest);
          m.close();
          new Notice("Запись перенесена на " + pretty(dest));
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
        hint.setText(
          "В журнале за исходную дату останется ссылка на перенесённую запись.",
        );
      } catch (e) {
        apply.disabled = true;
        hint.setText(e instanceof Error ? e.message : String(e));
      }
    };
    const dates = [
      ["Сегодня", today],
      ["Завтра", plus(today, 1)],
      ["В понедельник", plus(monday(today), 7)],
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
    const m = modal(this.app, "Завершить рабочий день · " + pretty(day)),
      el = m.contentEl;
    const rows = this.rows.filter((x) => x.day === day),
      current = new Set(latest(this.rows));
    const tasks = rows.filter((x) => openTask(x.k) && current.has(x));
    const done = rows.filter((x) => x.k === 0);
    el.createEl("h4", { text: "Готово · " + done.length });
    for (const x of done)
      noteText(
        el,
        "✓ " + (x.p ? x.p + " · " : "") + x.t,
        this.app,
        this.journalPath(x.day),
      );
    el.createEl("h4", { text: "Перенести на следующий день" });
    const choices = tasks.map((x) => ({
      x,
      c: check(el, types[x.k] + " · " + (x.p ? x.p + " · " : "") + x.t, true),
    }));
    if (!choices.length)
      el.createDiv({ cls: "wl-muted", text: "Нет открытых дел для переноса." });
    const target = field(
      el,
      "Дата переноса",
      nextDay(day, this.settings.skipWeekend),
      "date",
    );
    target.min = plus(day, 1);
    target.hidden = !choices.length;
    el.createEl("h4", { text: "Отчёт за день" });
    this.preview(el, report(rows, day, day), day, day);
    el.createDiv({
      cls: "wl-hint",
      text: "Отчёт можно сохранить отдельно. Исходные записи останутся в журнале. Неотмеченные дела останутся на этой дате.",
    });
    button(
      el,
      "Завершить день",
      async () => {
        const chosen = choices.filter((o) => o.c.checked).map((o) => o.x),
          dest = target.value;
        if (chosen.length && (!dest || dest <= day || !target.validity.valid))
          throw Error("Выберите дату после " + day);
        let count = 0;
        await this.refresh(async () => {
          await this.scan();
          if (
            this.rows.some(
              (x) => x.day === dest && chosen.some((y) => y.id === x.id),
            )
          )
            throw Error(
              "Одно из выбранных дел уже было на этой дате. Выберите другую дату или снимите отметку с этого дела.",
            );
          const copies = transfer(this.rows, chosen, dest);
          if (copies.length !== chosen.length)
            throw Error(
              "Список дел изменился. Откройте завершение дня заново.",
            );
          if (copies.length) await this.patch(dest, (md) => append(md, copies));
          count = copies.length;
          await this.patch(day, (md) =>
            md.includes(closed) || md.includes("<!-- worklog:closed -->")
              ? md
              : md + "\n" + closed + "\n",
          );
        });
        m.close();
        new Notice("День завершён · Перенесено дел: " + count);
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
  private project = "";
  private periodProject = "";
  private target?: { day: string; id: string };
  private categoryFilter = 0;
  private status = 0;
  private query = "";
  private body?: Box;
  private calendar?: Box;
  private heading?: Box;
  private captureInput?: HTMLTextAreaElement;
  private refreshList?: () => void;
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
  private side = false;
  private calendarOpen = false;
  hasDraft() {
    return (
      !!this.captureInput?.value.trim() ||
      (!!this.draft && this.draft.value !== this.generated)
    );
  }
  focusEntry() {
    this.captureInput?.focus();
  }
  preferencesChanged() {
    if (!this.summary) this.range = Number(this.plugin.settings.range);
    if (!this.plugin.settings.showCategories) this.categoryFilter = 0;
    if (this.summary) return;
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
  private jump(day: string, id: string) {
    const entry = this.plugin.rows.find((x) => x.day === day && x.id === id);
    if (!entry) {
      new Notice(
        "Не удалось найти запись за " +
          day +
          ". Возможно, её удалили или переместили.",
      );
      return;
    }
    if (this.hasDraft()) {
      new Notice("Сначала сохраните запись или очистите поле");
      return;
    }
    if (this.status && this.status !== entry.k + 1) this.status = 0;
    if (this.project && this.project !== entry.p) this.project = "";
    if (this.categoryFilter && this.categoryFilter !== (entry.share ? 2 : 1))
      this.categoryFilter = 0;
    this.target = { day, id };
    this.navigate(day, false);
  }
  navigate(day: string, summary: boolean) {
    if (this.captureInput?.value.trim()) {
      new Notice("Сначала сохраните запись или очистите поле");
      return;
    }
    if (this.draft && this.draft.value !== this.generated) {
      const m = modal(this.app, "В отчёте есть правки");
      m.contentEl.createDiv({
        text: "Перед переходом можно вернуться и сохранить текст в Markdown.",
      });
      button(row(m.contentEl), "Перейти без сохранения", () => {
        m.close();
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
        "Предыдущий день",
        () => this.navigate(plus(this.day, -1), this.summary),
        "wl-icon",
        "chevron-left",
      );
      this.heading = button(
        top,
        "Показать или скрыть календарь",
        () => {
          this.calendarOpen = !this.calendarOpen;
          line.hidden = this.calendar!.hidden = !this.calendarOpen;
        },
        "db-date",
      );
      button(
        top,
        "Следующий день",
        () => this.navigate(plus(this.day, 1), this.summary),
        "wl-icon",
        "chevron-right",
      );
      button(
        top,
        this.summary ? "Журнал" : "Отчёт",
        () => this.navigate(this.day, !this.summary),
        "wl-push db-switch",
      );
    } else {
      const logo = top.createSpan({ cls: "wl-logo" });
      setIcon(logo, "check");
      this.heading = top.createEl("h2");
    }
    button(
      top,
      inSide ? "Открыть во вкладке" : "Открыть на боковой панели",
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
        "Журнал",
        () => this.navigate(this.day, false),
        this.summary ? "" : "wl-active",
      );
      button(
        tabs,
        "Отчёт",
        () => this.navigate(this.day, true),
        this.summary ? "wl-active" : "",
      );
    }
    const line = inSide ? row(root) : row(top, "db-week-nav");
    button(
      line,
      "Назад на неделю",
      () => this.navigate(plus(this.day, -7), this.summary),
      "wl-push",
      "chevron-left",
    );
    button(line, "Сегодня", () => this.navigate(iso(), this.summary));
    button(
      line,
      "Вперёд на неделю",
      () => this.navigate(plus(this.day, 7), this.summary),
      "",
      "chevron-right",
    );
    const d = field(line, "Перейти к дате", this.day, "date");
    d.onchange = () => {
      if (d.value) this.navigate(d.value, this.summary);
      d.value = this.day;
    };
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
      ? date(selected).toLocaleDateString("ru-RU", {
          day: "numeric",
          month: "short",
          ...(selected.slice(0, 4) !== iso().slice(0, 4)
            ? { year: "numeric" as const }
            : {}),
        })
      : pretty(selected);
    this.heading.setText(
      (selected === iso() ? "Сегодня, " : "") +
        label +
        (this.plugin.finished.has(selected) ? " ✓" : "") +
        (this.side ? " ▾" : ""),
    );
    this.calendar.empty();
    const start = monday(selected);
    for (let i = 0; i < 7; i++) {
      const day = plus(start, i);
      const b = button(
        this.calendar,
        pretty(day),
        () => this.navigate(day, this.summary),
        day === selected ? "wl-selected" : "",
      );
      b.empty();
      b.createSpan({ text: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"][i] });
      b.createEl("strong", { text: String(date(day).getDate()) });
      const dots = b.createDiv({ cls: "wl-dots" });
      for (const k of new Set(
        this.plugin.rows.filter((x) => x.day === day).map((x) => x.k),
      ))
        dots.createSpan({ cls: "wl-k" + k });
    }
    this.refreshList?.();
  }
  private drawDay(root: Box) {
    this.captureInput = this.plugin.capture(
      root,
      this.day,
      (work) => {
        if (this.categoryFilter && this.categoryFilter !== (work ? 2 : 1))
          new Notice("Запись сохранена и скрыта фильтром категории");
        const p =
          this.body?.querySelector<HTMLInputElement>(".wl-project")?.value ||
          "";
        this.query = "";
        this.status = 0;
        this.project = "";
        this.draw();
        this.captureInput?.focus();
        const field = this.body?.querySelector<HTMLInputElement>(".wl-project");
        if (field) field.value = p;
      },
      undefined,
      "",
      this.side,
    );
    const bar = row(root, "db-actions");
    const count = bar.createEl("strong");
    const filters = this.side
      ? row(root, "db-filters")
      : row(bar, "db-filters");
    const search = field(
      this.side ? filters : bar,
      "Поиск по всем дням",
      this.query,
      "search",
    );
    search.addClass("wl-push");
    if (this.side) {
      filters.hidden = !(
        this.status ||
        this.project ||
        this.query ||
        this.categoryFilter
      );
      button(
        bar,
        "Поиск и фильтры",
        () => {
          filters.hidden = !filters.hidden;
          if (!filters.hidden) search.focus();
        },
        "wl-push wl-icon",
        "search",
      );
    }
    const categories = select(
      filters,
      ["Все записи", "Личные", "Рабочие"],
      this.categoryFilter,
      "Категория записей",
      (i) => {
        this.categoryFilter = i;
        this.refreshList?.();
      },
    );
    categories.addClass("db-category-filter");
    categories.hidden = !this.plugin.settings.showCategories;
    const filter = select(
      filters,
      ["Все статусы", ...types],
      this.status,
      "Статус",
      (i) => {
        this.status = i;
        this.refreshList?.();
      },
    );
    const project = select(filters, [], 0, "Проект");
    const list = root.createDiv({ cls: "wl-list" });
    const bottom = this.side ? bar : row(root);
    button(
      bottom,
      "Открыть Markdown",
      async () => {
        const f = this.app.vault.getAbstractFileByPath(
          this.plugin.journalPath(this.day),
        );
        if (f instanceof TFile)
          await this.app.workspace.getLeaf("tab").openFile(f);
        else new Notice("Добавьте первую запись за этот день");
      },
      this.side ? "wl-icon" : "",
      this.side ? "file-text" : "",
    );
    const finish = button(
      bottom,
      "Завершить рабочий день",
      () => this.plugin.finish(this.day),
      this.side ? "db-finish" : "mod-cta wl-push",
    );
    if (this.side) finish.setText("Завершить день");
    search.oninput = () => {
      this.query = search.value;
      this.refreshList?.();
    };
    this.refreshList = () => {
      categories.hidden = !this.plugin.settings.showCategories;
      categories.selectedIndex = this.categoryFilter;
      const all = this.plugin.rows,
        ps = ["", ...projects(all)];
      if (!ps.includes(this.project)) this.project = "";
      project.empty();
      ps.forEach((p, i) =>
        project.createEl("option", { text: i ? p : "Все проекты" }),
      );
      project.selectedIndex = ps.indexOf(this.project);
      project.onchange = () => {
        this.project = ps[project.selectedIndex];
        this.refreshList?.();
      };
      const q = this.query.trim().toLowerCase();
      const rows = all
        .filter(
          (x) =>
            (q
              ? (x.t + " " + x.p).toLowerCase().replace(/\s+/g, " ").includes(q)
              : x.day === this.day) &&
            (!this.categoryFilter || x.share === (this.categoryFilter === 2)) &&
            (!this.status || x.k === this.status - 1) &&
            (!this.project || x.p === this.project),
        )
        .sort((x, y) => (y.day + y.time).localeCompare(x.day + x.time));
      count.setText(
        (this.categoryFilter
          ? ["", "Личные", "Рабочие"][this.categoryFilter]
          : q || this.status || this.project
            ? "Найдено"
            : "Записи") +
          " · " +
          rows.length,
      );
      list.empty();
      if (!rows.length)
        list.createDiv({
          cls: "wl-empty",
          text:
            q || this.categoryFilter || filter.selectedIndex || this.project
              ? "Нет совпадений"
              : "Запиши первый результат дня",
        });
      const next = new Map<string, string>();
      for (const x of all) if (x.from) next.set(x.id + x.from, x.day);
      let targetItem: HTMLElement | undefined;
      for (const x of rows) {
        const item = row(list, "wl-item"),
          dest = next.get(x.id + x.day);
        if (this.target?.id === x.id && this.target.day === x.day)
          targetItem = item;

        const kind = select(item, types, x.k, "Изменить статус", async (k) => {
          await this.plugin.change(x, { ...x, k });
        });
        kind.className = "wl-status wl-k" + x.k;
        kind.disabled = !!dest;
        const body = item.createDiv({ cls: "wl-text" });
        noteText(body, x.t, this.app, this.plugin.journalPath(x.day));
        const info = item.createDiv({ cls: "wl-muted db-info" });
        if (q)
          button(info, x.day, () => this.navigate(x.day, false), "db-daylink");
        if (x.p) info.createSpan({ text: x.p });
        const from = x.from;
        if (from) {
          const back = button(
            info,
            "↪ Из " + from,
            () => this.jump(from, x.id),
            "db-from",
          );
          back.setAttribute("title", "Перейти к исходной записи за " + from);
        }
        const visibility = select(
          info,
          ["Личное", "Рабочее"],
          Number(x.share),
          "Изменить категорию записи",
          async (i) => {
            if ((i === 1) === x.share) return;
            await this.plugin.change(x, { ...x, share: i === 1 });
            new Notice(
              i
                ? "Рабочее · включено в отчёты"
                : "Личное · исключено из отчётов",
              1400,
            );
          },
        );
        visibility.hidden = !this.plugin.settings.showCategories;
        info.hidden = visibility.hidden && !q && !x.p && !from && !dest;
        visibility.className =
          "db-visibility " + (x.share ? "db-work" : "db-private");
        visibility.setAttribute(
          "title",
          x.share ? "Рабочее · входит в отчёт" : "Личное · не входит в отчёт",
        );
        const tools = item.createDiv({ cls: "db-tools" });
        const actions = tools.createDiv({ cls: "db-edit" });
        if (!dest) {
          button(
            actions,
            "Изменить",
            () => this.plugin.quick("", x),
            "wl-icon",
            "pencil",
          );
          button(
            actions,
            "Перенести на другую дату",
            () => this.plugin.chooseMove(x),
            "wl-icon",
            "calendar-clock",
          );
          button(
            actions,
            "Удалить",
            () => {
              const m = modal(this.app, "Удалить запись?");
              noteText(
                m.contentEl,
                x.t,
                this.app,
                this.plugin.journalPath(x.day),
              );
              button(
                row(m.contentEl),
                "Удалить",
                async () => {
                  await this.plugin.change(x);
                  m.close();
                },
                "mod-warning",
              );
              m.open();
            },
            "wl-icon",
            "trash-2",
          );
        }
        if (!x.from)
          tools.createSpan({
            cls: "wl-time",
            text: x.time,
            attr: { title: "Время записи" },
          });
        if (dest)
          button(info, "→ " + dest, () => this.jump(dest, x.id), "db-next");
      }
      this.target = undefined;
      if (targetItem) {
        targetItem.tabIndex = -1;
        targetItem.addClass("db-target");
        targetItem.focus({ preventScroll: true });
        targetItem.scrollIntoView({
          block: "center",
          inline: "nearest",
          behavior: "instant",
        });
      }
    };
  }
  private drawReport(root: Box) {
    const bar = row(root),
      dates = row(root),
      preview = root.createDiv();
    const range = select(
      bar,
      ["День", "Неделя", "Месяц", "Свой период"],
      this.range,
      "Период",
    );
    const project = select(bar, [], 0, "Проект");
    const a = field(dates, "Начало периода", this.a || this.day, "date"),
      b = field(dates, "Конец периода", this.b || this.day, "date");
    const hint = root.createDiv({ cls: "wl-hint" });
    const refresh = () => {
      const ps = ["", ...projects(this.plugin.rows)];
      project.empty();
      ps.forEach((p, i) =>
        project.createEl("option", { text: i ? p : "Все проекты" }),
      );
      if (!ps.includes(this.periodProject)) this.periodProject = "";
      project.selectedIndex = Math.max(0, ps.indexOf(this.periodProject));
      if (this.draft && this.draft.value !== this.generated) {
        hint.setText(
          "Текст изменён вручную. Сохраните отчёт перед сменой фильтров.",
        );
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
      preview.empty();
      if (!start || !end || start > end) {
        this.draft = undefined;
        hint.setText("Укажите корректный период.");
        return;
      }
      this.generated = report(this.plugin.rows, start, end, this.periodProject);
      this.draft = this.plugin.preview(
        preview,
        this.generated,
        start,
        end,
        (text) => {
          this.generated = text;
          hint.setText("Отчёт сохранён. Можно сменить период.");
        },
      );
      hint.setText(
        "Включены только отмеченные записи. Для перенесённых дел учитывается последний статус за период.",
      );
    };
    button(bar, "Пересобрать", () => {
      if (this.draft && this.draft.value !== this.generated) {
        const confirm = modal(this.app, "Сбросить ручные правки отчёта?");
        button(
          row(confirm.contentEl),
          "Пересобрать из журнала",
          () => {
            confirm.close();
            this.draft = undefined;
            refresh();
          },
          "mod-warning",
        );
        confirm.open();
      } else refresh();
    });
    const changed = () => {
      if (this.draft && this.draft.value !== this.generated) {
        refresh();
        return;
      }
      this.range = range.selectedIndex;
      this.periodProject = project.selectedIndex > 0 ? project.value : "";
      refresh();
    };
    range.onchange = project.onchange = a.onchange = b.onchange = changed;
    this.refreshList = refresh;
  }
}
