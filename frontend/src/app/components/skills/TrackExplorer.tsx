"use client";

// The tracks as an interactive map. Default: an accessible grid of track cards; a card
// expands in place to show its skills as pills styled by trust level, and a skill opens
// its detail. Optional graph view (desktop, pointer, motion allowed): a three.js chunk
// loaded with next/dynamic (ssr: false) that mirrors the same selection. Coverage,
// statuses and order are exactly as /api/skills/profile returned them.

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

const SkillTrackCanvas = dynamic(() => import("./SkillTrackCanvas"), { ssr: false });

/** Graph view needs a mouse or trackpad, a wide window, motion allowed and a few cores. */
function canRenderGraphNow() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    && window.matchMedia("(hover: hover) and (pointer: fine)").matches
    && window.innerWidth >= 1024
    && (navigator.hardwareConcurrency ?? 4) >= 4;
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
function useCanRenderGraph() {
  return useSyncExternalStore(subscribeEnv, canRenderGraphNow, () => false);
}

const TONE = { missing: 0, claimed: 1, supported: 2, verified: 3, demonstrated: 4 } as const;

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
  const label = (en: string, ar?: string | null) => pickLabel(lang, en, ar);
  const uid = useId();
  const canGraph = useCanRenderGraph();
  const [wantGraph, setWantGraph] = useState(false);
  const graph = canGraph && wantGraph;
  const [openTrack, setOpenTrack] = useState<string | null>(null);
  const [openSkill, setOpenSkill] = useState<string | null>(null);

  const graphTracks: GraphTrack[] = useMemo(() => tracks.map((track) => ({
    id: track.categoryId,
    label: pickLabel(lang, track.label, track.labelAr),
    have: track.coverage.have,
    total: track.coverage.total,
    skills: track.skills.map((skill) => ({
      id: skill.id,
      label: pickLabel(lang, skill.label, categories.get(track.categoryId)?.skills.find((s) => s.id === skill.id)?.labelAr),
      tone: TONE[chipKey(skill.status, skill.bestTrustLevel)],
    })),
  })), [tracks, categories, lang]);

  function toggleTrack(id: string) {
    setOpenSkill(null);
    setOpenTrack((current) => (current === id ? null : id));
  }

  function selectFromGraph(trackId: string, skillId: string | null) {
    setOpenTrack(trackId);
    setOpenSkill(skillId);
  }

  return (
    <section aria-labelledby="tracks-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="tracks-heading" className="text-lg font-semibold text-text"><T>Your skills by track</T></h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            <T>Each track shows how many of its skills your approved evidence backs. Open a track to see each skill and the evidence behind it.</T>
          </p>
        </div>
        {canGraph && (
          <div role="group" aria-label={t("View")} className="inline-flex rounded-xl border border-line bg-surface p-1">
            {([
              { graph: false, label: "List", Icon: LayoutGrid },
              { graph: true, label: "Graph", Icon: Network },
            ] as const).map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={wantGraph === option.graph}
                onClick={() => setWantGraph(option.graph)}
                className={cx(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium",
                  wantGraph === option.graph ? "bg-accent/15 text-text" : "text-muted hover:text-text",
                  FOCUS,
                )}
              >
                <option.Icon aria-hidden className="h-4 w-4" /> <T>{option.label}</T>
              </button>
            ))}
          </div>
        )}
      </div>

      <LadderKey />

      {graph && (
        <div aria-hidden className="h-[420px] overflow-hidden rounded-2xl border border-line bg-surface">
          <SkillTrackCanvas tracks={graphTracks} selectedTrack={openTrack} selectedSkill={openSkill} onSelect={selectFromGraph} />
        </div>
      )}

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tracks.map((track) => {
          const open = openTrack === track.categoryId;
          const panelId = `${uid}-track-${track.categoryId}`;
          const category = categories.get(track.categoryId);
          const marketById = new Map<string, SkillsMapSkill>((category?.skills ?? []).map((s) => [s.id, s]));
          const trackLabel = label(track.label, track.labelAr);
          const selected = open ? track.skills.find((s) => s.id === openSkill) : undefined;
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
                  <span dir="auto" className="block break-words font-semibold text-text">{trackLabel}</span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {fill(t("{have} of {total} skills backed"), { have: track.coverage.have, total: track.coverage.total })}
                  </span>
                </span>
                <ChevronDown aria-hidden className={cx("h-4 w-4 shrink-0 text-muted transition-transform motion-reduce:transition-none", open && "rotate-180")} />
              </button>

              {open && (
                <div id={panelId} className="space-y-4 border-t border-line p-4">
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
                          label={label(skill.label, marketById.get(skill.id)?.labelAr)}
                          status={skill.status}
                          level={skill.bestTrustLevel}
                          selected={openSkill === skill.id}
                          controls={`${panelId}-skill`}
                          onClick={() => setOpenSkill((current) => (current === skill.id ? null : skill.id))}
                        />
                        {emergingIds.has(skill.id) && <NewTag />}
                      </li>
                    ))}
                  </ul>
                  {selected ? (
                    <SkillDetail
                      key={selected.id}
                      id={`${panelId}-skill`}
                      label={label(selected.label, marketById.get(selected.id)?.labelAr)}
                      skill={selected}
                      market={marketById.get(selected.id)}
                      evidenceById={evidenceById}
                      planStep={planSteps.get(selected.id)}
                    />
                  ) : (
                    <p id={`${panelId}-skill`} className="text-xs text-muted"><T>Choose a skill to see the evidence behind it.</T></p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
