const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  entryTime,
  journalOrder,
  linkParts,
  append,
  read,
  replace,
  transfer,
  period,
  report,
  parseInput,
  plus,
  latest,
  line,
  projectChoices,
  recentProjects,
  Picked,
  projectScope,
  scopeProjects,
} = require("../core");
const a = "2026-12-31",
  b = "2027-01-01";
/** @type {import("../core").Row} */
const item = {
  day: a,
  id: "abc-1",
  time: "12:34",
  k: 1,
  p: "CRM",
  t: "Проверить [[Заявки]] – финал",
  share: true,
};
const text = append("# День\r\nВручную  \r\n", [item]);
const [x] = read(text, a);
test("Календарь на границах года, месяца и перехода часов", () => {
  assert.equal(plus(a, 1), b);
  assert.deepEqual(period(b, 1), ["2026-12-28", "2027-01-03"]);
  assert.deepEqual(period("2024-02-08", 2), ["2024-02-01", "2024-02-29"]);
  assert.equal(plus("2026-03-28", 1), "2026-03-29");
  assert.equal(plus("0002-12-27", 1), "0002-12-28");
});
test("Все сокращения и многострочный ввод", () => {
  for (const [i, p] of [..."+>!@?"].entries())
    assert.deepEqual(parseInput(p + " Тест\nномер #Проект-1", 0, ""), {
      k: i + 1,
      p: "Проект-1",
      t: "Тест\nномер",
    });
});
test("Markdown сохраняет ручной текст, статус и ссылки", () => {
  assert.equal(x.t, item.t);
  assert.equal(x.p, item.p);
  assert.equal(append(text, [x]), text);
  const changed = replace(text, x, { ...x, k: 0 });
  assert.equal(read(changed, a)[0].k, 0);
  assert.throws(() => replace(changed, x));
  assert.equal(replace(text, x), "# День\r\nВручную  \r\n");
  for (const k of [0, 1, 2, 3, 4, 5]) {
    const y = { ...item, k, p: "", share: false };
    assert.equal(line(read(line(y), a)[0]), line(y));
  }
});
test("Выборочный перенос, повторное завершение и цепочка", () => {
  const other = { ...x, id: "two", k: 3 },
    complete = { ...x, id: "done", k: 0 };
  const rows = [x, other, complete];
  const copy = transfer(rows, [x, complete], b);
  assert.equal(copy.length, 1);
  assert.equal(copy[0].id, x.id);
  assert.equal(transfer(rows, [x], a).length, 0);
  const tomorrow = read(append("", copy), b);
  assert.equal(tomorrow[0].from, a);
  const all = rows.concat(tomorrow);
  assert.equal(transfer(all, [x], b).length, 0);
  assert.equal(transfer(all, [x], plus(b, 1)).length, 0);
  assert.equal(transfer(all, tomorrow, plus(b, 1)).length, 1);
  assert.equal(latest(all).length, 3);
});
test("Последняя версия в периоде и исключение личных записей", () => {
  const rows = [
    x,
    { ...x, day: b, k: 0 },
    { ...x, id: "z", share: false, t: "Секрет" },
  ];
  const weekly = report(rows, a, b);
  assert.match(weekly, /Completed/);
  assert.doesNotMatch(weekly, /Planned|Секрет/);
  assert.match(report(rows, a, a), /Planned/);
  assert.equal(report(rows, a, b, new Picked(["другой"])), "");
  rows[1].share = false;
  assert.equal(report(rows, a, b), "");
});
test("Reports combine several projects or leave them out", () => {
  const rows = ["CRM", "Atlas", "HR", ""].map((p, i) => ({
    ...item,
    id: "p" + i,
    p,
    t: "Task " + i,
  }));
  /** @param {string[]} names */
  const pick = (names, not = false) => {
    const picked = new Picked(names);
    picked.not = not;
    return picked;
  };
  /** @param {string} text */
  const tasks = (text) =>
    text
      .match(/Task \d/g)
      ?.sort()
      .join() ?? "";
  const one = report(rows, a, a, pick(["CRM"]));
  assert.equal(tasks(one), "Task 0");
  assert.ok(one.startsWith("# Work report · " + a + " · CRM\n"));
  assert.ok(!one.includes("**CRM**"));
  const two = report(rows, a, a, pick(["CRM", "HR"]));
  assert.equal(report(rows, a, a, pick(["HR", "CRM"])), two);
  assert.equal(tasks(two), "Task 0,Task 2");
  assert.ok(two.startsWith("# Work report · " + a + " · CRM, HR\n"));
  assert.ok(two.includes("**CRM**") && two.includes("**HR**"));
  // Excluded projects are not named, and entries without a project stay.
  const rest = report(rows, a, a, pick(["CRM", "HR"], true));
  assert.equal(tasks(rest), "Task 1,Task 3");
  assert.doesNotMatch(rest, /CRM|HR/);
  assert.ok(rest.includes("**Atlas**"));
  assert.equal(report(rows, a, a, pick([], true)), report(rows, a, a));

  assert.deepEqual(projectScope(pick([], true)), [""]);
  assert.deepEqual(projectScope(pick(["CRM"])), ["CRM"]);
  assert.deepEqual(
    projectScope(pick(["HR", "CRM"])),
    projectScope(pick(["CRM", "HR"])),
  );
  for (const picked of [pick([]), pick(["CRM"]), pick(["A, B", "C"], true)]) {
    const restored = scopeProjects(projectScope(picked));
    assert.deepEqual([...restored], [...picked]);
    assert.equal(restored.not, picked.not);
  }
});
test("Разделители Markdown и совместимость со старыми дневниками", () => {
  const md = line(item);
  assert.match(md, / – /);
  for (const sep of ["–", "-", "\u2014"]) {
    assert.equal(read(md.replace(" – ", " " + sep + " "), a)[0].t, item.t);
  }
  assert.doesNotMatch(md + report([item], a, b), /\u2014/);
});
test("Абзацы, ссылки, перенос дня, изменение и удаление блока без потери соседних строк", () => {
  const note = {
    ...item,
    id: "multi",
    t: "Итоги\n\n- [План](https://example.org/a_(b))\n  Детали\nhttps://example.org/?a=1&b=2#test",
  };
  for (const nl of ["\n", "\r\n"]) {
    const header = "# День" + nl + "Вручную  " + nl;
    const last = { ...item, id: "last" };
    const md = append(header, [item, note, last]);
    const rows = read(md, a);
    assert.deepEqual(
      rows.map((x) => x.t),
      [item.t, note.t, item.t],
    );
    assert.equal(append(md, [note]), md);
    assert.equal(replace(md, rows[1]), append(header, [item, last]));
    assert.equal(
      replace(md, rows[1], { ...note, t: "Одна строка" }),
      append(header, [item, { ...note, t: "Одна строка" }, last]),
    );
    assert.throws(() => replace(md.replace("Детали", "Правка"), rows[1]));
    assert.equal(
      read(append("", transfer(rows, [rows[1]], b)), b)[0].t,
      note.t,
    );
    assert.match(
      report(rows, a, b),
      /Итоги {2}\n\n {2}- \[План\]\(https:\/\/example.org\/a_\(b\)\)/,
    );
  }
});
test("Адреса с параметрами, скобками и точкой в конце предложения", () => {
  const parts = linkParts(
    "См. [План](https://example.org/a_(b))\n(http://example.com/a?b=3#test).",
  );
  assert.deepEqual(
    parts.filter((x) => x.href),
    [
      { text: "План", href: "https://example.org/a_(b)" },
      {
        text: "http://example.com/a?b=3#test",
        href: "http://example.com/a?b=3#test",
      },
    ],
  );
  assert.equal(parts.at(-1)?.text, ").");
  assert(
    !linkParts("[ссылка](javascript:alert(1)) file:///tmp/test").some(
      (x) => x.href,
    ),
  );
});

