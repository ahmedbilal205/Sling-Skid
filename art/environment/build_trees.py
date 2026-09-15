"""Build the original Sling Skid tree library in Blender. No downloaded art or textures.
Export: six meshes at origin, Z-up Blender -> Y-up glTF. Editable file uses a display layout.
Run with Blender --background --python art/environment/build_trees.py, or Blender MCP.
"""
import bpy, bmesh, math, random, json
from pathlib import Path
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[2]
project=ROOT/'art/environment/countryside-trees.blend'
if bpy.data.filepath and Path(bpy.data.filepath).resolve()!=project:
    raise RuntimeError('Open countryside-trees.blend or start a new Blender file before rebuilding the tree library.')
previous=bpy.data.scenes.get('Countryside Trees')
scene=bpy.data.scenes.new('Tree Build');bpy.context.window.scene=scene
if previous:
    # Rebuild only this generated scene; the car scene and original assets are separate.
    for obj in list(previous.objects):
        if len(obj.users_scene)==1:bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.scenes.remove(previous)
scene.name='Countryside Trees'
library=bpy.data.collections.new('Tree Library');scene.collection.children.link(library)
display=bpy.data.collections.new('Library Display');scene.collection.children.link(display)

material=bpy.data.materials.get('Tree_VertexPaint') or bpy.data.materials.new('Tree_VertexPaint')
material.use_nodes=True;material.use_backface_culling=True;material.node_tree.nodes.clear()
color_node=material.node_tree.nodes.new('ShaderNodeVertexColor');color_node.layer_name='Color'
shader=material.node_tree.nodes.new('ShaderNodeBsdfPrincipled');shader.inputs['Roughness'].default_value=.95
output=material.node_tree.nodes.new('ShaderNodeOutputMaterial')
material.node_tree.links.new(color_node.outputs['Color'],shader.inputs['Base Color'])
material.node_tree.links.new(shader.outputs['BSDF'],output.inputs['Surface'])

def linear(v):return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
def rgb(hex):return tuple(linear(int(hex[i:i+2],16)/255) for i in (1,3,5))
BARK=rgb('#82644a');BARK_LIGHT=rgb('#987956');BIRCH=rgb('#d9d9bb');NOTCH=rgb('#5b6250')
OAK=[rgb(c) for c in ['#617a3e','#6f8849','#7b914e','#536e3c']]
BIRCH_LEAVES=[rgb(c) for c in ['#849b51','#91a85b','#78934a']]
POPLAR=[rgb(c) for c in ['#667f43','#79914d','#708c47']]
PINE=[rgb(c) for c in ['#426b50','#517b57','#5c835c','#365e49']]
ORCHARD=[rgb(c) for c in ['#738845','#889d51','#667e40']]
FRUIT=rgb('#d4a74e')

rng=random.Random(77);parts=[]
def finish(obj,name,color,variation=.09):
    for col in list(obj.users_collection):col.objects.unlink(obj)
    library.objects.link(obj);obj.name=name
    bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    data=obj.data;data.materials.clear();data.materials.append(material)
    attr=data.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='CORNER')
    for f in data.polygons:
        # Quiet face variation reinforces the sculpted form without leaf textures/alpha overdraw.
        brightness=1+rng.uniform(-variation,variation)+max(0,f.normal.z)*.035
        for li in f.loop_indices:attr.data[li].color=(*[min(1,c*brightness) for c in color],1)
        f.use_smooth=False
    data.color_attributes.active_color=attr
    parts.append(obj)
    return obj

def branch(a,b,r0,r1,color=BARK,vertices=7):
    a,b=Vector(a),Vector(b);d=b-a
    bpy.ops.mesh.primitive_cone_add(vertices=vertices,radius1=r0,radius2=r1,depth=d.length,location=(a+b)*.5)
    obj=bpy.context.object;obj.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    return finish(obj,'Branch',color,.14)

def crown(location,scale,color,subdiv=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv+1,radius=1,location=location)
    obj=bpy.context.object
    # Gentle irregularity, a slightly flatter underside, and a distinct silhouette for each crown.
    for v in obj.data.vertices:
        v.co*=rng.uniform(.91,1.07)
        if v.co.z<-.45:v.co.z=-.45+(v.co.z+.45)*.65
    obj.scale=scale;obj.rotation_euler.z=rng.random()*math.tau
    return finish(obj,'Canopy',color,.08)

