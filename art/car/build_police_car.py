"""Run inside Blender (or through Blender MCP) with the original police_car mesh loaded.
Creates an articulated derivative without changing the source object. Blender: Z up, -Y forward.
The exported GLB uses game axes: Y up, +Z forward. No armature or baked driving animation.
"""
import bpy, bmesh, json, math
from pathlib import Path
from collections import defaultdict
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
SOURCE = bpy.data.objects.get('police_car')
assert SOURCE and SOURCE.type == 'MESH', 'Open the original police_car first.'
mesh = SOURCE.data
# Recover connected parts across coincident UV/normal seams without welding the original.
parent = list(range(len(mesh.vertices)))
def find(i):
    while parent[i] != i:
        parent[i] = parent[parent[i]]
        i = parent[i]
    return i
def join(a,b):
    a,b=find(a),find(b)
    if a!=b: parent[a]=b
positions={}
for v in mesh.vertices:
    key=tuple(round(c,4) for c in v.co)
    if key in positions: join(v.index,positions[key])
    else: positions[key]=v.index
for face in mesh.polygons:
    for vi in face.vertices: join(face.vertices[0],vi)
parts=defaultdict(list)
for face in mesh.polygons: parts[find(face.vertices[0])].append(face.index)
def bounds(faces):
    points=[mesh.vertices[vi].co for fi in faces for vi in mesh.polygons[fi].vertices]
    return Vector([min(v[k] for v in points) for k in range(3)]), Vector([max(v[k] for v in points) for k in range(3)])
wheel_parts=[faces for faces in parts.values() if len(faces)>400 and bounds(faces)[1].y<0.6]
assert len(wheel_parts)==4
centers=[(bounds(f)[0]+bounds(f)[1])*0.5 for f in wheel_parts]
axle_mid=(max(c.x for c in centers)+min(c.x for c in centers))*0.5
side_mid=(max(c.z for c in centers)+min(c.z for c in centers))*0.5
long_scale=2.04/(max(c.x for c in centers)-min(c.x for c in centers))
side_scale=1.44/(max(c.z for c in centers)-min(c.z for c in centers))
height_scale=0.75
ground=min(v.co.y for v in mesh.vertices)
def position(co):
    return Vector((-(co.z-side_mid)*side_scale, -(co.x-axle_mid)*long_scale, (co.y-ground)*height_scale))

old=bpy.data.collections.get('SlingSkid Car')
if old:
    for obj in list(old.objects): bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.collections.remove(old)
collection=bpy.data.collections.new('SlingSkid Car'); bpy.context.scene.collection.children.link(collection)
image=bpy.data.images.load(str(ROOT/'assets/models/police_car.texture.jpg'),check_existing=True)
image.pack()
def material(name,color,roughness=0.45,metallic=0.0,atlas=False,emission=0.0):
    mat=bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes=True;mat.use_backface_culling=True;mat.node_tree.nodes.clear()
    shader=mat.node_tree.nodes.new('ShaderNodeBsdfPrincipled');out=mat.node_tree.nodes.new('ShaderNodeOutputMaterial')
    mat.node_tree.links.new(shader.outputs['BSDF'],out.inputs['Surface'])
    shader.inputs['Base Color'].default_value=(*color,1)
    shader.inputs['Roughness'].default_value=roughness;shader.inputs['Metallic'].default_value=metallic
    shader.inputs['Emission Color'].default_value=(*color,1);shader.inputs['Emission Strength'].default_value=emission
    mat.diffuse_color=(*color,1)
    if atlas:
        tex=mat.node_tree.nodes.new('ShaderNodeTexImage');tex.image=image
        mat.node_tree.links.new(tex.outputs['Color'],shader.inputs['Base Color'])
        if emission:mat.node_tree.links.new(tex.outputs['Color'],shader.inputs['Emission Color'])
    return mat
paint=material('Police_Livery',(1,1,1),0.4,0.08,True)
glass=material('Smoked_Glass',(0.045,0.105,0.15),0.22,0.32)
trim=material('Graphite_Trim',(0.035,0.045,0.051),0.48,0.24)
alloy=material('Brushed_Alloy',(0.4,0.46,0.48),0.28,0.7)
wheels_mat=material('Original_Wheels',(1,1,1),0.58,0.12,True)
red=material('Beacon_Red',(0.72,0.027,0.018),0.28,0.15,emission=1.2)
blue=material('Beacon_Blue',(0.025,0.26,0.85),0.28,0.15,emission=1.2)
headlights=material('Headlights',(1,1,1),0.26,0.05,atlas=True,emission=0.4)
taillights=material('Taillights',(1,1,1),0.28,0.05,atlas=True,emission=0.3)
gold=material('Tow_Brass',(0.73,0.43,0.1),0.33,0.65)

