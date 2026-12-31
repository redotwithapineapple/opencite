"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Bug, CheckCircle2, ImagePlus, LoaderCircle, Trash2, X } from "lucide-react";
import { pushClientError, recentClientErrors } from "@/lib/client-log";
import { formatNumber } from "@/lib/format";

interface BugReportModalProps {
  open: boolean;
  onClose: () => void;
  pageLabel: string;
}

interface Shot {
  file: File;
  preview: string;
  name: string;
}

const DRAFT_KEY = "opencite:bug-draft:v1";
const APP_VERSION = "1.0.0";

function sanitizeLine(text: string): string {
  return text
    .replace(/\b(pk_|pat_|pbt_|sk-)[A-Za-z0-9._-]+/g, "[key]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [key]")
    .replace(/\/(?:Users|home)\/[^\s"']+/g, "[path]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

function loadDraft(): { description: string; email: string } {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return { description: "", email: "" };
    const parsed = JSON.parse(raw) as { description?: unknown; email?: unknown };
    return {
      description: typeof parsed.description === "string" ? parsed.description : "",
      email: typeof parsed.email === "string" ? parsed.email : "",
    };
  } catch {
    return { description: "", email: "" };
  }
}

async function shrinkScreenshot(file: File): Promise<File> {
  const allowed = ["image/png", "image/jpeg", "image/webp"];
  if (!allowed.includes(file.type)) throw new Error("Use PNG, JPEG or WebP images.");
  if (file.size > 20 * 1024 * 1024) throw new Error("That screenshot is too large to attach.");
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("That image could not be read."));
      img.src = url;
    });
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height, 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("The screenshot could not be prepared.");
    ctx.fillStyle = "#0b0d12";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (!blob) throw new Error("The screenshot could not be prepared.");
    const baseName = file.name.replace(/\.[^.]+$/, "") || "screenshot";
    return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function BugReportModal({ open, onClose, pageLabel }: BugReportModalProps) {
  const [description, setDescription] = useState("");
  const [email, setEmail] = useState("");
  const [shots, setShots] = useState<Shot[]>([]);
  const [shotError, setShotError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const shotsRef = useRef<Shot[]>([]);
  shotsRef.current = shots;

  useEffect(() => {
    if (!open) return;
    const draft = loadDraft();
    setDescription(draft.description);
    setEmail(draft.email);
    setError(null);
    setShotError(null);
    setSent(false);
    const timer = window.setTimeout(() => textareaRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.preview));
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ description, email }));
    } catch {
      // Draft persistence is a convenience only.
    }
  }, [description, email, open]);

  if (!open) return null;

  const platformLine = (() => {
    const ua = navigator.userAgent;
    const browser =
      /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
    const os = /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "Web";
    return `${browser} on ${os}`;
  })();
  const viewport = `${window.innerWidth}×${window.innerHeight}`;
  const errorLines = recentClientErrors()
    .map((entry) => sanitizeLine(entry.message))
    .filter(Boolean);
  const alsoSent = [
    `OpenCite ${APP_VERSION} on ${platformLine}, window ${viewport}`,
    `Pages: ${pageLabel}`,
    `Messages: ${errorLines.length ? errorLines.join(" | ") : "none"}`,
  ]
    .join("\n")
    .slice(0, 950);

  const cleanDescription = description.trim();
  const canSend = cleanDescription.length >= 10 && !sending;

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    setShotError(null);
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!picked.length) return;
    const room = 3 - shots.length;
    if (room <= 0) {
      setShotError("You can attach up to 3 screenshots.");
      return;
    }
    const next: Shot[] = [];
    for (const file of picked.slice(0, room)) {
      try {
        const small = await shrinkScreenshot(file);
        if (small.size > 5 * 1024 * 1024) {
          setShotError("Each screenshot must be under 5 MB after resizing.");
          continue;
        }
        next.push({ file: small, preview: URL.createObjectURL(small), name: small.name });
      } catch (e) {
        setShotError(e instanceof Error ? e.message : "That screenshot could not be attached.");
      }
    }
    if (next.length) setShots((prev) => [...prev, ...next].slice(0, 3));
    if (picked.length > room) setShotError("Only the first 3 screenshots are attached.");
  };

  const removeShot = (index: number) => {
    setShots((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== index);
    });
  };

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    const finalDescription = `${cleanDescription}\n\nAlso sent:\n${alsoSent}`.slice(0, 5000);

    const form = new FormData();
    form.set("description", finalDescription);
    if (email.trim()) form.set("email", email.trim());
    shots.forEach((shot) => form.append("screenshots", shot.file, shot.name));

    try {
      const res = await fetch("/api/report?app=opencite", {
        method: "POST",
        body: form,
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!res.ok || !data?.ok) {
        const message =
          typeof data?.error === "string" && data.error
            ? data.error
            : "The report could not be sent right now. Your message is still here — try again.";
        throw new Error(message);
      }
      setSent(true);
      shots.forEach((shot) => URL.revokeObjectURL(shot.preview));
      setShots([]);
      try {
        window.sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore
      }
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "The report could not be sent right now. Your message is still here — try again.";
      setError(message);
      pushClientError(`Bug report failed: ${message}`);
    } finally {
      setSending(false);
    }
  };

  const finish = () => {
    shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.preview));
    setShots([]);
    setDescription("");
    setEmail("");
    onClose();
  };

  return (
    <div
      className="modal-backdrop bug-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-card bug-card glass" role="dialog" aria-modal="true" aria-labelledby="bug-title">
        <header className="modal-head">
          <div className="bug-title-wrap">
            <span className="bug-icon" aria-hidden="true">
              <Bug size={18} />
            </span>
            <h2 id="bug-title">{sent ? "Report sent" : "Report a Bug"}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={sent ? finish : onClose} aria-label="Close bug report">
            <X size={18} />
          </button>
        </header>

        {sent ? (
          <div className="bug-success">
            <span className="success-badge" aria-hidden="true">
              <CheckCircle2 size={26} />
            </span>
            <p className="bug-success-title">Thank you. It is now with the people who build OpenCite.</p>
            <p className="modal-copy">We read every report. If you left an email, we will write when it is fixed.</p>
            <button type="button" className="btn btn-primary" onClick={finish}>
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="modal-body bug-body">
              <label className="field">
                <span>
                  What went wrong? <em>{formatNumber(cleanDescription.length)} / 4,000</em>
                </span>
                <textarea
                  ref={textareaRef}
                  value={description}
                  onChange={(event) => setDescription(event.target.value.slice(0, 4000))}
                  placeholder="What did you do? What happened? What did you expect?"
                  rows={6}
                />
              </label>

              <div className="field">
                <span>
                  Screenshots (optional) <em>{shots.length} / 3</em>
                </span>
                <div className="shot-row">
                  {shots.map((shot, index) => (
                    <div className="shot-thumb" key={shot.preview}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={shot.preview} alt={`Screenshot ${index + 1}`} />
                      <button
                        type="button"
                        onClick={() => removeShot(index)}
                        aria-label={`Remove screenshot ${index + 1}`}
                        title="Remove screenshot"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                  {shots.length < 3 && (
                    <button
                      type="button"
                      className="shot-add"
                      onClick={() => fileRef.current?.click()}
                      aria-label="Add screenshots"
                    >
                      <ImagePlus size={18} />
                      <span>Add</span>
                    </button>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    hidden
                    onChange={handleFiles}
                  />
                </div>
                {shotError && <p className="form-error">{shotError}</p>}
              </div>

              <label className="field">
                <span>Email (optional)</span>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value.slice(0, 200))}
                  placeholder="We write to you when it is fixed"
                  autoComplete="email"
                />
              </label>

              <div className="also-sent">
                <span className="eyebrow">Also sent</span>
                <pre>{alsoSent}</pre>
              </div>

              {error && (
                <p className="form-error bug-error" role="alert">
                  {error}
                </p>
              )}
            </div>

            <footer className="modal-foot">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Close
              </button>
              <button type="button" className="btn btn-primary" onClick={send} disabled={!canSend}>
                {sending ? (
                  <>
                    <LoaderCircle size={15} className="spin" /> Sending…
                  </>
                ) : (
                  "Send Report"
                )}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
