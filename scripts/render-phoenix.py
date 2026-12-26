"""Bake the phoenix flight. Requires Blender 5, ImageMagick and cwebp.
blender -b --factory-startup -t 4 --python-exit-code 1 -P scripts/render-phoenix.py
Append -- proof 15 for a single still, -- proof for the main poses, or -- scene
for an editable Blender file. Frame numbers in the atlas are zero-based.
"""
from math import cos, sin, pi, tau
from pathlib import Path
import subprocess
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.tmp/art146/phoenix'
OUT.mkdir(exist_ok=True, parents=True)
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
proof = 'proof' in args
V = Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
data = bpy.data
scene = bpy.context.scene
scene.name = '丹凤朝阳 · 凤凰涅槃'
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 5 if proof else 9
scene.cycles.max_bounces = 3
scene.cycles.use_denoising = True
scene.cycles.use_adaptive_sampling = True
scene.render.resolution_x = scene.render.resolution_y = 520 if proof else 432
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.film_transparent = True
scene.render.fps = 30
scene.frame_start, scene.frame_end = 0, 35
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = -1.03
scene.world = data.worlds.new('天光')
sky = scene.world.node_tree.nodes['Background'].inputs
sky['Color'].default_value = (.67,.78,1,1)
sky['Strength'].default_value = .55


def add(obj):
    scene.collection.objects.link(obj)
    return obj


cam = data.cameras.new('Overhead')
cam.type, cam.ortho_scale = 'ORTHO', 3.66
camera = scene.camera = add(data.objects.new('机位',cam))
camera.location = (0,0,8)
for point, color, energy, size in (
    ((-2.8,2.7,5), (1,.93,.82), 390, (2,3)),
    ((2,.8,3), (1,.77,.53), 165, (1.1,3.7)),
    ((1,-3,.2), (1,.53,.13), 365, (4,.7)),
    ((-1,3,-2.2), (1,.4,.06), 550, (1,2.8)),
):
    light = data.lights.new('鎏金边光','AREA')
    light.shape, light.energy, light.color = 'RECTANGLE', energy, color
    light.size, light.size_y = size
    lamp = add(data.objects.new(light.name,light))
    lamp.location = point
    lamp.rotation_euler = (-lamp.location).to_track_quat('-Z','Y').to_euler()


