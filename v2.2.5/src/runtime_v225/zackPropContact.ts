import * as THREE from "three";

/** Deterministic prop/hand attachment and measurable grip-contact QA. */
export interface BoneGripPose {
  position: [number, number, number];
  quaternion?: [number, number, number, number];
  scale?: [number, number, number];
}

export interface GripContactAuditOptions {
  frame: number;
  handBone: THREE.Object3D;
  prop: THREE.Object3D;
  /** Contact point in hand-bone local coordinates (often a palm/grip locator child). */
  handAnchorLocal?: [number, number, number];
  /** Contact point in prop local coordinates (create a small GripAnchor object in authored assets). */
  propAnchorLocal?: [number, number, number];
  /** Optional local orientation corrections for the two contact anchors. */
  handAnchorQuaternion?: [number, number, number, number];
  propAnchorQuaternion?: [number, number, number, number];
  maxPositionErrorM?: number;
  maxAngularErrorRad?: number;
}

export interface GripContactAuditResult {
  frame: number;
  passed: boolean;
  positionErrorM: number;
  angularErrorRad: number;
  positionLimitM: number;
  angularLimitRad: number;
  handAnchorWorld: [number, number, number];
  propAnchorWorld: [number, number, number];
  detail: string;
}

function assertFiniteTuple(values: number[], length: number, label: string): void {
  if (values.length !== length || !values.every(Number.isFinite)) {
    throw new Error(`[PropContact] ${label} must contain exactly ${length} finite numbers.`);
  }
}

function assertGripPose(pose: BoneGripPose): void {
  assertFiniteTuple(pose.position, 3, "grip position");
  if (pose.quaternion) {
    assertFiniteTuple(pose.quaternion, 4, "grip quaternion");
    const q = new THREE.Quaternion(...pose.quaternion);
    if (q.lengthSq() < 1e-8) throw new Error("[PropContact] grip quaternion must be non-zero.");
  }
  if (pose.scale) assertFiniteTuple(pose.scale, 3, "grip scale");
}

function findNamedBone(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  let found: THREE.Object3D | undefined;
  root.traverse((object) => { if (!found && object.name.replace(/:/g, "") === name.replace(/:/g, "")) found = object; });
  return found;
}

/** Reparent a prop to a character bone and set a calibrated palm-relative grip transform. */
export function attachPropToBone(
  actorRoot: THREE.Object3D,
  prop: THREE.Object3D,
  boneName: string,
  gripPose: BoneGripPose,
): THREE.Object3D {
  assertGripPose(gripPose);
  const bone = findNamedBone(actorRoot, boneName);
  if (!bone) throw new Error(`[PropContact] Bone '${boneName}' was not found on actor '${actorRoot.name}'.`);
  bone.add(prop);
  prop.position.set(...gripPose.position);
  if (gripPose.quaternion) prop.quaternion.set(...gripPose.quaternion).normalize();
  else prop.quaternion.identity();
  prop.scale.set(...(gripPose.scale ?? [1, 1, 1]));
  prop.updateMatrix();
  prop.updateMatrixWorld(true);
  return bone;
}

export interface PropWorldPose {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale?: [number, number, number];
}

export interface PropAttachmentFrameInput {
  /** Absolute frame; function is safe when Remotion evaluates frames out of order. */
  frame: number;
  attachStartFrame: number;
  /** First absolute frame on which the prop is detached; the prior frame is the last held frame. */
  releaseFrame?: number;
  prop: THREE.Object3D;
  worldRoot: THREE.Object3D;
  actorRoot: THREE.Object3D;
  handBoneName: string;
  gripPose: BoneGripPose;
  /** Pure, frame-derived world pose used before pickup and after release. */
  detachedWorldPose: PropWorldPose;
}

/**
 * Deterministic pickup/hold/release evaluator. Unlike incremental attach/detach events, this
 * selects the correct parent and transform from the absolute frame, so out-of-order frame renders
 * cannot inherit a transform from a previously evaluated frame.
 */
