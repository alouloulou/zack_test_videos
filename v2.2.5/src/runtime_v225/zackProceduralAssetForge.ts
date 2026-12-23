import * as THREE from "three";

/**
 * Production-grade code-first asset primitives for the boiler-room proof scene.
 * These are intentionally detailed, licensed-free fallback props when external GLBs are absent.
 * They are NOT intended to replace bespoke hero modelling in every story; scale, silhouette,
 * proportions, labels and material response must still be reviewed in the rendered scene.
 */
export type IndustrialPropKind = "steel-cabinet" | "fire-extinguisher" | "hard-toolbox" | "adjustable-wrench";

export interface IndustrialPropOptions {
  scale?: number;
  color?: number;
  label?: string;
}

const metal = (color: number, roughness = 0.42, metalness = 0.82) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
const rubber = (color = 0x24272b) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.02 });
const paint = (color: number, roughness = 0.36) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.28 });

function addMesh<T extends THREE.BufferGeometry>(
  parent: THREE.Object3D,
  geometry: T,
  material: THREE.Material,
  name: string,
  position: [number, number, number] = [0, 0, 0],
  rotation: [number, number, number] = [0, 0, 0],
): THREE.Mesh<T, THREE.Material> {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addBolt(parent: THREE.Object3D, position: [number, number, number], radius = 0.012, depth = 0.012, color = 0x87919b): void {
  const washer = addMesh(parent, new THREE.CylinderGeometry(radius * 1.65, radius * 1.65, depth * 0.35, 20), metal(0x39414a, 0.5, 0.8), "bolt-washer", position);
  washer.rotation.x = Math.PI / 2;
  const head = addMesh(parent, new THREE.CylinderGeometry(radius, radius, depth, 6), metal(color, 0.32, 0.9), "hex-bolt", [position[0], position[1], position[2] + depth * 0.42]);
  head.rotation.x = Math.PI / 2;
}

function makeLabelTexture(title: string, subtitle: string, accent = "#d79b32"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable while generating prop label.");
  ctx.fillStyle = "#e4e6e8";
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "#20262d";
  ctx.fillRect(0, 0, 512, 60);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 60, 512, 8);
  ctx.fillStyle = "#f4f4f0";
  ctx.font = "bold 34px Arial";
  ctx.textAlign = "left";
  ctx.fillText(title.toUpperCase().slice(0, 22), 28, 43);
  ctx.fillStyle = "#2c333b";
  ctx.font = "bold 25px Arial";
  ctx.fillText(subtitle.toUpperCase().slice(0, 28), 28, 124);
  ctx.strokeStyle = "#828a91";
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, 488, 232);
  ctx.fillStyle = "#69737d";
  ctx.font = "16px Arial";
  ctx.fillText("INSPECT BEFORE OPERATION  •  SERIAL 04-218", 28, 218);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** 1. Full-height industrial filing cabinet with separate drawers, pulls, locks, label plates and feet. */
