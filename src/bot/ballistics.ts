/**
 * Ballistics: would this shot actually land?
 *
 * The bot has no angle control - a weapon always leaves the hand the same way -
 * so aiming is really a question of WHEN to press and WHICH way to face. That
 * makes it a prediction problem: run the projectile forward in the bot's head,
 * with the same numbers the simulation uses, and see whether it meets the
 * target.
 *
 * This is a dry run, not a second simulation: nothing here touches game state,
 * it only answers yes or no about one hypothetical shot.
 */

import type { WeaponConfig } from '../core/types';
import type { Vect } from '../core/types';
import type { ShurikenTuning } from '../core/projs/shuriken';
import type { BombTuning } from '../core/projs/bomb';

/** Steps per second used for the dry run; matches the game's fixed step. */
const DT = 1 / 60;

/** How long a shot is worth simulating, s. */
const MAX_TIME = 2.5;

/** Approximate player half extents, u. */
const BODY_HALF_X = 0.335;
const BODY_HALF_Y = 0.5;

export interface ShotSpec {
    readonly config: WeaponConfig;

    /** +1 fires right, -1 fires left. Set by the shooter's facing. */
    readonly dir: 1 | -1;

    /** Where the projectile is born, u. */
    readonly origin: Vect;

    /** Initial vertical speed, u/s. Only a lobbed weapon has one. */
    readonly vertical: number;

    /** Does gravity act on it (a bomb) or not (everything else)? */
    readonly falls: boolean;

    /** Non-null when the projectile tracks height on its way (the boomerang). */
    readonly homes: ShurikenTuning | null;

    /** Non-null for a lobbed bomb: it flies, bounces and then detonates. */
    readonly bomb: BombTuning | null;
}

/** Just enough of a platform to bounce a bomb off it. */
export interface PlatformTop {
    readonly xL: number;
    readonly xR: number;
    readonly yTop: number;
}

export interface MovingTarget {
    readonly pos: Vect;
    readonly vel: Vect;
}

/**
 * Would the shot intersect the target if it kept moving the way it moves now?
 *
 * The target is treated as a point moving in a straight line, which is only
 * wrong when it turns sharply - by then the shot has already been decided.
 */
export function wouldHit(
    shot: ShotSpec,
    target: MovingTarget,
    gravity: number,
    platforms: readonly PlatformTop[] = [],
): boolean {
    const { config } = shot;
    if (config.projVel <= 0) return true;

    if (shot.bomb !== null) {
        return bombHits(shot, shot.bomb, target, gravity, platforms);
    }

    let x = shot.origin.x;
    let y = shot.origin.y;
    let vx = shot.dir * config.projVel;
    let vy = shot.vertical;

    const reachX = config.box.half.x + BODY_HALF_X;
    const reachY = config.box.half.y + BODY_HALF_Y;

    for (let t = 0; t <= MAX_TIME; t += DT) {
        // Ballistic weapons trade height for distance; the rest fly straight.
        if (shot.falls) vy -= gravity * DT;

        vx += config.accel.x * DT;
        vy += config.accel.y * DT;

        x += vx * DT;
        y += vy * DT;

        const tx = target.pos.x + target.vel.x * t;
        const ty = target.pos.y + target.vel.y * t;

        // The anchor is at the feet; the body sits above it, so aim at the
        // chest and test against the whole body, not a disc at the heels.
        const chestY = ty + BODY_HALF_Y;

        // A boomerang tracks height on top of its constant-acceleration
        // flight; the dry run has to model that or it predicts hits the real
        // weapon will not make.
        if (shot.homes !== null) {
            const want = Math.max(
                -shot.homes.verticalMax,
                Math.min(shot.homes.verticalMax, (chestY - y) * 3),
            );
            const step = shot.homes.verticalAccel * DT;
            vy += Math.max(-step, Math.min(step, want - vy));
        }

        if (Math.abs(x - tx) <= reachX && Math.abs(y - chestY) <= reachY) {
            return true;
        }
    }

    return false;
}

/**
 * Where a lobbed bomb actually ends up.
 *
 * A bomb is not a projectile that hits: it flies, bounces off one-way floors
 * and detonates when the fuse runs out. Predicting a hit therefore means
 * predicting the EXPLOSION POINT, which is why a bot that only simulates
 * straight flight throws bombs that always miss.
 */
function bombHits(
    shot: ShotSpec,
    bomb: BombTuning,
    target: MovingTarget,
    gravity: number,
    platforms: readonly PlatformTop[],
): boolean {
    let x = shot.origin.x;
    let y = shot.origin.y;
    let vx = shot.dir * shot.config.projVel;
    let vy = bomb.launchVy;

    for (let t = 0; t <= bomb.fuseTime; t += DT) {
        vy -= gravity * DT;
        x += vx * DT;
        y += vy * DT;

        // One-way floors bounce it, exactly like the real bomb does.
        if (vy < 0) {
            for (const p of platforms) {
                if (x < p.xL || x > p.xR) continue;
                if (y <= p.yTop && y >= p.yTop - 1) {
                    y = p.yTop;
                    vy = -vy * bomb.restitution;
                    vx *= bomb.bounceDamp;
                }
            }
        }
    }

    // The fuse ran out: anything inside the blast at that spot is hit. A bot
    // that waits for a perfect centre never throws at all, so the gate is a
    // little wider than the blast itself - it is a "worth trying" test, not a
    // promise.
    const slack = 1.5;
    const tx = target.pos.x + target.vel.x * bomb.fuseTime;
    const ty = target.pos.y + target.vel.y * bomb.fuseTime + BODY_HALF_Y;

    return (
        Math.abs(x - tx) <= bomb.blastRadius * slack + BODY_HALF_X &&
        Math.abs(y - ty) <= bomb.blastRadius * slack + BODY_HALF_Y
    );
}