def roots(radius=.22,height=1.8,lean=(.12,-.08),color=BARK):
    branch((0,0,.02),(lean[0]*.4,lean[1]*.4,height*.5),radius*1.18,radius*.82,color)
    branch((lean[0]*.4,lean[1]*.4,height*.5),(*lean,height),radius*.82,radius*.54,color)
    for i in range(4):
        angle=i*math.tau/4+.35
        branch((math.cos(angle)*radius*2.1,math.sin(angle)*radius*2.1,.035),(0,0,.42),radius*.26,radius*.55,color,5)

def pine_tier(z,radius,height,color,phase):
    count=9;verts=[];rings=[(0,.85),(.13,1),(.47,.59),(1,.06)]
    for level,factor in rings:
        for j in range(count):
            a=j*math.tau/count+phase;rr=radius*factor*(1+.065*math.sin(j*2.7+phase))
            verts.append((math.cos(a)*rr,math.sin(a)*rr,z+height*level))
    faces=[tuple(range(count-1,-1,-1))]
    for k in range(len(rings)-1):
        for j in range(count):faces.append((k*count+j,k*count+(j+1)%count,(k+1)*count+(j+1)%count,(k+1)*count+j))
    faces.append(tuple((len(rings)-1)*count+j for j in range(count)))
    data=bpy.data.meshes.new('Needle tier');data.from_pydata(verts,[],faces);data.update()
    obj=bpy.data.objects.new('Pine tier',data);library.objects.link(obj)
    return finish(obj,'Pine tier',color,.075)

variants=[]
def build(name,label,index):
    global rng,parts
    rng=random.Random(7729+index*139);parts=[]
    if name=='Tree_Oak':
        roots(.28,2.0,(.17,-.12))
        centers=[(-1.05,-.35,3.0),(1.0,-.4,3.1),(-.6,.9,3.5),(.75,.85,3.5),(.05,-.1,4.0)]
        for i,c in enumerate(centers):
            branch((.12,-.08,1.45),c,.12,.045)
            crown(c,(1.35,1.25,1.18),OAK[i%len(OAK)])
    elif name=='Tree_Birch':
        roots(.14,3.6,(.18,.09),BIRCH)
        # Dark bark scars are colored trunk faces, not floating decals.
        for obj in parts:
            colors=obj.data.color_attributes.active_color
            for f in obj.data.polygons:
                if rng.random()<.16:
                    for li in f.loop_indices:colors.data[li].color=(*NOTCH,1)
        centers=[(-.55,0,3.15),(.65,.12,3.75),(-.38,.24,4.35),(.1,-.05,4.9)]
        for i,c in enumerate(centers):
            branch((.12,.04,2.3),c,.065,.023,BIRCH,5)
            crown(c,(.83,.74,1.0),BIRCH_LEAVES[i%3])
    elif name=='Tree_Poplar':
        roots(.19,3.5,(-.08,.06))
        for i,(x,y,z,sx,sy,sz) in enumerate([(-.1,0,2.55,.86,.82,1.35),(.1,.12,3.55,1.04,.86,1.5),(-.2,-.12,4.6,.88,.74,1.25),(.03,.04,5.5,.61,.59,.95)]):
            branch((-.05,.03,2),(x,y,z),.075,.025)
            crown((x,y,z),(sx,sy,sz),POPLAR[i%3])
    elif name=='Tree_Pine':
        roots(.21,5.2,(0,0),BARK_LIGHT)
        for i,(z,r,h) in enumerate([(1.1,1.8,1.7),(2.0,1.53,1.7),(2.9,1.17,1.6),(3.8,.82,1.5)]):
            pine_tier(z,r,h,PINE[i%4],i*.3)
        for i in range(4):
            a=i*math.pi*.5
            branch((0,0,1.35),(math.cos(a)*1.0,math.sin(a)*1.0,1.22),.065,.02,BARK_LIGHT,5)
    elif name=='Tree_YoungOak':
        roots(.17,1.3,(-.1,.12))
        centers=[(-.7,-.15,2.15),(.65,-.1,2.3),(.12,.6,2.75)]
        for i,c in enumerate(centers):
            branch((-.05,.05,.85),c,.10,.035)
            crown(c,(1.06,1.02,1.08),OAK[(i+1)%4])
    elif name=='Tree_Orchard':
        roots(.20,1.55,(.12,.10))
        centers=[(-.8,-.25,2.4),(.85,-.15,2.5),(.0,.75,2.75),(.05,-.15,3.15)]
        for i,c in enumerate(centers):
            branch((.08,.06,1.05),c,.095,.03)
            crown(c,(1.12,1.05,.96),ORCHARD[i%3])
        for i in range(8):
            a=i*math.tau/8;r=1.22+rng.random()*.1
            crown((math.cos(a)*r,math.sin(a)*r,2.5+rng.uniform(-.2,.35)),(.10,.10,.115),FRUIT,subdiv=0)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:obj.select_set(True)
    bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();tree=bpy.context.object
    tree.name=name;scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    tree.data.name=name+'_Geometry'
    # Triangulate in the source so budgets and shading are identical in each export.
    bm=bmesh.new();bm.from_mesh(tree.data);bmesh.ops.triangulate(bm,faces=list(bm.faces));bm.to_mesh(tree.data);bm.free()
    tree.data.update()
    # Joining repeated parts can create duplicate material slots. One primitive per tree.
    tree.data.materials.clear();tree.data.materials.append(material)
    for f in tree.data.polygons:f.material_index=0
    for uv in list(tree.data.uv_layers):tree.data.uv_layers.remove(uv)
    radius=max(math.hypot(v.co.x,v.co.y) for v in tree.data.vertices)
    height=max(v.co.z for v in tree.data.vertices)
    tree['species']=label;tree['canopyRadius']=round(radius,3);tree['height']=round(height,3)
    tree['triangles']=len(tree.data.polygons)
    variants.append(tree)

