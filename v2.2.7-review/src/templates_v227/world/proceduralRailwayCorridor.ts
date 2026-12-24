import * as THREE from 'three';

export interface RailwayCorridorOptions {
  points: THREE.Vector3[];
  gauge?: number;
  sleeperSpacing?: number;
  sleeperCount?: number;
  railRadius?: number;
  includeBallast?: boolean;
}

export interface RailwayCorridorHandles {
  group: THREE.Group;
  centerline: THREE.CatmullRomCurve3;
  sleeperCount: number;
  railMeshes: THREE.Mesh[];
}

/** Adds physically scaled rails, a sleeper bed and ballast under an authored rail path. */
export function createProceduralRailwayCorridor(options: RailwayCorridorOptions): RailwayCorridorHandles {
  if (options.points.length < 2) throw new Error('Railway corridor needs at least two path points.');
  const gauge = options.gauge ?? 1.435;
  const sleeperSpacing = options.sleeperSpacing ?? 0.62;
  const railRadius = options.railRadius ?? 0.045;
  const group = new THREE.Group(); group.name = 'ProceduralRailwayCorridor';
  const curve = new THREE.CatmullRomCurve3(options.points.map((point) => point.clone()), false, 'centripetal');
  const length = curve.getLength();
  const sleeperCount = options.sleeperCount ?? Math.max(2, Math.floor(length / sleeperSpacing));
  const sleeperGeometry = new THREE.BoxGeometry(gauge + 0.62, 0.16, 0.24);
  const sleeperMaterial = new THREE.MeshStandardMaterial({ color: '#4a4034', roughness: 0.93 });
  const sleepers = new THREE.InstancedMesh(sleeperGeometry, sleeperMaterial, sleeperCount);
  sleepers.name = 'RailwaySleepers'; sleepers.castShadow = true; sleepers.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < sleeperCount; i++) {
    const t = sleeperCount <= 1 ? 0 : i / (sleeperCount - 1);
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const yaw = Math.atan2(tangent.x, tangent.z);
    dummy.position.copy(point);
    dummy.position.y += 0.08;
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix(); sleepers.setMatrixAt(i, dummy.matrix);
  }
  sleepers.instanceMatrix.needsUpdate = true;
  group.add(sleepers);

  const railMaterial = new THREE.MeshStandardMaterial({ color: '#8b969a', metalness: 0.92, roughness: 0.28 });
  const leftOffset = gauge * 0.5;
  const rails: THREE.Mesh[] = [];
  for (const sign of [-1, 1]) {
    const railPath = new THREE.CatmullRomCurve3(curve.getSpacedPoints(80).map((point, index, list) => {
      const tangent = curve.getTangentAt(index / Math.max(1, list.length - 1)).normalize();
      const lateral = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
      return point.addScaledVector(lateral, sign * leftOffset).add(new THREE.Vector3(0, 0.19, 0));
    }), false, 'centripetal');
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(railPath, Math.max(80, sleeperCount * 3), railRadius, 10, false), railMaterial);
    mesh.name = sign < 0 ? 'RailLeft' : 'RailRight'; mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh); rails.push(mesh);
  }

  if (options.includeBallast !== false) {
    // Swept trapezoidal shoulder profile: broad at the base, narrower under the sleepers.
    const ballastSamples = Math.max(80, sleeperCount * 3);
    const profile: Array<[number, number]> = [
      [-gauge * 0.78, -0.10], [-gauge * 0.72, -0.015], [-gauge * 0.54, 0.105],
      [gauge * 0.54, 0.105], [gauge * 0.72, -0.015], [gauge * 0.78, -0.10],
    ];
    const positions: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= ballastSamples; i++) {
      const t = i / ballastSamples;
      const center = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t).normalize();
      const lateral = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
      for (const [side, height] of profile) {
        const p = center.clone().addScaledVector(lateral, side);
        p.y += height;
        positions.push(p.x, p.y, p.z);
      }
    }
    for (let i = 0; i < ballastSamples; i++) {
      for (let j = 0; j < profile.length; j++) {
        const next = (j + 1) % profile.length;
        const a = i * profile.length + j;
        const aNext = i * profile.length + next;
        const b = a + profile.length;
        const bNext = aNext + profile.length;
        indices.push(a, b, aNext, aNext, b, bNext);
      }
    }
    const ballastGeometry = new THREE.BufferGeometry();
    ballastGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    ballastGeometry.setIndex(indices); ballastGeometry.computeVertexNormals();
    const ballastMaterial = new THREE.MeshStandardMaterial({ color: '#57544d', roughness: 0.98, metalness: 0.01 });
    const ballast = new THREE.Mesh(ballastGeometry, ballastMaterial);
    ballast.name = 'SweptTrapezoidRailwayBallastBed'; ballast.receiveShadow = true; group.add(ballast);
  }

  group.userData = { gaugeM: gauge, sleeperSpacingM: sleeperSpacing, pathLengthM: length, deterministic: true };
  return { group, centerline: curve, sleeperCount, railMeshes: rails };
}
