# Cinderfall — Little Knight Prince (3D, knight mode, CHIBI proportions) — Blender via MCP.
# Big helmet/head (~40% of height), tiny stubby body: short legs, short torso,
# droopy wooden sword, shield, red cape + plume. Arms/legs/head are joint
# empties so Three.js can swing them on the existing walk cycle.
# Front faces Blender -Y (glTF +Z).
import bpy, math, sys
sys.path.insert(0, '/home/user/Ashenfall/tools/blender')
from lib_build import *
from mathutils import Vector

reset()
B = Builder('Prince')

# ---- materials: handmade felt + worn steel + wood ----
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
    # Real cloth tell: strong sheen (soft fuzz rim at grazing angles), rough 1.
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
    # Wavy hanging cloth: subdivided grid with sine folds + scalloped hem,
    # solidified thin. tilt>0 leans the hem backwards (+Y), <0 forwards.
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


# ---- stubby legs (joint empties at hips, z=0.78) + chunky boots ----
for sgn, nm in ((-1, 'legL'), (1, 'legR')):
    J = B.empty(nm, (sgn * 0.32, 0, 0.78))
    B.cyl(nm + '_pants', (0, 0, -0.31), 0.17, 0.54, pantsM, r2=0.20, verts=12, parent=J)
    B.cyl(nm + '_bootCuff', (0, 0, -0.58), 0.20, 0.14, bootM, r2=0.185, verts=12, parent=J)
    B.box(nm + '_boot', (0, -0.08, -0.66), (0.36, 0.54, 0.22), bootM, bevel=0.06, parent=J)
    B.box(nm + '_sole', (0, -0.07, -0.755), (0.36, 0.54, 0.05), darkM, bevel=0.02, parent=J)

# ---- tiny torso: skirt, barrel tunic, tabard, belt, scarf ----
skirt = B.cyl('tunicSkirt', (0, 0, 1.00), 0.58, 0.34, tunic, r2=0.44, verts=18, bevel=0.03)
for v in skirt.data.vertices:
    a = math.atan2(v.co.y, v.co.x)
    sc = 1 + 0.045 * math.sin(a * 14)
    v.co.x *= sc; v.co.y *= sc
    if v.co.z < -0.15:
        v.co.z += math.sin(a * 14) * 0.03
B.torus('skirtBand', (0, 0, 0.86), 0.57, 0.05, tunicD)
torsoM = B.cyl('torso', (0, 0, 1.32), 0.40, 0.62, tunic, r2=0.52, verts=18, bevel=0.03)
for v in torsoM.data.vertices:
    a = math.atan2(v.co.y, v.co.x)
    sc = 1 + 0.02 * math.sin(a * 9)
    v.co.x *= sc; v.co.y *= sc
B.ico('shoulders', (0, 0, 1.56), 0.30, tunic, scale=(1.75, 0.85, 0.8))
B.box('tabard', (0, -0.47, 1.36), (0.58, 0.10, 0.56), tunicD, bevel=0.04)
for sx in (-1, 1):
    B.box('tabardTrim', (sx * 0.25, -0.51, 1.36), (0.07, 0.06, 0.56), gold, bevel=0.02)
B.torus('belt', (0, 0, 1.08), 0.44, 0.09, darkM)
B.box('buckle', (0, -0.52, 1.08), (0.30, 0.07, 0.20), gold, bevel=0.03)
B.box('beltTip', (0.18, -0.46, 0.96), (0.12, 0.05, 0.26), bootM, rot=(0.15, 0, 0), bevel=0.02)
B.torus('scarf', (0, 0, 1.66), 0.28, 0.085, capeM)
B.sphere('scarfKnot', (0, -0.48, 1.58), 0.09, capeM)
cloth_panel('scarfTailL', (-0.13, -0.52, 1.60), 0.15, 0.36, -0.18, 0.015)
cloth_panel('scarfTailR', (0.13, -0.52, 1.60), 0.15, 0.36, -0.18, 0.015)
B.cyl('neck', (0, 0, 1.92), 0.17, 0.44, skin, verts=12)

# ---- short arms (joint empties at shoulders, z=1.52) + pauldrons ----
for sgn, nm in ((-1, 'armL'), (1, 'armR')):
    J = B.empty(nm, (sgn * 0.64, 0, 1.52), rot=(-0.16, 0, 0))
    B.ico(nm + '_pauldron', (sgn * 0.04, 0, 0.03), 0.26, steel, scale=(1, 1, 0.82), parent=J)
    B.cyl(nm + '_sleeve', (sgn * 0.08, 0, -0.24), 0.145, 0.42, tunicD, rot=(0, -sgn * 0.34, 0), r2=0.185, verts=12, parent=J)
    B.torus(nm + '_cuff', (sgn * 0.14, 0, -0.43), 0.135, 0.04, tunic, parent=J)
    B.sphere(nm + '_hand', (sgn * 0.17, 0, -0.50), 0.13, skin, parent=J)

# ---- wooden toy sword in the +X hand (droops down-forward) ----
ARM_R = bpy.data.objects['armR']
B.sphere('pommel', (0.13, 0.02, -0.44), 0.07, gold, parent=ARM_R)
B.cyl('grip', (0.15, -0.03, -0.53), 0.045, 0.24, darkM, rot=(-0.5, 0, 0), verts=10, parent=ARM_R)
B.box('guard', (0.17, -0.10, -0.65), (0.44, 0.09, 0.10), gold, rot=(-0.5, 0, 0), bevel=0.03, parent=ARM_R)
B.box('blade', (0.17, -0.27, -0.97), (0.17, 0.05, 0.76), woodM, rot=(-0.5, 0, 0), bevel=0.02, parent=ARM_R)

