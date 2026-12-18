//=============================================================================
// Gen1RPG — Effect registry (extensible move secondary effects)
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [Gen1RPG] 30 Effects — registry for status / stages / seed / recoil
 * @author Cursor / Gen1RPG
 * @base Gen1RPG_20_Formulas
 * @orderAfter Gen1RPG_20_Formulas
 *
 * @help
 * Effects are registered by id and invoked with a context object:
 *   { battle, user, target, move, effect, rng, messages }
 *
 * Handlers return a small result object; they never touch RM scenes directly.
 * Add new effects with Gen1RPG.Effects.register(id, handler) without editing
 * the battle loop.
 */

(() => {
    "use strict";

    Gen1RPG.assert(window.Gen1RPG && Gen1RPG.Formulas, "Formulas required");

    const handlers = Object.create(null);

    Gen1RPG.Effects = {
        register(id, handler) {
            Gen1RPG.assert(id, "Effect id required");
            Gen1RPG.assert(typeof handler === "function", "Handler must be fn");
            handlers[id] = handler;
        },

        has(id) {
            return !!handlers[id];
        },

        ids() {
            return Object.keys(handlers);
        },

        /**
         * Run one effect definition from move data.
         * @returns {{ applied: boolean, messages?: string[] }}
         */
        apply(effectDef, ctx) {
            const id = effectDef.id;
            const handler = handlers[id];
            if (!handler) {
                console.warn("[Gen1RPG] Unknown effect:", id);
                return { applied: false, messages: ["Unknown effect: " + id] };
            }
            const chance = effectDef.chance == null ? 100 : effectDef.chance;
            const rng = ctx.rng || Gen1RPG.rng;
            if (chance < 100 && !rng.chance(chance)) {
                return { applied: false, messages: [] };
            }
            const local = Object.assign({}, ctx, { effect: effectDef, rng });
            return handler(local) || { applied: false };
        },

        /** Apply every effect on a move after a successful hit. */
        applyMoveEffects(move, ctx) {
            const results = [];
            (move.effects || []).forEach((effectDef) => {
                results.push(this.apply(effectDef, ctx));
            });
            return results;
        }
    };

    function resolveSide(ctx, sideName) {
        if (sideName === "user") {
            return ctx.user;
        }
        return ctx.target;
    }

    function canReceiveStatus(battler, status) {
        if (!battler || battler.hp <= 0) {
            return false;
        }
        if (battler.status) {
            return false; // Gen-1: one major status
        }
        if (status === "poison" && battler.types.includes("poison")) {
            return false;
        }
        if (status === "burn" && battler.types.includes("fire")) {
            return false;
        }
        if (
            status === "paralysis" &&
            battler.types.includes("ground") &&
            false
        ) {
            // Thunder Wave vs Ground is handled by type immunity on the move hit;
            // leave type-based para immunity off for non-electric sources.
        }
        if (status === "freeze" && battler.types.includes("ice")) {
            return false;
        }
        return true;
    }

    //--------------------------------------------------------------------------
    // Built-in effects for the vertical slice
    //--------------------------------------------------------------------------
    Gen1RPG.Effects.register("status", (ctx) => {
        const side = resolveSide(ctx, ctx.effect.target || "opponent");
        const status = ctx.effect.status;
        if (!canReceiveStatus(side, status)) {
            return { applied: false, messages: [] };
        }
        // Electric types are immune to paralysis in later gens; Gen1 TWave hits them.
        side.status = status;
        if (status === "sleep") {
            side.sleepTurns = 1 + ctx.rng.int(3); // 1–3 remaining wake checks
        }
        const labels = {
            burn: " was burned!",
            poison: " was poisoned!",
            paralysis: " is paralyzed! It may be unable to move!",
            sleep: " fell asleep!",
            freeze: " was frozen solid!"
        };
        return {
            applied: true,
            messages: [side.name + (labels[status] || " got " + status + "!")]
        };
    });

    Gen1RPG.Effects.register("statStage", (ctx) => {
        const side = resolveSide(ctx, ctx.effect.target || "opponent");
        const stat = ctx.effect.stat;
        const stages = ctx.effect.stages | 0;
        if (!side.stages || side.stages[stat] === undefined) {
            // accuracy/evasion always exist on battler stages
            if (stat !== "accuracy" && stat !== "evasion") {
                return { applied: false };
            }
        }
        const before = side.stages[stat] || 0;
        const after = Gen1RPG.Formulas.clampStage(before + stages);
        if (after === before) {
            return {
                applied: false,
                messages: [
                    side.name +
                        "'s " +
                        stat +
                        " won't go any " +
                        (stages > 0 ? "higher!" : "lower!")
                ]
            };
        }
        side.stages[stat] = after;
        const verb =
            Math.abs(stages) >= 2
                ? stages > 0
                    ? "sharply rose"
                    : "sharply fell"
                : stages > 0
                  ? "rose"
                  : "fell";
        return {
            applied: true,
            messages: [side.name + "'s " + stat + " " + verb + "!"]
        };
    });

    Gen1RPG.Effects.register("seed", (ctx) => {
        const side = resolveSide(ctx, ctx.effect.target || "opponent");
        if (side.types.includes("grass")) {
            return { applied: false, messages: ["It doesn't affect " + side.name + "..."] };
        }
        if (side.seeded) {
            return { applied: false, messages: [] };
        }
        side.seeded = true;
        return {
            applied: true,
            messages: [side.name + " was seeded!"]
        };
    });

    Gen1RPG.Effects.register("recoil", (ctx) => {
        const side = resolveSide(ctx, ctx.effect.target || "user");
        const dealt = ctx.lastDamage || 0;
        const fraction = ctx.effect.fraction || 2;
        let recoil = Math.floor(dealt / fraction);
        if (recoil < 1 && dealt > 0) {
            recoil = 1;
        }
        side.hp = Math.max(0, side.hp - recoil);
        return {
            applied: recoil > 0,
            messages: recoil > 0 ? [side.name + " is hit with recoil!"] : []
        };
    });

    Gen1RPG.log("Effects module loaded:", Gen1RPG.Effects.ids().join(", "));
})();
