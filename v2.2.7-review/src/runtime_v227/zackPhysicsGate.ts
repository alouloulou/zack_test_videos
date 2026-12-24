import * as THREE from "three";

/**
 * Blocking scene-physics and camera audit.
 *
 * This module does not claim that a coarse AABB is an exact human-body collider. The actor runtime
 * provides fast skeletal bounds and an exact skinned-vertex bound for QA frames. Use authored
 * capsule/OBB contacts for interaction-critical objects and list intentional contacts explicitly.
 */

export interface CapsuleCollider {
  id: string;
  start: [number, number, number];
  end: [number, number, number];
  radiusM: number;
}

export interface StaticObstacleCollider {
  id: string;
  box: THREE.Box3;
  role?: "wall" | "machine" | "furniture" | "prop" | "doorway" | "other";
  /** Optional IDs of objects allowed to contact this obstacle. */
  allowContacts?: string[];
}

export interface DynamicActorAuditItem {
  id: string;
  kind: "character" | "prop";
  frame: number;
  box: THREE.Box3;
  floorY?: number;
  /** The lowest selected support point measured after animation/IK; preferred to box.min.y. */
  supportMinY?: number;
  /** Optional anatomical/prop capsules for narrow-phase checks; AABB-only overlaps are warnings. */
  capsules?: CapsuleCollider[];
  allowAirborne?: boolean;
  /** Intentional object interactions for this actor at this frame (whole-actor exemption; use sparingly). */
  allowedContacts?: string[];
  /** Narrow contact exemptions: obstacle ID -> specific capsule IDs allowed to touch it this frame. */
  allowedCapsuleContacts?: Record<string, string[]>;
  /** Backwards-compatible alias for allowedContacts. */
  ignoreObstacles?: string[];
  /** Do not enforce ground contact for e.g. suspended or flying props. */
  enforceFloor?: boolean;
}


export interface SoleSurfaceAuditResult {
  available: boolean;
  passed: boolean;
  minSoleY: number | null;
  floorY: number;
  penetrationM: number;
  floatM: number;
  maxPenetrationM: number;
  maxFloatM: number;
  detail: string;
}

/**
 * Audit the actual deformed shoe/boot mesh surface, independently from ankle/toe bone support
 * proxies. This catches visible sole penetration that can be hidden by a passing root/floor gate.
 */
export function auditSoleSurfaceContact(
  minSoleY: number | null,
  floorY = 0,
  maxPenetrationM = 0.005,
  maxFloatM = 0.045,
): SoleSurfaceAuditResult {
  if (![floorY, maxPenetrationM, maxFloatM].every(Number.isFinite) || maxPenetrationM < 0 || maxFloatM < 0) {
    throw new Error("[PhysicsGate] Sole audit floor and tolerances must be finite; tolerances cannot be negative.");
  }
  if (minSoleY === null || !Number.isFinite(minSoleY)) {
    return { available: false, passed: false, minSoleY: null, floorY, penetrationM: 0, floatM: 0,
      maxPenetrationM, maxFloatM, detail: "No named shoe/boot mesh vertices were available for exact sole-surface QA." };
  }
  const penetrationM = Math.max(0, floorY - minSoleY);
  const floatM = Math.max(0, minSoleY - floorY);
  const passed = penetrationM <= maxPenetrationM && floatM <= maxFloatM;
  return { available: true, passed, minSoleY, floorY, penetrationM, floatM, maxPenetrationM, maxFloatM,
    detail: passed
      ? `Shoe sole is within tolerance (penetration ${penetrationM.toFixed(4)}m, float ${floatM.toFixed(4)}m).`
      : `Shoe sole fails surface contact (penetration ${penetrationM.toFixed(4)}m / limit ${maxPenetrationM.toFixed(4)}m; float ${floatM.toFixed(4)}m / limit ${maxFloatM.toFixed(4)}m).` };
}

