/**
 * This file is the definition of all kinds of types (interface) used
 * in the core layer.
 * 
 * The core layer uses logical unit system.
 * Length unit: `u`. 
 * 1u is defined as the height of the player's body (without accessories). 
 * Time unit: `s`.
 * 1s is exactly 1 second in the physical world.
 * The core layer does not depend on any device's frame rate, but uses 
 * fixed physical time step `dt`. See `src\core\world.ts`.
 * Mass unit: `g`.
 * 1g is defined as the mass of a player (student) of any major.
 */

// ======================================================================
// VECTOR ----export----> vect.ts
// ======================================================================

/** 2D vector interface. */
export interface vect {
  x: number;
  y: number;
}

/** Zero vector constant. */
export const ZERO: vect = { x: 0, y: 0 };

// ======================================================================
// PLAYER ----export----> player.ts
// ======================================================================

/** Player Configuration interface. */
export interface PlayerConfig {
  readonly mass: number; /** Mass of the player, g. */

  readonly boxLength: number; /** Length of the player's hitting box, u. */
  readonly boxHeight: number; /** Height of the player's hitting box, u. */
  readonly boxOffset: number; /** Vertical offset of the box from anchor, u. */
  
  readonly hpMax: number; /** Maximum health points. */
  
  readonly moveVel: number; /** Maximum movement velocity, u/t. */
  readonly moveAcl: number; /** Additional acceleration when starting, u/t^2. */

  readonly jumpVel: number; /** Jumping initial velocity, u/t. */
  readonly jumpCnt: number; /** Maximum jump counts. */
  readonly jumpRed: number; /** Reduction factor for 2nd-jump initial velocity. */
}

/** Player State interface. */
export interface PlayerState {
    /** 
     * Direction the player is facing.
     * `face` only decides the hitting box's vertical offset, never affects
     * the sign of pos, vel or acl. The player can move left facing right. 
     */
    face: 'left' | 'right'; 
    jump: number; /** Remaining jump counts. */

    pos: vect; /** Position of the player, (u, u). */
    vel: vect; /** Velocity of the player, (u/t, u/t). */
    acl: vect; /** Acceleration of the player, (u/t^2, u/t^2). */

    hp: number; /** Current health points of the player. */
    life: number; /** Remaining lives of the player. */
}

// ======================================================================
// MAP ----export----> map.ts
// ======================================================================

export interface PlatformConfig {
    readonly loc: vect; /** Left-most position of the platform, (u, u). */
    readonly length: number; /** Length of the platform, u. */

    readonly friction: number; /** Friction acceleration, u/t^2. */
}