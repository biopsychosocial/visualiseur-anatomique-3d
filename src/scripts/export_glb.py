# SPDX-License-Identifier: CC-BY-SA-4.0
"""
Produit les fichiers GLB du visualiseur à partir de l'atlas Z-Anatomy (Startup.blend).

  blender -b --factory-startup --disable-autoexec Startup.blend -P export_glb.py -- <dossier> [systeme…]

Le modèle d'origine n'est pas redessiné : les structures sont choisies par leur nom, allégées,
colorées et réunies par groupe (un mesh = un groupe). Sont exclus : fascias qui recouvrent les
muscles, oreille interne et reins (références non commerciales), régions cutanées génitales.
Les repères des régions sont mesurés sur les structures osseuses et écrits dans reperes.json.
"""
import bpy, bmesh, sys, re, json, os, colorsys, zlib
import numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
OUT = args[0]
WANTED = set(args[1:]) or {"musculo", "neuro", "respi", "cardio"}
os.makedirs(OUT, exist_ok=True)

paths = {}
def walk(col, path):
    for o in col.objects:
        paths.setdefault(o.name, path)
    for c in col.children:
        walk(c, path + [c.name])
walk(bpy.context.scene.collection, [])

def is_main(n):
    return bool(re.search(r"\.[lr]$", n)) or not re.search(r"\.[a-z0-9]+$", n)

def objs(system, include=None, exclude=None, mats=None, nomats=None):
    out = []
    for n, p in paths.items():
        o = bpy.data.objects[n]
        if o.type not in ("MESH", "CURVE") or not p or not p[0].startswith(system) or not is_main(n):
            continue
        m = [s.material.name for s in o.material_slots if s.material]
        if not m or m[0] == "Text":
            continue
        if include and not re.search(include, n): continue
        if exclude and re.search(exclude, n): continue
        if mats and not any(re.search(mats, x) for x in m): continue
        if nomats and any(re.search(nomats, x) for x in m): continue
        out.append(o)
    return out

def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

IVORY, CARTIL, TENDON, MUSCLE, LIG = map(srgb, ("#EADFC8", "#C9D6DA", "#EFE8DA", "#CF7F78", "#E8DAC0"))
def base_colour(o, mat):
    if mat in ("Tendon",): return TENDON
    if mat in ("Cartilage",): return CARTIL
    if mat in ("Ligament", "Articular capsule", "Fascia"): return LIG
    return MUSCLE

def muscle_colour(o, mat):
    if mat == "Tendon": return TENDON
    if mat in ("Ligament", "Fascia", "Articular capsule"): return LIG
    if mat == "Cartilage": return CARTIL
    # Nuance par muscle, identique à gauche et à droite : les chefs restent lisibles.
    k = (zlib.crc32(re.sub(r"\.[lr]$", "", o.name).encode()) % 1000) / 1000 - 0.5
    return [max(0, min(1, c * (1 + 0.5 * k) + d * k)) for c, d in zip(MUSCLE, (0.03, 0.025, 0.02))]

def const(hexa):
    c = srgb(hexa)
    return lambda o, mat: c

def bone_colour(o, mat):
    return CARTIL if mat == "Cartilage" and "artilage" in o.name else IVORY

def nerve_colour(o, mat):
    if mat == "Cerebellum": return srgb("#E0A94E")
    if o.name.startswith(("Midbrain", "Pons", "Medulla")) or mat == "Brain": return srgb("#D08A2E")
    if "lobe" in mat or mat in ("Insula", "Interlobar sulci"): return srgb("#F2CF8E")
    return srgb("#EAB308")

def prepare(objects, bare=False):
    """Réglages d'allègement appliqués d'un bloc : la scène n'est évaluée qu'une fois par groupe."""
    for o in objects:
        if o.type == "CURVE":
            o.data.resolution_u = min(o.data.resolution_u, 3)
            o.data.bevel_resolution = min(o.data.bevel_resolution, 1)
        for m in o.modifiers:
            if m.type == "SUBSURF": m.levels = min(m.levels, 1)
            if bare and m.type == "SOLIDIFY": m.show_viewport = False
    # Scène réduite aux structures utiles (les objets d'accroche restent évalués par dépendance).
    sc = bpy.data.scenes.new("evaluation")
    for o in objects: sc.collection.objects.link(o)
    bpy.context.window.scene = sc
    return sc

