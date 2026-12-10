"""Export the two Draco clinical patients used by the 3D rooms.

Run from the repo root:

    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python scripts/export_patients_mpfb.py

MPFB 2.0.18 (``bl_ext.blender_org.mpfb``) ships the basemesh, macro targets,
the Mixamo rig and a procedural-eye node tree. It does not ship clothes, hair
or eyebrow ``.mhclo`` libraries, so this script builds those from the rigged
surface and copies the ``mixamorig:*`` weights. No external textures.

    public/models/patient-male.glb     adult male, 1.76 m
    public/models/patient-female.glb   adult female, 1.64 m

Contract with ``src/lib/room3dPatientGlb.ts`` (do not rename bones):

* Rig is MPFB's built-in Mixamo skeleton. After the loader strips
  ``mixamorig`` and punctuation, the names are hips, spine, spine2, head,
  leftarm / leftforearm / lefthand, rightarm / rightforearm / righthand,
  leftupleg / leftleg, rightupleg / rightleg.
* Rest pose is the MPFB Mixamo bind (A-pose). ``posePhantom`` aims each bone
  from its child offset, so it does not need a T-pose.
* The character faces Blender -Y. ``export_yup=True`` maps that to glTF +Z.
* Feet are on Z=0 here, which becomes Y=0. The loader refits the bbox to
  176 cm (M) or 164 cm (F) and keeps T7 on the room origin.
* Clothing meshes are named ``PatientGown`` and ``PatientClothes``.
"""

from __future__ import annotations

import json
import math
import os
import struct
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

ADDON = "bl_ext.blender_org.mpfb"
ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "models"
PREVIEW_DIR = ROOT / "scripts" / "_preview"
PREVIEW = os.environ.get("MPFB_PREVIEW") == "1"

REQUIRED_BONES = (
    "mixamorig:Hips",
    "mixamorig:Spine",
    "mixamorig:Spine2",
    "mixamorig:Head",
    "mixamorig:LeftArm",
    "mixamorig:LeftForeArm",
    "mixamorig:LeftHand",
    "mixamorig:RightArm",
    "mixamorig:RightForeArm",
    "mixamorig:RightHand",
    "mixamorig:LeftUpLeg",
    "mixamorig:LeftLeg",
    "mixamorig:RightUpLeg",
    "mixamorig:RightLeg",
)

LIMB_CHILD = {
    "mixamorig:LeftArm": "mixamorig:LeftForeArm",
    "mixamorig:RightArm": "mixamorig:RightForeArm",
    "mixamorig:LeftForeArm": "mixamorig:LeftHand",
    "mixamorig:RightForeArm": "mixamorig:RightHand",
    "mixamorig:LeftUpLeg": "mixamorig:LeftLeg",
    "mixamorig:RightUpLeg": "mixamorig:RightLeg",
    "mixamorig:LeftLeg": "mixamorig:LeftFoot",
    "mixamorig:RightLeg": "mixamorig:RightFoot",
}

# Teeth and tongue stay in the head. Eyes are copied out and then deleted
# from the body so they can wear their own material.
KEEP_ON_BODY = (
    "body",
    "helper-tongue",
    "helper-upper-teeth",
    "helper-lower-teeth",
)
HEAD_PINNED = (
    "helper-l-eye",
    "helper-r-eye",
    "helper-tongue",
    "helper-upper-teeth",
    "helper-lower-teeth",
)

PRESETS = (
    {
        "filename": "patient-male.glb",
        "height_m": 1.76,
        "hair": "short",
        "macro": {
            "gender": 1.0,
            "age": 0.42,
            "muscle": 0.74,
            "weight": 0.44,
            "proportions": 0.68,
            "height": 0.5,
            "cupsize": 0.0,
            "firmness": 0.25,
        },
        "skin": (0.80, 0.58, 0.46),
        "gown": (0.55, 0.66, 0.62),
        "shorts": (0.38, 0.46, 0.53),
    },
    {
        "filename": "patient-female.glb",
        "height_m": 1.64,
        "hair": "bun",
        "macro": {
            "gender": 0.0,
            "age": 0.40,
            "muscle": 0.28,
            "weight": 0.50,
            "proportions": 0.36,
            "height": 0.5,
            "cupsize": 0.58,
            "firmness": 0.62,
        },
        "skin": (0.86, 0.66, 0.55),
        "gown": (0.66, 0.76, 0.72),
        "shorts": (0.46, 0.56, 0.54),
    },
)


def log(message: str) -> None:
    print(f"EXPORT {message}", flush=True)


def enable_mpfb():
    if ADDON not in bpy.context.preferences.addons:
        bpy.ops.preferences.addon_enable(module=ADDON)
    from bl_ext.blender_org.mpfb.services import AssetService, HumanService, TargetService

    return HumanService, TargetService, AssetService


def log_installed_assets(AssetService) -> None:
    """MPFB looks for clothes/hair/eyes outside the extension. Record what is actually there."""
    for subdir in ("clothes", "hair", "eyes", "eyebrows", "eyelashes", "skins"):
        roots = AssetService.get_asset_roots(subdir)
        log(f"mpfb asset '{subdir}': {roots if roots else 'not installed'}")


def purge_scene() -> None:
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for collection in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(collection):
            if block.users == 0:
                collection.remove(block)


def group_index(obj: bpy.types.Object, name: str) -> int | None:
    group = obj.vertex_groups.get(name)
    return None if group is None else group.index


def in_group(vertex: bpy.types.MeshVertex, index: int, threshold: float = 0.5) -> bool:
    return any(item.group == index and item.weight >= threshold for item in vertex.groups)