export function assertSoleSurfaceContact(result: SoleSurfaceAuditResult, actorId: string, frame: number): void {
  if (!result.passed) throw new Error(`[PhysicsGate] ${actorId} shoe sole failed at frame ${frame}: ${result.detail}`);
}

export interface CameraAuditItem {
  frame: number;
  shotId: string;
  position: [number, number, number];
  target: [number, number, number];
  isMacroOrCutaway?: boolean;
  /** If known, the target surface/subject radius for lens clearance checks. */
  minTargetDistanceM?: number;
  /** Explicitly permitted near-field hero props for macro inserts (e.g. camera inside a valve assembly). */
  allowedObstacleIds?: string[];
}

export type PhysicsViolationKind =
  | "obstacle_overlap"
  | "actor_overlap"
  | "floor_penetration"
  | "air_floating"
  | "camera_clipping"
  | "invalid_bounds";

export interface PhysicsViolation {
  frame: number;
  kind: PhysicsViolationKind;
  actorId: string;
  otherId: string;
  detail: string;
  severity: "warning" | "error";
}

export interface FrameAuditSnapshot {
  items: DynamicActorAuditItem[];
  obstacles: StaticObstacleCollider[];
  cameras?: CameraAuditItem[];
}

export function createBoxFromCenterSize(center: [number, number, number], size: [number, number, number]): THREE.Box3 {
  const half = new THREE.Vector3(size[0] * 0.5, size[1] * 0.5, size[2] * 0.5);
  const c = new THREE.Vector3(...center);
  return new THREE.Box3(c.clone().sub(half), c.clone().add(half));
}

export function createBoxFromObject(obj: THREE.Object3D, shrinkMarginM = 0.01): THREE.Box3 {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (!box.isEmpty() && shrinkMarginM > 0) box.expandByScalar(-shrinkMarginM);
  return box;
}

export function buildStaticObstacleRegistry(root: THREE.Object3D): StaticObstacleCollider[] {
  root.updateMatrixWorld(true);
  const obstacles: StaticObstacleCollider[] = [];
  const idCounts = new Map<string, number>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.collisionEnabled === false) return;
    if (mesh.userData.collisionEnabled !== true && mesh.visible === false) return;
    const role = (mesh.userData.collisionRole ?? "other") as StaticObstacleCollider["role"];
    const box = new THREE.Box3().setFromObject(mesh);
    if (box.isEmpty() || box.getSize(new THREE.Vector3()).length() < 0.025) return;
    const baseId = String(mesh.userData.colliderId ?? mesh.name ?? "obstacle");
    const occurrence = idCounts.get(baseId) ?? 0;
    idCounts.set(baseId, occurrence + 1);
    const uniqueId = occurrence === 0 ? baseId : `${baseId}#${occurrence + 1}`;
    obstacles.push({
      id: uniqueId,
      box,
      role,
      allowContacts: Array.isArray(mesh.userData.allowContacts) ? mesh.userData.allowContacts : [],
    });
  });
  return obstacles;
}

function intersectionSize(a: THREE.Box3, b: THREE.Box3, out: THREE.Vector3): THREE.Vector3 | null {
  if (!a.intersectsBox(b)) return null;
  return a.clone().intersect(b).getSize(out);
}

function pointToBoxDistanceSq(point: THREE.Vector3, box: THREE.Box3): number {
  return point.distanceToSquared(point.clone().clamp(box.min, box.max));
}

/** Convex one-dimensional minimization of squared distance from a segment to an AABB. */
function segmentToBoxDistanceSq(startArr: [number, number, number], endArr: [number, number, number], box: THREE.Box3): number {
  const start = new THREE.Vector3(...startArr);
  const delta = new THREE.Vector3(...endArr).sub(start);
  const distanceAt = (t: number) => pointToBoxDistanceSq(start.clone().addScaledVector(delta, t), box);
  let lo = 0, hi = 1;
  for (let i = 0; i < 28; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (distanceAt(m1) <= distanceAt(m2)) hi = m2; else lo = m1;
  }
  return Math.min(distanceAt(0), distanceAt(1), distanceAt((lo + hi) * 0.5));
}

