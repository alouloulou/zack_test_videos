import * as THREE from "three";

/**
 * Story-driven, frame-deterministic character performance director.
 *
 * It converts authored action segments into one active motion clip plus an explicit
 * cross-fade from the previous segment. One-shot clips cannot silently loop or freeze:
 * a segment must declare a hold/transition after the source clip reaches its end.
 */

export interface MotionClipInfo {
  durationSec: number;
  loop: boolean;
  strideMetersPerCycle?: number;
}

export interface FacialMorphKeyframe {
  /** Absolute Remotion frame, ordered within the owning action segment. */
  frame: number;
  /** Exact morph names exposed by the selected character GLB (typically ARKit coefficients). */
  weights: Record<string, number>;
}

export interface HandQuaternionKeyframe {
  frame: number;
  /** World-space quaternion [x,y,z,w]. */
  quaternion: [number, number, number, number];
}

export interface HandheldPropContact {
  propId: string;
  hand: "left" | "right";
  attachStartFrame: number;
  /** First absolute frame on which the prop is detached; previous frame is the last held frame. */
  releaseFrame?: number;
  /** Calibrated prop transform relative to the selected hand-bone pivot. */
  gripPose: { position: [number, number, number]; quaternion?: [number, number, number, number]; scale?: [number, number, number] };
}

export interface ZackActionSegment {
  id: string;
  characterId: string;
  startFrame: number;
  /** Inclusive. */
  endFrame: number;
  clip: string;
  clipStartFrame?: number;
  speed?: number;
  loop?: boolean;
  /** Optional root path length used by stride-locked locomotion. */
  distanceTraveledM?: number;
  /** Duration of the transition from the previous segment. */
  blendInFrames?: number;
  /** Intentional final pose hold after a one-shot has completed. */
  holdAfter?: "hold-last-frame" | "switch-to-idle" | "switch-to-loop";
  holdClip?: string;
  expression?: string;
  isSpeaking?: boolean;
  /** Optional authored viseme/expression curve. Generic sine-wave mouth flapping is deliberately not used. */
  facialMorphTrack?: FacialMorphKeyframe[];
  lookAtTargetId?: string;
  handTargets?: {
    left?: [number, number, number];
    right?: [number, number, number];
  };
  /** Authored world-space wrist orientation keys for deliberate tool/handle grips. */
  handOrientationTracks?: { left?: HandQuaternionKeyframe[]; right?: HandQuaternionKeyframe[] };
  /** Props physically attached during authored pickup/hold/release windows. */
  handheldProps?: HandheldPropContact[];
  /** Support contacts used by the grounded solver during kneeling/crawling/collapse. */
  groundContacts?: Array<{ bone: string; localOffset?: [number, number, number] }>;
  /** Mark a controlled physical contact as intentional for collision QA. */
  allowedContactIds?: string[];
}

export interface ResolvedActionAtFrame {
  segmentId: string;
  clip: string;
  frame: number;
  clipStartFrame: number;
  speed: number;
  loop: boolean;
  /** Clip-local time; already clamped/looped and deterministic. */
  clipTimeSec: number;
  /** Set when a non-loop clip intentionally holds its last authored pose. */
  holdingLastFrame: boolean;
  blendFromClip?: string;
  blendFromTimeSec?: number;
  blendAlpha01: number;
  expression?: string;
  isSpeaking: boolean;
  facialMorphWeights?: Record<string, number>;
  lookAtTargetId?: string;
  handTargets?: ZackActionSegment["handTargets"];
  handOrientationWorld?: { left?: [number, number, number, number]; right?: [number, number, number, number] };
  handheldProps?: HandheldPropContact[];
  groundContacts?: ZackActionSegment["groundContacts"];
  allowedContactIds: string[];
}

export interface ActionTimelineIssue {
  characterId: string;
  segmentId: string;
  rule: string;
  detail: string;
  severity: "warning" | "error";
}

