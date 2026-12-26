# Visualiseur anatomique 3D

Corps humain interactif pour React (three.js, @react-three/fiber, @react-three/drei) :

- `AnatomicalViewer3D` : corps musculosquelettique, couches, vues, survol et sélection de régions ;
- `SystemFigures` : figurines des grands systèmes, dessinées dans un seul canevas WebGL ;
- `regions.ts` : régions définies dans l'espace (centre, demi-axes, repère, caméra) ;
- `scripts/export_glb.py` : production des GLB depuis l'atlas Z-Anatomy, avec Blender.

Le dossier ne dépend d'aucun code de la plateforme qui l'utilise. Les classes CSS suivent les
jetons Tailwind usuels (`primary`, `muted-foreground`, `background`…).

Les fichiers GLB et le décodeur Draco sont servis depuis `/anatomie/`.

Support pédagogique : il ne constitue pas un dispositif médical, et l'anatomie représentée doit
être validée par un professionnel avant un usage d'enseignement.

Licence : CC BY-SA 4.0, voir `LICENSE.md`.