function segmentToSegmentDistanceSq(
  p1Arr: [number, number, number], q1Arr: [number, number, number],
  p2Arr: [number, number, number], q2Arr: [number, number, number],
): number {
  const p1 = new THREE.Vector3(...p1Arr), q1 = new THREE.Vector3(...q1Arr);
  const p2 = new THREE.Vector3(...p2Arr), q2 = new THREE.Vector3(...q2Arr);
  const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
  let u = 0, v = 0;
  if (a <= 1e-10 && e <= 1e-10) return p1.distanceToSquared(p2);
  if (a <= 1e-10) v = THREE.MathUtils.clamp(f / e, 0, 1);
  else {
    const c = d1.dot(r);
    if (e <= 1e-10) u = THREE.MathUtils.clamp(-c / a, 0, 1);
    else {
      const b = d1.dot(d2), denom = a * e - b * b;
      if (Math.abs(denom) > 1e-10) u = THREE.MathUtils.clamp((b * f - c * e) / denom, 0, 1);
      v = (b * u + f) / e;
      if (v < 0) { v = 0; u = THREE.MathUtils.clamp(-c / a, 0, 1); }
      else if (v > 1) { v = 1; u = THREE.MathUtils.clamp((b - c) / a, 0, 1); }
    }
  }
  return p1.addScaledVector(d1, u).distanceToSquared(p2.addScaledVector(d2, v));
}

function hasAllowedContact(item: DynamicActorAuditItem, obstacle: StaticObstacleCollider): boolean {
  return Boolean(item.allowedContacts?.includes(obstacle.id)
    || item.ignoreObstacles?.includes(obstacle.id)
    || obstacle.allowContacts?.includes(item.id));
}

function hasAllowedCapsuleContact(item: DynamicActorAuditItem, obstacle: StaticObstacleCollider, capsule: CapsuleCollider): boolean {
  return Boolean(item.allowedCapsuleContacts?.[obstacle.id]?.includes(capsule.id));
}

