const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
let dialog;
const platform = { isMobile: false };
class MockElement {
  constructor() {
    this.children = [];
    this.value = "";
    this.validity = { valid: true };
  }
  get ownerDocument() {
    return { activeElement: null };
  }
  contains(e) {
    return this.all().includes(e);
  }
  addEventListener(name, fn) {
    this["listener" + name] = fn;
  }
  isConnected = true;
  remove() {
    this.removed = true;
  }
  replaceChildren(...items) {
    this.children = items;
  }
  cloneNode() {
    return this;
  }
  createEl(tag, opt = {}) {
    const el = new MockElement();
    Object.assign(el, opt, { tag, textContent: opt.text });
    this.children.push(el);
    return el;
  }
  createDiv(opt) {
    return this.createEl("div", opt);
  }
  createSpan(opt) {
    return this.createEl("span", opt);
  }
  setText(t) {
    this.textContent = t;
  }
  addClass() {}
  focus() {
    this.focused = true;
  }
  getBoundingClientRect() {
    return { left: 0, bottom: 0 };
  }
  scrollIntoView(o) {
    this.scrolled = o.block;
  }
  empty() {
    this.children = [];
  }
  setAttribute(k, v) {
    this.attr ??= {};
    this.attr[k] = v;
  }
  all() {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
  closest() {
    return null;
  }
  querySelectorAll(s) {
    if (s === "input.task-list-item-checkbox")
      return this.all().filter((e) => e.cls === "task-list-item-checkbox");
    return this.all().filter((e) => e.tag === s);
  }
  querySelector(s) {
    if (s === "code") return this.all().find((c) => c.tag === s);
    return this.all().find((c) => c.cls === s.slice(1));
  }
  btn(t) {
    return this.all().find(
      (c) =>
        c.tag === "button" &&
        (c.icon ? c.attr?.["aria-label"] : c.textContent) === t,
    );
  }
}
class Modal {
  constructor() {
    this.containerEl = new MockElement();
    this.containerEl.setCssProps = (props) => (this.props = props);
    this.containerEl.win = { visualViewport: new EventTarget() };
    this.modalEl = new MockElement();
    this.contentEl = new MockElement();
  }
  setTitle() {}
  open() {
    dialog = this.contentEl;
    dialog.modal = this;
  }
  close() {
    this.onClose?.();
    dialog = null;
  }
}
let saved;
const notices = [];
class Notice {
  messageEl = new MockElement();
  constructor(text) {
    this.text = text;
    notices.push(this);
  }
  hide() {}
}

class Menu {
  items = [];
  setUseNativeMenu() {
    return this;
  }
  addItem(build) {
    const item = {};
    for (const key of ["Title", "Icon", "Checked", "Warning"])
      item["set" + key] = (value) => {
        item[key.toLowerCase()] = value;
        return item;
      };
    item.onClick = (run) => {
      item.run = run;
      return item;
    };
    build(item);
    this.items.push(item);
    return this;
  }
  onHide() {}
  showAtPosition() {
    Menu.last = this;
  }
  names() {
    return this.items.map(
      (i) => i.title.children?.at(-1).textContent ?? i.title,
    );
  }
}
class AbstractInputSuggest {
  constructor(app, input) {
    input.suggest = this;
  }
  close() {}
}
class PluginSettingTab {
  update() {}
  refreshDomState() {}
  constructor(app, plugin) {
    this.plugin = plugin;
  }
  async setControlValue(k, v) {
    this.plugin.settings[k] = v;
    await this.plugin.saveSettings();
  }
}
class MockPlugin {
  registerDomEvent() {}
  set app(a) {
    this._app = a;
    const local = new Map();
    a.loadLocalStorage ??= (k) => local.get(k);
    a.saveLocalStorage ??= (k, v) => local.set(k, structuredClone(v));
  }
  get app() {
    return this._app;
  }
  addSettingTab(tab) {
    this.tab = tab;
  }
  loadData() {
    return saved;
  }
  saveData(data) {
    saved = { ...data };
  }
  registerView(id, f) {
    this.factory = f;
  }
  registerEvent() {}
  addRibbonIcon() {}
  addCommand() {}
}
class ItemView {
  registerEvent() {}
  constructor(leaf) {
    this.leaf = leaf;
    this.app = leaf.app;
    this.contentEl = new MockElement();
  }
  registerInterval() {}
}
class TFile {
  constructor(path, data) {
    this.path = path;
    this.data = data;
  }
}
const files = new Map(),
  folders = new Set(),
  errors = [];
const vault = {
  on() {},
  getAbstractFileByPath: (path) => files.get(path) || folders.has(path),
  createFolder: (path) => folders.add(path),
  create(path, md) {
    assert(!files.has(path));
    files.set(path, new TFile(path, md));
  },
  process(f, fn) {
    f.data = fn(f.data);
  },
  getAllFolders: () => [],
  getMarkdownFiles: () => [...files.values()],
  cachedRead: (f) => f.data,
};
const leaves = [];
const workspace = {
  getLeavesOfType: (type) => (type === "daybrief-journal" ? leaves : []),
  on() {},
  onLayoutReady: (fn) => fn(),
};
const moduleMock = {};
const clipboard = {
  writeText: async (text) => {
    clipboard.text = text;
  },
};
vm.runInNewContext(fs.readFileSync("main.js", "utf8"), {
  module: moduleMock,
  navigator: { clipboard },
  Event,
  createDiv: () => new MockElement(),
  createFragment: () => new MockElement(),
  require: () => ({
    moment: { utc: () => require("moment").utc([2026, 11, 25, 13, 45, 9]) },
    Component: class {
      load() {}
      unload() {}
    },
    MarkdownRenderer: {
      render(app, text, el) {
        el.setText(text);
        for (const block of text.matchAll(/^```[^\n]*\n([\s\S]*?)^```$/gm)) {
          const pre = el.createEl("pre");
          pre.createEl("button", { cls: "copy-code-button", text: "Copy" });
          pre.createEl("code", { text: block[1] });
        }
        for (const task of text.matchAll(/^ *- \[([ xX])\] /gm)) {
          const check = el.createEl("input", {
            type: "checkbox",
            cls: "task-list-item-checkbox",
          });
          check.checked = task[1] !== " ";
        }
      },
    },
    PluginSettingTab,
    AbstractInputSuggest,
    Menu,
    Modal,
    Platform: platform,
    ItemView,
    TFile,
    Plugin: MockPlugin,
    Notice,
    setIcon(el, icon) {
      el.icon = icon;
    },
  }),
  URL,
  crypto: require("node:crypto"),
  activeDocument: {},
  window: { setInterval() {}, setTimeout, clearTimeout },
  console: { error: (...e) => errors.push(e) },
});
test("Собранный плагин · ввод, отчёт, завершение дня, повтор и чтение после перезапуска", async () => {
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  await p.refresh();
  const view = p.factory({ app: p.app, getRoot: () => workspace.rootSplit });
  leaves.push({ view });
  await view.onOpen();
  for (const value of [
    "Согласовал #CRM",
    "+ Сделать #CRM",
    "! Нет прав",
    "? Личное",
    "@ Встреча",
  ]) {
    p.quick();
    const input = dialog.all().find((c) => c.tag === "textarea");
    input.value = value;
    input.oninput();
    await dialog.btn("Log ↵").onclick();
    assert.equal(dialog, null);
  }
  assert.equal(p.rows.length, 5);
  const day = p.rows[0].day;
  await view.contentEl.btn("End workday").onclick();
  const draft = dialog.all().find((c) => c.tag === "textarea");
  assert.match(draft.value, /Согласовал/);
  assert.doesNotMatch(draft.value, /Личное|Встреча/);
  await dialog.btn("Save as Markdown").onclick();
  await dialog.btn("End day").onclick();
  assert.equal(p.rows.length, 7);
  assert(p.finished.has(day));
  await p.finish(day);
  await dialog.btn("End day").onclick();
  assert.equal(p.rows.length, 7);
  assert.equal(files.size, 3);
  const copy = new moduleMock.exports.default();
  copy.app = p.app;
  await copy.refresh();
  assert.equal(copy.rows.length, 7);
  assert.equal(copy.rows.filter((x) => x.from).length, 2);
  view.navigate(day, true);
  assert(view.contentEl.btn("Copy"));
  assert.deepEqual(errors, []);
});
test("Настройки, повторное открытие и синхронизация трёх панелей", async () => {
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  const make = (root) => {
    const leaf = {
      app: p.app,
      getRoot: () => root,
      async setViewState(s) {
        assert.equal(s.type, "daybrief-journal");
        this.view = p.factory(this);
        leaves.push(this);
        await this.view.onOpen();
      },
    };
    return leaf;
  };
  Object.assign(workspace, {
    leftSplit: {
      expand() {
        this.open = true;
      },
    },
    rightSplit: {
      expand() {
        this.open = true;
      },
    },
    rootSplit: {},
    getLeftLeaf() {
      return make(this.leftSplit);
    },
    getRightLeaf() {
      return make(this.rightSplit);
    },
    getLeaf() {
      return make(this.rootSplit);
    },
    revealLeaf(l) {
      this.active = l;
    },
  });
  await p.onload();
  await p.refresh();
  assert.equal(
    p.tab.getSettingDefinitions().flatMap((g) => g.items).length,
    26,
  );
  const groups = p.tab.getSettingDefinitions();
  assert.equal(
    groups.map((g) => g.heading).join("|"),
    "Storage|Journal|New entries|Reports|Formatting|Drafts|End of day",
  );
  for (const group of groups)
    for (const item of group.items) {
      const { name, desc, control } = item;
      assert.doesNotMatch(JSON.stringify({ name, desc, control }), /[а-яё]/i);
      if (control?.key === "kind")
        assert.equal(
          Object.values(control.options).join("|"),
          "Done|Planned|In progress|Blocker|Meeting|Note",
        );
    }
  for (const [k, v] of Object.entries({
    place: "right",
    kind: "5",
    project: "Demo",
    range: "2",
    hints: false,
  }))
    await p.tab.setControlValue(k, v);
  groups
    .flatMap((g) => g.items)
    .find((i) => i.name === "Days to skip")
    .action();
  await dialog.btn("Sat + Sun").onclick();
  await dialog.btn("Save").onclick();
  await Promise.all([p.show(), p.show()]);
  assert.equal(workspace.active.getRoot(), workspace.rightSplit);
  assert(workspace.rightSplit.open);
  assert.equal(leaves.length, 1);
  await p.show(false, "left");
  assert(workspace.leftSplit.open);
  await p.show(false, "tab");
  assert.equal(leaves.length, 3);
  p.quick();
  const inputs = dialog
    .all()
    .filter((x) => x.tag === "input" || x.tag === "textarea");
  assert.equal(inputs[1].value, "Demo");
  assert.equal(category(dialog), "Personal");
  inputs[0].value = "Проверка настроек";
  await dialog.btn("Log ↵").onclick();
  for (const { view } of leaves)
    assert(
      view.contentEl.all().some((x) => x.textContent === "Проверка настроек"),
    );
  assert([...files.keys()].every((k) => k.startsWith("DayBrief/")));
  await p.finish("2026-12-11");
  assert.equal(dialog.all().find((x) => x.type === "date").value, "2026-12-14");
  const copy = new moduleMock.exports.default();
  copy.app = p.app;
  await copy.onload();
  assert.equal(copy.settings.place, "right");
  assert.equal(copy.settings.project, "Demo");
  assert.deepEqual(errors, []);
});
test("Совместимость со старыми дневниками без копий и потери завершения дня", async () => {
  const path = "Worklog/2020/02/2020-02-01.md";
  vault.create(
    path,
    "- 12:00 · В планах \u2014 Тест <!-- wl:abc-123 report -->\n<!-- worklog:closed -->\n",
  );
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.refresh();
  const old = p.rows.find((x) => x.id === "abc-123");
  assert(old);
  assert(p.finished.has(old.day));
  await p.change(old, { ...old, k: 0 });
  assert.match(files.get(path).data, /Done/);
  assert.equal(files.has(path.replace("Worklog", "DayBrief")), false);
  assert.equal(p.journalPath("2020-02-02"), "DayBrief/2020/02/2020-02-02.md");
});
test("Корневая папка, переключение журнала и пути отчётов", async () => {
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  await p.refresh();
  const old = [...files].map(([path, f]) => [path, f.data]);
  const root = "Работа/Проект А";
  await p.useRoot(await p.prepareRoot(root), "new");
  assert.equal(p.rows.length, 0);
  p.quick("Тест папки");
  await dialog.btn("Log ↵").onclick();
  assert.equal(p.rows.length, 1);
  const day = p.rows[0].day;
  assert(
    files.has(
      root + "/" + day.slice(0, 4) + "/" + day.slice(5, 7) + "/" + day + ".md",
    ),
  );
  const el = new MockElement();
  p.preview(el, "Report", day, day);
  await el.btn("Save as Markdown").onclick();
  assert.equal(files.get(root + "/Reports/" + day + ".md").data, "Report");
  for (const path of ["../x", "/tmp/x", ".obsidian", "My/../Other", "C:\\x"])
    await assert.rejects(p.prepareRoot(path));
  assert.equal(p.settings.root, root);
  await p.useRoot(await p.prepareRoot(""), "open");
  assert.equal(
    p.rows.some((r) => r.t === "Тест папки"),
    false,
  );
  for (const [path, data] of old) assert.equal(files.get(path).data, data);
  await p.useRoot(await p.prepareRoot(root), "open");
  assert.equal(p.rows[0].t, "Тест папки");
  assert.deepEqual(errors, []);
});
const fm = {
  async renameFile(file, path) {
    assert(!files.has(path));
    files.delete(file.path);
    file.path = path;
    files.set(path, file);
  },
};
test("Перенос из DayBrief и Worklog, отмена и защита от совпадений", async () => {
  leaves.length = 0;
  saved = { root: "DayBrief" };
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace, fileManager: fm };
  await p.onload();
  await p.refresh();
  const paths = [...files.keys()];
  const before = p.rows.length;
  const target = "Общее/Журнал";
  vault.create("DayBrief/Reports/Посторонняя заметка.md", "текст");
  vault.create("DayBrief/2022/01/2022-01-02.md", "Другой дневник");
  p.chooseRoot();
  dialog.all().find((e) => e.tag === "input").value = target;
  await dialog.btn("Next").onclick();
  assert(dialog.btn("Move all files"));
  assert(dialog.btn("Start a new journal"));
  await dialog.btn("Cancel").onclick();
  assert.equal(saved.root, "DayBrief");
  const conflict = await p.prepareRoot("Работа/Проект А");
  await assert.rejects(p.useRoot(conflict, "move"));
  await assert.rejects(p.useRoot(conflict, "new"));
  const plan = await p.prepareRoot(target);
  assert(plan.source.some((e) => e.report));
  assert(plan.source.some((e) => e.path.startsWith("Worklog/")));
  p.chooseRoot();
  dialog.all().find((e) => e.tag === "input").value = target;
  await dialog.btn("Next").onclick();
  await dialog.btn("Move all files").onclick();
  assert.equal(saved.root, target);
  assert.equal(p.rows.length, before);
  for (const path of paths.filter((x) => /^(DayBrief|Worklog)\//.test(x))) {
    assert(!files.has(path));
    assert(files.has(path.replace(/^(DayBrief|Worklog)/, target)));
  }
  assert(files.has("DayBrief/Reports/Посторонняя заметка.md"));
  assert(files.has("DayBrief/2022/01/2022-01-02.md"));
  assert.deepEqual(errors, []);
});
test("Откат при ошибке переименования или сохранения настроек", async () => {
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  let n = 0;
  p.app = {
    vault,
    workspace,
    fileManager: {
      async renameFile(f, d) {
        if (++n === 2) throw Error("test");
        await fm.renameFile(f, d);
      },
    },
  };
  await p.onload();
  await p.refresh();
  const initial = [...files.keys()].sort();
  const plan = await p.prepareRoot("Другой журнал");
  await assert.rejects(p.useRoot(plan, "move"), /test/);
  assert.deepEqual([...files.keys()].sort(), initial);
  p.saveData = async () => {
    throw Error("save");
  };
  await assert.rejects(p.useRoot(plan, "move"), /save/);
  assert.deepEqual([...files.keys()].sort(), initial);
  assert.equal(p.settings.root, plan.from);
  vault.create("Другой журнал/Reports/2026-01-01.md", "data");
  await assert.rejects(p.useRoot(plan, "move"), /have changed/);
  assert.equal(files.get("Другой журнал/Reports/2026-01-01.md").data, "data");
});
test("Переключение рабочей и личной записи в списке", async () => {
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace, fileManager: fm };
  await p.onload();
  await p.refresh();
  const view = p.factory({ app: p.app, getRoot: () => workspace.rightSplit });
  leaves.push({ view });
  await view.onOpen();
  view.navigate("2020-02-01", false);
  const entry = () => p.rows.find((x) => x.id === "abc-123");
  assert(entry().share);
  await pick(view.contentEl, "Change entry category", 0);
  assert.equal(entry().share, false);
  await pick(view.contentEl, "Change entry category", 1);
  assert.equal(entry().share, true);
  assert.deepEqual(errors, []);
});

