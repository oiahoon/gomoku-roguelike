"""Bake the sea dragon. Requires Blender 5, ImageMagick + cwebp.
blender -b --factory-startup -t 4 --python-exit-code 1 -P scripts/render-dragon.py
Pass -- proof 17 23 to render a small selection without replacing the sheet.
"""
from math import sin, cos, radians, pi, tau
from pathlib import Path
import sys, subprocess, json
import bpy
from mathutils import Vector as V, Matrix as M

root = Path(__file__).resolve().parents[1]
out = root / '.tmp/art146/dragon'
out.mkdir(exist_ok=True, parents=True)
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
proof='proof' in args
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
d=bpy.data
scene.render.engine='CYCLES'
scene.cycles.device='CPU'
scene.cycles.samples=4 if proof else 7
scene.cycles.use_denoising=True
scene.cycles.max_bounces=3
scene.cycles.diffuse_bounces=1
scene.cycles.glossy_bounces=2
scene.cycles.use_adaptive_sampling=True
scene.cycles.adaptive_threshold=.09
scene.render.resolution_x=scene.render.resolution_y=400 if proof else 392
scene.render.resolution_percentage=100
scene.render.threads_mode='FIXED'
scene.render.threads=4
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.render.film_transparent=True
scene.render.fps=25
scene.frame_start=0
scene.frame_end=35
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.view_settings.exposure=-.47
scene.world=d.worlds.new('Moonlit sea')
bg=scene.world.node_tree.nodes['Background'].inputs
bg['Color'].default_value=(.60,.81,1.,1)
bg['Strength'].default_value=.31

def add(asset):
    ob=d.objects.new(asset.name,asset)
    scene.collection.objects.link(ob)
    return ob

cam=d.cameras.new('Sky')
cam.type='ORTHO'
cam.ortho_scale=100
scene.camera=add(cam)
scene.camera.location=(50,50,180)
for p,power,color,size in [
    ((31,124,120),149000,(1,.86,.59),(68,23)),
    ((-27,60,59),64000,(.24,.81,1),(50,8)),
    ((85,-34,53),27900,(.39,.64,.94),(70,12)),
    ((50,92,-32),67000,(1,.68,.28),(60,16))]:
    l=d.lights.new('Caustic','AREA')
    l.energy=power
    l.color=color
    l.shape='RECTANGLE'
    l.size,l.size_y=size
    lamp=add(l)
    lamp.location=p
    lamp.rotation_euler=(V((50,50,0))-lamp.location).to_track_quat('-Z','Y').to_euler()

