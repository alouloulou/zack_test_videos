import * as THREE from "three";

/**
 * Deterministic procedural world primitives for story-specific Three.js sets.
 * These utilities are building blocks, not one-click scene generators: a world
 * still needs authored composition, distinct assets, lighting and visual review.
 */

export interface SeededRandom {
  next(): number;
  range(min: number, max: number): number;
  int(minInclusive: number, maxInclusive: number): number;
}

/** Mulberry32 PRNG. A seed is required so rerendering a frame never changes the set. */
export function createSeededRandom(seed: number): SeededRandom {
  let state = (Math.trunc(seed) >>> 0) || 0x6d2b79f5;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
  };
}

function wrapInteger(value: number, period?: number): number {
  if (!period || period <= 0) return value | 0;
  const p = Math.max(1, Math.floor(period));
  return ((value % p) + p) % p;
}

function latticeHash(x: number, z: number, seed: number, period?: number): number {
  const ix = wrapInteger(x, period);
  const iz = wrapInteger(z, period);
  let h = Math.imul(ix ^ (seed | 0), 0x45d9f3b);
  h = Math.imul(h ^ iz, 0x45d9f3b);
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Smooth value noise in [0,1]. Set latticePeriod to make the noise tileable. */
export function valueNoise2D(x: number, z: number, seed = 1, latticePeriod?: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = smooth(x - x0);
  const tz = smooth(z - z0);
  const a = latticeHash(x0, z0, seed, latticePeriod);
  const b = latticeHash(x0 + 1, z0, seed, latticePeriod);
  const c = latticeHash(x0, z0 + 1, seed, latticePeriod);
  const d = latticeHash(x0 + 1, z0 + 1, seed, latticePeriod);
  const top = THREE.MathUtils.lerp(a, b, tx);
  const bottom = THREE.MathUtils.lerp(c, d, tx);
  return THREE.MathUtils.lerp(top, bottom, tz);
}

/** Fractal Brownian motion normalized to approximately [0,1]. */
export function fbm2D(
  x: number,
  z: number,
  seed = 1,
  octaves = 5,
  lacunarity = 2,
  gain = 0.5,
  tileable = false,
  basePeriod = 8,
): number {
  const count = Math.max(1, Math.min(10, Math.floor(octaves)));
  let frequency = 1;
  let amplitude = 1;
  let sum = 0;
  let weight = 0;
  for (let octave = 0; octave < count; octave++) {
    const period = tileable ? Math.max(1, Math.round(basePeriod * frequency)) : undefined;
    sum += valueNoise2D(x * frequency, z * frequency, seed + octave * 1013, period) * amplitude;
    weight += amplitude;
    frequency *= lacunarity;
    amplitude *= gain;
  }
  return weight > 0 ? sum / weight : 0.5;
}

/** Ridge-dominant noise for mountain spines, eroded rock and broken terrain. */
export function ridgedFbm2D(x: number, z: number, seed = 1, octaves = 5, lacunarity = 2, gain = 0.52): number {
  const count = Math.max(1, Math.min(10, Math.floor(octaves)));
  let frequency = 1;
  let amplitude = 1;
  let sum = 0;
  let weight = 0;
  for (let octave = 0; octave < count; octave++) {
    const raw = valueNoise2D(x * frequency, z * frequency, seed + octave * 1297);
    const ridge = 1 - Math.abs(raw * 2 - 1);
    const shaped = ridge * ridge;
    sum += shaped * amplitude;
    weight += amplitude;
    frequency *= lacunarity;
    amplitude *= gain;
  }
  return weight > 0 ? sum / weight : 0;
}

export interface ProceduralTerrainOptions {
  width: number;
  depth: number;
  segmentsX?: number;
  segmentsZ?: number;
  seed?: number;
  baseHeight?: number;
  amplitude?: number;
  frequency?: number;
  octaves?: number;
  ridgeMix?: number;
  /** Optional shaping function for valleys, shorelines, roads or authored masks. */
  heightMask?: (x: number, z: number, normalizedX: number, normalizedZ: number) => number;
}

/** Samples the exact height function used by createProceduralTerrainGeometry. */
export function sampleProceduralTerrainHeight(x: number, z: number, options: ProceduralTerrainOptions): number {
  const width = options.width;
  const depth = options.depth;
  if (!(width > 0 && depth > 0)) throw new Error("Terrain width and depth must be positive metres.");
  const seed = options.seed ?? 1701;
  const amplitude = options.amplitude ?? 8;
  const frequency = options.frequency ?? 0.035;
  const octaves = options.octaves ?? 6;
  const ridgeMix = THREE.MathUtils.clamp(options.ridgeMix ?? 0.24, 0, 1);
  const u = x / width + 0.5;
  const v = z / depth + 0.5;
  const broad = fbm2D(x * frequency, z * frequency, seed, octaves, 2, 0.52);
  const ridge = ridgedFbm2D(x * frequency * 0.72, z * frequency * 0.72, seed + 7919, Math.max(3, octaves - 1));
  const fine = fbm2D(x * frequency * 4.8, z * frequency * 4.8, seed + 15401, 3, 2, 0.48);
  const mask = options.heightMask ? options.heightMask(x, z, u, v) : 1;
  return (options.baseHeight ?? 0) + (((broad - 0.5) * 2 * (1 - ridgeMix) + (ridge - 0.5) * 1.65 * ridgeMix) * 0.92 + (fine - 0.5) * 0.12) * amplitude * mask;
}

/** Builds a deterministic, multi-scale terrain grid with correct normals and UVs. */
export function createProceduralTerrainGeometry(options: ProceduralTerrainOptions): THREE.BufferGeometry {
  const width = options.width;
  const depth = options.depth;
  const segmentsX = Math.max(2, Math.floor(options.segmentsX ?? 160));
  const segmentsZ = Math.max(2, Math.floor(options.segmentsZ ?? 160));
  if (!(width > 0 && depth > 0)) throw new Error("Terrain width and depth must be positive metres.");
  const seed = options.seed ?? 1701;
  const positions = new Float32Array((segmentsX + 1) * (segmentsZ + 1) * 3);
  const uvs = new Float32Array((segmentsX + 1) * (segmentsZ + 1) * 2);
  const indices: number[] = [];
  let vertex = 0;
  for (let z = 0; z <= segmentsZ; z++) {
    const v = z / segmentsZ;
    const worldZ = (v - 0.5) * depth;
    for (let x = 0; x <= segmentsX; x++) {
      const u = x / segmentsX;
      const worldX = (u - 0.5) * width;
      const height = sampleProceduralTerrainHeight(worldX, worldZ, options);
      const p = vertex * 3;
      positions[p] = worldX;
      positions[p + 1] = height;
      positions[p + 2] = worldZ;
      const uv = vertex * 2;
      uvs[uv] = u * Math.max(1, width / 8);
      uvs[uv + 1] = v * Math.max(1, depth / 8);
      vertex++;
    }
  }
  for (let z = 0; z < segmentsZ; z++) {
    for (let x = 0; x < segmentsX; x++) {
      const a = z * (segmentsX + 1) + x;
      const b = a + segmentsX + 1;
      // Winding yields upward-facing normals for a +Y up world.
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.name = "DeterministicMultiScaleTerrain";
  geometry.userData = {
    seed, width, depth, segmentsX, segmentsZ,
    amplitude: options.amplitude ?? 8,
    frequency: options.frequency ?? 0.035,
    octaves: options.octaves ?? 6,
    ridgeMix: THREE.MathUtils.clamp(options.ridgeMix ?? 0.24, 0, 1),
    heightSampler: "sampleProceduralTerrainHeight",
  };
  return geometry;
}

export interface ScatterBounds { minX: number; maxX: number; minZ: number; maxZ: number; }
export interface ScatterExclusionCircle { x: number; z: number; radius: number; }
export interface ScatterPoint { x: number; y: number; z: number; yaw: number; scale: number; }
export interface PoissonScatterOptions {
  bounds: ScatterBounds;
  count: number;
  minDistance: number;
  seed?: number;
  maxAttemptsPerPoint?: number;
  density?: (x: number, z: number) => number;
  heightAt?: (x: number, z: number) => number;
  scaleRange?: [number, number];
  exclusionCircles?: ScatterExclusionCircle[];
}

/** Deterministic blue-noise-like scatter with a grid-accelerated minimum-distance check. */
export function generatePoissonScatter(options: PoissonScatterOptions): ScatterPoint[] {
  const { bounds } = options;
  if (!(bounds.maxX > bounds.minX && bounds.maxZ > bounds.minZ)) throw new Error("Scatter bounds must have positive area.");
  if (!(options.minDistance > 0)) throw new Error("Scatter minDistance must be greater than zero.");
  const count = Math.max(0, Math.floor(options.count));
  const random = createSeededRandom(options.seed ?? 90210);
  const cellSize = options.minDistance / Math.SQRT2;
  const cols = Math.max(1, Math.ceil((bounds.maxX - bounds.minX) / cellSize));
  const rows = Math.max(1, Math.ceil((bounds.maxZ - bounds.minZ) / cellSize));
  const grid = new Int32Array(cols * rows).fill(-1);
  const points: ScatterPoint[] = [];
  const attempts = Math.max(8, options.maxAttemptsPerPoint ?? 24);
  const scaleRange = options.scaleRange ?? [0.85, 1.15];
  const minD2 = options.minDistance * options.minDistance;
  const excluded = options.exclusionCircles ?? [];

  const cellIndex = (x: number, z: number) => {
    const cx = THREE.MathUtils.clamp(Math.floor((x - bounds.minX) / cellSize), 0, cols - 1);
    const cz = THREE.MathUtils.clamp(Math.floor((z - bounds.minZ) / cellSize), 0, rows - 1);
    return { cx, cz, index: cz * cols + cx };
  };

  for (let target = 0; target < count; target++) {
    let placed = false;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const x = random.range(bounds.minX, bounds.maxX);
      const z = random.range(bounds.minZ, bounds.maxZ);
      const density = THREE.MathUtils.clamp(options.density ? options.density(x, z) : 1, 0, 1);
      if (random.next() > density) continue;
      if (excluded.some((circle) => (x - circle.x) ** 2 + (z - circle.z) ** 2 < circle.radius ** 2)) continue;
      const { cx, cz, index } = cellIndex(x, z);
      let valid = true;
      for (let dz = -2; dz <= 2 && valid; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const gx = cx + dx;
          const gz = cz + dz;
          if (gx < 0 || gz < 0 || gx >= cols || gz >= rows) continue;
          const pointIndex = grid[gz * cols + gx];
          if (pointIndex < 0) continue;
          const point = points[pointIndex];
          if ((x - point.x) ** 2 + (z - point.z) ** 2 < minD2) { valid = false; break; }
        }
      }
      if (!valid || grid[index] >= 0) continue;
      const point: ScatterPoint = {
        x,
        y: options.heightAt ? options.heightAt(x, z) : 0,
        z,
        yaw: random.range(0, Math.PI * 2),
        scale: random.range(scaleRange[0], scaleRange[1]),
      };
      grid[index] = points.length;
      points.push(point);
      placed = true;
      break;
    }
    if (!placed && points.length >= count) break;
  }
  return points;
}

export interface InstancedScatterOptions {
  name?: string;
  castShadow?: boolean;
  receiveShadow?: boolean;
  scaleJitter?: number;
  tiltRadians?: number;
  colorPalette?: THREE.ColorRepresentation[];
  seed?: number;
}

/** Turns prevalidated scatter points into one efficient InstancedMesh. */
export function createInstancedScatterMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  points: ScatterPoint[],
  options: InstancedScatterOptions = {},
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, points.length);
  mesh.name = options.name ?? "ProceduralInstancedScatter";
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  mesh.frustumCulled = true;
  const random = createSeededRandom(options.seed ?? 4109);
  const dummy = new THREE.Object3D();
  const palette = options.colorPalette?.map((color) => new THREE.Color(color));
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    const yaw = point.yaw + random.range(-0.08, 0.08);
    const tilt = options.tiltRadians ?? 0;
    dummy.position.set(point.x, point.y, point.z);
    dummy.rotation.set(random.range(-tilt, tilt), yaw, random.range(-tilt, tilt));
    const jitter = options.scaleJitter ?? 0.12;
    const scale = point.scale * (1 + random.range(-jitter, jitter));
    dummy.scale.setScalar(Math.max(0.001, scale));
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    if (palette?.length) mesh.setColorAt(index, palette[Math.floor(random.next() * palette.length)]);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.userData.scatter = { instanceCount: points.length, seed: options.seed ?? 4109, deterministic: true };
  return mesh;
}