def empty(name,location=(0,0,0),owner=None):
    obj=bpy.data.objects.new(name,None);collection.objects.link(obj);obj.parent=owner;obj.location=location
    obj.empty_display_size=0.1
    return obj
root=empty('PoliceCar');root['source']='Original police_car mesh, preserved in police-car-original.blend'
root['forward']='+Z (glTF)';root['wheelRadius']=0.278;root['wheelHalfTrack']=0.72;root['wheelHalfBase']=1.02
body=empty('BodyPivot',(0,0,0.3),root)

def part(name,faces,owner,origin,transform=position,mat=paint,face_materials=None):
    data=mesh.copy();data.name=name+'_Geometry';data.materials.clear()
    materials=face_materials[0] if face_materials else [mat]
    for m in materials:data.materials.append(m)
    for f in data.polygons: f.material_index=face_materials[1].get(f.index,0) if face_materials else 0
    for attr in list(data.color_attributes):data.color_attributes.remove(attr)
    bm=bmesh.new();bm.from_mesh(data);bm.faces.ensure_lookup_table()
    keep=set(faces);bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.index not in keep],context='FACES')
    for v in bm.verts:v.co=transform(v.co)-origin
    bm.to_mesh(data);bm.free();data.update()
    obj=bpy.data.objects.new(name,data);collection.objects.link(obj);obj.parent=owner
    return obj

wheel_faces=set()
for faces,c in zip(wheel_parts,centers):
    front=c.x>axle_mid;left=c.z>side_mid;label=('F' if front else 'R')+('L' if left else 'R')
    pivot=position(c);pivot.x=-0.72 if left else 0.72;pivot.y=-1.02 if front else 1.02
    steer=empty('Steer_'+label,pivot,root);spin=empty('Wheel_'+label,(0,0,0),steer)
    # Keep the tire round while normalizing axle/contact positions to the existing physics.
    def wheel_position(co,center=c,p=pivot):
        d=co-center
        return p+Vector((-d.z*side_scale,-d.x*height_scale,d.y*height_scale))
    part('Tire_'+label,faces,spin,pivot,wheel_position,wheels_mat)
    wheel_faces.update(faces)

bar_faces=[]
for faces in parts.values():
    lo,hi=bounds(faces)
    if lo.y>1.35:bar_faces.extend(faces)
assert bar_faces
# Bisect crossing triangles so the red/blue join is straight, not a zigzag of face colors.
for name, mat, low, high in [('Lightbar_Red', red, None, -0.055),
                             ('Lightbar_Blue', blue, 0.055, None),
                             ('Lightbar_Base', trim, -0.055, 0.055)]:
    obj=part(name,bar_faces,body,Vector((0,0,0.3)),mat=mat)
    bm=bmesh.new();bm.from_mesh(obj.data)
    for x,clear_outer in [(low,False),(high,True)]:
        if x is None:continue
        result=bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
            dist=0.00001,plane_co=(x,0,0),plane_no=(1,0,0),
            clear_inner=not clear_outer,clear_outer=clear_outer)
        boundary=[e for e in result['geom_cut'] if isinstance(e,bmesh.types.BMEdge) and e.is_boundary]
        if boundary:bmesh.ops.holes_fill(bm,edges=boundary,sides=0)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(obj.data);bm.free();obj.data.update()

body_faces=[p.index for p in mesh.polygons if p.index not in wheel_faces and p.index not in set(bar_faces)]
uvs=mesh.uv_layers.active.data
image_width,image_height=image.size
assignments={}
for fi in body_faces:
    face=mesh.polygons[fi];co=face.center
    u=sum(uvs[li].uv.x for li in face.loop_indices)/len(face.loop_indices)
    v=sum(uvs[li].uv.y for li in face.loop_indices)/len(face.loop_indices)
    pixel=(int(v*(image_height-1))*image_width+int(u*(image_width-1)))*4
    c=image.pixels[pixel:pixel+3]
    # Separate only window surfaces, leaving white pillars and original livery/UVs intact.
    if co.y>0.7 and abs(face.normal.y)<0.92 and c[2]>.2 and c[2]>c[0]*1.2 and c[2]>c[1]*1.1:assignments[fi]=1
bodywork=part('Bodywork',body_faces,body,Vector((0,0,0.3)),face_materials=([paint,glass],assignments))

