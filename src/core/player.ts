/**
 * A player (a student).
 *
 * Part of `core/`: imports no browser API, reads no files, knows no image
 * paths and no pixels. It does not own a clock (dt comes from the caller)
 * and does not read global constants (physics comes from the caller).
 *
 * Everything here is plain numbers in u and s, plus the rules that
 * transform them. That is what lets it run headless in Node.
 */

import type { PlayerConfig, PlayerInput, PhysicsConfig, Vec2 } from './types';
import * as V from './vec2';

export class Player {
  // ------------------------------------------------------------
  // Mutable state
  // ------------------------------------------------------------

  /** Position of the feet (bottom-center) in world space, u. */
  pos: Vec2;

  /** Velocity, u/s. */
  vel: Vec2;

  /** Facing direction: 1 = right, -1 = left. The render layer picks the sprite. */
  facing: 1 | -1;

  /** Current health. */
  hp: number;

  /** Whether the player was standing on ground at the end of the last step. */
  onGround: boolean;

  /** Jumps remaining before touching ground again. */
  jumpsLeft: number;

  // ------------------------------------------------------------
  // Immutable config
  // ------------------------------------------------------------

  readonly config: PlayerConfig;

  constructor(config: PlayerConfig, spawn: Vec2) {
    this.config = config;
    this.pos = spawn;
    this.vel = V.ZERO;
    this.facing = 1;
    this.hp = config.hpMax;
    this.onGround = false;
    this.jumpsLeft = config.jumpCount;
  }

  /**
   * Advance one fixed time step.
   *
   * @param dt fixed step length in seconds; the caller always passes 1/60
   * @param input the input snapshot for this step
   * @param physics global physics constants
   * @param groundY height of the ground, u. Temporary flat-ground model;
   *                will become per-platform collision resolution later.
   */
  step(dt: number, input: PlayerInput, physics: PhysicsConfig, groundY: number): void {
    this.applyHorizontal(input, dt);
    this.applyGravity(dt, physics);
    this.integrate(dt);
    this.resolveGround(groundY);
  }

  /** Horizontal movement. moveAccel selects between instant and ramped response. */
  private applyHorizontal(input: PlayerInput, dt: number): void {
    // Opposing keys cancel out and yield a target of 0.
    let targetVx = 0;
    if (input.left) targetVx -= this.config.moveSpeed;
    if (input.right) targetVx += this.config.moveSpeed;

    let nextVx: number;
    if (this.config.moveAccel > 0) {
      const diff = targetVx - this.vel.x;
      const maxDelta = this.config.moveAccel * dt;
      const delta = Math.max(-maxDelta, Math.min(maxDelta, diff));
      nextVx = this.vel.x + delta;
    } else {
      nextVx = targetVx;
    }

    // Vec2 fields are readonly, so replace the whole vector.
    this.vel = V.vec2(nextVx, this.vel.y);

    // Only flip facing on an unambiguous direction, so releasing the keys
    // (velocity returning to 0) does not make the sprite flicker.
    if (input.right && !input.left) this.facing = 1;
    else if (input.left && !input.right) this.facing = -1;
  }

  /** Gravity, clamped to the terminal falling speed. */
  private applyGravity(dt: number, physics: PhysicsConfig): void {
    let vy = this.vel.y + physics.gravity * dt;

    // Gravity is negative, so "too small" means "falling too fast".
    if (vy < -physics.maxFallSpeed) {
      vy = -physics.maxFallSpeed;
    }

    this.vel = V.vec2(this.vel.x, vy);
  }

  /** Integrate position: pos += vel * dt */
  private integrate(dt: number): void {
    this.pos = V.add(this.pos, V.scale(this.vel, dt));
  }

  /** Flat-ground collision. Will be replaced by AABB resolution over platforms. */
  private resolveGround(groundY: number): void {
    if (this.pos.y <= groundY) {
      this.pos = V.vec2(this.pos.x, groundY);
      this.vel = V.vec2(this.vel.x, 0);
      this.onGround = true;
      this.jumpsLeft = this.config.jumpCount;
    } else {
      this.onGround = false;
    }
  }
}
