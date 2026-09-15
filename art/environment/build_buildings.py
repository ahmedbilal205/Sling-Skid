"""Build Sling Skid's original countryside buildings in Blender 5.1.
Run from countryside-buildings.blend or a new file. Export before display layout.
Blender Z up / -Y fronts -> glTF Y up / +Z fronts. No external art or textures.
"""
import bpy, bmesh, math, random, json
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
PROJECT = ROOT / 'art/environment/countryside-buildings.blend'
if bpy.data.filepath and Path(bpy.data.filepath).resolve() != PROJECT:
    raise RuntimeError('Open countryside-buildings.blend or a new file before rebuilding buildings.')
previous = bpy.data.scenes.get('Countryside Buildings')
scene = bpy.data.scenes.new('Building Build'); bpy.context.window.scene = scene
if previous:
    for obj in list(previous.objects):
        if len(obj.users_scene) == 1:
            data = obj.data; bpy.data.objects.remove(obj, do_unlink=True)
            if isinstance(data, bpy.types.Mesh) and data.users == 0: bpy.data.meshes.remove(data)
    bpy.data.scenes.remove(previous)
scene.name = 'Countryside Buildings'
collection = bpy.data.collections.new('Building Library'); scene.collection.children.link(collection)
display = bpy.data.collections.new('Library Display'); scene.collection.children.link(display)
mat = bpy.data.materials.get('Building_VertexPaint') or bpy.data.materials.new('Building_VertexPaint')
mat.use_nodes = True; mat.use_backface_culling = True; mat.node_tree.nodes.clear()
vcol = mat.node_tree.nodes.new('ShaderNodeVertexColor'); vcol.layer_name = 'Color'
bsdf = mat.node_tree.nodes.new('ShaderNodeBsdfPrincipled'); bsdf.inputs['Roughness'].default_value = .88
out = mat.node_tree.nodes.new('ShaderNodeOutputMaterial')
mat.node_tree.links.new(vcol.outputs['Color'], bsdf.inputs['Base Color'])
mat.node_tree.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

def rgb(value):
    def linear(x): return x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4
    return tuple(linear(int(value[i:i+2],16)/255) for i in (1,3,5))
CREAM=rgb('#e6d8b2'); TRIM=rgb('#f1e4c3'); STONE=rgb('#a9ad98'); DARK_STONE=rgb('#858c7c')
TERRACOTTA=rgb('#b86c4e'); ROOF_DARK=rgb('#6b7776'); ROOF_LIGHT=rgb('#81918b')
WOOD=rgb('#8e6d4a'); WOOD_LIGHT=rgb('#b29767'); DOOR=rgb('#5c7164'); GLASS=rgb('#405f65')
RED=rgb('#a75542'); RED_DARK=rgb('#8b473a'); SAGE=rgb('#a6b28c'); BLUE=rgb('#688787')
SOIL=rgb('#756143'); LEAVES=rgb('#6d884d'); GOLD=rgb('#d1ae63'); DARK=rgb('#46544e')
parts=[]; rng=random.Random(1882)

def finish(obj, name, color, variation=.025):
    for c in list(obj.users_collection): c.objects.unlink(obj)
    collection.objects.link(obj); obj.name=name
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.clear(); obj.data.materials.append(mat)
    attr=obj.data.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='CORNER')
    for face in obj.data.polygons:
        value=1+rng.uniform(-variation,variation)
        for i in face.loop_indices: attr.data[i].color=(*[min(1,c*value) for c in color],1)
        face.use_smooth=False
    obj.data.color_attributes.active_color=attr
    parts.append(obj); return obj

def box(name, center, size, color, rotation=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj=bpy.context.object; obj.scale=size; obj.rotation_euler=rotation
    return finish(obj,name,color)

def mesh(name, vertices, faces, color):
    data=bpy.data.meshes.new(name); data.from_pydata(vertices,[],faces); data.update()
    obj=bpy.data.objects.new(name,data); collection.objects.link(obj)
    return finish(obj,name,color)

def cylinder(name, center, radius, depth, color, vertices=10, top=None):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices,radius1=radius,radius2=radius if top is None else top,depth=depth,location=center)
    return finish(bpy.context.object,name,color)

