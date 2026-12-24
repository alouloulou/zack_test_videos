import * as THREE from "three";

/**
 * Zack Cinema Master v2.2.6 — deterministic editorial camera director.
 *
 * Design corrections from v2.1:
 * - Locked means locked: there is no default breathing, roll, drift or orbit.
 * - Camera motion types have distinct semantics instead of sharing one interpolation path.
 * - Pan/tilt rotate the view from a fixed camera position; dolly/truck move the camera rig.
 * - Push/pull can be authored with explicit endpoints or a measured distance.
 * - Whip/impact effects are explicit, bounded accents, never automatic decoration.
 * - The audit checks coverage, repeated framing, shot duration and spatial plausibility;
 *   it does NOT force a fixed Wide→Detail→Context order onto every story.
 *
 * All timing uses integer Remotion frames and inclusive endFrame values.
 */

export type ZackShotScale =
  | "establishing"
  | "wide"
  | "medium-wide"
  | "medium"
  | "medium-close"
  | "over_shoulder"
  | "closeup"
  | "macro_insert"
  | "xray_cutaway";

export type ZackCameraMove =
  | "locked"
  | "push-in"
  | "pull-out"
  | "dolly-track"
  | "truck"
  | "pan"
  | "tilt"
  | "orbit"
  | "crane"
  | "handheld"
  | "subject-follow";

export type ZackCameraEasing = "linear" | "smooth" | "ease-in-out" | "out-cubic" | "in-cubic";

export interface CameraImpactEvent {
  frame: number;
  strengthM: number;
  decayFrames?: number;
  fovPunchDeg?: number;
}

export interface ZackCameraShotSpec {
  id: string;
  beatId: string;
  startFrame: number;
  /** Inclusive final frame. */
  endFrame: number;
  scale: ZackShotScale;
  move: ZackCameraMove;
  startPos: [number, number, number];
  endPos?: [number, number, number];
  startTarget: [number, number, number];
  endTarget?: [number, number, number];
  fovStart?: number;
  fovEnd?: number;
  /** Positive metres toward target for push-in; negative/positive away for pull-out. */
  moveDistanceM?: number;
  orbitRadians?: number;
  craneDeltaY?: number;
  /** Explicit camera shake amplitude. Default is 0 for every move except handheld. */
  handheldAmpM?: number;
  /** Stable phase seed. Do not use Math.random in a deterministic render. */
  handheldSeed?: number;
  /** Explicit camera roll accent in radians. */
  rollRad?: number;
  /** Small transitional accents; disabled unless explicitly authored. */
  whipIn?: boolean;
  whipOut?: boolean;
  easing?: ZackCameraEasing;
  /** Optional camera-space offset applied after the authored path. */
  followOffset?: [number, number, number];
  /** Disable impact response for a shot even when a global event is supplied. */
  ignoreImpactEvents?: boolean;
}

export interface EvaluatedCameraState {
  shotId: string;
  scale: ZackShotScale;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  rollRad: number;
  whipBlurPx: number;
  localProgress01: number;
  focusDistanceM: number;
}

export interface CameraGrammarIssue {
  shotId: string;
  rule: string;
  detail: string;
  severity: "warning" | "error";
}

