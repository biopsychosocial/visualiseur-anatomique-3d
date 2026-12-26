// SPDX-License-Identifier: CC-BY-SA-4.0
import type { AnatomyRegion, AnatomySelection, AnatomySide, Box, Vec3 } from "./types";

/**
 * Régions du modèle musculosquelettique. Les centres viennent des structures osseuses mesurées
 * dans l'atlas (scripts/export_glb.py → reperes.json) : disque de l'ATM, vertèbres, capsules de
 * l'épaule et du coude, labrum acétabulaire, ménisques et patella, talus… Les demi-axes englobent
 * en plus les tissus mous. Un os ou un muscle long traverse plusieurs régions : la zone est donc
 * définie dans l'espace, et non par une liste de structures entières.
 */
export const DEFAULT_REGIONS: AnatomyRegion[] = [
  {
    id: "atm",
    label: "Articulation temporo-mandibulaire",
    bilateral: true,
    sideLabels: { gauche: "ATM gauche", droit: "ATM droite" },
    center: [-0.052, 1.572, 0.01],
    radius: [0.03, 0.03, 0.032],
    marker: [-0.069, 1.572, 0.012],
    cameraDirection: [-0.85, 0.1, 0.55],
    framing: 2.6,
  },
  {
    id: "rachis-cervical",
    label: "Rachis cervical",
    bilateral: false,
    center: [0, 1.488, -0.042],
    radius: [0.075, 0.062, 0.078],
    marker: [0, 1.488, -0.1],
    cameraDirection: [-0.35, 0.15, -1],
    framing: 2,
  },
  {
    id: "thorax",
    label: "Thorax",
    bilateral: false,
    center: [0, 1.27, 0.01],
    radius: [0.165, 0.165, 0.15],
    marker: [0, 1.29, 0.125],
    cameraDirection: [-0.3, 0.1, 1],
    framing: 1.45,
  },
  {
    id: "rachis-lombaire",
    label: "Rachis lombaire",
    bilateral: false,
    center: [0, 1.04, -0.07],
    radius: [0.1, 0.09, 0.085],
    marker: [0, 1.04, -0.12],
    cameraDirection: [-0.25, 0.05, -1],
    framing: 1.9,
  },
  {
    id: "epaule",
    label: "Épaule",
    bilateral: true,
    sideLabels: { gauche: "Épaule gauche", droit: "Épaule droite" },
    center: [-0.172, 1.375, -0.028],
    radius: [0.075, 0.08, 0.08],
    marker: [-0.19, 1.38, 0.03],
    cameraDirection: [-0.75, 0.25, 0.65],
    framing: 1.9,
  },
  {
    id: "coude",
    label: "Coude",
    bilateral: true,
    sideLabels: { gauche: "Coude gauche", droit: "Coude droit" },
    center: [-0.2195, 1.105, -0.032],
    radius: [0.062, 0.062, 0.062],
    marker: [-0.222, 1.105, 0.012],
    cameraDirection: [-0.5, 0.1, 0.85],
    framing: 2,
  },
  {
    id: "main-poignet",
    label: "Main et poignet",
    bilateral: true,
    sideLabels: { gauche: "Main et poignet gauches", droit: "Main et poignet droits" },
    center: [-0.28, 0.785, 0.05],
    radius: [0.09, 0.115, 0.085],
    marker: [-0.273, 0.83, 0.05],
    cameraDirection: [-0.3, 0.2, 1],
    framing: 1.7,
  },
  {
    id: "hanche",
    label: "Hanche",
    bilateral: true,
    sideLabels: { gauche: "Hanche gauche", droit: "Hanche droite" },
    center: [-0.1, 0.87, -0.005],
    radius: [0.088, 0.088, 0.11],
    marker: [-0.105, 0.875, 0.075],
    cameraDirection: [-0.7, 0.1, 0.7],
    framing: 1.8,
  },
  {
    id: "genou",
    label: "Genou",
    bilateral: true,
    sideLabels: { gauche: "Genou gauche", droit: "Genou droit" },
    center: [-0.076, 0.445, -0.02],
    radius: [0.066, 0.078, 0.078],
    marker: [-0.078, 0.455, 0.035],
    cameraDirection: [-0.45, 0.1, 1],
    framing: 1.9,
  },
  {
    id: "cheville",
    label: "Cheville",
    bilateral: true,
    sideLabels: { gauche: "Cheville gauche", droit: "Cheville droite" },
    center: [-0.075, 0.084, -0.04],
    radius: [0.048, 0.046, 0.052],
    marker: [-0.076, 0.09, 0.0],
    cameraDirection: [-0.85, 0.15, 0.5],
    framing: 2.1,
  },
  {
    id: "pied",
    label: "Pied",
    bilateral: true,
    sideLabels: { gauche: "Pied gauche", droit: "Pied droit" },
    center: [-0.1, 0.028, 0.045],
    radius: [0.07, 0.045, 0.115],
    marker: [-0.105, 0.045, 0.07],
    cameraDirection: [-0.5, 0.6, 0.7],
    framing: 1.7,
  },
];

