import {
  App,
  Component,
  MarkdownRenderer,
  Notice,
  moment,
  setIcon,
} from "obsidian";
import { actions, editMarkdown, Action, taskMarkers } from "./format";
import { defaults, type Preferences } from "./settings";

export interface TaskControls {
  text: () => string;
  save: (offset: number, checked: boolean) => Promise<void>;
  sync?: () => void;
}

// Keep the rendered copy independent of the source file and its task handlers.
export async function renderMarkdown(
  app: App,
  box: HTMLElement,
  text: string,
  path: string,
  compact: boolean,
  tasks?: TaskControls,
) {
  const owner = new Component();
  const staging = createDiv();
  owner.load();
  try {
    await MarkdownRenderer.render(app, text, staging, path, owner);
    const result = staging.cloneNode(true) as HTMLElement;
    result.className = "db-md markdown-rendered" + (compact ? " db-dense" : "");
    // Cloning the rendered Markdown drops Obsidian's copy handlers.
    for (const pre of result.querySelectorAll("pre")) {
      const copy = pre.querySelector<HTMLElement>(".copy-code-button");
      const code = pre.querySelector("code");
      if (!copy || !code) continue;
      copy.onclick = async (event) => {
        event.preventDefault();
        event.stopPropagation();
        try {
          await navigator.clipboard.writeText(code.textContent ?? "");
          new Notice("Code copied.", 1400);
        } catch {
          new Notice(
            "Could not copy code. Select the code and copy it manually.",
          );
        }
      };
    }
    for (const list of result.querySelectorAll("ol")) {
      if (list.children.length >= 10) list.addClass("db-long-list");
    }
    for (const input of result.querySelectorAll("input")) {
      input.disabled = true;
      input.tabIndex = -1;
    }
    if (tasks) {
      const inputs = Array.from(
        result.querySelectorAll<HTMLInputElement>(
          "input.task-list-item-checkbox",
        ),
      ).filter((i) => !i.closest(".internal-embed"));
      const markers = taskMarkers(text);
      // Never guess which Markdown line to change if a renderer added or omitted tasks.
      if (
        inputs.length === markers.length &&
        inputs.every((i, n) => i.checked === (text[markers[n].offset] !== " "))
      ) {
        const pending = new Set<HTMLInputElement>();
        const paint = (input: HTMLInputElement, checked: boolean) => {
          if (input.checked !== checked) input.checked = checked;
          const li = input.closest("li.task-list-item");
          li?.classList.toggle("is-checked", checked);
          li?.setAttribute("data-task", checked ? "x" : " ");
        };
        tasks.sync = () => {
          const latest = tasks.text();
          inputs.forEach((input, n) => {
            const mark = latest[markers[n].offset];
            if (!pending.has(input) && /[ xX]/.test(mark))
              paint(input, mark !== " ");
          });
        };
        inputs.forEach((i, n) => {
          const task = markers[n];
          if (!/[ xX]/.test(text[task.offset])) return;
          i.disabled = false;
          i.tabIndex = 0;
          i.setAttribute("aria-label", task.label || "Task " + (n + 1));
          i.onclick = (e) => {
            e.stopPropagation();
            if (pending.has(i)) e.preventDefault();
          };
          i.onchange = async (e) => {
            e.stopPropagation();
            pending.add(i);
            paint(i, i.checked);
            try {
              await tasks.save(task.offset, i.checked);
            } catch (error) {
              new Notice(
                error instanceof Error
                  ? error.message
                  : "Could not save this task.",
              );
            } finally {
              pending.delete(i);
              tasks.sync?.();
            }
          };
        });
        tasks.sync();
      }
    }
    for (const a of result.querySelectorAll<HTMLAnchorElement>("a")) {
      const target = a.getAttribute("data-href");
      if (target && a.classList.contains("internal-link")) {
        a.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          void app.workspace
            .openLinkText(target, path, "tab")
            .catch(console.error);
        };
      } else if (/^https?:/i.test(a.href)) {
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      }
    }
    box.replaceChildren(result);
  } catch {
    box.setText(text);
  } finally {
    owner.unload();
  }
}

