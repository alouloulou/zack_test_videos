import * as THREE from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";

/**
 * Zack Cinema Master v2.2.6 — `zackHDRILighting.ts`
 *
 * Eliminates the flat clinical white look by pairing controlled low-ambient CC0 Poly Haven HDRI
 * reflections (`PMREMGenerator`) with ONE sculpted high-contrast directional key light,
 * a dedicated rim light separating hair/shoulders from darker architectural surfaces,
 * and strict real-world meter scale helpers (`fitPropToRealWorldHeight` vs `fitPropToRealWorldMaxDim`).
 */

export type ZackHDRIPreset = "dramatic_explainer" | "studio_daylight" | "interior_warm" | "outdoor_puresky";

export const REAL_WORLD_SCALE_M = {
  adultMaleHeight: 1.78,
  adultFemaleHeight: 1.66,
  childHeight: 1.28,
  doorHeight: 2.15,
  doorWidth: 0.95,
  ceilingStandard: 3.2,
  ceilingHall: 4.5,
  counterHeight: 0.95,
  deskHeight: 0.75,
  chairSeatHeight: 0.45,
  suitcaseHeight: 0.62,
  toolboxMaxDim: 0.48,
  wrenchMaxDim: 0.28,
  fireExtinguisherHeight: 0.58,
  storageCabinetHeight: 1.95,
} as const;

export interface ZackHDRIOptions {
  preset: ZackHDRIPreset;
  hdriUrl: string;
  envIntensity?: number;
  keyIntensity?: number;
  rimIntensity?: number;
  keyPosition?: [number, number, number];
  rimPosition?: [number, number, number];
  shadowBoundsM?: number;
  showBackground?: boolean;
}

const pmremCache = new Map<string, Promise<THREE.Texture>>();

export function loadHDRIEnvironment(
  renderer: THREE.WebGLRenderer,
  hdriUrl: string
): Promise<THREE.Texture> {
  const existing = pmremCache.get(hdriUrl);
  if (existing) return existing;

  const p = new Promise<THREE.Texture>((resolve, reject) => {
    const loader = new RGBELoader();
    loader.load(
      hdriUrl,
      (hdrTex) => {
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const envRT = pmrem.fromEquirectangular(hdrTex);
        hdrTex.dispose();
        pmrem.dispose();
        resolve(envRT.texture);
      },
      undefined,
      reject
    );
  });
  pmremCache.set(hdriUrl, p);
  return p;
}

export async function applyZackHDRILighting(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  opts: ZackHDRIOptions
): Promise<THREE.Group> {
  const isDramatic = opts.preset === "dramatic_explainer";
  const isWarm = opts.preset === "interior_warm";

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = isDramatic ? 0.96 : isWarm ? 1.02 : 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const envTex = await loadHDRIEnvironment(renderer, opts.hdriUrl);
  scene.environment = envTex;
  // Drop ambient HDRI intensity significantly for dramatic_explainer so shadows actually sculpt forms!
  const defaultEnv = isDramatic ? 0.34 : isWarm ? 0.55 : 0.72;
  (scene as unknown as { environmentIntensity?: number }).environmentIntensity = opts.envIntensity ?? defaultEnv;
  if (opts.showBackground) {
    scene.background = envTex;
  }

  const rig = new THREE.Group();
  rig.name = `ZackHDRILightRig_${opts.preset}`;

  // Low-level hemisphere bounce (keeps shadow side readable without washing out contrast!)
  const hemiSky = isDramatic ? 0x8fa8c8 : isWarm ? 0xffe4c4 : 0xdce8f8;
  const hemiGround = isDramatic ? 0x1c1e22 : 0x38342e;
  const hemiInt = isDramatic ? 0.24 : isWarm ? 0.42 : 0.52;
  rig.add(new THREE.HemisphereLight(hemiSky, hemiGround, hemiInt));

  // ONE strong sculpted directional key light with tight 2048px soft shadows
  const keyColor = isDramatic ? 0xfff0d8 : isWarm ? 0xffeccf : 0xfffaf2;
  const key = new THREE.DirectionalLight(keyColor, opts.keyIntensity ?? (isDramatic ? 3.45 : 2.75));
  const kp = opts.keyPosition ?? [5.2, 7.6, 4.4];
  key.position.set(kp[0], kp[1], kp[2]);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const sb = opts.shadowBoundsM ?? 7.0;
  key.shadow.camera.left = -sb;
  key.shadow.camera.right = sb;
  key.shadow.camera.top = sb;
  key.shadow.camera.bottom = -sb;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 28;
  key.shadow.bias = -0.00018;
  key.shadow.normalBias = 0.022;
  rig.add(key);

  // Dedicated high-contrast Rim Light carving shoulders/hair cleanly off darker walls
  const rimColor = isDramatic ? 0x7cb8ff : 0xd6e6ff;
  const rim = new THREE.DirectionalLight(rimColor, opts.rimIntensity ?? (isDramatic ? 1.85 : 0.95));
  const rp = opts.rimPosition ?? [-4.8, 4.6, -5.2];
  rim.position.set(rp[0], rp[1], rp[2]);
  rig.add(rim);

  scene.add(rig);
  return rig;
}

/**
 * Normalizes any upright imported GLB prop (cabinets, doors, extinguishers, chairs) to an exact
 * real-world height in meters and grounds its base cleanly to `y = floorY`.
 */
export function fitPropToRealWorldHeight(
  obj: THREE.Object3D,
  targetHeightM: number,
  floorY = 0
): THREE.Vector3 {
  obj.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(obj);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  if (rawSize.y > 1e-4) {
    obj.scale.multiplyScalar(targetHeightM / rawSize.y);
  }
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (!box.isEmpty()) {
    obj.position.y += floorY - box.min.y;
    obj.updateMatrixWorld(true);
  }
  const finalSize = new THREE.Vector3();
  new THREE.Box3().setFromObject(obj).getSize(finalSize);
  return finalSize;
}

/**
 * Normalizes any flat or horizontal imported GLB prop (toolboxes, wrenches, laptops, briefcases)
 * by its LARGEST dimension (`max(x, y, z)`) so flat props NEVER scale up to mattress size!
 */
export function fitPropToRealWorldMaxDim(
  obj: THREE.Object3D,
  maxDimM: number,
  floorY = 0
): THREE.Vector3 {
  obj.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(obj);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const maxAxis = Math.max(rawSize.x, rawSize.y, rawSize.z);
  if (maxAxis > 1e-4) {
    obj.scale.multiplyScalar(maxDimM / maxAxis);
  }
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (!box.isEmpty()) {
    obj.position.y += floorY - box.min.y;
    obj.updateMatrixWorld(true);
  }
  const finalSize = new THREE.Vector3();
  new THREE.Box3().setFromObject(obj).getSize(finalSize);
  return finalSize;
}
