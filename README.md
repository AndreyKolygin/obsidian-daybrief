# DayBrief

[Руководство на русском](README.ru.md) · [Download the latest release](https://github.com/AndreyKolygin/obsidian-daybrief/releases/latest)

DayBrief turns a daily work journal into editable Markdown reports in Obsidian. The interface is in Russian. Requires Obsidian 1.13.0 or later.

## Capture a day

Open **DayBrief: Открыть журнал** from the command palette or select the notebook icon. Keep the journal in a tab or either sidebar. Assign a hotkey to **DayBrief: Быстрая запись** to log something for today from any note.

Press Enter to save or Shift+Enter to add a line. Type `[[` for note suggestions. Add a project at the end with `#Project`. A prefix followed by a space sets the entry type.

| Example | Type |
| --- | --- |
| Sent the release notes #Launch | Done |
| + Draft the demo script #Launch | Planned |
| > Reviewing feedback | In progress |
| ! Waiting for access | Blocker |
| @ Planning session | Meeting |
| ? Try a shorter demo | Note |

Reschedule an entry directly or use **Завершить рабочий день** to review unfinished tasks together. Follow the date links to trace an item across days.

## Prepare a report

Use **Подготовить отчёт** to choose a day, week, month or custom range and optionally a project. DayBrief uses the latest entry for each task within that period and excludes entries marked personal. Review the text before copying or saving it. DayBrief does not send reports.

## Storage and privacy

Daily files live in `DayBrief/YYYY/MM/YYYY-MM-DD.md` and reports in `DayBrief/Reports/`. Personal entries are plain text in the same files as work entries. Anyone with access to the files can read them. Vault sync applies as usual. No analytics or external service is required.

When editing files by hand, preserve the entry timestamps, indentation and trailing HTML comments used for task IDs and report settings. The default folder also reads legacy Worklog journals when a DayBrief file is missing for a date. In settings, preview the files to move before changing folders, or start a separate journal and leave the old files in place.

## Manual installation

1. Create `.obsidian/plugins/daybrief/` inside your vault.
2. Copy `main.js`, `manifest.json` and `styles.css` from the same GitHub release into that folder.
3. Restart Obsidian and enable DayBrief under Community plugins.

## Development

Use Node.js 20.19 or later and npm.

```sh
npm ci
npm run lint
npm run build
npm test
```

The integration tests run the built plugin against a simulated Obsidian API. This project was developed with AI assistance.

[MIT license](LICENSE)
