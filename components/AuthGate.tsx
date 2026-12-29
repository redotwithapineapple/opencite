"use client";

import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Brain,
  Bug,
  Check,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Waypoints,
} from "lucide-react";
import type { AuthInfo } from "@/lib/types";
import Logo from "./Logo";

interface AuthGateProps {
  auth: AuthInfo | null;
  onRefresh: () => Promise<void>;
  onContinueLocal: () => void;
  onOpenBug: () => void;
}

function withReturnTo(claimUrl: string): string {
  try {
    const url = new URL(claimUrl, window.location.origin);
    url.searchParams.set("return_to", window.location.href);
    return url.toString();
  } catch {
    return claimUrl;
  }
}

const FEATURES = [
  {
    icon: BookOpen,
    title: "250M+ real papers",
    copy: "Live search and citation data from OpenAlex. No mock records, ever.",
  },
  {
    icon: Waypoints,
    title: "See the whole field",
    copy: "Foundational works, citing papers and related ideas on one calm map.",
  },
  {
    icon: Brain,
    title: "Study that sticks",
    copy: "Explain ideas back, get honest feedback, then review the cards it makes.",
  },
];

const CONSTELLATION = [
  { x: 54, y: 58, r: 3.2, color: "#6FD6FF" },
  { x: 98, y: 34, r: 4.4, color: "#9D8CFF" },
  { x: 146, y: 52, r: 3, color: "#7CE8C5" },
  { x: 168, y: 108, r: 4.8, color: "#FFC97A" },
  { x: 126, y: 142, r: 3.2, color: "#6FD6FF" },
  { x: 74, y: 132, r: 4, color: "#9D8CFF" },
  { x: 30, y: 104, r: 2.8, color: "#7CE8C5" },
  { x: 236, y: 54, r: 3.4, color: "#FFC97A" },
  { x: 286, y: 88, r: 4.2, color: "#9D8CFF" },
  { x: 254, y: 146, r: 3, color: "#6FD6FF" },
  { x: 308, y: 34, r: 2.6, color: "#7CE8C5" },
];

const CONSTELLATION_LINKS: [number, number][] = [
  [1, 0], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [0, 6], [0, 5], [1, 5],
  [3, 9], [3, 7], [7, 8], [8, 9], [8, 10], [7, 10],
];

