/**
 * This file is the implementation of interface `Vect`.
 * 
 * Vectors are decomposed into x and y components, with the origin locating
 * at the bottom-left corner and the y-axis pointing upwards.
 */

import type { Vect } from './types';
import { ZERO } from './types';

/** Add two vectors. */
export const add = (a: Vect, b: Vect): Vect => ({ x: a.x + b.x, y: a.y + b.y });

/** Subtract two vectors. */
export const sub = (a: Vect, b: Vect): Vect => ({ x: a.x - b.x, y: a.y - b.y });

/** Negate a vector. */
export const neg = (v: Vect): Vect => ({ x: -v.x, y: -v.y });

/** Scale a vector by a scalar. */
export const scale = (s: number, v: Vect): Vect => ({ x: s * v.x, y: s * v.y });

/** Compute the dot product of two vectors. */
export const dot = (a: Vect, b: Vect): number => a.x * b.x + a.y * b.y;

/** Compute the norm of a vector. */
export const normsq = (v: Vect): number => v.x * v.x + v.y * v.y;
export const norm = (v: Vect): number => Math.sqrt(normsq(v));

export const unitv = (v: Vect): Vect => {
    if (v.x === 0 && v.y === 0) return ZERO;
    const n = norm(v);
    return scale(1/n, v);
}