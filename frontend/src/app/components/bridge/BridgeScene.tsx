"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent } from "react";
import {
  BoxGeometry, BufferAttribute, BufferGeometry, GridHelper, Line, LineBasicMaterial, MeshBasicMaterial, Object3D, SphereGeometry,
} from "three";
import type { Group, InstancedMesh, Mesh } from "three";

type PaletteColors = {
  ink: string;
  accent: string;
  accentInk: string;
  good: string;
  muted: string;
};
type SceneProps = {
  onReady: () => void;
  onFailure: () => void;
};
/*
 * 3D evidence graph: one bar per selection criterion. Height and look follow the trust
 * ladder (claimed 1/4 wireframe, supported 1/2 translucent, verified 3/4 solid green,
 * demonstrated full Bridge blue). Every STEP seconds one bar gains a level, a readiness
 * line over the bar tops rises with it, and the loop restarts once every bar is full.
 * Illustrative only: no real candidate data.
 */
type Level = 1 | 2 | 3 | 4;

const BAR_COUNT = 8;
const BAR_GAP = 0.78;
const BAR_SIZE = 0.44;
const MAX_HEIGHT = 2.6;
const BASE_Y = -1.35;
const STEP = 1.4;
const HOLD = 2.4;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const damp = (current: number, target: number, smoothing: number, delta: number) =>
  current + (target - current) * (1 - Math.exp(-smoothing * delta));
const barX = (index: number) => (index - (BAR_COUNT - 1) / 2) * BAR_GAP;

// Small deterministic generator so the loop varies without Math.random in render.
function nextSeed(seed: number) {
  return (seed * 1103515245 + 12345) % 2147483648;
}
function startingLevels(seed: number): Level[] {
  let s = seed;
  return Array.from({ length: BAR_COUNT }, () => {
    s = nextSeed(s);
    return (1 + (s % 2)) as Level; // claimed or supported to start
  });
}
const INITIAL_SEED = 7;
const INITIAL_LEVELS = startingLevels(INITIAL_SEED);

function readPalette(): PaletteColors {
  const style = getComputedStyle(document.documentElement);
  return {
    ink: style.getPropertyValue("--palette-ink").trim(),
    accent: style.getPropertyValue("--palette-accent").trim(),
    accentInk: style.getPropertyValue("--palette-accent-ink").trim(),
    good: style.getPropertyValue("--palette-good").trim(),
    muted: style.getPropertyValue("--palette-muted").trim(),
  };
}

function usePaletteColors() {
  const [colors, setColors] = useState<PaletteColors | null>(null);

  useEffect(() => {
    const syncPalette = () => {
      const next = readPalette();
      if (next.accent && next.good && next.muted) setColors(next);
    };
    syncPalette();
    const observer = new MutationObserver(syncPalette);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-mode"],
    });
    return () => observer.disconnect();
  }, []);

  return colors;
}

