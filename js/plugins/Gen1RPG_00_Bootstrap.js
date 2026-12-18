//=============================================================================
// Gen1RPG — Bootstrap (AI redesign foundation for Gen-1 battles in RPG Maker MZ)
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [Gen1RPG] 00 Bootstrap — namespace, params, load order root
 * @author Cursor / Gen1RPG
 *
 * @param dataPath
 * @text Data path
 * @desc Folder (relative to project root) containing types/species/moves JSON.
 * @default js/plugins/Gen1RPG/data/
 *
 * @param debugLog
 * @text Debug logging
 * @type boolean
 * @default false
 *
 * @help
 * ============================================================================
 * Gen1RPG — First-generation battle foundation (from-scratch redesign)
 * ============================================================================
 *
 * Load plugins in this order (Plugin Manager):
 *   1. Gen1RPG_00_Bootstrap
 *   2. Gen1RPG_10_Data
 *   3. Gen1RPG_20_Formulas
 *   4. Gen1RPG_30_Effects
 *   5. Gen1RPG_40_BattleCore
 *   6. Gen1RPG_50_UI
 *   7. Gen1RPG_90_Commands
 *
 * This package is intentionally NOT a drop-in replacement for PokemonMZ_Core_*.
 * It ships a vertical slice: data registries, Gen-1 damage math, effect registry,
 * turn loop, and RM MZ scene/window/sprite hooks for a demo battle.
 *
 * Plugin command: Start Demo Battle (see Gen1RPG_90_Commands).
 */

(() => {
    "use strict";

    const PLUGIN_NAME = "Gen1RPG_00_Bootstrap";
    const params = PluginManager.parameters(PLUGIN_NAME);

    window.Gen1RPG = window.Gen1RPG || {};

    Gen1RPG.VERSION = "0.1.0";
    Gen1RPG.PLUGIN_NAME = PLUGIN_NAME;
    Gen1RPG.dataPath = String(params.dataPath || "js/plugins/Gen1RPG/data/");
    if (!Gen1RPG.dataPath.endsWith("/")) {
        Gen1RPG.dataPath += "/";
    }
    Gen1RPG.debugLog = String(params.debugLog) === "true";

    Gen1RPG.log = function(...args) {
        if (Gen1RPG.debugLog) {
            console.log("[Gen1RPG]", ...args);
        }
    };

    Gen1RPG.assert = function(condition, message) {
        if (!condition) {
            throw new Error("[Gen1RPG] " + message);
        }
    };

    /** Shared RNG so headless tests can inject a deterministic source. */
    Gen1RPG.rng = {
        /** Inclusive integer in [0, maxExclusive). */
        int(maxExclusive) {
            if (typeof Math.randomInt === "function") {
                return Math.randomInt(maxExclusive);
            }
            return Math.floor(Math.random() * maxExclusive);
        },
        /** True with percentChance in [0, 100]. */
        chance(percentChance) {
            return this.int(100) < percentChance;
        }
    };

    Gen1RPG.log("Bootstrap ready v" + Gen1RPG.VERSION);
})();
