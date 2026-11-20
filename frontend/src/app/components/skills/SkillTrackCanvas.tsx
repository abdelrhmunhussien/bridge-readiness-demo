"use client";

// Graph view of the skill tracks (three.js; only ever loaded through next/dynamic with
// ssr: false from TrackExplorer). Tracks sit on a ring, each with its coverage arc
// (have/total as returned). Clicking a track zooms to it and its skills orbit it, styled
// by trust level: missing = faint, claimed = wireframe outline, supported = translucent,
// verified = solid, demonstrated = solid Bridge blue. The accessible list beside it
// holds the same selection; this canvas is aria-hidden.

import { Html, Line } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { BoxGeometry, MeshBasicMaterial, SphereGeometry, TorusGeometry } from "three";
import type { Group } from "three";

import type { GraphTrack } from "./graphTypes";

const RING = 3.3;
const ORBIT = 1.15;
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

function readColors() {
  const style = getComputedStyle(document.documentElement);
  const get = (name: string) => style.getPropertyValue(name).trim();
  return {
    muted: get("--palette-muted"), accent: get("--palette-accent"), good: get("--palette-good"),
    text: get("--palette-text"), line: get("--palette-line"), surface: get("--palette-surface"),
  };
}

function useColors() {
  const [colors, setColors] = useState(readColors);
  useEffect(() => {
    const observer = new MutationObserver(() => setColors(readColors()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
    return () => observer.disconnect();
  }, []);
  return colors;
}

function trackPosition(index: number, count: number): [number, number, number] {
  const angle = (index / Math.max(1, count)) * Math.PI * 2 + Math.PI / 2;
  return [Math.cos(angle) * RING, Math.sin(angle) * RING * 0.62, 0];
}

function skillPosition(index: number, count: number): [number, number, number] {
  const angle = (index / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
  return [Math.cos(angle) * ORBIT, Math.sin(angle) * ORBIT, 0.35];
}

type Props = {
  tracks: GraphTrack[];
  selectedTrack: string | null;
  selectedSkill: string | null;
  onSelect: (trackId: string, skillId: string | null) => void;
};

function Scene({ tracks, selectedTrack, selectedSkill, onSelect }: Props) {
  const colors = useColors();
  const sphere = useMemo(() => new SphereGeometry(0.2, 20, 14), []);
  const box = useMemo(() => new BoxGeometry(0.26, 0.26, 0.26), []);
  const ringBase = useMemo(() => new TorusGeometry(0.42, 0.045, 8, 48), []);
  const arcs = useMemo(
    () => tracks.map((track) => new TorusGeometry(0.42, 0.07, 8, 48, Math.max(0.001, track.total > 0 ? (track.have / track.total) * Math.PI * 2 : 0.001))),
    [tracks],
  );
  const mats = useMemo(() => ({
    node: new MeshBasicMaterial({ color: colors.surface }),
    base: new MeshBasicMaterial({ color: colors.line }),
    arc: new MeshBasicMaterial({ color: colors.accent, toneMapped: false }),
    tones: [
      new MeshBasicMaterial({ color: colors.muted, transparent: true, opacity: 0.35 }),
      new MeshBasicMaterial({ color: colors.text, wireframe: true }),
      new MeshBasicMaterial({ color: colors.accent, transparent: true, opacity: 0.45 }),
      new MeshBasicMaterial({ color: colors.good }),
      new MeshBasicMaterial({ color: colors.accent, toneMapped: false }),
    ],
    halo: new MeshBasicMaterial({ color: colors.text, wireframe: true }),
  }), [colors]);
  useEffect(() => () => { sphere.dispose(); box.dispose(); ringBase.dispose(); }, [sphere, box, ringBase]);
  useEffect(() => () => arcs.forEach((g) => g.dispose()), [arcs]);
  useEffect(() => () => { [mats.node, mats.base, mats.arc, mats.halo, ...mats.tones].forEach((m) => m.dispose()); }, [mats]);

  const index = tracks.findIndex((track) => track.id === selectedTrack);
  const focus = index >= 0 ? trackPosition(index, tracks.length) : null;
  const world = useRef<Group>(null);
  useFrame(({ clock }, delta) => {
    const g = world.current;
    if (!g) return;
    const dt = Math.min(delta, 0.05);
    const scale = focus ? 1.55 : 1;
    g.scale.setScalar(damp(g.scale.x, scale, 4, dt));
    g.position.x = damp(g.position.x, focus ? -focus[0] * scale : 0, 4, dt);
    g.position.y = damp(g.position.y, focus ? -focus[1] * scale : 0, 4, dt);
    g.rotation.x = damp(g.rotation.x, -0.12 + Math.sin(clock.elapsedTime * 0.25) * 0.03, 2, dt);
    g.rotation.y = damp(g.rotation.y, Math.sin(clock.elapsedTime * 0.18) * 0.06, 2, dt);
  });

  const pointer = {
    onPointerOver: () => { document.body.style.cursor = "pointer"; },
    onPointerOut: () => { document.body.style.cursor = ""; },
  };

  return (
    <group ref={world}>
      {tracks.map((track, i) => {
        const pos = trackPosition(i, tracks.length);
        const open = track.id === selectedTrack;
        return (
          <group key={track.id} position={pos}>
            <mesh geometry={ringBase} material={mats.base} />
            <mesh geometry={arcs[i]} material={mats.arc} rotation={[0, 0, Math.PI / 2]} />
            <mesh
              geometry={sphere}
              material={open ? mats.arc : mats.node}
              scale={1.4}
              onClick={(event) => { event.stopPropagation(); onSelect(track.id, null); }}
              {...pointer}
            />
            <Html center position={[0, -0.72, 0]} style={{ pointerEvents: "none" }} zIndexRange={[10, 0]}>
              <span dir="auto" className="block w-max max-w-[11rem] rounded-md bg-surface/80 px-1.5 py-0.5 text-center text-[11px] font-medium text-text">
                {track.label} <span className="font-mono text-muted">{track.have}/{track.total}</span>
              </span>
            </Html>
            {open && track.skills.map((skill, j) => {
              const sp = skillPosition(j, track.skills.length);
              return (
                <group key={skill.id}>
                  <Line points={[[0, 0, 0], sp]} color={colors.line} lineWidth={1} transparent opacity={0.8} />
                  <mesh
                    position={sp}
                    geometry={box}
                    material={mats.tones[skill.tone]}
                    onClick={(event) => { event.stopPropagation(); onSelect(track.id, skill.id); }}
                    {...pointer}
                  />
                  {selectedSkill === skill.id && <mesh position={sp} geometry={box} material={mats.halo} scale={1.45} />}
                  <Html center position={[sp[0], sp[1] - 0.3, sp[2]]} style={{ pointerEvents: "none" }} zIndexRange={[10, 0]}>
                    <span dir="auto" className="block w-max max-w-[8rem] text-center text-[10px] leading-tight text-muted">{skill.label}</span>
                  </Html>
                </group>
              );
            })}
          </group>
        );
      })}
    </group>
  );
}

export default function SkillTrackCanvas(props: Props) {
  useEffect(() => () => { document.body.style.cursor = ""; }, []);
  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [0, 0, 8.5], fov: 42 }}
      gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
      style={{ width: "100%", height: "100%" }}
      onPointerMissed={() => props.selectedTrack && props.onSelect(props.selectedTrack, null)}
    >
      <Scene {...props} />
    </Canvas>
  );
}