export function createSteelCabinet(options: IndustrialPropOptions = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = "ProceduralSteelCabinet";
  const s = options.scale ?? 1;
  g.scale.setScalar(s);
  const shell = metal(options.color ?? 0x58616a, 0.64, 0.58);
  const dark = metal(0x252c33, 0.56, 0.62);
  const trim = metal(0x9ca5ad, 0.3, 0.86);
  const rubberMat = rubber();
  addMesh(g, new THREE.BoxGeometry(0.74, 1.58, 0.58), shell, "cabinet-carcass", [0, 0.83, 0]);
  addMesh(g, new THREE.BoxGeometry(0.77, 0.045, 0.61), trim, "cabinet-top-lip", [0, 1.64, 0]);
  addMesh(g, new THREE.BoxGeometry(0.72, 0.035, 0.57), dark, "cabinet-bottom-plinth", [0, 0.055, 0]);
  for (let i = 0; i < 4; i++) {
    const y = 0.28 + i * 0.36;
    addMesh(g, new THREE.BoxGeometry(0.69, 0.335, 0.035), paint(0x69737c, 0.55), `drawer-front-${i + 1}`, [0, y, 0.302]);
    addMesh(g, new THREE.BoxGeometry(0.48, 0.025, 0.022), trim, `drawer-pull-${i + 1}`, [0, y + 0.055, 0.332]);
    addMesh(g, new THREE.BoxGeometry(0.105, 0.055, 0.012), metal(0xc2c7ca, 0.24, 0.74), `drawer-label-${i + 1}`, [-0.205, y - 0.075, 0.329]);
    addMesh(g, new THREE.CylinderGeometry(0.012, 0.012, 0.012, 12), metal(0x171b1f, 0.28, 0.5), `drawer-lock-${i + 1}`, [0.255, y - 0.075, 0.333], [Math.PI / 2, 0, 0]);
    for (const x of [-0.30, 0.30]) addBolt(g, [x, y - 0.145, 0.327], 0.008, 0.008);
  }
  // Side ventilation slots and subtle pressed ribs.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      addMesh(g, new THREE.BoxGeometry(0.012, 0.012, 0.001), dark, `cabinet-vent-${side}-${i}`, [side * 0.374, 1.34 - i * 0.035, -0.02]);
    }
    for (let i = 0; i < 5; i++) {
      addMesh(g, new THREE.BoxGeometry(0.008, 1.28, 0.008), trim, `cabinet-side-rib-${side}-${i}`, [side * 0.374, 0.84, -0.22 + i * 0.10]);
    }
  }
  // Four adjustable feet.
  for (const x of [-0.29, 0.29]) for (const z of [-0.22, 0.22]) {
    addMesh(g, new THREE.CylinderGeometry(0.035, 0.04, 0.08, 20), dark, "cabinet-foot", [x, 0.015, z]);
    addMesh(g, new THREE.CylinderGeometry(0.045, 0.045, 0.012, 20), rubberMat, "cabinet-foot-pad", [x, -0.025, z]);
  }
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), new THREE.MeshStandardMaterial({ map: makeLabelTexture("Plant stores", "Maintenance records"), roughness: 0.76, metalness: 0.06 }));
  plaque.name = "cabinet-identification-plaque";
  plaque.position.set(0, 1.72, 0.01);
  g.add(plaque);
  return g;
}