function useRenderActivity(container: HTMLDivElement | null) {
  const [inView, setInView] = useState(() => typeof IntersectionObserver === "undefined");
  const [tabVisible, setTabVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState === "visible",
  );

  useEffect(() => {
    if (!container) return;
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(
        ([entry]) => setInView(entry.isIntersecting),
        { threshold: 0.05 },
      );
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

function EvidenceGraph({ colors }: { colors: PaletteColors }) {
  const barRefs = useRef<(Mesh | null)[]>([]);
  const dotsRef = useRef<InstancedMesh | null>(null);
  const seed = useRef(INITIAL_SEED);
  const levels = useRef<Level[]>([...INITIAL_LEVELS]);
  const heights = useRef<number[]>(INITIAL_LEVELS.map((level) => (level / 4) * MAX_HEIGHT));
  const clock = useRef(0);
  const dummy = useMemo(() => new Object3D(), []);
  const geometry = useMemo(() => new BoxGeometry(BAR_SIZE, 1, BAR_SIZE), []);
  const dotGeometry = useMemo(() => new SphereGeometry(0.07, 12, 12), []);
  const materials = useMemo(() => [
    new MeshBasicMaterial({ color: colors.muted, wireframe: true, transparent: true, opacity: 0.9, depthWrite: false }),
    new MeshBasicMaterial({ color: colors.accent, transparent: true, opacity: 0.45, depthWrite: false }),
    new MeshBasicMaterial({ color: colors.good }),
    new MeshBasicMaterial({ color: colors.accent, toneMapped: false }),
  ], [colors]);
  const dotMaterial = useMemo(() => new MeshBasicMaterial({ color: colors.accent, toneMapped: false }), [colors]);
  const line = useMemo(() => {
    const lineGeometry = new BufferGeometry();
    lineGeometry.setAttribute("position", new BufferAttribute(new Float32Array(BAR_COUNT * 3), 3));
    return new Line(lineGeometry, new LineBasicMaterial({ color: colors.accent, transparent: true, opacity: 0.9 }));
  }, [colors]);
  const grid = useMemo(() => {
    const helper = new GridHelper(BAR_COUNT * BAR_GAP + 1.2, 12, colors.muted, colors.muted);
    const material = helper.material as LineBasicMaterial;
    material.transparent = true;
    material.opacity = 0.22;
    helper.position.y = BASE_Y;
    return helper;
  }, [colors]);

  useEffect(() => () => {
    geometry.dispose();
    dotGeometry.dispose();
  }, [geometry, dotGeometry]);
  useEffect(() => () => {
    materials.forEach((material) => material.dispose());
    dotMaterial.dispose();
    line.geometry.dispose();
    (line.material as LineBasicMaterial).dispose();
    grid.geometry.dispose();
    (grid.material as LineBasicMaterial).dispose();
  }, [materials, dotMaterial, line, grid]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    clock.current += dt;
    const full = levels.current.every((level) => level === 4);
    if (clock.current >= (full ? HOLD : STEP)) {
      clock.current = 0;
      if (full) {
        seed.current = nextSeed(seed.current);
        levels.current = startingLevels(seed.current);
      } else {
        // Raise the lowest bar (ties broken by the seed) by one trust level.
        seed.current = nextSeed(seed.current);
        const lowest = Math.min(...levels.current);
        const candidates = levels.current.map((level, index) => (level === lowest ? index : -1)).filter((index) => index >= 0);
        const pick = candidates[seed.current % candidates.length];
        levels.current[pick] = Math.min(4, levels.current[pick] + 1) as Level;
      }
    }
    const positions = line.geometry.getAttribute("position") as BufferAttribute;
    levels.current.forEach((level, index) => {
      heights.current[index] = damp(heights.current[index], (level / 4) * MAX_HEIGHT, 5, dt);
      const height = Math.max(0.05, heights.current[index]);
      const bar = barRefs.current[index];
      if (bar) {
        bar.scale.set(1, height, 1);
        bar.position.set(barX(index), BASE_Y + height / 2, 0);
        bar.material = materials[level - 1];
      }
      const top = BASE_Y + height + 0.16;
      positions.setXYZ(index, barX(index), top, 0);
      dummy.position.set(barX(index), top, 0);
      dummy.updateMatrix();
      dotsRef.current?.setMatrixAt(index, dummy.matrix);
    });
    positions.needsUpdate = true;
    if (dotsRef.current) dotsRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={grid} />
      {Array.from({ length: BAR_COUNT }, (_, index) => (
        <mesh
          key={index}
          ref={(mesh) => { barRefs.current[index] = mesh; }}
          geometry={geometry}
          material={materials[0]}
          frustumCulled={false}
        />
      ))}
      <primitive object={line} />
      <instancedMesh ref={dotsRef} args={[dotGeometry, dotMaterial, BAR_COUNT]} frustumCulled={false} />
    </>
  );
}

function BridgeModel({ colors, tilt }: { colors: PaletteColors; tilt: MutableRefObject<{ x: number; y: number; scroll: number }> }) {
  const groupRef = useRef<Group>(null);

  useFrame(({ clock }, delta) => {
    const group = groupRef.current;
    if (!group) return;
    group.rotation.y = damp(
      group.rotation.y,
      -0.42 + tilt.current.x * 0.18 + Math.sin(clock.elapsedTime * 0.22) * 0.06,
      2.2,
      delta,
    );
    group.rotation.x = damp(
      group.rotation.x,
      0.08 + tilt.current.y * 0.05 - tilt.current.scroll * 0.06,
      2.2,
      delta,
    );
  });

  return (
    <group ref={groupRef} position={[0, 0.15, 0]}>
      <EvidenceGraph colors={colors} />
    </group>
  );
}

export default function BridgeScene({ onReady, onFailure }: SceneProps) {
  const colors = usePaletteColors();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const containerRef = useCallback((node: HTMLDivElement | null) => { setContainer(node); }, []);
  const tilt = useRef({ x: 0, y: 0, scroll: 0 });
  const active = useRenderActivity(container);

  useEffect(() => {
    if (!container || !active) return;
    let frame = 0;
    const readScrollTilt = () => {
      frame = 0;
      const rect = container.getBoundingClientRect();
      const center = rect.top + rect.height / 2;
      tilt.current.scroll = clamp((window.innerHeight / 2 - center) / window.innerHeight, -1, 1);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(readScrollTilt);
    };
    readScrollTilt();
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

  if (!colors) return <div ref={containerRef} className="absolute inset-0" aria-hidden />;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      onPointerMove={onPointerMove}
      onPointerLeave={() => { tilt.current.x = 0; tilt.current.y = 0; }}
      className="absolute inset-0 overflow-hidden"
    >
      <Canvas
        dpr={[1, 1.25]}
        frameloop={active ? "always" : "never"}
        camera={{ position: [0, 2.7, 9.2], fov: 34, near: 0.1, far: 30 }}
        gl={{ alpha: true, antialias: false, powerPreference: "low-power" }}
        fallback={<span />}
        onCreated={({ gl }) => {
          gl.setClearColor(colors.ink, 0);
        }}
        style={{ width: "100%", height: "100%" }}
      >
        <BridgeModel colors={colors} tilt={tilt} />
        <CanvasReadySignal onReady={onReady} onFailure={onFailure} />
      </Canvas>
    </div>
  );
}
