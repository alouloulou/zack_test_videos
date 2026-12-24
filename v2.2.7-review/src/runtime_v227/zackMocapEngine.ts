import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { applyCharacterAppearance, applyCharacterLookdev, applyCharacterMorphWeights, type CharacterLookdevSettings } from "./zackCharacterStudio";

/**
 * Zack Cinema Master v2.2.6 — `zackMocapEngine.ts`
 *
 * Production-grade deterministic Three.js + Remotion character animation engine:
 *  1. Evaluates external CC0 mocap clips deterministically on the audited shared 52-joint rig.
 *  2. Supports stride-phase locking to authored world travel. Stride values must be calibrated
 *     against the exact retargeted clip and character; this reduces sliding but cannot guarantee
 *     perfect foot plants without measured contact curves and post-retarget validation.
 *  3. Provides a selected-support-point floor correction after mocap and IK. It does not claim
 *     that a handful of joints proves every skinned vertex is collision-free; use exact skinned
 *     mesh bounds and the QA gate at review frames / action peaks.
 *  4. Applies only morph targets present in the loaded GLB, head gaze, optional arm/leg IK.
 */

export type ZackMocapClipName =
  | "Idle_Relaxed_Loop"
  | "Idle_Loop"
  | "Idle_Talking_Loop"
  | "Idle_Torch_Loop"
  | "Walk_Loop"
  | "Walk_Formal_Loop"
  | "Jog_Fwd_Loop"
  | "Sprint_Loop"
  | "Crouch_Idle_Loop"
  | "Crouch_Fwd_Loop"
  | "Fixing_Kneeling"
  | "Interact"
  | "PickUp_Table"
  | "Push_Loop"
  | "Sitting_Enter"
  | "Sitting_Idle_Loop"
  | "Sitting_Talking_Loop"
  | "Sitting_Exit"
  | "Driving_Loop"
  | "Hit_Chest"
  | "Hit_Head"
  | "Death01"
  | "Jump_Start"
  | "Jump_Loop"
  | "Jump_Land"
  | "Roll"
  | "Punch_Jab";

export type ZackFacialExpression =
  | "neutral"
  | "focused"
  | "curious"
  | "suspicious_glance"
  | "smug"
  | "shocked"
  | "stern"
  | "talking"
  | "pain_wince"
  | "hypoxic_gasp"
  | "unconscious";

export interface MocapClipMetrics {
  strideMetersPerCycle: number;
  loop: boolean;
}

/** Initial stride calibration (meters per cycle); remeasure after retargeting or changing the base character. */
export const MOCAP_CLIP_METRICS: Record<ZackMocapClipName, MocapClipMetrics> = {
  Idle_Relaxed_Loop: { strideMetersPerCycle: 0, loop: true },
  Idle_Loop: { strideMetersPerCycle: 0, loop: true },
  Idle_Talking_Loop: { strideMetersPerCycle: 0, loop: true },
  Idle_Torch_Loop: { strideMetersPerCycle: 0, loop: true },
  Walk_Loop: { strideMetersPerCycle: 1.475, loop: true },
  Walk_Formal_Loop: { strideMetersPerCycle: 1.514, loop: true },
  Jog_Fwd_Loop: { strideMetersPerCycle: 2.534, loop: true },
  Sprint_Loop: { strideMetersPerCycle: 2.319, loop: true },
  Crouch_Idle_Loop: { strideMetersPerCycle: 0, loop: true },
  Crouch_Fwd_Loop: { strideMetersPerCycle: 1.654, loop: true },
  Fixing_Kneeling: { strideMetersPerCycle: 0, loop: false },
  Interact: { strideMetersPerCycle: 0, loop: false },
  PickUp_Table: { strideMetersPerCycle: 0, loop: false },
  Push_Loop: { strideMetersPerCycle: 0, loop: true },
  Sitting_Enter: { strideMetersPerCycle: 0, loop: false },
  Sitting_Idle_Loop: { strideMetersPerCycle: 0, loop: true },
  Sitting_Talking_Loop: { strideMetersPerCycle: 0, loop: true },
  Sitting_Exit: { strideMetersPerCycle: 0, loop: false },
  Driving_Loop: { strideMetersPerCycle: 0, loop: true },
  Hit_Chest: { strideMetersPerCycle: 0, loop: false },
  Hit_Head: { strideMetersPerCycle: 0, loop: false },
  Death01: { strideMetersPerCycle: 0, loop: false },
  Jump_Start: { strideMetersPerCycle: 0, loop: false },
  Jump_Loop: { strideMetersPerCycle: 0, loop: true },
  Jump_Land: { strideMetersPerCycle: 0, loop: false },
  Roll: { strideMetersPerCycle: 0, loop: false },
  Punch_Jab: { strideMetersPerCycle: 0, loop: false },
};

export interface ZackCharacterSpec {
  id: string;
  heightScale?: number;
  skinTintHex?: number;
  hairColorHex?: number;
  shirtColorHex?: number;
  pantsColorHex?: number;
  shoeColorHex?: number;
  headAttachment?: THREE.Object3D;
  rightHandAttachment?: THREE.Object3D;
  leftHandAttachment?: THREE.Object3D;
  /** Physical material response pass is enabled by default; set false for controlled A/B comparisons. */
  applyPhysicalLookdev?: boolean;
  characterLookdev?: CharacterLookdevSettings;
  /** Optional source skeleton from loadMocapPackWithRig(); enables true SkeletonUtils retargeting. */
  mocapSourceSkeleton?: THREE.Skeleton;
}

export interface ZackGroundContact {
  bone: string;
  /** Offset from the bone origin in bone-local metres; e.g. shoe sole or planted palm. */
  localOffset?: [number, number, number];
}

