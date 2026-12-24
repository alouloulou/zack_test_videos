import * as THREE from 'three';
import {
  createProceduralTerrainGeometry,
  sampleProceduralTerrainHeight,
  createInstancedScatterMesh,
  generatePoissonScatter,
} from '../../runtime_v227/zackProceduralWorld';
import {
  createProceduralPbrMaterial,
  createProceduralSurfaceMaps,
} from '../../runtime_v227/zackProceduralSurfaceLab';
import { createProceduralTree } from '../assets/proceduralTree';

export interface ForestWorldOptions {
  seed?: number;
  width?: number;
  depth?: number;
  treeCount?: number;
  heroTreeCount?: number;
  grassCount?: number;
  includeClearing?: boolean;
}

export interface ForestWorldHandles {
  group: THREE.Group;
  terrain: THREE.Mesh;
  heroTrees: THREE.Group[];
  foliageInstances: THREE.InstancedMesh;
  trunkInstances: THREE.InstancedMesh;
  grassInstances: THREE.InstancedMesh;
  dispose(): void;
}

function makeGrassBladeGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.035, 0, 0, 0.035, 0, 0, 0, 0.48, 0,
    0, 0, -0.035, 0, 0, 0.035, 0, 0.42, 0,
    -0.025, 0, -0.025, 0.025, 0, 0.025, 0, 0.34, 0.02,
  ], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1, 0, 0, 1, 0, 0.5, 1, 0, 0, 1, 0, 0.5, 1], 2));
  geometry.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Reference-quality forest staging template: terrain relief, detailed near trees,
 * instanced mid/far canopy, varied understory, grass and controlled clearings.
 * Supply authored hero fauna/characters/props and camera-specific set dressing separately.
 */