def integrate_lamps(bodywork, headlights, taillights, image):
    """Illuminate the original contoured lamp faces; no overlays or detached boxes.
    Coordinates are mesh-local Blender axes, relative to the 0.3-high body pivot.
    UV samples preserve the existing lens ribs, amber corners, and reverse-light strip.
    """
    data=bodywork.data;uvs=data.uv_layers.active.data;width,height=image.size
    slots=[]
    for mat in [headlights,taillights]:
        if mat.name not in data.materials:data.materials.append(mat)
        slots.append(data.materials.find(mat.name))
    counts=[0,0]
    for face in data.polygons:
        co=face.center
        front=co.y < -1.25 and abs(co.x) > 0.25 and 0.24 < co.z < 0.37
        rear=co.y > 1.65 and abs(co.x) > 0.45 and 0.28 < co.z < 0.49
        if not (front or rear):continue
        u=sum(uvs[li].uv.x for li in face.loop_indices)/len(face.loop_indices)
        v=sum(uvs[li].uv.y for li in face.loop_indices)/len(face.loop_indices)
        pixel=(int(v*(height-1))*width+int(u*(width-1)))*4
        c=image.pixels[pixel:pixel+3]
        if max(c)<0.3:continue  # Keep the dark seals and surrounding bodywork opaque.
        index=0 if front else 1
        face.material_index=slots[index];counts[index]+=1
    assert min(counts)>=20, 'Original lamp surfaces were not found; inspect the body/UVs.'
    bodywork['integratedHeadlampFaces']=counts[0]
    bodywork['integratedTaillampFaces']=counts[1]
    return counts

integrate_lamps(bodywork,headlights,taillights,image)

# Small geometric refinements remain cheap and legible at the game's camera distance.
def attach(obj,name,mat,owner=body):
    for col in list(obj.users_collection):col.objects.unlink(obj)
    collection.objects.link(obj);obj.name=name
    if owner==body:obj.location.z-=0.3
    obj.parent=owner;obj.data.materials.append(mat)
    return obj

def box(name,loc,scale,mat,bevel=0.012):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc);obj=bpy.context.object;obj.scale=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        mod=obj.modifiers.new('Soft edges','BEVEL');mod.width=bevel;mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return attach(obj,name,mat)
# A discreet rear tow fixture sits just above the original trunk surface.
hit,point,_,_=bodywork.ray_cast(Vector((0,1.38,3)),Vector((0,0,-1)))
assert hit, 'Rear tow attachment must sit on the trunk.'
trunk_top=point.z+body.location.z
box('RearTowBase',(0,1.38,trunk_top+0.04),(0.24,0.2,0.07),trim)
bpy.ops.mesh.primitive_torus_add(major_radius=0.073,minor_radius=0.017,major_segments=16,minor_segments=6,location=(0,1.38,trunk_top+0.082))
attach(bpy.context.object,'TetherRing',gold)
empty('TetherSocket',(0,1.38,trunk_top+0.082-0.3),body)
bpy.ops.mesh.primitive_cone_add(vertices=8,radius1=0.012,radius2=0.005,depth=0.29,location=(0.48,0.33,1.25))
antenna=attach(bpy.context.object,'Antenna',trim);antenna.rotation_euler.x=-0.15
# Aerial identification on the roof, behind the lightbar.
bpy.ops.object.text_add(location=(0,0.61,1.184),rotation=(0,0,math.pi))
label=bpy.context.object;label.data.body='07';label.data.align_x='CENTER';label.data.align_y='CENTER';label.data.size=0.26;label.data.extrude=0.0008;label.data.resolution_u=2
bpy.ops.object.convert(target='MESH');attach(bpy.context.object,'Roof_07',trim)

SOURCE.hide_set(True);SOURCE.hide_render=True
bpy.ops.object.select_all(action='DESELECT')
for obj in collection.objects:obj.select_set(True)
bpy.context.view_layer.objects.active=root
bpy.context.view_layer.update()
# Useful open-file viewport; studio fixtures are deliberately not exported.
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.shading.type='MATERIAL'
            area.spaces.active.region_3d.view_distance=6.3
            area.spaces.active.region_3d.view_location=Vector((0,0,0.6))
model=ROOT/'assets/models/police_car.rigged.glb'
bpy.ops.export_scene.gltf(filepath=str(model),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False,export_materials='EXPORT',export_image_format='AUTO')
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/car/police-car-rigged.blend'),compress=True)
report={'source_vertices':len(mesh.vertices),'source_triangles':len(mesh.polygons),'meshes':len([o for o in collection.objects if o.type=='MESH']),'triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in collection.objects if o.type=='MESH'),'wheel_centers':{o.name:list(o.location) for o in collection.objects if o.name.startswith('Steer_')},'glb_bytes':model.stat().st_size,'window_faces':len(assignments)}
print(json.dumps(report))