names=[('Tree_Oak','Meadow oak'),('Tree_Birch','Silver birch'),('Tree_Poplar','Lombardy poplar'),('Tree_Pine','Scots pine'),('Tree_YoungOak','Young oak'),('Tree_Orchard','Orchard tree')]
for i,(name,label) in enumerate(names):build(name,label,i)
model=ROOT/'assets/models/countryside_trees.glb'
bpy.ops.object.select_all(action='DESELECT')
for obj in variants:obj.select_set(True)
bpy.context.view_layer.objects.active=variants[0]
bpy.ops.export_scene.gltf(filepath=str(model),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False,export_materials='EXPORT')

# Readable model-library layout, excluded from the game export.
label_mat=bpy.data.materials.new('Tree Labels');label_mat.diffuse_color=(.11,.17,.12,1)
for i,obj in enumerate(variants):
    x=(i%3-1)*6.8;y=(i//3)*8
    obj.location=(x,y,0)
    bpy.ops.object.text_add(location=(x,y-2.6,.015),rotation=(0,0,0))
    text=bpy.context.object;text.name=obj['species']+' Label';text.data.body=obj['species'];text.data.align_x='CENTER';text.data.size=.38
    for col in list(text.users_collection):col.objects.unlink(text)
    display.objects.link(text);text.data.materials.append(label_mat)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            s=area.spaces.active;s.shading.type='MATERIAL';s.overlay.show_overlays=False
            s.region_3d.view_rotation=Vector((8,-15,14)).to_track_quat('Z','Y')
            s.region_3d.view_distance=25;s.region_3d.view_location=Vector((0,3.7,2))
scene.world=bpy.data.worlds.new('Tree Studio');scene.world.color=(.18,.2,.16)
# Save a normal editable project with its viewport, rather than a library-only blend.
bpy.ops.wm.save_as_mainfile(filepath=str(project),compress=True)
print(json.dumps({'glb_bytes':model.stat().st_size,'variants':[{'name':o.name,'radius':o['canopyRadius'],'height':o['height'],'triangles':o['triangles']} for o in variants]}))
