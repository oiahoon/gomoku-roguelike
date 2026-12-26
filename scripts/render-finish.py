"""Bake the three 4x3 transparent payout sheets with Blender 5, ImageMagick and cwebp.
From the project root:
blender -b --factory-startup -t 8 --python-exit-code 1 -P scripts/render-finish.py
Append -- epic, -- rescue or -- duet to render one sheet; add proof for stills only.
"""
from math import sin, cos, pi, tau
from pathlib import Path
import subprocess
import sys

import bpy
from mathutils import Vector, Euler

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'.tmp/art145/blender'
OUT.mkdir(exist_ok=True, parents=True)
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
proof = 'proof' in args
V = Vector


def clip(n):
    return max(0, min(n, 1))


def smooth(n):
    u = clip(n)
    return u*u*(3-2*u)


def setup(t):
    global data, scene
    bpy.ops.wm.read_factory_settings(use_empty=True)
    data = bpy.data
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 5 if proof else 10
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 3
    scene.render.resolution_x = scene.render.resolution_y = 360 if proof else 432
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = -.68
    world = scene.world = data.worlds.new('Daylight')
    sky = world.node_tree.nodes['Background'].inputs
    sky['Color'].default_value = (.67,.82,1,1)
    sky['Strength'].default_value = .43
    cam = data.cameras.new('Overhead')
    cam.type = 'ORTHO'
    cam.ortho_scale = 3.65 - .05*sin(pi*t/10)
    ob = scene.camera = add(cam)
    ob.location = (0, .58*cos(t*.22), 9)
    # A continuous pitch across the zenith keeps the tiles upright.
    ob.rotation_euler = (-.064*cos(t*.22), 0, 0)
    for pos, power, color, size in (
        ((-2.1,2.9,4),440,(1,.91,.7),(2.7,1.2)),
        ((2.6,-1.2,3),190,(.65,.84,1),(1.4,3.8)),
        ((3*cos(t*.44),2.6*sin(t*.44),1.7),280,(1,.9,.8),(.36,3.2)),
        ((0,-3,.2),180,(1,.53,.3),(3,.45))
    ):
        light = data.lights.new('Silk', 'AREA')
        light.energy, light.color = power, color
        light.shape = 'RECTANGLE'
        light.size, light.size_y = size
        lamp = add(light)
        lamp.location = pos
        lamp.rotation_euler = (-lamp.location).to_track_quat('-Z','Y').to_euler()


def add(shape):
    ob = data.objects.new(shape.name, shape)
    scene.collection.objects.link(ob)
    return ob


def metal(hexcode, glow=.0, weight=.48):
    rgb = tuple((int(hexcode[k:k+2],16)/255)**2.2 for k in (0,2,4)) + (1,)
    mat = data.materials.new(hexcode)
    inputs = mat.node_tree.nodes['Principled BSDF'].inputs
    inputs['Base Color'].default_value = rgb
    inputs['Metallic'].default_value = weight
    inputs['Roughness'].default_value = .29
    inputs['Emission Color'].default_value = rgb
    inputs['Emission Strength'].default_value = glow
    return mat


def mesh(name, verts, faces, mats, paint):
    geo = data.meshes.new(name)
    geo.from_pydata([V(p)*.01 for p in verts],[],faces)
    for mat in mats:
        geo.materials.append(mat)
    for poly, idx in zip(geo.polygons, paint):
        poly.material_index = idx
    return add(geo)


def wire(points, mat, radius, taper=.05):
    if len(points) < 2:
        return
    geo = data.curves.new('Gilt edge','CURVE')
    geo.dimensions = '3D'
    geo.bevel_depth = radius*.01
    geo.bevel_resolution = 2
    spline = geo.splines.new('POLY')
    spline.points.add(len(points)-1)
    for i,(v,point) in enumerate(zip(points,spline.points)):
        point.co = (*(.01*V(v)),1)
        point.radius = taper + (1-taper)*sin(pi*i/(len(points)-1))**.58
    geo.materials.append(mat)
    return add(geo)


