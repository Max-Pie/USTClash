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
 * fixed physical time step `dt`. See `src\core\world.ts`.
 */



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

    /** Platform the player stands on, or null in the air. */
    support: PlatformConfig | null;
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



// ======================================================================
// WEAPON ----export----> weapon.ts
// ======================================================================

export interface WeaponConfig {
    readonly box: Hitbox; /** Hitting box of the weapon. */

    readonly projectileVel: number; /** Maximum projectile velocity, u/s. */

    readonly recoil: Vect; /** Additional recoil velocity, u/s. */
    readonly knockback: Vect; /** Knockback velocity, u/s. */

    readonly damage: number; /** Damage dealt to the player. */
}



// ======================================================================
// GAME ----export----> game.ts
// ======================================================================

export interface GameConfig {
    readonly gravity: number; /** Gravity acceleration, u/s^2. */
    readonly dt: number; /** Fixed physical time step, s. */

    readonly mapSize: Vect; /** Width and Height of the map, (u, u). */
}