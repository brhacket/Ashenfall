# Cinderfall — Little Knight Prince (3D, knight mode) — Blender via MCP.
# Kid-proportioned knight: oversized steel helmet w/ plume, face peeking under
# the brim (button eyes, worried brows), blue felt tunic, red cape, wooden
# toy sword (drooping), shield. Arms/legs/head are joint empties so Three.js
# can swing them on the existing walk cycle. Front faces Blender -Y (glTF +Z).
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

# ---- legs (joint empties at hips) + boots ----
for sgn, nm in ((-1, 'legL'), (1, 'legR')):
    J = B.empty(nm, (sgn * 0.26, 0, 1.04))
    B.cyl(nm + '_pants', (0, 0, -0.42), 0.14, 0.72, pantsM, r2=0.175, verts=12, parent=J)
    B.torus(nm + '_kneeWrap', (0, 0, -0.62), 0.145, 0.04, darkM, parent=J)
    B.cyl(nm + '_bootCuff', (0, 0, -0.78), 0.165, 0.16, bootM, r2=0.15, verts=12, parent=J)
    B.box(nm + '_boot', (0, -0.07, -0.92), (0.30, 0.46, 0.20), bootM, bevel=0.05, parent=J)
    B.box(nm + '_toeCap', (0, -0.24, -0.95), (0.28, 0.12, 0.14), darkM, bevel=0.04, parent=J)
    B.box(nm + '_sole', (0, -0.06, -1.015), (0.32, 0.48, 0.05), darkM, bevel=0.02, parent=J)

# ---- torso: skirt, barrel tunic, tabard, belt, scarf ----
B.cyl('tunicSkirt', (0, 0, 1.22), 0.54, 0.55, tunic, r2=0.42, verts=18, bevel=0.03)
B.torus('skirtBand', (0, 0, 0.98), 0.53, 0.045, tunicD)
B.cyl('torso', (0, 0, 1.74), 0.44, 0.85, tunic, r2=0.50, verts=18, bevel=0.03)
B.box('tabard', (0, -0.46, 1.80), (0.56, 0.10, 0.76), tunicD, bevel=0.04)
for sx in (-1, 1):
    B.box('tabardTrim', (sx * 0.24, -0.50, 1.80), (0.07, 0.06, 0.76), gold, bevel=0.02)
B.torus('belt', (0, 0, 1.42), 0.485, 0.085, darkM)
B.box('buckle', (0, -0.53, 1.42), (0.30, 0.07, 0.20), gold, bevel=0.03)
B.box('beltTip', (0.18, -0.50, 1.22), (0.12, 0.05, 0.30), bootM, rot=(0.15, 0, 0), bevel=0.02)
B.torus('scarf', (0, 0, 2.16), 0.27, 0.08, capeM)
B.sphere('scarfKnot', (0, -0.47, 2.06), 0.09, capeM, parent=None)
for sx in (-1, 1):
    B.box('scarfTail', (sx * 0.09, -0.545, 1.87), (0.16, 0.05, 0.44), capeM, rot=(0.08, -sx * 0.15, 0), bevel=0.02)
B.cyl('neck', (0, 0, 2.22), 0.15, 0.24, skin, verts=12)

# ---- arms (joint empties at shoulders) + pauldrons ----
for sgn, nm in ((-1, 'armL'), (1, 'armR')):
    J = B.empty(nm, (sgn * 0.58, 0, 2.02))
    B.ico(nm + '_pauldron', (sgn * 0.03, 0, 0.03), 0.24, steel, scale=(1, 1, 0.82), parent=J)
    B.cyl(nm + '_sleeve', (sgn * 0.05, 0, -0.30), 0.12, 0.52, tunic, rot=(0, -sgn * 0.12, 0), r2=0.16, verts=12, parent=J)
    B.torus(nm + '_cuff', (sgn * 0.09, 0, -0.54), 0.125, 0.04, tunicD, parent=J)
    B.sphere(nm + '_hand', (sgn * 0.10, 0, -0.66), 0.125, skin, parent=J)

# ---- wooden toy sword in the +X hand (droops down-forward) ----
ARM_R = bpy.data.objects['armR']
B.sphere('pommel', (0.09, 0.02, -0.58), 0.07, gold, parent=ARM_R)
B.cyl('grip', (0.11, -0.03, -0.68), 0.045, 0.24, darkM, rot=(-0.5, 0, 0), verts=10, parent=ARM_R)
B.box('guard', (0.13, -0.10, -0.80), (0.44, 0.09, 0.10), gold, rot=(-0.5, 0, 0), bevel=0.03, parent=ARM_R)
B.box('blade', (0.13, -0.32, -1.20), (0.17, 0.05, 0.88), woodM, rot=(-0.5, 0, 0), bevel=0.02, parent=ARM_R)

# ---- shield on the -X arm ----
ARM_L = bpy.data.objects['armL']
B.box('shield', (-0.20, -0.06, -0.52), (0.08, 0.62, 0.80), capeM, bevel=0.03, parent=ARM_L)
for zz, nm in ((-0.16, 'shieldRimTop'), (-0.88, 'shieldRimBot')):
    B.box(nm, (-0.26, -0.06, zz), (0.05, 0.66, 0.09), steelD, bevel=0.02, parent=ARM_L)
for yy, nm in ((-0.35, 'shieldRimL'), (0.23, 'shieldRimR')):
    B.box(nm, (-0.26, yy, -0.52), (0.05, 0.09, 0.80), steelD, bevel=0.02, parent=ARM_L)
