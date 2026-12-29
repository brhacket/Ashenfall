# Cinderfall nature + well v2 — Blender via MCP.
import bpy, math, random, sys
sys.path.insert(0, '/home/user/Ashenfall/tools/blender')
from lib_build import *
from mathutils import Vector, Matrix

def build_tree_town():
    reset(); B = Builder('tree_town'); rng = random.Random(11)
    bark = mat('town_bark', tex=make_image('town_barkTex', 256, bark_painter(), 21), rough=1.0)
    leaves = [mat(f'town_leaf{i}', tex=make_image(f'town_leafTex{i}', 256, felt_painter(c, 0.18, 5), 30 + i), rough=1.0)
              for i, c in enumerate([(0.42, 0.58, 0.28), (0.36, 0.52, 0.24), (0.50, 0.64, 0.32)])]
    apple = mat('town_apple', color=(0.62, 0.16, 0.12), rough=0.45, emissive=(0.25, 0.03, 0.02), estr=0.4)
    pts = [(0, 0, -0.3), (0.16, 0.04, 1.8), (-0.12, -0.06, 3.6), (0.28, 0.12, 5.0)]
    radii = [0.44, 0.32, 0.21, 0.11]
    for i in range(3):
        B.limb('trunk', pts[i], pts[i + 1], radii[i], radii[i + 1], bark, verts=10)
    B.cyl('rootFlare', (0, 0, 0.28), 0.68, 0.7, bark, r2=0.30, verts=12)
    for i in range(4):
        a = i * math.pi / 2 + 0.4
        B.limb('rootToe', (0, 0, 0.55), (math.cos(a) * 1.05, math.sin(a) * 1.05, 0.05), 0.16, 0.05, bark, verts=8)
    center = Vector((0.28, 0.12, 6.1))
    for i in range(5):
        a = i * 1.7 + 0.5
        start = pts[2] if i % 2 else pts[3]
        end = center + Vector((math.cos(a) * 1.5, math.sin(a) * 1.5, -0.4 + (i % 3) * 0.35))
        B.limb('branch', start, tuple(end), 0.13, 0.05, bark, verts=8)
    for i in range(16):
        th = rng.random() * math.pi * 2; ph = rng.random() * math.pi; rr = 1.75 * rng.random() ** 0.6
        loc = center + Vector((rr * math.sin(ph) * math.cos(th), rr * math.sin(ph) * math.sin(th), rr * math.cos(ph) * 0.72 + 0.35))
        B.ico('canopyBlob', tuple(loc), rng.uniform(0.85, 1.5), leaves[i % 3],
              scale=(1, 1, 0.82), rot=(0, 0, rng.random() * 3))
    for i in range(7):
        th = rng.random() * math.pi * 2
        loc = center + Vector((math.cos(th) * rng.uniform(1.4, 2.2), math.sin(th) * rng.uniform(1.4, 2.2), rng.uniform(-0.7, 0.9)))
        B.sphere('apple', tuple(loc), 0.1, apple)
    save_export('tree_town')

def build_tree_dead():
    reset(); B = Builder('tree_dead'); rng = random.Random(23)
    bark = mat('dead_bark', tex=make_image('dead_barkTex', 256, bark_painter((0.34, 0.30, 0.32)), 41), rough=1.0)
    snow = mat('dead_snow', tex=make_image('dead_snowTex', 128, felt_painter((0.88, 0.92, 0.97), 0.08, 4), 42), rough=0.9)
    pts = [(0, 0, -0.3), (-0.2, 0.1, 2.6), (0.15, -0.08, 5.0), (0.45, 0.18, 7.1)]
    radii = [0.4, 0.28, 0.18, 0.09]
    for i in range(3):
        B.limb('trunk', pts[i], pts[i + 1], radii[i], radii[i + 1], bark, verts=9)
    B.cyl('rootFlare', (0, 0, 0.26), 0.62, 0.65, bark, r2=0.28, verts=10)
    def branch(p, dirv, length, r, depth):
        end = p + dirv * length
        B.limb('deadLimb', tuple(p), tuple(end), r, r * 0.6, bark, verts=7)
        if rng.random() < 0.75:
            B.ico('snowCap', tuple(end + Vector((0, 0, r * 0.7))), r * 2.3, snow, scale=(1, 1, 0.45))
        if depth <= 0 or r < 0.025: return
        for _ in range(2):
            axis = dirv.cross(Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))))
            if axis.length < 0.1: axis = Vector((1, 0, 0))
            axis.normalize()
            nd = (Matrix.Rotation(rng.uniform(0.35, 0.65), 4, axis) @ dirv).normalized()
            branch(end, nd, length * rng.uniform(0.62, 0.78), r * 0.62, depth - 1)
    for i in range(5):
        a = i * 1.9 + rng.random()
        start = Vector(pts[2]) if i % 2 else Vector(pts[3])
        dirv = Vector((math.cos(a) * 0.75, math.sin(a) * 0.75, rng.uniform(0.45, 0.8))).normalized()
        branch(start, dirv, rng.uniform(1.7, 2.3), 0.11, 3)
    branch(Vector(pts[3]), Vector((0.2, 0.1, 1)).normalized(), 1.9, 0.09, 3)
    save_export('tree_dead')

