import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import voMeta from "./battery_proof_beats.json";
import { buildBatteryWorkshop, type BatteryLabHandles } from "./batteryLabWorld";
import {
  createMocapActor,
  loadCharacterGLB,
  loadMocapPackWithRig,
  type ZackFacialExpression,
  type ZackMocapActor,
  type ZackMocapClipName,
} from "./runtime_v225/zackMocapEngine";
import { compareCharacterRigs, inspectCharacterObject } from "./runtime_v225/zackCharacterStudio";
import {
  BUNDLED_MOTION_CLIP_INFO,
  resolveActionAtFrame,
  validateActionTimeline,
  type ZackActionSegment,
} from "./runtime_v225/zackActionDirector";
import {
  auditZackCameraGrammar,
  evaluateZackShotCamera,
  type CameraImpactEvent,
  type ZackCameraShotSpec,
} from "./runtime_v225/zackCameraDirector";
import {
  applyZackHDRILighting,
  fitPropToRealWorldHeight,
  fitPropToRealWorldMaxDim,
  REAL_WORLD_SCALE_M,
} from "./runtime_v225/zackHDRILighting";
import {
  createBurstParticles,
  createSteamJetEmitter,
  projectWorldToScreen,
  type BurstParticlesHandle,
  type SteamJetHandle,
} from "./runtime_v225/zackDiegeticFX";
import {
  auditFullScenePhysics,
  auditSoleSurfaceContact,
  assertSoleSurfaceContact,
  createBoxFromObject,
  type StaticObstacleCollider,
} from "./runtime_v225/zackPhysicsGate";
import { createDetailedIndustrialProp } from "./runtime_v225/zackProceduralAssetForge";
import {
  assertGripContact,
  assertPropPointContact,
  auditGripContact,
  auditPropPointContact,
  computePropAnchorWorldFromHandPose,
  evaluatePropAttachmentFrame,
  solveHandPivotForPropAnchor,
  type BoneGripPose,
  type PropWorldPose,
} from "./runtime_v225/zackPropContact";
import {
  auditPortraitFrame,
  fitCameraToBounds,
  mergeCinematicBounds,
} from "./runtime_v225/zackCinematicFraming";
import {
  PORTRAIT_COMPOSITION_POLICIES,
  auditPortraitComposition,
  assertPortraitComposition,
  auditCriticalPointVisibility,
  assertCriticalPointsVisible,
} from "./runtime_v225/zackCompositionGate";
import { validateCharacterProductionApproval } from "./runtime_v225/zackCharacterProductionGate";

/**
 * Zack Cinema Master v2.2.5 — Bounded 8.0-Second Proof Scene: "The Lithium Battery Puncture"
 * (240 frames @ 30fps, 1080x1920 vertical 9:16)
 *
 * Full v2.2.5 integration per TRY_THIS_PROMPT_V2.2.5.md:
 *  1. Mocap retargeting test via loadMocapPackWithRig() + compareCharacterRigs() + opt-in
 *     mocapSourceSkeleton on Devon (toggleable via TEST_RETARGET_DEVON after visual inspection).
 *  2. Measured palm/tool locators (`palm_contact_anchor` on mixamorigRightHand, `spudger_grip_anchor`
 *     on spudgerGroup) + deterministic absolute-frame evaluatePropAttachmentFrame() (f96..f167 held,
 *     f168 released) + blocking assertGripContact() audited across 7 hold frames.
 *  3. Authored world-space wrist orientation track (`handOrientationTracks.right`) sampled via
 *     resolveActionAtFrame() and passed to rightHandQuaternionWorld after arm IK.
 *  4. Shot-bounds portrait camera fitting via mergeCinematicBounds() + fitCameraToBounds() once at
 *     scene setup (stable per shot, separate macro battery/tool bounds for Shot 3) + auditPortraitFrame()
 *     logged on anticipation/contact/peak/recovery QA frames.
 *  5. Role-based physical lookdev pass enabled on base GLBs (no fabricated structural/clothing edits).
 */

/**
 * Reverted to `false` (direct binding) after visual testing with `TEST_RETARGET_DEVON = true`
 * (`production_v223/qa/stills_retarget_test/f020_est.png..f224_context.png`):
 * SkeletonUtils.retargetClip() twisted Devon's neck, shoulders, and arms because zack_mocap_pack.glb
 * is already pre-retargeted 1:1 in Blender onto the MPFB2 Mixamo rig while Three.js's helper drops the
 * Blender Z-up root orientation. Direct binding preserves exact anatomy (see Arthur vs Devon in test stills).
 */
const TEST_RETARGET_DEVON = false;

const ATTACH_START_FRAME = 96;  // First held frame (exact pickup contact!)
const PUNCTURE_FRAME = voMeta.punctureFrame; // 156
const RELEASE_FRAME = 167;      // First detached frame inside tech-reach-and-pry (last held frame = f166!)
const PROP_POINT_QA_FRAMES = new Set([96, 120, 138, 150, 156]);
// Switched to "blocking" mode after diagnostic still verification — all composition, visibility, sole, grip, tip, and physics gates block delivery!
const VISUAL_QA_MODE = "blocking" as "diagnostic" | "blocking";

// Measured on male_casual_african.glb mixamorigRightHand in Blender 5.2:
// Middle1=[0.0159, 0.1221, 0.0066], Index1=[0.0270, 0.1196, 0.0361], Thumb1=[0.0164, 0.0417, 0.0298].
const PALM_ANCHOR_LOCAL: [number, number, number] = [0.024, 0.088, 0.018];
const SPUDGER_GRIP_ANCHOR_LOCAL: [number, number, number] = [0.02, 0.0, 0.0];
const SPUDGER_TIP_ANCHOR_LOCAL: [number, number, number] = [-0.129, 0.0, 0.0];
// Rotate spudger -90 deg around Z so spudger's -X chisel tip points cleanly along RightHand's +Y finger axis!
const GRIP_ROT_Z_NEG90: [number, number, number, number] = [0, 0, -Math.SQRT1_2, Math.SQRT1_2];
const SPUDGER_GRIP_POSE: BoneGripPose = {
  // q(-90Z) * [0.02, 0, 0] = [0, -0.02, 0]; offset position by +0.02 in Y so anchors coincide at 0.000m!
  position: [0.024, 0.108, 0.018],
  quaternion: GRIP_ROT_Z_NEG90,
  scale: [1, 1, 1],
};

// Precompute authored world-space wrist quaternions so RightHand's +Y axis aims straight along the tool tip
// AND +X (palm side on Mixamo RightHand) faces DOWNWARD toward the ESD bench for a natural overhand screwdriver grip!
function makeWristWorldQuat(aimDir: [number, number, number], palmDirHint: [number, number, number] = [0, -1, 0]): [number, number, number, number] {
  const yAxis = new THREE.Vector3(...aimDir).normalize();
  const palmHint = new THREE.Vector3(...palmDirHint).normalize();
  // Project palmHint orthogonal to yAxis -> becomes +X (palm inward/downward!)
  const xAxis = palmHint.clone().addScaledVector(yAxis, -palmHint.dot(yAxis));
  if (xAxis.lengthSq() < 1e-5) xAxis.set(0, -1, 0);
  xAxis.normalize();
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  const q = new THREE.Quaternion().setFromRotationMatrix(m).normalize();
  return [q.x, q.y, q.z, q.w];
}

// Overhand palm-down grip orientations aiming spudger chisel tip (+Y) straight into swollen battery seam!
const WRIST_Q_APPROACH = makeWristWorldQuat([-0.35, -0.78, -0.52], [0, -1, 0]);
const WRIST_Q_PICKUP   = makeWristWorldQuat([-0.76, -0.48, -0.44], [0, -1, 0]);
const WRIST_Q_AIM      = makeWristWorldQuat([-0.82, -0.46, -0.34], [0, -1, 0]);
const WRIST_Q_PUNCTURE = makeWristWorldQuat([-0.80, -0.48, -0.36], [0, -1, 0]);
const WRIST_Q_RELEASE  = makeWristWorldQuat([-0.45, -0.25, -0.85], [0, -1, 0]);

