//=============================================================================
// Gen1RPG — Battle core (runtime state + turn loop)
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [Gen1RPG] 40 BattleCore — battlers, turn order, end-of-turn status
 * @author Cursor / Gen1RPG
 * @base Gen1RPG_30_Effects
 * @orderAfter Gen1RPG_30_Effects
 *
 * @help
 * Separates immutable data (registries) from mutable runtime (BattleBattler /
 * BattleEngine). UI reads messages/events; it does not compute damage.
 */

(() => {
    "use strict";

    Gen1RPG.assert(window.Gen1RPG && Gen1RPG.Effects, "Effects required");

    //--------------------------------------------------------------------------
    // Runtime battler
    //--------------------------------------------------------------------------
    class BattleBattler {
        /**
         * @param {object} opts { speciesId, level, moves?, name?, ivs?, evs? }
         */
        constructor(opts) {
            const species = Gen1RPG.Species.require(opts.speciesId);
            this.speciesId = species.id;
            this.name = opts.name || species.name;
            this.types = species.types.slice();
            this.level = opts.level || 5;
            this.stages = {
                atk: 0,
                def: 0,
                spc: 0,
                spd: 0,
                accuracy: 0,
                evasion: 0
            };
            this.status = null;
            this.sleepTurns = 0;
            this.seeded = false;
            this.stats = this._buildStats(species, opts.ivs, opts.evs);
            this.maxHp = this.stats.hp;
            this.hp = this.maxHp;
            this.moves = this._buildMoves(species, opts.moves);
            this.side = opts.side || "player";
        }

        _buildStats(species, ivs, evs) {
            ivs = ivs || {};
            evs = evs || {};
            const F = Gen1RPG.Formulas;
            const bs = species.baseStats;
            return {
                hp: F.calcStat(bs.hp, this.level, true, ivs.hp, evs.hp),
                atk: F.calcStat(bs.atk, this.level, false, ivs.atk, evs.atk),
                def: F.calcStat(bs.def, this.level, false, ivs.def, evs.def),
                spc: F.calcStat(bs.spc, this.level, false, ivs.spc, evs.spc),
                spd: F.calcStat(bs.spd, this.level, false, ivs.spd, evs.spd)
            };
        }

        _buildMoves(species, moveIds) {
            let ids = moveIds;
            if (!ids || !ids.length) {
                ids = species.learnset
                    .filter((e) => e.level <= this.level)
                    .map((e) => e.move)
                    .slice(-4);
            }
            if (!ids.length) {
                ids = ["tackle"];
            }
            return ids.map((id) => {
                const def = Gen1RPG.Moves.require(id);
                return {
                    id: def.id,
                    pp: def.pp,
                    maxPp: def.pp
                };
            });
        }

        isFainted() {
            return this.hp <= 0;
        }

        getMoveDef(slot) {
            const known = this.moves[slot];
            if (!known) {
                return null;
            }
            return Gen1RPG.Moves.require(known.id);
        }

        effectiveSpeed() {
            let spd = Math.floor(
                this.stats.spd *
                    Gen1RPG.Formulas.stageMultiplier(this.stages.spd || 0)
            );
            if (this.status === "paralysis") {
                spd = Math.max(1, Math.floor(spd / 4)); // Gen-1 para: /4
            }
            return Math.max(1, spd);
        }
    }

    Gen1RPG.BattleBattler = BattleBattler;

    //--------------------------------------------------------------------------
    // Battle engine
    //--------------------------------------------------------------------------
    class BattleEngine {
        /**
         * @param {BattleBattler} player
         * @param {BattleBattler} enemy
         * @param {{ rng?: object }} options
         */
        constructor(player, enemy, options) {
            options = options || {};
            this.player = player;
            this.enemy = enemy;
            this.player.side = "player";
            this.enemy.side = "enemy";
            this.rng = options.rng || Gen1RPG.rng;
            this.turn = 0;
            this.over = false;
            this.winner = null;
            this.log = [];
            this.events = []; // structured events for UI
        }

        push(msg, event) {
            this.log.push(msg);
            if (event) {
                this.events.push(event);
            }
        }

        opponentOf(battler) {
            return battler === this.player ? this.enemy : this.player;
        }

        /**
         * Execute one full turn.
         * @param {number} playerMoveSlot
         * @param {number} [enemyMoveSlot] — if omitted, AI picks first damaging move
         */
        executeTurn(playerMoveSlot, enemyMoveSlot) {
            if (this.over) {
                return this.snapshot();
            }
            this.turn++;
            this.events = [];

            if (enemyMoveSlot == null) {
                enemyMoveSlot = this._chooseEnemyMove();
            }

            const actions = [
                { battler: this.player, slot: playerMoveSlot },
                { battler: this.enemy, slot: enemyMoveSlot }
            ];
            actions.sort((a, b) => this._compareOrder(a, b));

            for (const action of actions) {
                if (this.over) {
                    break;
                }
                if (action.battler.isFainted()) {
                    continue;
                }
                this._performMove(action.battler, action.slot);
                this._checkFaint(this.opponentOf(action.battler));
                this._checkFaint(action.battler);
            }

            if (!this.over) {
                this._endOfTurn(this.player);
                this._endOfTurn(this.enemy);
                this._checkFaint(this.player);
                this._checkFaint(this.enemy);
            }

            return this.snapshot();
        }

        _compareOrder(a, b) {
            const moveA = a.battler.getMoveDef(a.slot);
            const moveB = b.battler.getMoveDef(b.slot);
            const prioA = (moveA && moveA.priority) || 0;
            const prioB = (moveB && moveB.priority) || 0;
            if (prioA !== prioB) {
                return prioB - prioA;
            }
            const spdA = a.battler.effectiveSpeed();
            const spdB = b.battler.effectiveSpeed();
            if (spdA !== spdB) {
                return spdB - spdA;
            }
            // Speed tie: random
            return this.rng.int(2) === 0 ? -1 : 1;
        }

        _chooseEnemyMove() {
            for (let i = 0; i < this.enemy.moves.length; i++) {
                const def = this.enemy.getMoveDef(i);
                if (def && def.power > 0 && this.enemy.moves[i].pp > 0) {
                    return i;
                }
            }
            return 0;
        }

        _canAct(battler) {
            if (battler.status === "sleep") {
                if (battler.sleepTurns <= 0) {
                    battler.status = null;
                    this.push(battler.name + " woke up!", {
                        type: "statusClear",
                        side: battler.side
                    });
                    return true;
                }
                battler.sleepTurns--;
                this.push(battler.name + " is fast asleep!", {
                    type: "cantMove",
                    reason: "sleep",
                    side: battler.side
                });
                return false;
            }
            if (battler.status === "freeze") {
                if (this.rng.chance(25)) {
                    battler.status = null;
                    this.push(battler.name + " thawed out!", {
                        type: "statusClear",
                        side: battler.side
                    });
                    return true;
                }
                this.push(battler.name + " is frozen solid!", {
                    type: "cantMove",
                    reason: "freeze",
                    side: battler.side
                });
                return false;
            }
            if (battler.status === "paralysis") {
                if (this.rng.chance(25)) {
                    this.push(battler.name + " is paralyzed! It can't move!", {
                        type: "cantMove",
                        reason: "paralysis",
                        side: battler.side
                    });
                    return false;
                }
            }
            return true;
        }

        _performMove(user, slot) {
            // Gen-1: sleep/freeze/para checks happen before the move resolves.
            if (!this._canAct(user)) {
                return;
            }

            const known = user.moves[slot];
            let move = user.getMoveDef(slot);
            if (!known || !move || known.pp <= 0) {
                move = Gen1RPG.Moves.require("struggle");
                this.push(user.name + " has no PP left! It used Struggle!");
            } else {
                known.pp--;
                this.push(user.name + " used " + move.name + "!", {
                    type: "move",
                    side: user.side,
                    moveId: move.id
                });
            }

            const target = this.opponentOf(user);
            const acc = Gen1RPG.Formulas.accuracyCheck(
                move,
                user,
                target,
                this.rng
            );
            if (!acc.hit) {
                this.push(user.name + "'s attack missed!", {
                    type: "miss",
                    side: user.side
                });
                return;
            }

            const dmgInfo = Gen1RPG.Formulas.calcDamage(move, user, target, {
                rng: this.rng
            });

            if (move.category !== "status" && move.power > 0) {
                if (dmgInfo.effectiveness === 0) {
                    this.push("It doesn't affect " + target.name + "...", {
                        type: "immune",
                        side: target.side
                    });
                    return;
                }
                target.hp = Math.max(0, target.hp - dmgInfo.damage);
                this.push(
                    target.name + " took " + dmgInfo.damage + " damage!",
                    {
                        type: "damage",
                        side: target.side,
                        amount: dmgInfo.damage,
                        critical: dmgInfo.critical,
                        effectiveness: dmgInfo.effectiveness
                    }
                );
                if (dmgInfo.critical) {
                    this.push("A critical hit!");
                }
                if (dmgInfo.effectiveness > 1) {
                    this.push("It's super effective!");
                } else if (dmgInfo.effectiveness < 1) {
                    this.push("It's not very effective...");
                }
            }

            const effectResults = Gen1RPG.Effects.applyMoveEffects(move, {
                battle: this,
                user,
                target,
                move,
                rng: this.rng,
                lastDamage: dmgInfo.damage || 0
            });
            effectResults.forEach((r) => {
                (r.messages || []).forEach((m) => this.push(m, { type: "effect" }));
            });
        }

        _endOfTurn(battler) {
            if (battler.isFainted()) {
                return;
            }
            if (battler.status === "burn" || battler.status === "poison") {
                const chip = Math.max(1, Math.floor(battler.maxHp / 16));
                battler.hp = Math.max(0, battler.hp - chip);
                this.push(
                    battler.name +
                        " is hurt by " +
                        battler.status +
                        "! (" +
                        chip +
                        ")",
                    { type: "residual", side: battler.side, amount: chip }
                );
            }
            if (battler.seeded && !battler.isFainted()) {
                const drain = Math.max(1, Math.floor(battler.maxHp / 16));
                battler.hp = Math.max(0, battler.hp - drain);
                const foe = this.opponentOf(battler);
                if (!foe.isFainted()) {
                    foe.hp = Math.min(foe.maxHp, foe.hp + drain);
                }
                this.push(battler.name + "'s health is sapped by Leech Seed!", {
                    type: "seed",
                    side: battler.side,
                    amount: drain
                });
            }
        }

        _checkFaint(battler) {
            if (!battler.isFainted() || this.over) {
                return;
            }
            this.push(battler.name + " fainted!", {
                type: "faint",
                side: battler.side
            });
            this.over = true;
            this.winner = battler === this.player ? "enemy" : "player";
        }

        snapshot() {
            return {
                turn: this.turn,
                over: this.over,
                winner: this.winner,
                log: this.log.slice(),
                events: this.events.slice(),
                player: this._publicBattler(this.player),
                enemy: this._publicBattler(this.enemy)
            };
        }

        _publicBattler(b) {
            return {
                name: b.name,
                speciesId: b.speciesId,
                level: b.level,
                hp: b.hp,
                maxHp: b.maxHp,
                status: b.status,
                types: b.types.slice(),
                moves: b.moves.map((m) => ({
                    id: m.id,
                    name: Gen1RPG.Moves.require(m.id).name,
                    pp: m.pp,
                    maxPp: m.maxPp
                }))
            };
        }
    }

    Gen1RPG.BattleEngine = BattleEngine;

    /** Convenience factory for the demo duel. */
    Gen1RPG.createDemoBattle = function(options) {
        options = options || {};
        const player = new BattleBattler({
            speciesId: options.playerSpecies || "charmander",
            level: options.playerLevel || 10,
            moves: options.playerMoves || ["scratch", "growl", "ember"]
        });
        const enemy = new BattleBattler({
            speciesId: options.enemySpecies || "squirtle",
            level: options.enemyLevel || 10,
            moves: options.enemyMoves || ["tackle", "tailWhip", "bubble"]
        });
        return new BattleEngine(player, enemy, options);
    };

    Gen1RPG.log("BattleCore module loaded");
})();
