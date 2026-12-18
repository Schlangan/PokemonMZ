//=============================================================================
// RPG Maker MZ - PokemonMZ - Core plugin
//=============================================================================

/*:
 * @target MZ
 * @plugindesc Core plugin for PokemonMZ
 * @author Schlangan
*/

//-----------------------------------------------------------------------------
// PokemonMZ_EffectRegistry
//
// Phase 1: single registration point for move effect types. Handlers wrap the
// existing effect_* methods so battle behavior stays identical.
//-----------------------------------------------------------------------------

function PokemonMZ_EffectRegistry() {
    throw new Error("This is a static class");
}

PokemonMZ_EffectRegistry._handlers = {};

PokemonMZ_EffectRegistry.register = function(type, definition) {
    if (!type) {
        throw new Error("PokemonMZ_EffectRegistry.register requires a type");
    }
    this._handlers[type] = Object.assign({
        timing: "onHit",
        tags: [],
        validate: null,
        apply: null
    }, definition || {});
};

PokemonMZ_EffectRegistry.get = function(type) {
    return this._handlers[type] || null;
};

PokemonMZ_EffectRegistry.has = function(type) {
    return Object.prototype.hasOwnProperty.call(this._handlers, type);
};

PokemonMZ_EffectRegistry.types = function() {
    return Object.keys(this._handlers);
};

// Game_Screen edits
const PokemonMZ_Game_Screen_brightness = Game_Screen.prototype.brightness;
Game_Screen.prototype.brightness = function() {
    if ($gameMap && $gameMap.PokemonMZ_isDark()) {
        return 7;
    } else {
        return PokemonMZ_Game_Screen_brightness.call(this);
    }
};


// Game_CharacterBase edits
const PokemonMZ_Game_CharacterBase_initMembers = Game_CharacterBase.prototype.initMembers;
Game_CharacterBase.prototype.initMembers = function() {
    PokemonMZ_Game_CharacterBase_initMembers.call(this);
    this._onLedge = false;
    this._remainingSpinData = {"originalSpeed":0, "turns":0, "directions":0, "spinCount":0, "sound":false};
    this._autoMoveTileDirection = 0;
};

Game_CharacterBase.prototype.PokemonMZ_isSurfing = function() {
    return false; // Overriden by Game_Event and Game_Player
}

const PokemonMZ_Game_CharacterBase_isMapPassable = Game_CharacterBase.prototype.isMapPassable;
Game_CharacterBase.prototype.isMapPassable = function(x, y, d) {
    const isSurfing = this.PokemonMZ_isSurfing();
    const x2 = $gameMap.roundXWithDirection(x, d);
    const y2 = $gameMap.roundYWithDirection(y, d);
    const d2 = this.reverseDir(d);

    const currentRegionId = $gameMap.regionId(x,y)
    const nextRegionId = $gameMap.regionId(x2,y2)
    const waterRegions = $gameMap.waterRegions();

    let currentPassability = $gameMap.isPassable(x, y, d) || (waterRegions.includes(currentRegionId) && isSurfing);
    let nextPassability =  $gameMap.isPassable(x2, y2, d2) || (waterRegions.includes(nextRegionId) && isSurfing);

    return currentPassability && nextPassability;
};

const PokemonMZ_Game_CharacterBase_canPass = Game_CharacterBase.prototype.canPass;
Game_CharacterBase.prototype.canPass = function(x, y, d) {
    const x2 = $gameMap.roundXWithDirection(x, d);
    const y2 = $gameMap.roundYWithDirection(y, d);
    this._onLedge = false;
    let canPass = PokemonMZ_Game_CharacterBase_canPass.call(this,x,y,d);
    if (!canPass) {
        // Authorize ledge calculations if no npc is blocking the way
        if ($gameMap.PokemonMZ_isLedge(x,y,d) && !this.isCollidedWithCharacters(x2, y2)) {
            this._onLedge = true;
            canPass = true;
        }
    }
    return canPass;
};

const PokemonMZ_Game_CharacterBase_moveStraight = Game_CharacterBase.prototype.moveStraight;
Game_CharacterBase.prototype.moveStraight = function(d) {
    if (this._onLedge && !this.isJumping()) {
        this._onLedge = false;
        AudioManager.playStandardSe(PokemonMZ.playerJumpSE);
        switch (d) {
            case 2: //down
                this.jump(0,1);
                break;
            case 4: //left
                this.jump(-1,0);
                break;
            case 6: //right
                this.jump(1,0);
                break;
            case 8: //up
                this.jump(0,-1);
                break;
            default:
                PokemonMZ_Game_CharacterBase_moveStraight.call(this, d);
                break;
        }
        return;
    }
    PokemonMZ_Game_CharacterBase_moveStraight.call(this, d);
    
    if ($gameMap.PokemonMZ_hasautoMoveTiles()) {
        if (this.isMovementSucceeded()) {
            this.PokemonMZ_checkautoMoveTile(d);
        }
    }
};
Game_CharacterBase.prototype.PokemonMZ_checkautoMoveTile = function(d) {
    // Get tile direction : 2,4,6,8 if move tile, 0 if stop tile, -1 if no specific tile
    const autoDirection = $gameMap.PokemonMZ_autoMoveTileDirection(this._x, this._y);

    if (!this._autoMoveTileDirection || this._autoMoveTileDirection === 0) {
        // Event isn't moving - only moving tiles are needed
        // Event speed will increase
        if (autoDirection > 0) {
            if (!this._autoMoveTileDirection) {
                this._walkAnime = false;
                this._moveSpeed += 1;
            }
            this._autoMoveTileDirection = autoDirection;
        }
    } else if (this._autoMoveTileDirection > 0) {
        // Event is already moving - moving tiles don't change speed

        if (!this.canPass(this.x, this.y, this._autoMoveTileDirection) && autoDirection === -1) {
            // Walls will stop the event
            this._autoMoveTileDirection = 0;
            this._walkAnime = true;
            this._moveSpeed -= 1;
        } else if (autoDirection === 0) {
            // Stop tiles also stop the event
            this._autoMoveTileDirection = 0;
            this._walkAnime = true;
            this._moveSpeed -= 1;
        } else if (autoDirection > 0) {
            // Simply change direction if needed
            this._autoMoveTileDirection = autoDirection;
        }
    }
}



Game_CharacterBase.prototype.PokemonMZ_frontRegionId = function() {
    const x2 = $gameMap.roundXWithDirection(this._x, this._direction);
    const y2 = $gameMap.roundYWithDirection(this._y, this._direction);
    return $gameMap.regionId(x2,y2);
};


Game_CharacterBase.prototype.PokemonMZ_startSpinning = function(turns, soundOn) {
    AudioManager.playStandardSe(PokemonMZ.playerBumpSE);
    this._remainingSpinData = {
        "turns":turns, 
        "directions":4,
        "spinCount":5*turns,
        "sound":soundOn
    };
};
Game_CharacterBase.prototype.PokemonMZ_endSpinning = function() {
    this._remainingSpinData = {
        "turns":0, 
        "directions":0,
        "spinCount":0,
        "sound":false
    };
};
Game_CharacterBase.prototype.PokemonMZ_isSpinning = function() {
    return this._remainingSpinData && (this._remainingSpinData.turns > 0 || this._remainingSpinData.directions > 0);
};
const PokemonMZ_Game_CharacterBase_update = Game_CharacterBase.prototype.update;
Game_CharacterBase.prototype.update = function() {
    if (this.PokemonMZ_isSpinning()) {
        this.PokemonMZ_updateSpin();
    }
    PokemonMZ_Game_CharacterBase_update.call(this);
    if (!this.isMoving()) {
        const d = this._autoMoveTileDirection;
        if (d > 0) {
            this.setDirection(d);
            this.moveStraight(d);
        }
    }
};
Game_CharacterBase.prototype.PokemonMZ_updateSpin = function() {
    this._remainingSpinData.spinCount--;
    if (this._remainingSpinData.spinCount == 0) {
        this.turnRight90();
        this._remainingSpinData.directions--;
        if (this._remainingSpinData.directions == 0) {
            if (this._remainingSpinData.sound) {
                AudioManager.playStandardSe(PokemonMZ.playerBumpSE);
            }
            this._remainingSpinData.turns--;
            this._remainingSpinData.directions = 4;
        }
        if (this._remainingSpinData.turns == 0) {
            this.PokemonMZ_endSpinning();
        } else {
            this._remainingSpinData.spinCount = 5*this._remainingSpinData.turns;
        }
    }
};

// Game_Event edits
const PokemonMZ_Game_Event_initialize = Game_Event.prototype.initialize;
Game_Event.prototype.initialize = function(mapId, eventId) {
    PokemonMZ_Game_Event_initialize.call(this, mapId, eventId);
    const notes = this.PokemonMZ_noteArgs();

    const surfing = notes.surf;
    this._isSurfing = surfing ? Boolean(surfing) : false;

    const limitedRegion = notes.limitRegion;
    this._limitedRegion = limitedRegion ? Number(limitedRegion) : -1;

    const aggroRange = notes.aggro;
    this._aggroRange = aggroRange ? Number(aggroRange) : 0;
    const aggroPage = notes.page;
    this._aggroPage = aggroPage ? Number(aggroPage) : 0;

    if (notes.cut) {
        this._canBeCut = Boolean(notes.cut) === true;
    }
    // Never cut when map initializes except if player stand on the event already
    this._hasBeenCut = this._canBeCut && ($gamePlayer._x == this._x && $gamePlayer._y == this._y);

    if (notes.strength && notes.strengthPage) {
        this._canBeMoved = Boolean(notes.strength) === true;
        this._canBeMovedPage = Number(notes.strengthPage);
    }


    const hiddenItemPage = notes.hiddenItemPage;
    if (hiddenItemPage) {
        this._isHiddenItem = true;
        this._hiddenItemPage = hiddenItemPage
    } else {
        this._isHiddenItem = false;
        this._hiddenItemPage = -1;
    }
};
const PokemonMZ_Game_Event_isCollidedWithEvents = Game_Event.prototype.isCollidedWithEvents;
Game_Event.prototype.isCollidedWithEvents = function(x, y) {
    // Edit even collision calculation to get the same behavior as players when pushing rocks
    if (this._canBeMoved) {
        const events = $gameMap.eventsXyNt(x, y);
        return events.some(event => event.isNormalPriority());
    } else {
        return PokemonMZ_Game_Event_isCollidedWithEvents.call(this,x,y);
    }
};
Game_Event.prototype.PokemonMZ_isSurfing = function() {
    return this._isSurfing;
}

Game_Event.prototype.PokemonMZ_isAggroing = function() {
    return this._aggroSequence;
};
Game_Event.prototype.PokemonMZ_startAggroSequence = function() {
    this._aggroSequence = true;
    this._goingToPlayer = true;
    $gameTemp.requestBalloon(this, 1);
};
const PokemonMZ_Game_Event_update = Game_Event.prototype.update;
Game_Event.prototype.update = function() {
    PokemonMZ_Game_Event_update.call(this); 
    this.PokemonMZ_updateAggro();
};
Game_Event.prototype.PokemonMZ_updateAggro = function() {
    if (!this._aggroSequence || this._balloonPlaying || this.isMoving()) { return; }

    if (this._goingToPlayer) {
        if (Math.abs(this.x - $gamePlayer.x) + Math.abs(this.y - $gamePlayer.y) <= 1) {
            this._goingToPlayer = false;
        } else {
            this.moveTowardPlayer();
        }
    } else {
        const dir = this.direction();
        switch (dir) {
        case 2: // down
            $gamePlayer.setDirection(8);
            break;
        case 8: // up
            $gamePlayer.setDirection(2);
            break;
        case 6: // right
            $gamePlayer.setDirection(4);
            break;
        case 4: // left
            $gamePlayer.setDirection(6);
            break;
        }
        this._aggroSequence = false;
        this.start();
    }

};
Game_Event.prototype.PokemonMZ_isAgrroable = function() {
    return this._aggroRange > 0 && this._pageIndex == this._aggroPage - 1;
};
Game_Event.prototype.PokemonMZ_note = function() {
    return this.event().note.trim();
};
Game_Event.prototype.PokemonMZ_noteArgs = function() {
    const note = this.PokemonMZ_note();
    if (note == "") {
        return {};
    }
    const splitted_notes = note.split(",");
    const parsed_notes = {};
    for (splitted_note of splitted_notes) {
        const args = splitted_note.split(":");
        parsed_notes[args[0].trim()] = args[1].trim()
    }
    return parsed_notes;
};
const PokemonMZ_Game_Event_moveTypeRandom = Game_Event.prototype.moveTypeRandom;
Game_Event.prototype.moveTypeRandom = function() {
    if (this._limitedRegion > -1) {
        switch (Math.randomInt(6)) {
            case 0:
            case 1:
                this.PokemonMZ_moveRegionLimitedRandom(this._limitedRegion);
                break;
            case 2:
            case 3:
            case 4:
                this.PokemonMZ_moveRegionLimitedForward(this._limitedRegion);
                break;
            case 5:
                this.resetStopCount();
                break;
        }
    } else {
        PokemonMZ_Game_Event_moveTypeRandom.call(this);
    }
};
Game_Event.prototype.PokemonMZ_moveRegionLimitedRandom = function(limitedRegion) {
    const d = 2 + Math.randomInt(4) * 2;
    if (this.PokemonMZ_directionRegion(this.x, this.y, d) == limitedRegion) {
        if (this.canPass(this.x, this.y, d)) {
            this.moveStraight(d);
        }
    }
};
Game_Event.prototype.PokemonMZ_moveRegionLimitedForward = function(limitedRegion) {
    if (this.PokemonMZ_directionRegion(this.x, this.y, this.direction()) == limitedRegion) {
        this.moveForward();
    }
};
Game_Event.prototype.PokemonMZ_directionRegion = function(x,y,d) {
    const x2 = $gameMap.roundXWithDirection(this._x, d);
    const y2 = $gameMap.roundYWithDirection(this._y, d);
    return $gameMap.regionId(x2,y2);
};
Game_Event.prototype.PokemonMZ_posAggro = function(x,y) {
    const ex = this.x;
    const ey = this.y;
    const dir = this.direction();

    switch (dir) {
        case 2: // down
            return (x === ex) && (y > ey) && (y - ey <= this._aggroRange) && (y - ey >= 1);
        case 8: // up
            return (x === ex) && (y < ey) && (ey - y <= this._aggroRange) && (ey - y >= 1);
        case 6: // right
            return (y === ey) && (x > ex) && (x - ex <= this._aggroRange) && (x - ex >= 1);
        case 4: // left
            return (y === ey) && (x < ex) && (ex - x <= this._aggroRange) && (ex - x >= 1);
    }

    return false;
};
Game_Event.prototype.PokemonMZ_isHiddenItem = function() {
    return this._isHiddenItem > 0 && this._pageIndex == this._hiddenItemPage - 1;
};
Game_Event.prototype.PokemonMZ_canBeCut = function() {
    return this._canBeCut;
};
Game_Event.prototype.PokemonMZ_hasBeenCut = function() {
    return this._hasBeenCut;
};
Game_Event.prototype.PokemonMZ_cut = function() {
    // Cut event
    if (this._canBeCut) {
        this._hasBeenCut = true;
    }
};
Game_Event.prototype.PokemonMZ_canBeMoved = function() {
    return this._canBeMoved && this._pageIndex == this._canBeMovedPage - 1;
};


Game_Event.prototype.PokemonMZ_strengthPush = function() {
    const d = $gamePlayer.direction();
    const canPass = this.canPass(this.x, this.y, d);
    if (canPass) {
        if (PokemonMZ.strengthSE) {
            AudioManager.playStandardSe(PokemonMZ.strengthSE);
        }
        this.moveStraight(d);
    }
};

const PokemonMZ_Game_Event_realMoveSpeed = Game_Event.prototype.realMoveSpeed;
Game_Event.prototype.realMoveSpeed = function() {
    if (this._canBeMoved) {
        return $gamePlayer.realMoveSpeed();
    } else {
        return PokemonMZ_Game_Event_realMoveSpeed.call(this);
    }
};


const PokemonMZ_Game_Event_opacity = Game_Event.prototype.opacity;
Game_Event.prototype.opacity = function() {
    if (this._hasBeenCut) {
        // Cut events become invisible
        return 0;
    } else {
        return PokemonMZ_Game_Event_opacity.call(this);
    }
};

const PokemonMZ_Game_Event_isThrough = Game_Event.prototype.isThrough;
Game_Event.prototype.isThrough = function() {
    if (this._hasBeenCut) {
        // Cut events become passable
        return true;
    } else if (this._canBeMoved && this._x === $gamePlayer._x && this._y === $gamePlayer._y) {
        // If player appears on a rock, it becomes through so the player can go down
        return true;
    } else {
        return PokemonMZ_Game_Event_isThrough.call(this);
    }
};


// Game_Player edits
const PokemonMZ_Game_Player_initMembers = Game_Player.prototype.initMembers;
Game_Player.prototype.initMembers = function() {
    PokemonMZ_Game_Player_initMembers.call(this);
    this._slopeClimbing = false;
};

const PokemonMZ_Game_Player_update = Game_Player.prototype.update;
Game_Player.prototype.update = function(sceneActive) {
    PokemonMZ_Game_Player_update.call(this, sceneActive);
    if (!sceneActive) return;
    if (!this.canMove()) return;
    if (!this.PokemonMZ_isOnSlopeDownRegion()) {
        this._slopeClimbing = false;
        return;
    }

    if (Input.isPressed("cancel")) {
        return;
    }
    if (this.isMoving()) return;

    // If we already reached the clicked tile, clear the destination
    // so the slope can take over cleanly
    if (this.PokemonMZ_hasReachedDestination()) {
        $gameTemp.clearDestination();
    }

    const dir = this.PokemonMZ_getSlopeDirection();
    this._slopeClimbing = (dir === 8);   // only true while holding Up

    // Normal slope behaviour
    if (dir === 8) {
        // Fighting the slope
        this.moveStraight(8);
    } else if (dir === 4 || dir === 6) {
        // Left / Right
        this.moveStraight(dir);
    } else if (dir === 2) {
        // Down
        this.moveStraight(dir);
    } else {
        // Nothing or Down → automatic slide down if not pressing action
        if (!Input.isPressed("ok")) {
            this.moveStraight(2);
        }
    }
};
Game_Player.prototype.refresh = function() {
    const characterName = $gamePlayerTrainer.characterName();
    const characterIndex = $gamePlayerTrainer.characterIndex();

    if (this.PokemonMZ_isCycling()) {
        this.setImage(PokemonMZ.bicycleCharacterSprite, 0);
    } else if (this.PokemonMZ_isSurfing()) {
        this.setImage(PokemonMZ.surfCharacterSprite, 0);
    } else {
        this.setImage(characterName, characterIndex);
    }


    this._followers.refresh();
};
Game_Player.prototype.executeEncounter = function() {
    if (!$gameMap.isEventRunning() && this._encounterCount <= 0) {
        this.makeEncounterCount();
        const troopId = this.makeEncounterTroopId();
        if ($dataTroops[troopId]) {
            PokemonMZ_BattleManager.setup(troopId, true, false);
            return !PokemonMZ_BattleManager.abortingWildEncounter();
        } else {
            return false;
        }
    } else {
        return false;
    }
};
Game_Player.prototype.increaseSteps = function() {
    Game_Character.prototype.increaseSteps.call(this);
    if (this.isNormal()) {
        $gameParty.increaseSteps();
        $gamePlayerTrainer.decreaseRepelSteps();
        $gamePlayerTrainer.calculatePoisonOnMap();
        $gamePlayerTrainer.checkForcedCycling();
    }
};
Game_Player.prototype.startMapEvent = function(x, y, triggers, normal) {
    if (!$gameMap.isEventRunning()) {
        for (const event of $gameMap.eventsXy(x, y)) {
            if ($gamePlayerTrainer.isUsingStrength() && event.PokemonMZ_canBeMoved()) {
                if (triggers.includes(2) && !triggers.includes(0)) {
                    event.PokemonMZ_strengthPush();
                }
            }
            if (event.PokemonMZ_isHiddenItem() && event.isTriggerIn([0])) {
                // Hidden items with action button are triggered if near them and not standing on them
                // Event only started when not standing on the item, and using action button
                if (triggers.includes(0) && normal === true) {
                    event.start();
                }
            } else if (event.isTriggerIn(triggers) && event.isNormalPriority() === normal) {
                event.start();
            }
        }
        for (const event of $gameMap.PokemonMZ_eventsAggro(x, y)) {
            if (triggers.includes(1)) {
                event.PokemonMZ_startAggroSequence();
            }
        }
    }
};
Game_Player.prototype.PokemonMZ_hasReachedDestination = function() {
    if (!$gameTemp.isDestinationValid()) return true;
    const x = $gameTemp.destinationX();
    const y = $gameTemp.destinationY();
    return this.pos(x, y);
};
Game_Player.prototype.PokemonMZ_getSlopeDirection = function() {
    // Keyboard / gamepad has priority
    const keyDir = Input.dir4;
    if (keyDir > 0) return keyDir;

    // Touch / mouse destination
    if ($gameTemp.isDestinationValid()) {
        const x = $gameTemp.destinationX();
        const y = $gameTemp.destinationY();
        const dx = $gameMap.deltaX(x, this.x);
        const dy = $gameMap.deltaY(y, this.y);

        // Prefer vertical if the click is clearly above or below
        if (Math.abs(dy) >= Math.abs(dx)) {
            if (dy < 0) return 8; // above → Up
            if (dy > 0) return 2; // below → Down
        } else {
            if (dx < 0) return 4; // left
            if (dx > 0) return 6; // right
        }
    }
    return 0; // no input
};


const PokemonMZ_Game_Player_canMove = Game_Player.prototype.canMove;
Game_Player.prototype.canMove = function() {
    if ($gameMap.PokemonMZ_isUsingEscapeRope()) {
        return false;
    }
    if ($gameMap.PokemonMZ_isFishing()) {
        return false;
    }
    if (this._autoMoveTileDirection > 0) {
        return false;
    }
    return PokemonMZ_Game_Player_canMove.call(this);
};

const PokemonMZ_Game_Player_realMoveSpeed = Game_Player.prototype.realMoveSpeed;
Game_Player.prototype.realMoveSpeed = function() {
    let speed = PokemonMZ_Game_Player_realMoveSpeed.call(this);
    if (this.PokemonMZ_isCycling()) {
        // Cycling increase the move speed by 1.25
        speed += 1.25;
    }
    if (this._slopeClimbing) {
        // Climbing a harsh slope reduces move speed
        speed -= 1.25;
    }

    return speed;
};





Game_Player.prototype.PokemonMZ_fishingExecuteEncounter = function(regionId) {
    const troopId = this.PokemonMZ_fishingMakeEncounterTroopId(regionId);
    if ($dataTroops[troopId]) {
        PokemonMZ_BattleManager.setup(troopId, true, false);
        if (!PokemonMZ_BattleManager.abortingWildEncounter()) {
            SceneManager.push(PokemonMZ_Scene_Battle);
        }
    }
};
Game_Player.prototype.PokemonMZ_fishingMakeEncounterTroopId = function(regionId) {
    const encounterList = [];
    let weightSum = 0;
    for (const encounter of $gameMap.encounterList()) {
        if (this.PokemonMZ_fishingMeetsEncounterConditions(encounter, regionId)) {
            encounterList.push(encounter);
            weightSum += encounter.weight;
        }
    }
    if (weightSum > 0) {
        let value = Math.randomInt(weightSum);
        for (const encounter of encounterList) {
            value -= encounter.weight;
            if (value < 0) {
                return encounter.troopId;
            }
        }
    }
    return 0;
};
Game_Player.prototype.PokemonMZ_fishingMeetsEncounterConditions = function(encounter, regionId) {
    return (
        encounter.regionSet.length === 0 ||
        encounter.regionSet.includes(regionId)
    );
};
Game_Player.prototype.PokemonMZ_isCycling = function() {
    return $gamePlayerTrainer.isCycling();
};
Game_Player.prototype.PokemonMZ_isSurfing = function() {
    return $gamePlayerTrainer.isSurfing();
};

Game_Player.prototype.PokemonMZ_isOnSlopeDownRegion = function() {
    const slopeRegions = $gameMap.slopeDownRegions() ?? [];
    return slopeRegions.includes($gamePlayer.regionId()); 
}

const PokemonMZ_Game_Player_moveStraight = Game_Player.prototype.moveStraight;
Game_Player.prototype.moveStraight = function(d) {
    PokemonMZ_Game_Player_moveStraight.call(this,d);

    if (this.isMovementSucceeded() && this.PokemonMZ_isSurfing()) {
        const regionId = $gameMap.regionId(this.x, this.y);
        const waterRegions = $gameMap.waterRegions();
        if (!waterRegions.includes(regionId)) {
            $gamePlayerTrainer.stopSurfing();
        }
    }
}

// Game_Map edits
const PokemonMZ_Game_Map_initialize = Game_Map.prototype.initialize;
Game_Map.prototype.initialize = function() {
    PokemonMZ_Game_Map_initialize.call(this);
    this._regionMapId = 0;
    this._regionMapPoiId = 0;
    this._waterRegions = [];
    this._forceCyclingRegions = [];
    this._slopeDownRegions = []
    this._pokemonPoisonedFainted = 0;
    this._checkAfterFainted = false;
    this._checkEvolution = false;
    this._ledgeRegions = {
        "up":-1,
        "down":-1,
        "left":-1,
        "right":-1,
        "downLeft":-1,
        "downRight":-1,
        "upLeft":-1,
        "upRight":-1,
    };
    this._autoMoveRegions = {
        "up":-1,
        "down":-1,
        "left":-1,
        "right":-1,
        "stop":-1,
    };
    this._isRopeEscapable = false;
    this._isTeleportAllowed = false;
    this._isDigAllowed = false;
    this._isFlyAllowed = false;
    this._isCyclingAllowed = false;
    this._isUsingRope = false;
    this._isUsingTeleport = false;
    this._isUsingDig = false;
    this._isUsingFly = false;
    this._fishingState = 0;
    this._fishingRod = null;
    this._fishingRegion = 0;
    this._eventsToCut = [];
    this._soundOfCut = null;
    this._soundOfFly = null;
    this._flyingDestination = null;
};
Game_Map.prototype.PokemonMZ_reinitialize = function() {
    // Used to create possible missing objects after update
    if (!this._ledgeRegions) {
        this._ledgeRegions = {
            "up":-1,
            "down":-1,
            "left":-1,
            "right":-1,
            "downLeft":-1,
            "downRight":-1,
            "upLeft":-1,
            "upRight":-1,
        };
    }
    if (!this._waterRegions) {
        this._waterRegions = [];
    }
    if (!this._autoMoveRegions) {
        this._autoMoveRegions = {
            "up":-1,
            "down":-1,
            "left":-1,
            "right":-1,
            "stop":-1,
        };
    }
};
const PokemonMZ_Game_Map_setup = Game_Map.prototype.setup;
Game_Map.prototype.setup = function(mapId) {
    PokemonMZ_Game_Map_setup.call(this, mapId);
    this.PokemonMZ_reinitialize();

    // Read note tags and set variables
    const noteData = DataManager.parsePokemonMZ_Notes($dataMap.note);

    if (noteData.regionId) { this._regionMapId = Number(noteData.regionId) }
    if (noteData.regionPoi) { this._regionMapPoiId = Number(noteData.regionPoi) }
    if (noteData.ledgeDownRegion) { this._ledgeRegions.down = Number(noteData.ledgeDownRegion) } else { this._ledgeRegions.down = -1; }
    if (noteData.ledgeUpRegion) { this._ledgeRegions.up = Number(noteData.ledgeUpRegion) } else { this._ledgeRegions.up = -1; }
    if (noteData.ledgeLeftRegion) { this._ledgeRegions.left = Number(noteData.ledgeLeftRegion) } else { this._ledgeRegions.left = -1; }
    if (noteData.ledgeRightRegion) { this._ledgeRegions.right = Number(noteData.ledgeRightRegion) } else { this._ledgeRegions.right = -1; }
    if (noteData.ledgeDownLeftRegion) { this._ledgeRegions.downLeft = Number(noteData.ledgeDownLeftRegion) } else { this._ledgeRegions.downLeft = -1; }
    if (noteData.ledgeDownRightRegion) { this._ledgeRegions.downRight = Number(noteData.ledgeDownRightRegion) } else { this._ledgeRegions.downRight = -1; }
    if (noteData.ledgeUpLeftRegion) { this._ledgeRegions.upLeft = Number(noteData.ledgeUpLeftRegion) } else { this._ledgeRegions.upLeft = -1; }
    if (noteData.ledgeUpRightRegion) { this._ledgeRegions.upRight = Number(noteData.ledgeUpRightRegion) } else { this._ledgeRegions.upRight = -1; }

    this._hasautoMoveTiles = false;
    if (noteData.autoMoveLeftRegion) { this._autoMoveRegions.left = Number(noteData.autoMoveLeftRegion); this._hasautoMoveTiles = true } else { this._autoMoveRegions.left = -1; }
    if (noteData.autoMoveRightRegion) { this._autoMoveRegions.right = Number(noteData.autoMoveRightRegion); this._hasautoMoveTiles = true } else { this._autoMoveRegions.right = -1; }
    if (noteData.autoMoveUpRegion) { this._autoMoveRegions.up = Number(noteData.autoMoveUpRegion); this._hasautoMoveTiles = true } else { this._autoMoveRegions.up = -1; }
    if (noteData.autoMoveDownRegion) { this._autoMoveRegions.down = Number(noteData.autoMoveDownRegion); this._hasautoMoveTiles = true } else { this._autoMoveRegions.down = -1; }
    if (noteData.autoMoveStopRegion) { this._autoMoveRegions.stop = Number(noteData.autoMoveStopRegion); } else { this._autoMoveRegions.stop = -1; }

    this._waterRegions = [];
    if (noteData.waterRegions) { 
        const splitted = noteData.waterRegions.split(",")
        for (const region of splitted) {
            this._waterRegions.push(Number(region))
        }
    }

    this._forceCyclingRegions = [];
    if (noteData.forceCyclingRegions) { 
        const splitted = noteData.forceCyclingRegions.split(",")
        for (const region of splitted) {
            this._forceCyclingRegions.push(Number(region))
        }
    }

    this._slopeDownRegions = [];
    if (noteData.slopeDownRegions) { 
        const splitted = noteData.slopeDownRegions.split(",")
        for (const region of splitted) {
            this._slopeDownRegions.push(Number(region))
        }
    }

    this._isRopeEscapable = Boolean(noteData.escapeRope);
    this._isTeleportAllowed = Boolean(noteData.teleport);
    this._isDigAllowed = Boolean(noteData.escapeRope);
    this._isFlyAllowed = Boolean(noteData.fly);
    this._isCyclingAllowed = Boolean(noteData.cycling);
    this._isDark = Boolean(noteData.dark);

    // If player is using flash and end up in a map not dark, the flash effect stops
    if (!this._isDark && $gamePlayerTrainer.isUsingFlash()) {
        $gamePlayerTrainer.stopUsingFlash();
    }

    // Strength stops when changing maps
    if ($gamePlayerTrainer.isUsingStrength()) {
        $gamePlayerTrainer.stopUsingStrength();
    }

    // If player is cycling and end up in a map where no cycling allowed, get down from the bike without message
    if (!this._isCyclingAllowed && $gamePlayerTrainer.isCycling()) {
        $gamePlayerTrainer.stopCycling(false);
    }

    // Add visited location if possible, as it will be used for Fly
    if ( this._regionMapId != 0 && this._regionMapPoiId != 0) {
        $gamePlayerTrainer.addVisitedLocation(this._regionMapId, this._regionMapPoiId);
    }
};
Game_Map.prototype.PokemonMZ_eventsAggro = function(x, y) {
    if ($gamePlayer._x == x && $gamePlayer._y == y) {
        return this.events().filter(event => (event.PokemonMZ_isAgrroable() && event.PokemonMZ_posAggro(x,y)));
    } else {
        return [];
    }
    
};
Game_Map.prototype.PokemonMZ_isLedge = function(x,y,d) {
    // Check if character has reached a ledge and is in the propre direction
    if (!this._ledgeRegions) { return false; }

    const regionId = this.regionId(x,y);

    const isDownLedge = this._ledgeRegions.down != -1 && regionId == this._ledgeRegions.down;
    const isLeftLedge = this._ledgeRegions.left != -1 && regionId == this._ledgeRegions.left;
    const isRightLedge = this._ledgeRegions.right != -1 && regionId == this._ledgeRegions.right;
    const isUpLedge = this._ledgeRegions.up != -1 && regionId == this._ledgeRegions.up;
    const isDownLeftLedge = this._ledgeRegions.downLeft != -1 && regionId == this._ledgeRegions.downLeft;
    const isDownRightLedge = this._ledgeRegions.downRight != -1 && regionId == this._ledgeRegions.downRight;
    const isUpLeftLedge = this._ledgeRegions.upLeft != -1 && regionId == this._ledgeRegions.upLeft;
    const isUpRightLedge = this._ledgeRegions.upRight != -1 && regionId == this._ledgeRegions.upRight;

    switch (d) {
        case 2: //down
            return isDownLedge || isDownLeftLedge || isDownRightLedge ;
        case 4: //left
            return isLeftLedge || isDownLeftLedge || isUpLeftLedge;
        case 6: //right
            return isRightLedge || isDownRightLedge || isUpRightLedge;
        case 8: //up
            return isUpLedge || isUpLeftLedge || isUpRightLedge;
    }
    return false;
};
Game_Map.prototype.PokemonMZ_hasautoMoveTiles = function() {
    return this._hasautoMoveTiles;
};
Game_Map.prototype.PokemonMZ_autoMoveTileDirection = function(x,y) {
    // Return the spinning direction, or -1 if the tile isn't any
    if (!this._autoMoveRegions) { return false; }
    if (!this._hasautoMoveTiles) { return false; } // No need to check if there isn't any spinning tile region

    const regionId = this.regionId(x,y);

    if ( this._autoMoveRegions.up != -1 && regionId == this._autoMoveRegions.up) {
        return 8;
    } else if (this._autoMoveRegions.left != -1 && regionId == this._autoMoveRegions.left) {
        return 4;
    } else if (this._autoMoveRegions.right != -1 && regionId == this._autoMoveRegions.right ) {
        return 6;
    } else if (this._autoMoveRegions.down != -1 && regionId == this._autoMoveRegions.down) {
        return 2;
    } else if (this._autoMoveRegions.stop != -1 && regionId == this._autoMoveRegions.stop) {
        return 0;
    }

    return -1;
};


