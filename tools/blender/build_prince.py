# Cinderfall — Little Knight Prince (3D, knight mode) — Blender via MCP.
# Rebuilt on ANATOMICAL child proportions: two-segment arms (shoulder/elbow),
# two-segment legs (hip/knee), pelvis mass, tapered torso with shoulder line,
# visible neck, big-headed chibi proportions (~1:4.3 head:body) with an
# OVERSIZED helmet on its own joint (jiggles while walking).
# Front faces Blender -Y (glTF +Z). No mouth anywhere (banned), no cheeks.
import bpy, math, sys
sys.path.insert(0, '/home/user/Ashenfall/tools/blender')
from lib_build import *
from mathutils import Vector

reset()
B = Builder('Prince')

# ---- materials: photo-scanned felt/wood/stone PBR + fabric sheen ----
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
                z += math.sin(u * math.pi * 6) * 0.045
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
    sol = o.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = 0.03
    return B._finish(o, name, matl or capeM, 0)

# ---- LEGS: hip joint -> thigh -> knee joint -> shin -> boot (toe forward) ----
for sgn, nm in ((-1, 'legL'), (1, 'legR')):
    HIP = B.empty(nm, (sgn * 0.28, 0, 1.02))
    B.cyl(nm + '_thigh', (0, 0, -0.21), 0.155, 0.42, pantsM, r2=0.19, verts=12, parent=HIP)
    KNEE = B.empty(nm + 'Knee', (0, 0, -0.42), rot=(0.08, 0, 0), parent=HIP)
    B.cyl(nm + '_shin', (0, 0, -0.20), 0.13, 0.40, pantsM, r2=0.155, verts=12, parent=KNEE)
    B.cyl(nm + '_bootCuff', (0, 0, -0.40), 0.165, 0.15, bootM, r2=0.15, verts=12, parent=KNEE)
    B.box(nm + '_boot', (0, -0.07, -0.48), (0.32, 0.50, 0.20), bootM, bevel=0.06, parent=KNEE)
    B.box(nm + '_sole', (0, -0.06, -0.575), (0.34, 0.52, 0.05), darkM, bevel=0.02, parent=KNEE)

# ---- PELVIS + SKIRT + TORSO (waist -> chest -> shoulder line) ----
B.ico('pelvis', (0, 0, 1.04), 0.34, pantsM, scale=(1.25, 0.85, 0.75))
skirt = B.cyl('tunicSkirt', (0, 0, 1.12), 0.56, 0.36, tunic, r2=0.42, verts=18, bevel=0.03)
for v in skirt.data.vertices:
    a = math.atan2(v.co.y, v.co.x)
    sc = 1 + 0.045 * math.sin(a * 14)
    v.co.x *= sc; v.co.y *= sc
    if v.co.z < -0.12:
        v.co.z += math.sin(a * 14) * 0.03
B.torus('skirtBand', (0, 0, 0.97), 0.55, 0.05, tunicD)
torsoM = B.cyl('torso', (0, 0, 1.50), 0.40, 0.64, tunic, r2=0.50, verts=18, bevel=0.03)
for v in torsoM.data.vertices:
    a = math.atan2(v.co.y, v.co.x)
    sc = 1 + 0.02 * math.sin(a * 9)
    v.co.x *= sc; v.co.y *= sc
B.ico('shoulders', (0, 0, 1.70), 0.30, tunic, scale=(1.8, 0.85, 0.75))
B.box('tabard', (0, -0.44, 1.52), (0.56, 0.10, 0.60), tunicD, bevel=0.04)
for sx in (-1, 1):
    B.box('tabardTrim', (sx * 0.24, -0.48, 1.52), (0.07, 0.06, 0.60), gold, bevel=0.02)
