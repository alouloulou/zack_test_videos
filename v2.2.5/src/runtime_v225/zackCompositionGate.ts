import * as THREE from "three";

/**
 * Screen-space quality gates for portrait-first cinematic coverage.
 * Safe-frame containment alone is not enough: a shot can pass while the subject is tiny,
 * buried in dead space, or while the narrated hand/tool/target is hidden by a foreground prop.
 */
export interface CompositionPolicy {
  minHeightFill: number;
  maxHeightFill: number;
  minWidthFill?: number;
  maxWidthFill?: number;
  safeMargin?: number;
  maxHeadroom?: number;
  minCenterX?: number;
  maxCenterX?: number;
  minCenterY?: number;
  maxCenterY?: number;
}

export const PORTRAIT_COMPOSITION_POLICIES: Record<"establishing" | "wide" | "medium" | "closeup" | "macro", CompositionPolicy> = {
  establishing: { minHeightFill: 0.34, maxHeightFill: 0.80, minWidthFill: 0.24, maxWidthFill: 0.94, safeMargin: 0.045, maxHeadroom: 0.22, minCenterX: -0.30, maxCenterX: 0.30, minCenterY: -0.34, maxCenterY: 0.24 },
  wide:         { minHeightFill: 0.40, maxHeightFill: 0.88, minWidthFill: 0.26, maxWidthFill: 0.96, safeMargin: 0.05,  maxHeadroom: 0.20, minCenterX: -0.28, maxCenterX: 0.28, minCenterY: -0.30, maxCenterY: 0.22 },
  medium:       { minHeightFill: 0.50, maxHeightFill: 0.93, minWidthFill: 0.30, maxWidthFill: 0.97, safeMargin: 0.055, maxHeadroom: 0.17, minCenterX: -0.24, maxCenterX: 0.24, minCenterY: -0.27, maxCenterY: 0.22 },
  closeup:      { minHeightFill: 0.58, maxHeightFill: 0.97, minWidthFill: 0.32, maxWidthFill: 0.99, safeMargin: 0.06,  maxHeadroom: 0.14, minCenterX: -0.22, maxCenterX: 0.22, minCenterY: -0.24, maxCenterY: 0.22 },
  macro:        { minHeightFill: 0.36, maxHeightFill: 0.94, minWidthFill: 0.34, maxWidthFill: 0.99, safeMargin: 0.055, maxHeadroom: 0.18, minCenterX: -0.25, maxCenterX: 0.25, minCenterY: -0.26, maxCenterY: 0.24 },
};

export interface ProjectedBounds {
  left: number; right: number; bottom: number; top: number;
  widthFill: number; heightFill: number;
  centerX: number; centerY: number;
  headroom: number; bottomMargin: number;
  offscreenCornerCount: number;
}

export interface CompositionAudit {
  passed: boolean;
  projected: ProjectedBounds;
  issues: string[];
}

function cornersOf(bounds: THREE.Box3): THREE.Vector3[] {
  return [
    new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z),
    new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.max.z),
    new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.min.z),
    new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.max.z),
    new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.min.z),
    new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.max.z),
    new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.min.z),
    new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z),
  ];
}

