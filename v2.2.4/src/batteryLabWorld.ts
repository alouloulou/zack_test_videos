import * as THREE from "three";
import { createBoxFromObject, type StaticObstacleCollider } from "./runtime_v223/zackPhysicsGate";

/**
 * Zack Cinema Master v2.2.1 — `batteryLabWorld.ts`
 *
 * Original dark-toned ESD electronics repair workshop built from detailed multi-part
 * procedural geometry + PBR Canvas maps (no flat white walls, no primitive placeholders):
 *  - Dark weathered concrete floor + industrial plaster/brick walls + perforated steel pegboard
 *  - Heavy bolted steel-and-oak workbench (0.86m real height) with dark teal ESD grid mat
 *  - Hero Open Smartphone Chassis (anodized aluminum frame, camera lenses, green PCB, IC chips)
 *    + physically puffed foil Lithium-Ion Pouch Battery with glowing puncture seam
 *  - Knurled stainless steel pry spudger tool (animated independently with hand contact)
 *  - Bench DC Power Supply / Oscilloscope with live dynamic voltage/short-circuit screen
 *  - Articulated gooseneck LED bench lamp casting warm practical pool on the hero phone
 */

export interface BatteryLabHandles {
  group: THREE.Group;
  obstacles: StaticObstacleCollider[];
  phoneGroup: THREE.Group;
  pouchMesh: THREE.Mesh;
  punctureGlow: THREE.Mesh;
  spudgerGroup: THREE.Group;
  spudgerGripAnchor: THREE.Object3D;
  spudgerTipAnchor: THREE.Object3D;
  screenCanvas: HTMLCanvasElement;
  screenTexture: THREE.CanvasTexture;
  updateScopeScreen: (shorted: boolean, frame: number) => void;
  batteryWorldPos: [number, number, number];
  /** World position of the authored visual puncture point on the swollen pouch. */
  batteryPunctureTargetWorld: [number, number, number];
  spudgerRestPos: [number, number, number];
}

function makeWorkshopConcreteTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 512;
  const col = document.createElement("canvas");
  col.width = size;
  col.height = size;
  const ctx = col.getContext("2d")!;
  ctx.fillStyle = "#363b42";
  ctx.fillRect(0, 0, size, size);

  const step = 256;
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      const shade = 54 + ((x * 9 + y * 13) % 8);
      ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 9})`;
      ctx.fillRect(x * step + 3, y * step + 3, step - 6, step - 6);
      for (let i = 0; i < 360; i++) {
        const px = x * step + 4 + ((i * 83 + x * 47) % (step - 8));
        const py = y * step + 4 + ((i * 137 + y * 53) % (step - 8));
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.025)" : "rgba(10,12,15,0.045)";
        ctx.fillRect(px, py, 3, 3);
      }
    }
  }
  ctx.strokeStyle = "#1f2328";
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, size, size);
  ctx.beginPath();
  ctx.moveTo(256, 0); ctx.lineTo(256, 512);
  ctx.moveTo(0, 256); ctx.lineTo(512, 256);
  ctx.stroke();

  const rC = document.createElement("canvas");
  rC.width = size;
  rC.height = size;
  const rctx = rC.getContext("2d")!;
  rctx.fillStyle = "#b8b8b8";
  rctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i++) {
    const px = (i * 97) % size;
    const py = (i * 163) % size;
    const rad = 14 + (i % 24);
    const g = rctx.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, i % 2 === 0 ? "rgba(145,145,145,0.16)" : "rgba(220,220,220,0.14)");
    g.addColorStop(1, "rgba(184,184,184,0)");
    rctx.fillStyle = g;
    rctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  const map = new THREE.CanvasTexture(col);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(7, 7);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rC);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(7, 7);
  return { map, roughnessMap };
}

function makeEsdMatTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#1d3a45";
  ctx.fillRect(0, 0, 512, 384);
  ctx.strokeStyle = "rgba(140, 212, 232, 0.24)";
  ctx.lineWidth = 1.5;
  for (let x = 24; x < 512; x += 24) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 384); ctx.stroke();
  }
  for (let y = 24; y < 384; y += 24) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(165, 228, 245, 0.55)";
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, 492, 364);
  ctx.fillStyle = "rgba(180, 235, 248, 0.72)";
  ctx.font = "bold 16px monospace";
  ctx.fillText("ESD SAFE WORKSURFACE · 10^6 OHM", 22, 356);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWoodBenchTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#6c4f37";
  ctx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y += 2) {
    const delta = Math.sin(y * 0.22) * 8 + ((y * 37) % 11) - 5;
    ctx.fillStyle = `rgb(${108 + delta}, ${79 + delta * 0.75}, ${55 + delta * 0.5})`;
    ctx.fillRect(0, y, 512, 2);
  }
  // Butcher-block plank seams
  ctx.strokeStyle = "rgba(32,20,12,0.45)";
  ctx.lineWidth = 2;
  for (let y = 32; y < 256; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePegboardTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#2b3138";
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "#121519";
  for (let y = 16; y < 250; y += 18) {
    for (let x = 16; x < 504; x += 18) {
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePcbTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#14472c";
  ctx.fillRect(0, 0, 256, 512);
  ctx.strokeStyle = "#3ba364";
  ctx.lineWidth = 2;
  for (let i = 0; i < 28; i++) {
    const x = 16 + ((i * 23) % 220);
    ctx.beginPath();
    ctx.moveTo(x, 20);
    ctx.lineTo(x, 120 + (i % 5) * 65);
    ctx.lineTo(x + 20, 140 + (i % 5) * 65);
    ctx.stroke();
  }
  // Gold contact pads
  ctx.fillStyle = "#d9b04c";
  for (let i = 0; i < 12; i++) {
    ctx.fillRect(28 + i * 16, 448, 9, 26);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLithiumFoilTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, "#aeb6be");
  g.addColorStop(0.5, "#cfd6dd");
  g.addColorStop(1, "#8e969e");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#22262b";
  ctx.font = "bold 20px Arial";
  ctx.fillText("Li-Ion 3.85V", 36, 86);
  ctx.font = "bold 16px Arial";
  ctx.fillText("4500mAh · 17.3Wh", 36, 114);
  ctx.fillStyle = "#b52020";
  ctx.font = "bold 17px Arial";
  ctx.fillText("DO NOT PUNCTURE", 36, 168);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildBatteryWorkshop(): BatteryLabHandles {
  const group = new THREE.Group();
  group.name = "ElectronicsRepairWorkshop";
  const obstacles: StaticObstacleCollider[] = [];

  // 1. Dark weathered workshop concrete floor (generous 18x18m workshop bay so wide portrait cameras never see outside walls!)
  const { map: floorMap, roughnessMap: floorRough } = makeWorkshopConcreteTextures();
  floorMap.repeat.set(11, 11);
  floorRough.repeat.set(11, 11);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 18),
    new THREE.MeshStandardMaterial({
      map: floorMap,
      roughnessMap: floorRough,
      roughness: 0.78,
      metalness: 0.06,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // 2. Dark moody workshop walls + pegboard tool wall (spacious bay: X=±6.8m, back Z=-3.8m)
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b414a, roughness: 0.88, metalness: 0.04 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x252a31, roughness: 0.42, metalness: 0.78 });
  const chromeSteel = new THREE.MeshStandardMaterial({ color: 0xc8d0d8, roughness: 0.22, metalness: 0.92 });
  const copperMat = new THREE.MeshStandardMaterial({ color: 0xc27b3c, roughness: 0.32, metalness: 0.86 });

  const addWall = (id: string, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    group.add(m);
    obstacles.push({ id, box: createBoxFromObject(m, 0), role: "wall" });
  };
  addWall("wall_back", 14.5, 4.4, 0.24, 0, 2.2, -3.8);
  addWall("wall_left", 0.24, 4.4, 16, -6.8, 2.2, 1.5);
  addWall("wall_right", 0.24, 4.4, 16, 6.8, 2.2, 1.5);

  // Pegboard mounted on back wall with hanging workshop tools for rich background depth
  const pegboard = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.15, 0.03),
    new THREE.MeshStandardMaterial({ map: makePegboardTexture(), roughness: 0.65, metalness: 0.35 })
  );
  pegboard.position.set(0, 1.72, -3.66);
  pegboard.receiveShadow = true;
  group.add(pegboard);

  // Hanging screwdrivers on pegboard
  const handleColors = [0xc93b2b, 0x2e77b8, 0xd49a24, 0x2a8c55];
  for (let i = 0; i < 4; i++) {
    const sx = -0.75 + i * 0.16;
    const hMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.014, 0.11, 12),
      new THREE.MeshStandardMaterial({ color: handleColors[i], roughness: 0.45 })
    );
    hMesh.position.set(sx, 1.88, -3.62);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 8), chromeSteel);
    shaft.position.set(sx, 1.74, -3.62);
    group.add(hMesh, shaft);
  }

  // 3. HEAVY ESD ELECTRONICS WORKBENCH (centered at x=0, z=-0.55, top height = 0.86m!)
  const bench = new THREE.Group();
  bench.name = "ESD_Workbench";
  bench.position.set(0, 0, -0.55);

  const benchW = 1.65;
  const benchD = 0.78;
  const benchH = 0.86;
  const topThickness = 0.048;

  const tabletop = new THREE.Mesh(
    new THREE.BoxGeometry(benchW, topThickness, benchD),
    new THREE.MeshStandardMaterial({ map: makeWoodBenchTexture(), roughness: 0.62, metalness: 0.04 })
  );
  tabletop.position.y = benchH - topThickness * 0.5;
  tabletop.castShadow = true;
  tabletop.receiveShadow = true;
  bench.add(tabletop);

  // Steel edge apron & 4 bolted square legs + lower storage shelf
  const apron = new THREE.Mesh(new THREE.BoxGeometry(benchW - 0.06, 0.055, benchD - 0.06), darkSteel);
  apron.position.y = benchH - topThickness - 0.028;
  bench.add(apron);

  const legOffsets: Array<[number, number]> = [
    [-benchW * 0.46, -benchD * 0.42],
    [benchW * 0.46, -benchD * 0.42],
    [-benchW * 0.46, benchD * 0.42],
    [benchW * 0.46, benchD * 0.42],
  ];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, benchH - topThickness, 0.055), darkSteel);
    leg.position.set(lx, (benchH - topThickness) * 0.5, lz);
    leg.castShadow = true;
    leg.receiveShadow = true;
    bench.add(leg);
    const footPad = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.014, 14), darkSteel);
    footPad.position.set(lx, 0.007, lz);
    bench.add(footPad);
  }
  const lowerShelf = new THREE.Mesh(new THREE.BoxGeometry(benchW - 0.14, 0.028, benchD - 0.16), darkSteel);
  lowerShelf.position.y = 0.24;
  lowerShelf.receiveShadow = true;
  bench.add(lowerShelf);

  // Anti-static ESD mat resting flush on tabletop (`y = 0.862`)
  const esdMat = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.006, 0.54),
    new THREE.MeshStandardMaterial({ map: makeEsdMatTexture(), roughness: 0.68, metalness: 0.04 })
  );
  esdMat.position.set(0.06, benchH + 0.003, 0.05);
  esdMat.receiveShadow = true;
  bench.add(esdMat);

  group.add(bench);
  obstacles.push({ id: "esd_workbench", box: createBoxFromObject(bench, 0.015), role: "furniture" });

  // 4. BENCH DC POWER SUPPLY / OSCILLOSCOPE (`x = -0.52, y = 0.86, z = -0.72`)
  const scope = new THREE.Group();
  scope.position.set(-0.52, benchH, -0.70);
  scope.rotation.y = 0.28;

  const scopeBody = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.20, 0.24), darkSteel);
  scopeBody.position.y = 0.10;
  scopeBody.castShadow = true;
  scope.add(scopeBody);

  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(0.30, 0.18, 0.015),
    new THREE.MeshStandardMaterial({ color: 0x3b434d, roughness: 0.5, metalness: 0.4 })
  );
  bezel.position.set(0, 0.10, 0.12);
  scope.add(bezel);

  // Live dynamic oscilloscope / DC supply readout canvas
  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = 256;
  screenCanvas.height = 128;
  const screenTexture = new THREE.CanvasTexture(screenCanvas);
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTexture });
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.10), screenMat);
  screenMesh.position.set(-0.04, 0.115, 0.129);
  scope.add(screenMesh);

  for (let k = 0; k < 2; k++) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.018, 16), chromeSteel);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0.095, 0.13 - k * 0.055, 0.132);
    scope.add(knob);
  }
  const redPost = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.02, 12), new THREE.MeshStandardMaterial({ color: 0xd12828 }));
  redPost.rotation.x = Math.PI / 2;
  redPost.position.set(0.07, 0.038, 0.132);
  const blkPost = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.02, 12), darkSteel);
  blkPost.rotation.x = Math.PI / 2;
  blkPost.position.set(0.11, 0.038, 0.132);
  scope.add(redPost, blkPost);
  group.add(scope);

  // 5. ARTICULATED GOOSENECK LED BENCH LAMP (`x = 0.56, y = 0.86, z = -0.74`)
  const lamp = new THREE.Group();
  lamp.position.set(0.56, benchH, -0.74);
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.028, 20), darkSteel);
  lampBase.position.y = 0.014;
  lamp.add(lampBase);
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.028, 0),
    new THREE.Vector3(0.02, 0.34, 0.02),
    new THREE.Vector3(-0.18, 0.56, 0.14),
    new THREE.Vector3(-0.34, 0.52, 0.22),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 24, 0.011, 10, false), darkSteel);
  lamp.add(neck);
  const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.026, 0.075), darkSteel);
  lampHead.position.set(-0.36, 0.51, 0.23);
  lampHead.rotation.z = 0.18;
  lamp.add(lampHead);
  const ledStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(0.21, 0.055),
    new THREE.MeshStandardMaterial({ color: 0xfff3d8, emissive: 0xffdf9e, emissiveIntensity: 3.2 })
  );
  ledStrip.rotation.x = Math.PI / 2;
  ledStrip.position.set(-0.36, 0.495, 0.23);
  lamp.add(ledStrip);
  group.add(lamp);

  // 6. HERO PROP: OPEN SMARTPHONE CHASSIS + SWOLLEN LITHIUM-ION POUCH BATTERY (`0.02, 0.866, -0.34`, comfortably in natural arm reach!)
  const batteryWorldPos: [number, number, number] = [0.02, benchH + 0.028, -0.34];
  const phoneGroup = new THREE.Group();
  phoneGroup.name = "HeroOpenSmartphoneAndBattery";
  phoneGroup.position.set(0.02, benchH + 0.006, -0.34);
  phoneGroup.rotation.y = 0.14;

  // Anodized titanium smartphone chassis frame (scaled cleanly ~1.4x for crisp 9:16 macro legibility!)
  const phoneBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.145, 0.012, 0.265),
    new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.32, metalness: 0.82 })
  );
  phoneBody.position.y = 0.006;
  phoneBody.castShadow = true;
  phoneBody.receiveShadow = true;
  phoneGroup.add(phoneBody);

  // Green silkscreened logic board along right side of chassis
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(0.044, 0.005, 0.22),
    new THREE.MeshStandardMaterial({ map: makePcbTexture(), roughness: 0.48, metalness: 0.18 })
  );
  pcb.position.set(0.042, 0.014, 0.0);
  phoneGroup.add(pcb);

  // IC chips & gold camera connector on PCB
  for (const cz of [-0.055, 0.015, 0.072]) {
    const ic = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.006, 0.024), darkSteel);
    ic.position.set(0.042, 0.018, cz);
    phoneGroup.add(ic);
  }
  const flexRibbon = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.003, 0.018), copperMat);
  flexRibbon.position.set(0.012, 0.016, 0.032);
  phoneGroup.add(flexRibbon);

  // Physically swollen puffed foil Lithium-Ion Pouch Battery!
  const pouchGeo = new THREE.SphereGeometry(0.055, 28, 20);
  pouchGeo.scale(0.76, 0.34, 1.65); // Puffed pillow-shaped foil pouch!
  const pouchMesh = new THREE.Mesh(
    pouchGeo,
    new THREE.MeshStandardMaterial({
      map: makeLithiumFoilTexture(),
      roughness: 0.28,
      metalness: 0.72,
    })
  );
  pouchMesh.position.set(-0.022, 0.022, 0.005);
  pouchMesh.castShadow = true;
  phoneGroup.add(pouchMesh);

  // Foil crimp edges around battery pouch
  const crimpMat = new THREE.MeshStandardMaterial({ color: 0x9aa2ab, roughness: 0.25, metalness: 0.85 });
  const crimpTop = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.003, 0.012), crimpMat);
  crimpTop.position.set(-0.022, 0.014, -0.092);
  const crimpBot = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.003, 0.012), crimpMat);
  crimpBot.position.set(-0.022, 0.014, 0.102);
  phoneGroup.add(crimpTop, crimpBot);

  // Glowing incandescent puncture slit (activates at exact puncture frame f156!)
  const punctureGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 14, 12),
    new THREE.MeshBasicMaterial({ color: 0xff6b1a, transparent: true, opacity: 0 })
  );
  punctureGlow.position.set(0.008, 0.032, 0.015);
  phoneGroup.add(punctureGlow);

  group.add(phoneGroup);

  // 7. HERO PROP: KNURLED STAINLESS STEEL PRY SPUDGER TOOL
  const spudgerRestPos: [number, number, number] = [0.24, benchH + 0.014, -0.30];
  const spudgerGroup = new THREE.Group();
  spudgerGroup.name = "HeroSteelPrySpudger";
  spudgerGroup.position.set(...spudgerRestPos);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.18, 14), chromeSteel);
  shaft.rotation.z = Math.PI / 2;
  shaft.castShadow = true;
  spudgerGroup.add(shaft);

  // Knurled grip band in center
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0085, 0.0085, 0.068, 16),
    new THREE.MeshStandardMaterial({ color: 0x3b444e, roughness: 0.55, metalness: 0.72 })
  );
  grip.rotation.z = Math.PI / 2;
  spudgerGroup.add(grip);

  // Tapered flat metal chisel tip at -X end (`local x = -0.105..-0.129`)
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.0025, 0.015), chromeSteel);
  tip.position.set(-0.105, 0, 0);
  spudgerGroup.add(tip);

  // Explicit authored DCC/scene locators for v2.2.4 deterministic prop contact & auditGripContact()
  const spudgerGripAnchor = new THREE.Object3D();
  spudgerGripAnchor.name = "spudger_grip_anchor";
  spudgerGripAnchor.position.set(0.02, 0.0, 0.0); // Measured center of knurled grip sleeve
  spudgerGroup.add(spudgerGripAnchor);

  const spudgerTipAnchor = new THREE.Object3D();
  spudgerTipAnchor.name = "spudger_tip_anchor";
  spudgerTipAnchor.position.set(-0.129, 0.0, 0.0); // Exact chisel puncture tip
  spudgerGroup.add(spudgerTipAnchor);

  group.add(spudgerGroup);

  // Dynamic scope readout updater (normal 4.20V -> red SHORT 18.4A 420°C at puncture!)
  function updateScopeScreen(shorted: boolean, frame: number) {
    const ctx = screenCanvas.getContext("2d")!;
    ctx.fillStyle = shorted ? "#290909" : "#071a20";
    ctx.fillRect(0, 0, 256, 128);

    ctx.strokeStyle = shorted ? "rgba(255,70,50,0.28)" : "rgba(40,210,235,0.2)";
    ctx.lineWidth = 1;
    for (let x = 0; x < 256; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 128); ctx.stroke();
    }
    for (let y = 0; y < 128; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    }

    // Waveform trace
    ctx.strokeStyle = shorted ? "#ff4026" : "#38e8ff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x < 256; x += 4) {
      const amp = shorted ? 24 : 4;
      const freq = shorted ? 0.32 : 0.08;
      const y = 92 + Math.sin(x * freq + frame * 0.65) * amp;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = shorted ? "#ff5238" : "#5ef2ff";
    ctx.font = "bold 24px monospace";
    ctx.fillText(shorted ? "SHORT 18.4A" : "4.20V  0.02A", 14, 34);
    ctx.font = "bold 18px monospace";
    ctx.fillStyle = shorted ? "#ffd166" : "#9be8f2";
    ctx.fillText(shorted ? "TEMP: 420°C !" : "CELL: SWOLLEN", 14, 62);
    screenTexture.needsUpdate = true;
  }
  updateScopeScreen(false, 0);

  // Use the actual authored puncture-glow locator on the pouch, not the phone/battery group origin.
  // This keeps contact QA tied to the visible target surface rather than an approximate center point.
  group.updateMatrixWorld(true);
  const batteryPunctureTarget = new THREE.Vector3();
  punctureGlow.getWorldPosition(batteryPunctureTarget);

  return {
    group,
    obstacles,
    phoneGroup,
    pouchMesh,
    punctureGlow,
    spudgerGroup,
    spudgerGripAnchor,
    spudgerTipAnchor,
    screenCanvas,
    screenTexture,
    updateScopeScreen,
    batteryWorldPos,
    batteryPunctureTargetWorld: [batteryPunctureTarget.x, batteryPunctureTarget.y, batteryPunctureTarget.z],
    spudgerRestPos,
  };
}
