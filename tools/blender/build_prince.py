# Cinderfall — Little Knight Prince (3D) — Blender via MCP.
# Rebuilt from the user's chibi-knight REFERENCE painting: a huge faceted
# great helm (~half the figure) with breathing holes, a small round armored
# body under it, stubby legs, oversized gauntlets, a chunky sword and a
# heater shield. Body parts are sculpted (joined + voxel-remeshed into single
# clay volumes per region/material); the helm keeps crisp flat panels.
# Helmet keeps its own jiggle joint. Front = Blender -Y (glTF +Z).
# NO mouth, NO cheeks, NO visible face — the helm IS the head.
import bpy, math, sys
sys.path.insert(0, '/home/user/Ashenfall/tools/blender')
from lib_build import *
from lib_build import _noise2
from mathutils import Vector, Matrix

reset()
B = Builder('Prince')

def F(name, col, amp=0.16, seed=7, cell=5):
    return mat(name, tex=make_image(name + 'Tex', 256, felt_painter(col, amp, cell), seed), nstr=0.35)

def steel_painter(base):
    # smooth painted steel: large soft tonal variation + fine soft grain,
    # no blocky noise cells and no regular streak striping.
    def smooth_noise(rng, s, cells):
        g = rng.random((cells, cells)).astype(np.float32)
        yy = np.linspace(0, cells - 1, s); xx = np.linspace(0, cells - 1, s)
        y0 = np.floor(yy).astype(int); x0 = np.floor(xx).astype(int)
        y1 = np.minimum(y0 + 1, cells - 1); x1 = np.minimum(x0 + 1, cells - 1)
        fy = (yy - y0)[:, None].astype(np.float32); fx = (xx - x0)[None, :].astype(np.float32)
        top = g[y0][:, x0] * (1 - fx) + g[y0][:, x1] * fx
        bot = g[y1][:, x0] * (1 - fx) + g[y1][:, x1] * fx
        return (top * (1 - fy) + bot * fy).astype(np.float32)
    def f(a, rng, s):
        shade = 0.90 + smooth_noise(rng, s, 5) * 0.10 + smooth_noise(rng, s, 42) * 0.055
        for _ in range(6):  # scratches
            y = int(rng.integers(0, s)); x0 = int(rng.integers(0, max(2, s - 40)))
            ln = int(rng.integers(20, 90))
            shade[y:y + 1, x0:min(s, x0 + ln)] *= 0.85
        a[..., :3] = np.array(base, dtype=np.float32) * shade[..., None]
    return f

steel    = mat('pr_steel', tex=make_image('pr_steelTex', 256, steel_painter((0.62, 0.61, 0.59)), 113), rough=0.60, metal=0.50, nstr=0.10)
bladeM   = mat('pr_blade', tex=make_image('pr_bladeTex', 256, steel_painter((0.74, 0.75, 0.73)), 117), rough=0.50, metal=0.60, nstr=0.10)
steelMid = mat('pr_steelMid', tex=make_image('pr_steelMidTex', 256, steel_painter((0.55, 0.54, 0.52)), 114), rough=0.58, metal=0.50, nstr=0.10)
steelD   = mat('pr_steelD', tex=make_image('pr_steelDTex', 256, steel_painter((0.41, 0.40, 0.39)), 115), rough=0.60, metal=0.50, nstr=0.10)
armorDk  = mat('pr_armorDk', tex=make_image('pr_armorDkTex', 256, steel_painter((0.34, 0.34, 0.37)), 116), rough=0.58, metal=0.55, nstr=0.15)  # torso / arms
armorIn  = mat('pr_armorIn', tex=make_image('pr_armorInTex', 256, steel_painter((0.24, 0.24, 0.27)), 118), rough=0.62, metal=0.50, nstr=0.15)  # boots / shield face
redM     = F('pr_red', (0.68, 0.17, 0.13), 0.12, 119, cell=3)       # plume / emblem
holeM    = mat('pr_hole', color=(0.04, 0.04, 0.05), rough=0.95)
gemM     = mat('pr_gem', color=(0.50, 0.07, 0.04), rough=0.35, emissive=(0.45, 0.04, 0.02), estr=0.25)

