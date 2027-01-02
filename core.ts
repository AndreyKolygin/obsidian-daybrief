export const types = [
  "Done",
  "Planned",
  "In progress",
  "Blocker",
  "Meeting",
  "Note",
];
// Older journals store the Russian labels directly in Markdown.
const legacyTypes = [
  "Готово",
  "В планах",
  "В работе",
  "Блокер",
  "Встреча",
  "Заметка",
];
export const openTask = (k: number) => k >= 1 && k <= 3;
export const pad = (n: number) => String(n).padStart(2, "0");
export const iso = (d = new Date()) =>
  [
    String(d.getFullYear()).padStart(4, "0"),
    pad(d.getMonth() + 1),
    pad(d.getDate()),
  ].join("-");
export const clock = (d = new Date()) =>
  pad(d.getHours()) + ":" + pad(d.getMinutes());
export const noTime = "--:--";
export const entryTime = (day: string, now = new Date()) =>
  day === iso(now) ? clock(now) : noTime;

// Older carried rows use 00:00 to mean "no time".
export function visibleTime(x: Row) {
  return x.from &&
    (x.time === noTime || (x.time === "00:00" && !x.explicitMidnight))
    ? ""
    : x.time;
}
// Values checked in a filter. "Not" shows everything except them.
export class Picked<T> extends Set<T> {
  not = false;
  accepts(value: T) {
    return !this.size || this.has(value) !== this.not;
  }
  reset() {
    this.clear();
    this.not = false;
  }
  // The same order whatever was checked first.
  sorted() {
    return [...this].sort((a, b) => String(a).localeCompare(String(b), "en"));
  }
  // Forget values that no longer exist.
  keep(values: T[]) {
    for (const value of this) if (!values.includes(value)) this.delete(value);
  }
}
// The part of a report draft key that describes its projects. No project or
// a single one is stored by name, as in drafts from earlier versions.
export function projectScope(picked: Picked<string>) {
  const names = picked.sorted();
  if (!names.length) return [""];
  if (names.length === 1 && !picked.not) return names;
  const not = picked.not ? "Not " : "";
  return [not + names.join(", "), not ? "not" : "is", ...names];
}
export function scopeProjects(scope: string[]) {
  const [name, mode, ...names] = scope;
  const picked = new Picked<string>(mode ? names : name ? [name] : []);
  picked.not = mode === "not";
  return picked;
}
export function journalOrder(x: Row, y: Row) {
  return (
    y.day.localeCompare(x.day) ||
    Number(x.time === noTime) - Number(y.time === noTime) ||
    y.time.localeCompare(x.time)
  );
}
// Each move links two dates, even when rescheduling backwards.
export type Moves = Map<string, Map<string, string>>;
export function moveChains(rows: Row[]): Moves {
  const moves: Moves = new Map();
  for (const x of rows) {
    if (!x.from) continue;
    let chain = moves.get(x.id);
    if (!chain) {
      chain = new Map();
      moves.set(x.id, chain);
    }
    chain.set(x.from, x.day);
  }
  return moves;
}
// The dates of one entry in the order it was moved through them.
export function moveDays(chain: Map<string, string>) {
  const targets = new Set(chain.values());
  const days: string[] = [];
  let day: string | undefined =
    [...chain.keys()].find((d) => !targets.has(d)) ?? [...chain.keys()][0];
  while (day && !days.includes(day)) {
    days.push(day);
    day = chain.get(day);
  }
  return days;
}
// One day as three blocks: open blockers, the timeline and entries without a
// time. Blockers that moved on are history, so they do not ask for attention.
const urgency = [3, 1, 0, 2, 2, 2];
export function dayBlocks(rows: Row[], moves: Moves) {
  const attention: Row[] = [],
    timeline: Row[] = [],
    untimed: Row[] = [];
  const count = (x: Row) => moves.get(x.id)?.size ?? 0;
  for (const x of rows) {
    const time = visibleTime(x);
    if (x.k === 3 && !moves.get(x.id)?.has(x.day)) attention.push(x);
    else (time && time !== noTime ? timeline : untimed).push(x);
  }
  attention.sort((x, y) => count(y) - count(x));
  timeline.sort((x, y) => x.time.localeCompare(y.time));
  untimed.sort(
    (x, y) =>
      Number(!x.from) - Number(!y.from) ||
      urgency[x.k] - urgency[y.k] ||
      count(y) - count(x),
  );
  return { attention, timeline, untimed };
}
export const date = (s: string) => new Date(s + "T12:00:00");
export function plus(s: string, n: number) {
  const d = date(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
export const monday = (s: string) => plus(s, -((date(s).getDay() + 6) % 7));
export function period(s: string, r: number): [string, string] {
  if (r === 1) return [monday(s), plus(monday(s), 6)];
  if (r === 2) {
    const a = s.slice(0, 8) + "01",
      d = date(a);
    d.setMonth(d.getMonth() + 1, 0);
    return [a, iso(d)];
  }
  return [s, s];
}
export function storageRoot(value: string) {
  const s = value.trim() || "DayBrief";
  if (s === "/") return "";
  if (
    s.startsWith("/") ||
    /[\\:*?"<>|]/.test(s) ||
    Array.from(s).some((c) => c.charCodeAt(0) < 32) ||
    s
      .split("/")
      .some(
        (part) =>
          part.startsWith(".") || part.endsWith(".") || part.trim() !== part,
      )
  )
    throw Error("Enter a folder path inside the vault, such as Work/Journal.");
  return s.split("/").filter(Boolean).join("/") + "/";
}
export const pathFor = (s: string, root = "DayBrief") =>
  storageRoot(root) + s.slice(0, 4) + "/" + s.slice(5, 7) + "/" + s + ".md";
export interface Row {
  id: string;
  day: string;
  time: string;
  k: number;
  p: string;
  t: string;
  share: boolean;
  from?: string;
  raw?: string;
  explicitMidnight?: boolean;
}
const typePrefix = /^([+!@?>])\s+/;
const projectTag = /\s+#([\p{L}\p{N}_/-]+)$/u;
// A shortcut already present in the saved text is part of that text. Only
// shortcuts added while editing change the type or project.
export function inputPrefix(text: string, saved = "") {
  const prefix = text.match(typePrefix);
  return prefix && prefix[1] !== saved.trimStart().match(typePrefix)?.[1]
    ? prefix
    : null;
}
export function parseInput(text: string, k: number, p: string, saved = "") {
  let t = text.replace(/\r\n?/g, "\n").trim();
  const prefix = inputPrefix(t, saved);
  if (prefix) {
    k = "+>!@?".indexOf(prefix[1]) + 1;
    t = t.slice(prefix[0].length).trim();
  }
  const tag = t.match(projectTag);
  if (tag && tag[1] !== saved.trim().match(projectTag)?.[1]) {
    p = tag[1];
    t = t.slice(0, -tag[0].length).trim();
  }
  return { t, k, p: p.replace(/[\r\n]+/g, " ").trim() };
}
// Each continuation is indented under the Markdown list item.
// The two spaces before a newline preserve explicit breaks in reading mode.
function markdownBody(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((v, i, all) =>
      v ? (i ? "  " : "") + v + (i + 1 < all.length ? "  " : "") : "",
    )
    .join("\n");
}
export function line(x: Row) {
  const project = x.p ? " [" + x.p.replaceAll("]", "］") + "]" : "";
  return (
    "- " +
    x.time +
    " · " +
    types[x.k] +
    project +
    " – " +
    markdownBody(x.t) +
    " <!-- wl:" +
    x.id +
    " " +
    (x.share ? "report" : "private") +
    (x.from ? " from=" + x.from : "") +
    (x.from && x.time === "00:00" && x.explicitMidnight ? " timed" : "") +
    " -->"
  );
}
const endMark =
  / <!-- wl:([\w-]+) (report|private)(?: from=([\d-]+)( timed)?)? -->\s*$/;
export function read(md: string, day: string): Row[] {
  const rows: Row[] = [],
    lines = md.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const first = lines[i].replace(/\r$/, "");
    const m = first.match(
      /^- (\d\d:\d\d|--:--) · ([^[]+?)(?: \[([^\]]*)\])? [–\u2014-] (.*)$/,
    );
    if (!m) continue;
    const current = types.indexOf(m[2]);
    const k = current < 0 ? legacyTypes.indexOf(m[2]) : current;
    if (k < 0) continue;
    const start = i,
      parts = [m[4]];
    let end = m[4].match(endMark);
    while (!end && i + 1 < lines.length) {
      const next = lines[i + 1].replace(/\r$/, "");
      if (next !== "" && !next.startsWith("  ")) break;
      i++;
      const body = next.slice(2);
      parts.push(body);
      end = body.match(endMark);
    }
    if (!end) continue;
    parts[parts.length - 1] = parts[parts.length - 1].slice(0, end.index);
    const t = parts
      .map((v, j) => (j + 1 < parts.length ? v.replace(/ {2}$/, "") : v))
      .join("\n");
    const raw = lines
      .slice(start, i + 1)
      .join("\n")
      .replace(/\r$/, "");
    rows.push({
      time: m[1],
      k,
      p: m[3] || "",
      t,
      id: end[1],
      share: end[2] === "report",
      from: end[3],
      ...(end[4] ? { explicitMidnight: true } : {}),
      day,
      raw,
    });
  }
  return rows;
}
export const closed = "<!-- daybrief:closed -->";
const journalMark = "<!-- daybrief:journal -->";
export const isClosed = (md: string) =>
  md.includes(closed) || md.includes("<!-- worklog:closed -->");
// Recognize our own files so other notes with the same name stay untouched.
export const isJournal = (md: string, day: string) =>
  !md.trim() ||
  md.trim() === "# " + day ||
  md.includes("<!-- wl:") ||
  md.includes(journalMark) ||
  isClosed(md);
// Without its last entry, a file with other text would look like a foreign note.
export function remove(md: string, old: Row) {
  const rest = replace(md, old);
  if (isJournal(rest, old.day)) return rest;
  const nl = rest.includes("\r\n") ? "\r\n" : "\n";
  return rest + (rest.endsWith("\n") ? "" : nl) + journalMark + nl;
}
export function append(md: string, rows: Row[]) {
  const missing = rows.filter((x) => !md.includes("<!-- wl:" + x.id + " "));
  if (!missing.length) return md;
  const nl = md.includes("\r\n") ? "\r\n" : "\n";
  return (
    md +
    (md && !md.endsWith("\n") ? nl : "") +
    missing.map((x) => line(x).replaceAll("\n", nl)).join(nl) +
    nl
  );
}
export function replace(md: string, old: Row, next?: Row) {
  const raw = old.raw;
  const at = raw ? md.indexOf(raw) : -1;
  if (
    !raw ||
    at < 0 ||
    md.lastIndexOf(raw) !== at ||
    (at > 0 && md[at - 1] !== "\n") ||
    !/^(\r?\n|$)/.test(md.slice(at + raw.length))
  )
    throw Error("This entry has changed. Refresh the journal and try again.");
  const tail = md.slice(at + raw.length);
  const nl =
    raw.includes("\r\n") || tail.startsWith("\r\n") || md.includes("\r\n")
      ? "\r\n"
      : "\n";
  return (
    md.slice(0, at) +
    (next ? line(next).replaceAll("\n", nl) + tail : tail.replace(/^\r?\n/, ""))
  );
}
export type Fragment = { text: string; href?: string; wiki?: string };
export function linkParts(text: string): Fragment[] {
  const parts: Fragment[] = [];
  const pattern =
    /\[([^\]\n]+)\]\((https?:\/\/(?:[^\s<>()]|\([^\s<>()]*\))+)\)|\[\[([^[\]\n|]+)(?:\|([^[\]\n]*))?\]\]|https?:\/\/[^\s<>"«»“”]+/gi;
  let pos = 0;
  for (const m of text.matchAll(pattern)) {
    const at = m.index;
    if (m[3]) {
      const target = m[3].trim();
      if (!target) continue;
      if (at > pos) parts.push({ text: text.slice(pos, at) });
      parts.push({ text: m[4]?.trim() || target, wiki: target });
      pos = at + m[0].length;
      continue;
    }
    let url = m[2] || m[0].replace(/[.,;:!?…\]}'’]+$/u, "");
    if (!m[2]) {
      let extra = url.split(")").length - url.split("(").length;
      while (extra-- > 0 && url.endsWith(")")) url = url.slice(0, -1);
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (!["http:", "https:"].includes(parsed.protocol)) continue;
    if (at > pos) parts.push({ text: text.slice(pos, at) });
    parts.push({ text: m[1] || url, href: parsed.href });
    pos = at + (m[2] ? m[0].length : url.length);
  }
  if (pos < text.length) parts.push({ text: text.slice(pos) });
  return parts;
}
// Bare addresses get a short label made from the address itself. Nothing is
// requested from the site.
const googleApps: Record<string, [string, string]> = {
  spreadsheets: ["Google Sheets", "table-2"],
  document: ["Google Docs", "file-text"],
  presentation: ["Google Slides", "presentation"],
  forms: ["Google Forms", "clipboard-list"],
};
export function linkLabel(href: string): { text: string; icon: string } {
  const icon = "link";
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { text: href, icon };
  }
  const host = url.hostname.replace(/^www\./, "");
  const path = url.pathname.split("/").filter(Boolean);
  if (host === "docs.google.com" && Object.hasOwn(googleApps, path[0] ?? "")) {
    const [text, icon] = googleApps[path[0]];
    return { text, icon };
  }
  if (host === "meet.google.com") return { text: "Google Meet", icon: "video" };
  if (host === "drive.google.com")
    return { text: "Google Drive", icon: "folder" };
  const issue = url.pathname.match(
    /\/(?:issues?|browse)\/([a-z0-9_]*[a-z][a-z0-9_]*-\d+)(?:\/|$)/i,
  );
  if (issue) return { text: issue[1].toUpperCase(), icon };
  const names = host.split(".");
  let site = host;
  if (/^[\d.]+$|:/.test(host) || names.length === 1) site = url.host;
  else if (/^(?:lan|local|internal|corp|home|intranet)$/.test(names.at(-1)!))
    site = names[0];
  else {
    site = names.at(-2)!;
    // co.uk, com.au and similar
    if (names.length > 2 && /^(?:co|com|org|net|gov|ac|edu)$/.test(site))
      site = names.at(-3)!;
  }
  let tail = path.slice(-2).join("/");
  try {
    tail = decodeURIComponent(tail);
  } catch {
    // Keep the address as written.
  }
  if (tail.length > 32) tail = tail.slice(0, 31) + "…";
  return { text: tail ? site + " · " + tail : site, icon };
}
// [[Folder/Note#Part]] without its own label shows only "Note > Part".
export function wikiLabel(text: string, target: string) {
  const [path, ...parts] = target.split("#");
  if (text !== target && text !== [path, ...parts].join(" > ")) return text;
  return [path.split("/").pop(), ...parts].filter(Boolean).join(" > ") || text;
}
// A manual transfer can point backwards in calendar time. Follow the history
// from its last entry, even if an intermediate day lies outside the report.
export function latest(rows: Row[], a = "", b = "9999-12-31") {
  const byId = new Map<string, Map<string, Row>>();
  const previous = new Set<string>();
  for (const x of rows) {
    let days = byId.get(x.id);
    if (!days) {
      days = new Map();
      byId.set(x.id, days);
    }
    days.set(x.day, x);
    if (x.from) previous.add(x.id + "@" + x.from);
  }
  const result: Row[] = [];
  for (const [id, days] of byId) {
    let selected: Row | undefined;
    for (const end of days.values()) {
      if (previous.has(id + "@" + end.day)) continue;
      let x: Row | undefined = end;
      while (x && (x.day < a || x.day > b))
        x = x.from ? days.get(x.from) : undefined;
      if (x && (!selected || selected.day < x.day)) selected = x;
    }
    if (selected) result.push(selected);
  }
  return result;
}
function carried(x: Row, dest: string): Row {
  return {
    ...x,
    day: dest,
    from: x.day,
    time: "00:00",
    explicitMidnight: undefined,
    raw: undefined,
  };
}
export function moveEntry(all: Row[], x: Row, dest: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dest) ||
    iso(date(dest)) !== dest ||
    dest.startsWith("0000")
  )
    throw Error("Choose a valid date.");
  if (dest === x.day) throw Error("Choose another date.");
  const chain = all.filter((y) => y.id === x.id);
  if (chain.some((y) => y.day === dest))
    throw Error("This entry already exists on that date. Choose another date.");
  const current = latest(chain)[0];
  if (
    !current ||
    current.day !== x.day ||
    current.raw !== x.raw ||
    chain.some((y) => y.from === x.day)
  )
    throw Error("This entry has changed or moved. Reopen it.");
  return carried(current, dest);
}
export function transfer(all: Row[], chosen: Row[], dest: string) {
  const occupied = new Set(all.filter((x) => x.day === dest).map((x) => x.id));
  const last = latest(all);
  return last
    .filter(
      (x) =>
        chosen.some(
          (y) => x.day === y.day && x.id === y.id && x.raw === y.raw,
        ) &&
        openTask(x.k) &&
        dest > x.day &&
        !occupied.has(x.id),
    )
    .map((x) => carried(x, dest));
}
export function report(
  rows: Row[],
  a: string,
  b: string,
  picked = new Picked<string>(),
) {
  // Excluded projects stay out of the title: reports are often shared.
  const names = picked.not ? [] : picked.sorted();
  const list = latest(rows, a, b).filter((x) => x.share && picked.accepts(x.p));
  if (!list.length) return "";
  const out = [
    "# Work report · " +
      a +
      (a === b ? "" : " – " + b) +
      (names.length ? " · " + names.join(", ") : ""),
  ];
  for (const k of [0, 2, 3, 1, 4, 5]) {
    const group = list
      .filter((x) => x.k === k)
      .sort(
        (x, y) => x.p.localeCompare(y.p, "en") || x.day.localeCompare(y.day),
      );
    if (group.length)
      out.push(
        "",
        "## " +
          [
            "Completed",
            "Planned",
            "In progress",
            "Blockers",
            "Meetings",
            "Notes",
          ][k],
        ...group.map(
          (x) =>
            "- " +
            (x.p && names.length !== 1
              ? "**" +
                x.p +
                "**" +
                (/^(?:[-*+] |\d+[.)] |>|#{1,6} |`{3}|~{3})/.test(x.t)
                  ? "\n  "
                  : " – ")
              : "") +
            markdownBody(x.t),
        ),
      );
  }
  return out.join("\n") + "\n";
}

