"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent } from "react";
import {
  BoxGeometry, CatmullRomCurve3, Color, CylinderGeometry, EdgesGeometry, LineBasicMaterial, LineSegments,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, OctahedronGeometry, TubeGeometry, Vector3,
} from "three";
import type { Group, InstancedMesh, Material, Mesh } from "three";

/*
 * Hero scene (look ported from the AI Studio prototype): four evidence columns on
 * plinths, one per trust level, and the BRIDGE span (the mark's check-then-cross
 * stroke) resting on them, with a faint second span toward the next role.
 *
 * Trust ladder, never by colour alone: claimed = wireframe, supported = translucent
 * with edges, verified = solid, demonstrated = solid glowing Bridge blue (never
 * wireframe). Every colour is read from the CSS tokens and re-read on theme change.
 * Illustration only: no candidate data.
 */

type Palette = {
  ink: string;
  surface: string;
  line: string;
  text: string;
  muted: string;
  accent: string;
  good: string;
  mark: string;
};
type SceneProps = { onReady: () => void; onFailure: () => void };
type Tilt = MutableRefObject<{ x: number; y: number; scroll: number }>;

const TIERS = [
  { x: -2.4, h: 0.9, startZ: -0.8 },
  { x: -0.95, h: 1.35, startZ: 0.6 },
  { x: 0.5, h: 1.85, startZ: -0.55 },
  { x: 1.95, h: 2.4, startZ: 0.45 },
] as const;
const PLINTH_H = 0.12;
const GRID_X = 15;
const GRID_Z = 7;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const damp = (current: number, target: number, smoothing: number, delta: number) =>
  current + (target - current) * (1 - Math.exp(-smoothing * delta));
const smoothstep = (x: number) => x * x * (3 - 2 * x);

function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const get = (name: string) => style.getPropertyValue(`--palette-${name}`).trim();
  return {
    ink: get("ink"),
    surface: get("surface"),
    line: get("line"),
    text: get("text"),
    muted: get("muted"),
    accent: get("accent"),
    good: get("good"),
    mark: get("mark"),
  };
}

function usePalette() {
  const [palette, setPalette] = useState<Palette | null>(null);
  useEffect(() => {
    const sync = () => {
      const next = readPalette();
      if (next.mark && next.good && next.muted && next.ink) setPalette(next);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
    return () => observer.disconnect();
  }, []);
  return palette;
}

function useRenderActivity(container: HTMLDivElement | null) {
  const [inView, setInView] = useState(() => typeof IntersectionObserver === "undefined");
  const [tabVisible, setTabVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState === "visible",
  );
  useEffect(() => {
    if (!container) return;
    const observer = typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.05 });
    observer?.observe(container);
    const onVisibility = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [container]);
  return inView && tabVisible;
}

function CanvasReadySignal({ onReady, onFailure }: SceneProps) {
  const { gl } = useThree();
  const signaled = useRef(false);
  const readyFrame = useRef(0);
  useEffect(() => {
    const canvas = gl.domElement;
    const onContextLost = (event: Event) => {
      event.preventDefault();
      onFailure();
    };
    canvas.addEventListener("webglcontextlost", onContextLost, { once: true });
    return () => {
      window.cancelAnimationFrame(readyFrame.current);
      canvas.removeEventListener("webglcontextlost", onContextLost);
    };
  }, [gl, onFailure]);
  useFrame(() => {
    if (signaled.current) return;
    signaled.current = true;
    readyFrame.current = window.requestAnimationFrame(onReady);
  });
  return null;
}

/** The lighter of text and ink: the lights stay light in both themes. */
function lightColour(palette: Palette) {
  const target = { h: 0, s: 0, l: 0 };
  const text = new Color(palette.text).getHSL(target).l;
  const ink = new Color(palette.ink).getHSL(target).l;
  return text >= ink ? palette.text : palette.ink;
}

