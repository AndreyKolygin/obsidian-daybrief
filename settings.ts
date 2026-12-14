import { App, PluginSettingTab, SettingDefinitionItem } from "obsidian";
import type DayBrief from "./main";

export type Place = "tab" | "left" | "right";
export const defaults = {
  root: "DayBrief",
  place: "tab" as Place,
  hints: true,
  kind: "0",
  showCategories: true,
  category: "auto",
  project: "",
  includeTasks: true,
  includeMeetings: false,
  includeNotes: false,
  range: "1",
  skipWeekend: false,
};
export type Preferences = typeof defaults;
export function nextDay(day: string, skip: boolean) {
  const d = new Date(day + "T12:00:00");
  do {
    d.setDate(d.getDate() + 1);
  } while (skip && (d.getDay() === 0 || d.getDay() === 6));
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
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
            name: "Show quick entry tips",
            desc: "Show shortcuts below the entry field.",
            control: { type: "toggle", key: "hints" },
          },
        ],
      },
      {
        type: "group",
        heading: "New entries",
        items: [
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
              options: {
                "0": "Done",
                "1": "Planned",
                "2": "In progress",
                "3": "Blocker",
                "4": "Meeting",
                "5": "Note",
              },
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
        heading: "End of day",
        items: [
          {
            name: "Skip weekends",
            desc: "Suggest Monday when carrying tasks over from Friday or Saturday. You can still pick another date.",
            control: { type: "toggle", key: "skipWeekend" },
          },
        ],
      },
    ];
  }
  async setControlValue(key: string, value: unknown) {
    if (key === "root")
      throw Error("Use the root folder picker under Storage.");
    await super.setControlValue(key, value);
    if (key === "category") this.refreshDomState();
    this.owner.applyPreferences();
  }
}
