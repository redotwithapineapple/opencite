import type { FeynmanFeedback, MatrixAnalysis } from "./types";

export type AiTask = "explain" | "equations" | "critique" | "chat" | "feynman" | "matrix" | "concepts";

export interface PromptPaper {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  citations: number;
  doi: string | null;
  fields: string[];
  abstract: string | null;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface PromptInput {
  task: AiTask;
  paper: PromptPaper;
  explanation?: string;
  messages?: ChatTurn[];
}

export interface BuiltPrompt {
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  json: boolean;
  maxTokens: number;
  temperature: number;
}

const MATH_RULES =
  "Use clear Markdown: short headings, bullets, and bold for the few phrases that matter. Write all math in LaTeX: $...$ inline and $$...$$ on its own line. Never use unusual LaTeX packages.";

const HONESTY_RULES =
  "Work only from the supplied title, metadata and abstract. OpenAlex often has no abstract; when it is missing, say what you can infer from the title and clearly mark anything uncertain. Never pretend an equation or result appears in the full text when you only have the abstract.";

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\u0000/g, "").trim().slice(0, max) : "";
}

export function sanitizePaper(raw: unknown): PromptPaper {
  const p = (raw ?? {}) as Record<string, unknown>;
  const authors = Array.isArray(p.authors)
    ? p.authors
        .slice(0, 12)
        .map((a) => clean(typeof a === "string" ? a : (a as { name?: unknown })?.name, 120))
        .filter(Boolean)
    : [];
  const fields = Array.isArray(p.fields)
    ? p.fields.slice(0, 8).map((f) => clean(f, 80)).filter(Boolean)
    : [];
  const year = Number(p.year);
  const cites = Number(p.citations);
  return {
    id: clean(p.id, 32),
    title: clean(p.title, 500) || "Untitled work",
    authors,
    year: Number.isFinite(year) ? year : null,
    venue: clean(p.venue, 240) || null,
    citations: Number.isFinite(cites) ? cites : 0,
    doi: clean(p.doi, 120) || null,
    fields,
    abstract: clean(p.abstract, 6500) || null,
  };
}

export function paperContext(paper: PromptPaper): string {
  const lines = [
    `Title: ${paper.title}`,
    `Authors: ${paper.authors.length ? paper.authors.join(", ") : "Not listed"}`,
    `Year: ${paper.year ?? "Unknown"}`,
    `Venue: ${paper.venue ?? "Not listed"}`,
    `Citations: ${paper.citations}`,
    paper.doi ? `DOI: ${paper.doi}` : null,
    paper.fields.length ? `Topics: ${paper.fields.join("; ")}` : null,
    "",
    "Abstract:",
    paper.abstract ?? "(OpenAlex has no abstract for this work.)",
  ].filter((line): line is string => line !== null);
  return lines.join("\n");
}