const { wikiQuery } = require("../wiki");
test("Внутренние ссылки, подписи, разделы и обычные адреса в одном тексте", () => {
  const t = "[[План]]\n[[Работа/Обзор#Итоги|Статус]] и https://example.org";
  const parts = linkParts(t);
  assert.deepEqual(
    parts.filter((p) => p.wiki),
    [
      { text: "План", wiki: "План" },
      { text: "Статус", wiki: "Работа/Обзор#Итоги" },
    ],
  );
  assert.equal(parts.at(-1)?.href, "https://example.org/");
  assert.equal(read(line({ ...item, t }), a)[0].t, t);
  assert(
    report([{ ...item, t }], a, b).includes("[[Работа/Обзор#Итоги|Статус]]"),
  );
});
test("Поиск незакрытой ссылки у курсора сохраняет подпись, заголовок и окружающий текст", () => {
  for (const s of ["[[План]]", "[[А|Текст", "[[А#Глава", "[[А\nпосле", "\\[[А"])
    assert.equal(wikiQuery(s, s.length), null);
  const text = "[[Готово]]\nДо [[Старое#Раздел|Имя]] после";
  const part = wikiQuery(text, text.indexOf("тарое"));
  assert.ok(part);
  assert.equal(part.query, "с");
  assert.equal(
    text.slice(0, part.start) +
      "[[Новое" +
      part.suffix +
      "]]" +
      text.slice(part.end),
    "[[Готово]]\nДо [[Новое#Раздел|Имя]] после",
  );
  assert.equal(wikiQuery("[[", 2)?.query, "");
});