# ---- LEGS (tiny stubs, mostly hidden under the torso like the painting) ----
for sgn, nm in ((-1, 'legL'), (1, 'legR')):
    HIP = B.empty(nm, (sgn * 0.20, 0, 0.50))
    B.cyl(nm + '_thigh', (0, 0, -0.09), 0.16, 0.18, armorDk, r2=0.145, verts=14, parent=HIP)
    KNEE = B.empty(nm + 'Knee', (0, 0, -0.18), rot=(0.05, 0, 0), parent=HIP)
    B.cyl(nm + '_shin', (0, 0, -0.09), 0.135, 0.16, armorDk, r2=0.12, verts=14, parent=KNEE)
    B.cyl(nm + '_bootCuff', (0, 0, -0.17), 0.145, 0.10, armorIn, r2=0.135, verts=14, parent=KNEE)
    B.box(nm + '_boot', (0, -0.07, -0.21), (0.25, 0.40, 0.18), armorIn, bevel=0.06, parent=KNEE)
    B.box('sole' + nm, (0, -0.08, -0.275), (0.29, 0.47, 0.06), holeM, bevel=0.02, parent=KNEE)

# ---- TORSO: small round armored barrel under the helm ----
B.ico('chest', (0, 0, 0.98), 0.50, armorDk, scale=(1.02, 0.86, 0.88))
B.ico('belly', (0, -0.01, 0.76), 0.44, armorDk, scale=(1.04, 0.88, 0.82))
B.ico('backHump', (0, 0.16, 1.05), 0.36, armorDk, scale=(1.0, 0.8, 0.9))
B.ico('bandSkirt', (0, 0, 0.66), 0.47, steelD, scale=(1.03, 0.88, 0.42))

# ---- ARMS: shoulder -> short upper arm -> huge gauntlet mitt ----
for sgn, nm in ((-1, 'armL'), (1, 'armR')):
    SH = B.empty(nm, (sgn * 0.50, 0, 1.34), rot=(-0.38 if sgn < 0 else -0.15, -0.18 if sgn < 0 else -0.55, 0))
    B.ico(nm + '_pauldron', (sgn * 0.04, 0, 0.02), 0.23, armorDk, scale=(1.05, 1.0, 0.82), parent=SH)
    B.cyl(nm + '_upperArm', (sgn * 0.05, 0, -0.17), 0.16, 0.34, armorDk, r2=0.18, verts=14, parent=SH)
    EL = B.empty(nm + 'Elbow', (sgn * 0.07, 0, -0.34), rot=(-0.55 if sgn < 0 else -0.45, 0, 0), parent=SH)
    B.cyl(nm + '_gauntlet', (sgn * 0.02, 0, -0.20), 0.20, 0.40, armorDk, r2=0.23, verts=14, parent=EL)
    B.torus(nm + '_cuff', (sgn * 0.02, 0, -0.37), 0.215, 0.055, armorDk, parent=EL)
    B.ico(nm + '_fist', (sgn * 0.03, -0.01, -0.48), 0.21, armorDk, scale=(1, 1, 1.15), parent=EL)

# ---- SWORD (right fist): chunky short blade pointing up-forward ----
ER = bpy.data.objects['armRElbow']
SWD = B.empty('sword', (0.03, -0.04, -0.52), rot=(0.45, 0.85, 0.05), parent=ER)
B.cyl('grip', (0, 0, -0.04), 0.055, 0.30, armorIn, verts=10, parent=SWD)
B.sphere('pommel', (0, 0, -0.20), 0.06, steelD, parent=SWD)
B.ico('gauntGem', (0.23, -0.02, -0.46), 0.065, gemM, scale=(0.55, 1, 1), parent=ER)
SUB = B.empty('bladeFlat', (0, 0, 0.10), rot=(0, 0, 0.35), parent=SWD)
B.box('guard', (0, 0, 0.05), (0.14, 0.52, 0.14), steelD, bevel=0.04, parent=SUB)
for sy in (-1, 1):
    B.ico('guardEnd', (0, sy * 0.26, 0.05), 0.07, steelD, parent=SUB)
B.box('blade', (0, 0, 0.50), (0.08, 0.36, 0.85), bladeM, bevel=0.03, parent=SUB)

# ---- SHIELD (left forearm): heater shield, dark face, light rim, red emblem ----
def shield_mesh(name, s, material, parent, xoff):
    outline = [(-0.44, 0.46), (0.44, 0.46), (0.46, 0.05), (0.34, -0.28), (0.0, -0.60), (-0.34, -0.28), (-0.46, 0.05)]
    verts = [(xoff, y * s, z * s) for (y, z) in outline]
    me = bpy.data.meshes.new(name + 'Mesh')
    me.from_pydata(verts, [], [tuple(range(len(verts)))]); me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    sol = o.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = 0.055
    return B._finish(o, name, material, 0, parent)

