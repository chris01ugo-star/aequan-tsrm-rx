"""Export eight Z-Anatomy districts to Draco-compressed GLB for the web viewer.

Run with Blender 5.3:
  blender.exe --background --python scripts/export_anatomy_districts.py

CC BY-NC meshes (kidney, inner ear, brain) are never selected. Each bone or
organ stays a separate mesh so the viewer can raycast it. Blender 5.3 names
the Draco position setting ``export_draco_position_quantization``; the script
sets that value to 12, which is the 5.3 name of the requested position quantize.
"""

from __future__ import annotations

import json
import os
import re
import sys
import traceback
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "models" / "anatomy"
BLEND = Path(r"C:\Users\chris\Desktop\z-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend")

NC_TERMS = (
    "kidney",
    "renal",
    "cochlea",
    "vestibul",
    "semicircular",
    "malleus",
    "incus",
    "stapes",
    "tympanic",
    "inner ear",
    "brain",
    "cerebr",
    "gyrus",
    "sulcus",
    "white matter",
    "fornix",
    "hippocampus",
    "amygdal",
    "putamen",
    "thalamus",
    "cerebell",
)
REJECT_SUFFIX = re.compile(r"(\.j|\.i|\.t|\.o\d*[lr])$", re.IGNORECASE)
SMALL_BONE = re.compile(
    r"scaphoid|lunate bone|triquetrum|pisiform|trapezium|trapezoid|capitate|hamate|"
    r"cuneiform|navicular|cuboid|phalanx|metacarpal bone|metatarsal bone|patella",
    re.IGNORECASE,
)
MIN_FACES = 24
TRIANGLE_BUDGET = 52000
ORDINALS = (
    "First",
    "Second",
    "Third",
    "Fourth",
    "Fifth",
    "Sixth",
    "Seventh",
    "Eighth",
    "Ninth",
    "Tenth",
    "Eleventh",
    "Twelfth",
)

MATERIALS = {
    "bone": ((0.925, 0.898, 0.847, 1.0), 0.62, 1.0),
    "cartilage": ((0.843, 0.902, 0.918, 1.0), 0.48, 1.0),
    "muscle": ((0.788, 0.698, 0.690, 1.0), 0.68, 1.0),
    "heart": ((0.553, 0.290, 0.282, 1.0), 0.5, 1.0),
    "lung": ((0.788, 0.745, 0.706, 1.0), 0.72, 0.42),
    "viscera": ((0.690, 0.537, 0.502, 1.0), 0.66, 0.72),
}


def ribs(start: int, end: int) -> list[str]:
    names = []
    for index in range(start, end + 1):
        for side in ("r", "l"):
            names.append(f"{ORDINALS[index - 1]} rib.{side}")
    return names


def costal_cartilages(start: int, end: int) -> list[str]:
    names = []
    for index in range(start, end + 1):
        word = ORDINALS[index - 1].lower()
        for side in ("r", "l"):
            names.append(f"Costal cartilage of {word} rib.{side}")
    return names


def vertebrae(prefix: str, start: int, end: int) -> list[str]:
    return [f"Vertebra {prefix}{index}" for index in range(start, end + 1)]


def discs(levels: list[str]) -> list[str]:
    return [f"Intervertebral disc {left}-{right}" for left, right in zip(levels, levels[1:])]


def foot_phalanges() -> list[str]:
    names = []
    fingers = ("first", "second", "third", "fourth", "fifth")
    for kind in ("Proximal", "Middle", "Distal"):
        for finger in fingers:
            if kind == "Middle" and finger == "first":
                continue
            names.append(f"{kind} phalanx of {finger} finger of foot.r")
    return names


THORACIC_LEVELS = [f"T{index}" for index in range(1, 13)] + ["L1"]
ABDOMEN_LEVELS = ["T11", "T12"] + [f"L{index}" for index in range(1, 6)] + ["S1"]
SPINE_LEVELS = ["T12"] + [f"L{index}" for index in range(1, 6)] + ["S1"]