const toggleFilter = async (root, title, ...labels) => {
  const trigger = root
    .all()
    .find(
      (e) =>
        e.cls === "db-multi-filter" &&
        e.attr["aria-label"].startsWith(title + ","),
    );
  await trigger.onclick();
  if (!labels.length) await dialog.btn("All " + title.toLowerCase()).onclick();
  for (const label of labels) {
    const check = dialog
      .all()
      .find((e) => e.type === "checkbox" && e.attr["aria-label"] === label);
    assert(check, label);
    check.checked = !check.checked;
    check.onchange();
  }
  await dialog.btn("Done").onclick();
};

test("Journal and sidebar combine multiple statuses and projects with search and reset independently", async () => {
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  await p.refresh();
  const day = "2026-06-01";
  p.rows = [
    [0, "CRM"],
    [1, "Atlas"],
    [5, "CRM"],
    [1, "Other"],
    [0, ""],
    [1, "CRM"],
  ].map(([k, project], i) => ({
    day: i === 5 ? "2026-06-02" : day,
    time: "12:30",
    id: String(i),
    k,
    p: project,
    t: "Item " + i,
    share: true,
  }));
  for (const parent of [workspace.rootSplit, workspace.rightSplit]) {
    const v = p.factory({ app: p.app, getRoot: () => parent });
    v.navigate(day, false);
    const root = v.contentEl;
    const visible = () =>
      root
        .querySelector(".wl-list")
        .all()
        .map((e) => e.textContent)
        .filter((t) => /^Item /.test(t))
        .sort();
    await toggleFilter(root, "Statuses", "Done", "Planned");
    await toggleFilter(root, "Projects", "CRM", "Atlas");
    assert(root.btn("Statuses · 2") && root.btn("Projects · 2"));
    assert.deepEqual(visible(), ["Item 0", "Item 1"]);
    const search = root
      .all()
      .find((e) => e.attr?.["aria-label"] === "Search all days");
    search.value = "Item";
    search.oninput();
    await new Promise((done) => setTimeout(done, 230));
    assert.deepEqual(visible(), ["Item 0", "Item 1", "Item 5"]);
    await toggleFilter(root, "Projects", "CRM");
    assert.deepEqual(visible(), ["Item 1"]);
    await toggleFilter(root, "Projects");
    assert.deepEqual(visible(), [
      "Item 0",
      "Item 1",
      "Item 3",
      "Item 4",
      "Item 5",
    ]);
    await toggleFilter(root, "Statuses");
    assert.equal(visible().length, 6);
    // "Not" applies to every checked value and keeps entries without a project.
    await toggleFilter(root, "Statuses", "Not");
    assert(root.btn("All statuses"));
    assert.equal(visible().length, 6);
    await toggleFilter(root, "Statuses", "Done");
    assert(root.btn("Not Done"));
    assert.deepEqual(visible(), ["Item 1", "Item 2", "Item 3", "Item 5"]);
    await toggleFilter(root, "Projects", "Not", "CRM");
    assert(root.btn("Not CRM"));
    assert.deepEqual(visible(), ["Item 1", "Item 3"]);
    await toggleFilter(root, "Statuses");
    assert.equal(v.statuses.not, false);
    assert.deepEqual(visible(), ["Item 1", "Item 3", "Item 4"]);
    await toggleFilter(root, "Projects", "Atlas");
    assert(root.btn("Not 2 projects"));
    assert.deepEqual(visible(), ["Item 3", "Item 4"]);
    await toggleFilter(root, "Projects", "Not");
    assert(root.btn("Projects · 2"));
    assert.deepEqual(visible(), ["Item 0", "Item 1", "Item 2", "Item 5"]);
  }
});
const category = (form) =>
  form.querySelector(".db-category").attr["aria-label"].split(": ")[1];
