# SPDX-License-Identifier: CC-BY-SA-4.0
"""Images fixes des quatre systemes, rendues a partir des memes GLB (fond transparent).

  blender -b -P render_posters.py -- <dossier des glb> <dossier de sortie>
"""
import bpy, math, sys, os
SRC, OUT = sys.argv[sys.argv.index("--") + 1:][:2]
FILES = {"neurologie": ("neuro", (0.92, 0.70, 0.03)), "respiration": ("respi", (0.05, 0.65, 0.91)),
         "cardiologie": ("cardio", (0.86, 0.15, 0.15)), "musculosquelettique": ("musculo", (0.49, 0.23, 0.93))}
for name, (f, accent) in FILES.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, f + ".glb"))
    for o in bpy.data.objects:
        if o.name == "articulations": o.hide_render = True
        if o.name in ("silhouette", "poumons"):
            m = o.data.materials[0]; nt = m.node_tree
            b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
            if o.name == "poumons": b.inputs["Alpha"].default_value = 0.65; continue
            lw = nt.nodes.new("ShaderNodeLayerWeight"); lw.inputs[0].default_value = 0.35
            mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[3].default_value = 0.05; mr.inputs[4].default_value = 0.5
            nt.links.new(lw.outputs[1], mr.inputs[0]); nt.links.new(mr.outputs[0], b.inputs["Alpha"])
            for l in list(b.inputs["Base Color"].links): nt.links.remove(l)
            b.inputs["Base Color"].default_value = (*[0.35 * a + 0.65 * c for a, c in zip(accent, (0.6, 0.62, 0.74))], 1)
    s = bpy.context.scene; w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 0.8
    l = bpy.data.objects.new("l", bpy.data.lights.new("l", "SUN")); l.data.energy = 2.6; l.rotation_euler = (0.8, 0.3, 0.4); s.collection.objects.link(l)
    c = bpy.data.objects.new("c", bpy.data.cameras.new("c")); s.collection.objects.link(c); s.camera = c
    c.data.type = "ORTHO"; c.data.ortho_scale = 1.84; c.location = (0, -6, 0.86); c.rotation_euler = (math.pi / 2, 0, 0)
    s.render.engine = "CYCLES"; s.cycles.samples = 48; s.cycles.transparent_max_bounces = 16; s.render.film_transparent = True
    s.render.resolution_x = 440; s.render.resolution_y = 800; s.view_settings.view_transform = "Standard"
    s.render.image_settings.file_format = "PNG"; s.render.image_settings.color_mode = "RGBA"
    s.render.filepath = os.path.join(OUT, name + ".png"); bpy.ops.render.render(write_still=True)
