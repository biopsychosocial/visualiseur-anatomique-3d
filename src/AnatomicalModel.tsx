// SPDX-License-Identifier: CC-BY-SA-4.0
import { useEffect, useMemo, useRef } from "react";
import { Bvh, useGLTF } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { DRACO_PATH } from "./credit";
import { MAX_ZONES, nearestZone, selectionAt, zoneMatches, type Zone } from "./regions";
import type { AnatomyLayerId, AnatomySelection, Vec3 } from "./types";

/** Groupes du fichier visibles dans chaque couche. Une couche sans son groupe n'est pas proposée. */
const LAYER_GROUPS: Record<AnatomyLayerId, { shown: string[]; needs: string }> = {
  muscles: { shown: ["os", "yeux", "muscles"], needs: "muscles" },
  squelette: { shown: ["os"], needs: "os" },
  articulations: { shown: ["os", "articulations"], needs: "articulations" },
};

const HOVER_TIME = 0.16;
const FADE_TIME = 0.3;

type Uniforms = {
  uAmt: { value: number[] };
  uDim: { value: number };
  uAccent: { value: THREE.Color };
};

/**
 * Surbrillance : chaque sommet connaît sa zone la plus proche, calculée une fois au chargement.
 * Le violet reste limité à la zone, avec un liseré à son contour, et le reste s'atténue.
 */