LUNGS = [
    "Superior lobe of right lung",
    "Middle lobe of right lung",
    "Inferior lobe of right lung",
    "Superior lobe of left lung",
    "Inferior lobe of left lung",
]
HEART = ["Right atrium", "Left atrium", "Right ventricle", "Left ventricle"]
LIVER = [
    "Posterior segment of liver (I)",
    "Left posterior lateral segment of liver (II)",
    "Left anterior lateral segment of liver (III)",
    "Left medial segment of liver (IV)",
    "Anterior medial segment of liver (V)",
    "Anterior lateral segment of liver (VI)",
    "Posterior lateral segment of liver (VII)",
    "Posterior medial segment of liver (VIII)",
]
CARPALS = [
    "Scaphoid bone.r",
    "Lunate bone.r",
    "Triquetrum bone.r",
    "Pisiform bone.r",
    "Trapezium bone.r",
    "Trapezoid bone.r",
    "Capitate bone.r",
    "Hamate bone.r",
]
METACARPALS = [f"{ORDINALS[index]} metacarpal bone.r" for index in range(5)]
METATARSALS = [f"{ORDINALS[index]} metatarsal bone.r" for index in range(5)]

DISTRICTS: dict[str, list[str]] = {
    "torace": (
        vertebrae("T", 1, 12)
        + discs(THORACIC_LEVELS)
        + ribs(1, 12)
        + costal_cartilages(1, 12)
        + ["Manubrium of sternum", "Body of sternum", "Xiphoid process", "Clavicle.r", "Clavicle.l", "Scapula.r", "Scapula.l", "Trachea"]
        + LUNGS
        + HEART
        + ["Pulmonary trunk", "Diaphragm"]
    ),
    "addome": (
        vertebrae("T", 11, 12)
        + vertebrae("L", 1, 5)
        + discs(ABDOMEN_LEVELS)
        + ["Sacrum", "Coccyx", "Hip bone.r", "Hip bone.l"]
        + ribs(10, 12)
        + LIVER
        + ["Stomach", "Duodenum", "Ascending colon", "Transverse colon", "Descending colon", "Sigmoid colon", "Spleen", "Psoas major.r", "Psoas major.l", "Diaphragm"]
    ),
    "rachide": (
        ["Vertebra T12"]
        + vertebrae("L", 1, 5)
        + discs(SPINE_LEVELS)
        + ["Sacrum", "Coccyx", "Twelfth rib.r", "Twelfth rib.l", "Hip bone.r", "Hip bone.l"]
    ),
    "spalla": ["Scapula.r", "Clavicle.r", "Humerus.r", "Glenoid labrum.r"],
    "polso": ["Radius.r", "Ulna.r", *CARPALS, *METACARPALS],
    "femore": ["Hip bone.r", "Femur.r", "Patella.r"],
    "piede": [
        "Talus.r",
        "Calcaneus.r",
        "Navicular bone.r",
        "Cuboid bone.r",
        "Medial cuneiform bone.r",
        "Intermediate cuneiform bone.r",
        "Lateral cuneiform bone.r",
        *METATARSALS,
        *foot_phalanges(),
    ],
    "caviglia": ["Tibia.r", "Fibula.r", "Talus.r", "Calcaneus.r", "Navicular bone.r", "Cuboid bone.r"],
}

CURVES_NOT_SOLID = (
    "Left main bronchus",
    "Right main bronchus",
    "Ascending aorta",
    "Thoracic aorta",
    "Abdominal aorta",
)


def forbidden(name: str) -> bool:
    low = name.lower()
    return any(term in low for term in NC_TERMS)


def layer_of(name: str) -> str:
    low = name.lower()
    if "psoas" in low or low == "diaphragm":
        return "muscle"
    if "cartilage" in low or "intervertebral disc" in low or "labrum" in low:
        return "cartilage"
    if "pulmonary trunk" in low or "aorta" in low:
        return "vessel"
    if any(token in low for token in ("lung", "lobe", "liver", "stomach", "duodenum", "colon", "spleen", "atrium", "ventricle", "trachea")):
        return "organ"
    return "bone"


def material_key(name: str, layer: str) -> str:
    low = name.lower()
    if layer == "vessel" or "atrium" in low or "ventricle" in low:
        return "heart"
    if "lung" in low or "lobe" in low:
        return "lung"
    if layer == "organ":
        return "viscera"
    if layer == "muscle":
        return "muscle"
    if layer == "cartilage":
        return "cartilage"
    return "bone"


