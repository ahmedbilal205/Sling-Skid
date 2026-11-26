"""Rebuild the Sling Skid roadside kit in a fresh Blender background process."""
from pathlib import Path
from math import cos, pi, sin
import bpy
from mathutils import Vector

folder = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
mat = bpy.data.materials.new("Roadside paint")
mat.use_nodes = True
color = mat.node_tree.nodes.new("ShaderNodeVertexColor")
color.layer_name = "Color"
mat.node_tree.links.new(color.outputs["Color"], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
parts, library = [], []
wood, cut, iron = (.36,.22,.11), (.65,.46,.25), (.14,.18,.17)
red, cream, straw = (.51,.095,.05), (.85,.78,.56), (.68,.47,.14)

def paint(obj, rgb):
    obj.data.materials.append(mat)
    attr = obj.data.color_attributes.new(name="Color", type='BYTE_COLOR', domain='CORNER')
    for elem in attr.data:
        elem.color = (*rgb,1)
    parts.append(obj)
    return obj

def box(x,y,z,w,d,h,rgb):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z))
    obj=bpy.context.object
    obj.scale=(w,d,h)
    return paint(obj,rgb)

def drum(x,y,z,radius,depth,rgb):
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=radius,depth=depth,location=(x,y,z),rotation=(pi/2,0,0))
    return paint(bpy.context.object,rgb)

def beam(a,b,width,depth,rgb):
    delta=Vector(b)-Vector(a)
    obj=box(*((Vector(a)+Vector(b))/2),width,depth,delta.length,rgb)
    obj.rotation_euler=delta.to_track_quat('Z','Y').to_euler()

def facet_mesh(vertices, faces, rgb):
    mesh = bpy.data.meshes.new("Facet")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Facet", mesh)
    bpy.context.collection.objects.link(obj)
    return paint(obj,rgb)

def finish(name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]
    if len(parts)>1:
        bpy.ops.object.join()
    obj=bpy.context.object
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    obj.name=obj.data.name=name
    library.append(obj)
    parts.clear()

box(0,0,.64,.20,.22,1.28,wood)
box(0,0,1.26,.21,.23,.06,cut)
finish("Post")
box(0,0,0,3.55,.13,.17,cut)
for x in (-1.57,1.57): box(x,-.07,0,.055,.025,.055,iron)
finish("Rail")
box(0,0,0,1.42,.12,.16,wood)
beam((.65,0,-.045),(.92,0,.03),.07,.08,cut)
finish("Splinter")
for height in (.30,.89): box(1.55,0,height,3.1,.13,.16,red)
for x in (.1,1.53,3): box(x,0,.63,.13,.14,1.02,red)
beam((.1,-.08,.24),(2.93,-.08,.96),.12,.08,red)
for height in (.3,.9): box(.09,-.095,height,.38,.055,.08,iron)
finish("Gate")
box(0,0,-.21,.24,.04,.4,cream)
box(0,-.024,-.21,.12,.012,.06,red)
finish("Tag")
drum(0,0,.86,.85,1.55,straw)
for y in (-.53,.53): drum(0,y,.86,.86,.042,wood)
for side in (-1,1):
    for i,r in enumerate((.63,.4,.19)):
        y = side*(.782+i*.003)
        rim = [(r*cos(index*pi/6),y,.86+r*sin(index*pi/6)) for index in range(12)]
        facet_mesh(rim,[tuple(range(12)[::(-side)])],(.57+r*.1,.38+r*.1,.11))
finish("Bale")
for row in range(3):
    count = 4 if row%2==0 else 5
    for i in range(count):
        w=3.5/count
        box(-1.75+(i+.5)*w,0,.17+row*.31,w-.03,.46+.04*(i%2),.3,(.33+.034*(i%3),.35+.02*(i%3),.3))
finish("Wall")
for i in range(4): box(0,0,.14+i*.28,.56,.56,.27,(.41,.42,.37))
finish("Pier")
beam((0,0,0),(0,0,2.25),.14,.14,wood)
box(.57,0,2.2,1.3,.15,.12,wood)
finish("Signpost")
box(0,0,-.32,1.02,.1,.6,(.13,.30,.24))
for x in (-.35,.35): box(x,0,-.055,.04,.12,.13,iron)
# Cream painted sheaf: visible from both sides of the sign.
for side in (-1,1):
    for x in (-.18,0,.18): beam((0,side*.056,-.48),(x,side*.056,-.18),.055,.012,cream)
finish("Shopsign")
for x in (-1.0,1.0): box(x,0,.7,.14,.14,1.4,wood)
box(0,0,1.28,2.4,.18,.65,(.14,.28,.21))
for side in (-1,1):
    bpy.ops.object.text_add(location=(0,side*.10,1.26),rotation=(pi/2,0,pi if side>0 else 0))
    txt=bpy.context.object
    txt.data.body="ELM VALE"
    txt.data.align_x='CENTER'
    txt.data.align_y='CENTER'
    txt.data.size=.38
    bpy.ops.object.convert(target='MESH')
    paint(bpy.context.object,cream)
