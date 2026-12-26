"""Bake the cabinet atlas with Blender 5, ImageMagick and cwebp.
From repository root:
  blender -b --factory-startup -t 6 --python-exit-code 1 -P scripts/render-wardrobe.py
Pass '-- proof' to render one combination to .tmp/wardrobe without replacing the atlas.
"""
import math
from pathlib import Path
import subprocess
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.tmp' / 'wardrobe'
OUT.mkdir(parents=True, exist_ok=True)
proof = 'proof' in sys.argv
# Order matches the seven rows in wardrobe.css. Values in sRGB.
# Base, rim, dark jade, pearl, fleck.
palette = [
    ('e6b978', '174844', '11202a', 'd5e6ec', '1a4443'),  # 原木 / 墨玉
    ('bad59b', '154739', '074538', 'a1d7c6', '4fa884'),  # 青篁
    ('b0d8e5', '233950', '294465', 'a7d9ff', '89c2db'),  # 初雪
    ('e99c83', '651e20', '781621', 'f9b393', 'd34935'),  # 朱漆
    ('a0bedf', '173570', '0b2172', 'e9bf6e', 'ffdb74'),  # 青金
    ('efa153', '682d14', '752e10', 'f3b04e', 'e78634'),  # 秋枫
    ('cfb7e4', '40235d', '431e62', 'cdb4ec', 'ffd1ee'),  # 星河
]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 10 if proof else 44
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.cycles.adaptive_threshold = .035
scene.render.resolution_x = 480
scene.render.resolution_y = 320
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.film_transparent = True
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = .18
scene.world = bpy.data.worlds.new('天青')
scene.world.color = (.11, .16, .21)


def aim(obj, position):
    obj.location = position
    obj.rotation_euler = (Vector((0, 0, .17)) - Vector(position)).to_track_quat('-Z', 'Y').to_euler()


bpy.ops.object.camera_add()
scene.camera = bpy.context.object
scene.camera.data.type = 'ORTHO'
scene.camera.data.ortho_scale = 5.3
aim(scene.camera, (-5.7, -10, 8.1))


def softbox(position, watts, tint, width, height):
    bpy.ops.object.light_add(type='AREA')
    lamp = bpy.context.object
    aim(lamp, position)
    lamp.data.shape = 'ELLIPSE'
    lamp.data.size = width
    lamp.data.size_y = height
    lamp.data.color = tint
    lamp.data.energy = watts


softbox((-1.2, 8, 6), 1060, (1, .94, .83), 4.3, 2.95)
softbox((4, 4, 5), 210, (.72, .88, 1), 9, 6.5)
softbox((6.5, 2, 1.3), 150, (.47, .85, 1), 5, .75)
softbox((2.1, -5, .15), 130, (1, .56, .27), 6, .65)
softbox((-4, -1.2, 4), 150, (.90, .91, 1), 3.7, 6)


def color(hexrgb):
    return tuple((int(hexrgb[i:i+2], 16) / 255) ** 2.2 for i in (0, 2, 4))


def surface(name, rgb, roughness, metal=0):
    material = bpy.data.materials.new(name)
    bs = material.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color(rgb), 1)
    bs.inputs['Roughness'].default_value = roughness
    bs.inputs['Metallic'].default_value = metal
    return material


def grain(material, stretch, size, roughness):
    tree = material.node_tree
    nodes = tree.nodes
    bs = nodes.get('Principled BSDF')
    uv = nodes.new('ShaderNodeTexCoord')
    shear = nodes.new('ShaderNodeMapping')
    shear.inputs['Scale'].default_value = stretch
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = size
    noise.inputs['Detail'].default_value = 5
    noise.inputs['Distortion'].default_value = .32
    noise.inputs['Roughness'].default_value = roughness
    ramp = nodes.new('ShaderNodeValToRGB')
    tree.links.new(uv.outputs['Object'], shear.inputs[0])
    tree.links.new(shear.outputs[0], noise.inputs[0])
    tree.links.new(noise.outputs[0], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], bs.inputs['Base Color'])
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .095
    bump.inputs['Distance'].default_value = .017
    tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    tree.links.new(bump.outputs[0], bs.inputs['Normal'])
    return ramp.color_ramp


def shade(ramp, stops):
    while len(ramp.elements) > 1:
        ramp.elements.remove(ramp.elements[-1])
    for i, (position, rgb) in enumerate(stops):
        stop = ramp.elements.new(position) if i else ramp.elements[0]
        stop.position = position
        stop.color = (*rgb, 1)


