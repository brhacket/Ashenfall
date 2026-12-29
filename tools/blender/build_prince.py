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
tunic  = F('pr_tunic',  (0.30, 0.46, 0.74), 0.16, 102)
tunicD = F('pr_tunicD', (0.21, 0.35, 0.60), 0.16, 103)
capeM  = F('pr_cape',   (0.64, 0.22, 0.19), 0.18, 104)
pantsM = F('pr_pants',  (0.40, 0.32, 0.24), 0.18, 105)
hairM  = F('pr_hair',   (0.44, 0.31, 0.18), 0.20, 106)
pinkM  = F('pr_cheek',  (0.93, 0.56, 0.48), 0.10, 107)
whiteM = F('pr_white',  (0.93, 0.89, 0.81), 0.10, 108)
bootM  = P('pr_boot',   (0.45, 0.30, 0.17), 109)
darkM  = P('pr_dark',   (0.28, 0.19, 0.12), 110)
woodM  = P('pr_wood',   (0.74, 0.57, 0.34), 111)
steel  = mat('pr_steel', color=(0.60, 0.63, 0.67), rough=0.36, metal=0.9)
steelD = mat('pr_steelD', color=(0.34, 0.36, 0.39), rough=0.5, metal=0.85)
gold   = mat('pr_gold', color=(0.72, 0.52, 0.18), rough=0.35, metal=0.9)
eyeM   = mat('pr_eye', color=(0.05, 0.04, 0.04), rough=0.3)
mailM  = F('pr_mail', (0.46, 0.48, 0.51), 0.26, 112, cell=2)

# ---- stubby legs (joint empties at hips, z=0.78) + chunky boots ----
for sgn, nm in ((-1, 'legL'), (1, 'legR')):
    J = B.empty(nm, (sgn * 0.30, 0, 0.78))
    B.cyl(nm + '_pants', (0, 0, -0.30), 0.15, 0.52, pantsM, r2=0.19, verts=12, parent=J)
    B.torus(nm + '_kneeWrap', (0, 0, -0.44), 0.16, 0.045, darkM, parent=J)
    B.cyl(nm + '_bootCuff', (0, 0, -0.56), 0.185, 0.14, bootM, r2=0.17, verts=12, parent=J)
    B.box(nm + '_boot', (0, -0.08, -0.66), (0.34, 0.52, 0.22), bootM, bevel=0.06, parent=J)
    B.box(nm + '_toeCap', (0, -0.27, -0.69), (0.32, 0.14, 0.16), darkM, bevel=0.05, parent=J)
    B.box(nm + '_sole', (0, -0.07, -0.755), (0.36, 0.54, 0.05), darkM, bevel=0.02, parent=J)

# ---- tiny torso: skirt, barrel tunic, tabard, belt, scarf ----
B.cyl('tunicSkirt', (0, 0, 0.92), 0.56, 0.50, tunic, r2=0.44, verts=18, bevel=0.03)
B.torus('skirtBand', (0, 0, 0.70), 0.55, 0.05, tunicD)
B.cyl('torso', (0, 0, 1.32), 0.46, 0.62, tunic, r2=0.50, verts=18, bevel=0.03)
B.box('tabard', (0, -0.47, 1.36), (0.58, 0.10, 0.56), tunicD, bevel=0.04)
for sx in (-1, 1):
    B.box('tabardTrim', (sx * 0.25, -0.51, 1.36), (0.07, 0.06, 0.56), gold, bevel=0.02)
B.torus('belt', (0, 0, 1.08), 0.50, 0.09, darkM)
B.box('buckle', (0, -0.55, 1.08), (0.30, 0.07, 0.20), gold, bevel=0.03)
B.box('beltTip', (0.18, -0.52, 0.92), (0.12, 0.05, 0.26), bootM, rot=(0.15, 0, 0), bevel=0.02)
B.torus('scarf', (0, 0, 1.66), 0.28, 0.085, capeM)
B.sphere('scarfKnot', (0, -0.48, 1.58), 0.09, capeM)
for sx in (-1, 1):
    B.box('scarfTail', (sx * 0.13, -0.55, 1.38), (0.15, 0.05, 0.36), capeM, rot=(0.08, -sx * 0.22, 0), bevel=0.02)
