"""Render the three 24-frame elemental sheets with Blender 5, magick and cwebp.
From the project root run
blender -b --factory-startup -t 4 --python-exit-code 1 -P scripts/render-elements.py
Append -- spring-tree, -- mountain-seal or -- celestial-dial to select one.
Add proof for representative frames only. No runtime Python dependency.
"""
from math import sin, cos, pi, tau, exp
from pathlib import Path
from random import Random
import subprocess
import sys

import bpy
from mathutils import Vector as V, Euler

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.tmp/art146/elements'
OUT.mkdir(exist_ok=True, parents=True)
ARGS = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
Y, Z = V((0,1,0)), V((0,0,1))


def sat(t):
    return max(0., min(1., t))


def ease(t):
    u = sat(t)
    return u*u*(3-2*u)


def link(data):
    obj = bpy.data.objects.new(data.name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def scene_setup(frame):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 5 if 'proof' in ARGS else 8
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = 414
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = -.72
    scene.world = bpy.data.worlds.new('Sky')
    env = scene.world.node_tree.nodes.get('Background').inputs
    env['Color'].default_value = (.54,.73,.97,1)
    env['Strength'].default_value = .36
    cam = bpy.data.cameras.new('Elevation')
    cam.type = 'ORTHO'
    cam.ortho_scale = 3.6
    scene.camera = link(cam)
    scene.camera.location = (0,0,10)
    for loc, col, watts, size in [
        ((-2.9,3.3,4.5),(1,.88,.69),425,(2.1,1.4)),
        ((2.2,1.1,3),(.54,.8,1),120,(1.3,3.8)),
        ((-1.1,-3.5,1.3),(1,.47,.2),81,(3,.8)),
        ((3.2*cos(frame*.24),2.6,1.3*sin(frame*.24)),(1,.83,.51),320,(.41,2.5)),
        ((-1.5,.3,-2),(.29,.68,1),210,(1.5,2.9))
    ]:
        data = bpy.data.lights.new('Lantern', 'AREA')
        data.energy, data.color = watts, col
        data.shape, data.size, data.size_y = 'RECTANGLE', *size
        lamp = link(data)
        lamp.location = loc
        lamp.rotation_euler = (-V(loc)).to_track_quat('-Z','Y').to_euler()
    return scene


class Sculpture:
    """Batch small carved parts into one mesh. Coordinates use a 360-unit stage."""
    def __init__(self):
        self.v, self.f, self.id, self.smooth, self.mats = [], [], [], [], []
        self.gold = self.mat('e89422', .15, .78)
        self.sun = self.mat('ffd678', .48, .71)
        self.pearl = self.mat('fff1bb', 2.3, .42)
        self.bronze = self.mat('713511', .02, .72)
        self.mid = self.mat('af520c', .06, .61)
        self.jade = self.mat('22ced0', .49, .33)
        self.ice = self.mat('bcffff', 2.3, .33)
        self.night = self.mat('0a2739', .13, .44)

    def mat(self, hexcolor, glow=.04, metal=.12, rough=.33):
        mat = bpy.data.materials.new(hexcolor)
        rgba = tuple((int(hexcolor[i:i+2], 16)/255)**2.2 for i in (0,2,4)) + (1.,)
        bs = mat.node_tree.nodes['Principled BSDF'].inputs
        bs['Base Color'].default_value = rgba
        bs['Metallic'].default_value = metal
        bs['Roughness'].default_value = rough
        bs['Emission Color'].default_value = rgba
        bs['Emission Strength'].default_value = glow
        self.mats.append(mat)
        return len(self.mats)-1

    def face(self, indices, material, smooth=False):
        self.f.append(indices)
        self.id.append(material)
        self.smooth.append(smooth)

    def grid(self, rows, color, smooth=False, cap=False):
        if len(rows)<2:
            return
        n = len(rows[0])
        start = len(self.v)
        for i,row in enumerate(rows):
            self.v.extend(row)
            if i:
                k = start+i*n
                for j in range(n):
                    h = (j+1)%n
                    c = color(i-1,j) if callable(color) else color
                    self.face((k-n+j,k-n+h,k+h,k+j),c,smooth)
        if cap:
            self.face(list(reversed(range(start,start+n))), color(0,0) if callable(color) else color)
            last = len(self.v)-n
            self.face(list(range(last,last+n)), color(len(rows)-2,0) if callable(color) else color)

    def line(self, pts, r, mat, count=6, taper=False):
        if len(pts)<2 or r<.08:
            return
        pts = list(map(V,pts))
        pairs = []
        axis = Z if abs((pts[1]-pts[0]).normalized().z)<.94 else Y
        for i,p in enumerate(pts):
            tangent = (pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
            norm = tangent.cross(axis).normalized()
            axis = norm.cross(tangent)
            radius = r*(.05+.95*sat(sin(pi*i/(len(pts)-1)))**.57 if taper else 1)
            pairs.append([p+radius*(axis*cos(j*tau/count)+norm*sin(j*tau/count)) for j in range(count)])
        self.grid(pairs,mat,True,not taper)

    def ball(self,p,r,mat,scales=(1,1,1),sides=8,smooth=True):
        if r<.15:
            return
        x,y,z = V(scales)*r
        rows = []
        for i in range(sides//2+1):
            a = -.4999*pi+i*.9998*pi/(sides//2)
            rows.append([V(p)+V((cos(a)*x*cos(j*tau/sides),cos(a)*y*sin(j*tau/sides),z*sin(a)))
                         for j in range(sides)])
        self.grid(rows,mat,smooth)

    def blade(self,root,tip,width,mat,bright,turn=0,lift=.37):
        """Folded pointed leaf or petal. Its ridge catches the moving key light."""
        root,tip = V(root),V(tip)
        f = (tip-root).normalized()
        side = V((-f.y,f.x,0)).normalized()
        up = f.cross(side)
        side = (side*cos(turn)+up*sin(turn))*width
        h = root.lerp(tip,.43)+up*width*lift
        k = len(self.v)
        self.v.extend([root,h-side,h+up*width*.62,h+side,tip])
        for a,b,c,m in [(0,1,2,mat),(0,2,3,bright),(1,4,2,mat),(2,4,3,bright)]:
            self.face((k+a,k+b,k+c),m)

    def build(self,name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([p*.01 for p in self.v],[],self.f)
        for m in self.mats:
            mesh.materials.append(m)
        mesh.polygons.foreach_set('material_index',self.id)
        mesh.polygons.foreach_set('use_smooth',self.smooth)
        mesh.update()
        link(mesh)


def branch(m, knots, radius, extent, bark):
    # Catmull-Rom centreline with twisted, fluted bark.
    if extent<.005:
        return
    rows, gold = [], []
    points = [V(knots[0]),*map(V,knots),V(knots[-1])]
    for i in range(1,len(points)-2):
        a,b,c,d = points[i-1:i+3]
        for p in range(10):
            k = ((i-1)+p/9)/(len(points)-3)
            if k>extent or (i>1 and not p):
                continue
            t = p/9
            q = 2*a-5*b+4*c-d
            s = -a+3*b-3*c+d
            pos = (2*b+(c-a)*t+q*t*t+s*t**3)*.5
            tangent = (c-a+q*t*2+s*t*t*3).normalized()
            side = tangent.cross(Z).normalized()
            normal = tangent.cross(side)
            thick = radius*(1.04-k/extent)**.73*min(1,extent*1.6)
            ring = []
            for j in range(16):
                angle = j*tau/16 + 4*k
                v = cos(angle)*side+sin(angle)*normal
                ring.append(pos+thick*(.83+.08*sin(19*k+j*2)+.1*(j%2))*v)
            rows.append(ring)
            gold.append(pos+thick*(side*.57*sin(17*k)+Z*(.94-.15*sin(17*k)**2)))
    m.grid(rows,lambda i,j:bark[(j*11)%len(bark)],False,True)
    if radius>7:
        m.line(gold,radius*.045,m.sun,taper=True)
    if radius>17 and extent<1:
        g = min(1,extent*4)
        jade = m.mat('39b960',.2)
        bud = m.mat('bff974',.37)
        for j in range(5):
            a = j*.68+.16+extent*.21
            m.blade(pos,pos+g*V((cos(a)*27,sin(a)*22,6)),g*6,jade,bud,.37*j)
        m.ball(pos,3*g,m.sun)


def spring(m,t):
    shade,base,top,mint,lime = [m.mat(v,.16,.085,.46) for v in ('072f27','066145','13a66b','50da91','b5f28d')]
    bark = [m.mat(v,.07,.32,.34) for v in ('381914','7b3512','52311c','ad6227','512d16')]
    pink = m.mat('ff8275',.26,.24)
    blush = m.mat('ffd5ac',.36,.24)
    rose = m.mat('cd392d',.18,.29)
    moss = m.mat('52782e',.05)
    sprout = ease(t/5)
    seed = V((0,-119,3))
    m.ball(seed,8+4*sin(t*.6),m.pearl,(.89,1.15,1),16)
    for i in range(3):
        m.line([(cos(a)*(17+sprout*(42+i*31)), -123+sin(a)*(4+sprout*(6+i*7)), -10+18*sin(a))
                for a in [j*tau/64+.24*t+i*2 for j in range(51)]],1.12,m.sun,taper=True)
    for sign in (-1,1):
        for i in range(3):
            branch(m,[seed,(sign*26,-109-7*i,17-i*8),(sign*(32+i*11),-116-8*i,-10+i*10),
                      (sign*(60+i*15),-119-i*11,8),(sign*(85+i*14),-123-i*8,2)],
                   8+1.25*i,sprout,bark)
    branch(m,[seed,(-6,-94,0),(-56,-69,10),(-82,-26,0),(-64,17,-3),(-38,45,-11),
              (-36,78,0),(4,99,4),(12,117,0)],19,ease(t/9.7),bark)
    branch(m,[(-82,-29,6),(-76,-6,19),(-68,-7,22),(-71,-24,27),(-88,-46,16),
              (-86,-50,4),(-66,-61,13),(-34,-77,17)],5,ease((t-4)/5),bark)
    # Offset cloud-shaped canopies. The trunk swings around the score.
    pads = [
        (4.9, [(-80,-19,0),(-91,-3,-6),(-120,0,-2),(-121,21,5)],39,17),
        (5.7, [(-68,15,2),(-66,33,-12),(-108,46,-9),(-105,62,-4)],45,20),
        (6.1, [(-46,38,-9),(-11,47,-10),(35,52,-11),(59,74,-18)],62,19),
        (6.5, [(-50,32,-9),(12,38,-11),(72,26,-15),(99,48,0)],55,19),
        (6.9, [(-44,38,-12),(-4,39,-19),(53,22,-18),(106,5,7),(120,12,12)],41,17),
        (7.2, [(-37,64,0),(-43,77,10),(-65,75,8),(-73,98,7)],46,22),
        (7.9, [(-31,83,0),(15,96,10),(64,101,2),(70,113,0)],45,22),
        (8.3, [(-34,81,4),(-36,96,4),(3,112,4),(1,124,4)],60,22),
        (8.7, [(-32,70,4),(-54,85,12),(-26,75,23),(-30,82,28)],44,18),
    ]
    for j,(delay,knots,rx,ry) in enumerate(pads):
        rng = Random(200+j)
        f = ease((t-delay)/3.6)
        branch(m,knots,10 if j in (2,3,4) else 7,f,bark)
        g = ease((t-delay-2.4)/3.4)
        if not g:
            continue
        end = V(knots[-1])
        centre = end+V((g*2.9*sin(t*.47+j),g*1.6*cos(t*.37+j*2),0))
        # Dense hand-sized sprays with a warm rim and cool shaded undersides.
        for k in range(14):
            a = tau*k/14
            dis = rng.uniform(.37,.83) if k%3 else rng.uniform(.05,.36)
            p = centre+g*V((rx*cos(a)*dis,ry*sin(a)*dis,ry*rng.uniform(-.5,.7)))
            m.line([end-V((0,5,0)),p-V((0,3,0)),p],1.3*g,bark[3])
            h = p.y-centre.y
            b = int(h>1)+int(h>6)
            m.ball(p,g*ry*.49,[shade,base,top][b],(1.7,.91,1.19))
            for k2 in range(22):
                angle = (k2*2.4)-pi*.2
                x = cos(angle)
                y = 1.06*sin(angle)
                start = p+V((x*6,y*4,4+4*sin(k2*1.8)))*g
                tip = start+g*V((x*rng.uniform(6,12),y*rng.uniform(4,8)+3.5,rng.uniform(2,6)))
                bank = max(0,min(3,int(b*.72+(y+.5)*.75+rng.random()*.97)))
                color = [shade,base,top,mint,lime]
                m.blade(start,tip,g*rng.uniform(2.15,3.56),color[bank],color[bank+1],rng.uniform(-.8,.8))
        for n in range(16):
            f = ease((t-12-rng.uniform(0,4)-j*.11)/2.6)
            x,y = rng.uniform(-.89,.89),rng.uniform(-.25,.92)
            p = centre+V((rx*x,ry*(y-.44*x*x),28))
            r = f*rng.uniform(2.3,6.1)
            if r<=0:
                continue
            for k in range(5):
                a = tau*k/5+x+1
                m.blade(p,p+r*V((cos(a),sin(a),.29)),r*.37,pink if n%3 else rose,blush if n%3 else m.sun,.35)
            m.ball(p,r*.28,m.pearl)
    # Airborne petals appear only after the crown has opened.
    rng = Random(76)
    for n in range(23):
        age = sat((t-16-rng.uniform(0,4))/7)
        x,y = rng.uniform(-129,129),rng.uniform(43,104)
        a = age*7+n
        p = V((x+19*sin(a),y-174*age*age,51+n%4))
        r = sin(age*pi)**.6
        if r:
            m.blade(p,p+V((8*sin(a),6*cos(a),3)),r*2.7,pink,m.sun,.5*cos(a))
    for side in [-1,1]:
        for n in range(9):
            a = n*.38+side
            k = ease((t-2-n*.8)/3)
            p = seed + k*V((side*(25+5*n),3+3*cos(a),5+sin(a)*4))
            m.blade(p,p+k*V((side*20*cos(a),9+sin(a)*10,4)),k*6,moss,lime)
            for j in range(6):
                v = V((cos(j*7)*4,sin(n*7+j)*2,9+j))
                m.ball(p+k*v,k*(4+cos(n*8+j)),[shade,base,top][j%3],(1.5,.9,1))
                m.blade(p+k*v,p+k*(v+V((7*cos(j*13),8+5*sin(j),5))),k*3,top,lime)


def mountain(m,t):
    r = Random(123)
    jade = [m.mat(v,.04,.11,.49) for v in ('071f2c','0f3944','176566','42887e','82c9aa')]
    umber = [m.mat(v,.12,.14,.45) for v in ('25141d','592513','925026','be6b27','f2b044')]
    amber = m.mat('e7500b',.41,.35)
    red = m.mat('af1b0f',.13,.39)
    ruby = m.mat('630e15',.21,.25)
    ivory = m.mat('ffdfa4',.39,.24)
    shock = max(0,t-15)
    shake = 5*exp(-.54*shock)*sin(2.41*shock)

    def peak(x,y,z,width,height,delay,behind=False):
        # Irregular shelves and tilted spurs, each rooted in a common ledge.
        g = ease((t-delay)/8)
        slope = [r.uniform(.52,1.24) for _ in range(15)]
        tilt = r.uniform(-.61,.61)
        crags = Random(x+y+z)
        phase = crags.uniform(0, tau)
        cols = jade if behind else umber
        steps = [0,.07,.19,.28,.42,.5,.57,.59,.72,.78,.79,.92,.97,1]
        rows = []
        for i,q in enumerate(steps):
            u = width*(r.uniform(-.11,.11)+.11*sin(q*8+phase))
            f = (1.003-q)**.7 * (1+.19*sin(i*2+phase))
            row = []
            for j in range(len(slope)):
                a = tau*j/len(slope)
                d = width*slope[j]*f*r.uniform(.75,1.13)
                row.append(V((g*(x+d*cos(a)+q*width*tilt+u),
                              -118+g*(y+118+height*q+height*r.uniform(-.081,.081)*sin(pi*q)+shake),
                              z+g*d*sin(a))))
            rows.append(row)
        if g<.04:
            return
        def color(i,j):
            if i>10 and j%5==1:
                return ivory if behind else m.gold
            return cols[max(0,min(4,(j*7)%3+int(i/4.3)-1))]
        m.grid([row[::-1] for row in rows], color, False, True)
        if height>75:
            m.line([row[5] for row in rows[6:]],1.05*g,m.gold,taper=True)
            m.line([row[2] for row in rows[4:]],.71*g,m.sun,taper=True)
        # Tiny, windswept pines lend scale to the mineral facets.
        if height>105:
            for j in (1,4,6):
                p = rows[crags.randint(7,11)][j]
                tilt = crags.uniform(-6,6)
                h = crags.uniform(5,13)
                top = p+g*V((tilt,h,6))
                m.line([p-g*Y*3,p+Y*g*h*.5,top],g*.97,m.bronze)
                for x1,y1,w in [(-6,-2,5),(5,-4,6),(0,0,7)]:
                    v = top+g*V((x1,y1,0))
                    m.ball(v,w*g,jade[1],(1,.52,.7))
                    m.ball(v+2*g*Y,.82*w*g,jade[3] if behind else m.gold,(1,.52,.75))

    for d in (-1,1):
        for x,y,z,w,h in [(125,-98,-68,25,114),(98,-88,-64,42,175),
                          (84,-104,-70,52,193),(51,-97,-80,56,224),
                          (26,-82,-91,57,148)]:
            peak(x*d,y,z,w,h+d*(7 if x%2 else -21),r.uniform(0,3.4),True)
        for x,y,z,w,h in [(126,-93,-42,29,91),(87,-94,-31,45,113),(57,-86,-41,38,99),
                          (65,-117,-10,49,97),(107,-109,8,35,66),(82,-124,18,40,46),
                          (49,-128,8,38,58),(18,-127,11,42,65)]:
            peak(x*d,y,z,w,h+d*9,r.uniform(-1.3,.5))

    # Curling gold cloud forms drifting past the dark peaks.
    rise = ease(t/6)
    m.ball((0,-121,-14),114*rise,umber[0],(1,.14,.56),18,False)
    for side in (-1,1):
        for k in range(2):
            g = ease((t-2-k*.55)/7)
            y = -83-k*29+side*6+sin(t*.3+side)*4
            x = 97-k*26+7*sin(t*.25+k+side)
            pts = []
            for j in range(45):
                a = j/44*9.2
                radius = 2+j*.32
                pts.append(V((side*g*(x+radius*sin(a)),y+radius*cos(a)*g*.72,62)))
            for j in range(1,28):
                pts.append(pts[-1]+g*V((-side*2.7,.92*sin(j*.22+side*2),0)))
            m.line(pts,1.46*g,m.sun,taper=True)
            m.line([V((side*g*(x-50+i*6),y-15+sin(.29*i)*2,63)) for i in range(19)],
                   1.35*g,ivory,taper=True)
    if t<7:
        return

    # The seal is a small architecture of its own. The carved loop is
    # supported by two curls and a stepped gilded base enclosing a red face.
    desc = sat((t-7)/8)
    rebound = 12*exp(-.37*shock)*abs(sin(shock*1.08))
    k = .13+.87*ease(desc)-.06*exp(-shock)*sin(3*shock)
    origin = V((0,137-144*desc**2+rebound,63))
    rot = Euler((.29-.16*(1-desc),-.23+1.45*(1-desc)**2+.08*sin(.25*t),.09*(1-desc)+.01*shake)).to_matrix()

    def place(p):
        return origin+rot@(V(p)*k)

    def band(a,b,radius,color,trim,bevel=1.4,depth=.81):
        layers = []
        for y,w in [(a,radius-bevel),(a+bevel,radius),(b-bevel,radius),(b,radius-bevel)]:
            cham = 3.4
            outline = [(-w+cham,w),(w-cham,w),(w,w-cham),(w,-w+cham),
                       (w-cham,-w),(-w+cham,-w),(-w,-w+cham),(-w,w-cham)]
            layers.append([place((x,y,z*depth)) for x,z in outline])
        m.grid(layers,lambda i,j: color if i==1 and j%2==0 else trim,False,True)

    def engraving(points,mat=m.sun,width=1.24):
        m.line([place(p) for p in points],width*k,mat,8)
    band(-20,-14,62,red,m.sun,1.8)
    band(-14,-8,64,m.gold,m.sun,1.6)
    band(-8,24,60,ruby,m.mid,2.6)
    band(22,26,63,m.sun,m.pearl,.85)
    band(26,34,58,m.mid,m.sun,1.7)
    band(34,39,51,m.gold,m.sun,1.6)
    band(39,44,38,m.gold,m.sun,1.8)
    # Seal-script 岳, front of the vermilion stamp.
    for path in [
        [(-11,8),(-11,17),(8,19)], [(-11,13),(12,13)],[(4,12),(4,8)],
        [(-14,8),(14,8)],[(-10,4),(-10,-2),(10,-2),(10,4)],[(0,5),(0,-2)]
    ]:
        engraving([(x,y,49.3) for x,y in path],m.pearl,1.24)
    for d in (-1,1):
        engraving([(d*x,y,49.35) for x,y in [(0,21),(16,21),(16,-5),(0,-5)]],m.sun,.86)
        for i in range(2):
            curve = [(d*(19+17*i+x),-2+y,49.15) for x,y in
                    [(0,1),(0,18),(15,18),(15,3),(5,3),(5,12),(10,12),(10,8)]]
            engraving(curve,m.gold,1.28)
        for i in range(5):
            engraving([(d*60.5,18,-39+16*i),(d*60.5,-3,-39+16*i),
                       (d*60.5,-3,-26+16*i),(d*60.5,12,-26+16*i)],m.gold,1.17)
        # Leaf-like volutes and sunken inset on each side of the loop.
        for depth in (-16,14):
            points = []
            for j in range(33):
                a = j/32*tau
                s = 15-j*.32
                points.append((d*(31+s*cos(a)),53+s*sin(a),depth))
            engraving(points,m.gold,4.4)
            engraving([(x,y,z+4) for x,y,z in points],m.sun,1)
        for j in range(3):
            engraving([(d*x,42+j*4,19-j*8) for x in (0,16,32-j*5)],m.mid,2)
    # Threaded round handle with a suspended red jade cabochon.
    for a,z,thick,color in [(25,0,10,m.gold),(28,8,2.2,m.sun),(20,9,1.5,m.mid),
                            (24,10,1.1,m.pearl),(20,7,.95,m.sun)]:
        engraving([(a*cos(i*tau/64),65+a*sin(i*tau/64),z) for i in range(65)],color,thick)
    for j in range(12):
        a = tau*j/12
        m.ball(place((24*cos(a),65+24*sin(a),10)),1.7*k,m.sun)
    m.ball(place((0,63,5)),12*k,red,sides=16)
    engraving([(0,75,3),(0,85,3)],m.sun,1.55)
    m.ball(place((-3,68,14)),2.9*k,m.pearl)

    # Ballistic stone chips after contact. Side and height vary per fragment.
    if shock:
        rng = Random(919)
        for i in range(47):
            d = -1 if i%2 else 1
            age = sat(shock/rng.uniform(6.6,10))
            x = d*(rng.uniform(20,58)+rng.uniform(50,107)*age**.61)
            y = -58+age*rng.uniform(100,350)-209*age*age
            scale = rng.uniform(3.1,7.1)*sin(pi*age)**.44 if age<1 else 0
            if not scale:
                continue
            p = V((x,y,140))
            a = sin(t*.8+i)
            if i%3==1:
                m.ball(p,scale,umber[2],(.9,.95,.86),sides=5,smooth=False)
            m.blade(p,p+V((a,1,-.2))*scale*2.1,scale,m.gold if i%4 else amber,
                    m.pearl if i%3 else umber[2],i*.35+t*.24)


def dial(m,t):
    """Armillary bands, engraved calendar ticks and orbiting lights."""
    ocean = m.mat('104078',.12,.42)
    lapis = m.mat('102348',.19,.4)
    glint = m.mat('42a4f6',.67,.23)
    pluto = m.mat('8171d3',.44,.16)
    # A brief alignment of three independent axes compresses the rings.
    contact = exp(-((t-15.5)/1.8)**2)
    scale = .13+.87*ease(t/10)
    roll = 1.76*(1-ease(t/17))-.036*t
    rho = .39+.16*sin(t*.36)+.27*contact

    def star(p,r,turn,hue,glow):
        if r<.3:
            return
        p = V(p)
        m.ball(p,r*.31,glow)
        for j in range(4):
            a = turn+pi*.5*j
            dir = V((cos(a),sin(a),0))
            tip = p+r*dir*(1 if j%2 else 1.43)
            m.blade(p-r*.11*dir,tip,r*.132,hue,glow,lift=1)

    def arm(rot,r,width,color,notches,angle=0,deep=0):
        def point(a,dist=r,bias=0):
            return rot@V((cos(a)*dist,sin(a)*dist,bias+deep))*scale
        pts = [point(angle+i*tau/96) for i in range(97)]
        m.line(pts,width*scale,color,count=10)
        if notches:
            m.line([point(angle+i*tau/96,r+width,.8) for i in range(97)],
                   (1.15 if width>2.5 else .72)*scale,m.sun)
            for k in range(notches):
                a = angle+k*tau/notches
                span = 12 if k%6==0 else 7 if k%2==0 else 4
                tail = point(a,r-span-width,.45)
                m.line([point(a,r-width,.45),tail],scale*(1.04 if k%6 else 1.38),m.sun)
                if not k%6:
                    m.ball(tail,2.0*scale,m.pearl)
        return point

    # Carved azimuth wheel and eight protruding compass needles.
    base = Euler((rho,.21*sin(t*.172),roll*.17)).to_matrix()
    outer = arm(base,138,3.2,m.gold,72,roll*.25)
    arm(base,144,.62,m.sun,0)
    for k in range(8):
        a = k*pi/4+roll*.25
        big = k%2==0
        p = outer(a,138,1.8)
        m.ball(p,(6 if big else 4.5)*scale,m.sun)
        m.ball(p+5*scale*Z,(4.5 if big else 2.6)*scale,lapis)
        tip = outer(a,162 if big else 157,3)
        m.blade(p,tip,6.8*scale,m.sun,m.gold,lift=.69)
        m.blade(p,outer(a,119 if big else 125,3),4.3*scale,m.pearl,m.gold,lift=1)
        star(p+9*Z,5*scale,a,m.pearl,m.ice)
        for d in [-1,1]:
            m.line([outer(a+i*.012*d,138+10*sin(pi*i/22),3) for i in range(23)],
                   1.22*scale,m.sun,taper=True)

    phases = [(.33+1.38*sin(t*.116+.63),.45,1.45*roll,.56),
              (1.27*cos(t*.102),1.12,roll+.23,1.32),
              (.98,.94*sin(t*.16+1.8),-.71*roll,2.4)]
    for i,(x,y,z,b) in enumerate(phases):
        g = ease((t-i*1.25)/7)
        if not g:
            continue
        orbit = Euler((x,y,z)).to_matrix()
        dist = (54+g*(74-i*9))*(1-.28*contact)
        mark = arm(orbit,dist,2.02+1.4*(i==0),[m.sun,m.gold,glint][i],
                   36 if i==0 else 0,t*.082)
        arm(orbit,dist+4,.69,m.pearl if i!=2 else m.ice,0)
        # The planets accelerate together at the stellar conjunction.
        angle = b+(-1 if i==1 else 1)*(t*.206+ease((t-11)/5)*1.71)
        for side in (0,1):
            p = mark(angle+pi*side)
            r = g*(10.1-i*1.63)*(1 if not side else .63)
            m.ball(p,r+2*g,m.gold,sides=14)
            m.ball(p+3*g*Z,r,[m.jade,pluto,glint][i],sides=16)
            star(p+Z*(4+r),r*.64,t*.21,m.ice,m.pearl)
            u = -1 if i==1 else 1
            m.line([mark(angle+pi*side-u*.032*k,dist,3) for k in range(28)],
                   1.85*g,m.ice,taper=True)
    # The central jade sphere sits behind the final tally.
    axial = Euler((.36,roll*1.2,-.43)).to_matrix()
    r = 21+ease(t/9)*19+contact*9
    m.ball(V((0,0,0)),r*scale,ocean,sides=32)
    for k in range(4):
        rot = Euler((.5*pi,0,k*pi/4)).to_matrix()
        arm(axial@rot,r+.6,.82,glint,0)
    for k in range(-2,3):
        a = k*.41
        arm(axial,(r+.8)*cos(a),1.6 if k==0 else .68,m.gold if k==0 else m.jade,0,deep=(r+.8)*sin(a))
    arm(Euler((1.17,.02,-.56)).to_matrix(),r*1.39,2.15,m.sun,0)
    # Constellations gather across the face of the instrument.
    for j in [-1,1]:
        prev = None
        for k,(a,r) in enumerate([(2.9,113),(2.56,81),(2.23,93),(1.82,69),(1.45,94),(.87,84),(.39,109)]):
            g = ease((t-6-k*.87-(1+j)*.45)/3)
            if g==0:
                break
            phase = a-.031*t
            pos = V((j*r*cos(phase),j*r*sin(phase),140))
            if prev is not None:
                m.line([prev,prev.lerp(pos,g)],.58,m.jade if j>0 else m.sun)
            prev = pos
            star(pos,g*(6+2.35*cos(t*.51+k)),t*.17+k,m.sun,m.ice if j>0 else m.pearl)


def bake(name,model):
    paths = []
    frames = [4,10,15,19,23] if 'proof' in ARGS else range(24)
    if 'peak' in ARGS:
        frames = [18]
    for t in frames:
        scene = scene_setup(t)
        m = Sculpture()
        model(m,t)
        m.build(name)
        output = OUT/f'{name}-{t:02d}.png'
        scene.render.filepath = str(output)
        bpy.ops.render.render(write_still=True)
        paths.append(str(output))
    if len(paths)<24:
        return
    sheet = OUT/f'{name}.png'
    subprocess.run(['magick','montage',*paths,'-background','none','-geometry','304x304+0+0',
                    '-tile','6x4',str(sheet)],check=True)
    # Keep the old atlas playable until the replacement finishes encoding.
    encoded = OUT/f'{name}.webp'
    subprocess.run(['cwebp','-quiet','-m','6','-q','77','-alpha_q','50',str(sheet),
                    '-o',str(encoded)],check=True)
    encoded.replace(ROOT/encoded.name)


models = {'spring-tree':spring, 'mountain-seal':mountain, 'celestial-dial':dial}
for name, model in models.items():
    if not ARGS or not any(key in ARGS for key in models) or name in ARGS:
        bake(name, model)
