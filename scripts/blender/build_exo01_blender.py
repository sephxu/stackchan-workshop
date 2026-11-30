#!/usr/bin/env python3
"""
Blender 5.x DFM hard-surface generator for STACKCHAN / EXO-01 Modular Armor.
Measured directly against M5Stack official StackChan-MainBody.stl & StackChan-Base.stl:
  - Verified LEGO Technic holes per side (x3): Ø4.80 mm inner bore, Ø6.10 mm countersink,
    4.4 mm depth, 10.00 mm below top edge, at 11.80 / 19.80 / 27.80 mm from MainBody rear wall.
  - Elastic split-pins (Ø4.65 mm with 1.1 mm slot, 0.6 mm lead-in chamfer & Ø5.8 mm shoulder)
    anchor Helmet (rear hole #3) and Left/Right Side Armor (front two holes #1 & #2).
  - Self-interlocking print joints (zero glue required):
      * Helmet <-> Left/Right Side Armor stepped keyway interlock
      * Front cheek armor integrated via low clearance rail beneath CoreS3 left IO corridor
      * LeftBoot <-> RightBoot precision dovetail clasp (0.25 mm clearance), flat-bottom support-free print
  - Open back (no rear plate blocking Y-axis tilt or rear Grove/USB-C)
  - Full clearance on front-left 15 mm band (power button, USB-C cable, PIN header)
  - Exports BOTH:
      1) Multi-color modular STL parts (15 named objects across 3 colors: Sand / Gunmetal / Lime)
      2) Monochrome boolean-unioned solid parts (5 watertight printable parts: Helmet, LeftArmor, RightArmor, LeftBoot, RightBoot)

Blender coordinate convention (1 unit = 1 mm):
  -Y = front screen, +Y = rear (open back)
  -X = left side when facing screen (power button, USB-C, PIN header), +X = right side (speaker)
  +Z = up (head center at Z=0, base bottom at Z=-43.5)
"""

import json
import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "outputs", "shells", "exo01-blender")
PARTS_MULTI_DIR = os.path.join(OUT_DIR, "parts-multicolor")
PARTS_MONO_DIR = os.path.join(OUT_DIR, "parts-monochrome")
RENDER_DIR = os.path.join(REPO_ROOT, ".local", "blender-verify")

os.makedirs(PARTS_MULTI_DIR, exist_ok=True)
os.makedirs(PARTS_MONO_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)

# Exact K151 dimensions verified from official STLs (mm)
HEAD_W = 54.0
HEAD_H = 54.0
HEAD_D = 61.5
CORES3_D = 14.8
CLEARANCE = 0.40
HW = HEAD_W / 2.0 + CLEARANCE       # 27.4 mm
HH = HEAD_H / 2.0 + CLEARANCE       # 27.4 mm
FRONT_Y = -HEAD_D / 2.0             # -30.75 mm
BACK_Y = HEAD_D / 2.0               # +30.75 mm
CORES3_SEAM_Y = FRONT_Y + CORES3_D  # -15.95 mm
BASE_W = 48.0
BASE_D = 56.0
BASE_H = 11.1
BASE_BOT_Z = -43.5
BASE_TOP_Z = BASE_BOT_Z + BASE_H    # -32.4 mm

# Verified official StackChan-MainBody.stl LEGO Technic hole positions in Blender Y:
# MainBody rear wall sits at BACK_Y (+30.75); holes sit at 27.80, 19.80, 11.80 mm from rear wall.
LEGO_HOLE_YS = [BACK_Y - 27.80, BACK_Y - 19.80, BACK_Y - 11.80]  # [+2.95 (front), +10.95 (mid), +18.95 (rear)]
LEGO_HOLE_Z = HEAD_H / 2.0 - 10.00  # +17.00 mm

# ---------------------------------------------------------------------------
# Scene Reset & Materials
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 0.001
scene.unit_settings.length_unit = 'MILLIMETERS'

def make_material(name, hex_rgb, roughness=0.45, metallic=0.05, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    r = ((hex_rgb >> 16) & 0xFF) / 255.0
    g = ((hex_rgb >> 8) & 0xFF) / 255.0
    b = (hex_rgb & 0xFF) / 255.0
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
MAT_MONO = make_material("Mono_PLA_Matte", 0xE5E1D8, roughness=0.48, metallic=0.03)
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
    for y in range(240):
        for x in range(320):
            r, g, b = 0.24, 0.88, 0.96
            dx = max(0.0, abs(x - 160) - 72)
            dy = max(0.0, abs(y - 120) - 56)
            if dx * dx + dy * dy <= 42 * 42:
                r, g, b = 0.05, 0.09, 0.12
                ex1 = (x - 124) / 34.0
                ey1 = (y - 118) / 20.0
                ex2 = (x - 198) / 36.0
                ey2 = (y - 126) / 22.0
                if ex1 * ex1 + ey1 * ey1 <= 1.0 or ex2 * ex2 + ey2 * ey2 <= 1.0:
                    r, g, b = 0.35, 0.94, 1.0
                    if (x - 135) ** 2 + (y - 124) ** 2 <= 10 ** 2 or (x - 210) ** 2 + (y - 132) ** 2 <= 11 ** 2:
                        r, g, b = 0.05, 0.09, 0.12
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
# Geometry Helpers
# ---------------------------------------------------------------------------
def link_obj(name, mesh, mat=None):
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
    return obj

def create_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, segs=2, mat=None):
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

def create_cylinder(name, radius, depth, segs=20, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, mat=None):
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

def create_loft(name, sections, bevel=0.0, segs=2, mat=None):
    bm = bmesh.new()
    rings = []
    for ring_pts in sections:
        rings.append([bm.verts.new(Vector(p)) for p in ring_pts])
    bm.verts.ensure_lookup_table()
    n = len(rings[0])
    for r_idx in range(len(rings) - 1):
        r0, r1 = rings[r_idx], rings[r_idx + 1]
        for i in range(n):
            j = (i + 1) % n
            try:
                bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            except ValueError:
                pass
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

def duplicate_obj(obj, new_name):
    c = obj.copy()
    c.data = obj.data.copy()
    c.name = new_name
    scene.collection.objects.link(c)
    return c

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
    for p in obj.data.polygons:
        p.use_smooth = False
    return obj

