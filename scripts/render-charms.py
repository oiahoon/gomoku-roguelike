"""Render five original, transparent school ornaments for Bloom.
blender -b --factory-startup -t 6 --python-exit-code 1 -P scripts/render-charms.py
cwebp -m 6 -q 92 -alpha_q 96 .tmp/charms/charms.png -o school-charms.webp
"""
import bpy
from math import pi, sin, cos
from mathutils import Vector
from pathlib import Path

folder = Path(__file__).resolve().parents[1] / '.tmp/charms'
folder.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
data = bpy.data
scene = bpy.context.scene
scene.name = '弈境 · 五派'
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 24
scene.cycles.max_bounces = 4
scene.cycles.use_denoising = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = 5 * 288
scene.render.resolution_y = 288
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.filepath = str(folder / 'charms.png')
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = -1.0
sky = scene.world = data.worlds.new('天光')
sky.node_tree.nodes['Background'].inputs['Color'].default_value = (.7,.79,1,1)
sky.node_tree.nodes['Background'].inputs['Strength'].default_value = .44


def section(label):
    collection = data.collections.new(label)
    scene.collection.children.link(collection)
    return collection


def obj(name, geometry):
    ob = data.objects.new(name, geometry)
    group.objects.link(ob)
    return ob


group = section('相机与灯光')
camera = data.cameras.new('五连幅')
camera.type = 'ORTHO'
camera.ortho_scale = 10
scene.camera = obj('五连幅', camera)
scene.camera.location = (0, 0, 8)
for y, z, power, tint in (
    (3.4,4,610,(1,.95,.86)), (-3,2,390,(.72,.82,1)), (1.5,.7,370,(1,.73,.4))
):
    light = data.lights.new('长窗', 'AREA')
    light.energy, light.color = power, tint
    light.shape, light.size, light.size_y = 'RECTANGLE', 15, 1
    lamp = obj('长窗',light)
    lamp.location = (0,y,z)
    lamp.rotation_euler = (-lamp.location).to_track_quat('-Z','Y').to_euler()


def material(code, metal=.15, emission=0):
    rgb = tuple((int(code[i:i+2],16)/255)**2.2 for i in (0,2,4)) + (1,)
    mat = data.materials.new(code)
    inputs = mat.node_tree.nodes['Principled BSDF'].inputs
    inputs['Base Color'].default_value = rgb
    inputs['Metallic'].default_value = metal
    inputs['Roughness'].default_value = .36
    inputs['Emission Color'].default_value = rgb
    inputs['Emission Strength'].default_value = emission
    return mat


bronze, gold, amber, light, frost = (
    material('8c350a',.65), material('ff9e16',.73,.28), material('f74306',.56,.38),
    material('ffd347',.46,.55), material('fbffff',.18,.6)
)


def pt(x,y,z):
    return (origin+x*.01,y*.01,z*.01)


def geometry(name, points, faces, materials, facets=None):
    mesh = data.meshes.new(name)
    mesh.from_pydata([pt(*p) for p in points], [], faces)
    for mat in materials:
        mesh.materials.append(mat)
    if facets:
        for face, index in zip(mesh.polygons,facets):
            face.material_index = index
    return obj(name,mesh)


def wire(points, z, mat, radius, end=.18):
    line = data.curves.new('描金', 'CURVE')
    line.dimensions, line.resolution_u = '3D', 9
    line.bevel_depth, line.bevel_resolution = radius*.01, 3
    path = line.splines.new('BEZIER')
    path.bezier_points.add(len(points)-1)
    for i,(p,(x,y)) in enumerate(zip(path.bezier_points,points)):
        p.co = pt(x,y,z)
        p.handle_left_type = p.handle_right_type = 'AUTO'
        p.radius = end+(1-end)*sin(pi*i/(len(points)-1))
    line.materials.append(mat)
    return obj('描金',line)


def pearl(x,y,z,r,mat,stretch=1,angle=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=.01*r, location=pt(x,y,z))
    bead = bpy.context.object
    bead.name = '露'
    bead.scale.y, bead.rotation_euler.z = stretch,angle
    bead.data.materials.append(mat)
    scene.collection.objects.unlink(bead)
    group.objects.link(bead)


