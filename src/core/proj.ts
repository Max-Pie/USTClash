/**
 * The projectile contract: what every flying thing must be able to answer.
 *
 * This file holds NO implementation. One concrete proj per file lives in
 * `projs/`, and each of them imports the contract from here.
 */

import type { Player } from './player';
import type { Puff } from './puffs';
import type { Bounds, PlatformConfig, Vect, WeaponConfig } from './types';

/**
 * An extra visual that travels with a proj, on top of its art.
 *
 * Right now there is one kind: the blast ring of a detonating crate. A proj
 * only describes the effect; drawing it is the render layer's business.
 */
export interface ProjEffect {
    readonly kind: 'blast';
    /** How far the ring has grown, 0..1. */
    readonly t: number;
    /** Radius the ring reaches at t = 1, u. */
    readonly radius: number;
}

/**
 * Pure render data for one proj. The core never imports the render layer;
 * instead it exports these plain snapshots, and the renderer consumes them.
 * Nothing here can change the simulation: it is a photograph, not a handle.
 */
export interface ProjRenderItem {
    /** Which art to draw. The renderer looks the image up by this key. */
    readonly kind: string;

    /** Where the art's anchor belongs, in units. */
    readonly pos: Vect;

    /**
     * How fast the projectile is moving, u/s.
     *
     * The renderer ignores it. It is here so that anything watching the field
     * (a bot, a replay, later a training loop) can predict where a projectile
     * will be instead of only seeing where it is - a snapshot without velocity
     * is a photograph of a bullet, not a bullet.
     */
    readonly vel: Vect;

    /** Which facing of the art applies; a single-image art uses either. */
    readonly face: 'left' | 'right';

    /**
     * Rotation of the art about its anchor, radians, counter-clockwise in the
     * game's space (y up). 0 means upright, which is what a flip-only art
     * (the bullet) always wants.
     */
    readonly angle: number;

    /**
     * The smoke this proj has left behind.
     *
     * Marks that stay where they were born and shrink as they age, so the
     * trail bends with the proj instead of pointing along its current heading.
     * Empty when the weapon has no `puff` config.
     */
    readonly puffs: readonly Puff[];

    /** Something to draw around the art, or null for plain projectiles. */
    readonly effect: ProjEffect | null;
}

/**
 * The slice of the world a proj is allowed to look at.
 *
 * `bounds` is where it must stay; `players` is who it may chase or hit;
 * `platforms` is what a falling bomb bounces off; `gravity` is what pulls it
 * down. Handing the whole Game to a proj would let it do anything; handing it
 * this keeps the contract narrow enough to reason about.
 */
export interface ProjWorld {
    readonly bounds: Bounds;
    readonly players: readonly Player[];
    readonly platforms: readonly PlatformConfig[];
    readonly gravity: number;
}

/**
 * An abstract base that unites all weapon instances (namely, projectiles)
 * into one uniform interface. A Proj is anything that can attack. Every
 * attack form implements this.
 *
 * The game only ever sees this interface; the renderer only ever sees
 * `ProjRenderItem`. The concrete classes live in `projs/`, invisible to both.
 */
export interface Proj {
    readonly owner: Player;
    readonly config: WeaponConfig;

    /** Advance one fixed step. Sets `dead` once it leaves the field. */
    step(dt: number, world: ProjWorld): void;

    /** True when the thing must be removed from the field. */
    readonly dead: boolean;

    /**
     * How many separate hits this projectile may land.
     *
     * One for almost everything: a blast that catches three bodies is still
     * one shot. A boomerang is the exception - it is meant to hit on the way
     * out and again on the way back, so it declares two.
     */
    readonly maxHits: number;

    /**
     * Does this proj reach `victim` during the step that just ended?
     *
     * It lives here, not in the game: a straight bullet and a boomerang
     * disagree about what "reaching" means, and only the weapon knows which
     * one it is.
     */
    hits(victim: Player): boolean;

    /**
     * Called by the game when this proj has reached `victim`. What a hit
     * means - damage, knockback, explosion, staying alive - is the
     * weapon's own business, not the game's.
     */
    hit(victim: Player): void;

    /** A read-only photograph of this proj, taken for the renderer. */
    snapshot(): ProjRenderItem;
}

/** True once a point has left the field. Shared by every flying proj. */
export function outOfField(pos: Vect, bounds: Bounds): boolean {
    return (
        pos.x < bounds.minX || pos.x > bounds.maxX ||
        pos.y < bounds.minY || pos.y > bounds.maxY
    );
}