const smooth01 = (x: number) => {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

export function validateActionTimeline(
  segments: ZackActionSegment[],
  clipInfo: Record<string, MotionClipInfo>,
  fps = 30,
): ActionTimelineIssue[] {
  const issues: ActionTimelineIssue[] = [];
  const ids = new Set<string>();
  const byCharacter = new Map<string, ZackActionSegment[]>();
  for (const segment of segments) {
    const list = byCharacter.get(segment.characterId) ?? [];
    list.push(segment);
    byCharacter.set(segment.characterId, list);
    if (ids.has(segment.id)) issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "DUPLICATE_SEGMENT_ID", detail: "Action segment IDs must be unique.", severity: "error" });
    ids.add(segment.id);
    if (segment.startFrame < 0 || segment.endFrame < segment.startFrame) {
      issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "INVALID_RANGE", detail: "Action range is invalid; endFrame is inclusive.", severity: "error" });
    }
    const info = clipInfo[segment.clip];
    if (!info) {
      issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "UNKNOWN_CLIP", detail: `Clip '${segment.clip}' is not in the audited motion catalog.`, severity: "error" });
      continue;
    }
    const isLoop = segment.loop ?? info.loop;
    const segmentDuration = (segment.endFrame - segment.startFrame + 1) / fps;
    const clipDuration = Math.max(0.001, info.durationSec / Math.max(0.05, segment.speed ?? 1));
    if (!isLoop && segmentDuration > clipDuration + 0.12 && !segment.holdAfter) {
      issues.push({
        characterId: segment.characterId,
        segmentId: segment.id,
        rule: "ONE_SHOT_HELD_WITHOUT_INTENT",
        detail: `Non-loop '${segment.clip}' lasts ${segmentDuration.toFixed(2)}s but the clip lasts ${clipDuration.toFixed(2)}s; add a follow-up action or explicitly declare holdAfter.`,
        severity: "error",
      });
    }
    if (segment.holdAfter === "switch-to-loop" && !segment.holdClip) {
      issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "HOLD_CLIP_MISSING", detail: "switch-to-loop requires holdClip.", severity: "error" });
    }
    if (segment.holdClip && !clipInfo[segment.holdClip]) {
      issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "UNKNOWN_HOLD_CLIP", detail: `Hold clip '${segment.holdClip}' is not in the audited clip catalog.`, severity: "error" });
    }
    if (segment.blendInFrames !== undefined && segment.blendInFrames < 0) {
      issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "NEGATIVE_BLEND", detail: "blendInFrames cannot be negative.", severity: "error" });
    }
    if (segment.blendInFrames !== undefined && segment.blendInFrames > segment.endFrame - segment.startFrame + 1) {
      issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "BLEND_LONGER_THAN_SEGMENT", detail: "Blend-in must not exceed the segment duration.", severity: "warning" });
    }
    if (segment.facialMorphTrack?.length) {
      let previousFrame = -Infinity;
      for (const key of segment.facialMorphTrack) {
        if (!Number.isInteger(key.frame) || key.frame < segment.startFrame || key.frame > segment.endFrame || key.frame <= previousFrame) {
          issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "INVALID_FACIAL_MORPH_TRACK", detail: "Facial morph keys must be strictly increasing integer frames inside their owning action segment.", severity: "error" });
          break;
        }
        if (Object.values(key.weights).some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
          issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "INVALID_FACIAL_MORPH_WEIGHT", detail: `Morph weights at frame ${key.frame} must be finite values in [0,1].`, severity: "error" });
          break;
        }
        previousFrame = key.frame;
      }
    }
    for (const [side, keys] of Object.entries(segment.handOrientationTracks ?? {})) {
      let previousFrame = -Infinity;
      for (const key of keys ?? []) {
        const quaternion = Array.isArray(key?.quaternion) ? key.quaternion : [];
        const lengthSq = quaternion.reduce((sum, value) => sum + value * value, 0);
        if (!Number.isInteger(key?.frame) || key.frame < segment.startFrame || key.frame > segment.endFrame || key.frame <= previousFrame || quaternion.length !== 4 || !quaternion.every(Number.isFinite) || lengthSq < 1e-8) {
          issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "INVALID_HAND_ORIENTATION_TRACK", detail: `${side} hand quaternion keys must be ordered integer frames inside the action and contain four finite, non-zero components.`, severity: "error" });
          break;
        }
        previousFrame = key.frame;
      }
    }
    for (const contact of segment.handheldProps ?? []) {
      const grip = contact?.gripPose;
      const position = Array.isArray(grip?.position) ? grip.position : [];
      const quaternion = grip?.quaternion === undefined ? [0, 0, 0, 1] : (Array.isArray(grip.quaternion) ? grip.quaternion : []);
      const scale = grip?.scale === undefined ? [1, 1, 1] : (Array.isArray(grip.scale) ? grip.scale : []);
      const validWindow = Boolean(contact?.propId) && Number.isInteger(contact?.attachStartFrame) &&
        contact.attachStartFrame >= segment.startFrame && contact.attachStartFrame <= segment.endFrame &&
        (contact.releaseFrame === undefined || (Number.isInteger(contact.releaseFrame) && contact.releaseFrame > contact.attachStartFrame && contact.releaseFrame <= segment.endFrame));
      if (!validWindow) {
        issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "INVALID_PROP_CONTACT_WINDOW", detail: `Prop '${contact?.propId || "<missing>"}' has an invalid attach/release window; both frames must fall inside the owning action segment.`, severity: "error" });
      }
      const validPose = position.length === 3 && quaternion.length === 4 && scale.length === 3 &&
        [...position, ...quaternion, ...scale].every(Number.isFinite) && quaternion.reduce((sum, value) => sum + value * value, 0) > 1e-8;
      if (!validPose) {
        issues.push({ characterId: segment.characterId, segmentId: segment.id, rule: "INVALID_PROP_GRIP_POSE", detail: `Prop '${contact?.propId ?? "<missing>"}' grip pose must contain finite position[3], non-zero quaternion[4] and scale[3].`, severity: "error" });
      }
    }
  }

  for (const [characterId, list] of byCharacter) {
    list.sort((a, b) => a.startFrame - b.startFrame);
    for (let i = 1; i < list.length; i++) {
      const previous = list[i - 1];
      const current = list[i];
      if (current.startFrame <= previous.endFrame) {
        issues.push({ characterId, segmentId: current.id, rule: "OVERLAPPING_ACTIONS", detail: `Overlaps segment '${previous.id}'. Resolve the order or create a compound animation explicitly.`, severity: "error" });
      } else if (current.startFrame > previous.endFrame + 1) {
        issues.push({ characterId, segmentId: current.id, rule: "ACTION_GAP", detail: `No authored action for frames ${previous.endFrame + 1}–${current.startFrame - 1}; add an idle/reaction segment or mark the gap intentionally.`, severity: "warning" });
      }
      if (previous.holdAfter === "switch-to-loop" && !previous.holdClip) {
        issues.push({ characterId, segmentId: previous.id, rule: "INVALID_HOLD_TRANSITION", detail: "A switch-to-loop transition requires a valid holdClip.", severity: "error" });
      }
    }
  }
  return issues;
}

