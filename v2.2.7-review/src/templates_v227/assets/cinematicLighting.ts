import { AmbientLight, DirectionalLight, Group, HemisphereLight, PointLight } from 'three';

export interface LightingPreset {
  skyColor?: string;
  groundColor?: string;
  keyColor?: string;
  keyIntensity?: number;
  fillIntensity?: number;
  rimColor?: string;
  rimIntensity?: number;
}

/** Local, network-free base rig. Tune exposure and renderer tone mapping per project. */
export function createCinematicLighting(preset: LightingPreset = {}): Group {
  const rig = new Group(); rig.name = 'CinematicLightingRig';
  const hemi = new HemisphereLight(preset.skyColor ?? '#cbd8e8', preset.groundColor ?? '#453f36', 1.1);
  rig.add(hemi);
  const key = new DirectionalLight(preset.keyColor ?? '#fff0d6', preset.keyIntensity ?? 3.2);
  key.position.set(-4.5, 8, 5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 0.1; key.shadow.camera.far = 35;
  key.shadow.bias = -0.00012; key.shadow.normalBias = 0.025; rig.add(key);
  const fill = new DirectionalLight('#b7cde0', preset.fillIntensity ?? 0.65);
  fill.position.set(5, 3, 2); rig.add(fill);
  const rim = new DirectionalLight(preset.rimColor ?? '#f6d8b2', preset.rimIntensity ?? 1.4);
  rim.position.set(0.5, 5, -5); rig.add(rim);
  const practical = new PointLight('#ffd6a1', 18, 8, 2);
  practical.position.set(1.7, 2.4, -1.5); practical.castShadow = false; rig.add(practical);
  return rig;
}
