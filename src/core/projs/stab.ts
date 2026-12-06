/**
 * A bayonet stab: a hitbox that exists for a moment in front of the player.
 *
 * The weapon has no art of its own. What the player SEES is the hand moving,
 * and the hand belongs to the body: this proj writes `owner.state.armOffset`
 * every step, so the arm thrusts out and comes home, and it puts its hitbox
 * exactly where that hand is.
 *
 * Three phases on one timer:
 *   1. windup    the hand cocks back, nothing can be hit
 *   2. active    the hand drives forward, the box is live
 *   3. recovery  the hand walks back, the box is already dead
 *
 * One stab reaches one victim: the first body it touches is remembered and the
 * rest of the window ignores everyone else. It still lives to the end of the
 * recovery, so the arm finishes its motion instead of snapping back.
 */

import type { Player } from '../player';
import type { Proj, ProjRenderItem, ProjWorld } from '../proj';
import type { Puff } from '../puffs';
import type { ProjSpawner, Vect, WeaponConfig } from '../types';

/** The numbers that shape one stab. */
export interface StabTuning {
    /** Seconds of wind-up: the hand is cocking back, nothing is live. */
    readonly windup: number;

    /** Seconds the box is live, while the hand drives forward. */
    readonly active: number;

    /** Seconds the hand takes to come back; the box is dead already. */
    readonly recovery: number;

    /** How far the hand reaches past its rest pose, u. */
    readonly reach: number;

    /** How far the hand cocks back during the wind-up, u. */
    readonly pullback: number;
}

/** A stab draws nothing by itself: the hand is the whole visual. */
const NO_PUFFS: readonly Puff[] = [];

export class Stab implements Proj {
    readonly owner: Player;
    readonly config: WeaponConfig;

    /** +1 stabbing right, -1 stabbing left. Mirrors the box offset. */
    private readonly dir: 1 | -1;

    private readonly tuning: StabTuning;

    private alive: boolean;

    /** Seconds since the stab started. */
    private t: number;

    /** The one victim this stab has already reached, or null. */
    private struck: Player | null;

    static spawn(config: WeaponConfig, tuning: StabTuning): ProjSpawner {
        return (owner, dir) => [new Stab(owner, config, tuning, dir)];
    }

    constructor(
        owner: Player,
        config: WeaponConfig,
        tuning: StabTuning,
        dir: 1 | -1,
    ) {
        this.owner = owner;
        this.config = config;
        this.tuning = tuning;
        this.dir = dir;
        this.alive = true;
        this.t = 0;
        this.struck = null;
    }

    get dead(): boolean {
        return !this.alive;
    }

    /** How long the arm takes to finish its whole motion, s. */
    private get total(): number {
        return this.tuning.windup + this.tuning.active + this.tuning.recovery;
    }

    /**
     * How far the hand sits from its rest pose at time `t`, u.
     *
     * Cocks back over the wind-up, drives out over the active window, and
     * walks home over the recovery. Ends at exactly 0, so the arm is back the
     * step the stab dies.
     */
    private offsetAt(t: number): number {
        const { windup, active, recovery, reach, pullback } = this.tuning;

        if (t < windup) return -pullback * (t / windup);

        const thrustEnd = windup + active;
        if (t < thrustEnd) {
            return -pullback + (reach + pullback) * ((t - windup) / active);
        }

        return reach * (1 - Math.min(1, (t - thrustEnd) / recovery));
    }

    /** Where the hand is right now: the body anchor pushed along `dir`. */
    private handPos(): Vect {
        return {
            x: this.owner.state.pos.x + this.offsetAt(this.t) * this.dir,
            y: this.owner.state.pos.y,
        };
    }

    step(dt: number, _world: ProjWorld): void {
        this.t += dt;

        // The hand is part of the body's pose, so the player carries the number
        // the renderer reads. The last step writes 0, putting the arm back.
        this.owner.state.armOffset = this.offsetAt(this.t);

        if (this.t >= this.total) {
            this.owner.state.armOffset = 0;
            this.alive = false;
        }
    }

    /** Is the box live? Only while the hand is driving forward. */
    private get live(): boolean {
        const { windup, active } = this.tuning;
        return this.t >= windup && this.t < windup + active;
    }

    /**
     * A hit is a plain box overlap, tested only while the box is live.
     *
     * The box hangs off the HAND, so the reach the player sees is the reach
     * that hurts. Its offset is written for the right-facing case and mirrors
     * with `dir`.
     */
    hits(victim: Player): boolean {
        if (!this.live) return false;
        if (this.struck !== null) return false;
        if (victim === this.owner) return false;

        const own = this.config.box;
        const hand = this.handPos();
        const cx = hand.x + own.offset.x * this.dir;
        const cy = hand.y + own.offset.y;

        const box = victim.config.box;
        const vx = victim.state.pos.x + box.offset.x;
        const vy = victim.state.pos.y + box.offset.y;

        return (
            Math.abs(cx - vx) <= own.half.x + box.half.x &&
            Math.abs(cy - vy) <= own.half.y + box.half.y
        );
    }

    hit(victim: Player): void {
        if (this.struck !== null) return;
        this.struck = victim;

        victim.hurt(this.config.damage, {
            x: this.config.knockback.x * this.dir,
            y: this.config.knockback.y,
        });
    }

    /** One hit per flight. */
    readonly maxHits = 1;

    snapshot(): ProjRenderItem {
        return {
            kind: 'stab',
            pos: this.handPos(),
            /** A blade hangs off the hand; it does not travel on its own. */
            vel: { x: 0, y: 0 },
            face: this.dir === 1 ? 'right' : 'left',
            angle: 0,
            puffs: NO_PUFFS,
            effect: null,
        };
    }
}