/** Sample an authored facial/viseme curve without wall-clock state or implicit phoneme guessing. */
export function sampleFacialMorphTrack(
  keys: FacialMorphKeyframe[] | undefined,
  frame: number,
): Record<string, number> | undefined {
  if (!keys?.length) return undefined;
  if (frame <= keys[0].frame) return { ...keys[0].weights };
  const last = keys[keys.length - 1];
  if (frame >= last.frame) return { ...last.weights };
  let rightIndex = keys.findIndex((key) => key.frame >= frame);
  if (rightIndex < 1) rightIndex = 1;
  const left = keys[rightIndex - 1];
  const right = keys[rightIndex];
  const t = smooth01((frame - left.frame) / Math.max(1, right.frame - left.frame));
  const names = new Set([...Object.keys(left.weights), ...Object.keys(right.weights)]);
  const result: Record<string, number> = {};
  for (const name of names) {
    const a = left.weights[name] ?? 0;
    const b = right.weights[name] ?? 0;
    result[name] = THREE.MathUtils.clamp(THREE.MathUtils.lerp(a, b, t), 0, 1);
  }
  return result;
}

/** Slerp an authored wrist-orientation track at an exact absolute frame. */
export function sampleHandQuaternionTrack(
  keys: HandQuaternionKeyframe[] | undefined,
  frame: number,
): [number, number, number, number] | undefined {
  if (!keys?.length) return undefined;
  const normalized = (value: [number, number, number, number]) => {
    const q = new THREE.Quaternion(...value);
    if (q.lengthSq() < 1e-8) throw new Error("[ActionDirector] Hand-orientation quaternion has zero length.");
    return q.normalize();
  };
  if (frame <= keys[0].frame) return normalized(keys[0].quaternion).toArray() as [number, number, number, number];
  const last = keys[keys.length - 1];
  if (frame >= last.frame) return normalized(last.quaternion).toArray() as [number, number, number, number];
  let rightIndex = keys.findIndex((key) => key.frame >= frame);
  if (rightIndex < 1) rightIndex = 1;
  const left = keys[rightIndex - 1];
  const right = keys[rightIndex];
  const t = smooth01((frame - left.frame) / Math.max(1, right.frame - left.frame));
  const result = normalized(left.quaternion).slerp(normalized(right.quaternion), t);
  return result.toArray() as [number, number, number, number];
}