const setCategory = async (form, name) => {
  await form.querySelector(".db-category").onclick();
  Menu.last.items.find((i) => i.title.startsWith(name + " ")).run();
};
const pick = async (el, name, i) => {
  const field = el.all().find((e) => e.attr?.["aria-label"] === name);
  assert(field, name);
  field.selectedIndex = i;
  await field.onchange();
};
test("Единая категория, ручной выбор, редактирование и фильтры", async () => {
  leaves.length = 0;
  saved = {
    root: "Проверка категории",
    includeMeetings: true,
    includeTasks: true,
    includeNotes: false,
  };
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  await p.refresh();
  const view = p.factory({ app: p.app, getRoot: () => workspace.rightSplit });
  leaves.push({ view });
  await view.onOpen();
  const active = (form, label) => category(form) === label;
  const input = () => dialog.all().find((e) => e.tag === "textarea");
  await p.tab.setControlValue("category", "personal");
  assert(active(view.contentEl, "Personal"));
  p.quick("Сверка #CRM");
  assert(active(dialog, "Personal"));
  await dialog.btn("Log ↵").onclick();
  assert.equal(p.rows[0].share, false);
  await p.tab.setControlValue("category", "work");
  p.quick("? Записка #CRM");
  assert(active(dialog, "Work"));
  await dialog.btn("Log ↵").onclick();
  assert(p.rows.find((x) => x.t === "Записка").share);
  p.quick();
  await setCategory(dialog, "Personal");
  input().value = "@ Обсуждение #CRM";
  input().oninput();
  assert(active(dialog, "Personal"));
  await dialog.btn("Log ↵").onclick();
  const edit = p.rows.find((x) => x.t === "Обсуждение");
  assert(!edit.share);
  p.quick("", edit);
  assert(active(dialog, "Personal"));
  await setCategory(dialog, "Work");
  await dialog.btn("Save").onclick();
  assert(p.rows.find((x) => x.t === "Обсуждение").share);
  const visible = (t) => view.contentEl.all().some((e) => e.textContent === t);
  await pick(view.contentEl, "Filter by category", 1);
  assert(visible("Сверка") && !visible("Записка"));
  await pick(view.contentEl, "Filter by category", 2);
  assert(!visible("Сверка") && visible("Записка") && visible("Обсуждение"));
  await toggleFilter(view.contentEl, "Statuses", "Note");
  assert(visible("Записка") && !visible("Обсуждение"));
  await toggleFilter(view.contentEl, "Statuses");
  await pick(view.contentEl, "Filter by category", 0);
  assert(visible("Сверка") && visible("Записка"));
  const copy = new moduleMock.exports.default();
  copy.app = p.app;
  await copy.onload();
  assert.equal(copy.settings.category, "work");
  await p.tab.setControlValue("category", "auto");
  p.quick("? Внутренняя заметка");
  assert(active(dialog, "Personal"));
  assert.deepEqual(errors, []);
});
test("Время под кнопками в обоих видах и в поиске", async () => {
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  await p.refresh();
  for (const parent of [workspace.rootSplit, workspace.rightSplit]) {
    const view = p.factory({ app: p.app, getRoot: () => parent });
    await view.onOpen();
    const check = () => {
      const tools = view.contentEl.querySelector(".db-tools");
      assert(tools);
      assert.equal(
        tools.children.map((b) => b.attr["aria-label"]).join(","),
        "Edit,Move to another date,Delete,Actions",
      );
      const time = view.contentEl.querySelector(".wl-time");
      assert.match(time.textContent, /^\d\d:\d\d$/);
    };
    check();
    const search = view.contentEl.all().find((e) => e.type === "search");
    search.value = "Сверка";
    search.oninput();
    await new Promise((done) => setTimeout(done, 230));
    check();
  }
});
test("Многострочная заметка из выделения, открытие, ссылки и редактирование", async () => {
  leaves.length = 0;
  saved = { root: "Заметки", renderMarkdown: false };
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  await p.refresh();
  const t =
    "Итог\n\n[План](https://example.org/plan)\nhttps://example.org/test?x=2";
  p.quick("? " + t);
  const field = () => dialog.all().find((e) => e.tag === "textarea");
  assert.equal(field().value, "? " + t);
  field().onkeydown({
    key: "Enter",
    shiftKey: true,
    preventDefault() {
      throw Error("Shift+Enter должен вставлять новую строку");
    },
  });
  await dialog.btn("Log ↵").onclick();
  assert.equal(p.rows[0].t, t);
  const view = p.factory({ app: p.app, getRoot: () => workspace.rightSplit });
  await view.onOpen();
  const links = view.contentEl.all().filter((e) => e.tag === "a");
  assert.equal(links[0].attr.href, "https://example.org/plan");
  assert.equal(links[0].textContent, "План");
  assert.equal(links[1].textContent, "example · test");
  assert.equal(links[1].attr.title, "https://example.org/test?x=2");
  assert.equal(links[1].attr.href, "https://example.org/test?x=2");
  p.quick("", p.rows[0]);
  assert.equal(field().value, t);
  field().value += "\nОбновлено";
  await dialog.btn("Save").onclick();
  assert.equal(p.rows[0].t, t + "\nОбновлено");
  assert.equal(p.rows.length, 1);
});
test("Подсказки, открытие внутренней ссылки, подпись переноса и отсутствие ложного времени", async () => {
  leaves.length = 0;
  saved = { root: "Ссылки", renderMarkdown: false };
  const notes = ["CRM/Обзор", "Спринт/Обзор"].map((path, i) => ({
    path: path + ".md",
    basename: "Обзор",
    parent: { path: path.split("/")[0] },
    stat: { mtime: 2 - i },
  }));
  let opened;
  const p = new moduleMock.exports.default();
  p.app = {
    vault: { ...vault, getMarkdownFiles: () => notes },
    workspace: {
      ...workspace,
      openLinkText: async (...args) => {
        opened = args;
      },
    },
    metadataCache: { fileToLinktext: (f) => f.path.slice(0, -3) },
  };
  await p.onload();
  await p.refresh();
  p.quick();
  const input = dialog.all().find((e) => e.tag === "textarea");
  input.value = "Итоги\n[[Об";
  input.selectionStart = input.selectionEnd = input.value.length;
  input.setRangeText = (str, start, end) => {
    input.value = input.value.slice(0, start) + str + input.value.slice(end);
  };
  input.oninput();
  const key = (k) =>
    input.onkeydown({ key: k, preventDefault() {}, stopPropagation() {} });
  key("ArrowDown");
  key("Enter");
  assert.equal(input.value, "Итоги\n[[Спринт/Обзор]]");
  assert(dialog);
  p.rows = [
    {
      id: "transfer",
      day: "2026-03-02",
      time: "00:00",
      k: 1,
      p: "CRM",
      t: "[[Обзор#Финал|Результат]]",
      share: true,
      from: "2026-03-01",
    },
  ];
  for (const parent of [workspace.rootSplit, workspace.rightSplit]) {
    const view = p.factory({ app: p.app, getRoot: () => parent });
    view.navigate("2026-03-02", false);
    assert.equal(
      view.contentEl.querySelector(".db-move-count").attr["aria-label"],
      "1 move",
    );
    assert.equal(
      view.contentEl.querySelector(".db-history-day").textContent,
      "1 Mar",
    );
    assert(!view.contentEl.querySelector(".wl-time"));
    const link = view.contentEl.querySelector(".db-wiki");
    assert.equal(link.textContent, "Результат");
    link.onclick({ preventDefault() {}, stopPropagation() {} });
    assert.deepEqual(opened, [
      "Обзор#Финал",
      "Ссылки/2026/03/2026-03-02.md",
      "tab",
    ]);
  }
});
test("Переход в обе стороны находит запись по ID и дате даже при конфликтующих фильтрах", async () => {
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  await p.refresh();
  const original = {
    id: "same",
    day: "2026-06-01",
    time: "12:30",
    k: 1,
    p: "CRM",
    t: "Задача",
    share: false,
  };
  const moved = {
    ...original,
    day: "2026-06-02",
    time: "00:00",
    from: original.day,
    k: 0,
    share: true,
    p: "Релиз",
  };
  p.rows = [{ ...original, id: "other" }, original, moved];
  for (const parent of [workspace.rootSplit, workspace.rightSplit]) {
    const v = p.factory({ app: p.app, getRoot: () => parent });
    v.navigate(moved.day, false);
    await pick(v.contentEl, "Filter by category", 2);
    await toggleFilter(v.contentEl, "Statuses", "Done");
    const back = v.contentEl.btn("1 Jun");
    v.captureInput.value = "Черновик";
    await back.onclick();

    assert.equal(v.day, original.day);
    const focus = v.contentEl.all().filter((el) => el.scrolled === "center");
    assert.equal(focus.length, 1);
    assert(focus[0].focused);
    const forward = focus[0].btn("→ 2 Jun");
    assert(forward);
    await forward.onclick();
    assert.equal(v.day, moved.day);
    assert.equal(v.captureInput.value, "Черновик");
    assert(
      v.contentEl
        .all()
        .find((el) => el.focused && el.scrolled === "center")
        .btn("1 Jun"),
    );
  }
});
test("Скрытые категории, сброс фильтра, назначение и сохранение приватности при редактировании", async () => {
  saved = {
    root: "Скрытые категории",
    category: "personal",
    includeNotes: false,
    includeMeetings: true,
  };
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  await p.refresh();
  const view = p.factory({ app: p.app, getRoot: () => workspace.rightSplit });
  leaves.push({ view });
  await view.onOpen();
  await pick(view.contentEl, "Filter by category", 2);
  await p.tab.setControlValue("showCategories", false);
  assert.equal(view.categoryFilter, 0);
  assert(view.contentEl.querySelector(".db-category").hidden);
  assert(
    view.contentEl
      .all()
      .find((e) => e.attr?.["aria-label"] === "Filter by category").hidden,
  );
  const add = async (text, expected) => {
    p.quick(text);
    assert(dialog.querySelector(".db-category").hidden);
    await dialog.btn("Log ↵").onclick();
    assert.equal(p.rows.at(-1).share, expected);
  };
  await add("Черновик", false);
  await p.tab.setControlValue("category", "work");
  await add("? Результат", true);
  p.quick("", p.rows[0]);
  await dialog.btn("Save").onclick();
  assert.equal(p.rows[0].share, false);
  await p.tab.setControlValue("category", "auto");
  await add("@ Обсудили", true);
  await add("? Напоминание", false);
  assert(
    view.contentEl
      .all()
      .filter((e) => e.attr?.["aria-label"] === "Change entry category")
      .every((e) => e.hidden),
  );
  await p.finish(p.rows[0].day);
  const text = dialog.all().find((e) => e.tag === "textarea").value;
  assert.match(text, /Обсудили/);
  assert.match(text, /Результат/);
  assert.doesNotMatch(text, /Черновик|Напоминание/);
  await p.tab.setControlValue("showCategories", true);
  assert(!view.contentEl.querySelector(".db-category").hidden);
  assert.deepEqual(errors, []);
});
test("Перенос отдельно от завершения дня, отмена, выбор даты, история и защита от повторов", async () => {
  leaves.length = 0;
  saved = { root: "Отдельный перенос", skipWeekend: true };
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  const day = "2026-12-11",
    dest = "2026-12-14",
    before = "2026-12-10";
  const md =
    "# " +
    day +
    "\n\n- 14:00 · В планах [CRM] – План  \n  [[Проект]] <!-- wl:plan private -->\n- 14:05 · В работе – Проверка <!-- wl:other report -->\n";
  const path = p.journalPath(day);
  vault.create(path, md);
  await p.refresh();
  const x = p.rows.find((r) => r.id === "plan");
  for (const parent of [workspace.rootSplit, workspace.rightSplit]) {
    const view = p.factory({ app: p.app, getRoot: () => parent });
    leaves.push({ view });
    view.navigate(day, false);
    const icon = view.contentEl
      .all()
      .find((e) => e.attr?.["aria-label"] === "Move to another date");
    await icon.onclick();
    const date = dialog.all().find((e) => e.type === "date");
    date.value = day;
    date.oninput();
    assert.equal(dialog.btn("Move").disabled, true);
    await dialog.btn("Cancel").onclick();
    assert.equal(p.rows.length, 2);
  }
  p.chooseMove(x);
  const date = dialog.all().find((e) => e.type === "date");
  date.value = dest;
  date.oninput();
  assert.equal(dialog.btn("Move").disabled, false);
  await dialog.btn("Move").onclick();
  assert.equal(dialog, null);
  assert.equal(files.get(path).data, md);
  assert.equal(p.finished.size, 0);
  const moved = p.rows.find((r) => r.day === dest);
  assert.equal(moved.t, x.t);
  assert.equal(moved.k, x.k);
  assert.equal(moved.p, "CRM");
  assert.equal(moved.from, day);
  assert.equal(moved.share, false);
  assert.equal(p.rows.length, 3);
  await assert.rejects(p.moveOne(x, "2026-12-16"), /has changed/);
  await assert.rejects(p.moveOne(moved, day), /already exists/);
  await p.moveOne(moved, before);
  assert.equal(p.rows.length, 4);
  assert.equal(p.rows.find((r) => r.day === before).from, dest);
  assert.equal(p.finished.size, 0);
  await p.finish(day);
  assert.equal(dialog.all().filter((e) => e.type === "checkbox").length, 1);
  await dialog.btn("End day").onclick();
  assert.equal(p.rows.filter((r) => r.id === "plan").length, 3);
  assert.equal(p.rows.filter((r) => r.id === "other").length, 2);
  assert(p.finished.has(day));
  assert.deepEqual(errors, []);
});
const draftPlugin = async function (app = { vault, workspace }, prefs = {}) {
  leaves.length = 0;
  saved = { root: "Test drafts", ...prefs };
  const p = new moduleMock.exports.default();
  p.app = app;
  await p.onload();
  await p.refresh();
  return p;
};
const draftView = function (p, day = "2026-10-15", root = workspace.rootSplit) {
  const v = p.factory({ app: p.app, getRoot: () => root });
  v.navigate(day, false);
  return v;
};
test("Draft debounce, metadata, restart, day and sidebar isolation, successful save", async () => {
  const p = await draftPlugin();
  const v = draftView(p),
    side = draftView(p, v.day, workspace.rightSplit);
  const t = v.captureInput;
  t.value = "**private**\n[[note]]";
  t.oninput();
  t.listenerinput();
  const field = v.contentEl
    .all()
    .find((e) => e.attr?.["aria-label"] === "+ Project");
  field.value = "Alpha";
  field.listenerinput();
  await v.contentEl.btn("Planned").onclick();
  await setCategory(v.contentEl, "Personal");
  assert.equal(p.app.loadLocalStorage("daybrief:drafts:v1"), undefined);
  await new Promise((resolve) => setTimeout(resolve, 570));
  assert.equal(p.app.loadLocalStorage("daybrief:drafts:v1").length, 1);
  side.captureInput.value = "second";
  side.captureInput.listenerblur();
  assert.equal(p.app.loadLocalStorage("daybrief:drafts:v1").length, 2);
  v.navigate("2026-10-16", false);
  assert.equal(v.captureInput.value, "");
  p.onunload();
  const copy = await draftPlugin(p.app);
  const restored = draftView(copy);
  assert.equal(restored.captureInput.value, t.value);
  assert.equal(
    restored.contentEl.all().find((e) => e.attr?.["aria-label"] === "+ Project")
      .value,
    "Alpha",
  );
  assert.equal(category(restored.contentEl), "Personal");
  assert.equal(restored.contentEl.btn("Planned").attr["aria-pressed"], "true");
  assert.equal(copy.rows.length, 0);
  await restored.contentEl.btn("Log ↵").onclick();
  assert.equal(copy.rows.length, 1);
  assert.equal(copy.rows[0].share, false);
  assert.equal(restored.captureInput.value, "");
  assert.equal(copy.app.loadLocalStorage("daybrief:drafts:v1").length, 1);
  const right = draftView(copy, restored.day, workspace.rightSplit);
  assert.equal(right.captureInput.value, "second");
  right.contentEl.btn("Discard").onclick();
  assert.equal(right.captureInput.value, "");
  assert.equal(copy.app.loadLocalStorage("daybrief:drafts:v1"), null);
});
test("Existing entry recovery requires consent and leaves the journal unchanged", async () => {
  const p = await draftPlugin();
  const original = {
    day: "2026-10-16",
    id: "edit",
    t: "original",
    p: "",
    k: 0,
    share: true,
  };
  p.quick("", original);
  dialog.querySelector(".wl-entry").value = "edited";
  p.onunload();
  const copy = await draftPlugin(p.app);
  copy.quick("", original);
  assert.equal(dialog.querySelector(".wl-entry").value, "original");
  dialog.btn("Restore").onclick();
  assert.equal(dialog.querySelector(".wl-entry").value, "edited");
  dialog.btn("Discard").onclick();
  assert.equal(dialog.querySelector(".wl-entry").value, "original");
  assert.equal(copy.app.loadLocalStorage("daybrief:drafts:v1"), null);
});
test("Manual restore, concurrent editors, expiry, disabled drafts and storage failure", async () => {
  const p = await draftPlugin();
  const a = draftView(p),
    b = draftView(p);
  a.captureInput.value = "one";
  b.captureInput.value = "two";
  await a.onClose();
  await b.onClose();
  const key = "daybrief:drafts:v1";
  const entries = p.app.loadLocalStorage(key);
  assert.equal(entries.length, 2);
  entries[0].time = 0;
  p.app.saveLocalStorage(key, entries);
  const copy = await draftPlugin(p.app, { restoreDrafts: false });
  const v = draftView(copy);
  assert.equal(v.captureInput.value, "");
  v.contentEl.btn("Restore").onclick();
  assert.equal(v.captureInput.value, "two");
  copy.drafts.clear();
  assert.equal(v.captureInput.value, "two");
  await v.onClose();
  assert.equal(copy.app.loadLocalStorage(key), null);
  const off = await draftPlugin(p.app, { autoSaveDrafts: false });
  const disabled = draftView(off);
  disabled.captureInput.value = "local";
  disabled.navigate("2026-10-18", false);
  assert.equal(disabled.day, "2026-10-15");
  await disabled.onClose();
  assert.equal(p.app.loadLocalStorage(key), null);
  const full = await draftPlugin();
  full.app.saveLocalStorage = () => {
    throw Error("quota");
  };
  const keep = draftView(full);
  keep.captureInput.value = "keep";
  keep.navigate("2026-10-19", false);
  assert.equal(keep.day, "2026-10-15");
  assert.equal(keep.captureInput.value, "keep");
});
test("Report drafts restore by period and project and clear on save", async () => {
  const p = await draftPlugin();
  const a = "2026-10-15",
    b = "2026-10-21";
  const root = new MockElement();
  const t = p.preview(root, "base", a, b, undefined, ["main", "CRM"]);
  t.value = "edited report";
  p.drafts.close(t);
  assert.equal(
    p.preview(new MockElement(), "base", a, b, undefined, ["main", "ABC"])
      .value,
    "base",
  );
  const host = new MockElement();
  assert.equal(
    p.preview(host, "base", a, b, undefined, ["main", "CRM"]).value,
    "edited report",
  );
  await host.btn("Save as Markdown").onclick();
  assert.equal(p.app.loadLocalStorage("daybrief:drafts:v1"), null);
});
test("Report view filters projects like the journal and keeps separate drafts", async () => {
  const p = await draftPlugin();
  const day = "2026-10-16";
  p.rows = ["CRM", "Atlas", "HR", ""].map((project, i) => ({
    day,
    time: "12:00",
    id: "r" + i,
    k: 0,
    p: project,
    t: "Task " + i,
    share: true,
  }));
  for (const parent of [workspace.rootSplit, workspace.rightSplit]) {
    const v = draftView(p, day, parent);
    v.navigate(day, true);
    const root = v.contentEl;
    const text = () => v.draft.value;
    const tasks = () => (text().match(/Task \d/g) ?? []).sort().join();
    assert.equal(tasks(), "Task 0,Task 1,Task 2,Task 3");
    await toggleFilter(root, "Projects", "CRM", "HR");
    assert(root.btn("Projects · 2"));
    assert.equal(tasks(), "Task 0,Task 2");
    await toggleFilter(root, "Projects", "Not");
    assert(root.btn("Not 2 projects"));
    assert.equal(tasks(), "Task 1,Task 3");
    // An edited report stays with the projects it was written for.
    v.draft.value = "Edited";
    v.draft.dispatchEvent?.({ type: "input" });
    await toggleFilter(root, "Projects", "HR");
    assert(root.btn("Not CRM"));
    assert.equal(tasks(), "Task 1,Task 2,Task 3");
    const draft = p.drafts.list().find((r) => r.value.text === "Edited");
    assert.deepEqual(JSON.parse(draft.key).slice(5), [
      "Not CRM, HR",
      "not",
      "CRM",
      "HR",
    ]);
    await toggleFilter(root, "Projects", "HR");
    assert.equal(text(), "Edited");
    p.drafts.clear();
    // Without auto-save, unsaved edits keep the filter closed.
    p.settings.autoSaveDrafts = false;
    v.draft.value = "Unsaved";
    dialog = undefined;
    await root.btn("Not 2 projects").onclick();
    assert.equal(dialog, undefined);
    assert.equal(text(), "Unsaved");
    assert.match(
      root.querySelector(".wl-hint").textContent,
      /^Save your edits/,
    );
    p.settings.autoSaveDrafts = true;
    p.drafts.clear();
  }
});
test("A changed report needs consent before using an older draft", async () => {
  const p = await draftPlugin();
  const day = "2026-10-16";
  const input = p.preview(new MockElement(), "old", day, day);
  input.value = "edited before changes";
  p.drafts.close(input);
  const root = new MockElement();
  const report = p.preview(root, "current", day, day);
  assert.equal(report.value, "current");
  root.btn("Restore").onclick();
  assert.equal(report.value, "edited before changes");
  root.btn("Discard").onclick();
  assert.equal(report.value, "current");
});
test("Immediate close saves seeded quick entry, failed journal write keeps it", async () => {
  const p = await draftPlugin();
  p.quick("selection");
  p.onunload();
  const copy = await draftPlugin(p.app);
  copy.quick();
  const t = dialog.querySelector(".wl-entry");
  assert.equal(t.value, "selection");
  t.value = "changed";
  t.listenerblur();
  copy.refresh = () => Promise.reject(new Error("write failed"));
  await dialog.btn("Log ↵").onclick();
  assert.equal(errors.pop()[1].message, "write failed");
  assert.equal(
    copy.app.loadLocalStorage("daybrief:drafts:v1")[0].value.text,
    "changed",
  );
});
test("Drafts count, text edits and deletion stay in sync across both panes", async () => {
  const p = await draftPlugin(undefined, {
    root: "Manager test " + require("node:crypto").randomUUID(),
  });
  const v = draftView(p),
    side = draftView(p, v.day, workspace.rightSplit);
  leaves.push({ view: v }, { view: side });
  const count = (view) =>
    view.contentEl.querySelector(".db-draft-count").textContent;
  assert.equal(count(side), "0");
  v.captureInput.value = "original";
  v.captureInput.listenerblur();
  assert.equal(count(side), "1");
  side.captureInput.value = "other";
  side.captureInput.listenerblur();
  assert.equal(count(v), "2");
  await side.contentEl.btn("Drafts").onclick();
  const list = dialog;
  const card = list
    .all()
    .find(
      (e) =>
        e.cls === "db-draft-card" &&
        e.querySelector(".db-draft-excerpt").textContent === "original",
    );
  await card.btn("Edit").onclick();
  dialog.querySelector(".wl-draft").value = "revised";
  await dialog.btn("Save draft").onclick();
  assert.equal(v.captureInput.value, "revised");
  assert.equal(side.captureInput.value, "other");
  const revised = list
    .all()
    .find(
      (e) =>
        e.cls === "db-draft-card" &&
        e.querySelector(".db-draft-excerpt").textContent === "revised",
    );
  await revised.btn("Restore").onclick();
  assert.equal(v.captureInput.focused, true);
  await revised.btn("Delete").onclick();
  assert.equal(count(v), "2");
  await dialog.btn("Delete draft").onclick();
  assert.equal(count(v), "1");
  assert.equal(count(side), "1");
  assert.equal(v.captureInput.value, "");
  assert.equal(side.captureInput.value, "other");
  assert.equal(p.rows.length, 0);
});
test("Restore selected closed draft by ID, preserve project and current unsaved entry", async () => {
  const p = await draftPlugin(undefined, {
    root: "Manager test " + require("node:crypto").randomUUID(),
  });
  const first = draftView(p),
    second = draftView(p);
  first.captureInput.value = "older";
  first.contentEl
    .all()
    .find((e) => e.attr?.["aria-label"] === "+ Project").value = "A";
  await first.onClose();
  second.captureInput.value = "another";
  await second.onClose();
  const current = draftView(p, "2026-10-17");
  current.captureInput.value = "in progress";
  p.openDrafts();
  const card = dialog
    .all()
    .find(
      (e) =>
        e.cls === "db-draft-card" &&
        e.querySelector(".db-draft-excerpt").textContent === "older",
    );
  await card.btn("Restore").onclick();
  assert.equal(dialog.querySelector(".wl-entry").value, "older");
  assert.equal(current.captureInput.value, "in progress");
  await dialog.btn("Log ↵").onclick();
  assert.ok(
    p.rows.some((r) => r.day === first.day && r.p === "A" && r.t === "older"),
  );
  assert.equal(p.drafts.list().length, 2);
});
test("Drafts list protects newer changes and restores report text", async () => {
  const p = await draftPlugin(undefined, {
    root: "Manager test " + require("node:crypto").randomUUID(),
  });
  const report = p.preview(
    new MockElement(),
    "body",
    "2026-11-01",
    "2026-11-07",
  );
  report.value = "custom";
  p.drafts.flushAll();
  const old = p.drafts.list()[0];
  report.value = "latest";
  assert.throws(() => p.drafts.delete(old), /changed/);
  assert.throws(() => p.drafts.edit(old, "stale"), /changed/);
  p.drafts.close(report);
  p.openDrafts();
  await dialog.btn("Restore").onclick();
  assert.equal(dialog.querySelector(".wl-draft").value, "latest");
  assert.equal(p.rows.length, 0);
  assert.equal(errors.length, 0);
});