/** 2. Portable red extinguisher with neck, valve, handle, pin, hose, nozzle, gauge and printed label. */
export function createFireExtinguisher(options: IndustrialPropOptions = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = "ProceduralFireExtinguisher";
  const s = options.scale ?? 1;
  g.scale.setScalar(s);
  const red = paint(options.color ?? 0x9e2524, 0.31);
  const steel = metal(0x9da5ad, 0.24, 0.9);
  const dark = metal(0x20262c, 0.48, 0.62);
  addMesh(g, new THREE.CylinderGeometry(0.135, 0.145, 0.69, 48, 1), red, "extinguisher-cylinder", [0, 0.52, 0]);
  addMesh(g, new THREE.SphereGeometry(0.135, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), red, "extinguisher-domed-shoulder", [0, 0.865, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.075, 0.105, 0.09, 32), red, "extinguisher-neck", [0, 0.92, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.052, 0.052, 0.055, 24), steel, "valve-stem", [0, 0.99, 0]);
  addMesh(g, new THREE.BoxGeometry(0.20, 0.035, 0.055), steel, "squeeze-lever", [0, 1.045, 0.005]);
  addMesh(g, new THREE.BoxGeometry(0.13, 0.11, 0.035), dark, "handle-grip", [0.105, 1.10, -0.01]);
  addMesh(g, new THREE.TorusGeometry(0.10, 0.012, 10, 28, Math.PI), steel, "carry-handle", [-0.04, 1.08, -0.02], [0, 0, Math.PI]);
  addMesh(g, new THREE.TorusGeometry(0.062, 0.008, 8, 24), steel, "safety-pin-loop", [-0.11, 1.01, 0.04], [Math.PI / 2, 0, 0]);
  // Flexible rubber hose with curved path and molded nozzle.
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.07, 0.98, 0), new THREE.Vector3(0.18, 0.88, 0.015),
    new THREE.Vector3(0.20, 0.62, 0.035), new THREE.Vector3(0.16, 0.39, 0.045),
    new THREE.Vector3(0.10, 0.34, 0.05),
  ]);
  addMesh(g, new THREE.TubeGeometry(hoseCurve, 36, 0.014, 10, false), rubber(0x1c2026), "extinguisher-hose");
  addMesh(g, new THREE.CylinderGeometry(0.025, 0.016, 0.12, 18), dark, "extinguisher-nozzle", [0.10, 0.29, 0.05], [0.25, 0, 0.16]);
  const gauge = new THREE.Group();
  gauge.position.set(-0.085, 1.035, 0.045);
  addMesh(gauge, new THREE.CylinderGeometry(0.047, 0.047, 0.026, 32), steel, "extinguisher-gauge-rim", [0, 0, 0], [Math.PI / 2, 0, 0]);
  addMesh(gauge, new THREE.CircleGeometry(0.038, 32), new THREE.MeshStandardMaterial({ color: 0xf0eee4, roughness: 0.34 }), "extinguisher-gauge-face", [0, 0, 0.015]);
  addMesh(gauge, new THREE.BoxGeometry(0.003, 0.026, 0.002), paint(0xc32222, 0.3), "extinguisher-gauge-needle", [0, 0.006, 0.02]);
  g.add(gauge);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.30), new THREE.MeshStandardMaterial({ map: makeLabelTexture("Fire control", "ABC powder", "#b52522"), roughness: 0.82 }));
  label.name = "extinguisher-instruction-label";
  label.position.set(0, 0.55, 0.145);
  g.add(label);
  addMesh(g, new THREE.CylinderGeometry(0.12, 0.12, 0.025, 32), dark, "extinguisher-base-ring", [0, 0.17, 0]);
  for (let i = 0; i < 3; i++) addMesh(g, new THREE.BoxGeometry(0.018, 0.018, 0.006), steel, `base-rivet-${i}`, [-0.06 + i * 0.06, 0.185, 0.125]);
  return g;
}

/** 3. Heavy-duty portable maintenance case with lid reveal, seam, latches, handle and corner guards. */
export function createHardToolbox(options: IndustrialPropOptions = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = "ProceduralHardToolbox";
  g.scale.setScalar(options.scale ?? 1);
  const shell = paint(options.color ?? 0x343b43, 0.48);
  const edge = metal(0x9aa3ac, 0.32, 0.82);
  const black = rubber();
  addMesh(g, new THREE.BoxGeometry(0.70, 0.25, 0.42), shell, "toolbox-lower-shell", [0, 0.17, 0]);
  addMesh(g, new THREE.BoxGeometry(0.70, 0.085, 0.42), shell, "toolbox-lid", [0, 0.335, 0]);
  addMesh(g, new THREE.BoxGeometry(0.72, 0.018, 0.44), edge, "toolbox-lid-edge", [0, 0.285, 0]);
  addMesh(g, new THREE.BoxGeometry(0.32, 0.025, 0.10), black, "toolbox-handle-grip", [0, 0.435, -0.005]);
  for (const x of [-0.18, 0.18]) {
    addMesh(g, new THREE.BoxGeometry(0.028, 0.09, 0.035), edge, "toolbox-handle-mount", [x, 0.395, 0]);
    addMesh(g, new THREE.BoxGeometry(0.065, 0.095, 0.03), edge, "toolbox-latch", [x, 0.26, 0.222]);
    addMesh(g, new THREE.BoxGeometry(0.018, 0.04, 0.012), black, "toolbox-latch-slot", [x, 0.26, 0.242]);
  }
  for (const x of [-0.32, 0.32]) for (const z of [-0.18, 0.18]) {
    const guard = addMesh(g, new THREE.BoxGeometry(0.07, 0.18, 0.07), edge, "toolbox-corner-guard", [x, 0.20, z]);
    guard.material = edge;
  }
  for (let i = 0; i < 8; i++) addBolt(g, [-0.30 + i * 0.085, 0.292, 0.225], 0.006, 0.006);
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.12), new THREE.MeshStandardMaterial({ map: makeLabelTexture("Maintenance", "Tool kit"), roughness: 0.72 }));
  plaque.position.set(0, 0.18, 0.214);
  plaque.name = "toolbox-id-plate";
  g.add(plaque);
  return g;
}