const { moveEntry } = require("../core");
test("Все типы записей переносятся на свободные даты. Цепочка важнее порядка дат", () => {
  for (let k = 0; k < 6; k++) {
    const start = { ...x, k };
    const future = moveEntry([start], start, "2027-03-01");
    const back = {
      ...moveEntry([start, future], future, "2026-12-01"),
      t: "Финал",
      k: 0,
    };
    const rows = [back, start, future];
    assert.equal(latest(rows)[0], back);
    assert.match(report(rows, "2026-12-01", "2026-12-31"), /Финал/);
    assert.doesNotMatch(report(rows, "2026-12-01", "2027-03-01"), /Проверить/);
    assert.equal(transfer(rows, [start], b).length, 0);
    assert.throws(() => moveEntry(rows, back, a));
    assert.throws(() => moveEntry(rows, back, back.day));
    assert.throws(() => moveEntry(rows, back, "2027-02-29"));
    assert.throws(() =>
      moveEntry(rows, { ...back, raw: "устаревшая версия" }, "2027-02-28"),
    );
  }
});

test("Read mixed English and legacy Russian journals without rewriting earlier entries", () => {
  const legacy =
    ["Готово", "В планах", "В работе", "Блокер", "Встреча", "Заметка"]
      .map(
        (type, k) =>
          "- 09:00 · " +
          type +
          " [Демо] – Итог " +
          k +
          " <!-- wl:old" +
          k +
          " report -->",
      )
      .join("\n") + "\n";
  const mixed = append(legacy, [{ ...item, k: 2, id: "new" }]);
  assert.ok(mixed.startsWith(legacy));
  assert.match(mixed, / · In progress /);
  const all = read(mixed, a);
  assert.deepEqual(
    all.map((x) => x.k),
    [0, 1, 2, 3, 4, 5, 2],
  );
  const summary = report(all, a, a);
  for (const heading of [
    "Completed",
    "Planned",
    "In progress",
    "Blockers",
    "Meetings",
    "Notes",
  ])
    assert.ok(summary.includes("## " + heading + "\n"));
  assert.ok(summary.includes("Итог 3"));
  assert.ok(summary.startsWith("# Work report"));
});
const { editMarkdown } = require("../format");
test("Markdown wrapping, selection and toggle", () => {
  for (const [action, left, right] of /** @type {const} */ ([
    ["bold", "**", "**"],
    ["italic", "*", "*"],
    ["strike", "~~", "~~"],
    ["code", "`", "`"],
    ["highlight", "==", "=="],
    ["wiki", "[[", "]]"],
  ])) {
    const c = editMarkdown("test", 0, 4, action);
    assert.equal(c.text, left + "test" + right);
    assert.equal(editMarkdown(c.text, c.start, c.end, action).text, "test");
  }
  /** @param {string} text @param {"bold" | "italic"} action */
  const toggle = (text, action) => {
    const start = text.indexOf("word");
    const c = editMarkdown(text, start, start + 4, action);
    return text.slice(0, c.from) + c.text + text.slice(c.to);
  };
  assert.equal(toggle("**word**", "italic"), "***word***");
  assert.equal(toggle("***word***", "italic"), "**word**");
  assert.equal(toggle("***word***", "bold"), "*word*");
  assert.equal(toggle("*word*", "bold"), "***word***");
  const url = "https://example.org";
  const c = editMarkdown(url, 0, url.length, "link");
  assert.equal(c.text, "[link text](" + url + ")");
  assert.equal(c.text.slice(c.start, c.end), "link text");
});
test("Markdown block actions respect line boundaries", () => {
  assert.equal(editMarkdown("\na", 0, 0, "bullet").text, "- ");
  assert.equal(editMarkdown("a\nb\nc", 0, 4, "number").text, "1. a\n2. b");
  assert.equal(editMarkdown("a\nb", 0, 3, "task").text, "- [ ] a\n- [ ] b");
  assert.equal(editMarkdown("```", 0, 3, "block").text, "````\n```\n````");
});
test("Divider goes below the current line and never makes a heading", () => {
  /** @param {string} text @param {number} start */
  const insert = (text, start, end = start) => {
    const c = editMarkdown(text, start, end, "divider");
    assert.ok(c.from <= c.to);
    const value = text.slice(0, c.from) + c.text + text.slice(c.to);
    assert.equal(c.start, c.end);
    return value.slice(0, c.start) + "|" + value.slice(c.start);
  };
  assert.equal(insert("", 0), "---\n|");
  assert.equal(insert("\ntext", 0), "---\n|text");
  assert.equal(insert("text", 2), "text\n\n---\n|");
  assert.equal(insert("text\n", 5), "text\n\n---\n|");
  assert.equal(insert("text\n\n", 6), "text\n\n---\n|");
  assert.equal(insert("one\ntwo", 1), "one\n\n---\n|two");
  assert.equal(insert("one\n\ntwo", 4), "one\n\n---\n|two");
  assert.equal(insert("one\ntwo\nend", 0, 6), "one\ntwo\n\n---\n|end");
  const r = { ...item, t: "- one\n\n---\ntwo" };
  assert.equal(read(append("", [r]), a)[0].t, r.t);
});
test("Toolbar groups styles, blocks, links and code", () => {
  const { actions } = require("../format");
  assert.deepEqual(
    actions.map((x) => x[0]),
    [
      ...["bold", "italic", "strike"],
      ...["bullet", "number", "task", "quote", "divider"],
      ...["link", "wiki"],
      ...["highlight", "code", "block"],
    ],
  );
});
test("Preserve Markdown across journal and project report", () => {
  const r = { ...item, t: "- [ ] **task**\n- [x] [[note]]\n\n>text" };
  assert.equal(read(append("", [r]), a)[0].t, r.t);
  assert.ok(report([r], a, a).includes("- **CRM**\n  - [ ] **task**"));
});
test("Task offsets skip fenced examples and preserve nested and repeated labels", () => {
  const { taskMarkers } = require("../format");
  const text =
    "🔵 Notes\n- [ ] Same\n  * [X] Same\n~~~md\n- [ ] skip\n~~~\n1. [x] Third\n> - [ ] Fourth";
  assert.deepEqual(
    taskMarkers(text).map((t) => [text[t.offset], t.label]),
    [
      [" ", "Same"],
      ["X", "Same"],
      ["x", "Third"],
      [" ", "Fourth"],
    ],
  );
});

