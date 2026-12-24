import * as THREE from "three";
import { fbm2D } from "./zackProceduralWorld";

export type SurfaceKind =
  | "painted-metal" | "brushed-steel" | "concrete" | "weathered-wood"
  | "rubber" | "fabric" | "bark" | "soil" | "foliage" | "ceramic" | "glass";

export interface ProceduralSurfaceMapOptions {
  size?: number;
  seed?: number;
  baseColor: THREE.ColorRepresentation;
  roughness?: number;
  variation?: number;
  repeat?: [number, number];
  worldScale?: number;
  tileable?: boolean;
}

export interface ProceduralSurfaceMaps {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  dispose(): void;
}

/**
 * Builds deterministic, multi-frequency albedo/roughness/normal/bump/AO maps.
 * This is procedural look-development texture data, not a scanned material set.
 * Call once per material family and share the returned textures across meshes.
 */
export function createProceduralSurfaceMaps(options: ProceduralSurfaceMapOptions): ProceduralSurfaceMaps {
  if (typeof document === "undefined") throw new Error("Procedural texture maps require a browser canvas (Remotion/Three.js render context).");
  const size = Math.max(64, Math.min(2048, Math.floor(options.size ?? 512)));
  const seed = options.seed ?? 311;
  const baseColor = new THREE.Color(options.baseColor).convertLinearToSRGB();
  const roughness = THREE.MathUtils.clamp(options.roughness ?? 0.72, 0.04, 1);
  const variation = THREE.MathUtils.clamp(options.variation ?? 0.12, 0, 0.6);
  const repeat = options.repeat ?? [1, 1];
  const worldScale = Math.max(0.1, options.worldScale ?? 1);
  const canvases = Array.from({ length: 5 }, () => document.createElement("canvas"));
  canvases.forEach((canvas) => { canvas.width = size; canvas.height = size; });
  const contexts = canvases.map((canvas) => {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to create 2D context for procedural surface maps.");
    return context;
  });
  const images = contexts.map((context) => context.createImageData(size, size));
  const heights = new Float32Array(size * size);
  const basePeriod = Math.max(4, Math.floor(12 * worldScale));

  // Distinct spatial bands avoid a single-scale cloudy noise look.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const macro = fbm2D(u * basePeriod, v * basePeriod, seed, 4, 2, 0.52, options.tileable ?? true, basePeriod);
      const mesoPeriod = basePeriod * 4;
      const meso = fbm2D(u * mesoPeriod, v * mesoPeriod, seed + 101, 3, 2, 0.48, options.tileable ?? true, mesoPeriod);
      const finePeriod = basePeriod * 16;
      const fine = fbm2D(u * finePeriod, v * finePeriod, seed + 211, 2, 2, 0.45, options.tileable ?? true, finePeriod);
      const grainPeriod = Math.max(4, Math.floor(size * 0.19));
      const grain = fbm2D(u * grainPeriod, v * grainPeriod, seed + 307, 2, 2, 0.42, options.tileable ?? true, grainPeriod);
      const height = macro * 0.42 + meso * 0.29 + fine * 0.19 + grain * 0.10;
      heights[y * size + x] = height;
      const p = (y * size + x) * 4;
      const stain = ((macro - 0.5) * 0.58 + (meso - 0.5) * 0.30 + (fine - 0.5) * 0.12) * variation;
      const colorData = images[0].data;
      colorData[p] = Math.round(THREE.MathUtils.clamp(baseColor.r * 255 * (1 + stain), 0, 255));
      colorData[p + 1] = Math.round(THREE.MathUtils.clamp(baseColor.g * 255 * (1 + stain * 0.92), 0, 255));
      colorData[p + 2] = Math.round(THREE.MathUtils.clamp(baseColor.b * 255 * (1 + stain * 0.84), 0, 255));
      colorData[p + 3] = 255;

      const roughValue = Math.round(THREE.MathUtils.clamp(roughness + (fine - 0.5) * 0.22 + (macro - 0.5) * 0.10, 0, 1) * 255);
      const roughData = images[1].data;
      roughData[p] = roughData[p + 1] = roughData[p + 2] = roughValue;
      roughData[p + 3] = 255;
      const bumpValue = Math.round(68 + height * 150);
      const bumpData = images[3].data;
      bumpData[p] = bumpData[p + 1] = bumpData[p + 2] = bumpValue;
      bumpData[p + 3] = 255;
      const aoValue = Math.round(THREE.MathUtils.clamp(0.78 + (height - 0.5) * 0.34 + (macro - 0.5) * 0.08, 0, 1) * 255);
      const aoData = images[4].data;
      aoData[p] = aoData[p + 1] = aoData[p + 2] = aoValue;
      aoData[p + 3] = 255;
    }
  }

  const heightAt = (x: number, y: number): number => heights[((y + size) % size) * size + ((x + size) % size)];
  const normalData = images[2].data;
  const normalStrength = 2.4 * worldScale;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = (y * size + x) * 4;
      const dx = (heightAt(x + 1, y) - heightAt(x - 1, y)) * normalStrength;
      const dy = (heightAt(x, y + 1) - heightAt(x, y - 1)) * normalStrength;
      const normal = new THREE.Vector3(-dx, -dy, 1).normalize();
      normalData[p] = Math.round((normal.x * 0.5 + 0.5) * 255);
      normalData[p + 1] = Math.round((normal.y * 0.5 + 0.5) * 255);
      normalData[p + 2] = Math.round((normal.z * 0.5 + 0.5) * 255);
      normalData[p + 3] = 255;
    }
  }
  images.forEach((image, index) => contexts[index].putImageData(image, 0, 0));

  const makeTexture = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
    texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.anisotropy = 8;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  };
  const maps: ProceduralSurfaceMaps = {
    map: makeTexture(canvases[0], true),
    roughnessMap: makeTexture(canvases[1], false),
    normalMap: makeTexture(canvases[2], false),
    bumpMap: makeTexture(canvases[3], false),
    aoMap: makeTexture(canvases[4], false),
    dispose() {
      this.map.dispose(); this.roughnessMap.dispose(); this.normalMap.dispose(); this.bumpMap.dispose(); this.aoMap.dispose();
    },
  };
  return maps;
}

