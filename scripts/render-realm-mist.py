"""Bake a reusable ribbon of valley fog with Blender 5 and cwebp.

From the repository root run
blender -b --factory-startup --python-exit-code 1 -P scripts/render-realm-mist.py
"""
from math import sin, cos, exp, pi
from pathlib import Path
from random import Random
import subprocess
import tempfile

import bpy
from mathutils import noise


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.transparent_max_bounces = 32
scene.cycles.use_denoising = False
scene.render.resolution_x = 864
scene.render.resolution_y = 144
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'Standard'
bpy.ops.object.camera_add(location=(0, 0, 10))
camera = scene.camera = bpy.context.object
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 12

# Keep the silhouette in the alpha channel. The game can light the same
# translucent veil in cold moonlight, reflected gold or spray from the falls.
mat = bpy.data.materials.new('Watercolour')
mat.use_nodes = True
nodes = mat.node_tree.nodes
nodes.clear()
ink = nodes.new('ShaderNodeAttribute')
ink.attribute_name = 'density'
mix = nodes.new('ShaderNodeMixShader')
link = mat.node_tree.links.new
link(ink.outputs['Fac'], mix.inputs[0])
link(nodes.new('ShaderNodeBsdfTransparent').outputs[0], mix.inputs[1])
link(nodes.new('ShaderNodeEmission').outputs[0], mix.inputs[2])
link(mix.outputs[0], nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])

rng = Random(71)
vertices, faces, density = [], [], []


def wisp(cx, cy, length, height, twist, depth, opacity):
    """Backlit sheet of fog rolling up at the windward end."""
    n, m = 380, 54
    phase = rng.uniform(-pi, pi)
    for i in range(n + 1):
        u = i / n
        swell = sin(pi * u)
        flow = (u - .5) * length
        for j in range(m + 1):
            v = j / m
            # Warp one end up into a loose scroll while the tail tapers.
            theta = twist * pi * exp(-11 * (1 - u))
            radius = height * ((v - .5) * swell + .39)
            x = flow - radius * sin(theta)
            y = cy + radius * cos(theta) - .39 * height
            y += .07 * sin(2 * flow + phase) + .04 * cos(3.1 * flow)
            z = depth + height * swell * sin(v * pi) * .1
            curl = noise.fractal((.88 * x, 2.5 * y, z), .72, 2, 5)
            x += .17 * curl
            x += cx
            y += .09 * curl
            # Feathery core with a broken silver lining along the top edge.
            ridge = exp(-((v - .92) / .035) ** 2)
            band = (.6 + .4 * cos(39 * v + .5 * curl)) * sin(pi * v)
            a = .47 * band + ridge * (.55 + .42 * sin(x * 5 + phase))
            a *= opacity * swell ** .8 * (1 + .55 * curl)
            vertices.append((x, y, z))
            density.append(max(0, min(1, a)))
            if i and j:
                k = len(vertices) - 1
                faces.append((k - m - 2, k - 1, k, k - m - 1))


for layer in range(3):
    for idx in range(4):
        wisp((idx - 1.5) * 2.6 + rng.uniform(-.9, .9),
             rng.uniform(-.32, .24), rng.uniform(3, 6),
             rng.uniform(.33, .82), rng.uniform(1.4, 2.4), layer + idx / 5,
             .68 if layer == 2 else .48)

mesh = bpy.data.meshes.new('Valley fog')
mesh.from_pydata(vertices, [], faces)
mesh.attributes.new('density', 'FLOAT', 'POINT').data.foreach_set('value', density)
mesh.materials.append(mat)
scene.collection.objects.link(bpy.data.objects.new('Mist', mesh))
output = Path(__file__).resolve().parent.parent / 'realm-mist.webp'
with tempfile.TemporaryDirectory() as temp:
    scene.render.filepath = str(Path(temp) / 'fog.png')
    bpy.ops.render.render(write_still=True)
    subprocess.run(['cwebp', '-quiet', '-m', '6', '-q', '60', '-alpha_q', '45',
                    scene.render.filepath, '-o', str(output)], check=True)
