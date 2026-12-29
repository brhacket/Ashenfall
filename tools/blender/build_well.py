# Cinderfall asset builder: Town Well (Blender 4.2, run via Blender MCP execute_code)
# Source of truth for assets/models/well.glb + assets/blender/well.blend
import bpy, math, os

bpy.ops.wm.read_homefile(use_empty=True)

def mat(name, rgb, rough=0.95, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    return m

stone     = mat("stone",     (0.36, 0.34, 0.31), 0.95)
stoneDark = mat("stoneDark", (0.22, 0.21, 0.20), 0.95)
darkWood  = mat("darkWood",  (0.20, 0.13, 0.08), 0.9)
midWood   = mat("midWood",   (0.38, 0.25, 0.13), 0.9)
rust      = mat("rust",      (0.42, 0.20, 0.12), 0.7, 0.35)
iron      = mat("iron",      (0.14, 0.14, 0.16), 0.5, 0.8)
ropeMat   = mat("rope",      (0.55, 0.45, 0.30), 1.0)
shaftMat  = mat("shaftDark", (0.02, 0.02, 0.03), 1.0)
waterMat  = mat("water",     (0.04, 0.09, 0.15), 0.18)

root = bpy.data.objects.new("Well", None)
bpy.context.collection.objects.link(root)
parts = []

def finish(o, name, material):
    o.name = name
    if material:
        o.data.materials.append(material)
    o.parent = root
    parts.append(o)
    return o

def box(name, loc, dims, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.active_object
    o.dimensions = dims
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, name, material)

def cyl(name, loc, radius, depth, material, rot=(0, 0, 0), r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=loc, rotation=rot, vertices=20)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=radius, radius2=r2, depth=depth, location=loc, rotation=rot, vertices=20)
    o = bpy.context.active_object
    return finish(o, name, material)

def torus(name, loc, major, minor, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor,
                                     major_segments=24, minor_segments=10, location=loc, rotation=rot)
    o = bpy.context.active_object
    return finish(o, name, material)

# Stone ring: two courses of individual blocks (many tiny parts, no blob)
for layer in range(2):
    z = 0.42 + layer * 0.64
    off = math.radians(18 * layer)
    for i in range(10):
        a = off + i * (2 * math.pi / 10)
        x, y = 1.95 * math.cos(a), 1.95 * math.sin(a)
        m = stone if (i + layer) % 3 else stoneDark
        box(f"ringStone_{layer}_{i}", (x, y, z), (1.28, 0.55, 0.62), m, rot=(0, 0, a + math.pi / 2))
# Dark shaft (normals flipped inward via negative scale) + water far below
shaft = cyl("shaft", (0, 0, 0.85), 1.72, 1.7, shaftMat)
shaft.scale = (-1, 1, 1)
bpy.context.view_layer.objects.active = shaft
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
cyl("water", (0, 0, 0.5), 1.7, 0.08, waterMat)
torus("rim", (0, 0, 1.66), 1.98, 0.16, stoneDark)
for i in range(10):
    a = i * (2 * math.pi / 10) + 0.31
    x, y = 1.98 * math.cos(a), 1.98 * math.sin(a)
    m = stoneDark if i % 2 else stone
    box(f"capStone_{i}", (x, y, 1.8), (1.3, 0.72, 0.18), m, rot=(0, 0, a + math.pi / 2))
# Posts, axle, crank
for sx in (-2.05, 2.05):
    box("post", (sx, 0, 2.17), (0.34, 0.34, 4.35), darkWood)
    box("postFoot", (sx, 0, 0.2), (0.7, 0.7, 0.4), stoneDark)
    box("postBrace", (sx, 0, 0.85), (0.24, 0.24, 1.6), darkWood,
        rot=(0, 0.6 * (1 if sx > 0 else -1), 0))
cyl("axle", (0, 0, 3.1), 0.15, 4.8, midWood, rot=(0, math.pi / 2, 0))
for wx in (-1.7, 0.22, 1.7):
    torus("axleWrap", (wx, 0, 3.1), 0.17, 0.045, darkWood, rot=(0, math.pi / 2, 0))
box("crankArm", (2.52, 0, 2.78), (0.13, 0.13, 1.15), iron)
cyl("crankHandle", (2.78, 0, 2.48), 0.07, 0.55, darkWood, rot=(0, math.pi / 2, 0))
# Rope + bucket
cyl("rope", (0.22, 0, 2.52), 0.045, 1.15, ropeMat)
bucket = cyl("bucket", (0.22, 0, 1.72), 0.31, 0.55, midWood, r2=0.4)
torus("bucketHoopLow", (0.22, 0, 1.56), 0.35, 0.035, iron)
torus("bucketHoopHigh", (0.22, 0, 1.92), 0.4, 0.035, iron)
torus("bucketHandle", (0.22, 0, 2.02), 0.36, 0.03, iron, rot=(math.pi / 2, 0, 0))
# Roof: two rusted panels + ridge beam over eaves-top posts
for sgn in (-1, 1):
    box("roofPanel", (0, sgn * 1.32, 4.62), (5.05, 3.3, 0.09), rust, rot=(sgn * -0.62, 0, 0))
    box("roofTrim", (0, sgn * 2.82, 3.95), (5.05, 0.22, 0.14), darkWood, rot=(sgn * -0.62, 0, 0))
box("ridgeBeam", (0, 0, 5.32), (5.2, 0.3, 0.18), darkWood)

bpy.ops.wm.save_as_mainfile(filepath='/home/user/Ashenfall/assets/blender/well.blend')
bpy.ops.export_scene.gltf(filepath='/home/user/Ashenfall/assets/models/well.glb',
                          export_format='GLB', export_apply=True,
                          export_draco_mesh_compression_enable=False)
print(f"WELL_BUILT parts={len(parts)} objects={[o.name for o in bpy.data.objects][:8]}...")
