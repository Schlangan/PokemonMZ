# Gen1RPG — From-scratch Gen-1 battle foundation for RPG Maker MZ

**Version:** 0.1.0 (vertical slice)  
**Not** a fork or continuation of `PokemonMZ_Core_*`. Formulas and Gen-1 rules were studied for reference; architecture, registries, and file layout are a new design.

## What this milestone includes

| Area | Status |
|------|--------|
| Plugin bootstrap + params | Done |
| JSON data load + Species/Moves/Types registries | Done (curated subset) |
| Gen-1 damage, type chart, accuracy, crit, STAB, variance | Done |
| Effect registry (`status`, `statStage`, `seed`, `recoil`) | Done / extensible |
| Turn loop (priority, speed, status can-act, residuals) | Done |
| `Scene_Gen1Battle` + log/move/status windows + battler sprites | Done (conceptual UI) |
| Full party / bag / overworld / catching / breeding | **Deferred** |
| All 151 species + full move/effect catalog | **Deferred** |
| Animations, cries, trainer AI depth | **Deferred** |
| Feature parity with PokemonMZ | **Not a goal of this PR** |

## Plugin load order (RPG Maker MZ)

In **Tools → Plugin Manager**, enable these files **in order** (top → bottom):

1. `Gen1RPG_00_Bootstrap.js`
2. `Gen1RPG_10_Data.js`
3. `Gen1RPG_20_Formulas.js`
4. `Gen1RPG_30_Effects.js`
5. `Gen1RPG_40_BattleCore.js`
6. `Gen1RPG_50_UI.js`
7. `Gen1RPG_90_Commands.js`

Copy the folder `js/plugins/Gen1RPG/` (including `data/*.json`) into your MZ project so the default data path resolves:

```
js/plugins/Gen1RPG/data/types.json
js/plugins/Gen1RPG/data/species.json
js/plugins/Gen1RPG/data/moves.json
```

Optional: set Bootstrap parameter **Data path** if you relocate JSON.

### Start a demo battle

Use plugin command **Start Demo Battle** (from `Gen1RPG_90_Commands`), or in a script call:

```javascript
Gen1RPG.startDemoBattle({ playerSpecies: "charmander", enemySpecies: "squirtle" });
```

## Architecture (data vs runtime)

```
Gen1RPG
├── Registries (immutable)     Species / Moves / Types
├── Formulas (pure)            damage, accuracy, crit, stages
├── Effects (registry)         secondary effects by id
├── BattleCore (runtime)       BattleBattler + BattleEngine
└── UI (RM MZ hooks)           Scene / Window / Sprite adapters
```

- **Data** records are frozen in registries and never mutated mid-battle.
- **Runtime** `BattleBattler` clones stats/moves/stages/status.
- **Effects** are registered by id; new move behaviors should extend the registry, not the turn loop.
- **UI** consumes `snapshot()` / message log; it does not re-implement damage math.

## Curated demo data

Species: Bulbasaur, Charmander, Squirtle, Pikachu, Rattata, Pidgey.  
Moves: a small Gen-1 set covering damage, status, stages, seed, and Struggle.

## Headless smoke test

From the repo root (no RPG Maker required):

```bash
node js/plugins/Gen1RPG/tools/smoke_battle.js
```

## Relation to uploaded RM MZ core

This slice aliases standard MZ patterns (`Scene_Base`, `Window_*`, `PluginManager`, `DataManager.isDatabaseLoaded`) studied from the Project store `rmmz_*.js` uploads. Vendor libs (`pixi.js`, etc.) are **not** committed here; use your MZ project’s copies.

## Next milestones (suggested)

1. Expand species/moves JSON toward Kanto completeness  
2. Register remaining Gen-1 move effects (multi-hit, OHKO, recharge, etc.)  
3. Party + switching + faint replacement  
4. Replace placeholder sprites with PokemonMZ art paths  
5. Optional bridge/adapters to compare outcomes against PokemonMZ battles  
