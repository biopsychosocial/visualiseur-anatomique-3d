// SPDX-License-Identifier: CC-BY-SA-4.0
import type * as THREE from "three";
import { DRACO_PATH } from "./credit";

const REQUIRED = ["os", "muscles"];

/**
 * Contrôle d'un GLB de remplacement avant son envoi : groupes attendus, taille humaine en mètres
 * et corps debout. Renvoie la liste des problèmes, vide si le fichier est utilisable.
 */
export async function inspectModel(data: ArrayBuffer): Promise<string[]> {
  const { Box3, Vector3 } = await import("three");
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const { DRACOLoader } = await import("three/examples/jsm/loaders/DRACOLoader.js");
  const draco = new DRACOLoader().setDecoderPath(DRACO_PATH);
  let scene: THREE.Group;
  try {
    scene = (await new GLTFLoader().setDRACOLoader(draco).parseAsync(data, "")).scene;
  } catch {
    return ["Le fichier n'est pas un GLB lisible."];
  } finally {
    draco.dispose();
  }
  const names = new Set<string>();
  scene.traverse((o) => names.add(o.name.replace(/_\d+$/, "")));
  const problems = REQUIRED.filter((n) => !names.has(n)).map(
    (n) => `Le groupe « ${n} » est absent du fichier.`,
  );
  const size = new Box3().setFromObject(scene).getSize(new Vector3());
  if (size.y < 1.4 || size.y > 2.2 || size.y < size.x || size.y < size.z)
    problems.push("Le corps doit être debout (axe Y vers le haut) et mesurer entre 1,4 et 2,2 m.");
  return problems;
}
