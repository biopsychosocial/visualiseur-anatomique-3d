// SPDX-License-Identifier: CC-BY-SA-4.0
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { CameraControls } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  boxSize,
  distanceLimits,
  expandBox,
  framePose,
  regionDirection,
  viewDirection,
} from "./math";
import { selectionBox, type Zone } from "./regions";
import type { AnatomyRegion, AnatomySelection, AnatomyView, Box, CameraPose, Vec3 } from "./types";

export type AnatomyCameraApi = {
  setView: (view: AnatomyView) => void;
  zoom: (direction: 1 | -1) => void;
  reset: () => void;
};

/** `smoothTime` ≈ quart de la durée perçue : 0,17 s ≈ 700 ms (zoom), 0,15 s ≈ 600 ms (vues). */
const ZOOM_SMOOTH = 0.17;
const VIEW_SMOOTH = 0.15;
const ENTRY_SMOOTH = 0.28;
export const FOV = 28;
const FULL_BODY_FRAMING = 1;

/** Rotation libre, zoom limité, vues prédéfinies et zoom vers la région choisie. */
export const AnatomyCameraControls = forwardRef<
  AnatomyCameraApi,
  {
    box: Box | null;
    regions: AnatomyRegion[];
    zones: Zone[];
    /** Région vers laquelle zoomer ; null = corps entier. */
    focus: AnatomySelection | null;
    reducedMotion: boolean;
    /** Rotation d'entrée d'environ une seconde, à la première ouverture seulement. */
    animateEntry: boolean;
    /** Au doigt, la page défile tant que la rotation n'a pas été activée. */
    touchRotate: boolean;
    onReady: () => void;
  }
>(function AnatomyCameraControls(
  { box, regions, zones, focus, reducedMotion, animateEntry, touchRotate, onReady },
  ref,
) {
  const controls = useRef<CameraControls>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const element = useThree((s) => s.gl.domElement);
  const size = useThree((s) => s.size);
  const aspect = size.width / Math.max(size.height, 1);
  const initialised = useRef(false);

  const go = (pose: CameraPose, smooth: number) => {
    const c = controls.current;
    if (!c) return;
    c.smoothTime = smooth;
    void c.setLookAt(...pose.position, ...pose.target, !reducedMotion);
  };

  const poseFor = (selection: AnatomySelection | null, direction: Vec3 | null) => {
    if (!box) return null;
    const region = selection ? regions.find((r) => r.id === selection.regionId) : undefined;
    const regionBox = selection ? selectionBox(zones, selection) : null;
    const zoomed = region && regionBox;
    return framePose(
      zoomed ? regionBox : box,
      direction ?? (zoomed ? regionDirection(region, selection!.side) : viewDirection("anterior")),
      {
        fovDeg: FOV,
        aspect,
        framing: zoomed ? region.framing : FULL_BODY_FRAMING,
        up: [0, 1, 0],
      },
    );
  };

  useEffect(() => {
    const c = controls.current;
    if (!box || !c || initialised.current) return;
    initialised.current = true;
    const height = Math.max(...boxSize(box));
    camera.fov = FOV;
    camera.near = height / 500;
    camera.far = height * 40;
    camera.updateProjectionMatrix();
    const limits = distanceLimits(box);
    c.minDistance = limits.min;
    c.maxDistance = limits.max;
    const bounds = expandBox(box, 0.15);
    c.setBoundary(
      new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max)),
    );
    c.dollyToCursor = true;
    const target = poseFor(focus, null);
    if (target) {
      if (!focus && animateEntry && !reducedMotion) {
        const from = poseFor(null, [-0.75, 0.12, 0.75]);
        if (from) void c.setLookAt(...from.position, ...from.target, false);
        go(target, ENTRY_SMOOTH);
      } else void c.setLookAt(...target.position, ...target.target, false);
    }
    onReady();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box]);

  const focusKey = focus ? `${focus.regionId}|${focus.side ?? ""}` : "";
  const lastKey = useRef(focusKey);
  useEffect(() => {
    if (!initialised.current || lastKey.current === focusKey) return;
    lastKey.current = focusKey;
    const pose = poseFor(focus, null);
    if (pose) go(pose, ZOOM_SMOOTH);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  // Zone redimensionnée (panneau ouvert, écran tourné) : recadrer.
  const lastAspect = useRef(aspect);
  useEffect(() => {
    const ratio = aspect / lastAspect.current;
    if (ratio > 0.87 && ratio < 1.15) return;
    lastAspect.current = aspect;
    if (!initialised.current) return;
    const pose = poseFor(focus, null);
    if (pose) go(pose, ZOOM_SMOOTH);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspect]);

  // Tactile : le défilement vertical de la page reste au navigateur.
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const { ACTION } = c.constructor as unknown as { ACTION: Record<string, number> };
    c.touches.one = (touchRotate ? ACTION.TOUCH_ROTATE : ACTION.NONE) as typeof c.touches.one;
    c.touches.two = (touchRotate ? ACTION.TOUCH_DOLLY_TRUCK : ACTION.NONE) as typeof c.touches.two;
    element.style.touchAction = touchRotate ? "none" : "pan-y pinch-zoom";
  }, [touchRotate, element]);

  useImperativeHandle(ref, () => ({
    setView: (view) => {
      const pose = poseFor(focus, viewDirection(view));
      if (pose) go(pose, VIEW_SMOOTH);
    },
    zoom: (direction) => {
      const c = controls.current;
      if (!c) return;
      c.smoothTime = VIEW_SMOOTH;
      void c.dolly(c.distance * 0.22 * direction, !reducedMotion);
    },
    reset: () => {
      const pose = poseFor(null, null);
      if (pose) go(pose, ZOOM_SMOOTH);
    },
  }));

  return (
    <CameraControls ref={controls} domElement={element} makeDefault draggingSmoothTime={0.08} />
  );
});