EL2 = bpy.data.objects['armLElbow']
SHD = B.empty('shieldMount', (-0.38, -0.19, -0.44), parent=EL2)
# aim the shield face forward-left in WORLD space (decorative normal is local -X)
bpy.context.view_layer.update()
Xv = Vector((0.55, 0.83, 0)).normalized()
Zv0 = Vector((0, 0.25, 0.97)).normalized()
Yv = Zv0.cross(Xv).normalized()
Zv = Xv.cross(Yv)
Rdes = Matrix((Xv, Yv, Zv)).transposed().to_quaternion()
SHD.rotation_mode = 'QUATERNION'
SHD.rotation_quaternion = EL2.matrix_world.to_quaternion().inverted() @ Rdes
shield_mesh('shieldRim', 1.30, steelMid, SHD, 0.015)
shield_mesh('shieldFace', 1.15, armorIn, SHD, -0.02)
B.ico('shieldEmblem', (-0.075, 0, 0.10), 0.11, redM, scale=(0.3, 1.1, 1.35), parent=SHD)
B.sphere('shieldBoss', (-0.08, 0, 0.32), 0.06, steelMid, parent=SHD)
B.sphere('shieldBossBack', (0.09, 0, 0.05), 0.09, steelD, parent=SHD)
for (ryy, rzz) in [(0.30, 0.30), (-0.30, 0.30), (0.28, -0.25), (-0.28, -0.25)]:
    B.ico('shieldRivet', (0.075, ryy, rzz), 0.04, steelD, parent=SHD)

# ---- HEAD JOINT + the great helm (faceted custom mesh, no face inside) ----
H = B.empty('head', (0, 0, 1.28))
B.torus('collarWrap', (0, 0, 0.02), 0.27, 0.085, armorIn, parent=H)
HJ = B.empty('helmet', (0, 0.03, 0.0), rot=(0.18, 0, 0), parent=H)

# Wedge great helm as a lofted shell: horizontal rings from the bottom rim
# to the crown, front narrowing to a chin dip, centre-front column pushed
# forward as the crease. Coherent rings = clean composed surface.
LEVELS = [  # z, halfW, frontY, backY, frontCentreY, backCentreY
    (0.12, 0.50, -0.52, 0.50, -0.54, 0.54),
    (0.45, 0.56, -0.56, 0.56, -0.58, 0.60),
    (0.80, 0.55, -0.50, 0.57, -0.78, 0.61),  # nose spike pushes forward here
    (1.05, 0.50, -0.38, 0.55, -0.50, 0.58),
    (1.22, 0.42, -0.28, 0.48, -0.36, 0.50),
]
GRID = []
for (z, hw, fy, by, fcy, bcy) in LEVELS:
    sy = (fy + by) / 2 - 0.03
    GRID.append([Vector((-hw * 0.82, fy, z)), Vector((0, fcy, z)), Vector((hw * 0.82, fy, z)),
                 Vector((hw, sy, z)), Vector((hw * 0.82, by, z)), Vector((0, bcy, z)),
                 Vector((-hw * 0.82, by, z)), Vector((-hw, sy, z))])
APEX = Vector((0, 0.08, 1.34))
CAPC = Vector((0, -0.02, 0.08))
verts = [p for row in GRID for p in row] + [APEX, CAPC]
def gi(j, i):
    return j * 8 + (i % 8)
faces = []
for j in range(4):
    for i in range(8):
        faces.append((gi(j, i), gi(j, i + 1), gi(j + 1, i + 1), gi(j + 1, i)))
for i in range(8):  # crown fan
    faces.append((gi(4, i), gi(4, i + 1), len(verts) - 2))
for i in range(8):  # bottom cap fan
    faces.append((gi(0, i + 1), gi(0, i), len(verts) - 1))
me = bpy.data.meshes.new('greatHelmMesh')
me.from_pydata([tuple(p) for p in verts], [], faces); me.update()
helm = bpy.data.objects.new('greatHelm', me)
bpy.context.collection.objects.link(helm)
bpy.ops.object.select_all(action='DESELECT')
helm.select_set(True); bpy.context.view_layer.objects.active = helm
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.object.mode_set(mode='OBJECT')

def ring_pt(s, lv):
    # bilinear sample of the helm loft: s around the ring (0..8, wraps), lv up the levels (0..4)
    s = s % 8.0
    lv = max(0.0, min(4.0, lv))
    i0 = int(s) % 8; i1 = (i0 + 1) % 8; fs = s - int(s)
    j0 = min(3, int(lv)); j1 = j0 + 1; fl = lv - j0
    if lv >= 4.0:
        j0 = 3; j1 = 4; fl = 1.0
    a = GRID[j0][i0].lerp(GRID[j0][i1], fs)
    b = GRID[j1][i0].lerp(GRID[j1][i1], fs)
    return a.lerp(b, fl)

