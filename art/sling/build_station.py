"""Original compact sling winch. Blender Z up/-Y front -> glTF Y up/+Z front.
Run in sling-station.blend or a new file. Export meshes at identity before display layout.
"""
import bpy, bmesh, math, random, json
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[2]; PROJECT=ROOT/'art/sling/sling-station.blend'
if bpy.data.filepath and Path(bpy.data.filepath).resolve()!=PROJECT:
    raise RuntimeError('Open sling-station.blend before rebuilding the station.')
old=bpy.data.scenes.get('Sling Station');scene=bpy.data.scenes.new('Station Build');bpy.context.window.scene=scene
if old:
    for obj in list(old.objects):
        if len(obj.users_scene)==1:
            data=obj.data;bpy.data.objects.remove(obj,do_unlink=True)
            if isinstance(data,bpy.types.Mesh) and data.users==0:bpy.data.meshes.remove(data)
    bpy.data.scenes.remove(old)
scene.name='Sling Station'
collection=bpy.data.collections.new('Sling Hardware');scene.collection.children.link(collection)
mat=bpy.data.materials.get('Sling_VertexPaint') or bpy.data.materials.new('Sling_VertexPaint')
mat.use_nodes=True;mat.use_backface_culling=True;mat.node_tree.nodes.clear()
color=mat.node_tree.nodes.new('ShaderNodeVertexColor');color.layer_name='Color'
shader=mat.node_tree.nodes.new('ShaderNodeBsdfPrincipled');shader.inputs['Roughness'].default_value=.65
out=mat.node_tree.nodes.new('ShaderNodeOutputMaterial');mat.node_tree.links.new(color.outputs['Color'],shader.inputs['Base Color']);mat.node_tree.links.new(shader.outputs['BSDF'],out.inputs['Surface'])
def rgb(hex):
    def linear(c):return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4
    return tuple(linear(int(hex[i:i+2],16)/255) for i in (1,3,5))
STONE=rgb('#b8b397');EDGE=rgb('#dbccb0');TEAL=rgb('#365650');DARK=rgb('#233a38');ORANGE=rgb('#d78c45');CREAM=rgb('#eee2bc');STEEL=rgb('#9eaaa0');RUBBER=rgb('#30403b')
parts=[];rng=random.Random(2098)
def finish(obj,name,color):
    for c in list(obj.users_collection):c.objects.unlink(obj)
    collection.objects.link(obj);obj.name=name;bpy.context.view_layer.objects.active=obj
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    obj.data.materials.clear();obj.data.materials.append(mat)
    attr=obj.data.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='CORNER')
    for face in obj.data.polygons:
        shade=1+rng.uniform(-.025,.025)
        for li in face.loop_indices:attr.data[li].color=(*[min(1,c*shade) for c in color],1)
    obj.data.color_attributes.active_color=attr;parts.append(obj);return obj

def box(name,xyz,size,color,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=xyz);obj=bpy.context.object;obj.scale=size;obj.rotation_euler=rot
    return finish(obj,name,color)
