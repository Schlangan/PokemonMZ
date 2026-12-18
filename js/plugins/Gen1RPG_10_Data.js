//=============================================================================
// Gen1RPG — Data registries + JSON loading
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [Gen1RPG] 10 Data — species/moves/types registries
 * @author Cursor / Gen1RPG
 * @base Gen1RPG_00_Bootstrap
 * @orderAfter Gen1RPG_00_Bootstrap
 *
 * @help
 * Loads curated Gen-1 JSON from Gen1RPG.dataPath into immutable registries.
 * Runtime battlers never mutate registry records — they clone into BattleState.
 */

(() => {
    "use strict";

    Gen1RPG.assert(window.Gen1RPG, "Bootstrap must load first");

    //--------------------------------------------------------------------------
    // Registry helpers
    //--------------------------------------------------------------------------
    class Registry {
        constructor(name) {
            this.name = name;
            this._byId = Object.create(null);
            this._list = [];
        }

        clear() {
            this._byId = Object.create(null);
            this._list = [];
        }

        register(id, record) {
            Gen1RPG.assert(id, this.name + ": missing id");
            Gen1RPG.assert(!this._byId[id], this.name + ": duplicate id " + id);
            const frozen = Object.freeze(record);
            this._byId[id] = frozen;
            this._list.push(frozen);
            return frozen;
        }

        get(id) {
            return this._byId[id] || null;
        }

        require(id) {
            const record = this.get(id);
            Gen1RPG.assert(record, this.name + ": unknown id " + id);
            return record;
        }

        list() {
            return this._list.slice();
        }

        ids() {
            return Object.keys(this._byId);
        }
    }

    Gen1RPG.Registry = Registry;
    Gen1RPG.Species = new Registry("Species");
    Gen1RPG.Moves = new Registry("Moves");
    Gen1RPG.Types = {
        categories: Object.create(null),
        chart: Object.create(null),
        effectiveness(attackType, defendType) {
            const row = this.chart[attackType];
            if (!row) {
                return 1;
            }
            const value = row[defendType];
            return value === undefined ? 1 : value;
        },
        categoryFor(typeId) {
            return this.categories[typeId] || "physical";
        }
    };

    Gen1RPG.Data = {
        ready: false,
        _pending: 0,
        _errors: []
    };

    //--------------------------------------------------------------------------
    // Loaders
    //--------------------------------------------------------------------------
    function loadJson(url, onSuccess, onError) {
        const xhr = new XMLHttpRequest();
        xhr.open("GET", url);
        xhr.overrideMimeType("application/json");
        xhr.onload = () => {
            if (xhr.status < 400) {
                try {
                    onSuccess(JSON.parse(xhr.responseText));
                } catch (e) {
                    onError(e);
                }
            } else {
                onError(new Error("HTTP " + xhr.status + " for " + url));
            }
        };
        xhr.onerror = () => onError(new Error("Network error for " + url));
        xhr.send();
    }

    function ingestTypes(payload) {
        Gen1RPG.Types.categories = Object.assign(
            Object.create(null),
            payload.categories || {}
        );
        Gen1RPG.Types.chart = Object.create(null);
        const chart = payload.chart || {};
        Object.keys(chart).forEach((atk) => {
            Gen1RPG.Types.chart[atk] = Object.assign(
                Object.create(null),
                chart[atk]
            );
        });
    }

    function ingestSpecies(payload) {
        Gen1RPG.Species.clear();
        (payload.species || []).forEach((raw) => {
            Gen1RPG.Species.register(raw.id, {
                id: raw.id,
                name: raw.name || raw.id,
                types: (raw.types || []).slice(),
                baseStats: Object.assign({}, raw.baseStats),
                learnset: (raw.learnset || []).map((e) => ({
                    level: e.level,
                    move: e.move
                }))
            });
        });
    }

    function ingestMoves(payload) {
        Gen1RPG.Moves.clear();
        (payload.moves || []).forEach((raw) => {
            Gen1RPG.Moves.register(raw.id, {
                id: raw.id,
                name: raw.name || raw.id,
                type: raw.type,
                category: raw.category || "damage",
                power: raw.power || 0,
                accuracy: raw.accuracy == null ? 100 : raw.accuracy,
                pp: raw.pp || 10,
                priority: raw.priority || 0,
                target: raw.target || "opponent",
                highCrit: !!raw.highCrit,
                neverMiss: !!raw.neverMiss,
                effects: (raw.effects || []).map((e) => Object.assign({}, e))
            });
        });
    }

    Gen1RPG.Data.ingest = function(bundle) {
        if (bundle.types) {
            ingestTypes(bundle.types);
        }
        if (bundle.species) {
            ingestSpecies(bundle.species);
        }
        if (bundle.moves) {
            ingestMoves(bundle.moves);
        }
        Gen1RPG.Data.ready = true;
        Gen1RPG.log(
            "Data ready:",
            Gen1RPG.Species.ids().length,
            "species,",
            Gen1RPG.Moves.ids().length,
            "moves"
        );
    };

    Gen1RPG.Data.loadAll = function(onComplete) {
        const path = Gen1RPG.dataPath;
        const files = [
            { name: "types.json", apply: ingestTypes },
            { name: "species.json", apply: ingestSpecies },
            { name: "moves.json", apply: ingestMoves }
        ];
        Gen1RPG.Data._pending = files.length;
        Gen1RPG.Data._errors = [];
        Gen1RPG.Data.ready = false;

        files.forEach((file) => {
            loadJson(
                path + file.name,
                (json) => {
                    file.apply(json);
                    Gen1RPG.Data._pending--;
                    if (Gen1RPG.Data._pending === 0) {
                        Gen1RPG.Data.ready = Gen1RPG.Data._errors.length === 0;
                        if (onComplete) {
                            onComplete(Gen1RPG.Data._errors);
                        }
                        Gen1RPG.log("Data load finished", Gen1RPG.Data._errors);
                    }
                },
                (err) => {
                    Gen1RPG.Data._errors.push(String(err));
                    Gen1RPG.Data._pending--;
                    console.error("[Gen1RPG] Failed to load " + file.name, err);
                    if (Gen1RPG.Data._pending === 0 && onComplete) {
                        onComplete(Gen1RPG.Data._errors);
                    }
                }
            );
        });
    };

    // Kick off load during boot when RM MZ is present.
    if (typeof DataManager !== "undefined" && DataManager.isDatabaseLoaded) {
        const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
        DataManager.isDatabaseLoaded = function() {
            if (!_isDatabaseLoaded.call(this)) {
                return false;
            }
            if (!Gen1RPG.Data._bootStarted) {
                Gen1RPG.Data._bootStarted = true;
                Gen1RPG.Data.loadAll();
            }
            return Gen1RPG.Data.ready || Gen1RPG.Data._errors.length > 0;
        };
    }

    Gen1RPG.log("Data module loaded");
})();
