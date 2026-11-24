/**
 * The smoke a proj leaves behind.
 *
 * A puff is a free-floating mark, not a line that follows the proj: it is born
 * behind the nose, keeps the exact place it was born in, and shrinks from full
 * size to nothing as it ages. The trail is therefore a row of marks the proj
 * has LEFT behind it, which is what makes a turning rocket leave a curve.
 *
 * The emitter ticks in fixed steps, not frames: "one puff every `interval`
 * seconds" has to mean the same thing whatever the frame rate is.
 *
 * `tailOffset` is a dead-reckoning detail: a puff is born a little behind the
 * anchor, along the CURRENT heading, and from then on nobody moves it.
 */

import type { PuffConfig, Vect } from './types';

/** One puff as the renderer sees it: where it is, and how old, 0..1. */
export interface Puff {
    readonly pos: Vect;
    /** Age over life. Grows from 0 to 1, then the puff is dropped. */
    readonly t: number;
}

/** The same thing while the emitter is still moving its age forward. */
interface LivePuff {
    readonly pos: Vect;
    t: number;
}

export class PuffEmitter {
    /** Oldest first, newest last. */
    private readonly live: LivePuff[] = [];

    /** Leftover time since the last puff was born, seconds. */
    private timer = 0;

    constructor(private readonly config: PuffConfig | null) {}

    /**
     * Advance one fixed step: age what is already out, then birth however many
     * puffs this step's worth of interval allows.
     *
     * Order matters. Ageing first means the puff born this step starts at t=0
     * and gets its full life; ageing it in the same step would shave a step
     * off every puff forever.
     */
    update(dt: number, pos: Vect, vel: Vect): void {
        const config = this.config;
        if (config === null) return;

        this.age(dt, config);

        this.timer += dt;
        while (this.timer >= config.interval) {
            this.timer -= config.interval;
            this.live.push({ pos: this.tail(pos, vel, config.tailOffset), t: 0 });
        }
    }

    /** Where a puff is born: behind the nose, along the heading right now. */
    private tail(pos: Vect, vel: Vect, offset: number): Vect {
        const speed = Math.hypot(vel.x, vel.y);
        if (speed === 0) return { x: pos.x, y: pos.y };

        return {
            x: pos.x - (vel.x / speed) * offset,
            y: pos.y - (vel.y / speed) * offset,
        };
    }

    /** Grow every age by one step, then forget the ones that have faded out. */
    private age(dt: number, config: PuffConfig): void {
        const gain = dt / config.life;
        let kept = 0;

        for (const puff of this.live) {
            const t = puff.t + gain;
            if (t >= 1) continue;

            puff.t = t;
            this.live[kept] = puff;
            kept++;
        }

        this.live.length = kept;
    }

    /** Read-only for whoever receives it; the emitter keeps ownership. */
    get list(): readonly Puff[] {
        return this.live;
    }
}
