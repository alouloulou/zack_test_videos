# Story Bible — The Bank Vault Oxygen Trap

## Premise
A safecracker sneaks into an airtight underground bank vault with an oxy-acetylene blowtorch. The heavy steel vault door swings shut and locks behind him. Attempting to burn through the solid steel lock, the roaring flame rapidly consumes the sealed room's oxygen while filling the chamber with toxic carbon monoxide—knocking him unconscious before the morning security guard unlocks the vault and discovers him.

## Locations & Continuity Landmarks
1. **`vault-chamber`** (`X ∈ [-2.6, 2.6]`, `Z ∈ [-3.2, 0.0]`, ceiling `3.2 m`):
   - Back wall (`Z = -3.2`): 80 recessed brushed-steel safe deposit boxes.
   - Left wall (`X = -2.6`): Wall-mounted Digital O2/CO Safety Monitor (`Z = -1.15`), SimReady steel file cabinet (`Z = -2.65`), SimReady fire extinguisher (`Z = -0.52`).
   - Right wall (`X = +2.6`): Steel prep table holding v1.0 `createHeroCase` armored equipment case, SimReady hard-case toolbox, and SimReady adjustable steel wrench.
   - Front bulkhead (`Z = 0.0`): 14-inch hinged circular steel vault door (`hinge at X = +0.86, Z = +0.18`) with 8 radial locking bolts, brass dial, and 6-spoke chrome handwheel.
2. **`bank-corridor`** (`X ∈ [-3.5, 3.5]`, `Z ∈ [+0.2, +5.5]`):
   - Marble/slate bank hall outside the vault threshold with `createModernFacade` interior glass office partition and morning daylight.

## Cast
- **`burglar`**: Rugged safecracker in dark charcoal moto jacket, black knit beanie, industrial safety goggles, holding oxy-acetylene blowtorch connected to twin floor gas tanks (`X = -0.95, Z = -0.95`).
- **`guard`**: Morning-shift bank security guard in crisp dark-navy uniform shirt, duty belt, silver security badge, peaked security cap, and aluminum flashlight.

## Object Continuity Ledger
- `vault-door`: Starts partially open (`0.95 rad`) -> swings shut & seals (`0.0 rad`, bolts extended `1.0`) at `f141–273` -> stays sealed `f274–1168` -> wheel spins & bolts retract at `f1085–1168` -> swings wide open (`1.32 rad`) at `f1169–1280`.
- `blowtorch`: Held in `burglar` right hand `f0–858` -> ignited roaring flame + 48 deterministic molten sparks `f325–858` -> tumbles to floor (`X = -0.22, Y = 0.06, Z = -1.32`) and extinguishes `f859–933` -> remains extinguished on floor `f934–1280`.
- `o2-monitor`: `O2 = 20.9% / CO = 0 ppm` (`f0–325`) -> drops continuously while flame burns to `O2 = 8.9% / CO = 1850 ppm` (`f858+`).