function withHighlight(material: THREE.Material, u: Uniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec2 aZone;
uniform float uAmt[${MAX_ZONES}];
varying float vAmt;
varying float vZoneD;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vZoneD = aZone.y;
vAmt = uAmt[int(aZone.x + 0.5)];`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uDim;
uniform vec3 uAccent;
varying float vAmt;
varying float vZoneD;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float inZone = vAmt * (1.0 - smoothstep(0.82, 1.0, vZoneD));
float rim = vAmt * smoothstep(0.84, 0.93, vZoneD) * (1.0 - smoothstep(0.95, 1.02, vZoneD));
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(grey), vec3(0.86, 0.85, 0.92), 0.62), uDim * 0.6 * (1.0 - inZone));
diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, clamp(inZone * 0.55 + rim * 0.45, 0.0, 0.85));`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += uAccent * (inZone * 0.16 + rim * 0.5);`,
      );
  };
}

const step = (current: number, target: number, dt: number, time: number, instant: boolean) => {
  if (instant) return target;
  const next = current + (target - current) * Math.min(1, (dt / time) * 2.2);
  return Math.abs(next - target) < 0.004 ? target : next;
};

export type AnatomicalModelInfo = { box: THREE.Box3; layers: AnatomyLayerId[] };

export function AnatomicalModel({
  url,
  zones,
  layer,
  hovered,
  active,
  accent,
  reducedMotion,
  onLoaded,
  onHover,
  onSelect,
}: {
  url: string;
  zones: Zone[];
  layer: AnatomyLayerId;
  hovered: AnatomySelection | null;
  /** Régions sélectionnées (une, ou plusieurs en sélection multiple). */
  active: AnatomySelection[];
  accent: string;
  reducedMotion: boolean;
  onLoaded: (info: AnatomicalModelInfo) => void;
  onHover: (selection: AnatomySelection | null, x: number, y: number) => void;
  onSelect: (selection: AnatomySelection) => void;
}) {
  const gltf = useGLTF(url, DRACO_PATH);
  const invalidate = useThree((s) => s.invalidate);

  const { scene, groups, uniforms, info } = useMemo(() => {
    const scene = gltf.scene.clone(true);
    scene.updateMatrixWorld(true);
    const uniforms: Uniforms = {
      uAmt: { value: new Array<number>(MAX_ZONES).fill(0) },
      uDim: { value: 0 },
      uAccent: { value: new THREE.Color() },
    };
    const groups = new Map<string, { mesh: THREE.Mesh; opacity: number }>();
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = (mesh.material as THREE.MeshStandardMaterial).clone();
      material.side = THREE.DoubleSide; // plusieurs muscles fins de l'atlas n'ont qu'une face
      withHighlight(material, uniforms);
      mesh.material = material;
      mesh.geometry = mesh.geometry.clone();

      const name = mesh.name.replace(/_\d+$/, "");
      groups.set(name, { mesh, opacity: 1 });
    });
    const layers = (Object.keys(LAYER_GROUPS) as AnatomyLayerId[]).filter((l) =>
      groups.has(LAYER_GROUPS[l].needs),
    );
    return {
      scene,
      groups,
      uniforms,
      info: { box: new THREE.Box3().setFromObject(scene), layers } satisfies AnatomicalModelInfo,
    };
  }, [gltf.scene]);

  // Zone la plus proche de chaque sommet : recalculée seulement si les régions changent.
  useMemo(() => {
    const p = new THREE.Vector3();
    for (const { mesh } of groups.values()) {
      const position = mesh.geometry.attributes.position;
      const data = new Float32Array(position.count * 2);
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        const near = nearestZone([p.x, p.y, p.z], zones);
        data[i * 2] = Math.max(near.index, 0);
        data[i * 2 + 1] = near.index < 0 ? 9 : Math.min(near.distance, 9);
      }
      mesh.geometry.setAttribute("aZone", new THREE.BufferAttribute(data, 2));
    }
  }, [groups, zones]);

  useEffect(() => {
    uniforms.uAccent.value.set(accent);
    invalidate();
  }, [accent, uniforms, invalidate]);
  useEffect(() => onLoaded(info), [info, onLoaded]);
  useEffect(
    () => () => {
      for (const { mesh } of groups.values()) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    },
    [groups],
  );
  useEffect(() => invalidate(), [hovered, active, layer, invalidate]);

  // Rendu à la demande : une image n'est redemandée que tant qu'une valeur évolue.
  const reduced = useRef(reducedMotion);
  reduced.current = reducedMotion;
  useFrame((state, dt) => {
    let moving = false;
    zones.forEach((z, i) => {
      const target = zoneMatches(z, hovered) ? 1 : active.some((s) => zoneMatches(z, s)) ? 0.85 : 0;
      const next = step(uniforms.uAmt.value[i], target, dt, HOVER_TIME, reduced.current);
      if (next !== uniforms.uAmt.value[i]) moving = true;
      uniforms.uAmt.value[i] = next;
    });
    const dimTarget = active.length > 0 ? 1 : hovered ? 0.45 : 0;
    const dim = step(uniforms.uDim.value, dimTarget, dt, FADE_TIME, reduced.current);
    if (dim !== uniforms.uDim.value) moving = true;
    uniforms.uDim.value = dim;
    for (const [name, g] of groups) {
      const target = LAYER_GROUPS[layer].shown.includes(name) ? 1 : 0;
      const next = step(g.opacity, target, dt, FADE_TIME, reduced.current);
      if (next !== g.opacity) moving = true;
      g.opacity = next;
      g.mesh.visible = next > 0;
      g.mesh.layers.set(next > 0 ? 0 : 31); // une couche masquée ne capte pas le pointeur
      const m = g.mesh.material as THREE.MeshStandardMaterial;
      if (m.transparent !== next < 1) {
        m.transparent = next < 1;
        m.needsUpdate = true;
      }
      m.opacity = next;
    }
    if (moving) state.invalidate();
  });

  const at = (e: ThreeEvent<MouseEvent>): AnatomySelection | null =>
    selectionAt(e.point.toArray() as Vec3, zones);

  return (
    <Bvh firstHitOnly>
      <primitive
        object={scene}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          if (e.pointerType === "touch" || e.buttons !== 0) return;
          onHover(at(e), e.nativeEvent.offsetX, e.nativeEvent.offsetY);
        }}
        onPointerOut={() => onHover(null, 0, 0)}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (e.delta > 6) return; // une rotation n'est pas une sélection
          const hit = at(e);
          if (hit) onSelect(hit);
        }}
      />
    </Bvh>
  );
}