export const mirror = (v: Vec3): Vec3 => [-v[0], v[1], v[2]];

/** Une zone par région et par côté. */
export type Zone = {
  regionId: string;
  side: AnatomySide | null;
  center: Vec3;
  radius: Vec3;
  marker: Vec3;
};

/** Nombre de zones transmises à la carte graphique. */
export const MAX_ZONES = 32;

export function buildZones(regions: AnatomyRegion[]): Zone[] {
  return regions
    .flatMap((r): Zone[] => {
      const base = { regionId: r.id, radius: r.radius };
      if (!r.bilateral) return [{ ...base, side: null, center: r.center, marker: r.marker }];
      return [
        { ...base, side: "droit", center: r.center, marker: r.marker },
        { ...base, side: "gauche", center: mirror(r.center), marker: mirror(r.marker) },
      ];
    })
    .slice(0, MAX_ZONES);
}

/** Distance au centre rapportée aux demi-axes : < 1 = dans la zone. */
export function zoneDistance(p: Vec3, z: Zone): number {
  return Math.hypot(
    (p[0] - z.center[0]) / z.radius[0],
    (p[1] - z.center[1]) / z.radius[1],
    (p[2] - z.center[2]) / z.radius[2],
  );
}

/** Zone la plus proche d'un point ; `index` vaut -1 si le modèle n'a aucune région. */
export function nearestZone(p: Vec3, zones: Zone[]): { index: number; distance: number } {
  let index = -1;
  let distance = Infinity;
  zones.forEach((z, i) => {
    const d = zoneDistance(p, z);
    if (d < distance) [index, distance] = [i, d];
  });
  return { index, distance };
}

/** Région touchée, ou null entre deux régions (milieu de la cuisse, de l'avant-bras…). */
export function selectionAt(p: Vec3, zones: Zone[]): AnatomySelection | null {
  const { index, distance } = nearestZone(p, zones);
  if (index < 0 || distance > 1) return null;
  return { regionId: zones[index].regionId, side: zones[index].side };
}

export const sameSelection = (a: AnatomySelection | null, b: AnatomySelection | null): boolean =>
  a?.regionId === b?.regionId && (a?.side ?? null) === (b?.side ?? null);

/** Une sélection sans côté désigne les deux côtés. */
export const zoneMatches = (z: Zone, s: AnatomySelection | null): boolean =>
  Boolean(s) && z.regionId === s!.regionId && (!s!.side || !z.side || z.side === s!.side);

export function selectionBox(zones: Zone[], s: AnatomySelection): Box | null {
  const hit = zones.filter((z) => zoneMatches(z, s));
  if (hit.length === 0) return null;
  const axis = (f: (z: Zone, i: number) => number, pick: (...n: number[]) => number): Vec3 => [
    pick(...hit.map((z) => f(z, 0))),
    pick(...hit.map((z) => f(z, 1))),
    pick(...hit.map((z) => f(z, 2))),
  ];
  return {
    min: axis((z, i) => z.center[i] - z.radius[i], Math.min),
    max: axis((z, i) => z.center[i] + z.radius[i], Math.max),
  };
}
