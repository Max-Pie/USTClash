/**
 * This file implements a player's (a student's) basic physics.
 *
 * The player knows nothing about the map, the camera or the keyboard.
 * It receives an input snapshot, a gravity constant and a platform query,
 * and advances its own state by one fixed step.
 */

import type {
    PlatformConfig,
    PlayerConfig,
    PlayerInput,
    PlayerState,
    Vect,
} from './types';

/** Ask the arena which platform lies under a point. */
export type PlatformQuery = (pos: Vect) => PlatformConfig | null;

const sgn = (x: number): number => {
    if (x === 0) { return 0; }
    if (x > 0) { return 1; }
    else {return -1;}
}

/** Restrict velocity in a range. */
const clamp = (v: number, lo: number, hi: number): number =>
    Math.min(Math.max(v, lo), hi);

const brake = (lst: number, now: number): number =>
    sgn(lst) * sgn(now) < 0 ? 0 : now;

export class Player {
    readonly config: PlayerConfig;
    readonly state: PlayerState;

    private upHeld: boolean;
    private downHeld: boolean;

    constructor(config: PlayerConfig) {
        this.config = config;
        this.state = {
            face: 'right',
            jump: config.jumpCnt,

            pos: { x: config.spawn.x, y: config.spawn.y },
            vel: { x: 0, y: 0 },

            hp: config.hpMax,
            life: config.lifeMax,
            hurtAge: 1,
            support: null,
            armOffset: 0,
        };
        this.upHeld = false;
        this.downHeld = false;
    }

    /** Advance one fixed step. Order matters: x first, y last. */
    step(
        dt: number,
        input: PlayerInput, 
        gravity: number, 
        query: PlatformQuery,
        bounds: { readonly minX: number; readonly maxX: number },
    ): void {
        // Pure bookkeeping for the renderer: how long ago was the last hit.
        this.state.hurtAge = Math.min(1, this.state.hurtAge + dt);

        this.stepHorizontal(dt, input, bounds);
        this.stepVertical(dt, input, gravity, query);
    }

    private stepHorizontal(
        dt: number,
        input: PlayerInput,
        bounds: { readonly minX: number; readonly maxX: number },
    ): void {
        const cfg = this.config;
        const st = this.state;

        const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        if (dir !== 0) st.face = dir > 0 ? 'right' : 'left';

        // Speed above moveVel can only come from knockback. While over the
        // limit the player cannot add speed UP by walking, and no clamp applies.
        const over = Math.abs(st.vel.x) > cfg.moveVel;

        let ax = over && dir * st.vel.x > 0 ? 0 : dir * cfg.moveAcl;
        if (st.support) ax += -sgn(st.vel.x) * st.support.friction;

        const next = st.vel.x + ax * dt;
        st.vel.x = 
            brake(st.vel.x, over ? next : clamp(next, -cfg.moveVel, cfg.moveVel));
        st.pos.x += st.vel.x * dt;

        // The sides of the map are walls. Without them a single knockback at
        // an edge pushed the body outside the arena, where nothing exists
        // below, and it fell forever - including right after a respawn.
        if (st.pos.x < bounds.minX) {
            st.pos.x = bounds.minX;
            st.vel.x = 0;
        } else if (st.pos.x > bounds.maxX) {
            st.pos.x = bounds.maxX;
            st.vel.x = 0;
        }
    }

    private stepVertical(
        dt: number, 
        input: PlayerInput, 
        gravity: number, 
        query: PlatformQuery
    ): void {

        if (this.stepJump(dt, input, gravity)) { return; }
        if (this.stepFall(dt, input, gravity)) { return; }

        const cfg = this.config;
        const st = this.state;
        if (
            st.support && 
            st.support.xL <= st.pos.x &&
            st.support.xR >= st.pos.x
        ) { return; }

        const platform = query(st.pos);

        const ay = -gravity;
        st.vel.y = Math.max(st.vel.y + ay * dt, -cfg.fallVel);
        st.pos.y += st.vel.y * dt;
        
        if (platform && st.pos.y <= platform.yTop) {
            st.pos.y = platform.yTop;
            st.vel.y = 0;
            st.jump = cfg.jumpCnt;
            st.support = platform;
        }
    }

    /** If an event leagaly trigers a jump, start it and return true. */
    private stepJump(
        dt: number, 
        input: PlayerInput, 
        gravity: number
    ): boolean {
        if (input.up && this.upHeld) { return false; }

        if (input.up) { this.upHeld = true; }
        else { this.upHeld = false; }

        if (!input.up || this.state.jump <= 0) { return false; }

        const used = this.config.jumpCnt - this.state.jump;
        const mul = this.config.jumpRed;

        this.state.vel.y = this.config.jumpVel * (mul ** used) - gravity * dt;
        this.state.pos.y += this.state.vel.y * dt;
        this.state.jump -= 1;
        this.state.support = null;
        
        return true;
    }

    /** If an event leagaly trigers a fall, start it and return true. */
    private stepFall(
        dt: number, 
        input: PlayerInput, 
        gravity: number
    ): boolean {
        if (input.down && this.downHeld) { return false; }

        if (input.down) { this.downHeld = true; }
        else { this.downHeld = false; }

        if (!this.state.support) { return false; }

        // Leaving a ledge drops you; the bottom platform is not a ledge, it is
        // the floor of the map. Walking or being knocked to its x limits at
        // ground level must not start a fall - otherwise a single knockback at
        // the edge throws the body out of the world.
        const inside =
            this.state.support.xL <= this.state.pos.x &&
            this.state.support.xR >= this.state.pos.x;

        if (!input.down && (inside || this.state.support.yTop <= 0)) { return false; }
        
        this.state.vel.y = -gravity * dt;
        this.state.pos.y += this.state.vel.y * dt;
        this.state.support = null;
        
        return true;
    }

    /**
     * Put the player back on the spawn point, fully healed and motionless.
     *
     * It does not touch `life`: spending a life is the game's decision, not
     * the player's. Frame-edge flags are cleared too, so a key still held from
     * before the respawn does not fire an immediate jump.
     */
    respawn(): void {
        const cfg = this.config;
        const st = this.state;

        st.pos.x = cfg.spawn.x;
        st.pos.y = cfg.spawn.y;

        st.vel.x = 0;
        st.vel.y = 0;

        st.hp = cfg.hpMax; /** Full heal, or the death check fires again. */
        st.jump = cfg.jumpCnt;
        st.support = null;
        st.hurtAge = 1; /** Fresh body, no flash left over. */
        st.armOffset = 0; /** A stab in progress dies with the body. */

        this.upHeld = false;
        this.downHeld = false;
    }

    /** 
     * Apply damage and knockback. Called by the world, never by the player. 
     * ATTENTION: damage applies instantly, but its positional effect can't 
     * be seen until the next step.
     */
    hurt(damage: number, knockback: Vect): void {
        this.state.hp -= damage;
        this.state.hurtAge = 0;
        this.state.vel.x += knockback.x;
        this.state.vel.y += knockback.y;

        if (this.state.support && this.state.vel.y) this.state.support = null;
    }
}