def beam(name, a, b, width, color, thickness=None):
    a,b=Vector(a),Vector(b); d=b-a
    return box(name,(a+b)*.5,(width,thickness or width,d.length),color,d.to_track_quat('Z','Y').to_euler())

def house(name,x,y,w,d,eaves,rise,color,roof):
    # An actual gabled wall volume and solid roof with thickness and overhang.
    profile=[(-w/2,0),(w/2,0),(w/2,eaves),(0,eaves+rise),(-w/2,eaves)]
    vertices=[(x+px,y+py,z) for py in [-d/2,d/2] for px,z in profile]
    faces=[tuple(range(5)),tuple(range(9,4,-1))]+[(i,i+5,(i+1)%5+5,(i+1)%5) for i in range(5)]
    mesh(name+' walls',vertices,faces,color)
    box('Stone footing',(x,y,.16),(w+.14,d+.14,.32),DARK_STONE)
    for side in [-1,1]:
        a=Vector((x,y,eaves+rise+.08));b=Vector((x+side*(w/2+.24),y,eaves-.05))
        span=b-a
        box('Roof slope',(a+b)*.5,(span.length,d+.5,.16),roof,(0,-math.atan2(span.z,span.x) if side==1 else math.atan2(span.z,-span.x),0))
    box('Ridge cap',(x,y,eaves+rise+.17),(.16,d+.56,.12),roof)
    # Bargeboards sit along the outer roof edge, with cream fascia at the eaves.
    for yy in [y-d/2-.26,y+d/2+.26]:
        for side in [-1,1]: beam('Gable fascia',(x,yy,eaves+rise+.08),(x+side*(w/2+.24),yy,eaves-.05),.12,TRIM)
    for side in [-1,1]:box('Eave fascia',(x+side*(w/2+.22),y,eaves-.06),(.10,d+.54,.16),TRIM)

def window(x,y,z,width=.75,height=.85,shutters=False,angle=0,trim=TRIM):
    # Front wall defaults toward -Y; rotate the complete assembly for side walls.
    before=len(parts)
    box('Window surround',(x,y,z),(width+.18,.09,height+.18),trim)
    box('Opaque glass',(x,y-.055,z),(width,.035,height),GLASS)
    box('Window mullion',(x,y-.079,z),(.045,.045,height),trim)
    box('Window crossbar',(x,y-.080,z),(width,.045,.04),trim)
    box('Window sill',(x,y-.1,z-height/2-.09),(width+.29,.22,.10),trim)
    if shutters:
        for side in [-1,1]:box('Shutter',(x+side*(width/2+.25),y-.045,z),(.25,.09,height+.10),DOOR)
    if angle:
        pivot=Vector((x,y,z))
        from mathutils import Matrix
        rot=Matrix.Rotation(angle,4,'Z')
        for obj in parts[before:]:
            obj.location=pivot+rot.to_3x3()@(obj.location-pivot);obj.rotation_euler.z+=angle

def door(x,y,height=1.7,width=.8,color=DOOR):
    box('Door frame',(x,y,.2+height/2),(width+.16,.10,height+.16),TRIM)
    box('Door panel',(x,y-.064,.2+height/2),(width,.035,height),color)
    box('Door handle',(x+width*.32,y-.103,1.0),(.045,.055,.16),GOLD)
    box('Front step',(x,y-.28,.10),(width+.5,.6,.2),STONE)

def chimney(x,y,z):
    box('Brick chimney',(x,y,z),(.55,.58,1.1),TERRACOTTA)
    box('Chimney cap',(x,y,z+.59),(.7,.72,.15),STONE)
    box('Chimney opening',(x,y,z+.675),(.34,.37,.024),DARK)
    for dz in [-.3,0,.3]:box('Brick course',(x,y-.298,z+dz),(.56,.02,.036),RED_DARK)