def build_bush(kind):
    reset(); B = Builder(kind); rng = random.Random(5 if kind == 'bush_day' else 6)
    if kind == 'bush_day':
        cols = [(0.42, 0.58, 0.28), (0.36, 0.52, 0.24), (0.50, 0.64, 0.32), (0.33, 0.47, 0.22)]
        mats = [mat(f'bush{i}', tex=make_image(f'bushTex{i}', 128, felt_painter(c, 0.18), 50 + i)) for i, c in enumerate(cols)]
        extra = mat('bushBerry', color=(0.62, 0.16, 0.12), rough=0.45)
    else:
        cols = [(0.36, 0.44, 0.56), (0.32, 0.39, 0.50), (0.42, 0.50, 0.62), (0.30, 0.37, 0.48)]
        mats = [mat(f'bushN{i}', tex=make_image(f'bushNTex{i}', 128, felt_painter(c, 0.16), 60 + i)) for i, c in enumerate(cols)]
        extra = mat('bushSnow', tex=make_image('bushSnowTex', 128, felt_painter((0.88, 0.92, 0.97), 0.08, 4), 65), rough=0.9)
    spots = [(-0.85, 0.1, 0.55, 0.85), (0.0, 0.25, 0.78, 1.08), (0.9, -0.1, 0.62, 0.92), (0.25, -0.65, 0.5, 0.72), (-0.35, 0.7, 0.58, 0.78)]
    for i, (x, y, z, r) in enumerate(spots):
        B.ico('bushBlob', (x, y, z), r, mats[i % 4], scale=(1, 1, 0.74), rot=(0, 0, rng.random() * 3))
        if kind == 'bush_day':
            B.sphere('berry', (x + rng.uniform(-0.4, 0.4), y + rng.uniform(-0.4, 0.4) - 0.3, z + 0.45), 0.075, extra)
        else:
            B.ico('bushSnowCap', (x, y, z + r * 0.62), r * 0.72, extra, scale=(1, 1, 0.38))
    save_export(kind)