def ensure_material(key: str) -> bpy.types.Material:
    name = f"aequan_{key}"
    existing = bpy.data.materials.get(name)
    if existing:
        return existing
    color, roughness, alpha = MATERIALS[key]
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    principled = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    principled.inputs["Base Color"].default_value = color
    principled.inputs["Roughness"].default_value = roughness
    principled.inputs["Metallic"].default_value = 0.0
    principled.inputs["Alpha"].default_value = alpha
    if alpha < 1 and hasattr(material, "blend_method"):
        material.blend_method = "BLEND"
    if alpha < 1 and hasattr(material, "surface_render_method"):
        material.surface_render_method = "BLENDED"
    return material


def triangle_count(mesh: bpy.types.Mesh) -> int:
    mesh.calc_loop_triangles()
    return len(mesh.loop_triangles)


def world_bounds(objects: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    low = Vector((1e9, 1e9, 1e9))
    high = Vector((-1e9, -1e9, -1e9))
    for obj in objects:
        for corner in obj.bound_box:
            point = obj.matrix_world @ Vector(corner)
            low.x, low.y, low.z = min(low.x, point.x), min(low.y, point.y), min(low.z, point.z)
            high.x, high.y, high.z = max(high.x, point.x), max(high.y, point.y), max(high.z, point.z)
    return low, high


def to_three(point: Vector) -> list[float]:
    """Blender Z-up, anterior -Y -> Three.js Y-up, anterior +Z."""
    return [round(point.x, 4), round(point.z, 4), round(-point.y, 4)]


def shade_smooth(mesh: bpy.types.Mesh) -> None:
    if hasattr(mesh, "shade_smooth"):
        mesh.shade_smooth()
        return
    for poly in mesh.polygons:
        poly.use_smooth = True


def decimate(obj: bpy.types.Object, ratio: float) -> None:
    if ratio >= 0.98:
        shade_smooth(obj.data)
        return
    modifier = obj.modifiers.new("Decimate", "DECIMATE")
    modifier.decimate_type = "COLLAPSE"
    modifier.ratio = max(0.02, min(1.0, ratio))
    if hasattr(modifier, "use_collapse_triangulate"):
        modifier.use_collapse_triangulate = True
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    baked = bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph))
    old = obj.data
    obj.modifiers.clear()
    baked.name = old.name
    obj.data = baked
    if old.users == 0:
        bpy.data.meshes.remove(old)
    shade_smooth(obj.data)


def plan_targets(found: list[tuple[str, int]]) -> dict[str, int]:
    """`found` counts are triangles. Only carpal and tarsal bones stay untouched."""
    flexible = []
    protected = 0
    for name, triangles in found:
        if SMALL_BONE.search(name):
            protected += triangles
        else:
            flexible.append((name, triangles))
    budget = max(4000, TRIANGLE_BUDGET - protected)
    flex_sum = sum(triangles for _, triangles in flexible) or 1
    ratio = 1.0 if flex_sum <= budget else budget / flex_sum
    targets = {}
    for name, triangles in found:
        if SMALL_BONE.search(name):
            targets[name] = triangles
            continue
        targets[name] = max(160, int(triangles * ratio))
    return targets


def bake_object(src: bpy.types.Object, name: str) -> bpy.types.Object:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(src.evaluated_get(depsgraph))
    mesh.transform(src.matrix_world)
    mesh.name = name
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    layer = layer_of(name)
    obj["layer"] = layer
    obj["anatomicalName"] = name
    mesh["layer"] = layer
    mesh["anatomicalName"] = name
    obj.data.materials.append(ensure_material(material_key(name, layer)))
    return obj


def center_objects(objects: list[bpy.types.Object]) -> None:
    low, high = world_bounds(objects)
    center = (low + high) / 2
    shift = Matrix.Translation(-center)
    for obj in objects:
        obj.data.transform(shift)
        obj.data.update()