function TrustLadder({ palette, tilt }: { palette: Palette; tilt: Tilt }) {
  const tierRefs = useRef<(Group | null)[]>([]);
  const crownRefs = useRef<(Mesh | null)[]>([]);
  const markersRef = useRef<InstancedMesh | null>(null);
  const assemble = useRef(0);
  const pointer = useRef({ x: 0, y: 0 });
  const camera = useThree((state) => state.camera);

  const geometries = useMemo(() => {
    const spanCurve = new CatmullRomCurve3([
      new Vector3(-3.05, 1.38, 0),
      new Vector3(-2.4, 1.06, 0),
      new Vector3(-1.15, 1.98, 0),
      new Vector3(0.45, 2.55, 0),
      new Vector3(1.95, 2.86, 0),
    ]);
    const nextCurve = new CatmullRomCurve3([
      new Vector3(1.95, 2.86, 0),
      new Vector3(2.45, 2.58, 0),
      new Vector3(3.15, 3.12, 0),
      new Vector3(3.85, 3.35, 0),
    ]);
    const columns = TIERS.map((tier) => new BoxGeometry(0.64, tier.h, 0.64));
    return {
      plinth: new BoxGeometry(0.92, PLINTH_H, 0.92),
      columns,
      supportedEdges: new EdgesGeometry(columns[1]),
      crown: new OctahedronGeometry(0.16, 0),
      marker: new CylinderGeometry(0.024, 0.024, 0.015, 8),
      span: new TubeGeometry(spanCurve, 48, 0.056, 12, false),
      next: new TubeGeometry(nextCurve, 32, 0.036, 10, false),
    };
  }, []);

  const materials = useMemo(() => {
    const tiers: Material[] = [
      // Claimed: wireframe.
      new MeshBasicMaterial({ color: palette.muted, wireframe: true, transparent: true, opacity: 0.9 }),
      // Supported: translucent, with visible edges.
      new MeshStandardMaterial({ color: palette.accent, transparent: true, opacity: 0.32, roughness: 0.25, metalness: 0.1, depthWrite: false }),
      // Verified: solid.
      new MeshStandardMaterial({ color: palette.good, roughness: 0.42, metalness: 0.12 }),
      // Demonstrated: solid, glowing Bridge blue. Never wireframe.
      new MeshStandardMaterial({ color: palette.mark, emissive: palette.mark, emissiveIntensity: 0.55, roughness: 0.25, metalness: 0.2 }),
    ];
    return {
      tiers,
      supportedEdges: new LineBasicMaterial({ color: palette.accent, transparent: true, opacity: 0.8 }),
      plinth: new MeshStandardMaterial({ color: palette.surface, roughness: 0.75, metalness: 0.08 }),
      marker: new MeshBasicMaterial({ color: palette.line, transparent: true, opacity: 0.9 }),
      span: new MeshStandardMaterial({ color: palette.mark, emissive: palette.mark, emissiveIntensity: 0.4, roughness: 0.25, metalness: 0.2 }),
      next: new MeshBasicMaterial({ color: palette.mark, transparent: true, opacity: 0.3, wireframe: true }),
    };
  }, [palette]);

  const supportedEdges = useMemo(
    () => new LineSegments(geometries.supportedEdges, materials.supportedEdges),
    [geometries, materials],
  );

  useEffect(() => () => {
    const { columns, ...rest } = geometries;
    [...columns, ...Object.values(rest)].forEach((geometry) => geometry.dispose());
  }, [geometries]);
  useEffect(() => () => {
    [...materials.tiers, materials.supportedEdges, materials.plinth, materials.marker, materials.span, materials.next]
      .forEach((material) => material.dispose());
  }, [materials]);

  useEffect(() => {
    const markers = markersRef.current;
    if (!markers) return;
    const dummy = new Object3D();
    let index = 0;
    for (let ix = 0; ix < GRID_X; ix += 1) {
      for (let iz = 0; iz < GRID_Z; iz += 1) {
        dummy.position.set((ix - 7) * 0.8, 0.008, (iz - 3) * 0.8);
        dummy.updateMatrix();
        markers.setMatrixAt(index, dummy.matrix);
        index += 1;
      }
    }
    markers.instanceMatrix.needsUpdate = true;
    markers.computeBoundingSphere();
  }, []);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const elapsed = clock.elapsedTime;
    // The columns slide into line over about two seconds, then hold.
    assemble.current = Math.min(1, assemble.current + delta / 2.2);
    const lock = smoothstep(assemble.current);

    pointer.current.x = damp(pointer.current.x, tilt.current.x * 0.28, 3.5, delta);
    pointer.current.y = damp(pointer.current.y, tilt.current.y * 0.11, 3.5, delta);

    TIERS.forEach((tier, index) => {
      const group = tierRefs.current[index];
      if (group) group.position.z = tier.startZ * (1 - lock);
      const crown = crownRefs.current[index];
      if (crown) {
        crown.position.y = PLINTH_H + tier.h + 0.32 + Math.sin(elapsed * 1.4 + index * 0.8) * 0.04;
        crown.rotation.y = elapsed * 0.45 + index * 0.5;
      }
    });

    camera.position.set(
      0.35 + pointer.current.x,
      2.05 - pointer.current.y + tilt.current.scroll * 0.25,
      7.3 - lock * 0.8,
    );
    camera.lookAt(0.3, 1.25, 0);
  });

  return (
    <>
      <instancedMesh ref={markersRef} args={[geometries.marker, materials.marker, GRID_X * GRID_Z]} />
      {TIERS.map((tier, index) => (
        <group key={index} ref={(group) => { tierRefs.current[index] = group; }} position={[tier.x, 0, tier.startZ]}>
          <mesh geometry={geometries.plinth} material={materials.plinth} position={[0, PLINTH_H / 2, 0]} />
          <mesh geometry={geometries.columns[index]} material={materials.tiers[index]} position={[0, PLINTH_H + tier.h / 2, 0]} />
          {index === 1 && <primitive object={supportedEdges} position={[0, PLINTH_H + tier.h / 2, 0]} />}
          <mesh
            ref={(mesh) => { crownRefs.current[index] = mesh; }}
            geometry={geometries.crown}
            material={materials.tiers[index]}
            position={[0, PLINTH_H + tier.h + 0.32, 0]}
          />
        </group>
      ))}
      <mesh geometry={geometries.span} material={materials.span} />
      <mesh geometry={geometries.next} material={materials.next} />
    </>
  );
}

