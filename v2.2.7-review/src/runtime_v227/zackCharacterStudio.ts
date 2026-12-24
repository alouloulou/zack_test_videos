import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";

/**
 * Character Studio runtime utilities for the bundled MPFB2 cast and Humanoit-authored variants.
 *
 * Important capability boundary:
 * - The eight bundled GLBs expose 21 facial-expression morphs, not arbitrary nose/jaw/age/body
 *   sculpt controls. This module never pretends that expression morphs reshape identity.
 * - Structural face/body changes, new hair silhouettes and new garments must be authored as a
 *   new GLB variant (Humanoit or another proper character-authoring tool) and audited here.
 * - Runtime appearance profiles tint existing PBR material slots while preserving texture maps.
 */

export type CharacterMaterialRole = "skin" | "hair" | "brow" | "eyes-face" | "clothing" | "footwear" | "teeth" | "accessory" | "unknown";

export interface CharacterMorphCapability {
  meshName: string;
  names: string[];
}

export interface CharacterCapabilityReport {
  name: string;
  heightM: number;
  nodeCount: number;
  meshCount: number;
  skinnedMeshCount: number;
  skeletons: Array<{ meshName: string; jointCount: number; jointNames: string[] }>;
  morphMeshes: CharacterMorphCapability[];
  materialSlots: Array<{ meshName: string; materialName: string; role: CharacterMaterialRole }>;
  hasStructuralFaceMorphs: boolean;
  warnings: string[];
}

export interface CharacterAppearanceProfile {
  /** Optional subtle multipliers; they do not replace the authored skin texture. */
  skinTintHex?: number;
  hairTintHex?: number;
  clothingTintHex?: number;
  pantsTintHex?: number;
  footwearTintHex?: number;
  eyeTintHex?: number;
  /** Exact material-name overrides take precedence over role tints. */
  materialOverrides?: Record<string, { colorHex?: number; roughness?: number; metalness?: number }>;
  /** Only morphs exposed by the loaded GLB are accepted. */
  morphWeights?: Record<string, number>;
}

export interface RigBindPoseDifference {
  bone: string;
  positionDeltaM: number;
  orientationDeltaDeg: number;
}

export interface RigCompatibilityReport {
  /** Name/hierarchy compatibility only; does not by itself prove bind-pose compatibility. */
  compatible: boolean;
  missingTargetBones: string[];
  extraSourceBones: string[];
  hierarchyMismatches: string[];
  orderedJointMatch: boolean;
  bindPoseDifferences: RigBindPoseDifference[];
  maxBindPositionDeltaM: number;
  maxBindOrientationDeltaDeg: number;
  requiresRetargetReview: boolean;
}

function cleanBoneName(name: string): string {
  return name.replace(/:/g, "");
}

export function classifyCharacterMaterial(meshName: string, materialName: string): CharacterMaterialRole {
  const name = `${meshName} ${materialName}`.toLowerCase();
  if (/(tooth|teeth)/.test(name)) return "teeth";
  if (/(eyebrow|eyelash|brow)/.test(name)) return "brow";
  if (/(hair|short\d|bob\d|afro|braid|ponytail|beard|mustache)/.test(name)) return "hair";
  if (/(shoe|boot|sneaker|footwear)/.test(name)) return "footwear";
  if (/(body|skin|base)/.test(name)) return "skin";
  if (/(eye|high.poly|iris|sclera)/.test(name)) return "eyes-face";
  if (/(shirt|suit|jacket|coat|dress|overall|trouser|pants|jean|skirt|short|sweater|blouse|uniform|workwear|garment|cloth)/.test(name)) return "clothing";
  return "unknown";
}

