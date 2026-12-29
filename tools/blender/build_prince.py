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
    return mat(name, tex=make_image(name + 'Tex', 128, felt_painter(col, amp, cell), seed))

def steel_painter(base):
    # brushed steel: horizontal streak bands + soft mottle + scratches + dents.
    # Low-frequency only, so it reads as painted metal, not concrete static.
    def f(a, rng, s):
        streak = _noise2(rng, s, 48, 6)
        mottle = _noise2(rng, s, 48, 48)
        grain = rng.random((s, s)).astype(np.float32)
        shade = 0.92 + streak * 0.035 + (mottle - 0.5) * 0.10 + grain * 0.02
        for _ in range(12):  # scratches
            y = int(rng.integers(0, s)); x0 = int(rng.integers(0, max(2, s - 40)))
            ln = int(rng.integers(20, 90))
            shade[y:y + 1, x0:min(s, x0 + ln)] *= 0.85
        yy, xx = np.mgrid[0:s, 0:s]
        for _ in range(0):   # soft dents (removed: read as ghost holes)
            cx, cy = rng.integers(0, s, 2); r = float(rng.integers(5, 12))
            d2 = (xx - cx) ** 2 + (yy - cy) ** 2
            shade[d2 < r * r] *= 0.93
        a[..., :3] = np.array(base, dtype=np.float32) * shade[..., None]
    return f

steel    = mat('pr_steel', tex=make_image('pr_steelTex', 256, steel_painter((0.58, 0.57, 0.55)), 113), rough=0.58, metal=0.28, nstr=0.12)
bladeM   = mat('pr_blade', tex=make_image('pr_bladeTex', 256, steel_painter((0.62, 0.63, 0.62)), 117), rough=0.55, metal=0.30, nstr=0.12)
steelMid = mat('pr_steelMid', tex=make_image('pr_steelMidTex', 256, steel_painter((0.55, 0.54, 0.52)), 114), rough=0.58, metal=0.30, nstr=0.12)
steelD   = mat('pr_steelD', tex=make_image('pr_steelDTex', 256, steel_painter((0.40, 0.39, 0.38)), 115), rough=0.58, metal=0.30, nstr=0.12)
armorDk  = F('pr_armorDk', (0.37, 0.37, 0.41), 0.12, 116, cell=3)   # torso / arms
armorIn  = F('pr_armorIn', (0.26, 0.26, 0.29), 0.12, 118, cell=3)   # gauntlets / boots / shield face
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
B.ico('chestPlate', (0, -0.415, 1.08), 0.34, steelD, scale=(1.05, 0.28, 1.25))
B.box('chestStrip', (0, -0.50, 1.05), (0.07, 0.05, 0.55), steelMid, bevel=0.02)

# ---- ARMS: shoulder -> short upper arm -> huge gauntlet mitt ----
for sgn, nm in ((-1, 'armL'), (1, 'armR')):
    SH = B.empty(nm, (sgn * 0.50, 0, 1.34), rot=(-0.38 if sgn < 0 else -0.15, -0.18 if sgn < 0 else -0.38, 0))
    B.ico(nm + '_pauldron', (sgn * 0.04, 0, 0.02), 0.23, steelMid, scale=(1.05, 1.0, 0.82), parent=SH)
    B.cyl(nm + '_upperArm', (sgn * 0.05, 0, -0.17), 0.16, 0.34, armorDk, r2=0.18, verts=14, parent=SH)
    EL = B.empty(nm + 'Elbow', (sgn * 0.07, 0, -0.34), rot=(-0.55 if sgn < 0 else -0.65, 0, 0), parent=SH)
    B.cyl(nm + '_gauntlet', (sgn * 0.02, 0, -0.20), 0.20, 0.40, armorIn, r2=0.23, verts=14, parent=EL)
    B.torus(nm + '_cuff', (sgn * 0.02, 0, -0.37), 0.215, 0.055, armorIn, parent=EL)
    B.ico(nm + '_fist', (sgn * 0.03, -0.01, -0.48), 0.21, armorIn, scale=(1, 1, 1.15), parent=EL)

