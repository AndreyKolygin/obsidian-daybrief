# DayBrief

[Руководство на русском](README.ru.md) · [Download the latest release](https://github.com/AndreyKolygin/obsidian-daybrief/releases/latest)

Log work as it happens, carry unfinished tasks forward and turn the week’s entries into a Markdown report. Mark personal reminders as **Personal** to keep them out of generated reports.

[Open DayBrief in Obsidian](https://obsidian.md/plugins?id=daybrief) · [Latest release](https://github.com/AndreyKolygin/obsidian-daybrief/releases/latest)

Requires Obsidian 1.13.0 or later. The interface and report headings are in English.

![DayBrief journal with the entry form, a week calendar and the Needs attention, Timeline and No time blocks](docs/screenshots/journal-en.jpg)

## Capture a day

Open **DayBrief: Open journal** from the command palette or select the notebook icon. Keep the journal in a tab or either sidebar. Assign a hotkey to **DayBrief: Quick entry** to log something for today from any note.

By default, Enter saves and Shift+Enter adds a line. On macOS these keys are Return and ⇧ Return. Type `[[` for note suggestions. Select a colored type above the text, or start with a prefix and a space. In the project field, choose a recent project or type part of its name to find it. A name that is not in the list creates a new project. You can also add a project at the end with `#Project`. Select **?** to show or hide the shortcut list.

| Example | Type |
| --- | --- |
| Sent the release notes #Launch | Done |
| + Draft the demo script #Launch | Planned |
| > Reviewing feedback | In progress |
| ! Waiting for access | Blocker |
| @ Planning session | Meeting |
| ? Try a shorter demo | Note |

For a compact view, go to **Settings → DayBrief → Journal → Open journal in** and choose **Left sidebar** or **Right sidebar**.

### Read the day

Each day has up to three blocks. Search results stay in one list.

- **Needs attention** shows open blockers, the most often moved first.
- **Timeline** shows entries with a time, from morning to evening.
- **No time** shows carried entries: in progress, planned, other types, then done. More than five carried entries fold under **Show N more**. Entries marked `--:--` come last.

Status, project, Work or Personal label and moves sit below the text. A hollow dot marks an entry that has moved to another date.

Select the status to choose another one. Select the dot of a planned, in-progress or blocked entry to mark it done. The entry moves to its block and keeps its time. **Undo** stays on screen for six seconds.

Hover over an entry to edit, move or delete it. In a sidebar or on a narrow screen, these actions are in the **…** menu.

Links appear as short labels, such as an issue number or the site name. Hover over a link to see the full address. The Markdown file keeps the address as written, and DayBrief does not contact the site. To choose a label yourself, write `[Label](address)`.

![Compact journal in the right sidebar in dark mode](docs/screenshots/sidebar-en.jpg)

### Filter entries

Select **All statuses** or **All projects** to check multiple values in the journal. In a sidebar, select the magnifying glass first. An entry must match one selected status and one selected project. To see everything except the checked values, check **Not** at the top of the list. For example, **Not** with **Done** shows all entries that are not completed. Statuses and projects each have their own **Not**. Entries without a project stay visible when you exclude projects. Leave a filter empty to include all values. Choose **Done** to close the list.

![Statuses list with Not and Done checked, so the journal shows every entry that is not completed](docs/screenshots/filter-en.jpg)

### Choose how Enter works

Under **Settings → DayBrief → New entries**, choose separate desktop and mobile shortcuts for the journal, sidebar, quick entry and editing. Keep the default, use Enter and Shift+Enter for new lines, or use Enter for a new line and Shift+Enter to save. **Ctrl+Enter** (**⌘ Return** on macOS) and the save button work in all three modes. On a phone, choose the second option to write multiple paragraphs and tap the button to save.

## Set an entry time

DayBrief uses the local time when you save an entry for today. For other dates, the default is `--:--`. These entries appear at the end of the **No time** block. Open blockers without a time stay under **Needs attention**. Carried entries keep their move history and show no time until you set one.

Select the clock when adding or editing an entry. Enter a time, select **Now** to use the current local time, or select **Clear** to remove it. The date stays the same. Drafts remember your choice.

![Editing a planned entry with a checklist, Live Preview and the time set to 09:30](docs/screenshots/time-en.jpg)

## Format an entry

Select text and use the toolbar for emphasis, lists, quotes, links, highlights or code. **Divider** adds a horizontal line below the current line and leaves your text as it is. Press **Ctrl/Cmd+B** for bold, **Ctrl/Cmd+I** for italics or **Ctrl/Cmd+K** for a link.

The calendar and clock buttons insert the current local date or time at the cursor, replacing any selection. In **Settings → DayBrief → Formatting**, set each stamp format using Moment.js tokens. Use `DD.MM.YYYY HH:mm` to insert both in one click. Clear a format to restore its default. Stamps are plain text and leave the entry time unchanged.

Use the eye button next to the entry types to toggle **Live Preview**. The button stays visible when the toolbar is hidden. It starts off and remembers your choice. In the edit window, the preview grows to fit the available space. Long previews scroll separately so **Save** stays visible. When you insert a code block, the editor scrolls to the cursor.

![Markdown source, formatting toolbar and live preview with a list, a divider and highlighted text](docs/screenshots/format-en.jpg)

### Check off tasks in the journal

Start a line with `- [ ] ` and save the entry. Click the checkbox to mark the task complete or click again to reopen it. DayBrief updates the Markdown in place without changing the status of the whole entry. After moving an entry, use the date link to reach the latest copy. Earlier copies stay read-only.

## Recover a draft

Open **Drafts** next to **Report**. The counter shows the drafts saved on this device for the current vault. **Edit** changes the draft text, **Restore** opens it in an editor and **Delete** asks for confirmation.

By default, DayBrief saves after 500 ms of inactivity and when you leave an editor. The main tab, sidebars and quick entry keep separate drafts by date. Report drafts use the selected period and projects. Changes to an existing journal entry require confirmation before recovery.

![Drafts for a sidebar entry, a weekly report and an edited journal entry](docs/screenshots/drafts-en.jpg)

## Close the workday

Use the calendar icon to move one entry to another date, or open **End workday** to review the day.

Under **Settings → DayBrief → End of day → Days to skip**, select the weekdays to exclude from suggested dates. Use **Sat + Sun** for a standard weekend or **None** for every day. This applies to individual moves and end-of-day carry-over. Days off appear in red in the weekly calendar. You can still pick any date manually.

![Days to skip with Saturday and Sunday selected and Monday through Friday available](docs/screenshots/days-en.jpg)

1. In **Carry over**, select unfinished tasks and choose a date. The footer shows how many will move.
2. Check **Done** for completed entries. Open **Report** to edit, copy or save a daily summary.
3. Select **End day** to carry the selected tasks forward. Original entries stay in the journal with links between dates. Saving the report is a separate action.

![End workday with four selected tasks, status labels and a destination date](docs/screenshots/close-en.jpg)

### Follow a moved entry

The number of moves appears below the entry and turns red from the third move. Select it to see the dates and open the entry on any of them. Under **Settings → DayBrief → Journal → Open moved entries in**, choose **Journal day** to go to that day, or **Pop-up window** to read the entry without leaving the current day. Moving a task across several days counts as one move.

![Pop-up window with the entry moved to 17 December, its checklist and move history](docs/screenshots/moved-en.jpg)

## Prepare a report

Use **Prepare report** to choose a day, week, month or custom range. Use **All projects** to pick several projects, or check **Not** to leave the checked ones out. The title lists the projects you picked but never the ones you left out. DayBrief uses the latest entry for each task within that period and excludes entries marked personal. Review the text before copying or saving it. DayBrief does not send reports.

![Weekly report for the Atlas and Studio projects with entries grouped by status](docs/screenshots/report-en.jpg)

## Set your defaults

Under **Settings → DayBrief → New entries**, choose **Personal**, **Work** or **By entry type**. The last option lets you choose which types count as work under **Reports**. You can hide the category controls and keep your defaults.

**Formatting** controls rendering, toolbar visibility and Live Preview. Under **Drafts**, choose automatic saving and recovery, set retention to 1, 7 or 30 days or forever, or clear local drafts. The default is 7 days.

![Journal settings with Open moved entries in, and draft settings with a 7-day retention period](docs/screenshots/settings.jpg)

The screenshots show a demo journal in a browser preview using DayBrief and Obsidian styles. The settings preview uses the plugin’s setting definitions. Appearance varies by theme and device.

## Storage and privacy

Drafts use Obsidian’s vault-specific local storage on the current device. They do not sync with your Markdown files. Save important entries and reports before switching devices.

DayBrief reads both Russian and English status labels. New and edited entries use English labels. Opening an older journal leaves existing files untouched. If you sync a vault, update DayBrief on all devices so entries marked `--:--` appear everywhere.

Daily files live in `DayBrief/YYYY/MM/YYYY-MM-DD.md` and reports in `DayBrief/Reports/`. Personal entries are plain text in the same files as work entries. Anyone with access to the files can read them. Vault sync applies as usual. No analytics or external service is required.

When editing files by hand, preserve the entry timestamps, indentation and trailing HTML comments used for task IDs and report settings. The default folder also reads legacy Worklog journals when a DayBrief file is missing for a date. In settings, preview the files to move before changing folders, or start a separate journal and leave the old files in place.

## Installation

In **Settings → Community plugins → Browse**, search for **DayBrief**, then install and enable it.

### Manual installation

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
