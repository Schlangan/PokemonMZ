//=============================================================================
// Gen1RPG — Gen-1 battle formulas (pure functions)
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [Gen1RPG] 20 Formulas — stats, type chart, accuracy, crit, damage
 * @author Cursor / Gen1RPG
 * @base Gen1RPG_10_Data
 * @orderAfter Gen1RPG_10_Data
 *
 * @help
 * Pure Gen-1 math used by BattleCore. No scene/UI dependencies.
 *
 * Damage (RBY-style):
 *   floor( ((2*L*C/5 + 2) * Power * A/D) / 50 + 2 ) * STAB * Type * Variance
 * Crit uses unmodified Attack/Defense (stages ignored).
 * Type category (physical vs special) is determined by move type in Gen 1.
 */

(() => {
    "use strict";

    Gen1RPG.assert(window.Gen1RPG && Gen1RPG.Types, "Data module required");

    const STAGE_MULT = {
        "-6": 25 / 100,
        "-5": 28 / 100,
        "-4": 33 / 100,
        "-3": 40 / 100,
        "-2": 50 / 100,
        "-1": 66 / 100,
        "0": 1,
        "1": 1.5,
        "2": 2,
        "3": 2.5,
        "4": 3,
        "5": 3.5,
        "6": 4
    };

    const ACC_EVA_MULT = {
        "-6": 33 / 100,
        "-5": 36 / 100,
        "-4": 43 / 100,
        "-3": 50 / 100,
        "-2": 60 / 100,
        "-1": 75 / 100,
        "0": 1,
        "1": 133 / 100,
        "2": 166 / 100,
        "3": 2,
        "4": 233 / 100,
        "5": 266 / 100,
        "6": 3
    };

    Gen1RPG.Formulas = {
        clampStage(stage) {
            return Math.max(-6, Math.min(6, stage | 0));
        },

        stageMultiplier(stage) {
            return STAGE_MULT[String(this.clampStage(stage))];
        },

        accuracyStageMultiplier(stage) {
            return ACC_EVA_MULT[String(this.clampStage(stage))];
        },

        /**
         * Gen-1 in-battle stat (DV/IV omitted in this slice — uses fixed mid IV=8, EV=0).
         * HP: floor((2*base+IV+floor(EV/4))*level/100) + level + 10
         * Other: floor((2*base+IV+floor(EV/4))*level/100) + 5
         */
        calcStat(base, level, isHp, iv, ev) {
            iv = iv == null ? 8 : iv;
            ev = ev == null ? 0 : ev;
            const inner = Math.floor(
                ((2 * base + iv + Math.floor(ev / 4)) * level) / 100
            );
            return isHp ? inner + level + 10 : inner + 5;
        },

        typeEffectiveness(moveType, defenderTypes) {
            let mult = 1;
            (defenderTypes || []).forEach((defType) => {
                mult *= Gen1RPG.Types.effectiveness(moveType, defType);
            });
            return mult;
        },

        /**
         * Gen-1 accuracy: floor(moveAcc * accStage / evaStage) then roll 0-255.
         * Returns { hit, threshold, roll }.
         */
        accuracyCheck(move, attacker, defender, rng) {
            rng = rng || Gen1RPG.rng;
            if (move.neverMiss) {
                return { hit: true, threshold: 255, roll: 0 };
            }
            const accStage = this.accuracyStageMultiplier(
                (attacker.stages && attacker.stages.accuracy) || 0
            );
            const evaStage = this.accuracyStageMultiplier(
                (defender.stages && defender.stages.evasion) || 0
            );
            let threshold = Math.floor((move.accuracy * accStage) / evaStage);
            threshold = Math.floor((threshold * 255) / 100);
            if (threshold > 255) {
                threshold = 255;
            }
            if (threshold < 1) {
                threshold = 1;
            }
            const roll = rng.int(256);
            return { hit: roll < threshold, threshold, roll };
        },

        /**
         * Gen-1 crit: threshold = floor(speed / 2) [*8 if high crit], cap 255.
         * Uses base (unboosted) Speed.
         */
        criticalCheck(move, attacker, rng) {
            rng = rng || Gen1RPG.rng;
            if (!move.power) {
                return { critical: false, threshold: 0, roll: 255 };
            }
            const factor = move.highCrit ? 8 : 1;
            let threshold = Math.floor((attacker.stats.spd * factor) / 2);
            if (threshold > 255) {
                threshold = 255;
            }
            if (threshold < 0) {
                threshold = 0;
            }
            const roll = rng.int(256);
            return { critical: roll < threshold, threshold, roll };
        },

        /** Gen-1 damage variance: (217..255)/255 */
        variance(rng) {
            rng = rng || Gen1RPG.rng;
            return (rng.int(39) + 217) / 255;
        },

        /**
         * Full Gen-1 damage calculation.
         * @returns {{ damage, critical, effectiveness, stab, variance, category }}
         */
        calcDamage(move, attacker, defender, options) {
            options = options || {};
            const rng = options.rng || Gen1RPG.rng;
            const forcedCrit = options.forcedCritical;
            const forcedVariance = options.forcedVariance;

            if (!move.power || move.category === "status") {
                return {
                    damage: 0,
                    critical: false,
                    effectiveness: 1,
                    stab: 1,
                    variance: 1,
                    category: "status"
                };
            }

            const category = Gen1RPG.Types.categoryFor(move.type);
            const critInfo =
                forcedCrit == null
                    ? this.criticalCheck(move, attacker, rng)
                    : { critical: !!forcedCrit, threshold: 0, roll: 0 };
            const critical = critInfo.critical;
            const critCoef = critical ? 2 : 1;

            let attack;
            let defense;
            if (category === "physical") {
                attack = critical
                    ? attacker.stats.atk
                    : Math.floor(
                          attacker.stats.atk *
                              this.stageMultiplier(attacker.stages.atk || 0)
                      );
                defense = critical
                    ? defender.stats.def
                    : Math.floor(
                          defender.stats.def *
                              this.stageMultiplier(defender.stages.def || 0)
                      );
                // Gen-1: burn halves physical attack
                if (attacker.status === "burn" && !critical) {
                    attack = Math.max(1, Math.floor(attack / 2));
                }
            } else {
                attack = critical
                    ? attacker.stats.spc
                    : Math.floor(
                          attacker.stats.spc *
                              this.stageMultiplier(attacker.stages.spc || 0)
                      );
                defense = critical
                    ? defender.stats.spc
                    : Math.floor(
                          defender.stats.spc *
                              this.stageMultiplier(defender.stages.spc || 0)
                      );
            }
            attack = Math.max(1, attack);
            defense = Math.max(1, defense);

            const level = attacker.level;
            const stab = (attacker.types || []).includes(move.type) ? 1.5 : 1;
            const effectiveness = this.typeEffectiveness(
                move.type,
                defender.types
            );
            if (effectiveness === 0) {
                return {
                    damage: 0,
                    critical,
                    effectiveness: 0,
                    stab,
                    variance: 1,
                    category,
                    critInfo
                };
            }

            const variance =
                forcedVariance == null ? this.variance(rng) : forcedVariance;

            let damage = Math.floor(
                ((((2 * level * critCoef) / 5 + 2) *
                    move.power *
                    attack) /
                    defense) /
                    50 +
                    2
            );
            damage = Math.floor(damage * stab);
            damage = Math.floor(damage * effectiveness);
            damage = Math.floor(damage * variance);
            if (damage < 1) {
                damage = 1;
            }

            return {
                damage,
                critical,
                effectiveness,
                stab,
                variance,
                category,
                critInfo,
                attack,
                defense
            };
        }
    };

    Gen1RPG.log("Formulas module loaded");
})();
