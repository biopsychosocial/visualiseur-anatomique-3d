// SPDX-License-Identifier: CC-BY-SA-4.0
import * as THREE from "three";

export type MotionUniforms = { uTime: { value: number }; uPulse: { value: number } };

/** Silhouette translucide : presque transparente de face, dessinée sur les contours. */
export function silhouetteMaterial(accent: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uAccent: { value: new THREE.Color(accent) } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 uAccent; varying vec3 vN; varying vec3 vV;
void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.8);
gl_FragColor = vec4(mix(vec3(0.62, 0.64, 0.74), uAccent, 0.35), 0.07 + 0.5 * f);
#include <colorspace_fragment>
}`,
  });
}

/**
 * Onde lumineuse parcourant une structure à partir d'une origine : influx nerveux depuis
 * l'encéphale, flux artériel depuis le cœur. Illustration pédagogique, sans valeur mesurée.
 */
export function withPulse(
  material: THREE.MeshStandardMaterial,
  u: MotionUniforms,
  origin: THREE.Vector3,
  speed: number,
  color: string,
) {
  const glow = new THREE.Color(color);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u, {
      uOrigin: { value: origin },
      uSpeed: { value: speed },
      uGlow: { value: glow },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec3 uOrigin;\nvarying float vDist;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvDist = distance(position, uOrigin);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uTime;\nuniform float uPulse;\nuniform float uSpeed;\nuniform vec3 uGlow;\nvarying float vDist;",
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
float wave = fract(vDist * 1.6 - uTime * uSpeed);
totalEmissiveRadiance += uGlow * uPulse * exp(-pow((wave - 0.5) * 9.0, 2.0));`,
      );
  };
}

/** Inspiration/expiration lente (≈ 13 cycles par minute), entre 0 et 1. */
export const breathing = (t: number) => 0.5 - 0.5 * Math.cos((t * 2 * Math.PI) / 4.6);

/** Battement cardiaque (≈ 63 par minute), entre 0 et 1. */
export function heartbeat(t: number) {
  const p = (t % 0.95) / 0.95;
  const bump = (at: number, width: number) => Math.exp(-(((p - at) / width) ** 2));
  return bump(0.16, 0.055) + 0.55 * bump(0.38, 0.06);
}
