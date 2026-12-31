import DOMPurify from "dompurify";
import { marked } from "marked";

/**
 * Display math ($$...$$ and \[...\]) first, inline \(...\) next, and inline
 * $...$ last. The inline rule skips escaped dollars and currency-like text
 * such as "$5 and $10" by requiring math to start and end without whitespace.
 */
const MATH_RE =
  /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<!\\)\$(?![\s$])([^$\n]+?)(?<![\s\\])\$(?![\s$]|\d)/g;

const TOKEN = (index: number) => `OCMATHPLACEHOLDER${index}END`;
const ESCAPED_DOLLAR_TOKEN = "OCESCAPEDDOLLARPLACEHOLDEREND";
const ESCAPED_DOLLAR_HTML = '<span class="math-escape">$</span>';

const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "ul", "ol", "li",
  "strong", "em", "del", "blockquote", "code", "pre", "table", "thead", "tbody",
  "tr", "th", "td", "a", "sup", "sub", "span",
];

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function restoreMath(html: string, blocks: string[]): string {
  return html.replace(/OCMATHPLACEHOLDER(\d+)END/g, (_match, index: string) => {
    const math = blocks[Number(index)];
    return math ? escapeHtml(math) : "";
  });
}

/**
 * Turn copilot Markdown into sanitized HTML while protecting math from the
 * Markdown parser. KaTeX renders the restored delimiters in MathText.
 */
export function richHtml(text: string, markdown: boolean): string {
  if (!text) return "";
  if (!markdown) return escapeHtml(text);

  const blocks: string[] = [];
  const protectedText = text
    .replace(/\\\$/g, ESCAPED_DOLLAR_TOKEN)
    .replace(MATH_RE, (match) => {
      const index = blocks.push(match) - 1;
      return TOKEN(index);
    });

  let html: string;
  try {
    html = marked.parse(protectedText, {
      gfm: true,
      breaks: true,
      async: false,
    }) as string;
  } catch {
    html = `<p>${escapeHtml(protectedText)}</p>`;
  }

  const clean =
    typeof window === "undefined"
      ? html
      : DOMPurify.sanitize(html, {
          ALLOWED_TAGS,
          ALLOWED_ATTR: ["href", "title", "target", "rel", "class", "start", "colspan", "rowspan"],
          ALLOW_DATA_ATTR: false,
        });

  return restoreMath(clean, blocks).split(ESCAPED_DOLLAR_TOKEN).join(ESCAPED_DOLLAR_HTML);
}

export function katexMacros(): Record<string, string> {
  return {
    "\\ket": "\\left|#1\\right\\rangle",
    "\\bra": "\\left\\langle#1\\right|",
    "\\braket": "\\left\\langle#1\\middle|#2\\right\\rangle",
    "\\Tr": "\\operatorname{Tr}",
    "\\dd": "\\mathrm{d}",
  };
}