const UP = new THREE.Vector3(0, 1, 0);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function easeProgress(t: number, mode: ZackCameraEasing = "ease-in-out"): number {
  const x = clamp01(t);
  switch (mode) {
    case "linear": return x;
    case "smooth": return x * x * (3 - 2 * x);
    case "in-cubic": return x * x * x;
    case "out-cubic": return 1 - Math.pow(1 - x, 3);
    default: return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
}

function lerp3(a: [number, number, number], b: [number, number, number], t: number): THREE.Vector3 {
  return new THREE.Vector3(...a).lerp(new THREE.Vector3(...b), t);
}

function deterministicNoise(frame: number, fps: number, seed: number): THREE.Vector3 {
  const t = frame / fps;
  return new THREE.Vector3(
    Math.sin(t * 1.71 + seed * 0.71) * 0.56 + Math.sin(t * 3.17 + seed * 1.13) * 0.21,
    Math.sin(t * 2.13 + seed * 0.37) * 0.48 + Math.cos(t * 4.07 + seed * 1.71) * 0.16,
    Math.cos(t * 1.43 + seed * 0.91) * 0.44 + Math.sin(t * 2.81 + seed * 0.19) * 0.18,
  );
}

/**
 * Evaluate one authored camera shot at an exact frame.
 * liveFollowDelta is a WORLD-space subject displacement; it translates camera and target together.
 */
export function evaluateZackShotCamera(
  shot: ZackCameraShotSpec,
  frame: number,
  fps = 30,
  liveFollowDelta?: [number, number, number],
  impactEvents: CameraImpactEvent[] = [],
): EvaluatedCameraState {
  const durationFrames = Math.max(1, shot.endFrame - shot.startFrame + 1);
  const localFrame = Math.max(0, Math.min(durationFrames - 1, frame - shot.startFrame));
  const rawT = durationFrames <= 1 ? 1 : localFrame / (durationFrames - 1);
  const e = easeProgress(rawT, shot.easing ?? "ease-in-out");

  const p0 = new THREE.Vector3(...shot.startPos);
  const t0 = new THREE.Vector3(...shot.startTarget);
  const p1 = shot.endPos ? new THREE.Vector3(...shot.endPos) : p0.clone();
  const t1 = shot.endTarget ? new THREE.Vector3(...shot.endTarget) : t0.clone();

  let pos = p0.clone();
  let target = t0.clone();

  switch (shot.move) {
    case "locked":
      // A locked shot is literally locked, even if stale end coordinates are present.
      pos.copy(p0);
      target.copy(t0);
      break;
    case "pan":
      // Rotate the view from one fixed camera position.
      pos.copy(p0);
      target.copy(t0.lerp(t1, e));
      break;
    case "tilt":
      // Tilt only changes the point of interest, not the camera's physical position.
      pos.copy(p0);
      target.copy(t0.lerp(t1, e));
      break;
    case "push-in":
    case "pull-out": {
      target.copy(t0.lerp(t1, e));
      if (shot.endPos) {
        pos.copy(p0).lerp(p1, e);
      } else {
        const direction = target.clone().sub(p0).normalize();
        const distance = shot.moveDistanceM ?? (shot.move === "push-in" ? 0.32 : 0.42);
        const signedDistance = shot.move === "push-in" ? Math.abs(distance) : -Math.abs(distance);
        pos.copy(p0).addScaledVector(direction, signedDistance * e);
      }
      break;
    }
    case "dolly-track":
      // A dolly changes camera distance along an authored spatial path. The target may also
      // drift if endTarget is supplied, but it does not inherit camera translation by default.
      pos.copy(p0).lerp(p1, e);
      target.copy(t0).lerp(t1, e);
      break;
    case "truck": {
      // A truck is a lateral camera translation. Project the requested endpoint delta onto
      // camera-right and translate the target by the same lateral amount to preserve framing.
      const forward = t0.clone().sub(p0).normalize();
      const cameraRight = new THREE.Vector3().crossVectors(forward, UP).normalize();
      if (cameraRight.lengthSq() < 1e-6) cameraRight.set(1, 0, 0);
      const requestedDelta = p1.clone().sub(p0);
      const lateral = cameraRight.multiplyScalar(requestedDelta.dot(cameraRight));
      pos.copy(p0).addScaledVector(lateral, e);
      target.copy(t0).addScaledVector(lateral, e);
      if (shot.endTarget) target.lerp(t1, e * 0.35); // small authored reframe layered over the truck
      break;
    }
    case "subject-follow":
      // Follow a moving subject: camera and aim point use their independent authored paths.
      pos.copy(p0).lerp(p1, e);
      target.copy(t0).lerp(t1, e);
      break;
    case "orbit": {
      target.copy(t0).lerp(t1, e);
      const baseOffset = p0.clone().sub(t0);
      const angle = (shot.orbitRadians ?? 0.22) * e;
      baseOffset.applyAxisAngle(UP, angle);
      pos.copy(target).add(baseOffset);
      if (shot.endPos && shot.orbitRadians === undefined) pos.lerp(p1, e);
      break;
    }
    case "crane":
      pos.copy(p0).lerp(p1, e);
      if (!shot.endPos) pos.y += (shot.craneDeltaY ?? 0.35) * e;
      target.copy(t0).lerp(t1, e);
      break;
    case "handheld":
      pos.copy(p0).lerp(p1, e);
      target.copy(t0).lerp(t1, e);
      break;
  }

  if (shot.followOffset) {
    const offset = new THREE.Vector3(...shot.followOffset);
    pos.add(offset);
    target.add(offset);
  }
  if (liveFollowDelta) {
    const follow = new THREE.Vector3(...liveFollowDelta);
    pos.add(follow);
    target.add(follow);
  }

  // No default camera breathing. Handheld is explicit and very small (typically 2–5 mm).
  const defaultHandheld = shot.move === "handheld" ? 0.004 : 0;
  const amp = Math.max(0, shot.handheldAmpM ?? defaultHandheld);
  if (amp > 0) {
    const n = deterministicNoise(frame, fps, shot.handheldSeed ?? 11);
    pos.addScaledVector(n, amp);
    target.addScaledVector(n, amp * 0.12);
  }

  let fov = THREE.MathUtils.lerp(shot.fovStart ?? 40, shot.fovEnd ?? shot.fovStart ?? 40, e);
  let rollRad = shot.rollRad ?? 0;
  let whipBlurPx = 0;

  // Whip is a rare cut accent, not an always-on transition. Keep it subtle and deterministic.
  const whipFrames = Math.min(5, Math.max(2, Math.round(fps * 0.12)));
  if (shot.whipIn && localFrame < whipFrames) {
    const w = 1 - localFrame / whipFrames;
    const viewDir = target.clone().sub(pos).normalize();
    const right = new THREE.Vector3().crossVectors(viewDir, UP).normalize();
    target.addScaledVector(right, -0.07 * w * w);
    rollRad += 0.006 * w * w;
    whipBlurPx = 3.0 * w * w;
  }
  if (shot.whipOut && localFrame >= durationFrames - whipFrames) {
    const w = (localFrame - (durationFrames - whipFrames) + 1) / whipFrames;
    const viewDir = target.clone().sub(pos).normalize();
    const right = new THREE.Vector3().crossVectors(viewDir, UP).normalize();
    target.addScaledVector(right, 0.07 * w * w);
    rollRad -= 0.006 * w * w;
    whipBlurPx = Math.max(whipBlurPx, 3.0 * w * w);
  }

  if (!shot.ignoreImpactEvents) {
    for (const event of impactEvents) {
      const df = frame - event.frame;
      const decay = Math.max(1, event.decayFrames ?? 12);
      if (df < 0 || df > decay) continue;
      const envelope = Math.exp(-df / (decay * 0.34));
      const strength = THREE.MathUtils.clamp(event.strengthM, 0, 0.055);
      const joltY = Math.sin(df * 1.25) * strength * envelope;
      const joltX = Math.cos(df * 1.7) * strength * 0.35 * envelope;
      pos.x += joltX;
      pos.y += joltY;
      target.x += joltX * 0.25;
      target.y += joltY * 0.25;
      rollRad += Math.sin(df * 1.45) * 0.008 * envelope;
      fov += THREE.MathUtils.clamp(event.fovPunchDeg ?? 1.0, 0, 1.8) * Math.exp(-df / 4.5);
      whipBlurPx = Math.max(whipBlurPx, 1.5 * Math.exp(-df / 2.5));
    }
  }

  // Prevent invalid lens values and return the actual camera-to-target focus distance.
  fov = THREE.MathUtils.clamp(fov, 20, 75);
  return {
    shotId: shot.id,
    scale: shot.scale,
    position: [pos.x, pos.y, pos.z],
    target: [target.x, target.y, target.z],
    fov,
    rollRad,
    whipBlurPx,
    localProgress01: rawT,
    focusDistanceM: pos.distanceTo(target),
  };
}

export function auditZackCameraGrammar(shots: ZackCameraShotSpec[]): CameraGrammarIssue[] {
  const issues: CameraGrammarIssue[] = [];
  if (shots.length === 0) {
    return [{ shotId: "<film>", rule: "NO_SHOTS", detail: "Camera plan contains no shots.", severity: "error" }];
  }

  const ordered = [...shots].sort((a, b) => a.startFrame - b.startFrame);
  const ids = new Set<string>();
  const tight = new Set<ZackShotScale>(["closeup", "macro_insert", "xray_cutaway"]);
  let consecutiveTight = 0;
  let consecutiveSameComposition = 0;
  let previousComposition = "";

  for (let i = 0; i < ordered.length; i++) {
    const shot = ordered[i];
    if (ids.has(shot.id)) issues.push({ shotId: shot.id, rule: "DUPLICATE_ID", detail: "Shot IDs must be unique.", severity: "error" });
    ids.add(shot.id);
    if (shot.startFrame < 0 || shot.endFrame < shot.startFrame) {
      issues.push({ shotId: shot.id, rule: "INVALID_RANGE", detail: "Shot frame range is invalid; endFrame is inclusive.", severity: "error" });
    }
    if (i > 0) {
      const prev = ordered[i - 1];
      if (shot.startFrame > prev.endFrame + 1) {
        issues.push({ shotId: shot.id, rule: "TIMELINE_GAP", detail: `Uncovered frames ${prev.endFrame + 1}–${shot.startFrame - 1}.`, severity: "error" });
      }
      if (shot.startFrame <= prev.endFrame) {
        issues.push({ shotId: shot.id, rule: "SHOT_OVERLAP", detail: `Overlaps ${prev.id}; use explicit transition composition instead of two active camera specs.`, severity: "error" });
      }
    }

    const durationSec = (shot.endFrame - shot.startFrame + 1) / 30;
    if (durationSec > 4.25 && shot.scale !== "establishing" && shot.scale !== "wide") {
      issues.push({ shotId: shot.id, rule: "LONG_COVERAGE", detail: `${durationSec.toFixed(1)}s ${shot.scale} shot; split the action into meaningful coverage unless sustained action is intentional.`, severity: "warning" });
    }
    if (durationSec < 0.32 && shot.scale !== "macro_insert") {
      issues.push({ shotId: shot.id, rule: "FLASH_CUT", detail: `${durationSec.toFixed(2)}s shot may be too brief to read.`, severity: "warning" });
    }
    if (shot.fovStart !== undefined && (shot.fovStart < 20 || shot.fovStart > 75)) {
      issues.push({ shotId: shot.id, rule: "FOV_RANGE", detail: "fovStart should remain between 20° and 75° unless a deliberate lens effect is justified.", severity: "error" });
    }

    const composition = `${shot.scale}|${shot.move}|${Math.round(shot.startPos[0] * 2)}|${Math.round(shot.startPos[1] * 2)}|${Math.round(shot.startPos[2] * 2)}`;
    consecutiveSameComposition = composition === previousComposition ? consecutiveSameComposition + 1 : 1;
    previousComposition = composition;
    if (consecutiveSameComposition >= 3) {
      issues.push({ shotId: shot.id, rule: "REPEATED_COMPOSITION", detail: "Three consecutive shots reuse nearly the same scale, move and camera position; add a new visual perspective or motivate the repetition.", severity: "warning" });
    }

    if (tight.has(shot.scale)) {
      consecutiveTight++;
      if (consecutiveTight > 2) {
        issues.push({ shotId: shot.id, rule: "CONTEXT_ORIENTATION", detail: "More than two consecutive tight shots; consider a context or reaction view, but retain the close-up run when the mechanism needs it.", severity: "warning" });
      }
    } else {
      consecutiveTight = 0;
    }

    const p = new THREE.Vector3(...shot.startPos);
    const t = new THREE.Vector3(...shot.startTarget);
    const dist = p.distanceTo(t);
    const minDist = shot.scale === "macro_insert" ? 0.12 : shot.scale === "closeup" ? 0.28 : 0.65;
    if (dist < minDist) {
      issues.push({ shotId: shot.id, rule: "CAMERA_TARGET_DISTANCE", detail: `${dist.toFixed(2)}m camera-to-target distance is unusually small for ${shot.scale}. Check clipping and lens perspective.`, severity: "warning" });
    }
    if (shot.move === "locked" && (shot.endPos || shot.endTarget || shot.orbitRadians || shot.handheldAmpM)) {
      issues.push({ shotId: shot.id, rule: "LOCKED_HAS_MOTION", detail: "Locked shots ignore end positions/targets and must not specify orbit or handheld amplitude.", severity: "warning" });
    }
  }

  if (ordered[0].scale !== "establishing" && ordered[0].scale !== "wide") {
    issues.push({ shotId: ordered[0].id, rule: "OPENING_CONTEXT", detail: "Consider establishing geography before a tight opening; a deliberate cold-open insert is allowed when followed quickly by context.", severity: "warning" });
  }
  return issues;
}

/** A strict helper for render gates; warnings are recorded, errors stop the build. */
export function assertCameraPlanValid(shots: ZackCameraShotSpec[]): CameraGrammarIssue[] {
  const issues = auditZackCameraGrammar(shots);
  const errors = issues.filter((issue) => issue.severity === "error");
  if (errors.length) {
    throw new Error(`[CameraDirector] ${errors.length} blocking camera-plan issue(s):\n${errors.map((e) => `${e.shotId} ${e.rule}: ${e.detail}`).join("\n")}`);
  }
  return issues;
}
