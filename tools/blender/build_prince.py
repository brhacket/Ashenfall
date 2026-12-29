# Cinderfall — Little Knight Prince (3D) — Blender via MCP.
# Anatomical child proportions, SHORTENED legs, then SCULPTED: parts sharing
# a material inside one limb/body region are joined and voxel-remeshed into
# single smooth clay volumes (no side-by-side primitives). Cloth panels,
# sword/shield and tiny details stay crisp. Helmet oversized, own jiggle
# joint. Front = Blender -Y (glTF +Z). NO mouth, NO cheeks.
import bpy, math, sys
sys.path.insert(0, '/home/user/Ashenfall/tools/blender')
from lib_build import *
from mathutils import Vector

reset()
B = Builder('Prince')

def F(name, col, amp=0.16, seed=7, cell=5):
    return mat(name, tex=make_image(name + 'Tex', 128, felt_painter(col, amp, cell), seed))
def P(name, col, seed=7):
    return mat(name, tex=make_image(name + 'Tex', 128, plank_painter(col), seed))

skin   = F('pr_skin',   (0.95, 0.79, 0.60), 0.08, 101)
tunic  = F('pr_tunic',  (0.30, 0.46, 0.74), 0.16, 102, cell=2)
tunicD = F('pr_tunicD', (0.21, 0.35, 0.60), 0.16, 103, cell=2)
capeM  = F('pr_cape',   (0.64, 0.22, 0.19), 0.18, 104, cell=2)
pantsM = F('pr_pants',  (0.40, 0.32, 0.24), 0.18, 105, cell=2)
hairM  = F('pr_hair',   (0.44, 0.31, 0.18), 0.20, 106)
whiteM = F('pr_white',  (0.93, 0.89, 0.81), 0.10, 108)
bootM  = P('pr_boot',   (0.45, 0.30, 0.17), 109)
darkM  = P('pr_dark',   (0.28, 0.19, 0.12), 110)
woodM  = P('pr_wood',   (0.74, 0.57, 0.34), 111)
steel  = mat('pr_steel', tex=make_image('pr_steelTex', 128, felt_painter((0.62, 0.65, 0.68), 0.10, 3), 113), rough=0.38, metal=0.9, nstr=0.35)
steelD = mat('pr_steelD', tex=make_image('pr_steelDTex', 128, felt_painter((0.36, 0.38, 0.41), 0.12, 3), 114), rough=0.52, metal=0.85, nstr=0.35)
gold   = mat('pr_gold', color=(0.72, 0.52, 0.18), rough=0.35, metal=0.9)
eyeM   = mat('pr_eye', color=(0.05, 0.04, 0.04), rough=0.3)
mailM  = F('pr_mail', (0.46, 0.48, 0.51), 0.26, 112, cell=2)

def clothify(m, col, w=0.7):
    bsdf = m.node_tree.nodes['Principled BSDF']
    for key in ('Sheen Weight', 'Sheen'):
        if key in bsdf.inputs:
            bsdf.inputs[key].default_value = w
            break
    if 'Sheen Color' in bsdf.inputs:
        bsdf.inputs['Sheen Color'].default_value = (*col, 1.0)
    if 'Sheen Roughness' in bsdf.inputs:
        bsdf.inputs['Sheen Roughness'].default_value = 0.5
    bsdf.inputs['Roughness'].default_value = 1.0

clothify(tunic, (0.45, 0.62, 0.95))
clothify(tunicD, (0.35, 0.50, 0.85))
clothify(capeM, (0.88, 0.42, 0.36))
clothify(pantsM, (0.58, 0.48, 0.38))

def cloth_panel(name, top_center, width, length, tilt, wave_amp=0.04, matl=None):
    cols, rows = 10, 7
    tc = Vector(top_center)
    verts, uvs = [], []
    for r in range(rows + 1):
        t = r / rows
        for c in range(cols + 1):
            u = c / cols
            x = tc.x + (u - 0.5) * width * (1 + 0.15 * t)
            fold = math.sin(u * math.pi * 5 + t * 2.2) * wave_amp * t
            y = tc.y + math.sin(tilt) * t * length + fold
            z = tc.z - math.cos(tilt) * t * length + math.sin(u * math.pi * 5 + 1.3) * wave_amp * 0.6 * t
            if r == rows:
                z += math.sin(u * math.pi * 6) * 0.04
            verts.append((x, y, z)); uvs.append((u, 1 - t))
    faces = []
    for r in range(rows):
        for c in range(cols):
            a = r * (cols + 1) + c
            faces.append((a, a + 1, a + cols + 2, a + cols + 1))
    me = bpy.data.meshes.new(name + 'Mesh')
    me.from_pydata(verts, [], faces); me.update()
    uv = me.uv_layers.new(name='UVMap')
    for loop in me.loops:
        uv.data[loop.index].uv = uvs[loop.vertex_index]
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    sol = o.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = 0.025
    return B._finish(o, name, matl or capeM, 0)

