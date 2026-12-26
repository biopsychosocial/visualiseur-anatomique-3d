// SPDX-License-Identifier: CC-BY-SA-4.0
/** Attribution exigée par les licences des modèles : à laisser visible près de chaque rendu. */
export const MODEL_CREDITS = [
  { label: "Z-Anatomy", href: "https://www.z-anatomy.com/" },
  { label: "BodyParts3D, © DBCLS", href: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/" },
] as const;
export const MODEL_LICENSE = {
  label: "CC BY-SA 4.0",
  href: "https://creativecommons.org/licenses/by-sa/4.0/deed.fr",
} as const;

/** Dépôt public du visualiseur et des modèles modifiés. */
export const MODEL_SOURCE = {
  label: "code source",
  href: "https://github.com/biopsychosocial/visualiseur-anatomique-3d",
} as const;

export const DRACO_PATH = "/anatomie/draco/";
export const MUSCULO_URL = "/anatomie/musculo.glb";
