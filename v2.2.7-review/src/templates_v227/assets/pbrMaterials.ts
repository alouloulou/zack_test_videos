import { Color, MeshPhysicalMaterial, type MeshPhysicalMaterialParameters } from 'three';

const presets: Record<string, MeshPhysicalMaterialParameters> = {
  paintedMetal: { color: '#33414b', metalness: 0.72, roughness: 0.29, clearcoat: 0.35, clearcoatRoughness: 0.22 },
  brushedSteel: { color: '#9ca7ad', metalness: 0.9, roughness: 0.34, anisotropy: 0.45 },
  wornLeather: { color: '#4b2b1d', metalness: 0.02, roughness: 0.74, sheen: 0.18, sheenRoughness: 0.8 },
  cotton: { color: '#6f7478', metalness: 0, roughness: 0.9, sheen: 0.22, sheenRoughness: 0.95 },
  glass: { color: '#dce8ed', metalness: 0, roughness: 0.08, transmission: 0.92, thickness: 0.22, ior: 1.48 },
  rubber: { color: '#17191b', metalness: 0, roughness: 0.86 },
  skin: { color: '#c88f73', metalness: 0, roughness: 0.66, sheen: 0.15, sheenRoughness: 0.72 },
};

export function createSurfaceMaterial(name: keyof typeof presets, overrides: MeshPhysicalMaterialParameters = {}) {
  const p = presets[name];
  if (!p) throw new Error(`Unknown surface preset: ${name}`);
  return new MeshPhysicalMaterial({ ...p, ...overrides, color: new Color(overrides.color ?? p.color ?? '#888888') });
}
