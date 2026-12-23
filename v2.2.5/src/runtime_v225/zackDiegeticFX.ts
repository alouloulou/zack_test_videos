import * as THREE from "three";

/**
 * Zack Cinema Master v2.2 — `zackDiegeticFX.ts`
 *
 * Deterministic 3D diegetic FX + 3D-to-2D projected explainer callouts so every film
 * reads like broadcast Zack D. Films content instead of a sterile debug render:
 *  1. Pressurized Steam / Gas Plume (`createSteamJetEmitter`) — controlled translucent condensate, not an opaque cloud.
 *  2. Thermal Cutaway Cone (`createThermalCutawayCone`) — crisp Zack X-ray heat-zone visualization!
 *  3. Impact Dust / Spark Burst (`createBurstParticles`) — deterministic seeded burst at exact impact frame!
 *  4. 3D-to-Screen Projection (`projectWorldToScreen`) — pins clean dark-glass callout badges +
 *     leader lines directly to moving 3D objects/flanges/gauges!
 */

function seeded01(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export interface SteamJetHandle {
  group: THREE.Group;
  update: (frame: number, fps: number, intensity01: number, burstBoost?: number) => void;
}

function makeSoftSteamSpriteTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);

  // Layered soft organic cloud puffs with feathered edges; this remains a sprite approximation.
  const blobs = [
    { x: 128, y: 128, r: 112, a: 0.42 },
    { x: 96, y: 112, r: 78, a: 0.34 },
    { x: 162, y: 118, r: 74, a: 0.32 },
    { x: 124, y: 154, r: 72, a: 0.28 },
    { x: 138, y: 92, r: 64, a: 0.26 },
  ];
  for (const b of blobs) {
    const g = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, b.r);
    g.addColorStop(0.0, `rgba(244, 249, 255, ${b.a})`);
    g.addColorStop(0.45, `rgba(225, 236, 246, ${b.a * 0.62})`);
    g.addColorStop(0.78, `rgba(205, 220, 235, ${b.a * 0.18})`);
    g.addColorStop(1.0, "rgba(200, 215, 230, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a deterministic layered steam plume from modest, feathered sprites. This is a lightweight
 * real-time approximation, not a fluid simulation or true volumetric renderer. Keep opacity restrained
 * so the leak, technician and mechanical contact remain readable through the condensate.
 */
export function createSteamJetEmitter(opts: {
  origin: [number, number, number];
  direction: [number, number, number];
  count?: number;
  lengthM?: number;
  startVisibleDistM?: number;
  colorHex?: number;
}): SteamJetHandle {
  const count = opts.count ?? 32;
  const lengthM = opts.lengthM ?? 1.35;
  const startVis = opts.startVisibleDistM ?? 0.36;

  const group = new THREE.Group();
  group.name = "DiegeticSteamJet";
  group.position.set(...opts.origin);

  const dir = new THREE.Vector3(...opts.direction).normalize();
  const upRef = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(dir, upRef).normalize();
  const up = new THREE.Vector3().crossVectors(right, dir).normalize();

  const spriteTex = makeSoftSteamSpriteTexture();
  const puffs: Array<{ sprite: THREE.Sprite; mat: THREE.SpriteMaterial; seed: number }> = [];

  for (let i = 0; i < count; i++) {
    const mat = new THREE.SpriteMaterial({
      map: spriteTex,
      color: opts.colorHex ?? 0xf0f6fc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    group.add(sprite);
    puffs.push({ sprite, mat, seed: i + 17 });
  }

  function update(frame: number, fps: number, intensity01: number, burstBoost = 0) {
    const t = frame / fps;
    const active = intensity01 > 0.01;
    group.visible = active;
    if (!active) return;

    const speed = 2.4 + burstBoost * 2.0;
    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i];
      const phaseOffset = i / puffs.length;
      const life = (t * speed * (0.78 + seeded01(p.seed) * 0.44) + phaseOffset) % 1;
      const dist = life * (lengthM + burstBoost * 0.85);

      const spread = 0.018 + life * (0.14 + burstBoost * 0.12);
      const ang = seeded01(p.seed * 3.1) * Math.PI * 2 + t * (0.72 + seeded01(p.seed * 2.2) * 0.35);
      const turbulence = Math.sin(t * (1.7 + seeded01(p.seed) * 0.8) + p.seed) * 0.018;
      const rOff = (seeded01(p.seed * 7.3) * 0.72 + 0.18) * spread + turbulence;
      const rise = life * life * (0.24 + burstBoost * 0.12);

      p.sprite.position
        .copy(dir)
        .multiplyScalar(dist)
        .addScaledVector(right, Math.cos(ang) * rOff)
        .addScaledVector(up, Math.sin(ang) * rOff + rise);

      const s = 0.12 + life * (0.38 + burstBoost * 0.16);
      p.sprite.scale.set(s * (0.78 + seeded01(p.seed * 5.7) * 0.38), s, 1);
      p.mat.rotation = seeded01(p.seed * 1.9) * Math.PI * 2 + life * 1.6;

      // Stay INVISIBLE inside the superheated zone (`dist < startVis`), then smoothly condense into steam!
      const condenseIn = THREE.MathUtils.smoothstep(dist, startVis * (1 - burstBoost * 0.45), startVis + 0.30);
      const fadeOut = 1 - THREE.MathUtils.smoothstep(life, 0.55, 1.0);
      p.mat.opacity = condenseIn * fadeOut * intensity01 * (0.18 + burstBoost * 0.12);
    }
  }

  return { group, update };
}

export interface ThermalCutawayHandle {
  group: THREE.Group;
  update: (frame: number, opacity01: number) => void;
}

/**
 * Creates a crisp Zack D. Films glowing thermal/X-ray cone highlighting the invisible high-energy
 * zone right at a leak, crack, or nozzle (`opacity01 = 0` when hidden, `1` during science cutaway).
 */
export function createThermalCutawayCone(opts: {
  origin: [number, number, number];
  direction: [number, number, number];
  lengthM: number;
  endRadiusM: number;
}): ThermalCutawayHandle {
  const group = new THREE.Group();
  group.name = "DiegeticThermalCutaway";
  group.position.set(...opts.origin);

  // Align +Y cone axis onto `direction`
  const dir = new THREE.Vector3(...opts.direction).normalize();
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xff3b1f,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const outerCone = new THREE.Mesh(
    new THREE.CylinderGeometry(opts.endRadiusM, 0.014, opts.lengthM, 28, 1, true),
    outerMat
  );
  outerCone.position.y = opts.lengthM * 0.5;
  group.add(outerCone);

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffd24a,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coreCone = new THREE.Mesh(
    new THREE.CylinderGeometry(opts.endRadiusM * 0.42, 0.008, opts.lengthM * 0.92, 20, 1, true),
    coreMat
  );
  coreCone.position.y = opts.lengthM * 0.46;
  group.add(coreCone);

  // Animated energy rings sliding down the jet to visualize supersonic velocity!
  const rings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }> = [];
  for (let i = 0; i < 4; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xff9a2e,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.006, 10, 28), rMat);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
    rings.push({ mesh: ring, mat: rMat, phase: i / 4 });
  }

  function update(frame: number, opacity01: number) {
    group.visible = opacity01 > 0.01;
    if (!group.visible) return;
    const pulse = 0.85 + 0.15 * Math.sin(frame * 0.45);
    outerMat.opacity = 0.16 * opacity01 * pulse;
    coreMat.opacity = 0.30 * opacity01 * pulse;

    for (const r of rings) {
      const u = ((frame / 18) + r.phase) % 1;
      r.mesh.position.y = u * opts.lengthM;
      const radScale = 0.3 + u * (opts.endRadiusM / 0.055);
      r.mesh.scale.setScalar(radScale);
      r.mat.opacity = Math.sin(u * Math.PI) * 0.36 * opacity01;
    }
  }

  return { group, update };
}