export function createProceduralForestWorld(options: ForestWorldOptions = {}): ForestWorldHandles {
  const seed = options.seed ?? 26017;
  const width = options.width ?? 180;
  const depth = options.depth ?? 180;
  const treeCount = options.treeCount ?? 280;
  const heroTreeCount = Math.min(options.heroTreeCount ?? 8, 24);
  const root = new THREE.Group();
  root.name = 'ProceduralForestWorld';

  const groundMaps = createProceduralSurfaceMaps({
    size: 512, seed: seed + 1, baseColor: '#566044', roughness: 0.97,
    variation: 0.20, repeat: [width / 12, depth / 12], worldScale: 1.15,
  });
  const groundMaterial = createProceduralPbrMaterial('soil', groundMaps, { color: '#66704d', roughness: 0.98, normalScale: new THREE.Vector2(0.8, 0.8) });
  const terrainOptions = {
    width, depth, segmentsX: 180, segmentsZ: 180, seed, baseHeight: -0.8,
    amplitude: 7.5, frequency: 0.022, octaves: 6, ridgeMix: 0.28,
    heightMask: (x: number) => 0.72 + 0.28 * Math.min(1, Math.abs(x) / (width * 0.5)),
  };
  const terrainGeometry = createProceduralTerrainGeometry(terrainOptions);
  const terrain = new THREE.Mesh(terrainGeometry, groundMaterial);
  terrain.name = 'ForestMacroTerrain';
  terrain.receiveShadow = true;
  root.add(terrain);

  const exclusions = options.includeClearing === false ? [] : [{ x: 0, z: 0, radius: 7.5 }];
  const treePoints = generatePoissonScatter({
    bounds: { minX: -width * 0.48, maxX: width * 0.48, minZ: -depth * 0.48, maxZ: depth * 0.48 },
    count: treeCount, minDistance: 4.1, seed: seed + 11, exclusionCircles: exclusions,
    density: (x, z) => 0.72 + 0.28 * Math.abs(Math.sin(x * 0.037) * Math.cos(z * 0.031)),
    heightAt: (x, z) => sampleProceduralTerrainHeight(x, z, terrainOptions),
    scaleRange: [0.72, 1.48],
  });

  // Hero trees retain branch/leaf hierarchy; background trees are batched into instanced tiers.
  const heroTrees: THREE.Group[] = [];
  const heroPoints = treePoints.slice(0, heroTreeCount);
  heroPoints.forEach((point, index) => {
    const tree = createProceduralTree({
      seed: seed + 200 + index * 97,
      height: 7.2 * point.scale,
      trunkRadius: 0.28 * point.scale,
      leafCount: 420,
      foliageRadius: 2.1 * point.scale,
      leafColors: ['#294d35', '#3c6841', '#5a7a48', '#82965a'],
    });
    tree.position.set(point.x, point.y, point.z);
    tree.rotation.y = point.yaw;
    tree.scale.setScalar(1);
    tree.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) { (object as THREE.Mesh).castShadow = true; (object as THREE.Mesh).receiveShadow = true; }
    });
    root.add(tree);
    heroTrees.push(tree);
  });

  const backgroundPoints = treePoints.slice(heroTreeCount);
  const trunkGeometry = new THREE.CylinderGeometry(0.22, 0.42, 1, 12, 2);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: '#493b2b', roughness: 0.97 });
  const trunkMesh = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, backgroundPoints.length);
  trunkMesh.name = 'InstancedForestTrunks';
  trunkMesh.castShadow = true; trunkMesh.receiveShadow = true;
  const canopyGeometry = new THREE.IcosahedronGeometry(1, 2);
  const canopyMaterial = new THREE.MeshStandardMaterial({ color: '#4b7045', roughness: 0.92, side: THREE.DoubleSide });
  const canopyCount = backgroundPoints.length * 5;
  const canopyMesh = new THREE.InstancedMesh(canopyGeometry, canopyMaterial, canopyCount);
  canopyMesh.name = 'InstancedLayeredCanopyMasses';
  canopyMesh.castShadow = true; canopyMesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const trunkColors = ['#463a2c', '#57432f', '#66503a'].map((value) => new THREE.Color(value));
  const leafColors = ['#294b36', '#315b3b', '#467044', '#5e804a', '#7b9256'].map((value) => new THREE.Color(value));
  let canopyIndex = 0;
  backgroundPoints.forEach((point, index) => {
    const height = 5.2 * point.scale;
    dummy.position.set(point.x, point.y + height * 0.5, point.z);
    dummy.rotation.set(0, point.yaw, 0);
    dummy.scale.set(0.42 * point.scale, height, 0.42 * point.scale);
    dummy.updateMatrix(); trunkMesh.setMatrixAt(index, dummy.matrix);
    trunkMesh.setColorAt(index, trunkColors[index % trunkColors.length]);
    for (let cluster = 0; cluster < 5; cluster++) {
      const angle = point.yaw + cluster * (Math.PI * 2 / 5) + Math.sin(index * 2.7 + cluster) * 0.18;
      const radius = (0.95 + 0.22 * Math.sin(index * 1.3 + cluster)) * point.scale;
      const y = point.y + height * (0.56 + cluster * 0.085);
      dummy.position.set(point.x + Math.cos(angle) * radius, y, point.z + Math.sin(angle) * radius);
      dummy.rotation.set(0.12 * Math.sin(cluster), angle, 0.1 * Math.cos(index + cluster));
      dummy.scale.set(1.7 * point.scale, 1.45 * point.scale, 1.6 * point.scale);
      dummy.updateMatrix(); canopyMesh.setMatrixAt(canopyIndex, dummy.matrix);
      canopyMesh.setColorAt(canopyIndex, leafColors[(index + cluster) % leafColors.length]);
      canopyIndex++;
    }
  });
  trunkMesh.instanceMatrix.needsUpdate = true;
  canopyMesh.instanceMatrix.needsUpdate = true;
  if (trunkMesh.instanceColor) trunkMesh.instanceColor.needsUpdate = true;
  if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
  root.add(trunkMesh, canopyMesh);

  // Ground-level grass is clustered and instanced; clearings remain intentionally legible.
  const grassPoints = generatePoissonScatter({
    bounds: { minX: -width * 0.49, maxX: width * 0.49, minZ: -depth * 0.49, maxZ: depth * 0.49 },
    count: options.grassCount ?? 4200, minDistance: 0.42, seed: seed + 29,
    exclusionCircles: exclusions,
    density: (x, z) => 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(x * 0.08 + z * 0.043)),
    heightAt: (x, z) => sampleProceduralTerrainHeight(x, z, terrainOptions) + 0.015,
    scaleRange: [0.52, 1.6],
  });
  const grassGeometry = makeGrassBladeGeometry();
  const grassMaterial = new THREE.MeshStandardMaterial({ color: '#71844e', roughness: 0.95, side: THREE.DoubleSide, vertexColors: false });
  const grassMesh = createInstancedScatterMesh(grassGeometry, grassMaterial, grassPoints, {
    name: 'InstancedGroundCover', seed: seed + 31, scaleJitter: 0.38, tiltRadians: 0.12,
    colorPalette: ['#435f38', '#647b43', '#829253', '#9c9b5b'], castShadow: false, receiveShadow: false,
  });
  root.add(grassMesh);

  return {
    group: root,
    terrain,
    heroTrees,
    foliageInstances: canopyMesh,
    trunkInstances: trunkMesh,
    grassInstances: grassMesh,
    dispose() {
      // Shared geometry/materials occur on many hero and instanced meshes; dispose once.
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        geometries.add(mesh.geometry);
        const assigned = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        assigned.forEach((material) => materials.add(material));
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      groundMaps.dispose();
    },
  };
}
