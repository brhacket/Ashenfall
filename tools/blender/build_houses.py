# Cinderfall house archetypes — Blender via MCP. Front faces -Y (glTF -> +Z in Three).
import bpy, math, random, sys
sys.path.insert(0, '/home/user/Ashenfall/tools/blender')
from lib_build import *

def window(B, M, wall, along, zc, w=1.0, h=1.15, lit=True, crooked=0.0, seed=1):
    # wall: 'front'(-Y) 'back'(+Y) 'left'(-X) 'right'(+X); along = offset along wall tangent; zc = centre height
    paneM = M['winLit'] if lit else M['winDark']
    if wall in ('front', 'back'):
        sgn = -1 if wall == 'front' else 1
        y = sgn * (B.d / 2)
        B.box('winFrame', (along, y + sgn * 0.05, zc), (w + 0.18, 0.12, h + 0.18), M['trim'], rot=(0, crooked, 0), bevel=0.02)
        B.box('winPane', (along, y + sgn * 0.09, zc), (w, 0.06, h), paneM, rot=(0, crooked, 0), bevel=0.01)
        B.box('winBarV', (along, y + sgn * 0.14, zc), (0.07, 0.05, h), M['trim'], rot=(0, crooked, 0), bevel=0.01)
        B.box('winBarH', (along, y + sgn * 0.14, zc), (w, 0.05, 0.07), M['trim'], rot=(0, crooked, 0), bevel=0.01)
        B.box('winSill', (along, y + sgn * 0.1, zc - h / 2 - 0.1), (w + 0.3, 0.2, 0.12), M['trim'], bevel=0.02)
        for sd in (-1, 1):
            B.box('shutter', (along + sd * (w / 2 + 0.24), y + sgn * 0.06, zc), (0.34, 0.05, h), M['shutter'],
                  rot=(0, crooked + sd * 0.18, 0), bevel=0.015)
    else:
        sgn = -1 if wall == 'left' else 1
        x = sgn * (B.w / 2)
        B.box('winFrame', (x + sgn * 0.05, along, zc), (0.12, w + 0.18, h + 0.18), M['trim'], rot=(crooked, 0, 0), bevel=0.02)
        B.box('winPane', (x + sgn * 0.09, along, zc), (0.06, w, h), paneM, rot=(crooked, 0, 0), bevel=0.01)
        B.box('winBarV', (x + sgn * 0.14, along, zc), (0.05, 0.07, h), M['trim'], rot=(crooked, 0, 0), bevel=0.01)
        B.box('winBarH', (x + sgn * 0.14, along, zc), (0.05, w, 0.07), M['trim'], rot=(crooked, 0, 0), bevel=0.01)
        B.box('winSill', (x + sgn * 0.1, along, zc - h / 2 - 0.1), (0.2, w + 0.3, 0.12), M['trim'], bevel=0.02)

def door(B, M, x, zbase, w=1.15, h=2.25, crooked=0.0):
    y = -B.d / 2
    B.box('doorFrameL', (x - w / 2 - 0.09, y - 0.05, zbase + h / 2), (0.18, 0.16, h + 0.15), M['trim'], bevel=0.02)
    B.box('doorFrameR', (x + w / 2 + 0.09, y - 0.05, zbase + h / 2), (0.18, 0.16, h + 0.15), M['trim'], bevel=0.02)
    B.box('doorLintel', (x, y - 0.05, zbase + h + 0.08), (w + 0.36, 0.16, 0.2), M['trim'], bevel=0.02)
    B.box('door', (x, y - 0.03, zbase + h / 2), (w, 0.09, h), M['door'], rot=(0, crooked, 0), bevel=0.02)
    B.box('doorBrace', (x, y - 0.1, zbase + h / 2), (w * 0.92, 0.05, 0.16), M['trim'], rot=(0, 0.5 + crooked, 0), bevel=0.01)
    for hz in (0.35, 1.85):
        B.box('hinge', (x - w / 2 + 0.12, y - 0.11, zbase + hz), (0.34, 0.04, 0.1), M['iron'], bevel=0.01)
    B.sphere('knob', (x + w / 2 - 0.18, y - 0.16, zbase + 1.05), 0.07, M['iron'])
    B.box('step', (x, y - 0.42, zbase + 0.09), (w + 0.5, 0.85, 0.18), M['stoneDark'], bevel=0.03)