# ---- shield on the -X arm ----
ARM_L = bpy.data.objects['armL']
B.box('shield', (-0.26, -0.16, -0.42), (0.08, 0.64, 0.78), capeM, bevel=0.03, parent=ARM_L)
for zz, nm in ((-0.07, 'shieldRimTop'), (-0.77, 'shieldRimBot')):
    B.box(nm, (-0.32, -0.16, zz), (0.05, 0.68, 0.09), steelD, bevel=0.02, parent=ARM_L)
for yy, nm in ((-0.47, 'shieldRimL'), (0.15, 'shieldRimR')):
    B.box(nm, (-0.32, yy, -0.42), (0.05, 0.09, 0.82), steelD, bevel=0.02, parent=ARM_L)
B.box('shieldDiamond', (-0.315, -0.16, -0.42), (0.04, 0.32, 0.32), whiteM, rot=(0.785, 0, 0), bevel=0.01, parent=ARM_L)
B.sphere('shieldBoss', (-0.34, -0.16, -0.42), 0.11, steel, parent=ARM_L)
B.torus('shieldStrap', (-0.08, -0.06, -0.42), 0.17, 0.035, darkM, rot=(0, math.pi / 2, 0), parent=ARM_L)

# ---- cape: clasp + stepped panels down the back ----
for sx in (-1, 1):
    B.sphere('capeClasp', (sx * 0.36, 0.44, 1.66), 0.08, gold)
cloth_panel('capeTop', (0, 0.48, 1.68), 1.15, 1.02, 0.40, 0.045)
cloth_panel('capeBot', (0, 0.58, 1.24), 1.05, 0.92, 0.50, 0.05)

# ---- head joint: BIG chibi head peeking under a big helmet ----
H = B.empty('head', (0, 0, 2.06))
HJ = B.empty('helmet', (0, 0.12, 0.22), parent=H)
B.torus('mailCollar', (0, 0, -0.14), 0.33, 0.08, mailM, parent=H)
B.sphere('face', (0, 0, 0.03), 0.47, skin, parent=H)
for sx in (-1, 1):
    B.ico('hairTuft', (sx * 0.40, 0.21, -0.11), 0.22, hairM, scale=(0.8, 0.8, 1.15), parent=H)
    B.ico('eye', (sx * 0.17, -0.445, 0.08), 0.055, eyeM, scale=(1, 0.3, 1.15), parent=H)
    B.box('cheekGuard', (sx * 0.52, -0.04, -0.14), (0.09, 0.44, 0.44), steel, rot=(0, -sx * 0.15, 0), bevel=0.04, parent=HJ)
B.ico('hairBack', (0, 0.36, -0.14), 0.25, hairM, scale=(1.1, 0.8, 1.1), parent=H)
B.sphere('nose', (0, -0.46, -0.08), 0.07, skin, parent=H)
# helmet: dome + band + brim + nasal + crest with plume
B.sphere('helmet', (0, 0.04, 0.12), 0.63, steel, parent=HJ)
B.cyl('helmetBand', (0, 0.02, 0.10), 0.64, 0.11, steelD, verts=28, parent=HJ)
B.torus('helmetBrim', (0, 0.0, 0.03), 0.68, 0.065, steel, rot=(0.10, 0, 0), parent=HJ)
B.box('nasal', (0, -0.61, -0.10), (0.12, 0.05, 0.40), steelD, rot=(0.10, 0, 0), bevel=0.02, parent=HJ)
B.box('crest', (0, 0.02, 0.68), (0.10, 0.78, 0.20), steelD, rot=(-0.15, 0, 0), bevel=0.025, parent=HJ)
for loc, r, sc, rx in [((0, -0.34, 0.79), 0.20, (0.32, 1.1, 0.9), 0.10), ((0, -0.12, 0.87), 0.22, (0.32, 1.15, 1.0), 0.25),
                       ((0, 0.12, 0.84), 0.20, (0.32, 1.15, 0.95), 0.40), ((0, 0.32, 0.74), 0.18, (0.32, 1.2, 0.85), 0.55),
                       ((0, 0.50, 0.61), 0.15, (0.32, 1.2, 0.8), 0.70)]:
    B.ico('plume', loc, r, capeM, scale=sc, rot=(rx, 0, 0), parent=HJ)

save_export('prince')
print('PRINCE parts', len(B.parts))

# ---- quick Cycles preview renders (front / 3-4 / side) for QA ----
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
target = Vector((0, 0, 1.35))
def shoot(name, loc):
    cam.location = loc
    cam.rotation_euler = (target - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = f'/tmp/prince_{name}.png'
    bpy.ops.render.render(write_still=True)
    print('RENDERED', name)
shoot('front', (0, -6.2, 1.6))
shoot('threequarter', (4.2, -4.6, 2.2))
shoot('side', (6.2, 0, 1.5))
shoot('back', (0, 6.2, 1.6))
mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
for o in bpy.data.objects:
    if o.type == 'MESH':
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            mins = Vector((min(mins.x, wc.x), min(mins.y, wc.y), min(mins.z, wc.z)))
            maxs = Vector((max(maxs.x, wc.x), max(maxs.y, wc.y), max(maxs.z, wc.z)))
print('BBOX min', tuple(round(v, 2) for v in mins), 'max', tuple(round(v, 2) for v in maxs))
print('PRINCE_DONE')