function Lights({ palette }: { palette: Palette }) {
  const light = lightColour(palette);
  return (
    <>
      <ambientLight color={light} intensity={0.55} />
      <hemisphereLight args={[light, palette.surface, 1.05]} />
      <directionalLight color={light} intensity={1.65} position={[4.5, 7.5, 5.5]} />
      <directionalLight color={palette.mark} intensity={1.45} position={[-4.5, 3.5, -3]} />
    </>
  );
}

export default function BridgeScene({ onReady, onFailure }: SceneProps) {
  const palette = usePalette();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const containerRef = useCallback((node: HTMLDivElement | null) => { setContainer(node); }, []);
  const tilt = useRef({ x: 0, y: 0, scroll: 0 });
  const active = useRenderActivity(container);

  useEffect(() => {
    if (!container || !active) return;
    let frame = 0;
    const readScroll = () => {
      frame = 0;
      const rect = container.getBoundingClientRect();
      tilt.current.scroll = clamp((window.innerHeight / 2 - (rect.top + rect.height / 2)) / window.innerHeight, -1, 1);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(readScroll);
    };
    readScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [active, container]);

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    tilt.current.x = clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
    tilt.current.y = clamp(((event.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
  };

  if (!palette) return <div ref={containerRef} className="absolute inset-0" aria-hidden="true" />;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      onPointerMove={onPointerMove}
      onPointerLeave={() => { tilt.current.x = 0; tilt.current.y = 0; }}
      className="absolute inset-0 overflow-hidden"
    >
      <Canvas
        dpr={[1, 1.5]}
        frameloop={active ? "always" : "never"}
        camera={{ position: [0.35, 2.05, 7.3], fov: 38, near: 0.1, far: 60 }}
        gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
        fallback={<span />}
        onCreated={({ gl }) => {
          gl.setClearColor(palette.ink, 0);
          gl.domElement.setAttribute("aria-hidden", "true");
          gl.domElement.setAttribute("tabindex", "-1");
        }}
        style={{ width: "100%", height: "100%" }}
      >
        <Lights palette={palette} />
        <TrustLadder palette={palette} tilt={tilt} />
        <CanvasReadySignal onReady={onReady} onFailure={onFailure} />
      </Canvas>
    </div>
  );
}
