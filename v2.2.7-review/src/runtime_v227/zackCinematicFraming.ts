import * as THREE from "three";

/**
 * Camera framing tools for portrait-first cinematic shots.
 * These helpers frame real animated world bounds; they do not guess camera coordinates
 * from a character's root pivot or substitute a composition review for authored direction.
 */

export interface CinematicFitOptions {
  /** Output width / height. Default is 9:16 portrait. */
  aspect?: number;
  /** Vertical perspective field of view in degrees. Default 38. */
  fovDeg?: number;
  /** Fraction of the available half-frame used by the subject. Typical safe value: 0.78–0.86. */
  fill?: number;
  /** Minimum camera-to-target distance in metres. */
  minDistanceM?: number;
  /** Additional metres beyond the mathematically required distance. */
  breathingRoomM?: number;
  /** Direction from camera toward the subject. Default is world -Z. */
  viewDirection?: [number, number, number];
  /** Shift the visual target from the bounds centre, in world metres. */
  targetOffset?: [number, number, number];
}

export interface CinematicFitResult {
  position: [number, number, number];
  target: [number, number, number];
  distanceM: number;
  fovDeg: number;
  aspect: number;
  fill: number;
  /** Projected world-space half-width/half-height at the fitted target plane. */
  halfWidthM: number;
  halfHeightM: number;
}

export interface PortraitFrameAudit {
  insideSafeFrame: boolean;
  safeNdc: { left: number; right: number; bottom: number; top: number };
  projectedNdc: { left: number; right: number; bottom: number; top: number };
  overflow: { left: number; right: number; bottom: number; top: number };
  offendingCorners: number;
}

const finite3 = (v: THREE.Vector3) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

/** Fit a perspective camera to the complete world-space bounds, including near-side depth. */
export function fitCameraToBounds(bounds: THREE.Box3, options: CinematicFitOptions = {}): CinematicFitResult {
  if (bounds.isEmpty()) throw new Error("[CinematicFraming] Cannot fit an empty bounds box.");
  const rawAspect = options.aspect ?? 9 / 16;
  const rawFov = options.fovDeg ?? 38;
  const rawFill = options.fill ?? 0.82;
  const rawMinDistance = options.minDistanceM ?? 0.65;
  const rawBreathingRoom = options.breathingRoomM ?? 0.08;
  if (![rawAspect, rawFov, rawFill, rawMinDistance, rawBreathingRoom].every(Number.isFinite) || rawAspect <= 0 || rawMinDistance <= 0 || rawBreathingRoom < 0) {
    throw new Error("[CinematicFraming] aspect, FOV, fill and distance options must be finite; aspect/minDistance must be positive and breathingRoom non-negative.");
  }
  const aspect = Math.max(0.1, rawAspect);
  const fovDeg = THREE.MathUtils.clamp(rawFov, 15, 100);
  const fill = THREE.MathUtils.clamp(rawFill, 0.35, 0.94);
  const minDistanceM = Math.max(0.05, rawMinDistance);
  const breathingRoomM = Math.max(0, rawBreathingRoom);
  const center = bounds.getCenter(new THREE.Vector3());
  const target = center.clone().add(new THREE.Vector3(...(options.targetOffset ?? [0, 0, 0])));
  const forward = new THREE.Vector3(...(options.viewDirection ?? [0, 0, -1]));
  if (forward.lengthSq() < 1e-8) throw new Error("[CinematicFraming] viewDirection must be non-zero.");
  forward.normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  let right = new THREE.Vector3().crossVectors(forward, worldUp);
  if (right.lengthSq() < 1e-8) right = new THREE.Vector3(1, 0, 0);
  right.normalize();
  const cameraUp = new THREE.Vector3().crossVectors(right, forward).normalize();
  const tanV = Math.tan(THREE.MathUtils.degToRad(fovDeg) * 0.5) * fill;
  const tanH = tanV * aspect;
  const corners = [
    new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z),
    new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.max.z),
    new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.min.z),
    new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.max.z),
    new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.min.z),
    new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.max.z),
    new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.min.z),
    new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z),
  ];

  let distance = minDistanceM;
  for (const corner of corners) {
    const offset = corner.sub(target);
    const x = Math.abs(offset.dot(right));
    const y = Math.abs(offset.dot(cameraUp));
    const depthOffset = offset.dot(forward);
    distance = Math.max(distance, x / tanH - depthOffset, y / tanV - depthOffset);
  }
  distance += breathingRoomM;
  const position = target.clone().addScaledVector(forward, -distance);
  const halfHeightM = distance * Math.tan(THREE.MathUtils.degToRad(fovDeg) * 0.5);
  return {
    position: [position.x, position.y, position.z],
    target: [target.x, target.y, target.z],
    distanceM: distance,
    fovDeg,
    aspect,
    fill,
    halfWidthM: halfHeightM * aspect,
    halfHeightM,
  };
}

/**
 * Audit whether every corner of an animated actor/prop bounds box remains inside a camera's
 * normalized safe frame. Call after camera and scene matrices are updated for that exact frame.
 */
export function auditPortraitFrame(
  bounds: THREE.Box3,
  camera: THREE.PerspectiveCamera,
  safeMargin = 0.08,
): PortraitFrameAudit {
  if (bounds.isEmpty()) throw new Error("[CinematicFraming] Cannot audit an empty bounds box.");
  const margin = THREE.MathUtils.clamp(safeMargin, 0, 0.35);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  const safeNdc = { left: -1 + margin * 2, right: 1 - margin * 2, bottom: -1 + margin * 2, top: 1 - margin * 2 };
  const corners = [
    new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z), new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.max.z),
    new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.min.z), new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.max.z),
    new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.min.z), new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.max.z),
    new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.min.z), new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z),
  ];
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity, offendingCorners = 0;
  for (const corner of corners) {
    const ndc = corner.project(camera);
    if (!finite3(ndc) || ndc.z < -1 || ndc.z > 1 || ndc.x < safeNdc.left || ndc.x > safeNdc.right || ndc.y < safeNdc.bottom || ndc.y > safeNdc.top) offendingCorners++;
    left = Math.min(left, ndc.x); right = Math.max(right, ndc.x);
    bottom = Math.min(bottom, ndc.y); top = Math.max(top, ndc.y);
  }
  const overflow = {
    left: Math.max(0, safeNdc.left - left),
    right: Math.max(0, right - safeNdc.right),
    bottom: Math.max(0, safeNdc.bottom - bottom),
    top: Math.max(0, top - safeNdc.top),
  };
  return {
    insideSafeFrame: offendingCorners === 0,
    safeNdc,
    projectedNdc: { left, right, bottom, top },
    overflow,
    offendingCorners,
  };
}

/** Merge multiple world-space bounds boxes; empty boxes are ignored. */
export function mergeCinematicBounds(boxes: THREE.Box3[]): THREE.Box3 {
  const merged = new THREE.Box3();
  for (const box of boxes) if (box && !box.isEmpty()) merged.union(box);
  if (merged.isEmpty()) throw new Error("[CinematicFraming] No non-empty subject bounds were provided.");
  return merged;
}

/** Apply a fit result to a real Three.js perspective camera. */
export function applyCinematicFitToCamera(camera: THREE.PerspectiveCamera, fit: CinematicFitResult): void {
  camera.aspect = fit.aspect;
  camera.fov = fit.fovDeg;
  camera.position.set(...fit.position);
  camera.lookAt(...fit.target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}
