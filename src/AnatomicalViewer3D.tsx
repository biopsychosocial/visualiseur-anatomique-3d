// SPDX-License-Identifier: CC-BY-SA-4.0
import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  BicepsFlexed,
  Bone,
  CircleDot,
  Hand,
  Minus,
  Plus,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";
import { AnatomicalHotspot } from "./AnatomicalHotspot";
import { AnatomicalModel, type AnatomicalModelInfo } from "./AnatomicalModel";
import { AnatomyCameraControls, FOV, type AnatomyCameraApi } from "./AnatomyCameraControls";
import { ModelCredit } from "./ModelCredit";
import { buildZones, sameSelection, zoneMatches, type Zone } from "./regions";
import type { AnatomyLayerId, AnatomyRegion, AnatomySelection, AnatomyView, Box } from "./types";

const VIEWS: { id: AnatomyView; label: string }[] = [
  { id: "anterior", label: "Face" },
  { id: "posterior", label: "Dos" },
  { id: "left", label: "Gauche" },
  { id: "right", label: "Droite" },
];
const LAYERS: Record<AnatomyLayerId, { label: string; Icon: LucideIcon }> = {
  muscles: { label: "Muscles", Icon: BicepsFlexed },
  squelette: { label: "Squelette", Icon: Bone },
  articulations: { label: "Articulations", Icon: CircleDot },
};

/** Un fichier illisible bascule sur la navigation alternative de la page. */
class ModelBoundary extends Component<{ onError: () => void; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Position dans la fenêtre (pixels) du repère de la région survolée ou choisie (ligne vers son raccourci). */
function AnchorTracker({
  zone,
  onAnchor,
}: {
  zone: Zone | null;
  onAnchor: (point: { x: number; y: number } | null) => void;
}) {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, gl }) => {
    if (!zone) return;
    const r = gl.domElement.getBoundingClientRect();
    v.set(...zone.marker).project(camera);
    onAnchor({
      x: r.left + ((v.x + 1) / 2) * r.width,
      y: r.top + ((1 - v.y) / 2) * r.height,
    });
  });
  useEffect(() => {
    if (!zone) onAnchor(null);
  }, [zone, onAnchor]);
  return null;
}

export type AnatomicalViewer3DProps = {
  url: string;
  regions: AnatomyRegion[];
  /** Couches proposées (toutes par défaut) ; avec une seule, aucun bouton n'est affiché. */
  layers?: readonly AnatomyLayerId[];
  /** Régions sélectionnées ; la caméra zoome sur `focus`. */
  active: AnatomySelection[];
  focus: AnatomySelection | null;
  hovered: AnatomySelection | null;
  onHover: (selection: AnatomySelection | null) => void;
  onSelect: (selection: AnatomySelection) => void;
  onReset: () => void;
  labelFor: (selection: AnatomySelection) => string;
  /** Seconde ligne de l'infobulle. */
  hint?: string;
  accent?: string;
  reducedMotion?: boolean;
  animateEntry?: boolean;
  onFailure: () => void;
  onAnchor?: (point: { x: number; y: number } | null) => void;
  className?: string;
};

const noAnchor = () => {};
const chip =
  "rounded-lg px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary min-h-9 pointer-coarse:min-h-11";

