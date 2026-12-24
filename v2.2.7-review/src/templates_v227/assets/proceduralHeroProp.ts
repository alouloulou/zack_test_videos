import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry } from 'three';

export interface CaseOptions {
  width?: number; height?: number; depth?: number;
  bodyColor?: string; metalColor?: string; detailLevel?: 'medium' | 'high';
}

/** Detailed hard-shell equipment case starter: bevels, ribs, latches, handle and rivets. */
export function createHeroCase(options: CaseOptions = {}): Group {
  const w = options.width ?? 0.72, h = options.height ?? 0.48, d = options.depth ?? 0.34;
  const high = options.detailLevel !== 'medium';
  const group = new Group(); group.name = 'HeroCase';
  const bodyMat = new MeshStandardMaterial({ color: options.bodyColor ?? '#263746', roughness: 0.38, metalness: 0.24 });
  const edgeMat = new MeshStandardMaterial({ color: options.metalColor ?? '#9ba6ac', roughness: 0.28, metalness: 0.86 });
  const darkMat = new MeshStandardMaterial({ color: '#141a1e', roughness: 0.58, metalness: 0.18 });
  const body = new Mesh(new BoxGeometry(w, h, d), bodyMat); body.position.y = h / 2; body.castShadow = true; body.receiveShadow = true; group.add(body);

  // Reinforced perimeter rails and corner guards.
  const rail = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const m = new Mesh(new BoxGeometry(sx, sy, sz), edgeMat); m.position.set(x, y, z); m.castShadow = true; group.add(m);
  };
  for (const z of [-d / 2 + 0.018, d / 2 - 0.018]) {
    rail(0, 0.035, z, w * 0.94, 0.024, 0.022);
    rail(0, h - 0.035, z, w * 0.94, 0.024, 0.022);
    if (high) for (let i = 0; i < 7; i++) rail(-w * 0.38 + i * w * 0.126, h * 0.5, z, 0.012, h * 0.66, 0.012);
  }
  for (const x of [-w / 2 + 0.026, w / 2 - 0.026]) {
    for (const z of [-d / 2 + 0.026, d / 2 - 0.026]) {
      const guard = new Mesh(new BoxGeometry(0.074, 0.12, 0.074), edgeMat);
      guard.position.set(x, h * 0.5, z); guard.castShadow = true; group.add(guard);
    }
  }
  // Front latches and visible hinge plates.
  for (const x of [-w * 0.25, w * 0.25]) {
    const latch = new Mesh(new BoxGeometry(0.085, 0.09, 0.028), edgeMat);
    latch.position.set(x, h * 0.58, d / 2 + 0.014); latch.castShadow = true; group.add(latch);
    const hinge = new Mesh(new BoxGeometry(0.08, 0.035, 0.025), darkMat);
    hinge.position.set(x, h * 0.18, d / 2 + 0.013); group.add(hinge);
  }
  // Handle and grip.
  const handle = new Mesh(new TorusGeometry(0.105, 0.014, 8, 24, Math.PI), edgeMat);
  handle.rotation.z = Math.PI; handle.position.set(0, h + 0.085, 0); handle.castShadow = true; group.add(handle);
  const grip = new Mesh(new CylinderGeometry(0.024, 0.024, 0.19, 16), darkMat);
  grip.rotation.z = Math.PI / 2; grip.position.set(0, h + 0.085, 0); group.add(grip);
  // Rivets on both long faces.
  if (high) for (const z of [-d / 2 - 0.004, d / 2 + 0.004]) for (const x of [-w * 0.42, -w * 0.14, w * 0.14, w * 0.42]) {
    for (const y of [0.09, h - 0.09]) {
      const rivet = new Mesh(new CylinderGeometry(0.009, 0.009, 0.008, 10), edgeMat);
      rivet.rotation.x = Math.PI / 2; rivet.position.set(x, y, z); group.add(rivet);
    }
  }
  group.userData.assetQuality = high ? 'high-detail procedural starter' : 'medium-detail blockout';
  return group;
}