export function inspectCharacterObject(root: THREE.Object3D, expectedHeightM = 1.7): CharacterCapabilityReport {
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const size = bounds.getSize(new THREE.Vector3());
  const report: CharacterCapabilityReport = {
    name: root.name || "unnamed-character",
    heightM: size.y,
    nodeCount: 0,
    meshCount: 0,
    skinnedMeshCount: 0,
    skeletons: [],
    morphMeshes: [],
    materialSlots: [],
    hasStructuralFaceMorphs: false,
    warnings: [],
  };
  root.traverse((object) => {
    report.nodeCount++;
    if (!(object as THREE.Mesh).isMesh) return;
    const mesh = object as THREE.Mesh;
    report.meshCount++;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      report.skinnedMeshCount++;
      const skinned = mesh as THREE.SkinnedMesh;
      const jointNames = skinned.skeleton.bones.map((bone) => cleanBoneName(bone.name));
      report.skeletons.push({ meshName: mesh.name, jointCount: jointNames.length, jointNames });
    }
    if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      const names = Object.keys(mesh.morphTargetDictionary);
      report.morphMeshes.push({ meshName: mesh.name, names });
      // Expression controls such as jawOpen and noseSneer are NOT structural sculpt controls.
      // Only explicit shape/width/volume morph names count as identity geometry controls.
      const structural = names.some((name) => /^(nose(?!sneer)|jaw(?!open)|cheek|face(width|depth|shape)|head(width|depth|shape)|chin(shape|width|depth)|body(fat|shape|width)|shoulder(width|shape)|hip(width|shape)|height(scale|shape))/i.test(name));
      report.hasStructuralFaceMorphs ||= structural;
    }
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      report.materialSlots.push({ meshName: mesh.name, materialName: material.name || "unnamed-material", role: classifyCharacterMaterial(mesh.name, material.name || "") });
    }
  });

  if (Math.abs(report.heightM - expectedHeightM) > 0.35) {
    report.warnings.push(`Measured height ${report.heightM.toFixed(2)}m differs from expected ${expectedHeightM.toFixed(2)}m; verify GLB unit scale and grounding.`);
  }
  if (!report.skinnedMeshCount) report.warnings.push("No skinned meshes found; this GLB cannot use the bundled skeletal mocap directly.");
  if (!report.morphMeshes.length) report.warnings.push("No morph targets found; facial expressions require authored bones or a replacement face asset.");
  if (!report.hasStructuralFaceMorphs) report.warnings.push("Morph targets appear expression-only; jawOpen/noseSneer/blink controls do not reshape identity. Structural face/body changes require a newly authored compatible variant.");
  return report;
}

/** Applies tints to existing PBR slots without removing authored diffuse/normal/roughness maps. */
export function applyCharacterAppearance(root: THREE.Object3D, profile: CharacterAppearanceProfile): string[] {
  const warnings: string[] = [];
  root.traverse((object) => {
    if (!(object as THREE.Mesh).isMesh) return;
    const mesh = object as THREE.Mesh;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const updated = materials.map((source) => {
      const material = source.clone() as THREE.MeshStandardMaterial;
      const materialName = material.name || "";
      const role = classifyCharacterMaterial(mesh.name, materialName);
      const exact = profile.materialOverrides?.[materialName];
      const isLowerGarment = /(pant|jean|trouser|skirt|short)/i.test(`${mesh.name} ${materialName}`);
      const tint = exact?.colorHex ?? (
        role === "skin" ? profile.skinTintHex :
        role === "hair" ? profile.hairTintHex :
        role === "clothing" ? (isLowerGarment ? (profile.pantsTintHex ?? profile.clothingTintHex) : profile.clothingTintHex) :
        role === "footwear" ? profile.footwearTintHex :
        role === "eyes-face" ? profile.eyeTintHex : undefined
      );
      if (tint !== undefined) material.color.setHex(tint);
      if (exact?.roughness !== undefined) material.roughness = THREE.MathUtils.clamp(exact.roughness, 0.02, 1);
      if (exact?.metalness !== undefined) material.metalness = THREE.MathUtils.clamp(exact.metalness, 0, 1);
      if (role === "skin") {
        material.metalness = 0;
        material.roughness = Math.max(0.48, Math.min(0.72, material.roughness));
      } else if (role === "hair") {
        material.metalness = 0;
        material.roughness = Math.max(0.48, Math.min(0.82, material.roughness));
        material.side = THREE.DoubleSide;
      } else if (role === "clothing") {
        material.metalness = Math.min(0.08, material.metalness);
        material.roughness = Math.max(0.58, material.roughness);
      } else if (role === "footwear") {
        material.metalness = Math.min(0.12, material.metalness);
      }
      return material;
    });
    mesh.material = Array.isArray(mesh.material) ? updated : updated[0];
  });

  if (profile.morphWeights) {
    const missing: string[] = [];
    const available = new Set<string>();
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.morphTargetDictionary) {
        Object.keys(mesh.morphTargetDictionary).forEach((name) => available.add(name));
      }
    });
    for (const name of Object.keys(profile.morphWeights)) if (!available.has(name)) missing.push(name);
    if (missing.length) warnings.push(`Unsupported morph target(s) ignored: ${missing.join(", ")}`);
    applyCharacterMorphWeights(root, profile.morphWeights);
  }
  return warnings;
}