def planter(x,y):
    box('Flower box',(x,y,.48),(.86,.36,.25),WOOD)
    box('Planter soil',(x,y,.612),(.73,.27,.035),SOIL)
    for dx in [-.26,0,.26]:
        cylinder('Shrub',(x+dx,y,.77),.18,.29,LEAVES,5,top=.13)
        box('Small flower',(x+dx,y-.1,.90),(.09,.07,.08),GOLD)

def join(name,origin=(0,0,0)):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:obj.select_set(True)
    bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();obj=bpy.context.object
    scene.cursor.location=origin;bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
    obj.name=name;obj.data.name=name+'_Geometry'
    bm=bmesh.new();bm.from_mesh(obj.data);bmesh.ops.triangulate(bm,faces=list(bm.faces));bm.to_mesh(obj.data);bm.free()
    obj.data.materials.clear();obj.data.materials.append(mat)
    for face in obj.data.polygons:face.material_index=0
    for uv in list(obj.data.uv_layers):obj.data.uv_layers.remove(uv)
    obj.data.update();obj['triangles']=len(obj.data.polygons)
    obj['radius']=round(max(math.hypot(v.co.x,v.co.y) for v in obj.data.vertices),3)
    obj['height']=round(max(v.co.z for v in obj.data.vertices),3)
    return obj