# ---- LEGS (shortened): hip(1.38) -> thigh -> knee(0.72) -> shin -> boot ----
for sgn, nm in ((-1, 'legL'), (1, 'legR')):
    HIP = B.empty(nm, (sgn * 0.24, 0, 1.38))
    B.cyl(nm + '_thigh', (0, 0, -0.33), 0.15, 0.66, pantsM, r2=0.185, verts=12, parent=HIP)
    KNEE = B.empty(nm + 'Knee', (0, 0, -0.66), rot=(0.06, 0, 0), parent=HIP)
    B.cyl(nm + '_shin', (0, 0, -0.29), 0.12, 0.58, pantsM, r2=0.145, verts=12, parent=KNEE)
    B.cyl(nm + '_bootCuff', (0, 0, -0.55), 0.15, 0.14, bootM, r2=0.14, verts=12, parent=KNEE)
    B.box(nm + '_boot', (0, -0.08, -0.63), (0.28, 0.46, 0.19), bootM, bevel=0.05, parent=KNEE)
    B.box(nm + '_sole', (0, -0.07, -0.695), (0.30, 0.48, 0.05), darkM, bevel=0.02, parent=KNEE)

# ---- PELVIS -> waist -> chest -> shoulders (hip 1.38 / waist 1.76 / shoulder 2.28) ----
B.ico('pelvis', (0, 0, 1.46), 0.30, pantsM, scale=(1.3, 0.85, 0.75))
skirt = B.cyl('tunicSkirt', (0, 0, 1.52), 0.50, 0.42, tunic, r2=0.38, verts=18, bevel=0.03)
for v in skirt.data.vertices:
    a = math.atan2(v.co.y, v.co.x)
    sc = 1 + 0.045 * math.sin(a * 14)
    v.co.x *= sc; v.co.y *= sc
    if v.co.z < -0.12:
        v.co.z += math.sin(a * 14) * 0.03
B.torus('skirtBand', (0, 0, 1.33), 0.49, 0.045, tunicD)
torsoM = B.cyl('torso', (0, 0, 2.01), 0.36, 0.78, tunic, r2=0.46, verts=18, bevel=0.03)
for v in torsoM.data.vertices:
    a = math.atan2(v.co.y, v.co.x)
    sc = 1 + 0.02 * math.sin(a * 9)
    v.co.x *= sc; v.co.y *= sc
B.ico('shoulders', (0, 0, 2.28), 0.24, tunic, scale=(1.9, 0.8, 0.7))
B.box('tabard', (0, -0.40, 2.06), (0.46, 0.09, 0.58), tunicD, bevel=0.03)
for sx in (-1, 1):
    B.box('tabardTrim', (sx * 0.20, -0.435, 2.06), (0.06, 0.05, 0.58), gold, bevel=0.02)
B.torus('belt', (0, 0, 1.76), 0.38, 0.07, darkM)
B.box('buckle', (0, -0.43, 1.76), (0.22, 0.06, 0.16), gold, bevel=0.03)
B.box('beltTip', (0.14, -0.40, 1.62), (0.10, 0.04, 0.20), bootM, rot=(0.15, 0, 0), bevel=0.02)
B.cyl('neck', (0, 0, 2.38), 0.11, 0.30, skin, verts=12)
B.torus('scarf', (0, 0, 2.32), 0.20, 0.06, capeM)
B.sphere('scarfKnot', (0, -0.30, 2.26), 0.065, capeM)
cloth_panel('scarfTailL', (-0.09, -0.47, 2.24), 0.11, 0.28, -0.12, 0.012)
cloth_panel('scarfTailR', (0.09, -0.47, 2.24), 0.11, 0.28, -0.12, 0.012)