export function buildPrompt(input: PromptInput): BuiltPrompt {
  const context = paperContext(input.paper);
  const baseSystem = `You are OpenCite's research copilot: a careful scientist and generous teacher. You help students and researchers understand real papers. ${MATH_RULES} ${HONESTY_RULES} Do not mention prompts, policies or that you are a language model. Begin directly with the substance.`;

  switch (input.task) {
    case "explain":
      return {
        json: false,
        maxTokens: 1400,
        temperature: 0.4,
        messages: [
          { role: "system", content: baseSystem },
          {
            role: "user",
            content: `Explain this paper in plain English for a bright undergraduate who knows the basics but not this subfield.

Paper:
${context}

Use this shape:
## The question
One or two sentences.
## The key idea
Two or three short paragraphs with the core intuition. Define each technical term the first time you use it.
## Why it matters
Two or three sentences on the consequence or application.
## A picture to keep
One concrete analogy, and one sentence on where the analogy breaks.

Avoid hype. If the abstract omits something important, say so plainly.`,
          },
        ],
      };

    case "equations":
      return {
        json: false,
        maxTokens: 1900,
        temperature: 0.3,
        messages: [
          { role: "system", content: baseSystem },
          {
            role: "user",
            content: `Extract the key equations and derivations that this paper is about, and explain them.

Paper:
${context}

Rules:
- If the abstract states or clearly implies an equation, present it as display math and give it a short name.
- If the abstract does not contain equations, say that clearly first. Then present the canonical equations of the topic as context, labelled "Background equation — not quoted from the abstract".
- If you write a derivation step, say which assumption it uses.

For each equation use:
### Name
$$ ... $$
- **Symbols:** define every symbol.
- **Assumes:** the physical or mathematical assumptions.
- **Why it matters:** one or two sentences on what it lets you calculate or conclude.`,
          },
        ],
      };

    case "critique":
      return {
        json: false,
        maxTokens: 1500,
        temperature: 0.35,
        messages: [
          { role: "system", content: baseSystem },
          {
            role: "user",
            content: `Give a fair, rigorous critique of this paper, working from the material supplied.

Paper:
${context}

Use this shape:
## Strengths
Two or three specific points.
## Limits and edge cases
The assumptions that could fail, regimes where the method breaks, or ambiguities in the argument. Be concrete. Do not invent results that are not in the abstract; frame abstract-only concerns as questions to check in the full text.
## Open questions
Two or three follow-up questions worth testing.
## One decisive test
A single experiment, proof step or numerical check that would most cleanly challenge or confirm the main claim.`,
          },
        ],
      };

    case "chat": {
      const turns = (input.messages ?? [])
        .slice(-14)
        .map((m) => ({
          role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
          content: clean(m.content, 4000),
        }))
        .filter((m) => m.content.length > 0);
      if (!turns.length || turns[turns.length - 1].role !== "user") {
        turns.push({ role: "user", content: "Give me a quick orientation to this paper." });
      }
      return {
        json: false,
        maxTokens: 1100,
        temperature: 0.4,
        messages: [
          { role: "system", content: baseSystem },
          {
            role: "user",
            content: `We are discussing this paper:\n\n${context}\n\nAnswer questions about it. If the answer needs a result that is not in the supplied material, say what you would need to check in the full paper.`,
          },
          { role: "assistant", content: "Understood. Ask me anything about this paper." },
          ...turns,
        ],
      };
    }

    case "feynman": {
      const explanation = clean(input.explanation, 8000);
      return {
        json: true,
        maxTokens: 2000,
        temperature: 0.25,
        messages: [
          { role: "system", content: baseSystem },
          {
            role: "user",
            content: `A student wrote their own plain-language explanation of this paper. Grade how well they understand it, like a patient tutor using the Feynman technique.

Paper:
${context}

Student's explanation:
"""
${explanation}
"""

Return ONLY one valid JSON object, with no markdown fence and no text outside it, using exactly this shape:
{
  "score": <integer 0 to 100>,
  "verdict": "<one encouraging, honest sentence>",
  "strengths": ["<specific thing they got right>", "..."],
  "gaps": ["<important idea that is missing, vague or wrong>", "..."],
  "missingAssumptions": ["<assumption or condition they did not mention>", "..."],
  "modelExplanation": "<a clear 2-3 paragraph model explanation that fills the gaps, Markdown with $...$ math allowed, inside a JSON string>",
  "flashcards": [
    {"front": "<one focused question>", "back": "<short answer, $...$ math allowed>"}
  ]
}

Rules:
- Base the grade on what the student actually wrote. Do not give credit for ideas they did not mention.
- 2 to 4 items per array. Use [] only when there is truly nothing to list.
- Write 3 to 5 flashcards targeting the gaps and the core idea. Each answer must be self-contained.
- Score guide: 90+ accurate and intuitive; 70-89 solid with gaps; 50-69 partial; below 50 major confusion.
- Escape any double quotes inside JSON strings. Do not use literal newlines inside JSON strings.`,
          },
        ],
      };
    }

    case "matrix": {
      return {
        json: true,
        maxTokens: 900,
        temperature: 0.2,
        messages: [
          { role: "system", content: baseSystem },
          {
            role: "user",
            content: `Build one row of a literature comparison matrix for this paper.

Paper:
${context}

Return ONLY one valid JSON object, no markdown fence, with exactly these four string fields. Each value must be 1 to 2 concise sentences (at most 45 words). Use $...$ inline math when it genuinely helps. If the abstract does not say, write "Not stated in the available abstract" and add what can reasonably be inferred, clearly marked as inference. Do not leave a field empty.

{
  "methodology": "<study design, model, experiment, proof technique or data used>",
  "keyFinding": "<the main result or claim>",
  "mathFramework": "<equations, formalism or theoretical frame; or 'Not stated in the available abstract'>",
  "limitations": "<limits the paper admits or that follow from the abstract-only scope>"
}`,
          },
        ],
      };
    }

    case "concepts": {
      return {
        json: true,
        maxTokens: 1600,
        temperature: 0.3,
        messages: [
          { role: "system", content: baseSystem },
          {
            role: "user",
            content: `Create a concept mind-map for this paper for a student revising it.

Paper:
${context}

Return ONLY one valid JSON object, no markdown fence, using exactly this shape:
{
  "core": "<one-sentence central claim of the paper>",
  "concepts": [
    {"label": "<short concept name, 2-5 words>", "explanation": "<2 or 3 clear sentences a student could revise from, with $...$ math where useful>"}
  ],
  "links": [
    {"from": -1, "to": 0, "relation": "<short linking phrase>"}
  ]
}

Rules:
- 5 or 6 concepts, ordered from most foundational to most applied. If the abstract is missing, use 4 or 5 concepts and keep them close to the title.
- "from" and "to" are indices: -1 means the central paper idea, 0..N-1 are concepts.
- Give at least one link for every concept, so the map is connected. Add 1 or 2 concept-to-concept links if they genuinely help.
- Put any newlines inside strings as \\n if needed. Escape double quotes.`,
          },
        ],
      };
    }
  }
}

