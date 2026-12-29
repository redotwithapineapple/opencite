"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bug,
  ChevronDown,
  Compass,
  GraduationCap,
  LibraryBig,
  LoaderCircle,
  Settings2,
  Sparkles,
  Waypoints,
} from "lucide-react";
import {
  effectiveAiProvider,
  openPublikPlan,
  providerLabel,
} from "@/lib/ai-client";
import { cn, downloadText, formatNumber, slugify } from "@/lib/format";
import { exportableWorkspace, workspaceMarkdown } from "@/lib/export";
import { toast } from "@/lib/toast";
import type { AuthInfo, ViewKey } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";
import Logo from "./Logo";

interface TopNavProps {
  view: ViewKey;
  auth: AuthInfo;
  onNavigate: (view: ViewKey) => void;
  onOpenBug: () => void;
  onOpenSettings: () => void;
  onRefreshAuth: () => Promise<void> | void;
}

const NAV_ITEMS: { key: ViewKey; label: string; short: string; icon: typeof Compass }[] = [
  { key: "discover", label: "Discover", short: "Discover", icon: Compass },
  { key: "graph", label: "Citation graph", short: "Graph", icon: Waypoints },
  { key: "study", label: "Study studio", short: "Study", icon: GraduationCap },
  { key: "library", label: "Library", short: "Library", icon: LibraryBig },
];

function resetDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function TopNav({
  view,
  auth,
  onNavigate,
  onOpenBug,
  onOpenSettings,
  onRefreshAuth,
}: TopNavProps) {
  const workspace = useWorkspace();
  const [open, setOpen] = useState(false);
  const [planBusy, setPlanBusy] = useState(false);
  const [usageBusy, setUsageBusy] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  const claimed = auth.configured && auth.state === "claimed";
  const provider = effectiveAiProvider(workspace.aiConfig, claimed);
  const providerText = providerLabel(provider, workspace.aiConfig);
  const accountLabel = claimed ? (auth.handle ? `@${auth.handle}` : "publik") : "Local";
  const avatarText = claimed ? (auth.handle ? auth.handle.slice(0, 2).toUpperCase() : "PK") : "LC";

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (popRef.current && !popRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const navigate = (next: ViewKey) => {
    setOpen(false);
    onNavigate(next);
  };

  const handlePlan = async () => {
    setPlanBusy(true);
    try {
      await openPublikPlan();
      await onRefreshAuth();
      toast("Plan window closed. Your account is refreshed.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "No plan window is available right now.", "error");
    } finally {
      setPlanBusy(false);
    }
  };

  const toggleUsage = async (next: boolean) => {
    setUsageBusy(true);
    try {
      const res = await fetch("/api/publik/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usage: next }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; usage?: boolean; error?: string }
        | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "Usage counting could not be changed.");
      await onRefreshAuth();
      toast(next ? "Anonymous usage counting is on." : "Anonymous usage counting is off.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Usage counting could not be changed.", "error");
    } finally {
      setUsageBusy(false);
    }
  };

  const exportJson = () => {
    const data = exportableWorkspace(workspace);
    downloadText(
      "opencite-workspace.json",
      JSON.stringify(data, null, 2),
      "application/json;charset=utf-8",
    );
    toast("Workspace exported as JSON.", "success");
  };

  const exportMarkdown = () => {
    downloadText(
      "opencite-workspace.md",
      workspaceMarkdown(workspace),
      "text/markdown;charset=utf-8",
    );
    toast("Workspace exported as Markdown.", "success");
  };

  const usagePercent =
    claimed && auth.usedPercent != null
      ? Math.max(0, Math.min(100, auth.usedPercent))
      : null;
  const prepaidPercent =
    claimed && auth.prepaidRemainingPercent != null
      ? Math.max(0, Math.min(100, auth.prepaidRemainingPercent))
      : null;
  const reset = claimed ? resetDate(auth.resetsAt) : null;

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <button
            type="button"
            className="brand-button"
            onClick={() => navigate("discover")}
            aria-label="OpenCite home"
          >
            <Logo size="md" />
          </button>

          <nav className="desktop-nav" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = view === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={cn("nav-item", active && "is-active")}
                  aria-current={active ? "page" : undefined}
                  onClick={() => navigate(item.key)}
                >
                  <Icon size={15} strokeWidth={2} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="topbar-actions">
            <div className="account-wrap" ref={popRef}>
              <button
                type="button"
                className={cn("account-chip", open && "is-open")}
                onClick={() => setOpen((value) => !value)}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label={`Account menu: ${accountLabel}`}
              >
                <span className="account-avatar" aria-hidden="true">
                  {avatarText}
                </span>
                <span className="account-copy">
                  <span className="account-name">{accountLabel}</span>
                  <span className="account-provider">{providerText}</span>
                </span>
                <ChevronDown size={14} className={cn("account-chevron", open && "is-open")} />
              </button>

              {open && (
                <div className="account-popover glass" role="menu" aria-label="Account and workspace">
                  <div className="popover-account">
                    <span className="account-avatar account-avatar-lg" aria-hidden="true">
                      {avatarText}
                    </span>
                    <div>
                      <strong>{accountLabel}</strong>
                      <span>
                        {claimed
                          ? "Signed in with publik on this server"
                          : auth.configured
                            ? "Workspace waiting for publik sign-in"
                            : "Local workspace · saved in this browser"}
                      </span>
                    </div>
                  </div>

                  <div className="popover-section">
                    <div className="popover-row">
                      <span className="popover-label">
                        <Sparkles size={14} /> Research copilot
                      </span>
                      <span className={cn("mini-tag", provider === "none" && "is-muted")}>{providerText}</span>
                    </div>
                    <button
                      type="button"
                      className="popover-btn"
                      onClick={() => {
                        setOpen(false);
                        onOpenSettings();
                      }}
                    >
                      <Settings2 size={15} /> AI settings
                    </button>
                  </div>

                  {claimed && (
                    <div className="popover-section">
                      {auth.hasPlan ? (
                        usagePercent != null ? (
                          <div className="usage-block">
                            <div className="usage-head">
                              <span>{auth.planLabel ?? "Plan"} use</span>
                              <span>{formatNumber(usagePercent)}%</span>
                            </div>
                            <div className="usage-bar" role="presentation">
                              <i style={{ transform: `scaleX(${usagePercent / 100})` }} />
                            </div>
                            <small>
                              {formatNumber(Math.max(0, Math.round(100 - usagePercent)))}% left this period
                              {reset ? ` · resets ${reset}` : ""}
                            </small>
                          </div>
                        ) : prepaidPercent != null ? (
                          <div className="usage-block">
                            <div className="usage-head">
                              <span>Prepaid balance left</span>
                              <span>{formatNumber(prepaidPercent)}%</span>
                            </div>
                            <div className="usage-bar" role="presentation">
                              <i style={{ transform: `scaleX(${prepaidPercent / 100})` }} />
                            </div>
                            <small>publik shows use as a share, never as an amount.</small>
                          </div>
                        ) : (
                          <p className="popover-note">Your publik plan is active. Usage details appear after your first AI call.</p>
                        )
                      ) : (
                        <div className="usage-block">
                          <p className="popover-note">
                            No plan or credit is linked yet. Get a plan in the app, or keep using your own API key.
                          </p>
                          <button type="button" className="btn btn-primary btn-sm btn-block" onClick={handlePlan} disabled={planBusy}>
                            {planBusy ? <LoaderCircle size={14} className="spin" /> : <ArrowUpRight size={14} />}
                            {planBusy ? "Opening…" : "Get a plan"}
                          </button>
                        </div>
                      )}

                      <div className="popover-row popover-toggle-row">
                        <div>
                          <span className="popover-label">Usage counting</span>
                          <small>Anonymous app-use events for publik.</small>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={auth.usageEnabled}
                          aria-label="Usage counting"
                          className={cn("switch", auth.usageEnabled && "is-on")}
                          disabled={usageBusy}
                          onClick={() => toggleUsage(!auth.usageEnabled)}
                        >
                          <i />
                        </button>
                      </div>
                    </div>
                  )}

                  {!auth.configured && (
                    <div className="popover-section">
                      <p className="popover-note">
                        This deployment has no publik sign-in connected. Papers, collections and study notes stay in
                        this browser.
                      </p>
                    </div>
                  )}

                  <div className="popover-section popover-export">
                    <span className="popover-label">Export workspace</span>
                    <div className="popover-export-row">
                      <button type="button" className="popover-btn" onClick={exportJson}>
                        JSON
                      </button>
                      <button type="button" className="popover-btn" onClick={exportMarkdown}>
                        Markdown
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              className="bug-button"
              onClick={onOpenBug}
              aria-label="Report a Bug"
              title="Report a Bug"
              data-tooltip="Report a Bug"
            >
              <Bug size={19} />
            </button>
          </div>
        </div>
      </header>

      <nav className="mobile-tabbar" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={cn("mobile-tab", active && "is-active")}
              aria-current={active ? "page" : undefined}
              onClick={() => navigate(item.key)}
            >
              <Icon size={19} strokeWidth={active ? 2.3 : 1.9} />
              <span>{item.short}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
