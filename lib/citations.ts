import type { Paper } from "./types";

export type CitationStyle = "bibtex" | "apa" | "mla";

function asciiName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z\s'-]/g, "")
    .trim();
}

function splitName(name: string): { family: string; given: string } {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) return { family: "Unknown", given: "" };
  if (clean.includes(",")) {
    const [family, ...rest] = clean.split(",");
    return { family: family.trim(), given: rest.join(" ").trim() };
  }
  const parts = clean.split(" ");
  if (parts.length === 1) return { family: clean, given: "" };
  return { family: parts[parts.length - 1], given: parts.slice(0, -1).join(" ") };
}

function initials(given: string): string {
  return given
    .split(/\s+/)
    .filter(Boolean)
    .map((part) =>
      part
        .split("-")
        .map((piece) => (piece ? `${piece[0].toUpperCase()}.` : ""))
        .join("-"),
    )
    .join(" ");
}

function apaAuthor(name: string): string {
  const { family, given } = splitName(name);
  if (!given) return family;
  return `${family}, ${initials(given)}`;
}

function mlaAuthor(name: string): string {
  const { family, given } = splitName(name);
  return given ? `${family}, ${given}` : family;
}

function yearOf(paper: Paper): string {
  return paper.year ? String(paper.year) : "n.d.";
}

function doiUrl(paper: Paper): string | null {
  return paper.doi ? `https://doi.org/${paper.doi}` : null;
}

function linkUrl(paper: Paper): string {
  return doiUrl(paper) ?? paper.landingUrl ?? `https://openalex.org/${paper.id}`;
}

function bibEscape(text: string): string {
  return text
    .replace(/\\/g, "\u0000")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}")
    .replace(/\u0000/g, "\\textbackslash{}");
}

export function citationKey(paper: Paper): string {
  const first = paper.authors[0]?.name ?? "opencite";
  const family = asciiName(splitName(first).family)
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  const stop = new Set([
    "a", "an", "the", "on", "of", "in", "for", "and", "to", "with", "from",
    "by", "at", "as", "is", "are", "toward", "towards",
  ]);
  const word =
    asciiName(paper.title)
      .toLowerCase()
      .split(/[^a-z]+/)
      .find((w) => w.length > 2 && !stop.has(w)) ?? "paper";
  return `${family || "paper"}${paper.year ?? "nd"}${word}`;
}

function cleanPages(paper: Paper): { first: string | null; last: string | null } {
  const first = paper.biblio.firstPage;
  const last = paper.biblio.lastPage;
  return { first: first || null, last: last && last !== first ? last : null };
}

export function toBibTeX(paper: Paper): string {
  const authors = paper.authors.map((a) => a.name).join(" and ");
  const fields: string[] = [];
  fields.push(`  title = {${bibEscape(paper.title)}}`);
  if (authors) fields.push(`  author = {${bibEscape(authors)}}`);
  if (paper.venue) fields.push(`  journal = {${bibEscape(paper.venue)}}`);
  if (paper.year) fields.push(`  year = {${paper.year}}`);
  if (paper.biblio.volume) fields.push(`  volume = {${bibEscape(paper.biblio.volume)}}`);
  if (paper.biblio.issue) fields.push(`  number = {${bibEscape(paper.biblio.issue)}}`);
  const { first, last } = cleanPages(paper);
  if (first) fields.push(`  pages = {${bibEscape(last ? `${first}--${last}` : first)}}`);
  if (paper.doi) fields.push(`  doi = {${paper.doi}}`);
  fields.push(`  url = {${linkUrl(paper)}}`);
  if (paper.isOa) fields.push(`  note = {Open access}`);
  return `@article{${citationKey(paper)},\n${fields.join(",\n")}\n}`;
}

function apaAuthors(paper: Paper): string {
  const names = paper.authors.map((a) => apaAuthor(a.name));
  if (!names.length) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]}, & ${names[1]}`;
  if (names.length <= 20) {
    return `${names.slice(0, -1).join(", ")}, & ${names[names.length - 1]}`;
  }
  return `${names.slice(0, 19).join(", ")}, … ${names[names.length - 1]}`;
}

export function toAPA(paper: Paper): string {
  const authors = apaAuthors(paper);
  const lead = authors ? `${authors} ` : "";
  const year = `(${yearOf(paper)}).`;
  const title = paper.title.replace(/\.$/, "");
  let source = "";
  if (paper.venue) {
    source = ` ${paper.venue}`;
    if (paper.biblio.volume) source += `, ${paper.biblio.volume}`;
    if (paper.biblio.issue) source += `(${paper.biblio.issue})`;
    const { first, last } = cleanPages(paper);
    if (first) source += `, ${first}${last ? `–${last}` : ""}`;
    source += ".";
  }
  return `${lead}${year} ${title}.${source ? `${source}` : ""} ${linkUrl(paper)}`.replace(/\s+/g, " ").trim();
}

export function toMLA(paper: Paper): string {
  const names = paper.authors.map((a) => mlaAuthor(a.name));
  let authors = "";
  if (names.length === 1) authors = `${names[0]}. `;
  else if (names.length === 2) authors = `${names[0]}, and ${names[1]}. `;
  else if (names.length > 2) authors = `${names[0]}, et al. `;

  const title = `${paper.title.replace(/[.?!]+$/, "")}.`;
  const titlePart = title.startsWith('"') ? title : `"${title}"`;
  const parts: string[] = [];
  if (paper.venue) {
    let venuePart = paper.venue;
    if (paper.biblio.volume) venuePart += `, vol. ${paper.biblio.volume}`;
    if (paper.biblio.issue) venuePart += `, no. ${paper.biblio.issue}`;
    if (paper.year) venuePart += `, ${paper.year}`;
    const { first, last } = cleanPages(paper);
    if (first) venuePart += `, pp. ${first}${last ? `–${last}` : ""}`;
    parts.push(`${venuePart}.`);
  } else if (paper.year) {
    parts.push(`${paper.year}.`);
  }
  const doi = doiUrl(paper);
  const tail = doi ? `${doi}.` : `${linkUrl(paper)}.`;
  return `${authors}${titlePart} ${parts.join(" ")}${parts.length ? " " : ""}${tail}`.replace(/\s+/g, " ").trim();
}

export function citationFor(paper: Paper, style: CitationStyle): string {
  if (style === "bibtex") return toBibTeX(paper);
  if (style === "apa") return toAPA(paper);
  return toMLA(paper);
}
