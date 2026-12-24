import {
  BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Group,
  InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D,
  SphereGeometry, Vector3,
} from 'three';
import { hash01 } from '../shared/frameMath';

export interface TreeOptions {
  seed?: number;
  height?: number;
  trunkRadius?: number;
  leafCount?: number;
  foliageRadius?: number;
  leafColors?: string[];
}

function taperedBranch(points: Vector3[], startRadius: number, endRadius: number, radial = 9, segments = 18): BufferGeometry {
  const curve = new CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(segments, false);
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const center = curve.getPointAt(u);
    const radius = startRadius * (1 - u) + endRadius * u;
    for (let j = 0; j <= radial; j++) {
      const v = j / radial * Math.PI * 2;
      const normal = frames.normals[i].clone().multiplyScalar(Math.cos(v)).addScaledVector(frames.binormals[i], Math.sin(v)).normalize();
      const vertex = center.clone().addScaledVector(normal, radius);
      positions.push(vertex.x, vertex.y, vertex.z);
      uvs.push(u, j / radial);
      if (i < segments && j < radial) {
        const a = i * (radial + 1) + j, b = a + radial + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

/** Deterministic deciduous tree with tapered branch hierarchy and varied instanced leaves. */
export function createProceduralTree(options: TreeOptions = {}): Group {
  const seed = options.seed ?? 41;
  const height = options.height ?? 7.2;
  const trunkRadius = options.trunkRadius ?? 0.34;
  const foliageRadius = options.foliageRadius ?? height * 0.24;
  const leafCount = options.leafCount ?? 720;
  const root = new Group(); root.name = 'ProceduralTree';
  const bark = new MeshStandardMaterial({ color: '#58402c', roughness: 0.94 });
  const leafMat = new MeshStandardMaterial({ color: '#71965d', roughness: 0.88, side: 2 });

  const trunkPoints = [new Vector3(0, 0, 0), new Vector3(0.05, height * 0.28, 0.01), new Vector3(-0.02, height * 0.57, -0.035), new Vector3(0.04, height * 0.82, 0), new Vector3(0.02, height, 0.02)];
  const trunk = new Mesh(taperedBranch(trunkPoints, trunkRadius, trunkRadius * 0.12, 12, 36), bark);
  trunk.castShadow = true; trunk.receiveShadow = true; root.add(trunk);

  // Main branches radiate at different heights, directions and upward angles.
  const branchTips: Vector3[] = [];
  for (let tier = 0; tier < 4; tier++) {
    const y = height * (0.42 + tier * 0.12);
    const count = tier === 0 ? 4 : 5;
    for (let j = 0; j < count; j++) {
      const index = tier * 7 + j;
      const angle = (j / count) * Math.PI * 2 + tier * 0.73 + hash01(seed, index) * 0.24;
      const length = height * (0.27 - tier * 0.035) * (0.82 + hash01(seed + 11, index) * 0.35);
      const base = new Vector3(Math.sin(angle) * trunkRadius * 0.2, y, Math.cos(angle) * trunkRadius * 0.2);
      const tip = new Vector3(Math.sin(angle) * length, y + length * (0.22 + hash01(seed + 21, index) * 0.16), Math.cos(angle) * length);
      const mid = base.clone().lerp(tip, 0.55).add(new Vector3(0, length * 0.05, 0));
      const branch = new Mesh(taperedBranch([base, mid, tip], trunkRadius * 0.26, trunkRadius * 0.045, 7, 14), bark);
      branch.castShadow = true; root.add(branch); branchTips.push(tip);
    }
  }

  // Leaf canopy: deterministic ellipsoid distribution, with controlled variation.
  const leafGeometry = new SphereGeometry(1, 7, 5);
  leafGeometry.scale(0.075, 0.032, 0.045);
  const leaves = new InstancedMesh(leafGeometry, leafMat, leafCount);
  leaves.name = 'InstancedLeafCanopy'; leaves.castShadow = true; leaves.receiveShadow = true;
  const dummy = new Object3D();
  const up = new Vector3(0, 1, 0);
  const palette = (options.leafColors ?? ['#496c3b', '#5f8249', '#77995a', '#8ba567']).map((c) => new Color(c));
  for (let i = 0; i < leafCount; i++) {
    const yUnit = hash01(seed + 31, i) * 2 - 1;
    const theta = hash01(seed + 47, i) * Math.PI * 2;
    const radial = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
    const r = foliageRadius * Math.cbrt(hash01(seed + 59, i));
    const x = Math.cos(theta) * radial * r;
    const y = height * 0.76 + yUnit * foliageRadius * 0.86;
    const z = Math.sin(theta) * radial * r;
    dummy.position.set(x, y, z);
    const direction = new Vector3(hash01(seed + 71, i) - 0.5, 0.3 + hash01(seed + 83, i) * 0.7, hash01(seed + 97, i) - 0.5).normalize();
    dummy.quaternion.setFromUnitVectors(up, direction);
    const scale = 0.72 + hash01(seed + 103, i) * 0.75;
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix(); leaves.setMatrixAt(i, dummy.matrix);
    leaves.setColorAt(i, palette[Math.floor(hash01(seed + 127, i) * palette.length)]);
  }
  leaves.instanceMatrix.needsUpdate = true;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  root.add(leaves);
  root.userData = { seed, height, foliageRadius, leafCount, branchTips: branchTips.length };
  return root;
}