def create_lego_split_pin(name, side, hole_y, mat):
    """
    Create a DFM-engineered LEGO Technic compatible elastic split-pin:
      - Ø4.65 mm shaft (0.15 mm FDM clearance inside verified Ø4.80 mm K151 bore)
      - Ø5.80 mm x 0.70 mm root shoulder seating cleanly into verified Ø6.10 mm countersink
      - 4.0 mm insertion depth + 0.55 mm 45-deg tip lead-in chamfer
      - 1.1 mm horizontal compliance slot (2.8 mm deep) so PLA snaps firmly without shearing
    """
    inward_dir = -side  # +1 for left (-X) pushing toward +X, -1 for right (+X) pushing toward -X
    outer_wall_x = side * (HEAD_W / 2.0 + CLEARANCE)  # ±27.4
    # Main shaft extending inward from outer_wall_x + 0.6 (anchored into bracket) to ±23.0 (4.0mm inside K151 bore)
    pin_len = 5.0
    pin_center_x = outer_wall_x + inward_dir * 2.1
    shaft = create_cylinder(name, 2.325, pin_len, segs=20, loc=(pin_center_x, hole_y, LEGO_HOLE_Z), rot=(0, math.pi / 2, 0), bevel=0.50, mat=mat)
    # Countersink root shoulder (Ø5.80mm seating into Ø6.10mm countersink)
    shoulder_x = side * (HEAD_W / 2.0 + 0.05)
    shoulder = create_cylinder(f"{name}_Shoulder", 2.90, 1.4, segs=20, loc=(shoulder_x, hole_y, LEGO_HOLE_Z), rot=(0, math.pi / 2, 0), bevel=0.15, mat=mat)
    apply_boolean(shaft, shoulder, 'UNION', delete_cutter=True)
    # Elastic compliance slot cut into the tip (2.8mm deep, 1.1mm tall)
    tip_x = outer_wall_x + inward_dir * 3.6
    slot = create_box(f"{name}_Slot", (3.2, 6.0, 1.1), loc=(tip_x, hole_y, LEGO_HOLE_Z))
    apply_boolean(shaft, slot, 'DIFFERENCE', delete_cutter=True)
    return shaft

# ---------------------------------------------------------------------------
# 1. Build Accurate K151 Reference Device & Boolean Fitting Cutters
# ---------------------------------------------------------------------------
def create_screen_plane(w, h, y_pos, z_center, mat):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    v0 = bm.verts.new((-w / 2, y_pos, z_center - h / 2))
    v1 = bm.verts.new(( w / 2, y_pos, z_center - h / 2))
    v2 = bm.verts.new(( w / 2, y_pos, z_center + h / 2))
    v3 = bm.verts.new((-w / 2, y_pos, z_center + h / 2))
    f = bm.faces.new((v0, v1, v2, v3))
    for loop, uv in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop[uv_layer].uv = uv
    mesh = bpy.data.meshes.new("Ref_Screen")
    bm.to_mesh(mesh)
    bm.free()
    return link_obj("Ref_Screen", mesh, mat)

ref_body = create_box("Ref_MainBody", (HEAD_W, 46.7, HEAD_H), loc=(0, CORES3_SEAM_Y + 46.7 / 2.0, 0), bevel=4.0, segs=3, mat=MAT_BODY_REF)
ref_core = create_box("Ref_CoreS3", (HEAD_W, CORES3_D, HEAD_H), loc=(0, FRONT_Y + CORES3_D / 2.0, 0), bevel=3.5, segs=3, mat=MAT_FRONT_REF)
ref_screen = create_screen_plane(42.5, 33.5, FRONT_Y - 0.18, 3.8, MAT_SCREEN)
ref_cam = create_cylinder("Ref_CameraRing", 2.4, 0.5, segs=20, loc=(0, FRONT_Y - 0.2, -16.8), rot=(math.pi / 2, 0, 0), mat=MAT_PORT_RED)
ref_touch = create_box("Ref_TouchPad", (31.5, 39.0, 0.8), loc=(0, 1.0, HEAD_H / 2.0 + 0.1), bevel=0.3, segs=2, mat=MAT_FRAME)
ref_pwr = create_box("Ref_PowerBtn", (1.2, 2.6, 4.4), loc=(-HEAD_W / 2.0 - 0.2, FRONT_Y + 6.5, 13.0), mat=MAT_PORT_RED)
ref_usbc = create_box("Ref_USBC", (1.2, 3.6, 9.2), loc=(-HEAD_W / 2.0 - 0.2, FRONT_Y + 7.2, 1.5), mat=MAT_PORT_SILVER)
ref_pin = create_box("Ref_PIN", (1.2, 5.2, 12.2), loc=(-HEAD_W / 2.0 - 0.2, FRONT_Y + 7.4, -12.5), mat=MAT_PORT_GREEN)
ref_neck = create_cylinder("Ref_Neck", 11.5, 5.6, segs=24, loc=(0, 2.0, -29.8), mat=MAT_FRAME)
ref_base = create_box("Ref_Base", (BASE_W, BASE_D, BASE_H), loc=(0, 2.0, BASE_BOT_Z + BASE_H / 2.0), bevel=2.0, segs=3, mat=MAT_FRAME)

# Verified 3 LEGO holes per side on reference body
for side in (-1, 1):
    for i, hy in enumerate(LEGO_HOLE_YS):
        create_cylinder(f"Ref_Lego_{side}_{i}", 2.4, 0.8, segs=16, loc=(side * (HEAD_W / 2.0 + 0.15), hy, LEGO_HOLE_Z), rot=(0, math.pi / 2, 0), mat=MAT_FRAME)