B.torus('belt', (0, 0, 1.24), 0.43, 0.085, darkM)
B.box('buckle', (0, -0.49, 1.24), (0.28, 0.07, 0.19), gold, bevel=0.03)
B.box('beltTip', (0.17, -0.44, 1.08), (0.11, 0.05, 0.24), bootM, rot=(0.15, 0, 0), bevel=0.02)
# neck + scarf at its base
B.cyl('neck', (0, 0, 1.95), 0.15, 0.50, skin, verts=12)
B.torus('scarf', (0, 0, 1.80), 0.26, 0.08, capeM)
B.sphere('scarfKnot', (0, -0.42, 1.72), 0.08, capeM)
cloth_panel('scarfTailL', (-0.11, -0.50, 1.70), 0.14, 0.34, -0.15, 0.015)
cloth_panel('scarfTailR', (0.11, -0.50, 1.70), 0.14, 0.34, -0.15, 0.015)

# ---- ARMS: shoulder joint -> upper arm -> elbow joint -> forearm -> hand ----
for sgn, nm in ((-1, 'armL'), (1, 'armR')):
    SH = B.empty(nm, (sgn * 0.56, 0, 1.70), rot=(-0.10, 0, 0))
    B.ico(nm + '_pauldron', (sgn * 0.04, 0, 0.04), 0.25, steel, scale=(1, 1, 0.82), parent=SH)
    B.cyl(nm + '_upperArm', (sgn * 0.07, 0, -0.20), 0.135, 0.40, tunicD, rot=(0, -sgn * 0.18, 0), r2=0.17, verts=12, parent=SH)
    EL = B.empty(nm + 'Elbow', (sgn * 0.12, 0, -0.40), rot=(-0.38, 0, 0), parent=SH)
    B.cyl(nm + '_forearm', (sgn * 0.03, 0, -0.17), 0.115, 0.34, tunicD, r2=0.14, verts=12, parent=EL)
    B.torus(nm + '_cuff', (sgn * 0.05, 0, -0.32), 0.12, 0.04, tunic, parent=EL)
    B.sphere(nm + '_hand', (sgn * 0.06, -0.02, -0.40), 0.115, skin, parent=EL)

# ---- wooden toy sword in the right forearm's hand (droops down-forward) ----
ER = bpy.data.objects['armRElbow']
B.sphere('pommel', (0.05, 0.0, -0.34), 0.065, gold, parent=ER)
B.cyl('grip', (0.07, -0.04, -0.42), 0.045, 0.24, darkM, rot=(-0.5, 0, 0), verts=10, parent=ER)
B.box('guard', (0.09, -0.12, -0.54), (0.42, 0.09, 0.10), gold, rot=(-0.5, 0, 0), bevel=0.03, parent=ER)
B.box('blade', (0.09, -0.29, -0.87), (0.16, 0.05, 0.72), woodM, rot=(-0.5, 0, 0), bevel=0.02, parent=ER)

# ---- shield strapped to the left forearm, hanging in front ----
EL2 = bpy.data.objects['armLElbow']
B.box('shield', (-0.16, -0.14, -0.30), (0.08, 0.60, 0.74), capeM, bevel=0.03, parent=EL2)
for zz, nm in ((0.03, 'shieldRimTop'), (-0.63, 'shieldRimBot')):
    B.box(nm, (-0.22, -0.14, zz), (0.05, 0.64, 0.09), steelD, bevel=0.02, parent=EL2)
for yy, nm in ((-0.41, 'shieldRimL'), (0.13, 'shieldRimR')):
    B.box(nm, (-0.22, yy, -0.30), (0.05, 0.09, 0.74), steelD, bevel=0.02, parent=EL2)
B.box('shieldDiamond', (-0.215, -0.14, -0.30), (0.04, 0.30, 0.30), whiteM, rot=(0.785, 0, 0), bevel=0.01, parent=EL2)
B.sphere('shieldBoss', (-0.24, -0.14, -0.30), 0.10, steel, parent=EL2)
B.torus('shieldStrap', (-0.04, -0.10, -0.30), 0.15, 0.035, darkM, rot=(0, math.pi / 2, 0), parent=EL2)

# ---- cape: clasp + two layered wavy cloth panels ----
for sx in (-1, 1):
    B.sphere('capeClasp', (sx * 0.32, 0.40, 1.72), 0.075, gold)
