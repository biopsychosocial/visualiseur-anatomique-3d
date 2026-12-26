// SPDX-License-Identifier: CC-BY-SA-4.0
import { Suspense, useEffect, useMemo, useRef, type RefObject } from "react";
import { useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  breathing,
  heartbeat,
  silhouetteMaterial,
  withPulse,
  type MotionUniforms,
} from "./AnatomyMotionEffects";
import { DRACO_PATH, MUSCULO_URL } from "./credit";
import { buildZones, DEFAULT_REGIONS } from "./regions";
import type { SystemId } from "./types";

const FILES: Record<SystemId, string> = {
  neurologie: "/anatomie/neuro.glb",
  respiration: "/anatomie/respi.glb",
  cardiologie: "/anatomie/cardio.glb",
  musculosquelettique: MUSCULO_URL,
};

export type FigureSlot = {
  id: SystemId;
  accent: string;
  /** Emplacement de la figurine dans la page. */
  element: RefObject<HTMLElement | null>;
};

type Rig = {
  scene: THREE.Scene;
  pivot: THREE.Group;
  animate: (t: number, energy: number) => void;
  dispose: () => void;
};

const BODY_CENTER = 0.86;
const BODY_HEIGHT = 1.72;

function buildRig(id: SystemId, source: THREE.Group, accent: string, motion: boolean): Rig {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#d9d4ea", 1.25));
  const key = new THREE.DirectionalLight("#ffffff", 1.9);
  key.position.set(2.5, 4, 5);
  const back = new THREE.DirectionalLight(accent, 1.4);
  back.position.set(-3, 2, -3);
  scene.add(key, back);
  const pivot = new THREE.Group();
  scene.add(pivot);
  const model = source.clone(true);
  pivot.add(model);

  const uniforms: MotionUniforms = { uTime: { value: 0 }, uPulse: { value: 0 } };
  const parts = new Map<string, THREE.Mesh>();
  const own: THREE.Material[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = mesh.name.replace(/_\d+$/, "");
    parts.set(name, mesh);
    if (name === "silhouette") {
      mesh.material = silhouetteMaterial(accent);
      mesh.renderOrder = 5;
    } else {
      const m = (mesh.material as THREE.MeshStandardMaterial).clone();
      m.side = THREE.DoubleSide;
      mesh.material = m;
      if (name === "nerfs" || name === "moelle")
        withPulse(m, uniforms, new THREE.Vector3(0, 1.6, 0), 0.32, "#FFF3B0");
      if (name === "arteres")
        withPulse(m, uniforms, new THREE.Vector3(0, 1.25, 0.02), 0.95, "#FF8A80");
      if (name === "poumons") {
        m.transparent = true;
        m.opacity = 0.62;
        m.depthWrite = false;
        mesh.renderOrder = 3;
      }
    }
    own.push(mesh.material as THREE.Material);
  });
  if (parts.has("articulations")) parts.get("articulations")!.visible = false;

  if (id === "musculosquelettique") {
    const geometry = new THREE.SphereGeometry(0.0105, 12, 10);
    const material = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
    own.push(material);
    for (const z of buildZones(DEFAULT_REGIONS)) {
      const dot = new THREE.Mesh(geometry, material);
      dot.position.set(...z.marker);
      pivot.add(dot);
    }
  }

  // Dilatation autour du centre de l'organe, pas de l'origine du modèle.
  const scaleAround = (
    name: string,
    sx: number,
    sy: number,
    sz: number,
    c: [number, number, number],
  ) => {
    const m = parts.get(name);
    if (!m) return;
    m.scale.set(sx, sy, sz);
    m.position.set(c[0] * (1 - sx), c[1] * (1 - sy), c[2] * (1 - sz));
  };

  return {
    scene,
    pivot,
    animate(t, energy) {
      if (!motion) return;
      uniforms.uTime.value = t;
      if (id === "neurologie") uniforms.uPulse.value = 0.35 + 0.65 * energy;
      if (id === "respiration") {
        const b = breathing(t) * (0.75 + 0.25 * energy);
        scaleAround("poumons", 1 + 0.045 * b, 1 + 0.02 * b, 1 + 0.055 * b, [0, 1.36, 0]);
        const d = parts.get("diaphragme");
        if (d) d.position.y = -0.009 * b;
      }
      if (id === "cardiologie") {
        const h = heartbeat(t);
        const k = 1 + 0.05 * h;
        scaleAround("coeur", k, k, k, [0.02, 1.24, 0.03]);
        uniforms.uPulse.value = (0.18 + 0.3 * energy) * (0.5 + 0.5 * h);
      }
    },
    dispose: () => own.forEach((m) => m.dispose()),
  };
}