export function applyCharacterMorphWeights(root: THREE.Object3D, weights: Record<string, number>): string[] {
  const missing: string[] = [];
  const applied = new Set<string>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return;
    for (const [name, value] of Object.entries(weights)) {
      const index = mesh.morphTargetDictionary[name];
      if (index === undefined) continue;
      mesh.morphTargetInfluences[index] = THREE.MathUtils.clamp(value, 0, 1);
      applied.add(name);
    }
  });
  for (const name of Object.keys(weights)) if (!applied.has(name)) missing.push(name);
  return missing;
}



export interface CharacterSurfaceTuning {
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  sheenRoughness?: number;
  sheenColorHex?: number;
  ior?: number;
}

export type CharacterLookdevSettings = Partial<Record<CharacterMaterialRole, CharacterSurfaceTuning>>;

export interface CharacterLookdevReport {
  upgradedMaterialCount: number;
  preservedTextureCount: number;
  roleCounts: Partial<Record<CharacterMaterialRole, number>>;
  warnings: string[];
}

const DEFAULT_CHARACTER_SURFACES: Record<Exclude<CharacterMaterialRole, "unknown" | "accessory">, CharacterSurfaceTuning> = {
  skin: { roughness: 0.62, metalness: 0, clearcoat: 0.045, clearcoatRoughness: 0.66, ior: 1.38 },
  hair: { roughness: 0.60, metalness: 0, clearcoat: 0.06, clearcoatRoughness: 0.52, ior: 1.42 },
  brow: { roughness: 0.78, metalness: 0 },
  "eyes-face": { roughness: 0.18, metalness: 0, clearcoat: 0.48, clearcoatRoughness: 0.10, ior: 1.46 },
  clothing: { roughness: 0.76, metalness: 0.02, sheen: 0.18, sheenRoughness: 0.84, sheenColorHex: 0xffffff },
  footwear: { roughness: 0.48, metalness: 0.04, clearcoat: 0.16, clearcoatRoughness: 0.42 },
  teeth: { roughness: 0.34, metalness: 0, clearcoat: 0.10, clearcoatRoughness: 0.24, ior: 1.40 },
};