export function evaluatePropAttachmentFrame(input: PropAttachmentFrameInput): "held" | "detached" {
  if (!Number.isInteger(input.frame) || !Number.isInteger(input.attachStartFrame) ||
      (input.releaseFrame !== undefined && (!Number.isInteger(input.releaseFrame) || input.releaseFrame <= input.attachStartFrame))) {
    throw new Error("[PropContact] Frame and pickup/release window must be valid absolute integer frames.");
  }
  assertGripPose(input.gripPose);
  assertFiniteTuple(input.detachedWorldPose.position, 3, "detached world position");
  assertFiniteTuple(input.detachedWorldPose.quaternion, 4, "detached world quaternion");
  if (new THREE.Quaternion(...input.detachedWorldPose.quaternion).lengthSq() < 1e-8) {
    throw new Error("[PropContact] detached world quaternion must be non-zero.");
  }
  if (input.detachedWorldPose.scale) assertFiniteTuple(input.detachedWorldPose.scale, 3, "detached world scale");
  const releaseFrame = input.releaseFrame ?? Number.POSITIVE_INFINITY;
  const held = input.frame >= input.attachStartFrame && input.frame < releaseFrame;
  if (held) {
    const bone = findNamedBone(input.actorRoot, input.handBoneName);
    if (!bone) throw new Error(`[PropContact] Bone '${input.handBoneName}' was not found on actor '${input.actorRoot.name}'.`);
    if (input.prop.parent !== bone) bone.add(input.prop);
    input.prop.position.set(...input.gripPose.position);
    if (input.gripPose.quaternion) input.prop.quaternion.set(...input.gripPose.quaternion).normalize();
    else input.prop.quaternion.identity();
    input.prop.scale.set(...(input.gripPose.scale ?? [1, 1, 1]));
    input.prop.updateMatrix();
    input.prop.updateMatrixWorld(true);
    return "held";
  }
  if (input.prop.parent !== input.worldRoot) input.worldRoot.add(input.prop);
  input.worldRoot.updateWorldMatrix(true, false);
  const worldMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...input.detachedWorldPose.position),
    new THREE.Quaternion(...input.detachedWorldPose.quaternion).normalize(),
    new THREE.Vector3(...(input.detachedWorldPose.scale ?? [1, 1, 1])),
  );
  const localMatrix = input.worldRoot.matrixWorld.clone().invert().multiply(worldMatrix);
  localMatrix.decompose(input.prop.position, input.prop.quaternion, input.prop.scale);
  input.prop.updateMatrix();
  input.prop.updateMatrixWorld(true);
  return "detached";
}

/** Reparent an attached prop while preserving its exact world transform (e.g. at release). */
export function reparentPreservingWorldTransform(prop: THREE.Object3D, newParent: THREE.Object3D): void {
  prop.updateWorldMatrix(true, false);
  newParent.updateWorldMatrix(true, false);
  const worldMatrix = prop.matrixWorld.clone();
  newParent.add(prop);
  const localMatrix = newParent.matrixWorld.clone().invert().multiply(worldMatrix);
  localMatrix.decompose(prop.position, prop.quaternion, prop.scale);
  prop.updateMatrix();
  prop.updateMatrixWorld(true);
}

/** Measure both point coincidence and orientation alignment at an authored contact frame. */
export function auditGripContact(options: GripContactAuditOptions): GripContactAuditResult {
  const {
    frame, handBone, prop,
    handAnchorLocal = [0, 0, 0],
    propAnchorLocal = [0, 0, 0],
    handAnchorQuaternion = [0, 0, 0, 1],
    propAnchorQuaternion = [0, 0, 0, 1],
    maxPositionErrorM = 0.045,
    maxAngularErrorRad = THREE.MathUtils.degToRad(28),
  } = options;
  handBone.updateWorldMatrix(true, false);
  prop.updateWorldMatrix(true, false);
  const handPoint = new THREE.Vector3(...handAnchorLocal).applyMatrix4(handBone.matrixWorld);
  const propPoint = new THREE.Vector3(...propAnchorLocal).applyMatrix4(prop.matrixWorld);
  const handQ = handBone.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion(...handAnchorQuaternion)).normalize();
  const propQ = prop.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion(...propAnchorQuaternion)).normalize();
  const positionErrorM = handPoint.distanceTo(propPoint);
  const angularErrorRad = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(handQ.dot(propQ)), -1, 1));
  const passed = positionErrorM <= maxPositionErrorM && angularErrorRad <= maxAngularErrorRad;
  return {
    frame,
    passed,
    positionErrorM,
    angularErrorRad,
    positionLimitM: maxPositionErrorM,
    angularLimitRad: maxAngularErrorRad,
    handAnchorWorld: [handPoint.x, handPoint.y, handPoint.z],
    propAnchorWorld: [propPoint.x, propPoint.y, propPoint.z],
    detail: passed
      ? `Grip contact valid (${positionErrorM.toFixed(3)}m, ${(THREE.MathUtils.radToDeg(angularErrorRad)).toFixed(1)}°).`
      : `Grip contact invalid: ${positionErrorM.toFixed(3)}m positional error and ${(THREE.MathUtils.radToDeg(angularErrorRad)).toFixed(1)}° angular error.`,
  };
}

/** Blocking assertion for a frame inside a required hand/prop contact window. */
export function assertGripContact(result: GripContactAuditResult): void {
  if (!result.passed) throw new Error(`[PropContact] Frame ${result.frame}: ${result.detail}`);
}


export interface HandPropPointTargetInput {
  /** Desired world-space position of a tool/prop anchor. */
  targetWorldPoint: [number, number, number];
  /** Desired world quaternion of the hand joint, in Three.js [x,y,z,w] order. */
  handWorldQuaternion: [number, number, number, number];
  /** Calibrated prop transform relative to the hand joint. */
  gripPose: BoneGripPose;
  /** Local position of the tool point that must reach targetWorldPoint. */
  propAnchorLocal: [number, number, number];
  /** Uniform/non-uniform world scale of the hand joint; defaults to 1,1,1. */
  handWorldScale?: [number, number, number];
}

