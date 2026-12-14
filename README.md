# DayBrief

[Руководство на русском](README.ru.md) · [Download the latest release](https://github.com/AndreyKolygin/obsidian-daybrief/releases/latest)

DayBrief turns a daily work journal into editable Markdown reports in Obsidian. The interface and generated report headings are in English. Requires Obsidian 1.13.0 or later.

![DayBrief journal with a quick entry, week navigation, project filters and task statuses](docs/screenshots/journal-en.jpg)

## Capture a day

Open **DayBrief: Open journal** from the command palette or select the notebook icon. Keep the journal in a tab or either sidebar. Assign a hotkey to **DayBrief: Quick entry** to log something for today from any note.

Press Enter to save or Shift+Enter to add a line. Type `[[` for note suggestions. Add a project at the end with `#Project`. A prefix followed by a space sets the entry type.

| Example | Type |
| --- | --- |
| Sent the release notes #Launch | Done |
| + Draft the demo script #Launch | Planned |
| > Reviewing feedback | In progress |
| ! Waiting for access | Blocker |
| @ Planning session | Meeting |
| ? Try a shorter demo | Note |

For a compact view, go to **Settings → DayBrief → Journal → Open journal in** and choose **Left sidebar** or **Right sidebar**.

![Compact journal in the right sidebar in dark mode](docs/screenshots/sidebar-en.jpg)

## Close the workday

Reschedule an entry directly or use **End workday** to review unfinished tasks together. Follow the date links to trace an item across days.

![End-of-day review with three tasks selected for tomorrow and an editable report](docs/screenshots/close-en.jpg)

## Prepare a report

Use **Prepare report** to choose a day, week, month or custom range and optionally a project. DayBrief uses the latest entry for each task within that period and excludes entries marked personal. Review the text before copying or saving it. DayBrief does not send reports.

![Weekly report for Atlas and Studio with the personal reminder excluded](docs/screenshots/report-en.jpg)

## Set your defaults

Under **Settings → DayBrief → New entries**, choose **Personal**, **Work** or **By entry type**. The last option lets you choose which types count as work under **Reports**. You can hide the category controls and keep your defaults.

![English settings for storage, sidebar placement, new entries, reports and weekend handling](docs/screenshots/settings.jpg)

The screenshots show a demo journal in a browser preview using DayBrief and Obsidian styles. The settings preview uses the plugin’s setting definitions. Appearance varies by theme and device.

## Storage and privacy

DayBrief 0.9.4 reads both Russian and English status labels. New and edited entries use English labels. Opening an older journal leaves existing files untouched.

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
