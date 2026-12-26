// SPDX-License-Identifier: CC-BY-SA-4.0
/**
 * Types du visualiseur anatomique. Repère du modèle : x = côté gauche du patient, y = haut,
 * z = face antérieure, en mètres. Aucune dépendance à three.js.
 */
export type Vec3 = [number, number, number];

/** Côté anatomique du patient (et non de l'écran). */
export type AnatomySide = "gauche" | "droit";
export type AnatomyView = "anterior" | "posterior" | "left" | "right";
export type AnatomyLayerId = "muscles" | "squelette" | "articulations";

export type AnatomyRegion = {
  id: string;
  label: string;
  /** Région paire : les deux côtés sont sélectionnables séparément. */
  bilateral: boolean;
  /** Libellés accordés pour chaque côté (« Genou droit », « Épaule droite »). */
  sideLabels?: Record<AnatomySide, string>;
  /** Centre et demi-axes de la zone, donnés pour le côté droit et inversés pour le gauche. */
  center: Vec3;
  radius: Vec3;
  /** Point de repère affiché à la surface du corps (côté droit). */
  marker: Vec3;
  /** Direction depuis laquelle la caméra regarde la région (côté droit). */
  cameraDirection: Vec3;
  /** Marge de cadrage : 1 = la région remplit le champ. */
  framing: number;
};

export type AnatomySelection = { regionId: string; side: AnatomySide | null };
export type Box = { min: Vec3; max: Vec3 };
export type CameraPose = { position: Vec3; target: Vec3 };

export type SystemId = "neurologie" | "respiration" | "cardiologie" | "musculosquelettique";
