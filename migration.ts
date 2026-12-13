import { App, TFile } from "obsidian";
import { read, storageRoot } from "./core";

export type Mode = "move" | "new" | "open";
type Entry = {
  file: TFile;
  path: string;
  relative: string;
  report: boolean;
  rows: number;
};
export interface Plan {
  from: string;
  to: string;
  source: Entry[];
  existing: Entry[];
  conflict: string;
  signature: string;
}
const journal = /^(\d{4})\/(\d{2})\/(\d{4}-\d{2}-\d{2})\.md$/;
const reportName =
  /^Reports\/\d{4}-\d{2}-\d{2}(?: [–\u2014-] \d{4}-\d{2}-\d{2})?(?: \(\d+\))?\.md$/;
const canonical = (p: string) => p.normalize("NFC").toLowerCase();
export const folderName = (p: string) => storageRoot(p).slice(0, -1) || "/";

async function inventory(app: App, root: string) {
  const prefix = storageRoot(root);
  const roots = prefix === "DayBrief/" ? [prefix, "Worklog/"] : [prefix];
  const entries: Entry[] = [];
  for (const file of app.vault.getMarkdownFiles()) {
    const path = file.path;
    const base = roots.find((r) => path.startsWith(r));
    if (base === undefined) continue;
    const relative = path.slice(base.length);
    const m = relative.match(journal);
    const report = reportName.test(relative);
    if (!report && (!m || m[3].slice(0, 7) !== m[1] + "-" + m[2])) continue;
    let rows = 0;
    if (m) {
      const md = await app.vault.cachedRead(file);
      rows = read(md, m[3]).length;
      if (
        !rows &&
        !/<!-- (?:daybrief|worklog):closed -->/.test(md) &&
        md.trim() !== "# " + m[3]
      )
        continue;
    }
    entries.push({ file, path, relative, report, rows });
  }
  return entries.sort((a, b) => a.path.localeCompare(b.path));
}
export async function planChange(
  app: App,
  from: string,
  to: string,
): Promise<Plan> {
  from = folderName(from);
  to = folderName(to);
  if (canonical(from) === canonical(to)) throw Error("Выберите другую папку.");
  const source = await inventory(app, from);
  const existing = await inventory(app, to);
  const targets = new Set<string>();
  let conflict = "";
  for (const entry of source) {
    const path = storageRoot(to) + entry.relative;
    const key = canonical(path);
    if (targets.has(key) || app.vault.getAbstractFileByPath(path))
      conflict = path;
    targets.add(key);
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) {
      if (
        app.vault.getAbstractFileByPath(parts.slice(0, i).join("/")) instanceof
        TFile
      )
        conflict = path;
    }
  }
  const signature = JSON.stringify([
    from,
    to,
    conflict,
    ...[source, existing].map((group) =>
      group.map((e) => [e.path, e.rows, e.file.stat?.mtime]),
    ),
  ]);
  return { from, to, source, existing, conflict, signature };
}
export async function commitChange(
  app: App,
  plan: Plan,
  mode: Mode,
  persist: () => Promise<void>,
) {
  const fresh = await planChange(app, plan.from, plan.to);
  if (plan.signature !== fresh.signature)
    throw Error("Состав папок изменился. Проверьте список заново.");
  if (mode === "open" && !fresh.existing.length)
    throw Error("Журнал не найден.");
  if (mode !== "open" && (fresh.existing.length || fresh.conflict))
    throw Error(
      "Папка занята. Откройте существующий журнал или выберите другую папку.",
    );
  const moved: Entry[] = [];
  try {
    if (mode === "move") {
      for (const entry of fresh.source) {
        const dest = storageRoot(fresh.to) + entry.relative;
        const parent = dest.slice(0, dest.lastIndexOf("/"));
        if (!app.vault.getAbstractFileByPath(parent))
          await app.vault.createFolder(parent);
        if (
          entry.file.path !== entry.path ||
          app.vault.getAbstractFileByPath(dest)
        )
          throw Error("Конфликт при переносе файла " + entry.path);
        try {
          await app.fileManager.renameFile(entry.file, dest);
        } finally {
          if (entry.file.path === dest) moved.push(entry);
        }
      }
    }
    await persist();
  } catch (err) {
    const failed: string[] = [];
    for (const entry of moved.reverse()) {
      try {
        if (app.vault.getAbstractFileByPath(entry.path))
          throw Error("Путь занят");
        await app.fileManager.renameFile(entry.file, entry.path);
      } catch {
        failed.push(entry.file.path);
      }
    }
    if (failed.length)
      throw Error("Не удалось вернуть файлы. Проверьте " + failed.join(", "));
    throw err;
  }
}
