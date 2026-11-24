/**
 * A boomerang shuriken: it flies out, slows down, turns around and comes back,
 * and it never needs gravity to do it - one constant acceleration does both
 * halves.
 *
 * Two things set it apart from a bullet:
 *   - it PIERCES: a hit does not kill it, and it can damage every student
 *     twice per throw, once on the way out and once on the way back
 *   - it is hit by CROSSING, not by overlapping: a hit lands when the leading
 *     edge passes the victim's near edge, which happens exactly once per pass
 *     because x is monotonic inside one half of the flight
 */

import type { Player } from '../player';
import { outOfField } from '../proj';
import { PuffEmitter } from '../puffs';
import type { Proj, ProjRenderItem, ProjWorld } from '../proj';
import type { ProjSpawner, ProjState, Vect, WeaponConfig } from '../types';

export class Shuriken implements Proj {
    readonly owner: Player;
    readonly config: WeaponConfig;
    readonly state: ProjState;

    /** +1 thrown right, -1 thrown left. Mirrors the config's birth and accel. */
    readonly dir: 1 | -1;

    /** Set when it leaves the field. A hit never sets it. */
    private alive: boolean;

    /** Seconds since birth, used only to spin the art. */
    private age: number;

    /**
     * Leading edge of the art at the START of the step that just ended.
     *
     * The hit rule compares it with this step's edge. That is what makes one
     * pass count exactly once, however many steps the body spends overlapping
     * the victim, and it needs no per-victim hit counter.
     */
    private prevLeadX: number;

    /** Smoke left behind while flying. Null config means it stays empty. */
    private readonly puffs: PuffEmitter;

    /**
     * The spawner stored in the player config. One call, one shuriken, in the
     * list a spawner returns.
     */
    static spawn(config: WeaponConfig): ProjSpawner {
        return (owner, dir) => {
            // Birth point is given for the right-facing case; mirror it for left.
            const pos: Vect = {
                x: owner.state.pos.x + config.birth.x * dir,
                y: owner.state.pos.y + config.birth.y,
            };
            return [new Shuriken(owner, config, dir, pos)];
        };
    }

    constructor(owner: Player, config: WeaponConfig, dir: 1 | -1, pos: Vect) {
        this.owner = owner;
        this.config = config;
        this.dir = dir;
        this.alive = true;
        this.age = 0;
        this.state = {
            pos,
            vel: { x: dir * config.projVel, y: 0 },
        };
        this.prevLeadX = pos.x + dir * config.box.half.x;
        this.puffs = new PuffEmitter(config.puff);
    }

    get dead(): boolean {
        return !this.alive;
    }

    /**
     * +1 while flying right, -1 while flying left.
     *
     * At the exact turning point it keeps the throw's direction, which is also
     * the phase that just ended. That keeps the leading edge and the knockback
     * pointing the same way for the whole step.
     */
    private get heading(): 1 | -1 {
        if (this.state.vel.x === 0) return this.dir;
        return this.state.vel.x > 0 ? 1 : -1;
    }

    /** The edge of the body that faces the direction of travel. */
    private get leadX(): number {
        return this.state.pos.x + this.heading * this.config.box.half.x;
    }

    step(dt: number, world: ProjWorld): void {
        this.prevLeadX = this.leadX;
        this.age += dt;

        // The config describes the right-facing case; the accel mirrors with
        // the throw, so a left throw decelerates exactly the same way.
        this.state.vel.x += this.config.accel.x * this.dir * dt;
        this.state.vel.y += this.config.accel.y * dt;

        this.state.pos.x += this.state.vel.x * dt;
        this.state.pos.y += this.state.vel.y * dt;
        this.puffs.update(dt, this.state.pos, this.state.vel);

        if (outOfField(this.state.pos, world.bounds)) this.alive = false;
    }

    /**
     * A hit means the leading edge crossed the victim's near edge during this
     * step: short of it last step, at or past it now.
     */
    hits(victim: Player): boolean {
        const box = victim.config.box;
        const st = victim.state;

        // Vertical overlap first: a flat throw misses anything on another level.
        const cy = st.pos.y + box.offset.y;
        const top = this.state.pos.y + this.config.box.half.y;
        const bottom = this.state.pos.y - this.config.box.half.y;
        if (bottom > cy + box.half.y || top < cy - box.half.y) return false;

        const cx = st.pos.x + box.offset.x;
        const lead = this.leadX;

        if (this.heading > 0) {
            const near = cx - box.half.x; /** The victim's left edge. */
            return this.prevLeadX < near && lead >= near;
        }
        const near = cx + box.half.x; /** The victim's right edge. */
        return this.prevLeadX > near && lead <= near;
    }

    /**
     * Damage without dying: the crossing rule above already limits this to one
     * hit per victim per pass, so there is no hit counter to keep.
     *
     * Knockback follows the shuriken's CURRENT direction of travel, so a hit
     * on the way back shoves the victim the other way. The amount is kept
     * small on purpose: this weapon chips, it does not reposition people.
     */
    hit(victim: Player): void {
        victim.hurt(this.config.damage, {
            x: this.config.knockback.x * this.heading,
            y: this.config.knockback.y,
        });
    }

    snapshot(): ProjRenderItem {
        return {
            kind: 'shuriken',
            pos: this.state.pos,
            face: 'right', /** One drawing, so the facing is irrelevant. */
            angle: this.config.spin * this.age,
            puffs: this.puffs.list,
            effect: null,
        };
    }
}