/* ------------------------------------------------------------------ */
/* Response parsing helpers                                            */
/* ------------------------------------------------------------------ */

export function parseJsonLoose<T>(raw: string): T | null {
  if (typeof raw !== "string") return null;
  let text = raw.trim();
  text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const attempts = [text];
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first >= 0 && last > first) attempts.push(text.slice(first, last + 1));
  for (const candidate of attempts) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // try the next shape
    }
  }
  return null;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function asStringList(value: unknown, limit = 5): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => asString(v))
    .filter(Boolean)
    .slice(0, limit);
}

export function normalizeFeynmanFeedback(raw: unknown): FeynmanFeedback | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const scoreRaw = Number(r.score);
  const score = Number.isFinite(scoreRaw) ? Math.max(0, Math.min(100, Math.round(scoreRaw))) : null;
  if (score === null) return null;
  const cards = Array.isArray(r.flashcards)
    ? r.flashcards
        .map((c) => {
          const card = (c ?? {}) as Record<string, unknown>;
          return { front: asString(card.front), back: asString(card.back) };
        })
        .filter((c) => c.front && c.back)
        .slice(0, 6)
    : [];
  return {
    score,
    verdict: asString(r.verdict, "Here is what landed and what to sharpen."),
    strengths: asStringList(r.strengths),
    gaps: asStringList(r.gaps),
    missingAssumptions: asStringList(r.missingAssumptions),
    modelExplanation: asString(r.modelExplanation),
    flashcards: cards,
  };
}

export function normalizeMatrixAnalysis(raw: unknown): MatrixAnalysis | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const methodology = asString(r.methodology);
  const keyFinding = asString(r.keyFinding);
  const mathFramework = asString(r.mathFramework);
  const limitations = asString(r.limitations);
  if (!methodology && !keyFinding && !mathFramework && !limitations) return null;
  return {
    methodology: methodology || "Not stated in the available abstract",
    keyFinding: keyFinding || "Not stated in the available abstract",
    mathFramework: mathFramework || "Not stated in the available abstract",
    limitations: limitations || "Not stated in the available abstract",
    analyzedAt: Date.now(),
  };
}

export interface ConceptMapResult {
  core: string;
  concepts: { label: string; explanation: string }[];
  links: { from: number; to: number; relation: string }[];
}

export function normalizeConceptMap(raw: unknown): ConceptMapResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const concepts = Array.isArray(r.concepts)
    ? r.concepts
        .map((c, index) => {
          const item = (c ?? {}) as Record<string, unknown>;
          return {
            label: asString(item.label, `Concept ${index + 1}`).slice(0, 80) || `Concept ${index + 1}`,
            explanation: asString(item.explanation),
          };
        })
        .filter((c) => c.explanation)
        .slice(0, 6)
    : [];
  if (!concepts.length) return null;
  const links = Array.isArray(r.links)
    ? r.links
        .map((l) => {
          const item = (l ?? {}) as Record<string, unknown>;
          return {
            from: Number(item.from),
            to: Number(item.to),
            relation: asString(item.relation, "relates to").slice(0, 64) || "relates to",
          };
        })
        .filter(
          (l) =>
            Number.isInteger(l.from) &&
            Number.isInteger(l.to) &&
            l.from >= -1 &&
            l.from < concepts.length &&
            l.to >= -1 &&
            l.to < concepts.length &&
            l.from !== l.to,
        )
        .slice(0, 18)
    : [];
  return {
    core: asString(r.core, "The central idea of this paper."),
    concepts,
    links,
  };
}