def lantern(B, M, x, z):
    y = -B.d / 2 - 0.32
    B.cyl('lampPost', (x, y + 0.22, z + 0.28), 0.035, 0.5, M['iron'], rot=(math.pi / 2.4, 0, 0), verts=8, bevel=0)
    B.box('lampCage', (x, y, z), (0.22, 0.22, 0.3), M['iron'], bevel=0.02)
    B.box('lampCore', (x, y, z), (0.13, 0.13, 0.19), M['lampGlow'], bevel=0.02)
    B.cyl('lampCap', (x, y, z + 0.22), 0.2, 0.12, M['iron'], r2=0.05, verts=8, bevel=0.01)

def chimney(B, M, x, y, z0, rows=6, bent=0.0):
    for i in range(rows):
        B.box('chimneyStone', (x + bent * i * i * 0.12, y + bent * i * 0.15, z0 + 0.3 + i * 0.52),
              (0.72, 0.72, 0.55), M['stone'] if i % 2 else M['stoneDark'], rot=(0, 0, bent * i * 0.04), bevel=0.03)
    top = z0 + 0.3 + rows * 0.52
    B.box('chimneyCap', (x + bent * rows * rows * 0.12, y + bent * rows * 0.15, top + 0.06), (1.0, 1.0, 0.16), M['stoneDark'], bevel=0.03)
    B.cyl('chimneyPot', (x + bent * rows * rows * 0.12, y + bent * rows * 0.15, top + 0.3), 0.17, 0.34, M['darkWood'], r2=0.22, verts=10)

def patch_plates(B, M, rng, n=2):
    for i in range(n):
        x = rng.uniform(-B.w * 0.38, B.w * 0.38)
        z = rng.uniform(1.2, B.wallTop - 0.7)
        m = M['rust'] if i % 2 == 0 else M['tealPatch']
        B.box('patchPlate', (x, -B.d / 2 - 0.04, z), (rng.uniform(0.8, 1.3), 0.06, rng.uniform(0.55, 0.85)), m,
              rot=(0, rng.uniform(-0.1, 0.1), 0), bevel=0.015)

def gable_roof(B, M, wallTop, roofH, ov=0.55):
    hd = B.d / 2 + ov
    slope = math.hypot(hd, roofH); ang = math.atan2(roofH, hd)
    for sgn in (-1, 1):
        B.box('roofPanel', (0, sgn * hd / 2, wallTop + roofH / 2 + 0.07), (B.w + ov * 2, slope + 0.25, 0.12),
              M['roof'], rot=(sgn * -ang, 0, 0), bevel=0.03)
        B.box('eaveTrim', (0, sgn * (B.d / 2 + 0.06), wallTop - 0.12), (B.w + 0.24, 0.16, 0.2), M['trim'], bevel=0.02)
    B.cyl('ridge', (0, 0, wallTop + roofH + 0.1), 0.1, B.w + ov * 2 + 0.2, M['trim'], rot=(0, math.pi / 2, 0), verts=10)
    for sx in (-1, 1):
        B.triangle('gable', [(sx * B.w / 2, -B.d / 2, wallTop - 0.05), (sx * B.w / 2, B.d / 2, wallTop - 0.05),
                             (sx * B.w / 2, 0, wallTop + roofH - 0.05)], M['gable'])

def base_shell(B, M, wallH, roofH):
    wallTop = wallH + 0.5
    B.wallTop = wallTop
    B.box('foundation', (0, 0, 0.25), (B.w + 0.3, B.d + 0.3, 0.5), M['stoneDark'], bevel=0.04)
    B.box('walls', (0, 0, 0.5 + wallH / 2), (B.w, wallH, B.d), M['wall'], bevel=0.05)
    for sx in (-1, 1):
        for sy in (-1, 1):
            B.box('cornerBatten', (sx * (B.w / 2 + 0.03), sy * (B.d / 2 + 0.03), 0.5 + wallH / 2),
                  (0.22, 0.22, wallH), M['trim'], bevel=0.03)
    B.box('waterTable', (0, -(B.d / 2 + 0.05), 0.62), (B.w + 0.2, 0.14, 0.16), M['trim'], bevel=0.02)
    B.box('waterTable', (0, (B.d / 2 + 0.05), 0.62), (B.w + 0.2, 0.14, 0.16), M['trim'], bevel=0.02)
    return wallTop

