/**
 * The world: owns every entity and advances them by a fixed step.
 *
 * This is the entry point of the core layer. The browser and Node both
 * call World.step(); the only difference is who feeds input and who draws.
 */

import { Player } from './player';
import type { PhysicsConfig, PlayerConfig, PlayerInput, Vec2 } from './types';

/** Initial state needed to construct a World. Will come from data/*.json. */
export interface WorldInit {
  readonly physics: PhysicsConfig;

  /** One entry per player, in player order. */
  readonly players: ReadonlyArray<{
    readonly config: PlayerConfig;
    readonly spawn: Vec2;
  }>;

  /** Temporary flat-ground height, u. Will become a platform list. */
  readonly groundY: number;
}

export class World {
  /** Elapsed simulated time, s. */
  time: number;

  readonly physics: PhysicsConfig;
  readonly groundY: number;
  readonly players: Player[];

  constructor(init: WorldInit) {
    this.physics = init.physics;
    this.groundY = init.groundY;
    this.time = 0;
    this.players = init.players.map(({ config, spawn }) => new Player(config, spawn));
  }

  /**
   * Advance one fixed step.
   *
   * @param dt fixed step length in seconds. Callers must pass the constant
   *           1/60, never the real elapsed frame time: that would break
   *           determinism.
   * @param inputs one input snapshot per player, same order as `players`.
   */
  step(dt: number, inputs: ReadonlyArray<PlayerInput>): void {
    if (inputs.length !== this.players.length) {
      throw new Error(
        `input count (${inputs.length}) does not match player count (${this.players.length})`,
      );
    }

    for (let i = 0; i < this.players.length; i++) {
      const player = this.players[i];
      const input = inputs[i];
      if (player === undefined || input === undefined) continue;
      player.step(dt, input, this.physics, this.groundY);
    }

    this.time += dt;
  }
}