const IMPACT_EVENTS: CameraImpactEvent[] = [
  { frame: PUNCTURE_FRAME, strengthM: 0.026, decayFrames: 10, fovPunchDeg: 1.0 },
];

// Authored action segments with world-space wrist orientation tracks + frame-authored facial morph tracks!
const TECH_ACTIONS: ZackActionSegment[] = [
  {
    id: "tech-walk-to-bench",
    characterId: "tech_repair",
    startFrame: 0,
    endFrame: 59,
    clip: "Walk_Loop",
    speed: 1.0,
    blendInFrames: 0,
    expression: "focused",
  },
  {
    id: "tech-reach-and-pry",
    characterId: "tech_repair",
    startFrame: 60,
    endFrame: 167,
    clip: "Idle_Relaxed_Loop",
    blendInFrames: 8,
    expression: "focused",
    handOrientationTracks: {
      right: [
        { frame: 72, quaternion: WRIST_Q_APPROACH },
        { frame: ATTACH_START_FRAME, quaternion: WRIST_Q_PICKUP },
        { frame: 120, quaternion: WRIST_Q_AIM },
        { frame: PUNCTURE_FRAME, quaternion: WRIST_Q_PUNCTURE },
        { frame: RELEASE_FRAME, quaternion: WRIST_Q_RELEASE },
      ],
    },
    handheldProps: [
      {
        propId: "steel-spudger",
        hand: "right",
        attachStartFrame: ATTACH_START_FRAME,
        releaseFrame: RELEASE_FRAME,
        gripPose: SPUDGER_GRIP_POSE,
      },
    ],
    facialMorphTrack: [
      { frame: 60, weights: { eyeBlinkLeft: 0, eyeBlinkRight: 0, browDownLeft: 0.24, browDownRight: 0.24, eyeSquintLeft: 0.16, eyeSquintRight: 0.16 } },
      { frame: 96, weights: { eyeBlinkLeft: 0, eyeBlinkRight: 0, browDownLeft: 0.44, browDownRight: 0.44, eyeSquintLeft: 0.30, eyeSquintRight: 0.30, mouthPressLeft: 0.26, mouthPressRight: 0.26 } },
      { frame: 155, weights: { eyeBlinkLeft: 0, eyeBlinkRight: 0, browDownLeft: 0.56, browDownRight: 0.56, eyeSquintLeft: 0.36, eyeSquintRight: 0.36, mouthPressLeft: 0.32, mouthPressRight: 0.32 } },
      { frame: 156, weights: { eyeBlinkLeft: 0, eyeBlinkRight: 0, eyeWideLeft: 0.78, eyeWideRight: 0.78, browInnerUp: 0.72, jawOpen: 0.40 } },
      { frame: 167, weights: { eyeBlinkLeft: 0, eyeBlinkRight: 0, eyeWideLeft: 0.94, eyeWideRight: 0.94, browInnerUp: 0.90, jawOpen: 0.60, mouthFrownLeft: 0.38, mouthFrownRight: 0.38 } },
    ],
  },
  {
    id: "tech-puncture-recoil",
    characterId: "tech_repair",
    startFrame: 168,
    endFrame: 180,
    clip: "Hit_Chest",
    blendInFrames: 2,
    holdAfter: "hold-last-frame",
    expression: "shocked",
    facialMorphTrack: [
      { frame: 168, weights: { eyeBlinkLeft: 0, eyeBlinkRight: 0, eyeWideLeft: 0.94, eyeWideRight: 0.94, browInnerUp: 0.90, browOuterUpLeft: 0.78, browOuterUpRight: 0.78, jawOpen: 0.62, mouthFrownLeft: 0.40, mouthFrownRight: 0.40 } },
      { frame: 180, weights: { eyeBlinkLeft: 0, eyeBlinkRight: 0, eyeWideLeft: 0.90, eyeWideRight: 0.90, browInnerUp: 0.84, jawOpen: 0.50, mouthFrownLeft: 0.42, mouthFrownRight: 0.42 } },
    ],
  },
  {
    id: "tech-step-back-shock",
    characterId: "tech_repair",
    startFrame: 181,
    endFrame: 239,
    clip: "Idle_Relaxed_Loop",
    blendInFrames: 8,
    expression: "shocked",
    facialMorphTrack: [
      { frame: 181, weights: { eyeBlinkLeft: 0, eyeBlinkRight: 0, eyeWideLeft: 0.88, eyeWideRight: 0.88, browInnerUp: 0.82, jawOpen: 0.46, mouthFrownLeft: 0.38, mouthFrownRight: 0.38 } },
      { frame: 204, weights: { eyeBlinkLeft: 0, eyeBlinkRight: 0, eyeWideLeft: 0.78, eyeWideRight: 0.78, browInnerUp: 0.72, jawOpen: 0.30, mouthFrownLeft: 0.34, mouthFrownRight: 0.34 } },
      { frame: 239, weights: { eyeBlinkLeft: 0, eyeBlinkRight: 0, eyeWideLeft: 0.60, eyeWideRight: 0.60, browInnerUp: 0.55, jawOpen: 0.18, mouthFrownLeft: 0.28, mouthFrownRight: 0.28 } },
    ],
  },
];

const MENTOR_ACTIONS: ZackActionSegment[] = [
  {
    id: "mentor-observe-calm",
    characterId: "shop_mentor",
    startFrame: 0,
    endFrame: 155,
    clip: "Idle_Relaxed_Loop",
    blendInFrames: 0,
    expression: "focused",
  },
  {
    id: "mentor-startle",
    characterId: "shop_mentor",
    startFrame: 156,
    endFrame: 167,
    clip: "Hit_Chest",
    blendInFrames: 2,
    holdAfter: "hold-last-frame",
    expression: "shocked",
  },
  {
    id: "mentor-react-alert",
    characterId: "shop_mentor",
    startFrame: 168,
    endFrame: 239,
    clip: "Idle_Relaxed_Loop",
    blendInFrames: 8,
    expression: "shocked",
  },
];

const GRIP_QA_FRAMES = new Set([96, 108, 122, 138, 150, 156, 165]);
const PORTRAIT_QA_FRAMES = new Set([20, 82, 108, 148, 156, 178, 224]);

interface CalloutState {
  visible: boolean;
  x: number;
  y: number;
  tag: string;
  sub: string;
  accent: string;
}

interface SceneHandles {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  world: BatteryLabHandles;
  smokeJet: SteamJetHandle;
  sparkBurst: BurstParticlesHandle;
  sparkBurst2: BurstParticlesHandle;
  tech: ZackMocapActor;
  mentor: ZackMocapActor;
  obstacles: StaticObstacleCollider[];
  fittedShots: ZackCameraShotSpec[];
}

/** Pure frame-derived detached world pose for the spudger (before f96 and from f168 onward). */
function detachedSpudgerPoseAtFrame(frame: number, restPos: [number, number, number]): PropWorldPose {
  if (frame < ATTACH_START_FRAME) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.22, 0));
    return { position: [...restPos], quaternion: [q.x, q.y, q.z, q.w], scale: [1, 1, 1] };
  }
  // Released at f167: falls cleanly onto ESD mat beside phone!
  const dropU = THREE.MathUtils.clamp((frame - RELEASE_FRAME) / 8, 0, 1);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, THREE.MathUtils.lerp(0.18, 0.56, dropU), THREE.MathUtils.lerp(0.28, 0, dropU)));
  return {
    position: [
      THREE.MathUtils.lerp(0.18, 0.25, dropU),
      THREE.MathUtils.lerp(0.95, 0.874, dropU * dropU),
      THREE.MathUtils.lerp(-0.32, -0.28, dropU),
    ],
    quaternion: [q.x, q.y, q.z, q.w],
    scale: [1, 1, 1],
  };
}

