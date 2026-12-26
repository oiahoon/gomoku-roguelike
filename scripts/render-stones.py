"""Offline stone renderer. From the repository root with Blender 5 and cwebp:
blender -b --factory-startup -t 8 --python-exit-code 1 -P scripts/render-stones.py -- .tmp/stones
Only WebP files are needed at runtime. Glyphs, shadows and turn markers are live.
"""
import bpy, sys, math, subprocess
from math import sin, cos, pi
from pathlib import Path
from mathutils import Vector

folder = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
folder.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
D=bpy.data
S=bpy.context.scene
S.name='弈境 · 玉石工坊'
S.render.engine='CYCLES'
S.cycles.device='CPU'
S.cycles.samples=36
S.cycles.max_bounces=5
S.cycles.diffuse_bounces=2
S.cycles.glossy_bounces=3
S.cycles.use_denoising=True
S.cycles.use_adaptive_sampling=True
S.cycles.adaptive_threshold=.04
S.render.resolution_percentage=100
S.render.image_settings.file_format='PNG'
S.render.image_settings.color_mode='RGBA'
S.render.film_transparent=True
S.render.use_file_extension=True
S.render.image_settings.color_depth='8'
S.render.use_persistent_data=False
S.view_settings.view_transform='AgX'
try:S.view_settings.look='AgX - Medium High Contrast'
except:pass
S.view_settings.exposure=.52
world=S.world=D.worlds.new('青灰天光')
if bpy.app.version < (5,0,0): world.use_nodes=True
env=world.node_tree.nodes.get('Background')
env.inputs[0].default_value=(.61,.74,.92,1)
env.inputs[1].default_value=.29
height=.414

def add(obj,group):
    group.objects.link(obj)
    return obj

def layer(name):
    coll=D.collections.new(name)
    S.collection.children.link(coll)
    return coll

