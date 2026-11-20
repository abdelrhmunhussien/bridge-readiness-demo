"use client";

// The student's skills by track, two views of the same selection:
// - Graph (default on a wide window with a mouse or trackpad and motion allowed): the
//   student at the centre, tracks around, skills styled by trust level (SkillMapGraph, a
//   2D canvas loaded with next/dynamic, ssr: false). Clicking a node selects it; the panel
//   below the graph (keyboard-accessible track and skill buttons) opens the same detail.
// - List (default on phones and with reduced motion, always one click away): track cards
//   that expand in place to show their skills as pills.
// Coverage, statuses and order are exactly as /api/skills/profile returned them.

import { ChevronDown, LayoutGrid, Network } from "lucide-react";
import dynamic from "next/dynamic";
import { useId, useMemo, useState, useSyncExternalStore } from "react";

import type { ProfileTrack, SkillStep, SkillsMapCategory, SkillsMapSkill } from "../../../lib/api/skills";
import type { EvidenceItem } from "../../../lib/contract";
import { fill } from "../bridge/flow";
import { cx } from "../bridge/system";
import { useLang, useT } from "../brand/i18n";
import T from "../brand/T";
import { NewTag } from "./MarketPlan";
import SkillDetail from "./SkillDetail";
import { CoverageRing, FOCUS, LadderKey, SkillPill, chipKey, pickLabel } from "./ui";
import type { GraphTrack } from "./graphTypes";

const SkillMapGraph = dynamic(() => import("./SkillMapGraph"), {
  ssr: false,
  loading: () => <div aria-hidden className="skeleton h-full w-full" />,
});

/** Graph by default: a mouse or trackpad, a wide window, motion allowed and a 2D canvas. */
function graphByDefaultNow() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    && window.matchMedia("(hover: hover) and (pointer: fine)").matches
    && window.innerWidth >= 1024
    && !!document.createElement("canvas").getContext;
}
function subscribeEnv(listener: () => void) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  window.addEventListener("resize", listener);
  motion.addEventListener("change", listener);
  return () => {
    window.removeEventListener("resize", listener);
    motion.removeEventListener("change", listener);
  };
}
function useGraphByDefault() {
  return useSyncExternalStore(subscribeEnv, graphByDefaultNow, () => false);
}

type Shared = {
  categories: ReadonlyMap<string, SkillsMapCategory>;
  evidenceById: ReadonlyMap<string, EvidenceItem>;
  planSteps: ReadonlyMap<string, SkillStep>;
  emergingIds: ReadonlySet<string>;
};

/** One track's summary, positions, skill pills and the selected skill's detail. */
function TrackPanel({ track, panelId, openSkill, onSkill, shared }: {
  track: ProfileTrack;
  panelId: string;
  openSkill: string | null;
  onSkill: (id: string) => void;
  shared: Shared;
}) {
  const t = useT();
  const lang = useLang();
  const category = shared.categories.get(track.categoryId);
  const marketById = new Map<string, SkillsMapSkill>((category?.skills ?? []).map((s) => [s.id, s]));
  const trackLabel = pickLabel(lang, track.label, track.labelAr);
  const selected = track.skills.find((s) => s.id === openSkill);
  return (
    <div className="space-y-4">
      {category?.summary && <p dir="auto" className="text-sm text-muted">{category.summary}</p>}
      {category && category.positions.length > 0 && (
        <p className="text-xs text-muted">
          <span className="font-semibold text-text"><T>Positions in this track</T>:</span>{" "}
          <span dir="auto">{category.positions.map((p) => p.label).join(" · ")}</span>
        </p>
      )}
      <ul aria-label={fill(t("Skills in {track}"), { track: trackLabel })} className="flex flex-wrap gap-2">
        {track.skills.map((skill) => (
          <li key={skill.id} className="inline-flex max-w-full items-center gap-1.5">
            <SkillPill
              label={pickLabel(lang, skill.label, marketById.get(skill.id)?.labelAr)}
              status={skill.status}
              level={skill.bestTrustLevel}
              selected={openSkill === skill.id}
              controls={`${panelId}-skill`}
              onClick={() => onSkill(skill.id)}
            />
            {shared.emergingIds.has(skill.id) && <NewTag />}
          </li>
        ))}
      </ul>
      {selected ? (
        <SkillDetail
          key={selected.id}
          id={`${panelId}-skill`}
          label={pickLabel(lang, selected.label, marketById.get(selected.id)?.labelAr)}
          skill={selected}
          market={marketById.get(selected.id)}
          evidenceById={shared.evidenceById}
          planStep={shared.planSteps.get(selected.id)}
        />
      ) : (
        <p id={`${panelId}-skill`} className="text-xs text-muted"><T>Choose a skill to see the evidence behind it.</T></p>
      )}
    </div>
  );
}