B.cyl('neck', (0, 0, 1.70), 0.16, 0.22, skin, verts=12)

# ---- short arms (joint empties at shoulders, z=1.52) + pauldrons ----
for sgn, nm in ((-1, 'armL'), (1, 'armR')):
    J = B.empty(nm, (sgn * 0.60, 0, 1.52))
    B.ico(nm + '_pauldron', (sgn * 0.03, 0, 0.03), 0.26, steel, scale=(1, 1, 0.82), parent=J)
    B.cyl(nm + '_sleeve', (sgn * 0.05, 0, -0.24), 0.13, 0.42, tunic, rot=(0, -sgn * 0.12, 0), r2=0.17, verts=12, parent=J)
    B.torus(nm + '_cuff', (sgn * 0.09, 0, -0.43), 0.135, 0.04, tunicD, parent=J)
    B.sphere(nm + '_hand', (sgn * 0.10, 0, -0.53), 0.13, skin, parent=J)

# ---- wooden toy sword in the +X hand (droops down-forward) ----
ARM_R = bpy.data.objects['armR']
B.sphere('pommel', (0.09, 0.02, -0.46), 0.07, gold, parent=ARM_R)
B.cyl('grip', (0.11, -0.03, -0.56), 0.045, 0.24, darkM, rot=(-0.5, 0, 0), verts=10, parent=ARM_R)
B.box('guard', (0.13, -0.10, -0.68), (0.44, 0.09, 0.10), gold, rot=(-0.5, 0, 0), bevel=0.03, parent=ARM_R)
B.box('blade', (0.13, -0.27, -1.00), (0.17, 0.05, 0.76), woodM, rot=(-0.5, 0, 0), bevel=0.02, parent=ARM_R)

# ---- shield on the -X arm ----
ARM_L = bpy.data.objects['armL']
B.box('shield', (-0.22, -0.06, -0.42), (0.08, 0.64, 0.78), capeM, bevel=0.03, parent=ARM_L)
for zz, nm in ((-0.07, 'shieldRimTop'), (-0.77, 'shieldRimBot')):
    B.box(nm, (-0.28, -0.06, zz), (0.05, 0.68, 0.09), steelD, bevel=0.02, parent=ARM_L)
for yy, nm in ((-0.37, 'shieldRimL'), (0.25, 'shieldRimR')):
    B.box(nm, (-0.28, yy, -0.42), (0.05, 0.09, 0.82), steelD, bevel=0.02, parent=ARM_L)
B.box('shieldDiamond', (-0.275, -0.06, -0.42), (0.04, 0.32, 0.32), whiteM, rot=(0.785, 0, 0), bevel=0.01, parent=ARM_L)
B.sphere('shieldBoss', (-0.30, -0.06, -0.42), 0.11, steel, parent=ARM_L)
B.torus('shieldStrap', (-0.08, -0.06, -0.42), 0.17, 0.035, darkM, rot=(0, math.pi / 2, 0), parent=ARM_L)

# ---- cape: clasp + stepped panels down the back ----
for sx in (-1, 1):
    B.sphere('capeClasp', (sx * 0.30, 0.42, 1.60), 0.08, gold)
B.box('cape1', (0, 0.50, 1.38), (0.84, 0.07, 0.70), capeM, rot=(0.16, 0, 0), bevel=0.03)
B.box('cape2', (0, 0.60, 1.02), (0.78, 0.07, 0.62), capeM, rot=(0.24, 0, 0), bevel=0.03)
B.box('cape3', (0, 0.69, 0.72), (0.68, 0.07, 0.48), capeM, rot=(0.30, 0, 0), bevel=0.03)
for sx in (-1, 1):
    B.box('capeShoulder', (sx * 0.38, 0.34, 1.58), (0.34, 0.50, 0.08), capeM, rot=(0.35, 0, 0), bevel=0.03)