def export_glb(path: Path, objects: list[bpy.types.Object]) -> None:
    for obj in bpy.data.objects:
        obj.select_set(False)
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    properties = {prop.identifier for prop in bpy.ops.export_scene.gltf.get_rna_type().properties}
    kwargs = {
        "filepath": str(path),
        "export_format": "GLB",
        "use_selection": True,
        "export_apply": True,
        "export_yup": True,
        "export_extras": True,
        "export_animations": False,
        "export_cameras": False,
        "export_lights": False,
        "export_draco_mesh_compression_enable": True,
        "export_draco_mesh_compression_level": 6,
    }
    if "export_draco_mesh_compression_quantization_position" in properties:
        kwargs["export_draco_mesh_compression_quantization_position"] = 12
    else:
        kwargs["export_draco_position_quantization"] = 12
    bpy.ops.export_scene.gltf(**kwargs)


def inspect_glb(path: Path) -> dict:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    imported = [obj for obj in bpy.data.objects if obj not in before and obj.type == "MESH"]
    blocked = []
    meshes = []
    triangles = 0
    for obj in imported:
        label = obj.get("anatomicalName") or obj.name
        if forbidden(obj.name) or forbidden(str(label)):
            blocked.append(obj.name)
        count = triangle_count(obj.data)
        triangles += count
        meshes.append({"name": str(label), "layer": str(obj.get("layer") or layer_of(str(label))), "triangles": count})
    low, high = world_bounds(imported) if imported else (Vector(), Vector())
    for obj in imported:
        mesh = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    meshes.sort(key=lambda item: item["name"].lower())
    return {
        "meshCount": len(meshes),
        "triangleCount": triangles,
        "blocked": blocked,
        "meshes": meshes,
        "bounds": {"min": [round(v, 4) for v in low], "max": [round(v, 4) for v in high]},
    }


def build_district(
    district: str, names: list[str], budget: int
) -> tuple[list[bpy.types.Object], list[str], list[tuple[bpy.types.Object, str]]]:
    global TRIANGLE_BUDGET
    previous = TRIANGLE_BUDGET
    TRIANGLE_BUDGET = budget
    missing = []
    staged = []
    for name in names:
        if forbidden(name):
            raise RuntimeError(f"Selector hit a CC BY-NC name: {name}")
        src = bpy.data.objects.get(name)
        if src is None or src.type != "MESH" or REJECT_SUFFIX.search(name) or len(src.data.polygons) < MIN_FACES:
            missing.append(name)
            continue
        staged.append((name, triangle_count(src.data)))
    targets = plan_targets(staged)
    objects = []
    renamed: list[tuple[bpy.types.Object, str]] = []
    try:
        for name, _faces in staged:
            src = bpy.data.objects[name]
            src.name = f"__hold__{name}"
            renamed.append((src, name))
        for src, name in renamed:
            obj = bake_object(src, name)
            target = targets[name]
            current = max(1, len(obj.data.polygons))
            if target < current:
                decimate(obj, target / current)
            else:
                shade_smooth(obj.data)
            objects.append(obj)
        if objects:
            center_objects(objects)
    except Exception:
        discard(objects)
        for src, name in renamed:
            src.name = name
        TRIANGLE_BUDGET = previous
        raise
    TRIANGLE_BUDGET = previous
    return objects, missing, renamed


def discard(objects: list[bpy.types.Object]) -> None:
    for obj in objects:
        mesh = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if mesh and mesh.users == 0:
            bpy.data.meshes.remove(mesh)


def write_license() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    text = """# Modelli anatomici 3D

I soli file `.glb` in questa cartella sono opere derivate, ridotte e riorganizzate per distretto, distribuite sotto **CC BY-SA 4.0**.

Attribuzioni obbligatorie:

- `BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan` — https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- `Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0` — https://www.z-anatomy.com

Gli asset **CC BY-NC** di Z-Anatomy sono stati esclusi in modo esplicito e non sono presenti in nessun `.glb`. Rientrano in questa esclusione reni e pelvi renale, orecchio interno (coclea, vestibolo, canali semicircolari, martello, incudine, staffa, membrana timpanica) ed encefalo (cervello, cervelletto, giro, solco, sostanza bianca, fornice, ippocampo, amigdala, putamen, talamo).

Il codice applicativo e i contenuti didattici della piattaforma AEQUAN restano proprietari e non sono coperti da questa licenza.
"""
    (OUT_DIR / "LICENSE.md").write_text(text, encoding="utf-8")