export interface ZackMocapFrameInput {
  /** World [x, floorY, z] position */
  pos: [number, number, number];
  /** World Y yaw in radians (+Z is forward) */
  yawRad: number;
  /** Primary CC0 mocap clip */
  clip: ZackMocapClipName;
  /** Absolute Remotion frame (30 fps) */
  frame: number;
  fps?: number;
  /** Local clip start frame (defaults to 0) */
  clipStartFrame?: number;
  /** Playback speed multiplier for non-stride-locked clips (default 1.0) */
  speed?: number;
  /**
   * For locomotion clips (`Walk_Loop`, `Jog_Fwd_Loop`, etc.): pass cumulative world
   * distance traveled in meters since the start of this action. This synchronizes clip phase
   * with the root path; validate the clip's measured stride and planted-foot windows per actor.
   */
  distanceTraveledM?: number;
  /** Optional clip-local time from the story action director, in seconds. */
  clipTimeSecOverride?: number;
  /** Optional loop override from a validated action timeline. */
  loopOverride?: boolean;
  /** Optional cross-fade from a previous clip (`blendAlpha01` in [0..1]) */
  blendFromClip?: ZackMocapClipName;
  blendFromTimeSec?: number;
  blendAlpha01?: number;
  /** Permit airborne action clips; penetration is still corrected if a support point crosses the floor. */
  allowAirborne?: boolean;
  /** Override floor surface Y (defaults to pos[1]). */
  floorY?: number;
  /** Explicit support points for kneeling, crawling, hand-bracing or other non-standing poses. */
  groundContacts?: ZackGroundContact[];
  /** prevent-penetration never pulls an actor down; stick-support aligns authored planted contacts. */
  floorMode?: "prevent-penetration" | "stick-support";
  /** Additive head yaw/pitch/roll in radians */
  headYawRad?: number;
  headPitchRad?: number;
  headRollRad?: number;
  /** World-space point for natural head tracking (overrides headYaw/Pitch if provided) */
  lookAtWorld?: [number, number, number];
  /**
   * Additive forward torso bend in radians. Positive bends the Mixamo spine chain toward the
   * actor's local +Z forward direction by rotating about the actor's current right axis. The value is split across Spine/Spine1/Spine2 and is
   * re-applied after the sampled clip every frame, so evaluation remains deterministic.
   */
  spinePitchRad?: number;
  /** Deterministic additive breathing intensity (0..1), applied before contact IK. */
  breathIntensity?: number;
  /** Breath cycle duration in seconds; shorter values create a stressed recovery breath. */
  breathCycleSec?: number;
  /** Require the solved right-hand joint to reach its world target instead of silently clamping. */
  requireRightHandTargetReach?: boolean;
  /** Maximum accepted end-joint residual when requireRightHandTargetReach is true (default 0.01m). */
  maxRightHandTargetErrorM?: number;
  /** Facial expression preset */
  expression?: ZackFacialExpression;
  /** Drives jaw/mouth lip-sync visemes */
  isSpeaking?: boolean;
  /** Optional 2-bone analytical world-space hand IK. Targets refer to the hand joint pivot. */
  leftHandTargetWorld?: [number, number, number];
  rightHandTargetWorld?: [number, number, number];
  /** Blend contact from the sampled mocap hand pose to the target (0..1); default 1. */
  leftHandTargetWeight?: number;
  rightHandTargetWeight?: number;
  /** Optional world-space wrist orientation (x,y,z,w), applied after arm IK. */
  leftHandQuaternionWorld?: [number, number, number, number];
  rightHandQuaternionWorld?: [number, number, number, number];
  leftHandOrientationWeight?: number;
  rightHandOrientationWeight?: number;
  /** Optional 2-bone analytical world-space leg IK. Targets refer to the ankle/foot joint pivot. */
  leftFootTargetWorld?: [number, number, number];
  rightFootTargetWorld?: [number, number, number];
  /** Blend contact from the sampled mocap ankle pose to the target (0..1); default 1. */
  leftFootTargetWeight?: number;
  rightFootTargetWeight?: number;
  /** Optional authored per-frame facial morph/viseme weights; exact audited names only. */
  facialMorphWeights?: Record<string, number>;
}

export interface ZackCharacterCapsule {
  id: string;
  start: [number, number, number];
  end: [number, number, number];
  radiusM: number;
}

export interface ZackMocapActor {
  id: string;
  root: THREE.Group;
  heightScale: number;
  bones: Record<string, THREE.Bone>;
  morphMeshes: THREE.Mesh[];
  applyFrame: (input: ZackMocapFrameInput) => { minSurfaceY: number; floorCorrectionM: number; rightHandResidualM?: number };
  /** exact=true evaluates morphed/skinned vertices; use during QA, not as the default render hot path. */
  getWorldBounds: (exact?: boolean) => THREE.Box3;
  /** Authored anatomical capsule approximations for QA narrow-phase checks; not a medical body model. */
  getWorldCapsules: () => ZackCharacterCapsule[];
  /** Exact minimum world Y across skinned shoe/boot meshes; QA-only, null if no footwear mesh is named. */
  getWorldSoleMinY: () => number | null;
}

const glbSceneCache = new Map<string, Promise<THREE.Group>>();
const mocapPackCache = new Map<string, Promise<LoadedMocapPack>>();

export interface LoadedMocapPack {
  clips: Map<string, THREE.AnimationClip>;
  /** Skeleton-only source rig extracted from the bundled animation GLB (no source mesh required). */
  sourceSkeleton: THREE.Skeleton;
  sourceRoot: THREE.Group;
}

function createLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

export function loadCharacterGLB(url: string): Promise<THREE.Group> {
  const cached = glbSceneCache.get(url);
  if (cached) return cached;
  const p = new Promise<THREE.Group>((resolve, reject) => {
    createLoader().load(url, (gltf) => resolve(gltf.scene), undefined, reject);
  });
  glbSceneCache.set(url, p);
  return p;
}

/**
 * Loads the clips and the skeleton-only source rig from the bundled mocap GLB.
 * The pack has an animation skeleton but no skinned render mesh; Three.js SkeletonUtils
 * explicitly supports a Skeleton as the source for retargetClip().
 */
export function loadMocapPackWithRig(url: string): Promise<LoadedMocapPack> {
  const cached = mocapPackCache.get(url);
  if (cached) return cached;
  const p = new Promise<LoadedMocapPack>((resolve, reject) => {
    createLoader().load(
      url,
      (gltf) => {
        const sourceRoot = gltf.scene;
        sourceRoot.updateMatrixWorld(true);
        const sourceBones: THREE.Bone[] = [];
        sourceRoot.traverse((object) => {
          if ((object as THREE.Bone).isBone) {
            const bone = object as THREE.Bone;
            bone.name = bone.name.replace(/:/g, "");
            sourceBones.push(bone);
          }
        });
        const required = ["mixamorigHips", "mixamorigSpine", "mixamorigHead", "mixamorigLeftHand", "mixamorigRightHand"];
        const sourceNames = new Set(sourceBones.map((bone) => bone.name));
        const missing = required.filter((name) => !sourceNames.has(name));
        if (sourceBones.length < 20 || missing.length) {
          reject(new Error(`[MocapEngine] Source animation GLB did not expose a usable Mixamo Skeleton (${sourceBones.length} bones; missing: ${missing.join(", ") || "none"}).`));
          return;
        }
        const sourceSkeleton = new THREE.Skeleton(sourceBones);
        sourceSkeleton.calculateInverses();
        const clips = new Map<string, THREE.AnimationClip>();
        for (const rawClip of gltf.animations) {
          const clip = rawClip.clone();
          for (const track of clip.tracks) track.name = track.name.replace(/:/g, "");
          // Remove an isolated first-key quaternion pop in seamless loop clips (the inspected
          // Idle_Relaxed_Loop pack has a 103.8-degree v0->v1 outlier while v1 and v[-1] match).
          let hasFirstFrameBleed = false;
          for (const track of clip.tracks) {
            if (track.getValueSize() !== 4 || track.times.length < 4) continue;
            const v = track.values;
            const n = track.times.length;
            const q0 = new THREE.Quaternion(v[0], v[1], v[2], v[3]).normalize();
            const q1 = new THREE.Quaternion(v[4], v[5], v[6], v[7]).normalize();
            const qEnd = new THREE.Quaternion(v[(n - 1) * 4], v[(n - 1) * 4 + 1], v[(n - 1) * 4 + 2], v[(n - 1) * 4 + 3]).normalize();
            const d01 = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(q0.dot(q1)), -1, 1));
            const d1End = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(q1.dot(qEnd)), -1, 1));
            if (d01 > THREE.MathUtils.degToRad(25) && d1End < THREE.MathUtils.degToRad(5)) {
              hasFirstFrameBleed = true;
              break;
            }
          }
          if (hasFirstFrameBleed) {
            for (const track of clip.tracks) {
              const stride = track.getValueSize();
              if (track.times.length >= 2) {
                for (let i = 0; i < stride; i++) track.values[i] = track.values[stride + i];
              }
            }
          }
          clips.set(clip.name, clip);
        }
        resolve({ clips, sourceSkeleton, sourceRoot });
      },
      undefined,
      reject
    );
  });
  mocapPackCache.set(url, p);
  return p;
}

