"use client";

import { useEffect, useRef, useState } from "react";
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force";
import { Maximize2, Minus, Plus } from "lucide-react";
import {
  authorLine,
  formatNumber,
  yearColor,
} from "@/lib/format";
import type { GraphData, GraphGroup, GraphLinkType, GraphNode } from "@/lib/types";

interface GraphCanvasProps {
  data: GraphData;
  onNodeClick: (node: GraphNode) => void;
}

interface SimNode extends SimulationNodeDatum {
  id: string;
  paper: GraphNode;
  group: GraphGroup;
  r: number;
  color: string;
  year: number | null;
  citations: number;
}

interface SimLink extends SimulationLinkDatum<SimNode> {
  type: GraphLinkType;
}

interface View {
  x: number;
  y: number;
  k: number;
}

interface TooltipState {
  id: string;
  x: number;
  y: number;
}

interface CanvasApi {
  zoomBy: (factor: number) => void;
  fit: () => void;
}

const GROUP_LABEL: Record<GraphGroup, string> = {
  focus: "This paper",
  prior: "Foundational work",
  derivative: "Cites this paper",
  related: "Related work",
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function lastInitial(authors: { name: string }[]): string {
  const name = authors[0]?.name;
  if (!name) return "Paper";
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1] || "Paper";
}

