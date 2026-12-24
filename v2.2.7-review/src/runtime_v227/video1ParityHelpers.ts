import * as THREE from 'three';

export const SCALE_CHART = {
  humanHeight: 1.8,
  chairSeat: 0.45,
  tableTop: 0.75,
  luggageHeight: 0.55,
};

export function groundToY(obj: THREE.Object3D, targetY = 0): void {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (!box.isEmpty()) {
    obj.position.y += targetY - box.min.y;
    obj.updateMatrixWorld(true);
  }
}

export function normalizeGlbMaterials(root: THREE.Object3D): void {
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std && 'roughness' in std) {
          std.roughness = Math.max(std.roughness ?? 0.7, 0.55);
        }
        if (std && 'metalness' in std) {
          std.metalness = Math.min(std.metalness ?? 0.0, 0.15);
        }
      }
    }
  });
}

export function applyIdleBreathing(obj: THREE.Object3D, timeSec: number, speaking = false): void {
  const breath = Math.sin(timeSec * 2.2) * 0.015;
  obj.scale.y = 1 + breath;
  const nod = speaking ? Math.sin(timeSec * 7.5) * 0.04 : Math.sin(timeSec * 1.1) * 0.015;
  obj.rotation.x = nod;
}
