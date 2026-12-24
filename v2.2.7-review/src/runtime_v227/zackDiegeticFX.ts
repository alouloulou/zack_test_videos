import * as THREE from "three";

/**
 * Zack Cinema Master v2.2.6 — `zackDiegeticFX.ts`
 *
 * Deterministic 3D diegetic FX + 3D-to-2D projected explainer callouts so every film
 * reads like broadcast Zack D. Films content instead of a sterile debug render:
 *  1. Pressurized Steam / Gas Plume (`createSteamJetEmitter`) — deterministic ray-marched 3D density volume (no billboarding sprites).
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

/**
 * A bounded ray-marched smoke volume. The shader integrates procedural 3D density through a box,
 * so the plume has real parallax, depth and internal structure rather than camera-facing sprites.
 * It remains a deterministic art-directed effect, not a CFD/fluid simulation.
 */
const STEAM_VOLUME_VERTEX = `
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STEAM_VOLUME_FRAGMENT = `
  precision highp float;
  varying vec3 vLocalPos;
  uniform mat4 uWorldToLocal;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uBurst;
  uniform vec3 uColor;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }
  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 4; i++) {
      v += noise3(p) * a;
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 ro = (uWorldToLocal * vec4(cameraPosition, 1.0)).xyz;
    vec3 rd = normalize(vLocalPos - ro);
    vec3 rdSafe = vec3(
      abs(rd.x) < 0.0001 ? (rd.x < 0.0 ? -0.0001 : 0.0001) : rd.x,
      abs(rd.y) < 0.0001 ? (rd.y < 0.0 ? -0.0001 : 0.0001) : rd.y,
      abs(rd.z) < 0.0001 ? (rd.z < 0.0 ? -0.0001 : 0.0001) : rd.z
    );
    vec3 t0 = (vec3(-0.5) - ro) / rdSafe;
    vec3 t1 = (vec3( 0.5) - ro) / rdSafe;
    vec3 tMin = min(t0, t1);
    vec3 tMax = max(t0, t1);
    float tEnter = max(max(tMin.x, tMin.y), tMin.z);
    float tExit = min(min(tMax.x, tMax.y), tMax.z);
    tEnter = max(tEnter, 0.0);
    tExit = min(tExit, length(vLocalPos - ro));
    if (tExit <= tEnter || uIntensity <= 0.002) discard;

    const int STEPS = 48;
    float stepLen = (tExit - tEnter) / float(STEPS);
    float transmittance = 1.0;
    vec3 accumColor = vec3(0.0);
    float time = uTime;

    for (int i = 0; i < STEPS; i++) {
      float t = tEnter + (float(i) + 0.5) * stepLen;
      vec3 p = ro + rd * t;
      float h = clamp(p.y + 0.5, 0.0, 1.0);
      float sway = 0.075 * sin(time * 1.25 + h * 5.5) + 0.035 * sin(time * 2.1 + h * 11.0);
      float lateral = p.x - sway;
      float depthDrift = p.z - 0.035 * sin(time * 0.8 + h * 7.0);
      float radial = length(vec2(lateral * 0.92, depthDrift));
      float plumeWidth = mix(0.08, 0.36 + uBurst * 0.06, smoothstep(0.02, 0.85, h));
      float plumeShape = 1.0 - smoothstep(plumeWidth * 0.42, plumeWidth, radial);
      vec3 noiseP = p * vec3(8.0, 5.2, 8.0) + vec3(0.0, -time * 0.54, time * 0.12);
      float densityNoise = fbm3(noiseP);
      float topDissolve = 1.0 - smoothstep(0.50 + 0.16 * densityNoise, 0.96, h);
      float baseFade = smoothstep(0.015, 0.16, h) * topDissolve;
      float wisps = smoothstep(0.22, 0.78, densityNoise + uBurst * 0.08);
      float density = plumeShape * baseFade * wisps * (0.72 + uBurst * 0.28) * uIntensity;
      float sampleAlpha = 1.0 - exp(-density * stepLen * 18.0);
      vec3 litSmoke = uColor * (0.88 + 0.20 * densityNoise + 0.08 * (1.0 - h));
      accumColor += transmittance * sampleAlpha * litSmoke;
      transmittance *= (1.0 - sampleAlpha);
      if (transmittance < 0.035) break;
    }
    float alpha = 1.0 - transmittance;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(accumColor / max(alpha, 0.0001), alpha * 0.82);
  }
`;

export function createSteamJetEmitter(opts: {
  origin: [number, number, number];
  direction: [number, number, number];
  count?: number;
  lengthM?: number;
  startVisibleDistM?: number;
  colorHex?: number;
}): SteamJetHandle {
  const lengthM = opts.lengthM ?? 1.35;
  const group = new THREE.Group();
  group.name = "RaymarchedVolumetricSteam";
  group.position.set(...opts.origin);
  const dir = new THREE.Vector3(...opts.direction).normalize();
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

  const color = new THREE.Color(opts.colorHex ?? 0xf0f6fc);
  const uniforms = {
    uWorldToLocal: { value: new THREE.Matrix4() },
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uBurst: { value: 0 },
    uColor: { value: color },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: STEAM_VOLUME_VERTEX,
    fragmentShader: STEAM_VOLUME_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.NormalBlending,
  });
  const volume = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  volume.name = "SteamDensityVolume";
  volume.position.y = lengthM * 0.5;
  volume.scale.set(0.66, lengthM, 0.66);
  group.add(volume);
  group.updateMatrixWorld(true);
  uniforms.uWorldToLocal.value.copy(volume.matrixWorld).invert();

  function update(frame: number, fps: number, intensity01: number, burstBoost = 0) {
    const intensity = THREE.MathUtils.clamp(intensity01, 0, 1.6);
    const burst = THREE.MathUtils.clamp(burstBoost, 0, 1.6);
    group.visible = intensity > 0.01;
    uniforms.uTime.value = frame / Math.max(1, fps);
    uniforms.uIntensity.value = intensity;
    uniforms.uBurst.value = burst;
    // The effect is deterministic per absolute frame; no delta-time integration or particle state accumulates.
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