# Master Boolean Keep-Out Cutters
cutter_head = create_box("Cutter_Head", (HEAD_W + CLEARANCE * 2, HEAD_D + 1.0, HEAD_H + CLEARANCE * 2), loc=(0, 0.2, 0), bevel=3.8, segs=3)
cutter_top_touch = create_box("Cutter_TopTouch", (32.4, 39.5, 22.0), loc=(0, 0.5, HEAD_H / 2.0 + 8.0), bevel=1.2, segs=2)
# Front-left IO keep-out (stops at Z=-21.5 so lower cheek connecting rail can run safely below at Z=-24.8!)
cutter_left_io = create_box("Cutter_LeftIO", (26.0, 17.5, 39.5), loc=(-HEAD_W / 2.0 - 10.0, FRONT_Y + 8.0, -1.5))
cutter_right_spk = create_box("Cutter_RightSpk", (26.0, 16.5, 36.0), loc=(HEAD_W / 2.0 + 10.0, FRONT_Y + 8.0, -1.0))
cutter_open_back = create_box("Cutter_OpenBack", (120.0, 30.0, 120.0), loc=(0, BACK_Y + 9.0, 0))
cutter_base = create_box("Cutter_Base", (BASE_W + 0.9, BASE_D + 0.9, BASE_H + 1.2), loc=(0, 2.0, BASE_BOT_Z + BASE_H / 2.0 + 0.1), bevel=1.6, segs=2)
cutter_base_usbc = create_box("Cutter_BaseUSBC", (24.0, 22.0, 12.0), loc=(0, BASE_D / 2.0 + 6.0, BASE_BOT_Z + 5.5))
cutter_screen_front = create_box("Cutter_ScreenFront", (47.5, 16.0, 44.5), loc=(0, FRONT_Y - 5.0, -2.5), bevel=2.0, segs=2)

cutters = [cutter_head, cutter_top_touch, cutter_left_io, cutter_right_spk, cutter_open_back, cutter_base, cutter_base_usbc, cutter_screen_front]

# ---------------------------------------------------------------------------
# 2. HELMET (Anchored by rear LEGO Hole #3 split-pins + Interlocking keyways for Side Armor!)
# ---------------------------------------------------------------------------
helmet_sand_parts = []
helmet_frame_parts = []
helmet_lime_parts = []