const PokemonMZ_Game_Map_isDashDisabled = Game_Map.prototype.isDashDisabled;
Game_Map.prototype.isDashDisabled = function() {
    return PokemonMZ_Game_Map_isDashDisabled.call(this) || !$gamePlayerTrainer.canDash();
};
Game_Map.prototype.regionMapId = function() { 
    return this._regionMapId;
};
Game_Map.prototype.regionMapPoiId = function() {
    return this._regionMapPoiId;
};
Game_Map.prototype.waterRegions = function() {
    return this._waterRegions;
};
Game_Map.prototype.forcedCyclingRegions = function() {
    return this._forceCyclingRegions;
};
Game_Map.prototype.slopeDownRegions = function() {
    return this._slopeDownRegions;
};

const PokemonMZ_Game_Map_update = Game_Map.prototype.update;
Game_Map.prototype.update = function(sceneActive) {
    PokemonMZ_Game_Map_update.call(this, sceneActive);

    // Consider player spinning for ropes/teleport/dig
    // For now the code is the same for all.
    if (this._isUsingRope || this._isUsingTeleport || this._isUsingDig) {
        if (!$gamePlayer.PokemonMZ_isSpinning()) {
            this._isUsingRope = false;
            this._isUsingTeleport = false;
            this._isUsingDig = false;
            AudioManager.playStandardSe(PokemonMZ.teleportSE);
            const location = $gamePlayerTrainer.respawnLocation();
            $gamePlayer.reserveTransfer(location.mapId,location.x,location.y,2,0);
            if ($gamePlayerTrainer.isSurfing()) {
                $gamePlayerTrainer.stopSurfing();
            }
            $gameSystem.enableMenu();
        }
        return;
    }

    // Fishing mechanics
    if (this.PokemonMZ_isFishing()) {
        this.updateFishing();
    }

    // Cutting part 2
    if (this.PokemonMZ_isCutting()) {
        if (!$gameMessage.isBusy()) {
            AudioManager.playStandardSe(this._soundOfCut);
            for (const event of this._eventsToCut) {
                event.PokemonMZ_cut();
            }
            this._eventsToCut = [];
            this.refresh();
        }
    }

    // Flying part 2
    if (this.PokemonMZ_isFlying()) {
        if (!$gameMessage.isBusy()) {
            this._isUsingFly = false;
            AudioManager.playStandardSe(this._soundOfFly);
            const location = this.PokemonMZ_flyDestination();
            $gamePlayer.reserveTransfer(location.mapId,location.x,location.y,2,0);
            if ($gamePlayerTrainer.isSurfing()) {
                $gamePlayerTrainer.stopSurfing();
            }
        }
    }

    // Add message if repel is over
    if ($gamePlayerTrainer.isRepelling() && $gamePlayerTrainer.repelSteps() == 0) {
        this.updateRepelEnding();
    }
    // Add message if pokemon fainted due to poison
    if (this._pokemonPoisonedFainted && this._pokemonPoisonedFainted.length > 0) {
        this.updatePoisonedFainted();
    }
    // Once fainted messages seen, check if whole team is fainted
    if (this._checkAfterFainted) {
        this.updateAfterFainted();
    }
    // If asked after battle or item to check evolution
    if (this._checkEvolution) {
        this.checkEvolution();
    }
};
Game_Map.prototype.resetPoisonedFaintedList = function() {
    this._pokemonPoisonedFainted = [];
};
Game_Map.prototype.addPoisonedFaintedList = function(pokemon) {
    this._pokemonPoisonedFainted.push(pokemon);
};
Game_Map.prototype.updatePoisonedFainted = function() {
    if ($gameMap.isEventRunning() || $gameMessage.isBusy() || $gamePlayer.isMoving() ) { return; }
    const faintedPokemon = this._pokemonPoisonedFainted.splice(0,1)[0];
    AudioManager.playPokemonCry(faintedPokemon.id(), true)
    $gameMessage.add(faintedPokemon.name() + " fainted!")

    if (this._pokemonPoisonedFainted.length == 0) {
        this._checkAfterFainted = true;
    }
};
Game_Map.prototype.updateAfterFainted = function() {
    if ($gameMap.isEventRunning() || $gameMessage.isBusy() || $gamePlayer.isMoving() ) { return; }
    if ($gamePlayerTrainer.numberValidPokemon() == 0) {
        const lostMoney = $gamePlayerTrainer.loseMoneyAfterDefeat(); // Note the value will be used in further generations
        const message = $gamePlayerTrainer.name() + " is out of useable Pokémon!\n" +  $gamePlayerTrainer.name() + " blacked out!"
        $gameMessage.add(message);

        const location = $gamePlayerTrainer.respawnLocation();
        $gamePlayer.reserveTransfer(location.mapId,location.x,location.y,2,0);
        $gamePlayerTrainer.healTeam();
    }
    this._checkAfterFainted = false;
};
Game_Map.prototype.updateRepelEnding = function() {
    if ($gameMap.isEventRunning() || $gameMessage.isBusy() || $gamePlayer.isMoving() ) { return; }
    $gamePlayerTrainer.endRepelling();
    $gameMessage.add("Repel's effect wore off.")
};

Game_Map.prototype.updateFishing = function() {
    if ($gamePlayer.isBalloonPlaying() || $gameMessage.isBusy()) {
        return;
    }
    switch(this._fishingState) {
        case 1:
            $gameTemp.requestBalloon($gamePlayer, 8)
            this._fishingState = 2;
            break;
        case 2:
            this._fishingState = 3;
            this.PokemonMZ_calculateFishing();
            break;
        case 4:
            $gameMessage.add("Oh! It's a bite!")
            this._fishingState = 5;
            break;
        case 5:
            this._fishingState = 6;
            $gamePlayer.PokemonMZ_fishingExecuteEncounter(this._fishingRegion);
            break;
    }
};


Game_Map.prototype.askForEvolutionCheck = function() {
    this._checkEvolution = true;
};
Game_Map.prototype.checkEvolution = function() {
    this._checkEvolution = false;
    this._evolvingPokemons = [];
    for (const pokemon of $gamePlayerTrainer.pokemons()) {
        if (pokemon.hasLeveledUp()) {
            let possibleEvolution = pokemon.firstPossibleEvolution("levelUp")
            if (possibleEvolution != "") {
                this._evolvingPokemons.push([pokemon, possibleEvolution]);
            }
        }
        if (pokemon.hasBeenTraded()) {
            // Check evolution on trade must wait end of event
            if ($gameMap.isEventRunning()) {
                this._checkEvolution = true;
            } else {
                let possibleEvolution = pokemon.firstPossibleEvolution("trade")
                if (possibleEvolution != "") {
                    this._evolvingPokemons.push([pokemon, possibleEvolution]);
                }
                pokemon.clearTradedState();
            }
        }
    }
    if (this._evolvingPokemons.length > 0) {
        SceneManager.push(PokemonMZ_Scene_Evolutions);
        SceneManager.prepareNextScene(
            this._evolvingPokemons, 
            AudioManager.saveBgm(),
            AudioManager.saveBgs()
        );
    };
};
const PokemonMZ_Game_Map_isEventRunning = Game_Map.prototype.isEventRunning
Game_Map.prototype.isEventRunning = function() {
    return PokemonMZ_Game_Map_isEventRunning.call(this) || this.PokemonMZ_isAnyEventAggroing();
};
Game_Map.prototype.PokemonMZ_isAnyEventAggroing = function() {
    return this.events().some(event => event.PokemonMZ_isAggroing());
};
Game_Map.prototype.PokemonMZ_isRopeEscapable = function() {
    return this._isRopeEscapable;
};
Game_Map.prototype.PokemonMZ_useEscapeRope = function() {
    this._isUsingRope = true;
    $gameSystem.disableMenu();
    $gamePlayer.PokemonMZ_startSpinning(3, true);
};
Game_Map.prototype.PokemonMZ_isUsingEscapeRope = function() {
    return this._isUsingRope;
};
Game_Map.prototype.PokemonMZ_isTeleportAllowed = function() {
    return this._isTeleportAllowed;
};
Game_Map.prototype.PokemonMZ_isDigAllowed = function() {
    return this._isDigAllowed;
};
Game_Map.prototype.PokemonMZ_isFlyAllowed = function() {
    return this._isFlyAllowed;
};
Game_Map.prototype.PokemonMZ_isCyclingAllowed = function() {
    return this._isCyclingAllowed;
};

Game_Map.prototype.PokemonMZ_useTeleport = function() {
    this._isUsingTeleport = true;
    $gameSystem.disableMenu();
    $gamePlayer.PokemonMZ_startSpinning(3, true);
};
Game_Map.prototype.PokemonMZ_isUsingTeleport = function() {
    return this._isUsingTeleport;
};
Game_Map.prototype.PokemonMZ_useDig = function() {
    this._isUsingDig = true;
    $gameSystem.disableMenu();
    $gamePlayer.PokemonMZ_startSpinning(3, true);
};
Game_Map.prototype.PokemonMZ_isUsingDig = function() {
    return this._isUsingDig;
};
Game_Map.prototype.PokemonMZ_useCut = function(pokemon, soundEffectName) {
    // Calculate if there is anything to cut
    const d = $gamePlayer.direction();
    const x2 =  $gameMap.roundXWithDirection($gamePlayer.x, d);
    const y2 =  $gameMap.roundYWithDirection($gamePlayer.y, d);

    const frontEvents = $gameMap.eventsXy(x2, y2);
    const cutEvents = frontEvents.filter(event => event.PokemonMZ_canBeCut());

    if (cutEvents.length == 0) {
        $gameMessage.add("There isn't anything to Cut!")
        return;
    }
    pokemon.playCry();
    $gameMessage.add(pokemon.name() + " hacked away with Cut!")
    this._eventsToCut = cutEvents;
    this._soundOfCut = soundEffectName;
}
Game_Map.prototype.PokemonMZ_useFly = function(pokemon, soundEffectName, poiData) {
    // Display fly message
    pokemon.playCry();
    $gameMessage.add(pokemon.name() + " used Fly!")
    this._isUsingFly = true;
    this._flyDestination = poiData;
    this._soundOfFly = soundEffectName;
}
Game_Map.prototype.PokemonMZ_useSurf = function(pokemon, soundEffectName) {
    // Calculate if it is possible to surf or get down
    const d = $gamePlayer.direction();
    const x2 = this.roundXWithDirection($gamePlayer.x, d);
    const y2 = this.roundYWithDirection($gamePlayer.y, d);
    const regionId = this.regionId(x2,y2);

    if ($gamePlayerTrainer.isSurfing()) {
        // Cannot get down if non passable tile or water tile
        if ($gamePlayer.canPass(x2,y2,d) && !$gamePlayer.isCollidedWithCharacters(x2,y2) && !this._waterRegions.includes(regionId) ) {
            $gamePlayer.moveStraight(d);
        } else {
            $gameMessage.add("There's no place to get off!")
            return;
        }
    } else {
        if (this._waterRegions.includes(regionId)) {
            pokemon.playCry();
            $gameMessage.add($gamePlayerTrainer.name() + " got on " + pokemon.name() + "!")
            this._soundOfSurf = soundEffectName;
            if ($gamePlayerTrainer.isCycling()) {
                $gamePlayerTrainer.stopCycling(false); // Surfing drops down from bicycle
            }
            $gamePlayerTrainer.startSurfing();
        } else {
            $gameMessage.add("No surfing on " + pokemon.name() + " here!")
            return;
        }
    }
}
Game_Map.prototype.PokemonMZ_isCutting = function() {
    return this._eventsToCut && this._eventsToCut.length > 0;
};
Game_Map.prototype.PokemonMZ_isFlying = function() {
    return this._isUsingFly;
};
Game_Map.prototype.PokemonMZ_flyDestination = function() {
    return this._flyDestination;
};
Game_Map.prototype.PokemonMZ_canFishHere = function() {
    const frontRegion = $gamePlayer.PokemonMZ_frontRegionId();
    return this._waterRegions?.includes(frontRegion);
};
Game_Map.prototype.PokemonMZ_isFishing = function() {
    return this._fishingState && this._fishingState > 0;
};
Game_Map.prototype.PokemonMZ_fishingRodId = function() {
    if (this._fishingRod) {
        return this._fishingRod.pkmz_data.id ?? "";
    } else {
        return "";
    }
    return this._fishingState && this._fishingState > 0;
};
Game_Map.prototype.PokemonMZ_startFishing = function(itemIntId) {
    const frontRegion = $gamePlayer.PokemonMZ_frontRegionId();
    const itemRod = $dataItems[itemIntId];
    if (itemRod) {
        $gameSystem.disableMenu();
        this._fishingRod = itemRod;
        this._fishingState = 1;
        this._fishingRegion = frontRegion;
        $gameMessage.add($gamePlayerTrainer.name() + " used " + itemRod.name + "!");
    }
};
Game_Map.prototype.PokemonMZ_calculateFishing = function(itemIntId) {
    const troopId = $gamePlayer.PokemonMZ_fishingMakeEncounterTroopId(this._fishingRegion);

    if (troopId && $dataTroops[troopId]) {
        // Region found in encounters. However this doesn't mean the encounter has a fishing pokemon
        // We try to see if a wild pokemon can be encountered
        const troopData = $dataTroops[troopId].pkmz_data
        const testPokemon = $PokemonMZ_gameBattle.chooseWildPokemon(troopData.pokemons)
        if (testPokemon) {
            // Check with bite chance if the battle will start
            if (Math.random() < this._fishingRod.pkmz_data.biteChance / 100) {
                // Bite, we display exclamation balloon
                $gameTemp.requestBalloon($gamePlayer, 1)
                this._fishingState = 4;
            } else {
                $gameMessage.add("Not even a nibble!");
                this.PokemonMZ_endFishing();
            }
        } else {
            // Nothing matches fishing with the chosen rod
            $gameMessage.add("Looks like there's nothing here.");
            this.PokemonMZ_endFishing();
        }
    } else {
        // Region not found in encounters
        $gameMessage.add("Looks like there's nothing here.");
        this.PokemonMZ_endFishing();
    }
};
Game_Map.prototype.PokemonMZ_endFishing = function() {
    this._fishingState = 0;
    this._fishingRod = null;
    this._fishingRegion = 0;
    $gameSystem.enableMenu();
};
Game_Map.prototype.PokemonMZ_switchCycling = function() {
    if (!$gamePlayerTrainer.isCycling()) {
        $gamePlayerTrainer.startCycling(true);
    } else {
        $gamePlayerTrainer.stopCycling(true);
    }
};
const PokemonMZ_Game_Map_autoplay = Game_Map.prototype.autoplay;
Game_Map.prototype.autoplay = function() {
    if ($dataMap.autoplayBgm && $gamePlayer.PokemonMZ_isCycling()) {
        $gameSystem.saveWalkingBgm2();
    } else if ($dataMap.autoplayBgm && $gamePlayer.PokemonMZ_isSurfing()) {
        $gameSystem.saveWalkingBgm2();
    } else {
        PokemonMZ_Game_Map_autoplay.call(this);
    }
};
const PokemonMZ_Game_Map_encounterStep = Game_Map.prototype.encounterStep;
Game_Map.prototype.encounterStep = function() {
    // Increase encounter rate while cycling
    let steps = PokemonMZ_Game_Map_encounterStep.call(this);
    if ($gamePlayer.PokemonMZ_isCycling()) {
        steps = Math.floor(0.75*steps);
    }
    return steps;
};
Game_Map.prototype.PokemonMZ_useItemFinder = function(range, soundName) {
    let foundItem = false;

    const x = $gamePlayer.x;
    const y = $gamePlayer.y;
    for (const event of this.PokemonMZ_eventsAtRange(x,y,range)) {
        if (event.PokemonMZ_isHiddenItem()) {
            foundItem = true;
        }
    }

    if (foundItem) {
        AudioManager.playStandardSe(soundName);
        $gameMessage.add("Yes! Item Finder indicates there's an item nearby.")
    } else {
        $gameMessage.add("Nope! Item Finder isn't responding.")
    }
};
Game_Map.prototype.PokemonMZ_eventsAtRange = function(x,y,range) {
    const foundEvents = [];
    for (const event of this.events()) {
        let distance = Math.sqrt(Math.pow(event.y-y,2) + Math.pow(event.x-x, 2));
        if (distance <= range) {
            foundEvents.push(event);
        }
    }
    return foundEvents;
};
Game_Map.prototype.PokemonMZ_isDark = function() {
    return this._isDark && !$gamePlayerTrainer.isUsingFlash();
};
Game_Map.prototype.PokemonMZ_randomizeSlotMachinePayout = function(playerBet) {
    // Simulate the result of a game of slot machines
    const payoutMultiplier = 5;
    const numElements = 15;

    const reels = [
        ["berries","bar"    ,"arbok"  ,"meowth","7"     ,"berries","bar"    ,"arbok","smogo","7"      ,"berries","bar"  ,"smogo"  ,"meowth" ,"7"     ],
        ["arbok"  ,"berries","smogo"  ,"7"     ,"meowth","berries","arbok"  ,"smogo","bar"  ,"berries","arbok"  ,"smogo","berries","bar"    ,"meowth"],
        ["arbok"  ,"meowth" ,"berries","smogo" ,"arbok" ,"meowth" ,"berries","smogo","arbok","7"      ,"bar"    ,"arbok","meowth" ,"berries","smogo" ],
    ]
    const stops = [Math.randomInt(numElements),Math.randomInt(numElements),Math.randomInt(numElements)];
    const finalTable = []

    for (let i=0; i<3; i++) {
        const reel = reels[i];
        const stop = stops[i];
        const prev = stop > 0 ? reel[stop-1] : reel[numElements-1];
        const curr = reel[stop];
        const next = stop < numElements-1 ? reel[stop+1] : reel[0];
        finalTable.push([prev,curr,next])
    }

    let payout = 0;
    if (playerBet >= 1) {
        // 1 bet only allows the middle line to give money
        payout += this.PokemonMZ_slotMachineLinePayout(finalTable[0][1] + finalTable[1][1] + finalTable[2][1])
    }
    if (playerBet >= 2) {
        // 2 bet add top and bottom lines
        payout += this.PokemonMZ_slotMachineLinePayout(finalTable[0][0] + finalTable[1][0] + finalTable[2][0])
        payout += this.PokemonMZ_slotMachineLinePayout(finalTable[0][2] + finalTable[1][2] + finalTable[2][2])
    }
    if (playerBet >= 3) {
        // 3 bet add diagonals
        payout += this.PokemonMZ_slotMachineLinePayout(finalTable[0][0] + finalTable[1][1] + finalTable[2][2])
        payout += this.PokemonMZ_slotMachineLinePayout(finalTable[0][2] + finalTable[1][1] + finalTable[2][0])
    }

    // Add mastery chances to allow more gains for the player
    if (payout === 0) {
        const masteryChance = Math.randomInt(100);
        if (masteryChance < 20*playerBet) {
            payout = 1;
        }
    }
    
    return payout*payoutMultiplier*playerBet;
}
Game_Map.prototype.PokemonMZ_slotMachineLinePayout = function(lineData) {
    switch (lineData) {
    case "777":
        return 300;
    case "barbarbar":
        return 100;
    case "meowthmeowthmeowth":
    case "arbokarbokarbok":
    case "smogosmogosmogo":   
        return 15;
    case "berriesberriesberries":
        return 8;
    }
    return 0;
};



// Game_Interpreter edits
Game_Interpreter.prototype.command302 = function(params) {
    if (!$gameParty.inBattle()) {
        const goods = [params];
        while (this.nextEventCode() === 605) {
            this._index++;
            goods.push(this.currentCommand().parameters);
        }
        SceneManager.push(PokemonMZ_Scene_Shop);
        SceneManager.prepareNextScene(goods, params[4]);
    }
    return true;
};
Game_Interpreter.prototype.command301 = function(params) {
    if (!$gameParty.inBattle()) {
        let troopId;
        if (params[0] === 0) {
            // Direct designation
            troopId = params[1];
        } else if (params[0] === 1) {
            // Designation with a variable
            troopId = $gameVariables.value(params[1]);
        } else {
            // Same as Random Encounters
            troopId = $gamePlayer.makeEncounterTroopId();
        }
        if ($dataTroops[troopId]) {
            PokemonMZ_BattleManager.setup(troopId, params[2], params[3]);
            if (!PokemonMZ_BattleManager.abortingWildEncounter()) {
                PokemonMZ_BattleManager.setEventCallback(n => {
                    this._branch[this._indent] = n;
                });
                $gamePlayer.makeEncounterCount();
                SceneManager.push(PokemonMZ_Scene_Battle);
            }
        }
    }
    return true;
};

// PokemonMZ_Game_Trainer
// The base class for all game trainers
function PokemonMZ_Game_Trainer() {
    this.initialize(...arguments);
}
PokemonMZ_Game_Trainer.prototype.initialize = function(sourceActorId) {
    // SourceActorId: ID of the actor the images come from.
    this.initMembers(sourceActorId);
};
PokemonMZ_Game_Trainer.prototype.initMembers = function(sourceActorId) {
    this._actorId = sourceActorId;
    this._pokemons = [];
    this._money = 0;
    this._ia = "generic";
    this._iaModifiers = null;
    this._defeatText = "";
    this._victoryText = "";
};
PokemonMZ_Game_Trainer.prototype.money = function() {
    return this._money;
};
PokemonMZ_Game_Trainer.prototype.name = function() {
    return $gameActors.actor(this._actorId).name();
};
PokemonMZ_Game_Trainer.prototype.characterName = function() {
    return $gameActors.actor(this._actorId).characterName();
};
PokemonMZ_Game_Trainer.prototype.characterIndex = function() {
    return $gameActors.actor(this._actorId).characterIndex();
};
PokemonMZ_Game_Trainer.prototype.battlerName = function() {
    return $gameActors.actor(this._actorId).battlerName();
};
PokemonMZ_Game_Trainer.prototype.hasPokemon = function() {
   return this._pokemons.length > 0; 
};
PokemonMZ_Game_Trainer.prototype.setIa = function(ia) {
   this._ia = ia;
};
PokemonMZ_Game_Trainer.prototype.setIaModifiers = function(modifiers) {
   this._iaModifiers = modifiers;
};
PokemonMZ_Game_Trainer.prototype.ia = function() {
   return this._ia;
};
PokemonMZ_Game_Trainer.prototype.iaModifiers = function() {
   return this._iaModifiers;
};
PokemonMZ_Game_Trainer.prototype.setMoney = function(money) {
   this._money = money;
};
PokemonMZ_Game_Trainer.prototype.setDefeatText = function(text) {
   this._defeatText = text;
};
PokemonMZ_Game_Trainer.prototype.setVictoryText = function(text) {
   this._victoryText = text;
};
PokemonMZ_Game_Trainer.prototype.defeatText = function() {
   return this._defeatText;
};
PokemonMZ_Game_Trainer.prototype.victoryText = function() {
   return this._victoryText;
};
PokemonMZ_Game_Trainer.prototype.canUse = function(item) { 
    // Cannot use items not usable by trainer
    if (item.pkmz_data.user != "trainer") {
        return false;
    }
    // If item is for pokemon, must have pokemon
    if (item.pkmz_data.target == 'pokemon') {
        if (!$gamePlayerTrainer.hasPokemon()) {
            return false;
        }
    }
    return true;
};
PokemonMZ_Game_Trainer.prototype.canToss = function(item) { //TODO
    // TODO: Forbid tossing key items
    return true;
};
PokemonMZ_Game_Trainer.prototype.addPokemonToParty = function(pokemon) {
    this._pokemons.push(pokemon);
};
PokemonMZ_Game_Trainer.prototype.firstPokemon = function() {
    return this._pokemons.length > 0 ? this._pokemons[0] : null;
};
PokemonMZ_Game_Trainer.prototype.firstBattleReadyPokemon = function() {
    for (const pokemon of this._pokemons) {
        if (!pokemon.isFainted()) { return pokemon; }
    }
    return null;
};
PokemonMZ_Game_Trainer.prototype.firstBattleReadyPokemonIndex = function() {
    for (let i=0; i < this._pokemons.length; i++) {
        let pokemon = this._pokemons[i]
        if (!pokemon.isFainted()) { return i; }
    }
    return null;
};
PokemonMZ_Game_Trainer.prototype.hasRemainingBattleReadyPokemon = function() {
    for (const pokemon of this._pokemons) {
        if (!pokemon.isFainted()) { return true; }
    }
    return false;
};
PokemonMZ_Game_Trainer.prototype.pokemon = function(index) {
    if (this._pokemons.length > index) {
        return this._pokemons[index];
    } else {
        return null;
    }
};
PokemonMZ_Game_Trainer.prototype.pokemons = function() {
    return this._pokemons;
};
PokemonMZ_Game_Trainer.prototype.numPokemons = function() {
    return this._pokemons.length;
};
PokemonMZ_Game_Trainer.prototype.healTeam = function() {
    for (const pokemon of this._pokemons) {
        pokemon.heal();
    }
};
PokemonMZ_Game_Trainer.prototype.numberValidPokemon = function() {
    // Return the number of non fainted Pokemon inside the party
    let validPokemon = 0;
    for (const pokemon of this._pokemons) {
        if (!pokemon.isFainted()) { validPokemon++; }
    }
    return validPokemon;
};
PokemonMZ_Game_Trainer.prototype.swapPokemons = function(index1, index2) {
    const pokemon1 = this._pokemons[index1];
    const pokemon2 = this._pokemons[index2];

    this._pokemons[index1] = pokemon2;
    this._pokemons[index2] = pokemon1;
};