test("End day review preserves choices across sections and only carries checked tasks", async () => {
  const p = await draftPlugin(undefined, { root: "End review" });
  for (const text of ["done", "+ upcoming", "! waiting"]) {
    p.quick(text);
    await dialog.btn("Log ↵").onclick();
  }
  const day = p.rows[0].day;
  await p.finish(day);
  const panes = dialog.all().filter((e) => e.cls === "db-end-pane");
  const tabs = dialog.all().filter((e) => e.cls === "db-end-tab");
  const checks = dialog.all().filter((e) => e.type === "checkbox");
  const dest = dialog.all().find((e) => e.type === "date");
  assert.equal(panes.length, 3);
  assert.equal(panes[0].hidden, false);
  await dialog.btn("Deselect all").onclick();
  assert.ok(dest.disabled);
  assert.ok(checks.every((e) => !e.checked));
  await dialog.btn("Select all").onclick();
  assert.ok(!dest.disabled);
  checks[1].checked = false;
  checks[1].onchange();
  const report = dialog.querySelector(".wl-draft");
  const draftBar = dialog.querySelector(".db-drafts");
  assert.equal(draftBar.attr["data-empty"], "true");
  report.value = "unfinished report";
  report.listenerinput();
  assert.equal(draftBar.attr["data-empty"], "false");
  for (const i of [1, 2, 0]) {
    await tabs[i].onclick();
    assert.equal(panes[i].hidden, false);
    assert.equal(panes.filter((p) => !p.hidden).length, 1);
    assert.equal(
      dialog.querySelector(".db-end-selection").textContent,
      "Carry over 1 of 2",
    );
  }
  assert.equal(report.value, "unfinished report");
  await dialog.btn("End day").onclick();
  assert.equal(p.rows.filter((r) => r.day === dest.value).length, 1);
  assert.ok(p.finished.has(day));
  assert.ok(p.drafts.list().some((r) => r.value.text === "unfinished report"));
});
test("Empty day and completed day hide destination, Cancel makes no journal changes", async () => {
  const p = await draftPlugin(undefined, { root: "Review empty day" });
  await p.finish("2026-12-01");
  assert.ok(dialog.querySelector(".db-end-date").hidden);
  await dialog.btn("Cancel").onclick();
  assert.equal(p.finished.size, 0);
  p.quick("finished");
  await dialog.btn("Log ↵").onclick();
  await p.finish(p.rows[0].day);
  assert.equal(
    dialog.all().find((e) => e.cls === "db-end-pane" && !e.hidden).attr[
      "aria-label"
    ],
    "Done",
  );
  assert.ok(dialog.querySelector(".db-end-date").hidden);
});
test("Move count opens the history and stands out from the third move", async () => {
  const p = await draftPlugin();
  const days = Array.from({ length: 5 }, (_, i) => "2026-12-1" + i);
  p.rows = [];
  for (const [i, day] of days.entries()) {
    p.rows.push({
      day,
      from: days[i - 1],
      id: "moved",
      k: 1,
      t: "Review",
      p: "",
      time: "12:00",
      share: true,
    });
    const view = draftView(p, day);
    const count = view.contentEl
      .all()
      .find((e) => e.cls?.startsWith("db-move-count"));
    if (i === 0) assert(!count);
    else {
      assert.equal(count.attr["aria-label"], i === 1 ? "1 move" : i + " moves");
      assert.equal(count.cls.includes("db-many"), i > 2);
      const history = view.contentEl.querySelector(".db-history");
      assert(history.hidden);
      await count.onclick();
      assert(!history.hidden);
      assert.equal(
        history.children.map((c) => c.textContent).join(" "),
        days
          .slice(0, i + 1)
          .map((d) => d.slice(-2) + " Dec")
          .join(" → "),
      );
      assert.equal(
        history.querySelector(".db-history-now").textContent,
        day.slice(-2) + " Dec",
      );
    }
    await view.onClose();
  }
});
test("Journal and sidebar group labels, project and both transfer links", async () => {
  const p = await draftPlugin(undefined, { showCategories: true });
  const days = ["2026-12-13", "2026-12-14", "2026-12-16"];
  for (const root of [workspace.rootSplit, workspace.rightSplit]) {
    for (const share of [true, false]) {
      p.rows = days.map((day, i) => ({
        day,
        from: days[i - 1],
        id: "chain",
        p: "ATC",
        share,
        k: 1,
        t: "Review",
        time: "12:00",
      }));
      const v = draftView(p, days[1], root);
      const info = v.contentEl.querySelector(".db-info");
      assert.equal(info.children[0].textContent, "Planned");
      assert.equal(info.querySelector(".db-entry-project").textContent, "ATC");
      const category = info.all().find((e) => e.className === "db-visibility");
      assert.equal(
        category.children[category.selectedIndex].text,
        share ? "Work" : "Personal",
      );
      assert.equal(info.querySelector(".db-next").textContent, "→ 16 Dec");
      assert.deepEqual(
        v.contentEl
          .querySelector(".db-history")
          .children.map((e) => e.textContent),
        ["13 Dec", "→", "14 Dec", "→", "16 Dec"],
      );
      for (const day of [days[0], days[2]]) {
        v.navigate(day, false);
        assert.equal(
          v.contentEl.querySelector(".db-move-count").attr["aria-label"],
          "2 moves",
        );
      }
      await v.onClose();
    }
  }
});
test("Dates in the move history open a day or a pop-up window, as set", async () => {
  const p = await draftPlugin(undefined, { root: "Move links" });
  assert.equal(p.settings.moveLink, "day");
  const days = ["2026-12-30", "2026-12-31", "2027-01-05"];
  p.rows = days.map((day, i) => ({
    day,
    from: days[i - 1],
    id: "chain",
    p: "Atlas",
    share: true,
    k: i === 2 ? 2 : 1,
    t: "Review " + i,
    time: i ? "00:00" : "12:00",
  }));
  for (const root of [workspace.rootSplit, workspace.rightSplit]) {
    const v = draftView(p, days[1], root);
    await p.tab.setControlValue("moveLink", "popup");
    v.navigate(days[1], false);
    v.captureInput.value = "Unsaved";
    dialog = undefined;
    await v.contentEl.querySelector(".db-next").onclick();
    assert.equal(v.day, days[1]);
    assert.equal(v.captureInput.value, "Unsaved");
    const shown = () => dialog.all().map((e) => e.textContent);
    assert(shown().includes("Review 2"));
    assert(shown().includes("In progress · Atlas · Work"));
    // Other dates switch the entry inside the same window.
    await dialog.btn("30 Dec 2026").onclick();
    assert(shown().includes("Review 0") && !shown().includes("Review 2"));
    assert(shown().includes("Planned · Atlas · Work · 12:00"));
    await dialog.btn("Go to day").onclick();
    assert.equal(v.day, days[0]);
    assert(v.contentEl.all().some((e) => e.focused));
    await p.tab.setControlValue("moveLink", "day");
    dialog = undefined;
    await v.contentEl.querySelector(".db-next").onclick();
    assert.equal(v.day, days[1]);
    assert.equal(dialog, undefined);
    v.captureInput.value = "";
    await v.onClose();
  }
});
test("Check and uncheck an individual task in a saved entry across restarts", async () => {
  const root = "Journal task toggle";
  const p = await draftPlugin(undefined, { root });
  const text = "Review\n- [ ] Same\n  - [x] Nested\n- [ ] Same";
  p.quick(text);
  await dialog.btn("Log ↵").onclick();
  const entry = p.rows[0];
  const v = draftView(p, entry.day);
  leaves.push({ view: v });
  await Promise.resolve();
  const boxes = () =>
    v.contentEl.querySelectorAll("input.task-list-item-checkbox");
  assert.equal(boxes().length, 3);
  const task = boxes()[2];
  assert.equal(task.disabled, false);
  task.checked = true;
  await task.onchange({ stopPropagation() {} });
  const copy = await draftPlugin(p.app, { root });
  assert.equal(
    copy.rows[0].t,
    "Review\n- [ ] Same\n  - [x] Nested\n- [x] Same",
  );
  assert.equal(copy.rows[0].id, entry.id);
  const side = draftView(copy, entry.day, workspace.rightSplit);
  leaves.push({ view: side });
  await Promise.resolve();
  const last = side.contentEl.querySelectorAll(
    "input.task-list-item-checkbox",
  )[2];
  assert.equal(last.checked, true);
  last.checked = false;
  await last.onchange({ stopPropagation() {} });
  assert.equal(copy.rows[0].t, text);
  const first = side.contentEl.querySelectorAll(
    "input.task-list-item-checkbox",
  )[0];
  const file = files.get(copy.journalPath(entry.day));
  file.data = file.data.replace("Review", "External change");
  first.checked = true;
  await first.onchange({ stopPropagation() {} });
  assert.equal(first.checked, false);
  assert.ok(file.data.includes("External change"));
});
test("Toggling tasks retains both panes through the vault event and respects external edits", async () => {
  let modified;
  const localVault = {
    ...vault,
    on(name, callback) {
      if (name === "modify") modified = callback;
    },
    process(file, fn) {
      vault.process(file, fn);
      modified(file);
    },
  };
  const p = await draftPlugin(
    { vault: localVault, workspace },
    { root: "Stable checkbox test" },
  );
  p.quick("Tasks\n- [ ] First\n- [ ] Second");
  await dialog.btn("Log ↵").onclick();
  const day = p.rows[0].day;
  const main = draftView(p, day),
    side = draftView(p, day, workspace.rightSplit);
  leaves.push({ view: main }, { view: side });
  await Promise.resolve();
  const boxes = (v) =>
    v.contentEl.querySelectorAll("input.task-list-item-checkbox");
  const left = boxes(main),
    right = boxes(side);
  const toggle = async (box) => {
    box.checked = !box.checked;
    await box.onchange({ stopPropagation() {} });
  };
  await Promise.all([toggle(left[0]), toggle(right[1])]);
  assert.equal(p.rows[0].t, "Tasks\n- [x] First\n- [x] Second");
  assert.equal(boxes(main)[0], left[0]);
  assert.equal(boxes(side)[1], right[1]);
  assert.ok(left[1].checked && right[0].checked);
  await toggle(right[0]);
  await new Promise((resolve) => setTimeout(resolve, 430));
  await p.refresh();
  assert.equal(boxes(main)[0], left[0]);
  assert.equal(boxes(side)[0], right[0]);
  assert.equal(left[0].checked, false);
  assert.equal(p.rows[0].t, "Tasks\n- [ ] First\n- [x] Second");
  const file = files.get(p.journalPath(day));
  file.data = file.data.replace("First", "Edited elsewhere");
  modified(file);
  await new Promise((resolve) => setTimeout(resolve, 430));
  assert.ok(p.rows[0].t.includes("Edited elsewhere"));
  assert.equal(boxes(main)[0].attr["aria-label"], "Edited elsewhere");
});

