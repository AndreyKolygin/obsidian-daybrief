import { types, date, iso } from "./core";
import {
  App,
  Platform,
  PluginSettingTab,
  SettingDefinitionItem,
} from "obsidian";
import type DayBrief from "./main";

export type Place = "tab" | "left" | "right";
export const defaults = {
  root: "DayBrief",
  place: "tab" as Place,
  hints: true,
  moveLink: "day" as "day" | "popup",
  desktopEnter: "quick",
  mobileEnter: "quick",
  kind: "0",
  showCategories: true,
  category: "auto",
  project: "",
  includeTasks: true,
  includeMeetings: false,
  includeNotes: false,
  range: "1",
  skipDays: [] as number[],
  renderMarkdown: true,
  livePreview: false,
  toolbar: "focus",
  dateStampFormat: "YYYY-MM-DD",
  timeStampFormat: "HH:mm",
  renderReports: true,
  compactLists: true,
  autoSaveDrafts: true,
  restoreDrafts: true,
  draftDays: "7",
};
export type Preferences = typeof defaults;
function enterLabels(apple: boolean) {
  const key = apple ? "Return" : "Enter";
  const shift = apple ? "⇧ Return" : "Shift+Enter";
  const mod = apple ? "⌘ Return" : "Ctrl+Enter";
  return {
    key,
    options: {
      quick: `${key} saves · ${shift} adds a line`,
      multiline: `${key} adds a line · ${mod} saves`,
      reverse: `${key} adds a line · ${shift} saves`,
    },
    mod,
  };
}

export function entryKeys(prefs: Preferences) {
  const apple = Platform.isMacOS || Platform.isIosApp;
  const { options, mod } = enterLabels(apple);
  const mode = Platform.isMobile ? prefs.mobileEnter : prefs.desktopEnter;
  const multiline = mode === "multiline";
  const reverse = mode === "reverse";
  const hint = multiline
    ? options.multiline
    : (reverse ? options.reverse : options.quick) + " · " + mod + " also saves";
  return {
    hint,
    quick: !reverse && !multiline,
    saves: (event: KeyboardEvent) => {
      if (event.altKey) return false;
      if (apple ? event.metaKey : event.ctrlKey) return true;
      if (event.ctrlKey || event.metaKey || multiline) return false;
      return reverse === Boolean(event.shiftKey);
    },
  };
}

export const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const weekOrder = [1, 2, 3, 4, 5, 6, 0];

export function loadPreferences(
  data: (Partial<Preferences> & { skipWeekend?: boolean }) | null,
): Preferences {
  const { skipWeekend, skipDays, ...rest } = data ?? {};
  const days = Array.isArray(skipDays)
    ? weekOrder.filter((day) => skipDays.includes(day))
    : skipWeekend
      ? [6, 0]
      : [];
  return { ...defaults, ...rest, skipDays: days.length === 7 ? [] : days };
}