# A bent, knife-edged prism along a quadratic spine. Both banks pick up
# different window reflections. Each higher leaf casts onto the one below.
def blade(a,b,c,z,w,mats,vein=None,bend=1):
    points, faces, spine = [],[],[]
    for j in range(21):
        t, u = j/20, 1-j/20
        p = a*u*u+2*b*t*u+c*t*t
        n = (b*u-a*u+c*t-b*t).normalized()
        width = max(.018,sin(pi*t)**.78*(1+bend*(.45-t)*.76))*w
        h = z+sin(t*pi)*w*.13
        for side,depth in [(-1,0),(-.8,.18),(.09,.45),(.83,.13),(1,0)]:
            points.append((p.x-n.y*width*side,p.y+n.x*width*side,h+depth*width))
        if not j%4:
            spine.append((p.x,p.y))
        if j:
            for k in range(4):
                i = j*5+k
                faces.append((i-5,i,i+1,i-4))
    geometry('折面',points,faces,mats,[0,1,2,3]*20)
    if vein:
        wire(spine,z+w*.58,vein,1.22)


def petal(a,b,c,*args,**kw):
    blade(Vector(a),Vector(b),Vector(c),*args,**kw)


group,origin = section('金乌 · 熔金翼'),-4
for j,(cx,cy,x,y) in enumerate([(61,-5,81,87),(68,-20,88,46),(58,-37,88,7),
                                (46,-56,73,-29),(31,-72,52,-58),(10,-83,12,-83)]):
    petal((-87,-34+j*3),(cx,cy),(x,y),j*3.7,14-j*.83,
          [bronze,amber if j%2==0 else bronze,gold,light],light)
petal((-85,-46),(-56,31),(47,61),23,13,[amber,bronze,gold,light])
petal((-85,-40),(-67,21),(3,73),29,10,[gold,amber,gold,light])
petal((-90,-55),(-27,24),(64,34),35,13,[gold,amber,light,gold],light)
petal((-91,-57),(-63,14),(-29,54),42,11,[bronze,amber,light,gold])
wire([(-90,-50),(-53,-18),(-9,-12),(26,-7),(60,12)],50,light,3)
for i in range(5):
    pearl(-47+i*17,57+i**2*1.7,44,2+i%2,light,1.85,-.74)


group,origin = section('青木 · 玉叶'),-2
ink, jade, mint = material('024d43'),material('079766',.23),material('54ed9c',.28,.1)
for j,(a,b,c,w) in enumerate([
        ((-56,-53),(-72,4),(-34,60),24), ((-10,-19),(0,56),(72,89),24),
        ((0,8),(44,-11),(93,32),20), ((-34,-42),(23,-74),(80,-24),20),
        ((-25,-28),(-39,24),(2,88),16), ((-76,-69),(-37,-46),(20,-87),14)]):
    petal(a,b,c,j*6,w,[ink,jade,mint,gold],light,bend=.63)
wire([(-94,-83),(-51,-53),(-15,-14),(33,47)],42,gold,3.4)
wire([(-85,-75),(-56,-21),(-83,6),(-84,43)],44,light,1.85)
for x,y,r in [(-82,37,6),(42,-36,8),(52,70,5),(-39,21,5),(76,54,3)]:
    pearl(x,y,48,r,mint)
    pearl(x-1,y+2,48+r,r*.35,frost)


group,origin = section('逐浪 · 回澜'),0
deep, ocean, foam = material('062357'),material('035ba9',.25),material('2ee2fa',.12,.24)
# Curl the lip back over a dark tube of water.
for j,(a,b,c,w) in enumerate([
        ((-90,-81),(62,-110),(81,23),34),((-65,-85),(110,-45),(43,51),37),
        ((75,-4),(63,97),(-32,58),21),((-25,-70),(92,-97),(94,22),14),
        ((-9,-74),(101,-37),(39,27),15),((-88,-71),(34,-67),(31,5),20),
        ((-92,-51),(-34,-71),(-9,-8),10),((72,18),(18,100),(-61,23),18),
        ((-45,39),(-69,4),(-35,-9),9), ((-58,27),(-21,43),(-15,13),7)]):
    petal(a,b,c,j*3,w,[deep,ocean,foam,frost] if j<7 else [ocean,foam,frost,frost])