def group_names(obj: bpy.types.Object) -> dict[int, str]:
    return {group.index: group.name for group in obj.vertex_groups}


def weight_of(vertex: bpy.types.MeshVertex, names: dict[int, str], name: str) -> float:
    for item in vertex.groups:
        if names.get(item.group) == name:
            return item.weight
    return 0.0


def srgb_to_linear(rgb: tuple[float, float, float]) -> tuple[float, float, float, float]:
    def channel(value: float) -> float:
        return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4

    return (channel(rgb[0]), channel(rgb[1]), channel(rgb[2]), 1.0)


def principled(name: str, srgb: tuple[float, float, float], roughness: float, specular: float, double_sided: bool):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.use_backface_culling = not double_sided
    tree = material.node_tree
    tree.nodes.clear()
    bsdf = tree.nodes.new("ShaderNodeBsdfPrincipled")
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    output.location = (280, 0)
    tree.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
    color = srgb_to_linear(srgb)
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = roughness
    for socket_name in ("Specular IOR Level", "Specular"):
        socket = bsdf.inputs.get(socket_name)
        if socket is not None:
            socket.default_value = specular
            break
    material.diffuse_color = color
    return material


def apply_shape_keys(obj: bpy.types.Object) -> None:
    if obj.data.shape_keys is None:
        return
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    if obj.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shape_key_remove(all=True, apply_mix=True)


def with_edit_bones(arm: bpy.types.Object, edit) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    edit(arm.data.edit_bones)
    bpy.ops.object.mode_set(mode="OBJECT")


def flatten_groin(obj: bpy.types.Object) -> None:
    """Relax the genital patch onto the surrounding ring. The shorts cover it."""
    cage_index = group_index(obj, "helper-genital")
    body_index = group_index(obj, "body")
    if cage_index is None or body_index is None:
        raise RuntimeError("MPFB mesh is missing helper-genital or body, cannot build a neutral groin")

    vertices = obj.data.vertices
    cage = [vertex.co.copy() for vertex in vertices if in_group(vertex, cage_index)]
    if len(cage) < 20:
        raise RuntimeError(f"helper-genital is unexpectedly small ({len(cage)} verts)")

    cage_tree = KDTree(len(cage))
    for index, co in enumerate(cage):
        cage_tree.insert(co, index)
    cage_tree.balance()

    patch = {
        vertex.index
        for vertex in vertices
        if in_group(vertex, body_index) and abs(vertex.co.x) < 0.06 and cage_tree.find(vertex.co)[2] < 0.045
    }
    if len(patch) < 12:
        raise RuntimeError(f"no groin patch found on the body ({len(patch)} verts)")

    neighbors: dict[int, list[int]] = {index: [] for index in patch}
    for edge in obj.data.edges:
        a, b = edge.vertices
        if a in patch and b not in patch:
            neighbors[a].append(b)
        elif b in patch and a not in patch:
            neighbors[b].append(a)

    ring = [vertices[other].co.copy() for others in neighbors.values() for other in others]
    if len(ring) < 6:
        raise RuntimeError("groin patch has no surrounding ring")
    center = sum(ring, Vector()) / len(ring)
    for index in patch:
        vertices[index].co = center

    adjacency: dict[int, list[int]] = {index: [] for index in patch}
    for edge in obj.data.edges:
        a, b = edge.vertices
        if a in patch:
            adjacency[a].append(b)
        if b in patch:
            adjacency[b].append(a)
    for _ in range(24):
        updated = {}
        for index, others in adjacency.items():
            if not others:
                continue
            total = Vector()
            for other in others:
                total += vertices[other].co
            updated[index] = total / len(others)
        for index, co in updated.items():
            vertices[index].co = co

    obj.data.update()
    log(f"groin patch {len(patch)} verts relaxed onto the body ring")


def pin_to_head(obj: bpy.types.Object) -> None:
    head = obj.vertex_groups.get("mixamorig:Head")
    if head is None:
        raise RuntimeError("mixamorig:Head vertex group is missing")
    deform = {
        group.index
        for group in obj.vertex_groups
        if group.name.startswith("mixamorig:") and group.name != "mixamorig:Head"
    }
    keep = set()
    for name in HEAD_PINNED:
        index = group_index(obj, name)
        if index is None:
            continue
        keep.update(vertex.index for vertex in obj.data.vertices if in_group(vertex, index))
    for index in keep:
        vertex = obj.data.vertices[index]
        for item in list(vertex.groups):
            if item.group in deform:
                obj.vertex_groups[item.group].remove([index])
        head.add([index], 1.0, "REPLACE")
    log(f"pinned {len(keep)} eye/teeth/tongue verts to mixamorig:Head")


def drop_rigging_cages(obj: bpy.types.Object) -> None:
    keep = {group_index(obj, name) for name in KEEP_ON_BODY}
    keep.discard(None)

    def selected(vertex: bpy.types.MeshVertex) -> bool:
        return any(in_group(vertex, index) for index in keep)

    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    doomed = [vertex for vertex in mesh.verts if not selected(obj.data.vertices[vertex.index])]
    bmesh.ops.delete(mesh, geom=doomed, context="VERTS")
    mesh.normal_update()
    mesh.to_mesh(obj.data)
    mesh.free()
    obj.data.update()
    log(f"body mesh {len(obj.data.vertices)} verts, {len(obj.data.polygons)} faces")