rig=layer('01 · 灯光与相机')
proof=layer('02 · 正交单子')
def camera(name,pos,at,ortho=False):
    c=D.cameras.new(name)
    c.lens=58
    if ortho:
        c.type='ORTHO'
        c.ortho_scale=2.001
    o=add(D.objects.new(name,c),rig)
    o.location=pos
    o.rotation_euler=(Vector(at)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
    return o

def light(name,loc,at,power,color,sx,sy,style='RECTANGLE'):
    data=D.lights.new(name,'AREA')
    data.energy=power
    data.color=color
    data.shape=style
    data.size=sx
    data.size_y=sy
    obj=add(D.objects.new(name,data),rig)
    obj.location=loc
    obj.rotation_euler=(Vector(at)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    return obj

def lights(scale):
    def L(name,p,pow,col,x,y,shape='RECTANGLE'):
        return light(name,Vector(p)*scale,(0,0,0),pow*scale**2,col,x*scale,y*scale,shape)
    L('柔光 · 北窗',(-5.6,6.5,5.8),920,(1,.96,.87),4.1,2.75,'ELLIPSE')
    L('玉晕 · 天幕',(-1.2,3.1,5.5),170,(.72,.88,1),9.0,6.5,'ELLIPSE')
    L('边光 · 霜青',(4.3,4.9,.7),215,(.47,.85,1),5.0,.66)
    L('暖光 · 漆金',(5.1,-4.4,-1.35),245,(1,.58,.24),6,.68)
    L('暗部 · 返光',(-3,-4.6,-2.8),62,(.48,.69,.83),4,.75)

def base_mat(name,color,roughness,metal=0):
    m=D.materials.new(name)
    if bpy.app.version < (5,0,0): m.use_nodes=True
    m.diffuse_color=(*color,1)
    m.roughness=roughness
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*color,1)
    bs.inputs['Roughness'].default_value=roughness
    bs.inputs['Metallic'].default_value=metal
    return m,bs

def stone_mat(iswhite=False, tint_color=None):
    col=(.77,.83,.81) if iswhite else (.005,.014,.021)
    m,bs=base_mat('月白 · 玉髓' if iswhite else '玄玉 · 墨青',col,.255 if iswhite else .257)
    bs.inputs['IOR'].default_value=1.48 if iswhite else 1.49
    bs.inputs['Coat Weight'].default_value=.32 if iswhite else .21
    bs.inputs['Coat Roughness'].default_value=.135 if iswhite else .17
    if iswhite:
        bs.inputs['Subsurface Weight'].default_value=.13
        bs.inputs['Subsurface Radius'].default_value=(.15,.21,.2)
        bs.inputs['Subsurface Scale'].default_value=.34
    tree=m.node_tree
    def node(kind,x,y):
        n=tree.nodes.new(kind);n.location=(x,y);return n
    def link(a,i,b,j):tree.links.new(a.outputs[i],b.inputs[j])
    coord=node('ShaderNodeTexCoord',-1280,220)
    map=node('ShaderNodeMapping',-1070,240)
    map.inputs['Rotation'].default_value[2]=.68 if iswhite else -.66
    map.inputs['Scale'].default_value=(1,2.4,1.55)
    link(coord,'Object',map,0)
    n=node('ShaderNodeTexNoise',-850,270)
    n.inputs['Scale'].default_value=3.0
    n.inputs['Detail'].default_value=6
    n.inputs['Roughness'].default_value=.6
    n.inputs['Distortion'].default_value=.24
    link(map,0,n,0)
    tint=node('ShaderNodeValToRGB',-610,290)
    link(n,'Fac',tint,0)
    vals=([(0.23,(.70,.76,.71)),(.50,(.835,.86,.82)),(.73,(.98,.972,.88))]
       if iswhite else [(.255,(.002,.004,.008)),(.51,(.005,.011,.018)),(.655,(.011,.034,.036)),(.72,(.032,.07,.071))])
    if tint_color:
        vals = [(0.24, (.002, .003, .006))] + [
            (pos, tuple(channel * strength for channel in tint_color))
            for pos, strength in [(.46, .52), (.57, .92), (.71, 2.1)]]
    ramp=tint.color_ramp
    ramp.elements.remove(ramp.elements[-1])
    for i,(p,col) in enumerate(vals):
        e=ramp.elements.new(p) if i else ramp.elements[0]
        e.position=p;e.color=(*col,1)
    if iswhite:
        geo=node('ShaderNodeNewGeometry',-1190,670)
        dot=node('ShaderNodeVectorMath',-929,656);dot.operation='DOT_PRODUCT'
        dot.inputs[1].default_value=(-.17,.18,1)
        link(geo,'Normal',dot,0)
        ton=node('ShaderNodeValToRGB',-675,662)
        link(dot,'Value',ton,'Fac')
        ton.color_ramp.elements[0].position=.51
        ton.color_ramp.elements[0].color=(.44,.56,.63,1)
        ton.color_ramp.elements[1].position=.99
        mix=node('ShaderNodeMixRGB',-333,470);mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1
        link(ton,0,mix,1);link(tint,0,mix,2);link(mix,0,bs,'Base Color')
    else:
        link(tint,'Color',bs,'Base Color')
    grain=node('ShaderNodeTexNoise',-843,-175)
    grain.inputs['Scale'].default_value=66
    grain.inputs['Detail'].default_value=3
    link(coord,'Object',grain,0)
    bump=node('ShaderNodeBump',-397,-230)
    bump.inputs['Strength'].default_value=.073
    bump.inputs['Distance'].default_value=.008
    link(grain,'Fac',bump,'Height');link(bump,0,bs,'Normal')
    return m

dark=stone_mat()
white=stone_mat(True)
def stone_mesh(name,m):
    sides=144
    rings=72
    power=2/2.24
    verts=[(0,0,-height)];faces=[]
    for j in range(1,rings):
        phi=j*pi/rings
        z=-height*math.copysign(abs(cos(phi))**power,cos(phi))
        radius=sin(phi)**power
        for i in range(sides):
            a=i*2*pi/sides
            verts.append((radius*cos(a),radius*sin(a),z))
    verts.append((0,0,height))
    for j in range(rings-2):
        for i in range(sides):
            a=1+sides*j+i;b=1+sides*j+(i+1)%sides
            faces.append((a,b,b+sides,a+sides))
    for i in range(sides):
        a=1+i;b=1+(i+1)%sides
        faces.append((0,b,a))
        offset=(rings-2)*sides
        faces.append((offset+a,offset+b,len(verts)-1))
    mesh=D.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.materials.append(m)
    for p in mesh.polygons:p.use_smooth=True
    mesh.update()
    return mesh

blackMesh=stone_mesh('碁石 · 双凸玄玉',dark)
whiteMesh=stone_mesh('碁石 · 双凸月白',white)
def render(name,w,h,samples):
    S.render.resolution_x=w;S.render.resolution_y=h
    S.cycles.samples=samples
    S.render.filepath=str(folder/(name+'.png'))
    bpy.ops.render.render(write_still=True)

top=camera('正交 · 棋盘贴图',(0,0,7),(0,0,0),True)
S.camera=top
model=add(D.objects.new('单子 · 贴图预览',blackMesh),proof)

lights(1)
def export(name):
    render(name,448,448,48)
    size, quality = ('224','93') if name in ('obsidian','ivory') else ('176','88')
    subprocess.run(['cwebp','-quiet','-mt','-resize',size,size,'-q',quality,'-m','6',
                    '-alpha_q','100',str(folder/(name+'.png')),'-o',name+'.webp'],check=True)

export('obsidian')
# Fine polished setting fitted to the superellipsoid. Keep the temporary
# stone unbanded, as it already has a dashed duration marker in the UI.
for name, body, metal, radius in [
    ('sunstone', (.038,.014,.004), (.93,.44,.05), .858),
    ('amethyst', (.032,.009,.068), (.55,.29,.88), .876),
    ('malachite', (.002,.034,.023), (.09,.76,.48), .873),
    ('rime', (.038,.031,.067), None, 0),
    ('spirit', (.004,.027,.033), (.14,.60,.61), .82),
]:
    m = stone_mat(tint_color=body)
    m.name = name
    model.data = stone_mesh(name,m)
    if metal:
        z = height * (1 - radius**2.24)**(1/2.24)
        bpy.ops.mesh.primitive_torus_add(major_segments=144,minor_segments=16,
            major_radius=radius,minor_radius=.021,location=(0,0,z-.003))
        ring=bpy.context.object
        ring.data.materials.append(base_mat(name+' · 镶丝',metal,.27,.72)[0])
        for face in ring.data.polygons: face.use_smooth=True
    export(name)
    if metal: D.objects.remove(ring,do_unlink=True)

model.data=whiteMesh
S.view_settings.exposure=1.1
D.lights['柔光 · 北窗'].energy=1400
D.lights['柔光 · 北窗'].size=3.75
D.lights['柔光 · 北窗'].size_y=1.75
D.lights['玉晕 · 天幕'].energy=135
D.lights['边光 · 霜青'].energy=95
D.lights['暖光 · 漆金'].energy=190
env.inputs[1].default_value=.185
export('ivory')
