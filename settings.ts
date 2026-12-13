import { App, PluginSettingTab, SettingDefinitionItem } from "obsidian";
import type DayBrief from "./main";
import { types } from "./core";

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
        heading: "Хранение",
        items: [
          {
            name: "Корневая папка",
            desc:
              "Текущая папка – " +
              (this.owner.settings.root || "DayBrief") +
              ". Нажмите, чтобы перенести файлы или выбрать другой журнал.",
            aliases: ["путь", "файлы", "folder", "перенос"],
            action: () => this.owner.chooseRoot(() => this.update()),
          },
        ],
      },
      {
        type: "group",
        heading: "Журнал",
        items: [
          {
            name: "Открывать журнал",
            desc: "Применяется к значку на ленте и командам журнала и отчёта. Уже открытые вкладки останутся на месте.",
            aliases: ["sidebar", "сайдбар", "боковая панель"],
            control: {
              type: "dropdown",
              key: "place",
              options: {
                tab: "В центральной вкладке",
                left: "На левой панели",
                right: "На правой панели",
              },
            },
          },
          {
            name: "Подсказки быстрого ввода",
            desc: "Показывать сокращения под полем записи.",
            control: { type: "toggle", key: "hints" },
          },
        ],
      },
      {
        type: "group",
        heading: "Новые записи",
        items: [
          {
            name: "Показывать «Личное» и «Рабочее»",
            desc: "Отключите, чтобы скрыть выбор категории, метки и фильтр. Новые записи получат категорию по умолчанию. Категории старых записей сохранятся.",
            aliases: ["скрыть", "отключить", "категории"],
            control: { type: "toggle", key: "showCategories" },
          },
          {
            name: "Категория по умолчанию",
            desc: "Рабочие записи входят в отчёт, личные остаются в журнале. В режиме «По типу записи» действуют правила раздела «Отчёты».",
            aliases: ["личная", "рабочая", "личное", "рабочее"],
            control: {
              type: "dropdown",
              key: "category",
              options: {
                personal: "Личное",
                work: "Рабочее",
                auto: "По типу записи",
              },
            },
          },
          {
            name: "Тип записи по умолчанию",
            control: {
              type: "dropdown",
              key: "kind",
              options: Object.fromEntries(types.map((v, i) => [String(i), v])),
            },
          },
          {
            name: "Проект по умолчанию",
            desc: "Метка #проект в конце записи имеет приоритет.",
            control: {
              type: "text",
              key: "project",
              placeholder: "Без проекта",
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Отчёты",
        items: [
          {
            name: "Период по умолчанию",
            control: {
              type: "dropdown",
              key: "range",
              options: { "0": "День", "1": "Неделя", "2": "Месяц" },
            },
          },
          {
            visible: () => this.owner.settings.category === "auto",
            name: "Включать задачи и блокеры",
            desc: "Задаёт отметку «В отчёт» для новых результатов, планов, дел в работе и блокеров.",
            control: { type: "toggle", key: "includeTasks" },
          },
          {
            visible: () => this.owner.settings.category === "auto",
            name: "Включать новые встречи",
            control: { type: "toggle", key: "includeMeetings" },
          },
          {
            visible: () => this.owner.settings.category === "auto",
            name: "Включать новые заметки",
            desc: "Существующие записи сохраняют свои отметки.",
            control: { type: "toggle", key: "includeNotes" },
          },
        ],
      },
      {
        type: "group",
        heading: "Завершение дня",
        items: [
          {
            name: "Пропускать выходные",
            desc: "При переносе с пятницы или субботы предлагать понедельник. Дату можно изменить вручную.",
            control: { type: "toggle", key: "skipWeekend" },
          },
        ],
      },
    ];
  }
  async setControlValue(key: string, value: unknown) {
    if (key === "root")
      throw Error("Используйте выбор папки в разделе «Хранение».");
    await super.setControlValue(key, value);
    if (key === "category") this.refreshDomState();
    this.owner.applyPreferences();
  }
}
