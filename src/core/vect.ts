/**
 * 2D vector math.
 *
 * Why plain functions instead of class methods?
 * TypeScript has no operator overloading, so `pos + vel * dt` is not
 * expressible. Of the remaining options, plain functions are the easiest
 * to debug and impose zero allocation.
 *
 * Every function returns a new object. Nothing here mutates its arguments,
 * so a Vec2 shared between call sites can never be changed by accident.
 */

import type { Vec2 } from './types';

/** Construct a vector. */
export const vec2 = (x: number, y: number): Vec2 => ({ x, y });

/** The zero vector. */
export const ZERO: Vec2 = { x: 0, y: 0 };

/** a + b */
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });

/** a - b */
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });

/** a * k */
export const scale = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k });

/** -a */
export const negate = (a: Vec2): Vec2 => ({ x: -a.x, y: -a.y });

/** Squared length. Prefer this for distance comparisons: no sqrt needed. */
export const lengthSq = (a: Vec2): number => a.x * a.x + a.y * a.y;

/** Length. */
export const length = (a: Vec2): number => Math.sqrt(lengthSq(a));

/** Unit vector. Returns ZERO for the zero vector rather than producing NaN. */
export const normalize = (a: Vec2): Vec2 => {
  const len = length(a);
  return len === 0 ? ZERO : { x: a.x / len, y: a.y / len };
};