# ---- SWORD (right fist): chunky short blade pointing up-forward ----
ER = bpy.data.objects['armRElbow']
SWD = B.empty('sword', (0.03, -0.04, -0.52), rot=(0.45, 0, 0.05), parent=ER)
B.cyl('grip', (0, 0, -0.04), 0.055, 0.30, armorIn, verts=10, parent=SWD)
B.sphere('pommel', (0, 0, -0.26), 0.09, steelD, parent=SWD)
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
SHD = B.empty('shieldMount', (-0.23, -0.05, -0.25), parent=EL2)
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

# Wedge great helm from the painting: big flat side pentagons, front faces
# tapering down to a chin point, top ridge peaking at the back, and a
# diagonal centre crease running from the ridge front down to the chin.
FL = (-0.42, -0.52, 0.16); FR = (0.42, -0.52, 0.16); C0 = (0, -0.62, 0.10)
FTL = (-0.48, -0.18, 1.02); FTR = (0.48, -0.18, 1.02); RP = (0, -0.30, 1.05)
BTL = (-0.50, 0.45, 1.16); BTR = (0.50, 0.45, 1.16); RB = (0, 0.52, 1.22)
BML = (-0.56, 0.55, 0.85); BMR = (0.56, 0.55, 0.85)
BBL = (-0.50, 0.48, 0.14); BBR = (0.50, 0.48, 0.14); BC = (0, 0.52, 0.12)
SLm = (-0.54, -0.05, 0.14); SRm = (0.54, -0.05, 0.14)
NAMES = ['FL', 'FR', 'C0', 'FTL', 'FTR', 'RP', 'BTL', 'BTR', 'RB', 'BML', 'BMR', 'BBL', 'BBR', 'BC', 'SLm', 'SRm']
PTS = {'FL': FL, 'FR': FR, 'C0': C0, 'FTL': FTL, 'FTR': FTR, 'RP': RP, 'BTL': BTL, 'BTR': BTR,
       'RB': RB, 'BML': BML, 'BMR': BMR, 'BBL': BBL, 'BBR': BBR, 'BC': BC, 'SLm': SLm, 'SRm': SRm}
verts = [PTS[n] for n in NAMES]
idx = {n: i for i, n in enumerate(NAMES)}
def P(*names):
    return tuple(idx[n] for n in names)
faces = []
seqL = ['FL', 'FTL', 'BTL', 'BML', 'BBL', 'SLm']
seqR = ['FR', 'SRm', 'BBR', 'BMR', 'BTR', 'FTR']
for i in (1, 2, 3, 4):  # side panels as fans from the front-bottom corner
    faces.append(P(seqL[0], seqL[i], seqL[i + 1]))
    faces.append(P(seqR[0], seqR[i], seqR[i + 1]))
faces += [
    P('FL', 'FTL', 'RP', 'C0'),          # front-left facet
    P('FR', 'C0', 'RP', 'FTR'),          # front-right facet
    P('FTL', 'BTL', 'RB', 'RP'),         # top-left slope
    P('FTR', 'RP', 'RB', 'BTR'),         # top-right slope
    P('BTL', 'BML', 'BBL', 'BC', 'RB'),  # back-left facet
    P('BTR', 'RB', 'BC', 'BBR', 'BMR'),  # back-right facet
    P('C0', 'FL', 'SLm', 'BBL', 'BC', 'BBR', 'SRm', 'FR'),  # bottom cap
]
me = bpy.data.meshes.new('greatHelmMesh')
me.from_pydata(verts, [], faces); me.update()
helm = bpy.data.objects.new('greatHelm', me)
bpy.context.collection.objects.link(helm)
bpy.ops.object.select_all(action='DESELECT')
helm.select_set(True); bpy.context.view_layer.objects.active = helm
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.02)
bpy.ops.object.mode_set(mode='OBJECT')
B._finish(helm, 'greatHelm', steel, 0.015, HJ)

