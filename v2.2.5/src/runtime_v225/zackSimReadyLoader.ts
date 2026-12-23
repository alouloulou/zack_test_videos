import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/**
 * Skill 1 (`zack-3d-world-builder`) — `zackSimReadyLoader.ts`
 *
 * Loads commercial CC-BY-4.0 NVIDIA SimReady `.glb` assets (`codepawl/simready-glb`)
 * directly inside Three.js + Remotion using Three.js's built-in `MeshoptDecoder`
 * (supports `EXT_meshopt_compression`, `KHR_mesh_quantization`, `EXT_texture_webp`).
 * Automatically centers XZ, snaps bottom flush to `y = 0.000`, normalizes to exact
 * real-world meters, enables shadows, and returns precise `Box3` dimensions for
 * zero-overlap character/prop physics clearance.
 */

export interface SimReadyLoadOpts {
  targetHeightM?: number;
  targetMaxDimM?: number;
  rotateYRad?: number;
  xrayMode?: boolean;
}

export interface LoadedSimReadyProp {
  root: THREE.Group;
  size: THREE.Vector3;
  box: THREE.Box3;
}

const simReadyCache = new Map<string, Promise<THREE.Group>>();

function loadRawSimReady(url: string): Promise<THREE.Group> {
  const existing = simReadyCache.get(url);
  if (existing) return existing;

  const p = new Promise<THREE.Group>((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      (err) => reject(err)
    );
  });
  simReadyCache.set(url, p);
  return p;
}

export async function loadSimReadyPropGLB(
  url: string,
  opts: SimReadyLoadOpts = {}
): Promise<LoadedSimReadyProp> {
  const base = await loadRawSimReady(url);
  const clone = base.clone(true);

  const root = new THREE.Group();
  root.name = `SimReady_${url.split("/").pop()?.replace(".glb", "") ?? "prop"}`;

  if (opts.rotateYRad) {
    clone.rotation.y = opts.rotateYRad;
  }

  // Measure raw bounds
  clone.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(clone);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  let scale = 1.0;
  if (opts.targetHeightM && rawSize.y > 1e-4) {
    scale = opts.targetHeightM / rawSize.y;
  } else if (opts.targetMaxDimM) {
    const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z);
    if (maxDim > 1e-4) scale = opts.targetMaxDimM / maxDim;
  }

  clone.scale.multiplyScalar(scale);
  clone.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(clone);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  // Center XZ cleanly and ground bottom mathematically flush to y = 0.000
  clone.position.x -= scaledCenter.x;
  clone.position.z -= scaledCenter.z;
  clone.position.y -= scaledBox.min.y;

  clone.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.castShadow = !opts.xrayMode;
      m.receiveShadow = true;
      if (opts.xrayMode) {
        m.material = new THREE.MeshPhysicalMaterial({
          color: 0x3ec8ff,
          transparent: true,
          opacity: 0.22,
          roughness: 0.14,
          metalness: 0.1,
          depthWrite: false,
        });
      }
    }
  });

  root.add(clone);
  root.updateMatrixWorld(true);
  const finalBox = new THREE.Box3().setFromObject(root);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);

  return { root, size: finalSize, box: finalBox };
}

/**
 * Zero-overlap AABB solid collision clearance helper:
 * Keeps any character root position mathematically outside a solid prop's XZ bounding box
 * by at least `marginM` so knees, arms, and torsos NEVER clip through carts, trays, or desks!
 */
export function enforceCharacterPropClearance(
  charPos: [number, number, number],
  propCenterXZ: [number, number],
  propHalfExtentsXZ: [number, number],
  marginM = 0.22
): [number, number, number] {
  const dx = charPos[0] - propCenterXZ[0];
  const dz = charPos[2] - propCenterXZ[1];
  const minX = propHalfExtentsXZ[0] + marginM;
  const minZ = propHalfExtentsXZ[1] + marginM;

  if (Math.abs(dx) < minX && Math.abs(dz) < minZ) {
    const penX = minX - Math.abs(dx);
    const penZ = minZ - Math.abs(dz);
    if (penX < penZ) {
      return [propCenterXZ[0] + (dx >= 0 ? minX : -minX), charPos[1], charPos[2]];
    }
    return [charPos[0], charPos[1], propCenterXZ[1] + (dz >= 0 ? minZ : -minZ)];
  }
  return charPos;
}