test("Off-date entries keep their placeholder in Markdown and both journal layouts", async () => {
  const root = "Untimed entries";
  const p = await draftPlugin(undefined, { root });
  for (const day of ["2001-05-01", "2099-06-20"]) {
    const v = draftView(p, day);
    v.captureInput.value = "Off-date entry";
    await v.contentEl.btn("Log ↵").onclick();
    assert.equal(p.rows.find((r) => r.day === day).time, "--:--");
  }
  const copy = await draftPlugin(p.app, { root });
  for (const panel of [workspace.rootSplit, workspace.rightSplit]) {
    const v = draftView(copy, "2099-06-20", panel);
    const row = v.contentEl.all().find((e) => e.cls?.includes("db-untimed"));
    assert.equal(row.querySelector(".wl-time").textContent, "--:--");
  }
});

const setEntryTime = async (host, value) => {
  await host.querySelector(".db-time-button").onclick();
  const field = host.all().find((e) => e.type === "time");
  field.value = value;
  field.oninput();
};

test("Manual time persists through drafts, edits and clearing without changing the date", async () => {
  const root = "Entry times",
    day = "2099-06-10";
  const p = await draftPlugin(undefined, { root });
  const v = draftView(p, day);
  v.captureInput.value = "Appointment";
  await setEntryTime(v.contentEl, "14:20");
  v.captureInput.listenerblur();
  p.onunload();
  const copy = await draftPlugin(p.app, { root });
  const restored = draftView(copy, day);
  assert.equal(
    restored.contentEl.all().find((e) => e.type === "time").value,
    "14:20",
  );
  await restored.contentEl.btn("Log ↵").onclick();
  assert.equal(copy.rows[0].time, "14:20");
  copy.quick("", copy.rows[0]);
  await setEntryTime(dialog, "00:00");
  await dialog.btn("Save").onclick();
  assert.equal(copy.rows[0].time, "00:00");
  copy.quick("", copy.rows[0]);
  await dialog.btn("Clear").onclick();
  await dialog.btn("Save").onclick();
  assert.equal(copy.rows[0].time, "--:--");
  assert.equal(copy.rows[0].day, day);
});