cloth_panel('capeTop', (0, 0.47, 1.80), 1.10, 1.05, 0.42, 0.045)
cloth_panel('capeBot', (0, 0.56, 1.34), 1.00, 0.95, 0.52, 0.05)

# ---- HEAD: joint -> face (dot eyes, NO mouth, NO cheeks) + hair ----
H = B.empty('head', (0, 0, 2.24))
B.torus('mailCollar', (0, 0, -0.16), 0.28, 0.07, mailM, parent=H)
B.sphere('face', (0, 0, 0.08), 0.42, skin, parent=H)
for sx in (-1, 1):
    B.ico('hairTuft', (sx * 0.34, 0.18, -0.06), 0.18, hairM, scale=(0.8, 0.8, 1.15), parent=H)
    B.ico('eye', (sx * 0.15, -0.385, 0.14), 0.05, eyeM, scale=(1, 0.3, 1.15), parent=H)
    B.box('cheekGuard', (sx * 0.48, -0.04, -0.14), (0.09, 0.42, 0.42), steel, rot=(0, -sx * 0.15, 0), bevel=0.04, parent=H)
B.ico('hairBack', (0, 0.30, -0.10), 0.21, hairM, scale=(1.1, 0.8, 1.1), parent=H)
B.sphere('nose', (0, -0.40, 0.02), 0.06, skin, parent=H)

# ---- HELMET (own joint for the walking jiggle): oversized dome assembly ----
HJ = B.empty('helmet', (0, 0.12, 0.24), parent=H)
B.sphere('helmet', (0, 0.02, 0.08), 0.60, steel, parent=HJ)
B.cyl('helmetBand', (0, 0.0, 0.06), 0.61, 0.11, steelD, verts=28, parent=HJ)
B.torus('helmetBrim', (0, 0.0, -0.01), 0.65, 0.06, steel, rot=(0.10, 0, 0), parent=HJ)
B.box('nasal', (0, -0.58, -0.10), (0.11, 0.05, 0.38), steelD, rot=(0.10, 0, 0), bevel=0.02, parent=HJ)
B.box('crest', (0, 0.02, 0.62), (0.10, 0.72, 0.19), steelD, rot=(-0.15, 0, 0), bevel=0.025, parent=HJ)
for loc, r, sc, rx in [((0, -0.30, 0.74), 0.19, (0.32, 1.1, 0.9), 0.10), ((0, -0.10, 0.82), 0.21, (0.32, 1.15, 1.0), 0.25),
                       ((0, 0.11, 0.79), 0.19, (0.32, 1.15, 0.95), 0.40), ((0, 0.30, 0.69), 0.17, (0.32, 1.2, 0.85), 0.55),
                       ((0, 0.46, 0.57), 0.14, (0.32, 1.2, 0.8), 0.70)]:
    B.ico('plume', loc, r, capeM, scale=sc, rot=(rx, 0, 0), parent=HJ)
# cheek guards belong to the helmet assembly (they must jiggle with it)
for sx in (-1, 1):
    g = bpy.data.objects.get('cheekGuard') if sx < 0 else bpy.data.objects.get('cheekGuard.001')
    if g is not None:
        g.parent = HJ
        g.location = (sx * 0.48, -0.16, -0.38)

save_export('prince')
print('PRINCE parts', len(B.parts))

# ---- preview renders (front / 3-4 / side / back) ----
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
shoot('front', (0, -6.4, 1.8))
shoot('threequarter', (4.4, -4.8, 2.4))
shoot('side', (6.4, 0, 1.6))
shoot('back', (0, 6.4, 1.8))
mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
for o in bpy.data.objects:
    if o.type == 'MESH':
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            mins = Vector((min(mins.x, wc.x), min(mins.y, wc.y), min(mins.z, wc.z)))
            maxs = Vector((max(maxs.x, wc.x), max(maxs.y, wc.y), max(maxs.z, wc.z)))
print('BBOX min', tuple(round(v, 2) for v in mins), 'max', tuple(round(v, 2) for v in maxs))
print('PRINCE_DONE')