def gem(pos, r, mat, stretch=1):
    if r<.4:
        return
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=10,radius=r*.01,location=V(pos)*.01)
    bead = bpy.context.object
    bead.scale.y = stretch
    bead.data.materials.append(mat)
    for f in bead.data.polygons:
        f.use_smooth = True


def folded(spine, radius, mats, tilt=0, leaf=False):
    # A flexible quill, convex edges and a central vein. Feather banks twist
    # towards the camera, while the thinner petals bend away into a chalice.
    verts, faces, indices = [],[],[]
    spine = list(map(V, spine))
    a,b,c,d = spine
    for i in range(25):
        t = i/24
        s = 1-t
        p = a*s**3+3*b*t*s*s+3*c*t*t*s+d*t**3
        direction = ((b-a)*s*s+2*(c-b)*s*t+(d-c)*t*t).normalized()
        h = V((-direction.y,direction.x,0)).normalized()
        up = direction.cross(h)
        turn = tilt*(.4+t*.82)
        normal = up*cos(turn)-h*sin(turn)
        cross = h*cos(turn)+up*sin(turn)
        w = max(.03,radius*(sin(pi*t)**(.75 if leaf else .82))*(1 if leaf else 1.22-.68*t))
        notch = .74 if not leaf and i in (12,16,19) else 1
        bank = [(-notch,.05),(-.83*notch,.16),(-.11,.32),(.012,.48),(.18,.34),(.86,.08),(1,0)]
        if leaf:
            bank = [(-1,.09),(-.89,.01),(-.1,-.21),(0,-.13),(.09,-.19),(.9,.03),(1,.12)]
        for j,(x,y) in enumerate(bank):
            verts.append(p+w*(cross*x+normal*y))
            if i and j:
                k = len(verts)-1
                faces.append((k-8,k-1,k,k-7))
                indices.append(j-1)
    mesh('Jade lotus' if leaf else 'Phoenix plume',verts,faces,mats,indices)


def epic(t):
    red = metal('aa2b00',.11,.65)
    ochre = metal('5d1705',.01,.74)
    amber = metal('ff920a',.26,.72)
    glow = metal('ffd337',.73)
    sparks = metal('fff6b9',1.85)
    schemes = ([amber,red,glow,sparks,amber,glow],
               [glow,ochre,amber,glow,red,glow],
               [red,amber,sparks,sparks,glow,amber])
    for side in (-1,1):
        def pos(x,y,z):
            return (side*x,y,z)
        # The primaries open sequentially, then flex down as the shaft settles.
        for j in range(8):
            phase = t-.23*j
            k = .12+.88*smooth((phase+.8)/5.8)
            tip = smooth((phase-1.2)/5)
            fall = smooth((phase-6)/5)
            root = 121+k*(-65+64*smooth(j/6))
            x = root+(143+21*sin(j*.38)-root)*k
            y = 54+(94-25*j)*tip-24*(1-tip)-14*fall
            z = -j*4+17*sin(k*pi)
            p = [pos(root,64-8*j,z-6),
                 pos(root+27*k,52-6*j,z+4),
                 pos(x-6*k,43-10*j+27*tip-11*fall,z+21),pos(x,y,z-10)]
            folded(p,(12.5-j*.42)*k,schemes[j%2],side*(.47*cos(phase*.6)+.18))
        # Protect the score by putting the shorter coverts near the outer rim.
        for j in range(5):
            k = .05+.95*smooth((t-.4*j)/5.4)
            y = 116-j*14-12*smooth((t-7)/4)
            z = 9-3*j
            x = 92+j*12
            root = 109+k*(-80+18*j)
            p = [pos(root,55-j,z),pos(root+27*k,71-5*j,z+14),
                 pos(root+(x-root)*.67*k,63+(y-74)*.21,z+19),pos(root+(x-root)*k,56+(y-56)*k,z)]
            folded(p,8*k,schemes[2 if j%2==0 else 0],side*(.3+.29*sin(t*.63)))
        for j in range(4):
            k = smooth((t-1.1-j*.29)/5.6)
            if k<.05:
                continue
            x, y = (14+j*36)*k, -71-(88-j*21)*k
            z = 9-j*4
            p = [pos(2,-71,z),pos(28*k,-77,z+11),pos(x*.69,-88-27*k,z+12),pos(x,y,z)]
            folded(p,10*k,schemes[j%2],side*(.32*sin(t*.7+j)))
        for j in range(2):
            k = smooth((t-1-j)/6)
            arc = []
            for i in range(41):
                u = i*k/40
                arc.append(pos(100-57*k+u*(114-j*17),56+u**3*80-9*sin(pi*u)+j*9,11+u*8))
            wire(arc,glow,1.3)
            if k>.02:
                gem(arc[-1],2.3*k,sparks,1.6)
        for j in range(11):
            k = smooth((t-j*.26)/8.5)
            theta = (j*2.4) % pi
            x = 80+(32+39*cos(theta*.76))*k
            y = 52+(97*abs(sin(theta)))*k
            gem(pos(x,y,34),k*(1.5+.8*sin(j+t)),glow if j%3 else sparks,1.7)