export default function AuthGate({ auth, onRefresh, onContinueLocal, onOpenBug }: AuthGateProps) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const configured = Boolean(auth?.configured);
  const state = auth?.state ?? "loading";

  const signIn = async () => {
    if (!auth || !auth.configured || auth.state !== "sign_in") return;
    const { embedUrl, claimUrl } = auth;
    setNote(null);

    if (!embedUrl || !window.Publik) {
      window.location.assign(withReturnTo(claimUrl));
      return;
    }

    setBusy(true);
    try {
      await window.Publik.signIn({ embedUrl });
      setNote("Checking your publik account…");
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      await onRefresh();
      setNote("Sign-in did not finish. Try again, or open publik in this tab.");
    } catch {
      window.location.assign(withReturnTo(claimUrl));
    } finally {
      setBusy(false);
    }
  };

  const retry = async () => {
    setBusy(true);
    setNote(null);
    try {
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gate">
      <header className="gate-top">
        <Logo size="lg" />
        <button
          type="button"
          className="bug-button gate-bug"
          onClick={onOpenBug}
          aria-label="Report a Bug"
          title="Report a Bug"
          data-tooltip="Report a Bug"
        >
          <Bug size={19} />
        </button>
      </header>

      <main className="gate-main">
        <section className="gate-pitch">
          <span className="eyebrow eyebrow-accent">Open research, clearly connected</span>
          <h1>
            Read less <em>randomly.</em>
            <br />
            Understand more deeply.
          </h1>
          <p className="gate-lede">
            OpenCite turns a pile of papers into a field you can see. Search real literature, follow the citation
            graph, and study ideas until they are truly yours.
          </p>

          <ul className="gate-features">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <li key={feature.title}>
                  <span className="gate-feature-icon">
                    <Icon size={17} />
                  </span>
                  <div>
                    <strong>{feature.title}</strong>
                    <p>{feature.copy}</p>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="gate-constellation" aria-hidden="true">
            <svg viewBox="0 0 340 186" fill="none">
              <defs>
                <radialGradient id="constellation-glow" cx="50%" cy="50%" r="50%">
                  <stop stopColor="#8E7FFF" stopOpacity="0.34" />
                  <stop offset="1" stopColor="#8E7FFF" stopOpacity="0" />
                </radialGradient>
              </defs>
              <ellipse cx="170" cy="96" rx="162" ry="86" fill="url(#constellation-glow)" />
              {CONSTELLATION_LINKS.map(([a, b], index) => {
                const from = CONSTELLATION[a];
                const to = CONSTELLATION[b];
                return (
                  <line
                    key={index}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="1"
                    strokeDasharray={index > 8 ? "3 5" : undefined}
                  />
                );
              })}
              {CONSTELLATION.map((node, index) => (
                <g key={index}>
                  <circle cx={node.x} cy={node.y} r={node.r + 6} fill={node.color} fillOpacity="0.1" />
                  <circle cx={node.x} cy={node.y} r={node.r} fill={node.color} />
                  <circle cx={node.x} cy={node.y} r={node.r + 0.5} stroke="rgba(255,255,255,0.55)" strokeWidth="0.8" />
                </g>
              ))}
              <g>
                <circle cx="182" cy="96" r="20" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.5)" />
                <circle cx="182" cy="96" r="8" fill="#F5F3FF" />
                <circle cx="182" cy="96" r="14.5" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
              </g>
            </svg>
            <span className="constellation-caption">A field, mapped in one view</span>
          </div>
        </section>

        <section className="gate-card glass" aria-live="polite">
          {state === "loading" && (
            <div className="gate-card-inner gate-loading">
              <LoaderCircle size={24} className="spin" />
              <h2>Opening your research desk…</h2>
              <p>Checking how this workspace is connected.</p>
            </div>
          )}

          {state === "unconfigured" && (
            <div className="gate-card-inner">
              <span className="gate-badge">
                <span className="badge-dot" /> Live preview mode
              </span>
              <h2>Step into the studio</h2>
              <p className="gate-card-copy">
                Publik sign-in is not connected to this deployment yet. You can explore every research and study
                tool locally, and add your own AI key whenever you want the copilot.
              </p>
              <button type="button" className="btn btn-primary btn-lg btn-block" onClick={onContinueLocal}>
                Continue in local mode <ArrowRight size={17} />
              </button>
              <ul className="gate-checks">
                <li><Check size={14} /> Live OpenAlex search and citation maps</li>
                <li><Check size={14} /> Collections, study board and flashcards saved in this browser</li>
                <li><Check size={14} /> AI copilot with your OpenAI, OpenRouter or DeepSeek key</li>
              </ul>
              <p className="gate-fineprint">
                <ShieldCheck size={14} /> No account needed for this local preview.
              </p>
            </div>
          )}

          {state === "sign_in" && auth?.configured && auth.state === "sign_in" && (
            <div className="gate-card-inner">
              <span className="gate-badge">
                <span className="badge-dot badge-dot-live" /> Publik sign-in
              </span>
              <h2>Sign in to OpenCite</h2>
              <p className="gate-card-copy">
                One publik account keeps your AI usage in one place. Sign in here to open your desk.
              </p>
              <button type="button" className="btn btn-primary btn-lg btn-block" onClick={signIn} disabled={busy}>
                {busy ? (
                  <>
                    <LoaderCircle size={17} className="spin" /> Checking your account…
                  </>
                ) : (
                  <>
                    Sign in with publik <ArrowRight size={17} />
                  </>
                )}
              </button>
              {note && (
                <p className="gate-note" role="status">
                  {note}{" "}
                  <a href={withReturnTo(auth.claimUrl)}>Open publik in this tab</a>
                </p>
              )}
              <ul className="gate-checks">
                <li><Check size={14} /> Sign-in opens right here, in a frame over this page</li>
                <li><Check size={14} /> Research copilot runs on publik API, or your own key</li>
                <li><Check size={14} /> No pay screen at the door. Plans are offered only when you need credit</li>
              </ul>
              <p className="gate-fineprint">
                <ShieldCheck size={14} /> OpenCite never sees your publik password.
              </p>
            </div>
          )}

          {state === "unreachable" && (
            <div className="gate-card-inner">
              <span className="gate-badge gate-badge-warn">Connection problem</span>
              <h2>publik is not reachable</h2>
              <p className="gate-card-copy">
                {auth && auth.state === "unreachable" && auth.message
                  ? auth.message
                  : "publik is not reachable. Check your connection."}
              </p>
              <button type="button" className="btn btn-primary btn-lg btn-block" onClick={retry} disabled={busy}>
                {busy ? <LoaderCircle size={17} className="spin" /> : <RefreshCw size={16} />}
                {busy ? "Trying again…" : "Retry"}
              </button>
              <p className="gate-fineprint">
                <ShieldCheck size={14} /> Your work stays in this browser while we reconnect.
              </p>
            </div>
          )}

          {configured && state === "claimed" && (
            <div className="gate-card-inner gate-loading">
              <LoaderCircle size={24} className="spin" />
              <h2>Opening your desk…</h2>
              <p>Your publik session is ready.</p>
            </div>
          )}
        </section>
      </main>

      <footer className="gate-foot">
        <span>Paper data from OpenAlex</span>
        <span className="gate-foot-dot" />
        <span>Your notes stay on this device</span>
      </footer>
    </div>
  );
}
