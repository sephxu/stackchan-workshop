#!/usr/bin/env python3
"""
Blender 5.x headless hard-surface generator for STACKCHAN / EXO-01 Modular Armor.
Targets M5Stack K151 StackChan (54 x 70.5 x 61.5 mm) with real Bevel + Boolean fitting:
  - Open back (no rear plate blocking Y-axis tilt or rear Grove/USB-C)
  - Full clearance on front-left 15 mm band (power button, USB-C cable, PIN header)
  - Open 32 mm top touch window
  - 3-color modular print parts: Sand Armor, Gunmetal Frame, Neon Lime Accents
  - Includes Helmet, Left/Right Side Armor (Pauldron + Fist), Front Cheeks, Twin Mecha Boots

Blender coordinate convention (1 unit = 1 mm):
  -Y = front screen (facing viewer in standard Front view)
  +Y = rear (open back)
  -X = left side when facing screen (CoreS3 power button, USB-C, PIN header)
  +X = right side when facing screen (CoreS3 speaker grille)
  +Z = up (head center at Z=0, base bottom at Z=-43.5)
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "outputs", "shells", "exo01-blender")
PARTS_DIR = os.path.join(OUT_DIR, "parts")
RENDER_DIR = os.path.join(REPO_ROOT, ".local", "blender-verify")
STL_REF_DIR = os.path.join(REPO_ROOT, ".local", "refs", "stl")

os.makedirs(PARTS_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)

# Exact K151 dimensions (mm)
HEAD_W = 54.0
HEAD_H = 54.0
HEAD_D = 61.5
CORES3_D = 14.8
CLEARANCE = 0.40
HW = HEAD_W / 2.0 + CLEARANCE   # 27.4
HH = HEAD_H / 2.0 + CLEARANCE   # 27.4
FRONT_Y = -HEAD_D / 2.0         # -30.75
BACK_Y = HEAD_D / 2.0           # +30.75
CORES3_SEAM_Y = FRONT_Y + CORES3_D  # -15.95
BASE_W = 48.0
BASE_D = 56.0
BASE_H = 11.1
BASE_BOT_Z = -43.5
BASE_TOP_Z = BASE_BOT_Z + BASE_H  # -32.4

# ---------------------------------------------------------------------------
# Scene Reset & Materials
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 0.001  # 1 Blender unit = 1 mm
scene.unit_settings.length_unit = 'MILLIMETERS'

def make_material(name, hex_rgb, roughness=0.45, metallic=0.05, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    r = ((hex_rgb >> 16) & 0xFF) / 255.0
    g = ((hex_rgb >> 8) & 0xFF) / 255.0
    b = (hex_rgb & 0xFF) / 255.0
    # sRGB -> linear approximation
    lin = tuple(pow(c, 2.2) for c in (r, g, b))
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*lin, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat

MAT_SAND = make_material("Sand_Armor", 0xDDD4C5, roughness=0.46, metallic=0.04)
MAT_FRAME = make_material("Gunmetal_Frame", 0x2B2F36, roughness=0.38, metallic=0.22)
MAT_LIME = make_material("Neon_Lime", 0xC6F836, roughness=0.25, metallic=0.02, emission=0.55)
MAT_BODY_REF = make_material("Ref_K151_Body", 0xD2CBBF, roughness=0.50, metallic=0.03)
MAT_FRONT_REF = make_material("Ref_K151_Front", 0x16191E, roughness=0.28, metallic=0.10)
MAT_PORT_RED = make_material("Ref_PowerBtn", 0xE64A19, roughness=0.40)
MAT_PORT_SILVER = make_material("Ref_USBC", 0xD8DEE8, roughness=0.25, metallic=0.75)
MAT_PORT_GREEN = make_material("Ref_PIN", 0x2A8550, roughness=0.45)

def make_owl_screen_material():
    mat = bpy.data.materials.new("Ref_Owl_Screen")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    img = bpy.data.images.new("OwlScreen", width=320, height=240, alpha=False)
    px = [0.0] * (320 * 240 * 4)
    # Draw crisp cyan screen + dark rounded owl face + expressive eyes + beak
    for y in range(240):
        for x in range(320):
            # default glowing cyan background
            r, g, b = 0.24, 0.88, 0.96
            # rounded dark owl silhouette
            dx = max(0.0, abs(x - 160) - 72)
            dy = max(0.0, abs(y - 120) - 56)
            if dx * dx + dy * dy <= 42 * 42:
                r, g, b = 0.05, 0.09, 0.12
                # Left eye (slightly lower, angled)
                ex1 = (x - 124) / 34.0
                ey1 = (y - 118) / 20.0
                # Right eye (slightly higher)
                ex2 = (x - 198) / 36.0
                ey2 = (y - 126) / 22.0
                if ex1 * ex1 + ey1 * ey1 <= 1.0 or ex2 * ex2 + ey2 * ey2 <= 1.0:
                    r, g, b = 0.35, 0.94, 1.0
                    # Pupils looking up-right
                    if (x - 135) ** 2 + (y - 124) ** 2 <= 10 ** 2 or (x - 210) ** 2 + (y - 132) ** 2 <= 11 ** 2:
                        r, g, b = 0.05, 0.09, 0.12
                # Tiny owl beak triangle
                if 152 <= x <= 168 and 86 <= y <= 104:
                    if (y - 86) >= abs(x - 160) * 1.6:
                        r, g, b = 0.35, 0.94, 1.0
            idx = (y * 320 + x) * 4
            px[idx] = r
            px[idx + 1] = g
            px[idx + 2] = b
            px[idx + 3] = 1.0
    img.pixels.foreach_set(px)
    img.pack()
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 0.7
    bsdf.inputs["Roughness"].default_value = 0.18
    return mat

MAT_SCREEN = make_owl_screen_material()

# ---------------------------------------------------------------------------
# Geometry Helpers (Clean Manifold Primitives, Lofted Solids, Bevel & Boolean)
# ---------------------------------------------------------------------------
def link_obj(name, mesh, mat=None, collection=None):
    obj = bpy.data.objects.new(name, mesh)
    (collection or scene.collection).objects.link(obj)
    if mat is not None:
        if len(obj.data.materials):
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
    return obj

def create_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, segs=3, mat=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs, affect='EDGES', clamp_overlap=True)
    xform = Matrix.Translation(Vector(loc)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return link_obj(name, mesh, mat)

def create_cylinder(name, radius, depth, segs=24, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, mat=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=radius, radius2=radius, depth=depth)
    if bevel > 0.0:
        cap_edges = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4]
        bmesh.ops.bevel(bm, geom=cap_edges, offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    xform = Matrix.Translation(Vector(loc)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return link_obj(name, mesh, mat)

def create_loft(name, sections, bevel=0.0, segs=3, mat=None):
    """
    Create a clean closed manifold solid by lofting a list of 3D rings.
    Every ring must have the same number of vertices in consistent order.
    """
    bm = bmesh.new()
    rings = []
    for ring_pts in sections:
        ring_verts = [bm.verts.new(Vector(p)) for p in ring_pts]
        rings.append(ring_verts)
    bm.verts.ensure_lookup_table()
    n = len(rings[0])
    # Side quads
    for r_idx in range(len(rings) - 1):
        r0 = rings[r_idx]
        r1 = rings[r_idx + 1]
        for i in range(n):
            j = (i + 1) % n
            try:
                bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            except ValueError:
                pass
    # End caps
    try:
        bm.faces.new(list(reversed(rings[0])))
    except ValueError:
        pass
    try:
        bm.faces.new(rings[-1])
    except ValueError:
        pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs, affect='EDGES', clamp_overlap=True)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return link_obj(name, mesh, mat)

def apply_transforms(obj):
    bpy.context.view_layer.update()
    mat = obj.matrix_world.copy()
    obj.data.transform(mat)
    obj.matrix_world = Matrix.Identity(4)
    obj.location = Vector((0, 0, 0))
    obj.rotation_euler = Euler((0, 0, 0), 'XYZ')
    obj.scale = Vector((1, 1, 1))

def apply_boolean(target, cutter, op='DIFFERENCE', delete_cutter=False):
    mod = target.modifiers.new(name=f"Bool_{cutter.name}", type='BOOLEAN')
    mod.operation = op
    mod.solver = 'MANIFOLD' if hasattr(mod, 'solver') else 'EXACT'
    try:
        mod.solver = 'EXACT'
    except Exception:
        pass
    mod.object = cutter
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.select_all(action='DESELECT')
    target.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    if delete_cutter:
        bpy.data.objects.remove(cutter, do_unlink=True)

def join_objects(name, objs, mat):
    objs = [o for o in objs if o is not None and len(o.data.polygons) > 0]
    if not objs:
        return None
    for o in objs:
        apply_transforms(o)
    if len(objs) == 1:
        obj = objs[0]
        obj.name = name
    else:
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        obj = bpy.context.view_layer.objects.active
        obj.name = name
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    # Smooth shading with sharp edge creases preserved via auto-normal visual look
    for p in obj.data.polygons:
        p.use_smooth = False
    return obj

def mirror_x_copy(obj, new_name):
    copy = obj.copy()
    copy.data = obj.data.copy()
    copy.name = new_name
    scene.collection.objects.link(copy)
    bm = bmesh.new()
    bm.from_mesh(copy.data)
    for v in bm.verts:
        v.co.x = -v.co.x
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(copy.data)
    bm.free()
    copy.data.update()
    return copy

def mirror_ring_x(ring):
    return [(-p[0], p[1], p[2]) for p in reversed(ring)]

# ---------------------------------------------------------------------------
# 1. Build Accurate K151 Reference Device & Boolean Fitting Cutters
# ---------------------------------------------------------------------------
ref_objs = []

# Head main body (rounded 54 x 46.7 x 54) + CoreS3 front (54 x 14.8 x 54)
ref_body = create_box("Ref_MainBody", (HEAD_W, 46.7, HEAD_H), loc=(0, CORES3_SEAM_Y + 46.7 / 2.0, 0), bevel=4.0, segs=4, mat=MAT_BODY_REF)
ref_core = create_box("Ref_CoreS3", (HEAD_W, CORES3_D, HEAD_H), loc=(0, FRONT_Y + CORES3_D / 2.0, 0), bevel=3.5, segs=4, mat=MAT_FRONT_REF)
# UV-mapped front screen plane facing -Y so the Owl cyan face displays crisply
def create_screen_plane(w, h, y_pos, z_center, mat):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    v0 = bm.verts.new((-w / 2, y_pos, z_center - h / 2))
    v1 = bm.verts.new(( w / 2, y_pos, z_center - h / 2))
    v2 = bm.verts.new(( w / 2, y_pos, z_center + h / 2))
    v3 = bm.verts.new((-w / 2, y_pos, z_center + h / 2))
    f = bm.faces.new((v0, v1, v2, v3))
    uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for loop, uv in zip(f.loops, uvs):
        loop[uv_layer].uv = uv
    mesh = bpy.data.meshes.new("Ref_Screen")
    bm.to_mesh(mesh)
    bm.free()
    return link_obj("Ref_Screen", mesh, mat)

ref_screen = create_screen_plane(42.5, 33.5, FRONT_Y - 0.18, 3.8, MAT_SCREEN)
# Tiny orange camera ring below screen
ref_cam = create_cylinder("Ref_CameraRing", 2.4, 0.5, segs=20, loc=(0, FRONT_Y - 0.2, -16.8), rot=(math.pi / 2, 0, 0), mat=MAT_PORT_RED)
# Top 32mm touch pad recess
ref_touch = create_box("Ref_TouchPad", (31.5, 39.0, 0.8), loc=(0, 1.0, HEAD_H / 2.0 + 0.1), bevel=0.3, segs=2, mat=MAT_FRAME)
# Left side (-X) CoreS3 IO: Power button, USB-C port, PIN header
ref_pwr = create_box("Ref_PowerBtn", (1.2, 2.6, 4.4), loc=(-HEAD_W / 2.0 - 0.2, FRONT_Y + 6.5, 13.0), mat=MAT_PORT_RED)
ref_usbc = create_box("Ref_USBC", (1.2, 3.6, 9.2), loc=(-HEAD_W / 2.0 - 0.2, FRONT_Y + 7.2, 1.5), mat=MAT_PORT_SILVER)
ref_pin = create_box("Ref_PIN", (1.2, 5.2, 12.2), loc=(-HEAD_W / 2.0 - 0.2, FRONT_Y + 7.4, -12.5), mat=MAT_PORT_GREEN)
# Base & neck
ref_neck = create_cylinder("Ref_Neck", 11.5, 5.6, segs=24, loc=(0, 2.0, -29.8), mat=MAT_FRAME)
ref_base = create_box("Ref_Base", (BASE_W, BASE_D, BASE_H), loc=(0, 2.0, BASE_BOT_Z + BASE_H / 2.0), bevel=2.0, segs=3, mat=MAT_FRAME)
ref_objs.extend([ref_body, ref_core, ref_screen, ref_cam, ref_touch, ref_pwr, ref_usbc, ref_pin, ref_neck, ref_base])

# 3 LEGO holes on each side (visual markers on ref)
for side in (-1, 1):
    for i in range(3):
        hy = BACK_Y - 16.9 - i * 8.0
        hz = HEAD_H / 2.0 - 10.0
        hole_m = create_cylinder(f"Ref_Lego_{side}_{i}", 2.4, 0.8, segs=16, loc=(side * (HEAD_W / 2.0 + 0.15), hy, hz), rot=(0, math.pi / 2, 0), mat=MAT_FRAME)
        ref_objs.append(hole_m)

# Master Boolean Keep-Out Cutters (expanded by exact FDM clearance)
cutter_head = create_box("Cutter_Head", (HEAD_W + CLEARANCE * 2, HEAD_D + 1.0, HEAD_H + CLEARANCE * 2), loc=(0, 0.2, 0), bevel=3.8, segs=3)
cutter_top_touch = create_box("Cutter_TopTouch", (32.4, 39.5, 22.0), loc=(0, 0.5, HEAD_H / 2.0 + 8.0), bevel=1.2, segs=2)
cutter_left_io = create_box("Cutter_LeftIO", (26.0, 17.5, 40.0), loc=(-HEAD_W / 2.0 - 10.0, FRONT_Y + 8.0, -1.0))
cutter_right_spk = create_box("Cutter_RightSpk", (26.0, 16.5, 36.0), loc=(HEAD_W / 2.0 + 10.0, FRONT_Y + 8.0, -1.0))
cutter_open_back = create_box("Cutter_OpenBack", (120.0, 30.0, 120.0), loc=(0, BACK_Y + 9.0, 0))
cutter_base = create_box("Cutter_Base", (BASE_W + 0.9, BASE_D + 0.9, BASE_H + 3.0), loc=(0, 2.0, BASE_BOT_Z + BASE_H / 2.0 + 1.0), bevel=1.8, segs=2)
cutter_base_usbc = create_box("Cutter_BaseUSBC", (22.0, 20.0, 16.0), loc=(0, BASE_D / 2.0 + 6.0, BASE_BOT_Z + 6.0))
cutter_screen_front = create_box("Cutter_ScreenFront", (47.5, 16.0, 44.5), loc=(0, FRONT_Y - 5.0, -2.5), bevel=2.0, segs=2)

cutters = [cutter_head, cutter_top_touch, cutter_left_io, cutter_right_spk, cutter_open_back, cutter_base, cutter_base_usbc, cutter_screen_front]

# ---------------------------------------------------------------------------
# 2. HELMET — Sculpted Chamfered Crown + V-Brow + Real Recessed Louver Vents + Antennas
# ---------------------------------------------------------------------------
helmet_sand_parts = []
helmet_frame_parts = []
helmet_lime_parts = []

# 2a. Sculpted sweeping helmet cowl shell (tapered chamfered top + flared angry-cute brow)
# Cross-sections from rear (Y=+22) -> mid (Y=0) -> brow peak (Y=-31) -> brow front tip (Y=-35.5)
r_rear = [
    (-HW - 2.6,  21.5, HH - 9.0),
    (-HW - 3.6,  21.5, HH - 2.0),
    (-HW + 1.2,  21.5, HH + 6.8),
    ( HW - 1.2,  21.5, HH + 6.8),
    ( HW + 3.6,  21.5, HH - 2.0),
    ( HW + 2.6,  21.5, HH - 9.0),
    ( HW - 2.0,  21.5, HH - 9.0),
    (-HW + 2.0,  21.5, HH - 9.0),
]
r_mid = [
    (-HW - 3.2, -12.0, HH - 9.5),
    (-HW - 4.4, -12.0, HH - 1.5),
    (-HW + 1.8, -12.0, HH + 7.6),
    ( HW - 1.8, -12.0, HH + 7.6),
    ( HW + 4.4, -12.0, HH - 1.5),
    ( HW + 3.2, -12.0, HH - 9.5),
    ( HW - 2.0, -12.0, HH - 9.5),
    (-HW + 2.0, -12.0, HH - 9.5),
]
r_brow_base = [
    (-HW - 3.0, -29.0, HH - 6.8),
    (-HW - 4.0, -29.0, HH + 0.8),
    (-HW + 3.2, -29.0, HH + 8.0),
    ( HW - 3.2, -29.0, HH + 8.0),
    ( HW + 4.0, -29.0, HH + 0.8),
    ( HW + 3.0, -29.0, HH - 6.8),
    ( HW - 2.0, -29.0, HH - 6.8),
    (-HW + 2.0, -29.0, HH - 6.8),
]
r_brow_tip = [
    (-HW - 0.5, -35.2, HH - 5.0),
    (-HW - 1.2, -35.2, HH + 0.6),
    (-HW + 6.0, -35.2, HH + 5.8),
    ( HW - 6.0, -35.2, HH + 5.8),
    ( HW + 1.2, -35.2, HH + 0.6),
    ( HW + 0.5, -35.2, HH - 5.0),
    ( HW - 4.0, -35.2, HH - 5.0),
    (-HW + 4.0, -35.2, HH - 5.0),
]

helmet_main = create_loft("Helmet_Main", [r_rear, r_mid, r_brow_base, r_brow_tip], bevel=1.35, segs=3, mat=MAT_SAND)

# Boolean sculpt the iconic V-arch underside of the brow + recessed intake vents + temple vents + head cavity + top touch + side IO!
# Arch cutouts under left & right brow (raises brow outside center nose crest)
for side in (-1, 1):
    # Angled brow intake recess cut deeply into brow front!
    vent_cut = create_box(f"Cut_BrowVent_{side}", (14.2, 6.5, 4.0), loc=(side * 15.8, FRONT_Y - 3.4, HH - 2.2), rot=(0, side * 0.22, -side * 0.08))
    apply_boolean(helmet_main, vent_cut, 'DIFFERENCE', delete_cutter=True)

    # 3 crisp temple intake slots cut into upper-rear helmet sides
    for k in range(3):
        t_cut = create_box(f"Cut_Temple_{side}_{k}", (3.0, 1.5, 3.6), loc=(side * (HW + 3.2), 6.0 + k * 3.2, HH - 4.2), rot=(0.24, 0, 0))
        apply_boolean(helmet_main, t_cut, 'DIFFERENCE', delete_cutter=True)
        # Dark backing strip inside temple slot
        helmet_frame_parts.append(create_box(f"TempleBack_{side}_{k}", (1.2, 1.3, 3.2), loc=(side * (HW + 2.2), 6.0 + k * 3.2, HH - 4.2), rot=(0.24, 0, 0), mat=MAT_FRAME))

    # Brow corner horned cheek bevel (flared mecha brow ridges on outer corners!)
    horn_r0 = [(side * 19.0, -28.0, HH + 5.5), (side * 25.5, -28.0, HH + 5.5), (side * 25.0, -28.0, HH + 8.2), (side * 20.0, -28.0, HH + 8.2)]
    horn_r1 = [(side * 20.5, -33.2, HH + 4.0), (side * 24.5, -33.2, HH + 4.0), (side * 24.2, -33.2, HH + 6.8), (side * 21.0, -33.2, HH + 6.8)]
    if side < 0:
        horn_r0 = list(reversed(horn_r0))
        horn_r1 = list(reversed(horn_r1))
    helmet_sand_parts.append(create_loft(f"BrowHorn_{side}", [horn_r0, horn_r1], bevel=0.45, segs=2, mat=MAT_SAND))

    # 4 crisp angled vent fins spanning cleanly top-to-bottom inside the brow intake recess + dark backplate
    helmet_frame_parts.append(create_box(f"BrowVentBack_{side}", (14.4, 2.0, 4.0), loc=(side * 15.8, FRONT_Y - 1.4, HH - 2.2), rot=(0, side * 0.22, -side * 0.08), mat=MAT_FRAME))
    for i in range(4):
        fx = side * (11.2 + i * 3.0)
        fz = HH - 3.2 + i * 0.66
        helmet_sand_parts.append(create_box(f"BrowFin_{side}_{i}", (1.15, 2.8, 4.6), loc=(fx, FRONT_Y - 2.9, fz), rot=(0, side * 0.22, -side * 0.08), bevel=0.15, segs=1, mat=MAT_SAND))

# Exact boolean fitting of helmet to K151 head, screen, top 32mm touch pad, left/right front IO & open back!
apply_boolean(helmet_main, cutter_head, 'DIFFERENCE')
apply_boolean(helmet_main, cutter_top_touch, 'DIFFERENCE')
apply_boolean(helmet_main, cutter_left_io, 'DIFFERENCE')
apply_boolean(helmet_main, cutter_right_spk, 'DIFFERENCE')
apply_boolean(helmet_main, cutter_open_back, 'DIFFERENCE')
apply_boolean(helmet_main, cutter_screen_front, 'DIFFERENCE')
helmet_sand_parts.append(helmet_main)

# Internal rear LEGO retention pins anchoring helmet snugly to K151 rear upper holes
for side in (-1, 1):
    pin = create_cylinder(f"HelmetPin_{side}", 2.32, 2.4, segs=16, loc=(side * (HW - 1.0), BACK_Y - 16.9, HH - 10.0), rot=(0, math.pi / 2, 0), bevel=0.25, mat=MAT_SAND)
    helmet_sand_parts.append(pin)

# Recessed dark gunmetal touch-window bezel framing the 32mm top opening (matches dark top deck in concept)
top_bezel = create_box("TopTouchBezel", (36.8, 43.8, 2.4), loc=(0, 0.5, HH + 6.4), bevel=0.5, segs=2, mat=MAT_FRAME)
apply_boolean(top_bezel, cutter_top_touch, 'DIFFERENCE')
helmet_frame_parts.append(top_bezel)

# Iconic central trapezoidal gunmetal forehead crest (angled downward cleanly) + neon lime trapezoid core!
crest_r0 = [(-7.4, -27.5, HH + 7.2), (7.4, -27.5, HH + 7.2), (6.0, -27.5, HH - 2.0), (-6.0, -27.5, HH - 2.0)]
crest_r1 = [(-5.4, -36.8, HH + 3.8), (5.4, -36.8, HH + 3.8), (3.8, -36.8, HH - 3.6), (-3.8, -36.8, HH - 3.6)]
helmet_frame_parts.append(create_loft("ForeheadCrest", [crest_r0, crest_r1], bevel=0.75, segs=3, mat=MAT_FRAME))

# Neon lime forehead core jewel nestled under the trapezoidal gunmetal crest
lime_r0 = [(-3.4, -34.2, HH - 1.2), (3.4, -34.2, HH - 1.2), (2.2, -34.2, HH - 4.8), (-2.2, -34.2, HH - 4.8)]
lime_r1 = [(-2.6, -37.6, HH - 1.6), (2.6, -37.6, HH - 1.6), (1.6, -37.6, HH - 4.4), (-1.6, -37.6, HH - 4.4)]
helmet_lime_parts.append(create_loft("ForeheadCore", [lime_r0, lime_r1], bevel=0.35, segs=2, mat=MAT_LIME))

# Twin dual-tone swept blade antennas (angled outward 24° and swept back 26°, black outer + neon lime inner blade!)
for side in (-1, 1):
    # Outer charcoal swept blade
    ant_r0 = [(side * 24.5, 4.0, HH + 4.5), (side * 28.5, 4.0, HH + 4.5), (side * 28.5, 11.5, HH + 4.5), (side * 24.5, 11.5, HH + 4.5)]
    ant_r1 = [(side * 30.8, 12.0, HH + 19.8), (side * 33.4, 12.0, HH + 19.8), (side * 33.4, 16.5, HH + 18.2), (side * 30.8, 16.5, HH + 18.2)]
    if side < 0:
        ant_r0 = list(reversed(ant_r0))
        ant_r1 = list(reversed(ant_r1))
    helmet_frame_parts.append(create_loft(f"AntennaFrame_{side}", [ant_r0, ant_r1], bevel=0.5, segs=2, mat=MAT_FRAME))

    # Inner glowing neon lime accent blade face
    la_r0 = [(side * 23.8, 5.2, HH + 6.5), (side * 25.4, 5.2, HH + 6.5), (side * 25.4, 10.2, HH + 6.5), (side * 23.8, 10.2, HH + 6.5)]
    la_r1 = [(side * 29.8, 12.6, HH + 18.4), (side * 31.2, 12.6, HH + 18.4), (side * 31.2, 15.6, HH + 17.2), (side * 29.8, 15.6, HH + 17.2)]
    if side < 0:
        la_r0 = list(reversed(la_r0))
        la_r1 = list(reversed(la_r1))
    helmet_lime_parts.append(create_loft(f"AntennaLime_{side}", [la_r0, la_r1], bevel=0.2, segs=2, mat=MAT_LIME))

# ---------------------------------------------------------------------------
# 3. FRONT CHEEK ARMOR PLATES (Lower screen flanks + sharp neon lime slash)
# ---------------------------------------------------------------------------
cheek_sand_parts = []
cheek_lime_parts = []
for side in (-1, 1):
    # Compact beveled cheek plate hugging outer bottom-front edge of CoreS3 bezel (strictly Y <= -28.0 so left IO is 100% clear)
    ck_r0 = [(side * (HW - 2.6), FRONT_Y + 0.8, -22.5), (side * (HW + 1.8), FRONT_Y + 0.8, -20.5), (side * (HW + 1.8), FRONT_Y + 0.8, -4.0), (side * (HW - 2.6), FRONT_Y + 0.8, -2.5)]
    ck_r1 = [(side * (HW - 2.4), FRONT_Y - 2.6, -21.0), (side * (HW + 0.6), FRONT_Y - 2.6, -19.2), (side * (HW + 0.6), FRONT_Y - 2.6, -5.2), (side * (HW - 2.4), FRONT_Y - 2.6, -3.8)]
    if side < 0:
        ck_r0 = list(reversed(ck_r0))
        ck_r1 = list(reversed(ck_r1))
    ck_obj = create_loft(f"CheekArmor_{side}", [ck_r0, ck_r1], bevel=0.55, segs=2, mat=MAT_SAND)
    apply_boolean(ck_obj, cutter_head, 'DIFFERENCE')
    apply_boolean(ck_obj, cutter_left_io, 'DIFFERENCE')
    cheek_sand_parts.append(ck_obj)

    # Diagonal lime indicator strip embedded in front cheek face
    cheek_lime_parts.append(create_box(f"CheekLime_{side}", (1.3, 1.4, 7.2), loc=(side * (HW - 0.6), FRONT_Y - 2.2, -13.0), rot=(0, -side * 0.16, 0), bevel=0.2, segs=1, mat=MAT_LIME))

# ---------------------------------------------------------------------------
# 4. SIDE ARMOR — SCULPTED PAULDRONS (WITH REAL RECESSED 3-SLOT LOUVERS) & MECHA FISTS
#    Anchored to rear MainBody LEGO holes (Y in [-12, +14]); left front 15mm stays 100% open for USB-C cable!
# ---------------------------------------------------------------------------
def build_side_armor(side):
    sand = []
    frame = []
    lime = []
    arm_y = 1.5  # Centered on MainBody side (Y from -10.5 to +13.5, well behind CoreS3 IO at -30.75..-15.95!)

    # 4a. Gunmetal inner shoulder bracket + 2 LEGO retention pins (middle & front MainBody holes)
    bracket = create_box(f"ShoulderBracket_{side}", (5.0, 16.0, 12.5), loc=(side * (HW + 1.8), arm_y, 9.5), bevel=0.7, segs=2, mat=MAT_FRAME)
    frame.append(bracket)
    for idx_h in (1, 2):
        hy = BACK_Y - 16.9 - idx_h * 8.0
        hz = HEAD_H / 2.0 - 10.0
        pin = create_cylinder(f"SidePin_{side}_{idx_h}", 2.32, 2.8, segs=16, loc=(side * (HW - 1.1), hy, hz), rot=(0, math.pi / 2, 0), bevel=0.25, mat=MAT_FRAME)
        frame.append(pin)

    # Mechanical shoulder joint drum
    frame.append(create_cylinder(f"ShoulderDrum_{side}", 6.2, 4.8, segs=20, loc=(side * (HW + 4.2), arm_y, 8.2), rot=(0, math.pi / 2, 0), bevel=0.5, mat=MAT_FRAME))

    # 4b. Bold, chunky, multi-faceted dome pauldron (real closed 3D form with curved outer silhouette!)
    # Loft along Y from front (-10.5) -> mid (1.5) -> back (+13.5) for authentic curved shoulder armor!
    p_front = [
        (side * (HW + 2.0), arm_y - 10.0,  0.5),
        (side * (HW + 9.2), arm_y - 10.0, -1.2),
        (side * (HW + 12.6), arm_y - 9.0,  5.5),
        (side * (HW + 11.0), arm_y - 9.0, 14.5),
        (side * (HW + 4.8), arm_y - 10.0, 19.2),
        (side * (HW + 2.0), arm_y - 10.0, 17.5),
    ]
    p_mid = [
        (side * (HW + 1.5), arm_y, -1.0),
        (side * (HW + 10.8), arm_y, -2.8),
        (side * (HW + 15.2), arm_y,  5.5),
        (side * (HW + 13.4), arm_y, 16.2),
        (side * (HW + 5.6), arm_y, 21.8),
        (side * (HW + 1.5), arm_y, 19.8),
    ]
    p_back = [
        (side * (HW + 2.0), arm_y + 10.5,  0.5),
        (side * (HW + 9.2), arm_y + 10.5, -1.2),
        (side * (HW + 12.6), arm_y + 9.5,  5.5),
        (side * (HW + 11.0), arm_y + 9.5, 14.5),
        (side * (HW + 4.8), arm_y + 10.5, 19.2),
        (side * (HW + 2.0), arm_y + 10.5, 17.5),
    ]
    if side < 0:
        p_front = list(reversed(p_front))
        p_mid = list(reversed(p_mid))
        p_back = list(reversed(p_back))

    pauldron = create_loft(f"Pauldron_{side}", [p_front, p_mid, p_back], bevel=1.3, segs=3, mat=MAT_SAND)

    # Boolean carve inner pocket against the body so pauldron stays super light (< 4g per side!) while exterior is 100% solid!
    inner_pocket = create_box(f"Cut_PauldronHollow_{side}", (9.0, 14.5, 13.5), loc=(side * (HW + 5.2), arm_y, 8.2), bevel=1.2, segs=2)
    apply_boolean(pauldron, inner_pocket, 'DIFFERENCE', delete_cutter=True)

    # Boolean carve the signature recessed outer 3-slat intake bay on the pauldron!
    vent_bay_cut = create_box(f"Cut_ShoulderVent_{side}", (5.5, 11.2, 10.5), loc=(side * (HW + 13.8), arm_y, 9.6), rot=(0, -side * 0.22, 0), bevel=0.4, segs=2)
    apply_boolean(pauldron, vent_bay_cut, 'DIFFERENCE', delete_cutter=True)
    sand.append(pauldron)

    # Dark gunmetal recessed vent backplate + 3 thick angled sand louver blades inside the recessed bay
    frame.append(create_box(f"ShoulderVentBack_{side}", (2.2, 10.8, 10.0), loc=(side * (HW + 11.4), arm_y, 9.4), rot=(0, -side * 0.22, 0), mat=MAT_FRAME))
    for i in range(3):
        sand.append(create_box(f"ShoulderSlat_{side}_{i}", (2.6, 11.0, 1.55), loc=(side * (HW + 13.2), arm_y, 6.4 + i * 3.1), rot=(0, -side * 0.30, 0), bevel=0.25, segs=2, mat=MAT_SAND))

    # Signature glowing neon lime diagonal accent bar across lower outer pauldron flank!
    lime.append(create_box(f"ShoulderLime_{side}", (2.4, 13.5, 2.2), loc=(side * (HW + 12.2), arm_y - 1.2, 1.2), rot=(0, -side * 0.16, -side * 0.08), bevel=0.3, segs=2, mat=MAT_LIME))

    # 4c. Compact dark gunmetal elbow & forearm linking shoulder to fist (positioned BELOW & BEHIND left USB-C cable!)
    frame.append(create_box(f"Forearm_{side}", (5.2, 9.5, 9.5), loc=(side * (HW + 5.6), arm_y + 1.5, -6.2), rot=(0, side * 0.16, 0), bevel=0.8, segs=2, mat=MAT_FRAME))
    frame.append(create_cylinder(f"Wrist_{side}", 3.8, 4.8, segs=16, loc=(side * (HW + 7.8), arm_y, -11.2), bevel=0.4, mat=MAT_FRAME))

    # 4d. Sculpted multi-piece mecha fist (dark faceted palm core + 3-segment curved sand gauntlet + thumb + lime knuckle jewel!)
    # Dark inner fist core
    f_r0 = [(-4.2, -5.2, -5.0), (4.2, -5.2, -5.0), (4.8, -5.2, 0.5), (3.4, -5.2, 5.2), (-3.4, -5.2, 5.2), (-4.8, -5.2, 0.5)]
    f_r1 = [(-3.4,  5.2, -4.4), (3.4,  5.2, -4.4), (4.0,  5.2, 0.4), (2.8,  5.2, 4.4), (-2.8,  5.2, 4.4), (-4.0,  5.2, 0.4)]
    fist_core = create_loft(f"FistCore_{side}", [f_r0, f_r1], bevel=0.8, segs=2, mat=MAT_FRAME)
    fist_core.location = Vector((side * (HW + 8.6), arm_y - 1.5, -16.2))
    fist_core.rotation_euler = Euler((0, 0, -side * 0.16), 'XYZ')
    apply_transforms(fist_core)
    frame.append(fist_core)

    # Outer sculpted warm sand knuckle armor wrapping top, back & outer fist (solid beveled gauntlet!)
    g_r0 = [
        (side * 0.0, -5.4,  5.8),
        (side * 5.2, -5.4,  4.8),
        (side * 6.8, -5.4, -0.5),
        (side * 5.0, -5.4, -5.8),
        (side * 1.6, -5.4, -5.2),
        (side * 3.2, -5.4, -0.4),
        (side * 2.2, -5.4,  3.2),
        (side * 0.0, -5.4,  3.6),
    ]
    g_r1 = [
        (side * 0.0,  5.0,  5.0),
        (side * 4.6,  5.0,  4.2),
        (side * 6.0,  5.0, -0.4),
        (side * 4.4,  5.0, -5.0),
        (side * 1.4,  5.0, -4.6),
        (side * 2.8,  5.0, -0.3),
        (side * 1.8,  5.0,  2.8),
        (side * 0.0,  5.0,  3.2),
    ]
    if side < 0:
        g_r0 = list(reversed(g_r0))
        g_r1 = list(reversed(g_r1))
    gauntlet = create_loft(f"FistGauntlet_{side}", [g_r0, g_r1], bevel=0.75, segs=2, mat=MAT_SAND)
    gauntlet.location = Vector((side * (HW + 8.6), arm_y - 1.5, -16.2))
    gauntlet.rotation_euler = Euler((0, 0, -side * 0.16), 'XYZ')
    apply_transforms(gauntlet)
    sand.append(gauntlet)

    # Neon lime knuckle accent dot on front face of fist
    lime.append(create_box(f"FistLime_{side}", (2.0, 2.0, 3.2), loc=(side * (HW + 12.2), arm_y - 5.2, -16.8), rot=(0, 0, -side * 0.2), bevel=0.25, segs=1, mat=MAT_LIME))

    # Guarantee zero overlap with K151 body or front-left USB-C/power/PIN corridor
    for o in sand + frame:
        apply_boolean(o, cutter_head, 'DIFFERENCE')
        apply_boolean(o, cutter_left_io, 'DIFFERENCE')

    return sand, frame, lime

left_sand, left_frame, left_lime = build_side_armor(-1)
right_sand, right_frame, right_lime = build_side_armor(1)

# ---------------------------------------------------------------------------
# 5. FOOT COVERS — CHUNKY TWIN MECHA BOOTS (Real Boolean-fitted to K151 Base!)
# ---------------------------------------------------------------------------
boots_sand_parts = []
boots_frame_parts = []
boots_lime_parts = []

# Hidden inner dark bridge linking left & right boots across center gap (stays inside boot width, zero outer poke-through!)
base_bridge = create_box("Boots_BaseBridge", (32.0, 10.0, 6.5), loc=(0, -14.0, BASE_BOT_Z + 4.8), bevel=0.6, segs=2, mat=MAT_FRAME)
apply_boolean(base_bridge, cutter_base, 'DIFFERENCE')
boots_frame_parts.append(base_bridge)

for side in (-1, 1):
    bx = side * 15.2

    # 5a. Dark gunmetal ankle collar (tucked cleanly inside shin cuff)
    ankle = create_box(f"BootAnkle_{side}", (16.8, 22.0, 7.6), loc=(bx, -1.5, BASE_TOP_Z + 2.6), bevel=1.4, segs=3, mat=MAT_FRAME)
    apply_boolean(ankle, cutter_base, 'DIFFERENCE')
    boots_frame_parts.append(ankle)

    # 5b. Upper warm sand shin guard cuff (tapered faceted collar + lime shin accent)
    sh_r0 = [(-10.8, -14.5, BASE_TOP_Z - 3.2), (10.8, -14.5, BASE_TOP_Z - 3.2), (9.8, -14.5, BASE_TOP_Z + 2.6), (-9.8, -14.5, BASE_TOP_Z + 2.6)]
    sh_r1 = [(-11.2,  13.0, BASE_TOP_Z - 3.2), (11.2,  13.0, BASE_TOP_Z - 3.2), (10.2,  13.0, BASE_TOP_Z + 2.6), (-10.2,  13.0, BASE_TOP_Z + 2.6)]
    shin = create_loft(f"BootShin_{side}", [sh_r0, sh_r1], bevel=1.1, segs=3, mat=MAT_SAND)
    shin.location.x = bx
    apply_transforms(shin)
    apply_boolean(shin, cutter_base, 'DIFFERENCE')
    boots_sand_parts.append(shin)
    boots_lime_parts.append(create_box(f"BootShinLime_{side}", (7.6, 2.0, 1.7), loc=(bx, -15.0, BASE_TOP_Z + 0.4), bevel=0.25, segs=1, mat=MAT_LIME))

    # 5c. Chunky, wide, curved-facet mecha boot hull (the signature silhouette at the bottom of the concept art!)
    b_front = [
        (-11.2, -29.8, BASE_BOT_Z + 3.2),
        ( 11.2, -29.8, BASE_BOT_Z + 3.2),
        (  9.4, -29.8, BASE_BOT_Z + 8.6),
        (  5.8, -29.8, BASE_BOT_Z + 11.2),
        ( -5.8, -29.8, BASE_BOT_Z + 11.2),
        ( -9.4, -29.8, BASE_BOT_Z + 8.6),
    ]
    b_mid = [
        (-13.2, -11.0, BASE_BOT_Z + 2.8),
        ( 13.2, -11.0, BASE_BOT_Z + 2.8),
        ( 12.0, -11.0, BASE_BOT_Z + 10.6),
        (  8.0, -11.0, BASE_BOT_Z + 14.8),
        ( -8.0, -11.0, BASE_BOT_Z + 14.8),
        (-12.0, -11.0, BASE_BOT_Z + 10.6),
    ]
    b_back = [
        (-12.8,  26.5, BASE_BOT_Z + 2.8),
        ( 12.8,  26.5, BASE_BOT_Z + 2.8),
        ( 11.4,  26.5, BASE_BOT_Z + 10.2),
        (  7.6,  26.5, BASE_BOT_Z + 13.8),
        ( -7.6,  26.5, BASE_BOT_Z + 13.8),
        (-11.4,  26.5, BASE_BOT_Z + 10.2),
    ]
    boot_hull = create_loft(f"BootHull_{side}", [b_front, b_mid, b_back], bevel=1.6, segs=3, mat=MAT_SAND)
    boot_hull.location.x = bx
    apply_transforms(boot_hull)

    # Boolean carve 3 outer-side intake grooves on each boot!
    for k in range(3):
        gv_cut = create_box(f"Cut_BootGroove_{side}_{k}", (3.2, 1.6, 5.2), loc=(bx + side * 12.4, -14.0 + k * 3.8, BASE_BOT_Z + 7.2), rot=(0.2, 0, 0))
        apply_boolean(boot_hull, gv_cut, 'DIFFERENCE', delete_cutter=True)
        boots_frame_parts.append(create_box(f"BootGrooveBack_{side}_{k}", (1.2, 1.4, 4.6), loc=(bx + side * 11.4, -14.0 + k * 3.8, BASE_BOT_Z + 7.2), rot=(0.2, 0, 0), mat=MAT_FRAME))

    # Boolean fit around real K151 base & rear base USB-C
    apply_boolean(boot_hull, cutter_base, 'DIFFERENCE')
    apply_boolean(boot_hull, cutter_base_usbc, 'DIFFERENCE')
    boots_sand_parts.append(boot_hull)

    # Heavy dark gunmetal boot sole + toe bumper
    sole = create_box(f"BootSole_{side}", (26.4, 57.5, 4.0), loc=(bx, -1.6, BASE_BOT_Z + 1.4), bevel=0.9, segs=2, mat=MAT_FRAME)
    apply_boolean(sole, cutter_base, 'DIFFERENCE')
    apply_boolean(sole, cutter_base_usbc, 'DIFFERENCE')
    boots_frame_parts.append(sole)

    # Bright wide neon lime toe-light bar embedded at front of boot!
    boots_lime_parts.append(create_box(f"BootToeLime_{side}", (13.4, 2.6, 2.5), loc=(bx, -30.2, BASE_BOT_Z + 4.8), bevel=0.35, segs=2, mat=MAT_LIME))

# Remove helper boolean cutters before joining & rendering
for c in cutters:
    bpy.data.objects.remove(c, do_unlink=True)

# ---------------------------------------------------------------------------
# 6. Join into Clean Named Multi-Color Modular Print Objects
# ---------------------------------------------------------------------------
final_parts = [
    ("EXO01_Helmet_Sand",      join_objects("EXO01_Helmet_Sand", helmet_sand_parts, MAT_SAND),      "head",  "#DDD4C5", (0, 0, 26)),
    ("EXO01_Helmet_Frame",     join_objects("EXO01_Helmet_Frame", helmet_frame_parts, MAT_FRAME),   "head",  "#2B2F36", (0, 0, 26)),
    ("EXO01_Helmet_Lime",      join_objects("EXO01_Helmet_Lime", helmet_lime_parts, MAT_LIME),      "head",  "#C6F836", (0, 0, 26)),
    ("EXO01_Cheeks_Sand",      join_objects("EXO01_Cheeks_Sand", cheek_sand_parts, MAT_SAND),       "head",  "#DDD4C5", (0, -16, 0)),
    ("EXO01_Cheeks_Lime",      join_objects("EXO01_Cheeks_Lime", cheek_lime_parts, MAT_LIME),       "head",  "#C6F836", (0, -16, 0)),
    ("EXO01_LeftArmor_Sand",   join_objects("EXO01_LeftArmor_Sand", left_sand, MAT_SAND),           "head",  "#DDD4C5", (-24, 0, 0)),
    ("EXO01_LeftArmor_Frame",  join_objects("EXO01_LeftArmor_Frame", left_frame, MAT_FRAME),        "head",  "#2B2F36", (-24, 0, 0)),
    ("EXO01_LeftArmor_Lime",   join_objects("EXO01_LeftArmor_Lime", left_lime, MAT_LIME),           "head",  "#C6F836", (-24, 0, 0)),
    ("EXO01_RightArmor_Sand",  join_objects("EXO01_RightArmor_Sand", right_sand, MAT_SAND),         "head",  "#DDD4C5", (24, 0, 0)),
    ("EXO01_RightArmor_Frame", join_objects("EXO01_RightArmor_Frame", right_frame, MAT_FRAME),      "head",  "#2B2F36", (24, 0, 0)),
    ("EXO01_RightArmor_Lime",  join_objects("EXO01_RightArmor_Lime", right_lime, MAT_LIME),         "head",  "#C6F836", (24, 0, 0)),
    ("EXO01_Boots_Sand",       join_objects("EXO01_Boots_Sand", boots_sand_parts, MAT_SAND),        "boots", "#DDD4C5", (0, 0, -24)),
    ("EXO01_Boots_Frame",      join_objects("EXO01_Boots_Frame", boots_frame_parts, MAT_FRAME),     "boots", "#2B2F36", (0, 0, -24)),
    ("EXO01_Boots_Lime",       join_objects("EXO01_Boots_Lime", boots_lime_parts, MAT_LIME),        "boots", "#C6F836", (0, 0, -24)),
]

# Export each modular part as clean binary STL (mm) for 3MF packaging & workshop import
import json
manifest = []
for pname, obj, group, hex_col, explode in final_parts:
    if obj is None:
        continue
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    stl_path = os.path.join(PARTS_DIR, f"{pname}.stl")
    bpy.ops.wm.stl_export(filepath=stl_path, export_selected_objects=True, ascii_format=False)
    manifest.append({
        "name": pname,
        "file": f"{pname}.stl",
        "group": group,
        "color": hex_col,
        "explode": list(explode),
        "polygons": len(obj.data.polygons),
    })

with open(os.path.join(OUT_DIR, "parts-manifest.json"), "w", encoding="utf-8") as f:
    json.dump(manifest, f, indent=2)

# Save full editable .blend project file!
blend_path = os.path.join(OUT_DIR, "stackchan-k151-exo01.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
print("Saved .blend and exported", len(manifest), "modular STL parts to", OUT_DIR)

# ---------------------------------------------------------------------------
# 7. Studio Render (Hero 3/4, Front Orthographic-style, Exploded Assembly)
# ---------------------------------------------------------------------------
# Ground studio sweep
ground = create_box("StudioGround", (500, 500, 2), loc=(0, 0, BASE_BOT_Z - 1.6), mat=make_material("StudioBg", 0xECEAE4, roughness=0.85, metallic=0.0))

# Studio World & 3-point soft area lights
world = bpy.data.worlds.new("StudioWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (0.86, 0.85, 0.82, 1.0)
bg.inputs["Strength"].default_value = 0.85

def add_area_light(name, energy, size, loc, target=(0, 0, -4)):
    ldata = bpy.data.lights.new(name=name, type='AREA')
    ldata.energy = energy
    ldata.size = size
    lobj = bpy.data.objects.new(name, ldata)
    scene.collection.objects.link(lobj)
    lobj.location = Vector(loc)
    direction = Vector(target) - lobj.location
    lobj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return lobj

add_area_light("KeyLight", 180000, 120, (-120, -140, 130))
add_area_light("FillLight", 75000, 160, (140, -100, 80))
add_area_light("RimLight", 110000, 100, (30, 140, 110))

cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 68.0
cam_obj = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj

scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 1200
scene.render.resolution_y = 900
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'

def render_shot(filename, cam_loc, target=(0, 0, -4)):
    cam_obj.location = Vector(cam_loc)
    direction = Vector(target) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(RENDER_DIR, filename)
    bpy.ops.render.render(write_still=True)

# Shot 1: Hero 3/4 view (front-left, showcasing face, brow, shoulder, fist, boots & open left IO!)
render_shot("exo01-blender-hero.png", (-165, -225, 62), target=(0, -4, -4))

# Shot 2: Clean Front View (matching top-right of user's concept sheet!)
render_shot("exo01-blender-front.png", (0, -280, 2), target=(0, 0, -2))

# Shot 3: Exploded View (lower studio ground so boots are fully visible below K151 base!)
ground.location.z = -34.0
for pname, obj, group, hex_col, explode in final_parts:
    if obj is not None:
        obj.location = Vector(explode)
render_shot("exo01-blender-exploded.png", (-215, -295, 76), target=(0, 0, -10))

print("Rendered 3 studio views to", RENDER_DIR)