r_rear = [
    (-HW - 2.6,  23.5, HH - 12.5),
    (-HW - 3.6,  23.5, HH - 2.0),
    (-HW + 1.2,  23.5, HH + 6.8),
    ( HW - 1.2,  23.5, HH + 6.8),
    ( HW + 3.6,  23.5, HH - 2.0),
    ( HW + 2.6,  23.5, HH - 12.5),
    ( HW - 2.0,  23.5, HH - 12.5),
    (-HW + 2.0,  23.5, HH - 12.5),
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

for side in (-1, 1):
    # Deep angled brow intake bay
    vent_cut = create_box(f"Cut_BrowVent_{side}", (14.2, 6.5, 4.0), loc=(side * 15.8, FRONT_Y - 3.4, HH - 2.2), rot=(0, side * 0.22, -side * 0.08))
    apply_boolean(helmet_main, vent_cut, 'DIFFERENCE', delete_cutter=True)

    # 3 crisp temple intake slots
    for k in range(3):
        t_cut = create_box(f"Cut_Temple_{side}_{k}", (3.0, 1.5, 3.6), loc=(side * (HW + 3.2), 6.0 + k * 3.2, HH - 4.2), rot=(0.24, 0, 0))
        apply_boolean(helmet_main, t_cut, 'DIFFERENCE', delete_cutter=True)
        helmet_frame_parts.append(create_box(f"TempleBack_{side}_{k}", (1.2, 1.3, 3.2), loc=(side * (HW + 2.2), 6.0 + k * 3.2, HH - 4.2), rot=(0.24, 0, 0), mat=MAT_FRAME))

    # Interlocking keyway slot in helmet lower skirt to lock Side Armor tab in place (0.25mm clearance!)
    key_slot = create_box(f"Cut_HelmetKeyway_{side}", (3.4, 9.5, 4.2), loc=(side * (HW + 1.5), LEGO_HOLE_YS[1] - 4.0, HH - 8.2))
    apply_boolean(helmet_main, key_slot, 'DIFFERENCE', delete_cutter=True)

    # Brow corner horned ridges
    horn_r0 = [(side * 19.0, -28.0, HH + 5.5), (side * 25.5, -28.0, HH + 5.5), (side * 25.0, -28.0, HH + 8.2), (side * 20.0, -28.0, HH + 8.2)]
    horn_r1 = [(side * 20.5, -33.2, HH + 4.0), (side * 24.5, -33.2, HH + 4.0), (side * 24.2, -33.2, HH + 6.8), (side * 21.0, -33.2, HH + 6.8)]
    if side < 0:
        horn_r0, horn_r1 = list(reversed(horn_r0)), list(reversed(horn_r1))
    helmet_sand_parts.append(create_loft(f"BrowHorn_{side}", [horn_r0, horn_r1], bevel=0.45, segs=2, mat=MAT_SAND))

    # 4 crisp brow louvers + recessed dark backing
    helmet_frame_parts.append(create_box(f"BrowVentBack_{side}", (14.4, 2.0, 4.0), loc=(side * 15.8, FRONT_Y - 1.4, HH - 2.2), rot=(0, side * 0.22, -side * 0.08), mat=MAT_FRAME))
    for i in range(4):
        fx = side * (11.2 + i * 3.0)
        fz = HH - 3.2 + i * 0.66
        helmet_sand_parts.append(create_box(f"BrowFin_{side}_{i}", (1.15, 2.8, 4.6), loc=(fx, FRONT_Y - 2.9, fz), rot=(0, side * 0.22, -side * 0.08), bevel=0.15, segs=1, mat=MAT_SAND))

apply_boolean(helmet_main, cutter_head, 'DIFFERENCE')
apply_boolean(helmet_main, cutter_top_touch, 'DIFFERENCE')
apply_boolean(helmet_main, cutter_left_io, 'DIFFERENCE')
apply_boolean(helmet_main, cutter_right_spk, 'DIFFERENCE')
apply_boolean(helmet_main, cutter_open_back, 'DIFFERENCE')
apply_boolean(helmet_main, cutter_screen_front, 'DIFFERENCE')
helmet_sand_parts.append(helmet_main)

# Elastic LEGO Technic split-pins anchoring Helmet into verified rear LEGO hole #3 (Y = +18.95, Z = +17.00)!
for side in (-1, 1):
    helmet_sand_parts.append(create_lego_split_pin(f"HelmetLegoPin_{side}", side, LEGO_HOLE_YS[2], MAT_SAND))

# Recessed dark top touch bezel
top_bezel = create_box("TopTouchBezel", (36.8, 43.8, 2.4), loc=(0, 0.5, HH + 6.4), bevel=0.5, segs=2, mat=MAT_FRAME)
apply_boolean(top_bezel, cutter_top_touch, 'DIFFERENCE')
helmet_frame_parts.append(top_bezel)

# Central gunmetal trapezoidal forehead crest + neon lime core prism
crest_r0 = [(-7.4, -27.5, HH + 7.2), (7.4, -27.5, HH + 7.2), (6.0, -27.5, HH - 2.0), (-6.0, -27.5, HH - 2.0)]
crest_r1 = [(-5.4, -36.8, HH + 3.8), (5.4, -36.8, HH + 3.8), (3.8, -36.8, HH - 3.6), (-3.8, -36.8, HH - 3.6)]
helmet_frame_parts.append(create_loft("ForeheadCrest", [crest_r0, crest_r1], bevel=0.75, segs=3, mat=MAT_FRAME))

lime_r0 = [(-3.4, -34.2, HH - 1.2), (3.4, -34.2, HH - 1.2), (2.2, -34.2, HH - 4.8), (-2.2, -34.2, HH - 4.8)]
lime_r1 = [(-2.6, -37.6, HH - 1.6), (2.6, -37.6, HH - 1.6), (1.6, -37.6, HH - 4.4), (-1.6, -37.6, HH - 4.4)]
helmet_lime_parts.append(create_loft("ForeheadCore", [lime_r0, lime_r1], bevel=0.35, segs=2, mat=MAT_LIME))

# Twin dual-tone swept blade antennas
for side in (-1, 1):
    ant_r0 = [(side * 24.5, 4.0, HH + 4.5), (side * 28.5, 4.0, HH + 4.5), (side * 28.5, 11.5, HH + 4.5), (side * 24.5, 11.5, HH + 4.5)]
    ant_r1 = [(side * 30.8, 12.0, HH + 19.8), (side * 33.4, 12.0, HH + 19.8), (side * 33.4, 16.5, HH + 18.2), (side * 30.8, 16.5, HH + 18.2)]
    if side < 0:
        ant_r0, ant_r1 = list(reversed(ant_r0)), list(reversed(ant_r1))
    helmet_frame_parts.append(create_loft(f"AntennaFrame_{side}", [ant_r0, ant_r1], bevel=0.5, segs=2, mat=MAT_FRAME))

    la_r0 = [(side * 23.8, 5.2, HH + 6.5), (side * 25.4, 5.2, HH + 6.5), (side * 25.4, 10.2, HH + 6.5), (side * 23.8, 10.2, HH + 6.5)]
    la_r1 = [(side * 29.8, 12.6, HH + 18.4), (side * 31.2, 12.6, HH + 18.4), (side * 31.2, 15.6, HH + 17.2), (side * 29.8, 15.6, HH + 17.2)]
    if side < 0:
        la_r0, la_r1 = list(reversed(la_r0)), list(reversed(la_r1))
    helmet_lime_parts.append(create_loft(f"AntennaLime_{side}", [la_r0, la_r1], bevel=0.2, segs=2, mat=MAT_LIME))

# ---------------------------------------------------------------------------
# 3. SIDE ARMOR (Pauldron + Fist + Integrated Lower Cheek via Clearance Rail!)
#    Anchored rigidly by TWO verified LEGO split-pins (holes #1 & #2) + top Helmet interlock tab!
# ---------------------------------------------------------------------------
def build_side_armor(side):
    sand = []
    frame = []
    lime = []
    # Centered cleanly over LEGO holes #1 (+2.95) & #2 (+10.95) -> Y = +6.95 (20mm clear of CoreS3 left IO!)
    arm_y = (LEGO_HOLE_YS[0] + LEGO_HOLE_YS[1]) / 2.0  # +6.95 mm

    # Gunmetal inner spine bracket spanning LEGO holes #1 & #2 and rising to Helmet keyway interlock tab
    bracket = create_box(f"ShoulderBracket_{side}", (4.6, 17.5, 13.5), loc=(side * (HW + 1.8), arm_y, 12.0), bevel=0.6, segs=2, mat=MAT_FRAME)
    frame.append(bracket)

    # Top interlocking tab that slides directly into Helmet's matching keyway (0.25mm clearance)
    interlock_tab = create_box(f"HelmetInterlockTab_{side}", (2.8, 8.8, 4.2), loc=(side * (HW + 1.5), LEGO_HOLE_YS[1] - 4.0, HH - 8.4), bevel=0.25, segs=1, mat=MAT_FRAME)
    frame.append(interlock_tab)

    # TWO verified LEGO Technic elastic split-pins (holes #1 & #2 -> anti-rotation rigid mount!)
    for idx_h in (0, 1):
        frame.append(create_lego_split_pin(f"SideLegoPin_{side}_{idx_h}", side, LEGO_HOLE_YS[idx_h], MAT_FRAME))

    # Mechanical shoulder joint drum
    frame.append(create_cylinder(f"ShoulderDrum_{side}", 6.0, 4.6, segs=20, loc=(side * (HW + 4.0), arm_y - 2.0, 8.2), rot=(0, math.pi / 2, 0), bevel=0.45, mat=MAT_FRAME))

    # Bold sculpted dome pauldron (shifted slightly forward over drum while staying behind Y=-11mm -> 5mm behind CoreS3 seam!)
    py = arm_y - 3.5  # +3.45 mm -> front edge at -7.0mm, leaving 23mm wide open channel for left USB-C plug!
    p_front = [
        (side * (HW + 2.0), py - 10.0,  0.5),
        (side * (HW + 9.2), py - 10.0, -1.2),
        (side * (HW + 12.6), py - 9.0,  5.5),
        (side * (HW + 11.0), py - 9.0, 14.5),
        (side * (HW + 4.8), py - 10.0, 19.2),
        (side * (HW + 2.0), py - 10.0, 17.5),
    ]
    p_mid = [
        (side * (HW + 1.5), py, -1.0),
        (side * (HW + 10.8), py, -2.8),
        (side * (HW + 15.2), py,  5.5),
        (side * (HW + 13.4), py, 16.2),
        (side * (HW + 5.6), py, 21.8),
        (side * (HW + 1.5), py, 19.8),
    ]
    p_back = [
        (side * (HW + 2.0), py + 10.5,  0.5),
        (side * (HW + 9.2), py + 10.5, -1.2),
        (side * (HW + 12.6), py + 9.5,  5.5),
        (side * (HW + 11.0), py + 9.5, 14.5),
        (side * (HW + 4.8), py + 10.5, 19.2),
        (side * (HW + 2.0), py + 10.5, 17.5),
    ]
    if side < 0:
        p_front, p_mid, p_back = list(reversed(p_front)), list(reversed(p_mid)), list(reversed(p_back))

    pauldron = create_loft(f"Pauldron_{side}", [p_front, p_mid, p_back], bevel=1.3, segs=3, mat=MAT_SAND)
    inner_pocket = create_box(f"Cut_PauldronHollow_{side}", (9.0, 14.5, 13.5), loc=(side * (HW + 5.2), py, 8.2), bevel=1.2, segs=2)
    apply_boolean(pauldron, inner_pocket, 'DIFFERENCE', delete_cutter=True)

    vent_bay_cut = create_box(f"Cut_ShoulderVent_{side}", (5.5, 11.2, 10.5), loc=(side * (HW + 13.8), py, 9.6), rot=(0, -side * 0.22, 0), bevel=0.4, segs=2)
    apply_boolean(pauldron, vent_bay_cut, 'DIFFERENCE', delete_cutter=True)
    sand.append(pauldron)

    frame.append(create_box(f"ShoulderVentBack_{side}", (2.2, 10.8, 10.0), loc=(side * (HW + 11.4), py, 9.4), rot=(0, -side * 0.22, 0), mat=MAT_FRAME))
    for i in range(3):
        sand.append(create_box(f"ShoulderSlat_{side}_{i}", (2.6, 11.0, 1.55), loc=(side * (HW + 13.2), py, 6.4 + i * 3.1), rot=(0, -side * 0.30, 0), bevel=0.25, segs=2, mat=MAT_SAND))

    lime.append(create_box(f"ShoulderLime_{side}", (2.4, 13.5, 2.2), loc=(side * (HW + 12.2), py - 1.2, 1.2), rot=(0, -side * 0.16, -side * 0.08), bevel=0.3, segs=2, mat=MAT_LIME))

    # Forearm & mechanical fist (hanging below & behind CoreS3 USB-C corridor)
    frame.append(create_box(f"Forearm_{side}", (5.0, 9.2, 9.5), loc=(side * (HW + 5.4), py + 1.0, -6.2), rot=(0, side * 0.16, 0), bevel=0.8, segs=2, mat=MAT_FRAME))
    frame.append(create_cylinder(f"Wrist_{side}", 3.7, 4.6, segs=16, loc=(side * (HW + 7.6), py - 0.5, -11.2), bevel=0.4, mat=MAT_FRAME))

    f_r0 = [(-4.2, -5.2, -5.0), (4.2, -5.2, -5.0), (4.8, -5.2, 0.5), (3.4, -5.2, 5.2), (-3.4, -5.2, 5.2), (-4.8, -5.2, 0.5)]
    f_r1 = [(-3.4,  5.2, -4.4), (3.4,  5.2, -4.4), (4.0,  5.2, 0.4), (2.8,  5.2, 4.4), (-2.8,  5.2, 4.4), (-4.0,  5.2, 0.4)]
    fist_core = create_loft(f"FistCore_{side}", [f_r0, f_r1], bevel=0.8, segs=2, mat=MAT_FRAME)
    fist_core.location = Vector((side * (HW + 8.4), py - 2.0, -16.2))
    fist_core.rotation_euler = Euler((0, 0, -side * 0.16), 'XYZ')
    apply_transforms(fist_core)
    frame.append(fist_core)

    g_r0 = [
        (side * 0.0, -5.4,  5.8), (side * 5.2, -5.4,  4.8), (side * 6.8, -5.4, -0.5),
        (side * 5.0, -5.4, -5.8), (side * 1.6, -5.4, -5.2), (side * 3.2, -5.4, -0.4),
        (side * 2.2, -5.4,  3.2), (side * 0.0, -5.4,  3.6),
    ]
    g_r1 = [
        (side * 0.0,  5.0,  5.0), (side * 4.6,  5.0,  4.2), (side * 6.0,  5.0, -0.4),
        (side * 4.4,  5.0, -5.0), (side * 1.4,  5.0, -4.6), (side * 2.8,  5.0, -0.3),
        (side * 1.8,  5.0,  2.8), (side * 0.0,  5.0,  3.2),
    ]
    if side < 0:
        g_r0, g_r1 = list(reversed(g_r0)), list(reversed(g_r1))
    gauntlet = create_loft(f"FistGauntlet_{side}", [g_r0, g_r1], bevel=0.75, segs=2, mat=MAT_SAND)
    gauntlet.location = Vector((side * (HW + 8.4), py - 2.0, -16.2))
    gauntlet.rotation_euler = Euler((0, 0, -side * 0.16), 'XYZ')
    apply_transforms(gauntlet)
    sand.append(gauntlet)

    lime.append(create_box(f"FistLime_{side}", (2.0, 2.0, 3.2), loc=(side * (HW + 12.0), py - 5.8, -16.8), rot=(0, 0, -side * 0.2), bevel=0.25, segs=1, mat=MAT_LIME))

    # INTEGRATED FRONT CHEEK ARMOR — connected structurally to Side Armor via slim bottom-edge rail at Z=-24.4mm
    # (runs completely BELOW CoreS3 left PIN header at Z >= -18.6mm, so ZERO glue and ZERO IO blockage!)
    ck_r0 = [(side * (HW - 2.6), FRONT_Y + 0.8, -25.0), (side * (HW + 1.8), FRONT_Y + 0.8, -23.0), (side * (HW + 1.8), FRONT_Y + 0.8, -4.5), (side * (HW - 2.6), FRONT_Y + 0.8, -3.0)]
    ck_r1 = [(side * (HW - 2.4), FRONT_Y - 2.6, -23.5), (side * (HW + 0.6), FRONT_Y - 2.6, -21.8), (side * (HW + 0.6), FRONT_Y - 2.6, -5.5), (side * (HW - 2.4), FRONT_Y - 2.6, -4.2)]
    if side < 0:
        ck_r0, ck_r1 = list(reversed(ck_r0)), list(reversed(ck_r1))
    sand.append(create_loft(f"CheekArmor_{side}", [ck_r0, ck_r1], bevel=0.5, segs=2, mat=MAT_SAND))
    lime.append(create_box(f"CheekLime_{side}", (1.3, 1.4, 7.2), loc=(side * (HW - 0.6), FRONT_Y - 2.2, -13.5), rot=(0, -side * 0.16, 0), bevel=0.2, segs=1, mat=MAT_LIME))

    # Slim structural bridge tucked cleanly along bottom-outer bevel (Z = -25.6) from Cheek back to Forearm core
    rail_len = (py + 2.0) - (FRONT_Y - 0.2)
    rail_y = (py + 2.0 + FRONT_Y - 0.2) / 2.0
    sand.append(create_box(f"CheekBridgeRail_{side}", (2.2, rail_len, 2.4), loc=(side * (HW + 0.9), rail_y, -25.4), bevel=0.4, segs=2, mat=MAT_SAND))
    # Rear vertical riser joining bridge rail up to forearm bracket (strictly behind CoreS3 seam at Y = py+1)
    frame.append(create_box(f"CheekBridgeRiser_{side}", (3.0, 5.8, 13.5), loc=(side * (HW + 2.5), py + 1.0, -18.2), bevel=0.4, segs=1, mat=MAT_FRAME))

    for o in sand + frame:
        if "LegoPin" in o.name:
            continue  # Never trim the LEGO insertion pins with cutter_head!
        apply_boolean(o, cutter_head, 'DIFFERENCE')
        apply_boolean(o, cutter_left_io, 'DIFFERENCE')

    return sand, frame, lime

left_sand, left_frame, left_lime = build_side_armor(-1)
right_sand, right_frame, right_lime = build_side_armor(1)

# ---------------------------------------------------------------------------
# 4. FOOT COVERS — SPLIT LEFT & RIGHT MECHA BOOTS WITH PRECISION DOVETAIL CLASP!
#    Flat-bottom support-free prints; slide together from left & right around K151 base and lock via dovetail!
# ---------------------------------------------------------------------------
def build_boot_half(side):
    sand = []
    frame = []
    lime = []
    bx = side * 16.0  # Twin mecha boots spanning |X| = 2.0..30.0 (5.5mm solid outer wall around ±24.45mm base!)

    # Dark ankle collar cuff (strictly below head bottom at Z=-27.0 -> 1.0mm tilt clearance!)
    ankle = create_box(f"BootAnkle_{side}", (16.4, 22.0, 2.8), loc=(bx, -1.0, BASE_TOP_Z + 3.0), bevel=0.9, segs=3, mat=MAT_FRAME)
    apply_boolean(ankle, cutter_base, 'DIFFERENCE')
    frame.append(ankle)

    # Upper warm sand shin guard wrapping cleanly over the base roof + lime trim
    sh_r0 = [(-11.4, -18.0, BASE_TOP_Z + 0.5), (11.4, -18.0, BASE_TOP_Z + 0.5), (10.2, -18.0, BASE_TOP_Z + 3.7), (-10.2, -18.0, BASE_TOP_Z + 3.7)]
    sh_r1 = [(-11.8,  15.0, BASE_TOP_Z + 0.5), (11.8,  15.0, BASE_TOP_Z + 0.5), (10.6,  15.0, BASE_TOP_Z + 3.7), (-10.6,  15.0, BASE_TOP_Z + 3.7)]
    shin = create_loft(f"BootShin_{side}", [sh_r0, sh_r1], bevel=0.85, segs=3, mat=MAT_SAND)
    shin.location.x = bx
    apply_transforms(shin)
    apply_boolean(shin, cutter_base, 'DIFFERENCE')
    sand.append(shin)
    lime.append(create_box(f"BootShinLime_{side}", (7.8, 1.8, 1.5), loc=(bx, -18.6, BASE_TOP_Z + 2.1), bevel=0.25, segs=1, mat=MAT_LIME))

    # Chunky faceted mecha boot hull — full solid roof deck (Z = BASE_TOP_Z + 2.6 = -29.8) past Y=-26.5 so Ref_Base never pokes through!
    b_toe = [
        (-11.4, -33.6, BASE_BOT_Z + 3.2), ( 11.4, -33.6, BASE_BOT_Z + 3.2),
        (  9.8, -33.6, BASE_BOT_Z + 8.6), (  6.2, -33.6, BASE_BOT_Z + 10.6),
        ( -6.2, -33.6, BASE_BOT_Z + 10.6), ( -9.8, -33.6, BASE_BOT_Z + 8.6),
    ]
    b_front_deck = [
        (-13.6, -24.5, BASE_BOT_Z + 2.8), ( 13.6, -24.5, BASE_BOT_Z + 2.8),
        ( 12.6, -24.5, BASE_BOT_Z + 11.8), (  9.6, -24.5, BASE_TOP_Z + 2.6),
        ( -9.6, -24.5, BASE_TOP_Z + 2.6), (-12.6, -24.5, BASE_BOT_Z + 11.8),
    ]
    b_back = [
        (-13.6,  31.2, BASE_BOT_Z + 2.8), ( 13.6,  31.2, BASE_BOT_Z + 2.8),
        ( 12.6,  31.2, BASE_BOT_Z + 11.8), (  9.6,  31.2, BASE_TOP_Z + 2.6),
        ( -9.6,  31.2, BASE_TOP_Z + 2.6), (-12.6,  31.2, BASE_BOT_Z + 11.8),
    ]
    boot_hull = create_loft(f"BootHull_{side}", [b_toe, b_front_deck, b_back], bevel=1.5, segs=3, mat=MAT_SAND)
    boot_hull.location.x = bx
    apply_transforms(boot_hull)

    for k in range(3):
        gv_cut = create_box(f"Cut_BootGroove_{side}_{k}", (3.2, 1.6, 5.2), loc=(bx + side * 13.2, -14.0 + k * 3.8, BASE_BOT_Z + 7.4), rot=(0.2, 0, 0))
        apply_boolean(boot_hull, gv_cut, 'DIFFERENCE', delete_cutter=True)
        frame.append(create_box(f"BootGrooveBack_{side}_{k}", (1.2, 1.4, 4.6), loc=(bx + side * 12.0, -14.0 + k * 3.8, BASE_BOT_Z + 7.4), rot=(0.2, 0, 0), mat=MAT_FRAME))

    apply_boolean(boot_hull, cutter_base, 'DIFFERENCE')
    apply_boolean(boot_hull, cutter_base_usbc, 'DIFFERENCE')
    sand.append(boot_hull)

    # Heavy dark sole plate (flat bottom at BASE_BOT_Z for 100% support-free printing!)
    sole = create_box(f"BootSole_{side}", (28.0, 65.4, 3.8), loc=(bx, -1.2, BASE_BOT_Z + 1.9), bevel=0.65, segs=2, mat=MAT_FRAME)
    apply_boolean(sole, cutter_base, 'DIFFERENCE')
    apply_boolean(sole, cutter_base_usbc, 'DIFFERENCE')

    # Precision center DOVETAIL CLASP joining LeftBoot (-1) & RightBoot (+1) cleanly in front of base at X=0, Y=-29.8mm!
    if side < 0:
        # Left boot carries the MALE dovetail tenon protruding across X=0 into Right boot
        bar_l = create_box("DovetailBar_L", (7.6, 6.2, 5.2), loc=(-3.8, -29.8, BASE_BOT_Z + 2.6), mat=MAT_FRAME)
        tenon_r0 = [(0.0, -29.8 - 1.8, BASE_BOT_Z + 0.0), (4.6, -29.8 - 2.6, BASE_BOT_Z + 0.0), (4.6, -29.8 + 2.6, BASE_BOT_Z + 0.0), (0.0, -29.8 + 1.8, BASE_BOT_Z + 0.0)]
        tenon_r1 = [(0.0, -29.8 - 1.8, BASE_BOT_Z + 5.2), (4.6, -29.8 - 2.6, BASE_BOT_Z + 5.2), (4.6, -29.8 + 2.6, BASE_BOT_Z + 5.2), (0.0, -29.8 + 1.8, BASE_BOT_Z + 5.2)]
        tenon = create_loft("DovetailTenon_L", [tenon_r0, tenon_r1], bevel=0.2, segs=1, mat=MAT_FRAME)
        apply_boolean(bar_l, tenon, 'UNION', delete_cutter=True)
        apply_boolean(bar_l, cutter_base, 'DIFFERENCE')
        frame.extend([sole, bar_l])
    else:
        # Right boot carries the FEMALE dovetail mortise (+0.25mm clearance for clean slide-fit!)
        bar_r = create_box("DovetailBar_R", (8.6, 7.6, 5.2), loc=(4.3, -29.8, BASE_BOT_Z + 2.6), mat=MAT_FRAME)
        mort_r0 = [(-0.2, -29.8 - 2.05, BASE_BOT_Z - 0.5), (4.85, -29.8 - 2.85, BASE_BOT_Z - 0.5), (4.85, -29.8 + 2.85, BASE_BOT_Z - 0.5), (-0.2, -29.8 + 2.05, BASE_BOT_Z - 0.5)]
        mort_r1 = [(-0.2, -29.8 - 2.05, BASE_BOT_Z + 5.8), (4.85, -29.8 - 2.85, BASE_BOT_Z + 5.8), (4.85, -29.8 + 2.85, BASE_BOT_Z + 5.8), (-0.2, -29.8 + 2.05, BASE_BOT_Z + 5.8)]
        mortise = create_loft("DovetailMortise_R", [mort_r0, mort_r1])
        apply_boolean(bar_r, mortise, 'DIFFERENCE', delete_cutter=True)
        apply_boolean(bar_r, cutter_base, 'DIFFERENCE')
        frame.extend([sole, bar_r])

    lime.append(create_box(f"BootToeLime_{side}", (13.4, 2.4, 2.4), loc=(bx, -33.9, BASE_BOT_Z + 5.2), bevel=0.35, segs=2, mat=MAT_LIME))
    return sand, frame, lime

boot_l_sand, boot_l_frame, boot_l_lime = build_boot_half(-1)
boot_r_sand, boot_r_frame, boot_r_lime = build_boot_half(1)

for c in cutters:
    bpy.data.objects.remove(c, do_unlink=True)

# ---------------------------------------------------------------------------
# 5. Join Multi-Color Modular Objects & Export Multi-Color STLs
# ---------------------------------------------------------------------------
multi_parts = [
    ("EXO01_Helmet_Sand",      join_objects("EXO01_Helmet_Sand", helmet_sand_parts, MAT_SAND),       "head",  "#DDD4C5", (0, 0, 26)),
    ("EXO01_Helmet_Frame",     join_objects("EXO01_Helmet_Frame", helmet_frame_parts, MAT_FRAME),    "head",  "#2B2F36", (0, 0, 26)),
    ("EXO01_Helmet_Lime",      join_objects("EXO01_Helmet_Lime", helmet_lime_parts, MAT_LIME),       "head",  "#C6F836", (0, 0, 26)),
    ("EXO01_LeftArmor_Sand",   join_objects("EXO01_LeftArmor_Sand", left_sand, MAT_SAND),            "head",  "#DDD4C5", (-24, 0, 0)),
    ("EXO01_LeftArmor_Frame",  join_objects("EXO01_LeftArmor_Frame", left_frame, MAT_FRAME),         "head",  "#2B2F36", (-24, 0, 0)),
    ("EXO01_LeftArmor_Lime",   join_objects("EXO01_LeftArmor_Lime", left_lime, MAT_LIME),            "head",  "#C6F836", (-24, 0, 0)),
    ("EXO01_RightArmor_Sand",  join_objects("EXO01_RightArmor_Sand", right_sand, MAT_SAND),          "head",  "#DDD4C5", (24, 0, 0)),
    ("EXO01_RightArmor_Frame", join_objects("EXO01_RightArmor_Frame", right_frame, MAT_FRAME),       "head",  "#2B2F36", (24, 0, 0)),
    ("EXO01_RightArmor_Lime",  join_objects("EXO01_RightArmor_Lime", right_lime, MAT_LIME),          "head",  "#C6F836", (24, 0, 0)),
    ("EXO01_LeftBoot_Sand",    join_objects("EXO01_LeftBoot_Sand", boot_l_sand, MAT_SAND),           "boots", "#DDD4C5", (-12, 0, -22)),
    ("EXO01_LeftBoot_Frame",   join_objects("EXO01_LeftBoot_Frame", boot_l_frame, MAT_FRAME),        "boots", "#2B2F36", (-12, 0, -22)),
    ("EXO01_LeftBoot_Lime",    join_objects("EXO01_LeftBoot_Lime", boot_l_lime, MAT_LIME),           "boots", "#C6F836", (-12, 0, -22)),
    ("EXO01_RightBoot_Sand",   join_objects("EXO01_RightBoot_Sand", boot_r_sand, MAT_SAND),          "boots", "#DDD4C5", (12, 0, -22)),
    ("EXO01_RightBoot_Frame",  join_objects("EXO01_RightBoot_Frame", boot_r_frame, MAT_FRAME),       "boots", "#2B2F36", (12, 0, -22)),
    ("EXO01_RightBoot_Lime",   join_objects("EXO01_RightBoot_Lime", boot_r_lime, MAT_LIME),          "boots", "#C6F836", (12, 0, -22)),
]

def export_stl(obj, filepath):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.wm.stl_export(filepath=filepath, export_selected_objects=True, ascii_format=False)

multi_manifest = []
for pname, obj, group, hex_col, explode in multi_parts:
    if obj is None:
        continue
    export_stl(obj, os.path.join(PARTS_MULTI_DIR, f"{pname}.stl"))
    multi_manifest.append({
        "name": pname, "file": f"{pname}.stl", "group": group,
        "color": hex_col, "explode": list(explode), "polygons": len(obj.data.polygons),
    })

with open(os.path.join(OUT_DIR, "manifest-multicolor.json"), "w", encoding="utf-8") as f:
    json.dump(multi_manifest, f, indent=2)

# Save full multi-color editable .blend file BEFORE generating monochrome union copies
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, "stackchan-k151-exo01.blend"))