export type ProjectChoice = { name: string; kind: "project" | "new" | "none" };

/** Projects from the journal, the most recently used first. */
export function recentProjects(rows: Row[]) {
  const last = new Map<string, string>();
  for (const x of rows) {
    if (!x.p) continue;
    const at = x.day + " " + x.time;
    const seen = last.get(x.p);
    if (seen === undefined || at > seen) last.set(x.p, at);
  }
  return [...last]
    .sort(([a, x], [b, y]) =>
      x === y ? a.localeCompare(b, "en") : x < y ? 1 : -1,
    )
    .map(([name]) => name);
}

/** The full list until the user types, then the matches and the new name. */
export function projectChoices(
  names: string[],
  value: string,
  typed: boolean,
): ProjectChoice[] {
  const query = value.trim().toLowerCase();
  const pick = (name: string): ProjectChoice => ({ name, kind: "project" });
  if (!query) return names.map(pick);
  const same = names.filter((n) => n.toLowerCase() === query);
  if (!typed) {
    // Keep the current project first, so that Enter does not change it.
    const rest = names.filter((n) => !same.includes(n));
    return [
      ...(same.length ? same : [value.trim()]).map(pick),
      ...rest.map(pick),
      { name: "", kind: "none" },
    ];
  }
  const words = query.split(/\s+/);
  const rank = (n: string) => {
    const s = n.toLowerCase();
    return s === query ? 0 : s.startsWith(query) ? 1 : 2;
  };
  const found = names
    .filter((n) => words.every((w) => n.toLowerCase().includes(w)))
    .sort((a, b) => rank(a) - rank(b));
  return [
    ...found.map(pick),
    ...(same.length
      ? []
      : [{ name: value.trim(), kind: "new" } as ProjectChoice]),
  ];
}