/** Resolve the segment and its cross-fade at an exact absolute frame. */
export function resolveActionAtFrame(
  segments: ZackActionSegment[],
  characterId: string,
  frame: number,
  clipInfo: Record<string, MotionClipInfo>,
  fps = 30,
  distanceTraveledMOverride?: number,
): ResolvedActionAtFrame | null {
  const ordered = segments
    .filter((segment) => segment.characterId === characterId)
    .sort((a, b) => a.startFrame - b.startFrame);
  const currentIndex = ordered.findIndex((segment) => frame >= segment.startFrame && frame <= segment.endFrame);
  if (currentIndex < 0) return null;

  const segment = ordered[currentIndex];
  const sourceInfo = clipInfo[segment.clip];
  if (!sourceInfo) throw new Error(`[ActionDirector] Unknown clip '${segment.clip}' in ${segment.id}.`);
  const localFrame = Math.max(0, frame - segment.startFrame);
  const speed = Math.max(0.05, segment.speed ?? 1);
  const sourceDuration = Math.max(0.001, sourceInfo.durationSec);
  const sourceLoop = segment.loop ?? sourceInfo.loop;
  const elapsedSec = (localFrame / fps) * speed;

  let resolvedClip = segment.clip;
  let resolvedLoop = sourceLoop;
  let clipTimeSec = elapsedSec;
  let holdingLastFrame = false;

  if (sourceLoop) {
    const strideDistance = distanceTraveledMOverride ?? segment.distanceTraveledM;
    if (sourceInfo.strideMetersPerCycle && sourceInfo.strideMetersPerCycle > 0 && strideDistance !== undefined) {
      const phase = (Math.max(0, strideDistance) / sourceInfo.strideMetersPerCycle) % 1;
      clipTimeSec = phase * sourceDuration;
    } else {
      clipTimeSec = elapsedSec % sourceDuration;
    }
  } else if (elapsedSec >= sourceDuration) {
    const holdElapsed = elapsedSec - sourceDuration;
    if (segment.holdAfter === "hold-last-frame" || !segment.holdAfter) {
      clipTimeSec = Math.max(0, sourceDuration - 1 / Math.max(fps, 1));
      holdingLastFrame = true;
    } else {
      resolvedClip = segment.holdAfter === "switch-to-loop"
        ? (segment.holdClip as string)
        : (segment.holdClip ?? "Idle_Relaxed_Loop");
      const holdInfo = clipInfo[resolvedClip];
      if (!holdInfo) throw new Error(`[ActionDirector] Unknown hold clip '${resolvedClip}' in ${segment.id}.`);
      resolvedLoop = true;
      clipTimeSec = holdElapsed % Math.max(0.001, holdInfo.durationSec);
    }
  } else {
    clipTimeSec = elapsedSec;
  }

  let blendFromClip: string | undefined;
  let blendFromTimeSec: number | undefined;
  let blendAlpha01 = 1;
  const blendFrames = Math.max(0, segment.blendInFrames ?? 0);
  const previous = currentIndex > 0 ? ordered[currentIndex - 1] : undefined;
  if (previous && blendFrames > 0 && localFrame < blendFrames) {
    const previousInfo = clipInfo[previous.clip];
    if (previousInfo) {
      const previousResolvedClip = previous.holdAfter === "switch-to-loop" && previous.holdClip
        ? previous.holdClip
        : previous.holdAfter === "switch-to-idle"
          ? (previous.holdClip ?? "Idle_Relaxed_Loop")
          : previous.clip;
      const previousResolvedInfo = clipInfo[previousResolvedClip] ?? previousInfo;
      blendFromClip = previousResolvedClip;
      if (previous.holdAfter === "hold-last-frame" || (!previousInfo.loop && previous.holdAfter !== "switch-to-loop" && previous.holdAfter !== "switch-to-idle")) {
        blendFromTimeSec = Math.max(0, previousResolvedInfo.durationSec - 1 / Math.max(fps, 1));
      } else if (previousResolvedClip !== previous.clip) {
        blendFromTimeSec = 0;
      } else {
        const previousElapsed = ((previous.endFrame - previous.startFrame + 1) / fps) * Math.max(0.05, previous.speed ?? 1);
        blendFromTimeSec = previousResolvedInfo.loop
          ? previousElapsed % previousResolvedInfo.durationSec
          : Math.min(previousResolvedInfo.durationSec - 1 / Math.max(fps, 1), previousElapsed);
      }
      blendAlpha01 = smooth01(localFrame / blendFrames);
    }
  }

  return {
    segmentId: segment.id,
    clip: resolvedClip,
    frame,
    clipStartFrame: segment.startFrame,
    speed,
    loop: resolvedLoop,
    clipTimeSec,
    holdingLastFrame,
    blendFromClip,
    blendFromTimeSec,
    blendAlpha01,
    expression: segment.expression,
    isSpeaking: segment.isSpeaking ?? false,
    facialMorphWeights: sampleFacialMorphTrack(segment.facialMorphTrack, frame),
    lookAtTargetId: segment.lookAtTargetId,
    handTargets: segment.handTargets,
    handOrientationWorld: {
      left: sampleHandQuaternionTrack(segment.handOrientationTracks?.left, frame),
      right: sampleHandQuaternionTrack(segment.handOrientationTracks?.right, frame),
    },
    handheldProps: segment.handheldProps,
    groundContacts: segment.groundContacts,
    allowedContactIds: segment.allowedContactIds ?? [],
  };
}

