import React from "react";
import { Composition } from "remotion";
import { BankVaultShort } from "./BankVaultShort";
import { CastShowcase } from "./CastShowcase";
import { MasterProofV2 } from "./MasterProofV2";
import { InvisibleSteamLeakShort } from "./InvisibleSteamLeakShort";
import { LithiumBatteryProofV22 } from "./LithiumBatteryProofV22";
import { LithiumBatteryProofV227 } from "./LithiumBatteryProofV227";
import { CrossGenreWorldsV227 } from "./CrossGenreWorldsV227";
import rawManifest from "./story_manifest.json";
import steamVoMeta from "./steam_vo_beats.json";
import batteryVoMeta from "./battery_proof_beats.json";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="lithium-battery-proof-v227"
        component={LithiumBatteryProofV227}
        durationInFrames={batteryVoMeta.durationFrames}
        fps={batteryVoMeta.fps}
        width={1080}
        height={1920}
      />
      <Composition
        id="cross-genre-worlds-v227"
        component={CrossGenreWorldsV227}
        durationInFrames={6}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="lithium-battery-proof-v22"
        component={LithiumBatteryProofV22}
        durationInFrames={batteryVoMeta.durationFrames}
        fps={batteryVoMeta.fps}
        width={1080}
        height={1920}
      />
      <Composition
        id="invisible-steam-leak"
        component={InvisibleSteamLeakShort}
        durationInFrames={steamVoMeta.durationFrames}
        fps={steamVoMeta.fps}
        width={1080}
        height={1920}
      />
      <Composition
        id="bank-vault-oxygen-trap"
        component={BankVaultShort}
        durationInFrames={rawManifest.project.durationFrames}
        fps={rawManifest.project.fps}
        width={rawManifest.project.width}
        height={rawManifest.project.height}
      />
      <Composition
        id="cast-showcase"
        component={CastShowcase}
        durationInFrames={16}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="master-proof-v2"
        component={MasterProofV2}
        durationInFrames={300}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
};
