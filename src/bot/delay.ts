/**
 * A slow-thinking wrapper around any controller.
 *
 * It asks the controller for an answer only once every `every` reads and holds
 * that answer in between. That is exactly what a human is like at the start:
 * the eyes see the world every frame, but the decision arrives a few frames
 * later and then sticks until the next one. It also makes the bot miss the
 * openings a frame-perfect player would take.
 *
 * Deliberately dumb: no interpolation, no smoothing, no cleverness.
 */

import type { PlayerInput } from '../core/types';
import type { Controller } from '../input/controller';

const IDLE: PlayerInput = {
    up: false,
    down: false,
    left: false,
    right: false,
    primary: false,
    secondary: false,
};

export class Delayed implements Controller {
    /** Last answer, reused until the next sample. */
    private cached: PlayerInput = IDLE;

    /** Reads left before the next sample. */
    private countdown = 0;

    constructor(
        private readonly inner: Controller,
        private readonly every: number,
    ) {}

    read(): PlayerInput {
        if (this.countdown <= 0) {
            this.cached = this.inner.read();
            this.countdown = this.every;
        }

        this.countdown -= 1;
        return this.cached;
    }
}
