"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { BoxGeometry, GridHelper, MeshBasicMaterial } from "three";
import type { Group, LineBasicMaterial, Mesh, PerspectiveCamera } from "three";
import type { GraphBar } from "./types";

/*
 * Clickable 3D bars. tone: 0 none (outline), 1 claimed, 2 supported, 3 verified,
 * 4 demonstrated / track step. Bars rise from the floor whenever the set changes,
 * so moving from skills to sub-skills reads as zooming into a new level.
 */
const GAP = 0.9;
const SIZE = 0.5;
const MAX_H = 2.4;
const BASE = -1.3;
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

function readColors() {
  const style = getComputedStyle(document.documentElement);
  const get = (name: string) => style.getPropertyValue(name).trim();
  return { muted: get("--palette-muted"), accent: get("--palette-accent"), good: get("--palette-good"), text: get("--palette-text") };
}

function Bars({ bars, selectedId, onSelect }: { bars: GraphBar[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const [colors, setColors] = useState(readColors);
  useEffect(() => {
    const observer = new MutationObserver(() => setColors(readColors()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
    return () => observer.disconnect();
  }, []);
  const geometry = useMemo(() => new BoxGeometry(SIZE, 1, SIZE), []);
  const materials = useMemo(() => [
    new MeshBasicMaterial({ color: colors.muted, wireframe: true, transparent: true, opacity: 0.6 }),
    new MeshBasicMaterial({ color: colors.muted, wireframe: true }),
    new MeshBasicMaterial({ color: colors.accent, transparent: true, opacity: 0.45 }),
    new MeshBasicMaterial({ color: colors.good }),
    new MeshBasicMaterial({ color: colors.accent, toneMapped: false }),
  ], [colors]);
  const highlight = useMemo(() => new MeshBasicMaterial({ color: colors.text, wireframe: true }), [colors]);
  const grid = useMemo(() => {
    const helper = new GridHelper(Math.max(4, bars.length * GAP + 1.4), 12, colors.muted, colors.muted);
    (helper.material as LineBasicMaterial).transparent = true;
    (helper.material as LineBasicMaterial).opacity = 0.2;
    helper.position.y = BASE;
    return helper;
  }, [colors, bars.length]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => { materials.forEach((m) => m.dispose()); highlight.dispose(); }, [materials, highlight]);
  useEffect(() => () => { grid.geometry.dispose(); (grid.material as LineBasicMaterial).dispose(); }, [grid]);

  const refs = useRef<(Mesh | null)[]>([]);
  const outlineRefs = useRef<(Mesh | null)[]>([]);
  const heights = useRef<number[]>([]);
  const signature = bars.map((bar) => bar.id).join("|");
  useEffect(() => { heights.current = bars.map(() => 0.02); }, [signature, bars]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    bars.forEach((bar, index) => {
      const target = Math.max(0.06, bar.height * MAX_H);
      heights.current[index] = damp(heights.current[index] ?? 0.02, target, 4.5, dt);
      const h = heights.current[index];
      const x = (index - (bars.length - 1) / 2) * GAP;
      for (const mesh of [refs.current[index], outlineRefs.current[index]]) {
        if (!mesh) continue;
        mesh.scale.set(1, h, 1);
        mesh.position.set(x, BASE + h / 2, 0);
      }
    });
  });

  return (
    <>
      <primitive object={grid} />
      {bars.map((bar, index) => (
        <group key={bar.id}>
          <mesh
            ref={(mesh) => { refs.current[index] = mesh; }}
            geometry={geometry}
            material={materials[bar.tone]}
            onClick={(event) => { event.stopPropagation(); onSelect(bar.id); }}
            onPointerOver={() => { document.body.style.cursor = "pointer"; }}
            onPointerOut={() => { document.body.style.cursor = ""; }}
          />
          {selectedId === bar.id && (
            <mesh ref={(mesh) => { outlineRefs.current[index] = mesh; }} geometry={geometry} material={highlight} scale={[1.18, 1, 1.18]} />
          )}
        </group>
      ))}
    </>
  );
}

/** Moves the camera back until every bar fits the canvas width (long criterion lists were cut off). */
function FitCamera({ count }: { count: number }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const aspect = useThree((state) => state.size.width / Math.max(1, state.size.height));
  useEffect(() => {
    const half = (count * GAP + 1.2) / 2;
    const hfov = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * aspect);
    const distance = Math.max(6, half / Math.tan(hfov / 2) + 1.2);
    camera.position.set(0, 1.5 * (distance / 6), distance);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera, aspect, count]);
  return null;
}

function Rig({ children }: { children: React.ReactNode }) {
  const group = useRef<Group>(null);
  useFrame(({ clock }, delta) => {
    if (!group.current) return;
    group.current.rotation.y = damp(group.current.rotation.y, -0.38 + Math.sin(clock.elapsedTime * 0.2) * 0.05, 2, delta);
    group.current.rotation.x = 0.1;
  });
  return <group ref={group}>{children}</group>;
}

export default function SkillGraphCanvas(props: { bars: GraphBar[]; selectedId: string | null; onSelect: (id: string) => void }) {
  useEffect(() => () => { document.body.style.cursor = ""; }, []);
  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [0, 1.5, 6], fov: 38 }}
      gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
      style={{ width: "100%", height: "100%" }}
    >
      <FitCamera count={props.bars.length} />
      <Rig>
        <Bars {...props} />
      </Rig>
    </Canvas>
  );
}
