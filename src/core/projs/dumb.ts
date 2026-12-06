/**
 * A dumb rocket: a bug that flies in a straight line at a constant speed and
 * never turns. All of the "dumb" is in the flight: no gravity, no steering,
 * no acceleration. It is gone on the first hit or once it leaves the field.
 *
 * One launch puts THREE of them in the air, in a fan around the throw
 * direction. That is why a spawner returns a list.
 */

import type { Player } from '../player';
import { outOfField } from '../proj';
import { PuffEmitter } from '../puffs';
import type { Proj, ProjRenderItem, ProjWorld } from '../proj';
import type { ProjSpawner, ProjState, Vect, WeaponConfig } from '../types';

/** Half-angle of the fan, radians. 15 degrees, matching the design note. */
const FAN = Math.PI / 12;

export class DumbRocket implements Proj {
    readonly owner: Player;
    readonly config: WeaponConfig;
    readonly state: ProjState;

    /** +1 launched right, -1 launched left. Mirrors birth and the fan. */
    readonly dir: 1 | -1;

    private alive: boolean;

    /** Where the nose was one step ago, so it cannot tunnel through a player. */
    private prevPos: Vect;

    /** Smoke left behind while flying. Null config means it stays empty. */
    private readonly puffs: PuffEmitter;

    /**
     * The spawner stored in the player config. One call, three rockets, each
     * pointed a fixed offset from the launch direction.
     */
    static spawn(config: WeaponConfig): ProjSpawner {
        return (owner, dir) => {
            const shots: Proj[] = [];
            for (const offset of [-FAN, 0, FAN]) {
                shots.push(new DumbRocket(owner, config, dir, offset));
            }
            return shots;
        };
    }

    constructor(owner: Player, config: WeaponConfig, dir: 1 | -1, offset: number) {
        this.owner = owner;
        this.config = config;
        this.dir = dir;
        this.alive = true;

        // The fan mirrors with the throw: only x is flipped, so an upward
        // rocket still goes upward when the launch turns around.
        const speed = config.projVel;
        this.state = {
            pos: {
                x: owner.state.pos.x + config.birth.x * dir,
                y: owner.state.pos.y + config.birth.y,
            },
            vel: {
                x: dir * Math.cos(offset) * speed,
                y: Math.sin(offset) * speed,
            },
        };
        this.prevPos = { x: this.state.pos.x, y: this.state.pos.y };
        this.puffs = new PuffEmitter(config.puff);
    }

    get dead(): boolean {
        return !this.alive;
    }

    /** Advance one fixed step. Constant velocity: nothing changes it. */
    step(dt: number, world: ProjWorld): void {
        this.prevPos.x = this.state.pos.x;
        this.prevPos.y = this.state.pos.y;

        this.state.pos.x += this.state.vel.x * dt;
        this.state.pos.y += this.state.vel.y * dt;
        this.puffs.update(dt, this.state.pos, this.state.vel);

        if (outOfField(this.state.pos, world.bounds)) this.alive = false;
    }

    /**
     * Damage lands when the body swept during this step overlaps the victim.
     *
     * Unlike a bullet the path is not horizontal, so both axes are widened by
     * the step's travel: that is the box the rocket passed through.
     */
    hits(victim: Player): boolean {
        const box = victim.config.box;
        const st = victim.state;
        const cx = st.pos.x + box.offset.x;
        const cy = st.pos.y + box.offset.y;

        const half = this.config.box.half;
        const minX = Math.min(this.prevPos.x, this.state.pos.x) - half.x;
        const maxX = Math.max(this.prevPos.x, this.state.pos.x) + half.x;
        const minY = Math.min(this.prevPos.y, this.state.pos.y) - half.y;
        const maxY = Math.max(this.prevPos.y, this.state.pos.y) + half.y;

        const hitX = maxX >= cx - box.half.x && minX <= cx + box.half.x;
        const hitY = maxY >= cy - box.half.y && minY <= cy + box.half.y;
        return hitX && hitY;
    }

    /** One rocket, one hit, then it is gone. */
    hit(victim: Player): void {
        victim.hurt(this.config.damage, {
            x: this.config.knockback.x * this.dir,
            y: this.config.knockback.y,
        });
        this.alive = false;
    }

    /** One hit per flight. */
    readonly maxHits = 1;

    snapshot(): ProjRenderItem {
        return {
            kind: 'dumb-rocket',
            pos: this.state.pos,
            vel: this.state.vel,
            face: 'right', /** One drawing; the rotation carries the heading. */
            angle: Math.atan2(this.state.vel.y, this.state.vel.x),
            puffs: this.puffs.list,
            effect: null,
        };
    }
}
