#!/usr/bin/env node
/**
 * Headless Gen1RPG smoke test — no RPG Maker runtime required.
 * Loads plugin modules with stubs, ingests JSON, runs a fixed-seed duel.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const pluginRoot = path.resolve(root, "..");

function read(file) {
    return fs.readFileSync(file, "utf8");
}

/** Deterministic RNG for reproducible damage checks. */
function makeRng(seed) {
    let s = seed >>> 0;
    return {
        int(maxExclusive) {
            s = (s * 1664525 + 1013904223) >>> 0;
            return s % maxExclusive;
        },
        chance(percentChance) {
            return this.int(100) < percentChance;
        }
    };
}

const sandbox = {
    console,
    window: {},
    Math,
    Object,
    Array,
    JSON,
    String,
    Number,
    Boolean,
    Error,
    XMLHttpRequest: undefined,
    PluginManager: {
        parameters() {
            return {
                dataPath: "js/plugins/Gen1RPG/data/",
                debugLog: "false"
            };
        },
        registerCommand() {}
    }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;

const context = vm.createContext(sandbox);

function loadPlugin(name) {
    const code = read(path.join(pluginRoot, name));
    vm.runInContext(code, context, { filename: name });
}

loadPlugin("Gen1RPG_00_Bootstrap.js");
loadPlugin("Gen1RPG_10_Data.js");
loadPlugin("Gen1RPG_20_Formulas.js");
loadPlugin("Gen1RPG_30_Effects.js");
loadPlugin("Gen1RPG_40_BattleCore.js");
// UI/Commands intentionally skipped — they require RM MZ globals.

const Gen1RPG = sandbox.Gen1RPG;
const dataDir = path.join(root, "data");

Gen1RPG.Data.ingest({
    types: JSON.parse(read(path.join(dataDir, "types.json"))),
    species: JSON.parse(read(path.join(dataDir, "species.json"))),
    moves: JSON.parse(read(path.join(dataDir, "moves.json")))
});

const rng = makeRng(42);
const battle = Gen1RPG.createDemoBattle({ rng });

// Forced first-principles damage check (no variance / no crit).
const atk = battle.player;
const def = battle.enemy;
const ember = Gen1RPG.Moves.require("ember");
const forced = Gen1RPG.Formulas.calcDamage(ember, atk, def, {
    rng,
    forcedCritical: false,
    forcedVariance: 1
});

if (forced.effectiveness !== 0.5) {
    throw new Error(
        "Expected Water resist Fire (0.5), got " + forced.effectiveness
    );
}
if (forced.damage < 1) {
    throw new Error("Expected positive damage, got " + forced.damage);
}

let turns = 0;
while (!battle.over && turns < 40) {
    // Always use Ember (slot 2) for player; enemy AI picks.
    battle.executeTurn(2);
    turns++;
}

const snap = battle.snapshot();
if (!snap.over) {
    throw new Error("Battle did not finish within 40 turns");
}

console.log(
    JSON.stringify(
        {
            ok: true,
            turns: snap.turn,
            winner: snap.winner,
            sampleDamage: forced.damage,
            effectiveness: forced.effectiveness,
            effectsRegistered: Gen1RPG.Effects.ids(),
            species: Gen1RPG.Species.ids().length,
            moves: Gen1RPG.Moves.ids().length,
            lastLog: snap.log.slice(-6)
        },
        null,
        2
    )
);