export interface BurstParticlesHandle {
  group: THREE.Group;
  update: (frame: number, fps: number, triggerFrame: number) => void;
}

/** Deterministic radial dust puff or spark burst triggered at an exact impact frame */
export function createBurstParticles(opts: {
  origin: [number, number, number];
  kind: "dust" | "sparks";
  count?: number;
  spreadM?: number;
}): BurstParticlesHandle {
  const count = opts.count ?? (opts.kind === "sparks" ? 26 : 18);
  const spreadM = opts.spreadM ?? (opts.kind === "sparks" ? 0.95 : 0.75);
  const group = new THREE.Group();
  group.position.set(...opts.origin);

  const geo =
    opts.kind === "sparks"
      ? new THREE.BoxGeometry(0.014, 0.014, 0.085)
      : new THREE.IcosahedronGeometry(0.07, 1);

  const items: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; vel: THREE.Vector3; seed: number }> = [];
  for (let i = 0; i < count; i++) {
    const ang = seeded01(i * 5.7 + 3) * Math.PI * 2;
    const spd = (0.45 + seeded01(i * 11.3 + 9) * 0.85) * spreadM;
    const vy = opts.kind === "sparks" ? 0.6 + seeded01(i * 17.1) * 1.4 : 0.15 + seeded01(i * 13.7) * 0.35;
    const vel = new THREE.Vector3(Math.cos(ang) * spd, vy, Math.sin(ang) * spd);
    const mat = new THREE.MeshBasicMaterial({
      color: opts.kind === "sparks" ? (i % 2 === 0 ? 0xffd466 : 0xff7722) : 0x9ca2aa,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    items.push({ mesh, mat, vel, seed: i });
  }

  function update(frame: number, fps: number, triggerFrame: number) {
    const dt = (frame - triggerFrame) / fps;
    const maxLife = opts.kind === "sparks" ? 0.55 : 0.85;
    if (dt < 0 || dt > maxLife) {
      group.visible = false;
      return;
    }
    group.visible = true;
    const u = dt / maxLife;
    const gravity = opts.kind === "sparks" ? 4.8 : 0.4;

    for (const it of items) {
      const x = it.vel.x * dt * (1 - u * 0.35);
      const y = Math.max(0.02, it.vel.y * dt - 0.5 * gravity * dt * dt);
      const z = it.vel.z * dt * (1 - u * 0.35);
      it.mesh.position.set(x, y, z);
      if (opts.kind === "sparks") {
        it.mesh.lookAt(
          group.position.x + x + it.vel.x,
          group.position.y + y + it.vel.y - gravity * dt,
          group.position.z + z + it.vel.z
        );
        it.mat.opacity = (1 - u) * 0.95;
      } else {
        it.mesh.scale.setScalar(0.65 + u * 2.1);
        it.mat.opacity = Math.sin(u * Math.PI) * 0.34;
      }
    }
  }

  return { group, update };
}

export interface ScreenPoint2D {
  x: number;
  y: number;
  visible: boolean;
}

/** Projects a 3D world coordinate directly to 2D Remotion pixel coordinates for diegetic callout pins */
export function projectWorldToScreen(
  worldPos: [number, number, number],
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number
): ScreenPoint2D {
  const v = new THREE.Vector3(...worldPos).project(camera);
  return {
    x: (v.x * 0.5 + 0.5) * width,
    y: (-v.y * 0.5 + 0.5) * height,
    visible: v.z >= -1 && v.z <= 1,
  };
}
