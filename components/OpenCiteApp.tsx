"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pushClientError } from "@/lib/client-log";
import { usePaperGraph } from "@/lib/hooks/use-paper-graph";
import { usePaperSearch } from "@/lib/hooks/use-paper-search";
import { truncate } from "@/lib/format";
import type { AuthInfo, Paper, ViewKey } from "@/lib/types";
import AiSettingsModal from "./AiSettingsModal";
import AuthGate from "./AuthGate";
import BugReportModal from "./BugReportModal";
import DiscoverView from "./DiscoverView";
import GraphTab from "./GraphTab";
import LibraryView from "./LibraryView";
import PaperDrawer from "./PaperDrawer";
import StudyView from "./StudyView";
import TopNav from "./TopNav";

const LOCAL_MODE_KEY = "opencite:local-mode:v1";

const VIEW_LABEL: Record<ViewKey, string> = {
  discover: "Discover",
  graph: "Citation graph",
  study: "Study studio",
  library: "Library",
};

interface StudioProps {
  auth: AuthInfo;
  publikConnected: boolean;
  onRefreshAuth: () => Promise<void>;
  onOpenSettings: () => void;
}

function Studio({ auth, publikConnected, onRefreshAuth, onOpenSettings }: StudioProps) {
  const [view, setView] = useState<ViewKey>("discover");
  const [focusPaper, setFocusPaper] = useState<Paper | null>(null);
  const [drawerPaper, setDrawerPaper] = useState<Paper | null>(null);
  const [bugOpen, setBugOpen] = useState(false);
  const paperCache = useRef<Map<string, Paper>>(new Map());

  const remember = useCallback((paper: Paper) => {
    paperCache.current.set(paper.id, paper);
    return paper;
  }, []);

  const handleSearchFocus = useCallback(
    (paper: Paper | null) => {
      setDrawerPaper(null);
      if (paper) {
        paperCache.current.set(paper.id, paper);
        setFocusPaper(paper);
      } else {
        setFocusPaper(null);
      }
    },
    [],
  );

  const search = usePaperSearch(handleSearchFocus);
  const graph = usePaperGraph(focusPaper?.id ?? null);

  const navigate = (next: ViewKey) => {
    setView(next);
    window.scrollTo({ top: 0 });
  };

  const focusOnly = (paper: Paper) => {
    remember(paper);
    setFocusPaper(paper);
  };

  const openPaper = (paper: Paper) => {
    remember(paper);
    setFocusPaper(paper);
    setDrawerPaper(paper);
  };

  const expandGraph = () => {
    navigate("graph");
  };

  const pageLabel = `${VIEW_LABEL[view]}${drawerPaper ? ` > Paper: ${truncate(drawerPaper.title, 90)}` : ""}`;

  return (
    <>
      <TopNav
        view={view}
        auth={auth}
        onNavigate={navigate}
        onOpenBug={() => setBugOpen(true)}
        onOpenSettings={onOpenSettings}
        onRefreshAuth={onRefreshAuth}
      />

      <main className="app-main" id="main-content">
        {view === "discover" && (
          <DiscoverView
            search={search}
            graph={graph}
            focusPaper={focusPaper}
            onOpenPaper={openPaper}
            onNodeClick={openPaper}
            onExpandGraph={expandGraph}
          />
        )}

        {view === "graph" && (
          <GraphTab
            focusPaper={focusPaper}
            graph={graph}
            onNodeFocus={focusOnly}
            onOpenReading={openPaper}
            onFindPaper={() => navigate("discover")}
          />
        )}

        {view === "study" && (
          <StudyView
            currentPaper={focusPaper}
            publikConnected={publikConnected}
            onOpenSettings={onOpenSettings}
            onOpenPaper={openPaper}
          />
        )}

        {view === "library" && (
          <LibraryView
            onOpenPaper={openPaper}
            onGoDiscover={() => navigate("discover")}
            publikConnected={publikConnected}
            onOpenSettings={onOpenSettings}
          />
        )}
      </main>

      <PaperDrawer
        paper={drawerPaper}
        onClose={() => setDrawerPaper(null)}
        onOpenPaper={openPaper}
        graph={graph}
        publikConnected={publikConnected}
        onOpenSettings={onOpenSettings}
      />

      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} pageLabel={pageLabel} />
    </>
  );
}

export default function OpenCiteApp() {
  const [auth, setAuth] = useState<AuthInfo | null>(null);
  const [localAccepted, setLocalAccepted] = useState(false);
  const [gateBugOpen, setGateBugOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/publik/status", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as AuthInfo | null;
      if (!res.ok || !data || typeof data !== "object" || !("configured" in data)) {
        setAuth({
          configured: true,
          state: "unreachable",
          message: "publik is not reachable. Check your connection.",
        });
        return;
      }
      setAuth(data);
    } catch {
      setAuth({
        configured: true,
        state: "unreachable",
        message: "publik is not reachable. Check your connection.",
      });
    }
  }, []);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(LOCAL_MODE_KEY) === "1") setLocalAccepted(true);
    } catch {
      // localStorage can be blocked; the local preview still works for this visit.
    }
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (event.message) pushClientError(event.message);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      if (reason instanceof Error) pushClientError(reason.message);
      else if (typeof reason === "string") pushClientError(reason);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  const continueLocal = () => {
    setLocalAccepted(true);
    try {
      window.localStorage.setItem(LOCAL_MODE_KEY, "1");
    } catch {
      // The preview still opens for this visit.
    }
  };

  const unlocked = Boolean(
    auth && ((auth.configured && auth.state === "claimed") || (!auth.configured && localAccepted)),
  );
  const publikConnected = Boolean(auth?.configured && auth.state === "claimed");
  const publikHandle =
    auth && auth.configured && auth.state === "claimed" ? auth.handle : null;

  return (
    <>
      {unlocked && auth ? (
        <Studio
          auth={auth}
          publikConnected={publikConnected}
          onRefreshAuth={refreshAuth}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      ) : (
        <>
          <AuthGate
            auth={auth}
            onRefresh={refreshAuth}
            onContinueLocal={continueLocal}
            onOpenBug={() => setGateBugOpen(true)}
          />
          <BugReportModal
            open={gateBugOpen}
            onClose={() => setGateBugOpen(false)}
            pageLabel="Sign in"
          />
        </>
      )}

      <AiSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        publikConnected={publikConnected}
        publikHandle={publikHandle}
      />
    </>
  );
}