def build_house(kind):
    seed = abs(hash(kind)) % 10000
    rng = random.Random(seed)
    P = {
        'cottage': dict(w=5.2, d=4.6, wallH=3.1, roofH=2.2, wall=(0.80, 0.70, 0.52), roof=(0.50, 0.27, 0.19), shutter=(0.30, 0.42, 0.30)),
        'tall':    dict(w=5.0, d=4.4, wallH=4.2, roofH=1.9, wall=(0.78, 0.66, 0.48), roof=(0.38, 0.34, 0.30), shutter=(0.45, 0.30, 0.24)),
        'shed':    dict(w=4.8, d=4.0, wallH=2.6, roofH=0.0,   wall=(0.55, 0.42, 0.29), roof=(0.44, 0.28, 0.17), shutter=(0.35, 0.30, 0.22)),
        'witch':   dict(w=6.4, d=5.6, wallH=3.4, roofH=3.0, wall=(0.40, 0.36, 0.40), roof=(0.30, 0.30, 0.36), shutter=(0.25, 0.20, 0.28)),
        'bell':    dict(w=5.4, d=5.4, wallH=7.4, roofH=0.0,   wall=(0.52, 0.50, 0.46), roof=(0.36, 0.38, 0.44), shutter=(0.30, 0.26, 0.22)),
    }[kind]
    reset()
    B = Builder(kind); B.w = P['w']; B.d = P['d']
    M = {}
    M['wall'] = mat(f"{kind}_wall", tex=make_image(f"{kind}_wallTex", 256, felt_painter(P['wall'], 0.14), seed + 1))
    M['roof'] = mat(f"{kind}_roof", tex=make_image(f"{kind}_roofTex", 256, shingle_painter(P['roof']), seed + 2), rough=0.85)
    M['stone'] = mat(f"{kind}_stone", tex=make_image(f"{kind}_stoneTex", 256, stone_painter(), seed + 3))
    M['stoneDark'] = mat(f"{kind}_stoneDark", tex=make_image(f"{kind}_stoneDarkTex", 256, stone_painter((0.34, 0.32, 0.30)), seed + 4))
    M['trim'] = mat(f"{kind}_trim", tex=make_image(f"{kind}_trimTex", 256, plank_painter((0.30, 0.20, 0.12)), seed + 5))
    M['door'] = mat(f"{kind}_door", tex=make_image(f"{kind}_doorTex", 256, plank_painter((0.42, 0.28, 0.15)), seed + 6))
    M['gable'] = M['trim']
    M['shutter'] = mat(f"{kind}_shutter", color=P['shutter'], rough=0.9)
    M['iron'] = mat(f"{kind}_iron", color=(0.16, 0.16, 0.18), rough=0.5, metal=0.8)
    M['rust'] = mat(f"{kind}_rust", color=(0.47, 0.24, 0.15), rough=0.7, metal=0.35)
    M['tealPatch'] = mat(f"{kind}_teal", color=(0.20, 0.34, 0.34), rough=0.8, metal=0.2)
    M['winLit'] = mat(f"{kind}_winLit", color=(0.30, 0.22, 0.10), rough=0.4, emissive=(1.0, 0.62, 0.28), estr=1.6)
    M['winDark'] = mat(f"{kind}_winDark", color=(0.08, 0.10, 0.14), rough=0.25, metal=0.1)
    M['lampGlow'] = mat(f"{kind}_lampGlow", color=(0.35, 0.25, 0.10), rough=0.4, emissive=(1.0, 0.66, 0.30), estr=2.0)
    M['gold'] = mat(f"{kind}_gold", color=(0.62, 0.45, 0.16), rough=0.35, metal=0.9)
    M['darkWood'] = M['trim']
    M['midWood'] = M['door']

    if kind == 'bell':
        B.wallTop = 0.6 + P['wallH']
        B.box('foundation', (0, 0, 0.3), (B.w + 0.4, B.d + 0.4, 0.6), M['stoneDark'], bevel=0.05)
        B.box('tower', (0, 0, 0.6 + P['wallH'] / 2), (B.w, P['wallH'], B.d), M['wall'], bevel=0.06)
        # quoins: alternating corner stones
        for cz_i in range(9):
            z = 1.1 + cz_i * 0.78
            for sx in (-1, 1):
                for sy in (-1, 1):
                    long_x = (cz_i + (sx > 0)) % 2 == 0
                    dims = (0.85, 0.5, 0.62) if long_x else (0.5, 0.85, 0.62)
                    B.box('quoin', (sx * (B.w / 2 - 0.1), sy * (B.d / 2 - 0.1), z), dims, M['stone'], bevel=0.03)
        # belfry openings + bells on all four faces
        for face, (rot, off) in enumerate([(0, (0, -1)), (0, (0, 1)), (1, (-1, 0)), (1, (1, 0))]):
            pass
        belfry_z = B.wallTop - 1.15
        for (nx, ny) in [(0, -1), (0, 1), (-1, 0), (1, 0)]:
            cx, cy = nx * (B.w / 2 + 0.02), ny * (B.d / 2 + 0.02)
            dims = (1.7, 0.14, 1.9) if nx == 0 else (0.14, 1.7, 1.9)
            B.box('belfryOpen', (cx, cy, belfry_z), dims, M['winDark'], bevel=0.02)
            B.cyl('bell', (nx * (B.w / 2 - 0.15), ny * (B.d / 2 - 0.15), belfry_z + 0.25), 0.30, 0.62, M['gold'], r2=0.52, verts=14, bevel=0.02)
            B.sphere('clapper', (nx * (B.w / 2 - 0.15), ny * (B.d / 2 - 0.15), belfry_z - 0.18), 0.13, M['iron'])
        B.box('cornice', (0, 0, B.wallTop + 0.18), (B.w + 0.9, B.d + 0.9, 0.38), M['stoneDark'], bevel=0.04)
        bpy.ops.mesh.primitive_cone_add(radius1=4.35, radius2=0.0, depth=2.6, vertices=4,
                                        location=(0, 0, B.wallTop + 0.37 + 1.3), rotation=(0, 0, math.pi / 4))
        roof_o = bpy.context.active_object
        B._finish(roof_o, 'bellRoof', M['roof'], 0.04)
        B.cyl('finial', (0, 0, B.wallTop + 3.15), 0.06, 0.5, M['iron'], verts=8, bevel=0)
        B.sphere('finialBall', (0, 0, B.wallTop + 3.45), 0.16, M['gold'])
        door(B, M, 0, 0.6, w=1.3, h=2.4)
        window(B, M, 'front', 0, 4.6, w=0.7, h=1.1, lit=False)
        window(B, M, 'front', 0, 6.4, w=0.55, h=0.9, lit=True)
        save_export(f'house_{kind}')
        return

    wallTop = base_shell(B, M, P['wallH'], P['roofH'])
    B.wallTop = wallTop
    if kind == 'shed':
        # single-slope roof + sloped side cheeks
        for sx in (-1, 1):
            x = sx * B.w / 2
            B.triangle('shedCheek', [(x, -B.d / 2, wallTop - 0.05), (x, B.d / 2, wallTop + 0.75), (x, B.d / 2, wallTop - 0.05)], M['gable'])
            B.triangle('shedCheek', [(x, -B.d / 2, wallTop - 0.05), (x, -B.d / 2, wallTop + 0.75), (x, B.d / 2, wallTop + 0.75)], M['gable'])
        B.box('shedRoof', (0, 0.1, wallTop + 0.48), (B.w + 1.0, B.d + 1.2, 0.12), M['roof'], rot=(0.30, 0, 0), bevel=0.03)
        B.box('shedDoor', (0, -B.d / 2 - 0.05, 1.55), (2.0, 0.09, 2.1), M['door'], bevel=0.02)
        B.box('shedDoorRail', (0, -B.d / 2 - 0.12, 1.55), (2.25, 0.06, 0.16), M['trim'], bevel=0.01)
        window(B, M, 'right', 0, 1.9, w=0.9, h=0.9, lit=False)
        # firewood stack against the side wall
        for i in range(6):
            B.cyl('log', (B.w / 2 + 0.35, -0.9 + (i % 3) * 0.42, 0.85 + (i // 3) * 0.4), 0.19, 1.5, M['door'], rot=(0, math.pi / 2, 0), verts=10)
        patch_plates(B, M, rng, 2)
    else:
        gable_roof(B, M, wallTop, P['roofH'], ov=0.6 if kind == 'witch' else 0.55)
        if kind == 'cottage':
            door(B, M, -1.25, 0.5)
            lantern(B, M, -0.15, 2.15)
            window(B, M, 'front', 1.35, 1.95, lit=True)
            window(B, M, 'left', 0.4, 1.95, lit=False)
            window(B, M, 'back', -0.8, 1.95, lit=True)
            chimney(B, M, 1.55, 0.7, wallTop + 0.9, rows=5)
            patch_plates(B, M, rng, 2)
        elif kind == 'tall':
            door(B, M, 0, 0.5)
            window(B, M, 'front', -1.4, 1.8, lit=True); window(B, M, 'front', 1.4, 1.8, lit=False)
            window(B, M, 'front', -1.4, 3.9, lit=True); window(B, M, 'front', 1.4, 3.9, lit=True)
            window(B, M, 'right', 0, 3.9, lit=False); window(B, M, 'back', 0, 3.9, lit=True)
            # balcony over the door
            B.box('balconySlab', (0, -B.d / 2 - 0.45, 3.05), (3.6, 0.95, 0.14), M['trim'], bevel=0.03)
            for i in range(9):
                bx = -1.7 + i * 0.425
                B.cyl('baluster', (bx, -B.d / 2 - 0.88, 3.45), 0.035, 0.7, M['trim'], verts=8, bevel=0)
            B.box('balconyRail', (0, -B.d / 2 - 0.88, 3.83), (3.6, 0.09, 0.09), M['trim'], bevel=0.02)
            chimney(B, M, -1.5, 0.6, wallTop + 0.7, rows=5)
            patch_plates(B, M, rng, 1)
        elif kind == 'witch':
            door(B, M, -0.9, 0.5, crooked=0.06)
            # leaning porch
            for px in (-2.6, 0.8):
                B.box('porchPost', (px, -B.d / 2 - 1.05, 1.75), (0.18, 0.18, 2.5), M['trim'], rot=(0.1, 0.14, 0), bevel=0.02)
            B.box('porchRoof', (-0.9, -B.d / 2 - 0.62, 3.05), (4.3, 1.7, 0.1), M['roof'], rot=(0.34, 0, 0.05), bevel=0.03)
            window(B, M, 'front', 1.7, 2.2, w=0.95, h=1.1, lit=True, crooked=0.13)
            window(B, M, 'front', -2.5, 2.5, w=0.7, h=0.85, lit=False, crooked=-0.1)
            window(B, M, 'right', 0.3, 2.3, w=0.9, h=1.05, lit=True, crooked=0.08)
            chimney(B, M, 1.4, 0.9, wallTop + 1.2, rows=7, bent=0.55)
            patch_plates(B, M, rng, 3)
            # hanging bundle of sticks by the door
            for i in range(4):
                B.limb('witchStick', (-2.2 + i * 0.12, -B.d / 2 - 0.3, 2.3), (-2.3 + i * 0.16, -B.d / 2 - 0.42, 1.35), 0.035, 0.015, M['trim'], verts=7)
    save_export(f'house_{kind}')

for kind in ('cottage', 'tall', 'shed', 'witch', 'bell'):
    build_house(kind)
print('HOUSES_DONE')