def shade_smooth(obj: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    try:
        bpy.ops.object.shade_smooth()
    except RuntimeError as exc:
        log(f"shade_smooth operator skipped ({exc})")
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        obj.data.update()


def fit_height(arm: bpy.types.Object, mesh: bpy.types.Object, height_m: float) -> None:
    zs = [vertex.co.z for vertex in mesh.data.vertices]
    current = max(zs) - min(zs)
    if current < 0.2:
        raise RuntimeError(f"mesh height {current:.3f} m is not a standing adult")
    factor = height_m / current

    for vertex in mesh.data.vertices:
        vertex.co *= factor

    def scale_bones(bones) -> None:
        for bone in bones:
            bone.head *= factor
            bone.tail *= factor

    with_edit_bones(arm, scale_bones)

    zs = [vertex.co.z for vertex in mesh.data.vertices]
    shift = -min(zs)
    for vertex in mesh.data.vertices:
        vertex.co.z += shift

    def ground_bones(bones) -> None:
        for bone in bones:
            bone.head.z += shift
            bone.tail.z += shift

    with_edit_bones(arm, ground_bones)
    mesh.data.update()

    zs = [vertex.co.z for vertex in mesh.data.vertices]
    ys = [vertex.co.y for vertex in mesh.data.vertices]
    log(
        f"fitted height {max(zs) - min(zs):.3f} m, feet z={min(zs):.4f}, "
        f"depth y=[{min(ys):.3f}, {max(ys):.3f}] (front is -Y)"
    )


def adopt(obj: bpy.types.Object, src: bpy.types.Object, arm: bpy.types.Object) -> None:
    world = src.matrix_world.copy()
    obj.parent = arm
    obj.matrix_world = world
    modifier = obj.modifiers.new("Armature", "ARMATURE")
    modifier.object = arm


def copy_weights(src: bpy.types.Object, obj: bpy.types.Object, mapping: dict[int, int]) -> None:
    names = group_names(src)
    used: dict[str, bpy.types.VertexGroup] = {}
    for old_index, new_index in mapping.items():
        for item in src.data.vertices[old_index].groups:
            name = names.get(item.group)
            if not name or not name.startswith("mixamorig:") or item.weight < 1e-4:
                continue
            group = used.get(name)
            if group is None:
                group = obj.vertex_groups.new(name=name)
                used[name] = group
            group.add([new_index], item.weight, "REPLACE")
    if not used:
        raise RuntimeError(f"{obj.name} received no mixamo weights")


def pin_whole_mesh(obj: bpy.types.Object, bone_name: str) -> None:
    group = obj.vertex_groups.new(name=bone_name)
    group.add([vertex.index for vertex in obj.data.vertices], 1.0, "REPLACE")


def extract_shell(src: bpy.types.Object, arm: bpy.types.Object, name: str, material, chosen: set[int], offset_fn) -> bpy.types.Object:
    source = bmesh.new()
    source.from_mesh(src.data)
    source.faces.ensure_lookup_table()
    source.verts.ensure_lookup_table()
    faces = [face for face in source.faces if all(vertex.index in chosen for vertex in face.verts)]
    if len(faces) < 40:
        source.free()
        raise RuntimeError(f"{name} has only {len(faces)} faces")

    out = bmesh.new()
    created_for: dict[int, bmesh.types.BMVert] = {}
    src_verts = src.data.vertices
    for face in faces:
        new_verts = []
        for vertex in face.verts:
            found = created_for.get(vertex.index)
            if found is None:
                normal = src_verts[vertex.index].normal
                if normal.length < 1e-8:
                    normal = Vector((0, -1, 0))
                else:
                    normal = normal.normalized()
                found = out.verts.new(src_verts[vertex.index].co + normal * offset_fn(src_verts[vertex.index], normal))
                created_for[vertex.index] = found
            new_verts.append(found)
        try:
            out.faces.new(new_verts)
        except ValueError:
            continue
    out.verts.index_update()
    out.normal_update()
    mapping = {old: vertex.index for old, vertex in created_for.items()}
    mesh = bpy.data.meshes.new(name)
    out.to_mesh(mesh)
    out.free()
    source.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    adopt(obj, src, arm)
    copy_weights(src, obj, mapping)
    mesh.materials.append(material)
    shade_smooth(obj)
    log(f"{name}: {len(mesh.vertices)} verts, {len(mesh.polygons)} faces")
    return obj


def body_vertex_set(src: bpy.types.Object) -> set[int]:
    index = group_index(src, "body")
    if index is None:
        raise RuntimeError("body vertex group missing")
    return {vertex.index for vertex in src.data.vertices if in_group(vertex, index)}


def mesh_adjacency(src: bpy.types.Object, pool: set[int]) -> dict[int, list[int]]:
    adjacent = {index: [] for index in pool}
    for edge in src.data.edges:
        a, b = edge.vertices
        if a in pool and b in pool:
            adjacent[a].append(b)
            adjacent[b].append(a)
    return adjacent


def close_region(adjacent: dict[int, list[int]], seeds: set[int], allowed: set[int]) -> set[int]:
    """Fill weight-blend holes, then drop one-vertex spikes along the hem."""
    chosen = set(seeds) & allowed
    for _ in range(12):
        extra = [
            index
            for index in allowed
            if index not in chosen and sum(neighbor in chosen for neighbor in adjacent[index]) >= 3
        ]
        if not extra:
            break
        chosen.update(extra)
    for _ in range(2):
        spikes = [index for index in chosen if sum(neighbor in chosen for neighbor in adjacent[index]) <= 1]
        if not spikes:
            break
        for index in spikes:
            chosen.discard(index)
    return chosen


def bone_point(arm: bpy.types.Object, mesh: bpy.types.Object, name: str, tail: bool = False) -> Vector:
    bone = arm.data.bones[name]
    world = arm.matrix_world @ (bone.tail_local if tail else bone.head_local)
    return mesh.matrix_world.inverted() @ world


def on_upper_arm(point: Vector, shoulder: Vector, elbow: Vector, radius: float = 0.078) -> bool:
    segment = elbow - shoulder
    length2 = segment.length_squared
    if length2 < 1e-8:
        return False
    t = (point - shoulder).dot(segment) / length2
    if t < 0.0 or t > 0.74:
        return False
    closest = shoulder + segment * t
    return (point - closest).length < radius


def garment_sets(src: bpy.types.Object, arm: bpy.types.Object, height: float) -> tuple[set[int], set[int]]:
    """Torso by height and distance from the midline. Sleeves follow the upper-arm bones and stop before the elbow."""
    names = group_names(src)
    body = body_vertex_set(src)
    adjacent = mesh_adjacency(src, body)
    verts = src.data.vertices
    shoulders = (
        (
            bone_point(arm, src, "mixamorig:LeftArm"),
            bone_point(arm, src, "mixamorig:LeftForeArm"),
            bone_point(arm, src, "mixamorig:LeftHand"),
        ),
        (
            bone_point(arm, src, "mixamorig:RightArm"),
            bone_point(arm, src, "mixamorig:RightForeArm"),
            bone_point(arm, src, "mixamorig:RightHand"),
        ),
    )

    def w(index: int, bone: str) -> float:
        return weight_of(verts[index], names, bone)

    def near_hand(point: Vector) -> bool:
        return any((point - wrist).length < 0.13 for _shoulder, _elbow, wrist in shoulders)

    shirt_allow: set[int] = set()
    shirt_seeds: set[int] = set()
    shorts_allow: set[int] = set()
    shorts_seeds: set[int] = set()
    log(
        "L arm "
        + " ".join(
            f"{label}={tuple(round(value, 3) for value in point)}"
            for label, point in zip(("shoulder", "elbow", "wrist"), shoulders[0])
        )
    )
    waist = 0.575 * height
    neckline = 0.835 * height
    hem = 0.41 * height
    hip = 0.64 * height

    for index in body:
        vertex = verts[index]
        point = vertex.co
        hand = max(w(index, "mixamorig:LeftHand"), w(index, "mixamorig:RightHand"))
        thigh = max(w(index, "mixamorig:LeftUpLeg"), w(index, "mixamorig:RightUpLeg"))
        shin = max(w(index, "mixamorig:LeftLeg"), w(index, "mixamorig:RightLeg"))
        hips = w(index, "mixamorig:Hips")
        sleeved = any(on_upper_arm(point, shoulder, elbow) for shoulder, elbow, _wrist in shoulders)
        if not near_hand(point) and hand < 0.18 and (sleeved or (waist <= point.z <= neckline and abs(point.x) < 0.23)):
            shirt_allow.add(index)
            shirt_seeds.add(index)

        if hand < 0.2 and not near_hand(point) and shin < 0.48 and hem <= point.z <= hip and (thigh > 0.08 or hips > 0.08 or abs(point.x) < 0.09):
            shorts_allow.add(index)
            shorts_seeds.add(index)

    shirt = close_region(adjacent, shirt_seeds, shirt_allow)
    shorts = close_region(adjacent, shorts_seeds, shorts_allow)
    log(f"garments shirt {len(shirt)} verts, shorts {len(shorts)} verts")
    return shirt, shorts


def scalp_set(src: bpy.types.Object, style: str, eye_z: float, eye_y: float) -> set[int]:
    """Short crop, or hair pulled back into a chignon. The face below the hairline stays bare."""
    names = group_names(src)
    body = body_vertex_set(src)
    adjacent = mesh_adjacency(src, body)
    seeds: set[int] = set()
    allowed: set[int] = set()
    for index in body:
        vertex = src.data.vertices[index]
        if weight_of(vertex, names, "mixamorig:Head") < 0.18:
            continue
        normal = vertex.normal.normalized() if vertex.normal.length > 1e-8 else Vector((0, 0, 1))
        on_face = vertex.co.y < eye_y + 0.008 and vertex.co.z < eye_z + 0.018 and normal.y < -0.02
        if on_face:
            continue
        if style == "short":
            back = vertex.co.y > eye_y
            ear = abs(vertex.co.x) > 0.068 and vertex.co.z < eye_z + 0.012 and abs(normal.x) > 0.62
            if ear or (back and vertex.co.z < eye_z - 0.055) or (not back and vertex.co.z < eye_z - 0.004):
                continue
        else:
            on_back = vertex.co.y > eye_y - 0.01
            if on_back and vertex.co.z < eye_z - 0.055:
                continue
            if not on_back and vertex.co.z < eye_z + 0.02:
                continue
        allowed.add(index)
        seeds.add(index)
    chosen = close_region(adjacent, seeds, allowed)
    log(f"scalp {style}: {len(chosen)} verts")
    return chosen


def hair_offset(style: str):
    def offset(_vertex, normal: Vector) -> float:
        if style == "bun":
            return 0.010 + 0.006 * max(normal.z, 0.0)
        return 0.020 + 0.010 * max(normal.z, 0.0)

    return offset


def smooth_shell(obj: bpy.types.Object, iterations: int = 8, factor: float = 0.5, boundary_only: bool = False) -> None:
    mesh_data = bmesh.new()
    mesh_data.from_mesh(obj.data)
    mesh_data.edges.ensure_lookup_table()
    if boundary_only:
        targets = set()
        for edge in mesh_data.edges:
            if not edge.is_boundary:
                continue
            targets.add(edge.verts[0])
            targets.add(edge.verts[1])
        ring = set(targets)
        for vertex in list(targets):
            for edge in vertex.link_edges:
                ring.add(edge.other_vert(vertex))
        verts = list(ring)
    else:
        verts = list(mesh_data.verts)
    for _ in range(iterations):
        if not verts:
            break
        bmesh.ops.smooth_vert(
            mesh_data,
            verts=verts,
            factor=factor,
            use_axis_x=True,
            use_axis_y=True,
            use_axis_z=True,
        )
    mesh_data.to_mesh(obj.data)
    mesh_data.free()
    obj.data.update()


def eye_specs(src: bpy.types.Object) -> list[tuple[Vector, float, Vector]]:
    specs = []
    for name in ("helper-l-eye", "helper-r-eye"):
        index = group_index(src, name)
        if index is None:
            continue
        coords = [vertex.co.copy() for vertex in src.data.vertices if in_group(vertex, index, 0.5)]
        if len(coords) < 8:
            continue
        center = sum(coords, Vector()) / len(coords)
        front = min(coords, key=lambda co: co.y)
        radial = max(math.sqrt((co.x - center.x) ** 2 + (co.z - center.z) ** 2) for co in coords)
        radius = max(radial, 0.008)
        forward = Vector((0.0, -1.0, 0.0))
        placed = Vector((center.x, front.y, center.z))
        log(f"eye radial {radius:.4f} m at y={front.y:.3f}")
        specs.append((placed, radius, forward))
    if len(specs) != 2:
        raise RuntimeError(f"expected two eyes, found {len(specs)}")
    return specs


def add_disc(mesh_data: bmesh.types.BMesh, center: Vector, forward: Vector, radius: float, segments: int = 20) -> None:
    up = Vector((0.0, 0.0, 1.0))
    tangent = up.cross(forward)
    if tangent.length < 0.2:
        tangent = Vector((1.0, 0.0, 0.0))
    tangent.normalize()
    bitangent = forward.cross(tangent).normalized()
    hub = mesh_data.verts.new(center)
    ring = []
    for step in range(segments):
        angle = step / segments * math.tau
        ring.append(mesh_data.verts.new(center + tangent * (math.cos(angle) * radius) + bitangent * (math.sin(angle) * radius)))
    for step in range(segments):
        mesh_data.faces.new((hub, ring[step], ring[(step + 1) % segments]))


def add_eye_details(src: bpy.types.Object, arm: bpy.types.Object, specs, iris_material, pupil_material) -> None:
    for name, material, scale, lift in (
        ("Iris", iris_material, 0.52, 0.0024),
        ("Pupil", pupil_material, 0.22, 0.0038),
    ):
        mesh_data = bmesh.new()
        for center, radius, forward in specs:
            add_disc(mesh_data, center + forward * lift, forward, max(radius * scale, 0.0045))
        mesh_data.normal_update()
        mesh = bpy.data.meshes.new(name)
        mesh_data.to_mesh(mesh)
        mesh_data.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        adopt(obj, src, arm)
        pin_whole_mesh(obj, "mixamorig:Head")
        mesh.materials.append(material)
        shade_smooth(obj)
        log(f"{name}: {len(mesh.vertices)} verts")


def eye_centers(src: bpy.types.Object) -> list[Vector]:
    centers = []
    for name in ("helper-l-eye", "helper-r-eye"):
        index = group_index(src, name)
        if index is None:
            continue
        coords = [vertex.co.copy() for vertex in src.data.vertices if in_group(vertex, index, 0.5)]
        if len(coords) < 8:
            continue
        centers.append(sum(coords, Vector()) / len(coords))
    if len(centers) != 2:
        raise RuntimeError(f"expected two eyes, found {len(centers)}")
    return centers


def helper_set(src: bpy.types.Object, names: tuple[str, ...]) -> set[int]:
    chosen: set[int] = set()
    for name in names:
        index = group_index(src, name)
        if index is None:
            continue
        chosen.update(vertex.index for vertex in src.data.vertices if in_group(vertex, index, 0.5))
    return chosen


def paint_skin(obj: bpy.types.Object) -> None:
    mesh = obj.data
    names = group_names(obj)
    attribute = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    mesh.color_attributes.active_color_index = 0
    if hasattr(mesh.color_attributes, "render_color_index"):
        mesh.color_attributes.render_color_index = 0
    for item in attribute.data:
        item.color = (1.0, 1.0, 1.0, 1.0)

    head = [
        vertex
        for vertex in mesh.vertices
        if weight_of(vertex, names, "mixamorig:Head") > 0.45
        and weight_of(vertex, names, "mixamorig:Jaw") < 0.5
    ]
    if len(head) < 20:
        log("skin tint skipped, head weights are too sparse")
        return
    z_values = [vertex.co.z for vertex in head]
    mouth_z = min(z_values) + (max(z_values) - min(z_values)) * 0.36
    teeth = {group_index(obj, "helper-upper-teeth"), group_index(obj, "helper-lower-teeth"), group_index(obj, "helper-tongue")}
    teeth.discard(None)

    def is_teeth(vertex: bpy.types.MeshVertex) -> bool:
        return any(in_group(vertex, index, 0.4) for index in teeth)

    for vertex in mesh.vertices:
        if is_teeth(vertex):
            continue
        normal = vertex.normal
        if weight_of(vertex, names, "mixamorig:Head") > 0.4 and abs(normal.x) > 0.62 and normal.z < 0.45:
            attribute.data[vertex.index].color = (1.0, 0.86, 0.80, 1.0)
        if (
            weight_of(vertex, names, "mixamorig:Head") > 0.5
            and abs(vertex.co.x) < 0.028
            and abs(vertex.co.z - mouth_z) < 0.013
            and normal.y < -0.25
        ):
            attribute.data[vertex.index].color = (1.0, 0.72, 0.68, 1.0)
    mesh.update()


def assign_mouth_materials(obj: bpy.types.Object, skin, teeth, tongue) -> None:
    mesh = obj.data
    mesh.materials.clear()
    mesh.materials.append(skin)
    mesh.materials.append(teeth)
    mesh.materials.append(tongue)
    teeth_ids = {group_index(obj, "helper-upper-teeth"), group_index(obj, "helper-lower-teeth")}
    tongue_id = group_index(obj, "helper-tongue")
    teeth_ids.discard(None)
    for poly in mesh.polygons:
        kinds = set()
        for index in poly.vertices:
            vertex = mesh.vertices[index]
            if tongue_id is not None and in_group(vertex, tongue_id, 0.5):
                kinds.add("tongue")
            elif any(in_group(vertex, group, 0.5) for group in teeth_ids):
                kinds.add("teeth")
            else:
                kinds.add("skin")
        if kinds == {"teeth"}:
            poly.material_index = 1
        elif kinds == {"tongue"}:
            poly.material_index = 2
        else:
            poly.material_index = 0


def add_brows(src: bpy.types.Object, arm: bpy.types.Object, centers: list[Vector], material) -> bpy.types.Object:
    names = group_names(src)
    body = body_vertex_set(src)
    mesh_data = bmesh.new()
    for center in centers:
        anchor = None
        best = 1e9
        for vertex in src.data.vertices:
            if vertex.index not in body or weight_of(vertex, names, "mixamorig:Head") < 0.35:
                continue
            if abs(vertex.co.x - center.x) > 0.02 or vertex.co.z < center.z + 0.006 or vertex.co.y > center.y + 0.01:
                continue
            score = abs(vertex.co.z - (center.z + 0.013)) + abs(vertex.co.x - center.x)
            if score < best:
                best = score
                anchor = vertex
        if anchor is None:
            raise RuntimeError("no brow anchor on the head")
        origin = anchor.co + anchor.normal.normalized() * 0.0032
        normal = anchor.normal.normalized()
        up = Vector((0, 0, 1))
        across = up.cross(normal)
        if across.length < 0.2:
            across = Vector((1, 0, 0))
        across.normalize()
        if center.x < 0:
            across.negate()
        lift = normal.cross(across).normalized()
        if lift.z < 0:
            lift.negate()
        spans = 7
        width = 0.038
        height = 0.0075
        low = []
        high = []
        for step in range(spans):
            t = step / (spans - 1)
            arch = math.sin(t * math.pi) * 0.0028
            side = across * ((t - 0.5) * width)
            low.append(mesh_data.verts.new(origin + side + lift * arch))
            high.append(mesh_data.verts.new(origin + side + lift * (arch + height)))
        for step in range(spans - 1):
            mesh_data.faces.new((low[step], low[step + 1], high[step + 1], high[step]))
    mesh_data.normal_update()
    mesh = bpy.data.meshes.new("Eyebrows")
    mesh_data.to_mesh(mesh)
    mesh_data.free()
    obj = bpy.data.objects.new("Eyebrows", mesh)
    bpy.context.collection.objects.link(obj)
    adopt(obj, src, arm)
    pin_whole_mesh(obj, "mixamorig:Head")
    mesh.materials.append(material)
    shade_smooth(obj)
    log(f"Eyebrows: {len(mesh.vertices)} verts")
    return obj


def add_bun(src: bpy.types.Object, arm: bpy.types.Object, scalp: set[int], material) -> bpy.types.Object:
    # +Y is the back of the head. The chignon sits on the occiput, clear of the neck.
    anchor = max((src.data.vertices[index] for index in scalp), key=lambda vertex: vertex.co.y)
    radius = 0.048
    center = anchor.co + Vector((0.0, 0.02, 0.01))
    mesh_data = bmesh.new()
    bmesh.ops.create_uvsphere(
        mesh_data,
        u_segments=14,
        v_segments=10,
        radius=radius,
        matrix=Matrix.Translation(center),
        calc_uvs=False,
    )
    mesh_data.normal_update()
    mesh = bpy.data.meshes.new("HairBun")
    mesh_data.to_mesh(mesh)
    mesh_data.free()
    obj = bpy.data.objects.new("HairBun", mesh)
    bpy.context.collection.objects.link(obj)
    adopt(obj, src, arm)
    pin_whole_mesh(obj, "mixamorig:Head")
    mesh.materials.append(material)
    shade_smooth(obj)
    log(f"HairBun at {tuple(round(value, 3) for value in center)}")
    return obj


def assert_rig(arm: bpy.types.Object, body: bpy.types.Object) -> None:
    names = {bone.name for bone in arm.data.bones}
    missing = [name for name in REQUIRED_BONES if name not in names]
    if missing:
        raise RuntimeError(f"rig is missing bones the loader maps: {missing}")
    for bone_name, child_name in LIMB_CHILD.items():
        children = [child.name for child in arm.data.bones[bone_name].children]
        if children != [child_name]:
            raise RuntimeError(f"{bone_name} children {children}, expected [{child_name}] for childAxis()")
    deform = [group.name for group in body.vertex_groups if group.name.startswith("mixamorig:")]
    if len(deform) < len(REQUIRED_BONES):
        raise RuntimeError("skin weights are missing Mixamo groups")
    for child in arm.children:
        if child.type != "MESH":
            continue
        weights = [group.name for group in child.vertex_groups if group.name.startswith("mixamorig:")]
        if not weights:
            raise RuntimeError(f"{child.name} is not skinned")


def export_glb(path: Path, arm: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for child in arm.children:
        if child.type == "MESH":
            child.select_set(True)
    bpy.context.view_layer.objects.active = arm
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    kwargs = {
        "filepath": str(path),
        "export_format": "GLB",
        "export_yup": True,
        "export_skins": True,
        "export_draco_mesh_compression_enable": True,
        "export_draco_mesh_compression_level": 6,
        "export_animations": False,
        "export_morph": False,
        "export_lights": False,
        "export_cameras": False,
        "export_extras": False,
        "export_texcoords": False,
        "export_tangents": False,
        "use_selection": True,
        "export_materials": "EXPORT",
        "export_apply": False,
    }
    color_prop = props.get("export_vertex_color")
    if color_prop is not None:
        choices = [item.identifier for item in color_prop.enum_items]
        for choice in ("ACTIVE", "MATERIAL", "COLOR"):
            if choice in choices:
                kwargs["export_vertex_color"] = choice
                break
    if "export_attributes" in props:
        kwargs["export_attributes"] = True
    filtered = {key: value for key, value in kwargs.items() if key == "filepath" or key in props}
    missing = sorted(set(kwargs) - set(filtered) - {"filepath"})
    if missing:
        log(f"glTF exporter has no {missing}; continuing with the flags it does support")
    bpy.ops.export_scene.gltf(**filtered)


def inspect_glb(path: Path) -> None:
    data = path.read_bytes()
    if data[:4] != b"glTF":
        raise RuntimeError(f"{path.name} is not a GLB")
    chunk_length, chunk_type = struct.unpack_from("<II", data, 12)
    if chunk_type != 0x4E4F534A:
        raise RuntimeError(f"{path.name} JSON chunk is missing")
    document = json.loads(data[20 : 20 + chunk_length])
    extensions = document.get("extensionsRequired", []) + document.get("extensionsUsed", [])
    if "KHR_draco_mesh_compression" not in extensions:
        raise RuntimeError(f"{path.name} is not Draco compressed")
    skins = document.get("skins", [])
    if not skins:
        raise RuntimeError(f"{path.name} has no skin")
    nodes = document.get("nodes", [])
    node_names = [node.get("name", "") for node in nodes]
    for required in ("PatientGown", "PatientClothes", "Hair", "Eyes", "Eyebrows"):
        if not any(required == name or name.startswith(required) for name in node_names):
            raise RuntimeError(f"{path.name} is missing mesh {required}; nodes={node_names}")
    joint_names = []
    for skin in skins:
        for joint in skin.get("joints", []):
            joint_names.append(nodes[joint].get("name", ""))

    def norm(name: str) -> str:
        cleaned = "".join(ch for ch in name.lower() if ch.isalnum())
        if cleaned.startswith("mixamorig"):
            cleaned = cleaned[len("mixamorig") :]
        return cleaned

    found = {norm(name) for name in joint_names}
    expected = {
        "hips",
        "spine",
        "spine2",
        "head",
        "leftarm",
        "leftforearm",
        "lefthand",
        "rightarm",
        "rightforearm",
        "righthand",
        "leftupleg",
        "leftleg",
        "rightupleg",
        "rightleg",
    }
    missing = sorted(expected - found)
    if missing:
        raise RuntimeError(f"{path.name} joints do not match the loader: missing {missing}")
    if document.get("images"):
        raise RuntimeError(f"{path.name} still references images")
    size_mb = path.stat().st_size / (1024 * 1024)
    for material in document.get("materials", []):
        pbr = material.get("pbrMetallicRoughness", {})
        log(
            f"  material {material.get('name')} rough={pbr.get('roughnessFactor')} "
            f"metal={pbr.get('metallicFactor')} color={pbr.get('baseColorFactor')}"
        )
    log(
        f"{path.name}: {size_mb:.2f} MB, joints {len(set(joint_names))}, "
        f"meshes {len(document.get('meshes', []))}, nodes {len(node_names)}, draco ok"
    )
    if size_mb > 2.0:
        raise RuntimeError(f"{path.name} is {size_mb:.2f} MB, above the 2 MB target")


def render_preview(stem: str) -> None:
    scene = bpy.context.scene
    # EEVEE/Vulkan crashes on the Intel UHD driver. CPU Cycles is the headless path.
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 640
    scene.render.resolution_y = 960
    scene.render.image_settings.file_format = "PNG"
    world = bpy.data.worlds.new("PreviewWorld")
    world.use_nodes = True
    tree = world.node_tree
    tree.nodes.clear()
    background = tree.nodes.new("ShaderNodeBackground")
    background.inputs["Color"].default_value = (0.83, 0.87, 0.85, 1)
    background.inputs["Strength"].default_value = 0.6
    output = tree.nodes.new("ShaderNodeOutputWorld")
    tree.links.new(background.outputs["Background"], output.inputs["Surface"])
    scene.world = world

    sun_data = bpy.data.lights.new("_preview_key", "SUN")
    sun_data.energy = 3.2
    sun_data.color = (1.0, 0.95, 0.88)
    sun_data.angle = math.radians(8)
    sun = bpy.data.objects.new("_preview_key", sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(48), 0, math.radians(-28))
    fill_data = bpy.data.lights.new("_preview_fill", "AREA")
    fill_data.energy = 80
    fill_data.color = (0.82, 0.9, 0.95)
    fill_data.size = 2.0
    fill = bpy.data.objects.new("_preview_fill", fill_data)
    scene.collection.objects.link(fill)
    fill.location = (1.2, -1.4, 1.3)

    cam_data = bpy.data.cameras.new("_preview_cam")
    cam_data.lens = 48
    cam = bpy.data.objects.new("_preview_cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (1.2, -1.95, 1.02)
    direction = Vector((0.0, 0.02, 0.9)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(PREVIEW_DIR / f"{stem}.png")
    bpy.ops.render.render(write_still=True)
    log(f"preview {scene.render.filepath}")


def build_one(spec: dict, HumanService, TargetService) -> Path:
    purge_scene()
    macro = TargetService.get_default_macro_info_dict()
    unknown = [key for key in spec["macro"] if key not in macro]
    if unknown:
        raise RuntimeError(f"MPFB macro keys missing: {unknown}; have {sorted(macro)}")
    for key, value in spec["macro"].items():
        macro[key] = value
    log(
        f"creating {spec['filename']} gender={spec['macro']['gender']} "
        f"muscle={spec['macro']['muscle']} target={spec['height_m']} m hair={spec['hair']}"
    )

    mesh = HumanService.create_human(
        mask_helpers=False,
        detailed_helpers=True,
        extra_vertex_groups=False,
        feet_on_ground=True,
        scale=0.1,
        macro_detail_dict=macro,
    )
    arm = HumanService.add_builtin_rig(mesh, "mixamo", import_weights=True)
    if arm is None:
        raise RuntimeError("add_builtin_rig returned no armature")

    apply_shape_keys(mesh)
    for modifier in list(mesh.modifiers):
        if modifier.type != "ARMATURE":
            mesh.modifiers.remove(modifier)

    flatten_groin(mesh)
    pin_to_head(mesh)
    fit_height(arm, mesh, spec["height_m"])
    mesh.data.update()

    skin = principled("Skin", spec["skin"], 0.62, 0.32, False)
    teeth = principled("Teeth", (0.93, 0.91, 0.86), 0.38, 0.4, False)
    tongue = principled("Tongue", (0.72, 0.45, 0.44), 0.55, 0.25, False)
    gown_mat = principled("Gown", spec["gown"], 0.85, 0.12, True)
    shorts_mat = principled("Shorts", spec["shorts"], 0.85, 0.12, True)
    hair_mat = principled("Hair", (0.28, 0.16, 0.11), 0.65, 0.18, True)
    eye_mat = principled("Eyes", (0.90, 0.89, 0.86), 0.18, 0.5, False)
    iris_mat = principled("Iris", (0.18, 0.10, 0.06), 0.12, 0.62, False)
    pupil_mat = principled("Pupil", (0.015, 0.012, 0.012), 0.08, 0.7, False)
    brow_mat = principled("Brows", (0.16, 0.09, 0.06), 0.7, 0.12, True)

    specs = eye_specs(mesh)
    extract_shell(mesh, arm, "Eyes", eye_mat, helper_set(mesh, ("helper-l-eye", "helper-r-eye")), lambda _v, _n: 0.0)
    add_eye_details(mesh, arm, specs, iris_mat, pupil_mat)

    shirt, shorts = garment_sets(mesh, arm, spec["height_m"])
    gown = extract_shell(mesh, arm, "PatientGown", gown_mat, shirt, lambda _v, _n: 0.008)
    clothes = extract_shell(mesh, arm, "PatientClothes", shorts_mat, shorts, lambda _v, _n: 0.005)
    smooth_shell(gown, iterations=8, factor=0.55, boundary_only=True)
    smooth_shell(clothes, iterations=8, factor=0.55, boundary_only=True)
    eye_z = min(spec[0].z for spec in specs)
    eye_y = sum(spec[0].y for spec in specs) / len(specs)
    scalp = scalp_set(mesh, spec["hair"], eye_z, eye_y)
    hair = extract_shell(mesh, arm, "Hair", hair_mat, scalp, hair_offset(spec["hair"]))
    smooth_shell(hair, iterations=4, factor=0.35)
    add_brows(mesh, arm, [spec[0] for spec in specs], brow_mat)
    if spec["hair"] == "bun":
        add_bun(mesh, arm, scalp, hair_mat)

    drop_rigging_cages(mesh)
    assign_mouth_materials(mesh, skin, teeth, tongue)
    paint_skin(mesh)
    shade_smooth(mesh)

    stem = spec["filename"].removesuffix(".glb")
    mesh.name = stem
    mesh.data.name = stem
    arm.name = f"{stem}.rig"
    arm.data.name = stem
    assert_rig(arm, mesh)

    path = OUT_DIR / spec["filename"]
    export_glb(path, arm)
    inspect_glb(path)
    if PREVIEW:
        try:
            render_preview(stem)
        except Exception as exc:
            log(f"preview skipped ({exc})")
    return path


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    HumanService, TargetService, AssetService = enable_mpfb()
    log_installed_assets(AssetService)
    written = [build_one(spec, HumanService, TargetService) for spec in PRESETS]
    log("done " + ", ".join(str(path.relative_to(ROOT)) for path in written))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        log(f"FAILED {exc}")
        raise
