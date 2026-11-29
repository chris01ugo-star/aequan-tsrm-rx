import * as THREE from "three";
import { createHeadDisplay, type StudioLook } from "@/lib/room3dMaterials";

const ERECT_Y = 128;
/** Parete di fondo oltre il lettino (che arriva a z = 152), così nessuna postura la attraversa. */
const BACK_Z = 172;
/** Layer visibili solo nelle viste di planning (2) o solo nella vista prospettica (3). */
export const PLAN_LAYER = 2;
export const ROOM_ONLY_LAYER = 3;
/** Griglia verticale vista solo dalla camera sagittale. */
export const SIDE_LAYER = 4;

function roomOnly(...objects: THREE.Object3D[]) {
  objects.forEach((object) => object.traverse((node) => node.layers.set(ROOM_ONLY_LAYER)));
}

function radiationSign(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D non disponibile");
  ctx.fillStyle = "#f7f4ea";
  ctx.fillRect(0, 0, 256, 320);
  ctx.fillStyle = "#f2c230";
  ctx.beginPath();
  ctx.moveTo(128, 22);
  ctx.lineTo(236, 206);
  ctx.lineTo(20, 206);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#141a18";
  ctx.stroke();
  ctx.fillStyle = "#141a18";
  ctx.beginPath();
  ctx.arc(128, 140, 9, 0, Math.PI * 2);
  ctx.fill();
  for (let k = 0; k < 3; k += 1) {
    const a = -Math.PI / 2 + (k * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(128, 140);
    ctx.arc(128, 140, 44, a - 0.5, a + 0.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.font = "bold 30px Inter, Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("ZONA", 128, 254);
  ctx.fillText("CONTROLLATA", 128, 292);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export type RoomEquipment = {
  stand: THREE.Group;
  table: THREE.Group;
  tube: THREE.Group;
  column: THREE.Group;
  aecGroup: THREE.Group;
  chamberRight: THREE.Mesh;
  chamberCenter: THREE.Mesh;
  chamberLeft: THREE.Mesh;
  beam: THREE.Mesh;
  field: THREE.LineLoop;
  laser: THREE.LineSegments;
  laserGlow: THREE.Mesh;
  centralRay: THREE.Line;
  focus: THREE.Mesh;
  bladeLeft: THREE.Mesh;
  bladeRight: THREE.Mesh;
  bladeTop: THREE.Mesh;
  bladeBottom: THREE.Mesh;
  led: THREE.MeshStandardMaterial;
  paintDisplay: (sid: number, cc: number, ml: number) => void;
  grid: THREE.GridHelper;
  dispose: () => void;
};

type Track = (geometry: THREE.BufferGeometry) => THREE.BufferGeometry;

function box(track: Track, size: [number, number, number], material: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(size[0], size[1], size[2])), material);
  mesh.position.set(x, y, z);
  return mesh;
}

/** Sala, stativo, lettino, sospensione e fascio. Le pose arrivano da `roomScene`. */
export function createEquipment(scene: THREE.Scene, look: StudioLook, track: Track): RoomEquipment {
  const extras: THREE.Material[] = [];
  const extraTextures: THREE.Texture[] = [];
  const own = <T extends THREE.Material>(material: T) => {
    extras.push(material);
    return material;
  };

  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(420, 360)), look.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const metric: number[] = [-40, 0.22, -16, 40, 0.22, -16];
  for (let tick = -40; tick <= 40; tick += 10) metric.push(tick, 0.22, -18, tick, 0.22, -14);
  const metricGeo = track(new THREE.BufferGeometry());
  metricGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(metric), 3));
  const metricLine = new THREE.LineSegments(metricGeo, own(new THREE.LineBasicMaterial({ color: 0x8ea097 })));
  scene.add(metricLine);

  const grid = new THREE.GridHelper(400, 40, 0x9fb2aa, 0xd2dcd7);
  grid.position.y = 0.1;
  grid.layers.set(PLAN_LAYER);
  scene.add(grid);
  const axisGeo = track(new THREE.BufferGeometry());
  axisGeo.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array([0, 0.14, -170, 0, 0.14, 50]), 3),
  );
  const axisLine = new THREE.Line(axisGeo, own(new THREE.LineBasicMaterial({ color: 0x1d5c4b })));
  axisLine.layers.set(PLAN_LAYER);
  scene.add(axisLine);
  const sideGrid = new THREE.GridHelper(400, 40, 0x9fb2aa, 0xd2dcd7);
  sideGrid.rotation.z = Math.PI / 2;
  sideGrid.position.set(-90, 120, 0);
  sideGrid.layers.set(SIDE_LAYER);
  scene.add(sideGrid);

  const bandMat = own(new THREE.MeshStandardMaterial({ color: 0x9bb8ad, roughness: 0.6 }));
  scene.add(box(track, [400, 0.3, 10], bandMat, 0, 0.15, 165));
  scene.add(box(track, [400, 0.3, 10], bandMat, 0, 0.15, -165));
  const safeZone = new THREE.Mesh(
    track(new THREE.RingGeometry(46, 48, 64)),
    own(new THREE.MeshBasicMaterial({ color: 0x9bb8ad, transparent: true, opacity: 0.7 })),
  );
  safeZone.rotation.x = -Math.PI / 2;
  safeZone.position.set(0, 0.2, -36);
  scene.add(safeZone);
  const bands = scene.children.slice(-3);

  const ceiling = new THREE.Mesh(
    track(new THREE.PlaneGeometry(420, 360)),
    own(new THREE.MeshStandardMaterial({ color: 0xf4f6f4, roughness: 0.92 })),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 248;
  ceiling.layers.set(ROOM_ONLY_LAYER);
  scene.add(ceiling);
  const panelMat = own(
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfffbf2, emissiveIntensity: 1.1, roughness: 0.4 }),
  );
  for (const [px, pz] of [
    [-90, -100],
    [-90, 10],
    [90, -100],
    [90, 10],
  ]) {
    const panel = box(track, [60, 1, 60], panelMat, px, 247.4, pz);
    panel.layers.set(ROOM_ONLY_LAYER);
    scene.add(panel);
  }

  const wallMat = own(new THREE.MeshStandardMaterial({ color: 0xeef1ee, roughness: 0.9 }));
  const lowerMat = own(new THREE.MeshStandardMaterial({ color: 0xdbe6e1, roughness: 0.85 }));
  const skirtMat = own(new THREE.MeshStandardMaterial({ color: 0x1d5c4b, roughness: 0.6 }));
  const back = new THREE.Mesh(track(new THREE.PlaneGeometry(420, 248)), wallMat);
  back.rotation.y = Math.PI;
  back.position.set(0, 124, BACK_Z);
  back.receiveShadow = true;
  scene.add(back);
  scene.add(box(track, [420, 100, 0.6], lowerMat, 0, 50, BACK_Z - 0.4));
  scene.add(box(track, [420, 2, 1.4], look.brushed, 0, 100, BACK_Z - 0.8));
  scene.add(box(track, [420, 9, 1.6], skirtMat, 0, 4.5, BACK_Z - 0.9));

  const doorFrame = box(track, [100, 214, 3], look.brushed, -122, 107, BACK_Z - 1.6);
  const doorPanel = box(track, [92, 208, 4], own(new THREE.MeshStandardMaterial({ color: 0xe4e9e6, roughness: 0.5 })), -122, 105, BACK_Z - 3);
  doorPanel.castShadow = true;
  const doorHandle = box(track, [3, 26, 3], look.anthracite, -84, 104, BACK_Z - 5.6);
  const signTexture = radiationSign();
  extraTextures.push(signTexture);
  const sign = new THREE.Mesh(track(new THREE.PlaneGeometry(24, 30)), own(new THREE.MeshBasicMaterial({ map: signTexture })));
  sign.rotation.y = Math.PI;
  sign.position.set(-122, 152, BACK_Z - 5.2);
  const warnLamp = box(track, [34, 9, 4], look.lamp, -122, 226, BACK_Z - 2.4);
  scene.add(doorFrame, doorPanel, doorHandle, sign, warnLamp);

  const cabinet = new THREE.Group();
  cabinet.position.set(118, 0, BACK_Z - 22);
  cabinet.add(box(track, [92, 86, 40], look.medicalWhite, 0, 43, 0));
  cabinet.add(box(track, [96, 3, 44], look.carbon, 0, 87.5, -1));
  for (const dx of [-23, 23]) cabinet.add(box(track, [44, 1.2, 0.6], look.brushed, dx, 74, -20.4));
  cabinet.add(box(track, [80, 54, 22], look.medicalWhite, 0, 170, 8));
  cabinet.add(box(track, [16, 30, 8], own(new THREE.MeshStandardMaterial({ color: 0xc8d9e4, roughness: 0.7 })), -22, 104, 6));
  cabinet.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh) mesh.castShadow = true;
  });
  scene.add(cabinet);
  const lowerBand = scene.children.filter((node) => node !== floor && node.position.z > BACK_Z - 2 && node.position.z < BACK_Z + 1);
  roomOnly(...bands, back, ...lowerBand, doorFrame, doorPanel, doorHandle, sign, warnLamp, cabinet);

  const control = new THREE.Group();
  control.position.set(-188, 0, -20);
  scene.add(control);
  const sideWall = new THREE.Mesh(track(new THREE.PlaneGeometry(360, 248)), wallMat);
  sideWall.rotation.y = Math.PI / 2;
  sideWall.position.set(0, 124, 18);
  control.add(sideWall);
  const sideLower = box(track, [0.6, 90, 360], lowerMat, 0.4, 45, 18);
  const sideSkirt = box(track, [1.6, 9, 360], skirtMat, 0.9, 4.5, 18);
  control.add(sideLower, sideSkirt);
  const frame = box(track, [2.2, 78, 118], look.brushed, 1.2, 132, 0);
  control.add(frame);
  const glass = new THREE.Mesh(track(new THREE.PlaneGeometry(108, 68)), look.leadGlass);
  glass.rotation.y = Math.PI / 2;
  glass.position.set(2.4, 132, 0);
  glass.renderOrder = 3;
  control.add(glass);
  const consoleDesk = box(track, [16, 8, 70], look.anthracite, -10, 96, 0);
  const monitor = box(track, [2, 22, 36], look.screen, -16, 118, 0);
  control.add(consoleDesk, monitor);
  const lamp = new THREE.Mesh(track(new THREE.BoxGeometry(3, 8, 28)), look.lamp);
  lamp.position.set(3, 176, 78);
  control.add(lamp);
  roomOnly(control);

  const stand = new THREE.Group();
  scene.add(stand);
  const column = box(track, [9, 214, 12], look.brushed, 30, 107, 10);
  column.castShadow = true;
  const guide = box(track, [2.2, 188, 1.4], look.anthracite, 24.2, 110, 10);
  const carriage = box(track, [46, 8, 10], look.medicalWhite, 4, ERECT_Y, 6);
  carriage.castShadow = true;
  const frameDet = box(track, [48, 48, 4], look.anthracite, 0, ERECT_Y, 3.2);
  const detector = new THREE.Mesh(track(new THREE.BoxGeometry(43, 43, 0.8)), look.detectorFace);
  detector.position.set(0, ERECT_Y, 1.1);
  const ledMat = own(
    new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 1.15,
      roughness: 0.35,
    }),
  );
  const ledBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.8, 28, 0.8)), ledMat);
  ledBar.position.set(-22.4, ERECT_Y, 2.2);
  const handleGeo = track(new THREE.TorusGeometry(5.5, 0.7, 6, 10, Math.PI));
  const handleL = new THREE.Mesh(handleGeo, look.anthracite);
  const handleR = new THREE.Mesh(handleGeo, look.anthracite);
  handleL.position.set(-24, ERECT_Y - 6, -2);
  handleR.position.set(24, ERECT_Y - 6, -2);
  handleL.rotation.z = Math.PI / 2;
  handleR.rotation.z = -Math.PI / 2;
  const chin = box(track, [18, 1.4, 5], look.brushed, 0, ERECT_Y + 36, -7);
  stand.add(column, guide, carriage, frameDet, detector, ledBar, handleL, handleR, chin);

  const chamberGeo = track(new THREE.PlaneGeometry(6.2, 10.4));
  const chamberMat = () =>
    own(
      new THREE.MeshBasicMaterial({
        color: 0x7fc4ad,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
  const chamberRight = new THREE.Mesh(chamberGeo, chamberMat());
  const chamberCenter = new THREE.Mesh(chamberGeo, chamberMat());
  const chamberLeft = new THREE.Mesh(chamberGeo, chamberMat());
  chamberRight.position.set(-9, -3, 0.4);
  chamberCenter.position.set(0, -7.5, 0.4);
  chamberLeft.position.set(9, -3, 0.4);
  const aecGroup = new THREE.Group();
  aecGroup.add(chamberRight, chamberCenter, chamberLeft);
  scene.add(aecGroup);

  const table = new THREE.Group();
  scene.add(table);
  const pedestal = box(track, [36, 70, 36], look.anthracite, 0, 40, 16);
  pedestal.castShadow = true;
  const pedalL = box(track, [10, 1.2, 6], look.anthracite, -16, 2, 28);
  const pedalR = box(track, [10, 1.2, 6], look.anthracite, 16, 2, 28);
  const top = box(track, [78, 2.2, 272], look.carbon, 0, 82, 16);
  const railL = box(track, [2.2, 2, 258], look.brushed, 37, 84, 16);
  const railR = box(track, [2.2, 2, 258], look.brushed, -37, 84, 16);
  const mattress = box(track, [64, 1.5, 250], look.slate, 0, 84.1, 16);
  const pillow = box(track, [36, 3.2, 22], look.slate, 0, 86.2, -92);
  const bolster = box(track, [32, 2.2, 16], look.slate, 0, 85.6, 78);
  const drawer = box(track, [10, 7, 46], look.anthracite, 34, 72, 20);
  table.add(pedestal, pedalL, pedalR, top, railL, railR, mattress, pillow, bolster, drawer);
  table.visible = false;

  const ceilingRail = box(track, [16, 6, 300], look.brushed, 0, 236, -40);
  const crossRail = box(track, [160, 5, 12], look.brushed, 0, 228, -40);
  ceilingRail.layers.set(ROOM_ONLY_LAYER);
  crossRail.layers.set(ROOM_ONLY_LAYER);
  scene.add(ceilingRail, crossRail);

  const suspension = new THREE.Group();
  scene.add(suspension);
  const sleeve = new THREE.Mesh(track(new THREE.CylinderGeometry(3.2, 3.4, 1, 12)), look.medicalWhite);
  sleeve.position.y = 0.28;
  const mid = new THREE.Mesh(track(new THREE.CylinderGeometry(2.3, 2.5, 1, 12)), look.brushed);
  const inner = new THREE.Mesh(track(new THREE.CylinderGeometry(1.5, 1.6, 1, 10)), look.anthracite);
  inner.position.y = -0.28;
  suspension.add(sleeve, mid, inner);

  const tube = new THREE.Group();
  scene.add(tube);
  const housing = new THREE.Mesh(track(new THREE.CylinderGeometry(8.6, 9.4, 22, 20)), look.medicalWhite);
  housing.rotation.x = Math.PI / 2;
  housing.position.z = 16;
  housing.castShadow = true;
  const cuff = new THREE.Mesh(track(new THREE.CylinderGeometry(8, 9, 10, 16)), look.anthracite);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.z = 4;
  const cable = new THREE.Mesh(
    track(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(
          Array.from({ length: 18 }, (_, index) => {
            const t = index / 17;
            return new THREE.Vector3(7 + Math.sin(t * Math.PI * 5) * 2.4, 2 + t * 54, 16 + Math.cos(t * Math.PI * 5) * 2.4);
          }),
        ),
        48,
        0.7,
        5,
        false,
      ),
    ),
    look.anthracite,
  );
  const gripGeo = track(new THREE.CylinderGeometry(1.1, 1.1, 10, 8));
  const gripL = new THREE.Mesh(gripGeo, look.anthracite);
  const gripR = new THREE.Mesh(gripGeo, look.anthracite);
  gripL.rotation.z = Math.PI / 2;
  gripR.rotation.z = Math.PI / 2;
  gripL.position.set(-14, 0, 14);
  gripR.position.set(14, 0, 14);
  const display = createHeadDisplay();
  extraTextures.push(display.texture);
  const displayMat = own(new THREE.MeshBasicMaterial({ map: display.texture }));
  const displayMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(9, 3.6)), displayMat);
  displayMesh.position.set(9.4, 1.5, 16);
  displayMesh.rotation.y = Math.PI / 2;
  tube.add(housing, cuff, cable, gripL, gripR, displayMesh);

  const collimator = new THREE.Group();
  collimator.position.z = -12;
  tube.add(collimator);
  const collBody = box(track, [16, 13, 8], look.anthracite, 0, 0, 0);
  const window = new THREE.Mesh(
    track(new THREE.PlaneGeometry(7, 5.5)),
    own(
      new THREE.MeshBasicMaterial({
        color: 0xfff1c9,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
    ),
  );
  window.position.z = -4.1;
  const knobGeo = track(new THREE.CylinderGeometry(1.3, 1.3, 1.4, 10));
  const knobL = new THREE.Mesh(knobGeo, look.brushed);
  const knobR = new THREE.Mesh(knobGeo, look.brushed);
  knobL.rotation.z = Math.PI / 2;
  knobR.rotation.x = Math.PI / 2;
  knobL.position.set(-8.4, 2, 1);
  knobR.position.set(4, -7.2, 1);
  const lightBtn = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.7, 0.7, 0.45, 10)),
    own(new THREE.MeshStandardMaterial({ color: 0x2a4d78, roughness: 0.35 })),
  );
  lightBtn.position.set(6.2, 3.6, 4.2);
  const filterSlot = box(track, [7, 0.45, 1.1], look.slate, 0, 6.6, 1.5);
  const bladeH = track(new THREE.BoxGeometry(7.2, 0.45, 0.25));
  const bladeV = track(new THREE.BoxGeometry(0.45, 6.4, 0.25));
  const bladeTop = new THREE.Mesh(bladeH, look.medicalWhite);
  const bladeBottom = new THREE.Mesh(bladeH, look.medicalWhite);
  const bladeLeft = new THREE.Mesh(bladeV, look.medicalWhite);
  const bladeRight = new THREE.Mesh(bladeV, look.medicalWhite);
  collimator.add(collBody, window, knobL, knobR, lightBtn, filterSlot, bladeTop, bladeBottom, bladeLeft, bladeRight);

  tube.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh && mesh !== displayMesh) mesh.layers.set(1);
  });
  displayMesh.layers.set(1);

  const focus = new THREE.Mesh(track(new THREE.SphereGeometry(1.05, 12, 10)), look.mark);
  tube.add(focus);

  const beamGeo = track(new THREE.BufferGeometry());
  beamGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(15), 3));
  beamGeo.setAttribute("aAlong", new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 1]), 1));
  beamGeo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1]);
  const beam = new THREE.Mesh(beamGeo, look.beam);
  beam.frustumCulled = false;
  beam.renderOrder = 4;
  scene.add(beam);

  const fieldGeo = track(new THREE.BufferGeometry());
  fieldGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
  const field = new THREE.LineLoop(fieldGeo, look.field);
  field.frustumCulled = false;
  scene.add(field);

  const laserGeo = track(new THREE.BufferGeometry());
  laserGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
  const laser = new THREE.LineSegments(laserGeo, look.laser);
  laser.frustumCulled = false;
  scene.add(laser);
  const laserGlow = new THREE.Mesh(
    track(new THREE.CircleGeometry(3.6, 28)),
    own(
      new THREE.MeshBasicMaterial({
        color: 0xff3b30,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    ),
  );
  laserGlow.frustumCulled = false;
  laserGlow.renderOrder = 5;
  scene.add(laserGlow);

  const rayGeo = track(new THREE.BufferGeometry());
  rayGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  const centralRay = new THREE.Line(rayGeo, look.ray);
  centralRay.frustumCulled = false;
  scene.add(centralRay);

  return {
    stand,
    table,
    tube,
    column: suspension,
    aecGroup,
    chamberRight,
    chamberCenter,
    chamberLeft,
    beam,
    field,
    laser,
    laserGlow,
    centralRay,
    focus,
    bladeLeft,
    bladeRight,
    bladeTop,
    bladeBottom,
    led: ledMat,
    paintDisplay: display.paint,
    grid,
    dispose: () => {
      extras.forEach((material) => material.dispose());
      extraTextures.forEach((texture) => texture.dispose());
      for (const helper of [grid, sideGrid]) {
        helper.geometry.dispose();
        const helperMaterial = helper.material;
        if (Array.isArray(helperMaterial)) helperMaterial.forEach((material) => material.dispose());
        else helperMaterial.dispose();
      }
    },
  };
}
