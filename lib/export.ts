import { toAPA } from "./citations";
import type { Collection, Paper } from "./types";
import type { WorkspaceState } from "./workspace";

/** Everything except the AI key is safe to export. */
export function exportableWorkspace(state: WorkspaceState) {
  return {
    app: "OpenCite",
    version: 1,
    exportedAt: new Date().toISOString(),
    papers: state.papers,
    collections: state.collections,
    notes: state.notes,
    edges: state.edges,
    flashcards: state.flashcards,
    feynman: state.feynman,
    matrix: state.matrix,
    matrixIds: state.matrixIds,
  };
}

/** A standalone Markdown reading list for one collection. */
export function collectionMarkdown(collection: Collection, papers: Record<string, Paper>): string {
  const lines: string[] = [];
  lines.push(`# ${collection.name}`);
  lines.push("");
  lines.push(
    `_OpenCite collection · ${collection.paperIds.length} paper${collection.paperIds.length === 1 ? "" : "s"} · exported ${new Date().toISOString().slice(0, 10)}_`,
  );
  lines.push("");
  let index = 0;
  for (const id of collection.paperIds) {
    const paper = papers[id];
    if (!paper) continue;
    index += 1;
    lines.push(`## ${index}. ${paper.title}`);
    lines.push("");
    const meta = [
      paper.year ? `**Year:** ${paper.year}` : null,
      paper.venue ? `**Venue:** ${paper.venue}` : null,
      `**Citations:** ${paper.citations}`,
      paper.doi ? `**DOI:** [${paper.doi}](https://doi.org/${paper.doi})` : null,
    ].filter(Boolean);
    lines.push(meta.join(" · "));
    lines.push("");
    if (paper.authors.length) {
      lines.push(
        `**Authors:** ${paper.authors.slice(0, 12).map((a) => a.name).join(", ")}${paper.authorCount > 12 ? ", et al." : ""}`,
      );
      lines.push("");
    }
    lines.push(`**Reference (APA):** ${toAPA(paper)}`);
    lines.push("");
    lines.push(`[Open paper](${paper.pdfUrl ?? paper.oaUrl ?? paper.landingUrl ?? `https://openalex.org/${paper.id}`})`);
    lines.push("");
  }
  if (!index) {
    lines.push("_No papers saved in this collection yet._");
    lines.push("");
  }
  lines.push("---");
  lines.push("");
  lines.push("_Made with OpenCite · paper metadata from OpenAlex_");
  lines.push("");
  return lines.join("\n");
}

function cell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\s*\n+\s*/g, " ").trim();
}

const RATING_LABEL: Record<number, string> = {
  0: "New",
  1: "Again",
  2: "Good",
  3: "Easy",
};

export function workspaceMarkdown(state: WorkspaceState): string {
  const lines: string[] = [];
  const stamp = new Date().toISOString().slice(0, 10);
  const papers = state.papers;

  lines.push("# OpenCite research workspace");
  lines.push("");
  lines.push(`_Exported ${stamp} · ${state.collections.length} collection${state.collections.length === 1 ? "" : "s"} · ${Object.keys(papers).length} saved paper${Object.keys(papers).length === 1 ? "" : "s"}_`);
  lines.push("");

  lines.push("## Collections");
  lines.push("");
  for (const collection of state.collections) {
    lines.push(`### ${collection.name} (${collection.paperIds.length})`);
    lines.push("");
    if (!collection.paperIds.length) {
      lines.push("_No papers saved yet._");
      lines.push("");
      continue;
    }
    let index = 0;
    for (const id of collection.paperIds) {
      const paper = papers[id];
      if (!paper) continue;
      index += 1;
      lines.push(`#### ${index}. ${paper.title}`);
      lines.push("");
      const meta = [
        paper.year ? `**Year:** ${paper.year}` : null,
        paper.venue ? `**Venue:** ${paper.venue}` : null,
        `**Citations:** ${paper.citations}`,
        paper.doi ? `**DOI:** [${paper.doi}](https://doi.org/${paper.doi})` : null,
      ].filter(Boolean);
      lines.push(meta.join(" · "));
      lines.push("");
      if (paper.authors.length) {
        lines.push(`**Authors:** ${paper.authors.slice(0, 12).map((a) => a.name).join(", ")}${paper.authorCount > 12 ? ", et al." : ""}`);
        lines.push("");
      }
      lines.push(`**Reference (APA):** ${toAPA(paper)}`);
      lines.push("");
      const link = paper.pdfUrl ?? paper.oaUrl ?? paper.landingUrl ?? `https://openalex.org/${paper.id}`;
      lines.push(`[Open paper](${link})`);
      lines.push("");
    }
  }

  if (state.matrixIds.length) {
    lines.push("## Comparison matrix");
    lines.push("");
    lines.push("| Paper | Methodology | Key finding | Math framework | Limitations |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const id of state.matrixIds) {
      const paper = papers[id];
      const row = state.matrix[id];
      const title = paper ? paper.title : id;
      const value = (text: string | undefined) => (text ? cell(text) : "Not analyzed");
      lines.push(
        `| ${cell(title)} (${paper?.year ?? "n.d."}) | ${value(row?.methodology)} | ${value(row?.keyFinding)} | ${value(row?.mathFramework)} | ${value(row?.limitations)} |`,
      );
    }
    lines.push("");
  }

  if (state.notes.length) {
    lines.push("## Study board");
    lines.push("");
    for (const note of state.notes) {
      lines.push(`### ${note.title || "Untitled note"}`);
      lines.push("");
      if (note.paperId && papers[note.paperId]) {
        lines.push(`_Linked paper: ${papers[note.paperId].title}_`);
        lines.push("");
      }
      lines.push(note.text || "_Empty note_");
      lines.push("");
    }
  }

  if (state.flashcards.length) {
    lines.push("## Flashcards");
    lines.push("");
    for (const card of state.flashcards) {
      const paper = papers[card.paperId];
      lines.push(`- **Q:** ${card.front.replace(/\s*\n+\s*/g, " ")}`);
      lines.push(`  **A:** ${card.back.replace(/\s*\n+\s*/g, " ")}${paper ? ` _(${paper.title})_` : ""} — ${RATING_LABEL[card.rating] ?? "New"}`);
    }
    lines.push("");
  }

  if (state.feynman.length) {
    lines.push("## Feynman explanations");
    lines.push("");
    for (const entry of state.feynman) {
      const paper = papers[entry.paperId];
      lines.push(`### ${paper ? paper.title : "Paper"} — score ${entry.feedback.score}/100`);
      lines.push("");
      lines.push("**My explanation:**");
      lines.push("");
      lines.push(entry.explanation);
      lines.push("");
      if (entry.feedback.gaps.length) {
        lines.push("**Gaps to revisit:**");
        entry.feedback.gaps.forEach((gap) => lines.push(`- ${gap}`));
        lines.push("");
      }
    }
  }

  lines.push("---");
  lines.push("");
  lines.push("_Made with OpenCite · paper metadata from OpenAlex_");
  lines.push("");
  return lines.join("\n");
}

export function savedPaperCount(state: WorkspaceState): number {
  return Object.keys(state.papers).length;
}

export function paperLink(paper: Paper): string {
  return paper.pdfUrl ?? paper.oaUrl ?? paper.landingUrl ?? `https://openalex.org/${paper.id}`;
}