export default function GraphCanvas({ data, onNodeClick }: GraphCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const apiRef = useRef<CanvasApi | null>(null);
  const onNodeClickRef = useRef(onNodeClick);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  onNodeClickRef.current = onNodeClick;

  useEffect(() => {
    const wrapNode = wrapRef.current;
    const canvasNode = canvasRef.current;
    if (!wrapNode || !canvasNode) return;
    const wrap: HTMLDivElement = wrapNode;
    const canvas: HTMLCanvasElement = canvasNode;
    const ctxNode = canvas.getContext("2d");
    if (!ctxNode) return;
    const ctx: CanvasRenderingContext2D = ctxNode;

    setTooltip(null);
    canvas.style.cursor = "grab";

    let width = 1;
    let height = 1;
    let dpr = 1;

    const nodeById = new Map(data.nodes.map((n) => [n.id, n]));
    const years = data.nodes
      .map((n) => n.year)
      .filter((y): y is number => typeof y === "number");
    const minYearRaw = years.length ? Math.min(...years) : 2000;
    const maxYearRaw = years.length ? Math.max(...years) : 2000;
    const minYear = minYearRaw === maxYearRaw ? minYearRaw - 3 : minYearRaw;
    const maxYear = minYearRaw === maxYearRaw ? maxYearRaw + 3 : maxYearRaw;
    const maxCites = Math.max(1, ...data.nodes.map((n) => Math.max(0, n.citations)));

    const groupIndex: Record<"prior" | "derivative" | "related", number> = {
      prior: 0,
      derivative: 0,
      related: 0,
    };

    const simNodes: SimNode[] = data.nodes.map((paper) => {
      const isFocus = paper.group === "focus";
      const strength = Math.max(0, paper.citations) / maxCites;
      const r = isFocus
        ? Math.max(16, 10 + 10 * Math.sqrt(strength))
        : 6.5 + 11 * Math.sqrt(strength);
      let x = 0;
      let y = 0;
      if (paper.group === "prior") {
        const i = groupIndex.prior++;
        x = -205 - (i % 3) * 11;
        y = ((i * 67) % 310) - 155;
      } else if (paper.group === "derivative") {
        const i = groupIndex.derivative++;
        x = 205 + (i % 3) * 11;
        y = ((i * 71 + 31) % 310) - 155;
      } else if (paper.group === "related") {
        const i = groupIndex.related++;
        x = ((i * 83) % 300) - 150;
        y = 158 + (i % 3) * 15;
      }
      return {
        id: paper.id,
        paper,
        group: paper.group,
        r,
        color: yearColor(paper.year, minYear, maxYear),
        year: paper.year,
        citations: paper.citations,
        x,
        y,
      };
    });

    const simLinks: SimLink[] = data.links
      .filter((l) => nodeById.has(l.source) && nodeById.has(l.target))
      .map((l) => ({ source: l.source, target: l.target, type: l.type }));

    const simulation: Simulation<SimNode, SimLink> = forceSimulation<SimNode>(simNodes)
      .force(
        "link",
        forceLink<SimNode, SimLink>(simLinks)
          .id((d) => d.id)
          .distance((l) => (l.type === "related" ? 118 : 86))
          .strength((l) => (l.type === "related" ? 0.05 : 0.08)),
      )
      .force(
        "charge",
        forceManyBody<SimNode>()
          .strength((d) => (d.group === "focus" ? -90 : -18))
          .distanceMax(520),
      )
      .force(
        "collide",
        forceCollide<SimNode>()
          .radius((d) => d.r + 9)
          .iterations(2)
          .strength(0.9),
      )
      .force(
        "x",
        forceX<SimNode>((d) =>
          d.group === "prior" ? -205 : d.group === "derivative" ? 205 : 0,
        ).strength((d) => (d.group === "focus" ? 0.9 : d.group === "related" ? 0.12 : 0.22)),
      )
      .force(
        "y",
        forceY<SimNode>((d) => (d.group === "related" ? 165 : 0)).strength((d) =>
          d.group === "focus" ? 0.9 : d.group === "related" ? 0.2 : 0.07,
        ),
      )
      .alpha(1)
      .alphaDecay(0.042)
      .velocityDecay(0.4)
      .stop();

    simulation.tick(18);

    let view: View = { x: 0, y: 0, k: 1 };
    let viewTarget: View | null = null;
    let interacted = false;
    let autoFitDone = false;

    let hoveredId: string | null = null;
    let pan:
      | { pointerId: number; startX: number; startY: number; viewX: number; viewY: number; moved: boolean }
      | null = null;
    let nodeDrag:
      | {
          pointerId: number;
          node: SimNode;
          startX: number;
          startY: number;
          offsetX: number;
          offsetY: number;
          moved: boolean;
        }
      | null = null;

    const topLabels = new Set(
      [...simNodes]
        .filter((n) => n.group !== "focus")
        .sort((a, b) => b.citations - a.citations)
        .slice(0, 7)
        .map((n) => n.id),
    );

    function computeFit(): View {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const n of simNodes) {
        if (typeof n.x !== "number" || typeof n.y !== "number") continue;
        minX = Math.min(minX, n.x - n.r);
        maxX = Math.max(maxX, n.x + n.r);
        minY = Math.min(minY, n.y - n.r);
        maxY = Math.max(maxY, n.y + n.r);
      }
      if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
        return { x: width / 2, y: height / 2, k: 1 };
      }
      const padX = Math.max(26, Math.min(64, width * 0.07));
      const padTop = Math.max(48, Math.min(70, height * 0.1));
      const padBottom = Math.max(92, Math.min(120, height * 0.2));
      const availW = Math.max(60, width - padX * 2);
      const availH = Math.max(60, height - padTop - padBottom);
      const bw = Math.max(1, maxX - minX);
      const bh = Math.max(1, maxY - minY);
      const k = clamp(Math.min(availW / bw, availH / bh), 0.3, 1.12);
      return {
        x: width / 2 - ((minX + maxX) / 2) * k,
        y: padTop + availH / 2 - ((minY + maxY) / 2) * k,
        k,
      };
    }

    function resize() {
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      const nextDpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      if (w === width && h === height && nextDpr === dpr) return false;
      width = w;
      height = h;
      dpr = nextDpr;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      return true;
    }

    resize();
    view = computeFit();

    const zoomBy = (factor: number) => {
      const target = viewTarget ?? view;
      const k = clamp(target.k * factor, 0.32, 3.4);
      const cx = width / 2;
      const cy = height / 2;
      viewTarget = {
        k,
        x: cx - (cx - target.x) * (k / target.k),
        y: cy - (cy - target.y) * (k / target.k),
      };
      interacted = true;
      autoFitDone = true;
    };
    const fit = () => {
      viewTarget = computeFit();
      interacted = false;
      autoFitDone = true;
    };
    apiRef.current = { zoomBy, fit };

    const toLocal = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    };

    const hitTest = (px: number, py: number): SimNode | null => {
      const ordered = [
        ...simNodes.filter((n) => n.group === "focus"),
        ...simNodes.filter((n) => n.group !== "focus"),
      ];
      for (const n of ordered) {
        if (typeof n.x !== "number" || typeof n.y !== "number") continue;
        const nx = view.x + n.x * view.k;
        const ny = view.y + n.y * view.k;
        const hitR = Math.max(n.r * view.k, 5) + 6;
        if ((px - nx) * (px - nx) + (py - ny) * (py - ny) <= hitR * hitR) return n;
      }
      return null;
    };

    const showTooltip = (hit: SimNode, px: number, py: number) => {
      const maxX = Math.max(8, width - 266);
      const maxY = Math.max(56, height - 152);
      const x = clamp(px + 18, 8, maxX);
      const y = clamp(py + 18, 56, maxY);
      setTooltip((prev) =>
        prev && prev.id === hit.id && Math.abs(prev.x - x) < 1.5 && Math.abs(prev.y - y) < 1.5
          ? prev
          : { id: hit.id, x, y },
      );
    };

    const updateHover = (px: number, py: number) => {
      const hit = hitTest(px, py);
      if (hit) {
        hoveredId = hit.id;
        canvas.style.cursor = "pointer";
        showTooltip(hit, px, py);
      } else {
        hoveredId = null;
        canvas.style.cursor = "grab";
        setTooltip((prev) => (prev ? null : prev));
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const p = toLocal(e.clientX, e.clientY);
      const hit = hitTest(p.x, p.y);
      viewTarget = null;
      setTooltip(null);
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Some web views do not support pointer capture.
      }
      if (hit) {
        const wx = (p.x - view.x) / view.k;
        const wy = (p.y - view.y) / view.k;
        nodeDrag = {
          pointerId: e.pointerId,
          node: hit,
          startX: e.clientX,
          startY: e.clientY,
          offsetX: wx - (hit.x ?? 0),
          offsetY: wy - (hit.y ?? 0),
          moved: false,
        };
        pan = null;
        hoveredId = hit.id;
        canvas.style.cursor = "grabbing";
      } else {
        pan = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          viewX: view.x,
          viewY: view.y,
          moved: false,
        };
        nodeDrag = null;
        canvas.style.cursor = "grabbing";
      }
      e.preventDefault();
    };

    const onPointerMove = (e: PointerEvent) => {
      const p = toLocal(e.clientX, e.clientY);
      if (nodeDrag && nodeDrag.pointerId === e.pointerId) {
        const dx = e.clientX - nodeDrag.startX;
        const dy = e.clientY - nodeDrag.startY;
        if (!nodeDrag.moved && dx * dx + dy * dy > 16) nodeDrag.moved = true;
        if (nodeDrag.moved) {
          const node = nodeDrag.node;
          node.fx = (p.x - view.x) / view.k - nodeDrag.offsetX;
          node.fy = (p.y - view.y) / view.k - nodeDrag.offsetY;
          node.x = node.fx;
          node.y = node.fy;
          simulation.alphaTarget(0.22).restart();
          interacted = true;
          autoFitDone = true;
          hoveredId = node.id;
          canvas.style.cursor = "grabbing";
        }
        return;
      }
      if (pan && pan.pointerId === e.pointerId) {
        const dx = e.clientX - pan.startX;
        const dy = e.clientY - pan.startY;
        if (!pan.moved && dx * dx + dy * dy > 9) pan.moved = true;
        if (pan.moved) {
          view.x = pan.viewX + dx;
          view.y = pan.viewY + dy;
          viewTarget = null;
          interacted = true;
          autoFitDone = true;
          canvas.style.cursor = "grabbing";
        }
        return;
      }
      if (e.pointerType !== "touch") updateHover(p.x, p.y);
    };

    const endPointer = (e: PointerEvent, cancelled: boolean) => {
      try {
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (nodeDrag && nodeDrag.pointerId === e.pointerId) {
        const drag = nodeDrag;
        nodeDrag = null;
        if (drag.moved) {
          drag.node.fx = null;
          drag.node.fy = null;
          simulation.alphaTarget(0);
          interacted = true;
          autoFitDone = true;
          canvas.style.cursor = "grab";
        } else if (!cancelled) {
          onNodeClickRef.current(drag.node.paper);
          hoveredId = null;
          setTooltip(null);
          canvas.style.cursor = "grab";
        }
      }
      if (pan && pan.pointerId === e.pointerId) {
        pan = null;
        canvas.style.cursor = "grab";
      }
    };

    const onPointerUp = (e: PointerEvent) => endPointer(e, false);
    const onPointerCancel = (e: PointerEvent) => endPointer(e, true);

    const onPointerLeave = () => {
      if (pan || nodeDrag) return;
      hoveredId = null;
      canvas.style.cursor = "grab";
      setTooltip((prev) => (prev ? null : prev));
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toLocal(e.clientX, e.clientY);
      const raw = e.deltaMode === 1 ? e.deltaY * 18 : e.deltaY;
      const factor = clamp(Math.exp(-raw * 0.0015), 0.7, 1.4);
      const nextK = clamp(view.k * factor, 0.32, 3.4);
      if (nextK === view.k) return;
      const wx = (p.x - view.x) / view.k;
      const wy = (p.y - view.y) / view.k;
      view = { k: nextK, x: p.x - wx * nextK, y: p.y - wy * nextK };
      viewTarget = null;
      interacted = true;
      autoFitDone = true;
      setTooltip((prev) => (prev ? null : prev));
      hoveredId = null;
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerCancel);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    const observer = new ResizeObserver(() => {
      const changed = resize();
      if (!changed) return;
      if (simulation.alpha() <= 0.07) {
        viewTarget = computeFit();
        interacted = false;
        autoFitDone = true;
      } else if (!interacted) {
        view = computeFit();
        viewTarget = null;
      }
    });
    observer.observe(wrap);

    function drawEdge(link: SimLink) {
      const s = link.source as SimNode;
      const t = link.target as SimNode;
      if (
        !s ||
        !t ||
        typeof s.x !== "number" ||
        typeof s.y !== "number" ||
        typeof t.x !== "number" ||
        typeof t.y !== "number"
      ) {
        return;
      }
      const sx = view.x + s.x * view.k;
      const sy = view.y + s.y * view.k;
      const tx = view.x + t.x * view.k;
      const ty = view.y + t.y * view.k;
      const active = hoveredId != null && (s.id === hoveredId || t.id === hoveredId);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      if (link.type === "related") {
        const mx = (sx + tx) / 2 + (ty - sy) * 0.07;
        const my = (sy + ty) / 2 - (tx - sx) * 0.07;
        ctx.quadraticCurveTo(mx, my, tx, ty);
        ctx.setLineDash([4, 5]);
      } else {
        ctx.lineTo(tx, ty);
        ctx.setLineDash([]);
      }
      ctx.lineWidth = active ? 1.7 : 1;
      ctx.strokeStyle = active
        ? "rgba(255,255,255,0.62)"
        : link.type === "related"
          ? "rgba(178,156,255,0.32)"
          : link.type === "cites"
            ? "rgba(94,190,255,0.24)"
            : "rgba(255,196,130,0.22)";
      ctx.stroke();
      ctx.setLineDash([]);
    }

    function drawNode(n: SimNode) {
      if (typeof n.x !== "number" || typeof n.y !== "number") return;
      const x = view.x + n.x * view.k;
      const y = view.y + n.y * view.k;
      const r = Math.max(3.2, n.r * view.k);
      const hovered = hoveredId === n.id;
      const isFocus = n.group === "focus";

      if (hovered || isFocus) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, r + (isFocus ? 8 : 7), 0, Math.PI * 2);
        ctx.fillStyle = hovered ? "rgba(255,255,255,0.08)" : "rgba(158,141,255,0.09)";
        ctx.fill();
        ctx.restore();
      }
      if (isFocus) {
        ctx.beginPath();
        ctx.arc(x, y, r + 5, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,255,255,0.22)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.save();
      if (hovered) {
        ctx.shadowColor = n.color;
        ctx.shadowBlur = 22;
      }
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = n.color;
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.lineWidth = isFocus ? 2.4 : hovered ? 1.8 : 0.9;
      ctx.strokeStyle = isFocus ? "rgba(255,255,255,0.96)" : "rgba(255,255,255,0.38)";
      ctx.stroke();

      if (isFocus) {
        ctx.beginPath();
        ctx.arc(x - r * 0.28, y - r * 0.3, Math.max(1.4, r * 0.16), 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.65)";
        ctx.fill();
      }
      return { x, y, r };
    }

    function wrapLabel(
      text: string,
      maxWidth: number,
      maxLines: number,
    ): string[] {
      const words = text.split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      let current = "";
      let index = 0;

      while (index < words.length) {
        const word = words[index];
        const candidate = current ? `${current} ${word}` : word;
        if (!current || ctx.measureText(candidate).width <= maxWidth) {
          current = candidate;
          index += 1;
          continue;
        }
        if (lines.length === maxLines - 1) {
          // Last allowed line: fit as many whole words as possible, then ellipsis.
          let line = current;
          while (index < words.length) {
            const next = `${line} ${words[index]}`;
            if (ctx.measureText(`${next}…`).width > maxWidth) break;
            line = next;
            index += 1;
          }
          const truncated = index < words.length;
          lines.push(`${line.replace(/…$/, "")}${truncated ? "…" : ""}`);
          current = "";
          break;
        }
        lines.push(current);
        current = "";
      }
      if (current && lines.length < maxLines) lines.push(current);
      return lines;
    }

    function draw() {
      if (width <= 1 || height <= 1) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Edges first, so nodes always sit above them.
      for (const link of simLinks) drawEdge(link);

      // Side nodes, then the paper in focus on top.
      for (const n of simNodes) {
        if (n.group !== "focus" && n.id !== hoveredId) drawNode(n);
      }
      if (hoveredId) {
        const h = simNodes.find((n) => n.id === hoveredId);
        if (h && h.group !== "focus") drawNode(h);
      }
      const focus = simNodes.find((n) => n.group === "focus");
      const focusPos = focus ? drawNode(focus) : undefined;

      // Author-year tags for the most-cited neighbours.
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.lineJoin = "round";
      for (const n of simNodes) {
        if (!topLabels.has(n.id) || n.id === hoveredId) continue;
        if (typeof n.x !== "number" || typeof n.y !== "number") continue;
        const x = view.x + n.x * view.k;
        const y = view.y + n.y * view.k + Math.max(3.2, n.r * view.k) + 5;
        if (x < 24 || x > width - 24 || y < 20 || y > height - 54) continue;
        const text = `${lastInitial(n.paper.authors)} · ${n.year ?? "n.d."}`;
        ctx.font = '600 10px "Manrope Variable", "Manrope", system-ui, sans-serif';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = "rgba(7, 8, 11, 0.86)";
        ctx.strokeText(text, x, y);
        ctx.fillStyle = "rgba(229, 231, 242, 0.82)";
        ctx.fillText(text, x, y);
      }

      // The focused paper gets a readable two-line title under its node.
      if (focus && focusPos) {
        ctx.font = '650 12.5px "Manrope Variable", "Manrope", system-ui, sans-serif';
        const maxWidth = Math.max(170, Math.min(330, width * 0.72));
        const lines = wrapLabel(focus.paper.title, maxWidth, 2);
        const below = focusPos.y + focusPos.r + 12;
        const lineHeight = 16;
        const placeBelow = below + lines.length * lineHeight < height - 66;
        const startY = placeBelow ? below : focusPos.y - focusPos.r - 14 - lines.length * lineHeight;
        ctx.font = '650 12.5px "Manrope Variable", "Manrope", system-ui, sans-serif';
        lines.forEach((line, index) => {
          const y = startY + index * lineHeight;
          ctx.lineWidth = 4;
          ctx.strokeStyle = "rgba(7, 8, 11, 0.9)";
          ctx.strokeText(line, focusPos.x, y);
          ctx.fillStyle = "#f6f4ff";
          ctx.fillText(line, focusPos.x, y);
        });
      }
    }

    let frame = 0;
    const loop = () => {
      frame = window.requestAnimationFrame(loop);
      if (!width || !height || document.hidden) return;

      if (simulation.alpha() > simulation.alphaMin()) {
        simulation.tick(1);
        if (!autoFitDone && !interacted && simulation.alpha() < 0.07) {
          autoFitDone = true;
          viewTarget = computeFit();
        }
      }

      if (viewTarget) {
        const ease = 0.14;
        view.x += (viewTarget.x - view.x) * ease;
        view.y += (viewTarget.y - view.y) * ease;
        view.k += (viewTarget.k - view.k) * ease;
        if (
          Math.abs(viewTarget.x - view.x) < 0.35 &&
          Math.abs(viewTarget.y - view.y) < 0.35 &&
          Math.abs(viewTarget.k - view.k) < 0.002
        ) {
          view = { ...viewTarget };
          viewTarget = null;
        }
      }

      draw();
    };
    frame = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      simulation.stop();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.style.cursor = "";
      if (apiRef.current && apiRef.current.zoomBy === zoomBy) apiRef.current = null;
    };
  }, [data]);

  const tooltipNode = tooltip ? data.nodes.find((n) => n.id === tooltip.id) ?? null : null;

  return (
    <div className="graph-canvas" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`Citation network for ${data.focus.title}. Prior works, citing works and related papers are drawn as connected nodes sized by citation count and colored by publication year.`}
      />

      <div className="graph-stats" aria-hidden="true">
        <span className="graph-stat">
          <i className="dot dot-prior" /> Prior <b>{data.counts.prior}</b>
        </span>
        <span className="graph-stat">
          <i className="dot dot-derivative" /> Citing <b>{data.counts.derivative}</b>
        </span>
        <span className="graph-stat">
          <i className="dot dot-related" /> Related <b>{data.counts.related}</b>
        </span>
      </div>

      {tooltipNode && tooltip && (
        <div
          className="graph-tooltip"
          style={{ transform: `translate3d(${tooltip.x}px, ${tooltip.y}px, 0)` }}
          role="status"
        >
          <span className="graph-tooltip-tag">{GROUP_LABEL[tooltipNode.group]}</span>
          <strong>{tooltipNode.title}</strong>
          <span className="graph-tooltip-meta">
            {authorLine(tooltipNode.authors, tooltipNode.authorCount, 2)}
          </span>
          <span className="graph-tooltip-meta">
            {tooltipNode.year ?? "n.d."} · {formatNumber(tooltipNode.citations)} citations
          </span>
          <span className="graph-tooltip-hint">Click to explore</span>
        </div>
      )}

      <div className="graph-legend" aria-label="Legend">
        <div className="legend-row">
          <span>Older</span>
          <i className="legend-gradient" aria-hidden="true" />
          <span>Newer</span>
        </div>
        <div className="legend-note">Color = year · Size = citations</div>
      </div>

      <div className="graph-controls" role="group" aria-label="Graph controls">
        <button
          type="button"
          className="graph-control"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => apiRef.current?.zoomBy(1.3)}
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          className="graph-control"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => apiRef.current?.zoomBy(1 / 1.3)}
        >
          <Minus size={16} />
        </button>
        <button
          type="button"
          className="graph-control"
          aria-label="Fit graph to view"
          title="Fit graph to view"
          onClick={() => apiRef.current?.fit()}
        >
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  );
}