B.box('shieldDiamond', (-0.255, -0.06, -0.52), (0.04, 0.30, 0.30), whiteM, rot=(0.785, 0, 0), bevel=0.01, parent=ARM_L)
B.sphere('shieldBoss', (-0.28, -0.06, -0.52), 0.11, steel, parent=ARM_L)
B.torus('shieldStrap', (-0.08, -0.06, -0.52), 0.16, 0.035, darkM, rot=(0, math.pi / 2, 0), parent=ARM_L)

# ---- cape: clasp + stepped panels down the back ----
for sx in (-1, 1):
    B.sphere('capeClasp', (sx * 0.30, 0.40, 2.10), 0.075, gold)
B.box('cape1', (0, 0.48, 1.80), (0.80, 0.07, 0.85), capeM, rot=(0.16, 0, 0), bevel=0.03)
B.box('cape2', (0, 0.58, 1.32), (0.74, 0.07, 0.75), capeM, rot=(0.24, 0, 0), bevel=0.03)
B.box('cape3', (0, 0.68, 0.98), (0.66, 0.07, 0.60), capeM, rot=(0.30, 0, 0), bevel=0.03)
for sx in (-1, 1):
    B.box('capeShoulder', (sx * 0.36, 0.32, 2.08), (0.32, 0.48, 0.08), capeM, rot=(0.35, 0, 0), bevel=0.03)

# ---- head joint: face peeking under a big helmet ----
H = B.empty('head', (0, 0, 2.32))
B.torus('mailCollar', (0, 0, -0.10), 0.24, 0.06, mailM, parent=H)
B.sphere('face', (0, 0, 0.02), 0.34, skin, parent=H)
for sx in (-1, 1):
    B.sphere('ear', (sx * 0.33, 0.02, -0.02), 0.09, skin, parent=H)
    B.ico('hairTuft', (sx * 0.29, 0.15, -0.08), 0.16, hairM, scale=(0.8, 0.8, 1.15), parent=H)
    B.sphere('eye', (sx * 0.125, -0.30, 0.04), 0.05, eyeM, parent=H)
    B.box('brow', (sx * 0.13, -0.32, 0.105), (0.15, 0.035, 0.04), hairM, rot=(0, sx * 0.5, 0), bevel=0.01, parent=H)
    B.ico('cheek', (sx * 0.21, -0.255, -0.09), 0.06, pinkM, scale=(1, 0.4, 1), parent=H)
    B.box('cheekGuard', (sx * 0.36, 0.06, 0.06), (0.07, 0.30, 0.30), steel, rot=(0, -sx * 0.15, 0), bevel=0.03, parent=H)
    B.box('mouthSeg', (sx * 0.045, -0.33, -0.155), (0.10, 0.03, 0.035), darkM, rot=(0, sx * 0.35, 0), bevel=0.01, parent=H)
B.ico('hairBack', (0, 0.26, -0.10), 0.18, hairM, scale=(1.1, 0.8, 1.1), parent=H)
B.sphere('nose', (0, -0.335, -0.06), 0.05, skin, parent=H)
# helmet: dome + band + brim + nasal + crest with plume
B.sphere('helmet', (0, 0.09, 0.20), 0.415, steel, parent=H)
B.cyl('helmetBand', (0, 0.07, 0.20), 0.42, 0.08, steelD, verts=24, parent=H)
B.torus('helmetBrim', (0, 0.07, 0.17), 0.43, 0.045, steel, rot=(0.10, 0, 0), parent=H)
B.box('nasal', (0, -0.36, 0.05), (0.09, 0.04, 0.26), steelD, rot=(0.12, 0, 0), bevel=0.015, parent=H)
B.box('crest', (0, 0.09, 0.58), (0.08, 0.52, 0.14), steelD, rot=(-0.15, 0, 0), bevel=0.02, parent=H)
for a in (-1.5, -1.0, -0.5, 0.5, 1.0, 1.5):
    B.sphere('rivet', (0.415 * math.sin(a), 0.07 - 0.415 * math.cos(a), 0.20), 0.028, gold, parent=H)
for loc, r, sc, rx in [((0, -0.16, 0.66), 0.15, (0.32, 1.1, 0.9), 0.1), ((0, 0.0, 0.71), 0.16, (0.32, 1.15, 1.0), 0.25),
                       ((0, 0.17, 0.69), 0.15, (0.32, 1.15, 0.95), 0.4), ((0, 0.32, 0.62), 0.13, (0.32, 1.2, 0.85), 0.55),
                       ((0, 0.45, 0.53), 0.11, (0.32, 1.2, 0.8), 0.7)]:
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
target = Vector((0, 0, 1.45))
def shoot(name, loc):
    cam.location = loc
    cam.rotation_euler = (target - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = f'/tmp/prince_{name}.png'
    bpy.ops.render.render(write_still=True)
    print('RENDERED', name)
shoot('front', (0, -6.2, 1.7))
shoot('threequarter', (4.2, -4.6, 2.3))
shoot('side', (6.2, 0, 1.6))
mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
for o in bpy.data.objects:
    if o.type == 'MESH':
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            mins = Vector((min(mins.x, wc.x), min(mins.y, wc.y), min(mins.z, wc.z)))
            maxs = Vector((max(maxs.x, wc.x), max(maxs.y, wc.y), max(maxs.z, wc.z)))
print('BBOX min', tuple(round(v, 2) for v in mins), 'max', tuple(round(v, 2) for v in maxs))
print('PRINCE_DONE')
