/**
 * A thrown TNT crate: it falls, bounces, and then goes off.
 *
 * Two phases, both driven by one age counter:
 *   1. FLY    gravity pulls it down, one-way platforms bounce it, and a fuse
 *             burns. Touching a player lights the fuse early; it does NOT deal
 *             contact damage, so "hit someone" and "blew up next to someone"
 *             stay the same single number
 *   2. BLAST  it stops where it is and a radius grows from 0 to `blastRadius`.
 *             Everyone inside takes damage once, so the ring reaching a far
 *             target is what delays their hit
 *
 * The owner IS a valid target here: a blast does not care who threw the crate.
 * `config.selfDamage` is what keeps self-harm smaller than harm to others.
 */

import type { Player } from '../player';
import { outOfField } from '../proj';
import { PuffEmitter } from '../puffs';
import type { Proj, ProjEffect, ProjRenderItem, ProjWorld } from '../proj';
import type {
    PlatformConfig,
    ProjSpawner,
    ProjState,
    Vect,
    WeaponConfig,
} from '../types';

/** The numbers that shape the throw, the fuse, the bounce and the blast. */
export interface BombTuning {
    /** Upward speed at release, u/s. The horizontal part is `config.projVel`. */
    readonly launchVy: number;
    /** Seconds from throw to blast when nothing touches it. */
    readonly fuseTime: number;
    /** Final radius of the blast, u. */
    readonly blastRadius: number;
    /** Seconds the ring takes to grow from 0 to `blastRadius`. */
    readonly blastTime: number;
    /** Fraction of the fall speed kept after a bounce. */
    readonly restitution: number;
    /** Fraction of the horizontal speed kept after a bounce. */
    readonly bounceDamp: number;
    /** Angular slowdown while flying, rad/s^2. Zero-spin after spin/slowdown s. */
    readonly spinSlowdown: number;
    /** Fraction of the tumble kept after a bounce. */
    readonly bounceSpin: number;
}

export class TntBomb implements Proj {
    readonly owner: Player;
    readonly config: WeaponConfig;
    readonly state: ProjState;

    private readonly tuning: BombTuning;

    private alive: boolean;

    /** 'fly' until something sets it off, 'blast' while the ring grows. */
    private phase: 'fly' | 'blast';

    /** Seconds spent in the CURRENT phase. */
    private age: number;

    /** Who this blast has already reached; each of them is hit only once. */
    private readonly struck: Set<Player>;

    /** Where it was one step ago, for the bounce and the contact test. */
    private prevPos: Vect;

    /** Smoke left behind while flying. Null config means it stays empty. */
    private readonly puffs: PuffEmitter;

    /** How far the crate has turned, radians, counter-clockwise in world space. */
    private angle: number;

    /** Current tumble rate, rad/s. Decays to zero on its own. */
    private omega: number;

    /**
     * The spawner stored in the player config. One call, one crate; `tuning`
     * stays separate from `config` because it is about the explosion, not
     * about the weapon's numbers.
     */
    static spawn(config: WeaponConfig, tuning: BombTuning): ProjSpawner {
        return (owner, dir) => {
            // Birth point is given for the right-facing case; mirror it for left.
            const pos: Vect = {
                x: owner.state.pos.x + config.birth.x * dir,
                y: owner.state.pos.y + config.birth.y,
            };
            return [new TntBomb(owner, config, tuning, dir, pos)];
        };
    }

    constructor(
        owner: Player,
        config: WeaponConfig,
        tuning: BombTuning,
        dir: 1 | -1,
        pos: Vect,
    ) {
        this.owner = owner;
        this.config = config;
        this.tuning = tuning;
        this.alive = true;
        this.phase = 'fly';
        this.age = 0;
        this.struck = new Set();
        this.state = {
            pos,
            vel: { x: dir * config.projVel, y: tuning.launchVy },
        };
        this.prevPos = { x: pos.x, y: pos.y };

        // The config describes the right-facing throw, so a right throw
        // tumbles forward (clockwise, hence negative in a y-up world).
        this.angle = 0;
        this.omega = -config.spin * dir;
        this.puffs = new PuffEmitter(config.puff);
    }

    get dead(): boolean {
        return !this.alive;
    }

    step(dt: number, world: ProjWorld): void {
        this.prevPos.x = this.state.pos.x;
        this.prevPos.y = this.state.pos.y;
        this.age += dt;

        if (this.phase === 'blast') {
            if (this.age >= this.tuning.blastTime) this.alive = false;
            return;
        }

        // Fly: gravity, motion, a decaying tumble, maybe a bounce, maybe the
        // fuse burns out.
        this.state.vel.y -= world.gravity * dt;
        this.state.pos.x += this.state.vel.x * dt;
        this.state.pos.y += this.state.vel.y * dt;

        this.spin(dt);
        this.bounce(world);
        this.puffs.update(dt, this.state.pos, this.state.vel);

        if (outOfField(this.state.pos, world.bounds)) this.alive = false;
        if (this.age >= this.tuning.fuseTime) this.explode();
    }

