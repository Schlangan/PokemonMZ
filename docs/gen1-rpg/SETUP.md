# Gen1RPG setup in RPG Maker MZ

## 1. Copy files into your MZ project

From this repository, copy into your project:

- All `js/plugins/Gen1RPG_*.js` files → `js/plugins/`
- Folder `js/plugins/Gen1RPG/` (especially `data/*.json`) → `js/plugins/Gen1RPG/`

You do **not** need to disable `PokemonMZ_Core_*` to try Gen1RPG; namespaces do not collide (`Gen1RPG` vs `PokemonMZ`). Running both battle systems in one event flow is unsupported in this slice.

## 2. Plugin Manager order

Enable, top to bottom:

1. Gen1RPG_00_Bootstrap  
2. Gen1RPG_10_Data  
3. Gen1RPG_20_Formulas  
4. Gen1RPG_30_Effects  
5. Gen1RPG_40_BattleCore  
6. Gen1RPG_50_UI  
7. Gen1RPG_90_Commands  

## 3. Start the demo

Create an event → Plugin Command → **Start Demo Battle**.

Or Script:

```javascript
Gen1RPG.startDemoBattle();
```

## 4. RM MZ core reference

Project store uploads (`rmmz_core.js`, `rmmz_managers.js`, `rmmz_objects.js`, `rmmz_scenes.js`, `rmmz_sprites.js`, `rmmz_windows.js`) were used to align hooks with stock MZ APIs. Keep using your engine’s built-in `js/rmmz_*.js` in a real project—do not replace them with this plugin package.

## Implemented vs deferred

See [js/plugins/Gen1RPG/README.md](../../js/plugins/Gen1RPG/README.md).
