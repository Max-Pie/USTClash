/**
 * This file is the definition of all kinds of types (interfaces) used
 * in the core layer.
 * 
 * The core layer uses logical unit system.
 * Length unit: `u`. 
 * 1u is defined as the height of the player's body (without accessories). 
 * Time unit: `s`.
 * 1s is exactly 1 second in the physical world.
 * The core layer does not depend on any device's frame rate, but uses 
 * fixed physical time step `dt`. See `src\core\game.ts`.
 */

import type { Player } from './player';
import type { Proj } from './proj';



// ======================================================================
// VECTOR ----export----> Vect.ts
// ======================================================================

/** 2D vector interface. */
export interface Vect {
    x: number;
    y: number;
}

/** Zero vector constant. */
export const ZERO: Vect = { x: 0, y: 0 };



// ======================================================================
// HITBOX
// ======================================================================

export interface Hitbox {
    /**
     * The relative position and size of the hitting box, with respect to 
     * the anchor point. The anchor point is the `pos` of a player, weapon 
     * or platform.
     */
    readonly offset: Vect; /** The center of the box from the anchor point. */
    readonly half: Vect; /** Half the diagonal vector of the box. */
}



// ======================================================================
// PLAYER ----export----> player.ts
// ======================================================================

/**
 * Maps an action to a keyboard code. This is static configuration loaded
 * from JSON: it says which key means what, never whether a key is down.
 */
export interface KeyBinding {
    readonly up: string;
    readonly down: string;
    readonly left: string;
    readonly right: string;
    readonly primary: string;
    readonly secondary: string;
}

/**
 * Whether each action is held down during one frame. The input layer turns
 * the live keyboard state into this snapshot; the core layer only sees this.
 */
export interface PlayerInput {
    readonly up: boolean;
    readonly down: boolean;
    readonly left: boolean;
    readonly right: boolean;
    readonly primary: boolean;
    readonly secondary: boolean;
}


/** Player Configuration interface. */
export interface PlayerConfig {
    readonly box: Hitbox; /** Hitting box of the player. */
    readonly spawn: Vect; /** Birth position of the feet midpoint, (u, u). */

    readonly hpMax: number; /** Maximum health points. */
    readonly lifeMax: number; /** Maximum lives. */
    
    readonly moveVel: number; /** Maximum movement velocity, u/s. */
    readonly moveAcl: number; /** Additional driving acceleration, u/s^2. */
    
    readonly jumpVel: number; /** Jumping initial velocity, u/s. */
    readonly jumpCnt: number; /** Maximum jump counts. */
    readonly jumpRed: number; /** Reduction factor for 2nd-jump initial velocity. */
    readonly fallVel: number; /** Maximum falling velocity, u/s. */

    readonly key: KeyBinding; /** Player's key binding. */

    /**
     * The two attack slots. `null` means the slot exists but no weapon has
     * been decided for it yet.
     */
    readonly primary: WeaponSpec | null;
    readonly secondary: WeaponSpec | null;
}

/** Player State interface. */
export interface PlayerState {
    /** 
     * Direction the player is facing.
     * `face` only decides the hitting box's horizontal offset, never affects
     * the sign of pos, vel or acl. The player can move left facing right. 
     */
    face: 'left' | 'right'; 
    jump: number; /** Remaining jump counts. */

    pos: Vect; /** Position of the player, (u, u). */
    vel: Vect; /** Velocity of the player, (u/s, u/s). */

    hp: number; /** Current health points of the player. */
    life: number; /** Remaining lives of the player. */

    /**
     * Seconds since this player last took damage, capped at 1.
     * Presentation reads it to flash the sprite; game rules never look at it.
     */
    hurtAge: number;

    /** Platform the player stands on, or null in the air. */
    support: PlatformConfig | null;

    /**
     * How far the hand is pushed forward from its rest pose, u, along `face`.
     * 0 is resting. A melee proj writes it while it lives; the renderer only
     * reads it, and no rule ever depends on it.
     */
    armOffset: number;
}



// ======================================================================
// ARENA ----export----> arena.ts
// ======================================================================

/**
 * A platform is a one-way horizontal segment that players can stand on.
 * It has no thickness: only its top line exists, and only from above.
 */
export interface PlatformConfig {
    readonly yTop: number; /** Height of the segment, u. */
    readonly xL: number; /** Left end of the segment, u. */
    readonly xR: number; /** Right end of the segment, u. */

    readonly friction: number; /** Friction acceleration, u/s^2. */
}