    /**
     * Bounce off the highest one-way platform the crate's BOX crossed this step.
     *
     * The contact is the box's bottom edge, not the anchor: the anchor can sit
     * anywhere in the art (it is pinned at the ring's centre), so the bottom is
     * `anchor + offset - half`, and the snap has to undo exactly that.
     */
    private bounce(world: ProjWorld): void {
        if (this.state.vel.y > 0) return;

        // The box may sit off the anchor, so measure everything from its corner.
        const box = this.config.box;
        const bottomShift = box.offset.y - box.half.y;
        const prevBottom = this.prevPos.y + bottomShift;
        const bottom = this.state.pos.y + bottomShift;
        const left = this.state.pos.x + box.offset.x - box.half.x;
        const right = this.state.pos.x + box.offset.x + box.half.x;

        let best: PlatformConfig | null = null;
        for (const p of world.platforms) {
            if (right < p.xL || left > p.xR) continue;
            if (prevBottom < p.yTop || bottom >= p.yTop) continue;
            if (best === null || p.yTop > best.yTop) best = p;
        }
        if (best === null) return;

        this.state.pos.y = best.yTop - bottomShift;
        this.state.vel.y = -this.state.vel.y * this.tuning.restitution;
        this.state.vel.x *= this.tuning.bounceDamp;

        // Hitting the ground eats some of the tumble too.
        this.omega *= this.tuning.bounceSpin;
    }

    /**
     * Slow the tumble down like friction, then turn the crate by what is left.
     *
     * Linear on purpose: the spin reaches exactly zero after `spin /
     * spinSlowdown` seconds, which is easier to reason about than an
     * exponential tail that never quite stops.
     */
    private spin(dt: number): void {
        const drop = this.tuning.spinSlowdown * dt;
        if (this.omega > 0) this.omega = Math.max(0, this.omega - drop);
        else this.omega = Math.min(0, this.omega + drop);

        this.angle += this.omega * dt;
    }

    /** Leave the flight for the blast; the age restarts so the ring grows clean. */
    private explode(): void {
        if (this.phase === 'blast') return;
        this.phase = 'blast';
        this.age = 0;
    }

    /** How far the ring has grown, u. */
    private get blastRadius(): number {
        const done = Math.min(1, this.age / this.tuning.blastTime);
        return this.tuning.blastRadius * done;
    }

    /**
     * While flying, "reaching" a player means the crate touched them, which
     * lights the fuse. While blasting, it means the ring has reached them.
     *
     * The owner is skipped during the flight on purpose: the crate is born
     * overlapping the hand that threw it, so a contact test against its own
     * owner would set it off immediately. Only the blast may hurt them.
     */
    hits(victim: Player): boolean {
        if (this.phase === 'fly') {
            if (victim === this.owner) return false;
            return this.overlaps(victim);
        }
        if (this.struck.has(victim)) return false;
        return this.within(victim, this.blastRadius);
    }

    hit(victim: Player): void {
        if (this.phase === 'fly') {
            // Touching it sets it off; the damage comes from the blast.
            this.explode();
            return;
        }
        if (this.struck.has(victim)) return;

        this.struck.add(victim);

        const self = victim === this.owner;
        const amount = self ? this.config.selfDamage : this.config.damage;

        // A blast pushes everyone away from its centre, so pick the side the
        // victim is on; the vertical part always lifts, since crates sit low.
        const away = victim.state.pos.x >= this.state.pos.x ? 1 : -1;
        victim.hurt(amount, {
            x: this.config.knockback.x * away,
            y: this.config.knockback.y,
        });
    }

    /** Swept box overlap: the crate's body during this step against a player. */
    private overlaps(victim: Player): boolean {
        const box = victim.config.box;
        const st = victim.state;
        const cx = st.pos.x + box.offset.x;
        const cy = st.pos.y + box.offset.y;

        // The crate's own box may be off its anchor, so add that offset too.
        const own = this.config.box;
        const prevX = this.prevPos.x + own.offset.x;
        const prevY = this.prevPos.y + own.offset.y;
        const nowX = this.state.pos.x + own.offset.x;
        const nowY = this.state.pos.y + own.offset.y;

        const minX = Math.min(prevX, nowX) - own.half.x;
        const maxX = Math.max(prevX, nowX) + own.half.x;
        const minY = Math.min(prevY, nowY) - own.half.y;
        const maxY = Math.max(prevY, nowY) + own.half.y;

        const hitX = maxX >= cx - box.half.x && minX <= cx + box.half.x;
        const hitY = maxY >= cy - box.half.y && minY <= cy + box.half.y;
        return hitX && hitY;
    }

    /**
     * Is the victim's body centre inside the ring?
     *
     * The ring comes out of the crate's visual centre, which is the ANCHOR -
     * the same point the renderer centres the ring on. The box offset is about
     * the body, so it has no say here.
     */
    private within(victim: Player, radius: number): boolean {
        const box = victim.config.box;
        const st = victim.state;
        const dx = st.pos.x + box.offset.x - this.state.pos.x;
        const dy = st.pos.y + box.offset.y - this.state.pos.y;
        return dx * dx + dy * dy <= radius * radius;
    }

    /** One hit per flight. */
    readonly maxHits = 1;

    snapshot(): ProjRenderItem {
        const blast: ProjEffect | null = this.phase === 'blast'
            ? {
                kind: 'blast',
                t: Math.min(1, this.age / this.tuning.blastTime),
                radius: this.tuning.blastRadius,
            }
            : null;

        return {
            kind: 'bomb',
            pos: this.state.pos,
            vel: this.state.vel,
            face: 'right', /** One drawing, so the facing is irrelevant. */
            angle: this.angle,
            puffs: this.puffs.list,
            effect: blast,
        };
    }
}