function Figure({
  slot,
  hovered,
  entry,
  motion,
  onReady,
}: {
  slot: FigureSlot;
  hovered: boolean;
  entry: number;
  motion: boolean;
  onReady: (id: SystemId) => void;
}) {
  const gltf = useGLTF(FILES[slot.id], DRACO_PATH);
  const { gl, size, invalidate } = useThree();
  const rig = useMemo(
    () => buildRig(slot.id, gltf.scene, slot.accent, motion),
    [slot.id, slot.accent, gltf.scene, motion],
  );
  const camera = useMemo(() => new THREE.PerspectiveCamera(24, 1, 0.1, 30), []);
  const state = useRef({ energy: 0, born: -1, frames: 0, drawn: "" });
  useEffect(() => () => rig.dispose(), [rig]);
  useEffect(() => invalidate(), [rig, hovered, size, invalidate]);

  // Une seule scène WebGL pour toutes les cartes : chaque figurine est dessinée dans le
  // rectangle de sa carte.
  useFrame(({ clock }, dt) => {
    const el = slot.element.current;
    const host = gl.domElement.getBoundingClientRect();
    if (!el || host.width === 0) return;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || r.width === 0) return;
    const s = state.current;
    const t = clock.elapsedTime;
    if (s.born < 0) s.born = t;
    s.energy += ((hovered ? 1 : 0) - s.energy) * Math.min(1, dt * 5);
    const rise = motion ? 1 - Math.pow(1 - Math.min(1, (t - s.born) / entry), 3) : 1;
    // Une figurine immobile garde sa dernière image : seul ce qui bouge est redessiné.
    const place = [r.left - host.left, r.top - host.top, r.width, r.height].map(Math.round).join();
    const still = !motion || (slot.id === "musculosquelettique" && rise === 1 && s.energy < 0.004);
    if (still && s.frames > 2 && s.drawn === place) return;
    s.drawn = place;
    if (s.energy < 0.004) s.energy = 0;
    rig.animate(t, s.energy);
    rig.pivot.rotation.y = motion ? -0.7 * (1 - rise) + s.energy * Math.sin(t * 0.7) * 0.42 : 0;
    rig.pivot.position.y = -0.05 * (1 - rise);

    camera.aspect = r.width / r.height;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const need = Math.max(BODY_HEIGHT / 2, (0.36 * 1.12) / camera.aspect);
    camera.position.set(0, BODY_CENTER, (need * 1.07) / half - s.energy * 0.12);
    camera.lookAt(0, BODY_CENTER, 0);
    camera.updateProjectionMatrix();

    const x = r.left - host.left;
    const y = host.bottom - r.bottom;
    gl.setViewport(x, y, r.width, r.height);
    gl.setScissor(x, y, r.width, r.height);
    gl.setScissorTest(true);
    gl.clear();
    gl.render(rig.scene, camera);
    gl.setScissorTest(false);
    // L'image fixe ne s'efface qu'une fois la figurine réellement à l'écran.
    s.frames += 1;
    if (s.frames === 3) onReady(slot.id);
    if (s.frames < 3) invalidate();
  }, 2);
  return null;
}

/** Cadence les animations à 25 images par seconde, seulement quand la zone est visible. */
function Clock({ running }: { running: boolean }) {
  const { gl, invalidate } = useThree();
  useFrame(() => {
    gl.autoClear = false;
  }, 1);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      if (!document.hidden) invalidate();
    }, 40);
    return () => window.clearInterval(id);
  }, [running, invalidate]);
  return null;
}

/**
 * Figurines des univers, dessinées dans un seul canevas posé sur les cartes. Chaque modèle se
 * charge séparément ; l'animation s'arrête quand la zone n'est plus à l'écran.
 */
export default function SystemFigures({
  slots,
  hovered,
  visible,
  motion,
  onReady,
}: {
  slots: FigureSlot[];
  hovered: SystemId | null;
  visible: boolean;
  motion: boolean;
  onReady: (id: SystemId) => void;
}) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.75]}
      gl={{
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        toneMapping: THREE.NeutralToneMapping,
      }}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      aria-hidden
    >
      <Clock running={visible && motion} />
      {slots.map((slot) => (
        <Suspense key={slot.id} fallback={null}>
          <Figure
            slot={slot}
            hovered={hovered === slot.id}
            entry={1}
            motion={motion}
            onReady={onReady}
          />
        </Suspense>
      ))}
    </Canvas>
  );
}