# bottom band (elliptical torus squashed to the helm footprint), ridge bar, front strip

def panel_x(y, z):
    # exact half-width of the fan-triangulated side panel at (y, z)
    PANEL = [(-0.52, 0.16, 0.42), (-0.18, 1.02, 0.48), (0.45, 1.16, 0.50),
             (0.55, 0.85, 0.56), (0.48, 0.14, 0.50), (-0.05, 0.14, 0.54)]
    for i in (1, 2, 3, 4):
        (y0, z0, x0), (y1, z1, x1), (y2, z2, x2) = PANEL[0], PANEL[i], PANEL[i + 1]
        den = (z1 - z2) * (y0 - y2) + (y2 - y1) * (z0 - z2)
        if abs(den) < 1e-9:
            continue
        w0 = ((z1 - z2) * (y - y2) + (y2 - y1) * (z - z2)) / den
        w1 = ((z2 - z0) * (y - y2) + (y0 - y2) * (z - z2)) / den
        w2 = 1.0 - w0 - w1
        if w0 >= -0.02 and w1 >= -0.02 and w2 >= -0.02:
            return w0 * x0 + w1 * x1 + w2 * x2
    return 0.5

def front_y(z):
    if z < 0.62:
        return -0.72 + (z - 0.12) * (0.05 / 0.50)
    return -0.67 + (z - 0.62) * (0.23 / 0.56)

# breathing holes on both side panels (dark ovals, like the painting)
hole_yz = [(-0.18, 0.92), (0.16, 0.86), (-0.28, 0.60), (0.04, 0.54), (0.34, 0.40)]
for sgn in (-1, 1):
    for (y, z) in hole_yz:
        B.ico('breathHole', (sgn * (panel_x(y, z) - 0.015), y, z), 0.09, holeM,
              scale=(0.5, 1.0, 1.35), parent=HJ)
    # round side pivot disc + rivet, low at the back of the panel
    px = panel_x(0.38, 0.36)
    B.cyl('pivotDisc', (sgn * (px + 0.01), 0.38, 0.36), 0.12, 0.06, steelMid, rot=(0, math.pi / 2, 0), verts=20, parent=HJ)
    B.ico('rivet', (sgn * (px + 0.05), 0.38, 0.36), 0.05, steelD, scale=(0.5, 1, 1), parent=HJ)

# front wedge facets: small holes scattered on each facet, bigger pair up top
def facet_pt(sgn, u, v):
    side = Vector((sgn * 0.42, -0.52, 0.16)).lerp(Vector((sgn * 0.48, -0.18, 1.02)), v)
    crease = Vector((0, -0.62, 0.10)).lerp(Vector((0, -0.30, 1.05)), v)
    return side.lerp(crease, u)

for sgn in (-1, 1):
    ev1 = Vector((sgn * 0.48, -0.18, 1.02)) - Vector((sgn * 0.42, -0.52, 0.16))
    ev2 = Vector((0, -0.62, 0.10)) - Vector((sgn * 0.42, -0.52, 0.16))
    nrm = ev1.cross(ev2).normalized()
    if nrm.y > 0:
        nrm = -nrm
    for (u, v, rr) in [(0.55, 0.74, 0.065), (0.30, 0.50, 0.055), (0.62, 0.36, 0.05)]:
        hp = facet_pt(sgn, u, v) + nrm * 0.012
        B.ico('breathHoleF', tuple(hp), rr, holeM, scale=(0.8, 0.45, 1.25), parent=HJ)


# little red crest bumps along the rear ridge (melt into one crest in the sculpt pass)
for loc in [(-0.09, 0.50, 1.22), (0.02, 0.56, 1.24), (0.12, 0.50, 1.21)]:
    B.ico('plumeBump', loc, 0.055, redM, scale=(0.85, 0.85, 1.0), parent=HJ)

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