finish("Nameboard")
stone, clock_green, slate_roof = (.41,.42,.36), (.08,.23,.18), (.095,.16,.18)
box(0,0,.12,1.16,1.05,.24,stone)
box(0,0,.35,.66,.61,.36,stone)
box(0,0,1.34,.22,.25,1.84,clock_green)
box(0,0,2.20,.70,.55,.16,clock_green)
box(0,0,2.94,1.62,.48,1.48,clock_green)
beam((-.93,0,3.62),(0,0,4.00),.14,.70,slate_roof)
beam((0,0,4.00),(.93,0,3.62),.14,.70,slate_roof)
for side in (-1,1):
    drum(0,side*.254,2.96,.67,.06,straw)
    drum(0,side*.29,2.96,.59,.035,cream)
    face = side*.32
    for x,z in [(0,3.43),(.47,2.96),(0,2.49),(-.47,2.96)]:
        square = [(x-.033,face,z-.033),(x+.033,face,z-.033),(x+.033,face,z+.033),(x-.033,face,z+.033)]
        facet_mesh(square,[tuple(range(4)[::(-side)])],iron)
    beam((0,face,2.96),(-side*.25,face,3.15),.051,.035,iron)
    beam((0,face,2.96),(side*.36,face,3.20),.041,.035,iron)
finish("VillageClock")
box(0,0,.83,.08,.08,1.66,wood)
beam((0,0,1.61),(.7,0,1.44),.21,.045,cream)
box(.2,-.026,1.57,.09,.02,.16,red)
finish("Pennant")
ink, slate, breast = (.045,.080,.102), (.075,.145,.176), (.80,.75,.59)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1, location=(0,0,0))
body=bpy.context.object
body.scale=(.29,.115,.13)
paint(body,ink)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1, location=(.175,0,.085))
head=bpy.context.object
head.scale=(.135,.096,.107)
paint(head,slate)
facet_mesh([(.285,-.057,.065),(.285,.057,.065),(.285,0,.005),(.409,0,.040)],
    [(0,2,1),(0,3,2),(1,2,3),(0,1,3)],(.42,.20,.10))
facet_mesh([(.251,-.085,.034),(.251,.085,.034),(.172,.087,-.075),(-.11,0,-.125),(.172,-.087,-.075)],
    [(0,4,3),(0,3,1),(1,3,2)],breast)
for sign in (-1,1):
    outline=[(-.18,0,.014),(-.32,sign*.105,.018),(-.47,sign*.145,-.012),(-.30,sign*.036,.008)]
    vertices=outline+[(x,y,z-.022) for x,y,z in outline]
    faces=[(0,1,2),(0,2,3),(4,6,5),(4,7,6),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
    if sign < 0: faces=[face[::-1] for face in faces]
    facet_mesh(vertices,faces,ink)
finish("Bird")
# Blender -Y becomes positive glTF Z. The game applies the two wing hinges.
for sign,name in ((1,"BirdWingLeft"),(-1,"BirdWingRight")):
    outline=[(.105,0,-.015),(.11,sign*.24,.012),(-.04,sign*.43,.04),(-.24,sign*.59,.007),(-.21,sign*.28,-.017),(-.167,0,-.022)]
    vertices=outline+[(x,y,z-.032) for x,y,z in outline]+[(-.036,sign*.24,.035)]
    faces=[(i,(i+1)%6,12) for i in range(6)]+[tuple(range(11,5,-1))]
    faces += [(i,i+6,(i+1)%6+6,(i+1)%6) for i in range(6)]
    if sign>0: faces=[face[::-1] for face in faces]
    wing=facet_mesh(vertices,faces,slate)
    shades=wing.data.color_attributes["Color"]
    for polygon in wing.data.polygons:
        shade=ink if polygon.index in (2,3) else breast if polygon.index==6 else slate
        for loop in polygon.loop_indices: shades.data[loop].color=(*shade,1)
    finish(name)

fleece, fleece_shade, face, hoof = (.89,.85,.69), (.76,.72,.59), (.16,.15,.14), (.097,.104,.096)
def sheep_shape(location, scale, rgb):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1, location=location)
    obj = bpy.context.object
    obj.scale = scale
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return paint(obj,rgb)

sheep_shape((-.14,0,.75),(.67,.42,.45),fleece)
sheep_shape((.23,0,.82),(.44,.38,.42),fleece_shade)
sheep_shape((-.70,0,.68),(.19,.12,.21),fleece_shade)
for x in (-.43,.28):
    for side in (-1,1):
        beam((x,side*.22,.65),(x+.035,side*.26,.065),.11,.11,face)
        box(x+.057,side*.26,.065,.155,.12,.13,hoof)
finish("Sheep")

# Put the neck joint at the origin. The complete head pitches around it in-game.
beam((0,0,0),(.40,0,.05),.23,.22,fleece_shade)
sheep_shape((.53,0,.045),(.23,.15,.19),face)
sheep_shape((.69,0,.015),(.13,.13,.102),hoof)
for side in (-1,1):
    ear = [(.44,side*.085,.17),(.34,side*.29,.19),(.5,side*.19,.10),(.43,side*.12,.085)]
    vertices = ear + [(x,y,z-.035) for x,y,z in ear]
    faces = [(0,1,2),(0,2,3),(4,6,5),(4,7,6),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
    if side > 0:
        faces = [polygon[::-1] for polygon in faces]
    facet_mesh(vertices,faces,face)
finish("SheepHead")

dest=folder.parent.parent/"assets/models/roadside.glb"
bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_yup=True,export_texcoords=False,export_all_vertex_colors=True)
for i,obj in enumerate(library): obj.location=((i%4)*4.4,(i//4)*3.4,0)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(folder/"roadside.blend"))