test("Now sets time for today, and shortcuts start collapsed in both layouts", async () => {
  const p = await draftPlugin(undefined, { root: "Clock auto", hints: true });
  p.quick("Today");
  await dialog.btn("Clear").onclick();
  await dialog.btn("Now").onclick();
  await dialog.btn("Log ↵").onclick();
  assert.match(p.rows[0].time, /^\d{2}:\d{2}$/);
  for (const panel of [workspace.rootSplit, workspace.rightSplit]) {
    const v = draftView(p, "2099-05-01", panel);
    const hint = v.contentEl.querySelector(".wl-hint");
    const toggle = v.contentEl
      .all()
      .find((e) => e.attr?.["aria-label"] === "Shortcuts");
    assert.equal(hint.hidden, true);
    await toggle.onclick();
    assert.equal(hint.hidden, false);
    await toggle.onclick();
    assert.equal(hint.hidden, true);
  }
});

test("Skipped weekdays migrate, persist and apply to both transfer dialogs", async () => {
  const p = await draftPlugin(undefined, {
    root: "Custom schedule",
    skipWeekend: true,
  });
  const open = () =>
    p.tab
      .getSettingDefinitions()
      .flatMap((g) => g.items)
      .find((i) => i.name === "Days to skip")
      .action();
  const target = () => dialog.all().find((e) => e.type === "date").value;
  open();
  assert.equal(dialog.btn("Sat").attr["aria-pressed"], "true");
  assert.equal(dialog.btn("Sun").attr["aria-pressed"], "true");
  dialog.btn("Sun").onclick();
  await dialog.btn("Save").onclick();
  await p.finish("2026-12-11");
  assert.equal(target(), "2026-12-13");
  open();
  await dialog.btn("None").onclick();
  dialog.btn("Sun").onclick();
  await dialog.btn("Save").onclick();
  await p.finish("2026-12-11");
  assert.equal(target(), "2026-12-12");
  await p.finish("2026-12-12");
  assert.equal(target(), "2026-12-14");
  open();
  await dialog.btn("Sat + Sun").onclick();
  dialog.btn("Mon").onclick();
  for (const d of ["Tue", "Wed", "Thu", "Fri"]) dialog.btn(d).onclick();
  assert.equal(dialog.btn("Save").disabled, true);
  dialog.btn("Tue").onclick();
  assert.equal(dialog.btn("Save").disabled, false);
  await dialog.btn("Save").onclick();
  const copy = new moduleMock.exports.default();
  copy.app = p.app;
  await copy.onload();
  const day = "2099-12-31";
  const v = draftView(copy, day);
  v.captureInput.value = "+ Future";
  await v.contentEl.btn("Log ↵").onclick();
  copy.chooseMove(copy.rows[0]);
  assert.equal(target(), "2100-01-05");
  await copy.finish(day);
  assert.equal(target(), "2100-01-05");
  open();
  await dialog.btn("None").onclick();
  await dialog.btn("Cancel").onclick();
  await p.finish(day);
  assert.equal(target(), "2100-01-05");
  open();
  await dialog.btn("None").onclick();
  await dialog.btn("Save").onclick();
  await p.finish(day);
  assert.equal(target(), "2100-01-01");
});

test("Day-off markers follow saved preferences in open calendars without resetting entry text", async () => {
  const p = await draftPlugin(undefined, {
    root: "Day off markers",
    skipDays: [0],
  });
  const views = [workspace.rootSplit, workspace.rightSplit].map((parent) => {
    const view = draftView(p, "2026-12-16", parent);
    leaves.push({ view });
    view.captureInput.value = "Unfinished";
    return view;
  });
  const days = (v) => v.contentEl.querySelector(".wl-week").children;
  for (const v of views) {
    assert.equal(days(v)[6].attr["data-day-off"], "true");
    assert.equal(days(v)[2].attr["data-day-off"], "false");
  }
  p.chooseSkipDays(() => {});
  await dialog.btn("None").onclick();
  dialog.btn("Wed").onclick();
  await dialog.btn("Save").onclick();
  for (const v of views) {
    assert.equal(days(v)[6].attr["data-day-off"], "false");
    assert.equal(days(v)[2].attr["data-day-off"], "true");
    assert.match(days(v)[2].attr["aria-label"], /Day off/);
    assert.equal(days(v)[2].cls, "wl-selected");
    assert.equal(v.captureInput.value, "Unfinished");
  }
});

test("Now sets local time on other dates and edits without changing the day", async () => {
  const p = await draftPlugin(undefined, { root: "Now on any day" });
  const day = "2099-05-10";
  const localTime = () => new Date().toTimeString().slice(0, 5);
  const view = draftView(p, day);
  view.captureInput.value = "Review";
  const before = localTime();
  await view.contentEl.btn("Now").onclick();
  const chosen = view.contentEl.all().find((e) => e.type === "time").value;
  assert.ok([before, localTime()].includes(chosen));
  await view.contentEl.btn("Log ↵").onclick();
  assert.equal(p.rows[0].time, chosen);
  p.quick("", p.rows[0]);
  await dialog.btn("Clear").onclick();
  await dialog.btn("Now").onclick();
  const edited = dialog.all().find((e) => e.type === "time").value;
  assert.ok([chosen, localTime()].includes(edited));
  await dialog.btn("Save").onclick();
  assert.equal(p.rows[0].day, day);
  assert.equal(p.rows[0].time, edited);
  const side = draftView(p, "2001-06-01", workspace.rightSplit);
  await side.contentEl.btn("Now").onclick();
  assert.match(
    side.contentEl.all().find((e) => e.type === "time").value,
    /^\d{2}:\d{2}$/,
  );
});