def rescue(t):
    dark = metal('005558',.03)
    jade = metal('008468',.16)
    teal = metal('10c79f',.2)
    pearl = metal('96ffee',.57)
    gold = metal('ffd757',.42)
    frost = metal('e7ffff',1.7)
    # A rosette of bent petals. The outer banks open first, then the
    # cup turns to reveal a second, brighter set and fresh drops of dew.
    for row, count in enumerate((7,6,5)):
        for j in range(count):
            u = j-(count-1)*.5
            turn = u*2/(count-1)
            k = .12+.88*smooth((t-.5*row+.5*abs(u))/6.3)
            drift = smooth((t-7)/4)
            z = 27*row-24
            x = turn*(110-9*row)*k
            y = -128+(58-18*row)*(1-turn*turn*.85)+7*(1-k)+turn*turn*8*drift
            p = [(0,-144,z),(x*.52,-139+row*3,z+4),
                 (x*.67,y+9*abs(turn),z+7),(x,y,z-6+11*drift)]
            mats = [gold,dark,teal,pearl,jade,pearl] if row%2==0 else [pearl,jade,gold,gold,teal,pearl]
            folded(p,(14+3*row)*(.7+.3*k),mats,.37*turn+.3*cos(t*.4+row),True)
            q = smooth((t-row-3)/5)
            gem((x*1.04,y+q*(5+8*abs(turn)),z+7),q*(3.7-row*.55),pearl)
    for j in range(2):
        k = smooth((t-1-j)/7)
        if k>.01:
            wire([(105*k*cos(i*pi/36),-140-9*j+8*k*sin(i*pi/36),-8)
                  for i in range(73)],pearl if j==0 else gold,1.1)
    for side in (-1,1):
        for j in range(2):
            # Liquid streams climb the edges then meet under the record.
            k = smooth((t-j*.95)/8.5)
            points = []
            for n in range(49):
                u = n*k/48
                a = (u-.5)*pi
                x = (138+11*j)*cos(a*.79)+11*sin(u*tau+j*.7)
                y = 129*sin(a)+3*j
                points.append((side*x,y,8+28*cos(a+j)))
            if k>.04:
                wire(points,teal if j==0 else gold,1.8-j*.8)
                for i in range(0,49,8):
                    r = (4.8-j*2)*k*(.7+.32*sin(i+t*.7))
                    gem(points[i],r,pearl if i==48 else teal)
                    x,y,z = points[i]
                    gem((x-r*.21,y+r*.32,z+r),r*.32,frost)
        for j in range(3):
            k = smooth((t-2-j*.6)/6)
            if k>.02:
                a = V((side*(124+7*j),57-j*15,-5))
                x = 82 if j!=1 else 113
                b = V((side*x,106-16*j,8))
                folded([a,a+V((-side*21,4,14))*k,b.lerp(a,1-k)+V((side*7,-5,5)),a.lerp(b,k)],
                       9*k,[gold,jade,teal,pearl,teal,pearl],side*.33,True)
    k = smooth((t-3)/6)
    gem((0,106,17),8.7*k,teal)
    gem((-2,110,25),2.5*k,frost)
    wire([(27*k*cos(i*pi/28),106+15*k*sin(i*pi/28),0) for i in range(57)],gold,k)


