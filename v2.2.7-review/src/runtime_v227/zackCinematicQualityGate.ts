import * as THREE from "three";

export type ProductionAssetTier = "hero" | "supporting" | "background";
export type AssetSourceKind = "original-procedural" | "project-owned" | "licensed" | "temporary-blockout";

export interface AssetQualityEvidence {
  id: string;
  tier: ProductionAssetTier;
  sourceKind: AssetSourceKind;
  dimensionsM: [number, number, number];
  heroViews: string[];
  geometryFeatures: string[];
  materialChannels: string[];
  semanticParts: string[];
  interactive?: boolean;
  contactAnchors?: string[];
  licenseId?: string;
  replacementTask?: string;
}

export interface QualityIssue {
  code: string;
  severity: "blocker" | "warning";
  target: string;
  message: string;
}

export interface QualityAuditResult {
  passed: boolean;
  issues: QualityIssue[];
}

const addIssue = (issues: QualityIssue[], code: string, severity: QualityIssue["severity"], target: string, message: string) => {
  issues.push({ code, severity, target, message });
};

/** Evidence-based asset gate. It checks production evidence, not visual photorealism itself. */
export function auditAssetQualityEvidence(assets: AssetQualityEvidence[]): QualityAuditResult {
  const issues: QualityIssue[] = [];
  const seen = new Set<string>();
  for (const asset of assets) {
    if (!asset.id?.trim() || seen.has(asset.id)) {
      addIssue(issues, "ASSET_ID_INVALID", "blocker", asset.id || "<empty>", "Asset IDs must be non-empty and unique.");
      continue;
    }
    seen.add(asset.id);
    if (asset.dimensionsM.some((value) => !Number.isFinite(value) || value <= 0)) {
      addIssue(issues, "ASSET_DIMENSIONS_INVALID", "blocker", asset.id, "Record positive real-world dimensions in metres.");
    }
    if (asset.sourceKind === "temporary-blockout") {
      addIssue(issues, asset.tier === "hero" ? "HERO_BLOCKOUT_SHIPS" : "BLOCKOUT_NOT_REPLACED", asset.tier === "hero" ? "blocker" : "warning", asset.id,
        asset.replacementTask ? `Temporary blockout requires replacement: ${asset.replacementTask}` : "Temporary blockout must have an explicit replacement task.");
      if (!asset.replacementTask) addIssue(issues, "BLOCKOUT_TASK_MISSING", "blocker", asset.id, "Temporary assets need an owner and replacement task.");
    }
    if (asset.sourceKind === "licensed" && !asset.licenseId?.trim()) {
      addIssue(issues, "LICENSE_RECORD_MISSING", "blocker", asset.id, "A licensed asset must record its exact license/source identifier.");
    }
    const requiredViews = asset.tier === "hero" ? 3 : asset.tier === "supporting" ? 2 : 1;
    if (new Set(asset.heroViews).size < requiredViews) {
      addIssue(issues, "ASSET_VIEWS_INCOMPLETE", asset.tier === "hero" ? "blocker" : "warning", asset.id, `Need at least ${requiredViews} distinct review view(s) for ${asset.tier} tier.`);
    }
    if (asset.tier === "hero") {
      const features = new Set(asset.geometryFeatures);
      if (features.size < 4) addIssue(issues, "HERO_GEOMETRY_DETAIL_LOW", "blocker", asset.id, "Hero asset needs a documented large/medium/micro geometry plan with at least four actual modeled feature families.");
      const channels = new Set(asset.materialChannels);
      if (!["baseColor", "roughness", "normal"].every((channel) => channels.has(channel))) {
        addIssue(issues, "HERO_MATERIAL_CHANNELS_INCOMPLETE", "blocker", asset.id, "Hero materials must document baseColor, roughness and normal response; material scalar values alone do not count as texture detail.");
      }
      if (new Set(asset.semanticParts).size < 3) addIssue(issues, "HERO_SEMANTIC_PARTS_LOW", "blocker", asset.id, "Hero assets need separately named semantic parts/material zones or an explicit reason why they do not.");
    }
    if (asset.interactive && !asset.contactAnchors?.length) {
      addIssue(issues, "INTERACTION_ANCHOR_MISSING", "blocker", asset.id, "Interactive asset requires measured grip, pivot, hinge, wheel or task-contact anchors.");
    }
  }
  return { passed: !issues.some((issue) => issue.severity === "blocker"), issues };
}

export interface WorldLayerEvidence {
  id: string;
  unitScale: "metres";
  foregroundAssetIds: string[];
  midgroundAssetIds: string[];
  backgroundAssetIds: string[];
  continuityLandmarks: string[];
  motivatedLightIds: string[];
  practicalLightIds: string[];
  cameraPreviewIds: string[];
}

