// SPDX-License-Identifier: CC-BY-SA-4.0
import type { AnatomyRegion, AnatomySide, AnatomyView, Box, CameraPose, Vec3 } from "./types";

/* ------------------------------------------------------------------------------------------------
 * Vecteurs (sans three.js : testable et utilisable hors navigateur)
 * ----------------------------------------------------------------------------------------------*/
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export function normalize(a: Vec3): Vec3 {
  const l = length(a);
  return l > 1e-9 ? scale(a, 1 / l) : [0, 0, 1];
}

export const boxCenter = (b: Box): Vec3 => scale(add(b.min, b.max), 0.5);
export const boxSize = (b: Box): Vec3 => sub(b.max, b.min);

function boxCorners(b: Box): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [b.min[0], b.max[0]])
    for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) out.push([x, y, z]);
  return out;
}

const VIEW_DIRECTIONS: Record<AnatomyView, Vec3> = {
  anterior: [0, 0.06, 1],
  posterior: [0, 0.06, -1],
  // Vue latérale gauche : la caméra est du côté gauche du patient.
  left: [1, 0.06, 0],
  right: [-1, 0.06, 0],
};

export function viewDirection(view: AnatomyView): Vec3 {
  return VIEW_DIRECTIONS[view];
}

/** Direction de cadrage d'une région ; la configuration est donnée pour le côté droit. */
export function regionDirection(region: AnatomyRegion, side: AnatomySide | null): Vec3 {
  const [x, y, z] = region.cameraDirection;
  return region.bilateral && side === "gauche" ? [-x, y, z] : [x, y, z];
}

/* ------------------------------------------------------------------------------------------------
 * Cadrage
 * ----------------------------------------------------------------------------------------------*/
export type FrameOptions = {
  /** Champ vertical de la caméra, en degrés. */
  fovDeg: number;
  aspect: number;
  /** 1 = la boîte remplit le champ. */
  framing: number;
  /** Axe « haut » du modèle, pour orienter le cadre. */
  up: Vec3;
};

/**
 * Position de caméra cadrant une boîte depuis une direction donnée : les dimensions réelles de
 * la boîte, projetées dans le plan de l'écran, déterminent la distance (et non un zoom global).
 */
export function framePose(box: Box, direction: Vec3, o: FrameOptions): CameraPose {
  const d = normalize(direction);
  let up = sub(o.up, scale(d, dot(o.up, d)));
  if (length(up) < 1e-6) up = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
  up = normalize(up);
  const right = normalize(cross(up, d));
  const center = boxCenter(box);
  let halfW = 0;
  let halfH = 0;
  let halfD = 0;
  for (const c of boxCorners(box)) {
    const rel = sub(c, center);
    halfW = Math.max(halfW, Math.abs(dot(rel, right)));
    halfH = Math.max(halfH, Math.abs(dot(rel, up)));
    halfD = Math.max(halfD, Math.abs(dot(rel, d)));
  }
  const vfov = (o.fovDeg * Math.PI) / 180;
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * Math.max(o.aspect, 0.1));
  const fit = Math.max(halfH / Math.tan(vfov / 2), halfW / Math.tan(hfov / 2));
  const distance = fit * Math.max(o.framing, 0.5) + halfD;
  return { position: add(center, scale(d, distance)), target: center };
}

/** Limites de zoom : jamais à l'intérieur du corps, jamais au point de le perdre de vue. */
export function distanceLimits(modelBox: Box): { min: number; max: number } {
  const height = Math.max(...boxSize(modelBox), 1e-3);
  return { min: height * 0.08, max: height * 3 };
}

/** Boîte agrandie dans laquelle la cible de la caméra peut se déplacer. */
export function expandBox(b: Box, ratio: number): Box {
  const pad = scale(boxSize(b), ratio);
  return { min: sub(b.min, pad), max: add(b.max, pad) };
}

/** « Genou droit », « Épaule gauche » ; nom de la région seul si aucun côté. */
export function regionSideLabel(
  label: string,
  region: AnatomyRegion | undefined,
  side: AnatomySide | null,
): string {
  if (!region?.bilateral || !side) return label;
  return region.sideLabels?.[side] ?? `${label} ${side === "gauche" ? "gauche" : "droit"}`;
}