export function auditFullScenePhysics(params: {
  items: DynamicActorAuditItem[];
  obstacles: StaticObstacleCollider[];
  cameras?: CameraAuditItem[];
  overlapToleranceM?: number;
  floorSinkToleranceM?: number;
  floorFloatToleranceM?: number;
  /** Set true in render/QA paths; warnings are returned but do not fail. */
  throwOnError?: boolean;
}): PhysicsViolation[] {
  const {
    items,
    obstacles,
    cameras = [],
    overlapToleranceM = 0.025,
    floorSinkToleranceM = 0.008,
    floorFloatToleranceM = 0.06,
    throwOnError = false,
  } = params;
  const violations: PhysicsViolation[] = [];
  const overlap = new THREE.Vector3();
  const cameraBox = new THREE.Box3();

  for (const item of items) {
    if (item.box.isEmpty() || !Number.isFinite(item.box.min.x + item.box.min.y + item.box.min.z + item.box.max.x + item.box.max.y + item.box.max.z)) {
      violations.push({ frame: item.frame, kind: "invalid_bounds", actorId: item.id, otherId: "<bounds>", detail: "Dynamic item has an empty or non-finite world bound.", severity: "error" });
      continue;
    }

    const floorY = item.floorY ?? 0;
    const measuredMinY = item.supportMinY ?? item.box.min.y;
    if (item.kind === "character" && item.enforceFloor !== false) {
      if (measuredMinY < floorY - floorSinkToleranceM) {
        violations.push({
          frame: item.frame,
          kind: "floor_penetration",
          actorId: item.id,
          otherId: "floor",
          detail: `Support geometry penetrates ${(floorY - measuredMinY).toFixed(3)}m below floor y=${floorY.toFixed(3)}m.`,
          severity: "error",
        });
      } else if (!item.allowAirborne && measuredMinY > floorY + floorFloatToleranceM) {
        violations.push({
          frame: item.frame,
          kind: "air_floating",
          actorId: item.id,
          otherId: "floor",
          detail: `Grounded support geometry is ${(measuredMinY - floorY).toFixed(3)}m above floor y=${floorY.toFixed(3)}m.`,
          severity: "warning",
        });
      }
    }

    for (const obstacle of obstacles) {
      if (hasAllowedContact(item, obstacle)) continue;
      const broad = intersectionSize(item.box, obstacle.box, overlap);
      if (!broad || broad.x <= overlapToleranceM || broad.y <= overlapToleranceM || broad.z <= overlapToleranceM) continue;
      if (item.capsules?.length) {
        for (const capsule of item.capsules) {
          if (hasAllowedCapsuleContact(item, obstacle, capsule)) continue;
          const radius = Math.max(0, capsule.radiusM);
          if (segmentToBoxDistanceSq(capsule.start, capsule.end, obstacle.box) <= radius * radius) {
            violations.push({ frame: item.frame, kind: "obstacle_overlap", actorId: item.id, otherId: obstacle.id,
              detail: `Capsule '${capsule.id}' intersects ${obstacle.role ?? "obstacle"} '${obstacle.id}' (radius ${radius.toFixed(3)}m).`, severity: "error" });
            break;
          }
        }
      } else {
        // AABB overlap is only broad phase; do not falsely block on a coarse character box.
        violations.push({ frame: item.frame, kind: "obstacle_overlap", actorId: item.id, otherId: obstacle.id,
          detail: `Broad-phase AABB overlap ${broad.x.toFixed(3)} × ${broad.y.toFixed(3)} × ${broad.z.toFixed(3)}m; add capsules/OBB for a blocking narrow-phase result.`, severity: "warning" });
      }
    }
  }

  // Compare only objects sampled at the same frame; never compare actors from different times.
  const byFrame = new Map<number, DynamicActorAuditItem[]>();
  for (const item of items) {
    const list = byFrame.get(item.frame) ?? [];
    list.push(item);
    byFrame.set(item.frame, list);
  }
  for (const [frame, list] of byFrame) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.allowedContacts?.includes(b.id) || b.allowedContacts?.includes(a.id)) continue;
        if (a.ignoreObstacles?.includes(b.id) || b.ignoreObstacles?.includes(a.id)) continue;
        const size = intersectionSize(a.box, b.box, overlap);
        if (!size || size.x <= overlapToleranceM || size.y <= overlapToleranceM || size.z <= overlapToleranceM) continue;
        if (a.capsules?.length && b.capsules?.length) {
          let hit: [CapsuleCollider, CapsuleCollider] | undefined;
          for (const ca of a.capsules) {
            for (const cb of b.capsules) {
              const radius = Math.max(0, ca.radiusM) + Math.max(0, cb.radiusM);
              if (segmentToSegmentDistanceSq(ca.start, ca.end, cb.start, cb.end) <= radius * radius) { hit = [ca, cb]; break; }
            }
            if (hit) break;
          }
          if (hit) violations.push({ frame, kind: "actor_overlap", actorId: a.id, otherId: b.id,
            detail: `Capsules '${hit[0].id}' and '${hit[1].id}' intersect (combined radius ${(hit[0].radiusM + hit[1].radiusM).toFixed(3)}m).`, severity: "error" });
        } else {
          violations.push({ frame, kind: "actor_overlap", actorId: a.id, otherId: b.id,
            detail: `Broad-phase AABB overlap ${size.x.toFixed(3)} × ${size.y.toFixed(3)} × ${size.z.toFixed(3)}m; add capsules for a blocking narrow-phase result.`, severity: "warning" });
        }
      }
    }
  }

  for (const camera of cameras) {
    const cameraPosition = new THREE.Vector3(...camera.position);
    const cameraTarget = new THREE.Vector3(...camera.target);
    const minDistance = camera.minTargetDistanceM ?? (camera.isMacroOrCutaway ? 0.18 : 0.42);
    if (cameraPosition.distanceTo(cameraTarget) < minDistance) {
      violations.push({ frame: camera.frame, kind: "camera_clipping", actorId: camera.shotId, otherId: "target", detail: `Camera-to-target distance is below ${minDistance.toFixed(2)}m.`, severity: "warning" });
    }
    cameraBox.setFromCenterAndSize(cameraPosition, new THREE.Vector3(0.10, 0.10, 0.10));
    for (const obstacle of obstacles) {
      if (camera.allowedObstacleIds?.includes(obstacle.id)) continue;
      if (cameraBox.intersectsBox(obstacle.box)) {
        violations.push({ frame: camera.frame, kind: "camera_clipping", actorId: camera.shotId, otherId: obstacle.id, detail: `Camera position intersects obstacle '${obstacle.id}'.`, severity: "error" });
      }
    }
  }

  const blocking = violations.filter((violation) => violation.severity === "error");
  if (throwOnError && blocking.length) {
    const sample = blocking.slice(0, 20).map((v) => `f${v.frame} [${v.kind}] ${v.actorId} vs ${v.otherId}: ${v.detail}`).join("\n");
    throw new Error(`[PhysicsGate v2.2] BLOCKED: ${blocking.length} error(s).\n${sample}`);
  }
  return violations;
}