/** Shortest-arc angular lerp so characters never spin 270 deg across the ±π boundary! */
function lerpAngleShortest(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/** Pure deterministic character & prop poser used BOTH for one-time shot-bounds fitting and live frame evaluation! */
function poseSceneAtFrame(
  frame: number,
  fps: number,
  scene: THREE.Scene,
  world: BatteryLabHandles,
  tech: ZackMocapActor,
  mentor: ZackMocapActor
) {
  const techAct = resolveActionAtFrame(TECH_ACTIONS, "tech_repair", frame, BUNDLED_MOTION_CLIP_INFO, fps);
  const mentorAct = resolveActionAtFrame(MENTOR_ACTIONS, "shop_mentor", frame, BUNDLED_MOTION_CLIP_INFO, fps);

  // Technician walks smoothly straight toward the bench using shortest-arc yaw!
  let techPos: [number, number, number];
  let techYaw: number;
  let techDistM: number | undefined;
  if (frame < 60) {
    const u = frame / 59;
    const e = u * u * (3 - 2 * u);
    const p0 = new THREE.Vector3(0.46, 0, 0.50);
    const p1 = new THREE.Vector3(0.06, 0, 0.22);
    const cur = p0.clone().lerp(p1, e);
    techPos = [cur.x, 0, cur.z];
    techYaw = lerpAngleShortest(Math.atan2(p1.x - p0.x, p1.z - p0.z), Math.PI + 0.06, Math.pow(e, 2.2));
    techDistM = p0.distanceTo(cur);
  } else if (frame < PUNCTURE_FRAME) {
    const settleU = THREE.MathUtils.smoothstep(frame, 68, 92);
    techPos = [0.06, 0, THREE.MathUtils.lerp(0.22, 0.18, settleU)];
    techYaw = THREE.MathUtils.lerp(Math.PI + 0.06, Math.PI + 0.12, settleU);
  } else {
    const backU = THREE.MathUtils.clamp((frame - PUNCTURE_FRAME) / 28, 0, 1);
    const e = 1 - Math.pow(1 - backU, 3);
    techPos = [0.06 + e * 0.12, 0, 0.18 + e * 0.28];
    techYaw = Math.PI + 0.06;
  }

  // Solve the hand pivot from the desired *tool-tip* path, not from a guessed wrist coordinate.
  // The pickup pose defines a continuous starting point; the final frame lands the actual tip on
  // the visual puncture locator exposed by batteryLabWorld. This separates grip QA from task contact QA.
  let rightHandTarget: [number, number, number] | undefined;
  let propTipTargetWorld: [number, number, number] | undefined;
  let spinePitchRad = 0;
  const handQTuple = techAct?.handOrientationWorld?.right ?? WRIST_Q_PUNCTURE;
  const handWorldQ = new THREE.Quaternion(...handQTuple).normalize();
  const handWorldScale: [number, number, number] = [tech.heightScale, tech.heightScale, tech.heightScale];

  if (frame >= 72 && frame < ATTACH_START_FRAME) {
    const pickWrist: [number, number, number] = [0.25, 1.01, -0.17];
    const u = THREE.MathUtils.smoothstep(frame, 72, ATTACH_START_FRAME);
    rightHandTarget = [
      THREE.MathUtils.lerp(0.24, pickWrist[0], u),
      THREE.MathUtils.lerp(1.06, pickWrist[1], u),
      THREE.MathUtils.lerp(0.06, pickWrist[2], u),
    ];
  } else if (frame >= ATTACH_START_FRAME && frame <= PUNCTURE_FRAME) {
    const pickWrist: [number, number, number] = [0.25, 1.01, -0.17];
    const pickupTipWorld = computePropAnchorWorldFromHandPose({
      handPivotWorld: pickWrist,
      handWorldQuaternion: WRIST_Q_PICKUP,
      gripPose: SPUDGER_GRIP_POSE,
      propAnchorLocal: SPUDGER_TIP_ANCHOR_LOCAL,
      handWorldScale,
    });
    const u = THREE.MathUtils.smoothstep(frame, ATTACH_START_FRAME, PUNCTURE_FRAME);
    const tipTarget = new THREE.Vector3(...pickupTipWorld).lerp(
      new THREE.Vector3(...world.batteryPunctureTargetWorld),
      u,
    );
    propTipTargetWorld = [tipTarget.x, tipTarget.y, tipTarget.z];
    rightHandTarget = solveHandPivotForPropAnchor({
      targetWorldPoint: propTipTargetWorld,
      handWorldQuaternion: handQTuple,
      gripPose: SPUDGER_GRIP_POSE,
      propAnchorLocal: SPUDGER_TIP_ANCHOR_LOCAL,
      handWorldScale,
    });
  } else if (frame > PUNCTURE_FRAME && frame < RELEASE_FRAME) {
    const retractU = THREE.MathUtils.smoothstep(frame, PUNCTURE_FRAME, RELEASE_FRAME);
    const toolAxisWorld = new THREE.Vector3(0, 1, 0).applyQuaternion(handWorldQ).normalize();
    const tipTarget = new THREE.Vector3(...world.batteryPunctureTargetWorld)
      .addScaledVector(toolAxisWorld, -0.11 * retractU);
    propTipTargetWorld = [tipTarget.x, tipTarget.y, tipTarget.z];
    rightHandTarget = solveHandPivotForPropAnchor({
      targetWorldPoint: propTipTargetWorld,
      handWorldQuaternion: handQTuple,
      gripPose: SPUDGER_GRIP_POSE,
      propAnchorLocal: SPUDGER_TIP_ANCHOR_LOCAL,
      handWorldScale,
    });
  }

  // Distribute a 24-degree forward bend across the spine to achieve the calibrated tool-tip target.
  // This is a story-specific performance correction, not a generic fixed pose for all reach actions.
  if (frame >= 64 && frame <= PUNCTURE_FRAME) {
    spinePitchRad = THREE.MathUtils.degToRad(24) * THREE.MathUtils.smoothstep(frame, 64, 144);
  } else if (frame > PUNCTURE_FRAME && frame < RELEASE_FRAME) {
    spinePitchRad = THREE.MathUtils.degToRad(24) * (1 - THREE.MathUtils.smoothstep(frame, PUNCTURE_FRAME, RELEASE_FRAME));
  }

  const techFloor = tech.applyFrame({
    pos: techPos,
    yawRad: techYaw,
    clip: (techAct?.clip ?? "Idle_Relaxed_Loop") as ZackMocapClipName,
    frame,
    fps,
    distanceTraveledM: techDistM,
    clipTimeSecOverride: techDistM === undefined ? techAct?.clipTimeSec : undefined,
    loopOverride: techAct?.loop,
    blendFromClip: techAct?.blendFromClip as ZackMocapClipName | undefined,
    blendFromTimeSec: techAct?.blendFromTimeSec,
    blendAlpha01: techAct?.blendAlpha01,
    expression: (techAct?.expression ?? "focused") as ZackFacialExpression,
    facialMorphWeights: techAct?.facialMorphWeights,
    lookAtWorld: world.batteryWorldPos,
    spinePitchRad,
    rightHandTargetWorld: rightHandTarget,
    rightHandQuaternionWorld: handQTuple,
    rightHandOrientationWeight: rightHandTarget ? 1.0 : 0,
    requireRightHandTargetReach: frame === PUNCTURE_FRAME,
    maxRightHandTargetErrorM: 0.008,
    floorMode: "stick-support",
  });

  const mentorBack = frame >= PUNCTURE_FRAME ? THREE.MathUtils.clamp((frame - PUNCTURE_FRAME) / 24, 0, 1) * 0.10 : 0;
  const mentorFloor = mentor.applyFrame({
    pos: [-0.66 - mentorBack, 0, -1.14 - mentorBack * 0.35],
    yawRad: 0.52,
    clip: (mentorAct?.clip ?? "Idle_Relaxed_Loop") as ZackMocapClipName,
    frame,
    fps,
    clipTimeSecOverride: mentorAct?.clipTimeSec,
    loopOverride: mentorAct?.loop,
    blendFromClip: mentorAct?.blendFromClip as ZackMocapClipName | undefined,
    blendFromTimeSec: mentorAct?.blendFromTimeSec,
    blendAlpha01: mentorAct?.blendAlpha01,
    expression: (mentorAct?.expression ?? "focused") as ZackFacialExpression,
    lookAtWorld: world.batteryWorldPos,
    floorMode: "stick-support",
  });

  // Close Devon's right fingers naturally around the knurled spudger handle during the held window (f96..f166)!
  if (frame >= ATTACH_START_FRAME && frame < RELEASE_FRAME) {
    const gripCurl = THREE.MathUtils.smoothstep(frame, ATTACH_START_FRAME - 4, ATTACH_START_FRAME + 4);
    for (const finger of ["Index", "Middle", "Ring", "Pinky"]) {
      for (const [seg, ang] of [[1, 0.85], [2, 1.05], [3, 0.72]] as const) {
        const b = tech.bones[`mixamorigRightHand${finger}${seg}`];
        if (b) b.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -ang * gripCurl)));
      }
    }
    const thumb1 = tech.bones.mixamorigRightHandThumb1;
    const thumb2 = tech.bones.mixamorigRightHandThumb2;
    if (thumb1) thumb1.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35 * gripCurl, 0, -0.45 * gripCurl)));
    if (thumb2) thumb2.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.28 * gripCurl, 0, -0.35 * gripCurl)));
  }

  // Deterministic absolute-frame prop parenting & release (`zackPropContact.ts`)!
  const propState = evaluatePropAttachmentFrame({
    frame,
    attachStartFrame: ATTACH_START_FRAME,
    releaseFrame: RELEASE_FRAME,
    prop: world.spudgerGroup,
    worldRoot: scene,
    actorRoot: tech.root,
    handBoneName: "mixamorigRightHand",
    gripPose: SPUDGER_GRIP_POSE,
    detachedWorldPose: detachedSpudgerPoseAtFrame(frame, world.spudgerRestPos),
  });

  return { techFloor, mentorFloor, propState, propTipTargetWorld, rightHandTarget };
}