export default function TrackExplorer({
  tracks,
  categories,
  evidenceById,
  planSteps,
  emergingIds,
}: {
  emergingIds: ReadonlySet<string>;
  tracks: ProfileTrack[];
  categories: ReadonlyMap<string, SkillsMapCategory>;
  evidenceById: ReadonlyMap<string, EvidenceItem>;
  planSteps: ReadonlyMap<string, SkillStep>;
}) {
  const t = useT();
  const lang = useLang();
  const uid = useId();
  const graphByDefault = useGraphByDefault();
  const [choice, setChoice] = useState<"graph" | "list" | null>(null);
  const graph = (choice ?? (graphByDefault ? "graph" : "list")) === "graph";
  const [openTrack, setOpenTrack] = useState<string | null>(null);
  const [openSkill, setOpenSkill] = useState<string | null>(null);
  const shared: Shared = { categories, evidenceById, planSteps, emergingIds };

  const graphTracks: GraphTrack[] = useMemo(() => tracks.map((track) => {
    const marketById = new Map((categories.get(track.categoryId)?.skills ?? []).map((s) => [s.id, s]));
    return {
      id: track.categoryId,
      label: pickLabel(lang, track.label, track.labelAr),
      have: track.coverage.have,
      total: track.coverage.total,
      skills: track.skills.map((skill) => ({
        id: skill.id,
        label: pickLabel(lang, skill.label, marketById.get(skill.id)?.labelAr),
        key: chipKey(skill.status, skill.bestTrustLevel),
      })),
    };
  }), [tracks, categories, lang]);

  function toggleTrack(id: string) {
    setOpenSkill(null);
    setOpenTrack((current) => (current === id ? null : id));
  }
  function toggleSkill(id: string) {
    setOpenSkill((current) => (current === id ? null : id));
  }
  function selectFromGraph(trackId: string | null, skillId: string | null) {
    setOpenTrack(trackId);
    setOpenSkill(skillId);
  }

  const selectedTrack = tracks.find((track) => track.categoryId === openTrack) ?? null;
  const graphPanelId = `${uid}-graph-track`;

  return (
    <section aria-labelledby="tracks-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="tracks-heading" className="text-lg font-semibold text-text"><T>Your skills by track</T></h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            <T>Each track shows how many of its skills your approved evidence backs. Open a track to see each skill and the evidence behind it.</T>
          </p>
        </div>
        <div role="group" aria-label={t("View")} className="inline-flex rounded-xl border border-line bg-surface p-1">
          {([
            { value: "graph", label: "Graph", Icon: Network },
            { value: "list", label: "List", Icon: LayoutGrid },
          ] as const).map((option) => {
            const active = (option.value === "graph") === graph;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setChoice(option.value)}
                className={cx(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium",
                  active ? "bg-accent/15 text-text" : "text-muted hover:text-text",
                  FOCUS,
                )}
              >
                <option.Icon aria-hidden className="h-4 w-4" /> <T>{option.label}</T>
              </button>
            );
          })}
        </div>
      </div>

      <LadderKey />

      {graph ? (
        <>
          <div className="h-[440px] overflow-hidden rounded-2xl border border-line bg-ink sm:h-[600px]">
            <SkillMapGraph
              tracks={graphTracks}
              centerLabel={t("You")}
              selectedTrack={openTrack}
              selectedSkill={openSkill}
              onSelect={selectFromGraph}
              rtl={lang === "ar"}
              text={{
                zoomIn: t("Zoom in"),
                zoomOut: t("Zoom out"),
                reset: t("Fit to view"),
                hint: t("Click a track or a skill. Drag to pan; Ctrl or ⌘ + scroll to zoom."),
                summary: fill(t("Graph of your skills in {count} tracks. The same tracks and skills are listed below the graph."), { count: tracks.length }),
              }}
            />
          </div>

          <div className="rounded-2xl border border-line bg-surface p-4">
            <ul aria-label={t("Tracks")} className="flex flex-wrap gap-2">
              {tracks.map((track) => {
                const active = openTrack === track.categoryId;
                return (
                  <li key={track.categoryId}>
                    <button
                      type="button"
                      aria-pressed={active}
                      aria-controls={graphPanelId}
                      onClick={() => toggleTrack(track.categoryId)}
                      className={cx(
                        "inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-start text-sm font-medium",
                        active ? "border-accent bg-accent/10 text-text" : "border-line text-muted hover:bg-raised hover:text-text",
                        FOCUS,
                      )}
                    >
                      <span dir="auto">{pickLabel(lang, track.label, track.labelAr)}</span>
                      <span className="font-mono text-xs tabular-nums">{track.coverage.have}/{track.coverage.total}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div id={graphPanelId} aria-live="polite" className="mt-4">
              {selectedTrack ? (
                <TrackPanel track={selectedTrack} panelId={graphPanelId} openSkill={openSkill} onSkill={toggleSkill} shared={shared} />
              ) : (
                <p className="text-xs text-muted"><T>Choose a track in the graph or above to see its skills and the evidence behind them.</T></p>
              )}
            </div>
          </div>
        </>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tracks.map((track) => {
            const open = openTrack === track.categoryId;
            const panelId = `${uid}-track-${track.categoryId}`;
            return (
              <li key={track.categoryId} className={cx("rounded-2xl border bg-surface", open ? "border-accent/50 sm:col-span-2 lg:col-span-3" : "border-line")}>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() => toggleTrack(track.categoryId)}
                  className={cx("flex min-h-11 w-full items-center gap-3 rounded-2xl p-4 text-start hover:bg-raised/60", FOCUS)}
                >
                  <CoverageRing have={track.coverage.have} total={track.coverage.total} />
                  <span className="min-w-0 flex-1">
                    <span dir="auto" className="block break-words font-semibold text-text">{pickLabel(lang, track.label, track.labelAr)}</span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {fill(t("{have} of {total} skills backed"), { have: track.coverage.have, total: track.coverage.total })}
                    </span>
                  </span>
                  <ChevronDown aria-hidden className={cx("h-4 w-4 shrink-0 text-muted transition-transform motion-reduce:transition-none", open && "rotate-180")} />
                </button>
                {open && (
                  <div id={panelId} className="border-t border-line p-4">
                    <TrackPanel track={track} panelId={panelId} openSkill={openSkill} onSkill={toggleSkill} shared={shared} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
