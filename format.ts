export const actions = [
  ["bold", "Bold", "bold"],
  ["italic", "Italic", "italic"],
  ["strike", "Strikethrough", "strikethrough"],
  ["bullet", "Bulleted list", "list"],
  ["number", "Numbered list", "list-ordered"],
  ["task", "Task list", "list-checks"],
  ["quote", "Quote", "quote"],
  ["divider", "Divider", "minus"],
  ["link", "Link", "link"],
  ["wiki", "Note link", "brackets"],
  ["highlight", "Highlight", "highlighter"],
  ["code", "Inline code", "code"],
  ["block", "Code block", "square-code"],
] as const;
export type Action = (typeof actions)[number][0];

export function editMarkdown(
  value: string,
  start: number,
  end: number,
  action: Action,
) {
  const selected = value.slice(start, end);
  const change = (
    from: number,
    to: number,
    text: string,
    offset: number,
    length: number,
  ) => ({
    from,
    to,
    text,
    start: from + offset,
    end: from + offset + length,
  });
  if (action === "link") {
    const url = /^https?:\/\/\S+$/i.test(selected);
    const label = url || !selected ? "link text" : selected;
    const target = url ? selected : "https://";
    return change(
      start,
      end,
      "[" + label + "](" + target + ")",
      url || !selected ? 1 : label.length + 3,
      url || !selected ? label.length : target.length,
    );
  }
  if (action === "divider") {
    // Add the line below the selection, so no text is split or replaced.
    const next = value.indexOf("\n", end);
    const last = next < 0 ? value.length : next;
    const first = value.slice(0, last).lastIndexOf("\n") + 1;
    const blank = !value.slice(first, last).trim();
    const from = blank ? first : last;
    const above = value.slice(0, from);
    // Without an empty line above, "---" turns the text into a heading.
    const gap = !above.trim() || /\n[ \t]*\n$/.test(above) ? "" : "\n";
    const text = (blank ? "" : "\n") + gap + "---";
    return next < 0
      ? change(from, last, text + "\n", text.length + 1, 0)
      : change(from, last, text, text.length + 1, 0);
  }
  if (["bullet", "task", "number", "quote", "block"].includes(action)) {
    const first = value.slice(0, start).lastIndexOf("\n") + 1;
    const next = value.indexOf(
      "\n",
      end > start && value[end - 1] === "\n" ? end - 1 : end,
    );
    const last = next < 0 ? value.length : next;
    const body = value.slice(first, last);
    if (action === "block") {
      const fence = "`".repeat(
        Math.max(
          3,
          ...Array.from(body.matchAll(/`+/g), (m) => m[0].length + 1),
        ),
      );
      return change(
        first,
        last,
        fence + "\n" + body + "\n" + fence,
        fence.length + 1,
        body.length,
      );
    }
    const lines = body.split("\n");
    const markers = lines.map((_, i) =>
      action === "task"
        ? "- [ ] "
        : action === "number"
          ? String(i + 1) + ". "
          : action === "quote"
            ? ">"
            : "- ",
    );
    const remove = lines.every((s, i) => s.startsWith(markers[i]));
    const text = lines
      .map((s, i) => (remove ? s.slice(markers[i].length) : markers[i] + s))
      .join("\n");
    return start === end
      ? change(
          first,
          last,
          text,
          Math.max(0, start - first + (remove ? -1 : 1) * markers[0].length),
          0,
        )
      : change(first, last, text, 0, text.length);
  }
  const marker =
    action === "bold"
      ? "**"
      : action === "italic"
        ? "*"
        : action === "strike"
          ? "~~"
          : action === "highlight"
            ? "=="
            : action === "wiki"
              ? "[["
              : "`";
  const close = action === "wiki" ? "]]" : marker;
  // Two asterisks mean bold. Only an odd run contains an italic marker.
  const italic =
    /\**$/.exec(value.slice(0, start))![0].length % 2 === 1 &&
    /^\**/.exec(value.slice(end))![0].length % 2 === 1;
  if (
    (action !== "italic" || italic) &&
    start >= marker.length &&
    value.slice(start - marker.length, start) === marker &&
    value.slice(end, end + close.length) === close
  )
    return change(
      start - marker.length,
      end + close.length,
      selected,
      0,
      selected.length,
    );
  return change(
    start,
    end,
    marker + selected + close,
    marker.length,
    selected.length,
  );
}

// Keep source offsets so identical task labels can be toggled independently.
export function taskMarkers(text: string) {
  const markers: { offset: number; label: string }[] = [];
  let fence = "";
  for (const match of text.matchAll(/^.*$/gm)) {
    const line = match[0].replace(/^(?:[ \t]*>[ \t]?)*[ \t]*/, "");
    if (fence) {
      if (
        line.startsWith(fence) &&
        line
          .trimEnd()
          .split("")
          .every((c) => c === fence[0])
      )
        fence = "";
      continue;
    }
    const delimiter = /^(`{3,}|~{3,})/.exec(line);
    if (delimiter) {
      fence = delimiter[1];
      continue;
    }
    const task = /^(?:[-+*]|\d+[.)])[ \t]+\[[^\]]\](?=[ \t]|$)/.exec(line);
    if (task)
      markers.push({
        offset:
          match.index + match[0].length - line.length + task[0].length - 2,
        label: line.slice(task[0].length).trim(),
      });
  }
  return markers;
}