def surf_nrm(p):
    n = Vector((p.x, p.y + 0.02, 0.0))
    if n.length < 1e-5:
        n = Vector((1.0, 0.0, 0.0))
    return n.normalized()

HOLES = []
for sgn in (1, -1):
    for (ss, lv, rr) in [(2.45, 3.1, 0.075), (3.35, 2.9, 0.075), (2.30, 2.0, 0.082),
                         (3.10, 1.8, 0.082), (3.55, 1.15, 0.075)]:
        s2 = ss if sgn > 0 else (2.0 - ss) % 8.0
        p = ring_pt(s2, lv)
        HOLES.append((p, surf_nrm(p), rr, 1.3))
for (ss, lv, rr) in [(0.5, 2.7, 0.055), (1.5, 2.7, 0.055), (0.35, 1.7, 0.05),
                     (1.65, 1.7, 0.05), (0.55, 0.9, 0.045), (1.45, 0.9, 0.045)]:
    p = ring_pt(ss, lv)
    HOLES.append((p, surf_nrm(p), rr, 1.25))

for (cen, nrm, rr, elong) in HOLES:
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=rr, depth=0.4, location=(0, 0, 0))
    cut = bpy.context.active_object
    cut.scale = (0.85, elong, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    cut.rotation_mode = 'QUATERNION'
    cut.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(nrm)
    cut.location = cen
    bpy.ops.object.select_all(action='DESELECT')
    helm.select_set(True); bpy.context.view_layer.objects.active = helm
    mod = helm.modifiers.new('holeCut', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = cut
    try:
        mod.solver = 'EXACT'
    except Exception:
        pass
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cut, do_unlink=True)
    print('CUT HOLE at', tuple(round(v, 2) for v in cen))

bpy.ops.object.select_all(action='DESELECT')
helm.select_set(True); bpy.context.view_layer.objects.active = helm
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.02)
bpy.ops.object.mode_set(mode='OBJECT')
B._finish(helm, 'greatHelm', steel, 0, HJ)

# bottom band (elliptical torus squashed to the helm footprint), ridge bar, front strip

# side pivot discs low at the back of each panel (holes are cut in the shell)
for sgn in (1, -1):
    s2 = 3.75 if sgn > 0 else (2.0 - 3.75) % 8.0
    p = ring_pt(s2, 0.55)
    n = surf_nrm(p)
    dp = p + n * 0.005
    B.cyl('pivotDisc', tuple(dp), 0.10, 0.06, steelMid, rot=(0, math.pi / 2, 0), verts=20, parent=HJ)
    rp = p + n * 0.045
    B.ico('rivet', tuple(rp), 0.05, steelD, scale=(0.5, 1, 1), parent=HJ)

# little red crest bumps along the rear ridge (melt into one crest in the sculpt pass)
for loc in [(-0.06, 0.44, 1.27), (0.02, 0.48, 1.29), (0.10, 0.44, 1.26)]:
    B.ico('plumeBump', loc, 0.065, redM, scale=(0.9, 0.9, 1.0), parent=HJ)

# ---- SCULPT: join same-material parts per body region, voxel-remesh into
# single smooth clay volumes. The faceted helm, shield, sword and thin
# details stay crisp.
EXCLUDE = ('cape', 'scarfTail', 'shield', 'blade', 'guard', 'grip', 'pommel',
           'greatHelm', 'breath', 'eyeHole', 'helmetBand', 'ridgeBar', 'frontStrip',
           'pivot', 'rivet', 'collar', 'chestPlate', 'chestStrip', 'sole')
def sculpt(voxel=0.034):
    groups = {}
    for o in list(bpy.data.objects):
        if o.type != 'MESH':
            continue
        if any(o.name.startswith(x) for x in EXCLUDE):
            continue
        if min(o.dimensions) < 0.09 and not o.name.startswith('plume'):
            continue
        root_name = 'Prince'
        node, seen = o.parent, 0
        while node is not None and seen < 10:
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
cam = bpy.data.objects.new('cam', cam_d)
scene.collection.objects.link(cam)
scene.camera = cam
target = Vector((0, 0, 1.45))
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
shoot('gameview', (3.4, 5.0, 4.2))
mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
for o in bpy.data.objects:
    if o.type == 'MESH':
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            mins = Vector((min(mins.x, wc.x), min(mins.y, wc.y), min(mins.z, wc.z)))
            maxs = Vector((max(maxs.x, wc.x), max(maxs.y, wc.y), max(maxs.z, wc.z)))
print('BBOX min', tuple(round(v, 2) for v in mins), 'max', tuple(round(v, 2) for v in maxs))
print('PRINCE_DONE')