test("Mobile entry follows keyboard resize and viewport scrolling until closed", async () => {
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  platform.isMobile = true;
  try {
    p.quick();
    const entryModal = dialog.modal;
    const viewport = entryModal.containerEl.win.visualViewport;
    viewport.height = 512;
    viewport.offsetTop = 0;
    viewport.dispatchEvent(new Event("resize"));
    assert.equal(entryModal.props["--db-visible-height"], "512px");
    viewport.offsetTop = 64;
    viewport.dispatchEvent(new Event("scroll"));
    assert.equal(entryModal.props["--db-visible-top"], "64px");
    entryModal.close();
    const last = entryModal.props;
    viewport.dispatchEvent(new Event("resize"));
    viewport.dispatchEvent(new Event("scroll"));
    assert.equal(entryModal.props, last);
  } finally {
    platform.isMobile = false;
  }
});

test("Toolbar stamps use local time, current formats and the active selection", async () => {
  const p = await draftPlugin();
  p.quick("abc");
  const input = dialog.all().find((e) => e.tag === "textarea");
  const stamp = (name) =>
    dialog
      .all()
      .find((e) => e.attr?.["aria-label"] === name)
      .onclick();
  const now = require("moment").utc([2026, 11, 25, 13, 45, 9]).local();
  input.selectionStart = 1;
  input.selectionEnd = 2;
  input.setRangeText = (text, start, end, mode) => {
    assert.equal(mode, "end");
    input.value = input.value.slice(0, start) + text + input.value.slice(end);
    input.selectionStart = input.selectionEnd = start + text.length;
  };
  let changes = 0;
  input.dispatchEvent = (e) => {
    assert.equal(e.type, "input");
    changes++;
    input.oninput();
  };
  stamp("Insert date");
  assert.equal(input.value, "a" + now.format("YYYY-MM-DD") + "c");
  assert.equal(input.selectionStart, 11);
  assert(input.focused);
  await p.tab.setControlValue("timeStampFormat", " HH:mm:ss");
  stamp("Insert time");
  assert.equal(input.value, "a" + now.format("YYYY-MM-DD HH:mm:ss") + "c");
  await p.tab.setControlValue("dateStampFormat", "DD.MM.YYYY HH:mm");
  input.selectionStart = 0;
  input.selectionEnd = input.value.length;
  stamp("Insert date");
  assert.equal(input.value, now.format("DD.MM.YYYY HH:mm"));
  await p.tab.setControlValue("timeStampFormat", "");
  input.selectionStart = input.selectionEnd = 0;
  stamp("Insert time");
  assert.equal(input.value, now.format("HH:mmDD.MM.YYYY HH:mm"));
  input.readOnly = true;
  stamp("Insert date");
  assert.equal(changes, 4);
  dialog.modal.close();
});

test("Copy code keeps whitespace and isolates each rendered block", async () => {
  const p = await draftPlugin();
  const day = "2026-12-22";
  const blocks = ["  const x = 1;\n\n\treturn x;\n", "  <div>&</div>  \n"];
  p.rows = [
    {
      day,
      id: "copy",
      time: "12:30",
      k: 5,
      p: "",
      share: false,
      t: blocks.map((code) => "```js\n" + code + "```").join("\nOther text\n"),
    },
  ];
  const view = draftView(p, day);
  await Promise.resolve();
  const buttons = view.contentEl
    .all()
    .filter((el) => el.cls === "copy-code-button");
  assert.equal(buttons.length, 2);
  for (const [index, button] of buttons.entries()) {
    const event = new Event("click", { bubbles: true, cancelable: true });
    await button.onclick(event);
    assert(event.defaultPrevented && event.cancelBubble);
    assert.equal(clipboard.text, blocks[index]);
  }
  await view.onClose();
});

test("Entry shortcuts follow desktop and mobile preferences across layouts and preserve drafts", async () => {
  const p = await draftPlugin(undefined, { hints: true });
  const check = (input, save, mods, expected) => {
    let clicked = false,
      prevented = false;
    save.click = () => {
      clicked = true;
    };
    input.onkeydown({
      key: "Enter",
      code: "Enter",
      preventDefault() {
        prevented = true;
      },
      ...mods,
    });
    assert.equal(clicked, expected, JSON.stringify(mods));
    assert.equal(prevented, expected);
  };
  try {
    for (const mac of [false, true]) {
      platform.isMacOS = mac;
      const mod = mac ? { metaKey: true } : { ctrlKey: true };
      const label = mac ? "⌘ Return" : "Ctrl+Enter";
      const definitions = p.tab.getSettingDefinitions().flatMap((g) => g.items);
      assert(
        definitions
          .find((d) => d.control?.key === "desktopEnter")
          .control.options.multiline.includes(label),
      );
      for (const parent of [workspace.rootSplit, workspace.rightSplit]) {
        p.settings.desktopEnter = "quick";
        const v = draftView(p, "2026-12-23", parent);
        leaves.push({ view: v });
        const input = v.captureInput;
        input.value = "Черновик Draft";
        const save = v.contentEl
          .all()
          .find((e) => e.attr?.["aria-label"] === "Log ↵");
        assert.equal(save.icon, "send");
        assert(!save.textContent);
        check(input, save, {}, true);
        check(input, save, { shiftKey: true }, false);
        check(input, save, { isComposing: true }, false);
        check(input, save, { altKey: true }, false);
        check(input, save, mod, true);
        await p.tab.setControlValue("desktopEnter", "multiline");
        assert.equal(v.captureInput.value, "Черновик Draft");
        assert(input.title.includes(label));
        assert.equal(save.icon, "send");
        assert(
          v.contentEl
            .querySelector(".wl-hint")
            .textContent.includes(input.title),
        );
        check(input, save, {}, false);
        check(input, save, { shiftKey: true }, false);
        check(input, save, mod, true);
        check(input, save, mac ? { ctrlKey: true } : { metaKey: true }, false);
        await p.tab.setControlValue("desktopEnter", "reverse");
        assert(input.title.includes(mac ? "⇧ Return" : "Shift+Enter"));
        check(input, save, {}, false);
        check(input, save, { shiftKey: true }, true);
        check(input, save, { ...mod, code: "NumpadEnter" }, true);
        leaves.pop();
        await v.onClose();
      }
    }
    platform.isMacOS = false;
    platform.isMobile = true;
    platform.isIosApp = true;
    await p.tab.setControlValue("mobileEnter", "multiline");
    p.quick("Текст");
    const input = dialog.all().find((e) => e.tag === "textarea");
    const save = dialog.btn("Log");
    assert.equal(save.icon, "send");
    assert(!save.textContent);
    assert(input.title.includes("⌘ Return"));
    check(input, save, {}, false);
    check(input, save, { shiftKey: true }, false);
    check(input, save, { metaKey: true }, true);
    dialog.modal.close();
  } finally {
    platform.isMobile = false;
    platform.isIosApp = false;
    platform.isMacOS = false;
    leaves.length = 0;
  }
});

test("Editing keeps shortcuts already saved in the text and applies new ones", async () => {
  files.clear();
  saved = undefined;
  leaves.length = 0;
  const day = "2026-12-20";
  const path = "DayBrief/2026/12/2026-12-20.md";
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  vault.create(
    path,
    "- 10:00 · Blocker [urgent] – ? Fix login #api <!-- wl:a1 report -->\n",
  );
  await p.refresh();
  const before = files.get(path).data;
  p.quick("", p.rows[0]);
  await dialog.btn("Save").onclick();
  assert.equal(files.get(path).data, before);

  p.quick("", p.rows[0]);
  const input = dialog.all().find((e) => e.tag === "textarea");
  await dialog.btn("Done").onclick();
  assert.equal(input.value, "? Fix login #api");
  input.value += " #later";
  await dialog.btn("Save").onclick();
  assert.equal(p.rows[0].day, day);
  assert.equal(p.rows[0].t, "? Fix login #api");
  assert.equal(p.rows[0].p, "later");
  assert.equal(p.rows[0].k, 0);
});

test("A day accepts entries after its last one is deleted or a legacy close, foreign notes stay protected", async () => {
  files.clear();
  saved = undefined;
  const day = "2026-12-20";
  const path = "DayBrief/2026/12/2026-12-20.md";
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  const own = "# " + day + "\n\nMy text\n\n";
  vault.create(path, own + "- 10:00 · Done – A <!-- wl:a1 report -->\n");
  await p.refresh();
  await p.change(p.rows[0]);
  assert(files.get(path).data.startsWith(own));
  await p.patch(day, (md) => md + "added");
  assert.match(files.get(path).data, /added$/);

  files.get(path).data = "# " + day + "\n\n<!-- worklog:closed -->\n";
  await p.patch(day, (md) => md + "added");
  assert.match(files.get(path).data, /added$/);

  files.get(path).data = own;
  await assert.rejects(async () => p.patch(day, (md) => md + "added"));
  assert.equal(files.get(path).data, own);
});

test("Typed dates wait for Enter or blur, picked dates apply at once", async () => {
  files.clear();
  saved = undefined;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  const view = p.factory({ app: p.app, getRoot: () => workspace.rootSplit });
  await view.onOpen();
  const visited = [];
  const navigate = view.navigate.bind(view);
  view.navigate = (day, summary) => {
    visited.push(day);
    navigate(day, summary);
  };
  const find = () => view.contentEl.all().find((e) => e.type === "date");
  let d = find();
  for (const value of ["0002-11-15", "0020-11-15", "2025-11-15"]) {
    d.listenerkeydown({ key: "2" });
    d.value = value;
    d.listenerchange();
  }
  assert.deepEqual(visited, []);
  d.listenerkeydown({ key: "Enter", preventDefault() {} });
  assert.deepEqual(visited, ["2025-11-15"]);
  d = find();
  d.value = "2025-11-20";
  d.listenerchange();
  assert.deepEqual(visited, ["2025-11-15", "2025-11-20"]);
  d = find();
  d.listenerkeydown({ key: "1" });
  d.value = "2025-11-21";
  d.listenerblur();
  await new Promise((done) => setTimeout(done, 230));
  assert.equal(visited.at(-1), "2025-11-21");
});

test("Search waits for a pause and draws matches in batches", async () => {
  files.clear();
  saved = undefined;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  vault.create(
    "DayBrief/2026/12/2026-12-20.md",
    Array.from(
      { length: 250 },
      (_, i) => `- 10:00 · Done – Task ${i} <!-- wl:id-${i} report -->\n`,
    ).join(""),
  );
  await p.refresh();
  const view = p.factory({ app: p.app, getRoot: () => workspace.rootSplit });
  await view.onOpen();
  view.navigate("2026-12-19", false);
  const items = () =>
    view.contentEl.all().filter((e) => e.cls?.includes("wl-item") && !e.removed)
      .length;
  const more = () =>
    view.contentEl.all().find((e) => e.cls === "db-more" && !e.removed);
  const search = view.contentEl.all().find((e) => e.type === "search");
  search.value = "task";
  search.oninput();
  assert.equal(items(), 0);
  await new Promise((done) => setTimeout(done, 230));
  assert.equal(items(), 100);
  assert.equal(more().textContent, "Show more · 150");
  await more().onclick();
  assert.equal(items(), 200);
  view.update();
  assert.equal(items(), 200);
  await more().onclick();
  assert.equal(items(), 250);
  assert.equal(more(), undefined);

  // A link to an entry beyond the first batch still reaches it.
  view.jump("2026-12-20", "id-200");
  assert.equal(items(), 201);
  assert(view.contentEl.all().some((e) => e.scrolled === "center"));
});