# ---- head joint: BIG chibi head peeking under a big helmet ----
H = B.empty('head', (0, 0, 1.78))
B.torus('mailCollar', (0, 0, -0.14), 0.33, 0.08, mailM, parent=H)
B.sphere('face', (0, 0, 0.03), 0.47, skin, parent=H)
for sx in (-1, 1):
    B.sphere('ear', (sx * 0.45, 0.03, -0.03), 0.12, skin, parent=H)
    B.ico('hairTuft', (sx * 0.40, 0.21, -0.11), 0.22, hairM, scale=(0.8, 0.8, 1.15), parent=H)
    B.sphere('eye', (sx * 0.17, -0.42, 0.06), 0.07, eyeM, parent=H)
    B.box('brow', (sx * 0.18, -0.45, 0.15), (0.20, 0.05, 0.055), hairM, rot=(0, sx * 0.5, 0), bevel=0.015, parent=H)
    B.ico('cheek', (sx * 0.29, -0.35, -0.12), 0.085, pinkM, scale=(1, 0.4, 1), parent=H)
    B.box('cheekGuard', (sx * 0.49, 0.08, 0.08), (0.09, 0.40, 0.40), steel, rot=(0, -sx * 0.15, 0), bevel=0.04, parent=H)
    B.box('mouthSeg', (sx * 0.06, -0.425, -0.16), (0.14, 0.04, 0.05), darkM, rot=(0, sx * 0.35, 0), bevel=0.015, parent=H)
B.ico('hairBack', (0, 0.36, -0.14), 0.25, hairM, scale=(1.1, 0.8, 1.1), parent=H)
B.sphere('nose', (0, -0.46, -0.08), 0.07, skin, parent=H)
# helmet: dome + band + brim + nasal + crest with plume
B.sphere('helmet', (0, 0.12, 0.28), 0.57, steel, parent=H)
B.cyl('helmetBand', (0, 0.10, 0.28), 0.58, 0.11, steelD, verts=28, parent=H)
B.torus('helmetBrim', (0, 0.10, 0.23), 0.59, 0.06, steel, rot=(0.10, 0, 0), parent=H)
B.box('nasal', (0, -0.485, 0.10), (0.12, 0.05, 0.36), steelD, rot=(0.10, 0, 0), bevel=0.02, parent=H)
B.box('crest', (0, 0.12, 0.80), (0.10, 0.70, 0.18), steelD, rot=(-0.15, 0, 0), bevel=0.025, parent=H)
for a in (-1.5, -1.0, -0.5, 0.5, 1.0, 1.5):
    B.sphere('rivet', (0.575 * math.sin(a), 0.10 - 0.575 * math.cos(a), 0.28), 0.04, gold, parent=H)
for loc, r, sc, rx in [((0, -0.22, 0.90), 0.20, (0.32, 1.1, 0.9), 0.10), ((0, 0.0, 0.98), 0.22, (0.32, 1.15, 1.0), 0.25),
                       ((0, 0.24, 0.95), 0.20, (0.32, 1.15, 0.95), 0.40), ((0, 0.44, 0.85), 0.18, (0.32, 1.2, 0.85), 0.55),
                       ((0, 0.62, 0.72), 0.15, (0.32, 1.2, 0.8), 0.70)]:
    B.ico('plume', loc, r, capeM, scale=sc, rot=(rx, 0, 0), parent=H)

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
mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
for o in bpy.data.objects:
    if o.type == 'MESH':
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            mins = Vector((min(mins.x, wc.x), min(mins.y, wc.y), min(mins.z, wc.z)))
            maxs = Vector((max(maxs.x, wc.x), max(maxs.y, wc.y), max(maxs.z, wc.z)))
print('BBOX min', tuple(round(v, 2) for v in mins), 'max', tuple(round(v, 2) for v in maxs))
print('PRINCE_DONE')
