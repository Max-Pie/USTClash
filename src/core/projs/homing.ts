/**
 * A homing rocket: the bug picks a victim and turns toward it.
 *
 * Three phases, all driven by one age counter:
 *   1. straight for `bufferTime`, so the launch still reads as a shot
 *   2. guided for `guideTime`: it turns toward the target, but never faster
 *      than `maxTurn` per step, so it can overshoot and wheel around
 *   3. free: guidance is over and it keeps the velocity it had
 *
 * The target is chosen once, at the end of the buffer, and never changes.
 * Speed is constant throughout: only the heading turns.
 */

import type { Player } from '../player';
import { outOfField } from '../proj';
import { PuffEmitter } from '../puffs';
import type { Proj, ProjRenderItem, ProjWorld } from '../proj';
import type { ProjSpawner, ProjState, Vect, WeaponConfig } from '../types';

/** The three numbers that shape the guided part of the flight. */
export interface HomingTuning {
    /** Seconds of straight flight before the seeker wakes up. */
    readonly bufferTime: number;

    /** Seconds it is allowed to steer. After that it flies on, unguided. */
    readonly guideTime: number;

    /** Largest heading change per fixed step, radians. */
    readonly maxTurn: number;
}

/** Fold an angle into (-PI, PI], so a turn never takes the long way round. */
const wrap = (angle: number): number => {
    const twoPi = Math.PI * 2;
    let a = angle % twoPi;
    if (a > Math.PI) a -= twoPi;
    if (a <= -Math.PI) a += twoPi;
    return a;
};

export class HomingRocket implements Proj {
    readonly owner: Player;
    readonly config: WeaponConfig;
    readonly state: ProjState;

    /** +1 launched right, -1 launched left. Mirrors birth and knockback. */
    readonly dir: 1 | -1;

    private readonly tuning: HomingTuning;

    private alive: boolean;

    /** Seconds since birth: chooses which of the three phases it is in. */
    private age: number;

    /** Victim picked at the end of the buffer; null until one is found. */
    private target: Player | null;

    /** Where the nose was one step ago, so it cannot tunnel through a player. */
    private prevPos: Vect;

    /** Smoke left behind while flying. Null config means it stays empty. */
    private readonly puffs: PuffEmitter;

    /**
     * The spawner stored in the player config. `tuning` is kept separate from
     * `config` because it is about guidance, not about the weapon's numbers.
     */
    static spawn(config: WeaponConfig, tuning: HomingTuning): ProjSpawner {
        return (owner, dir) => {
            // Birth point is given for the right-facing case; mirror it for left.
            const pos: Vect = {
                x: owner.state.pos.x + config.birth.x * dir,
                y: owner.state.pos.y + config.birth.y,
            };
            return [new HomingRocket(owner, config, tuning, dir, pos)];
        };
    }

    constructor(
        owner: Player,
        config: WeaponConfig,
        tuning: HomingTuning,
        dir: 1 | -1,
        pos: Vect,
    ) {
        this.owner = owner;
        this.config = config;
        this.tuning = tuning;
        this.dir = dir;
        this.alive = true;
        this.age = 0;
        this.target = null;
        this.state = {
            pos,
            vel: { x: dir * config.projVel, y: 0 },
        };
        this.prevPos = { x: pos.x, y: pos.y };
        this.puffs = new PuffEmitter(config.puff);
    }

    get dead(): boolean {
        return !this.alive;
    }

    step(dt: number, world: ProjWorld): void {
        this.prevPos.x = this.state.pos.x;
        this.prevPos.y = this.state.pos.y;

        this.age += dt;
        this.steer(world);

        this.state.pos.x += this.state.vel.x * dt;
        this.state.pos.y += this.state.vel.y * dt;
        this.puffs.update(dt, this.state.pos, this.state.vel);

        if (outOfField(this.state.pos, world.bounds)) this.alive = false;
    }

    /**
     * Pick a target once the buffer is over, then turn the heading toward it
     * while the guidance window lasts.
     *
     * The target is only searched for until one is found: after that it is
     * final, even if that victim respawns somewhere else.
     */
    private steer(world: ProjWorld): void {
        const tuning = this.tuning;

        if (this.age < tuning.bufferTime) return;

        this.target ??= this.nearest(world.players);
        if (this.target === null) return;

        if (this.age > tuning.bufferTime + tuning.guideTime) return;

        // Aim at the victim's body centre, not at its feet.
        const victim = this.target;
        const box = victim.config.box;
        const aimX = victim.state.pos.x + box.offset.x - this.state.pos.x;
        const aimY = victim.state.pos.y + box.offset.y - this.state.pos.y;

        const heading = Math.atan2(this.state.vel.y, this.state.vel.x);
        const wanted = wrap(Math.atan2(aimY, aimX) - heading);
        const turn = Math.max(-tuning.maxTurn, Math.min(wanted, tuning.maxTurn));
        const next = heading + turn;

        // Speed never changes, only the direction it points.
        const speed = this.config.projVel;
        this.state.vel.x = Math.cos(next) * speed;
        this.state.vel.y = Math.sin(next) * speed;
    }

    /** Closest player that is not the owner and is still in the match. */
    private nearest(players: readonly Player[]): Player | null {
        let best: Player | null = null;
        let bestDist = Infinity;

        for (const p of players) {
            if (p === this.owner) continue;
            if (p.state.life <= 0) continue;

            const dx = p.state.pos.x - this.state.pos.x;
            const dy = p.state.pos.y - this.state.pos.y;
            const dist = dx * dx + dy * dy;
            if (dist < bestDist) {
                bestDist = dist;
                best = p;
            }
        }

        return best;
    }

    /**
     * Damage lands when the body swept during this step overlaps the victim.
     * Guidance makes the path diagonal, so both axes are widened by the
     * step's travel.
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
        const headingX = this.state.vel.x >= 0 ? 1 : -1;
        victim.hurt(this.config.damage, {
            x: this.config.knockback.x * headingX,
            y: this.config.knockback.y,
        });
        this.alive = false;
    }

    /** One hit per flight. */
    readonly maxHits = 1;

    snapshot(): ProjRenderItem {
        return {
            kind: 'homing-rocket',
            pos: this.state.pos,
            vel: this.state.vel,
            face: 'right', /** One drawing; the rotation carries the heading. */
            angle: Math.atan2(this.state.vel.y, this.state.vel.x),
            puffs: this.puffs.list,
            effect: null,
        };
    }
}