// PokemonMZ_Game_TrainerPlayer
// The class for player trainer, dealing with items, pokedex, etc.
function PokemonMZ_Game_TrainerPlayer() {
    this.initialize(...arguments);
}
PokemonMZ_Game_TrainerPlayer.prototype = Object.create(PokemonMZ_Game_Trainer.prototype);
PokemonMZ_Game_TrainerPlayer.prototype.constructor = PokemonMZ_Game_TrainerPlayer;
PokemonMZ_Game_TrainerPlayer.prototype.initMembers = function(sourceActorId) {
    PokemonMZ_Game_Trainer.prototype.initMembers.call(this, sourceActorId);
    this._uid = crypto.getRandomValues(new Uint32Array(1))[0];
    this._trainedId = crypto.getRandomValues(new Uint16Array(1))[0];
    this._badges = [];
    this._coins = 0;
    this._ia = "player";
    this._respawnLocation = {"mapId":1,"x":0,"y":0};
    this._isRepelling = false;
    this._repelSteps = 0;
    this._isCycling = false;
    this._isUsingFlash = false;
    this._isUsingStrength = false;
    this._isSurfing = false;
    this._visitedLocations = {};
    this._lastBagItemSelectedIndex = 0;
    this._lastStoredItemSelectedIndex = 0;
    this._lastBattleItemSelectedIndex = 0;
    this._hallOfFames = [];
    this.initializeItems();
    this.initializeBoxes();
    this.initializePokedex();
    this.initializeDayCare();
};
PokemonMZ_Game_TrainerPlayer.prototype.initializeItems = function() {
    this._items = {};
    this._storedItems = {};
    switch(PokemonMZ.bagMechanicsGeneration) {
    case 1:
        this._items.everything = {};
        this._storedItems.everything = {};
        break;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.numBoxes = function() {
    return 12;
};
PokemonMZ_Game_TrainerPlayer.prototype.pokemonsPerBox = function() {
    return 20;
};
PokemonMZ_Game_TrainerPlayer.prototype.initializeBoxes = function() {
    const boxCount = this.numBoxes();
    this._boxes = [];
    this._selectedBoxIndex = 0;

    for (let i=0; i<boxCount; i++) {
        this._boxes.push({
            "name":"Box No. " + String(i+1),
            "enabled":true,
            "pokemons":[]
        })
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.initializePokedex = function() {
    this._pokedexRegion = "";
    this._seenPokemons = [];
    this._capturedPokemons = [];
};
PokemonMZ_Game_TrainerPlayer.prototype.initializeDayCare = function() {
    this._dayCarePokemons = [];
};
PokemonMZ_Game_TrainerPlayer.prototype.givePokedex = function(region) {
    this._pokedexRegion = region;
};
PokemonMZ_Game_TrainerPlayer.prototype.hasPokedex = function() {
    return this._pokedexRegion != "";
};
PokemonMZ_Game_TrainerPlayer.prototype.pokedexRegion = function() {
    return this._pokedexRegion;
};
PokemonMZ_Game_TrainerPlayer.prototype.reloadAllPokemonData = function() {
    for (const pokemon of this._pokemons) {
        pokemon.reloadData();
    }
    for (const box of this._boxes) {
        for (const pokemon of box.pokemons) {
            pokemon.reloadData();
        }
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.addSeenPokemon = function(pokemonStrId) {
    if (!this._seenPokemons.includes(pokemonStrId)) {
        this._seenPokemons.push(pokemonStrId);
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.addCapturedPokemon = function(pokemonStrId) {
    if (!this._capturedPokemons.includes(pokemonStrId)) {
        this._capturedPokemons.push(pokemonStrId);
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.isPokemonSeen = function(pokemonStrId) {
    return this._seenPokemons.includes(pokemonStrId);
};
PokemonMZ_Game_TrainerPlayer.prototype.isPokemonCaptured = function(pokemonStrId) {
    return this._capturedPokemons.includes(pokemonStrId);
};
PokemonMZ_Game_TrainerPlayer.prototype.numPokemonSeen = function() {
    return this._seenPokemons.length;
};
PokemonMZ_Game_TrainerPlayer.prototype.numPokemonCaptured = function() {
    return this._capturedPokemons.length;
};
PokemonMZ_Game_TrainerPlayer.prototype.ownsPokemon = function(pokemonStrId) {
    return this._capturedPokemons.includes(pokemonStrId);
};
PokemonMZ_Game_TrainerPlayer.prototype.selectedBox = function() {
    return this._selectedBoxIndex;
};
PokemonMZ_Game_TrainerPlayer.prototype.setSelectedBox = function(intBoxId) {
    this._selectedBoxIndex = intBoxId;
};
PokemonMZ_Game_TrainerPlayer.prototype.boxName = function(intBoxId) {
    return this._boxes[intBoxId].name;
};
PokemonMZ_Game_TrainerPlayer.prototype.boxHasPokemons = function(intBoxId) {
    return this._boxes[intBoxId].pokemons.length > 0;
};
PokemonMZ_Game_TrainerPlayer.prototype.boxPokemonCount = function(intBoxId) {
    return this._boxes[intBoxId].pokemons.length;
};
PokemonMZ_Game_TrainerPlayer.prototype.boxHasRoom = function(intBoxId) {
    return this._boxes[intBoxId].pokemons.length < this.pokemonsPerBox();
};
PokemonMZ_Game_TrainerPlayer.prototype.currentBoxName = function() {
    return this.boxName(this._selectedBoxIndex);
};
PokemonMZ_Game_TrainerPlayer.prototype.currentBoxHasPokemon = function() {
    return this.boxHasPokemons(this._selectedBoxIndex);
};
PokemonMZ_Game_TrainerPlayer.prototype.currentBoxPokemonCount = function() {
    return this.boxPokemonCount(this._selectedBoxIndex);
};
PokemonMZ_Game_TrainerPlayer.prototype.currentBoxPokemons = function() {
    return this._boxes[this._selectedBoxIndex].pokemons;
};
PokemonMZ_Game_TrainerPlayer.prototype.currentBoxPokemon = function(index) {
    return this._boxes[this._selectedBoxIndex].pokemons[index];
};
PokemonMZ_Game_TrainerPlayer.prototype.currentBoxHasRoom = function() {
    return this.boxHasRoom(this._selectedBoxIndex);
};
PokemonMZ_Game_TrainerPlayer.prototype.canDepositInCurrentBox = function() {
    return this.currentBoxHasRoom() && this.numPokemons() > 1;
};
PokemonMZ_Game_TrainerPlayer.prototype.ia = function() {
   return "player";
};
PokemonMZ_Game_TrainerPlayer.prototype.uid = function() {
    return this._uid;
};
PokemonMZ_Game_TrainerPlayer.prototype.trainerId = function() {
    return this._trainedId;
};
PokemonMZ_Game_TrainerPlayer.prototype.respawnLocation = function() {
    return this._respawnLocation;
};
PokemonMZ_Game_TrainerPlayer.prototype.setRespawnLocation = function(mapId, x, y) {
    this._respawnLocation = {"mapId":mapId,"x":x,"y":y};
};
PokemonMZ_Game_TrainerPlayer.prototype.addMoney = function(amount) {
    this._money += amount;
};
PokemonMZ_Game_TrainerPlayer.prototype.removeMoney = function(amount) {
    this._money -= amount;
};
PokemonMZ_Game_TrainerPlayer.prototype.coins = function() {
    return this._coins ?? 0;
};
PokemonMZ_Game_TrainerPlayer.prototype.addCoins = function(amount) {
    this._coins += amount;
};
PokemonMZ_Game_TrainerPlayer.prototype.removeCoins = function(amount) {
    this._coins -= amount;
};
PokemonMZ_Game_TrainerPlayer.prototype.badgesCount = function() {
    return this._badges.length;
};
PokemonMZ_Game_TrainerPlayer.prototype.hasBadge = function(itemIntId) {
    return this._badges.includes(itemIntId);
};
PokemonMZ_Game_TrainerPlayer.prototype.giveBadge = function(itemIntId) {
    if (!this.hasBadge(itemIntId)) {
        this._badges.push(itemIntId);
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.badgeBoosts = function(side, mode) {
    let patk = 1.0;
    let pdef = 1.0;
    let satk = 1.0;
    let sdef = 1.0;
    let spd = 1.0;

    if ((side == "player" && mode == "attack") || (side == "enemy" && mode == "defense")) {
        for (const badgeIntId of this._badges) {
            let itemData = $dataItems[badgeIntId].pkmz_data;
            if (itemData.category != "badge") { continue; }
            switch(itemData.effect) {
            case "passivePatkBoost":
                patk += itemData.boostPercent/100;
                break;
            case "passivePdefBoost":
                pdef += itemData.boostPercent/100;
                break;
            case "passiveSpcBoost":
                satk += itemData.boostPercent/100;
                sdef += itemData.boostPercent/100;
                break;
            case "passiveSpdBoost":
                spd += itemData.boostPercent/100;
                break;
            }
        }
    }
    return {"patk":patk,"pdef":pdef,"satk":satk,"sdef":sdef,"spd":spd}
};
PokemonMZ_Game_TrainerPlayer.prototype.badgeObedience = function() {
    let obedienceLevel = 10;
    for (const badgeIntId of this._badges) {
        let itemData = $dataItems[badgeIntId].pkmz_data;
        if (itemData.category != "badge") { continue; }

        if (itemData.obedienceLevel) {
            if (itemData.obedienceLevel == -1) {
                obedienceLevel = -1;
                break;
            }
            if (itemData.obedienceLevel > obedienceLevel) {
                obedienceLevel = itemData.obedienceLevel;
            }
        }
    }
    return obedienceLevel;
};
PokemonMZ_Game_TrainerPlayer.prototype.canDash = function() {
    // Placeholder for later - running Shoes
    return false;
}
PokemonMZ_Game_TrainerPlayer.prototype.hasBagItems = function() {
    switch(PokemonMZ.bagMechanicsGeneration) {
    case 1:
        return Object.keys(this._items.everything).length > 0;
    default:
        return false;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.hasStoredItems = function() {
    switch(PokemonMZ.bagMechanicsGeneration) {
    case 1:
        return Object.keys(this._storedItems.everything).length > 0;
    default:
        return false;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.maxSingleBagItemQuantity = function() {
    return 99;
};
PokemonMZ_Game_TrainerPlayer.prototype.numBagItems = function(itemIntId) {
    switch(PokemonMZ.bagMechanicsGeneration) {
    case 1:
        return this._items.everything[itemIntId] || 0;
    default:
        return 0;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.numStoredItems = function(itemIntId) {
    switch(PokemonMZ.bagMechanicsGeneration) {
    case 1:
        return this._storedItems.everything[itemIntId] || 0;
    default:
        return 0;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.hasExpShare = function() {
    let found = false;
    for (const item of this.bagItems()) {
        if (item.pkmz_data?.effect == "expShare") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_TrainerPlayer.prototype.hasItem = function(itemIntId) {
    return this.numBagItems(itemIntId) > 0;
};
PokemonMZ_Game_TrainerPlayer.prototype.gainBagItem = function(itemIntId, amount) {
    const lastNumber = this.numBagItems(itemIntId);
    const newNumber = lastNumber + amount;
    
    switch(PokemonMZ.bagMechanicsGeneration) {
    case 1:
        if (newNumber > 0) {
            this._items.everything[itemIntId] = newNumber;
        } else {
            delete this._items.everything[itemIntId]
        }
        break;
    }

    $gameMap.requestRefresh();
};
PokemonMZ_Game_TrainerPlayer.prototype.loseBagItem = function(itemIntId, amount) {
    this.gainBagItem(itemIntId, -amount);
};
PokemonMZ_Game_TrainerPlayer.prototype.gainStoredItem = function(itemIntId, amount) {
    const lastNumber = this.numStoredItems(itemIntId);
    const newNumber = lastNumber + amount;
    
    switch(PokemonMZ.bagMechanicsGeneration) {
    case 1:
        if (newNumber > 0) {
            this._storedItems.everything[itemIntId] = newNumber;
        } else {
            delete this._storedItems.everything[itemIntId]
        }
        break;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.bagItems = function() {
    switch(PokemonMZ.bagMechanicsGeneration) {
    case 1:
        return $dataItemsOrder
            .map(stringId => $dataItems[$dataItemsIndex[stringId]])
            .filter(item => item && this._items.everything[item.id]);
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.battleBagItems = function() {
    switch(PokemonMZ.bagMechanicsGeneration) {
    case 1:
        return $dataItemsOrder
            .map(stringId => $dataItems[$dataItemsIndex[stringId]])
            .filter(item => item && this._items.everything[item.id] && item.pkmz_data.battle);
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.storedItems = function() {
    switch(PokemonMZ.bagMechanicsGeneration) {
    case 1:
        return $dataItemsOrder
            .map(stringId => $dataItems[$dataItemsIndex[stringId]])
            .filter(item => item && this._storedItems.everything[item.id]);
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.canGetPokemon = function() {
    // Check if player has room in party or current box
    return (
        this.canGetPokemonInParty() ||
        this.canGetPokemonInCurrentBox()
    );
};
PokemonMZ_Game_TrainerPlayer.prototype.canGetPokemonInParty = function() {
    return this._pokemons.length < 6;
};
PokemonMZ_Game_TrainerPlayer.prototype.canGetPokemonInCurrentBox = function() {
    return this.currentBoxHasRoom(); 
};
PokemonMZ_Game_TrainerPlayer.prototype.givePokemonBeforeNickname = function(pokemon, destination) {
    // Create Pokemon and display nickname windows
    if (this.canGetPokemon()) {
        $gameTemp.pokemon = pokemon;
        SceneManager.push(PokemonMZ_Scene_PokemonNickname);
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.givePokemonAfterNickname = function(pokemon) {
    this.addSeenPokemon(pokemon._data.id);
    this.addCapturedPokemon(pokemon._data.id);

    // Now add the pokemon to the party, or the box
    if (this.canGetPokemonInParty()) {
        this.addPokemonToParty(pokemon);
    } else if (this.canGetPokemonInCurrentBox()) {
        this.addPokemonToCurrentBox(pokemon);
        const boxName = this.currentBoxName();
        const message = "There's no more room for Pokémon!\n" + pokemon.name() + " was sent to Pokémon " + boxName + " on PC!"
        $gameMessage.add(message);
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.addPokemonToBox = function(pokemon, intBoxId) {
    if (this.boxHasRoom(intBoxId)) {
        this._boxes[intBoxId].pokemons.push(pokemon);
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.addPokemonToCurrentBox = function(pokemon) {
    this.addPokemonToBox(pokemon, this._selectedBoxIndex);
};
PokemonMZ_Game_TrainerPlayer.prototype.removePokemonAtIndex = function(intIndex) {
    this._pokemons.splice(intIndex,1);
};
PokemonMZ_Game_TrainerPlayer.prototype.removePokemonFromCurrentBoxAtIndex = function(intIndex) {
    this._boxes[this._selectedBoxIndex].pokemons.splice(intIndex,1);
};
PokemonMZ_Game_TrainerPlayer.prototype.loseMoneyAfterDefeat = function() {
    // Generation 1 - Lose half money
    const lostMoney = Math.floor(this._money / 2);
    this._money -= lostMoney;
    return lostMoney;
};
PokemonMZ_Game_TrainerPlayer.prototype.calculatePoisonOnMap = function() {
    // Generation 1 - Pokemon lose hp every four steps if poisoned
    const poisonDamage = 1;    
    const numStepsDivider = 4;
    if ($gameParty.steps() % numStepsDivider != 0) { return; }

    let isAnyPokemonPoisoned = false;
    for (const pokemon of this._pokemons) {
        if (pokemon.isPoisoned()) { 
            isAnyPokemonPoisoned = true;
        }
    }

    if (isAnyPokemonPoisoned) {
        AudioManager.playStandardSe(PokemonMZ.poisonStepSE);
        $gameScreen.startShake(3, 3, 20);
    }

    $gameMap.resetPoisonedFaintedList();

    for (const pokemon of this._pokemons) {
        if (!pokemon.isPoisoned()) { continue; }
        let pokemonMaxHp = pokemon.mhp();

        let newHp = pokemon.hp() - poisonDamage;
        if (newHp < 0) { newHp = 0; }
        if (newHp > pokemonMaxHp) { newHp = pokemonMaxHp; }

        pokemon.setHp(newHp);
        if (pokemon.isFainted()) {
            pokemon.cleanAfterFaint();
            $gameMap.addPoisonedFaintedList(pokemon);    
        }
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.resetAllLeveledUpStates = function() {
    for (const pokemon of this._pokemons) {
        pokemon.resetHasLeveledUp();
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.startRepelling = function(steps) {
    this._isRepelling = true;
    this._repelSteps = steps;
};
PokemonMZ_Game_TrainerPlayer.prototype.endRepelling = function() {
    this._isRepelling = false;
    this._repelSteps = 0;
};
PokemonMZ_Game_TrainerPlayer.prototype.decreaseRepelSteps = function() {
    if (this.isRepelling()) {
        this._repelSteps--;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.isRepelling = function() {
    return this._isRepelling;
};
PokemonMZ_Game_TrainerPlayer.prototype.isFishing = function() {
    return $gameMap.PokemonMZ_isFishing();
};
PokemonMZ_Game_TrainerPlayer.prototype.repelSteps = function() {
    return this._repelSteps ? this._repelSteps : 0;
};
PokemonMZ_Game_TrainerPlayer.prototype.isPokemonAtDayCare = function() {
    if (this._dayCarePokemons) {
        return this._dayCarePokemons.length > 0;
    } else {
        this.initializeDayCare();
        return false;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.addPokemonAtDayCareFromParty = function(partyIndex) {
    if (!this._dayCarePokemons) {
        this.initializeDayCare();
    }

    if (!this.isPokemonAtDayCare() && this.canDepositIndexAtDayCare(partyIndex)) {
        const pokemon = this.pokemon(partyIndex);
        if (pokemon && !pokemon.hasHmMove()) { // Cannot deposit pokemon with HM in gen 1
            const depositedPokemon = new PokemonMZ_Game_Pokemon(pokemon.intEnemyId(), pokemon.level());
            depositedPokemon.cloneFromPokemon(pokemon);
            depositedPokemon.heal();
            this._dayCarePokemons.push({
                "pokemon":depositedPokemon,
                "depositSteps":$gameParty.steps(),
            });
            $gamePlayerTrainer.removePokemonAtIndex(partyIndex);
        }
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.canDepositIndexAtDayCare = function(partyIndex) {
    // Check if after deposit at least one other pokemon in party isn't ko.
    let viablePokemons = 0;
    for (let i=0; i<this._pokemons.length; i++) {
        if (i == partyIndex) { continue; }
        if (!this._pokemons[i].isFainted()) {
            viablePokemons++;
        }
    }
    return viablePokemons > 0;
};
PokemonMZ_Game_TrainerPlayer.prototype.pokemonAtDayCare = function() {
    if (this._dayCarePokemons) {
        if (this._dayCarePokemons[0]) {
            return this._dayCarePokemons[0].pokemon;
        }
    } else {
        this.initializeDayCare();
        return false;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.pokemonAtDayCareExpEarned = function() {
    if (this.isPokemonAtDayCare()) {
        const pokemonData = this._dayCarePokemons[0];
        if (pokemonData) {
            return $gameParty.steps() - pokemonData.depositSteps;
        } else {
            return 0;
        }
    } else {
        return 0;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.pokemonAtDayCareLevelGained = function() {
    if (this.isPokemonAtDayCare()) {
        const expGained = this.pokemonAtDayCareExpEarned();
        const pokemonData = this._dayCarePokemons[0];
        if (pokemonData) {
            const pokemon = pokemonData.pokemon;
            const tempPokemon = new PokemonMZ_Game_Pokemon(pokemon.intEnemyId(), pokemon.level());
            tempPokemon.cloneFromPokemon(pokemon);
            tempPokemon.gainExp(expGained);
            return tempPokemon.level() - pokemon.level();
        } else {
            return 0;
        }
    } else {
        return 0;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.retrievePokemonFromDayCare = function() {
    if (this.isPokemonAtDayCare() && this.canGetPokemonInParty()) {
        const pokemonData = this._dayCarePokemons[0];
        if (!pokemonData) { return; }
            const expGained = this.pokemonAtDayCareExpEarned();
            const pokemon = pokemonData.pokemon;

            const dayCarePokemon = new PokemonMZ_Game_Pokemon(pokemon.intEnemyId(), pokemon.level());
            dayCarePokemon.cloneFromPokemon(pokemon);
            dayCarePokemon.gainExp(expGained);
            dayCarePokemon.heal();
            dayCarePokemon.learnAllWaitingMoves();

            $gamePlayerTrainer.addPokemonToParty(dayCarePokemon);
            this._dayCarePokemons.splice(0,1); //Remove pokemon from daycare
    };
};
PokemonMZ_Game_TrainerPlayer.prototype.tradePartyPokemon = function(partyIndex, tradedPokemon) {
    this._pokemons[partyIndex] = tradedPokemon;
};
PokemonMZ_Game_TrainerPlayer.prototype.generateTradedPokemon = function(pokemonIntId, level, nickname, trainerName) {
    const pokemon = new PokemonMZ_Game_Pokemon(pokemonIntId, level);
    const trainerId = crypto.getRandomValues(new Uint16Array(1))[0];
    pokemon.setTrainerInfo(trainerId, trainerName)
    pokemon.setNickname(nickname);
    pokemon.setAsTraded();

    return pokemon
};
PokemonMZ_Game_TrainerPlayer.prototype.isCycling = function() {
    return this._isCycling;
};
PokemonMZ_Game_TrainerPlayer.prototype.isSurfing = function() {
    return this._isSurfing;
};
PokemonMZ_Game_TrainerPlayer.prototype.startCycling = function(displayMessage) {
    if ($gameMap.PokemonMZ_isCyclingAllowed()) {
        this._isCycling = true;
        $gamePlayer.refresh();

        if (PokemonMZ.bicycleBGM) {
            $gameSystem.saveWalkingBgm();
            AudioManager.playBgm({
                "name":PokemonMZ.bicycleBGM,
                "pan":0,
                "volume":100,
                "pitch":100
            });
        }
        
        if (displayMessage) {
            $gameMessage.add($gamePlayerTrainer.name() + " got on the Bicycle!")
        }
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.stopCycling = function(displayMessage) {
    this._isCycling = false;
    $gamePlayer.refresh();
    $gameSystem.replayWalkingBgm();
    if (displayMessage) {
        $gameMessage.add($gamePlayerTrainer.name() + " got off the Bicycle.")
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.setAsSurfing = function() {
    this._isSurfing = true;
    $gamePlayer.refresh();
    if (PokemonMZ.surfBGM) {
        $gameSystem.saveWalkingBgm();
        AudioManager.playBgm({
            "name":PokemonMZ.surfBGM,
            "pan":0,
            "volume":100,
            "pitch":100
        });
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.startSurfing = function() {
    this._isSurfing = true;
    $gamePlayer.moveStraight($gamePlayer.direction());
    $gamePlayer.refresh();

    if (PokemonMZ.surfBGM) {
        $gameSystem.saveWalkingBgm();
        AudioManager.playBgm({
            "name":PokemonMZ.surfBGM,
            "pan":0,
            "volume":100,
            "pitch":100
        });
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.stopSurfing = function() {
    this._isSurfing = false;
    $gamePlayer.refresh();
    $gameSystem.replayWalkingBgm();
};
PokemonMZ_Game_TrainerPlayer.prototype.isOnForcedCyclingRegion = function() {
    const forcedCyclingRegions = $gameMap.forcedCyclingRegions() ?? [];
    return forcedCyclingRegions.includes($gamePlayer.regionId());
}
PokemonMZ_Game_TrainerPlayer.prototype.checkForcedCycling = function() {
    if ($gameMap.PokemonMZ_isCyclingAllowed() && !$gamePlayerTrainer.isCycling() && this.isOnForcedCyclingRegion()) {
        $gamePlayerTrainer.startCycling();
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.startUsingFlash = function() {
    if ($gameMap.PokemonMZ_isDark()) {
        this._isUsingFlash = true;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.stopUsingFlash = function() {
    this._isUsingFlash = false;
};
PokemonMZ_Game_TrainerPlayer.prototype.isUsingFlash = function() {
    return this._isUsingFlash;
};
PokemonMZ_Game_TrainerPlayer.prototype.startUsingStrength = function() {
    this._isUsingStrength = true;
};
PokemonMZ_Game_TrainerPlayer.prototype.stopUsingStrength = function() {
    this._isUsingStrength = false;
};
PokemonMZ_Game_TrainerPlayer.prototype.isUsingStrength = function() {
    return this._isUsingStrength;
};
PokemonMZ_Game_TrainerPlayer.prototype.addVisitedLocation = function(regionId, poiId) {
    if (!this._visitedLocations) { 
        this._visitedLocations = {}; 
    }

    if (!Object.keys(this._visitedLocations).includes(String(regionId))) {
        this._visitedLocations[regionId] = [];
    }
    if (!this._visitedLocations[regionId].includes(poiId)) {
        this._visitedLocations[regionId].push(poiId);
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.hasVisitedLocation = function(regionId, poiId) {
    if (this._visitedLocations) {
        if (this._visitedLocations[regionId]) {
            return this._visitedLocations[regionId].includes(poiId);
        } else {
            return false;
        }
    } else {
        return false;
    }
};
PokemonMZ_Game_TrainerPlayer.prototype.visitedPoiInRegion = function(regionId) {
    if (this._visitedLocations) {
        if (this._visitedLocations[regionId]) {
            return this._visitedLocations[regionId];
        } else {
            return [];
        }
    } else {
        return [];
    }
}
PokemonMZ_Game_TrainerPlayer.prototype.lastBagItemSelectedIndex = function() {
    return this._lastBagItemSelectedIndex;
};
PokemonMZ_Game_TrainerPlayer.prototype.lastStoredItemSelectedIndex = function() {
    return this._lastStoredItemSelectedIndex;
};
PokemonMZ_Game_TrainerPlayer.prototype.lastBattleItemSelectedIndex = function() {
    return this._lastBattleItemSelectedIndex;
};
PokemonMZ_Game_TrainerPlayer.prototype.setLastBagItemSelectedIndex = function(index) {
    this._lastBagItemSelectedIndex = index;
};
PokemonMZ_Game_TrainerPlayer.prototype.setLastStoredItemSelectedIndex = function(index) {
    this._lastStoredItemSelectedIndex = index;
};
PokemonMZ_Game_TrainerPlayer.prototype.setLastBattleItemSelectedIndex = function(index) {
    this._lastBattleItemSelectedIndex = index;
};

PokemonMZ_Game_TrainerPlayer.prototype.saveHallOfFameData = function() {
    // Save Hall of Fame
    const hofData = {
        "playtime":$gameSystem.playtimeText(),
        "money":this._money,
        "pokemons":this._pokemons.slice(),
        "seen":String(this.numPokemonSeen()),
        "owned":String(this.numPokemonCaptured())
    }
    if (!this._hallOfFames) {
        this._hallOfFames = [];
    }
    this._hallOfFames.push(hofData);
};
PokemonMZ_Game_TrainerPlayer.prototype.hallOfFameData = function(index) {
    // Save Hall of Fame
    return this._hallOfFames[index];
};
PokemonMZ_Game_TrainerPlayer.prototype.hallOfFameDataLength = function() {
    return this._hallOfFames.length;
};



// PokemonMZ_Pokemon
// The class for a pokemon
function PokemonMZ_Game_Pokemon() {
    this.initialize(...arguments);
}
PokemonMZ_Game_Pokemon.prototype.initialize = function(enemyId, level) {
    this._enemyId = enemyId;
    this._data = $dataEnemies[this._enemyId].pkmz_data;
    this._nickname = "";
    this._level = level;
    this._exp = this.expForLevel(this._level);
    this._moves = [];
    this._mimickedMoveIndex = -1;
    this._mimickedMoveId = null;
    this._mimickedMovePp = 0;
    this._pp = [];
    this._hp = 0;
    this._originalTrainerId = 0;
    this._originalTrainerName = "";
    this._dv = {"hp":0,"patk":0,"pdef":0,"satk":0,"spd":0}; //Note: spc is set into satk
    this._ev = {"hp":0,"patk":0,"pdef":0,"satk":0,"spd":0}; //Note: spc is set into satk
    this._status = "";
    this._battleSprite = null;
    this._damageDealt = 0;
    this._movesLearnWaitlist = []
    this._lastMoveIndex = 0;
    this._lastMoveUsed = null;
    this.resetStageModifiers();
    this.randomizeDv();
    this.setDefaultMoves();
    this.heal();
    this._isBurned = false;
    this._isParalyzed = false;
    this._isAsleep = false;
    this._isPoisoned = false;
    this._isBadlyPoisoned = false;
    this._isFrozen = false; 
    this._isFlinched = false;
    this._isSeeded = false;
    this._isConfused = false;
    this._isBiding = false;
    this._isBound = false;
    this._isBerserk = false;
    this._isRaging = false;
    this._isMinimized = false;
    this._isConverted = false;
    this._isDigging = false;
    this._isFlying = false;
    this._isLoweringHead = false;
    this._isGlowing = false;
    this._isTakingSunlight = false;
    this._isMakingWhirlwind = false;
    this._isRecharging = false;
    this._hasLightScreen = false; // Generation I - Light screen only applies to the user
    this._hasReflect = false; // Generation I - Reflect only applies to the user
    this._hasSubstitute = false;
    this._isTransformed = false;
    this._transformData = {};

    this._hasMoveDisabled = false;
    this._disabledMoveIndex = -1;
    this._disabledMoveTurns = 0;

    this._convertedType1 = null;
    this._convertedType2 = null;

    this._substituteHp = 0;
    this._badPoisonCounter = 0;

    this._turnsSleep = 0;
    this._turnsConfusion = 0;
    this._turnsBide = 0;
    this._turnsBound = 0;
    this._turnsBerserk = 0;

    this._damagedBide = 0;
    this._damagedCounter = 0;

    this._hasFocusEnergy = false;
    this._hasGuardSpec = false;
    this._berserkMoveIndex = -1;
    this._rageMoveIndex = -1;
    this._digMoveIndex = -1;
    this._flyMoveIndex = -1;
    this._skullBashMoveIndex = -1;
    this._skyAttackMoveIndex = -1;
    this._razorWindMoveIndex = -1;
    this._solarBeamMoveIndex = -1;

    this._lastSeenEnemyMove = null;

    this._receivedItems = [];

    this._hasBattled = false;
    this._hasLeveledUp = false;
    this._hasBeenTraded = false;
};
PokemonMZ_Game_Pokemon.prototype.reloadData = function() {
    this._data = $dataEnemies[this._enemyId].pkmz_data;
    const newMhp = this.mhp();
    if (this._hp > newMhp) { this._hp = newMhp; }
};
PokemonMZ_Game_Pokemon.prototype.cloneFromPokemon = function(pokemon) {
    this._nickname = pokemon._nickname;
    this._exp = pokemon._exp;
    this._moves = [];
    for (const move of pokemon._moves) {
        this._moves.push({"id":move.id, "pp":move.pp, "ppup":move.ppup});
    }
    this._pp = pokemon._pp;
    this._hp = pokemon._hp;
    this._originalTrainerId = pokemon._originalTrainerId;
    this._originalTrainerName = pokemon._originalTrainerName;
    this._dv = {
        "hp":pokemon._dv.hp,
        "patk":pokemon._dv.patk,
        "pdef":pokemon._dv.pdef,
        "satk":pokemon._dv.satk,
        "spd":pokemon._dv.spd,
    }
    this._ev = {
        "hp":pokemon._ev.hp,
        "patk":pokemon._ev.patk,
        "pdef":pokemon._ev.pdef,
        "satk":pokemon._ev.satk,
        "spd":pokemon._ev.spd,
    }
    this._status = pokemon._status;
    this._isBurned = pokemon._isBurned;
    this._isParalyzed = pokemon._isParalyzed;
    this._isAsleep = pokemon._isAsleep;
    this._isPoisoned = pokemon._isPoisoned;
    this._isFrozen = pokemon._isFrozen;
};
PokemonMZ_Game_Pokemon.prototype.cloneFromWildPokemon = function(pokemon) {
    this.cloneFromPokemon(pokemon);
    this._originalTrainerId = $gamePlayerTrainer.trainerId();
    this._originalTrainerName = $gamePlayerTrainer.name();
};
PokemonMZ_Game_Pokemon.prototype.setBattleSprite = function(sprite) {
    this._battleSprite = sprite;
};
PokemonMZ_Game_Pokemon.prototype.clearBattleSprite = function() {
    this._battleSprite = null;
};
PokemonMZ_Game_Pokemon.prototype.battleImageId = function() {
    if (this._isTransformed) {
        return this._transformData.data.id;
    } else {
        return this.id();
    }
    
};
PokemonMZ_Game_Pokemon.prototype.battleSpriteMaxScale = function() {
    // Return sprite max scale according to current effect
    if (this._isMinimized) {
        return 0.4;
    }
    return 1.0;
};
PokemonMZ_Game_Pokemon.prototype.lastMoveIndex = function() {
    return this._lastMoveIndex;
};
PokemonMZ_Game_Pokemon.prototype.lastMoveUsed = function() {
    return this._lastMoveUsed;
};
PokemonMZ_Game_Pokemon.prototype.setLastMoveIndex = function(index) {
    this._lastMoveIndex = index;
};
PokemonMZ_Game_Pokemon.prototype.setLastMoveUsed = function(move) {
    this._lastMoveUsed = move;
};
PokemonMZ_Game_Pokemon.prototype.lastSeenEnemyMove = function() {
    return this._lastSeenEnemyMove;
};
PokemonMZ_Game_Pokemon.prototype.clearLastSeenEnemyMove = function() {
    this._lastSeenEnemyMove = null;
};
PokemonMZ_Game_Pokemon.prototype.clearLastMoveUsed = function() {
    this._lastMoveUsed = null;
};
PokemonMZ_Game_Pokemon.prototype.setLastSeenEnemyMove = function(moveStringId) {
    this._lastSeenEnemyMove = moveStringId;
};
PokemonMZ_Game_Pokemon.prototype.isLastSeenEnemyMoveMirrorable = function() {
    if (!this._lastSeenEnemyMove || this._lastSeenEnemyMove == null) { 
        // Cannot mirror if no move has been seen
        return false;
    }

    const moveData = this.moveDataFromStringId(this._lastSeenEnemyMove)
    if (moveData.forbidMirrorMove) {
        // Cannot mirror forbidden moves
        return false;
    }
    return true;
};


PokemonMZ_Game_Pokemon.prototype.exp = function() {
    return this._exp;
};
PokemonMZ_Game_Pokemon.prototype.resetHasLeveledUp = function() {
    this._hasLeveledUp = false;
};
PokemonMZ_Game_Pokemon.prototype.setHasLeveledUp = function() {
    this._hasLeveledUp = true;
};
PokemonMZ_Game_Pokemon.prototype.hasLeveledUp = function() {
    return this._hasLeveledUp;
};
PokemonMZ_Game_Pokemon.prototype.wouldLevelUpWithExp = function(expPoints) {
    return (this.canLevelUp() && this.expForNextLevel() <= expPoints);
};
PokemonMZ_Game_Pokemon.prototype.gainExp = function(expPoints) {
    if (this.canLevelUp()) {
        const oldLevel = this.level();
        const currentmHp = this.mhp();

        this._movesLearnWaitlist = [];

        let remainingExp = expPoints;
        let nextLevelExp = this.expForNextLevel();
        while (remainingExp >= nextLevelExp) {
            this._exp += nextLevelExp;
            this._level += 1;
            if (this.canLevelUp()) {
                remainingExp -= nextLevelExp;
                nextLevelExp = this.expForNextLevel();
            } else {
                // Reached max level
                remainingExp = 0;
                this._exp = this.expForLevel(PokemonMZ.pokemonMaxLevel);
                break;
            }
        }
        this._exp += remainingExp;
        const newMhp = this.mhp();
        if (newMhp > currentmHp) {
            this._hp += (newMhp - currentmHp);
        }

        const currentLevel = this.level();
        for (const moveInfo of this._data.learnedMoves) {
            if (moveInfo.lvl >= oldLevel + 1 && moveInfo.lvl <= currentLevel && !this._movesLearnWaitlist.includes(moveInfo.move)) {
                if (!this.knowsMove(moveInfo.move)) {
                    this._movesLearnWaitlist.push(moveInfo.move);
                }
            }
        }
    } else {
        this._exp = this.expForLevel(PokemonMZ.pokemonMaxLevel);
    }
};
PokemonMZ_Game_Pokemon.prototype.calculateEvolutionMoves = function() {
    // Return moves of pokemon level when evolving
    this._movesLearnWaitlist = [];
    for (const moveInfo of this._data.learnedMoves) {
        if (moveInfo.lvl == this._level && !this.knowsMove(moveInfo.move) && !this._movesLearnWaitlist.includes(moveInfo.move)) {
            this._movesLearnWaitlist.push(moveInfo.move);
        }
    }
};
PokemonMZ_Game_Pokemon.prototype.gainEv = function(hp,patk,pdef,satk,sdef,spd) {
    if (PokemonMZ.pokemonMechanicsGeneration <= 2) {
        // In first/second generations, Evs are limited to 65535
        // No ev for special defense - special atk accounts for both atk/def
        const evLimit = 65535;
        const oldMhp = this.mhp();
        this._ev.hp += hp;
        this._ev.patk += patk;
        this._ev.pdef += pdef;
        this._ev.satk += satk;
        this._ev.spd += spd;

        if (this._ev.hp > evLimit) { this._ev.hp = evLimit; }
        if (this._ev.patk > evLimit) { this._ev.patk = evLimit; }
        if (this._ev.pdef > evLimit) { this._ev.pdef = evLimit; }
        if (this._ev.satk > evLimit) { this._ev.satk = evLimit; }
        if (this._ev.spd > evLimit) { this._ev.spd = evLimit; }

        // Increase current hp
        const newMhp = this.mhp();
        this._hp += (newMhp - oldMhp);

    };
};
PokemonMZ_Game_Pokemon.prototype.evProvided = function() {
    // Calculate the Ev provided by the pokemon

    if (PokemonMZ.pokemonMechanicsGeneration == 1) {
        // First generation : base stats added to evs 
        return {
            "hp":this._data.baseStats.hp,
            "patk":this._data.baseStats.patk,
            "pdef":this._data.baseStats.pdef,
            "satk":this._data.baseStats.satk,
            "sdef":0,
            "spd":this._data.baseStats.spd,
        }
    }
};
PokemonMZ_Game_Pokemon.prototype.expForLevel = function(level) {
    let xpValue = 0;
    switch(this._data.expCurve) {
    case "erratic":
        // Gen 3+ only
        if (level < 50) {
            xpValue = (Math.pow(level,3)*(100-level))/50;
        } else if (level < 68) {
            xpValue = (Math.pow(level,3)*(150-level))/100;
        } else if (level < 98) {
            xpValue = (Math.pow(level,3)*((1911-10*level)/3))/500;
        } else {
            xpValue = (Math.pow(level,3)*(160-level))/100;
        }
        break;
    case "fast":
        xpValue = 4*Math.pow(level,3)/5;
        break;
    case "mediumFast":
        xpValue = Math.pow(level,3);
        break;
    case "mediumSlow":
        xpValue = 6/5*Math.pow(level,3)-15*Math.pow(level,2)+100*level-140;
        break;
    case "slow":
        xpValue = 5*Math.pow(level,3)/4;
        break;
    case "fluctuating":
        // Gen 3+ only
        if (level < 15) {
            xpValue = (Math.pow(level,3)*(((level+1)/3)+24))/50;
        } else if (level < 36) {
            xpValue = (Math.pow(level,3)*(level+14))/50;
        } else {
            xpValue = (Math.pow(level,3)*((level/2)+32))/50;
        }
        break;
    }
    return Math.floor(xpValue);
};
PokemonMZ_Game_Pokemon.prototype.expForNextLevel = function() {
    const currentExp = this._exp;
    if (this._level < PokemonMZ.pokemonMaxLevel) {
        const nextLevelExp = this.expForLevel(this._level + 1);
        return nextLevelExp - currentExp;
    } else {
        return 0;
    }
};
PokemonMZ_Game_Pokemon.prototype.movesLearnWaitlist = function() {
    return this._movesLearnWaitlist;
};
PokemonMZ_Game_Pokemon.prototype.getNextMoveLearned = function() {
    return this._movesLearnWaitlist.splice(0,1)[0];
};
PokemonMZ_Game_Pokemon.prototype.learnAllWaitingMoves = function() {
    // Learn all moves in waitlist, for example when getting retrieved from day care
    for (move of this._movesLearnWaitlist) {
        this.learnMove(move);
    }
    this._movesLearnWaitlist = [];
    this.removeOlderMoves(); // Keep 4 last moves
};

PokemonMZ_Game_Pokemon.prototype.isOutsider = function() {
    return this._originalTrainerId != $gamePlayerTrainer.trainerId();
};

PokemonMZ_Game_Pokemon.prototype.heal = function() {
    this._hp = this.mhp();
    for (move of this._moves) {
        move.pp = this.movePP(move.id, move.ppup);
    }
    this.removeTemporaryStatuses();
    this.unburn();
    this.unfreeze();
    this.unparalyze();
    this.unpoison();
    this.unsleep();
};
PokemonMZ_Game_Pokemon.prototype.stageModifiers = function() {
    return this._stageModifiers;
};
PokemonMZ_Game_Pokemon.prototype.resetStageModifiers = function() {
    this._stageModifiers = {
        "patk":0,
        "pdef":0,
        "satk":0,
        "sdef":0,
        "spd":0,
        "acc":0,
        "eva":0,
        "crit":0
    }
};
PokemonMZ_Game_Pokemon.prototype.hp = function() {
    return this._hp;
};
PokemonMZ_Game_Pokemon.prototype.substituteHp = function() {
    return this.hasSubstitute() ? this._substituteHp : 0;
}
PokemonMZ_Game_Pokemon.prototype.setHp = function(newHp) {
    if (newHp > 0) {
        this._hp = newHp;
    } else {
        this._hp = 0;
    }
};
PokemonMZ_Game_Pokemon.prototype.setSubstituteHp = function(newHp) {
    if (newHp > 0) {
        this._substituteHp = newHp;
    } else {
        this._substituteHp = 0;
    }
};
PokemonMZ_Game_Pokemon.prototype.canRecoverHp = function() {
    return this._hp < this.mhp();
};
PokemonMZ_Game_Pokemon.prototype.intEnemyId = function() {
    return this._enemyId;
};
PokemonMZ_Game_Pokemon.prototype.id = function() {
    return this._data.id;
};
PokemonMZ_Game_Pokemon.prototype.isDangerHp = function() {
    return this._hp <= 0.2*this.mhp();
};
PokemonMZ_Game_Pokemon.prototype.isHalfHp = function() {
    return this._hp <= 0.5*this.mhp();
};
PokemonMZ_Game_Pokemon.prototype.level = function() {
    return this._level;
};
PokemonMZ_Game_Pokemon.prototype.moveBasePP = function(moveStrId) {
    const move = $dataSkills[$dataSkillsIndex[moveStrId]];
    if (move) {
        const moveData = move.pkmz_data;
        return moveData.pp ? moveData.pp : 0;
    } else {
        console.error("Unknown move data for id " + moveStrId);
        return 0;
    }
}
PokemonMZ_Game_Pokemon.prototype.movePP = function(moveStrId, ppUp) {
    const basePP = this.moveBasePP(moveStrId);
    if (basePP == 40 && PokemonMZ.pokemonMechanicsGeneration < 3 ) {
        // First and second generations were limited to 63 in memory, hence they gave 7 pp per pp-up instead of 8
        return basePP + ppUp*7;
    } else {
        return basePP + ppUp*basePP/5;
    }
};
PokemonMZ_Game_Pokemon.prototype.movePPAtIndex = function(index) {
    if (this._mimickedMoveIndex == index) {
        return 5;
    } else {
        const moveData = this.move(index);
        return this.movePP(moveData.id, moveData.ppup);
    }
};
PokemonMZ_Game_Pokemon.prototype.movePPUpAtIndex = function(index) {
    if (this._mimickedMoveIndex == index) {
        return 0;
    } else {
        const moveData = this._moves[index];
        return moveData.ppup;
    }
};
PokemonMZ_Game_Pokemon.prototype.recoverPpAtIndex = function(index, ppRecovered) {
    const maxPP = this.movePPAtIndex(index);
    this._moves[index].pp += ppRecovered;
    if (this._moves[index].pp > maxPP) {
        this._moves[index].pp = maxPP;
    }
};

PokemonMZ_Game_Pokemon.prototype.increasePpAtIndex = function(index, gainedPpUp) {
    const oldPpMax = this.movePPAtIndex(index);
    this._moves[index].ppup += gainedPpUp;
    const newPpMax = this.movePPAtIndex(index);
    this._moves[index].pp += newPpMax - oldPpMax;
}

PokemonMZ_Game_Pokemon.prototype.consumePP = function(index) {
    // No PP consumption for index -1 -> struggle
    if (index != -1) {
        // 1 PP for now - will change with Gen 3 Pressure for ex.
        if (this._mimickedMoveIndex == index) {
            this._mimickedMovePp--;
        } else {
            this._moves[index].pp --;
        }
            
    }
};
PokemonMZ_Game_Pokemon.prototype.moveName = function(move) {
    if (move) {
        return this.moveNameFromStringId(move.id);
    }
};
PokemonMZ_Game_Pokemon.prototype.moveNameFromStringId = function(moveStringId) {
    if (Object.keys($dataSkillsIndex).includes(moveStringId)) {
        const moveIntId = $dataSkillsIndex[moveStringId];
        return $dataSkills[moveIntId].name;
    } else {
        return "????"
    }
};
PokemonMZ_Game_Pokemon.prototype.moves = function() {
    const moveList = [];
    const length = this.isTransformed() ? this._transformData.moves.length : this._moves.length;

    for (let i=0; i<length; i++) {
        moveList.push(this.move(i))
    }
    return moveList;
};
PokemonMZ_Game_Pokemon.prototype.move = function(index) {
    if (this._isTransformed) {
        const tdata = this._transformData
        if (tdata.mimickedMoveIndex == index) {
            return {"id":tdata.mimickedMoveId, "pp":tdata.mimickedMovePp, "ppup":0}
        } else {
            return tdata.moves[index];
        }
    } else {
        if (this._mimickedMoveIndex == index) {
            return {"id":this._mimickedMoveId, "pp":this._mimickedMovePp, "ppup":0}
        } else {
            return this._moves[index];
        }
    }
    
};
PokemonMZ_Game_Pokemon.prototype.movePriority = function(index) {
    const moveData = this.moveDataFromIndex(index);
    if (moveData) {
        return moveData.priority? moveData.priority : 0;
    } else {
        // Struggle
        return 0;
    }
};
PokemonMZ_Game_Pokemon.prototype.hasAnyMoveUseable = function() {
    let anyUsable = false;
    for (let i=0; i< this._moves.length; i++) {
        anyUsable = anyUsable || (this.moveUseability(i) == "");
    }
    return anyUsable;
};
PokemonMZ_Game_Pokemon.prototype.moveStruggle = function() {
    return {"id":"struggle","pp":0, "ppup":0}
};
PokemonMZ_Game_Pokemon.prototype.moveMirrored = function() {
    return {"id":this._lastSeenEnemyMove,"pp":1, "ppup":0}
};
PokemonMZ_Game_Pokemon.prototype.moveSelfHurtConfusion = function() {
    return {"id":"selfHurtConfusion","pp":0, "ppup":0}
};
PokemonMZ_Game_Pokemon.prototype.moveFromMetronome = function() {
    // Generate a random move
    const possibleMoves = [];
    for (const move of $PokemonMZ_dataMoves) {
        if (move && !move.forbidMetronome) {
            possibleMoves.push(move.id);
        }
    }
    const randomIndex = Math.randomInt(possibleMoves.length)
    return {"id":possibleMoves[randomIndex],"pp":1, "ppup":0}
};
PokemonMZ_Game_Pokemon.prototype.moveUseability = function(index) {
    const move = this.move(index);
    if (this.isMoveDisabled(index)) {
        return "The move is disabled!"
    }
    if (move.pp == 0) {
        return "No PP left for this move!"
    }

    return "";
};
PokemonMZ_Game_Pokemon.prototype.setMimickedMove = function(index, move) {
    if (this._isTransformed) {
        this._transformData.mimickedMoveId = move.id;
        this._transformData.mimickedMoveIndex = index;
        this._transformData.mimickedMovePp = 5;
    } else {
        this._mimickedMoveId = move.id;
        this._mimickedMoveIndex = index;
        this._mimickedMovePp = 5;
    }

}
PokemonMZ_Game_Pokemon.prototype.hasHmMove = function() {
    let hasHm = false;
    for (let i=0; i<this._moves.length; i++) {
        if (this.isMoveHm(i)) { hasHm = true; }
    }
    return hasHm;
};
PokemonMZ_Game_Pokemon.prototype.isMoveHm = function(index) {
    // Returns if the move at index is a HM
    const move = this.moveDataFromIndex(index);
    return move.hm === true;
};
PokemonMZ_Game_Pokemon.prototype.isMoveHmFromString = function(moveStrId) {
    // Returns from a move string if the move is a HM
    const move = this.moveDataFromStringId(moveStrId);
    return move.hm === true;
};
PokemonMZ_Game_Pokemon.prototype.hasAnyDisabledMove = function() {
    for (let i=0; i<this._moves.length; i++) {
        if (this.isMoveDisabled(i)) {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveDisabled = function(index) {
    return this._hasMoveDisabled && this._disabledMoveIndex == index;
};
PokemonMZ_Game_Pokemon.prototype.isMoveStatusOnly = function(index) {
    // Returns if a move only sets a status to the target
    const move = this.moveDataFromIndex(index);
    if (move.category != "status") { return false; }
    for (const effect of move.effects) {
        if (
            effect.type == "sleepTarget" ||
            effect.type == "paralyzeTarget" ||
            effect.type == "poisonTarget" ||
            effect.type == "burnTarget" ||
            effect.type == "freezeTarget" ||
            effect.type == "badPoisonTarget"
        ) {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveSeedOnly = function(index) {
    // Returns if a move only sets a status to the target
    const move = this.moveDataFromIndex(index);
    if (move.category != "status") { return false; }
    for (const effect of move.effects) {
        if (effect.type == "seedTarget") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveConfuseOnly = function(index) {
    // Returns if a move only sets a status to the target
    const move = this.moveDataFromIndex(index);
    if (move.category != "status") { return false; }
    for (const effect of move.effects) {
        if (effect.type == "confuseTarget") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveBide = function(index) {
    // Returns if a move only sets a status to the target
    const move = this.moveDataFromIndex(index);
    for (const effect of move.effects) {
        if (effect.type == "bide") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveBinding = function(index) {
    // Returns if a move only sets a status to the target
    const move = this.moveDataFromIndex(index);
    for (const effect of move.effects) {
        if (effect.type == "bindTarget") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveMirrorMove = function(index) {
    // Returns if the move at index is mirror move
    if (index == -1 ) {
        // Struggle cannot be mirror move
        return false;
    }

    const move = this.moveDataFromIndex(index);
    for (const effect of move.effects) {
        if (effect.type == "mirrorMove") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveDig = function(index) {
    // Returns if the move at index has the dig effect
    if (index == -1 ) {
        // Struggle cannot be dig
        return false;
    }

    const move = this.moveDataFromIndex(index);
    for (const effect of move.effects) {
        if (effect.type == "dig") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveFly = function(index) {
    // Returns if the move at index has the fly effect
    if (index == -1 ) {
        // Struggle cannot be fly
        return false;
    }

    const move = this.moveDataFromIndex(index);
    for (const effect of move.effects) {
        if (effect.type == "fly") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveSkullBash = function(index) {
    // Returns if the move at index has the skull bash effect
    if (index == -1 ) {
        // Struggle cannot be skull bash
        return false;
    }

    const move = this.moveDataFromIndex(index);
    for (const effect of move.effects) {
        if (effect.type == "skullBash") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveSkyAttack = function(index) {
    // Returns if the move at index has the skull bash effect
    if (index == -1 ) {
        // Struggle cannot be sky Attack
        return false;
    }

    const move = this.moveDataFromIndex(index);
    for (const effect of move.effects) {
        if (effect.type == "skyAttack") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveSolarBeam = function(index) {
    // Returns if the move at index has the skull bash effect
    if (index == -1 ) {
        // Struggle cannot be skull bash
        return false;
    }

    const move = this.moveDataFromIndex(index);
    for (const effect of move.effects) {
        if (effect.type == "solarBeam") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveRazorWind = function(index) {
    // Returns if the move at index has the skull bash effect
    if (index == -1 ) {
        // Struggle cannot be skull bash
        return false;
    }

    const move = this.moveDataFromIndex(index);
    for (const effect of move.effects) {
        if (effect.type == "razorWind") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.isMoveMetronome = function(index) {
    // Returns if the move at index is metronome
    if (index == -1 ) {
        // Struggle cannot be metronome
        return false;
    }

    const move = this.moveDataFromIndex(index);
    for (const effect of move.effects) {
        if (effect.type == "metronome") { return true; }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.berserkMoveIndex = function() {
    return this._berserkMoveIndex;
};
PokemonMZ_Game_Pokemon.prototype.rageMoveIndex = function() {
    return this._rageMoveIndex;
};
PokemonMZ_Game_Pokemon.prototype.digMoveIndex = function() {
    return this._digMoveIndex;
};
PokemonMZ_Game_Pokemon.prototype.flyMoveIndex = function() {
    return this._flyMoveIndex;
};
PokemonMZ_Game_Pokemon.prototype.skullBashMoveIndex = function() {
    return this._skullBashMoveIndex;
};
PokemonMZ_Game_Pokemon.prototype.skyAttackMoveIndex = function() {
    return this._skyAttackMoveIndex;
};
PokemonMZ_Game_Pokemon.prototype.solarBeamMoveIndex = function() {
    return this._solarBeamMoveIndex;
};
PokemonMZ_Game_Pokemon.prototype.razorWindMoveIndex = function() {
    return this._razorWindMoveIndex;
};
PokemonMZ_Game_Pokemon.prototype.moveNameFromIndex = function(index) {
    const move = this._moves[index];
    return this.moveName(move);
};
PokemonMZ_Game_Pokemon.prototype.moveDataFromIndex = function(index) {
    const move = this.move(index);
    if (move) {
        if (Object.keys($dataSkillsIndex).includes(move.id)) {
            const skillIndex = $dataSkillsIndex[move.id];
            return $dataSkills[skillIndex].pkmz_data;
        } else {
            return "????"
        }
    }
};
PokemonMZ_Game_Pokemon.prototype.moveDataFromStringId = function(stringId) {
    if (Object.keys($dataSkillsIndex).includes(stringId)) {
        const skillIndex = $dataSkillsIndex[stringId];
        return $dataSkills[skillIndex].pkmz_data;
    }
};
PokemonMZ_Game_Pokemon.prototype.addReceivedItem = function(itemStrId) {
    this._receivedItems.push(itemStrId);
};
PokemonMZ_Game_Pokemon.prototype.receivedItemCount = function(itemStrId) {
    let counter = 0;
    for (const strId of this._receivedItems) {
        if (strId == itemStrId) { counter++; }
    }
    return counter;
};
PokemonMZ_Game_Pokemon.prototype.damageDealt = function() {
    return this._damageDealt;
};
PokemonMZ_Game_Pokemon.prototype.setDamageDealt = function(damage) {
    this._damageDealt = damage;
};
PokemonMZ_Game_Pokemon.prototype.name = function() {
    if (this._nickname != "") {
        return this._nickname;
    } else {
        return this.speciesName();
    }
};
PokemonMZ_Game_Pokemon.prototype.speciesName = function() {
    const enemy = $dataEnemies[this._enemyId];
    return enemy ? enemy.name : "Enemy name error";
};
PokemonMZ_Game_Pokemon.prototype.nextExpLevel = function() {
    if (this.canLevelUp()) {
        return this._level + 1;
    } else {
        return PokemonMZ.pokemonMaxLevel;
    }
};
PokemonMZ_Game_Pokemon.prototype.canLevelUp = function() {
    return (this._level < PokemonMZ.pokemonMaxLevel);
};
PokemonMZ_Game_Pokemon.prototype.expProvided = function(isTrainerBattle) { //TODO ADJUST
    const baseExpYield = this._data.xpYield;
    const trainerBattleFactor = isTrainerBattle ? 1.5 : 1.0;
    const luckyEggFactor = 1.0 // Will change in gen 2+
    const multiExpFactor = 1.0 // Will be calculated if multiexp
    const foreignFactor = 1.0 // Has to be adjusted if exchanged 

    return Math.floor((baseExpYield * this._level)/7 * (1 / multiExpFactor) * luckyEggFactor * trainerBattleFactor * foreignFactor);
};
PokemonMZ_Game_Pokemon.prototype.originalTrainerId = function() {
    return this._originalTrainerId;
};
PokemonMZ_Game_Pokemon.prototype.originalTrainerName = function() {
    return this._originalTrainerName;
};
PokemonMZ_Game_Pokemon.prototype.playCry = function() {
    AudioManager.playPokemonCry(this.id());
};
PokemonMZ_Game_Pokemon.prototype.randomizeDv = function() {
    this._dv.patk = Math.floor(Math.random() * 16);
    this._dv.pdef = Math.floor(Math.random() * 16);
    this._dv.satk = Math.floor(Math.random() * 16);
    this._dv.spd = Math.floor(Math.random() * 16);
    this._dv.hp = this.calculateHpDv();
};
PokemonMZ_Game_Pokemon.prototype.setDv = function(atk,def,spc,spd) {
    this._dv.patk = atk;
    this._dv.pdef = def;
    this._dv.satk = spc;
    this._dv.spd = spd;
    this._dv.hp = this.calculateHpDv();
};
PokemonMZ_Game_Pokemon.prototype.calculateHpDv = function() {
    let dv = 0;
    if (this._dv.patk % 2 != 0) { dv += 8 };
    if (this._dv.pdef % 2 != 0) { dv += 4 };
    if (this._dv.spd % 2 != 0) { dv += 2 };
    if (this._dv.satk % 2 != 0) { dv += 1 };
    return dv;
};
PokemonMZ_Game_Pokemon.prototype.setEv = function(hp,atk,def,spc,spd) {
    this._ev.hp = hp;
    this._ev.atk = atk;
    this._ev.def = def;
    this._ev.satk = spc;
    this._ev.sdef = spc;
    this._ev.spd = spd;
};
PokemonMZ_Game_Pokemon.prototype.setDefaultMoves = function() {
    this._moves = [];
    const learnedMoves = this._data.learnedMoves;
    if (learnedMoves) {
        for (move of learnedMoves) {
            if (move.lvl <= this._level && !this.knowsMove(move.move)) {
                this.learnMove(move.move);
            }
        }
        this.removeOlderMoves();
    }
};
PokemonMZ_Game_Pokemon.prototype.removeOlderMoves = function() {
    const numMoves = this._moves.length;
    if (numMoves > 4) {
        this._moves.splice(0, numMoves - 4);
    }
};
PokemonMZ_Game_Pokemon.prototype.canLearnMove = function(moveStringId) {
    return this._data.tmMoves.includes(moveStringId) || this._data.hmMoves.includes(moveStringId);
};
PokemonMZ_Game_Pokemon.prototype.learnMove = function(moveStringId) {
    this._moves.push({
        "id":moveStringId,
        "pp":this.movePP(moveStringId, 0),
        "ppup":0,
    });
};
PokemonMZ_Game_Pokemon.prototype.replaceMoveAtIndexBy = function(index, moveStringId) {
    this._moves.splice(index, 1, {
        "id":moveStringId,
        "pp":this.movePP(moveStringId, 0),
        "ppup":0,
    });
};
PokemonMZ_Game_Pokemon.prototype.knowsMove = function(moveStringId) {
    for (const move of this._moves) {
        if (move.id == moveStringId) {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Pokemon.prototype.setNickname = function(nickname) {
    this._nickname = nickname;
};
PokemonMZ_Game_Pokemon.prototype.setTrainerInfo = function(trainerId, trainerName) {
    this._originalTrainerId = trainerId;
    this._originalTrainerName = trainerName;
};
PokemonMZ_Game_Pokemon.prototype.type1 = function() {
    if (this._isTransformed) {
        const tdata = this._transformData;
        if (tdata.isConverted) {
            // Change of type due to conversion
            return tdata.convertedType1;
        }
        if (!tdata.data.types) {
            return null;
        }
        if (tdata.data.types.length >= 1) {
            return tdata.data.types[0];
        }
    } else {
        if (this._isConverted) {
            // Change of type due to conversion
            return this._convertedType1;
        }
        if (!this._data.types) {
            return null;
        }
        if (this._data.types.length >= 1) {
            return this._data.types[0];
        }
    }


    return null;
};
PokemonMZ_Game_Pokemon.prototype.type2 = function() {
    if (this._isTransformed) {
        const tdata = this._transformData;
        if (tdata.isConverted) {
            // Change of type due to conversion
            return tdata.convertedType2;
        }
        if (!tdata.data.types) {
            return null;
        }
        if (tdata.data.types.length >= 2) {
            return tdata.data.types[1];
        }
    } else {
        if (this._isConverted) {
            // Change of type due to conversion
            return this._convertedType2;
        }
        if (!this._data.types) {
            return null;
        }
        if (this._data.types.length >= 2) {
            return this._data.types[1];
        }
    }
    return null;
};
PokemonMZ_Game_Pokemon.prototype.hasType = function(type) {
    return (this.type1() == type || this.type2() == type);
};
PokemonMZ_Game_Pokemon.prototype.hasStab = function(moveType) {
    return this.hasType(moveType);
};
PokemonMZ_Game_Pokemon.prototype.typeName = function(type) {
    if (type) {
        if (Object.keys($PokemonMZ_dataTypesIndex).includes(type)) {
            const index = $PokemonMZ_dataTypesIndex[type];
            return $PokemonMZ_dataTypes[index].name;
        } else {
            return "???"
        }
    } else {
        return "";
    }
};
PokemonMZ_Game_Pokemon.prototype.canUseItemOn = function(item, ext1) {
    const canUseResult = {"success":true, "message":""}
    const cannotUseResult = {"success":false, "message":"It won't have any effect."}

    switch(item.pkmz_data.effect) {
    case "recoverHpFixed":
    case "recoverHpPercent":
        if (this.canRecoverHp() && !this.isFainted()) { return canUseResult; }
        break;
    case "cureStatus":
        switch(item.pkmz_data.status) {
        case "poison":
            if (this.isPoisoned()) { return canUseResult; }
            break;
        case "paralysis":
            if (this.isParalyzed()) { return canUseResult; }
            break;
        case "burn":
            if (this.isBurned()) { return canUseResult; }
            break;
        case "freeze":
            if (this.isFrozen()) { return canUseResult; }
            break;
        case "sleep":
            if (this.isAsleep()) { return canUseResult; }
            break;
        case "all":
            if (this.hasStatus()) { return canUseResult; }
            break;
        }
        break;
    case "recoverHpPercentCureStatus":
        if (this.canRecoverHp() && !this.isFainted()) { return canUseResult; }
        switch(item.pkmz_data.status) {
        case "poison":
            if (this.isPoisoned()) { return canUseResult; }
            break;
        case "paralysis":
            if (this.isParalyzed()) { return canUseResult; }
            break;
        case "burn":
            if (this.isBurned()) { return canUseResult; }
            break;
        case "freeze":
            if (this.isFrozen()) { return canUseResult; }
            break;
        case "sleep":
            if (this.isAsleep()) { return canUseResult; }
            break;
        case "all":
            if (this.hasStatus()) { return canUseResult; }
            break;
        }
        break;
    case "revive":
        if (this.isFainted()) { return canUseResult; }
        break;
    case "increaseLevel":
        if (this.canLevelUp()) { return canUseResult; }
        break;
    case "increaseEv":
        switch (item.pkmz_data.stat) {
        case "hp":
            if (this._ev.hp < item.pkmz_data.maxValue) { return canUseResult; }
            break;
        case "patk":
            if (this._ev.patk < item.pkmz_data.maxValue) { return canUseResult; }
            break;
        case "pdef":
            if (this._ev.pdef < item.pkmz_data.maxValue) { return canUseResult; }
            break;
        case "satk":
            if (this._ev.satk < item.pkmz_data.maxValue) { return canUseResult; }
            break;
        case "sdef":
            if (this._ev.sdef < item.pkmz_data.maxValue) { return canUseResult; }
            break;
        case "spd":
            if (this._ev.spd < item.pkmz_data.maxValue) { return canUseResult; }
            break;
        }
        break;
    case "restorePp":
        if (item.pkmz_data.range == "single") {
            const currentPP = this._moves[ext1].pp;
            const maxPP = this.movePPAtIndex(ext1);
            if (currentPP < maxPP) {
                return canUseResult;
            }
        } else if (item.pkmz_data.range == "all") {
            for (let i=0; i < this._moves.length; i++) {
                if (this._moves[i].pp < this.movePPAtIndex(i)) {
                    return canUseResult;
                }
            } 
        }
        break;
    case "increaseMovePP":
        return canUseResult;
    }
    return cannotUseResult;
};
PokemonMZ_Game_Pokemon.prototype.itemEffect = function(item, ext1) {
    let currentHp; let mHp; let recovered; let recoverPercent; let nextHp;


    switch(item.pkmz_data.effect) {
    case "recoverHpFixed":
        currentHp = this.hp();
        mHp = this.mhp();
        nextHp = currentHp + item.pkmz_data.value;
        if (nextHp < 0) { nextHp = 0; }
        if (nextHp > mHp) { nextHp = mHp; }

        recovered = nextHp - currentHp;
        recoverPercent = 100 * recovered / mHp;
        return {"effect":"recoverHp","value":recovered,"percentValue":recoverPercent};
    case "recoverHpPercent":
        currentHp = this.hp();
        mHp = this.mhp();
        nextHp = Math.floor(currentHp + item.pkmz_data.value*mHp/100);
        if (nextHp < 0) { nextHp = 0; }
        if (nextHp > mHp) { nextHp = mHp; }
        recovered = nextHp - currentHp;
        recoverPercent = 100 * recovered / mHp;
        return {"effect":"recoverHp","value":recovered, "percentValue":recoverPercent};
    case "cureStatus":
    case "fluteCureStatus":
        return {"effect":item.pkmz_data.effect,"status":item.pkmz_data.status};
    case "revive":
        mHp = this.mhp();
        nextHp = Math.floor(item.pkmz_data.hpPercent*mHp/100);
        if (nextHp < 0) { nextHp = 0; }
        if (nextHp > mHp) { nextHp = mHp; }
        recovered = nextHp;
        recoverPercent = 100 * recovered / mHp;
        return {"effect":"revive","value":recovered, "percentValue":recoverPercent};
    case "recoverHpPercentCureStatus":
        currentHp = this.hp();
        mHp = this.mhp();
        nextHp = Math.floor(currentHp + item.pkmz_data.value*mHp/100);
        if (nextHp < 0) { nextHp = 0; }
        if (nextHp > mHp) { nextHp = mHp; }
        recovered = nextHp - currentHp;
        recoverPercent = 100 * recovered / mHp;
        return {"effect":"recoverAndCureStatus","status":item.pkmz_data.status,"value":recovered, "percentValue":recoverPercent};
    case "increaseLevel":
        return {"effect":"increaseLevel"};
    case "increaseEv":
        let newValue = item.pkmz_data.value;
        switch (item.pkmz_data.stat) {
        case "hp":
            if (this._ev.hp + newValue > item.pkmz_data.maxValue) { newValue = item.pkmz_data.maxValue - this._ev.hp}
            break;
        case "patk":
            if (this._ev.patk + newValue > item.pkmz_data.maxValue) { newValue = item.pkmz_data.maxValue - this._ev.patk}
            break;
        case "pdef":
            if (this._ev.pdef + newValue > item.pkmz_data.maxValue) { newValue = item.pkmz_data.maxValue - this._ev.pdef}
            break;
        case "satk":
            if (this._ev.satk + newValue > item.pkmz_data.maxValue) { newValue = item.pkmz_data.maxValue - this._ev.satk}
            break;
        case "sdef":
            if (this._ev.sdef + newValue > item.pkmz_data.maxValue) { newValue = item.pkmz_data.maxValue - this._ev.sdef}
            break;
        case "spd":
            if (this._ev.spd + newValue > item.pkmz_data.maxValue) { newValue = item.pkmz_data.maxValue - this._ev.spd}
            break;
        }
        return {"effect":"increaseEv","stat":item.pkmz_data.stat, "value":newValue}
    case "restorePp":
        const ppRecovery = [];
        const isSingle = item.pkmz_data.range == "single";

        for (let i=0; i<this._moves.length; i++) {
            let currentPP = this._moves[i].pp;
            let maxPP = this.movePPAtIndex(i);
            if (currentPP < maxPP) {
                if (i == ext1 || !isSingle) {
                    let recovered = maxPP - currentPP;
                    if (item.pkmz_data.value > -1 && recovered > item.pkmz_data.value) {
                        recovered = item.pkmz_data.value;
                    }
                    ppRecovery.push(recovered);
                } else {
                    ppRecovery.push(0);
                }
            } else {
                ppRecovery.push(0);
            }
        }
        return {"effect":"restorePp", "ppRecovery":ppRecovery}
    case "increaseMovePP":
        const increasedMoveIndex = ext1;
        let currentPpUp = this.movePPUpAtIndex(increasedMoveIndex);

        if (currentPpUp < item.pkmz_data.maxValue) {
            let increasedValue = item.pkmz_data.value;
            if (currentPpUp + increasedValue > item.pkmz_data.maxValue) {
                increasedValue = item.pkmz_data.maxValue - currentPpUp;
            }
            return {"effect":"increasePp", "moveIndex":increasedMoveIndex, "value":increasedValue}
        } else {
            return {"effect":"increasePp", "moveIndex":increasedMoveIndex, "value":0}
        }
    case "battlePatkUpUser":
        if (this._stageModifiers.patk < 6) {
            this._stageModifiers.patk += item.pkmz_data.stage;
            if (this._stageModifiers.patk > 6) { this._stageModifiers.patk = 6; }
            return {"effect":"patkUp","animation":item.pkmz_data.battleAnimation, "success":true};
        } else {
           return {"effect":"patkUp","success":false};
        }
    case "battlePdefUpUser":
        if (this._stageModifiers.pdef < 6) {
            this._stageModifiers.pdef += item.pkmz_data.stage;
            if (this._stageModifiers.pdef > 6) { this._stageModifiers.pdef = 6; }
            return {"effect":"pdefUp","animation":item.pkmz_data.battleAnimation, "success":true};
        } else {
           return {"effect":"pdefUp","success":false};
        }
    case "battleSpcUpUser":
        if (this._stageModifiers.satk < 6) {
            this._stageModifiers.satk += item.pkmz_data.stage;
            if (this._stageModifiers.satk > 6) { this._stageModifiers.satk = 6; }
            return {"effect":"spcUp","animation":item.pkmz_data.battleAnimation, "success":true};
        } else {
           return {"effect":"spcUp","success":false};
        }
    case "battleSpdUpUser":
        if (this._stageModifiers.spd < 6) {
            this._stageModifiers.spd += item.pkmz_data.stage;
            if (this._stageModifiers.spd > 6) { this._stageModifiers.spd = 6; }
            return {"effect":"spdUp","animation":item.pkmz_data.battleAnimation, "success":true};
        } else {
           return {"effect":"spdUp","success":false};
        }
    case "battleAccUpUser":
        if (this._stageModifiers.acc < 6) {
            this._stageModifiers.acc += item.pkmz_data.stage;
            if (this._stageModifiers.acc > 6) { this._stageModifiers.acc = 6; }
            return {"effect":"accUp","animation":item.pkmz_data.battleAnimation, "success":true};
        } else {
           return {"effect":"accUp","success":false};
        }
    case "battleDireHit":
        if (this.canGetFocusEnergy()) {
            this.focusEnergy();
            return {"effect":"focusEnergy","animation":item.pkmz_data.battleAnimation, "success":true};
        } else {
            return {"effect":"focusEnergy","success":false};
        }
    case "battleGuardSpec":
        if (this.canGetGuardSpec()) {
            this.guardSpec();
            return {"effect":"guardSpec","animation":item.pkmz_data.battleAnimation, "success":true};
        } else {
            return {"effect":"guardSpec","success":false};
        }
    }
    return {"effect":""};
};
PokemonMZ_Game_Pokemon.prototype.mhp = function() {
    const base = this._data.baseStats ? this._data.baseStats.hp : 0;
    if (PokemonMZ.pokemonMechanicsGeneration == 1) {

        const unbuffed = this.gen1_calc_hp(base, this._level, this._dv.hp, this._ev.hp);
        const buffed = unbuffed; // TODO...
        return Math.floor(buffed);
    }
    return 0
};
PokemonMZ_Game_Pokemon.prototype.patk = function() {
    if (this._isTransformed) {
        return this._transformData.stats.patk;
    }
    const base = this._data.baseStats ? this._data.baseStats.patk : 0;
    if (PokemonMZ.pokemonMechanicsGeneration == 1) {
        const unbuffed = this.gen1_calc_stat(base, this._level, this._dv.patk, this._ev.patk);
        const buffed = unbuffed; // TODO...
        return Math.floor(buffed);
    }
    return 0
};
PokemonMZ_Game_Pokemon.prototype.pdef = function() {
    if (this._isTransformed) {
        return this._transformData.stats.pdef;
    }
    const base = this._data.baseStats ? this._data.baseStats.pdef : 0;
    if (PokemonMZ.pokemonMechanicsGeneration == 1) {
        const unbuffed = this.gen1_calc_stat(base, this._level, this._dv.pdef, this._ev.pdef);
        const buffed = unbuffed; // TODO...
        return Math.floor(buffed);
    }
    return 0
};
PokemonMZ_Game_Pokemon.prototype.satk = function() {
    if (this._isTransformed) {
        return this._transformData.stats.satk;
    }
    const base = this._data.baseStats ? this._data.baseStats.satk : 0;
    if (PokemonMZ.pokemonMechanicsGeneration == 1) {
        return this.spc();
    }
    return 0
};
PokemonMZ_Game_Pokemon.prototype.sdef = function() {
    if (this._isTransformed) {
        return this._transformData.stats.sdef;
    }
    const base = this._data.baseStats ? this._data.baseStats.sdef : 0;
    if (PokemonMZ.pokemonMechanicsGeneration == 1) {
        return this.spc();
    }
    return 0;
};
PokemonMZ_Game_Pokemon.prototype.spc = function() {
    if (this._isTransformed) {
        return this._transformData.stats.satk;
    }
    const base = this._data.baseStats ? this._data.baseStats.spc : 0;
    if (PokemonMZ.pokemonMechanicsGeneration == 1) {
        const unbuffed = this.gen1_calc_stat(base, this._level, this._dv.satk, this._ev.satk);
        const buffed = unbuffed; // TODO...
        return Math.floor(buffed);
    }
    return 0;
};
PokemonMZ_Game_Pokemon.prototype.spd = function() {
    if (this._isTransformed) {
        return this._transformData.stats.spd;
    }
    const base = this._data.baseStats ? this._data.baseStats.spd : 0;

    if (PokemonMZ.pokemonMechanicsGeneration == 1) {
        const unbuffed = this.gen1_calc_stat(base, this._level, this._dv.spd, this._ev.spd);
        const buffed = unbuffed; // TODO...
        return Math.floor(buffed);
    }
};
PokemonMZ_Game_Pokemon.prototype.patkModified = function() {
    const modifier = [0.25, 0.28, 0.33, 0.40, 0.50, 0.66, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0];
    let value = this.patk();

    if (PokemonMZ.pokemonMechanicsGeneration == 1) {
        // In generation 1, a burned pokemon has its attack stat divided by two
        if (this.isBurned()) { value *= 0.5; }
    }

    return Math.floor(value * modifier[this._stageModifiers.patk + 6]);
};
PokemonMZ_Game_Pokemon.prototype.pdefModified = function() {
    const modifier = [0.25, 0.28, 0.33, 0.40, 0.50, 0.66, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0];
    let value = this.pdef();
    return Math.floor(value * modifier[this._stageModifiers.pdef + 6]);
};
PokemonMZ_Game_Pokemon.prototype.satkModified = function() {
    const modifier = [0.25, 0.28, 0.33, 0.40, 0.50, 0.66, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0];
    let value = this.satk();
    return Math.floor(value * modifier[this._stageModifiers.satk + 6]);
};
PokemonMZ_Game_Pokemon.prototype.sdefModified = function() {
    const modifier = [0.25, 0.28, 0.33, 0.40, 0.50, 0.66, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0];
    let value = this.sdef();
    if (PokemonMZ.pokemonMechanicsGeneration == 1) {
        return Math.floor(value * modifier[this._stageModifiers.satk + 6]);
    } else {
        return Math.floor(value * modifier[this._stageModifiers.sdef + 6]);
    }
};
PokemonMZ_Game_Pokemon.prototype.spdModified = function() {
    const modifier = [0.25, 0.28, 0.33, 0.40, 0.50, 0.66, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0];
    let value = this.spd();
    value = Math.floor(value * modifier[this._stageModifiers.spd + 6]);

    // Paralysis reduce effective speed by 75%
    value = this.isParalyzed() ? Math.floor(value*0.25) : value;
    return value;
};
PokemonMZ_Game_Pokemon.prototype.accuracy = function() {
    const modifier = [0.25, 0.28, 0.33, 0.40, 0.50, 0.66, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0]
    return modifier[this._stageModifiers.acc + 6];
};
PokemonMZ_Game_Pokemon.prototype.evasion = function() {
    const modifier = [4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0, 0.66, 0.50, 0.40, 0.33, 0.28, 0.25]
    return modifier[this._stageModifiers.eva + 6];
};
PokemonMZ_Game_Pokemon.prototype.gen1_calc_hp = function(base, level, dv, ev) {
    return ((((base + dv)*2 + (Math.sqrt(ev)/4))*level)/100) + level + 10;
};
PokemonMZ_Game_Pokemon.prototype.gen1_calc_stat = function(base, level, dv, ev) {
    return ((((base + dv)*2 + (Math.sqrt(ev)/4)) * level)/100) + 5;
};
PokemonMZ_Game_Pokemon.prototype.status = function() {
    if (this.isBurned()) {
        return "BRN";
    }
    if (this.isParalyzed()) {
        return "PAR";
    }
    if (this.isAsleep()) {
        return "SLP";
    }
    if (this.isPoisoned()) {
        return "PSN";
    }
    if (this.isFrozen()) {
        return "FRZ";
    }
    if (this.isFainted()) {
        return "FNT";
    }
    return "OK";
};
PokemonMZ_Game_Pokemon.prototype.hasStatus = function() {
    return this.isBurned() || this.isParalyzed() || this.isAsleep() || this.isPoisoned() || this.isFrozen();
};
PokemonMZ_Game_Pokemon.prototype.cleanAfterFaint = function() {
    if (this.isFainted()) {
        this.removeTemporaryStatuses();
        this.unburn();
        this.unfreeze();
        this.unparalyze();
        this.unpoison();
        this.unsleep();
    }
};
PokemonMZ_Game_Pokemon.prototype.removeTemporaryStatuses = function() {
    this.resetStageModifiers();
    this.clearLastSeenEnemyMove();
    this.clearLastMoveUsed();
    this.unflinch();
    this.unseed();
    this.unconfuse();
    this.endBide();
    this.unfocusEnergy();
    this.unguardSpec();
    this.unBind();
    this.removeDisable();
    this.unBerserk();
    this.unRage();
    this.unMinimize();
    this.endDigging();
    this.endFlying();
    this.endSkullBash();
    this.endSkyAttack();
    this.endSolarBeam();
    this.endRazorWind();
    this.endRecharging();
    this.removeLightScreen(); // Generation I
    this.removeReflect(); // Generation I
    this.unConvert()
    this.reduceBadPoison();
    this.removeSubstitute();
    this.resetCounterDamage();
    this.resetMimic();
    this.resetTransform();
};
PokemonMZ_Game_Pokemon.prototype.removeFinishedStatuses = function() {
    // Remove statuses that disappear at the beginning of the next turn
    this.unflinch();
    if (this.isBound() && this.isBindingOver()) {
        this.unBind();
    }
};
PokemonMZ_Game_Pokemon.prototype.isFainted = function() {
    return this._hp == 0;
};
PokemonMZ_Game_Pokemon.prototype.isBurned = function() {
    return this._isBurned;
};
PokemonMZ_Game_Pokemon.prototype.isFrozen = function() {
    return this._isFrozen;
};
PokemonMZ_Game_Pokemon.prototype.isParalyzed = function() {
    return this._isParalyzed;
};
PokemonMZ_Game_Pokemon.prototype.isPoisoned = function() {
    return this._isPoisoned || this._isBadlyPoisoned;
};
PokemonMZ_Game_Pokemon.prototype.isBadlyPoisoned = function() {
    return this._isBadlyPoisoned;
};
PokemonMZ_Game_Pokemon.prototype.badPoisonCounter = function() {
    return this._badPoisonCounter;
};
PokemonMZ_Game_Pokemon.prototype.increaseBadPoisonCounter = function() {
    this._badPoisonCounter++;
};
PokemonMZ_Game_Pokemon.prototype.isAsleep = function() {
    return this._isAsleep;
};
PokemonMZ_Game_Pokemon.prototype.nextSleepTurn = function() {
    this._turnsSleep--;
    if (this._turnsSleep == 0) {
        this.unsleep();
    }
};
PokemonMZ_Game_Pokemon.prototype.isFlinched = function() {
    return this._isFlinched;
};
PokemonMZ_Game_Pokemon.prototype.isSeeded = function() {
    return this._isSeeded;
};
PokemonMZ_Game_Pokemon.prototype.isConfused = function() {
    return this._isConfused;
};
PokemonMZ_Game_Pokemon.prototype.isBound = function() {
    return this._isBound;
};
PokemonMZ_Game_Pokemon.prototype.isBerserk = function() {
    return this._isBerserk;
};
PokemonMZ_Game_Pokemon.prototype.isRaging = function() {
    return this._isRaging;
};
PokemonMZ_Game_Pokemon.prototype.isMinimized = function() {
    return this._isMinimized;
};
PokemonMZ_Game_Pokemon.prototype.isConverted = function() {
    if (this._isTransformed) {
        return this._transformData.isConverted;
    } else {
        return this._isConverted;
    }
};
PokemonMZ_Game_Pokemon.prototype.isTransformed = function() {
    return this._isTransformed;
};
PokemonMZ_Game_Pokemon.prototype.transformData = function() {
    return this._transformData;
};
PokemonMZ_Game_Pokemon.prototype.isUsingSeveralTurnMove = function() {
    return (
        pokemon.isDigging() || 
        pokemon.isFlying() ||
        pokemon.isBiding() || 
        pokemon.isBerserk() || 
        pokemon.isRaging() || 
        pokemon.isLoweringHead() || 
        pokemon.isGlowing() ||
        pokemon.isTakingSunlight() ||
        pokemon.isMakingWhirlwind()
    )
}
PokemonMZ_Game_Pokemon.prototype.isDigging = function() {
    return this._isDigging;
};
PokemonMZ_Game_Pokemon.prototype.isFlying = function() {
    return this._isFlying;
};
PokemonMZ_Game_Pokemon.prototype.isLoweringHead = function() {
    return this._isLoweringHead;
};
PokemonMZ_Game_Pokemon.prototype.isGlowing = function() {
    return this._isGlowing;
};
PokemonMZ_Game_Pokemon.prototype.isTakingSunlight = function() {
    return this._isTakingSunlight;
};
PokemonMZ_Game_Pokemon.prototype.isMakingWhirlwind = function() {
    return this._isMakingWhirlwind;
};
PokemonMZ_Game_Pokemon.prototype.isRecharging = function() {
    return this._isRecharging;
};
PokemonMZ_Game_Pokemon.prototype.hasLightScreen = function() {
    return this._hasLightScreen;
};
PokemonMZ_Game_Pokemon.prototype.hasReflect = function() {
    return this._hasReflect;
};
PokemonMZ_Game_Pokemon.prototype.hasSubstitute = function() {
    return this._hasSubstitute;
};
PokemonMZ_Game_Pokemon.prototype.nextConfusionTurn = function() {
    this._turnsConfusion--;
    if (this._turnsConfusion == 0) {
        this.unconfuse();
    }
};
PokemonMZ_Game_Pokemon.prototype.hasFocusEnergy = function() {
    return this._hasFocusEnergy;
};
PokemonMZ_Game_Pokemon.prototype.hasGuardSpec = function() {
    return this._hasGuardSpec;
};
PokemonMZ_Game_Pokemon.prototype.isBurnable = function() {
    // Cannot burn pokemon with PSN/SLP/FRZ/PAR/BRN/FNT
    if (this.hasStatus() || this.isFainted()) {
        return false;
    }

    // Fire types cannot be burned
    if (this.hasType("fire")) {
        return false;
    }

    return true;
};
PokemonMZ_Game_Pokemon.prototype.isFreezable = function() {
    // Cannot burn pokemon with PSN/SLP/FRZ/PAR/BRN/FNT
    if (this.hasStatus() || this.isFainted()) {
        return false;
    }
    return true;
};
PokemonMZ_Game_Pokemon.prototype.isParalyzable = function() {
    // Cannot poison pokemon with PSN/SLP/FRZ/PAR/BRN/FNT
    if (this.hasStatus() || this.isFainted()) {
        return false;
    }
    return true;
};
PokemonMZ_Game_Pokemon.prototype.isPoisonable = function() {
    // Cannot poison pokemon with PSN/SLP/FRZ/PAR/BRN/FNT
    if (this.hasStatus() || this.isFainted()) {
        return false;
    }

    // Poison types cannot be poisoned
    if (this.hasType("poison")) {
        return false;
    }

    return true;
};
PokemonMZ_Game_Pokemon.prototype.isSleepable = function() {
    // Cannot burn pokemon with PSN/SLP/FRZ/PAR/BRN/FNT
    if (this.hasStatus() || this.isFainted()) {
        return false;
    }
    return true;
};
PokemonMZ_Game_Pokemon.prototype.isFlinchable = function() {
    // Cannot flinch FNT pokemon
    if (this.isFainted()) {
        return false;
    }
    return true;
};
PokemonMZ_Game_Pokemon.prototype.isSeedable = function() {
    // Cannot flinch FNT/SEEDED pokemon
    if (this.isFainted() || this.isSeeded()) {
        return false;
    }

    // Grass types cannot be seeded
    if (this.type1() == "grass" || this.type2() == "grass") {
        return false;
    }

    return true;
};
PokemonMZ_Game_Pokemon.prototype.isConfusable = function() {
    // Cannot flinch FNT/CONFUSED pokemon
    if (this.isFainted() || this.isConfused()) {
        return false;
    }

    return true;
};
PokemonMZ_Game_Pokemon.prototype.isBoundable = function() {
    // Cannot flinch FNT/CONFUSED pokemon
    if (this.isFainted() || this.isBound()) {
        return false;
    }
    return true;
};
PokemonMZ_Game_Pokemon.prototype.isBerserkable = function() {
    // Cannot berserk fainted pokemon
    if (this.isFainted()) {
        return false;
    }
    return true;
};
PokemonMZ_Game_Pokemon.prototype.isRageable = function() {
    // Cannot rage fainted pokemon
    if (this.isFainted()) {
        return false;
    }
    return true;
};
PokemonMZ_Game_Pokemon.prototype.isMinimizeable = function() {
    // Cannot minimize fainted pokemon
    if (this.isMinimized() || this.isFainted()) {
        return false;
    }
    return true;
};
PokemonMZ_Game_Pokemon.prototype.canBeDisabled = function() {
    // Cannot disable FNT pokemon, pokemon already under Disable, or pokemon with no PP left
    if (this.isFainted() || this.hasAnyDisabledMove() || !this.hasAnyMoveUseable()) {
        return false;
    }
    return true;
};
PokemonMZ_Game_Pokemon.prototype.canGetFocusEnergy = function() {
    // Cannot flinch FNT/FOCUSED pokemon
    if (this.isFainted() || this.hasFocusEnergy()) {
        return false;
    }
    return true;
};
PokemonMZ_Game_Pokemon.prototype.canGetGuardSpec = function() {
    // Cannot flinch FNT/GSPEC pokemon
    if (this.isFainted() || this.hasGuardSpec()) {
        return false;
    }
    return true;
};
PokemonMZ_Game_Pokemon.prototype.burn = function(force) {
    if (this.isBurnable() || force) {
        this._isBurned = true;
    }
};
PokemonMZ_Game_Pokemon.prototype.freeze = function(force) {
    if (this.isFreezable() || force) {
        this._isFrozen = true;
    }
};
PokemonMZ_Game_Pokemon.prototype.paralyze = function(force) {
    if (this.isParalyzable() || force) {
        this._isParalyzed = true;
    }
};
PokemonMZ_Game_Pokemon.prototype.poison = function(force) {
    if (this.isPoisonable() || force) {
        this._isPoisoned = true;
    }
};
PokemonMZ_Game_Pokemon.prototype.badlyPoison = function(force) {
    if (this.isPoisonable() || force) {
        this._isBadlyPoisoned = true;
        this._badPoisonCounter = 1;
    }
};
PokemonMZ_Game_Pokemon.prototype.sleep = function(force) {
    if (this.isSleepable() || force) {
        this._isAsleep = true;
        this._turnsSleep = Math.randomInt(7) + 1;
    }
};
PokemonMZ_Game_Pokemon.prototype.sleepTurns = function(turns, force) {
    if (this.isSleepable() || force) {
        this._isAsleep = true;
        this._turnsSleep = turns;
    }
};
PokemonMZ_Game_Pokemon.prototype.flinch = function(force) {
    if (this.isFlinchable() || force) {
        this._isFlinched = true;
    }
};
PokemonMZ_Game_Pokemon.prototype.seed = function(force) {
    if (this.isSeedable() || force) {
        this._isSeeded = true;
    }
};
PokemonMZ_Game_Pokemon.prototype.confuse = function(turns, force) {
    if (this.isConfusable() || force) {
        this._isConfused = true;
        this._turnsConfusion = Math.randomInt(4) + 2;   // 2 to 5
    }
};
PokemonMZ_Game_Pokemon.prototype.focusEnergy = function(force) {
    if (this.canGetFocusEnergy() || force) {
        this._hasFocusEnergy = true;
    }
};
PokemonMZ_Game_Pokemon.prototype.guardSpec = function(force) {
    if (this.canGetGuardSpec() || force) {
        this._hasGuardSpec = true;
    }
};
PokemonMZ_Game_Pokemon.prototype.bind = function(minTurns, maxTurns, chances, force) {
    if (this.isBoundable() || force) {
        this._isBound = true;

        const turnsArray = [];
        let rndMax = 0;
        for (let i=minTurns; i<=maxTurns; i++) {
            rndMax += chances[i-minTurns];
            turnsArray.push(rndMax)
        }

        const rndValue = Math.randomInt(rndMax);
        for (let i=minTurns; i<=maxTurns; i++) {
            if (rndValue < turnsArray[i-minTurns]) {
                this._turnsBound = i;   // 2 to 5
                break;
            }
        }
    }
};
PokemonMZ_Game_Pokemon.prototype.berserk = function(minTurns, maxTurns, moveIndex, force) {
    if (this.isBerserkable() || force) {
        this._isBerserk = true;
        this._turnsBerserk = minTurns + Math.randomInt(maxTurns - minTurns + 1);
        this._berserkMoveIndex = moveIndex;
    }
};
PokemonMZ_Game_Pokemon.prototype.rage = function(moveIndex, force) {
    if (this.isRageable() || force) {
        this._isRaging = true;
        this._rageMoveIndex = moveIndex;
    }
};
PokemonMZ_Game_Pokemon.prototype.minimize = function(force) {
    if (this.isMinimizeable() || force) {
        this._isMinimized = true;
    }
};
PokemonMZ_Game_Pokemon.prototype.convert = function(type1, type2) {
    if (this._isTransformed) {
        this._transformData.isConverted = true;
        this._transformData.convertedType1 = type1;
        this._transformData.convertedType2 = type2;
    } else {
        this._isConverted = true;
        this._convertedType1 = type1;
        this._convertedType2 = type2;
    }
};
PokemonMZ_Game_Pokemon.prototype.transform = function(opponent) {
    this._isTransformed = true;
    this._transformData = {
        "enemyId":opponent._enemyId,
        "data": opponent._data,
        "specie": $dataEnemies[opponent._enemyId].name,
        "mimickedMoveIndex":opponent._mimickedMoveIndex,
        "mimickedMoveId":opponent._mimickedMoveId,
        "mimickedMovePp":opponent._mimickedMovePp,
        "moves":opponent.moves(),
        "isConverted":opponent.isConverted(),
        "convertedType1":opponent._convertedType1,
        "convertedType2":opponent._convertedType2,
        "stats":{
            "patk":opponent.patk(),
            "pdef":opponent.pdef(),
            "satk":opponent.satk(),
            "sdef":opponent.sdef(),
            "spd":opponent.spd()
        }
    }
    this._stageModifiers.patk = opponent._stageModifiers.patk;
    this._stageModifiers.pdef = opponent._stageModifiers.pdef;
    this._stageModifiers.satk = opponent._stageModifiers.satk;
    this._stageModifiers.sdef = opponent._stageModifiers.sdef;
    this._stageModifiers.spd = opponent._stageModifiers.spd;
    this._battleSprite.updateBitmap();
};
PokemonMZ_Game_Pokemon.prototype.startDigging = function(moveIndex) {
    this._isDigging = true;
    this._digMoveIndex = moveIndex;
};
PokemonMZ_Game_Pokemon.prototype.startFlying = function(moveIndex) {
    this._isFlying = true;
    this._flyMoveIndex = moveIndex;
};
PokemonMZ_Game_Pokemon.prototype.startSkullBash = function(moveIndex) {
    this._isLoweringHead = true;
    this._skullBashMoveIndex = moveIndex;
};
PokemonMZ_Game_Pokemon.prototype.startSkyAttack = function(moveIndex) {
    this._isGlowing = true;
    this._skyAttackMoveIndex = moveIndex;
};
PokemonMZ_Game_Pokemon.prototype.startSolarBeam = function(moveIndex) {
    this._isTakingSunlight = true;
    this._solarBeamMoveIndex = moveIndex;
};
PokemonMZ_Game_Pokemon.prototype.startRazorWind = function(moveIndex) {
    this._isMakingWhirlwind = true;
    this._razorWindMoveIndex = moveIndex;
};
PokemonMZ_Game_Pokemon.prototype.startRecharging = function() {
    this._isRecharging = true;
};
PokemonMZ_Game_Pokemon.prototype.giveLightScreen = function() {
    this._hasLightScreen = true;
};
PokemonMZ_Game_Pokemon.prototype.giveReflect = function() {
    this._hasReflect = true;
};
PokemonMZ_Game_Pokemon.prototype.giveSubstitute = function() {
    this._hasSubstitute = true;
    this._substituteHp = Math.floor(this.mhp()/4)+1;
};
PokemonMZ_Game_Pokemon.prototype.keepBinding = function() {
    this._turnsBound--;
};
PokemonMZ_Game_Pokemon.prototype.isBindingOver = function() {
    return this._turnsBound == 0;
};
PokemonMZ_Game_Pokemon.prototype.selectDisableRandomMove = function() {
    const possibleMovesIndex = [];
    for (let i=0; i<this._moves.length; i++) {
        if (this._moves[i].pp > 0) {
            possibleMovesIndex.push(i)
        }
    }
    return possibleMovesIndex[Math.randomInt(possibleMovesIndex.length)];
};
PokemonMZ_Game_Pokemon.prototype.selectMimicRandomMove = function(userMoves) {
    const userMovesId = []
    for (const userMove of userMoves) {
        userMovesId.push(userMove.id)
    }
    const possibleMovesIndex = [];
    for (let i=0; i<this._moves.length; i++) {
        if (!userMoves.includes(this.move(i).id)) {
            possibleMovesIndex.push(i);
        }
    }
    if (possibleMovesIndex.length > 0) {
        return possibleMovesIndex[Math.randomInt(possibleMovesIndex.length)];
    } else {
        return -1;
    }
};

PokemonMZ_Game_Pokemon.prototype.disableMove = function(index, duration) {
    this._hasMoveDisabled = true;
    this._disabledMoveIndex = index;
    this._disabledMoveTurns = duration;
};
PokemonMZ_Game_Pokemon.prototype.reduceDisableTurn = function() {
    this._disabledMoveTurns--;
    if (this._disabledMoveTurns <= 0) {
        this.removeDisable();
        return true; // Indicates disable is over
    }
    return false; // Indicates disable is not over
};
PokemonMZ_Game_Pokemon.prototype.removeDisable = function() {
    this._disabledMoveTurns = 0;
    this._disabledMoveIndex = -1;
    this._hasMoveDisabled = false;
};
PokemonMZ_Game_Pokemon.prototype.reduceBerserkTurn = function() {
    this._turnsBerserk--;
    if (this._turnsBerserk <= 0) {
        // When berserk moves ends, the pokemon becomes confused
        this.unBerserk();
        this.confuse(true)
    }
};
PokemonMZ_Game_Pokemon.prototype.unburn = function() {
    if (this.isBurned()) {
        this._isBurned = false;
    }
};
PokemonMZ_Game_Pokemon.prototype.unfreeze = function() {
    if (this.isFrozen()) {
        this._isFrozen = false;
    }
};
PokemonMZ_Game_Pokemon.prototype.unparalyze = function() {
    if (this.isParalyzed()) {
        this._isParalyzed = false;
    }
};
PokemonMZ_Game_Pokemon.prototype.unpoison = function() {
    if (this.isPoisoned()) {
        this._isPoisoned = false;
        this._isBadlyPoisoned = false;
        this._badPoisonCounter = 0;
    }
};
PokemonMZ_Game_Pokemon.prototype.reduceBadPoison = function() {
    if (this._isBadlyPoisoned) {
        this._isPoisoned = true;
        this._isBadlyPoisoned = false;
        this._badPoisonCounter = 0;
    }
}
PokemonMZ_Game_Pokemon.prototype.unsleep = function() {
    if (this.isAsleep()) {
        this._isAsleep = false;
        this._turnsSleep = 0;
    }
};
PokemonMZ_Game_Pokemon.prototype.unflinch = function() {
    if (this.isFlinched()) {
        this._isFlinched = false;
    }
};
PokemonMZ_Game_Pokemon.prototype.unseed = function() {
    if (this.isSeeded()) {
        this._isSeeded = false;
    }
};
PokemonMZ_Game_Pokemon.prototype.unconfuse = function() {
    if (this.isConfused()) {
        this._isConfused = false;
        this._turnsConfusion = 0;
    }
};
PokemonMZ_Game_Pokemon.prototype.unfocusEnergy = function() {
    if (this.hasFocusEnergy()) {
        this._hasFocusEnergy = false;
    }
};
PokemonMZ_Game_Pokemon.prototype.unguardSpec = function() {
    if (this.hasGuardSpec()) {
        this._hasGuardSpec = false;
    }
};
PokemonMZ_Game_Pokemon.prototype.unBind = function() {
    if (this.isBound()) {
        this._isBound = false;
        this._turnsBound = 0;
    }
};
PokemonMZ_Game_Pokemon.prototype.unBerserk = function() {
    if (this.isBerserk()) {
        this._isBerserk = false;
        this._turnsBerserk = 0;
        this._berserkMoveIndex = -1;
    }
};
PokemonMZ_Game_Pokemon.prototype.unRage = function() {
    if (this.isRaging()) {
        this._isRaging = false;
        this._rageMoveIndex = -1;
    }
};
PokemonMZ_Game_Pokemon.prototype.unMinimize = function() {
    if (this.isMinimized()) {
        this._isMinimized = false;
    }
};
PokemonMZ_Game_Pokemon.prototype.unConvert = function() {
    if (this.isTransformed() && this._transformData._isConverted) {
        this._transformData.isConverted = false;
        this._transformData.convertedType1 = null;
        this._transformData.convertedType2 = null;
    }
    if (this._isConverted) {
        this._isConverted = false;
        this._convertedType1 = null;
        this._convertedType2 = null;
    }
};
PokemonMZ_Game_Pokemon.prototype.removeLightScreen = function() {
    this._hasLightScreen = false;
};
PokemonMZ_Game_Pokemon.prototype.removeReflect = function() {
    this._hasReflect = false;
};
PokemonMZ_Game_Pokemon.prototype.removeSubstitute = function() {
    this._hasSubstitute = false;
    this._substituteHp = 0;
};
PokemonMZ_Game_Pokemon.prototype.endDigging = function() {
    this._isDigging = false;
    this._digMoveIndex = -1;
};
PokemonMZ_Game_Pokemon.prototype.endFlying = function() {
    this._isFlying = false;
    this._flyMoveIndex = -1;
};
PokemonMZ_Game_Pokemon.prototype.endSkullBash = function() {
    this._isLoweringHead = false;
    this._skullBashMoveIndex = -1;
};
PokemonMZ_Game_Pokemon.prototype.endSkyAttack = function() {
    this._isGlowing = false;
    this._skyAttackMoveIndex = -1;
};
PokemonMZ_Game_Pokemon.prototype.endSolarBeam = function() {
    this._isTakingSunlight = false;
    this._solarBeamMoveIndex = -1;
};
PokemonMZ_Game_Pokemon.prototype.endRazorWind = function() {
    this._isMakingWhirlwind = false;
    this._razorWindMoveIndex = -1;
};
PokemonMZ_Game_Pokemon.prototype.endRecharging = function() {
    this._isRecharging = false;
};
PokemonMZ_Game_Pokemon.prototype.firstPossibleEvolution = function(evolutionMode, ext1) {
    switch(evolutionMode) {
    case "levelUp":
        return this.firstPossibleEvolutionLevelUp();
    case "useItem":
        return this.firstPossibleEvolutionItem(ext1);
    case "trade":
        return this.firstPossibleEvolutionTrade();
    }
    return "";
};
PokemonMZ_Game_Pokemon.prototype.firstPossibleEvolutionLevelUp = function() {
    for (const evolution of this._data.evolutions) {
        if (evolution.mode == "level" && this._level >= evolution.level) {
            return evolution.to;
        }
    }
    return "";
};
PokemonMZ_Game_Pokemon.prototype.firstPossibleEvolutionItem = function(itemStrId) {
    for (const evolution of this._data.evolutions) {
        if (evolution.mode == "useItem" && itemStrId == evolution.item) {
            return evolution.to;
        }
    }
    return "";
};
PokemonMZ_Game_Pokemon.prototype.firstPossibleEvolutionTrade = function() {
    for (const evolution of this._data.evolutions) {
        if (evolution.mode == "trade") {
            return evolution.to;
        }
    }
    return "";
};
PokemonMZ_Game_Pokemon.prototype.evolveTo = function(newPokemonStrId) {
    const enemyId = $dataPokemonsIndex[newPokemonStrId];
    const currentHpFactor = this._hp / this.mhp();
    this._enemyId = enemyId;
    this._data = $dataEnemies[this._enemyId].pkmz_data;
    this._hp = Math.floor(this.mhp() * currentHpFactor);
};
PokemonMZ_Game_Pokemon.prototype.startBide = function() {
    this._isBiding = true;
    this._turnsBide = 1 + Math.randomInt(2);
    this._damagedBide = 0;
};
PokemonMZ_Game_Pokemon.prototype.isBiding = function() {
    return this._isBiding;
};
PokemonMZ_Game_Pokemon.prototype.isBidingOver = function() {
    return this._isBiding && this._turnsBide == 0;
};
PokemonMZ_Game_Pokemon.prototype.nextBide = function() {
    this._turnsBide--;
};
PokemonMZ_Game_Pokemon.prototype.addToBideDamage = function(damage) {
    this._damagedBide += damage;
};
PokemonMZ_Game_Pokemon.prototype.damageTakenBide = function() {
    return this._damagedBide;
};
PokemonMZ_Game_Pokemon.prototype.endBide = function() {
    this._isBiding = false;
    this._turnsBide = 0;
    this._damagedBide = 0;
};
PokemonMZ_Game_Pokemon.prototype.resetMimic = function() {
    this._mimickedMoveIndex = -1;
    this._mimickedMoveId = null;
};
PokemonMZ_Game_Pokemon.prototype.resetTransform = function() {
    this._isTransformed = false;
    this._transformData = {};
};

PokemonMZ_Game_Pokemon.prototype.resetCounterDamage = function(damage) {
    this._damagedCounter = 0;
};
PokemonMZ_Game_Pokemon.prototype.addToCounterDamage = function(damage) {
    if (!this._damagedCounter) { this.resetCounterDamage(); }
    this._damagedCounter += damage;
};
PokemonMZ_Game_Pokemon.prototype.damageTakenCounter = function() {
    return this._damagedCounter;
};
PokemonMZ_Game_Pokemon.prototype.forceLevelUp = function() {
    const exp = this.expForNextLevel();
    this.gainExp(exp);
};
PokemonMZ_Game_Pokemon.prototype.mapMoves = function() {
    const mapMoves = [];
    for (let i=0; i<this._moves.length; i++) {
        let moveName = this.moveNameFromIndex(i);
        let moveData = this.moveDataFromIndex(i);
        
        if (moveData.mapEffect) {
            // TODO: Check conditions for some moves such as HMs
            mapMoves.push({
                "name":moveName,
                "effect":moveData.mapEffect,
                "requiredBadge":moveData.mapBadgeRequires,
                "sound":moveData.mapSound
            })
        };
    }
    return mapMoves;
};
PokemonMZ_Game_Pokemon.prototype.setAsTraded = function() {
    this._hasBeenTraded = true;
};
PokemonMZ_Game_Pokemon.prototype.hasBeenTraded = function() {
    return this._hasBeenTraded;
};
PokemonMZ_Game_Pokemon.prototype.clearTradedState = function() {
    this._hasBeenTraded = false;
}

// PokemonMZ_Game_Battle
// The class for a pokemon battle
function PokemonMZ_Game_Battle() {
    this.initialize(...arguments);
}
PokemonMZ_Game_Battle.prototype.initialize = function() {
    this._allies = [];
    this._enemies = [];
    this._type = ""
    this._wildPokemon = null;
    this._moneyDropped = 0;
};
PokemonMZ_Game_Battle.prototype.setup = function(troopId) {
    this._troopId = troopId;
    this._allies = [];
    this._enemies = [];
    this._wildPokemon = null;
    
    this.clearMoneyDropped();

    const troopData = $dataTroops[troopId].pkmz_data;
    this._type = troopData.type;
    this._noCapture = troopData.noCapture;

    switch (this._type) {
    case "wild":
        this._wildPokemon = this.chooseWildPokemon(troopData.pokemons)
        break;
    case "trainer":
        this._enemies.push(
            this.createTrainer(troopData)
        );
        break;
    }
};
PokemonMZ_Game_Battle.prototype.chooseWildPokemon = function(pokemons) {
    // Choose wild pokemon from troop
    const isFishing = $gamePlayerTrainer.isFishing();

    // Identify minimum required pokemon level due to repelling
    let minimumWildLevel = 0;

    if ($gamePlayerTrainer.isRepelling() && !isFishing) {
        // Generation 1 - Repel takes the level of the first pokemon in party, fainted or not
        minimumWildLevel = $gamePlayerTrainer.firstPokemon().level();
    }

    const rates = [];
    let minRate = 0;
    let maxRate = 0;
    for (let i=0; i< pokemons.length; i++) {
        // TODO : Check appearance conditions
        let pokemonEncounterData = pokemons[i];
        if (isFishing) {
            // In case of fishing, only take fishing encounters that match the itemId
            const itemRodId = $gameMap.PokemonMZ_fishingRodId();

            if (pokemonEncounterData.condition != "fishing") {
                continue;
            }
            if (itemRodId != pokemonEncounterData.itemId) {
                continue;
            }
        } else {
            if (pokemonEncounterData.condition == "fishing") {
                // Do not consider fishable pokemon if not fishing
                continue;
            };
        }

        if (!pokemonEncounterData.noRepel) {
            if (pokemonEncounterData.levelMax < minimumWildLevel) {
                // Max level below minimum encounterable level -> match impossible
                // The minimum wild level is equal to zero if there is no repel active
                // Calculation ignored if noRepel is set
                continue;
            }
        }

        maxRate += pokemonEncounterData.rate;
        rates.push({"id":i, "minRate":minRate, "maxRate":maxRate, "noRepel":pokemonEncounterData.noRepel})
        minRate = maxRate;
    };

    if (rates.length == 0) {
        // If no rates, no encounter possible -> battle will be aborted 
        return null;
    }

    let chosenId = -1;
    const randomNumber = Math.randomInt(maxRate);
    for (const rate of rates) {
        if (randomNumber >= rate.minRate && randomNumber < rate.maxRate) {
            chosenId = rate.id;
        }
    }

    const chosenPokemon = pokemons[chosenId];
    let minimumLevel = chosenPokemon.levelMin;
    if (!chosenPokemon.noRepel) {
        if (minimumLevel < minimumWildLevel) { 
            // If minimum level below that of first pokemon repelling, set the minimum level to that value
            minimumLevel = minimumWildLevel;
        }
    }
    if (minimumLevel < chosenPokemon.levelMax) {
        const level = minimumLevel + Math.randomInt(chosenPokemon.levelMax - minimumLevel + 1)
        return this.createWildPokemon(chosenPokemon.id, level);
    } else {
        return this.createWildPokemon(chosenPokemon.id, minimumLevel);
    }
};
PokemonMZ_Game_Battle.prototype.foundPossibleWildPokemon = function() {
    return this._wildPokemon != null;
};

PokemonMZ_Game_Battle.prototype.createTrainer = function(trainerData) {
    const trainer = new PokemonMZ_Game_Trainer(trainerData.trainerActor);
    for (pokemonData of trainerData.pokemons) {
        const pokemon = this.createTrainerPokemon(pokemonData);
        trainer.addPokemonToParty(pokemon);
    }
    trainer.setIa(trainerData.ia);
    trainer.setIaModifiers(trainerData.iaModifiers);
    trainer.setDefeatText(trainerData.defeatText);
    trainer.setVictoryText(trainerData.victoryText);
    trainer.setMoney(trainerData.money);
    return trainer;
};
PokemonMZ_Game_Battle.prototype.createTrainerPokemon = function(pokemonData) {
    const pokemonId = $dataPokemonsIndex[pokemonData.id]
    const pokemon = new PokemonMZ_Game_Pokemon(pokemonId, pokemonData.level)

    // Set up DVs
    switch(pokemonData.dv) {
        case "default":
            pokemon.setDv(9,8,8,8); // Default DV values for trainers in gen1
            break;
        case "random":
            pokemon.randomizeDv();
            break;
    }

    // Set up EVs
    switch(pokemonData.ev) {
        case "default":
            pokemon.setEv(0,0,0,0,0); // Default EV values for trainers in gen1
            break;
    }

    // Set up moveset
    switch(pokemonData.moveset) {
        case "default":
            // Default moves by leveling up
            pokemon.setDefaultMoves();
            break;
        case "add":
            // Default moves by leveling up then add specific moves
            pokemon.setDefaultMoves();
            for (const addedMove of pokemonData.addMoves) {
                pokemon.learnMove(addedMove);
            }
            pokemon.removeOlderMoves();
            break;
        case "set":
            // Specific moves set to the pokemon
            pokemon._moves = [];
            for (const addedMove of pokemonData.setMoves) {
                pokemon.learnMove(addedMove);
            }
            pokemon.removeOlderMoves();
            break;
    }

    // Heal pokemon
    pokemon.heal();

    return pokemon;
};
PokemonMZ_Game_Battle.prototype.createWildPokemon = function(id, level) {
    const pokemonId = $dataPokemonsIndex[id]
    const pokemon = new PokemonMZ_Game_Pokemon(pokemonId, level)

    // Set up DVs
    pokemon.randomizeDv();
  
    // Set up EVs
    pokemon.setEv(0,0,0,0,0);

    // Set up moveset
    pokemon.setDefaultMoves();

    // Heal pokemon
    pokemon.heal();

    return pokemon;
};
PokemonMZ_Game_Battle.prototype.isWildBattle = function() {
    return this._type == "wild"
};
PokemonMZ_Game_Battle.prototype.isTrainerBattle = function() {
    return this._type == "trainer"
};
PokemonMZ_Game_Battle.prototype.enemy1 = function() {
    return this._enemies[0];
};
PokemonMZ_Game_Battle.prototype.wildPokemon = function() {
    return this._wildPokemon;
};
PokemonMZ_Game_Battle.prototype.canRunAway = function() {
    return this.isWildBattle();
};
PokemonMZ_Game_Battle.prototype.addMoneyDropped = function(value) {
    this._moneyDropped += value;
};
PokemonMZ_Game_Battle.prototype.moneyDropped = function() {
    return this._moneyDropped;
};
PokemonMZ_Game_Battle.prototype.clearMoneyDropped = function() {
    this._moneyDropped = 0;
};


// PokemonMZ_Game_Battle
// The class for a pokemon action in battle
function PokemonMZ_Game_Action() {
    this.initialize(...arguments);
}
PokemonMZ_Game_Action.prototype.initialize = function(user, side) {
    this._user = user;
    this._opponent = null;
    this._move = null;
    this._moveData = null;
    this._moveAnimationId = null;
    this._item = null;
    this._resultSteps = [];
    this._side = side;
    this._moveHits = 0;
    this._moveRemainingHits = 0;
    this._moveExecutedHits = 0;
    this._userStatusRemoved = [];
    this._opponentStatusRemoved = [];
};
PokemonMZ_Game_Action.prototype.side = function() {
    return this._side;
};
PokemonMZ_Game_Action.prototype.userBattleSprite = function() {
    return this._user._battleSprite;
};
PokemonMZ_Game_Action.prototype.opponentBattleSprite = function() {
    return this._opponent._battleSprite;
};
PokemonMZ_Game_Action.prototype.oppositeSide = function() {
    return this._side == "enemy" ? "player" : "enemy";
};
PokemonMZ_Game_Action.prototype.setOpponent = function(opponent) {
    this._opponent = opponent;
};
PokemonMZ_Game_Action.prototype.setMove = function(moveId, opponent) {
    this._move = moveId;
    if (Object.keys($dataSkillsIndex).includes(moveId)) {
        const skillIndex = $dataSkillsIndex[moveId];
        this._moveData = $dataSkills[skillIndex].pkmz_data;
        this._moveAnimationId = $dataSkills[skillIndex].animationId;
    }
    this._opponent = opponent;
};
PokemonMZ_Game_Action.prototype.setItem = function(item) {
    this._item = item;
};
PokemonMZ_Game_Action.prototype.isItem = function() {
    return (this._item);
};
PokemonMZ_Game_Action.prototype.isMove = function() {
    return (this._move);
};
PokemonMZ_Game_Action.prototype.isMoveEffectBide = function() {
    if (!this._moveData) { return false; }
    for (const effect of this._moveData.effects) {
        if (effect.type == "bide") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.isMoveEffectBind = function() {
    if (!this._moveData) { return false; }
    for (const effect of this._moveData.effects) {
        if (effect.type == "bindTarget") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.isMoveEffectSwitchOut = function() {
    if (!this._moveData) { return false; }
    for (const effect of this._moveData.effects) {
        if (effect.type == "forceSwitchOut") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.isMoveDig = function() {
    if (!this._moveData) { return false; }
    for (const effect of this._moveData.effects) {
        if (effect.type == "dig") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.isMoveFly = function() {
    if (!this._moveData) { return false; }
    for (const effect of this._moveData.effects) {
        if (effect.type == "fly") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.isMoveSkullBash = function() {
    if (!this._moveData) { return false; }
    for (const effect of this._moveData.effects) {
        if (effect.type == "skullBash") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.isMoveSkyAttack = function() {
    if (!this._moveData) { return false; }
    for (const effect of this._moveData.effects) {
        if (effect.type == "skyAttack") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.isMoveSolarBeam = function() {
    if (!this._moveData) { return false; }
    for (const effect of this._moveData.effects) {
        if (effect.type == "solarBeam") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.isMoveRazorWind = function() {
    if (!this._moveData) { return false; }
    for (const effect of this._moveData.effects) {
        if (effect.type == "razorWind") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.opponent = function() {
    return this._opponent;
};
PokemonMZ_Game_Action.prototype.user = function() {
    return this._user;
};
PokemonMZ_Game_Action.prototype.hasRemainingResultSteps = function() {
    return this._resultSteps.length > 0;
};
PokemonMZ_Game_Action.prototype.resultSteps = function() {
    return this._resultSteps;
};
PokemonMZ_Game_Action.prototype.resultStepsLength = function() {
    return this._resultSteps.length;
};
PokemonMZ_Game_Action.prototype.addResultSteps = function(step) {
    this._resultSteps.push(step);
};
PokemonMZ_Game_Action.prototype.insertResultStepsAt = function(step, index) {
    this._resultSteps.splice(index, 0, step);
};
PokemonMZ_Game_Action.prototype.getNextResultStep = function() {
    return this._resultSteps.splice(0,1)[0];
};
PokemonMZ_Game_Action.prototype.isResultHit = function() {
    for (const step of this._resultSteps) {
        if (step[0] == "hitAnimation") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.isResultIneffective = function() {
    for (const step of this._resultSteps) {
        if (step[0] == "ineffective") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.isResultNotEffective = function() {
    for (const step of this._resultSteps) {
        if (step[0] == "notEffective") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.isResultSuperEffective = function() {
    for (const step of this._resultSteps) {
        if (step[0] == "superEffective") {
            return true;
        }
    }
    return false;
};
PokemonMZ_Game_Action.prototype.calculate = function(item) {
    if (this.isItem()) {
        this.calculateItem();
    } else if (this.isMove()) {
        this.calculateMove();
    }
};
PokemonMZ_Game_Action.prototype.calculateResidualEffectsOnly = function() {
    if (!this._userEvolvingHp) {
        this._userEvolvingHp = this._user.hp();
    } 
    if (!this._opponentEvolvingHp) {
        this._opponentEvolvingHp = this._opponent.hp();
    }
    this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
};
PokemonMZ_Game_Action.prototype.calculateItem = function() { //TODO 
    const item = $dataItems[$dataItemsIndex[this._item]];
    const effect = this._user.itemEffect(item);
    const mhp = this._user.mhp();
    this._userEvolvingHp = this._user.hp();
    this._userStatusRemoved = [];

    let skipMessage = false;
    switch (effect.effect) {
        case "recoverHp":
            this._resultSteps.push(["healUser", effect.value])
            this._userEvolvingHp += effect.value;
            if (this._userEvolvingHp < 0) { this._userEvolvingHp = 0; }
            if (this._userEvolvingHp > mhp) { this._userEvolvingHp = mhp; }
            break;
        case "cureStatus":
            switch (effect.status) {
                case "burn":
                    this._resultSteps.push(["burnHeal",this._user]);
                    this._userStatusRemoved.push("burn");
                    break;
                case "paralysis":
                    this._resultSteps.push(["paralyzeHeal",this._user]);
                    break;
                case "poison":
                    this._resultSteps.push(["poisonHeal",this._user]);
                    this._userStatusRemoved.push("poison");
                    break;
                case "sleep":
                    this._resultSteps.push(["sleepHeal",this._user]);
                    break;
                case "freeze":
                    this._resultSteps.push(["freezeHeal",this._user]);
                    break;
                case "all":
                    this._resultSteps.push(["allStatusHeal",this._user]);
                    this._userStatusRemoved.push("burn");
                    this._userStatusRemoved.push("poison");
                    break;
            }
            break;
        case "fluteCureStatus":
            skipMessage = true;
            switch (effect.status) {
            case "sleep":
                let foundAsleep = false;
                if (this._user.isAsleep()) {
                    foundAsleep = true;
                    this._resultSteps.push(["sleepHeal",this._user]);
                }
                if (this._opponent.isAsleep()) {
                    foundAsleep = true;
                    this._resultSteps.push(["sleepHeal",this._opponent]);
                }
                if (foundAsleep) {
                    this._resultSteps.push(["waittext","allWokeUp",this.side()]);
                } else {
                    this._resultSteps.push(["waittext","catchyTune",this.side()]);
                }
                break;
            };
            break;

        case "recoverAndCureStatus":
            if (effect.value > 0) {
                this._resultSteps.push(["healUser", effect.value])
                this._userEvolvingHp += effect.value;
                if (this._userEvolvingHp < 0) { this._userEvolvingHp = 0; }
                if (this._userEvolvingHp > mhp) { this._userEvolvingHp = mhp; }
            }
            switch (effect.status) {
            case "burn":
                if (this._user.isBurned()) {
                    this._resultSteps.push(["burnHeal",this._user]);
                    this._userStatusRemoved.push("burn");
                }
                break;
            case "paralysis":
                if (this._user.isParalyzed()) {
                    this._resultSteps.push(["paralyzeHeal",this._user]);
                }
                break;
            case "poison":
                if (this._user.isPoisoned()) {
                    this._resultSteps.push(["poisonHeal",this._user]);
                    this._userStatusRemoved.push("poison");
                }
                break;
            case "sleep":
                if (this._user.isAsleep()) {
                    this._resultSteps.push(["sleepHeal",this._user]);
                }
                break;
            case "freeze":
                if (this._user.isFrozen()) {
                    this._resultSteps.push(["freezeHeal",this._user]);
                }
                break;
            case "all":
                if (this._user.hasStatus()) {
                    this._resultSteps.push(["allStatusHeal",this._user]);
                    this._userStatusRemoved.push("burn");
                    this._userStatusRemoved.push("poison");
                }
                break;
            }
            break;
        case "revive":
            if (effect.value > 0) {
                this._resultSteps.push(["healUser", effect.value])
                this._userEvolvingHp += effect.value;
                if (this._userEvolvingHp < 0) { this._userEvolvingHp = 0; }
                if (this._userEvolvingHp > mhp) { this._userEvolvingHp = mhp; }
            }
            break;
    }
    if (!skipMessage) {
        this._resultSteps.push(["waittext","usedItem",this.side(), item.name]);
    }
    switch (effect.effect) {
        case "patkUp":
            if (effect.success) {
                this._resultSteps.push(["hitAnimation", effect.animation, this.userBattleSprite(), null, this.side()])
                this._resultSteps.push(["autotext","attackRose",this.side()])
            } else {
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
            break;
        case "pdefUp":
            if (effect.success) {
                this._resultSteps.push(["hitAnimation", effect.animation, this.userBattleSprite(), null, this.side()])
                this._resultSteps.push(["autotext","defenseRose",this.side()])
            } else {
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
            break;
        case "spcUp":
            if (effect.success) {
                this._resultSteps.push(["hitAnimation", effect.animation, this.userBattleSprite(), null, this.side()])
                this._resultSteps.push(["autotext","specialRose",this.side()])
            } else {
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
            break;
        case "spdUp":
            if (effect.success) {
                this._resultSteps.push(["hitAnimation", effect.animation, this.userBattleSprite(), null, this.side()])
                this._resultSteps.push(["autotext","speedRose",this.side()])
            } else {
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
            break;
        case "accUp":
            if (effect.success) {
                this._resultSteps.push(["hitAnimation", effect.animation, this.userBattleSprite(), null, this.side()])
                this._resultSteps.push(["autotext","accuracyRose",this.side()])
            } else {
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
            break;
        case "focusEnergy":
            if (effect.success) {
                this._resultSteps.push(["hitAnimation", effect.animation, this.userBattleSprite(), null, this.side()])
                this._resultSteps.push(["autotext","gettingPumped",this.side()])
            } else {
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
            break;
        case "guardSpec":
            if (effect.success) {
                this._resultSteps.push(["hitAnimation", effect.animation, this.userBattleSprite(), null, this.side()])
                this._resultSteps.push(["autotext","shroudedMist",this.side()])
            } else {
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
            break;

    }
    this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
};
PokemonMZ_Game_Action.prototype.calculateNumHits = function() {
    // Calculate number of time the move will hit
    this._moveHits = 1;
    this._moveRemainingHits = 1;
    this._moveExecutedHits = 0;

    for (const effect of this._moveData.effects) {
        if (effect.type == "multiHit") {
            const hitArray = [];
            let rndMax = 0;
            for (let i=effect.min; i<=effect.max; i++) {
                rndMax += effect.percentChances[i-effect.min];
                hitArray.push(rndMax)
            }

            const rndValue = Math.randomInt(rndMax);
            for (let i=effect.min; i<=effect.max; i++) {
                if (rndValue < hitArray[i-effect.min]) {
                    this._moveHits = i;
                    this._moveRemainingHits = i;
                    break;
                }
            }
        }
    };
};
PokemonMZ_Game_Action.prototype.calculateMove = function() { //TODO
    let hit = false;
    let crit = false;
    let opponentDamage = 0;
    let opponentStatus = "";
    let userDamage = 0;
    let userStatus = "";
    let data = [];

    this._userEvolvingHp = this._user.hp();
    this._opponentEvolvingHp = this._opponent.hp();

    this._userSubstituteEvolvingHp = this._user.substituteHp();
    this._opponentSubstituteEvolvingHp = this._opponent.substituteHp();


    // If bound, only burn/poison effect are calculated
    if (this._user.isBound()) {
        this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
        return;
    }

    // Specific behavior for bide
    if (this.isMoveEffectBide()) {
        this.calculateMoveBide();
        return;
    }

    // Specific behavior for dig turn 1
    if (this.isMoveDig()) { 
        if (!this._user.isDigging()) {
            this.calculateMoveDigTurn1();
            return;
        }
    };

    // Specific behavior for fly turn 1
    if (this.isMoveFly()) { 
        if (!this._user.isFlying()) {
            this.calculateMoveFlyTurn1();
            return;
        }
    };

    // Specific behavior for skull bash turn 1
    if (this.isMoveSkullBash()) {
        if (!this._user.isLoweringHead()) {
            this.calculateMoveSkullBashTurn1();
            return;
        }
    }

    // Specific behavior for sky attack turn 1
    if (this.isMoveSkyAttack()) {
        if (!this._user.isGlowing()) {
            this.calculateMoveSkyAttackTurn1();
            return;
        }
    }

    // Specific behavior for solar beam turn 1
    if (this.isMoveSolarBeam()) {
        if (!this._user.isTakingSunlight()) {
            this.calculateMoveSolarBeamTurn1();
            return;
        }
    }

    // Specific behavior for razor wind turn 1
    if (this.isMoveRazorWind()) {
        if (!this._user.isMakingWhirlwind()) {
            this.calculateMoveRazorWindTurn1();
            return;
        }
    }

    // Specific behavior for bind attacks when enemy is bound already
    if (this._opponent.isBound() && this.isMoveEffectBind()) {
        this.calculateMoveBind();
        return;
    }

    // If berserk, displays message of thrashing about
    if (this._user.isBerserk()) {
        this._resultSteps.push(["autotext","thrashing",this.side()])
    }
    
    // Prepare for multi hits
    this.calculateNumHits();

    while (this._moveRemainingHits > 0)  {
        switch (this._moveData.category) {
        case "status":
            this.calculateMoveStatus();
            break;
        default:
            if (this._opponent.isBound()) {
                this.calculateMoveBind();
            } else {
                this.calculateMoveAttack();
            }
            break;
        }
    }

    // After attack, advance berserk state
    if (this._user.isBerserk()) {
        this._user.reduceBerserkTurn();
    }

};
PokemonMZ_Game_Action.prototype.additionalFailure = function() { 
   return this.side() == "enemy" && this._moveData.target == "opponent" && this._moveData.cpuHigherEffectFailure;
}
PokemonMZ_Game_Action.prototype.calculateMoveAttack = function() { 
    let enemyWillFaint = false;
    let userWillFaint = false;

    let enemySubstituteWillBreak = false;
    let userSubstituteWillBreak = false;

    let enemySubstituteTookDamage = false;
    let userSubstituteTookDamage = false;

    const opponentHasSubstitute = this._opponent.hasSubstitute();


    // Play animations always playing whether success or not
    if (this._moveData.animationAlways) {
        if (this._moveData.target == "opponent") {
            this._resultSteps.push(["hitAnimation", this._moveData.animationAlways, this._user._battleSprite, this._opponent._battleSprite, this.side()]);
        } else if (this._moveData.target == "user") {
            this._resultSteps.push(["hitAnimation", this._moveData.animationAlways, this._user._battleSprite, this._user._battleSprite, this.side()]);
        }
    }

    // Hit calculation is only required for the first hit
    hit = this.moveHit() || this._moveData.target == "user";

    // If the move if a one hit ko, it will miss if the target speed exceed the user's
    const isOneHitKo = this._moveData.effects.some(effect => effect.type === "oneHitKO");
    if (isOneHitKo) {
        hit = hit && this.userFaster();
    }

    const isCounter = this._moveData.effects.some(effect => effect.type === "counter");
    const damageCounter = this._user.damageTakenCounter();
    if (isCounter) {
        hit = hit && damageCounter > 0;
    }

    this._user.resetCounterDamage();

    if (hit || this._moveExecutedHits > 0) {

        if (this._moveData.target == "opponent") {
            this._resultSteps.push(["hitAnimation", this._moveData.animationHit, this._user._battleSprite, this._opponent._battleSprite, this.side()]);
        } else if (this._moveData.target == "user") {
            this._resultSteps.push(["hitAnimation", this._moveData.animationHit, this._user._battleSprite, this._user._battleSprite, this.side()]);
        }
        
        crit = this.moveCritical();
        
        if (isOneHitKo) {
            this.calculateOneHitKoMoveAttack()
            return;
        }

        let userDamage
        let opponentDamage
        let efficiency

        if (isCounter) {
            userDamage = 0;
            opponentDamage = damageCounter * 2;
            efficiency = 1.0; // Counter hit ghosts
        } else {
            const damage = this.moveDamage(crit);
            userDamage = damage.user;
            opponentDamage = damage.opponent
            efficiency = damage.efficiency
        }

        if (opponentDamage > 0) {
            if (efficiency < 1) {
                this._resultSteps.push(["se","weak"]);
                if (opponentHasSubstitute) {
                    enemySubstituteTookDamage = true;
                    this._resultSteps.push(["damageOpponentSubstitute",opponentDamage]);
                } else {
                    this._resultSteps.push(["damageOpponent",opponentDamage]);
                }
                if (this._moveExecutedHits == 0) {
                    this._resultSteps.push(["autotext","weak",this.side()])
                }
            } else if (efficiency > 1) {
                this._resultSteps.push(["se","strong"]);
                if (opponentHasSubstitute) {
                    enemySubstituteTookDamage = true;
                    this._resultSteps.push(["damageOpponentSubstitute",opponentDamage]);
                } else {
                    this._resultSteps.push(["damageOpponent",opponentDamage]);
                }
                if (this._moveExecutedHits == 0) {
                    this._resultSteps.push(["autotext","strong",this.side()])
                }
            } else {
                this._resultSteps.push(["se","normal"]);
                if (opponentHasSubstitute) {
                    enemySubstituteTookDamage = true;
                    this._resultSteps.push(["damageOpponentSubstitute",opponentDamage]);
                } else {
                    this._resultSteps.push(["damageOpponent",opponentDamage]);
                }
            }
            if (crit) {
                this._resultSteps.push(["autotext","critical",this.side()]);
            }
            const effectsResult = this.calculateMoveEffects({
                "damageDealt":opponentDamage
            });

            if (this._opponent.hasSubstitute()) {
                enemySubstituteTookDamage = true;
                this._opponentSubstituteEvolvingHp -= opponentDamage;
                if (this._opponentSubstituteEvolvingHp <= 0) {
                    this._moveRemainingHits = 1;
                    enemySubstituteWillBreak = true;
                }
            } else {
                this._opponentEvolvingHp -= opponentDamage;
                if (this._opponentEvolvingHp <= 0) {
                    this._moveRemainingHits = 1;
                    enemyWillFaint = true;
                }
            }

            if (effectsResult.userDamage) { // User damage always apply to user, not substitute
                this._userEvolvingHp -= effectsResult.userDamage
                const drainDamage = effectsResult.userHeal ?? 0
                if ((this._userEvolvingHp + drainDamage) <= 0) {
                    this._moveRemainingHits = 1;
                    userWillFaint = true;
                }
            }
            this._moveExecutedHits++;
            this._moveRemainingHits--;

            // If damage to opponent raging and not ko, rage builds
            if (this._opponent.isRaging() && this._opponentEvolvingHp > 0) {
                if (this._opponent._stageModifiers.patk < 6) {
                    this._opponent._stageModifiers.patk++;
                    this._resultSteps.push(["autotext","rageBuilding",this.oppositeSide()]);
                    this._resultSteps.push(["autotext","attackRose",this.oppositeSide()]);
                }
            }
        } else if (userDamage > 0) {

            if (efficiency < 1) {
                this._resultSteps.push(["se","weak"]);
                this._resultSteps.push(["damageUser",userDamage]);

                if (this._moveExecutedHits == 0) {
                    this._resultSteps.push(["autotext","weak",this.side()])
                }
            } else if (efficiency > 1) {
                this._resultSteps.push(["se","strong"]);
                this._resultSteps.push(["damageUser",userDamage]);
                if (this._moveExecutedHits == 0) {
                    this._resultSteps.push(["autotext","strong",this.side()])
                }
            } else {
                this._resultSteps.push(["se","normal"]);
                this._resultSteps.push(["damageUser",userDamage]);
            }
            if (crit) {
                this._resultSteps.push(["autotext","critical",this.side()]);
            }
            const effectsResult = this.calculateMoveEffects({
                "damageDealt":userDamage
            });
            this._userEvolvingHp -= userDamage;
            const drainDamage = effectsResult.userHeal ?? 0
            if ((this._userEvolvingHp + drainDamage) <= 0) {
                this._moveRemainingHits = 1;
                userWillFaint = true;
            }
            if (effectsResult.opponentDamage) {

                if (this._opponent.hasSubstitute()) {
                    enemySubstituteTookDamage = true;
                    this._opponentSubstituteEvolvingHp -= opponentDamage;
                    if (this._opponentSubstituteEvolvingHp <= 0) {
                        this._moveRemainingHits = 1;
                        enemySubstituteWillBreak = true;
                    }
                } else {
                    this._opponentEvolvingHp -= effectsResult.opponentDamage
                    if (this._opponentEvolvingHp <= 0) {
                        this._moveRemainingHits = 1;
                        enemyWillFaint = true;
                    }
                }
            }
            this._moveExecutedHits++;
            this._moveRemainingHits--;

        } else {
            this._moveRemainingHits = 0;
            if (efficiency == 0) {
                this._resultSteps.push(["autotext","noeffect",this.oppositeSide()]);
                // Usually no damage does no effect, except if effect is forced; for example self-destruct
                if (this._moveData.alwaysEffects) {
                    const effectsResult = this.calculateMoveEffects({});
                    if (effectsResult.userDamage) {
                        this._userEvolvingHp -= effectsResult.userDamage
                        const drainDamage = effectsResult.userHeal ?? 0
                        if ((this._userEvolvingHp + drainDamage) <= 0) {
                            userWillFaint = true;
                        }
                    }
                }
            } 
        }
    } else {
        this._moveRemainingHits = 0;
        
        // After digging, the sprite must be shown, even if missed
        if (this._user.isDigging()) {
            this._resultSteps.push(["showSprite", this.userBattleSprite()]);
        }

        // After flying, the sprite must be shown, even if missed
        if (this._user.isFlying()) {
            this._resultSteps.push(["showSprite", this.userBattleSprite()]);
        }

        this._resultSteps.push(["autotext","missed",this.side()])
        
        // Usually missed move does no effect, except if effect is forced; for example self-destruct
        if (this._moveData.alwaysEffects) {
            const effectsResult = this.calculateMoveEffects({});
            if (effectsResult.userDamage) {
                this._userEvolvingHp -= effectsResult.userDamage
                const drainDamage = effectsResult.userHeal ?? 0
                if ((this._userEvolvingHp + drainDamage) <= 0) {
                    userWillFaint = true;
                }
            }
        }

        // Moves with crash damage effect deal damage here
        const hasCrashDamage = this._moveData.effects.some(effect => effect.type === "fixedCrashDamage")
        if (hasCrashDamage && !hit) {
            const effectsResult = this.calculateMoveEffects({"missed":true});
            if (effectsResult.userDamage) {
                this._userEvolvingHp -= effectsResult.userDamage
                const drainDamage = effectsResult.userHeal ?? 0
                if ((this._userEvolvingHp + drainDamage) <= 0) {
                    userWillFaint = true;
                }
            }
        }
    }

    if (this._moveRemainingHits == 0) {
        if (this._moveHits > 1 && this._moveExecutedHits > 0) {
            this._resultSteps.push(["autotext","hitTimes",this.side(), this._moveExecutedHits]);
        }

        if (enemyWillFaint) {
            this._resultSteps.push(["faintPokemon","opponent",this._opponent._battleSprite]);
        }
        if (userWillFaint) {
            this._resultSteps.push(["faintPokemon","user",this._user._battleSprite]);
        }

        if (enemySubstituteWillBreak) {
            this._resultSteps.push(["breakSubstitute","opponent",this._opponent._battleSprite]);
        } else if (enemySubstituteTookDamage) {
            this._resultSteps.push(["autotext","damageSubstitute", this.oppositeSide()]);
        }
        if (userSubstituteWillBreak) {
            this._resultSteps.push(["breakSubstitute","user",this._user._battleSprite]);
        }

        this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
    }
};
PokemonMZ_Game_Action.prototype.calculateOneHitKoMoveAttack = function() { 
    let enemyWillFaint = true;
    let userWillFaint = false;

    const damage = this.moveDamage(crit);
    userDamage = damage.user;
    opponentDamage = 2*this._opponent.mhp();
    efficiency = damage.efficiency

    if (efficiency == 0) {
        // One-hit KO moves do not work on immune Pokemon
        this._moveRemainingHits = 0;
        this._resultSteps.push(["autotext","noeffect",this.oppositeSide()]);
        enemyWillFaint = false;
        opponentDamage = 0;
    } else {
        this._resultSteps.push(["se","normal"]);
        this._resultSteps.push(["damageOpponent",opponentDamage]);
        this._opponentEvolvingHp = 0;
    }

    
    this._moveRemainingHits = 1;
    this._moveExecutedHits++;
    this._moveRemainingHits--;
  
    if (this._moveRemainingHits == 0) {
        if (this._moveHits > 1 && this._moveExecutedHits > 0) {
            this._resultSteps.push(["autotext","hitTimes",this.side(), this._moveExecutedHits]);
        }

        if (enemyWillFaint) {
            this._resultSteps.push(["waittext","oneHitKo",this.side(), this._moveExecutedHits]);
            this._resultSteps.push(["faintPokemon","opponent",this._opponent._battleSprite]);
        }
        if (userWillFaint) {
            this._resultSteps.push(["faintPokemon","user",this._user._battleSprite]);
        }

        this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
    }
};
PokemonMZ_Game_Action.prototype.calculateMoveStatus = function() { 

    // Play animations always playing whether success or not
    if (this._moveData.animationAlways) {
        if (this._moveData.target == "opponent") {
            this._resultSteps.push(["hitAnimation", this._moveData.animationAlways, this._user._battleSprite, this._opponent._battleSprite, this.side()]);
        } else if (this._moveData.target == "user") {
            this._resultSteps.push(["hitAnimation", this._moveData.animationAlways, this._user._battleSprite, this._user._battleSprite, this.side()]);
        }
    }

    hit = this.moveHit() || this._moveData.target == "user";

    if (this.additionalFailure()) {
        const rnd = Math.random();
        hit = hit && (rnd < 0.75);
    }
    if (hit) {
        const nextResultIndex = this._resultSteps.length;
        effectResults = this.calculateMoveEffects({"damageDealt":0});
        if (effectResults.success) {
            if (this._moveData.target == "opponent") {
                this._resultSteps.splice(nextResultIndex, 0, ["hitAnimation", this._moveData.animationHit, this._user._battleSprite, this._opponent._battleSprite, this.side()]);
            } else if (this._moveData.target == "user") {
                this._resultSteps.splice(nextResultIndex, 0, ["hitAnimation", this._moveData.animationHit, this._user._battleSprite, this._user._battleSprite, this.side()]);
            };
        }
    } else {
        // Leech seed has an evaded message
        // Powders have a no affect message
        let failTextKey = "statusFailed";
        for (const effect of this._moveData.effects) {
            if (effect.type == "seedTarget") {
                failTextKey = "evaded";
            } else if (["badPoisonTarget","poisonTarget","sleepTarget","paralyzeTarget"].includes(effect.type)) {
                failTextKey = "noAffect";
            }
        }
        this._resultSteps.push(["autotext",failTextKey,this.oppositeSide()])
    }

    this._moveExecutedHits++;
    this._moveRemainingHits--;

    this.calculateStatusEffects(this._user.hp(), this._opponent.hp());
};
PokemonMZ_Game_Action.prototype.calculateMoveBide = function() { 
    // Specific code for bide
    if (!this._user.isBiding()) {
        // First turn bide
        this._user.startBide();
        this._resultSteps.push(["hitAnimation", this._moveData.animationHit, this._user._battleSprite, this._user._battleSprite, this.side()]);
    } else if (this._user.isBidingOver()) {
        const damage = this._user.damageTakenBide() * 2;
        this._resultSteps.push(["autotext","bideUnleashed",this.side()])
        if (damage > 0) {
            let bideAnimation = 0;
            for (const effect of this._moveData.effects) {
                if (effect.type == "bide") { bideAnimation = effect.unleashAnimationId; }
            }
            this._resultSteps.push(["hitAnimation", bideAnimation, this._user._battleSprite, this._opponent._battleSprite, this.side()]);

            // Generation I bide hit through ghost or rock without hindrance - no stab calculation either
            this._resultSteps.push(["se","normal"]);
            this._resultSteps.push(["damageOpponent", damage]);
            
            this._opponentEvolvingHp -= damage
            if (this._opponentEvolvingHp <= 0) {
                this._resultSteps.push(["faintPokemon","opponent",this._opponent._battleSprite]);
            }
        } else {
            // No damage taken during bide - attack miss
            this._resultSteps.push(["autotext","bideMissed",this.side()])
        }
        this._user.endBide();
    } else {
        // Next turns bide
        this._user.nextBide();
    }

    this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
};
PokemonMZ_Game_Action.prototype.calculateMoveBind = function() { 
    let enemyWillFaint = false;
    let userWillFaint = false;

    this._resultSteps.push(["hitAnimation", this._moveData.animationHit, this._user._battleSprite, this._opponent._battleSprite, this.side()]);

    const damage = this.moveDamage(false);
    userDamage = damage.user;
    opponentDamage = damage.opponent
    efficiency = damage.efficiency

    this._resultSteps.push(["se","normal"]);
    this._resultSteps.push(["damageOpponent",opponentDamage]);

    const effectsResult = this.calculateMoveEffects({
        "damageDealt":opponentDamage
    });
    this._opponentEvolvingHp -= opponentDamage;
    if (this._opponentEvolvingHp <= 0) {
        this._moveRemainingHits = 1;
        enemyWillFaint = true;
    }
    if (effectsResult.userDamage) {
        this._userEvolvingHp -= effectsResult.userDamage
        if (this._userEvolvingHp <= 0) {
            this._moveRemainingHits = 1;
            userWillFaint = true;
        }
    }

    if (enemyWillFaint) {
        this._resultSteps.push(["faintPokemon","opponent",this._opponent._battleSprite]);
    }
    if (userWillFaint) {
        this._resultSteps.push(["faintPokemon","user",this._user._battleSprite]);
    }

    this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);

};
PokemonMZ_Game_Action.prototype.calculateMoveDigTurn1 = function() { 
    let enemyWillFaint = false;
    let userWillFaint = false;

    let animation = null;
    for (const effect of this._moveData.effects) {
        if (effect.type == "dig") {
            animation = effect.animationTurn1;
        }
    }


    this._resultSteps.push(["hitAnimation", animation, this._user._battleSprite, this._opponent._battleSprite, this.side()]);
    const effectsResult = this.calculateMoveEffects({});
    this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
};
PokemonMZ_Game_Action.prototype.calculateMoveFlyTurn1 = function() { 
    let enemyWillFaint = false;
    let userWillFaint = false;

    let animation = null;
    for (const effect of this._moveData.effects) {
        if (effect.type == "fly") {
            animation = effect.animationTurn1;
        }
    }


    this._resultSteps.push(["hitAnimation", animation, this._user._battleSprite, this._opponent._battleSprite, this.side()]);
    const effectsResult = this.calculateMoveEffects({});
    this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
};
PokemonMZ_Game_Action.prototype.calculateMoveSkullBashTurn1 = function() { 
    let enemyWillFaint = false;
    let userWillFaint = false;

    let animation = null;
    for (const effect of this._moveData.effects) {
        if (effect.type == "skullBash") {
            animation = effect.animationTurn1;
        }
    }

    this._resultSteps.push(["hitAnimation", animation, this._user._battleSprite, this._opponent._battleSprite, this.side()]);
    const effectsResult = this.calculateMoveEffects({});
    this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
};
PokemonMZ_Game_Action.prototype.calculateMoveSkyAttackTurn1 = function() { 
    let enemyWillFaint = false;
    let userWillFaint = false;

    let animation = null;
    for (const effect of this._moveData.effects) {
        if (effect.type == "skyAttack") {
            animation = effect.animationTurn1;
        }
    }

    this._resultSteps.push(["hitAnimation", animation, this._user._battleSprite, this._opponent._battleSprite, this.side()]);
    const effectsResult = this.calculateMoveEffects({});
    this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
};
PokemonMZ_Game_Action.prototype.calculateMoveSolarBeamTurn1 = function() { 
    let enemyWillFaint = false;
    let userWillFaint = false;

    let animation = null;
    for (const effect of this._moveData.effects) {
        if (effect.type == "solarBeam") {
            animation = effect.animationTurn1;
        }
    }

    this._resultSteps.push(["hitAnimation", animation, this._user._battleSprite, this._opponent._battleSprite, this.side()]);
    const effectsResult = this.calculateMoveEffects({});
    this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
};
PokemonMZ_Game_Action.prototype.calculateMoveRazorWindTurn1 = function() { 
    let enemyWillFaint = false;
    let userWillFaint = false;

    let animation = null;
    for (const effect of this._moveData.effects) {
        if (effect.type == "razorWind") {
            animation = effect.animationTurn1;
        }
    }

    this._resultSteps.push(["hitAnimation", animation, this._user._battleSprite, this._opponent._battleSprite, this.side()]);
    const effectsResult = this.calculateMoveEffects({});
    this.calculateStatusEffects(this._userEvolvingHp, this._opponentEvolvingHp);
};

PokemonMZ_Game_Action.prototype.calculateMoveEffects = function(battleData) { // TODO ADD ALL MOVE EFFECTS
    const effects = this._moveData.effects;
    if (!effects) { return {}; }

    let effectResults = {"success":false};

    for (const effect of this._moveData.effects) {
        effectResults = this.calculateMoveEffect(battleData, effect, effectResults)
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.isMoveEffectExcepted = function(effect, target) {
    // Check if target is excepted from effect (ex. electric type for thundershock)
    if (effect.except) {
        for (exceptData of effect.except) {
            if (exceptData.type && target.hasType(exceptData.type)) { return true;}
        }
    } else {
        return false;
    }
};
PokemonMZ_Game_Action.prototype.calculateMoveEffect = function(battleData, effect, effectResults) {
    const handler = PokemonMZ_EffectRegistry.get(effect.type);
    if (!handler || !handler.apply) {
        // Meta / non-dispatch effects (multiHit, highCritical, …) stay handled elsewhere.
        return effectResults;
    }
    return handler.apply(this, battleData, effect, effectResults);
};
PokemonMZ_Game_Action.prototype.calculateStatusEffects = function(userHp, opponentHp) {
    let userRemainingHp = userHp;
    let oppponentRemainingHp = opponentHp;

    if (this._user.isBurned() && userRemainingHp > 0 && !this._userStatusRemoved.includes("burn")) {
        userRemainingHp = this.calculateBurnEffect(userRemainingHp);
    }
    if (this._user.isPoisoned() && userRemainingHp > 0 && !this._userStatusRemoved.includes("poison")) {
        userRemainingHp = this.calculatePoisonEffect(userRemainingHp);
    }
    if (this._user.isSeeded() && userRemainingHp > 0 && oppponentRemainingHp > 0) {
        userRemainingHp = this.calculateSeedDamageEffect(userRemainingHp);
        opponentRemainingHp = this.calculateSeedHealEffect(oppponentRemainingHp, userRemainingHp <= 0);
    }
};

PokemonMZ_Game_Action.prototype.targetMatchesStatus = function() {
    switch(this._moveData.requiredTargetStatus) {
    case "burn":
        return this._opponent.isBurned();
    case "freeze":
        return this._opponent.isFrozen();
    case "poison":
        return this._opponent.isPoisoned();
    case "sleep":
        return this._opponent.isAsleep();
    case "paralysis":
        return this._opponent.isParalyzed();
    default:
        return true;            
    }
};

PokemonMZ_Game_Action.prototype.userFaster = function() {
    const playerBadgeBoosts = $gamePlayerTrainer.badgeBoosts("player", "attack");
    let userSpeed;
    let targetSpeed;
    if (this.side() == "player") {
        userSpeed = this._user.spdModified() * playerBadgeBoosts.spd;
        targetSpeed = this._opponent.spdModified();
    } else {
        userSpeed = this._user.spdModified();
        targetSpeed = this._opponent.spdModified() * playerBadgeBoosts.spd;
    }

    return userSpeed >= targetSpeed;
}

PokemonMZ_Game_Action.prototype.moveHit = function() {
    if (this._moveData.noAccuracy) { return true; } // Non missable move, like hurting from confusion

    switch (this._moveData.target) {
        case "opponent":
            if (this._opponent.isDigging() && !this._moveData.hitDig) {
                // Opponent under the ground can only be hit with specific moves with the hitDig:true flag.
                return false;
            }
            if (this._opponent.isFlying() && !this._moveData.hitFly) {
                // Opponent in the air can only be hit with specific moves with the hitFly:true flag.
                return false;
            }

            if (!this.targetMatchesStatus()) {
                // Moves requiring a specific status for the target will fail if the status is not matched
                // Ex: Dream Eater will require sleep
                return false;
            }

            const moveAccuracy = this._moveData.accuracy ? this._moveData.accuracy : 100;
            const userAccuracy = this._user.accuracy();
            const targetEvasion = this._opponent.evasion();
            const brightPowder = 0;

            let accuracyModified = Math.floor(moveAccuracy * userAccuracy * targetEvasion - brightPowder);
            if (accuracyModified < 0) { accuracyModified = 0; }
            if (accuracyModified > 100) { accuracyModified = 100; }

            const randomValue = Math.randomInt(100);
            const isHitting = randomValue <= accuracyModified;
            if (PokemonMZ.debugLog) {
                console.log({"PokemonMZ_Game_Action.moveHit > ":
                    {
                        "01. Move Accuracy":moveAccuracy,
                        "02. User Accuracy":userAccuracy,
                        "03. Target Evasion":targetEvasion,
                        "04. Calculated Accuracy":accuracyModified,
                        "05. Random value":randomValue,
                        "06. Hitting":isHitting
                    }
                })
            }

            return isHitting;
    }

    return true;
};
PokemonMZ_Game_Action.prototype.moveCritical = function() { 
    if (this._moveData.noCritical) { return false; } // Non criticable move, like hurting from confusion
    if (this._moveData.fixedDamage) { return false; } // Fixed damage move, no critical possible
    if (this._moveData.randomDamageMaxLevelFactor) { return false; } // Damage randomized, no critical possible
    if (this._moveData.percentHpDamage) { return false; } // % HP damage move, no critical possible

    if (!this._moveData.power) { return false; }
    
    let highCritical = false;
    for (const effect of this._moveData.effects) {
        if (effect.type == "highCritical") {
            highCritical = true;
        }
    };

    let isCritical = false;
    const criticalStage = 0;
    const hasFocusEnergy = this._user.hasFocusEnergy();
    //TODO : Evolution of critical stage - item held, abilites, use of items, certains moves

    // GEN 1 critical calculation
    switch (PokemonMZ.pokemonMechanicsGeneration) {
        case 1:
            const criticalFactor = highCritical ? 8 : 1;
            const focusEnergyFactor = hasFocusEnergy ? 4 : 1;
            let threshold = Math.floor(focusEnergyFactor * criticalFactor * this._user.spd() / 2); 
            if (threshold < 0) { threshold = 0; }
            if (threshold > 255) { threshold = 255; }

            const randomValue = Math.randomInt(256);
            isCritical = randomValue < threshold

            if (PokemonMZ.debugLog) {
                console.log({"PokemonMZ_Game_Action.moveCritical > ":
                    {
                        "01. User speed":this._user.spd(),
                        "02. Move critical factor":criticalFactor,
                        "03. Focus energy factor":focusEnergyFactor,
                        "04. Threshold":threshold,
                        "05. Random value":randomValue,
                        "06. Is critical":isCritical
                    }
                })
            }
        break;
    }

    return isCritical;
};
PokemonMZ_Game_Action.prototype.moveDamageCategory = function() {
    // Determine if move is physical or special

    // GEN 1 : type determines the move nature
    return PokemonMZ_BattleManager.typeInfo(this._moveData.type).damage
};
PokemonMZ_Game_Action.prototype.moveDamage = function(critical) {
    const debugLogging = {}

    if (this._moveData.fixedDamage) { 
        // Case of fixed damage moves such as dragon rage or seismic toss

        let fixedDamage = this._moveData.fixedDamage;
        if (fixedDamage == -1) {
            // -1 value means to set damage to the user level
            fixedDamage = this._user.level();
        }

        if (PokemonMZ.debugLog) {
            debugLogging.damage = fixedDamage;
            console.log({"PokemonMZ_Game_Action.moveDamage > ":debugLogging})
        }
        if (this._moveData.target == "opponent") {
            return {"user":0, "opponent":fixedDamage, "efficiency":1.0};
        } else if (this._moveData.target == "user") {
            return {"user":fixedDamage, "opponent":0, "efficiency":1.0};
        }
    }

    if (this._moveData.percentHpDamage) {
        // Case of damage equal to a percentage of remaining HP
        const damageFactor = this._moveData.percentHpDamage / 100;

        let userDamage = 0;
        let opponentDamage = 0;

        if (this._moveData.target == "opponent") {
            opponentDamage = Math.floor(damageFactor * this._opponent.hp());
            if (opponentDamage < 1) { opponentDamage = 1; }
        } else if (this._moveData.target == "user") {
            userDamage = Math.floor(damageFactor * this._user.hp());
            if (userDamage < 1) { userDamage = 1; }
        }

        if (PokemonMZ.debugLog) {
            debugLogging.userDamage = userDamage;
            debugLogging.opponentDamage = opponentDamage;
            console.log({"PokemonMZ_Game_Action.moveDamage > ":debugLogging})
        }

        return {"user":userDamage, "opponent":opponentDamage, "efficiency":1.0};
    }

    if (this._moveData.randomDamageMaxLevelFactor) {
        // Case of damage random between the 1 and the user level multiplied by a given factor
        const maxValue = Math.floor(this._user.level() * this._moveData.randomDamageMaxLevelFactor);
        const randomDamage = Math.randomInt(maxValue) + 1;
        if (this._moveData.target == "opponent") {
            return {"user":0, "opponent":randomDamage, "efficiency":1.0};
        } else if (this._moveData.target == "user") {
            return {"user":randomDamage, "opponent":0, "efficiency":1.0};
        }
    }

    const playerAtkBadgeBoosts = $gamePlayerTrainer.badgeBoosts(this._side, "attack");
    const playerDefBadgeBoosts = $gamePlayerTrainer.badgeBoosts(this._side, "defense");

    const damageCategory = this.moveDamageCategory();
    let attackBaseStat = 0;
    let attackModifiedStats = 0;
    let defenseBaseStat = 0;
    let defenseModifiedStats = 0;
    let barrierAmplifier = 1;
    let targetDefenseDivider = 1.0;

    if (this._moveData.targetDefenseDivider) {
        targetDefenseDivider = this._moveData.targetDefenseDivider;
    }

    switch(damageCategory) {
        case "physical":
            debugLogging.category = "physical"
            debugLogging.attackStats = {"base":this._user.patk(), "modified":this._user.patkModified()}

            attackBaseStat = this._user.patk() * playerAtkBadgeBoosts.patk;
            attackModifiedStats = this._user.patkModified() * playerAtkBadgeBoosts.patk;

            if (this._moveData.target == "opponent") {
                debugLogging.defenseStats = {"base":this._opponent.pdef(), "modified":this._opponent.pdefModified()}
                defenseBaseStat = this._opponent.pdef() * playerDefBadgeBoosts.pdef;
                defenseModifiedStats = this._opponent.pdefModified() * playerDefBadgeBoosts.pdef;

                // Generation I - Reflect double defense
                if (this._opponent.hasReflect()) {
                    barrierAmplifier *= 2;
                }

            } else if (this._moveData.target == "user") {
                debugLogging.defenseStats = {"base":this._user.pdef(), "modified":this._user.pdefModified()}
                defenseBaseStat = this._user.pdef() * playerAtkBadgeBoosts.pdef;
                defenseModifiedStats = this._user.pdefModified() * playerAtkBadgeBoosts.pdef;
            }
            break;
        case "special":
            debugLogging.category = "special"
            debugLogging.attackStats = {"base":this._user.satk(), "modified":this._user.satkModified()}
            attackBaseStat = this._user.satk() * playerAtkBadgeBoosts.satk;
            attackModifiedStats = this._user.satkModified() * playerAtkBadgeBoosts.satk;

            if (this._moveData.target == "opponent") {
                debugLogging.defenseStats = {"base":this._opponent.sdef(), "modified":this._opponent.sdefModified()}
                defenseBaseStat = this._opponent.sdef() * playerDefBadgeBoosts.sdef;
                defenseModifiedStats = this._opponent.sdefModified() * playerDefBadgeBoosts.sdef;

                // Generation I - Light screen double special defense
                if (this._opponent.hasLightScreen()) {
                    barrierAmplifier *= 2;
                }

            } else if (this._moveData.target == "user") {
                debugLogging.defenseStats = {"base":this._user.sdef(), "modified":this._user.sdefModified()}
                defenseBaseStat = this._user.sdef() * playerAtkBadgeBoosts.sdef;
                defenseModifiedStats = this._user.sdefModified() * playerAtkBadgeBoosts.sdef;
            }
            
            break;
    }

    const effectiveAttack = (critical ? attackBaseStat : attackModifiedStats);
    const effectiveDefense = Math.max(
        (critical ? defenseBaseStat : defenseModifiedStats) * barrierAmplifier / targetDefenseDivider, 
        1
    );

    debugLogging.attackStats.effective = effectiveAttack;
    debugLogging.defenseStats.effective = effectiveDefense;
    debugLogging.defenseStats.barrierAmplifier = barrierAmplifier;
    debugLogging.defenseStats.targetDefenseDivider = targetDefenseDivider;

    const criticalCoef = critical ? 2.0 : 1.0;
    const moveType = this._moveData.type
    const movePower = this._moveData.power;
    const level = this._user.level();
    const stabFactor = this._user.hasStab(moveType) ? 1.5 : 1.0;
    
    let efficiency = 1.0;
    let opponentType1 = this._opponent.type1();
    let opponentType2 = this._opponent.type2();
    
    if (opponentType1) { efficiency *= PokemonMZ_BattleManager.typeEffectiveness(moveType, opponentType1) }
    if (opponentType2) { efficiency *= PokemonMZ_BattleManager.typeEffectiveness(moveType, opponentType2) }

    debugLogging.criticalCoef = criticalCoef;
    debugLogging.stabFactor = stabFactor;
    debugLogging.efficiency = efficiency;

    let variance = 1.0
    if (!this._moveData.noVariance) {  // Moves such as hurting from confusion do not get variance
        variance = (Math.randomInt(39) + 217) / 255;
    }
    
    debugLogging.variance = variance;

    const damage = Math.floor(
        ((
            ((2 * level * criticalCoef)/5)
            * movePower * effectiveAttack / effectiveDefense
        ) /50 + 2)
        * stabFactor * efficiency * variance
    );

    debugLogging.damage = damage

    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.moveDamage > ":debugLogging})
    }

    if (this._moveData.target == "opponent") {
        return {"user":0, "opponent":damage, "efficiency":efficiency};
    } else if (this._moveData.target == "user") {
        return {"user":damage, "opponent":0, "efficiency":efficiency};
    }
};
PokemonMZ_Game_Action.prototype.isCounterable = function() {
    return this._moveData && PokemonMZ_BattleManager.typeInfo(this._moveData.type).counter;
};


// FROM HERE CALCULATE STATUS EFFECTS
PokemonMZ_Game_Action.prototype.calculateBurnEffect = function(userRemainingHp) {
    const mHp = this._user.mhp();
    this.addResultSteps(["animateUserEffect", this.userBattleSprite(), "burned"])
    this.addResultSteps(["waittext","hurtburn",this.side()]);
    let burnDamage = Math.floor(mHp / 16);
    if (burnDamage < 1) { burnDamage = 1; }
    if (burnDamage > mHp) { burnDamage = mHp; }

    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.calculateBurnEffect > ":{"mhp":mHp, "damage":burnDamage}})
    }

    this._resultSteps.push(["damageUser",burnDamage]);
    userRemainingHp -= burnDamage;
    if (userRemainingHp <= 0) {
        this._resultSteps.push(["faintPokemon","user",this._user._battleSprite]);
    }
    return userRemainingHp;
};
PokemonMZ_Game_Action.prototype.calculatePoisonEffect = function(userRemainingHp) {
    const mHp = this._user.mhp();
    this.addResultSteps(["animateUserEffect", this.userBattleSprite(), "poisoned"])
    this.addResultSteps(["waittext","hurtpoison",this.side()]);
    let poisonDamage = Math.floor(mHp / 16);
    if (this._user.isBadlyPoisoned()) {
        poisonDamage *= this._user.badPoisonCounter();
        this._user.increaseBadPoisonCounter();
    }

    if (poisonDamage < 1) { poisonDamage = 1; }
    if (poisonDamage > mHp) { poisonDamage = mHp; }

    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.calculatePoisonEffect > ":{"mhp":mHp, "damage":poisonDamage}})
    }

    this._resultSteps.push(["damageUser",poisonDamage]);
    userRemainingHp -= poisonDamage;
    if (userRemainingHp <= 0) {
        this._resultSteps.push(["faintPokemon","user",this._user._battleSprite]);
    }
    return userRemainingHp;
};
PokemonMZ_Game_Action.prototype.calculateSeedDamageEffect = function(userRemainingHp) {
    const mHp = this._user.mhp();
    this.addResultSteps(["animateUserEffect", this.userBattleSprite(), "seeded"])

    let seedDamage = Math.floor(mHp / 16);
    if (seedDamage < 1) { seedDamage = 1; }
    if (seedDamage > mHp) { seedDamage = mHp; }

    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.calculateSeedDamageEffect > ":{"mhp":mHp, "damage":seedDamage}})
    }

    this._resultSteps.push(["damageUser",seedDamage]);
    userRemainingHp -= seedDamage;
    return userRemainingHp;
};
PokemonMZ_Game_Action.prototype.calculateSeedHealEffect = function(opponentRemainingHp, userKo) {
    const mHp = this._opponent.mhp();
    let seedHeal = Math.floor(mHp / 16);
    if (seedHeal < 1) { seedHeal = 1; }
    if (seedHeal > mHp) { seedHeal = mHp; }

    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.calculateSeedHealEffect > ":{"mhp":mHp, "heal":seedHeal}})
    }

    this.addResultSteps(["animateUserEffect", this.opponentBattleSprite(), "seedHealed"])
    this.addResultSteps(["healOpponent",seedHeal]);
    this.addResultSteps(["waittext","hurtseed",this.side()]);

    if (userKo) {
        this._resultSteps.push(["faintPokemon","user",this._user._battleSprite]);
    }

    opponentRemainingHp += seedHeal;
    if (opponentRemainingHp < 0) { opponentRemainingHp = 0; }
    if (opponentRemainingHp > mHp) { opponentRemainingHp = mHp; }

    return opponentRemainingHp;
};

// FROM HERE CALCULATE MOVE EFFECTS
PokemonMZ_Game_Action.prototype.effect_burnTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually burn substitutes
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
        };
        return effectResults;
    }

    // Burning moves remove freeze
    if (this._opponent.isFrozen()) {
        this._resultSteps.push(["waittext","defrosted",this.oppositeSide()])
        this._resultSteps.push(["freezeHeal",this._opponent])   
    }

    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_burnTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber}
        })
    }
    if (randomNumber < effect.percentChance) {
        if (this._opponent.isBurnable()) {
            effectResults.success = true;
            this._resultSteps.push(["waittext","burned",this.oppositeSide()])
            this._resultSteps.push(["burnPokemon",this._opponent])
        } else {
            if (battleData.damageDealt == 0) {
                this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
            };
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_freezeTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually freeze substitutes
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
        };
        return effectResults;
    }

    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_freezeTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber}
        })
    }
    if (randomNumber < effect.percentChance) {
        if (this._opponent.isFreezable()) {
            effectResults.success = true;
            this._resultSteps.push(["waittext","frozen",this.oppositeSide()])
            this._resultSteps.push(["freezePokemon",this._opponent])
        } else {
            if (battleData.damageDealt == 0) {
                this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
            };
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_confuseTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually confuse substitutes
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["waittext","statusFailed",this.oppositeSide()]);
        };
        return effectResults;
    }


    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_confuseTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber}
        })
    }
    if (randomNumber < effect.percentChance) {
        if (this._opponent.isConfusable()) {
            effectResults.success = true;
            this._resultSteps.push(["waittext","confused",this.oppositeSide()])
            this._resultSteps.push(["confusePokemon",this._opponent])
        } else {
            if (battleData.damageDealt == 0) {
                this._resultSteps.push(["waittext","statusFailed",this.oppositeSide()]);
            };
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_flinchTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually flinch substitutes
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        return effectResults;
    }


    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_flinchTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber}
        })
    }
    if (randomNumber < effect.percentChance) {
        if (this._opponent.isFlinchable()) {
            effectResults.success = true;
            this._resultSteps.push(["flinchPokemon",this._opponent])
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_paralyzeTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually paralyze substitutes
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
        };
        return effectResults;
    }


    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_paralyzeTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber}
        })
    }
    if (randomNumber < effect.percentChance) {
        if (this._opponent.isParalyzable()) {
            effectResults.success = true;
            this._resultSteps.push(["waittext","paralyzed",this.oppositeSide()])
            this._resultSteps.push(["paralyzePokemon",this._opponent])
        } else {
            if (battleData.damageDealt == 0) {
                this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
            };
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_poisonTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually poison substitutes
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
        };
        return effectResults;
    }


    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_poisonTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber}
        })
    }
    if (randomNumber < effect.percentChance) {
        if (this._opponent.isPoisonable()) {
            effectResults.success = true;
            this._resultSteps.push(["waittext","poisoned",this.oppositeSide()])
            this._resultSteps.push(["poisonPokemon",this._opponent])
        } else {
            if (battleData.damageDealt == 0) {
                this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
            };
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_badPoisonTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually poison substitutes
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
        };
        return effectResults;
    }


    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_badPoisonTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber}
        })
    }
    if (randomNumber < effect.percentChance) {
        if (this._opponent.isPoisonable()) {
            effectResults.success = true;
            this._resultSteps.push(["waittext","badlyPoisoned",this.oppositeSide()])
            this._resultSteps.push(["badPoisonPokemon",this._opponent])
        } else {
            if (battleData.damageDealt == 0) {
                this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
            };
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_seedTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually seed substitutes
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        this._resultSteps.push(["waittext","evaded",this.oppositeSide()]);
        return effectResults;
    }

    if (this._opponent.isSeedable()) {
        effectResults.success = true;
        this._resultSteps.push(["waittext","seeded",this.oppositeSide()]);
        this._resultSteps.push(["seedPokemon",this._opponent]);
    } else {
        this._resultSteps.push(["waittext","evaded",this.oppositeSide()]);
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_sleepTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually put substitutes to sleep
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            if (this._opponent.isAsleep()) {
                this._resultSteps.push(["waittext","alreadySleeping",this.oppositeSide()]);
            } else {
                this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
            }
        }
        return effectResults;
    }


    if (this._opponent.isSleepable()) {
        effectResults.success = true;
        this._resultSteps.push(["waittext","sleep",this.oppositeSide()]);
        this._resultSteps.push(["sleepPokemon",this._opponent]);
    } else {
        if (battleData.damageDealt == 0) {
            if (this._opponent.isAsleep()) {
                this._resultSteps.push(["waittext","alreadySleeping",this.oppositeSide()]);
            } else {
                this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
            }
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_patkUpUser = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) {
        // No effect if target will faint
        return effectResults;
    }
    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_effect_patkUpUser > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber, "stageBefore":this._user._stageModifiers.pdef}
        })
    }
    if (randomNumber < effect.percentChance) {
        const initialStage = this._user._stageModifiers.patk
        if (initialStage < 6) {
            this._user._stageModifiers.patk += effect.stage;
            if (this._user._stageModifiers.patk > 6) { this._user._stageModifiers.patk = 6; }
            effectResults.success = true;
            const roseStages = this._user._stageModifiers.patk - initialStage;
            switch (roseStages) {
            case 1:
                this._resultSteps.push(["autotext","attackRose",this.side()]);
                break;
            case 2:
                this._resultSteps.push(["autotext","attackRosePlus",this.side()]);
                break;
            }
        } else {
            if (battleData.damageDealt == 0) {
                // Message nothing if no damage dealt, else simply nothing happens
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_pdefUpUser = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) {
        // No effect if target will faint
        return effectResults;
    }
    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_effect_pdefUpUser > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber, "stageBefore":this._user._stageModifiers.pdef}
        })
    }
    if (randomNumber < effect.percentChance) {
        const initialStage = this._user._stageModifiers.pdef
        if (initialStage < 6) {
            this._user._stageModifiers.pdef += effect.stage;
            if (this._user._stageModifiers.pdef > 6) { this._user._stageModifiers.pdef = 6; }
            effectResults.success = true;
            const roseStages = this._user._stageModifiers.pdef - initialStage;
            switch (roseStages) {
            case 1:
                this._resultSteps.push(["autotext","defenseRose",this.side()]);
                break;
            case 2:
                this._resultSteps.push(["autotext","defenseRosePlus",this.side()]);
                break;
            }
        } else {
            if (battleData.damageDealt == 0) {
                // Message nothing if no damage dealt, else simply nothing happens
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_spcUpUser = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) {
        // No effect if target will faint
        return effectResults;
    }
    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_spcUpUser > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber, "stageBefore":this._user._stageModifiers.satk}
        })
    }
    if (randomNumber < effect.percentChance) {
        const initialStage = this._user._stageModifiers.satk
        if (initialStage < 6) {
            this._user._stageModifiers.satk += effect.stage;
            if (this._user._stageModifiers.satk > 6) { this._user._stageModifiers.satk = 6; }
            effectResults.success = true;
            const roseStages = this._user._stageModifiers.satk - initialStage;
            switch (roseStages) {
            case 1:
                this._resultSteps.push(["autotext","specialRose",this.side()]);
                break;
            case 2:
                this._resultSteps.push(["autotext","specialRosePlus",this.side()]);
                break;
            }
        } else {
            if (battleData.damageDealt == 0) {
                // Message nothing if no damage dealt, else simply nothing happens
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_spdUpUser = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) {
        // No effect if target will faint
        return effectResults;
    }
    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_effect_spdUpUser > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber, "stageBefore":this._user._stageModifiers.pdef}
        })
    }
    if (randomNumber < effect.percentChance) {
        const initialStage = this._user._stageModifiers.spd
        if (initialStage < 6) {
            this._user._stageModifiers.spd += effect.stage;
            if (this._user._stageModifiers.spd > 6) { this._user._stageModifiers.spd = 6; }
            effectResults.success = true;
            const roseStages = this._user._stageModifiers.spd - initialStage;
            switch (roseStages) {
            case 1:
                this._resultSteps.push(["autotext","speedRose",this.side()]);
                break;
            case 2:
                this._resultSteps.push(["autotext","speedRosePlus",this.side()]);
                break;
            }
        } else {
            if (battleData.damageDealt == 0) {
                // Message nothing if no damage dealt, else simply nothing happens
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_evaUpUser = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) {
        // No effect if target will faint
        return effectResults;
    }
    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_evaUpUser > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber, "stageBefore":this._user._stageModifiers.eva}
        })
    }
    if (randomNumber < effect.percentChance) {
        if (this._user._stageModifiers.eva < 6) {
            this._user._stageModifiers.eva += effect.stage;
            if (this._user._stageModifiers.eva > 6) { this._user._stageModifiers.eva = 6; }
            effectResults.success = true;
            this._resultSteps.push(["autotext","evasionRose",this.side()])
        } else {
            if (battleData.damageDealt == 0) {
                // Message nothing if no damage dealt, else simply nothing happens
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_mistUser = function(battleData, effect, effectResults) {
    if (this._user.canGetGuardSpec()) {
        effectResults.success = true;
        this._resultSteps.push(["waittext","shroudedMist",this.side()])
        this._resultSteps.push(["mistPokemon",this._user])
    } else {
        this._resultSteps.push(["waittext","statusFailed",this.side()]);
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_accDownTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) {
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually lower substitutes stats
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["autotext","statusNothing",this.side()])
        }
        return effectResults;
    }

    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_accDownTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber, "stageBefore":this._opponent._stageModifiers.acc}
        })
    }

    // Zero damage move won't work if the target is under guard spec/mist
    if (battleData.damageDealt == 0 && this._opponent.hasGuardSpec()) {
        this._resultSteps.push(["autotext","statusNothing",this.side()])
        return effectResults;
    }

    // In generation I, status has 25% of not happening if user is enemy
    // Since pure status moves already passed that check, only applies to other move types
    const additionalFailure = (this.additionalFailure() && this._moveData.category != "status") ? Math.random() < 0.25 : false;

    if (randomNumber < effect.percentChance && !additionalFailure) {
        if (this._opponent._stageModifiers.acc > -6) {
            this._opponent._stageModifiers.acc -= effect.stage;
            if (this._opponent._stageModifiers.acc < -6) { this._opponent._stageModifiers.acc = -6; }
            effectResults.success = true;
            this._resultSteps.push(["autotext","accuracyFell",this.oppositeSide()])
        } else {
            if (battleData.damageDealt == 0) {
                // Message nothing if no damage dealt, else simply nothing happens
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_patkDownTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) {
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually lower substitutes stats
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["autotext","statusNothing",this.side()])
        }
        return effectResults;
    }

    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_patkDownTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber, "stageBefore":this._opponent._stageModifiers.patk}
        })
    }

    // Zero damage move won't work if the target is under guard spec/mist
    if (battleData.damageDealt == 0 && this._opponent.hasGuardSpec()) {
        this._resultSteps.push(["autotext","statusNothing",this.side()])
        return effectResults;
    }

    // In generation I, status has 25% of not happening if user is enemy
    // Since pure status moves already passed that check, only applies to other move types
    const additionalFailure = (this.additionalFailure() && this._moveData.category != "status") ? Math.random() < 0.25 : false;

    if (randomNumber < effect.percentChance && !additionalFailure) {
        if (this._opponent._stageModifiers.patk > -6) {
            this._opponent._stageModifiers.patk -= effect.stage;
            if (this._opponent._stageModifiers.patk < -6) { this._opponent._stageModifiers.patk = -6; }
            effectResults.success = true;
            this._resultSteps.push(["autotext","attackFell",this.oppositeSide()])
        } else {
            if (battleData.damageDealt == 0) {
                // Message nothing if no damage dealt, else simply nothing happens
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_pdefDownTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) {
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually lower substitutes stats
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["autotext","statusNothing",this.side()])
        }
        return effectResults;
    }

    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_pdefDownTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber}
        })
    }

    // Zero damage move won't work if the target is under guard spec/mist
    if (battleData.damageDealt == 0 && this._opponent.hasGuardSpec()) {
        this._resultSteps.push(["autotext","statusNothing",this.side()])
        return effectResults;
    }

    // In generation I, status has 25% of not happening if user is enemy
    // Since pure status moves already passed that check, only applies to other move types
    const additionalFailure = (this.additionalFailure() && this._moveData.category != "status") ? Math.random() < 0.25 : false;

    if (randomNumber < effect.percentChance && !additionalFailure) {
        const initialStage = this._opponent._stageModifiers.pdef
        if (initialStage > -6) {
            this._opponent._stageModifiers.pdef -= effect.stage;
            if (this._opponent._stageModifiers.pdef < -6) { this._opponent._stageModifiers.pdef = -6; }
            effectResults.success = true;
            const droppedStages = initialStage - this._opponent._stageModifiers.pdef;
            switch (droppedStages) {
            case 1:
                this._resultSteps.push(["autotext","defenseFell",this.oppositeSide()]);
                break;
            case 2:
                this._resultSteps.push(["autotext","defenseFellPlus",this.oppositeSide()]);
                break;
            }
        } else {
            if (battleData.damageDealt == 0) {
                // Message nothing if no damage dealt, else simply nothing happens
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_spcDownTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) {
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually lower substitutes stats
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["autotext","statusNothing",this.side()])
        }
        return effectResults;
    }

    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_spcDownTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber, "stageBefore":this._opponent._stageModifiers.satk}
        })
    }

    // Zero damage move won't work if the target is under guard spec/mist
    if (battleData.damageDealt == 0 && this._opponent.hasGuardSpec()) {
        this._resultSteps.push(["autotext","statusNothing",this.side()])
        return effectResults;
    }

    // In generation I, status has 25% of not happening if user is enemy
    // Since pure status moves already passed that check, only applies to other move types
    const additionalFailure = (this.additionalFailure() && this._moveData.category != "status") ? Math.random() < 0.25 : false;

    if (randomNumber < effect.percentChance && !additionalFailure) {
        if (this._opponent._stageModifiers.satk > -6) {
            this._opponent._stageModifiers.satk -= effect.stage;
            if (this._opponent._stageModifiers.satk < -6) { this._opponent._stageModifiers.satk = -6; }
            effectResults.success = true;
            this._resultSteps.push(["autotext","specialFell",this.oppositeSide()])
        } else {
            if (battleData.damageDealt == 0) {
                // Message nothing if no damage dealt, else simply nothing happens
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_spdDownTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) {
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually lower substitutes stats
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["autotext","statusNothing",this.side()])
        }
        return effectResults;
    }

    const randomNumber = Math.randomInt(100)
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_spdDownTarget > ":{
            "chance":effect.percentChance, "randomNumber":randomNumber, "stageBefore":this._opponent._stageModifiers.spd}
        })
    }

    // Zero damage move won't work if the target is under guard spec/mist
    if (battleData.damageDealt == 0 && this._opponent.hasGuardSpec()) {
        this._resultSteps.push(["autotext","statusNothing",this.side()])
        return effectResults;
    }

    // In generation I, status has 25% of not happening if user is enemy
    // Since pure status moves already passed that check, only applies to other move types
    const additionalFailure = (this.additionalFailure() && this._moveData.category != "status") ? Math.random() < 0.25 : false;

    if (randomNumber < effect.percentChance && !additionalFailure) {
        if (this._opponent._stageModifiers.spd > -6) {
            this._opponent._stageModifiers.spd -= effect.stage;
            if (this._opponent._stageModifiers.spd < -6) { this._opponent._stageModifiers.spd = -6; }
            effectResults.success = true;
            this._resultSteps.push(["autotext","speedFell",this.oppositeSide()])
        } else {
            if (battleData.damageDealt == 0) {
                // Message nothing if no damage dealt, else simply nothing happens
                this._resultSteps.push(["autotext","statusNothing",this.side()])
            }
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_recoilPercent = function(battleData, effect, effectResults) {
    const opponentHp = this.opponent().hp();
    let trueDamageDealt = battleData.damageDealt;
    if (trueDamageDealt > opponentHp) {
        trueDamageDealt = opponentHp;
    }

    const damageDealt = Math.floor(trueDamageDealt * effect.value/100);
    if (damageDealt > 0) {
        if (PokemonMZ.debugLog) {
            console.log({"PokemonMZ_Game_Action.effect_recoilPercent > ":{
                "originalDamage":battleData.damageDealt, "effect":effect.value, "recoilDamage":damageDealt}
            })
        }
        effectResults.success = true;
        this._resultSteps.push(["autotext","hitRecoil",this.side()])
        this._resultSteps.push(["damageUser",damageDealt]);
    }
    effectResults.userDamage = damageDealt;
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_healUserPercentHp = function(battleData, effect, effectResults) {
    const currentHp = this._user.hp();
    const maxHp = this._user.mhp();

    if (currentHp < maxHp) {
        effectResults.success = true;
        let maxRegainedHp = maxHp * effect.value/100;
        let unboundedNewHp = currentHp + maxRegainedHp;

        if (unboundedNewHp <= maxHp) {
            this._resultSteps.push(["healUser", maxRegainedHp]);
        } else {
            this._resultSteps.push(["healUser", maxHp - currentHp]);
        }
        this._resultSteps.push(["waittext","regainedHealth",this.side()])
    } else {
        this._resultSteps.push(["waittext","statusFailed",this.side()]);
    }

    return effectResults;
};

PokemonMZ_Game_Action.prototype.effect_faintUser = function(battleData, effect, effectResults) {
    const damageDealt = this.user().hp();
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_faintUser > ":{"damage":damageDealt}})
    }
    effectResults.success = true;
    this._resultSteps.push(["damageUser",damageDealt]);
    effectResults.userDamage = damageDealt;
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_forceSwitchOut = function(battleData, effect, effectResults) {
    const side = this.side();

    // Cannot usually force switch out substitutes
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        effectResults.success = false;
        this._resultSteps.push(["waittext","unaffected",this.oppositeSide()]);
        return effectResults;
    }

    if ($PokemonMZ_gameBattle.isWildBattle()) {
        const levelUser = this._user.level();
        const levelTarget = this._opponent.level();
        
        let failureChance = 0.0;
        if (levelUser < levelTarget) {
            failureChance = (levelTarget / 4)/(levelTarget + levelUser + 1);
        }

        if (Math.random() < failureChance) {
            effectResults.success = false;
            this._resultSteps.push(["waittext","noAffect",this.oppositeSide()]);
        } else {
            effectResults.success = true;
            this._resultSteps.push(["blowTargetAway",this.oppositeSide()]);
            this._resultSteps.push(["waittext","blownAway",this.oppositeSide(), effect.message]);
            if (side == "player") {
                this._resultSteps.push(["pickupMoneyThenEndBattle"]);
            } else {
                this._resultSteps.push(["endBattle"]);
            }
        }
    } else {
        // No force switch out in trainer battles in generation I
        effectResults.success = false;
        this._resultSteps.push(["waittext","unaffected",this.oppositeSide()]);

    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_focusEnergy = function(battleData, effect, effectResults) {
    
    if (this._user.hasFocusEnergy()) {
        effectResults.success = false;
        this._resultSteps.push(["waittext","statusFailed",this.side()]);
    } else {
        effectResults.success = true;
        this._user.focusEnergy();
        this._resultSteps.push(["waittext","gettingPumped",this.side()]);
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_bindTarget = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually bind substitutes
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        return effectResults;
    }

    if (this._opponent.isBound()) {
        effectResults.success = true;
        this._resultSteps.push(["keepBindingPokemon",this._opponent])
    } else {
        if (this._opponent.isBoundable()) {
            effectResults.success = true;
            this._resultSteps.push(["bindPokemon",this._opponent, effect.min, effect.max, effect.percentChances])
        }
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_disableTargetMove = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }

    // Cannot usually disable substitutes
    if (this._opponent.hasSubstitute() && !effect.bypassSubstitute) {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["waittext","statusFailed",this.oppositeSide()]);
        };
        return effectResults;
    }

    if (this._opponent.canBeDisabled()) {
        let moveIndex = 0;
        if (effect.select == "random") {
            moveIndex = this._opponent.selectDisableRandomMove();
        }
        const duration = Math.randomInt(effect.maxTurn - effect.minTurn + 1) + effect.minTurn;
        effectResults.success = true;
        this._resultSteps.push(["waittext","disabled",this.oppositeSide(), this._opponent.moveNameFromIndex(moveIndex)])
        this._resultSteps.push(["disableMove",this._opponent, moveIndex, duration])
    } else {
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["waittext","statusFailed",this.oppositeSide()]);
        };
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_mimicTargetMove = function(battleData, effect, effectResults) {
    if (this._opponent.hp() - battleData.damageDealt <= 0) { 
        // No effect if target will faint
        return effectResults;
    }
    let moveIndex = 0;
    moveIndex = this._opponent.selectMimicRandomMove(this._user.moves());

    if (moveIndex > -1) {
        effectResults.success = true;
        this._resultSteps.push(["waittext","mimicMove",this.side(), this._opponent.moveNameFromIndex(moveIndex)])
        this._resultSteps.push(["mimicMove",this._user, this._opponent, moveIndex])
    } else {
        // No valid new move found
        if (battleData.damageDealt == 0) {
            this._resultSteps.push(["waittext","statusFailed",this.oppositeSide()]);
        };
    }

    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_splash = function(battleData, effect, effectResults) {
    effectResults.success = true;
    this._resultSteps.push(["waittext","splashNoEffect",this.oppositeSide()]);
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_drainTargetHp = function(battleData, effect, effectResults) {
    let damageDealt = Math.floor(battleData.damageDealt * effect.percentDamageDrain/100);
    if (battleData.damageDealt > 0) {
        if (damageDealt < 1) { damageDealt = 1; }
        if (PokemonMZ.debugLog) {
            console.log({"PokemonMZ_Game_Action.effect_drainTargetHp > ":{
                "originalDamage":battleData.damageDealt, "effect":effect.percentDamageDrain, "drainDamage":damageDealt}
            })
        }
        effectResults.success = true;
        this._resultSteps.push(["healUser",damageDealt]);
        this._resultSteps.push(["waittext", effect.text,this.oppositeSide()])
    }
    effectResults.userDamage = damageDealt;
    effectResults.userHeal = damageDealt;
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_teleport = function(battleData, effect, effectResults) {
    if ($PokemonMZ_gameBattle.isWildBattle()) {
        const levelUser = this._user.level();
        const levelOpponent = this._opponent.level();
        
        let failureChance = 0.0;
        if (levelUser < levelOpponent) {
            failureChance = (levelOpponent / 4)/(levelOpponent + levelUser + 1);
        }
        if (Math.random() < failureChance) {
            effectResults.success = false;
            this._resultSteps.push(["waittext","statusFailed",this.side()]);
        } else {
            effectResults.success = true;
            $PokemonMZ_gameBattle.clearMoneyDropped();
            this._resultSteps.push(["waittext","ranAway",this.side()]);
            this._resultSteps.push(["endBattle"]); // Generation I no money pickup
        }
    } else {
        // Teleport ineffective in trainer battles in generation I
        effectResults.success = false;
        this._resultSteps.push(["waittext","statusFailed",this.side()]);
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_berserkUser = function(battleData, effect, effectResults) {
    if (!this._user.isBerserk()) {
        if (this._user.isBerserkable()) {
            effectResults.success = true;
            this._resultSteps.push(["berserkPokemon",this._user, effect.min, effect.max])
        };
    } else {
        effectResults.success = true;
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_rageUser = function(battleData, effect, effectResults) {
    if (!this._user.isRaging()) {
        if (this._user.isRageable()) {
            effectResults.success = true;
            this._resultSteps.push(["ragePokemon",this._user])
        };
    } else {
        effectResults.success = true;
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_minimizeUser = function(battleData, effect, effectResults) {
    if (!this._user.isMinimized()) {
        if (this._user.isMinimizeable()) {
            effectResults.success = true;
            this._resultSteps.push(["minimizePokemon",this._user])
        };
    } else {
        effectResults.success = true;
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_dig = function(battleData, effect, effectResults) {
    if (!this._user.isDigging()) {
        effectResults.success = true;
        this._resultSteps.push(["startDigging",this._user])
    } else {
        effectResults.success = true;
        this._resultSteps.push(["endDigging",this._user])
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_fly = function(battleData, effect, effectResults) {
    if (!this._user.isFlying()) {
        effectResults.success = true;
        this._resultSteps.push(["startFlying",this._user])
    } else {
        effectResults.success = true;
        this._resultSteps.push(["endFlying",this._user])
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_skullBash = function(battleData, effect, effectResults) {
    if (!this._user.isLoweringHead()) {
        effectResults.success = true;
        this._resultSteps.push(["startSkullBash",this._user])
    } else {
        effectResults.success = true;
        this._resultSteps.push(["endSkullBash",this._user])
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_skyAttack = function(battleData, effect, effectResults) {
    if (!this._user.isGlowing()) {
        effectResults.success = true;
        this._resultSteps.push(["startSkyAttack",this._user])
    } else {
        effectResults.success = true;
        this._resultSteps.push(["endSkyAttack",this._user])
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_solarBeam = function(battleData, effect, effectResults) {
    if (!this._user.isTakingSunlight()) {
        effectResults.success = true;
        this._resultSteps.push(["startSolarBeam",this._user])
    } else {
        effectResults.success = true;
        this._resultSteps.push(["endSolarBeam",this._user])
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_razorWind = function(battleData, effect, effectResults) {
    if (!this._user.isMakingWhirlwind()) {
        effectResults.success = true;
        this._resultSteps.push(["startRazorWind",this._user])
    } else {
        effectResults.success = true;
        this._resultSteps.push(["endRazorWind",this._user])
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_moneyDrop = function(battleData, effect, effectResults) {
    // Depending on generation, the money dropped differs
    if (PokemonMZ.pokemonMechanicsGeneration == 1) {
        $PokemonMZ_gameBattle.addMoneyDropped(2*this._user.level());
    }
    this._resultSteps.push(["autotext","coinsScatter",this.side()]);
    effectResults.success = true;
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_rest = function(battleData, effect, effectResults) {
    const currentHp = this._user.hp();
    const maxHp = this._user.mhp();

    if (currentHp < maxHp) {
        effectResults.success = true;

        // Remove status for no status damage calculation
        this._userStatusRemoved.push("burn"); 
        this._userStatusRemoved.push("poison");
        
        this._resultSteps.push(["autotext","startedSleeping",this.side()])
        this._resultSteps.push(["burnHeal",this._user]);
        this._resultSteps.push(["freezeHeal",this._user]);
        this._resultSteps.push(["paralyzeHeal",this._user]);
        this._resultSteps.push(["poisonHeal",this._user]);
        this._resultSteps.push(["sleepPokemonTurns",this._user, 1])
        this._resultSteps.push(["healUser", maxHp - currentHp]);
        this._resultSteps.push(["waittext","regainedHealth",this.side()])
    } else {
        this._resultSteps.push(["waittext","statusFailed",this.side()]);
    }

    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_lightScreen = function(battleData, effect, effectResults) {
    if (!this._user.hasLightScreen()) {
        effectResults.success = true;
        this._resultSteps.push(["giveLightScreen",this._user])
        this._resultSteps.push(["waittext","protectedSpecial",this.side()]);
    } else {
        this._resultSteps.push(["waittext","statusFailed",this.side()]);
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_reflect = function(battleData, effect, effectResults) {
    if (!this._user.hasReflect()) {
        effectResults.success = true;
        this._resultSteps.push(["giveReflect",this._user])
        this._resultSteps.push(["waittext","gainedArmor",this.side()]);
    } else {
        this._resultSteps.push(["waittext","statusFailed",this.side()]);
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_rechargeUser = function(battleData, effect, effectResults) {
    if (!this._user.isRecharging()) {
        effectResults.success = true;
        this._resultSteps.push(["startRechargingUser",this._user])
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_convertType = function(battleData, effect, effectResults) {
    effectResults.success = true;
    this._resultSteps.push(["convertPokemon",this._user, this._opponent])
    this._resultSteps.push(["waittext", "converted", this.oppositeSide()])
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_transform = function(battleData, effect, effectResults) {
    if (!this._opponent.isTransformed()) {
        effectResults.success = true;
        this._resultSteps.push(["transformPokemon",this._user, this._opponent])
        this._resultSteps.push(["waittext", "transformed", this.side(), $dataEnemies[this._opponent._enemyId].name])
    } else {
        // Cannot transform to transformed opponent
        this._resultSteps.push(["waittext","statusFailed",this.side()]);
    }
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_substitute = function(battleData, effect, effectResults) {
    const substituteRequiredHp = Math.floor(this._user.mhp() * 0.25);

    if (this._user.hasSubstitute()) {
        this._resultSteps.push(["waittext", "hasSubstitute", this.side()]);
        return effectResults;
    }

    if (this._user.hp() <= substituteRequiredHp) {
        this._resultSteps.push(["waittext", "tooWeakSubstitute", this.side()]);
        return effectResults;
    }
    
    effectResults.success = true;
    this._resultSteps.push(["createSubstitute",this._user])
    this._resultSteps.push(["damageUser",substituteRequiredHp]);
    this._resultSteps.push(["waittext", "createdSubstitute", this.side()])
    return effectResults;
};
PokemonMZ_Game_Action.prototype.effect_fixedCrashDamage = function(battleData, effect, effectResults) {
    const damageDealt = effect.value;
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_fixedCrashDamage > ":{"damage":damageDealt}})
    }
    if (battleData.missed) {
        effectResults.success = true;
        this._resultSteps.push(["damageUser",damageDealt]);
        this._resultSteps.push(["autotext","crashed",this.side()])
        effectResults.userDamage = damageDealt;
    }
    return effectResults;
};

PokemonMZ_Game_Action.prototype.effect_resetAllStatsModifiers = function(battleData, effect, effectResults) {
    if (PokemonMZ.debugLog) {
        console.log({"PokemonMZ_Game_Action.effect_fixedCrashDamage > ":{"damage":damageDealt}})
    }
    effectResults.success = true;
    this._resultSteps.push(["resetStats",this._user])
    this._resultSteps.push(["resetStats",this._opponent])
    this._resultSteps.push(["waittext","statsEliminated",this.side()])
    return effectResults;
};

//-----------------------------------------------------------------------------
// Effect registrations (Phase 1)
// Validate mirrors DataManager.verifyMoveEffect; apply wraps existing effect_*.
//-----------------------------------------------------------------------------

(function() {
    const mandatoryType = ["type"];
    const optionalCommon = ["except", "bypassSubstitute"];

    const verifyProps = function(effect, prefix, mandatory, optional) {
        DataManager.verifyProperties(effect, prefix, mandatory, optional);
    };

    const applyOpponentExcept = function(methodName) {
        return function(action, battleData, effect, effectResults) {
            if (!action.isMoveEffectExcepted(effect, action._opponent)) {
                return action[methodName](battleData, effect, effectResults);
            }
            return effectResults;
        };
    };

    const applyUserExcept = function(methodName) {
        return function(action, battleData, effect, effectResults) {
            if (!action.isMoveEffectExcepted(effect, action._user)) {
                return action[methodName](battleData, effect, effectResults);
            }
            return effectResults;
        };
    };

    const applyDirect = function(methodName) {
        return function(action, battleData, effect, effectResults) {
            return action[methodName](battleData, effect, effectResults);
        };
    };

    const statusChanceTypes = [
        "burnTarget", "freezeTarget", "paralyzeTarget", "sleepTarget",
        "confuseTarget", "flinchTarget", "seedTarget", "badPoisonTarget"
    ];
    for (const type of statusChanceTypes) {
        PokemonMZ_EffectRegistry.register(type, {
            tags: ["statusInflict"],
            validate: function(effect, prefix) {
                verifyProps(
                    effect,
                    prefix,
                    mandatoryType.concat(["percentChance"]),
                    optionalCommon
                );
            },
            apply: applyOpponentExcept("effect_" + type)
        });
    }

    PokemonMZ_EffectRegistry.register("poisonTarget", {
        tags: ["statusInflict"],
        validate: function(effect, prefix) {
            verifyProps(
                effect,
                prefix,
                mandatoryType.concat(["percentChance"]),
                optionalCommon.concat(["multiHitEffect"])
            );
            if (effect.multiHitEffect) {
                if (!["all", "last"].includes(effect.multiHitEffect)) {
                    console.error(prefix + "Unknown Multi Hit Effect: " + effect.multiHitEffect);
                }
            }
        },
        apply: function(action, battleData, effect, effectResults) {
            // In case of several hits, check if the move data allow "all" for poison checks, or only "last"
            let passMultiHitCheck = true;
            if (action._moveHits > 1 && action._moveRemainingHits > 1) {
                passMultiHitCheck = effect.multiHitEffect == "all";
            } else if (action._moveHits > 1 && action._moveRemainingHits == 1) {
                passMultiHitCheck = effect.multiHitEffect == "last";
            } else if (action._moveHits > 1) {
                passMultiHitCheck = false;
            }
            if (!action.isMoveEffectExcepted(effect, action._opponent) && passMultiHitCheck) {
                return action.effect_poisonTarget(battleData, effect, effectResults);
            }
            return effectResults;
        }
    });

    PokemonMZ_EffectRegistry.register("bindTarget", {
        tags: ["bind"],
        validate: function(effect, prefix) {
            verifyProps(
                effect,
                prefix,
                mandatoryType.concat(["min", "max", "percentChances"]),
                optionalCommon
            );
        },
        apply: applyDirect("effect_bindTarget")
    });

    PokemonMZ_EffectRegistry.register("disableTargetMove", {
        validate: function(effect, prefix) {
            verifyProps(
                effect,
                prefix,
                mandatoryType.concat(["minTurn", "maxTurn", "select"]),
                optionalCommon
            );
            if (effect.select) {
                if (!["random"].includes(effect.select)) {
                    console.error(prefix + "Unknown Disable Target Move Select: " + effect.select);
                }
            }
        },
        apply: applyDirect("effect_disableTargetMove")
    });

    PokemonMZ_EffectRegistry.register("drainTargetHp", {
        validate: function(effect, prefix) {
            verifyProps(
                effect,
                prefix,
                mandatoryType.concat(["percentDamageDrain", "text"]),
                optionalCommon
            );
        },
        apply: applyDirect("effect_drainTargetHp")
    });

    PokemonMZ_EffectRegistry.register("recoilPercent", {
        validate: function(effect, prefix) {
            verifyProps(
                effect,
                prefix,
                mandatoryType.concat(["value"]),
                optionalCommon
            );
        },
        apply: applyUserExcept("effect_recoilPercent")
    });

    PokemonMZ_EffectRegistry.register("healUserPercentHp", {
        validate: function(effect, prefix) {
            verifyProps(
                effect,
                prefix,
                mandatoryType.concat(["value"]),
                optionalCommon
            );
        },
        apply: applyUserExcept("effect_healUserPercentHp")
    });

    PokemonMZ_EffectRegistry.register("berserk", {
        tags: ["berserk"],
        validate: function(effect, prefix) {
            verifyProps(
                effect,
                prefix,
                mandatoryType.concat(["min", "max"]),
                optionalCommon
            );
        },
        apply: applyDirect("effect_berserkUser")
    });

    PokemonMZ_EffectRegistry.register("fixedCrashDamage", {
        validate: function(effect, prefix) {
            verifyProps(
                effect,
                prefix,
                mandatoryType.concat(["value"]),
                optionalCommon
            );
        },
        apply: applyUserExcept("effect_fixedCrashDamage")
    });

    const twoTurnTypes = ["dig", "fly", "skullBash", "skyAttack", "razorWind", "solarBeam"];
    for (const type of twoTurnTypes) {
        PokemonMZ_EffectRegistry.register(type, {
            tags: ["twoTurn"],
            validate: function(effect, prefix) {
                verifyProps(
                    effect,
                    prefix,
                    mandatoryType,
                    optionalCommon.concat(["animationTurn1"])
                );
            },
            apply: applyDirect("effect_" + type)
        });
    }

    const stageTypes = [
        "patkUpUser", "pdefUpUser", "spcUpUser", "spdUpUser", "evaUpUser",
        "patkDownTarget", "pdefDownTarget", "spcDownTarget", "spdDownTarget", "accDownTarget"
    ];
    const stageUserTypes = ["patkUpUser", "pdefUpUser", "spcUpUser", "spdUpUser", "evaUpUser"];
    for (const type of stageTypes) {
        const onUser = stageUserTypes.includes(type);
        PokemonMZ_EffectRegistry.register(type, {
            tags: ["stageModifier"],
            validate: function(effect, prefix) {
                verifyProps(
                    effect,
                    prefix,
                    mandatoryType.concat(["stage", "percentChance"]),
                    optionalCommon
                );
            },
            apply: onUser
                ? applyUserExcept("effect_" + type)
                : applyOpponentExcept("effect_" + type)
        });
    }

    PokemonMZ_EffectRegistry.register("forceSwitchOut", {
        validate: function(effect, prefix) {
            verifyProps(
                effect,
                prefix,
                mandatoryType.concat(["message"]),
                optionalCommon
            );
        },
        apply: applyDirect("effect_forceSwitchOut")
    });

    // Simple on-hit effects with no extra required params beyond type
    const simpleApply = {
        focusEnergy: "effect_focusEnergy",
        minimizeUser: "effect_minimizeUser",
        rage: "effect_rageUser",
        splash: "effect_splash",
        teleport: "effect_teleport",
        faintUser: "effect_faintUser",
        moneyDrop: "effect_moneyDrop",
        rest: "effect_rest",
        lightScreen: "effect_lightScreen",
        reflect: "effect_reflect",
        rechargeUser: "effect_rechargeUser",
        convertType: "effect_convertType",
        substitute: "effect_substitute",
        resetAllStatsModifiers: "effect_resetAllStatsModifiers",
        mistUser: "effect_mistUser",
        mimicTargetMove: "effect_mimicTargetMove",
        transform: "effect_transform"
    };

    for (const type of Object.keys(simpleApply)) {
        const methodName = simpleApply[type];
        let applyFn;
        if (type === "faintUser" || type === "mistUser") {
            applyFn = applyUserExcept(methodName);
        } else {
            applyFn = applyDirect(methodName);
        }
        PokemonMZ_EffectRegistry.register(type, {
            validate: function(effect, prefix) {
                verifyProps(effect, prefix, mandatoryType, optionalCommon);
            },
            apply: applyFn
        });
    }

    PokemonMZ_EffectRegistry.register("bide", {
        timing: "meta",
        tags: ["meta", "bide"],
        validate: function(effect, prefix) {
            verifyProps(
                effect,
                prefix,
                mandatoryType.concat("unleashAnimationId"),
                optionalCommon
            );
            if (effect.unleashAnimationId) {
                if (!DataManager.declared.animations.includes(effect.unleashAnimationId)) {
                    console.error(prefix + "Unknown AnimationHit id: " + effect.unleashAnimationId);
                }
            }
        },
        apply: null
    });

    PokemonMZ_EffectRegistry.register("multiHit", {
        timing: "meta",
        tags: ["meta", "multiHit"],
        validate: function(effect, prefix) {
            verifyProps(
                effect,
                prefix,
                mandatoryType.concat(["min", "max", "percentChances"]),
                optionalCommon
            );
        },
        apply: null
    });

    const metaSimple = [
        "highCritical", "oneHitKO", "metronome", "mirrorMove", "counter"
    ];
    for (const type of metaSimple) {
        PokemonMZ_EffectRegistry.register(type, {
            timing: "meta",
            tags: ["meta", type],
            validate: function(effect, prefix) {
                verifyProps(effect, prefix, mandatoryType, optionalCommon);
            },
            apply: null
        });
    }
})();