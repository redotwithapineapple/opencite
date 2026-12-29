export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function formatNumber(value: number | null | undefined): string {
  if (typeof value !== "number" || Number.isNaN(value)) return "0";
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatCompact(value: number | null | undefined): string {
  if (typeof value !== "number" || Number.isNaN(value)) return "0";
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: value >= 10000 ? 1 : 0,
  }).format(value);
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function authorLine(
  authors: { name: string }[],
  authorCount?: number,
  max = 3,
): string {
  if (!authors.length) return "Unknown authors";
  const shown = authors.slice(0, max).map((a) => a.name);
  const total = Math.max(authorCount ?? authors.length, authors.length);
  if (total > max) {
    if (max === 1) return `${shown[0]} et al.`;
    return `${shown.slice(0, max - 1).join(", ")} & ${shown[max - 1]} et al.`;
  }
  if (shown.length === 1) return shown[0];
  if (shown.length === 2) return `${shown[0]} & ${shown[1]}`;
  return `${shown.slice(0, -1).join(", ")} & ${shown[shown.length - 1]}`;
}

export function cleanDoiInput(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const match = text.match(/10\.\d{4,9}\/[-._;()/:a-z0-9]+/i);
  return match ? match[0].replace(/[.,;]+$/g, "") : null;
}

export function openAlexWorkUrl(id: string): string {
  return `https://openalex.org/${id}`;
}

export function plainText(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const YEAR_STOPS: Array<[number, number, number, number]> = [
  // position, r, g, b
  [0, 86, 116, 255],
  [0.36, 56, 173, 255],
  [0.66, 64, 220, 198],
  [1, 255, 201, 118],
];

export function yearColor(year: number | null, minYear: number, maxYear: number): string {
  const y = year ?? minYear;
  const span = Math.max(1, maxYear - minYear);
  const t = Math.max(0, Math.min(1, (y - minYear) / span));
  let a = YEAR_STOPS[0];
  let b = YEAR_STOPS[YEAR_STOPS.length - 1];
  for (let i = 0; i < YEAR_STOPS.length - 1; i++) {
    if (t >= YEAR_STOPS[i][0] && t <= YEAR_STOPS[i + 1][0]) {
      a = YEAR_STOPS[i];
      b = YEAR_STOPS[i + 1];
      break;
    }
  }
  const local = (t - a[0]) / Math.max(0.0001, b[0] - a[0]);
  const r = Math.round(a[1] + (b[1] - a[1]) * local);
  const g = Math.round(a[2] + (b[2] - a[2]) * local);
  const bl = Math.round(a[3] + (b[3] - a[3]) * local);
  return `rgb(${r}, ${g}, ${bl})`;
}

export function relativeDate(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const day = 86_400_000;
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)} min ago`;
  if (diff < day) return `${Math.round(diff / 3_600_000)} h ago`;
  if (diff < 7 * day) return `${Math.round(diff / day)} d ago`;
  return new Date(timestamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      const written = await Promise.race([
        navigator.clipboard.writeText(text).then(() => true),
        new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 1200)),
      ]);
      if (written) return true;
    }
  } catch {
    // fall through to the selection-based fallback
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 60) || "opencite"
  );
}
