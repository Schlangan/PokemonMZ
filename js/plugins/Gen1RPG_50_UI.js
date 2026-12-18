//=============================================================================
// Gen1RPG — Scene / Window / Sprite hooks (RM MZ architecture proof)
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [Gen1RPG] 50 UI — Scene_Gen1Battle + windows/sprites
 * @author Cursor / Gen1RPG
 * @base Gen1RPG_40_BattleCore
 * @orderAfter Gen1RPG_40_BattleCore
 *
 * @help
 * Proves the battle engine can drive RM MZ UI primitives:
 *   Scene_Gen1Battle, Window_Gen1Log, Window_Gen1MoveCommand,
 *   Sprite_Gen1Battler
 *
 * Open via plugin command "Start Demo Battle" or:
 *   SceneManager.push(Scene_Gen1Battle);
 */

(() => {
    "use strict";

    Gen1RPG.assert(window.Gen1RPG && Gen1RPG.BattleEngine, "BattleCore required");

    // Skip UI class definitions outside RM MZ (Node smoke tests).
    if (typeof Scene_Base === "undefined" || typeof Window_Base === "undefined") {
        Gen1RPG.log("UI module skipped (no RM MZ globals)");
        return;
    }

    //--------------------------------------------------------------------------
    // Sprite_Gen1Battler — minimal stand-in (colored rect + name)
    //--------------------------------------------------------------------------
    function Sprite_Gen1Battler() {
        this.initialize(...arguments);
    }

    Sprite_Gen1Battler.prototype = Object.create(Sprite.prototype);
    Sprite_Gen1Battler.prototype.constructor = Sprite_Gen1Battler;

    Sprite_Gen1Battler.prototype.initialize = function(battlerView, isEnemy) {
        Sprite.prototype.initialize.call(this);
        this._view = battlerView;
        this._isEnemy = !!isEnemy;
        this._flash = 0;
        this.bitmap = new Bitmap(160, 96);
        this.refresh();
    };

    Sprite_Gen1Battler.prototype.setView = function(battlerView) {
        this._view = battlerView;
        this.refresh();
    };

    Sprite_Gen1Battler.prototype.refresh = function() {
        const bmp = this.bitmap;
        bmp.clear();
        const hpRate = this._view.maxHp
            ? this._view.hp / this._view.maxHp
            : 0;
        const bodyColor = this._isEnemy ? "#c45c26" : "#2f6fed";
        bmp.fillRect(20, 16, 120, 56, bodyColor);
        bmp.fillRect(20, 78, 120, 8, "#333333");
        bmp.fillRect(20, 78, Math.floor(120 * hpRate), 8, "#3cb371");
        bmp.textColor = "#ffffff";
        bmp.fontSize = 16;
        bmp.drawText(
            this._view.name + " Lv" + this._view.level,
            0,
            0,
            160,
            20,
            "center"
        );
        if (this._view.status) {
            bmp.textColor = "#ffd700";
            bmp.fontSize = 14;
            bmp.drawText(this._view.status.toUpperCase(), 0, 48, 160, 20, "center");
        }
    };

    Sprite_Gen1Battler.prototype.flashHit = function() {
        this._flash = 20;
    };

    Sprite_Gen1Battler.prototype.update = function() {
        Sprite.prototype.update.call(this);
        if (this._flash > 0) {
            this._flash--;
            this.opacity = this._flash % 4 < 2 ? 80 : 255;
        } else {
            this.opacity = 255;
        }
    };

    window.Sprite_Gen1Battler = Sprite_Gen1Battler;

    //--------------------------------------------------------------------------
    // Window_Gen1Log — scrolling battle messages
    //--------------------------------------------------------------------------
    function Window_Gen1Log() {
        this.initialize(...arguments);
    }

    Window_Gen1Log.prototype = Object.create(Window_Base.prototype);
    Window_Gen1Log.prototype.constructor = Window_Gen1Log;

    Window_Gen1Log.prototype.initialize = function(rect) {
        Window_Base.prototype.initialize.call(this, rect);
        this._lines = [];
        this._wait = 0;
    };

    Window_Gen1Log.prototype.setLines = function(lines) {
        this._lines = lines.slice(-4);
        this.refresh();
    };

    Window_Gen1Log.prototype.refresh = function() {
        this.contents.clear();
        this._lines.forEach((line, i) => {
            this.drawText(line, 0, i * this.lineHeight(), this.innerWidth);
        });
    };

    window.Window_Gen1Log = Window_Gen1Log;

    //--------------------------------------------------------------------------
    // Window_Gen1MoveCommand — pick a move slot
    //--------------------------------------------------------------------------
    function Window_Gen1MoveCommand() {
        this.initialize(...arguments);
    }

    Window_Gen1MoveCommand.prototype = Object.create(Window_Command.prototype);
    Window_Gen1MoveCommand.prototype.constructor = Window_Gen1MoveCommand;

    Window_Gen1MoveCommand.prototype.initialize = function(rect) {
        this._moves = [];
        Window_Command.prototype.initialize.call(this, rect);
    };

    Window_Gen1MoveCommand.prototype.setMoves = function(moves) {
        this._moves = moves || [];
        this.refresh();
        this.select(0);
    };

    Window_Gen1MoveCommand.prototype.makeCommandList = function() {
        this._moves.forEach((m, i) => {
            this.addCommand(
                m.name + "  " + m.pp + "/" + m.maxPp,
                "move",
                m.pp > 0,
                i
            );
        });
    };

    window.Window_Gen1MoveCommand = Window_Gen1MoveCommand;

    //--------------------------------------------------------------------------
    // Window_Gen1Status — compact HP readout
    //--------------------------------------------------------------------------
    function Window_Gen1Status() {
        this.initialize(...arguments);
    }

    Window_Gen1Status.prototype = Object.create(Window_Base.prototype);
    Window_Gen1Status.prototype.constructor = Window_Gen1Status;

    Window_Gen1Status.prototype.initialize = function(rect) {
        Window_Base.prototype.initialize.call(this, rect);
        this._view = null;
    };

    Window_Gen1Status.prototype.setView = function(view) {
        this._view = view;
        this.refresh();
    };

    Window_Gen1Status.prototype.refresh = function() {
        this.contents.clear();
        if (!this._view) {
            return;
        }
        const v = this._view;
        this.drawText(v.name + "  Lv" + v.level, 0, 0, this.innerWidth);
        this.drawText(
            "HP " + v.hp + "/" + v.maxHp + (v.status ? "  [" + v.status + "]" : ""),
            0,
            this.lineHeight(),
            this.innerWidth
        );
    };

    window.Window_Gen1Status = Window_Gen1Status;

    //--------------------------------------------------------------------------
    // Scene_Gen1Battle
    //--------------------------------------------------------------------------
    function Scene_Gen1Battle() {
        this.initialize(...arguments);
    }

    Scene_Gen1Battle.prototype = Object.create(Scene_Base.prototype);
    Scene_Gen1Battle.prototype.constructor = Scene_Gen1Battle;

    Scene_Gen1Battle.prototype.initialize = function() {
        Scene_Base.prototype.initialize.call(this);
        this._engine = null;
        this._busy = false;
        this._queue = [];
    };

    Scene_Gen1Battle.prototype.create = function() {
        Scene_Base.prototype.create.call(this);
        this.createWindowLayer();
        this._createDisplayObjects();
        if (!Gen1RPG.Data.ready) {
            Gen1RPG.Data.loadAll(() => this._bootBattle());
        } else {
            this._bootBattle();
        }
    };

    Scene_Gen1Battle.prototype._bootBattle = function() {
        this._engine = Gen1RPG.createDemoBattle(Gen1RPG._demoOptions || {});
        this._refreshAll();
        if (this._moveWindow) {
            this._moveWindow.activate();
        }
    };

    Scene_Gen1Battle.prototype._createDisplayObjects = function() {
        const ww = Graphics.boxWidth;
        const wh = Graphics.boxHeight;

        this._enemySprite = new Sprite_Gen1Battler(
            { name: "...", level: 1, hp: 1, maxHp: 1 },
            true
        );
        this._enemySprite.x = ww - 200;
        this._enemySprite.y = 48;
        this.addChild(this._enemySprite);

        this._playerSprite = new Sprite_Gen1Battler(
            { name: "...", level: 1, hp: 1, maxHp: 1 },
            false
        );
        this._playerSprite.x = 40;
        this._playerSprite.y = wh - 280;
        this.addChild(this._playerSprite);

        this._enemyStatus = new Window_Gen1Status(new Rectangle(8, 8, 280, 72));
        this._playerStatus = new Window_Gen1Status(
            new Rectangle(ww - 288, wh - 200, 280, 72)
        );
        this._logWindow = new Window_Gen1Log(
            new Rectangle(0, wh - 120, ww, 120)
        );
        this._moveWindow = new Window_Gen1MoveCommand(
            new Rectangle(0, wh - 248, Math.floor(ww / 2), 128)
        );
        this._moveWindow.setHandler("move", this.onMoveOk.bind(this));
        this._moveWindow.setHandler("cancel", this.popScene.bind(this));

        this.addWindow(this._enemyStatus);
        this.addWindow(this._playerStatus);
        this.addWindow(this._logWindow);
        this.addWindow(this._moveWindow);
    };

    Scene_Gen1Battle.prototype._refreshAll = function() {
        if (!this._engine) {
            return;
        }
        const snap = this._engine.snapshot();
        this._playerSprite.setView(snap.player);
        this._enemySprite.setView(snap.enemy);
        this._playerStatus.setView(snap.player);
        this._enemyStatus.setView(snap.enemy);
        this._logWindow.setLines(snap.log);
        this._moveWindow.setMoves(snap.player.moves);
    };

    Scene_Gen1Battle.prototype.onMoveOk = function() {
        if (!this._engine || this._engine.over || this._busy) {
            this._moveWindow.activate();
            return;
        }
        const slot = this._moveWindow.currentExt();
        const beforeEnemyHp = this._engine.enemy.hp;
        const snap = this._engine.executeTurn(slot);
        this._refreshAll();
        if (this._engine.enemy.hp < beforeEnemyHp) {
            this._enemySprite.flashHit();
        }
        if (snap.over) {
            this._moveWindow.deactivate();
            const msg =
                snap.winner === "player"
                    ? "You won the demo battle!"
                    : "You lost the demo battle...";
            this._logWindow.setLines(snap.log.concat([msg, "Press cancel to exit."]));
        } else {
            this._moveWindow.activate();
        }
    };

    Scene_Gen1Battle.prototype.update = function() {
        Scene_Base.prototype.update.call(this);
        if (this._engine && this._engine.over && Input.isTriggered("cancel")) {
            this.popScene();
        }
    };

    window.Scene_Gen1Battle = Scene_Gen1Battle;
    Gen1RPG.Scene_Gen1Battle = Scene_Gen1Battle;

    Gen1RPG.startDemoBattle = function(options) {
        Gen1RPG._demoOptions = options || {};
        SceneManager.push(Scene_Gen1Battle);
    };

    Gen1RPG.log("UI module loaded");
})();