# ---- ARMS: shoulder(2.28) -> upper arm -> elbow -> forearm -> hand ----
for sgn, nm in ((-1, 'armL'), (1, 'armR')):
    SH = B.empty(nm, (sgn * 0.48, 0, 2.28), rot=(-0.08, 0, 0))
    B.ico(nm + '_pauldron', (sgn * 0.03, 0, 0.03), 0.20, steel, scale=(1, 1, 0.82), parent=SH)
    B.cyl(nm + '_upperArm', (sgn * 0.05, 0, -0.27), 0.105, 0.54, tunicD, rot=(0, -sgn * 0.10, 0), r2=0.135, verts=12, parent=SH)
    EL = B.empty(nm + 'Elbow', (sgn * 0.09, 0, -0.54), rot=(-0.30, 0, 0), parent=SH)
    B.cyl(nm + '_forearm', (sgn * 0.02, 0, -0.26), 0.09, 0.52, tunicD, r2=0.115, verts=12, parent=EL)
    B.torus(nm + '_cuff', (sgn * 0.03, 0, -0.48), 0.095, 0.035, tunic, parent=EL)
    B.sphere(nm + '_hand', (sgn * 0.04, -0.02, -0.58), 0.095, skin, parent=EL)

ER = bpy.data.objects['armRElbow']
B.sphere('pommel', (0.03, -0.01, -0.52), 0.055, gold, parent=ER)
B.cyl('grip', (0.05, -0.04, -0.60), 0.04, 0.22, darkM, rot=(-0.5, 0, 0), verts=10, parent=ER)
B.box('guard', (0.06, -0.10, -0.70), (0.36, 0.08, 0.09), gold, rot=(-0.5, 0, 0), bevel=0.03, parent=ER)
B.box('blade', (0.06, -0.24, -1.02), (0.14, 0.045, 0.66), woodM, rot=(-0.5, 0, 0), bevel=0.02, parent=ER)

EL2 = bpy.data.objects['armLElbow']
B.box('shield', (-0.14, -0.16, -0.34), (0.07, 0.52, 0.64), capeM, bevel=0.03, parent=EL2)
for zz, nm in ((0.0, 'shieldRimTop'), (-0.68, 'shieldRimBot')):
    B.box(nm, (-0.19, -0.16, zz), (0.045, 0.56, 0.08), steelD, bevel=0.02, parent=EL2)
for yy, nm in ((-0.40, 'shieldRimL'), (0.08, 'shieldRimR')):
    B.box(nm, (-0.19, yy, -0.34), (0.045, 0.08, 0.64), steelD, bevel=0.02, parent=EL2)
B.box('shieldDiamond', (-0.185, -0.16, -0.34), (0.035, 0.26, 0.26), whiteM, rot=(0.785, 0, 0), bevel=0.01, parent=EL2)
B.sphere('shieldBoss', (-0.21, -0.16, -0.34), 0.09, steel, parent=EL2)
B.torus('shieldStrap', (-0.03, -0.10, -0.34), 0.13, 0.03, darkM, rot=(0, math.pi / 2, 0), parent=EL2)

for sx in (-1, 1):
    B.sphere('capeClasp', (sx * 0.26, 0.34, 2.28), 0.06, gold)
cloth_panel('capeTop', (0, 0.40, 2.38), 0.92, 0.95, 0.40, 0.04)
cloth_panel('capeBot', (0, 0.48, 1.82), 0.84, 0.85, 0.50, 0.045)

# ---- HEAD (joint z2.44; face r0.28 center local +0.30 = H/6 head) ----
H = B.empty('head', (0, 0, 2.44))
B.torus('mailCollar', (0, 0, -0.06), 0.20, 0.05, mailM, parent=H)
B.sphere('face', (0, 0, 0.30), 0.28, skin, parent=H)
for sx in (-1, 1):
    B.ico('hairTuft', (sx * 0.22, 0.12, 0.26), 0.12, hairM, scale=(0.8, 0.8, 1.15), parent=H)
    B.ico('eye', (sx * 0.10, -0.255, 0.33), 0.035, eyeM, scale=(1, 0.3, 1.15), parent=H)
B.ico('hairBack', (0, 0.20, 0.24), 0.14, hairM, scale=(1.1, 0.8, 1.1), parent=H)
B.sphere('nose', (0, -0.27, 0.27), 0.04, skin, parent=H)

HJ = B.empty('helmet', (0, 0.08, 0.16), parent=H)
B.sphere('helmet', (0, 0.02, 0.28), 0.38, steel, parent=HJ)
B.cyl('helmetBand', (0, 0.01, 0.27), 0.39, 0.08, steelD, verts=28, parent=HJ)
B.torus('helmetBrim', (0, 0.01, 0.21), 0.40, 0.045, steel, rot=(0.10, 0, 0), parent=HJ)
B.box('nasal', (0, -0.395, 0.11), (0.08, 0.04, 0.26), steelD, rot=(0.10, 0, 0), bevel=0.015, parent=HJ)
B.box('crest', (0, 0.02, 0.64), (0.07, 0.52, 0.14), steelD, rot=(-0.15, 0, 0), bevel=0.02, parent=HJ)
for sx in (-1, 1):
    B.box('cheekGuard', (sx * 0.30, -0.06, 0.0), (0.07, 0.30, 0.30), steel, rot=(0, -sx * 0.15, 0), bevel=0.03, parent=HJ)
