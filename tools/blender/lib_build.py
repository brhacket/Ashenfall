# Shared Blender builders for Cinderfall assets (run inside Blender via MCP).
import bpy, math, os
import numpy as np
from mathutils import Vector

ROOT = '/home/user/Ashenfall'

def reset():
    bpy.ops.wm.read_homefile(use_empty=True)

# ---------- procedural painted image textures (packed into the .blend) ----------
def _noise2(rng, size, cell_x, cell_y):
    ny = max(2, -(-size // max(1, cell_y))); nx = max(2, -(-size // max(1, cell_x)))
    low = rng.random((ny, nx))
    up = np.kron(low, np.ones((cell_y, cell_x)))[:size, :size]
    return up

IMAGE_NORMALS = {}

def make_image(name, size, painter, seed=7):
    rng = np.random.default_rng(seed)
    arr = np.zeros((size, size, 4), dtype=np.float32); arr[..., 3] = 1.0
    painter(arr, rng, size)
    img = bpy.data.images.new(name, size, size, alpha=True)
    img.pixels = arr[::-1].ravel().tolist()
    img.pack()
    # photo-scan relief: tangent-space normal derived from albedo luminance
    lum = arr[..., :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    gx = np.roll(lum, -1, axis=1) - np.roll(lum, 1, axis=1)
    gy = np.roll(lum, -1, axis=0) - np.roll(lum, 1, axis=0)
    nx, ny = -gx * 2.2, gy * 2.2
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    na = np.zeros((size, size, 4), dtype=np.float32)
    na[..., 0] = nx * inv * 0.5 + 0.5; na[..., 1] = ny * inv * 0.5 + 0.5; na[..., 2] = inv * 0.5 + 0.5
    na[..., 3] = 1.0
    nimg = bpy.data.images.new(name + '_nrm', size, size, alpha=True)
    nimg.pixels = na[::-1].ravel().tolist()
    nimg.pack()
    nimg.colorspace_settings.name = 'Non-Color'
    IMAGE_NORMALS[img.name] = nimg  # key by ACTUAL image name (Blender may suffix .001)
    return img

def felt_painter(base, amp=0.16, cell=5, speck=0.05):
    def f(a, rng, s):
        n = _noise2(rng, s, cell, cell)
        grain = _noise2(rng, s, 2, 2) * 0.6 + rng.random((s, s)) * 0.4
        mottle = _noise2(rng, s, 44, 44)
        fib = _noise2(rng, s, 2, 16) * 0.5 + _noise2(rng, s, 16, 2) * 0.5
        shade = (1 - amp + n * amp * 0.65 + grain * amp * 0.35 + rng.random((s, s)) * speck
                 + (mottle - 0.5) * 0.14 + (fib - 0.5) * 0.12)
        a[..., :3] = np.array(base, dtype=np.float32) * shade[..., None]
    return f

def stone_painter(base=(0.46, 0.43, 0.39)):
    def f(a, rng, s):
        n = _noise2(rng, s, 42, 42) * 0.5 + _noise2(rng, s, 9, 9) * 0.35 + rng.random((s, s)) * 0.15
        shade = 0.68 + n * 0.55
        for _ in range(7):  # wandering hairline cracks
            x, y = rng.integers(0, s, 2)
            for _st in range(int(rng.integers(14, 40))):
                x = int(np.clip(x + rng.integers(-2, 3), 0, s - 1)); y = int(np.clip(y + rng.integers(-2, 3), 0, s - 1))
                shade[max(0, y - 1):y + 1, max(0, x - 1):x + 1] *= 0.55
        shade = np.where(rng.random((s, s)) > 0.996, shade * 0.5, shade)
        col = np.array(base, dtype=np.float32) * shade[..., None]
        lich = _noise2(rng, s, 30, 30) > 0.86
        col[lich] = np.array((0.42, 0.48, 0.34), dtype=np.float32) * (shade[lich] * 0.8)[..., None]
        a[..., :3] = col
    return f

def plank_painter(base=(0.45, 0.32, 0.18)):
    def f(a, rng, s):
        bands = s // 6
        row = (np.arange(s) // bands)
        band_shade = rng.uniform(0.82, 1.12, size=int(row.max()) + 1)[row]
        yy, xx = np.mgrid[0:s, 0:s]
        warp = _noise2(rng, s, 20, 20) * 9.0
        rings = 0.5 + 0.5 * np.sin((yy + warp) * 0.85 + _noise2(rng, s, 34, 34) * 2.0)
        grain = _noise2(rng, s, 26, 3)
        shade = (band_shade[:, None] * (0.82 + rings * 0.16 + grain * 0.16 + rng.random((s, s)) * 0.05))
        for _ in range(3):  # knots
            kx, ky = rng.integers(20, s - 20, 2)
            d = np.sqrt(((xx - kx) / 9.0) ** 2 + ((yy - ky) / 5.0) ** 2)
            shade *= np.where(d < 2.2, 0.55 + d * 0.18, 1.0)
        seams = ((np.arange(s) % bands) < 2)[:, None]
        shade = np.where(seams, shade * 0.45, shade)
        a[..., :3] = np.array(base, dtype=np.float32) * shade[..., None]
    return f

def shingle_painter(base=(0.48, 0.26, 0.18)):
    def f(a, rng, s):
        rh, sw = s // 8, s // 6
        rows, cols = s // rh + 1, s // sw + 1
        grid = rng.uniform(0.75, 1.18, size=(rows, cols))
        yy, xx = np.mgrid[0:s, 0:s]
        r_idx = yy // rh
        c_idx = (xx + (r_idx % 2) * (sw // 2)) // sw
        shade = grid[r_idx, c_idx]
        seam_r = ((yy % rh) < 3); seam_c = (((xx + (r_idx % 2) * (sw // 2)) % sw) < 3)
        shade = np.where(seam_r | seam_c, shade * 0.5, shade)
        shade = shade * (0.88 + rng.random((s, s)) * 0.14)
        shade = shade * (0.9 + _noise2(rng, s, 30, 4) * 0.18)
        a[..., :3] = np.array(base, dtype=np.float32) * shade[..., None]
    return f

def bark_painter(base=(0.38, 0.28, 0.19)):
    def f(a, rng, s):
        n = _noise2(rng, s, 4, 44)
        shade = 0.7 + n * 0.55
        for _ in range(46):
            x = int(rng.integers(0, s)); y0 = int(rng.integers(0, s - 40)); ln = int(rng.integers(18, 90))
            shade[y0:y0 + ln, max(0, x - 1):x + 2] *= 0.45
        moss = _noise2(rng, s, 26, 26) > 0.82
        shade = np.where(moss, shade * 0.75, shade)
        a[..., :3] = np.array(base, dtype=np.float32) * shade[..., None]
        a[..., :3][moss] = np.array((0.30, 0.34, 0.20), dtype=np.float32) * shade[moss][..., None]
    return f

def mat(name, color=None, rough=0.92, metal=0.0, tex=None, emissive=None, estr=0.0, nstr=0.55):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if tex is not None:
        tn = m.node_tree.nodes.new('ShaderNodeTexImage')
        tn.image = tex
        m.node_tree.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
        nimg = IMAGE_NORMALS.get(tex.name)
        if nimg is not None:
            nn = m.node_tree.nodes.new('ShaderNodeTexImage')
            nn.image = nimg
            nm = m.node_tree.nodes.new('ShaderNodeNormalMap')
            nm.inputs['Strength'].default_value = nstr
            m.node_tree.links.new(nn.outputs['Color'], nm.inputs['Color'])
            m.node_tree.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    elif color is not None:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    if emissive is not None:
        for key in ("Emission Color", "Emission"):
            if key in bsdf.inputs:
                bsdf.inputs[key].default_value = (*emissive, 1.0); break
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = estr
    return m

# ---------- geometry helpers ----------
class Builder:
    def __init__(self, root_name):
        self.root = bpy.data.objects.new(root_name, None)
        bpy.context.collection.objects.link(self.root)
        self.parts = []
    def _finish(self, o, name, material, bevel_w=0.0, parent=None):
        o.name = name
        if material: o.data.materials.append(material)
        if bevel_w > 0:
            mod = o.modifiers.new("bev", 'BEVEL'); mod.width = bevel_w; mod.segments = 2
        o.parent = parent or self.root
        self.parts.append(o)
        return o
    def box(self, name, loc, dims, material, rot=(0, 0, 0), bevel=0.03, parent=None):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        o = bpy.context.active_object
        o.scale = dims  # local-axis scale (correct for rotated boxes too)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bw = min(bevel, min(dims) * 0.22) if bevel else 0
        return self._finish(o, name, material, bw, parent)
    def cyl(self, name, loc, radius, depth, material, rot=(0, 0, 0), r2=None, verts=18, bevel=0.02, parent=None):
        if r2 is None:
            bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=loc, rotation=rot, vertices=verts)
        else:
            bpy.ops.mesh.primitive_cone_add(radius1=radius, radius2=r2, depth=depth, location=loc, rotation=rot, vertices=verts)
        o = bpy.context.active_object
        return self._finish(o, name, material, bevel, parent)
    def torus(self, name, loc, major, minor, material, rot=(0, 0, 0), parent=None):
        bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor,
                                         major_segments=24, minor_segments=10, location=loc, rotation=rot)
        o = bpy.context.active_object
        return self._finish(o, name, material, 0, parent)
    def ico(self, name, loc, radius, material, scale=(1, 1, 1), rot=(0, 0, 0), parent=None):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=radius, location=loc, rotation=rot)
        o = bpy.context.active_object
        o.scale = scale
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        return self._finish(o, name, material, 0, parent)
    def sphere(self, name, loc, radius, material, parent=None):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=loc, segments=12, ring_count=8)
        o = bpy.context.active_object
        return self._finish(o, name, material, 0, parent)
    def limb(self, name, p1, p2, r1, r2, material, verts=9):
        a, b = Vector(p1), Vector(p2)
        d = b - a
        bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=d.length,
                                         location=(a + b) / 2, vertices=verts)
        o = bpy.context.active_object
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
        return self._finish(o, name, material, min(0.02, r1 * 0.3))
    def triangle(self, name, verts, material, thickness=0.08):
        me = bpy.data.meshes.new(name + "_mesh")
        me.from_pydata(verts, [], [(0, 1, 2)])
        me.update()
        o = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(o)
        sol = o.modifiers.new("sol", 'SOLIDIFY'); sol.thickness = thickness
        return self._finish(o, name, material, 0)
    def empty(self, name, loc, rot=(0, 0, 0), parent=None):
        e = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(e)
        e.location = loc; e.rotation_euler = rot
        e.parent = parent or self.root
        return e

def _smooth_all():
    # Cartoon-smooth shading WITHOUT adding polygons: smooth normals on every
    # mesh + edge-split modifier keeps only >55-degree edges hard (cube
    # corners), so bevels and curves shade soft while boxes stay boxy.
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        for poly in o.data.polygons:
            poly.use_smooth = True
        m = o.modifiers.new('smoothEdges', 'EDGE_SPLIT')
        m.split_angle = math.radians(55)

def save_export(name):
    _smooth_all()
    bpy.ops.wm.save_as_mainfile(filepath=f'{ROOT}/assets/blender/{name}.blend')
    bpy.ops.export_scene.gltf(filepath=f'{ROOT}/assets/models/{name}.glb',
                              export_format='GLB', export_apply=True,
                              export_draco_mesh_compression_enable=False)
    print(f'EXPORTED {name} objects={len(bpy.data.objects)}')