/** Prevents a scene from being signed off as a complete world with only a backdrop and floor. */
export function auditWorldLayerEvidence(worlds: WorldLayerEvidence[]): QualityAuditResult {
  const issues: QualityIssue[] = [];
  for (const world of worlds) {
    for (const [layer, ids] of [["foreground", world.foregroundAssetIds], ["midground", world.midgroundAssetIds], ["background", world.backgroundAssetIds]] as const) {
      if (!ids?.length) addIssue(issues, "WORLD_DEPTH_LAYER_EMPTY", "blocker", world.id, `The ${layer} layer has no designed assets.`);
    }
    if (world.unitScale !== "metres") addIssue(issues, "WORLD_SCALE_UNDECLARED", "blocker", world.id, "World coordinates must declare metres and a consistent axis/origin convention.");
    if (new Set(world.continuityLandmarks).size < 3) addIssue(issues, "WORLD_CONTINUITY_WEAK", "blocker", world.id, "Record at least three stable landmarks to protect geography across shots.");
    if (!world.motivatedLightIds?.length) addIssue(issues, "WORLD_LIGHT_MOTIVATION_MISSING", "blocker", world.id, "Every key light must be motivated by sun, sky, fixture, window, screen or another visible source.");
    if (!world.practicalLightIds?.length) addIssue(issues, "WORLD_PRACTICALS_MISSING", "warning", world.id, "Add or explicitly justify the absence of local practical light sources.");
    if (new Set(world.cameraPreviewIds).size < 3) addIssue(issues, "WORLD_CAMERA_PREVIEWS_INCOMPLETE", "blocker", world.id, "Review at least establishing, action and detail/reverse camera views before sign-off.");
  }
  return { passed: !issues.some((issue) => issue.severity === "blocker"), issues };
}

export interface SceneBudgetLimits {
  maxMeshes?: number;
  maxTriangles?: number;
  maxTextureMemoryMB?: number;
  maxShadowLights?: number;
}

export interface SceneBudgetReport {
  meshCount: number;
  instancedMeshCount: number;
  instanceCount: number;
  triangles: number;
  uniqueTextures: number;
  estimatedTextureMemoryMB: number;
  lightCount: number;
  shadowLightCount: number;
  issues: QualityIssue[];
}

/** Approximate static scene budget; renderer.info remains the source of actual per-frame draw calls. */
export function auditSceneRenderBudget(root: THREE.Object3D, limits: SceneBudgetLimits = {}): SceneBudgetReport {
  const meshIds = new Set<THREE.Object3D>();
  const textureIds = new Set<THREE.Texture>();
  let meshCount = 0;
  let instancedMeshCount = 0;
  let instanceCount = 0;
  let triangles = 0;
  let lightCount = 0;
  let shadowLightCount = 0;
  let textureBytes = 0;
  const issues: QualityIssue[] = [];

  const visitMaterial = (material: THREE.Material): void => {
    const record = material as unknown as Record<string, unknown>;
    for (const value of Object.values(record)) {
      if (value && typeof value === "object" && (value as THREE.Texture).isTexture) {
        const texture = value as THREE.Texture;
        if (textureIds.has(texture)) continue;
        textureIds.add(texture);
        const image = texture.image as { width?: number; height?: number } | undefined;
        const width = Math.max(0, image?.width ?? 0);
        const height = Math.max(0, image?.height ?? 0);
        if (width && height) textureBytes += width * height * 4 * 1.34; // RGBA + approximate full mip chain.
      }
    }
  };

  root.traverse((object) => {
    if ((object as THREE.Light).isLight) {
      lightCount++;
      if ((object as THREE.Light).castShadow) shadowLightCount++;
    }
    if ((object as THREE.Mesh).isMesh) {
      meshIds.add(object);
      meshCount++;
      const mesh = object as THREE.Mesh;
      const geometry = mesh.geometry;
      const triangleCount = geometry.index ? geometry.index.count / 3 : (geometry.getAttribute("position")?.count ?? 0) / 3;
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
        instancedMeshCount++;
        const instances = (mesh as THREE.InstancedMesh).count;
        instanceCount += instances;
        triangles += triangleCount * instances;
      } else {
        triangles += triangleCount;
      }
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach(visitMaterial);
    }
  });

  const memoryMB = textureBytes / (1024 * 1024);
  const checkLimit = (code: string, actual: number, max: number | undefined, label: string) => {
    if (max !== undefined && actual > max) addIssue(issues, code, "warning", root.name || "scene", `${label} ${actual.toFixed(1)} exceeds budget ${max}. Profile hero-camera visibility before reducing detail.`);
  };
  checkLimit("SCENE_MESH_BUDGET", meshCount, limits.maxMeshes, "Mesh count");
  checkLimit("SCENE_TRIANGLE_BUDGET", triangles, limits.maxTriangles, "Triangle count");
  checkLimit("SCENE_TEXTURE_MEMORY_BUDGET", memoryMB, limits.maxTextureMemoryMB, "Estimated texture memory (MB)");
  checkLimit("SCENE_SHADOW_LIGHT_BUDGET", shadowLightCount, limits.maxShadowLights, "Shadow-casting light count");
  if (meshIds.size !== meshCount) addIssue(issues, "SCENE_MESH_AUDIT_INTERNAL", "warning", root.name || "scene", "Mesh traversal count mismatch; inspect custom Object3D wrappers.");

  return {
    meshCount,
    instancedMeshCount,
    instanceCount,
    triangles: Math.round(triangles),
    uniqueTextures: textureIds.size,
    estimatedTextureMemoryMB: Math.round(memoryMB * 10) / 10,
    lightCount,
    shadowLightCount,
    issues,
  };
}