/**
 * A factory that builds the projs of ONE shot.
 *
 * A Weapon calls this when its timers allow a shot. It returns a list because
 * one key press can put several things in flight (CS launches three rockets in
 * a fan), and the caller should not have to care.
 */
export type ProjSpawner = (owner: Player, dir: 1 | -1) => readonly Proj[];

/**
 * One attack slot: the weapon's numbers plus the code that builds its projs.
 *
 * Split on purpose: `config` is plain data and will move to `data/*.json`,
 * while `spawn` is a function and never can.
 */
export interface WeaponSpec {
    /** The weapon's id in `data/weapons.json`, so bots can look up its hints. */
    readonly id: string;

    readonly config: WeaponConfig;
    readonly spawn: ProjSpawner;
}



// ======================================================================
// WEAPON ----export----> proj.ts, projs/*.ts, weapon.ts
// ======================================================================

/**
 * How a projectile's art follows its travel direction. A 'flip' proj only has
 * left and right facings (a bullet, a shuriken); a 'rotate' proj turns freely
 * to any angle (a rocket). This is a property of the WEAPON KIND, because it
 * is decided by what the art looks like, not by the projectile's physics.
 */
export type Orient = 'flip' | 'rotate';

/**
 * Timing of the smoke a proj leaves behind.
 *
 * Cosmetic, but it lives here rather than in the art data because "one puff
 * every N seconds" is a fixed-step notion: the emitter ticks with the
 * simulation, never with the screen. What a puff LOOKS like - its radius and
 * colours - stays in `data/art.json`.
 */
export interface PuffConfig {
    /** Seconds between two puffs, fixed-step time. */
    readonly interval: number;

    /** Seconds one puff lives, shrinking from full size to nothing. */
    readonly life: number;

    /** How far behind the nose a puff is born, u. */
    readonly tailOffset: number;
}

export interface WeaponConfig {
    /** 
     * Vector of the weapon anchor from the corresponding player's 
     * anchor at the weapon's birth. Every config describes the RIGHT-facing
     * case only; mirroring to the left happens in exactly one place (the
     * Proj construction), never here. (u, u).
     */
    readonly birth: Vect; 
    readonly box: Hitbox; /** Hitting box of the weapon (when facing right). */

    readonly orient: Orient; /** How the art follows the travel direction. */

    /**
     * How fast the proj's art spins about its anchor, rad/s. 0 = never turns.
     * Some kinds treat it as a STARTING rate and let it decay (the crate);
     * others spin at that rate for as long as they live (the shuriken).
     */
    readonly spin: number;

    readonly projVel: number; /** Speed given to the proj at birth, u/s. */

    /** Constant acceleration in flight, u/s^2. Described facing right. */
    readonly accel: Vect;

    readonly magazine: number; /** Magazine of the weapon. */
    readonly interval: number; /** Fire interval within a magazine. */
    readonly reload: number; /** Magazine reload time. */

    /**
     * true: holding the key keeps firing, once per `interval`.
     * false: only the press edge fires; holding does nothing.
     */
    readonly auto: boolean;
    
    readonly recoil: Vect; /** Additional recoil velocity, u/s. */

    /**
     * Damage this weapon deals to its OWN owner. 0 means the owner is never a
     * valid target, which is the case for every gun; a positive value lets the
     * weapon hurt whoever fired it for that much instead of `damage`.
     */
    readonly selfDamage: number;

    /**
     * Impulse given to whoever is hit, u/s. Its x is described for the
     * right-facing case and is applied along the proj's CURRENT `vel.x`
     * direction, so a proj that turns around shoves later victims the other
     * way.
     */
    readonly knockback: Vect;

    readonly damage: number; /** Damage dealt to the player. */

    /**
     * Smoke the proj leaves behind while flying, or null for none.
     * Only projs whose art has an `exhaust` block ever draw it.
     */
    readonly puff: PuffConfig | null;
}

/** The box a proj must stay inside. Leaving it kills the proj. */
export interface Bounds {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
}

/**
 * State of one proj in flight. This is not the weapon's state: a weapon also
 * tracks magazine count and reload timers, which a flying proj has no use for.
 */
export interface ProjState {
    pos: Vect; /** Position of the projectile, (u, u). */
    vel: Vect; /** Velocity of the projectile, (u/s, u/s). */
}



// ======================================================================
// GAME ----export----> game.ts
// ======================================================================

export interface GameConfig {
    readonly gravity: number; /** Gravity acceleration, u/s^2. */
    readonly dt: number; /** Fixed physical time step, s. */

    readonly mapSize: Vect; /** Width and Height of the map, (u, u). */
}