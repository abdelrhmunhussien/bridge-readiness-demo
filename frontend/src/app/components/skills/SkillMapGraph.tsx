"use client";

// Graph view of the student's skills (loaded only through next/dynamic with ssr: false
// from TrackExplorer). A plain 2D canvas, no WebGL: the student at the centre, the tracks
// on an inner ring (with their have/total arc, as returned), and each track's skills on
// the outer rings. Links run student -> track -> skill. Skills are styled by trust level:
// Claimed = dashed outline, Supported = translucent, Verified = solid, Demonstrated = solid
// Bridge blue with a glow, Missing = small muted dot. The layout is fixed (no physics), so
// nothing moves on its own. Labels are drawn at a constant screen size and never overlap.
// Pan by dragging; zoom with the buttons or Ctrl/Cmd + scroll. The accessible controls
// below the canvas (TrackExplorer) hold the same selection; the canvas itself is an image.

import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef } from "react";

import type { GraphSkill, GraphTrack } from "./graphTypes";

type Props = {
  tracks: GraphTrack[];
  centerLabel: string;
  selectedTrack: string | null;
  selectedSkill: string | null;
  onSelect: (trackId: string | null, skillId: string | null) => void;
  rtl: boolean;
  text: { zoomIn: string; zoomOut: string; reset: string; hint: string; summary: string };
};

type Node =
  | { kind: "student"; id: string; x: number; y: number; r: number; label: string }
  | { kind: "track"; id: string; x: number; y: number; r: number; label: string; track: GraphTrack }
  | { kind: "skill"; id: string; x: number; y: number; r: number; label: string; skill: GraphSkill; trackId: string };

const R_TRACK = 150;
const R_HAVE = 255;
const R_MISSING = [330, 372, 414];
const EXTENT = 470;
const MIN_K = 0.35;
const MAX_K = 3;

type Colors = Record<"ink" | "surface" | "raised" | "line" | "text" | "muted" | "accent" | "good" | "mark", string>;

function readColors(): Colors {
  const style = getComputedStyle(document.documentElement);
  const get = (name: string) => style.getPropertyValue(`--palette-${name}`).trim();
  return {
    ink: get("ink"), surface: get("surface"), raised: get("raised"), line: get("line"), text: get("text"),
    muted: get("muted"), accent: get("accent"), good: get("good"), mark: get("mark"),
  };
}

/** Fixed radial layout. Each track gets a sector sized by its skill count; held skills sit closest to it. */
function layout(tracks: GraphTrack[], centerLabel: string): Node[] {
  const nodes: Node[] = [{ kind: "student", id: "student", x: 0, y: 0, r: 26, label: centerLabel }];
  const weights = tracks.map((t) => Math.max(6, t.skills.length));
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  let start = -Math.PI / 2;
  tracks.forEach((track, i) => {
    const width = (weights[i] / sum) * Math.PI * 2;
    const mid = start + width / 2;
    nodes.push({ kind: "track", id: `track:${track.id}`, x: Math.cos(mid) * R_TRACK, y: Math.sin(mid) * R_TRACK, r: 15, label: `${track.label}  ${track.have}/${track.total}`, track });
    const usable = width * 0.86;
    const held = track.skills.filter((s) => s.key !== "missing");
    const missing = track.skills.filter((s) => s.key === "missing");
    const heldStep = held.length > 1 ? Math.min(0.2, usable / (held.length - 1)) : 0;
    held.forEach((skill, j) => {
      const a = mid + (j - (held.length - 1) / 2) * heldStep;
      nodes.push({ kind: "skill", id: `skill:${track.id}:${skill.id}`, x: Math.cos(a) * R_HAVE, y: Math.sin(a) * R_HAVE, r: 9, label: skill.label, skill, trackId: track.id });
    });
    const missStep = missing.length > 1 ? usable / (missing.length - 1) : 0;
    missing.forEach((skill, j) => {
      const a = mid + (j - (missing.length - 1) / 2) * missStep;
      const r = R_MISSING[j % R_MISSING.length];
      nodes.push({ kind: "skill", id: `skill:${track.id}:${skill.id}`, x: Math.cos(a) * r, y: Math.sin(a) * r, r: 4.5, label: skill.label, skill, trackId: track.id });
    });
    start += width;
  });
  return nodes;
}

