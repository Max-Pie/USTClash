/**
 * Tiny runtime checks for the JSON data files.
 *
 * Why not just cast the JSON? Because a typo in a data file would become
 * `undefined`, survive every type check, and explode somewhere far away many
 * frames later. Every helper here takes the JSON path it is checking, so a bad
 * file fails at startup with the exact place to look.
 */

import type { Vect } from '../core/types';

/** Thrown while loading data/*.json. Always names the offending path. */
export class DataError extends Error {}

function fail(path: string, expected: string, got: unknown): never {
    const shown = got === undefined ? 'nothing' : JSON.stringify(got);
    throw new DataError(`${path}\n  expected ${expected}\n  got      ${shown}`);
}

export function object(v: unknown, path: string): Record<string, unknown> {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
        fail(path, 'an object', v);
    }
    return v as Record<string, unknown>;
}

export function list(v: unknown, path: string): readonly unknown[] {
    if (!Array.isArray(v)) fail(path, 'an array', v);
    return v;
}

export function num(v: unknown, path: string): number {
    if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, 'a number', v);
    return v;
}

export function whole(v: unknown, path: string): number {
    const n = num(v, path);
    if (!Number.isInteger(n)) fail(path, 'an integer', v);
    return n;
}

export function str(v: unknown, path: string): string {
    if (typeof v !== 'string') fail(path, 'a string', v);
    return v;
}

export function bool(v: unknown, path: string): boolean {
    if (typeof v !== 'boolean') fail(path, 'true or false', v);
    return v;
}

/** A string that has to be one of a fixed set. */
export function oneOf<T extends string>(
    v: unknown,
    allowed: readonly T[],
    path: string,
): T {
    const s = str(v, path);
    for (const candidate of allowed) if (s === candidate) return candidate;
    fail(path, `one of ${allowed.join(' | ')}`, v);
}

/** [x, y] in JSON, { x, y } in code. */
export function vect(v: unknown, path: string): Vect {
    const pair = list(v, path);
    if (pair.length !== 2) fail(path, '[x, y]', v);
    return {
        x: num(pair[0], `${path}[0]`),
        y: num(pair[1], `${path}[1]`),
    };
}

/** Degrees in the data files, radians in the code. */
export function degrees(v: unknown, path: string): number {
    return (num(v, path) * Math.PI) / 180;
}