def evaluate_all(objects, cap, bare=False):
    prepare(objects, bare)
    dg = bpy.context.evaluated_depsgraph_get()
    raw = []
    for o in objects:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        me.transform(o.matrix_world)
        if o.matrix_world.determinant() < 0: me.flip_normals()
        raw.append(me)
    heavy = bpy.data.scenes.new("allegement"); tmp = {}
    for i, me in enumerate(raw):
        tris = sum(len(p.vertices) - 2 for p in me.polygons)
        if tris > cap:
            t = bpy.data.objects.new("tmp", me); heavy.collection.objects.link(t)
            t.modifiers.new("d", "DECIMATE").ratio = cap / tris
            tmp[i] = t
    if tmp:
        bpy.context.window.scene = heavy; dg2 = bpy.context.evaluated_depsgraph_get()
        for i, t in tmp.items(): raw[i] = bpy.data.meshes.new_from_object(t.evaluated_get(dg2))
    return raw

def merge(name, objects, colour, cap, rough=0.55, weld=False):
    V, F, C, off = [], [], [], 0
    for o, me in zip(objects, evaluate_all(objects, cap, weld)):
        if not me.polygons: continue
        mats = [m.name if m else "" for m in me.materials] or [""]
        v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", v)
        V.append(v.reshape(-1, 3))
        for p in me.polygons:
            c = colour(o, mats[min(p.material_index, len(mats) - 1)])
            F.append([i + off for i in p.vertices]); C.extend([(*c, 1.0)] * len(p.vertices))
        off += len(me.vertices); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.concatenate(V).tolist(), [], F); me.update()
    a = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    a.data.foreach_set("color", np.array(C, dtype=np.float32).ravel())
    if weld:
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0012); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    vc = mat.node_tree.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Col"
    mat.node_tree.links.new(vc.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    print("GROUPE", name, len(objects), "structures", sum(len(p.vertices) - 2 for p in me.polygons), "triangles", flush=True)
    return ob

def export(fname, obs):
    sc = bpy.data.scenes.new(fname)
    for o in obs: sc.collection.objects.link(o)
    bpy.context.window.scene = sc
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, fname + ".glb"), export_format="GLB", use_active_scene=True,
        export_yup=True, export_apply=False, export_animations=False, export_vertex_color="MATERIAL",
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14, export_draco_normal_quantization=8, export_draco_color_quantization=8,
        export_copyright="Z-Anatomy (CC BY-SA 4.0), derive de BodyParts3D, The Database Center for Life Science (CC BY 4.0). Modifie pour Biopsychosocial.")
    print("FICHIER", fname, os.path.getsize(os.path.join(OUT, fname + ".glb")) // 1024, "Ko", flush=True)
    bpy.context.window.scene = MAIN

MAIN = bpy.context.scene

def bounds(names):
    pts = []
    for n in names:
        o = bpy.data.objects[n]
        pts += [o.matrix_world @ v.co for v in o.data.vertices]
    a = np.array([[p.x, p.z, -p.y] for p in pts])  # repère glTF : x gauche, y haut, z avant
    return a.min(0), a.max(0)

if "musculo" in WANTED:
    B = lambda pat: [n for n in paths if re.search(pat, n) and is_main(n) and paths[n] and paths[n][0][0] in "13" and bpy.data.objects[n].type == "MESH"]
    spec = {
        "atm": B(r"^Articular disc of temporomandibular joint\.r$"),
        "rachis-cervical": B(r"^(Vertebra C\d|Atlas \(C1\)|Axis \(C2\))$"),
        "thorax": B(r"^(Vertebra T\d+|.* rib\.[lr]|Body of sternum|Manubrium of sternum)$"),
        "rachis-lombaire": B(r"^Vertebra L\d$"),
        "epaule": B(r"^Articular capsule of glenohumeral joint\.r$"),
        "coude": B(r"^Articular capsule of elbow joint\.r$"),
        "main-poignet": B(r"^(.*of hand\.r|.* metacarpal bone\.r|(Lunate|Scaphoid|Triquetrum) bone\.r)$"),
        "hanche": B(r"^Acetabular labrum\.r$"),
        "genou": B(r"^(Patella|Medial meniscus|Lateral meniscus)\.r$"),
        "cheville": B(r"^Talus\.r$"),
        "pied": B(r"^(.* metatarsal bone\.r|.*finger of foot\.r|(Navicular|Cuboid) bone\.r|Calcaneus\.r)$"),
    }
    rep = {}
    for k, names in spec.items():
        lo, hi = bounds([n for n in names if n.endswith(".r") or not re.search(r"\.[lr]$", n) or k == "thorax"])
        rep[k] = dict(centre=((lo + hi) / 2).round(4).tolist(), demi=((hi - lo) / 2).round(4).tolist())
    json.dump(rep, open(os.path.join(OUT, "reperes.json"), "w"), indent=1)

BONES_X = r"^(Malleus|Incus|Stapes|Sinus of|.*cells of ethmoid)"
SHEATH = r"(?i)tendon sheath|synovial sheath|fibrous sheath"
def body_bones(cap): return merge("os", objs("1", exclude=BONES_X), bone_colour, cap, 0.5)
def skin():
    # Régions superficielles, sans la région uro-génitale : silhouette neutre.
    return merge("silhouette", objs("9", exclude=r"(?i)^(Urogenital|Anal|penis|scrot|glans|shaft|pubic|raphe|root of penis|body of penis|perine)", mats="Skin"), const("#D9DEE8"), 2000, 0.8, weld=True)

if "musculo" in WANTED:
    eyes = objs("7", include=r"^(Sclera|Iris)\.")
    export("musculo", [
        body_bones(1500),
        merge("muscles", objs("4", exclude=SHEATH + r"|^Platysma", nomats=r"Fascia|Bursa|Articular capsule"), muscle_colour, 900, 0.52),
        merge("yeux", eyes, lambda o, m: srgb("#5B6B75") if o.name.startswith("Iris") else srgb("#F4F1EC"), 500, 0.3),
        merge("articulations", objs("3", nomats=r"Suture|Fat|Bone|Articular capsule") , lambda o, m: srgb("#9FC4CF") if m == "Cartilage" else srgb("#DCC48F"), 700, 0.5),
    ])
if "neuro" in WANTED:
    brain = objs("7", mats=r" lobe|Insula|Interlobar|Cerebellum|^Brain$", exclude=r"fasciculus|Corpus callosum")
    cord = objs("7", include=r"^(Spinal dura|Cauda equina|Spinal ganglion)")
    nerves = objs("7", mats=r"^(Nerve|Bone-4)", exclude=r"(?i)cochlear|vestibul|Stria|Optic (tract|chiasm)|ganglion|Cauda")
    export("neuro", [skin(), merge("encephale", brain, nerve_colour, 1600, 0.6),
                     merge("moelle", cord, const("#E8B339"), 9000, 0.6), merge("nerfs", nerves, const("#EAB308"), 700, 0.6)])
if "respi" in WANTED:
    tree = objs("8", mats=r"^Bronchi")
    lungs = objs("8", mats=r"^Lung")
    dia = objs("4", include=r"^Diaphragm$")
    lar = objs("1", include=r"^(Thyroid|Cricoid) cartilage")
    export("respi", [skin(), merge("voies", tree + lar, const("#0EA5E9"), 5000, 0.5),
                     merge("poumons", lungs, const("#7CC8EE"), 6000, 0.6), merge("diaphragme", dia, const("#C77B74"), 9000, 0.6)])
if "cardio" in WANTED:
    heart = objs("5", include=r"^((Right|Left) (atrium|ventricle)|Pulmonary trunk)$")
    red = objs("5", mats=r"^(Artery|Pulmonary vein)$", exclude=r"Anterior communicating")
    blue = objs("5", mats=r"^(Vein|Pulmonary artery)$", exclude=r"Basilar|Cavernous|Pulmonary trunk")
    export("cardio", [skin(), merge("coeur", heart, const("#B93A36"), 6000, 0.45),
                      merge("arteres", red, const("#DC2626"), 450, 0.45), merge("veines", blue, const("#3B62C4"), 450, 0.45)])
