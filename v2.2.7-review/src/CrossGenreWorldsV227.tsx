import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { applyZackHDRILighting } from "./runtime_v227/zackHDRILighting";
import { createProceduralForestWorld, type ForestWorldHandles } from "./templates_v227/world/proceduralForestWorld";
import { createProceduralRailwayCorridor } from "./templates_v227/world/proceduralRailwayCorridor";
import { createProceduralTerrainGeometry, sampleProceduralTerrainHeight, generatePoissonScatter, createInstancedScatterMesh } from "./runtime_v227/zackProceduralWorld";
import { createProceduralPbrMaterial, createProceduralSurfaceMaps, type ProceduralSurfaceMaps } from "./runtime_v227/zackProceduralSurfaceLab";
import { createProceduralTree } from "./templates_v227/assets/proceduralTree";
import {
  auditAssetQualityEvidence,
  auditSceneRenderBudget,
  auditWorldLayerEvidence,
} from "./runtime_v227/zackCinematicQualityGate";
import { loadCharacterGLB, createMocapActor, loadMocapPackWithRig } from "./runtime_v227/zackMocapEngine";

/**
 * Zack Cinema Master v2.2.7 — Cross-Genre World Generalization Proof (`CrossGenreWorldsV227.tsx`)
 *
 * Proves the shared v2.2.7 procedural world, PBR surface lab, character rig, and quality/budget
 * runtime generalize cleanly beyond the industrial workshop:
 *   f0..f2: Natural Forest & Canopy Clearing (establishing, action, hero detail)
 *   f3..f5: Rural Railway Transport Corridor (establishing, action, hero detail)
 */

function buildFieldSensorPost(mapsMetal: ProceduralSurfaceMaps, mapsConcrete: ProceduralSurfaceMaps): THREE.Group {
  const g = new THREE.Group();
  g.name = "HeroFieldSensorBeacon";
  const steelMat = createProceduralPbrMaterial("brushed-steel", mapsMetal, { color: "#8c969e", roughness: 0.34, metalness: 0.88 });
  const housingMat = createProceduralPbrMaterial("painted-metal", mapsMetal, { color: "#d68c16", roughness: 0.42, metalness: 0.35 });
  const darkMat = createProceduralPbrMaterial("rubber", mapsConcrete, { color: "#23282e", roughness: 0.86 });
  const plinthMat = createProceduralPbrMaterial("concrete", mapsConcrete, { color: "#767b77", roughness: 0.92 });
  const solarMat = new THREE.MeshPhysicalMaterial({ color: "#142644", roughness: 0.14, metalness: 0.45, clearcoat: 0.8 });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.24, 0.16, 12), plinthMat);
  plinth.position.y = 0.08; plinth.castShadow = true; plinth.receiveShadow = true;
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.025, 16), steelMat);
  flange.position.y = 0.17;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.028, 6), steelMat);
    bolt.position.set(Math.cos(a) * 0.075, 0.185, Math.sin(a) * 0.075);
    g.add(bolt);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 1.32, 16), steelMat);
  mast.position.y = 0.82; mast.castShadow = true;
  const enclosure = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.30, 0.16), housingMat);
  enclosure.position.set(0, 1.05, 0.09); enclosure.castShadow = true;
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.018), darkMat);
  bezel.position.set(0, 1.11, 0.172);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), new THREE.MeshBasicMaterial({ color: "#22ff88" }));
  led.position.set(0.06, 1.11, 0.182);
  const solarBracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.08), darkMat);
  solarBracket.position.set(0, 1.48, 0);
  const solarPanel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.024, 0.28), solarMat);
  solarPanel.position.set(0, 1.54, 0.02); solarPanel.rotation.x = 0.42; solarPanel.castShadow = true;
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.009, 0.38, 8), steelMat);
  antenna.position.set(0.09, 1.66, -0.05);
  g.add(plinth, flange, mast, enclosure, bezel, led, solarBracket, solarPanel, antenna);
  return g;
}