test("A failed refresh after saving does not invite a duplicate entry", async () => {
  files.clear();
  saved = undefined;
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  await p.refresh();
  p.quick("Once");
  const original = vault.cachedRead;
  vault.cachedRead = () => {
    throw new Error("read failed");
  };
  try {
    await dialog.btn("Log ↵").onclick();
  } finally {
    vault.cachedRead = original;
  }
  assert.equal(errors.pop()[1].message, "read failed");
  assert.equal(dialog, null);
  assert.equal([...files.values()][0].data.match(/Once/g).length, 1);
  await p.refresh();
  assert.equal(p.rows.length, 1);
});

test("A selected quote stays a quote, including after draft recovery", async () => {
  files.clear();
  saved = undefined;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  await p.refresh();
  p.quick("> quoted\n> twice");
  p.onunload();
  const copy = new moduleMock.exports.default();
  copy.app = p.app;
  await copy.onload();
  await copy.refresh();
  copy.quick();
  assert.equal(dialog.querySelector(".wl-entry").value, "> quoted\n> twice");
  await dialog.btn("Log ↵").onclick();
  assert.equal(copy.rows[0].t, "> quoted\n> twice");
  assert.equal(copy.rows[0].k, 0);

  copy.quick("> quoted");
  const input = dialog.querySelector(".wl-entry");
  input.value = "";
  input.oninput();
  input.value = "> typed";
  input.oninput();
  await dialog.btn("Log ↵").onclick();
  const typed = copy.rows.find((x) => x.t === "typed");
  assert.equal(typed.k, 2);
});

test("Settings changed on another device apply without a restart", async () => {
  files.clear();
  saved = undefined;
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  await p.refresh();
  const view = p.factory({ app: p.app, getRoot: () => workspace.rootSplit });
  leaves.push({ view });
  await view.onOpen();
  view.captureInput.value = "Keep typing";
  vault.create(
    "Other/2026/12/2026-12-20.md",
    "- 10:00 · Done – Remote <!-- wl:r1 report -->\n",
  );
  const settings = p.settings;
  saved = { ...settings, root: "Other", project: "Remote project" };
  await p.onExternalSettingsChange();
  assert.equal(p.settings, settings);
  assert.equal(p.rows[0].t, "Remote");
  assert.equal(p.journalPath("2026-12-21"), "Other/2026/12/2026-12-21.md");
  assert.equal(view.captureInput.value, "Keep typing");
  await p.tab.setControlValue("hints", false);
  assert.equal(saved.root, "Other");
  assert.equal(saved.project, "Remote project");

  saved = { ...saved, root: "../bad" };
  await p.onExternalSettingsChange();
  assert.match(errors.pop()[1].message, /folder path/);
  assert.equal(p.settings.root, "Other");
  saved = null;
  await p.onExternalSettingsChange();
  assert.equal(p.settings.root, "Other");
  leaves.length = 0;
});

test("Only files of the current journal trigger a refresh", async () => {
  files.clear();
  saved = undefined;
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  const events = {};
  const watched = { ...vault, on: (name, fn) => (events[name] = fn) };
  p.app = { vault: watched, workspace };
  await p.onload();
  await p.refresh();
  let count = 0;
  p.refresh = async () => {
    count++;
  };
  const fires = async (name, ...args) => {
    count = 0;
    events[name](...args);
    await new Promise((done) => setTimeout(done, 380));
    return count;
  };
  const file = "2026/12/2026-12-20.md";
  assert.equal(await fires("modify", { path: "Diary/" + file }), 0);
  assert.equal(await fires("modify", { path: "Archive/DayBrief/" + file }), 0);
  assert.equal(await fires("modify", { path: "DayBrief/" + file }), 1);
  // Deleting the current file brings the legacy one back, so it must count.
  vault.create("Worklog/" + file, "");
  assert.equal(await fires("delete", { path: "DayBrief/" + file }), 1);
  assert.equal(await fires("modify", { path: "Worklog/" + file }), 1);
  assert.equal(
    await fires("rename", { path: "Diary/" + file }, "DayBrief/" + file),
    1,
  );
  p.settings.root = "Work";
  assert.equal(await fires("modify", { path: "DayBrief/" + file }), 0);
  assert.equal(await fires("modify", { path: "Work/" + file }), 1);
  p.settings.root = "/";
  assert.equal(await fires("modify", { path: file }), 1);
  p.onunload();
});

test("Typing in text settings redraws the journal once or not at all", async () => {
  files.clear();
  saved = undefined;
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  const view = p.factory({ app: p.app, getRoot: () => workspace.rootSplit });
  leaves.push({ view });
  await view.onOpen();
  let draws = 0;
  const draw = view.draw.bind(view);
  view.draw = () => {
    draws++;
    draw();
  };
  const pause = () => new Promise((done) => setTimeout(done, 430));
  for (const value of ["D", "DD", "DD.MM"])
    await p.tab.setControlValue("dateStampFormat", value);
  await pause();
  assert.equal(draws, 0);
  assert.equal(saved.dateStampFormat, "DD.MM");
  for (const value of ["A", "At", "Atlas"])
    await p.tab.setControlValue("project", value);
  assert.equal(draws, 0);
  assert.equal(saved.project, "Atlas");
  await pause();
  assert.equal(draws, 1);
  assert.equal(
    view.contentEl.all().find((e) => e.placeholder === "+ Project").value,
    "Atlas",
  );
  await p.tab.setControlValue("showCategories", false);
  assert.equal(draws, 2);
  p.onunload();
  leaves.length = 0;
});

const dayView = async (rows) => {
  files.clear();
  saved = undefined;
  leaves.length = 0;
  const p = new moduleMock.exports.default();
  p.app = { vault, workspace };
  await p.onload();
  vault.create("DayBrief/2026/12/2026-12-16.md", rows.join("\n") + "\n");
  await p.refresh();
  const view = p.factory({ app: p.app, getRoot: () => workspace.rootSplit });
  await view.onOpen();
  view.navigate("2026-12-16", false);
  leaves.push({ view });
  const blocks = () =>
    Object.fromEntries(
      view.contentEl
        .all()
        .filter((e) => e.cls?.startsWith("db-block "))
        .map((block) => [
          block.querySelector(".db-block-title").children.at(-2).textContent +
            " " +
            block.querySelector(".db-block-count").textContent,
          block
            .all()
            .filter((e) => e.cls === "db-note")
            .map((e) => e.textContent),
        ]),
    );
  return { p, view, blocks };
};
test("A day shows blockers, then the timeline, then entries without a time", async () => {
  const from = "from=2026-12-15";
  const { p, view, blocks } = await dayView([
    "- 17:00 · Note – Late <!-- wl:a report -->",
    "- --:-- · Planned – Off <!-- wl:b report -->",
    "- 00:00 · Done – Carried done <!-- wl:c report " + from + " -->",
    "- 00:00 · In progress – Carried now <!-- wl:d report " + from + " -->",
    "- 09:00 · Blocker – Stuck <!-- wl:e report -->",
    "- 08:00 · Meeting – Early <!-- wl:f report -->",
  ]);
  const before = {
    "Needs attention 1": ["Stuck"],
    "Timeline 2": ["Early", "Late"],
    "No time 3": ["Carried now", "Carried done", "Off"],
  };
  assert.deepEqual(blocks(), before);

  // Change the blocker to Done from the menu, then take it back.
  const message = notices.length;
  await view.contentEl.querySelector(".db-kind").onclick();
  assert.equal(
    Menu.last.names().join(),
    "Done,Planned,In progress,Blocker,Meeting,Note",
  );
  assert(Menu.last.items[3].checked);
  const done = Menu.last.items[0].run();
  await done;
  await p.refresh();
  assert.deepEqual(blocks(), {
    "Timeline 3": ["Early", "Stuck", "Late"],
    "No time 3": ["Carried now", "Carried done", "Off"],
  });
  assert.equal(p.rows.find((x) => x.id === "e").time, "09:00");
  const notice = notices[message];
  assert.equal(notice.text, "Blocker → Done");
  await notice.messageEl.btn("Undo").onclick();
  assert.deepEqual(blocks(), before);
  assert.equal(notices.length, message + 1);

  // The dot marks an open entry as done.
  await view.contentEl.btn("Mark as done").onclick();
  assert.equal(p.rows.find((x) => x.id === "e").k, 0);

  // Undo leaves an entry alone when it has changed again.
  const stale = notices.at(-1);
  await p.change(
    p.rows.find((x) => x.id === "e"),
    { ...p.rows.find((x) => x.id === "e"), k: 2 },
  );
  await stale.messageEl.btn("Undo").onclick();
  assert.equal(p.rows.find((x) => x.id === "e").k, 2);
});
test("More than five carried entries fold without hiding new entries", async () => {
  const { view, blocks } = await dayView([
    ...Array.from(
      { length: 7 },
      (_, i) =>
        `- 00:00 · Planned – Carried ${i} <!-- wl:c${i} report from=2026-12-15 -->`,
    ),
    "- --:-- · Planned – New <!-- wl:n report -->",
  ]);
  const shown = () => blocks()["No time 8"];
  assert.equal(shown().length, 6);
  assert.equal(shown().at(-1), "New");
  await view.contentEl.btn("Show 2 more").onclick();
  assert.equal(shown().length, 8);
  await view.contentEl.btn("Show less").onclick();
  assert.equal(shown().length, 6);
  // A link to a folded entry unfolds the list.
  view.jump("2026-12-16", "c6");
  assert.equal(shown().length, 8);
});

test("The entry form offers known projects and keeps the preview button visible", async () => {
  const p = await draftPlugin(undefined, { root: "Projects", toolbar: "off" });
  const v = draftView(p, "2099-07-10");
  const form = v.contentEl;
  const project = form
    .all()
    .find((e) => e.attr?.["aria-label"] === "+ Project");
  project.suggest.selectSuggestion({ name: "Mobile app", kind: "project" });
  assert.equal(project.value, "Mobile app");
  assert(v.captureInput.focused);
  assert.equal(form.querySelector(".db-format").hidden, true);
  const eye = form.all().find((e) => e.cls?.includes("db-eye"));
  assert(!eye.hidden);
  assert(!form.querySelector(".db-format").contains(eye));
  await form.btn("Blocker").onclick();
  assert.equal(form.btn("Blocker").attr["aria-pressed"], "true");
  assert.equal(form.btn("Done").attr["aria-pressed"], "false");
});