test("Only today's entries get the local time, including midnight", () => {
  const now = new Date(2027, 0, 1, 0, 0);
  assert.equal(entryTime(b, now), "00:00");
  assert.equal(entryTime(a, now), "--:--");
  assert.equal(entryTime(plus(b, 1), now), "--:--");
  const untimed = { ...item, time: "--:--" };
  const md = line(untimed);
  const [parsed] = read(md, a);
  assert.equal(parsed.time, "--:--");
  assert.equal(line(parsed), md);
  assert.equal(transfer([parsed], [parsed], b)[0].time, "00:00");
});

test("Untimed entries stay in creation order below carried entries within each date", () => {
  const first = { ...item, time: "--:--" };
  const second = { ...first, id: "second" };
  const moved = { ...item, time: "00:00", from: plus(a, -1) };
  const newer = { ...first, day: b };
  assert.deepEqual([first, moved, newer, second, item].sort(journalOrder), [
    newer,
    item,
    moved,
    first,
    second,
  ]);
});

test("Carried tasks distinguish explicit midnight from the legacy empty time", () => {
  const { visibleTime } = require("../core");
  const carried = { ...item, from: a, day: b, time: "00:00" };
  /** @param {import("../core").Row} row */
  const roundTrip = (row) => read(line(row), b)[0];
  assert.equal(visibleTime(roundTrip(carried)), "");
  const midnight = roundTrip({ ...carried, explicitMidnight: true });
  assert.equal(visibleTime(midnight), "00:00");
  assert.equal(midnight.from, a);
  assert.equal(visibleTime(roundTrip({ ...carried, time: "17:30" })), "17:30");
  assert.equal(
    visibleTime(transfer([midnight], [midnight], plus(b, 1))[0]),
    "",
  );
});