/** Clip catalog from the bundled CC0 Quaternius pack; keep synchronized with mocap-catalog.json. */
export const BUNDLED_MOTION_CLIP_INFO: Record<string, MotionClipInfo> = {
  Idle_Relaxed_Loop: { durationSec: 2.5, loop: true },
  Idle_Loop: { durationSec: 2.5, loop: true },
  Idle_Talking_Loop: { durationSec: 2.933, loop: true },
  Idle_Torch_Loop: { durationSec: 1.267, loop: true },
  Walk_Loop: { durationSec: 1.333, loop: true, strideMetersPerCycle: 1.475 },
  Walk_Formal_Loop: { durationSec: 1.333, loop: true, strideMetersPerCycle: 1.514 },
  Jog_Fwd_Loop: { durationSec: 0.933, loop: true, strideMetersPerCycle: 2.534 },
  Sprint_Loop: { durationSec: 0.667, loop: true, strideMetersPerCycle: 2.319 },
  Crouch_Idle_Loop: { durationSec: 2.933, loop: true },
  Crouch_Fwd_Loop: { durationSec: 2, loop: true, strideMetersPerCycle: 1.654 },
  Fixing_Kneeling: { durationSec: 5.167, loop: false },
  Interact: { durationSec: 2, loop: false },
  PickUp_Table: { durationSec: 0.833, loop: false },
  Push_Loop: { durationSec: 2.667, loop: true },
  Sitting_Enter: { durationSec: 1.3, loop: false },
  Sitting_Idle_Loop: { durationSec: 1.667, loop: true },
  Sitting_Talking_Loop: { durationSec: 2.933, loop: true },
  Sitting_Exit: { durationSec: 1, loop: false },
  Driving_Loop: { durationSec: 1.667, loop: true },
  Hit_Chest: { durationSec: 0.333, loop: false },
  Hit_Head: { durationSec: 0.4, loop: false },
  Death01: { durationSec: 2.367, loop: false },
  Jump_Start: { durationSec: 1.333, loop: false },
  Jump_Loop: { durationSec: 2.5, loop: true },
  Jump_Land: { durationSec: 1.267, loop: false },
  Roll: { durationSec: 1.467, loop: false },
  Punch_Jab: { durationSec: 0.833, loop: false },
};