/**
 * Transform a prop-local anchor through the authored grip and hand world pose.
 * The prop is assumed to be parented directly to the hand joint as in evaluatePropAttachmentFrame().
 */
export function computePropAnchorWorldFromHandPose(input: Omit<HandPropPointTargetInput, "targetWorldPoint"> & {
  handPivotWorld: [number, number, number];
}): [number, number, number] {
  assertFiniteTuple(input.handPivotWorld, 3, "hand pivot world position");
  assertFiniteTuple(input.handWorldQuaternion, 4, "hand world quaternion");
  assertFiniteTuple(input.propAnchorLocal, 3, "prop anchor local position");
  assertGripPose(input.gripPose);
  const handQ = new THREE.Quaternion(...input.handWorldQuaternion);
  if (handQ.lengthSq() < 1e-8) throw new Error("[PropContact] hand world quaternion must be non-zero.");
  handQ.normalize();
  const gripQ = new THREE.Quaternion(...(input.gripPose.quaternion ?? [0, 0, 0, 1]));
  if (gripQ.lengthSq() < 1e-8) throw new Error("[PropContact] grip quaternion must be non-zero.");
  gripQ.normalize();
  const gripScale = new THREE.Vector3(...(input.gripPose.scale ?? [1, 1, 1]));
  const handScale = new THREE.Vector3(...(input.handWorldScale ?? [1, 1, 1]));
  if (handScale.toArray().some((v) => !Number.isFinite(v) || Math.abs(v) < 1e-8)) {
    throw new Error("[PropContact] hand world scale must contain finite non-zero values.");
  }
  const anchorInHand = new THREE.Vector3(...input.propAnchorLocal)
    .multiply(gripScale)
    .applyQuaternion(gripQ)
    .add(new THREE.Vector3(...input.gripPose.position));
  const anchorOffsetWorld = anchorInHand.multiply(handScale).applyQuaternion(handQ);
  const world = new THREE.Vector3(...input.handPivotWorld).add(anchorOffsetWorld);
  return [world.x, world.y, world.z];
}

/**
 * Solve the world position of the hand-joint pivot required to place a prop-local anchor at a
 * desired world point. This is the missing second half of a grip system: grip anchoring alone
 * keeps the prop in the hand, but does not make the tool tip reach its target.
 *
 * The result assumes the prop is parented directly to the hand joint using `gripPose`, as done by
 * evaluatePropAttachmentFrame(). For scaled characters, pass the hand joint's world scale.
 */
export function solveHandPivotForPropAnchor(input: HandPropPointTargetInput): [number, number, number] {
  assertFiniteTuple(input.targetWorldPoint, 3, "target world point");
  assertFiniteTuple(input.handWorldQuaternion, 4, "hand world quaternion");
  assertFiniteTuple(input.propAnchorLocal, 3, "prop anchor local position");
  assertGripPose(input.gripPose);
  const origin: [number, number, number] = [0, 0, 0];
  const worldAnchorAtOrigin = computePropAnchorWorldFromHandPose({
    ...input,
    handPivotWorld: origin,
  });
  const handPivot = new THREE.Vector3(...input.targetWorldPoint).sub(new THREE.Vector3(...worldAnchorAtOrigin));
  return [handPivot.x, handPivot.y, handPivot.z];
}

export interface PropPointContactAuditResult {
  frame: number;
  passed: boolean;
  distanceM: number;
  limitM: number;
  anchorWorld: [number, number, number];
  targetWorld: [number, number, number];
  detail: string;
}

/** Measure actual world-space coincidence between a prop anchor and its intended target. */
export function auditPropPointContact(options: {
  frame: number;
  propAnchor: THREE.Object3D;
  targetWorldPoint: [number, number, number];
  maxDistanceM?: number;
}): PropPointContactAuditResult {
  assertFiniteTuple(options.targetWorldPoint, 3, "target world point");
  const limitM = options.maxDistanceM ?? 0.008;
  if (!Number.isFinite(limitM) || limitM <= 0) throw new Error("[PropContact] maxDistanceM must be positive and finite.");
  options.propAnchor.updateWorldMatrix(true, false);
  const anchor = new THREE.Vector3();
  options.propAnchor.getWorldPosition(anchor);
  const target = new THREE.Vector3(...options.targetWorldPoint);
  const distanceM = anchor.distanceTo(target);
  const passed = distanceM <= limitM;
  return {
    frame: options.frame,
    passed,
    distanceM,
    limitM,
    anchorWorld: [anchor.x, anchor.y, anchor.z],
    targetWorld: [target.x, target.y, target.z],
    detail: passed
      ? `Prop point reaches target (${distanceM.toFixed(4)}m <= ${limitM.toFixed(4)}m).`
      : `Prop point misses target by ${distanceM.toFixed(4)}m (limit ${limitM.toFixed(4)}m).`,
  };
}

export function assertPropPointContact(result: PropPointContactAuditResult): void {
  if (!result.passed) throw new Error(`[PropContact] Frame ${result.frame}: ${result.detail}`);
}