/** Project an actual world-space subject bounds box and check occupancy, headroom and centering. */
export function auditPortraitComposition(
  bounds: THREE.Box3,
  camera: THREE.PerspectiveCamera,
  policy: CompositionPolicy,
): CompositionAudit {
  if (bounds.isEmpty()) throw new Error("[CompositionGate] Cannot audit empty subject bounds.");
  const values = [policy.minHeightFill, policy.maxHeightFill, policy.safeMargin ?? 0.05];
  if (values.some((v) => !Number.isFinite(v)) || policy.minHeightFill < 0 || policy.maxHeightFill <= policy.minHeightFill) {
    throw new Error("[CompositionGate] Composition fill thresholds must be finite and ordered.");
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  const projected = cornersOf(bounds).map((p) => p.project(camera));
  const left = Math.min(...projected.map((p) => p.x));
  const right = Math.max(...projected.map((p) => p.x));
  const bottom = Math.min(...projected.map((p) => p.y));
  const top = Math.max(...projected.map((p) => p.y));
  const margin = THREE.MathUtils.clamp(policy.safeMargin ?? 0.05, 0, 0.3);
  const safe = { left: -1 + margin * 2, right: 1 - margin * 2, bottom: -1 + margin * 2, top: 1 - margin * 2 };
  const offscreenCornerCount = projected.filter((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z) || p.z < -1 || p.z > 1 || p.x < safe.left || p.x > safe.right || p.y < safe.bottom || p.y > safe.top).length;
  const metrics: ProjectedBounds = {
    left, right, bottom, top,
    widthFill: (right - left) / 2,
    heightFill: (top - bottom) / 2,
    centerX: (left + right) / 2,
    centerY: (bottom + top) / 2,
    headroom: (1 - top) / 2,
    bottomMargin: (bottom + 1) / 2,
    offscreenCornerCount,
  };
  const issues: string[] = [];
  if (offscreenCornerCount) issues.push(`${offscreenCornerCount} subject bounds corner(s) fall outside the safe frame or clip planes.`);
  if (metrics.heightFill < policy.minHeightFill) issues.push(`Subject is too small vertically (${metrics.heightFill.toFixed(3)} < ${policy.minHeightFill.toFixed(3)} frame fraction).`);
  if (metrics.heightFill > policy.maxHeightFill) issues.push(`Subject is too large vertically (${metrics.heightFill.toFixed(3)} > ${policy.maxHeightFill.toFixed(3)} frame fraction).`);
  if (policy.minWidthFill !== undefined && metrics.widthFill < policy.minWidthFill) issues.push(`Subject is too narrow (${metrics.widthFill.toFixed(3)} < ${policy.minWidthFill.toFixed(3)} frame fraction).`);
  if (policy.maxWidthFill !== undefined && metrics.widthFill > policy.maxWidthFill) issues.push(`Subject is too wide (${metrics.widthFill.toFixed(3)} > ${policy.maxWidthFill.toFixed(3)} frame fraction).`);
  if (policy.maxHeadroom !== undefined && metrics.headroom > policy.maxHeadroom) issues.push(`Excessive headroom / dead space (${metrics.headroom.toFixed(3)} > ${policy.maxHeadroom.toFixed(3)}).`);
  if (policy.minCenterX !== undefined && metrics.centerX < policy.minCenterX) issues.push(`Subject group is too far left (centerX=${metrics.centerX.toFixed(3)}).`);
  if (policy.maxCenterX !== undefined && metrics.centerX > policy.maxCenterX) issues.push(`Subject group is too far right (centerX=${metrics.centerX.toFixed(3)}).`);
  if (policy.minCenterY !== undefined && metrics.centerY < policy.minCenterY) issues.push(`Subject group is too low (centerY=${metrics.centerY.toFixed(3)}).`);
  if (policy.maxCenterY !== undefined && metrics.centerY > policy.maxCenterY) issues.push(`Subject group is too high (centerY=${metrics.centerY.toFixed(3)}).`);
  return { passed: issues.length === 0, projected: metrics, issues };
}

export function assertPortraitComposition(audit: CompositionAudit, shotId: string): void {
  if (!audit.passed) throw new Error(`[CompositionGate] Shot '${shotId}' failed: ${audit.issues.join(" ")}`);
}

export interface CriticalVisibilityPoint {
  id: string;
  world: [number, number, number];
  required?: boolean;
}

export interface CriticalVisibilityResult {
  id: string;
  required: boolean;
  visible: boolean;
  inFrame: boolean;
  occluderName?: string;
  distanceToPointM: number;
  detail: string;
}

/**
 * Ray-test important narrated points (e.g. actor face, gripping hand, tool tip and puncture target)
 * against an explicit occluder list. Do not include the intended target meshes themselves.
 */
export function auditCriticalPointVisibility(
  camera: THREE.PerspectiveCamera,
  points: CriticalVisibilityPoint[],
  occluders: THREE.Object3D[],
  epsilonM = 0.025,
): CriticalVisibilityResult[] {
  if (!Number.isFinite(epsilonM) || epsilonM < 0) throw new Error("[CompositionGate] epsilonM must be finite and non-negative.");
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster();
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const viewMatrix = camera.matrixWorldInverse.clone();
  return points.map((point) => {
    const required = point.required !== false;
    const target = new THREE.Vector3(...point.world);
    const distanceToPointM = origin.distanceTo(target);
    const viewPoint = target.clone().applyMatrix4(viewMatrix);
    const ndc = target.clone().project(camera);
    const inFrame = viewPoint.z < -camera.near && viewPoint.z > -camera.far &&
      ndc.x >= -1 && ndc.x <= 1 && ndc.y >= -1 && ndc.y <= 1 && ndc.z >= -1 && ndc.z <= 1;
    if (!inFrame) {
      return { id: point.id, required, visible: false, inFrame: false, distanceToPointM,
        detail: "Critical point is behind the camera, outside the frustum, or beyond the clip planes." };
    }
    const delta = target.clone().sub(origin);
    if (distanceToPointM < 1e-5) {
      return { id: point.id, required, visible: true, inFrame: true, distanceToPointM,
        detail: "Target coincides with camera origin; no occlusion ray required." };
    }
    raycaster.set(origin, delta.normalize());
    raycaster.near = 0;
    raycaster.far = Math.max(0, distanceToPointM - epsilonM);
    const hits = raycaster.intersectObjects(occluders, true).filter((hit) => {
      let node: THREE.Object3D | null = hit.object;
      while (node) {
        if (node.userData?.ignoreCinematicOcclusion === true) return false;
        node = node.parent;
      }
      const mesh = hit.object as THREE.Mesh;
      const material = mesh.material;
      const materials = Array.isArray(material) ? material : material ? [material] : [];
      // Ignore only effectively invisible transparent meshes; opaque and partially transparent
      // foreground objects remain valid occluders.
      if (materials.length && materials.every((mat) => {
        const candidate = mat as THREE.Material & { opacity?: number };
        return candidate.transparent === true && (candidate.opacity ?? 1) < 0.12;
      })) return false;
      return true;
    });
    const first = hits[0];
    return first
      ? { id: point.id, required, visible: false, inFrame: true, occluderName: first.object.name || first.object.type,
          distanceToPointM, detail: `Blocked by '${first.object.name || first.object.type}' at ${first.distance.toFixed(3)}m.` }
      : { id: point.id, required, visible: true, inFrame: true, distanceToPointM,
          detail: "Critical point is in frame with a clear camera line of sight." };
  });
}

export function assertCriticalPointsVisible(results: CriticalVisibilityResult[]): void {
  const blocked = results.filter((result) => result.required && !result.visible);
  if (blocked.length) throw new Error(`[CompositionGate] Critical action points are occluded: ${blocked.map((v) => `${v.id} by ${v.occluderName ?? "unknown"}`).join(", ")}`);
}
