"""Render the launcher and splash artwork from the shipped police car in Blender."""
from math import cos, sin
from pathlib import Path
import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[2]
out = root / "assets/images"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root/"assets/models/police_car.rigged.glb"))
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.world = bpy.data.worlds.new('Daylight')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.65,.72,.81,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = .7

def material(name, rgb):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color=(*rgb,1)
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value=(*rgb,1)
    return mat

def cord(name, points, width, mat):
    curve = bpy.data.curves.new(name,'CURVE')
    curve.dimensions='3D'
    curve.bevel_resolution=3
    curve.bevel_depth=width
    line=curve.splines.new('POLY')
    line.points.add(len(points)-1)
    for p,pt in zip(line.points,points): p.co=(*pt,1)
    obj=bpy.data.objects.new(name,curve)
    scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj

# The loaded sling leaves a bright sweep behind the car. Keep this legible at launcher size.
gold=material('Charge amber',(.96,.38,.055))
cord('Tow cable',[(.05-1.48*(i/30)**2,1.48+1.70*(i/30)-.36*(i/30)**2,.88-.37*(i/30)) for i in range(31)],.077,gold)
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.03))
floor=bpy.context.object
floor.data.materials.append(material('Paddock green',(.056,.15,.095)))
tracks=[]
for x in [-.66,.66]:
    tracks.append(cord('Tire arc',[(x-3.8+3.8*cos(i/26*.96),1.03+3.8*sin(i/26*.96),.003) for i in range(27)],.079,material('Tire rubber',(.036,.085,.055))))
bpy.ops.object.camera_add(location=(6,-7,8.5))
camera=bpy.context.object
target=Vector((-.22,.39,.4))
camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
camera.data.type='ORTHO'
scene.camera=camera
for loc,energy,size in [((3,-5,8),750,6),((-4,3,5),420,5)]:
    bpy.ops.object.light_add(type='AREA',location=loc)
    lamp=bpy.context.object
    lamp.data.energy=energy
    lamp.data.shape='DISK'
    lamp.data.size=size
    lamp.rotation_euler=(-lamp.location).to_track_quat('-Z','Y').to_euler()

def render(name, size, scale, transparent):
    camera.data.ortho_scale=scale
    scene.render.resolution_percentage=100
    scene.render.resolution_x=scene.render.resolution_y=size
    scene.render.film_transparent=transparent
    scene.render.image_settings.color_mode='RGBA' if transparent else 'RGB'
    scene.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)

render('icon',1024,5.6,False)
render('favicon',64,5.3,False)
floor.hide_render=True
for o in tracks: o.hide_render=True
render('splash-icon',512,5.7,True)
render('android-icon-foreground',512,8.1,True)
white=bpy.data.materials.new('Silhouette')
white.use_nodes=True
nodes=white.node_tree.nodes
emission=nodes.new('ShaderNodeEmission')
white.node_tree.links.new(emission.outputs[0], nodes['Material Output'].inputs['Surface'])
scene.view_layers[0].material_override=white
render('android-icon-monochrome',512,8.1,True)