test("Bare addresses get short labels without contacting the site", () => {
  const { linkLabel, wikiLabel } = require("../core");
  for (const [href, text] of [
    ["https://tracker.example.lan/issue/2ABC-12/", "2ABC-12"],
    ["https://tracker.example.lan/projects/2ABC/issues/2ABC-34", "2ABC-34"],
    ["https://jira.example.com/browse/ab-12?x=1", "AB-12"],
    ["https://docs.google.com/spreadsheets/d/abc/edit#gid=0", "Google Sheets"],
    ["https://docs.google.com/constructor/a", "google · constructor/a"],
    ["https://meet.google.com/abc-defg-hij", "Google Meet"],
    ["https://chat.example.team/message/123/45", "example · 123/45"],
    ["https://polls.example.lan/surveys/7", "polls · surveys/7"],
    ["https://www.bbc.co.uk/", "bbc"],
    ["http://localhost:3000/a", "localhost:3000 · a"],
    ["http://10.0.0.1:81/", "10.0.0.1:81"],
    ["https://example.org/%D0%B0%", "example · %D0%B0%"],
    [
      "https://example.org/" + "a".repeat(80),
      "example · " + "a".repeat(31) + "…",
    ],
  ])
    assert.equal(linkLabel(href).text, text);
  const note = "DayBrief/2026/2026-12-16";
  assert.equal(wikiLabel(note, note), "2026-12-16");
  assert.equal(
    wikiLabel(note + " > Plan", note + "#Plan"),
    "2026-12-16 > Plan",
  );
  assert.equal(wikiLabel("My label", note), "My label");
  assert.equal(wikiLabel("#Plan", "#Plan"), "Plan");
});

test("Move history follows the chain, including moves back in time", () => {
  const { moveChains, moveDays, dayBlocks } = require("../core");
  const c = "2027-01-05";
  const rows = [
    { ...item, day: c, from: a },
    { ...item, day: b, from: c },
    { ...item, day: a, k: 3 },
  ];
  const moves = moveChains(rows);
  const chain = moves.get(item.id);
  assert.ok(chain);
  assert.deepEqual(moveDays(chain), [a, c, b]);
  assert.deepEqual(
    moveDays(
      new Map([
        [a, b],
        [b, a],
      ]),
    ),
    [a, b],
  );
  // A blocker that moved on no longer asks for attention on its old day.
  assert.equal(dayBlocks([rows[2]], moves).attention.length, 0);
  assert.equal(dayBlocks([rows[2]], new Map()).attention.length, 1);
});

test("Project choices start with recent names and never hide a new one", () => {
  /** @param {string} p @param {string} day */
  const row = (p, day, time = "10:00") => ({ ...item, p, day, time });
  const names = recentProjects([
    row("Alpha", "2099-07-01"),
    row("Mobile app", "2099-07-09", "09:00"),
    row("", "2099-07-10"),
    row("Design", "2099-07-09", "12:00"),
    row("Alpha", "2099-06-01"),
  ]);
  assert.deepEqual(names, ["Design", "Mobile app", "Alpha"]);
  /** @param {string} value @param {boolean} typed */
  const list = (value, typed) =>
    projectChoices(names, value, typed).map((c) => c.kind + ":" + c.name);
  assert.deepEqual(list("", false), [
    "project:Design",
    "project:Mobile app",
    "project:Alpha",
  ]);
  // The current project comes first, so Enter keeps it.
  assert.deepEqual(list("Alpha", false), [
    "project:Alpha",
    "project:Design",
    "project:Mobile app",
    "none:",
  ]);
  assert.deepEqual(list("app mob", true), [
    "project:Mobile app",
    "new:app mob",
  ]);
  assert.deepEqual(list("mobile APP", true), ["project:Mobile app"]);
  assert.deepEqual(list(" Site ", true), ["new:Site"]);
});
