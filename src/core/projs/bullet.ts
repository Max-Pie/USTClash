/**
 * The VECTOR bullet: flies straight, never feels gravity, and its art only
 * flips.
 *
 * Its `pos` is the anchor of the art, which sits at the leading edge,
 * vertically centred. So the body extends BEHIND `pos`, opposite to `dir`,
 * and the collision span has to account for that.
 */

import type { Player } from '../player';
import { outOfField } from '../proj';
import { PuffEmitter } from '../puffs';
import type { Proj, ProjRenderItem, ProjWorld } from '../proj';
import type { ProjSpawner, ProjState, Vect, WeaponConfig } from '../types';

export class Bullet implements Proj {
    readonly owner: Player;
    readonly config: WeaponConfig;
    readonly state: ProjState;

    /** +1 flying right, -1 flying left. Decides which side the body is on. */
    readonly dir: 1 | -1;

    /** Set once it hits something or leaves the field. */
    private alive: boolean;

    /** Leading edge one step ago, so it cannot tunnel through a player. */
    private prevX: number;

    /** Smoke left behind while flying. Null config means it stays empty. */
    private readonly puffs: PuffEmitter;

    /**
     * The spawner stored in the player config. One call, one bullet, wrapped
     * in a list because that is what a spawner returns. The game never needs
     * to know this concrete class exists.
     */
    static spawn(config: WeaponConfig): ProjSpawner {
        return (owner, dir) => {
            // Birth point is given for the right-facing case; mirror it for left.
            const x = owner.state.pos.x + config.birth.x * dir;
            const y = owner.state.pos.y + config.birth.y;

            return [new Bullet(
                owner,
                config,
                dir,
                { x, y },
                { x: dir * config.projVel, y: 0 },
            )];
        };
    }

    constructor(
        owner: Player,
        config: WeaponConfig,
        dir: 1 | -1,
        pos: Vect,
        vel: Vect,
    ) {
        this.owner = owner;
        this.config = config;
        this.dir = dir;
        this.alive = true;
        this.state = { pos, vel };
        this.prevX = pos.x;
        this.puffs = new PuffEmitter(config.puff);
    }

    get dead(): boolean {
        return !this.alive;
    }

    /** Advance one fixed step. No gravity: velocity never changes. */
    step(dt: number, world: ProjWorld): void {
        this.prevX = this.state.pos.x;
        this.state.pos.x += this.state.vel.x * dt;
        this.state.pos.y += this.state.vel.y * dt;
        this.puffs.update(dt, this.state.pos, this.state.vel);

        // A missed bullet would otherwise fly forever and pile up in `projs`.
        if (outOfField(this.state.pos, world.bounds)) this.alive = false;
    }

    /**
     * Apply this weapon's effect to the player it reached, then die.
     * A bullet has one life: one hit, and it is gone. Weapons with other
     * rules (multi-hit, explosions) implement hit() their own way.
     */
    hit(victim: Player): void {
        victim.hurt(this.config.damage, {
            x: this.config.knockback.x * this.dir,
            y: this.config.knockback.y,
        });
        this.alive = false;
    }

    /** Damage lands when the swept body overlaps the victim's box. */
    hits(victim: Player): boolean {
        const box = victim.config.box;
        const st = victim.state;
        const cx = st.pos.x + box.offset.x;
        const cy = st.pos.y + box.offset.y;

        const x = this.sweptX();
        const y = this.yRange();

        const hitX = x.max >= cx - box.half.x && x.min <= cx + box.half.x;
        const hitY = y.max >= cy - box.half.y && y.min <= cy + box.half.y;
        return hitX && hitY;
    }

    /** A photograph of this bullet, for the renderer only. */
    /** One hit per flight. */
    readonly maxHits = 1;

    snapshot(): ProjRenderItem {
        return {
            kind: 'bullet',
            pos: this.state.pos,
            vel: this.state.vel,
            face: this.dir === 1 ? 'right' : 'left',
            angle: 0, /** The art never turns; `face` picks the drawing. */
            puffs: this.puffs.list,
            effect: null,
        };
    }

    /**
     * Horizontal span swept this step, body included.
     *
     * The tip (which `pos` marks) moves prevX -> pos.x, and the body trails
     * BEHIND the tip by `len`. For a right-flying bullet the body is to the
     * LEFT of the tip, so the whole step covers [prevX - len, pos.x]; for a
     * left-flying one it mirrors. Testing this span instead of the final
     * position is what stops a fast proj from skipping over a player.
     */
    private sweptX(): { min: number, max: number } {
        const len = this.config.box.half.x * 2;

        return this.dir === 1
            ? { min: this.prevX - len, max: this.state.pos.x }
            : { min: this.state.pos.x, max: this.prevX + len };
    }

    /** Vertical span of the body. */
    private yRange(): { min: number, max: number } {
        const half = this.config.box.half;
        return {
            min: this.state.pos.y - half.y,
            max: this.state.pos.y + half.y,
        };
    }
}