// setRangeText moves the selection without reliably scrolling the textarea.
// Measure the wrapped prefix at the actual editor width, including blank lines.
function revealSelection(input: HTMLTextAreaElement) {
  const doc = input.ownerDocument;
  const win = doc.defaultView;
  if (!win || doc.activeElement !== input) return;
  if (input.scrollHeight > input.clientHeight) {
    const measure = input.cloneNode(false) as HTMLTextAreaElement;
    measure.removeAttribute("id");
    measure.addClass("db-measure");
    measure.setCssProps({ "--db-measure-width": input.clientWidth + "px" });
    measure.value = input.value.slice(0, input.selectionEnd) + "\u200b";
    input.after(measure);
    try {
      const line = parseFloat(win.getComputedStyle(input).lineHeight);
      const bottom = measure.scrollHeight;
      const margin = Math.max(
        0,
        Math.min(line, (input.clientHeight - line) / 2),
      );
      if (bottom + margin > input.scrollTop + input.clientHeight)
        input.scrollTop = bottom + margin - input.clientHeight;
      else if (bottom - line - margin < input.scrollTop)
        input.scrollTop = bottom - line - margin;
    } finally {
      measure.remove();
    }
  }
  if (input.closest(".wl-modal"))
    input.scrollIntoView({ block: "nearest", inline: "nearest" });
}