export default function SkillMapGraph({ tracks, centerLabel, selectedTrack, selectedSkill, onSelect, rtl, text }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef({ x: 0, y: 0, k: 1, ax: 1, fitted: false });
  const colors = useRef<Colors | null>(null);
  const hover = useRef<string | null>(null);
  const drag = useRef<{ id: number; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const frame = useRef(0);

  const nodes = useMemo(() => layout(tracks, centerLabel), [tracks, centerLabel]);
  const state = useRef({ nodes, selectedTrack, selectedSkill, rtl });

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const c = (colors.current ??= readColors());
    const { nodes: all, selectedTrack: selTrack, selectedSkill: selSkill, rtl: isRtl } = state.current;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const v = view.current;
    if (!v.fitted && w > 0 && h > 0) {
      // Wide boxes stretch the rings horizontally (up to 1.6x) so labels get room.
      v.ax = Math.max(1, Math.min(1.6, (w / h) * 0.85));
      v.k = Math.max(MIN_K, Math.min(1.4, Math.min(w / v.ax, h) / (EXTENT * 2)));
      v.x = w / 2;
      v.y = h / 2;
      v.fitted = true;
    }
    const sx = (x: number) => v.x + x * v.k * v.ax;
    const sy = (y: number) => v.y + y * v.k;
    const font = getComputedStyle(document.body).fontFamily || "sans-serif";

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = "round";

    const byId = new Map(all.map((n) => [n.id, n]));
    const student = all[0];
    const dim = (trackId: string) => selTrack !== null && selTrack !== trackId;

    // Links: student -> track, track -> skill.
    for (const n of all) {
      if (n.kind === "track") {
        ctx.globalAlpha = dim(n.track.id) ? 0.25 : 0.7;
        ctx.strokeStyle = n.track.have > 0 ? c.accent : c.line;
        ctx.lineWidth = n.track.have > 0 ? 1.6 : 1;
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(sx(student.x), sy(student.y)); ctx.lineTo(sx(n.x), sy(n.y)); ctx.stroke();
      } else if (n.kind === "skill") {
        const parent = byId.get(`track:${n.trackId}`);
        if (!parent) continue;
        const held = n.skill.key !== "missing";
        ctx.globalAlpha = dim(n.trackId) ? 0.1 : held ? 0.75 : 0.18;
        ctx.strokeStyle = held ? c.text : c.line;
        ctx.lineWidth = held ? 1.2 : 0.8;
        ctx.setLineDash(n.skill.key === "claimed" ? [3, 3] : []);
        ctx.beginPath(); ctx.moveTo(sx(parent.x), sy(parent.y)); ctx.lineTo(sx(n.x), sy(n.y)); ctx.stroke();
      }
    }
    ctx.setLineDash([]);

    // Nodes.
    const scaleR = (r: number) => Math.max(r * Math.min(1, v.k * 1.25), r * 0.75);
    for (const n of all) {
      const x = sx(n.x);
      const y = sy(n.y);
      const r = n.kind === "skill" ? scaleR(n.r) * Math.max(1, Math.min(1.6, v.k)) : scaleR(n.r);
      const isHover = hover.current === n.id;
      ctx.save();
      ctx.globalAlpha = (n.kind === "skill" && dim(n.trackId)) || (n.kind === "track" && dim(n.track.id)) ? 0.3 : 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      if (n.kind === "student") {
        ctx.fillStyle = c.mark; ctx.shadowColor = c.mark; ctx.shadowBlur = 18; ctx.fill(); ctx.shadowBlur = 0;
        ctx.fillStyle = "#f5f3ee";
        ctx.font = `700 ${Math.round(r * 0.5)}px ${font}`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.direction = isRtl ? "rtl" : "ltr";
        ctx.fillText(n.label, x, y + 1);
      } else if (n.kind === "track") {
        const selected = selTrack === n.track.id;
        ctx.fillStyle = c.surface; ctx.fill();
        ctx.strokeStyle = selected || isHover ? c.accent : c.line; ctx.lineWidth = selected ? 3 : 2; ctx.stroke();
        const share = n.track.total > 0 ? Math.min(1, n.track.have / n.track.total) : 0;
        ctx.beginPath(); ctx.arc(x, y, r + 5, -Math.PI / 2, -Math.PI / 2 + share * Math.PI * 2);
        ctx.strokeStyle = c.accent; ctx.lineWidth = 3.5; ctx.stroke();
      } else {
        const key = n.skill.key;
        if (key === "missing") {
          ctx.fillStyle = c.raised; ctx.fill();
          ctx.globalAlpha *= 0.85; ctx.strokeStyle = c.muted; ctx.lineWidth = 1; ctx.stroke();
        } else if (key === "claimed") {
          ctx.fillStyle = c.ink; ctx.fill();
          ctx.setLineDash([3, 2.5]); ctx.strokeStyle = c.text; ctx.lineWidth = 1.8; ctx.stroke(); ctx.setLineDash([]);
        } else if (key === "supported") {
          ctx.fillStyle = c.ink; ctx.fill();
          ctx.globalAlpha *= 0.45; ctx.fillStyle = c.accent; ctx.fill(); ctx.globalAlpha /= 0.45;
          ctx.strokeStyle = c.accent; ctx.lineWidth = 1.6; ctx.stroke();
        } else if (key === "verified") {
          ctx.fillStyle = c.good; ctx.fill();
        } else {
          ctx.shadowColor = c.mark; ctx.shadowBlur = 16; ctx.fillStyle = c.mark; ctx.fill(); ctx.shadowBlur = 0;
          ctx.beginPath(); ctx.arc(x, y, r + 3.5, 0, Math.PI * 2); ctx.globalAlpha *= 0.45; ctx.strokeStyle = c.mark; ctx.lineWidth = 1.5; ctx.stroke(); ctx.globalAlpha /= 0.45;
        }
        if (selSkill === n.skill.id && selTrack === n.trackId) {
          ctx.beginPath(); ctx.arc(x, y, r + 6, 0, Math.PI * 2); ctx.strokeStyle = c.text; ctx.lineWidth = 2; ctx.stroke();
        } else if (isHover) {
          ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.strokeStyle = c.accent; ctx.lineWidth = 1.5; ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Labels: constant 12px, placed in priority order, skipped when they would overlap.
    type Candidate = { n: Node; prio: number; size: number; weight: number };
    const candidates: Candidate[] = [];
    for (const n of all) {
      if (n.kind === "student") continue;
      if (n.kind === "track") candidates.push({ n, prio: selTrack === n.track.id ? 0 : 2, size: 12, weight: 600 });
      else {
        const selected = selSkill === n.skill.id && selTrack === n.trackId;
        const held = n.skill.key !== "missing";
        const focused = selTrack === n.trackId;
        if (selected || hover.current === n.id) candidates.push({ n, prio: 1, size: 12, weight: 600 });
        else if (held && !dim(n.trackId)) candidates.push({ n, prio: 3, size: 12, weight: 500 });
        else if (!held && (focused || v.k >= 1.6)) candidates.push({ n, prio: 4, size: 11, weight: 400 });
      }
    }
    candidates.sort((a, b) => a.prio - b.prio);
    const placed: Array<[number, number, number, number]> = [];
    const studentBox: [number, number, number, number] = [sx(0) - 30, sy(0) - 30, sx(0) + 30, sy(0) + 30];
    placed.push(studentBox);
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.direction = isRtl ? "rtl" : "ltr";
    for (const { n, size, weight, prio } of candidates) {
      ctx.font = `${weight} ${size}px ${font}`;
      const max = n.kind === "track" ? 48 : 34;
      const label = n.label.length > max ? `${n.label.slice(0, max - 1)}…` : n.label;
      const tw = ctx.measureText(label).width;
      const x = sx(n.x);
      // Radial labels: beside the node, pointing away from the centre (above/below near the vertical axis).
      const nr = (n.kind === "track" ? 23 : n.kind === "skill" && n.skill.key === "missing" ? 7 : 13) * Math.max(0.8, Math.min(1.4, v.k));
      const len = Math.hypot(n.x, n.y) || 1;
      const cos = n.x / len;
      let lx = x;
      let ly = sy(n.y);
      let align: CanvasTextAlign = "center";
      if (Math.abs(cos) < 0.3) {
        ly += (n.y >= 0 ? 1 : -1) * (nr + 10);
      } else {
        align = cos > 0 ? "left" : "right";
        lx += (cos > 0 ? 1 : -1) * (nr + 4);
      }
      let left = align === "center" ? lx - tw / 2 : align === "left" ? lx : lx - tw;
      // Keep labels whole: slide them back inside the canvas instead of cutting them off.
      const shift = Math.max(0, 8 - left) - Math.max(0, left + tw - (w - 8));
      if (shift !== 0) {
        left += shift;
        lx += shift;
      }
      const box: [number, number, number, number] = [left - 5, ly - size / 2 - 3, left + tw + 5, ly + size / 2 + 3];
      if (box[2] < 0 || box[0] > w || box[3] < 0 || box[1] > h) continue;
      if (prio > 1 && placed.some((p) => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1])) continue;
      placed.push(box);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = c.ink;
      ctx.beginPath();
      ctx.roundRect(box[0], box[1], box[2] - box[0], box[3] - box[1], 5);
      ctx.fill();
      ctx.globalAlpha = 1;
      const isMissing = n.kind === "skill" && n.skill.key === "missing";
      ctx.fillStyle = isMissing ? c.muted : n.kind === "skill" && n.skill.key === "demonstrated" ? c.mark : c.text;
      ctx.textAlign = align;
      ctx.fillText(label, lx, ly + 0.5);
    }
    ctx.globalAlpha = 1;
  }, []);

  const schedule = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(draw);
  }, [draw]);

  useEffect(() => {
    state.current = { nodes, selectedTrack, selectedSkill, rtl };
    schedule();
  }, [nodes, selectedTrack, selectedSkill, rtl, schedule]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const resize = new ResizeObserver(() => { view.current.fitted = false; schedule(); });
    resize.observe(wrap);
    const mode = new MutationObserver(() => { colors.current = null; schedule(); });
    mode.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
    return () => { resize.disconnect(); mode.disconnect(); cancelAnimationFrame(frame.current); };
  }, [schedule]);

  const zoomAt = useCallback((factor: number, px?: number, py?: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const v = view.current;
    const cx = px ?? wrap.clientWidth / 2;
    const cy = py ?? wrap.clientHeight / 2;
    const k = Math.min(MAX_K, Math.max(MIN_K, v.k * factor));
    v.x = cx - ((cx - v.x) * k) / v.k;
    v.y = cy - ((cy - v.y) * k) / v.k;
    v.k = k;
    schedule();
  }, [schedule]);

  // Ctrl/Cmd + scroll (and trackpad pinch) zooms; plain scroll keeps scrolling the page.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomAt(Math.exp(-event.deltaY * 0.01), event.clientX - rect.left, event.clientY - rect.top);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  function hit(clientX: number, clientY: number): Node | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const v = view.current;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    let best: Node | null = null;
    let bestD = Infinity;
    for (const n of state.current.nodes) {
      const d = Math.hypot(v.x + n.x * v.k * v.ax - x, v.y + n.y * v.k - y);
      const reach = Math.max(n.r * v.k, n.r * 0.75) + 8;
      if (d <= reach && d < bestD) { best = n; bestD = d; }
    }
    return best;
  }

  function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    drag.current = { id: event.pointerId, sx: event.clientX, sy: event.clientY, ox: view.current.x, oy: view.current.y, moved: false };
    if (event.pointerType !== "touch") event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (d && d.id === event.pointerId) {
      if (Math.hypot(event.clientX - d.sx, event.clientY - d.sy) > 4) d.moved = true;
      if (d.moved && event.pointerType !== "touch") {
        view.current.x = d.ox + event.clientX - d.sx;
        view.current.y = d.oy + event.clientY - d.sy;
        schedule();
      }
      return;
    }
    const n = hit(event.clientX, event.clientY);
    const id = n && n.kind !== "student" ? n.id : null;
    if (id !== hover.current) {
      hover.current = id;
      event.currentTarget.style.cursor = id ? "pointer" : "grab";
      schedule();
    }
  }
  function onPointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const n = hit(event.clientX, event.clientY);
    if (!n || n.kind === "student") onSelect(null, null);
    else if (n.kind === "track") onSelect(n.track.id, null);
    else onSelect(n.trackId, n.skill.id);
  }

  const button = "inline-flex h-11 w-11 items-center justify-center rounded-lg text-text hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

  return (
    <div ref={wrapRef} className="relative h-full w-full select-none">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={text.summary}
        className="block h-full w-full touch-pan-y [@media(pointer:fine)]:touch-none"
        style={{ cursor: "grab" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { drag.current = null; }}
        onPointerLeave={() => { if (hover.current) { hover.current = null; schedule(); } }}
      />
      <p className="pointer-events-none absolute bottom-3 start-3 hidden max-w-[60%] rounded-md bg-surface/90 px-2 py-1 text-[11px] text-muted sm:block">{text.hint}</p>
      <div className="absolute bottom-2 end-2 flex items-center gap-0.5 rounded-xl border border-line bg-surface/95 p-1">
        <button type="button" className={button} aria-label={text.zoomIn} title={text.zoomIn} onClick={() => zoomAt(1.25)}><ZoomIn aria-hidden className="h-4 w-4" /></button>
        <button type="button" className={button} aria-label={text.zoomOut} title={text.zoomOut} onClick={() => zoomAt(0.8)}><ZoomOut aria-hidden className="h-4 w-4" /></button>
        <button type="button" className={button} aria-label={text.reset} title={text.reset} onClick={() => { view.current.fitted = false; schedule(); }}><Maximize2 aria-hidden className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
