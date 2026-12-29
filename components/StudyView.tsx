"use client";

import { useState } from "react";
import { Brain, GraduationCap, Layers, StickyNote } from "lucide-react";
import { cn, formatNumber } from "@/lib/format";
import type { Paper, StudyTab } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";
import FeynmanMode from "./FeynmanMode";
import Flashcards from "./Flashcards";
import StudyBoard from "./StudyBoard";

interface StudyViewProps {
  currentPaper: Paper | null;
  publikConnected: boolean;
  onOpenSettings: () => void;
  onOpenPaper: (paper: Paper) => void;
}

export default function StudyView({
  currentPaper,
  publikConnected,
  onOpenSettings,
  onOpenPaper,
}: StudyViewProps) {
  const workspace = useWorkspace();
  const [tab, setTab] = useState<StudyTab>("feynman");
  const [deckFilter, setDeckFilter] = useState<string>("all");

  const tabs: { key: StudyTab; label: string; icon: typeof Brain; count?: string }[] = [
    { key: "feynman", label: "Feynman Recall", icon: Brain },
    { key: "flashcards", label: "Flashcards", icon: Layers, count: formatNumber(workspace.flashcards.length) },
    { key: "board", label: "Study board", icon: StickyNote, count: formatNumber(workspace.notes.length) },
  ];

  return (
    <div className="view study-view">
      <header className="page-head">
        <div>
          <span className="eyebrow eyebrow-accent">
            <GraduationCap size={13} /> Study studio
          </span>
          <h1>
            Learn it until it is <em>yours.</em>
          </h1>
          <p className="page-lede">
            Explain ideas in plain words, test them with flashcards, and pin the whole argument on a board you can
            come back to.
          </p>
        </div>
      </header>

      <div className="subtabs" role="tablist" aria-label="Study tools">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              className={cn("subtab", active && "is-active")}
              onClick={() => setTab(item.key)}
            >
              <Icon size={15} /> {item.label}
              {item.count !== undefined && <span className="subtab-count">{item.count}</span>}
            </button>
          );
        })}
      </div>

      {tab === "feynman" && (
        <FeynmanMode
          currentPaper={currentPaper}
          publikConnected={publikConnected}
          onOpenSettings={onOpenSettings}
          onReviewCards={(paperId) => {
            setDeckFilter(paperId);
            setTab("flashcards");
          }}
        />
      )}
      {tab === "flashcards" && (
        <Flashcards
          currentPaper={currentPaper}
          deckFilter={deckFilter}
          onDeckFilterChange={setDeckFilter}
          onGoFeynman={() => setTab("feynman")}
        />
      )}
      {tab === "board" && (
        <StudyBoard
          currentPaper={currentPaper}
          publikConnected={publikConnected}
          onOpenSettings={onOpenSettings}
          onOpenPaper={onOpenPaper}
        />
      )}
    </div>
  );
}
