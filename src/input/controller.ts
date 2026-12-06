/**
 * One source of input for one player.
 *
 * The game never asks WHERE input comes from. A human at the keyboard and a
 * bot both produce a `PlayerInput` snapshot, and the loop treats them the same
 * way: that is what lets a bot sit in a real match, and it is the seam future
 * networking will plug into as well.
 */

import type { PlayerInput } from '../core/types';

/** Anything that can produce one player's input for one step. */
export interface Controller {
    read(): PlayerInput;
}