export function nextDay(day: string, skip: number[]) {
  const d = date(day);
  for (let i = 0; i < 7; i++) {
    d.setDate(d.getDate() + 1);
    if (!skip.includes(d.getDay())) return iso(d);
  }
  throw Error("Leave at least one day available for transfers.");
}
export function include(s: Preferences, k: number) {
  if (s.category !== "auto") return s.category === "work";
  return k === 4
    ? s.includeMeetings
    : k === 5
      ? s.includeNotes
      : s.includeTasks;
}
export class PreferencesTab extends PluginSettingTab {
  constructor(
    app: App,
    private owner: DayBrief,
  ) {
    super(app, owner);
  }
  getSettingDefinitions(): SettingDefinitionItem<keyof Preferences>[] {
    const desktop = enterLabels(Platform.isMacOS);
    const mobile = enterLabels(Platform.isIosApp || Platform.isMacOS);
    return [
      {
        type: "group",
        heading: "Storage",
        items: [
          {
            name: "Root folder",
            desc:
              "Current folder: " +
              (this.owner.settings.root || "DayBrief") +
              ". Move your files or switch to another journal.",
            aliases: ["path", "move", "путь", "файлы", "folder", "перенос"],
            action: () => this.owner.chooseRoot(() => this.update()),
          },
        ],
      },
      {
        type: "group",
        heading: "Journal",
        items: [
          {
            name: "Open journal in",
            desc: "Applies to the ribbon icon and the journal and report commands. Open tabs stay where they are.",
            aliases: ["sidebar", "сайдбар", "боковая панель"],
            control: {
              type: "dropdown",
              key: "place",
              options: {
                tab: "Main tab",
                left: "Left sidebar",
                right: "Right sidebar",
              },
            },
          },
          {
            name: "Open moved entries in",
            desc: "Applies to the dates in an entry's move history.",
            aliases: ["popup", "transfer", "перенос", "попап", "окно"],
            control: {
              type: "dropdown",
              key: "moveLink",
              options: { day: "Journal day", popup: "Pop-up window" },
            },
          },
          {
            name: "Show quick entry tips",
            desc: "Show a help button for entry shortcuts.",
            control: { type: "toggle", key: "hints" },
          },
        ],
      },
      {
        type: "group",
        heading: "New entries",
        items: [
          {
            name: "Desktop " + desktop.key + " behavior",
            desc:
              desktop.mod +
              " saves in every mode, including when editing an entry.",
            control: {
              type: "dropdown",
              key: "desktopEnter",
              options: desktop.options,
            },
          },
          {
            name: "Mobile " + mobile.key + " behavior",
            desc: "On a touch keyboard, use the save button for multiline entries.",
            control: {
              type: "dropdown",
              key: "mobileEnter",
              options: mobile.options,
            },
          },
          {
            name: "Show personal and work categories",
            desc: "Turn off to hide the category picker, labels and filter. New entries still use the default category.",
            aliases: ["hide", "скрыть", "отключить", "категории"],
            control: { type: "toggle", key: "showCategories" },
          },
          {
            name: "Default category",
            desc: "Only work entries appear in reports. Choose “By entry type” to use the rules under Reports.",
            aliases: ["личная", "рабочая", "личное", "рабочее"],
            control: {
              type: "dropdown",
              key: "category",
              options: {
                personal: "Personal",
                work: "Work",
                auto: "By entry type",
              },
            },
          },
          {
            name: "Default entry type",
            control: {
              type: "dropdown",
              key: "kind",
              options: Object.fromEntries(
                types.map((label, index) => [String(index), label]),
              ),
            },
          },
          {
            name: "Default project",
            desc: "A #project at the end of an entry overrides this value.",
            control: {
              type: "text",
              key: "project",
              placeholder: "No project",
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Reports",
        items: [
          {
            name: "Default report period",
            control: {
              type: "dropdown",
              key: "range",
              options: { "0": "Day", "1": "Week", "2": "Month" },
            },
          },
          {
            visible: () => this.owner.settings.category === "auto",
            name: "Include tasks and blockers",
            desc: "Treat completed tasks, plans, work in progress and blockers as work by default.",
            control: { type: "toggle", key: "includeTasks" },
          },
          {
            visible: () => this.owner.settings.category === "auto",
            name: "Include meetings",
            control: { type: "toggle", key: "includeMeetings" },
          },
          {
            visible: () => this.owner.settings.category === "auto",
            name: "Include notes",
            desc: "These rules only apply to new entries.",
            control: { type: "toggle", key: "includeNotes" },
          },
        ],
      },
      {
        type: "group",
        heading: "Formatting",
        items: [
          {
            name: "Render Markdown",
            desc: "Format journal entries and entry previews. Edit entries as Markdown.",
            control: { type: "toggle", key: "renderMarkdown" },
          },
          {
            name: "Live Preview",
            desc: "Show a live preview below the entry field. The eye button on the formatting toolbar remembers your choice.",
            visible: () => this.owner.settings.renderMarkdown,
            control: { type: "toggle", key: "livePreview" },
          },
          {
            name: "Show formatting toolbar",
            control: {
              type: "dropdown",
              key: "toolbar",
              options: { focus: "On focus", always: "Always", off: "Never" },
            },
          },
          {
            name: "Date stamp format",
            desc: "Use Moment.js tokens such as DD.MM.YYYY or YYYY-MM-DD HH:mm for both date and time.",
            control: {
              type: "text",
              key: "dateStampFormat",
              placeholder: defaults.dateStampFormat,
            },
          },
          {
            name: "Time stamp format",
            desc: "Use Moment.js tokens such as HH:mm:ss or h:mm A.",
            control: {
              type: "text",
              key: "timeStampFormat",
              placeholder: defaults.timeStampFormat,
            },
          },
          {
            name: "Render Markdown in reports",
            desc: "Tap a report to edit its Markdown. Copy and save always use the source text.",
            control: { type: "toggle", key: "renderReports" },
          },
          {
            name: "Compact lists",
            control: { type: "toggle", key: "compactLists" },
          },
        ],
      },
      {
        type: "group",
        heading: "Drafts",
        items: [
          {
            name: "Auto-save drafts",
            desc: "Save changes on this device after 500 ms and when leaving the editor.",
            control: { type: "toggle", key: "autoSaveDrafts" },
          },
          {
            name: "Restore drafts automatically",
            desc: "Restore entries and reports when reopened. Changes to existing entries always require confirmation.",
            control: { type: "toggle", key: "restoreDrafts" },
          },
          {
            name: "Keep drafts for",
            control: {
              type: "dropdown",
              key: "draftDays",
              options: {
                "1": "1 day",
                "7": "7 days",
                "30": "30 days",
                "0": "Forever",
              },
            },
          },
          {
            name: "Clear all drafts",
            desc: "Delete local drafts for this vault on this device.",
            action: () => this.owner.clearDrafts(),
          },
        ],
      },
      {
        type: "group",
        heading: "End of day",
        items: [
          {
            name: "Days to skip",
            desc:
              "Skip " +
              (this.owner.settings.skipDays
                .map((day) => weekdays[day])
                .join(", ") || "no days") +
              " when suggesting a date for moving entries or ending the day. You can still pick any date.",
            aliases: ["weekends", "Saturday", "Sunday", "выходные"],
            action: () => this.owner.chooseSkipDays(() => this.update()),
          },
        ],
      },
    ];
  }
  async setControlValue(key: string, value: unknown) {
    if (key === "root")
      throw Error("Use the root folder picker under Storage.");
    if (key === "autoSaveDrafts" && !value) this.owner.drafts.flushAll();
    await super.setControlValue(key, value);
    if (key === "autoSaveDrafts") this.owner.drafts.preferencesChanged();
    if (key === "draftDays") this.owner.drafts.prune();
    if (key === "category" || key === "renderMarkdown") this.refreshDomState();
    // The toolbar reads stamp formats when inserting them.
    if (key === "dateStampFormat" || key === "timeStampFormat") return;
    // Text fields report every character. Redraw after a pause in typing.
    this.owner.applyPreferences(key === "project" ? 400 : 0);
  }
}