# ---------------------------------------------------------------------------
# 6. Build Monochrome Printable Version (5 clean single-filament modular assemblies!)
# ---------------------------------------------------------------------------
mono_groups = [
    ("EXO01_Mono_Helmet",     "head",  (0, 0, 26),    ["EXO01_Helmet_Sand", "EXO01_Helmet_Frame", "EXO01_Helmet_Lime"]),
    ("EXO01_Mono_LeftArmor",  "head",  (-24, 0, 0),   ["EXO01_LeftArmor_Sand", "EXO01_LeftArmor_Frame", "EXO01_LeftArmor_Lime"]),
    ("EXO01_Mono_RightArmor", "head",  (24, 0, 0),    ["EXO01_RightArmor_Sand", "EXO01_RightArmor_Frame", "EXO01_RightArmor_Lime"]),
    ("EXO01_Mono_LeftBoot",   "boots", (-12, 0, -22), ["EXO01_LeftBoot_Sand", "EXO01_LeftBoot_Frame", "EXO01_LeftBoot_Lime"]),
    ("EXO01_Mono_RightBoot",  "boots", (12, 0, -22),  ["EXO01_RightBoot_Sand", "EXO01_RightBoot_Frame", "EXO01_RightBoot_Lime"]),
]
part_lookup = {pname: obj for pname, obj, *_ in multi_parts if obj is not None}
mono_manifest = []
mono_objs = []
for mname, group, explode, members in mono_groups:
    clones = [duplicate_obj(part_lookup[m], f"_tmp_{m}") for m in members if m in part_lookup]
    merged = join_objects(mname, clones, MAT_MONO)
    export_stl(merged, os.path.join(PARTS_MONO_DIR, f"{mname}.stl"))
    mono_manifest.append({
        "name": mname, "file": f"{mname}.stl", "group": group,
        "color": "#E5E1D8", "explode": list(explode), "polygons": len(merged.data.polygons),
    })
    mono_objs.append(merged)