def build_well2():
    reset(); B = Builder('Well'); rng = random.Random(9)
    stone = mat('well_stone', tex=make_image('well_stoneTex', 256, stone_painter(), 71))
    stoneDark = mat('well_stoneDark', tex=make_image('well_stoneDarkTex', 256, stone_painter((0.34, 0.32, 0.30)), 72))
    darkWood = mat('well_darkWood', tex=make_image('well_darkTex', 256, plank_painter((0.30, 0.20, 0.12)), 73))
    midWood = mat('well_midWood', tex=make_image('well_midTex', 256, plank_painter((0.45, 0.32, 0.18)), 74))
    roofM = mat('well_roof', tex=make_image('well_roofTex', 256, shingle_painter((0.48, 0.27, 0.18)), 75), rough=0.85)
    iron = mat('well_iron', color=(0.16, 0.16, 0.18), rough=0.5, metal=0.8)
    ropeM = mat('well_rope', color=(0.58, 0.48, 0.32), rough=1.0)
    shaftM = mat('well_shaft', color=(0.02, 0.02, 0.03), rough=1.0)
    waterM = mat('well_water', color=(0.04, 0.09, 0.15), rough=0.18)
    mossM = mat('well_moss', tex=make_image('well_mossTex', 128, felt_painter((0.32, 0.48, 0.24), 0.2), 76))
    for layer in range(2):
        z = 0.42 + layer * 0.64; off = math.radians(18 * layer)
        for i in range(10):
            a = off + i * (2 * math.pi / 10)
            x, y = 1.95 * math.cos(a), 1.95 * math.sin(a)
            m = stone if (i + layer) % 3 else stoneDark
            B.box('ringStone', (x, y, z + rng.uniform(-0.02, 0.02)), (1.28, 0.55, 0.62), m,
                  rot=(rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), a + math.pi / 2), bevel=0.05)
            if rng.random() < 0.45:
                B.ico('moss', (x * 0.98, y * 0.98, z + 0.3), rng.uniform(0.18, 0.3), mossM, scale=(1, 1, 0.4))
    shaft = B.cyl('shaft', (0, 0, 0.85), 1.72, 1.7, shaftM, verts=24)
    shaft.scale = (-1, 1, 1)
    bpy.context.view_layer.objects.active = shaft
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    B.cyl('water', (0, 0, 0.5), 1.7, 0.08, waterM, verts=24)
    B.torus('rim', (0, 0, 1.66), 1.98, 0.16, stoneDark)
    for i in range(10):
        a = i * (2 * math.pi / 10) + 0.31
        B.box('capStone', (1.98 * math.cos(a), 1.98 * math.sin(a), 1.8), (1.3, 0.72, 0.18),
              stoneDark if i % 2 else stone, rot=(0, 0, a + math.pi / 2), bevel=0.04)
    for sx in (-2.05, 2.05):
        B.box('post', (sx, 0, 2.17), (0.34, 0.34, 4.35), darkWood, bevel=0.04)
        B.box('postFoot', (sx, 0, 0.2), (0.7, 0.7, 0.4), stoneDark, bevel=0.04)
        B.box('postBrace', (sx, 0, 0.85), (0.24, 0.24, 1.6), darkWood, rot=(0, 0.6 * (1 if sx > 0 else -1), 0), bevel=0.03)
    B.cyl('axle', (0, 0, 3.1), 0.15, 4.8, midWood, rot=(0, math.pi / 2, 0), verts=14)
    for wx in (-1.7, 0.22, 1.7):
        B.torus('axleWrap', (wx, 0, 3.1), 0.18, 0.05, darkWood, rot=(0, math.pi / 2, 0))
    B.box('crankArm', (2.52, 0, 2.78), (0.13, 0.13, 1.15), iron, bevel=0.02)
    B.cyl('crankHandle', (2.78, 0, 2.48), 0.07, 0.55, midWood, rot=(0, math.pi / 2, 0), verts=10)
    B.cyl('rope', (0.22, 0, 2.52), 0.045, 1.15, ropeM, verts=8, bevel=0)
    B.cyl('bucketCore', (0.22, 0, 1.72), 0.30, 0.55, shaftM, r2=0.38, verts=16)
    for i in range(8):
        a = i * math.pi / 4
        x = 0.22 + 0.36 * math.cos(a); y = 0.36 * math.sin(a)
        B.box('bucketStave', (x, y, 1.72), (0.09, 0.22, 0.57), midWood, rot=(0, 0, a + math.pi / 2), bevel=0.02)
    B.torus('bucketHoopLow', (0.22, 0, 1.56), 0.36, 0.035, iron)
    B.torus('bucketHoopHigh', (0.22, 0, 1.92), 0.425, 0.035, iron)
    B.torus('bucketHandle', (0.22, 0, 2.02), 0.36, 0.03, iron, rot=(math.pi / 2, 0, 0))
    for sgn in (-1, 1):
        B.box('roofPanel', (0, sgn * 1.32, 4.62), (5.05, 3.3, 0.09), roofM, rot=(sgn * -0.62, 0, 0), bevel=0.02)
        B.box('roofTrim', (0, sgn * 2.82, 3.95), (5.05, 0.22, 0.14), darkWood, rot=(sgn * -0.62, 0, 0), bevel=0.02)
    B.box('ridgeBeam', (0, 0, 5.32), (5.2, 0.3, 0.18), darkWood, bevel=0.03)
    save_export('well')
    # keep the v1 builder file in sync as the well's source pointer
    print('WELL2_DONE parts', len(B.parts))

build_tree_town()
build_tree_dead()
build_bush('bush_day')
build_bush('bush_night')
build_well2()
print('NATURE_DONE')