def cyl(name,xyz,r0,r1,depth,color,n=16,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cone_add(vertices=n,radius1=r0,radius2=r1,depth=depth,location=xyz)
    obj=bpy.context.object;obj.rotation_euler=rot;return finish(obj,name,color)
def torus(name,xyz,r,tube,color,rot=(0,0,0),n=16,m=6):
    bpy.ops.mesh.primitive_torus_add(major_segments=n,minor_segments=m,location=xyz,rotation=rot,major_radius=r,minor_radius=tube)
    return finish(bpy.context.object,name,color)
def join(name):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:obj.select_set(True)
    bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();obj=bpy.context.object
    scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR');bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    obj.name=name;obj.data.name=name+'_Geometry'
    bm=bmesh.new();bm.from_mesh(obj.data);bmesh.ops.triangulate(bm,faces=list(bm.faces));bm.to_mesh(obj.data);bm.free()
    obj.data.materials.clear();obj.data.materials.append(mat)
    for f in obj.data.polygons:f.material_index=0
    for uv in list(obj.data.uv_layers):obj.data.uv_layers.remove(uv)
    obj['triangles']=len(obj.data.polygons);return obj

# Wide, planted foundation and a tapered cast-metal pedestal.
cyl('Beveled concrete pad',(0,0,.16),1.38,1.30,.30,STONE,12)
cyl('Painted base rim',(0,0,.315),1.26,1.23,.09,EDGE,12)
cyl('Rubber plinth',(0,0,.39),.84,.78,.12,RUBBER,12)
cyl('Winch pedestal',(0,0,.79),.62,.44,.78,TEAL,12)
cyl('Lower collar',(0,0,.47),.67,.67,.11,DARK,12)
cyl('Safety band',(0,0,.82),.55,.50,.17,ORANGE,12)
cyl('Upper bearing',(0,0,1.17),.50,.50,.18,STEEL,12)
for i in range(4):
    a=math.pi/4+i*math.pi/2;x=math.cos(a)*.98;y=math.sin(a)*.98
    box('Foot plate',(x,y,.355),(.34,.34,.08),DARK,(0,0,a))
    cyl('Anchor bolt',(x,y,.42),.085,.085,.09,STEEL,6)
    box('Pedestal rib',(math.cos(a)*.48,math.sin(a)*.48,.64),(.14,.14,.49),TEAL,(0,.28,a))
for i in range(8):
    a=i*math.tau/8
    box('Pad hazard mark',(math.sin(a)*1.12,math.cos(a)*1.12,.365),(.10,.25,.016),ORANGE if i%2 else DARK,(0,0,-a))
base=join('Anchor_Base');parts=[]
# Swiveling spool: dark winding barrel, robust flanges and a protected docking eye.
cyl('Lower spool flange',(0,0,1.31),.83,.83,.16,DARK,16)
cyl('Cable drum',(0,0,1.53),.64,.64,.32,TEAL,16)
for z in [1.41,1.49,1.57,1.65]:torus('Wound cable',(0,0,z),.65,.032,ORANGE,n=20,m=4)
cyl('Top flange bevel',(0,0,1.77),.82,.88,.17,ORANGE,16)
cyl('Top enamel plate',(0,0,1.885),.88,.82,.07,CREAM,16)
cyl('Gauge recess',(0,0,1.932),.77,.77,.035,DARK,24)
cyl('Top hub',(0,0,1.97),.33,.33,.09,TEAL,12)
cyl('Hexagonal spindle',(0,0,2.045),.16,.16,.11,STEEL,6)
for a in [math.pi/4,3*math.pi/4,5*math.pi/4,7*math.pi/4]:
    cyl('Flange screw',(math.sin(a)*.81,math.cos(a)*.81,1.927),.043,.043,.03,STEEL,6)
box('Eye mounting shoe',(0,-.65,1.53),(.44,.33,.35),DARK)
box('Eye mounting face',(0,-.83,1.55),(.39,.08,.34),STEEL)
torus('Docking eye',(0,-.965,1.63),.19,.061,STEEL,(math.pi/2,0,0),16,6)
head=join('Anchor_Head');head['socket']=[0,1.63,1.025];parts=[]
# Small traveling grapple clasp, +Z-forward in the game. The rope enters its tail.
cyl('Clasp barrel',(0,.14,0),.115,.115,.32,DARK,10,(math.pi/2,0,0))
cyl('Clasp collar',(0,-.015,0),.145,.145,.08,STEEL,10,(math.pi/2,0,0))
cyl('Gold cable ferrule',(0,.315,0),.078,.095,.075,ORANGE,10,(math.pi/2,0,0))
for side in [-1,1]:
    box('Clasp jaw',(side*.12,-.11,0),(.065,.22,.10),STEEL,(0,0,-side*.12))
    box('Hook lip',(side*.084,-.222,0),(.10,.065,.10),STEEL)
clasp=join('Grapple_Clasp')
asset=ROOT/'assets/models/sling_station.glb'
bpy.ops.object.select_all(action='DESELECT')
for obj in [base,head,clasp]:obj.select_set(True)
bpy.context.view_layer.objects.active=base
bpy.ops.export_scene.gltf(filepath=str(asset),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
clasp.location=(2.3,0,.6);clasp.scale=(2,2,2)
# The dynamic segmented gauge is a runtime mesh. Include its rest appearance in
# the Blender display collection only so it is visible while editing the hardware.
parts=[]
for i in range(8):
    a=i*math.tau/8
    box('Gauge display segment',(math.sin(a)*.60,math.cos(a)*.60,1.962),(.16,.20,.024),ORANGE if i<5 else TEAL,(0,0,-a))
display=bpy.data.collections.new('Station Display');scene.collection.children.link(display)
for obj in parts:
    for c in list(obj.users_collection):c.objects.unlink(obj)
    display.objects.link(obj)
scene.world=bpy.data.worlds.new('Station Studio');scene.world.color=(.17,.22,.18)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            s=area.spaces.active;s.shading.type='MATERIAL';s.overlay.show_overlays=False
            s.region_3d.view_rotation=Vector((5,-9,8)).to_track_quat('Z','Y');s.region_3d.view_distance=7.4;s.region_3d.view_location=Vector((.4,0,1))
bpy.ops.wm.save_as_mainfile(filepath=str(PROJECT),compress=True)
print(json.dumps({'bytes':asset.stat().st_size,'parts':[{'name':o.name,'triangles':o['triangles']} for o in [base,head,clasp]]}))