/** 4. Adjustable wrench built from an extruded mechanical silhouette and separate sliding jaw. */
export function createAdjustableWrench(options: IndustrialPropOptions = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = "ProceduralAdjustableWrench";
  g.scale.setScalar(options.scale ?? 1);
  const steel = metal(options.color ?? 0x9ca5ae, 0.24, 0.92);
  const darkSteel = metal(0x4d565f, 0.30, 0.9);
  const outline = new THREE.Shape();
  outline.moveTo(-0.055, -0.34);
  outline.quadraticCurveTo(-0.06, -0.39, -0.015, -0.40);
  outline.lineTo(0.045, -0.39);
  outline.quadraticCurveTo(0.08, -0.38, 0.075, -0.34);
  outline.lineTo(0.053, 0.18);
  outline.lineTo(0.13, 0.25);
  outline.lineTo(0.20, 0.25);
  outline.lineTo(0.20, 0.33);
  outline.lineTo(0.10, 0.33);
  outline.lineTo(0.035, 0.265);
  outline.lineTo(0.035, 0.40);
  outline.lineTo(-0.035, 0.40);
  outline.lineTo(-0.035, 0.265);
  outline.lineTo(-0.105, 0.33);
  outline.lineTo(-0.19, 0.33);
  outline.lineTo(-0.19, 0.25);
  outline.lineTo(-0.12, 0.25);
  outline.lineTo(-0.045, 0.18);
  outline.closePath();
  const hole = new THREE.Path();
  hole.absellipse(0.005, -0.27, 0.023, 0.035, 0, Math.PI * 2, true);
  outline.holes.push(hole);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(outline, { depth: 0.035, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.009, bevelThickness: 0.008, curveSegments: 12 }), steel);
  body.name = "wrench-forged-body";
  body.position.z = -0.0175;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  // Sliding jaw, worm screw and knurled adjustment wheel.
  addMesh(g, new THREE.BoxGeometry(0.115, 0.055, 0.048), darkSteel, "wrench-sliding-jaw", [0.075, 0.29, 0.008]);
  addMesh(g, new THREE.CylinderGeometry(0.036, 0.036, 0.065, 28), steel, "wrench-worm-wheel", [-0.045, 0.24, 0.027], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    addMesh(g, new THREE.BoxGeometry(0.007, 0.012, 0.071), darkSteel, `wrench-wheel-knurl-${i}`, [-0.045 + Math.cos(a) * 0.035, 0.24 + Math.sin(a) * 0.035, 0.027]);
  }
  // Subtle grip grooves down the handle.
  for (let i = 0; i < 9; i++) addMesh(g, new THREE.BoxGeometry(0.09, 0.003, 0.038), darkSteel, `wrench-handle-groove-${i}`, [0.005, -0.08 - i * 0.033, 0.01]);
  return g;
}

export function createDetailedIndustrialProp(kind: IndustrialPropKind, options: IndustrialPropOptions = {}): THREE.Group {
  switch (kind) {
    case "steel-cabinet": return createSteelCabinet(options);
    case "fire-extinguisher": return createFireExtinguisher(options);
    case "hard-toolbox": return createHardToolbox(options);
    case "adjustable-wrench": return createAdjustableWrench(options);
    default: throw new Error(`Unsupported industrial prop kind: ${String(kind)}`);
  }
}