def duet(t):
    gold = metal('ffbd37',.73)
    moon = metal('fff5ac',2)
    blue = metal('1963dd',.18)
    violet = metal('3532a1',.1)
    ice = metal('5beaff',.88)
    snow = metal('e3ffff',2.1)

    def star(p,r,angle,warm):
        if r<.2:
            return
        verts = []
        for j in range(16):
            a = tau*j/16+angle
            l = r*(.22 if j%2 else .55 if j%4 else 1)
            verts.append(p+V((cos(a)*l,sin(a)*l,r*(.17 if j%2==0 else 0))))
        verts.append(p+V((0,0,r*.46)))
        palette = [gold,moon,snow,ice] if warm else [blue,ice,violet,snow]
        mesh('Crystal',verts,[(i,(i+1)%16,16) for i in range(16)],palette,[1,0,3,2,1,0,2,3]*2)
        gem(p+V((0,0,.47*r)),r*.14,snow)

    for j in range(3):
        k = smooth((t+.7-j*.6)/6.8)
        if k<.001:
            continue
        rise = .63+.37*k
        pivot = Euler((.43*sin(t*.39+j*2),.42*cos(j*1.3+t*.5),(.35+j)*1.7)).to_matrix()
        radius = (130+13*j)*rise
        def orbit(n):
            return pivot @ V((cos(n),sin(n),0))*radius
        for bank in range(2):
            a = t*.095*(1-j%2*2)+bank*pi+j*.78
            end = (pi-.23)*k
            points = [orbit(a+end*i/50) for i in range(51)]
            wire(points,[ice,gold,blue][j],1.6,.32)
            if j==1:
                wire([p*1.05 for p in points],gold,.8)
                for i in range(0,48,2):
                    wire([points[i], points[i]*(1.11 if i%10==0 else 1.044)],moon if i%10==0 else gold,1,.72)
            star(points[-1],(14 if j!=1 else 20)*k,t*.29+j*.8,j==1)
            for i in range(1,51,8):
                gem(points[i],1.9+sin(i+t*.8),ice if j%2==0 else moon)
    # A broken chain lights in waves above the board and below the title.
    for side in (-1,1):
        prev = None
        for j,(x,y) in enumerate(((-129,49),(-99,91),(-48,81),(-12,110),(33,90),(69,104),(114,74))):
            k = smooth((t-j*.59-1)/2.5)
            if not k:
                break
            p = V((x*side,side*(y+8*sin(t*.4+j*.9)),32+j*2))
            if prev is not None:
                wire([prev,prev.lerp(p,k)],moon if side>0 else ice,1.03,.9)
            star(p,(16 if j%3==0 else 8.9)*k,t*.18+j,j%3==0)
            prev = p


for route, generate in [('epic',epic),('rescue',rescue),('duet',duet)]:
    if any(q in args for q in ('epic','rescue','duet')) and route not in args:
        continue
    frames = []
    for frame in ((2,5,8,11) if proof else range(12)):
        setup(frame)
        generate(frame)
        image = OUT/f'{route}-{frame:02d}.png'
        scene.render.filepath = str(image)
        bpy.ops.render.render(write_still=True)
        frames.append(str(image))
    if proof:
        continue
    sheet = OUT/f'{route}.png'
    subprocess.run(['magick','montage',*frames,'-background','none','-geometry','288x288+0+0',
                    '-tile','4x3',str(sheet)],check=True)
    subprocess.run(['cwebp','-quiet','-q','73','-m','6','-alpha_q','40',str(sheet),
                    '-o',str(ROOT/f'finish-{route}.webp')],check=True)
