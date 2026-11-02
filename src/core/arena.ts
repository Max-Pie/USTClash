/**
 * This file implements an arena's (a map's) basic physics.
 *
 * An arena owns a flat list of platforms and answers one question:
 * "which platform is a player standing on at this point?"
 */

import type { Vect, PlatformConfig } from './types';

export class Arena {
    /** Every platform in the arena. Order is irrelevant, lookup is linear. */
    readonly platforms: readonly PlatformConfig[];

    constructor(platforms: readonly PlatformConfig[]) {
        // Configuration is fully readonly, so no deep copy is needed.
        this.platforms = platforms;
    }

    /**
     * Return the platform directly under (x, feetY), or null if there is none.
     *
     * A platform counts as "under" when the point is horizontally inside the
     * segment, and its line is at or below feetY (the player is not under it).
     * When several platforms overlap, the highest one wins: that is the one a
     * falling player would land on first.
     */
    platformUnder(pos: Vect): PlatformConfig | null {
        let best: PlatformConfig | null = null;

        for (const p of this.platforms) {
            if (pos.x < p.xL || pos.x > p.xR) continue;
            if (p.yTop > pos.y) continue;
            if (best !== null && p.yTop <= best.yTop) continue;

            best = p;
        }

        return best;
    }
}