export function attachEditor(
  app: App,
  host: HTMLElement,
  input: HTMLTextAreaElement,
  prefs: Preferences,
  source: string,
  report = false,
  savePreview?: () => void,
  clean = (s: string) => s,
  eyeHost?: HTMLElement,
) {
  const enabled = () => (report ? prefs.renderReports : prefs.renderMarkdown);
  const preview = host.createDiv({
    cls: "db-preview" + (report ? " db-report-preview" : ""),
    attr: {
      tabindex: "0",
      "aria-label": report ? "Edit report" : "Edit entry text",
    },
  });
  preview.hidden = true;
  const tools = host.createDiv({
    cls: "db-format",
    attr: { role: "group", "aria-label": "Formatting" },
  });
  const visible = () => {
    tools.hidden =
      prefs.toolbar === "off" ||
      input.hidden ||
      (prefs.toolbar === "focus" &&
        !tools.contains(input.ownerDocument.activeElement) &&
        input.ownerDocument.activeElement !== input);
  };
  const formatting = tools.createDiv({ cls: "db-format-actions" });
  // Outside the toolbar the eye stays visible while the toolbar is hidden.
  const eye = (eyeHost ?? tools).createEl("button", {
    cls: "clickable-icon db-eye",
    attr: { type: "button", "aria-label": report ? "Preview" : "Live Preview" },
  });
  setIcon(eye, "eye");
  eye.onmousedown = (e) => e.preventDefault();
  const live = host.createDiv({ cls: "db-live" });
  live.hidden = true;
  let pending: number | undefined;
  let revision = 0;
  function updateLive() {
    const current = ++revision;
    if (pending !== undefined) window.clearTimeout(pending);
    if (live.hidden) return;
    const text = clean(input.value);
    if (!text.trim()) {
      live.setText("Preview");
      return;
    }
    pending = window.setTimeout(() => {
      pending = undefined;
      // Same class as journal entries, so the preview has the same layout.
      const page = createDiv({ cls: "db-note" });
      void renderMarkdown(app, page, text, source, prefs.compactLists).then(
        () => {
          if (current === revision) live.replaceChildren(page);
        },
      );
    }, 160);
  }
  function refresh() {
    visible();
    eye.hidden = !enabled();
    if (report) {
      eye.title = "Preview";
      return;
    }
    eye.setAttribute("aria-pressed", String(prefs.livePreview));
    eye.title = prefs.livePreview ? "Hide live preview" : "Show live preview";
    live.hidden = !enabled() || !prefs.livePreview;
    updateLive();
  }
  eye.onclick = () => {
    if (report) {
      show();
      if (input.hidden) preview.focus();
      return;
    }
    prefs.livePreview = !prefs.livePreview;
    refresh();
    savePreview?.();
  };
  if (!report) input.addEventListener("input", updateLive);
  const edit = () => {
    preview.hidden = true;
    input.hidden = false;
    input.focus({ preventScroll: true });
    visible();
  };
  function show() {
    visible();
    if (!report || !enabled() || input.hidden) return;
    const text = clean(input.value);
    if (!text.trim()) return;
    const page = preview.createDiv();
    preview.replaceChildren(page);
    page.setText(text);
    input.hidden = true;
    preview.hidden = false;
    tools.hidden = true;
    void renderMarkdown(app, page, text, source, prefs.compactLists);
  }
  function apply(action: Action | "dateStampFormat" | "timeStampFormat") {
    if (input.readOnly) return;
    const { selectionStart: start, selectionEnd: end } = input;
    edit();
    if (action === "dateStampFormat" || action === "timeStampFormat") {
      const format = prefs[action].trim() ? prefs[action] : defaults[action];
      input.setRangeText(
        moment.utc().local().format(format),
        start,
        end,
        "end",
      );
    } else {
      const change = editMarkdown(input.value, start, end, action);
      input.setRangeText(change.text, change.from, change.to, "end");
      input.setSelectionRange(change.start, change.end);
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.ownerDocument.defaultView?.requestAnimationFrame(() =>
      revealSelection(input),
    );
  }
  const toolbar = [
    ["dateStampFormat", "Insert date", "calendar-days"],
    ["timeStampFormat", "Insert time", "clock"],
    ...actions,
  ] as const;
  for (const [action, label, icon] of toolbar) {
    const b = formatting.createEl("button", {
      cls: "clickable-icon",
      attr: { type: "button", title: label, "aria-label": label },
    });
    setIcon(b, icon);
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => apply(action);
  }
  tools.addEventListener("focusout", (e) => {
    if (
      !tools.contains(e.relatedTarget as Node | null) &&
      e.relatedTarget !== input
    )
      show();
  });
  // Wait for the click before collapsing controls underneath a pointer.
  let pressed = false;
  function down() {
    pressed = true;
  }
  function up() {
    pressed = false;
  }
  input.addEventListener("focus", () => {
    visible();
    const doc = input.ownerDocument;
    doc.addEventListener("pointerdown", down, true);
    doc.addEventListener("pointerup", up, true);
    doc.addEventListener("pointercancel", up, true);
  });
  input.addEventListener("blur", (e) => {
    const doc = input.ownerDocument;
    doc.removeEventListener("pointerdown", down, true);
    doc.removeEventListener("pointerup", up, true);
    doc.removeEventListener("pointercancel", up, true);
    const defer = pressed;
    pressed = false;
    if (tools.contains(e.relatedTarget as Node | null)) return;
    if (!defer) return show();
    const finish = () => {
      doc.removeEventListener("pointerup", finish, true);
      doc.removeEventListener("pointercancel", finish, true);
      window.setTimeout(() => {
        if (doc.activeElement !== input && !tools.contains(doc.activeElement))
          show();
      }, 0);
    };
    doc.addEventListener("pointerup", finish, true);
    doc.addEventListener("pointercancel", finish, true);
  });
  input.addEventListener("keydown", (e) => {
    if (e.isComposing || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = /^Key[A-Z]$/.test(e.code)
      ? e.code.slice(3).toLowerCase()
      : e.key.toLowerCase();
    const action = e.shiftKey
      ? key === "x"
        ? "strike"
        : null
      : key === "b"
        ? "bold"
        : key === "i"
          ? "italic"
          : key === "k"
            ? "link"
            : null;
    if (action) {
      e.preventDefault();
      e.stopPropagation();
      apply(action);
    }
  });
  preview.onclick = (e) => {
    if (
      !(e.target as HTMLElement).closest("a") &&
      !preview.ownerDocument.getSelection()?.toString()
    )
      edit();
  };
  preview.onkeydown = (e) => {
    if (e.target === preview && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      edit();
    }
  };
  refresh();
  if (report) show();
  return { edit, refresh, show };
}
