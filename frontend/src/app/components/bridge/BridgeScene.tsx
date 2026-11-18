"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent } from "react";
import { BoxGeometry, MeshBasicMaterial, Object3D } from "three";
import type { Group, InstancedMesh } from "three";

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
type Tier = 0 | 1 | 2 | 3;
type Block = { x: number; y: number; rotation: number; tier: Tier; order: number };

const BLOCK_COUNT = 20;
const RISE_DELAY = 0.13;
const RISE_DURATION = 0.48;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const damp = (current: number, target: number, smoothing: number, delta: number) =>
  current + (target - current) * (1 - Math.exp(-smoothing * delta));
const BLOCKS: Block[] = Array.from({ length: BLOCK_COUNT }, (_, index) => {
  const progress = index / (BLOCK_COUNT - 1);
  const tier = Math.min(3, Math.floor(progress * 4)) as Tier;
  return {
    x: (progress - 0.5) * 6.2,
    y: 0.08 + Math.sin(progress * Math.PI) * 0.48,
    rotation: -Math.cos(progress * Math.PI) * 0.075,
    tier,
    order: BLOCKS_ORDER(index, tier),
  };
});

function BLOCKS_ORDER(index: number, tier: Tier): number {
  return index - Math.floor((tier * BLOCK_COUNT) / 4);
}

const TIER_BLOCKS: Block[][] = [0, 1, 2, 3].map((tier) =>
  BLOCKS.filter((block) => block.tier === tier),
);
const RISE_END_TIME = Math.max(0, ...BLOCKS.map((block) => block.order)) * RISE_DELAY + RISE_DURATION;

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
      attributeFilter: ["data-palette", "data-mode"],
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

function BridgeBlocks({ colors }: { colors: PaletteColors }) {
  const meshRefs = useRef<(InstancedMesh | null)[]>([]);
  const settled = useRef(false);
  const animationTime = useRef(0);
  const geometry = useMemo(() => new BoxGeometry(0.3, 0.22, 0.34), []);
  const materials = useMemo(() => [
    new MeshBasicMaterial({
      color: colors.muted,
      wireframe: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
    new MeshBasicMaterial({
      color: colors.accent,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
    new MeshBasicMaterial({
      color: colors.good,
    }),
    new MeshBasicMaterial({
      color: colors.accent,
      toneMapped: false,
    }),
  ], [colors]);
  const dummy = useMemo(() => new Object3D(), []);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials]);

  useFrame((_, delta) => {
    if (settled.current) return;
    animationTime.current += Math.min(delta, 0.05);
    const time = animationTime.current;
    TIER_BLOCKS.forEach((blocks, tier) => {
      const mesh = meshRefs.current[tier];
      if (!mesh) return;
      blocks.forEach((block, instanceIndex) => {
        const stage = clamp((time - block.order * RISE_DELAY) / RISE_DURATION, 0, 1);
        const eased = stage * stage * (3 - 2 * stage);
        dummy.position.set(block.x, -1.75 + (block.y + 1.75) * eased, 0);
        dummy.rotation.set(0, 0, block.rotation);
        dummy.scale.setScalar(0.94 + eased * 0.06);
        dummy.updateMatrix();
        mesh.setMatrixAt(instanceIndex, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
    if (time >= RISE_END_TIME) settled.current = true;
  });

  return (
    <>
      {TIER_BLOCKS.map((blocks, tier) => (
        <instancedMesh
          key={tier}
          ref={(mesh) => { meshRefs.current[tier] = mesh; }}
          args={[geometry, materials[tier], blocks.length]}
          frustumCulled={false}
        />
      ))}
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
      tilt.current.x * 0.12 + Math.sin(clock.elapsedTime * 0.22) * 0.035,
      2.2,
      delta,
    );
    group.rotation.x = damp(
      group.rotation.x,
      tilt.current.y * 0.035 - tilt.current.scroll * 0.055,
      2.2,
      delta,
    );
  });

  return (
    <group ref={groupRef}>
      <BridgeBlocks colors={colors} />
      <mesh position={[3.55, 1.1, 0]}>
        <boxGeometry args={[0.18, 0.18, 0.18]} />
        <meshBasicMaterial color={colors.accent} />
      </mesh>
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
