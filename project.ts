import { AbstractInputSuggest, App, setIcon } from "obsidian";
import { ProjectChoice, Row, projectChoices, recentProjects } from "./core";

export class ProjectSuggest extends AbstractInputSuggest<ProjectChoice> {
  private typed = false;
  private names: string[] = [];
  constructor(
    app: App,
    private readonly input: HTMLInputElement,
    private readonly rows: () => Row[],
    private readonly choose: (name: string) => void,
  ) {
    // Obsidian reads the list from its own listeners, so these come first.
    const start = () => {
      this.typed = false;
      this.names = recentProjects(this.rows());
    };
    const type = () => {
      this.typed = true;
    };
    input.addEventListener("focus", () => start());
    input.addEventListener("input", () => type());
    super(app, input);
  }
  protected getSuggestions(query: string) {
    return projectChoices(this.names, query, this.typed);
  }
  renderSuggestion(choice: ProjectChoice, el: HTMLElement) {
    el.addClass("db-project-choice");
    el.createSpan({
      text:
        choice.kind === "none"
          ? "No project"
          : choice.kind === "new"
            ? `New project “${choice.name}”`
            : choice.name,
    });
    if (choice.kind === "project" && choice.name === this.input.value.trim())
      setIcon(el.createSpan({ cls: "db-project-icon" }), "check");
  }
  selectSuggestion(choice: ProjectChoice) {
    this.close();
    this.choose(choice.name);
  }
}
