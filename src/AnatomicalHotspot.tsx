// SPDX-License-Identifier: CC-BY-SA-4.0
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Zone } from "./regions";

const dir = new THREE.Vector3();
const toCamera = new THREE.Vector3();

/**
 * Repère discret d'une région, toujours face à la caméra et de taille constante à l'écran. Il
 * s'efface quand la région passe derrière le corps. Décoratif : la sélection au clavier et au
 * lecteur d'écran passe par la liste des régions.
 */
export function AnatomicalHotspot({
  zone,
  accent,
  emphasis,
  muted,
}: {
  zone: Zone;
  accent: string;
  /** Région survolée ou sélectionnée. */
  emphasis: boolean;
  /** Une autre région est sélectionnée : le repère s'efface. */
  muted: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const ring = useRef<THREE.MeshBasicMaterial>(null);
  const dot = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(({ camera, size }) => {
    const g = group.current;
    if (!g || !ring.current || !dot.current) return;
    g.quaternion.copy(camera.quaternion);
    const distance = camera.position.distanceTo(g.position);
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 30;
    const pixel = (2 * distance * Math.tan((fov * Math.PI) / 360)) / size.height;
    g.scale.setScalar(pixel * (emphasis ? 9 : 6.5));
    // Le repère regarde vers l'extérieur du corps : visible s'il fait face à la caméra.
    dir.set(zone.marker[0] - zone.center[0], 0, zone.marker[2] - zone.center[2]).normalize();
    toCamera.copy(camera.position).sub(g.position).setY(0).normalize();
    const facing = THREE.MathUtils.smoothstep(dir.dot(toCamera), -0.15, 0.35);
    const visible = facing * (muted && !emphasis ? 0 : 1);
    g.visible = visible > 0.01;
    ring.current.opacity = visible * (emphasis ? 0.95 : 0.7);
    dot.current.opacity = visible;
  });

  return (
    <group ref={group} position={zone.marker} renderOrder={10}>
      <mesh raycast={() => null} renderOrder={10}>
        <ringGeometry args={[0.72, 1, 28]} />
        <meshBasicMaterial
          ref={ring}
          color="#ffffff"
          transparent
          depthTest={false}
          toneMapped={false}
        />
      </mesh>
      <mesh raycast={() => null} renderOrder={11}>
        <circleGeometry args={[0.72, 24]} />
        <meshBasicMaterial
          ref={dot}
          color={accent}
          transparent
          depthTest={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