function toPhysicalMaterial(source: THREE.MeshStandardMaterial): THREE.MeshPhysicalMaterial {
  if ((source as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
    return source.clone() as THREE.MeshPhysicalMaterial;
  }
  const target = new THREE.MeshPhysicalMaterial();
  target.name = source.name;
  target.color.copy(source.color);
  target.roughness = source.roughness;
  target.metalness = source.metalness;
  target.map = source.map;
  target.lightMap = source.lightMap;
  target.lightMapIntensity = source.lightMapIntensity;
  target.aoMap = source.aoMap;
  target.aoMapIntensity = source.aoMapIntensity;
  target.emissive.copy(source.emissive);
  target.emissiveMap = source.emissiveMap;
  target.emissiveIntensity = source.emissiveIntensity;
  target.bumpMap = source.bumpMap;
  target.bumpScale = source.bumpScale;
  target.normalMap = source.normalMap;
  target.normalMapType = source.normalMapType;
  target.normalScale.copy(source.normalScale);
  target.displacementMap = source.displacementMap;
  target.displacementScale = source.displacementScale;
  target.displacementBias = source.displacementBias;
  target.roughnessMap = source.roughnessMap;
  target.metalnessMap = source.metalnessMap;
  target.alphaMap = source.alphaMap;
  target.envMap = source.envMap;
  target.envMapIntensity = source.envMapIntensity;
  target.wireframe = source.wireframe;
  target.wireframeLinewidth = source.wireframeLinewidth;
  target.flatShading = source.flatShading;
  target.vertexColors = source.vertexColors;
  target.transparent = source.transparent;
  target.opacity = source.opacity;
  target.alphaTest = source.alphaTest;
  target.side = source.side;
  target.depthTest = source.depthTest;
  target.depthWrite = source.depthWrite;
  target.colorWrite = source.colorWrite;
  target.toneMapped = source.toneMapped;
  target.fog = source.fog;
  target.dithering = source.dithering;
  target.visible = source.visible;
  target.userData = { ...source.userData };
  return target;
}

/**
 * Upgrade supported character material roles to MeshPhysicalMaterial while preserving source
 * texture maps, UV transforms, base color and opacity settings. This improves material response
 * only; it does not add geometry, skin pores, hair strands or new clothing silhouettes.
 */
export function applyCharacterLookdev(
  root: THREE.Object3D,
  overrides: CharacterLookdevSettings = {},
): CharacterLookdevReport {
  const report: CharacterLookdevReport = { upgradedMaterialCount: 0, preservedTextureCount: 0, roleCounts: {}, warnings: [] };
  root.traverse((object) => {
    if (!(object as THREE.Mesh).isMesh) return;
    const mesh = object as THREE.Mesh;
    const sourceMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const replacements = sourceMaterials.map((sourceMaterial) => {
      if (!(sourceMaterial as THREE.MeshStandardMaterial).isMeshStandardMaterial) return sourceMaterial.clone();
      const standard = sourceMaterial as THREE.MeshStandardMaterial;
      const role = classifyCharacterMaterial(mesh.name, standard.name || "");
      if (role === "unknown" || role === "accessory") return standard.clone();
      const settings = { ...(DEFAULT_CHARACTER_SURFACES[role as keyof typeof DEFAULT_CHARACTER_SURFACES] ?? {}), ...(overrides[role] ?? {}) };
      const physical = toPhysicalMaterial(standard);
      if (settings.roughness !== undefined) physical.roughness = THREE.MathUtils.clamp(settings.roughness, 0.02, 1);
      if (settings.metalness !== undefined) physical.metalness = THREE.MathUtils.clamp(settings.metalness, 0, 1);
      if (settings.clearcoat !== undefined) physical.clearcoat = THREE.MathUtils.clamp(settings.clearcoat, 0, 1);
      if (settings.clearcoatRoughness !== undefined) physical.clearcoatRoughness = THREE.MathUtils.clamp(settings.clearcoatRoughness, 0.02, 1);
      if (settings.sheen !== undefined) physical.sheen = THREE.MathUtils.clamp(settings.sheen, 0, 1);
      if (settings.sheenRoughness !== undefined) physical.sheenRoughness = THREE.MathUtils.clamp(settings.sheenRoughness, 0.02, 1);
      if (settings.sheenColorHex !== undefined) physical.sheenColor.setHex(settings.sheenColorHex);
      if (settings.ior !== undefined) physical.ior = THREE.MathUtils.clamp(settings.ior, 1, 2.333);
      physical.needsUpdate = true;
      report.upgradedMaterialCount++;
      report.roleCounts[role] = (report.roleCounts[role] ?? 0) + 1;
      report.preservedTextureCount += [standard.map, standard.normalMap, standard.roughnessMap, standard.metalnessMap, standard.aoMap, standard.emissiveMap].filter(Boolean).length;
      return physical;
    });
    mesh.material = Array.isArray(mesh.material) ? replacements : replacements[0];
  });
  if (report.upgradedMaterialCount === 0) report.warnings.push("No supported StandardMaterial slots were upgraded; inspect the GLB material types and semantic names.");
  return report;
}

/** Compare exact bone names and parent chains before using one character's clips on another. */
export function compareCharacterRigs(sourceRoot: THREE.Object3D, targetRoot: THREE.Object3D): RigCompatibilityReport {
  const collect = (root: THREE.Object3D) => {
    const map = new Map<string, THREE.Bone>();
    root.traverse((object) => {
      if ((object as THREE.Bone).isBone) {
        const bone = object as THREE.Bone;
        map.set(cleanBoneName(bone.name), bone);
      }
    });
    return map;
  };
  const source = collect(sourceRoot);
  const target = collect(targetRoot);
  const missingTargetBones = [...source.keys()].filter((name) => !target.has(name));
  const extraSourceBones = [...target.keys()].filter((name) => !source.has(name));
  const hierarchyMismatches = [...source.entries()]
    .filter(([name, bone]) => target.has(name) && (bone.parent && (bone.parent as THREE.Bone).isBone ? cleanBoneName(bone.parent.name) : "<root>") !==
      (target.get(name)?.parent && (target.get(name)?.parent as THREE.Bone).isBone ? cleanBoneName(target.get(name)!.parent!.name) : "<root>"))
    .map(([name, bone]) => {
      const sourceParent = bone.parent && (bone.parent as THREE.Bone).isBone ? cleanBoneName(bone.parent.name) : "<root>";
      const targetParent = target.get(name)?.parent && (target.get(name)!.parent as THREE.Bone).isBone ? cleanBoneName(target.get(name)!.parent!.name) : "<root>";
      return `${name}: source parent=${sourceParent}, target parent=${targetParent}`;
    });
  const orderedJointMatch = missingTargetBones.length === 0 && extraSourceBones.length === 0 && hierarchyMismatches.length === 0;
  const bindPoseDifferences: RigBindPoseDifference[] = [];
  let maxBindPositionDeltaM = 0;
  let maxBindOrientationDeltaDeg = 0;
  for (const [name, sourceBone] of source) {
    const targetBone = target.get(name);
    if (!targetBone) continue;
    const positionDeltaM = sourceBone.position.distanceTo(targetBone.position);
    const sourceQ = sourceBone.quaternion.clone().normalize();
    const targetQ = targetBone.quaternion.clone().normalize();
    const orientationDeltaDeg = THREE.MathUtils.radToDeg(2 * Math.acos(THREE.MathUtils.clamp(Math.abs(sourceQ.dot(targetQ)), 0, 1)));
    maxBindPositionDeltaM = Math.max(maxBindPositionDeltaM, positionDeltaM);
    maxBindOrientationDeltaDeg = Math.max(maxBindOrientationDeltaDeg, orientationDeltaDeg);
    if (positionDeltaM > 0.015 || orientationDeltaDeg > 1.0) bindPoseDifferences.push({ bone: name, positionDeltaM, orientationDeltaDeg });
  }
  return {
    compatible: orderedJointMatch,
    missingTargetBones,
    extraSourceBones,
    hierarchyMismatches,
    orderedJointMatch,
    bindPoseDifferences,
    maxBindPositionDeltaM,
    maxBindOrientationDeltaDeg,
    requiresRetargetReview: !orderedJointMatch || maxBindOrientationDeltaDeg > 1.0,
  };
}

/**
 * Clone a base character safely for a new actor. Skeletons are unique per clone; material and
 * geometry resources remain shared until a per-actor material override is applied.
 */
export function cloneCharacterForActor(source: THREE.Object3D, actorId: string): THREE.Object3D {
  const clone = SkeletonUtils.clone(source);
  clone.name = actorId;
  return clone;
}

/** Returns false-positive-resistant capability notes for a story-specific identity request. */
export function validateCharacterVariantRequest(
  report: CharacterCapabilityReport,
  request: { needsStructuralFaceChange?: boolean; needsNewHairSilhouette?: boolean; needsNewClothingShape?: boolean },
): string[] {
  const notes: string[] = [];
  if (request.needsStructuralFaceChange && !report.hasStructuralFaceMorphs) {
    notes.push("Structural facial changes cannot be produced by this GLB's expression morphs; author a new Humanoit face variant and export a replacement GLB.");
  }
  if (request.needsNewHairSilhouette && !report.materialSlots.some((slot) => slot.role === "hair")) {
    notes.push("No separate hair material/mesh was detected; author a hair mesh/groom in the character editor.");
  }
  if (request.needsNewClothingShape && !report.materialSlots.some((slot) => slot.role === "clothing")) {
    notes.push("No clothing slot was detected; author a skinned garment or full replacement character variant.");
  } else if (request.needsNewClothingShape) {
    notes.push("A clothing material slot is not a garment-shape control; export a rig-compatible wardrobe variant from Humanoit.");
  }
  return notes;
}
