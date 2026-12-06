/**
 * Reading the field: which projectiles are actually about to hit us.
 *
 * Projectiles are modelled as points with a constant velocity, which is close
 * enough for dodging: the question that matters is not "what is on screen" but
 * "when this thing reaches my column, will it intersect my body?" That is the
 * closest-approach time, and it needs nothing but position and velocity.
 *
 * This lives in `bot/` rather than `core/` on purpose: the simulation must not
 * know that anyone is reasoning about it.
 */

import type { Proj } from '../core/proj';
import type { Player } from '../core/player';

/** How far ahead the bot bothers to look, s. */
const HORIZON = 0.6;

/** Player body half height, u. The same number the hitbox uses. */
const BODY_HALF_Y = 0.5;

export interface Threat {
    /** Seconds until it lines up with the bot; 0 = already there. */
    readonly time: number;

    /** Vertical gap between projectile and chest at that moment, u. */
    readonly gapY: number;

    /** +1 travels right, -1 travels left. */
    readonly dir: 1 | -1;

    /** The projectile, for callers that care which weapon it came from. */
    readonly proj: Proj;
}

/**
 * Projectiles on course to cross the bot's body within the horizon, soonest
 * first.
 *
 * A shot that is already past us, one that never moves sideways (a blade in a
 * hand) and one whose height will miss the body are all discarded: jumping at
 * everything on screen is what the old `incoming()` did, and it made the bot
 * hop at its own bullets.
 */
export function threatsAgainst(me: Player, projs: readonly Proj[]): Threat[] {
    const found: Threat[] = [];
    const mePos = me.state.pos;

    for (const proj of projs) {
        if (proj.dead || proj.owner === me) continue;

        const snap = proj.snapshot();
        const vx = snap.vel.x;
        const vy = snap.vel.y;

        // Something that does not travel sideways can never cross us.
        if (vx === 0) continue;

        const dx = snap.pos.x - mePos.x;
        /** Measured from the chest, not the feet: the body sits above the anchor. */
        const dy = snap.pos.y - (mePos.y + BODY_HALF_Y);

        // Only shots closing the gap matter; `dx * vx >= 0` means receding.
        if (dx * vx >= 0) continue;

        const time = -dx / vx;
        if (time > HORIZON) continue;

        const gapY = dy + vy * time;
        const reach = BODY_HALF_Y + proj.config.box.half.y;
        if (Math.abs(gapY) > reach) continue;

        found.push({ time, gapY, dir: vx > 0 ? 1 : -1, proj });
    }

    return found.sort((a, b) => a.time - b.time);
}
