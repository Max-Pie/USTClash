/**
 * Shared type definitions for the core layer.
 *
 * This module is part of `core/` and must not import anything
 * browser-specific (DOM, canvas, window) or any render/input/net module.
 * It knows only about u (game units) and s (seconds), never pixels.
 */

// ============================================================
// Vectors
// ============================================================

/**
 * A 2D vector.
 *
 * World coordinate system (see docs/Setting.md):
 *   - origin at the bottom-left of the world
 *   - +x points right
 *   - +y points up
 *   - gravity acts along -y
 *
 * This is the opposite of canvas screen space (origin top-left, +y down).
 * The conversion happens exactly once, in the render layer.
 */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

// ============================================================
// Input
// ============================================================

/**
 * A single frame's input snapshot.
 *
 * This is a bundle of booleans, not a keyboard event. The input layer
 * is responsible for translating KeyDown/KeyUp into this shape; core
 * never sees a KeyboardEvent.
 */
export interface PlayerInput {
  readonly left: boolean;
  readonly right: boolean;
  readonly jump: boolean;
}

/** No keys held. Used by tests, idle NPCs, and respawn grace periods. */
export const EMPTY_INPUT: PlayerInput = {
  left: false,
  right: false,
  jump: false,
};

// ============================================================
// Configuration
// ============================================================

/**
 * Gameplay config for one player.
 *
 * Source: the `config` section of each major in data/students.json.
 * All values are in u and seconds, never pixels.
 */
export interface PlayerConfig {
  readonly hpMax: number;

  /** Collision box width, u. */
  readonly bodyWidth: number;

  /** Collision box height, u. By convention this is always 1.0 (the definition of 1 u). */
  readonly bodyHeight: number;

  /** Maximum horizontal speed, u/s. */
  readonly moveSpeed: number;

  /**
   * Horizontal acceleration, u/s^2.
   * 0 means velocity is set directly (instant stop, "tight" feel).
   * A positive value ramps velocity toward the target ("slippery" feel).
   */
  readonly moveAccel: number;

  /** Allowed jump count. 1 = single jump, 2 = double jump. Not yet used. */
  readonly jumpCount: number;

  /** Initial jump velocity, u/s. Not yet used. */
  readonly jumpVelocity: number;
}

// ============================================================
// Physics
// ============================================================

/**
 * Global physics constants.
 *
 * Held by World and passed explicitly into every Player.step() call.
 * Nothing in core reads a global variable: the same input must always
 * produce the same output.
 */
export interface PhysicsConfig {
  /** Gravity acceleration, u/s^2. Negative means downward. */
  readonly gravity: number;

  /**
   * Terminal falling speed, u/s. Must exist.
   * Without it a falling entity can move further in one fixed step than
   * the floor is thick, and tunnel straight through it.
   */
  readonly maxFallSpeed: number;
}