palette=[]
def mat(rgb, metal=.38, glow=.06, rough=.35):
    asset=d.materials.new(rgb)
    bs=asset.node_tree.nodes['Principled BSDF'].inputs
    c=tuple((int(rgb[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1,)
    bs['Base Color'].default_value=asset.diffuse_color=c
    bs['Metallic'].default_value=metal
    bs['Roughness'].default_value=rough
    bs['Emission Color'].default_value=c
    bs['Emission Strength'].default_value=glow
    palette.append(asset)
    return len(palette)-1

ink=mat('041833')
navy=mat('052238')
blue=mat('06394B')
jade=mat('015360',.52)
sea=mat('0D8476',.51)
aqua=mat('1DC4A7')
ice=mat('9DEDDC',.26,.19)
cream=mat('FFF1BD',.31,.19)
orange=mat('AC4A12',.45,.17)
gold=mat('F28611',.52,.44)
light=mat('FFCC50',.58,.53)
white=mat('FFFFE7',.2,.46)
coal=mat('130910',.08)
red=mat('8A0D0B',.0)
coral=mat('EF5734',.06,.17)
eye=mat('FF5800',.12,2.6)
star=mat('FFF241',.1,3.4)
verts=[]; faces=[]; indices=[]; skin=[]
joint=None

def clamp(t):
    return min(1.,max(0.,t))

def ease(t):
    u=clamp(t)
    return u*u*(3-2*u)

def spline(points,t):
    i=max(0,min(int(t),len(points)-2))
    u=t-i
    b,c=points[i:i+2]
    a=points[i-1] if i else 2*b-c
    e=points[i+2] if i+2<len(points) else 2*c-b
    return .5*(2*b+(c-a)*u+(2*a-5*b+4*c-e)*u*u+(3*b-a-3*c+e)*u*u*u)

def keyed(path,f):
    frames=list(path)
    k=next((i-1 for i,n in enumerate(frames) if n>f),len(frames)-2)
    k=max(0,k)
    return spline(list(path.values()),k+clamp((f-frames[k])/(frames[k+1]-frames[k])))

def vertex(v):
    verts.append(v)
    skin.append(joint)
    return len(verts)-1

def quad(a,b,c,e,color):
    faces.append((a,b,c,e))
    indices.append(color)

def join(row,last,color):
    if last:
        for i in range(len(row)):
            quad(last[i-1],last[i],row[i],row[i-1],color)

def ell(p,r,color,rot=0,n=14,m=9):
    last=None
    for j in range(m+1):
        z=pi*(j/m-.5); row=[]
        for k in range(n):
            a=tau*k/n
            x=r[0]*cos(z)*cos(a); y=r[1]*cos(z)*sin(a)
            row.append(vertex((p[0]+x*cos(rot)-y*sin(rot),p[1]+x*sin(rot)+y*cos(rot),p[2]+r[2]*sin(z))))
        join(row,last,color)
        last=row

def line(points,widths,color,n=8,flat=1.,steps=3):
    ps=list(map(V,points))
    last=None
    axis=V((0,0,1))
    nsteps=steps*(len(ps)-1)
    for j in range(nsteps+1):
        u=j/steps
        center=spline(ps,u)
        fwd=(spline(ps,u+.003)-spline(ps,u-.003)).normalized()
        if abs(axis.dot(fwd))>.998:axis=V((0,1,0))
        normal=axis.cross(fwd).normalized()
        axis=fwd.cross(normal).normalized()
        w=max(.003,spline(widths,u))
        row=[vertex(center+w*(normal*cos(a*tau/n)+axis*flat*sin(a*tau/n))) for a in range(n)]
        join(row,last,color[j//steps if j<nsteps else -1] if isinstance(color,list) else color)
        last=row

# Head coordinates are local to the skull. Gold filigree follows the
# sculpted silhouette, so that the profile reads at handheld sizes.
joint='Head'
ell((0,.55,0),(5.7,4.6,5),navy)
ell((1.7,1,0),(5.45,4,4.65),jade)
ell((5.4,-.15,0),(5.55,2.5,3.85),sea,.06)
ell((10.4,.25,0),(2.02,1.85,3.1),jade,-.06)
ell((4,-1.8,0),(4.2,1.8,3.23),red,-.18)
ell((0,4.1,0),(2,1.7,1.6),gold)
ell((.2,4.36,0),(1.3,1.8,1.04),ice)
# Flaming mane
for side in [1,-1]:
    for i in range(9):
        a=.14+i*.349
        h=cos(a);z=sin(a)*side
        tip=14+3.1*sin(i*2.35)-.5*h
        points=[(-.55,3*h,3.25*z),(-5,6*h,5.4*z),
                (-9.8,6*h+.85,7*z),(-tip,8.5*h+.04,6.8*z)]
        line(points,[1.1,2.22,1.56,0], [blue,jade,aqua],flat=.65)
        rim=[(x,y+1.6*h*(1-.3*k),v+1.26*z*(1-.31*k)) for k,(x,y,v) in enumerate(points)]
        line(rim,[.1,.72,.56,0], [jade,ice,white] if i%2==0 else [orange,gold,light],flat=.66)
    # Golden forked horns.
    z=side*3.5
    horn=[(-1.5,3,z),(-4,6.4,z*1.15),(-7.5,8.2,z*1.48),(-11.8,10.8,z*1.79),(-16,11.9,z*2.01),(-18,14.7,z*2.1)]
    # Stagger the two antlers for the foreshortened turn to camera.
    if side<0:
        horn=[(.72*x,.657*y+1.45*i/3,z) for i,(x,y,z) in enumerate(horn)]
    else:
        horn=[(.962*x,.659*y+.4*i/3,z) for i,(x,y,z) in enumerate(horn)]
    line(horn,[1.39,1.27,1.03,.81,.52,0],[orange,gold,gold,light,cream],11)
    for i in [1,2,3]:
        x,y,b=horn[i]
        line([(x,y,b),(x-.12,y+2.1,b+.25*side),(x-1.46,y+3.52,b+.62*side),(x-1.98,y+5.4-i*.35,b+.7*side)],[.86,.77,.4,0],[gold,light,cream])
    line([(-5.5,5.24,z*1.46),(-9,5.2,z*1.9),(-13.2,6.14,z*2.3)],[.78,.52,0],gold)
    # Ear and cheek crests
    line([(-.6,1.5,3*side),(-4.7,2.7,5*side),(-9.8,4.8,8.7*side)],[1.7,1.58,0],ice,flat=.48)
    line([(-.4,1.65,3.4*side),(-4.7,2.76,5.75*side),(-8.3,4.1,8.45*side)],[.73,1,0],navy,flat=.45)
    for k in range(3):
        line([(.14,-1.+k,4.8*side),(-3.2,-1.95+1.4*k,5.9*side),(-8.5,-2.7+1.92*k,7*side)],
             [.67,1.25,0],[sea,aqua] if k<2 else [gold,light],flat=.5)
    # Angry almond, iris and highlight
    ell((2.63,1.33,4.3*side),(2.68,1.82,.97),ink,-.3)
    ell((2.74,1.3,5.12*side),(1.85,1.04,.62),eye,-.33)
    ell((3.15,1.35,5.63*side),(.97,.89,.29),star)
    ell((3.5,1.31,5.86*side),(.32,.84,.18),coal,-.14)
    ell((3.34,1.66,6.02*side),(.26,.27,.19),white)
    line([(5,1.12,3.5*side),(3.3,2.4,5.25*side),(.8,3.62,4.9*side),(-2.4,4.19,5.32*side),(-5.9,5.95,5.9*side)],
        [.11,.68,1.15,.89,0],[light,gold,light,cream])
    line([(4.7,1.38,3.37*side),(3.62,.26,4.4*side),(1.83,.05,4.9*side),(.51,.59,5.18*side)],[.13,.39,.24,0],light)
    # Nose, fangs and flowing gilded whiskers
    ell((10.37,.42,2.47*side),(1.8,1.33,.96),aqua)
    ell((10.9,.81,3.17*side),(.88,.56,.36),ink,.22)
    line([(1.2,-2.28,3.33*side),(4,-2,3.36*side),(8.6,-1.65,3.28*side),(11.86,-1.1,2.08*side)],[.21,.51,.35,.12],light)
    for x in [4,5.4,6.75,8,9.9]:
        l=2.6 if x>9 else 1.05
        line([(x,-1.6,2.82*side),(x-.15,-1.9-l*.43,3.14*side),(x-.64,-1.89-l,3.01*side)],[.58,.39,0],white)
    if side==1:
        points=[(10.4,-.43,3.1),(10,-2.6,4.42),(5.8,-4.18,6.4),(-.92,-6.6,9),(-4.86,-10,9.14),(-10,-10.6,9.45),(-11.9,-8.28,9.8),(-10.6,-7.24,10)]
    else:
        points=[(10.18,-.33,-2.9),(13.9,.35,-3.3),(15.5,3.62,-4.6),(14.7,6.7,-3.7),(11.8,7.18,-3),(11.03,5.8,-3),(12.48,4.7,-3),(13.56,5.7,-3)]
    line(points,[.56,.67,.51,.46,.37,.31,.27,0],light)
joint='Jaw'
line([(.25,-1.24,0),(3.42,-3.15,0),(7.52,-3.69,0),(10.88,-3.65,0)],[2,1.96,1.47,.33],jade,flat=1.84)
ell((6,-3.03,0),(4.23,.86,2.8),red,-.08)
ell((8,-3,0),(2.31,.71,2.16),coral,-.09)
for side in [1,-1]:
    line([(1,-2.1,3*side),(3.87,-3,3.2*side),(7.9,-3.55,2.87*side),(10.41,-3.14,1.45*side)],[.18,.49,.38,.19],cream)
    for i in (4,5.6,7,8.65):
        line([(i,-3,2.57*side),(i+.24,-2.13,2.58*side),(i+.17,-1.7,2.54*side)],[.5,.31,0],white)
    for k in range(5):
        x=8.98-k*1.31
        line([(x,-3.8,side*2),(x-1.66,-5.55,side*3),(x-3.45,-6.51,side*3.1),(x-6,-8.4,side*3.7)],
              [1,1.36,.85,0],[cream,ice,aqua],flat=.78)

# A long, tapered skin, individual overhanging scales, white dorsal fins.
joint=None
L=150
def radius(u):
    return 3.51*(.17+.83*(1-clamp(u/L)**2)**.78)
def polar(u,a,extra=0):
    r=radius(u)+extra
    return V((-u,r*cos(a),r*sin(a)))
last=None
for k in range(121):
    u=L*k/120
    row=[vertex(polar(u,-a*tau/20)) for a in range(20)]
    join(row,last,navy)
    last=row

# Scalloped scutes laid in alternating rows around the spine.
for k in range(45):
    u=k*3.34
    for i in range(11):
        a=(i-5+.5*(k%2))*tau/11
        ventral=cos(a)<-.56
        base=gold if ventral else sea if (k*7+i*3)%11<3 else jade if i%2 else blue
        edge=cream if ventral else gold if (k+i)%5==0 else aqua if i%2 else sea
        last=None
        for j in range(5):
            v=j/4
            row=[]
            for n in range(7):
                q=(n-3)/3
                g=u+(3.96-1.37*q*q)*v
                lift=(.14+.49*sin(v*2.5))*(1-q*q)*min(1,radius(u)/2.6)
                row.append(vertex(polar(g,a-.305*q,lift)))
            join(row,last,edge if j==4 else base)
            last=row
    if k<44:
        r=radius(u)
        t=(.09+.91*ease((45-k)/11))
        line([(-u,r-.67*t,0),(-u-2.3*t,r+2*t,0),(-u-6.4*t,r+3.51*t,0),(-u-7.85*t,r+4.54*t,0)],
             [.95*t,1.71*t,.83*t,0],[orange,gold,light] if k%2==0 else [sea,aqua,ice],flat=.54)
    if k%3==0:
        for sign in [-1,1]:
            r=radius(u)
            line([(-u,r*.67,r*.65*sign),(-u-2.3,r*.73,sign*(r*.61+.8)),(-u-4.2,r*.84,sign*(r*.52+.7))],[.12,.45,0],light)
# Lateral, tapering belly seam
for sign in [-1,1]:
    pts=[polar(i,sign*2.22,.52) for i in range(0,148,4)]
    line(pts,[.27*(1-i/48) for i in range(len(pts))],light,steps=2)

joint='Fan'
for k in range(-3,4):
    line([(0,0,0),(-4,1.16*k,1.4*sin(k)),(-10,2.0*k+1.65,k*.5),(-17+abs(k)*2.3,2.52*k,k*.58)],
         [1.8,1.58,1.25,0],[navy,jade,aqua] if k%2 else [orange,gold,cream],flat=.63)
# Each leg has its own shoulder pivot with a sculpted bent elbow.
for leg in range(4):
    far=leg%2
    s=-1 if far else 1
    joint='Limb'+str(leg)
    line([(0,0,0),(-2,-3,s*2.7),(-5,-5,s*4.1),(-4,-7,s*5.2),(.8,-11,s*6.9),(4,-13,s*7.2)],
         [2.45,2.55,2.15,2.03,1.55,1.3],[jade,sea,jade,sea,aqua])
    line([(-4.86,-7,4.65*s),(-8.73,-7.37,5.85*s),(-12,-9.57,7.3*s)],[1.35,1.2,0],light)
    ell((4.26,-13.5,7.1*s),(1.8,1.56,1.6),sea)
    for i in range(4):
        a=.65-i*.74
        x,y=4.26+3.44*cos(a),-13.86+3.44*sin(a)
        z=(7+i*.4)*s
        line([(4.4,-13.52,7.19*s),(x,y,z),(x+1.52,y-.28,z+.23*s),(x+1.83,y-1.97,z+.6*s)],[.79,.65,.46,0],[gold,cream,white])

# A rest spine on the negative X axis. The original mesh is weighted to
# pairs of vertebrae. All actions are baked into the armature for editing.
nodes=51
data=d.armatures.new('Celestial spine')
arm=add(data)
arm.show_in_front=True
data.display_type='STICK'
bpy.context.view_layer.objects.active=arm
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
def bone(name,x=0):
    b=data.edit_bones.new(name); b.head=(x,0,0); b.tail=(x,2,0)
    return b
bone('Master')
names={}
for i in range(nodes):
    names['Spine%02d'%i]=-L*i/(nodes-1)
for name in ['Head','Jaw','Fan']+['Limb'+str(i) for i in range(4)]:
    names[name]=0
for name,x in names.items():
    bone(name,x).parent=data.edit_bones['Master']
bpy.ops.object.mode_set(mode='OBJECT')
me=d.meshes.new('Azure dragon · 青龙')
me.from_pydata(verts,[],faces)
for m in palette: me.materials.append(m)
me.polygons.foreach_set('material_index',indices)
me.polygons.foreach_set('use_smooth',[True]*len(faces))
me.update()
dragon=add(me)
mod=dragon.modifiers.new('Spine','ARMATURE')
mod.object=arm
groups={k:dragon.vertex_groups.new(name=k) for k in names}
for i,key in enumerate(skin):
    if key:
        groups[key].add([i],1,'REPLACE')
    else:
        u=clamp(-verts[i][0]/L)*(nodes-1)
        k=min(int(u),nodes-2)
        groups['Spine%02d'%k].add([i],1-(u-k),'REPLACE')
        groups['Spine%02d'%(k+1)].add([i],u-k,'REPLACE')

# World units run from 0 to 100, nose first. The camera looks along -Z.
emergence={0:2,4:21,9:58,14:112,17:143,20:160,28:165}
flight={
  0:(17,21,60,.46,.42),4:(31,37,42,.66,.31),9:(55,61,30,.87,.22),
  14:(74,74,33,1.,.19),17:(85,78,18,1.03,.26),20:(87,77,-6,1.04,.41),
  23:(79,66,-46,1.02,.64),25:(67,61,-79,.98,.38),27:(56,55,-106,.93,.04),
  28:(50,50,-128,.91,-.31)
}
routes={
  0:[(10,7),(6,-4),(8,-11),(9,-20),(8,-24),(8,-30),(11,-40),(15,-48),(21,-56)],
  4:[(14,17),(16,4),(9,-9),(4,-16),(7,-31),(9,-42),(12,-56),(16,-60),(26,-66)],
  9:[(30,44),(34,31),(25,21),(12,16),(11,4),(16,-14),(19,-34),(20,-43),(26,-50)],
 14:[(44,55),(44,38),(31,32),(16,42),(11,28),(22,18),(37,17),(42,14),(32,12)],
 17:[(56,62),(49,46),(34,42),(18,51),(13,37),(27,28),(45,29),(58,16),(39,10)],
 20:[(53,78),(35,66),(26,50),(17,42),(23,30),(41,32),(58,27),(53,13),(31,12)],
 22:[(53,81),(35,73),(24,55),(29,41),(46,36),(61,27),(54,14),(35,17),(17,12)],
 23:[(53,81),(35,74),(26,54),(37,40),(54,37),(68,21),(52,13),(32,20),(14,11)],
 25:[(55,82),(36,80),(26,62),(36,39),(59,32),(72,19),(56,11),(34,18),(16,14)],
 28:[(69,79),(49,88),(29,77),(21,55),(33,34),(59,30),(76,20),(57,12),(31,22)]
}
route_curves=[{f:V(p[k]) for f,p in routes.items()} for k in range(9)]
motion=[{f:v[i] for f,v in flight.items()} for i in range(5)]
points=[]
orientations={}
for frame in range(36):
    f=min(frame,28)
    shift=(frame-f)*23
    x,y,yaw,scale,pitch=[keyed(k,f) for k in motion]
    yaw=radians(yaw)
    direction=V((cos(yaw)*cos(pitch),sin(yaw)*cos(pitch),sin(pitch)))
    tip=V((x,y,10))
    center=tip-direction*13.6*scale
    controls=[center]
    for i,path in enumerate(route_curves):
        u,v=keyed(path,f)
        controls.append(V((u,v,6.2+3*sin(i*1.44-f*.31)-i*.64)))
    def path_at(a):
        if a<0:return center+direction*(-a*.91)
        return spline(controls,a*(len(controls)-1)/L)
    def basis(tangent,twist):
        across=V((0,0,1)).cross(tangent).normalized()
        normal=tangent.cross(across)
        up=across*cos(twist)+normal*sin(twist)
        return M((tangent,up,tangent.cross(up))).transposed().to_4x4()
    def pose(name,pos,rotation,k):
        p=arm.pose.bones[name]
        p.location=pos-V((names[name],0,0))
        q=rotation.to_quaternion()
        if name in orientations and q.dot(orientations[name])<0: q.negate()
        orientations[name]=q
        p.rotation_quaternion=q
        p.scale=(k,k,k) if type(k)!=tuple else k
        for prop in ('location','rotation_quaternion','scale'):
            p.keyframe_insert(data_path=prop,frame=frame,group=name)
    def body(s):
        u=s-shift
        tangent=(path_at(u-.29)-path_at(u+.29)).normalized()
        loc=path_at(u)
        r=basis(tangent,.25+.31*sin(s*.062-frame*.37))
        size=max(.001,scale*(1-ease((s-keyed(emergence,f))/10))*ease((u+13)/12))
        if u<-13:loc=V((50,50,-8))
        if s>keyed(emergence,f)+10:loc=path_at(keyed(emergence,f)+10-shift)
        return loc,r,size
    for i in range(nodes):
        pos,r,k=body(i*L/(nodes-1))
        pose('Spine%02d'%i,pos,r,(1. if k>.08 else max(.001,k*12.5),k,k))
    hrot=basis(direction,.23+.12*sin(frame*.49)+.39*ease((frame-17)/4)*ease((26-frame)/4))
    k=scale*1.13 if frame<=28 else .42 if frame==29 else .001
    origin=center if frame<=28 else V((53,53,6)) if frame==29 else V((50,50,-10))
    pose('Head',origin,hrot,k)
    pose('Jaw',origin,hrot@M.Rotation(-.18-.26*(.5+.5*sin(frame*.46-1.5)),4,'Z'),k)
    pos,r,k=body(L)
    pose('Fan',pos,r@M.Rotation(.42*sin(frame*.36),4,'Z'),k*.7)
    for i,u in enumerate([26,32,86,92]):
        pos,r,k=body(u)
        if i%2: r=r@M.Rotation(-.32,4,'X')
        angle=.29*sin(frame*.28+i*2)+[.20,-.84,-1.20,.31][i]
        pose('Limb'+str(i),pos,r@M.Rotation(angle,4,'Z'),k*(.91 if i%2==0 else .76))
    points.append([round(x/100,4),round(1-y/100,4)])
(out/'snout.json').write_text(json.dumps(points))
if not proof:
    scene.frame_set(17)
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'Azure-Dragon.blend'),compress=True)
frames=[]
samples=[int(i) for i in args if i.isdigit()] or [17]
for f in (samples if proof else range(36)):
    scene.frame_set(f)
    frame=out/(('p' if proof else 'f')+'%02d.png'%f)
    # Leave a safety margin for sampling adjacent tile edges on small screens.
    ob=dragon.evaluated_get(bpy.context.evaluated_depsgraph_get())
    if any(not 1 < vertex[axis] < 99 for vertex in ob.bound_box for axis in (0,1)):
        raise ValueError('Dragon would clip the texture at frame %d' % f)
    scene.render.filepath=str(frame)
    bpy.ops.render.render(write_still=True)
    frames.append(str(frame))
if not proof:
    atlas=out/'sea-dragon.png'
    subprocess.run(['magick','montage',*frames,'-background','none','-geometry','336x336+0+0','-tile','6x6',str(atlas)],check=True)
    subprocess.run(['cwebp','-quiet','-q','82','-alpha_q','68','-m','6',str(atlas),'-o',str(root/'sea-dragon.webp')],check=True)