timber = surface('木理', 'ffffff', .46)
wood = grain(timber, (1, 17, 3), 1.6, .65)
lacquer = surface('漆边', 'ffffff', .3, .18)
ink = surface('墨线', '482908', .52)
gold = surface('描金', 'ffcd6c', .24, .77)
jade = surface('玄玉', '07171f', .255)
pearl = surface('月白', 'dae8ed', .235)
for stone in (jade, pearl):
    shader = stone.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Coat Weight'].default_value = .26
    shader.inputs['Coat Roughness'].default_value = .18
obsidian = grain(jade, (1, 2.3, 1.35), 2.9, .58)
shell = grain(pearl, (1, 7, 1.3), 1.7, .6)
# Pearl rims pick up more of the colour than the milky core.
tree = pearl.node_tree
facing = tree.nodes.new('ShaderNodeLayerWeight')
mix = tree.nodes.new('ShaderNodeMixRGB')
mix.inputs[2].default_value = (1.46, 1.36, 1.26, 1)
tree.links.new(facing.outputs['Facing'], mix.inputs[0])
tree.links.new(tree.nodes.get('Color Ramp').outputs[0], mix.inputs[1])
tree.links.new(mix.outputs[0], tree.nodes.get('Principled BSDF').inputs['Base Color'])


def block(position, dimensions, mat, radius=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=position)
    ob = bpy.context.object
    ob.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.data.materials.append(mat)
    if radius:
        bevel = ob.modifiers.new('倒角', 'BEVEL')
        bevel.width = radius
        bevel.segments = 5
        ob.modifiers.new('法线', 'WEIGHTED_NORMAL')
    return ob


block((1.1, 2.2, -.46), (7.54, 7.54, .36), lacquer, .09)
block((1.1, 2.2, -.407), (7.55, 7.55, .037), gold, .014)
block((1.1, 2.2, -.159), (7.43, 7.43, .318), timber, .067)
for offset, width, mat in [(.15, .039, gold), (.215, .019, ink)]:
    block((-2.615 + offset, 2.2, 0), (width, 7.43 - 2*offset, .012), mat)
    block((1.1, -1.515 + offset, 0), (7.43 - 2*offset, width, .012), mat)
for i in range(3):
    block((-1.1 + i*2.2, 2.2, 0), (.032, 6.78, .008), ink)
    block((1.1, i*2.2, 0), (6.78, .032, .008), ink)
boards = [ob for ob in scene.objects if ob.type == 'MESH']


def biconvex(position, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, location=position)
    ob = bpy.context.object
    # Same cross-section as the on-board stones, with a broad crown.
    for v in ob.data.vertices:
        r = math.hypot(v.co.x, v.co.y)
        if r:
            v.co.x *= r ** (2 / 2.24 - 1)
            v.co.y *= r ** (2 / 2.24 - 1)
        v.co.z = .414 * math.copysign(abs(v.co.z) ** (2 / 2.24), v.co.z)
    ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return ob


pair = [biconvex((-1.1, 0, .417), jade), biconvex((1.1, 0, .417), pearl)]


def render(name):
    scene.render.filepath = str(OUT / (name + '.png'))
    bpy.ops.render.render(write_still=True)
    return scene.render.filepath


rows = []
for i, (face, rim, dark, light, fleck) in enumerate(palette):
    lacquer.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (*color(rim), 1)
    shade(wood, [(t, tuple(c * factor for c in color(face))) for t, factor in
                 [(.2, .62), (.35, .82), (.42, 1.02), (.54, .91), (.72, 1.18)]])
    shade(obsidian, [(.29, tuple(c*.23 for c in color(dark))), (.56, color(dark)),
                     (.69 if i not in (4, 6) else .718, color(fleck))])
    shade(shell, [(.28, tuple(c*.73 for c in color(light))), (.70, color(light))])
    if proof:
        render('proof')
        break
    # Keep indirect light and contact shadows from the other layer.
    for ob in boards:
        ob.visible_camera = True
    for ob in pair:
        ob.visible_camera = False
    back = render('board-' + str(i))
    for ob in boards:
        ob.visible_camera = False
    for ob in pair:
        ob.visible_camera = True
    front = render('pair-' + str(i))
    row = str(OUT / ('row-' + str(i) + '.png'))
    subprocess.run(['magick', back, front, '+append', row], check=True)
    rows.append(row)

if rows:
    atlas = str(OUT / 'atlas.png')
    subprocess.run(['magick', *rows, '-append', atlas], check=True)
    subprocess.run(['cwebp', '-quiet', '-q', '82', '-alpha_q', '88', '-m', '6', '-resize', '768', '1792',
                    atlas, '-o', str(ROOT / 'wardrobe-art.webp')], check=True)