/**
 * Fits every shot's camera ONCE from merged real animated bounds (`zackCinematicFraming.ts`),
 * keeping cameras rock-stable inside each shot and framing Shot 3 macro from battery+tool bounds alone!
 */
function buildFittedShotsFromActionBounds(
  fps: number,
  scene: THREE.Scene,
  world: BatteryLabHandles,
  tech: ZackMocapActor,
  mentor: ZackMocapActor
): ZackCameraShotSpec[] {
  const sampleMergedBounds = (frames: number[], mode: "full_room" | "reach_action" | "macro" | "shock_face" | "context") => {
    const boxes: THREE.Box3[] = [];
    for (const f of frames) {
      poseSceneAtFrame(f, fps, scene, world, tech, mentor);
      scene.updateMatrixWorld(true);
      const phoneBox = new THREE.Box3().setFromObject(world.phoneGroup);
      const spudgerBox = new THREE.Box3().setFromObject(world.spudgerGroup);
      if (mode === "macro") {
        const handP = new THREE.Vector3();
        tech.bones.mixamorigRightHand.getWorldPosition(handP);
        const handBox = new THREE.Box3().setFromCenterAndSize(handP, new THREE.Vector3(0.20, 0.20, 0.20));
        boxes.push(phoneBox, spudgerBox, handBox);
      } else if (mode === "shock_face") {
        // Portrait-aspect close-up bounds (head + upper chest/shoulders) for dramatic shock reaction
        const headP = new THREE.Vector3();
        const chestP = new THREE.Vector3();
        tech.bones.mixamorigHead.getWorldPosition(headP);
        tech.bones.mixamorigSpine2.getWorldPosition(chestP);
        const faceBox = new THREE.Box3();
        faceBox.expandByPoint(headP.clone().add(new THREE.Vector3(0.20, 0.18, 0.18)));
        faceBox.expandByPoint(headP.clone().add(new THREE.Vector3(-0.20, -0.14, -0.18)));
        faceBox.expandByPoint(chestP.clone().add(new THREE.Vector3(0.24, -0.34, 0.16)));
        faceBox.expandByPoint(chestP.clone().add(new THREE.Vector3(-0.24, 0.08, -0.16)));
        boxes.push(faceBox);
      } else if (mode === "reach_action") {
        // Devon head + upper torso + working right hand + spudger + open phone battery (medium 3/4 shot!)
        const handP = new THREE.Vector3();
        const headP = new THREE.Vector3();
        tech.bones.mixamorigRightHand.getWorldPosition(handP);
        tech.bones.mixamorigHead.getWorldPosition(headP);
        const handBox = new THREE.Box3().setFromCenterAndSize(handP, new THREE.Vector3(0.22, 0.22, 0.22));
        const upperBox = new THREE.Box3().setFromCenterAndSize(
          headP.clone().add(new THREE.Vector3(0, -0.36, 0)),
          new THREE.Vector3(0.48, 0.98, 0.40)
        );
        boxes.push(phoneBox, spudgerBox, handBox, upperBox);
      } else {
        // Full actors + bench action (establishing & context pull-out)
        boxes.push(tech.getWorldBounds(), mentor.getWorldBounds(), phoneBox, spudgerBox);
      }
    }
    return mergeCinematicBounds(boxes);
  };

  // Helper: apply clean post-fit target shift along camera-down/right WITHOUT inflating fitCameraToBounds() distance!
  const aimForHeadroom = (
    fit: ReturnType<typeof fitCameraToBounds>,
    shiftDownFractionOfHalfHeight: number,
    shiftRightFractionOfHalfWidth = 0
  ): [number, number, number] => {
    const p = new THREE.Vector3(...fit.position);
    const t = new THREE.Vector3(...fit.target);
    const fwd = t.clone().sub(p).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, fwd).normalize();
    t.addScaledVector(camUp, -shiftDownFractionOfHalfHeight * fit.halfHeightM);
    t.addScaledVector(right, shiftRightFractionOfHalfWidth * fit.halfWidthM);
    return [t.x, t.y, t.z];
  };

  // Shot 1: Tight Portrait Establishing from open front (+Z -> -Z, well inside ±6.8m side walls; >= 35% height, <= 20% headroom!)
  const b1 = sampleMergedBounds([0, 30, 59], "full_room");
  const fit1 = fitCameraToBounds(b1, {
    aspect: 9 / 16,
    fovDeg: 38,
    fill: 0.90,
    viewDirection: [0.24, -0.11, -0.96],
    targetOffset: [0, 0, 0],
    breathingRoomM: 0.0,
  });
  const t1 = aimForHeadroom(fit1, 0.27, 0.02);

  // Shot 2: Front-Right 3/4 Medium Reach & Tool Grip (viewDirection z=+0.76 keeps camera on actor's front-right -Z side!)
  const b2 = sampleMergedBounds([60, 82, 96, 118], "reach_action");
  const fit2 = fitCameraToBounds(b2, {
    aspect: 9 / 16,
    fovDeg: 34,
    fill: 0.90,
    viewDirection: [-0.62, -0.18, 0.76],
    targetOffset: [0, 0, 0],
    breathingRoomM: 0.0,
  });
  const t2 = aimForHeadroom(fit2, 0.19, 0.12);

  // Shot 3: Tight Locked Macro Insert from -Z side (ACROSS bench facing battery + spudger tip + gripping hand — lamp hidden!)
  const b3 = sampleMergedBounds([144, 156, 162], "macro");
  const fit3 = fitCameraToBounds(b3, {
    aspect: 9 / 16,
    fovDeg: 28,
    fill: 0.89,
    minDistanceM: 0.36,
    viewDirection: [0.22, -0.68, 0.70],
    targetOffset: [0, 0, 0],
    breathingRoomM: 0.0,
  });
  const t3 = aimForHeadroom(fit3, 0.37, -0.07);

  // Shot 4: Tight Portrait Close-Up Shock Reaction (front-3/4 across bench onto Devon's wide-eyed authored face + shoulders!)
  const b4 = sampleMergedBounds([168, 184, 203], "shock_face");
  const fit4 = fitCameraToBounds(b4, {
    aspect: 9 / 16,
    fovDeg: 30,
    fill: 0.90,
    viewDirection: [0.28, -0.04, 0.96],
    targetOffset: [0, 0, 0],
    breathingRoomM: 0.0,
  });
  const t4 = aimForHeadroom(fit4, 0.21);

  // Shot 5: Tight Wide Context Pull-Out from open front-left (+Z -> -Z, inside walls; >= 41% height, <= 18% headroom!)
  const b5 = sampleMergedBounds([204, 224, 239], "context");
  const fit5 = fitCameraToBounds(b5, {
    aspect: 9 / 16,
    fovDeg: 38,
    fill: 0.92,
    viewDirection: [-0.22, -0.11, -0.97],
    targetOffset: [0, 0, 0],
    breathingRoomM: 0.0,
  });
  const t5 = aimForHeadroom(fit5, 0.27, -0.07);

  // Gentle restrained end positions derived directly from each fitted base pose (keeping safe frame!)
  const shiftPos = (p: [number, number, number], t: [number, number, number], deltaAlongViewM: number): [number, number, number] => {
    const pv = new THREE.Vector3(...p);
    const tv = new THREE.Vector3(...t);
    const dir = tv.clone().sub(pv).normalize();
    pv.addScaledVector(dir, deltaAlongViewM);
    return [pv.x, pv.y, pv.z];
  };

  return [
    {
      id: "shot-01-bench-establish",
      beatId: "beat-01-approach",
      startFrame: 0,
      endFrame: 59,
      scale: "establishing",
      move: "dolly-track",
      startPos: fit1.position,
      endPos: shiftPos(fit1.position, t1, 0.18),
      startTarget: t1,
      endTarget: t1,
      fovStart: fit1.fovDeg,
      fovEnd: fit1.fovDeg,
      easing: "smooth",
    },
    {
      id: "shot-02-reach-spudger",
      beatId: "beat-02-reach-contact",
      startFrame: 60,
      endFrame: 119,
      scale: "medium",
      move: "push-in",
      startPos: fit2.position,
      endPos: shiftPos(fit2.position, t2, 0.10),
      startTarget: t2,
      endTarget: t2,
      fovStart: fit2.fovDeg,
      fovEnd: fit2.fovDeg,
      easing: "ease-in-out",
    },
    {
      id: "shot-03-puncture-insert",
      beatId: "beat-03-puncture-short",
      startFrame: 120,
      endFrame: 167,
      scale: "macro_insert",
      move: "locked",
      startPos: fit3.position,
      startTarget: t3,
      fovStart: fit3.fovDeg,
      fovEnd: fit3.fovDeg,
    },
    {
      id: "shot-04-shock-reaction",
      beatId: "beat-04-shock-reaction",
      startFrame: 168,
      endFrame: 203,
      scale: "medium-close",
      move: "handheld",
      startPos: fit4.position,
      startTarget: t4,
      handheldAmpM: 0.004,
      handheldSeed: 17,
      fovStart: fit4.fovDeg,
      fovEnd: fit4.fovDeg,
    },
    {
      id: "shot-05-workshop-context",
      beatId: "beat-05-context-pullout",
      startFrame: 204,
      endFrame: 239,
      scale: "wide",
      move: "pull-out",
      startPos: fit5.position,
      endPos: shiftPos(fit5.position, t5, -0.22),
      startTarget: t5,
      endTarget: t5,
      fovStart: fit5.fovDeg,
      fovEnd: fit5.fovDeg,
      easing: "out-cubic",
    },
  ];
}