for loc, r, sc, rx in [((0, -0.26, 0.64), 0.14, (0.32, 1.1, 0.9), 0.10), ((0, -0.10, 0.72), 0.16, (0.32, 1.15, 1.0), 0.25),
                       ((0, 0.07, 0.68), 0.14, (0.32, 1.15, 0.95), 0.40), ((0, 0.23, 0.58), 0.12, (0.32, 1.2, 0.85), 0.55),
                       ((0, 0.37, 0.46), 0.10, (0.32, 1.2, 0.8), 0.70)]:
    B.ico('plume', loc, r, capeM, scale=sc, rot=(rx, 0, 0), parent=HJ)

# ---- SCULPT: join same-material parts per body region, voxel-remesh into
# single smooth clay volumes (the "don't just place figures side by side" pass).
EXCLUDE = ('cape', 'scarfTail', 'shield', 'blade', 'guard', 'grip', 'pommel')
def sculpt(voxel=0.036):
    groups = {}
    for o in list(bpy.data.objects):
        if o.type != 'MESH':
            continue
        if any(o.name.startswith(x) for x in EXCLUDE):
            continue
        if min(o.dimensions) < 0.09 and not o.name.startswith('plume'):  # thin details stay crisp; plume melts into one crest
            continue
        root_name = 'Prince'
        node, seen = o.parent, 0
        while node is not None and seen < 8:
            if node.name in ('armL', 'armR', 'legL', 'legR', 'head', 'helmet'):
                root_name = node.name
                break
            node = node.parent; seen += 1
        mat_name = o.data.materials[0].name if o.data.materials else ''
        groups.setdefault((root_name, mat_name), []).append(o)
    for (root_name, mat_name), objs in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        m = bpy.context.view_layer.objects.active
        m.data.remesh_voxel_size = voxel
        m.data.remesh_voxel_adaptivity = 0.1
        bpy.ops.object.voxel_remesh()
        sm = m.modifiers.new('claySmooth', 'SMOOTH')
        sm.factor = 0.6; sm.iterations = 4
        if m.data.uv_layers:
            m.data.uv_layers.remove(m.data.uv_layers.active)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.02)
        bpy.ops.object.mode_set(mode='OBJECT')
        print('SCULPTED', m.name, 'from', len(objs), 'parts')
sculpt()

save_export('prince')
print('PRINCE parts', len(B.parts))

# ---- preview renders ----
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 16
scene.cycles.use_denoising = False
scene.render.resolution_x = scene.render.resolution_y = 512
w = bpy.data.worlds.new('W'); w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.62, 0.72, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.7
scene.world = w
sun_d = bpy.data.lights.new('sun', 'SUN'); sun_d.energy = 3.0
sun = bpy.data.objects.new('sun', sun_d); scene.collection.objects.link(sun)
sun.rotation_euler = (math.radians(50), 0, math.radians(30))
cam_d = bpy.data.cameras.new('cam'); cam_d.lens = 50
cam = bpy.data.objects.new('cam', cam_d); scene.collection.objects.link(cam)
scene.camera = cam
target = Vector((0, 0, 1.55))
def shoot(name, loc):
    cam.location = loc
    cam.rotation_euler = (target - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = f'/tmp/prince_{name}.png'
    bpy.ops.render.render(write_still=True)
    print('RENDERED', name)
shoot('front', (0, -7.2, 1.9))
shoot('threequarter', (5.0, -5.2, 2.4))
shoot('side', (7.2, 0, 1.8))
shoot('back', (0, 7.2, 1.9))
mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
for o in bpy.data.objects:
    if o.type == 'MESH':
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            mins = Vector((min(mins.x, wc.x), min(mins.y, wc.y), min(mins.z, wc.z)))
            maxs = Vector((max(maxs.x, wc.x), max(maxs.y, wc.y), max(maxs.z, wc.z)))
print('BBOX min', tuple(round(v, 2) for v in mins), 'max', tuple(round(v, 2) for v in maxs))
print('PRINCE_DONE')
