/** Production approval gate for story-specific hero-character GLB variants. */
export type CharacterApprovalView = "front" | "three-quarter" | "profile" | "back" | "face-closeup" | "full-body";
export type CharacterApprovalPose = "standing" | "walk" | "turn" | "crouch" | "reach" | "grip" | "hero-action";

export interface CharacterProductionApproval {
  characterId: string;
  role: string;
  baseGlbPath: string;
  variantGlbPath?: string;
  authoringTool?: string;
  sourceProjectPath?: string;
  variantExported: boolean;
  sha256?: string;
  requiredWardrobeItems: string[];
  wardrobeItems: string[];
  approvedViews: CharacterApprovalView[];
  approvedActionPoses: CharacterApprovalPose[];
  rigAuditPassed: boolean;
  appearanceReviewPassed: boolean;
  continuityReviewPassed: boolean;
  commercialRightsCleared: boolean;
}

export interface CharacterProductionApprovalResult {
  characterId: string;
  productionReady: boolean;
  blockers: string[];
}

const REQUIRED_VIEWS: CharacterApprovalView[] = ["front", "three-quarter", "profile", "back", "face-closeup", "full-body"];
const REQUIRED_ACTION_POSES: CharacterApprovalPose[] = ["standing", "walk", "turn", "crouch", "reach", "grip", "hero-action"];

/**
 * A base GLB plus material tint is not a story-specific hero character. This gate requires an
 * exported variant, a rig audit, multi-view approval, action-pose review and rights clearance.
 */
export function validateCharacterProductionApproval(input: CharacterProductionApproval): CharacterProductionApprovalResult {
  const blockers: string[] = [];
  if (!input.variantExported) blockers.push("No story-specific character variant has been exported.");
  if (!input.variantGlbPath || input.variantGlbPath === input.baseGlbPath) blockers.push("A distinct approved variant GLB path is required; the unchanged base GLB is not a production hero asset.");
  if (!input.authoringTool) blockers.push("Record the character-authoring tool used for the variant.");
  if (!input.sourceProjectPath) blockers.push("Keep the editable source character project for reproducibility.");
  if (!input.sha256 || !/^[a-f0-9]{64}$/i.test(input.sha256)) blockers.push("Record the exported GLB SHA-256 hash.");
  const wardrobe = new Set(input.wardrobeItems.map((v) => v.trim().toLowerCase()));
  for (const required of input.requiredWardrobeItems) {
    if (!wardrobe.has(required.trim().toLowerCase())) blockers.push(`Missing required role wardrobe/PPE item: ${required}.`);
  }
  const views = new Set(input.approvedViews);
  for (const view of REQUIRED_VIEWS) if (!views.has(view)) blockers.push(`Missing approved appearance view: ${view}.`);
  const poses = new Set(input.approvedActionPoses);
  for (const pose of REQUIRED_ACTION_POSES) if (!poses.has(pose)) blockers.push(`Missing approved action-pose review: ${pose}.`);
  if (!input.rigAuditPassed) blockers.push("GLB skeleton, bind pose, skin weights and mocap compatibility audit has not passed.");
  if (!input.appearanceReviewPassed) blockers.push("Visual identity, face, hair, clothing and material review has not passed.");
  if (!input.continuityReviewPassed) blockers.push("Cross-shot character identity and wardrobe continuity has not passed.");
  if (!input.commercialRightsCleared) blockers.push("Commercial-use rights for the variant and all embedded assets have not been cleared.");
  return { characterId: input.characterId, productionReady: blockers.length === 0, blockers };
}

export function assertCharacterProductionReady(inputs: CharacterProductionApproval[]): void {
  const results = inputs.map(validateCharacterProductionApproval);
  const failed = results.filter((result) => !result.productionReady);
  if (failed.length) {
    const detail = failed.map((result) => `${result.characterId}: ${result.blockers.join(" ")}`).join("\n");
    throw new Error(`[CharacterProductionGate] Hero-cast approval failed. Do not label this film production-ready.\n${detail}`);
  }
}