/** Corps humain interactif : rotation, zoom, couches, survol et sélection des régions. */
export default function AnatomicalViewer3D({
  url,
  regions,
  layers,
  active,
  focus,
  hovered,
  onHover,
  onSelect,
  onReset,
  labelFor,
  hint,
  accent = "#7C3AED",
  reducedMotion = false,
  animateEntry = true,
  onFailure,
  onAnchor = noAnchor,
  className = "",
}: AnatomicalViewer3DProps) {
  const camera = useRef<AnatomyCameraApi>(null);
  const [info, setInfo] = useState<AnatomicalModelInfo | null>(null);
  const [ready, setReady] = useState(false);
  const [layer, setLayer] = useState<AnatomyLayerId>(layers?.[0] ?? "muscles");
  // Un modèle sans la couche demandée garde les siennes.
  const offered = useMemo(() => {
    const all = info?.layers ?? [];
    const kept = layers ? all.filter((l) => layers.includes(l)) : all;
    return kept.length > 0 ? kept : all;
  }, [info, layers]);
  const [tip, setTip] = useState<{ label: string; x: number; y: number } | null>(null);
  const [touchRotate, setTouchRotate] = useState(false);
  const [coarse] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches,
  );
  const zones = useMemo(() => buildZones(regions), [regions]);

  const onLoaded = useCallback((next: AnatomicalModelInfo) => {
    setInfo(next);
    setLayer((l) => (next.layers.includes(l) ? l : (next.layers[0] ?? l)));
  }, []);
  // Cadrage centré sur l'axe du corps, même si une structure dépasse d'un seul côté.
  const box = useMemo<Box | null>(() => {
    if (!info) return null;
    const { min, max } = info.box;
    const half = Math.max(-min.x, max.x);
    return { min: [-half, min.y, min.z], max: [half, max.y, max.z] };
  }, [info]);

  const lastHover = useRef<AnatomySelection | null>(null);
  const handleHover = (s: AnatomySelection | null, x: number, y: number) => {
    setTip(s ? { label: labelFor(s), x, y } : null);
    if (sameSelection(lastHover.current, s)) return;
    lastHover.current = s;
    onHover(s);
  };

  const pointed = hovered ?? focus;
  const anchorZone = useMemo(
    () => (pointed ? (zones.find((z) => zoneMatches(z, pointed)) ?? null) : null),
    [pointed, zones],
  );
  const isActive = (z: Zone) => active.some((s) => zoneMatches(z, s));

  return (
    <div className={`flex h-full w-full flex-col items-center gap-1.5 ${className}`}>
      <div className="relative min-h-0 w-full flex-1">
        <div
          className="absolute inset-0"
          style={{
            cursor: tip ? "pointer" : undefined,
            opacity: ready ? 1 : 0,
            transition: reducedMotion ? undefined : "opacity 700ms ease-out",
          }}
          aria-hidden
        >
          <ModelBoundary onError={onFailure}>
            <Canvas
              frameloop="demand"
              dpr={coarse ? [1, 1.5] : [1, 2]}
              gl={{ antialias: true, alpha: true, toneMapping: THREE.NeutralToneMapping }}
              camera={{ fov: FOV, near: 0.01, far: 100, position: [0, 0.9, 4.5] }}
              onCreated={({ gl }) => {
                gl.domElement.addEventListener("webglcontextlost", (e) => {
                  e.preventDefault();
                  onFailure();
                });
              }}
            >
              <hemisphereLight args={["#ffffff", "#d9d4ea", 1.15]} />
              <directionalLight position={[2.5, 4, 5]} intensity={1.7} />
              <directionalLight position={[-4, 2, 1.5]} intensity={0.55} color="#efe9ff" />
              <directionalLight position={[1.5, 3, -5]} intensity={1.5} />
              <Suspense fallback={null}>
                <AnatomicalModel
                  url={url}
                  zones={zones}
                  layer={layer}
                  hovered={hovered}
                  active={active}
                  accent={accent}
                  reducedMotion={reducedMotion}
                  onLoaded={onLoaded}
                  onHover={handleHover}
                  onSelect={onSelect}
                />
              </Suspense>
              {ready &&
                zones.map((z) => (
                  <AnatomicalHotspot
                    key={`${z.regionId}|${z.side}`}
                    zone={z}
                    accent={accent}
                    emphasis={zoneMatches(z, hovered) || isActive(z)}
                    muted={Boolean(focus)}
                  />
                ))}
              <AnchorTracker zone={anchorZone} onAnchor={onAnchor} />
              <AnatomyCameraControls
                ref={camera}
                box={box}
                regions={regions}
                zones={zones}
                focus={focus}
                reducedMotion={reducedMotion}
                animateEntry={animateEntry}
                touchRotate={touchRotate}
                onReady={() => setReady(true)}
              />
            </Canvas>
          </ModelBoundary>
        </div>

        {!ready && (
          <div
            className="absolute inset-0 grid place-items-center text-xs text-muted-foreground"
            role="status"
          >
            Chargement du modèle anatomique…
          </div>
        )}

        {ready && offered.length > 1 && (
          <div
            role="group"
            aria-label="Couche anatomique"
            className="absolute left-2 top-0 z-10 flex flex-col gap-1.5"
          >
            {offered.map((l) => {
              const { label, Icon } = LAYERS[l];
              const on = layer === l;
              return (
                <button
                  key={l}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setLayer(l)}
                  className={`${chip} inline-flex items-center gap-2 border pr-3 ${
                    on
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "border-border/70 bg-background/90 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </button>
              );
            })}
          </div>
        )}

        {tip && !coarse && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-border/70 bg-background/95 px-3 py-2 shadow-md"
            style={{ left: tip.x + 14, top: tip.y + 14 }}
          >
            <p className="text-sm font-semibold text-foreground">{tip.label}</p>
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
          </div>
        )}
      </div>
      <div className="min-h-10 shrink-0">
        {ready && (
          <div className="flex justify-center">
            <div className="flex max-w-full flex-wrap items-center justify-center gap-0.5 rounded-xl border border-border/70 bg-background/90 p-0.5 shadow-sm">
              <div className="flex">
                {VIEWS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-label={`Vue : ${v.label}`}
                    onClick={() => camera.current?.setView(v.id)}
                    className={`${chip} text-muted-foreground hover:text-foreground`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              <div className="flex">
                {coarse && (
                  <button
                    type="button"
                    aria-pressed={touchRotate}
                    aria-label="Tourner le modèle au doigt"
                    onClick={() => setTouchRotate((v) => !v)}
                    className={`${chip} pointer-coarse:min-w-11 ${touchRotate ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}
                  >
                    <Hand className="size-4" aria-hidden />
                  </button>
                )}
                {(
                  [
                    ["Zoom avant", Plus, () => camera.current?.zoom(1)],
                    ["Zoom arrière", Minus, () => camera.current?.zoom(-1)],
                    [
                      "Réinitialiser la vue",
                      RotateCcw,
                      () => {
                        onReset();
                        camera.current?.reset();
                      },
                    ],
                  ] as const
                ).map(([label, Icon, action]) => (
                  <button
                    key={label}
                    type="button"
                    aria-label={label}
                    title={label}
                    onClick={action}
                    className={`${chip} pointer-coarse:min-w-11 text-muted-foreground hover:text-foreground`}
                  >
                    <Icon className="size-4" aria-hidden />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
      <ModelCredit className="shrink-0 px-2 text-center text-[10px] leading-tight text-muted-foreground" />
    </div>
  );
}