interface SurfacePreset {
  color: THREE.ColorRepresentation;
  metalness: number;
  roughness: number;
  clearcoat?: number;
  sheen?: number;
  transmission?: number;
  ior?: number;
}

export const SURFACE_PRESETS: Record<SurfaceKind, SurfacePreset> = {
  "painted-metal": { color: "#46535d", metalness: 0.68, roughness: 0.42, clearcoat: 0.26 },
  "brushed-steel": { color: "#9aa5ac", metalness: 0.92, roughness: 0.34, clearcoat: 0.12 },
  concrete: { color: "#777a78", metalness: 0.02, roughness: 0.91 },
  "weathered-wood": { color: "#79583b", metalness: 0.02, roughness: 0.82 },
  rubber: { color: "#202326", metalness: 0.01, roughness: 0.94 },
  fabric: { color: "#626970", metalness: 0, roughness: 0.94, sheen: 0.28 },
  bark: { color: "#594331", metalness: 0, roughness: 0.96 },
  soil: { color: "#5c4936", metalness: 0, roughness: 0.98 },
  foliage: { color: "#58734a", metalness: 0, roughness: 0.84, sheen: 0.12 },
  ceramic: { color: "#d2d0c8", metalness: 0, roughness: 0.24, clearcoat: 0.36 },
  glass: { color: "#d7e3e8", metalness: 0, roughness: 0.08, transmission: 0.9, ior: 1.48 },
};

/** Creates a physically-based material with matching procedural maps, when supplied. */
export function createProceduralPbrMaterial(
  kind: SurfaceKind,
  maps?: ProceduralSurfaceMaps,
  overrides: Partial<THREE.MeshPhysicalMaterialParameters> = {},
): THREE.MeshPhysicalMaterial {
  const preset = SURFACE_PRESETS[kind];
  if (!preset) throw new Error(`Unknown procedural surface profile: ${kind}`);
  return new THREE.MeshPhysicalMaterial({
    color: preset.color,
    metalness: preset.metalness,
    roughness: preset.roughness,
    clearcoat: preset.clearcoat ?? 0,
    sheen: preset.sheen ?? 0,
    transmission: preset.transmission ?? 0,
    ior: preset.ior ?? 1.5,
    map: maps?.map,
    roughnessMap: maps?.roughnessMap,
    normalMap: maps?.normalMap,
    bumpMap: maps?.bumpMap,
    bumpScale: maps ? 0.018 : 0,
    aoMap: maps?.aoMap,
    aoMapIntensity: maps ? 0.48 : 1,
    normalScale: new THREE.Vector2(0.55, 0.55),
    ...overrides,
  });
}

/** Releases maps and material independently from shared geometry ownership. */
export function disposeProceduralSurface(material: THREE.Material, maps?: ProceduralSurfaceMaps): void {
  material.dispose();
  maps?.dispose();
}