variants=[];rotor=None
names=[('Building_Cottage','Meadow cottage'),('Building_Farmhouse','Country farmhouse'),('Building_Barn','Red barn & silo'),('Building_Shop','Village shop'),('Building_Workshop','Stone workshop'),('Building_Windmill','Countryside windmill')]
for i,(name,label) in enumerate(names):
    parts=[];rng=random.Random(1882+i*31)
    if name=='Building_Cottage':
        house(name,0,0,4.6,3.6,2.6,1.4,CREAM,TERRACOTTA)
        door(.05,-1.845)
        for x in [-1.45,1.45]:window(x,-1.845,1.7,.72,.8,True)
        for y in [-.8,.8]:window(2.35,y,1.55,.7,.8,angle=math.pi/2)
        box('Porch roof',(0,-2.42,2.5),(1.8,1.4,.15),TERRACOTTA,(.12,0,0))
        for x in [-.77,.77]:box('Porch post',(x,-2.95,1.2),(.12,.12,2.4),TRIM)
        chimney(1.1,.7,3.72);planter(-1.45,-2.02)
    elif name=='Building_Farmhouse':
        house(name,-1,0,4,4.8,3.0,1.6,TRIM,ROOF_DARK)
        house('Kitchen wing',2.0,.95,2.4,2.9,2.35,1.05,CREAM,ROOF_DARK)
        door(-1,-2.45,1.85,.88)
        for x in [-2.28,.28]:window(x,-2.45,1.95,.7,1.0,True)
        window(-1,-2.46,3.35,.54,.65)
        for y in [-1.0,1.0]:window(-3.045,y,1.9,.8,1.0,angle=-math.pi/2)
        window(2,-.545,1.55,.9,.85,True)
        box('Porch deck',(-1,-3.0,.12),(3.7,1.2,.24),WOOD_LIGHT)
        box('Porch canopy',(-1,-3.0,2.55),(3.9,1.4,.16),ROOF_DARK,(.13,0,0))
        for x in [-2.65,.65]:box('Porch pillar',(x,-3.47,1.3),(.14,.14,2.6),TRIM)
        for x in [-2.1,.1]:box('Porch rail',(x,-3.48,.95),(.85,.09,.10),TRIM)
        chimney(-2,1.3,4.25)
    elif name=='Building_Barn':
        house(name,-.6,0,5.2,5.6,3.4,1.8,RED,ROOF_DARK)
        for x in [-2.8,-2.3,-1.8,-1.3,-.8,-.3,.2,.7,1.2,1.7]:
            box('Timber siding',(x,-2.822,1.8),(.034,.035,3.15),RED_DARK)
        box('Barn door trim',(-.6,-2.86,1.55),(2.95,.11,2.72),TRIM)
        box('Barn double doors',(-.6,-2.94,1.54),(2.72,.10,2.54),RED_DARK)
        box('Door middle seam',(-.6,-3.0,1.54),(.07,.045,2.55),TRIM)
        for x in [-1.28,.08]:
            beam('Cross brace',(x-.59,-3.025,.35),(x+.59,-3.025,2.72),.085,TRIM)
            beam('Cross brace',(x+.59,-3.025,.35),(x-.59,-3.025,2.72),.085,TRIM)
        window(-.6,-2.87,4.02,.76,.7)
        for y in [-1.7,.1,1.8]:window(-3.245,y,2.25,.64,.6,angle=-math.pi/2)
        cylinder('Grain silo',(3.4,1.1,2.45),1.15,4.9,STONE,12)
        cylinder('Silo cap',(3.4,1.1,5.17),1.25,.65,ROOF_DARK,12,top=.18)
        for z in [.35,1.5,2.7,3.9,4.8]:cylinder('Silo band',(3.4,1.1,z),1.174,.085,ROOF_DARK,12)
        box('Silo hatch',(3.4,-.071,1.0),(.64,.10,1.35),DARK_STONE)
    elif name=='Building_Shop':
        house(name,0,0,4.8,3.9,4.7,1.2,SAGE,TERRACOTTA)
        box('Ground floor band',(0,-1.99,2.73),(4.93,.12,.19),TRIM)
        for x in [-1.25,1.25]:window(x,-1.998,3.75,.95,1.2,True)
        door(1.4,-2.0,1.9,.8)
        window(-.85,-2.0,1.35,2.15,1.65)
        for x in [-1.975,-1.475,-.975,-.475,.025,.525,1.025,1.525,1.975]:
            box('Striped awning',(x,-2.59,2.48),(.5 if abs(x)<1.9 else .4,1.27,.10),TRIM if int(round((x+2)*2))%2==0 else RED,(.12,0,0))
        box('Shop sign',(0,-2.13,2.97),(1.75,.12,.34),WOOD)
        # A simple wheat emblem remains legible at miniature scale without text textures.
        beam('Wheat stem',(-.27,-2.205,2.85),(.24,-2.205,3.1),.045,GOLD)
        for dx in [-.1,.1]:box('Wheat grain',(dx,-2.216,3.04),(.12,.038,.09),GOLD,(0,.3,0))
        for y in [-.95,.85]:window(2.45,y,3.6,.8,1.1,angle=math.pi/2)
        planter(-2,-2.46)
    elif name=='Building_Workshop':
        house(name,0,.15,5.8,4.4,2.8,1.05,STONE,BLUE)
        box('Garage trim',(-.9,-2.1,1.35),(2.9,.12,2.42),TRIM)
        box('Garage door',(-.9,-2.19,1.35),(2.7,.08,2.25),WOOD_LIGHT)
        for z in [.5,.9,1.3,1.7,2.1]:box('Garage slat',(-.9,-2.245,z),(2.65,.035,.035),WOOD)
        door(1.94,-2.1,1.7,.68)
        for y in [-.9,.8]:window(2.95,y,1.8,.8,.65,angle=math.pi/2)
        for x in [-2.35,-1.18,0,1.18,2.35]:
            # Subtle roof seams, aligned with each roof slope.
            z=3.93-abs(x)/3.14*1.18
            box('Metal roof seam',(x,.15,z),(.045,4.92,.065),ROOF_LIGHT)
        box('Vent stack',(1.0,.9,3.8),(.36,.36,.8),ROOF_DARK)
        cylinder('Vent hood',(1.0,.9,4.24),.32,.12,ROOF_DARK,8)
        for x,z in [(3.4,.32),(3.95,.32),(3.7,.87)]:
            box('Timber crate',(x,.9,z),(.51,.68,.52),WOOD_LIGHT)
            box('Crate band',(x,.55,z),(.07,.03,.49),WOOD)
    elif name=='Building_Windmill':
        cylinder('Masonry tower',(0,0,2.9),1.75,5.8,CREAM,12,top=1.27)
        cylinder('Stone base',(0,0,.18),1.84,.36,DARK_STONE,12)
        cylinder('Tower collar',(0,0,5.75),1.36,.17,WOOD,12)
        cylinder('Mill cap',(0,0,6.55),1.62,1.5,ROOF_DARK,12,top=.08)
        door(0,-1.75,1.7,.8)
        window(0,-1.49,3.5,.56,.72)
        for side in [-1,1]:window(side*1.56,0,2.2,.58,.74,angle=side*math.pi/2)
        for i in range(8):
            a=i*math.tau/8
            box('Stone course accent',(math.sin(a)*1.52,math.cos(a)*1.52,2.7),(.35,.045,.12),STONE,(0,0,-a))
        # Hub belongs to the tower; sails are a separate mesh centered on their axis.
        hub=cylinder('Axle',(0,-1.55,5.25),.24,.7,WOOD,10);hub.rotation_euler.x=math.pi/2
    model=join(name);model['label']=label;variants.append(model)
    if name=='Building_Windmill':
        parts=[]
        # Local origin is the rotor hub. In glTF the entire sail assembly spins about Z.
        for i in range(4):
            angle=i*math.pi/2
            def p(x,z):return (x*math.cos(angle)-z*math.sin(angle),0,x*math.sin(angle)+z*math.cos(angle))
            beam('Sail spar',p(0,.1),p(0,3.15),.115,WOOD)
            # Cream sail cloth with wooden outer edge and ribs, all opaque geometry.
            panel=box('Sail cloth',p(.28,1.95),(.57,.09,1.92),TRIM,(0,-angle,0))
            beam('Sail edge',p(.59,1.0),p(.59,2.92),.055,WOOD)
            for z in [1.05,1.7,2.35,2.92]:beam('Sail rib',p(-.02,z),p(.60,z),.048,WOOD)
        axle=cylinder('Rotor boss',(0,0,0),.30,.20,WOOD,10);axle.rotation_euler.x=math.pi/2
        rotor=join('Building_WindmillSails');rotor['hub']=[0,5.25,1.97]
        model['rotorHub']=[0,5.25,1.97]

