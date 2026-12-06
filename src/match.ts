/**
 * Turns the data tables into the player configs the core understands.
 *
 * This is the one place that knows which proj class implements which weapon
 * kind. The game page and the bench both use it, so a match played by bots and
 * a match played by people are built the same way - otherwise the numbers the
 * bench reports would not mean anything.
 */

import { TntBomb } from './core/projs/bomb';
import { Bullet } from './core/projs/bullet';
import { DumbRocket } from './core/projs/dumb';
import { HomingRocket } from './core/projs/homing';
import { Shuriken } from './core/projs/shuriken';
import { Stab } from './core/projs/stab';
import type { KeyBinding, PlayerConfig, ProjSpawner, Vect, WeaponConfig, WeaponSpec } from './core/types';
import { PLAYERS, WEAPONS } from './data';
import type { WeaponData } from './data';

/**
 * Per-weapon config overrides, keyed by weapon id.
 *
 * The search uses this to try a set of numbers without touching the JSON: the
 * game and the bench keep sharing one builder, so what the search measures is
 * the same thing the game would run.
 */
export type WeaponOverrides = Readonly<Record<string, Partial<WeaponConfig>>>;

/** Which proj class implements each weapon `kind`. */
function spawnerFor(weapon: WeaponData, config: WeaponConfig): ProjSpawner {
    switch (weapon.kind) {
        case 'bullet':
            return Bullet.spawn(config);
        case 'shuriken':
            return Shuriken.spawn(config, weapon.tuning);
        case 'dumb-rocket':
            return DumbRocket.spawn(config);
        case 'homing-rocket':
            return HomingRocket.spawn(config, weapon.tuning);
        case 'bomb':
            return TntBomb.spawn(config, weapon.tuning);
        case 'stab':
            return Stab.spawn(config, weapon.tuning);
    }

    throw new Error(`unhandled weapon kind: ${JSON.stringify(weapon)}`);
}

/** Turn a weapon id from the data into an attack slot, or null when empty. */
function slotOf(
    id: string | null,
    overrides?: WeaponOverrides,
): WeaponSpec | null {
    if (id === null) return null;

    const weapon = WEAPONS[id];
    if (weapon === undefined) throw new Error(`unknown weapon id: "${id}"`);

    const config: WeaponConfig = { ...weapon.config, ...overrides?.[id] };

    return { id, config, spawn: spawnerFor(weapon, config) };
}

/**
 * Build the player configs from the data, resolving their weapon slots.
 *
 * `indices` picks a subset by position in `data/students.json`; omitted means
 * everyone. The bench uses it to stage a 1v1 between two chosen students.
 */
/** One player slot as the setup screen describes it. */
export interface SlotSpec {
    /** Student id, e.g. "PHY". */
    readonly student: string;
    readonly key: KeyBinding;
    /** Where this slot starts, u. The setup decides it, not the student. */
    readonly spawn: Vect;
}

/**
 * Build a match from slot choices: any student, in any slot, with any keys.
 *
 * This is what the setup screen feeds: the same student may appear twice, and
 * the keys come from the slot rather than from the student's default.
 */
export function buildFromSlots(
    slots: readonly SlotSpec[],
): readonly PlayerConfig[] {
    return slots.map((slot) => {
        const student = PLAYERS.find((p) => p.id === slot.student);
        if (student === undefined) {
            throw new Error(`unknown student id: "${slot.student}"`);
        }

        return {
            ...student.config,
            spawn: slot.spawn,
            key: slot.key,
            primary: slotOf(student.primary),
            secondary: slotOf(student.secondary),
        };
    });
}

export function buildPlayers(
    indices?: readonly number[],
    overrides?: WeaponOverrides,
): readonly PlayerConfig[] {
    const chosen = indices === undefined
        ? PLAYERS
        : PLAYERS.filter((_, i) => indices.includes(i));

    return chosen.map((p) => ({
        ...p.config,
        key: p.key,
        primary: slotOf(p.primary, overrides),
        secondary: slotOf(p.secondary, overrides),
    }));
}