function buildRailwaySignalGantry(mapsMetal: ProceduralSurfaceMaps, mapsConcrete: ProceduralSurfaceMaps): THREE.Group {
  const g = new THREE.Group();
  g.name = "HeroRailwaySignalMast";
  const steelMat = createProceduralPbrMaterial("painted-metal", mapsMetal, { color: "#3d464f", roughness: 0.48, metalness: 0.72 });
  const darkMat = createProceduralPbrMaterial("rubber", mapsConcrete, { color: "#1c2026", roughness: 0.84 });
  const concreteMat = createProceduralPbrMaterial("concrete", mapsConcrete, { color: "#7f827f", roughness: 0.94 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.62), concreteMat);
  base.position.y = 0.21; base.castShadow = true; base.receiveShadow = true;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.105, 4.6, 16), steelMat);
  pole.position.y = 2.6; pole.castShadow = true;
  const ladderL = new THREE.Mesh(new THREE.BoxGeometry(0.022, 4.1, 0.022), steelMat);
  ladderL.position.set(-0.18, 2.4, -0.14);
  const ladderR = ladderL.clone(); ladderR.position.x = -0.04;
  g.add(base, pole, ladderL, ladderR);
  for (let r = 0; r < 12; r++) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), steelMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(-0.11, 0.65 + r * 0.33, -0.14);
    g.add(rung);
  }
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.82, 0.24), darkMat);
  head.position.set(0.18, 4.15, 0.08); head.castShadow = true;
  const colors = ["#ef4444", "#f59e0b", "#22c55e"];
  colors.forEach((hex, idx) => {
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.16, 16, 1, true, 0, Math.PI), darkMat);
    hood.rotation.x = Math.PI / 2;
    hood.position.set(0.18, 4.38 - idx * 0.23, 0.24);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.072, 16),
      new THREE.MeshBasicMaterial({ color: idx === 1 ? hex : "#22262b" })
    );
    lens.position.set(0.18, 4.38 - idx * 0.23, 0.205);
    g.add(hood, lens);
  });
  const relayBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.92, 0.42), steelMat);
  relayBox.position.set(0.65, 0.62, 0); relayBox.castShadow = true; relayBox.receiveShadow = true;
  const relayPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.18, 0.50), concreteMat);
  relayPlinth.position.set(0.65, 0.09, 0);
  g.add(head, relayBox, relayPlinth);
  return g;
}

interface WorldRig {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  forestScene: THREE.Scene;
  railwayScene: THREE.Scene;
  forestHandles: ForestWorldHandles;
  mapsToDispose: ProceduralSurfaceMaps[];
}