asset=ROOT/'assets/models/countryside_buildings.glb'
bpy.ops.object.select_all(action='DESELECT')
for obj in variants+[rotor]:obj.select_set(True)
bpy.context.view_layer.objects.active=variants[0]
bpy.ops.export_scene.gltf(filepath=str(asset),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False)

# Editable display arrangement, excluded from the export.
labelmat=bpy.data.materials.new('Building Labels');labelmat.diffuse_color=(.15,.22,.17,1)
for i,obj in enumerate(variants):
    x=(i%3-1)*12;y=(i//3)*13
    obj.location=(x,y,0)
    if obj.name=='Building_Windmill':rotor.location=(x,y-1.97,5.25)
    bpy.ops.object.text_add(location=(x,y-5.0,.015))
    text=bpy.context.object;text.name=obj['label']+' Label';text.data.body=obj['label'];text.data.align_x='CENTER';text.data.size=.55
    for c in list(text.users_collection):c.objects.unlink(text)
    display.objects.link(text);text.data.materials.append(labelmat)
scene.world=bpy.data.worlds.new('Building Studio');scene.world.color=(.20,.23,.20)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            s=area.spaces.active;s.shading.type='MATERIAL';s.overlay.show_overlays=False
            s.region_3d.view_rotation=Vector((10,-22,19)).to_track_quat('Z','Y');s.region_3d.view_distance=43;s.region_3d.view_location=Vector((0,6,2.4))
bpy.ops.wm.save_as_mainfile(filepath=str(PROJECT),compress=True)
print(json.dumps({'bytes':asset.stat().st_size,'models':[{'name':o.name,'triangles':o['triangles'],'radius':o['radius'],'height':o['height']} for o in variants+[rotor]]}))