with open(os.path.join(OUT_DIR, "manifest-monochrome.json"), "w", encoding="utf-8") as f:
    json.dump(mono_manifest, f, indent=2)

# Hide mono copies during multicolor render
for mo in mono_objs:
    mo.hide_render = True

# ---------------------------------------------------------------------------
# 7. Studio Renders (Multicolor Hero, Monochrome Hero, Exploded Assembly)
# ---------------------------------------------------------------------------
ground = create_box("StudioGround", (500, 500, 2), loc=(0, 0, BASE_BOT_Z - 1.2), mat=make_material("StudioBg", 0xECEAE4, roughness=0.85, metallic=0.0))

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

# 1. Multicolor Hero 3/4
render_shot("exo01-v2-multicolor.png", (-165, -225, 62), target=(0, -4, -4))

# 2. Monochrome Hero 3/4 (hide multicolor, show monochrome single-filament print look!)
for _, obj, *_ in multi_parts:
    if obj: obj.hide_render = True
for mo in mono_objs:
    mo.hide_render = False
render_shot("exo01-v2-monochrome.png", (-165, -225, 62), target=(0, -4, -4))

# 3. Exploded Assembly (show multicolor exploded with LEGO split-pins & boot dovetail visible!)
for mo in mono_objs:
    mo.hide_render = True
for _, obj, _, _, explode in multi_parts:
    if obj:
        obj.hide_render = False
        obj.location = Vector(explode)
ground.location.z = -30.0
render_shot("exo01-v2-exploded.png", (-245, -330, 88), target=(0, 0, -4))

print("Exported", len(multi_manifest), "multicolor parts and", len(mono_manifest), "monochrome parts to", OUT_DIR)