def pigment(name, value, metal=.3, glow=.1, rough=.33):
    mat = data.materials.new(name)
    inputs = mat.node_tree.nodes['Principled BSDF'].inputs
    rgb = tuple((int(value[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1,)
    mat.diffuse_color = rgb
    inputs['Base Color'].default_value = rgb
    inputs['Metallic'].default_value = metal
    inputs['Roughness'].default_value = rough
    inputs['Emission Color'].default_value = rgb
    inputs['Emission Strength'].default_value = glow
    return mat


ink = pigment('玄漆','210e23',.4,.02)
wine = pigment('绛紫','54081e',.39,.1)
ruby = pigment('胭脂','9e0d19',.3,.14)
scarlet = pigment('朱砂','e61f0b',.31,.16)
orange = pigment('流火','ff5204',.39,.21)
amber = pigment('琥珀','ff950b',.5,.28)
gold = pigment('琉金','ffbd38',.69,.31)
bright = pigment('日晕','ffdf68',.52,.56)
light = pigment('炽光','fff2b8',.3,1.46)
opal = pigment('碧翠','006b73',.5,.25)
azure = pigment('蓝晶','16fff3',.5,1.1)
maroon = pigment('尾羽','761623',.4,.14)
# Each joint origin is given in rest coordinates. The keyed local rotations of
# shoulder, wrist and each primary form a single kinematic chain.
origin = {None: V((0,0,0))}
motion = []


def joint(name, parent, pivot, driver=None):
    j = add(data.objects.new(name,None))
    origin[j] = V(pivot)
    j.parent = parent
    j.location = (origin[j] - origin[parent]) * .01
    j.empty_display_type, j.empty_display_size = 'ARROWS', .08
    if driver:
        motion.append((j, driver))
    return j


def mesh(name, j, vertices, faces, mats, colors=None, smooth=False):
    g = data.meshes.new(name)
    g.from_pydata([(V(p)-origin[j])*.01 for p in vertices],[],faces)
    for m in mats:
        g.materials.append(m)
    for i,f in enumerate(g.polygons):
        f.material_index = colors[i] if colors else 0
        f.use_smooth = smooth
    ob = add(data.objects.new(name,g))
    ob.parent = j
    return ob


def bead(j,p,r,m,name='珠'):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=14,radius=.01)
    obj = bpy.context.object
    obj.name, obj.parent, obj.location = name,j,(V(p)-origin[j])*.01
    obj.scale = (r,r,r) if isinstance(r,(float,int)) else r
    obj.data.materials.append(m)
    for f in obj.data.polygons:
        f.use_smooth = True
    return obj


def arc(a,b,c,d,t):
    u=1-t
    return a*u**3+3*b*t*u*u+3*c*t*t*u+d*t**3


def spline(points,n=25):
    a,b,c,d = map(V,points)
    return [arc(a,b,c,d,i/(n-1)) for i in range(n)]


def pipe(j,points,r,m,tip=.05,kind='金丝'):
    g=data.curves.new(kind,'CURVE')
    g.dimensions='3D'
    g.bevel_depth,g.bevel_resolution=.01,2
    s=g.splines.new('POLY')
    s.points.add(len(points)-1)
    for i,(co,p) in enumerate(zip(points,s.points)):
        p.co=(*((V(co)-origin[j])*.01),1)
        t=i/(len(points)-1)
        p.radius=r(t) if callable(r) else r*(tip+(1-tip)*max(0,sin(pi*t))**.53)
    g.materials.append(m)
    obj=add(data.objects.new(kind,g))
    obj.parent=j
    return obj


def wire(j,points,r,m,tip=.05):
    return pipe(j,spline(points),r,m,tip)


# The curved vane has a proud median keel and serrated sections along its
# outer edge. Gilt leading edges read even when a feather is only 4 px wide.
banks=[
    [gold,ruby,orange,bright,amber,scarlet,ruby],
    [bright,orange,scarlet,gold,scarlet,ruby,maroon],
    [gold,maroon,ruby,amber,scarlet,orange,gold],
    [light,amber,orange,bright,gold,amber,scarlet],
    [bright,gold,light,bright,amber,orange,ruby],
    [amber,maroon,wine,bright,ruby,maroon,gold],
    [gold,orange,amber,light,bright,amber,orange],
]


def feather(j,points,width,scheme,twist=.18,notch=True,root=.18,name='凤羽'):
    spine=spline(points,29)
    verts,faces,colors=[],[],[]
    bank=[(-1,0),(-.88,.13),(-.27,.27),(-.055,.43),(.055,.55),(.39,.29),(.87,.12),(1,0)]
    for i,p in enumerate(spine):
        t=i/(len(spine)-1)
        front=(spine[min(i+1,len(spine)-1)]-spine[max(0,i-1)]).normalized()
        side=V((-front.y,front.x,0)).normalized()
        up=front.cross(side)
        a=twist*(.33+.8*t)
        u=side*cos(a)+up*sin(a)
        v=up*cos(a)-side*sin(a)
        radius=width*((1-t)*root+(sin(pi*t)**.84)*(.97-.22*t))
        radius=max(.038,radius)
        for k,(x,z) in enumerate(bank):
            if notch and i in (13,18,22) and k==7:
                x*=.71
            if notch and i in (15,20) and k==0:
                x*=.78
            verts.append(p+radius*(x*u+z*v))
            if not i or not k:
                continue
            idx=len(verts)-1
            faces.append((idx-9,idx-1,idx,idx-8))
            colors.append(k-1)
    return mesh(name,j,verts,faces,banks[scheme],colors)


def body(j,points,rr,m,name):
    positions=spline(points)
    verts,faces=[],[]
    for i,p in enumerate(positions):
        t=i/(len(positions)-1)
        r=rr(t)
        tangent=(positions[min(i+1,24)]-positions[max(0,i-1)]).normalized()
        n=V((-tangent.y,tangent.x,0)).normalized()
        for k in range(24):
            a=tau*k/24
            verts.append(p+n*cos(a)*r+sin(a)*tangent.cross(n)*r*.78)
        if i:
            for k in range(24):
                x=(i-1)*24+k
                y=(i-1)*24+(k+1)%24
                faces.append((x,y,y+24,x+24))
    return mesh(name,j,verts,faces,[m],smooth=True)


def lerp(frame,keys):
    if frame<=keys[0][0]:
        return keys[0][1]
    for (a,m),(b,n) in zip(keys,keys[1:]):
        if frame<=b:
            u=(frame-a)/(b-a)
            return m+u*u*(3-2*u)*(n-m)
    return keys[-1][1]


def wing_drive(f):
    return lerp(f,[(0,-1.),(5,-.82),(9,.87),(14,0),(19,-.83),(23,.77),(26,0),(31,-.78),(35,.27)])


flight=joint('飞升',None,(0,0,0))
neck=joint('颈 · 引吭',flight,(0,5,18),lambda f:(-.08*wing_drive(f),0,lerp(f,[(0,-.6),(6,-.32),(12,0),(19,-.13),(25,.06),(32,.1)])))
head=joint('凤首',neck,(8,80,25),lambda f:(0,0,lerp(f,[(0,-.48),(5,-.21),(11,.21),(15,.075),(20,-.06),(26,.2),(35,.61)])))
# Breast and long S neck.
body(flight,[(0,-56,4),(10,-41,14),(0,20,13),(-1,25,16)],lambda t:22.5*sin(t*pi)**.67+.3,scarlet,'胸腹')
body(neck,[(0,3,18),(-29,33,19),(-26,66,25),(11,84,24)],lambda t:15-5*t+1.5*cos(1.9*pi*t),amber,'曲颈')
for i in range(3):
    fire=joint('鬃鬣',head,(-9,81,22),lambda f,i=i:(.08*sin(f*.52-i*.5),0,.085*cos(f*.41-i*.41)))
    feather(fire,[(-9,82,24),(-54,71+11*i,16),(-56,91+11*i,4),(-87+14*i,79+12*i,6)],5.5-i*.41,[0,2,6][i],.3,name='凤鬃')
    wire(fire,[(-9,82,22),(-51,77+11*i,16),(-58,94+11*i,12),(-91+14*i,77+12*i,7)],.97,gold)
for i in range(6):
    k=i/5
    feather(neck,[(-5-4*k,70,25),(-39,72-11*k,22),(-41-8*k,51-35*k,17),(-61+15*k,58-51*k,10)],7.1,[2,1,0,4,2,0][i],-.1,name='颈翎')
wire(neck,[(14,80,28),(-22,53,32),(-17,39,32),(15,12,22)],3.4,bright)
wire(neck,[(7,80,31),(-23,53,34),(-21,39,34),(8,6,26)],2.1,scarlet)
for i in range(5):
    y=65-9*i
    x=-12-5*sin(i*.77)
    feather(neck,[(x,y+3,33),(x-9,y,31),(x-16,y-14,26),(x-18,y-20,22)],5.8,[4,3,6,0,2][i],.2,False,.56,'颈纹')
# Phoenix crown, trailing eyebrow and face.
for idx,(dx,dy) in enumerate([(-71,111),(-55,134),(-33,139),(-7,128)]):
    plume=joint('翎冠',head,(8,88,25),lambda f,i=idx:(0,.08*sin(f*.41+i),.085*sin(f*.4-i*.35)))
    feather(plume,[(8,88,25),(6-14*idx,107,26),(dx+25,dy-18,29),(dx,dy,28)],7-.45*idx,[2,3,1,4][idx],-.15,name='凤冠')
    wire(plume,[(4,84,27),(-5-14*idx,103,30),(dx+16,dy-15,32),(dx-2,dy+6,30)],1.0,gold)
    bead(plume,(dx-2,dy+6,30),1.56,bright)
body(head,[(-20,74,24),(-1,89,23),(16,89,25),(32,84,25)],lambda t:15.8*sin(t*pi)**.74+.15,orange,'头骨')
feather(head,[(-25,70,30),(-6,78,36),(11,80,37),(32,87,28)],10,4,0,False,.1,'颊部')
feather(head,[(-36,89,23),(-5,82,41),(21,110,35),(34,84,31)],6.5,3,.2,False,.2,'眉冠')
# Beak with open gape, dark separation and a hooked upper tip.
wire(head,[(20,82,28),(29,79,28),(38,78,29),(48,73,23)],lambda t:4.3*(1-t**1.1)+.16,gold)
wire(head,[(22,88,27),(32,85,26),(40,87,26),(51,83,24)],lambda t:4*(1-t)+.08,wine)
wire(head,[(22,89,28),(36,94,28),(52,98,24),(54,79,23)],lambda t:7.2*(1-t**1.6)+.04,gold)
wire(head,[(22,94,30),(31,99,31),(50,97,29),(54,80,23)],1.54,light)
bead(head,(34,94,32),(2.05,.9,1.25),wine)
feather(head,[(-26,95,33),(-10,83,43),(10,93,41),(20,91,40)],6.3,5,.0,False,.43,'丹凤眼')
bead(head,(12,89,40),(7,5.4,2.7),wine)
bead(head,(13,89,42),(4,4,2),bright)
bead(head,(14,89,44),(3.1,3.2,1.5),ink)
bead(head,(15,90.2,45),1.38,light)
wire(head,[(-26,97,34),(-12,79,44),(7,92,45),(24,94,38)],1.18,ink)
wire(head,[(17,81,39),(7,82,43),(-15,72,34),(-34,78,31)],2.65,scarlet)
# Primary tips are staggered in depth as well as in azimuth. During the
# upstroke the hand leads the primaries, on the downstroke the wrist flexes.
for side in (-1,1):
    def xyz(x,y,z):
        return (x*side,y,z)
    shoulder=joint('肩',flight,xyz(9,0,5),lambda f,s=side:
        (.072*wing_drive(f),.56*s*wing_drive(f),s*(.335*wing_drive(f)-.73*lerp(f,[(0,1),(9,0)]))))
    wrist=joint('腕',shoulder,xyz(69,36,4),lambda f,s=side:
        (0,.41*s*wing_drive(f-.7),s*(.146*wing_drive(f-1)-.72*lerp(f,[(0,1),(10,0)]))))
    # Primary flight feathers fan out from the folded wrist.
    tips=[(116,153),(134,145),(147,129),(157,111),(164,89),(169,68),
          (168,43),(162,21),(157,-1),(149,-18),(138,-34),(124,-46)]
    for idx,(x,y) in enumerate(tips):
        t=idx/11
        start=xyz(75-32*t,41-31*t,4-idx)
        pinion=joint('主飞羽',wrist,start,lambda f,i=idx,s=side:
                     (0,.105*s*wing_drive(f-i*.2),s*.12*wing_drive(f-i*.18)))
        pts=[start,xyz(88-21*t,66-75*t,11-idx),
             xyz(x-6-14*t,y-50+57*t,11-idx*1.5),xyz(x,y,11-idx*1.4)]
        feather(pinion,pts,12.7+1.9*sin(t*pi),[4,3,0,1,0,2][idx%6],.31*side,name='掠风')
        if idx in (0,2,5,9):
            plume=[start,xyz(109-38*t,69-75*t,9),xyz(x-4-17*t,y-56+57*t,17-idx*1.5),xyz(x+4,y+6,11-idx*1.4)]
            wire(pinion,plume,.98,gold)
    # Lower, rounder secondaries.
    for i in range(7):
        t=i/6
        feather(shoulder,[xyz(44-26*t,19-19*t,4),xyz(68-34*t,-30,-6),
            xyz(97-53*t,-48,-9),xyz(116-62*t,-55+8*t,-7)],14-2*t,
            [2,1,0,2,3,2,0][i],-.35*side,name='次飞羽')
    for i in range(10):
        t=i/9
        start=xyz(47-33*t,26-25*t,12-i*.4)
        end=xyz(104+20*sin(pi*1.4*t)-30*t,100-139*t,12-i*1.1)
        feather(shoulder,[start,xyz(69-44*t,34-46*t,17),xyz(89-9*t,50-97*t,7),end],
                13.4,[3,0,5,2][i%4],-.3*side,name='大覆羽')
    for i in range(8):
        t=i/7
        feather(shoulder,[xyz(21-5*t,6-8*t,17),xyz(32-5*t,30-41*t,24),
            xyz(75-20*t,28-60*t,22),xyz(87-34*t,78-104*t,21)],
            10.7,[4,6,3,0][i%4],.35*side,name='小覆羽')
    # The leading edge of each arm.
    feather(shoulder,[xyz(9,-1,15),xyz(46,5,24),xyz(37,50,24),xyz(91,67,19)],12,3,.22*side,name='肩羽')
    for i in range(5):
        t=i/4
        feather(flight,[xyz(8,7-5*t,24),xyz(11,20-28*t,30),xyz(28,23-55*t,30),
              xyz(48-13*t,36-76*t,18)],9.4,[4,3,1,2,0][i],.4*side,False,name='肩甲')

# Flexed shanks and curved talons tucked beneath the tail coverts.
for side in (-1,1):
    foot=joint('凤爪',flight,(side*10,-23,21),lambda f,s=side:(.14,-.14*s,s*(.08+.19*wing_drive(f-1))))
    def leg(x,y,z):
        return (side*x,y,z)
    wire(foot,[leg(10,-19,21),leg(6,-44,21),leg(30,-48,22),leg(30,-62,26)],2.8,amber,.73)
    for k in range(3):
        wire(foot,[leg(30,-61,26),leg(38+5*k,-62+k*2,28),leg(36+k*6,-72+k*4,29),leg(31+6*k,-75+k*5,31)],lambda t:2.3*(1-t)+.35,bright)
    feather(foot,[leg(11,-15,18),leg(15,-25,25),leg(8,-37,23),leg(25,-49,19)],11,1,.3,False,name='胫羽')

# Breast plates.
for r in range(4):
    for k in (-1,1,0):
        y=12-r*13
        feather(flight,[(k*9,y,31-r*4),(k*11,y-8,40-r*4),(k*13,y-16,29-r*4),
            (k*9,y-21,25-r*4)],11.6,[4,3,0,2][r],k*.2,False,.36,'胸羽')
bead(flight,(0,0,35),(5,8,3),gold)
bead(flight,(0,.6,37),(3.4,6,2),opal)
bead(flight,(0,2,39),(1.7,3,1),azure)

# A train of long streamers follows the lift with a progressively later curl.
for side in (-1,1):
    def xyz(x,y,z):
        return (x*side,y,z)
    for i,(x,y) in enumerate([(148,-60),(132,-99),(104,-141),(50,-153)]):
        plume=joint('翎尾',flight,xyz(4,-39,5),lambda f,i=i,s=side:
            (.21*wing_drive(f-2-i*.51),.14*cos(f*.36+i*.23),.059*sin(.42*f-i*.31)+s*(.088*wing_drive(f-1-i*.44)-.3*lerp(f,[(0,1),(11,0)]))))
        pts=[xyz(4,-29,3),xyz(24+3*i,-160+i*13,13),xyz(x-2-21*i,y+2-22*i,3-i*5),xyz(x,y,-6)]
        feather(plume,pts,14 if i%2 else 11,[0,2,3,1][i],-.3*side,name='霞帔')
        center=spline(pts)[19]
        bead(plume,center+V((0,0,5)),(7,5,2),amber)
        bead(plume,center+V((0,0,7)),(4.8,3.9,1.5),opal if i%2 else ruby)
        bead(plume,center+V((0,0,8.6)),(2.1,1.9,1.2),bright)
        wire(plume,[xyz(7,-36,0),xyz(26,-155,9),xyz(x-28,y-41,8),xyz(x+10,y+10,4)],1.2,bright)
feather(flight,[(0,-27,12),(-12,-66,19),(22,-123,9),(0,-166,12)],15,3,name='火羽')

for f in range(36):
    scene.frame_set(f)
    scale=lerp(f,[(0,.34),(4,.5),(9,.76),(14,.985),(18,.892),(22,.87),(26,.97),(30,.89),(35,.636)])
    y=lerp(f,[(0,-76),(4,-46),(9,-22),(14,0),(17,4),(21,-5),(26,1),(29,8),(35,57)])
    flight.location=(.04*sin(.29*f),.01*y,0)
    flight.scale=(scale,scale,scale)
    flight.rotation_euler=(.12*wing_drive(f),-.05*sin(f*.26),-.03*cos(f*.44))
    for prop in ['location','rotation_euler','scale']:
        flight.keyframe_insert(prop)
    for bone,driver in motion:
        bone.rotation_euler=driver(f)
        bone.keyframe_insert('rotation_euler')

if 'scene' in args:
    scene.frame_set(14)
    scene.render.filepath = '//frames/Phoenix-'
    for f, label in [(0,'浴火'), (6,'扬首'), (14,'展翼'), (19,'振翅'), (26,'冲霄'), (35,'离盘')]:
        scene.timeline_markers.new(label, frame=f)
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.region_3d.view_perspective = 'CAMERA'
            view.overlay.show_overlays = False
            view.shading.color_type = 'MATERIAL'
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'Phoenix.blend'),compress=True)
else:
    frames=[int(f) for f in args if f.isdigit()] or ([0,5,9,14,19,23,26,31,35] if proof else list(range(36)))
    for f in frames:
        scene.frame_set(f)
        scene.render.filepath=str(OUT/(('proof' if proof else 'bird')+f'{f:02}.png'))
        bpy.ops.render.render(write_still=True)
    if len(frames)==36 and not proof:
        sheet=OUT/'flight.png'
        subprocess.run(['magick','montage',*[str(OUT/f'bird{f:02}.png') for f in frames],
            '-background','none','-geometry','336x336+0+0','-tile','6x6',str(sheet)],check=True)
        subprocess.run(['cwebp','-quiet','-m','6','-q','79','-alpha_q','60',
            str(sheet),'-o',str(ROOT/'fire-phoenix.webp')],check=True)
