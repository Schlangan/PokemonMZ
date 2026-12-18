//=============================================================================
// Gen1RPG — Plugin commands
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [Gen1RPG] 90 Commands — Start Demo Battle
 * @author Cursor / Gen1RPG
 * @base Gen1RPG_50_UI
 * @orderAfter Gen1RPG_50_UI
 *
 * @command startDemoBattle
 * @text Start Demo Battle
 * @desc Opens Scene_Gen1Battle with a curated Charmander vs Squirtle duel.
 *
 * @arg playerSpecies
 * @text Player species id
 * @default charmander
 *
 * @arg enemySpecies
 * @text Enemy species id
 * @default squirtle
 *
 * @arg playerLevel
 * @text Player level
 * @type number
 * @default 10
 *
 * @arg enemyLevel
 * @text Enemy level
 * @type number
 * @default 10
 *
 * @help
 * Plugin command "Start Demo Battle" pushes Scene_Gen1Battle.
 * Requires Gen1RPG data JSON to be reachable at the configured dataPath.
 */

(() => {
    "use strict";

    if (typeof PluginManager === "undefined" || !PluginManager.registerCommand) {
        return;
    }

    PluginManager.registerCommand("Gen1RPG_90_Commands", "startDemoBattle", (args) => {
        Gen1RPG.startDemoBattle({
            playerSpecies: args.playerSpecies || "charmander",
            enemySpecies: args.enemySpecies || "squirtle",
            playerLevel: Number(args.playerLevel || 10),
            enemyLevel: Number(args.enemyLevel || 10)
        });
    });

    Gen1RPG.log("Commands module loaded");
})();