def confirm_anterior() -> str:
    sternum = bpy.data.objects.get("Body of sternum")
    vertebra = bpy.data.objects.get("Vertebra T6")
    if sternum is None or vertebra is None:
        raise RuntimeError("Cannot verify the anterior axis: sternum or T6 is missing.")
    sternum_y = (sternum.matrix_world.translation).y
    vertebra_y = (vertebra.matrix_world.translation).y
    if sternum_y < vertebra_y:
        return f"anterior -Y confirmed (sternum Y {sternum_y:.3f} < T6 Y {vertebra_y:.3f}); glTF Y-up maps it to +Z"
    raise RuntimeError(
        f"Unexpected anterior axis: sternum Y {sternum_y:.3f}, T6 Y {vertebra_y:.3f}. Export stopped before writing a mirrored model."
    )


def main() -> None:
    addon_utils = __import__("addon_utils")
    addon_utils.enable("io_scene_gltf2")
    if Path(bpy.data.filepath).name != BLEND.name:
        if not BLEND.exists():
            raise RuntimeError(f"Blend not found: {BLEND}")
        bpy.ops.wm.open_mainfile(filepath=str(BLEND))
    print(confirm_anterior())
    write_license()
    manifest = {
        "orientation": {"up": "+Y", "anterior": "+Z", "origin": "bbox center", "scaleMeters": 1},
        "ncTerms": list(NC_TERMS),
        "curvesNotExported": list(CURVES_NOT_SOLID),
        "districts": [],
    }
    failures = []
    for district, names in DISTRICTS.items():
        print(f"\n=== {district} ({len(names)} requested) ===")
        path = OUT_DIR / f"{district}.glb"
        record = None
        for budget in (TRIANGLE_BUDGET, 40000):
            objects, missing, renamed = build_district(district, names, budget)
            if not objects:
                for src, original in renamed:
                    src.name = original
                failures.append(f"{district}: no meshes")
                print("  no meshes")
                break
            baked_tris = sum(triangle_count(obj.data) for obj in objects)
            try:
                export_glb(path, objects)
            finally:
                discard(objects)
                for src, original in renamed:
                    src.name = original
            size = path.stat().st_size
            print(f"  budget {budget} -> {size / 1024:.0f} KB, {baked_tris} tris")
            fits = size <= int(1.5 * 1024 * 1024) and baked_tris <= 65000
            if fits or budget == 40000:
                check = inspect_glb(path)
                if check["blocked"]:
                    failures.append(f"{district}: NC meshes {check['blocked']}")
                record = {
                    "file": f"{district}.glb",
                    "sizeKB": round(size / 1024, 1),
                    "meshCount": check["meshCount"],
                    "triangleCount": check["triangleCount"],
                    "bounds": check["bounds"],
                    "ncCheckPassed": not check["blocked"],
                    "meshes": check["meshes"],
                    "missing": missing,
                }
                break
        if record:
            manifest["districts"].append(record)
            print(
                f"  {record['file']}: {record['sizeKB']} KB, {record['meshCount']} meshes, "
                f"{record['triangleCount']} tris, nc={record['ncCheckPassed']}, missing={len(record['missing'])}"
            )
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("\nDISTRICT TABLE")
    print(f"{'file':<16} {'KB':>8} {'meshes':>7} {'tris':>8} {'NC':>5}  structures")
    for district in manifest["districts"]:
        names = [item["name"] for item in district["meshes"]]
        preview = ", ".join(names[:6])
        if len(names) > 6:
            preview += f", +{len(names) - 6}"
        flag = "ok" if district["ncCheckPassed"] else "FAIL"
        print(f"{district['file']:<16} {district['sizeKB']:>8} {district['meshCount']:>7} {district['triangleCount']:>8} {flag:>5}  {preview}")
        if district["missing"]:
            print("  missing: " + "; ".join(district["missing"]))
    if failures or len(manifest["districts"]) != 8 or any(not item["ncCheckPassed"] for item in manifest["districts"]):
        print("EXPORT FAILED")
        for failure in failures:
            print(" -", failure)
        sys.exit(1)
    print("EXPORT OK")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
