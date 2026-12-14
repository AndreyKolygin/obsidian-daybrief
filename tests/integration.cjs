const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
let dialog;
class MockElement {
  constructor() {
    this.children = [];
    this.value = "";
    this.validity = { valid: true };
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
  querySelectorAll(s) {
    return this.all().filter((e) => e.tag === s);
  }
  querySelector(s) {
    return this.all().find((c) => c.cls === s.slice(1));
  }
  btn(t) {
    return this.all().find((c) => c.tag === "button" && c.textContent === t);
  }
}
class Modal {
  constructor() {
    this.modalEl = new MockElement();
    this.contentEl = new MockElement();
  }
  setTitle() {}
  open() {
    dialog = this.contentEl;
  }
  close() {
    dialog = null;
  }
}
let saved;
class PluginSettingTab {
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
vm.runInNewContext(fs.readFileSync("main.js", "utf8"), {
  module: moduleMock,
  require: () => ({
    PluginSettingTab,
    Modal,
    ItemView,
    TFile,
    Plugin: MockPlugin,
    Notice: class {},
    setIcon() {},
  }),
  URL,
  crypto: require("node:crypto"),
  window: { setInterval() {} },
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
    await dialog.btn("Записать ↵").onclick();
    assert.equal(dialog, null);
  }
  assert.equal(p.rows.length, 5);
  const day = p.rows[0].day;
  await view.contentEl.btn("Завершить рабочий день").onclick();
  const draft = dialog.all().find((c) => c.tag === "textarea");
  assert.match(draft.value, /Согласовал/);
  assert.doesNotMatch(draft.value, /Личное|Встреча/);
  await dialog.btn("Сохранить в Markdown").onclick();
  await dialog.btn("Завершить день").onclick();
  assert.equal(p.rows.length, 7);
  assert(p.finished.has(day));
  await p.finish(day);
  await dialog.btn("Завершить день").onclick();
  assert.equal(p.rows.length, 7);
  assert.equal(files.size, 3);
  const copy = new moduleMock.exports.default();
  copy.app = p.app;
  await copy.refresh();
  assert.equal(copy.rows.length, 7);
  assert.equal(copy.rows.filter((x) => x.from).length, 2);
  view.navigate(day, true);
  assert(view.contentEl.btn("Копировать"));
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
    12,
  );
  const groups = p.tab.getSettingDefinitions();
  assert.equal(
    groups.map((g) => g.heading).join("|"),
    "Storage|Journal|New entries|Reports|End of day",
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
    skipWeekend: true,
    hints: false,
  }))
    await p.tab.setControlValue(k, v);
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
  assert.equal(dialog.btn("Личное").attr["aria-pressed"], "true");
  inputs[0].value = "Проверка настроек";
  await dialog.btn("Записать ↵").onclick();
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
  assert.match(files.get(path).data, /Готово/);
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
  await dialog.btn("Записать ↵").onclick();
  assert.equal(p.rows.length, 1);
  const day = p.rows[0].day;
  assert(
    files.has(
      root + "/" + day.slice(0, 4) + "/" + day.slice(5, 7) + "/" + day + ".md",
    ),
  );
  const el = new MockElement();
  p.preview(el, "Отчёт", day, day);
  await el.btn("Сохранить в Markdown").onclick();
  assert.equal(files.get(root + "/Reports/" + day + ".md").data, "Отчёт");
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
  await pick(view.contentEl, "Изменить категорию записи", 0);
  assert.equal(entry().share, false);
  await pick(view.contentEl, "Изменить категорию записи", 1);
  assert.equal(entry().share, true);
  assert.deepEqual(errors, []);
});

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
  const active = (form, label) =>
    form.btn(label).attr["aria-pressed"] === "true";
  const input = () => dialog.all().find((e) => e.tag === "textarea");
  await p.tab.setControlValue("category", "personal");
  assert(active(view.contentEl, "Личное"));
  p.quick("Сверка #CRM");
  assert(active(dialog, "Личное"));
  await dialog.btn("Записать ↵").onclick();
  assert.equal(p.rows[0].share, false);
  await p.tab.setControlValue("category", "work");
  p.quick("? Записка #CRM");
  assert(active(dialog, "Рабочее"));
  await dialog.btn("Записать ↵").onclick();
  assert(p.rows.find((x) => x.t === "Записка").share);
  p.quick();
  await dialog.btn("Личное").onclick();
  input().value = "@ Обсуждение #CRM";
  input().oninput();
  assert(active(dialog, "Личное"));
  await dialog.btn("Записать ↵").onclick();
  const edit = p.rows.find((x) => x.t === "Обсуждение");
  assert(!edit.share);
  p.quick("", edit);
  assert(active(dialog, "Личное"));
  await dialog.btn("Рабочее").onclick();
  await dialog.btn("Сохранить").onclick();
  assert(p.rows.find((x) => x.t === "Обсуждение").share);
  const visible = (t) => view.contentEl.all().some((e) => e.textContent === t);
  await pick(view.contentEl, "Категория записей", 1);
  assert(visible("Сверка") && !visible("Записка"));
  await pick(view.contentEl, "Категория записей", 2);
  assert(!visible("Сверка") && visible("Записка") && visible("Обсуждение"));
  await pick(view.contentEl, "Статус", 6);
  assert(visible("Записка") && !visible("Обсуждение"));
  await pick(view.contentEl, "Статус", 0);
  await pick(view.contentEl, "Категория записей", 0);
  assert(visible("Сверка") && visible("Записка"));
  const copy = new moduleMock.exports.default();
  copy.app = p.app;
  await copy.onload();
  assert.equal(copy.settings.category, "work");
  await p.tab.setControlValue("category", "auto");
  p.quick("? Внутренняя заметка");
  assert(active(dialog, "Личное"));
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
      const [buttons, time] = tools.children;
      assert.equal(
        buttons.children.map((b) => b.attr["aria-label"]).join(","),
        "Изменить,Перенести на другую дату,Удалить",
      );
      assert.equal(time.cls, "wl-time");
      assert.match(time.textContent, /^\d\d:\d\d$/);
    };
    check();
    const search = view.contentEl.all().find((e) => e.type === "search");
    search.value = "Сверка";
    search.oninput();
    check();
  }
});
test("Многострочная заметка из выделения, открытие, ссылки и редактирование", async () => {
  leaves.length = 0;
  saved = { root: "Заметки" };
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
  await dialog.btn("Записать ↵").onclick();
  assert.equal(p.rows[0].t, t);
  const view = p.factory({ app: p.app, getRoot: () => workspace.rightSplit });
  await view.onOpen();
  const links = view.contentEl.all().filter((e) => e.tag === "a");
  assert.equal(links[0].attr.href, "https://example.org/plan");
  assert.equal(links[0].textContent, "План");
  assert.equal(links[1].attr.href, "https://example.org/test?x=2");
  p.quick("", p.rows[0]);
  assert.equal(field().value, t);
  field().value += "\nОбновлено";
  await dialog.btn("Сохранить").onclick();
  assert.equal(p.rows[0].t, t + "\nОбновлено");
  assert.equal(p.rows.length, 1);
});
test("Подсказки, открытие внутренней ссылки, подпись переноса и отсутствие ложного времени", async () => {
  leaves.length = 0;
  saved = { root: "Ссылки" };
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
      view.contentEl.querySelector(".db-from").textContent,
      "↪ Из 2026-03-01",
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
    await pick(v.contentEl, "Категория записей", 2);
    await pick(v.contentEl, "Статус", 1);
    const back = v.contentEl.btn("↪ Из " + original.day);
    v.captureInput.value = "Черновик";
    await back.onclick();
    assert.equal(v.day, moved.day);
    assert.equal(v.captureInput.value, "Черновик");
    v.captureInput.value = "";
    await back.onclick();
    assert.equal(v.day, original.day);
    const focus = v.contentEl.all().filter((el) => el.scrolled === "center");
    assert.equal(focus.length, 1);
    assert(focus[0].focused);
    const forward = focus[0].btn("→ " + moved.day);
    assert(forward);
    await forward.onclick();
    assert(
      v.contentEl
        .all()
        .find((el) => el.focused && el.scrolled === "center")
        .btn("↪ Из " + original.day),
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
  await pick(view.contentEl, "Категория записей", 2);
  await p.tab.setControlValue("showCategories", false);
  assert.equal(view.categoryFilter, 0);
  assert(view.contentEl.querySelector(".db-category").hidden);
  assert(
    view.contentEl
      .all()
      .find((e) => e.attr?.["aria-label"] === "Категория записей").hidden,
  );
  const add = async (text, expected) => {
    p.quick(text);
    assert(dialog.querySelector(".db-category").hidden);
    await dialog.btn("Записать ↵").onclick();
    assert.equal(p.rows.at(-1).share, expected);
  };
  await add("Черновик", false);
  await p.tab.setControlValue("category", "work");
  await add("? Результат", true);
  p.quick("", p.rows[0]);
  await dialog.btn("Сохранить").onclick();
  assert.equal(p.rows[0].share, false);
  await p.tab.setControlValue("category", "auto");
  await add("@ Обсудили", true);
  await add("? Напоминание", false);
  assert(
    view.contentEl
      .all()
      .filter((e) => e.attr?.["aria-label"] === "Изменить категорию записи")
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
      .find((e) => e.attr?.["aria-label"] === "Перенести на другую дату");
    await icon.onclick();
    const date = dialog.all().find((e) => e.type === "date");
    date.value = day;
    date.oninput();
    assert.equal(dialog.btn("Перенести").disabled, true);
    await dialog.btn("Отмена").onclick();
    assert.equal(p.rows.length, 2);
  }
  p.chooseMove(x);
  const date = dialog.all().find((e) => e.type === "date");
  date.value = dest;
  date.oninput();
  assert.equal(dialog.btn("Перенести").disabled, false);
  await dialog.btn("Перенести").onclick();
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
  await assert.rejects(p.moveOne(x, "2026-12-16"), /изменили/);
  await assert.rejects(p.moveOne(moved, day), /уже есть/);
  await p.moveOne(moved, before);
  assert.equal(p.rows.length, 4);
  assert.equal(p.rows.find((r) => r.day === before).from, dest);
  assert.equal(p.finished.size, 0);
  await p.finish(day);
  assert.equal(dialog.all().filter((e) => e.type === "checkbox").length, 1);
  await dialog.btn("Завершить день").onclick();
  assert.equal(p.rows.filter((r) => r.id === "plan").length, 3);
  assert.equal(p.rows.filter((r) => r.id === "other").length, 2);
  assert(p.finished.has(day));
  assert.deepEqual(errors, []);
});
