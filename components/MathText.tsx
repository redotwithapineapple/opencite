"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/format";
import { katexMacros, richHtml } from "@/lib/rich-text";

declare global {
  interface Window {
    renderMathInElement?: (
      element: HTMLElement,
      options: {
        delimiters?: Array<{ left: string; right: string; display: boolean }>;
        throwOnError?: boolean;
        errorColor?: string;
        strict?: string | boolean;
        trust?: boolean;
        macros?: Record<string, string>;
        ignoredTags?: string[];
      },
    ) => void;
  }
}

interface MathTextProps {
  text: string;
  markdown?: boolean;
  className?: string;
  inline?: boolean;
  title?: string;
}

/**
 * Renders plain text or Markdown and lets KaTeX typeset $...$, $$...$$,
 * \(...\) and \[...\] after the content lands in the DOM.
 */
export default function MathText({ text, markdown = false, className, inline = false, title }: MathTextProps) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const divRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = inline ? spanRef.current : divRef.current;
    if (!el) return;
    el.innerHTML = richHtml(text, markdown);
    el.querySelectorAll("a").forEach((anchor) => {
      anchor.setAttribute("target", "_blank");
      anchor.setAttribute("rel", "noopener noreferrer");
    });

    let cancelled = false;
    let timer = 0;
    let attempts = 0;

    const run = () => {
      if (cancelled) return;
      const render = window.renderMathInElement;
      if (typeof render === "function") {
        try {
          render(el, {
            delimiters: [
              { left: "$$", right: "$$", display: true },
              { left: "\\[", right: "\\]", display: true },
              { left: "\\(", right: "\\)", display: false },
              { left: "$", right: "$", display: false },
            ],
            throwOnError: false,
            errorColor: "#ff9b9b",
            strict: "ignore",
            trust: false,
            macros: katexMacros(),
          });
        } catch {
          // The source stays readable if KaTeX cannot process a formula.
        }
      } else if (attempts < 40) {
        attempts += 1;
        timer = window.setTimeout(run, 150);
      }
    };
    run();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [text, markdown, inline]);

  const classes = cn("math-text", !markdown && "math-plain", className);
  if (inline) {
    return <span ref={spanRef} className={classes} title={title} suppressHydrationWarning />;
  }
  return <div ref={divRef} className={classes} title={title} suppressHydrationWarning />;
}