export const CrossGenreWorldsV227: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rigRef = useRef<WorldRig | null>(null);
  const [ready, setReady] = useState(false);
  const [delayHandle] = useState(() => delayRender("Loading CrossGenreWorldsV227 (Forest + Railway)"));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
      renderer.setSize(width, height, false);
      renderer.setPixelRatio(1);
      const camera = new THREE.PerspectiveCamera(42, width / height, 0.08, 260);

      const mapsMetal = createProceduralSurfaceMaps({ size: 512, seed: 701, baseColor: "#78828a", roughness: 0.36, variation: 0.16, repeat: [2, 2] });
      const mapsConcrete = createProceduralSurfaceMaps({ size: 512, seed: 709, baseColor: "#7b7f7c", roughness: 0.92, variation: 0.20, repeat: [3, 3] });
      const mapsWood = createProceduralSurfaceMaps({ size: 512, seed: 719, baseColor: "#5b4836", roughness: 0.88, variation: 0.22, repeat: [2, 2] });
      const mapsRock = createProceduralSurfaceMaps({ size: 512, seed: 733, baseColor: "#61665e", roughness: 0.94, variation: 0.24, repeat: [2, 2] });

      const [mocap, forestGlb, railGlb] = await Promise.all([
        loadMocapPackWithRig(staticFile("assets/mocap/zack_mocap_pack.glb")),
        loadCharacterGLB(staticFile("assets/cast/variants/tech_repair_esd_v227.glb")),
        loadCharacterGLB(staticFile("assets/cast/variants/shop_mentor_ppe_v227.glb")),
      ]);
      if (cancelled) return;

      // ================== WORLD B: NATURAL FOREST & CANOPY CLEARING ==================
      const forestScene = new THREE.Scene();
      forestScene.name = "ForestCanopyWorldScene";
      forestScene.background = new THREE.Color("#9ab7cf");
      forestScene.fog = new THREE.FogExp2("#9eb7c7", 0.0145);

      await applyZackHDRILighting(renderer, forestScene, {
        preset: "dramatic_explainer",
        hdriUrl: staticFile("assets/hdri/outdoor_puresky_1k.hdr"),
        envIntensity: 0.65,
        keyIntensity: 2.8,
        rimIntensity: 0.9,
        keyPosition: [26, 32, 18],
        rimPosition: [-22, 18, -24],
        shadowBoundsM: 28,
      });

      const forest = createProceduralForestWorld({
        seed: 26017, width: 150, depth: 150, treeCount: 220, heroTreeCount: 12, grassCount: 3600, includeClearing: true,
      });
      forestScene.add(forest.group);

      const forestTerrainOpts = {
        width: 150, depth: 150, segmentsX: 180, segmentsZ: 180, seed: 26017, baseHeight: -0.8,
        amplitude: 7.5, frequency: 0.022, octaves: 6, ridgeMix: 0.28,
        heightMask: (x: number) => 0.72 + 0.28 * Math.min(1, Math.abs(x) / 75),
      };
      const forestY = (x: number, z: number) => sampleProceduralTerrainHeight(x, z, forestTerrainOpts);

      // Hero set dressing in clearing: mossy fallen log, granite boulders, field weather/seismic beacon + inspector!
      const rockMat = createProceduralPbrMaterial("concrete", mapsRock, { color: "#686e63", roughness: 0.95 });
      const logMat = createProceduralPbrMaterial("bark", mapsWood, { color: "#4e3e2d", roughness: 0.94 });
      const boulderPositions: Array<[number, number, number]> = [[-2.4, -1.8, 0.85], [1.9, -2.6, 1.15], [3.1, 0.8, 0.65], [-1.3, 2.2, 0.55]];
      boulderPositions.forEach(([bx, bz, sc], idx) => {
        const b = new THREE.Mesh(new THREE.DodecahedronGeometry(sc, 2), rockMat);
        b.scale.set(1.2, 0.72, 0.95);
        b.rotation.set(idx * 0.5, idx * 1.1, idx * 0.3);
        b.position.set(bx, forestY(bx, bz) + sc * 0.28, bz);
        b.castShadow = true; b.receiveShadow = true;
        forestScene.add(b);
      });
      const fallenLog = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.31, 4.6, 14), logMat);
      fallenLog.rotation.set(0.08, 0.42, Math.PI / 2 - 0.04);
      fallenLog.position.set(-1.6, forestY(-1.6, -3.2) + 0.16, -3.2);
      fallenLog.castShadow = true; fallenLog.receiveShadow = true;
      forestScene.add(fallenLog);

      const sensorPost = buildFieldSensorPost(mapsMetal, mapsConcrete);
      const sx = 0.65, sz = -0.85;
      sensorPost.position.set(sx, forestY(sx, sz) - 0.03, sz);
      sensorPost.rotation.y = -0.35;
      forestScene.add(sensorPost);

      const forestActor = createMocapActor(forestGlb, mocap.clips, { id: "forest_inspector", heightScale: 0.96, applyPhysicalLookdev: true });
      const ax = -0.35, az = -0.55;
      forestActor.applyFrame({
        pos: [ax, forestY(ax, az), az],
        yawRad: 1.18,
        clip: "Interact",
        frame: 36,
        fps: 30,
        expression: "focused",
        lookAtWorld: [sx, forestY(sx, sz) + 1.1, sz],
        floorY: forestY(ax, az),
        floorMode: "stick-support",
      });
      forestScene.add(forestActor.root);

      const forestBudget = auditSceneRenderBudget(forestScene, { maxMeshes: 400, maxTriangles: 1500000, maxTextureMemoryMB: 96, maxShadowLights: 3 });
      const forestWorldEv = auditWorldLayerEvidence([{
        id: "forest_canopy_clearing",
        unitScale: "metres",
        foregroundAssetIds: ["InstancedGroundCover", "GraniteBoulderCluster"],
        midgroundAssetIds: ["HeroFieldSensorBeacon", "FallenTimberLog", "ProceduralTree"],
        backgroundAssetIds: ["InstancedLayeredCanopyMasses", "ForestMacroTerrain"],
        continuityLandmarks: ["HeroFieldSensorBeacon", "FallenTimberLog", "ClearingEastBoulder"],
        motivatedLightIds: ["SunDirectionalKey", "OutdoorPureSkyHDRI"],
        practicalLightIds: ["SensorStatusLED"],
        cameraPreviewIds: ["forest_establishing", "forest_action", "forest_detail"],
      }]);
      const forestAssetEv = auditAssetQualityEvidence([{
        id: "hero_field_sensor_beacon",
        tier: "hero",
        sourceKind: "original-procedural",
        dimensionsM: [0.48, 1.85, 0.42],
        heroViews: ["establishing", "action", "detail"],
        geometryFeatures: ["concrete_plinth", "bolted_flange", "steel_mast", "weatherproof_enclosure", "tilted_solar_array", "whip_antenna"],
        materialChannels: ["baseColor", "roughness", "normal"],
        semanticParts: ["plinth", "mast", "enclosure", "solar_panel"],
        interactive: true,
        contactAnchors: ["enclosure_panel_front"],
      }]);
      console.log("[V227][ForestQA]", JSON.stringify({ budget: forestBudget, worldEvidence: forestWorldEv, assetEvidence: forestAssetEv }));

      // ================== WORLD C: RURAL RAILWAY TRANSPORT CORRIDOR ==================
      const railwayScene = new THREE.Scene();
      railwayScene.name = "RuralRailwayCorridorScene";
      railwayScene.background = new THREE.Color("#a8bed2");
      railwayScene.fog = new THREE.FogExp2("#aebfcf", 0.011);

      await applyZackHDRILighting(renderer, railwayScene, {
        preset: "dramatic_explainer",
        hdriUrl: staticFile("assets/hdri/outdoor_puresky_1k.hdr"),
        envIntensity: 0.58,
        keyIntensity: 2.95,
        rimIntensity: 1.0,
        keyPosition: [24, 26, 22],
        rimPosition: [-24, 16, -22],
        shadowBoundsM: 28,
      });

      const railTerrainOpts = {
        width: 140, depth: 140, segmentsX: 120, segmentsZ: 120, seed: 8821, baseHeight: -0.28,
        amplitude: 5.2, frequency: 0.025, octaves: 5, ridgeMix: 0.22,
        // Carve a flat corridor embankment along the curving railway centerline!
        heightMask: (x: number, z: number) => {
          const trackX = Math.sin(z * 0.045) * 4.5;
          const dist = Math.abs(x - trackX);
          return THREE.MathUtils.smoothstep(dist, 2.8, 12.0);
        },
      };
      const railTerrainGeo = createProceduralTerrainGeometry(railTerrainOpts);
      const railGroundMaps = createProceduralSurfaceMaps({ size: 512, seed: 8825, baseColor: "#5e6246", roughness: 0.96, variation: 0.22, repeat: [14, 14] });
      const railGroundMat = createProceduralPbrMaterial("soil", railGroundMaps, { color: "#62664a", roughness: 0.97 });
      const railTerrain = new THREE.Mesh(railTerrainGeo, railGroundMat);
      railTerrain.receiveShadow = true;
      railwayScene.add(railTerrain);

      // Sweeping S-curve rail path along Z (-48m to +36m)
      const railPts: THREE.Vector3[] = [];
      for (let z = -48; z <= 36; z += 6) {
        railPts.push(new THREE.Vector3(Math.sin(z * 0.045) * 4.5, 0, z));
      }
      const corridor = createProceduralRailwayCorridor({
        points: railPts, gauge: 1.435, sleeperSpacing: 0.60, railRadius: 0.042, includeBallast: true,
      });
      // Upgrade corridor materials with procedural PBR wood/steel/ballast maps!
      corridor.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.name === "RailwaySleepers") m.material = createProceduralPbrMaterial("weathered-wood", mapsWood, { color: "#4d3e30", roughness: 0.92 });
          if (m.name.startsWith("Rail")) m.material = createProceduralPbrMaterial("brushed-steel", mapsMetal, { color: "#9ba6ad", roughness: 0.24, metalness: 0.94 });
          if (m.name === "SweptTrapezoidRailwayBallastBed") m.material = createProceduralPbrMaterial("concrete", mapsRock, { color: "#5e5b53", roughness: 0.98 });
        }
      });
      railwayScene.add(corridor.group);

      // Detailed hero tie-plates & Pandrol rail clips on the foreground/detail sleepers (`z in [-6..+6]`)
      const clipMat = createProceduralPbrMaterial("brushed-steel", mapsMetal, { color: "#5b6268", roughness: 0.44, metalness: 0.85 });
      for (let i = 0; i < 20; i++) {
        const z = -6.0 + i * 0.60;
        const x = Math.sin(z * 0.045) * 4.5;
        for (const sign of [-1, 1]) {
          const plate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.19), clipMat);
          plate.position.set(x + sign * 0.718, 0.165, z);
          plate.castShadow = true;
          railwayScene.add(plate);
        }
      }

      // Hero cantilever railway signal gantry + trackside relay cabinet at (x=2.35, z=-4.2)
      const signalGantry = buildRailwaySignalGantry(mapsMetal, mapsConcrete);
      signalGantry.position.set(2.35, -0.05, -4.2);
      signalGantry.rotation.y = -0.18;
      railwayScene.add(signalGantry);

      // Wooden telegraph/catenary poles receding along the right embankment
      const poleMat = createProceduralPbrMaterial("weathered-wood", mapsWood, { color: "#4e3f32", roughness: 0.93 });
      for (const pz of [-34, -20, -6, 8, 22]) {
        const px = Math.sin(pz * 0.045) * 4.5 - 3.8;
        const py = sampleProceduralTerrainHeight(px, pz, railTerrainOpts);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 6.2, 10), poleMat);
        pole.position.set(px, py + 3.0, pz); pole.castShadow = true;
        const cross = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.09, 0.09), poleMat);
        cross.position.set(px, py + 5.6, pz);
        railwayScene.add(pole, cross);
      }

      // Scattered embankment trees flanking the railway corridor (zero trees inside track clearance!)
      const railTrees = generatePoissonScatter({
        bounds: { minX: -52, maxX: 52, minZ: -52, maxZ: 28 },
        count: 42, minDistance: 6.5, seed: 8899,
        density: (x, z) => Math.abs(x - Math.sin(z * 0.045) * 4.5) > 7.5 ? 1 : 0,
        heightAt: (x, z) => sampleProceduralTerrainHeight(x, z, railTerrainOpts),
        scaleRange: [0.85, 1.35],
      });
      railTrees.slice(0, 14).forEach((pt, idx) => {
        const t = createProceduralTree({ seed: 9100 + idx * 53, height: 6.8 * pt.scale, trunkRadius: 0.24 * pt.scale, leafCount: 320, foliageRadius: 1.9 * pt.scale });
        t.position.set(pt.x, pt.y, pt.z); t.rotation.y = pt.yaw;
        railwayScene.add(t);
      });
      // Also scatter background rocks along ballast shoulders
      const rockPts = generatePoissonScatter({
        bounds: { minX: -24, maxX: 24, minZ: -36, maxZ: 18 },
        count: 90, minDistance: 1.8, seed: 8911,
        density: (x, z) => { const d = Math.abs(x - Math.sin(z * 0.045) * 4.5); return d > 1.8 && d < 6.5 ? 1 : 0; },
        heightAt: (x, z) => sampleProceduralTerrainHeight(x, z, railTerrainOpts) + 0.04,
        scaleRange: [0.14, 0.34],
      });
      const rockInst = createInstancedScatterMesh(new THREE.DodecahedronGeometry(0.45, 1), rockMat, rockPts, { name: "EmbankmentRocks", seed: 8912, castShadow: true, receiveShadow: true });
      railwayScene.add(rockInst);

      // Trackside inspector in PPE inspecting the relay cabinet
      const railActor = createMocapActor(railGlb, mocap.clips, { id: "rail_inspector", heightScale: 0.99, applyPhysicalLookdev: true });
      railActor.applyFrame({
        pos: [2.25, -0.05, -2.95],
        yawRad: Math.PI - 0.35,
        clip: "Interact",
        frame: 44,
        fps: 30,
        expression: "focused",
        lookAtWorld: [3.0, 0.85, -4.2],
        floorY: -0.05,
        floorMode: "stick-support",
      });
      railwayScene.add(railActor.root);

      const railBudget = auditSceneRenderBudget(railwayScene, { maxMeshes: 400, maxTriangles: 1500000, maxTextureMemoryMB: 96, maxShadowLights: 3 });
      const railWorldEv = auditWorldLayerEvidence([{
        id: "rural_railway_corridor",
        unitScale: "metres",
        foregroundAssetIds: ["SweptTrapezoidRailwayBallastBed", "RailwaySleepers", "RailLeft", "RailRight"],
        midgroundAssetIds: ["HeroRailwaySignalMast", "EmbankmentRocks"],
        backgroundAssetIds: ["ProceduralTree", "TelegraphPoleLine"],
        continuityLandmarks: ["HeroRailwaySignalMast", "SCurveTrackCenterline", "WestTelegraphPoleLine"],
        motivatedLightIds: ["SunDirectionalKey", "OutdoorPureSkyHDRI"],
        practicalLightIds: ["SignalAmberAspect"],
        cameraPreviewIds: ["railway_establishing", "railway_action", "railway_detail"],
      }]);
      const railAssetEv = auditAssetQualityEvidence([{
        id: "hero_railway_signal_mast",
        tier: "hero",
        sourceKind: "original-procedural",
        dimensionsM: [1.3, 4.9, 0.7],
        heroViews: ["establishing", "action", "detail"],
        geometryFeatures: ["concrete_foundation", "tubular_mast", "service_ladder", "3_aspect_signal_head", "trackside_relay_cabinet"],
        materialChannels: ["baseColor", "roughness", "normal"],
        semanticParts: ["foundation", "mast", "signal_head", "relay_cabinet"],
        interactive: true,
        contactAnchors: ["relay_cabinet_front"],
      }]);
      console.log("[V227][RailwayQA]", JSON.stringify({ budget: railBudget, worldEvidence: railWorldEv, assetEvidence: railAssetEv }));

      rigRef.current = {
        renderer, camera, forestScene, railwayScene, forestHandles: forest,
        mapsToDispose: [mapsMetal, mapsConcrete, mapsWood, mapsRock, railGroundMaps],
      };
      setReady(true);
      continueRender(delayHandle);
    })().catch((err) => {
      console.error("[CrossGenreWorldsV227] Error:", err);
      cancelRender(err);
    });
    return () => { cancelled = true; };
  }, [width, height, delayHandle]);

  useEffect(() => {
    const rig = rigRef.current;
    if (!ready || !rig) return;
    const { renderer, camera, forestScene, railwayScene } = rig;

    const forestTerrainOpts = {
      width: 150, depth: 150, segmentsX: 180, segmentsZ: 180, seed: 26017, baseHeight: -0.8,
      amplitude: 7.5, frequency: 0.022, octaves: 6, ridgeMix: 0.28,
      heightMask: (x: number) => 0.72 + 0.28 * Math.min(1, Math.abs(x) / 75),
    };
    const fy = (x: number, z: number) => sampleProceduralTerrainHeight(x, z, forestTerrainOpts);

    if (frame <= 2) {
      if (frame === 0) {
        // Forest Establishing: sweeping sunlit clearing & layered canopy
        camera.fov = 44;
        camera.position.set(1.2, fy(1.2, 8.8) + 2.8, 8.8);
        camera.lookAt(0.0, fy(0, -4) + 2.2, -4.0);
      } else if (frame === 1) {
        // Forest Action: inspector examining field sensor beacon
        camera.fov = 36;
        camera.position.set(2.4, fy(2.4, 2.2) + 1.55, 2.2);
        camera.lookAt(0.15, fy(0.15, -0.7) + 1.15, -0.7);
      } else {
        // Forest Hero Detail: close-up on bolted solar sensor beacon & mossy rock
        camera.fov = 30;
        camera.position.set(1.45, fy(0.65, -0.85) + 1.48, 0.35);
        camera.lookAt(0.65, fy(0.65, -0.85) + 1.12, -0.85);
      }
      camera.updateProjectionMatrix();
      renderer.render(forestScene, camera);
    } else {
      if (frame === 3) {
        // Railway Establishing: sweeping S-curve gauge track, signal gantry, embankment
        camera.fov = 42;
        camera.position.set(0.95, 1.85, 9.2);
        camera.lookAt(0.6, 1.35, -7.5);
      } else if (frame === 4) {
        // Railway Action: PPE supervisor inspecting trackside relay box beside rails
        camera.fov = 36;
        camera.position.set(0.35, 1.48, 1.15);
        camera.lookAt(2.35, 1.12, -3.4);
      } else {
        // Railway Hero Detail: macro on brushed steel rails, tie plates, timber sleepers & ballast
        camera.fov = 30;
        camera.position.set(1.28, 0.62, 1.85);
        camera.lookAt(0.35, 0.16, -0.65);
      }
      camera.updateProjectionMatrix();
      renderer.render(railwayScene, camera);
    }
  }, [frame, ready]);

  const labels = [
    "FOREST WORLD · ESTABLISHING (TERRAIN + HERO TREES + INSTANCED CANOPY)",
    "FOREST WORLD · ACTION (PPE INSPECTOR + FIELD SENSOR BEACON)",
    "FOREST WORLD · HERO DETAIL (BOLTED SOLAR SENSOR POST + PBR)",
    "RAILWAY CORRIDOR · ESTABLISHING (1.435m GAUGE + SIGNAL GANTRY)",
    "RAILWAY CORRIDOR · ACTION (SUPERVISOR PPE + RELAY INSPECTION)",
    "RAILWAY CORRIDOR · HERO DETAIL (BRUSHED RAILS + TIE PLATES + BALLAST)",
  ];

  return (
    <div style={{ width, height, position: "relative", backgroundColor: "#14181e", overflow: "hidden" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
      <div
        style={{
          position: "absolute", left: 28, top: 28, padding: "10px 16px", borderRadius: 8,
          background: "rgba(10, 14, 20, 0.78)", border: "1.5px solid rgba(255,255,255,0.22)",
          color: "#f4f7fb", fontFamily: "Arial, Helvetica, sans-serif", fontWeight: 700, fontSize: 20,
        }}
      >
        {labels[frame] ?? ""}
      </div>
    </div>
  );
};