export const LithiumBatteryProofV22: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handlesRef = useRef<SceneHandles | null>(null);
  const [ready, setReady] = useState(false);
  const [callout, setCallout] = useState<CalloutState>({
    visible: false,
    x: 540,
    y: 540,
    tag: "",
    sub: "",
    accent: "#ff4b2b",
  });
  const [delayHandle] = useState(() => delayRender("Loading LithiumBatteryProof v2.2.5 studio assets"));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      // 1. Validate action timelines (including handOrientationTracks & handheldProps!)
      const actionIssues = validateActionTimeline([...TECH_ACTIONS, ...MENTOR_ACTIONS], BUNDLED_MOTION_CLIP_INFO, 30);
      const actionErrors = actionIssues.filter((i) => i.severity === "error");
      if (actionErrors.length > 0) {
        throw new Error(`[LithiumBatteryProofV223] Action timeline invalid:\n${actionErrors.map((e) => `${e.segmentId}: ${e.detail}`).join("\n")}`);
      }

      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
      renderer.setSize(width, height, false);
      renderer.setPixelRatio(1);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x1b2026);
      scene.fog = new THREE.Fog(0x1b2026, 8, 22);

      const camera = new THREE.PerspectiveCamera(40, width / height, 0.06, 45);

      await applyZackHDRILighting(renderer, scene, {
        preset: "dramatic_explainer",
        hdriUrl: staticFile("assets/hdri/interior_warm_1k.hdr"),
        envIntensity: 0.36,
        keyIntensity: 2.35,
        rimIntensity: 1.75,
        keyPosition: [4.2, 6.4, 3.8],
        rimPosition: [-4.2, 4.2, -4.4],
        shadowBoundsM: 6.5,
      });

      const benchSpot = new THREE.PointLight(0xffe1ad, 0.72, 3.0, 1.8);
      benchSpot.position.set(0.16, 1.36, -0.48);
      scene.add(benchSpot);

      const world = buildBatteryWorkshop();
      scene.add(world.group);
      const obstacles: StaticObstacleCollider[] = [...world.obstacles];

      const toolbox = createDetailedIndustrialProp("hard-toolbox");
      fitPropToRealWorldMaxDim(toolbox, REAL_WORLD_SCALE_M.toolboxMaxDim, 0);
      toolbox.position.set(-1.95, toolbox.position.y, -1.92);
      toolbox.rotation.y = 0.42;
      scene.add(toolbox);
      obstacles.push({ id: "workshop_toolbox", box: createBoxFromObject(toolbox, 0.01), role: "prop" });

      const exting = createDetailedIndustrialProp("fire-extinguisher");
      fitPropToRealWorldHeight(exting, REAL_WORLD_SCALE_M.fireExtinguisherHeight, 0);
      exting.position.set(1.55, exting.position.y, -2.05);
      scene.add(exting);
      obstacles.push({ id: "workshop_extinguisher", box: createBoxFromObject(exting, 0.01), role: "prop" });

      const smokeJet = createSteamJetEmitter({
        origin: [0.025, 0.905, -0.33],
        direction: [0.14, 0.97, 0.12],
        count: 36,
        lengthM: 1.18,
        startVisibleDistM: 0.02,
        colorHex: 0xd0d8e2,
      });
      scene.add(smokeJet.group);

      const sparkBurst = createBurstParticles({
        origin: [0.025, 0.905, -0.33],
        kind: "sparks",
        count: 30,
        spreadM: 0.95,
      });
      sparkBurst.group.scale.setScalar(0.28);
      scene.add(sparkBurst.group);

      const sparkBurst2 = createBurstParticles({
        origin: [0.025, 0.905, -0.33],
        kind: "sparks",
        count: 22,
        spreadM: 0.78,
      });
      sparkBurst2.group.scale.setScalar(0.24);
      scene.add(sparkBurst2.group);

      // 2. Load mocap WITH source rig + compare against both characters (`zackCharacterStudio.ts`)!
      const [mocap, techBase, mentorBase] = await Promise.all([
        loadMocapPackWithRig(staticFile("assets/mocap/zack_mocap_pack.glb")),
        loadCharacterGLB(staticFile("assets/cast/male_casual_african.glb")),
        loadCharacterGLB(staticFile("assets/cast/male_elder_mentor.glb")),
      ]);
      if (cancelled) return;

      const techRigCmp = compareCharacterRigs(mocap.sourceRoot, techBase);
      const mentorRigCmp = compareCharacterRigs(mocap.sourceRoot, mentorBase);
      const techCap = inspectCharacterObject(techBase, 1.78);
      const mentorCap = inspectCharacterObject(mentorBase, 1.76);
      console.log(
        `[V225][RigAudit] tech: compatible=${techRigCmp.compatible}, maxBindPos=${techRigCmp.maxBindPositionDeltaM.toFixed(4)}m, maxBindRot=${techRigCmp.maxBindOrientationDeltaDeg.toFixed(2)}deg, retargetEnabled=${TEST_RETARGET_DEVON} | mentor: compatible=${mentorRigCmp.compatible}, maxBindPos=${mentorRigCmp.maxBindPositionDeltaM.toFixed(4)}m, maxBindRot=${mentorRigCmp.maxBindOrientationDeltaDeg.toFixed(2)}deg | heights=${techCap.heightM.toFixed(2)}m/${mentorCap.heightM.toFixed(2)}m`
      );

      // Honest hero-character production gate audit (base GLBs retained because Humanoit MCP is not paired)
      const castApproval = [
        validateCharacterProductionApproval({
          characterId: "tech_repair",
          role: "battery maintenance technician",
          baseGlbPath: "assets/cast/male_casual_african.glb",
          authoringTool: "Humanoit",
          variantExported: false,
          requiredWardrobeItems: ["ESD work coat or fitted ESD coverall", "ESD-safe gloves", "protective eyewear", "closed safety footwear"],
          wardrobeItems: [],
          approvedViews: [],
          approvedActionPoses: [],
          rigAuditPassed: true,
          appearanceReviewPassed: false,
          continuityReviewPassed: false,
          commercialRightsCleared: false,
        }),
        validateCharacterProductionApproval({
          characterId: "shop_mentor",
          role: "workshop supervisor",
          baseGlbPath: "assets/cast/male_elder_mentor.glb",
          authoringTool: "Humanoit",
          variantExported: false,
          requiredWardrobeItems: ["work jacket or plant uniform", "protective eyewear", "closed safety footwear"],
          wardrobeItems: [],
          approvedViews: [],
          approvedActionPoses: [],
          rigAuditPassed: true,
          appearanceReviewPassed: false,
          continuityReviewPassed: false,
          commercialRightsCleared: false,
        }),
      ];
      console.log("[V225][CharacterProductionGate]", JSON.stringify(castApproval));

      // Direct binding preserved; higher skin roughness + zero clearcoat eliminates Shot 3 right-hand specular hotspot while keeping metal tool shine!
      const tech = createMocapActor(techBase, mocap.clips, {
        id: "tech_repair",
        heightScale: 0.95,
        mocapSourceSkeleton: TEST_RETARGET_DEVON ? mocap.sourceSkeleton : undefined,
        applyPhysicalLookdev: true,
        characterLookdev: {
          skin: { roughness: 0.84, clearcoat: 0, ior: 1.24 },
        },
      });
      const mentor = createMocapActor(mentorBase, mocap.clips, {
        id: "shop_mentor",
        heightScale: 0.99,
        applyPhysicalLookdev: true,
        characterLookdev: {
          skin: { roughness: 0.78, clearcoat: 0, ior: 1.28 },
        },
      });

      // Attach explicit palm_contact_anchor locator onto Devon's RightHand bone
      if (tech.bones.mixamorigRightHand) {
        const palmAnchor = new THREE.Object3D();
        palmAnchor.name = "palm_contact_anchor";
        palmAnchor.position.set(...PALM_ANCHOR_LOCAL);
        palmAnchor.quaternion.set(...GRIP_ROT_Z_NEG90);
        tech.bones.mixamorigRightHand.add(palmAnchor);
      }

      scene.add(tech.root, mentor.root);

      // 3. Fit all 5 shot cameras ONCE from real animated bounds (`zackCinematicFraming.ts`)!
      const fittedShots = buildFittedShotsFromActionBounds(fps, scene, world, tech, mentor);
      const camIssues = auditZackCameraGrammar(fittedShots);
      const camErrors = camIssues.filter((i) => i.severity === "error");
      if (camErrors.length > 0) {
        throw new Error(`[LithiumBatteryProofV223] Fitted camera grammar invalid:\n${camErrors.map((e) => `${e.shotId}: ${e.detail}`).join("\n")}`);
      }
      console.log(
        "[V225][FittedShots]",
        JSON.stringify(
          fittedShots.map((s) => ({
            id: s.id,
            startPos: s.startPos.map((n) => Number(n.toFixed(3))),
            startTarget: s.startTarget.map((n) => Number(n.toFixed(3))),
            fov: s.fovStart,
          }))
        )
      );

      handlesRef.current = {
        renderer,
        scene,
        camera,
        world,
        smokeJet,
        sparkBurst,
        sparkBurst2,
        tech,
        mentor,
        obstacles,
        fittedShots,
      };
      setReady(true);
      continueRender(delayHandle);
    })().catch((err) => {
      console.error("[LithiumBatteryProofV223] Init error:", err);
      cancelRender(err);
    });

    return () => {
      cancelled = true;
    };
  }, [width, height, fps, delayHandle]);

  useEffect(() => {
    const h = handlesRef.current;
    if (!ready || !h) return;

    const { renderer, scene, camera, world, smokeJet, sparkBurst, sparkBurst2, tech, mentor, obstacles, fittedShots } = h;

    // 1. Update battery pouch swell, puncture glow, DC supply screen, and sparks/smoke
    const shorted = frame >= PUNCTURE_FRAME;
    world.updateScopeScreen(shorted, frame);
    const swell = shorted
      ? 1.08 + Math.min(0.18, (frame - PUNCTURE_FRAME) * 0.008)
      : 1.0 + Math.sin(frame * 0.12) * 0.015;
    world.pouchMesh.scale.set(1, swell, 1);

    const glowMat = world.punctureGlow.material as THREE.MeshBasicMaterial;
    glowMat.opacity = shorted ? Math.max(0.25, Math.exp(-(frame - PUNCTURE_FRAME) / 28) * 0.95) : 0;

    const smokeInt = shorted ? THREE.MathUtils.smoothstep(frame, PUNCTURE_FRAME, PUNCTURE_FRAME + 10) * 1.45 : 0;
    const smokeBurst = shorted ? Math.exp(-(frame - PUNCTURE_FRAME) / 22) * 1.15 : 0;
    smokeJet.update(frame, fps, smokeInt, smokeBurst);
    sparkBurst.update(frame, fps, PUNCTURE_FRAME);
    sparkBurst2.update(frame, fps, PUNCTURE_FRAME + 8);

    // 2. Pose actors & deterministic prop attachment (`evaluatePropAttachmentFrame`)
    const { techFloor, mentorFloor, propState, propTipTargetWorld, rightHandTarget } = poseSceneAtFrame(frame, fps, scene, world, tech, mentor);

    // 3. BLOCKING GRIP CONTACT AUDIT at 7 frames across the hold window (`zackPropContact.ts`)!
    if (propState === "held" && GRIP_QA_FRAMES.has(frame) && tech.bones.mixamorigRightHand) {
      const grip = auditGripContact({
        frame,
        handBone: tech.bones.mixamorigRightHand,
        prop: world.spudgerGroup,
        handAnchorLocal: PALM_ANCHOR_LOCAL,
        propAnchorLocal: SPUDGER_GRIP_ANCHOR_LOCAL,
        handAnchorQuaternion: GRIP_ROT_Z_NEG90,
        propAnchorQuaternion: [0, 0, 0, 1],
        maxPositionErrorM: 0.025,
        maxAngularErrorRad: THREE.MathUtils.degToRad(15),
      });
      console.log(
        `[V225][GripAudit] f${frame}: passed=${grip.passed} posErr=${grip.positionErrorM.toFixed(4)}m angErr=${THREE.MathUtils.radToDeg(grip.angularErrorRad).toFixed(2)}deg`
      );
      if (frame === PUNCTURE_FRAME) {
        const tipW = new THREE.Vector3();
        world.spudgerTipAnchor.getWorldPosition(tipW);
        const punctureTarget = new THREE.Vector3(...world.batteryPunctureTargetWorld);
        console.log(
          `[V225][TipToPunctureTarget] f156: tipWorld=[${tipW.x.toFixed(3)},${tipW.y.toFixed(3)},${tipW.z.toFixed(3)}] targetWorld=[${punctureTarget.x.toFixed(3)},${punctureTarget.y.toFixed(3)},${punctureTarget.z.toFixed(3)}] dist=${tipW.distanceTo(punctureTarget).toFixed(4)}m`
        );
      }
      assertGripContact(grip);
    }

    // 4. Independent task-contact audit: a correct hand/tool grip is not proof that the tool tip
    // reaches the battery. The contact frame is blocking at 8mm; approach samples are telemetry.
    if (propState === "held" && propTipTargetWorld && PROP_POINT_QA_FRAMES.has(frame)) {
      const pointContact = auditPropPointContact({
        frame,
        propAnchor: world.spudgerTipAnchor,
        targetWorldPoint: propTipTargetWorld,
        maxDistanceM: frame === PUNCTURE_FRAME ? 0.008 : 0.018,
      });
      console.log(`[V225][PropPointAudit] f${frame}: passed=${pointContact.passed} error=${pointContact.distanceM.toFixed(4)}m target=[${pointContact.targetWorld.map(v => v.toFixed(3)).join(",")}] actual=[${pointContact.anchorWorld.map(v => v.toFixed(3)).join(",")}]`);
      if (rightHandTarget && tech.bones.mixamorigRightHand) {
        const handActual = new THREE.Vector3();
        tech.bones.mixamorigRightHand.getWorldPosition(handActual);
        const postFloorHandErr = handActual.distanceTo(new THREE.Vector3(...rightHandTarget));
        console.log(`[V225][HandIKAudit] f${frame}: solverResidual=${(techFloor.rightHandResidualM ?? -1).toFixed(4)}m postFloorHandErr=${postFloorHandErr.toFixed(4)}m floorCorrY=${techFloor.floorCorrectionM.toFixed(4)}m`);
      }
      if (frame === PUNCTURE_FRAME) assertPropPointContact(pointContact);
    }

    // 5. Evaluate shot-fitted camera
    const activeShot = fittedShots.find((s) => frame >= s.startFrame && frame <= s.endFrame) ?? fittedShots[fittedShots.length - 1];
    const camPose = evaluateZackShotCamera(activeShot, frame, fps, undefined, IMPACT_EVENTS);
    camera.fov = camPose.fov;
    camera.position.set(...camPose.position);
    camera.lookAt(...camPose.target);
    if (Math.abs(camPose.rollRad) > 1e-4) camera.rotateZ(camPose.rollRad);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    // Remove the gooseneck arm from action-critical views; the bench practical light remains active.
    world.lamp.visible = activeShot.scale !== "medium" && activeShot.scale !== "macro_insert";

    // 6. PORTRAIT SAFE-FRAME AUDIT (`auditPortraitFrame`) at anticipation / contact / peak / recovery frames!
    if (PORTRAIT_QA_FRAMES.has(frame)) {
      const phoneBox = new THREE.Box3().setFromObject(world.phoneGroup);
      const spudgerBox = new THREE.Box3().setFromObject(world.spudgerGroup);
      let subjectBox: THREE.Box3;
      if (activeShot.scale === "macro_insert") {
        const handP = new THREE.Vector3();
        tech.bones.mixamorigRightHand.getWorldPosition(handP);
        subjectBox = mergeCinematicBounds([
          phoneBox,
          spudgerBox,
          new THREE.Box3().setFromCenterAndSize(handP, new THREE.Vector3(0.20, 0.20, 0.20)),
        ]);
      } else if (activeShot.scale === "medium-close") {
        const headP = new THREE.Vector3();
        const chestP = new THREE.Vector3();
        tech.bones.mixamorigHead.getWorldPosition(headP);
        tech.bones.mixamorigSpine2.getWorldPosition(chestP);
        subjectBox = new THREE.Box3();
        subjectBox.expandByPoint(headP.clone().add(new THREE.Vector3(0.20, 0.18, 0.18)));
        subjectBox.expandByPoint(headP.clone().add(new THREE.Vector3(-0.20, -0.14, -0.18)));
        subjectBox.expandByPoint(chestP.clone().add(new THREE.Vector3(0.24, -0.34, 0.16)));
        subjectBox.expandByPoint(chestP.clone().add(new THREE.Vector3(-0.24, 0.08, -0.16)));
      } else if (activeShot.scale === "medium") {
        const handP = new THREE.Vector3();
        const headP = new THREE.Vector3();
        tech.bones.mixamorigRightHand.getWorldPosition(handP);
        tech.bones.mixamorigHead.getWorldPosition(headP);
        subjectBox = mergeCinematicBounds([
          phoneBox,
          spudgerBox,
          new THREE.Box3().setFromCenterAndSize(handP, new THREE.Vector3(0.22, 0.22, 0.22)),
          new THREE.Box3().setFromCenterAndSize(
            headP.clone().add(new THREE.Vector3(0, -0.36, 0)),
            new THREE.Vector3(0.48, 0.98, 0.40)
          ),
        ]);
      } else {
        subjectBox = mergeCinematicBounds([tech.getWorldBounds(), mentor.getWorldBounds(), phoneBox, spudgerBox]);
      }
      const pAudit = auditPortraitFrame(subjectBox, camera, 0.08);
      console.log(
        `[V225][PortraitSafeFrame] f${frame} (${activeShot.id}): insideSafe=${pAudit.insideSafeFrame} offending=${pAudit.offendingCorners} overflow=${JSON.stringify({
          l: Number(pAudit.overflow.left.toFixed(3)), r: Number(pAudit.overflow.right.toFixed(3)),
          b: Number(pAudit.overflow.bottom.toFixed(3)), t: Number(pAudit.overflow.top.toFixed(3)),
        })}`
      );
      if (VISUAL_QA_MODE === "blocking" && !pAudit.insideSafeFrame) {
        throw new Error(`[V225][PortraitSafeFrame] ${activeShot.id} failed safe-frame containment at frame ${frame}.`);
      }
      const profile = activeShot.scale === "macro_insert" ? "macro"
        : activeShot.scale === "medium-close" ? "closeup"
        : activeShot.scale === "medium" ? "medium"
        : activeShot.scale === "wide" ? "wide" : "establishing";
      const composition = auditPortraitComposition(subjectBox, camera, PORTRAIT_COMPOSITION_POLICIES[profile]);
      console.log(`[V225][CompositionAudit] f${frame} (${activeShot.id}) profile=${profile} passed=${composition.passed} metrics=${JSON.stringify(composition.projected)} issues=${JSON.stringify(composition.issues)}`);
      if (VISUAL_QA_MODE === "blocking") assertPortraitComposition(composition, activeShot.id);

      // Inspect deformed shoe vertices at grounded action/context frames; the normal floor gate
      // uses bone support proxies, so this independent check catches visible sole mesh penetration.
      if (frame === 82 || frame === 224) {
        const techSole = auditSoleSurfaceContact(tech.getWorldSoleMinY(), 0, 0.005, 0.045);
        const mentorSole = auditSoleSurfaceContact(mentor.getWorldSoleMinY(), 0, 0.005, 0.045);
        console.log(`[V225][SoleSurfaceAudit] f${frame} tech=${JSON.stringify(techSole)} mentor=${JSON.stringify(mentorSole)}`);
        if (VISUAL_QA_MODE === "blocking") {
          assertSoleSurfaceContact(techSole, "tech_repair", frame);
          assertSoleSurfaceContact(mentorSole, "shop_mentor", frame);
        }
      }

      const criticalPoints: Array<{ id: string; world: [number, number, number]; required?: boolean }> = [];
      if (activeShot.scale === "medium" || activeShot.scale === "medium-close") {
        const face = new THREE.Vector3(); tech.bones.mixamorigHead.getWorldPosition(face);
        criticalPoints.push({ id: "technician-face", world: [face.x, face.y, face.z], required: true });
      }
      if (activeShot.scale === "medium" || activeShot.scale === "macro_insert") {
        const hand = new THREE.Vector3(); tech.bones.mixamorigRightHand.getWorldPosition(hand);
        const tip = new THREE.Vector3(); world.spudgerTipAnchor.getWorldPosition(tip);
        criticalPoints.push({ id: "working-hand", world: [hand.x, hand.y, hand.z] });
        criticalPoints.push({ id: "spudger-tip", world: [tip.x, tip.y, tip.z] });
        criticalPoints.push({ id: "battery-target", world: world.batteryPunctureTargetWorld });
      }
      if (activeShot.scale === "establishing" || activeShot.scale === "wide") {
        const techHead = new THREE.Vector3(); tech.bones.mixamorigHead.getWorldPosition(techHead);
        const mentorHead = new THREE.Vector3(); mentor.bones.mixamorigHead.getWorldPosition(mentorHead);
        criticalPoints.push({ id: "technician-head", world: [techHead.x, techHead.y, techHead.z], required: true });
        criticalPoints.push({ id: "supervisor-head", world: [mentorHead.x, mentorHead.y, mentorHead.z], required: true });
        criticalPoints.push({ id: "battery-target", world: world.batteryPunctureTargetWorld, required: true });
      }
      if (criticalPoints.length) {
        // Test against real scene occluders (walls, bench, storage rack, plus lamp when visible), excluding phone/battery/spudger targets!
        const sceneOccluders = [...world.occluders, ...(world.lamp.visible ? [world.lamp] : [])];
        const visible = auditCriticalPointVisibility(camera, criticalPoints, sceneOccluders);
        console.log(`[V225][CriticalVisibility] f${frame} (${activeShot.id}) ${JSON.stringify(visible)}`);
        if (VISUAL_QA_MODE === "blocking") assertCriticalPointsVisible(visible);
      }
    }

    // 7. Diegetic 3D callout pin during macro puncture insert
    if (frame >= 126 && frame <= 166) {
      const pt = projectWorldToScreen(world.batteryPunctureTargetWorld, camera, width, height);
      setCallout({
        visible: pt.visible,
        x: pt.x,
        y: pt.y,
        tag: shorted ? "INTERNAL SHORT · 420°C" : "SWOLLEN Li-ION POUCH",
        sub: shorted ? "SEPARATOR BREACHED" : "PRESSURIZED FLAMMABLE GAS",
        accent: shorted ? "#ff3b1f" : "#f59e0b",
      });
    } else {
      setCallout((prev) => (prev.visible ? { ...prev, visible: false } : prev));
    }

    // 7. BLOCKING PER-FRAME NARROW-PHASE CAPSULE + FLOOR + CAMERA PHYSICS AUDIT!
    const narrowHandContact =
      frame >= 72 && frame < RELEASE_FRAME
        ? {
            esd_workbench: [
              "tech_repair:mixamorigRightForeArm->mixamorigRightHand",
              "tech_repair:mixamorigRightHand->mixamorigRightHand",
            ],
          }
        : undefined;

    auditFullScenePhysics({
      items: [
        {
          id: "tech_repair",
          kind: "character",
          frame,
          box: tech.getWorldBounds(),
          supportMinY: techFloor.minSurfaceY,
          capsules: tech.getWorldCapsules(),
          floorY: 0,
          allowedCapsuleContacts: narrowHandContact,
        },
        {
          id: "shop_mentor",
          kind: "character",
          frame,
          box: mentor.getWorldBounds(),
          supportMinY: mentorFloor.minSurfaceY,
          capsules: mentor.getWorldCapsules(),
          floorY: 0,
        },
      ],
      obstacles,
      cameras: [
        {
          frame,
          shotId: activeShot.id,
          position: camPose.position,
          target: camPose.target,
          isMacroOrCutaway: activeShot.scale === "macro_insert",
          allowedObstacleIds: activeShot.scale === "macro_insert" ? ["esd_workbench"] : undefined,
        },
      ],
      throwOnError: true,
    });

    renderer.render(scene, camera);
  }, [frame, fps, width, height, ready]);

  const activeCap = voMeta.captions.find((c) => frame >= c.startFrame && frame <= c.endFrame);
  const badgeX = Math.max(210, Math.min(width - 210, callout.x + 125));
  const badgeY = Math.max(190, Math.min(height - 460, callout.y + 235));

  return (
    <div style={{ width, height, position: "relative", backgroundColor: "#181c22", overflow: "hidden" }}>
      <Audio src={staticFile("assets/battery_proof_mix.wav")} />
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />

      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background: "radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 56%, rgba(8,10,14,0.46) 100%)",
        }}
      />

      {callout.visible && (
        <>
          <svg width={width} height={height} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
            <circle cx={callout.x} cy={callout.y} r={14} fill="none" stroke={callout.accent} strokeWidth={3} />
            <circle cx={callout.x} cy={callout.y} r={5} fill={callout.accent} />
            <line x1={callout.x} y1={callout.y} x2={badgeX} y2={badgeY + 42} stroke={callout.accent} strokeWidth={2.5} strokeDasharray="6 4" />
          </svg>
          <div
            style={{
              position: "absolute",
              left: badgeX - 185,
              top: badgeY - 18,
              width: 370,
              padding: "13px 16px",
              borderRadius: 12,
              background: "rgba(12, 16, 22, 0.86)",
              border: `2.5px solid ${callout.accent}`,
              boxShadow: "0 10px 26px rgba(0,0,0,0.55)",
              pointerEvents: "none",
            }}
          >
            <div style={{ fontFamily: "Impact, Arial Black, sans-serif", fontSize: 28, color: callout.accent, letterSpacing: 1 }}>
              {callout.tag}
            </div>
            <div style={{ fontFamily: "Arial, Helvetica, sans-serif", fontWeight: 700, fontSize: 18, color: "#eef2f7", marginTop: 4 }}>
              {callout.sub}
            </div>
          </div>
        </>
      )}

      {activeCap && (
        <div
          style={{
            position: "absolute",
            left: 52,
            right: 52,
            bottom: 145,
            textAlign: "center",
            fontFamily: "Impact, Arial Black, sans-serif",
            fontSize: 62,
            lineHeight: 1.08,
            color: "#ffffff",
            WebkitTextStroke: "3.5px #090a0d",
            textShadow: "0 7px 20px rgba(0,0,0,0.78)",
            letterSpacing: 1.0,
          }}
        >
          {activeCap.text}
        </div>
      )}
    </div>
  );
};