/** Backward-compatible clip-only loader. Use loadMocapPackWithRig() for retargeted clips. */
export async function loadMocapPack(url: string): Promise<Map<string, THREE.AnimationClip>> {
  return (await loadMocapPackWithRig(url)).clips;
}

export function createMocapActor(
  baseScene: THREE.Group,
  mocapClips: Map<string, THREE.AnimationClip>,
  spec: ZackCharacterSpec
): ZackMocapActor {
  const clone = SkeletonUtils.clone(baseScene) as THREE.Group;
  const root = new THREE.Group();
  root.name = `ZackActor_${spec.id}`;
  const heightScale = spec.heightScale ?? 1.0;
  clone.scale.setScalar(heightScale);
  root.add(clone);

  const bones: Record<string, THREE.Bone> = {};
  const morphMeshes: THREE.Mesh[] = [];
  let firstSkinnedMesh: THREE.SkinnedMesh | undefined;

  clone.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      const bone = obj as THREE.Bone;
      const cleanName = bone.name.replace(/:/g, "");
      bone.name = cleanName;
      bones[cleanName] = bone;
    }
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh && !firstSkinnedMesh) firstSkinnedMesh = mesh as THREE.SkinnedMesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) morphMeshes.push(mesh);
    }
  });

  // Material roles are resolved from BOTH mesh and material names (the bundled MPFB2 files
  // use Human.body / Human.male_worksuit01, not generic mesh names such as "base" or "shirt").
  applyCharacterAppearance(clone, {
    skinTintHex: spec.skinTintHex,
    hairTintHex: spec.hairColorHex,
    clothingTintHex: spec.shirtColorHex,
    pantsTintHex: spec.pantsColorHex,
    footwearTintHex: spec.shoeColorHex,
  });
  if (spec.applyPhysicalLookdev !== false) applyCharacterLookdev(clone, spec.characterLookdev);

  // Fail early if the bundled mocap pack is not bound to the required Mixamo hierarchy.
  const requiredBones = ["mixamorigHips", "mixamorigSpine", "mixamorigHead", "mixamorigLeftFoot", "mixamorigRightFoot", "mixamorigLeftHand", "mixamorigRightHand"];
  const missingRequired = requiredBones.filter((name) => !bones[name]);
  if (missingRequired.length) {
    throw new Error(`[MocapEngine] Character '${spec.id}' is missing required Mixamo bones: ${missingRequired.join(", ")}`);
  }

  // Measure calibrated sole-bottom locators directly from the actual shoe mesh vertices in each
  // foot/toe bone's rest local frame (capturing BOTH heel-bottom and toe-tip so foot pitch never
  // sinks the shoe sole past the 5 mm surface-contact tolerance).
  root.updateMatrixWorld(true);
  let restShoeMinY = 0;
  let foundShoe = false;
  const restLocalV = new THREE.Vector3();
  const restWorldV = new THREE.Vector3();
  const boneSoleOffsets: Record<string, Array<[number, number, number]>> = {
    mixamorigLeftFoot: [],
    mixamorigRightFoot: [],
    mixamorigLeftToeBase: [],
    mixamorigRightToeBase: [],
  };
  const restShoeVerts: THREE.Vector3[] = [];
  clone.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry && /(shoe|boot|sneaker)/i.test(mesh.name)) {
      const posAttr = mesh.geometry.getAttribute("position");
      if (posAttr) {
        for (let i = 0; i < posAttr.count; i++) {
          mesh.getVertexPosition(i, restLocalV);
          restWorldV.copy(restLocalV).applyMatrix4(mesh.matrixWorld);
          restShoeVerts.push(restWorldV.clone());
          restShoeMinY = foundShoe ? Math.min(restShoeMinY, restWorldV.y) : restWorldV.y;
          foundShoe = true;
        }
      }
    }
  });
  const tmpV = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const footRestY = bones.mixamorigLeftFoot ? (bones.mixamorigLeftFoot.getWorldPosition(tmpV), tmpV.y) : 0.08 * heightScale;
  const toeRestY = bones.mixamorigLeftToeBase ? (bones.mixamorigLeftToeBase.getWorldPosition(tmpV), tmpV.y) : 0.03 * heightScale;
  const footSoleClearance = Math.max(0.04 * heightScale, Math.min(0.16 * heightScale, footRestY - restShoeMinY));
  const toeSoleClearance = Math.max(0.015 * heightScale, Math.min(0.10 * heightScale, toeRestY - restShoeMinY));

  const addFootLocators = (side: "Left" | "Right") => {
    const footName = `mixamorig${side}Foot`;
    const toeName = `mixamorig${side}ToeBase`;
    const footBone = bones[footName];
    const toeBone = bones[toeName];
    if (!footBone) return;
    const fPos = new THREE.Vector3();
    const fInv = footBone.matrixWorld.clone().invert();
    footBone.getWorldPosition(fPos);
    // Select shoe vertices belonging to this side (nearest to this foot bone horizontally) and near the sole bottom
    const soleBandY = restShoeMinY + 0.018 * heightScale;
    const sideSoleVerts = restShoeVerts.filter(
      (v) => v.y <= soleBandY && Math.hypot(v.x - fPos.x, v.z - fPos.z) < 0.28 * heightScale && (side === "Left" ? v.x >= -0.01 : v.x <= 0.01)
    );
    if (sideSoleVerts.length > 0) {
      let minZVert = sideSoleVerts[0];
      let maxZVert = sideSoleVerts[0];
      let minYVert = sideSoleVerts[0];
      for (const v of sideSoleVerts) {
        if (v.z < minZVert.z) minZVert = v;
        if (v.z > maxZVert.z) maxZVert = v;
        if (v.y < minYVert.y) minYVert = v;
      }
      // Heel & mid-sole bound to Foot bone; front toe-sole bound to ToeBase bone (or Foot if no ToeBase)
      const heelLocal = minZVert.clone().applyMatrix4(fInv);
      const midLocal = minYVert.clone().applyMatrix4(fInv);
      boneSoleOffsets[footName].push([heelLocal.x, heelLocal.y, heelLocal.z], [midLocal.x, midLocal.y, midLocal.z]);
      if (toeBone) {
        const tInv = toeBone.matrixWorld.clone().invert();
        const toeLocal = maxZVert.clone().applyMatrix4(tInv);
        boneSoleOffsets[toeName].push([toeLocal.x, toeLocal.y, toeLocal.z]);
      } else {
        const toeOnFoot = maxZVert.clone().applyMatrix4(fInv);
        boneSoleOffsets[footName].push([toeOnFoot.x, toeOnFoot.y, toeOnFoot.z]);
      }
    } else {
      footBone.getWorldQuaternion(tmpQ);
      const localDown = new THREE.Vector3(0, -footSoleClearance, 0).applyQuaternion(tmpQ.clone().invert());
      boneSoleOffsets[footName].push([localDown.x, localDown.y, localDown.z]);
    }
  };
  addFootLocators("Left");
  addFootLocators("Right");
  const defaultSoleContacts: ZackGroundContact[] = [];
  for (const [boneName, offsets] of Object.entries(boneSoleOffsets)) {
    for (const localOffset of offsets) defaultSoleContacts.push({ bone: boneName, localOffset });
  }
  const kneeClearance = 0.065 * heightScale;

  // Mount upright bone attachments if provided
  function mountUpright(boneName: string, child?: THREE.Object3D) {
    const b = bones[boneName];
    if (!b || !child) return;
    const wrapper = new THREE.Group();
    const wq = new THREE.Quaternion();
    b.getWorldQuaternion(wq);
    wrapper.quaternion.copy(wq).invert();
    wrapper.add(child);
    b.add(wrapper);
  }
  mountUpright("mixamorigHead", spec.headAttachment);
  mountUpright("mixamorigRightHand", spec.rightHandAttachment);
  mountUpright("mixamorigLeftHand", spec.leftHandAttachment);

  // Prepare actor-local clips. When a source skeleton is supplied, use SkeletonUtils' real
  // retargetClip path instead of assuming same-named bones have identical bind axes. Retarget
  // against a temporary clone so baking the clips cannot leave the live actor in a sampled pose.
  if (spec.mocapSourceSkeleton && !firstSkinnedMesh) {
    throw new Error(`[MocapEngine] Character '${spec.id}' requested retargeting but contains no SkinnedMesh target.`);
  }
  let retargetTargetMesh: THREE.SkinnedMesh | undefined;
  if (spec.mocapSourceSkeleton) {
    const retargetTemplate = SkeletonUtils.clone(clone) as THREE.Group;
    retargetTemplate.updateMatrixWorld(true);
    retargetTemplate.traverse((object) => {
      if (!retargetTargetMesh && (object as THREE.SkinnedMesh).isSkinnedMesh) retargetTargetMesh = object as THREE.SkinnedMesh;
    });
    if (!retargetTargetMesh) throw new Error(`[MocapEngine] Could not create a temporary retarget target for '${spec.id}'.`);
  }
  const actorClips = new Map<string, THREE.AnimationClip>();
  for (const [name, sourceClip] of mocapClips.entries()) {
    let clip = sourceClip.clone();
    for (const track of clip.tracks) track.name = track.name.replace(/:/g, "");
    if (spec.mocapSourceSkeleton && retargetTargetMesh) {
      try {
        clip = SkeletonUtils.retargetClip(retargetTargetMesh, spec.mocapSourceSkeleton, clip, {
          hip: "mixamorigHips",
          fps: 30,
          preserveBoneMatrix: true,
          useFirstFramePosition: false,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`[MocapEngine] Failed to retarget '${name}' onto '${spec.id}': ${message}`);
      }
    }
    // Horizontal Hips root translation is removed from locomotion clips because world travel
    // is authored separately; this prevents double root motion while preserving pelvis bob.
    for (const track of clip.tracks) {
      track.name = track.name.replace(/:/g, "");
      const metrics = MOCAP_CLIP_METRICS[name as ZackMocapClipName];
      if (metrics?.strideMetersPerCycle && metrics.strideMetersPerCycle > 0 && /mixamorigHips\.position$/.test(track.name)) {
        const values = track.values as Float32Array;
        const stride = track.getValueSize();
        if (stride === 3 && values.length >= 3) {
          const baseX = values[0];
          const baseZ = values[2];
          for (let i = 0; i < values.length; i += 3) {
            values[i] = baseX;
            values[i + 2] = baseZ;
          }
        }
      }
    }
    actorClips.set(name, clip);
  }

  const mixer = new THREE.AnimationMixer(clone);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const [name, clip] of actorClips.entries()) {
    const action = mixer.clipAction(clip);
    action.enabled = true;
    actions.set(name, action);
  }

  // Generic analytical two-bone IK. It layers on top of a sampled mocap pose and preserves
  // measured segment lengths. Targets are joint pivots (hand or ankle), not arbitrary mesh points.
  // Use only during explicit contact windows; continuous IK on every frame can over-constrain acting.
  function solveTwoBoneIK(
    upperName: string,
    lowerName: string,
    endName: string,
    targetWorldArr: [number, number, number],
    poleLocal: [number, number, number],
    targetWeight = 1,
  ): number | undefined {
    const upper = bones[upperName];
    const lower = bones[lowerName];
    const end = bones[endName];
    if (!upper || !lower || !end) return undefined;

    root.updateMatrixWorld(true);
    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const pC = new THREE.Vector3();
    upper.getWorldPosition(pA);
    lower.getWorldPosition(pB);
    end.getWorldPosition(pC);

    const L1 = pA.distanceTo(pB);
    const L2 = pB.distanceTo(pC);
    if (L1 < 0.05 || L2 < 0.05) return undefined;

    const requestedTarget = new THREE.Vector3(...targetWorldArr);
    const target = pC.clone().lerp(requestedTarget, THREE.MathUtils.clamp(targetWeight, 0, 1));
    const toTarget = target.clone().sub(pA);
    const targetDistance = toTarget.length();
    if (targetDistance < 1e-5) return 0;
    const reachableDistance = THREE.MathUtils.clamp(targetDistance, 0.06, L1 + L2 - 0.008);
    const targetDirection = toTarget.multiplyScalar(1 / targetDistance);
    const reachableTarget = pA.clone().addScaledVector(targetDirection, reachableDistance);

    const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
    const poleWorld = new THREE.Vector3(...poleLocal).applyQuaternion(rootQ).normalize();
    const bendNormal = poleWorld.clone().addScaledVector(targetDirection, -poleWorld.dot(targetDirection));
    if (bendNormal.lengthSq() < 1e-5) {
      bendNormal.set(0, 0, 1).applyQuaternion(rootQ);
      bendNormal.addScaledVector(targetDirection, -bendNormal.dot(targetDirection));
    }
    if (bendNormal.lengthSq() < 1e-5) bendNormal.set(0, 1, 0);
    bendNormal.normalize();

    const cosA = THREE.MathUtils.clamp(
      (L1 * L1 + reachableDistance * reachableDistance - L2 * L2) / (2 * L1 * reachableDistance),
      -1,
      1,
    );
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const desiredUpperDirection = targetDirection.clone().multiplyScalar(cosA).addScaledVector(bendNormal, sinA).normalize();
    const desiredJoint = pA.clone().addScaledVector(desiredUpperDirection, L1);
    const desiredLowerDirection = reachableTarget.clone().sub(desiredJoint).normalize();

    const aimBone = (bone: THREE.Bone, childBone: THREE.Bone, desiredDirectionWorld: THREE.Vector3) => {
      bone.updateWorldMatrix(true, false);
      const bonePosition = new THREE.Vector3();
      const childPosition = new THREE.Vector3();
      bone.getWorldPosition(bonePosition);
      childBone.getWorldPosition(childPosition);
      const currentDirection = childPosition.sub(bonePosition).normalize();
      if (currentDirection.lengthSq() < 1e-6) return;
      const worldDelta = new THREE.Quaternion().setFromUnitVectors(currentDirection, desiredDirectionWorld);
      const parentWorldQ = new THREE.Quaternion();
      if (bone.parent) bone.parent.getWorldQuaternion(parentWorldQ);
      const boneWorldQ = bone.getWorldQuaternion(new THREE.Quaternion());
      const desiredWorldQ = worldDelta.multiply(boneWorldQ);
      bone.quaternion.copy(parentWorldQ.invert().multiply(desiredWorldQ)).normalize();
      bone.updateMatrixWorld(true);
    };

    aimBone(upper, lower, desiredUpperDirection);
    aimBone(lower, end, desiredLowerDirection);
    root.updateMatrixWorld(true);
    const achieved = new THREE.Vector3();
    end.getWorldPosition(achieved);
    return achieved.distanceTo(target);
  }

  function solveArmIK(side: "Left" | "Right", targetWorld: [number, number, number], weight = 1): number | undefined {
    return solveTwoBoneIK(
      `mixamorig${side}Arm`,
      `mixamorig${side}ForeArm`,
      `mixamorig${side}Hand`,
      targetWorld,
      [side === "Left" ? 0.55 : -0.55, -0.78, -0.25],
      weight,
    );
  }

  function solveLegIK(side: "Left" | "Right", targetWorld: [number, number, number], weight = 1) {
    // Knees bend posterior to the forward (+Z) character axis. The side offset avoids a perfectly
    // planar solution when the leg is nearly extended and the contact target is close to the hip.
    solveTwoBoneIK(
      `mixamorig${side}UpLeg`,
      `mixamorig${side}Leg`,
      `mixamorig${side}Foot`,
      targetWorld,
      [side === "Left" ? -0.10 : 0.10, -0.12, -0.95],
      weight,
    );
  }

  // Facial choreography driving all 21 MPFB2 ARKit morph targets
  function setMorph(name: string, val: number) {
    const v = THREE.MathUtils.clamp(val, 0, 1);
    for (const m of morphMeshes) {
      const idx = m.morphTargetDictionary?.[name];
      if (idx !== undefined && m.morphTargetInfluences) {
        m.morphTargetInfluences[idx] = v;
      }
    }
  }

  function applyFacialActing(
    expr: ZackFacialExpression,
    frame: number,
    isSpeaking: boolean,
    authoredMorphWeights?: Record<string, number>,
  ) {
    for (const m of morphMeshes) {
      if (m.morphTargetInfluences) m.morphTargetInfluences.fill(0);
    }
    const blinkCycle = (frame + 23) % 98;
    const blink =
      expr === "unconscious"
        ? 1.0
        : blinkCycle < 3
          ? blinkCycle / 3
          : blinkCycle < 6
            ? 1 - (blinkCycle - 3) / 3
            : 0;
    setMorph("eyeBlinkLeft", blink);
    setMorph("eyeBlinkRight", blink);

    if (expr === "focused") {
      setMorph("browDownLeft", 0.36);
      setMorph("browDownRight", 0.36);
      setMorph("eyeSquintLeft", 0.28);
      setMorph("eyeSquintRight", 0.28);
      setMorph("mouthPressLeft", 0.25);
      setMorph("mouthPressRight", 0.25);
    } else if (expr === "curious") {
      setMorph("browInnerUp", 0.55);
      setMorph("browOuterUpLeft", 0.35);
      setMorph("browOuterUpRight", 0.35);
      setMorph("eyeWideLeft", 0.32);
      setMorph("eyeWideRight", 0.32);
    } else if (expr === "suspicious_glance") {
      setMorph("browDownLeft", 0.52);
      setMorph("browDownRight", 0.38);
      setMorph("eyeSquintLeft", 0.45);
      setMorph("eyeSquintRight", 0.45);
      setMorph("mouthPressLeft", 0.35);
      setMorph("mouthPressRight", 0.35);
    } else if (expr === "smug") {
      setMorph("mouthSmileLeft", 0.55);
      setMorph("mouthSmileRight", 0.32);
      setMorph("browOuterUpLeft", 0.35);
      setMorph("eyeSquintLeft", 0.22);
    } else if (expr === "shocked") {
      setMorph("eyeWideLeft", 0.85);
      setMorph("eyeWideRight", 0.85);
      setMorph("browInnerUp", 0.85);
      setMorph("browOuterUpLeft", 0.72);
      setMorph("browOuterUpRight", 0.72);
      setMorph("jawOpen", 0.52);
      setMorph("mouthFunnel", 0.32);
    } else if (expr === "stern") {
      setMorph("browDownLeft", 0.72);
      setMorph("browDownRight", 0.72);
      setMorph("mouthFrownLeft", 0.45);
      setMorph("mouthFrownRight", 0.45);
      setMorph("noseSneerLeft", 0.22);
      setMorph("noseSneerRight", 0.22);
    } else if (expr === "pain_wince") {
      setMorph("eyeSquintLeft", 0.78);
      setMorph("eyeSquintRight", 0.78);
      setMorph("browDownLeft", 0.65);
      setMorph("browDownRight", 0.65);
      setMorph("browInnerUp", 0.55);
      setMorph("noseSneerLeft", 0.55);
      setMorph("noseSneerRight", 0.55);
      setMorph("mouthFrownLeft", 0.58);
      setMorph("mouthFrownRight", 0.58);
      setMorph("jawOpen", 0.28);
    } else if (expr === "hypoxic_gasp") {
      // This is a static acting baseline, not a procedural breathing loop. Breath/gasp timing
      // is supplied by the owning action's frame-authored facialMorphTrack.
      setMorph("eyeWideLeft", 0.52);
      setMorph("eyeWideRight", 0.52);
      setMorph("browInnerUp", 0.78);
      setMorph("jawOpen", 0.22);
      setMorph("mouthFrownLeft", 0.52);
      setMorph("mouthFrownRight", 0.52);
      setMorph("mouthFunnel", 0.12);
    } else if (expr === "unconscious") {
      setMorph("eyeBlinkLeft", 1.0);
      setMorph("eyeBlinkRight", 1.0);
      setMorph("jawOpen", 0.14);
      setMorph("mouthFrownLeft", 0.22);
      setMorph("mouthFrownRight", 0.22);
    }

    if (isSpeaking && !authoredMorphWeights && !reportedMissingMorphs.has("NO_AUTHORED_VISEMES")) {
      // No random sine-wave mouth movement: that reads as puppet animation and is not lip sync.
      // The action should provide an authored viseme track sampled at the current Remotion frame.
      reportedMissingMorphs.add("NO_AUTHORED_VISEMES");
      console.warn("[MocapEngine] isSpeaking=true without an authored facialMorphWeights track; mouth animation was intentionally left neutral.");
    }

    if (authoredMorphWeights) {
      const missing = applyCharacterMorphWeights(clone, authoredMorphWeights);
      if (missing.length && !reportedMissingMorphs.has(missing.join("|"))) {
        reportedMissingMorphs.add(missing.join("|"));
        console.warn(`[MocapEngine] Unsupported authored facial morph(s) ignored: ${missing.join(", ")}`);
      }
    }
  }

  let lastMinSurfaceY = 0;

  /**
   * Selected-support-point floor correction after mocap and optional IK.
   * `prevent-penetration` only lifts selected authored support points when they are below the
   * floor; `stick-support` aligns them exactly and may move the actor either direction. This is
   * not a full skinned-mesh collision solver. Exact mesh checks remain a separate QA operation.
   */
  const reportedMissingMorphs = new Set<string>();

  function enforceFloorContact(
    floorY: number,
    allowAirborne: boolean,
    customContacts?: ZackGroundContact[],
    floorMode: "prevent-penetration" | "stick-support" = "prevent-penetration",
  ): { minSurfaceY: number; floorCorrectionM: number } {
    root.updateMatrixWorld(true);
    const contacts: ZackGroundContact[] = customContacts?.length ? customContacts : defaultSoleContacts;

    let minSurfaceY = Infinity;
    const exactSoleY = !customContacts?.length && floorMode === "stick-support" ? getWorldSoleMinY() : null;
    if (exactSoleY !== null && Number.isFinite(exactSoleY)) {
      // Exact deformed footwear surface contact: prevents any bone-proxy mismatch when feet pitch/roll.
      minSurfaceY = exactSoleY;
    } else {
      const worldPos = new THREE.Vector3();
      for (const contact of contacts) {
        const bone = bones[contact.bone.replace(/:/g, "")];
        if (!bone) continue;
        worldPos.set(...(contact.localOffset ?? [0, 0, 0])).applyMatrix4(bone.matrixWorld);
        minSurfaceY = Math.min(minSurfaceY, worldPos.y);
      }
    }

    if (!Number.isFinite(minSurfaceY)) {
      return { minSurfaceY: floorY, floorCorrectionM: 0 };
    }

    // Only selected support points participate. Hips, chest and head are NOT floor probes:
    // using body landmarks as contact points lifts crouching/lying actors into the air.
    // A negative support offset means penetration: lift the root by a positive amount.
    // Never use Math.min here; it would suppress the very correction needed to lift a sunk pose.
    let correction = allowAirborne ? 0 : Math.max(0, floorY - minSurfaceY);
    if (!allowAirborne && floorMode === "stick-support") correction = floorY - minSurfaceY;
    if (Math.abs(correction) > 1e-4) {
      root.position.y += correction;
      root.updateMatrixWorld(true);
      minSurfaceY += correction;
    }
    lastMinSurfaceY = minSurfaceY;
    return { minSurfaceY, floorCorrectionM: correction };
  }

  function applySpinePitch(pitchRad: number): void {
    if (!Number.isFinite(pitchRad)) throw new Error("[MocapEngine] spinePitchRad must be finite.");
    const pitch = THREE.MathUtils.clamp(pitchRad, -0.55, 0.55);
    const distribution: Array<[string, number]> = [
      ["mixamorigSpine", 0.28],
      ["mixamorigSpine1", 0.34],
      ["mixamorigSpine2", 0.38],
    ];
    root.updateMatrixWorld(true);
    const actorRightWorld = new THREE.Vector3(1, 0, 0).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())).normalize();
    for (const [name, weight] of distribution) {
      const bone = bones[name];
      if (!bone || !bone.parent) continue;
      bone.updateWorldMatrix(true, false);
      const parentWorldQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
      const currentWorldQ = bone.getWorldQuaternion(new THREE.Quaternion());
      const deltaWorldQ = new THREE.Quaternion().setFromAxisAngle(actorRightWorld, pitch * weight);
      const desiredWorldQ = deltaWorldQ.multiply(currentWorldQ);
      bone.quaternion.copy(parentWorldQ.invert().multiply(desiredWorldQ)).normalize();
      bone.updateMatrixWorld(true);
    }
  }

  function applyHandOrientation(side: "Left" | "Right", worldQuaternion: [number, number, number, number] | undefined, weight = 1) {
    if (!worldQuaternion) return;
    const hand = bones[`mixamorig${side}Hand`];
    if (!hand || !hand.parent) return;
    root.updateMatrixWorld(true);
    const parentWorldQ = hand.parent.getWorldQuaternion(new THREE.Quaternion());
    const desiredLocalQ = parentWorldQ.invert().multiply(new THREE.Quaternion(...worldQuaternion)).normalize();
    hand.quaternion.slerp(desiredLocalQ, THREE.MathUtils.clamp(weight, 0, 1));
    hand.updateMatrixWorld(true);
  }

  function applyFrame(input: ZackMocapFrameInput): { minSurfaceY: number; floorCorrectionM: number; rightHandResidualM?: number } {
    const fps = input.fps ?? 30;
    const floorY = input.floorY ?? input.pos[1];
    root.position.set(input.pos[0], floorY, input.pos[2]);
    root.rotation.set(0, input.yawRad, 0);

    // 1. Reset all actions cleanly before deterministic evaluation
    for (const act of actions.values()) {
      act.stop();
      act.setEffectiveWeight(0);
    }

    const activeClipName = actions.has(input.clip) ? input.clip : "Idle_Loop";
    const primaryAction = actions.get(activeClipName);
    if (primaryAction) {
      const clipObj = primaryAction.getClip();
      const metrics = MOCAP_CLIP_METRICS[activeClipName as ZackMocapClipName] ?? { strideMetersPerCycle: 0, loop: true };
      const dur = Math.max(0.033, clipObj.duration);
      const isLoop = input.loopOverride ?? metrics.loop;

      let clipTimeSec: number;
      if (input.clipTimeSecOverride !== undefined) {
        clipTimeSec = THREE.MathUtils.clamp(input.clipTimeSecOverride, 0, dur - 0.001);
      } else if (metrics.strideMetersPerCycle > 0 && input.distanceTraveledM !== undefined) {
        // STRIDE-LOCKED ROOT MOTION: cycle phase is strictly locked to meters traveled!
        const effectiveStride = metrics.strideMetersPerCycle * heightScale;
        const cycles = Math.max(0, input.distanceTraveledM) / effectiveStride;
        clipTimeSec = (cycles % 1) * dur;
      } else {
        const localSec = Math.max(0, (input.frame - (input.clipStartFrame ?? 0)) / fps) * (input.speed ?? 1.0);
        clipTimeSec = isLoop ? localSec % dur : Math.min(dur - 0.001, localSec);
      }

      const blendAlpha = input.blendFromClip !== undefined ? THREE.MathUtils.clamp(input.blendAlpha01 ?? 1, 0, 1) : 1;

      primaryAction.reset();
      primaryAction.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      primaryAction.clampWhenFinished = true;
      primaryAction.setEffectiveWeight(blendAlpha);
      primaryAction.time = clipTimeSec;
      primaryAction.play();

      if (input.blendFromClip && blendAlpha < 0.999) {
        const prevAction = actions.get(input.blendFromClip);
        if (prevAction) {
          const pDur = Math.max(0.033, prevAction.getClip().duration);
          const previousMetrics = MOCAP_CLIP_METRICS[input.blendFromClip] ?? { strideMetersPerCycle: 0, loop: true };
          prevAction.reset();
          prevAction.setLoop(previousMetrics.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
          prevAction.clampWhenFinished = true;
          prevAction.setEffectiveWeight(1 - blendAlpha);
          prevAction.time = THREE.MathUtils.clamp(input.blendFromTimeSec ?? 0, 0, pDur - 0.001);
          prevAction.play();
        }
      }

      // Deterministic zero-delta update applies the explicitly assigned clip-local time.
      mixer.update(0);
    }

    // 2. Additive torso bend after mocap sampling and before arm IK. This moves the shoulder
    // girdle toward the work surface while preserving deterministic absolute-frame evaluation.
    // 2. Deterministic secondary breathing prevents long holds from becoming frozen statues.
    // It is intentionally subtle, additive and evaluated from absolute frame time (no accumulated state).
    const breathIntensity = THREE.MathUtils.clamp(input.breathIntensity ?? 0, 0, 1);
    const breathCycleSec = Math.max(1.2, input.breathCycleSec ?? 3.4);
    const actorBreathPhase = spec.id === "shop_mentor" ? 1.37 : 0.28;
    const breathWave = Math.sin((input.frame / fps) * (Math.PI * 2 / breathCycleSec) + actorBreathPhase);
    const breathPitchRad = THREE.MathUtils.degToRad(0.52) * breathIntensity * breathWave;
    const combinedSpinePitch = (input.spinePitchRad ?? 0) + breathPitchRad;
    if (Math.abs(combinedSpinePitch) > 1e-5) applySpinePitch(combinedSpinePitch);

    // A very small shoulder lift follows the inhale. Arm IK runs afterwards and preserves hand contact.
    if (breathIntensity > 0.001) {
      const shoulderDelta = THREE.MathUtils.degToRad(0.22) * breathIntensity * breathWave;
      for (const [side, sign] of [["Left", 1], ["Right", -1]] as const) {
        const shoulder = bones[`mixamorig${side}Shoulder`];
        if (!shoulder) continue;
        shoulder.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), shoulderDelta * sign));
        shoulder.updateMatrixWorld(true);
      }
    }

    // 3. Additive head lookAt or explicit yaw/pitch/roll (exact world-space quaternion delta!)
    let hYaw = input.headYawRad ?? 0;
    let hPitch = input.headPitchRad ?? 0;
    const hRoll = input.headRollRad ?? 0;
    if (input.lookAtWorld && bones.mixamorigHead) {
      root.updateMatrixWorld(true);
      const headW = new THREE.Vector3();
      bones.mixamorigHead.getWorldPosition(headW);
      const toTarget = new THREE.Vector3(...input.lookAtWorld).sub(headW);
      const invRootQ = root.getWorldQuaternion(new THREE.Quaternion()).invert();
      toTarget.applyQuaternion(invRootQ);
      if (toTarget.lengthSq() > 0.04) {
        hYaw = THREE.MathUtils.clamp(Math.atan2(toTarget.x, toTarget.z), -0.58, 0.58);
        const horiz = Math.sqrt(toTarget.x * toTarget.x + toTarget.z * toTarget.z);
        hPitch = THREE.MathUtils.clamp(-Math.atan2(toTarget.y, Math.max(0.15, horiz)), -0.28, 0.28);
      }
    }

    if (Math.abs(hYaw) > 1e-4 || Math.abs(hPitch) > 1e-4 || Math.abs(hRoll) > 1e-4) {
      const applyHeadAdditive = (bName: string, weight: number) => {
        const b = bones[bName];
        if (!b || !b.parent) return;
        root.updateMatrixWorld(true);
        const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
        const parentQ = b.parent.getWorldQuaternion(new THREE.Quaternion());
        const currWorldQ = b.getWorldQuaternion(new THREE.Quaternion());
        // Rotate around character's UP (yaw), RIGHT (pitch), FWD (roll) axes cleanly in world space!
        const cUp = new THREE.Vector3(0, 1, 0).applyQuaternion(rootQ);
        const cRight = new THREE.Vector3(1, 0, 0).applyQuaternion(rootQ);
        const cFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(rootQ);
        const qYaw = new THREE.Quaternion().setFromAxisAngle(cUp, hYaw * weight);
        const qPitch = new THREE.Quaternion().setFromAxisAngle(cRight, hPitch * weight);
        const qRoll = new THREE.Quaternion().setFromAxisAngle(cFwd, hRoll * weight);
        const deltaWorldQ = qYaw.multiply(qPitch).multiply(qRoll);
        const newWorldQ = deltaWorldQ.multiply(currWorldQ);
        b.quaternion.copy(parentQ.invert().multiply(newWorldQ)).normalize();
      };
      applyHeadAdditive("mixamorigNeck", 0.35);
      applyHeadAdditive("mixamorigHead", 0.65);
    }

    // 4. Solve leg targets, then ground the support points BEFORE arm IK. Applying a root-Y
    // correction after arm IK shifts the solved wrist and breaks world-space hand/tool contact.
    if (input.leftFootTargetWorld) solveLegIK("Left", input.leftFootTargetWorld, input.leftFootTargetWeight ?? 1);
    if (input.rightFootTargetWorld) solveLegIK("Right", input.rightFootTargetWorld, input.rightFootTargetWeight ?? 1);
    const floorRes = enforceFloorContact(floorY, input.allowAirborne ?? false, input.groundContacts, input.floorMode ?? "prevent-penetration");
    if (input.leftHandTargetWorld) solveArmIK("Left", input.leftHandTargetWorld, input.leftHandTargetWeight ?? 1);
    let rightHandResidualM: number | undefined;
    if (input.rightHandTargetWorld) {
      rightHandResidualM = solveArmIK("Right", input.rightHandTargetWorld, input.rightHandTargetWeight ?? 1);
      if (input.requireRightHandTargetReach) {
        const limit = input.maxRightHandTargetErrorM ?? 0.01;
        if (rightHandResidualM === undefined || rightHandResidualM > limit) {
          throw new Error(`[MocapEngine] Right-hand IK target unreachable at frame ${input.frame}: residual=${rightHandResidualM === undefined ? "missing" : rightHandResidualM.toFixed(4)}m, limit=${limit.toFixed(4)}m. Move the actor/target or improve torso reach; do not silently clamp.`);
        }
      }
    }
    applyHandOrientation("Left", input.leftHandQuaternionWorld, input.leftHandOrientationWeight ?? 1);
    applyHandOrientation("Right", input.rightHandQuaternionWorld, input.rightHandOrientationWeight ?? 1);

    // 5. Facial expression choreography plus optional authored viseme/morph curves
    applyFacialActing(input.expression ?? "neutral", input.frame, input.isSpeaking ?? false, input.facialMorphWeights);

    // 6. Return floor and hand residual telemetry for render-time QA.
    return { ...floorRes, rightHandResidualM };
  }

  function getWorldBounds(exact = false): THREE.Box3 {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    if (exact) {
      // QA-only path: evaluate actual morph + skin deformations, then transform vertices to world.
      // Three.js Mesh.getVertexPosition() accounts for both morph targets and skinning.
      const localVertex = new THREE.Vector3();
      clone.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        const position = mesh.geometry.getAttribute("position");
        if (!position) return;
        for (let i = 0; i < position.count; i++) {
          mesh.getVertexPosition(i, localVertex);
          box.expandByPoint(localVertex.applyMatrix4(mesh.matrixWorld));
        }
      });
      return box;
    }

    // Fast conservative skeletal bounds for normal rendering. Exact deformed bounds are available
    // above for contact sheets, action peaks and the blocking geometry QA pass.
    const keyBones = [
      "mixamorigHips", "mixamorigHead", "mixamorigSpine2",
      "mixamorigLeftFoot", "mixamorigRightFoot",
      "mixamorigLeftHand", "mixamorigRightHand",
    ];
    for (const boneName of keyBones) {
      const bone = bones[boneName];
      if (!bone) continue;
      bone.getWorldPosition(tmpV);
      box.expandByPoint(tmpV);
    }
    if (!box.isEmpty()) {
      box.min.x -= 0.22 * heightScale;
      box.max.x += 0.22 * heightScale;
      box.min.z -= 0.22 * heightScale;
      box.max.z += 0.22 * heightScale;
      box.min.y = Math.min(box.min.y, lastMinSurfaceY);
      box.max.y += 0.12 * heightScale;
    }
    return box;
  }


  /**
   * Evaluate the actual deformed vertices of named shoe/boot meshes and return their world-space
   * minimum Y. This is intentionally a diagnostic path, not called in the render hot loop.
   * Bone-offset floor probes can pass while a skinned shoe sole still visibly penetrates.
   */
  function getWorldSoleMinY(): number | null {
    root.updateMatrixWorld(true);
    let minY = Infinity;
    let foundFootwear = false;
    const localVertex = new THREE.Vector3();
    const worldVertex = new THREE.Vector3();
    clone.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry || !/(shoe|boot|sneaker)/i.test(mesh.name)) return;
      const position = mesh.geometry.getAttribute("position");
      if (!position) return;
      foundFootwear = true;
      for (let i = 0; i < position.count; i++) {
        mesh.getVertexPosition(i, localVertex);
        worldVertex.copy(localVertex).applyMatrix4(mesh.matrixWorld);
        minY = Math.min(minY, worldVertex.y);
      }
    });
    return foundFootwear && Number.isFinite(minY) ? minY : null;
  }

  function getWorldCapsules(): ZackCharacterCapsule[] {
    root.updateMatrixWorld(true);
    const pairs: Array<[string, string, number]> = [
      ["mixamorigHips", "mixamorigSpine2", 0.145],
      ["mixamorigSpine2", "mixamorigHead", 0.125],
      ["mixamorigLeftArm", "mixamorigLeftForeArm", 0.075],
      ["mixamorigLeftForeArm", "mixamorigLeftHand", 0.058],
      ["mixamorigRightArm", "mixamorigRightForeArm", 0.075],
      ["mixamorigRightForeArm", "mixamorigRightHand", 0.058],
      ["mixamorigLeftHand", "mixamorigLeftHand", 0.060],
      ["mixamorigRightHand", "mixamorigRightHand", 0.060],
      ["mixamorigLeftUpLeg", "mixamorigLeftLeg", 0.105],
      ["mixamorigLeftLeg", "mixamorigLeftFoot", 0.072],
      ["mixamorigRightUpLeg", "mixamorigRightLeg", 0.105],
      ["mixamorigRightLeg", "mixamorigRightFoot", 0.072],
      ["mixamorigLeftFoot", "mixamorigLeftFoot", 0.075],
      ["mixamorigRightFoot", "mixamorigRightFoot", 0.075],
    ];
    const result: ZackCharacterCapsule[] = [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (const [fromName, toName, radius] of pairs) {
      const from = bones[fromName];
      const to = bones[toName];
      if (!from || !to) continue;
      from.getWorldPosition(a);
      to.getWorldPosition(b);
      result.push({ id: `${spec.id}:${fromName}->${toName}`, start: [a.x, a.y, a.z], end: [b.x, b.y, b.z], radiusM: radius * heightScale });
    }
    return result;
  }

  return { id: spec.id, root, heightScale, bones, morphMeshes, applyFrame, getWorldBounds, getWorldCapsules, getWorldSoleMinY };
}