/**
 * Audit every integer output frame (or an explicit stride). The evaluator must reset scene state
 * deterministically for each frame and return current world bounds/camera poses.
 */
export function auditFrameSequence(params: {
  startFrame: number;
  endFrame: number;
  sampleEvery?: number;
  evaluateFrame: (frame: number) => FrameAuditSnapshot;
  throwOnError?: boolean;
}): PhysicsViolation[] {
  const sampleEvery = Math.max(1, Math.floor(params.sampleEvery ?? 1));
  const all: PhysicsViolation[] = [];
  for (let frame = params.startFrame; frame <= params.endFrame; frame += sampleEvery) {
    const snapshot = params.evaluateFrame(frame);
    all.push(...auditFullScenePhysics({ ...snapshot, throwOnError: false }));
  }
  if (params.endFrame >= params.startFrame && (params.endFrame - params.startFrame) % sampleEvery !== 0) {
    const frame = params.endFrame;
    all.push(...auditFullScenePhysics({ ...params.evaluateFrame(frame), throwOnError: false }));
  }
  const blocking = all.filter((violation) => violation.severity === "error");
  if (params.throwOnError !== false && blocking.length) {
    throw new Error(`[PhysicsGate v2.2] Sequence blocked by ${blocking.length} issue(s):\n${blocking.slice(0, 20).map((v) => `f${v.frame} ${v.kind}: ${v.actorId} vs ${v.otherId}`).join("\n")}`);
  }
  return all;
}

export function assertNoBlockingPhysicsViolations(violations: PhysicsViolation[]): void {
  const blocking = violations.filter((violation) => violation.severity === "error");
  if (blocking.length) throw new Error(`[PhysicsGate v2.2] ${blocking.length} blocking issue(s):\n${blocking.slice(0, 20).map((v) => `f${v.frame} ${v.kind}: ${v.actorId} vs ${v.otherId} — ${v.detail}`).join("\n")}`);
}

/** Backwards-compatible wrapper for legacy callers. */
export function auditDynamicVsStaticCollisions(
  items: DynamicActorAuditItem[],
  obstacles: StaticObstacleCollider[],
  toleranceM = 0.025,
  throwOnError = false,
): PhysicsViolation[] {
  return auditFullScenePhysics({ items, obstacles, overlapToleranceM: toleranceM, throwOnError });
}