wire([(-84,-83),(-22,-86),(56,-53),(90,0)],35,frost,2)
wire([(-68,-62),(13,-42),(31,7),(5,38),(-28,30)],34,light,1.75)
wire([(-68,35),(-40,66),(20,75),(59,53)],36,frost,4.7)
for j,(x,y,r) in enumerate([(-54,57,7),(-27,76,4),(6,86,3),(-79,49,4),(-79,23,4),
                           (-59,-9,3),(-14,12,4),(-34,-6,6),(-89,9,3),(72,42,3)]):
    pearl(x,y,42,r,frost if j%2 else foam,1.6,(-1+j*.22))


group,origin = section('镇岳 · 金印'),2
red, lacquer, ochre = material('c51e0b'),material('570d12'),material('f98437',.27)
for r,z,mat in [(75,0,lacquer),(73,8,gold),(67,14,red),(59,20,light),(55,23,lacquer)]:
    bpy.ops.mesh.primitive_cube_add(location=pt(0,0,z),scale=(r*.01,r*.01,.06))
    tile = bpy.context.object
    tile.name='印'
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    bevel=tile.modifiers.new('磨边','BEVEL')
    bevel.width,bevel.segments=.034,4
    tile.data.materials.append(mat)
    scene.collection.objects.unlink(tile)
    group.objects.link(tile)
pearl(27,30,28,13,light)
for j,(x,y,w) in enumerate([(-33,10,22),(33,2,23),(-4,45,38)]):
    h = 32+j*8
    geometry('山',[(x-w,-32,h),(x-5,-32,h+9),(x+w,-32,h),(x,y,h+4),(x+6,-4,h+9)],
             [(0,1,3),(1,4,3),(1,2,4),(2,3,4)],[light,ochre,gold,amber],[0,1,2,3])
wire([(-52,-31),(-27,-27),(8,-33),(43,-24),(56,-26)],62,frost,2.9)
wire([(-48,-43),(-19,-41),(17,-43),(49,-36)],60,gold,1.8)
for x in [-62,62]:
    for y in [-62,62]:
        pearl(x,y,34,5,gold)


group,origin = section('星罗 · 星轨晶芒'),4
purple,quartz,aqua = material('42138d'),material('b64eff',.31,.16),material('8edcff',.5,.3)
for angle,mat,w in [(.49,gold,2.5),(-.92,quartz,1.6)]:
    arc = []
    for i in range(33):
        theta = i*pi/16
        x,y = 95*cos(theta),52*sin(theta)
        arc.append((x*cos(angle)-y*sin(angle),x*sin(angle)+y*cos(angle)))
    wire(arc,0,mat,w,.56)


def star(x,y,z,r,twist):
    rim = []
    for j in range(16):
        a = j*pi/8+twist
        length = r*(.33 if j%2 else .61 if j%4 else 1)
        rim.append((x+length*cos(a),y+length*sin(a),z+(0 if j%2 else r*.18)))
    geometry('晶芒',rim+[(x,y,z+r*.49)],[(i,(i+1)%16,16) for i in range(16)],
             [purple,quartz,frost,aqua],[1,0,3,2,0,1,3,2]*2)
    pearl(x,y,z+r*.49,r*.16,frost)


star(0,0,12,79,.12)
star(69,58,16,24,-.19)
star(-69,-46,14,18,-.14)
for x,y in [(-43,77),(-82,1),(42,-55),(81,-22),(51,-69)]:
    pearl(x,y,28,5,light)
bpy.ops.wm.save_as_mainfile(filepath=str(folder/'charms.blend'),compress=True)
bpy.ops.render.render(write_still=True)
